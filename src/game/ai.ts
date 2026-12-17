import { CONFIG } from './config';
import { ArmoryDoorSystem, computeArmorySteerTarget, isInsideArmory } from './armory';
import { BarricadeSystem } from './barricades';
import { ObjectPools, RombieEntity } from './pools';
import { CirclePushResult, resolveArenaMovement } from './state';

const _pushOut: CirclePushResult = { x: 0, z: 0 };
const _steerGoal: CirclePushResult = { x: 0, z: 0 };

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
} as const;

export interface AiStepCallbacks {
  onPlayerHit: (damage: number, attackerX: number, attackerZ: number) => void;
  onRombieWindup: () => void;
  onRombieDespawn: () => void;
  onBarricadeHit?: (broken: boolean, x: number, z: number) => void;
  onDoorHit?: (broken: boolean, x: number, z: number) => void;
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
    callbacks: AiStepCallbacks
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
        callbacks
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
        r.rig.root.position.y = -progress * 0.25;
        if (r.dyingTimer >= 0.35) {
          r.rig.root.position.y = 0;
          pools.releaseRombie(r);
          callbacks.onRombieDespawn();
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
      armory.resolveCircleCollision(_pushOut.x, _pushOut.z, 0.46, true, _pushOut);
      r.x = _pushOut.x;
      r.z = _pushOut.z;

      const hb = pools.hitboxTargets[r.index];
      hb.x = r.x;
      hb.z = r.z;

      r.rig.root.position.set(r.x, 0, r.z);

      // Smooth yaw toward active barricade/door target or player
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
    callbacks: AiStepCallbacks
  ): void {
    const rombies = pools.rombies;
    const playerInArmory = isInsideArmory(playerX, playerZ);

    // Count currently active player-targeting attack tokens
    let activePlayerAttackers = 0;
    for (let i = 0; i < rombies.length; i++) {
      const rm = rombies[i];
      if (
        rm.active &&
        !rm.isDying &&
        rm.targetBarricadeIndex < 0 &&
        rm.targetDoorIndex < 0 &&
        (rm.attackState === 'windup' || rm.attackState === 'lunge')
      ) {
        activePlayerAttackers++;
      }
    }

    for (let i = 0; i < rombies.length; i++) {
      const r = rombies[i];
      if (!r.active || r.isDying) continue;

      if (r.attackCooldown > 0) r.attackCooldown = Math.max(0, r.attackCooldown - aiDt);

      const toPlayerX = playerX - r.x;
      const toPlayerZ = playerZ - r.z;
      const distPlayer = Math.hypot(toPlayerX, toPlayerZ);

      const blockingBarricadeIdx = barricades.findBlockingBarricade(
        r.x,
        r.z,
        ROMBIE_AI_CONFIG.radius
      );

      const rombieInArmory = isInsideArmory(r.x, r.z);
      const blockingDoorIdx =
        playerInArmory !== rombieInArmory
          ? armory.findBlockingDoor(r.x, r.z, ROMBIE_AI_CONFIG.radius)
          : -1;

      // --- State Machine: windup -> lunge -> recover -> chase ---
      if (r.attackState === 'windup') {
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
        r.attackStateTimer -= aiDt;

        // Slight forward lunge boost when swinging at player; hold steady when smashing barricade/door
        if (r.targetBarricadeIndex >= 0 || r.targetDoorIndex >= 0) {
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
          } else if (distPlayer <= ROMBIE_AI_CONFIG.attackHitRange) {
            callbacks.onPlayerHit(r.attackDamage, r.x, r.z);
          }
        }

        if (r.attackStateTimer <= 0) {
          r.attackState = 'recover';
          r.attackStateTimer =
            r.archetype === 'quartermaster'
              ? ROMBIE_AI_CONFIG.recoverDuration + 0.35
              : ROMBIE_AI_CONFIG.recoverDuration;
          r.attackCooldown = r.attackStateTimer;
          r.targetVx = 0;
          r.targetVz = 0;
        }
        continue;
      }

      if (r.attackState === 'recover') {
        r.attackStateTimer -= aiDt;
        r.targetVx = 0;
        r.targetVz = 0;
        if (r.attackStateTimer <= 0) {
          r.attackState = 'chase';
          r.targetBarricadeIndex = -1;
          r.targetDoorIndex = -1;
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

      // 3. Check player melee trigger (blocked by intact doors separating inside vs outside)
      let hasPassableDoor = false;
      for (let d = 0; d < armory.doors.length; d++) {
        const door = armory.doors[d];
        if (door.purchasedOpen || door.broken) {
          hasPassableDoor = true;
          break;
        }
      }
      const doorSepBlocked = playerInArmory !== rombieInArmory && !hasPassableDoor;

      if (
        !doorSepBlocked &&
        distPlayer <= ROMBIE_AI_CONFIG.attackTriggerRange &&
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

      // 4. Steer toward player (routing cleanly through Pier gate or Armory doorways)
      let goalX = playerX;
      let goalZ = playerZ;
      if (!pierUnlocked && r.x > 17.5) {
        goalX = 16.5;
        goalZ = 0;
      } else if (
        pierUnlocked &&
        ((playerX > 18.2 && r.x < 17.5) || (playerX < 17.5 && r.x > 18.2))
      ) {
        goalX = 18.0;
        goalZ = Math.max(-2.2, Math.min(2.2, playerZ));
      } else if (playerInArmory !== rombieInArmory) {
        computeArmorySteerTarget(r.x, r.z, playerX, playerZ, armory.doors, _steerGoal);
        goalX = _steerGoal.x;
        goalZ = _steerGoal.z;
      }

      const toGoalX = goalX - r.x;
      const toGoalZ = goalZ - r.z;
      const distGoal = Math.hypot(toGoalX, toGoalZ);

      let dirX = distGoal > 0.001 ? toGoalX / distGoal : 0;
      let dirZ = distGoal > 0.001 ? toGoalZ / distGoal : 0;

      // Archetype-specific steering policy
      if (r.archetype === 'cutthroat' && distPlayer > 2.8 && distPlayer < 14) {
        const weave = Math.sin(elapsedTime * 4.5 + r.index) * 0.55;
        dirX += -dirZ * weave;
        dirZ += dirX * weave;
      } else if (r.archetype === 'deckhand' && distPlayer > 3.5 && distPlayer < 12) {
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
