import {
  ARENA_OBSTACLES,
  CONFIG,
  getEffectiveWeaponSpec,
  MYSTERY_BOX_POOL,
  PAP_WEAPONS,
  RectObstacle,
  RombieArchetype,
  WEAPONS,
  WeaponId,
} from './config';
import { PAP_NAMES } from './weapons';
import { createInitialOwnedPerks, getPerkModifiers, OwnedPerksMap, tryBuyPerk } from './perks';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type ControlMode = 'desktop' | 'touch';
export type MysteryBoxPhase = 'idle' | 'spinning' | 'ready';
export type MercenaryHudMode = 'inactive' | 'guard' | 'sniper' | 'repair';
export type PowerUpKind = 'max_ammo' | 'double_points' | 'insta_kill' | 'carpenter';

export interface MysteryBoxState {
  state: MysteryBoxPhase;
  timer: number;
  rolledWeaponId: WeaponId;
  rollsCount: number;
}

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
  isCursedTide: boolean;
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
  hitmarkerKind: 'none' | 'hit' | 'crit' | 'kill';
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
  grenades: number;
  maxGrenades: number;
  claymores: number;
  maxClaymores: number;
  mysteryBoxState: MysteryBoxPhase;
  mysteryBoxWeaponName: string | null;
  mercenaryHired: boolean;
  mercenaryMode: MercenaryHudMode;
  mercenaryKills: number;
  sniperAutoUnscope: boolean;
  autoSteadyScope: boolean;
  gamepadEnabled: boolean;
  gamepadConnected: boolean;
  gamepadName: string | null;
  gamepadDeadzone: number;
  showTouchControls: boolean;
  isSprinting: boolean;
  scoreboardVisible: boolean;
  gamepadAdsMode: 'hold' | 'toggle';
  gamepadCrouchMode: 'toggle' | 'hold';
  gamepadAdsSensScale: number;
  overdriveCharge: number;
  overdriveActive: boolean;
  overdriveTimeLeft: number;
  doublePointsTimeLeft: number;
  instaKillTimeLeft: number;
  powerUpBanner: string | null;
  streakBadge: string | null;
  ownedPerks: OwnedPerksMap;
  activeWeaponIsPaP: boolean;
  activeWeaponName: string;
  activeWeaponMagSize: number;
  reloadCancelRatio: number;
  isCursedTideWave: boolean;
  pierGateHintVisible: boolean;
  pierGateDistM: number;
  pierGateBearingDeg: number;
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
  armoryDoorsOpen: boolean[];
  mysteryBox: MysteryBoxState;
  grenades: number;
  claymores: number;
  fireCooldown: number;
  reloadTimer: number;
  reloadDuration: number;
  reloadSeated: boolean;
  isReloading: boolean;
  isAds: boolean;
  pierUnlocked: boolean;
  hasIronKraken: boolean;
  ownedPerks: OwnedPerksMap;
  hitstopTimer: number;
  cameraTrauma: number;
  hitmarkerTimer: number;
  hitmarkerKind: 'none' | 'hit' | 'crit' | 'kill';
  damageFlash: number;
  muted: boolean;
  perfVisible: boolean;
  mercenaryHired: boolean;
  mercenaryKills: number;
  scoreboardVisible: boolean;
  overdriveCharge: number;
  overdriveTimer: number;
  doublePointsTimer: number;
  instaKillTimer: number;
  powerUpBannerText: string | null;
  powerUpBannerTimer: number;
  streakBadgeText: string | null;
  streakBadgeTimer: number;
  papWeapons: Partial<Record<WeaponId, boolean>>;
  lastWeapon: WeaponId | null;
  quickReviveInvulnTimer: number;
  isCursedTideWave: boolean;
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
      rifle: { mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.maxReserve },
      shotgun: { mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.maxReserve },
      lmg: { mag: WEAPONS.lmg.magSize, reserve: WEAPONS.lmg.maxReserve },
      sniper: { mag: WEAPONS.sniper.magSize, reserve: WEAPONS.sniper.maxReserve },
      raygun: { mag: WEAPONS.raygun.magSize, reserve: WEAPONS.raygun.maxReserve },
      lavalauncher: { mag: WEAPONS.lavalauncher.magSize, reserve: WEAPONS.lavalauncher.maxReserve },
      chaingun: { mag: WEAPONS.chaingun.magSize, reserve: WEAPONS.chaingun.maxReserve },
      cutlass_carbine: { mag: WEAPONS.cutlass_carbine.magSize, reserve: WEAPONS.cutlass_carbine.maxReserve },
      trench_auto: { mag: WEAPONS.trench_auto.magSize, reserve: WEAPONS.trench_auto.maxReserve },
      harpoon_rail: { mag: WEAPONS.harpoon_rail.magSize, reserve: WEAPONS.harpoon_rail.maxReserve },
    },
    armoryDoorsOpen: CONFIG.ARMORY_DOORS.map(() => false),
    mysteryBox: {
      state: 'idle',
      timer: 0,
      rolledWeaponId: 'raygun',
      rollsCount: 0,
    },
    grenades: CONFIG.GRENADE_START_COUNT,
    claymores: CONFIG.CLAYMORE_START_COUNT,
    fireCooldown: 0,
    reloadTimer: 0,
    reloadDuration: 0,
    reloadSeated: false,
    isReloading: false,
    isAds: false,
    pierUnlocked: false,
    hasIronKraken: false,
    ownedPerks: createInitialOwnedPerks(),
    hitstopTimer: 0,
    cameraTrauma: 0,
    hitmarkerTimer: 0,
    hitmarkerKind: 'none',
    damageFlash: 0,
    muted,
    perfVisible,
    mercenaryHired: false,
    mercenaryKills: 0,
    scoreboardVisible: false,
    overdriveCharge: 0,
    overdriveTimer: 0,
    doublePointsTimer: 0,
    instaKillTimer: 0,
    powerUpBannerText: null,
    powerUpBannerTimer: 0,
    streakBadgeText: null,
    streakBadgeTimer: 0,
    papWeapons: {},
    lastWeapon: null,
    quickReviveInvulnTimer: 0,
    isCursedTideWave: false,
  };
}

export function calculateWaveConfig(wave: number): WaveConfig {
  const safeWave = Math.max(1, Math.floor(wave));
  const isCursedTide = safeWave % CONFIG.CURSED_TIDE_WAVE_INTERVAL === 0;
  const totalRombies = Math.min(90, 8 + safeWave * 5);
  const baseSpawnInterval = Math.max(0.28, 1.4 - (safeWave - 1) * 0.13);
  const spawnInterval = isCursedTide ? Math.max(0.22, baseSpawnInterval * 0.78) : baseSpawnInterval;

  // Slower, classic shambling Wave 1 & Wave 2 speeds (~1.48 m/s Wave 1, +0.24 m/s per wave, capped at 3.9 m/s)
  const walkSpeed = Math.min(3.9, 1.48 + (safeWave - 1) * 0.24);
  const baseSprinterSpeed = Math.min(5.3, 3.25 + Math.max(0, safeWave - 4) * 0.22);
  const sprinterSpeed = isCursedTide ? Math.min(5.6, baseSprinterSpeed + 0.35) : baseSprinterSpeed;
  const speedMultiplier = walkSpeed / 1.48;
  const hpMultiplier = 1 + (safeWave - 1) * 0.18;

  // Hold sprinters until Wave 4+, surge sprinters on Cursed Tide every 5th wave
  const baseSprintChance =
    safeWave < 4 ? 0 : Math.min(0.65, 0.16 + (safeWave - 4) * 0.08);
  const sprintChance = isCursedTide ? Math.max(baseSprintChance, 0.68) : baseSprintChance;
  const baseBruteChance =
    safeWave <= 2 ? 0 : Math.min(0.25, 0.08 + (safeWave - 3) * 0.04);
  const bruteChance = isCursedTide ? Math.min(baseBruteChance, 0.14) : baseBruteChance;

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
    isCursedTide,
  };
}

export function pickRombieArchetype(wave: number, roll: number): RombieArchetype {
  const cfg = calculateWaveConfig(wave);
  if (roll < cfg.bruteChance) return 'quartermaster';
  if (roll < cfg.bruteChance + cfg.sprintChance) return 'cutthroat';
  return 'deckhand';
}

export function calculateShotDamage(
  baseDamage: number,
  isHeadshot: boolean,
  headshotMultiplier: number = CONFIG.HEADSHOT_MULTIPLIER
): number {
  return isHeadshot ? Math.round(baseDamage * headshotMultiplier) : baseDamage;
}

export function calculateHitReward(
  isKill: boolean,
  isHeadshot: boolean,
  isMelee = false
): number {
  if (!isKill) return CONFIG.REWARD_HIT;
  if (isMelee) return CONFIG.REWARD_KILL_MELEE;
  return isHeadshot ? CONFIG.REWARD_KILL_HEAD : CONFIG.REWARD_KILL_BODY;
}

export function computeShotPelletReward(
  isKill: boolean,
  isHeadshot: boolean,
  nonLethalTicksUsed: number,
  maxNonLethalTicks: number
): { reward: number; nextTicksUsed: number } {
  if (isKill) {
    return {
      reward: calculateHitReward(true, isHeadshot, false),
      nextTicksUsed: nonLethalTicksUsed,
    };
  }
  if (nonLethalTicksUsed >= maxNonLethalTicks) {
    return { reward: 0, nextTicksUsed: nonLethalTicksUsed };
  }
  return {
    reward: CONFIG.REWARD_HIT,
    nextTicksUsed: nonLethalTicksUsed + 1,
  };
}

export function stepPlayerHealthRegen(state: GameState, dt: number): void {
  if (state.phase !== 'playing' || dt <= 0) return;
  let healDt = dt;
  if (state.hpRegenTimer > 0) {
    if (healDt <= state.hpRegenTimer) {
      state.hpRegenTimer = Math.max(0, state.hpRegenTimer - healDt);
      if (state.hpRegenTimer < 1e-6) state.hpRegenTimer = 0;
      return;
    }
    healDt -= state.hpRegenTimer;
    state.hpRegenTimer = 0;
  }
  if (state.hp < state.maxHp && healDt > 0) {
    state.hp = Math.min(state.maxHp, state.hp + CONFIG.PLAYER_HP_REGEN_PER_SEC * healDt);
  }
}

export interface MeleeTargetCandidate {
  active: boolean;
  isDying?: boolean;
  x: number;
  z: number;
}

/**
 * Zero-allocation forward cone check for the Quick-Melee Cutlass Slash.
 * Returns index of closest living target inside range & forward cone, or -1.
 */
export function findMeleeCutlassTarget(
  playerX: number,
  playerZ: number,
  forwardX: number,
  forwardZ: number,
  targets: readonly MeleeTargetCandidate[],
  maxRange: number = CONFIG.MELEE_RANGE,
  minCosAngle: number = CONFIG.MELEE_COS_HALF_ANGLE
): number {
  const maxRangeSq = maxRange * maxRange;
  let bestIdx = -1;
  let bestDistSq = maxRangeSq;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t.active || t.isDying) continue;
    const dx = t.x - playerX;
    const dz = t.z - playerZ;
    const distSq = dx * dx + dz * dz;
    if (distSq > bestDistSq) continue;
    if (distSq > 1e-6) {
      const invDist = 1 / Math.sqrt(distSq);
      const dot = (dx * forwardX + dz * forwardZ) * invDist;
      if (dot < minCosAngle) continue;
    }
    bestDistSq = distSq;
    bestIdx = i;
  }

  return bestIdx;
}

export function awardDoubloons(state: GameState, amount: number): number {
  if (amount <= 0) return 0;
  const mult = state.doublePointsTimer > 0 ? 2 : 1;
  const finalAmt = amount * mult;
  state.doubloons += finalAmt;
  state.totalDoubloonsEarned += finalAmt;
  return finalAmt;
}

export function applyDamageToPlayer(state: GameState, amount: number): boolean {
  if (state.phase !== 'playing' || amount <= 0) return false;
  if (state.quickReviveInvulnTimer > 0) return false;
  state.hp = Math.max(0, state.hp - amount);
  state.hpRegenTimer = CONFIG.PLAYER_HP_REGEN_DELAY;
  state.damageFlash = 1.0;
  state.cameraTrauma = Math.min(1.0, state.cameraTrauma + 0.45);
  if (state.hp <= 0) {
    const mods = getPerkModifiers(state);
    if (mods.hasQuickRevive) {
      state.ownedPerks.quick_revive = false;
      state.hp = Math.round(state.maxHp * 0.6);
      state.quickReviveInvulnTimer = 1.5;
      state.damageFlash = 0.65;
      state.powerUpBannerText = 'SECOND WIND!';
      state.powerUpBannerTimer = 2.8;
      return false;
    }
    state.phase = 'gameover';
    state.bestWave = Math.max(state.bestWave, state.wave);
    return true;
  }
  return false;
}

function seatWeaponMagazine(state: GameState): void {
  const spec = getEffectiveWeaponSpec(state.activeWeapon, state.papWeapons[state.activeWeapon]);
  const ammo = state.weaponAmmo[state.activeWeapon];
  const needed = spec.magSize - ammo.mag;
  if (needed <= 0) {
    state.reloadSeated = true;
    return;
  }
  if (ammo.reserve < 0) {
    ammo.mag = spec.magSize;
  } else {
    const take = Math.min(needed, ammo.reserve);
    ammo.mag += take;
    ammo.reserve -= take;
  }
  state.reloadSeated = true;
}

export function startWeaponReload(state: GameState): boolean {
  if (state.isReloading) return false;
  const spec = getEffectiveWeaponSpec(state.activeWeapon, state.papWeapons[state.activeWeapon]);
  const ammo = state.weaponAmmo[state.activeWeapon];
  if (ammo.mag >= spec.magSize) return false;
  if (ammo.reserve === 0) return false;
  const baseDuration = ammo.mag === 0 ? spec.reloadEmptyTimeS : spec.reloadTimeS;
  const duration = baseDuration * getPerkModifiers(state).reloadTimeMultiplier;
  state.isReloading = true;
  state.reloadDuration = duration;
  state.reloadTimer = duration;
  state.reloadSeated = false;
  return true;
}

/**
 * Advances active reload and seats full magazine at spec.reloadCancelRatio (CoD reload-cancel).
 */
export function stepWeaponReload(
  state: GameState,
  dt: number
): 'none' | 'seated' | 'finished' {
  if (!state.isReloading || dt <= 0) return 'none';
  const spec = getEffectiveWeaponSpec(state.activeWeapon, state.papWeapons[state.activeWeapon]);
  const totalDur = state.reloadDuration > 0 ? state.reloadDuration : spec.reloadTimeS;
  state.reloadTimer = Math.max(0, state.reloadTimer - dt);

  const elapsedRatio = totalDur > 0 ? 1 - state.reloadTimer / totalDur : 1;
  let justSeated = false;
  if (!state.reloadSeated && elapsedRatio >= spec.reloadCancelRatio) {
    seatWeaponMagazine(state);
    justSeated = true;
  }

  if (state.reloadTimer <= 0) {
    if (!state.reloadSeated) {
      seatWeaponMagazine(state);
    }
    state.isReloading = false;
    state.reloadTimer = 0;
    state.reloadDuration = 0;
    state.reloadSeated = false;
    return 'finished';
  }
  return justSeated ? 'seated' : 'none';
}

/**
 * Cancels an active reload (e.g. on sprint, weapon swap, or melee).
 * If magazine already seated past reloadCancelRatio, player keeps the refilled mag!
 */
export function tryCancelWeaponReload(state: GameState): boolean {
  if (!state.isReloading) return false;
  state.isReloading = false;
  state.reloadTimer = 0;
  state.reloadDuration = 0;
  state.reloadSeated = false;
  return true;
}

export function finishWeaponReload(state: GameState): void {
  if (!state.reloadSeated) {
    seatWeaponMagazine(state);
  }
  state.isReloading = false;
  state.reloadTimer = 0;
  state.reloadDuration = 0;
  state.reloadSeated = false;
}

export function tryBuySmgOrAmmo(state: GameState): 'bought_smg' | 'bought_ammo' | 'insufficient' | 'full' {
  const smgSpec = getEffectiveWeaponSpec('smg', state.papWeapons.smg);
  const ownsSmg = state.ownedWeapons.includes('smg');
  if (!ownsSmg) {
    if (state.doubloons < CONFIG.SMG_BUY_COST) return 'insufficient';
    state.doubloons -= CONFIG.SMG_BUY_COST;
    state.ownedWeapons.push('smg');
    if (state.activeWeapon !== 'smg') state.lastWeapon = state.activeWeapon;
    state.activeWeapon = 'smg';
    state.weaponAmmo.smg.mag = smgSpec.magSize;
    state.weaponAmmo.smg.reserve = smgSpec.maxReserve;
    state.isReloading = false;
    state.reloadTimer = 0;
    return 'bought_smg';
  }

  const smgAmmo = state.weaponAmmo.smg;
  if (smgAmmo.mag >= smgSpec.magSize && smgAmmo.reserve >= smgSpec.maxReserve) {
    return 'full';
  }
  if (state.doubloons < CONFIG.SMG_AMMO_COST) return 'insufficient';
  state.doubloons -= CONFIG.SMG_AMMO_COST;
  smgAmmo.mag = smgSpec.magSize;
  smgAmmo.reserve = smgSpec.maxReserve;
  if (state.activeWeapon !== 'smg') state.lastWeapon = state.activeWeapon;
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

export type ArmoryWeaponId = 'rifle' | 'shotgun' | 'sniper' | 'cutlass_carbine';

export function getArmoryWeaponCost(weaponId: ArmoryWeaponId): number {
  if (weaponId === 'rifle') return CONFIG.RIFLE_BUY_COST;
  if (weaponId === 'shotgun') return CONFIG.SHOTGUN_BUY_COST;
  if (weaponId === 'cutlass_carbine') return CONFIG.CARBINE_BUY_COST;
  return CONFIG.SNIPER_BUY_COST;
}

export function tryBuyArmoryWeapon(
  state: GameState,
  weaponId: ArmoryWeaponId
): 'bought' | 'already' | 'insufficient' {
  if (state.ownedWeapons.includes(weaponId)) return 'already';
  const cost = getArmoryWeaponCost(weaponId);
  if (state.doubloons < cost) return 'insufficient';

  state.doubloons -= cost;
  state.ownedWeapons.push(weaponId);
  if (state.activeWeapon !== weaponId) state.lastWeapon = state.activeWeapon;
  state.activeWeapon = weaponId;
  const spec = getEffectiveWeaponSpec(weaponId, state.papWeapons[weaponId]);
  state.weaponAmmo[weaponId].mag = spec.magSize;
  state.weaponAmmo[weaponId].reserve = spec.maxReserve;
  state.isReloading = false;
  state.reloadTimer = 0;
  return 'bought';
}

export function tryPackAPunchWeapon(
  state: GameState
): 'upgraded' | 'already' | 'locked' | 'insufficient' {
  if (!state.pierUnlocked) return 'locked';
  const id = state.activeWeapon;
  if (state.papWeapons[id]) return 'already';
  if (state.doubloons < CONFIG.PAP_COST) return 'insufficient';

  state.doubloons -= CONFIG.PAP_COST;
  state.papWeapons[id] = true;
  const papSpec = PAP_WEAPONS[id];
  state.weaponAmmo[id].mag = papSpec.magSize;
  state.weaponAmmo[id].reserve = papSpec.maxReserve;
  state.isReloading = false;
  state.reloadTimer = 0;
  state.reloadDuration = 0;
  state.reloadSeated = false;
  return 'upgraded';
}

export function hasAnyWeaponNeedingAmmo(state: GameState): boolean {
  for (let i = 0; i < state.ownedWeapons.length; i++) {
    const id = state.ownedWeapons[i];
    const spec = getEffectiveWeaponSpec(id, state.papWeapons[id]);
    const ammo = state.weaponAmmo[id];
    if (ammo.mag < spec.magSize) return true;
    if (spec.maxReserve >= 0 && ammo.reserve < spec.maxReserve) return true;
  }
  return false;
}

export function tryBuyAmmoBox(state: GameState): 'refilled' | 'full' | 'insufficient' {
  if (!hasAnyWeaponNeedingAmmo(state)) return 'full';
  if (state.doubloons < CONFIG.AMMO_BOX_COST) return 'insufficient';

  state.doubloons -= CONFIG.AMMO_BOX_COST;
  for (let i = 0; i < state.ownedWeapons.length; i++) {
    const id = state.ownedWeapons[i];
    const spec = getEffectiveWeaponSpec(id, state.papWeapons[id]);
    state.weaponAmmo[id].mag = spec.magSize;
    state.weaponAmmo[id].reserve = spec.maxReserve;
  }
  state.isReloading = false;
  state.reloadTimer = 0;
  return 'refilled';
}

export function tryBuyIronKraken(state: GameState): 'bought' | 'already' | 'insufficient' {
  return tryBuyPerk(state, 'juggernog');
}

export function tryOpenArmoryDoor(
  state: GameState,
  doorId: number
): 'opened' | 'already' | 'insufficient' | 'invalid' {
  if (doorId < 0 || doorId >= state.armoryDoorsOpen.length) return 'invalid';
  if (state.armoryDoorsOpen[doorId]) return 'already';
  const doorSpec = CONFIG.ARMORY_DOORS[doorId];
  const cost = doorSpec ? doorSpec.cost : CONFIG.ARMORY_DOOR_COST;
  if (state.doubloons < cost) return 'insufficient';
  state.doubloons -= cost;
  state.armoryDoorsOpen[doorId] = true;
  return 'opened';
}

export function tryHireMercenary(
  state: GameState
): 'hired' | 'already' | 'insufficient' {
  if (state.mercenaryHired) return 'already';
  if (state.doubloons < CONFIG.MERC_COST) return 'insufficient';
  state.doubloons -= CONFIG.MERC_COST;
  state.mercenaryHired = true;
  return 'hired';
}

export function tryHireRiotDuo(
  state: GameState,
  aliveCount: number
): 'hired' | 'already' | 'insufficient' {
  if (aliveCount > 0) return 'already';
  if (state.doubloons < CONFIG.RIOT_DUO_COST) return 'insufficient';
  state.doubloons -= CONFIG.RIOT_DUO_COST;
  return 'hired';
}

export function pickMysteryBoxWeapon(state: GameState, roll = Math.random()): WeaponId {
  // Prefer weapons other than currently active so each spin feels fresh
  const clamped = Math.max(0, Math.min(0.999999, roll));
  let candidates = 0;
  for (let i = 0; i < MYSTERY_BOX_POOL.length; i++) {
    if (MYSTERY_BOX_POOL[i] !== state.activeWeapon) candidates++;
  }
  if (candidates === 0) return MYSTERY_BOX_POOL[0];
  let pick = Math.floor(clamped * candidates);
  for (let i = 0; i < MYSTERY_BOX_POOL.length; i++) {
    const id = MYSTERY_BOX_POOL[i];
    if (id === state.activeWeapon) continue;
    if (pick === 0) return id;
    pick--;
  }
  return MYSTERY_BOX_POOL[0];
}

export function trySpinMysteryBox(
  state: GameState,
  roll = Math.random()
): 'spun' | 'busy' | 'insufficient' {
  if (state.mysteryBox.state !== 'idle') return 'busy';
  if (state.doubloons < CONFIG.MYSTERY_BOX_COST) return 'insufficient';
  state.doubloons -= CONFIG.MYSTERY_BOX_COST;
  state.mysteryBox.state = 'spinning';
  state.mysteryBox.timer = CONFIG.MYSTERY_BOX_SPIN_TIME;
  state.mysteryBox.rolledWeaponId = pickMysteryBoxWeapon(state, roll);
  state.mysteryBox.rollsCount += 1;
  return 'spun';
}

export function stepMysteryBox(state: GameState, dt: number): boolean {
  if (dt <= 0 || state.mysteryBox.state === 'idle') return false;
  state.mysteryBox.timer = Math.max(0, state.mysteryBox.timer - dt);
  if (state.mysteryBox.timer > 0) return false;
  if (state.mysteryBox.state === 'spinning') {
    state.mysteryBox.state = 'ready';
    state.mysteryBox.timer = CONFIG.MYSTERY_BOX_EXPIRE_TIME;
    return true;
  }
  state.mysteryBox.state = 'idle';
  state.mysteryBox.timer = 0;
  return true;
}

export function tryTakeMysteryBoxWeapon(
  state: GameState
): 'taken' | 'refilled' | 'not_ready' {
  if (state.mysteryBox.state !== 'ready') return 'not_ready';
  const weaponId = state.mysteryBox.rolledWeaponId;
  const spec = getEffectiveWeaponSpec(weaponId, state.papWeapons[weaponId]);
  const alreadyOwned = state.ownedWeapons.includes(weaponId);
  if (!alreadyOwned) {
    state.ownedWeapons.push(weaponId);
  }
  if (state.activeWeapon !== weaponId) state.lastWeapon = state.activeWeapon;
  state.activeWeapon = weaponId;
  state.weaponAmmo[weaponId].mag = spec.magSize;
  state.weaponAmmo[weaponId].reserve = spec.maxReserve;
  state.isReloading = false;
  state.reloadTimer = 0;
  state.mysteryBox.state = 'idle';
  state.mysteryBox.timer = 0;
  return alreadyOwned ? 'refilled' : 'taken';
}

export function tryBuyGrenadePack(state: GameState): 'bought' | 'full' | 'insufficient' {
  if (state.grenades >= CONFIG.GRENADE_MAX_COUNT) return 'full';
  if (state.doubloons < CONFIG.GRENADE_BUY_COST) return 'insufficient';
  state.doubloons -= CONFIG.GRENADE_BUY_COST;
  state.grenades = CONFIG.GRENADE_MAX_COUNT;
  return 'bought';
}

export function tryBuyClaymorePack(state: GameState): 'bought' | 'full' | 'insufficient' {
  if (state.claymores >= CONFIG.CLAYMORE_MAX_COUNT) return 'full';
  if (state.doubloons < CONFIG.CLAYMORE_BUY_COST) return 'insufficient';
  state.doubloons -= CONFIG.CLAYMORE_BUY_COST;
  state.claymores = CONFIG.CLAYMORE_MAX_COUNT;
  return 'bought';
}

export function tryConsumeGrenade(state: GameState): boolean {
  if (state.phase !== 'playing' || state.grenades <= 0) return false;
  state.grenades -= 1;
  return true;
}

export function tryConsumeClaymore(state: GameState): boolean {
  if (state.phase !== 'playing' || state.claymores <= 0) return false;
  state.claymores -= 1;
  return true;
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
      if (px < cb.maxX + 0.5) {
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
  lookSensitivity: number,
  adsSensitivityScale = 0.53
): { dYaw: number; dPitch: number } {
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
    return { dYaw: 0, dPitch: 0 };
  }
  const clampedX = Math.max(-120, Math.min(120, deltaX));
  const clampedY = Math.max(-120, Math.min(120, deltaY));
  const speed = Math.hypot(clampedX, clampedY);
  // Gentle velocity acceleration: slow drags stay surgical, quick flicks turn swiftly
  const accel = 1 + Math.min(0.85, speed * 0.018);
  const clampedAdsScale = Math.max(0.15, Math.min(1.0, adsSensitivityScale));
  const baseSens = isAds ? 0.0068 * clampedAdsScale : 0.0068;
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
  barricadeMax = 6,
  mercenaryMode: MercenaryHudMode = 'inactive',
  sniperAutoUnscope = false,
  autoSteadyScope = false,
  gamepadEnabled = true,
  gamepadConnected = false,
  gamepadName: string | null = null,
  gamepadDeadzone = 0.12,
  showTouchControls: boolean = controlMode === 'touch',
  isSprinting = false,
  gamepadAdsMode: 'hold' | 'toggle' = 'hold',
  gamepadCrouchMode: 'toggle' | 'hold' = 'toggle',
  gamepadAdsSensScale = 0.65,
  pierGateDistM = 0,
  pierGateBearingDeg = 0
): HudSnapshot {
  const isPaP = Boolean(state.papWeapons[state.activeWeapon]);
  const spec = getEffectiveWeaponSpec(state.activeWeapon, isPaP);
  const activeReloadDur = state.reloadDuration > 0 ? state.reloadDuration : spec.reloadTimeS;
  const reloadProgress =
    state.isReloading && activeReloadDur > 0
      ? Math.max(0, Math.min(1, 1 - state.reloadTimer / activeReloadDur))
      : 0;
  const reloadStep = Math.round(reloadProgress * 20) / 20;
  const damageStep = Math.round(state.damageFlash * 10) / 10;
  const pierGateHintVisible = !state.pierUnlocked && state.doubloons >= CONFIG.PIER_GATE_COST;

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
      rifle: { ...state.weaponAmmo.rifle },
      shotgun: { ...state.weaponAmmo.shotgun },
      lmg: { ...state.weaponAmmo.lmg },
      sniper: { ...state.weaponAmmo.sniper },
      raygun: { ...state.weaponAmmo.raygun },
      lavalauncher: { ...state.weaponAmmo.lavalauncher },
      chaingun: { ...state.weaponAmmo.chaingun },
      cutlass_carbine: { ...state.weaponAmmo.cutlass_carbine },
      trench_auto: { ...state.weaponAmmo.trench_auto },
      harpoon_rail: { ...state.weaponAmmo.harpoon_rail },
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
    waveBanner:
      state.waveBannerTimer > 0
        ? state.isCursedTideWave
          ? `CURSED TIDE — WAVE ${state.wave}`
          : `HIGH TIDE — WAVE ${state.wave}`
        : null,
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
    grenades: state.grenades,
    maxGrenades: CONFIG.GRENADE_MAX_COUNT,
    claymores: state.claymores,
    maxClaymores: CONFIG.CLAYMORE_MAX_COUNT,
    mysteryBoxState: state.mysteryBox.state,
    mysteryBoxWeaponName:
      state.mysteryBox.state === 'ready' ? WEAPONS[state.mysteryBox.rolledWeaponId].name : null,
    mercenaryHired: state.mercenaryHired,
    mercenaryMode: state.mercenaryHired ? mercenaryMode : 'inactive',
    mercenaryKills: state.mercenaryKills,
    sniperAutoUnscope,
    autoSteadyScope,
    gamepadEnabled,
    gamepadConnected,
    gamepadName,
    gamepadDeadzone,
    showTouchControls,
    isSprinting,
    scoreboardVisible: state.scoreboardVisible,
    gamepadAdsMode,
    gamepadCrouchMode,
    gamepadAdsSensScale,
    overdriveCharge: Math.round(state.overdriveCharge),
    overdriveActive: state.overdriveTimer > 0,
    overdriveTimeLeft: Math.ceil(state.overdriveTimer),
    doublePointsTimeLeft: Math.ceil(state.doublePointsTimer),
    instaKillTimeLeft: Math.ceil(state.instaKillTimer),
    powerUpBanner: state.powerUpBannerTimer > 0 ? state.powerUpBannerText : null,
    streakBadge: state.streakBadgeTimer > 0 ? state.streakBadgeText : null,
    ownedPerks: { ...state.ownedPerks },
    activeWeaponIsPaP: isPaP,
    activeWeaponName: isPaP ? PAP_NAMES[state.activeWeapon] : spec.name,
    activeWeaponMagSize: spec.magSize,
    reloadCancelRatio: spec.reloadCancelRatio,
    isCursedTideWave: state.isCursedTideWave,
    pierGateHintVisible,
    pierGateDistM: Math.round(pierGateDistM),
    pierGateBearingDeg: Math.round(pierGateBearingDeg / 5) * 5,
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
    a.barricadeMax === b.barricadeMax &&
    a.grenades === b.grenades &&
    a.claymores === b.claymores &&
    a.mysteryBoxState === b.mysteryBoxState &&
    a.mysteryBoxWeaponName === b.mysteryBoxWeaponName &&
    a.mercenaryHired === b.mercenaryHired &&
    a.mercenaryMode === b.mercenaryMode &&
    a.mercenaryKills === b.mercenaryKills &&
    a.sniperAutoUnscope === b.sniperAutoUnscope &&
    a.autoSteadyScope === b.autoSteadyScope &&
    a.gamepadEnabled === b.gamepadEnabled &&
    a.gamepadConnected === b.gamepadConnected &&
    a.gamepadName === b.gamepadName &&
    a.gamepadDeadzone === b.gamepadDeadzone &&
    a.showTouchControls === b.showTouchControls &&
    a.isSprinting === b.isSprinting &&
    a.scoreboardVisible === b.scoreboardVisible &&
    a.gamepadAdsMode === b.gamepadAdsMode &&
    a.gamepadCrouchMode === b.gamepadCrouchMode &&
    a.gamepadAdsSensScale === b.gamepadAdsSensScale &&
    a.overdriveCharge === b.overdriveCharge &&
    a.overdriveActive === b.overdriveActive &&
    a.overdriveTimeLeft === b.overdriveTimeLeft &&
    a.doublePointsTimeLeft === b.doublePointsTimeLeft &&
    a.instaKillTimeLeft === b.instaKillTimeLeft &&
    a.powerUpBanner === b.powerUpBanner &&
    a.streakBadge === b.streakBadge &&
    a.ownedPerks.juggernog === b.ownedPerks.juggernog &&
    a.ownedPerks.speed_cola === b.ownedPerks.speed_cola &&
    a.ownedPerks.double_tap === b.ownedPerks.double_tap &&
    a.ownedPerks.stamin_up === b.ownedPerks.stamin_up &&
    a.ownedPerks.quick_revive === b.ownedPerks.quick_revive &&
    a.activeWeaponIsPaP === b.activeWeaponIsPaP &&
    a.activeWeaponName === b.activeWeaponName &&
    a.activeWeaponMagSize === b.activeWeaponMagSize &&
    a.reloadCancelRatio === b.reloadCancelRatio &&
    a.isCursedTideWave === b.isCursedTideWave &&
    a.pierGateHintVisible === b.pierGateHintVisible &&
    a.pierGateDistM === b.pierGateDistM &&
    a.pierGateBearingDeg === b.pierGateBearingDeg
  );
}

export const DESKTOP_MOUSE_MAX_DELTA = 120;
export const DESKTOP_PITCH_LIMIT_RAD = 1.35;

export function clampLookPitch(pitch: number, limit = DESKTOP_PITCH_LIMIT_RAD): number {
  return Math.max(-limit, Math.min(limit, pitch));
}

export interface MousePointerTrackState {
  lastClientX: number | null;
  lastClientY: number | null;
}

export interface MouseAimDeltaResult {
  dx: number;
  dy: number;
  applied: boolean;
}

/**
 * Picks the initial control mode cleanly so touchscreen laptops with a fine mouse
 * pointer default to desktop mouse aiming, while phones/tablets and ?touch=1 use touch.
 */
export function resolveInitialControlMode(
  forceTouchParam: boolean,
  hasTouchCapability: boolean,
  hasCoarsePointer: boolean
): ControlMode {
  if (forceTouchParam) return 'touch';
  if (hasTouchCapability && hasCoarsePointer) return 'touch';
  return 'desktop';
}

/**
 * Computes clamped camera-look deltas for both Pointer Lock and unlocked/drag mouse
 * tracking, rejecting sudden spike deltas (> maxJump, default 120px) to eliminate
 * 180-degree camera snaps on lock or alt-tab.
 */
export function computeDesktopMouseAimDelta(
  tracker: MousePointerTrackState,
  isPointerLocked: boolean,
  movementX: number,
  movementY: number,
  clientX: number,
  clientY: number,
  maxStep = DESKTOP_MOUSE_MAX_DELTA,
  maxJump = DESKTOP_MOUSE_MAX_DELTA,
  out: MouseAimDeltaResult = { dx: 0, dy: 0, applied: false }
): MouseAimDeltaResult {
  if (isPointerLocked) {
    tracker.lastClientX = null;
    tracker.lastClientY = null;
    if (
      !Number.isFinite(movementX) ||
      !Number.isFinite(movementY) ||
      Math.abs(movementX) > maxJump ||
      Math.abs(movementY) > maxJump
    ) {
      out.dx = 0;
      out.dy = 0;
      out.applied = false;
      return out;
    }
    out.dx = Math.max(-maxStep, Math.min(maxStep, movementX));
    out.dy = Math.max(-maxStep, Math.min(maxStep, movementY));
    out.applied = out.dx !== 0 || out.dy !== 0;
    return out;
  }

  const prevX = tracker.lastClientX;
  const prevY = tracker.lastClientY;
  tracker.lastClientX = clientX;
  tracker.lastClientY = clientY;

  if (prevX === null || prevY === null) {
    if (
      Number.isFinite(movementX) &&
      Number.isFinite(movementY) &&
      (movementX !== 0 || movementY !== 0) &&
      Math.abs(movementX) <= maxStep &&
      Math.abs(movementY) <= maxStep
    ) {
      out.dx = movementX;
      out.dy = movementY;
      out.applied = true;
      return out;
    }
    out.dx = 0;
    out.dy = 0;
    out.applied = false;
    return out;
  }

  const rawDx = clientX - prevX;
  const rawDy = clientY - prevY;
  if (
    !Number.isFinite(rawDx) ||
    !Number.isFinite(rawDy) ||
    Math.abs(rawDx) > maxJump ||
    Math.abs(rawDy) > maxJump
  ) {
    out.dx = 0;
    out.dy = 0;
    out.applied = false;
    return out;
  }

  out.dx = Math.max(-maxStep, Math.min(maxStep, rawDx));
  out.dy = Math.max(-maxStep, Math.min(maxStep, rawDy));
  out.applied = out.dx !== 0 || out.dy !== 0;
  return out;
}

