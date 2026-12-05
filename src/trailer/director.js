// Trailer capture director (dev only, never shipped). Loaded into a running game by
// the capture script with virtual time on (__vt). Each output frame is SUB game steps
// of 1/240 s (8 at 30 fps, 4 at 60, set with rate()); the first EXPO are drawn and
// averaged (a 180-degree shutter) into a 2D canvas laid over the game's canvas, so the
// screenshot gets motion blur and the HTML overlays on top. Shots (takes) are small
// scripts: setup, per-step actions and a camera. Every call into the game's Audio is
// logged for an offline re-render.
import * as THREE from 'three';
import { CityDriver } from '../traffic.js';
import * as R from '../roads.js';
import { EYE, setCockpitView } from '../carModel.js';
import { SEATS } from '../kids.js';
import { visuals } from '../drunk.js';

const g = window.__game, VT = window.__vt, renderer = window.__renderer;
const cam = g.rig.camera;
const STEP = 1 / 240;
let SUB = 8, EXPO = 4;
const FXU = ['uDouble', 'uBlur', 'uWarp', 'uVignette', 'uDesat', 'uChroma', 'uHit', 'uDark'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => clamp(t, 0, 1);
const smooth = (t) => ((t = clamp01(t)), t * t * (3 - 2 * t));
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _w = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = V(0, 1, 0);

// ------------------------------------------------------------------ page
const css = document.createElement('style');
css.textContent = `
  #intro-skip, #cine-skip, #fps, #cam-label { display: none !important; }
  body.tl-nolb #intro .lb, body.tl-nokeys #keys, body.tl-noact #act { display: none !important; }
  body.tl-nohud #hud { display: none !important; }
  body.tl-nocar #car-panel { visibility: hidden !important; } /* keeps its space: nothing else moves */
  body.tl-notalk #talk { display: none !important; }
  body.tl-nocine #cine { display: none !important; }
  body.tl-nofact #fact-card { display: none !important; }
  body.tl-noend #end { display: none !important; }
  body.tl-cineclear #cine .bar { background: linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0)) !important; }
  body.tl-cineclear #cine .bar.top { background: transparent !important; }
  #tl-acc { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; pointer-events: none; }
`;
document.head.appendChild(css);
document.body.classList.add('tl-nolb', 'tl-nokeys', 'tl-noact', 'tl-nofact');
const glc = renderer.domElement;
const acc = document.createElement('canvas');
acc.id = 'tl-acc';
glc.parentNode.appendChild(acc);
const actx = acc.getContext('2d', { alpha: false });
function fitAcc() {
  if (acc.width !== glc.width || acc.height !== glc.height) {
    acc.width = glc.width;
    acc.height = glc.height;
  }
}

// ------------------------------------------------------------------ audio log
const AUD = { on: false, t0: 0, log: [], cams: [], last: {}, ambDt: 0 };
const CONT = new Set(['update', 'setSiren', 'setInside', 'ambience']);
function ser(v) {
  if (v == null || typeof v !== 'object') return v;
  if ('rpm' in v) return { rpm: +(+v.rpm).toFixed(1), speed: +(+v.speed).toFixed(3), slip: +(+(v.slip || 0)).toFixed(3), wrecked: !!v.wrecked };
  if ('x' in v && 'z' in v) return { x: +(+v.x).toFixed(3), y: +(+(v.y || 0)).toFixed(3), z: +(+v.z).toFixed(3) };
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return null;
  }
}
{
  const A = g.audio, P = Object.getPrototypeOf(A);
  for (const k of Object.getOwnPropertyNames(P)) {
    if (k === 'constructor' || k === 'init' || k === 'setMuted' || k.startsWith('_') || typeof P[k] !== 'function') continue;
    const f = P[k];
    A[k] = function (...args) {
      if (AUD.on) {
        const t = (VT.now - AUD.t0) / 1000;
        let a = args, skip = false;
        if (CONT.has(k)) {
          if (k === 'ambience') AUD.ambDt += args[0];
          const L = AUD.last[k];
          if (L !== undefined && t - L < 1 / 60 - 1e-6) skip = true;
          else {
            AUD.last[k] = t;
            if (k === 'ambience') {
              a = [AUD.ambDt, args[1], args[2]];
              AUD.ambDt = 0;
            }
          }
        }
        if (!skip) AUD.log.push({ t: +t.toFixed(5), k, a: a.map(ser) });
      }
      return f.apply(this, args);
    };
  }
}

// ------------------------------------------------------------------ autopilot
// Dad's car driven by the city's own traffic driver, through the drunk impairment
// filter (the driver's wheel and pedals go in as if they were the keyboard).
class Auto {
  constructor(car, { cruise = 11, target = null, pursuit = false } = {}) {
    this.car = car;
    this.drv = new CityDriver(car, { cruise });
    this.drv.target = target;
    this.drv.pursuit = pursuit;
    this.drv.stopLimit = () => Infinity; // he runs the lights
    this.on = true;
    this.override = null; // { steer, throttle, brake, handbrake } wins when set
  }
  feed(dt, st) {
    const car = this.car, d = this.drv;
    if (!this.on) return;
    const save = { ...car.input };
    d.update(dt, g.time, g.cars);
    const want = { steer: car.input.steer, throttle: car.input.throttle, brake: car.input.brake, handbrake: car.input.handbrake };
    Object.assign(car.input, save);
    if (this.override) Object.assign(want, this.override);
    // The game scales the wheel down at speed; undo that so the driver's steer is what reaches the car.
    const u = Math.abs(car.u || 0);
    const lim = Math.max(0.3, Math.min(1, (9.5 * car.wb) / (Math.max(1, u * u) * car.maxSteerAt(u))));
    st.steer = want.steer / lim;
    st.throttle = want.throttle;
    st.brake = want.brake;
    st.handbrake = want.handbrake;
  }
}
const inp = g.input;
const realInpUpdate = inp.update.bind(inp);
let auto = null;
inp.update = (dt) => {
  realInpUpdate(dt);
  if (auto && g.player === auto.car) auto.feed(dt, inp.state);
};

// ------------------------------------------------------------------ camera helpers
const carPt = (car, x, y, z, out = V()) => {
  car.mesh.root.updateMatrixWorld();
  return car.mesh.root.localToWorld(out.set(x, y, z));
};
function look(pos, at, fov, roll = 0) {
  cam.position.copy(pos);
  cam.quaternion.setFromRotationMatrix(_m.lookAt(pos, at, _up));
  if (roll) cam.rotateZ(roll);
  cam.fov = fov;
  cam.updateProjectionMatrix();
}
// Smoothed follower for a camera position and aim (critically damped).
class Smooth {
  constructor(w = 4) {
    this.w = w;
    this.p = null;
    this.v = V();
  }
  go(target, dt) {
    if (!this.p) {
      this.p = target.clone();
      return this.p;
    }
    const w = this.w;
    _w.copy(target).sub(this.p).multiplyScalar(w * w).addScaledVector(this.v, -2 * w).multiplyScalar(dt);
    this.v.add(_w);
    this.p.addScaledVector(this.v, dt);
    return this.p;
  }
}
// Handheld drift: smooth noise from summed sines.
const hand = (t, s = 1) => V(Math.sin(t * 1.3 + 0.4) * 0.6 + Math.sin(t * 2.9 + 1.7) * 0.3, Math.sin(t * 1.7 + 2.2) * 0.5 + Math.sin(t * 3.7) * 0.2, Math.sin(t * 1.1 + 4.1) * 0.5).multiplyScalar(s);

// ------------------------------------------------------------------ stepping
const TL = (window.__tl = {
  g, VT, AUD, THREE, R, EYE, SEATS, setCockpitView, visuals, carPt, look, Smooth, hand, V, lerp, smooth, clamp01,
  take: null,
  t: 0, // seconds since the take's capture started (or negative in pre-roll)
  frameN: 0,
  get auto() {
    return auto;
  },
  setAuto(opts) {
    auto = opts ? new Auto(g.player, opts) : null;
    return auto;
  },
  hud(on) {
    document.body.classList.toggle('tl-nohud', !on);
  },
  // Output frame rate: 30 (8 steps a frame, 4 drawn) or 60 (4 steps, 2 drawn).
  rate(fps, expo) {
    SUB = Math.round(240 / fps);
    EXPO = expo ?? Math.max(1, SUB / 2);
    return [SUB, EXPO];
  },
  flag(name, on) {
    document.body.classList.toggle(name, !!on);
  },
});

let camOver = null; // per-frame camera function
TL.camera = (fn) => (camOver = fn);

function sub(render) {
  const ms = STEP * 1000;
  VT.fire(VT.now + ms);
  VT.now += ms;
  const tk = TL.take;
  if (tk && tk.pre) tk.pre(STEP, TL.t);
  g.update(STEP);
  if (tk && tk.post) tk.post(STEP, TL.t);
  TL.t += STEP;
  if (!render) return;
  let saved = null, view = null, drink = null, fx = null, marker = null;
  if (camOver) {
    saved = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    const r = camOver(TL.t, STEP) || {};
    const m = g.player && g.player.mesh;
    if (m && r.cockpit !== undefined && m.cockpit) {
      view = { c: m.cockpit.visible, e: m.exterior.visible, f: m.kids ? m.kids.front.visible : null };
      setCockpitView(m, r.cockpit);
      if (r.front !== undefined && m.kids) m.kids.front.visible = r.front;
    }
    if (r.marker === false && g.marker && g.marker.visible) {
      marker = true;
      g.marker.visible = false;
    }
    if (r.drink === false && g.drinkPass.enabled) {
      drink = true;
      g.drinkPass.enabled = false;
    }
    if (r.fx !== undefined) {
      const u = g.drunkPass.uniforms;
      fx = { after: g.afterPass.enabled };
      for (const k of FXU) fx[k] = u[k].value;
      for (const k of FXU) if (k !== 'uDark' && k !== 'uHit') u[k].value *= r.fx;
      if (r.dark !== undefined) u.uDark.value *= r.dark;
      if (r.fx < 0.5) g.afterPass.enabled = false;
    }
    if (r.after === false) {
      if (!fx) fx = { after: g.afterPass.enabled, keep: true };
      g.afterPass.enabled = false;
    }
  }
  cam.updateMatrixWorld();
  TL.shotCam = Array.from(cam.matrixWorld.elements, (v) => +v.toFixed(3));
  g.beforeRender(renderer);
  window.__tick(0, STEP);
  if (drink) g.drinkPass.enabled = true;
  if (marker) g.marker.visible = true;
  if (fx) {
    const u = g.drunkPass.uniforms;
    if (!fx.keep) for (const k of FXU) u[k].value = fx[k];
    g.afterPass.enabled = fx.after;
  }
  if (view) {
    const m = g.player.mesh;
    m.cockpit.visible = view.c;
    m.exterior.visible = view.e;
    if (m.kids) m.kids.front.visible = view.f;
  }
  if (saved) {
    cam.position.copy(saved.p);
    cam.quaternion.copy(saved.q);
    cam.fov = saved.fov;
    cam.updateProjectionMatrix();
  }
}

// Advance without drawing (seconds of game time).
TL.skip = (secs) => {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) sub(false);
  VT.syncAnims();
};

// One output frame (SUB steps): returns a little status for the log.
TL.frame = () => {
  fitAcc();
  for (let k = 0; k < SUB; k++) {
    const render = k < EXPO;
    sub(render);
    if (render) {
      actx.globalAlpha = 1 / (k + 1);
      actx.drawImage(glc, 0, 0, acc.width, acc.height);
    }
    if (k === 0 && AUD.on && TL.shotCam) AUD.cams.push([+TL.t.toFixed(4), ...TL.shotCam]);
  }
  VT.syncAnims();
  TL.frameN++;
  const p = g.player;
  return { f: TL.frameN, t: +TL.t.toFixed(3), mode: g.mode, cam: g.rig.mode, bac: +g.drunk.bac.toFixed(3), mph: p ? Math.round(p.speed * 2.237) : 0, x: p ? +p.x.toFixed(1) : 0, z: p ? +p.z.toFixed(1) : 0, swig: !!g.swig, cine: !!g.cine, chase: !!(g.city && g.city.cops.some((c) => c.state === 'pursuit')), done: !!(TL.take && TL.take.done && TL.take.done(TL.t)) };
};

// Start recording sound from now (t = 0 of the take).
TL.recStart = () => {
  AUD.on = true;
  AUD.t0 = VT.now;
  AUD.log = [];
  AUD.cams = [];
  AUD.last = {};
  AUD.ambDt = 0;
  TL.t = 0;
  TL.frameN = 0;
};
// First static collider along a ray (circle of radius r), or null.
TL.probe = async (x, z, dx, dz, maxD = 80, r = 1) => {
  const W = await import('../worldQuery.js');
  const L = Math.hypot(dx, dz), o = {};
  for (let d = 0; d < maxD; d += 0.25) if (W.collideCircle(x + (dx / L) * d, z + (dz / L) * d, r, o)) return { d, x: x + (dx / L) * d, z: z + (dz / L) * d, k: o.k, nx: o.nx, nz: o.nz };
  return null;
};
TL.audioLog = () => JSON.stringify({ log: AUD.log, cams: AUD.cams });

TL.run = async (name, opts = {}) => {
  const mod = await import(/* @vite-ignore */ `./takes.js?v=${Date.now()}`);
  const take = mod.TAKES[name];
  if (!take) throw new Error('no take ' + name);
  TL.take = take;
  camOver = null;
  auto = null;
  TL.t = 0;
  await take.setup(TL, opts);
  return 'ok';
};
export default TL;
