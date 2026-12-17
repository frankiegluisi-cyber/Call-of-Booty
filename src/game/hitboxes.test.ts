import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createHitResult,
  HITBOX_SPEC,
  HitboxTarget,
  raycastRombies,
  raySphereIntersect,
  rayVerticalCapsuleIntersect,
} from './hitboxes';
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

  // Hit upper hemisphere cap slightly above bodyTopY
  const capT = rayVerticalCapsuleIntersect(0, 1.5, 6, 0, 0, -1, 0, 0.34, 1.32, 0, 0.34, 40);
  assert.ok(capT > 5.66 && capT < 6.0);

  // Miss cleanly to the side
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
  assert.equal(out.targetId, 2); // Closer active target, skipping inactive id 0
  assert.equal(out.zone, 'head');
  assert.equal(out.damageMultiplier, HITBOX_SPEC.headshotMultiplier);

  // Aim at torso height
  origin.y = 0.9;
  const hitBody = raycastRombies(origin, dir, targets, targets.length, 50, out);
  assert.equal(hitBody, true);
  assert.equal(out.targetId, 2);
  assert.equal(out.zone, 'body');
  assert.equal(out.damageMultiplier, HITBOX_SPEC.bodyMultiplier);

  // Occluded by wall at maxDist = 4.0
  const occluded = raycastRombies(origin, dir, targets, targets.length, 4.0, out);
  assert.equal(occluded, false);
  assert.equal(out.hit, false);
});

test('raycastRombies favors headshot on grazing chin/neck rays and scales quartermaster hitboxes', () => {
  const targets: HitboxTarget[] = [{ id: 7, active: true, x: 0, y: 0, z: -8, scale: 1.22 }];
  const out = createHitResult();

  // Grazing ray near scaled neck/chin height (bodyTop ~ 1.61 + 0.34*1.22, head ~ 2.01)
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

  // Sprinting overrides ADS smoothly
  for (let i = 0; i < 30; i++) {
    ctrl.update(0.016, cam, vm, 1, true);
  }
  assert.ok(ctrl.getAdsAlpha() < 0.1);
  assert.ok(cam.fov > 72);

  ctrl.reset(cam);
  assert.equal(ctrl.getAdsAlpha(), 0);
  assert.equal(cam.fov, DEFAULT_ADS_PROFILE.hipFov);
});
