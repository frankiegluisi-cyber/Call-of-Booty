import * as THREE from 'three';
import { CONFIG, RombieArchetype } from './config';
import { AssetFactory, RombieRig } from './assets';
import { HitboxTarget } from './hitboxes';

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
  dyingTimer: number;
  isDying: boolean;
  flankSign: number;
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

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _shadowXAxis = new THREE.Vector3(1, 0, 0);
const _shadowQuat = new THREE.Quaternion().setFromAxisAngle(_shadowXAxis, -Math.PI / 2);
const _dir = new THREE.Vector3();
const _color = new THREE.Color();

export class ObjectPools {
  public readonly rombies: RombieEntity[] = [];
  public readonly hitboxTargets: HitboxTarget[] = [];
  public readonly shadowInstanced: THREE.InstancedMesh;
  public readonly tracerInstanced: THREE.InstancedMesh;
  public readonly sparkInstanced: THREE.InstancedMesh;

  private readonly tracers: TracerSlot[] = [];
  private readonly sparks: SparkSlot[] = [];
  private tracerCursor = 0;
  private sparkCursor = 0;

  private readonly tracerGeo: THREE.BoxGeometry;
  private readonly tracerMat: THREE.MeshBasicMaterial;
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;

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
        dyingTimer: 0,
        isDying: false,
        flankSign: i % 2 === 0 ? 1 : -1,
      });
    }

    // 2. Pre-allocate 60 Bullet Tracers via InstancedMesh
    this.tracerGeo = new THREE.BoxGeometry(0.035, 0.035, 1.0);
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
    chosen.attackCooldown = 0;
    chosen.hitFlashTimer = 0;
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

    chosen.rig.flashMaterial.color.setHex(chosen.rig.baseCoatColor);
    chosen.rig.flashMaterial.emissive.setHex(0x000000);
    chosen.rig.root.position.set(x, 0, z);
    chosen.rig.bodyPivot.rotation.set(0, 0, 0);
    chosen.rig.root.visible = true;

    const hb = this.hitboxTargets[chosen.index];
    hb.active = true;
    hb.x = x;
    hb.y = 0;
    hb.z = z;

    this.updateShadowInstance(chosen.index);
    this.shadowInstanced.instanceMatrix.needsUpdate = true;
    return chosen;
  }

  public markRombieDying(entity: RombieEntity): void {
    entity.isDying = true;
    entity.dyingTimer = 0;
    entity.attackState = 'chase';
    entity.targetBarricadeIndex = -1;
    this.hitboxTargets[entity.index].active = false;
  }

  public releaseRombie(entity: RombieEntity): void {
    entity.active = false;
    entity.isDying = false;
    entity.isWindingUp = false;
    entity.attackState = 'chase';
    entity.targetBarricadeIndex = -1;
    entity.rig.root.visible = false;
    this.hitboxTargets[entity.index].active = false;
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
    const sy = r.x > 17.5 ? 0.032 : 0.015;
    _pos.set(r.x, sy, r.z);
    _scale.set(s, s, s);
    _mat4.compose(_pos, _shadowQuat, _scale);
    this.shadowInstanced.setMatrixAt(index, _mat4);
  }

  public syncAllShadows(): void {
    for (let i = 0; i < this.rombies.length; i++) {
      this.updateShadowInstance(i);
    }
    this.shadowInstanced.instanceMatrix.needsUpdate = true;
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
    colorHex: number
  ): void {
    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % CONFIG.MAX_TRACERS;

    _dir.set(ex - sx, ey - sy, ez - sz);
    const len = Math.max(0.5, _dir.length());
    _dir.divideScalar(len);

    _quat.setFromUnitVectors(_pos.set(0, 0, 1), _dir);
    slot.active = true;
    slot.maxLife = 0.075;
    slot.life = slot.maxLife;
    slot.x = (sx + ex) * 0.5;
    slot.y = (sy + ey) * 0.5;
    slot.z = (sz + ez) * 0.5;
    slot.qx = _quat.x;
    slot.qy = _quat.y;
    slot.qz = _quat.z;
    slot.qw = _quat.w;
    slot.length = Math.min(len, 18);

    this.tracerInstanced.setColorAt(
      (this.tracerCursor + CONFIG.MAX_TRACERS - 1) % CONFIG.MAX_TRACERS,
      _color.setHex(colorHex)
    );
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
        const k = t.life / t.maxLife;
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
  }

  public resetAll(): void {
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -100, 0), _shadowQuat, _scale);
    for (let i = 0; i < this.rombies.length; i++) {
      this.rombies[i].active = false;
      this.rombies[i].isDying = false;
      this.rombies[i].rig.root.visible = false;
      this.hitboxTargets[i].active = false;
      this.shadowInstanced.setMatrixAt(i, _mat4);
    }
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
  }

  public dispose(): void {
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
  }
}
