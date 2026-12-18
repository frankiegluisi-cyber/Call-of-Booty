import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArmoryDoorSystem, isInsideArmory } from './armory';
import { BarricadeSystem } from './barricades';
import { CONFIG } from './config';
import {
  assignRiotDuoTaunts,
  computeRiotBombZombieDamage,
  computeRiotFlankGoal,
  createInitialRiotNpcState,
  getShieldIntegrityStage,
  getShieldRemainingHits,
  isRiotNpcPassThrough,
  RIOT_BOMB_RADIUS_M,
  RIOT_DUO_CONFIG,
  RIOT_DUO_COST,
  RIOT_SHIELD_MAX_HITS,
  RIOT_TAUNT_RADIUS_M,
  RiotDuoNpcState,
  RiotDuoSystem,
  RiotTauntRombieCandidate,
  stepRiotProximityFade,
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
  };
}

test('Riot Duo terminal sits on exterior front Armory pier and enforces 1,000 Doubloons + re-hire rules', () => {
  assert.equal(RIOT_DUO_COST, 1000);
  const kiosk = CONFIG.ARMORY_RIOT_KIOSK_POS;
  // Exterior South-East stone pier between South Door (x: -1..1) and SE window (x: 2.3..5.6)
  assert.ok(kiosk.x > 1.05 && kiosk.x < 2.25);
  assert.ok(kiosk.z > CONFIG.ARMORY_BOUNDS.maxZ);
  assert.equal(isInsideArmory(kiosk.x, kiosk.z), false);

  const state = createInitialGameState();
  state.doubloons = 999;
  assert.equal(tryHireRiotDuo(state, 0), 'insufficient');
  assert.equal(state.doubloons, 999);

  state.doubloons = 1500;
  assert.equal(tryHireRiotDuo(state, 0), 'hired');
  assert.equal(state.doubloons, 500);

  // Blocked while either member of the duo is alive (even if player has >= 1,000 Doubloons)
  state.doubloons = 2500;
  assert.equal(tryHireRiotDuo(state, 2), 'already');
  assert.equal(tryHireRiotDuo(state, 1), 'already');
  assert.equal(state.doubloons, 2500);

  // Re-enabled once both have detonated (aliveCount === 0)
  assert.equal(tryHireRiotDuo(state, 0), 'hired');
  assert.equal(state.doubloons, 1500);
});

test('Riot Duo flank goal keeps NPCs outside center crosshair cone & closed Armory walls, with <2.4m pass-through and hysteresis fade', () => {
  const scene = new THREE.Scene();
  const armory = new ArmoryDoorSystem(scene);

  // Player in open south courtyard facing North (yaw = 0 -> forward is (0, -1))
  const leftGoal = computeRiotFlankGoal(0, 12.2, 0, -1, false, armory);
  const rightGoal = computeRiotFlankGoal(0, 12.2, 0, 1, false, armory);

  // Left & right flankers stay forward-side at ~±64° outside center aim ray
  assert.ok(leftGoal.x < -2.2 && leftGoal.z < 12.2);
  assert.ok(rightGoal.x > 2.2 && rightGoal.z < 12.2);
  const dotLeft = ((leftGoal.x - 0) * 0 + (leftGoal.z - 12.2) * -1) /
    Math.hypot(leftGoal.x, leftGoal.z - 12.2);
  assert.ok(dotLeft < 0.65, 'Flanker must stay outside center crosshair cone');

  // If player stands just outside South Armory door, flank goals clamp cleanly outside Armory
  const nearWallL = computeRiotFlankGoal(-1.5, 6.2, 0, -1, false, armory);
  const nearWallR = computeRiotFlankGoal(1.5, 6.2, 0, 1, false, armory);
  assert.equal(isInsideArmory(nearWallL.x, nearWallL.z), false);
  assert.equal(isInsideArmory(nearWallR.x, nearWallR.z), false);

  // Proximity pass-through & opacity hysteresis (2.4m enter -> 2.8m exit)
  const npc = createInitialRiotNpcState(0);
  assert.equal(isRiotNpcPassThrough(2.1), true);
  assert.equal(isRiotNpcPassThrough(2.5), false);

  stepRiotProximityFade(npc, 2.0, 0.5);
  assert.equal(npc.isFaded, true);
  assert.ok(npc.opacity <= 0.32);

  // Inside hysteresis band (2.5m): stays faded without flicker
  stepRiotProximityFade(npc, 2.5, 0.5);
  assert.equal(npc.isFaded, true);

  // Beyond 2.8m: restores full opaque state
  stepRiotProximityFade(npc, 3.2, 1.0);
  assert.equal(npc.isFaded, false);
  assert.equal(npc.opacity, 1.0);

  // Solid collision check skips push when player is inside pass-through range (< 2.4m)
  const bars = new BarricadeSystem(scene, 6);
  const sys = new RiotDuoSystem(scene);
  sys.spawnDuo(0, 12.0, 0);
  const closePush = { x: sys.npcs[0].x + 0.1, z: sys.npcs[0].z };
  sys.resolvePlayerCollision(closePush.x, closePush.z, CONFIG.PLAYER_RADIUS, closePush);
  assert.equal(closePush.x, sys.npcs[0].x + 0.1);
  assert.equal(closePush.z, sys.npcs[0].z);
  sys.dispose();
  bars.dispose();
  armory.dispose();
});

test('Riot Duo taunt splits <= 50% of in-radius zombies stably, redirects on partner loss, and releases when 0 alive', () => {
  const npcs: [RiotDuoNpcState, RiotDuoNpcState] = [
    createInitialRiotNpcState(0),
    createInitialRiotNpcState(1),
  ];
  npcs[0].lifecycle = 'active';
  npcs[0].x = -3.0;
  npcs[0].z = 10.0;
  npcs[1].lifecycle = 'active';
  npcs[1].x = 3.0;
  npcs[1].z = 10.0;

  // 6 zombies within RIOT_TAUNT_RADIUS_M (14m), plus 2 outside radius, plus 1 dying inside radius
  const rombies: RiotTauntRombieCandidate[] = [
    makeTauntZombie(0, -2.0, 11.0),
    makeTauntZombie(1, -2.5, 11.2),
    makeTauntZombie(2, 2.0, 11.0),
    makeTauntZombie(3, 2.5, 11.2),
    makeTauntZombie(4, -1.5, 13.0),
    makeTauntZombie(5, 1.5, 13.0),
    makeTauntZombie(6, 0.0, 12.0 + RIOT_TAUNT_RADIUS_M + 3.0), // outside 14m radius
    makeTauntZombie(7, 0.0, 12.0 - (RIOT_TAUNT_RADIUS_M + 3.0)), // outside 14m radius
    makeTauntZombie(8, 0.0, 11.5, { isDying: true }),             // dying -> ignored
  ];

  assignRiotDuoTaunts(0, 12.0, npcs, rombies);

  // Max 50% of 6 living in-radius zombies = 3 taunted
  const firstTickAssigned = rombies
    .filter((r) => r.targetRiotIndex >= 0)
    .map((r) => `${r.index}->${r.targetRiotIndex}`);
  assert.equal(firstTickAssigned.length, 3);
  assert.equal(rombies[6].targetRiotIndex, -1);
  assert.equal(rombies[7].targetRiotIndex, -1);
  assert.equal(rombies[8].targetRiotIndex, -1);

  // Second tick at identical positions: deterministic & zero jitter
  assignRiotDuoTaunts(0, 12.0, npcs, rombies);
  const secondTickAssigned = rombies
    .filter((r) => r.targetRiotIndex >= 0)
    .map((r) => `${r.index}->${r.targetRiotIndex}`);
  assert.deepEqual(secondTickAssigned, firstTickAssigned);

  // One NPC enters arming -> all 3 taunted zombies redirect cleanly to surviving NPC 1
  npcs[0].lifecycle = 'arming';
  assignRiotDuoTaunts(0, 12.0, npcs, rombies);
  const afterOneDown = rombies.filter((r) => r.targetRiotIndex >= 0);
  assert.equal(afterOneDown.length, 3);
  assert.ok(afterOneDown.every((r) => r.targetRiotIndex === 1));

  // Both NPCs inactive -> all zombies immediately released back to player (-1)
  npcs[1].lifecycle = 'inactive';
  assignRiotDuoTaunts(0, 12.0, npcs, rombies);
  assert.ok(rombies.every((r) => r.targetRiotIndex === -1));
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

  // 29 hits: still active
  for (let h = 0; h < 29; h++) {
    const res = sys.applyShieldHit(0);
    assert.equal(res.applied, true);
    assert.equal(res.armed, false);
    assert.equal(sys.npcs[0].lifecycle, 'active');
  }
  assert.equal(getShieldRemainingHits(sys.npcs[0]), 1);
  assert.equal(getShieldIntegrityStage(sys.npcs[0].shieldHitsTaken), 'critical');

  // 30th hit: arms with 0.35s telegraph
  const armHit = sys.applyShieldHit(0);
  assert.equal(armHit.applied, true);
  assert.equal(armHit.armed, true);
  assert.equal(sys.npcs[0].lifecycle, 'arming');
  assert.equal(sys.npcs[0].armTimer, RIOT_DUO_CONFIG.armDelayS);

  const detonations: Array<{ npcIndex: number; x: number; z: number }> = [];
  // Step 0.2s -> still arming, no detonation yet
  sys.update(0.2, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 0);
  assert.equal(sys.npcs[0].lifecycle, 'arming');

  // Step remaining 0.2s -> detonates once, hides NPC, and keeps partner alive (aliveCount = 1)
  sys.update(0.2, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 1);
  assert.equal(detonations[0].npcIndex, 0);
  assert.equal(sys.npcs[0].lifecycle, 'inactive');
  assert.equal(sys.getAliveCount(), 1);

  // Blast damage rules: kills normal zombies inside 6.5m, deals heavy boss damage, 0 beyond radius
  assert.equal(computeRiotBombZombieDamage(2.0, false), RIOT_DUO_CONFIG.bombNormalKillDamage);
  assert.ok(computeRiotBombZombieDamage(1.5, true) >= 400);
  assert.equal(computeRiotBombZombieDamage(RIOT_BOMB_RADIUS_M + 0.5, false), 0);

  // Detonate second NPC -> aliveCount drops to 0 so duo can be re-hired
  for (let h = 0; h < 30; h++) sys.applyShieldHit(1);
  sys.update(0.4, camera, 0, 12.0, 0, false, armory, bars, undefined, (idx, x, z) => {
    detonations.push({ npcIndex: idx, x, z });
  });
  assert.equal(detonations.length, 2);
  assert.equal(sys.getAliveCount(), 0);

  // Full cleanup on match restart / game over reset()
  sys.spawnDuo(0, 12.0, 0);
  assert.equal(sys.getAliveCount(), 2);
  sys.reset();
  assert.equal(sys.getAliveCount(), 0);

  sys.dispose();
  bars.dispose();
  armory.dispose();
});
