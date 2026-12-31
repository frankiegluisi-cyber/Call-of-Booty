import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RombieArchetype, WeaponId } from './config';
import type { ArenaBuildResult, AssetFactory, WeaponAttachPoints, WeaponViewmodelRig } from './assets';
import type { ObjectPools } from './pools';

export const DRACO_DECODER_PATH = '/draco/';

export const GLB_MODEL_URLS = {
  zombieSoldier: '/models/zombie_walk.glb',
  polyartZombies: '/models/polyart_zombies.glb',
  weaponsPack: '/models/weapons_pack.glb',
} as const;

export const GLB_SOURCE_FILENAMES: Record<keyof typeof GLB_MODEL_URLS, string> = {
  zombieSoldier: 'animated_scary_zombie_walking_loop (1).glb',
  polyartZombies: 'polyart_zombies_with_animations_free_pack (1).glb',
  weaponsPack: 'weapons_pack_lowpoly_pro (1).glb',
};

export interface PolyartZombieVariantSpec {
  rigRootName: string;
  meshName: string;
  label: string;
}

export const POLYART_ZOMBIE_VARIANTS: Record<
  RombieArchetype,
  readonly PolyartZombieVariantSpec[]
> = {
  deckhand: [
    { rigRootName: 'rig_CharRoot', meshName: 'Object_9', label: 'lpFemale_zombie_A' },
    { rigRootName: 'rig_CharRoot001', meshName: 'Object_55', label: 'lpFemale_zombie_B' },
    { rigRootName: 'rig_CharRoot005', meshName: 'Object_248', label: 'lpMale_zombie_A' },
    { rigRootName: 'rig_CharRoot006', meshName: 'Object_294', label: 'lpMale_zombie_B' },
  ],
  cutthroat: [
    { rigRootName: 'rig_CharRoot002', meshName: 'Object_105', label: 'lpFemale_zombie_C' },
    { rigRootName: 'rig_CharRoot003', meshName: 'Object_156', label: 'lpFemale_zombie_D' },
    { rigRootName: 'rig_CharRoot007', meshName: 'Object_344', label: 'lpMale_zombie_C' },
  ],
  quartermaster: [
    { rigRootName: 'rig_CharRoot004', meshName: 'Object_202', label: 'lpFemale_zombie_E' },
    { rigRootName: 'rig_CharRoot008', meshName: 'Object_390', label: 'lpMale_zombie_D' },
    { rigRootName: 'rig_CharRoot009', meshName: 'Object_436', label: 'lpMale_zombie_E' },
  ],
};

export interface GlbWeaponAssignment {
  url: string;
  meshName: string;
  lengthM: number;
  rotateX?: number;
  rotateY?: number;
  sightYOffset?: number;
}

// 8 mapped firearm meshes from weapons_pack.glb (keep raygun, lavalauncher, chaingun, harpoon_rail procedural)
export const GLB_WEAPON_ASSIGNMENTS: Partial<Record<WeaponId, GlbWeaponAssignment>> = {
  flintlock: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonM1917_M1917_0',
    lengthM: 0.34,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.006,
  },
  smg: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonMiniUzi_MiniUzi_0',
    lengthM: 0.46,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.008,
  },
  rifle: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonM4A1_M4A1_0',
    lengthM: 0.72,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.01,
  },
  cutlass_carbine: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonSCARL_SCARL_0',
    lengthM: 0.7,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.01,
  },
  shotgun: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonM1014_M1014_0',
    lengthM: 0.78,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.008,
  },
  trench_auto: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonM1873_M1873_0',
    lengthM: 0.66,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.008,
  },
  lmg: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'M249_M249_0',
    lengthM: 0.84,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.01,
  },
  sniper: {
    url: GLB_MODEL_URLS.weaponsPack,
    meshName: 'ThirdPersonAWP_AWP_0',
    lengthM: 0.96,
    rotateY: -Math.PI / 2,
    sightYOffset: 0.01,
  },
};

export type GlbMaterialRole = 'world' | 'weapon';

interface MaterialWithVisualProps extends THREE.Material {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
}

/**
 * Converts loaded glTF materials to match mandatory project rendering rules:
 * - MeshLambertMaterial for world, buildings, props, and zombies
 * - MeshPhongMaterial strictly for first-person weapon viewmodels
 */
export function convertMaterialForPolicy(
  source: THREE.Material,
  role: GlbMaterialRole,
  tintHex?: number
): THREE.MeshLambertMaterial | THREE.MeshPhongMaterial {
  const mat = source as MaterialWithVisualProps;
  const color = mat.color ? mat.color.clone() : new THREE.Color(0xffffff);
  if (tintHex !== undefined) {
    color.multiply(new THREE.Color(tintHex));
  }
  const map = mat.map ?? null;
  const emissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000);
  const emissiveMap = mat.emissiveMap ?? null;
  const hasTransparency = Boolean(mat.transparent);
  const opacity = typeof mat.opacity === 'number' ? mat.opacity : 1;
  const alphaTest =
    mat.alphaTest > 0 ? mat.alphaTest : hasTransparency && opacity >= 0.98 ? 0.35 : 0;

  if (role === 'weapon') {
    return new THREE.MeshPhongMaterial({
      color,
      map,
      emissive,
      emissiveMap,
      specular: 0x6c7d91,
      shininess: 38,
      transparent: alphaTest > 0 ? false : hasTransparency,
      opacity,
      alphaTest,
      side: mat.side,
      vertexColors: Boolean(mat.vertexColors),
      fog: false,
    });
  }

  return new THREE.MeshLambertMaterial({
    color,
    map,
    emissive,
    emissiveMap,
    transparent: alphaTest > 0 ? false : hasTransparency,
    opacity,
    alphaTest,
    side: mat.side,
    vertexColors: Boolean(mat.vertexColors),
    fog: true,
  });
}

/**
 * Minimal GLTFLoader plugin enabling `KHR_materials_pbrSpecularGlossiness`
 * so diffuse textures load cleanly before conversion to `MeshLambertMaterial`.
 */
export function createSpecGlossPlugin(parser: {
  json: { materials?: Array<Record<string, unknown>> };
  assignTexture: (
    params: Record<string, unknown>,
    mapName: string,
    mapDef: Record<string, unknown>,
    colorSpace?: THREE.ColorSpace
  ) => Promise<THREE.Texture | null>;
}) {
  return {
    name: 'KHR_materials_pbrSpecularGlossiness',
    getMaterialType(materialIndex: number) {
      const def = parser.json.materials?.[materialIndex];
      const ext = (def?.extensions as Record<string, unknown> | undefined)
        ?.KHR_materials_pbrSpecularGlossiness;
      return ext ? THREE.MeshStandardMaterial : null;
    },
    extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>) {
      const def = parser.json.materials?.[materialIndex];
      const sg = (def?.extensions as Record<string, Record<string, unknown>> | undefined)
        ?.KHR_materials_pbrSpecularGlossiness;
      if (!sg) return Promise.resolve();

      const pending: Promise<unknown>[] = [];
      materialParams.metalness = 0;
      materialParams.roughness = 0.85;
      if (Array.isArray(sg.diffuseFactor) && sg.diffuseFactor.length >= 3) {
        materialParams.color = new THREE.Color().setRGB(
          Number(sg.diffuseFactor[0]),
          Number(sg.diffuseFactor[1]),
          Number(sg.diffuseFactor[2]),
          THREE.LinearSRGBColorSpace
        );
        if (sg.diffuseFactor.length >= 4 && Number(sg.diffuseFactor[3]) < 1) {
          materialParams.opacity = Number(sg.diffuseFactor[3]);
          materialParams.transparent = true;
        }
      }
      if (sg.diffuseTexture && typeof sg.diffuseTexture === 'object') {
        pending.push(
          parser.assignTexture(
            materialParams,
            'map',
            sg.diffuseTexture as Record<string, unknown>,
            THREE.SRGBColorSpace
          )
        );
      }
      return Promise.all(pending);
    },
  };
}

/**
 * Clones an AnimationClip and pins X/Z translation on Hips root position tracks
 * to 0 while preserving Y vertical bob so the character stays centered on its hitbox.
 */
export function pinRootPositionXZ(clip: THREE.AnimationClip): THREE.AnimationClip {
  const tracks = clip.tracks.map((track) => {
    if (track.name.endsWith('.position') && /(?:^|\.)(?:mixamorig:?)?hips/i.test(track.name)) {
      const cloned = track.clone();
      const vals = cloned.values;
      for (let i = 0; i + 2 < vals.length; i += 3) {
        vals[i] = 0;
        vals[i + 2] = 0;
      }
      return cloned;
    }
    return track;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}

/**
 * Filters a combined AnimationClip so it only retains tracks targeting nodes inside `subtree`.
 * Avoids running 1,185+ multi-character tracks per AnimationMixer on mobile/laptop.
 */
export function filterClipForSubtree(
  clip: THREE.AnimationClip,
  subtree: THREE.Object3D
): THREE.AnimationClip {
  const validNames = new Set<string>();
  subtree.traverse((node) => {
    if (!node.name) return;
    validNames.add(node.name);
    validNames.add(THREE.PropertyBinding.sanitizeNodeName(node.name));
  });

  const tracks = clip.tracks.filter((track) => {
    const dotIdx = track.name.lastIndexOf('.');
    const nodePath = dotIdx >= 0 ? track.name.slice(0, dotIdx) : track.name;
    const leaf = nodePath.split('/').pop() ?? nodePath;
    const sanitizedLeaf = THREE.PropertyBinding.sanitizeNodeName(leaf);
    return validNames.has(leaf) || validNames.has(sanitizedLeaf);
  });

  return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}

const _tipPos = new THREE.Vector3();
const _tipParentInv = new THREE.Matrix4();
const _tipToParent = new THREE.Matrix4();

/**
 * Computes the barrel muzzle tip of an oriented weapon model in its parent local space
 * (or model-local space if unparented) by averaging vertices near minZ.
 */
export function computeWeaponMuzzleTip(
  model: THREE.Object3D,
  out: THREE.Vector3 = new THREE.Vector3()
): THREE.Vector3 {
  model.updateMatrixWorld(true);
  if (model.parent) {
    model.parent.updateMatrixWorld(true);
    _tipParentInv.copy(model.parent.matrixWorld).invert();
  } else {
    _tipParentInv.identity();
  }

  let minZ = Infinity;
  let maxZ = -Infinity;
  model.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos) return;
    _tipToParent.multiplyMatrices(_tipParentInv, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      _tipPos.fromBufferAttribute(pos, i).applyMatrix4(_tipToParent);
      if (_tipPos.z < minZ) minZ = _tipPos.z;
      if (_tipPos.z > maxZ) maxZ = _tipPos.z;
    }
  });

  if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
    return out.set(0, 0, -0.4);
  }

  const sizeZ = Math.max(0.001, maxZ - minZ);
  const thresholdZ = minZ + Math.max(0.02, sizeZ * 0.08);
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  model.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos) return;
    _tipToParent.multiplyMatrices(_tipParentInv, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      _tipPos.fromBufferAttribute(pos, i).applyMatrix4(_tipToParent);
      if (_tipPos.z <= thresholdZ) {
        sumX += _tipPos.x;
        sumY += _tipPos.y;
        count += 1;
      }
    }
  });

  if (count === 0) {
    return out.set(0, 0, minZ - 0.015);
  }
  return out.set(sumX / count, sumY / count, minZ - 0.015);
}

/**
 * Centers and scales an arbitrary Object3D to fit target dimensions cleanly.
 */
export function normalizeObjectToBox(
  obj: THREE.Object3D,
  targetW: number,
  targetH: number,
  targetD: number,
  anchorMode: 'center' | 'bottom' = 'bottom',
  uniform = true
): THREE.Vector3 {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (box.isEmpty()) {
    return size;
  }
  box.getSize(size);
  box.getCenter(center);

  const sx = size.x > 1e-5 ? targetW / size.x : 1;
  const sy = size.y > 1e-5 ? targetH / size.y : 1;
  const sz = size.z > 1e-5 ? targetD / size.z : 1;
  if (uniform) {
    const s = Math.min(sx, sy, sz);
    obj.scale.multiplyScalar(s);
  } else {
    obj.scale.set(obj.scale.x * sx, obj.scale.y * sy, obj.scale.z * sz);
  }

  obj.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(obj);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  obj.position.x -= scaledCenter.x;
  obj.position.z -= scaledCenter.z;
  obj.position.y -= anchorMode === 'bottom' ? scaledBox.min.y : scaledCenter.y;
  obj.updateMatrixWorld(true);
  scaledBox.getSize(size);
  return size;
}

export function findMeshByNameOrSub(root: THREE.Object3D, targetName: string): THREE.Mesh | null {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(targetName);
  let exact: THREE.Mesh | null = null;
  let partial: THREE.Mesh | null = null;
  let meshCount = 0;
  let onlyMesh: THREE.Mesh | null = null;
  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    meshCount += 1;
    onlyMesh = mesh;
    if (exact) return;
    if (mesh.name === targetName || mesh.name === sanitized) exact = mesh;
    else if (
      !partial &&
      (mesh.name.includes(targetName) || (sanitized.length > 0 && mesh.name.includes(sanitized)))
    ) {
      partial = mesh;
    }
  });
  return exact ?? partial ?? (meshCount === 1 ? onlyMesh : null);
}

export function findObjectByName(root: THREE.Object3D, targetName: string): THREE.Object3D | null {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(targetName);
  let found: THREE.Object3D | null = null;
  root.traverse((node) => {
    if (found) return;
    if (node.name === targetName || node.name === sanitized) found = node;
  });
  return found;
}

export interface GlbRuntimeStatus {
  loadedUrls: string[];
  failedUrls: string[];
  failedWeapons: string[];
  weaponsSwapped: string[];
  zombiesSwapped: number;
  worldSwapped: string[];
}

export interface GlbIntegrationContext {
  assets: AssetFactory;
  arena: ArenaBuildResult;
  pools: ObjectPools;
  viewmodels: Record<WeaponId, WeaponViewmodelRig>;
  weaponPivot: THREE.Group;
  getActiveWeapon: () => WeaponId;
  isDisposed: () => boolean;
}

export class GlbAssetManager {
  private readonly cache = new Map<string, Promise<GLTF | null>>();
  private readonly loader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly trackedGeometries: THREE.BufferGeometry[] = [];
  private readonly trackedMaterials: THREE.Material[] = [];
  private readonly trackedTextures = new Set<THREE.Texture>();
  private readonly attachedObjects: THREE.Object3D[] = [];
  private readonly restoredMeshes: THREE.Object3D[] = [];
  private readonly mixers: THREE.AnimationMixer[] = [];
  private readonly restoredVectors: Array<{ target: THREE.Vector3; prev: THREE.Vector3 }> = [];
  private readonly restoredPapRigs: Array<{
    rig: WeaponViewmodelRig;
    prevMats?: THREE.MeshPhongMaterial[];
    prevBases?: number[];
  }> = [];
  private readonly status: GlbRuntimeStatus = {
    loadedUrls: [],
    failedUrls: [],
    failedWeapons: [],
    weaponsSwapped: [],
    zombiesSwapped: 0,
    worldSwapped: [],
  };
  private disposed = false;

  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    this.loader = new GLTFLoader();
    this.loader.setDRACOLoader(this.dracoLoader);
    this.loader.register((parser) => createSpecGlossPlugin(parser as never));
    this.publishStatus();
  }

  private publishStatus(): void {
    if (typeof window !== 'undefined') {
      (window as unknown as { __glbStatus?: GlbRuntimeStatus }).__glbStatus = this.status;
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.trackedGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.trackedMaterials.push(m);
    const mv = m as MaterialWithVisualProps;
    if (mv.map) this.trackedTextures.add(mv.map);
    if (mv.emissiveMap) this.trackedTextures.add(mv.emissiveMap);
    return m;
  }

  private loadGltf(url: string): Promise<GLTF | null> {
    const existing = this.cache.get(url);
    if (existing) return existing;
    const promise = new Promise<GLTF | null>((resolve) => {
      try {
        this.loader.load(
          url,
          (gltf) => {
            if (this.disposed) {
              this.disposeRawGltf(gltf);
              resolve(null);
              return;
            }
            if (!this.status.loadedUrls.includes(url)) {
              this.status.loadedUrls.push(url);
              this.publishStatus();
            }
            resolve(gltf);
          },
          undefined,
          (err) => {
            console.warn(`[GLB] Falling back to procedural mesh for ${url}:`, err);
            if (!this.status.failedUrls.includes(url)) {
              this.status.failedUrls.push(url);
              this.publishStatus();
            }
            resolve(null);
          }
        );
      } catch (err) {
        console.warn(`[GLB] Loader threw for ${url}; falling back to procedural mesh:`, err);
        if (!this.status.failedUrls.includes(url)) {
          this.status.failedUrls.push(url);
          this.publishStatus();
        }
        resolve(null);
      }
    });
    this.cache.set(url, promise);
    return promise;
  }

  private disposeRawGltf(gltf: GLTF): void {
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const mv = m as MaterialWithVisualProps;
        mv.map?.dispose();
        mv.emissiveMap?.dispose();
        m?.dispose();
      }
    });
  }

  private buildWeaponMeshFromGltf(
    gltf: GLTF,
    meshName: string,
    lengthM: number,
    rotateX = 0,
    rotateY = 0
  ): { group: THREE.Group; material: THREE.MeshPhongMaterial } | null {
    const src = findMeshByNameOrSub(gltf.scene, meshName);
    if (!src) return null;
    const srcMat = Array.isArray(src.material) ? src.material[0] : src.material;
    if (!srcMat) return null;

    const geo = this.trackGeo(src.geometry.clone());
    // Strip skinning attributes if converting a rigged weapon to a static viewmodel
    if (geo.getAttribute('skinIndex')) geo.deleteAttribute('skinIndex');
    if (geo.getAttribute('skinWeight')) geo.deleteAttribute('skinWeight');
    geo.computeBoundingBox();

    const mat = this.trackMat(
      convertMaterialForPolicy(srcMat, 'weapon')
    ) as THREE.MeshPhongMaterial;
    const inner = new THREE.Mesh(geo, mat);
    inner.frustumCulled = false;
    inner.castShadow = false;
    inner.receiveShadow = false;
    inner.rotation.order = 'YXZ';
    inner.rotation.x = rotateX;
    inner.rotation.y = rotateY;

    const holder = new THREE.Group();
    holder.add(inner);
    holder.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(holder);
    if (rawBox.isEmpty()) return null;
    const sz = new THREE.Vector3();
    rawBox.getSize(sz);
    const maxLen = Math.max(0.001, sz.z);
    const scale = lengthM / maxLen;
    holder.scale.setScalar(scale);
    holder.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(holder);
    const finalCenter = new THREE.Vector3();
    finalBox.getCenter(finalCenter);
    holder.position.x -= finalCenter.x;
    return { group: holder, material: mat };
  }

  private anchorWeaponToAttachPoints(
    model: THREE.Object3D,
    ap: WeaponAttachPoints,
    sightYOffset = 0.008
  ): void {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    box.getCenter(center);
    model.position.x -= center.x;
    model.position.y += ap.opticMount.y - sightYOffset - box.max.y;
    const desiredDz = ap.muzzlePoint.z - box.min.z;
    const maxRearZ = ap.rightHandIK.z + 0.12;
    model.position.z += Math.min(desiredDz, maxRearZ - box.max.z);
  }

  public async loadAndIntegrateAll(ctx: GlbIntegrationContext): Promise<void> {
    const alive = () => !this.disposed && !ctx.isDisposed();
    const [polyartGltf, weaponsGltf] = await Promise.all([
      this.loadGltf(GLB_MODEL_URLS.polyartZombies).catch(() => null),
      this.loadGltf(GLB_MODEL_URLS.weaponsPack).catch(() => null),
    ]);
    if (!alive()) return;

    if (polyartGltf) {
      try {
        this.integratePolyartZombies(ctx.pools, polyartGltf);
      } catch (err) {
        console.warn('[GLB] Polyart zombies integration failed; falling back:', err);
      }
    }

    if (this.status.zombiesSwapped === 0 && alive()) {
      const soldierGltf = await this.loadGltf(GLB_MODEL_URLS.zombieSoldier).catch(() => null);
      if (soldierGltf && alive()) {
        try {
          this.integrateZombies(ctx.pools, soldierGltf);
        } catch (err) {
          console.warn('[GLB] Fallback soldier zombie integration failed; keeping procedural:', err);
        }
      }
    }

    if (weaponsGltf && alive()) {
      try {
        this.integrateWeapons(ctx, { [GLB_MODEL_URLS.weaponsPack]: weaponsGltf });
      } catch (err) {
        console.warn('[GLB] Weapons pack integration failed; keeping procedural viewmodels:', err);
      }
    }
  }

  protected integrateWeapons(
    ctx: GlbIntegrationContext,
    weaponGltfs: Record<string, GLTF | null>
  ): void {
    const ids = Object.keys(GLB_WEAPON_ASSIGNMENTS) as WeaponId[];
    for (const weaponId of ids) {
      const assign = GLB_WEAPON_ASSIGNMENTS[weaponId];
      if (!assign) continue;
      const gltf = weaponGltfs[assign.url];
      if (!gltf) continue;

      // Hot-swap into the already-mounted live viewmodel rig while preserving muzzleFlash & anchors
      const liveRig = ctx.viewmodels[weaponId];
      const builtLive = this.buildWeaponMeshFromGltf(
        gltf,
        assign.meshName,
        assign.lengthM,
        assign.rotateX ?? 0,
        assign.rotateY ?? 0
      );
      if (!builtLive) {
        console.warn(
          `[GLB] Falling back to procedural viewmodel for weapon "${weaponId}": could not build mesh "${assign.meshName}"`
        );
        if (!this.status.failedWeapons.includes(weaponId)) {
          this.status.failedWeapons.push(weaponId);
          this.publishStatus();
        }
        continue;
      }

      // Register factory so future createWeaponViewmodel() calls also use the GLB
      ctx.assets.setExternalModelFactory(weaponId, (ap) => {
        const built = this.buildWeaponMeshFromGltf(
          gltf,
          assign.meshName,
          assign.lengthM,
          assign.rotateX ?? 0,
          assign.rotateY ?? 0
        );
        if (!built) return null;
        const root = new THREE.Group();
        root.name = `weapon_${weaponId}_glb`;
        root.add(built.group);
        this.anchorWeaponToAttachPoints(built.group, ap, assign.sightYOffset ?? 0.008);
        const tip = computeWeaponMuzzleTip(built.group);
        ap.muzzlePoint.copy(tip);
        ap.muzzle.copy(tip);

        const flashMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: weaponId === 'smg' ? 0x86ffd0 : 0xffd570,
            transparent: true,
            opacity: 0.92,
          })
        );
        const flash = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.06, 0.16, 6)), flashMat);
        flash.rotation.x = -Math.PI / 2;
        flash.position.copy(tip);
        flash.visible = false;
        root.add(flash);
        return {
          root,
          muzzleFlash: flash,
          muzzleFlashMat: flashMat,
          attachPoints: ap,
          papEmissiveMats: [built.material],
          papBaseEmissives: [built.material.emissive.getHex()],
        };
      });

      if (!liveRig) continue;

      for (const child of liveRig.root.children) {
        if (child === liveRig.muzzleFlash || child.name.startsWith('attach_')) continue;
        if (child.visible) {
          child.visible = false;
          this.restoredMeshes.push(child);
        }
      }
      liveRig.root.add(builtLive.group);
      this.anchorWeaponToAttachPoints(
        builtLive.group,
        liveRig.attachPoints,
        assign.sightYOffset ?? 0.008
      );
      this.attachedObjects.push(builtLive.group);

      // Align muzzle flash & tracer origin precisely to the GLB barrel tip
      const tip = computeWeaponMuzzleTip(builtLive.group);
      this.restoredVectors.push({
        target: liveRig.muzzleFlash.position,
        prev: liveRig.muzzleFlash.position.clone(),
      });
      this.restoredVectors.push({
        target: liveRig.attachPoints.muzzlePoint,
        prev: liveRig.attachPoints.muzzlePoint.clone(),
      });
      this.restoredVectors.push({
        target: liveRig.attachPoints.muzzle,
        prev: liveRig.attachPoints.muzzle.clone(),
      });
      liveRig.muzzleFlash.position.copy(tip);
      liveRig.attachPoints.muzzlePoint.copy(tip);
      liveRig.attachPoints.muzzle.copy(tip);

      // Wire Pack-a-Punch emissive pulse cleanly onto the GLB weapon material
      this.restoredPapRigs.push({
        rig: liveRig,
        prevMats: liveRig.papEmissiveMats ? [...liveRig.papEmissiveMats] : undefined,
        prevBases: liveRig.papBaseEmissives ? [...liveRig.papBaseEmissives] : undefined,
      });
      liveRig.papEmissiveMats = [builtLive.material];
      liveRig.papBaseEmissives = [builtLive.material.emissive.getHex()];

      if (!this.status.weaponsSwapped.includes(weaponId)) {
        this.status.weaponsSwapped.push(weaponId);
        this.publishStatus();
      }
    }
  }

  private integratePolyartZombies(pools: ObjectPools, packGltf: GLTF | null): void {
    if (!packGltf) return;

    // Extract the single shared peopleColors material once (1 MeshLambertMaterial for all 10 variants)
    let rawPeopleMat: THREE.Material | null = null;
    packGltf.scene.traverse((obj) => {
      if (rawPeopleMat || !(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      if (/Line001/i.test(mesh.name)) return;
      const m = mesh.material;
      rawPeopleMat = Array.isArray(m) ? m[0] : m;
    });
    if (!rawPeopleMat) return;

    const sharedMat = this.trackMat(
      convertMaterialForPolicy(rawPeopleMat, 'world')
    ) as THREE.MeshLambertMaterial;
    sharedMat.transparent = false;
    sharedMat.alphaTest = 0;
    sharedMat.opacity = 1;
    sharedMat.depthWrite = true;
    sharedMat.emissive.setHex(0x000000);
    sharedMat.needsUpdate = true;

    const rawClip =
      packGltf.animations?.find((c) => c.name === 'Take 001' && c.duration > 0.05) ??
      packGltf.animations?.find((c) => c.duration > 0.05) ??
      null;

    interface PreparedVariant {
      rigRoot: THREE.Object3D;
      clip: THREE.AnimationClip | null;
    }

    const preparedByArchetype: Record<RombieArchetype, PreparedVariant[]> = {
      deckhand: [],
      cutthroat: [],
      quartermaster: [],
    };

    const archetypes: RombieArchetype[] = ['deckhand', 'cutthroat', 'quartermaster'];
    for (const arch of archetypes) {
      for (const spec of POLYART_ZOMBIE_VARIANTS[arch]) {
        let rigRoot = findObjectByName(packGltf.scene, spec.rigRootName);
        if (!rigRoot) {
          const meshNode = findObjectByName(packGltf.scene, spec.meshName);
          let cur: THREE.Object3D | null = meshNode;
          while (cur && !/^rig_CharRoot/i.test(cur.name)) {
            cur = cur.parent;
          }
          rigRoot = cur;
        }
        if (!rigRoot) continue;
        const filteredClip = rawClip ? filterClipForSubtree(rawClip, rigRoot) : null;
        preparedByArchetype[arch].push({
          rigRoot,
          clip: filteredClip && filteredClip.tracks.length > 0 ? filteredClip : null,
        });
      }
    }

    const archCursor: Record<RombieArchetype, number> = {
      deckhand: 0,
      cutthroat: 0,
      quartermaster: 0,
    };

    for (let i = 0; i < pools.rombies.length; i++) {
      const r = pools.rombies[i];
      if (r.rig.glbRoot) continue;

      const list = preparedByArchetype[r.archetype];
      if (!list || list.length === 0) continue;
      const variant = list[archCursor[r.archetype] % list.length];
      archCursor[r.archetype] += 1;

      const clone = SkeletonUtils.clone(variant.rigRoot);
      // Zero rig root XZ/Y translation while preserving its Z-up -> Y-up orientation quaternion
      clone.position.set(0, 0, 0);

      let headBone: THREE.Object3D | null = null;
      clone.traverse((obj) => {
        if (/Line001/i.test(obj.name)) {
          obj.visible = false;
        }
        if (!headBone && /^bip\s*head\d*_/i.test(obj.name) && !/nub/i.test(obj.name)) {
          headBone = obj;
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (/Line001/i.test(mesh.name)) {
            mesh.visible = false;
            return;
          }
          mesh.material = sharedMat;
          mesh.frustumCulled = false;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });

      const targetH = r.archetype === 'cutthroat' ? 1.74 : 1.78;
      clone.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(clone);
      if (rawBox.isEmpty()) {
        console.warn(
          `[GLB] Skipping empty polyart zombie clone for slot ${i} (${r.archetype}); keeping procedural mesh`
        );
        continue;
      }
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const hScale = targetH / Math.max(0.001, rawSize.y);
      clone.scale.multiplyScalar(hScale);
      clone.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(clone);
      if (scaledBox.isEmpty()) continue;

      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      clone.position.x -= scaledCenter.x;
      clone.position.z -= scaledCenter.z;
      clone.position.y -= scaledBox.min.y;

      let mixer: THREE.AnimationMixer | null = null;
      if (variant.clip) {
        mixer = new THREE.AnimationMixer(clone);
        const action = mixer.clipAction(variant.clip);
        action.play();
        const startOffset = (r.gaitPhase * 1.37 + i * 0.73) % Math.max(0.1, variant.clip.duration);
        action.time = startOffset;
        mixer.update(0);
        this.mixers.push(mixer);
      }

      const wrap = new THREE.Group();
      wrap.add(clone);
      r.rig.bodyPivot.add(wrap);
      r.rig.glbRoot = wrap;
      r.rig.glbHeadBone = headBone;
      r.rig.glbMixer = mixer;
      r.rig.baseCoatColor = 0xffffff;

      if (r.rig.proceduralMeshes) {
        for (const pm of r.rig.proceduralMeshes) {
          pm.visible = false;
          this.restoredMeshes.push(pm);
        }
      }
      this.attachedObjects.push(wrap);
      this.status.zombiesSwapped += 1;
    }
    this.publishStatus();
  }

  private integrateZombies(pools: ObjectPools, soldierGltf: GLTF | null): void {
    if (!soldierGltf) return;
    const baseSoldierMat = this.extractPrimaryMaterial(soldierGltf.scene, 'world');
    if (!baseSoldierMat) return;

    const configureOpaqueMat = (mat: THREE.MeshLambertMaterial, tintHex: number) => {
      mat.transparent = false;
      mat.alphaTest = 0;
      mat.opacity = 1;
      mat.depthWrite = true;
      mat.color.setHex(tintHex);
      mat.emissive.setHex(0x000000);
      mat.needsUpdate = true;
      return mat;
    };

    const archetypeTints: Record<RombieArchetype, number> = {
      deckhand: 0xffffff,
      cutthroat: 0xe6b0b0,
      quartermaster: 0xb7a6cc,
    };

    // At most 3 shared opaque MeshLambertMaterial instances (one per archetype; zero per-slot cloning)
    const archetypeMaterials: Record<RombieArchetype, THREE.MeshLambertMaterial> = {
      deckhand: configureOpaqueMat(baseSoldierMat, archetypeTints.deckhand),
      cutthroat: configureOpaqueMat(
        this.trackMat(baseSoldierMat.clone()) as THREE.MeshLambertMaterial,
        archetypeTints.cutthroat
      ),
      quartermaster: configureOpaqueMat(
        this.trackMat(baseSoldierMat.clone()) as THREE.MeshLambertMaterial,
        archetypeTints.quartermaster
      ),
    };

    const rawSoldierClip =
      soldierGltf.animations?.find((clip) => clip.name === 'mixamo.com' && clip.duration > 0.05) ??
      soldierGltf.animations?.find((clip) => clip.duration > 0.05) ??
      null;
    const walkClip = rawSoldierClip ? pinRootPositionXZ(rawSoldierClip) : null;

    for (let i = 0; i < pools.rombies.length; i++) {
      const r = pools.rombies[i];
      if (r.rig.glbRoot) continue;

      const clone = SkeletonUtils.clone(soldierGltf.scene);
      const slotMat = archetypeMaterials[r.archetype];

      clone.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        mesh.material = slotMat;
        mesh.frustumCulled = false;
      });

      // Fallback only: if the soldier GLB lacks a walk clip, pose arms out of T-pose BEFORE measuring bounds
      if (!walkClip) {
        const leftArm = findObjectByName(clone, 'LeftArm_09');
        const rightArm = findObjectByName(clone, 'RightArm_033');
        const leftFore = findObjectByName(clone, 'LeftForeArm_010');
        const rightFore = findObjectByName(clone, 'RightForeArm_034');
        if (leftArm) {
          leftArm.rotation.order = 'YXZ';
          leftArm.rotation.y -= 1.25;
          leftArm.rotation.z -= 0.22;
        }
        if (rightArm) {
          rightArm.rotation.order = 'YXZ';
          rightArm.rotation.y += 1.25;
          rightArm.rotation.z += 0.22;
        }
        if (leftFore) {
          leftFore.rotation.y -= 0.25;
          leftFore.rotation.z += 0.15;
        }
        if (rightFore) {
          rightFore.rotation.y += 0.25;
          rightFore.rotation.z -= 0.15;
        }
      }
      const headBone = findObjectByName(clone, 'Head_06');

      // Scale strictly by height so T-pose arm span never under-scales zombies
      const targetH = r.archetype === 'cutthroat' ? 1.72 : 1.78;
      clone.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(clone);
      if (rawBox.isEmpty()) {
        console.warn(
          `[GLB] Skipping empty zombie GLB clone for slot ${i} (${r.archetype}); keeping procedural mesh`
        );
        continue;
      }
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const hScale = targetH / Math.max(0.001, rawSize.y);
      clone.scale.multiplyScalar(hScale);
      clone.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(clone);
      if (scaledBox.isEmpty()) {
        console.warn(
          `[GLB] Skipping degenerate zombie GLB bounds for slot ${i} (${r.archetype}); keeping procedural mesh`
        );
        continue;
      }
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      clone.position.x -= scaledCenter.x;
      clone.position.z -= scaledCenter.z;
      clone.position.y -= scaledBox.min.y;

      let mixer: THREE.AnimationMixer | null = null;
      if (walkClip) {
        mixer = new THREE.AnimationMixer(clone);
        const action = mixer.clipAction(walkClip);
        action.play();
        action.time = r.gaitPhase % Math.max(0.1, walkClip.duration);
        mixer.update(0);
        this.mixers.push(mixer);
      }

      const wrap = new THREE.Group();
      wrap.add(clone);
      r.rig.bodyPivot.add(wrap);
      r.rig.glbRoot = wrap;
      r.rig.glbHeadBone = headBone;
      r.rig.glbMixer = mixer;
      r.rig.baseCoatColor = archetypeTints[r.archetype];

      if (r.rig.proceduralMeshes) {
        for (const pm of r.rig.proceduralMeshes) {
          pm.visible = false;
          this.restoredMeshes.push(pm);
        }
      }
      this.attachedObjects.push(wrap);
      this.status.zombiesSwapped += 1;
    }
    this.publishStatus();
  }

  private extractPrimaryMaterial(root: THREE.Object3D, role: GlbMaterialRole): THREE.MeshLambertMaterial | null {
    let found: THREE.Material | null = null;
    root.traverse((obj) => {
      if (found || !(obj as THREE.Mesh).isMesh) return;
      const m = (obj as THREE.Mesh).material;
      found = Array.isArray(m) ? m[0] : m;
    });
    if (!found) return null;
    return this.trackMat(convertMaterialForPolicy(found, role)) as THREE.MeshLambertMaterial;
  }

  public dispose(): void {
    this.disposed = true;
    for (const m of this.mixers) {
      m.stopAllAction();
      m.uncacheRoot(m.getRoot());
    }
    this.mixers.length = 0;

    for (const obj of this.attachedObjects) {
      obj.parent?.remove(obj);
    }
    this.attachedObjects.length = 0;

    for (const pm of this.restoredMeshes) {
      pm.visible = true;
    }
    this.restoredMeshes.length = 0;

    for (const rv of this.restoredVectors) {
      rv.target.copy(rv.prev);
    }
    this.restoredVectors.length = 0;

    for (const rp of this.restoredPapRigs) {
      rp.rig.papEmissiveMats = rp.prevMats;
      rp.rig.papBaseEmissives = rp.prevBases;
    }
    this.restoredPapRigs.length = 0;

    for (const g of this.trackedGeometries) g.dispose();
    this.trackedGeometries.length = 0;

    for (const m of this.trackedMaterials) m.dispose();
    this.trackedMaterials.length = 0;

    for (const t of this.trackedTextures) t.dispose();
    this.trackedTextures.clear();

    for (const pendingGltf of this.cache.values()) {
      void pendingGltf.then((gltf) => {
        if (gltf) this.disposeRawGltf(gltf);
      });
    }

    this.dracoLoader.dispose();
    this.cache.clear();
    if (typeof window !== 'undefined') {
      delete (window as unknown as { __glbStatus?: GlbRuntimeStatus }).__glbStatus;
    }
  }
}
