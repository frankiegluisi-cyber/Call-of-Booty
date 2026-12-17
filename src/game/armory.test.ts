import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMORY_DOOR_CONFIG,
  computeArmorySteerTarget,
  createInitialArmoryDoors,
  damageArmoryDoor,
  findBlockingArmoryDoor,
  isDoorBlockingActor,
  isInsideArmory,
  resolveArmoryDoorCollision,
  stepArmoryDoors,
  toggleArmoryDoor,
} from './armory';
import { CONFIG } from './config';

test('Armory doors enforce closed blocking, break after 30 hits, and allow passage when purchased open', () => {
  const doors = createInitialArmoryDoors();
  assert.equal(doors.length, 3);
  const south = doors[0];
  const east = doors[1];

  // Closed intact South door (z = 5.275) blocks both player and zombies
  const closedPlayer = resolveArmoryDoorCollision(0, south.z, CONFIG.PLAYER_RADIUS, doors, false);
  assert.ok(Math.abs(closedPlayer.z - south.z) >= CONFIG.PLAYER_RADIUS);
  const closedZombie = resolveArmoryDoorCollision(0, south.z, 0.46, doors, true);
  assert.ok(Math.abs(closedZombie.z - south.z) >= 0.45);

  // Closed intact East door (x = 7.775, z = -0.5) blocks both along X
  const closedEastZombie = resolveArmoryDoorCollision(east.x, east.z, 0.46, doors, true);
  assert.ok(Math.abs(closedEastZombie.x - east.x) >= 0.45);

  // Purchasing East door permanently unlocks it for BOTH player and zombies
  east.purchasedOpen = true;
  assert.equal(isDoorBlockingActor(east, false), false);
  assert.equal(isDoorBlockingActor(east, true), false);
  const boughtEastZombie = resolveArmoryDoorCollision(east.x, east.z, 0.46, doors, true);
  assert.equal(boughtEastZombie.x, east.x);

  // Non-purchased South door: toggle allows player while blocking zombies until 30 hits break it
  assert.equal(toggleArmoryDoor(south), true);
  assert.equal(south.isOpen, true);
  const openPlayer = resolveArmoryDoorCollision(0, south.z, CONFIG.PLAYER_RADIUS, doors, false);
  assert.equal(openPlayer.z, south.z);
  const openZombie = resolveArmoryDoorCollision(0, south.z, 0.46, doors, true);
  assert.ok(Math.abs(openZombie.z - south.z) >= 0.45);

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
});

test('Armory doors wait 3 seconds without damage then repair health and re-seal when clear', () => {
  const doors = createInitialArmoryDoors();
  const south = doors[0];
  const east = doors[1];

  for (let i = 0; i < ARMORY_DOOR_CONFIG.maxHp; i++) {
    damageArmoryDoor(south, 1);
  }
  assert.equal(south.broken, true);

  stepArmoryDoors(doors, 2.5, [true, false, false]);
  assert.equal(south.hp, 0);
  assert.equal(south.broken, true);

  damageArmoryDoor(east, 5);
  stepArmoryDoors(doors, 2.5, [true, false, false]);
  assert.equal(east.hp, 25);
  damageArmoryDoor(east, 2);
  stepArmoryDoors(doors, 2.5, [true, false, false]);
  assert.equal(east.hp, 23);

  stepArmoryDoors(doors, 2.0, [true, false, false]);
  assert.equal(east.hp, ARMORY_DOOR_CONFIG.maxHp);
  assert.equal(south.hp, ARMORY_DOOR_CONFIG.maxHp);
  assert.equal(south.broken, true);

  stepArmoryDoors(doors, 0.1, [false, false, false]);
  assert.equal(south.broken, false);
  assert.equal(south.isOpen, false);
});

test('Expanded 16m×12m Armory steering routes outside zombies cleanly to all 3 doorways', () => {
  const doors = createInitialArmoryDoors();
  assert.equal(isInsideArmory(0, 0), true);
  assert.equal(isInsideArmory(CONFIG.PLAYER_SPAWN.x, CONFIG.PLAYER_SPAWN.z), true);
  assert.equal(isInsideArmory(0, 6.5), false);
  assert.equal(isInsideArmory(-9.0, 0), false);

  // Zombie on West flank outside Armory (x = -11, z = 2) targeting player inside steers toward South-West or North-West corner
  const westTarget = computeArmorySteerTarget(-11.0, 2.0, 0, 0, doors);
  assert.ok(westTarget.x < -8.0 && Math.abs(westTarget.z) > 6.0);

  // Blocking door checks right outside South (0, 5.95), East (8.45, -0.5), and North (0, -6.95)
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), 0);
  assert.equal(findBlockingArmoryDoor(8.45, -0.5, 0.52, doors), 1);
  assert.equal(findBlockingArmoryDoor(0, -6.95, 0.52, doors), 2);

  // Purchasing East door removes its blocking flag immediately
  doors[1].purchasedOpen = true;
  assert.equal(findBlockingArmoryDoor(8.45, -0.5, 0.52, doors), -1);

  // Breaking South door also clears blocking
  for (let i = 0; i < 30; i++) damageArmoryDoor(doors[0], 1);
  assert.equal(findBlockingArmoryDoor(0, 5.95, 0.52, doors), -1);
});
