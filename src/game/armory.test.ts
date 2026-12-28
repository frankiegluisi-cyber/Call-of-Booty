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
  isArmoryDoorwayKeepOpenNeeded,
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

test('West & East Armory exit doors enforce locked blocking, unlock on buy, toggle, and break after 30 hits; 6 boarded windows span Armory + Rooms A & B', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  assert.equal(doors.length, 2);
  assert.equal(doors[0].label, 'West');
  assert.equal(doors[0].targetRoom, 'powder_magazine');
  assert.equal(doors[0].cost, 750);
  assert.equal(doors[1].label, 'East');
  assert.equal(doors[1].targetRoom, 'harbor_morgue');
  assert.equal(doors[1].cost, 750);

  assert.equal(windows.length, 6);
  assert.equal(windows[0].label, 'South');
  assert.equal(windows[0].room, 'armory');
  assert.equal(windows[1].label, 'North');
  assert.equal(windows[1].room, 'armory');
  assert.equal(windows[2].room, 'powder_magazine');
  assert.equal(windows[3].room, 'powder_magazine');
  assert.equal(windows[4].room, 'harbor_morgue');
  assert.equal(windows[5].room, 'harbor_morgue');

  const west = doors[0];
  const southWin = windows[0];

  // Locked door cannot toggle until unlocked
  assert.equal(west.unlocked, false);
  assert.equal(toggleArmoryDoor(west), false);

  // Closed intact West door (x = -9.775, z = 3.0) blocks both player and zombies
  const closedPlayer = resolveArmoryDoorCollision(west.x, west.z, CONFIG.PLAYER_RADIUS, doors, false);
  assert.ok(Math.abs(closedPlayer.x - west.x) >= CONFIG.PLAYER_RADIUS);
  const closedZombie = resolveArmoryDoorCollision(west.x, west.z, 0.46, doors, true);
  assert.ok(Math.abs(closedZombie.x - west.x) >= 0.45);

  // Window sills block player and non-vaulting zombies along Armory South window
  const blockedAtSouthWin = resolveArmoryWindowCollision(southWin.x, southWin.z, 0.46, windows, false);
  assert.ok(Math.abs(blockedAtSouthWin.z - southWin.z) >= 0.45);
  // Vaulting zombies ignore sill AABB during climb-through
  const vaultSouthWin = resolveArmoryWindowCollision(southWin.x, southWin.z, 0.46, windows, true);
  assert.equal(vaultSouthWin.z, southWin.z);

  // Purchasing West door unlocks it and swings it open for BOTH player and zombies
  unlockArmoryDoor(west);
  assert.equal(west.unlocked, true);
  assert.equal(west.isOpen, true);
  assert.equal(isDoorBlockingActor(west, false), false);
  assert.equal(isDoorBlockingActor(west, true), false);
  const boughtWestZombie = resolveArmoryDoorCollision(west.x, west.z, 0.46, doors, true);
  assert.equal(boughtWestZombie.x, west.x);

  // Unlocked West door can be toggled closed (blocking both) and reopened freely
  assert.equal(toggleArmoryDoor(west), true);
  assert.equal(west.isOpen, false);
  assert.equal(isDoorBlockingActor(west, false), true);
  assert.equal(isDoorBlockingActor(west, true), true);
  assert.equal(toggleArmoryDoor(west), true);
  assert.equal(west.isOpen, true);

  // Closed West door breaks after 30 consecutive hits and lets zombies pass
  assert.equal(toggleArmoryDoor(west), true);
  for (let i = 0; i < 29; i++) {
    assert.equal(damageArmoryDoor(west, 1), false);
    assert.equal(west.broken, false);
  }
  assert.equal(west.hp, 1);
  assert.equal(damageArmoryDoor(west, 1), true);
  assert.equal(west.hp, 0);
  assert.equal(west.broken, true);
  assert.equal(toggleArmoryDoor(west), false);

  const brokenZombie = resolveArmoryDoorCollision(west.x, west.z, 0.46, doors, true);
  assert.equal(brokenZombie.x, west.x);

  // Boarded window starts with 6 boards, strips down to 0, and repairs cleanly up to 6
  assert.equal(southWin.boardsRemaining, ARMORY_WINDOW_CONFIG.maxBoards);
  for (let b = 0; b < 6; b++) {
    assert.equal(damageArmoryWindowBoard(southWin), true);
  }
  assert.equal(southWin.boardsRemaining, 0);
  assert.equal(damageArmoryWindowBoard(southWin), false);
  assert.equal(repairArmoryWindowBoard(southWin), true);
  assert.equal(southWin.boardsRemaining, 1);
});

test('Armory door waits 3 seconds without damage then repairs health and re-seals when clear', () => {
  const doors = createInitialArmoryDoors();
  const west = doors[0];

  for (let i = 0; i < ARMORY_DOOR_CONFIG.maxHp; i++) {
    damageArmoryDoor(west, 1);
  }
  assert.equal(west.broken, true);

  stepArmoryDoors(doors, 2.5, [true, false]);
  assert.equal(west.hp, 0);
  assert.equal(west.broken, true);

  stepArmoryDoors(doors, 3.0, [true, false]);
  assert.equal(west.hp, ARMORY_DOOR_CONFIG.maxHp);
  assert.equal(west.broken, true);

  stepArmoryDoors(doors, 0.1, [false, false]);
  assert.equal(west.broken, false);
  assert.equal(west.isOpen, false);
});

test('Player spawns inside Armory and steering routes across Armory, Room A (Powder Magazine), and Room B (Harbor Morgue)', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  assert.equal(isInsideArmory(0, 0), true);
  assert.equal(isInsideArmory(CONFIG.PLAYER_SPAWN.x, CONFIG.PLAYER_SPAWN.z), true);
  assert.equal(isInsideArmory(0, 7.5), false);
  assert.equal(isInsideArmory(-11.0, 0), false);

  // Exterior zombie on West flank (-26, 2) targeting player inside Armory routes cleanly toward Armory South/North windows
  const westFlankTarget = computeArmorySteerTarget(-26.0, 2.0, 0, 1.5, doors, undefined, windows, 0);
  assert.ok(Math.abs(westFlankTarget.z) >= 7.0);

  // Blocking door checks adjacent to West door (-10.45, 3.0) and East door (10.45, -0.5)
  assert.equal(findBlockingArmoryDoor(-10.45, 3.0, 0.52, doors), 0);
  assert.equal(findBlockingArmoryDoor(10.45, -0.5, 0.52, doors), 1);

  // Window approach checks outside Armory South (0, 7.45), Armory North (0, -8.45), Room A West (-24.45, 0), Room B East (24.45, 0)
  assert.equal(findApproachingArmoryWindow(0, 7.45, 0.52, windows), 0);
  assert.equal(findApproachingArmoryWindow(0, -8.45, 0.52, windows), 1);
  assert.equal(findApproachingArmoryWindow(-24.45, 0, 0.52, windows), 2);
  assert.equal(findApproachingArmoryWindow(24.45, 0, 0.52, windows), 4);

  // Unlocking & opening West door removes its blocking flag and routes Armory <-> Room A zombies straight through West doorway
  unlockArmoryDoor(doors[0]);
  assert.equal(findBlockingArmoryDoor(-10.45, 3.0, 0.52, doors), -1);
  const crossIntoRoomA = computeArmorySteerTarget(-5.0, 3.0, -16.0, 0, doors, undefined, windows, 0);
  assert.ok(crossIntoRoomA.x < doors[0].x && Math.abs(crossIntoRoomA.z - doors[0].z) < 0.05);

  // Unlocking East door routes Harbor Morgue -> Armory zombies cleanly through East doorway
  unlockArmoryDoor(doors[1]);
  const crossFromRoomB = computeArmorySteerTarget(14.0, -0.5, 0, 1.5, doors, undefined, windows, 0);
  assert.ok(crossFromRoomB.x < doors[1].x && Math.abs(crossFromRoomB.z - doors[1].z) < 0.05);

  // Toggling West door closed makes it block again, breaking clears blocking
  assert.equal(toggleArmoryDoor(doors[0]), true);
  assert.equal(findBlockingArmoryDoor(-10.45, 3.0, 0.52, doors), 0);
  for (let i = 0; i < 30; i++) damageArmoryDoor(doors[0], 1);
  assert.equal(findBlockingArmoryDoor(-10.45, 3.0, 0.52, doors), -1);
});

test('West exit door stays open while player or Riot NPC crosses doorway, auto-closes after 1.1s delay, and supports manual E toggle', () => {
  const doors = createInitialArmoryDoors();
  const west = doors[0];
  let autoClosedCalls = 0;

  // Player standing in doorway trigger plane keeps it open; far inside Armory does not
  assert.equal(isArmoryDoorwayKeepOpenNeeded(west, west.x, west.z), true);
  assert.equal(isArmoryDoorwayKeepOpenNeeded(west, 0, 1.5), false);

  unlockArmoryDoor(west);
  assert.equal(west.isOpen, true);

  // While player stands in doorway trigger plane, auto-close timer stays at 0
  for (let i = 0; i < 5; i++) {
    const keepOpen = [isArmoryDoorwayKeepOpenNeeded(west, west.x + 0.4, west.z), false];
    stepArmoryDoors(doors, 0.4, [false, false], keepOpen, () => {
      autoClosedCalls++;
    });
  }
  assert.equal(west.isOpen, true);
  assert.equal(west.autoCloseClearTimer, 0);
  assert.equal(autoClosedCalls, 0);

  // While player is inside Armory and a Riot Shield NPC is in Room A within 5.5m following through, door stays open
  const crossingRiotNpcs = [
    { lifecycle: 'active' as const, x: west.x - 1.8, z: west.z, doorClearanceMode: true },
  ];
  assert.equal(isArmoryDoorwayKeepOpenNeeded(west, west.x + 2.5, west.z, crossingRiotNpcs), true);
  stepArmoryDoors(doors, 1.5, [false, false], [true, false], () => {
    autoClosedCalls++;
  });
  assert.equal(west.isOpen, true);
  assert.equal(autoClosedCalls, 0);

  // Once both player & Riot NPCs are clear inside Armory, door waits 1.1s then auto-closes smoothly
  const insideRiotNpcs = [
    { lifecycle: 'active' as const, x: -3.0, z: 2.0, doorClearanceMode: false },
  ];
  assert.equal(isArmoryDoorwayKeepOpenNeeded(west, 0, 1.5, insideRiotNpcs), false);

  stepArmoryDoors(doors, 0.9, [false, false], [false, false], () => {
    autoClosedCalls++;
  });
  assert.equal(west.isOpen, true);
  assert.equal(autoClosedCalls, 0);

  stepArmoryDoors(doors, 0.3, [false, false], [false, false], () => {
    autoClosedCalls++;
  });
  assert.equal(west.isOpen, false);
  assert.equal(autoClosedCalls, 1);

  // Smooth 0.45s cubic swing closes currentAngle back to 0 cleanly
  for (let i = 0; i < 6; i++) {
    stepArmoryDoors(doors, 0.1, [false, false], [false, false]);
  }
  assert.equal(west.openProgress, 0);
  assert.equal(west.currentAngle, 0);

  // Manual E toggle still opens & closes cleanly
  assert.equal(toggleArmoryDoor(west), true);
  assert.equal(west.isOpen, true);
  assert.equal(toggleArmoryDoor(west), true);
  assert.equal(west.isOpen, false);
});

test('Exterior zombies balance cleanly across Armory South & North windows and target Room A / Room B windows when player enters side rooms', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  const out = { x: 0, z: 0 };

  // Exterior zombies targeting player inside Armory split evenly between Armory South (slot 0) and Armory North (slot 1)
  let southCount = 0;
  let northCount = 0;
  for (let idx = 0; idx < 10; idx++) {
    computeArmorySteerTarget(26.5, 0, 0, 1.5, doors, out, windows, idx);
    if (out.z > 0) southCount++;
    else northCount++;
  }
  assert.equal(southCount, 5);
  assert.equal(northCount, 5);

  // Exterior zombie outside Room A West window targets Room A's West window when player is in Powder Magazine
  computeArmorySteerTarget(-26.5, 0, -15.0, 0, doors, out, windows, 0);
  assert.ok(Math.abs(out.x - windows[2].exteriorX) < 0.05 && Math.abs(out.z - windows[2].exteriorZ) < 0.05);

  // Exterior zombie outside Room B East window targets Room B's East window when player is in Harbor Morgue
  computeArmorySteerTarget(26.5, 0, 15.0, 0, doors, out, windows, 0);
  assert.ok(Math.abs(out.x - windows[4].exteriorX) < 0.05 && Math.abs(out.z - windows[4].exteriorZ) < 0.05);
});


