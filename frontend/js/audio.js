(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  function computeWindAudioParams(windForce, isShearActive = false) {
    const absWind = Math.abs(windForce || 0);
    const intensity = Math.min(1.25, absWind / 48);
    const shearBoost = isShearActive ? 0.14 : 0;
    const effective = Math.min(1.35, intensity + shearBoost);

    const gain = 0.008 + effective * 0.056;
    const filterFreq = 190 + effective * 490;
    const filterQ = 1.5 + effective * 1.4;
    const playbackRate = 0.84 + Math.min(0.48, effective * 0.38);
    const whistleFreq = 175 + effective * 240;
    const whistleGain = effective > 0.45 ? (effective - 0.45) * 0.022 : 0.0001;

    return {
      intensity,
      gain,
      filterFreq,
      filterQ,
      playbackRate,
      whistleFreq,
      whistleGain,
    };
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.windNodes = null;
    }

    isMuted() {
      return this.muted;
    }

    setMuted(m) {
      this.muted = Boolean(m);
      if (this.muted) {
        this.silenceWind();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) {
        this.silenceWind();
      }
      return this.muted;
    }

    unlock() {
      if (this.muted || typeof window === 'undefined') return null;
      return this.ensureContext();
    }

    ensureContext() {
      if (this.muted || typeof window === 'undefined') return null;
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

    getNoiseBuffer(ctx) {
      if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
        return this.noiseBuffer;
      }
      if (typeof ctx.createBuffer !== 'function') {
        return null;
      }
      const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.18 * white) / 1.18;
        data[i] = Math.max(-1, Math.min(1, white * 0.65 + last * 0.7));
      }
      this.noiseBuffer = buffer;
      return buffer;
    }

    tone(freq, endFreq, duration, type, gainPeak, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        now + duration
      );
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    noiseBurst({
      duration,
      filterType,
      freqStart,
      freqEnd,
      q = 1,
      gainPeak,
      delay = 0,
    }) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const buffer = this.getNoiseBuffer(ctx);
      if (!buffer || typeof ctx.createBiquadFilter !== 'function') return;

      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, now);
      filter.frequency.setValueAtTime(Math.max(25, freqStart), now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(25, freqEnd),
        now + duration
      );

      const gain = ctx.createGain();
      const attack = Math.min(0.04, duration * 0.2);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.03);
    }

    crack(centerFreq, duration, gainPeak, delay = 0) {
      this.noiseBurst({
        duration,
        filterType: 'bandpass',
        freqStart: centerFreq,
        freqEnd: Math.max(240, centerFreq * 0.42),
        q: 2.6,
        gainPeak,
        delay,
      });
      this.tone(
        centerFreq * 0.45,
        95,
        Math.min(0.055, duration),
        'sawtooth',
        gainPeak * 0.35,
        delay
      );
    }

    rumble(freqStart, freqEnd, duration, gainPeak, delay = 0) {
      this.noiseBurst({
        duration,
        filterType: 'lowpass',
        freqStart: freqStart * 3.4,
        freqEnd: Math.max(45, freqEnd * 2.1),
        q: 0.9,
        gainPeak,
        delay,
      });
      this.tone(freqStart, freqEnd, duration, 'triangle', gainPeak * 0.45, delay);
    }

    ensureWindNodes(ctx) {
      if (this.windNodes) return this.windNodes;
      const buffer = this.getNoiseBuffer(ctx);
      if (
        !buffer ||
        typeof ctx.createBufferSource !== 'function' ||
        typeof ctx.createBiquadFilter !== 'function' ||
        typeof ctx.createGain !== 'function'
      ) {
        return null;
      }

      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(220, now);
      filter.Q.setValueAtTime(1.6, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);

      let whistleOsc = null;
      let whistleGain = null;
      if (typeof ctx.createOscillator === 'function') {
        whistleOsc = ctx.createOscillator();
        whistleOsc.type = 'sine';
        whistleOsc.frequency.setValueAtTime(200, now);

        whistleGain = ctx.createGain();
        whistleGain.gain.setValueAtTime(0.0001, now);

        whistleOsc.connect(whistleGain);
        whistleGain.connect(ctx.destination);
        whistleOsc.start(now);
      }

      this.windNodes = {
        src,
        filter,
        gain,
        whistleOsc,
        whistleGain,
      };
      return this.windNodes;
    }

    silenceWind() {
      if (!this.ctx || !this.windNodes) return;
      const now = this.ctx.currentTime;
      const { gain, whistleGain } = this.windNodes;
      if (typeof gain.gain.setTargetAtTime === 'function') {
        gain.gain.setTargetAtTime(0.0001, now, 0.04);
      } else {
        gain.gain.setValueAtTime(0.0001, now);
      }
      if (whistleGain) {
        if (typeof whistleGain.gain.setTargetAtTime === 'function') {
          whistleGain.gain.setTargetAtTime(0.0001, now, 0.04);
        } else {
          whistleGain.gain.setValueAtTime(0.0001, now);
        }
      }
    }

    /**
     * Modulates the continuous alpine wind loop's volume, bandpass cutoff,
     * playback pitch, and high-gust whistle proportional to wind shear force.
     */
    updateWind(windForce, active, isShearActive = false) {
      if (this.muted || !active) {
        this.silenceWind();
        return;
      }
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      const nodes = this.ensureWindNodes(this.ctx);
      if (!nodes) return;

      const params = computeWindAudioParams(windForce, isShearActive);
      const now = this.ctx.currentTime;
      const smooth = 0.08;

      if (typeof nodes.gain.gain.setTargetAtTime === 'function') {
        nodes.gain.gain.setTargetAtTime(params.gain, now, smooth);
        nodes.filter.frequency.setTargetAtTime(params.filterFreq, now, smooth);
        nodes.filter.Q.setTargetAtTime(params.filterQ, now, smooth);
      } else {
        nodes.gain.gain.setValueAtTime(params.gain, now);
        nodes.filter.frequency.setValueAtTime(params.filterFreq, now);
        nodes.filter.Q.setValueAtTime(params.filterQ, now);
      }

      if (nodes.src.playbackRate) {
        if (typeof nodes.src.playbackRate.setTargetAtTime === 'function') {
          nodes.src.playbackRate.setTargetAtTime(params.playbackRate, now, smooth);
        } else {
          nodes.src.playbackRate.setValueAtTime(params.playbackRate, now);
        }
      }

      if (nodes.whistleOsc && nodes.whistleGain) {
        if (typeof nodes.whistleOsc.frequency.setTargetAtTime === 'function') {
          nodes.whistleOsc.frequency.setTargetAtTime(
            params.whistleFreq,
            now,
            smooth
          );
          nodes.whistleGain.gain.setTargetAtTime(
            params.whistleGain,
            now,
            smooth
          );
        } else {
          nodes.whistleOsc.frequency.setValueAtTime(params.whistleFreq, now);
          nodes.whistleGain.gain.setValueAtTime(params.whistleGain, now);
        }
      }
    }

    stopWind() {
      this.silenceWind();
    }

    playCast() {
      const jitter = 0.94 + Math.random() * 0.12;
      this.tone(320 * jitter, 580 * jitter, 0.11, 'triangle', 0.07);
    }

    playHook() {
      const jitter = 0.94 + Math.random() * 0.12;
      this.tone(440 * jitter, 660 * jitter, 0.09, 'sine', 0.09);
    }

    playLock() {
      this.tone(523.25, 523.25, 0.14, 'triangle', 0.1, 0);
      this.tone(659.25, 659.25, 0.16, 'triangle', 0.1, 0.055);
      this.tone(783.99, 1046.5, 0.25, 'sine', 0.11, 0.11);
    }

    playRepel() {
      this.tone(210, 125, 0.18, 'sawtooth', 0.075, 0);
      this.tone(175, 110, 0.18, 'sawtooth', 0.06, 0.06);
    }

    playAvalancheWarning() {
      const jitter = 0.95 + Math.random() * 0.1;
      this.crack(1950 * jitter, 0.075, 0.075, 0);
      this.crack(2550 * jitter, 0.065, 0.06, 0.09);
      this.rumble(58 * jitter, 38, 0.56, 0.11, 0.03);
    }

    /**
     * Crisp metallic wire-tension warning chime when bobbin thread tension
     * exceeds safe shear limits.
     */
    playTensionWarning() {
      this.tone(987.77, 1046.5, 0.11, 'triangle', 0.085, 0);
      this.tone(1318.51, 1396.91, 0.14, 'sine', 0.095, 0.07);
    }

    playCorniceShear() {
      const jitter = 0.95 + Math.random() * 0.1;
      this.crack(1700 * jitter, 0.095, 0.11, 0);
      this.crack(2350 * jitter, 0.07, 0.08, 0.055);
      this.rumble(78 * jitter, 32, 0.52, 0.16, 0.015);
    }

    playShear() {
      this.crack(2150, 0.085, 0.1, 0);
      this.rumble(92, 40, 0.32, 0.13, 0);
      this.tone(310, 95, 0.2, 'square', 0.055, 0.015);
    }

    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.tone(n, n * 1.01, 0.28, 'triangle', 0.095, i * 0.08);
      });
    }

    playDefeat() {
      this.tone(293.66, 220, 0.24, 'triangle', 0.09, 0);
      this.tone(220, 146.83, 0.36, 'sine', 0.09, 0.16);
    }
  }

  CS.computeWindAudioParams = computeWindAudioParams;
  CS.SoundEngine = SoundEngine;
  CS.soundEngine = new SoundEngine();
})();
