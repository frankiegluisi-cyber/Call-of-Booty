import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config';
import { CirclePushResult } from './state';

export const WINDOW_MAX_BOARDS = CONFIG.WINDOW_MAX_BOARDS;

export const ARMORY_DOOR_CONFIG = {
  maxHp: 30,          // 30 consecutive zombie hits to break down
  repairDelay: 3.0,   // Seconds without damage before auto-repair begins
  repairRate: 10.0,   // HP repaired per second once delay elapses
  autoCloseDelayS: CONFIG.ARMORY_DOOR_AUTO_CLOSE_DELAY_S,   // 1.1s clearance delay
  swingDurationS: CONFIG.ARMORY_DOOR_SWING_DURATION_S,    // 0.45s smooth door swing
  doorWidth: 2.0,
  doorHeight: 2.6,
  wallHeight: CONFIG.ARMORY_BOUNDS.height,
  doorThickness: 0.24,
  viewportMinY: 1.05,
  viewportMaxY: 1.65,
  stileWidth: 0.24,
  interactRange: 2.75,
  swingAngle: Math.PI * 0.48,
  swingSpeed: 10.0,
  hpBarY: 2.35,
  hpBarWidth: 0.96,
  hpBarHeight: 0.1,
} as const;

export const ARMORY_WINDOW_CONFIG = {
  maxBoards: WINDOW_MAX_BOARDS, // 6 wooden boards per window
  frameSpan: 2.0,               // Matches 2.0m wall opening
  openingWidth: 1.6,            // Clear 1.6m wide shooting & climb opening
  openingHeight: 1.2,           // Clear 1.2m tall opening
  sillY: 0.95,                  // Waist-high sill
  lintelY: 2.15,                // 0.95 + 1.20
  wallHeight: CONFIG.ARMORY_BOUNDS.height,
  thickness: 0.45,              // Matches Armory wall thickness
  repairRange: 2.4,
  boardRipIntervalS: CONFIG.WINDOW_BOARD_RIP_S,
  vaultDurationS: CONFIG.WINDOW_VAULT_DURATION_S,
  playerRepairIntervalS: CONFIG.PLAYER_WINDOW_REPAIR_S,
  repairPoints: CONFIG.WINDOW_REPAIR_POINTS,
  maxPaidBoardsPerWave: CONFIG.WINDOW_REPAIR_MAX_PAID_BOARDS_PER_WAVE,
} as const;

export type CardinalWallLabel = 'West' | 'East' | 'South' | 'North';
export type RoomZone = 'armory' | 'powder_magazine' | 'harbor_morgue' | 'exterior';

export interface ArmoryDoorState {
  id: number;
  label: CardinalWallLabel;
  axis: 'x' | 'z';
  x: number;
  z: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  hingeX: number;
  hingeZ: number;
  swingDir: number; // +1 or -1 around Y
  cost: number;
  targetRoom?: 'powder_magazine' | 'harbor_morgue';
  targetRoomName?: string;
  unlocked: boolean;
  hp: number;
  maxHp: number;
  isOpen: boolean;
  broken: boolean;
  timeSinceLastDamage: number;
  hitFlashTimer: number;
  autoCloseClearTimer: number;
  openProgress: number;
  currentAngle: number;
}

export interface ArmoryWindowState {
  id: number;
  label: CardinalWallLabel;
  room: 'armory' | 'powder_magazine' | 'harbor_morgue';
  axis: 'x' | 'z';
  exteriorDir: 1 | -1;
  x: number;
  z: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  exteriorX: number;
  exteriorZ: number;
  interiorX: number;
  interiorZ: number;
  boardsRemaining: number;
  maxBoards: number;
  hitFlashTimer: number;
}

export function createInitialArmoryDoors(): ArmoryDoorState[] {
  const halfW = ARMORY_DOOR_CONFIG.doorWidth * 0.5;
  const halfThick = 0.225;
  return CONFIG.ARMORY_DOORS.map((cfg) => {
    const axis = cfg.axis as 'x' | 'z';
    const isX = axis === 'x';
    return {
      id: cfg.id,
      label: cfg.label,
      axis,
      x: cfg.x,
      z: cfg.z,
      minX: isX ? cfg.x - halfW : cfg.x - halfThick,
      maxX: isX ? cfg.x + halfW : cfg.x + halfThick,
      minZ: isX ? cfg.z - halfThick : cfg.z - halfW,
      maxZ: isX ? cfg.z + halfThick : cfg.z + halfW,
      hingeX: isX ? cfg.x - (halfW - 0.02) : cfg.x,
      hingeZ: isX ? cfg.z : cfg.z - (halfW - 0.02),
      swingDir: cfg.label === 'East' ? -1 : 1, // Swings cleanly inward into Armory
      cost: cfg.cost,
      targetRoom: 'targetRoom' in cfg ? cfg.targetRoom : undefined,
      targetRoomName: 'targetRoomName' in cfg ? cfg.targetRoomName : undefined,
      unlocked: false,
      hp: ARMORY_DOOR_CONFIG.maxHp,
      maxHp: ARMORY_DOOR_CONFIG.maxHp,
      isOpen: false,
      broken: false,
      timeSinceLastDamage: ARMORY_DOOR_CONFIG.repairDelay,
      hitFlashTimer: 0,
      autoCloseClearTimer: 0,
      openProgress: 0,
      currentAngle: 0,
    };
  });
}

export function createInitialArmoryWindows(): ArmoryWindowState[] {
  const halfSpan = ARMORY_WINDOW_CONFIG.frameSpan * 0.5;
  const halfThick = ARMORY_WINDOW_CONFIG.thickness * 0.5;
  const approachOffset = 0.92;
  return CONFIG.ARMORY_WINDOWS.map((cfg) => {
    const isZ = cfg.axis === 'z';
    const dir = cfg.exteriorDir;
    return {
      id: cfg.id,
      label: cfg.label,
      room: cfg.room,
      axis: cfg.axis,
      exteriorDir: dir,
      x: cfg.x,
      z: cfg.z,
      minX: isZ ? cfg.x - halfThick : cfg.x - halfSpan,
      maxX: isZ ? cfg.x + halfThick : cfg.x + halfSpan,
      minZ: isZ ? cfg.z - halfSpan : cfg.z - halfThick,
      maxZ: isZ ? cfg.z + halfSpan : cfg.z + halfThick,
      exteriorX: isZ ? cfg.x + dir * approachOffset : cfg.x,
      exteriorZ: isZ ? cfg.z : cfg.z + dir * approachOffset,
      interiorX: isZ ? cfg.x - dir * approachOffset : cfg.x,
      interiorZ: isZ ? cfg.z : cfg.z - dir * approachOffset,
      boardsRemaining: ARMORY_WINDOW_CONFIG.maxBoards,
      maxBoards: ARMORY_WINDOW_CONFIG.maxBoards,
      hitFlashTimer: 0,
    };
  });
}

export function unlockArmoryDoor(door: ArmoryDoorState): void {
  if (!door.unlocked) {
    door.unlocked = true;
    door.isOpen = true;
    door.broken = false;
    door.hp = door.maxHp;
    door.autoCloseClearTimer = 0;
  }
}

export function toggleArmoryDoor(door: ArmoryDoorState): boolean {
  if (!door.unlocked || door.broken) return false;
  door.isOpen = !door.isOpen;
  door.autoCloseClearTimer = 0;
  return true;
}

export function damageArmoryDoor(door: ArmoryDoorState, amount: number): boolean {
  if (door.broken || door.isOpen || amount <= 0) return false;
  door.hp = Math.max(0, door.hp - amount);
  door.timeSinceLastDamage = 0;
  door.hitFlashTimer = 0.14;
  if (door.hp <= 0) {
    door.broken = true;
    door.isOpen = false;
    return true;
  }
  return false;
}

export function damageArmoryWindowBoard(win: ArmoryWindowState, count = 1): boolean {
  if (win.boardsRemaining <= 0 || count <= 0) return false;
  win.boardsRemaining = Math.max(0, win.boardsRemaining - count);
  win.hitFlashTimer = 0.16;
  return true;
}

export function repairArmoryWindowBoard(win: ArmoryWindowState, count = 1): boolean {
  if (win.boardsRemaining >= win.maxBoards || count <= 0) return false;
  win.boardsRemaining = Math.min(win.maxBoards, win.boardsRemaining + count);
  return true;
}

export interface DoorAutoCloseRiotActor {
  lifecycle: 'inactive' | 'active' | 'arming';
  x: number;
  z: number;
  doorClearanceMode?: boolean;
}

export function isArmoryDoorwayKeepOpenNeeded(
  door: ArmoryDoorState,
  playerX: number,
  playerZ: number,
  riotNpcs?: readonly DoorAutoCloseRiotActor[]
): boolean {
  if (Math.abs(playerX - door.x) <= 1.45 && Math.abs(playerZ - door.z) <= 1.45) {
    return true;
  }
  if (!riotNpcs) return false;
  const playerZone = getRoomZone(playerX, playerZ);
  for (let i = 0; i < riotNpcs.length; i++) {
    const npc = riotNpcs[i];
    if (npc.lifecycle === 'inactive') continue;
    if (Math.abs(npc.x - door.x) <= 1.55 && Math.abs(npc.z - door.z) <= 1.55) {
      return true;
    }
    if (npc.doorClearanceMode) {
      return true;
    }
    // Keep open while a living partner is still crossing from the opposite side to follow the player
    if (getRoomZone(npc.x, npc.z) !== playerZone) {
      const dx = npc.x - door.x;
      const dz = npc.z - door.z;
      if (dx * dx + dz * dz <= 5.5 * 5.5) {
        return true;
      }
    }
  }
  return false;
}

export function stepArmoryDoors(
  doors: ArmoryDoorState[],
  dt: number,
  doorwayBlockedFlags?: readonly boolean[],
  doorwayKeepOpenFlags?: readonly boolean[],
  onDoorAutoClosed?: (doorIndex: number) => void
): void {
  const swingStep = dt / Math.max(0.05, ARMORY_DOOR_CONFIG.swingDurationS);
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.hitFlashTimer > 0) {
      d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
    }

    if (d.hp < d.maxHp) {
      d.timeSinceLastDamage += dt;
      if (d.timeSinceLastDamage >= ARMORY_DOOR_CONFIG.repairDelay) {
        d.hp = Math.min(d.maxHp, d.hp + ARMORY_DOOR_CONFIG.repairRate * dt);
      }
    }
    if (d.broken && d.hp >= d.maxHp && !(doorwayBlockedFlags && doorwayBlockedFlags[i])) {
      d.broken = false;
      d.isOpen = false;
      d.autoCloseClearTimer = 0;
    }

    if (d.unlocked && d.isOpen && !d.broken) {
      if (doorwayKeepOpenFlags && doorwayKeepOpenFlags[i]) {
        d.autoCloseClearTimer = 0;
      } else if (doorwayKeepOpenFlags) {
        d.autoCloseClearTimer += dt;
        if (d.autoCloseClearTimer >= ARMORY_DOOR_CONFIG.autoCloseDelayS) {
          d.isOpen = false;
          d.autoCloseClearTimer = 0;
          onDoorAutoClosed?.(i);
        }
      }
    } else {
      d.autoCloseClearTimer = 0;
    }

    const targetProg = !d.broken && d.isOpen ? 1 : 0;
    if (d.openProgress < targetProg) {
      d.openProgress = Math.min(targetProg, d.openProgress + swingStep);
    } else if (d.openProgress > targetProg) {
      d.openProgress = Math.max(targetProg, d.openProgress - swingStep);
    }
    const smooth = d.openProgress * d.openProgress * (3 - 2 * d.openProgress);
    d.currentAngle = d.swingDir * ARMORY_DOOR_CONFIG.swingAngle * smooth;
  }
}

export function isDoorBlockingActor(door: ArmoryDoorState, _isZombie: boolean): boolean {
  // Open or broken doors allow both player and zombies straight through;
  // closed doors (locked or toggled shut) block both and can be bashed by zombies.
  return !door.isOpen && !door.broken;
}

export function resolveArmoryDoorCollision(
  x: number,
  z: number,
  radius: number,
  doors: readonly ArmoryDoorState[],
  isZombie: boolean,
  out: CirclePushResult = { x, z }
): CirclePushResult {
  let px = x;
  let pz = z;

  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (!isDoorBlockingActor(d, isZombie)) continue;

    const closestX = Math.max(d.minX, Math.min(px, d.maxX));
    const closestZ = Math.max(d.minZ, Math.min(pz, d.maxZ));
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
        const leftPen = Math.abs(px - d.minX);
        const rightPen = Math.abs(d.maxX - px);
        const topPen = Math.abs(pz - d.minZ);
        const botPen = Math.abs(d.maxZ - pz);
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) px = d.minX - radius;
        else if (minPen === rightPen) px = d.maxX + radius;
        else if (minPen === topPen) pz = d.minZ - radius;
        else pz = d.maxZ + radius;
      }
    }
  }

  out.x = px;
  out.z = pz;
  return out;
}

export function resolveArmoryWindowCollision(
  x: number,
  z: number,
  radius: number,
  windows: readonly ArmoryWindowState[],
  skipWindowSills = false,
  out: CirclePushResult = { x, z }
): CirclePushResult {
  let px = x;
  let pz = z;
  if (skipWindowSills) {
    out.x = px;
    out.z = pz;
    return out;
  }

  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    const closestX = Math.max(w.minX, Math.min(px, w.maxX));
    const closestZ = Math.max(w.minZ, Math.min(pz, w.maxZ));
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
        const leftPen = Math.abs(px - w.minX);
        const rightPen = Math.abs(w.maxX - px);
        const topPen = Math.abs(pz - w.minZ);
        const botPen = Math.abs(w.maxZ - pz);
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) px = w.minX - radius;
        else if (minPen === rightPen) px = w.maxX + radius;
        else if (minPen === topPen) pz = w.minZ - radius;
        else pz = w.maxZ + radius;
      }
    }
  }

  out.x = px;
  out.z = pz;
  return out;
}

export function findBlockingArmoryDoor(
  x: number,
  z: number,
  radius: number,
  doors: readonly ArmoryDoorState[]
): number {
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.broken || d.isOpen) continue;
    const reach = radius + 0.55;
    if (d.axis === 'x') {
      if (
        x >= d.minX - 0.35 &&
        x <= d.maxX + 0.35 &&
        z >= d.minZ - reach &&
        z <= d.maxZ + reach
      ) {
        return i;
      }
    } else {
      if (
        x >= d.minX - reach &&
        x <= d.maxX + reach &&
        z >= d.minZ - 0.35 &&
        z <= d.maxZ + 0.35
      ) {
        return i;
      }
    }
  }
  return -1;
}

export function findApproachingArmoryWindow(
  x: number,
  z: number,
  radius: number,
  windows: readonly ArmoryWindowState[]
): number {
  const reach = radius + 0.62;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (w.axis === 'z') {
      if (z < w.minZ - 0.35 || z > w.maxZ + 0.35) continue;
      if (w.exteriorDir > 0) {
        if (x >= w.maxX - 0.15 && x <= w.maxX + reach) return i;
      } else {
        if (x <= w.minX + 0.15 && x >= w.minX - reach) return i;
      }
    } else {
      if (x < w.minX - 0.35 || x > w.maxX + 0.35) continue;
      if (w.exteriorDir > 0) {
        if (z >= w.maxZ - 0.15 && z <= w.maxZ + reach) return i;
      } else {
        if (z <= w.minZ + 0.15 && z >= w.minZ - reach) return i;
      }
    }
  }
  return -1;
}

export function findNearestRepairableArmoryWindow(
  x: number,
  z: number,
  windows: readonly ArmoryWindowState[],
  maxRange = ARMORY_WINDOW_CONFIG.repairRange
): { index: number; distSq: number } | null {
  const zone = getRoomZone(x, z);
  if (zone === 'exterior') return null;
  const maxSq = maxRange * maxRange;
  let bestIdx = -1;
  let bestSq = maxSq;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (w.room !== zone) continue;
    if (w.boardsRemaining >= w.maxBoards) continue;
    const dx = x - w.x;
    const dz = z - w.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) {
      bestSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? { index: bestIdx, distSq: bestSq } : null;
}

export interface PlayerWindowRepairState {
  repairTimer: number;
  repairWindowIndex: number;
  wavePaidBoards: number;
}

export function createPlayerWindowRepairState(): PlayerWindowRepairState {
  return {
    repairTimer: 0,
    repairWindowIndex: -1,
    wavePaidBoards: 0,
  };
}

export function stepPlayerWindowRepair(
  repairState: PlayerWindowRepairState,
  dt: number,
  playerX: number,
  playerZ: number,
  isRepairInputHeld: boolean,
  isSprinting: boolean,
  isPlacingBarricade: boolean,
  windows: ArmoryWindowState[]
): { repaired: boolean; windowIndex: number; awardedPoints: number } {
  const match =
    !isPlacingBarricade && !isSprinting
      ? findNearestRepairableArmoryWindow(playerX, playerZ, windows, ARMORY_WINDOW_CONFIG.repairRange)
      : null;

  if (!isRepairInputHeld || !match) {
    repairState.repairTimer = 0;
    repairState.repairWindowIndex = -1;
    return { repaired: false, windowIndex: -1, awardedPoints: 0 };
  }

  if (repairState.repairWindowIndex !== match.index) {
    repairState.repairWindowIndex = match.index;
    repairState.repairTimer = 0;
  }

  repairState.repairTimer += dt;
  if (repairState.repairTimer < ARMORY_WINDOW_CONFIG.playerRepairIntervalS) {
    return { repaired: false, windowIndex: -1, awardedPoints: 0 };
  }

  repairState.repairTimer -= ARMORY_WINDOW_CONFIG.playerRepairIntervalS;
  const win = windows[match.index];
  if (!win || !repairArmoryWindowBoard(win, 1)) {
    return { repaired: false, windowIndex: -1, awardedPoints: 0 };
  }

  let awardedPoints = 0;
  if (repairState.wavePaidBoards < ARMORY_WINDOW_CONFIG.maxPaidBoardsPerWave) {
    repairState.wavePaidBoards += 1;
    awardedPoints = ARMORY_WINDOW_CONFIG.repairPoints;
  }
  return { repaired: true, windowIndex: match.index, awardedPoints };
}

export function isInsideArmory(x: number, z: number): boolean {
  const interior = CONFIG.ARMORY_INTERIOR;
  return (
    x >= interior.minX &&
    x <= interior.maxX &&
    z >= interior.minZ &&
    z <= interior.maxZ
  );
}

export function isInsideRoomA(x: number, z: number): boolean {
  const interior = CONFIG.ROOM_A_INTERIOR;
  return (
    x >= interior.minX &&
    x < CONFIG.ARMORY_INTERIOR.minX &&
    z >= interior.minZ &&
    z <= interior.maxZ
  );
}

export function isInsideRoomB(x: number, z: number): boolean {
  const interior = CONFIG.ROOM_B_INTERIOR;
  return (
    x > CONFIG.ARMORY_INTERIOR.maxX &&
    x <= interior.maxX &&
    z >= interior.minZ &&
    z <= interior.maxZ
  );
}

export function getRoomZone(x: number, z: number): RoomZone {
  if (isInsideArmory(x, z)) return 'armory';
  if (isInsideRoomA(x, z)) return 'powder_magazine';
  if (isInsideRoomB(x, z)) return 'harbor_morgue';
  return 'exterior';
}

export function computeArmorySteerTarget(
  rx: number,
  rz: number,
  playerX: number,
  playerZ: number,
  doors: readonly ArmoryDoorState[],
  out: CirclePushResult = { x: playerX, z: playerZ },
  windows: readonly ArmoryWindowState[] = [],
  zombieIndex = 0
): CirclePushResult {
  const playerZone = getRoomZone(playerX, playerZ);
  const rombieZone = getRoomZone(rx, rz);

  if (playerZone === rombieZone) {
    out.x = playerX;
    out.z = playerZ;
    return out;
  }

  const ab = CONFIG.ARMORY_BOUNDS;
  const ra = CONFIG.ROOM_A_BOUNDS;
  const rb = CONFIG.ROOM_B_BOUNDS;
  const westOuterX = ra.minX - 1.05; // -25.05
  const eastOuterX = rb.maxX + 1.05; // 25.05
  const northOuterZ = ab.minZ - 1.0; // -9.0
  const southOuterZ = ab.maxZ + 1.0; // 8.0

  // 1. Both inside enclosed 3-room complex (Armory <-> Powder Magazine <-> Harbor Morgue)
  if (rombieZone !== 'exterior' && playerZone !== 'exterior') {
    let targetRoomForDoor: 'powder_magazine' | 'harbor_morgue' = 'powder_magazine';
    let crossDir = 1; // +1 crosses West->East, -1 crosses East->West

    if (rombieZone === 'powder_magazine') {
      targetRoomForDoor = 'powder_magazine';
      crossDir = 1; // Powder Magazine (-X) -> Armory (+X)
    } else if (rombieZone === 'harbor_morgue') {
      targetRoomForDoor = 'harbor_morgue';
      crossDir = -1; // Harbor Morgue (+X) -> Armory (-X)
    } else if (playerZone === 'powder_magazine') {
      targetRoomForDoor = 'powder_magazine';
      crossDir = -1; // Armory (+X) -> Powder Magazine (-X)
    } else {
      targetRoomForDoor = 'harbor_morgue';
      crossDir = 1; // Armory (-X) -> Harbor Morgue (+X)
    }

    let door: ArmoryDoorState | undefined;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (d.targetRoom === targetRoomForDoor) {
        door = d;
        break;
      }
      if (!door && ((targetRoomForDoor === 'powder_magazine' && d.label === 'West') || (targetRoomForDoor === 'harbor_morgue' && d.label === 'East'))) {
        door = d;
      }
    }

    if (door) {
      if (door.isOpen || door.broken || door.unlocked) {
        if (door.axis === 'z') {
          // Align to doorway centerline before crossing so zombies never snag on door jambs
          if (Math.abs(rz - door.z) > 0.65 && Math.abs(rx - door.x) < 2.4) {
            out.x = door.x - crossDir * 1.15;
            out.z = door.z;
          } else {
            out.x = door.x + crossDir * 0.95;
            out.z = door.z;
          }
        } else {
          out.x = door.x;
          out.z = door.z + (playerZ >= door.z ? 0.95 : -0.95);
        }
        return out;
      }
      // Door still locked: steer cleanly up to threshold without wall-sliding stall
      out.x = door.axis === 'z' ? door.x - crossDir * 0.85 : door.x;
      out.z = door.z;
      return out;
    }
  }

  // 2. Exterior zombie routing to boarded windows of the player's current room
  if (playerZone !== 'exterior' && rombieZone === 'exterior' && windows.length > 0) {
    let matchCount = 0;
    for (let i = 0; i < windows.length; i++) {
      if (windows[i].room === playerZone) matchCount++;
    }
    const useAll = matchCount === 0;
    const poolSize = useAll ? windows.length : matchCount;
    const preferredSlot = Math.abs(zombieIndex) % poolSize;

    let bestIdx = -1;
    let bestScore = Infinity;
    let slotCursor = 0;
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      if (!useAll && w.room !== playerZone) continue;
      const dist = Math.hypot(rx - w.exteriorX, rz - w.exteriorZ);
      const unboarded = w.boardsRemaining === 0;
      const weight = unboarded ? 0.55 : 0.9;
      const slotBias = slotCursor === preferredSlot ? -8.5 : 0;
      const score = dist * weight + slotBias;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
      slotCursor++;
    }

    if (bestIdx >= 0) {
      const w = windows[bestIdx];
      if (w.axis === 'z') {
        if (w.exteriorDir > 0) {
          // East-facing exterior window (e.g., Harbor Morgue East)
          if (rx < ra.minX + 0.25 && rz > ra.minZ - 0.2 && rz < ra.maxZ + 0.2) {
            out.x = westOuterX;
            out.z = rz >= w.z ? southOuterZ : northOuterZ;
            return out;
          }
          if (rx < w.maxX + 0.15) {
            out.x = eastOuterX;
            out.z = rz >= w.z ? southOuterZ : northOuterZ;
            return out;
          }
        } else {
          // West-facing exterior window (e.g., Powder Magazine West)
          if (rx > rb.maxX - 0.25 && rz > rb.minZ - 0.2 && rz < rb.maxZ + 0.2) {
            out.x = eastOuterX;
            out.z = rz >= w.z ? southOuterZ : northOuterZ;
            return out;
          }
          if (rx > w.minX - 0.15) {
            out.x = westOuterX;
            out.z = rz >= w.z ? southOuterZ : northOuterZ;
            return out;
          }
        }
        out.x = w.exteriorX;
        out.z = w.exteriorZ;
        return out;
      } else {
        if (w.exteriorDir < 0) {
          // North-facing exterior window (Armory North or Powder Magazine North)
          if (rz > ra.maxZ - 0.2 && rx > ra.minX - 0.35 && rx < rb.maxX + 0.35) {
            out.x = rx >= 0 ? eastOuterX : westOuterX;
            out.z = southOuterZ;
            return out;
          }
          if (rz > w.minZ - 0.15) {
            // Route around compound outer flanks if blocked by Room A/B/Armory body
            if (w.room === 'armory' && rx > ra.minX - 0.2 && rx < rb.maxX + 0.2 && rz > ab.minZ - 0.15) {
              out.x = rx >= 0 ? eastOuterX : westOuterX;
              out.z = northOuterZ;
              return out;
            }
            if (w.room !== 'armory' && rz > ra.minZ - 0.15) {
              out.x = rx >= 0 ? eastOuterX : westOuterX;
              out.z = northOuterZ;
              return out;
            }
          }
        } else {
          // South-facing exterior window (Armory South or Harbor Morgue South)
          if (rz < ra.minZ + 0.2 && rx > ra.minX - 0.35 && rx < rb.maxX + 0.35) {
            out.x = rx >= 0 ? eastOuterX : westOuterX;
            out.z = northOuterZ;
            return out;
          }
          if (rz < w.maxZ + 0.15) {
            if (w.room === 'armory' && rx > ra.minX - 0.2 && rx < rb.maxX + 0.2 && rz < ab.maxZ + 0.15) {
              out.x = rx >= 0 ? eastOuterX : westOuterX;
              out.z = southOuterZ;
              return out;
            }
            if (w.room !== 'armory' && rz < ra.maxZ + 0.15) {
              out.x = rx >= 0 ? eastOuterX : westOuterX;
              out.z = southOuterZ;
              return out;
            }
          }
        }
        out.x = w.exteriorX;
        out.z = w.exteriorZ;
        return out;
      }
    }
  }

  // 3. Zombie inside a room while target is exterior: exit straight through passable doorway if any
  let exitDoor: ArmoryDoorState | undefined;
  let bestExitDist = Infinity;
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (!d.isOpen && !d.broken) continue;
    const dist = Math.hypot(rx - d.x, rz - d.z);
    if (dist < bestExitDist) {
      bestExitDist = dist;
      exitDoor = d;
    }
  }
  if (exitDoor) {
    if (exitDoor.axis === 'x') {
      out.x = exitDoor.x;
      out.z = exitDoor.z + (playerZ >= exitDoor.z ? 0.85 : -0.85);
    } else {
      out.x = exitDoor.x + (playerX >= exitDoor.x ? 0.85 : -0.85);
      out.z = exitDoor.z;
    }
    return out;
  }

  out.x = playerX;
  out.z = playerZ;
  return out;
}

interface DoorVisual {
  root: THREE.Group;
  hingeGroup: THREE.Group;
  leafMesh: THREE.Mesh;
  leafMat: THREE.MeshLambertMaterial;
  headerLampMat: THREE.MeshBasicMaterial;
  lastLampUnlocked: boolean;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarFillMat: THREE.MeshBasicMaterial;
  lastHpRatio: number;
}

interface WindowVisual {
  root: THREE.Group;
  planks: THREE.Mesh[];
  plankMat: THREE.MeshLambertMaterial;
  lastBoards: number;
}

const DOOR_HEADER_LOCKED_HEX = 0xffb84d; // Warm amber when locked
const DOOR_HEADER_OPEN_HEX = 0x3ef0a0;   // Cursed emerald when unlocked/open

export class ArmoryDoorSystem {
  public readonly doors: ArmoryDoorState[];
  public readonly windows: ArmoryWindowState[];
  public readonly doorLeafMeshes: THREE.Mesh[] = [];
  private readonly visuals: DoorVisual[] = [];
  private readonly windowVisuals: WindowVisual[] = [];
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly doorwayBlockedScratch: boolean[];
  private readonly doorwayKeepOpenScratch: boolean[];

  constructor(scene: THREE.Scene) {
    this.group.name = 'ArmoryDoorsGroup';
    this.doors = createInitialArmoryDoors();
    this.windows = createInitialArmoryWindows();
    this.doorwayBlockedScratch = this.doors.map(() => false);
    this.doorwayKeepOpenScratch = this.doors.map(() => false);

    const w = ARMORY_DOOR_CONFIG.doorWidth;
    const h = ARMORY_DOOR_CONFIG.doorHeight;
    const wallH = ARMORY_DOOR_CONFIG.wallHeight;
    const t = ARMORY_DOOR_CONFIG.doorThickness;
    const vpMin = ARMORY_DOOR_CONFIG.viewportMinY;
    const vpMax = ARMORY_DOOR_CONFIG.viewportMaxY;
    const stileW = ARMORY_DOOR_CONFIG.stileWidth;
    const leafW = w - 0.04;
    const vpH = vpMax - vpMin;
    const upperH = h - vpMax;
    const headerH = wallH - h;

    // Merged wooden door leaf with open central firing viewport (y: 1.05..1.65m)
    const lowerSlab = new THREE.BoxGeometry(leafW, vpMin, t);
    lowerSlab.translate(leafW * 0.5, vpMin * 0.5, 0);

    const upperSlab = new THREE.BoxGeometry(leafW, upperH, t);
    upperSlab.translate(leafW * 0.5, vpMax + upperH * 0.5, 0);

    const leftStile = new THREE.BoxGeometry(stileW, vpH, t);
    leftStile.translate(stileW * 0.5, vpMin + vpH * 0.5, 0);

    const rightStile = new THREE.BoxGeometry(stileW, vpH, t);
    rightStile.translate(leafW - stileW * 0.5, vpMin + vpH * 0.5, 0);

    const leafGeo = mergeGeometries([lowerSlab, upperSlab, leftStile, rightStile], false);
    lowerSlab.dispose();
    upperSlab.dispose();
    leftStile.dispose();
    rightStile.dispose();
    this.geometries.push(leafGeo);

    // Merged iron hardware: cross braces + sill plate + 3 thin non-collidable viewport bars
    const braceTopGeo = new THREE.BoxGeometry(leafW - 0.1, 0.14, t + 0.05);
    braceTopGeo.translate(leafW * 0.5, vpMax + 0.18, 0);
    const braceBotGeo = new THREE.BoxGeometry(leafW - 0.1, 0.14, t + 0.05);
    braceBotGeo.translate(leafW * 0.5, vpMin - 0.14, 0);
    const sillLipGeo = new THREE.BoxGeometry(leafW - stileW * 1.4, 0.06, t + 0.07);
    sillLipGeo.translate(leafW * 0.5, vpMin + 0.02, 0);

    const ironParts: THREE.BufferGeometry[] = [braceTopGeo, braceBotGeo, sillLipGeo];
    const barSpan = leafW - stileW * 2;
    for (let b = 1; b <= 3; b++) {
      const barGeo = new THREE.BoxGeometry(0.03, vpH - 0.04, 0.03);
      barGeo.translate(stileW + (barSpan * b) / 4, vpMin + vpH * 0.5, 0);
      ironParts.push(barGeo);
    }
    const leafIronGeo = mergeGeometries(ironParts, false);
    for (let p = 0; p < ironParts.length; p++) ironParts[p].dispose();
    this.geometries.push(leafIronGeo);

    const handleGeo = new THREE.BoxGeometry(0.1, 0.22, t + 0.1);
    handleGeo.translate(w - 0.24, vpMin - 0.22, 0);
    this.geometries.push(handleGeo);

    // Doorway lintel (fills 2.60m .. 4.60m) & side jambs (0 .. 2.60m) + header status lamp geometry
    const frameTopGeo = new THREE.BoxGeometry(w + 0.24, headerH, t + 0.22);
    const frameHeaderTrimGeo = new THREE.BoxGeometry(w + 0.28, 0.09, t + 0.26);
    const headerLampHousingGeo = new THREE.BoxGeometry(0.68, 0.16, t + 0.34);
    const headerLampBulbGeo = new THREE.BoxGeometry(0.56, 0.1, t + 0.38);
    this.geometries.push(frameTopGeo, frameHeaderTrimGeo, headerLampHousingGeo, headerLampBulbGeo);

    const frameSideGeo = new THREE.BoxGeometry(0.14, h, t + 0.2);
    this.geometries.push(frameSideGeo);

    const lintelMat = new THREE.MeshLambertMaterial({
      color: 0x4f5c6b,
      emissive: 0x252e3a,
      flatShading: true,
    });
    const ironMat = new THREE.MeshLambertMaterial({
      color: 0x313b47,
      emissive: 0x0e131a,
      flatShading: true,
    });
    const brassMat = new THREE.MeshLambertMaterial({
      color: 0xd4a442,
      emissive: 0x1a1204,
      flatShading: true,
    });
    const windowTimberMat = new THREE.MeshLambertMaterial({
      color: 0x4a311e,
      emissive: 0x0d0804,
      flatShading: true,
    });
    const hpBgGeo = new THREE.PlaneGeometry(
      ARMORY_DOOR_CONFIG.hpBarWidth + 0.08,
      ARMORY_DOOR_CONFIG.hpBarHeight + 0.06
    );
    const hpFillGeo = new THREE.PlaneGeometry(
      ARMORY_DOOR_CONFIG.hpBarWidth,
      ARMORY_DOOR_CONFIG.hpBarHeight
    );
    const hpBgMat = new THREE.MeshBasicMaterial({
      color: 0x09121c,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.geometries.push(hpBgGeo, hpFillGeo);
    this.materials.push(lintelMat, ironMat, brassMat, windowTimberMat, hpBgMat);

    // 1. Build Main Buyable Entrance Door(s)
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      const root = new THREE.Group();
      root.position.set(d.x, 0, d.z);
      if (d.axis === 'z') {
        root.rotation.y = -Math.PI / 2;
      }

      const lintel = new THREE.Mesh(frameTopGeo, lintelMat);
      lintel.position.set(0, h + headerH * 0.5, 0);
      root.add(lintel);

      const lintelTrim = new THREE.Mesh(frameHeaderTrimGeo, brassMat);
      lintelTrim.position.set(0, h + 0.045, 0);
      root.add(lintelTrim);

      // Emissive doorway header status lamp (amber locked -> emerald open, visible on both sides)
      const headerLampHousing = new THREE.Mesh(headerLampHousingGeo, brassMat);
      headerLampHousing.position.set(0, h + 0.28, 0);
      root.add(headerLampHousing);

      const headerLampMat = new THREE.MeshBasicMaterial({ color: DOOR_HEADER_LOCKED_HEX });
      this.materials.push(headerLampMat);
      const headerLampBulb = new THREE.Mesh(headerLampBulbGeo, headerLampMat);
      headerLampBulb.position.set(0, h + 0.28, 0);
      root.add(headerLampBulb);

      const jambL = new THREE.Mesh(frameSideGeo, ironMat);
      jambL.position.set(-w * 0.5 - 0.03, h * 0.5, 0);
      root.add(jambL);

      const jambR = new THREE.Mesh(frameSideGeo, ironMat);
      jambR.position.set(w * 0.5 + 0.03, h * 0.5, 0);
      root.add(jambR);

      const hingeGroup = new THREE.Group();
      hingeGroup.position.set(-(halfWidthOffset(w) - 0.02), 0, 0);
      root.add(hingeGroup);

      const leafMat = new THREE.MeshLambertMaterial({
        color: 0x7c4f2d,
        emissive: 0x120a04,
        flatShading: true,
      });
      this.materials.push(leafMat);

      const leafMesh = new THREE.Mesh(leafGeo, leafMat);
      leafMesh.userData = { armoryDoorIndex: i };
      hingeGroup.add(leafMesh);
      this.doorLeafMeshes.push(leafMesh);

      const leafIron = new THREE.Mesh(leafIronGeo, ironMat);
      const handle = new THREE.Mesh(handleGeo, brassMat);
      hingeGroup.add(leafIron, handle);

      const hpBarGroup = new THREE.Group();
      hpBarGroup.position.set(d.x, ARMORY_DOOR_CONFIG.hpBarY, d.z);
      hpBarGroup.visible = false;

      const hpBg = new THREE.Mesh(hpBgGeo, hpBgMat);
      hpBarGroup.add(hpBg);

      const hpBarFillMat = new THREE.MeshBasicMaterial({
        color: 0x22e577,
        side: THREE.DoubleSide,
      });
      this.materials.push(hpBarFillMat);

      const hpBarFill = new THREE.Mesh(hpFillGeo, hpBarFillMat);
      hpBarFill.position.z = 0.01;
      hpBarGroup.add(hpBarFill);
      this.group.add(hpBarGroup);

      this.group.add(root);
      this.visuals.push({
        root,
        hingeGroup,
        leafMesh,
        leafMat,
        headerLampMat,
        lastLampUnlocked: false,
        hpBarGroup,
        hpBarFill,
        hpBarFillMat,
        lastHpRatio: 1,
      });
    }

    // 2. Build Polished Architectural Boarded Armory Windows (East & North secondary openings)
    const winSpan = ARMORY_WINDOW_CONFIG.frameSpan;
    const winOpenW = ARMORY_WINDOW_CONFIG.openingWidth;
    const winSillY = ARMORY_WINDOW_CONFIG.sillY;
    const winLintelY = ARMORY_WINDOW_CONFIG.lintelY;
    const winOpenH = ARMORY_WINDOW_CONFIG.openingHeight;
    const winWallThick = ARMORY_WINDOW_CONFIG.thickness;
    const jambW = (winSpan - winOpenW) * 0.5; // 0.20m each side

    // Merged beveled stone frame around clear 1.6m x 1.2m opening
    const sillStoneGeo = new THREE.BoxGeometry(winSpan, winSillY, winWallThick);
    sillStoneGeo.translate(0, winSillY * 0.5, 0);

    const sillPlinthGeo = new THREE.BoxGeometry(winSpan + 0.08, 0.44, winWallThick + 0.08);
    sillPlinthGeo.translate(0, 0.22, 0);

    // Beveled projecting stone sill ledge + lower chamfer lip
    const sillLedgeGeo = new THREE.BoxGeometry(winOpenW + 0.28, 0.085, winWallThick + 0.18);
    sillLedgeGeo.translate(0, winSillY - 0.025, 0);
    const sillChamferGeo = new THREE.BoxGeometry(winOpenW + 0.2, 0.055, winWallThick + 0.12);
    sillChamferGeo.translate(0, winSillY - 0.09, 0);

    const lintelStoneGeo = new THREE.BoxGeometry(
      winSpan,
      wallH - winLintelY,
      winWallThick
    );
    lintelStoneGeo.translate(0, winLintelY + (wallH - winLintelY) * 0.5, 0);

    // Outer stone corner trim accents flanking the frame
    const cornerAccentGeoL = new THREE.BoxGeometry(0.11, winOpenH + 0.22, winWallThick + 0.1);
    cornerAccentGeoL.translate(-(winOpenW * 0.5 + 0.15), winSillY + winOpenH * 0.5, 0);
    const cornerAccentGeoR = new THREE.BoxGeometry(0.11, winOpenH + 0.22, winWallThick + 0.1);
    cornerAccentGeoR.translate(winOpenW * 0.5 + 0.15, winSillY + winOpenH * 0.5, 0);

    const winJambLGeo = new THREE.BoxGeometry(jambW, winOpenH, winWallThick);
    winJambLGeo.translate(-(winOpenW * 0.5 + jambW * 0.5), winSillY + winOpenH * 0.5, 0);

    const winJambRGeo = new THREE.BoxGeometry(jambW, winOpenH, winWallThick);
    winJambRGeo.translate(winOpenW * 0.5 + jambW * 0.5, winSillY + winOpenH * 0.5, 0);

    const stoneParts: THREE.BufferGeometry[] = [
      sillStoneGeo,
      sillPlinthGeo,
      sillLedgeGeo,
      sillChamferGeo,
      lintelStoneGeo,
      cornerAccentGeoL,
      cornerAccentGeoR,
      winJambLGeo,
      winJambRGeo,
    ];
    const winStoneGeo = mergeGeometries(stoneParts, false);
    for (let s = 0; s < stoneParts.length; s++) stoneParts[s].dispose();
    this.geometries.push(winStoneGeo);

    // Merged heavy timber sill cap, recessed side jamb reveals, header lintel + corbels & 6 plank-seating brackets
    const plankOffsetsY = [1.05, 1.24, 1.43, 1.62, 1.81, 2.00];
    const sillCapGeo = new THREE.BoxGeometry(winOpenW + 0.16, 0.05, winWallThick + 0.09);
    sillCapGeo.translate(0, winSillY + 0.015, 0);
    const lintelTimberGeo = new THREE.BoxGeometry(winOpenW + 0.34, 0.11, winWallThick + 0.14);
    lintelTimberGeo.translate(0, winLintelY + 0.045, 0);
    const corbelLGeo = new THREE.BoxGeometry(0.14, 0.12, winWallThick + 0.12);
    corbelLGeo.translate(-(winOpenW * 0.5 + 0.06), winLintelY - 0.04, 0);
    const corbelRGeo = new THREE.BoxGeometry(0.14, 0.12, winWallThick + 0.12);
    corbelRGeo.translate(winOpenW * 0.5 + 0.06, winLintelY - 0.04, 0);
    const trimJambLGeo = new THREE.BoxGeometry(0.075, winOpenH + 0.02, winWallThick + 0.06);
    trimJambLGeo.translate(-(winOpenW * 0.5 + 0.02), winSillY + winOpenH * 0.5, 0);
    const trimJambRGeo = new THREE.BoxGeometry(0.075, winOpenH + 0.02, winWallThick + 0.06);
    trimJambRGeo.translate(winOpenW * 0.5 + 0.02, winSillY + winOpenH * 0.5, 0);

    const trimParts: THREE.BufferGeometry[] = [
      sillCapGeo,
      lintelTimberGeo,
      corbelLGeo,
      corbelRGeo,
      trimJambLGeo,
      trimJambRGeo,
    ];
    for (let b = 0; b < plankOffsetsY.length; b++) {
      const seatZ = b % 2 === 0 ? 0.155 : -0.155;
      const bracketL = new THREE.BoxGeometry(0.09, 0.095, 0.095);
      bracketL.translate(-(winOpenW * 0.5 + 0.015), plankOffsetsY[b], seatZ);
      const bracketR = new THREE.BoxGeometry(0.09, 0.095, 0.095);
      bracketR.translate(winOpenW * 0.5 + 0.015, plankOffsetsY[b], seatZ);
      trimParts.push(bracketL, bracketR);
    }

    const winTrimGeo = mergeGeometries(trimParts, false);
    for (let tIdx = 0; tIdx < trimParts.length; tIdx++) trimParts[tIdx].dispose();
    this.geometries.push(winTrimGeo);

    // Single shared plank geometry reused across all 6 boards x 2 windows (zero runtime allocation)
    const plankGeo = new THREE.BoxGeometry(winOpenW + 0.14, 0.125, 0.055);
    this.geometries.push(plankGeo);

    const plankAnglesZ = [0.045, -0.05, 0.03, -0.04, 0.05, -0.035];
    const plankOffsetsZ = [0.16, -0.15, 0.14, -0.16, 0.15, -0.14];

    for (let i = 0; i < this.windows.length; i++) {
      const win = this.windows[i];
      const root = new THREE.Group();
      root.name = `ArmoryWindow_${win.label}`;
      root.position.set(win.x, 0, win.z);
      if (win.axis === 'z') {
        root.rotation.y = -Math.PI / 2;
      }

      const stoneMesh = new THREE.Mesh(winStoneGeo, lintelMat);
      const trimMesh = new THREE.Mesh(winTrimGeo, windowTimberMat);
      root.add(stoneMesh, trimMesh);

      const plankMat = new THREE.MeshLambertMaterial({
        color: 0x8b5b34,
        emissive: 0x160c04,
        flatShading: true,
      });
      this.materials.push(plankMat);

      const planks: THREE.Mesh[] = [];
      for (let b = 0; b < ARMORY_WINDOW_CONFIG.maxBoards; b++) {
        const plank = new THREE.Mesh(plankGeo, plankMat);
        plank.position.set(0, plankOffsetsY[b], plankOffsetsZ[b]);
        plank.rotation.z = plankAnglesZ[b];
        plank.visible = true;
        root.add(plank);
        planks.push(plank);
      }

      this.group.add(root);
      this.windowVisuals.push({
        root,
        planks,
        plankMat,
        lastBoards: ARMORY_WINDOW_CONFIG.maxBoards,
      });
    }

    scene.add(this.group);
  }

  public syncPurchasedDoors(armoryDoorsUnlocked: readonly boolean[]): void {
    for (let i = 0; i < this.doors.length; i++) {
      const unlocked = Boolean(armoryDoorsUnlocked[i]);
      const d = this.doors[i];
      if (unlocked && !d.unlocked) {
        unlockArmoryDoor(d);
      }
    }
  }

  public reset(): void {
    const freshDoors = createInitialArmoryDoors();
    for (let i = 0; i < this.doors.length; i++) {
      Object.assign(this.doors[i], freshDoors[i]);
      const v = this.visuals[i];
      v.hingeGroup.visible = true;
      v.hingeGroup.rotation.y = 0;
      v.leafMat.color.setHex(0x7c4f2d);
      v.leafMat.emissive.setHex(0x120a04);
      v.headerLampMat.color.setHex(DOOR_HEADER_LOCKED_HEX);
      v.lastLampUnlocked = false;
      v.hpBarGroup.visible = false;
      v.lastHpRatio = 1;
    }

    const freshWindows = createInitialArmoryWindows();
    for (let i = 0; i < this.windows.length; i++) {
      Object.assign(this.windows[i], freshWindows[i]);
      this.syncWindowVisual(i);
    }
  }

  public syncWindowVisual(index: number): void {
    const w = this.windows[index];
    const v = this.windowVisuals[index];
    if (!w || !v) return;
    v.lastBoards = w.boardsRemaining;
    for (let b = 0; b < v.planks.length; b++) {
      v.planks[b].visible = b < w.boardsRemaining;
    }
  }

  public toggleDoor(index: number): boolean {
    const d = this.doors[index];
    if (!d) return false;
    return toggleArmoryDoor(d);
  }

  public damageDoor(index: number, amount: number): boolean {
    const d = this.doors[index];
    if (!d) return false;
    return damageArmoryDoor(d, amount);
  }

  public damageWindowBoard(index: number, count = 1): boolean {
    const w = this.windows[index];
    if (!w) return false;
    const ripped = damageArmoryWindowBoard(w, count);
    if (ripped) this.syncWindowVisual(index);
    return ripped;
  }

  public repairWindowBoard(index: number, count = 1): boolean {
    const w = this.windows[index];
    if (!w) return false;
    const repaired = repairArmoryWindowBoard(w, count);
    if (repaired) this.syncWindowVisual(index);
    return repaired;
  }

  public findNearestInteractableDoor(x: number, z: number): { index: number; distSq: number } | null {
    const maxSq = ARMORY_DOOR_CONFIG.interactRange * ARMORY_DOOR_CONFIG.interactRange;
    let bestIdx = -1;
    let bestSq = maxSq;
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      const dx = x - d.x;
      const dz = z - d.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestSq) {
        bestSq = dSq;
        bestIdx = i;
      }
    }
    return bestIdx >= 0 ? { index: bestIdx, distSq: bestSq } : null;
  }

  public findNearestRepairableWindow(
    x: number,
    z: number
  ): { index: number; distSq: number } | null {
    return findNearestRepairableArmoryWindow(x, z, this.windows);
  }

  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number,
    isZombie: boolean,
    out: CirclePushResult = { x, z },
    skipWindowSills = false
  ): CirclePushResult {
    resolveArmoryDoorCollision(x, z, radius, this.doors, isZombie, out);
    return resolveArmoryWindowCollision(out.x, out.z, radius, this.windows, skipWindowSills, out);
  }

  public findBlockingDoor(x: number, z: number, radius: number): number {
    return findBlockingArmoryDoor(x, z, radius, this.doors);
  }

  public findApproachingWindow(x: number, z: number, radius: number): number {
    return findApproachingArmoryWindow(x, z, radius, this.windows);
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    playerX: number,
    playerZ: number,
    rombies: ReadonlyArray<{ active: boolean; isDying: boolean; x: number; z: number }>,
    riotNpcs?: readonly DoorAutoCloseRiotActor[],
    onDoorAutoClosed?: (doorIndex: number) => void
  ): void {
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      let occupied =
        playerX >= d.minX - 0.55 &&
        playerX <= d.maxX + 0.55 &&
        playerZ >= d.minZ - 0.55 &&
        playerZ <= d.maxZ + 0.55;
      if (!occupied && d.broken) {
        for (let r = 0; r < rombies.length; r++) {
          const rm = rombies[r];
          if (!rm.active || rm.isDying) continue;
          if (
            rm.x >= d.minX - 0.5 &&
            rm.x <= d.maxX + 0.5 &&
            rm.z >= d.minZ - 0.5 &&
            rm.z <= d.maxZ + 0.5
          ) {
            occupied = true;
            break;
          }
        }
      }
      this.doorwayBlockedScratch[i] = occupied;
      this.doorwayKeepOpenScratch[i] = isArmoryDoorwayKeepOpenNeeded(
        d,
        playerX,
        playerZ,
        riotNpcs
      );
    }

    stepArmoryDoors(
      this.doors,
      dt,
      this.doorwayBlockedScratch,
      this.doorwayKeepOpenScratch,
      onDoorAutoClosed
    );

    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      const v = this.visuals[i];
      v.hingeGroup.visible = !d.broken;
      v.hingeGroup.rotation.y = d.currentAngle;

      if (d.hitFlashTimer > 0) {
        v.leafMat.emissive.setHex(0x662211);
      } else {
        v.leafMat.emissive.setHex(0x120a04);
      }

      const lampOpen = d.unlocked || d.broken;
      if (lampOpen !== v.lastLampUnlocked) {
        v.lastLampUnlocked = lampOpen;
        v.headerLampMat.color.setHex(lampOpen ? DOOR_HEADER_OPEN_HEX : DOOR_HEADER_LOCKED_HEX);
      }

      if (d.hp < d.maxHp) {
        v.hpBarGroup.visible = true;
        v.hpBarGroup.quaternion.copy(camera.quaternion);
        const ratio = Math.max(0.02, d.hp / d.maxHp);
        if (Math.abs(ratio - v.lastHpRatio) > 0.01) {
          v.lastHpRatio = ratio;
          v.hpBarFill.scale.x = ratio;
          v.hpBarFill.position.x = -(1 - ratio) * ARMORY_DOOR_CONFIG.hpBarWidth * 0.5;
          if (ratio > 0.55) v.hpBarFillMat.color.setHex(0x22e577);
          else if (ratio > 0.28) v.hpBarFillMat.color.setHex(0xf4be42);
          else v.hpBarFillMat.color.setHex(0xff3b3b);
        }
      } else {
        v.hpBarGroup.visible = false;
        v.lastHpRatio = 1;
      }
    }

    for (let i = 0; i < this.windows.length; i++) {
      const w = this.windows[i];
      const v = this.windowVisuals[i];
      if (w.hitFlashTimer > 0) {
        w.hitFlashTimer = Math.max(0, w.hitFlashTimer - dt);
        v.plankMat.emissive.setHex(0x662211);
      } else {
        v.plankMat.emissive.setHex(0x160c04);
      }
      if (v.lastBoards !== w.boardsRemaining) {
        this.syncWindowVisual(i);
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.group.removeFromParent();
  }
}

function halfWidthOffset(w: number): number {
  return w * 0.5;
}
