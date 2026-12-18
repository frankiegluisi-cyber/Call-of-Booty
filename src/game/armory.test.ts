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

test('Exterior player spawn sits outside Armory and 20m×15m Armory steering routes across South door + East/North windows', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  assert.equal(isInsideArmory(0, 0), true);
  assert.equal(isInsideArmory(CONFIG.PLAYER_SPAWN.x, CONFIG.PLAYER_SPAWN.z), false);
  assert.equal(isInsideArmory(0, 7.5), false);
  assert.equal(isInsideArmory(-11.0, 0), false);

  // Zombie on West flank outside Armory (x = -12, z = 2) targeting player inside steers toward South-West or North-West corner
  const westTarget = computeArmorySteerTarget(-12.0, 2.0, 0, 0, doors, undefined, windows, 0);
  assert.ok(westTarget.x < -10.0 && Math.abs(westTarget.z) > 7.5);

  // Blocking door checks right outside South (0, 7.45), and window approach checks outside East (10.45, -0.5) and North (0, -8.45)
  assert.equal(findBlockingArmoryDoor(0, 7.45, 0.52, doors), 0);
  assert.equal(findApproachingArmoryWindow(10.45, -0.5, 0.52, windows), 0);
  assert.equal(findApproachingArmoryWindow(0, -8.45, 0.52, windows), 1);

  // Unlocking & opening South door removes its blocking flag immediately
  unlockArmoryDoor(doors[0]);
  assert.equal(findBlockingArmoryDoor(0, 7.45, 0.52, doors), -1);

  // Toggling South door closed makes it block again
  assert.equal(toggleArmoryDoor(doors[0]), true);
  assert.equal(findBlockingArmoryDoor(0, 7.45, 0.52, doors), 0);

  // Breaking South door also clears blocking
  for (let i = 0; i < 30; i++) damageArmoryDoor(doors[0], 1);
  assert.equal(findBlockingArmoryDoor(0, 7.45, 0.52, doors), -1);
});

test('Main South door stays open while player or Riot NPC crosses doorway, auto-closes after 1.1s delay, and supports manual E toggle', () => {
  const doors = createInitialArmoryDoors();
  const south = doors[0];
  let autoClosedCalls = 0;

  // Locked door never auto-closes or opens
  assert.equal(isArmoryDoorwayKeepOpenNeeded(south, 0, south.z), true);
  assert.equal(isArmoryDoorwayKeepOpenNeeded(south, 0, 12.0), false);

  unlockArmoryDoor(south);
  assert.equal(south.isOpen, true);

  // While player stands in doorway trigger plane, auto-close timer stays at 0
  for (let i = 0; i < 5; i++) {
    const keepOpen = [isArmoryDoorwayKeepOpenNeeded(south, 0, south.z + 0.4)];
    stepArmoryDoors(doors, 0.4, [false], keepOpen, () => {
      autoClosedCalls++;
    });
  }
  assert.equal(south.isOpen, true);
  assert.equal(south.autoCloseClearTimer, 0);
  assert.equal(autoClosedCalls, 0);

  // While player is inside Armory and a Riot Shield NPC is outside within 5.5m following through, door stays open
  const crossingRiotNpcs = [
    { lifecycle: 'active' as const, x: 0.4, z: 8.5, doorClearanceMode: true },
  ];
  assert.equal(isArmoryDoorwayKeepOpenNeeded(south, 0, 2.0, crossingRiotNpcs), true);
  stepArmoryDoors(doors, 1.5, [false], [true], () => {
    autoClosedCalls++;
  });
  assert.equal(south.isOpen, true);
  assert.equal(autoClosedCalls, 0);

  // Once both player & Riot NPCs are clear inside (or outside), door waits 1.1s then auto-closes smoothly
  const insideRiotNpcs = [
    { lifecycle: 'active' as const, x: -0.9, z: 3.5, doorClearanceMode: false },
  ];
  assert.equal(isArmoryDoorwayKeepOpenNeeded(south, 0, 2.0, insideRiotNpcs), false);

  stepArmoryDoors(doors, 0.9, [false], [false], () => {
    autoClosedCalls++;
  });
  assert.equal(south.isOpen, true);
  assert.equal(autoClosedCalls, 0);

  stepArmoryDoors(doors, 0.3, [false], [false], () => {
    autoClosedCalls++;
  });
  assert.equal(south.isOpen, false);
  assert.equal(autoClosedCalls, 1);

  // Smooth 0.45s cubic swing closes currentAngle back to 0 cleanly
  for (let i = 0; i < 6; i++) {
    stepArmoryDoors(doors, 0.1, [false], [false]);
  }
  assert.equal(south.openProgress, 0);
  assert.equal(south.currentAngle, 0);

  // Manual E toggle still opens & closes cleanly
  assert.equal(toggleArmoryDoor(south), true);
  assert.equal(south.isOpen, true);
  assert.equal(toggleArmoryDoor(south), true);
  assert.equal(south.isOpen, false);
});

test('Exterior zombies ignore South Armory door (even when open) and balance cleanly across East & North windows', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  const out = { x: 0, z: 0 };

  // Even when South door is unlocked & open, exterior zombie directly in front of South door steers away around corner to East or North window
  unlockArmoryDoor(doors[0]);
  assert.equal(doors[0].isOpen, true);

  computeArmorySteerTarget(0, 7.6, 0, 0, doors, out, windows, 0); // parity 0 -> East window corner
  assert.ok(out.x > 9.0 && out.z > 7.0, `Expected SE corner steer toward East window, got (${out.x}, ${out.z})`);

  computeArmorySteerTarget(0, 7.6, 0, 0, doors, out, windows, 1); // parity 1 -> North window corner
  assert.ok(Math.abs(out.x) > 9.0 && out.z > 7.0, `Expected outer corner steer away from South door, got (${out.x}, ${out.z})`);

  // Far-south courtyard spawns split evenly: even indices target East side, odd indices target North side
  let eastCount = 0;
  let northCount = 0;
  for (let idx = 0; idx < 10; idx++) {
    computeArmorySteerTarget(0, 20.5, 0, 0, doors, out, windows, idx);
    if (out.x > 0 && idx % 2 === 0) eastCount++;
    else northCount++;
  }
  assert.equal(eastCount, 5);
  assert.equal(northCount, 5);
});


