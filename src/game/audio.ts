import { WeaponId } from './config';
import { WorldSurfaceKind } from './hitboxes';
import { AUDIO_TUNING } from './tuning';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterVolume: number = AUDIO_TUNING.defaultMasterVolume;
  private noiseBuffer: AudioBuffer | null = null;
  private lastTurretShotTime = -1;
  private lastSurfaceImpactTime = -1;
  private lastBodyHitTime = -1;
  private lastHeadshotTime = -1;
  private lastZombieGroanTime = -1;
  private lastReloadClickTime = -1;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);

      const masterGain = this.ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = AUDIO_TUNING.compressor.threshold;
      compressor.knee.value = AUDIO_TUNING.compressor.knee;
      compressor.ratio.value = AUDIO_TUNING.compressor.ratio;
      compressor.attack.value = AUDIO_TUNING.compressor.attack;
      compressor.release.value = AUDIO_TUNING.compressor.release;

      masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.masterGain = masterGain;
      this.compressor = compressor;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutputBus(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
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

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const gainParam = this.masterGain.gain;
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(gainParam.value, now);
      gainParam.linearRampToValueAtTime(muted ? 0 : this.masterVolume, now + 0.02);
    }
  }

  public setMasterVolume(volume: number): void {
    const clamped = Number.isFinite(volume)
      ? Math.max(0, Math.min(1, volume))
      : AUDIO_TUNING.defaultMasterVolume;
    this.masterVolume = clamped;
    if (!this.muted && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const gainParam = this.masterGain.gain;
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(gainParam.value, now);
      gainParam.linearRampToValueAtTime(clamped, now + 0.015);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public playGunshot(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const out = this.getOutputBus(ctx);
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
    let crackFreq = 2650;
    let crackDur = 0.028;
    let crackGainVal = 0.16;
    let subFreq = 92;
    let subGainVal = 0.18;
    let subDecay = 0.13;
    let mechFreq = 1380;
    let mechGainVal = 0.055;
    let dropBrass = true;

    if (weaponId === 'flintlock') {
      oscType = 'triangle';
      startFreq = 185;
      endFreq = 46;
      oscDur = 0.125;
      oscGainVal = 0.28;
      filterFreq = 1340;
      noiseDur = 0.14;
      noiseGainVal = 0.29;
      crackFreq = 2850;
      crackDur = 0.03;
      crackGainVal = 0.21;
      subFreq = 112;
      subGainVal = 0.24;
      subDecay = 0.14;
      mechFreq = 1580;
      mechGainVal = 0.075;
    } else if (weaponId === 'smg') {
      // Suppressed snappy Corsair SMG
      oscType = 'triangle';
      startFreq = 248;
      endFreq = 62;
      oscDur = 0.062;
      oscGainVal = 0.17;
      filterFreq = 2200;
      filterQ = 1.15;
      noiseDur = 0.064;
      noiseGainVal = 0.18;
      crackFreq = 2600;
      crackDur = 0.024;
      crackGainVal = 0.14;
      subFreq = 112;
      subGainVal = 0.15;
      subDecay = 0.085;
      mechFreq = 1980;
      mechGainVal = 0.065;
    } else if (weaponId === 'rifle') {
      oscType = 'sawtooth';
      startFreq = 205;
      endFreq = 44;
      oscDur = 0.1;
      oscGainVal = 0.24;
      filterFreq = 1750;
      noiseDur = 0.11;
      noiseGainVal = 0.25;
      crackFreq = 2950;
      crackDur = 0.028;
      crackGainVal = 0.19;
      subFreq = 88;
      subGainVal = 0.24;
      subDecay = 0.135;
      mechFreq = 1520;
      mechGainVal = 0.075;
    } else if (weaponId === 'cutlass_carbine') {
      // Crisp high-velocity 3-round burst carbine bark
      oscType = 'sawtooth';
      startFreq = 235;
      endFreq = 54;
      oscDur = 0.078;
      oscGainVal = 0.22;
      filterFreq = 2150;
      filterQ = 1.05;
      noiseDur = 0.082;
      noiseGainVal = 0.22;
      crackFreq = 3250;
      crackDur = 0.024;
      crackGainVal = 0.21;
      subFreq = 98;
      subGainVal = 0.2;
      subDecay = 0.105;
      mechFreq = 1880;
      mechGainVal = 0.075;
    } else if (weaponId === 'shotgun') {
      oscType = 'triangle';
      startFreq = 138;
      endFreq = 30;
      oscDur = 0.22;
      oscGainVal = 0.36;
      filterFreq = 880;
      filterQ = 0.55;
      noiseDur = 0.24;
      noiseGainVal = 0.36;
      crackFreq = 2300;
      crackDur = 0.038;
      crackGainVal = 0.24;
      subFreq = 72;
      subGainVal = 0.38;
      subDecay = 0.185;
      mechFreq = 980;
      mechGainVal = 0.085;
      dropBrass = false;
    } else if (weaponId === 'trench_auto') {
      // Punchy automatic drum shotgun thump
      oscType = 'triangle';
      startFreq = 154;
      endFreq = 34;
      oscDur = 0.165;
      oscGainVal = 0.31;
      filterFreq = 1040;
      filterQ = 0.65;
      noiseDur = 0.175;
      noiseGainVal = 0.32;
      crackFreq = 2420;
      crackDur = 0.032;
      crackGainVal = 0.21;
      subFreq = 78;
      subGainVal = 0.32;
      subDecay = 0.15;
      mechFreq = 1240;
      mechGainVal = 0.09;
      dropBrass = false;
    } else if (weaponId === 'harpoon_rail') {
      // Resonant pneumatic/magnetic rail harpoon discharge
      oscType = 'sawtooth';
      startFreq = 520;
      endFreq = 58;
      oscDur = 0.22;
      oscGainVal = 0.3;
      filterFreq = 2900;
      filterQ = 1.45;
      noiseDur = 0.14;
      noiseGainVal = 0.22;
      crackFreq = 3550;
      crackDur = 0.035;
      crackGainVal = 0.24;
      subFreq = 74;
      subGainVal = 0.34;
      subDecay = 0.17;
      mechFreq = 2450;
      mechGainVal = 0.1;
      dropBrass = false;
    } else if (weaponId === 'lmg') {
      oscType = 'sawtooth';
      startFreq = 178;
      endFreq = 44;
      oscDur = 0.102;
      oscGainVal = 0.24;
      filterFreq = 1480;
      filterQ = 0.78;
      noiseDur = 0.108;
      noiseGainVal = 0.25;
      crackFreq = 2500;
      crackDur = 0.024;
      crackGainVal = 0.16;
      subFreq = 82;
      subGainVal = 0.25;
      subDecay = 0.105;
      mechFreq = 1760;
      mechGainVal = 0.085;
    } else if (weaponId === 'sniper') {
      oscType = 'sawtooth';
      startFreq = 275;
      endFreq = 32;
      oscDur = 0.26;
      oscGainVal = 0.35;
      filterFreq = 2550;
      filterQ = 0.85;
      noiseDur = 0.27;
      noiseGainVal = 0.36;
      crackFreq = 3350;
      crackDur = 0.036;
      crackGainVal = 0.26;
      subFreq = 68;
      subGainVal = 0.4;
      subDecay = 0.19;
      mechFreq = 2280;
      mechGainVal = 0.095;
    } else if (weaponId === 'raygun') {
      oscType = 'sine';
      startFreq = 1140;
      endFreq = 240;
      oscDur = 0.135;
      oscGainVal = 0.23;
      filterFreq = 2850;
      filterQ = 1.6;
      noiseDur = 0.05;
      noiseGainVal = 0.075;
      crackFreq = 3200;
      crackDur = 0.022;
      crackGainVal = 0.06;
      subFreq = 180;
      subGainVal = 0.13;
      subDecay = 0.1;
      mechGainVal = 0;
      dropBrass = false;
    } else if (weaponId === 'lavalauncher') {
      oscType = 'triangle';
      startFreq = 122;
      endFreq = 28;
      oscDur = 0.28;
      oscGainVal = 0.36;
      filterFreq = 640;
      filterQ = 0.5;
      noiseDur = 0.26;
      noiseGainVal = 0.33;
      crackFreq = 2200;
      crackDur = 0.034;
      crackGainVal = 0.14;
      subFreq = 58;
      subGainVal = 0.42;
      subDecay = 0.22;
      mechFreq = 720;
      mechGainVal = 0.07;
      dropBrass = false;
    } else if (weaponId === 'chaingun') {
      oscType = 'sawtooth';
      startFreq = 246;
      endFreq = 62;
      oscDur = 0.058;
      oscGainVal = 0.17;
      filterFreq = 2120;
      filterQ = 0.95;
      noiseDur = 0.054;
      noiseGainVal = 0.19;
      crackFreq = 2750;
      crackDur = 0.022;
      crackGainVal = 0.13;
      subFreq = 100;
      subGainVal = 0.16;
      subDecay = 0.075;
      mechFreq = 2120;
      mechGainVal = 0.075;
    }

    // Layer 1: Punchy CoD-style sub-bass chest thump envelope
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(subFreq * 1.45 * jitter, now);
    subOsc.frequency.exponentialRampToValueAtTime(subFreq * 0.72 * jitter, now + 0.018);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + subDecay);
    subGain.gain.setValueAtTime(subGainVal, now);
    subGain.gain.exponentialRampToValueAtTime(Math.max(0.012, subGainVal * 0.42), now + 0.032);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + subDecay + 0.01);
    subOsc.connect(subGain).connect(out);
    subOsc.start(now);
    subOsc.stop(now + subDecay + 0.02);

    // Layer 2: Punchy mid transient body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(startFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + oscDur);

    oscGain.gain.setValueAtTime(oscGainVal, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + oscDur + 0.015);
    osc.connect(oscGain).connect(out);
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
    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + noiseDur + 0.02);

    // Layer 3b: Crisp high-mid transient crack burst (~2.2-3.4 kHz, 22-38 ms)
    if (crackGainVal > 0) {
      const crack = ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(crackFreq * jitter, now);
      crackFilter.Q.value = 1.6;
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(crackGainVal, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);
      crack.connect(crackFilter).connect(crackGain).connect(out);
      crack.start(now);
      crack.stop(now + crackDur + 0.012);
    }

    // Layer 4: Mechanical action / bolt receiver clack
    if (mechGainVal > 0) {
      const mech = ctx.createOscillator();
      const mGain = ctx.createGain();
      mech.type = 'square';
      mech.frequency.setValueAtTime(mechFreq * jitter, now + 0.006);
      mech.frequency.exponentialRampToValueAtTime(mechFreq * 0.42, now + 0.032);
      mGain.gain.setValueAtTime(mechGainVal, now + 0.006);
      mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      mech.connect(mGain).connect(out);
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
        rackOsc.frequency.setValueAtTime(i === 0 ? 460 : 660, t);
        rackOsc.frequency.exponentialRampToValueAtTime(i === 0 ? 195 : 290, t + 0.04);
        rackGain.gain.setValueAtTime(0.085, t);
        rackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
        rackOsc.connect(rackGain).connect(out);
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
      ping.connect(pingGain).connect(out);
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
      tail.connect(tailFilter).connect(tailGain).connect(out);
      tail.start(now + 0.02);
      tail.stop(now + tailDur + 0.02);

      // Supersonic high-velocity ballistic whip for Kraken Sniper Rifle
      if (weaponId === 'sniper') {
        const whip = ctx.createOscillator();
        const whipGain = ctx.createGain();
        whip.type = 'sawtooth';
        whip.frequency.setValueAtTime(3250 * jitter, now + 0.014);
        whip.frequency.exponentialRampToValueAtTime(620, now + 0.095);
        whipGain.gain.setValueAtTime(0.075, now + 0.014);
        whipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        whip.connect(whipGain).connect(out);
        whip.start(now + 0.014);
        whip.stop(now + 0.11);
      }
    }
  }

  public playTurretShot(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    if (now >= this.lastTurretShotTime && now - this.lastTurretShotTime < AUDIO_TUNING.cooldownS.turretShot) {
      return;
    }
    this.lastTurretShotTime = now;

    const out = this.getOutputBus(ctx);
    const jitter = 0.94 + Math.random() * 0.12;

    // Soft punchy mechanical pop (triangle transient)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(240 * jitter, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(84, now + 0.05);
    bodyGain.gain.setValueAtTime(0.08, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.056);
    bodyOsc.connect(bodyGain).connect(out);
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
    noise.connect(filter).connect(nGain).connect(out);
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
    tickOsc.connect(tickGain).connect(out);
    tickOsc.start(now);
    tickOsc.stop(now + 0.028);
  }

  public playMeleeSlash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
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

    noise.connect(filter).connect(gain).connect(out);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  public playMeleeHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    // Heavy cutlass impact thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(out);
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
    ring.connect(ringGain).connect(out);
    ring.start(now);
    ring.stop(now + 0.1);
  }

  public playDoorToggle(opening: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 130 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 210 : 95, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playDoorAutoLatch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    // Soft pneumatic close thud + crisp mechanical latch click
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(68, now + 0.09);
    tGain.gain.setValueAtTime(0.11, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thud.connect(tGain).connect(out);
    thud.start(now);
    thud.stop(now + 0.11);

    const latch = ctx.createOscillator();
    const lGain = ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(780, now + 0.045);
    latch.frequency.exponentialRampToValueAtTime(420, now + 0.075);
    lGain.gain.setValueAtTime(0.055, now + 0.045);
    lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    latch.connect(lGain).connect(out);
    latch.start(now + 0.045);
    latch.stop(now + 0.085);
  }

  public playPlankSnap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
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
    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + 0.13);

    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(210 * jitter, now);
    thud.frequency.exponentialRampToValueAtTime(62, now + 0.09);
    tGain.gain.setValueAtTime(0.18, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thud.connect(tGain).connect(out);
    thud.start(now);
    thud.stop(now + 0.11);
  }

  public playPlankRepair(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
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
    thud.connect(tGain).connect(out);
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
    tap.connect(tapGain).connect(out);
    tap.start(now + 0.01);
    tap.stop(now + 0.075);
  }

  public playReloadClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastReloadClickTime && now - this.lastReloadClickTime < AUDIO_TUNING.cooldownS.reloadClick) {
      return;
    }
    this.lastReloadClickTime = now;

    const out = this.getOutputBus(ctx);
    const stages: readonly [number, number, number][] = [
      [0, 660, 260],
      [0.13, 980, 380],
    ];
    for (let i = 0; i < stages.length; i++) {
      const [offset, fStart, fEnd] = stages[i];
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.026);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.035);

      if (this.noiseBuffer) {
        const tick = ctx.createBufferSource();
        tick.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(i === 0 ? 2450 : 3100, t);
        filter.Q.value = 2.4;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.075, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.016);
        tick.connect(filter).connect(nGain).connect(out);
        tick.start(t);
        tick.stop(t + 0.022);
      }
    }
  }

  public playHeadshotDing(streakLevel = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastHeadshotTime && now - this.lastHeadshotTime < AUDIO_TUNING.cooldownS.headshot) {
      return;
    }
    this.lastHeadshotTime = now;

    const out = this.getOutputBus(ctx);
    const pitchScale = 1 + Math.min(6, Math.max(0, streakLevel)) * 0.055;

    // Bright metallic skull ping + harmonic overtone + bone-crunch burst
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1560 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(2180 * pitchScale, now + 0.045);
    gain.gain.setValueAtTime(0.19, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.185);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.195);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(2650 * pitchScale, now + 0.004);
    overtone.frequency.exponentialRampToValueAtTime(3300 * pitchScale, now + 0.052);
    oGain.gain.setValueAtTime(0.095, now + 0.004);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    overtone.connect(oGain).connect(out);
    overtone.start(now + 0.004);
    overtone.stop(now + 0.14);

    if (this.noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1850 * pitchScale, now);
      filter.Q.value = 1.9;
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.13, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      crunch.connect(filter).connect(cGain).connect(out);
      crunch.start(now);
      crunch.stop(now + 0.048);
    }
  }

  public playKillConfirm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(195, now);
    thump.frequency.exponentialRampToValueAtTime(68, now + 0.04);
    tGain.gain.setValueAtTime(0.12, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    thump.connect(tGain).connect(out);
    thump.start(now);
    thump.stop(now + 0.05);

    const tick = ctx.createOscillator();
    const kGain = ctx.createGain();
    tick.type = 'sine';
    tick.frequency.setValueAtTime(1280, now);
    tick.frequency.exponentialRampToValueAtTime(920, now + 0.032);
    kGain.gain.setValueAtTime(0.085, now);
    kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    tick.connect(kGain).connect(out);
    tick.start(now);
    tick.stop(now + 0.042);
  }

  public playBodyHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastBodyHitTime && now - this.lastBodyHitTime < AUDIO_TUNING.cooldownS.bodyHit) {
      return;
    }
    this.lastBodyHitTime = now;

    const out = this.getOutputBus(ctx);

    // Crisp CoD-style high-clarity hitmarker noise click (~2400 Hz, 24 ms)
    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.Q.value = 2.0;
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.14, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
      click.connect(filter).connect(cGain).connect(out);
      click.start(now);
      click.stop(now + 0.03);
    }

    // Tight 720 -> 280 Hz triangle hitmarker tick
    const tick = ctx.createOscillator();
    const tGain = ctx.createGain();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(720, now);
    tick.frequency.exponentialRampToValueAtTime(280, now + 0.026);
    tGain.gain.setValueAtTime(0.11, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    tick.connect(tGain).connect(out);
    tick.start(now);
    tick.stop(now + 0.034);

    // Subtle low chest impact thump
    const thump = ctx.createOscillator();
    const lGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(145, now);
    thump.frequency.exponentialRampToValueAtTime(56, now + 0.052);
    lGain.gain.setValueAtTime(0.095, now);
    lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.056);
    thump.connect(lGain).connect(out);
    thump.start(now);
    thump.stop(now + 0.062);
  }

  public playSurfaceImpact(surface: WorldSurfaceKind): void {
    if (surface === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastSurfaceImpactTime && now - this.lastSurfaceImpactTime < AUDIO_TUNING.cooldownS.surfaceImpact) {
      return;
    }
    this.lastSurfaceImpactTime = now;

    const out = this.getOutputBus(ctx);
    const jitter = 0.92 + Math.random() * 0.16;
    if (surface === 'metal') {
      const ping = ctx.createOscillator();
      const gain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2600 * jitter, now);
      ping.frequency.exponentialRampToValueAtTime(1780, now + 0.075);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      ping.connect(gain).connect(out);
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
      knock.connect(gain).connect(out);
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
      chip.connect(filter).connect(gain).connect(out);
      chip.start(now);
      chip.stop(now + 0.05);
    }
  }

  public playFoghornRoundStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(32.7 * 1.02, now);
    sub.frequency.linearRampToValueAtTime(32.7 * 0.96, now + 1.15);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.11, now + 0.2);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    sub.connect(subGain).connect(out);
    sub.start(now);
    sub.stop(now + 1.3);

    const freqs = [65.4, 98.0];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 1.03, now);
      osc.frequency.linearRampToValueAtTime(f * 0.96, now + 1.15);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(410, now);
      filter.frequency.linearRampToValueAtTime(270, now + 1.15);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

      osc.connect(filter).connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 1.3);
    }
  }

  public playPurchase(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    [784, 1046.5, 1318.5].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.125, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playPerkPurchase(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain).connect(out);
      osc.start(start);
      osc.stop(start + 0.26);

      if (i === notes.length - 1) {
        const shimmer = ctx.createOscillator();
        const sGain = ctx.createGain();
        shimmer.type = 'sine';
        shimmer.frequency.setValueAtTime(notes[i] * 2, start);
        sGain.gain.setValueAtTime(0.045, start);
        sGain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        shimmer.connect(sGain).connect(out);
        shimmer.start(start);
        shimmer.stop(start + 0.3);
      }
    }
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playRombieWindup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastZombieGroanTime && now - this.lastZombieGroanTime < AUDIO_TUNING.cooldownS.zombieGroan) {
      return;
    }
    this.lastZombieGroanTime = now;

    const out = this.getOutputBus(ctx);
    const jitter = 0.86 + Math.random() * 0.28;

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(380 * jitter, now);
    formant.frequency.linearRampToValueAtTime(660 * jitter, now + 0.19);
    formant.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    formant.connect(gain).connect(out);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(86 * jitter, now);
    oscA.frequency.linearRampToValueAtTime(132 * jitter, now + 0.19);
    oscA.connect(formant);
    oscA.start(now);
    oscA.stop(now + 0.23);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(91 * jitter, now);
    oscB.frequency.linearRampToValueAtTime(141 * jitter, now + 0.19);
    oscB.connect(formant);
    oscB.start(now);
    oscB.stop(now + 0.23);

    if (this.noiseBuffer) {
      const rasp = ctx.createBufferSource();
      rasp.buffer = this.noiseBuffer;
      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'bandpass';
      rFilter.frequency.setValueAtTime(760 * jitter, now);
      rFilter.Q.value = 1.8;
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.035, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      rasp.connect(rFilter).connect(rGain).connect(out);
      rasp.start(now);
      rasp.stop(now + 0.18);
    }
  }

  public playZombieHurt(isHeadshot = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastZombieGroanTime && now - this.lastZombieGroanTime < AUDIO_TUNING.cooldownS.zombieGroan) {
      return;
    }
    this.lastZombieGroanTime = now;

    const out = this.getOutputBus(ctx);
    const jitter = 0.84 + Math.random() * 0.32;
    const dur = isHeadshot ? 0.13 : 0.16;

    const osc = ctx.createOscillator();
    const formant = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime((isHeadshot ? 195 : 152) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(74 * jitter, now + dur);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime((isHeadshot ? 920 : 650) * jitter, now);
    formant.frequency.exponentialRampToValueAtTime(340 * jitter, now + dur);
    formant.Q.value = 2.0;

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(formant).connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.015);

    if (this.noiseBuffer) {
      const rasp = ctx.createBufferSource();
      rasp.buffer = this.noiseBuffer;
      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'bandpass';
      rFilter.frequency.setValueAtTime((isHeadshot ? 1250 : 880) * jitter, now);
      rFilter.Q.value = 1.7;
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.055, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.8);
      rasp.connect(rFilter).connect(rGain).connect(out);
      rasp.start(now);
      rasp.stop(now + dur * 0.85 + 0.01);
    }
  }

  public playZombieDeath(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now >= this.lastZombieGroanTime && now - this.lastZombieGroanTime < AUDIO_TUNING.cooldownS.zombieGroan) {
      return;
    }
    this.lastZombieGroanTime = now;

    const out = this.getOutputBus(ctx);
    const jitter = 0.88 + Math.random() * 0.24;

    // Descending guttural groan
    const osc = ctx.createOscillator();
    const formant = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(138 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(42 * jitter, now + 0.34);

    formant.type = 'lowpass';
    formant.frequency.setValueAtTime(580 * jitter, now);
    formant.frequency.exponentialRampToValueAtTime(190, now + 0.34);
    formant.Q.value = 2.4;

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(formant).connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.38);

    // Subtle breathy rattle tail
    if (this.noiseBuffer) {
      const rattle = ctx.createBufferSource();
      rattle.buffer = this.noiseBuffer;
      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'bandpass';
      rFilter.frequency.setValueAtTime(860 * jitter, now + 0.02);
      rFilter.frequency.exponentialRampToValueAtTime(300, now + 0.28);
      rFilter.Q.value = 2.0;
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.06, now + 0.02);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      rattle.connect(rFilter).connect(rGain).connect(out);
      rattle.start(now + 0.02);
      rattle.stop(now + 0.31);
    }
  }

  public playDoorOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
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
      osc.connect(gain).connect(out);
      osc.start(start);
      osc.stop(start + 0.18);
    }
  }

  public playDeny(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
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
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  public playMysteryBoxJingle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const melody = [392, 466.16, 523.25, 622.25, 783.99, 622.25, 783.99, 932.33];
    for (let i = 0; i < melody.length; i++) {
      const t = now + i * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(melody[i], t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.21);

      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(melody[i] * 2, t);
      sGain.gain.setValueAtTime(0.035, t);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      shimmer.connect(sGain).connect(out);
      shimmer.start(t);
      shimmer.stop(t + 0.16);
    }
  }

  public playPinPull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.055);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playClaymoreClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 1150 : 1480, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.04);
    }
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.36);
    oscGain.gain.setValueAtTime(0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(oscGain).connect(out);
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
    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + 0.4);
  }

  public playHoldBreath(entering: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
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

    noise.connect(filter).connect(gain).connect(out);
    noise.start(now);
    noise.stop(now + 0.28);
  }

  public playBoltCycle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    // 2-stage metallic bolt lift/pull + forward chamber/lock
    const stages: readonly [number, number, number, number][] = [
      [0.2, 760, 340, 0.075],
      [0.34, 510, 230, 0.085],
      [0.54, 590, 920, 0.08],
      [0.66, 880, 440, 0.08],
    ];
    for (let i = 0; i < stages.length; i++) {
      const [offset, fStart, fEnd, vol] = stages[i];
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.036);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.044);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.05);

      if (this.noiseBuffer && (i === 1 || i === 3)) {
        const snap = ctx.createBufferSource();
        snap.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(i === 1 ? 2350 : 2850, t);
        filter.Q.value = 2.2;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.06, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
        snap.connect(filter).connect(nGain).connect(out);
        snap.start(t);
        snap.stop(t + 0.026);
      }
    }
  }

  public playLowAmmoTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2680, now + 0.015);
    osc.frequency.exponentialRampToValueAtTime(1780, now + 0.056);
    gain.gain.setValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(gain).connect(out);
    osc.start(now + 0.015);
    osc.stop(now + 0.068);

    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(3650, now + 0.015);
    ping.frequency.exponentialRampToValueAtTime(2450, now + 0.045);
    pGain.gain.setValueAtTime(0.045, now + 0.015);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    ping.connect(pGain).connect(out);
    ping.start(now + 0.015);
    ping.stop(now + 0.055);
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.024);
    gain.gain.setValueAtTime(0.115, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.034);

    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2900, now);
      filter.Q.value = 2.5;
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.08, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);
      click.connect(filter).connect(cGain).connect(out);
      click.start(now);
      click.stop(now + 0.022);
    }
  }

  public playMagSeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.05);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.065);

    const click = ctx.createOscillator();
    const cGain = ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1120, now + 0.018);
    click.frequency.exponentialRampToValueAtTime(580, now + 0.045);
    cGain.gain.setValueAtTime(0.08, now + 0.018);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    click.connect(cGain).connect(out);
    click.start(now + 0.018);
    click.stop(now + 0.055);

    if (this.noiseBuffer) {
      const clack = ctx.createBufferSource();
      clack.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now + 0.018);
      filter.Q.value = 2.1;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.075, now + 0.018);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      clack.connect(filter).connect(nGain).connect(out);
      clack.start(now + 0.018);
      clack.stop(now + 0.042);
    }
  }

  public playWeaponSwap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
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
    noise.connect(filter).connect(gain).connect(out);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  public playRiotShieldHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    // Heavy dull metallic shield impact thud + short steel ring
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(165, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    thudGain.gain.setValueAtTime(0.16, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    thud.connect(thudGain).connect(out);
    thud.start(now);
    thud.stop(now + 0.1);

    const clank = ctx.createOscillator();
    const clankGain = ctx.createGain();
    clank.type = 'square';
    clank.frequency.setValueAtTime(620, now);
    clank.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    clankGain.gain.setValueAtTime(0.06, now);
    clankGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    clank.connect(clankGain).connect(out);
    clank.start(now);
    clank.stop(now + 0.055);
  }

  public playRiotArmBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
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
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playRiotShieldBash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutputBus(ctx);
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
    thud.connect(tGain).connect(out);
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
    plate.connect(pGain).connect(out);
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
    burst.connect(filter).connect(bGain).connect(out);
    burst.start(now);
    burst.stop(now + 0.09);
  }

  public playPowerUpChime(kind: 'max_ammo' | 'double_points' | 'insta_kill' | 'carpenter'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const notes =
      kind === 'insta_kill'
        ? [523.25, 659.25, 987.77]
        : kind === 'double_points'
        ? [587.33, 739.99, 1174.66]
        : kind === 'carpenter'
        ? [440, 554.37, 880]
        : [523.25, 659.25, 1046.5];

    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  public playOverdriveActivate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(220, now + 0.22);
    sGain.gain.setValueAtTime(0.16, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(sGain).connect(out);
    sub.start(now);
    sub.stop(now + 0.36);

    const chord = [440, 554.37, 659.25, 880];
    for (let i = 0; i < chord.length; i++) {
      const t = now + i * 0.035;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(chord[i], t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    }
  }

  public playStreakChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputBus(ctx);
    const now = ctx.currentTime;

    const freqs = [784, 1174.66];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }

  public dispose(): void {
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore disconnect errors during teardown
      }
      this.masterGain = null;
    }
    if (this.compressor) {
      try {
        this.compressor.disconnect();
      } catch {
        // Ignore disconnect errors during teardown
      }
      this.compressor = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.lastTurretShotTime = -1;
    this.lastSurfaceImpactTime = -1;
    this.lastBodyHitTime = -1;
    this.lastHeadshotTime = -1;
    this.lastZombieGroanTime = -1;
    this.lastReloadClickTime = -1;
  }
}
