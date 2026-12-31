import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ALL_WEAPONS,
  calculateBallisticDamage,
  calculateDamageFalloff,
  calculateWeaponSpreadDeg,
  computeWeaponRecoilImpulse,
  createHoldBreathState,
  getEffectiveWeaponSpec,
  getPackAPunchedSpec,
  HOLD_BREATH_COOLDOWN_S,
  HOLD_BREATH_MAX_S,
  PAP_WEAPONS,
  resolveLastWeaponSwapTarget,
  shouldAutoReloadWeapon,
  stepHoldBreath,
  WEAPONS,
} from './weapons';
import {
  BarricadeBallisticTarget,
  createHitResult,
  createWorldHitResult,
  HitboxTarget,
  raycastBarricades,
  raycastRombies,
  raycastRombiesPiercing,
  sampleSpreadDirection,
} from './hitboxes';
import {
  clampLookPitch,
  computeDesktopMouseAimDelta,
  createInitialGameState,
  DESKTOP_MOUSE_MAX_DELTA,
  DESKTOP_PITCH_LIMIT_RAD,
  startWeaponReload,
  stepWeaponReload,
  tryCancelWeaponReload,
} from './state';
import { AssetFactory, DEFAULT_WEAPON_ATTACH_POINTS, RombieRig } from './assets';
import { AudioEngine } from './audio';
import { ObjectPools } from './pools';
import { GUNPLAY_TUNING } from './tuning';

function makeTarget(id: number, x: number, z: number, scale = 1): HitboxTarget {
  return {
    id,
    active: true,
    x,
    y: 0,
    z,
    scale,
  };
}

test('Unified WeaponSpec table covers all 12 weapons and zero-GC PaP specs scale cleanly without mutating base', () => {
  assert.equal(ALL_WEAPONS.length, 12);
  for (const id of ALL_WEAPONS) {
    const spec = WEAPONS[id];
    assert.ok(spec, `missing spec for ${id}`);
    assert.ok(spec.damage > 0);
    assert.ok(spec.rpm > 0);
    assert.ok(spec.magSize > 0);
    assert.ok(spec.adsFov > 0 && spec.adsFov < 75);
    assert.ok(spec.reloadCancelRatio > 0.4 && spec.reloadCancelRatio < 0.95);
    assert.ok(spec.reloadEmptyTimeS >= spec.reloadTimeS);
    assert.ok(spec.falloffEndM > spec.falloffStartM);

    const pap = getPackAPunchedSpec(spec);
    assert.equal(pap.isPackAPunched, true);
    assert.ok(pap.damage > spec.damage, `PaP damage should exceed base for ${id}`);
    assert.ok(pap.magSize > spec.magSize, `PaP magSize should exceed base for ${id}`);
    assert.ok(pap.reloadTimeS < spec.reloadTimeS, `PaP reload should be faster for ${id}`);
    assert.equal(spec.isPackAPunched, undefined, 'base spec must remain unmutated');

    assert.equal(getEffectiveWeaponSpec(id, false), WEAPONS[id]);
    assert.equal(getEffectiveWeaponSpec(id, true), PAP_WEAPONS[id]);
    assert.equal(PAP_WEAPONS[id].isPackAPunched, true);
  }

  // Verify the 3 new weapons match spec roles
  assert.equal(WEAPONS.cutlass_carbine.fireMode, 'burst');
  assert.equal(WEAPONS.cutlass_carbine.burstCount, 3);
  assert.equal(WEAPONS.trench_auto.fireMode, 'auto');
  assert.equal(WEAPONS.trench_auto.pelletCount, 6);
  assert.equal(WEAPONS.harpoon_rail.projectileType, 'ballistic');
  assert.equal(WEAPONS.harpoon_rail.penetrationCount, 4);
  assert.ok(WEAPONS.sniper.headshotMult >= 3.2);
});

test('Distance damage falloff interpolates smoothly and clamps at minDamageMult', () => {
  const sg = WEAPONS.shotgun;
  assert.equal(calculateDamageFalloff(sg, 0), 1.0);
  assert.equal(calculateDamageFalloff(sg, sg.falloffStartM), 1.0);

  const midDist = (sg.falloffStartM + sg.falloffEndM) * 0.5;
  const midExpected = 1 - 0.5 * (1 - sg.minDamageMult);
  assert.ok(Math.abs(calculateDamageFalloff(sg, midDist) - midExpected) < 1e-6);

  assert.equal(calculateDamageFalloff(sg, sg.falloffEndM), sg.minDamageMult);
  assert.equal(calculateDamageFalloff(sg, 99), sg.minDamageMult);

  // Shotgun close vs far body damage
  const closeBody = calculateBallisticDamage(sg, 'body', 4.0, 0);
  const farBody = calculateBallisticDamage(sg, 'body', 20.0, 0);
  assert.equal(closeBody, sg.damage);
  assert.ok(farBody < closeBody * 0.35, `expected sharp shotgun falloff, got ${farBody} vs ${closeBody}`);
});

test('Analytical hitboxes enforce Head > Torso (1.0x) > Limbs (0.75x) priority and limb multipliers', () => {
  const targets = [makeTarget(0, 0, -6)];
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const out = createHitResult();

  // Head hit (y = 1.66)
  origin.set(0, 1.66, 0);
  assert.equal(raycastRombies(origin, dir, targets, 1, 50, out), true);
  assert.equal(out.zone, 'head');

  // Torso hit (y = 1.08)
  origin.set(0, 1.08, 0);
  assert.equal(raycastRombies(origin, dir, targets, 1, 50, out), true);
  assert.equal(out.zone, 'body');

  // Leg limb hit (y = 0.35)
  origin.set(0, 0.35, 0);
  assert.equal(raycastRombies(origin, dir, targets, 1, 50, out), true);
  assert.equal(out.zone, 'limb');

  // Lateral arm grazing hit (x = 0.44, y = 1.15)
  origin.set(0.44, 1.15, 0);
  assert.equal(raycastRombies(origin, dir, targets, 1, 50, out), true);
  assert.equal(out.zone, 'limb');

  // Verify limb multiplier (0.75x) vs torso (1.0x) vs headshot (2.5x) on Assault Rifle
  const rifle = WEAPONS.rifle;
  const headDmg = calculateBallisticDamage(rifle, 'head', 10, 0);
  const bodyDmg = calculateBallisticDamage(rifle, 'body', 10, 0);
  const limbDmg = calculateBallisticDamage(rifle, 'limb', 10, 0);
  assert.equal(bodyDmg, rifle.damage);
  assert.equal(headDmg, Math.round(rifle.damage * rifle.headshotMult));
  assert.equal(limbDmg, Math.round(rifle.damage * rifle.limbMult));
  assert.ok(headDmg > bodyDmg && bodyDmg > limbDmg);
});

test('Sniper 3-target collateral penetration hits targets in order with 100% -> 80% -> 60% damage falloff', () => {
  const sniper = WEAPONS.sniper;
  assert.equal(sniper.penetrationCount, 3);
  assert.deepEqual(sniper.penetrationFalloff, [1.0, 0.8, 0.6]);

  const targets = [
    makeTarget(0, 0, -14),
    makeTarget(1, 0, -8),
    makeTarget(2, 0, -11),
    makeTarget(3, 0, -18),
  ];
  const origin = new THREE.Vector3(0, 1.1, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const results = [createHitResult(), createHitResult(), createHitResult()];

  const hitCount = raycastRombiesPiercing(origin, dir, targets, targets.length, 60, 3, results);
  assert.equal(hitCount, 3);
  assert.equal(results[0].targetIndex, 1); // -8m
  assert.equal(results[1].targetIndex, 2); // -11m
  assert.equal(results[2].targetIndex, 0); // -14m

  const dmg0 = calculateBallisticDamage(sniper, 'body', results[0].distance, 0);
  const dmg1 = calculateBallisticDamage(sniper, 'body', results[1].distance, 1);
  const dmg2 = calculateBallisticDamage(sniper, 'body', results[2].distance, 2);
  assert.equal(dmg0, sniper.damage);
  assert.equal(dmg1, Math.round(sniper.damage * 0.8));
  assert.equal(dmg2, Math.round(sniper.damage * 0.6));
});

test('Shotgun 8-pellet spread cone samples center + evenly spaced outer ring without allocations', () => {
  const baseDir = new THREE.Vector3(0, 0, -1);
  const outDir = new THREE.Vector3();
  const halfAngle = (4.5 * Math.PI) / 180;

  let centerOffset = 0;
  let outerMinAngle = Infinity;
  let outerMaxAngle = 0;

  for (let p = 0; p < 8; p++) {
    sampleSpreadDirection(baseDir, halfAngle, p, 8, outDir);
    assert.ok(Math.abs(outDir.length() - 1) < 1e-5, 'spread vector must be unit length');
    const angle = Math.acos(Math.max(-1, Math.min(1, baseDir.dot(outDir))));
    if (p === 0) {
      centerOffset = angle;
    } else {
      if (angle < outerMinAngle) outerMinAngle = angle;
      if (angle > outerMaxAngle) outerMaxAngle = angle;
    }
  }
  assert.ok(centerOffset <= halfAngle * 0.3, 'center pellet should cluster near aim point');
  assert.ok(outerMinAngle >= halfAngle * 0.45 && outerMaxAngle <= halfAngle * 1.01);
});

test('Barricade raycast blocks solid sandbag base & posts while letting bullets pass cleanly through embrasure cutouts', () => {
  const mockSlot: BarricadeBallisticTarget = {
    active: true,
    x: 0,
    z: -5,
    cosYaw: 1,
    sinYaw: 0,
    hp: 25,
  };

  const dir = new THREE.Vector3(0, 0, -1);
  const worldHit = createWorldHitResult();

  // Shot through left embrasure cutout (local x = -0.50, y = 0.95) passes straight through
  const dLeftWin = raycastBarricades(new THREE.Vector3(-0.5, 0.95, 0), dir, 40, [mockSlot], worldHit);
  assert.equal(dLeftWin, 40);

  // Shot through right embrasure cutout (local x = +0.50, y = 0.95) passes straight through
  const dRightWin = raycastBarricades(new THREE.Vector3(0.5, 0.95, 0), dir, 40, [mockSlot], worldHit);
  assert.equal(dRightWin, 40);

  // Shot into lower solid sandbag wall (x = 0, y = 0.45) is blocked cleanly
  const dLow = raycastBarricades(new THREE.Vector3(0, 0.45, 0), dir, 40, [mockSlot], worldHit);
  assert.ok(dLow < 5.1 && dLow > 4.2, `expected barricade hit ~4.76m, got ${dLow}`);

  // Shot into center sandbag merlon pillar (x = 0, y = 0.95) is blocked cleanly
  const dCenterPost = raycastBarricades(new THREE.Vector3(0, 0.95, 0), dir, 40, [mockSlot], worldHit);
  assert.ok(dCenterPost < 5.1 && dCenterPost > 4.2);
});

test('CoD reload-cancel seats magazine at reloadCancelRatio and uses longer empty reload duration when mag is 0', () => {
  const state = createInitialGameState();
  state.ownedWeapons.push('rifle');
  state.activeWeapon = 'rifle';
  const rifle = WEAPONS.rifle;

  // 1. Tactical reload (non-empty mag) canceled BEFORE reloadCancelRatio -> keeps old mag count
  state.weaponAmmo.rifle.mag = 10;
  state.weaponAmmo.rifle.reserve = 120;
  assert.equal(startWeaponReload(state), true);
  assert.equal(state.reloadDuration, rifle.reloadTimeS);
  const preCancelStep = stepWeaponReload(state, rifle.reloadTimeS * (rifle.reloadCancelRatio - 0.15));
  assert.equal(preCancelStep, 'none');
  assert.equal(tryCancelWeaponReload(state), true);
  assert.equal(state.isReloading, false);
  assert.equal(state.weaponAmmo.rifle.mag, 10);
  assert.equal(state.weaponAmmo.rifle.reserve, 120);

  // 2. Empty reload uses reloadEmptyTimeS and canceling AFTER reloadCancelRatio keeps full refilled mag!
  state.weaponAmmo.rifle.mag = 0;
  state.weaponAmmo.rifle.reserve = 120;
  assert.equal(startWeaponReload(state), true);
  assert.equal(state.reloadDuration, rifle.reloadEmptyTimeS);
  assert.ok(rifle.reloadEmptyTimeS > rifle.reloadTimeS);

  const seatStep = stepWeaponReload(state, rifle.reloadEmptyTimeS * (rifle.reloadCancelRatio + 0.05));
  assert.equal(seatStep, 'seated');
  assert.equal(state.weaponAmmo.rifle.mag, rifle.magSize);
  assert.equal(state.weaponAmmo.rifle.reserve, 120 - rifle.magSize);

  // Sprint/swap reload cancel skips tail animation while preserving the seated full magazine
  assert.equal(tryCancelWeaponReload(state), true);
  assert.equal(state.isReloading, false);
  assert.equal(state.weaponAmmo.rifle.mag, rifle.magSize);
  assert.equal(state.weaponAmmo.rifle.reserve, 120 - rifle.magSize);
});

test('Spread/bloom bounds and Sniper Hold-Breath stamina drain & recharge cooldown behave deterministically', () => {
  const rifle = WEAPONS.rifle;
  const adsStanding = calculateWeaponSpreadDeg(rifle, 1, 0, 0, false, false);
  const hipStanding = calculateWeaponSpreadDeg(rifle, 0, 0, 0, false, false);
  const hipMovingBloom = calculateWeaponSpreadDeg(rifle, 0, rifle.maxBloomDeg, 1, true, true);
  assert.equal(adsStanding, rifle.adsSpreadDeg);
  assert.ok(hipStanding > adsStanding);
  assert.ok(hipMovingBloom > hipStanding);

  // Hold-Breath drains over HOLD_BREATH_MAX_S (3.5s) then enters HOLD_BREATH_COOLDOWN_S (2.8s)
  const hb = createHoldBreathState();
  assert.equal(hb.stamina, HOLD_BREATH_MAX_S);

  const r1 = stepHoldBreath(hb, 0.05, true, true);
  assert.equal(r1.startedHold, true);
  assert.ok(hb.steadyFactor > 0);

  let exhaustedSeen = false;
  for (let i = 0; i < 80; i++) {
    const res = stepHoldBreath(hb, 0.05, true, true);
    if (res.exhausted) {
      exhaustedSeen = true;
      break;
    }
  }
  assert.equal(exhaustedSeen, true);
  assert.equal(hb.stamina, 0);
  assert.ok(Math.abs(hb.cooldown - HOLD_BREATH_COOLDOWN_S) < 0.06);

  // Cannot re-engage during cooldown
  const duringCd = stepHoldBreath(hb, 0.05, true, true);
  assert.equal(duringCd.startedHold, false);
  assert.equal(hb.isHolding, false);
});

test('Standardized GLB WeaponAttachPoints exist for all 9 weapons with muzzle, ejectPort, opticMount, foregrip, and hand IK', () => {
  for (const id of ALL_WEAPONS) {
    const ap = DEFAULT_WEAPON_ATTACH_POINTS[id];
    assert.ok(ap.muzzle instanceof THREE.Vector3);
    assert.ok(ap.ejectPort instanceof THREE.Vector3);
    assert.ok(ap.opticMount instanceof THREE.Vector3);
    assert.ok(ap.foregrip instanceof THREE.Vector3);
    assert.ok(ap.leftHandIK instanceof THREE.Vector3);
    assert.ok(ap.rightHandIK instanceof THREE.Vector3);
    assert.ok(ap.muzzle.z < 0);
    // Verify ADS vertical alignment aligns closely with opticMount height (except canted chaingun)
    if (id !== 'chaingun') {
      assert.ok(
        Math.abs(ap.adsPos[1] + ap.opticMount.y) < 0.015,
        `${id} adsPos[1] (${ap.adsPos[1]}) should align with -opticMount.y (${-ap.opticMount.y})`
      );
    }
  }
});

test('All 12 procedural weapon viewmodels clear camera.near in ADS with zero rear clipping', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop: () => {} }),
        fillStyle: '',
        fillRect: () => {},
      }),
    }),
  };

  const factory = new AssetFactory(1);
  try {
    for (const id of ALL_WEAPONS) {
      const rig = factory.createWeaponViewmodel(id);
      const ap = DEFAULT_WEAPON_ATTACH_POINTS[id];
      rig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rig.root);
      const rearWorldZ = (ap.adsPos[2] + box.max.z) * GUNPLAY_TUNING.viewmodelScale;
      assert.ok(
        rearWorldZ < -GUNPLAY_TUNING.cameraNearM,
        `${id} rearWorldZ (${rearWorldZ.toFixed(4)}) must be < -cameraNearM (-${GUNPLAY_TUNING.cameraNearM})`
      );
    }
  } finally {
    factory.dispose();
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('AudioEngine Step 4 gunshot tail, headshot/body hit, zombie groans, volume/mute, and surface impact APIs run safely', () => {
  const audio = new AudioEngine();
  audio.setMasterVolume(0.75);
  assert.equal(audio.getMasterVolume(), 0.75);
  audio.setMuted(false);
  for (const id of ALL_WEAPONS) {
    audio.playGunshot(id);
  }
  audio.playHeadshotDing();
  audio.playBodyHit();
  audio.playZombieHurt(false);
  audio.playZombieHurt(true);
  audio.playZombieDeath();
  audio.playSurfaceImpact('wood');
  audio.playSurfaceImpact('metal');
  audio.playSurfaceImpact('stone');
  audio.playSurfaceImpact('ground');
  audio.dispose();
});

test('ObjectPools tapered tracers and pooled barrel smoke wisps update and reset cleanly', () => {
  const scene = new THREE.Scene();
  const mockBox = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const mockMat = new THREE.MeshBasicMaterial();
  const mockAssets = {
    shadowDiscGeo: new THREE.CircleGeometry(0.4, 8),
    shadowDiscMat: mockMat,
    createRombieMesh: (): RombieRig => ({
      root: new THREE.Group(),
      bodyPivot: new THREE.Group(),
      headGroup: new THREE.Group(),
      torsoHitbox: new THREE.Mesh(mockBox, mockMat),
      headHitbox: new THREE.Mesh(mockBox, mockMat),
      eyesMesh: new THREE.Mesh(mockBox, mockMat),
      armL: new THREE.Mesh(mockBox, mockMat),
      armR: new THREE.Mesh(mockBox, mockMat),
      flashMaterial: new THREE.MeshLambertMaterial(),
      baseSkinColor: 0x557755,
      baseCoatColor: 0x223344,
    }),
  };

  const pools = new ObjectPools(scene, mockAssets as never);
  pools.spawnTracer(0, 1, 0, 0, 1, -12, 0x8ef9ff, 1.35);
  pools.spawnSmoke(0, 1, -1, 3, 0, 0, -1, 0xd8e2ec);
  pools.spawnSparks(0, 1, -12, 4, 0xc89658);

  // Advance effects across multiple frames until lifetime expires
  for (let i = 0; i < 40; i++) {
    pools.updateEffects(0.02);
  }

  // Wrap-around smoke capacity & clean reset
  for (let i = 0; i < 32; i++) {
    pools.spawnSmoke(0, 1, -1, 1, 0, 0.2, -1);
  }
  pools.resetAll();
  pools.dispose();
  mockBox.dispose();
  mockMat.dispose();
  mockAssets.shadowDiscGeo.dispose();
});

test('shouldAutoReloadWeapon, resolveLastWeaponSwapTarget, and computeWeaponRecoilImpulse behave cleanly', () => {
  assert.equal(shouldAutoReloadWeapon(0, 30, false), true);
  assert.equal(shouldAutoReloadWeapon(0, -1, false), true);
  assert.equal(shouldAutoReloadWeapon(0, 0, false), false);
  assert.equal(shouldAutoReloadWeapon(3, 30, false), false);
  assert.equal(shouldAutoReloadWeapon(0, 30, true), false);

  assert.equal(resolveLastWeaponSwapTarget('flintlock', null, ['flintlock']), null);
  assert.equal(resolveLastWeaponSwapTarget('rifle', 'flintlock', ['flintlock', 'rifle', 'sniper']), 'flintlock');
  assert.equal(resolveLastWeaponSwapTarget('rifle', 'shotgun', ['flintlock', 'rifle', 'sniper']), 'sniper');

  const sgHip = computeWeaponRecoilImpulse(WEAPONS.shotgun, 0, 0, 0.5, 0.1);
  const sgAds = computeWeaponRecoilImpulse(WEAPONS.shotgun, 1, 0, 0.5, 0.1);
  const smgHip = computeWeaponRecoilImpulse(WEAPONS.smg, 0, 0, 0.5, 0.1);
  assert.ok(sgHip.pitchVelRad > smgHip.pitchVelRad * 3.0);
  assert.ok(sgAds.pitchVelRad < sgHip.pitchVelRad);
  assert.ok(sgHip.kickZ > smgHip.kickZ);
});

test('Desktop mouse aim rejects >120px spike deltas and clamps pitch to [-1.35, 1.35]', () => {
  assert.equal(DESKTOP_MOUSE_MAX_DELTA, 120);
  assert.equal(DESKTOP_PITCH_LIMIT_RAD, 1.35);
  assert.equal(clampLookPitch(2.0), 1.35);
  assert.equal(clampLookPitch(-2.0), -1.35);
  assert.equal(clampLookPitch(0.5), 0.5);

  const tracker = { lastClientX: null as number | null, lastClientY: null as number | null };
  const out = { dx: 0, dy: 0, applied: false };
  computeDesktopMouseAimDelta(tracker, true, 121, 0, 0, 0, undefined, undefined, out);
  assert.equal(out.applied, false);
  computeDesktopMouseAimDelta(tracker, true, -140, 20, 0, 0, undefined, undefined, out);
  assert.equal(out.applied, false);
  computeDesktopMouseAimDelta(tracker, true, 42, -18, 0, 0, undefined, undefined, out);
  assert.equal(out.applied, true);
  assert.equal(out.dx, 42);
  assert.equal(out.dy, -18);
});

