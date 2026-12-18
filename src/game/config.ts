export {
  ALL_WEAPONS,
  MYSTERY_BOX_POOL,
  WEAPONS,
  getPackAPunchedSpec,
  type BarrelAttachment,
  type FireMode,
  type MagAttachment,
  type OpticAttachment,
  type ProjectileType,
  type StockAttachment,
  type WeaponAttachmentSlots,
  type WeaponId,
  type WeaponSpec,
} from './weapons';

export type RombieArchetype = 'deckhand' | 'cutthroat' | 'quartermaster';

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

  // Armory Hub Doors, Boarded Windows, Mystery Box & Grenade/Claymore Station
  ARMORY_DOOR_COST: 750,
  ARMORY_DOOR_AUTO_CLOSE_DELAY_S: 1.1,
  ARMORY_DOOR_SWING_DURATION_S: 0.45,
  WINDOW_MAX_BOARDS: 6,
  WINDOW_BOARD_RIP_S: 1.25,
  WINDOW_VAULT_DURATION_S: 0.85,
  PLAYER_WINDOW_REPAIR_S: 0.65,
  WINDOW_REPAIR_POINTS: 10,
  WINDOW_REPAIR_MAX_PAID_BOARDS_PER_WAVE: 12,
  MERC_WINDOW_REPAIR_S: 2.0,
  MERC_REPAIR_AWARDS_POINTS: false,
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
  MERC_COST: 1500,
  RIOT_DUO_COST: 1000,
  INTERACT_RANGE: 3.4,
  ARMORY_INTERACT_RANGE: 2.6,

  WALL_BUY_POS: { x: -16.0, y: 1.15, z: 7.5 },
  PIER_GATE_POS: { x: 18.0, y: 1.2, z: 0.0 },
  PERK_JUGG_POS: { x: 14.0, y: 1.15, z: -2.0 },

  // Expanded Armory Starting Hub (20m × 15m × 4.6m tall)
  ARMORY_BOUNDS: { minX: -10.0, maxX: 10.0, minZ: -8.0, maxZ: 7.0, height: 4.6 },
  ARMORY_INTERIOR: { minX: -9.55, maxX: 9.55, minZ: -7.55, maxZ: 6.55 },
  ARMORY_DOORS: [
    { id: 0, label: 'South' as const, x: 0, z: 6.775, axis: 'x' as const, cost: 750 },
  ],
  ARMORY_WINDOWS: [
    { id: 0, label: 'East' as const, x: 9.775, z: -0.5, axis: 'z' as const },
    { id: 1, label: 'North' as const, x: 0, z: -7.775, axis: 'x' as const },
  ],
  ARMORY_MYSTERY_BOX_POS: { x: -8.7, y: 1.0, z: -0.5 },
  ARMORY_GRENADE_STATION_POS: { x: 8.7, y: 0.95, z: 3.4 },
  ARMORY_FRAG_SLOT_POS: { x: 8.7, y: 0.95, z: 2.8 },
  ARMORY_CLAYMORE_SLOT_POS: { x: 8.7, y: 0.95, z: 4.0 },
  ARMORY_RIFLE_POS: { x: -9.35, y: 1.45, z: -4.1 },
  ARMORY_SHOTGUN_POS: { x: 9.35, y: 1.45, z: -3.6 },
  ARMORY_SNIPER_POS: { x: 9.35, y: 1.45, z: -5.8 },
  ARMORY_AMMO_BOX_POS: { x: -8.7, y: 0.78, z: -6.7 },
  ARMORY_MERC_KIOSK_POS: { x: 4.2, y: 0.95, z: -5.6 },
  ARMORY_RIOT_KIOSK_POS: { x: 1.85, y: 1.15, z: 7.12 },

  // Playable bounds (expanded West/North/South so generous 3.5m–6m kiting lanes surround the 20m×15m Armory)
  COURTYARD_BOUNDS: { minX: -22.5, maxX: 17.5, minZ: -22.5, maxZ: 22.5 },
  PIER_BOUNDS: { minX: 17.5, maxX: 35.5, minZ: -6.5, maxZ: 6.5 },
  PIER_GATEWAY_Z: { minZ: -3.2, maxZ: 3.2 },

  // Spawn in open South courtyard facing North (-Z, yaw = 0) toward South Armory Door
  PLAYER_SPAWN: { x: 0, z: 13.8, yaw: 0 },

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



export const ARENA_OBSTACLES: RectObstacle[] = [
  // West cargo container lane (leaves 3.8m+ clear walkway around expanded Armory)
  {
    id: 'container_west',
    minX: -18.5,
    maxX: -13.8,
    minZ: -5.5,
    maxZ: 3.5,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_RUST,
  },
  // North-East cargo container
  {
    id: 'container_ne',
    minX: 11.2,
    maxX: 16.4,
    minZ: -17.5,
    maxZ: -13.0,
    height: 3.1,
    kind: 'container',
    color: CONFIG.COLORS.CONTAINER_TEAL,
  },
  // South-East stacked crates
  {
    id: 'crates_se',
    minX: 11.2,
    maxX: 15.2,
    minZ: 10.5,
    maxZ: 14.2,
    height: 2.1,
    kind: 'crate',
  },
  // North harbor crate cluster (leaves 6m lane north of Armory)
  {
    id: 'crates_center_n',
    minX: -2.2,
    maxX: 2.2,
    minZ: -17.2,
    maxZ: -14.0,
    height: 1.9,
    kind: 'crate',
  },

  // === Expanded Armory Hub (20m × 15m × 4.6m tall, x: -10..10, z: -8..7) ===
  // West wall (solid behind Ammo Box, Rifle Rack & Mystery Box; firing window at SW end)
  {
    id: 'armory_wall_w',
    minX: -10.0,
    maxX: -9.55,
    minZ: -8.0,
    maxZ: 7.0,
    height: 4.6,
    kind: 'armory',
    windowCutout: { axis: 'z', minSpan: 2.0, maxSpan: 5.0, sillY: 1.15, lintelY: 2.35 },
  },
  // East wall North segment (solid behind Shotgun & Sniper racks, north of East Window z: -1.5..0.5)
  {
    id: 'armory_wall_en',
    minX: 9.55,
    maxX: 10.0,
    minZ: -8.0,
    maxZ: -1.5,
    height: 4.6,
    kind: 'armory',
  },
  // East wall South segment (solid behind Grenade/Claymore Station, south of East Window)
  {
    id: 'armory_wall_es',
    minX: 9.55,
    maxX: 10.0,
    minZ: 0.5,
    maxZ: 7.0,
    height: 4.6,
    kind: 'armory',
  },
  // South wall flanking South Door (x: -1.0..1.0)
  {
    id: 'armory_wall_sw',
    minX: -9.55,
    maxX: -1.0,
    minZ: 6.55,
    maxZ: 7.0,
    height: 4.6,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: -7.4, maxSpan: -2.6, sillY: 1.15, lintelY: 2.35 },
  },
  {
    id: 'armory_wall_se',
    minX: 1.0,
    maxX: 9.55,
    minZ: 6.55,
    maxZ: 7.0,
    height: 4.6,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: 2.8, maxSpan: 7.2, sillY: 1.15, lintelY: 2.35 },
  },
  // North wall flanking North Window (x: -1.0..1.0)
  {
    id: 'armory_wall_nw',
    minX: -9.55,
    maxX: -1.0,
    minZ: -8.0,
    maxZ: -7.55,
    height: 4.6,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: -6.8, maxSpan: -2.6, sillY: 1.15, lintelY: 2.35 },
  },
  {
    id: 'armory_wall_ne',
    minX: 1.0,
    maxX: 9.55,
    minZ: -8.0,
    maxZ: -7.55,
    height: 4.6,
    kind: 'armory',
    windowCutout: { axis: 'x', minSpan: 2.6, maxSpan: 6.8, sillY: 1.15, lintelY: 2.35 },
  },
  // Armory Interior Stations (clean non-overlapping AABBs along perimeter walls)
  {
    id: 'armory_ammo_crate',
    minX: -9.4,
    maxX: -8.05,
    minZ: -7.35,
    maxZ: -6.05,
    height: 0.78,
    kind: 'armory',
  },
  {
    id: 'armory_mystery_box',
    minX: -9.45,
    maxX: -8.05,
    minZ: -1.7,
    maxZ: 0.7,
    height: 1.02,
    kind: 'armory',
  },
  {
    id: 'armory_grenade_station',
    minX: 8.05,
    maxX: 9.45,
    minZ: 2.3,
    maxZ: 4.5,
    height: 0.96,
    kind: 'armory',
  },
  {
    id: 'armory_merc_kiosk',
    minX: 3.65,
    maxX: 4.75,
    minZ: -6.05,
    maxZ: -5.15,
    height: 1.02,
    kind: 'armory',
  },

  // Wall-Buy display crate stack (west-south lane)
  {
    id: 'crates_wallbuy',
    minX: -18.0,
    maxX: -15.0,
    minZ: 6.2,
    maxZ: 8.8,
    height: 2.1,
    kind: 'crate',
  },
  // South-West harbor barrels/crates
  {
    id: 'crates_sw',
    minX: -18.2,
    maxX: -15.0,
    minZ: 14.2,
    maxZ: 17.0,
    height: 1.6,
    kind: 'crate',
  },
  // East sea-wall north of pier gate
  {
    id: 'seawall_east_n',
    minX: 17.5,
    maxX: 18.6,
    minZ: -22.8,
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
    maxZ: 22.8,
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
  // Iron Kraken Rum Perk Machine (North-East courtyard lane, 3.4m clear of East Armory wall)
  {
    id: 'perk_iron_kraken',
    minX: 13.4,
    maxX: 14.6,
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
  { x: -20.2, z: -20.2 },
  { x: 0.0, z: -20.5 },
  { x: 15.5, z: -20.2 },
  { x: -20.5, z: 0.0 },
  { x: -20.2, z: 20.2 },
  { x: 0.0, z: 20.5 },
  { x: 15.0, z: 20.0 },
  { x: 33.5, z: -4.2, requiresPier: true },
  { x: 33.5, z: 4.2, requiresPier: true },
];
