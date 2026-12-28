import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createHitResult,
  HITBOX_SPEC,
  HitboxTarget,
  raycastArenaObstacles,
  raycastArmoryDoors,
  raycastArmoryWindows,
  raycastRombies,
  raycastRombiesPiercing,
  raySphereIntersect,
  rayVerticalCapsuleIntersect,
} from './hitboxes';
import { createInitialArmoryDoors, createInitialArmoryWindows, damageArmoryDoor } from './armory';
import { CrosshairAdsController, DEFAULT_ADS_PROFILE } from './crosshairAds';

test('raySphereIntersect hits front surface and misses away-pointing or out-of-range rays', () => {
  const hitT = raySphereIntersect(0, 1.65, 5, 0, 0, -1, 0, 1.65, 0, 0.25, 50);
  assert.ok(Math.abs(hitT - 4.75) < 1e-6);

  const missAway = raySphereIntersect(0, 1.65, 5, 0, 0, 1, 0, 1.65, 0, 0.25, 50);
  assert.equal(missAway, -1);

  const missShort = raySphereIntersect(0, 1.65, 5, 0, 0, -1, 0, 1.65, 0, 0.25, 4.5);
  assert.equal(missShort, -1);
});

test('rayVerticalCapsuleIntersect hits cylindrical torso and spherical endcaps', () => {
  const torsoT = rayVerticalCapsuleIntersect(0, 0.85, 6, 0, 0, -1, 0, 0.34, 1.32, 0, 0.34, 40);
  assert.ok(Math.abs(torsoT - 5.66) < 1e-6);

  const capT = rayVerticalCapsuleIntersect(0, 1.5, 6, 0, 0, -1, 0, 0.34, 1.32, 0, 0.34, 40);
  assert.ok(capT > 5.66 && capT < 6.0);

  const missT = rayVerticalCapsuleIntersect(0.5, 0.85, 6, 0, 0, -1, 0, 0.34, 1.32, 0, 0.34, 40);
  assert.equal(missT, -1);
});

test('raycastRombies distinguishes headshots, body hits, closest targets, and ignores inactive slots', () => {
  const targets: HitboxTarget[] = [
    { id: 0, active: false, x: 0, y: 0, z: -3, scale: 1 },
    { id: 1, active: true, x: 0, y: 0, z: -10, scale: 1 },
    { id: 2, active: true, x: 0, y: 0, z: -6, scale: 1 },
  ];
  const out = createHitResult();
  const origin = new THREE.Vector3(0, HITBOX_SPEC.headOffsetY, 0);
  const dir = new THREE.Vector3(0, 0, -1);

  const hitHead = raycastRombies(origin, dir, targets, targets.length, 50, out);
  assert.equal(hitHead, true);
  assert.equal(out.targetId, 2);
  assert.equal(out.zone, 'head');
  assert.equal(out.damageMultiplier, HITBOX_SPEC.headshotMultiplier);

  origin.y = 0.9;
  const hitBody = raycastRombies(origin, dir, targets, targets.length, 50, out);
  assert.equal(hitBody, true);
  assert.equal(out.targetId, 2);
  assert.equal(out.zone, 'body');
  assert.equal(out.damageMultiplier, HITBOX_SPEC.bodyMultiplier);

  const occluded = raycastRombies(origin, dir, targets, targets.length, 4.0, out);
  assert.equal(occluded, false);
  assert.equal(out.hit, false);
});

test('raycastRombies favors headshot on grazing chin/neck rays and scales quartermaster hitboxes', () => {
  const targets: HitboxTarget[] = [{ id: 7, active: true, x: 0, y: 0, z: -8, scale: 1.22 }];
  const out = createHitResult();

  const origin = new THREE.Vector3(0, 1.88, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const hit = raycastRombies(origin, dir, targets, targets.length, 40, out);
  assert.equal(hit, true);
  assert.equal(out.zone, 'head');
});

test('CrosshairAdsController smoothly blends FOV, viewmodel pose, and scales ADS mouse sensitivity', () => {
  const ctrl = new CrosshairAdsController(DEFAULT_ADS_PROFILE, {
    top: null,
    bottom: null,
    left: null,
    right: null,
    pip: null,
    hitmarker: null,
  });
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  const vm = new THREE.Group();

  assert.equal(ctrl.getMouseSensitivity(1.0), 1.0);

  ctrl.setAdsHeld(true);
  for (let i = 0; i < 30; i++) {
    ctrl.update(0.016, cam, vm, 0, false);
  }

  assert.ok(ctrl.getAdsAlpha() > 0.9);
  assert.ok(cam.fov < 56);
  assert.ok(Math.abs(vm.position.x) < 0.03);
  assert.ok(ctrl.getMouseSensitivity(1.0) < 0.55);

  for (let i = 0; i < 30; i++) {
    ctrl.update(0.016, cam, vm, 1, true);
  }
  assert.ok(ctrl.getAdsAlpha() < 0.1);
  assert.ok(cam.fov > 72);

  ctrl.reset(cam);
  assert.equal(ctrl.getAdsAlpha(), 0);
  assert.equal(cam.fov, DEFAULT_ADS_PROFILE.hipFov);
});

test('raycastRombiesPiercing returns up to maxHits targets sorted closest to farthest', () => {
  const targets: HitboxTarget[] = [
    { id: 10, active: true, x: 0, y: 0, z: -18, scale: 1 },
    { id: 11, active: true, x: 0, y: 0, z: -6, scale: 1 },
    { id: 12, active: true, x: 0, y: 0, z: -12, scale: 1 },
    { id: 13, active: true, x: 0, y: 0, z: -24, scale: 1 },
  ];
  const results = [createHitResult(), createHitResult(), createHitResult()];
  const origin = new THREE.Vector3(0, HITBOX_SPEC.headOffsetY, 0);
  const dir = new THREE.Vector3(0, 0, -1);

  const count = raycastRombiesPiercing(origin, dir, targets, targets.length, 60, 3, results);
  assert.equal(count, 3);
  assert.equal(results[0].targetId, 11);
  assert.equal(results[1].targetId, 12);
  assert.equal(results[2].targetId, 10);
});

test('Expanded Armory firing windows allow eye-level bullets cleanly while sill, lintel, and solid walls block shots', () => {
  // 1. Inside Armory firing South through SE window (x in [2.8, 7.2], y in [1.15, 2.35], wall z = 6.55)
  const seEye = raycastArenaObstacles(
    new THREE.Vector3(5.0, 1.65, 0),
    new THREE.Vector3(0, 0, 1),
    15,
    true
  );
  assert.ok(seEye > 10, `Expected unobstructed shot through SE window, got dist=${seEye}`);

  // 2. Inside Armory firing North through NW window (x in [-7.6, -5.4], y in [1.15, 2.35])
  const nwEye = raycastArenaObstacles(
    new THREE.Vector3(-6.5, 1.65, 0),
    new THREE.Vector3(0, 0, -1),
    15,
    true
  );
  assert.ok(nwEye > 10, `Expected unobstructed shot through NW window, got dist=${nwEye}`);

  // 3. Inside Room A firing East through West Doorway opening (wall x=-10.0..-9.55, door span z in [2.0, 4.0])
  const westEye = raycastArenaObstacles(
    new THREE.Vector3(-12, 1.65, 3.0),
    new THREE.Vector3(1, 0, 0),
    12,
    true
  );
  assert.equal(westEye, 12, `Expected unobstructed shot through West doorway into Armory, got dist=${westEye}`);

  // 4. Lower sill (y = 0.65) and upper lintel (y = 2.85) MUST block bullets at South wall z = 6.55
  const seSill = raycastArenaObstacles(
    new THREE.Vector3(5.0, 0.65, 0),
    new THREE.Vector3(0, 0, 1),
    15,
    true
  );
  assert.ok(Math.abs(seSill - 6.55) < 0.05, `Expected sill block at 6.55m, got ${seSill}`);

  const seLintel = raycastArenaObstacles(
    new THREE.Vector3(5.0, 2.85, 0),
    new THREE.Vector3(0, 0, 1),
    15,
    true
  );
  assert.ok(Math.abs(seLintel - 6.55) < 0.05, `Expected lintel block at 6.55m, got ${seLintel}`);

  // 5. Solid East wall segment (z = -3.5) blocks eye-level shots at x = 9.55
  const eastSolid = raycastArenaObstacles(
    new THREE.Vector3(0, 1.65, -3.5),
    new THREE.Vector3(1, 0, 0),
    20,
    true
  );
  assert.ok(Math.abs(eastSolid - 9.55) < 0.05, `Expected East solid wall block at 9.55m, got ${eastSolid}`);
});

test('raycastArmoryDoors and raycastArmoryWindows pass gunfire through open ports/window openings while blocking sills, stiles, and slabs', () => {
  const doors = createInitialArmoryDoors();
  const windows = createInitialArmoryWindows();
  const dirSouth = new THREE.Vector3(0, 0, 1);
  const dirWest = new THREE.Vector3(-1, 0, 0);
  const dirEast = new THREE.Vector3(1, 0, 0);

  // Shooting straight through closed West & East door firing viewports (y = 1.35) passes freely
  assert.equal(raycastArmoryDoors(new THREE.Vector3(0, 1.35, doors[0].z), dirWest, 20, doors), 20);
  assert.equal(raycastArmoryDoors(new THREE.Vector3(0, 1.35, doors[1].z), dirEast, 20, doors), 20);

  // Shooting through Armory South boarded window opening (y = 1.35, x = 0) passes freely even with all 6 boards intact
  assert.equal(raycastArmoryWindows(new THREE.Vector3(0, 1.35, 0), dirSouth, 20, windows), 20);

  // Lower door slab (y = 0.65), upper door slab (y = 2.1), and side stile (z = doors[0].z + 0.85, y = 1.35) block shots near x = -9.55
  const lowHit = raycastArmoryDoors(new THREE.Vector3(0, 0.65, doors[0].z), dirWest, 20, doors);
  assert.ok(lowHit > 9.5 && lowHit < 9.75, `Expected West door lower slab hit near 9.55, got ${lowHit}`);

  const highHit = raycastArmoryDoors(new THREE.Vector3(0, 2.1, doors[0].z), dirWest, 20, doors);
  assert.ok(highHit > 9.5 && highHit < 9.75, `Expected West door upper slab hit near 9.55, got ${highHit}`);

  const stileHit = raycastArmoryDoors(new THREE.Vector3(0, 1.35, doors[0].z + 0.85), dirWest, 20, doors);
  assert.ok(stileHit > 9.5 && stileHit < 9.75, `Expected West door stile hit near 9.55, got ${stileHit}`);

  // Waist-high South window sill (y = 0.65) and overhead lintel (y = 2.6) block shots near z = 6.55
  const southSillHit = raycastArmoryWindows(new THREE.Vector3(0, 0.65, 0), dirSouth, 20, windows);
  assert.ok(southSillHit > 6.5 && southSillHit < 6.65, `Expected South window sill hit near 6.55, got ${southSillHit}`);

  const southLintelHit = raycastArmoryWindows(new THREE.Vector3(0, 2.6, 0), dirSouth, 20, windows);
  assert.ok(southLintelHit > 6.5 && southLintelHit < 6.65, `Expected South window lintel hit near 6.55, got ${southLintelHit}`);

  // Opening or breaking West door lets even low shots pass straight through
  doors[0].unlocked = true;
  doors[0].isOpen = true;
  assert.equal(raycastArmoryDoors(new THREE.Vector3(0, 0.65, doors[0].z), dirWest, 20, doors), 20);
  doors[0].isOpen = false;
  for (let i = 0; i < 30; i++) damageArmoryDoor(doors[0], 1);
  assert.equal(raycastArmoryDoors(new THREE.Vector3(0, 0.65, doors[0].z), dirWest, 20, doors), 20);
});

test('CrosshairAdsController applies shotgun FOV punch and decays smoothly back to hip FOV', () => {
  const ctrl = new CrosshairAdsController(DEFAULT_ADS_PROFILE, {
    top: null,
    bottom: null,
    left: null,
    right: null,
    pip: null,
    hitmarker: null,
  });
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  const vm = new THREE.Group();

  ctrl.onWeaponFire(1.2, 3.4);
  ctrl.update(0.016, cam, vm, 0, false);
  assert.ok(cam.fov > DEFAULT_ADS_PROFILE.hipFov + 1.5);

  for (let i = 0; i < 40; i++) {
    ctrl.update(0.016, cam, vm, 0, false);
  }
  assert.ok(Math.abs(cam.fov - DEFAULT_ADS_PROFILE.hipFov) < 0.15);
});
