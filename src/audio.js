// Synthesised sound: engine, wind, tyre squeal, crashes, the shot glass.
// Alcohol muffles everything through a low-pass filter.
import { smooth } from './drunk.js';

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  init() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = (this.ctx = new C());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 18000;
    this.master.connect(this.muffle).connect(ctx.destination);

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.Q.value = 3;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter.connect(this.engGain).connect(this.master);
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    this.osc1.connect(this.engFilter);
    this.osc2.connect(g2).connect(this.engFilter);
    this.osc1.start();
    this.osc2.start();

    const loop = (freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return g;
    };
    this.wind = loop(450, 0.6);
    this.tyre = loop(1700, 7);

    // Siren: a wailing sawtooth through a low-pass, swept by a slow LFO.
    this.siren = ctx.createOscillator();
    this.siren.type = 'sawtooth';
    this.siren.frequency.value = 1050;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.24;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 430;
    lfo.connect(lfoGain).connect(this.siren.frequency);
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 2400;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.siren.connect(sf).connect(this.sirenGain).connect(this.master);
    this.siren.start();
    lfo.start();
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.value = m ? 0 : this.ducked ? 0.14 : 0.55;
    }
  }
  // Pull the car and street sound right down while you drink.
  duck(on) {
    this.ducked = on;
    if (!this.ctx || this.muted) return;
    this.master.gain.setTargetAtTime(on ? 0.14 : 0.55, this.ctx.currentTime, on ? 0.12 : 0.3);
  }
  // Swallows from a bottle: a falling throat thump with a wet gulp of filtered noise.
  // `at` is seconds from now. Goes straight out, past the drunk muffle.
  glug(at = 0, size = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(170 * size, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.2);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.22);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(380, t + 0.14);
    f.Q.value = 3;
    const n = ctx.createGain();
    n.gain.setValueAtTime(0.0001, t);
    n.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
    n.gain.exponentialRampToValueAtTime(0.0005, t + 0.17);
    src.connect(f).connect(n).connect(ctx.destination);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.2);
  }
  // The breath out after a drink.
  exhale(at = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.55);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t, Math.random());
    src.stop(t + 0.6);
  }
  update(car, throttle, bac) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = (car.rpm / 60) * 2;
    this.osc1.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.engFilter.frequency.setTargetAtTime(380 + throttle * 1500 + car.rpm * 0.12, t, 0.05);
    this.engGain.gain.setTargetAtTime(car.wrecked ? 0 : 0.09 + throttle * 0.11, t, 0.08);
    this.wind.gain.setTargetAtTime(Math.min(0.3, car.speed * car.speed * 0.00007), t, 0.1);
    const sq = car.slip > 0.13 ? Math.min(0.22, (car.slip - 0.13) * 1.2) * Math.min(1, car.speed / 8) : 0;
    this.tyre.gain.setTargetAtTime(sq, t, 0.05);
    this.muffle.frequency.setTargetAtTime(18000 - 16500 * smooth(0.03, 0.25, bac), t, 0.3);
  }
  silenceCar() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const g of [this.engGain, this.wind, this.tyre, this.sirenGain]) g.gain.setTargetAtTime(0, t, 0.1);
  }
  // 0..1: how close the nearest unit with its siren on is.
  setSiren(level) {
    if (!this.ctx) return;
    this.sirenGain.gain.setTargetAtTime(level * level * 0.11, this.ctx.currentTime, 0.15);
  }
  crash(strength) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500 + strength * 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(1.2, 0.2 + strength), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + strength * 0.6);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 1.2);
  }
  clink() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const [fr, v] of [[2100, 0.18], [3150, 0.1], [4400, 0.05]]) {
      const o = ctx.createOscillator();
      o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.5);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.55);
    }
  }
  // Level up: two soft rising sine notes, quiet enough not to step on the drive.
  chime() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [[660, 0], [990, 0.11]].forEach(([fr, d]) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.09, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.45);
      o.connect(g).connect(this.master);
      o.start(t + d);
      o.stop(t + d + 0.5);
    });
  }
  beep(freq, dur = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.setValueAtTime(0.12, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.08);
  }
}
