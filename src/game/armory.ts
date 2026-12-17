import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config';
import { CirclePushResult } from './state';

export const ARMORY_DOOR_CONFIG = {
  maxHp: 30,          // 30 consecutive zombie hits to break down
  repairDelay: 3.0,   // Seconds without damage before auto-repair begins
  repairRate: 10.0,   // HP repaired per second once delay elapses
  doorWidth: 2.0,
  doorHeight: 2.6,
  wallHeight: 4.2,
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

export interface ArmoryDoorState {
  id: number;
  label: 'South' | 'East' | 'North';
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
  purchasedOpen: boolean;
  hp: number;
  maxHp: number;
  isOpen: boolean;
  broken: boolean;
  timeSinceLastDamage: number;
  hitFlashTimer: number;
  currentAngle: number;
}

export function createInitialArmoryDoors(): ArmoryDoorState[] {
  const halfW = ARMORY_DOOR_CONFIG.doorWidth * 0.5;
  const halfThick = 0.225;
  return [
    {
      id: 0,
      label: 'South',
      axis: 'x',
      x: CONFIG.ARMORY_DOORS[0].x,
      z: CONFIG.ARMORY_DOORS[0].z,
      minX: CONFIG.ARMORY_DOORS[0].x - halfW,
      maxX: CONFIG.ARMORY_DOORS[0].x + halfW,
      minZ: CONFIG.ARMORY_DOORS[0].z - halfThick,
      maxZ: CONFIG.ARMORY_DOORS[0].z + halfThick,
      hingeX: CONFIG.ARMORY_DOORS[0].x - (halfW - 0.02),
      hingeZ: CONFIG.ARMORY_DOORS[0].z,
      swingDir: 1, // Swings inward (-Z) into Armory
      cost: CONFIG.ARMORY_DOORS[0].cost,
      purchasedOpen: false,
      hp: ARMORY_DOOR_CONFIG.maxHp,
      maxHp: ARMORY_DOOR_CONFIG.maxHp,
      isOpen: false,
      broken: false,
      timeSinceLastDamage: ARMORY_DOOR_CONFIG.repairDelay,
      hitFlashTimer: 0,
      currentAngle: 0,
    },
    {
      id: 1,
      label: 'East',
      axis: 'z',
      x: CONFIG.ARMORY_DOORS[1].x,
      z: CONFIG.ARMORY_DOORS[1].z,
      minX: CONFIG.ARMORY_DOORS[1].x - halfThick,
      maxX: CONFIG.ARMORY_DOORS[1].x + halfThick,
      minZ: CONFIG.ARMORY_DOORS[1].z - halfW,
      maxZ: CONFIG.ARMORY_DOORS[1].z + halfW,
      hingeX: CONFIG.ARMORY_DOORS[1].x,
      hingeZ: CONFIG.ARMORY_DOORS[1].z - (halfW - 0.02),
      swingDir: -1, // Swings inward (-X) into Armory
      cost: CONFIG.ARMORY_DOORS[1].cost,
      purchasedOpen: false,
      hp: ARMORY_DOOR_CONFIG.maxHp,
      maxHp: ARMORY_DOOR_CONFIG.maxHp,
      isOpen: false,
      broken: false,
      timeSinceLastDamage: ARMORY_DOOR_CONFIG.repairDelay,
      hitFlashTimer: 0,
      currentAngle: 0,
    },
    {
      id: 2,
      label: 'North',
      axis: 'x',
      x: CONFIG.ARMORY_DOORS[2].x,
      z: CONFIG.ARMORY_DOORS[2].z,
      minX: CONFIG.ARMORY_DOORS[2].x - halfW,
      maxX: CONFIG.ARMORY_DOORS[2].x + halfW,
      minZ: CONFIG.ARMORY_DOORS[2].z - halfThick,
      maxZ: CONFIG.ARMORY_DOORS[2].z + halfThick,
      hingeX: CONFIG.ARMORY_DOORS[2].x - (halfW - 0.02),
      hingeZ: CONFIG.ARMORY_DOORS[2].z,
      swingDir: -1, // Swings inward (+Z) into Armory
      cost: CONFIG.ARMORY_DOORS[2].cost,
      purchasedOpen: false,
      hp: ARMORY_DOOR_CONFIG.maxHp,
      maxHp: ARMORY_DOOR_CONFIG.maxHp,
      isOpen: false,
      broken: false,
      timeSinceLastDamage: ARMORY_DOOR_CONFIG.repairDelay,
      hitFlashTimer: 0,
      currentAngle: 0,
    },
  ];
}

export function toggleArmoryDoor(door: ArmoryDoorState): boolean {
  if (door.broken || door.purchasedOpen) return false;
  door.isOpen = !door.isOpen;
  return true;
}

export function damageArmoryDoor(door: ArmoryDoorState, amount: number): boolean {
  if (door.broken || door.purchasedOpen || amount <= 0) return false;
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

export function stepArmoryDoors(
  doors: ArmoryDoorState[],
  dt: number,
  doorwayBlockedFlags?: readonly boolean[]
): void {
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.hitFlashTimer > 0) {
      d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
    }

    if (d.purchasedOpen) {
      d.isOpen = true;
      d.broken = false;
      d.hp = d.maxHp;
    } else {
      if (d.hp < d.maxHp) {
        d.timeSinceLastDamage += dt;
        if (d.timeSinceLastDamage >= ARMORY_DOOR_CONFIG.repairDelay) {
          d.hp = Math.min(d.maxHp, d.hp + ARMORY_DOOR_CONFIG.repairRate * dt);
        }
      }
      if (d.broken && d.hp >= d.maxHp && !(doorwayBlockedFlags && doorwayBlockedFlags[i])) {
        d.broken = false;
        d.isOpen = false;
      }
    }

    const targetAngle =
      !d.broken && (d.purchasedOpen || d.isOpen) ? d.swingDir * ARMORY_DOOR_CONFIG.swingAngle : 0;
    const lerpAlpha = 1 - Math.exp(-ARMORY_DOOR_CONFIG.swingSpeed * dt);
    d.currentAngle += (targetAngle - d.currentAngle) * lerpAlpha;
  }
}

export function isDoorBlockingActor(door: ArmoryDoorState, isZombie: boolean): boolean {
  if (door.purchasedOpen || door.broken) return false;
  if (isZombie) return true; // Zombies cannot pass closed doors
  return !door.isOpen;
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

export function findBlockingArmoryDoor(
  x: number,
  z: number,
  radius: number,
  doors: readonly ArmoryDoorState[]
): number {
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.broken || d.purchasedOpen) continue;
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

export function isInsideArmory(x: number, z: number): boolean {
  const interior = CONFIG.ARMORY_INTERIOR;
  return (
    x >= interior.minX &&
    x <= interior.maxX &&
    z >= interior.minZ &&
    z <= interior.maxZ
  );
}

export function computeArmorySteerTarget(
  rx: number,
  rz: number,
  playerX: number,
  playerZ: number,
  doors: readonly ArmoryDoorState[],
  out: CirclePushResult = { x: playerX, z: playerZ }
): CirclePushResult {
  const playerIn = isInsideArmory(playerX, playerZ);
  const rombieIn = isInsideArmory(rx, rz);

  if (playerIn === rombieIn) {
    out.x = playerX;
    out.z = playerZ;
    return out;
  }

  // Prefer permanently opened or broken doorways, else nearest closed firing-port door
  let chosenIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    const dist = Math.hypot(rx - d.x, rz - d.z);
    const passable = d.purchasedOpen || d.broken;
    const score = passable ? dist * 0.32 : dist;
    if (score < bestScore) {
      bestScore = score;
      chosenIdx = i;
    }
  }

  const targetDoor = doors[chosenIdx];
  if (!targetDoor) {
    out.x = playerX;
    out.z = playerZ;
    return out;
  }

  const ab = CONFIG.ARMORY_BOUNDS;
  const cornerX = ab.maxX + 0.95; // 8.95
  const cornerNegX = ab.minX - 0.95; // -8.95
  const cornerPosZ = ab.maxZ + 0.95; // 6.45
  const cornerNegZ = ab.minZ - 0.95; // -7.45

  if (playerIn && !rombieIn) {
    if (targetDoor.axis === 'x') {
      // South (z = +5.275) or North (z = -6.275)
      const isSouth = targetDoor.z > 0;
      const besideSideWall =
        Math.abs(rx) > ab.maxX - 0.4 &&
        ((isSouth && rz < ab.maxZ + 0.35) || (!isSouth && rz > ab.minZ - 0.35));
      const oppositeSide =
        (isSouth && rz < ab.minZ + 0.1) || (!isSouth && rz > ab.maxZ - 0.1);
      if (besideSideWall || oppositeSide) {
        out.x = rx >= 0 ? cornerX : cornerNegX;
        out.z = isSouth ? cornerPosZ : cornerNegZ;
        return out;
      }
      out.x = targetDoor.x;
      out.z = targetDoor.z + (isSouth ? 0.55 : -0.55);
      return out;
    } else {
      // East door (x = +7.775, z = -0.5)
      if (rx < ab.maxX - 0.35) {
        out.x = cornerX;
        out.z = rz >= targetDoor.z ? cornerPosZ : cornerNegZ;
        return out;
      }
      out.x = targetDoor.x + 0.55;
      out.z = targetDoor.z;
      return out;
    }
  }

  // Zombie inside Armory while player is outside: exit straight through chosen doorway
  if (targetDoor.axis === 'x') {
    out.x = targetDoor.x;
    out.z = targetDoor.z + (targetDoor.z > 0 ? 0.85 : -0.85);
  } else {
    out.x = targetDoor.x + 0.85;
    out.z = targetDoor.z;
  }
  return out;
}

interface DoorVisual {
  root: THREE.Group;
  hingeGroup: THREE.Group;
  leafMesh: THREE.Mesh;
  leafMat: THREE.MeshLambertMaterial;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarFillMat: THREE.MeshBasicMaterial;
  lastHpRatio: number;
}

export class ArmoryDoorSystem {
  public readonly doors: ArmoryDoorState[];
  public readonly doorLeafMeshes: THREE.Mesh[] = [];
  private readonly visuals: DoorVisual[] = [];
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly doorwayBlockedScratch: boolean[] = [false, false, false];

  constructor(scene: THREE.Scene) {
    this.group.name = 'ArmoryDoorsGroup';
    this.doors = createInitialArmoryDoors();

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

    // Doorway lintel (fills 2.60m .. 4.20m) & side jambs (0 .. 2.60m)
    const frameTopGeo = new THREE.BoxGeometry(w + 0.24, headerH, t + 0.22);
    const frameHeaderTrimGeo = new THREE.BoxGeometry(w + 0.28, 0.09, t + 0.26);
    this.geometries.push(frameTopGeo, frameHeaderTrimGeo);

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
    this.materials.push(lintelMat, ironMat, brassMat, hpBgMat);

    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      const root = new THREE.Group();
      root.position.set(d.x, 0, d.z);
      if (d.axis === 'z') {
        root.rotation.y = -Math.PI / 2;
      }

      // Doorway lintel (wall-matched stone + brass header trim) & side jambs
      const lintel = new THREE.Mesh(frameTopGeo, lintelMat);
      lintel.position.set(0, h + headerH * 0.5, 0);
      root.add(lintel);

      const lintelTrim = new THREE.Mesh(frameHeaderTrimGeo, brassMat);
      lintelTrim.position.set(0, h + 0.045, 0);
      root.add(lintelTrim);

      const jambL = new THREE.Mesh(frameSideGeo, ironMat);
      jambL.position.set(-w * 0.5 - 0.03, h * 0.5, 0);
      root.add(jambL);

      const jambR = new THREE.Mesh(frameSideGeo, ironMat);
      jambR.position.set(w * 0.5 + 0.03, h * 0.5, 0);
      root.add(jambR);

      // Swinging firing-port reinforced wood + iron door leaf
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

      // World-space billboard HP bar (attached to unrotated group so East door aligns cleanly)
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
        hpBarGroup,
        hpBarFill,
        hpBarFillMat,
        lastHpRatio: 1,
      });
    }

    scene.add(this.group);
  }

  public syncPurchasedDoors(armoryDoorsOpen: readonly boolean[]): void {
    for (let i = 0; i < this.doors.length; i++) {
      const opened = Boolean(armoryDoorsOpen[i]);
      const d = this.doors[i];
      if (opened && !d.purchasedOpen) {
        d.purchasedOpen = true;
        d.isOpen = true;
        d.broken = false;
        d.hp = d.maxHp;
      }
    }
  }

  public reset(): void {
    const fresh = createInitialArmoryDoors();
    for (let i = 0; i < this.doors.length; i++) {
      Object.assign(this.doors[i], fresh[i]);
      const v = this.visuals[i];
      v.hingeGroup.visible = true;
      v.hingeGroup.rotation.y = 0;
      v.leafMat.color.setHex(0x7c4f2d);
      v.leafMat.emissive.setHex(0x120a04);
      v.hpBarGroup.visible = false;
      v.lastHpRatio = 1;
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

  public findNearestInteractableDoor(x: number, z: number): { index: number; distSq: number } | null {
    const maxSq = ARMORY_DOOR_CONFIG.interactRange * ARMORY_DOOR_CONFIG.interactRange;
    let bestIdx = -1;
    let bestSq = maxSq;
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (d.purchasedOpen) continue;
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

  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number,
    isZombie: boolean,
    out: CirclePushResult = { x, z }
  ): CirclePushResult {
    return resolveArmoryDoorCollision(x, z, radius, this.doors, isZombie, out);
  }

  public findBlockingDoor(x: number, z: number, radius: number): number {
    return findBlockingArmoryDoor(x, z, radius, this.doors);
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    playerX: number,
    playerZ: number,
    rombies: ReadonlyArray<{ active: boolean; isDying: boolean; x: number; z: number }>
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
    }

    stepArmoryDoors(this.doors, dt, this.doorwayBlockedScratch);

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

      if (!d.purchasedOpen && d.hp < d.maxHp) {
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
