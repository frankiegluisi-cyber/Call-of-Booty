import * as THREE from 'three';
import { CONFIG } from './config';
import { ArmoryDoorSystem, getRoomZone, isInsideArmory } from './armory';
import { BarricadeSystem } from './barricades';
import { CirclePushResult, resolveArenaMovement } from './state';

export const RIOT_DUO_CONFIG = {
  cost: CONFIG.RIOT_DUO_COST,
  npcCount: 2,
  shieldMaxHits: 30,
  radius: 0.48,
  doorClearanceRadius: 0.32,
  interceptDistM: 2.35,
  interceptMinDistM: 1.7,
  moveSpeed: 6.4,
  fadeEnterDistM: 2.6,
  fadeExitDistM: 2.95,
  viewConeDot: 0.88,
  viewConeExitDot: 0.83,
  viewConeRangeM: 12.0,
  fadeOpacity: 0.26,
  tauntPerNpc: 2,
  bashCooldownS: 3.2,
  bashRangeM: 1.9,
  bashDamage: 18,
  bashKnockback: 24.0,
  bashStunS: 0.6,
  bashLungeDurationS: 0.24,
  armDelayS: 0.35,
  bombRadiusM: 6.5,
  bombNormalKillDamage: 9999,
  bombBossDamage: 480,
  bombKnockback: 9.2,
} as const;

export const RIOT_DUO_COST = RIOT_DUO_CONFIG.cost;
export const RIOT_SHIELD_MAX_HITS = RIOT_DUO_CONFIG.shieldMaxHits;
export const RIOT_BOMB_RADIUS_M = RIOT_DUO_CONFIG.bombRadiusM;
export const RIOT_BASH_COOLDOWN_S = RIOT_DUO_CONFIG.bashCooldownS;
export const RIOT_BASH_DAMAGE = RIOT_DUO_CONFIG.bashDamage;
export const RIOT_BASH_RANGE_M = RIOT_DUO_CONFIG.bashRangeM;
export const RIOT_BASH_KNOCKBACK = RIOT_DUO_CONFIG.bashKnockback;
export const RIOT_BASH_STUN_S = RIOT_DUO_CONFIG.bashStunS;
export const RIOT_FADE_PROXIMITY_M = RIOT_DUO_CONFIG.fadeEnterDistM;
export const RIOT_VIEW_CONE_DOT = RIOT_DUO_CONFIG.viewConeDot;
export const RIOT_VIEW_CONE_RANGE_M = RIOT_DUO_CONFIG.viewConeRangeM;
export const RIOT_FADE_OPACITY = RIOT_DUO_CONFIG.fadeOpacity;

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
  bashCooldown: number;
  bashLungeTimer: number;
  isFaded: boolean;
  opacity: number;
  isInsideArmory: boolean;
  doorClearanceMode: boolean;
  nearestAggroZombieIndex: number;
}

const _interceptGoal: CirclePushResult = { x: 0, z: 0 };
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
    bashCooldown: 0,
    bashLungeTimer: 0,
    isFaded: false,
    opacity: 1,
    isInsideArmory: false,
    doorClearanceMode: false,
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

export function computeRiotBashDamage(wave = 1): number {
  return RIOT_DUO_CONFIG.bashDamage + Math.min(24, Math.max(0, wave - 1) * 2);
}

/**
 * Positions each living Riot Shield NPC proactively BETWEEN the player and incoming zombies
 * as a front-line shield wall, and guides NPCs cleanly through the unlocked Armory doorway
 * whenever the player enters or exits the Armory.
 */
export function computeRiotInterceptGoal(
  playerX: number,
  playerZ: number,
  playerYaw: number,
  npc: Pick<RiotDuoNpcState, 'x' | 'z' | 'flankSign' | 'nearestAggroZombieIndex' | 'isInsideArmory' | 'doorClearanceMode'>,
  pierUnlocked: boolean,
  armory: ArmoryDoorSystem,
  rombies?: readonly RiotTauntRombieCandidate[],
  out: CirclePushResult = { x: 0, z: 0 }
): CirclePushResult {
  const playerZone = getRoomZone(playerX, playerZ);
  const npcZone = getRoomZone(npc.x, npc.z);
  const playerIn = playerZone === 'armory';
  npc.isInsideArmory = npcZone === 'armory';
  npc.doorClearanceMode = false;

  if (playerZone !== npcZone) {
    let targetDoor = armory.doors[0];
    let bestDoorDistSq = Infinity;
    for (let i = 0; i < armory.doors.length; i++) {
      const d = armory.doors[i];
      if (!d.unlocked) continue;
      // Prefer door connecting either the player's room or the NPC's room
      const matchesRoom =
        d.targetRoom === playerZone ||
        d.targetRoom === npcZone ||
        (playerZone === 'exterior' || npcZone === 'exterior');
      const dx = npc.x - d.x;
      const dz = npc.z - d.z;
      const dSq = dx * dx + dz * dz - (matchesRoom ? 100 : 0);
      if (dSq < bestDoorDistSq) {
        bestDoorDistSq = dSq;
        targetDoor = d;
      }
    }
    if (targetDoor && targetDoor.unlocked) {
      const laneOffset = npc.flankSign * 0.22;
      if (targetDoor.axis === 'x') {
        const crossSign = playerZ >= targetDoor.z ? 1 : -1;
        if (Math.abs(npc.x - targetDoor.x) > 0.44 && (npc.z - targetDoor.z) * crossSign < -0.3) {
          out.x = targetDoor.x + laneOffset;
          out.z = targetDoor.z - crossSign * 0.95;
        } else {
          out.x = targetDoor.x + laneOffset;
          out.z = targetDoor.z + crossSign * 1.35;
        }
      } else {
        const crossSign = playerX >= targetDoor.x ? 1 : -1;
        if (Math.abs(npc.z - targetDoor.z) > 0.44 && (npc.x - targetDoor.x) * crossSign < -0.3) {
          out.x = targetDoor.x - crossSign * 0.95;
          out.z = targetDoor.z + laneOffset;
        } else {
          out.x = targetDoor.x + crossSign * 1.35;
          out.z = targetDoor.z + laneOffset;
        }
      }
      const doorDistSq =
        (npc.x - targetDoor.x) * (npc.x - targetDoor.x) +
        (npc.z - targetDoor.z) * (npc.z - targetDoor.z);
      if (doorDistSq <= 2.8 * 2.8) {
        npc.doorClearanceMode = true;
      }
      const rUse = npc.doorClearanceMode ? RIOT_DUO_CONFIG.doorClearanceRadius : RIOT_DUO_CONFIG.radius;
      resolveArenaMovement(out.x, out.z, rUse, pierUnlocked, undefined, out);
      return out;
    }
  }

  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);

  // Locate primary threat for this NPC (assigned aggro target or closest active zombie)
  let threatX = 0;
  let threatZ = 0;
  let hasThreat = false;

  if (rombies && npc.nearestAggroZombieIndex >= 0) {
    const t = rombies[npc.nearestAggroZombieIndex];
    if (t && t.active && !t.isDying) {
      threatX = t.x;
      threatZ = t.z;
      hasThreat = true;
    }
  }

  if (!hasThreat && rombies) {
    let bestScore = Infinity;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;
      const sameRoomBonus = isInsideArmory(r.x, r.z) === playerIn ? 0 : 4.5;
      const d = Math.hypot(r.x - playerX, r.z - playerZ) + sameRoomBonus;
      if (d < bestScore) {
        bestScore = d;
        threatX = r.x;
        threatZ = r.z;
        hasThreat = true;
      }
    }
  }

  let rawX: number;
  let rawZ: number;
  if (hasThreat) {
    const dx = threatX - playerX;
    const dz = threatZ - playerZ;
    const dist = Math.hypot(dx, dz);
    const ux = dist > 1e-4 ? dx / dist : fwdX;
    const uz = dist > 1e-4 ? dz / dist : fwdZ;
    const perpX = -uz;
    const perpZ = ux;
    const maxStand = playerIn ? 2.25 : RIOT_DUO_CONFIG.interceptDistM;
    const standOff = Math.min(maxStand, Math.max(RIOT_DUO_CONFIG.interceptMinDistM, dist * 0.52));
    const spread = playerIn ? 0.48 : 0.62;
    rawX = playerX + ux * standOff + perpX * npc.flankSign * spread;
    rawZ = playerZ + uz * standOff + perpZ * npc.flankSign * spread;
  } else {
    const readyDist = playerIn ? 1.85 : 2.15;
    const readySpread = playerIn ? 0.68 : 0.85;
    rawX = playerX + fwdX * readyDist + rightX * npc.flankSign * readySpread;
    rawZ = playerZ + fwdZ * readyDist + rightZ * npc.flankSign * readySpread;
  }

  resolveArenaMovement(rawX, rawZ, RIOT_DUO_CONFIG.radius, pierUnlocked, undefined, out);
  armory.resolveCircleCollision(out.x, out.z, RIOT_DUO_CONFIG.radius, false, out);

  // Keep guard goal on the player's side of the Armory wall if clamped across
  if (isInsideArmory(out.x, out.z) !== playerIn) {
    out.x = playerX + fwdX * 1.15 + rightX * npc.flankSign * 0.55;
    out.z = playerZ + fwdZ * 1.15 + rightZ * npc.flankSign * 0.55;
    resolveArenaMovement(out.x, out.z, RIOT_DUO_CONFIG.radius, pierUnlocked, undefined, out);
    armory.resolveCircleCollision(out.x, out.z, RIOT_DUO_CONFIG.radius, false, out);
    if (isInsideArmory(out.x, out.z) !== playerIn) {
      out.x = playerX;
      out.z = playerZ;
    }
  }

  return out;
}

/**
 * Hysteresis proximity + player forward view-cone transparency:
 * - Fades smoothly to ~0.26 opacity (depthWrite: false) when dist < 2.6m
 *   OR inside player view cone (dot > 0.88 within ~12m).
 * - Restores full opaque state (1.0, depthWrite: true) with hysteresis when clear.
 */
export function stepRiotViewTransparency(
  npc: Pick<RiotDuoNpcState, 'x' | 'z' | 'isFaded' | 'opacity'>,
  playerX: number,
  playerZ: number,
  fwdX: number,
  fwdZ: number,
  dt: number
): boolean {
  const dx = npc.x - playerX;
  const dz = npc.z - playerZ;
  const dist = Math.hypot(dx, dz);
  const dot = dist > 1e-4 ? (dx * fwdX + dz * fwdZ) / dist : 1.0;

  const enterProx = dist < RIOT_DUO_CONFIG.fadeEnterDistM;
  const enterCone = dist <= RIOT_DUO_CONFIG.viewConeRangeM && dot > RIOT_DUO_CONFIG.viewConeDot;
  const exitProx = dist > RIOT_DUO_CONFIG.fadeExitDistM;
  const exitCone =
    dist > RIOT_DUO_CONFIG.viewConeRangeM + 0.6 || dot < RIOT_DUO_CONFIG.viewConeExitDot;

  if (!npc.isFaded && (enterProx || enterCone)) {
    npc.isFaded = true;
  } else if (npc.isFaded && exitProx && exitCone) {
    npc.isFaded = false;
  }

  const targetOpacity = npc.isFaded ? RIOT_DUO_CONFIG.fadeOpacity : 1.0;
  const alpha = 1 - Math.exp(-14 * Math.max(0, dt));
  npc.opacity += (targetOpacity - npc.opacity) * alpha;
  if (Math.abs(npc.opacity - targetOpacity) < 0.005) {
    npc.opacity = targetOpacity;
  }
  return npc.isFaded;
}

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
  const alpha = 1 - Math.exp(-14 * Math.max(0, dt));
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
  isVaultingWindow?: boolean;
}

/**
 * Zero-GC closest-2 taunt assignment per living Riot Shield NPC:
 * Each active NPC selects up to the 2 closest active non-dying zombies relative to BOTH
 * the player and that NPC (dist(zombie, player) + dist(zombie, npc)), sharing cleanly
 * without stacking on the same zombie unless <= 2 active zombies exist.
 */
export function assignRiotDuoTaunts(
  playerX: number,
  playerZ: number,
  npcs: readonly RiotDuoNpcState[],
  rombies: readonly RiotTauntRombieCandidate[]
): void {
  let activeNpcMask = 0;
  for (let n = 0; n < npcs.length; n++) {
    npcs[n].nearestAggroZombieIndex = -1;
    if (npcs[n].lifecycle === 'active') {
      activeNpcMask |= 1 << n;
    }
  }

  let livingZombies = 0;
  let onlyZombieIdx = -1;
  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i];
    r.targetRiotIndex = -1;
    if (r.active && !r.isDying) {
      livingZombies++;
      if (onlyZombieIdx < 0) onlyZombieIdx = i;
    }
  }

  if (activeNpcMask === 0 || livingZombies === 0) {
    return;
  }

  let count0 = 0;
  let count1 = 0;
  const maxPerNpc = RIOT_DUO_CONFIG.tauntPerNpc;

  // Round-robin up to 2 picks per active NPC (total max 4 picks), always picking globally best unassigned (zombie, npc) pair first
  for (let step = 0; step < maxPerNpc * 2; step++) {
    let bestZ = -1;
    let bestN = -1;
    let bestScore = Infinity;

    for (let n = 0; n < npcs.length && n < 2; n++) {
      if ((activeNpcMask & (1 << n)) === 0) continue;
      const curCount = n === 0 ? count0 : count1;
      if (curCount >= maxPerNpc) continue;
      // Ensure partner gets its 1st pick before either NPC takes a 2nd pick when >= 2 zombies exist
      const otherActive = (activeNpcMask & (1 << (1 - n))) !== 0;
      const otherCount = n === 0 ? count1 : count0;
      if (otherActive && curCount > otherCount) continue;

      const npc = npcs[n];
      for (let i = 0; i < rombies.length; i++) {
        const r = rombies[i];
        if (!r.active || r.isDying || r.targetRiotIndex >= 0) continue;
        const dPlayer = Math.hypot(r.x - playerX, r.z - playerZ);
        const dNpc = Math.hypot(r.x - npc.x, r.z - npc.z);
        const score = dPlayer + dNpc;
        if (score < bestScore) {
          bestScore = score;
          bestZ = i;
          bestN = n;
        }
      }
    }

    if (bestZ < 0 || bestN < 0) break;
    rombies[bestZ].targetRiotIndex = bestN;
    if (bestN === 0) count0++;
    else count1++;
  }

  // Update each active NPC's nearest threat index so shields orient toward their front threat
  for (let n = 0; n < npcs.length && n < 2; n++) {
    const npc = npcs[n];
    if (npc.lifecycle !== 'active') continue;
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying || r.targetRiotIndex !== n) continue;
      const dx = r.x - npc.x;
      const dz = r.z - npc.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    // If <= 2 active zombies exist and this partner didn't claim a unique zombie, orient toward the lone threat
    if (bestIdx < 0 && livingZombies <= 2 && onlyZombieIdx >= 0) {
      bestIdx = onlyZombieIdx;
    }
    npc.nearestAggroZombieIndex = bestIdx;
  }
}

export interface RiotBashTriggerResult {
  bashed: boolean;
  zombieIndex: number;
  damage: number;
  knockbackX: number;
  knockbackZ: number;
  stunS: number;
  impactX: number;
  impactY: number;
  impactZ: number;
}

const _bashResult: RiotBashTriggerResult = {
  bashed: false,
  zombieIndex: -1,
  damage: 0,
  knockbackX: 0,
  knockbackZ: 0,
  stunS: RIOT_DUO_CONFIG.bashStunS,
  impactX: 0,
  impactY: 1.15,
  impactZ: 0,
};

export function tryTriggerRiotShieldBash(
  npc: RiotDuoNpcState,
  rombies: readonly RiotTauntRombieCandidate[],
  wave: number,
  out: RiotBashTriggerResult = _bashResult
): RiotBashTriggerResult {
  out.bashed = false;
  out.zombieIndex = -1;
  if (npc.lifecycle !== 'active' || npc.bashCooldown > 0) {
    return out;
  }

  const sfX = Math.sin(npc.yaw);
  const sfZ = Math.cos(npc.yaw);
  const maxRangeSq = RIOT_DUO_CONFIG.bashRangeM * RIOT_DUO_CONFIG.bashRangeM;

  let bestZ = -1;
  let bestDistSq = maxRangeSq + 1e-4;
  let bestDirX = sfX;
  let bestDirZ = sfZ;

  for (let i = 0; i < rombies.length; i++) {
    const r = rombies[i];
    if (!r.active || r.isDying || r.isVaultingWindow) continue;
    const dx = r.x - npc.x;
    const dz = r.z - npc.z;
    const dSq = dx * dx + dz * dz;
    if (dSq > maxRangeSq) continue;
    const dist = Math.sqrt(dSq);
    const ux = dist > 1e-4 ? dx / dist : sfX;
    const uz = dist > 1e-4 ? dz / dist : sfZ;
    const forwardDot = ux * sfX + uz * sfZ;
    // Must be directly in front of the shield (or point-blank contact)
    if (dist >= 0.65 && forwardDot < 0.35) continue;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestZ = i;
      bestDirX = ux;
      bestDirZ = uz;
    }
  }

  if (bestZ < 0) return out;

  npc.bashCooldown = RIOT_DUO_CONFIG.bashCooldownS;
  npc.bashLungeTimer = RIOT_DUO_CONFIG.bashLungeDurationS;

  out.bashed = true;
  out.zombieIndex = bestZ;
  out.damage = computeRiotBashDamage(wave);
  out.knockbackX = bestDirX * RIOT_DUO_CONFIG.bashKnockback;
  out.knockbackZ = bestDirZ * RIOT_DUO_CONFIG.bashKnockback;
  out.stunS = RIOT_DUO_CONFIG.bashStunS;
  out.impactX = npc.x + sfX * 0.62;
  out.impactY = 1.15;
  out.impactZ = npc.z + sfZ * 0.62;
  return out;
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

    // Armored torso + tactical helmet + visor strip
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

  public isAnyNpcCrossingDoorway(doorX: number, doorZ: number, rangeM = 2.6): boolean {
    const rSq = rangeM * rangeM;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.lifecycle === 'inactive') continue;
      if (npc.doorClearanceMode) return true;
      const dx = npc.x - doorX;
      const dz = npc.z - doorZ;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
  }

  public spawnDuo(
    originX: number,
    originZ: number,
    playerYaw: number
  ): void {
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
      npc.isInsideArmory = isInsideArmory(npc.x, npc.z);

      const rig = this.rigs[i];
      rig.root.position.set(npc.x, 0, npc.z);
      rig.root.rotation.y = npc.yaw;
      rig.shieldGroup.position.z = 0.42;
      rig.bodyPivot.rotation.x = 0;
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
      // Proximity pass-through: disable player-to-NPC solid collision inside fade radius (< 2.6m)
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
    onDetonate?: (npcIndex: number, x: number, z: number) => void,
    onBash?: (result: RiotBashTriggerResult, npcIndex: number) => void,
    wave = 1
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

      if (npc.bashCooldown > 0) {
        npc.bashCooldown = Math.max(0, npc.bashCooldown - dt);
      }
      if (npc.bashLungeTimer > 0) {
        npc.bashLungeTimer = Math.max(0, npc.bashLungeTimer - dt);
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

      // Compute front-line shield-wall intercept goal (or Armory doorway follow route)
      computeRiotInterceptGoal(
        playerX,
        playerZ,
        playerYaw,
        npc,
        pierUnlocked,
        armory,
        rombies,
        _interceptGoal
      );

      const toGoalX = _interceptGoal.x - npc.x;
      const toGoalZ = _interceptGoal.z - npc.z;
      const distGoal = Math.hypot(toGoalX, toGoalZ);

      let targetVx = 0;
      let targetVz = 0;
      if (distGoal > 0.22 && npc.lifecycle === 'active') {
        const speedScale = Math.min(1.25, Math.max(0.45, distGoal / 1.3));
        targetVx = (toGoalX / distGoal) * RIOT_DUO_CONFIG.moveSpeed * speedScale;
        targetVz = (toGoalZ / distGoal) * RIOT_DUO_CONFIG.moveSpeed * speedScale;
      }

      const velAlpha = 1 - Math.exp(-10 * dt);
      npc.vx += (targetVx - npc.vx) * velAlpha;
      npc.vz += (targetVz - npc.vz) * velAlpha;

      npc.x += npc.vx * dt;
      npc.z += npc.vz * dt;

      const moveRadius = npc.doorClearanceMode
        ? RIOT_DUO_CONFIG.doorClearanceRadius
        : RIOT_DUO_CONFIG.radius;
      resolveArenaMovement(npc.x, npc.z, moveRadius, pierUnlocked, undefined, _npcPush);
      barricades.resolveCircleCollision(_npcPush.x, _npcPush.z, moveRadius, _npcPush);
      armory.resolveCircleCollision(_npcPush.x, _npcPush.z, moveRadius, false, _npcPush);
      npc.x = _npcPush.x;
      npc.z = _npcPush.z;
      npc.isInsideArmory = isInsideArmory(npc.x, npc.z);

      // Keep partners gently separated outside narrow doorway crossings
      if (
        i === 1 &&
        this.npcs[0].lifecycle !== 'inactive' &&
        !npc.doorClearanceMode &&
        !this.npcs[0].doorClearanceMode
      ) {
        const other = this.npcs[0];
        const dx = npc.x - other.x;
        const dz = npc.z - other.z;
        const dSq = dx * dx + dz * dz;
        const minPartnerDist = 1.05;
        if (dSq > 1e-6 && dSq < minPartnerDist * minPartnerDist) {
          const d = Math.sqrt(dSq);
          const halfPush = (minPartnerDist - d) * 0.5;
          npc.x += (dx / d) * halfPush;
          npc.z += (dz / d) * halfPush;
          other.x -= (dx / d) * halfPush;
          other.z -= (dz / d) * halfPush;
        }
      }

      // View-cone & proximity transparency (dist < 2.6m OR dot > 0.88 within 12m)
      stepRiotViewTransparency(npc, playerX, playerZ, fwdX, fwdZ, dt);
      const fadedMat = npc.isFaded || npc.opacity < 0.99;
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

      // Rotate front riot shield cleanly toward assigned/nearest threat (or outward forward)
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
      npc.yaw += diff * (1 - Math.exp(-10 * dt));

      // Trigger balanced Shield Bash if active zombie is directly in front (<= 1.9m)
      if (rombies && onBash && npc.lifecycle === 'active' && npc.bashCooldown <= 0) {
        const bashRes = tryTriggerRiotShieldBash(npc, rombies, wave, _bashResult);
        if (bashRes.bashed) {
          onBash(bashRes, i);
        }
      }

      // Forward shield lunge animation during bash
      if (npc.bashLungeTimer > 0) {
        const p = 1 - npc.bashLungeTimer / RIOT_DUO_CONFIG.bashLungeDurationS;
        const thrust = Math.sin(p * Math.PI);
        rig.shieldGroup.position.z = 0.42 + thrust * 0.44;
        rig.bodyPivot.rotation.x = thrust * 0.28;
      } else {
        rig.shieldGroup.position.z = 0.42;
        rig.bodyPivot.rotation.x = 0;
      }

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
      rig.shieldGroup.position.z = 0.42;
      rig.bodyPivot.rotation.x = 0;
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
