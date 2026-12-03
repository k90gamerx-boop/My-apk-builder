/**
 * Procedural Web Audio API sound effects for Tabletop 3D Ludo
 */
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensureCtx();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _tone({ freq = 440, endFreq = null, type = 'sine', duration = 0.1, gain = 0.14, delay = 0 }) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  _woodTap(pitch = 320, gain = 0.15, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;

    // Resonant wood body
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch * 1.35, t0);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, t0 + 0.065);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.09);
  }

  playClick() {
    this._woodTap(520, 0.08, 0);
  }

  playDiceShake() {
    // 4 rapid wooden clacks
    const pitches = [280, 340, 310, 390];
    const times = [0.0, 0.07, 0.15, 0.24];
    times.forEach((t, i) => {
      this._woodTap(pitches[i], 0.11, t);
    });
  }

  playDiceLand(isSix = false) {
    this._woodTap(240, 0.18, 0);
    this._woodTap(310, 0.1, 0.08);
    if (isSix) {
      this._tone({ freq: 587.33, type: 'triangle', duration: 0.14, gain: 0.1, delay: 0.06 });
      this._tone({ freq: 880.0, type: 'triangle', duration: 0.22, gain: 0.12, delay: 0.13 });
    }
  }

  playHop(stepIndex = 0) {
    const scale = [392, 440, 493.88, 523.25, 587.33, 659.25];
    const pitch = scale[stepIndex % scale.length];
    this._woodTap(pitch, 0.13, 0);
  }

  playYardExit() {
    this._tone({ freq: 392, endFreq: 523.25, type: 'triangle', duration: 0.14, gain: 0.12, delay: 0 });
    this._tone({ freq: 659.25, type: 'sine', duration: 0.18, gain: 0.1, delay: 0.09 });
  }

  playSafe() {
    this._tone({ freq: 659.25, type: 'sine', duration: 0.16, gain: 0.08, delay: 0 });
    this._tone({ freq: 987.77, type: 'sine', duration: 0.22, gain: 0.08, delay: 0.06 });
  }

  playCapture() {
    this._tone({ freq: 260, endFreq: 75, type: 'sawtooth', duration: 0.22, gain: 0.14, delay: 0 });
    this._woodTap(180, 0.2, 0.02);
    this._tone({ freq: 523.25, type: 'triangle', duration: 0.18, gain: 0.1, delay: 0.14 });
  }

  playHome() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, type: 'triangle', duration: 0.22, gain: 0.11, delay: idx * 0.07 });
    });
  }

  playTripleSix() {
    this._tone({ freq: 340, endFreq: 220, type: 'sawtooth', duration: 0.18, gain: 0.1, delay: 0 });
    this._tone({ freq: 220, endFreq: 130, type: 'sawtooth', duration: 0.26, gain: 0.1, delay: 0.16 });
  }

  playWin() {
    const fanfare = [
      { f: 523.25, d: 0.14, t: 0.0 },
      { f: 659.25, d: 0.14, t: 0.12 },
      { f: 783.99, d: 0.14, t: 0.24 },
      { f: 1046.5, d: 0.45, t: 0.36 },
      { f: 783.99, d: 0.15, t: 0.56 },
      { f: 1046.5, d: 0.55, t: 0.72 },
    ];
    fanfare.forEach((n) => {
      this._tone({ freq: n.f, type: 'triangle', duration: n.d, gain: 0.13, delay: n.t });
    });
  }
}
