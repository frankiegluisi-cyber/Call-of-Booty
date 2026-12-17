import * as THREE from 'three';
import { ARENA_OBSTACLES, CONFIG, RectObstacle } from './config';

export type HitZone = 'none' | 'body' | 'head';

export interface HitboxTarget {
  id: number;
  active: boolean;
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface HitResult {
  hit: boolean;
  targetIndex: number;
  targetId: number;
  zone: HitZone;
  distance: number;
  damageMultiplier: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export const HITBOX_SPEC = {
  // Aligned to ~1.88m Rombie mesh (feet at y = 0, skull centered around y = 1.66)
  headOffsetY: 1.65,
  headRadius: 0.25,       // Forgiving yet crisp headshot sphere
  bodyBottomY: 0.34,      // Lower capsule hemisphere center
  bodyTopY: 1.32,         // Upper capsule hemisphere center
  bodyRadius: 0.34,
  broadphaseCenterY: 0.98,
  broadphaseRadius: 1.25,
  headshotMultiplier: 2.5,
  bodyMultiplier: 1.0,
  headshotPriorityBias: 0.16, // Favors headshot on grazing chin/neck rays
} as const;

/**
 * Allocate once at module scope and pass into raycastRombies() to keep shots zero-GC.
 */
export function createHitResult(): HitResult {
  return {
    hit: false,
    targetIndex: -1,
    targetId: -1,
    zone: 'none',
    distance: Infinity,
    damageMultiplier: 1,
    hitX: 0,
    hitY: 0,
    hitZ: 0,
  };
}

/**
 * Zero-allocation analytical ray vs. sphere intersection.
 * Assumes (dx, dy, dz) is normalized. Returns hit distance t or -1 on miss.
 */
export function raySphereIntersect(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number,
  radius: number,
  maxDist: number
): number {
  const ocX = ox - cx;
  const ocY = oy - cy;
  const ocZ = oz - cz;
  const b = ocX * dx + ocY * dy + ocZ * dz;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;

  // Fast reject if ray starts outside sphere and points away
  if (c > 0 && b > 0) return -1;

  const disc = b * b - c;
  if (disc < 0) return -1;

  const sqrtDisc = Math.sqrt(disc);
  let t = -b - sqrtDisc;
  if (t < 0) t = -b + sqrtDisc;
  return t >= 0 && t <= maxDist ? t : -1;
}

/**
 * Zero-allocation analytical ray vs. vertical capsule intersection.
 * Capsule runs vertically along (cx, yMin..yMax, cz) with spherical endcaps of `radius`.
 */
export function rayVerticalCapsuleIntersect(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, yMin: number, yMax: number, cz: number,
  radius: number,
  maxDist: number
): number {
  let bestT = maxDist + 1;

  // 1. Infinite vertical cylinder wall check in XZ
  const a = dx * dx + dz * dz;
  if (a > 1e-8) {
    const ocX = ox - cx;
    const ocZ = oz - cz;
    const halfB = ocX * dx + ocZ * dz;
    const c = ocX * ocX + ocZ * ocZ - radius * radius;
    const disc = halfB * halfB - a * c;

    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const invA = 1 / a;
      const t0 = (-halfB - sqrtDisc) * invA;
      if (t0 >= 0 && t0 < bestT) {
        const hitY = oy + t0 * dy;
        if (hitY >= yMin && hitY <= yMax) {
          bestT = t0;
        }
      }
      if (bestT > maxDist) {
        const t1 = (-halfB + sqrtDisc) * invA;
        if (t1 >= 0 && t1 < bestT) {
          const hitY = oy + t1 * dy;
          if (hitY >= yMin && hitY <= yMax) {
            bestT = t1;
          }
        }
      }
    }
  }

  // 2. Top and bottom spherical endcaps
  const tTop = raySphereIntersect(
    ox, oy, oz, dx, dy, dz,
    cx, yMax, cz, radius,
    bestT <= maxDist ? bestT : maxDist
  );
  if (tTop >= 0 && tTop < bestT) bestT = tTop;

  const tBot = raySphereIntersect(
    ox, oy, oz, dx, dy, dz,
    cx, yMin, cz, radius,
    bestT <= maxDist ? bestT : maxDist
  );
  if (tBot >= 0 && tBot < bestT) bestT = tBot;

  return bestT <= maxDist ? bestT : -1;
}

/**
 * Zero-allocation analytical ray vs. axis-aligned bounding box (slab method).
 * Returns entry distance t in [0, maxDist], or -1 on miss.
 */
export function rayAabbIntersect(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
  maxDist: number
): number {
  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return -1;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return -1;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return -1;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  return tMin >= 0 && tMin <= maxDist ? tMin : -1;
}

/**
 * Zero-allocation analytical ballistic raycast against arena walls, obstacles, ground,
 * and Armory roof. Walls carrying a `windowCutout` split into solid sill, upper lintel,
 * and side pillars so bullets pass cleanly through waist-height firing windows.
 */
export function raycastArenaObstacles(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  maxDist: number,
  pierUnlocked: boolean,
  obstacles: readonly RectObstacle[] = ARENA_OBSTACLES
): number {
  const lenSq = direction.x * direction.x + direction.y * direction.y + direction.z * direction.z;
  if (lenSq < 1e-10) return maxDist;

  const invLen = 1 / Math.sqrt(lenSq);
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = direction.x * invLen;
  const dy = direction.y * invLen;
  const dz = direction.z * invLen;

  let closest = maxDist;

  // 1. Ground plane (y = 0)
  if (dy < -1e-6 && oy > 0) {
    const tGround = -oy / dy;
    if (tGround > 0 && tGround < closest) {
      closest = tGround;
    }
  }

  // 2. Outer perimeter stone seawalls (North, South, West) + Armory roof slab
  const tNorth = rayAabbIntersect(ox, oy, oz, dx, dy, dz, -21.7, 0, -21.7, 18.6, 2.7, -20.5, closest);
  if (tNorth >= 0 && tNorth < closest) closest = tNorth;
  const tSouth = rayAabbIntersect(ox, oy, oz, dx, dy, dz, -21.7, 0, 20.5, 18.6, 2.7, 21.7, closest);
  if (tSouth >= 0 && tSouth < closest) closest = tSouth;
  const tWest = rayAabbIntersect(ox, oy, oz, dx, dy, dz, -21.7, 0, -21.7, -20.5, 2.7, 21.7, closest);
  if (tWest >= 0 && tWest < closest) closest = tWest;

  const ab = CONFIG.ARMORY_BOUNDS;
  const tRoof = rayAabbIntersect(
    ox, oy, oz, dx, dy, dz,
    ab.minX - 0.275, ab.height, ab.minZ - 0.275,
    ab.maxX + 0.275, ab.height + 0.28, ab.maxZ + 0.275,
    closest
  );
  if (tRoof >= 0 && tRoof < closest) closest = tRoof;

  // 3. Arena obstacles (honoring shootable window cutouts)
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.blocksUntilPierUnlocked && pierUnlocked) continue;
    if (obs.requiresPierUnlocked && !pierUnlocked) continue;

    const win = obs.windowCutout;
    if (!win) {
      const t = rayAabbIntersect(
        ox, oy, oz, dx, dy, dz,
        obs.minX, 0, obs.minZ,
        obs.maxX, obs.height, obs.maxZ,
        closest
      );
      if (t >= 0 && t < closest) closest = t;
      continue;
    }

    // Lower solid sill (0 .. sillY)
    const tSill = rayAabbIntersect(
      ox, oy, oz, dx, dy, dz,
      obs.minX, 0, obs.minZ,
      obs.maxX, win.sillY, obs.maxZ,
      closest
    );
    if (tSill >= 0 && tSill < closest) closest = tSill;

    // Upper solid lintel/header (lintelY .. height)
    const tLintel = rayAabbIntersect(
      ox, oy, oz, dx, dy, dz,
      obs.minX, win.lintelY, obs.minZ,
      obs.maxX, obs.height, obs.maxZ,
      closest
    );
    if (tLintel >= 0 && tLintel < closest) closest = tLintel;

    // Vertical side pillars flanking the window opening (sillY .. lintelY)
    if (win.axis === 'x') {
      if (win.minSpan > obs.minX) {
        const tLeft = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          obs.minX, win.sillY, obs.minZ,
          win.minSpan, win.lintelY, obs.maxZ,
          closest
        );
        if (tLeft >= 0 && tLeft < closest) closest = tLeft;
      }
      if (win.maxSpan < obs.maxX) {
        const tRight = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          win.maxSpan, win.sillY, obs.minZ,
          obs.maxX, win.lintelY, obs.maxZ,
          closest
        );
        if (tRight >= 0 && tRight < closest) closest = tRight;
      }
    } else {
      if (win.minSpan > obs.minZ) {
        const tStart = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          obs.minX, win.sillY, obs.minZ,
          obs.maxX, win.lintelY, win.minSpan,
          closest
        );
        if (tStart >= 0 && tStart < closest) closest = tStart;
      }
      if (win.maxSpan < obs.maxZ) {
        const tEnd = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          obs.minX, win.sillY, win.maxSpan,
          obs.maxX, win.lintelY, obs.maxZ,
          closest
        );
        if (tEnd >= 0 && tEnd < closest) closest = tEnd;
      }
    }
  }

  return closest;
}

export interface ArmoryDoorBallisticTarget {
  axis?: 'x' | 'z';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isOpen: boolean;
  purchasedOpen?: boolean;
  broken: boolean;
}

/**
 * Zero-allocation ballistic check against Armory doorway headers and closed intact doors.
 * Closed doors feature an open horizontal firing viewport (y: 1.05..1.65m) between stiles.
 */
export function raycastArmoryDoors(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  maxDist: number,
  doors: readonly ArmoryDoorBallisticTarget[],
  doorHeight = 2.6,
  wallHeight = 4.2,
  viewportMinY = 1.05,
  viewportMaxY = 1.65
): number {
  const lenSq = direction.x * direction.x + direction.y * direction.y + direction.z * direction.z;
  if (lenSq < 1e-10) return maxDist;

  const invLen = 1 / Math.sqrt(lenSq);
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = direction.x * invLen;
  const dy = direction.y * invLen;
  const dz = direction.z * invLen;

  let closest = maxDist;
  const stileWidth = 0.24;

  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    // Solid upper doorway lintel always blocks overhead shots
    const tHeader = rayAabbIntersect(
      ox, oy, oz, dx, dy, dz,
      d.minX, doorHeight, d.minZ,
      d.maxX, wallHeight, d.maxZ,
      closest
    );
    if (tHeader >= 0 && tHeader < closest) closest = tHeader;

    // Closed intact door leaf blocks lower slab, upper slab, and side stiles while leaving firing viewport open
    if (!d.purchasedOpen && !d.isOpen && !d.broken) {
      const tLow = rayAabbIntersect(
        ox, oy, oz, dx, dy, dz,
        d.minX, 0, d.minZ,
        d.maxX, viewportMinY, d.maxZ,
        closest
      );
      if (tLow >= 0 && tLow < closest) closest = tLow;

      const tHigh = rayAabbIntersect(
        ox, oy, oz, dx, dy, dz,
        d.minX, viewportMaxY, d.minZ,
        d.maxX, doorHeight, d.maxZ,
        closest
      );
      if (tHigh >= 0 && tHigh < closest) closest = tHigh;

      const isZDoor = d.axis === 'z' || (d.maxZ - d.minZ) > (d.maxX - d.minX) * 1.5;
      if (isZDoor) {
        const tStileA = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          d.minX, viewportMinY, d.minZ,
          d.maxX, viewportMaxY, Math.min(d.maxZ, d.minZ + stileWidth),
          closest
        );
        if (tStileA >= 0 && tStileA < closest) closest = tStileA;

        const tStileB = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          d.minX, viewportMinY, Math.max(d.minZ, d.maxZ - stileWidth),
          d.maxX, viewportMaxY, d.maxZ,
          closest
        );
        if (tStileB >= 0 && tStileB < closest) closest = tStileB;
      } else {
        const tStileA = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          d.minX, viewportMinY, d.minZ,
          Math.min(d.maxX, d.minX + stileWidth), viewportMaxY, d.maxZ,
          closest
        );
        if (tStileA >= 0 && tStileA < closest) closest = tStileA;

        const tStileB = rayAabbIntersect(
          ox, oy, oz, dx, dy, dz,
          Math.max(d.minX, d.maxX - stileWidth), viewportMinY, d.minZ,
          d.maxX, viewportMaxY, d.maxZ,
          closest
        );
        if (tStileB >= 0 && tStileB < closest) closest = tStileB;
      }
    }
  }

  return closest;
}

/**
 * Analytical hitbox raycasting against active Rombie capsules + head spheres.
 * Mutates `out` in-place (zero allocations) and returns true if any Rombie was hit.
 */
export function raycastRombies(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  targets: readonly HitboxTarget[],
  targetCount: number,
  maxDist: number,
  out: HitResult
): boolean {
  const lenSq = direction.x * direction.x + direction.y * direction.y + direction.z * direction.z;
  if (lenSq < 1e-10) {
    out.hit = false;
    out.zone = 'none';
    return false;
  }

  const invLen = 1 / Math.sqrt(lenSq);
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = direction.x * invLen;
  const dy = direction.y * invLen;
  const dz = direction.z * invLen;

  let closestDist = maxDist;
  let bestIndex = -1;
  let bestZone: HitZone = 'none';

  for (let i = 0; i < targetCount; i++) {
    const t = targets[i];
    if (!t.active) continue;

    const s = t.scale;
    const broadT = raySphereIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x, t.y + HITBOX_SPEC.broadphaseCenterY * s, t.z,
      HITBOX_SPEC.broadphaseRadius * s,
      closestDist
    );
    if (broadT < 0) continue;

    // Exact head sphere check
    const headT = raySphereIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x, t.y + HITBOX_SPEC.headOffsetY * s, t.z,
      HITBOX_SPEC.headRadius * s,
      closestDist
    );

    // Exact body vertical capsule check
    const bodyT = rayVerticalCapsuleIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x,
      t.y + HITBOX_SPEC.bodyBottomY * s,
      t.y + HITBOX_SPEC.bodyTopY * s,
      t.z,
      HITBOX_SPEC.bodyRadius * s,
      closestDist
    );

    // Headshot priority on grazing chin/neck shots
    if (headT >= 0 && (bodyT < 0 || headT <= bodyT + HITBOX_SPEC.headshotPriorityBias)) {
      if (headT < closestDist) {
        closestDist = headT;
        bestIndex = i;
        bestZone = 'head';
      }
    } else if (bodyT >= 0 && bodyT < closestDist) {
      closestDist = bodyT;
      bestIndex = i;
      bestZone = 'body';
    }
  }

  if (bestIndex === -1) {
    out.hit = false;
    out.targetIndex = -1;
    out.targetId = -1;
    out.zone = 'none';
    out.distance = Infinity;
    out.damageMultiplier = 1;
    return false;
  }

  const hitTarget = targets[bestIndex];
  out.hit = true;
  out.targetIndex = bestIndex;
  out.targetId = hitTarget.id;
  out.zone = bestZone;
  out.distance = closestDist;
  out.damageMultiplier =
    bestZone === 'head' ? HITBOX_SPEC.headshotMultiplier : HITBOX_SPEC.bodyMultiplier;
  out.hitX = ox + dx * closestDist;
  out.hitY = oy + dy * closestDist;
  out.hitZ = oz + dz * closestDist;
  return true;
}

/**
 * Zero-allocation piercing analytical hitbox raycast (used by Kraken Sniper Rifle).
 * Populates up to `maxHits` entries in `outResults` sorted closest-to-farthest and returns hit count.
 */
export function raycastRombiesPiercing(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  targets: readonly HitboxTarget[],
  targetCount: number,
  maxDist: number,
  maxHits: number,
  outResults: HitResult[]
): number {
  const cap = Math.min(maxHits, outResults.length);
  if (cap <= 0) return 0;

  const lenSq = direction.x * direction.x + direction.y * direction.y + direction.z * direction.z;
  if (lenSq < 1e-10) return 0;

  const invLen = 1 / Math.sqrt(lenSq);
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = direction.x * invLen;
  const dy = direction.y * invLen;
  const dz = direction.z * invLen;

  let hitCount = 0;

  for (let i = 0; i < targetCount; i++) {
    const t = targets[i];
    if (!t.active) continue;

    const s = t.scale;
    const broadT = raySphereIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x, t.y + HITBOX_SPEC.broadphaseCenterY * s, t.z,
      HITBOX_SPEC.broadphaseRadius * s,
      maxDist
    );
    if (broadT < 0) continue;

    const headT = raySphereIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x, t.y + HITBOX_SPEC.headOffsetY * s, t.z,
      HITBOX_SPEC.headRadius * s,
      maxDist
    );

    const bodyT = rayVerticalCapsuleIntersect(
      ox, oy, oz, dx, dy, dz,
      t.x,
      t.y + HITBOX_SPEC.bodyBottomY * s,
      t.y + HITBOX_SPEC.bodyTopY * s,
      t.z,
      HITBOX_SPEC.bodyRadius * s,
      maxDist
    );

    let hitT = -1;
    let zone: HitZone = 'none';
    if (headT >= 0 && (bodyT < 0 || headT <= bodyT + HITBOX_SPEC.headshotPriorityBias)) {
      hitT = headT;
      zone = 'head';
    } else if (bodyT >= 0) {
      hitT = bodyT;
      zone = 'body';
    }
    if (hitT < 0) continue;

    let insertAt = hitCount;
    while (insertAt > 0 && outResults[insertAt - 1].distance > hitT) {
      insertAt--;
    }
    if (insertAt >= cap) continue;

    const newCount = Math.min(cap, hitCount + 1);
    for (let k = newCount - 1; k > insertAt; k--) {
      const dst = outResults[k];
      const src = outResults[k - 1];
      dst.hit = src.hit;
      dst.targetIndex = src.targetIndex;
      dst.targetId = src.targetId;
      dst.zone = src.zone;
      dst.distance = src.distance;
      dst.damageMultiplier = src.damageMultiplier;
      dst.hitX = src.hitX;
      dst.hitY = src.hitY;
      dst.hitZ = src.hitZ;
    }

    const slot = outResults[insertAt];
    slot.hit = true;
    slot.targetIndex = i;
    slot.targetId = t.id;
    slot.zone = zone;
    slot.distance = hitT;
    slot.damageMultiplier =
      zone === 'head' ? HITBOX_SPEC.headshotMultiplier : HITBOX_SPEC.bodyMultiplier;
    slot.hitX = ox + dx * hitT;
    slot.hitY = oy + dy * hitT;
    slot.hitZ = oz + dz * hitT;
    hitCount = newCount;
  }

  return hitCount;
}

/**
 * Toggleable pooled wireframe debug helper (press [H] to inspect hitboxes).
 * Zero per-frame cost when disabled.
 */
export class HitboxDebugVisualizer {
  private readonly group = new THREE.Group();
  private readonly headMeshes: THREE.Mesh[] = [];
  private readonly bodyMeshes: THREE.Mesh[] = [];
  private readonly headGeo: THREE.SphereGeometry;
  private readonly bodyGeo: THREE.CapsuleGeometry;
  private readonly headMat: THREE.MeshBasicMaterial;
  private readonly bodyMat: THREE.MeshBasicMaterial;
  private enabled = false;

  constructor(scene: THREE.Scene, maxTargets: number) {
    this.headGeo = new THREE.SphereGeometry(HITBOX_SPEC.headRadius, 10, 8);
    const bodyLength = HITBOX_SPEC.bodyTopY - HITBOX_SPEC.bodyBottomY;
    this.bodyGeo = new THREE.CapsuleGeometry(HITBOX_SPEC.bodyRadius, bodyLength, 4, 10);
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, wireframe: true });
    this.bodyMat = new THREE.MeshBasicMaterial({ color: 0x00e676, wireframe: true });
    this.group.visible = false;
    this.group.name = 'HitboxDebugGroup';

    for (let i = 0; i < maxTargets; i++) {
      const h = new THREE.Mesh(this.headGeo, this.headMat);
      h.visible = false;
      h.frustumCulled = false;
      this.group.add(h);
      this.headMeshes.push(h);

      const b = new THREE.Mesh(this.bodyGeo, this.bodyMat);
      b.visible = false;
      b.frustumCulled = false;
      this.group.add(b);
      this.bodyMeshes.push(b);
    }

    scene.add(this.group);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public sync(targets: readonly HitboxTarget[], targetCount: number): void {
    if (!this.enabled) return;
    const bodyMidY = (HITBOX_SPEC.bodyBottomY + HITBOX_SPEC.bodyTopY) * 0.5;
    const maxLen = this.headMeshes.length;

    for (let i = 0; i < maxLen; i++) {
      const h = this.headMeshes[i];
      const b = this.bodyMeshes[i];
      if (i >= targetCount || !targets[i].active) {
        h.visible = false;
        b.visible = false;
        continue;
      }
      const t = targets[i];
      const s = t.scale;
      h.visible = true;
      h.position.set(t.x, t.y + HITBOX_SPEC.headOffsetY * s, t.z);
      h.scale.setScalar(s);

      b.visible = true;
      b.position.set(t.x, t.y + bodyMidY * s, t.z);
      b.scale.setScalar(s);
    }
  }

  public dispose(): void {
    this.headGeo.dispose();
    this.bodyGeo.dispose();
    this.headMat.dispose();
    this.bodyMat.dispose();
    this.group.removeFromParent();
  }
}
