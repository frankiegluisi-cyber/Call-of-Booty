export type WeaponId =
  | 'flintlock'
  | 'smg'
  | 'rifle'
  | 'cutlass_carbine'
  | 'shotgun'
  | 'trench_auto'
  | 'lmg'
  | 'sniper'
  | 'raygun'
  | 'lavalauncher'
  | 'chaingun'
  | 'harpoon_rail';

export type FireMode = 'semi' | 'burst' | 'auto' | 'pump' | 'bolt';
export type ProjectileType = 'hitscan' | 'ballistic';

export type OpticAttachment = 'iron' | 'reflex' | 'holo' | 'acog' | 'sniper_scope';
export type BarrelAttachment =
  | 'standard'
  | 'muzzle_brake'
  | 'suppressor'
  | 'flared_bell'
  | 'heavy_fluted'
  | 'rotary';
export type MagAttachment = 'standard' | 'extended' | 'drum' | 'tube' | 'belt_box' | 'energy_cell';
export type StockAttachment = 'none' | 'wood_carbine' | 'skeleton' | 'heavy_polymer' | 'marksman';

export interface WeaponAttachmentSlots {
  optic: OpticAttachment;
  barrel: BarrelAttachment;
  mag: MagAttachment;
  stock: StockAttachment;
  foregrip?: boolean;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  role: string;
  weaponClass: 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'lmg' | 'sniper' | 'wonder';
  fireMode: FireMode;

  // Damage & Ballistics
  damage: number;
  headshotMult: number;
  limbMult: number;
  penetrationCount: number; // 1 standard, 3 collateral sniper, 0 splash/pellets
  penetrationFalloff: readonly number[]; // e.g. [1.0, 0.8, 0.6]
  falloffStartM: number;
  falloffEndM: number;
  minDamageMult: number;
  range: number;

  // Fire Rate & Ammo
  rpm: number;
  burstCount: number;
  magSize: number;
  maxReserve: number; // -1 = infinite
  reloadTimeS: number;
  reloadEmptyTimeS: number;
  reloadCancelRatio: number; // 0..1 fraction where magazine seats & reload counts complete

  // Spread & Bloom (degrees)
  pelletCount: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  moveSpreadMult: number;
  jumpSpreadMult: number;
  bloomPerShotDeg: number;
  maxBloomDeg: number;
  bloomDecayDegPerSec: number;

  // Recoil (degrees & meters)
  recoilPitchDeg: number;
  recoilYawRangeDeg: number;
  recoilKickZ: number;
  recoilRollDeg: number;
  recoilRecoveryRate: number;

  // Handling & ADS
  adsFov: number;
  adsTimeS: number;
  adsSensitivityScale: number;
  sprintToFireS: number;
  swapInTimeS: number;
  swapOutTimeS: number;
  hasScopeOverlay?: boolean;
  boltCycleTimeS?: number;

  // Projectile / FX
  projectileType: ProjectileType;
  projectileSpeed?: number; // m/s for ballistic projectiles
  projectileDrop?: number; // m/s^2 subtle drop for ballistic projectiles
  tracerColor: number;
  attachmentSlots: WeaponAttachmentSlots;
  isPackAPunched?: boolean;

  // Optional weapon specials
  splashRadius?: number;
  splashDamage?: number;
  isLavaLauncher?: boolean;
  knockback?: number;
  fovPunch?: number;

  // Derived compatibility aliases for existing callers/tests
  headshotMultiplier: number;
  fireRate: number; // rounds per second
  semiAuto: boolean;
  reloadTime: number;
  spreadHip: number; // radians
  spreadAds: number; // radians
  recoilKick: number;
  pellets: number;
  pierceCount: number;
}

const DEG_TO_RAD = Math.PI / 180;

type WeaponSpecSeed = Omit<
  WeaponSpec,
  | 'headshotMultiplier'
  | 'fireRate'
  | 'semiAuto'
  | 'reloadTime'
  | 'spreadHip'
  | 'spreadAds'
  | 'recoilKick'
  | 'pellets'
  | 'pierceCount'
>;

function createWeaponSpec(seed: WeaponSpecSeed): WeaponSpec {
  const semiAuto =
    seed.fireMode === 'semi' || seed.fireMode === 'pump' || seed.fireMode === 'bolt';
  return {
    ...seed,
    headshotMultiplier: seed.headshotMult,
    fireRate: seed.rpm / 60,
    semiAuto,
    reloadTime: seed.reloadTimeS,
    spreadHip: seed.hipSpreadDeg * DEG_TO_RAD,
    spreadAds: seed.adsSpreadDeg * DEG_TO_RAD,
    recoilKick: seed.recoilKickZ,
    pellets: seed.pelletCount,
    pierceCount: Math.max(1, seed.penetrationCount),
  };
}

export const ALL_WEAPONS: readonly WeaponId[] = [
  'flintlock',
  'smg',
  'rifle',
  'cutlass_carbine',
  'shotgun',
  'trench_auto',
  'lmg',
  'sniper',
  'raygun',
  'lavalauncher',
  'chaingun',
  'harpoon_rail',
];

export const MYSTERY_BOX_POOL: readonly WeaponId[] = [
  'smg',
  'rifle',
  'cutlass_carbine',
  'shotgun',
  'trench_auto',
  'lmg',
  'sniper',
  'raygun',
  'lavalauncher',
  'chaingun',
  'harpoon_rail',
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  flintlock: createWeaponSpec({
    id: 'flintlock',
    name: 'Flintlock-1911',
    shortName: 'FLINT',
    role: 'Semi-Auto Sidearm · Crisp Headshot Multiplier',
    weaponClass: 'pistol',
    fireMode: 'semi',
    damage: 40,
    headshotMult: 2.6,
    limbMult: 0.75,
    penetrationCount: 1,
    penetrationFalloff: [1.0],
    falloffStartM: 16,
    falloffEndM: 42,
    minDamageMult: 0.58,
    range: 85,
    rpm: 360,
    burstCount: 1,
    magSize: 8,
    maxReserve: -1, // infinite starter reserve
    reloadTimeS: 1.15,
    reloadEmptyTimeS: 1.38,
    reloadCancelRatio: 0.56,
    pelletCount: 1,
    hipSpreadDeg: 1.45,
    adsSpreadDeg: 0.14,
    moveSpreadMult: 1.32,
    jumpSpreadMult: 2.1,
    bloomPerShotDeg: 0.85,
    maxBloomDeg: 4.4,
    bloomDecayDegPerSec: 8.5,
    recoilPitchDeg: 2.35,
    recoilYawRangeDeg: 0.52,
    recoilKickZ: 0.058,
    recoilRollDeg: 0.85,
    recoilRecoveryRate: 16.5,
    adsFov: 56,
    adsTimeS: 0.16,
    adsSensitivityScale: 0.54,
    sprintToFireS: 0.11,
    swapInTimeS: 0.16,
    swapOutTimeS: 0.18,
    projectileType: 'hitscan',
    tracerColor: 0xffd175,
    attachmentSlots: {
      optic: 'iron',
      barrel: 'standard',
      mag: 'standard',
      stock: 'none',
    },
    fovPunch: 0.65,
    knockback: 0.9,
  }),

  smg: createWeaponSpec({
    id: 'smg',
    name: 'Corsair SMG',
    shortName: 'SMG',
    role: 'Rapid-Fire Submachine Gun · Reflex Sight',
    weaponClass: 'smg',
    fireMode: 'auto',
    damage: 27,
    headshotMult: 2.25,
    limbMult: 0.75,
    penetrationCount: 1,
    penetrationFalloff: [1.0],
    falloffStartM: 12,
    falloffEndM: 32,
    minDamageMult: 0.52,
    range: 75,
    rpm: 750,
    burstCount: 1,
    magSize: 30,
    maxReserve: 180,
    reloadTimeS: 1.45,
    reloadEmptyTimeS: 1.75,
    reloadCancelRatio: 0.66,
    pelletCount: 1,
    hipSpreadDeg: 2.35,
    adsSpreadDeg: 0.42,
    moveSpreadMult: 1.28,
    jumpSpreadMult: 2.25,
    bloomPerShotDeg: 0.52,
    maxBloomDeg: 5.6,
    bloomDecayDegPerSec: 11.0,
    recoilPitchDeg: 1.05,
    recoilYawRangeDeg: 0.62,
    recoilKickZ: 0.028,
    recoilRollDeg: 0.52,
    recoilRecoveryRate: 16.0,
    adsFov: 54,
    adsTimeS: 0.18,
    adsSensitivityScale: 0.52,
    sprintToFireS: 0.12,
    swapInTimeS: 0.26,
    swapOutTimeS: 0.2,
    projectileType: 'hitscan',
    tracerColor: 0x6bf7c5,
    attachmentSlots: {
      optic: 'reflex',
      barrel: 'suppressor',
      mag: 'drum',
      stock: 'skeleton',
      foregrip: true,
    },
    fovPunch: 0.35,
    knockback: 0.55,
  }),

  rifle: createWeaponSpec({
    id: 'rifle',
    name: 'Corsair Assault Rifle',
    shortName: 'RIFLE',
    role: 'Full-Auto Carbine · Holo Rail & Mid-Range Control',
    weaponClass: 'rifle',
    fireMode: 'auto',
    damage: 36,
    headshotMult: 2.5,
    limbMult: 0.75,
    penetrationCount: 1,
    penetrationFalloff: [1.0],
    falloffStartM: 22,
    falloffEndM: 54,
    minDamageMult: 0.66,
    range: 105,
    rpm: 560,
    burstCount: 1,
    magSize: 30,
    maxReserve: 210,
    reloadTimeS: 1.62,
    reloadEmptyTimeS: 1.98,
    reloadCancelRatio: 0.68,
    pelletCount: 1,
    hipSpreadDeg: 2.05,
    adsSpreadDeg: 0.22,
    moveSpreadMult: 1.42,
    jumpSpreadMult: 2.45,
    bloomPerShotDeg: 0.62,
    maxBloomDeg: 5.2,
    bloomDecayDegPerSec: 9.8,
    recoilPitchDeg: 1.48,
    recoilYawRangeDeg: 0.56,
    recoilKickZ: 0.038,
    recoilRollDeg: 0.7,
    recoilRecoveryRate: 14.5,
    adsFov: 48,
    adsTimeS: 0.22,
    adsSensitivityScale: 0.46,
    sprintToFireS: 0.18,
    swapInTimeS: 0.3,
    swapOutTimeS: 0.24,
    projectileType: 'hitscan',
    tracerColor: 0xf4d35e,
    attachmentSlots: {
      optic: 'holo',
      barrel: 'muzzle_brake',
      mag: 'extended',
      stock: 'wood_carbine',
      foregrip: true,
    },
    fovPunch: 0.55,
    knockback: 1.0,
  }),

  cutlass_carbine: createWeaponSpec({
    id: 'cutlass_carbine',
    name: 'Boarding Burst Carbine',
    shortName: 'CARBINE',
    role: '3-Round Burst Carbine · Precision Holo Rail',
    weaponClass: 'rifle',
    fireMode: 'burst',
    damage: 34,
    headshotMult: 2.4,
    limbMult: 0.75,
    penetrationCount: 1,
    penetrationFalloff: [1.0],
    falloffStartM: 24,
    falloffEndM: 52,
    minDamageMult: 0.62,
    range: 105,
    rpm: 680,
    burstCount: 3,
    magSize: 33,
    maxReserve: 231,
    reloadTimeS: 1.5,
    reloadEmptyTimeS: 1.85,
    reloadCancelRatio: 0.65,
    pelletCount: 1,
    hipSpreadDeg: 1.85,
    adsSpreadDeg: 0.16,
    moveSpreadMult: 1.35,
    jumpSpreadMult: 2.2,
    bloomPerShotDeg: 0.42,
    maxBloomDeg: 4.2,
    bloomDecayDegPerSec: 11.5,
    recoilPitchDeg: 1.08,
    recoilYawRangeDeg: 0.38,
    recoilKickZ: 0.036,
    recoilRollDeg: 0.48,
    recoilRecoveryRate: 15.8,
    adsFov: 49,
    adsTimeS: 0.19,
    adsSensitivityScale: 0.48,
    sprintToFireS: 0.16,
    swapInTimeS: 0.27,
    swapOutTimeS: 0.22,
    projectileType: 'hitscan',
    tracerColor: 0x9ef0ff,
    attachmentSlots: {
      optic: 'holo',
      barrel: 'muzzle_brake',
      mag: 'extended',
      stock: 'skeleton',
      foregrip: true,
    },
    fovPunch: 0.48,
    knockback: 0.95,
  }),

  shotgun: createWeaponSpec({
    id: 'shotgun',
    name: 'Blunderbuss Shotgun',
    shortName: 'SHOTGUN',
    role: '8-Pellet Pump Scattergun · Devastating Close Quarters',
    weaponClass: 'shotgun',
    fireMode: 'pump',
    damage: 25, // per pellet (200 close-range full blast)
    headshotMult: 1.85,
    limbMult: 0.75,
    penetrationCount: 0,
    penetrationFalloff: [1.0],
    falloffStartM: 6.5,
    falloffEndM: 14.0,
    minDamageMult: 0.24,
    range: 30,
    rpm: 78,
    burstCount: 1,
    magSize: 6,
    maxReserve: 48,
    reloadTimeS: 1.85,
    reloadEmptyTimeS: 2.2,
    reloadCancelRatio: 0.7,
    pelletCount: 8,
    hipSpreadDeg: 4.5,
    adsSpreadDeg: 2.75,
    moveSpreadMult: 1.18,
    jumpSpreadMult: 1.55,
    bloomPerShotDeg: 1.4,
    maxBloomDeg: 4.2,
    bloomDecayDegPerSec: 7.5,
    recoilPitchDeg: 5.5,
    recoilYawRangeDeg: 1.6,
    recoilKickZ: 0.12,
    recoilRollDeg: 2.5,
    recoilRecoveryRate: 11.2,
    adsFov: 58,
    adsTimeS: 0.22,
    adsSensitivityScale: 0.56,
    sprintToFireS: 0.17,
    swapInTimeS: 0.3,
    swapOutTimeS: 0.24,
    projectileType: 'hitscan',
    tracerColor: 0xff8f44,
    attachmentSlots: {
      optic: 'iron',
      barrel: 'flared_bell',
      mag: 'tube',
      stock: 'wood_carbine',
    },
    knockback: 5.2,
    fovPunch: 3.4,
  }),

  trench_auto: createWeaponSpec({
    id: 'trench_auto',
    name: 'Bilge Auto-Shotgun',
    shortName: 'AUTOSG',
    role: 'Full-Auto 6-Pellet Drum Shotgun · Corridor Sweeper',
    weaponClass: 'shotgun',
    fireMode: 'auto',
    damage: 19,
    headshotMult: 1.75,
    limbMult: 0.78,
    penetrationCount: 0,
    penetrationFalloff: [1.0],
    falloffStartM: 5.5,
    falloffEndM: 12.5,
    minDamageMult: 0.22,
    range: 28,
    rpm: 220,
    burstCount: 1,
    magSize: 10,
    maxReserve: 70,
    reloadTimeS: 2.1,
    reloadEmptyTimeS: 2.52,
    reloadCancelRatio: 0.68,
    pelletCount: 6,
    hipSpreadDeg: 4.9,
    adsSpreadDeg: 3.1,
    moveSpreadMult: 1.22,
    jumpSpreadMult: 1.7,
    bloomPerShotDeg: 1.25,
    maxBloomDeg: 5.4,
    bloomDecayDegPerSec: 9.2,
    recoilPitchDeg: 3.45,
    recoilYawRangeDeg: 1.15,
    recoilKickZ: 0.085,
    recoilRollDeg: 1.65,
    recoilRecoveryRate: 12.0,
    adsFov: 56,
    adsTimeS: 0.21,
    adsSensitivityScale: 0.55,
    sprintToFireS: 0.18,
    swapInTimeS: 0.29,
    swapOutTimeS: 0.24,
    projectileType: 'hitscan',
    tracerColor: 0xffaa55,
    attachmentSlots: {
      optic: 'iron',
      barrel: 'standard',
      mag: 'drum',
      stock: 'heavy_polymer',
      foregrip: true,
    },
    knockback: 3.8,
    fovPunch: 2.2,
  }),

  lmg: createWeaponSpec({
    id: 'lmg',
    name: 'Harbor Saw LMG',
    shortName: 'LMG',
    role: 'Belt-Fed Light Machine Gun · Sustained Suppression',
    weaponClass: 'lmg',
    fireMode: 'auto',
    damage: 38,
    headshotMult: 2.35,
    limbMult: 0.75,
    penetrationCount: 2,
    penetrationFalloff: [1.0, 0.72],
    falloffStartM: 24,
    falloffEndM: 60,
    minDamageMult: 0.72,
    range: 110,
    rpm: 620,
    burstCount: 1,
    magSize: 75,
    maxReserve: 300,
    reloadTimeS: 2.65,
    reloadEmptyTimeS: 3.15,
    reloadCancelRatio: 0.74,
    pelletCount: 1,
    hipSpreadDeg: 3.2,
    adsSpreadDeg: 0.36,
    moveSpreadMult: 1.55,
    jumpSpreadMult: 2.8,
    bloomPerShotDeg: 0.44,
    maxBloomDeg: 6.2,
    bloomDecayDegPerSec: 7.8,
    recoilPitchDeg: 1.62,
    recoilYawRangeDeg: 0.78,
    recoilKickZ: 0.044,
    recoilRollDeg: 0.92,
    recoilRecoveryRate: 12.6,
    adsFov: 44,
    adsTimeS: 0.32,
    adsSensitivityScale: 0.42,
    sprintToFireS: 0.27,
    swapInTimeS: 0.4,
    swapOutTimeS: 0.32,
    projectileType: 'hitscan',
    tracerColor: 0xffc857,
    attachmentSlots: {
      optic: 'acog',
      barrel: 'heavy_fluted',
      mag: 'belt_box',
      stock: 'heavy_polymer',
      foregrip: true,
    },
    fovPunch: 0.65,
    knockback: 1.25,
  }),

  sniper: createWeaponSpec({
    id: 'sniper',
    name: 'Kraken Sniper Rifle',
    shortName: 'SNIPER',
    role: 'Bolt-Action Marksman · 3-Target Collateral & Scope',
    weaponClass: 'sniper',
    fireMode: 'bolt',
    damage: 135,
    headshotMult: 3.2,
    limbMult: 0.75,
    penetrationCount: 3,
    penetrationFalloff: [1.0, 0.8, 0.6],
    falloffStartM: 55,
    falloffEndM: 120,
    minDamageMult: 0.85,
    range: 150,
    rpm: 56,
    burstCount: 1,
    magSize: 5,
    maxReserve: 35,
    reloadTimeS: 2.15,
    reloadEmptyTimeS: 2.55,
    reloadCancelRatio: 0.72,
    pelletCount: 1,
    hipSpreadDeg: 5.2,
    adsSpreadDeg: 0.04,
    moveSpreadMult: 1.75,
    jumpSpreadMult: 3.2,
    bloomPerShotDeg: 2.2,
    maxBloomDeg: 7.5,
    bloomDecayDegPerSec: 7.0,
    recoilPitchDeg: 6.0,
    recoilYawRangeDeg: 1.1,
    recoilKickZ: 0.138,
    recoilRollDeg: 2.7,
    recoilRecoveryRate: 9.8,
    adsFov: 24,
    adsTimeS: 0.23,
    adsSensitivityScale: 0.28,
    sprintToFireS: 0.28,
    swapInTimeS: 0.38,
    swapOutTimeS: 0.3,
    hasScopeOverlay: true,
    boltCycleTimeS: 0.78,
    projectileType: 'ballistic',
    projectileSpeed: 240,
    projectileDrop: 2.4,
    tracerColor: 0x7cf8ff,
    attachmentSlots: {
      optic: 'sniper_scope',
      barrel: 'muzzle_brake',
      mag: 'standard',
      stock: 'marksman',
    },
    knockback: 3.5,
    fovPunch: 2.4,
  }),

  raygun: createWeaponSpec({
    id: 'raygun',
    name: 'Aether Ray Gun',
    shortName: 'RAY GUN',
    role: 'Wonder Plasma Pistol · Explosive Splash Blast',
    weaponClass: 'wonder',
    fireMode: 'semi',
    damage: 145,
    headshotMult: 2.2,
    limbMult: 0.85,
    penetrationCount: 0,
    penetrationFalloff: [1.0],
    falloffStartM: 32,
    falloffEndM: 75,
    minDamageMult: 0.75,
    range: 95,
    rpm: 210,
    burstCount: 1,
    magSize: 20,
    maxReserve: 120,
    reloadTimeS: 1.55,
    reloadEmptyTimeS: 1.85,
    reloadCancelRatio: 0.66,
    pelletCount: 1,
    hipSpreadDeg: 1.15,
    adsSpreadDeg: 0.18,
    moveSpreadMult: 1.2,
    jumpSpreadMult: 1.8,
    bloomPerShotDeg: 0.65,
    maxBloomDeg: 3.4,
    bloomDecayDegPerSec: 10.0,
    recoilPitchDeg: 2.4,
    recoilYawRangeDeg: 0.6,
    recoilKickZ: 0.068,
    recoilRollDeg: 1.1,
    recoilRecoveryRate: 14.0,
    adsFov: 52,
    adsTimeS: 0.18,
    adsSensitivityScale: 0.52,
    sprintToFireS: 0.14,
    swapInTimeS: 0.25,
    swapOutTimeS: 0.2,
    projectileType: 'ballistic',
    projectileSpeed: 96,
    projectileDrop: 0.25,
    tracerColor: 0x3ef0a0,
    attachmentSlots: {
      optic: 'reflex',
      barrel: 'standard',
      mag: 'energy_cell',
      stock: 'none',
    },
    splashRadius: 2.4,
    splashDamage: 90,
    knockback: 2.8,
    fovPunch: 1.4,
  }),

  lavalauncher: createWeaponSpec({
    id: 'lavalauncher',
    name: 'Magma Mortar',
    shortName: 'MORTAR',
    role: 'Lava Launcher · Arcing Shells & Molten Pools',
    weaponClass: 'wonder',
    fireMode: 'semi',
    damage: 115,
    headshotMult: 1.5,
    limbMult: 0.9,
    penetrationCount: 0,
    penetrationFalloff: [1.0],
    falloffStartM: 35,
    falloffEndM: 65,
    minDamageMult: 0.85,
    range: 65,
    rpm: 68,
    burstCount: 1,
    magSize: 4,
    maxReserve: 24,
    reloadTimeS: 2.2,
    reloadEmptyTimeS: 2.55,
    reloadCancelRatio: 0.72,
    pelletCount: 1,
    hipSpreadDeg: 1.6,
    adsSpreadDeg: 0.45,
    moveSpreadMult: 1.25,
    jumpSpreadMult: 1.9,
    bloomPerShotDeg: 1.5,
    maxBloomDeg: 4.5,
    bloomDecayDegPerSec: 7.0,
    recoilPitchDeg: 5.4,
    recoilYawRangeDeg: 1.1,
    recoilKickZ: 0.135,
    recoilRollDeg: 2.2,
    recoilRecoveryRate: 9.5,
    adsFov: 56,
    adsTimeS: 0.26,
    adsSensitivityScale: 0.54,
    sprintToFireS: 0.24,
    swapInTimeS: 0.36,
    swapOutTimeS: 0.28,
    projectileType: 'ballistic',
    projectileSpeed: 21,
    projectileDrop: 14.5,
    tracerColor: 0xff5a1f,
    attachmentSlots: {
      optic: 'iron',
      barrel: 'heavy_fluted',
      mag: 'tube',
      stock: 'heavy_polymer',
    },
    splashRadius: 3.1,
    splashDamage: 115,
    isLavaLauncher: true,
    knockback: 5.2,
    fovPunch: 3.0,
  }),

  chaingun: createWeaponSpec({
    id: 'chaingun',
    name: 'Broadside Chaingun',
    shortName: 'CHAINGUN',
    role: 'Rotary Heavy Gatling · 80-Round Belt',
    weaponClass: 'wonder',
    fireMode: 'auto',
    damage: 30,
    headshotMult: 2.0,
    limbMult: 0.75,
    penetrationCount: 2,
    penetrationFalloff: [1.0, 0.7],
    falloffStartM: 18,
    falloffEndM: 48,
    minDamageMult: 0.62,
    range: 85,
    rpm: 840,
    burstCount: 1,
    magSize: 80,
    maxReserve: 320,
    reloadTimeS: 2.4,
    reloadEmptyTimeS: 2.85,
    reloadCancelRatio: 0.74,
    pelletCount: 1,
    hipSpreadDeg: 3.4,
    adsSpreadDeg: 1.15,
    moveSpreadMult: 1.45,
    jumpSpreadMult: 2.5,
    bloomPerShotDeg: 0.28,
    maxBloomDeg: 6.4,
    bloomDecayDegPerSec: 8.5,
    recoilPitchDeg: 0.95,
    recoilYawRangeDeg: 0.85,
    recoilKickZ: 0.024,
    recoilRollDeg: 0.65,
    recoilRecoveryRate: 13.5,
    adsFov: 52,
    adsTimeS: 0.3,
    adsSensitivityScale: 0.46,
    sprintToFireS: 0.28,
    swapInTimeS: 0.42,
    swapOutTimeS: 0.34,
    projectileType: 'hitscan',
    tracerColor: 0xffd54f,
    attachmentSlots: {
      optic: 'iron',
      barrel: 'rotary',
      mag: 'belt_box',
      stock: 'heavy_polymer',
    },
    fovPunch: 0.32,
    knockback: 0.85,
  }),

  harpoon_rail: createWeaponSpec({
    id: 'harpoon_rail',
    name: 'Abyssal Harpoon Gun',
    shortName: 'HARPOON',
    role: 'Ballistic Rail Harpoon · 4-Target Collateral Pierce',
    weaponClass: 'wonder',
    fireMode: 'semi',
    damage: 185,
    headshotMult: 2.8,
    limbMult: 0.85,
    penetrationCount: 4,
    penetrationFalloff: [1.0, 0.9, 0.8, 0.65],
    falloffStartM: 42,
    falloffEndM: 95,
    minDamageMult: 0.78,
    range: 130,
    rpm: 72,
    burstCount: 1,
    magSize: 4,
    maxReserve: 28,
    reloadTimeS: 1.9,
    reloadEmptyTimeS: 2.28,
    reloadCancelRatio: 0.68,
    pelletCount: 1,
    hipSpreadDeg: 2.6,
    adsSpreadDeg: 0.08,
    moveSpreadMult: 1.45,
    jumpSpreadMult: 2.3,
    bloomPerShotDeg: 1.6,
    maxBloomDeg: 5.0,
    bloomDecayDegPerSec: 8.5,
    recoilPitchDeg: 4.1,
    recoilYawRangeDeg: 0.85,
    recoilKickZ: 0.11,
    recoilRollDeg: 1.65,
    recoilRecoveryRate: 10.2,
    adsFov: 40,
    adsTimeS: 0.22,
    adsSensitivityScale: 0.42,
    sprintToFireS: 0.22,
    swapInTimeS: 0.33,
    swapOutTimeS: 0.27,
    projectileType: 'ballistic',
    projectileSpeed: 135,
    projectileDrop: 1.2,
    tracerColor: 0x38f9d7,
    attachmentSlots: {
      optic: 'acog',
      barrel: 'heavy_fluted',
      mag: 'energy_cell',
      stock: 'marksman',
    },
    knockback: 6.5,
    fovPunch: 2.8,
  }),
};

export const PAP_NAMES: Record<WeaponId, string> = {
  flintlock: 'Blackbeard’s Revenge',
  smg: 'Tempest Shredder X',
  rifle: 'Krakenbane Carbine',
  cutlass_carbine: "Kraken's Triple Fang",
  shotgun: 'Davy’s Broadside',
  trench_auto: 'Maelstrom Sweeper',
  lmg: 'Leviathan Rainmaker',
  sniper: 'Abyssal Rail-Kraken',
  raygun: 'Porter’s X2 Aether Ray',
  lavalauncher: 'Vesuvius Cataclysm',
  chaingun: 'Galleon Sweeper MK-II',
  harpoon_rail: 'Leviathan Skewer',
};

/**
 * Scales a base WeaponSpec into its Pack-a-Punched tier cleanly without mutating the base spec.
 */
export function getPackAPunchedSpec(baseSpec: WeaponSpec): WeaponSpec {
  if (baseSpec.isPackAPunched) return baseSpec;
  const scaledMag = Math.max(baseSpec.magSize + 2, Math.round(baseSpec.magSize * 1.75));
  const scaledReserve =
    baseSpec.maxReserve < 0 ? -1 : Math.round(baseSpec.maxReserve * 2.0);
  const scaledPen =
    baseSpec.penetrationCount > 0 ? baseSpec.penetrationCount + 1 : baseSpec.penetrationCount;
  const nextPenFalloff =
    scaledPen > baseSpec.penetrationFalloff.length
      ? [...baseSpec.penetrationFalloff, 0.55]
      : baseSpec.penetrationFalloff;

  return createWeaponSpec({
    ...baseSpec,
    name: PAP_NAMES[baseSpec.id] ?? `${baseSpec.name} PaP`,
    damage: Math.round(baseSpec.damage * 1.95),
    splashDamage:
      baseSpec.splashDamage !== undefined
        ? Math.round(baseSpec.splashDamage * 1.85)
        : undefined,
    rpm: Math.round(baseSpec.rpm * 1.12),
    magSize: scaledMag,
    maxReserve: scaledReserve,
    reloadTimeS: Number((baseSpec.reloadTimeS * 0.72).toFixed(2)),
    reloadEmptyTimeS: Number((baseSpec.reloadEmptyTimeS * 0.72).toFixed(2)),
    penetrationCount: scaledPen,
    penetrationFalloff: nextPenFalloff,
    recoilPitchDeg: Number((baseSpec.recoilPitchDeg * 0.85).toFixed(2)),
    tracerColor: 0xe040fb,
    isPackAPunched: true,
  });
}

/**
 * Precomputed zero-GC lookup table of Pack-a-Punched WeaponSpecs.
 * Base specs in WEAPONS are never mutated.
 */
export const PAP_WEAPONS: Record<WeaponId, WeaponSpec> = {
  flintlock: getPackAPunchedSpec(WEAPONS.flintlock),
  smg: getPackAPunchedSpec(WEAPONS.smg),
  rifle: getPackAPunchedSpec(WEAPONS.rifle),
  cutlass_carbine: getPackAPunchedSpec(WEAPONS.cutlass_carbine),
  shotgun: getPackAPunchedSpec(WEAPONS.shotgun),
  trench_auto: getPackAPunchedSpec(WEAPONS.trench_auto),
  lmg: getPackAPunchedSpec(WEAPONS.lmg),
  sniper: getPackAPunchedSpec(WEAPONS.sniper),
  raygun: getPackAPunchedSpec(WEAPONS.raygun),
  lavalauncher: getPackAPunchedSpec(WEAPONS.lavalauncher),
  chaingun: getPackAPunchedSpec(WEAPONS.chaingun),
  harpoon_rail: getPackAPunchedSpec(WEAPONS.harpoon_rail),
};

export function getEffectiveWeaponSpec(id: WeaponId, isPackAPunched?: boolean): WeaponSpec {
  return isPackAPunched ? PAP_WEAPONS[id] : WEAPONS[id];
}

/**
 * Smooth linear damage falloff multiplier in [spec.minDamageMult, 1.0].
 */
export function calculateDamageFalloff(spec: WeaponSpec, distanceM: number): number {
  if (distanceM <= spec.falloffStartM || spec.falloffEndM <= spec.falloffStartM) {
    return 1.0;
  }
  if (distanceM >= spec.falloffEndM) {
    return spec.minDamageMult;
  }
  const t = (distanceM - spec.falloffStartM) / (spec.falloffEndM - spec.falloffStartM);
  return 1.0 - t * (1.0 - spec.minDamageMult);
}

/**
 * Computes final shot damage factoring hit zone (head > body > limb), distance falloff,
 * and collateral penetration pass index (e.g. 100% -> 80% -> 60% for Sniper).
 */
export function calculateBallisticDamage(
  spec: WeaponSpec,
  zone: 'head' | 'body' | 'limb',
  distanceM: number,
  penetrationPassIndex = 0
): number {
  const zoneMult =
    zone === 'head' ? spec.headshotMult : zone === 'limb' ? spec.limbMult : 1.0;
  const distMult = calculateDamageFalloff(spec, distanceM);
  const falloffs = spec.penetrationFalloff;
  const penMult =
    penetrationPassIndex <= 0
      ? 1.0
      : falloffs[Math.min(penetrationPassIndex, falloffs.length - 1)] ?? 0.6;
  return Math.max(1, Math.round(spec.damage * zoneMult * distMult * penMult));
}

/**
 * Computes real-time spread cone half-angle in degrees from weapon stats, ADS blend,
 * current shot bloom, movement speed ratio, sprinting, and airborne state.
 */
export function calculateWeaponSpreadDeg(
  spec: WeaponSpec,
  adsAlpha: number,
  bloomDeg: number,
  moveSpeedRatio: number,
  isSprinting: boolean,
  isAirborne: boolean
): number {
  const clampedAds = adsAlpha < 0 ? 0 : adsAlpha > 1 ? 1 : adsAlpha;
  const clampedMove = moveSpeedRatio < 0 ? 0 : moveSpeedRatio > 1 ? 1 : moveSpeedRatio;
  const clampedBloom = bloomDeg < 0 ? 0 : bloomDeg > spec.maxBloomDeg ? spec.maxBloomDeg : bloomDeg;

  const baseSpread = spec.hipSpreadDeg + (spec.adsSpreadDeg - spec.hipSpreadDeg) * clampedAds;
  const adsPenaltyDamp = 1 - clampedAds * 0.72;
  const moveMult = isSprinting
    ? spec.moveSpreadMult * 1.25
    : 1 + (spec.moveSpreadMult - 1) * clampedMove;
  const jumpMult = isAirborne ? spec.jumpSpreadMult : 1.0;

  const total =
    baseSpread * (1 + (moveMult * jumpMult - 1) * adsPenaltyDamp) +
    clampedBloom * (1 - clampedAds * 0.65);

  const maxTotal = Math.max(spec.hipSpreadDeg * spec.jumpSpreadMult + spec.maxBloomDeg, 12.0);
  return Math.max(spec.adsSpreadDeg, Math.min(maxTotal, total));
}

export function calculateWeaponSpreadRad(
  spec: WeaponSpec,
  adsAlpha: number,
  bloomDeg: number,
  moveSpeedRatio: number,
  isSprinting: boolean,
  isAirborne: boolean
): number {
  return (
    calculateWeaponSpreadDeg(spec, adsAlpha, bloomDeg, moveSpeedRatio, isSprinting, isAirborne) *
    DEG_TO_RAD
  );
}

export const HOLD_BREATH_MAX_S = 3.5;
export const HOLD_BREATH_COOLDOWN_S = 2.8;
export const HOLD_BREATH_RECHARGE_RATE = 1.25; // seconds of stamina regained per second

export interface HoldBreathState {
  stamina: number;
  maxStamina: number;
  cooldown: number;
  isHolding: boolean;
  steadyFactor: number; // 0..1 smooth blend (1 = 85% sway reduction)
}

export function createHoldBreathState(): HoldBreathState {
  return {
    stamina: HOLD_BREATH_MAX_S,
    maxStamina: HOLD_BREATH_MAX_S,
    cooldown: 0,
    isHolding: false,
    steadyFactor: 0,
  };
}

export interface HoldBreathStepResult {
  steadyFactor: number;
  startedHold: boolean;
  endedHold: boolean;
  exhausted: boolean;
}

const _breathStepOut: HoldBreathStepResult = {
  steadyFactor: 0,
  startedHold: false,
  endedHold: false,
  exhausted: false,
};

/**
 * Zero-GC per-frame update for Sniper Hold-Breath / Steady Aim.
 * Reuses a module-level output object; callers must consume fields immediately.
 */
export function stepHoldBreath(
  state: HoldBreathState,
  dt: number,
  isScoped: boolean,
  wantsHold: boolean
): HoldBreathStepResult {
  const clampedDt = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
  const wasHolding = state.isHolding;
  let exhausted = false;

  if (state.cooldown > 0) {
    state.cooldown = Math.max(0, state.cooldown - clampedDt);
  }

  const canHold = isScoped && wantsHold && state.cooldown <= 0 && state.stamina > 0.01;
  if (canHold) {
    state.isHolding = true;
    state.stamina = Math.max(0, state.stamina - clampedDt);
    if (state.stamina <= 0.001) {
      state.stamina = 0;
      state.isHolding = false;
      state.cooldown = HOLD_BREATH_COOLDOWN_S;
      exhausted = true;
    }
  } else {
    state.isHolding = false;
    if (state.cooldown <= 0 && state.stamina < state.maxStamina) {
      state.stamina = Math.min(state.maxStamina, state.stamina + HOLD_BREATH_RECHARGE_RATE * clampedDt);
    }
  }

  const targetSteady = state.isHolding ? 1 : 0;
  const blendSpeed = state.isHolding ? 12 : 9;
  state.steadyFactor += (targetSteady - state.steadyFactor) * (1 - Math.exp(-blendSpeed * clampedDt));
  if (state.steadyFactor < 0.001 && targetSteady === 0) state.steadyFactor = 0;
  if (state.steadyFactor > 0.999 && targetSteady === 1) state.steadyFactor = 1;

  _breathStepOut.steadyFactor = state.steadyFactor;
  _breathStepOut.startedHold = !wasHolding && state.isHolding;
  _breathStepOut.endedHold = wasHolding && !state.isHolding;
  _breathStepOut.exhausted = exhausted;
  return _breathStepOut;
}

/**
 * Returns true when firing/swapping onto an empty magazine should trigger smart auto-reload.
 */
export function shouldAutoReloadWeapon(
  mag: number,
  reserve: number,
  isReloading: boolean
): boolean {
  return !isReloading && mag <= 0 && reserve !== 0;
}

/**
 * Resolves tap-swap target: prefers `lastWeapon` if still owned and distinct,
 * otherwise cycles forward to the next owned weapon.
 */
export function resolveLastWeaponSwapTarget(
  activeWeapon: WeaponId,
  lastWeapon: WeaponId | null,
  ownedWeapons: readonly WeaponId[]
): WeaponId | null {
  if (ownedWeapons.length <= 1) return null;
  if (lastWeapon && lastWeapon !== activeWeapon && ownedWeapons.includes(lastWeapon)) {
    return lastWeapon;
  }
  const idx = ownedWeapons.indexOf(activeWeapon);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % ownedWeapons.length;
  const candidate = ownedWeapons[nextIdx];
  return candidate !== activeWeapon ? candidate : null;
}

export interface WeaponRecoilImpulse {
  pitchVelRad: number;
  yawVelRad: number;
  rollVelRad: number;
  kickZ: number;
}

/**
 * Computes zero-GC class-aware camera recoil impulse with ADS damping and sustained fire heat.
 */
export function computeWeaponRecoilImpulse(
  spec: WeaponSpec,
  adsAlpha: number,
  sustainedHeat: number,
  yawRollRand = Math.random(),
  rollDirRand = Math.random(),
  out: WeaponRecoilImpulse = { pitchVelRad: 0, yawVelRad: 0, rollVelRad: 0, kickZ: 0 }
): WeaponRecoilImpulse {
  const clampedAds = adsAlpha < 0 ? 0 : adsAlpha > 1 ? 1 : adsAlpha;
  const clampedHeat = sustainedHeat < 0 ? 0 : sustainedHeat > 1 ? 1 : sustainedHeat;
  const adsRecoilScale = 1 - clampedAds * 0.44;
  const heatScale = 1 + clampedHeat * 0.28;
  const isHeavyPunch =
    spec.weaponClass === 'shotgun' ||
    spec.weaponClass === 'sniper' ||
    spec.weaponClass === 'pistol';
  const pitchSnapMult = isHeavyPunch ? 11.4 : 10.2;

  const pitchKickRad = spec.recoilPitchDeg * DEG_TO_RAD * adsRecoilScale * heatScale;
  const yawKickRad =
    (yawRollRand - 0.5) * 2 * spec.recoilYawRangeDeg * DEG_TO_RAD * adsRecoilScale * heatScale;
  const rollKickRad =
    (rollDirRand < 0.5 ? -1 : 1) * spec.recoilRollDeg * DEG_TO_RAD * adsRecoilScale;

  out.pitchVelRad = pitchKickRad * pitchSnapMult;
  out.yawVelRad = yawKickRad * 9.0;
  out.rollVelRad = rollKickRad * 11.5;
  out.kickZ = spec.recoilKickZ * adsRecoilScale;
  return out;
}
