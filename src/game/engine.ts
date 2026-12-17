import * as THREE from 'three';
import { ARENA_OBSTACLES, CONFIG, ROMBIE_SPAWN_POINTS, WEAPONS, WeaponId } from './config';
import {
  applyDamageToPlayer,
  awardDoubloons,
  buildHudSnapshot,
  calculateHitReward,
  calculateShotDamage,
  calculateWaveConfig,
  computeTouchLookDelta,
  ControlMode,
  createInitialGameState,
  finishWeaponReload,
  GameState,
  HudSnapshot,
  hudSnapshotsEqual,
  pickRombieArchetype,
  resolveArenaMovement,
  startWeaponReload,
  tryBuyIronKraken,
  tryBuySmgOrAmmo,
  tryUnlockPier,
} from './state';
import { ArenaBuildResult, AssetFactory, WeaponViewmodelRig } from './assets';
import { ObjectPools } from './pools';
import { RombieAI } from './ai';
import { AudioEngine } from './audio';
import { AdsWeaponProfile, CrosshairAdsController, DEFAULT_ADS_PROFILE } from './crosshairAds';
import { createHitResult, HitboxDebugVisualizer, raycastRombies } from './hitboxes';
import { AabbZone, BARRICADE_CONFIG, BarricadeSystem, CircleZone } from './barricades';

// Pre-allocated zero-GC scratch objects
const _raycaster = new THREE.Raycaster();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pushScratch = { x: 0, z: 0 };
const _hitResult = createHitResult();

const WEAPON_ADS_PROFILES: Record<WeaponId, AdsWeaponProfile> = {
  flintlock: {
    ...DEFAULT_ADS_PROFILE,
    hipFov: CONFIG.FOV_HIP,
    adsFov: CONFIG.FOV_ADS,
    adsSensitivityScale: 0.48,
    baseGapPx: 9,
    moveBloomPx: 7,
    sprintBloomPx: 16,
    shotBloomKickPx: 10,
    maxBloomPx: 34,
  },
  smg: {
    ...DEFAULT_ADS_PROFILE,
    hipFov: CONFIG.FOV_HIP,
    adsFov: 54,
    adsSensitivityScale: 0.52,
    baseGapPx: 12,
    moveBloomPx: 8,
    sprintBloomPx: 18,
    shotBloomKickPx: 7,
    maxBloomPx: 38,
  },
};

const BEST_WAVE_STORAGE_KEY = 'cob_rombies_best_wave';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private assets: AssetFactory;
  private arena: ArenaBuildResult;
  private pools: ObjectPools;
  private ai: RombieAI;
  private audio: AudioEngine;
  private crosshairAds: CrosshairAdsController;
  private hitboxDebug: HitboxDebugVisualizer;
  private barricades: BarricadeSystem;
  private barricadeObstacles: AabbZone[] = [];
  private barricadeSpawnZones: CircleZone[] = [];

  private viewmodels: Record<WeaponId, WeaponViewmodelRig>;
  private weaponPivot: THREE.Group;

  private state: GameState;

  // Player kinematics
  private playerX: number = CONFIG.PLAYER_SPAWN.x;
  private playerY: number = CONFIG.PLAYER_EYE_HEIGHT;
  private playerZ: number = CONFIG.PLAYER_SPAWN.z;
  private playerVy = 0;
  private playerGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private yaw = CONFIG.PLAYER_SPAWN.yaw;
  private pitch = 0;

  // Viewmodel juice
  private recoilOffset = 0;
  private muzzleFlashTimer = 0;
  private walkBobPhase = 0;
  private spawnTimer = 0;

  // Input tracking
  private heldKeys = new Set<string>();
  private mouseFireHeld = false;
  private mouseFireJustPressed = false;
  private adsHeld = false;
  private hadPointerLock = false;
  private skipNextMouseMove = false;

  // Touch & mobile state
  private isTouchDevice: boolean;
  private controlMode: ControlMode;
  private isPortrait: boolean;
  private isFullscreen = false;
  private lookSensitivity = 1.2;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchFireHeld = false;
  private touchFireJustPressed = false;
  private lastHudSnapshot: HudSnapshot | null = null;

  // Timing & perf stats
  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedTime = 0;
  private hudSyncTimer = 0;
  private fpsAccumTime = 0;
  private fpsFrameCount = 0;
  private currentFps = 60;
  private disposed = false;

  // Bound listeners for deterministic cleanup
  private boundResize: () => void;
  private boundFullscreenChange: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundPointerLockChange: () => void;
  private boundBlur: () => void;
  private boundVisibilityChange: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    const params = new URLSearchParams(window.location.search);
    const hasTouch =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || params.get('touch') === '1';
    this.isTouchDevice = hasTouch;
    this.controlMode = hasTouch ? 'touch' : 'desktop';
    this.isPortrait = window.innerHeight > window.innerWidth;

    // 1. Renderer setup (antialias: false, DPR capped at 1.25 mobile / 1.5 desktop, NO shadow maps)
    const maxDpr = this.isTouchDevice ? CONFIG.MAX_PIXEL_RATIO_MOBILE : CONFIG.MAX_PIXEL_RATIO;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr)
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera & FogExp2 (zero PMREM overhead)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.COLORS.SKY_FOG);
    this.scene.fog = new THREE.FogExp2(CONFIG.COLORS.SKY_FOG, 0.022);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(CONFIG.FOV_HIP, aspect, 0.08, 180);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // 3. Strictly 2 Lights (HemisphereLight + 1 DirectionalLight, NO shadow maps)
    const hemiLight = new THREE.HemisphereLight(
      0x8ab4de,
      0x404a57,
      1.55
    );
    this.scene.add(hemiLight);

    const moonLight = new THREE.DirectionalLight(CONFIG.COLORS.MOON_LIGHT, 1.65);
    moonLight.position.set(16, 28, -14);
    moonLight.castShadow = false;
    this.scene.add(moonLight);

    // 4. Assets, Arena, Pools, Viewmodels, AI, Audio, Barricades
    this.assets = new AssetFactory(this.renderer.capabilities.getMaxAnisotropy());
    this.arena = this.assets.createArena();
    this.scene.add(this.arena.group);

    this.pools = new ObjectPools(this.scene, this.assets);
    this.ai = new RombieAI();
    this.audio = new AudioEngine();
    this.crosshairAds = new CrosshairAdsController(WEAPON_ADS_PROFILES.flintlock);
    this.hitboxDebug = new HitboxDebugVisualizer(this.scene, CONFIG.MAX_ACTIVE_ROMBIES);
    this.barricades = new BarricadeSystem(this.scene, BARRICADE_CONFIG.maxActiveBarricades);
    for (let i = 0; i < ROMBIE_SPAWN_POINTS.length; i++) {
      const sp = ROMBIE_SPAWN_POINTS[i];
      this.barricadeSpawnZones.push({ x: sp.x, z: sp.z, radius: 1.6 });
    }
    this.rebuildBarricadeObstacles(false);

    this.weaponPivot = new THREE.Group();
    this.camera.add(this.weaponPivot);
    this.viewmodels = {
      flintlock: this.assets.createWeaponViewmodel('flintlock'),
      smg: this.assets.createWeaponViewmodel('smg'),
    };
    this.weaponPivot.add(this.viewmodels.flintlock.root);
    this.weaponPivot.add(this.viewmodels.smg.root);
    this.viewmodels.smg.root.visible = false;
    this.weaponPivot.position.set(0.22, -0.22, -0.38);

    // 5. Initial State
    const savedBest = this.loadBestWave();
    this.state = createInitialGameState(savedBest, false, false);
    this.syncBodyState();

    // Seed ambient Rombies visible in the Title flyover without threatening player
    this.seedTitleShowcaseRombies();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    const docFs = document as Document & { webkitFullscreenElement?: Element | null };
    this.isFullscreen = Boolean(document.fullscreenElement || docFs.webkitFullscreenElement);

    // 6. Bind single-instance listeners
    this.boundResize = this.handleResize.bind(this);
    this.boundFullscreenChange = this.handleFullscreenChange.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    this.boundBlur = this.clearInputs.bind(this);
    this.boundVisibilityChange = () => {
      if (document.hidden) this.clearInputs();
    };

    window.addEventListener('resize', this.boundResize);
    window.visualViewport?.addEventListener('resize', this.boundResize);
    document.addEventListener('fullscreenchange', this.boundFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.boundFullscreenChange);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);

    this.pushHudSnapshot();
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private loadBestWave(): number {
    try {
      const raw = localStorage.getItem(BEST_WAVE_STORAGE_KEY);
      const parsed = raw ? parseInt(raw, 10) : 1;
      return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
    } catch {
      return 1;
    }
  }

  private saveBestWave(wave: number): void {
    try {
      localStorage.setItem(BEST_WAVE_STORAGE_KEY, String(wave));
    } catch {
      // Ignore storage errors
    }
  }

  private syncBodyState(): void {
    document.body.dataset.state = this.state.phase;
  }

  private seedTitleShowcaseRombies(): void {
    this.pools.resetAll();
    const spots: [number, number, 'deckhand' | 'cutthroat' | 'quartermaster'][] = [
      [-4.2, -1.5, 'deckhand'],
      [3.8, -3.0, 'cutthroat'],
      [1.2, -8.5, 'quartermaster'],
      [-6.5, 8.0, 'deckhand'],
      [10.5, 2.2, 'cutthroat'],
    ];
    for (const [x, z, type] of spots) {
      const r = this.pools.spawnRombie(type, x, z, 1, 1);
      if (r) {
        r.yaw = Math.atan2(-x, 6 - z);
        r.rig.root.rotation.y = r.yaw;
      }
    }
  }

  public startGame(): void {
    this.audio.unlock();
    this.resetGame();
    this.state.phase = 'playing';
    this.state.waveBannerTimer = 2.6;
    this.syncBodyState();
    this.crosshairAds.refreshDom();
    this.audio.playFoghornRoundStart();
    this.requestPointerLockSafe();
    this.pushHudSnapshot();
  }

  public pauseGame(): void {
    if (this.state.phase !== 'playing') return;
    this.state.phase = 'paused';
    this.clearInputs();
    this.exitPointerLockSafe();
    this.syncBodyState();
    this.pushHudSnapshot();
  }

  public resumeGame(): void {
    if (this.state.phase !== 'paused') return;
    this.audio.unlock();
    this.state.phase = 'playing';
    this.clearInputs();
    this.syncBodyState();
    this.crosshairAds.refreshDom();
    this.requestPointerLockSafe();
    this.pushHudSnapshot();
  }

  public returnToTitle(): void {
    this.exitPointerLockSafe();
    this.resetGame();
    this.state.phase = 'title';
    this.seedTitleShowcaseRombies();
    this.syncBodyState();
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.state.muted = !this.state.muted;
    this.audio.muted = this.state.muted;
    this.pushHudSnapshot();
  }

  public togglePerfOverlay(): void {
    this.state.perfVisible = !this.state.perfVisible;
    this.pushHudSnapshot();
  }

  public switchWeapon(id: WeaponId): void {
    if (this.state.phase !== 'playing') return;
    if (!this.state.ownedWeapons.includes(id) || this.state.activeWeapon === id) return;
    this.state.activeWeapon = id;
    this.state.isReloading = false;
    this.state.reloadTimer = 0;
    this.viewmodels.flintlock.root.visible = id === 'flintlock';
    this.viewmodels.smg.root.visible = id === 'smg';
    this.crosshairAds.setProfile(WEAPON_ADS_PROFILES[id]);
    this.recoilOffset = 0.08; // quick draw dip
    this.audio.playReloadClick();
    this.pushHudSnapshot();
  }

  public setControlMode(mode: ControlMode): void {
    if (this.controlMode === mode) return;
    this.controlMode = mode;
    if (mode === 'touch') {
      this.exitPointerLockSafe();
    }
    this.clearInputs();
    this.pushHudSnapshot();
  }

  public setLookSensitivity(value: number): void {
    this.lookSensitivity = Math.max(0.5, Math.min(2.5, Math.round(value * 10) / 10));
    this.pushHudSnapshot();
  }

  public toggleFullscreen(): void {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      if (!active) {
        const req = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
        if (req && typeof (req as Promise<void>).then === 'function') {
          (req as Promise<void>)
            .then(() => {
              this.handleFullscreenChange();
              if (this.isTouchDevice) {
                const orient = screen.orientation as ScreenOrientation & {
                  lock?: (o: string) => Promise<void>;
                };
                orient?.lock?.('landscape')?.catch?.(() => {});
              }
            })
            .catch(() => {});
        }
      } else {
        const ex = document.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
        if (ex && typeof (ex as Promise<void>).then === 'function') {
          (ex as Promise<void>).then(() => this.handleFullscreenChange()).catch(() => {});
        }
      }
    } catch {
      // Fullscreen unsupported inside restricted iframe
    }
  }

  public setTouchMove(moveX: number, moveY: number, sprint: boolean): void {
    this.touchMoveX = moveX;
    this.touchMoveY = moveY;
    this.touchSprint = sprint;
  }

  public applyTouchLook(deltaX: number, deltaY: number): void {
    if (this.state.phase !== 'playing') return;
    if (this.isPortrait && (this.isTouchDevice || this.controlMode === 'touch')) return;
    const { dYaw, dPitch } = computeTouchLookDelta(
      deltaX,
      deltaY,
      this.state.isAds,
      this.lookSensitivity
    );
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dPitch,
      -Math.PI * 0.45,
      Math.PI * 0.45
    );
  }

  public setTouchFire(held: boolean): void {
    if (this.state.phase !== 'playing') return;
    this.audio.unlock();
    if (held && !this.touchFireHeld) {
      this.touchFireJustPressed = true;
    }
    this.touchFireHeld = held;
  }

  public triggerTouchTapFire(): void {
    if (this.state.phase !== 'playing') return;
    this.audio.unlock();
    this.touchFireJustPressed = true;
  }

  public toggleAds(): void {
    if (this.state.phase !== 'playing') return;
    this.adsHeld = !this.adsHeld;
    this.state.isAds = this.adsHeld && !this.state.isReloading;
    this.pushHudSnapshot();
  }

  public triggerJump(): void {
    if (this.state.phase !== 'playing') return;
    this.jumpBufferTimer = 0.12;
  }

  public triggerReload(): void {
    if (this.state.phase !== 'playing') return;
    if (startWeaponReload(this.state)) {
      this.audio.playReloadClick();
      this.pushHudSnapshot();
    }
  }

  public triggerInteract(): void {
    if (this.state.phase !== 'playing') return;
    this.tryContextInteract();
  }

  private rebuildBarricadeObstacles(pierUnlocked: boolean): void {
    this.barricadeObstacles.length = 0;
    for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
      const obs = ARENA_OBSTACLES[i];
      if (obs.blocksUntilPierUnlocked && pierUnlocked) continue;
      if (obs.requiresPierUnlocked && !pierUnlocked) continue;
      this.barricadeObstacles.push({
        minX: obs.minX,
        maxX: obs.maxX,
        minZ: obs.minZ,
        maxZ: obs.maxZ,
      });
    }
  }

  public resetGame(): void {
    const keepMuted = this.state.muted;
    const keepPerf = this.state.perfVisible;
    const keepBest = this.state.bestWave;

    this.state = createInitialGameState(keepBest, keepMuted, keepPerf);
    this.pools.resetAll();
    this.barricades.reset();
    this.rebuildBarricadeObstacles(false);
    this.ai.reset();
    this.clearInputs();

    // Reset player transform
    this.playerX = CONFIG.PLAYER_SPAWN.x;
    this.playerY = CONFIG.PLAYER_EYE_HEIGHT;
    this.playerZ = CONFIG.PLAYER_SPAWN.z;
    this.playerVy = 0;
    this.playerGrounded = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.yaw = CONFIG.PLAYER_SPAWN.yaw;
    this.pitch = 0;
    this.recoilOffset = 0;
    this.muzzleFlashTimer = 0;
    this.spawnTimer = 0.4;

    // Reset Arena visuals
    this.arena.debrisGateGroup.visible = true;
    this.arena.debrisGateGroup.position.y = 0;
    this.viewmodels.flintlock.root.visible = true;
    this.viewmodels.smg.root.visible = false;
    this.viewmodels.flintlock.muzzleFlash.visible = false;
    this.viewmodels.smg.muzzleFlash.visible = false;

    this.crosshairAds.setProfile(WEAPON_ADS_PROFILES.flintlock);
    this.crosshairAds.reset(this.camera);
    this.camera.position.set(this.playerX, this.playerY, this.playerZ);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private clearInputs(): void {
    this.heldKeys.clear();
    this.mouseFireHeld = false;
    this.mouseFireJustPressed = false;
    this.adsHeld = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchFireHeld = false;
    this.touchFireJustPressed = false;
    this.state.isAds = false;
  }

  private requestPointerLockSafe(): void {
    if (this.controlMode === 'touch') return;
    try {
      if (document.pointerLockElement !== this.renderer.domElement) {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Headless or browser restriction: game remains fully playable
    }
  }

  private exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore
    }
  }

  private handlePointerLockChange(): void {
    const isLocked = document.pointerLockElement === this.renderer.domElement;
    if (isLocked) {
      this.hadPointerLock = true;
      this.skipNextMouseMove = true;
    } else if (this.hadPointerLock) {
      this.hadPointerLock = false;
      if (this.state.phase === 'playing') {
        this.pauseGame();
      }
    }
  }

  private handleFullscreenChange(): void {
    if (this.disposed) return;
    const docFs = document as Document & { webkitFullscreenElement?: Element | null };
    this.isFullscreen = Boolean(document.fullscreenElement || docFs.webkitFullscreenElement);
    this.handleResize();
    this.pushHudSnapshot();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const w = this.container.clientWidth || vw;
    const h = Math.max(1, this.container.clientHeight || vh);
    const nextPortrait = h > w;
    if (nextPortrait !== this.isPortrait) {
      this.isPortrait = nextPortrait;
      if (nextPortrait) this.clearInputs();
      this.pushHudSnapshot();
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.state.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (e.code === 'KeyP') {
      e.preventDefault();
      this.togglePerfOverlay();
      return;
    }

    if (e.code === 'KeyM') {
      e.preventDefault();
      this.toggleMute();
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.state.phase === 'playing' && this.barricades.isPlacing()) {
        this.barricades.cancelPlacement();
        this.pushHudSnapshot();
        return;
      }
      if (this.state.phase === 'playing') this.pauseGame();
      else if (this.state.phase === 'paused') this.resumeGame();
      return;
    }

    if (this.state.phase !== 'playing') return;

    this.heldKeys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      this.jumpBufferTimer = 0.12;
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.audio.unlock();
      const placed = this.barricades.handleInteractKey();
      if (placed) {
        this.audio.playPurchase();
      } else if (this.barricades.isPlacing()) {
        this.audio.playReloadClick();
      }
      this.pushHudSnapshot();
    } else if (e.code === 'KeyR') {
      if (startWeaponReload(this.state)) {
        this.audio.playReloadClick();
        this.pushHudSnapshot();
      }
    } else if (e.code === 'Digit1') {
      this.switchWeapon('flintlock');
    } else if (e.code === 'Digit2') {
      this.switchWeapon('smg');
    } else if (e.code === 'KeyF') {
      this.tryContextInteract();
    } else if (e.code === 'KeyQ' || e.code === 'KeyV') {
      this.adsHeld = !this.adsHeld;
    } else if (e.code === 'KeyH') {
      this.hitboxDebug.toggle();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.state.phase !== 'playing' || this.controlMode === 'touch') return;
    if (this.skipNextMouseMove) {
      this.skipNextMouseMove = false;
      return;
    }
    if (document.pointerLockElement === this.renderer.domElement || (e.buttons & 1) !== 0) {
      if (Math.abs(e.movementX) > 150 || Math.abs(e.movementY) > 150) return;
      const dx = THREE.MathUtils.clamp(e.movementX, -80, 80);
      const dy = THREE.MathUtils.clamp(e.movementY, -80, 80);
      const sens = this.crosshairAds.getMouseSensitivity(0.0022 * this.lookSensitivity);
      this.yaw -= dx * sens;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - dy * sens,
        -Math.PI * 0.45,
        Math.PI * 0.45
      );
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.state.phase !== 'playing' || this.controlMode === 'touch') return;
    this.audio.unlock();
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.requestPointerLockSafe();
    }
    if (e.button === 2 && this.barricades.isPlacing()) {
      this.barricades.cancelPlacement();
      this.adsHeld = false;
      this.crosshairAds.setAdsHeld(false);
      e.preventDefault();
      this.pushHudSnapshot();
      return;
    }
    if (e.button === 0) {
      this.mouseFireHeld = true;
      this.mouseFireJustPressed = true;
    } else if (e.button === 2) {
      this.adsHeld = true;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) this.mouseFireHeld = false;
    else if (e.button === 2) this.adsHeld = false;
  }

  private getContextualPrompt(): {
    prompt: string | null;
    itemName: string | null;
    cost: number | null;
    affordable: boolean;
    kind: 'wallbuy' | 'gate' | 'perk' | null;
  } {
    if (this.state.phase !== 'playing') {
      return { prompt: null, itemName: null, cost: null, affordable: false, kind: null };
    }

    const dxWall = this.playerX - CONFIG.WALL_BUY_POS.x;
    const dzWall = this.playerZ - CONFIG.WALL_BUY_POS.z;
    if (dxWall * dxWall + dzWall * dzWall <= CONFIG.INTERACT_RANGE * CONFIG.INTERACT_RANGE) {
      const ownsSmg = this.state.ownedWeapons.includes('smg');
      if (!ownsSmg) {
        return {
          prompt: `[F] Buy Corsair SMG — ${CONFIG.SMG_BUY_COST} Doubloons`,
          itemName: 'Corsair SMG',
          cost: CONFIG.SMG_BUY_COST,
          affordable: this.state.doubloons >= CONFIG.SMG_BUY_COST,
          kind: 'wallbuy',
        };
      }
      const smgAmmo = this.state.weaponAmmo.smg;
      if (smgAmmo.mag < WEAPONS.smg.magSize || smgAmmo.reserve < WEAPONS.smg.maxReserve) {
        return {
          prompt: `[F] Refill Corsair SMG Ammo — ${CONFIG.SMG_AMMO_COST} Doubloons`,
          itemName: 'SMG Ammo',
          cost: CONFIG.SMG_AMMO_COST,
          affordable: this.state.doubloons >= CONFIG.SMG_AMMO_COST,
          kind: 'wallbuy',
        };
      }
      return {
        prompt: 'Corsair SMG Ammo Full',
        itemName: 'Ammo Full',
        cost: null,
        affordable: true,
        kind: 'wallbuy',
      };
    }

    const dxPerk = this.playerX - CONFIG.PERK_JUGG_POS.x;
    const dzPerk = this.playerZ - CONFIG.PERK_JUGG_POS.z;
    if (dxPerk * dxPerk + dzPerk * dzPerk <= CONFIG.INTERACT_RANGE * CONFIG.INTERACT_RANGE) {
      if (!this.state.hasIronKraken) {
        return {
          prompt: `[F] Drink Iron Kraken Rum (${CONFIG.PERK_JUGG_MAX_HP} HP) — ${CONFIG.PERK_JUGG_COST} Doubloons`,
          itemName: 'Iron Kraken',
          cost: CONFIG.PERK_JUGG_COST,
          affordable: this.state.doubloons >= CONFIG.PERK_JUGG_COST,
          kind: 'perk',
        };
      }
      return {
        prompt: `Iron Kraken Rum Active (${CONFIG.PERK_JUGG_MAX_HP} Max HP)`,
        itemName: 'Iron Kraken',
        cost: null,
        affordable: true,
        kind: 'perk',
      };
    }

    if (!this.state.pierUnlocked) {
      const dxGate = this.playerX - CONFIG.PIER_GATE_POS.x;
      const dzGate = this.playerZ - CONFIG.PIER_GATE_POS.z;
      if (dxGate * dxGate + dzGate * dzGate <= (CONFIG.INTERACT_RANGE + 0.6) * (CONFIG.INTERACT_RANGE + 0.6)) {
        return {
          prompt: `[F] Clear Pier Debris — ${CONFIG.PIER_GATE_COST} Doubloons`,
          itemName: 'Pier Gate',
          cost: CONFIG.PIER_GATE_COST,
          affordable: this.state.doubloons >= CONFIG.PIER_GATE_COST,
          kind: 'gate',
        };
      }
    }

    return { prompt: null, itemName: null, cost: null, affordable: false, kind: null };
  }

  private tryContextInteract(): void {
    const ctx = this.getContextualPrompt();
    if (!ctx.kind) return;

    if (ctx.kind === 'wallbuy') {
      const res = tryBuySmgOrAmmo(this.state);
      if (res === 'bought_smg' || res === 'bought_ammo') {
        this.viewmodels.flintlock.root.visible = false;
        this.viewmodels.smg.root.visible = true;
        this.crosshairAds.setProfile(WEAPON_ADS_PROFILES.smg);
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.WALL_BUY_POS.x + 1.0,
          1.4,
          CONFIG.WALL_BUY_POS.z,
          10,
          CONFIG.COLORS.CURSED_EMERALD
        );
        this.pushHudSnapshot();
      }
    } else if (ctx.kind === 'perk') {
      const res = tryBuyIronKraken(this.state);
      if (res === 'bought') {
        this.audio.playPerkPurchase();
        this.pools.spawnSparks(
          CONFIG.PERK_JUGG_POS.x,
          1.5,
          CONFIG.PERK_JUGG_POS.z,
          16,
          0xff4d5a
        );
        this.pushHudSnapshot();
      }
    } else if (ctx.kind === 'gate') {
      const res = tryUnlockPier(this.state);
      if (res === 'unlocked') {
        this.arena.debrisGateGroup.visible = false;
        this.rebuildBarricadeObstacles(true);
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.PIER_GATE_POS.x,
          1.2,
          CONFIG.PIER_GATE_POS.z,
          18,
          CONFIG.COLORS.GOLD_DOUBLOON
        );
        this.pushHudSnapshot();
      }
    }
  }

  private tryFireWeapon(): void {
    const spec = WEAPONS[this.state.activeWeapon];
    const ammo = this.state.weaponAmmo[this.state.activeWeapon];

    if (this.state.isReloading || this.state.fireCooldown > 0) return;

    if (ammo.mag <= 0) {
      if (startWeaponReload(this.state)) {
        this.audio.playReloadClick();
        this.pushHudSnapshot();
      }
      return;
    }

    ammo.mag -= 1;
    this.state.fireCooldown = 1 / spec.fireRate;
    this.recoilOffset = Math.min(0.16, this.recoilOffset + spec.recoilKick);
    this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + (spec.id === 'flintlock' ? 0.18 : 0.09));
    this.crosshairAds.onWeaponFire(spec.id === 'flintlock' ? 1.15 : 0.75);
    this.muzzleFlashTimer = 0.045;
    this.viewmodels[this.state.activeWeapon].muzzleFlash.visible = true;
    this.audio.playGunshot(spec.id);

    // Raycast from camera center with slight ADS/hip spread
    const spread = this.state.isAds ? spec.spreadAds : spec.spreadHip;
    _rayOrigin.copy(this.camera.position);
    _rayDir.set(
      (Math.random() - 0.5) * spread * 2,
      (Math.random() - 0.5) * spread * 2,
      -1
    );
    _camEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    _rayDir.applyEuler(_camEuler).normalize();

    _raycaster.set(_rayOrigin, _rayDir);
    _raycaster.near = 0.1;
    _raycaster.far = spec.range;

    // 1. Check arena obstacle occlusion (skip debris gate mesh when pier unlocked)
    let wallDist = spec.range;
    const wallHits = _raycaster.intersectObjects(this.arena.collidableMeshes, false);
    for (let i = 0; i < wallHits.length; i++) {
      const hitObj = wallHits[i].object;
      if (!this.arena.debrisGateGroup.visible && hitObj.parent === this.arena.debrisGateGroup) {
        continue;
      }
      wallDist = wallHits[i].distance;
      break;
    }

    // 2. Check zero-allocation analytical capsule + head sphere Rombie hitboxes
    let endPointX = _rayOrigin.x + _rayDir.x * wallDist;
    let endPointY = _rayOrigin.y + _rayDir.y * wallDist;
    let endPointZ = _rayOrigin.z + _rayDir.z * wallDist;

    let hitRombie = false;
    const didHit = raycastRombies(
      _rayOrigin,
      _rayDir,
      this.pools.hitboxTargets,
      this.pools.hitboxTargets.length,
      wallDist,
      _hitResult
    );

    if (didHit) {
      endPointX = _hitResult.hitX;
      endPointY = _hitResult.hitY;
      endPointZ = _hitResult.hitZ;

      const entity = this.pools.rombies[_hitResult.targetIndex];
      if (entity && entity.active && !entity.isDying) {
        hitRombie = true;
        const isHeadshot = _hitResult.zone === 'head';
        const dmg = calculateShotDamage(spec.damage, isHeadshot);
        entity.hp -= dmg;
        this.ai.triggerHitReaction(entity, isHeadshot);

        const killed = entity.hp <= 0;
        const reward = calculateHitReward(killed, isHeadshot);
        awardDoubloons(this.state, reward);

        this.state.hitmarkerTimer = 0.16;
        this.state.hitmarkerKind = isHeadshot || killed ? 'crit' : 'hit';
        this.crosshairAds.triggerHitmarker(killed ? 'kill' : isHeadshot ? 'head' : 'body');

        if (isHeadshot) {
          this.audio.playHeadshotDing();
          this.state.hitstopTimer = 0.032;
        } else {
          this.audio.playBodyHit();
        }

        this.pools.spawnSparks(
          endPointX,
          endPointY,
          endPointZ,
          isHeadshot || killed ? 10 : 5,
          isHeadshot ? CONFIG.COLORS.GOLD_DOUBLOON : CONFIG.COLORS.CURSED_EMERALD
        );

        if (killed) {
          this.pools.markRombieDying(entity);
          this.state.kills += 1;
          this.state.waveKills += 1;
          if (isHeadshot) this.state.headshots += 1;
        }
      }
    }

    if (!hitRombie && wallDist < spec.range) {
      this.pools.spawnSparks(endPointX, endPointY, endPointZ, 4, 0xd9c298);
    }

    // Spawn bullet tracer from muzzle world position to impact point
    const activeRig = this.viewmodels[this.state.activeWeapon];
    activeRig.muzzleFlash.getWorldPosition(_muzzleWorld);
    this.pools.spawnTracer(
      _muzzleWorld.x,
      _muzzleWorld.y,
      _muzzleWorld.z,
      endPointX,
      endPointY,
      endPointZ,
      spec.tracerColor
    );

    if (ammo.mag === 0) {
      if (startWeaponReload(this.state)) {
        this.audio.playReloadClick();
      }
    }
    this.pushHudSnapshot();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = Math.max(0.0001, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedTime += dt;

    // FPS tracking
    this.fpsAccumTime += rawDt;
    this.fpsFrameCount += 1;
    if (this.fpsAccumTime >= 0.4) {
      this.currentFps = this.fpsFrameCount / this.fpsAccumTime;
      this.fpsAccumTime = 0;
      this.fpsFrameCount = 0;
    }

    // Ambient world animation (water shimmer, lantern flicker, galleon bob, perk beacon spin)
    this.arena.waterMesh.position.y = -0.75 + Math.sin(this.elapsedTime * 1.1) * 0.06;
    this.arena.galleonGroup.rotation.z = Math.sin(this.elapsedTime * 0.8) * 0.025;
    if (this.arena.perkBeacon) {
      this.arena.perkBeacon.rotation.y = this.elapsedTime * 1.4;
    }
    for (let i = 0; i < this.arena.lanternFlames.length; i++) {
      const s = 0.9 + Math.sin(this.elapsedTime * 8 + i * 1.7) * 0.14;
      this.arena.lanternFlames[i].scale.setScalar(s);
    }

    if (this.state.phase === 'title') {
      this.updateTitleCameraTour(dt);
    } else if (this.state.phase === 'playing') {
      this.updatePlaying(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private updateTitleCameraTour(_dt: number): void {
    // Smooth atmospheric orbit across the moonlit Cursed Courtyard
    const angle = this.elapsedTime * 0.14;
    const radius = 15.5;
    this.camera.position.set(
      Math.sin(angle) * radius,
      5.6 + Math.sin(this.elapsedTime * 0.4) * 0.5,
      Math.cos(angle) * radius
    );
    this.camera.lookAt(2, 1.4, -4);
    this.weaponPivot.visible = false;
  }

  private updatePlaying(dt: number): void {
    this.weaponPivot.visible = true;

    // Pause simulation cleanly while portrait guard is active on touch devices
    if (this.isPortrait && (this.isTouchDevice || this.controlMode === 'touch')) {
      return;
    }

    // 1. Hitstop freeze timer (camera shake, flashes, tracers keep ticking smoothly)
    if (this.state.hitstopTimer > 0) {
      this.state.hitstopTimer = Math.max(0, this.state.hitstopTimer - dt);
    }
    const simDt = this.state.hitstopTimer > 0 ? 0 : dt;

    // Decay HUD / camera feedback timers
    if (this.state.hitmarkerTimer > 0) this.state.hitmarkerTimer = Math.max(0, this.state.hitmarkerTimer - dt);
    if (this.state.damageFlash > 0) this.state.damageFlash = Math.max(0, this.state.damageFlash - dt * 2.8);
    if (this.state.cameraTrauma > 0) this.state.cameraTrauma = Math.max(0, this.state.cameraTrauma - dt * 2.4);
    if (this.state.waveBannerTimer > 0) this.state.waveBannerTimer = Math.max(0, this.state.waveBannerTimer - dt);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.viewmodels.flintlock.muzzleFlash.visible = false;
        this.viewmodels.smg.muzzleFlash.visible = false;
      }
    }

    // 2. Player Movement, Sprint & Jump (Desktop WASD + Virtual Joystick combined)
    const keyForward = (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
                       (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const keyRight = (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
                     (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);
    const moveForward = Math.max(-1, Math.min(1, keyForward + this.touchMoveY));
    const moveRight = Math.max(-1, Math.min(1, keyRight + this.touchMoveX));
    const isMoving = Math.abs(moveForward) > 0.01 || Math.abs(moveRight) > 0.01;

    this.state.isAds = this.adsHeld && !this.state.isReloading;

    const wantsSprint =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.touchSprint) &&
      isMoving &&
      !this.state.isAds &&
      this.state.stamina > 2;

    if (wantsSprint) {
      this.state.stamina = Math.max(0, this.state.stamina - CONFIG.STAMINA_DRAIN_PER_SEC * simDt);
      this.state.staminaRegenTimer = CONFIG.STAMINA_REGEN_DELAY;
    } else {
      if (this.state.staminaRegenTimer > 0) {
        this.state.staminaRegenTimer = Math.max(0, this.state.staminaRegenTimer - simDt);
      } else {
        this.state.stamina = Math.min(
          CONFIG.STAMINA_MAX,
          this.state.stamina + CONFIG.STAMINA_REGEN_PER_SEC * simDt
        );
      }
    }

    const moveSpeed = this.state.isAds
      ? CONFIG.PLAYER_SPEED_ADS
      : wantsSprint
      ? CONFIG.PLAYER_SPEED_SPRINT
      : CONFIG.PLAYER_SPEED_WALK;

    _forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let moveX = _forwardVec.x * moveForward + _rightVec.x * moveRight;
    let moveZ = _forwardVec.z * moveForward + _rightVec.z * moveRight;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1.0) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    this.playerX += moveX * moveSpeed * simDt;
    this.playerZ += moveZ * moveSpeed * simDt;
    resolveArenaMovement(
      this.playerX,
      this.playerZ,
      CONFIG.PLAYER_RADIUS,
      this.state.pierUnlocked,
      undefined,
      _pushScratch
    );
    this.barricades.resolveCircleCollision(
      _pushScratch.x,
      _pushScratch.z,
      CONFIG.PLAYER_RADIUS,
      _pushScratch
    );
    this.playerX = _pushScratch.x;
    this.playerZ = _pushScratch.z;

    // Jump with coyote time & input buffer
    if (this.playerGrounded) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - simDt);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - simDt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVy = CONFIG.PLAYER_JUMP_VELOCITY;
      this.playerGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    if (!this.playerGrounded) {
      this.playerVy -= CONFIG.GRAVITY * simDt;
      this.playerY += this.playerVy * simDt;
      if (this.playerY <= CONFIG.PLAYER_EYE_HEIGHT) {
        this.playerY = CONFIG.PLAYER_EYE_HEIGHT;
        this.playerVy = 0;
        this.playerGrounded = true;
      }
    }

    // Health slow regen out of danger
    if (this.state.hpRegenTimer > 0) {
      this.state.hpRegenTimer = Math.max(0, this.state.hpRegenTimer - simDt);
    } else if (this.state.hp < this.state.maxHp) {
      this.state.hp = Math.min(this.state.maxHp, this.state.hp + CONFIG.PLAYER_HP_REGEN_PER_SEC * simDt);
    }

    // 3. Weapon Cooldown, Reload & Firing
    if (this.state.fireCooldown > 0) {
      this.state.fireCooldown = Math.max(0, this.state.fireCooldown - dt);
    }
    if (this.state.isReloading) {
      this.state.reloadTimer -= dt;
      if (this.state.reloadTimer <= 0) {
        finishWeaponReload(this.state);
      }
    }

    const activeSpec = WEAPONS[this.state.activeWeapon];
    const wantsFire = activeSpec.semiAuto
      ? this.mouseFireJustPressed || this.touchFireJustPressed
      : this.mouseFireHeld ||
        this.touchFireHeld ||
        this.mouseFireJustPressed ||
        this.touchFireJustPressed;
    this.mouseFireJustPressed = false;
    this.touchFireJustPressed = false;
    if (wantsFire) {
      this.tryFireWeapon();
    }

    // 4. Camera ADS Zoom, Dynamic Crosshair & Viewmodel Sway
    this.crosshairAds.setAdsHeld(this.state.isAds);
    this.crosshairAds.update(
      dt,
      this.camera,
      this.weaponPivot,
      isMoving ? Math.min(1, moveLen) : 0,
      wantsSprint
    );

    const shake = this.state.cameraTrauma * this.state.cameraTrauma;
    const shakePitch = shake * (Math.random() - 0.5) * 0.045;
    const shakeYaw = shake * (Math.random() - 0.5) * 0.045;

    if (isMoving && this.playerGrounded) {
      this.walkBobPhase += moveSpeed * dt * 1.45;
    }
    const headBob = isMoving && this.playerGrounded ? Math.sin(this.walkBobPhase * 2) * 0.032 : 0;

    this.camera.position.set(this.playerX, this.playerY + headBob, this.playerZ);
    this.camera.rotation.set(this.pitch + shakePitch, this.yaw + shakeYaw, 0, 'YXZ');

    // Subtle walk bob & reload dip layered cleanly over spring-damped ADS viewmodel pose
    this.recoilOffset = THREE.MathUtils.damp(this.recoilOffset, 0, 18, dt);
    const adsAlpha = this.crosshairAds.getAdsAlpha();
    if (isMoving && !this.state.isReloading) {
      this.weaponPivot.position.y += Math.sin(this.walkBobPhase * 2) * 0.008 * (1 - adsAlpha * 0.7);
    }
    if (this.state.isReloading) {
      this.weaponPivot.position.y -= 0.12;
      this.weaponPivot.rotation.x -= 0.45;
    } else if (this.recoilOffset > 0.001) {
      this.weaponPivot.position.z += this.recoilOffset * 0.35;
    }

    // 5. Sandbag Barricades, High Tide Wave Spawner & AI Update
    this.barricades.update(
      dt,
      this.camera,
      this.playerX,
      this.playerZ,
      this.yaw,
      CONFIG.COURTYARD_BOUNDS.maxX,
      this.barricadeObstacles,
      this.barricadeSpawnZones,
      this.state.pierUnlocked
    );

    this.updateWavesAndSpawns(simDt);
    this.ai.update(
      simDt,
      this.pools,
      this.playerX,
      this.playerZ,
      this.state.pierUnlocked,
      this.elapsedTime,
      this.barricades,
      {
        onPlayerHit: (dmg) => {
          const dead = applyDamageToPlayer(this.state, dmg);
          this.audio.playPlayerHurt();
          if (dead) {
            this.saveBestWave(this.state.bestWave);
            this.exitPointerLockSafe();
            this.syncBodyState();
          }
          this.pushHudSnapshot();
        },
        onRombieWindup: () => {
          this.audio.playRombieWindup();
        },
        onRombieDespawn: () => {
          // Keeps HUD count synced cleanly
        },
        onBarricadeHit: (broken, bx, bz) => {
          this.audio.playBodyHit();
          this.pools.spawnSparks(
            bx,
            0.9,
            bz,
            broken ? 14 : 4,
            broken ? 0x8f7954 : 0xcfb98f
          );
          if (broken) {
            this.pushHudSnapshot();
          }
        },
      }
    );

    // 6. Optional [H] Hitbox Debug Wireframes + Pooled Tracers & Sparks
    this.hitboxDebug.sync(this.pools.hitboxTargets, this.pools.hitboxTargets.length);
    this.pools.updateEffects(dt);

    // 7. Throttled HUD React sync (<= 12 Hz)
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.085) {
      this.hudSyncTimer = 0;
      this.pushHudSnapshot();
    }
  }

  private updateWavesAndSpawns(simDt: number): void {
    const waveCfg = calculateWaveConfig(this.state.wave);

    // Advance to next High Tide round once wave cleared
    if (this.state.waveKills >= this.state.waveTotalToSpawn && this.pools.getActiveLivingCount() === 0) {
      this.state.waveTransitionTimer += simDt;
      if (this.state.waveTransitionTimer >= 2.2) {
        this.state.wave += 1;
        this.state.bestWave = Math.max(this.state.bestWave, this.state.wave);
        this.saveBestWave(this.state.bestWave);
        const nextCfg = calculateWaveConfig(this.state.wave);
        this.state.waveTotalToSpawn = nextCfg.totalRombies;
        this.state.waveSpawned = 0;
        this.state.waveKills = 0;
        this.state.waveTransitionTimer = 0;
        this.state.waveBannerTimer = 2.6;
        this.audio.playFoghornRoundStart();
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.state.waveSpawned >= this.state.waveTotalToSpawn) return;

    this.spawnTimer -= simDt;
    if (this.spawnTimer <= 0 && this.pools.getActiveLivingCount() < CONFIG.MAX_ACTIVE_ROMBIES) {
      this.spawnTimer = waveCfg.spawnInterval;

      // Pick valid spawn point without per-spawn array allocation
      let validCount = 0;
      for (let i = 0; i < ROMBIE_SPAWN_POINTS.length; i++) {
        if (!ROMBIE_SPAWN_POINTS[i].requiresPier || this.state.pierUnlocked) validCount++;
      }
      let pick = Math.floor(Math.random() * Math.max(1, validCount));
      let sp = ROMBIE_SPAWN_POINTS[0];
      for (let i = 0; i < ROMBIE_SPAWN_POINTS.length; i++) {
        if (!ROMBIE_SPAWN_POINTS[i].requiresPier || this.state.pierUnlocked) {
          if (pick === 0) {
            sp = ROMBIE_SPAWN_POINTS[i];
            break;
          }
          pick--;
        }
      }

      const jitterX = (Math.random() - 0.5) * 2.0;
      const jitterZ = (Math.random() - 0.5) * 2.0;
      const archetype = pickRombieArchetype(this.state.wave, Math.random());

      const spawned = this.pools.spawnRombie(
        archetype,
        sp.x + jitterX,
        sp.z + jitterZ,
        waveCfg.walkSpeed,
        waveCfg.hpMultiplier,
        waveCfg.sprinterSpeed
      );
      if (spawned) {
        this.state.waveSpawned += 1;
      }
    }
  }

  private pushHudSnapshot(): void {
    const ctx = this.getContextualPrompt();
    const snapshot = buildHudSnapshot(
      this.state,
      ctx.prompt,
      ctx.affordable,
      this.currentFps,
      this.renderer.info.render.calls,
      this.pools.getActiveLivingCount(),
      ctx.itemName,
      ctx.cost,
      this.controlMode,
      this.isTouchDevice,
      this.isPortrait,
      this.lookSensitivity,
      this.isFullscreen,
      this.barricades.isPlacing(),
      this.barricades.isPreviewValid(),
      this.barricades.getActiveCount(),
      BARRICADE_CONFIG.maxActiveBarricades
    );
    if (this.lastHudSnapshot && hudSnapshotsEqual(this.lastHudSnapshot, snapshot)) {
      return;
    }
    this.lastHudSnapshot = snapshot;
    this.onHudUpdate(snapshot);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.boundResize);
    window.visualViewport?.removeEventListener('resize', this.boundResize);
    document.removeEventListener('fullscreenchange', this.boundFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.boundFullscreenChange);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);

    this.exitPointerLockSafe();
    this.barricades.dispose();
    this.hitboxDebug.dispose();
    this.pools.dispose();
    this.assets.dispose();
    this.audio.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
