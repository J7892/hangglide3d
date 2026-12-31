// Web Audio Synthesizer: SID-inspired cues + 3D spatial thermal whoosh & continuous wind rush

class FlightAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.unlocked = false;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  ensureContext() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without AudioSession API
    }

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.28;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer();
    }

    // Handle both 'suspended' and iOS/iPadOS WebKit's 'interrupted' state
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }

    // One-shot silent buffer unlock for iPadOS / iOS Safari WebKit
    if (!this.unlocked) {
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // Retry on next gesture
      }
    }
    return true;
  }

  createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2.0;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let hold = 0;
    for (let i = 0; i < length; i++) {
      if (i % 3 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    return buffer;
  }

  updateWindRush() {
    // Ambient wind rush disabled
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
    if (muted) {
      this.stopTitleMusic();
    }
  }

  playTone(freq, duration, type = 'square', volume = 0.25, delay = 0, slideTo = null) {
    if (this.muted || !this.ensureContext()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise(duration, filterFreq = 900, volume = 0.3, delay = 0, filterType = 'bandpass') {
    if (this.muted || !this.ensureContext() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playTurn() {
    this.playNoise(0.07, 1100, 0.14, 0, 'bandpass');
    this.playTone(260, 0.06, 'triangle', 0.1, 0, 190);
  }

  playThermalWhoosh(pan = 0, distRatio = 0.7) {
    if (this.muted || !this.ensureContext() || !this.noiseBuffer) return;
    if (distRatio <= 0.05) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.5, now);
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1250, now + 0.55);
    filter.frequency.exponentialRampToValueAtTime(340, now + 1.05);

    const gain = this.ctx.createGain();
    const peakVol = 0.05 + distRatio * 0.24;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakVol, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);

    src.connect(filter);
    filter.connect(gain);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, pan)), now);
      gain.connect(panner);
      panner.connect(this.master);
    } else {
      gain.connect(this.master);
    }

    src.start(now);
    src.stop(now + 1.15);
  }

  playThermalLift(combo = 1) {
    const base = 330 + Math.min(combo, 6) * 45;
    this.playTone(base, 0.08, 'square', 0.13, 0);
    this.playTone(base * 1.25, 0.08, 'square', 0.13, 0.05);
    this.playTone(base * 1.5, 0.11, 'square', 0.14, 0.1);
  }

  // In 3D, vy > 0 is CLIMBING (high fast beeps); vy < 0 is SINKING (low slow beeps)
  playVarioBeep(vy) {
    if (vy > 1.0) {
      const climb = Math.min(1, (vy - 1.0) / 14);
      const freq = 760 + climb * 580;
      this.playTone(freq, 0.055, 'square', 0.12, 0);
    } else if (vy < -1.5) {
      const sink = Math.min(1, (-vy - 1.5) / 14);
      const freq = 260 - sink * 85;
      this.playTone(freq, 0.085, 'triangle', 0.14, 0);
    }
  }

  playStaticTick(chargeRatio) {
    const freq = 700 + chargeRatio * 1400;
    this.playNoise(0.045, freq, 0.1 + chargeRatio * 0.12, 0, 'highpass');
    this.playTone(140 + chargeRatio * 220, 0.04, 'sawtooth', 0.08, 0);
  }

  playLightningStrike() {
    this.playTone(980, 0.09, 'sawtooth', 0.35, 0, 120);
    this.playNoise(0.18, 2200, 0.55, 0, 'highpass');
    this.playNoise(0.85, 220, 0.65, 0.06, 'lowpass');
    this.playTone(95, 0.55, 'sawtooth', 0.28, 0.06, 32);
  }

  playCrash() {
    // Ground thud + aluminum frame clatter (no explosion)
    this.playNoise(0.22, 420, 0.34, 0, 'lowpass');
    this.playTone(135, 0.16, 'triangle', 0.22, 0, 52);
    this.playTone(320, 0.08, 'square', 0.09, 0.07, 180);
  }

  playSplash() {
    // Water splashdown
    this.playNoise(0.45, 780, 0.35, 0, 'bandpass');
    this.playTone(210, 0.18, 'sine', 0.18, 0, 75);
  }

  playFootstep(intensity = 0.6) {
    const v = Math.max(0.2, Math.min(1, intensity));
    this.playNoise(0.055, 480 + v * 220, 0.06 + v * 0.07, 0, 'bandpass');
    this.playTone(92 + v * 28, 0.045, 'triangle', 0.04 + v * 0.04, 0, 48);
  }

  playGoalFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.14, 'square', 0.2, idx * 0.09);
      this.playTone(n * 0.5, 0.14, 'triangle', 0.18, idx * 0.09);
    });
    this.playTone(1046.5, 0.38, 'square', 0.22, 0.36);
  }

  playChargeFanfare() {
    // Classic ballpark organ "Charge!" fanfare (G4 - C5 - E5 - G5 ... E5 - G5!)
    if (this.muted || !this.ensureContext()) return;
    const seq = [
      { f: 392.0, t: 0.0, d: 0.12 },   // G4
      { f: 523.25, t: 0.13, d: 0.12 }, // C5
      { f: 659.25, t: 0.26, d: 0.12 }, // E5
      { f: 783.99, t: 0.39, d: 0.26 }, // G5 (hold)
      { f: 659.25, t: 0.67, d: 0.11 }, // E5
      { f: 783.99, t: 0.8, d: 0.58 },  // G5! (big hold)
    ];
    for (const n of seq) {
      // Layered Hammond-style ballpark organ harmonics (fundamental + 2nd + 3rd)
      this.playTone(n.f, n.d, 'triangle', 0.22, n.t);
      this.playTone(n.f * 2, n.d, 'sine', 0.11, n.t);
      this.playTone(n.f * 3, n.d * 0.85, 'sine', 0.055, n.t);
      this.playTone(n.f * 0.5, n.d, 'sine', 0.1, n.t);
    }
  }

  startTitleMusic() {
    if (this.muted || this.musicTimer || !this.ensureContext()) return;
    // Modern airy soaring soundtrack: warm filtered pad chords + delicate sky chimes
    const chords = [
      { bass: 130.81, pad: [261.63, 329.63, 392.0, 493.88, 587.33], chime: [783.99, 987.77, 1174.66] }, // Cmaj9
      { bass: 110.0, pad: [220.0, 261.63, 329.63, 392.0, 493.88], chime: [659.25, 783.99, 987.77] }, // Am9
      { bass: 87.31, pad: [174.61, 261.63, 329.63, 392.0, 440.0], chime: [659.25, 880.0, 1046.5] }, // Fmaj9
      { bass: 98.0, pad: [196.0, 261.63, 329.63, 392.0, 440.0], chime: [587.33, 783.99, 987.77] }, // G6sus4
    ];

    this.musicStep = 0;

    const playPadChord = () => {
      if (this.muted || !this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      const chord = chords[this.musicStep % chords.length];
      const now = this.ctx.currentTime + 0.02;
      const dur = 3.4;

      // Low-pass filter for warm, silky modern pad tone
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.linearRampToValueAtTime(1150, now + dur * 0.45);
      filter.frequency.linearRampToValueAtTime(520, now + dur);

      const chordGain = this.ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.16, now + 0.9);
      chordGain.gain.setValueAtTime(0.14, now + dur - 1.0);
      chordGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      filter.connect(chordGain);
      chordGain.connect(this.master);

      // Warm sub-bass root
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(chord.bass, now);
      sub.connect(filter);
      sub.start(now);
      sub.stop(now + dur + 0.05);

      // Soft slightly-detuned pad voices
      chord.pad.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((idx - 2) * 4.5, now);
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + dur + 0.05);
      });

      // Gentle sunlit sky chimes drifting over the pad
      chord.chime.forEach((freq, idx) => {
        const t = now + 0.45 + idx * 0.85;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 1.4);
      });

      this.musicStep++;
    };

    playPadChord();
    this.musicTimer = window.setInterval(playPadChord, 3100);
  }

  stopTitleMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const sidAudio = new FlightAudio();
