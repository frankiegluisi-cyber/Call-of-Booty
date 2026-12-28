export type FloatingPointKind = 'hit' | 'body_kill' | 'head_kill' | 'melee_kill';

export const FLOATING_POINT_POOL_SIZE = 16;
export const RETICLE_HIT_POOL_SIZE = 10;
export const DAMAGE_INDICATOR_POOL_SIZE = 4;

interface FloatingPointSlot {
  active: boolean;
  life: number;
  maxLife: number;
  startX: number;
  startY: number;
  driftY: number;
  baseScale: number;
  el: HTMLElement | null;
}

interface ReticleHitSlot {
  active: boolean;
  life: number;
  maxLife: number;
  startX: number;
  driftY: number;
  el: HTMLElement | null;
}

interface DamageIndicatorSlot {
  active: boolean;
  life: number;
  maxLife: number;
  attackerX: number;
  attackerZ: number;
  el: HTMLElement | null;
}

/**
 * Computes clockwise bearing in degrees in (-180, 180] from the player's camera forward vector
 * to an attacker's world XZ position:
 *   0° = directly ahead (top of reticle)
 *  +90° = directly to player's right
 *  -90° = directly to player's left
 * ±180° = directly behind
 *
 * Matches Three.js YXZ yaw convention where forward = (-sin(yaw), -cos(yaw)) and
 * right = (cos(yaw), -sin(yaw)).
 */
export function computeDamageIndicatorBearingDeg(
  playerX: number,
  playerZ: number,
  playerYaw: number,
  attackerX: number,
  attackerZ: number
): number {
  const dx = attackerX - playerX;
  const dz = attackerZ - playerZ;
  if (dx * dx + dz * dz < 1e-8) return 0;

  const sinY = Math.sin(playerYaw);
  const cosY = Math.cos(playerYaw);
  const fwdDot = dx * -sinY + dz * -cosY;
  const rightDot = dx * cosY + dz * -sinY;
  return Math.atan2(rightDot, fwdDot) * (180 / Math.PI);
}

/**
 * Computes peripheral crimson damage vignette opacity from current HP, max HP,
 * recent damage flash, and elapsed time (for subtle low-HP pulse).
 */
export function computeDamageVignetteOpacity(
  hp: number,
  maxHp: number,
  damageFlash: number,
  elapsedTime: number
): number {
  const safeMax = Math.max(1, maxHp);
  const missingRatio = Math.max(0, Math.min(1, 1 - hp / safeMax));
  let lowHpAlpha = 0;
  if (missingRatio > 0.25) {
    const severity = (missingRatio - 0.25) / 0.75; // 0..1 below 75% HP
    const pulse =
      missingRatio > 0.55 ? 0.88 + 0.12 * Math.sin(elapsedTime * 5.2) : 1.0;
    lowHpAlpha = severity * 0.58 * pulse;
  }
  const hitAlpha = Math.max(0, damageFlash) * 0.65;
  return Math.min(0.88, Math.max(lowHpAlpha, hitAlpha));
}

/**
 * Imperative, zero-React-churn HUD feedback controller for:
 * - Pooled CoD Zombies floating Doubloon popups (#floating-points-layer)
 * - Pooled directional crimson damage arcs (#damage-indicator-layer)
 * - Low-HP / hit peripheral red vignette (#damage-vignette)
 */
export class CombatHudController {
  private readonly pointsPool: FloatingPointSlot[] = [];
  private readonly reticleHitPool: ReticleHitSlot[] = [];
  private readonly damagePool: DamageIndicatorSlot[] = [];
  private vignetteEl: HTMLElement | null = null;
  private compassEl: HTMLElement | null = null;
  private compassArrowEl: HTMLElement | null = null;
  private compassDistEl: HTMLElement | null = null;
  private pointCursor = 0;
  private reticleHitCursor = 0;
  private damageCursor = 0;
  private lastVignetteOpacity = -1;
  private lastCompassVisible = false;
  private lastCompassDeg = -9999;
  private lastCompassDist = -1;

  constructor() {
    for (let i = 0; i < FLOATING_POINT_POOL_SIZE; i++) {
      this.pointsPool.push({
        active: false,
        life: 0,
        maxLife: 0.7,
        startX: 0,
        startY: 0,
        driftY: -48,
        baseScale: 1,
        el: null,
      });
    }
    for (let i = 0; i < RETICLE_HIT_POOL_SIZE; i++) {
      this.reticleHitPool.push({
        active: false,
        life: 0,
        maxLife: 0.45,
        startX: 0,
        driftY: -22,
        el: null,
      });
    }
    for (let i = 0; i < DAMAGE_INDICATOR_POOL_SIZE; i++) {
      this.damagePool.push({
        active: false,
        life: 0,
        maxLife: 0.9,
        attackerX: 0,
        attackerZ: 0,
        el: null,
      });
    }
    this.refreshDom();
  }

  public refreshDom(): void {
    if (typeof document === 'undefined') return;
    this.vignetteEl = document.getElementById('damage-vignette');
    this.compassEl = document.getElementById('last-rombie-compass');
    this.compassArrowEl = document.getElementById('last-rombie-arrow');
    this.compassDistEl = document.getElementById('last-rombie-dist');

    const fpRoot = document.getElementById('floating-points-layer');
    for (let i = 0; i < FLOATING_POINT_POOL_SIZE; i++) {
      this.pointsPool[i].el = fpRoot
        ? (fpRoot.children[i] as HTMLElement | undefined) ?? null
        : null;
    }

    const rhpRoot = document.getElementById('reticle-hit-points');
    for (let i = 0; i < RETICLE_HIT_POOL_SIZE; i++) {
      this.reticleHitPool[i].el = rhpRoot
        ? (rhpRoot.children[i] as HTMLElement | undefined) ?? null
        : null;
    }

    const dmgRoot = document.getElementById('damage-indicator-layer');
    for (let i = 0; i < DAMAGE_INDICATOR_POOL_SIZE; i++) {
      this.damagePool[i].el = dmgRoot
        ? (dmgRoot.children[i] as HTMLElement | undefined) ?? null
        : null;
    }
    this.lastVignetteOpacity = -1;
    this.lastCompassVisible = false;
    this.lastCompassDeg = -9999;
    this.lastCompassDist = -1;
  }

  public spawnPointsPopup(amount: number, kind: FloatingPointKind): void {
    if (amount <= 0) return;
    const slot = this.pointsPool[this.pointCursor];
    this.pointCursor = (this.pointCursor + 1) % FLOATING_POINT_POOL_SIZE;

    const jitterX = (Math.random() - 0.5) * 44;
    const jitterY = (Math.random() - 0.5) * 14;

    slot.active = true;
    slot.startX = jitterX;
    slot.startY = jitterY;

    let color = '#f4be42';
    let fontSize = '15px';
    let shadow = '0 2px 5px rgba(0, 0, 0, 0.9)';

    if (kind === 'hit') {
      slot.maxLife = 0.65;
      slot.driftY = -42;
      slot.baseScale = 1.0;
      color = '#f4be42';
      fontSize = '14px';
    } else if (kind === 'body_kill') {
      slot.maxLife = 0.85;
      slot.driftY = -54;
      slot.baseScale = 1.08;
      color = '#ffe169';
      fontSize = '18px';
    } else if (kind === 'head_kill') {
      slot.maxLife = 1.0;
      slot.driftY = -66;
      slot.baseScale = 1.24;
      color = '#ff6b4a';
      fontSize = '21px';
      shadow = '0 0 8px rgba(244, 190, 66, 0.7), 0 2px 6px rgba(0, 0, 0, 0.95)';
    } else {
      // melee_kill (+130)
      slot.maxLife = 1.05;
      slot.driftY = -70;
      slot.baseScale = 1.28;
      color = '#ff4d5a';
      fontSize = '22px';
      shadow = '0 0 10px rgba(244, 190, 66, 0.8), 0 2px 6px rgba(0, 0, 0, 0.95)';
    }
    slot.life = slot.maxLife;

    const el = slot.el;
    if (el) {
      el.textContent = `+${amount}`;
      el.style.color = color;
      el.style.fontSize = fontSize;
      el.style.textShadow = shadow;
      el.style.opacity = '1';
      el.style.transform = `translate3d(${jitterX.toFixed(1)}px, ${jitterY.toFixed(1)}px, 0) scale(${slot.baseScale.toFixed(2)})`;
    }
  }

  public spawnReticleHitMarker(amount = 10, jitterRoll = Math.random()): void {
    if (amount <= 0) return;
    const slot = this.reticleHitPool[this.reticleHitCursor];
    this.reticleHitCursor = (this.reticleHitCursor + 1) % RETICLE_HIT_POOL_SIZE;

    const jitterX = (Math.max(0, Math.min(1, jitterRoll)) * 2 - 1) * 14; // -14px..+14px
    slot.active = true;
    slot.maxLife = 0.45;
    slot.life = slot.maxLife;
    slot.startX = jitterX;
    slot.driftY = -22;

    const el = slot.el;
    if (el) {
      el.textContent = `+${amount}`;
      el.style.opacity = '1';
      el.style.transform = `translate3d(${jitterX.toFixed(1)}px, 0px, 0)`;
    }
  }

  public getActiveReticleHitCount(): number {
    let count = 0;
    for (let i = 0; i < RETICLE_HIT_POOL_SIZE; i++) {
      if (this.reticleHitPool[i].active) count++;
    }
    return count;
  }

  public triggerDamageIndicator(attackerX: number, attackerZ: number): void {
    // Reuse an existing slot pointing near the same attacker if active, else round-robin
    let slot = this.damagePool[this.damageCursor];
    this.damageCursor = (this.damageCursor + 1) % DAMAGE_INDICATOR_POOL_SIZE;
    for (let i = 0; i < DAMAGE_INDICATOR_POOL_SIZE; i++) {
      const candidate = this.damagePool[i];
      if (!candidate.active) {
        slot = candidate;
        break;
      }
    }

    slot.active = true;
    slot.maxLife = 0.92;
    slot.life = slot.maxLife;
    slot.attackerX = attackerX;
    slot.attackerZ = attackerZ;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    hp: number,
    maxHp: number,
    damageFlash: number,
    elapsedTime: number
  ): void {
    // 1. Update pooled floating point popups
    for (let i = 0; i < FLOATING_POINT_POOL_SIZE; i++) {
      const s = this.pointsPool[i];
      if (!s.active) continue;
      s.life -= dt;
      const el = s.el;
      if (s.life <= 0) {
        s.active = false;
        s.life = 0;
        if (el) el.style.opacity = '0';
        continue;
      }
      if (el) {
        const progress = 1 - s.life / s.maxLife;
        // Fast ease-out upward drift + crisp pop-in scale settle
        const easeOut = 1 - (1 - progress) * (1 - progress);
        const y = s.startY + s.driftY * easeOut;
        const opacity = progress < 0.25 ? 1 : Math.max(0, 1 - (progress - 0.25) / 0.75);
        const popScale =
          progress < 0.14
            ? s.baseScale * (1.18 - 0.18 * (progress / 0.14))
            : s.baseScale * (1 - progress * 0.08);
        el.style.opacity = opacity.toFixed(2);
        el.style.transform = `translate3d(${s.startX.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${popScale.toFixed(3)})`;
      }
    }

    // 1.5. Update pooled crosshair "+10" hit markers (GPU translate3d + opacity only)
    for (let i = 0; i < RETICLE_HIT_POOL_SIZE; i++) {
      const r = this.reticleHitPool[i];
      if (!r.active) continue;
      r.life -= dt;
      const el = r.el;
      if (r.life <= 0) {
        r.active = false;
        r.life = 0;
        if (el) el.style.opacity = '0';
        continue;
      }
      if (el) {
        const progress = 1 - r.life / r.maxLife;
        const easeOut = 1 - (1 - progress) * (1 - progress);
        const y = r.driftY * easeOut;
        const opacity = progress < 0.2 ? 1 : Math.max(0, 1 - (progress - 0.2) / 0.8);
        el.style.opacity = opacity.toFixed(2);
        el.style.transform = `translate3d(${r.startX.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
    }

    // 2. Update pooled directional crimson damage arcs (re-rotated live as player turns)
    for (let i = 0; i < DAMAGE_INDICATOR_POOL_SIZE; i++) {
      const d = this.damagePool[i];
      if (!d.active) continue;
      d.life -= dt;
      const el = d.el;
      if (d.life <= 0) {
        d.active = false;
        d.life = 0;
        if (el) el.style.opacity = '0';
        continue;
      }
      if (el) {
        const bearing = computeDamageIndicatorBearingDeg(
          playerX,
          playerZ,
          playerYaw,
          d.attackerX,
          d.attackerZ
        );
        const opacity = Math.min(1, (d.life / d.maxLife) * 1.15);
        el.style.opacity = opacity.toFixed(2);
        el.style.transform = `rotate(${bearing.toFixed(1)}deg)`;
      }
    }

    // 3. Update peripheral crimson damage / low-HP vignette
    const vigEl = this.vignetteEl;
    if (vigEl) {
      const nextAlpha = computeDamageVignetteOpacity(hp, maxHp, damageFlash, elapsedTime);
      const rounded = Math.round(nextAlpha * 100) * 0.01;
      if (rounded !== this.lastVignetteOpacity) {
        this.lastVignetteOpacity = rounded;
        vigEl.style.opacity = rounded.toFixed(2);
      }
    }
  }

  public updateLastRombieCompass(
    active: boolean,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    targetX: number,
    targetZ: number
  ): void {
    const el = this.compassEl;
    if (!el) return;
    if (!active) {
      if (this.lastCompassVisible) {
        this.lastCompassVisible = false;
        el.style.opacity = '0';
      }
      return;
    }
    if (!this.lastCompassVisible) {
      this.lastCompassVisible = true;
      el.style.opacity = '1';
    }
    const deg = Math.round(
      computeDamageIndicatorBearingDeg(playerX, playerZ, playerYaw, targetX, targetZ)
    );
    if (deg !== this.lastCompassDeg && this.compassArrowEl) {
      this.lastCompassDeg = deg;
      this.compassArrowEl.style.transform = `rotate(${deg}deg)`;
    }
    const distM = Math.round(Math.hypot(targetX - playerX, targetZ - playerZ));
    if (distM !== this.lastCompassDist && this.compassDistEl) {
      this.lastCompassDist = distM;
      this.compassDistEl.textContent = `LAST ROMBIE · ${distM}m`;
    }
  }

  public reset(): void {
    for (let i = 0; i < FLOATING_POINT_POOL_SIZE; i++) {
      this.pointsPool[i].active = false;
      this.pointsPool[i].life = 0;
      if (this.pointsPool[i].el) {
        this.pointsPool[i].el!.style.opacity = '0';
      }
    }
    for (let i = 0; i < RETICLE_HIT_POOL_SIZE; i++) {
      this.reticleHitPool[i].active = false;
      this.reticleHitPool[i].life = 0;
      if (this.reticleHitPool[i].el) {
        this.reticleHitPool[i].el!.style.opacity = '0';
      }
    }
    for (let i = 0; i < DAMAGE_INDICATOR_POOL_SIZE; i++) {
      this.damagePool[i].active = false;
      this.damagePool[i].life = 0;
      if (this.damagePool[i].el) {
        this.damagePool[i].el!.style.opacity = '0';
      }
    }
    this.pointCursor = 0;
    this.reticleHitCursor = 0;
    this.damageCursor = 0;
    this.lastVignetteOpacity = 0;
    if (this.vignetteEl) {
      this.vignetteEl.style.opacity = '0';
    }
    this.lastCompassVisible = false;
    this.lastCompassDeg = -9999;
    this.lastCompassDist = -1;
    if (this.compassEl) {
      this.compassEl.style.opacity = '0';
    }
  }
}
