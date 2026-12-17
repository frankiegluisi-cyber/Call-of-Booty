import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BARRICADE_CONFIG, BarricadeSystem } from './barricades';
import { calculateWaveConfig } from './state';

test('BarricadeSystem E-key placement validates obstacles, spawn zones, and spacing', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  const sys = new BarricadeSystem(scene, 6);

  const obstacles = [{ minX: -2, maxX: 2, minZ: -6, maxZ: -3 }];
  const spawns = [{ x: 10, z: 10, radius: 1.6 }];

  // 1st E press enters placement mode
  assert.equal(sys.handleInteractKey(), false);
  assert.equal(sys.isPlacing(), true);

  // Facing open ground (player at 0, 8 facing -Z -> preview at 0, 5.2)
  sys.update(0.016, cam, 0, 8, 0, 17.5, obstacles, spawns);
  assert.equal(sys.isPreviewValid(), true);

  // 2nd E press places barricade cleanly
  assert.equal(sys.handleInteractKey(), true);
  assert.equal(sys.isPlacing(), false);
  assert.equal(sys.getActiveCount(), 1);

  // Trying to place right on top of existing barricade is blocked
  assert.equal(sys.handleInteractKey(), false);
  sys.update(0.016, cam, 0, 8, 0, 17.5, obstacles, spawns);
  assert.equal(sys.isPreviewValid(), false);
  assert.equal(sys.handleInteractKey(), false);
  assert.equal(sys.getActiveCount(), 1);

  // Cancel exits preview cleanly
  sys.cancelPlacement();
  assert.equal(sys.isPlacing(), false);

  sys.dispose();
});

test('BarricadeSystem tracks 25-hit durability, hidden-until-damaged HP bar, wear tiers, and pool return', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
  const sys = new BarricadeSystem(scene, 6);

  const bar = sys.spawnAt(0, 5, 0);
  assert.ok(bar);
  assert.equal(bar.hp, 25);
  assert.equal(bar.hpBarGroup.visible, false);
  assert.equal(bar.topTier.visible, true);
  assert.equal(bar.midTier.visible, true);

  // First hit reveals floating health bar in green
  assert.equal(sys.damageBarricade(0, 1), false);
  assert.equal(bar.hp, 24);
  assert.equal(bar.hpBarGroup.visible, true);
  assert.equal(bar.hpBarFillMat.color.getHex(), 0x4caf50);

  // Drop to 16 HP -> top tier hides, amber threshold at <= 55% (13 HP)
  assert.equal(sys.damageBarricade(0, 8), false);
  assert.equal(bar.hp, 16);
  assert.equal(bar.topTier.visible, false);
  assert.equal(bar.midTier.visible, true);

  assert.equal(sys.damageBarricade(0, 4), false); // 12/25 = 0.48 -> amber
  assert.equal(bar.hpBarFillMat.color.getHex(), 0xffb300);

  // Drop to 8 HP -> mid tier hides, critical sag
  assert.equal(sys.damageBarricade(0, 4), false); // 8/25 = 0.32
  assert.equal(bar.midTier.visible, false);
  assert.ok(bar.root.scale.y < 0.9);

  // Drop to 4 HP -> red health bar
  assert.equal(sys.damageBarricade(0, 4), false);
  assert.equal(bar.hpBarFillMat.color.getHex(), 0xf44336);

  // Update decays hit flash and keeps billboard synced without error
  sys.update(0.1, cam, 0, 8, 0, 17.5, [], []);

  // Final 4 hits break the barricade and return it cleanly to pool
  assert.equal(sys.damageBarricade(0, 4), true);
  assert.equal(bar.active, false);
  assert.equal(bar.root.visible, false);
  assert.equal(bar.hpBarGroup.visible, false);
  assert.equal(sys.getActiveCount(), 0);

  sys.dispose();
});

test('BarricadeSystem oriented-box blocking and push-out works at rotated yaw', () => {
  const scene = new THREE.Scene();
  const sys = new BarricadeSystem(scene, 6);

  // Rotated 90 degrees so width (2.4m) runs along Z axis and depth (0.48m) along X axis
  sys.spawnAt(0, 0, Math.PI / 2);

  // Agent approaching from +X face within contact distance
  assert.equal(sys.findBlockingBarricade(0.7, 0.8, 0.52), 0);
  // Agent well clear in X
  assert.equal(sys.findBlockingBarricade(2.0, 0.0, 0.52), -1);

  const out = { x: 0, z: 0 };
  sys.resolveCircleCollision(0.3, 0, 0.5, out);
  assert.ok(out.x >= BARRICADE_CONFIG.depth * 0.5 + 0.49);

  sys.dispose();
});

test('Early-round wave speeds start at 1.48 m/s and defer sprinters until Wave 4+', () => {
  const w1 = calculateWaveConfig(1);
  const w2 = calculateWaveConfig(2);
  const w3 = calculateWaveConfig(3);
  const w4 = calculateWaveConfig(4);
  const w20 = calculateWaveConfig(20);

  assert.ok(Math.abs(w1.walkSpeed - 1.48) < 1e-6);
  assert.ok(Math.abs(w2.walkSpeed - 1.72) < 1e-6);
  assert.ok(Math.abs(w3.walkSpeed - 1.96) < 1e-6);
  assert.equal(w1.sprintChance, 0);
  assert.equal(w2.sprintChance, 0);
  assert.equal(w3.sprintChance, 0);
  assert.ok(w4.sprintChance >= 0.15);
  assert.equal(w20.walkSpeed, 3.9);
});
