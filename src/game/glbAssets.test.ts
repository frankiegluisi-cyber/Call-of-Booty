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
  POLYART_ZOMBIE_VARIANTS,
  computeWeaponMuzzleTip,
  convertMaterialForPolicy,
  filterClipForSubtree,
  findMeshByNameOrSub,
  findObjectByName,
  normalizeObjectToBox,
  pinRootPositionXZ,
} from './glbAssets';
import { AssetFactory } from './assets';

test('All 3 GLB packs (polyartZombies, weaponsPack, zombieSoldier) are registered and exist on disk', () => {
  const urlKeys = Object.keys(GLB_MODEL_URLS).sort();
  const fileKeys = Object.keys(GLB_SOURCE_FILENAMES).sort();
  assert.deepEqual(urlKeys, ['polyartZombies', 'weaponsPack', 'zombieSoldier']);
  assert.deepEqual(fileKeys, ['polyartZombies', 'weaponsPack', 'zombieSoldier']);

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  for (const key of fileKeys as Array<keyof typeof GLB_SOURCE_FILENAMES>) {
    const filePath = path.join(repoRoot, GLB_SOURCE_FILENAMES[key]);
    assert.equal(fs.existsSync(filePath), true, `Missing GLB file: ${filePath}`);
    assert.ok(fs.statSync(filePath).size > 1024, `GLB file unexpectedly empty: ${filePath}`);
  }
});

test('GLB_WEAPON_ASSIGNMENTS maps 8 firearms and keeps 4 wonder weapons procedural', () => {
  const expected: Record<string, string> = {
    flintlock: 'ThirdPersonM1917_M1917_0',
    smg: 'ThirdPersonMiniUzi_MiniUzi_0',
    rifle: 'ThirdPersonM4A1_M4A1_0',
    cutlass_carbine: 'ThirdPersonSCARL_SCARL_0',
    shotgun: 'ThirdPersonM1014_M1014_0',
    trench_auto: 'ThirdPersonM1873_M1873_0',
    lmg: 'M249_M249_0',
    sniper: 'ThirdPersonAWP_AWP_0',
  };
  assert.deepEqual(Object.keys(GLB_WEAPON_ASSIGNMENTS).sort(), Object.keys(expected).sort());
  for (const [id, meshName] of Object.entries(expected)) {
    const assign = GLB_WEAPON_ASSIGNMENTS[id as keyof typeof GLB_WEAPON_ASSIGNMENTS];
    assert.ok(assign, `Missing assignment for ${id}`);
    assert.equal(assign.url, GLB_MODEL_URLS.weaponsPack);
    assert.equal(assign.meshName, meshName);
    assert.equal(assign.rotateY, -Math.PI / 2);
  }
  assert.equal(GLB_WEAPON_ASSIGNMENTS.raygun, undefined);
  assert.equal(GLB_WEAPON_ASSIGNMENTS.lavalauncher, undefined);
  assert.equal(GLB_WEAPON_ASSIGNMENTS.chaingun, undefined);
  assert.equal(GLB_WEAPON_ASSIGNMENTS.harpoon_rail, undefined);
});

test('POLYART_ZOMBIE_VARIANTS maps all 10 variants across deckhand, cutthroat, and quartermaster', () => {
  assert.deepEqual(
    POLYART_ZOMBIE_VARIANTS.deckhand.map((v) => v.meshName),
    ['Object_9', 'Object_55', 'Object_248', 'Object_294']
  );
  assert.deepEqual(
    POLYART_ZOMBIE_VARIANTS.cutthroat.map((v) => v.meshName),
    ['Object_105', 'Object_156', 'Object_344']
  );
  assert.deepEqual(
    POLYART_ZOMBIE_VARIANTS.quartermaster.map((v) => v.meshName),
    ['Object_202', 'Object_390', 'Object_436']
  );
});

test('filterClipForSubtree keeps only tracks targeting nodes inside subtree and computeWeaponMuzzleTip finds barrel tip', () => {
  const rigA = new THREE.Group();
  rigA.name = 'rig_CharRoot';
  const boneA = new THREE.Object3D();
  boneA.name = 'bip_Head_07';
  rigA.add(boneA);

  const trackA = new THREE.QuaternionKeyframeTrack('bip_Head_07.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  const trackB = new THREE.QuaternionKeyframeTrack('bip_Head001_046.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  const clip = new THREE.AnimationClip('Take 001', 1, [trackA, trackB]);
  const filtered = filterClipForSubtree(clip, rigA);
  assert.equal(filtered.tracks.length, 1);
  assert.equal(filtered.tracks[0].name, 'bip_Head_07.quaternion');

  const parent = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.8));
  barrel.position.set(0, 0.05, -0.4);
  parent.add(barrel);
  const tip = computeWeaponMuzzleTip(barrel);
  assert.ok(Math.abs(tip.x) < 0.001);
  assert.ok(Math.abs(tip.y - 0.05) < 0.001);
  assert.ok(tip.z < -0.8 && tip.z > -0.85);
  barrel.geometry.dispose();
});

test('findObjectByName and findMeshByNameOrSub match Three.js sanitized node names', () => {
  const root = new THREE.Group();
  const crate = new THREE.Group();
  crate.name = 'crate002_322';
  const headBone = new THREE.Object3D();
  headBone.name = 'mixamorigHead_06';
  const singleMesh = new THREE.Mesh();
  singleMesh.name = 'Object_9';
  root.add(crate, headBone, singleMesh);

  assert.equal(findObjectByName(root, 'crate.002_322'), crate);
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

