export class SoundEngine {
          ctx                      = null;
          musicTimer                = null;
          musicStep = 0;

         muted = false;
         masterVolume = 0.85;
         sfxVolume = 0.9;
         musicVolume = 0.35;
         sfxEnabled = true;
         musicEnabled = true;
         vibrationEnabled = true;

          ensureContext()                      {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window                                                           )
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

         unlock()       {
    const ctx = this.ensureContext();
    if (ctx && this.musicEnabled && this.musicTimer === null) {
      this.startAmbientLoop();
    }
  }

         vibrate(pattern                   )       {
    if (!this.vibrationEnabled || typeof navigator === 'undefined') return;
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore browser vibration restrictions
      }
    }
  }

         syncSettings(opts   
                         
                      
                        
                        
                          
                              
   )       {
    this.masterVolume = opts.masterVolume;
    this.sfxVolume = opts.sfxVolume;
    this.musicVolume = opts.musicVolume;
    this.sfxEnabled = opts.sfxEnabled;
    this.musicEnabled = opts.musicEnabled;
    this.vibrationEnabled = opts.vibrationEnabled;

    if (!this.musicEnabled || this.muted) {
      this.stopAmbientLoop();
    } else if (this.ctx && this.musicTimer === null) {
      this.startAmbientLoop();
    }
  }

          getSfxScale()         {
    if (this.muted || !this.sfxEnabled) return 0;
    return this.masterVolume * this.sfxVolume;
  }

          startAmbientLoop()       {
    if (typeof window === 'undefined' || this.musicTimer !== null) return;
    const chordProgression = [
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const vol = this.masterVolume * this.musicVolume * 0.045;
      if (vol <= 0.002) return;
      const chord = chordProgression[this.musicStep % chordProgression.length];
      this.musicStep++;
      const now = this.ctx.currentTime;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.65);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 2.9);
      }
    }, 3100);
  }

         stopAmbientLoop()       {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

         playUiClick()       {
    const scale = this.getSfxScale();
    if (scale <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
    gain.gain.setValueAtTime(0.08 * scale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

         playCoinHit(impulse        , isStriker         )       {
    const scale = this.getSfxScale();
    if (scale <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainVal = Math.min(0.45, Math.max(0.03, impulse / 120)) * scale;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = isStriker ? 920 : 1180;
    osc.frequency.setValueAtTime(baseFreq + Math.min(450, impulse * 2.4), now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    if (impulse > 38 && isStriker) {
      this.vibrate(14);
    }
  }

         playWallHit(impulse        )       {
    const scale = this.getSfxScale();
    if (scale <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainVal = Math.min(0.38, Math.max(0.025, impulse / 140)) * scale;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.075);

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

         playPocketDrop(isQueen         )       {
    const scale = this.getSfxScale();
    if (scale <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);

    gain.gain.setValueAtTime(0.32 * scale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    this.vibrate(isQueen ? [25, 40, 40] : 22);

    if (isQueen) {
      this.playChime([523.25, 659.25, 783.99, 1046.5], 0.07);
    }
  }

         playComboFanfare()       {
    this.playChime([440, 554.37, 659.25, 880], 0.055);
  }

         playWinFanfare()       {
    this.vibrate([30, 50, 60]);
    this.playChime([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.085);
  }

          playChime(freqs          , stepSec        )       {
    const scale = this.getSfxScale();
    if (scale <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    freqs.forEach((f, idx) => {
      const start = now + idx * stepSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14 * scale, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }
}
