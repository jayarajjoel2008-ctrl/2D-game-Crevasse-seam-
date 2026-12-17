(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  function computeWindAudioParams(
    windForce,
    isShearActive = false,
    threadTension = 0
  ) {
    const absWind = Math.abs(windForce || 0);
    const intensity = Math.min(1.25, absWind / 48);
    const tension = Math.max(0, Math.min(1.35, threadTension || 0));
    const shearBoost = isShearActive ? 0.14 : 0;
    const effective = Math.min(
      1.45,
      intensity + shearBoost + tension * 0.24
    );

    const howlPitchShift =
      1 + intensity * 0.42 + tension * 0.28 + (isShearActive ? 0.12 : 0);
    const gain = 0.008 + effective * 0.056;
    const filterFreq = Math.min(1400, (185 + effective * 480) * (0.9 + howlPitchShift * 0.14));
    const filterQ = 1.5 + intensity * 1.3 + tension * 1.85;
    const playbackRate = 0.84 + Math.min(0.64, intensity * 0.38 + tension * 0.24);
    const whistleFreq = 165 * howlPitchShift + effective * 125;
    const whistleGain = effective > 0.38 ? (effective - 0.38) * 0.024 : 0.0001;
    const lfoRate = 0.24 + intensity * 0.38 + tension * 0.22;
    const lfoDepth = 18 + intensity * 46 + tension * 34;

    return {
      intensity,
      tension,
      howlPitchShift,
      gain,
      filterFreq,
      filterQ,
      playbackRate,
      whistleFreq,
      whistleGain,
      lfoRate,
      lfoDepth,
    };
  }

  function computeIceReverbParams(windForce, threadTension = 0) {
    const absWind = Math.abs(windForce || 0);
    const gustFactor = Math.min(1.25, absWind / 48);
    const tensionFactor = Math.max(0, Math.min(1.35, threadTension || 0));
    const energy = Math.min(1.45, gustFactor * 0.65 + tensionFactor * 0.78);

    return {
      gustFactor,
      tensionFactor,
      energy,
      wetGain: 0.14 + energy * 0.34,
      reverbFilterFreq: 950 + energy * 2350,
      reverbFilterQ: 0.8 + tensionFactor * 1.9,
      crackPitchShift: 1 + gustFactor * 0.18 + tensionFactor * 0.28,
    };
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.iceReverbBuffer = null;
      this.muted = false;
      this.windNodes = null;
      this.iceReverbNodes = null;
      this.lastWindForce = 0;
      this.lastTension = 0;
      this.lastShearActive = false;
      this.nextStressCrackTime = 0;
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

    getIceReverbBuffer(ctx) {
      if (this.iceReverbBuffer && this.iceReverbBuffer.sampleRate === ctx.sampleRate) {
        return this.iceReverbBuffer;
      }
      if (typeof ctx.createBuffer !== 'function') {
        return null;
      }
      const duration = 1.35;
      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          const t = i / ctx.sampleRate;
          const decay = Math.exp(-t * 3.1);
          const reflection = i < Math.floor(ctx.sampleRate * 0.08) && i % 420 < 4 ? 1.4 : 1;
          data[i] = (Math.random() * 2 - 1) * decay * reflection * 0.55;
        }
      }
      this.iceReverbBuffer = buffer;
      return buffer;
    }

    ensureIceReverbBus(ctx) {
      if (this.iceReverbNodes) return this.iceReverbNodes;
      if (
        typeof ctx.createBiquadFilter !== 'function' ||
        typeof ctx.createGain !== 'function'
      ) {
        return null;
      }

      const now = ctx.currentTime;
      const input = ctx.createGain();
      input.gain.setValueAtTime(1, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.setValueAtTime(1.1, now);

      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.2, now);

      let processor = null;
      if (typeof ctx.createConvolver === 'function') {
        const convolver = ctx.createConvolver();
        const ir = this.getIceReverbBuffer(ctx);
        if (ir) convolver.buffer = ir;
        input.connect(convolver);
        convolver.connect(filter);
        processor = convolver;
      } else if (typeof ctx.createDelay === 'function') {
        const delay = ctx.createDelay(1.0);
        delay.delayTime.setValueAtTime(0.095, now);
        const fb = ctx.createGain();
        fb.gain.setValueAtTime(0.32, now);
        input.connect(delay);
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(filter);
        processor = delay;
      } else {
        input.connect(filter);
      }

      filter.connect(wetGain);
      wetGain.connect(ctx.destination);

      this.iceReverbNodes = {
        input,
        processor,
        filter,
        wetGain,
      };
      return this.iceReverbNodes;
    }

    updateIceReverb(windForce = this.lastWindForce, threadTension = this.lastTension) {
      if (!this.ctx) return null;
      const bus = this.ensureIceReverbBus(this.ctx);
      if (!bus) return null;

      const reverbParams = computeIceReverbParams(windForce, threadTension);
      const now = this.ctx.currentTime;
      const smooth = 0.08;
      if (typeof bus.filter.frequency.setTargetAtTime === 'function') {
        bus.filter.frequency.setTargetAtTime(reverbParams.reverbFilterFreq, now, smooth);
        bus.filter.Q.setTargetAtTime(reverbParams.reverbFilterQ, now, smooth);
        bus.wetGain.gain.setTargetAtTime(reverbParams.wetGain, now, smooth);
      } else {
        bus.filter.frequency.setValueAtTime(reverbParams.reverbFilterFreq, now);
        bus.filter.Q.setValueAtTime(reverbParams.reverbFilterQ, now);
        bus.wetGain.gain.setValueAtTime(reverbParams.wetGain, now);
      }
      return reverbParams;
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
      reverbSend = 0,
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
      if (reverbSend > 0) {
        const bus = this.ensureIceReverbBus(ctx);
        if (bus) {
          this.updateIceReverb(this.lastWindForce, this.lastTension);
          const sendGain = ctx.createGain();
          sendGain.gain.setValueAtTime(reverbSend, now);
          gain.connect(sendGain);
          sendGain.connect(bus.input);
        }
      }
      src.start(now);
      src.stop(now + duration + 0.03);
    }

    crack(centerFreq, duration, gainPeak, delay = 0) {
      const reverbParams = computeIceReverbParams(
        this.lastWindForce,
        this.lastTension
      );
      const shiftedFreq = centerFreq * reverbParams.crackPitchShift;
      const crackQ = 2.6 + reverbParams.tensionFactor * 1.4;
      const reverbSend = 0.45 + reverbParams.energy * 0.35;
      this.noiseBurst({
        duration,
        filterType: 'bandpass',
        freqStart: shiftedFreq,
        freqEnd: Math.max(260, shiftedFreq * 0.42),
        q: crackQ,
        gainPeak,
        delay,
        reverbSend,
      });
      this.tone(
        shiftedFreq * 0.45,
        95,
        Math.min(0.055, duration),
        'sawtooth',
        gainPeak * 0.35,
        delay
      );
    }

    rumble(freqStart, freqEnd, duration, gainPeak, delay = 0) {
      const reverbParams = computeIceReverbParams(
        this.lastWindForce,
        this.lastTension
      );
      this.noiseBurst({
        duration,
        filterType: 'lowpass',
        freqStart: freqStart * 3.4,
        freqEnd: Math.max(45, freqEnd * 2.1),
        q: 0.9,
        gainPeak,
        delay,
        reverbSend: 0.28 + reverbParams.gustFactor * 0.2,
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
      let howlLfo = null;
      let howlLfoGain = null;
      if (typeof ctx.createOscillator === 'function') {
        whistleOsc = ctx.createOscillator();
        whistleOsc.type = 'sine';
        whistleOsc.frequency.setValueAtTime(200, now);

        whistleGain = ctx.createGain();
        whistleGain.gain.setValueAtTime(0.0001, now);

        whistleOsc.connect(whistleGain);
        whistleGain.connect(ctx.destination);
        whistleOsc.start(now);

        howlLfo = ctx.createOscillator();
        howlLfo.type = 'sine';
        howlLfo.frequency.setValueAtTime(0.32, now);

        howlLfoGain = ctx.createGain();
        howlLfoGain.gain.setValueAtTime(24, now);

        howlLfo.connect(howlLfoGain);
        howlLfoGain.connect(filter.frequency);
        howlLfoGain.connect(whistleOsc.frequency);
        howlLfo.start(now);
      }

      this.windNodes = {
        src,
        filter,
        gain,
        whistleOsc,
        whistleGain,
        howlLfo,
        howlLfoGain,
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
     * Modulates the continuous alpine wind loop, howling pitch shifts,
     * and dynamic cracking-ice reverb filter proportional to wind shear and tension.
     */
    updateWind(
      windForce,
      active,
      isShearActive = false,
      threadTension = 0
    ) {
      this.lastWindForce = windForce || 0;
      this.lastTension = threadTension || 0;
      this.lastShearActive = Boolean(isShearActive);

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

      const params = computeWindAudioParams(
        windForce,
        isShearActive,
        threadTension
      );
      this.updateIceReverb(windForce, threadTension);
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

      if (nodes.howlLfo && nodes.howlLfoGain) {
        if (typeof nodes.howlLfo.frequency.setTargetAtTime === 'function') {
          nodes.howlLfo.frequency.setTargetAtTime(params.lfoRate, now, smooth);
          nodes.howlLfoGain.gain.setTargetAtTime(params.lfoDepth, now, smooth);
        } else {
          nodes.howlLfo.frequency.setValueAtTime(params.lfoRate, now);
          nodes.howlLfoGain.gain.setValueAtTime(params.lfoDepth, now);
        }
      }

      // Trigger subtle ice stress micro-cracks through the cavern reverb when gusts/tension spike
      if (this.nextStressCrackTime === 0) {
        this.nextStressCrackTime = now + 0.35;
      }
      const stress = params.intensity * 0.55 + params.tension * 0.75;
      if (stress >= 0.85 && now >= this.nextStressCrackTime) {
        const cooldown = Math.max(1.3, 3.4 - stress * 1.15);
        this.nextStressCrackTime = now + cooldown + Math.random() * 0.8;
        this.crack(
          1650 + Math.random() * 750,
          0.055,
          Math.min(0.055, 0.022 + stress * 0.022),
          0
        );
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

    playIceAxePlant() {
      this.crack(2350, 0.065, 0.085, 0);
      this.rumble(125, 48, 0.16, 0.1, 0);
      this.tone(860, 1240, 0.065, 'triangle', 0.06, 0.01);
    }

    playIceAxeRelease() {
      this.tone(620, 390, 0.07, 'triangle', 0.05, 0);
    }
  }

  CS.computeWindAudioParams = computeWindAudioParams;
  CS.computeIceReverbParams = computeIceReverbParams;
  CS.SoundEngine = SoundEngine;
  CS.soundEngine = new SoundEngine();
})();
