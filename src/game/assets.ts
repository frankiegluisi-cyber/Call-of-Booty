import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_OBSTACLES, CONFIG, RombieArchetype, WeaponId } from './config';
import { PERK_LIST, PerkSpec } from './perks';

export interface RombieRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  torsoHitbox: THREE.Mesh;
  headHitbox: THREE.Mesh;
  eyesMesh: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  flashMaterial: THREE.MeshLambertMaterial;
  baseSkinColor: number;
  baseCoatColor: number;
  glbRoot?: THREE.Group;
  glbHeadBone?: THREE.Object3D | null;
  glbMixer?: THREE.AnimationMixer | null;
  proceduralMeshes?: THREE.Object3D[];
}

export interface WeaponAttachPoints {
  rootScale: number;
  muzzlePoint: THREE.Vector3;
  muzzle: THREE.Vector3;
  ejectPort: THREE.Vector3;
  opticMount: THREE.Vector3;
  foregrip: THREE.Vector3;
  leftHandIK: THREE.Vector3;
  rightHandIK: THREE.Vector3;
  hipPos: readonly [number, number, number];
  adsPos: readonly [number, number, number];
}

export interface WeaponAnchorNodes {
  muzzle: THREE.Object3D;
  ejectPort: THREE.Object3D;
  opticMount: THREE.Object3D;
  foregrip: THREE.Object3D;
  leftHandIK: THREE.Object3D;
  rightHandIK: THREE.Object3D;
}

export interface WeaponViewmodelRig {
  root: THREE.Group;
  muzzleFlash: THREE.Mesh;
  attachPoints: WeaponAttachPoints;
  anchors?: WeaponAnchorNodes;
  slideOrBolt?: THREE.Object3D;
  slideBaseZ?: number;
  pumpOrHandle?: THREE.Object3D;
  pumpBaseZ?: number;
  magMesh?: THREE.Object3D;
  magBaseY?: number;
  rotaryGroup?: THREE.Object3D;
  papEmissiveMats?: THREE.MeshPhongMaterial[];
  papBaseEmissives?: number[];
  muzzleFlashMat?: THREE.MeshBasicMaterial;
  baseFlashColor?: number;
}

export type WeaponModelFactoryFn = (
  attachPoints: WeaponAttachPoints
) => WeaponViewmodelRig | null;

export interface ExternalModelFactory {
  createRombieMesh?: (variant: RombieArchetype) => RombieRig | null;
  createWeaponViewmodel?: (
    weaponId: WeaponId,
    attachPoints: WeaponAttachPoints
  ) => WeaponViewmodelRig | null;
}

function makeAttachPoints(
  muzzle: readonly [number, number, number],
  ejectPort: readonly [number, number, number],
  opticMount: readonly [number, number, number],
  foregrip: readonly [number, number, number],
  leftHandIK: readonly [number, number, number],
  rightHandIK: readonly [number, number, number],
  hipPos: readonly [number, number, number],
  adsPos: readonly [number, number, number],
  rootScale = 1.0
): WeaponAttachPoints {
  const muzzleVec = new THREE.Vector3(muzzle[0], muzzle[1], muzzle[2]);
  return {
    rootScale,
    muzzlePoint: muzzleVec,
    muzzle: muzzleVec.clone(),
    ejectPort: new THREE.Vector3(ejectPort[0], ejectPort[1], ejectPort[2]),
    opticMount: new THREE.Vector3(opticMount[0], opticMount[1], opticMount[2]),
    foregrip: new THREE.Vector3(foregrip[0], foregrip[1], foregrip[2]),
    leftHandIK: new THREE.Vector3(leftHandIK[0], leftHandIK[1], leftHandIK[2]),
    rightHandIK: new THREE.Vector3(rightHandIK[0], rightHandIK[1], rightHandIK[2]),
    hipPos,
    adsPos,
  };
}

export const DEFAULT_WEAPON_ATTACH_POINTS: Record<WeaponId, WeaponAttachPoints> = {
  flintlock: makeAttachPoints(
    [0, 0.046, -0.26],
    [0.028, 0.056, -0.02],
    [0, 0.088, -0.04],
    [0, -0.02, -0.08],
    [-0.02, -0.055, 0.04],
    [0.015, -0.06, 0.055],
    [0.21, -0.21, -0.37],
    [0.0, -0.088, -0.35]
  ),
  smg: makeAttachPoints(
    [0, 0.032, -0.49],
    [0.038, 0.042, -0.03],
    [0, 0.094, -0.05],
    [0, -0.045, -0.21],
    [-0.022, -0.05, -0.21],
    [0.015, -0.065, 0.065],
    [0.21, -0.21, -0.37],
    [0.0, -0.094, -0.30]
  ),
  rifle: makeAttachPoints(
    [0, 0.034, -0.62],
    [0.036, 0.045, -0.02],
    [0, 0.104, -0.04],
    [0, -0.045, -0.25],
    [-0.022, -0.05, -0.25],
    [0.015, -0.065, 0.065],
    [0.22, -0.22, -0.38],
    [0.0, -0.104, -0.32]
  ),
  cutlass_carbine: makeAttachPoints(
    [0, 0.036, -0.6],
    [0.034, 0.046, -0.02],
    [0, 0.102, -0.04],
    [0, -0.04, -0.24],
    [-0.022, -0.045, -0.24],
    [0.015, -0.062, 0.06],
    [0.21, -0.21, -0.37],
    [0.0, -0.102, -0.33]
  ),
  shotgun: makeAttachPoints(
    [0, 0.044, -0.63],
    [0.038, 0.042, -0.02],
    [0, 0.086, -0.06],
    [0, -0.012, -0.28],
    [-0.025, -0.02, -0.28],
    [0.015, -0.055, 0.08],
    [0.22, -0.22, -0.37],
    [0.0, -0.086, -0.35]
  ),
  trench_auto: makeAttachPoints(
    [0, 0.04, -0.58],
    [0.04, 0.046, -0.02],
    [0, 0.092, -0.05],
    [0, -0.042, -0.24],
    [-0.025, -0.048, -0.24],
    [0.015, -0.06, 0.065],
    [0.22, -0.22, -0.38],
    [0.0, -0.092, -0.34]
  ),
  lmg: makeAttachPoints(
    [0, 0.038, -0.7],
    [0.045, 0.048, -0.02],
    [0, 0.112, -0.05],
    [0, -0.05, -0.27],
    [-0.028, -0.055, -0.27],
    [0.016, -0.07, 0.075],
    [0.24, -0.24, -0.38],
    [0.0, -0.112, -0.34]
  ),
  sniper: makeAttachPoints(
    [0, 0.04, -0.83],
    [0.036, 0.046, -0.04],
    [0, 0.102, -0.08],
    [0, -0.018, -0.3],
    [-0.025, -0.02, -0.3],
    [0.016, -0.055, 0.085],
    [0.22, -0.22, -0.38],
    [0.0, -0.102, -0.32]
  ),
  raygun: makeAttachPoints(
    [0, 0.042, -0.36],
    [0.03, 0.05, -0.04],
    [0, 0.086, -0.12],
    [0, -0.01, -0.12],
    [-0.02, -0.055, 0.04],
    [0.015, -0.06, 0.06],
    [0.21, -0.21, -0.37],
    [0.0, -0.086, -0.30]
  ),
  lavalauncher: makeAttachPoints(
    [0, 0.045, -0.57],
    [0.05, 0.05, -0.06],
    [0, 0.112, -0.4],
    [0, -0.02, -0.24],
    [-0.03, -0.03, -0.24],
    [0.016, -0.055, 0.08],
    [0.23, -0.23, -0.37],
    [0.0, -0.112, -0.34]
  ),
  chaingun: makeAttachPoints(
    [0, 0.015, -0.68],
    [0.065, 0.01, -0.08],
    [0, 0.125, -0.06],
    [0, 0.125, -0.06],
    [-0.03, 0.115, -0.06],
    [0.02, -0.03, 0.1],
    [0.24, -0.25, -0.4],
    [0.06, -0.145, -0.32]
  ),
  harpoon_rail: makeAttachPoints(
    [0, 0.042, -0.74],
    [0.038, 0.048, -0.03],
    [0, 0.106, -0.05],
    [0, -0.028, -0.28],
    [-0.026, -0.032, -0.28],
    [0.016, -0.06, 0.07],
    [0.23, -0.22, -0.38],
    [0.0, -0.106, -0.34]
  ),
};

export interface MysteryBoxVisual {
  root: THREE.Group;
  lidPivot: THREE.Group;
  previewAnchor: THREE.Group;
  previewMeshes: Record<WeaponId, THREE.Group>;
  trimMat: THREE.MeshBasicMaterial;
  proceduralBodyMeshes?: THREE.Object3D[];
}

export interface ArenaGlbSlots {
  staticCrateMesh: THREE.Mesh | null;
  pierCrateMeshes: THREE.Object3D[];
  debrisBarrelMeshes: THREE.Object3D[];
}

export interface ArenaBuildResult {
  group: THREE.Group;
  debrisGateGroup: THREE.Group;
  pierCoverGroup: THREE.Group;
  papKioskGroup: THREE.Group;
  papBeacon: THREE.Mesh;
  wallBuyIndicator: THREE.Mesh;
  perkBeacon: THREE.Mesh | null;
  perkBeacons: THREE.Mesh[];
  mysteryBox: MysteryBoxVisual;
  collidableMeshes: THREE.Object3D[];
  waterMesh: THREE.Mesh;
  lanternFlames: THREE.Mesh[];
  galleonGroup: THREE.Group;
  glbSlots?: ArenaGlbSlots;
}

const ARCHETYPE_COLORS: Record<RombieArchetype, { coat: number; skin: number }> = {
  deckhand: { coat: 0x243b46, skin: 0x56795f },
  cutthroat: { coat: 0x5c2323, skin: 0x62805e },
  quartermaster: { coat: 0x2f2544, skin: 0x4b6e58 },
};

export class AssetFactory {
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private externalFactory: ExternalModelFactory | null = null;
  private weaponModelFactories: Partial<Record<WeaponId, WeaponModelFactoryFn>> = {};

  // Shared Rombie merged geometries & instanced contact shadow assets
  public readonly shadowDiscGeo: THREE.CircleGeometry;
  public readonly shadowDiscMat: THREE.MeshBasicMaterial;

  private rombieBodyGeos: Record<RombieArchetype, THREE.BufferGeometry>;
  private rombieHeadGeos: Record<RombieArchetype, THREE.BufferGeometry>;
  private rombieEyesGeo: THREE.BufferGeometry;
  private rombieArmGeo: THREE.BoxGeometry;

  private rombieEyeMat: THREE.MeshBasicMaterial;
  private rombieHeadMat: THREE.MeshLambertMaterial;
  private rombieSkinMats: Record<RombieArchetype, THREE.MeshLambertMaterial>;

  private maxAnisotropy: number;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);

    this.shadowDiscGeo = this.trackGeo(new THREE.CircleGeometry(0.48, 12));
    this.shadowDiscMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createContactShadowTexture(),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );

    this.rombieArmGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.68, 0.18));
    this.rombieEyeMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: CONFIG.COLORS.CURSED_EMERALD })
    );
    this.rombieHeadMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, vertexColors: true })
    );
    this.rombieSkinMats = {
      deckhand: this.trackMat(
        new THREE.MeshLambertMaterial({ color: ARCHETYPE_COLORS.deckhand.skin, flatShading: true })
      ),
      cutthroat: this.trackMat(
        new THREE.MeshLambertMaterial({ color: ARCHETYPE_COLORS.cutthroat.skin, flatShading: true })
      ),
      quartermaster: this.trackMat(
        new THREE.MeshLambertMaterial({ color: ARCHETYPE_COLORS.quartermaster.skin, flatShading: true })
      ),
    };

    // Merged eyes (1 draw call for both glowing eyes)
    const eyeL = new THREE.BoxGeometry(0.08, 0.05, 0.04);
    eyeL.translate(-0.09, 0.24, 0.2);
    const eyeR = new THREE.BoxGeometry(0.08, 0.05, 0.04);
    eyeR.translate(0.09, 0.24, 0.2);
    this.rombieEyesGeo = this.mergeAndTrack([eyeL, eyeR]);

    // Pre-build merged vertex-color torso+legs & head+headwear per archetype
    const buildBodyGeo = (coatHex: number): THREE.BufferGeometry => {
      const torsoRaw = new THREE.BoxGeometry(0.62, 0.78, 0.36);
      torsoRaw.translate(0, 1.06, 0);
      const legRaw = new THREE.BoxGeometry(0.46, 0.68, 0.26);
      legRaw.translate(0, 0.34, 0);

      const torsoCol = this.colorizeGeometry(torsoRaw, coatHex);
      const legCol = this.colorizeGeometry(legRaw, 0x1d232b);
      torsoRaw.dispose();
      legRaw.dispose();
      return this.mergeAndTrack([torsoCol, legCol]);
    };

    const buildHeadGeo = (variant: RombieArchetype, skinHex: number): THREE.BufferGeometry => {
      const headRaw = new THREE.BoxGeometry(0.4, 0.42, 0.4);
      headRaw.translate(0, 0.21, 0);
      const parts: THREE.BufferGeometry[] = [this.colorizeGeometry(headRaw, skinHex)];
      headRaw.dispose();

      if (variant === 'quartermaster') {
        const brimRaw = new THREE.CylinderGeometry(0.36, 0.38, 0.05, 6);
        brimRaw.translate(0, 0.43, 0);
        const crownRaw = new THREE.BoxGeometry(0.38, 0.2, 0.38);
        crownRaw.translate(0, 0.54, 0);
        parts.push(this.colorizeGeometry(brimRaw, 0x201a16));
        parts.push(this.colorizeGeometry(crownRaw, 0x201a16));
        brimRaw.dispose();
        crownRaw.dispose();
      } else {
        const bandanaRaw = new THREE.BoxGeometry(0.43, 0.12, 0.43);
        bandanaRaw.translate(0, 0.37, 0);
        parts.push(this.colorizeGeometry(bandanaRaw, 0x9e2a2b));
        bandanaRaw.dispose();
      }
      return this.mergeAndTrack(parts);
    };

    this.rombieBodyGeos = {
      deckhand: buildBodyGeo(ARCHETYPE_COLORS.deckhand.coat),
      cutthroat: buildBodyGeo(ARCHETYPE_COLORS.cutthroat.coat),
      quartermaster: buildBodyGeo(ARCHETYPE_COLORS.quartermaster.coat),
    };
    this.rombieHeadGeos = {
      deckhand: buildHeadGeo('deckhand', ARCHETYPE_COLORS.deckhand.skin),
      cutthroat: buildHeadGeo('cutthroat', ARCHETYPE_COLORS.cutthroat.skin),
      quartermaster: buildHeadGeo('quartermaster', ARCHETYPE_COLORS.quartermaster.skin),
    };
  }

  private colorizeGeometry(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
    const pos = nonIdx.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color(hex);
    for (let i = 0; i < pos.count; i++) {
      const i3 = i * 3;
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return nonIdx;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private mergeAndTrack(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    let hasNonIndexed = false;
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i].index) {
        hasNonIndexed = true;
        break;
      }
    }
    const normalized = hasNonIndexed
      ? parts.map((p) => (p.index ? p.toNonIndexed() : p))
      : parts;
    const merged = mergeGeometries(normalized, false);
    for (let i = 0; i < normalized.length; i++) {
      if (normalized[i] !== parts[i]) normalized[i].dispose();
    }
    for (let i = 0; i < parts.length; i++) {
      parts[i].dispose();
    }
    return this.trackGeo(merged);
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private createCobbleTextures(): { map: THREE.CanvasTexture } {
    const size = 256;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const ctx = colorCanvas.getContext('2d')!;

    ctx.fillStyle = '#1b2229';
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 6;
    const cellH = size / rows;
    const cellW = size / cols;

    for (let r = 0; r < rows; r++) {
      const offsetX = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cellW + offsetX;
        const y = r * cellH;
        const shade = 44 + ((r * 17 + c * 31) % 24);
        const greenTint = 4 + ((r + c) % 5);
        ctx.fillStyle = `rgb(${shade}, ${shade + greenTint + 4}, ${shade + 10})`;
        ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      }
    }

    const map = this.trackTex(new THREE.CanvasTexture(colorCanvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(9, 9);
    map.anisotropy = this.maxAnisotropy;

    return { map };
  }

  private createPlankTextures(): { map: THREE.CanvasTexture } {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = '#2b1e14';
    ctx.fillRect(0, 0, size, size);

    const planks = 6;
    const pw = size / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 70 + ((i * 23) % 24);
      ctx.fillStyle = `rgb(${shade + 18}, ${shade}, ${shade - 18})`;
      ctx.fillRect(i * pw + 2, 0, pw - 4, size);

      // Subtle wood grain lines
      ctx.fillStyle = 'rgba(20, 12, 6, 0.25)';
      for (let g = 0; g < 4; g++) {
        ctx.fillRect(i * pw + 6 + g * 8, 0, 2, size);
      }
    }

    const map = this.trackTex(new THREE.CanvasTexture(c));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4, 3);
    map.anisotropy = this.maxAnisotropy;

    return { map };
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.4)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createWarmFloorGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 200, 117, 0.78)');
    grad.addColorStop(0.45, 'rgba(255, 186, 92, 0.32)');
    grad.addColorStop(1, 'rgba(255, 166, 68, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createCoolFloorGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(108, 232, 255, 0.76)');
    grad.addColorStop(0.45, 'rgba(84, 206, 235, 0.30)');
    grad.addColorStop(1, 'rgba(64, 184, 215, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createWallBuySignTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#131b24';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#3ef0a0';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = '#3ef0a0';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('CORSAIR SMG', 128, 52);

    ctx.fillStyle = '#f4be42';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('1,000 DOUBLOONS', 128, 92);

    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPerkSignTexture(spec: PerkSpec): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = spec.bgCss;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#d4a442';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = spec.accentCss;
    ctx.font = 'bold 22px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(spec.name.toUpperCase(), 128, 44, 224);

    ctx.fillStyle = '#f4ead2';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(spec.effectSummary, 128, 74, 224);

    ctx.fillStyle = '#f4be42';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`${spec.cost.toLocaleString()} DOUBLOONS`, 128, 104, 224);

    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createStationSignTexture(
    title: string,
    subtitle: string,
    accentHex: string,
    bgHex = '#111923'
  ): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 128, 52, 224);

    ctx.fillStyle = '#f4be42';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(subtitle, 128, 92, 224);

    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Registers an optional external model factory (e.g., future GLTFLoader wrapper),
   * either globally or per individual weaponId. Returning null or throwing falls back cleanly.
   */
  public registerModelFactory(factory: ExternalModelFactory | null): void;
  public registerModelFactory(weaponId: WeaponId, factory: WeaponModelFactoryFn | null): void;
  public registerModelFactory(
    factoryOrWeaponId: ExternalModelFactory | WeaponId | null,
    weaponFactory?: WeaponModelFactoryFn | null
  ): void {
    if (typeof factoryOrWeaponId === 'string') {
      if (weaponFactory) {
        this.weaponModelFactories[factoryOrWeaponId] = weaponFactory;
      } else {
        delete this.weaponModelFactories[factoryOrWeaponId];
      }
      return;
    }
    this.externalFactory = factoryOrWeaponId;
  }

  /**
   * Alias matching project rules (`AGENTS.md`); delegates directly to `registerModelFactory`.
   */
  public setExternalModelFactory(factory: ExternalModelFactory | null): void;
  public setExternalModelFactory(weaponId: WeaponId, factory: WeaponModelFactoryFn | null): void;
  public setExternalModelFactory(
    factoryOrWeaponId: ExternalModelFactory | WeaponId | null,
    weaponFactory?: WeaponModelFactoryFn | null
  ): void {
    if (typeof factoryOrWeaponId === 'string') {
      this.registerModelFactory(factoryOrWeaponId, weaponFactory ?? null);
      return;
    }
    this.registerModelFactory(factoryOrWeaponId);
  }

  public getWeaponAttachPoints(weaponId: WeaponId): WeaponAttachPoints {
    return DEFAULT_WEAPON_ATTACH_POINTS[weaponId];
  }

  private buildWeaponAnchors(root: THREE.Group, ap: WeaponAttachPoints): WeaponAnchorNodes {
    const makeNode = (name: string, pos: THREE.Vector3): THREE.Object3D => {
      const node = new THREE.Object3D();
      node.name = name;
      node.position.copy(pos);
      root.add(node);
      return node;
    };
    return {
      muzzle: makeNode('attach_muzzle', ap.muzzle),
      ejectPort: makeNode('attach_ejectPort', ap.ejectPort),
      opticMount: makeNode('attach_opticMount', ap.opticMount),
      foregrip: makeNode('attach_foregrip', ap.foregrip),
      leftHandIK: makeNode('attach_leftHandIK', ap.leftHandIK),
      rightHandIK: makeNode('attach_rightHandIK', ap.rightHandIK),
    };
  }

  public createRombieMesh(variant: RombieArchetype = 'deckhand'): RombieRig {
    if (this.externalFactory?.createRombieMesh) {
      try {
        const custom = this.externalFactory.createRombieMesh(variant);
        if (custom) return custom;
      } catch {
        // Automatic procedural fallback on external model load error
      }
    }

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const scale = variant === 'quartermaster' ? 1.22 : variant === 'cutthroat' ? 0.94 : 1.0;
    bodyPivot.scale.set(
      variant === 'quartermaster' ? 1.28 : variant === 'cutthroat' ? 0.88 : 1.0,
      scale,
      variant === 'quartermaster' ? 1.2 : variant === 'cutthroat' ? 0.92 : 1.0
    );

    const baseCoatColor = 0xffffff;
    const baseSkinColor = ARCHETYPE_COLORS[variant].skin;
    const skinMat = this.rombieSkinMats[variant];

    // Per-slot Lambert material with vertexColors for coat+legs hit flash feedback
    const flashMaterial = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: baseCoatColor,
        flatShading: true,
        vertexColors: true,
      })
    );

    // Merged Torso + Legs (single mesh)
    const torsoHitbox = new THREE.Mesh(this.rombieBodyGeos[variant], flashMaterial);
    torsoHitbox.userData = { rombieIndex: -1, hitzone: 'torso' };
    bodyPivot.add(torsoHitbox);

    // Head group (pivot at neck y=1.46)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.46, 0);
    bodyPivot.add(headGroup);

    // Merged Head + Hat/Bandana (single mesh, shared material)
    const headHitbox = new THREE.Mesh(this.rombieHeadGeos[variant], this.rombieHeadMat);
    headHitbox.userData = { rombieIndex: -1, hitzone: 'head' };
    headGroup.add(headHitbox);

    // Merged glowing eyes (single mesh for both eyes)
    const eyesMesh = new THREE.Mesh(this.rombieEyesGeo, this.rombieEyeMat);
    headGroup.add(eyesMesh);

    // Outstretched zombie arms pivoted at shoulders (shared skin material per archetype)
    const armL = new THREE.Mesh(this.rombieArmGeo, skinMat);
    armL.position.set(-0.42, 1.24, 0.24);
    armL.rotation.x = -Math.PI / 2.4;
    bodyPivot.add(armL);

    const armR = new THREE.Mesh(this.rombieArmGeo, skinMat);
    armR.position.set(0.42, 1.24, 0.24);
    armR.rotation.x = -Math.PI / 2.4;
    bodyPivot.add(armR);

    return {
      root,
      bodyPivot,
      headGroup,
      torsoHitbox,
      headHitbox,
      eyesMesh,
      armL,
      armR,
      flashMaterial,
      baseSkinColor,
      baseCoatColor,
      proceduralMeshes: [torsoHitbox, headHitbox, eyesMesh, armL, armR],
    };
  }

  private createStarMuzzleFlashGeo(radius: number, length: number): THREE.BufferGeometry {
    const cone = new THREE.ConeGeometry(radius * 0.72, length, 6);
    const finA = new THREE.BoxGeometry(radius * 2.15, length * 0.42, radius * 0.16);
    finA.translate(0, -length * 0.18, 0);
    const finB = new THREE.BoxGeometry(radius * 0.16, length * 0.42, radius * 2.15);
    finB.translate(0, -length * 0.18, 0);
    const merged = mergeGeometries([cone, finA, finB], false);
    cone.dispose();
    finA.dispose();
    finB.dispose();
    return this.trackGeo(merged);
  }

  public createWeaponViewmodel(weaponId: WeaponId): WeaponViewmodelRig {
    const attachPoints = DEFAULT_WEAPON_ATTACH_POINTS[weaponId];
    const perWeaponFactory = this.weaponModelFactories[weaponId];
    if (perWeaponFactory) {
      try {
        const custom = perWeaponFactory(attachPoints);
        if (custom) {
          custom.root.scale.setScalar(attachPoints.rootScale);
          if (!custom.anchors) custom.anchors = this.buildWeaponAnchors(custom.root, attachPoints);
          return custom;
        }
      } catch {
        // Automatic procedural fallback on external model load error
      }
    }
    if (this.externalFactory?.createWeaponViewmodel) {
      try {
        const custom = this.externalFactory.createWeaponViewmodel(weaponId, attachPoints);
        if (custom) {
          custom.root.scale.setScalar(attachPoints.rootScale);
          if (!custom.anchors) custom.anchors = this.buildWeaponAnchors(custom.root, attachPoints);
          return custom;
        }
      } catch {
        // Automatic procedural fallback on external model load error
      }
    }

    const root = new THREE.Group();
    root.name = `weapon_${weaponId}`;
    root.scale.setScalar(attachPoints.rootScale);
    const anchors = this.buildWeaponAnchors(root, attachPoints);

    const steelMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x4b5563,
        specular: 0xb6c8de,
        emissive: 0x10141a,
        shininess: 68,
      })
    );
    const darkMetalMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x222933,
        specular: 0x7a8fa6,
        emissive: 0x080b10,
        shininess: 52,
      })
    );
    const brassMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0xe6b64c,
        specular: 0xffebb0,
        emissive: 0x261a04,
        shininess: 82,
      })
    );
    const woodMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x7c4a2a,
        specular: 0x4a2f1c,
        emissive: 0x140a04,
        shininess: 14,
      })
    );
    const oliveMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x3b4d38,
        specular: 0x5c7357,
        emissive: 0x0c120b,
        shininess: 22,
      })
    );
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: weaponId === 'smg' ? 0x86ffd0 : 0xffd570,
        transparent: true,
        opacity: 0.92,
      })
    );
    const redDotMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
    const holoDotMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x3ef0a0 }));
    const acogDotMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffc857 }));

    if (weaponId === 'flintlock') {
      // Flintlock-1911: brass lower frame, brushed steel slide, walnut grip, crisp notched iron sights
      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.13, 0.072)), woodMat);
      grip.position.set(0, -0.06, 0.05);
      grip.rotation.x = 0.28;
      root.add(grip);

      const mag = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.095, 0.048)), steelMat);
      mag.position.set(0, -0.072, 0.052);
      mag.rotation.x = 0.28;
      root.add(mag);

      const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.036, 0.23)), brassMat);
      frame.position.set(0, 0.012, -0.035);
      root.add(frame);

      const triggerGuard = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.02, 0.034, 0.058)), brassMat);
      triggerGuard.position.set(0, -0.018, -0.01);
      root.add(triggerGuard);

      const slide = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.052, 0.27)), steelMat);
      slide.position.set(0, 0.046, -0.055);
      root.add(slide);

      const barrelTip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8)),
        darkMetalMat
      );
      barrelTip.rotation.x = Math.PI / 2;
      barrelTip.position.set(0, 0.046, -0.205);
      root.add(barrelTip);

      // Low-profile flintlock hammer spur tucked cleanly below the iron-sight channel
      const hammer = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.014, 0.026, 0.022)), brassMat);
      hammer.position.set(0, 0.048, 0.082);
      hammer.rotation.x = -0.58;
      root.add(hammer);

      // Rear iron U-notch ears + amber tritium dots (open channel around y = 0.088 center sightline)
      const rearEarGeo = this.trackGeo(new THREE.BoxGeometry(0.01, 0.017, 0.014));
      const rearL = new THREE.Mesh(rearEarGeo, darkMetalMat);
      rearL.position.set(-0.017, 0.083, 0.048);
      root.add(rearL);
      const rearR = new THREE.Mesh(rearEarGeo, darkMetalMat);
      rearR.position.set(0.017, 0.083, 0.048);
      root.add(rearR);
      const rearDotGeo = this.trackGeo(new THREE.BoxGeometry(0.0032, 0.0032, 0.003));
      const rearDotL = new THREE.Mesh(rearDotGeo, acogDotMat);
      rearDotL.position.set(-0.017, 0.087, 0.056);
      root.add(rearDotL);
      const rearDotR = new THREE.Mesh(rearDotGeo, acogDotMat);
      rearDotR.position.set(0.017, 0.087, 0.056);
      root.add(rearDotR);

      // Slim front blade sight + crisp tritium tip peeking cleanly inside the U-notch at y = 0.088
      const frontBlade = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0042, 0.017, 0.01)), brassMat);
      frontBlade.position.set(0, 0.079, -0.175);
      root.add(frontBlade);
      const frontTip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0044, 0.0044, 0.005)), holoDotMat);
      frontTip.position.set(0, 0.088, -0.174);
      root.add(frontTip);

      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.068, 0.16), flashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: slide,
        slideBaseZ: -0.055,
        magMesh: mag,
        magBaseY: -0.072,
        papEmissiveMats: [steelMat, brassMat],
        papBaseEmissives: [0x10141a, 0x261a04],
        muzzleFlashMat: flashMat,
        baseFlashColor: 0xffd570,
      };
    }

    if (weaponId === 'smg') {
      // Corsair SMG: skeleton stock, brass receiver, suppressor, drum mag, foregrip, Reflex Red-Dot optic
      const stockTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.018, 0.018, 0.12)), darkMetalMat);
      stockTop.position.set(0, 0.025, 0.10);
      root.add(stockTop);
      const stockBot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.016, 0.016, 0.12)), darkMetalMat);
      stockBot.position.set(0, -0.028, 0.10);
      stockBot.rotation.x = -0.12;
      root.add(stockBot);
      const buttPad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.085, 0.022)), darkMetalMat);
      buttPad.position.set(0, -0.005, 0.155);
      root.add(buttPad);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.07, 0.078, 0.27)), brassMat);
      receiver.position.set(0, 0.022, -0.025);
      root.add(receiver);

      const chargeHandle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.018)), steelMat);
      chargeHandle.position.set(-0.044, 0.044, -0.04);
      root.add(chargeHandle);

      const shroud = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.16, 8)),
        steelMat
      );
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.032, -0.23);
      root.add(shroud);

      // Matte suppressor cylinder
      const suppressor = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 10)),
        darkMetalMat
      );
      suppressor.rotation.x = Math.PI / 2;
      suppressor.position.set(0, 0.032, -0.39);
      root.add(suppressor);

      // High-capacity drum mag
      const drumMag = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.056, 12)),
        darkMetalMat
      );
      drumMag.rotation.x = Math.PI / 2;
      drumMag.position.set(0, -0.082, -0.075);
      root.add(drumMag);

      // Angled vertical foregrip
      const foregrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.082, 0.032)), darkMetalMat);
      foregrip.position.set(0, -0.035, -0.21);
      foregrip.rotation.x = -0.16;
      root.add(foregrip);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.11, 0.058)), woodMat);
      grip.position.set(0, -0.065, 0.06);
      grip.rotation.x = 0.22;
      root.add(grip);

      // Open Reflex Red-Dot optic housing centered strictly at (0, 0.094, -0.05) with tinted glass lens
      const reflexBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.042, 0.011, 0.066)), darkMetalMat);
      reflexBase.position.set(0, 0.066, -0.05);
      root.add(reflexBase);
      const reflexFrame = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.024, 0.0025, 6, 16)), darkMetalMat);
      reflexFrame.position.set(0, 0.094, -0.05);
      root.add(reflexFrame);
      const reflexGlassMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x7cf8ff,
          transparent: true,
          opacity: 0.13,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const reflexGlass = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.023, 14)), reflexGlassMat);
      reflexGlass.position.set(0, 0.094, -0.05);
      root.add(reflexGlass);
      const reflexDot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.002, 6, 6)), redDotMat);
      reflexDot.position.set(0, 0.094, -0.05);
      root.add(reflexDot);

      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.068, 0.15), flashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: chargeHandle,
        slideBaseZ: -0.04,
        magMesh: drumMag,
        magBaseY: -0.082,
        papEmissiveMats: [brassMat, steelMat],
        papBaseEmissives: [0x261a04, 0x10141a],
        muzzleFlashMat: flashMat,
        baseFlashColor: 0x86ffd0,
      };
    }

    if (weaponId === 'rifle') {
      // Corsair Assault Rifle: carbine stock, picatinny rail, curved extended mag, foregrip, muzzle brake, Holo optic
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.1, 0.14)), woodMat);
      stock.position.set(0, -0.016, 0.105);
      root.add(stock);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.066, 0.08, 0.31)), steelMat);
      receiver.position.set(0, 0.026, -0.03);
      root.add(receiver);

      const chargeHandle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.022)), darkMetalMat);
      chargeHandle.position.set(0.042, 0.046, -0.04);
      root.add(chargeHandle);

      const topRail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.034, 0.014, 0.34)), darkMetalMat);
      topRail.position.set(0, 0.072, -0.09);
      root.add(topRail);

      const handguard = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.056, 0.066, 0.24)), brassMat);
      handguard.position.set(0, 0.028, -0.26);
      root.add(handguard);

      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.015, 0.017, 0.2, 8)),
        darkMetalMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.034, -0.46);
      root.add(barrel);

      // Slotted muzzle brake
      const muzzleBrake = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.03, 0.058)), darkMetalMat);
      muzzleBrake.position.set(0, 0.034, -0.58);
      root.add(muzzleBrake);

      // Curved extended rifle mag
      const mag = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.04, 0.155, 0.066)), darkMetalMat);
      mag.position.set(0, -0.088, -0.085);
      mag.rotation.x = -0.24;
      root.add(mag);

      // Tactical foregrip
      const foregrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.085, 0.034)), darkMetalMat);
      foregrip.position.set(0, -0.036, -0.25);
      root.add(foregrip);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.105, 0.054)), woodMat);
      grip.position.set(0, -0.065, 0.06);
      grip.rotation.x = 0.24;
      root.add(grip);

      // Square Holographic Optic Hood centered at (0, 0.104, -0.04) with faint emerald glass + ring + pip
      const holoBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.015, 0.072)), darkMetalMat);
      holoBase.position.set(0, 0.082, -0.04);
      root.add(holoBase);
      const holoPostGeo = this.trackGeo(new THREE.BoxGeometry(0.0046, 0.042, 0.066));
      const holoL = new THREE.Mesh(holoPostGeo, darkMetalMat);
      holoL.position.set(-0.023, 0.105, -0.04);
      root.add(holoL);
      const holoR = new THREE.Mesh(holoPostGeo, darkMetalMat);
      holoR.position.set(0.023, 0.105, -0.04);
      root.add(holoR);
      const holoTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.0048, 0.066)), darkMetalMat);
      holoTop.position.set(0, 0.127, -0.04);
      root.add(holoTop);
      const holoGlassMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x3ef0a0,
          transparent: true,
          opacity: 0.11,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const holoGlass = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.041, 0.038)), holoGlassMat);
      holoGlass.position.set(0, 0.104, -0.04);
      root.add(holoGlass);
      const holoRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.0085, 0.0009, 6, 14)), holoDotMat);
      holoRing.position.set(0, 0.104, -0.04);
      root.add(holoRing);
      const holoPip = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.002, 6, 6)), holoDotMat);
      holoPip.position.set(0, 0.104, -0.04);
      root.add(holoPip);

      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.085, 0.21), flashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: chargeHandle,
        slideBaseZ: -0.04,
        magMesh: mag,
        magBaseY: -0.088,
        papEmissiveMats: [steelMat, brassMat],
        papBaseEmissives: [0x10141a, 0x261a04],
        muzzleFlashMat: flashMat,
        baseFlashColor: 0xffd570,
      };
    }

    if (weaponId === 'shotgun') {
      // Blunderbuss Shotgun: heavy walnut stock, brass receiver, flared brass bell muzzle, pump forend, rib iron sight
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.062, 0.115, 0.14)), woodMat);
      stock.position.set(0, -0.032, 0.10);
      stock.rotation.x = 0.14;
      root.add(stock);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.074, 0.084, 0.23)), brassMat);
      receiver.position.set(0, 0.022, -0.02);
      root.add(receiver);

      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.025, 0.028, 0.4, 10)),
        steelMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.044, -0.32);
      root.add(barrel);

      // Flared brass blunderbuss bell muzzle
      const muzzleBell = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.045, 0.026, 0.095, 10)),
        brassMat
      );
      muzzleBell.rotation.x = Math.PI / 2;
      muzzleBell.position.set(0, 0.044, -0.555);
      root.add(muzzleBell);

      const underTube = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 8)),
        darkMetalMat
      );
      underTube.rotation.x = Math.PI / 2;
      underTube.position.set(0, 0.008, -0.3);
      root.add(underTube);

      const pump = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.064, 0.056, 0.18)), woodMat);
      pump.position.set(0, -0.004, -0.275);
      root.add(pump);

      // Top sighting rib + rear ghost ears + brass/tritium bead aligned at y = 0.086
      const rib = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.018, 0.009, 0.42)), darkMetalMat);
      rib.position.set(0, 0.072, -0.31);
      root.add(rib);

      const sgRearGeo = this.trackGeo(new THREE.BoxGeometry(0.008, 0.014, 0.014));
      const sgRearL = new THREE.Mesh(sgRearGeo, darkMetalMat);
      sgRearL.position.set(-0.015, 0.081, -0.02);
      root.add(sgRearL);
      const sgRearR = new THREE.Mesh(sgRearGeo, darkMetalMat);
      sgRearR.position.set(0.015, 0.081, -0.02);
      root.add(sgRearR);

      const bead = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0065, 6, 6)), acogDotMat);
      bead.position.set(0, 0.086, -0.54);
      root.add(bead);

      const sgFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xff9b42, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.13, 0.25), sgFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        pumpOrHandle: pump,
        pumpBaseZ: -0.275,
        papEmissiveMats: [brassMat, steelMat],
        papBaseEmissives: [0x261a04, 0x10141a],
        muzzleFlashMat: sgFlashMat,
        baseFlashColor: 0xff9b42,
      };
    }

    if (weaponId === 'lmg') {
      // Harbor Saw LMG: boxy receiver, green belt ammo box + brass belt links, ventilated shroud, fluted barrel, ACOG optic
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.062, 0.115, 0.13)), darkMetalMat);
      stock.position.set(0, -0.012, 0.115);
      root.add(stock);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.092, 0.096, 0.34)), steelMat);
      receiver.position.set(0, 0.028, -0.03);
      root.add(receiver);

      const boltKnob = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.024)), brassMat);
      boltKnob.position.set(0.056, 0.048, -0.05);
      root.add(boltKnob);

      // Feed tray top cover
      const feedCover = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.082, 0.022, 0.22)), darkMetalMat);
      feedCover.position.set(0, 0.082, -0.04);
      root.add(feedCover);

      // Under-mounted olive-drab 75-round belt ammo box + visible brass cartridge belt
      const ammoBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.115, 0.11, 0.13)), oliveMat);
      ammoBox.position.set(-0.028, -0.074, -0.065);
      root.add(ammoBox);

      const brassBelt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.032, 0.075, 0.065)), brassMat);
      brassBelt.position.set(-0.056, -0.004, -0.065);
      brassBelt.rotation.z = 0.22;
      root.add(brassBelt);

      // Ventilated barrel shroud + heavy fluted barrel + flash hider
      const shroud = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.074, 0.074, 0.26)), darkMetalMat);
      shroud.position.set(0, 0.036, -0.31);
      root.add(shroud);

      const heavyBarrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.019, 0.022, 0.26, 8)),
        steelMat
      );
      heavyBarrel.rotation.x = Math.PI / 2;
      heavyBarrel.position.set(0, 0.038, -0.54);
      root.add(heavyBarrel);

      const flashHider = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.026, 0.022, 0.06, 8)),
        brassMat
      );
      flashHider.rotation.x = Math.PI / 2;
      flashHider.position.set(0, 0.038, -0.67);
      root.add(flashHider);

      // Heavy vertical foregrip & pistol grip
      const foregrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.092, 0.038)), darkMetalMat);
      foregrip.position.set(0, -0.045, -0.27);
      root.add(foregrip);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.115, 0.06)), darkMetalMat);
      grip.position.set(0, -0.068, 0.075);
      grip.rotation.x = 0.24;
      root.add(grip);

      // ACOG Prism Optic centered at (0, 0.112, -0.05) with tinted glass disc + glowing amber pip
      const acogMount = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.038, 0.018, 0.085)), darkMetalMat);
      acogMount.position.set(0, 0.095, -0.05);
      root.add(acogMount);
      const acogTubeMat = this.trackMat(
        new THREE.MeshPhongMaterial({
          color: 0x222933,
          specular: 0x7a8fa6,
          emissive: 0x080b10,
          shininess: 52,
          side: THREE.DoubleSide,
        })
      );
      const acogBody = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.024, 0.022, 0.11, 10, 1, true)),
        acogTubeMat
      );
      acogBody.rotation.x = Math.PI / 2;
      acogBody.position.set(0, 0.112, -0.055);
      root.add(acogBody);
      const acogRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.023, 0.0026, 6, 14)),
        brassMat
      );
      acogRing.position.set(0, 0.112, 0.013);
      root.add(acogRing);
      const acogGlassMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffc857,
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const acogGlass = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.021, 12)), acogGlassMat);
      acogGlass.position.set(0, 0.112, 0.012);
      root.add(acogGlass);
      const acogPip = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0022, 6, 6)), acogDotMat);
      acogPip.position.set(0, 0.112, 0.012);
      root.add(acogPip);

      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.105, 0.22), flashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: boltKnob,
        slideBaseZ: -0.05,
        magMesh: ammoBox,
        magBaseY: -0.074,
        papEmissiveMats: [steelMat, brassMat],
        papBaseEmissives: [0x10141a, 0x261a04],
        muzzleFlashMat: flashMat,
        baseFlashColor: 0xffd570,
      };
    }

    if (weaponId === 'sniper') {
      // Kraken Sniper Rifle: marksman stock, bolt handle knob, long fluted barrel, brake, brass/steel sniper scope
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.056, 0.105, 0.22)), woodMat);
      stock.position.set(0, -0.02, 0.065);
      root.add(stock);

      const cheekRest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.058, 0.028, 0.12)), darkMetalMat);
      cheekRest.position.set(0, 0.042, 0.10);
      root.add(cheekRest);

      const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.064, 0.075, 0.32)), steelMat);
      chassis.position.set(0, 0.024, -0.14);
      root.add(chassis);

      // Bolt handle arm & brass bolt knob grouped for authentic lift-pull cycling
      const boltGroup = new THREE.Group();
      boltGroup.position.set(0, 0, 0);
      const boltStem = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.042, 0.014, 0.014)), steelMat);
      boltStem.position.set(0.046, 0.036, 0.01);
      boltGroup.add(boltStem);
      const boltKnob = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.014, 8, 8)), brassMat);
      boltKnob.position.set(0.068, 0.028, 0.01);
      boltGroup.add(boltKnob);
      root.add(boltGroup);

      const longBarrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.015, 0.019, 0.48, 10)),
        darkMetalMat
      );
      longBarrel.rotation.x = Math.PI / 2;
      longBarrel.position.set(0, 0.04, -0.5);
      root.add(longBarrel);

      const brake = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.042, 0.042, 0.07)), brassMat);
      brake.position.set(0, 0.04, -0.75);
      root.add(brake);

      // Telescopic Sniper Scope centered at y = 0.102
      const scopeTube = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 10)),
        darkMetalMat
      );
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.102, -0.09);
      root.add(scopeTube);

      const scopeBell = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.031, 0.024, 0.07, 10)),
        darkMetalMat
      );
      scopeBell.rotation.x = Math.PI / 2;
      scopeBell.position.set(0, 0.102, -0.25);
      root.add(scopeBell);

      const scopeRingF = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.038, 0.022)), brassMat);
      scopeRingF.position.set(0, 0.076, -0.17);
      root.add(scopeRingF);

      const scopeRingR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.038, 0.022)), brassMat);
      scopeRingR.position.set(0, 0.076, -0.01);
      root.add(scopeRingR);

      const lensMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x6bf7ff,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      const scopeLens = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.02, 10)), lensMat);
      scopeLens.position.set(0, 0.102, 0.052);
      root.add(scopeLens);

      const sniperFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x8ef9ff, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.095, 0.25), sniperFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: boltGroup,
        slideBaseZ: 0,
        papEmissiveMats: [steelMat, brassMat],
        papBaseEmissives: [0x10141a, 0x261a04],
        muzzleFlashMat: sniperFlashMat,
        baseFlashColor: 0x8ef9ff,
      };
    }

    if (weaponId === 'raygun') {
      // Aether Ray Gun: retro-futuristic crimson body, emerald plasma core, brass emitter rings & holographic fin sight
      const rayBodyMat = this.trackMat(
        new THREE.MeshPhongMaterial({
          color: 0xc2392b,
          specular: 0xffb3a7,
          emissive: 0x1a0604,
          shininess: 76,
        })
      );
      const energyGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x3ef0a0 }));

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.13, 0.068)), steelMat);
      grip.position.set(0, -0.06, 0.06);
      grip.rotation.x = 0.28;
      root.add(grip);

      const chassis = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 10)),
        rayBodyMat
      );
      chassis.rotation.x = Math.PI / 2;
      chassis.position.set(0, 0.032, -0.04);
      root.add(chassis);

      const barrelTip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.014, 0.03, 0.16, 10)),
        steelMat
      );
      barrelTip.rotation.x = Math.PI / 2;
      barrelTip.position.set(0, 0.04, -0.24);
      root.add(barrelTip);

      const coilGeo = this.trackGeo(new THREE.TorusGeometry(0.038, 0.008, 6, 10));
      for (let c = 0; c < 3; c++) {
        const ring = new THREE.Mesh(coilGeo, c === 1 ? energyGlowMat : brassMat);
        ring.position.set(0, 0.04, -0.17 - c * 0.055);
        root.add(ring);
      }

      const plasmaCore = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.028, 0)), energyGlowMat);
      plasmaCore.position.set(0, 0.065, -0.03);
      root.add(plasmaCore);

      const finSight = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.019, 0.0024, 6, 14)), brassMat);
      finSight.position.set(0, 0.086, -0.12);
      root.add(finSight);
      const rayLensMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x3ef0a0,
          transparent: true,
          opacity: 0.13,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const finLens = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.018, 12)), rayLensMat);
      finLens.position.set(0, 0.086, -0.12);
      root.add(finLens);
      const finDot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0021, 6, 6)), energyGlowMat);
      finDot.position.set(0, 0.086, -0.12);
      root.add(finDot);

      const rayFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x3ef0a0, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.095, 0.22), rayFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: plasmaCore,
        slideBaseZ: -0.03,
        papEmissiveMats: [rayBodyMat, brassMat],
        papBaseEmissives: [0x1a0604, 0x261a04],
        muzzleFlashMat: rayFlashMat,
        baseFlashColor: 0x3ef0a0,
      };
    }

    if (weaponId === 'lavalauncher') {
      // Magma Mortar: heavy iron launcher tube, brass bands, glowing molten core, clean open U-channel front post
      const lavaGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff6a1a }));

      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.068, 0.11, 0.13)), woodMat);
      stock.position.set(0, -0.02, 0.105);
      root.add(stock);

      const tube = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.058, 0.062, 0.56, 10)),
        darkMetalMat
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 0.042, -0.22);
      root.add(tube);

      const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 10));
      const bandF = new THREE.Mesh(bandGeo, brassMat);
      bandF.rotation.x = Math.PI / 2;
      bandF.position.set(0, 0.042, -0.45);
      root.add(bandF);

      const bandR = new THREE.Mesh(bandGeo, brassMat);
      bandR.rotation.x = Math.PI / 2;
      bandR.position.set(0, 0.042, -0.04);
      root.add(bandR);

      const magmaChamber = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.072, 0.048, 0.16)), lavaGlowMat);
      magmaChamber.position.set(0, 0.055, -0.18);
      root.add(magmaChamber);

      // Open U-notch rear + open protective front ears with glowing molten bead at y = 0.111 (clear sightline!)
      const lavaRearGeo = this.trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.016));
      const lavaRearL = new THREE.Mesh(lavaRearGeo, brassMat);
      lavaRearL.position.set(-0.018, 0.11, -0.04);
      root.add(lavaRearL);
      const lavaRearR = new THREE.Mesh(lavaRearGeo, brassMat);
      lavaRearR.position.set(0.018, 0.11, -0.04);
      root.add(lavaRearR);

      const lavaEarGeo = this.trackGeo(new THREE.BoxGeometry(0.006, 0.02, 0.014));
      const lavaEarL = new THREE.Mesh(lavaEarGeo, brassMat);
      lavaEarL.position.set(-0.016, 0.109, -0.4);
      root.add(lavaEarL);
      const lavaEarR = new THREE.Mesh(lavaEarGeo, brassMat);
      lavaEarR.position.set(0.016, 0.109, -0.4);
      root.add(lavaEarR);
      const lavaFrontPost = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0045, 0.016, 0.008)), lavaGlowMat);
      lavaFrontPost.position.set(0, 0.108, -0.4);
      root.add(lavaFrontPost);

      const lavaFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.95 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.14, 0.28), lavaFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        papEmissiveMats: [darkMetalMat, brassMat],
        papBaseEmissives: [0x0c1018, 0x261a04],
        muzzleFlashMat: lavaFlashMat,
        baseFlashColor: 0xff6a1a,
      };
    }

    if (weaponId === 'cutlass_carbine') {
      // Boarding Burst Carbine: sleek nautical steel receiver, skeleton stock, cyan-tinted Holo sight, flared compensator
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.088, 0.14)), darkMetalMat);
      stock.position.set(0, -0.014, 0.085);
      root.add(stock);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.062, 0.072, 0.32)), steelMat);
      receiver.position.set(0, 0.028, -0.07);
      root.add(receiver);

      const bolt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.024, 0.014, 0.032)), brassMat);
      bolt.position.set(0.038, 0.044, -0.04);
      root.add(bolt);

      const shroud = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.056, 0.24)), darkMetalMat);
      shroud.position.set(0, 0.032, -0.32);
      root.add(shroud);

      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.012, 0.015, 0.24, 8)),
        steelMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.036, -0.49);
      root.add(barrel);

      const brake = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.044)), brassMat);
      brake.position.set(0, 0.036, -0.59);
      root.add(brake);

      const mag = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.034, 0.135, 0.052)), darkMetalMat);
      mag.position.set(0, -0.068, -0.14);
      mag.rotation.x = -0.16;
      root.add(mag);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.105, 0.052)), woodMat);
      grip.position.set(0, -0.062, 0.06);
      grip.rotation.x = 0.24;
      root.add(grip);

      const foregrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.075, 0.032)), darkMetalMat);
      foregrip.position.set(0, -0.038, -0.24);
      root.add(foregrip);

      // Cyan Holo optic centered at y = 0.102
      const holoBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.016, 0.075)), darkMetalMat);
      holoBase.position.set(0, 0.072, -0.04);
      root.add(holoBase);
      const holoPostGeo = this.trackGeo(new THREE.BoxGeometry(0.006, 0.048, 0.042));
      const holoL = new THREE.Mesh(holoPostGeo, brassMat);
      holoL.position.set(-0.022, 0.102, -0.04);
      root.add(holoL);
      const holoR = new THREE.Mesh(holoPostGeo, brassMat);
      holoR.position.set(0.022, 0.102, -0.04);
      root.add(holoR);
      const holoTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.006, 0.042)), brassMat);
      holoTop.position.set(0, 0.126, -0.04);
      root.add(holoTop);
      const carbinePipMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x9ef0ff }));
      const holoPip = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0024, 6, 6)), carbinePipMat);
      holoPip.position.set(0, 0.102, -0.04);
      root.add(holoPip);

      const carbineFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x9ef0ff, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.09, 0.19), carbineFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: bolt,
        slideBaseZ: -0.04,
        magMesh: mag,
        magBaseY: -0.068,
        papEmissiveMats: [steelMat, brassMat],
        papBaseEmissives: [0x141a24, 0x261a04],
        muzzleFlashMat: carbineFlashMat,
        baseFlashColor: 0x9ef0ff,
      };
    }

    if (weaponId === 'trench_auto') {
      // Bilge Auto-Shotgun: chunky heavy polymer receiver, big drum magazine, ventilated heat-shield barrel, iron bead
      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.058, 0.104, 0.135)), darkMetalMat);
      stock.position.set(0, -0.015, 0.088);
      root.add(stock);

      const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.078, 0.084, 0.31)), oliveMat);
      receiver.position.set(0, 0.032, -0.06);
      root.add(receiver);

      const bolt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.026, 0.016, 0.034)), steelMat);
      bolt.position.set(0.046, 0.048, -0.05);
      root.add(bolt);

      const drum = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.072, 12)),
        darkMetalMat
      );
      drum.rotation.x = Math.PI / 2;
      drum.position.set(0, -0.068, -0.14);
      root.add(drum);

      const drumCap = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.078, 10)),
        brassMat
      );
      drumCap.rotation.x = Math.PI / 2;
      drumCap.position.set(0, -0.068, -0.14);
      root.add(drumCap);

      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.024, 0.027, 0.36, 10)),
        darkMetalMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, -0.39);
      root.add(barrel);

      const muzzleCollar = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.031, 0.028, 0.05, 10)),
        brassMat
      );
      muzzleCollar.rotation.x = Math.PI / 2;
      muzzleCollar.position.set(0, 0.04, -0.56);
      root.add(muzzleCollar);

      const foregrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.034, 0.082, 0.036)), darkMetalMat);
      foregrip.position.set(0, -0.04, -0.25);
      root.add(foregrip);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.11, 0.056)), darkMetalMat);
      grip.position.set(0, -0.062, 0.065);
      grip.rotation.x = 0.22;
      root.add(grip);

      // Ghost ring iron sights at y = 0.092
      const ringSight = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.015, 0.003, 6, 12)),
        brassMat
      );
      ringSight.position.set(0, 0.092, -0.03);
      root.add(ringSight);
      const frontBead = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.005, 6, 6)), acogDotMat);
      frontBead.position.set(0, 0.092, -0.52);
      root.add(frontBead);

      const autoSgFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xffaa55, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.125, 0.24), autoSgFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: bolt,
        slideBaseZ: -0.05,
        magMesh: drum,
        magBaseY: -0.068,
        papEmissiveMats: [oliveMat, brassMat],
        papBaseEmissives: [0x0c120b, 0x261a04],
        muzzleFlashMat: autoSgFlashMat,
        baseFlashColor: 0xffaa55,
      };
    }

    if (weaponId === 'harpoon_rail') {
      // Abyssal Harpoon Gun: twin magnetic brass rails, glowing teal harpoon spear tip, ACOG prism sight
      const railGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38f9d7 }));

      const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.056, 0.098, 0.14)), woodMat);
      stock.position.set(0, -0.018, 0.088);
      root.add(stock);

      const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.072, 0.076, 0.34)), darkMetalMat);
      chassis.position.set(0, 0.03, -0.08);
      root.add(chassis);

      // Twin side magnetic rails
      const railGeo = this.trackGeo(new THREE.BoxGeometry(0.016, 0.028, 0.48));
      const railL = new THREE.Mesh(railGeo, brassMat);
      railL.position.set(-0.036, 0.042, -0.44);
      root.add(railL);
      const railR = new THREE.Mesh(railGeo, brassMat);
      railR.position.set(0.036, 0.042, -0.44);
      root.add(railR);

      // Glowing teal harpoon spear seated between rails
      const harpoonShaft = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 8)),
        railGlowMat
      );
      harpoonShaft.rotation.x = Math.PI / 2;
      harpoonShaft.position.set(0, 0.042, -0.44);
      root.add(harpoonShaft);

      const harpoonHead = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.024, 0.095, 6)),
        steelMat
      );
      harpoonHead.rotation.x = -Math.PI / 2;
      harpoonHead.position.set(0, 0.042, -0.74);
      root.add(harpoonHead);

      const cell = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.042, 0.088, 0.085)), railGlowMat);
      cell.position.set(0, -0.042, -0.14);
      root.add(cell);

      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.105, 0.056)), darkMetalMat);
      grip.position.set(0, -0.06, 0.07);
      grip.rotation.x = 0.24;
      root.add(grip);

      // ACOG Prism Sight centered at y = 0.106
      const opticMount = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.034, 0.018, 0.09)), darkMetalMat);
      opticMount.position.set(0, 0.078, -0.05);
      root.add(opticMount);
      const opticRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.02, 0.003, 6, 14)),
        brassMat
      );
      opticRing.position.set(0, 0.106, -0.02);
      root.add(opticRing);
      const opticDot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0024, 6, 6)), railGlowMat);
      opticDot.position.set(0, 0.106, -0.02);
      root.add(opticDot);

      const harpoonFlashMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x38f9d7, transparent: true, opacity: 0.94 })
      );
      const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.11, 0.24), harpoonFlashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.copy(attachPoints.muzzlePoint);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return {
        root,
        muzzleFlash,
        attachPoints,
        anchors,
        slideOrBolt: harpoonShaft,
        slideBaseZ: -0.44,
        magMesh: cell,
        magBaseY: -0.042,
        papEmissiveMats: [darkMetalMat, brassMat],
        papBaseEmissives: [0x0c1018, 0x261a04],
        muzzleFlashMat: harpoonFlashMat,
        baseFlashColor: 0x38f9d7,
      };
    }

    // Broadside Chaingun (rotary 4-barrel gatling + drum belt box + top brass handle)
    const motorHousing = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.24, 10)),
      darkMetalMat
    );
    motorHousing.rotation.x = Math.PI / 2;
    motorHousing.position.set(0, 0.015, -0.06);
    root.add(motorHousing);

    const topHandleBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.03, 0.2)), brassMat);
    topHandleBar.position.set(0, 0.125, -0.05);
    root.add(topHandleBar);

    const handlePostF = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.028, 0.06, 0.024)), brassMat);
    handlePostF.position.set(0, 0.095, -0.14);
    root.add(handlePostF);

    const handlePostR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.028, 0.06, 0.024)), brassMat);
    handlePostR.position.set(0, 0.095, 0.04);
    root.add(handlePostR);

    const drumAmmo = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.11, 0.14)), oliveMat);
    drumAmmo.position.set(-0.07, -0.055, -0.06);
    root.add(drumAmmo);

    const rotaryGroup = new THREE.Group();
    rotaryGroup.position.set(0, 0.015, 0);
    const rotaryBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.48, 6));
    const offsets: [number, number][] = [
      [-0.028, 0.028],
      [0.028, 0.028],
      [-0.028, -0.028],
      [0.028, -0.028],
    ];
    for (const [bx, by] of offsets) {
      const b = new THREE.Mesh(rotaryBarrelGeo, steelMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(bx, by, -0.4);
      rotaryGroup.add(b);
    }

    const clampGeo = this.trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 10));
    const clampM = new THREE.Mesh(clampGeo, brassMat);
    clampM.rotation.x = Math.PI / 2;
    clampM.position.set(0, 0, -0.38);
    rotaryGroup.add(clampM);

    const clampF = new THREE.Mesh(clampGeo, brassMat);
    clampF.rotation.x = Math.PI / 2;
    clampF.position.set(0, 0, -0.6);
    rotaryGroup.add(clampF);
    root.add(rotaryGroup);

    const chainFlashMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.94 })
    );
    const muzzleFlash = new THREE.Mesh(this.createStarMuzzleFlashGeo(0.12, 0.24), chainFlashMat);
    muzzleFlash.rotation.x = -Math.PI / 2;
    muzzleFlash.position.copy(attachPoints.muzzlePoint);
    muzzleFlash.visible = false;
    root.add(muzzleFlash);

    return {
      root,
      muzzleFlash,
      attachPoints,
      anchors,
      rotaryGroup,
      magMesh: drumAmmo,
      magBaseY: -0.055,
      papEmissiveMats: [darkMetalMat, brassMat],
      papBaseEmissives: [0x0c1018, 0x261a04],
      muzzleFlashMat: chainFlashMat,
      baseFlashColor: 0xffd54f,
    };
  }

  public createArena(): ArenaBuildResult {
    const group = new THREE.Group();
    const collidableMeshes: THREE.Object3D[] = [];
    const lanternFlames: THREE.Mesh[] = [];

    const cobble = this.createCobbleTextures();
    const plank = this.createPlankTextures();
    const perkBeacons: THREE.Mesh[] = [];

    // 1. Extended Moonlit Ocean Water (horizon continuity)
    const waterGeo = this.trackGeo(new THREE.PlaneGeometry(240, 240));
    const waterMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: CONFIG.COLORS.SEA_WATER,
        flatShading: true,
      })
    );
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.75;
    group.add(waterMesh);

    // 2. Courtyard Cobblestone Slab (x: -28.5..28.5, z: -23..23, top at y = 0)
    const floorGeo = this.trackGeo(new THREE.BoxGeometry(57, 0.8, 46));
    const floorMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: cobble.map,
        flatShading: true,
      })
    );
    const courtyardFloor = new THREE.Mesh(floorGeo, floorMat);
    courtyardFloor.position.set(0, -0.4, 0);
    group.add(courtyardFloor);
    collidableMeshes.push(courtyardFloor);

    // 3. Pier Extension Deck (x: 28.0..46.5, z: -7..7, top at y = 0.02 to avoid Z-fighting)
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(19, 0.6, 14));
    const pierMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: plank.map,
        flatShading: true,
      })
    );
    const pierDeck = new THREE.Mesh(pierGeo, pierMat);
    pierDeck.position.set(37.5, -0.28, 0);
    group.add(pierDeck);
    collidableMeshes.push(pierDeck);

    // 4. Batched Perimeter Stone Seawalls + East Railings + Container Trim (single draw call)
    const stoneWallMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3a434d,
        flatShading: true,
      })
    );
    const stoneWallParts: THREE.BufferGeometry[] = [];
    const perimeterWalls: [number, number, number, number, number, number][] = [
      [0, 1.35, -23.1, 58.2, 2.7, 1.2],   // North seawall
      [0, 1.35, 23.1, 58.2, 2.7, 1.2],    // South seawall
      [-28.6, 1.35, 0, 1.2, 2.7, 47.4],   // West dock wall
    ];
    for (const [x, y, z, w, h, d] of perimeterWalls) {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      stoneWallParts.push(g);
    }

    // Coastal rock outcrops beyond the perimeter (InstancedMesh)
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.6, 0));
    const rockMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x262e36, flatShading: true })
    );
    const rockCoords: [number, number, number, number][] = [
      [-31, -0.4, -22, 1.8],
      [-12, -0.5, -25, 1.4],
      [6, -0.4, -25, 2.0],
      [31, -0.5, -18, 1.7],
      [32, -0.4, 16, 1.9],
      [-30, -0.5, 21, 1.6],
      [-31, -0.4, 2, 2.1],
      [8, -0.5, 25, 1.5],
      [51, -0.5, -11, 2.2],
      [50, -0.4, 12, 1.8],
    ];
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
    const dummy = new THREE.Object3D();
    rockCoords.forEach(([x, y, z, s], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(idx * 0.4, idx * 1.1, idx * 0.2);
      dummy.scale.set(s * 1.2, s * 0.75, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(idx, dummy.matrix);
    });
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);

    // Timber Dock Pilings (InstancedMesh along pier & seawall)
    const pilingGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 2.4, 7));
    const pilingMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x3b2a1d, flatShading: true })
    );
    const pilingPositions: [number, number][] = [
      [30.0, -6.9], [35.0, -6.9], [40.0, -6.9], [45.0, -6.9],
      [30.0, 6.9], [35.0, 6.9], [40.0, 6.9], [45.0, 6.9],
      [46.7, -4.5], [46.7, 0], [46.7, 4.5],
    ];
    const pilings = new THREE.InstancedMesh(pilingGeo, pilingMat, pilingPositions.length);
    pilingPositions.forEach(([x, z], idx) => {
      dummy.position.set(x, 0.35, z);
      dummy.rotation.set(0, idx * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pilings.setMatrixAt(idx, dummy.matrix);
    });
    pilings.instanceMatrix.needsUpdate = true;
    pilings.computeBoundingSphere();
    group.add(pilings);

    // 5. Arena Obstacles (Containers, Batched Static Crates, East Seawall, Debris Gate, Pier Crates)
    const crateMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: CONFIG.COLORS.CRATE_WOOD,
        flatShading: true,
      })
    );
    const staticCrateParts: THREE.BufferGeometry[] = [];
    const armoryParts: THREE.BufferGeometry[] = [];
    const armoryWindowBarParts: THREE.BufferGeometry[] = [];
    const debrisGateGroup = new THREE.Group();
    const pierCoverGroup = new THREE.Group();
    const glbSlots: ArenaGlbSlots = {
      staticCrateMesh: null,
      pierCrateMeshes: [],
      debrisBarrelMeshes: [],
    };
    group.add(debrisGateGroup);
    group.add(pierCoverGroup);

    const pushColoredBox = (
      target: THREE.BufferGeometry[],
      bw: number,
      bh: number,
      bd: number,
      bx: number,
      by: number,
      bz: number,
      hex: number
    ) => {
      if (bw <= 0.001 || bh <= 0.001 || bd <= 0.001) return;
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(bx, by, bz);
      target.push(this.colorizeGeometry(g, hex));
      g.dispose();
    };

    for (const obs of ARENA_OBSTACLES) {
      const w = obs.maxX - obs.minX;
      const d = obs.maxZ - obs.minZ;
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;

      if (obs.kind === 'armory') {
        if (obs.id === 'armory_ammo_crate') {
          // Brass-trimmed steel $250 Ammo Refill Box base in NW interior corner
          pushColoredBox(armoryParts, w, obs.height * 0.78, d, cx, obs.height * 0.39, cz, 0x2d4a36);
          pushColoredBox(
            armoryParts,
            w + 0.06,
            obs.height * 0.24,
            d + 0.06,
            cx,
            obs.height * 0.88,
            cz,
            0xc8993a
          );
        } else if (obs.id === 'armory_mystery_box') {
          // Handled separately as interactive Mystery Box chest with animated lid
          continue;
        } else if (obs.id === 'armory_merc_kiosk') {
          // Armory Mercenary Contract Desk & Field Radio in NE interior
          pushColoredBox(armoryParts, w, obs.height * 0.84, d, cx, obs.height * 0.42, cz, 0x26445e);
          pushColoredBox(armoryParts, w + 0.08, obs.height * 0.16, d + 0.08, cx, obs.height * 0.92, cz, 0xd4a442);
          // Radio transceiver box + antenna spire atop desk
          pushColoredBox(armoryParts, 0.36, 0.24, 0.28, cx - 0.18, obs.height + 0.12, cz - 0.05, 0x2c3642);
          pushColoredBox(armoryParts, 0.04, 0.56, 0.04, cx - 0.28, obs.height + 0.44, cz - 0.05, 0x3ef0a0);
          // Clipboard ledger
          pushColoredBox(armoryParts, 0.28, 0.04, 0.34, cx + 0.22, obs.height + 0.02, cz + 0.12, 0xe8d9b5);
        } else if (obs.id === 'armory_grenade_station') {
          // Grenade & Claymore Station rack along East interior wall
          pushColoredBox(armoryParts, w, obs.height * 0.86, d, cx, obs.height * 0.43, cz, 0x3b2f24);
          pushColoredBox(
            armoryParts,
            w + 0.06,
            obs.height * 0.14,
            d + 0.06,
            cx,
            obs.height * 0.93,
            cz,
            0x6a553d
          );
          // 4 olive Frag Grenade orbs (North slot z = 2.2)
          for (let gIdx = 0; gIdx < 4; gIdx++) {
            const gx = cx - 0.15 + (gIdx % 2) * 0.32;
            const gz = CONFIG.ARMORY_FRAG_SLOT_POS.z - 0.16 + Math.floor(gIdx / 2) * 0.32;
            const fragGeo = new THREE.OctahedronGeometry(0.11, 1);
            fragGeo.translate(gx, obs.height + 0.1, gz);
            armoryParts.push(this.colorizeGeometry(fragGeo, 0x4b6e35));
            fragGeo.dispose();
          }
          // 2 curved green Claymore mines (South slot z = 3.4)
          for (let cIdx = 0; cIdx < 2; cIdx++) {
            const czSlot = CONFIG.ARMORY_CLAYMORE_SLOT_POS.z - 0.18 + cIdx * 0.36;
            pushColoredBox(armoryParts, 0.14, 0.24, 0.28, cx - 0.08, obs.height + 0.12, czSlot, 0x3b5e3a);
            pushColoredBox(armoryParts, 0.04, 0.26, 0.3, cx - 0.16, obs.height + 0.13, czSlot, 0x86c978);
          }
        } else if (obs.windowCutout) {
          // Fortified Armory wall split into solid lower sill, vertical side pillars, and upper header
          const win = obs.windowCutout;
          const sillH = win.sillY;
          const headerH = obs.height - win.lintelY;
          const openH = win.lintelY - win.sillY;
          const openMidY = win.sillY + openH * 0.5;

          // Lower solid sill + dark plinth
          pushColoredBox(armoryParts, w, sillH, d, cx, sillH * 0.5, cz, 0x4f5c6b);
          pushColoredBox(armoryParts, w + 0.08, 0.44, d + 0.08, cx, 0.22, cz, 0x2f3844);

          // Upper solid lintel/header
          pushColoredBox(
            armoryParts,
            w,
            headerH,
            d,
            cx,
            win.lintelY + headerH * 0.5,
            cz,
            0x4f5c6b
          );

          // Side pillars & window sill ledge + non-collidable decorative iron bars
          if (win.axis === 'x') {
            const leftW = win.minSpan - obs.minX;
            const rightW = obs.maxX - win.maxSpan;
            const winW = win.maxSpan - win.minSpan;
            const winMidX = (win.minSpan + win.maxSpan) * 0.5;

            pushColoredBox(armoryParts, leftW, openH, d, obs.minX + leftW * 0.5, openMidY, cz, 0x4f5c6b);
            pushColoredBox(armoryParts, rightW, openH, d, win.maxSpan + rightW * 0.5, openMidY, cz, 0x4f5c6b);
            // Framed sill ledge & lintel lip
            pushColoredBox(armoryParts, winW + 0.14, 0.08, d + 0.1, winMidX, win.sillY - 0.02, cz, 0x768596);
            pushColoredBox(armoryParts, winW + 0.14, 0.08, d + 0.08, winMidX, win.lintelY + 0.02, cz, 0x2a323b);

            // Thin decorative iron vertical bars (placed in non-collidable mesh so bullets pass cleanly)
            const barSpacing = winW / 3;
            for (let b = 1; b <= 2; b++) {
              const barGeo = new THREE.BoxGeometry(0.032, openH - 0.04, 0.032);
              barGeo.translate(win.minSpan + barSpacing * b, openMidY, cz);
              armoryWindowBarParts.push(barGeo);
            }
          } else {
            const startD = win.minSpan - obs.minZ;
            const endD = obs.maxZ - win.maxSpan;
            const winD = win.maxSpan - win.minSpan;
            const winMidZ = (win.minSpan + win.maxSpan) * 0.5;

            pushColoredBox(armoryParts, w, openH, startD, cx, openMidY, obs.minZ + startD * 0.5, 0x4f5c6b);
            pushColoredBox(armoryParts, w, openH, endD, cx, openMidY, win.maxSpan + endD * 0.5, 0x4f5c6b);
            // Framed sill ledge & lintel lip
            pushColoredBox(armoryParts, w + 0.1, 0.08, winD + 0.14, cx, win.sillY - 0.02, winMidZ, 0x768596);
            pushColoredBox(armoryParts, w + 0.08, 0.08, winD + 0.14, cx, win.lintelY + 0.02, winMidZ, 0x2a323b);

            // Thin decorative iron vertical bars (non-collidable)
            const barSpacing = winD / 3;
            for (let b = 1; b <= 2; b++) {
              const barGeo = new THREE.BoxGeometry(0.032, openH - 0.04, 0.032);
              barGeo.translate(cx, openMidY, win.minSpan + barSpacing * b);
              armoryWindowBarParts.push(barGeo);
            }
          }
        } else {
          // Solid fortified wall/pillar segment (honors per-room warm timber/stone or cool vault tint)
          const wallColor = obs.color ?? 0x4f5c6b;
          const plinthColor = obs.id.startsWith('room_a_')
            ? 0x36281c
            : obs.id.startsWith('room_b_')
            ? 0x24313d
            : 0x2f3844;
          pushColoredBox(armoryParts, w, obs.height, d, cx, obs.height * 0.5, cz, wallColor);
          pushColoredBox(armoryParts, w + 0.08, 0.48, d + 0.08, cx, 0.24, cz, plinthColor);
          if (obs.id.startsWith('room_b_pillar_')) {
            // Stone vault pillar capital + upper cornice band
            pushColoredBox(armoryParts, w + 0.2, 0.24, d + 0.2, cx, obs.height - 0.14, cz, 0x2a3947);
            pushColoredBox(armoryParts, w + 0.12, 0.14, d + 0.12, cx, 1.85, cz, 0x526b80);
          }
        }
      } else if (obs.kind === 'crate') {
        if (obs.id === 'room_a_barrel_stack') {
          // Room A Powder Magazine central barrel cover stack (timber kegs + iron bands + crate core)
          pushColoredBox(armoryParts, w * 0.62, 1.05, d * 0.68, cx - 0.2, 0.525, cz, 0x6b4a2b);
          const barrelOffsets: [number, number, number][] = [
            [cx - 0.72, 0.56, cz - 0.52],
            [cx + 0.65, 0.56, cz - 0.45],
            [cx + 0.58, 0.56, cz + 0.52],
            [cx - 0.65, 0.56, cz + 0.54],
            [cx + 0.05, 1.38, cz - 0.1],
          ];
          for (const [bx, by, bz] of barrelOffsets) {
            const barrelGeo = new THREE.CylinderGeometry(0.36, 0.4, 1.08, 8);
            barrelGeo.translate(bx, by, bz);
            armoryParts.push(this.colorizeGeometry(barrelGeo, 0x7c4e28));
            barrelGeo.dispose();

            const hoopGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.09, 8);
            hoopGeo.translate(bx, by + 0.26, bz);
            armoryParts.push(this.colorizeGeometry(hoopGeo, 0x2a313a));
            hoopGeo.dispose();
          }
        } else if (obs.requiresPierUnlocked) {
          const crate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, obs.height, d)), crateMat);
          crate.position.set(cx, obs.height * 0.5, cz);
          pierCoverGroup.add(crate);
          collidableMeshes.push(crate);

          const topCrate = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(w * 0.45, 0.75, d * 0.45)),
            crateMat
          );
          topCrate.position.set(cx + w * 0.15, obs.height + 0.375, cz - d * 0.12);
          topCrate.rotation.y = 0.22;
          pierCoverGroup.add(topCrate);
          glbSlots.pierCrateMeshes.push(crate, topCrate);
        } else {
          const baseGeo = new THREE.BoxGeometry(w, obs.height, d);
          baseGeo.translate(cx, obs.height * 0.5, cz);
          staticCrateParts.push(baseGeo);

          const topGeo = new THREE.BoxGeometry(w * 0.45, 0.75, d * 0.45);
          topGeo.rotateY(0.22);
          topGeo.translate(cx + w * 0.15, obs.height + 0.375, cz - d * 0.12);
          staticCrateParts.push(topGeo);
        }
      } else if (obs.kind === 'railing') {
        const wallGeo = new THREE.BoxGeometry(w, obs.height, d);
        wallGeo.translate(cx, obs.height * 0.5, cz);
        stoneWallParts.push(wallGeo);
      } else if (obs.kind === 'debris') {
        // Multi-beam wooden debris barricade
        const beamMat = this.trackMat(
          new THREE.MeshLambertMaterial({ color: 0x5c3e26, flatShading: true })
        );
        const cross1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 2.2, 6.2)), beamMat);
        cross1.position.set(cx, 1.0, cz);
        cross1.rotation.x = 0.12;
        debrisGateGroup.add(cross1);

        const cross2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.5, 0.5, 6.4)), beamMat);
        cross2.position.set(cx - 0.15, 1.5, cz);
        cross2.rotation.x = -0.18;
        debrisGateGroup.add(cross2);

        const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.46, 1.1, 8));
        const barrel1 = new THREE.Mesh(barrelGeo, crateMat);
        barrel1.position.set(cx - 0.35, 0.55, cz - 1.4);
        debrisGateGroup.add(barrel1);

        const barrel2 = new THREE.Mesh(barrelGeo, crateMat);
        barrel2.position.set(cx + 0.25, 0.55, cz + 1.5);
        debrisGateGroup.add(barrel2);
        glbSlots.debrisBarrelMeshes.push(barrel1, barrel2);
        collidableMeshes.push(cross1);
      } else if (obs.kind === 'perk') {
        // Built below from modular PERK_LIST registry with 5 distinct silhouettes
        continue;
      }
    }

    // 5b. Modular 5-Perk-Machine Silhouettes + Colored Beacons from src/game/perks.ts
    const perkBrassMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xe2b249,
        emissive: 0x1f1504,
        flatShading: true,
      })
    );
    const perkBeaconGeo = this.trackGeo(new THREE.OctahedronGeometry(0.21, 0));
    const perkPlaqueGeo = this.trackGeo(new THREE.PlaneGeometry(0.88, 0.44));
    for (const spec of PERK_LIST) {
      const perkGroup = new THREE.Group();
      perkGroup.name = `PerkMachine_${spec.id}`;
      perkGroup.position.set(spec.position.x, 0, spec.position.z);
      perkGroup.rotation.y = spec.facingYaw;

      const bodyMat = this.trackMat(
        new THREE.MeshLambertMaterial({
          color: spec.accentColor,
          emissive: spec.color,
          emissiveIntensity: 0.14,
          flatShading: true,
        })
      );
      const signMat = this.trackMat(
        new THREE.MeshBasicMaterial({ map: this.createPerkSignTexture(spec) })
      );
      const beaconMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: spec.color })
      );

      // Distinct low-poly cabinet + brass crown silhouette per perk
      const trimParts: THREE.BufferGeometry[] = [];
      let bodyW = 1.04;
      let bodyH = 1.88;
      let bodyD = 0.86;
      if (spec.id === 'quick_revive') {
        // Siren's Draft: sleek nautical column with swept wave-crest side fins
        bodyW = 0.94;
        bodyH = 1.96;
        bodyD = 0.8;
        const finL = new THREE.BoxGeometry(0.14, 1.32, 0.34);
        finL.translate(-0.52, 1.18, -0.08);
        const finR = new THREE.BoxGeometry(0.14, 1.32, 0.34);
        finR.translate(0.52, 1.18, -0.08);
        const crest = new THREE.ConeGeometry(0.32, 0.42, 6);
        crest.translate(0, 2.24, 0);
        trimParts.push(finL, finR, crest);
      } else if (spec.id === 'speed_cola') {
        // Gale-Force Grogg: stepped apothecary dispenser with dual slanted shoulder bottle racks
        bodyW = 1.08;
        bodyH = 1.82;
        bodyD = 0.86;
        const rackL = new THREE.BoxGeometry(0.24, 0.68, 0.62);
        rackL.translate(-0.52, 1.48, 0);
        const rackR = new THREE.BoxGeometry(0.24, 0.68, 0.62);
        rackR.translate(0.52, 1.48, 0);
        const spire = new THREE.CylinderGeometry(0.12, 0.24, 0.48, 6);
        spire.translate(0, 2.24, 0);
        trimParts.push(rackL, rackR, spire);
      } else if (spec.id === 'double_tap') {
        // Twin-Flint Tonic: broad gunsmith cabinet with twin vertical brass flintlock pipes
        bodyW = 1.12;
        bodyH = 1.86;
        bodyD = 0.88;
        const pipeL = new THREE.CylinderGeometry(0.085, 0.095, 0.56, 8);
        pipeL.translate(-0.24, 2.26, 0);
        const pipeR = new THREE.CylinderGeometry(0.085, 0.095, 0.56, 8);
        pipeR.translate(0.24, 2.26, 0);
        const bridge = new THREE.BoxGeometry(0.62, 0.12, 0.26);
        bridge.translate(0, 2.18, 0);
        trimParts.push(pipeL, pipeR, bridge);
      } else if (spec.id === 'juggernog') {
        // Iron Kraken Rum: armored crimson & brass vault with horizontal rum-keg crown
        bodyW = 1.1;
        bodyH = 1.9;
        bodyD = 0.9;
        const bolsterL = new THREE.BoxGeometry(0.16, 1.64, 0.94);
        bolsterL.translate(-0.56, 0.98, 0);
        const bolsterR = new THREE.BoxGeometry(0.16, 1.64, 0.94);
        bolsterR.translate(0.56, 0.98, 0);
        const kegFlask = new THREE.CylinderGeometry(0.22, 0.24, 0.44, 8);
        kegFlask.translate(0, 2.24, 0);
        trimParts.push(bolsterL, bolsterR, kegFlask);
      } else {
        // Tradewind Rum (Stamin-Up): angled sail-crest cabinet with brass compass-wheel topper
        bodyW = 1.02;
        bodyH = 1.94;
        bodyD = 0.84;
        const sailL = new THREE.BoxGeometry(0.12, 0.85, 0.56);
        sailL.rotateZ(0.2);
        sailL.translate(-0.54, 1.64, 0);
        const sailR = new THREE.BoxGeometry(0.12, 0.85, 0.56);
        sailR.rotateZ(-0.2);
        sailR.translate(0.54, 1.64, 0);
        const wheel = new THREE.TorusGeometry(0.2, 0.05, 6, 8);
        wheel.translate(0, 2.26, 0);
        trimParts.push(sailL, sailR, wheel);
      }

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(bodyW, bodyH, bodyD)),
        bodyMat
      );
      body.position.set(0, bodyH * 0.5, 0);
      perkGroup.add(body);
      collidableMeshes.push(body);

      const trimBase = new THREE.BoxGeometry(bodyW + 0.1, 0.22, bodyD + 0.08);
      trimBase.translate(0, 0.11, 0);
      const trimCrown = new THREE.BoxGeometry(bodyW + 0.12, 0.22, bodyD + 0.1);
      trimCrown.translate(0, bodyH + 0.11, 0);
      trimParts.push(trimBase, trimCrown);

      const brassMesh = new THREE.Mesh(this.mergeAndTrack(trimParts), perkBrassMat);
      perkGroup.add(brassMesh);

      // Emissive dispenser window strip on front face
      const glowStrip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(bodyW * 0.66, 0.22, 0.04)),
        beaconMat
      );
      glowStrip.position.set(0, 0.86, bodyD * 0.5 + 0.015);
      perkGroup.add(glowStrip);

      const plaque = new THREE.Mesh(perkPlaqueGeo, signMat);
      plaque.position.set(0, 1.44, bodyD * 0.5 + 0.02);
      perkGroup.add(plaque);

      const beacon = new THREE.Mesh(perkBeaconGeo, beaconMat);
      beacon.position.set(spec.position.x, 2.72, spec.position.z);
      group.add(beacon);
      perkBeacons.push(beacon);
      group.add(perkGroup);
    }

    // Batched Fortified Center Armory + Room A + Room B Roofs, Buttresses, Interior Floors & Racks (1 draw call!)
    const ab = CONFIG.ARMORY_BOUNDS;
    const armoryCx = (ab.minX + ab.maxX) * 0.5;
    const armoryCz = (ab.minZ + ab.maxZ) * 0.5;
    const armoryW = ab.maxX - ab.minX;
    const armoryD = ab.maxZ - ab.minZ;

    // 4 Corner stone buttress pillars
    const cornerOffsets: [number, number][] = [
      [ab.minX + 0.22, ab.minZ + 0.22],
      [ab.maxX - 0.22, ab.minZ + 0.22],
      [ab.minX + 0.22, ab.maxZ - 0.22],
      [ab.maxX - 0.22, ab.maxZ - 0.22],
    ];
    for (const [px, pz] of cornerOffsets) {
      const col = new THREE.BoxGeometry(0.68, ab.height - 0.1, 0.68);
      col.translate(px, (ab.height - 0.1) * 0.5, pz);
      armoryParts.push(this.colorizeGeometry(col, 0x2b333d));
      col.dispose();

      const cap = new THREE.BoxGeometry(0.52, 0.22, 0.52);
      cap.translate(px, ab.height + 0.39, pz);
      armoryParts.push(this.colorizeGeometry(cap, 0xd4a442));
      cap.dispose();
    }

    // Armory roof slab + parapet battlements across 20m × 15m roof
    const roofGeo = new THREE.BoxGeometry(armoryW + 0.55, 0.28, armoryD + 0.55);
    roofGeo.translate(armoryCx, ab.height + 0.14, armoryCz);
    armoryParts.push(this.colorizeGeometry(roofGeo, 0x262d36));
    roofGeo.dispose();

    const battlementCoords: [number, number][] = [
      [-8.0, ab.maxZ + 0.12],
      [-4.0, ab.maxZ + 0.12],
      [0, ab.maxZ + 0.12],
      [4.0, ab.maxZ + 0.12],
      [8.0, ab.maxZ + 0.12],
      [-8.0, ab.minZ - 0.12],
      [-4.0, ab.minZ - 0.12],
      [0, ab.minZ - 0.12],
      [4.0, ab.minZ - 0.12],
      [8.0, ab.minZ - 0.12],
      [ab.minX - 0.12, -5.2],
      [ab.minX - 0.12, -1.8],
      [ab.minX - 0.12, 1.6],
      [ab.minX - 0.12, 4.8],
      [ab.maxX + 0.12, -5.2],
      [ab.maxX + 0.12, -1.8],
      [ab.maxX + 0.12, 1.6],
      [ab.maxX + 0.12, 4.8],
    ];
    for (const [bx, bz] of battlementCoords) {
      const merlon = new THREE.BoxGeometry(0.85, 0.42, 0.35);
      merlon.translate(bx, ab.height + 0.46, bz);
      armoryParts.push(this.colorizeGeometry(merlon, 0x3b444f));
      merlon.dispose();
    }

    // Room A (Powder Magazine, West) floor, roof slab, timber ceiling rafters, corner posts & SMG rack
    const ra = CONFIG.ROOM_A_BOUNDS;
    const raW = ra.maxX - ra.minX;
    const raD = ra.maxZ - ra.minZ;
    const raCx = (ra.minX + ra.maxX) * 0.5;
    const raCz = (ra.minZ + ra.maxZ) * 0.5;
    pushColoredBox(armoryParts, raW - 0.45, 0.04, raD - 0.9, raCx + 0.22, 0.018, raCz, 0x4b3522);
    pushColoredBox(armoryParts, raW + 0.35, 0.28, raD + 0.45, raCx - 0.12, ra.height + 0.14, raCz, 0x2e2319);
    // Overhead heavy timber beams across Room A ceiling
    for (const beamX of [-21.0, -17.0, -13.0]) {
      pushColoredBox(armoryParts, 0.34, 0.24, raD - 0.9, beamX, ra.height - 0.14, raCz, 0x3c2919);
    }
    // Room A West corner posts
    pushColoredBox(armoryParts, 0.62, ra.height - 0.1, 0.62, ra.minX + 0.22, (ra.height - 0.1) * 0.5, ra.minZ + 0.22, 0x382a1e);
    pushColoredBox(armoryParts, 0.62, ra.height - 0.1, 0.62, ra.minX + 0.22, (ra.height - 0.1) * 0.5, ra.maxZ - 0.22, 0x382a1e);
    // Room A SMG Wall-Buy backboard & gun silhouette on South interior wall
    pushColoredBox(armoryParts, 1.95, 0.92, 0.1, CONFIG.WALL_BUY_POS.x, 1.4, ra.maxZ - 0.5, 0x5c3c24);
    pushColoredBox(armoryParts, 0.85, 0.14, 0.08, CONFIG.WALL_BUY_POS.x, 1.24, ra.maxZ - 0.58, 0x3ef0a0);

    // Room B (Harbor Morgue, East) slate floor, stone vault roof, vault ribs, corner pilasters & Shotgun rack
    const rb = CONFIG.ROOM_B_BOUNDS;
    const rbW = rb.maxX - rb.minX;
    const rbD = rb.maxZ - rb.minZ;
    const rbCx = (rb.minX + rb.maxX) * 0.5;
    const rbCz = (rb.minZ + rb.maxZ) * 0.5;
    pushColoredBox(armoryParts, rbW - 0.45, 0.04, rbD - 0.9, rbCx - 0.22, 0.018, rbCz, 0x2b3b47);
    pushColoredBox(armoryParts, rbW + 0.35, 0.28, rbD + 0.45, rbCx + 0.12, rb.height + 0.14, rbCz, 0x202d38);
    // Overhead coastal stone vault ribs across Room B ceiling
    for (const ribX of [13.0, 17.0, 21.0]) {
      pushColoredBox(armoryParts, 0.36, 0.24, rbD - 0.9, ribX, rb.height - 0.14, rbCz, 0x2e4152);
    }
    // Room B East corner pilasters
    pushColoredBox(armoryParts, 0.62, rb.height - 0.1, 0.62, rb.maxX - 0.22, (rb.height - 0.1) * 0.5, rb.minZ + 0.22, 0x243340);
    pushColoredBox(armoryParts, 0.62, rb.height - 0.1, 0.62, rb.maxX - 0.22, (rb.height - 0.1) * 0.5, rb.maxZ - 0.22, 0x243340);
    // Room B Shotgun Wall-Buy backboard & gun silhouette on North interior wall
    pushColoredBox(armoryParts, 1.95, 0.92, 0.1, CONFIG.ROOM_B_SHOTGUN_POS.x, 1.4, rb.minZ + 0.5, 0x2b3d4f);
    pushColoredBox(armoryParts, 0.95, 0.14, 0.08, CONFIG.ROOM_B_SHOTGUN_POS.x, 1.24, rb.minZ + 0.58, 0xff8f44);

    // Expanded interior timber/slate floor (19.1m × 14.1m) + wooden wall weapon rack backboards
    const armoryFloorGeo = new THREE.BoxGeometry(armoryW - 0.9, 0.04, armoryD - 0.9);
    armoryFloorGeo.translate(armoryCx, 0.015, armoryCz);
    armoryParts.push(this.colorizeGeometry(armoryFloorGeo, 0x3a2d23));
    armoryFloorGeo.dispose();

    const rackPanelW = new THREE.BoxGeometry(0.1, 0.9, 1.9);
    rackPanelW.translate(ab.minX + 0.5, 1.4, CONFIG.ARMORY_RIFLE_POS.z);
    armoryParts.push(this.colorizeGeometry(rackPanelW, 0x5c3c24));
    rackPanelW.dispose();

    const rackPanelE1 = new THREE.BoxGeometry(0.1, 0.9, 1.75);
    rackPanelE1.translate(ab.maxX - 0.5, 1.4, CONFIG.ARMORY_SHOTGUN_POS.z);
    armoryParts.push(this.colorizeGeometry(rackPanelE1, 0x5c3c24));
    rackPanelE1.dispose();

    const rackPanelE2 = new THREE.BoxGeometry(0.1, 0.9, 1.85);
    rackPanelE2.translate(ab.maxX - 0.5, 1.4, CONFIG.ARMORY_SNIPER_POS.z);
    armoryParts.push(this.colorizeGeometry(rackPanelE2, 0x5c3c24));
    rackPanelE2.dispose();

    // Decorative low-poly wall display gun silhouettes merged directly into Armory static mesh (0 extra draw calls)
    const rifleDisplay = new THREE.BoxGeometry(0.08, 0.14, 0.95);
    rifleDisplay.translate(ab.minX + 0.58, 1.24, CONFIG.ARMORY_RIFLE_POS.z);
    armoryParts.push(this.colorizeGeometry(rifleDisplay, 0x4c5664));
    rifleDisplay.dispose();

    const shotgunDisplay = new THREE.BoxGeometry(0.08, 0.13, 0.9);
    shotgunDisplay.translate(ab.maxX - 0.58, 1.24, CONFIG.ARMORY_SHOTGUN_POS.z);
    armoryParts.push(this.colorizeGeometry(shotgunDisplay, 0x7c4a2a));
    shotgunDisplay.dispose();

    const sniperDisplay = new THREE.BoxGeometry(0.08, 0.15, 1.18);
    sniperDisplay.translate(ab.maxX - 0.58, 1.24, CONFIG.ARMORY_SNIPER_POS.z);
    armoryParts.push(this.colorizeGeometry(sniperDisplay, 0x7cf8ff));
    sniperDisplay.dispose();

    // Exterior Riot Shield Duo Terminal Console mounted on South-East front stone pier (clear of South window)
    const rk = CONFIG.ARMORY_RIOT_KIOSK_POS;
    pushColoredBox(armoryParts, 0.56, 1.38, 0.24, rk.x, 0.69, rk.z, 0x26313d);
    pushColoredBox(armoryParts, 0.62, 0.14, 0.3, rk.x, 1.42, rk.z + 0.02, 0xd4a442);
    pushColoredBox(armoryParts, 0.44, 0.28, 0.06, rk.x, 1.12, rk.z + 0.13, 0x29b6f6);

    if (armoryParts.length > 0) {
      const armoryMat = this.trackMat(
        new THREE.MeshLambertMaterial({
          color: 0xffffff,
          emissive: 0x252e3a,
          flatShading: true,
          vertexColors: true,
        })
      );
      const mergedArmoryMesh = new THREE.Mesh(this.mergeAndTrack(armoryParts), armoryMat);
      group.add(mergedArmoryMesh);
      collidableMeshes.push(mergedArmoryMesh);
    }

    // Decorative iron window bars (intentionally NOT in collidableMeshes so bullets pass cleanly)
    if (armoryWindowBarParts.length > 0) {
      const barMat = this.trackMat(
        new THREE.MeshLambertMaterial({ color: 0x202730, flatShading: true })
      );
      const mergedBars = new THREE.Mesh(this.mergeAndTrack(armoryWindowBarParts), barMat);
      group.add(mergedBars);
    }

    // Practical zero-PointLight lighting: batched MeshBasic ceiling lanterns + soft radial floor glow pools + sconces
    // Warm amber (0xffc875) inside Armory & Room A (Powder Magazine); Cool seafoam/cyan (0x6ce8ff) inside Room B (Harbor Morgue)
    const warmCeilingLanternMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffc875 }));
    const coolCeilingLanternMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x6ce8ff }));
    const lanternCageMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x262e38, flatShading: true })
    );
    const warmFloorGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createWarmFloorGlowTexture(),
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    const coolFloorGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createCoolFloorGlowTexture(),
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      })
    );
    const floorGlowGeo = this.trackGeo(new THREE.PlaneGeometry(7.2, 7.2));
    const roomFloorGlowGeo = this.trackGeo(new THREE.PlaneGeometry(6.4, 6.4));

    const warmLanternGlowParts: THREE.BufferGeometry[] = [];
    const coolLanternGlowParts: THREE.BufferGeometry[] = [];
    const ceilingCageParts: THREE.BufferGeometry[] = [];

    const addCeilingLantern = (
      lx: number,
      lz: number,
      ceilingY: number,
      glowTarget: THREE.BufferGeometry[],
      floorMat: THREE.MeshBasicMaterial,
      glowGeo: THREE.PlaneGeometry
    ) => {
      // Suspension chain + brass/iron cap + emissive lantern globe
      const chain = new THREE.BoxGeometry(0.06, 0.48, 0.06);
      chain.translate(lx, ceilingY - 0.24, lz);
      ceilingCageParts.push(chain);

      const hood = new THREE.CylinderGeometry(0.16, 0.34, 0.14, 6);
      hood.translate(lx, ceilingY - 0.52, lz);
      ceilingCageParts.push(hood);

      const baseRing = new THREE.CylinderGeometry(0.24, 0.18, 0.08, 6);
      baseRing.translate(lx, ceilingY - 0.88, lz);
      ceilingCageParts.push(baseRing);

      const core = new THREE.OctahedronGeometry(0.22, 0);
      core.translate(lx, ceilingY - 0.7, lz);
      glowTarget.push(core);

      const glowStrip = new THREE.BoxGeometry(1.5, 0.06, 0.55);
      glowStrip.translate(lx, ceilingY - 0.06, lz);
      glowTarget.push(glowStrip);

      const floorGlow = new THREE.Mesh(glowGeo, floorMat);
      floorGlow.rotation.x = -Math.PI / 2;
      floorGlow.position.set(lx, 0.048, lz);
      group.add(floorGlow);
    };

    // Armory warm amber ceiling lanterns (3 across main hall)
    for (const lx of [-5.5, 0, 5.5]) {
      addCeilingLantern(lx, armoryCz, ab.height, warmLanternGlowParts, warmFloorGlowMat, floorGlowGeo);
    }
    // Room A (Powder Magazine) warm amber ceiling lanterns (2 flanking barrel cover)
    addCeilingLantern(-13.8, 0, ra.height, warmLanternGlowParts, warmFloorGlowMat, roomFloorGlowGeo);
    addCeilingLantern(-20.2, 0, ra.height, warmLanternGlowParts, warmFloorGlowMat, roomFloorGlowGeo);

    // Room B (Harbor Morgue) cool seafoam/cyan ceiling lanterns (3 clear of stone pillars)
    addCeilingLantern(13.0, -3.0, rb.height, coolLanternGlowParts, coolFloorGlowMat, roomFloorGlowGeo);
    addCeilingLantern(17.0, 0.0, rb.height, coolLanternGlowParts, coolFloorGlowMat, roomFloorGlowGeo);
    addCeilingLantern(21.0, 3.0, rb.height, coolLanternGlowParts, coolFloorGlowMat, roomFloorGlowGeo);

    group.add(new THREE.Mesh(this.mergeAndTrack(ceilingCageParts), lanternCageMat));
    group.add(new THREE.Mesh(this.mergeAndTrack(warmLanternGlowParts), warmCeilingLanternMat));
    group.add(new THREE.Mesh(this.mergeAndTrack(coolLanternGlowParts), coolCeilingLanternMat));

    // Eye-level warm brass wall sconces inside Armory & Room A + cool cyan sconces inside Room B (batched)
    const warmSconceConfigs: { x: number; z: number; axis: 'x' | 'z' }[] = [
      // Armory
      { x: -1.8, z: ab.maxZ - 0.51, axis: 'x' },
      { x: 1.8, z: ab.maxZ - 0.51, axis: 'x' },
      { x: -8.3, z: ab.maxZ - 0.51, axis: 'x' },
      { x: 8.3, z: ab.maxZ - 0.51, axis: 'x' },
      { x: -1.8, z: ab.minZ + 0.51, axis: 'x' },
      { x: 1.8, z: ab.minZ + 0.51, axis: 'x' },
      { x: ab.minX + 0.51, z: -4.1, axis: 'z' },
      { x: ab.minX + 0.51, z: 1.2, axis: 'z' },
      { x: ab.maxX - 0.51, z: -2.6, axis: 'z' },
      { x: ab.maxX - 0.51, z: 3.4, axis: 'z' },
      // Room A (Powder Magazine)
      { x: -13.5, z: ra.maxZ - 0.51, axis: 'x' },
      { x: -20.5, z: ra.maxZ - 0.51, axis: 'x' },
      { x: -13.5, z: ra.minZ + 0.51, axis: 'x' },
      { x: ra.minX + 0.51, z: -3.2, axis: 'z' },
      { x: ra.minX + 0.51, z: 3.2, axis: 'z' },
    ];
    const coolSconceConfigs: { x: number; z: number; axis: 'x' | 'z' }[] = [
      // Room B (Harbor Morgue)
      { x: 13.5, z: rb.minZ + 0.51, axis: 'x' },
      { x: 20.5, z: rb.minZ + 0.51, axis: 'x' },
      { x: 13.5, z: rb.maxZ - 0.51, axis: 'x' },
      { x: rb.maxX - 0.51, z: -3.2, axis: 'z' },
      { x: rb.maxX - 0.51, z: 3.2, axis: 'z' },
    ];
    const sconceBracketParts: THREE.BufferGeometry[] = [];
    const warmSconceGlowParts: THREE.BufferGeometry[] = [];
    const coolSconceGlowParts: THREE.BufferGeometry[] = [];

    const pushSconces = (
      configs: { x: number; z: number; axis: 'x' | 'z' }[],
      glowTarget: THREE.BufferGeometry[]
    ) => {
      for (const sc of configs) {
        const bw = sc.axis === 'x' ? 0.34 : 0.08;
        const bd = sc.axis === 'x' ? 0.08 : 0.34;
        const gw = sc.axis === 'x' ? 0.24 : 0.1;
        const gd = sc.axis === 'x' ? 0.1 : 0.24;

        const bracket = new THREE.BoxGeometry(bw, 0.38, bd);
        bracket.translate(sc.x, 2.55, sc.z);
        sconceBracketParts.push(bracket);

        const glow = new THREE.BoxGeometry(gw, 0.24, gd);
        glow.translate(sc.x, 2.58, sc.z);
        glowTarget.push(glow);
      }
    };
    pushSconces(warmSconceConfigs, warmSconceGlowParts);
    pushSconces(coolSconceConfigs, coolSconceGlowParts);

    const sconceBracketMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xc5973b, emissive: 0x1a1204, flatShading: true })
    );
    group.add(new THREE.Mesh(this.mergeAndTrack(sconceBracketParts), sconceBracketMat));
    group.add(new THREE.Mesh(this.mergeAndTrack(warmSconceGlowParts), warmCeilingLanternMat));
    group.add(new THREE.Mesh(this.mergeAndTrack(coolSconceGlowParts), coolCeilingLanternMat));

    // Exterior & Interior Armory + Exit Doorway Signage
    const armorySignMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createStationSignTexture('ARMORY', 'CURSED COURTYARD', '#f4be42', '#17120c'),
      })
    );
    const armorySignGeo = this.trackGeo(new THREE.PlaneGeometry(2.05, 0.72));
    const signSouth = new THREE.Mesh(armorySignGeo, armorySignMat);
    signSouth.position.set(0, 3.2, ab.maxZ + 0.04);
    group.add(signSouth);

    const signNorth = new THREE.Mesh(armorySignGeo, armorySignMat);
    signNorth.position.set(0, 3.2, ab.minZ - 0.04);
    signNorth.rotation.y = Math.PI;
    group.add(signNorth);

    // Interior doorway headers guiding player toward West (Powder Magazine) and East (Harbor Morgue) exits
    const westDoorSign = new THREE.Mesh(
      armorySignGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('POWDER MAGAZINE', 'WEST DOOR — 750', '#ffc875', '#21160c'),
        })
      )
    );
    westDoorSign.position.set(ab.minX + 0.52, 3.45, CONFIG.ARMORY_DOORS[0].z);
    westDoorSign.rotation.y = Math.PI / 2;
    group.add(westDoorSign);

    const eastDoorSign = new THREE.Mesh(
      armorySignGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('HARBOR MORGUE', 'EAST DOOR — 750', '#6ce8ff', '#0c1c26'),
        })
      )
    );
    eastDoorSign.position.set(ab.maxX - 0.52, 3.45, CONFIG.ARMORY_DOORS[1].z);
    eastDoorSign.rotation.y = -Math.PI / 2;
    group.add(eastDoorSign);

    const riotPlaque = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.92, 0.44)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('RIOT DUO', '1,000 DOUBLOONS', '#61d8ff', '#0d1a26'),
        })
      )
    );
    riotPlaque.position.set(rk.x, 1.76, rk.z + 0.06);
    group.add(riotPlaque);

    const plaqueGeo = this.trackGeo(new THREE.PlaneGeometry(1.45, 0.65));
    const riflePlaque = new THREE.Mesh(
      plaqueGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('ASSAULT RIFLE', '1,500 DOUBLOONS', '#f4d35e'),
        })
      )
    );
    riflePlaque.position.set(ab.minX + 0.56, 1.65, CONFIG.ARMORY_RIFLE_POS.z);
    riflePlaque.rotation.y = Math.PI / 2;
    group.add(riflePlaque);

    const shotgunPlaqueMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createStationSignTexture('BLUNDERBUSS', '1,250 DOUBLOONS', '#ff8f44'),
      })
    );
    const shotgunPlaque = new THREE.Mesh(plaqueGeo, shotgunPlaqueMat);
    shotgunPlaque.position.set(ab.maxX - 0.56, 1.65, CONFIG.ARMORY_SHOTGUN_POS.z);
    shotgunPlaque.rotation.y = -Math.PI / 2;
    group.add(shotgunPlaque);

    // Room B (Harbor Morgue) Shotgun Wall-Buy Plaque on North interior wall
    const roomBShotgunPlaque = new THREE.Mesh(plaqueGeo, shotgunPlaqueMat);
    roomBShotgunPlaque.position.set(CONFIG.ROOM_B_SHOTGUN_POS.x, 1.68, rb.minZ + 0.56);
    group.add(roomBShotgunPlaque);

    const sniperPlaque = new THREE.Mesh(
      plaqueGeo,
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('KRAKEN SNIPER', '2,200 DOUBLOONS', '#7cf8ff'),
        })
      )
    );
    sniperPlaque.position.set(ab.maxX - 0.56, 1.65, CONFIG.ARMORY_SNIPER_POS.z);
    sniperPlaque.rotation.y = -Math.PI / 2;
    group.add(sniperPlaque);

    const ammoBoxPlaque = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.95, 0.48)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('AMMO REFILL', '250 DOUBLOONS', '#3ef0a0', '#0c1f16'),
        })
      )
    );
    ammoBoxPlaque.position.set(CONFIG.ARMORY_AMMO_BOX_POS.x + 0.45, 1.08, CONFIG.ARMORY_AMMO_BOX_POS.z + 0.45);
    ammoBoxPlaque.rotation.y = Math.PI / 4;
    group.add(ammoBoxPlaque);

    const mercPlaque = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.15, 0.52)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('MERCENARY', '1,500 DOUBLOONS', '#7cf8ff', '#112233'),
          side: THREE.DoubleSide,
        })
      )
    );
    mercPlaque.position.set(CONFIG.ARMORY_MERC_KIOSK_POS.x + 0.15, 1.48, CONFIG.ARMORY_MERC_KIOSK_POS.z + 0.36);
    group.add(mercPlaque);

    const grenadePlaque = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.55, 0.68)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('FRAGS 250', 'CLAYMORE 500', '#7bf08a', '#131d13'),
        })
      )
    );
    grenadePlaque.position.set(ab.maxX - 0.56, 1.62, CONFIG.ARMORY_GRENADE_STATION_POS.z);
    grenadePlaque.rotation.y = -Math.PI / 2;
    group.add(grenadePlaque);

    // Interactive Mystery Box Crate (West Interior Wall: x = -8.7, z = -0.5)
    const mysteryBox = this.createMysteryBoxVisual();
    mysteryBox.root.position.set(
      CONFIG.ARMORY_MYSTERY_BOX_POS.x,
      0,
      CONFIG.ARMORY_MYSTERY_BOX_POS.z
    );
    group.add(mysteryBox.root);
    collidableMeshes.push(mysteryBox.root);

    // Finalize merged static stone walls & courtyard crates (2 total draw calls)
    if (stoneWallParts.length > 0) {
      const mergedStoneMesh = new THREE.Mesh(this.mergeAndTrack(stoneWallParts), stoneWallMat);
      group.add(mergedStoneMesh);
      collidableMeshes.push(mergedStoneMesh);
    }
    if (staticCrateParts.length > 0) {
      const mergedCrateMesh = new THREE.Mesh(this.mergeAndTrack(staticCrateParts), crateMat);
      group.add(mergedCrateMesh);
      collidableMeshes.push(mergedCrateMesh);
      glbSlots.staticCrateMesh = mergedCrateMesh;
    }

    // 6. SMG & Burst Carbine Wall-Buy Station Plaques inside Room A
    const wallBuyMat = this.trackMat(
      new THREE.MeshBasicMaterial({ map: this.createWallBuySignTexture() })
    );
    const wallBuyIndicator = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.75, 0.88)),
      wallBuyMat
    );
    wallBuyIndicator.position.set(CONFIG.WALL_BUY_POS.x, 1.68, ra.maxZ - 0.56);
    wallBuyIndicator.rotation.y = Math.PI;
    group.add(wallBuyIndicator);

    const carbineWallPlaque = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.55, 0.72)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('BURST CARBINE', '1,650 DOUBLOONS', '#9ef0ff', '#0d1c26'),
        })
      )
    );
    carbineWallPlaque.position.set(CONFIG.ROOM_A_CARBINE_POS.x, 1.68, ra.minZ + 0.56);
    group.add(carbineWallPlaque);

    // 6b. Cursed Forge / Pack-a-Punch Kiosk on the Unlocked Pier (x: 41.5, z: 0.0, 0 PointLights)
    const papKioskGroup = new THREE.Group();
    papKioskGroup.position.set(CONFIG.PAP_POS.x, 0, CONFIG.PAP_POS.z);

    const papBodyMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x261533, emissive: 0x160722, flatShading: true })
    );
    const papTrimMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xd9a841, emissive: 0x261804, flatShading: true })
    );
    const papGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xe040fb }));
    const papCoreMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd54f }));

    const papBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.38, 1.15, 1.75)), papBodyMat);
    papBase.position.set(0, 0.58, 0);
    papKioskGroup.add(papBase);

    const papArch = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 1.05, 1.48)), papBodyMat);
    papArch.position.set(0.08, 1.68, 0);
    papKioskGroup.add(papArch);

    const papCrown = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.44, 0.16, 1.84)), papTrimMat);
    papCrown.position.set(0, 2.26, 0);
    papKioskGroup.add(papCrown);

    const papSlot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.36, 1.08)), papGlowMat);
    papSlot.position.set(-0.68, 1.12, 0);
    papKioskGroup.add(papSlot);

    const papBeacon = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.28, 0)), papCoreMat);
    papBeacon.position.set(0, 2.68, 0);
    papKioskGroup.add(papBeacon);

    const papSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.58, 0.56)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createStationSignTexture('CURSED FORGE', 'PACK-A-PUNCH 5,000', '#e040fb', '#170a22'),
        })
      )
    );
    papSign.position.set(-0.71, 1.76, 0);
    papSign.rotation.y = -Math.PI / 2;
    papKioskGroup.add(papSign);

    const papGlowFloor = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(5.6, 5.6)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.createWarmFloorGlowTexture(),
          color: 0xe040fb,
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
        })
      )
    );
    papGlowFloor.rotation.x = -Math.PI / 2;
    papGlowFloor.position.set(0, 0.046, 0);
    papKioskGroup.add(papGlowFloor);

    group.add(papKioskGroup);
    collidableMeshes.push(papKioskGroup);

    // 7. Lantern Posts around Courtyard & Pier (batched poles/caps, emissive flames + soft floor glow pools, 0 PointLights)
    const postMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x1c2126, flatShading: true })
    );
    const flameMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: CONFIG.COLORS.LANTERN_AMBER })
    );
    const postGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createWarmFloorGlowTexture(),
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    const postGlowGeo = this.trackGeo(new THREE.PlaneGeometry(5.2, 5.2));
    const flameGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    const lanternPostParts: THREE.BufferGeometry[] = [];
    const lanternCoords: [number, number][] = [
      [-26.0, -21.0],
      [25.8, -21.0],
      [-26.0, 21.0],
      [25.8, 21.0],
      [-11.2, 8.2],
      [11.2, 8.2],
      [26.8, -3.5],
      [26.8, 3.5],
      [44.5, -5.8],
      [44.5, 5.8],
    ];
    for (const [lx, lz] of lanternCoords) {
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.2, 6);
      poleGeo.translate(lx, 1.6, lz);
      lanternPostParts.push(poleGeo);

      const capGeo = new THREE.ConeGeometry(0.24, 0.2, 6);
      capGeo.translate(lx, 3.35, lz);
      lanternPostParts.push(capGeo);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(lx, 3.12, lz);
      group.add(flame);
      lanternFlames.push(flame);

      const postGlow = new THREE.Mesh(postGlowGeo, postGlowMat);
      postGlow.rotation.x = -Math.PI / 2;
      postGlow.position.set(lx, lx > CONFIG.COURTYARD_BOUNDS.maxX ? 0.042 : 0.036, lz);
      group.add(postGlow);
    }
    if (lanternPostParts.length > 0) {
      const mergedPosts = new THREE.Mesh(this.mergeAndTrack(lanternPostParts), postMat);
      group.add(mergedPosts);
    }

    // 8. Luminous Harvest Moon above the North-East sea horizon (fog-exempt)
    const moonMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xdfeeff, fog: false })
    );
    const moonMesh = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(4.2, 20)), moonMat);
    moonMesh.position.set(22, 28, -68);
    moonMesh.lookAt(0, 2, 0);
    group.add(moonMesh);

    // 9. Tall Vista Landmark: Cursed Pirate Galleon moored in the North-East mist
    const galleonGroup = new THREE.Group();
    galleonGroup.position.set(16, -0.3, -34);
    galleonGroup.rotation.y = -0.38;

    const hullMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x261a12, flatShading: true })
    );
    const sailMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x70857c,
        flatShading: true,
        side: THREE.DoubleSide,
      })
    );

    const hullParts: THREE.BufferGeometry[] = [];
    const hullGeo = new THREE.BoxGeometry(20, 4.2, 6.5);
    hullGeo.translate(0, 2.0, 0);
    hullParts.push(hullGeo);

    const sternGeo = new THREE.BoxGeometry(6, 3.2, 6.2);
    sternGeo.translate(-7, 5.2, 0);
    hullParts.push(sternGeo);

    const mainMastGeo = new THREE.CylinderGeometry(0.28, 0.38, 16, 7);
    mainMastGeo.translate(0, 10, 0);
    hullParts.push(mainMastGeo);

    const foreMastGeo = new THREE.CylinderGeometry(0.22, 0.3, 12, 7);
    foreMastGeo.translate(6, 8, 0);
    hullParts.push(foreMastGeo);

    const mergedHull = new THREE.Mesh(this.mergeAndTrack(hullParts), hullMat);
    galleonGroup.add(mergedHull);

    const mainSail = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(7.5, 6.5)), sailMat);
    mainSail.position.set(0.5, 11, 0);
    mainSail.rotation.y = Math.PI / 2;
    galleonGroup.add(mainSail);

    const sternLantern = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.45, 8, 8)),
      this.rombieEyeMat
    );
    sternLantern.position.set(-10.2, 6.0, 0);
    galleonGroup.add(sternLantern);

    group.add(galleonGroup);

    return {
      group,
      debrisGateGroup,
      pierCoverGroup,
      papKioskGroup,
      papBeacon,
      wallBuyIndicator,
      perkBeacon: perkBeacons[0] ?? null,
      perkBeacons,
      mysteryBox,
      collidableMeshes,
      waterMesh,
      lanternFlames,
      galleonGroup,
      glbSlots,
    };
  }

  private createMysteryBoxVisual(): MysteryBoxVisual {
    const root = new THREE.Group();
    const oakMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x5c381f, emissive: 0x120a04, flatShading: true })
    );
    const brassMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0xd9a841, emissive: 0x1e1404, flatShading: true })
    );
    const trimMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x3ef0a0 })
    );

    // Chest base (1.1m wide X × 0.72m tall Y × 2.15m long Z)
    const baseParts: THREE.BufferGeometry[] = [];
    const chestBody = new THREE.BoxGeometry(1.06, 0.68, 2.05);
    chestBody.translate(0, 0.34, 0);
    baseParts.push(chestBody);
    const baseMesh = new THREE.Mesh(this.mergeAndTrack(baseParts), oakMat);
    root.add(baseMesh);

    // Brass chest straps
    const strapParts: THREE.BufferGeometry[] = [];
    for (const sz of [-0.96, -0.32, 0.32, 0.96]) {
      const strap = new THREE.BoxGeometry(1.12, 0.72, 0.1);
      strap.translate(0, 0.36, sz);
      strapParts.push(strap);
    }
    const strapMesh = new THREE.Mesh(this.mergeAndTrack(strapParts), brassMat);
    root.add(strapMesh);

    // Glowing cyan/emerald Mystery Box trim & front "?" plaque
    const stripGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.08, 1.98));
    const frontStrip = new THREE.Mesh(stripGeo, trimMat);
    frontStrip.position.set(0.54, 0.64, 0);
    root.add(frontStrip);

    const signMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.createStationSignTexture('MYSTERY BOX', '950 DOUBLOONS', '#3ef0a0', '#121821'),
      })
    );
    const signPostMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x2b303a, flatShading: true })
    );
    const signPost = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 1.56, 0.08)), signPostMat);
    signPost.position.set(-0.56, 0.78, 0);
    root.add(signPost);

    const plaque = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.42, 0.48)), signMat);
    plaque.position.set(-0.51, 1.58, 0);
    plaque.rotation.y = Math.PI / 2;
    root.add(plaque);

    // Hinged lid pivoting on West edge (x = -0.53, y = 0.68)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(-0.53, 0.68, 0);
    root.add(lidPivot);

    const lidGeo = this.trackGeo(new THREE.BoxGeometry(1.1, 0.18, 2.1));
    lidGeo.translate(0.55, 0.09, 0);
    const lidMesh = new THREE.Mesh(lidGeo, oakMat);
    lidPivot.add(lidMesh);

    const lidGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.05, 1.8)), trimMat);
    lidGlow.position.set(0.55, 0.19, 0);
    lidPivot.add(lidGlow);

    // Pre-built weapon preview silhouettes hovering above the chest during spin/ready
    const previewAnchor = new THREE.Group();
    previewAnchor.position.set(0, 0.65, 0);
    previewAnchor.visible = false;
    root.add(previewAnchor);

    const previewColorMap: Record<WeaponId, number> = {
      flintlock: 0xd4a442,
      smg: 0x6bf7c5,
      rifle: 0xf4d35e,
      cutlass_carbine: 0x9ef0ff,
      shotgun: 0xff8f44,
      trench_auto: 0xffaa55,
      lmg: 0xffc857,
      sniper: 0x7cf8ff,
      raygun: 0x3ef0a0,
      lavalauncher: 0xff5a1f,
      chaingun: 0xffd54f,
      harpoon_rail: 0x38f9d7,
    };

    const previewMeshes = {} as Record<WeaponId, THREE.Group>;
    const weaponIds = Object.keys(previewColorMap) as WeaponId[];
    for (const wid of weaponIds) {
      const g = new THREE.Group();
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: previewColorMap[wid] })
      );
      const len =
        wid === 'sniper' || wid === 'harpoon_rail'
          ? 1.15
          : wid === 'chaingun'
          ? 0.96
          : wid === 'lavalauncher'
          ? 0.88
          : wid === 'flintlock' || wid === 'raygun'
          ? 0.52
          : 0.78;
      const bodyH = wid === 'chaingun' || wid === 'lavalauncher' ? 0.18 : 0.13;
      const bar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, bodyH, len)), mat);
      g.add(bar);
      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 0.14, 0.1)), mat);
      grip.position.set(0, -0.1, len * 0.18);
      g.add(grip);
      g.visible = false;
      previewAnchor.add(g);
      previewMeshes[wid] = g;
    }

    return {
      root,
      lidPivot,
      previewAnchor,
      previewMeshes,
      trimMat,
      proceduralBodyMeshes: [baseMesh, strapMesh, lidMesh, lidGlow],
    };
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}
