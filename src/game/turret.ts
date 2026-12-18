import * as THREE from 'three';
import { raycastArenaObstacles, raycastArmoryDoors, raycastArmoryWindows } from './hitboxes';
import type { ArmoryDoorState, ArmoryWindowState } from './armory';

/**
 * Balanced wave-scaled constants for deployable cover auto-turrets.
 * Exposed cleanly for tuning and deterministic unit tests.
 */
export const TURRET_BASE_DAMAGE = 22;
export const TURRET_WAVE_SCALE = 0.14;
export const TURRET_FIRE_INTERVAL_S = 0.36;
export const TURRET_RANGE_M = 8.5;
export const TURRET_FRONT_CONE_DEG = 156;
export const TURRET_HALF_CONE_RAD = ((TURRET_FRONT_CONE_DEG * 0.5) * Math.PI) / 180;
export const TURRET_FRONT_CONE_COS = Math.cos(TURRET_HALF_CONE_RAD);
export const TURRET_MAX_LOCAL_YAW = TURRET_HALF_CONE_RAD;
export const TURRET_YAW_DAMP_SPEED = 14.0;
export const TURRET_BARREL_RECOIL_KICK = 0.055;
export const TURRET_BARREL_RECOIL_RECOVERY = 18.0;
export const TURRET_TRACER_COLOR = 0xffcf5c;
export const TURRET_AWARDS_POINTS = true;

// Local mount offsets on front center exterior lip of sandbag barricade (facing outward -Z)
export const TURRET_PIVOT_LOCAL_Y = 0.76;
export const TURRET_PIVOT_LOCAL_Z = -0.29;
export const TURRET_MUZZLE_LOCAL_Y = 0.01;
export const TURRET_MUZZLE_LOCAL_Z = -0.29;

export interface BarricadeTurretState {
  active: boolean;
  mountMesh: THREE.Mesh;
  headGroup: THREE.Group;
  barrelGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  currentYaw: number;
  targetYaw: number;
  recoilOffset: number;
  fireCooldown: number;
  targetRombieIndex: number;
  muzzleWorldX: number;
  muzzleWorldY: number;
  muzzleWorldZ: number;
}

export interface TurretBarricadeLike {
  active: boolean;
  x: number;
  z: number;
  yaw: number;
  cosYaw: number;
  sinYaw: number;
  hp: number;
  root?: { scale: { y: number } };
  turret: BarricadeTurretState;
}

export interface TurretTargetRombieLike {
  index: number;
  active: boolean;
  isDying: boolean;
  x: number;
  z: number;
  targetBarricadeIndex: number;
}

export interface TurretShotEvent {
  barricadeIndex: number;
  targetIndex: number;
  muzzleX: number;
  muzzleY: number;
  muzzleZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  damage: number;
  dirX: number;
  dirZ: number;
  tracerColor: number;
}

export interface TurretTargetSelection {
  targetIndex: number;
  targetYaw: number;
  distance: number;
  isAttacker: boolean;
}

// Pre-allocated scratch vectors for zero-GC LOS raycasts and output
const _losOrigin = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _defaultSelection: TurretTargetSelection = {
  targetIndex: -1,
  targetYaw: 0,
  distance: Infinity,
  isAttacker: false,
};
const _shotEvent: TurretShotEvent = {
  barricadeIndex: -1,
  targetIndex: -1,
  muzzleX: 0,
  muzzleY: 0,
  muzzleZ: 0,
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  damage: TURRET_BASE_DAMAGE,
  dirX: 0,
  dirZ: -1,
  tracerColor: TURRET_TRACER_COLOR,
};

/**
 * Computes wave-scaled normal damage so the turret remains useful without one-shotting bosses.
 */
export function calculateTurretDamage(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.round(TURRET_BASE_DAMAGE * (1 + (safeWave - 1) * TURRET_WAVE_SCALE));
}

/**
 * Updates cached world-space muzzle coordinates with zero heap allocations.
 */
export function syncTurretMuzzleWorld(
  barX: number,
  barZ: number,
  barCosYaw: number,
  barSinYaw: number,
  barYaw: number,
  barScaleY: number,
  turret: BarricadeTurretState
): void {
  const pivotWorldX = barX + TURRET_PIVOT_LOCAL_Z * barSinYaw;
  const pivotWorldY = TURRET_PIVOT_LOCAL_Y * barScaleY;
  const pivotWorldZ = barZ + TURRET_PIVOT_LOCAL_Z * barCosYaw;

  const worldYaw = barYaw + turret.currentYaw;
  const muzzleLz = TURRET_MUZZLE_LOCAL_Z + turret.recoilOffset;
  turret.muzzleWorldX = pivotWorldX + muzzleLz * Math.sin(worldYaw);
  turret.muzzleWorldY = pivotWorldY + TURRET_MUZZLE_LOCAL_Y * barScaleY;
  turret.muzzleWorldZ = pivotWorldZ + muzzleLz * Math.cos(worldYaw);
}

/**
 * Clear line-of-sight check preventing barricade turrets from shooting through solid walls
 * or closed Armory doors (zero allocations).
 */
export function hasTurretLineOfSight(
  ox: number,
  oy: number,
  oz: number,
  tx: number,
  ty: number,
  tz: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  windows: readonly ArmoryWindowState[] = []
): boolean {
  const dx = tx - ox;
  const dy = ty - oy;
  const dz = tz - oz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.08) return true;

  _losOrigin.set(ox, oy, oz);
  _losDir.set(dx / dist, dy / dist, dz / dist);

  let blockDist = raycastArenaObstacles(_losOrigin, _losDir, dist, pierUnlocked);
  if (doors.length > 0) {
    blockDist = raycastArmoryDoors(_losOrigin, _losDir, blockDist, doors);
  }
  if (windows.length > 0) {
    blockDist = raycastArmoryWindows(_losOrigin, _losDir, blockDist, windows);
  }
  return blockDist >= dist - 0.45;
}

/**
 * Pure zero-allocation front-cone target selector for a single barricade turret.
 * Prioritizes zombies actively bashing this barricade, then nearest approaching zombie in the front cone.
 */
export function selectTurretTarget(
  barricadeIndex: number,
  bar: Pick<TurretBarricadeLike, 'active' | 'x' | 'z' | 'cosYaw' | 'sinYaw' | 'hp' | 'root'>,
  rombies: readonly TurretTargetRombieLike[],
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  out: TurretTargetSelection = _defaultSelection,
  windows: readonly ArmoryWindowState[] = []
): TurretTargetSelection {
  out.targetIndex = -1;
  out.targetYaw = 0;
  out.distance = Infinity;
  out.isAttacker = false;

  if (!bar.active || bar.hp <= 0) return out;

  const scaleY = bar.root ? bar.root.scale.y : 1.0;
  const pivotX = bar.x + TURRET_PIVOT_LOCAL_Z * bar.sinYaw;
  const pivotY = (TURRET_PIVOT_LOCAL_Y + 0.05) * scaleY;
  const pivotZ = bar.z + TURRET_PIVOT_LOCAL_Z * bar.cosYaw;

  const maxRangeSq = TURRET_RANGE_M * TURRET_RANGE_M;

  let bestAttackerDistSq = Infinity;
  let bestApproachDistSq = Infinity;
  let bestAttackerIdx = -1;
  let bestApproachIdx = -1;
  let bestAttackerYaw = 0;
  let bestApproachYaw = 0;

  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i];
    if (!r.active || r.isDying) continue;

    const dx = r.x - pivotX;
    const dz = r.z - pivotZ;
    const distSq = dx * dx + dz * dz;
    if (distSq > maxRangeSq || distSq < 0.01) continue;

    // Transform offset into barricade local space (-Z is front outward face toward zombies)
    const localX = dx * bar.cosYaw - dz * bar.sinYaw;
    const localZ = dx * bar.sinYaw + dz * bar.cosYaw;
    const invDist = 1 / Math.sqrt(distSq);

    // Outward dot check: local -Z normalized component >= cos(halfCone)
    const frontDot = -localZ * invDist;
    if (frontDot < TURRET_FRONT_CONE_COS) continue;

    const isAttacker = r.targetBarricadeIndex === barricadeIndex;
    if (!isAttacker && bestAttackerIdx >= 0) continue; // Attacker already found in cone; skip non-attackers

    // Skip LOS check if worse than current best in the same priority tier
    if (isAttacker && distSq >= bestAttackerDistSq) continue;
    if (!isAttacker && distSq >= bestApproachDistSq) continue;

    if (!hasTurretLineOfSight(pivotX, pivotY, pivotZ, r.x, 1.12, r.z, pierUnlocked, doors, windows)) {
      continue;
    }

    const rawYaw = Math.atan2(-localX, -localZ);
    const clampedYaw = Math.max(-TURRET_MAX_LOCAL_YAW, Math.min(TURRET_MAX_LOCAL_YAW, rawYaw));

    if (isAttacker) {
      bestAttackerDistSq = distSq;
      bestAttackerIdx = r.index;
      bestAttackerYaw = clampedYaw;
    } else {
      bestApproachDistSq = distSq;
      bestApproachIdx = r.index;
      bestApproachYaw = clampedYaw;
    }
  }

  if (bestAttackerIdx >= 0) {
    out.targetIndex = bestAttackerIdx;
    out.targetYaw = bestAttackerYaw;
    out.distance = Math.sqrt(bestAttackerDistSq);
    out.isAttacker = true;
  } else if (bestApproachIdx >= 0) {
    out.targetIndex = bestApproachIdx;
    out.targetYaw = bestApproachYaw;
    out.distance = Math.sqrt(bestApproachDistSq);
    out.isAttacker = false;
  }

  return out;
}

/**
 * Throttled 15 Hz AI step for all barricade auto-turrets (zero per-frame heap allocations).
 * Evaluates targets, computes wave-scaled damage, and fires shots through `onShot`.
 */
export function stepBarricadeTurrets(
  aiDt: number,
  wave: number,
  barricades: readonly TurretBarricadeLike[],
  rombies: readonly TurretTargetRombieLike[],
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  onShot?: (event: TurretShotEvent) => void,
  windows: readonly ArmoryWindowState[] = []
): void {
  const shotDamage = calculateTurretDamage(wave);

  for (let bIdx = 0; bIdx < barricades.length; bIdx++) {
    const bar = barricades[bIdx];
    const turret = bar.turret;

    if (!bar.active || bar.hp <= 0 || !turret.active) {
      turret.targetRombieIndex = -1;
      continue;
    }

    if (turret.fireCooldown > 0) {
      turret.fireCooldown = Math.max(0, turret.fireCooldown - aiDt);
    }

    const sel = selectTurretTarget(bIdx, bar, rombies, pierUnlocked, doors, _defaultSelection, windows);
    if (sel.targetIndex < 0) {
      turret.targetRombieIndex = -1;
      turret.targetYaw = 0; // Relax cleanly back toward front center
      continue;
    }

    turret.targetRombieIndex = sel.targetIndex;
    turret.targetYaw = sel.targetYaw;

    // Wait until turret head finishes swinging within ~18 deg of target before firing
    let yawDiff = turret.targetYaw - turret.currentYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    if (Math.abs(yawDiff) > 0.34) continue;

    if (turret.fireCooldown > 0) continue;

    const target = rombies[sel.targetIndex];
    if (!target || !target.active || target.isDying) continue;

    // Fire shot!
    turret.fireCooldown = TURRET_FIRE_INTERVAL_S;
    turret.recoilOffset = TURRET_BARREL_RECOIL_KICK;

    const scaleY = bar.root ? bar.root.scale.y : 1.0;
    syncTurretMuzzleWorld(
      bar.x,
      bar.z,
      bar.cosYaw,
      bar.sinYaw,
      bar.yaw,
      scaleY,
      turret
    );

    const dx = target.x - turret.muzzleWorldX;
    const dz = target.z - turret.muzzleWorldZ;
    const horizLen = Math.hypot(dx, dz) || 1;

    _shotEvent.barricadeIndex = bIdx;
    _shotEvent.targetIndex = target.index;
    _shotEvent.muzzleX = turret.muzzleWorldX;
    _shotEvent.muzzleY = turret.muzzleWorldY;
    _shotEvent.muzzleZ = turret.muzzleWorldZ;
    _shotEvent.targetX = target.x;
    _shotEvent.targetY = 1.12;
    _shotEvent.targetZ = target.z;
    _shotEvent.damage = shotDamage;
    _shotEvent.dirX = dx / horizLen;
    _shotEvent.dirZ = dz / horizLen;
    _shotEvent.tracerColor = TURRET_TRACER_COLOR;

    onShot?.(_shotEvent);
  }
}
