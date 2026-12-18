import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMORY_DOOR_CONFIG,
  ARMORY_WINDOW_CONFIG,
  computeArmorySteerTarget,
  createInitialArmoryDoors,
  createInitialArmoryWindows,
  damageArmoryDoor,
  damageArmoryWindowBoard,
  findApproachingArmoryWindow,
  findBlockingArmoryDoor,
  isDoorBlockingActor,
  isInsideArmory,
  repairArmoryWindowBoard,
  resolveArmoryDoorCollision,
  resolveArmoryWindowCollision,
  stepArmoryDoors,
  toggleArmoryDoor,
  unlockArmoryDoor,
} from './armory';
import { CONFIG } from './config';

test('Main South Armory door enforces locked blocking, unlocks on buy, toggles, and breaks after 30 hits; East & North are boarded windows', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  assert.equal(doors.length, 1);
  assert.equal(doors[0].label, 'South');
  assert.equal(windows.length, 2);
  assert.equal(windows[0].label, 'East');
  assert.equal(windows[1].label, 'North');

  const south = doors[0];
  const eastWin = windows[0];

  // Locked door cannot toggle until unlocked
  assert.equal(south.unlocked, false);
  assert.equal(toggleArmoryDoor(south), false);

  // Closed intact South door (z = 5.275) blocks both player and zombies
  const closedPlayer = resolveArmoryDoorCollision(0, south.z, CONFIG.PLAYER_RADIUS, doors, false);
  assert.ok(Math.abs(closedPlayer.z - south.z) >= CONFIG.PLAYER_RADIUS);
  const closedZombie = resolveArmoryDoorCollision(0, south.z, 0.46, doors, true);
  assert.ok(Math.abs(closedZombie.z - south.z) >= 0.45);

  // Window sills block player and non-vaulting zombies along East & North
  const blockedAtEastWin = resolveArmoryWindowCollision(eastWin.x, eastWin.z, 0.46, windows, false);
  assert.ok(Math.abs(blockedAtEastWin.x - eastWin.x) >= 0.45);
  // Vaulting zombies ignore sill AABB during climb-through
  const vaultEastWin = resolveArmoryWindowCollision(eastWin.x, eastWin.z, 0.46, windows, true);
  assert.equal(vaultEastWin.x, eastWin.x);

  // Purchasing South door unlocks it and swings it open for BOTH player and zombies
  unlockArmoryDoor(south);
  assert.equal(south.unlocked, true);
  assert.equal(south.isOpen, true);
  assert.equal(isDoorBlockingActor(south, false), false);
  assert.equal(isDoorBlockingActor(south, true), false);
  const boughtSouthZombie = resolveArmoryDoorCollision(0, south.z, 0.46, doors, true);
  assert.equal(boughtSouthZombie.z, south.z);

  // Unlocked South door can be toggled closed (blocking both) and reopened freely
  assert.equal(toggleArmoryDoor(south), true);
  assert.equal(south.isOpen, false);
  assert.equal(isDoorBlockingActor(south, false), true);
  assert.equal(isDoorBlockingActor(south, true), true);
  assert.equal(toggleArmoryDoor(south), true);
  assert.equal(south.isOpen, true);

  // Closed South door breaks after 30 consecutive hits and lets zombies pass
  assert.equal(toggleArmoryDoor(south), true);
  for (let i = 0; i < 29; i++) {
    assert.equal(damageArmoryDoor(south, 1), false);
    assert.equal(south.broken, false);
  }
  assert.equal(south.hp, 1);
  assert.equal(damageArmoryDoor(south, 1), true);
  assert.equal(south.hp, 0);
  assert.equal(south.broken, true);
  assert.equal(toggleArmoryDoor(south), false);

  const brokenZombie = resolveArmoryDoorCollision(0, south.z, 0.46, doors, true);
  assert.equal(brokenZombie.z, south.z);

  // Boarded window starts with 6 boards, strips down to 0, and repairs cleanly up to 6
  assert.equal(eastWin.boardsRemaining, ARMORY_WINDOW_CONFIG.maxBoards);
  for (let b = 0; b < 6; b++) {
    assert.equal(damageArmoryWindowBoard(eastWin), true);
  }
  assert.equal(eastWin.boardsRemaining, 0);
  assert.equal(damageArmoryWindowBoard(eastWin), false);
  assert.equal(repairArmoryWindowBoard(eastWin), true);
  assert.equal(eastWin.boardsRemaining, 1);
});

test('South Armory door waits 3 seconds without damage then repairs health and re-seals when clear', () => {
  const doors = createInitialArmoryDoors();
  const south = doors[0];

  for (let i = 0; i < ARMORY_DOOR_CONFIG.maxHp; i++) {
    damageArmoryDoor(south, 1);
  }
  assert.equal(south.broken, true);

  stepArmoryDoors(doors, 2.5, [true]);
  assert.equal(south.hp, 0);
  assert.equal(south.broken, true);

  stepArmoryDoors(doors, 3.0, [true]);
  assert.equal(south.hp, ARMORY_DOOR_CONFIG.maxHp);
  assert.equal(south.broken, true);

  stepArmoryDoors(doors, 0.1, [false]);
  assert.equal(south.broken, false);
  assert.equal(south.isOpen, false);
});

test('Exterior player spawn sits outside Armory and 16m×12m Armory steering routes across South door + East/North windows', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  assert.equal(isInsideArmory(0, 0), true);
  assert.equal(isInsideArmory(CONFIG.PLAYER_SPAWN.x, CONFIG.PLAYER_SPAWN.z), false);
  assert.equal(isInsideArmory(0, 6.5), false);
  assert.equal(isInsideArmory(-9.0, 0), false);

  // Zombie on West flank outside Armory (x = -11, z = 2) targeting player inside steers toward South-West or North-West corner
  const westTarget = computeArmorySteerTarget(-11.0, 2.0, 0, 0, doors, undefined, windows, 0);
  assert.ok(westTarget.x < -8.0 && Math.abs(westTarget.z) > 6.0);

  // Blocking door checks right outside South (0, 5.95), and window approach checks outside East (8.45, -0.5) and North (0, -6.95)
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), 0);
  assert.equal(findApproachingArmoryWindow(8.45, -0.5, 0.52, windows), 0);
  assert.equal(findApproachingArmoryWindow(0, -6.95, 0.52, windows), 1);

  // Unlocking & opening South door removes its blocking flag immediately
  unlockArmoryDoor(doors[0]);
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), -1);

  // Toggling South door closed makes it block again
  assert.equal(toggleArmoryDoor(doors[0]), true);
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), 0);

  // Breaking South door also clears blocking
  for (let i = 0; i < 30; i++) damageArmoryDoor(doors[0], 1);
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), -1);
});
