import * as THREE from 'three';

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
