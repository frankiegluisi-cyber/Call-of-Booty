import * as THREE from 'three';
import { CONFIG } from './config';
import { ArmoryDoorSystem, isInsideArmory } from './armory';
import { BarricadeSystem } from './barricades';
import { CirclePushResult, resolveArenaMovement } from './state';

export const RIOT_DUO_CONFIG = {
  cost: CONFIG.RIOT_DUO_COST,
  npcCount: 2,
  shieldMaxHits: 30,
  radius: 0.48,
  flankDistM: 3.65,
  flankAngleRad: (64 * Math.PI) / 180,
  moveSpeed: 6.2,
  fadeEnterDistM: 2.4,
  fadeExitDistM: 2.8,
  fadeOpacity: 0.28,
  tauntRadiusM: 14.0,
  tauntRatio: 0.5,
  armDelayS: 0.35,
  bombRadiusM: 6.5,
  bombNormalKillDamage: 9999,
  bombBossDamage: 480,
  bombKnockback: 9.2,
} as const;

export const RIOT_DUO_COST = RIOT_DUO_CONFIG.cost;
export const RIOT_SHIELD_MAX_HITS = RIOT_DUO_CONFIG.shieldMaxHits;
export const RIOT_TAUNT_RADIUS_M = RIOT_DUO_CONFIG.tauntRadiusM;
export const RIOT_BOMB_RADIUS_M = RIOT_DUO_CONFIG.bombRadiusM;

export type RiotNpcLifecycle = 'inactive' | 'active' | 'arming';

export interface RiotDuoNpcState {
  index: number;
  flankSign: -1 | 1;
  lifecycle: RiotNpcLifecycle;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  gaitPhase: number;
  shieldHitsTaken: number;
  armTimer: number;
  flashTimer: number;
  isFaded: boolean;
  opacity: number;
  nearestAggroZombieIndex: number;
}

const _flankGoal: CirclePushResult = { x: 0, z: 0 };
const _npcPush: CirclePushResult = { x: 0, z: 0 };

export function createInitialRiotNpcState(index: number): RiotDuoNpcState {
  return {
    index,
    flankSign: index === 0 ? -1 : 1,
    lifecycle: 'inactive',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    gaitPhase: index * 1.4,
    shieldHitsTaken: 0,
    armTimer: 0,
    flashTimer: 0,
    isFaded: false,
    opacity: 1,
    nearestAggroZombieIndex: -1,
  };
}

export function getShieldRemainingHits(npc: Pick<RiotDuoNpcState, 'shieldHitsTaken'>): number {
  return Math.max(0, RIOT_DUO_CONFIG.shieldMaxHits - npc.shieldHitsTaken);
}

/**
 * Diegetic shield integrity stage across 30 -> 15 -> 5 hits remaining:
 * 'healthy' (> 15 remaining), 'worn' (6..15 remaining), 'critical' (<= 5 remaining).
 */
export function getShieldIntegrityStage(
  shieldHitsTaken: number,
  maxHits: number = RIOT_DUO_CONFIG.shieldMaxHits
): 'healthy' | 'worn' | 'critical' {
  const remaining = Math.max(0, maxHits - shieldHitsTaken);
  if (remaining <= 5) return 'critical';
  if (remaining <= 15) return 'worn';
  return 'healthy';
}

export function computeRiotBombZombieDamage(distM: number, isBoss: boolean): number {
  if (distM > RIOT_DUO_CONFIG.bombRadiusM) return 0;
  if (!isBoss) return RIOT_DUO_CONFIG.bombNormalKillDamage;
  const falloff = 1 - 0.35 * (distM / RIOT_DUO_CONFIG.bombRadiusM);
  return Math.round(RIOT_DUO_CONFIG.bombBossDamage * falloff);
}

/**
 * Computes left/right forward-side flank position (~3.65m at ±64°) outside the center crosshair cone,
 * clamped cleanly out of solid Armory walls, closed doors, and arena obstacles.
 */
export function computeRiotFlankGoal(
  playerX: number,
  playerZ: number,
  playerYaw: number,
  flankSign: -1 | 1,
  pierUnlocked: boolean,
  armory: ArmoryDoorSystem,
  out: CirclePushResult = { x: 0, z: 0 }
): CirclePushResult {
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);

  const cosA = Math.cos(RIOT_DUO_CONFIG.flankAngleRad);
  const sinA = Math.sin(RIOT_DUO_CONFIG.flankAngleRad) * flankSign;

  const rawX = playerX + (fwdX * cosA + rightX * sinA) * RIOT_DUO_CONFIG.flankDistM;
  const rawZ = playerZ + (fwdZ * cosA + rightZ * sinA) * RIOT_DUO_CONFIG.flankDistM;

  resolveArenaMovement(rawX, rawZ, RIOT_DUO_CONFIG.radius, pierUnlocked, undefined, out);
  armory.resolveCircleCollision(out.x, out.z, RIOT_DUO_CONFIG.radius, true, out);

  // If player is outside Armory and flank goal somehow slipped inside with closed doors, clamp toward player
  if (!isInsideArmory(playerX, playerZ) && isInsideArmory(out.x, out.z)) {
    out.x = playerX + rightX * flankSign * 1.9;
    out.z = playerZ + rightZ * flankSign * 1.9;
    resolveArenaMovement(out.x, out.z, RIOT_DUO_CONFIG.radius, pierUnlocked, undefined, out);
    armory.resolveCircleCollision(out.x, out.z, RIOT_DUO_CONFIG.radius, true, out);
  }
  return out;
}

/**
 * Hysteresis proximity pass-through & material fade:
 * - Enters faded state (< 2.4m): player collision disabled, target opacity 0.28
 * - Exits faded state (> 2.8m): target opacity 1.0 restored with depthWrite true
 */
export function stepRiotProximityFade(
  npc: Pick<RiotDuoNpcState, 'isFaded' | 'opacity'>,
  distToPlayer: number,
  dt: number
): boolean {
  if (!npc.isFaded && distToPlayer < RIOT_DUO_CONFIG.fadeEnterDistM) {
    npc.isFaded = true;
  } else if (npc.isFaded && distToPlayer > RIOT_DUO_CONFIG.fadeExitDistM) {
    npc.isFaded = false;
  }

  const targetOpacity = npc.isFaded ? RIOT_DUO_CONFIG.fadeOpacity : 1.0;
  const alpha = 1 - Math.exp(-12 * Math.max(0, dt));
  npc.opacity += (targetOpacity - npc.opacity) * alpha;
  if (Math.abs(npc.opacity - targetOpacity) < 0.005) {
    npc.opacity = targetOpacity;
  }
  return npc.isFaded;
}

export function isRiotNpcPassThrough(distToPlayer: number): boolean {
  return distToPlayer < RIOT_DUO_CONFIG.fadeEnterDistM;
}

export interface RiotTauntRombieCandidate {
  index: number;
  active: boolean;
  isDying: boolean;
  x: number;
  z: number;
  targetRiotIndex: number;
}

function findNearestActiveRiotNpc(
  rx: number,
  rz: number,
  npcs: readonly RiotDuoNpcState[]
): number {
  let bestIdx = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.lifecycle !== 'active') continue;
    const dx = npc.x - rx;
    const dz = npc.z - rz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Zero-GC deterministic 50% zombie taunt/aggro split within RIOT_TAUNT_RADIUS_M.
 * Uses stable index parity + existing-assignment retention so targets never jitter tick-to-tick,
 * diverts all taunted zombies to the surviving NPC if one goes down, and immediately releases
 * zombies back to the player once both NPCs are inactive/arming.
 */
export function assignRiotDuoTaunts(
  playerX: number,
  playerZ: number,
  npcs: readonly RiotDuoNpcState[],
  rombies: readonly RiotTauntRombieCandidate[],
  tauntRadiusM: number = RIOT_DUO_CONFIG.tauntRadiusM
): void {
  let activeNpcCount = 0;
  for (let i = 0; i < npcs.length; i++) {
    npcs[i].nearestAggroZombieIndex = -1;
    if (npcs[i].lifecycle === 'active') activeNpcCount++;
  }

  if (activeNpcCount === 0) {
    for (let i = 0; i < rombies.length; i++) {
      rombies[i].targetRiotIndex = -1;
    }
    return;
  }

  const tauntRadiusSq = tauntRadiusM * tauntRadiusM;
  let inRadiusCount = 0;
  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i];
    if (!r.active || r.isDying) {
      r.targetRiotIndex = -1;
      continue;
    }
    const dx = r.x - playerX;
    const dz = r.z - playerZ;
    if (dx * dx + dz * dz <= tauntRadiusSq) {
      inRadiusCount++;
    } else {
      r.targetRiotIndex = -1;
    }
  }

  const maxTaunted = Math.floor(inRadiusCount * RIOT_DUO_CONFIG.tauntRatio);
  if (maxTaunted <= 0) {
    for (let i = 0; i < rombies.length; i++) {
      rombies[i].targetRiotIndex = -1;
    }
    return;
  }

  // Pass 1: Keep existing valid assignments (even parity first, then odd parity) up to maxTaunted
  let assignedCount = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying || r.targetRiotIndex < 0) continue;
      if (((r.index & 1) === 0) !== (pass === 0)) continue;
      const dx = r.x - playerX;
      const dz = r.z - playerZ;
      if (dx * dx + dz * dz > tauntRadiusSq) {
        r.targetRiotIndex = -1;
        continue;
      }
      if (assignedCount < maxTaunted) {
        r.targetRiotIndex = findNearestActiveRiotNpc(r.x, r.z, npcs);
        if (r.targetRiotIndex >= 0) assignedCount++;
      } else {
        r.targetRiotIndex = -1;
      }
    }
  }

  // Pass 2: Assign new in-radius zombies (even parity first, then odd parity) up to maxTaunted
  if (assignedCount < maxTaunted) {
    for (let pass = 0; pass < 2 && assignedCount < maxTaunted; pass++) {
      for (let i = 0; i < rombies.length && assignedCount < maxTaunted; i++) {
        const r = rombies[i];
        if (!r.active || r.isDying || r.targetRiotIndex >= 0) continue;
        if (((r.index & 1) === 0) !== (pass === 0)) continue;
        const dx = r.x - playerX;
        const dz = r.z - playerZ;
        if (dx * dx + dz * dz > tauntRadiusSq) continue;
        r.targetRiotIndex = findNearestActiveRiotNpc(r.x, r.z, npcs);
        if (r.targetRiotIndex >= 0) assignedCount++;
      }
    }
  }

  // Pass 3: Track nearest aggroed zombie for each active NPC so its shield rotates cleanly toward threat
  for (let n = 0; n < npcs.length; n++) {
    const npc = npcs[n];
    if (npc.lifecycle !== 'active') continue;
    let bestZIdx = -1;
    let bestZDistSq = Infinity;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying || r.targetRiotIndex !== n) continue;
      const dx = r.x - npc.x;
      const dz = r.z - npc.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestZDistSq) {
        bestZDistSq = dSq;
        bestZIdx = i;
      }
    }
    npc.nearestAggroZombieIndex = bestZIdx;
  }
}

interface RiotNpcVisualRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shieldGroup: THREE.Group;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  armorMat: THREE.MeshLambertMaterial;
  shieldMat: THREE.MeshLambertMaterial;
  visorMat: THREE.MeshLambertMaterial;
  trimMat: THREE.MeshLambertMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  hpBgMat: THREE.MeshBasicMaterial;
  hpFillMat: THREE.MeshBasicMaterial;
  materials: THREE.Material[];
}

export class RiotDuoSystem {
  public readonly npcs: [RiotDuoNpcState, RiotDuoNpcState] = [
    createInitialRiotNpcState(0),
    createInitialRiotNpcState(1),
  ];

  private readonly rigs: [RiotNpcVisualRig, RiotNpcVisualRig];
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly billboardQuat = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    this.rigs = [this.buildNpcRig(scene, 0), this.buildNpcRig(scene, 1)];
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.sharedGeos.push(geo);
    return geo;
  }

  private buildNpcRig(scene: THREE.Scene, index: number): RiotNpcVisualRig {
    const root = new THREE.Group();
    root.name = `RiotShieldNpc_${index}`;
    root.visible = false;

    const armorMat = new THREE.MeshLambertMaterial({
      color: 0x2a3b4c,
      flatShading: true,
    });
    const shieldMat = new THREE.MeshLambertMaterial({
      color: 0x3b4958,
      flatShading: true,
    });
    const visorMat = new THREE.MeshLambertMaterial({
      color: 0x45d8ff,
      emissive: 0x105572,
      flatShading: true,
    });
    const trimMat = new THREE.MeshLambertMaterial({
      color: 0x45d8ff,
      emissive: 0x0e3d54,
      flatShading: true,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05090e,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const hpBgMat = new THREE.MeshBasicMaterial({
      color: 0x101822,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const hpFillMat = new THREE.MeshBasicMaterial({
      color: 0x45d8ff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });

    const materials: THREE.Material[] = [
      armorMat,
      shieldMat,
      visorMat,
      trimMat,
      shadowMat,
      hpBgMat,
      hpFillMat,
    ];

    // Contact shadow disc
    const shadowMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.46, 10)),
      shadowMat
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.018;
    root.add(shadowMesh);

    // Legs
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.72, 0.2));
    legGeo.translate(0, -0.36, 0);
    const legL = new THREE.Group();
    const legR = new THREE.Group();
    legL.position.set(-0.14, 0.74, 0);
    legR.position.set(0.14, 0.74, 0);
    legL.add(new THREE.Mesh(legGeo, armorMat));
    legR.add(new THREE.Mesh(legGeo, armorMat));
    root.add(legL, legR);

    // Upper body pivot
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.76, 0);
    root.add(bodyPivot);

    // Armored torso + tactical vest + helmet + subtle front glowing visor strip
    const torso = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.52, 0.68, 0.32)),
      armorMat
    );
    torso.position.set(0, 0.34, 0);
    bodyPivot.add(torso);

    const helmet = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.36, 0.34, 0.36)),
      armorMat
    );
    helmet.position.set(0, 0.89, 0);
    bodyPivot.add(helmet);

    const helmetVisor = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.3, 0.08, 0.06)),
      visorMat
    );
    helmetVisor.position.set(0, 0.91, 0.19);
    bodyPivot.add(helmetVisor);

    // Prominent front-mounted Riot Shield (+Z front face)
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(0, 0.32, 0.42);
    bodyPivot.add(shieldGroup);

    const shieldPlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.84, 1.28, 0.08)),
      shieldMat
    );
    shieldGroup.add(shieldPlate);

    // Shield front reinforced boss & diegetic integrity visor strip on front face
    const shieldVisorFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.54, 0.16, 0.095)),
      armorMat
    );
    shieldVisorFrame.position.set(0, 0.34, 0.01);
    shieldGroup.add(shieldVisorFrame);

    const shieldVisorStrip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.46, 0.08, 0.105)),
      visorMat
    );
    shieldVisorStrip.position.set(0, 0.34, 0.015);
    shieldGroup.add(shieldVisorStrip);

    const shieldCrackTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.7, 0.12, 0.098)),
      trimMat
    );
    shieldCrackTrim.position.set(0, -0.22, 0.015);
    shieldGroup.add(shieldCrackTrim);

    // Compact billboard shield-integrity bar (hidden until damaged)
    const hpBarBg = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.82, 0.095)),
      hpBgMat
    );
    hpBarBg.position.set(0, 2.08, 0);
    hpBarBg.visible = false;
    root.add(hpBarBg);

    const hpFillGeo = this.trackGeo(new THREE.PlaneGeometry(0.78, 0.065));
    const hpBarFill = new THREE.Mesh(hpFillGeo, hpFillMat);
    hpBarFill.position.set(0, 2.08, 0.004);
    hpBarFill.visible = false;
    root.add(hpBarFill);

    scene.add(root);

    return {
      root,
      bodyPivot,
      legL,
      legR,
      shieldGroup,
      hpBarBg,
      hpBarFill,
      armorMat,
      shieldMat,
      visorMat,
      trimMat,
      shadowMat,
      hpBgMat,
      hpFillMat,
      materials,
    };
  }

  public getAliveCount(): number {
    let count = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      if (this.npcs[i].lifecycle !== 'inactive') count++;
    }
    return count;
  }

  public spawnDuo(
    originX: number,
    originZ: number,
    playerYaw: number
  ): void {
    // Spawn Left & Right flankers just clear of the Armory exterior terminal facing outward
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      Object.assign(npc, createInitialRiotNpcState(i));
      npc.lifecycle = 'active';
      npc.x = originX + rightX * npc.flankSign * 1.45 + fwdX * 0.25;
      npc.z = originZ + rightZ * npc.flankSign * 1.45 + fwdZ * 0.25;
      npc.yaw = Math.atan2(fwdX, fwdZ);

      const rig = this.rigs[i];
      rig.root.position.set(npc.x, 0, npc.z);
      rig.root.rotation.y = npc.yaw;
      rig.root.visible = true;
      this.syncShieldVisualState(i);
    }
  }

  public syncShieldVisualState(index: number): void {
    const npc = this.npcs[index];
    const rig = this.rigs[index];
    const ratio = Math.max(
      0,
      Math.min(1, 1 - npc.shieldHitsTaken / RIOT_DUO_CONFIG.shieldMaxHits)
    );
    const stage = getShieldIntegrityStage(npc.shieldHitsTaken);

    if (npc.lifecycle === 'arming') {
      const flashOn = Math.floor(npc.armTimer * 24) % 2 === 0;
      rig.visorMat.color.setHex(flashOn ? 0xff3b3b : 0xffffff);
      rig.visorMat.emissive.setHex(flashOn ? 0xaa1111 : 0x552200);
      rig.trimMat.color.setHex(0xff3b3b);
      rig.shieldMat.color.setHex(0x6e3535);
    } else if (stage === 'critical') {
      rig.visorMat.color.setHex(0xff4747);
      rig.visorMat.emissive.setHex(0x661212);
      rig.trimMat.color.setHex(0xff4747);
      rig.shieldMat.color.setHex(0x5b3b3d);
    } else if (stage === 'worn') {
      rig.visorMat.color.setHex(0xffb74d);
      rig.visorMat.emissive.setHex(0x5a3608);
      rig.trimMat.color.setHex(0xffb74d);
      rig.shieldMat.color.setHex(0x4c4a43);
    } else {
      rig.visorMat.color.setHex(0x45d8ff);
      rig.visorMat.emissive.setHex(0x105572);
      rig.trimMat.color.setHex(0x45d8ff);
      rig.shieldMat.color.setHex(0x3b4958);
    }

    // Hidden-until-damaged billboard bar
    const showBar = npc.lifecycle !== 'inactive' && npc.shieldHitsTaken > 0;
    rig.hpBarBg.visible = showBar;
    rig.hpBarFill.visible = showBar;
    if (showBar) {
      rig.hpBarFill.scale.x = Math.max(0.02, ratio);
      rig.hpFillMat.color.setHex(
        stage === 'critical' ? 0xff4747 : stage === 'worn' ? 0xffb74d : 0x45d8ff
      );
    }
  }

  public resolvePlayerCollision(
    px: number,
    pz: number,
    playerRadius: number,
    out: CirclePushResult
  ): CirclePushResult {
    let x = px;
    let z = pz;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.lifecycle === 'inactive') continue;
      const dx = x - npc.x;
      const dz = z - npc.z;
      const dist = Math.hypot(dx, dz);
      // Proximity pass-through: disable player-to-NPC solid collision inside fade radius (< 2.4m)
      if (isRiotNpcPassThrough(dist)) continue;
      const minSep = playerRadius + RIOT_DUO_CONFIG.radius;
      if (dist < minSep && dist > 1e-6) {
        const push = minSep - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      }
    }
    out.x = x;
    out.z = z;
    return out;
  }

  public applyShieldHit(
    npcIndex: number
  ): { applied: boolean; armed: boolean; hitX: number; hitY: number; hitZ: number } {
    const npc = this.npcs[npcIndex];
    if (!npc || npc.lifecycle !== 'active') {
      return { applied: false, armed: false, hitX: 0, hitY: 0, hitZ: 0 };
    }

    npc.shieldHitsTaken = Math.min(RIOT_DUO_CONFIG.shieldMaxHits, npc.shieldHitsTaken + 1);
    npc.flashTimer = 0.085;
    let armed = false;
    if (npc.shieldHitsTaken >= RIOT_DUO_CONFIG.shieldMaxHits) {
      npc.lifecycle = 'arming';
      npc.armTimer = RIOT_DUO_CONFIG.armDelayS;
      npc.vx = 0;
      npc.vz = 0;
      armed = true;
    }
    this.syncShieldVisualState(npcIndex);

    return {
      applied: true,
      armed,
      hitX: npc.x + Math.sin(npc.yaw) * 0.48,
      hitY: 1.15,
      hitZ: npc.z + Math.cos(npc.yaw) * 0.48,
    };
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    pierUnlocked: boolean,
    armory: ArmoryDoorSystem,
    barricades: BarricadeSystem,
    rombies?: readonly RiotTauntRombieCandidate[],
    onDetonate?: (npcIndex: number, x: number, z: number) => void
  ): void {
    this.billboardQuat.copy(camera.quaternion);
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const rig = this.rigs[i];
      if (npc.lifecycle === 'inactive') {
        rig.root.visible = false;
        continue;
      }

      if (npc.lifecycle === 'arming') {
        npc.armTimer -= dt;
        if (npc.armTimer <= 0) {
          const detX = npc.x;
          const detZ = npc.z;
          npc.lifecycle = 'inactive';
          npc.armTimer = 0;
          npc.vx = 0;
          npc.vz = 0;
          npc.nearestAggroZombieIndex = -1;
          rig.root.visible = false;
          rig.hpBarBg.visible = false;
          rig.hpBarFill.visible = false;
          rig.armorMat.opacity = 1;
          rig.armorMat.transparent = false;
          rig.armorMat.depthWrite = true;
          rig.shieldMat.opacity = 1;
          rig.shieldMat.transparent = false;
          rig.shieldMat.depthWrite = true;
          rig.visorMat.opacity = 1;
          rig.visorMat.transparent = false;
          rig.visorMat.depthWrite = true;
          rig.trimMat.opacity = 1;
          rig.trimMat.transparent = false;
          rig.trimMat.depthWrite = true;
          onDetonate?.(i, detX, detZ);
          continue;
        }
        this.syncShieldVisualState(i);
      }

      if (npc.flashTimer > 0) {
        npc.flashTimer = Math.max(0, npc.flashTimer - dt);
        if (npc.flashTimer === 0) {
          this.syncShieldVisualState(i);
        }
      }

      // Compute flank spot (~3.65m at ±64° outside center crosshair cone)
      computeRiotFlankGoal(
        playerX,
        playerZ,
        playerYaw,
        npc.flankSign,
        pierUnlocked,
        armory,
        _flankGoal
      );

      const toGoalX = _flankGoal.x - npc.x;
      const toGoalZ = _flankGoal.z - npc.z;
      const distGoal = Math.hypot(toGoalX, toGoalZ);

      let targetVx = 0;
      let targetVz = 0;
      if (distGoal > 0.22 && npc.lifecycle === 'active') {
        const speedScale = Math.min(1.25, Math.max(0.45, distGoal / 1.4));
        targetVx = (toGoalX / distGoal) * RIOT_DUO_CONFIG.moveSpeed * speedScale;
        targetVz = (toGoalZ / distGoal) * RIOT_DUO_CONFIG.moveSpeed * speedScale;
      }

      const velAlpha = 1 - Math.exp(-10 * dt);
      npc.vx += (targetVx - npc.vx) * velAlpha;
      npc.vz += (targetVz - npc.vz) * velAlpha;

      npc.x += npc.vx * dt;
      npc.z += npc.vz * dt;

      resolveArenaMovement(
        npc.x,
        npc.z,
        RIOT_DUO_CONFIG.radius,
        pierUnlocked,
        undefined,
        _npcPush
      );
      barricades.resolveCircleCollision(_npcPush.x, _npcPush.z, RIOT_DUO_CONFIG.radius, _npcPush);
      armory.resolveCircleCollision(_npcPush.x, _npcPush.z, RIOT_DUO_CONFIG.radius, true, _npcPush);
      npc.x = _npcPush.x;
      npc.z = _npcPush.z;

      // Keep duo partners gently separated if flank points compress against a wall
      if (i === 1 && this.npcs[0].lifecycle !== 'inactive') {
        const other = this.npcs[0];
        const dx = npc.x - other.x;
        const dz = npc.z - other.z;
        const dSq = dx * dx + dz * dz;
        const minPartnerDist = 1.08;
        if (dSq > 1e-6 && dSq < minPartnerDist * minPartnerDist) {
          const d = Math.sqrt(dSq);
          const halfPush = (minPartnerDist - d) * 0.5;
          npc.x += (dx / d) * halfPush;
          npc.z += (dz / d) * halfPush;
          other.x -= (dx / d) * halfPush;
          other.z -= (dz / d) * halfPush;
        }
      }

      // Proximity transparency & hysteresis (2.4m fade in -> 2.8m restore)
      const distPlayer = Math.hypot(npc.x - playerX, npc.z - playerZ);
      stepRiotProximityFade(npc, distPlayer, dt);
      const fadedMat = npc.opacity < 0.99;
      rig.armorMat.opacity = npc.opacity;
      rig.armorMat.transparent = fadedMat;
      rig.armorMat.depthWrite = !fadedMat;
      rig.shieldMat.opacity = npc.opacity;
      rig.shieldMat.transparent = fadedMat;
      rig.shieldMat.depthWrite = !fadedMat;
      rig.visorMat.opacity = npc.opacity;
      rig.visorMat.transparent = fadedMat;
      rig.visorMat.depthWrite = !fadedMat;
      rig.trimMat.opacity = npc.opacity;
      rig.trimMat.transparent = fadedMat;
      rig.trimMat.depthWrite = !fadedMat;
      rig.shadowMat.opacity = 0.4 * npc.opacity;

      if (npc.flashTimer > 0 && npc.lifecycle === 'active') {
        rig.shieldMat.emissive.setHex(0x3a5b6e);
      } else {
        rig.shieldMat.emissive.setHex(0x000000);
      }

      // Rotate front riot shield cleanly toward nearest aggroed zombie (or outward player forward)
      let lookX = fwdX;
      let lookZ = fwdZ;
      if (rombies && npc.nearestAggroZombieIndex >= 0) {
        const threat = rombies[npc.nearestAggroZombieIndex];
        if (threat && threat.active && !threat.isDying) {
          lookX = threat.x - npc.x;
          lookZ = threat.z - npc.z;
        }
      }
      const targetYaw = Math.atan2(lookX, lookZ);
      let diff = targetYaw - npc.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      npc.yaw += diff * (1 - Math.exp(-9 * dt));

      // Gait animation
      const speed = Math.hypot(npc.vx, npc.vz);
      if (speed > 0.2) {
        npc.gaitPhase += speed * dt * 2.2;
        const swing = Math.sin(npc.gaitPhase) * 0.42;
        rig.legL.rotation.x = swing;
        rig.legR.rotation.x = -swing;
      } else {
        rig.legL.rotation.x *= Math.exp(-10 * dt);
        rig.legR.rotation.x *= Math.exp(-10 * dt);
      }

      rig.root.visible = true;
      rig.root.position.set(npc.x, 0, npc.z);
      rig.root.rotation.y = npc.yaw;
      if (rig.hpBarBg.visible) {
        rig.hpBarBg.quaternion.copy(this.billboardQuat);
        rig.hpBarFill.quaternion.copy(this.billboardQuat);
      }
    }
  }

  public reset(): void {
    for (let i = 0; i < this.npcs.length; i++) {
      Object.assign(this.npcs[i], createInitialRiotNpcState(i));
      const rig = this.rigs[i];
      rig.root.visible = false;
      rig.hpBarBg.visible = false;
      rig.hpBarFill.visible = false;
      rig.armorMat.opacity = 1;
      rig.armorMat.transparent = false;
      rig.armorMat.depthWrite = true;
      rig.shieldMat.opacity = 1;
      rig.shieldMat.transparent = false;
      rig.shieldMat.depthWrite = true;
      rig.visorMat.opacity = 1;
      rig.visorMat.transparent = false;
      rig.visorMat.depthWrite = true;
      rig.trimMat.opacity = 1;
      rig.trimMat.transparent = false;
      rig.trimMat.depthWrite = true;
    }
  }

  public dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    this.sharedGeos.length = 0;
    for (let i = 0; i < this.rigs.length; i++) {
      for (const m of this.rigs[i].materials) m.dispose();
      this.rigs[i].root.removeFromParent();
    }
  }
}
