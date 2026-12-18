import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CONFIG } from './config';
import {
  ARMORY_WINDOW_CONFIG,
  ArmoryDoorSystem,
  createInitialArmoryDoors,
  createInitialArmoryWindows,
  createPlayerWindowRepairState,
  damageArmoryWindowBoard,
  isInsideArmory,
  stepPlayerWindowRepair,
} from './armory';
import { BarricadeSystem } from './barricades';
import { ObjectPools, RombieEntity } from './pools';
import { RombieAI } from './ai';
import { createHitResult, HitboxTarget, raycastArmoryWindows, raycastRombiesPiercing } from './hitboxes';
import {
  createInitialMercenaryState,
  MERC_REPAIR_AWARDS_POINTS,
  MERC_WINDOW_REPAIR_S,
  stepMercenaryAi,
} from './mercenary';

function makeTestRombie(index: number, x: number, z: number): {
  entity: RombieEntity;
  hitbox: HitboxTarget;
} {
  const mat = new THREE.MeshLambertMaterial({ color: 0x3b4d36 });
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const armL = new THREE.Mesh();
  const armR = new THREE.Mesh();
  const headGroup = new THREE.Group();
  const torsoHitbox = new THREE.Mesh();
  const headHitbox = new THREE.Mesh();
  const eyesMesh = new THREE.Mesh();

  const entity: RombieEntity = {
    index,
    active: true,
    archetype: 'deckhand',
    rig: {
      root,
      bodyPivot,
      headGroup,
      torsoHitbox,
      headHitbox,
      eyesMesh,
      armL,
      armR,
      flashMaterial: mat,
      baseSkinColor: 0x627c5e,
      baseCoatColor: 0x3b4d36,
    },
    hp: 95,
    maxHp: 95,
    speed: 2.0,
    attackDamage: 18,
    x,
    z,
    targetVx: 0,
    targetVz: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    gaitPhase: 0,
    hitFlashTimer: 0,
    attackCooldown: 0,
    windupTimer: 0,
    isWindingUp: false,
    attackState: 'chase',
    attackStateTimer: 0,
    attackHitApplied: false,
    targetBarricadeIndex: -1,
    targetDoorIndex: -1,
    targetWindowIndex: -1,
    targetRiotIndex: -1,
    windowRipTimer: 0,
    isVaultingWindow: false,
    vaultTimer: 0,
    vaultDuration: CONFIG.WINDOW_VAULT_DURATION_S,
    vaultStartX: 0,
    vaultStartZ: 0,
    vaultEndX: 0,
    vaultEndZ: 0,
    dyingTimer: 0,
    isDying: false,
    flankSign: 1,
    staggerTimer: 0,
    staggerPitch: 0,
    staggerRoll: 0,
    stunTimer: 0,
    headPopped: false,
    stuckTimer: 0,
    lastCheckX: x,
    lastCheckZ: z,
    unstuckCheckAccum: 0,
  };

  const hitbox: HitboxTarget = {
    id: index,
    active: true,
    x,
    y: 0,
    z,
    scale: 1,
  };

  return { entity, hitbox };
}

test('Zombies rip 6 window boards at WINDOW_BOARD_RIP_S cadence, vault through 0.95m sill, remain killable mid-vault, and chase inside', () => {
  const scene = new THREE.Scene();
  const armory = new ArmoryDoorSystem(scene);
  const barricades = new BarricadeSystem(scene, 6);
  const ai = new RombieAI();

  const eastWin = armory.windows[0];
  assert.equal(eastWin.label, 'East');
  assert.equal(eastWin.boardsRemaining, 6);

  const { entity: r, hitbox } = makeTestRombie(0, eastWin.exteriorX, eastWin.exteriorZ);
  const mockPools = {
    rombies: [r],
    hitboxTargets: [hitbox],
    shadowInstanced: { instanceMatrix: { needsUpdate: false } },
    syncAllShadows: () => {},
    updateShadowInstance: () => {},
    releaseRombie: () => {
      r.active = false;
    },
  } as unknown as ObjectPools;

  // Player inside Armory center; zombie starts at exterior East window node
  const playerX = 0;
  const playerZ = -0.5;

  let rippedCallbacks = 0;
  const callbacks = {
    onPlayerHit: () => {},
    onRombieWindup: () => {},
    onRombieDespawn: () => {},
    onWindowBoardRipped: () => {
      rippedCallbacks++;
    },
  };

  // Step 5.5s -> should rip ~4 boards (1 per 1.25s) and stay outside while boards remain
  const dt = 1 / 60;
  for (let step = 0; step < Math.round(5.5 / dt); step++) {
    ai.update(dt, mockPools, playerX, playerZ, false, step * dt, barricades, armory, callbacks);
  }
  assert.ok(eastWin.boardsRemaining >= 1 && eastWin.boardsRemaining <= 2);
  assert.ok(rippedCallbacks >= 4);
  assert.equal(r.isVaultingWindow, false);
  assert.equal(isInsideArmory(r.x, r.z), false);

  // Finish ripping remaining boards until boardsRemaining hits 0 and vault starts
  let midVaultTested = false;
  for (let step = 0; step < 300; step++) {
    ai.update(dt, mockPools, playerX, playerZ, false, 6 + step * dt, barricades, armory, callbacks);
    if (r.isVaultingWindow && r.rig.root.position.y > 0.35 && !midVaultTested) {
      midVaultTested = true;
      // Mid-vault zombie hitbox is elevated with hop arc and targetable via piercing raycast
      assert.ok(hitbox.y > 0.35);
      const hitRes = [createHitResult()];
      const count = raycastRombiesPiercing(
        new THREE.Vector3(playerX, hitbox.y + 1.1, playerZ),
        new THREE.Vector3(r.x - playerX, 0, r.z - playerZ).normalize(),
        mockPools.hitboxTargets,
        mockPools.hitboxTargets.length,
        15,
        1,
        hitRes
      );
      assert.equal(count, 1);
      assert.equal(hitRes[0].targetIndex, r.index);
    }
    if (!r.isVaultingWindow && isInsideArmory(r.x, r.z)) break;
  }

  assert.equal(eastWin.boardsRemaining, 0);
  assert.equal(midVaultTested, true);
  assert.equal(r.isVaultingWindow, false);
  assert.equal(isInsideArmory(r.x, r.z), true);

  // Bullets shoot freely through the window opening whether 6 boards or 0 boards remain
  const winBlockDist = raycastArmoryWindows(
    new THREE.Vector3(5.0, 1.45, -0.5),
    new THREE.Vector3(1, 0, 0),
    20,
    armory.windows
  );
  assert.equal(winBlockDist, 20);

  // Armory reset restores 6/6 boards cleanly
  armory.reset();
  assert.equal(armory.windows[0].boardsRemaining, 6);
  assert.equal(armory.windows[1].boardsRemaining, 6);
});

test('Player Hold-E window repair restores boards at 0.65s cadence, caps at 6/6, pays +10 up to wave cap, and pauses on release/sprint', () => {
  const windows = createInitialArmoryWindows();
  const northWin = windows[1];
  for (let i = 0; i < 6; i++) damageArmoryWindowBoard(northWin);
  assert.equal(northWin.boardsRemaining, 0);

  const repairState = createPlayerWindowRepairState();

  // Releasing E, sprinting, or standing outside resets progress cleanly without repairing
  const pausedRelease = stepPlayerWindowRepair(
    repairState,
    0.5,
    northWin.interiorX,
    northWin.interiorZ,
    false,
    false,
    false,
    windows
  );
  assert.equal(pausedRelease.repaired, false);
  assert.equal(repairState.repairTimer, 0);

  const pausedSprint = stepPlayerWindowRepair(
    repairState,
    0.7,
    northWin.interiorX,
    northWin.interiorZ,
    true,
    true,
    false,
    windows
  );
  assert.equal(pausedSprint.repaired, false);
  assert.equal(northWin.boardsRemaining, 0);

  const pausedOutside = stepPlayerWindowRepair(
    repairState,
    0.7,
    northWin.exteriorX,
    northWin.exteriorZ,
    true,
    false,
    false,
    windows
  );
  assert.equal(pausedOutside.repaired, false);
  assert.equal(northWin.boardsRemaining, 0);

  // Hold E inside range repairs 1 board per 0.65s up to 6/6, paying +10 Doubloons each
  let totalPoints = 0;
  let totalRepaired = 0;
  for (let i = 0; i < 10; i++) {
    const res = stepPlayerWindowRepair(
      repairState,
      ARMORY_WINDOW_CONFIG.playerRepairIntervalS,
      northWin.interiorX,
      northWin.interiorZ,
      true,
      false,
      false,
      windows
    );
    if (res.repaired) {
      totalRepaired++;
      totalPoints += res.awardedPoints;
    }
  }
  assert.equal(northWin.boardsRemaining, 6);
  assert.equal(totalRepaired, 6);
  assert.equal(totalPoints, 6 * CONFIG.WINDOW_REPAIR_POINTS);

  // Wave cap prevents infinite board farming beyond WINDOW_REPAIR_MAX_PAID_BOARDS_PER_WAVE
  for (let i = 0; i < 6; i++) damageArmoryWindowBoard(northWin);
  for (let i = 0; i < 6; i++) damageArmoryWindowBoard(windows[0]);
  let secondWavePoints = 0;
  for (let i = 0; i < 8; i++) {
    const res = stepPlayerWindowRepair(
      repairState,
      ARMORY_WINDOW_CONFIG.playerRepairIntervalS,
      northWin.interiorX,
      northWin.interiorZ,
      true,
      false,
      false,
      windows
    );
    secondWavePoints += res.awardedPoints;
  }
  assert.equal(
    totalPoints + secondWavePoints,
    CONFIG.WINDOW_REPAIR_MAX_PAID_BOARDS_PER_WAVE * CONFIG.WINDOW_REPAIR_POINTS
  );
});

test('Mercenary prioritizes shooting inside/near/LOS threats first and only repairs windows when clear at slower 2.0s rate', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  const merc = createInitialMercenaryState();
  merc.active = true;
  merc.mode = 'guard';
  merc.x = 4.0;
  merc.z = -1.0;
  merc.fireCooldown = 0;

  // Damage East window down to 2/6 boards
  for (let i = 0; i < 4; i++) damageArmoryWindowBoard(windows[0]);
  assert.equal(windows[0].boardsRemaining, 2);

  const shots: number[] = [];
  let mercRepairs = 0;

  // 1. Zombie near East window (within 8m) -> Merc stays in Guard mode and shoots, NEVER repairs
  const nearWinZombies = [
    { index: 0, active: true, isDying: false, x: 11.5, z: -0.5, targetDoorIndex: -1 },
  ];
  for (let t = 0; t < 35; t++) {
    stepMercenaryAi(
      merc,
      1 / 15,
      0,
      0,
      false,
      doors,
      nearWinZombies,
      () => shots.push(1),
      windows,
      () => {
        mercRepairs++;
      }
    );
  }
  assert.equal(merc.mode, 'guard');
  assert.ok(shots.length >= 1);
  assert.equal(mercRepairs, 0);
  assert.equal(windows[0].boardsRemaining, 2);

  // 2. No zombies near windows or in LOS (distant/between-wave breather) -> Merc switches to 'repair'
  const outOfRangeZombies = [
    { index: 1, active: true, isDying: false, x: 42.0, z: 0, targetDoorIndex: -1 },
  ];
  for (let t = 0; t < 55; t++) {
    stepMercenaryAi(
      merc,
      1 / 15,
      0,
      0,
      false,
      doors,
      outOfRangeZombies,
      () => {},
      windows,
      () => {
        mercRepairs++;
      }
    );
    merc.x += merc.vx * (1 / 15);
    merc.z += merc.vz * (1 / 15);
  }
  assert.equal(merc.mode, 'repair');
  assert.ok(MERC_WINDOW_REPAIR_S > ARMORY_WINDOW_CONFIG.playerRepairIntervalS);
  assert.equal(MERC_REPAIR_AWARDS_POINTS, false);
  assert.ok(mercRepairs >= 1);
  assert.ok(windows[0].boardsRemaining >= 3);

  // 3. New threat enters South courtyard LOS -> Merc immediately aborts repair back to Guard combat!
  const boardsBeforeCombat = windows[0].boardsRemaining;
  stepMercenaryAi(
    merc,
    1 / 15,
    0,
    0,
    false,
    doors,
    [{ index: 2, active: true, isDying: false, x: 0, z: 11.0, targetDoorIndex: -1 }],
    () => {},
    windows,
    () => {
      mercRepairs++;
    }
  );
  assert.equal(merc.mode, 'guard');
  assert.equal(merc.repairTimer, 0);
  assert.equal(windows[0].boardsRemaining, boardsBeforeCombat);
});

test('RombieAI never targets, stops at, or bashes South Armory door (locked, closed, or open) and routes to windows', () => {
  const scene = new THREE.Scene();
  const armory = new ArmoryDoorSystem(scene);
  const barricades = new BarricadeSystem(scene, 6);
  const ai = new RombieAI();

  const southDoor = armory.doors[0];
  const { entity: rLocked, hitbox: hLocked } = makeTestRombie(0, 0.2, southDoor.z + 0.8);
  const { entity: rOpen, hitbox: hOpen } = makeTestRombie(1, -0.2, southDoor.z + 0.8);

  const mockPools = {
    rombies: [rLocked, rOpen],
    hitboxTargets: [hLocked, hOpen],
    shadowInstanced: { instanceMatrix: { needsUpdate: false } },
    syncAllShadows: () => {},
    updateShadowInstance: () => {},
    releaseRombie: () => {},
  } as unknown as ObjectPools;

  let doorHits = 0;
  let playerHits = 0;
  const callbacks = {
    onPlayerHit: () => {
      playerHits++;
    },
    onRombieWindup: () => {},
    onRombieDespawn: () => {},
    onDoorHit: () => {
      doorHits++;
    },
  };

  // Run 2s with South door locked/closed -> 0 door hits, 0 door targeting, zombies steer outward away from South door
  const dt = 1 / 60;
  for (let step = 0; step < 120; step++) {
    ai.update(dt, mockPools, 0, 2.0, false, step * dt, barricades, armory, callbacks);
    assert.equal(rLocked.targetDoorIndex, -1);
    assert.equal(rOpen.targetDoorIndex, -1);
  }
  assert.equal(doorHits, 0);
  assert.equal(playerHits, 0);
  assert.equal(southDoor.hp, southDoor.maxHp);
  assert.ok(Math.abs(rLocked.x) > 1.5, `Expected rLocked to steer clear around corner, got x=${rLocked.x}`);
  assert.ok(Math.abs(rOpen.x) > 1.5, `Expected rOpen to steer clear around corner, got x=${rOpen.x}`);

  // Unlock and open South door -> exterior zombies still route to East/North windows instead of South doorway
  armory.doors[0].unlocked = true;
  armory.doors[0].isOpen = true;
  rLocked.x = 0.2;
  rLocked.z = southDoor.z + 1.0;
  rOpen.x = -0.2;
  rOpen.z = southDoor.z + 1.0;
  for (let step = 0; step < 90; step++) {
    ai.update(dt, mockPools, 0, 2.0, false, 3 + step * dt, barricades, armory, callbacks);
    assert.equal(rLocked.targetDoorIndex, -1);
    assert.equal(rOpen.targetDoorIndex, -1);
  }
  assert.equal(doorHits, 0);
  assert.equal(playerHits, 0);
  assert.equal(isInsideArmory(rLocked.x, rLocked.z), false);
  assert.equal(isInsideArmory(rOpen.x, rOpen.z), false);
});

