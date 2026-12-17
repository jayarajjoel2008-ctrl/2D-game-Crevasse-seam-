class SoundEngine {
  private ctx: AudioContext | null = null;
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
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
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

  public playShear(): void {
    this.tone(160, 58, 0.28, 'sawtooth', 0.11, 0);
    this.tone(310, 95, 0.2, 'square', 0.06, 0.02);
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
