import type { RectObstacle } from './config';

export type PerkId =
  | 'quick_revive'
  | 'speed_cola'
  | 'double_tap'
  | 'juggernog'
  | 'stamin_up';

export type PerkRoomId = 'armory' | 'powder_magazine' | 'harbor_morgue';

export interface PerkSpec {
  id: PerkId;
  name: string;
  shortLabel: string;
  effectSummary: string;
  cost: number;
  color: number;
  accentColor: number;
  accentCss: string;
  bgCss: string;
  position: { readonly x: number; readonly y: number; readonly z: number };
  facingYaw: number;
  room: PerkRoomId;
}

export type OwnedPerksMap = Record<PerkId, boolean>;

export interface PerkModifiers {
  maxHp: number;
  reloadTimeMultiplier: number;
  fireRateMultiplier: number;
  moveSpeedMultiplier: number;
  hasQuickRevive: boolean;
}

export interface PerkPurchaseState {
  doubloons: number;
  hp: number;
  maxHp: number;
  hasIronKraken: boolean;
  ownedPerks?: OwnedPerksMap;
}

export const PERK_BASE_MAX_HP = 100;
export const PERK_JUGG_MAX_HP = 160;
export const PERK_FOOTPRINT_HALF_W = 0.6;
export const PERK_FOOTPRINT_HALF_D = 0.5;
export const PERK_MACHINE_HEIGHT = 2.35;

export const ALL_PERK_IDS: readonly PerkId[] = [
  'quick_revive',
  'speed_cola',
  'double_tap',
  'juggernog',
  'stamin_up',
];

export const PERK_SPECS: Readonly<Record<PerkId, PerkSpec>> = {
  quick_revive: {
    id: 'quick_revive',
    name: "Siren's Draft",
    shortLabel: 'Quick Revive',
    effectSummary: 'SECOND WIND',
    cost: 500,
    color: 0x4ce8ff,
    accentColor: 0x166d8c,
    accentCss: '#4ce8ff',
    bgCss: '#091f2a',
    position: { x: -4.2, y: 1.15, z: -6.65 },
    facingYaw: 0,
    room: 'armory',
  },
  speed_cola: {
    id: 'speed_cola',
    name: 'Gale-Force Grogg',
    shortLabel: 'Speed Cola',
    effectSummary: 'FAST RELOAD',
    cost: 3000,
    color: 0x2ee68a,
    accentColor: 0x176e46,
    accentCss: '#2ee68a',
    bgCss: '#0b2218',
    position: { x: -12.2, y: 1.15, z: -4.7 },
    facingYaw: 0,
    room: 'powder_magazine',
  },
  double_tap: {
    id: 'double_tap',
    name: 'Twin-Flint Tonic',
    shortLabel: 'Double Tap',
    effectSummary: 'RAPID FIRE',
    cost: 2000,
    color: 0xffa833,
    accentColor: 0x8a4d12,
    accentCss: '#ffa833',
    bgCss: '#241608',
    position: { x: -22.2, y: 1.15, z: 4.6 },
    facingYaw: Math.PI,
    room: 'powder_magazine',
  },
  juggernog: {
    id: 'juggernog',
    name: 'Iron Kraken Rum',
    shortLabel: 'Juggernog',
    effectSummary: `MAX HP -> ${PERK_JUGG_MAX_HP}`,
    cost: 2500,
    color: 0xff4d5a,
    accentColor: 0xa11d2d,
    accentCss: '#ff6b6b',
    bgCss: '#24080d',
    position: { x: 22.1, y: 1.15, z: -4.6 },
    facingYaw: 0,
    room: 'harbor_morgue',
  },
  stamin_up: {
    id: 'stamin_up',
    name: 'Tradewind Rum',
    shortLabel: 'Stamin-Up',
    effectSummary: 'SWIFT STRIDE',
    cost: 2000,
    color: 0xffd84d,
    accentColor: 0x8f7114,
    accentCss: '#ffd84d',
    bgCss: '#231c08',
    position: { x: 12.0, y: 1.15, z: 4.6 },
    facingYaw: Math.PI,
    room: 'harbor_morgue',
  },
};

export const PERK_LIST: readonly PerkSpec[] = ALL_PERK_IDS.map((id) => PERK_SPECS[id]);

export function createInitialOwnedPerks(): OwnedPerksMap {
  return {
    quick_revive: false,
    speed_cola: false,
    double_tap: false,
    juggernog: false,
    stamin_up: false,
  };
}

export function isPerkOwned(state: Pick<PerkPurchaseState, 'hasIronKraken' | 'ownedPerks'>, id: PerkId): boolean {
  if (state.ownedPerks) {
    return Boolean(state.ownedPerks[id]);
  }
  return id === 'juggernog' ? state.hasIronKraken : false;
}

export function getOwnedPerkCount(state: Pick<PerkPurchaseState, 'hasIronKraken' | 'ownedPerks'>): number {
  let count = 0;
  for (let i = 0; i < ALL_PERK_IDS.length; i++) {
    if (isPerkOwned(state, ALL_PERK_IDS[i])) count++;
  }
  return count;
}

/**
 * Clean Stage 2 effect hooks: Juggernog maxHp is active in Stage 1,
 * while the remaining 4 perks expose deterministic modifiers ready for Stage 2 gameplay wiring.
 */
export function getPerkModifiers(
  state: Pick<PerkPurchaseState, 'hasIronKraken' | 'ownedPerks'>
): PerkModifiers {
  const hasJugg = isPerkOwned(state, 'juggernog');
  const hasSpeed = isPerkOwned(state, 'speed_cola');
  const hasDoubleTap = isPerkOwned(state, 'double_tap');
  const hasStaminUp = isPerkOwned(state, 'stamin_up');
  const hasQuickRevive = isPerkOwned(state, 'quick_revive');

  return {
    maxHp: hasJugg ? PERK_JUGG_MAX_HP : PERK_BASE_MAX_HP,
    reloadTimeMultiplier: hasSpeed ? 0.65 : 1.0,
    fireRateMultiplier: hasDoubleTap ? 1.33 : 1.0,
    moveSpeedMultiplier: hasStaminUp ? 1.15 : 1.0,
    hasQuickRevive,
  };
}

export function applyPerkOnPurchase(state: PerkPurchaseState, perkId: PerkId): void {
  if (perkId === 'juggernog') {
    state.hasIronKraken = true;
    state.maxHp = PERK_JUGG_MAX_HP;
    state.hp = PERK_JUGG_MAX_HP;
  }
  // Stage 2 hooks for quick_revive, speed_cola, double_tap, and stamin_up
  // are surfaced through getPerkModifiers(state).
}

export function tryBuyPerk(
  state: PerkPurchaseState,
  perkId: PerkId
): 'bought' | 'already' | 'insufficient' {
  const spec = PERK_SPECS[perkId];
  if (!state.ownedPerks) {
    state.ownedPerks = createInitialOwnedPerks();
    if (state.hasIronKraken) state.ownedPerks.juggernog = true;
  }
  if (state.ownedPerks[perkId]) return 'already';
  if (state.doubloons < spec.cost) return 'insufficient';

  state.doubloons -= spec.cost;
  state.ownedPerks[perkId] = true;
  applyPerkOnPurchase(state, perkId);
  return 'bought';
}

export function findNearestPerk(
  x: number,
  z: number,
  maxRange: number
): { spec: PerkSpec; distSq: number } | null {
  const maxSq = maxRange * maxRange;
  let best: PerkSpec | null = null;
  let bestSq = maxSq;
  for (let i = 0; i < PERK_LIST.length; i++) {
    const spec = PERK_LIST[i];
    const dx = x - spec.position.x;
    const dz = z - spec.position.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) {
      bestSq = dSq;
      best = spec;
    }
  }
  return best ? { spec: best, distSq: bestSq } : null;
}

export function createPerkObstacles(): RectObstacle[] {
  return PERK_LIST.map((spec) => ({
    id: `perk_${spec.id}`,
    minX: spec.position.x - PERK_FOOTPRINT_HALF_W,
    maxX: spec.position.x + PERK_FOOTPRINT_HALF_W,
    minZ: spec.position.z - PERK_FOOTPRINT_HALF_D,
    maxZ: spec.position.z + PERK_FOOTPRINT_HALF_D,
    height: PERK_MACHINE_HEIGHT,
    kind: 'perk' as const,
    color: spec.color,
  }));
}
