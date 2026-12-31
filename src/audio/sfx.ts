import type { AttackVfxStyle, GeneralPowerDef, SceneMood } from '../data/types';

export type AmbienceMode = 'off' | 'roster' | 'battle';
export type TacticalAlertKind = 'boss' | 'reinforcement' | 'wave' | 'roe';

export class SfxEngine {
  private ctx: AudioContext | null = null;
  private lastPlayed: Record<string, number> = {};
  private _muted = false;
  private pageVisible = true;

  private desiredAmbience: { mode: AmbienceMode; mood: SceneMood } = { mode: 'off', mood: 'dusk' };
  private ambienceGain: GainNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceLfo: OscillatorNode | null = null;
  private ambienceLfoGain: GainNode | null = null;

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
    this.syncAmbienceGain();
  }

  isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  setPageVisible(visible: boolean): void {
    this.pageVisible = visible;
    this.syncAmbienceGain();
  }

  unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && typeof p.then === 'function') {
          void p.then(() => this.ensureAmbienceNodes());
        }
      }
      this.ensureAmbienceNodes();
      this.syncAmbienceGain();
    } catch {
      // Audio unavailable in some sandboxes
    }
  }

  setAmbience(mode: AmbienceMode, mood: SceneMood = 'dusk'): void {
    this.desiredAmbience = { mode, mood };
    this.ensureAmbienceNodes();
    this.syncAmbienceGain();
  }

  private ensureAmbienceNodes(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.ambienceSource) return;

    const dur = 2.0;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.8));
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;

    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 55;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;

    lfo.connect(lfoGain).connect(filter.frequency);
    src.connect(filter).connect(gain).connect(this.ctx.destination);

    src.start();
    lfo.start();

    this.ambienceSource = src;
    this.ambienceFilter = filter;
    this.ambienceLfo = lfo;
    this.ambienceLfoGain = lfoGain;
    this.ambienceGain = gain;
  }

  private syncAmbienceGain(): void {
    if (!this.ctx || !this.ambienceGain || !this.ambienceFilter) return;
    const { mode, mood } = this.desiredAmbience;
    const now = this.ctx.currentTime;

    const active = !this._muted && this.pageVisible && mode !== 'off' && this.ctx.state === 'running';
    const targetGain = !active ? 0.0001 : mode === 'battle' ? 0.022 : 0.01;
    const targetFreq =
      mode === 'roster'
        ? 160
        : mood === 'storm'
          ? 380
          : mood === 'fog'
            ? 240
            : mood === 'night'
              ? 210
              : 280;

    this.ambienceFilter.frequency.setValueAtTime(targetFreq, now);
    this.ambienceGain.gain.setValueAtTime(targetGain, now);
  }

  dispose(): void {
    try {
      this.ambienceSource?.stop();
      this.ambienceSource?.disconnect();
      this.ambienceLfo?.stop();
      this.ambienceLfo?.disconnect();
      this.ambienceLfoGain?.disconnect();
      this.ambienceFilter?.disconnect();
      this.ambienceGain?.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    this.ambienceSource = null;
    this.ambienceLfo = null;
    this.ambienceLfoGain = null;
    this.ambienceFilter = null;
    this.ambienceGain = null;
  }

  private ensure(channel?: string, minIntervalMs = 55): AudioContext | null {
    if (this._muted || !this.pageVisible || !this.ctx || this.ctx.state !== 'running') return null;
    if (channel) {
      const nowMs = performance.now();
      const last = this.lastPlayed[channel];
      if (last !== undefined && nowMs - last < minIntervalMs) return null;
      this.lastPlayed[channel] = nowMs;
    }
    return this.ctx;
  }

  private spawnNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    dur: number,
    filterType: BiquadFilterType,
    freq: number,
    vol: number,
    decayExp = 1.2,
  ): void {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decayExp);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(startTime);
  }

  playClick(): void {
    const ctx = this.ensure('click', 35);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.06);
  }

  playAttack(style?: AttackVfxStyle, isSpecial = false): void {
    switch (style) {
      case 'rail_sniper':
        this.playSniper(isSpecial);
        return;
      case 'arc_lightning':
        this.playLightning(isSpecial);
        return;
      case 'thermite_mortar':
      case 'flashbang':
        this.playExplosion(isSpecial);
        return;
      case 'shield_slam':
      case 'phalanx_dome':
        this.playShield();
        return;
      case 'repair_beam':
        this.playHeal();
        return;
      case 'cyber_slash':
        this.playSlash();
        return;
      default:
        this.playShot(style === 'enemy_heavy' || isSpecial);
    }
  }

  playShot(heavy = false): void {
    const ctx = this.ensure(heavy ? 'shot_heavy' : 'shot', 55);
    if (!ctx) return;
    this.spawnNoiseBurst(
      ctx,
      ctx.currentTime,
      heavy ? 0.13 : 0.065,
      'bandpass',
      heavy ? 420 : 1150,
      heavy ? 0.12 : 0.065,
      1.0,
    );
  }

  playSniper(isSpecial = false): void {
    const ctx = this.ensure('sniper', 70);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isSpecial ? 1400 : 1100, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.18);
    gain.gain.setValueAtTime(isSpecial ? 0.11 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playLightning(isSpecial = false): void {
    const ctx = this.ensure('lightning', 75);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isSpecial ? 780 : 620, now);
    osc.frequency.setValueAtTime(1140, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playExplosion(isSpecial = false): void {
    const ctx = this.ensure('explosion', 80);
    if (!ctx) return;
    this.spawnNoiseBurst(
      ctx,
      ctx.currentTime,
      isSpecial ? 0.28 : 0.18,
      'lowpass',
      340,
      isSpecial ? 0.15 : 0.1,
      1.4,
    );
  }

  playShield(): void {
    const ctx = this.ensure('shield', 80);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playHeal(): void {
    const ctx = this.ensure('heal', 90);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playSlash(): void {
    const ctx = this.ensure('slash', 65);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playLevelUp(): void {
    const ctx = this.ensure('levelup', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);
      gain.gain.setValueAtTime(0.075, now + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.075 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.24);
    });
  }

  playForge(): void {
    const ctx = this.ensure('forge', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1320].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.04, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.2);
    });
  }

  playA10(): void {
    const ctx = this.ensure('a10', 150);
    if (!ctx) return;
    this.synthA10(ctx, 1.0);
  }

  playEmp(): void {
    const ctx = this.ensure('emp', 150);
    if (!ctx) return;
    this.synthEmp(ctx, 1.0);
  }

  private synthA10(ctx: AudioContext, pitchMult: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92 * pitchMult, now);
    osc.frequency.linearRampToValueAtTime(68 * pitchMult, now + 0.85);
    lfo.frequency.setValueAtTime(42, now);
    lfoGain.gain.value = 0.08;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 1.0);
    lfo.stop(now + 1.0);
    this.spawnNoiseBurst(ctx, now + 0.08, 0.55, 'bandpass', 680 * pitchMult, 0.06, 1.3);
  }

  private synthEmp(ctx: AudioContext, pitchMult: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(80 * pitchMult, now + 0.48);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.52);
    this.spawnNoiseBurst(ctx, now, 0.2, 'bandpass', 1400 * pitchMult, 0.06, 1.5);
  }

  playGeneralPower(vfxType: GeneralPowerDef['vfxType'], isAlly: boolean): void {
    const channel = `power_${isAlly ? 'a' : 'e'}_${vfxType}`;
    const ctx = this.ensure(channel, 140);
    if (!ctx) return;

    const now = ctx.currentTime;
    const pm = isAlly ? 1.0 : 0.86;

    switch (vfxType) {
      case 'recon': {
        [1320, 1760].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f * pm, now + idx * 0.11);
          gain.gain.setValueAtTime(0.075, now + idx * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.22);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + idx * 0.11);
          osc.stop(now + idx * 0.11 + 0.24);
        });
        return;
      }
      case 'a10':
        this.synthA10(ctx, pm);
        return;
      case 'carpet': {
        [0, 0.13, 0.26].forEach((off) => {
          this.spawnNoiseBurst(ctx, now + off, 0.26, 'lowpass', 300 * pm, 0.13, 1.3);
        });
        return;
      }
      case 'false_intel': {
        [720, 480, 960, 390].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(f * pm, now + idx * 0.055);
          gain.gain.setValueAtTime(0.04, now + idx * 0.055);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.06);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + idx * 0.055);
          osc.stop(now + idx * 0.055 + 0.07);
        });
        return;
      }
      case 'blackout': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(980 * pm, now);
        osc.frequency.exponentialRampToValueAtTime(65 * pm, now + 0.55);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.6);
        this.spawnNoiseBurst(ctx, now + 0.05, 0.22, 'lowpass', 180, 0.1, 1.4);
        return;
      }
      case 'ghost_drop': {
        this.spawnNoiseBurst(ctx, now, 0.34, 'highpass', 1200 * pm, 0.07, 1.5);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1040 * pm, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(520 * pm, now + 0.34);
        gain.gain.setValueAtTime(0.08, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + 0.18);
        osc.stop(now + 0.38);
        return;
      }
      case 'supply_drop': {
        this.spawnNoiseBurst(ctx, now, 0.18, 'lowpass', 220, 0.11, 1.5);
        [293.66, 369.99, 440].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f * pm, now + 0.08 + idx * 0.05);
          gain.gain.setValueAtTime(0.06, now + 0.08 + idx * 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26 + idx * 0.05);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + 0.08 + idx * 0.05);
          osc.stop(now + 0.28 + idx * 0.05);
        });
        return;
      }
      case 'concussion': {
        this.spawnNoiseBurst(ctx, now, 0.32, 'lowpass', 260 * pm, 0.14, 1.3);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2200 * pm, now + 0.04);
        gain.gain.setValueAtTime(0.025, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + 0.04);
        osc.stop(now + 0.44);
        return;
      }
      case 'rocket_barrage': {
        [0, 0.09, 0.18, 0.27].forEach((off) => {
          this.spawnNoiseBurst(ctx, now + off, 0.14, 'bandpass', 920 * pm, 0.08, 1.1);
        });
        this.spawnNoiseBurst(ctx, now + 0.25, 0.34, 'lowpass', 320 * pm, 0.14, 1.4);
        return;
      }
      case 'overclock': {
        [520, 680, 880, 1180].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f * pm, now + idx * 0.055);
          gain.gain.setValueAtTime(0.065, now + idx * 0.055);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + idx * 0.055);
          osc.stop(now + idx * 0.055 + 0.16);
        });
        return;
      }
      case 'emp_pulse':
        this.synthEmp(ctx, pm);
        return;
      case 'drone_swarm': {
        [240, 265].forEach((f) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * pm, now);
          osc.frequency.linearRampToValueAtTime(f * 1.45 * pm, now + 0.36);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.4);
        });
        this.spawnNoiseBurst(ctx, now + 0.15, 0.22, 'bandpass', 1250 * pm, 0.07, 1.3);
        return;
      }
    }
  }

  playAlert(kind: TacticalAlertKind): void {
    const ctx = this.ensure(`alert_${kind}`, 250);
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'boss') {
      [0, 0.24].forEach((off) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(185, now + off);
        osc.frequency.linearRampToValueAtTime(155, now + off + 0.18);
        gain.gain.setValueAtTime(0.065, now + off);
        gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + off);
        osc.stop(now + off + 0.21);
      });
      return;
    }

    if (kind === 'reinforcement') {
      [0, 0.13].forEach((off) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(740, now + off);
        gain.gain.setValueAtTime(0.045, now + off);
        gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.08);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + off);
        osc.stop(now + off + 0.09);
      });
      return;
    }

    if (kind === 'wave') {
      [440, 660].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.09);
        gain.gain.setValueAtTime(0.06, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.16);
      });
      return;
    }

    // 'roe'
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.22);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playOutcome(won: boolean): void {
    const ctx = this.ensure('outcome', 200);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = won ? [440, 554.37, 659.25] : [260, 220, 174.6];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.08, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.26);
    });
  }
}
