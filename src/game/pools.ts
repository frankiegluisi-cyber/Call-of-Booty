import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_OBSTACLES, CONFIG, RombieArchetype, WeaponId } from './config';
import { AssetFactory, RombieRig } from './assets';
import {
  BarricadeBallisticTarget,
  createHitResult,
  createWorldHitResult,
  HitboxTarget,
  HitZone,
  raycastArenaObstacles,
  raycastArmoryDoors,
  raycastArmoryWindows,
  raycastBarricades,
  raycastRombiesPiercing,
  WorldSurfaceKind,
} from './hitboxes';
import type { ArmoryDoorState, ArmoryWindowState } from './armory';
import type { PowerUpKind } from './state';

export type RombieAttackState = 'chase' | 'windup' | 'lunge' | 'recover';

export interface RombieEntity {
  index: number;
  active: boolean;
  archetype: RombieArchetype;
  rig: RombieRig;
  hp: number;
  maxHp: number;
  speed: number;
  attackDamage: number;
  x: number;
  z: number;
  targetVx: number;
  targetVz: number;
  vx: number;
  vz: number;
  yaw: number;
  gaitPhase: number;
  hitFlashTimer: number;
  attackCooldown: number;
  windupTimer: number;
  isWindingUp: boolean;
  attackState: RombieAttackState;
  attackStateTimer: number;
  attackHitApplied: boolean;
  targetBarricadeIndex: number;
  targetDoorIndex: number;
  targetWindowIndex: number;
  targetRiotIndex: number;
  windowRipTimer: number;
  isVaultingWindow: boolean;
  vaultTimer: number;
  vaultDuration: number;
  vaultStartX: number;
  vaultStartZ: number;
  vaultEndX: number;
  vaultEndZ: number;
  dyingTimer: number;
  isDying: boolean;
  flankSign: number;
  staggerTimer: number;
  staggerPitch: number;
  staggerRoll: number;
  stunTimer: number;
  headPopped: boolean;
  stuckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
  unstuckCheckAccum: number;
}

interface TracerSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  length: number;
  width: number;
}

interface SparkSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

const MAX_SMOKE_WISPS = 28;

interface SmokeSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
}

interface GrenadeSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  mesh: THREE.Mesh;
}

interface ClaymoreSlot {
  active: boolean;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  armTimer: number;
  mesh: THREE.Mesh;
}

interface LavaProjectileSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  sparkTimer: number;
  mesh: THREE.Mesh;
}

interface LavaPoolSlot {
  active: boolean;
  x: number;
  z: number;
  life: number;
  damageTimer: number;
  emberTimer: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

const MAX_BALLISTIC_PROJECTILES = 16;
const MAX_POWERUP_DROPS = 6;

interface PowerUpDropSlot {
  active: boolean;
  kind: PowerUpKind;
  x: number;
  z: number;
  life: number;
  maxLife: number;
  phase: number;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

interface BallisticProjectileSlot {
  active: boolean;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drop: number;
  distanceTraveled: number;
  maxRange: number;
  remainingPenetration: number;
  penetrationPassIndex: number;
  colorHex: number;
  splashRadius: number;
  splashDamage: number;
  knockback: number;
  hitIds: Int32Array;
  hitIdCount: number;
}

export interface BallisticHitCallbacks {
  onRombieHit: (
    weaponId: WeaponId,
    targetIndex: number,
    zone: HitZone,
    hitX: number,
    hitY: number,
    hitZ: number,
    distanceM: number,
    penetrationPassIndex: number,
    dirX: number,
    dirZ: number,
    knockback: number
  ) => void;
  onWorldHit: (
    weaponId: WeaponId,
    hitX: number,
    hitY: number,
    hitZ: number,
    surface: WorldSurfaceKind
  ) => void;
  onSplash: (
    weaponId: WeaponId,
    x: number,
    y: number,
    z: number,
    radius: number,
    damage: number,
    colorHex: number,
    excludeTargetIndex: number
  ) => void;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _shadowXAxis = new THREE.Vector3(1, 0, 0);
const _shadowQuat = new THREE.Quaternion().setFromAxisAngle(_shadowXAxis, -Math.PI / 2);
const _dir = new THREE.Vector3();
const _color = new THREE.Color();
const _bOrigin = new THREE.Vector3();
const _bDir = new THREE.Vector3();
const _bWorldHit = createWorldHitResult();
const _bHitResults = [
  createHitResult(),
  createHitResult(),
  createHitResult(),
  createHitResult(),
];

function colorizeGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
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

function pointBlockedByArena(
  x: number,
  y: number,
  z: number,
  radius: number,
  doors: readonly ArmoryDoorState[],
  pierUnlocked: boolean,
  windows: readonly ArmoryWindowState[] = []
): boolean {
  const bounds = x > CONFIG.COURTYARD_BOUNDS.maxX && pierUnlocked ? CONFIG.PIER_BOUNDS : CONFIG.COURTYARD_BOUNDS;
  if (x - radius < bounds.minX || x + radius > bounds.maxX || z - radius < bounds.minZ || z + radius > bounds.maxZ) {
    return true;
  }
  const ab = CONFIG.ARMORY_BOUNDS;
  if (
    y >= ab.height &&
    y <= ab.height + 0.35 &&
    x >= ab.minX - 0.3 &&
    x <= ab.maxX + 0.3 &&
    z >= ab.minZ - 0.3 &&
    z <= ab.maxZ + 0.3
  ) {
    return true;
  }
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.broken || d.isOpen) continue;
    if (
      x + radius >= d.minX &&
      x - radius <= d.maxX &&
      z + radius >= d.minZ &&
      z - radius <= d.maxZ &&
      (y < 1.05 || y > 1.65)
    ) {
      return true;
    }
  }
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (
      x + radius >= w.minX &&
      x - radius <= w.maxX &&
      z + radius >= w.minZ &&
      z - radius <= w.maxZ &&
      (y < 0.95 || y > 2.15)
    ) {
      return true;
    }
  }
  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const obs = ARENA_OBSTACLES[i];
    if (obs.blocksUntilPierUnlocked && pierUnlocked) continue;
    if (obs.requiresPierUnlocked && !pierUnlocked) continue;
    if (y > obs.height) continue;
    if (x + radius < obs.minX || x - radius > obs.maxX || z + radius < obs.minZ || z - radius > obs.maxZ) {
      continue;
    }
    const win = obs.windowCutout;
    if (win && y > win.sillY && y < win.lintelY) {
      if (win.axis === 'x' && x > win.minSpan && x < win.maxSpan) continue;
      if (win.axis === 'z' && z > win.minSpan && z < win.maxSpan) continue;
    }
    return true;
  }
  return false;
}

export class ObjectPools {
  public readonly rombies: RombieEntity[] = [];
  public readonly hitboxTargets: HitboxTarget[] = [];
  public readonly shadowInstanced: THREE.InstancedMesh;
  public readonly tracerInstanced: THREE.InstancedMesh;
  public readonly sparkInstanced: THREE.InstancedMesh;
  public readonly smokeInstanced: THREE.InstancedMesh;
  public readonly ballisticInstanced: THREE.InstancedMesh;

  private readonly tracers: TracerSlot[] = [];
  private readonly sparks: SparkSlot[] = [];
  private readonly smokeWisps: SmokeSlot[] = [];
  private readonly grenades: GrenadeSlot[] = [];
  private readonly claymores: ClaymoreSlot[] = [];
  private readonly lavaProjectiles: LavaProjectileSlot[] = [];
  private readonly lavaPools: LavaPoolSlot[] = [];
  private readonly ballisticProjectiles: BallisticProjectileSlot[] = [];
  private readonly powerUps: PowerUpDropSlot[] = [];
  private tracerCursor = 0;
  private sparkCursor = 0;
  private smokeCursor = 0;
  private ballisticCursor = 0;
  private shadowsWereActive = false;

  private readonly tracerGeo: THREE.CylinderGeometry;
  private readonly tracerMat: THREE.MeshBasicMaterial;
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly smokeGeo: THREE.IcosahedronGeometry;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private readonly ballisticGeo: THREE.BoxGeometry;
  private readonly ballisticMat: THREE.MeshBasicMaterial;
  private readonly grenadeGeo: THREE.BufferGeometry;
  private readonly grenadeMat: THREE.MeshLambertMaterial;
  private readonly claymoreGeo: THREE.BufferGeometry;
  private readonly claymoreMat: THREE.MeshLambertMaterial;
  private readonly lavaProjGeo: THREE.IcosahedronGeometry;
  private readonly lavaProjMat: THREE.MeshBasicMaterial;
  private readonly lavaPoolGeo: THREE.CircleGeometry;
  private readonly powerUpCoreGeo: THREE.OctahedronGeometry;
  private readonly powerUpRingGeo: THREE.RingGeometry;
  private readonly powerUpMats: Record<PowerUpKind, THREE.MeshBasicMaterial>;

  constructor(scene: THREE.Scene, assets: AssetFactory) {
    // 1. Pre-allocate 45 Rombies (15 each archetype cycled across slots so any archetype can spawn without runtime allocation)
    const archetypes: RombieArchetype[] = ['deckhand', 'cutthroat', 'quartermaster'];
    for (let i = 0; i < CONFIG.MAX_ACTIVE_ROMBIES; i++) {
      const archetype = archetypes[i % archetypes.length];
      const rig = assets.createRombieMesh(archetype);
      rig.root.visible = false;
      rig.torsoHitbox.userData.rombieIndex = i;
      rig.headHitbox.userData.rombieIndex = i;
      scene.add(rig.root);

      const scale = archetype === 'quartermaster' ? 1.22 : archetype === 'cutthroat' ? 0.94 : 1.0;
      this.hitboxTargets.push({
        id: i,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        scale,
      });

      this.rombies.push({
        index: i,
        active: false,
        archetype,
        rig,
        hp: 100,
        maxHp: 100,
        speed: 3.0,
        attackDamage: 14,
        x: 0,
        z: 0,
        targetVx: 0,
        targetVz: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        gaitPhase: (i * 0.73) % (Math.PI * 2),
        hitFlashTimer: 0,
        attackCooldown: 0,
        windupTimer: 0,
        isWindingUp: false,
        attackState: 'chase',
        attackStateTimer: 0,
        attackHitApplied: false,
        targetBarricadeIndex: -1,
        targetDoorIndex: -1,
        targetWindowIndex: -1,
        targetRiotIndex: -1,
        windowRipTimer: 0,
        isVaultingWindow: false,
        vaultTimer: 0,
        vaultDuration: CONFIG.WINDOW_VAULT_DURATION_S,
        vaultStartX: 0,
        vaultStartZ: 0,
        vaultEndX: 0,
        vaultEndZ: 0,
        dyingTimer: 0,
        isDying: false,
        flankSign: i % 2 === 0 ? 1 : -1,
        staggerTimer: 0,
        staggerPitch: 0,
        staggerRoll: 0,
        stunTimer: 0,
        headPopped: false,
        stuckTimer: 0,
        lastCheckX: 0,
        lastCheckZ: 0,
        unstuckCheckAccum: 0,
      });
    }

    // 2. Pre-allocate 60 Tapered Bullet Tracers via InstancedMesh
    this.tracerGeo = new THREE.CylinderGeometry(0.022, 0.007, 1.0, 4);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tracerInstanced = new THREE.InstancedMesh(this.tracerGeo, this.tracerMat, CONFIG.MAX_TRACERS);
    this.tracerInstanced.frustumCulled = false;
    this.tracerInstanced.count = CONFIG.MAX_TRACERS;
    scene.add(this.tracerInstanced);

    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
    for (let i = 0; i < CONFIG.MAX_TRACERS; i++) {
      this.tracers.push({
        active: false,
        life: 0,
        maxLife: 0.08,
        x: 0,
        y: -100,
        z: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        length: 1,
        width: 1,
      });
      this.tracerInstanced.setMatrixAt(i, _mat4);
      this.tracerInstanced.setColorAt(i, _color.setHex(0xffd175));
    }
    this.tracerInstanced.instanceMatrix.needsUpdate = true;
    if (this.tracerInstanced.instanceColor) this.tracerInstanced.instanceColor.needsUpdate = true;

    // 3. Pre-allocate 40 Hit Sparks via InstancedMesh
    this.sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkInstanced = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, CONFIG.MAX_SPARKS);
    this.sparkInstanced.frustumCulled = false;
    this.sparkInstanced.count = CONFIG.MAX_SPARKS;
    scene.add(this.sparkInstanced);

    for (let i = 0; i < CONFIG.MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        life: 0,
        maxLife: 0.3,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
      });
      this.sparkInstanced.setMatrixAt(i, _mat4);
      this.sparkInstanced.setColorAt(i, _color.setHex(0xffc94d));
    }
    this.sparkInstanced.instanceMatrix.needsUpdate = true;
    if (this.sparkInstanced.instanceColor) this.sparkInstanced.instanceColor.needsUpdate = true;

    // 3.5. Pre-allocate 28 Pooled Barrel Smoke Wisps via InstancedMesh (1 draw call)
    this.smokeGeo = new THREE.IcosahedronGeometry(0.024, 0);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    this.smokeInstanced = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, MAX_SMOKE_WISPS);
    this.smokeInstanced.frustumCulled = false;
    this.smokeInstanced.count = MAX_SMOKE_WISPS;
    scene.add(this.smokeInstanced);

    for (let i = 0; i < MAX_SMOKE_WISPS; i++) {
      this.smokeWisps.push({
        active: false,
        life: 0,
        maxLife: 0.45,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.5,
        endScale: 1.8,
      });
      this.smokeInstanced.setMatrixAt(i, _mat4);
      this.smokeInstanced.setColorAt(i, _color.setHex(0xd8e2ec));
    }
    this.smokeInstanced.instanceMatrix.needsUpdate = true;
    if (this.smokeInstanced.instanceColor) this.smokeInstanced.instanceColor.needsUpdate = true;

    // 4. Single InstancedMesh for all 45 Rombie contact shadows (saves 44 draw calls)
    this.shadowInstanced = new THREE.InstancedMesh(
      assets.shadowDiscGeo,
      assets.shadowDiscMat,
      CONFIG.MAX_ACTIVE_ROMBIES
    );
    this.shadowInstanced.frustumCulled = false;
    this.shadowInstanced.count = CONFIG.MAX_ACTIVE_ROMBIES;
    scene.add(this.shadowInstanced);

    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _shadowQuat, _scale);
    for (let i = 0; i < CONFIG.MAX_ACTIVE_ROMBIES; i++) {
      this.shadowInstanced.setMatrixAt(i, _mat4);
    }
    this.shadowInstanced.instanceMatrix.needsUpdate = true;

    // 5. Pre-allocate 4 Frag Grenades
    const orbRaw = new THREE.OctahedronGeometry(0.11, 1);
    const fuseRaw = new THREE.BoxGeometry(0.05, 0.06, 0.05);
    fuseRaw.translate(0, 0.12, 0);
    const orbCol = colorizeGeo(orbRaw, 0x4b6e35);
    const fuseCol = colorizeGeo(fuseRaw, 0xd4a442);
    orbRaw.dispose();
    fuseRaw.dispose();
    this.grenadeGeo = mergeGeometries([orbCol, fuseCol], false);
    orbCol.dispose();
    fuseCol.dispose();
    this.grenadeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
    });
    for (let i = 0; i < CONFIG.MAX_GRENADES; i++) {
      const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
      mesh.visible = false;
      scene.add(mesh);
      this.grenades.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        fuse: 0,
        mesh,
      });
    }

    // 6. Pre-allocate 4 Claymores
    const clayBodyRaw = new THREE.BoxGeometry(0.32, 0.22, 0.1);
    const clayStripRaw = new THREE.BoxGeometry(0.28, 0.045, 0.03);
    clayStripRaw.translate(0, 0.05, 0.055);
    const clayBodyCol = colorizeGeo(clayBodyRaw, 0x3b5e3a);
    const clayStripCol = colorizeGeo(clayStripRaw, 0xef4444);
    clayBodyRaw.dispose();
    clayStripRaw.dispose();
    this.claymoreGeo = mergeGeometries([clayBodyCol, clayStripCol], false);
    clayBodyCol.dispose();
    clayStripCol.dispose();
    this.claymoreMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
    });
    for (let i = 0; i < CONFIG.MAX_CLAYMORES; i++) {
      const mesh = new THREE.Mesh(this.claymoreGeo, this.claymoreMat);
      mesh.visible = false;
      scene.add(mesh);
      this.claymores.push({
        active: false,
        x: 0,
        z: 0,
        dirX: 0,
        dirZ: 1,
        armTimer: 0,
        mesh,
      });
    }

    // 7. Pre-allocate 4 Lava Mortar Projectiles
    this.lavaProjGeo = new THREE.IcosahedronGeometry(0.16, 0);
    this.lavaProjMat = new THREE.MeshBasicMaterial({ color: CONFIG.COLORS.LAVA_ORANGE });
    for (let i = 0; i < CONFIG.MAX_LAVA_PROJECTILES; i++) {
      const mesh = new THREE.Mesh(this.lavaProjGeo, this.lavaProjMat);
      mesh.visible = false;
      scene.add(mesh);
      this.lavaProjectiles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        sparkTimer: 0,
        mesh,
      });
    }

    // 8. Pre-allocate 6 Damaging Lava Pools
    this.lavaPoolGeo = new THREE.CircleGeometry(CONFIG.LAVA_POOL_RADIUS, 12);
    for (let i = 0; i < CONFIG.MAX_LAVA_POOLS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: CONFIG.COLORS.LAVA_ORANGE,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.lavaPoolGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      this.lavaPools.push({
        active: false,
        x: 0,
        z: 0,
        life: 0,
        damageTimer: 0,
        emberTimer: 0,
        mesh,
        mat,
      });
    }

    // 9. Pre-allocate 16 Fast Ballistic Projectiles (Sniper rounds, Ray Gun plasma bolts) via single InstancedMesh
    this.ballisticGeo = new THREE.BoxGeometry(0.06, 0.06, 1.0);
    this.ballisticMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ballisticInstanced = new THREE.InstancedMesh(
      this.ballisticGeo,
      this.ballisticMat,
      MAX_BALLISTIC_PROJECTILES
    );
    this.ballisticInstanced.frustumCulled = false;
    this.ballisticInstanced.count = MAX_BALLISTIC_PROJECTILES;
    scene.add(this.ballisticInstanced);

    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
    for (let i = 0; i < MAX_BALLISTIC_PROJECTILES; i++) {
      this.ballisticProjectiles.push({
        active: false,
        weaponId: 'sniper',
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        drop: 0,
        distanceTraveled: 0,
        maxRange: 120,
        remainingPenetration: 1,
        penetrationPassIndex: 0,
        colorHex: 0x7cf8ff,
        splashRadius: 0,
        splashDamage: 0,
        knockback: 0,
        hitIds: new Int32Array(6),
        hitIdCount: 0,
      });
      this.ballisticInstanced.setMatrixAt(i, _mat4);
      this.ballisticInstanced.setColorAt(i, _color.setHex(0x7cf8ff));
    }
    this.ballisticInstanced.instanceMatrix.needsUpdate = true;
    if (this.ballisticInstanced.instanceColor) this.ballisticInstanced.instanceColor.needsUpdate = true;

    // 10. Pre-allocate 6 Pooled Power-Up Drops (Max Ammo, Double Doubloons, Insta-Kill, Carpenter)
    this.powerUpCoreGeo = new THREE.OctahedronGeometry(0.3, 0);
    this.powerUpRingGeo = new THREE.RingGeometry(0.38, 0.48, 20);
    this.powerUpMats = {
      max_ammo: new THREE.MeshBasicMaterial({ color: 0xf4be42 }),
      double_points: new THREE.MeshBasicMaterial({ color: 0x3ef0a0 }),
      insta_kill: new THREE.MeshBasicMaterial({ color: 0xff4d4d }),
      carpenter: new THREE.MeshBasicMaterial({ color: 0x7cf8ff }),
    };
    for (let i = 0; i < MAX_POWERUP_DROPS; i++) {
      const group = new THREE.Group();
      const coreMesh = new THREE.Mesh(this.powerUpCoreGeo, this.powerUpMats.max_ammo);
      const ringMesh = new THREE.Mesh(this.powerUpRingGeo, this.powerUpMats.max_ammo);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = -0.64;
      group.add(coreMesh, ringMesh);
      group.visible = false;
      scene.add(group);
      this.powerUps.push({
        active: false,
        kind: 'max_ammo',
        x: 0,
        z: 0,
        life: 0,
        maxLife: 22.0,
        phase: i * 1.1,
        group,
        coreMesh,
        ringMesh,
      });
    }
  }

  public spawnRombie(
    archetype: RombieArchetype,
    x: number,
    z: number,
    walkSpeed: number,
    hpMult: number,
    sprinterSpeed = 3.25
  ): RombieEntity | null {
    // Prefer matching pre-built archetype slot first, fallback to any free slot
    let chosen: RombieEntity | null = null;
    for (let i = 0; i < this.rombies.length; i++) {
      const r = this.rombies[i];
      if (!r.active && r.archetype === archetype) {
        chosen = r;
        break;
      }
    }
    if (!chosen) {
      for (let i = 0; i < this.rombies.length; i++) {
        if (!this.rombies[i].active) {
          chosen = this.rombies[i];
          break;
        }
      }
    }
    if (!chosen) return null;

    const baseHp = archetype === 'quartermaster' ? 190 : archetype === 'cutthroat' ? 68 : 95;
    const speed =
      archetype === 'cutthroat'
        ? sprinterSpeed
        : archetype === 'quartermaster'
        ? Math.max(1.25, walkSpeed * 0.84)
        : walkSpeed;
    const dmg = archetype === 'quartermaster' ? 26 : archetype === 'cutthroat' ? 14 : 18;

    chosen.active = true;
    chosen.isDying = false;
    chosen.dyingTimer = 0;
    chosen.isWindingUp = false;
    chosen.windupTimer = 0;
    chosen.attackState = 'chase';
    chosen.attackStateTimer = 0;
    chosen.attackHitApplied = false;
    chosen.targetBarricadeIndex = -1;
    chosen.targetDoorIndex = -1;
    chosen.targetWindowIndex = -1;
    chosen.targetRiotIndex = -1;
    chosen.windowRipTimer = 0;
    chosen.isVaultingWindow = false;
    chosen.vaultTimer = 0;
    chosen.vaultDuration = CONFIG.WINDOW_VAULT_DURATION_S;
    chosen.vaultStartX = 0;
    chosen.vaultStartZ = 0;
    chosen.vaultEndX = 0;
    chosen.vaultEndZ = 0;
    chosen.attackCooldown = 0;
    chosen.hitFlashTimer = 0;
    chosen.staggerTimer = 0;
    chosen.staggerPitch = 0;
    chosen.staggerRoll = 0;
    chosen.stunTimer = 0;
    chosen.headPopped = false;
    chosen.maxHp = Math.round(baseHp * hpMult);
    chosen.hp = chosen.maxHp;
    chosen.speed = speed;
    chosen.attackDamage = dmg;
    chosen.x = x;
    chosen.z = z;
    chosen.vx = 0;
    chosen.vz = 0;
    chosen.targetVx = 0;
    chosen.targetVz = 0;
    chosen.stuckTimer = 0;
    chosen.lastCheckX = x;
    chosen.lastCheckZ = z;
    chosen.unstuckCheckAccum = 0;

    chosen.rig.flashMaterial.color.setHex(chosen.rig.baseCoatColor);
    chosen.rig.flashMaterial.emissive.setHex(0x000000);
    chosen.rig.root.position.set(x, 0, z);
    chosen.rig.bodyPivot.rotation.set(0, 0, 0);
    chosen.rig.headGroup.visible = true;
    if (chosen.rig.glbHeadBone) chosen.rig.glbHeadBone.scale.set(1, 1, 1);
    chosen.rig.root.visible = true;

    const hb = this.hitboxTargets[chosen.index];
    hb.active = true;
    hb.x = x;
    hb.y = 0;
    hb.z = z;

    this.updateShadowInstance(chosen.index);
    this.shadowInstanced.instanceMatrix.needsUpdate = true;
    this.shadowsWereActive = true;
    return chosen;
  }

  public markRombieDying(entity: RombieEntity, popHead = false): void {
    entity.isDying = true;
    entity.dyingTimer = 0;
    entity.attackState = 'chase';
    entity.targetBarricadeIndex = -1;
    entity.targetDoorIndex = -1;
    entity.targetWindowIndex = -1;
    entity.targetRiotIndex = -1;
    entity.windowRipTimer = 0;
    entity.isVaultingWindow = false;
    entity.vaultTimer = 0;
    if (popHead) {
      entity.headPopped = true;
      entity.rig.headGroup.visible = false;
      if (entity.rig.glbHeadBone) entity.rig.glbHeadBone.scale.setScalar(0.001);
    }
    this.hitboxTargets[entity.index].active = false;
  }

  public releaseRombie(entity: RombieEntity): void {
    entity.active = false;
    entity.isDying = false;
    entity.isWindingUp = false;
    entity.attackState = 'chase';
    entity.targetBarricadeIndex = -1;
    entity.targetDoorIndex = -1;
    entity.targetWindowIndex = -1;
    entity.targetRiotIndex = -1;
    entity.windowRipTimer = 0;
    entity.isVaultingWindow = false;
    entity.vaultTimer = 0;
    entity.rig.root.position.y = 0;
    entity.rig.root.visible = false;
    this.hitboxTargets[entity.index].active = false;
    this.hitboxTargets[entity.index].y = 0;
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _shadowQuat, _scale);
    this.shadowInstanced.setMatrixAt(entity.index, _mat4);
    this.shadowInstanced.instanceMatrix.needsUpdate = true;
  }

  public updateShadowInstance(index: number): void {
    const r = this.rombies[index];
    if (!r || !r.active) {
      _scale.set(0, 0, 0);
      _mat4.compose(_pos.set(0, -100, 0), _shadowQuat, _scale);
      this.shadowInstanced.setMatrixAt(index, _mat4);
      return;
    }
    const baseScale = r.archetype === 'quartermaster' ? 1.24 : r.archetype === 'cutthroat' ? 0.9 : 1.0;
    const shrink = r.isDying ? Math.max(0, 1 - r.dyingTimer / 0.35) : 1.0;
    const s = baseScale * shrink;
    const sy = r.x > CONFIG.COURTYARD_BOUNDS.maxX ? 0.032 : 0.015;
    _pos.set(r.x, sy, r.z);
    _scale.set(s, s, s);
    _mat4.compose(_pos, _shadowQuat, _scale);
    this.shadowInstanced.setMatrixAt(index, _mat4);
  }

  public syncAllShadows(): void {
    let dirty = false;
    for (let i = 0; i < this.rombies.length; i++) {
      if (this.rombies[i].active) {
        this.updateShadowInstance(i);
        dirty = true;
      }
    }
    if (dirty) {
      this.shadowInstanced.instanceMatrix.needsUpdate = true;
      this.shadowsWereActive = true;
    } else if (this.shadowsWereActive) {
      this.shadowsWereActive = false;
      this.shadowInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public getActiveLivingCount(): number {
    let count = 0;
    for (let i = 0; i < this.rombies.length; i++) {
      if (this.rombies[i].active && !this.rombies[i].isDying) count++;
    }
    return count;
  }

  public spawnTracer(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    colorHex: number,
    widthScale = 1.0
  ): void {
    const idx = this.tracerCursor;
    const slot = this.tracers[idx];
    this.tracerCursor = (idx + 1) % CONFIG.MAX_TRACERS;

    _dir.set(ex - sx, ey - sy, ez - sz);
    const len = Math.max(0.5, _dir.length());
    _dir.divideScalar(len);

    _quat.setFromUnitVectors(_pos.set(0, 0, 1), _dir);
    slot.active = true;
    slot.maxLife = widthScale > 1.15 ? 0.1 : 0.072;
    slot.life = slot.maxLife;
    slot.x = (sx + ex) * 0.5;
    slot.y = (sy + ey) * 0.5;
    slot.z = (sz + ez) * 0.5;
    slot.qx = _quat.x;
    slot.qy = _quat.y;
    slot.qz = _quat.z;
    slot.qw = _quat.w;
    slot.length = Math.min(len, 18);
    slot.width = widthScale;

    this.tracerInstanced.setColorAt(idx, _color.setHex(colorHex));
    if (this.tracerInstanced.instanceColor) {
      this.tracerInstanced.instanceColor.needsUpdate = true;
    }
  }

  public spawnSparks(x: number, y: number, z: number, count: number, colorHex: number): void {
    let colorDirty = false;
    for (let c = 0; c < count; c++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % CONFIG.MAX_SPARKS;
      const slot = this.sparks[idx];

      slot.active = true;
      slot.maxLife = 0.22 + Math.random() * 0.18;
      slot.life = slot.maxLife;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = (Math.random() - 0.5) * 6.5;
      slot.vy = 1.5 + Math.random() * 4.5;
      slot.vz = (Math.random() - 0.5) * 6.5;
      slot.scale = 0.7 + Math.random() * 0.8;

      this.sparkInstanced.setColorAt(idx, _color.setHex(colorHex));
      colorDirty = true;
    }
    if (colorDirty && this.sparkInstanced.instanceColor) {
      this.sparkInstanced.instanceColor.needsUpdate = true;
    }
  }

  public spawnSmoke(
    x: number,
    y: number,
    z: number,
    count = 1,
    dirX = 0,
    dirY = 0,
    dirZ = 0,
    colorHex = 0xd8e2ec
  ): void {
    let colorDirty = false;
    for (let c = 0; c < count; c++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (idx + 1) % MAX_SMOKE_WISPS;
      const slot = this.smokeWisps[idx];

      slot.active = true;
      slot.maxLife = 0.28 + Math.random() * 0.18;
      slot.life = slot.maxLife;
      slot.x = x + (Math.random() - 0.5) * 0.025;
      slot.y = y + (Math.random() - 0.5) * 0.025;
      slot.z = z + (Math.random() - 0.5) * 0.025;
      slot.vx = dirX * (1.2 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.28;
      slot.vy = dirY * 0.4 + 0.28 + Math.random() * 0.25;
      slot.vz = dirZ * (1.2 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.28;
      slot.startScale = 0.35 + Math.random() * 0.2;
      slot.endScale = 0.95 + Math.random() * 0.45;

      this.smokeInstanced.setColorAt(idx, _color.setHex(colorHex));
      colorDirty = true;
    }
    if (colorDirty && this.smokeInstanced.instanceColor) {
      this.smokeInstanced.instanceColor.needsUpdate = true;
    }
  }

  public spawnGrenade(x: number, y: number, z: number, vx: number, vy: number, vz: number): boolean {
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i];
      if (!g.active) {
        g.active = true;
        g.x = x;
        g.y = y;
        g.z = z;
        g.vx = vx;
        g.vy = vy;
        g.vz = vz;
        g.fuse = CONFIG.GRENADE_FUSE_TIME;
        g.mesh.position.set(x, y, z);
        g.mesh.visible = true;
        return true;
      }
    }
    return false;
  }

  public updateGrenades(
    dt: number,
    doors: readonly ArmoryDoorState[],
    pierUnlocked: boolean,
    onDetonate: (x: number, y: number, z: number) => void,
    windows: readonly ArmoryWindowState[] = []
  ): void {
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i];
      if (!g.active) continue;

      g.fuse -= dt;
      if (g.fuse <= 0) {
        g.active = false;
        g.mesh.visible = false;
        onDetonate(g.x, g.y, g.z);
        continue;
      }

      g.vy -= 18.5 * dt;
      const nextX = g.x + g.vx * dt;
      if (pointBlockedByArena(nextX, g.y, g.z, 0.14, doors, pierUnlocked, windows)) {
        g.vx *= -0.45;
      } else {
        g.x = nextX;
      }

      const nextZ = g.z + g.vz * dt;
      if (pointBlockedByArena(g.x, g.y, nextZ, 0.14, doors, pierUnlocked, windows)) {
        g.vz *= -0.45;
      } else {
        g.z = nextZ;
      }

      g.y += g.vy * dt;
      if (g.y <= 0.12) {
        g.y = 0.12;
        if (Math.abs(g.vy) > 1.2) {
          g.vy = -g.vy * 0.42;
        } else {
          g.vy = 0;
        }
        g.vx *= 0.72;
        g.vz *= 0.72;
      }

      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += (g.vx + g.vz) * dt * 2.5;
      g.mesh.rotation.z += dt * 4.0;
    }
  }

  public spawnClaymore(x: number, z: number, dirX: number, dirZ: number): boolean {
    let slot: ClaymoreSlot | null = null;
    for (let i = 0; i < this.claymores.length; i++) {
      if (!this.claymores[i].active) {
        slot = this.claymores[i];
        break;
      }
    }
    if (!slot) slot = this.claymores[0];

    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.dirX = nx;
    slot.dirZ = nz;
    slot.armTimer = CONFIG.CLAYMORE_ARM_DELAY;
    slot.mesh.position.set(x, 0.11, z);
    slot.mesh.rotation.y = Math.atan2(nx, nz);
    slot.mesh.visible = true;
    return true;
  }

  public updateClaymores(
    dt: number,
    onTrigger: (x: number, z: number, dirX: number, dirZ: number) => void
  ): void {
    const trigSq = CONFIG.CLAYMORE_TRIGGER_RADIUS * CONFIG.CLAYMORE_TRIGGER_RADIUS;
    for (let i = 0; i < this.claymores.length; i++) {
      const c = this.claymores[i];
      if (!c.active) continue;
      if (c.armTimer > 0) {
        c.armTimer = Math.max(0, c.armTimer - dt);
        continue;
      }

      for (let r = 0; r < this.rombies.length; r++) {
        const rm = this.rombies[r];
        if (!rm.active || rm.isDying) continue;
        const dx = rm.x - c.x;
        const dz = rm.z - c.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > trigSq) continue;
        const dist = Math.sqrt(dSq) || 1;
        const dot = (dx * c.dirX + dz * c.dirZ) / dist;
        if (dot >= CONFIG.CLAYMORE_TRIGGER_COS) {
          c.active = false;
          c.mesh.visible = false;
          onTrigger(c.x, c.z, c.dirX, c.dirZ);
          break;
        }
      }
    }
  }

  public spawnLavaProjectile(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number
  ): boolean {
    let slot: LavaProjectileSlot | null = null;
    for (let i = 0; i < this.lavaProjectiles.length; i++) {
      if (!this.lavaProjectiles[i].active) {
        slot = this.lavaProjectiles[i];
        break;
      }
    }
    if (!slot) slot = this.lavaProjectiles[0];

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = 3.5;
    slot.sparkTimer = 0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
    return true;
  }

  public updateLavaProjectiles(
    dt: number,
    doors: readonly ArmoryDoorState[],
    pierUnlocked: boolean,
    onImpact: (x: number, y: number, z: number) => void,
    windows: readonly ArmoryWindowState[] = []
  ): void {
    for (let i = 0; i < this.lavaProjectiles.length; i++) {
      const p = this.lavaProjectiles[i];
      if (!p.active) continue;

      p.life -= dt;
      p.vy -= 14.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;

      p.sparkTimer += dt;
      if (p.sparkTimer >= 0.05) {
        p.sparkTimer = 0;
        this.spawnSparks(p.x, p.y, p.z, 1, CONFIG.COLORS.LAVA_ORANGE);
      }

      let hit = p.y <= 0.14 || p.life <= 0;
      if (!hit && p.y <= 1.95) {
        for (let r = 0; r < this.rombies.length; r++) {
          const rm = this.rombies[r];
          if (!rm.active || rm.isDying) continue;
          const dx = rm.x - p.x;
          const dz = rm.z - p.z;
          if (dx * dx + dz * dz <= 0.68) {
            hit = true;
            break;
          }
        }
      }
      if (!hit && pointBlockedByArena(p.x, p.y, p.z, 0.18, doors, pierUnlocked, windows)) {
        hit = true;
      }

      if (hit) {
        p.active = false;
        p.mesh.visible = false;
        onImpact(p.x, Math.max(0.05, p.y), p.z);
      }
    }
  }

  public spawnLavaPool(x: number, z: number): void {
    let slot: LavaPoolSlot | null = null;
    let oldestLife = Infinity;
    for (let i = 0; i < this.lavaPools.length; i++) {
      const lp = this.lavaPools[i];
      if (!lp.active) {
        slot = lp;
        break;
      }
      if (lp.life < oldestLife) {
        oldestLife = lp.life;
        slot = lp;
      }
    }
    if (!slot) return;

    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.life = CONFIG.LAVA_POOL_DURATION;
    slot.damageTimer = 0.08;
    slot.emberTimer = 0.05;
    slot.mat.opacity = 0.78;
    slot.mesh.position.set(x, x > CONFIG.COURTYARD_BOUNDS.maxX ? 0.048 : 0.032, z);
    slot.mesh.scale.setScalar(1);
    slot.mesh.visible = true;
  }

  public updateLavaPools(
    dt: number,
    onDamageTick: (poolX: number, poolZ: number, radius: number, damage: number) => void
  ): void {
    for (let i = 0; i < this.lavaPools.length; i++) {
      const lp = this.lavaPools[i];
      if (!lp.active) continue;

      lp.life -= dt;
      if (lp.life <= 0) {
        lp.active = false;
        lp.mesh.visible = false;
        continue;
      }

      const pulse = 1 + 0.04 * Math.sin(lp.life * 8);
      lp.mesh.scale.setScalar(pulse);
      lp.mat.opacity = lp.life < 1.2 ? Math.max(0, (lp.life / 1.2) * 0.78) : 0.78;

      lp.emberTimer -= dt;
      if (lp.emberTimer <= 0) {
        const lifeRatio = Math.max(0, Math.min(1, lp.life / CONFIG.LAVA_POOL_DURATION));
        const isFresh = lp.life > CONFIG.LAVA_POOL_DURATION - 1.5;
        lp.emberTimer = isFresh ? 0.13 : 0.18 + (1 - lifeRatio) * 0.18;
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * CONFIG.LAVA_POOL_RADIUS * (0.45 + 0.45 * lifeRatio);
        this.spawnSparks(
          lp.x + Math.cos(ang) * rad,
          0.12,
          lp.z + Math.sin(ang) * rad,
          isFresh ? 2 : 1,
          isFresh ? 0xffb347 : CONFIG.COLORS.LAVA_ORANGE
        );
      }

      lp.damageTimer -= dt;
      if (lp.damageTimer <= 0) {
        lp.damageTimer = 0.25;
        onDamageTick(lp.x, lp.z, CONFIG.LAVA_POOL_RADIUS, CONFIG.LAVA_POOL_DPS * 0.25);
      }
    }
  }

  public spawnBallisticProjectile(
    weaponId: WeaponId,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    speed: number,
    drop: number,
    maxRange: number,
    penetrationCount: number,
    colorHex: number,
    splashRadius = 0,
    splashDamage = 0,
    knockback = 0
  ): void {
    let idx = -1;
    for (let i = 0; i < MAX_BALLISTIC_PROJECTILES; i++) {
      if (!this.ballisticProjectiles[i].active) {
        idx = i;
        break;
      }
    }
    if (idx < 0) {
      idx = this.ballisticCursor;
      this.ballisticCursor = (this.ballisticCursor + 1) % MAX_BALLISTIC_PROJECTILES;
    }

    const slot = this.ballisticProjectiles[idx];
    slot.active = true;
    slot.weaponId = weaponId;
    slot.x = ox;
    slot.y = oy;
    slot.z = oz;
    slot.vx = dx * speed;
    slot.vy = dy * speed;
    slot.vz = dz * speed;
    slot.drop = drop;
    slot.distanceTraveled = 0;
    slot.maxRange = maxRange;
    slot.remainingPenetration = Math.max(1, penetrationCount);
    slot.penetrationPassIndex = 0;
    slot.colorHex = colorHex;
    slot.splashRadius = splashRadius;
    slot.splashDamage = splashDamage;
    slot.knockback = knockback;
    slot.hitIdCount = 0;

    this.ballisticInstanced.setColorAt(idx, _color.setHex(colorHex));
    if (this.ballisticInstanced.instanceColor) {
      this.ballisticInstanced.instanceColor.needsUpdate = true;
    }
  }

  public updateBallisticProjectiles(
    dt: number,
    doors: readonly ArmoryDoorState[],
    barricades: readonly BarricadeBallisticTarget[],
    pierUnlocked: boolean,
    callbacks: BallisticHitCallbacks,
    windows: readonly ArmoryWindowState[] = []
  ): void {
    let dirty = false;
    for (let i = 0; i < MAX_BALLISTIC_PROJECTILES; i++) {
      const p = this.ballisticProjectiles[i];
      if (!p.active) continue;

      p.vy -= p.drop * dt;
      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      const stepZ = p.vz * dt;
      const segLen = Math.hypot(stepX, stepY, stepZ);
      if (segLen < 1e-5) continue;

      const invLen = 1 / segLen;
      const dirX = stepX * invLen;
      const dirY = stepY * invLen;
      const dirZ = stepZ * invLen;

      _bOrigin.set(p.x, p.y, p.z);
      _bDir.set(dirX, dirY, dirZ);

      const remRange = Math.max(0.01, p.maxRange - p.distanceTraveled);
      const maxSeg = Math.min(segLen, remRange);

      let wallDist = raycastArenaObstacles(_bOrigin, _bDir, maxSeg, pierUnlocked, ARENA_OBSTACLES, _bWorldHit);
      wallDist = raycastArmoryDoors(
        _bOrigin,
        _bDir,
        wallDist,
        doors,
        2.6,
        CONFIG.ARMORY_BOUNDS.height,
        1.05,
        1.65,
        _bWorldHit
      );
      wallDist = raycastArmoryWindows(
        _bOrigin,
        _bDir,
        wallDist,
        windows,
        0.95,
        2.15,
        CONFIG.ARMORY_BOUNDS.height,
        0.2,
        _bWorldHit
      );
      wallDist = raycastBarricades(_bOrigin, _bDir, wallDist, barricades, _bWorldHit);
      const hitWorld = wallDist < maxSeg - 1e-4;

      const maxHitsThisStep = Math.min(p.remainingPenetration, _bHitResults.length);
      const hitCount = raycastRombiesPiercing(
        _bOrigin,
        _bDir,
        this.hitboxTargets,
        this.hitboxTargets.length,
        wallDist,
        maxHitsThisStep,
        _bHitResults,
        p.hitIds,
        p.hitIdCount
      );

      let stopped = false;
      let stopX = p.x + dirX * wallDist;
      let stopY = p.y + dirY * wallDist;
      let stopZ = p.z + dirZ * wallDist;
      let primaryHitIndex = -1;

      for (let h = 0; h < hitCount; h++) {
        const hr = _bHitResults[h];
        if (p.hitIdCount < p.hitIds.length) {
          p.hitIds[p.hitIdCount++] = hr.targetId;
        }
        const totalDist = p.distanceTraveled + hr.distance;
        callbacks.onRombieHit(
          p.weaponId,
          hr.targetIndex,
          hr.zone,
          hr.hitX,
          hr.hitY,
          hr.hitZ,
          totalDist,
          p.penetrationPassIndex,
          dirX,
          dirZ,
          p.knockback
        );
        p.penetrationPassIndex += 1;
        p.remainingPenetration -= 1;
        primaryHitIndex = hr.targetIndex;
        if (p.remainingPenetration <= 0) {
          stopped = true;
          stopX = hr.hitX;
          stopY = hr.hitY;
          stopZ = hr.hitZ;
          break;
        }
      }

      if (!stopped && hitWorld) {
        stopped = true;
        callbacks.onWorldHit(p.weaponId, stopX, stopY, stopZ, _bWorldHit.surface);
      }

      if (stopped && p.splashRadius > 0 && p.splashDamage > 0) {
        callbacks.onSplash(
          p.weaponId,
          stopX,
          stopY,
          stopZ,
          p.splashRadius,
          p.splashDamage,
          p.colorHex,
          primaryHitIndex
        );
      }

      p.distanceTraveled += stopped ? Math.hypot(stopX - p.x, stopY - p.y, stopZ - p.z) : maxSeg;
      if (stopped || p.distanceTraveled >= p.maxRange) {
        p.active = false;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      } else {
        p.x += dirX * maxSeg;
        p.y += dirY * maxSeg;
        p.z += dirZ * maxSeg;
        const streakLen =
          p.weaponId === 'raygun'
            ? 0.65
            : p.weaponId === 'harpoon_rail'
            ? 2.25
            : Math.min(3.8, Math.max(0.8, segLen * 0.85));
        const width = p.weaponId === 'raygun' ? 1.85 : p.weaponId === 'harpoon_rail' ? 1.35 : 0.72;
        _quat.setFromUnitVectors(_pos.set(0, 0, 1), _bDir);
        _pos.set(p.x - dirX * streakLen * 0.45, p.y - dirY * streakLen * 0.45, p.z - dirZ * streakLen * 0.45);
        _scale.set(width, width, streakLen);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.ballisticInstanced.setMatrixAt(i, _mat4);
      dirty = true;
    }

    if (dirty) {
      this.ballisticInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public updateEffects(dt: number): void {
    let tracerDirty = false;
    for (let i = 0; i < CONFIG.MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      } else {
        const k = (t.life / t.maxLife) * t.width;
        _pos.set(t.x, t.y, t.z);
        _quat.set(t.qx, t.qy, t.qz, t.qw);
        _scale.set(k, k, t.length);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.tracerInstanced.setMatrixAt(i, _mat4);
      tracerDirty = true;
    }
    if (tracerDirty) {
      this.tracerInstanced.instanceMatrix.needsUpdate = true;
    }

    let sparkDirty = false;
    for (let i = 0; i < CONFIG.MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      } else {
        s.vy -= 14.0 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const k = (s.life / s.maxLife) * s.scale;
        _pos.set(s.x, s.y, s.z);
        _quat.setFromAxisAngle(_up, s.life * 8);
        _scale.set(k, k, k);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.sparkInstanced.setMatrixAt(i, _mat4);
      sparkDirty = true;
    }
    if (sparkDirty) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
    }

    let smokeDirty = false;
    for (let i = 0; i < MAX_SMOKE_WISPS; i++) {
      const sm = this.smokeWisps[i];
      if (!sm.active) continue;
      sm.life -= dt;
      if (sm.life <= 0) {
        sm.active = false;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      } else {
        const prog = 1 - sm.life / sm.maxLife;
        sm.vx *= 1 - Math.min(0.8, dt * 2.2);
        sm.vz *= 1 - Math.min(0.8, dt * 2.2);
        sm.x += sm.vx * dt;
        sm.y += sm.vy * dt;
        sm.z += sm.vz * dt;
        const fade = prog < 0.7 ? 1 : Math.max(0, (1 - prog) / 0.3);
        const s = (sm.startScale + (sm.endScale - sm.startScale) * prog) * fade;
        _pos.set(sm.x, sm.y, sm.z);
        _quat.setFromAxisAngle(_up, prog * 2.4);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.smokeInstanced.setMatrixAt(i, _mat4);
      smokeDirty = true;
    }
    if (smokeDirty) {
      this.smokeInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public spawnPowerUpDrop(kind: PowerUpKind, x: number, z: number): boolean {
    let slot: PowerUpDropSlot | null = null;
    for (let i = 0; i < this.powerUps.length; i++) {
      if (!this.powerUps[i].active) {
        slot = this.powerUps[i];
        break;
      }
    }
    if (!slot) {
      let oldest = this.powerUps[0];
      for (let i = 1; i < this.powerUps.length; i++) {
        if (this.powerUps[i].life < oldest.life) {
          oldest = this.powerUps[i];
        }
      }
      slot = oldest;
    }
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.z = z;
    slot.life = slot.maxLife;
    const mat = this.powerUpMats[kind];
    slot.coreMesh.material = mat;
    slot.ringMesh.material = mat;
    slot.group.position.set(x, 0.78, z);
    slot.group.visible = true;
    return true;
  }

  public updatePowerUps(
    dt: number,
    elapsedTime: number,
    playerX: number,
    playerZ: number,
    onPickup: (kind: PowerUpKind, x: number, z: number) => void
  ): void {
    const pickupRadiusSq = 1.35 * 1.35;
    for (let i = 0; i < this.powerUps.length; i++) {
      const p = this.powerUps[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.group.visible = false;
        continue;
      }

      const dx = playerX - p.x;
      const dz = playerZ - p.z;
      if (dx * dx + dz * dz <= pickupRadiusSq) {
        const pickedKind = p.kind;
        const px = p.x;
        const pz = p.z;
        p.active = false;
        p.group.visible = false;
        onPickup(pickedKind, px, pz);
        continue;
      }

      p.group.position.y = 0.78 + Math.sin(elapsedTime * 3.4 + p.phase) * 0.14;
      p.coreMesh.rotation.y += dt * 1.9;
      p.group.visible = p.life > 4.5 || Math.sin(elapsedTime * 16) > 0;
    }
  }

  public resetAll(): void {
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _shadowQuat, _scale);
    for (let i = 0; i < this.rombies.length; i++) {
      this.rombies[i].active = false;
      this.rombies[i].isDying = false;
      this.rombies[i].staggerTimer = 0;
      this.rombies[i].stunTimer = 0;
      this.rombies[i].headPopped = false;
      this.rombies[i].stuckTimer = 0;
      this.rombies[i].lastCheckX = 0;
      this.rombies[i].lastCheckZ = 0;
      this.rombies[i].unstuckCheckAccum = 0;
      this.rombies[i].rig.headGroup.visible = true;
      this.rombies[i].rig.root.visible = false;
      this.hitboxTargets[i].active = false;
      this.shadowInstanced.setMatrixAt(i, _mat4);
    }
    this.shadowsWereActive = false;
    this.shadowInstanced.instanceMatrix.needsUpdate = true;

    _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
    for (let i = 0; i < CONFIG.MAX_TRACERS; i++) {
      this.tracers[i].active = false;
      this.tracerInstanced.setMatrixAt(i, _mat4);
    }
    this.tracerInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CONFIG.MAX_SPARKS; i++) {
      this.sparks[i].active = false;
      this.sparkInstanced.setMatrixAt(i, _mat4);
    }
    this.sparkInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_SMOKE_WISPS; i++) {
      this.smokeWisps[i].active = false;
      this.smokeInstanced.setMatrixAt(i, _mat4);
    }
    this.smokeInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.grenades.length; i++) {
      this.grenades[i].active = false;
      this.grenades[i].mesh.visible = false;
    }
    for (let i = 0; i < this.claymores.length; i++) {
      this.claymores[i].active = false;
      this.claymores[i].mesh.visible = false;
    }
    for (let i = 0; i < this.lavaProjectiles.length; i++) {
      this.lavaProjectiles[i].active = false;
      this.lavaProjectiles[i].mesh.visible = false;
    }
    for (let i = 0; i < this.lavaPools.length; i++) {
      this.lavaPools[i].active = false;
      this.lavaPools[i].mesh.visible = false;
    }
    for (let i = 0; i < this.powerUps.length; i++) {
      this.powerUps[i].active = false;
      this.powerUps[i].group.visible = false;
    }
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
    for (let i = 0; i < MAX_BALLISTIC_PROJECTILES; i++) {
      this.ballisticProjectiles[i].active = false;
      this.ballisticInstanced.setMatrixAt(i, _mat4);
    }
    this.ballisticInstanced.instanceMatrix.needsUpdate = true;
  }

  public updateRombieGlbAnimations(dt: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.rombies.length; i++) {
      const r = this.rombies[i];
      if (!r.active || r.isDying || !r.rig.glbMixer) continue;
      let rate: number;
      if (r.stunTimer > 0) {
        rate = 0.35;
      } else if (r.attackState === 'windup') {
        rate = 1.35;
      } else if (r.attackState === 'lunge') {
        rate = 1.85;
      } else if (r.attackState === 'recover') {
        rate = 0.65;
      } else {
        const moveSpeed = Math.hypot(r.vx, r.vz);
        const effSpeed = moveSpeed > 0.15 ? moveSpeed : r.speed;
        rate = THREE.MathUtils.clamp(effSpeed / 1.9, 0.72, 2.25);
      }
      r.rig.glbMixer.update(dt * rate);
    }
  }

  public dispose(): void {
    this.shadowInstanced.dispose();
    this.tracerInstanced.dispose();
    this.sparkInstanced.dispose();
    this.smokeInstanced.dispose();
    this.ballisticInstanced.dispose();
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.ballisticGeo.dispose();
    this.ballisticMat.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.claymoreGeo.dispose();
    this.claymoreMat.dispose();
    this.lavaProjGeo.dispose();
    this.lavaProjMat.dispose();
    this.lavaPoolGeo.dispose();
    for (let i = 0; i < this.lavaPools.length; i++) {
      this.lavaPools[i].mat.dispose();
    }
    this.powerUpCoreGeo.dispose();
    this.powerUpRingGeo.dispose();
    this.powerUpMats.max_ammo.dispose();
    this.powerUpMats.double_points.dispose();
    this.powerUpMats.insta_kill.dispose();
    this.powerUpMats.carpenter.dispose();
  }
}
