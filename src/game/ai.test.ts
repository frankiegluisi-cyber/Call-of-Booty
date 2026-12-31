import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROMBIE_AI_CONFIG,
  findValidUnstuckPosition,
  isValidUnstuckSpot,
  stepRombieUnstuckState,
} from './ai';
import { createInitialArmoryDoors } from './armory';
import { ARENA_OBSTACLES, CONFIG } from './config';

test('Stuck zombie auto-respawns to open courtyard ground after >5s without moving', () => {
  const doors = createInitialArmoryDoors();
  const zombie = {
    index: 0,
    active: true,
    isDying: false,
    x: -11.5,
    z: 2.0,
    vx: 1.2,
    vz: -0.4,
    targetVx: 1.5,
    targetVz: 0,
    attackState: 'chase' as const,
    attackStateTimer: 0,
    targetBarricadeIndex: -1,
    targetDoorIndex: -1,
    stuckTimer: 0,
    lastCheckX: -11.5,
    lastCheckZ: 2.0,
    unstuckCheckAccum: 0,
  };
  const rombies = [zombie];
  const playerX = 0;
  const playerZ = 11.0;

  let relocated = false;
  // Simulate 4.8 seconds pinned in place — should NOT trigger yet
  for (let i = 0; i < 16; i++) {
    relocated = stepRombieUnstuckState(
      zombie,
      0.3,
      playerX,
      playerZ,
      false,
      doors,
      [],
      rombies
    );
    assert.equal(relocated, false);
  }
  assert.ok(zombie.stuckTimer >= 4.79 && zombie.stuckTimer <= 4.81);

  // One more 0.3s step pushes stuckTimer to 5.1s (> 5.0s) and relocates cleanly
  relocated = stepRombieUnstuckState(
    zombie,
    0.3,
    playerX,
    playerZ,
    false,
    doors,
    [],
    rombies
  );
  assert.equal(relocated, true);
  assert.equal(zombie.stuckTimer, 0);
  assert.equal(zombie.vx, 0);
  assert.equal(zombie.vz, 0);
  assert.equal(zombie.lastCheckX, zombie.x);
  assert.equal(zombie.lastCheckZ, zombie.z);
  assert.ok(Math.hypot(zombie.x - -11.5, zombie.z - 2.0) >= 6.0);
  assert.ok(
    isValidUnstuckSpot(zombie.x, zombie.z, playerX, playerZ, false, doors, [], rombies, 0)
  );
});

test('Moving zombie resets stuckTimer and never relocates while making progress', () => {
  const doors = createInitialArmoryDoors();
  const zombie = {
    index: 1,
    active: true,
    isDying: false,
    x: -10.0,
    z: 9.0,
    vx: 1.5,
    vz: 0,
    targetVx: 1.5,
    targetVz: 0,
    attackState: 'chase' as const,
    attackStateTimer: 0,
    targetBarricadeIndex: -1,
    targetDoorIndex: -1,
    stuckTimer: 3.6,
    lastCheckX: -10.0,
    lastCheckZ: 9.0,
    unstuckCheckAccum: 0,
  };

  // Displaces by 0.45m (> 0.25m threshold)
  zombie.x += 0.45;
  const relocated = stepRombieUnstuckState(
    zombie,
    0.3,
    0,
    12.0,
    false,
    doors,
    [],
    [zombie]
  );
  assert.equal(relocated, false);
  assert.equal(zombie.stuckTimer, 0);
  assert.equal(zombie.lastCheckX, zombie.x);
});

test('Unstuck spot validator rejects player proximity, Armory envelope, obstacles, and active barricades', () => {
  const doors = createInitialArmoryDoors();
  const barricades = [
    {
      active: true,
      x: -10,
      z: 10,
    },
  ];
  const out = { x: 0, z: 0 };

  assert.equal(
    isValidUnstuckSpot(0, 12.0, 0, 11.0, false, doors, barricades, [], 0),
    false
  );
  assert.equal(
    isValidUnstuckSpot(0, 0, 0, 14.0, false, doors, barricades, [], 0),
    false
  );
  const crate = ARENA_OBSTACLES[0];
  assert.equal(
    isValidUnstuckSpot(
      (crate.minX + crate.maxX) * 0.5,
      (crate.minZ + crate.maxZ) * 0.5,
      0,
      14.0,
      false,
      doors,
      barricades,
      [],
      0
    ),
    false
  );
  assert.equal(
    isValidUnstuckSpot(-10, 10, 0, 14.0, false, doors, barricades, [], 0),
    false
  );

  const ok = findValidUnstuckPosition(-15, 0, 0, 12.0, false, doors, barricades, [], 0, out);
  assert.equal(ok, true);
  assert.ok(Math.hypot(out.x - 0, out.z - 12.0) * Math.hypot(out.x - 0, out.z - 12.0) >= ROMBIE_AI_CONFIG.unstuckPlayerClearanceSq - 0.01);
  assert.ok(
    out.x >= CONFIG.COURTYARD_BOUNDS.minX &&
      out.x <= CONFIG.COURTYARD_BOUNDS.maxX &&
      out.z >= CONFIG.COURTYARD_BOUNDS.minZ &&
      out.z <= CONFIG.COURTYARD_BOUNDS.maxZ
  );
});
