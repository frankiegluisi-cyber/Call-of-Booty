export type WeaponId = 'flintlock' | 'smg';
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
}

export interface RectObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'container' | 'crate' | 'debris' | 'railing' | 'perk';
  requiresPierUnlocked?: boolean;
  blocksUntilPierUnlocked?: boolean;
  color?: number;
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
  PLAYER_HP_REGEN_DELAY: 4.5,
  PLAYER_HP_REGEN_PER_SEC: 10,

  // Economy
  REWARD_HIT: 10,
  REWARD_KILL_BODY: 60,
  REWARD_KILL_HEAD: 100,
  HEADSHOT_MULTIPLIER: 2.5,

  // Interactables
  SMG_BUY_COST: 1000,
  SMG_AMMO_COST: 500,
  PIER_GATE_COST: 750,
  PERK_JUGG_COST: 2000,
  PERK_JUGG_MAX_HP: 160,
  INTERACT_RANGE: 3.4,

  WALL_BUY_POS: { x: -8.5, y: 1.15, z: 5.2 },
  PIER_GATE_POS: { x: 18.0, y: 1.2, z: 0.0 },
  PERK_JUGG_POS: { x: 11.8, y: 1.15, z: -2.0 },

  // Playable bounds
  COURTYARD_BOUNDS: { minX: -17.5, maxX: 17.5, minZ: -17.5, maxZ: 17.5 },
  PIER_BOUNDS: { minX: 17.5, maxX: 35.5, minZ: -6.5, maxZ: 6.5 },
  PIER_GATEWAY_Z: { minZ: -3.2, maxZ: 3.2 },

  PLAYER_SPAWN: { x: 0, z: 11.5, yaw: 0 },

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
  },
} as const;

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
  },
};

export const ARENA_OBSTACLES: RectObstacle[] = [
  // West cargo container lane (leaves open walkways around it)
  {
    id: 'container_west',
    minX: -12.5,
    maxX: -7.0,
    minZ: -6.5,
    maxZ: 3.5,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_RUST,
  },
  // North-East cargo container
  {
    id: 'container_ne',
    minX: 6.5,
    maxX: 13.5,
    minZ: -12.0,
    maxZ: -7.2,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_TEAL,
  },
  // South-East stacked crates
  {
    id: 'crates_se',
    minX: 6.5,
    maxX: 10.5,
    minZ: 5.0,
    maxZ: 9.0,
    height: 2.1,
    kind: 'crate',
  },
  // Central-North harbor capstan / crate cluster (great kiting pillar)
  {
    id: 'crates_center_n',
    minX: -2.2,
    maxX: 2.2,
    minZ: -6.8,
    maxZ: -3.4,
    height: 1.9,
    kind: 'crate',
  },
  // Wall-Buy display crate stack (west-south lane)
  {
    id: 'crates_wallbuy',
    minX: -10.5,
    maxX: -7.5,
    minZ: 4.0,
    maxZ: 6.6,
    height: 2.1,
    kind: 'crate',
  },
  // South-West harbor barrels/crates
  {
    id: 'crates_sw',
    minX: -13.0,
    maxX: -10.0,
    minZ: 10.5,
    maxZ: 13.2,
    height: 1.6,
    kind: 'crate',
  },
  // East sea-wall north of pier gate
  {
    id: 'seawall_east_n',
    minX: 17.5,
    maxX: 18.6,
    minZ: -18.0,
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
    maxZ: 18.0,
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
    minX: 11.2,
    maxX: 12.4,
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
  { x: -15.5, z: -15.5 },
  { x: 0.0, z: -16.0 },
  { x: 15.5, z: -15.5 },
  { x: -15.8, z: 0.0 },
  { x: -15.5, z: 15.5 },
  { x: 15.0, z: 14.5 },
  { x: 33.5, z: -4.2, requiresPier: true },
  { x: 33.5, z: 4.2, requiresPier: true },
];
