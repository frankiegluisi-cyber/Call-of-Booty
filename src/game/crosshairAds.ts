import * as THREE from 'three';

export type HitmarkerKind = 'body' | 'head' | 'kill';

export interface AdsWeaponProfile {
  hipPos: readonly [number, number, number];
  adsPos: readonly [number, number, number];
  hipRot: readonly [number, number, number];
  adsRot: readonly [number, number, number];
  hipFov: number;
  adsFov: number;
  adsSensitivityScale: number; // e.g., 0.48 for crisp PC ADS aim
  baseGapPx: number;
  moveBloomPx: number;
  sprintBloomPx: number;
  shotBloomKickPx: number;
  maxBloomPx: number;
}

export const DEFAULT_ADS_PROFILE: AdsWeaponProfile = {
  hipPos: [0.22, -0.22, -0.38],
  adsPos: [0.0, -0.138, -0.27],
  hipRot: [0.0, 0.0, 0.0],
  adsRot: [0.0, 0.0, 0.0],
  hipFov: 75,
  adsFov: 52,
  adsSensitivityScale: 0.48,
  baseGapPx: 10,
  moveBloomPx: 7,
  sprintBloomPx: 16,
  shotBloomKickPx: 9,
  maxBloomPx: 34,
};

export interface CrosshairAdsDom {
  top: HTMLElement | null;
  bottom: HTMLElement | null;
  left: HTMLElement | null;
  right: HTMLElement | null;
  pip: HTMLElement | null;
  hitmarker: HTMLElement | null;
}

export class CrosshairAdsController {
  private profile: AdsWeaponProfile;
  private dom: CrosshairAdsDom;

  // Spring-damped ADS blend (0 = hip, 1 = ADS)
  private adsAlpha = 0;
  private adsVel = 0;
  private isAdsHeld = false;

  // Dynamic crosshair bloom state
  private shotBloom = 0;
  private currentGap = 10;
  private lastAppliedGap = -1;
  private lastAppliedAds = -1;

  // Hitmarker flash state (zero setTimeout churn)
  private hmTimer = 0;
  private hmDuration = 0.14;
  private hmColor = '#ffffff';
  private hmActive = false;

  // Recoil visual kick & FOV punch for heavy weapons (e.g. Blunderbuss Shotgun)
  private recoilZ = 0;
  private recoilPitch = 0;
  private fovKick = 0;

  // Spring constants (critically damped feel)
  private readonly adsStiffness = 220;
  private readonly adsDamping = 26;

  constructor(profile: AdsWeaponProfile = DEFAULT_ADS_PROFILE, dom?: CrosshairAdsDom) {
    this.profile = profile;
    this.currentGap = profile.baseGapPx;
    this.dom = dom ?? this.queryDom();
  }

  private queryDom(): CrosshairAdsDom {
    if (typeof document === 'undefined') {
      return { top: null, bottom: null, left: null, right: null, pip: null, hitmarker: null };
    }
    return {
      top: document.getElementById('reticle-top'),
      bottom: document.getElementById('reticle-bottom'),
      left: document.getElementById('reticle-left'),
      right: document.getElementById('reticle-right'),
      pip: document.getElementById('reticle-pip'),
      hitmarker: document.getElementById('hitmarker'),
    };
  }

  public refreshDom(): void {
    this.dom = this.queryDom();
    this.lastAppliedGap = -1;
    this.lastAppliedAds = -1;
    this.syncReticleDom();
  }

  public setProfile(profile: AdsWeaponProfile): void {
    this.profile = profile;
  }

  public setAdsHeld(held: boolean): void {
    this.isAdsHeld = held;
  }

  public getAdsAlpha(): number {
    return this.adsAlpha;
  }

  /**
   * Scales desktop pointer-lock mouse sensitivity smoothly as player enters ADS.
   */
  public getMouseSensitivity(baseSensitivity: number): number {
    const scale = 1 - this.adsAlpha * (1 - this.profile.adsSensitivityScale);
    return baseSensitivity * scale;
  }

  /**
   * Call when weapon fires to kick crosshair bloom, viewmodel recoil, and optional FOV punch.
   */
  public onWeaponFire(bloomMultiplier = 1, fovPunchDeg = 0): void {
    const adsDamp = 1 - this.adsAlpha * 0.65;
    this.shotBloom = Math.min(
      this.profile.maxBloomPx,
      this.shotBloom + this.profile.shotBloomKickPx * bloomMultiplier * adsDamp
    );
    this.recoilZ = Math.min(0.06, this.recoilZ + 0.025 * adsDamp);
    this.recoilPitch = Math.min(0.12, this.recoilPitch + 0.045 * adsDamp);
    if (fovPunchDeg > 0) {
      this.fovKick = Math.min(5.0, this.fovKick + fovPunchDeg * (1 - this.adsAlpha * 0.4));
    }
  }

  /**
   * Distinct hitmarker flash: white for body, bright gold for headshot, crimson-gold for kill.
   */
  public triggerHitmarker(kind: HitmarkerKind): void {
    this.hmDuration = kind === 'body' ? 0.12 : kind === 'head' ? 0.19 : 0.21;
    this.hmTimer = this.hmDuration;
    this.hmColor = kind === 'body' ? '#ffffff' : kind === 'head' ? '#ffd54f' : '#ff4a3d';
    this.hmActive = true;

    const el = this.dom.hitmarker;
    if (el) {
      el.style.color = this.hmColor;
      el.style.opacity = '1';
      el.style.transform =
        kind === 'body' ? 'scale(1.06)' : kind === 'head' ? 'scale(1.28)' : 'scale(1.34)';
    }
  }

  /**
   * Zero-allocation per-frame update.
   */
  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    viewmodel: THREE.Object3D | null,
    moveSpeedRatio: number, // 0..1
    isSprinting: boolean
  ): void {
    const clampedDt = dt > 0.05 ? 0.05 : dt;
    const targetAds = this.isAdsHeld && !isSprinting ? 1 : 0;

    // 1. Spring-damped ADS interpolation
    const force = (targetAds - this.adsAlpha) * this.adsStiffness;
    this.adsVel += (force - this.adsVel * this.adsDamping) * clampedDt;
    this.adsAlpha += this.adsVel * clampedDt;

    if (this.adsAlpha < 0.0005 && targetAds === 0) {
      this.adsAlpha = 0;
      this.adsVel = 0;
    } else if (this.adsAlpha > 0.9995 && targetAds === 1) {
      this.adsAlpha = 1;
      this.adsVel = 0;
    }

    // 2. Camera FOV zoom + decaying shotgun/heavy FOV punch (only update projection matrix when needed)
    this.fovKick *= Math.exp(-18 * clampedDt);
    if (this.fovKick < 0.01) this.fovKick = 0;

    const p = this.profile;
    const nextFov = p.hipFov + (p.adsFov - p.hipFov) * this.adsAlpha + this.fovKick;
    if (Math.abs(camera.fov - nextFov) > 0.015) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    // 3. Recoil decay + viewmodel centering (zero allocations)
    const decay = Math.exp(-16 * clampedDt);
    this.recoilZ *= decay;
    this.recoilPitch *= decay;

    if (viewmodel) {
      const a = this.adsAlpha;
      viewmodel.position.set(
        p.hipPos[0] + (p.adsPos[0] - p.hipPos[0]) * a,
        p.hipPos[1] + (p.adsPos[1] - p.hipPos[1]) * a,
        p.hipPos[2] + (p.adsPos[2] - p.hipPos[2]) * a + this.recoilZ
      );
      viewmodel.rotation.set(
        p.hipRot[0] + (p.adsRot[0] - p.hipRot[0]) * a + this.recoilPitch,
        p.hipRot[1] + (p.adsRot[1] - p.hipRot[1]) * a,
        p.hipRot[2] + (p.adsRot[2] - p.hipRot[2]) * a
      );
    }

    // 4. Crosshair gap bloom & ADS dot tightening
    this.shotBloom *= Math.exp(-12 * clampedDt);
    if (this.shotBloom < 0.05) this.shotBloom = 0;

    const moveAdd = isSprinting
      ? p.sprintBloomPx
      : p.moveBloomPx * (moveSpeedRatio > 1 ? 1 : moveSpeedRatio);
    const hipGap = Math.min(p.maxBloomPx, p.baseGapPx + moveAdd + this.shotBloom);
    const targetGap = hipGap * (1 - this.adsAlpha * 0.72);
    this.currentGap += (targetGap - this.currentGap) * (1 - Math.exp(-22 * clampedDt));

    this.syncReticleDom();

    // 5. Hitmarker fade
    if (this.hmActive) {
      this.hmTimer -= clampedDt;
      const el = this.dom.hitmarker;
      if (this.hmTimer <= 0) {
        this.hmActive = false;
        this.hmTimer = 0;
        if (el) el.style.opacity = '0';
      } else if (el) {
        const t = this.hmTimer / this.hmDuration;
        el.style.opacity = t.toFixed(2);
        const s = 0.92 + t * 0.22;
        el.style.transform = `scale(${s.toFixed(3)})`;
      }
    }
  }

  private syncReticleDom(): void {
    const gapRounded = Math.round(this.currentGap * 10) * 0.1;
    const adsRounded = Math.round(this.adsAlpha * 100) * 0.01;
    if (gapRounded === this.lastAppliedGap && adsRounded === this.lastAppliedAds) {
      return;
    }
    this.lastAppliedGap = gapRounded;
    this.lastAppliedAds = adsRounded;

    const barOpacity = Math.max(0, 1 - adsRounded * 1.15).toFixed(2);
    const pipOpacity = Math.min(1, Math.max(0, (adsRounded - 0.35) * 1.54)).toFixed(2);
    const offset = gapRounded + 5; // half bar length (5px) + gap

    if (this.dom.top) {
      this.dom.top.style.transform = `translate3d(0, ${-offset}px, 0)`;
      this.dom.top.style.opacity = barOpacity;
    }
    if (this.dom.bottom) {
      this.dom.bottom.style.transform = `translate3d(0, ${offset}px, 0)`;
      this.dom.bottom.style.opacity = barOpacity;
    }
    if (this.dom.left) {
      this.dom.left.style.transform = `translate3d(${-offset}px, 0, 0)`;
      this.dom.left.style.opacity = barOpacity;
    }
    if (this.dom.right) {
      this.dom.right.style.transform = `translate3d(${offset}px, 0, 0)`;
      this.dom.right.style.opacity = barOpacity;
    }
    if (this.dom.pip) {
      this.dom.pip.style.opacity = pipOpacity;
    }
  }

  public reset(camera?: THREE.PerspectiveCamera): void {
    this.isAdsHeld = false;
    this.adsAlpha = 0;
    this.adsVel = 0;
    this.shotBloom = 0;
    this.currentGap = this.profile.baseGapPx;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.fovKick = 0;
    this.hmActive = false;
    this.hmTimer = 0;
    this.lastAppliedGap = -1;
    this.lastAppliedAds = -1;

    if (camera) {
      camera.fov = this.profile.hipFov;
      camera.updateProjectionMatrix();
    }
    if (this.dom.hitmarker) {
      this.dom.hitmarker.style.opacity = '0';
    }
    this.syncReticleDom();
  }
}
