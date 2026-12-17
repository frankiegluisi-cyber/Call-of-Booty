import {
  ARENA_OBSTACLES,
  CONFIG,
  RectObstacle,
  RombieArchetype,
  WEAPONS,
  WeaponId,
} from './config';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type ControlMode = 'desktop' | 'touch';

export interface VirtualJoystickResult {
  moveX: number; // -1 left .. +1 right
  moveY: number; // -1 back .. +1 forward (note: screen up is negative dy)
  clampedX: number;
  clampedY: number;
  sprint: boolean;
}

export interface WeaponRuntimeState {
  mag: number;
  reserve: number; // -1 = infinite
}

export interface WaveConfig {
  wave: number;
  totalRombies: number;
  spawnInterval: number;
  walkSpeed: number;
  sprinterSpeed: number;
  speedMultiplier: number;
  hpMultiplier: number;
  sprintChance: number;
  bruteChance: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  doubloons: number;
  totalDoubloonsEarned: number;
  wave: number;
  rombiesRemaining: number;
  kills: number;
  headshots: number;
  bestWave: number;
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  weaponAmmo: Record<WeaponId, WeaponRuntimeState>;
  isReloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  pierUnlocked: boolean;
  hasIronKraken: boolean;
  interactPrompt: string | null;
  interactItemName: string | null;
  interactCost: number | null;
  interactAffordable: boolean;
  waveBanner: string | null;
  hitmarkerKind: 'none' | 'hit' | 'crit';
  muted: boolean;
  perfVisible: boolean;
  fps: number;
  drawCalls: number;
  activeRombieCount: number;
  damageFlash: number;
  controlMode: ControlMode;
  isTouchDevice: boolean;
  isPortrait: boolean;
  isFullscreen: boolean;
  lookSensitivity: number;
  isPlacingBarricade: boolean;
  barricadePreviewValid: boolean;
  barricadeCount: number;
  barricadeMax: number;
}

export interface GameState {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  stamina: number;
  staminaRegenTimer: number;
  hpRegenTimer: number;
  doubloons: number;
  totalDoubloonsEarned: number;
  wave: number;
  waveTotalToSpawn: number;
  waveSpawned: number;
  waveKills: number;
  waveTransitionTimer: number;
  waveBannerTimer: number;
  kills: number;
  headshots: number;
  bestWave: number;
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  weaponAmmo: Record<WeaponId, WeaponRuntimeState>;
  fireCooldown: number;
  reloadTimer: number;
  isReloading: boolean;
  isAds: boolean;
  pierUnlocked: boolean;
  hasIronKraken: boolean;
  hitstopTimer: number;
  cameraTrauma: number;
  hitmarkerTimer: number;
  hitmarkerKind: 'none' | 'hit' | 'crit';
  damageFlash: number;
  muted: boolean;
  perfVisible: boolean;
}

export function createInitialGameState(bestWave = 1, muted = false, perfVisible = false): GameState {
  return {
    phase: 'title',
    hp: CONFIG.PLAYER_MAX_HP,
    maxHp: CONFIG.PLAYER_MAX_HP,
    stamina: CONFIG.STAMINA_MAX,
    staminaRegenTimer: 0,
    hpRegenTimer: 0,
    doubloons: 0,
    totalDoubloonsEarned: 0,
    wave: 1,
    waveTotalToSpawn: calculateWaveConfig(1).totalRombies,
    waveSpawned: 0,
    waveKills: 0,
    waveTransitionTimer: 0,
    waveBannerTimer: 0,
    kills: 0,
    headshots: 0,
    bestWave: Math.max(1, bestWave),
    activeWeapon: 'flintlock',
    ownedWeapons: ['flintlock'],
    weaponAmmo: {
      flintlock: { mag: WEAPONS.flintlock.magSize, reserve: WEAPONS.flintlock.maxReserve },
      smg: { mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.maxReserve },
    },
    fireCooldown: 0,
    reloadTimer: 0,
    isReloading: false,
    isAds: false,
    pierUnlocked: false,
    hasIronKraken: false,
    hitstopTimer: 0,
    cameraTrauma: 0,
    hitmarkerTimer: 0,
    hitmarkerKind: 'none',
    damageFlash: 0,
    muted,
    perfVisible,
  };
}

export function calculateWaveConfig(wave: number): WaveConfig {
  const safeWave = Math.max(1, Math.floor(wave));
  const totalRombies = Math.min(90, 8 + safeWave * 5);
  const spawnInterval = Math.max(0.28, 1.4 - (safeWave - 1) * 0.13);

  // Slower, classic shambling Wave 1 & Wave 2 speeds (~1.48 m/s Wave 1, +0.24 m/s per wave, capped at 3.9 m/s)
  const walkSpeed = Math.min(3.9, 1.48 + (safeWave - 1) * 0.24);
  const sprinterSpeed = Math.min(5.3, 3.25 + Math.max(0, safeWave - 4) * 0.22);
  const speedMultiplier = walkSpeed / 1.48;
  const hpMultiplier = 1 + (safeWave - 1) * 0.18;

  // Hold sprinters until Wave 4+
  const sprintChance =
    safeWave < 4 ? 0 : Math.min(0.65, 0.16 + (safeWave - 4) * 0.08);
  const bruteChance =
    safeWave <= 2 ? 0 : Math.min(0.25, 0.08 + (safeWave - 3) * 0.04);

  return {
    wave: safeWave,
    totalRombies,
    spawnInterval,
    walkSpeed,
    sprinterSpeed,
    speedMultiplier,
    hpMultiplier,
    sprintChance,
    bruteChance,
  };
}

export function pickRombieArchetype(wave: number, roll: number): RombieArchetype {
  const cfg = calculateWaveConfig(wave);
  if (roll < cfg.bruteChance) return 'quartermaster';
  if (roll < cfg.bruteChance + cfg.sprintChance) return 'cutthroat';
  return 'deckhand';
}

export function calculateShotDamage(baseDamage: number, isHeadshot: boolean): number {
  return isHeadshot ? Math.round(baseDamage * CONFIG.HEADSHOT_MULTIPLIER) : baseDamage;
}

export function calculateHitReward(isKill: boolean, isHeadshot: boolean): number {
  if (!isKill) return CONFIG.REWARD_HIT;
  return isHeadshot ? CONFIG.REWARD_KILL_HEAD : CONFIG.REWARD_KILL_BODY;
}

export function awardDoubloons(state: GameState, amount: number): void {
  if (amount <= 0) return;
  state.doubloons += amount;
  state.totalDoubloonsEarned += amount;
}

export function applyDamageToPlayer(state: GameState, amount: number): boolean {
  if (state.phase !== 'playing' || amount <= 0) return false;
  state.hp = Math.max(0, state.hp - amount);
  state.hpRegenTimer = CONFIG.PLAYER_HP_REGEN_DELAY;
  state.damageFlash = 1.0;
  state.cameraTrauma = Math.min(1.0, state.cameraTrauma + 0.45);
  if (state.hp <= 0) {
    state.phase = 'gameover';
    state.bestWave = Math.max(state.bestWave, state.wave);
    return true;
  }
  return false;
}

export function startWeaponReload(state: GameState): boolean {
  if (state.isReloading) return false;
  const spec = WEAPONS[state.activeWeapon];
  const ammo = state.weaponAmmo[state.activeWeapon];
  if (ammo.mag >= spec.magSize) return false;
  if (ammo.reserve === 0) return false;
  state.isReloading = true;
  state.reloadTimer = spec.reloadTime;
  return true;
}

export function finishWeaponReload(state: GameState): void {
  const spec = WEAPONS[state.activeWeapon];
  const ammo = state.weaponAmmo[state.activeWeapon];
  const needed = spec.magSize - ammo.mag;
  if (needed <= 0) {
    state.isReloading = false;
    state.reloadTimer = 0;
    return;
  }
  if (ammo.reserve < 0) {
    ammo.mag = spec.magSize;
  } else {
    const take = Math.min(needed, ammo.reserve);
    ammo.mag += take;
    ammo.reserve -= take;
  }
  state.isReloading = false;
  state.reloadTimer = 0;
}

export function tryBuySmgOrAmmo(state: GameState): 'bought_smg' | 'bought_ammo' | 'insufficient' | 'full' {
  const ownsSmg = state.ownedWeapons.includes('smg');
  if (!ownsSmg) {
    if (state.doubloons < CONFIG.SMG_BUY_COST) return 'insufficient';
    state.doubloons -= CONFIG.SMG_BUY_COST;
    state.ownedWeapons.push('smg');
    state.activeWeapon = 'smg';
    state.weaponAmmo.smg.mag = WEAPONS.smg.magSize;
    state.weaponAmmo.smg.reserve = WEAPONS.smg.maxReserve;
    state.isReloading = false;
    state.reloadTimer = 0;
    return 'bought_smg';
  }

  const smgAmmo = state.weaponAmmo.smg;
  if (smgAmmo.mag >= WEAPONS.smg.magSize && smgAmmo.reserve >= WEAPONS.smg.maxReserve) {
    return 'full';
  }
  if (state.doubloons < CONFIG.SMG_AMMO_COST) return 'insufficient';
  state.doubloons -= CONFIG.SMG_AMMO_COST;
  smgAmmo.mag = WEAPONS.smg.magSize;
  smgAmmo.reserve = WEAPONS.smg.maxReserve;
  state.activeWeapon = 'smg';
  state.isReloading = false;
  state.reloadTimer = 0;
  return 'bought_ammo';
}

export function tryUnlockPier(state: GameState): 'unlocked' | 'already' | 'insufficient' {
  if (state.pierUnlocked) return 'already';
  if (state.doubloons < CONFIG.PIER_GATE_COST) return 'insufficient';
  state.doubloons -= CONFIG.PIER_GATE_COST;
  state.pierUnlocked = true;
  return 'unlocked';
}

export function tryBuyIronKraken(state: GameState): 'bought' | 'already' | 'insufficient' {
  if (state.hasIronKraken) return 'already';
  if (state.doubloons < CONFIG.PERK_JUGG_COST) return 'insufficient';
  state.doubloons -= CONFIG.PERK_JUGG_COST;
  state.hasIronKraken = true;
  state.maxHp = CONFIG.PERK_JUGG_MAX_HP;
  state.hp = CONFIG.PERK_JUGG_MAX_HP;
  return 'bought';
}

export interface CirclePushResult {
  x: number;
  z: number;
}

export function resolveArenaMovement(
  x: number,
  z: number,
  radius: number,
  pierUnlocked: boolean,
  obstacles: readonly RectObstacle[] = ARENA_OBSTACLES,
  out: CirclePushResult = { x, z }
): CirclePushResult {
  let px = x;
  let pz = z;

  // Push out of obstacles
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.blocksUntilPierUnlocked && pierUnlocked) continue;
    if (obs.requiresPierUnlocked && !pierUnlocked) continue;

    const closestX = Math.max(obs.minX, Math.min(px, obs.maxX));
    const closestZ = Math.max(obs.minZ, Math.min(pz, obs.maxZ));
    const dx = px - closestX;
    const dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      } else {
        // Inside AABB: push along shortest axis
        const leftPen = Math.abs(px - obs.minX);
        const rightPen = Math.abs(obs.maxX - px);
        const topPen = Math.abs(pz - obs.minZ);
        const botPen = Math.abs(obs.maxZ - pz);
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) px = obs.minX - radius;
        else if (minPen === rightPen) px = obs.maxX + radius;
        else if (minPen === topPen) pz = obs.minZ - radius;
        else pz = obs.maxZ + radius;
      }
    }
  }

  // Clamp to Courtyard or Pier bounds
  const cb = CONFIG.COURTYARD_BOUNDS;
  const pb = CONFIG.PIER_BOUNDS;
  const gw = CONFIG.PIER_GATEWAY_Z;

  if (!pierUnlocked || px <= cb.maxX - radius) {
    px = Math.max(cb.minX + radius, Math.min(cb.maxX - radius, px));
    pz = Math.max(cb.minZ + radius, Math.min(cb.maxZ - radius, pz));
  } else if (px >= pb.minX + radius && px <= pb.maxX - radius && pz >= pb.minZ + radius && pz <= pb.maxZ - radius) {
    // Inside pier
    px = Math.min(pb.maxX - radius, px);
    pz = Math.max(pb.minZ + radius, Math.min(pb.maxZ - radius, pz));
  } else {
    // Transitioning across the gateway between courtyard and pier
    const inGatewayZ = pz >= gw.minZ + radius && pz <= gw.maxZ - radius;
    if (inGatewayZ) {
      px = Math.max(cb.minX + radius, Math.min(pb.maxX - radius, px));
    } else if (px > cb.maxX - radius && px < pb.minX + 1.0) {
      // Clamp Z to gateway or push back into courtyard/pier
      if (px < 18.0) {
        px = cb.maxX - radius;
        pz = Math.max(cb.minZ + radius, Math.min(cb.maxZ - radius, pz));
      } else {
        px = Math.min(pb.maxX - radius, px);
        pz = Math.max(pb.minZ + radius, Math.min(pb.maxZ - radius, pz));
      }
    } else {
      px = Math.max(cb.minX + radius, Math.min(pb.maxX - radius, px));
      pz = Math.max(pb.minZ + radius, Math.min(pb.maxZ - radius, pz));
    }
  }

  out.x = px;
  out.z = pz;
  return out;
}

export function computeVirtualJoystick(
  dx: number,
  dy: number,
  maxRadius: number = CONFIG.JOYSTICK_MAX_RADIUS,
  deadzone: number = CONFIG.JOYSTICK_DEADZONE,
  sprintThreshold: number = CONFIG.JOYSTICK_SPRINT_THRESHOLD
): VirtualJoystickResult {
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.0001 || maxRadius <= 0) {
    return { moveX: 0, moveY: 0, clampedX: 0, clampedY: 0, sprint: false };
  }

  const clampedDist = Math.min(dist, maxRadius);
  const clampedX = (dx / dist) * clampedDist;
  const clampedY = (dy / dist) * clampedDist;
  const normMag = clampedDist / maxRadius;

  if (normMag < deadzone) {
    return { moveX: 0, moveY: 0, clampedX, clampedY, sprint: false };
  }

  const scaled = (normMag - deadzone) / (1 - deadzone);
  const dirX = dx / dist;
  const dirY = -dy / dist; // screen up (-dy) maps to forward (+1)

  return {
    moveX: dirX * scaled,
    moveY: dirY * scaled,
    clampedX,
    clampedY,
    sprint: normMag >= sprintThreshold,
  };
}

export function computeTouchLookDelta(
  deltaX: number,
  deltaY: number,
  isAds: boolean,
  lookSensitivity: number
): { dYaw: number; dPitch: number } {
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
    return { dYaw: 0, dPitch: 0 };
  }
  const clampedX = Math.max(-120, Math.min(120, deltaX));
  const clampedY = Math.max(-120, Math.min(120, deltaY));
  const speed = Math.hypot(clampedX, clampedY);
  // Gentle velocity acceleration: slow drags stay surgical, quick flicks turn swiftly
  const accel = 1 + Math.min(0.85, speed * 0.018);
  const baseSens = isAds ? 0.0036 : 0.0068;
  const mult = baseSens * lookSensitivity * accel;
  return {
    dYaw: -clampedX * mult,
    dPitch: -clampedY * mult,
  };
}

export type OpenTouchMode = 'idle' | 'pending' | 'look' | 'hold_fire';

export interface OpenTouchGestureState {
  pointerId: number | null;
  mode: OpenTouchMode;
  downX: number;
  downY: number;
  lastX: number;
  lastY: number;
  downTimeMs: number;
  lastTapUpTimeMs: number;
  lastTapUpX: number;
  lastTapUpY: number;
}

export const TOUCH_GESTURE_DRAG_THRESHOLD_PX = 8;
export const TOUCH_GESTURE_HOLD_FIRE_MS = 150;
export const TOUCH_GESTURE_TAP_MAX_MS = 200;
export const TOUCH_GESTURE_DOUBLE_TAP_MS = 280;

export function createOpenTouchGestureState(): OpenTouchGestureState {
  return {
    pointerId: null,
    mode: 'idle',
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    downTimeMs: 0,
    lastTapUpTimeMs: -10000,
    lastTapUpX: 0,
    lastTapUpY: 0,
  };
}

export function handleOpenTouchDown(
  g: OpenTouchGestureState,
  pointerId: number,
  x: number,
  y: number,
  nowMs: number
): { startHoldFire: boolean; scheduleHoldTimer: boolean } {
  if (g.pointerId !== null) {
    return { startHoldFire: false, scheduleHoldTimer: false };
  }
  const isDoubleTap =
    nowMs - g.lastTapUpTimeMs <= TOUCH_GESTURE_DOUBLE_TAP_MS &&
    Math.hypot(x - g.lastTapUpX, y - g.lastTapUpY) <= 48;

  g.pointerId = pointerId;
  g.downX = x;
  g.downY = y;
  g.lastX = x;
  g.lastY = y;
  g.downTimeMs = nowMs;

  if (isDoubleTap) {
    g.mode = 'hold_fire';
    return { startHoldFire: true, scheduleHoldTimer: false };
  }
  g.mode = 'pending';
  return { startHoldFire: false, scheduleHoldTimer: true };
}

export function handleOpenTouchHoldTimer(
  g: OpenTouchGestureState,
  pointerId: number
): boolean {
  if (g.pointerId !== pointerId || g.mode !== 'pending') return false;
  g.mode = 'hold_fire';
  return true;
}

export function handleOpenTouchMove(
  g: OpenTouchGestureState,
  pointerId: number,
  x: number,
  y: number
): { lookDx: number; lookDy: number; cancelHoldTimer: boolean } {
  if (g.pointerId !== pointerId) {
    return { lookDx: 0, lookDy: 0, cancelHoldTimer: false };
  }
  const dx = x - g.lastX;
  const dy = y - g.lastY;

  if (g.mode === 'pending') {
    const totalDist = Math.hypot(x - g.downX, y - g.downY);
    if (totalDist <= TOUCH_GESTURE_DRAG_THRESHOLD_PX) {
      return { lookDx: 0, lookDy: 0, cancelHoldTimer: false };
    }
    // Crossed drag threshold: switch cleanly to camera look without firing
    g.mode = 'look';
    const lookDx = x - g.downX;
    const lookDy = y - g.downY;
    g.lastX = x;
    g.lastY = y;
    return { lookDx, lookDy, cancelHoldTimer: true };
  }

  g.lastX = x;
  g.lastY = y;
  if (g.mode === 'look' || g.mode === 'hold_fire') {
    return { lookDx: dx, lookDy: dy, cancelHoldTimer: false };
  }
  return { lookDx: 0, lookDy: 0, cancelHoldTimer: false };
}

export function handleOpenTouchUp(
  g: OpenTouchGestureState,
  pointerId: number,
  x: number,
  y: number,
  nowMs: number,
  cancelled = false
): { fireQuickTap: boolean; stopHoldFire: boolean } {
  if (g.pointerId !== pointerId) {
    return { fireQuickTap: false, stopHoldFire: false };
  }
  const prevMode = g.mode;
  const elapsed = nowMs - g.downTimeMs;
  const moved = Math.hypot(x - g.downX, y - g.downY);

  g.pointerId = null;
  g.mode = 'idle';

  if (prevMode === 'hold_fire') {
    return { fireQuickTap: false, stopHoldFire: true };
  }
  if (!cancelled && prevMode === 'pending' && elapsed <= TOUCH_GESTURE_TAP_MAX_MS && moved <= TOUCH_GESTURE_DRAG_THRESHOLD_PX) {
    g.lastTapUpTimeMs = nowMs;
    g.lastTapUpX = x;
    g.lastTapUpY = y;
    return { fireQuickTap: true, stopHoldFire: false };
  }
  return { fireQuickTap: false, stopHoldFire: false };
}

export function buildHudSnapshot(
  state: GameState,
  interactPrompt: string | null,
  interactAffordable: boolean,
  fps: number,
  drawCalls: number,
  activeRombieCount: number,
  interactItemName: string | null = null,
  interactCost: number | null = null,
  controlMode: ControlMode = 'desktop',
  isTouchDevice = false,
  isPortrait = false,
  lookSensitivity = 1.2,
  isFullscreen = false,
  isPlacingBarricade = false,
  barricadePreviewValid = false,
  barricadeCount = 0,
  barricadeMax = 6
): HudSnapshot {
  const spec = WEAPONS[state.activeWeapon];
  const reloadProgress =
    state.isReloading && spec.reloadTime > 0
      ? Math.max(0, Math.min(1, 1 - state.reloadTimer / spec.reloadTime))
      : 0;
  const reloadStep = Math.round(reloadProgress * 20) / 20;
  const damageStep = Math.round(state.damageFlash * 10) / 10;

  return {
    phase: state.phase,
    hp: Math.round(state.hp),
    maxHp: state.maxHp,
    stamina: Math.round(state.stamina),
    maxStamina: CONFIG.STAMINA_MAX,
    doubloons: state.doubloons,
    totalDoubloonsEarned: state.totalDoubloonsEarned,
    wave: state.wave,
    rombiesRemaining: Math.max(0, state.waveTotalToSpawn - state.waveKills),
    kills: state.kills,
    headshots: state.headshots,
    bestWave: state.bestWave,
    activeWeapon: state.activeWeapon,
    ownedWeapons: [...state.ownedWeapons],
    weaponAmmo: {
      flintlock: { ...state.weaponAmmo.flintlock },
      smg: { ...state.weaponAmmo.smg },
    },
    isReloading: state.isReloading,
    reloadProgress: reloadStep,
    isAds: state.isAds,
    pierUnlocked: state.pierUnlocked,
    hasIronKraken: state.hasIronKraken,
    interactPrompt,
    interactItemName,
    interactCost,
    interactAffordable,
    waveBanner: state.waveBannerTimer > 0 ? `HIGH TIDE — WAVE ${state.wave}` : null,
    hitmarkerKind: state.hitmarkerTimer > 0 ? state.hitmarkerKind : 'none',
    muted: state.muted,
    perfVisible: state.perfVisible,
    fps: Math.round(fps),
    drawCalls,
    activeRombieCount,
    damageFlash: damageStep,
    controlMode,
    isTouchDevice,
    isPortrait,
    isFullscreen,
    lookSensitivity,
    isPlacingBarricade,
    barricadePreviewValid,
    barricadeCount,
    barricadeMax,
  };
}

export function hudSnapshotsEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  const activeAmmoA = a.weaponAmmo[a.activeWeapon];
  const activeAmmoB = b.weaponAmmo[b.activeWeapon];
  return (
    a.phase === b.phase &&
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.stamina === b.stamina &&
    a.doubloons === b.doubloons &&
    a.wave === b.wave &&
    a.rombiesRemaining === b.rombiesRemaining &&
    a.kills === b.kills &&
    a.headshots === b.headshots &&
    a.bestWave === b.bestWave &&
    a.activeWeapon === b.activeWeapon &&
    a.ownedWeapons.length === b.ownedWeapons.length &&
    activeAmmoA.mag === activeAmmoB.mag &&
    activeAmmoA.reserve === activeAmmoB.reserve &&
    a.isReloading === b.isReloading &&
    a.reloadProgress === b.reloadProgress &&
    a.isAds === b.isAds &&
    a.pierUnlocked === b.pierUnlocked &&
    a.hasIronKraken === b.hasIronKraken &&
    a.interactPrompt === b.interactPrompt &&
    a.interactItemName === b.interactItemName &&
    a.interactCost === b.interactCost &&
    a.interactAffordable === b.interactAffordable &&
    a.waveBanner === b.waveBanner &&
    a.hitmarkerKind === b.hitmarkerKind &&
    a.muted === b.muted &&
    a.perfVisible === b.perfVisible &&
    (!a.perfVisible || (a.fps === b.fps && a.drawCalls === b.drawCalls && a.activeRombieCount === b.activeRombieCount)) &&
    a.damageFlash === b.damageFlash &&
    a.controlMode === b.controlMode &&
    a.isTouchDevice === b.isTouchDevice &&
    a.isPortrait === b.isPortrait &&
    a.isFullscreen === b.isFullscreen &&
    a.lookSensitivity === b.lookSensitivity &&
    a.isPlacingBarricade === b.isPlacingBarricade &&
    a.barricadePreviewValid === b.barricadePreviewValid &&
    a.barricadeCount === b.barricadeCount &&
    a.barricadeMax === b.barricadeMax
  );
}
