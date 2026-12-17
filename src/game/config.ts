export type WeaponId =
  | 'flintlock'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper'
  | 'raygun'
  | 'lavalauncher'
  | 'chaingun';

export type RombieArchetype = 'deckhand' | 'cutthroat' | 'quartermaster';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  role: string;
  damage: number;
  headshotMultiplier: number;
  fireRate: number; // rounds per second
  semiAuto: boolean;
  magSize: number;
  maxReserve: number; // -1 for infinite
  reloadTime: number; // seconds
  spreadHip: number; // radians
  spreadAds: number; // radians
  recoilKick: number;
  range: number;
  tracerColor: number;
  pellets?: number;
  pierceCount?: number;
  splashRadius?: number;
  splashDamage?: number;
  isLavaLauncher?: boolean;
  adsFov?: number;
  knockback?: number;
  fovPunch?: number;
}

export interface WindowCutout {
  axis: 'x' | 'z';
  minSpan: number;
  maxSpan: number;
  sillY: number;
  lintelY: number;
}

export interface RectObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'container' | 'crate' | 'debris' | 'railing' | 'perk' | 'armory';
  requiresPierUnlocked?: boolean;
  blocksUntilPierUnlocked?: boolean;
  color?: number;
  windowCutout?: WindowCutout;
}

export const CONFIG = {
  GAME_TITLE: 'Call of Booty: Rombies — Cursed Courtyard',
  MAX_PIXEL_RATIO: 1.5,
  MAX_PIXEL_RATIO_MOBILE: 1.25,
  JOYSTICK_MAX_RADIUS: 30,
  JOYSTICK_DEADZONE: 0.15,
  JOYSTICK_SPRINT_THRESHOLD: 0.8,
  MAX_ACTIVE_ROMBIES: 45,
  MAX_TRACERS: 60,
  MAX_SPARKS: 40,
  MAX_GRENADES: 4,
  MAX_CLAYMORES: 4,
  MAX_LAVA_PROJECTILES: 4,
  MAX_LAVA_POOLS: 6,
  AI_TICK_HZ: 15,
  AI_TICK_STEP: 1 / 15,
  MAX_ATTACK_TOKENS: 3,

  // Camera & Movement
  FOV_HIP: 75,
  FOV_ADS: 54,
  PLAYER_EYE_HEIGHT: 1.72,
  PLAYER_RADIUS: 0.55,
  PLAYER_SPEED_WALK: 6.4,
  PLAYER_SPEED_SPRINT: 9.8,
  PLAYER_SPEED_ADS: 4.1,
  PLAYER_JUMP_VELOCITY: 7.4,
  GRAVITY: 21.0,
  STAMINA_MAX: 100,
  STAMINA_DRAIN_PER_SEC: 28,
  STAMINA_REGEN_PER_SEC: 22,
  STAMINA_REGEN_DELAY: 0.65,
  PLAYER_MAX_HP: 100,
  PLAYER_HP_REGEN_DELAY: 4.0,
  PLAYER_HP_REGEN_PER_SEC: 16,

  // Economy & Melee
  REWARD_HIT: 10,
  REWARD_KILL_BODY: 60,
  REWARD_KILL_HEAD: 100,
  REWARD_KILL_MELEE: 130,
  SHOTGUN_MAX_HIT_POINT_TICKS: 2,
  HEADSHOT_MULTIPLIER: 2.5,
  MELEE_DAMAGE: 110,
  MELEE_RANGE: 2.45,
  MELEE_COOLDOWN: 0.55,
  MELEE_COS_HALF_ANGLE: 0.55,

  // Armory Hub Doors, Mystery Box & Grenade/Claymore Station
  ARMORY_DOOR_COST: 750,
  MYSTERY_BOX_COST: 950,
  MYSTERY_BOX_SPIN_TIME: 2.5,
  MYSTERY_BOX_EXPIRE_TIME: 10.0,
  GRENADE_BUY_COST: 250,
  GRENADE_START_COUNT: 2,
  GRENADE_MAX_COUNT: 4,
  GRENADE_FUSE_TIME: 2.2,
  GRENADE_BLAST_RADIUS: 4.8,
  GRENADE_BLAST_DAMAGE: 260,
  GRENADE_THROW_SPEED: 14.5,
  CLAYMORE_BUY_COST: 500,
  CLAYMORE_START_COUNT: 0,
  CLAYMORE_MAX_COUNT: 2,
  CLAYMORE_TRIGGER_RADIUS: 2.3,
  CLAYMORE_BLAST_RANGE: 4.6,
  CLAYMORE_BLAST_DAMAGE: 280,
  CLAYMORE_ARM_DELAY: 0.45,
  CLAYMORE_TRIGGER_COS: 0.35,
  LAVA_POOL_RADIUS: 2.75,
  LAVA_POOL_DURATION: 6.5,
  LAVA_POOL_DPS: 42,
  LAVA_DIRECT_DAMAGE: 115,
  LAVA_BLAST_RADIUS: 3.1,

  // Courtyard & Armory Interactables
  SMG_BUY_COST: 1000,
  SMG_AMMO_COST: 500,
  RIFLE_BUY_COST: 1500,
  SHOTGUN_BUY_COST: 1250,
  SNIPER_BUY_COST: 2200,
  AMMO_BOX_COST: 250,
  PIER_GATE_COST: 750,
  PERK_JUGG_COST: 2000,
  PERK_JUGG_MAX_HP: 160,
  INTERACT_RANGE: 3.4,
  ARMORY_INTERACT_RANGE: 2.5,

  WALL_BUY_POS: { x: -14.2, y: 1.15, z: 7.5 },
  PIER_GATE_POS: { x: 18.0, y: 1.2, z: 0.0 },
  PERK_JUGG_POS: { x: 12.6, y: 1.15, z: -2.0 },

  // Expanded Armory Starting Hub (16m × 12m × 4.2m tall)
  ARMORY_BOUNDS: { minX: -8.0, maxX: 8.0, minZ: -6.5, maxZ: 5.5, height: 4.2 },
  ARMORY_INTERIOR: { minX: -7.55, maxX: 7.55, minZ: -6.05, maxZ: 5.05 },
  ARMORY_DOORS: [
    { id: 0, label: 'South' as const, x: 0, z: 5.275, axis: 'x' as const, cost: 750 },
    { id: 1, label: 'East' as const, x: 7.775, z: -0.5, axis: 'z' as const, cost: 750 },
    { id: 2, label: 'North' as const, x: 0, z: -6.275, axis: 'x' as const, cost: 750 },
  ],
  ARMORY_MYSTERY_BOX_POS: { x: -6.8, y: 1.0, z: -0.5 },
  ARMORY_GRENADE_STATION_POS: { x: 6.8, y: 0.95, z: 2.8 },
  ARMORY_FRAG_SLOT_POS: { x: 6.8, y: 0.95, z: 2.2 },
  ARMORY_CLAYMORE_SLOT_POS: { x: 6.8, y: 0.95, z: 3.4 },
  ARMORY_RIFLE_POS: { x: -7.35, y: 1.45, z: -3.4 },
  ARMORY_SHOTGUN_POS: { x: 7.35, y: 1.45, z: -3.2 },
  ARMORY_SNIPER_POS: { x: 7.35, y: 1.45, z: -5.0 },
  ARMORY_AMMO_BOX_POS: { x: -6.8, y: 0.78, z: -5.3 },

  // Playable bounds (expanded West/North/South so 4m+ kiting lanes surround the 16m×12m Armory)
  COURTYARD_BOUNDS: { minX: -20.5, maxX: 17.5, minZ: -20.5, maxZ: 20.5 },
  PIER_BOUNDS: { minX: 17.5, maxX: 35.5, minZ: -6.5, maxZ: 6.5 },
  PIER_GATEWAY_Z: { minZ: -3.2, maxZ: 3.2 },

  // Spawn inside the center-back of the Armory facing South (+Z) toward the main Courtyard door
  PLAYER_SPAWN: { x: 0, z: -3.2, yaw: Math.PI },

  // Colors & Atmosphere
  COLORS: {
    SKY_FOG: 0x09131e,
    HEMI_SKY: 0x4b7096,
    HEMI_GROUND: 0x181c22,
    MOON_LIGHT: 0xcfe2ff,
    SEA_WATER: 0x081a28,
    COBBLE: 0x2c333b,
    PLANK: 0x4e3927,
    CONTAINER_RUST: 0x6e3124,
    CONTAINER_TEAL: 0x234c54,
    CRATE_WOOD: 0x735233,
    CURSED_EMERALD: 0x3ef0a0,
    GOLD_DOUBLOON: 0xf4be42,
    LANTERN_AMBER: 0xffa644,
    LAVA_ORANGE: 0xff5a1f,
  },
} as const;

export const MYSTERY_BOX_POOL: readonly WeaponId[] = [
  'smg',
  'rifle',
  'shotgun',
  'sniper',
  'raygun',
  'lavalauncher',
  'chaingun',
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  flintlock: {
    id: 'flintlock',
    name: 'Flintlock-1911',
    role: 'Semi-Auto Sidearm · High Precision',
    damage: 38,
    headshotMultiplier: CONFIG.HEADSHOT_MULTIPLIER,
    fireRate: 5.2,
    semiAuto: true,
    magSize: 8,
    maxReserve: -1, // infinite reserve
    reloadTime: 1.15,
    spreadHip: 0.014,
    spreadAds: 0.002,
    recoilKick: 0.055,
    range: 85,
    tracerColor: 0xffd175,
    adsFov: CONFIG.FOV_ADS,
    fovPunch: 0.7,
  },
  smg: {
    id: 'smg',
    name: 'Corsair SMG',
    role: 'Rapid-Fire Submachine Gun · Crowd Shredder',
    damage: 25,
    headshotMultiplier: CONFIG.HEADSHOT_MULTIPLIER,
    fireRate: 11.5,
    semiAuto: false,
    magSize: 30,
    maxReserve: 180,
    reloadTime: 1.45,
    spreadHip: 0.032,
    spreadAds: 0.008,
    recoilKick: 0.028,
    range: 75,
    tracerColor: 0x6bf7c5,
    adsFov: 54,
    fovPunch: 0.35,
  },
  rifle: {
    id: 'rifle',
    name: 'Corsair Assault Rifle',
    role: 'Full-Auto Carbine · Versatile Mid-Range',
    damage: 34,
    headshotMultiplier: CONFIG.HEADSHOT_MULTIPLIER,
    fireRate: 8.5,
    semiAuto: false,
    magSize: 30,
    maxReserve: 210,
    reloadTime: 1.6,
    spreadHip: 0.024,
    spreadAds: 0.0035,
    recoilKick: 0.038,
    range: 100,
    tracerColor: 0xf4d35e,
    adsFov: 48,
    fovPunch: 0.55,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Blunderbuss Shotgun',
    role: '6-Shell Pump Scattergun · Heavy Close Knockback',
    damage: 26,
    headshotMultiplier: 1.85,
    fireRate: 1.35,
    semiAuto: true,
    magSize: 6,
    maxReserve: 48,
    reloadTime: 1.85,
    spreadHip: 0.076,
    spreadAds: 0.046,
    recoilKick: 0.125,
    range: 34,
    tracerColor: 0xff8f44,
    pellets: 7,
    adsFov: 58,
    knockback: 4.8,
    fovPunch: 3.4,
  },
  sniper: {
    id: 'sniper',
    name: 'Kraken Sniper Rifle',
    role: 'Bolt-Action Marksman · 3-Target Piercing',
    damage: 115,
    headshotMultiplier: 3.0,
    fireRate: 1.0,
    semiAuto: true,
    magSize: 5,
    maxReserve: 35,
    reloadTime: 2.1,
    spreadHip: 0.042,
    spreadAds: 0.0008,
    recoilKick: 0.14,
    range: 140,
    tracerColor: 0x7cf8ff,
    pierceCount: 3,
    adsFov: 34,
    fovPunch: 2.4,
  },
  raygun: {
    id: 'raygun',
    name: 'Aether Ray Gun',
    role: 'Wonder Plasma Pistol · Splash Blast',
    damage: 135,
    headshotMultiplier: 2.2,
    fireRate: 3.4,
    semiAuto: true,
    magSize: 20,
    maxReserve: 120,
    reloadTime: 1.55,
    spreadHip: 0.012,
    spreadAds: 0.0025,
    recoilKick: 0.068,
    range: 90,
    tracerColor: 0x3ef0a0,
    splashRadius: 2.4,
    splashDamage: 85,
    adsFov: 52,
    knockback: 2.6,
    fovPunch: 1.4,
  },
  lavalauncher: {
    id: 'lavalauncher',
    name: 'Magma Mortar',
    role: 'Lava Launcher · Leaves Molten Pools',
    damage: CONFIG.LAVA_DIRECT_DAMAGE,
    headshotMultiplier: 1.5,
    fireRate: 1.1,
    semiAuto: true,
    magSize: 4,
    maxReserve: 24,
    reloadTime: 2.2,
    spreadHip: 0.018,
    spreadAds: 0.005,
    recoilKick: 0.135,
    range: 65,
    tracerColor: CONFIG.COLORS.LAVA_ORANGE,
    splashRadius: CONFIG.LAVA_BLAST_RADIUS,
    splashDamage: CONFIG.LAVA_DIRECT_DAMAGE,
    isLavaLauncher: true,
    adsFov: 56,
    knockback: 5.2,
    fovPunch: 3.0,
  },
  chaingun: {
    id: 'chaingun',
    name: 'Broadside Chaingun',
    role: 'Rotary Heavy Gatling · 80-Round Belt',
    damage: 28,
    headshotMultiplier: 2.0,
    fireRate: 14.0,
    semiAuto: false,
    magSize: 80,
    maxReserve: 320,
    reloadTime: 2.4,
    spreadHip: 0.036,
    spreadAds: 0.014,
    recoilKick: 0.022,
    range: 85,
    tracerColor: 0xffd54f,
    adsFov: 52,
    fovPunch: 0.3,
  },
};

export const ARENA_OBSTACLES: RectObstacle[] = [
  // West cargo container lane (leaves 4m+ clear walkway around expanded Armory)
  {
    id: 'container_west',
    minX: -16.8,
    maxX: -12.0,
    minZ: -5.5,
    maxZ: 3.5,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_RUST,
  },
  // North-East cargo container
  {
    id: 'container_ne',
    minX: 10.5,
    maxX: 16.0,
    minZ: -15.5,
    maxZ: -11.0,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_TEAL,
  },
  // South-East stacked crates
  {
    id: 'crates_se',
    minX: 10.5,
    maxX: 14.5,
    minZ: 8.5,
    maxZ: 12.2,
    height: 2.1,
    kind: 'crate',
  },
  // North harbor crate cluster (leaves 6m lane north of Armory)
  {
    id: 'crates_center_n',
    minX: -2.2,
    maxX: 2.2,
    minZ: -15.6,
    maxZ: -12.4,
    height: 1.9,
    kind: 'crate',
  },

  // === Expanded Armory Hub (16m × 12m × 4.2m tall, x: -8..8, z: -6.5..5.5) ===
  // West wall (solid behind Ammo Box, Rifle Rack & Mystery Box; firing window at SW end)
  {
    id: 'armory_wall_w',
    minX: -8.0,
    maxX: -7.55,
    minZ: -6.5,
    maxZ: 5.5,
    height: 4.2,
    kind: 'armory',
    windowCutout: { axis: 'z', minSpan: 1.6, maxSpan: 4.2, sillY: 1.15, lintelY: 2.35 },
  },
  // East wall North segment (solid behind Shotgun & Sniper racks, north of East Door z: -1.5..0.5)
  {
    id: 'armory_wall_en',
    minX: 7.55,
    maxX: 8.0,
    minZ: -6.5,
    maxZ: -1.5,
    height: 4.2,
    kind: 'armory',
  },
  // East wall South segment (solid behind Grenade/Claymore Station, south of East Door)
  {
    id: 'armory_wall_es',
    minX: 7.55,
    maxX: 8.0,
    minZ: 0.5,
    maxZ: 5.5,
    height: 4.2,
    kind: 'armory',
  },
  // South wall flanking South Door (x: -1.0..1.0)
  {
    id: 'armory_wall_sw',
    minX: -7.55,
    maxX: -1.0,
    minZ: 5.05,
    maxZ: 5.5,
    height: 4.2,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: -6.1, maxSpan: -2.3, sillY: 1.15, lintelY: 2.35 },
  },
  {
    id: 'armory_wall_se',
    minX: 1.0,
    maxX: 7.55,
    minZ: 5.05,
    maxZ: 5.5,
    height: 4.2,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: 2.3, maxSpan: 5.6, sillY: 1.15, lintelY: 2.35 },
  },
  // North wall flanking North Door (x: -1.0..1.0)
  {
    id: 'armory_wall_nw',
    minX: -7.55,
    maxX: -1.0,
    minZ: -6.5,
    maxZ: -6.05,
    height: 4.2,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: -5.2, maxSpan: -2.2, sillY: 1.15, lintelY: 2.35 },
  },
  {
    id: 'armory_wall_ne',
    minX: 1.0,
    maxX: 7.55,
    minZ: -6.5,
    maxZ: -6.05,
    height: 4.2,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: 2.2, maxSpan: 5.6, sillY: 1.15, lintelY: 2.35 },
  },
  // Armory Interior Stations (clean non-overlapping AABBs along side walls)
  {
    id: 'armory_ammo_crate',
    minX: -7.45,
    maxX: -6.2,
    minZ: -5.9,
    maxZ: -4.7,
    height: 0.78,
    kind: 'armory',
  },
  {
    id: 'armory_mystery_box',
    minX: -7.5,
    maxX: -6.15,
    minZ: -1.65,
    maxZ: 0.65,
    height: 1.02,
    kind: 'armory',
  },
  {
    id: 'armory_grenade_station',
    minX: 6.15,
    maxX: 7.5,
    minZ: 1.75,
    maxZ: 3.85,
    height: 0.96,
    kind: 'armory',
  },

  // Wall-Buy display crate stack (west-south lane)
  {
    id: 'crates_wallbuy',
    minX: -16.2,
    maxX: -13.2,
    minZ: 6.2,
    maxZ: 8.8,
    height: 2.1,
    kind: 'crate',
  },
  // South-West harbor barrels/crates
  {
    id: 'crates_sw',
    minX: -16.8,
    maxX: -13.6,
    minZ: 13.0,
    maxZ: 15.8,
    height: 1.6,
    kind: 'crate',
  },
  // East sea-wall north of pier gate
  {
    id: 'seawall_east_n',
    minX: 17.5,
    maxX: 18.6,
    minZ: -20.8,
    maxZ: -3.2,
    height: 1.8,
    kind: 'railing',
  },
  // East sea-wall south of pier gate
  {
    id: 'seawall_east_s',
    minX: 17.5,
    maxX: 18.6,
    minZ: 3.2,
    maxZ: 20.8,
    height: 1.8,
    kind: 'railing',
  },
  // Buyable Debris Gate blocking the Pier opening
  {
    id: 'pier_debris_gate',
    minX: 17.3,
    maxX: 18.8,
    minZ: -3.2,
    maxZ: 3.2,
    height: 2.4,
    kind: 'debris',
    blocksUntilPierUnlocked: true,
  },
  // Iron Kraken Rum Perk Machine (North-East courtyard lane)
  {
    id: 'perk_iron_kraken',
    minX: 12.0,
    maxX: 13.2,
    minZ: -2.6,
    maxZ: -1.4,
    height: 2.35,
    kind: 'perk',
  },
  // Pier extension cover crate (reachable once pier unlocks)
  {
    id: 'crates_pier',
    minX: 25.5,
    maxX: 28.5,
    minZ: -1.8,
    maxZ: 1.8,
    height: 1.9,
    kind: 'crate',
    requiresPierUnlocked: true,
  },
];

export interface SpawnPoint {
  x: number;
  z: number;
  requiresPier?: boolean;
}

export const ROMBIE_SPAWN_POINTS: SpawnPoint[] = [
  { x: -18.5, z: -18.5 },
  { x: 0.0, z: -18.8 },
  { x: 15.5, z: -18.5 },
  { x: -18.8, z: 0.0 },
  { x: -18.5, z: 18.5 },
  { x: 0.0, z: 18.8 },
  { x: 15.0, z: 18.2 },
  { x: 33.5, z: -4.2, requiresPier: true },
  { x: 33.5, z: 4.2, requiresPier: true },
];
