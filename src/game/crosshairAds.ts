import * as THREE from 'three';
import { GUNPLAY_TUNING } from './tuning';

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
  // Step 3 & 4 extensions (optional for full backwards compatibility)
  adsTimeS?: number;
  hasScopeOverlay?: boolean;
  recoilKickZ?: number;
  recoilPitchDeg?: number;
  recoilYawRangeDeg?: number;
  recoilUpY?: number;
  recoilRollDeg?: number;
  recoilRecoveryRate?: number;
  swayScale?: number;
  viewmodelPosScale?: number;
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
  adsTimeS: 0.2,
  hasScopeOverlay: false,
  recoilKickZ: 0.045,
  recoilPitchDeg: 2.0,
  recoilYawRangeDeg: 0.65,
  recoilUpY: 0.012,
  recoilRollDeg: 0.8,
  recoilRecoveryRate: 14.0,
  swayScale: 1.0,
};

export interface CrosshairAdsDom {
  top: HTMLElement | null;
  bottom: HTMLElement | null;
  left: HTMLElement | null;
  right: HTMLElement | null;
  pip: HTMLElement | null;
  hitmarker: HTMLElement | null;
}

export interface SwayOffsetReadout {
  x: number;
  y: number;
}

const DEG_TO_RAD = Math.PI / 180;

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
  private lastAppliedScoped = -1;

  // Hitmarker flash state (zero setTimeout churn)
  private hmTimer = 0;
  private hmDuration = 0.14;
  private hmColor = '#ffffff';
  private hmStartScale = 1.08;
  private hmActive = false;

  // Spring-damped viewmodel recoil (decoupled from camera look)
  private recoilZ = 0;
  private recoilZVel = 0;
  private recoilY = 0;
  private recoilYVel = 0;
  private recoilPitch = 0;
  private recoilPitchVel = 0;
  private recoilSide = 0;
  private recoilSideVel = 0;
  private recoilRoll = 0;
  private recoilRollVel = 0;
  private fovKick = 0;

  // Procedural breathing sway & look-lag inertia (zero allocations)
  private swayTime = 0;
  private lookLagX = 0;
  private lookLagY = 0;
  private readonly swayOut: SwayOffsetReadout = { x: 0, y: 0 };

  // Spring constants (derived from adsTimeS on profile swap)
  private adsStiffness = 220;
  private adsDamping = 26;

  constructor(profile: AdsWeaponProfile = DEFAULT_ADS_PROFILE, dom?: CrosshairAdsDom) {
    this.profile = profile;
    this.applyAdsTiming(profile.adsTimeS);
    this.currentGap = profile.baseGapPx;
    this.dom = dom ?? this.queryDom();
  }

  private applyAdsTiming(adsTimeS?: number): void {
    const t = Math.max(0.12, Math.min(0.42, adsTimeS ?? 0.2));
    // Critically damped natural frequency omega ~= 3.1 / adsTimeS
    const omega = 3.1 / t;
    this.adsStiffness = omega * omega;
    this.adsDamping = 2.0 * omega * 0.94;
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
    this.lastAppliedScoped = -1;
    this.syncReticleDom();
  }

  public setProfile(profile: AdsWeaponProfile): void {
    this.profile = profile;
    this.applyAdsTiming(profile.adsTimeS);
    this.lastAppliedScoped = -1;
  }

  public setAdsHeld(held: boolean): void {
    this.isAdsHeld = held;
  }

  public getAdsAlpha(): number {
    return this.adsAlpha;
  }

  /**
   * Smooth 0..1 sniper scope overlay opacity derived from ADS blend (zero GC).
   */
  public getScopeAlpha(): number {
    if (!this.profile.hasScopeOverlay) return 0;
    if (this.adsAlpha <= 0.55) return 0;
    if (this.adsAlpha >= 0.92) return 1;
    return (this.adsAlpha - 0.55) / 0.37;
  }

  public getSwayOffset(): SwayOffsetReadout {
    return this.swayOut;
  }

  public getCurrentGapPx(): number {
    return this.currentGap;
  }

  /**
   * Feed subtle horizontal/vertical look deltas for responsive weapon drag inertia.
   */
  public addLookInertia(deltaYaw: number, deltaPitch: number): void {
    const scale = 1 - this.adsAlpha * 0.7;
    this.lookLagX = Math.max(-0.024, Math.min(0.024, this.lookLagX + deltaYaw * 0.22 * scale));
    this.lookLagY = Math.max(-0.02, Math.min(0.02, this.lookLagY + deltaPitch * 0.22 * scale));
  }

  /**
   * Scales desktop pointer-lock mouse sensitivity smoothly as player enters ADS.
   */
  public getMouseSensitivity(baseSensitivity: number): number {
    const scale = 1 - this.adsAlpha * (1 - this.profile.adsSensitivityScale);
    return baseSensitivity * scale;
  }

  /**
   * Call when weapon fires to kick crosshair bloom, spring-damped viewmodel recoil, and optional FOV punch.
   */
  public onWeaponFire(bloomMultiplier = 1, fovPunchDeg = 0): void {
    const adsDamp = 1 - this.adsAlpha * GUNPLAY_TUNING.adsRecoilDamp;
    this.shotBloom = Math.min(
      this.profile.maxBloomPx,
      this.shotBloom + this.profile.shotBloomKickPx * bloomMultiplier * (1 - this.adsAlpha * 0.65)
    );

    const kickZ = this.profile.recoilKickZ ?? 0.045;
    const kickPitch = (this.profile.recoilPitchDeg ?? 2.0) * DEG_TO_RAD;
    const kickRoll = (this.profile.recoilRollDeg ?? 0.8) * DEG_TO_RAD;
    const yawJitterScale = Math.min(1.6, Math.max(0.3, (this.profile.recoilYawRangeDeg ?? 0.65) / 0.65));
    const kickUpY = this.profile.recoilUpY ?? kickZ * 0.28;

    // Velocity-driven spring impulse for crisp snappy kickback & muzzle climb
    this.recoilZVel = Math.min(1.9, this.recoilZVel + kickZ * 16.2 * adsDamp);
    this.recoilYVel = Math.min(0.8, this.recoilYVel + kickUpY * 14.0 * adsDamp);
    this.recoilPitchVel = Math.min(3.4, this.recoilPitchVel + kickPitch * 16.5 * adsDamp);
    this.recoilSideVel += (Math.random() - 0.5) * kickZ * 5.8 * yawJitterScale * adsDamp;
    this.recoilRollVel += (Math.random() - 0.5) * kickRoll * 13.0 * adsDamp;

    if (fovPunchDeg > 0) {
      this.fovKick = Math.min(5.0, this.fovKick + fovPunchDeg * (1 - this.adsAlpha * 0.4));
    }
  }

  /**
   * Distinct hitmarker flash: white for body, bright gold for headshot, crimson-gold for kill.
   */
  public triggerHitmarker(kind: HitmarkerKind): void {
    const cfg = GUNPLAY_TUNING.hitmarker[kind];
    this.hmDuration = cfg.durationS;
    this.hmTimer = this.hmDuration;
    this.hmColor = cfg.color;
    this.hmStartScale = cfg.startScale;
    this.hmActive = true;

    const el = this.dom.hitmarker;
    if (el) {
      el.dataset.kind = kind;
      el.style.color = this.hmColor;
      el.style.opacity = '1';
      el.style.transform = `scale(${this.hmStartScale})`;
    }
  }

  public triggerCritPunch(fovDeg = 0.65): void {
    if (fovDeg > 0) {
      this.fovKick = Math.min(5.0, this.fovKick + fovDeg);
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
    isSprinting: boolean,
    liveSpreadDeg?: number,
    steadyFactor = 0 // 0 = normal sway, 1 = hold-breath steady aim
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

    // 2. Camera FOV zoom + decaying shotgun/heavy FOV punch
    this.fovKick *= Math.exp(-18 * clampedDt);
    if (this.fovKick < 0.01) this.fovKick = 0;

    const p = this.profile;
    const nextFov = p.hipFov + (p.adsFov - p.hipFov) * this.adsAlpha + this.fovKick;
    if (Math.abs(camera.fov - nextFov) > 0.015) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    // 3. Spring-damped viewmodel recoil recovery (decoupled from camera look)
    const recRate = p.recoilRecoveryRate ?? 14.0;
    const kSpring = recRate * recRate;
    const cDamp = recRate * 1.75;

    this.recoilZVel += (-this.recoilZ * kSpring - this.recoilZVel * cDamp) * clampedDt;
    this.recoilZ = Math.max(-0.02, Math.min(0.14, this.recoilZ + this.recoilZVel * clampedDt));

    this.recoilYVel += (-this.recoilY * (kSpring * 1.15) - this.recoilYVel * cDamp) * clampedDt;
    this.recoilY = Math.max(-0.015, Math.min(0.05, this.recoilY + this.recoilYVel * clampedDt));

    this.recoilPitchVel += (-this.recoilPitch * kSpring - this.recoilPitchVel * cDamp) * clampedDt;
    this.recoilPitch = Math.max(-0.08, Math.min(0.28, this.recoilPitch + this.recoilPitchVel * clampedDt));

    this.recoilSideVel += (-this.recoilSide * (kSpring * 1.2) - this.recoilSideVel * (cDamp * 1.1)) * clampedDt;
    this.recoilSide = Math.max(-0.035, Math.min(0.035, this.recoilSide + this.recoilSideVel * clampedDt));

    this.recoilRollVel += (-this.recoilRoll * kSpring - this.recoilRollVel * cDamp) * clampedDt;
    this.recoilRoll = Math.max(-0.16, Math.min(0.16, this.recoilRoll + this.recoilRollVel * clampedDt));

    // 4. Procedural idle breathing sway & look-lag inertia (modulated by ADS & Hold-Breath steadyFactor)
    this.swayTime += clampedDt;
    const clampedSteady = steadyFactor < 0 ? 0 : steadyFactor > 1 ? 1 : steadyFactor;
    const swayMult = (p.swayScale ?? 1.0) * (1 - clampedSteady * 0.85);
    const breathAmpX = (0.0032 * (1 - this.adsAlpha * 0.72) + (p.hasScopeOverlay ? 0.0022 * this.adsAlpha : 0)) * swayMult;
    const breathAmpY = (0.0026 * (1 - this.adsAlpha * 0.72) + (p.hasScopeOverlay ? 0.0018 * this.adsAlpha : 0)) * swayMult;
    const swayX = Math.sin(this.swayTime * 1.35) * breathAmpX + Math.sin(this.swayTime * 0.62) * breathAmpX * 0.4;
    const swayY = Math.cos(this.swayTime * 2.15) * breathAmpY;
    this.swayOut.x = swayX;
    this.swayOut.y = swayY;

    const lagDecay = Math.exp(-14 * clampedDt);
    this.lookLagX *= lagDecay;
    this.lookLagY *= lagDecay;

    if (viewmodel) {
      const a = this.adsAlpha;
      const posScale = p.viewmodelPosScale ?? 1.0;
      const hipAdsX = p.hipPos[0] + (p.adsPos[0] - p.hipPos[0]) * a;
      const hipAdsY = p.hipPos[1] + (p.adsPos[1] - p.hipPos[1]) * a;
      const hipAdsZ = p.hipPos[2] + (p.adsPos[2] - p.hipPos[2]) * a;

      viewmodel.position.set(
        hipAdsX + (this.recoilSide + swayX + this.lookLagX) * posScale,
        hipAdsY + (this.recoilY + swayY + this.lookLagY) * posScale,
        hipAdsZ + this.recoilZ * posScale
      );
      viewmodel.rotation.set(
        p.hipRot[0] + (p.adsRot[0] - p.hipRot[0]) * a + this.recoilPitch + this.lookLagY * 1.8,
        p.hipRot[1] + (p.adsRot[1] - p.hipRot[1]) * a - this.lookLagX * 2.1,
        p.hipRot[2] + (p.adsRot[2] - p.hipRot[2]) * a + this.recoilRoll - this.lookLagX * 1.6
      );
    }

    // 5. Crosshair gap bloom & ADS dot tightening (driven by live spread cone angle when provided)
    this.shotBloom *= Math.exp(-12 * clampedDt);
    if (this.shotBloom < 0.05) this.shotBloom = 0;

    let targetGap: number;
    if (liveSpreadDeg !== undefined) {
      const vh = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;
      const halfFovRad = (Math.max(20, camera.fov) * 0.5) * DEG_TO_RAD;
      const spreadRad = Math.max(0.04, liveSpreadDeg) * DEG_TO_RAD;
      const spreadPx = (Math.tan(spreadRad) / Math.tan(halfFovRad)) * (vh * 0.44);
      targetGap = Math.max(4, Math.min(p.maxBloomPx + 14, spreadPx));
    } else {
      const moveAdd = isSprinting
        ? p.sprintBloomPx
        : p.moveBloomPx * (moveSpeedRatio > 1 ? 1 : moveSpeedRatio);
      const hipGap = Math.min(p.maxBloomPx, p.baseGapPx + moveAdd + this.shotBloom);
      targetGap = hipGap * (1 - this.adsAlpha * 0.72);
    }
    this.currentGap += (targetGap - this.currentGap) * (1 - Math.exp(-24 * clampedDt));

    this.syncReticleDom();

    // 6. Hitmarker fade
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
        const s = 0.9 + t * (this.hmStartScale - 0.9);
        el.style.transform = `scale(${s.toFixed(3)})`;
      }
    }
  }

  private syncReticleDom(): void {
    const gapRounded = Math.round(this.currentGap * 10) * 0.1;
    const adsRounded = Math.round(this.adsAlpha * 100) * 0.01;
    const scopeAlpha = this.getScopeAlpha();
    const scopeRounded = Math.round(scopeAlpha * 100) * 0.01;
    if (
      gapRounded === this.lastAppliedGap &&
      adsRounded === this.lastAppliedAds &&
      scopeRounded === this.lastAppliedScoped
    ) {
      return;
    }
    this.lastAppliedGap = gapRounded;
    this.lastAppliedAds = adsRounded;
    this.lastAppliedScoped = scopeRounded;

    // Fade 4 crosshair bars cleanly on ADS; fade pip out completely on Sniper scope zoom
    const barOpacityVal = Math.max(0, (1 - adsRounded * 1.18) * (1 - scopeRounded));
    const pipOpacityVal = this.profile.hasScopeOverlay
      ? 0
      : Math.min(1, Math.max(0, (adsRounded - 0.35) * 1.54));

    const barOpacity = barOpacityVal.toFixed(2);
    const pipOpacity = pipOpacityVal.toFixed(2);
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
    this.recoilZVel = 0;
    this.recoilY = 0;
    this.recoilYVel = 0;
    this.recoilPitch = 0;
    this.recoilPitchVel = 0;
    this.recoilSide = 0;
    this.recoilSideVel = 0;
    this.recoilRoll = 0;
    this.recoilRollVel = 0;
    this.fovKick = 0;
    this.lookLagX = 0;
    this.lookLagY = 0;
    this.swayOut.x = 0;
    this.swayOut.y = 0;
    this.hmActive = false;
    this.hmTimer = 0;
    this.lastAppliedGap = -1;
    this.lastAppliedAds = -1;
    this.lastAppliedScoped = -1;

    if (camera) {
      camera.fov = this.profile.hipFov;
      camera.updateProjectionMatrix();
    }
    if (this.dom.hitmarker) {
      this.dom.hitmarker.style.opacity = '0';
      delete this.dom.hitmarker.dataset.kind;
    }
    this.syncReticleDom();
  }
}
