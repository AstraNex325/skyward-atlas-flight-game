// Skyward Atlas — procedural WebAudio: engine, wind, chimes, warnings,
// thunder. No audio files; everything is oscillators and filtered noise.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      this.startEngine();
      this.startWind();
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  noiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 62;
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 31;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter); osc2.connect(filter);
    filter.connect(gain); gain.connect(this.master);
    osc.start(); osc2.start();
    this.engineNodes = { osc, osc2, filter, gain };
  }

  startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
    this.windNodes = { filter, gain };
  }

  // Called every frame while flying. kind: prop|jet|glider|twin
  updateEngine(throttle, speed01, kind, flying) {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    const base = kind === 'jet' ? 130 : kind === 'glider' ? 44 : 58;
    const freq = base + throttle * (kind === 'jet' ? 260 : 95);
    this.engineNodes.osc.frequency.setTargetAtTime(freq, t, 0.08);
    this.engineNodes.osc2.frequency.setTargetAtTime(freq / 2, t, 0.08);
    this.engineNodes.filter.frequency.setTargetAtTime(
      (kind === 'jet' ? 900 : 380) + throttle * 1400, t, 0.1);
    this.engineNodes.gain.gain.setTargetAtTime(
      flying ? 0.028 + throttle * 0.075 : 0, t, 0.12);
    if (this.windNodes) {
      this.windNodes.gain.gain.setTargetAtTime(
        flying ? speed01 * speed01 * 0.11 : 0, t, 0.15);
      this.windNodes.filter.frequency.setTargetAtTime(480 + speed01 * 900, t, 0.15);
    }
  }

  tone(freq, dur = 0.18, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  click() { this.tone(740, 0.07, 'triangle', 0.1); }
  ring(combo = 1) {
    const base = 660 + Math.min(combo, 12) * 45;
    this.tone(base, 0.22, 'sine', 0.18);
    this.tone(base * 1.5, 0.3, 'sine', 0.13, 0.07);
  }
  star() {
    this.tone(1180, 0.16, 'triangle', 0.15);
    this.tone(1560, 0.24, 'triangle', 0.12, 0.08);
  }
  drop() { this.tone(520, 0.3, 'sine', 0.14, 0, 240); }
  thud() { this.tone(74, 0.32, 'sine', 0.3, 0, 42); }
  scrape() { this.tone(190, 0.4, 'sawtooth', 0.1, 0, 90); }
  warning() { this.tone(980, 0.14, 'square', 0.055); }
  success() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.16, i * 0.11));
  }
  fail() {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.15, i * 0.16));
  }
  thunder() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.34, ctx.currentTime + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.9);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 2);
  }
}
