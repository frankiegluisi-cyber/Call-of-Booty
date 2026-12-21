import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  GLB_MODEL_URLS,
  GLB_SOURCE_FILENAMES,
  GLB_WEAPON_ASSIGNMENTS,
  GLB_WORLD_PLACEMENTS,
  convertMaterialForPolicy,
  findMeshByNameOrSub,
  findObjectByName,
  normalizeObjectToBox,
  pinRootPositionXZ,
} from './glbAssets';
import { AssetFactory } from './assets';
import { ALL_WEAPONS } from './config';

test('All 7 GLB source files exist on disk and match GLB_MODEL_URLS keys', () => {
  const urlKeys = Object.keys(GLB_MODEL_URLS).sort();
  const fileKeys = Object.keys(GLB_SOURCE_FILENAMES).sort();
  assert.deepEqual(urlKeys, fileKeys);
  assert.equal(urlKeys.length, 7);
  assert.deepEqual(Object.keys(GLB_WORLD_PLACEMENTS), ['deagleDisplay']);

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  for (const key of fileKeys as Array<keyof typeof GLB_SOURCE_FILENAMES>) {
    const filePath = path.join(repoRoot, GLB_SOURCE_FILENAMES[key]);
    assert.equal(fs.existsSync(filePath), true, `Missing GLB file: ${filePath}`);
    assert.ok(fs.statSync(filePath).size > 1024, `GLB file unexpectedly empty: ${filePath}`);
  }
});

test('Every weapon in ALL_WEAPONS maps to a valid GLB URL and mesh assignment', () => {
  const validUrls = new Set<string>(Object.values(GLB_MODEL_URLS));
  assert.equal(GLB_WEAPON_ASSIGNMENTS.flintlock.meshName, 'Object_9');
  for (const weaponId of ALL_WEAPONS) {
    const assign = GLB_WEAPON_ASSIGNMENTS[weaponId];
    assert.ok(assign, `Missing GLB assignment for weapon: ${weaponId}`);
    assert.ok(validUrls.has(assign.url), `Invalid GLB URL for ${weaponId}: ${assign.url}`);
    assert.ok(assign.meshName.length > 0);
    assert.ok(assign.lengthM > 0.1 && assign.lengthM < 1.2);
  }
});

test('findObjectByName and findMeshByNameOrSub match Three.js sanitized node names', () => {
  const root = new THREE.Group();
  const container = new THREE.Group();
  container.name = 'container002_322';
  const headBone = new THREE.Object3D();
  headBone.name = 'mixamorigHead_06';
  const singleMesh = new THREE.Mesh();
  singleMesh.name = 'Object_9';
  root.add(container, headBone, singleMesh);

  assert.equal(findObjectByName(root, 'container.002_322'), container);
  assert.equal(findObjectByName(root, 'mixamorig:Head_06'), headBone);
  assert.equal(findMeshByNameOrSub(root, 'Object_9'), singleMesh);
  assert.equal(findMeshByNameOrSub(root, 'unmatched_single_mesh_name'), singleMesh);
});

test('convertMaterialForPolicy enforces MeshLambertMaterial for world and MeshPhongMaterial for weapons', () => {
  const tex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  const src = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.4,
    metalness: 0.8,
  });

  const worldMat = convertMaterialForPolicy(src, 'world', 0x808080);
  assert.equal(worldMat instanceof THREE.MeshLambertMaterial, true);
  assert.equal(worldMat instanceof THREE.MeshStandardMaterial, false);
  assert.equal(worldMat.map, tex);
  assert.ok(worldMat.color.r < 0.3 && worldMat.color.r > 0.2);

  const weaponMat = convertMaterialForPolicy(src, 'weapon');
  assert.equal(weaponMat instanceof THREE.MeshPhongMaterial, true);
  assert.equal(weaponMat.map, tex);
  assert.equal(weaponMat.fog, false);

  const foliage = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
  const foliageConverted = convertMaterialForPolicy(foliage, 'world');
  assert.equal(foliageConverted.alphaTest, 0.35);
  assert.equal(foliageConverted.transparent, false);

  src.dispose();
  foliage.dispose();
  worldMat.dispose();
  weaponMat.dispose();
  foliageConverted.dispose();
  tex.dispose();
});

test('normalizeObjectToBox scales and anchors bottom or center cleanly', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 2));
  mesh.position.set(5, 10, -3);
  const sized = normalizeObjectToBox(mesh, 2, 2, 2, 'bottom', true);
  assert.ok(Math.abs(sized.x - 2) < 0.001);
  const box = new THREE.Box3().setFromObject(mesh);
  assert.ok(Math.abs(box.min.y) < 0.001);
  assert.ok(Math.abs((box.min.x + box.max.x) * 0.5) < 0.001);
  assert.ok(Math.abs((box.min.z + box.max.z) * 0.5) < 0.001);
  mesh.geometry.dispose();
});

test('AssetFactory.setExternalModelFactory registers overrides and falls back cleanly on null or throw', () => {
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
    factory.setExternalModelFactory('flintlock', () => null);
    const fallbackNull = factory.createWeaponViewmodel('flintlock');
    assert.equal(fallbackNull.root.name, 'weapon_flintlock');

    factory.setExternalModelFactory('flintlock', () => {
      throw new Error('simulated GLB error');
    });
    const fallbackThrow = factory.createWeaponViewmodel('flintlock');
    assert.equal(fallbackThrow.root.name, 'weapon_flintlock');

    const customRoot = new THREE.Group();
    customRoot.name = 'custom_flintlock';
    const customFlash = new THREE.Mesh();
    factory.setExternalModelFactory('flintlock', (ap) => ({
      root: customRoot,
      muzzleFlash: customFlash,
      attachPoints: ap,
    }));
    const overridden = factory.createWeaponViewmodel('flintlock');
    assert.equal(overridden.root, customRoot);
  } finally {
    factory.dispose();
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('pinRootPositionXZ zeroes Hips_01 X/Z translation while preserving Y bob and other tracks', () => {
  const hipsPos = new THREE.VectorKeyframeTrack('Hips_01.position', [0, 1], [12, 95, -8, -15, 102, 24]);
  const spinePos = new THREE.VectorKeyframeTrack('Spine_02.position', [0, 1], [1, 11, 2, 1, 11, 2]);
  const srcClip = new THREE.AnimationClip('Animation', 1, [hipsPos, spinePos]);

  const pinned = pinRootPositionXZ(srcClip);
  assert.equal(pinned.name, 'Animation');
  assert.equal(pinned.duration, 1);
  assert.deepEqual(Array.from(pinned.tracks[0].values), [0, 95, 0, 0, 102, 0]);
  // Original track is not mutated
  assert.deepEqual(Array.from(hipsPos.values), [12, 95, -8, -15, 102, 24]);
  // Non-hips track is preserved
  assert.deepEqual(Array.from(pinned.tracks[1].values), [1, 11, 2, 1, 11, 2]);
});

