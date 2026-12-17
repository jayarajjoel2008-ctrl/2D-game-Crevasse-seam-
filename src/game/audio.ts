interface NoiseBurstOptions {
  duration: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqEnd: number;
  q?: number;
  gainPeak: number;
  delay?: number;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    if (typeof ctx.createBuffer !== 'function') {
      return null;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Slightly warm pink-leaning noise for natural snow and ice acoustics
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.18 * white) / 1.18;
      data[i] = Math.max(-1, Math.min(1, white * 0.65 + last * 0.7));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst({
    duration,
    filterType,
    freqStart,
    freqEnd,
    q = 1,
    gainPeak,
    delay = 0,
  }: NoiseBurstOptions) {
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
    filter.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);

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

  private crack(centerFreq: number, duration: number, gainPeak: number, delay = 0) {
    this.noiseBurst({
      duration,
      filterType: 'bandpass',
      freqStart: centerFreq,
      freqEnd: Math.max(240, centerFreq * 0.42),
      q: 2.6,
      gainPeak,
      delay,
    });
    this.tone(centerFreq * 0.45, 95, Math.min(0.055, duration), 'sawtooth', gainPeak * 0.35, delay);
  }

  private rumble(
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0
  ) {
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

  public playCast(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.tone(320 * jitter, 580 * jitter, 0.11, 'triangle', 0.07);
  }

  public playHook(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.tone(440 * jitter, 660 * jitter, 0.09, 'sine', 0.09);
  }

  public playLock(): void {
    this.tone(523.25, 523.25, 0.14, 'triangle', 0.1, 0);
    this.tone(659.25, 659.25, 0.16, 'triangle', 0.1, 0.055);
    this.tone(783.99, 1046.5, 0.25, 'sine', 0.11, 0.11);
  }

  public playRepel(): void {
    this.tone(210, 125, 0.18, 'sawtooth', 0.075, 0);
    this.tone(175, 110, 0.18, 'sawtooth', 0.06, 0.06);
  }

  /**
   * Procedural ice-fracture cracks and deep settling rumble when a cornice
   * enters its avalanche telegraph warning window.
   */
  public playAvalancheWarning(): void {
    const jitter = 0.95 + Math.random() * 0.1;
    this.crack(1950 * jitter, 0.075, 0.075, 0);
    this.crack(2550 * jitter, 0.065, 0.06, 0.09);
    this.rumble(58 * jitter, 38, 0.56, 0.11, 0.03);
  }

  /**
   * Sharp cornice breakaway crack followed by a sweeping low-frequency
   * avalanche rumble as the snow slab shears downward.
   */
  public playCorniceShear(): void {
    const jitter = 0.95 + Math.random() * 0.1;
    this.crack(1700 * jitter, 0.095, 0.11, 0);
    this.crack(2350 * jitter, 0.07, 0.08, 0.055);
    this.rumble(78 * jitter, 32, 0.52, 0.16, 0.015);
  }

  /**
   * Thread-severing snap layered with ice crack and impact rumble.
   */
  public playShear(): void {
    this.crack(2150, 0.085, 0.1, 0);
    this.rumble(92, 40, 0.32, 0.13, 0);
    this.tone(310, 95, 0.2, 'square', 0.055, 0.015);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.01, 0.28, 'triangle', 0.095, i * 0.08);
    });
  }

  public playDefeat(): void {
    this.tone(293.66, 220, 0.24, 'triangle', 0.09, 0);
    this.tone(220, 146.83, 0.36, 'sine', 0.09, 0.16);
  }
}

export const soundEngine = new SoundEngine();
export { SoundEngine };
