import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_OBSTACLES, CONFIG, WeaponId } from './config';
import type { ArenaBuildResult, AssetFactory, WeaponViewmodelRig } from './assets';
import type { ObjectPools } from './pools';

export const DRACO_DECODER_PATH = '/draco/';

export const GLB_MODEL_URLS = {
  botanicPistol: '/models/botanic_pistol.glb',
  printstreamWeapons: '/models/printstream_weapons.glb',
  scifiWeapons: '/models/scifi_weapons.glb',
  treasureChest: '/models/treasure_chest.glb',
  zombieSoldier: '/models/zombie_walk.glb',
  zombieFemale: '/models/zombie_female.glb',
  containersBarrels: '/models/containers_barrels.glb',
} as const;

export const GLB_SOURCE_FILENAMES: Record<keyof typeof GLB_MODEL_URLS, string> = {
  botanicPistol: 'stylized_low_poly_botanic_pistol (1).glb',
  printstreamWeapons: 'printstream_weapons_pack (1).glb',
  scifiWeapons: 'sci-fi_weapon_collection__lowpoly_stylized_pack (1).glb',
  treasureChest: 'treasure_chest (1).glb',
  zombieSoldier: 'animated_scary_zombie_walking_loop (1).glb',
  zombieFemale: 'zombie_female_model (1).glb',
  containersBarrels: 'modular_containers_and_barrells_pack_game_ready (1).glb',
};

export const GLB_WEAPON_ASSIGNMENTS: Record<
  WeaponId,
  { url: string; meshName: string; lengthM: number; rotateX?: number; rotateY?: number }
> = {
  flintlock: {
    url: GLB_MODEL_URLS.botanicPistol,
    meshName: 'Object_9',
    lengthM: 0.3,
    rotateY: Math.PI,
  },
  rifle: {
    url: GLB_MODEL_URLS.printstreamWeapons,
    meshName: 'm4a1_s_Printstream_M4A1-S_0',
    lengthM: 0.68,
    rotateY: Math.PI,
  },
  smg: {
    url: GLB_MODEL_URLS.printstreamWeapons,
    meshName: 'usp-s_Printstream_USP-S_0',
    lengthM: 0.48,
    rotateY: Math.PI,
  },
  raygun: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_27_Atlas_0',
    lengthM: 0.38,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
  shotgun: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_6_Atlas_0',
    lengthM: 0.62,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
  lmg: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_14_Atlas_0',
    lengthM: 0.72,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
  sniper: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_22_Atlas_0',
    lengthM: 0.86,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
  lavalauncher: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_7_Atlas_0',
    lengthM: 0.6,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
  chaingun: {
    url: GLB_MODEL_URLS.scifiWeapons,
    meshName: 'Spacegun_12_Atlas_0',
    lengthM: 0.7,
    rotateX: -Math.PI / 2,
    rotateY: Math.PI / 2,
  },
};

export const GLB_WORLD_PLACEMENTS = {
  deagleDisplay: { x: 3.22, y: 1.07, z: -4.42, rotY: 0.55, lengthM: 0.34 },
} as const;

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
 * (required by `zombie (1).glb`) so diffuse textures load cleanly before conversion
 * to `MeshLambertMaterial`.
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

function normalizeGeometryForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  // Strip attributes outside position/normal/uv so mergeGeometries succeeds consistently
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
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
  ): THREE.Group | null {
    const src = findMeshByNameOrSub(gltf.scene, meshName);
    if (!src) return null;
    const srcMat = Array.isArray(src.material) ? src.material[0] : src.material;
    if (!srcMat) return null;

    const geo = this.trackGeo(src.geometry.clone());
    // Strip skinning attributes if converting a rigged weapon (botanic pistol) to a static viewmodel
    if (geo.getAttribute('skinIndex')) geo.deleteAttribute('skinIndex');
    if (geo.getAttribute('skinWeight')) geo.deleteAttribute('skinWeight');
    geo.computeBoundingBox();

    const mat = this.trackMat(convertMaterialForPolicy(srcMat, 'weapon'));
    const inner = new THREE.Mesh(geo, mat);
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
    holder.position.y -= finalCenter.y;
    holder.position.z -= finalCenter.z;
    return holder;
  }

  private buildMergedStaticGroup(
    root: THREE.Object3D,
    role: GlbMaterialRole,
    tintHex?: number
  ): THREE.Group {
    root.updateMatrixWorld(true);
    const buckets = new Map<
      string,
      { mat: THREE.MeshLambertMaterial | THREE.MeshPhongMaterial; geos: THREE.BufferGeometry[] }
    >();
    const convertedMats = new Map<string, THREE.MeshLambertMaterial | THREE.MeshPhongMaterial>();

    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!srcMat) return;
      let mat = convertedMats.get(srcMat.uuid);
      if (!mat) {
        mat = this.trackMat(convertMaterialForPolicy(srcMat, role, tintHex));
        convertedMats.set(srcMat.uuid, mat);
      }
      const g = normalizeGeometryForMerge(mesh.geometry);
      g.applyMatrix4(mesh.matrixWorld);
      const bucket = buckets.get(mat.uuid) ?? { mat, geos: [] };
      bucket.geos.push(g);
      buckets.set(mat.uuid, bucket);
    });

    const group = new THREE.Group();
    for (const { mat, geos } of buckets.values()) {
      if (geos.length === 0) continue;
      if (geos.length === 1) {
        const m = new THREE.Mesh(this.trackGeo(geos[0]), mat);
        group.add(m);
        continue;
      }
      try {
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (merged) {
          group.add(new THREE.Mesh(this.trackGeo(merged), mat));
        }
      } catch {
        for (const g of geos) {
          group.add(new THREE.Mesh(this.trackGeo(g), mat));
        }
      }
    }
    return group;
  }

  private cloneSubObjectWorldBaked(
    node: THREE.Object3D,
    matCache: Map<string, THREE.MeshLambertMaterial>,
    tintHex?: number
  ): THREE.Group {
    const out = new THREE.Group();
    node.updateMatrixWorld(true);
    const invParent = new THREE.Matrix4().copy(node.matrixWorld).invert();
    const rel = new THREE.Matrix4();

    node.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!srcMat) return;
      const key = `${srcMat.uuid}_${tintHex ?? 'none'}`;
      let mat = matCache.get(key);
      if (!mat) {
        mat = this.trackMat(convertMaterialForPolicy(srcMat, 'world', tintHex)) as THREE.MeshLambertMaterial;
        matCache.set(key, mat);
      }
      const g = this.trackGeo(mesh.geometry.clone());
      rel.multiplyMatrices(invParent, mesh.matrixWorld);
      g.applyMatrix4(rel);
      out.add(new THREE.Mesh(g, mat));
    });
    return out;
  }

  public async loadAndIntegrateAll(ctx: GlbIntegrationContext): Promise<void> {
    const alive = () => !this.disposed && !ctx.isDisposed();
    const recordWorld = (name: string) => {
      if (!this.status.worldSwapped.includes(name)) {
        this.status.worldSwapped.push(name);
        this.publishStatus();
      }
    };

    const tasks: Promise<void>[] = [
      this.loadGltf(GLB_MODEL_URLS.botanicPistol).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateWeapons(ctx, { [GLB_MODEL_URLS.botanicPistol]: gltf }, null);
      }),
      this.loadGltf(GLB_MODEL_URLS.printstreamWeapons).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateWeapons(ctx, { [GLB_MODEL_URLS.printstreamWeapons]: gltf }, gltf);
      }),
      this.loadGltf(GLB_MODEL_URLS.scifiWeapons).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateWeapons(ctx, { [GLB_MODEL_URLS.scifiWeapons]: gltf }, null);
      }),
      this.loadGltf(GLB_MODEL_URLS.treasureChest).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateMysteryBoxChest(ctx.arena, gltf);
        recordWorld('treasure_chest');
      }),
      this.loadGltf(GLB_MODEL_URLS.zombieSoldier).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateZombies(ctx.pools, gltf, null);
      }),
      this.loadGltf(GLB_MODEL_URLS.zombieFemale).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateZombies(ctx.pools, null, gltf);
      }),
      this.loadGltf(GLB_MODEL_URLS.containersBarrels).then((gltf) => {
        if (!gltf || !alive()) return;
        this.integrateContainersAndBarrels(ctx.arena, gltf);
        recordWorld('containers_barrels');
      }),
    ];

    await Promise.allSettled(tasks);
  }

  private integrateWeapons(
    ctx: GlbIntegrationContext,
    weaponGltfs: Record<string, GLTF | null>,
    printstreamGltf: GLTF | null
  ): void {
    const ids = Object.keys(GLB_WEAPON_ASSIGNMENTS) as WeaponId[];
    for (const weaponId of ids) {
      const assign = GLB_WEAPON_ASSIGNMENTS[weaponId];
      const gltf = weaponGltfs[assign.url];
      if (!gltf) continue;

      // Hot-swap into the already-mounted live viewmodel rig while preserving muzzleFlash & anchors
      const liveRig = ctx.viewmodels[weaponId];
      const model = this.buildWeaponMeshFromGltf(
        gltf,
        assign.meshName,
        assign.lengthM,
        assign.rotateX ?? 0,
        assign.rotateY ?? 0
      );
      if (!model) {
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
        root.add(built);
        const flashMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: weaponId === 'smg' ? 0x86ffd0 : 0xffd570,
            transparent: true,
            opacity: 0.92,
          })
        );
        const flash = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.06, 0.16, 6)), flashMat);
        flash.rotation.x = -Math.PI / 2;
        flash.position.copy(ap.muzzlePoint);
        flash.visible = false;
        root.add(flash);
        return { root, muzzleFlash: flash, attachPoints: ap };
      });

      if (!liveRig) continue;

      // Align rear-to-muzzle along the weapon's existing muzzlePoint anchor
      const box = new THREE.Box3().setFromObject(model);
      model.position.z += liveRig.attachPoints.muzzlePoint.z - box.min.z;
      model.position.y += 0.015;

      for (const child of liveRig.root.children) {
        if (child === liveRig.muzzleFlash || child.name.startsWith('attach_')) continue;
        if (child.visible) {
          child.visible = false;
          this.restoredMeshes.push(child);
        }
      }
      liveRig.root.add(model);
      this.attachedObjects.push(model);
      if (!this.status.weaponsSwapped.includes(weaponId)) {
        this.status.weaponsSwapped.push(weaponId);
        this.publishStatus();
      }
    }

    // Place the Printstream Desert Eagle as a display piece on the Armory Mercenary Contract Desk
    if (printstreamGltf) {
      const deagle = this.buildWeaponMeshFromGltf(
        printstreamGltf,
        'desert_eagle_Printstream_Deagle_0',
        GLB_WORLD_PLACEMENTS.deagleDisplay.lengthM,
        0,
        Math.PI
      );
      if (deagle) {
        const d = GLB_WORLD_PLACEMENTS.deagleDisplay;
        deagle.position.set(d.x, d.y, d.z);
        deagle.rotation.set(0, d.rotY, Math.PI / 2);
        ctx.arena.group.add(deagle);
        this.attachedObjects.push(deagle);
      }
    }
  }

  private integrateMysteryBoxChest(arena: ArenaBuildResult, gltf: GLTF): void {
    const chest = this.buildMergedStaticGroup(gltf.scene, 'world');
    if (chest.children.length === 0) return;
    chest.rotation.y = Math.PI / 2;
    normalizeObjectToBox(chest, 1.08, 0.88, 1.72, 'bottom', true);

    const mb = arena.mysteryBox;
    if (mb.proceduralBodyMeshes) {
      for (const m of mb.proceduralBodyMeshes) {
        m.visible = false;
        this.restoredMeshes.push(m);
      }
    }
    mb.root.add(chest);
    this.attachedObjects.push(chest);
  }

  private integrateZombies(
    pools: ObjectPools,
    soldierGltf: GLTF | null,
    femaleGltf: GLTF | null
  ): void {
    const sampleSoldier = soldierGltf
      ? this.extractPrimaryMaterial(soldierGltf.scene, 'world')
      : null;
    if (sampleSoldier) {
      // Force yaku_zombie_material (exported with alphaMode: BLEND) to an opaque shared MeshLambertMaterial
      sampleSoldier.transparent = false;
      sampleSoldier.alphaTest = 0;
      sampleSoldier.opacity = 1;
      sampleSoldier.depthWrite = true;
      sampleSoldier.color.setHex(0xffffff);
      sampleSoldier.emissive.setHex(0x000000);
      sampleSoldier.needsUpdate = true;
    }
    const sampleFemale = femaleGltf
      ? this.extractPrimaryMaterial(femaleGltf.scene, 'world')
      : null;
    const rawSoldierClip =
      soldierGltf?.animations?.find((clip) => clip.name === 'mixamo.com' && clip.duration > 0.05) ??
      soldierGltf?.animations?.find((clip) => clip.duration > 0.05) ??
      null;
    const soldierClip = rawSoldierClip ? pinRootPositionXZ(rawSoldierClip) : null;
    const femaleClip = femaleGltf?.animations?.find((clip) => clip.duration > 0.05) ?? null;

    for (let i = 0; i < pools.rombies.length; i++) {
      const r = pools.rombies[i];
      const isFemaleSlot = r.archetype === 'cutthroat';
      const sourceGltf = isFemaleSlot ? femaleGltf : soldierGltf;
      const baseMat = isFemaleSlot ? sampleFemale : sampleSoldier;
      const walkClip = isFemaleSlot ? femaleClip : soldierClip;
      if (!sourceGltf || !baseMat) continue;
      if (r.rig.glbRoot) continue;

      const clone = SkeletonUtils.clone(sourceGltf.scene);
      const coatTint = r.archetype === 'quartermaster' ? 0xb7a6cc : 0xffffff;
      let slotMat: THREE.MeshLambertMaterial;
      if (isFemaleSlot) {
        slotMat = this.trackMat(baseMat.clone()) as THREE.MeshLambertMaterial;
        slotMat.color.setHex(coatTint);
        slotMat.emissive.setHex(0x000000);
      } else {
        // Share the single opaque MeshLambertMaterial across all male zombies (zero per-slot cloning)
        slotMat = baseMat;
      }

      clone.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        mesh.material = slotMat;
        mesh.frustumCulled = false;
      });

      // Fallback only: if the soldier GLB lacks a walk clip, pose arms out of T-pose BEFORE measuring bounds
      let headBone: THREE.Object3D | null = null;
      if (!isFemaleSlot) {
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
        headBone = findObjectByName(clone, 'Head_06');
      } else {
        headBone = findObjectByName(clone, 'mixamorig:Head_06') ?? findObjectByName(clone, 'Head_06');
      }

      // Scale strictly by height so T-pose arm span never under-scales zombies
      const targetH = isFemaleSlot ? 1.72 : 1.78;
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
      if (isFemaleSlot) {
        r.rig.flashMaterial = slotMat;
      }
      r.rig.baseCoatColor = coatTint;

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

  private isValidReplacementGroup(obj: THREE.Object3D): boolean {
    if (obj.children.length === 0) return false;
    obj.updateMatrixWorld(true);
    return !new THREE.Box3().setFromObject(obj).isEmpty();
  }

  private integrateContainersAndBarrels(arena: ArenaBuildResult, gltf: GLTF): void {
    const matCache = new Map<string, THREE.MeshLambertMaterial>();
    const containerNodes = [
      findObjectByName(gltf.scene, 'container_320'),
      findObjectByName(gltf.scene, 'container.002_322'),
    ].filter(Boolean) as THREE.Object3D[];
    const crateNode = findObjectByName(gltf.scene, 'Cube_334');
    const barrelNode = findObjectByName(gltf.scene, 'Cylinder_328');

    const slots = arena.glbSlots;
    const containerTemplates = containerNodes
      .map((n) => this.cloneSubObjectWorldBaked(n, matCache))
      .filter((tpl) => this.isValidReplacementGroup(tpl));
    const rawCrateTemplate = crateNode ? this.cloneSubObjectWorldBaked(crateNode, matCache) : null;
    const crateTemplate =
      rawCrateTemplate && this.isValidReplacementGroup(rawCrateTemplate) ? rawCrateTemplate : null;
    const rawBarrelTemplate = barrelNode ? this.cloneSubObjectWorldBaked(barrelNode, matCache) : null;
    const barrelTemplate =
      rawBarrelTemplate && this.isValidReplacementGroup(rawBarrelTemplate) ? rawBarrelTemplate : null;

    // 1. Replace Courtyard Cargo Containers matching exact obstacle AABBs
    const containerObs = ARENA_OBSTACLES.filter((o) => o.kind === 'container');
    containerObs.forEach((obs, idx) => {
      const tpl = containerTemplates[idx % Math.max(1, containerTemplates.length)];
      if (!tpl) return;
      const w = obs.maxX - obs.minX;
      const d = obs.maxZ - obs.minZ;
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const clone = tpl.clone(true);
      if (w > d) clone.rotation.y = Math.PI / 2;
      normalizeObjectToBox(clone, w, obs.height, d, 'bottom', false);
      clone.position.x += cx;
      clone.position.z += cz;
      if (!this.isValidReplacementGroup(clone)) return;

      arena.group.add(clone);
      this.attachedObjects.push(clone);

      const oldMesh = slots?.containerMeshes[obs.id];
      if (oldMesh) {
        oldMesh.visible = false;
        this.restoredMeshes.push(oldMesh);
      }
    });

    // 2. Replace Static Courtyard Crates & Pier Cover Crates
    if (crateTemplate) {
      let staticCrateExpected = 0;
      let staticCrateReplaced = 0;
      let pierCrateExpected = 0;
      let pierCrateReplaced = 0;

      for (const obs of ARENA_OBSTACLES) {
        if (obs.kind !== 'crate') continue;
        if (obs.requiresPierUnlocked) pierCrateExpected += 1;
        else staticCrateExpected += 1;

        const w = obs.maxX - obs.minX;
        const d = obs.maxZ - obs.minZ;
        const cx = (obs.minX + obs.maxX) * 0.5;
        const cz = (obs.minZ + obs.maxZ) * 0.5;

        const baseClone = crateTemplate.clone(true);
        normalizeObjectToBox(baseClone, w, obs.height, d, 'bottom', false);
        baseClone.position.x += cx;
        baseClone.position.z += cz;

        const topClone = crateTemplate.clone(true);
        topClone.rotation.y = 0.22;
        normalizeObjectToBox(topClone, w * 0.45, 0.75, d * 0.45, 'bottom', false);
        topClone.position.x += cx + w * 0.15;
        topClone.position.y += obs.height;
        topClone.position.z += cz - d * 0.12;

        if (!this.isValidReplacementGroup(baseClone) || !this.isValidReplacementGroup(topClone)) {
          continue;
        }

        const targetGroup = obs.requiresPierUnlocked ? arena.pierCoverGroup : arena.group;
        targetGroup.add(baseClone, topClone);
        this.attachedObjects.push(baseClone, topClone);

        if (obs.requiresPierUnlocked) pierCrateReplaced += 1;
        else staticCrateReplaced += 1;
      }

      if (slots?.staticCrateMesh && staticCrateExpected > 0 && staticCrateReplaced === staticCrateExpected) {
        slots.staticCrateMesh.visible = false;
        this.restoredMeshes.push(slots.staticCrateMesh);
      }
      if (slots && pierCrateExpected > 0 && pierCrateReplaced === pierCrateExpected) {
        for (const oldPierCrate of slots.pierCrateMeshes) {
          oldPierCrate.visible = false;
          this.restoredMeshes.push(oldPierCrate);
        }
      }
    }

    // 3. Replace Pier Debris Gate barrels (and add dockside harbor barrel accents)
    if (barrelTemplate) {
      const debrisObs = ARENA_OBSTACLES.find((o) => o.kind === 'debris');
      if (debrisObs && slots) {
        const cx = (debrisObs.minX + debrisObs.maxX) * 0.5;
        const cz = (debrisObs.minZ + debrisObs.maxZ) * 0.5;
        const bCoords: [number, number][] = [
          [cx - 0.35, cz - 1.4],
          [cx + 0.25, cz + 1.5],
        ];
        const validBarrels: THREE.Object3D[] = [];
        for (const [bx, bz] of bCoords) {
          const bClone = barrelTemplate.clone(true);
          normalizeObjectToBox(bClone, 0.85, 1.12, 0.85, 'bottom', true);
          bClone.position.x += bx;
          bClone.position.z += bz;
          if (this.isValidReplacementGroup(bClone)) {
            validBarrels.push(bClone);
          }
        }
        if (validBarrels.length === bCoords.length) {
          for (const bClone of validBarrels) {
            arena.debrisGateGroup.add(bClone);
            this.attachedObjects.push(bClone);
          }
          for (const oldBarrel of slots.debrisBarrelMeshes) {
            oldBarrel.visible = false;
            this.restoredMeshes.push(oldBarrel);
          }
        }
      }

      // Coastal corner barrel props (purely outside main kiting lanes)
      const extraBarrels: [number, number, number][] = [
        [-19.5, -15.5, 0.3],
        [-19.4, 15.2, 1.1],
        [16.3, 15.8, 0.8],
        [34.2, -4.6, 0.4],
      ];
      for (const [bx, bz, ry] of extraBarrels) {
        const bClone = barrelTemplate.clone(true);
        bClone.rotation.y = ry;
        normalizeObjectToBox(bClone, 0.82, 1.08, 0.82, 'bottom', true);
        bClone.position.x += bx;
        bClone.position.z += bz;
        if (!this.isValidReplacementGroup(bClone)) continue;
        arena.group.add(bClone);
        this.attachedObjects.push(bClone);
      }
    }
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

    for (const g of this.trackedGeometries) g.dispose();
    this.trackedGeometries.length = 0;

    for (const m of this.trackedMaterials) m.dispose();
    this.trackedMaterials.length = 0;

    for (const t of this.trackedTextures) t.dispose();
    this.trackedTextures.clear();

    this.dracoLoader.dispose();
    this.cache.clear();
    if (typeof window !== 'undefined') {
      delete (window as unknown as { __glbStatus?: GlbRuntimeStatus }).__glbStatus;
    }
  }
}

/** Shared helper for verifying CONFIG coordinates stay untouched by GLB placement. */
export const _GLB_ARENA_SAFE_BOUNDS = {
  courtyard: CONFIG.COURTYARD_BOUNDS,
  pier: CONFIG.PIER_BOUNDS,
} as const;
