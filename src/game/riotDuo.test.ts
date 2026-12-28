import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArmoryDoorSystem, isInsideArmory, unlockArmoryDoor } from './armory';
import { BarricadeSystem } from './barricades';
import { CONFIG } from './config';
import { createHitResult, HitboxTarget, raycastRombies } from './hitboxes';
import {
  assignRiotDuoTaunts,
  computeRiotBashDamage,
  computeRiotBombZombieDamage,
  computeRiotInterceptGoal,
  createInitialRiotNpcState,
  getShieldIntegrityStage,
  getShieldRemainingHits,
  isRiotNpcPassThrough,
  RIOT_BASH_COOLDOWN_S,
  RIOT_BASH_DAMAGE,
  RIOT_BASH_RANGE_M,
  RIOT_BASH_STUN_S,
  RIOT_BOMB_RADIUS_M,
  RIOT_DUO_CONFIG,
  RIOT_DUO_COST,
  RIOT_FADE_OPACITY,
  RIOT_FADE_PROXIMITY_M,
  RIOT_SHIELD_MAX_HITS,
  RIOT_VIEW_CONE_DOT,
  RiotDuoNpcState,
  RiotDuoSystem,
  RiotTauntRombieCandidate,
  stepRiotViewTransparency,
  tryTriggerRiotShieldBash,
} from './riotDuo';
import { createInitialGameState, tryHireRiotDuo } from './state';

function makeTauntZombie(
  index: number,
  x: number,
  z: number,
  opts?: Partial<RiotTauntRombieCandidate>
): RiotTauntRombieCandidate {
  return {
    index,
    active: opts?.active ?? true,
    isDying: opts?.isDying ?? false,
    x,
    z,
    targetRiotIndex: opts?.targetRiotIndex ?? -1,
    isVaultingWindow: opts?.isVaultingWindow ?? false,
  };
}

test('Riot Duo terminal sits on exterior front Armory pier and enforces 1,000 Doubloons + re-hire rules', () => {
  assert.equal(RIOT_DUO_COST, 1000);
  const kiosk = CONFIG.ARMORY_RIOT_KIOSK_POS;
  assert.ok(kiosk.x > 1.05);
  assert.ok(kiosk.z > CONFIG.ARMORY_BOUNDS.maxZ);
  assert.equal(isInsideArmory(kiosk.x, kiosk.z), false);

  const state = createInitialGameState();
  state.doubloons = 999;
  assert.equal(tryHireRiotDuo(state, 0), 'insufficient');
  assert.equal(state.doubloons, 999);

  state.doubloons = 1500;
  assert.equal(tryHireRiotDuo(state, 0), 'hired');
  assert.equal(state.doubloons, 500);

  state.doubloons = 2500;
  assert.equal(tryHireRiotDuo(state, 2), 'already');
  assert.equal(tryHireRiotDuo(state, 1), 'already');
  assert.equal(state.doubloons, 2500);

  assert.equal(tryHireRiotDuo(state, 0), 'hired');
  assert.equal(state.doubloons, 1500);
});

test('Riot Duo intercepts proactively between player and zombie, fades in proximity or view cone, and passes player shots straight through', () => {
  const scene = new THREE.Scene();
  const armory = new ArmoryDoorSystem(scene);
  const npc = createInitialRiotNpcState(0);
  npc.lifecycle = 'active';
  npc.x = -1.0;
  npc.z = 11.0;

  // Threat directly North of player -> NPC positions proactively between player (0, 14) and zombie (0, 7)
  const zombies: RiotTauntRombieCandidate[] = [makeTauntZombie(0, 0, 7.0)];
  npc.nearestAggroZombieIndex = 0;
  const goal = computeRiotInterceptGoal(0, 14.0, 0, npc, false, armory, zombies);
  assert.ok(goal.z < 14.0 && goal.z > 7.0, 'NPC must stand between player and zombie');
  assert.ok(Math.abs(goal.x) < 1.2, 'NPC acts as front-line shield wall without flank avoidance');

  // View-cone transparency (dot > 0.88 within 12m) & proximity (< 2.6m) with hysteresis
  npc.x = 0;
  npc.z = 8.0; // 6m ahead of player at (0, 14) facing -Z (0, -1)
  stepRiotViewTransparency(npc, 0, 14.0, 0, -1, 1.0);
  assert.equal(npc.isFaded, true);
  assert.ok(Math.abs(npc.opacity - RIOT_FADE_OPACITY) < 0.02);

  // Hysteresis band: looking slightly aside (dot ~0.85, > 0.83 exit threshold) stays faded
  const diagLen = Math.hypot(0.52, -0.85);
  stepRiotViewTransparency(npc, 0, 14.0, 0.52 / diagLen, -0.85 / diagLen, 0.5);
  assert.equal(npc.isFaded, true);

  // Looking away completely -> restores full opacity
  stepRiotViewTransparency(npc, 0, 14.0, 0, 1, 2.0);
  assert.equal(npc.isFaded, false);
  assert.equal(npc.opacity, 1.0);

  // Proximity < 2.6m fades even when NPC is behind player
  npc.x = 0;
  npc.z = 16.0; // 2.0m behind player facing -Z
  stepRiotViewTransparency(npc, 0, 14.0, 0, -1, 1.0);
  assert.equal(npc.isFaded, true);
  assert.equal(isRiotNpcPassThrough(RIOT_FADE_PROXIMITY_M - 0.2), true);
  assert.equal(isRiotNpcPassThrough(RIOT_FADE_PROXIMITY_M + 0.2), false);

  // Player raycast shots pass directly through living Riot Shield NPCs with zero friendly fire
  const targets: HitboxTarget[] = [{ id: 0, active: true, x: 0, y: 0, z: 7.0, scale: 1.0 }];
  const hitOut = createHitResult();
  const origin = new THREE.Vector3(0, 1.4, 14.0);
  const dir = new THREE.Vector3(0, 0, -1);
  // NPC sits directly on the line of fire at (0, 10.5), yet raycast hits zombie behind at z = 7.0
  assert.equal(raycastRombies(origin, dir, targets, 1, 40, hitOut), true);
  assert.equal(hitOut.targetIndex, 0);
  assert.ok(RIOT_VIEW_CONE_DOT === 0.88);

  armory.dispose();
});

test('Riot Duo follows player cleanly inside and back outside unlocked Armory doorway', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const armory = new ArmoryDoorSystem(scene);
  const bars = new BarricadeSystem(scene, 6);
  const sys = new RiotDuoSystem(scene);

  const westDoor = armory.doors[0];
  unlockArmoryDoor(westDoor);
  // Spawn duo inside Room A west of West Door, player walks inside Armory
  sys.spawnDuo(westDoor.x - 2.4, westDoor.z, 0);
  const playerInsideX = westDoor.x + 2.4;
  const playerInsideZ = westDoor.z;
  assert.equal(isInsideArmory(playerInsideX, playerInsideZ), true);

  for (let step = 0; step < 90; step++) {
    sys.update(1 / 30, camera, playerInsideX, playerInsideZ, 0, false, armory, bars);
  }
  assert.equal(isInsideArmory(sys.npcs[0].x, sys.npcs[0].z), true);
  assert.equal(isInsideArmory(sys.npcs[1].x, sys.npcs[1].z), true);

  // Player exits back into Room A (Powder Magazine) -> duo follows cleanly through West doorway
  const playerOutsideX = westDoor.x - 3.2;
  assert.equal(isInsideArmory(playerOutsideX, playerInsideZ), false);
  for (let step = 0; step < 90; step++) {
    sys.update(1 / 30, camera, playerOutsideX, playerInsideZ, 0, false, armory, bars);
  }
  assert.equal(isInsideArmory(sys.npcs[0].x, sys.npcs[0].z), false);
  assert.equal(isInsideArmory(sys.npcs[1].x, sys.npcs[1].z), false);

  sys.dispose();
  bars.dispose();
  armory.dispose();
});

test('Riot Duo closest-2 aggro splits zombies cleanly without double-stacking unless <=2 exist', () => {
  const npcs: [RiotDuoNpcState, RiotDuoNpcState] = [
    createInitialRiotNpcState(0),
    createInitialRiotNpcState(1),
  ];
  npcs[0].lifecycle = 'active';
  npcs[0].x = -2.0;
  npcs[0].z = 10.0;
  npcs[1].lifecycle = 'active';
  npcs[1].x = 2.0;
  npcs[1].z = 10.0;

  // 6 zombies (5 active + 1 dying): each NPC should claim 2 unique closest zombies -> 4 total taunted
  const rombies: RiotTauntRombieCandidate[] = [
    makeTauntZombie(0, -1.8, 11.2), // very close to NPC 0 + player
    makeTauntZombie(1, -2.4, 11.5), // close to NPC 0 + player
    makeTauntZombie(2, 1.8, 11.2),  // very close to NPC 1 + player
    makeTauntZombie(3, 2.4, 11.5),  // close to NPC 1 + player
    makeTauntZombie(4, 0.0, 22.0),  // far away
    makeTauntZombie(5, 0.0, 11.0, { isDying: true }),
  ];

  assignRiotDuoTaunts(0, 12.0, npcs, rombies);
  const for0 = rombies.filter((r) => r.targetRiotIndex === 0).map((r) => r.index);
  const for1 = rombies.filter((r) => r.targetRiotIndex === 1).map((r) => r.index);
  assert.deepEqual(for0, [0, 1]);
  assert.deepEqual(for1, [2, 3]);
  assert.equal(rombies[4].targetRiotIndex, -1);
  assert.equal(rombies[5].targetRiotIndex, -1);

  // Only 1 active zombie: assigned cleanly without leaving NPC 1 blind (nearestAggro points to zombie)
  const solo: RiotTauntRombieCandidate[] = [makeTauntZombie(0, -1.0, 11.0)];
  assignRiotDuoTaunts(0, 12.0, npcs, solo);
  assert.equal(solo[0].targetRiotIndex, 0);
  assert.equal(npcs[1].nearestAggroZombieIndex, 0);

  // Both NPCs inactive -> releases all zombies
  npcs[0].lifecycle = 'inactive';
  npcs[1].lifecycle = 'inactive';
  assignRiotDuoTaunts(0, 12.0, npcs, rombies);
  assert.ok(rombies.every((r) => r.targetRiotIndex === -1));
});

test('Riot Shield Bash enforces 3.2s cooldown, light Wave-1 damage, 0.6s stun, and knockback', () => {
  const npc = createInitialRiotNpcState(0);
  npc.lifecycle = 'active';
  npc.x = 0;
  npc.z = 10.0;
  npc.yaw = 0; // Shield faces +Z (0, 1)

  // Zombie behind shield should NOT trigger bash
  const behind = [makeTauntZombie(0, 0, 8.8)];
  const behindRes = tryTriggerRiotShieldBash(npc, behind, 1);
  assert.equal(behindRes.bashed, false);

  // Zombie within RIOT_BASH_RANGE_M (1.9m) in front of shield triggers bash
  const inFront = [makeTauntZombie(0, 0, 11.4)];
  const bashRes = tryTriggerRiotShieldBash(npc, inFront, 1);
  assert.equal(bashRes.bashed, true);
  assert.equal(bashRes.damage, RIOT_BASH_DAMAGE);
  assert.ok(bashRes.damage < 95 * 0.25, 'Bash damage must remain light & non-one-shotting');
  assert.equal(bashRes.stunS, RIOT_BASH_STUN_S);
  assert.ok(bashRes.knockbackZ > 15);
  assert.equal(npc.bashCooldown, RIOT_BASH_COOLDOWN_S);

  // Cooldown blocks immediate re-bash
  const secondTry = tryTriggerRiotShieldBash(npc, inFront, 1);
  assert.equal(secondTry.bashed, false);
  assert.ok(computeRiotBashDamage(1) === RIOT_BASH_DAMAGE);
  assert.ok(RIOT_BASH_RANGE_M === 1.9);
});

test('Riot Duo shield takes 30 hits across 30->15->5 integrity stages, arms for 0.35s, detonates AoE, and resets cleanly', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const armory = new ArmoryDoorSystem(scene);
  const bars = new BarricadeSystem(scene, 6);
  const sys = new RiotDuoSystem(scene);

  sys.spawnDuo(0, 12.0, 0);
  assert.equal(sys.getAliveCount(), 2);
  assert.equal(getShieldRemainingHits(sys.npcs[0]), RIOT_SHIELD_MAX_HITS);
  assert.equal(getShieldIntegrityStage(0), 'healthy');
  assert.equal(getShieldIntegrityStage(15), 'worn');
  assert.equal(getShieldIntegrityStage(25), 'critical');

  for (let h = 0; h < 29; h++) {
    const res = sys.applyShieldHit(0);
    assert.equal(res.applied, true);
    assert.equal(res.armed, false);
    assert.equal(sys.npcs[0].lifecycle, 'active');
  }
  assert.equal(getShieldRemainingHits(sys.npcs[0]), 1);
  assert.equal(getShieldIntegrityStage(sys.npcs[0].shieldHitsTaken), 'critical');

  const armHit = sys.applyShieldHit(0);
  assert.equal(armHit.applied, true);
  assert.equal(armHit.armed, true);
  assert.equal(sys.npcs[0].lifecycle, 'arming');
  assert.equal(sys.npcs[0].armTimer, RIOT_DUO_CONFIG.armDelayS);

  const detonations: Array<{ npcIndex: number; x: number; z: number }> = [];
  sys.update(0.2, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 0);

  sys.update(0.2, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 1);
  assert.equal(sys.npcs[0].lifecycle, 'inactive');
  assert.equal(sys.getAliveCount(), 1);

  assert.equal(computeRiotBombZombieDamage(2.0, false), RIOT_DUO_CONFIG.bombNormalKillDamage);
  assert.ok(computeRiotBombZombieDamage(1.5, true) >= 400);
  assert.equal(computeRiotBombZombieDamage(RIOT_BOMB_RADIUS_M + 0.5, false), 0);

  for (let h = 0; h < 30; h++) sys.applyShieldHit(1);
  sys.update(0.4, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 2);
  assert.equal(sys.getAliveCount(), 0);

  sys.spawnDuo(0, 12.0, 0);
  sys.reset();
  assert.equal(sys.getAliveCount(), 0);

  sys.dispose();
  bars.dispose();
  armory.dispose();
});
