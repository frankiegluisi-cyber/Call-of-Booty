import * as THREE from 'three';
import {
  ALL_WEAPONS,
  ARENA_OBSTACLES,
  CONFIG,
  getEffectiveWeaponSpec,
  MYSTERY_BOX_POOL,
  ROMBIE_SPAWN_POINTS,
  WEAPONS,
  WeaponId,
} from './config';
import {
  calculateBallisticDamage,
  calculateWeaponSpreadDeg,
  calculateWeaponSpreadRad,
  computeWeaponRecoilImpulse,
  createHoldBreathState,
  HoldBreathState,
  resolveLastWeaponSwapTarget,
  shouldAutoReloadWeapon,
  stepHoldBreath,
  WeaponRecoilImpulse,
  WeaponSpec,
} from './weapons';
import {
  findNearestPerk,
  getPerkModifiers,
  isPerkOwned,
  PERK_SPECS,
  PerkId,
  tryBuyPerk,
} from './perks';
import {
  applyDamageToPlayer,
  ArmoryWeaponId,
  awardDoubloons,
  buildHudSnapshot,
  calculateHitReward,
  calculateWaveConfig,
  clampLookPitch,
  computeDesktopMouseAimDelta,
  computeShotPelletReward,
  computeTouchLookDelta,
  ControlMode,
  createInitialGameState,
  DESKTOP_MOUSE_MAX_DELTA,
  findMeleeCutlassTarget,
  GameState,
  hasAnyWeaponNeedingAmmo,
  HudSnapshot,
  hudSnapshotsEqual,
  MouseAimDeltaResult,
  MousePointerTrackState,
  pickRombieArchetype,
  PowerUpKind,
  resolveArenaMovement,
  resolveInitialControlMode,
  startWeaponReload,
  stepMysteryBox,
  stepPlayerHealthRegen,
  stepWeaponReload,
  tryBuyAmmoBox,
  tryBuyArmoryWeapon,
  tryBuyClaymorePack,
  tryBuyGrenadePack,
  tryBuySmgOrAmmo,
  tryCancelWeaponReload,
  tryConsumeClaymore,
  tryConsumeGrenade,
  tryHireMercenary,
  tryHireRiotDuo,
  tryOpenArmoryDoor,
  tryPackAPunchWeapon,
  trySpinMysteryBox,
  tryTakeMysteryBoxWeapon,
  tryUnlockPier,
} from './state';
import {
  ArenaBuildResult,
  AssetFactory,
  DEFAULT_WEAPON_ATTACH_POINTS,
  WeaponViewmodelRig,
} from './assets';
import { GlbAssetManager } from './glbAssets';
import { BallisticHitCallbacks, ObjectPools } from './pools';
import { RombieAI } from './ai';
import { AudioEngine } from './audio';
import { AdsWeaponProfile, CrosshairAdsController, DEFAULT_ADS_PROFILE } from './crosshairAds';
import { CombatHudController, FloatingPointKind } from './combatHud';
import {
  createHitResult,
  createWorldHitResult,
  HitboxDebugVisualizer,
  HitZone,
  raycastArenaObstacles,
  raycastArmoryDoors,
  raycastArmoryWindows,
  raycastBarricades,
  raycastRombies,
  raycastRombiesPiercing,
  sampleSpreadDirection,
  WorldSurfaceKind,
} from './hitboxes';
import { AabbZone, BARRICADE_CONFIG, BarricadeSystem, CircleZone } from './barricades';
import { stepBarricadeTurrets, TURRET_AWARDS_POINTS } from './turret';
import {
  ArmoryDoorSystem,
  createPlayerWindowRepairState,
  PlayerWindowRepairState,
  stepPlayerWindowRepair,
} from './armory';
import { MERC_REPAIR_AWARDS_POINTS, MercenaryCompanion } from './mercenary';
import { computeRiotBombZombieDamage, RIOT_DUO_CONFIG, RiotDuoSystem } from './riotDuo';
import { GUNPLAY_TUNING } from './tuning';
import {
  AdsMode,
  CrouchMode,
  GamepadActionState,
  GamepadAdapter,
  InputSource,
  loadGamepadAdsModeSetting,
  loadGamepadAdsSensScaleSetting,
  loadGamepadCrouchModeSetting,
  loadGamepadDeadzoneSetting,
  loadGamepadEnabledSetting,
  loadGamepadLeftDeadzoneSetting,
  loadGamepadRightDeadzoneSetting,
  resolveGamepadAdsState,
  saveGamepadAdsModeSetting,
  saveGamepadAdsSensScaleSetting,
  saveGamepadCrouchModeSetting,
  saveGamepadDeadzoneSetting,
  saveGamepadEnabledSetting,
  saveGamepadLeftDeadzoneSetting,
  saveGamepadRightDeadzoneSetting,
  shouldIgnoreAccidentalTouch,
  shouldShowTouchControls,
  stepGamepadSprintLatch,
} from './gamepad';

// Pre-allocated zero-GC scratch objects
const _rayOrigin = new THREE.Vector3();
const _baseRayDir = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pushScratch = { x: 0, z: 0 };
const _hitResult = createHitResult();
const _worldHit = createWorldHitResult();
const _pierceResults = [
  createHitResult(),
  createHitResult(),
  createHitResult(),
  createHitResult(),
];
const _fogBaseColor = new THREE.Color(CONFIG.COLORS.SKY_FOG);
const _fogCursedColor = new THREE.Color(0x0c2720);
const _papPulseColor = new THREE.Color();
const _papColorA = new THREE.Color(0x5a0d70);
const _papColorB = new THREE.Color(0x523907);

function getSurfaceSparkColor(surface: WorldSurfaceKind): number {
  switch (surface) {
    case 'wood':
      return 0xc89658;
    case 'metal':
      return 0xaee8ff;
    case 'stone':
      return 0xc7c3b8;
    case 'ground':
      return 0xcfb98f;
    default:
      return 0xd9c298;
  }
}



const DEG_TO_RAD = Math.PI / 180;
// Scales first-person viewmodel & local translations strictly inside PLAYER_RADIUS (0.55m)
// with camera.near = 0.04 so barrels never clip through walls, doors, or barricades (0 extra passes)
const VIEWMODEL_SCALE = GUNPLAY_TUNING.viewmodelScale;

function buildAdsProfile(
  id: WeaponId,
  baseGapPx: number,
  moveBloomPx: number,
  sprintBloomPx: number,
  shotBloomKickPx: number,
  maxBloomPx: number,
  swayScale = 1.0
): AdsWeaponProfile {
  const spec = WEAPONS[id];
  const attach = DEFAULT_WEAPON_ATTACH_POINTS[id];
  return {
    ...DEFAULT_ADS_PROFILE,
    hipPos: [
      attach.hipPos[0] * VIEWMODEL_SCALE,
      attach.hipPos[1] * VIEWMODEL_SCALE,
      attach.hipPos[2] * VIEWMODEL_SCALE,
    ],
    adsPos: [
      attach.adsPos[0] * VIEWMODEL_SCALE,
      attach.adsPos[1] * VIEWMODEL_SCALE,
      attach.adsPos[2] * VIEWMODEL_SCALE,
    ],
    hipFov: CONFIG.FOV_HIP,
    adsFov: spec.adsFov,
    adsTimeS: spec.adsTimeS,
    adsSensitivityScale: spec.adsSensitivityScale,
    hasScopeOverlay: spec.hasScopeOverlay === true,
    recoilKickZ: spec.recoilKickZ,
    recoilPitchDeg: spec.recoilPitchDeg,
    recoilYawRangeDeg: spec.recoilYawRangeDeg,
    recoilRollDeg: spec.recoilRollDeg,
    recoilRecoveryRate: spec.recoilRecoveryRate,
    swayScale,
    viewmodelPosScale: VIEWMODEL_SCALE,
    baseGapPx,
    moveBloomPx,
    sprintBloomPx,
    shotBloomKickPx,
    maxBloomPx,
  };
}

const WEAPON_ADS_PROFILES: Record<WeaponId, AdsWeaponProfile> = {
  flintlock: buildAdsProfile('flintlock', 9, 7, 16, 10, 34, 0.85),
  smg: buildAdsProfile('smg', 12, 8, 18, 7, 38, 0.92),
  rifle: buildAdsProfile('rifle', 10, 8, 18, 8, 38, 1.0),
  shotgun: buildAdsProfile('shotgun', 20, 9, 20, 15, 48, 1.1),
  lmg: buildAdsProfile('lmg', 15, 10, 22, 6, 46, 1.2),
  sniper: buildAdsProfile('sniper', 14, 12, 24, 16, 48, 1.35),
  raygun: buildAdsProfile('raygun', 10, 6, 15, 9, 32, 0.85),
  lavalauncher: buildAdsProfile('lavalauncher', 16, 10, 20, 14, 44, 1.15),
  chaingun: buildAdsProfile('chaingun', 16, 10, 20, 5, 46, 1.25),
  cutlass_carbine: buildAdsProfile('cutlass_carbine', 10, 7, 17, 7, 34, 0.95),
  trench_auto: buildAdsProfile('trench_auto', 21, 9, 20, 13, 48, 1.12),
  harpoon_rail: buildAdsProfile('harpoon_rail', 11, 9, 20, 14, 40, 1.15),
};

const BEST_WAVE_STORAGE_KEY = 'cob_rombies_best_wave';
const _mouseAimOut: MouseAimDeltaResult = { dx: 0, dy: 0, applied: false };
const _recoilImpulseOut: WeaponRecoilImpulse = {
  pitchVelRad: 0,
  yawVelRad: 0,
  rollVelRad: 0,
  kickZ: 0,
};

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
  private glbAssets: GlbAssetManager | null = null;
  private arena: ArenaBuildResult;
  private pools: ObjectPools;
  private ai: RombieAI;
  private audio: AudioEngine;
  private crosshairAds: CrosshairAdsController;
  private combatHud: CombatHudController;
  private hitboxDebug: HitboxDebugVisualizer;
  private barricades: BarricadeSystem;
  private armory: ArmoryDoorSystem;
  private mercenary: MercenaryCompanion;
  private riotDuo: RiotDuoSystem;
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

  // Viewmodel, camera recoil spring, spread bloom & quick-melee juice
  private recoilOffset = 0;
  private camRecoilPitch = 0;
  private camRecoilPitchVel = 0;
  private camRecoilYaw = 0;
  private camRecoilYawVel = 0;
  private camRecoilRoll = 0;
  private camRecoilRollVel = 0;
  private sustainedFireHeat = 0;
  private shotBloomDeg = 0;
  private currentMoveSpeedRatio = 0;
  private currentIsSprinting = false;
  private meleeCooldown = 0;
  private meleeAnimTimer = 0;
  private sprintCantAlpha = 0;
  private sprintToFireTimer = 0;
  private weaponSwapTimer = 0;
  private weaponSwapDuration = 0;
  private weaponSwapOutDuration = 0;
  private pendingSwapWeapon: WeaponId | null = null;
  private dryFireCooldown = 0;
  private muzzleFlashTimer = 0;
  private muzzleFlashDuration = 0.048;
  private muzzleFlashBaseScale = 1;
  private slideActionTimer = 0;
  private shotgunPumpTimer = 0;
  private chaingunSpinAngle = 0;
  private chaingunSpinVel = 0;
  private burstRemaining = 0;
  private burstCooldown = 0;
  private gamepadSwapHoldS = 0;
  private gamepadSwapCycled = false;
  private turretAssistAwardedThisTick = false;
  private cursedFogBlend = 0;
  private cursedMaxAmmoDroppedForWave = 0;
  private tracerFireCount = 0;
  private walkBobPhase = 0;
  private spawnTimer = 0;
  private mysteryBoxSpinVisTimer = 0;
  private mysteryBoxVisIndex = 0;
  private ballisticCallbacks!: BallisticHitCallbacks;

  // Input tracking
  private heldKeys = new Set<string>();
  private mouseFireHeld = false;
  private mouseFireJustPressed = false;
  private adsHeld = false;
  private hadPointerLock = false;
  private skipNextMouseMove = false;
  private mouseDragLookActive = false;
  private pointerLockRejected = false;
  private mouseTrack: MousePointerTrackState = { lastClientX: null, lastClientY: null };
  private lastTouchInputMs = -10000;

  // Touch & mobile state
  private isTouchDevice: boolean;
  private forceTouchMode: boolean;
  private controlMode: ControlMode;
  private isPortrait: boolean;
  private isFullscreen = false;
  private lookSensitivity = 1.2;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchFireHeld = false;
  private touchFireJustPressed = false;
  private touchSteadyHeld = false;
  private touchInteractHeld = false;
  private playerWindowRepair: PlayerWindowRepairState = createPlayerWindowRepairState();
  private lastHudSnapshot: HudSnapshot | null = null;

  // GameSir Galileo G8 / G8+ Gamepad Adapter & seamless input-source state
  private gamepad!: GamepadAdapter;
  private lastInputSource: InputSource = 'desktop';
  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadAdsHeld = false;
  private gamepadAdsToggleActive = false;
  private gamepadFireHeld = false;
  private gamepadFireJustPressed = false;
  private gamepadSprintHeld = false;
  private gamepadSprintLatched = false;
  private gamepadInteractHeld = false;
  private gamepadAdsMode: AdsMode = loadGamepadAdsModeSetting();
  private gamepadCrouchMode: CrouchMode = loadGamepadCrouchModeSetting();
  private gamepadAdsSensScale: number = loadGamepadAdsSensScaleSetting();
  private lastGamepadActiveMs = -10000;
  private lastGamepadMenuContainer: HTMLElement | null = null;
  private isCrouching = false;
  private crouchAlpha = 0;

  // Feel & Juice state (zero-GC)
  private landDipOffset = 0;
  private landDipVel = 0;
  private headshotChainCount = 0;
  private headshotChainTimer = 0;
  private headshotStreakCount = 0;
  private multiKillCount = 0;
  private multiKillWindowTimer = 0;
  private powerUpDropCooldown = 0;

  // Step 4: Sniper Scope, Hold-Breath & Bolt-Action state (zero per-frame GC)
  private holdBreath: HoldBreathState = createHoldBreathState();
  private sniperAutoUnscope = false;
  private autoSteadyScope = false;
  private boltCycleTimer = 0;
  private boltCycleDuration = 0.88;
  private autoUnscopeTimer = 0;
  private scopeOverlayEl: HTMLElement | null = null;
  private scopeReticleEl: HTMLElement | null = null;
  private scopeBreathHudEl: HTMLElement | null = null;
  private scopeBreathFillEl: HTMLElement | null = null;
  private scopeBreathLabelEl: HTMLElement | null = null;
  private lastScopeOpacity = -1;
  private lastBreathPct = -1;
  private lastBreathState = '';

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
  private boundMouseLeave: () => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundPointerLockChange: () => void;
  private boundPointerLockError: () => void;
  private boundBlur: () => void;
  private boundVisibilityChange: () => void;
  private boundTouchStartFallback: () => void;
  private boundPointerDownFallback: (e: PointerEvent) => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    const params = new URLSearchParams(window.location.search);
    const forceTouch = params.get('touch') === '1';
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || forceTouch;
    const hasCoarsePointer =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : hasTouch;
    this.forceTouchMode = forceTouch;
    this.isTouchDevice = hasTouch;
    this.controlMode = resolveInitialControlMode(forceTouch, hasTouch, hasCoarsePointer);
    this.lastInputSource = this.controlMode === 'touch' ? 'touch' : 'desktop';
    this.autoSteadyScope = this.controlMode === 'touch';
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
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera & FogExp2 (zero PMREM overhead)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.COLORS.SKY_FOG);
    this.scene.fog = new THREE.FogExp2(CONFIG.COLORS.SKY_FOG, 0.015);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(CONFIG.FOV_HIP, aspect, 0.04, 180);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // 3. Strictly 2 Lights (HemisphereLight + 1 DirectionalLight, NO shadow maps)
    const hemiLight = new THREE.HemisphereLight(
      CONFIG.COLORS.HEMI_SKY,
      CONFIG.COLORS.HEMI_GROUND,
      1.95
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
    this.combatHud = new CombatHudController();
    this.hitboxDebug = new HitboxDebugVisualizer(this.scene, CONFIG.MAX_ACTIVE_ROMBIES);
    this.barricades = new BarricadeSystem(this.scene, BARRICADE_CONFIG.maxActiveBarricades);
    this.armory = new ArmoryDoorSystem(this.scene);
    this.mercenary = new MercenaryCompanion(this.scene);
    this.riotDuo = new RiotDuoSystem(this.scene);
    for (let i = 0; i < this.armory.doorLeafMeshes.length; i++) {
      this.arena.collidableMeshes.push(this.armory.doorLeafMeshes[i]);
    }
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
      rifle: this.assets.createWeaponViewmodel('rifle'),
      shotgun: this.assets.createWeaponViewmodel('shotgun'),
      lmg: this.assets.createWeaponViewmodel('lmg'),
      sniper: this.assets.createWeaponViewmodel('sniper'),
      raygun: this.assets.createWeaponViewmodel('raygun'),
      lavalauncher: this.assets.createWeaponViewmodel('lavalauncher'),
      chaingun: this.assets.createWeaponViewmodel('chaingun'),
      cutlass_carbine: this.assets.createWeaponViewmodel('cutlass_carbine'),
      trench_auto: this.assets.createWeaponViewmodel('trench_auto'),
      harpoon_rail: this.assets.createWeaponViewmodel('harpoon_rail'),
    };
    for (const id of ALL_WEAPONS) {
      this.weaponPivot.add(this.viewmodels[id].root);
      this.viewmodels[id].root.visible = id === 'flintlock';
    }
    this.weaponPivot.scale.setScalar(VIEWMODEL_SCALE);
    this.weaponPivot.position.set(
      0.21 * VIEWMODEL_SCALE,
      -0.21 * VIEWMODEL_SCALE,
      -0.37 * VIEWMODEL_SCALE
    );

    // 5. Initial State
    const savedBest = this.loadBestWave();
    this.state = createInitialGameState(savedBest, false, false);
    this.syncBodyState();

    // Seed ambient Rombies visible in the Title flyover without threatening player
    this.seedTitleShowcaseRombies();

    // Zero-GC reusable callbacks for pooled ballistic projectiles (Sniper & Ray Gun)
    this.ballisticCallbacks = {
      onRombieHit: (
        weaponId,
        targetIndex,
        zone,
        hitX,
        hitY,
        hitZ,
        distanceM,
        penetrationPassIndex,
        dirX,
        dirZ,
        knockback
      ) => {
        const wSpec = this.getActiveSpec(weaponId);
        const hitZone: 'head' | 'body' | 'limb' =
          zone === 'head' ? 'head' : zone === 'limb' ? 'limb' : 'body';
        const isHeadshot = hitZone === 'head';
        const dmg = calculateBallisticDamage(wSpec, hitZone, distanceM, penetrationPassIndex);
        const res = this.applyRombieHit(targetIndex, hitX, hitY, hitZ, isHeadshot, dmg, {
          hitZone,
          awardHitPoints: true,
          knockbackX: dirX * knockback,
          knockbackZ: dirZ * knockback,
        });
        if (res.hit) {
          this.state.hitmarkerTimer = 0.16;
          this.state.hitmarkerKind = res.killed ? 'kill' : isHeadshot ? 'crit' : 'hit';
          this.crosshairAds.triggerHitmarker(res.killed ? 'kill' : isHeadshot ? 'head' : 'body');
          this.combatHud.spawnReticleHitMarker(10);
          if (isHeadshot) {
            this.headshotChainCount = Math.min(8, this.headshotChainCount + 1);
            this.headshotChainTimer = 4.0;
            this.audio.playHeadshotDing(this.headshotChainCount - 1);
            const isSniperCollatHead = weaponId === 'sniper' && penetrationPassIndex >= 1;
            this.state.hitstopTimer = Math.max(
              this.state.hitstopTimer,
              isSniperCollatHead ? 0.048 : 0.022
            );
            this.crosshairAds.triggerCritPunch(isSniperCollatHead ? 0.95 : 0.65);
          } else {
            this.audio.playBodyHit();
          }
          if (res.killed) {
            this.audio.playKillConfirm();
            if (!isHeadshot) {
              this.state.hitstopTimer = Math.max(this.state.hitstopTimer, 0.02);
              this.crosshairAds.triggerCritPunch(0.45);
            }
          }
        }
      },
      onWorldHit: (_weaponId, hitX, hitY, hitZ, surface) => {
        this.audio.playSurfaceImpact(surface);
        this.pools.spawnSparks(hitX, hitY, hitZ, surface === 'metal' ? 6 : 4, getSurfaceSparkColor(surface));
        this.pools.spawnSmoke(hitX, hitY, hitZ, 1, 0, 0.35, 0, 0xc7d2de);
      },
      onSplash: (_weaponId, x, y, z, radius, damage, colorHex, excludeTargetIndex) => {
        this.applyWeaponSplash(x, y, z, radius, damage, colorHex, excludeTargetIndex);
      },
    };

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
    this.boundMouseLeave = () => {
      this.mouseTrack.lastClientX = null;
      this.mouseTrack.lastClientY = null;
    };
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    this.boundPointerLockError = () => {
      this.pointerLockRejected = true;
    };
    this.boundBlur = this.clearInputs.bind(this);
    this.boundVisibilityChange = () => {
      if (document.hidden) this.clearInputs();
    };
    this.boundTouchStartFallback = () => {
      this.onTouchActivityDetected();
    };
    this.boundPointerDownFallback = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        this.onTouchActivityDetected();
      }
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
    document.documentElement.addEventListener('mouseleave', this.boundMouseLeave);
    window.addEventListener('wheel', this.boundWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    document.addEventListener('pointerlockerror', this.boundPointerLockError);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    window.addEventListener('touchstart', this.boundTouchStartFallback, { passive: true });
    window.addEventListener('pointerdown', this.boundPointerDownFallback, { passive: true });

    // Initialize decoupled Gamepad API adapter (GameSir Galileo G8 / G8+ & standard controllers)
    this.gamepad = new GamepadAdapter({
      enabled: loadGamepadEnabledSetting(),
      deadzone: loadGamepadDeadzoneSetting(),
      leftDeadzone: loadGamepadLeftDeadzoneSetting(),
      rightDeadzone: loadGamepadRightDeadzoneSetting(),
      onConnectionChange: (connected) => {
        if (!connected) {
          this.clearGamepadInputs();
        }
        this.pushHudSnapshot();
      },
    });
    this.gamepad.attach(window, document);

    // Load & integrate all downloaded .glb assets asynchronously (procedural fallback remains active immediately)
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      this.glbAssets = new GlbAssetManager();
      void this.glbAssets.loadAndIntegrateAll({
        assets: this.assets,
        arena: this.arena,
        pools: this.pools,
        viewmodels: this.viewmodels,
        weaponPivot: this.weaponPivot,
        getActiveWeapon: () => this.state.activeWeapon,
        isDisposed: () => this.disposed,
      });
    }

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
    if (this.state.phase !== 'playing') {
      this.exitPointerLockSafe();
    }
    this.renderer.domElement.style.cursor =
      this.state.phase === 'playing' && this.controlMode === 'desktop' ? 'crosshair' : 'default';
  }

  public unlockPointerLock(): void {
    this.exitPointerLockSafe();
  }

  private seedTitleShowcaseRombies(): void {
    this.pools.resetAll();
    const spots: [number, number, 'deckhand' | 'cutthroat' | 'quartermaster'][] = [
      [-11.5, 8.5, 'deckhand'],
      [9.0, 11.0, 'cutthroat'],
      [0.0, 12.2, 'quartermaster'],
      [-11.0, -9.5, 'deckhand'],
      [11.5, -8.5, 'cutthroat'],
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
    this.combatHud.refreshDom();
    this.refreshScopeDom();
    this.audio.playFoghornRoundStart();
    this.requestPointerLockSafe();
    this.pushHudSnapshot();
  }

  public pauseGame(): void {
    if (this.state.phase !== 'playing') return;
    this.state.phase = 'paused';
    this.clearInputs();
    this.combatHud.reset();
    this.hideScopeDom();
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
    this.combatHud.refreshDom();
    this.refreshScopeDom();
    this.requestPointerLockSafe();
    this.pushHudSnapshot();
  }

  public returnToTitle(): void {
    this.exitPointerLockSafe();
    this.resetGame();
    this.state.phase = 'title';
    this.hideScopeDom();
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

  private resetRigMechanicalParts(rig: WeaponViewmodelRig): void {
    rig.muzzleFlash.visible = false;
    rig.muzzleFlash.scale.setScalar(1);
    if (rig.slideOrBolt && rig.slideBaseZ !== undefined) {
      rig.slideOrBolt.position.z = rig.slideBaseZ;
      rig.slideOrBolt.rotation.z = 0;
    }
    if (rig.pumpOrHandle && rig.pumpBaseZ !== undefined) {
      rig.pumpOrHandle.position.z = rig.pumpBaseZ;
    }
    if (rig.magMesh && rig.magBaseY !== undefined) {
      rig.magMesh.position.y = rig.magBaseY;
    }
  }

  private getActiveSpec(id: WeaponId = this.state.activeWeapon): WeaponSpec {
    return getEffectiveWeaponSpec(id, this.state.papWeapons[id]);
  }

  private syncWeaponPapVisuals(id: WeaponId, timeS: number): void {
    const rig = this.viewmodels[id];
    const isPaP = Boolean(this.state.papWeapons[id]);
    if (rig.muzzleFlashMat) {
      rig.muzzleFlashMat.color.setHex(isPaP ? 0xe040fb : (rig.baseFlashColor ?? 0xffd570));
    }
    if (!rig.papEmissiveMats || !rig.papBaseEmissives) return;
    if (isPaP) {
      const pulse = 0.5 + 0.5 * Math.sin(timeS * 3.8);
      _papPulseColor.copy(_papColorA).lerp(_papColorB, pulse);
      for (let i = 0; i < rig.papEmissiveMats.length; i++) {
        rig.papEmissiveMats[i].emissive.copy(_papPulseColor);
      }
    } else {
      for (let i = 0; i < rig.papEmissiveMats.length; i++) {
        rig.papEmissiveMats[i].emissive.setHex(rig.papBaseEmissives[i]);
      }
    }
  }

  private switchToWeaponVisual(id: WeaponId): void {
    for (const w of ALL_WEAPONS) {
      this.viewmodels[w].root.visible = w === id;
      this.resetRigMechanicalParts(this.viewmodels[w]);
    }
    this.syncWeaponPapVisuals(id, this.elapsedTime);
    this.crosshairAds.setProfile(WEAPON_ADS_PROFILES[id]);
  }

  public swapToLastOrNextWeapon(): void {
    if (this.state.phase !== 'playing') return;
    const target = resolveLastWeaponSwapTarget(
      this.state.activeWeapon,
      this.state.lastWeapon,
      this.state.ownedWeapons
    );
    if (target) {
      this.switchWeapon(target);
    }
  }

  public switchWeapon(id: WeaponId): void {
    if (this.state.phase !== 'playing') return;
    if (!this.state.ownedWeapons.includes(id)) return;
    if (this.state.activeWeapon === id && this.pendingSwapWeapon === null) return;
    if (this.pendingSwapWeapon === id) return;

    // CoD reload-cancel: canceling after mag seats keeps full ammo
    tryCancelWeaponReload(this.state);
    this.burstRemaining = 0;
    this.burstCooldown = 0;
    this.shotBloomDeg = 0;
    this.sustainedFireHeat = 0;
    this.boltCycleTimer = 0;
    this.autoUnscopeTimer = 0;
    this.slideActionTimer = 0;
    this.shotgunPumpTimer = 0;
    this.chaingunSpinVel = 0;
    this.resetRigMechanicalParts(this.viewmodels[this.state.activeWeapon]);
    this.weaponPivot.visible = true;
    this.hideScopeDom();

    const prevWeapon = this.state.activeWeapon;
    const outSpec = this.getActiveSpec(prevWeapon);
    const inSpec = this.getActiveSpec(id);
    // Crisp, responsive CoD swap dip (~60% of raw table duration so switching always feels snappy)
    this.weaponSwapOutDuration = outSpec.swapOutTimeS * 0.55;
    this.weaponSwapDuration = this.weaponSwapOutDuration + inSpec.swapInTimeS * 0.6;
    this.weaponSwapTimer = this.weaponSwapDuration;
    this.pendingSwapWeapon = id;
    if (prevWeapon !== id) {
      this.state.lastWeapon = prevWeapon;
    }
    this.state.activeWeapon = id;
    this.audio.playWeaponSwap();
    this.pushHudSnapshot();
  }

  public setControlMode(mode: ControlMode): void {
    if (this.controlMode === mode) return;
    this.controlMode = mode;
    if (mode === 'touch') {
      this.exitPointerLockSafe();
      if (this.lastInputSource === 'desktop') {
        this.lastInputSource = 'touch';
      }
    } else if (this.lastInputSource === 'touch') {
      this.lastInputSource = 'desktop';
    }
    this.clearInputs();
    this.syncBodyState();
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
    this.lastTouchInputMs = performance.now();
    this.touchMoveX = moveX;
    this.touchMoveY = moveY;
    this.touchSprint = sprint;
  }

  public applyTouchLook(deltaX: number, deltaY: number): void {
    if (this.state.phase !== 'playing') return;
    if (this.isPortrait && (this.isTouchDevice || this.controlMode === 'touch')) return;
    this.lastTouchInputMs = performance.now();
    const { dYaw, dPitch } = computeTouchLookDelta(
      deltaX,
      deltaY,
      this.state.isAds,
      this.lookSensitivity,
      WEAPONS[this.state.activeWeapon].adsSensitivityScale
    );
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dPitch,
      -Math.PI * 0.45,
      Math.PI * 0.45
    );
    this.crosshairAds.addLookInertia(dYaw, dPitch);
  }

  public setTouchFire(held: boolean): void {
    if (this.state.phase !== 'playing') return;
    this.lastTouchInputMs = performance.now();
    this.audio.unlock();
    if (held && !this.touchFireHeld) {
      this.touchFireJustPressed = true;
    }
    this.touchFireHeld = held;
  }

  public triggerTouchTapFire(): void {
    if (this.state.phase !== 'playing') return;
    this.lastTouchInputMs = performance.now();
    this.audio.unlock();
    this.touchFireJustPressed = true;
  }

  public toggleAds(): void {
    if (this.state.phase !== 'playing') return;
    this.adsHeld = !this.adsHeld;
    this.state.isAds = this.adsHeld && !this.state.isReloading && this.autoUnscopeTimer <= 0;
    this.pushHudSnapshot();
  }

  public setTouchSteady(held: boolean): void {
    this.touchSteadyHeld = held;
  }

  public setTouchInteractHeld(held: boolean): void {
    this.touchInteractHeld = held;
  }

  public toggleSniperAutoUnscope(): void {
    this.sniperAutoUnscope = !this.sniperAutoUnscope;
    this.pushHudSnapshot();
  }

  public toggleAutoSteadyScope(): void {
    this.autoSteadyScope = !this.autoSteadyScope;
    this.pushHudSnapshot();
  }

  public toggleGamepadEnabled(): void {
    this.setGamepadEnabled(!this.gamepad.isEnabled());
  }

  public setGamepadEnabled(enabled: boolean): void {
    saveGamepadEnabledSetting(enabled);
    this.gamepad.setEnabled(enabled);
    if (!enabled) {
      this.clearGamepadInputs();
    }
    this.pushHudSnapshot();
  }

  public setGamepadDeadzone(value: number): void {
    this.gamepad.setDeadzone(value);
    const dz = this.gamepad.getDeadzone();
    saveGamepadDeadzoneSetting(dz);
    saveGamepadLeftDeadzoneSetting(dz);
    saveGamepadRightDeadzoneSetting(dz);
    this.pushHudSnapshot();
  }

  public setGamepadAdsMode(mode: AdsMode): void {
    if (this.gamepadAdsMode === mode) return;
    this.gamepadAdsMode = mode;
    saveGamepadAdsModeSetting(mode);
    this.adsHeld = false;
    this.gamepadAdsHeld = false;
    this.gamepadAdsToggleActive = false;
    this.pushHudSnapshot();
  }

  public setGamepadCrouchMode(mode: CrouchMode): void {
    if (this.gamepadCrouchMode === mode) return;
    this.gamepadCrouchMode = mode;
    saveGamepadCrouchModeSetting(mode);
    if (mode === 'hold') {
      this.isCrouching = false;
    }
    this.pushHudSnapshot();
  }

  public setGamepadAdsSensScale(value: number): void {
    if (!Number.isFinite(value)) return;
    const clamped = Math.max(0.25, Math.min(1.0, Math.round(value * 100) / 100));
    this.gamepadAdsSensScale = clamped;
    saveGamepadAdsSensScaleSetting(clamped);
    this.pushHudSnapshot();
  }

  public toggleScoreboard(): void {
    if (this.state.phase !== 'playing') return;
    this.state.scoreboardVisible = !this.state.scoreboardVisible;
    this.pushHudSnapshot();
  }

  public triggerKrakenOverdrive(): void {
    if (this.state.phase !== 'playing') return;
    if (this.state.overdriveCharge < 100 || this.state.overdriveTimer > 0) return;
    this.audio.unlock();
    this.state.overdriveCharge = 0;
    this.state.overdriveTimer = 8.0;
    this.audio.playOverdriveActivate();
    this.gamepad.rumble(180, 0.7, 0.9);
    this.pushHudSnapshot();
  }

  private onTouchActivityDetected(): void {
    if (
      shouldIgnoreAccidentalTouch(
        this.lastInputSource,
        this.gamepad.isEnabled(),
        this.gamepad.isConnected(),
        this.gamepad.state,
        performance.now() - this.lastGamepadActiveMs
      )
    ) {
      return;
    }
    this.lastTouchInputMs = performance.now();
    if (this.lastInputSource !== 'touch') {
      this.lastInputSource = 'touch';
      this.pushHudSnapshot();
    }
  }

  private clearGamepadInputs(): void {
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.gamepadAdsHeld = false;
    this.gamepadAdsToggleActive = false;
    this.gamepadFireHeld = false;
    this.gamepadFireJustPressed = false;
    this.gamepadSprintHeld = false;
    this.gamepadSprintLatched = false;
    this.gamepadInteractHeld = false;
    this.gamepadSwapHoldS = 0;
    this.gamepadSwapCycled = false;
  }

  private cycleOwnedWeapon(step: 1 | -1): void {
    const owned = this.state.ownedWeapons;
    if (owned.length <= 1) return;
    const idx = owned.indexOf(this.state.activeWeapon);
    const nextIdx = (idx + step + owned.length) % owned.length;
    this.switchWeapon(owned[nextIdx]);
  }

  private handleGamepadMenuNavigation(gp: GamepadActionState): void {
    const titleSettingsEl = document.querySelector<HTMLElement>('[data-testid="title-settings-modal"]');
    const activeContainer =
      titleSettingsEl ??
      (this.state.phase === 'paused'
        ? document.querySelector<HTMLElement>('[data-testid="pause-modal"]')
        : this.state.phase === 'gameover'
        ? document.querySelector<HTMLElement>('[data-testid="gameover-modal"]')
        : document.querySelector<HTMLElement>('[data-testid="title-screen"]'));

    if (titleSettingsEl) {
      if (gp.uiCancel.pressed || gp.back.pressed || gp.pause.pressed) {
        const closeBtn = titleSettingsEl.querySelector<HTMLButtonElement>('[data-testid="close-title-settings"]');
        closeBtn?.click();
        return;
      }
    } else if (this.state.phase === 'paused') {
      if (gp.pause.pressed || gp.uiCancel.pressed || gp.back.pressed) {
        this.resumeGame();
        return;
      }
    } else if (this.state.phase === 'gameover') {
      if (gp.uiCancel.pressed || gp.back.pressed) {
        this.returnToTitle();
        return;
      }
    } else if (this.state.phase === 'title') {
      if (gp.pause.pressed) {
        this.startGame();
        return;
      }
    }

    if (!activeContainer) {
      this.lastGamepadMenuContainer = null;
      return;
    }

    const focusables = Array.from(
      activeContainer.querySelectorAll<HTMLElement>('button:not([disabled]), input[type="range"]:not([disabled])')
    );
    if (focusables.length === 0) return;

    if (activeContainer !== this.lastGamepadMenuContainer) {
      this.lastGamepadMenuContainer = activeContainer;
      const curActive = document.activeElement as HTMLElement | null;
      if (!curActive || !activeContainer.contains(curActive)) {
        focusables[0].focus();
      }
    }

    const activeEl = document.activeElement as HTMLElement | null;
    const currentIdx = activeEl ? focusables.indexOf(activeEl) : -1;
    const isSliderFocused =
      currentIdx >= 0 && activeEl instanceof HTMLInputElement && activeEl.type === 'range';

    // Horizontal adjustment on focused range slider (never jumps vertical focus)
    if (isSliderFocused && (gp.navLeft || gp.navRight)) {
      const dir = gp.navRight ? 1 : -1;
      if (activeEl.id === 'look-sens-slider' || activeEl.dataset.testid === 'look-sens-slider') {
        this.setLookSensitivity(this.lookSensitivity + dir * 0.1);
      } else if (activeEl.dataset.testid === 'gamepad-deadzone-slider') {
        this.setGamepadDeadzone(this.gamepad.getDeadzone() + dir * 0.01);
      } else if (activeEl.dataset.testid === 'gamepad-ads-sens-slider') {
        this.setGamepadAdsSensScale(this.gamepadAdsSensScale + dir * 0.05);
      }
      return;
    }

    const navDelta = isSliderFocused
      ? gp.navDown
        ? 1
        : gp.navUp
        ? -1
        : 0
      : gp.navDown || gp.navRight
      ? 1
      : gp.navUp || gp.navLeft
      ? -1
      : 0;
    if (navDelta !== 0) {
      const nextIdx =
        currentIdx < 0
          ? 0
          : (currentIdx + navDelta + focusables.length) % focusables.length;
      focusables[nextIdx].focus();
    }

    if (gp.uiConfirm.pressed) {
      if (currentIdx >= 0 && focusables[currentIdx] instanceof HTMLButtonElement) {
        (focusables[currentIdx] as HTMLButtonElement).click();
      } else if (this.state.phase === 'title' && !titleSettingsEl) {
        this.startGame();
      } else if (this.state.phase === 'paused') {
        this.resumeGame();
      } else if (this.state.phase === 'gameover') {
        this.startGame();
      }
    }
  }

  private stepGamepadInput(dt: number): void {
    const gp = this.gamepad.poll(dt * 1000);
    if (!this.gamepad.isEnabled() || !this.gamepad.isConnected()) {
      this.clearGamepadInputs();
      return;
    }

    if (gp.hasActiveInput) {
      this.lastGamepadActiveMs = performance.now();
      if (this.lastInputSource !== 'gamepad') {
        this.lastInputSource = 'gamepad';
        this.adsHeld = false;
        this.gamepadAdsToggleActive = false;
        this.pushHudSnapshot();
      }
    }

    if (this.state.phase !== 'playing') {
      this.clearGamepadInputs();
      this.handleGamepadMenuNavigation(gp);
      return;
    }
    this.lastGamepadMenuContainer = null;

    if (this.isPortrait && (this.isTouchDevice || this.controlMode === 'touch')) {
      this.clearGamepadInputs();
      return;
    }

    // Menu / Pause button (buttons[9])
    if (gp.pause.pressed) {
      if (this.barricades.isPlacing()) {
        this.barricades.cancelPlacement();
        this.pushHudSnapshot();
      } else {
        this.pauseGame();
      }
      return;
    }

    // View / Select button (buttons[8]) toggles Stats / Scoreboard overlay
    if (gp.view.pressed) {
      this.toggleScoreboard();
    }

    // Continuous movement sticks (zeroed immediately when inside radial deadzone)
    this.gamepadMoveX = gp.moveX;
    this.gamepadMoveY = gp.moveY;

    const activeSpec = WEAPONS[this.state.activeWeapon];

    // Right stick look / aim with smooth non-linear FPS curve + ADS sensitivity scaling
    if (gp.aimX !== 0 || gp.aimY !== 0) {
      const curveX = gp.aimX * (0.38 + 0.62 * Math.abs(gp.aimX));
      const curveY = gp.aimY * (0.38 + 0.62 * Math.abs(gp.aimY));
      const sensScale = this.lookSensitivity / 1.2;
      const adsScale = this.state.isAds
        ? Math.max(
            0.15,
            Math.min(1.0, this.gamepadAdsSensScale * (activeSpec.hasScopeOverlay ? 0.52 : 1.0))
          )
        : 1.0;
      const dYaw = -curveX * 2.55 * sensScale * adsScale * dt;
      const dPitch = -curveY * 1.8 * sensScale * adsScale * dt;
      this.yaw += dYaw;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + dPitch,
        -Math.PI * 0.45,
        Math.PI * 0.45
      );
      this.crosshairAds.addLookInertia(dYaw, dPitch);
    }

    // Triggers (LT/L2 ADS respecting Hold vs Toggle, RT/R2 Fire with analog hysteresis)
    const adsRes = resolveGamepadAdsState(this.gamepadAdsMode, gp.ads, this.gamepadAdsToggleActive);
    this.gamepadAdsHeld = adsRes.active;
    this.gamepadAdsToggleActive = adsRes.nextToggleActive;
    if (this.gamepadAdsMode === 'hold' && gp.ads.released) {
      this.adsHeld = false;
    }

    this.gamepadFireHeld = gp.fire.held;
    if (gp.fire.pressed) {
      this.audio.unlock();
      this.gamepadFireJustPressed = true;
    }

    // L3 Sprint (toggle latch on forward/diagonal stick; scoped sniper uses L3 solely for Hold Breath)
    const isScopedSniper = this.state.isAds && activeSpec.hasScopeOverlay === true;
    this.gamepadSprintHeld = gp.sprint.held;
    if (!isScopedSniper) {
      const canContinue =
        !this.state.isAds &&
        this.state.stamina > (this.gamepadSprintLatched ? 0.5 : 6);
      const nextLatched = stepGamepadSprintLatch(
        this.gamepadSprintLatched,
        gp.sprint.pressed,
        this.gamepadMoveX,
        this.gamepadMoveY,
        canContinue
      );
      if (nextLatched && !this.gamepadSprintLatched) {
        this.isCrouching = false;
      }
      this.gamepadSprintLatched = nextLatched;
    }

    // R3 Melee
    if (gp.melee.pressed) {
      this.tryMeleeSlash();
    }

    // A / Cross — Jump (or confirm barricade placement)
    if (gp.jump.pressed) {
      this.isCrouching = false;
      this.triggerJump();
    }

    // B / Circle — Crouch (respects Toggle vs Hold mode, or cancels barricade placement)
    if (this.barricades.isPlacing()) {
      if (gp.crouch.pressed) {
        this.barricades.cancelPlacement();
        this.pushHudSnapshot();
      }
    } else if (this.gamepadCrouchMode === 'hold') {
      this.isCrouching = gp.crouch.held && !this.currentIsSprinting;
    } else if (gp.crouch.pressed) {
      this.isCrouching = !this.isCrouching;
    }

    // X / Square — Smart Reload / Context Interact (hold to repair windows)
    this.gamepadInteractHeld = gp.interact.held;
    if (gp.interact.pressed) {
      this.audio.unlock();
      if (this.barricades.isPlacing()) {
        const placed = this.barricades.handleInteractKey();
        if (placed) this.audio.playPurchase();
        this.pushHudSnapshot();
      } else {
        const ctx = this.getContextualPrompt();
        const isPassiveInfo =
          ctx.itemName === 'Ammo Full' ||
          ctx.itemName === 'Owned' ||
          ctx.itemName === 'Upgraded' ||
          ctx.itemName === 'Frags Full' ||
          ctx.itemName === 'Claymores Full' ||
          ctx.itemName === 'Spinning...' ||
          ctx.itemName === 'Repairing' ||
          ctx.itemName === 'Merc Active' ||
          ctx.itemName === 'Duo Active' ||
          (ctx.kind === 'perk' && ctx.cost === null);

        if (ctx.kind === 'window_repair') {
          // Hold X continuously repairs boarded windows via gamepadInteractHeld
        } else if (ctx.kind !== null && !isPassiveInfo) {
          this.tryContextInteract();
        } else {
          this.triggerReload();
        }
      }
    }

    // Y / Triangle — Tap toggles between last two weapons; hold (>0.35s) cycles all owned weapons
    if (gp.swap.held) {
      this.gamepadSwapHoldS += dt;
      if (this.gamepadSwapHoldS >= 0.35 && !this.gamepadSwapCycled) {
        this.gamepadSwapCycled = true;
        this.cycleOwnedWeapon(1);
      }
    } else {
      if (gp.swap.released && !this.gamepadSwapCycled) {
        this.swapToLastOrNextWeapon();
      }
      this.gamepadSwapHoldS = 0;
      this.gamepadSwapCycled = false;
    }

    // LB+RB Chord — Kraken Overdrive Ultimate
    if (gp.ultimate.pressed) {
      this.triggerKrakenOverdrive();
    }

    // RB / R1 — Frag Grenade (chord-buffered)
    if (gp.grenade.pressed) {
      this.triggerThrowGrenade();
    }

    // LB / L1 — Tactical (Claymore or Sandbag Barricade, chord-buffered)
    if (gp.tactical.pressed) {
      if (this.barricades.isPlacing()) {
        const placed = this.barricades.handleInteractKey();
        if (placed) this.audio.playPurchase();
        this.pushHudSnapshot();
      } else if (this.state.claymores > 0) {
        this.triggerPlaceClaymore();
      } else {
        const placed = this.barricades.handleInteractKey();
        if (placed) this.audio.playPurchase();
        else if (this.barricades.isPlacing()) this.audio.playReloadClick();
        this.pushHudSnapshot();
      }
    }

    // D-Pad quick actions: Up Barricade, Down Mute, Left Prev Weapon, Right Claymore quick-place
    if (gp.dpadUp.pressed) {
      const placed = this.barricades.handleInteractKey();
      if (placed) this.audio.playPurchase();
      else if (this.barricades.isPlacing()) this.audio.playReloadClick();
      this.pushHudSnapshot();
    }
    if (gp.dpadDown.pressed) {
      this.toggleMute();
    }
    if (gp.dpadLeft.pressed) {
      this.cycleOwnedWeapon(-1);
    }
    if (gp.dpadRight.pressed) {
      this.triggerPlaceClaymore();
    }
  }

  private refreshScopeDom(): void {
    if (typeof document === 'undefined') return;
    this.scopeOverlayEl = document.getElementById('sniper-scope-overlay');
    this.scopeReticleEl = document.getElementById('sniper-scope-reticle');
    this.scopeBreathHudEl = document.getElementById('scope-breath-hud');
    this.scopeBreathFillEl = document.getElementById('scope-breath-fill');
    this.scopeBreathLabelEl = document.getElementById('scope-breath-label');
    this.lastScopeOpacity = -1;
    this.lastBreathPct = -1;
    this.lastBreathState = '';
  }

  private hideScopeDom(): void {
    if (this.scopeOverlayEl) {
      this.scopeOverlayEl.style.opacity = '0';
    }
    if (this.scopeBreathHudEl) {
      this.scopeBreathHudEl.style.opacity = '0';
    }
    this.lastScopeOpacity = 0;
  }

  private syncScopeOverlayDom(scopeAlpha: number): void {
    if (!this.scopeOverlayEl) {
      this.refreshScopeDom();
      if (!this.scopeOverlayEl) return;
    }

    const opRounded = Math.round(scopeAlpha * 100) * 0.01;
    if (opRounded !== this.lastScopeOpacity) {
      this.lastScopeOpacity = opRounded;
      this.scopeOverlayEl.style.opacity = opRounded <= 0.005 ? '0' : opRounded.toFixed(2);
      if (this.scopeBreathHudEl) {
        const hudOp = opRounded > 0.35 ? Math.min(1, (opRounded - 0.35) / 0.4) : 0;
        this.scopeBreathHudEl.style.opacity = hudOp <= 0.01 ? '0' : hudOp.toFixed(2);
      }
    }

    if (opRounded <= 0.005) return;

    // Imperative sway translate on SVG mildot reticle (zero layout thrash)
    if (this.scopeReticleEl) {
      const sway = this.crosshairAds.getSwayOffset();
      const tx = (sway.x * 2600).toFixed(1);
      const ty = (-sway.y * 2600).toFixed(1);
      this.scopeReticleEl.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    }

    // Hold-Breath stamina bar & state label
    const pct = Math.round((this.holdBreath.stamina / this.holdBreath.maxStamina) * 100);
    if (this.scopeBreathFillEl && pct !== this.lastBreathPct) {
      this.lastBreathPct = pct;
      this.scopeBreathFillEl.style.transform = `scaleX(${(pct * 0.01).toFixed(2)})`;
    }

    const bState =
      this.holdBreath.cooldown > 0
        ? 'recover'
        : this.holdBreath.isHolding
        ? 'steady'
        : this.controlMode === 'touch'
        ? 'touch_ready'
        : 'ready';
    if (bState !== this.lastBreathState) {
      this.lastBreathState = bState;
      if (this.scopeBreathLabelEl) {
        this.scopeBreathLabelEl.textContent =
          bState === 'recover'
            ? 'RECOVERING BREATH'
            : bState === 'steady'
            ? 'STEADY AIM'
            : bState === 'touch_ready'
            ? 'HOLD STEADY'
            : '[SHIFT] HOLD BREATH';
      }
      if (this.scopeBreathFillEl) {
        this.scopeBreathFillEl.style.backgroundColor =
          bState === 'recover' ? '#f59e0b' : bState === 'steady' ? '#3ef0a0' : '#7cf8ff';
      }
    }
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

  public triggerThrowGrenade(): void {
    if (this.state.phase !== 'playing') return;
    if (!tryConsumeGrenade(this.state)) return;

    this.audio.unlock();
    this.audio.playPinPull();
    _camEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    _rayDir.set(0, 0, -1).applyEuler(_camEuler).normalize();
    const speed = CONFIG.GRENADE_THROW_SPEED;
    this.pools.spawnGrenade(
      this.playerX + _rayDir.x * 0.45,
      this.playerY - 0.14,
      this.playerZ + _rayDir.z * 0.45,
      _rayDir.x * speed,
      _rayDir.y * speed + 3.2,
      _rayDir.z * speed
    );
    this.pushHudSnapshot();
  }

  public triggerPlaceClaymore(): void {
    if (this.state.phase !== 'playing') return;
    if (!tryConsumeClaymore(this.state)) return;

    this.audio.unlock();
    this.audio.playReloadClick();
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    resolveArenaMovement(
      this.playerX + fwdX * 0.85,
      this.playerZ + fwdZ * 0.85,
      0.24,
      this.state.pierUnlocked,
      undefined,
      _pushScratch
    );
    this.armory.resolveCircleCollision(_pushScratch.x, _pushScratch.z, 0.24, true, _pushScratch);
    this.pools.spawnClaymore(_pushScratch.x, _pushScratch.z, fwdX, fwdZ);
    this.pushHudSnapshot();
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
    // Prevent sandbag barricades from blocking Armory doorways or boarded window approaches
    for (let i = 0; i < this.armory.doors.length; i++) {
      const d = this.armory.doors[i];
      this.barricadeObstacles.push({
        minX: d.minX - 0.3,
        maxX: d.maxX + 0.3,
        minZ: d.minZ - 0.65,
        maxZ: d.maxZ + 0.65,
      });
    }
    for (let i = 0; i < this.armory.windows.length; i++) {
      const w = this.armory.windows[i];
      this.barricadeObstacles.push({
        minX: w.minX - 0.55,
        maxX: w.maxX + 0.55,
        minZ: w.minZ - 0.55,
        maxZ: w.maxZ + 0.55,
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
    this.armory.reset();
    this.mercenary.reset();
    this.riotDuo.reset();
    this.playerWindowRepair = createPlayerWindowRepairState();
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
    this.isCrouching = false;
    this.crouchAlpha = 0;
    this.landDipOffset = 0;
    this.landDipVel = 0;
    this.headshotChainCount = 0;
    this.headshotChainTimer = 0;
    this.headshotStreakCount = 0;
    this.multiKillCount = 0;
    this.multiKillWindowTimer = 0;
    this.powerUpDropCooldown = 0;
    this.lastGamepadMenuContainer = null;
    this.recoilOffset = 0;
    this.camRecoilPitch = 0;
    this.camRecoilPitchVel = 0;
    this.camRecoilYaw = 0;
    this.camRecoilYawVel = 0;
    this.camRecoilRoll = 0;
    this.camRecoilRollVel = 0;
    this.sustainedFireHeat = 0;
    this.shotBloomDeg = 0;
    this.currentMoveSpeedRatio = 0;
    this.currentIsSprinting = false;
    this.meleeCooldown = 0;
    this.meleeAnimTimer = 0;
    this.sprintCantAlpha = 0;
    this.sprintToFireTimer = 0;
    this.weaponSwapTimer = 0;
    this.weaponSwapDuration = 0;
    this.weaponSwapOutDuration = 0;
    this.pendingSwapWeapon = null;
    this.dryFireCooldown = 0;
    this.muzzleFlashTimer = 0;
    this.slideActionTimer = 0;
    this.shotgunPumpTimer = 0;
    this.chaingunSpinAngle = 0;
    this.chaingunSpinVel = 0;
    this.burstRemaining = 0;
    this.burstCooldown = 0;
    this.gamepadSwapHoldS = 0;
    this.gamepadSwapCycled = false;
    this.turretAssistAwardedThisTick = false;
    this.cursedFogBlend = 0;
    this.cursedMaxAmmoDroppedForWave = 0;
    this.tracerFireCount = 0;
    this.boltCycleTimer = 0;
    this.autoUnscopeTimer = 0;
    this.holdBreath.stamina = this.holdBreath.maxStamina;
    this.holdBreath.cooldown = 0;
    this.holdBreath.isHolding = false;
    this.holdBreath.steadyFactor = 0;
    this.spawnTimer = 0.4;
    this.mysteryBoxSpinVisTimer = 0;
    this.mysteryBoxVisIndex = 0;

    // Reset fog & Arena visuals
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_fogBaseColor);
      this.scene.fog.density = 0.015;
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_fogBaseColor);
    }
    this.arena.debrisGateGroup.visible = true;
    this.arena.debrisGateGroup.position.y = 0;
    this.arena.mysteryBox.lidPivot.rotation.z = 0;
    this.arena.mysteryBox.previewAnchor.visible = false;
    for (const w of ALL_WEAPONS) {
      this.viewmodels[w].root.visible = w === 'flintlock';
      this.resetRigMechanicalParts(this.viewmodels[w]);
      this.syncWeaponPapVisuals(w, 0);
      if (this.viewmodels[w].rotaryGroup) {
        this.viewmodels[w].rotaryGroup!.rotation.z = 0;
      }
      this.arena.mysteryBox.previewMeshes[w].visible = false;
    }

    this.crosshairAds.setProfile(WEAPON_ADS_PROFILES.flintlock);
    this.crosshairAds.reset(this.camera);
    this.combatHud.reset();
    this.hideScopeDom();
    this.camera.position.set(this.playerX, this.playerY, this.playerZ);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private clearInputs(): void {
    this.heldKeys.clear();
    this.mouseFireHeld = false;
    this.mouseFireJustPressed = false;
    this.adsHeld = false;
    this.mouseDragLookActive = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchFireHeld = false;
    this.touchFireJustPressed = false;
    this.touchSteadyHeld = false;
    this.touchInteractHeld = false;
    this.playerWindowRepair.repairTimer = 0;
    this.playerWindowRepair.repairWindowIndex = -1;
    this.mouseTrack.lastClientX = null;
    this.mouseTrack.lastClientY = null;
    this.clearGamepadInputs();
    this.state.isAds = false;
  }

  private requestPointerLockSafe(): void {
    if (this.controlMode === 'touch') return;
    try {
      if (document.pointerLockElement !== this.renderer.domElement) {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            this.pointerLockRejected = true;
          });
        }
      }
    } catch {
      this.pointerLockRejected = true;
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
    this.mouseTrack.lastClientX = null;
    this.mouseTrack.lastClientY = null;
    if (isLocked) {
      this.hadPointerLock = true;
      this.pointerLockRejected = false;
      this.mouseDragLookActive = false;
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
      if (!this.barricades.isPlacing()) {
        const ctx = this.getContextualPrompt();
        if (ctx.kind === 'window_repair') {
          return;
        }
        if (
          ctx.kind === 'door' ||
          ctx.kind === 'mercenary' ||
          ctx.kind === 'riot_duo' ||
          ctx.kind === 'barricade_repair'
        ) {
          this.tryContextInteract();
          return;
        }
      }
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
    } else if (
      e.code === 'Digit1' ||
      e.code === 'Digit2' ||
      e.code === 'Digit3' ||
      e.code === 'Digit4' ||
      e.code === 'Digit5' ||
      e.code === 'Digit6' ||
      e.code === 'Digit7' ||
      e.code === 'Digit8' ||
      e.code === 'Digit9'
    ) {
      const slotIdx = parseInt(e.code.slice(5), 10) - 1;
      const targetWeapon = this.state.ownedWeapons[slotIdx];
      if (targetWeapon) this.switchWeapon(targetWeapon);
    } else if (e.code === 'KeyF') {
      this.tryContextInteract();
    } else if (e.code === 'KeyG' && !e.repeat) {
      this.triggerThrowGrenade();
    } else if ((e.code === 'KeyX' || e.code === 'KeyB') && !e.repeat) {
      this.triggerPlaceClaymore();
    } else if (e.code === 'KeyQ' && !e.repeat) {
      this.swapToLastOrNextWeapon();
    } else if ((e.code === 'KeyV' || e.code === 'KeyC') && !e.repeat) {
      this.tryMeleeSlash();
    } else if (e.code === 'KeyU' && !e.repeat) {
      this.triggerKrakenOverdrive();
    } else if (e.code === 'Tab' && !e.repeat) {
      e.preventDefault();
      this.toggleScoreboard();
    } else if (e.code === 'KeyH') {
      this.hitboxDebug.toggle();
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.state.phase !== 'playing' || this.state.ownedWeapons.length <= 1) return;
    if (Math.abs(e.deltaY) < 4) return;
    const owned = this.state.ownedWeapons;
    const idx = owned.indexOf(this.state.activeWeapon);
    const step = e.deltaY > 0 ? 1 : -1;
    const nextIdx = (idx + step + owned.length) % owned.length;
    this.switchWeapon(owned[nextIdx]);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.state.phase !== 'playing') return;
    const cap = (e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
      .sourceCapabilities;
    if (cap?.firesTouchEvents) return;
    if (performance.now() - this.lastTouchInputMs < 800) return;

    if (this.controlMode === 'touch') {
      if (!this.forceTouchMode && (Math.abs(e.movementX) > 0 || Math.abs(e.movementY) > 0)) {
        this.controlMode = 'desktop';
        this.mouseTrack.lastClientX = null;
        this.mouseTrack.lastClientY = null;
        this.syncBodyState();
        this.pushHudSnapshot();
      } else {
        return;
      }
    }

    const isLocked = document.pointerLockElement === this.renderer.domElement;
    const isDragging = this.mouseDragLookActive || (e.buttons & 7) !== 0;
    if (!isLocked && !isDragging) {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.('button, input, select, [data-ui-interactive]')) {
        return;
      }
    }

    if (this.skipNextMouseMove) {
      this.skipNextMouseMove = false;
      this.mouseTrack.lastClientX = e.clientX;
      this.mouseTrack.lastClientY = e.clientY;
      return;
    }

    computeDesktopMouseAimDelta(
      this.mouseTrack,
      isLocked,
      e.movementX,
      e.movementY,
      e.clientX,
      e.clientY,
      DESKTOP_MOUSE_MAX_DELTA,
      DESKTOP_MOUSE_MAX_DELTA,
      _mouseAimOut
    );
    if (!_mouseAimOut.applied) return;

    const activeSpec = this.getActiveSpec();
    const baseSens = 0.0022 * this.lookSensitivity;
    const sens = this.state.isAds
      ? Math.min(this.crosshairAds.getMouseSensitivity(baseSens), baseSens * activeSpec.adsSensitivityScale)
      : this.crosshairAds.getMouseSensitivity(baseSens);
    const dYaw = -_mouseAimOut.dx * sens;
    const dPitch = -_mouseAimOut.dy * sens;
    this.yaw += dYaw;
    this.pitch = clampLookPitch(this.pitch + dPitch);
    this.crosshairAds.addLookInertia(dYaw, dPitch);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.state.phase !== 'playing') return;
    const cap = (e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
      .sourceCapabilities;
    if (cap?.firesTouchEvents) return;
    if (this.controlMode === 'touch') {
      if (!this.forceTouchMode && performance.now() - this.lastTouchInputMs >= 800) {
        this.controlMode = 'desktop';
        this.syncBodyState();
        this.pushHudSnapshot();
      } else {
        return;
      }
    }
    if (this.lastInputSource === 'gamepad') {
      this.lastInputSource = 'desktop';
      this.pushHudSnapshot();
    }
    this.audio.unlock();
    const isCanvasTarget = e.target === this.renderer.domElement;
    const isLocked = document.pointerLockElement === this.renderer.domElement;
    if (e.button === 0 && isCanvasTarget && !isLocked && !this.pointerLockRejected) {
      this.requestPointerLockSafe();
    }
    if (!isLocked && isCanvasTarget) {
      this.mouseDragLookActive = true;
      this.mouseTrack.lastClientX = e.clientX;
      this.mouseTrack.lastClientY = e.clientY;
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
    if ((e.buttons & 7) === 0) {
      this.mouseDragLookActive = false;
    }
  }

  private getContextualPrompt(): {
    prompt: string | null;
    itemName: string | null;
    cost: number | null;
    affordable: boolean;
    kind:
      | 'wallbuy'
      | 'gate'
      | 'perk'
      | 'door'
      | 'armory_weapon'
      | 'ammo_box'
      | 'mystery_box'
      | 'grenade_pack'
      | 'claymore_pack'
      | 'mercenary'
      | 'riot_duo'
      | 'window_repair'
      | 'pap_kiosk'
      | 'barricade_repair'
      | null;
    doorIndex?: number;
    windowIndex?: number;
    barricadeIndex?: number;
    weaponId?: ArmoryWeaponId;
    perkId?: PerkId;
  } {
    if (this.state.phase !== 'playing') {
      return { prompt: null, itemName: null, cost: null, affordable: false, kind: null };
    }

    let bestDistSq = Infinity;
    let best: {
      prompt: string | null;
      itemName: string | null;
      cost: number | null;
      affordable: boolean;
      kind:
        | 'wallbuy'
        | 'gate'
        | 'perk'
        | 'door'
        | 'armory_weapon'
        | 'ammo_box'
        | 'mystery_box'
        | 'grenade_pack'
        | 'claymore_pack'
        | 'mercenary'
        | 'riot_duo'
        | 'window_repair'
        | 'pap_kiosk'
        | 'barricade_repair'
        | null;
      doorIndex?: number;
      windowIndex?: number;
      barricadeIndex?: number;
      weaponId?: ArmoryWeaponId;
      perkId?: PerkId;
    } = { prompt: null, itemName: null, cost: null, affordable: false, kind: null };

    const wallRangeSq = CONFIG.INTERACT_RANGE * CONFIG.INTERACT_RANGE;
    const dxWall = this.playerX - CONFIG.WALL_BUY_POS.x;
    const dzWall = this.playerZ - CONFIG.WALL_BUY_POS.z;
    const wallDistSq = dxWall * dxWall + dzWall * dzWall;
    if (wallDistSq <= wallRangeSq && wallDistSq < bestDistSq) {
      bestDistSq = wallDistSq;
      const ownsSmg = this.state.ownedWeapons.includes('smg');
      if (!ownsSmg) {
        best = {
          prompt: `[F] Buy Corsair SMG — ${CONFIG.SMG_BUY_COST} Doubloons`,
          itemName: 'Corsair SMG',
          cost: CONFIG.SMG_BUY_COST,
          affordable: this.state.doubloons >= CONFIG.SMG_BUY_COST,
          kind: 'wallbuy',
        };
      } else {
        const smgSpec = this.getActiveSpec('smg');
        const smgAmmo = this.state.weaponAmmo.smg;
        if (smgAmmo.mag < smgSpec.magSize || smgAmmo.reserve < smgSpec.maxReserve) {
          best = {
            prompt: `[F] Refill Corsair SMG Ammo — ${CONFIG.SMG_AMMO_COST} Doubloons`,
            itemName: 'SMG Ammo',
            cost: CONFIG.SMG_AMMO_COST,
            affordable: this.state.doubloons >= CONFIG.SMG_AMMO_COST,
            kind: 'wallbuy',
          };
        } else {
          best = {
            prompt: 'Corsair SMG Ammo Full',
            itemName: 'Ammo Full',
            cost: null,
            affordable: true,
            kind: 'wallbuy',
          };
        }
      }
    }

    // Modular 5-Perk-Machine Registry (src/game/perks.ts)
    const perkMatch = findNearestPerk(this.playerX, this.playerZ, CONFIG.INTERACT_RANGE);
    if (perkMatch && perkMatch.distSq < bestDistSq) {
      bestDistSq = perkMatch.distSq;
      const spec = perkMatch.spec;
      if (!isPerkOwned(this.state, spec.id)) {
        best = {
          prompt: `[F] Drink ${spec.name} (${spec.shortLabel}) — ${spec.cost.toLocaleString()} Doubloons`,
          itemName: spec.name,
          cost: spec.cost,
          affordable: this.state.doubloons >= spec.cost,
          kind: 'perk',
          perkId: spec.id,
        };
      } else {
        best = {
          prompt: `${spec.name} Active (${spec.effectSummary})`,
          itemName: spec.name,
          cost: null,
          affordable: true,
          kind: 'perk',
          perkId: spec.id,
        };
      }
    }

    if (!this.state.pierUnlocked) {
      const dxGate = this.playerX - CONFIG.PIER_GATE_POS.x;
      const dzGate = this.playerZ - CONFIG.PIER_GATE_POS.z;
      const gateDistSq = dxGate * dxGate + dzGate * dzGate;
      const gateRangeSq = (CONFIG.INTERACT_RANGE + 0.6) * (CONFIG.INTERACT_RANGE + 0.6);
      if (gateDistSq <= gateRangeSq && gateDistSq < bestDistSq) {
        bestDistSq = gateDistSq;
        best = {
          prompt: `[F] Clear Pier Debris — ${CONFIG.PIER_GATE_COST} Doubloons`,
          itemName: 'Pier Gate',
          cost: CONFIG.PIER_GATE_COST,
          affordable: this.state.doubloons >= CONFIG.PIER_GATE_COST,
          kind: 'gate',
        };
      }
    }

    // Buyable & Toggleable Armory Exit Doors (750 Doubloons initial unlock -> West: Powder Magazine, East: Harbor Morgue)
    const doorMatch = this.armory.findNearestInteractableDoor(this.playerX, this.playerZ);
    if (doorMatch && doorMatch.distSq < bestDistSq) {
      bestDistSq = doorMatch.distSq;
      const door = this.armory.doors[doorMatch.index];
      const destLabel = door.targetRoomName ? ` to ${door.targetRoomName}` : '';
      if (!door.unlocked) {
        best = {
          prompt: `Press E — Open ${door.label} Door${destLabel} (${door.cost} Doubloons)`,
          itemName: `${door.label} Door`,
          cost: door.cost,
          affordable: this.state.doubloons >= door.cost,
          kind: 'door',
          doorIndex: doorMatch.index,
        };
      } else if (door.broken) {
        best = {
          prompt: `${door.label} Door Broken — Auto-Repairing`,
          itemName: 'Repairing',
          cost: null,
          affordable: false,
          kind: 'door',
          doorIndex: doorMatch.index,
        };
      } else if (door.isOpen) {
        best = {
          prompt: `Press E — Close ${door.label} Door`,
          itemName: `Close ${door.label} Door`,
          cost: null,
          affordable: true,
          kind: 'door',
          doorIndex: doorMatch.index,
        };
      } else {
        best = {
          prompt: `Press E — Open ${door.label} Door${destLabel}`,
          itemName: `Open ${door.label} Door`,
          cost: null,
          affordable: true,
          kind: 'door',
          doorIndex: doorMatch.index,
        };
      }
    }

    const winRepair = this.armory.findNearestRepairableWindow(this.playerX, this.playerZ);
    if (winRepair && winRepair.distSq < bestDistSq) {
      bestDistSq = winRepair.distSq;
      const win = this.armory.windows[winRepair.index];
      best = {
        prompt: `Hold E — Repair Window (${win.boardsRemaining}/${win.maxBoards})`,
        itemName: `Repair Window (${win.boardsRemaining}/${win.maxBoards})`,
        cost: null,
        affordable: true,
        kind: 'window_repair',
        windowIndex: winRepair.index,
      };
    }

    const armoryRangeSq = CONFIG.ARMORY_INTERACT_RANGE * CONFIG.ARMORY_INTERACT_RANGE;
    const armoryStations: ReadonlyArray<{
      weaponId: ArmoryWeaponId;
      pos: { readonly x: number; readonly z: number };
      cost: number;
    }> = [
      { weaponId: 'rifle', pos: CONFIG.ARMORY_RIFLE_POS, cost: CONFIG.RIFLE_BUY_COST },
      { weaponId: 'shotgun', pos: CONFIG.ARMORY_SHOTGUN_POS, cost: CONFIG.SHOTGUN_BUY_COST },
      { weaponId: 'shotgun', pos: CONFIG.ROOM_B_SHOTGUN_POS, cost: CONFIG.SHOTGUN_BUY_COST },
      { weaponId: 'sniper', pos: CONFIG.ARMORY_SNIPER_POS, cost: CONFIG.SNIPER_BUY_COST },
      { weaponId: 'cutlass_carbine', pos: CONFIG.ROOM_A_CARBINE_POS, cost: CONFIG.CARBINE_BUY_COST },
    ];
    for (let i = 0; i < armoryStations.length; i++) {
      const st = armoryStations[i];
      const dx = this.playerX - st.pos.x;
      const dz = this.playerZ - st.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= armoryRangeSq && dSq < bestDistSq) {
        bestDistSq = dSq;
        const spec = WEAPONS[st.weaponId];
        const owned = this.state.ownedWeapons.includes(st.weaponId);
        if (owned) {
          best = {
            prompt: `${spec.name} Owned — Refill at Ammo Box`,
            itemName: 'Owned',
            cost: null,
            affordable: true,
            kind: 'armory_weapon',
            weaponId: st.weaponId,
          };
        } else {
          best = {
            prompt: `[F] Buy ${spec.name} — ${st.cost} Doubloons`,
            itemName: spec.name,
            cost: st.cost,
            affordable: this.state.doubloons >= st.cost,
            kind: 'armory_weapon',
            weaponId: st.weaponId,
          };
        }
      }
    }

    const dxAmmo = this.playerX - CONFIG.ARMORY_AMMO_BOX_POS.x;
    const dzAmmo = this.playerZ - CONFIG.ARMORY_AMMO_BOX_POS.z;
    const ammoDistSq = dxAmmo * dxAmmo + dzAmmo * dzAmmo;
    if (ammoDistSq <= armoryRangeSq && ammoDistSq < bestDistSq) {
      bestDistSq = ammoDistSq;
      if (!hasAnyWeaponNeedingAmmo(this.state)) {
        best = {
          prompt: 'All Owned Weapon Ammo Full',
          itemName: 'Ammo Full',
          cost: null,
          affordable: true,
          kind: 'ammo_box',
        };
      } else {
        best = {
          prompt: `[F] Refill All Ammo — ${CONFIG.AMMO_BOX_COST} Doubloons`,
          itemName: 'Ammo Refill',
          cost: CONFIG.AMMO_BOX_COST,
          affordable: this.state.doubloons >= CONFIG.AMMO_BOX_COST,
          kind: 'ammo_box',
        };
      }
    }

    // Mystery Box (950 Doubloons)
    const dxBox = this.playerX - CONFIG.ARMORY_MYSTERY_BOX_POS.x;
    const dzBox = this.playerZ - CONFIG.ARMORY_MYSTERY_BOX_POS.z;
    const boxDistSq = dxBox * dxBox + dzBox * dzBox;
    const boxRangeSq = (CONFIG.ARMORY_INTERACT_RANGE + 0.35) * (CONFIG.ARMORY_INTERACT_RANGE + 0.35);
    if (boxDistSq <= boxRangeSq && boxDistSq < bestDistSq) {
      bestDistSq = boxDistSq;
      if (this.state.mysteryBox.state === 'idle') {
        best = {
          prompt: `[F] Spin Mystery Box — ${CONFIG.MYSTERY_BOX_COST} Doubloons`,
          itemName: 'Mystery Box',
          cost: CONFIG.MYSTERY_BOX_COST,
          affordable: this.state.doubloons >= CONFIG.MYSTERY_BOX_COST,
          kind: 'mystery_box',
        };
      } else if (this.state.mysteryBox.state === 'spinning') {
        best = {
          prompt: 'Mystery Box Spinning...',
          itemName: 'Spinning...',
          cost: null,
          affordable: false,
          kind: 'mystery_box',
        };
      } else {
        const rolledName = WEAPONS[this.state.mysteryBox.rolledWeaponId].name;
        best = {
          prompt: `[F] Take ${rolledName}`,
          itemName: rolledName,
          cost: null,
          affordable: true,
          kind: 'mystery_box',
        };
      }
    }

    // Frag Grenade & Claymore Station
    const dxFrag = this.playerX - CONFIG.ARMORY_FRAG_SLOT_POS.x;
    const dzFrag = this.playerZ - CONFIG.ARMORY_FRAG_SLOT_POS.z;
    const fragDistSq = dxFrag * dxFrag + dzFrag * dzFrag;
    if (fragDistSq <= armoryRangeSq && fragDistSq < bestDistSq) {
      bestDistSq = fragDistSq;
      if (this.state.grenades >= CONFIG.GRENADE_MAX_COUNT) {
        best = {
          prompt: `Frag Grenades Full (${CONFIG.GRENADE_MAX_COUNT}/${CONFIG.GRENADE_MAX_COUNT})`,
          itemName: 'Frags Full',
          cost: null,
          affordable: true,
          kind: 'grenade_pack',
        };
      } else {
        best = {
          prompt: `[F] Buy Frag Grenades (${CONFIG.GRENADE_MAX_COUNT}) — ${CONFIG.GRENADE_BUY_COST} Doubloons`,
          itemName: 'Frag Pack',
          cost: CONFIG.GRENADE_BUY_COST,
          affordable: this.state.doubloons >= CONFIG.GRENADE_BUY_COST,
          kind: 'grenade_pack',
        };
      }
    }

    const dxClay = this.playerX - CONFIG.ARMORY_CLAYMORE_SLOT_POS.x;
    const dzClay = this.playerZ - CONFIG.ARMORY_CLAYMORE_SLOT_POS.z;
    const clayDistSq = dxClay * dxClay + dzClay * dzClay;
    if (clayDistSq <= armoryRangeSq && clayDistSq < bestDistSq) {
      bestDistSq = clayDistSq;
      if (this.state.claymores >= CONFIG.CLAYMORE_MAX_COUNT) {
        best = {
          prompt: `Claymore Mines Full (${CONFIG.CLAYMORE_MAX_COUNT}/${CONFIG.CLAYMORE_MAX_COUNT})`,
          itemName: 'Claymores Full',
          cost: null,
          affordable: true,
          kind: 'claymore_pack',
        };
      } else {
        best = {
          prompt: `[F] Buy Claymore Mines (${CONFIG.CLAYMORE_MAX_COUNT}) — ${CONFIG.CLAYMORE_BUY_COST} Doubloons`,
          itemName: 'Claymore Pack',
          cost: CONFIG.CLAYMORE_BUY_COST,
          affordable: this.state.doubloons >= CONFIG.CLAYMORE_BUY_COST,
          kind: 'claymore_pack',
        };
      }
    }

    // Armory Mercenary Companion Kiosk (1,500 Doubloons)
    const dxMerc = this.playerX - CONFIG.ARMORY_MERC_KIOSK_POS.x;
    const dzMerc = this.playerZ - CONFIG.ARMORY_MERC_KIOSK_POS.z;
    const mercDistSq = dxMerc * dxMerc + dzMerc * dzMerc;
    const mercRangeSq = (CONFIG.ARMORY_INTERACT_RANGE + 0.35) * (CONFIG.ARMORY_INTERACT_RANGE + 0.35);
    if (mercDistSq <= mercRangeSq && mercDistSq < bestDistSq) {
      bestDistSq = mercDistSq;
      if (!this.state.mercenaryHired) {
        best = {
          prompt: `Press E — Hire Mercenary (${CONFIG.MERC_COST.toLocaleString()} Doubloons)`,
          itemName: 'Hire Merc',
          cost: CONFIG.MERC_COST,
          affordable: this.state.doubloons >= CONFIG.MERC_COST,
          kind: 'mercenary',
        };
      } else {
        const modeLabel =
          this.mercenary.state.mode === 'sniper'
            ? 'Sniper Support'
            : this.mercenary.state.mode === 'repair'
            ? 'Repairing Window'
            : 'Armory Guard';
        best = {
          prompt: `Mercenary Active (${modeLabel}) — Standing Watch`,
          itemName: 'Merc Active',
          cost: null,
          affordable: true,
          kind: 'mercenary',
        };
      }
    }

    // Exterior Armory Riot Shield Duo Terminal (1,000 Doubloons)
    const dxRiot = this.playerX - CONFIG.ARMORY_RIOT_KIOSK_POS.x;
    const dzRiot = this.playerZ - CONFIG.ARMORY_RIOT_KIOSK_POS.z;
    const riotDistSq = dxRiot * dxRiot + dzRiot * dzRiot;
    const riotRangeSq = (CONFIG.ARMORY_INTERACT_RANGE + 0.55) * (CONFIG.ARMORY_INTERACT_RANGE + 0.55);
    if (riotDistSq <= riotRangeSq && riotDistSq < bestDistSq) {
      bestDistSq = riotDistSq;
      const aliveCount = this.riotDuo.getAliveCount();
      if (aliveCount === 0) {
        best = {
          prompt: `Press E — Hire Riot Shield Duo (${CONFIG.RIOT_DUO_COST.toLocaleString()} Doubloons)`,
          itemName: 'Riot Duo',
          cost: CONFIG.RIOT_DUO_COST,
          affordable: this.state.doubloons >= CONFIG.RIOT_DUO_COST,
          kind: 'riot_duo',
        };
      } else {
        best = {
          prompt: `Riot Shield Duo Active (${aliveCount}/2)`,
          itemName: 'Duo Active',
          cost: null,
          affordable: false,
          kind: 'riot_duo',
        };
      }
    }

    // Pier Pack-a-Punch Station (Cursed Forge — 5,000 Doubloons, Pier unlocked)
    if (this.state.pierUnlocked) {
      const dxPap = this.playerX - CONFIG.PAP_POS.x;
      const dzPap = this.playerZ - CONFIG.PAP_POS.z;
      const papDistSq = dxPap * dxPap + dzPap * dzPap;
      const papRangeSq = (CONFIG.ARMORY_INTERACT_RANGE + 0.65) * (CONFIG.ARMORY_INTERACT_RANGE + 0.65);
      if (papDistSq <= papRangeSq && papDistSq < bestDistSq) {
        bestDistSq = papDistSq;
        const activeId = this.state.activeWeapon;
        if (this.state.papWeapons[activeId]) {
          best = {
            prompt: `${WEAPONS[activeId].name} Already Pack-a-Punched`,
            itemName: 'Upgraded',
            cost: null,
            affordable: false,
            kind: 'pap_kiosk',
          };
        } else {
          best = {
            prompt: `[F] Pack-a-Punch ${WEAPONS[activeId].name} — ${CONFIG.PAP_COST.toLocaleString()} Doubloons`,
            itemName: 'Pack-a-Punch',
            cost: CONFIG.PAP_COST,
            affordable: this.state.doubloons >= CONFIG.PAP_COST,
            kind: 'pap_kiosk',
          };
        }
      }
    }

    // Direct Sandbag Barricade Repair (25 Doubloons)
    const damagedBarricadeIdx = this.barricades.findNearestDamagedBarricadeIndex(
      this.playerX,
      this.playerZ,
      CONFIG.INTERACT_RANGE
    );
    if (damagedBarricadeIdx >= 0) {
      const b = this.barricades.pool[damagedBarricadeIdx];
      const bDx = this.playerX - b.x;
      const bDz = this.playerZ - b.z;
      const bDistSq = bDx * bDx + bDz * bDz;
      if (bDistSq < bestDistSq) {
        bestDistSq = bDistSq;
        best = {
          prompt: `Press E — Repair Sandbag Cover (${b.hp}/${b.maxHp} HP) — ${CONFIG.BARRICADE_REPAIR_COST} Doubloons`,
          itemName: 'Repair Cover',
          cost: CONFIG.BARRICADE_REPAIR_COST,
          affordable: this.state.doubloons >= CONFIG.BARRICADE_REPAIR_COST,
          kind: 'barricade_repair',
          barricadeIndex: damagedBarricadeIdx,
        };
      }
    }

    return best;
  }

  private tryContextInteract(): void {
    const ctx = this.getContextualPrompt();
    if (!ctx.kind) return;

    if (ctx.kind === 'door' && ctx.doorIndex !== undefined) {
      const door = this.armory.doors[ctx.doorIndex];
      if (!door) return;
      if (!door.unlocked) {
        const res = tryOpenArmoryDoor(this.state, ctx.doorIndex);
        if (res === 'opened') {
          this.armory.syncPurchasedDoors(this.state.armoryDoorsOpen);
          this.audio.playDoorOpen();
          this.pools.spawnSparks(door.x, 1.35, door.z, 16, CONFIG.COLORS.GOLD_DOUBLOON);
          this.pushHudSnapshot();
        } else if (res === 'insufficient') {
          this.audio.playDeny();
        }
      } else if (this.armory.toggleDoor(ctx.doorIndex)) {
        this.audio.playDoorToggle(door.isOpen);
        this.pushHudSnapshot();
      } else {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'mystery_box') {
      if (this.state.mysteryBox.state === 'idle') {
        const res = trySpinMysteryBox(this.state);
        if (res === 'spun') {
          this.mysteryBoxSpinVisTimer = 0;
          this.audio.playMysteryBoxJingle();
          this.pools.spawnSparks(
            CONFIG.ARMORY_MYSTERY_BOX_POS.x,
            1.15,
            CONFIG.ARMORY_MYSTERY_BOX_POS.z,
            16,
            CONFIG.COLORS.CURSED_EMERALD
          );
          this.pushHudSnapshot();
        }
      } else if (this.state.mysteryBox.state === 'ready') {
        const res = tryTakeMysteryBoxWeapon(this.state);
        if (res !== 'not_ready') {
          this.switchToWeaponVisual(this.state.activeWeapon);
          this.audio.playPurchase();
          this.pools.spawnSparks(
            CONFIG.ARMORY_MYSTERY_BOX_POS.x,
            1.25,
            CONFIG.ARMORY_MYSTERY_BOX_POS.z,
            18,
            WEAPONS[this.state.activeWeapon].tracerColor
          );
          this.pushHudSnapshot();
        }
      }
    } else if (ctx.kind === 'grenade_pack') {
      if (tryBuyGrenadePack(this.state) === 'bought') {
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.ARMORY_FRAG_SLOT_POS.x,
          1.15,
          CONFIG.ARMORY_FRAG_SLOT_POS.z,
          12,
          0x4c9e52
        );
        this.pushHudSnapshot();
      }
    } else if (ctx.kind === 'claymore_pack') {
      if (tryBuyClaymorePack(this.state) === 'bought') {
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.ARMORY_CLAYMORE_SLOT_POS.x,
          1.15,
          CONFIG.ARMORY_CLAYMORE_SLOT_POS.z,
          12,
          CONFIG.COLORS.CURSED_EMERALD
        );
        this.pushHudSnapshot();
      }
    } else if (ctx.kind === 'armory_weapon' && ctx.weaponId) {
      const res = tryBuyArmoryWeapon(this.state, ctx.weaponId);
      if (res === 'bought') {
        this.switchToWeaponVisual(ctx.weaponId);
        this.audio.playPurchase();
        const pos =
          ctx.weaponId === 'rifle'
            ? CONFIG.ARMORY_RIFLE_POS
            : ctx.weaponId === 'shotgun'
            ? CONFIG.ARMORY_SHOTGUN_POS
            : ctx.weaponId === 'cutlass_carbine'
            ? CONFIG.ROOM_A_CARBINE_POS
            : CONFIG.ARMORY_SNIPER_POS;
        this.pools.spawnSparks(pos.x, pos.y, pos.z, 12, WEAPONS[ctx.weaponId].tracerColor);
        this.pushHudSnapshot();
      } else if (res === 'already' && this.state.activeWeapon !== ctx.weaponId) {
        this.switchWeapon(ctx.weaponId);
      }
    } else if (ctx.kind === 'ammo_box') {
      const res = tryBuyAmmoBox(this.state);
      if (res === 'refilled') {
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.ARMORY_AMMO_BOX_POS.x,
          1.0,
          CONFIG.ARMORY_AMMO_BOX_POS.z,
          14,
          CONFIG.COLORS.CURSED_EMERALD
        );
        this.pushHudSnapshot();
      }
    } else if (ctx.kind === 'wallbuy') {
      const res = tryBuySmgOrAmmo(this.state);
      if (res === 'bought_smg' || res === 'bought_ammo') {
        this.switchToWeaponVisual('smg');
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.WALL_BUY_POS.x,
          1.4,
          CONFIG.WALL_BUY_POS.z,
          10,
          CONFIG.COLORS.CURSED_EMERALD
        );
        this.pushHudSnapshot();
      } else if (res === 'insufficient') {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'perk' && ctx.perkId) {
      const res = tryBuyPerk(this.state, ctx.perkId);
      if (res === 'bought') {
        const spec = PERK_SPECS[ctx.perkId];
        this.audio.playPerkPurchase();
        this.pools.spawnSparks(
          spec.position.x,
          1.5,
          spec.position.z,
          16,
          spec.color
        );
        this.pushHudSnapshot();
      } else if (res === 'insufficient') {
        this.audio.playDeny();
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
      } else if (res === 'insufficient') {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'mercenary') {
      const res = tryHireMercenary(this.state);
      if (res === 'hired') {
        this.mercenary.activate(
          CONFIG.ARMORY_MERC_KIOSK_POS.x - 1.0,
          CONFIG.ARMORY_MERC_KIOSK_POS.z + 0.85
        );
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.ARMORY_MERC_KIOSK_POS.x,
          1.25,
          CONFIG.ARMORY_MERC_KIOSK_POS.z,
          18,
          0x7cf8ff
        );
        this.pushHudSnapshot();
      } else if (res === 'insufficient') {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'riot_duo') {
      const res = tryHireRiotDuo(this.state, this.riotDuo.getAliveCount());
      if (res === 'hired') {
        this.riotDuo.spawnDuo(
          CONFIG.ARMORY_RIOT_KIOSK_POS.x,
          CONFIG.ARMORY_RIOT_KIOSK_POS.z + 1.55,
          this.yaw
        );
        this.audio.playPurchase();
        this.pools.spawnSparks(
          CONFIG.ARMORY_RIOT_KIOSK_POS.x,
          1.25,
          CONFIG.ARMORY_RIOT_KIOSK_POS.z + 0.4,
          18,
          0x45d8ff
        );
        this.pushHudSnapshot();
      } else {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'pap_kiosk') {
      const res = tryPackAPunchWeapon(this.state);
      if (res === 'upgraded') {
        this.syncWeaponPapVisuals(this.state.activeWeapon, this.elapsedTime);
        this.audio.playPerkPurchase();
        this.pools.spawnSparks(CONFIG.PAP_POS.x, 1.55, CONFIG.PAP_POS.z, 22, 0xe040fb);
        this.pools.spawnSparks(CONFIG.PAP_POS.x, 1.35, CONFIG.PAP_POS.z, 12, CONFIG.COLORS.GOLD_DOUBLOON);
        this.state.powerUpBannerText = 'PACK-A-PUNCHED!';
        this.state.powerUpBannerTimer = 2.4;
        this.pushHudSnapshot();
      } else {
        this.audio.playDeny();
      }
    } else if (ctx.kind === 'barricade_repair' && ctx.barricadeIndex !== undefined) {
      if (
        this.state.doubloons >= CONFIG.BARRICADE_REPAIR_COST &&
        this.barricades.repairBarricade(ctx.barricadeIndex)
      ) {
        this.state.doubloons -= CONFIG.BARRICADE_REPAIR_COST;
        const b = this.barricades.pool[ctx.barricadeIndex];
        this.audio.playPlankRepair();
        this.pools.spawnSparks(b.x, 1.0, b.z, 12, CONFIG.COLORS.GOLD_DOUBLOON);
        this.pushHudSnapshot();
      } else {
        this.audio.playDeny();
      }
    }
  }

  private applyRombieHit(
    targetIndex: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    isHeadshot: boolean,
    damage: number,
    opts?: {
      hitZone?: 'head' | 'body' | 'limb';
      isMelee?: boolean;
      awardHitPoints?: boolean;
      knockbackX?: number;
      knockbackZ?: number;
      fromMercenary?: boolean;
      fromTurret?: boolean;
    }
  ): { hit: boolean; killed: boolean; reward: number } {
    const entity = this.pools.rombies[targetIndex];
    if (!entity || !entity.active || entity.isDying) {
      return { hit: false, killed: false, reward: 0 };
    }

    const isMelee = opts?.isMelee === true;
    const isLimb = opts?.hitZone === 'limb';
    const awardHitPoints = opts?.awardHitPoints !== false;
    const fromMercenary = opts?.fromMercenary === true;
    const fromTurret = opts?.fromTurret === true;

    const effectiveDamage =
      this.state.instaKillTimer > 0 && !fromMercenary && !fromTurret
        ? Math.max(damage, entity.hp + 1)
        : damage;

    entity.hp -= effectiveDamage;
    this.ai.triggerHitReaction(
      entity,
      isHeadshot,
      opts?.knockbackX ?? 0,
      opts?.knockbackZ ?? 0
    );

    const killed = entity.hp <= 0;
    const reward = fromMercenary
      ? killed
        ? 30
        : 0
      : fromTurret
      ? !awardHitPoints
        ? 0
        : killed
        ? CONFIG.REWARD_KILL_BODY
        : CONFIG.REWARD_HIT
      : killed
      ? calculateHitReward(true, isHeadshot, isMelee)
      : awardHitPoints
      ? CONFIG.REWARD_HIT
      : 0;

    if (reward > 0) {
      const awarded = awardDoubloons(this.state, reward);
      if (!fromMercenary) {
        const popupKind: FloatingPointKind = killed
          ? isMelee
            ? 'melee_kill'
            : isHeadshot
            ? 'head_kill'
            : 'body_kill'
          : 'hit';
        this.combatHud.spawnPointsPopup(awarded, popupKind);
      }
    }

    const sparkHex =
      isHeadshot || isMelee
        ? CONFIG.COLORS.GOLD_DOUBLOON
        : isLimb
        ? 0x6bb886
        : CONFIG.COLORS.CURSED_EMERALD;
    this.pools.spawnSparks(
      hitX,
      hitY,
      hitZ,
      isHeadshot && killed ? 16 : isHeadshot || killed ? 10 : isLimb ? 4 : 6,
      sparkHex
    );
    if (isHeadshot) {
      this.pools.spawnSparks(hitX, hitY, hitZ, 6, 0xfff3b0);
    }
    if (!isMelee) {
      this.pools.spawnSparks(hitX, hitY, hitZ, 3, 0x8e1919);
    }

    if (killed) {
      this.pools.markRombieDying(entity, isHeadshot);
      if (isHeadshot) {
        // Extra crimson-gold head-pop burst at skull height
        this.pools.spawnSparks(entity.x, 1.68, entity.z, 10, 0xff4d4d);
      }
      if (!fromMercenary && !fromTurret) {
        this.audio.playZombieDeath();

        // 1. Kraken Overdrive charge (headshots +12 vs body +6) & headshot mag refund during Overdrive
        if (this.state.overdriveTimer <= 0) {
          const chargeGain = isHeadshot ? 12 : isMelee ? 10 : 6;
          this.state.overdriveCharge = Math.min(100, this.state.overdriveCharge + chargeGain);
        } else if (isHeadshot && !isMelee) {
          const effSpec = this.getActiveSpec();
          const activeAmmo = this.state.weaponAmmo[this.state.activeWeapon];
          if (activeAmmo.mag < effSpec.magSize) {
            activeAmmo.mag += 1;
          }
        }

        // 2. Headshot & Multi-Kill streak callout badges (5x / 10x)
        if (isHeadshot) {
          this.headshotStreakCount += 1;
          if (this.headshotStreakCount === 5 || (this.headshotStreakCount >= 10 && this.headshotStreakCount % 5 === 0)) {
            this.state.streakBadgeText =
              this.headshotStreakCount >= 10
                ? `${this.headshotStreakCount}x DEADEYE STREAK`
                : '5x HEADSHOT STREAK';
            this.state.streakBadgeTimer = 2.2;
            this.audio.playStreakChime();
          }
        } else {
          this.headshotStreakCount = 0;
        }

        this.multiKillCount += 1;
        this.multiKillWindowTimer = 3.5;
        if (this.multiKillCount === 5 || this.multiKillCount === 10) {
          this.state.streakBadgeText =
            this.multiKillCount >= 10 ? '10x RAMPAGE!' : '5x MULTI-KILL';
          this.state.streakBadgeTimer = 2.2;
          this.audio.playStreakChime();
        }

        // 3. Rare pooled Power-Up Drop (Max Ammo, Double Doubloons, Insta-Kill, Carpenter)
        if (this.powerUpDropCooldown <= 0 && Math.random() < 0.07) {
          const roll = Math.random();
          const dropKind: PowerUpKind =
            roll < 0.28
              ? 'max_ammo'
              : roll < 0.56
              ? 'double_points'
              : roll < 0.8
              ? 'insta_kill'
              : 'carpenter';
          this.pools.spawnPowerUpDrop(dropKind, entity.x, entity.z);
          this.powerUpDropCooldown = 4.5;
        }
      } else if (fromTurret && this.state.doublePointsTimer > 0 && !this.turretAssistAwardedThisTick) {
        this.turretAssistAwardedThisTick = true;
        this.state.doubloons += 25;
        this.state.totalDoubloonsEarned += 25;
        this.combatHud.spawnPointsPopup(25, 'hit');
      }
      this.state.kills += 1;
      this.state.waveKills += 1;
      if (fromMercenary) this.state.mercenaryKills += 1;
      if (isHeadshot && !fromMercenary) this.state.headshots += 1;
    } else if (!fromMercenary && !fromTurret) {
      this.audio.playZombieHurt(isHeadshot);
    }
    return { hit: true, killed, reward };
  }

  private applyWeaponSplash(
    x: number,
    y: number,
    z: number,
    radius: number,
    damage: number,
    colorHex: number,
    excludeTargetIndex: number
  ): { anyHit: boolean; anyKill: boolean } {
    this.pools.spawnSparks(x, y, z, 9, colorHex);
    let anyHit = false;
    let anyKill = false;
    const rombies = this.pools.rombies;
    const rSq = radius * radius;
    for (let i = 0; i < rombies.length; i++) {
      if (i === excludeTargetIndex) continue;
      const r = rombies[i];
      if (!r.active || r.isDying) continue;
      const dx = r.x - x;
      const dz = r.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const dist = Math.sqrt(dSq);
      const falloff = 1 - 0.5 * (dist / radius);
      const splashRes = this.applyRombieHit(
        r.index,
        r.x,
        1.1,
        r.z,
        false,
        Math.round(damage * falloff),
        {
          hitZone: 'body',
          awardHitPoints: false,
          knockbackX: dist > 0.01 ? (dx / dist) * 2.2 : 0,
          knockbackZ: dist > 0.01 ? (dz / dist) * 2.2 : 0,
        }
      );
      if (splashRes.hit) {
        anyHit = true;
        if (splashRes.killed) anyKill = true;
      }
    }
    if (anyHit) {
      this.state.hitmarkerTimer = 0.16;
      this.state.hitmarkerKind = anyKill ? 'crit' : 'hit';
      this.crosshairAds.triggerHitmarker(anyKill ? 'kill' : 'body');
      this.combatHud.spawnReticleHitMarker(10);
    }
    return { anyHit, anyKill };
  }

  private tryMeleeSlash(): void {
    if (this.state.phase !== 'playing' || this.meleeCooldown > 0) return;

    this.audio.unlock();
    tryCancelWeaponReload(this.state);
    this.meleeCooldown = CONFIG.MELEE_COOLDOWN;
    this.meleeAnimTimer = 0.24;
    this.adsHeld = false;
    this.gamepadAdsToggleActive = false;
    this.audio.playMeleeSlash();

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    const targetIdx = findMeleeCutlassTarget(
      this.playerX,
      this.playerZ,
      fwdX,
      fwdZ,
      this.pools.rombies,
      CONFIG.MELEE_RANGE,
      CONFIG.MELEE_COS_HALF_ANGLE
    );

    if (targetIdx >= 0) {
      const entity = this.pools.rombies[targetIdx];
      // Subtle forward lunge feel toward target without clipping walls/doors/barricades
      const dx = entity.x - this.playerX;
      const dz = entity.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.95) {
        const lungeDist = Math.min(0.42, dist - 0.9);
        const nx = dx / dist;
        const nz = dz / dist;
        resolveArenaMovement(
          this.playerX + nx * lungeDist,
          this.playerZ + nz * lungeDist,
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
        this.armory.resolveCircleCollision(
          _pushScratch.x,
          _pushScratch.z,
          CONFIG.PLAYER_RADIUS,
          false,
          _pushScratch
        );
        this.playerX = _pushScratch.x;
        this.playerZ = _pushScratch.z;
      }

      const res = this.applyRombieHit(
        targetIdx,
        entity.x,
        1.25,
        entity.z,
        false,
        CONFIG.MELEE_DAMAGE,
        {
          isMelee: true,
          awardHitPoints: true,
          knockbackX: fwdX * 4.2,
          knockbackZ: fwdZ * 4.2,
        }
      );

      if (res.hit) {
        this.audio.playMeleeHit();
        if (res.killed) this.audio.playKillConfirm();
        this.gamepad.rumble(55, 0.35, 0.45);
        this.state.hitstopTimer = 0.04;
        this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + 0.24);
        this.state.hitmarkerTimer = 0.18;
        this.state.hitmarkerKind = res.killed ? 'kill' : 'hit';
        this.crosshairAds.triggerHitmarker(res.killed ? 'kill' : 'body');
        this.pushHudSnapshot();
      }
    }
  }

  private tryFireWeapon(isBurstFollowup = false): void {
    const spec = this.getActiveSpec();
    const ammo = this.state.weaponAmmo[this.state.activeWeapon];

    if (this.state.isReloading && this.state.reloadSeated) {
      tryCancelWeaponReload(this.state);
      this.pushHudSnapshot();
    }

    if (
      this.state.isReloading ||
      (!isBurstFollowup && this.state.fireCooldown > 0) ||
      this.boltCycleTimer > 0 ||
      this.sprintToFireTimer > 0 ||
      this.weaponSwapTimer > 0
    ) {
      return;
    }

    if (ammo.mag <= 0) {
      this.burstRemaining = 0;
      this.burstCooldown = 0;
      if (ammo.reserve !== 0 && !this.state.isReloading) {
        this.audio.playDryFire();
        if (startWeaponReload(this.state)) {
          this.audio.playReloadClick();
          this.pushHudSnapshot();
        }
      } else if (this.dryFireCooldown <= 0) {
        this.dryFireCooldown = 0.22;
        this.audio.playDryFire();
      }
      return;
    }

    ammo.mag -= 1;
    const perkMods = getPerkModifiers(this.state);
    const baseCooldown = (1 / spec.fireRate) * (this.state.overdriveTimer > 0 ? 0.72 : 1.0);
    this.state.fireCooldown = baseCooldown / perkMods.fireRateMultiplier;

    if (spec.fireMode === 'burst' && (spec.burstCount ?? 1) > 1) {
      if (!isBurstFollowup) {
        this.burstRemaining = Math.min((spec.burstCount ?? 3) - 1, ammo.mag);
        this.burstCooldown = Math.max(0.055, baseCooldown / perkMods.fireRateMultiplier);
      } else if (this.burstRemaining > 0) {
        this.burstCooldown = Math.max(0.055, baseCooldown / perkMods.fireRateMultiplier);
      }
      if (this.burstRemaining === 0) {
        this.state.fireCooldown = Math.max(this.state.fireCooldown, 0.19 / perkMods.fireRateMultiplier);
      }
    }

    if (ammo.mag > 0 && ammo.mag / spec.magSize <= 0.2) {
      this.audio.playLowAmmoTick();
    }
    if (spec.fireMode === 'bolt') {
      this.boltCycleDuration = spec.boltCycleTimeS ?? 0.78;
      this.boltCycleTimer = this.boltCycleDuration;
      this.audio.playBoltCycle();
      if (this.sniperAutoUnscope && this.state.isAds) {
        this.autoUnscopeTimer = Math.min(0.65, this.boltCycleDuration * 0.72);
      }
    }

    const adsAlpha = this.crosshairAds.getAdsAlpha();
    let spreadRad = calculateWeaponSpreadRad(
      spec,
      adsAlpha,
      this.shotBloomDeg,
      this.currentMoveSpeedRatio,
      this.currentIsSprinting,
      !this.playerGrounded
    );
    if (spec.id === 'chaingun' && this.chaingunSpinVel > 0.1) {
      const spinFactor = Math.min(1, this.chaingunSpinVel / 18.0);
      spreadRad *= 1 - spinFactor * (0.18 + adsAlpha * 0.32);
    }
    this.shotBloomDeg = Math.min(spec.maxBloomDeg, this.shotBloomDeg + spec.bloomPerShotDeg);
    this.sustainedFireHeat = Math.min(1.0, this.sustainedFireHeat + (spec.semiAuto ? 0.14 : 0.1));

    // Spring-damped dual camera recoil kick (pitch climb + bounded yaw drift + heavy weapon roll)
    computeWeaponRecoilImpulse(
      spec,
      adsAlpha,
      this.sustainedFireHeat,
      Math.random(),
      Math.random(),
      _recoilImpulseOut
    );
    this.camRecoilPitchVel += _recoilImpulseOut.pitchVelRad;
    this.camRecoilYawVel += _recoilImpulseOut.yawVelRad;
    this.camRecoilRollVel += _recoilImpulseOut.rollVelRad;
    this.recoilOffset = Math.min(0.08, this.recoilOffset + _recoilImpulseOut.kickZ * 0.32);

    const traumaKick =
      spec.id === 'sniper' || spec.id === 'shotgun' || spec.id === 'lavalauncher' || spec.id === 'harpoon_rail'
        ? 0.28
        : spec.id === 'flintlock' || spec.id === 'raygun' || spec.id === 'trench_auto'
        ? 0.18
        : 0.09;
    this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + traumaKick);
    this.crosshairAds.onWeaponFire(spec.semiAuto ? 1.2 : 0.82, spec.fovPunch ?? 0);
    this.muzzleFlashDuration = GUNPLAY_TUNING.muzzleFlashDurationS;
    this.muzzleFlashTimer = this.muzzleFlashDuration;
    this.slideActionTimer = spec.id === 'sniper' ? 0 : 0.095;
    if (spec.id === 'shotgun') {
      this.shotgunPumpTimer = 0.48;
    } else if (spec.id === 'chaingun') {
      this.chaingunSpinVel = 18.0;
    }
    const activeRig = this.viewmodels[this.state.activeWeapon];
    if (activeRig.muzzleFlashMat) {
      activeRig.muzzleFlashMat.color.setHex(
        this.state.papWeapons[spec.id] ? 0xe040fb : (activeRig.baseFlashColor ?? 0xffd570)
      );
    }
    activeRig.muzzleFlash.visible = true;
    activeRig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    const adsFlashScale = 1 - adsAlpha * (1 - GUNPLAY_TUNING.muzzleFlashAdsScale);
    this.muzzleFlashBaseScale = (0.85 + Math.random() * 0.35) * adsFlashScale;
    activeRig.muzzleFlash.scale.setScalar(this.muzzleFlashBaseScale);
    this.audio.playGunshot(spec.id);
    this.gamepad.rumble(
      traumaKick >= 0.25 ? 70 : 35,
      Math.min(0.85, traumaKick * 2.2),
      Math.min(0.65, traumaKick * 1.4)
    );

    const pellets = spec.pelletCount;
    const pierceCount = Math.max(1, spec.penetrationCount);
    const maxNonLethalTicks =
      spec.id === 'shotgun' || spec.id === 'trench_auto'
        ? CONFIG.SHOTGUN_MAX_HIT_POINT_TICKS
        : pellets * pierceCount;
    const knockbackMag = spec.knockback ?? 0;

    // World-space muzzle tracer origin (converges cleanly toward sightline center on ADS)
    activeRig.muzzleFlash.getWorldPosition(_muzzleWorld);
    _camEuler.set(this.pitch + this.camRecoilPitch, this.yaw + this.camRecoilYaw, 0, 'YXZ');
    _baseRayDir.set(0, 0, -1).applyEuler(_camEuler).normalize();
    if (adsAlpha > 0.05) {
      const centerBlend = adsAlpha * GUNPLAY_TUNING.adsTracerConvergeBlend;
      _muzzleWorld.x += (this.camera.position.x + _baseRayDir.x * 0.65 - _muzzleWorld.x) * centerBlend;
      _muzzleWorld.y +=
        (this.camera.position.y + _baseRayDir.y * 0.65 - GUNPLAY_TUNING.adsTracerDropOffset - _muzzleWorld.y) *
        centerBlend;
      _muzzleWorld.z += (this.camera.position.z + _baseRayDir.z * 0.65 - _muzzleWorld.z) * centerBlend;
    }

    // Pooled barrel smoke wisps scaled by caliber & cadence (zero-GC)
    this.tracerFireCount += 1;
    const isHeavySmoke = spec.id === 'shotgun' || spec.id === 'sniper' || spec.id === 'lavalauncher';
    const isSinglePuff = spec.id === 'flintlock' || spec.id === 'raygun';
    const smokeCount = isHeavySmoke ? 2 : isSinglePuff || this.tracerFireCount % 3 === 0 ? 1 : 0;
    if (smokeCount > 0) {
      this.pools.spawnSmoke(
        _muzzleWorld.x + _baseRayDir.x * 0.22,
        _muzzleWorld.y + _baseRayDir.y * 0.22 - 0.02,
        _muzzleWorld.z + _baseRayDir.z * 0.22,
        smokeCount,
        _baseRayDir.x,
        _baseRayDir.y,
        _baseRayDir.z,
        spec.id === 'raygun' ? 0x9ef7d0 : spec.id === 'lavalauncher' ? 0xffb38a : 0xd8e2ec
      );
    }

    const tracerWidth =
      spec.id === 'sniper'
        ? 1.35
        : spec.id === 'lmg' || spec.id === 'chaingun'
        ? 1.12
        : spec.id === 'shotgun'
        ? 0.85
        : 1.0;

    // 1. Magma Mortar fires an arcing molten shell that spawns a damaging lava pool on impact
    if (spec.isLavaLauncher) {
      sampleSpreadDirection(_baseRayDir, spreadRad, 0, 1, _rayDir);
      const projSpeed = spec.projectileSpeed ?? 21.0;
      this.pools.spawnLavaProjectile(
        _muzzleWorld.x,
        _muzzleWorld.y,
        _muzzleWorld.z,
        _rayDir.x * projSpeed,
        _rayDir.y * projSpeed + 3.2,
        _rayDir.z * projSpeed
      );
      if (ammo.mag === 0) {
        if (startWeaponReload(this.state)) {
          this.audio.playReloadClick();
        }
      }
      this.pushHudSnapshot();
      return;
    }

    // 2. High-velocity pooled ballistic projectiles (Kraken Sniper Rifle & Aether Ray Gun)
    if (spec.projectileType === 'ballistic') {
      _rayOrigin.copy(this.camera.position);
      sampleSpreadDirection(_baseRayDir, spreadRad, 0, 1, _rayDir);

      const speed = spec.projectileSpeed ?? 220;
      const drop = spec.projectileDrop ?? 1.5;
      this.pools.spawnBallisticProjectile(
        spec.id,
        _rayOrigin.x + _rayDir.x * 0.35,
        _rayOrigin.y + _rayDir.y * 0.35,
        _rayOrigin.z + _rayDir.z * 0.35,
        _rayDir.x,
        _rayDir.y,
        _rayDir.z,
        speed,
        drop,
        spec.range,
        pierceCount,
        spec.tracerColor,
        spec.splashRadius ?? 0,
        spec.splashDamage ?? 0,
        knockbackMag
      );

      // Immediate muzzle flash tracer streak from barrel tip along aim vector
      const streakDist = Math.min(16, spec.range);
      this.pools.spawnTracer(
        _muzzleWorld.x,
        _muzzleWorld.y,
        _muzzleWorld.z,
        _rayOrigin.x + _rayDir.x * streakDist,
        _rayOrigin.y + _rayDir.y * streakDist,
        _rayOrigin.z + _rayDir.z * streakDist,
        spec.tracerColor,
        tracerWidth
      );

      if (ammo.mag === 0) {
        if (startWeaponReload(this.state)) {
          this.audio.playReloadClick();
        }
      }
      this.pushHudSnapshot();
      return;
    }

    // 3. Analytical hitscan ballistics (with Head > Torso > Limbs, distance falloff, penetration, and surface sparks)
    let anyHit = false;
    let anyKill = false;
    let anyHeadshot = false;
    let nonLethalTicksUsed = 0;

    for (let p = 0; p < pellets; p++) {
      _rayOrigin.copy(this.camera.position);
      sampleSpreadDirection(_baseRayDir, spreadRad, p, pellets, _rayDir);

      // Zero-GC analytical ballistic occlusion (honors Armory firing windows, door viewports & barricade cutouts)
      let wallDist = raycastArenaObstacles(
        _rayOrigin,
        _rayDir,
        spec.range,
        this.state.pierUnlocked,
        ARENA_OBSTACLES,
        _worldHit
      );
      wallDist = raycastArmoryDoors(
        _rayOrigin,
        _rayDir,
        wallDist,
        this.armory.doors,
        2.6,
        CONFIG.ARMORY_BOUNDS.height,
        1.05,
        1.65,
        _worldHit
      );
      wallDist = raycastArmoryWindows(
        _rayOrigin,
        _rayDir,
        wallDist,
        this.armory.windows,
        0.95,
        2.15,
        CONFIG.ARMORY_BOUNDS.height,
        0.2,
        _worldHit
      );
      wallDist = raycastBarricades(
        _rayOrigin,
        _rayDir,
        wallDist,
        this.barricades.pool,
        _worldHit
      );

      let endPointX = _rayOrigin.x + _rayDir.x * wallDist;
      let endPointY = _rayOrigin.y + _rayDir.y * wallDist;
      let endPointZ = _rayOrigin.z + _rayDir.z * wallDist;
      let pelletHitRombie = false;
      let primaryHitIndex = -1;

      if (pierceCount > 1) {
        const count = raycastRombiesPiercing(
          _rayOrigin,
          _rayDir,
          this.pools.hitboxTargets,
          this.pools.hitboxTargets.length,
          wallDist,
          pierceCount,
          _pierceResults
        );
        for (let h = 0; h < count; h++) {
          const hr = _pierceResults[h];
          const hitZone: 'head' | 'body' | 'limb' =
            hr.zone === 'head' ? 'head' : hr.zone === 'limb' ? 'limb' : 'body';
          const isHeadshot = hitZone === 'head';
          const dmg = calculateBallisticDamage(spec, hitZone, hr.distance, h);
          const kbScale = knockbackMag > 0 ? knockbackMag / pellets : 0;
          const res = this.applyRombieHit(
            hr.targetIndex,
            hr.hitX,
            hr.hitY,
            hr.hitZ,
            isHeadshot,
            dmg,
            {
              hitZone,
              awardHitPoints: nonLethalTicksUsed < maxNonLethalTicks,
              knockbackX: _rayDir.x * kbScale,
              knockbackZ: _rayDir.z * kbScale,
            }
          );
          if (res.hit) {
            const econ = computeShotPelletReward(
              res.killed,
              isHeadshot,
              nonLethalTicksUsed,
              maxNonLethalTicks
            );
            nonLethalTicksUsed = econ.nextTicksUsed;
            pelletHitRombie = true;
            anyHit = true;
            if (isHeadshot) anyHeadshot = true;
            if (res.killed) anyKill = true;
          }
        }
      } else {
        const didHit = raycastRombies(
          _rayOrigin,
          _rayDir,
          this.pools.hitboxTargets,
          this.pools.hitboxTargets.length,
          wallDist,
          _hitResult
        );
        if (didHit) {
          primaryHitIndex = _hitResult.targetIndex;
          endPointX = _hitResult.hitX;
          endPointY = _hitResult.hitY;
          endPointZ = _hitResult.hitZ;
          const hitZone: 'head' | 'body' | 'limb' =
            _hitResult.zone === 'head' ? 'head' : _hitResult.zone === 'limb' ? 'limb' : 'body';
          const isHeadshot = hitZone === 'head';
          const dmg = calculateBallisticDamage(spec, hitZone, _hitResult.distance, 0);
          // Close-range shotgun knockback falls off smoothly with distance
          const closeScale =
            knockbackMag > 0
              ? Math.max(0.25, 1 - _hitResult.distance / 14) * (knockbackMag / Math.sqrt(pellets))
              : 0;
          const res = this.applyRombieHit(
            _hitResult.targetIndex,
            _hitResult.hitX,
            _hitResult.hitY,
            _hitResult.hitZ,
            isHeadshot,
            dmg,
            {
              hitZone,
              awardHitPoints: nonLethalTicksUsed < maxNonLethalTicks,
              knockbackX: _rayDir.x * closeScale,
              knockbackZ: _rayDir.z * closeScale,
            }
          );
          if (res.hit) {
            const econ = computeShotPelletReward(
              res.killed,
              isHeadshot,
              nonLethalTicksUsed,
              maxNonLethalTicks
            );
            nonLethalTicksUsed = econ.nextTicksUsed;
            pelletHitRombie = true;
            anyHit = true;
            if (isHeadshot) anyHeadshot = true;
            if (res.killed) anyKill = true;
          }
        }
      }

      if (spec.splashRadius && spec.splashDamage && (pelletHitRombie || wallDist < spec.range)) {
        const sp = this.applyWeaponSplash(
          endPointX,
          endPointY,
          endPointZ,
          spec.splashRadius,
          spec.splashDamage,
          spec.tracerColor,
          primaryHitIndex
        );
        if (sp.anyHit) anyHit = true;
        if (sp.anyKill) anyKill = true;
      } else if (!pelletHitRombie && wallDist < spec.range) {
        this.audio.playSurfaceImpact(_worldHit.surface);
        this.pools.spawnSparks(
          endPointX,
          endPointY,
          endPointZ,
          _worldHit.surface === 'metal' ? 5 : 3,
          getSurfaceSparkColor(_worldHit.surface)
        );
      }

      this.pools.spawnTracer(
        _muzzleWorld.x,
        _muzzleWorld.y,
        _muzzleWorld.z,
        endPointX,
        endPointY,
        endPointZ,
        spec.tracerColor,
        tracerWidth
      );
    }

    if (anyHit) {
      this.state.hitmarkerTimer = 0.16;
      this.state.hitmarkerKind = anyKill ? 'kill' : anyHeadshot ? 'crit' : 'hit';
      this.crosshairAds.triggerHitmarker(anyKill ? 'kill' : anyHeadshot ? 'head' : 'body');
      this.combatHud.spawnReticleHitMarker(10);
      if (anyHeadshot) {
        this.headshotChainCount = Math.min(8, this.headshotChainCount + 1);
        this.headshotChainTimer = 4.0;
        this.audio.playHeadshotDing(this.headshotChainCount - 1);
        this.state.hitstopTimer = 0.022;
        this.crosshairAds.triggerCritPunch(0.65);
      } else {
        this.audio.playBodyHit();
      }
      if (anyKill) {
        this.audio.playKillConfirm();
        if (!anyHeadshot) {
          this.state.hitstopTimer = Math.max(this.state.hitstopTimer, 0.02);
          this.crosshairAds.triggerCritPunch(0.45);
        }
      }
    }

    if (shouldAutoReloadWeapon(ammo.mag, ammo.reserve, this.state.isReloading)) {
      this.burstRemaining = 0;
      this.burstCooldown = 0;
      if (startWeaponReload(this.state)) {
        this.audio.playReloadClick();
      }
    }
    this.pushHudSnapshot();
  }

  private applyExplosionDamage(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDamage: number,
    sparkColor: number,
    knockbackScale: number
  ): void {
    this.pools.spawnSparks(x, Math.max(0.35, y), z, 20, sparkColor);
    this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + 0.42);
    let anyHit = false;
    let anyKill = false;
    const rombies = this.pools.rombies;
    const rSqMax = radius * radius;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;
      const dx = r.x - x;
      const dy = (1.0 - y) * 0.55;
      const dz = r.z - z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSqMax) continue;
      const dist = Math.sqrt(dSq);
      const falloff = 1 - 0.62 * (dist / radius);
      const pDist = Math.hypot(dx, dz) || 1;
      const res = this.applyRombieHit(
        r.index,
        r.x,
        1.15,
        r.z,
        false,
        Math.round(maxDamage * falloff),
        {
          awardHitPoints: false,
          knockbackX: (dx / pDist) * knockbackScale,
          knockbackZ: (dz / pDist) * knockbackScale,
        }
      );
      if (res.hit) {
        anyHit = true;
        if (res.killed) anyKill = true;
      }
    }
    if (anyHit) {
      this.state.hitmarkerTimer = 0.2;
      this.state.hitmarkerKind = anyKill ? 'crit' : 'hit';
      this.crosshairAds.triggerHitmarker(anyKill ? 'kill' : 'body');
      this.combatHud.spawnReticleHitMarker(10);
    }
  }

  private applyDirectionalExplosion(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    range: number,
    maxDamage: number
  ): void {
    this.pools.spawnSparks(x + dirX * 0.85, 0.55, z + dirZ * 0.85, 18, 0xff8c2a);
    this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + 0.36);
    let anyHit = false;
    let anyKill = false;
    const rombies = this.pools.rombies;
    const rangeSq = range * range;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;
      const dx = r.x - x;
      const dz = r.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rangeSq) continue;
      const dist = Math.sqrt(dSq) || 1;
      const dot = (dx * dirX + dz * dirZ) / dist;
      if (dist > 1.1 && dot < CONFIG.CLAYMORE_TRIGGER_COS * 0.65) continue;
      const falloff = 1 - 0.45 * (dist / range);
      const res = this.applyRombieHit(
        r.index,
        r.x,
        1.1,
        r.z,
        false,
        Math.round(maxDamage * falloff),
        {
          awardHitPoints: false,
          knockbackX: dirX * 7.5,
          knockbackZ: dirZ * 7.5,
        }
      );
      if (res.hit) {
        anyHit = true;
        if (res.killed) anyKill = true;
      }
    }
    if (anyHit) {
      this.state.hitmarkerTimer = 0.2;
      this.state.hitmarkerKind = anyKill ? 'crit' : 'hit';
      this.crosshairAds.triggerHitmarker(anyKill ? 'kill' : 'body');
      if (anyKill && this.state.doublePointsTimer > 0 && !this.turretAssistAwardedThisTick) {
        this.turretAssistAwardedThisTick = true;
        this.state.doubloons += 25;
        this.state.totalDoubloonsEarned += 25;
        this.combatHud.spawnPointsPopup(25, 'hit');
      }
    }
  }

  private applyRiotBombBlast(x: number, z: number): number {
    this.audio.playExplosion();
    this.pools.spawnSparks(x, 0.9, z, 24, 0xff8822);
    this.pools.spawnSparks(x, 1.15, z, 14, 0x45d8ff);
    this.state.cameraTrauma = Math.min(1.0, this.state.cameraTrauma + 0.45);

    let killedCount = 0;
    let anyHit = false;
    const rombies = this.pools.rombies;
    const rSqMax = RIOT_DUO_CONFIG.bombRadiusM * RIOT_DUO_CONFIG.bombRadiusM;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;
      const dx = r.x - x;
      const dz = r.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSqMax) continue;
      const dist = Math.sqrt(dSq);
      const isBoss = r.archetype === 'quartermaster';
      const dmg = computeRiotBombZombieDamage(dist, isBoss);
      if (dmg <= 0) continue;
      const inv = dist > 1e-4 ? 1 / dist : 1;
      const knockScale = isBoss ? RIOT_DUO_CONFIG.bombKnockback : 4.2;
      const res = this.applyRombieHit(r.index, r.x, 1.15, r.z, false, dmg, {
        awardHitPoints: false,
        knockbackX: (dist > 1e-4 ? dx * inv : 1) * knockScale,
        knockbackZ: (dist > 1e-4 ? dz * inv : 0) * knockScale,
      });
      if (res.hit) {
        anyHit = true;
        if (res.killed) killedCount++;
      }
    }
    if (anyHit) {
      this.state.hitmarkerTimer = 0.22;
      this.state.hitmarkerKind = killedCount > 0 ? 'crit' : 'hit';
      this.crosshairAds.triggerHitmarker(killedCount > 0 ? 'kill' : 'body');
    }
    return killedCount;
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
    for (let i = 0; i < this.arena.perkBeacons.length; i++) {
      this.arena.perkBeacons[i].rotation.y = this.elapsedTime * 1.4 + i * 0.7;
    }
    this.arena.papBeacon.rotation.y = this.elapsedTime * 2.1;
    this.arena.papBeacon.position.y = 2.08 + Math.sin(this.elapsedTime * 2.6) * 0.08;
    for (let i = 0; i < this.arena.lanternFlames.length; i++) {
      const s = 0.9 + Math.sin(this.elapsedTime * 8 + i * 1.7) * 0.14;
      this.arena.lanternFlames[i].scale.setScalar(s);
    }

    this.pools.updateRombieGlbAnimations(dt);
    this.stepGamepadInput(dt);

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

    // Decay HUD / camera feedback & power-up timers
    if (this.state.hitmarkerTimer > 0) this.state.hitmarkerTimer = Math.max(0, this.state.hitmarkerTimer - dt);
    if (this.state.damageFlash > 0) this.state.damageFlash = Math.max(0, this.state.damageFlash - dt * 2.8);
    if (this.state.cameraTrauma > 0) this.state.cameraTrauma = Math.max(0, this.state.cameraTrauma - dt * 2.4);
    if (this.state.waveBannerTimer > 0) this.state.waveBannerTimer = Math.max(0, this.state.waveBannerTimer - dt);
    if (this.state.overdriveTimer > 0) this.state.overdriveTimer = Math.max(0, this.state.overdriveTimer - dt);
    if (this.state.doublePointsTimer > 0) this.state.doublePointsTimer = Math.max(0, this.state.doublePointsTimer - dt);
    if (this.state.instaKillTimer > 0) this.state.instaKillTimer = Math.max(0, this.state.instaKillTimer - dt);
    if (this.state.quickReviveInvulnTimer > 0) {
      this.state.quickReviveInvulnTimer = Math.max(0, this.state.quickReviveInvulnTimer - dt);
      if (this.state.quickReviveInvulnTimer === 0) {
        this.state.damageFlash = 0;
      }
    }
    if (this.state.powerUpBannerTimer > 0) this.state.powerUpBannerTimer = Math.max(0, this.state.powerUpBannerTimer - dt);
    if (this.state.streakBadgeTimer > 0) this.state.streakBadgeTimer = Math.max(0, this.state.streakBadgeTimer - dt);
    if (this.powerUpDropCooldown > 0) this.powerUpDropCooldown = Math.max(0, this.powerUpDropCooldown - dt);
    if (this.headshotChainTimer > 0) {
      this.headshotChainTimer = Math.max(0, this.headshotChainTimer - dt);
      if (this.headshotChainTimer === 0) this.headshotChainCount = 0;
    }
    if (this.multiKillWindowTimer > 0) {
      this.multiKillWindowTimer = Math.max(0, this.multiKillWindowTimer - dt);
      if (this.multiKillWindowTimer === 0) this.multiKillCount = 0;
    }

    // Cursed Tide atmospheric emerald mist lerp (zero allocations)
    const fogTarget = this.state.isCursedTideWave ? 1 : 0;
    if (Math.abs(this.cursedFogBlend - fogTarget) > 0.002) {
      this.cursedFogBlend = THREE.MathUtils.damp(this.cursedFogBlend, fogTarget, 2.2, dt);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(_fogBaseColor).lerp(_fogCursedColor, this.cursedFogBlend);
        this.scene.fog.density = 0.015 + 0.009 * this.cursedFogBlend;
        if (this.scene.background instanceof THREE.Color) {
          this.scene.background.copy(this.scene.fog.color);
        }
      }
    }

    // Pack-a-Punch viewmodel emissive camo pulse (zero allocations)
    if (this.state.papWeapons[this.state.activeWeapon]) {
      this.syncWeaponPapVisuals(this.state.activeWeapon, this.elapsedTime);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        for (const w of ALL_WEAPONS) {
          this.viewmodels[w].muzzleFlash.visible = false;
          this.viewmodels[w].muzzleFlash.scale.setScalar(1);
        }
      } else {
        const taper = 0.4 + 0.6 * (this.muzzleFlashTimer / this.muzzleFlashDuration);
        this.viewmodels[this.state.activeWeapon].muzzleFlash.scale.setScalar(
          this.muzzleFlashBaseScale * taper
        );
      }
    }
    if (this.slideActionTimer > 0) {
      this.slideActionTimer = Math.max(0, this.slideActionTimer - dt);
    }
    if (this.shotgunPumpTimer > 0) {
      this.shotgunPumpTimer = Math.max(0, this.shotgunPumpTimer - dt);
    }
    if (this.chaingunSpinVel > 0.01) {
      this.chaingunSpinAngle += this.chaingunSpinVel * dt;
      this.chaingunSpinVel = THREE.MathUtils.damp(this.chaingunSpinVel, 0, 4.5, dt);
    }

    // 2. Player Movement, Sprint & Jump (Desktop WASD + Virtual Joystick combined)
    const keyForward = (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
                       (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const keyRight = (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
                     (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);
    const moveForward = Math.max(-1, Math.min(1, keyForward + this.touchMoveY + this.gamepadMoveY));
    const moveRight = Math.max(-1, Math.min(1, keyRight + this.touchMoveX + this.gamepadMoveX));
    const isMoving = Math.abs(moveForward) > 0.01 || Math.abs(moveRight) > 0.01;

    if (this.boltCycleTimer > 0) {
      this.boltCycleTimer = Math.max(0, this.boltCycleTimer - dt);
    }
    if (this.autoUnscopeTimer > 0) {
      this.autoUnscopeTimer = Math.max(0, this.autoUnscopeTimer - dt);
    }

    const activeSpec = this.getActiveSpec();
    if (this.touchSprint && isMoving && !activeSpec.hasScopeOverlay) {
      this.adsHeld = false;
    }

    const effectiveAdsHeld =
      this.lastInputSource === 'gamepad'
        ? this.gamepadAdsHeld
        : this.adsHeld || this.gamepadAdsHeld;
    this.state.isAds =
      effectiveAdsHeld &&
      !this.state.isReloading &&
      this.autoUnscopeTimer <= 0 &&
      this.meleeAnimTimer <= 0;
    if (this.dryFireCooldown > 0) {
      this.dryFireCooldown = Math.max(0, this.dryFireCooldown - dt);
    }
    if (this.weaponSwapTimer > 0) {
      this.weaponSwapTimer = Math.max(0, this.weaponSwapTimer - dt);
      const elapsedSwap = this.weaponSwapDuration - this.weaponSwapTimer;
      if (this.pendingSwapWeapon && elapsedSwap >= this.weaponSwapOutDuration) {
        this.switchToWeaponVisual(this.pendingSwapWeapon);
        this.pendingSwapWeapon = null;
      }
      if (this.weaponSwapTimer <= 0) {
        if (this.pendingSwapWeapon) {
          this.switchToWeaponVisual(this.pendingSwapWeapon);
          this.pendingSwapWeapon = null;
        }
        // Smart auto-reload on swapping to an empty magazine with reserve available
        const swappedAmmo = this.state.weaponAmmo[this.state.activeWeapon];
        if (shouldAutoReloadWeapon(swappedAmmo.mag, swappedAmmo.reserve, this.state.isReloading)) {
          if (startWeaponReload(this.state)) {
            this.audio.playReloadClick();
            this.pushHudSnapshot();
          }
        }
      }
    }

    const triggerEngaged = activeSpec.semiAuto
      ? this.mouseFireJustPressed || this.touchFireJustPressed || this.gamepadFireJustPressed
      : this.mouseFireHeld ||
        this.touchFireHeld ||
        this.gamepadFireHeld ||
        this.mouseFireJustPressed ||
        this.touchFireJustPressed ||
        this.gamepadFireJustPressed;

    const staminaOk = this.currentIsSprinting ? this.state.stamina > 0.5 : this.state.stamina > 6;
    const isScopedSniper = this.state.isAds && activeSpec.hasScopeOverlay === true;
    const gamepadSprintIntent =
      this.gamepadSprintLatched ||
      (this.gamepadSprintHeld && this.gamepadMoveY > 0.1 && !isScopedSniper);
    const wantsSprint =
      (this.heldKeys.has('ShiftLeft') ||
        this.heldKeys.has('ShiftRight') ||
        this.touchSprint ||
        gamepadSprintIntent) &&
      isMoving &&
      !this.state.isAds &&
      !triggerEngaged &&
      staminaOk;

    if (wantsSprint) {
      this.isCrouching = false;
      // Sprinting cancels reload (preserving ammo if already seated past reloadCancelRatio)
      if (this.state.isReloading && tryCancelWeaponReload(this.state)) {
        this.pushHudSnapshot();
      }
      this.sprintToFireTimer = activeSpec.sprintToFireS;
      this.state.stamina = Math.max(0, this.state.stamina - CONFIG.STAMINA_DRAIN_PER_SEC * simDt);
      this.state.staminaRegenTimer = CONFIG.STAMINA_REGEN_DELAY;
    } else {
      if (this.state.stamina <= 0.5 || triggerEngaged || this.state.isAds) {
        this.gamepadSprintLatched = false;
      }
      if (this.sprintToFireTimer > 0) {
        this.sprintToFireTimer = Math.max(0, this.sprintToFireTimer - dt);
      }
      if (this.state.staminaRegenTimer > 0) {
        this.state.staminaRegenTimer = Math.max(0, this.state.staminaRegenTimer - simDt);
      } else {
        this.state.stamina = Math.min(
          CONFIG.STAMINA_MAX,
          this.state.stamina + CONFIG.STAMINA_REGEN_PER_SEC * simDt
        );
      }
    }

    const perkMods = getPerkModifiers(this.state);
    const baseMoveSpeed = this.state.isAds
      ? CONFIG.PLAYER_SPEED_ADS
      : wantsSprint
      ? CONFIG.PLAYER_SPEED_SPRINT * perkMods.moveSpeedMultiplier
      : CONFIG.PLAYER_SPEED_WALK * perkMods.moveSpeedMultiplier;
    const overdriveSpeedMult = this.state.overdriveTimer > 0 ? 1.18 : 1.0;
    const moveSpeed = (this.isCrouching ? baseMoveSpeed * 0.62 : baseMoveSpeed) * overdriveSpeedMult;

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
    this.armory.resolveCircleCollision(
      _pushScratch.x,
      _pushScratch.z,
      CONFIG.PLAYER_RADIUS,
      false,
      _pushScratch
    );
    this.riotDuo.resolvePlayerCollision(
      _pushScratch.x,
      _pushScratch.z,
      CONFIG.PLAYER_RADIUS,
      _pushScratch
    );
    this.playerX = _pushScratch.x;
    this.playerZ = _pushScratch.z;

    // Jump with coyote time & input buffer + subtle landing dip spring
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
        const impactSpeed = Math.abs(this.playerVy);
        this.playerY = CONFIG.PLAYER_EYE_HEIGHT;
        this.playerVy = 0;
        this.playerGrounded = true;
        this.landDipVel -= Math.min(1.65, Math.max(0.45, impactSpeed * 0.16));
      }
    }

    this.landDipVel += (-this.landDipOffset * 190 - this.landDipVel * 24) * dt;
    this.landDipOffset = THREE.MathUtils.clamp(this.landDipOffset + this.landDipVel * dt, -0.14, 0.04);
    if (Math.abs(this.landDipOffset) < 0.0002 && Math.abs(this.landDipVel) < 0.001) {
      this.landDipOffset = 0;
      this.landDipVel = 0;
    }

    // Passive classic CoD Zombies health regen (delay + smooth recovery to current maxHp)
    stepPlayerHealthRegen(this.state, simDt);

    // 3. Weapon Cooldown, Bloom Decay, Quick-Melee Timer, CoD Reload & Firing
    this.currentMoveSpeedRatio = isMoving ? Math.min(1, moveLen) : 0;
    this.currentIsSprinting = wantsSprint;
    if (this.shotBloomDeg > 0) {
      this.shotBloomDeg = Math.max(0, this.shotBloomDeg - activeSpec.bloomDecayDegPerSec * dt);
    }
    if (this.state.fireCooldown > 0) {
      this.state.fireCooldown = Math.max(0, this.state.fireCooldown - dt);
    }
    if (this.meleeCooldown > 0) {
      this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    }
    if (this.meleeAnimTimer > 0) {
      this.meleeAnimTimer = Math.max(0, this.meleeAnimTimer - dt);
    }
    if (this.state.isReloading) {
      const reloadDt = dt * (this.state.overdriveTimer > 0 ? 1.55 : 1.0);
      const reloadStep = stepWeaponReload(this.state, reloadDt);
      if (reloadStep === 'seated') {
        this.audio.playMagSeat();
        this.pushHudSnapshot();
      } else if (reloadStep === 'finished') {
        this.pushHudSnapshot();
      }
    }

    if (this.burstCooldown > 0) {
      this.burstCooldown = Math.max(0, this.burstCooldown - dt);
    }
    if (this.burstRemaining > 0 && this.burstCooldown <= 0 && this.meleeAnimTimer <= 0.04) {
      this.burstRemaining -= 1;
      this.tryFireWeapon(true);
    }

    const wantsFire = triggerEngaged;
    this.mouseFireJustPressed = false;
    this.touchFireJustPressed = false;
    this.gamepadFireJustPressed = false;
    if (wantsFire && this.meleeAnimTimer <= 0.04 && this.burstRemaining === 0) {
      this.tryFireWeapon(false);
    }

    // 4. Camera ADS Zoom, Hold-Breath Steady Aim, Spring-Damped Recoil Recovery, Crosshair & Scope Overlay
    this.sustainedFireHeat = Math.max(0, this.sustainedFireHeat - dt * 2.1);
    const prevScopeAlpha = this.crosshairAds.getScopeAlpha();
    const isScopedNow = activeSpec.hasScopeOverlay === true && prevScopeAlpha > 0.35;
    const wantsHoldBreath =
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      this.touchSteadyHeld ||
      (this.state.isAds && activeSpec.hasScopeOverlay === true && this.gamepadSprintHeld) ||
      this.autoSteadyScope;
    const breathRes = stepHoldBreath(this.holdBreath, dt, isScopedNow, wantsHoldBreath);
    if (breathRes.startedHold) {
      this.audio.playHoldBreath(true);
    } else if (breathRes.exhausted) {
      this.audio.playHoldBreath(false);
    }

    const liveSpreadDeg = calculateWeaponSpreadDeg(
      activeSpec,
      this.crosshairAds.getAdsAlpha(),
      this.shotBloomDeg,
      this.currentMoveSpeedRatio,
      wantsSprint,
      !this.playerGrounded
    );
    this.crosshairAds.setAdsHeld(this.state.isAds);
    this.crosshairAds.update(
      dt,
      this.camera,
      this.weaponPivot,
      this.currentMoveSpeedRatio,
      wantsSprint,
      liveSpreadDeg,
      breathRes.steadyFactor
    );

    // Hide 3D viewmodel when fully scoped; restore immediately on un-scope, reload, or melee
    const scopeAlpha = this.crosshairAds.getScopeAlpha();
    this.weaponPivot.visible =
      scopeAlpha < 0.85 || this.state.isReloading || this.meleeAnimTimer > 0;
    this.syncScopeOverlayDom(scopeAlpha);

    // Critically damped spring recovery for camera recoil pitch, yaw drift & heavy-shot roll
    const rec = activeSpec.recoilRecoveryRate;
    const camStiff = rec * rec * 1.15;
    const camDamp = rec * 1.85;

    this.camRecoilPitchVel += (-this.camRecoilPitch * camStiff - this.camRecoilPitchVel * camDamp) * dt;
    this.camRecoilPitch = THREE.MathUtils.clamp(
      this.camRecoilPitch + this.camRecoilPitchVel * dt,
      -0.06,
      0.24
    );
    if (Math.abs(this.camRecoilPitch) < 0.0001 && Math.abs(this.camRecoilPitchVel) < 0.0005) {
      this.camRecoilPitch = 0;
      this.camRecoilPitchVel = 0;
    }

    this.camRecoilYawVel += (-this.camRecoilYaw * (camStiff * 1.1) - this.camRecoilYawVel * camDamp) * dt;
    this.camRecoilYaw = THREE.MathUtils.clamp(
      this.camRecoilYaw + this.camRecoilYawVel * dt,
      -0.12,
      0.12
    );
    if (Math.abs(this.camRecoilYaw) < 0.0001 && Math.abs(this.camRecoilYawVel) < 0.0005) {
      this.camRecoilYaw = 0;
      this.camRecoilYawVel = 0;
    }

    this.camRecoilRollVel += (-this.camRecoilRoll * (camStiff * 1.25) - this.camRecoilRollVel * (camDamp * 1.05)) * dt;
    this.camRecoilRoll = THREE.MathUtils.clamp(
      this.camRecoilRoll + this.camRecoilRollVel * dt,
      -0.08,
      0.08
    );
    if (Math.abs(this.camRecoilRoll) < 0.0001 && Math.abs(this.camRecoilRollVel) < 0.0005) {
      this.camRecoilRoll = 0;
      this.camRecoilRollVel = 0;
    }

    const shake = this.state.cameraTrauma * this.state.cameraTrauma;
    const shakePitch = shake * (Math.random() - 0.5) * 0.042;
    const shakeYaw = shake * (Math.random() - 0.5) * 0.042;

    // Gentle sniper scope breathing sway applied to camera aim (damped 85% while holding breath)
    const scopeSway = this.crosshairAds.getSwayOffset();
    const scopePitchSway = scopeAlpha > 0.05 ? scopeSway.y * scopeAlpha * 2.1 : 0;
    const scopeYawSway = scopeAlpha > 0.05 ? scopeSway.x * scopeAlpha * 2.1 : 0;

    if (isMoving && this.playerGrounded) {
      this.walkBobPhase += moveSpeed * dt * 1.45;
    }
    const adsAlpha = this.crosshairAds.getAdsAlpha();
    const headBob =
      isMoving && this.playerGrounded ? Math.sin(this.walkBobPhase * 2) * 0.032 * (1 - adsAlpha * 0.65) : 0;

    this.crouchAlpha = THREE.MathUtils.damp(
      this.crouchAlpha,
      this.isCrouching && this.playerGrounded ? 1 : 0,
      12,
      dt
    );
    const crouchEyeOffset = this.crouchAlpha * 0.48;
    this.camera.position.set(
      this.playerX,
      this.playerY - crouchEyeOffset + headBob + this.landDipOffset,
      this.playerZ
    );
    this.camera.rotation.set(
      THREE.MathUtils.clamp(
        this.pitch + this.camRecoilPitch + shakePitch + scopePitchSway,
        -Math.PI * 0.48,
        Math.PI * 0.48
      ),
      this.yaw + this.camRecoilYaw + shakeYaw + scopeYawSway,
      this.camRecoilRoll,
      'YXZ'
    );

    // Subtle figure-8 walk bob, sprint tilt/lower, bolt cycle, cutlass melee slash & reload/draw dip over ADS pose
    this.recoilOffset = THREE.MathUtils.damp(this.recoilOffset, 0, 14, dt);
    this.sprintCantAlpha = THREE.MathUtils.damp(this.sprintCantAlpha, wantsSprint ? 1 : 0, 11, dt);
    if (isMoving && !this.state.isReloading) {
      const swayScale = (1 - adsAlpha * 0.78) * (this.playerGrounded ? 1 : 0.35) * VIEWMODEL_SCALE;
      this.weaponPivot.position.x += Math.cos(this.walkBobPhase) * 0.009 * swayScale;
      this.weaponPivot.position.y += Math.sin(this.walkBobPhase * 2) * 0.0085 * swayScale;
    }
    this.weaponPivot.position.y += this.landDipOffset * 0.35 * VIEWMODEL_SCALE;
    if (this.sprintCantAlpha > 0.005) {
      this.weaponPivot.position.x -= this.sprintCantAlpha * 0.068 * VIEWMODEL_SCALE;
      this.weaponPivot.position.y -=
        this.sprintCantAlpha *
        (0.044 + Math.sin(this.walkBobPhase) * 0.016) *
        VIEWMODEL_SCALE;
      this.weaponPivot.rotation.x -= this.sprintCantAlpha * 0.16;
      this.weaponPivot.rotation.y += this.sprintCantAlpha * 0.48;
      this.weaponPivot.rotation.z += this.sprintCantAlpha * 0.28;
    }
    if (this.meleeAnimTimer > 0) {
      const p = 1 - this.meleeAnimTimer / 0.24;
      const slashArc = Math.sin(p * Math.PI);
      this.weaponPivot.position.x -= slashArc * 0.22 * VIEWMODEL_SCALE;
      this.weaponPivot.position.y -= slashArc * 0.06 * VIEWMODEL_SCALE;
      this.weaponPivot.position.z -= slashArc * 0.14 * VIEWMODEL_SCALE;
      this.weaponPivot.rotation.x -= slashArc * 0.55;
      this.weaponPivot.rotation.y += slashArc * 0.95;
      this.weaponPivot.rotation.z += slashArc * 0.75;
    } else if (this.weaponSwapTimer > 0 && this.weaponSwapDuration > 0) {
      const sp = 1 - this.weaponSwapTimer / this.weaponSwapDuration;
      const swapDip = Math.sin(sp * Math.PI);
      this.weaponPivot.position.y -= swapDip * 0.24 * VIEWMODEL_SCALE;
      this.weaponPivot.rotation.x -= swapDip * 0.65;
    } else if (this.state.isReloading) {
      const totalDur = Math.max(0.05, this.state.reloadDuration || activeSpec.reloadTimeS);
      const elapsedRatio = Math.max(0, Math.min(1, 1 - this.state.reloadTimer / totalDur));
      const dipCurve =
        elapsedRatio < 0.22
          ? Math.sin((elapsedRatio / 0.22) * Math.PI * 0.5)
          : elapsedRatio > 0.78
          ? Math.cos(((elapsedRatio - 0.78) / 0.22) * Math.PI * 0.5)
          : 1.0;
      const seatRatio = activeSpec.reloadCancelRatio;
      const seatDist = Math.abs(elapsedRatio - seatRatio);
      const seatPunch = seatDist < 0.12 ? Math.cos((seatDist / 0.12) * Math.PI * 0.5) * 0.032 : 0;
      this.weaponPivot.position.y -= (0.125 * dipCurve - seatPunch) * VIEWMODEL_SCALE;
      this.weaponPivot.rotation.x -= 0.44 * dipCurve - seatPunch * 2.2;
      this.weaponPivot.rotation.z += 0.16 * dipCurve;
    } else if (this.boltCycleTimer > 0 && this.boltCycleDuration > 0) {
      const bp = 1 - this.boltCycleTimer / this.boltCycleDuration;
      const boltArc = Math.sin(bp * Math.PI);
      this.weaponPivot.position.z += boltArc * 0.035 * VIEWMODEL_SCALE;
      this.weaponPivot.position.y -= boltArc * 0.025 * VIEWMODEL_SCALE;
      this.weaponPivot.rotation.z -= boltArc * 0.26;
      this.weaponPivot.rotation.x += boltArc * 0.09;
    } else if (this.recoilOffset > 0.001) {
      this.weaponPivot.position.y -= this.recoilOffset * 0.65 * VIEWMODEL_SCALE;
      this.weaponPivot.rotation.x -= this.recoilOffset * 1.4;
    }

    // Sub-mesh mechanical viewmodel animation (zero-GC slide kick, sniper bolt lift/pull, shotgun pump, reload mag drop, chaingun barrel spin)
    const liveRig = this.viewmodels[this.state.activeWeapon];
    if (liveRig.slideOrBolt && liveRig.slideBaseZ !== undefined) {
      if (this.state.activeWeapon === 'sniper' && this.boltCycleTimer > 0 && this.boltCycleDuration > 0) {
        const bp = 1 - this.boltCycleTimer / this.boltCycleDuration;
        const lift = Math.sin(bp * Math.PI);
        const pull = bp > 0.15 && bp < 0.85 ? Math.sin(((bp - 0.15) / 0.7) * Math.PI) : 0;
        liveRig.slideOrBolt.rotation.z = -lift * 0.65;
        liveRig.slideOrBolt.position.z = liveRig.slideBaseZ + pull * 0.075;
      } else {
        const slideKick = this.slideActionTimer > 0 ? this.slideActionTimer / 0.095 : 0;
        liveRig.slideOrBolt.rotation.z = 0;
        liveRig.slideOrBolt.position.z = liveRig.slideBaseZ + slideKick * 0.045;
      }
    }
    if (liveRig.pumpOrHandle && liveRig.pumpBaseZ !== undefined) {
      if (this.shotgunPumpTimer > 0) {
        const pp = 1 - this.shotgunPumpTimer / 0.48;
        const pumpPull = pp > 0.25 ? Math.sin(((pp - 0.25) / 0.75) * Math.PI) : 0;
        liveRig.pumpOrHandle.position.z = liveRig.pumpBaseZ + pumpPull * 0.075;
      } else {
        liveRig.pumpOrHandle.position.z = liveRig.pumpBaseZ;
      }
    }
    if (liveRig.magMesh && liveRig.magBaseY !== undefined) {
      if (this.state.isReloading && this.state.reloadDuration > 0) {
        const rp = Math.max(0, Math.min(1, 1 - this.state.reloadTimer / this.state.reloadDuration));
        const seatRatio = activeSpec.reloadCancelRatio;
        const dropNorm =
          rp < seatRatio
            ? Math.sin((rp / seatRatio) * Math.PI * 0.5)
            : Math.max(0, 1 - (rp - seatRatio) / Math.max(0.1, 1 - seatRatio));
        liveRig.magMesh.position.y = liveRig.magBaseY - dropNorm * 0.14;
      } else {
        liveRig.magMesh.position.y = liveRig.magBaseY;
      }
    }
    if (liveRig.rotaryGroup) {
      liveRig.rotaryGroup.rotation.z = this.chaingunSpinAngle;
    }

    // 5. Sandbag Barricades, Mystery Box, Grenades/Claymores/Lava, High Tide Spawner & AI
    this.updateMysteryBoxVisuals(simDt);

    this.pools.updateGrenades(
      simDt,
      this.armory.doors,
      this.state.pierUnlocked,
      (gx, gy, gz) => {
        this.audio.playExplosion();
        this.applyExplosionDamage(
          gx,
          gy,
          gz,
          CONFIG.GRENADE_BLAST_RADIUS,
          CONFIG.GRENADE_BLAST_DAMAGE,
          0xff8822,
          7.5
        );
      },
      this.armory.windows
    );

    this.pools.updateClaymores(simDt, (cx, cz, dirX, dirZ) => {
      this.audio.playClaymoreClick();
      this.audio.playExplosion();
      this.applyDirectionalExplosion(
        cx,
        cz,
        dirX,
        dirZ,
        CONFIG.CLAYMORE_BLAST_RANGE,
        CONFIG.CLAYMORE_BLAST_DAMAGE
      );
    });

    this.pools.updateLavaProjectiles(
      simDt,
      this.armory.doors,
      this.state.pierUnlocked,
      (lx, ly, lz) => {
        this.audio.playExplosion();
        this.applyExplosionDamage(
          lx,
          ly,
          lz,
          CONFIG.LAVA_BLAST_RADIUS,
          CONFIG.LAVA_DIRECT_DAMAGE,
          CONFIG.COLORS.LAVA_ORANGE,
          5.2
        );
        this.pools.spawnLavaPool(lx, lz);
      },
      this.armory.windows
    );

    this.pools.updateLavaPools(simDt, (px, pz, rad, dmg) => {
      const rSqMax = rad * rad;
      const rombies = this.pools.rombies;
      for (let i = 0; i < rombies.length; i++) {
        const r = rombies[i];
        if (!r.active || r.isDying) continue;
        const dx = r.x - px;
        const dz = r.z - pz;
        if (dx * dx + dz * dz <= rSqMax) {
          this.applyRombieHit(r.index, r.x, 0.35, r.z, false, dmg, { awardHitPoints: false });
        }
      }
    });

    this.pools.updateBallisticProjectiles(
      simDt,
      this.armory.doors,
      this.barricades.pool,
      this.state.pierUnlocked,
      this.ballisticCallbacks,
      this.armory.windows
    );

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

    this.armory.update(
      simDt,
      this.camera,
      this.playerX,
      this.playerZ,
      this.pools.rombies,
      this.riotDuo.npcs,
      () => {
        this.audio.playDoorAutoLatch();
        this.pushHudSnapshot();
      }
    );

    let activeLivingCount = this.pools.getActiveLivingCount();

    const repairRes = stepPlayerWindowRepair(
      this.playerWindowRepair,
      simDt,
      this.playerX,
      this.playerZ,
      this.heldKeys.has('KeyE') || this.touchInteractHeld || this.gamepadInteractHeld,
      this.currentIsSprinting,
      this.barricades.isPlacing(),
      this.armory.windows
    );
    if (repairRes.repaired) {
      this.armory.syncWindowVisual(repairRes.windowIndex);
      this.audio.playPlankRepair();
      const win = this.armory.windows[repairRes.windowIndex];
      if (win) {
        this.pools.spawnSparks(win.x, 1.45, win.z, 8, CONFIG.COLORS.GOLD_DOUBLOON);
      }
      if (repairRes.awardedPoints > 0) {
        awardDoubloons(this.state, repairRes.awardedPoints);
        this.combatHud.spawnPointsPopup(repairRes.awardedPoints, 'hit');
      }
      this.pushHudSnapshot(activeLivingCount);
    }

    activeLivingCount = this.updateWavesAndSpawns(simDt, activeLivingCount);

    this.mercenary.update(
      simDt,
      this.playerX,
      this.playerZ,
      this.state.pierUnlocked,
      this.armory.doors,
      this.pools.rombies,
      (shot) => {
        this.audio.playGunshot(shot.mode === 'sniper' ? 'sniper' : 'rifle');
        this.pools.spawnTracer(
          shot.muzzleX,
          shot.muzzleY,
          shot.muzzleZ,
          shot.targetX,
          shot.targetY,
          shot.targetZ,
          shot.tracerColor
        );
        const hitRes = this.applyRombieHit(
          shot.targetIndex,
          shot.targetX,
          shot.targetY,
          shot.targetZ,
          shot.isHeadshot,
          shot.damage,
          { fromMercenary: true }
        );
        if (hitRes.killed) {
          activeLivingCount = Math.max(0, activeLivingCount - 1);
        }
      },
      this.armory.windows,
      (winIndex) => {
        this.armory.syncWindowVisual(winIndex);
        this.audio.playPlankRepair();
        const win = this.armory.windows[winIndex];
        if (win) {
          this.pools.spawnSparks(win.x, 1.45, win.z, 6, 0xd4a442);
        }
        if (MERC_REPAIR_AWARDS_POINTS) {
          awardDoubloons(this.state, CONFIG.WINDOW_REPAIR_POINTS);
        }
        this.pushHudSnapshot(activeLivingCount);
      }
    );

    this.riotDuo.update(
      simDt,
      this.camera,
      this.playerX,
      this.playerZ,
      this.yaw,
      this.state.pierUnlocked,
      this.armory,
      this.barricades,
      this.pools.rombies,
      (_npcIndex, dx, dz) => {
        const blastKills = this.applyRiotBombBlast(dx, dz);
        if (blastKills > 0) {
          activeLivingCount = Math.max(0, activeLivingCount - blastKills);
        }
        this.pushHudSnapshot(activeLivingCount);
      },
      (bashRes) => {
        const target = this.pools.rombies[bashRes.zombieIndex];
        if (!target || !target.active || target.isDying) return;
        this.audio.playRiotShieldBash();
        this.pools.spawnSparks(bashRes.impactX, bashRes.impactY, bashRes.impactZ, 7, 0x7cdbff);
        target.stunTimer = Math.max(target.stunTimer, bashRes.stunS);
        target.attackState = 'chase';
        target.isWindingUp = false;
        target.attackStateTimer = 0;
        target.targetVx = 0;
        target.targetVz = 0;
        const bashHit = this.applyRombieHit(
          bashRes.zombieIndex,
          target.x,
          1.15,
          target.z,
          false,
          bashRes.damage,
          {
            awardHitPoints: false,
            knockbackX: bashRes.knockbackX,
            knockbackZ: bashRes.knockbackZ,
          }
        );
        if (bashHit.killed) {
          activeLivingCount = Math.max(0, activeLivingCount - 1);
          this.pushHudSnapshot(activeLivingCount);
        }
      },
      this.state.wave
    );

    this.ai.update(
      simDt,
      this.pools,
      this.playerX,
      this.playerZ,
      this.state.pierUnlocked,
      this.elapsedTime,
      this.barricades,
      this.armory,
      {
        onPlayerHit: (dmg, attackerX, attackerZ) => {
          const hadQuickRevive = this.state.ownedPerks.quick_revive;
          const dead = applyDamageToPlayer(this.state, dmg);
          const triggeredSecondWind = hadQuickRevive && !this.state.ownedPerks.quick_revive;
          this.combatHud.triggerDamageIndicator(attackerX, attackerZ);
          if (triggeredSecondWind) {
            this.audio.playPowerUpChime('max_ammo');
            this.pools.spawnSparks(this.playerX, 1.1, this.playerZ, 22, 0x38bdf8);
            const rombies = this.pools.rombies;
            for (let i = 0; i < rombies.length; i++) {
              const r = rombies[i];
              if (!r.active || r.isDying) continue;
              const dx = r.x - this.playerX;
              const dz = r.z - this.playerZ;
              const dSq = dx * dx + dz * dz;
              if (dSq > 30.25) continue;
              const dist = Math.sqrt(dSq) || 1;
              this.ai.triggerHitReaction(r, false, (dx / dist) * 9.5, (dz / dist) * 9.5);
              r.stunTimer = Math.max(r.stunTimer, 1.1);
            }
          } else {
            this.audio.playPlayerHurt();
          }
          this.gamepad.rumble(130, 0.45, 0.7);
          if (dead) {
            this.riotDuo.reset();
            this.saveBestWave(this.state.bestWave);
            this.exitPointerLockSafe();
            this.syncBodyState();
          }
          this.pushHudSnapshot(activeLivingCount);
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
            this.pushHudSnapshot(activeLivingCount);
          }
        },
        onDoorHit: (broken, dx, dz) => {
          this.audio.playBodyHit();
          this.pools.spawnSparks(
            dx,
            1.2,
            dz,
            broken ? 18 : 5,
            broken ? 0xff7b42 : 0xc89e64
          );
          if (broken) {
            this.pushHudSnapshot(activeLivingCount);
          }
        },
        onWindowBoardRipped: (_winIndex, wx, wy, wz) => {
          this.audio.playPlankSnap();
          this.pools.spawnSparks(wx, wy, wz, 10, 0xa86f38);
          this.pushHudSnapshot(activeLivingCount);
        },
        onRiotShieldHit: (npcIndex) => {
          const hit = this.riotDuo.applyShieldHit(npcIndex);
          if (!hit.applied) return;
          this.audio.playRiotShieldHit();
          this.pools.spawnSparks(hit.hitX, hit.hitY, hit.hitZ, 6, 0x7cdbff);
          if (hit.armed) {
            this.audio.playRiotArmBeep();
          }
        },
        onAiTick: (aiDt) => {
          this.turretAssistAwardedThisTick = false;
          stepBarricadeTurrets(
            aiDt,
            this.state.wave,
            this.barricades.pool,
            this.pools.rombies,
            this.state.pierUnlocked,
            this.armory.doors,
            (shot) => {
              this.audio.playTurretShot();
              this.pools.spawnTracer(
                shot.muzzleX,
                shot.muzzleY,
                shot.muzzleZ,
                shot.targetX,
                shot.targetY,
                shot.targetZ,
                shot.tracerColor
              );
              this.pools.spawnSparks(shot.muzzleX, shot.muzzleY, shot.muzzleZ, 3, 0xffd072);
              const hitRes = this.applyRombieHit(
                shot.targetIndex,
                shot.targetX,
                shot.targetY,
                shot.targetZ,
                false,
                shot.damage,
                {
                  hitZone: 'body',
                  awardHitPoints: TURRET_AWARDS_POINTS,
                  knockbackX: shot.dirX * 1.4,
                  knockbackZ: shot.dirZ * 1.4,
                  fromTurret: true,
                }
              );
              if (hitRes.killed) {
                activeLivingCount = Math.max(0, activeLivingCount - 1);
              }
            },
            this.armory.windows
          );
        },
      },
      this.riotDuo.npcs,
      this.state.isCursedTideWave
    );

    // 6. Imperative Zero-Churn Combat HUD (Floating Points, Directional Damage Arcs, Vignette & Last-Rombie Compass)
    this.pools.updatePowerUps(simDt, this.elapsedTime, this.playerX, this.playerZ, (kind, px, pz) => {
      this.handlePowerUpPickup(kind, px, pz);
    });
    if (this.state.waveSpawned >= this.state.waveTotalToSpawn && activeLivingCount === 1) {
      let lastR: { x: number; z: number } | null = null;
      for (let i = 0; i < this.pools.rombies.length; i++) {
        const r = this.pools.rombies[i];
        if (r.active && !r.isDying) {
          lastR = r;
          break;
        }
      }
      if (lastR) {
        this.combatHud.updateLastRombieCompass(
          true,
          this.playerX,
          this.playerZ,
          this.yaw,
          lastR.x,
          lastR.z
        );
      } else {
        this.combatHud.updateLastRombieCompass(false, 0, 0, 0, 0, 0);
      }
    } else {
      this.combatHud.updateLastRombieCompass(false, 0, 0, 0, 0, 0);
    }

    this.combatHud.update(
      dt,
      this.playerX,
      this.playerZ,
      this.yaw,
      this.state.hp,
      this.state.maxHp,
      this.state.damageFlash,
      this.elapsedTime
    );

    // 7. Optional [H] Hitbox Debug Wireframes + Pooled Tracers & Sparks
    this.hitboxDebug.sync(this.pools.hitboxTargets, this.pools.hitboxTargets.length);
    this.pools.updateEffects(dt);

    // 8. Throttled HUD React sync (<= 12 Hz)
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.085) {
      this.hudSyncTimer = 0;
      this.pushHudSnapshot(activeLivingCount);
    }
  }

  private handlePowerUpPickup(kind: PowerUpKind, px: number, pz: number): void {
    this.audio.playPowerUpChime(kind);
    this.gamepad.rumble(90, 0.4, 0.5);
    let sparkHex: number = CONFIG.COLORS.GOLD_DOUBLOON;
    if (kind === 'max_ammo') {
      for (let i = 0; i < this.state.ownedWeapons.length; i++) {
        const id = this.state.ownedWeapons[i];
        const spec = this.getActiveSpec(id);
        this.state.weaponAmmo[id].mag = spec.magSize;
        this.state.weaponAmmo[id].reserve = spec.maxReserve;
      }
      this.state.isReloading = false;
      this.state.reloadTimer = 0;
      this.state.grenades = Math.min(CONFIG.GRENADE_MAX_COUNT, this.state.grenades + 2);
      this.state.powerUpBannerText = 'MAX AMMO!';
      sparkHex = CONFIG.COLORS.GOLD_DOUBLOON;
    } else if (kind === 'double_points') {
      this.state.doublePointsTimer = 25.0;
      this.state.powerUpBannerText = 'DOUBLE DOUBLOONS!';
      sparkHex = CONFIG.COLORS.CURSED_EMERALD;
    } else if (kind === 'insta_kill') {
      this.state.instaKillTimer = 20.0;
      this.state.powerUpBannerText = 'INSTA-KILL!';
      sparkHex = 0xff4d4d;
    } else {
      for (let i = 0; i < this.armory.windows.length; i++) {
        const w = this.armory.windows[i];
        this.armory.repairWindowBoard(i, w.maxBoards);
      }
      this.audio.playPlankRepair();
      const bonus = awardDoubloons(this.state, 200);
      this.combatHud.spawnPointsPopup(bonus, 'body_kill');
      this.state.powerUpBannerText = 'CARPENTER — WINDOWS REPAIRED!';
      sparkHex = 0x7cf8ff;
    }
    this.state.powerUpBannerTimer = 2.6;
    this.pools.spawnSparks(px, 1.0, pz, 14, sparkHex);
    this.pushHudSnapshot();
  }

  private updateMysteryBoxVisuals(simDt: number): void {
    const stateChanged = stepMysteryBox(this.state, simDt);
    const mb = this.arena.mysteryBox;
    const phase = this.state.mysteryBox.state;

    const targetLidZ = phase === 'idle' ? 0 : Math.PI * 0.44;
    mb.lidPivot.rotation.z = THREE.MathUtils.damp(mb.lidPivot.rotation.z, targetLidZ, 9, simDt);

    if (phase === 'idle') {
      mb.previewAnchor.visible = false;
      mb.trimMat.color.setHex(CONFIG.COLORS.CURSED_EMERALD);
      if (stateChanged) this.pushHudSnapshot();
      return;
    }

    mb.previewAnchor.visible = true;
    mb.previewAnchor.rotation.y += simDt * 3.0;
    let shownWeapon: WeaponId = this.state.mysteryBox.rolledWeaponId;

    if (phase === 'spinning') {
      this.mysteryBoxSpinVisTimer += simDt;
      if (this.mysteryBoxSpinVisTimer >= 0.11) {
        this.mysteryBoxSpinVisTimer -= 0.11;
        this.mysteryBoxVisIndex = (this.mysteryBoxVisIndex + 1) % MYSTERY_BOX_POOL.length;
      }
      shownWeapon = MYSTERY_BOX_POOL[this.mysteryBoxVisIndex];
      mb.previewAnchor.position.y = 0.88 + Math.sin(this.elapsedTime * 10) * 0.06;
      mb.trimMat.color.setHex(CONFIG.COLORS.GOLD_DOUBLOON);
    } else {
      mb.previewAnchor.position.y = 1.12 + Math.sin(this.elapsedTime * 4) * 0.08;
      mb.trimMat.color.setHex(CONFIG.COLORS.CURSED_EMERALD);
    }

    for (const w of ALL_WEAPONS) {
      mb.previewMeshes[w].visible = w === shownWeapon;
    }
    if (stateChanged) {
      this.pushHudSnapshot();
    }
  }

  private updateWavesAndSpawns(simDt: number, activeLivingCount: number): number {
    const waveCfg = calculateWaveConfig(this.state.wave);

    // Advance to next High Tide / Cursed Tide round once wave cleared
    if (this.state.waveKills >= this.state.waveTotalToSpawn && activeLivingCount === 0) {
      if (this.state.isCursedTideWave && this.cursedMaxAmmoDroppedForWave !== this.state.wave) {
        this.cursedMaxAmmoDroppedForWave = this.state.wave;
        const dropX = this.playerX - Math.sin(this.yaw) * 2.4;
        const dropZ = this.playerZ - Math.cos(this.yaw) * 2.4;
        resolveArenaMovement(dropX, dropZ, 0.5, this.state.pierUnlocked, undefined, _pushScratch);
        this.pools.spawnPowerUpDrop('max_ammo', _pushScratch.x, _pushScratch.z);
      }
      this.state.waveTransitionTimer += simDt;
      if (this.state.waveTransitionTimer >= 2.2) {
        this.state.wave += 1;
        this.playerWindowRepair.wavePaidBoards = 0;
        this.state.bestWave = Math.max(this.state.bestWave, this.state.wave);
        this.saveBestWave(this.state.bestWave);
        const nextCfg = calculateWaveConfig(this.state.wave);
        this.state.isCursedTideWave = nextCfg.isCursedTide;
        this.state.waveTotalToSpawn = nextCfg.totalRombies;
        this.state.waveSpawned = 0;
        this.state.waveKills = 0;
        this.state.waveTransitionTimer = 0;
        this.state.waveBannerTimer = 2.6;
        this.audio.playFoghornRoundStart();
        this.pushHudSnapshot(activeLivingCount);
      }
      return activeLivingCount;
    }

    if (this.state.waveSpawned >= this.state.waveTotalToSpawn) return activeLivingCount;

    this.spawnTimer -= simDt;
    if (this.spawnTimer <= 0 && activeLivingCount < CONFIG.MAX_ACTIVE_ROMBIES) {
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
        return activeLivingCount + 1;
      }
    }
    return activeLivingCount;
  }

  private pushHudSnapshot(cachedLivingCount?: number): void {
    const ctx = this.getContextualPrompt();
    const livingCount =
      cachedLivingCount !== undefined ? cachedLivingCount : this.pools.getActiveLivingCount();
    const gDx = CONFIG.PIER_GATE_POS.x - this.playerX;
    const gDz = CONFIG.PIER_GATE_POS.z - this.playerZ;
    const pierGateDistM = Math.hypot(gDx, gDz);
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const pierGateBearingDeg =
      (Math.atan2(gDx * rightX + gDz * rightZ, gDx * fwdX + gDz * fwdZ) * 180) / Math.PI;
    const snapshot = buildHudSnapshot(
      this.state,
      ctx.prompt,
      ctx.affordable,
      this.currentFps,
      this.renderer.info.render.calls,
      livingCount,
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
      BARRICADE_CONFIG.maxActiveBarricades,
      this.mercenary.state.mode,
      this.sniperAutoUnscope,
      this.autoSteadyScope,
      this.gamepad.isEnabled(),
      this.gamepad.isConnected(),
      this.gamepad.getControllerName(),
      this.gamepad.getDeadzone(),
      shouldShowTouchControls(
        this.controlMode,
        this.gamepad.isEnabled(),
        this.gamepad.isConnected(),
        this.lastInputSource
      ),
      this.currentIsSprinting,
      this.gamepadAdsMode,
      this.gamepadCrouchMode,
      this.gamepadAdsSensScale,
      pierGateDistM,
      pierGateBearingDeg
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
    document.documentElement.removeEventListener('mouseleave', this.boundMouseLeave);
    window.removeEventListener('wheel', this.boundWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    document.removeEventListener('pointerlockerror', this.boundPointerLockError);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    window.removeEventListener('touchstart', this.boundTouchStartFallback);
    window.removeEventListener('pointerdown', this.boundPointerDownFallback);

    this.gamepad.detach();
    this.exitPointerLockSafe();
    this.glbAssets?.dispose();
    this.glbAssets = null;
    this.armory.dispose();
    this.mercenary.dispose();
    this.riotDuo.dispose();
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
