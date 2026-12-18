import * as THREE from 'three';
import { ARENA_OBSTACLES, CONFIG } from './config';
import {
  ArmoryDoorState,
  ArmoryWindowState,
  isInsideArmory,
  repairArmoryWindowBoard,
} from './armory';
import { raycastArenaObstacles, raycastArmoryDoors, raycastArmoryWindows } from './hitboxes';
import { RombieEntity } from './pools';
import { CirclePushResult } from './state';

export type MercenaryMode = 'inactive' | 'guard' | 'sniper' | 'repair';

export const MERC_WINDOW_REPAIR_S = CONFIG.MERC_WINDOW_REPAIR_S;
export const MERC_REPAIR_AWARDS_POINTS = CONFIG.MERC_REPAIR_AWARDS_POINTS;

export const MERCENARY_CONFIG = {
  cost: CONFIG.MERC_COST,
  radius: 0.44,
  moveSpeed: 4.5,
  eyeHeight: 1.48,
  aiInterval: 1 / 15,
  armoryMargin: 0.65,
  doorThreatRange: 4.8,
  windowThreatRange: 8.0,
  windowRepairInterval: CONFIG.MERC_WINDOW_REPAIR_S,

  // Armory Guard Mode (Carbine)
  carbineDamage: 38,
  carbineFireInterval: 0.34,
  carbineMagSize: 18,
  carbineReloadTime: 1.75,
  carbineRange: 34,
  carbineTracerColor: 0xffe07a,

  // Sniper Support Mode (Overwatch Marksman)
  sniperDamage: 135,
  sniperFireInterval: 1.75,
  sniperMagSize: 5,
  sniperReloadTime: 2.6,
  sniperRange: 58,
  sniperTracerColor: 0x7cf8ff,
} as const;

interface VantageSpot {
  readonly x: number;
  readonly z: number;
  readonly kind: 'window' | 'door' | 'center';
  readonly doorIndex: number;
}

const MERC_VANTAGE_SPOTS: readonly VantageSpot[] = [
  // Window firing ports along expanded 20m x 15m Armory perimeter (eye height 1.48m aligns cleanly with y: 1.15..2.35 cutouts)
  { x: -5.0, z: 5.75, kind: 'window', doorIndex: -1 },  // South-West window
  { x: 5.0, z: 5.75, kind: 'window', doorIndex: -1 },   // South-East window
  { x: -8.75, z: 3.5, kind: 'window', doorIndex: -1 },  // West window
  { x: -4.7, z: -6.75, kind: 'window', doorIndex: -1 }, // North-West window
  { x: 4.7, z: -6.75, kind: 'window', doorIndex: -1 },  // North-East window
  // Door & boarded-window posts inside Armory
  { x: 0.0, z: 5.2, kind: 'door', doorIndex: 0 },       // South door post
  { x: 8.2, z: -0.5, kind: 'window', doorIndex: -1 },   // East boarded window post
  { x: 0.0, z: -6.2, kind: 'window', doorIndex: -1 },   // North boarded window post
  // Central overwatch hub
  { x: 0.0, z: -0.5, kind: 'center', doorIndex: -1 },
];

export interface MercenaryState {
  active: boolean;
  mode: MercenaryMode;
  x: number;
  z: number;
  vx: number;
  vz: number;
  goalX: number;
  goalZ: number;
  yaw: number;
  gaitPhase: number;
  aiAccum: number;
  fireCooldown: number;
  reloadTimer: number;
  mag: number;
  patrolIndex: number;
  patrolTimer: number;
  muzzleFlashTimer: number;
  recoilTimer: number;
  targetZombieIndex: number;
  repairTimer: number;
  repairWindowIndex: number;
}

export interface MercenaryShotEvent {
  mode: 'guard' | 'sniper';
  muzzleX: number;
  muzzleY: number;
  muzzleZ: number;
  targetIndex: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  damage: number;
  isHeadshot: boolean;
  tracerColor: number;
}

export function createInitialMercenaryState(): MercenaryState {
  return {
    active: false,
    mode: 'inactive',
    x: 2.2,
    z: -4.8,
    vx: 0,
    vz: 0,
    goalX: 0,
    goalZ: -0.5,
    yaw: 0,
    gaitPhase: 0,
    aiAccum: 0,
    fireCooldown: 0.4,
    reloadTimer: 0,
    mag: MERCENARY_CONFIG.carbineMagSize,
    patrolIndex: 0,
    patrolTimer: 3.5,
    muzzleFlashTimer: 0,
    recoilTimer: 0,
    targetZombieIndex: -1,
    repairTimer: 0,
    repairWindowIndex: -1,
  };
}

const _losOrigin = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _clampScratch: CirclePushResult = { x: 0, z: 0 };

/**
 * Hard interior containment clamp: keeps Mercenary strictly inside ARMORY_INTERIOR
 * even when Armory doors are wide open or broken, and resolves collisions with interior props.
 */
export function clampMercenaryInsideArmory(
  x: number,
  z: number,
  radius: number = MERCENARY_CONFIG.radius,
  out: CirclePushResult = { x, z }
): CirclePushResult {
  const interior = CONFIG.ARMORY_INTERIOR;
  const margin = Math.max(radius, MERCENARY_CONFIG.armoryMargin);
  let px = Math.max(interior.minX + margin, Math.min(interior.maxX - margin, x));
  let pz = Math.max(interior.minZ + margin, Math.min(interior.maxZ - margin, z));

  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const obs = ARENA_OBSTACLES[i];
    if (obs.kind !== 'armory') continue;
    // Skip perimeter walls; only resolve against interior desks/boxes
    if (obs.id.startsWith('armory_wall_')) continue;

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
        px = obs.minX - radius;
      }
    }
  }

  out.x = Math.max(interior.minX + margin, Math.min(interior.maxX - margin, px));
  out.z = Math.max(interior.minZ + margin, Math.min(interior.maxZ - margin, pz));
  return out;
}

/**
 * Analytical Line-of-Sight verification through open doorways, door viewports, and Armory windows.
 * Solid Armory walls and closed lower/upper door slabs strictly block shots.
 */
export function hasMercenaryLineOfSight(
  ox: number,
  oy: number,
  oz: number,
  tx: number,
  ty: number,
  tz: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  maxRange: number,
  windows: readonly ArmoryWindowState[] = []
): boolean {
  const dx = tx - ox;
  const dy = ty - oy;
  const dz = tz - oz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.1 || dist > maxRange) return false;

  _losOrigin.set(ox, oy, oz);
  _losDir.set(dx / dist, dy / dist, dz / dist);

  let blockDist = raycastArenaObstacles(_losOrigin, _losDir, dist, pierUnlocked);
  blockDist = raycastArmoryDoors(_losOrigin, _losDir, blockDist, doors);
  blockDist = raycastArmoryWindows(_losOrigin, _losDir, blockDist, windows);

  return blockDist >= dist - 0.35;
}

export function stepMercenaryAi(
  state: MercenaryState,
  aiDt: number,
  playerX: number,
  playerZ: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  rombies: readonly Pick<
    RombieEntity,
    'index' | 'active' | 'isDying' | 'x' | 'z' | 'targetDoorIndex'
  >[],
  onShot?: (event: MercenaryShotEvent) => void,
  windows: ArmoryWindowState[] = [],
  onWindowRepair?: (windowIndex: number) => void
): void {
  if (!state.active) return;

  if (state.fireCooldown > 0) state.fireCooldown = Math.max(0, state.fireCooldown - aiDt);
  if (state.reloadTimer > 0) {
    state.reloadTimer = Math.max(0, state.reloadTimer - aiDt);
    if (state.reloadTimer <= 0) {
      state.mag =
        state.mode === 'sniper'
          ? MERCENARY_CONFIG.sniperMagSize
          : MERCENARY_CONFIG.carbineMagSize;
    }
  }

  const playerInArmory = isInsideArmory(playerX, playerZ);
  let breachThreatFound = false;
  let nearestThreatDoorIdx = -1;
  let nearestThreatDoorDistSq = Infinity;
  let nearestThreatWinIdx = -1;
  let nearestThreatWinDistSq = Infinity;
  let insideZombieCount = 0;

  const doorRangeSq = MERCENARY_CONFIG.doorThreatRange * MERCENARY_CONFIG.doorThreatRange;
  const winRangeSq = MERCENARY_CONFIG.windowThreatRange * MERCENARY_CONFIG.windowThreatRange;

  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i] as Pick<
      RombieEntity,
      'index' | 'active' | 'isDying' | 'x' | 'z' | 'targetDoorIndex'
    > & { targetWindowIndex?: number; isVaultingWindow?: boolean };
    if (!r.active || r.isDying) continue;

    if (isInsideArmory(r.x, r.z) || r.isVaultingWindow) {
      insideZombieCount++;
      breachThreatFound = true;
    }

    if (r.targetDoorIndex >= 0) {
      breachThreatFound = true;
      const d = doors[r.targetDoorIndex];
      if (d) {
        const ddSq = (r.x - d.x) * (r.x - d.x) + (r.z - d.z) * (r.z - d.z);
        if (ddSq < nearestThreatDoorDistSq) {
          nearestThreatDoorDistSq = ddSq;
          nearestThreatDoorIdx = r.targetDoorIndex;
        }
      }
    } else {
      for (let dIdx = 0; dIdx < doors.length; dIdx++) {
        const door = doors[dIdx];
        const dSq = (r.x - door.x) * (r.x - door.x) + (r.z - door.z) * (r.z - door.z);
        if (dSq <= doorRangeSq) {
          breachThreatFound = true;
          if (dSq < nearestThreatDoorDistSq) {
            nearestThreatDoorDistSq = dSq;
            nearestThreatDoorIdx = dIdx;
          }
        }
      }
    }

    if (typeof r.targetWindowIndex === 'number' && r.targetWindowIndex >= 0) {
      breachThreatFound = true;
      const w = windows[r.targetWindowIndex];
      if (w) {
        const wSq = (r.x - w.x) * (r.x - w.x) + (r.z - w.z) * (r.z - w.z);
        if (wSq < nearestThreatWinDistSq) {
          nearestThreatWinDistSq = wSq;
          nearestThreatWinIdx = r.targetWindowIndex;
        }
      }
    } else {
      for (let wIdx = 0; wIdx < windows.length; wIdx++) {
        const win = windows[wIdx];
        const wSq = (r.x - win.x) * (r.x - win.x) + (r.z - win.z) * (r.z - win.z);
        if (wSq <= winRangeSq) {
          breachThreatFound = true;
          if (wSq < nearestThreatWinDistSq) {
            nearestThreatWinDistSq = wSq;
            nearestThreatWinIdx = wIdx;
          }
        }
      }
    }
  }

  // Scan whether ANY active zombie is currently visible from either current post or any vantage spot (shoot-first check)
  const checkMaxRange = playerInArmory
    ? MERCENARY_CONFIG.carbineRange
    : MERCENARY_CONFIG.sniperRange;
  let anyZombieInLos = false;
  for (let i = 0; i < rombies.length && !anyZombieInLos; i++) {
    const r = rombies[i];
    if (!r.active || r.isDying) continue;
    if (
      hasMercenaryLineOfSight(
        state.x,
        MERCENARY_CONFIG.eyeHeight,
        state.z,
        r.x,
        1.48,
        r.z,
        pierUnlocked,
        doors,
        checkMaxRange,
        windows
      )
    ) {
      anyZombieInLos = true;
      break;
    }
    for (let v = 0; v < MERC_VANTAGE_SPOTS.length; v++) {
      const sp = MERC_VANTAGE_SPOTS[v];
      if (sp.kind === 'center') continue;
      if (
        hasMercenaryLineOfSight(
          sp.x,
          MERCENARY_CONFIG.eyeHeight,
          sp.z,
          r.x,
          1.48,
          r.z,
          pierUnlocked,
          doors,
          checkMaxRange,
          windows
        )
      ) {
        anyZombieInLos = true;
        break;
      }
    }
  }

  // Check if any Armory window is damaged (< 6 boards)
  let bestRepairWinIdx = -1;
  let bestRepairScore = Infinity;
  for (let wIdx = 0; wIdx < windows.length; wIdx++) {
    const w = windows[wIdx];
    if (w.boardsRemaining >= w.maxBoards) continue;
    const dist = Math.hypot(w.interiorX - state.x, w.interiorZ - state.z);
    const urgencyScore = w.boardsRemaining * 3.0 + dist;
    if (urgencyScore < bestRepairScore) {
      bestRepairScore = urgencyScore;
      bestRepairWinIdx = wIdx;
    }
  }

  const nextMode: 'guard' | 'sniper' | 'repair' =
    !breachThreatFound && !anyZombieInLos && bestRepairWinIdx >= 0
      ? 'repair'
      : playerInArmory || breachThreatFound
      ? 'guard'
      : 'sniper';

  if (nextMode !== state.mode) {
    state.mode = nextMode;
    state.repairTimer = 0;
    state.repairWindowIndex = -1;
    if (nextMode !== 'repair') {
      state.reloadTimer = 0;
      state.mag =
        nextMode === 'sniper'
          ? MERCENARY_CONFIG.sniperMagSize
          : MERCENARY_CONFIG.carbineMagSize;
      state.fireCooldown = Math.min(state.fireCooldown, 0.35);
    }
  }

  // Fallback Mode: Repair damaged boarded window at slower 2.0s/board rate
  if (state.mode === 'repair') {
    state.targetZombieIndex = -1;
    const win = windows[bestRepairWinIdx];
    if (!win || win.boardsRemaining >= win.maxBoards) {
      state.repairTimer = 0;
      state.repairWindowIndex = -1;
      state.vx = 0;
      state.vz = 0;
      return;
    }

    if (state.repairWindowIndex !== bestRepairWinIdx) {
      state.repairWindowIndex = bestRepairWinIdx;
      state.repairTimer = 0;
    }

    state.goalX = win.interiorX;
    state.goalZ = win.interiorZ;
    const toGoalX = state.goalX - state.x;
    const toGoalZ = state.goalZ - state.z;
    const distGoal = Math.hypot(toGoalX, toGoalZ);
    if (distGoal > 0.28) {
      state.vx = (toGoalX / distGoal) * MERCENARY_CONFIG.moveSpeed;
      state.vz = (toGoalZ / distGoal) * MERCENARY_CONFIG.moveSpeed;
    } else {
      state.vx = 0;
      state.vz = 0;
      state.yaw = Math.atan2(win.x - state.x, win.z - state.z);
    }

    if (distGoal <= 0.95) {
      state.repairTimer += aiDt;
      if (state.repairTimer >= MERCENARY_CONFIG.windowRepairInterval) {
        state.repairTimer -= MERCENARY_CONFIG.windowRepairInterval;
        if (repairArmoryWindowBoard(win, 1)) {
          onWindowRepair?.(bestRepairWinIdx);
        }
      }
    }
    return;
  }

  const maxRange =
    state.mode === 'sniper' ? MERCENARY_CONFIG.sniperRange : MERCENARY_CONFIG.carbineRange;

  // Find best target zombie with verified Line of Sight from current position
  let currentLosTargetIdx = -1;
  let currentLosBestScore = -Infinity;
  let currentLosTargetY = 1.28;

  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i];
    if (!r.active || r.isDying) continue;

    const aimY = state.mode === 'sniper' ? 1.54 : 1.28;
    if (
      !hasMercenaryLineOfSight(
        state.x,
        MERCENARY_CONFIG.eyeHeight,
        state.z,
        r.x,
        aimY,
        r.z,
        pierUnlocked,
        doors,
        maxRange,
        windows
      )
    ) {
      continue;
    }

    const dMerc = Math.hypot(r.x - state.x, r.z - state.z);
    const dPlayer = Math.hypot(r.x - playerX, r.z - playerZ);
    const insideBonus = isInsideArmory(r.x, r.z) ? 100 : 0;
    const doorBonus = r.targetDoorIndex >= 0 ? 45 : 0;
    const score =
      state.mode === 'guard'
        ? insideBonus + doorBonus - dMerc
        : insideBonus - dPlayer * 1.4 - dMerc * 0.2;

    if (score > currentLosBestScore) {
      currentLosBestScore = score;
      currentLosTargetIdx = i;
      currentLosTargetY = aimY;
    }
  }

  state.targetZombieIndex = currentLosTargetIdx;

  // Movement / Vantage selection
  state.patrolTimer -= aiDt;
  if (state.mode === 'guard') {
    if (insideZombieCount > 0 && currentLosTargetIdx >= 0) {
      // Backpedal gently away from inside attacker while holding inside Armory
      const thr = rombies[currentLosTargetIdx];
      const awayX = state.x - thr.x;
      const awayZ = state.z - thr.z;
      const len = Math.hypot(awayX, awayZ) || 1;
      clampMercenaryInsideArmory(
        state.x + (awayX / len) * 2.2,
        state.z + (awayZ / len) * 2.2,
        MERCENARY_CONFIG.radius,
        _clampScratch
      );
      state.goalX = _clampScratch.x;
      state.goalZ = _clampScratch.z;
    } else if (nearestThreatWinIdx >= 0 && windows[nearestThreatWinIdx]) {
      const tw = windows[nearestThreatWinIdx];
      state.goalX = tw.interiorX;
      state.goalZ = tw.interiorZ;
    } else if (nearestThreatDoorIdx >= 0) {
      for (let v = 0; v < MERC_VANTAGE_SPOTS.length; v++) {
        const sp = MERC_VANTAGE_SPOTS[v];
        if (sp.kind === 'door' && sp.doorIndex === nearestThreatDoorIdx) {
          state.goalX = sp.x;
          state.goalZ = sp.z;
          break;
        }
      }
    } else if (state.patrolTimer <= 0) {
      state.patrolTimer = 4.2;
      state.patrolIndex = (state.patrolIndex + 1) % 4;
      // Cycle across South door (5), East window (6), North window (7), and SW/SE windows
      const patrolSpotIndices = [5, 6, 7, 1];
      const chosen = MERC_VANTAGE_SPOTS[patrolSpotIndices[state.patrolIndex]];
      state.goalX = chosen.x;
      state.goalZ = chosen.z;
    }
  } else {
    // Sniper Support Mode: hold or move to a clear window / open-door vantage covering zombies near player
    let bestVantageIdx = -1;
    let bestVantageScore = -Infinity;

    for (let v = 0; v < MERC_VANTAGE_SPOTS.length; v++) {
      const sp = MERC_VANTAGE_SPOTS[v];
      if (sp.kind === 'center') continue;

      let spotVisibleScore = -Infinity;
      for (let i = 0; i < rombies.length; i++) {
        const r = rombies[i];
        if (!r.active || r.isDying) continue;
        if (
          !hasMercenaryLineOfSight(
            sp.x,
            MERCENARY_CONFIG.eyeHeight,
            sp.z,
            r.x,
            1.54,
            r.z,
            pierUnlocked,
            doors,
            MERCENARY_CONFIG.sniperRange,
            windows
          )
        ) {
          continue;
        }
        const dPlayer = Math.hypot(r.x - playerX, r.z - playerZ);
        const s = 40 - dPlayer;
        if (s > spotVisibleScore) spotVisibleScore = s;
      }

      if (spotVisibleScore > -Infinity) {
        const windowPref = sp.kind === 'window' ? 4.0 : 0;
        const stayBonus = Math.hypot(sp.x - state.x, sp.z - state.z) < 0.8 ? 5.0 : 0;
        const total = spotVisibleScore + windowPref + stayBonus;
        if (total > bestVantageScore) {
          bestVantageScore = total;
          bestVantageIdx = v;
        }
      }
    }

    if (bestVantageIdx >= 0) {
      state.goalX = MERC_VANTAGE_SPOTS[bestVantageIdx].x;
      state.goalZ = MERC_VANTAGE_SPOTS[bestVantageIdx].z;
    } else {
      // Fallback: stand at whichever window faces nearest to the player outside
      let closestIdx = 0;
      let closestDistSq = Infinity;
      for (let v = 0; v < 5; v++) {
        const sp = MERC_VANTAGE_SPOTS[v];
        const dSq = (sp.x - playerX) * (sp.x - playerX) + (sp.z - playerZ) * (sp.z - playerZ);
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closestIdx = v;
        }
      }
      state.goalX = MERC_VANTAGE_SPOTS[closestIdx].x;
      state.goalZ = MERC_VANTAGE_SPOTS[closestIdx].z;
    }
  }

  // Compute desired velocity toward goalX, goalZ
  const toGoalX = state.goalX - state.x;
  const toGoalZ = state.goalZ - state.z;
  const distGoal = Math.hypot(toGoalX, toGoalZ);
  if (distGoal > 0.25) {
    state.vx = (toGoalX / distGoal) * MERCENARY_CONFIG.moveSpeed;
    state.vz = (toGoalZ / distGoal) * MERCENARY_CONFIG.moveSpeed;
  } else {
    state.vx = 0;
    state.vz = 0;
  }

  // Firing decision
  const canFire =
    currentLosTargetIdx >= 0 &&
    state.fireCooldown <= 0 &&
    state.reloadTimer <= 0 &&
    state.mag > 0 &&
    (state.mode === 'guard' || distGoal <= 0.85);

  if (canFire) {
    const target = rombies[currentLosTargetIdx];
    const isSniper = state.mode === 'sniper';
    const isHeadshot = isSniper && target.index % 3 !== 0;
    const dmg = isSniper
      ? Math.round(MERCENARY_CONFIG.sniperDamage * (isHeadshot ? 1.8 : 1))
      : MERCENARY_CONFIG.carbineDamage;

    const toTx = target.x - state.x;
    const toTz = target.z - state.z;
    const len = Math.hypot(toTx, toTz) || 1;
    const dirX = toTx / len;
    const dirZ = toTz / len;

    state.yaw = Math.atan2(dirX, dirZ);
    state.fireCooldown = isSniper
      ? MERCENARY_CONFIG.sniperFireInterval
      : MERCENARY_CONFIG.carbineFireInterval;
    state.muzzleFlashTimer = 0.065;
    state.recoilTimer = 0.14;
    state.mag -= 1;
    if (state.mag <= 0) {
      state.reloadTimer = isSniper
        ? MERCENARY_CONFIG.sniperReloadTime
        : MERCENARY_CONFIG.carbineReloadTime;
    }

    onShot?.({
      mode: state.mode,
      muzzleX: state.x + dirX * 0.62,
      muzzleY: 1.44,
      muzzleZ: state.z + dirZ * 0.62,
      targetIndex: target.index,
      targetX: target.x,
      targetY: currentLosTargetY,
      targetZ: target.z,
      damage: dmg,
      isHeadshot,
      tracerColor: isSniper
        ? MERCENARY_CONFIG.sniperTracerColor
        : MERCENARY_CONFIG.carbineTracerColor,
    });
  }
}

export class MercenaryCompanion {
  public readonly state: MercenaryState = createInitialMercenaryState();
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly weaponSwapGroup = new THREE.Group();
  private readonly carbineGroup = new THREE.Group();
  private readonly sniperGroup = new THREE.Group();
  private readonly muzzleFlash: THREE.Mesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    this.root.name = 'MercenaryCompanionGroup';
    this.root.visible = false;

    const coatMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x26445e, flatShading: true })
    );
    const leatherMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x5c3c24, flatShading: true })
    );
    const brassMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xd4a442, flatShading: true })
    );
    const skinMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xcba17f, flatShading: true })
    );
    const steelMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x3b444f, flatShading: true })
    );
    const visorMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3ef0a0,
        emissive: 0x165e40,
        flatShading: true,
      })
    );
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffd275, transparent: true, opacity: 0.9 })
    );
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x05090e,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );

    // Contact shadow disc
    const shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.46, 10));
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.018;
    this.root.add(shadowMesh);

    // Legs
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.72, 0.2));
    legGeo.translate(0, -0.36, 0);
    const legMeshL = new THREE.Mesh(legGeo, steelMat);
    const legMeshR = new THREE.Mesh(legGeo, steelMat);
    this.legL.position.set(-0.14, 0.74, 0);
    this.legR.position.set(0.14, 0.74, 0);
    this.legL.add(legMeshL);
    this.legR.add(legMeshR);
    this.root.add(this.legL, this.legR);

    // Upper body pivot
    this.bodyPivot.position.set(0, 0.76, 0);
    this.root.add(this.bodyPivot);

    // Armored torso + leather bandolier
    const torsoMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.5, 0.68, 0.3)),
      coatMat
    );
    torsoMesh.position.set(0, 0.34, 0);
    this.bodyPivot.add(torsoMesh);

    const vestPlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.52, 0.38, 0.34)),
      leatherMat
    );
    vestPlate.position.set(0, 0.36, 0);
    this.bodyPivot.add(vestPlate);

    const buckle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.12, 0.1, 0.36)),
      brassMat
    );
    buckle.position.set(0, 0.22, 0);
    this.bodyPivot.add(buckle);

    // Head & Ranger Helmet/Tricorn
    const headMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32)),
      skinMat
    );
    headMesh.position.set(0, 0.88, 0);
    this.bodyPivot.add(headMesh);

    const helmetCap = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.4, 0.16, 0.4)),
      coatMat
    );
    helmetCap.position.set(0, 1.04, 0);
    this.bodyPivot.add(helmetCap);

    const goggleVisor = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 0.08, 0.06)),
      visorMat
    );
    goggleVisor.position.set(0, 0.91, 0.17);
    this.bodyPivot.add(goggleVisor);

    // Arms + Weapon Swap Group
    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.56, 0.16));
    armGeo.translate(0, -0.22, 0);
    this.armL.position.set(-0.34, 0.58, 0.04);
    this.armR.position.set(0.34, 0.58, 0.04);
    this.armL.add(new THREE.Mesh(armGeo, coatMat));
    this.armR.add(new THREE.Mesh(armGeo, coatMat));
    this.armL.rotation.x = -Math.PI * 0.36;
    this.armR.rotation.x = -Math.PI * 0.42;
    this.bodyPivot.add(this.armL, this.armR);

    this.weaponSwapGroup.position.set(0.22, 0.46, 0.34);
    this.bodyPivot.add(this.weaponSwapGroup);

    // Guard Carbine sub-group
    const carbBody = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.08, 0.12, 0.48)),
      leatherMat
    );
    const carbBarrel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.05, 0.05, 0.42)),
      steelMat
    );
    carbBarrel.position.set(0, 0.03, 0.36);
    this.carbineGroup.add(carbBody, carbBarrel);
    this.weaponSwapGroup.add(this.carbineGroup);

    // Sniper Support Long-Rifle sub-group
    const snpStock = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.08, 0.13, 0.56)),
      leatherMat
    );
    const snpBarrel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.045, 0.045, 0.88)),
      steelMat
    );
    snpBarrel.position.set(0, 0.03, 0.55);
    const snpScope = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.32, 6)),
      brassMat
    );
    snpScope.rotation.x = Math.PI / 2;
    snpScope.position.set(0, 0.1, 0.12);
    this.sniperGroup.add(snpStock, snpBarrel, snpScope);
    this.sniperGroup.visible = false;
    this.weaponSwapGroup.add(this.sniperGroup);

    // Muzzle flash
    this.muzzleFlash = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.09, 0.24, 5)),
      flashMat
    );
    this.muzzleFlash.rotation.x = Math.PI / 2;
    this.muzzleFlash.position.set(0, 0.03, 0.72);
    this.muzzleFlash.visible = false;
    this.weaponSwapGroup.add(this.muzzleFlash);

    scene.add(this.root);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  public activate(x: number, z: number): void {
    Object.assign(this.state, createInitialMercenaryState());
    clampMercenaryInsideArmory(x, z, MERCENARY_CONFIG.radius, _clampScratch);
    this.state.active = true;
    this.state.mode = 'guard';
    this.state.x = _clampScratch.x;
    this.state.z = _clampScratch.z;
    this.state.goalX = _clampScratch.x;
    this.state.goalZ = _clampScratch.z;
    this.root.position.set(this.state.x, 0, this.state.z);
    this.root.visible = true;
  }

  public reset(): void {
    Object.assign(this.state, createInitialMercenaryState());
    this.root.visible = false;
    this.muzzleFlash.visible = false;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    pierUnlocked: boolean,
    doors: readonly ArmoryDoorState[],
    rombies: readonly Pick<
      RombieEntity,
      'index' | 'active' | 'isDying' | 'x' | 'z' | 'targetDoorIndex'
    >[],
    onShot: (event: MercenaryShotEvent) => void,
    windows: ArmoryWindowState[] = [],
    onWindowRepair?: (windowIndex: number) => void
  ): void {
    if (!this.state.active) return;

    this.state.aiAccum += dt;
    while (this.state.aiAccum >= MERCENARY_CONFIG.aiInterval) {
      this.state.aiAccum -= MERCENARY_CONFIG.aiInterval;
      stepMercenaryAi(
        this.state,
        MERCENARY_CONFIG.aiInterval,
        playerX,
        playerZ,
        pierUnlocked,
        doors,
        rombies,
        onShot,
        windows,
        onWindowRepair
      );
    }

    // 60 FPS movement & strict interior containment clamp
    this.state.x += this.state.vx * dt;
    this.state.z += this.state.vz * dt;
    clampMercenaryInsideArmory(this.state.x, this.state.z, MERCENARY_CONFIG.radius, _clampScratch);
    this.state.x = _clampScratch.x;
    this.state.z = _clampScratch.z;

    this.root.position.set(this.state.x, 0, this.state.z);

    // Swap weapon visuals cleanly between Guard Carbine & Sniper Rifle
    const isSniper = this.state.mode === 'sniper';
    this.carbineGroup.visible = !isSniper;
    this.sniperGroup.visible = isSniper;

    // Face active zombie target if aiming, keep window facing when repairing, else face move direction
    let targetYaw = this.state.yaw;
    if (this.state.mode === 'repair' && this.state.repairWindowIndex >= 0) {
      const rw = windows[this.state.repairWindowIndex];
      if (rw && Math.hypot(this.state.vx, this.state.vz) <= 0.25) {
        targetYaw = Math.atan2(rw.x - this.state.x, rw.z - this.state.z);
      } else if (Math.hypot(this.state.vx, this.state.vz) > 0.25) {
        targetYaw = Math.atan2(this.state.vx, this.state.vz);
      }
    } else if (this.state.targetZombieIndex >= 0) {
      const target = rombies[this.state.targetZombieIndex];
      if (target && target.active && !target.isDying) {
        targetYaw = Math.atan2(target.x - this.state.x, target.z - this.state.z);
      }
    } else if (Math.hypot(this.state.vx, this.state.vz) > 0.25) {
      targetYaw = Math.atan2(this.state.vx, this.state.vz);
    } else {
      targetYaw = Math.atan2(playerX - this.state.x, playerZ - this.state.z);
    }
    let diff = targetYaw - this.state.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.state.yaw += diff * (1 - Math.exp(-10 * dt));
    this.root.rotation.y = this.state.yaw;

    // Gait animation & weapon recoil/reload/repair pose
    const moveSpeed = Math.hypot(this.state.vx, this.state.vz);
    if (moveSpeed > 0.2) {
      this.state.gaitPhase += moveSpeed * dt * 2.2;
      const swing = Math.sin(this.state.gaitPhase) * 0.45;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
    } else {
      this.legL.rotation.x *= Math.exp(-10 * dt);
      this.legR.rotation.x *= Math.exp(-10 * dt);
    }

    if (this.state.mode === 'repair' && moveSpeed <= 0.25) {
      const repairHammer = Math.sin(this.state.repairTimer * 7.5) * 0.35;
      this.armR.rotation.x = -Math.PI * 0.48 + repairHammer;
    } else {
      this.armR.rotation.x = -Math.PI * 0.42;
    }

    if (this.state.muzzleFlashTimer > 0) {
      this.state.muzzleFlashTimer = Math.max(0, this.state.muzzleFlashTimer - dt);
      this.muzzleFlash.visible = this.state.muzzleFlashTimer > 0;
      this.muzzleFlash.position.z = isSniper ? 1.02 : 0.64;
    } else {
      this.muzzleFlash.visible = false;
    }

    if (this.state.recoilTimer > 0) {
      this.state.recoilTimer = Math.max(0, this.state.recoilTimer - dt);
      this.weaponSwapGroup.position.z = 0.34 - (this.state.recoilTimer / 0.14) * 0.08;
    } else {
      this.weaponSwapGroup.position.z = 0.34;
    }

    this.weaponSwapGroup.rotation.x =
      this.state.reloadTimer > 0 || this.state.mode === 'repair' ? 0.45 : 0;
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.root.removeFromParent();
  }
}
