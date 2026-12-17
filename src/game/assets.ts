import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_OBSTACLES, CONFIG, RombieArchetype, WeaponId } from './config';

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
}

export interface WeaponViewmodelRig {
  root: THREE.Group;
  muzzleFlash: THREE.Mesh;
}

export interface ArenaBuildResult {
  group: THREE.Group;
  debrisGateGroup: THREE.Group;
  pierCoverGroup: THREE.Group;
  wallBuyIndicator: THREE.Mesh;
  perkBeacon: THREE.Mesh | null;
  collidableMeshes: THREE.Object3D[];
  waterMesh: THREE.Mesh;
  lanternFlames: THREE.Mesh[];
  galleonGroup: THREE.Group;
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
    const merged = mergeGeometries(parts, false);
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

  private createPerkSignTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#24080d';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#d4a442';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = '#ff6b6b';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('IRON KRAKEN RUM', 128, 46);

    ctx.fillStyle = '#f4ead2';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('MAX HP -> 160', 128, 76);

    ctx.fillStyle = '#f4be42';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('2,000 DOUBLOONS', 128, 104);

    const tex = this.trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createRombieMesh(variant: RombieArchetype = 'deckhand'): RombieRig {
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
    };
  }

  public createWeaponViewmodel(weaponId: WeaponId): WeaponViewmodelRig {
    const root = new THREE.Group();

    const steelMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x4b5563,
        specular: 0xb6c8de,
        emissive: 0x10141a,
        shininess: 65,
      })
    );
    const brassMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0xe6b64c,
        specular: 0xffebb0,
        emissive: 0x261a04,
        shininess: 80,
      })
    );
    const woodMat = this.trackMat(
      new THREE.MeshPhongMaterial({
        color: 0x7c4a2a,
        specular: 0x4a2f1c,
        emissive: 0x140a04,
        shininess: 12,
      })
    );
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: weaponId === 'smg' ? 0x86ffd0 : 0xffd570,
        transparent: true,
        opacity: 0.92,
      })
    );

    if (weaponId === 'flintlock') {
      // Grip
      const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.055, 0.13, 0.075)), woodMat);
      grip.position.set(0, -0.06, 0.05);
      grip.rotation.x = 0.28;
      root.add(grip);

      // Lower frame + trigger guard
      const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.04, 0.24)), brassMat);
      frame.position.set(0, 0.01, -0.04);
      root.add(frame);

      // Slide / barrel
      const slide = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.055, 0.28)), steelMat);
      slide.position.set(0, 0.045, -0.055);
      root.add(slide);

      // Flintlock hammer spur
      const hammer = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.02, 0.045, 0.03)), brassMat);
      hammer.position.set(0, 0.08, 0.07);
      hammer.rotation.x = -0.35;
      root.add(hammer);

      // Front gold bead sight
      const sight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.012, 0.018, 0.016)), brassMat);
      sight.position.set(0, 0.08, -0.18);
      root.add(sight);

      // Muzzle flash cone
      const muzzleFlash = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.07, 0.16, 6)), flashMat);
      muzzleFlash.rotation.x = -Math.PI / 2;
      muzzleFlash.position.set(0, 0.045, -0.27);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      return { root, muzzleFlash };
    }

    // Corsair SMG (drum-mag brass & steel pirate SMG)
    const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.055, 0.09, 0.2)), woodMat);
    stock.position.set(0, -0.02, 0.15);
    root.add(stock);

    const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.075, 0.08, 0.28)), brassMat);
    receiver.position.set(0, 0.02, -0.02);
    root.add(receiver);

    const shroud = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8)),
      steelMat
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.03, -0.25);
    root.add(shroud);

    const drumMag = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.055, 10)),
      steelMat
    );
    drumMag.rotation.x = Math.PI / 2;
    drumMag.position.set(0, -0.085, -0.06);
    root.add(drumMag);

    const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.11, 0.06)), woodMat);
    grip.position.set(0, -0.065, 0.06);
    grip.rotation.x = 0.22;
    root.add(grip);

    const sight = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.016, 0.004, 6, 10)), brassMat);
    sight.position.set(0, 0.075, -0.14);
    root.add(sight);

    const muzzleFlash = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.08, 0.18, 6)), flashMat);
    muzzleFlash.rotation.x = -Math.PI / 2;
    muzzleFlash.position.set(0, 0.03, -0.44);
    muzzleFlash.visible = false;
    root.add(muzzleFlash);

    return { root, muzzleFlash };
  }

  public createArena(): ArenaBuildResult {
    const group = new THREE.Group();
    const collidableMeshes: THREE.Object3D[] = [];
    const lanternFlames: THREE.Mesh[] = [];

    const cobble = this.createCobbleTextures();
    const plank = this.createPlankTextures();
    let perkBeacon: THREE.Mesh | null = null;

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

    // 2. Courtyard Cobblestone Slab (37m x 37m, top at y = 0)
    const floorGeo = this.trackGeo(new THREE.BoxGeometry(37, 0.8, 37));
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

    // 3. Pier Extension Deck (x: 17.5..36, z: -7..7, top at y = 0.02 to avoid Z-fighting)
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(19, 0.6, 14));
    const pierMat = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: plank.map,
        flatShading: true,
      })
    );
    const pierDeck = new THREE.Mesh(pierGeo, pierMat);
    pierDeck.position.set(27.0, -0.28, 0);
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
      [0, 1.35, -18.5, 38, 2.7, 1.2], // North seawall
      [0, 1.35, 18.5, 38, 2.7, 1.2],  // South seawall
      [-18.5, 1.35, 0, 1.2, 2.7, 38], // West dock wall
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
      [-24, -0.4, -22, 1.8],
      [-12, -0.5, -24, 1.4],
      [6, -0.4, -25, 2.0],
      [21, -0.5, -18, 1.7],
      [24, -0.4, 16, 1.9],
      [-23, -0.5, 21, 1.6],
      [-25, -0.4, 2, 2.1],
      [8, -0.5, 24, 1.5],
      [42, -0.5, -11, 2.2],
      [41, -0.4, 12, 1.8],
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
      [19.5, -6.9], [24.5, -6.9], [29.5, -6.9], [34.5, -6.9],
      [19.5, 6.9], [24.5, 6.9], [29.5, 6.9], [34.5, 6.9],
      [36.2, -4.5], [36.2, 0], [36.2, 4.5],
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
    const debrisGateGroup = new THREE.Group();
    const pierCoverGroup = new THREE.Group();
    group.add(debrisGateGroup);
    group.add(pierCoverGroup);

    for (const obs of ARENA_OBSTACLES) {
      const w = obs.maxX - obs.minX;
      const d = obs.maxZ - obs.minZ;
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;

      if (obs.kind === 'container') {
        const contMat = this.trackMat(
          new THREE.MeshLambertMaterial({
            color: obs.color ?? CONFIG.COLORS.CONTAINER_RUST,
            flatShading: true,
          })
        );
        const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, obs.height, d)), contMat);
        body.position.set(cx, obs.height * 0.5, cz);
        group.add(body);
        collidableMeshes.push(body);

        // Batch top steel trim beam into merged stone/steel geometry
        const trimGeo = new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08);
        trimGeo.translate(cx, obs.height - 0.08, cz);
        stoneWallParts.push(trimGeo);
      } else if (obs.kind === 'crate') {
        if (obs.requiresPierUnlocked) {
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
        collidableMeshes.push(cross1);
      } else if (obs.kind === 'perk') {
        // Low-poly crimson & brass Iron Kraken Rum Perk Machine facing west toward courtyard center
        const perkGroup = new THREE.Group();
        perkGroup.position.set(cx, 0, cz);
        perkGroup.rotation.y = -Math.PI / 2;

        const crimsonMat = this.trackMat(
          new THREE.MeshLambertMaterial({
            color: 0xa11d2d,
            emissive: 0x1a0307,
            flatShading: true,
          })
        );
        const brassPerkMat = this.trackMat(
          new THREE.MeshLambertMaterial({
            color: 0xe2b249,
            emissive: 0x1f1504,
            flatShading: true,
          })
        );
        const signMat = this.trackMat(
          new THREE.MeshBasicMaterial({ map: this.createPerkSignTexture() })
        );

        const body = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(w * 0.92, 1.88, d * 0.88)),
          crimsonMat
        );
        body.position.set(0, 0.94, 0);
        perkGroup.add(body);
        collidableMeshes.push(body);

        const trimBase = new THREE.BoxGeometry(w * 1.0, 0.22, d * 0.96);
        trimBase.translate(0, 0.11, 0);
        const trimCrown = new THREE.BoxGeometry(w * 1.02, 0.24, d * 0.98);
        trimCrown.translate(0, 1.98, 0);
        const kegFlask = new THREE.CylinderGeometry(0.18, 0.2, 0.36, 8);
        kegFlask.translate(0, 2.24, 0);
        const brassMesh = new THREE.Mesh(
          this.mergeAndTrack([trimBase, trimCrown, kegFlask]),
          brassPerkMat
        );
        perkGroup.add(brassMesh);

        const plaque = new THREE.Mesh(
          this.trackGeo(new THREE.PlaneGeometry(0.88, 0.44)),
          signMat
        );
        plaque.position.set(0, 1.42, d * 0.445);
        perkGroup.add(plaque);

        const beaconMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: 0xff4d5a })
        );
        perkBeacon = new THREE.Mesh(
          this.trackGeo(new THREE.OctahedronGeometry(0.22, 0)),
          beaconMat
        );
        perkBeacon.position.set(cx, 2.66, cz);
        group.add(perkBeacon);
        group.add(perkGroup);
      }
    }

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
    }

    // 6. Wall-Buy Station Plaque on crates_wallbuy
    const wallBuyMat = this.trackMat(
      new THREE.MeshBasicMaterial({ map: this.createWallBuySignTexture() })
    );
    const wallBuyIndicator = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.75, 0.88)),
      wallBuyMat
    );
    wallBuyIndicator.position.set(CONFIG.WALL_BUY_POS.x + 1.05, 1.35, CONFIG.WALL_BUY_POS.z);
    wallBuyIndicator.rotation.y = Math.PI / 2;
    group.add(wallBuyIndicator);

    // 7. Lantern Posts around Courtyard & Pier (batched poles/caps, emissive flames without extra PointLights)
    const postMat = this.trackMat(
      new THREE.MeshLambertMaterial({ color: 0x1c2126, flatShading: true })
    );
    const flameMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: CONFIG.COLORS.LANTERN_AMBER })
    );
    const flameGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    const lanternPostParts: THREE.BufferGeometry[] = [];
    const lanternCoords: [number, number][] = [
      [-15.5, -15.5],
      [15.5, -15.5],
      [-7.2, 3.6],
      [16.8, -3.5],
      [16.8, 3.5],
      [34.5, -5.8],
      [34.5, 5.8],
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
      wallBuyIndicator,
      perkBeacon,
      collidableMeshes,
      waterMesh,
      lanternFlames,
      galleonGroup,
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
