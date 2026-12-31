import * as THREE from 'three';
import { CONFIG } from './config';
import {
  BarricadeTurretState,
  syncTurretMuzzleWorld,
  TURRET_BARREL_RECOIL_RECOVERY,
  TURRET_MAX_LOCAL_YAW,
  TURRET_MUZZLE_LOCAL_Y,
  TURRET_MUZZLE_LOCAL_Z,
  TURRET_PIVOT_LOCAL_Y,
  TURRET_PIVOT_LOCAL_Z,
  TURRET_YAW_DAMP_SPEED,
} from './turret';

export interface CircleZone {
  x: number;
  z: number;
  radius: number;
}

export interface AabbZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BarricadeInstance {
  id: number;
  active: boolean;
  x: number;
  z: number;
  yaw: number;
  cosYaw: number;
  sinYaw: number;
  hp: number;
  maxHp: number;
  hitFlashTimer: number;
  root: THREE.Group;
  baseTier: THREE.Mesh;
  midTier: THREE.Mesh;
  topTier: THREE.Mesh;
  bagMat: THREE.MeshLambertMaterial;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarFillMat: THREE.MeshBasicMaterial;
  lastHpRatio: number;
  turret: BarricadeTurretState;
}

export const BARRICADE_CONFIG = {
  maxActiveBarricades: 6,
  maxHp: 25,
  width: 2.4,         // ~2.2-2.6 m wide
  height: 1.2,        // ~1.15-1.25 m tall (upper waist height)
  depth: 0.48,
  placeDistance: 2.8, // Distance in front of player
  minPlayerClearance: 1.15,
  minSpacingBetween: 1.55,
  arenaMargin: 1.6,
  // Embrasure sightline window dimensions (local space)
  baseHeight: 0.66,   // Solid lower sandbag courses (blocks low hits)
  pillarHeight: 0.54, // Upper pillars creating 2 open shooting cutouts
  hpBarY: 1.52,
  hpBarWidth: 0.92,
  hpBarHeight: 0.1,
} as const;

// Pre-allocated scratch helpers (zero per-frame GC)
const _upAxis = new THREE.Vector3(0, 1, 0);
const _invParentQuat = new THREE.Quaternion();

/**
 * Lightweight procedural geometry builder (zero heavy curves, pure low-poly boxes).
 * Uses merged vertex arrays so each barricade tier renders in a single draw call.
 */
function mergeBoxSpecs(
  specs: ReadonlyArray<{
    w: number;
    h: number;
    d: number;
    x: number;
    y: number;
    z: number;
    shade?: number;
  }>
): THREE.BufferGeometry {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];
  let vertexOffset = 0;

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const shade = s.shade ?? 1.0;
    const box = new THREE.BoxGeometry(s.w, s.h, s.d);
    box.translate(s.x, s.y, s.z);

    const pos = box.getAttribute('position');
    const norm = box.getAttribute('normal');
    const idx = box.getIndex();

    for (let v = 0; v < pos.count; v++) {
      posArr.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      normArr.push(norm.getX(v), norm.getY(v), norm.getZ(v));
      colArr.push(shade, shade * 0.99, shade * 0.96);
    }
    if (idx) {
      for (let k = 0; k < idx.count; k++) {
        idxArr.push(idx.getX(k) + vertexOffset);
      }
    }
    vertexOffset += pos.count;
    box.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  merged.setIndex(idxArr);
  return merged;
}

function buildSandbagTierGeometries(): {
  baseGeo: THREE.BufferGeometry;
  midGeo: THREE.BufferGeometry;
  topGeo: THREE.BufferGeometry;
} {
  // Tier 1 (Base wall: 0.00 -> 0.66m): 3 staggered courses of snugly packed low-poly sandbags
  const baseGeo = mergeBoxSpecs([
    // Course 1 (y = 0.11)
    { w: 0.62, h: 0.22, d: 0.48, x: -0.9, y: 0.11, z: 0.0, shade: 0.88 },
    { w: 0.62, h: 0.22, d: 0.46, x: -0.3, y: 0.11, z: 0.02, shade: 0.98 },
    { w: 0.62, h: 0.22, d: 0.48, x: 0.3, y: 0.11, z: -0.02, shade: 0.84 },
    { w: 0.62, h: 0.22, d: 0.46, x: 0.9, y: 0.11, z: 0.01, shade: 0.95 },
    // Course 2 (y = 0.33)
    { w: 0.52, h: 0.22, d: 0.44, x: -0.94, y: 0.33, z: 0.01, shade: 1.0 },
    { w: 0.6, h: 0.22, d: 0.46, x: -0.4, y: 0.33, z: -0.01, shade: 0.86 },
    { w: 0.6, h: 0.22, d: 0.44, x: 0.18, y: 0.33, z: 0.02, shade: 0.96 },
    { w: 0.66, h: 0.22, d: 0.46, x: 0.8, y: 0.33, z: -0.01, shade: 0.88 },
    // Course 3 (y = 0.55)
    { w: 0.62, h: 0.22, d: 0.44, x: -0.9, y: 0.55, z: -0.01, shade: 0.92 },
    { w: 0.62, h: 0.22, d: 0.42, x: -0.3, y: 0.55, z: 0.01, shade: 1.02 },
    { w: 0.62, h: 0.22, d: 0.44, x: 0.3, y: 0.55, z: -0.01, shade: 0.86 },
    { w: 0.62, h: 0.22, d: 0.42, x: 0.9, y: 0.55, z: 0.01, shade: 0.96 },
  ]);

  // Tier 2 (Middle buttresses: 0.66 -> 1.00m)
  // Leaves 2 crisp embrasure sightline gaps at x ~= -0.50m and x ~= +0.50m
  const midGeo = mergeBoxSpecs([
    // Left buttress pillar (2 stacked sandbag bricks for silhouette depth)
    { w: 0.46, h: 0.17, d: 0.42, x: -0.98, y: 0.745, z: 0.0, shade: 0.86 },
    { w: 0.44, h: 0.17, d: 0.4, x: -0.98, y: 0.915, z: 0.01, shade: 0.98 },
    // Center buttress pillar
    { w: 0.46, h: 0.17, d: 0.42, x: 0.0, y: 0.745, z: 0.01, shade: 0.9 },
    { w: 0.44, h: 0.17, d: 0.4, x: 0.0, y: 0.915, z: -0.01, shade: 1.0 },
    // Right buttress pillar
    { w: 0.46, h: 0.17, d: 0.42, x: 0.98, y: 0.745, z: -0.01, shade: 0.86 },
    { w: 0.44, h: 0.17, d: 0.4, x: 0.98, y: 0.915, z: 0.01, shade: 0.96 },
  ]);

  // Tier 3 (Top sandbag caps: 1.00 -> 1.20m)
  // Keeps both sightlines open while defining the 1.20m upper-waist silhouette
  const topGeo = mergeBoxSpecs([
    { w: 0.42, h: 0.2, d: 0.38, x: -0.98, y: 1.1, z: 0.0, shade: 0.92 },
    { w: 0.42, h: 0.2, d: 0.38, x: 0.0, y: 1.1, z: -0.01, shade: 0.88 },
    { w: 0.42, h: 0.2, d: 0.38, x: 0.98, y: 1.1, z: 0.0, shade: 0.94 },
  ]);

  return { baseGeo, midGeo, topGeo };
}

function buildTurretGeometries(): {
  turretBaseGeo: THREE.BufferGeometry;
  turretHeadGeo: THREE.BufferGeometry;
  turretBarrelGeo: THREE.BufferGeometry;
} {
  // Clamp base anchored strictly on front center solid lip (x = 0, y = 0.66m, z = -0.20..-0.36)
  // Width 0.22m stays strictly inside the 0.46m center pillar so both viewports remain 100% open.
  const turretBaseGeo = mergeBoxSpecs([
    // Saddle clamp spanning front solid sandbag lip
    { w: 0.22, h: 0.055, d: 0.16, x: 0, y: 0.665, z: -0.25, shade: 0.85 },
    // Front angled brace lip
    { w: 0.18, h: 0.045, d: 0.08, x: 0, y: 0.635, z: -0.31, shade: 0.78 },
    // Low-profile swivel pedestal centered at pivot (0, 0.76, -0.29)
    { w: 0.13, h: 0.06, d: 0.13, x: 0, y: 0.715, z: TURRET_PIVOT_LOCAL_Z, shade: 0.96 },
  ]);

  // Rotating armored yaw housing relative to turretHeadGroup origin (0, 0.76, -0.29)
  const turretHeadGeo = mergeBoxSpecs([
    { w: 0.18, h: 0.095, d: 0.17, x: 0, y: 0, z: 0, shade: 0.95 },
    // Compact brass top feed plate accent
    { w: 0.12, h: 0.03, d: 0.11, x: 0, y: 0.06, z: 0.01, shade: 1.12 },
    // Side trunnion cheeks
    { w: 0.22, h: 0.05, d: 0.075, x: 0, y: 0.005, z: -0.02, shade: 0.84 },
  ]);

  // Twin low-poly barrels + perforated muzzle collar relative to turretHeadGroup (fires along -Z)
  const turretBarrelGeo = mergeBoxSpecs([
    { w: 0.105, h: 0.05, d: 0.085, x: 0, y: TURRET_MUZZLE_LOCAL_Y, z: -0.11, shade: 0.92 },
    { w: 0.028, h: 0.028, d: 0.2, x: -0.032, y: TURRET_MUZZLE_LOCAL_Y, z: -0.18, shade: 1.0 },
    { w: 0.028, h: 0.028, d: 0.2, x: 0.032, y: TURRET_MUZZLE_LOCAL_Y, z: -0.18, shade: 1.0 },
    { w: 0.096, h: 0.044, d: 0.032, x: 0, y: TURRET_MUZZLE_LOCAL_Y, z: -0.255, shade: 1.08 },
  ]);

  return { turretBaseGeo, turretHeadGeo, turretBarrelGeo };
}

export class BarricadeSystem {
  public readonly pool: BarricadeInstance[] = [];
  private readonly scene: THREE.Scene;
  private nextId = 1;

  // Shared geometries & materials (zero redundant allocations)
  private readonly baseGeo: THREE.BufferGeometry;
  private readonly midGeo: THREE.BufferGeometry;
  private readonly topGeo: THREE.BufferGeometry;
  private readonly turretBaseGeo: THREE.BufferGeometry;
  private readonly turretHeadGeo: THREE.BufferGeometry;
  private readonly turretBarrelGeo: THREE.BufferGeometry;
  private readonly turretBaseMat: THREE.MeshLambertMaterial;
  private readonly turretHeadMat: THREE.MeshLambertMaterial;
  private readonly turretBarrelMat: THREE.MeshLambertMaterial;
  private readonly hpBgGeo: THREE.PlaneGeometry;
  private readonly hpFillGeo: THREE.PlaneGeometry;
  private readonly hpBgMat: THREE.MeshBasicMaterial;

  // Translucent hologram preview
  private readonly previewGroup = new THREE.Group();
  private readonly previewMat: THREE.MeshBasicMaterial;
  private placementMode = false;
  private previewValid = false;
  private previewX = 0;
  private previewZ = 0;
  private previewYaw = 0;

  // Scratch colors (zero GC)
  private readonly healthyBagHex = 0x9b8257;
  private readonly wornBagHex = 0x765f3e;
  private readonly criticalBagHex = 0x54402a;
  private readonly hitTintHex = 0xdac49e;
  private readonly validHologramHex = 0x22e577;
  private readonly invalidHologramHex = 0xff3b3b;

  constructor(scene: THREE.Scene, maxActive = BARRICADE_CONFIG.maxActiveBarricades) {
    this.scene = scene;
    const geos = buildSandbagTierGeometries();
    this.baseGeo = geos.baseGeo;
    this.midGeo = geos.midGeo;
    this.topGeo = geos.topGeo;

    const turretGeos = buildTurretGeometries();
    this.turretBaseGeo = turretGeos.turretBaseGeo;
    this.turretHeadGeo = turretGeos.turretHeadGeo;
    this.turretBarrelGeo = turretGeos.turretBarrelGeo;

    this.turretBaseMat = new THREE.MeshLambertMaterial({
      color: 0x3a434e,
      flatShading: true,
      vertexColors: true,
    });
    this.turretHeadMat = new THREE.MeshLambertMaterial({
      color: 0xb68a3e,
      flatShading: true,
      vertexColors: true,
    });
    this.turretBarrelMat = new THREE.MeshLambertMaterial({
      color: 0x252c34,
      flatShading: true,
      vertexColors: true,
    });

    // Shared billboard health bar geometries
    this.hpBgGeo = new THREE.PlaneGeometry(
      BARRICADE_CONFIG.hpBarWidth + 0.06,
      BARRICADE_CONFIG.hpBarHeight + 0.05
    );
    this.hpFillGeo = new THREE.PlaneGeometry(
      BARRICADE_CONFIG.hpBarWidth,
      BARRICADE_CONFIG.hpBarHeight
    );
    // Shift pivot to left edge so scale.x shrinks cleanly left-to-right
    this.hpFillGeo.translate(BARRICADE_CONFIG.hpBarWidth * 0.5, 0, 0);

    this.hpBgMat = new THREE.MeshBasicMaterial({
      color: 0x111111,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });

    // Hologram preview setup (includes translucent turret silhouette on front center lip)
    this.previewMat = new THREE.MeshBasicMaterial({
      color: this.validHologramHex,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
      depthWrite: false,
    });
    const pBase = new THREE.Mesh(this.baseGeo, this.previewMat);
    const pMid = new THREE.Mesh(this.midGeo, this.previewMat);
    const pTop = new THREE.Mesh(this.topGeo, this.previewMat);
    const pTurretBase = new THREE.Mesh(this.turretBaseGeo, this.previewMat);
    const pTurretHead = new THREE.Mesh(this.turretHeadGeo, this.previewMat);
    pTurretHead.position.set(0, TURRET_PIVOT_LOCAL_Y, TURRET_PIVOT_LOCAL_Z);
    const pTurretBarrel = new THREE.Mesh(this.turretBarrelGeo, this.previewMat);
    pTurretBarrel.position.set(0, TURRET_PIVOT_LOCAL_Y, TURRET_PIVOT_LOCAL_Z);
    this.previewGroup.add(pBase, pMid, pTop, pTurretBase, pTurretHead, pTurretBarrel);
    this.previewGroup.visible = false;
    this.previewGroup.name = 'BarricadePreview';
    this.scene.add(this.previewGroup);

    // Pre-allocate barricade pool
    for (let i = 0; i < maxActive; i++) {
      const root = new THREE.Group();
      root.visible = false;

      const bagMat = new THREE.MeshLambertMaterial({
        color: this.healthyBagHex,
        flatShading: true,
        vertexColors: true,
      });

      const baseTier = new THREE.Mesh(this.baseGeo, bagMat);
      const midTier = new THREE.Mesh(this.midGeo, bagMat);
      const topTier = new THREE.Mesh(this.topGeo, bagMat);
      root.add(baseTier, midTier, topTier);

      // Compact front-center auto-turret assembly (clear of both viewport cutouts)
      const mountMesh = new THREE.Mesh(this.turretBaseGeo, this.turretBaseMat);
      mountMesh.visible = false;
      const headGroup = new THREE.Group();
      headGroup.position.set(0, TURRET_PIVOT_LOCAL_Y, TURRET_PIVOT_LOCAL_Z);
      headGroup.visible = false;
      const headMesh = new THREE.Mesh(this.turretHeadGeo, this.turretHeadMat);
      headGroup.add(headMesh);

      const barrelGroup = new THREE.Group();
      const barrelMesh = new THREE.Mesh(this.turretBarrelGeo, this.turretBarrelMat);
      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.name = 'TurretMuzzleAnchor';
      muzzleAnchor.position.set(0, TURRET_MUZZLE_LOCAL_Y, TURRET_MUZZLE_LOCAL_Z);
      barrelGroup.add(barrelMesh, muzzleAnchor);
      headGroup.add(barrelGroup);

      root.add(mountMesh, headGroup);

      // Miniature floating health bar (HIDDEN at full 25/25 HP)
      const hpBarGroup = new THREE.Group();
      hpBarGroup.position.set(0, BARRICADE_CONFIG.hpBarY, 0);
      hpBarGroup.visible = false;

      const bg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
      bg.renderOrder = 20;

      const hpBarFillMat = new THREE.MeshBasicMaterial({
        color: 0x4caf50,
        depthTest: false,
      });
      const hpBarFill = new THREE.Mesh(this.hpFillGeo, hpBarFillMat);
      hpBarFill.position.set(-BARRICADE_CONFIG.hpBarWidth * 0.5, 0, 0.005);
      hpBarFill.renderOrder = 21;

      hpBarGroup.add(bg, hpBarFill);
      root.add(hpBarGroup);

      this.scene.add(root);

      this.pool.push({
        id: 0,
        active: false,
        x: 0,
        z: 0,
        yaw: 0,
        cosYaw: 1,
        sinYaw: 0,
        hp: BARRICADE_CONFIG.maxHp,
        maxHp: BARRICADE_CONFIG.maxHp,
        hitFlashTimer: 0,
        root,
        baseTier,
        midTier,
        topTier,
        bagMat,
        hpBarGroup,
        hpBarFill,
        hpBarFillMat,
        lastHpRatio: 1,
        turret: {
          active: false,
          mountMesh,
          headGroup,
          barrelGroup,
          muzzleAnchor,
          currentYaw: 0,
          targetYaw: 0,
          recoilOffset: 0,
          fireCooldown: 0,
          targetRombieIndex: -1,
          muzzleWorldX: 0,
          muzzleWorldY: TURRET_PIVOT_LOCAL_Y + TURRET_MUZZLE_LOCAL_Y,
          muzzleWorldZ: 0,
        },
      });
    }
  }

  public isPlacing(): boolean {
    return this.placementMode;
  }

  public isPreviewValid(): boolean {
    return this.previewValid;
  }

  public getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].active) count++;
    }
    return count;
  }

  /**
   * Handles the `E` key two-step workflow:
   * - 1st press: enters placement preview mode.
   * - 2nd press: confirms placement if valid (green hologram).
   * Returns true if a barricade was placed.
   */
  public handleInteractKey(): boolean {
    if (!this.placementMode) {
      if (this.getActiveCount() >= this.pool.length) {
        return false; // Pool full
      }
      this.placementMode = true;
      this.previewGroup.visible = true;
      return false;
    }

    if (this.previewValid) {
      const placed = this.spawnAt(this.previewX, this.previewZ, this.previewYaw);
      if (placed) {
        this.cancelPlacement();
        return true;
      }
    }
    return false;
  }

  public cancelPlacement(): void {
    this.placementMode = false;
    this.previewValid = false;
    this.previewGroup.visible = false;
  }

  /**
   * Call once per frame with zero allocations.
   * Smoothly snaps preview to ground in front of player and updates damaged billboard bars.
   */
  public update(
    dt: number,
    camera: THREE.Camera,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    arenaHalfSize: number,
    staticObstacles: readonly AabbZone[],
    spawnZones: readonly CircleZone[],
    pierUnlocked = false
  ): void {
    const clampedDt = dt > 0.05 ? 0.05 : dt;

    // 1. Update hologram preview if active
    if (this.placementMode) {
      const fwdX = -Math.sin(playerYaw);
      const fwdZ = -Math.cos(playerYaw);
      const targetX = playerX + fwdX * BARRICADE_CONFIG.placeDistance;
      const targetZ = playerZ + fwdZ * BARRICADE_CONFIG.placeDistance;

      // Snap smoothly to ground (y = 0)
      this.previewX = targetX;
      this.previewZ = targetZ;
      this.previewYaw = playerYaw;
      this.previewGroup.position.set(targetX, 0, targetZ);
      this.previewGroup.rotation.y = playerYaw;

      this.previewValid = this.checkPlacementValid(
        targetX,
        targetZ,
        playerX,
        playerZ,
        arenaHalfSize,
        staticObstacles,
        spawnZones,
        pierUnlocked
      );
      this.previewMat.color.setHex(
        this.previewValid ? this.validHologramHex : this.invalidHologramHex
      );
    }

    // 2. Hit flash decay, turret head rotation & barrel kickback recovery, and billboard bars
    const camQuat = camera.quaternion;
    const turretYawAlpha = 1 - Math.exp(-TURRET_YAW_DAMP_SPEED * clampedDt);
    const turretRecoilDecay = Math.exp(-TURRET_BARREL_RECOIL_RECOVERY * clampedDt);
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active) continue;

      if (b.hitFlashTimer > 0) {
        b.hitFlashTimer -= clampedDt;
        if (b.hitFlashTimer <= 0) {
          b.hitFlashTimer = 0;
          this.applyWearVisuals(b, true);
        }
      }

      if (b.turret.active) {
        const clampedTarget = Math.max(
          -TURRET_MAX_LOCAL_YAW,
          Math.min(TURRET_MAX_LOCAL_YAW, b.turret.targetYaw)
        );
        b.turret.currentYaw += (clampedTarget - b.turret.currentYaw) * turretYawAlpha;
        b.turret.headGroup.rotation.y = b.turret.currentYaw;

        if (b.turret.recoilOffset > 0.0005) {
          b.turret.recoilOffset *= turretRecoilDecay;
          if (b.turret.recoilOffset <= 0.0005) b.turret.recoilOffset = 0;
          b.turret.barrelGroup.position.z = b.turret.recoilOffset;
        } else if (b.turret.barrelGroup.position.z !== 0) {
          b.turret.barrelGroup.position.z = 0;
        }

        syncTurretMuzzleWorld(
          b.x,
          b.z,
          b.cosYaw,
          b.sinYaw,
          b.yaw,
          b.root.scale.y,
          b.turret
        );
      }

      if (b.hpBarGroup.visible) {
        // Exact zero-allocation world-space billboard accounting for parent yaw
        _invParentQuat.setFromAxisAngle(_upAxis, -b.yaw);
        b.hpBarGroup.quaternion.copy(_invParentQuat).multiply(camQuat);
      }
    }
  }

  private checkPlacementValid(
    x: number,
    z: number,
    playerX: number,
    playerZ: number,
    arenaHalfSize: number,
    staticObstacles: readonly AabbZone[],
    spawnZones: readonly CircleZone[],
    pierUnlocked: boolean
  ): boolean {
    const limit = arenaHalfSize - BARRICADE_CONFIG.arenaMargin;
    const inCourtyard = x >= -limit && x <= limit && z >= -limit && z <= limit;
    const inPier =
      pierUnlocked && x >= arenaHalfSize - 0.2 && x <= CONFIG.PIER_BOUNDS.maxX - BARRICADE_CONFIG.arenaMargin && z >= -5.2 && z <= 5.2;

    if (!inCourtyard && !inPier) return false;

    // Keep clear of player
    const pdx = x - playerX;
    const pdz = z - playerZ;
    if (pdx * pdx + pdz * pdz < BARRICADE_CONFIG.minPlayerClearance * BARRICADE_CONFIG.minPlayerClearance) {
      return false;
    }

    // Block overlap with static walls / courtyard crates
    const pad = BARRICADE_CONFIG.width * 0.42;
    for (let i = 0; i < staticObstacles.length; i++) {
      const o = staticObstacles[i];
      if (x + pad > o.minX && x - pad < o.maxX && z + pad > o.minZ && z - pad < o.maxZ) {
        return false;
      }
    }

    // Block overlap with zombie spawn zones
    for (let i = 0; i < spawnZones.length; i++) {
      const s = spawnZones[i];
      const rSum = s.radius + 0.9;
      const sdx = x - s.x;
      const sdz = z - s.z;
      if (sdx * sdx + sdz * sdz < rSum * rSum) return false;
    }

    // Block overlap with existing active barricades
    const minSepSq = BARRICADE_CONFIG.minSpacingBetween * BARRICADE_CONFIG.minSpacingBetween;
    for (let i = 0; i < this.pool.length; i++) {
      const other = this.pool[i];
      if (!other.active) continue;
      const dx = x - other.x;
      const dz = z - other.z;
      if (dx * dx + dz * dz < minSepSq) return false;
    }

    return true;
  }

  public spawnAt(x: number, z: number, yaw: number): BarricadeInstance | null {
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.active) continue;

      b.id = this.nextId++;
      b.active = true;
      b.x = x;
      b.z = z;
      b.yaw = yaw;
      b.cosYaw = Math.cos(yaw);
      b.sinYaw = Math.sin(yaw);
      b.hp = BARRICADE_CONFIG.maxHp;
      b.maxHp = BARRICADE_CONFIG.maxHp;
      b.hitFlashTimer = 0;
      b.lastHpRatio = 1;

      b.root.position.set(x, 0, z);
      b.root.rotation.y = yaw;
      b.root.scale.set(1, 1, 1);
      b.root.visible = true;

      b.baseTier.visible = true;
      b.midTier.visible = true;
      b.topTier.visible = true;
      b.bagMat.color.setHex(this.healthyBagHex);

      // Hidden at full 25/25 HP
      b.hpBarGroup.visible = false;
      b.hpBarFill.scale.x = 1;
      b.hpBarFillMat.color.setHex(0x4caf50);

      // Activate and reset attached front-center auto-turret
      b.turret.active = true;
      b.turret.currentYaw = 0;
      b.turret.targetYaw = 0;
      b.turret.recoilOffset = 0;
      b.turret.fireCooldown = 0.15;
      b.turret.targetRombieIndex = -1;
      b.turret.mountMesh.visible = true;
      b.turret.headGroup.visible = true;
      b.turret.headGroup.rotation.y = 0;
      b.turret.barrelGroup.position.z = 0;
      syncTurretMuzzleWorld(x, z, b.cosYaw, b.sinYaw, yaw, 1.0, b.turret);

      return b;
    }
    return null;
  }

  /**
   * Called from 15 Hz Rombie AI when a zombie hits a barricade.
   * Returns true if the barricade broke on this hit.
   */
  public damageBarricade(index: number, damage = 1): boolean {
    if (index < 0 || index >= this.pool.length) return false;
    const b = this.pool[index];
    if (!b.active) return false;

    b.hp = Math.max(0, b.hp - damage);
    b.hitFlashTimer = 0.08;
    b.bagMat.color.setHex(this.hitTintHex);

    // Reveal floating miniature health bar on first hit
    const ratio = b.hp / b.maxHp;
    if (b.hp < b.maxHp && !b.hpBarGroup.visible) {
      b.hpBarGroup.visible = true;
    }

    if (Math.abs(ratio - b.lastHpRatio) > 0.001) {
      b.lastHpRatio = ratio;
      b.hpBarFill.scale.x = Math.max(0.001, ratio);
      if (ratio > 0.55) {
        b.hpBarFillMat.color.setHex(0x4caf50); // Green
      } else if (ratio > 0.25) {
        b.hpBarFillMat.color.setHex(0xffb300); // Amber
      } else {
        b.hpBarFillMat.color.setHex(0xf44336); // Red
      }
    }

    if (b.hp <= 0) {
      this.breakBarricade(b);
      return true;
    }

    this.applyWearVisuals(b, false);
    return false;
  }

  /**
   * Finds the closest active damaged barricade within range (zero heap allocations).
   */
  public findNearestDamagedBarricadeIndex(x: number, z: number, maxRange: number): number {
    let bestIdx = -1;
    let bestDistSq = maxRange * maxRange;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active || b.hp >= b.maxHp) continue;
      const dx = b.x - x;
      const dz = b.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  /**
   * Restores a damaged sandbag barricade to full HP and hides its health bar cleanly.
   */
  public repairBarricade(index: number): boolean {
    if (index < 0 || index >= this.pool.length) return false;
    const b = this.pool[index];
    if (!b.active || b.hp >= b.maxHp) return false;
    b.hp = b.maxHp;
    b.hitFlashTimer = 0;
    b.lastHpRatio = 1;
    b.hpBarGroup.visible = false;
    b.hpBarFill.scale.x = 1;
    b.hpBarFillMat.color.setHex(0x4caf50);
    this.applyWearVisuals(b, true);
    return true;
  }

  private applyWearVisuals(b: BarricadeInstance, updateColor: boolean): void {
    if (b.hp <= 8) {
      b.topTier.visible = false;
      b.midTier.visible = false;
      b.root.scale.y = 0.86; // Noticeable sag
      if (updateColor) b.bagMat.color.setHex(this.criticalBagHex);
    } else if (b.hp <= 16) {
      b.topTier.visible = false;
      b.midTier.visible = true;
      b.root.scale.y = 0.94;
      if (updateColor) b.bagMat.color.setHex(this.wornBagHex);
    } else {
      b.topTier.visible = true;
      b.midTier.visible = true;
      b.root.scale.y = 1.0;
      if (updateColor) b.bagMat.color.setHex(this.healthyBagHex);
    }
  }

  private breakBarricade(b: BarricadeInstance): void {
    b.active = false;
    b.hp = 0;
    b.root.visible = false;
    b.hpBarGroup.visible = false;
    b.turret.active = false;
    b.turret.targetRombieIndex = -1;
    b.turret.recoilOffset = 0;
    b.turret.fireCooldown = 0;
    b.turret.mountMesh.visible = false;
    b.turret.headGroup.visible = false;
  }

  /**
   * Fast oriented-box contact check for 15 Hz AI blocking (zero allocations).
   * Returns barricade pool index if agent is touching/blocked by one, else -1.
   */
  public findBlockingBarricade(
    agentX: number,
    agentZ: number,
    agentRadius: number
  ): number {
    const halfW = BARRICADE_CONFIG.width * 0.5 + agentRadius;
    const halfD = BARRICADE_CONFIG.depth * 0.5 + agentRadius + 0.14;

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active) continue;

      const dx = agentX - b.x;
      const dz = agentZ - b.z;

      // Transform delta into barricade's local space using cached cos/sin
      const localX = dx * b.cosYaw - dz * b.sinYaw;
      const localZ = dx * b.sinYaw + dz * b.cosYaw;

      if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfD) {
        return i;
      }
    }
    return -1;
  }

  /**
   * Zero-allocation oriented-box collision push-out for players and Rombies.
   */
  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number,
    out: { x: number; z: number }
  ): void {
    let px = x;
    let pz = z;
    const halfW = BARRICADE_CONFIG.width * 0.5;
    const halfD = BARRICADE_CONFIG.depth * 0.5;
    const rSq = radius * radius;

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active) continue;

      const dx = px - b.x;
      const dz = pz - b.z;
      const localX = dx * b.cosYaw - dz * b.sinYaw;
      const localZ = dx * b.sinYaw + dz * b.cosYaw;

      const closestX = Math.max(-halfW, Math.min(localX, halfW));
      const closestZ = Math.max(-halfD, Math.min(localZ, halfD));
      const diffX = localX - closestX;
      const diffZ = localZ - closestZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq < rSq) {
        let pushLocalX = 0;
        let pushLocalZ = 0;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pushLocalX = (diffX / dist) * push;
          pushLocalZ = (diffZ / dist) * push;
        } else {
          const penX = halfW - Math.abs(localX);
          const penZ = halfD - Math.abs(localZ);
          if (penZ <= penX) {
            pushLocalZ = (localZ >= 0 ? 1 : -1) * (penZ + radius);
          } else {
            pushLocalX = (localX >= 0 ? 1 : -1) * (penX + radius);
          }
        }
        // Transform push back into world space
        px += pushLocalX * b.cosYaw + pushLocalZ * b.sinYaw;
        pz += -pushLocalX * b.sinYaw + pushLocalZ * b.cosYaw;
      }
    }

    out.x = px;
    out.z = pz;
  }

  public reset(): void {
    this.cancelPlacement();
    for (let i = 0; i < this.pool.length; i++) {
      this.breakBarricade(this.pool[i]);
    }
  }

  public dispose(): void {
    this.scene.remove(this.previewGroup);
    this.previewMat.dispose();
    this.baseGeo.dispose();
    this.midGeo.dispose();
    this.topGeo.dispose();
    this.turretBaseGeo.dispose();
    this.turretHeadGeo.dispose();
    this.turretBarrelGeo.dispose();
    this.turretBaseMat.dispose();
    this.turretHeadMat.dispose();
    this.turretBarrelMat.dispose();
    this.hpBgGeo.dispose();
    this.hpFillGeo.dispose();
    this.hpBgMat.dispose();

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      this.scene.remove(b.root);
      b.bagMat.dispose();
      b.hpBarFillMat.dispose();
    }
  }
}
