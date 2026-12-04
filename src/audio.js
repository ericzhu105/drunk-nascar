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
  // One gulp from a bottle: air bubbling back in as the vodka pours (two or three
  // rising "glug" chirps), then the swallow: a click, a falling throat thump and a
  // wet gulp of filtered noise. `at` is seconds from now. Goes straight out, past the
  // drunk muffle.
  glug(at = 0, size = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + at, out = ctx.destination;
    const blip = (t, f0, f1, v, len) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, t + len);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + len + 0.02);
    };
    // Bubbles: each one's pitch rises as it lets go, like a real glug.
    for (let i = 0, n = Math.random() < 0.5 ? 2 : 3, tb = t0; i < n; i++, tb += 0.055 + Math.random() * 0.035) {
      const f = (230 + Math.random() * 170) / size;
      blip(tb, f, f * (1.6 + Math.random() * 0.4), 0.2 + Math.random() * 0.08, 0.075);
    }
    const t = t0 + 0.17; // the swallow
    // Click of the throat closing.
    const ck = ctx.createBufferSource();
    ck.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t - 0.02);
    cg.gain.exponentialRampToValueAtTime(0.12, t - 0.015);
    cg.gain.exponentialRampToValueAtTime(0.0005, t);
    ck.connect(hp).connect(cg).connect(out);
    ck.start(t - 0.02, Math.random() * 1.5);
    ck.stop(t + 0.01);
    // Throat thump.
    blip(t, 170 * size, 70, 0.42, 0.2);
    // Wet gulp.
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
    src.connect(f).connect(n).connect(out);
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
    // Drink muffles everything; so, for a few seconds, does getting shot (ring()).
    const deaf = this.deafAmt ? this.deafAmt * Math.exp(-(t - this.deafT0) / 1.6) : 0;
    this.muffle.frequency.setTargetAtTime((18000 - 16500 * smooth(0.03, 0.25, bac)) * (1 - 0.88 * Math.min(1, deaf)), t, deaf > 0.05 ? 0.05 : 0.3);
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
  // A pistol shot: a sharp crack of noise, a low thump, and a slap back off the
  // buildings. Farther away is quieter and duller.
  gunshot(vol = 1, dist = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const v = (Math.min(1, vol) * 0.95) / (1 + dist / 22);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = Math.max(1100, 9000 - dist * 120);
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(v * 0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22 + dist * 0.004);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.6);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const og = ctx.createGain();
    og.gain.setValueAtTime(v * 0.9, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
    const echo = ctx.createDelay(0.5);
    echo.delayTime.value = 0.08 + Math.random() * 0.07;
    const eg = ctx.createGain();
    eg.gain.value = 0.3;
    g.connect(echo).connect(eg).connect(this.master);
  }
  // Your round connected: a short dry tick, brighter when it put them down.
  hitmark(kill = false) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(kill ? 1500 : 1150, t);
    o.frequency.exponentialRampToValueAtTime(kill ? 900 : 700, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(kill ? 0.12 : 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.08);
  }
  // A round passing close: a sharp supersonic crack and a short tearing whizz.
  snap() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.04, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.12);
  }
  // A spent case on the road.
  casing() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const [fr, v] of [[5200 + Math.random() * 900, 0.03], [7900 + Math.random() * 900, 0.018]]) {
      const o = ctx.createOscillator();
      o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0003, t + 0.09);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
  // Shot: your ears ring and the world goes dull for a few seconds.
  ring(amount = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.deafAmt = Math.min(1.2, (this.deafAmt ? this.deafAmt * Math.exp(-(t - this.deafT0) / 1.6) : 0) + amount);
    this.deafT0 = t;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 3700 + Math.random() * 400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 * amount, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    o.connect(g).connect(ctx.destination); // in your head: not muffled
    o.start(t);
    o.stop(t + 3.3);
  }
  // Magazine out, magazine in, slide.
  reload() {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    for (const [at, fr, v] of [[0.05, 2400, 0.25], [0.85, 1800, 0.35], [1.25, 3200, 0.3]]) {
      const t = t0 + at;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = fr;
      f.Q.value = 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.1);
    }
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
