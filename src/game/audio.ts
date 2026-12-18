import { WeaponId } from './config';
import { WorldSurfaceKind } from './hitboxes';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastTurretShotTime = 0;
  private lastSurfaceImpactTime = 0;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playGunshot(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // ±6% pitch jitter so rapid fire sounds organic
    const jitter = 0.94 + Math.random() * 0.12;

    let oscType: OscillatorType = 'sawtooth';
    let startFreq = 215;
    let endFreq = 42;
    let oscDur = 0.09;
    let oscGainVal = 0.19;
    let filterFreq = 1850;
    let filterQ = 0.8;
    let noiseDur = 0.085;
    let noiseGainVal = 0.21;
    let subFreq = 92;
    let subGainVal = 0.16;
    let mechFreq = 1380;
    let mechGainVal = 0.055;
    let dropBrass = true;

    if (weaponId === 'flintlock') {
      oscType = 'triangle';
      startFreq = 175;
      oscDur = 0.13;
      oscGainVal = 0.27;
      filterFreq = 1280;
      noiseDur = 0.145;
      noiseGainVal = 0.29;
      subFreq = 104;
      subGainVal = 0.2;
      mechFreq = 1520;
      mechGainVal = 0.065;
    } else if (weaponId === 'smg') {
      // Suppressed snappy Corsair SMG
      oscType = 'triangle';
      startFreq = 240;
      endFreq = 58;
      oscDur = 0.068;
      oscGainVal = 0.16;
      filterFreq = 2150;
      filterQ = 1.15;
      noiseDur = 0.068;
      noiseGainVal = 0.18;
      subFreq = 110;
      subGainVal = 0.13;
      mechFreq = 1950;
      mechGainVal = 0.06;
    } else if (weaponId === 'rifle') {
      oscType = 'sawtooth';
      startFreq = 195;
      oscDur = 0.105;
      oscGainVal = 0.23;
      filterFreq = 1680;
      noiseDur = 0.115;
      noiseGainVal = 0.25;
      subFreq = 86;
      subGainVal = 0.22;
      mechFreq = 1480;
      mechGainVal = 0.07;
    } else if (weaponId === 'shotgun') {
      oscType = 'triangle';
      startFreq = 135;
      endFreq = 30;
      oscDur = 0.23;
      oscGainVal = 0.36;
      filterFreq = 880;
      filterQ = 0.55;
      noiseDur = 0.25;
      noiseGainVal = 0.36;
      subFreq = 72;
      subGainVal = 0.34;
      mechFreq = 980;
      mechGainVal = 0.08;
      dropBrass = false;
    } else if (weaponId === 'lmg') {
      oscType = 'sawtooth';
      startFreq = 172;
      endFreq = 40;
      oscDur = 0.115;
      oscGainVal = 0.24;
      filterFreq = 1420;
      filterQ = 0.72;
      noiseDur = 0.12;
      noiseGainVal = 0.27;
      subFreq = 80;
      subGainVal = 0.25;
      mechFreq = 1720;
      mechGainVal = 0.085;
    } else if (weaponId === 'sniper') {
      oscType = 'sawtooth';
      startFreq = 265;
      endFreq = 32;
      oscDur = 0.28;
      oscGainVal = 0.35;
      filterFreq = 2500;
      filterQ = 0.85;
      noiseDur = 0.28;
      noiseGainVal = 0.36;
      subFreq = 68;
      subGainVal = 0.36;
      mechFreq = 2250;
      mechGainVal = 0.09;
    } else if (weaponId === 'raygun') {
      oscType = 'sine';
      startFreq = 1120;
      endFreq = 240;
      oscDur = 0.14;
      oscGainVal = 0.22;
      filterFreq = 2800;
      filterQ = 1.6;
      noiseDur = 0.055;
      noiseGainVal = 0.08;
      subFreq = 180;
      subGainVal = 0.12;
      mechGainVal = 0;
      dropBrass = false;
    } else if (weaponId === 'lavalauncher') {
      oscType = 'triangle';
      startFreq = 125;
      endFreq = 30;
      oscDur = 0.28;
      oscGainVal = 0.36;
      filterFreq = 650;
      filterQ = 0.5;
      noiseDur = 0.26;
      noiseGainVal = 0.34;
      subFreq = 62;
      subGainVal = 0.36;
      mechFreq = 720;
      mechGainVal = 0.07;
      dropBrass = false;
    } else if (weaponId === 'chaingun') {
      oscType = 'sawtooth';
      startFreq = 240;
      endFreq = 58;
      oscDur = 0.065;
      oscGainVal = 0.17;
      filterFreq = 2050;
      filterQ = 0.9;
      noiseDur = 0.06;
      noiseGainVal = 0.2;
      subFreq = 98;
      subGainVal = 0.15;
      mechFreq = 2100;
      mechGainVal = 0.07;
    }

    // Layer 1: Low-end sub-bass chest thump
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(subFreq * jitter, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + Math.min(0.18, oscDur + 0.04));
    subGain.gain.setValueAtTime(subGainVal, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.19, oscDur + 0.05));
    subOsc.connect(subGain).connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + Math.min(0.2, oscDur + 0.06));

    // Layer 2: Punchy mid transient body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(startFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + oscDur);

    oscGain.gain.setValueAtTime(oscGainVal, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + oscDur + 0.015);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + oscDur + 0.025);

    // Layer 3: Bandpass propellant crack / muzzle blast
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq * jitter, now);
    filter.Q.value = filterQ;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(noiseGainVal, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + noiseDur + 0.02);

    // Layer 4: Mechanical action / bolt receiver clack
    if (mechGainVal > 0) {
      const mech = ctx.createOscillator();
      const mGain = ctx.createGain();
      mech.type = 'square';
      mech.frequency.setValueAtTime(mechFreq * jitter, now + 0.006);
      mech.frequency.exponentialRampToValueAtTime(mechFreq * 0.42, now + 0.032);
      mGain.gain.setValueAtTime(mechGainVal, now + 0.006);
      mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      mech.connect(mGain).connect(ctx.destination);
      mech.start(now + 0.006);
      mech.stop(now + 0.04);
    }

    // Layer 5: Metallic shell-rack pump sound following Blunderbuss Shotgun blast
    if (weaponId === 'shotgun') {
      const rackOffsets = [0.23, 0.33];
      for (let i = 0; i < rackOffsets.length; i++) {
        const t = now + rackOffsets[i];
        const rackOsc = ctx.createOscillator();
        const rackGain = ctx.createGain();
        rackOsc.type = 'square';
        rackOsc.frequency.setValueAtTime(i === 0 ? 440 : 620, t);
        rackOsc.frequency.exponentialRampToValueAtTime(i === 0 ? 190 : 280, t + 0.04);
        rackGain.gain.setValueAtTime(0.075, t);
        rackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
        rackOsc.connect(rackGain).connect(ctx.destination);
        rackOsc.start(t);
        rackOsc.stop(t + 0.055);
      }
    }

    // Layer 6: Subtle brass shell-casing drop ping on cobblestones (sparse on high-RPM guns)
    if (dropBrass && (weaponId !== 'chaingun' || Math.random() < 0.35)) {
      const dropT = now + 0.31 + Math.random() * 0.1;
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime((3400 + Math.random() * 900) * jitter, dropT);
      ping.frequency.exponentialRampToValueAtTime(2400, dropT + 0.045);
      pingGain.gain.setValueAtTime(0.022, dropT);
      pingGain.gain.exponentialRampToValueAtTime(0.001, dropT + 0.05);
      ping.connect(pingGain).connect(ctx.destination);
      ping.start(dropT);
      ping.stop(dropT + 0.055);
    }

    // Layer 7: Subtle courtyard acoustic tail reflection & supersonic crack (skip rapid chaingun to save voices)
    if (weaponId !== 'chaingun') {
      const isHeavyTail =
        weaponId === 'sniper' ||
        weaponId === 'shotgun' ||
        weaponId === 'lavalauncher' ||
        weaponId === 'flintlock';
      const tailDur =
        weaponId === 'sniper'
          ? 0.28
          : weaponId === 'shotgun' || weaponId === 'lavalauncher'
          ? 0.24
          : weaponId === 'flintlock'
          ? 0.2
          : 0.15;
      const tailGainVal =
        weaponId === 'smg' || weaponId === 'raygun' ? 0.028 : isHeavyTail ? 0.055 : 0.038;

      const tail = ctx.createBufferSource();
      tail.buffer = this.noiseBuffer;
      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'bandpass';
      tailFilter.frequency.setValueAtTime(
        weaponId === 'raygun' ? 1450 : weaponId === 'smg' ? 980 : 640 * jitter,
        now + 0.025
      );
      tailFilter.frequency.exponentialRampToValueAtTime(240, now + tailDur);
      tailFilter.Q.value = 0.85;

      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.001, now + 0.02);
      tailGain.gain.linearRampToValueAtTime(tailGainVal, now + 0.045);
      tailGain.gain.exponentialRampToValueAtTime(0.001, now + tailDur);
      tail.connect(tailFilter).connect(tailGain).connect(ctx.destination);
      tail.start(now + 0.02);
      tail.stop(now + tailDur + 0.02);

      // Supersonic high-velocity ballistic whip for Kraken Sniper Rifle
      if (weaponId === 'sniper') {
        const whip = ctx.createOscillator();
        const whipGain = ctx.createGain();
        whip.type = 'sawtooth';
        whip.frequency.setValueAtTime(3200 * jitter, now + 0.014);
        whip.frequency.exponentialRampToValueAtTime(620, now + 0.095);
        whipGain.gain.setValueAtTime(0.065, now + 0.014);
        whipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        whip.connect(whipGain).connect(ctx.destination);
        whip.start(now + 0.014);
        whip.stop(now + 0.11);
      }
    }
  }

  public playTurretShot(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    if (now >= this.lastTurretShotTime && now - this.lastTurretShotTime < 0.065) {
      return;
    }
    this.lastTurretShotTime = now;

    const jitter = 0.94 + Math.random() * 0.12;

    // Soft punchy mechanical pop (triangle transient)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(240 * jitter, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(84, now + 0.05);
    bodyGain.gain.setValueAtTime(0.08, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.056);
    bodyOsc.connect(bodyGain).connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.06);

    // Compact filtered burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650 * jitter, now);
    filter.Q.value = 2.0;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.05, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.038);

    // Crisp mechanical brass sear tick
    const tickOsc = ctx.createOscillator();
    const tickGain = ctx.createGain();
    tickOsc.type = 'square';
    tickOsc.frequency.setValueAtTime(940 * jitter, now);
    tickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.02);
    tickGain.gain.setValueAtTime(0.028, now);
    tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
    tickOsc.connect(tickGain).connect(ctx.destination);
    tickOsc.start(now);
    tickOsc.stop(now + 0.028);
  }

  public playMeleeSlash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  public playMeleeHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy cutlass impact thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    // Steel bite accent
    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(920, now);
    ring.frequency.exponentialRampToValueAtTime(520, now + 0.08);
    ringGain.gain.setValueAtTime(0.11, now);
    ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    ring.connect(ringGain).connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.1);
  }

  public playDoorToggle(opening: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 130 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 210 : 95, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playDoorAutoLatch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft pneumatic close thud + crisp mechanical latch click
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(68, now + 0.09);
    tGain.gain.setValueAtTime(0.11, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thud.connect(tGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.11);

    const latch = ctx.createOscillator();
    const lGain = ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(780, now + 0.045);
    latch.frequency.exponentialRampToValueAtTime(420, now + 0.075);
    lGain.gain.setValueAtTime(0.055, now + 0.045);
    lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    latch.connect(lGain).connect(ctx.destination);
    latch.start(now + 0.045);
    latch.stop(now + 0.085);
  }

  public playPlankSnap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980 * jitter, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.11);
    filter.Q.value = 1.8;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.13);

    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(210 * jitter, now);
    thud.frequency.exponentialRampToValueAtTime(62, now + 0.09);
    tGain.gain.setValueAtTime(0.18, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thud.connect(tGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.11);
  }

  public playPlankRepair(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.95 + Math.random() * 0.1;

    // Wood board thunk
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(175 * jitter, now);
    thud.frequency.exponentialRampToValueAtTime(78, now + 0.085);
    tGain.gain.setValueAtTime(0.22, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    thud.connect(tGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.1);

    // Hammer-to-nail metallic tap
    const tap = ctx.createOscillator();
    const tapGain = ctx.createGain();
    tap.type = 'sine';
    tap.frequency.setValueAtTime(1180 * jitter, now + 0.01);
    tap.frequency.exponentialRampToValueAtTime(640, now + 0.06);
    tapGain.gain.setValueAtTime(0.09, now + 0.01);
    tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    tap.connect(tapGain).connect(ctx.destination);
    tap.start(now + 0.01);
    tap.stop(now + 0.075);
  }

  public playReloadClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [0, 0.14].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 780, now + offset);
      osc.frequency.exponentialRampToValueAtTime(220, now + offset + 0.045);
      gain.gain.setValueAtTime(0.09, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    });
  }

  public playHeadshotDing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Dual-harmonic crisp skull ping + brief crunch accent
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(2020, now + 0.045);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(2220, now + 0.005);
    overtone.frequency.exponentialRampToValueAtTime(2950, now + 0.05);
    oGain.gain.setValueAtTime(0.08, now + 0.005);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    overtone.connect(oGain).connect(ctx.destination);
    overtone.start(now + 0.005);
    overtone.stop(now + 0.13);

    if (this.noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650, now);
      filter.Q.value = 1.8;
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.11, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      crunch.connect(filter).connect(cGain).connect(ctx.destination);
      crunch.start(now);
      crunch.stop(now + 0.05);
    }
  }

  public playBodyHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.062);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);

    const snap = ctx.createOscillator();
    const sGain = ctx.createGain();
    snap.type = 'square';
    snap.frequency.setValueAtTime(680, now);
    snap.frequency.exponentialRampToValueAtTime(240, now + 0.025);
    sGain.gain.setValueAtTime(0.035, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    snap.connect(sGain).connect(ctx.destination);
    snap.start(now);
    snap.stop(now + 0.032);
  }

  public playSurfaceImpact(surface: WorldSurfaceKind): void {
    if (surface === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastSurfaceImpactTime && now - this.lastSurfaceImpactTime < 0.035) {
      return;
    }
    this.lastSurfaceImpactTime = now;

    const jitter = 0.92 + Math.random() * 0.16;
    if (surface === 'metal') {
      const ping = ctx.createOscillator();
      const gain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2600 * jitter, now);
      ping.frequency.exponentialRampToValueAtTime(1780, now + 0.075);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      ping.connect(gain).connect(ctx.destination);
      ping.start(now);
      ping.stop(now + 0.09);
      return;
    }

    if (surface === 'wood') {
      const knock = ctx.createOscillator();
      const gain = ctx.createGain();
      knock.type = 'triangle';
      knock.frequency.setValueAtTime(235 * jitter, now);
      knock.frequency.exponentialRampToValueAtTime(90, now + 0.055);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      knock.connect(gain).connect(ctx.destination);
      knock.start(now);
      knock.stop(now + 0.068);
      return;
    }

    if (this.noiseBuffer) {
      const chip = ctx.createBufferSource();
      chip.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 * jitter, now);
      filter.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      chip.connect(filter).connect(gain).connect(ctx.destination);
      chip.start(now);
      chip.stop(now + 0.05);
    }
  }

  public playFoghornRoundStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [65.4, 98.0];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 1.03, now);
      osc.frequency.linearRampToValueAtTime(f * 0.96, now + 1.15);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.3);
    }
  }

  public playPurchase(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [784, 1046.5, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      gain.gain.setValueAtTime(0.12, now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.15);
    });
  }

  public playPerkPurchase(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    }
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playRombieWindup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(135, now + 0.18);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playDoorOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [196, 261.6, 392];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    }
  }

  public playDeny(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [168, 122];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freqs[i], t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  public playMysteryBoxJingle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [392, 466.16, 523.25, 622.25, 783.99, 622.25, 783.99, 932.33];
    for (let i = 0; i < melody.length; i++) {
      const t = now + i * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(melody[i], t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  public playPinPull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.055);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playClaymoreClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 1150 : 1480, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.04);
    }
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.36);
    oscGain.gain.setValueAtTime(0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.35);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.36, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.4);
  }

  public playHoldBreath(entering: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(entering ? 320 : 480, now);
    filter.frequency.exponentialRampToValueAtTime(entering ? 190 : 240, now + 0.24);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(entering ? 0.095 : 0.08, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.28);
  }

  public playBoltCycle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 2-stage metallic bolt lift/pull + forward chamber/lock
    const stages: readonly [number, number, number, number][] = [
      [0.2, 680, 340, 0.07],
      [0.34, 460, 220, 0.085],
      [0.54, 540, 820, 0.08],
      [0.66, 780, 420, 0.075],
    ];
    for (let i = 0; i < stages.length; i++) {
      const [offset, fStart, fEnd, vol] = stages[i];
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.045);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.06);
    }
  }

  public playLowAmmoTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2480, now + 0.015);
    osc.frequency.exponentialRampToValueAtTime(1650, now + 0.065);
    gain.gain.setValueAtTime(0.085, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + 0.015);
    osc.stop(now + 0.075);
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.028);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  }

  public playMagSeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.055);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);

    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(940, now + 0.02);
    click.frequency.exponentialRampToValueAtTime(520, now + 0.05);
    cGain.gain.setValueAtTime(0.07, now + 0.02);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    click.connect(cGain).connect(ctx.destination);
    click.start(now + 0.02);
    click.stop(now + 0.06);
  }

  public playWeaponSwap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.linearRampToValueAtTime(1450, now + 0.12);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  public playRiotShieldHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy dull metallic shield impact thud + short steel ring
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(165, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    thudGain.gain.setValueAtTime(0.16, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.1);

    const clank = ctx.createOscillator();
    const clankGain = ctx.createGain();
    clank.type = 'square';
    clank.frequency.setValueAtTime(620, now);
    clank.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    clankGain.gain.setValueAtTime(0.06, now);
    clankGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    clank.connect(clankGain).connect(ctx.destination);
    clank.start(now);
    clank.stop(now + 0.055);
  }

  public playRiotArmBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rapid 3-pulse rising arming beep over ~0.32s before detonation
    const freqs = [880, 1175, 1568];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playRiotShieldBash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    // Heavy metallic shield-slam body thud
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(148 * jitter, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    tGain.gain.setValueAtTime(0.28, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    thud.connect(tGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.16);

    // Steel plate clang overtone
    const plate = ctx.createOscillator();
    const pGain = ctx.createGain();
    plate.type = 'square';
    plate.frequency.setValueAtTime(420 * jitter, now);
    plate.frequency.exponentialRampToValueAtTime(195, now + 0.09);
    pGain.gain.setValueAtTime(0.095, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    plate.connect(pGain).connect(ctx.destination);
    plate.start(now);
    plate.stop(now + 0.11);

    // Short filtered impact punch burst
    const burst = ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920 * jitter, now);
    filter.Q.value = 1.4;
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.16, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    burst.connect(filter).connect(bGain).connect(ctx.destination);
    burst.start(now);
    burst.stop(now + 0.09);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
