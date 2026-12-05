// Synthesised sound: engine, wind, tyre squeal, crashes, the shot glass, gunshots, and
// the street: footsteps, doors, seat belts, birds and far-off traffic. Alcohol muffles
// everything through a low-pass filter.
import { smooth } from './drunk.js';

// Footsteps by shoe. knock: the low pass on the heel's thud (Hz); body: its pitch;
// click: the sole's click (Hz) and how loud; gap: heel to the ball of the foot (s,
// walking and running); scuff: how much grit it drags; vol: how heavy.
const STEP = {
  shoe: { knock: 300, body: 100, click: 3400, clickV: 0.3, gap: 0.085, gapRun: 0.035, scuff: 1, vol: 1 }, // Dad's leather soles
  kid: { knock: 650, body: 165, click: 2100, clickV: 0.1, gap: 0.055, gapRun: 0.028, scuff: 0.6, vol: 0.7 }, // trainers
  boot: { knock: 220, body: 82, click: 2700, clickV: 0.24, gap: 0.09, gapRun: 0.04, scuff: 1.4, vol: 1.15 }, // officers
};

// Gunshots (gunRig, gunshot). Each layer is how hard it hits the overdrive, then how
// fast it dies (s): crack, the first few milliseconds; body, the bang, noise around
// bodyHz falling to bodyTo over sweep (s); low, the boom under it; thump, one low punch.
// level: how loud; send: how much reaches the street. drive: how hard the overdrive bites;
// out: the level after it. The street: echoes off the nearest walls, [when (s), how
// loud], then a tail that rolls on for tail (s), falling by e every decay (s). hush:
// how far everything else drops under your own shot.
const GUN = {
  pistol: { crack: 1.2, crackT: 0.0012, body: 3.6, bodyHz: 1000, bodyTo: 300, bodyQ: 0.5, sweep: 0.04, bodyT: 0.018, low: 2.5, lowT: 0.025, thump: 0.6, thumpT: 0.016, send: 1, level: 1 },
  mg: { crack: 1, crackT: 0.001, body: 2.8, bodyHz: 1400, bodyTo: 450, bodyQ: 0.6, sweep: 0.025, bodyT: 0.011, low: 3, lowT: 0.016, thump: 0.6, thumpT: 0.01, send: 0.4, level: 0.95 },
  drive: 2,
  out: 0.85,
  walls: [[0.019, 0.2], [0.033, 0.15], [0.057, 0.125], [0.091, 0.09], [0.146, 0.065], [0.228, 0.045], [0.35, 0.028]],
  diffuse: 1.2,
  tail: 1.6,
  decay: 0.38,
  hush: 0.45,
};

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
    // Grit: sparse random clicks over a faint hiss, for a sole scraping the pavement.
    const gb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), gd = gb.getChannelData(0);
    for (let i = 0; i < gd.length; i++) gd[i] = (Math.random() * 2 - 1) * (Math.random() < 0.035 ? 1 : 0.06);
    this.grit = gb;

    // The steady sounds (the street, the engine, wind, tyres, the siren) go through hush,
    // which a gunshot pulls down for a moment so the shot stands out over them.
    this.hush = ctx.createGain();
    this.hush.connect(this.master);
    // Sounds out in the street (footsteps, doors, birds) go through a "wall": dull and
    // quieter from the driver's seat with the doors shut (setInside).
    this.outside = ctx.createGain();
    this.wall = ctx.createBiquadFilter();
    this.wall.type = 'lowpass';
    this.wall.frequency.value = 20000;
    this.outside.connect(this.wall).connect(this.hush);
    // The street's bed: a low rumble of far-off traffic with a little tyre hiss on
    // top, breathing slowly. ambience() sets its level and adds birds and passing cars.
    const bed = ctx.createBufferSource();
    const bb = (this.bedNoise = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate)), bd = bb.getChannelData(0);
    for (let i = 0; i < bd.length; i++) bd[i] = Math.random() * 2 - 1;
    bed.buffer = bb;
    bed.loop = true;
    const lp1 = ctx.createBiquadFilter(), lp2 = ctx.createBiquadFilter(), hiss = ctx.createBiquadFilter();
    lp1.type = lp2.type = 'lowpass';
    lp1.frequency.value = lp2.frequency.value = 320;
    hiss.type = 'bandpass';
    hiss.frequency.value = 1000;
    hiss.Q.value = 0.6;
    const hg = ctx.createGain();
    hg.gain.value = 0.12;
    const swell = ctx.createGain();
    swell.gain.value = 0.75;
    const sw = ctx.createOscillator(), swg = ctx.createGain();
    sw.frequency.value = 0.045;
    swg.gain.value = 0.25;
    sw.connect(swg).connect(swell.gain);
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0;
    bed.connect(lp1).connect(lp2).connect(swell);
    bed.connect(hiss).connect(hg).connect(swell);
    swell.connect(this.bedGain).connect(this.outside);
    bed.start();
    sw.start();

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.Q.value = 3;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter.connect(this.engGain).connect(this.hush);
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
      src.connect(f).connect(g).connect(this.hush);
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
    this.siren.connect(sf).connect(this.sirenGain).connect(this.hush);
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
  // What every gunshot shares, made on the first one: the overdrive's curve, the level
  // after it, and the street, a convolver: the nearest walls answer within a few
  // hundredths of a second, then a tail rolls off down the block, darker as it goes.
  gunRig() {
    if (this.gun) return this.gun;
    const ctx = this.ctx, sr = ctx.sampleRate;
    const n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.tanh(GUN.drive * ((i / (n - 1)) * 2 - 1)) / Math.tanh(GUN.drive);
    const out = ctx.createGain();
    out.gain.value = GUN.out;
    out.connect(this.master);
    const len = Math.floor(sr * GUN.tail), ir = ctx.createBuffer(2, len, sr);
    const D = GUN.diffuse / Math.sqrt(sr), fade = 0.3 * sr;
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0, lp = 0; i < len; i++) {
        const s = i / sr, k = Math.min(0.93, 0.45 + s * 1.2); // smoother as it goes: darker
        lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
        d[i] = D * lp * Math.exp(-s / GUN.decay) * Math.min(1, s / 0.06, (len - i) / fade);
      }
      for (const [at, g] of GUN.walls) {
        // A wall gives back a duller copy: a short smear rather than a single sample.
        let i = Math.floor((at + (c ? 0.002 : 0) + Math.random() * 0.002) * sr);
        for (let j = 0, a = g * 0.3; j < 30 && i < len; j++, i++, a *= 0.7) d[i] += a;
      }
    }
    const verb = ctx.createConvolver();
    verb.normalize = false;
    verb.buffer = ir;
    verb.connect(out);
    return (this.gun = { curve, out, verb });
  }
  // A gunshot, in layers (Eric, 2026-12-04: "the shooting sound effect is ass"; it was a
  // fifth of a second of hiss over a kick drum): a crack that's gone in a few
  // milliseconds; the bang, noise around a kilohertz that slides down as it dies; a boom
  // and one low punch under it; all of it overdriven together, like a microphone right
  // by the gun; then the street answering. Your pistol's slide clacks home after.
  // Farther off, the crack and the top go first and more of what you hear is the street.
  // auto: a machine-gun round, shorter and with less street, so a burst stays a rattle
  // rather than a wash. No two rounds are quite alike.
  gunshot(vol = 1, dist = 0, auto = false) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, G = this.gunRig(), A = auto ? GUN.mg : GUN.pistol;
    const v = Math.min(1, vol), r = 1 + (Math.random() - 0.5) * 0.14;
    const mix = ctx.createGain();
    const drive = ctx.createWaveShaper();
    drive.curve = G.curve;
    drive.oversample = '2x';
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = Math.max(1000, 16000 * Math.exp(-dist / 22));
    const direct = ctx.createGain();
    direct.gain.value = A.level / (1 + dist / 22);
    const send = ctx.createGain();
    send.gain.value = (A.level * A.send) / (1 + dist / 80); // the street fades far slower than the shot
    mix.connect(drive).connect(air);
    air.connect(direct).connect(G.out);
    air.connect(send).connect(G.verb);
    // Everything else ducks under it, less for a shot down the street, and comes back.
    const h = this.hush.gain, low = 1 - (1 - GUN.hush) * direct.gain.value;
    h.cancelScheduledValues(t);
    h.setValueAtTime(h.value, t);
    h.setTargetAtTime(Math.min(h.value, low), t, 0.004);
    h.setTargetAtTime(1, t + 0.04, 0.15);
    const burst = (type, f0, f1, sweep, q, gain, tau, at = 0) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(f0, t + at);
      if (sweep) f.frequency.exponentialRampToValueAtTime(f1, t + at + sweep);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t + at);
      g.gain.setTargetAtTime(0, t + at, tau);
      s.connect(f).connect(g).connect(mix);
      s.start(t + at, Math.random() * 1.5);
      s.stop(t + at + tau * 7);
    };
    burst('highpass', 2500, 0, 0, 0.7, v * A.crack * Math.exp(-dist / 14), A.crackT);
    burst('bandpass', A.bodyHz * r, A.bodyTo * r, A.sweep, A.bodyQ, v * A.body, A.bodyT);
    burst('lowpass', 380 * r, 0, 0, 0.7, v * A.low, A.lowT);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140 * r, t);
    o.frequency.exponentialRampToValueAtTime(55 * r, t + 0.025);
    const og = ctx.createGain();
    og.gain.setValueAtTime(v * A.thump, t);
    og.gain.setTargetAtTime(0, t, A.thumpT);
    o.connect(og).connect(mix);
    o.start(t);
    o.stop(t + A.thumpT * 7);
    if (!auto && dist < 3) burst('bandpass', 3200 * r, 0, 0, 4, v * 0.5, 0.004, 0.045 + Math.random() * 0.01);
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
  // Magazine out, magazine in, slide, spread over len seconds (the pistol's is 1.6).
  reload(len = 1.6) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime, k = len / 1.6;
    for (const [at, fr, v] of [[0.05, 2400, 0.25], [0.85, 1800, 0.35], [1.25, 3200, 0.3]]) {
      const t = t0 + at * k;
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
  // A camera's shutter: ka-chick.
  shutter() {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    for (const [at, fr, v] of [[0, 3400, 0.55], [0.07, 2100, 0.45]]) {
      const t = t0 + at;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = fr;
      f.Q.value = 1.3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.06);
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

  // ---------------------------------------------------------------- the street
  // Positional sounds take a world position p ({x, y, z}): they're quieter farther
  // from the camera (this.cam) and panned to its left or right.

  // The way out for a sound at p (or, with no p, at the given pan): null when it's
  // too far off to hear.
  _at(p, vol = 1, pan = 0) {
    if (p && this.cam) {
      this.cam.updateMatrixWorld(); // placed this frame, maybe not yet drawn
      const e = this.cam.matrixWorld.elements;
      const dx = p.x - e[12], dy = (p.y || 0) - e[13], dz = p.z - e[14];
      const d = Math.hypot(dx, dy, dz) || 1;
      vol *= Math.min(1, 3 / d);
      pan = (dx * e[0] + dy * e[1] + dz * e[2]) / d;
    }
    if (vol < 0.02) return null;
    const ctx = this.ctx, g = ctx.createGain();
    g.gain.value = vol;
    if (ctx.createStereoPanner && Math.abs(pan) > 0.03) {
      const s = ctx.createStereoPanner();
      s.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      g.connect(s).connect(this.outside);
    } else g.connect(this.outside);
    return g;
  }
  // Filtered noise with a sharp attack and an exponential fade: knocks, clicks and
  // scuffs. f1 sweeps the filter; buf picks the noise (this.grit for scrapes).
  _burst(out, t, { type = 'bandpass', f, f1, q = 1, v, a = 0.002, len, buf = this.noise }) {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = buf;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + a + len);
    fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + len);
    src.connect(fl).connect(g).connect(out);
    src.start(t, Math.random() * (buf.duration - len - 0.1));
    src.stop(t + a + len + 0.02);
  }
  // A pitched ping or thump: a sine (or another wave) gliding from f to f1.
  _tone(out, t, { type = 'sine', f, f1, v, a = 0.002, len }) {
    const ctx = this.ctx, o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + len);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + a + len + 0.02);
  }

  // One footstep at p: the heel strikes (a dull knock and the click of the sole),
  // the ball of the foot comes down a beat later and the sole drags a little grit.
  // o.kind: 'shoe' (Dad), 'kid' or 'boot' (officers); o.run; o.soft 0..1 (creeping
  // in a crouch); o.drag 0..1 (drunk: the feet scuff); o.vol.
  step(p, o = {}) {
    if (!this.ctx || this.muted) return;
    const K = STEP[o.kind] || STEP.shoe, run = o.run ? 1 : 0, soft = o.soft || 0;
    const out = this._at(p, (o.vol ?? 1) * K.vol * (1 + 0.35 * run) * (1 - 0.6 * soft));
    if (!out) return;
    const r = () => 0.88 + Math.random() * 0.24; // no two steps alike
    const t = this.ctx.currentTime + (o.at || 0), gap = (run ? K.gapRun : K.gap) * (1 + 0.6 * soft) * r();
    this._burst(out, t, { type: 'lowpass', f: K.knock * r(), q: 1.2, v: 0.85, a: 0.0015, len: 0.085 });
    this._tone(out, t, { f: K.body * r(), f1: K.body * 0.7, v: 0.3, len: 0.07 });
    this._burst(out, t, { f: K.click * r(), q: 1.4, v: K.clickV * (1 - 0.7 * soft) * r(), a: 0.0006, len: 0.04 });
    this._burst(out, t + gap, { type: 'lowpass', f: K.knock * 1.7 * r(), q: 0.9, v: 0.26, a: 0.002, len: 0.06 });
    this._burst(out, t + gap, { f: K.click * 0.8 * r(), q: 1.2, v: K.clickV * 0.45 * (1 - 0.7 * soft) * r(), a: 0.0008, len: 0.03 });
    const drag = 1 + 2.5 * Math.min(1, o.drag || 0);
    this._burst(out, t + gap * 0.5, { f: 2300 * r(), q: 0.7, v: (run ? 0.13 : 0.08) * K.scuff * drag * r(), a: 0.012, len: (run ? 0.12 : 0.16) * Math.sqrt(drag), buf: this.grit });
  }
  // Landing from a jump (both feet at once); also kneeling on the road (soft).
  land(p, strength = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, 0.5 + 0.7 * strength);
    if (!out) return;
    const t = this.ctx.currentTime;
    this._burst(out, t, { type: 'lowpass', f: 190, q: 1, v: 0.65, a: 0.002, len: 0.16 });
    this._tone(out, t, { f: 88, f1: 52, v: 0.32, len: 0.13 });
    this._burst(out, t, { f: 3200, q: 1.3, v: 0.2, a: 0.0006, len: 0.035 });
    this._burst(out, t + 0.02, { f: 2700, q: 1.3, v: 0.16, a: 0.0006, len: 0.035 });
    this._burst(out, t + 0.03, { f: 2100, q: 0.7, v: 0.12, a: 0.012, len: 0.2, buf: this.grit });
  }
  // Sitting down hard on a car seat: the cushion's whump and the fabric.
  seat(p, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t = this.ctx.currentTime;
    this._burst(out, t, { type: 'lowpass', f: 170, q: 0.8, v: 1.0, a: 0.012, len: 0.22 });
    this._tone(out, t, { f: 90, f1: 60, v: 0.3, a: 0.01, len: 0.18 });
    this._burst(out, t + 0.01, { f: 1100, q: 0.5, v: 0.06, a: 0.03, len: 0.26 });
  }
  // A car door at p. Opening: the handle's click, the latch letting go with a clunk,
  // the seal peeling off and the check strap's detent. Shutting: a deep thunk into
  // the seal, the latch catching (two quick clicks) and the panel ringing briefly.
  carDoor(p, open, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t = this.ctx.currentTime;
    if (open) {
      this._burst(out, t, { f: 2600, q: 2, v: 0.18, a: 0.0006, len: 0.04 });
      this._tone(out, t, { f: 1900, v: 0.03, len: 0.05 });
      const u = t + 0.075;
      this._burst(out, u, { type: 'lowpass', f: 700, q: 1.2, v: 0.4, a: 0.002, len: 0.09 });
      this._tone(out, u, { f: 150, f1: 110, v: 0.22, len: 0.08 });
      this._burst(out, u, { f: 1700, q: 1.6, v: 0.22, a: 0.0008, len: 0.045 });
      this._burst(out, u + 0.02, { f: 520, q: 0.6, v: 0.05, a: 0.06, len: 0.32 });
      this._burst(out, u + 0.33, { f: 820, q: 2, v: 0.08, a: 0.002, len: 0.05 });
    } else {
      this._tone(out, t, { f: 78, f1: 48, v: 0.48, a: 0.003, len: 0.24 });
      this._burst(out, t, { type: 'lowpass', f: 480, q: 1, v: 0.44, a: 0.002, len: 0.17 });
      this._burst(out, t + 0.004, { f: 2300, q: 1.6, v: 0.3, a: 0.0006, len: 0.045 });
      this._burst(out, t + 0.032, { f: 3100, q: 2, v: 0.14, a: 0.0006, len: 0.035 });
      this._tone(out, t, { f: 390, v: 0.05, len: 0.12 });
      this._tone(out, t, { f: 615, v: 0.03, len: 0.09 });
    }
  }
  // The house's front door. Opening: the handle and latch (two small metal clicks)
  // and the hinges creaking as it swings. Shutting: the wood knocking into its frame
  // and the latch snapping in.
  houseDoor(p, open, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t = this.ctx.currentTime;
    if (open) {
      this._burst(out, t, { f: 3800, q: 3, v: 0.4, a: 0.0006, len: 0.045 });
      this._tone(out, t, { f: 2650, v: 0.05, len: 0.08 });
      this._burst(out, t + 0.11, { f: 3000, q: 3, v: 0.45, a: 0.0006, len: 0.045 });
      this._tone(out, t + 0.11, { f: 2100, v: 0.06, len: 0.09 });
      this._burst(out, t + 0.11, { type: 'lowpass', f: 500, q: 1, v: 0.3, len: 0.05 });
      this._creak(out, t + 0.17, 0.6);
    } else {
      this._burst(out, t, { type: 'lowpass', f: 320, q: 1.2, v: 0.6, a: 0.002, len: 0.15 });
      this._tone(out, t, { f: 115, f1: 95, v: 0.3, len: 0.17 });
      this._tone(out, t, { f: 235, v: 0.12, len: 0.11 });
      this._tone(out, t, { f: 410, v: 0.05, len: 0.07 });
      this._burst(out, t + 0.012, { f: 3300, q: 2.5, v: 0.2, a: 0.0006, len: 0.045 });
      this._tone(out, t + 0.012, { f: 2400, v: 0.025, len: 0.07 });
    }
  }
  // A hinge creaking: stick-slip friction. The hinge sticks and slips in uneven
  // jerks (a few dozen a second, the rate wandering), each one knocking the wood's
  // resonances.
  _creak(out, t, len) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.round(len * sr);
    const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let i = 0, rate = 28; i < n; ) {
      rate = Math.max(20, Math.min(95, rate + (Math.random() - 0.38) * 10));
      const amp = 0.55 + Math.random() * 0.45;
      for (let k = 0; k < 60 && i + k < n; k++) d[i + k] += amp * (k ? (Math.random() * 2 - 1) * Math.exp(-k / 7) : 1);
      i += Math.max(8, Math.round((sr / rate) * (0.75 + Math.random() * 0.5)));
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.06);
    g.gain.setValueAtTime(0.9, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const [f, q, v] of [[1050, 6, 1], [1900, 8, 0.6], [620, 4, 0.7]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * (0.9 + Math.random() * 0.2);
      bp.Q.value = q;
      const bg = ctx.createGain();
      bg.gain.value = v;
      src.connect(bp).connect(bg).connect(g);
    }
    g.connect(out);
    src.start(t);
  }
  // A seat belt: the webbing pulled across (a soft zip, the retractor ticking), then
  // the tongue clicked into the buckle.
  belt(p, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t = this.ctx.currentTime;
    this._burst(out, t, { f: 3000, q: 0.8, v: 0.08, a: 0.12, len: 0.32 });
    for (let i = 0; i < 9; i++) this._burst(out, t + 0.04 + i * (0.028 + Math.random() * 0.01), { f: 4200, q: 3, v: 0.06, a: 0.0005, len: 0.012 });
    const c = t + 0.55;
    this._burst(out, c, { f: 3600, q: 3, v: 0.7, a: 0.0005, len: 0.03 });
    this._tone(out, c, { f: 5200, v: 0.08, len: 0.05 });
    this._burst(out, c + 0.026, { f: 2300, q: 2, v: 0.55, a: 0.0005, len: 0.035 });
    this._burst(out, c + 0.026, { type: 'lowpass', f: 600, q: 1, v: 0.35, len: 0.045 });
  }
  // Turning the key: a click, the solenoid's clack, then the starter motor whirring
  // the engine over (slowed at each compression) until it catches `len` seconds
  // after the key. The intro revs the engine (update()) from then.
  ignition(len = 0.85) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, out = this.master, t = ctx.currentTime, s = t + 0.1;
    this._burst(out, t, { f: 2500, q: 2, v: 0.08, a: 0.0006, len: 0.03 });
    this._burst(out, s, { type: 'lowpass', f: 500, q: 1, v: 0.3, len: 0.07 });
    this._burst(out, s, { f: 1800, q: 1.5, v: 0.12, a: 0.0006, len: 0.03 });
    const e = s + 0.03, end = t + len;
    const env = (this.crankEnv = ctx.createGain());
    env.gain.setValueAtTime(0.0001, e);
    env.gain.exponentialRampToValueAtTime(0.22, e + 0.06);
    env.gain.setValueAtTime(0.22, end - 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
    // Each compression stroke drags the starter: the level pulses ~7-9 times a second.
    const am = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    am.gain.value = 0.6;
    depth.gain.value = 0.4;
    lfo.frequency.setValueAtTime(6.5, e);
    lfo.frequency.linearRampToValueAtTime(9, end);
    lfo.connect(depth).connect(am.gain);
    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(70, e);
    motor.frequency.linearRampToValueAtTime(112, e + 0.25);
    motor.frequency.linearRampToValueAtTime(124, end);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    lp.Q.value = 1.5;
    motor.connect(lp).connect(am);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260;
    bp.Q.value = 1;
    const ng = ctx.createGain();
    ng.gain.value = 0.9;
    src.connect(bp).connect(ng).connect(am);
    am.connect(env).connect(out);
    for (const n of [lfo, motor]) {
      n.start(e);
      n.stop(end + 0.1);
    }
    src.start(e, Math.random());
    src.stop(end + 0.1);
    // It catches: a cough of the first firings.
    this._burst(out, end, { type: 'lowpass', f: 380, q: 1, v: 0.32, a: 0.006, len: 0.22 });
  }
  // Skipping the intro mid-crank: let the starter go.
  stopCrank() {
    if (!this.crankEnv) return;
    const g = this.crankEnv.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, 0.03);
    this.crankEnv = null;
  }
  // A body hitting the road: a heavy thud, a smaller one, the clothes and a rattle
  // of kit.
  fall(p, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t = this.ctx.currentTime;
    this._burst(out, t, { type: 'lowpass', f: 230, q: 1, v: 0.7, a: 0.004, len: 0.22 });
    this._tone(out, t, { f: 70, f1: 44, v: 0.35, len: 0.2 });
    this._burst(out, t + 0.13, { type: 'lowpass', f: 330, q: 1, v: 0.3, a: 0.003, len: 0.12 });
    this._burst(out, t + 0.04, { f: 1300, q: 0.6, v: 0.07, a: 0.025, len: 0.26 });
    for (let i = 0; i < 4; i++) this._burst(out, t + 0.02 + Math.random() * 0.14, { f: 2500 + Math.random() * 2500, q: 3, v: 0.05, a: 0.0005, len: 0.025 });
  }
  // A pistol dropped on the road: a metal clack and a couple of smaller bounces.
  clatter(p, vol = 1) {
    if (!this.ctx || this.muted) return;
    const out = this._at(p, vol);
    if (!out) return;
    const t0 = this.ctx.currentTime;
    [[0, 0.75], [0.15, 0.4], [0.24, 0.22], [0.29, 0.12]].forEach(([dt, v]) => {
      const t = t0 + dt;
      this._burst(out, t, { f: 3000, q: 1.5, v, a: 0.0005, len: 0.035 });
      this._burst(out, t, { type: 'lowpass', f: 420, q: 1, v: v * 0.7, len: 0.05 });
      this._tone(out, t, { f: 1850, v: v * 0.12, len: 0.11 });
      this._tone(out, t, { f: 3020, v: v * 0.07, len: 0.07 });
    });
  }
  // Handcuffs: the ratchet zipping round one wrist, then the other. Your wrists: not
  // through the street's wall.
  cuffs() {
    if (!this.ctx || this.muted) return;
    const out = this.master, t0 = this.ctx.currentTime;
    for (const [s, n] of [[0, 7], [0.45, 6]]) {
      for (let i = 0; i < n; i++) {
        const t = t0 + s + i * 0.024 * (1 + i * 0.1);
        this._burst(out, t, { f: 4600, q: 4, v: 0.45, a: 0.0004, len: 0.014 });
        this._tone(out, t, { f: 3150, v: 0.06, len: 0.025 });
      }
    }
  }

  // The street around you, every frame. level 0..1 (0 off); birds: daytime.
  ambience(dt, level, birds) {
    if (!this.ctx) return;
    if (level !== this.ambLevel) {
      this.ambLevel = level;
      this.bedGain.gain.setTargetAtTime(level * 0.05, this.ctx.currentTime, 0.8);
    }
    if (!level || this.muted) return;
    if ((this.birdT = (this.birdT ?? 0.4) - dt) <= 0) {
      this.birdT = 0.6 + Math.random() * 2.6;
      if (birds) this._bird(level);
    }
    if ((this.carT = (this.carT ?? 1.5) - dt) <= 0) {
      this.carT = 2.5 + Math.random() * 5;
      this._farCar(level);
    }
  }
  // 1 in the driver's seat with the doors shut, 0 out in the street.
  setInside(k) {
    if (!this.ctx || k === this.insideK) return;
    this.insideK = k;
    const t = this.ctx.currentTime;
    this.wall.frequency.setTargetAtTime(k ? 1100 : 20000, t, 0.06);
    this.outside.gain.setTargetAtTime(k ? 0.5 : 1, t, 0.06);
  }
  // A bird in a tree somewhere off to one side: chirps, a trill, a two-note whistle
  // or chatter.
  _bird(level) {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const out = this._at(null, level * (0.25 + Math.random() * 0.75), (Math.random() * 2 - 1) * 0.8);
    if (!out) return;
    const note = (t, f0, f1, len, v) => this._tone(out, t, { f: f0, f1, v, a: len * 0.25, len: len * 0.75 });
    const r = Math.random(), f = 2600 + Math.random() * 2400, v = 0.08;
    if (r < 0.3) {
      for (let i = 0, n = 2 + ((Math.random() * 4) | 0); i < n; i++) {
        const t = t0 + i * (0.1 + Math.random() * 0.06);
        note(t, f * 0.8, f * 1.25, 0.035, v);
        note(t + 0.035, f * 1.25, f * 0.9, 0.03, v * 0.7);
      }
    } else if (r < 0.55) {
      for (let i = 0, n = 8 + ((Math.random() * 8) | 0); i < n; i++) note(t0 + i * 0.042, f * 1.15, f * 0.85, 0.032, v * (0.5 + 0.5 * Math.sin((Math.PI * (i + 0.5)) / n)));
    } else if (r < 0.8) {
      note(t0, f * 0.9, f * 1.02, 0.18, v * 0.8);
      note(t0 + 0.24, f * 0.78, f * 0.7, 0.22, v * 0.8);
    } else {
      for (let i = 0, n = 4 + ((Math.random() * 5) | 0), t = t0; i < n; i++, t += 0.06 + Math.random() * 0.09) note(t, f * (0.8 + Math.random() * 0.5), f * (0.7 + Math.random() * 0.4), 0.025 + Math.random() * 0.02, v * 0.8);
    }
  }
  // A car going by a street or two away: a swell of road noise drifting across,
  // its pitch dropping as it passes.
  _farCar(level) {
    const ctx = this.ctx, t = ctx.currentTime, len = 3 + Math.random() * 3, side = Math.random() < 0.5 ? -1 : 1;
    const out = this._at(null, level * (0.3 + Math.random() * 0.7));
    if (!out) return;
    const src = ctx.createBufferSource();
    src.buffer = this.bedNoise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(560, t);
    f.frequency.exponentialRampToValueAtTime(330, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045, t + len * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    let last = g;
    if (ctx.createStereoPanner) {
      const pn = ctx.createStereoPanner();
      pn.pan.setValueAtTime(side * 0.7, t);
      pn.pan.linearRampToValueAtTime(-side * 0.7, t + len);
      g.connect(pn);
      last = pn;
    }
    src.connect(f).connect(g);
    last.connect(out);
    src.start(t, Math.random() * 2);
    src.stop(t + len + 0.05);
  }
}
