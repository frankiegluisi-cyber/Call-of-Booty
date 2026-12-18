import { ARENA_OBSTACLES, CONFIG, ROMBIE_SPAWN_POINTS } from './config';
import {
  ArmoryDoorSystem,
  ArmoryDoorState,
  ArmoryWindowState,
  computeArmorySteerTarget,
  isInsideArmory,
} from './armory';
import { BarricadeInstance, BarricadeSystem } from './barricades';
import { ObjectPools, RombieEntity } from './pools';
import { assignRiotDuoTaunts, RIOT_DUO_CONFIG, RiotDuoNpcState } from './riotDuo';
import { CirclePushResult, resolveArenaMovement } from './state';

const _pushOut: CirclePushResult = { x: 0, z: 0 };
const _steerGoal: CirclePushResult = { x: 0, z: 0 };
const _unstuckPos: CirclePushResult = { x: 0, z: 0 };

const UNSTUCK_RING_RADII = [6.5, 8.5, 10.5, 12.5, 13.8];
const UNSTUCK_ANGLE_STEPS = 16;

export const ROMBIE_AI_CONFIG = {
  aiTickInterval: 1 / 15, // 15 Hz throttled AI updates
  maxAiSubsteps: 2,
  radius: 0.52,
  separationRadius: 1.35,
  separationWeight: 2.2,
  // Slower, classic shambling Wave 1 & Wave 2 speeds
  wave1WalkSpeed: 1.48,   // ~1.4-1.6 m/s slow shamble on Wave 1
  walkSpeedPerWave: 0.24, // ~1.72 m/s on Wave 2, ~1.96 m/s on Wave 3
  maxWalkSpeed: 3.9,
  // Hold sprinters until Wave 4+
  sprinterStartWave: 4,
  sprinterBaseChance: 0.16,
  sprinterChancePerWave: 0.08,
  maxSprinterChance: 0.65,
  sprinterBaseSpeed: 3.25,
  sprinterSpeedPerWave: 0.22,
  maxSprinterSpeed: 5.3,
  // Attack lunge telegraph & cooldown (shared for player & barricades)
  attackTriggerRange: 1.85,
  attackHitRange: 2.1,
  windupDuration: 0.36,
  lungeDuration: 0.22,
  lungeSpeedBoost: 2.0,
  recoverDuration: 0.85,
  barricadeHitDamage: 1, // 25 direct zombie hits to break a barricade
  doorHitDamage: 1,      // 30 consecutive zombie hits to break an armory door
  unstuckCheckInterval: 0.3,
  unstuckMinDispSq: 0.25 * 0.25,
  unstuckTimeout: 5.0,
  unstuckPlayerClearanceSq: 3.5 * 3.5,
} as const;

export function isValidUnstuckSpot(
  cx: number,
  cz: number,
  playerX: number,
  playerZ: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  barricades: readonly Pick<BarricadeInstance, 'active' | 'x' | 'z'>[],
  rombies: readonly Pick<RombieEntity, 'active' | 'isDying' | 'x' | 'z'>[],
  selfIndex: number
): boolean {
  const margin = 0.72;
  const cb = CONFIG.COURTYARD_BOUNDS;
  const pb = CONFIG.PIER_BOUNDS;
  const inCourtyard =
    cx >= cb.minX + margin &&
    cx <= cb.maxX - margin &&
    cz >= cb.minZ + margin &&
    cz <= cb.maxZ - margin;
  const inPier =
    pierUnlocked &&
    cx >= pb.minX + margin &&
    cx <= pb.maxX - margin &&
    cz >= pb.minZ + margin &&
    cz <= pb.maxZ - margin;
  if (!inCourtyard && !inPier) return false;

  const pdx = cx - playerX;
  const pdz = cz - playerZ;
  if (pdx * pdx + pdz * pdz < ROMBIE_AI_CONFIG.unstuckPlayerClearanceSq) return false;

  // Keep relocated zombies outside the fortified Armory envelope so they never warp inside locked rooms
  const ab = CONFIG.ARMORY_BOUNDS;
  if (
    cx >= ab.minX - 0.75 &&
    cx <= ab.maxX + 0.75 &&
    cz >= ab.minZ - 0.75 &&
    cz <= ab.maxZ + 0.75
  ) {
    return false;
  }

  const obsMargin = 0.75;
  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const obs = ARENA_OBSTACLES[i];
    if (obs.blocksUntilPierUnlocked && pierUnlocked) continue;
    if (obs.requiresPierUnlocked && !pierUnlocked) continue;
    if (
      cx >= obs.minX - obsMargin &&
      cx <= obs.maxX + obsMargin &&
      cz >= obs.minZ - obsMargin &&
      cz <= obs.maxZ + obsMargin
    ) {
      return false;
    }
  }

  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (
      cx >= d.minX - obsMargin &&
      cx <= d.maxX + obsMargin &&
      cz >= d.minZ - obsMargin &&
      cz <= d.maxZ + obsMargin
    ) {
      return false;
    }
  }

  for (let i = 0; i < barricades.length; i++) {
    const bar = barricades[i];
    if (!bar.active) continue;
    const bx = cx - bar.x;
    const bz = cz - bar.z;
    if (bx * bx + bz * bz < 1.15 * 1.15) return false;
  }

  for (let i = 0; i < rombies.length; i++) {
    if (i === selfIndex) continue;
    const other = rombies[i];
    if (!other.active || other.isDying) continue;
    const rx = cx - other.x;
    const rz = cz - other.z;
    if (rx * rx + rz * rz < 0.9 * 0.9) return false;
  }

  return true;
}

export function findValidUnstuckPosition(
  rx: number,
  rz: number,
  playerX: number,
  playerZ: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  barricades: readonly Pick<BarricadeInstance, 'active' | 'x' | 'z'>[],
  rombies: readonly Pick<RombieEntity, 'active' | 'isDying' | 'x' | 'z'>[],
  selfIndex: number,
  out: CirclePushResult = { x: rx, z: rz }
): boolean {
  // 1. Search ascending rings within 6m..14m of current position
  for (let rIdx = 0; rIdx < UNSTUCK_RING_RADII.length; rIdx++) {
    const rad = UNSTUCK_RING_RADII[rIdx];
    const startAngleIdx = (selfIndex * 3 + rIdx) % UNSTUCK_ANGLE_STEPS;
    for (let a = 0; a < UNSTUCK_ANGLE_STEPS; a++) {
      const idx = (startAngleIdx + a) % UNSTUCK_ANGLE_STEPS;
      const theta = (idx / UNSTUCK_ANGLE_STEPS) * Math.PI * 2;
      const cx = rx + Math.cos(theta) * rad;
      const cz = rz + Math.sin(theta) * rad;
      if (isValidUnstuckSpot(cx, cz, playerX, playerZ, pierUnlocked, doors, barricades, rombies, selfIndex)) {
        out.x = cx;
        out.z = cz;
        return true;
      }
    }
  }

  // 2. Fallback to nearest valid exterior spawn node
  let bestIdx = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < ROMBIE_SPAWN_POINTS.length; i++) {
    const sp = ROMBIE_SPAWN_POINTS[i];
    if (sp.requiresPier && !pierUnlocked) continue;
    if (!isValidUnstuckSpot(sp.x, sp.z, playerX, playerZ, pierUnlocked, doors, barricades, rombies, selfIndex)) {
      continue;
    }
    const dx = sp.x - rx;
    const dz = sp.z - rz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  if (bestIdx >= 0) {
    out.x = ROMBIE_SPAWN_POINTS[bestIdx].x;
    out.z = ROMBIE_SPAWN_POINTS[bestIdx].z;
    return true;
  }

  // Ultimate fallback: farthest spawn point clearing player 3.5m radius
  let farIdx = 0;
  let farDistSq = -1;
  for (let i = 0; i < ROMBIE_SPAWN_POINTS.length; i++) {
    const sp = ROMBIE_SPAWN_POINTS[i];
    if (sp.requiresPier && !pierUnlocked) continue;
    const dx = sp.x - playerX;
    const dz = sp.z - playerZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > farDistSq) {
      farDistSq = dSq;
      farIdx = i;
    }
  }
  out.x = ROMBIE_SPAWN_POINTS[farIdx].x;
  out.z = ROMBIE_SPAWN_POINTS[farIdx].z;
  return true;
}

export function stepRombieUnstuckState(
  r: Pick<
    RombieEntity,
    | 'index'
    | 'x'
    | 'z'
    | 'vx'
    | 'vz'
    | 'targetVx'
    | 'targetVz'
    | 'attackState'
    | 'attackStateTimer'
    | 'targetBarricadeIndex'
    | 'targetDoorIndex'
    | 'stuckTimer'
    | 'lastCheckX'
    | 'lastCheckZ'
    | 'unstuckCheckAccum'
  >,
  aiDt: number,
  playerX: number,
  playerZ: number,
  pierUnlocked: boolean,
  doors: readonly ArmoryDoorState[],
  barricades: readonly Pick<BarricadeInstance, 'active' | 'x' | 'z'>[],
  rombies: readonly Pick<RombieEntity, 'active' | 'isDying' | 'x' | 'z'>[]
): boolean {
  r.unstuckCheckAccum += aiDt;
  if (r.unstuckCheckAccum < ROMBIE_AI_CONFIG.unstuckCheckInterval) {
    return false;
  }

  const interval = r.unstuckCheckAccum;
  r.unstuckCheckAccum = 0;
  const dx = r.x - r.lastCheckX;
  const dz = r.z - r.lastCheckZ;
  if (dx * dx + dz * dz < ROMBIE_AI_CONFIG.unstuckMinDispSq) {
    r.stuckTimer += interval;
  } else {
    r.stuckTimer = 0;
    r.lastCheckX = r.x;
    r.lastCheckZ = r.z;
    return false;
  }

  if (r.stuckTimer <= ROMBIE_AI_CONFIG.unstuckTimeout) {
    return false;
  }

  findValidUnstuckPosition(
    r.x,
    r.z,
    playerX,
    playerZ,
    pierUnlocked,
    doors,
    barricades,
    rombies,
    r.index,
    _unstuckPos
  );
  r.x = _unstuckPos.x;
  r.z = _unstuckPos.z;
  r.vx = 0;
  r.vz = 0;
  r.targetVx = 0;
  r.targetVz = 0;
  r.stuckTimer = 0;
  r.unstuckCheckAccum = 0;
  r.lastCheckX = r.x;
  r.lastCheckZ = r.z;
  r.attackState = 'chase';
  r.attackStateTimer = 0;
  r.targetBarricadeIndex = -1;
  r.targetDoorIndex = -1;
  return true;
}

export interface AiStepCallbacks {
  onPlayerHit: (damage: number, attackerX: number, attackerZ: number) => void;
  onRombieWindup: () => void;
  onRombieDespawn: () => void;
  onBarricadeHit?: (broken: boolean, x: number, z: number) => void;
  onDoorHit?: (broken: boolean, x: number, z: number) => void;
  onWindowBoardRipped?: (windowIndex: number, x: number, y: number, z: number) => void;
  onRiotShieldHit?: (npcIndex: number, attackerX: number, attackerZ: number) => void;
  onAiTick?: (aiDt: number) => void;
}

export function beginRombieWindowVault(r: RombieEntity, win: ArmoryWindowState): void {
  r.isVaultingWindow = true;
  r.vaultTimer = 0;
  r.vaultDuration = CONFIG.WINDOW_VAULT_DURATION_S;
  r.vaultStartX = r.x;
  r.vaultStartZ = r.z;
  if (win.axis === 'z') {
    const zOff = Math.max(-0.35, Math.min(0.35, r.z - win.z));
    r.vaultEndX = win.interiorX;
    r.vaultEndZ = win.interiorZ + zOff;
  } else {
    const xOff = Math.max(-0.35, Math.min(0.35, r.x - win.x));
    r.vaultEndX = win.interiorX + xOff;
    r.vaultEndZ = win.interiorZ;
  }
  r.targetVx = 0;
  r.targetVz = 0;
  r.vx = 0;
  r.vz = 0;
  r.attackState = 'chase';
  r.isWindingUp = false;
  r.attackStateTimer = 0;
  r.targetBarricadeIndex = -1;
  r.targetDoorIndex = -1;
  r.targetWindowIndex = -1;
  r.windowRipTimer = 0;
  r.stuckTimer = 0;
  r.unstuckCheckAccum = 0;
  r.lastCheckX = r.x;
  r.lastCheckZ = r.z;
  r.yaw = Math.atan2(r.vaultEndX - r.vaultStartX, r.vaultEndZ - r.vaultStartZ);
  r.rig.flashMaterial.emissive.setHex(0x000000);
}

export class RombieAI {
  private accumulator = 0;

  public reset(): void {
    this.accumulator = 0;
  }

  public update(
    dt: number,
    pools: ObjectPools,
    playerX: number,
    playerZ: number,
    pierUnlocked: boolean,
    elapsedTime: number,
    barricades: BarricadeSystem,
    armory: ArmoryDoorSystem,
    callbacks: AiStepCallbacks,
    riotNpcs?: readonly RiotDuoNpcState[]
  ): void {
    // 1. Throttled 15 Hz decision, steering, separation, barricade & door attack, and token logic
    this.accumulator += dt;
    let substeps = 0;
    while (this.accumulator >= CONFIG.AI_TICK_STEP && substeps < ROMBIE_AI_CONFIG.maxAiSubsteps) {
      this.accumulator -= CONFIG.AI_TICK_STEP;
      substeps++;
      this.stepAiTick(
        CONFIG.AI_TICK_STEP,
        pools,
        playerX,
        playerZ,
        pierUnlocked,
        elapsedTime,
        barricades,
        armory,
        callbacks,
        riotNpcs
      );
    }
    if (this.accumulator > CONFIG.AI_TICK_STEP * 2) {
      this.accumulator = 0;
    }

    // 2. Smooth 60 FPS movement interpolation, gait animation, hit flash & KO topple
    const rombies = pools.rombies;
    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active) continue;

      if (r.isDying) {
        r.dyingTimer += dt;
        const progress = Math.min(1, r.dyingTimer / 0.35);
        r.rig.bodyPivot.rotation.x = -progress * (Math.PI * 0.48);
        if (r.rig.root.position.y > 0) {
          r.rig.root.position.y = Math.max(0, r.rig.root.position.y - dt * 3.0);
        } else {
          r.rig.root.position.y = -progress * 0.25;
        }
        if (r.dyingTimer >= 0.35) {
          r.rig.root.position.y = 0;
          pools.releaseRombie(r);
          callbacks.onRombieDespawn();
        }
        continue;
      }

      if (r.isVaultingWindow) {
        r.vaultTimer += dt;
        const t = Math.min(1, r.vaultTimer / Math.max(0.05, r.vaultDuration));
        const smoothT = t * t * (3 - 2 * t);
        r.x = r.vaultStartX + (r.vaultEndX - r.vaultStartX) * smoothT;
        r.z = r.vaultStartZ + (r.vaultEndZ - r.vaultStartZ) * smoothT;
        const hopY = Math.sin(t * Math.PI) * 0.98;
        r.vx = 0;
        r.vz = 0;
        r.targetVx = 0;
        r.targetVz = 0;

        const hb = pools.hitboxTargets[r.index];
        hb.x = r.x;
        hb.y = hopY;
        hb.z = r.z;

        r.rig.root.position.set(r.x, hopY, r.z);
        const vaultYaw = Math.atan2(r.vaultEndX - r.vaultStartX, r.vaultEndZ - r.vaultStartZ);
        let diff = vaultYaw - r.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        r.yaw += diff * (1 - Math.exp(-12 * dt));
        r.rig.root.rotation.y = r.yaw;

        r.gaitPhase += dt * 7.5;
        const climbSway = Math.sin(r.gaitPhase);
        r.rig.bodyPivot.rotation.x = 0.26;
        r.rig.bodyPivot.rotation.z = climbSway * 0.09;
        r.rig.armL.rotation.x = -Math.PI * 0.65 + climbSway * 0.3;
        r.rig.armR.rotation.x = -Math.PI * 0.65 - climbSway * 0.3;

        if (r.hitFlashTimer > 0) {
          r.hitFlashTimer -= dt;
          if (r.hitFlashTimer <= 0) {
            r.rig.flashMaterial.color.setHex(r.rig.baseCoatColor);
            r.rig.flashMaterial.emissive.setHex(0x000000);
          }
        }

        if (t >= 1) {
          r.isVaultingWindow = false;
          r.vaultTimer = 0;
          r.rig.root.position.y = 0;
          hb.y = 0;
          r.lastCheckX = r.x;
          r.lastCheckZ = r.z;
          r.stuckTimer = 0;
        }
        continue;
      }

      // Smooth velocity damping
      const lerpAlpha = 1 - Math.exp(-10 * dt);
      r.vx += (r.targetVx - r.vx) * lerpAlpha;
      r.vz += (r.targetVz - r.vz) * lerpAlpha;

      r.x += r.vx * dt;
      r.z += r.vz * dt;

      resolveArenaMovement(r.x, r.z, 0.42, pierUnlocked, undefined, _pushOut);
      barricades.resolveCircleCollision(_pushOut.x, _pushOut.z, 0.46, _pushOut);
      armory.resolveCircleCollision(_pushOut.x, _pushOut.z, 0.46, true, _pushOut, false);
      if (riotNpcs) {
        const minShieldSep = 0.46 + RIOT_DUO_CONFIG.radius;
        const minShieldSepSq = minShieldSep * minShieldSep;
        for (let n = 0; n < riotNpcs.length; n++) {
          const npc = riotNpcs[n];
          if (npc.lifecycle !== 'active') continue;
          const ndx = _pushOut.x - npc.x;
          const ndz = _pushOut.z - npc.z;
          const ndSq = ndx * ndx + ndz * ndz;
          if (ndSq > 1e-6 && ndSq < minShieldSepSq) {
            const nd = Math.sqrt(ndSq);
            const push = minShieldSep - nd;
            _pushOut.x += (ndx / nd) * push;
            _pushOut.z += (ndz / nd) * push;
          }
        }
      }
      r.x = _pushOut.x;
      r.z = _pushOut.z;

      const hb = pools.hitboxTargets[r.index];
      hb.x = r.x;
      hb.y = 0;
      hb.z = r.z;

      r.rig.root.position.set(r.x, 0, r.z);

      // Smooth yaw toward active barricade/door/riot-shield target or player
      let lookX = playerX;
      let lookZ = playerZ;
      if (r.targetBarricadeIndex >= 0) {
        const bar = barricades.pool[r.targetBarricadeIndex];
        if (bar && bar.active) {
          lookX = bar.x;
          lookZ = bar.z;
        }
      } else if (r.targetDoorIndex >= 0) {
        const door = armory.doors[r.targetDoorIndex];
        if (door) {
          lookX = door.x;
          lookZ = door.z;
        }
      } else if (r.targetWindowIndex >= 0) {
        const win = armory.windows[r.targetWindowIndex];
        if (win) {
          lookX = win.x;
          lookZ = win.z;
        }
      } else if (r.targetRiotIndex >= 0 && riotNpcs) {
        const npc = riotNpcs[r.targetRiotIndex];
        if (npc && npc.lifecycle === 'active') {
          lookX = npc.x;
          lookZ = npc.z;
        }
      }
      const targetYaw = Math.atan2(lookX - r.x, lookZ - r.z);
      let diff = targetYaw - r.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      r.yaw += diff * (1 - Math.exp(-9 * dt));
      r.rig.root.rotation.y = r.yaw;

      // Gait-synced lurch animation
      const moveSpeed = Math.hypot(r.vx, r.vz);
      r.gaitPhase += moveSpeed * dt * 2.1;
      const sway = Math.sin(r.gaitPhase);
      r.rig.bodyPivot.rotation.z = sway * 0.08;
      r.rig.armL.rotation.x = -Math.PI / 2.4 + sway * 0.22;
      r.rig.armR.rotation.x = -Math.PI / 2.4 - sway * 0.22;

      // Windup / Lunge telegraph pose + upper-body hit stagger twitch
      let basePitch = 0.08;
      if (r.attackState === 'windup') {
        r.rig.armL.rotation.x = -Math.PI / 1.45;
        r.rig.armR.rotation.x = -Math.PI / 1.45;
        basePitch = -0.18;
      } else if (r.attackState === 'lunge') {
        r.rig.armL.rotation.x = -Math.PI / 3.2;
        r.rig.armR.rotation.x = -Math.PI / 3.2;
        basePitch = 0.24;
      }

      if (r.staggerTimer > 0) {
        r.staggerTimer = Math.max(0, r.staggerTimer - dt);
        const k = r.staggerTimer / 0.18;
        r.rig.bodyPivot.rotation.x = basePitch + r.staggerPitch * k;
        r.rig.bodyPivot.rotation.z = sway * 0.08 + r.staggerRoll * k;
      } else {
        r.rig.bodyPivot.rotation.x = basePitch;
      }

      // Hit flash decay
      if (r.hitFlashTimer > 0) {
        r.hitFlashTimer -= dt;
        if (r.hitFlashTimer <= 0) {
          r.rig.flashMaterial.color.setHex(r.rig.baseCoatColor);
          r.rig.flashMaterial.emissive.setHex(r.attackState === 'windup' ? 0x552200 : 0x000000);
        }
      }
    }

    pools.syncAllShadows();
  }

  private stepAiTick(
    aiDt: number,
    pools: ObjectPools,
    playerX: number,
    playerZ: number,
    pierUnlocked: boolean,
    elapsedTime: number,
    barricades: BarricadeSystem,
    armory: ArmoryDoorSystem,
    callbacks: AiStepCallbacks,
    riotNpcs?: readonly RiotDuoNpcState[]
  ): void {
    callbacks.onAiTick?.(aiDt);

    const rombies = pools.rombies;
    if (riotNpcs) {
      assignRiotDuoTaunts(playerX, playerZ, riotNpcs, rombies);
    } else {
      for (let i = 0; i < rombies.length; i++) {
        rombies[i].targetRiotIndex = -1;
      }
    }

    // Count currently active player-targeting attack tokens
    let activePlayerAttackers = 0;
    for (let i = 0; i < rombies.length; i++) {
      const rm = rombies[i];
      if (
        rm.active &&
        !rm.isDying &&
        rm.targetBarricadeIndex < 0 &&
        rm.targetDoorIndex < 0 &&
        rm.targetWindowIndex < 0 &&
        !rm.isVaultingWindow &&
        rm.targetRiotIndex < 0 &&
        (rm.attackState === 'windup' || rm.attackState === 'lunge')
      ) {
        activePlayerAttackers++;
      }
    }

    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;

      if (r.isVaultingWindow) {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        continue;
      }

      if (r.attackCooldown > 0) r.attackCooldown = Math.max(0, r.attackCooldown - aiDt);

      const activeRiotTarget =
        r.targetRiotIndex >= 0 && riotNpcs && riotNpcs[r.targetRiotIndex]?.lifecycle === 'active'
          ? riotNpcs[r.targetRiotIndex]
          : null;
      if (r.targetRiotIndex >= 0 && !activeRiotTarget) {
        r.targetRiotIndex = -1;
      }

      const targetX = activeRiotTarget ? activeRiotTarget.x : playerX;
      const targetZ = activeRiotTarget ? activeRiotTarget.z : playerZ;
      const targetInArmory = isInsideArmory(targetX, targetZ);

      const toTargetX = targetX - r.x;
      const toTargetZ = targetZ - r.z;
      const distTarget = Math.hypot(toTargetX, toTargetZ);

      const blockingBarricadeIdx = barricades.findBlockingBarricade(
        r.x,
        r.z,
        ROMBIE_AI_CONFIG.radius
      );

      const rombieInArmory = isInsideArmory(r.x, r.z);
      const blockingDoorIdx =
        targetInArmory !== rombieInArmory
          ? armory.findBlockingDoor(r.x, r.z, ROMBIE_AI_CONFIG.radius)
          : -1;
      const approachingWinIdx =
        !rombieInArmory && targetInArmory
          ? armory.findApproachingWindow(r.x, r.z, ROMBIE_AI_CONFIG.radius)
          : -1;

      // --- State Machine: windup -> lunge -> recover -> chase ---
      if (r.attackState === 'windup') {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        r.attackStateTimer -= aiDt;
        r.targetVx = 0;
        r.targetVz = 0;
        if (r.attackStateTimer <= 0) {
          r.attackState = 'lunge';
          r.isWindingUp = false;
          r.attackStateTimer = ROMBIE_AI_CONFIG.lungeDuration;
          r.attackHitApplied = false;
          r.rig.flashMaterial.emissive.setHex(0x000000);
        }
        continue;
      }

      if (r.attackState === 'lunge') {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        r.attackStateTimer -= aiDt;

        // Slight forward lunge boost when swinging at player; hold steady when smashing barricade/door/window/riot shield
        if (
          r.targetBarricadeIndex >= 0 ||
          r.targetDoorIndex >= 0 ||
          r.targetWindowIndex >= 0 ||
          activeRiotTarget
        ) {
          r.targetVx = 0;
          r.targetVz = 0;
        } else {
          const lungeSpeed = r.speed + ROMBIE_AI_CONFIG.lungeSpeedBoost;
          r.targetVx = Math.sin(r.yaw) * lungeSpeed;
          r.targetVz = Math.cos(r.yaw) * lungeSpeed;
        }

        if (
          !r.attackHitApplied &&
          r.attackStateTimer <= ROMBIE_AI_CONFIG.lungeDuration * 0.55
        ) {
          r.attackHitApplied = true;
          if (r.targetBarricadeIndex >= 0) {
            const bar = barricades.pool[r.targetBarricadeIndex];
            const bx = bar ? bar.x : r.x;
            const bz = bar ? bar.z : r.z;
            const broken = barricades.damageBarricade(
              r.targetBarricadeIndex,
              ROMBIE_AI_CONFIG.barricadeHitDamage
            );
            callbacks.onBarricadeHit?.(broken, bx, bz);
            r.targetBarricadeIndex = -1;
          } else if (r.targetDoorIndex >= 0) {
            const door = armory.doors[r.targetDoorIndex];
            const dx = door ? door.x : r.x;
            const dz = door ? door.z : r.z;
            const broken = armory.damageDoor(
              r.targetDoorIndex,
              ROMBIE_AI_CONFIG.doorHitDamage
            );
            callbacks.onDoorHit?.(broken, dx, dz);
            r.targetDoorIndex = -1;
          } else if (r.targetWindowIndex >= 0) {
            const win = armory.windows[r.targetWindowIndex];
            if (win && win.boardsRemaining > 0) {
              const ripped = armory.damageWindowBoard(r.targetWindowIndex, 1);
              if (ripped) {
                callbacks.onWindowBoardRipped?.(r.targetWindowIndex, win.x, 1.5, win.z);
              }
            }
          } else if (activeRiotTarget) {
            if (distTarget <= ROMBIE_AI_CONFIG.attackHitRange + 0.35) {
              callbacks.onRiotShieldHit?.(activeRiotTarget.index, r.x, r.z);
            }
          } else if (distTarget <= ROMBIE_AI_CONFIG.attackHitRange) {
            callbacks.onPlayerHit(r.attackDamage, r.x, r.z);
          }
        }

        if (r.attackStateTimer <= 0) {
          r.attackState = 'recover';
          if (r.targetWindowIndex >= 0) {
            r.attackStateTimer = Math.max(
              0.15,
              CONFIG.WINDOW_BOARD_RIP_S -
                (ROMBIE_AI_CONFIG.windupDuration + ROMBIE_AI_CONFIG.lungeDuration)
            );
          } else {
            r.attackStateTimer =
              r.archetype === 'quartermaster'
                ? ROMBIE_AI_CONFIG.recoverDuration + 0.35
                : ROMBIE_AI_CONFIG.recoverDuration;
          }
          r.attackCooldown = r.attackStateTimer;
          r.targetVx = 0;
          r.targetVz = 0;
        }
        continue;
      }

      if (r.attackState === 'recover') {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        r.attackStateTimer -= aiDt;
        r.targetVx = 0;
        r.targetVz = 0;
        if (r.attackStateTimer <= 0) {
          const prevWinIdx = r.targetWindowIndex;
          r.attackState = 'chase';
          r.targetBarricadeIndex = -1;
          r.targetDoorIndex = -1;
          r.targetWindowIndex = -1;
          if (prevWinIdx >= 0 && !rombieInArmory && targetInArmory) {
            const win = armory.windows[prevWinIdx];
            if (win && win.boardsRemaining === 0) {
              beginRombieWindowVault(r, win);
            }
          }
        }
        continue;
      }

      // --- State: chase ---
      // 1. Check if blocked by a breakable sandbag barricade
      if (blockingBarricadeIdx >= 0) {
        const bar = barricades.pool[blockingBarricadeIdx];
        r.yaw = Math.atan2(bar.x - r.x, bar.z - r.z);
        r.targetBarricadeIndex = blockingBarricadeIdx;
        r.targetDoorIndex = -1;
        r.attackState = 'windup';
        r.isWindingUp = true;
        r.attackStateTimer =
          r.archetype === 'quartermaster'
            ? ROMBIE_AI_CONFIG.windupDuration + 0.1
            : ROMBIE_AI_CONFIG.windupDuration;
        r.rig.flashMaterial.emissive.setHex(0x7a2b00);
        r.targetVx = 0;
        r.targetVz = 0;
        r.vx = 0;
        r.vz = 0;

        // Keep agent slightly outside barricade face
        const awayX = r.x - bar.x;
        const awayZ = r.z - bar.z;
        const awayLenSq = awayX * awayX + awayZ * awayZ;
        if (awayLenSq > 1e-6) {
          const inv = 1 / Math.sqrt(awayLenSq);
          r.x += awayX * inv * 0.04;
          r.z += awayZ * inv * 0.04;
        }

        callbacks.onRombieWindup();
        continue;
      }

      // 2. Check if blocked by an intact Armory door (30 consecutive hits to break down)
      if (blockingDoorIdx >= 0) {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        const door = armory.doors[blockingDoorIdx];
        r.yaw = Math.atan2(door.x - r.x, door.z - r.z);
        r.targetBarricadeIndex = -1;
        r.targetDoorIndex = blockingDoorIdx;
        r.attackState = 'windup';
        r.isWindingUp = true;
        r.attackStateTimer =
          r.archetype === 'quartermaster'
            ? ROMBIE_AI_CONFIG.windupDuration + 0.1
            : ROMBIE_AI_CONFIG.windupDuration;
        r.rig.flashMaterial.emissive.setHex(0x7a2b00);
        r.targetVx = 0;
        r.targetVz = 0;
        r.vx = 0;
        r.vz = 0;
        callbacks.onRombieWindup();
        continue;
      }

      // 2.25. Check if approaching an exterior Armory boarded window
      if (approachingWinIdx >= 0) {
        r.stuckTimer = 0;
        r.unstuckCheckAccum = 0;
        r.lastCheckX = r.x;
        r.lastCheckZ = r.z;
        const win = armory.windows[approachingWinIdx];
        if (win.boardsRemaining <= 0) {
          beginRombieWindowVault(r, win);
          continue;
        }
        r.yaw = Math.atan2(win.x - r.x, win.z - r.z);
        r.targetBarricadeIndex = -1;
        r.targetDoorIndex = -1;
        r.targetWindowIndex = approachingWinIdx;
        r.attackState = 'windup';
        r.isWindingUp = true;
        r.attackStateTimer = ROMBIE_AI_CONFIG.windupDuration;
        r.rig.flashMaterial.emissive.setHex(0x7a2b00);
        r.targetVx = 0;
        r.targetVz = 0;
        r.vx = 0;
        r.vz = 0;
        callbacks.onRombieWindup();
        continue;
      }

      // 2.5. Stuck zombie auto-respawn (>5.0s stuck while chasing and not attacking/bashing)
      if (
        r.targetBarricadeIndex < 0 &&
        r.targetDoorIndex < 0 &&
        r.targetWindowIndex < 0 &&
        !r.isVaultingWindow &&
        stepRombieUnstuckState(
          r,
          aiDt,
          playerX,
          playerZ,
          pierUnlocked,
          armory.doors,
          barricades.pool,
          rombies
        )
      ) {
        const hb = pools.hitboxTargets[r.index];
        hb.x = r.x;
        hb.z = r.z;
        r.rig.root.position.set(r.x, 0, r.z);
        pools.updateShadowInstance(r.index);
        pools.shadowInstanced.instanceMatrix.needsUpdate = true;
        continue;
      }

      // 3. Check melee trigger against Riot Shield NPC or Player (never bite through walls, closed doors, or boarded windows)
      let nearPassableDoor = false;
      for (let d = 0; d < armory.doors.length; d++) {
        const door = armory.doors[d];
        if (door.isOpen || door.broken) {
          const ddx = r.x - door.x;
          const ddz = r.z - door.z;
          if (ddx * ddx + ddz * ddz <= 2.35 * 2.35) {
            nearPassableDoor = true;
            break;
          }
        }
      }
      const doorSepBlocked = targetInArmory !== rombieInArmory && !nearPassableDoor;

      if (activeRiotTarget) {
        if (
          !doorSepBlocked &&
          distTarget <= ROMBIE_AI_CONFIG.attackTriggerRange + 0.2 &&
          r.attackCooldown <= 0
        ) {
          r.targetBarricadeIndex = -1;
          r.targetDoorIndex = -1;
          r.yaw = Math.atan2(targetX - r.x, targetZ - r.z);
          r.attackState = 'windup';
          r.isWindingUp = true;
          r.attackStateTimer =
            r.archetype === 'quartermaster'
              ? ROMBIE_AI_CONFIG.windupDuration + 0.1
              : ROMBIE_AI_CONFIG.windupDuration;
          r.rig.flashMaterial.emissive.setHex(0x7a2b00);
          r.targetVx = 0;
          r.targetVz = 0;
          callbacks.onRombieWindup();
          continue;
        }
      } else if (
        !doorSepBlocked &&
        distTarget <= ROMBIE_AI_CONFIG.attackTriggerRange &&
        r.attackCooldown <= 0 &&
        activePlayerAttackers < CONFIG.MAX_ATTACK_TOKENS
      ) {
        r.targetBarricadeIndex = -1;
        r.targetDoorIndex = -1;
        r.attackState = 'windup';
        r.isWindingUp = true;
        r.attackStateTimer =
          r.archetype === 'quartermaster'
            ? ROMBIE_AI_CONFIG.windupDuration + 0.1
            : ROMBIE_AI_CONFIG.windupDuration;
        r.rig.flashMaterial.emissive.setHex(0x7a2b00);
        r.targetVx = 0;
        r.targetVz = 0;
        activePlayerAttackers++;
        callbacks.onRombieWindup();
        continue;
      }

      // 4. Steer toward target (Riot NPC or Player, routing cleanly through Pier gate or Armory doorways)
      let goalX = targetX;
      let goalZ = targetZ;
      if (!pierUnlocked && r.x > 17.5) {
        goalX = 16.5;
        goalZ = 0;
      } else if (
        pierUnlocked &&
        ((targetX > 18.2 && r.x < 17.5) || (targetX < 17.5 && r.x > 18.2))
      ) {
        goalX = 18.0;
        goalZ = Math.max(-2.2, Math.min(2.2, targetZ));
      } else if (targetInArmory !== rombieInArmory) {
        computeArmorySteerTarget(
          r.x,
          r.z,
          targetX,
          targetZ,
          armory.doors,
          _steerGoal,
          armory.windows,
          r.index
        );
        goalX = _steerGoal.x;
        goalZ = _steerGoal.z;
      }

      const toGoalX = goalX - r.x;
      const toGoalZ = goalZ - r.z;
      const distGoal = Math.hypot(toGoalX, toGoalZ);

      let dirX = distGoal > 0.001 ? toGoalX / distGoal : 0;
      let dirZ = distGoal > 0.001 ? toGoalZ / distGoal : 0;

      // Archetype-specific steering policy
      if (r.archetype === 'cutthroat' && distTarget > 2.8 && distTarget < 14) {
        const weave = Math.sin(elapsedTime * 4.5 + r.index) * 0.55;
        dirX += -dirZ * weave;
        dirZ += dirX * weave;
      } else if (r.archetype === 'deckhand' && distTarget > 3.5 && distTarget < 12) {
        const perpX = -dirZ;
        const perpZ = dirX;
        dirX += perpX * 0.24 * r.flankSign;
        dirZ += perpZ * 0.24 * r.flankSign;
      }

      // Crowd separation check (15 Hz)
      let sepX = 0;
      let sepZ = 0;
      const minSep = r.archetype === 'quartermaster' ? 1.45 : ROMBIE_AI_CONFIG.separationRadius;
      const minSepSq = minSep * minSep;

      for (let j = 0; j < rombies.length; j++) {
        if (i === j) continue;
        const other = rombies[j];
        if (!other.active || other.isDying) continue;
        const dx = r.x - other.x;
        const dz = r.z - other.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < minSepSq) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) / minSep;
          sepX += (dx / d) * push * 1.4;
          sepZ += (dz / d) * push * 1.4;
        }
      }

      const steerX = dirX + sepX;
      const steerZ = dirZ + sepZ;
      const steerLen = Math.hypot(steerX, steerZ);
      if (steerLen > 0.001) {
        r.targetVx = (steerX / steerLen) * r.speed;
        r.targetVz = (steerZ / steerLen) * r.speed;
      } else {
        r.targetVx = 0;
        r.targetVz = 0;
      }
    }
  }

  public triggerHitReaction(
    entity: RombieEntity,
    isHeadshot: boolean,
    knockbackX = 0,
    knockbackZ = 0
  ): void {
    entity.hitFlashTimer = 0.09;
    entity.staggerTimer = 0.18;
    entity.staggerPitch = isHeadshot ? -0.34 : -0.2;
    entity.staggerRoll = (entity.index % 2 === 0 ? 1 : -1) * (isHeadshot ? 0.22 : 0.12);
    if (knockbackX !== 0 || knockbackZ !== 0) {
      entity.vx += knockbackX;
      entity.vz += knockbackZ;
    }
    entity.rig.flashMaterial.color.setHex(0xffffff);
    entity.rig.flashMaterial.emissive.setHex(isHeadshot ? 0x664d00 : 0x555555);
  }
}
