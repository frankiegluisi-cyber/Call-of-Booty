import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from './config';
import {
  createInitialArmoryDoors,
  createInitialArmoryWindows,
  isInsideArmory,
  unlockArmoryDoor,
} from './armory';
import {
  clampMercenaryInsideArmory,
  createInitialMercenaryState,
  hasMercenaryLineOfSight,
  MERCENARY_CONFIG,
  MercenaryShotEvent,
  stepMercenaryAi,
} from './mercenary';
import { awardDoubloons, createInitialGameState, tryHireMercenary } from './state';

test('Mercenary hiring costs 1,500 Doubloons and enforces single active companion limit', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  assert.equal(state.mercenaryHired, false);
  assert.equal(tryHireMercenary(state), 'insufficient');

  awardDoubloons(state, 2000);
  assert.equal(tryHireMercenary(state), 'hired');
  assert.equal(state.doubloons, 500);
  assert.equal(state.mercenaryHired, true);

  // Max 1 active Mercenary
  assert.equal(tryHireMercenary(state), 'already');
  assert.equal(state.doubloons, 500);
});

test('Mercenary containment clamp keeps NPC strictly inside Armory even across open doorways', () => {
  const clampedSouth = clampMercenaryInsideArmory(0, 8.5, MERCENARY_CONFIG.radius);
  assert.equal(isInsideArmory(clampedSouth.x, clampedSouth.z), true);
  assert.ok(clampedSouth.z <= CONFIG.ARMORY_INTERIOR.maxZ - MERCENARY_CONFIG.armoryMargin + 0.001);

  const clampedEast = clampMercenaryInsideArmory(12.0, -0.5, MERCENARY_CONFIG.radius);
  assert.equal(isInsideArmory(clampedEast.x, clampedEast.z), true);
  assert.ok(clampedEast.x <= CONFIG.ARMORY_INTERIOR.maxX - MERCENARY_CONFIG.armoryMargin + 0.001);

  // Clears interior Mercenary desk AABB (x: 3.65..4.75, z: -6.05..-5.15)
  const clampedDesk = clampMercenaryInsideArmory(4.2, -5.6, MERCENARY_CONFIG.radius);
  assert.equal(isInsideArmory(clampedDesk.x, clampedDesk.z), true);
  assert.ok(
    clampedDesk.x < 3.65 || clampedDesk.x > 4.75 || clampedDesk.z < -6.05 || clampedDesk.z > -5.15
  );
});

test('Mercenary LOS respects solid Armory walls and fires through open doors or window cutouts', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();

  // Solid East wall section at z = -3.5 blocks LOS from (0, 1.48, -3.5) to (12, 1.35, -3.5)
  assert.equal(
    hasMercenaryLineOfSight(0, 1.48, -3.5, 12, 1.35, -3.5, false, doors, 50, windows),
    false
  );

  // South-West Armory window cutout (x: -7.4..-2.6, sillY: 1.15, lintelY: 2.35) allows clear eye-height LOS
  assert.equal(
    hasMercenaryLineOfSight(-5.0, 1.48, 5.75, -5.0, 1.54, 14.0, false, doors, 50, windows),
    true
  );

  // East boarded window (sill 0.95..2.15) blocks low floor shot (y=0.65) while allowing eye-height shot (y=1.48)
  assert.equal(
    hasMercenaryLineOfSight(5.0, 0.65, -0.5, 12.0, 0.65, -0.5, false, doors, 50, windows),
    false
  );
  assert.equal(
    hasMercenaryLineOfSight(5.0, 1.48, -0.5, 12.0, 1.48, -0.5, false, doors, 50, windows),
    true
  );

  // South door closed lower slab blocks low shot (y=0.65); opening South door clears it
  assert.equal(
    hasMercenaryLineOfSight(0, 0.65, 3.0, 0, 0.65, 10.0, false, doors, 50, windows),
    false
  );
  unlockArmoryDoor(doors[0]);
  assert.equal(
    hasMercenaryLineOfSight(0, 0.65, 3.0, 0, 0.65, 10.0, false, doors, 50, windows),
    true
  );
});

test('Mercenary switches between Guard Mode (carbine) and Sniper Support Mode (5-round mag + reload)', () => {
  const doors = createInitialArmoryDoors();
  const merc = createInitialMercenaryState();
  merc.active = true;
  merc.mode = 'guard';
  merc.x = -5.0;
  merc.z = 5.75; // Positioned inside SW Armory window
  merc.fireCooldown = 0;

  // Player inside Armory -> Guard Mode
  const shots: MercenaryShotEvent[] = [];
  stepMercenaryAi(
    merc,
    1 / 15,
    0,
    0,
    false,
    doors,
    [{ index: 0, active: true, isDying: false, x: -5.0, z: 12.5, targetDoorIndex: -1 }],
    (ev) => shots.push(ev)
  );
  assert.equal(merc.mode, 'guard');
  assert.equal(shots.length, 1);
  assert.equal(shots[0].mode, 'guard');

  // Player outside in South Courtyard & zombies not inside/bashing doors -> Sniper Support Mode
  merc.fireCooldown = 0;
  shots.length = 0;
  const outsideZombies = [
    { index: 2, active: true, isDying: false, x: -4.2, z: 12.5, targetDoorIndex: -1 },
  ];
  for (let round = 0; round < MERCENARY_CONFIG.sniperMagSize; round++) {
    merc.fireCooldown = 0;
    stepMercenaryAi(merc, 1 / 15, -3.5, 14.0, false, doors, outsideZombies, (ev) =>
      shots.push(ev)
    );
  }
  assert.equal(merc.mode, 'sniper');
  assert.equal(shots.length, MERCENARY_CONFIG.sniperMagSize);
  assert.equal(shots[0].mode, 'sniper');
  // Emptying 5-round Sniper magazine triggers 2.6s reload pause
  assert.equal(merc.mag, 0);
  assert.ok(merc.reloadTimer > 2.4 && merc.reloadTimer <= MERCENARY_CONFIG.sniperReloadTime);

  // While reloading, cannot fire even if fireCooldown is 0
  merc.fireCooldown = 0;
  stepMercenaryAi(merc, 0.5, -3.5, 14.0, false, doors, outsideZombies, (ev) =>
    shots.push(ev)
  );
  assert.equal(shots.length, MERCENARY_CONFIG.sniperMagSize);
});
