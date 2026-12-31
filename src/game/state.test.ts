import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDamageToPlayer,
  awardDoubloons,
  buildHudSnapshot,
  calculateHitReward,
  calculateShotDamage,
  calculateWaveConfig,
  computeDesktopMouseAimDelta,
  computeShotPelletReward,
  computeTouchLookDelta,
  computeVirtualJoystick,
  createInitialGameState,
  createOpenTouchGestureState,
  findMeleeCutlassTarget,
  finishWeaponReload,
  handleOpenTouchDown,
  handleOpenTouchHoldTimer,
  handleOpenTouchMove,
  handleOpenTouchUp,
  hudSnapshotsEqual,
  MeleeTargetCandidate,
  MouseAimDeltaResult,
  MousePointerTrackState,
  resolveArenaMovement,
  resolveInitialControlMode,
  startWeaponReload,
  stepMysteryBox,
  stepPlayerHealthRegen,
  tryBuyAmmoBox,
  tryBuyArmoryWeapon,
  tryBuyClaymorePack,
  tryBuyGrenadePack,
  tryBuyIronKraken,
  tryBuySmgOrAmmo,
  tryConsumeClaymore,
  tryConsumeGrenade,
  tryOpenArmoryDoor,
  tryPackAPunchWeapon,
  trySpinMysteryBox,
  tryTakeMysteryBoxWeapon,
  tryUnlockPier,
} from './state';
import { CONFIG, getEffectiveWeaponSpec, MYSTERY_BOX_POOL, WEAPONS } from './config';
import { tryBuyPerk } from './perks';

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

  const sniperAds = computeTouchLookDelta(10, 0, true, 1.0, 0.28);
  const flintAds = computeTouchLookDelta(10, 0, true, 1.0, 0.54);
  const shotgunAds = computeTouchLookDelta(10, 0, true, 1.0, 0.56);
  assert.ok(Math.abs(sniperAds.dYaw) < Math.abs(flintAds.dYaw));
  assert.ok(Math.abs(flintAds.dYaw) < Math.abs(shotgunAds.dYaw));
  assert.ok(Math.abs(sniperAds.dYaw / flintAds.dYaw - 0.28 / 0.54) < 1e-6);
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

  awardDoubloons(state, 2499);
  assert.equal(tryBuyIronKraken(state), 'insufficient');
  assert.equal(state.hasIronKraken, false);
  assert.equal(state.maxHp, CONFIG.PLAYER_MAX_HP);

  awardDoubloons(state, 501); // 3000 total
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

test('Armory wall weapons and $250 ammo box deduct Doubloons and refill all owned weapons', () => {
  const state = createInitialGameState();
  state.phase = 'playing';

  // Insufficient Doubloons
  assert.equal(tryBuyArmoryWeapon(state, 'shotgun'), 'insufficient');
  assert.equal(tryBuyAmmoBox(state), 'full'); // Full starting flintlock should not charge

  awardDoubloons(state, 5500);
  assert.equal(tryBuyArmoryWeapon(state, 'shotgun'), 'bought');
  assert.equal(state.activeWeapon, 'shotgun');
  assert.equal(tryBuyArmoryWeapon(state, 'shotgun'), 'already');

  assert.equal(tryBuyArmoryWeapon(state, 'rifle'), 'bought');
  assert.equal(tryBuyArmoryWeapon(state, 'sniper'), 'bought');
  assert.equal(state.doubloons, 5500 - 1250 - 1500 - 2200); // 550 left

  // Deplete ammo across multiple owned weapons
  state.weaponAmmo.flintlock.mag = 2;
  state.weaponAmmo.shotgun.mag = 1;
  state.weaponAmmo.shotgun.reserve = 4;
  state.weaponAmmo.rifle.mag = 0;
  state.weaponAmmo.rifle.reserve = 20;
  state.weaponAmmo.sniper.mag = 1;
  state.weaponAmmo.sniper.reserve = 5;

  assert.equal(tryBuyAmmoBox(state), 'refilled');
  assert.equal(state.doubloons, 300);
  assert.equal(state.weaponAmmo.flintlock.mag, WEAPONS.flintlock.magSize);
  assert.equal(state.weaponAmmo.shotgun.mag, WEAPONS.shotgun.magSize);
  assert.equal(state.weaponAmmo.shotgun.reserve, WEAPONS.shotgun.maxReserve);
  assert.equal(state.weaponAmmo.rifle.mag, WEAPONS.rifle.magSize);
  assert.equal(state.weaponAmmo.rifle.reserve, WEAPONS.rifle.maxReserve);
  assert.equal(state.weaponAmmo.sniper.mag, WEAPONS.sniper.magSize);
  assert.equal(state.weaponAmmo.sniper.reserve, WEAPONS.sniper.maxReserve);

  // Full again -> doesn't charge
  assert.equal(tryBuyAmmoBox(state), 'full');
  assert.equal(state.doubloons, 300);
});

test('Blunderbuss Shotgun uses 8-pellet spread, 6-shell tube, knockback, FOV punch, and clean reload', () => {
  const sg = WEAPONS.shotgun;
  assert.equal(sg.pelletCount, 8);
  assert.equal(sg.pellets, 8);
  assert.equal(sg.magSize, 6);
  assert.equal(sg.maxReserve, 48);
  assert.ok(sg.spreadAds < sg.spreadHip);
  assert.ok((sg.knockback ?? 0) > 0);
  assert.ok((sg.fovPunch ?? 0) > 0);

  const state = createInitialGameState();
  state.phase = 'playing';
  awardDoubloons(state, 1250);
  assert.equal(tryBuyArmoryWeapon(state, 'shotgun'), 'bought');
  state.weaponAmmo.shotgun.mag = 2;
  assert.equal(startWeaponReload(state), true);
  finishWeaponReload(state);
  assert.equal(state.weaponAmmo.shotgun.mag, 6);
  assert.equal(state.weaponAmmo.shotgun.reserve, 44);
});

test('Quick-melee cutlass one-shots Wave 1 deckhands, awards +130, and selects closest forward target in cone', () => {
  assert.equal(calculateHitReward(true, false, true), 130);
  assert.ok(CONFIG.MELEE_DAMAGE >= 95); // Wave 1 deckhand has 95 HP

  // Player at origin facing North (-Z): forward = (0, -1)
  const candidates: MeleeTargetCandidate[] = [
    { active: false, x: 0, z: -1.0 },     // inactive
    { active: true, x: 0, z: 1.2 },       // behind player
    { active: true, x: 2.0, z: -0.2 },    // outside cone (too far right)
    { active: true, x: 0.2, z: -2.2 },    // inside cone, farther
    { active: true, x: -0.15, z: -1.5 },  // inside cone, closest
    { active: true, x: 0, z: -3.2 },      // beyond melee range
  ];

  const hitIdx = findMeleeCutlassTarget(
    0,
    0,
    0,
    -1,
    candidates,
    CONFIG.MELEE_RANGE,
    CONFIG.MELEE_COS_HALF_ANGLE
  );
  assert.equal(hitIdx, 4);

  // Turning South (+Z) hits candidate 1 instead
  const hitSouth = findMeleeCutlassTarget(
    0,
    0,
    0,
    1,
    candidates,
    CONFIG.MELEE_RANGE,
    CONFIG.MELEE_COS_HALF_ANGLE
  );
  assert.equal(hitSouth, 1);
});

test('Shotgun pellet reward caps non-lethal hit ticks at 2 while awarding full kill bonuses', () => {
  // 7 non-lethal pellets in one blast cap at 2 × +10 = +20 Doubloons
  let nonLethalTicks = 0;
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const r = computeShotPelletReward(false, false, nonLethalTicks, CONFIG.SHOTGUN_MAX_HIT_POINT_TICKS);
    total += r.reward;
    nonLethalTicks = r.nextTicksUsed;
  }
  assert.equal(nonLethalTicks, 2);
  assert.equal(total, 20);

  // A subsequent lethal headshot pellet still awards full +100
  const killRes = computeShotPelletReward(true, true, nonLethalTicks, CONFIG.SHOTGUN_MAX_HIT_POINT_TICKS);
  assert.equal(killRes.reward, 100);
  assert.equal(killRes.nextTicksUsed, 2);
});

test('CoD passive health regeneration waits 4s, heals smoothly, and resets on incoming damage', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  applyDamageToPlayer(state, 50); // 50 HP, hpRegenTimer = 4.0
  assert.equal(state.hp, 50);
  assert.equal(state.hpRegenTimer, CONFIG.PLAYER_HP_REGEN_DELAY);

  // 3.5s elapsed -> still waiting on regen delay, no healing yet
  stepPlayerHealthRegen(state, 3.5);
  assert.equal(state.hp, 50);

  // Taking damage resets delay timer back to 4.0s
  applyDamageToPlayer(state, 10); // 40 HP
  assert.equal(state.hpRegenTimer, CONFIG.PLAYER_HP_REGEN_DELAY);
  stepPlayerHealthRegen(state, 3.9);
  assert.equal(state.hp, 40);

  // Finish the remaining 0.1s delay, then heal for 1.0s at 16 HP/s
  stepPlayerHealthRegen(state, 0.1);
  stepPlayerHealthRegen(state, 1.0);
  assert.equal(state.hp, 40 + CONFIG.PLAYER_HP_REGEN_PER_SEC);

  // Another 4s reaches full maxHp cleanly
  stepPlayerHealthRegen(state, 4.0);
  assert.equal(state.hp, state.maxHp);
});

test('Player spawns unobstructed inside Armory and both West & East exit doors open for 750 Doubloons each', () => {
  const spawn = CONFIG.PLAYER_SPAWN;
  const resolved = resolveArenaMovement(spawn.x, spawn.z, CONFIG.PLAYER_RADIUS, false);
  assert.equal(resolved.x, spawn.x);
  assert.equal(resolved.z, spawn.z);
  assert.ok(
    spawn.x >= CONFIG.ARMORY_INTERIOR.minX &&
      spawn.x <= CONFIG.ARMORY_INTERIOR.maxX &&
      spawn.z >= CONFIG.ARMORY_INTERIOR.minZ &&
      spawn.z <= CONFIG.ARMORY_INTERIOR.maxZ
  );

  const state = createInitialGameState();
  state.phase = 'playing';
  assert.deepEqual(state.armoryDoorsOpen, [false, false]);
  assert.equal(tryOpenArmoryDoor(state, 0), 'insufficient');
  assert.equal(tryOpenArmoryDoor(state, 1), 'insufficient');
  assert.equal(tryOpenArmoryDoor(state, 9), 'invalid');

  awardDoubloons(state, 1500);
  assert.equal(tryOpenArmoryDoor(state, 0), 'opened');
  assert.equal(state.doubloons, 750);
  assert.equal(state.armoryDoorsOpen[0], true);
  assert.equal(state.armoryDoorsOpen[1], false);
  assert.equal(tryOpenArmoryDoor(state, 0), 'already');

  assert.equal(tryOpenArmoryDoor(state, 1), 'opened');
  assert.equal(state.doubloons, 0);
  assert.equal(state.armoryDoorsOpen[1], true);
  assert.equal(tryOpenArmoryDoor(state, 1), 'already');
});

test('Mystery Box spins for 950 Doubloons, presents Ray Gun / Lava Launcher / Chaingun, and equips or expires cleanly', () => {
  assert.ok(MYSTERY_BOX_POOL.includes('raygun'));
  assert.ok(MYSTERY_BOX_POOL.includes('lavalauncher'));
  assert.ok(MYSTERY_BOX_POOL.includes('chaingun'));
  assert.equal(WEAPONS.lavalauncher.isLavaLauncher, true);
  assert.ok((WEAPONS.raygun.splashRadius ?? 0) > 0);
  assert.equal(WEAPONS.chaingun.magSize, 80);

  const state = createInitialGameState();
  state.phase = 'playing';
  assert.equal(trySpinMysteryBox(state), 'insufficient');

  awardDoubloons(state, 1900);
  // Roll near end of pool to select chaingun / lavalauncher / raygun
  assert.equal(trySpinMysteryBox(state, 0.99), 'spun');
  assert.equal(state.doubloons, 950);
  assert.equal(state.mysteryBox.state, 'spinning');
  assert.equal(trySpinMysteryBox(state), 'busy');
  assert.equal(tryTakeMysteryBoxWeapon(state), 'not_ready');

  // Step halfway through spin -> still spinning
  assert.equal(stepMysteryBox(state, 1.2), false);
  assert.equal(state.mysteryBox.state, 'spinning');

  // Finish spin -> becomes ready
  assert.equal(stepMysteryBox(state, CONFIG.MYSTERY_BOX_SPIN_TIME), true);
  assert.equal(state.mysteryBox.state, 'ready');
  const rolled = state.mysteryBox.rolledWeaponId;
  assert.equal(tryTakeMysteryBoxWeapon(state), 'taken');
  assert.equal(state.activeWeapon, rolled);
  assert.ok(state.ownedWeapons.includes(rolled));
  assert.equal(state.mysteryBox.state, 'idle');

  // Second spin left untouched expires back to idle after 10s
  assert.equal(trySpinMysteryBox(state, 0.72), 'spun');
  assert.equal(stepMysteryBox(state, CONFIG.MYSTERY_BOX_SPIN_TIME), true);
  assert.equal(state.mysteryBox.state, 'ready');
  assert.equal(stepMysteryBox(state, CONFIG.MYSTERY_BOX_EXPIRE_TIME), true);
  assert.equal(state.mysteryBox.state, 'idle');
});

test('Grenade and Claymore Station enforces caps, costs, and gameplay consumption', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  assert.equal(state.grenades, CONFIG.GRENADE_START_COUNT);
  assert.equal(state.claymores, CONFIG.CLAYMORE_START_COUNT);

  // Consume both starting frags
  assert.equal(tryConsumeGrenade(state), true);
  assert.equal(tryConsumeGrenade(state), true);
  assert.equal(tryConsumeGrenade(state), false);
  assert.equal(state.grenades, 0);

  // Insufficient Doubloons
  assert.equal(tryBuyGrenadePack(state), 'insufficient');
  assert.equal(tryBuyClaymorePack(state), 'insufficient');

  awardDoubloons(state, 750);
  assert.equal(tryBuyGrenadePack(state), 'bought');
  assert.equal(state.grenades, CONFIG.GRENADE_MAX_COUNT);
  assert.equal(tryBuyGrenadePack(state), 'full');

  assert.equal(tryBuyClaymorePack(state), 'bought');
  assert.equal(state.doubloons, 0);
  assert.equal(state.claymores, CONFIG.CLAYMORE_MAX_COUNT);
  assert.equal(tryBuyClaymorePack(state), 'full');

  assert.equal(tryConsumeClaymore(state), true);
  assert.equal(state.claymores, 1);
  assert.equal(tryConsumeClaymore(state), true);
  assert.equal(tryConsumeClaymore(state), false);
});

test('resolveInitialControlMode defaults touchscreen laptops with fine pointer to desktop', () => {
  assert.equal(resolveInitialControlMode(false, false, false), 'desktop');
  assert.equal(resolveInitialControlMode(false, true, false), 'desktop');
  assert.equal(resolveInitialControlMode(false, true, true), 'touch');
  assert.equal(resolveInitialControlMode(true, false, false), 'touch');
});

test('computeDesktopMouseAimDelta tracks unlocked pointer moves without click-hold and handles pointer lock', () => {
  const tracker: MousePointerTrackState = { lastClientX: null, lastClientY: null };
  const out: MouseAimDeltaResult = { dx: 0, dy: 0, applied: false };

  // Unlocked first move anchors cleanly without snap jump when movementX/Y is zero
  computeDesktopMouseAimDelta(tracker, false, 0, 0, 400, 360, 80, 220, out);
  assert.equal(out.applied, false);
  assert.equal(tracker.lastClientX, 400);
  assert.equal(tracker.lastClientY, 360);

  // Subsequent free pointer moves produce smooth deltas without holding mouse buttons
  computeDesktopMouseAimDelta(tracker, false, 0, 0, 435, 348, 80, 220, out);
  assert.equal(out.applied, true);
  assert.equal(out.dx, 35);
  assert.equal(out.dy, -12);

  // Clamps large fast flicks and ignores extreme teleport jumps
  computeDesktopMouseAimDelta(tracker, false, 0, 0, 560, 348, 80, 220, out);
  assert.equal(out.applied, true);
  assert.equal(out.dx, 80);

  computeDesktopMouseAimDelta(tracker, false, 0, 0, 960, 348, 80, 220, out);
  assert.equal(out.applied, false);

  // Pointer lock uses movementX/Y directly and clears unlocked anchor
  computeDesktopMouseAimDelta(tracker, true, -24, 15, 0, 0, 80, 220, out);
  assert.equal(out.applied, true);
  assert.equal(out.dx, -24);
  assert.equal(out.dy, 15);
  assert.equal(tracker.lastClientX, null);
  assert.equal(tracker.lastClientY, null);
});

test('Speed Cola scales reload duration by 0.65x and Quick Revive triggers Second Wind on lethal hit', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  awardDoubloons(state, 5000);
  assert.equal(tryBuyPerk(state, 'speed_cola'), 'bought');
  assert.equal(tryBuyPerk(state, 'quick_revive'), 'bought');

  // Speed Cola reduces reload duration by 0.65x
  state.weaponAmmo.flintlock.mag = 2;
  assert.equal(startWeaponReload(state), true);
  assert.ok(
    Math.abs(state.reloadDuration - WEAPONS.flintlock.reloadTimeS * 0.65) < 1e-4,
    `expected 0.65x reload duration, got ${state.reloadDuration}`
  );

  // Quick Revive Second Wind triggers on lethal damage: consumes perk, restores 60% HP, grants 1.5s invuln
  assert.equal(applyDamageToPlayer(state, 150), false);
  assert.equal(state.phase, 'playing');
  assert.equal(state.ownedPerks.quick_revive, false);
  assert.equal(state.hp, Math.round(state.maxHp * 0.6));
  assert.equal(state.quickReviveInvulnTimer, 1.5);
  assert.equal(state.powerUpBannerText, 'SECOND WIND!');

  // Damage during invulnerability window is ignored
  assert.equal(applyDamageToPlayer(state, 999), false);
  assert.equal(state.hp, Math.round(state.maxHp * 0.6));

  // Once invulnerability expires, lethal hit causes gameover cleanly
  state.quickReviveInvulnTimer = 0;
  assert.equal(applyDamageToPlayer(state, 999), true);
  assert.equal(state.phase, 'gameover');
});

test('Pack-a-Punch upgrades active weapon on unlocked Pier, refills to PaP cap, and scales ammo box refill', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  awardDoubloons(state, 10000);
  assert.equal(tryBuyArmoryWeapon(state, 'cutlass_carbine'), 'bought');
  assert.equal(state.activeWeapon, 'cutlass_carbine');
  assert.equal(state.lastWeapon, 'flintlock');

  // Locked until Pier is opened
  assert.equal(tryPackAPunchWeapon(state), 'locked');
  assert.equal(tryUnlockPier(state), 'unlocked');

  // Insufficient funds rejected
  state.doubloons = CONFIG.PAP_COST - 1;
  assert.equal(tryPackAPunchWeapon(state), 'insufficient');

  // Upgrade succeeds at 5,000 D and sets mag/reserve to PaP spec
  state.doubloons = CONFIG.PAP_COST + 500;
  assert.equal(tryPackAPunchWeapon(state), 'upgraded');
  assert.equal(state.doubloons, 500);
  assert.equal(state.papWeapons.cutlass_carbine, true);
  const papSpec = getEffectiveWeaponSpec('cutlass_carbine', true);
  assert.equal(state.weaponAmmo.cutlass_carbine.mag, papSpec.magSize);
  assert.equal(state.weaponAmmo.cutlass_carbine.reserve, papSpec.maxReserve);
  assert.equal(tryPackAPunchWeapon(state), 'already');

  // Ammo box refills PaP weapon to its upgraded magazine & reserve cap
  state.weaponAmmo.cutlass_carbine.mag = 3;
  state.weaponAmmo.cutlass_carbine.reserve = 10;
  assert.equal(tryBuyAmmoBox(state), 'refilled');
  assert.equal(state.weaponAmmo.cutlass_carbine.mag, papSpec.magSize);
  assert.equal(state.weaponAmmo.cutlass_carbine.reserve, papSpec.maxReserve);
});

test('Cursed Tide triggers every 5th wave with faster spawns and elevated sprinter ratio', () => {
  assert.equal(calculateWaveConfig(1).isCursedTide, false);
  assert.equal(calculateWaveConfig(4).isCursedTide, false);
  assert.equal(calculateWaveConfig(5).isCursedTide, true);
  assert.equal(calculateWaveConfig(10).isCursedTide, true);

  const w4 = calculateWaveConfig(4);
  const w5 = calculateWaveConfig(5);
  assert.equal(w4.isCursedTide, false);
  assert.equal(w5.isCursedTide, true);
  assert.ok(w5.spawnInterval < w4.spawnInterval);
  assert.ok(w5.sprintChance > w4.sprintChance);
});



