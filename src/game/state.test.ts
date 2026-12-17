import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDamageToPlayer,
  awardDoubloons,
  buildHudSnapshot,
  calculateHitReward,
  calculateShotDamage,
  calculateWaveConfig,
  computeTouchLookDelta,
  computeVirtualJoystick,
  createInitialGameState,
  createOpenTouchGestureState,
  finishWeaponReload,
  handleOpenTouchDown,
  handleOpenTouchHoldTimer,
  handleOpenTouchMove,
  handleOpenTouchUp,
  hudSnapshotsEqual,
  resolveArenaMovement,
  startWeaponReload,
  tryBuyIronKraken,
  tryBuySmgOrAmmo,
  tryUnlockPier,
} from './state';
import { CONFIG, WEAPONS } from './config';

test('headshot damage applies 2.5x multiplier and rewards match spec', () => {
  assert.equal(calculateShotDamage(38, false), 38);
  assert.equal(calculateShotDamage(38, true), Math.round(38 * 2.5));
  assert.equal(calculateHitReward(false, false), 10);
  assert.equal(calculateHitReward(true, false), 60);
  assert.equal(calculateHitReward(true, true), 100);
});

test('High Tide wave scaling increases count and speed monotonically', () => {
  const w1 = calculateWaveConfig(1);
  const w3 = calculateWaveConfig(3);
  const w6 = calculateWaveConfig(6);

  assert.ok(w3.totalRombies > w1.totalRombies);
  assert.ok(w6.totalRombies > w3.totalRombies);
  assert.ok(w3.speedMultiplier > w1.speedMultiplier);
  assert.ok(w6.speedMultiplier > w3.speedMultiplier);
  assert.equal(w1.bruteChance, 0);
  assert.ok(w3.bruteChance > 0);
});

test('Doubloon wall-buy and pier gate purchases deduct accurately and prevent double-spending', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  assert.equal(tryBuySmgOrAmmo(state), 'insufficient');
  assert.equal(tryUnlockPier(state), 'insufficient');

  awardDoubloons(state, 1750);
  assert.equal(tryBuySmgOrAmmo(state), 'bought_smg');
  assert.equal(state.doubloons, 750);
  assert.equal(state.activeWeapon, 'smg');
  assert.ok(state.ownedWeapons.includes('smg'));

  // Full ammo shouldn't charge
  assert.equal(tryBuySmgOrAmmo(state), 'full');
  assert.equal(state.doubloons, 750);

  // Spend remaining 750 to unlock pier
  assert.equal(tryUnlockPier(state), 'unlocked');
  assert.equal(state.doubloons, 0);
  assert.equal(state.pierUnlocked, true);
  assert.equal(tryUnlockPier(state), 'already');
});

test('Weapon reload transfers reserve into magazine properly', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  awardDoubloons(state, 1000);
  tryBuySmgOrAmmo(state);
  state.weaponAmmo.smg.mag = 10;

  assert.equal(startWeaponReload(state), true);
  finishWeaponReload(state);

  assert.equal(state.weaponAmmo.smg.mag, WEAPONS.smg.magSize);
  assert.equal(state.weaponAmmo.smg.reserve, WEAPONS.smg.maxReserve - 20);
  assert.equal(state.isReloading, false);
});

test('Arena movement keeps player blocked by pier gate until unlocked, then allows pier traversal', () => {
  const lockedPos = resolveArenaMovement(19.5, 0, CONFIG.PLAYER_RADIUS, false);
  assert.ok(lockedPos.x <= CONFIG.COURTYARD_BOUNDS.maxX);

  const unlockedPos = resolveArenaMovement(22.0, 0, CONFIG.PLAYER_RADIUS, true);
  assert.ok(unlockedPos.x > 20.0);
});

test('Player HP reaches 0 and transitions to gameover cleanly', () => {
  const state = createInitialGameState(1);
  state.phase = 'playing';
  state.wave = 4;
  assert.equal(applyDamageToPlayer(state, 40), false);
  assert.equal(state.hp, 60);
  assert.equal(applyDamageToPlayer(state, 65), true);
  assert.equal(state.hp, 0);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.bestWave, 4);
});

test('Virtual joystick enforces deadzone, clamps radius, and triggers sprint past 80%', () => {
  const dead = computeVirtualJoystick(2, 2, 30);
  assert.equal(dead.moveX, 0);
  assert.equal(dead.moveY, 0);
  assert.equal(dead.sprint, false);

  const walk = computeVirtualJoystick(0, -18, 30);
  assert.ok(walk.moveY > 0.4);
  assert.equal(walk.sprint, false);

  const sprint = computeVirtualJoystick(0, -25, 30); // 25/30 = 83.3% >= 80%
  assert.equal(sprint.sprint, true);

  const clamped = computeVirtualJoystick(0, -50, 30);
  assert.equal(Math.round(clamped.clampedY), -30);
  assert.ok(clamped.moveY > 0.99);
  assert.equal(clamped.sprint, true);
});

test('Touch look scales by sensitivity, slows in ADS, and accelerates fast flicks', () => {
  const hipSlow = computeTouchLookDelta(10, 0, false, 1.0);
  const adsSlow = computeTouchLookDelta(10, 0, true, 1.0);
  assert.ok(Math.abs(adsSlow.dYaw) < Math.abs(hipSlow.dYaw));

  const flick = computeTouchLookDelta(50, 0, false, 1.0);
  assert.ok(Math.abs(flick.dYaw) > Math.abs(hipSlow.dYaw) * 5);

  const doubleSens = computeTouchLookDelta(10, 0, false, 2.0);
  assert.ok(Math.abs(doubleSens.dYaw - hipSlow.dYaw * 2) < 1e-6);
});

test('Open-screen touch gesture handles quick tap, drag-to-look without misfire, hold-to-fire, and double-tap hold', () => {
  const g = createOpenTouchGestureState();

  // 1. Quick tap (< 200ms, <= 8px) fires 1 shot
  const d1 = handleOpenTouchDown(g, 1, 500, 200, 1000);
  assert.equal(d1.startHoldFire, false);
  assert.equal(d1.scheduleHoldTimer, true);
  const u1 = handleOpenTouchUp(g, 1, 503, 201, 1080);
  assert.equal(u1.fireQuickTap, true);
  assert.equal(u1.stopHoldFire, false);

  // 2. Immediate second tap (double-tap & hold) starts hold-fire right away and still tracks look
  const d2 = handleOpenTouchDown(g, 2, 504, 202, 1200);
  assert.equal(d2.startHoldFire, true);
  const m2 = handleOpenTouchMove(g, 2, 520, 205);
  assert.equal(m2.lookDx, 16);
  assert.equal(m2.lookDy, 3);
  const u2 = handleOpenTouchUp(g, 2, 520, 205, 1600);
  assert.equal(u2.stopHoldFire, true);
  assert.equal(u2.fireQuickTap, false);

  // 3. Dragging > 8px rotates camera without firing
  handleOpenTouchDown(g, 3, 400, 200, 2000);
  const m3 = handleOpenTouchMove(g, 3, 415, 200);
  assert.equal(m3.cancelHoldTimer, true);
  assert.equal(m3.lookDx, 15);
  const u3 = handleOpenTouchUp(g, 3, 430, 200, 2120);
  assert.equal(u3.fireQuickTap, false);
  assert.equal(u3.stopHoldFire, false);

  // 4. Stationary hold > 150ms enters hold_fire cleanly
  handleOpenTouchDown(g, 4, 400, 200, 3000);
  assert.equal(handleOpenTouchHoldTimer(g, 4), true);
  const u4 = handleOpenTouchUp(g, 4, 400, 200, 3400);
  assert.equal(u4.stopHoldFire, true);
});

test('HUD snapshot diff equality skips redundant updates and detects value changes', () => {
  const state = createInitialGameState();
  const s1 = buildHudSnapshot(state, null, false, 60, 44, 3, null, null, 'touch', true, false, 1.2, false);
  const s2 = buildHudSnapshot(state, null, false, 59, 45, 4, null, null, 'touch', true, false, 1.2, false);
  assert.equal(hudSnapshotsEqual(s1, s2), true);

  state.doubloons = 10;
  const s3 = buildHudSnapshot(state, null, false, 60, 44, 3, null, null, 'touch', true, false, 1.2, false);
  assert.equal(hudSnapshotsEqual(s1, s3), false);
});

test('Iron Kraken Rum perk rejects insufficient Doubloons, raises maxHp/hp to 160, blocks double-buy, and resets', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  state.hp = 45;

  awardDoubloons(state, 1999);
  assert.equal(tryBuyIronKraken(state), 'insufficient');
  assert.equal(state.hasIronKraken, false);
  assert.equal(state.maxHp, CONFIG.PLAYER_MAX_HP);

  awardDoubloons(state, 501); // 2500 total
  assert.equal(tryBuyIronKraken(state), 'bought');
  assert.equal(state.doubloons, 500);
  assert.equal(state.hasIronKraken, true);
  assert.equal(state.maxHp, 160);
  assert.equal(state.hp, 160);
  assert.equal(tryBuyIronKraken(state), 'already');
  assert.equal(state.doubloons, 500);

  const reset = createInitialGameState();
  assert.equal(reset.hasIronKraken, false);
  assert.equal(reset.maxHp, CONFIG.PLAYER_MAX_HP);
  assert.equal(reset.hp, CONFIG.PLAYER_MAX_HP);
});
