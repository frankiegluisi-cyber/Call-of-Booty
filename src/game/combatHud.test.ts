import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CombatHudController,
  computeDamageIndicatorBearingDeg,
  computeDamageVignetteOpacity,
  RETICLE_HIT_POOL_SIZE,
} from './combatHud';
import { DEFAULT_WEAPON_ATTACH_POINTS } from './assets';
import { WeaponId } from './config';

test('computeDamageIndicatorBearingDeg maps front, right, left, behind, and rotated yaw accurately', () => {
  // Player at (0, 0), yaw = 0 -> facing North (0, -1), right = (+1, 0)
  const front = computeDamageIndicatorBearingDeg(0, 0, 0, 0, -5);
  assert.ok(Math.abs(front) < 1e-6, `front expected 0, got ${front}`);

  const right = computeDamageIndicatorBearingDeg(0, 0, 0, 5, 0);
  assert.ok(Math.abs(right - 90) < 1e-6, `right expected +90, got ${right}`);

  const left = computeDamageIndicatorBearingDeg(0, 0, 0, -5, 0);
  assert.ok(Math.abs(left + 90) < 1e-6, `left expected -90, got ${left}`);

  const behind = computeDamageIndicatorBearingDeg(0, 0, 0, 0, 5);
  assert.ok(Math.abs(Math.abs(behind) - 180) < 1e-6, `behind expected ±180, got ${behind}`);

  // Rotate player 90 deg CCW (yaw = +PI/2): now facing West (-1, 0), right = North (0, -1)
  const northWhenFacingWest = computeDamageIndicatorBearingDeg(0, 0, Math.PI / 2, 0, -5);
  assert.ok(
    Math.abs(northWhenFacingWest - 90) < 1e-4,
    `expected +90 when facing West and hit from North, got ${northWhenFacingWest}`
  );
});

test('computeDamageVignetteOpacity stays clear at healthy HP, intensifies at low HP, and fades on regen', () => {
  assert.equal(computeDamageVignetteOpacity(100, 100, 0, 0), 0);
  assert.equal(computeDamageVignetteOpacity(80, 100, 0, 0), 0);

  const hitFlash = computeDamageVignetteOpacity(90, 100, 0.8, 0);
  assert.ok(hitFlash > 0.4);

  const critical = computeDamageVignetteOpacity(20, 100, 0, 1.0);
  assert.ok(critical > 0.3 && critical <= 0.88);

  // Cleared once health regenerates above 75% and hit flash decays
  assert.equal(computeDamageVignetteOpacity(100, 100, 0, 5.0), 0);
});

test('DEFAULT_WEAPON_ATTACH_POINTS exposes clean GLB-ready attach points for every weapon', () => {
  const weapons: WeaponId[] = ['flintlock', 'smg', 'rifle', 'shotgun', 'sniper'];
  for (const id of weapons) {
    const ap = DEFAULT_WEAPON_ATTACH_POINTS[id];
    assert.ok(ap, `missing attach points for ${id}`);
    assert.ok(ap.rootScale > 0);
    assert.ok(ap.muzzlePoint.z < 0, `muzzlePoint for ${id} should point forward (-Z)`);
    assert.equal(ap.hipPos.length, 3);
    assert.equal(ap.adsPos.length, 3);
  }
});

test('CombatHudController pools up to 10 crosshair hit markers, expires after 0.45s, and resets cleanly', () => {
  const hud = new CombatHudController();
  assert.equal(RETICLE_HIT_POOL_SIZE, 10);
  assert.equal(hud.getActiveReticleHitCount(), 0);

  for (let i = 0; i < 14; i++) {
    hud.spawnReticleHitMarker(i === 0 ? 50 : 10, i / 14);
  }
  assert.equal(hud.getActiveReticleHitCount(), RETICLE_HIT_POOL_SIZE);

  // Partial update keeps active markers alive
  hud.update(0.2, 0, 0, 0, 100, 100, 0, 0.2);
  assert.equal(hud.getActiveReticleHitCount(), RETICLE_HIT_POOL_SIZE);

  // Completing 0.45s expires all slots
  hud.update(0.3, 0, 0, 0, 100, 100, 0, 0.5);
  assert.equal(hud.getActiveReticleHitCount(), 0);

  // Pause/reset immediately clears active markers
  hud.spawnReticleHitMarker(10, 0.5);
  assert.equal(hud.getActiveReticleHitCount(), 1);
  hud.reset();
  assert.equal(hud.getActiveReticleHitCount(), 0);
});
