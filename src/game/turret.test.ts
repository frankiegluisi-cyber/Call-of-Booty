import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BarricadeSystem, BARRICADE_CONFIG } from './barricades';
import {
  calculateTurretDamage,
  selectTurretTarget,
  stepBarricadeTurrets,
  TURRET_BASE_DAMAGE,
  TURRET_FIRE_INTERVAL_S,
  TURRET_RANGE_M,
  TURRET_WAVE_SCALE,
  TurretTargetRombieLike,
} from './turret';
import { ArmoryDoorState, createInitialArmoryDoors } from './armory';

function makeRombie(
  index: number,
  x: number,
  z: number,
  opts?: Partial<TurretTargetRombieLike>
): TurretTargetRombieLike {
  return {
    index,
    active: opts?.active ?? true,
    isDying: opts?.isDying ?? false,
    x,
    z,
    targetBarricadeIndex: opts?.targetBarricadeIndex ?? -1,
  };
}

test('Turret selects front-cone targets, prioritizes barrier attackers, and ignores behind/out-of-range/dying zombies', () => {
  const scene = new THREE.Scene();
  const sys = new BarricadeSystem(scene, 6);
  // Placed at (0, 16.5) facing -Z in open South Courtyard (well clear of Armory south wall at z=5.5)
  const bar = sys.spawnAt(0, 16.5, 0);
  assert.ok(bar);

  const doors: ArmoryDoorState[] = [];

  // Rombie 0: directly behind barricade (+Z side) -> MUST be ignored
  // Rombie 1: outside range (-Z beyond 8.5m) -> MUST be ignored
  // Rombie 2: dying in front -> MUST be ignored
  // Rombie 3: valid approaching zombie ~4.6m in front
  // Rombie 4: valid zombie slightly farther (~5.7m) until marked as barrier attacker
  const rombies: TurretTargetRombieLike[] = [
    makeRombie(0, 0, 18.2),
    makeRombie(1, 0, 16.5 - (TURRET_RANGE_M + 2.5)),
    makeRombie(2, 0.5, 13.0, { isDying: true }),
    makeRombie(3, -1.0, 11.8),
    makeRombie(4, 1.5, 10.8),
  ];

  const sel1 = selectTurretTarget(0, bar, rombies, false, doors);
  assert.equal(sel1.targetIndex, 3);
  assert.equal(sel1.isAttacker, false);

  // If Rombie 4 is actively bashing this barricade (even if slightly farther than Rombie 3), it takes top priority
  rombies[4].targetBarricadeIndex = 0;
  const sel2 = selectTurretTarget(0, bar, rombies, false, doors);
  assert.equal(sel2.targetIndex, 4);
  assert.equal(sel2.isAttacker, true);

  // Even a zombie directly behind cannot target-steal if outside front cone
  rombies[0].targetBarricadeIndex = 0;
  rombies[4].targetBarricadeIndex = -1;
  const sel3 = selectTurretTarget(0, bar, rombies, false, doors);
  assert.equal(sel3.targetIndex, 3);

  // Side/far behind check with rotated barricade in open west courtyard (yaw = Math.PI / 2 -> outward faces -X)
  const rotBar = sys.spawnAt(-10.5, 12, Math.PI / 2);
  assert.ok(rotBar);
  const rotRombies: TurretTargetRombieLike[] = [
    makeRombie(0, -8.5, 12),   // +X side -> behind rotated barricade -> ignored
    makeRombie(1, -14.5, 13),  // -X side -> front cone -> valid
  ];
  const selRot = selectTurretTarget(1, rotBar, rotRombies, false, doors);
  assert.equal(selRot.targetIndex, 1);

  sys.dispose();
});

test('Turret LOS never shoots through solid Armory walls or closed doors', () => {
  const scene = new THREE.Scene();
  const sys = new BarricadeSystem(scene);
  const doors = createInitialArmoryDoors();
  const westDoor = doors[0];
  // Placed inside Armory at x = -7.2 facing West (-X, yaw = Math.PI / 2) toward West Door (x = -9.775, z = 3.0)
  const bar = sys.spawnAt(-7.2, westDoor.z, Math.PI / 2);
  assert.ok(bar);

  const zombieBehindDoor = [makeRombie(0, -13.0, westDoor.z)];

  // Closed door blocks turret LOS
  const blocked = selectTurretTarget(0, bar, zombieBehindDoor, false, doors);
  assert.equal(blocked.targetIndex, -1);

  // Opening door grants clear LOS
  westDoor.isOpen = true;
  const openSel = selectTurretTarget(0, bar, zombieBehindDoor, false, doors);
  assert.equal(openSel.targetIndex, 0);

  // Solid Armory wall check (place zombie behind solid wall segment x = -8.4, z = 4.2 -> bar at z = 9.0 facing -Z)
  const wallBar = sys.spawnAt(-8.4, 9.0, 0);
  assert.ok(wallBar);
  const behindWall = [makeRombie(0, -8.4, 4.2)];
  const wallBlocked = selectTurretTarget(1, wallBar, behindWall, false, doors);
  assert.equal(wallBlocked.targetIndex, -1);

  sys.dispose();
});

test('Wave-scaled turret damage scales cleanly across Wave 1, Wave 5, and Wave 10 without one-shotting bosses', () => {
  const w1 = calculateTurretDamage(1);
  const w5 = calculateTurretDamage(5);
  const w10 = calculateTurretDamage(10);

  assert.equal(w1, TURRET_BASE_DAMAGE);
  assert.equal(w5, Math.round(TURRET_BASE_DAMAGE * (1 + 4 * TURRET_WAVE_SCALE)));
  assert.equal(w10, Math.round(TURRET_BASE_DAMAGE * (1 + 9 * TURRET_WAVE_SCALE)));
  assert.ok(w1 < w5 && w5 < w10);

  // Never one-shots Quartermaster boss (base 190 * (1 + (w-1)*0.18))
  for (const wave of [1, 5, 10]) {
    const bruteHp = Math.round(190 * (1 + (wave - 1) * 0.18));
    assert.ok(calculateTurretDamage(wave) < bruteHp * 0.25);
  }
});

test('Turret immediately disables, hides, and stops firing when its parent barricade breaks, with clean reuse & reset', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  const sys = new BarricadeSystem(scene);

  const bar = sys.spawnAt(0, 15, 0);
  assert.ok(bar);
  assert.equal(bar.turret.active, true);
  assert.equal(bar.turret.mountMesh.visible, true);
  assert.equal(bar.turret.headGroup.visible, true);

  const rombies = [makeRombie(0, 0, 11.5)];
  const shots: number[] = [];

  // Run enough 15 Hz ticks to fire a shot
  for (let t = 0; t < 6; t++) {
    stepBarricadeTurrets(1 / 15, 5, sys.pool, rombies, false, [], (ev) => {
      shots.push(ev.damage);
    });
    sys.update(1 / 60, cam, 0, 12, 0, 17.5, [], []);
  }
  assert.equal(shots.length, 1);
  assert.equal(shots[0], calculateTurretDamage(5));
  assert.ok(bar.turret.fireCooldown > 0 && bar.turret.fireCooldown <= TURRET_FIRE_INTERVAL_S);

  // Break the parent barricade (25 HP -> 0 HP)
  const broken = sys.damageBarricade(0, BARRICADE_CONFIG.maxHp);
  assert.equal(broken, true);
  assert.equal(bar.active, false);
  assert.equal(bar.turret.active, false);
  assert.equal(bar.turret.mountMesh.visible, false);
  assert.equal(bar.turret.headGroup.visible, false);
  assert.equal(bar.turret.targetRombieIndex, -1);

  // Subsequent ticks MUST NOT fire a ghost shot from broken barricade
  for (let t = 0; t < 15; t++) {
    stepBarricadeTurrets(1 / 15, 5, sys.pool, rombies, false, [], (ev) => {
      shots.push(ev.damage);
    });
  }
  assert.equal(shots.length, 1);

  // Re-deploying into same pool slot cleanly restores turret state without stale cooldown/recoil
  const respawned = sys.spawnAt(2, 8, 0);
  assert.ok(respawned);
  assert.equal(respawned.turret.active, true);
  assert.equal(respawned.turret.currentYaw, 0);
  assert.equal(respawned.turret.recoilOffset, 0);

  // Match reset disables all barricades & turrets cleanly without orphaned meshes
  const beforeResetChildren = scene.children.length;
  sys.reset();
  assert.equal(sys.getActiveCount(), 0);
  assert.equal(respawned.turret.active, false);
  assert.equal(scene.children.length, beforeResetChildren);

  sys.dispose();
  assert.equal(scene.children.length, 0);
});
