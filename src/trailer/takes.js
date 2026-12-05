// The trailer's takes. Each: setup(T) puts the game where the take starts and calls
// T.recStart(); pre/post(dt, t) run around every game step; done(t) ends the capture.
const g = window.__game;
const SCHOOL_AT = { x: 161, z: 120 };

// ------------------------------------------------------------------ cameras
// In the car's frame: +x its left, +y up, +z forward.
export function attached(T, pos, at, fov, o = {}) {
  const sp = o.lag ? new T.Smooth(o.lag) : null, sa = o.lag ? new T.Smooth(o.lag * 1.4) : null;
  return (t, dt) => {
    const car = o.car ? o.car() : g.player;
    const p = typeof pos === 'function' ? pos(t) : pos, a = typeof at === 'function' ? at(t) : at;
    let P = T.carPt(car, ...p), A = T.carPt(car, ...a, T.V());
    if (sp) {
      P = sp.go(P, dt).clone();
      A = sa.go(A, dt).clone();
    }
    if (o.shake) P.add(T.hand(t * (o.hz || 1) + (o.ph || 0), o.shake));
    T.look(P, A, typeof fov === 'function' ? fov(t) : fov, o.roll || 0);
    return { cockpit: !!o.cockpit, front: o.front, drink: o.drink ?? false, fx: o.fx, dark: o.dark, after: false };
  };
}
// Fixed in the world, panning to keep the car in frame.
export function fixed(T, pos, fov, o = {}) {
  const sa = new T.Smooth(o.pan || 5);
  return (t, dt) => {
    const car = o.car ? o.car() : g.player;
    const A = sa.go(T.carPt(car, ...(o.aim || [0, 0.9, 0])), dt).clone();
    const P = T.V(...(typeof pos === 'function' ? pos(t) : pos));
    if (o.shake) P.add(T.hand(t * (o.hz || 1), o.shake));
    T.look(P, A, typeof fov === 'function' ? fov(t) : fov, o.roll || 0);
    return { cockpit: false, drink: false, fx: o.fx, dark: o.dark, after: false };
  };
}
const game = () => ({}); // leave the game's own camera alone

// Camera by time window: [[t0, fn], ...]
const cut = (list) => (t, dt) => {
  let f = list[0][1];
  for (const [t0, fn] of list) if (t >= t0) f = fn;
  return f(t, dt);
};

// Put Dad's car somewhere with fresh traffic around it, mid-run and drunk.
function stage(T, { x, z, yaw, speed = 0, bac = 0.12, shots = 10, traffic = 18 }) {
  T.hud(false);
  g.startSim();
  g.intro.finish();
  const p = g.player;
  p.place(x, z, yaw);
  p.vx = Math.sin(yaw) * speed;
  p.vz = Math.cos(yaw) * speed;
  g.clearCars(true);
  g.city.start({ traffic, cops: 0 });
  g.drunk.reset(bac);
  g.drunk.shots = shots + 2;
  g.swigs = shots;
  g.bottle = Math.max(0.04, 1 - shots * 0.032);
  if (g.drinkView) g.drinkView.setLevel(g.bottle);
  g.nextDrink = 999;
  g.simT = 40 + shots * 5;
  g.talk.cool = 0;
  g.talk.factT = 0;
  g.hud.kidLine('', '', '');
  return p;
}
// A unit `back` metres behind the player, lights on, chasing.
function chaser(T, back = 20, why = 'Ran a red light') {
  const p = g.player, C = g.city;
  const c = C.spawnCop(false, 20, 300);
  c.car.place(p.x - Math.sin(p.yaw) * back, p.z - Math.cos(p.yaw) * back, p.yaw);
  c.car.vx = p.vx;
  c.car.vz = p.vz;
  c.drv.pts = [];
  c.drv.replan();
  C.startPursuit(c, why);
  return c;
}

export const TAKES = {
  // The opening scene as the game plays it, then the first seconds of the drive.
  intro: {
    async setup(T) {
      T.hud(false);
      g.startSim();
      T.recStart();
    },
    done: (t) => t > 15.5,
  },

  // The run as you'd play it on a computer: the opening scene, then the game's own camera
  // (cams 'fp': first person, 'tp': the chase cam) and HUD, the shots on the game's own
  // timer. Autopilot at the wheel, through the drunk filter.
  play: {
    async setup(T, o) {
      this.T = T;
      this.o = o;
      this.go = null;
      T.flag('tl-nolb', false);
      T.flag('tl-nokeys', !!o.nokeys);
      T.flag('tl-nocar', !!o.nocar);
      T.flag('tl-noact', false);
      T.hud(true);
      g.startSim();
      T.recStart();
      const fx = o.fx ?? 0.75;
      // The opening scene stays sharp (the vodka has to read); the drive gets the drunk filter.
      const intro = { fx: o.introFx ?? 0.2, after: false };
      const drive = { fx, dark: o.dark ?? 0.8, after: false };
      // cops: false: no police, so the run is just the drive to school.
      if (o.cops === false) noCops();
      // school: pull up at the school and stop (the game ends the run there); the end
      // screen stays hidden.
      T.flag('tl-noend', !!o.school);
      this.stopT = null;
      // cam2: another camera on the same run from `at` seconds into the drive. The game's
      // own camera stays in first person, so the run is the same frame for frame.
      const c2 = o.cam2;
      const spec = c2 && {
        fixed: () => fixed(T, c2.pos, c2.fov || 35, { aim: c2.aim || [0, 0.8, 0], pan: c2.pan || 6, fx: c2.fx ?? 0.2 }),
        car: () => attached(T, c2.pos, c2.aim, c2.fov || 40, { lag: c2.lag, shake: c2.shake, fx: c2.fx ?? 0.25 }),
        kids: () => kidsCam(T),
      }[c2.kind];
      T.camera((t, dt) => {
        if (this.go === null) return intro;
        if (spec && t - this.go >= (c2.at || 0)) {
          T.hud(!!c2.hud);
          return (this.c2 ||= spec())(t, dt);
        }
        return drive;
      });
    },
    pre(dt, t) {
      if (this.go === null && g.mode === 'sim') {
        this.go = t;
        g.rig.set(this.o.cams === 'tp' ? 'chase' : 'cockpit', g.player);
        this.T.setAuto({ cruise: this.o.cruise ?? 17, target: SCHOOL_AT, pursuit: this.o.fast !== false });
        if (this.o.cops === false) noCops();
      }
      if (this.o.school && this.go !== null) this.dropOff(t);
    },
    // Down the avenue toward the school, then brake to a stop at its kerb.
    dropOff(t) {
      const A = T_auto(), p = g.player, o = this.o;
      if (this.stopT === null && g.mode !== 'sim') this.stopT = t;
      if (!A || !A.on || this.stopT !== null) return;
      const s = o.stop || { x: 150.9, z: 119 };
      const onAve = Math.abs(p.x - 153) < 9 && p.z < s.z + 4 && Math.abs(Math.sin(p.yaw)) < 0.5 && Math.cos(p.yaw) > 0;
      const left = s.z - p.z;
      if (!onAve || left > (o.brakeAt ?? 90)) return;
      const vT = Math.sqrt(2 * (o.decel ?? 4.5) * Math.max(0, left));
      const u = p.u || p.speed || 0;
      A.override = {
        steer: aimAt(p, s.x, p.z + 14),
        throttle: u < vT - 1.5 ? 0.45 : 0,
        brake: left < 1 ? 1 : u > vT + 0.5 ? Math.min(1, (u - vT) * 0.35) : 0,
        handbrake: 0,
      };
    },
    done(t) {
      if (this.stopT !== null) return t - this.stopT > (this.o.tail ?? 2.5);
      return this.go !== null && t - this.go > (this.o.len ?? 32);
    },
  },

  // Test: autopilot and a reel of camera styles.
  drive: {
    async setup(T) {
      T.hud(false);
      g.startSim();
      g.intro.finish();
      T.setAuto({ cruise: 12, target: SCHOOL_AT });
      g.rig.set('chase', g.player);
      T.recStart();
      const E = T.EYE;
      const cams = [
        [0, attached(T, [2.0, 0.65, 6.8], [0, 0.9, 0], 40, { lag: 3, shake: 0.03 })],
        [4, game],
        [8, attached(T, [0.1, 1.2, -0.15], [0, 1.12, -1.05], 62, { cockpit: true, front: false, drink: false })],
        [12, attached(T, [0, 14, -12], [0, 0, 8], 45, { lag: 2 })],
        [16, attached(T, [E.x, E.y, E.z], [-0.05, 1.34, 0.381], 16, { cockpit: true })],
        [20, attached(T, [5.5, 1.0, 1.0], [0, 0.8, 0.5], 45, { lag: 4, shake: 0.04 })],
        [24, (t, dt) => (g.cine ? {} : attached(T, [-1.2, 0.5, -5.5], [0, 1, 4], 50)(t, dt))],
        [28, game],
      ];
      T.camera(cut(cams));
      this.T = T;
    },
    pre(dt, t) {
      const want = t >= 4 && t < 8 ? 'cockpit' : 'chase';
      if (g.rig.mode !== want && !g.cine) g.rig.set(want, g.player);
    },
    done: (t) => t > 32,
  },

  // Police: a unit on Dad's tail down the avenue, he pulls over, gets out with the gun.
  // cams: 'ext' (outside angles) or 'int' (the kids, the whole way). Same run either way,
  // so the two can be cut together.
  chase: {
    async setup(T, o) {
      const cams = o.cams || 'ext';
      const gameCam = cams === 'fp' || cams === 'tp';
      stage(T, { x: -1.75, z: -215, yaw: 0, speed: 23, bac: 0.14, shots: 12, traffic: 14 });
      if (gameCam) gameView(T, cams, o);
      this.cop = chaser(T, 18);
      T.setAuto({ cruise: 19, target: { x: 0, z: 240 }, pursuit: true });
      this.ev = {};
      this.stopAt = o.stopAt ?? 10;
      const cop = () => this.cop.car;
      const self = this;
      T.recStart();
      T.camera((t, dt) => {
        const ev = self.ev;
        if (cams === 'int') return (self.kc ||= kidsCam(T))(t, dt);
        if (gameCam) return { fx: ev.out === undefined ? o.fx ?? 0.5 : o.fxOut ?? 0.35, dark: o.dark ?? 0.6, after: false };
        if (ev.out !== undefined) {
          const u = t - ev.out;
          if (u < 2.6) return { fx: 0.45, after: false }; // the game's own view of him getting out
          if (u < 6.2) return (self.wide ||= standoffWide(T, self))(t, dt);
          return { fx: 0.35, after: false }; // over his shoulder, gun up
        }
        if (t < 3.2) return (self.c1 ||= fixed(T, [-6.6, 0.45, -140], 26, { aim: [0, 0.7, 1.5], pan: 8, fx: 0.15 }))(t, dt);
        if (t < 6.4) return (self.c2 ||= attached(T, [0.45, 1.95, -0.6], [0, 1.2, 30], 48, { car: cop, lag: 6, shake: 0.02, fx: 0.15 }))(t, dt);
        return (self.c4 ||= attached(T, [3.6, 0.6, 4.5], [0, 0.9, -4], 40, { lag: 4, fx: 0.25 }))(t, dt);
      });
    },
    pre(dt, t) {
      const A = T_auto(), ev = this.ev, sh = g.shoot, p = g.player;
      if (t >= this.stopAt && A && A.on && !A.override) A.override = { steer: 0, throttle: 0, brake: 1, handbrake: 0 };
      if (A && A.override && ev.out === undefined) A.override.steer = aimAt(p, p.x + Math.sin(p.yaw) * 30, p.z + Math.cos(p.yaw) * 30) * 0.5;
      if (ev.out === undefined && t >= this.stopAt && sh.canExit()) {
        sh.exit();
        ev.out = t;
        if (A) A.on = false;
      }
      if (ev.out !== undefined) {
        const u = t - ev.out;
        // Turn to the nearest officer once they're out, and bring the gun up.
        const live = sh.cops.filter((x) => x.hp > 0);
        const ofc = live.sort((a, b) => Math.hypot(a.x - sh.me.x, a.z - sh.me.z) - Math.hypot(b.x - sh.me.x, b.z - sh.me.z))[0];
        if (ofc && u > 1.0) {
          let d = Math.atan2(ofc.x - sh.me.x, ofc.z - sh.me.z) - sh.camYaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          sh.camYaw += d * Math.min(1, dt * 3);
        }
        sh.camPitch = 0.05;
        g.input.look.held = u > 2.0 ? 2 : 0;
      }
    },
    done(t) {
      return this.ev.out !== undefined && t - this.ev.out > 9.5;
    },
  },

  // The crash: late in the run, westbound on the cross street at 60+ mph, drifting over
  // the corner into the signal pole. cams: 'ext' (low, behind the pole, head-on),
  // 'side' (low, from the sidewalk), 'pov' (the game's cockpit view), 'int' (the kids).
  crash: {
    async setup(T, o) {
      const cams = o.cams || 'ext';
      this.o = o;
      T.flag('tl-notalk', o.talk === false);
      stage(T, { x: 70, z: -83.25, yaw: -Math.PI / 2, speed: o.speed ?? 31, bac: 0.19, shots: 20, traffic: o.traffic ?? 10 });
      T.setAuto({ cruise: 19, target: { x: -234, z: -78 }, pursuit: true });
      this.pole = o.pole || { x: -10, z: -88 };
      this.turnX = o.turnX ?? 45;
      this.vmax = o.vmax ?? 32.5;
      this.hitT = null;
      this.direct = true; // staging: no drunk lag on the wheel, so the hit lands every run
      // Clear the lanes he crosses (the queue at the avenue's red light, anyone ahead of him).
      const C = g.city;
      for (const d of C.civs.slice()) {
        const c = d.car;
        const queue = c.x > -8 && c.x < 0.5 && c.z > -260 && c.z < -84;
        const ahead = c.z > -87 && c.z < -78 && c.x > -40 && c.x < 75;
        if (queue || ahead || Math.hypot(c.x + 10, c.z + 88) < 35) C.remove(C.civs, d);
      }
      const self = this;
      const imp = g.impair, proc = imp.process.bind(imp);
      imp.process = (raw, dt, bac) => (self.direct ? Object.assign({}, raw) : proc(raw, dt, bac));
      const gameCam = cams === 'pov' || cams === 'tp';
      if (gameCam) gameView(T, cams === 'pov' ? 'fp' : 'tp', o);
      const views = {
        ext: () => fixed(T, o.cpos || [-17.5, 0.42, -88.6], o.fov || 30, { aim: [0, 0.6, 1.0], pan: 7, fx: 0.15 }),
        side: () => fixed(T, o.cpos || [-11.4, 0.5, -95.5], o.fov || 42, { aim: [0, 0.6, 0.5], pan: 6, fx: 0.15 }),
        int: () => kidsCam(T),
      };
      T.recStart();
      T.camera((t, dt) => {
        if (gameCam) return { fx: o.fx ?? 0.5, dark: o.dark ?? 0.5, after: false };
        return (self.cv ||= views[cams]())(t, dt);
      });
    },
    pre(dt, t) {
      const A = T_auto(), p = g.player;
      if (A && !p.wrecked) {
        // Foot down; hold the lane, then drift over the corner into the pole.
        const turn = p.x < this.turnX;
        A.override = { steer: aimAt(p, turn ? this.pole.x : p.x - 40, turn ? this.pole.z : -83.25), throttle: Math.max(0, Math.min(1, (this.vmax - p.u) * 0.5)), brake: 0, handbrake: 0 };
      }
      if (this.hitT === null && p.wrecked) {
        this.hitT = t;
        if (A) A.on = false;
      }
    },
    done(t) {
      return this.hitT !== null && t - this.hitT > (this.o.tail ?? 3.4);
    },
  },

  // The arrival: up the avenue to Maple Street Preschool, over the SCHOOL marking, past the
  // school-zone sign, and a hard stop in the yellow drop-off lane (the game ends the run
  // there; its end screen stays hidden). The same run from any camera, frame for frame:
  // cams 'fp' / 'tp' (the game's own view and HUD), 'kids', or 'still' (o.pos looking at
  // o.at, world points; o.pos2 dollies there).
  arrive: {
    async setup(T, o) {
      this.o = o;
      const cams = o.cams || 'fp';
      stage(T, { x: o.x0 ?? 161.25, z: o.z0 ?? 212, yaw: Math.PI, speed: o.speed ?? 16, bac: o.bac ?? 0.12, shots: o.shots ?? 9, traffic: o.traffic ?? 8 });
      noCops();
      g.talk.cool = o.talkAt ?? 0.8; // then Mia: "There's my school!" (every camera)
      g.talk.next.near = 1;
      g.talk.once.add('drunk');
      T.flag('tl-noend', true);
      T.setAuto({ cruise: o.cruise ?? 17, target: SCHOOL_AT, pursuit: true });
      this.stopT = null;
      const gameCam = cams === 'fp' || cams === 'tp';
      if (gameCam) gameView(T, cams, o);
      const make = { still: () => still(T, o.pos, o.at, o.fov || 35, o), kids: () => kidsCam(T) }[cams];
      T.recStart();
      T.camera((t, dt) => {
        if (gameCam) return { fx: o.fx ?? 0.6, dark: o.dark ?? 0.7, after: false, marker: false };
        return { ...(this.cv ||= make())(t, dt), marker: false };
      });
    },
    pre(dt, t) {
      const A = T_auto(), p = g.player, o = this.o;
      if (this.stopT === null && g.mode !== 'sim') this.stopT = t;
      if (!A || !A.on || this.stopT !== null) return;
      // Hold the kerb lane at speed, then brake hard for a stop by the doors.
      const sx = o.sx ?? 161.25, sz = o.sz ?? 121;
      const left = p.z - sz, u = p.u || 0;
      const vT = Math.min(o.cruise ?? 17, Math.sqrt(2 * (o.decel ?? 6.5) * Math.max(0, left - 0.5)));
      A.override = {
        steer: aimAt(p, sx, p.z - 16),
        throttle: Math.max(0, Math.min(1, (vT - u) * 0.5)),
        brake: left < 0.6 ? 1 : Math.max(0, Math.min(1, (u - vT) * 0.45)),
        handbrake: 0,
      };
    },
    done(t) {
      if (this.stopT !== null) return t - this.stopT > (this.o.tail ?? 2);
      return t > (this.o.len ?? 16);
    },
  },
};
// The game's own camera and HUD, as a player sees it: 'fp' first person, 'tp' the chase cam.
function gameView(T, cams, o = {}) {
  T.hud(true);
  T.flag('tl-noact', false);
  T.flag('tl-nokeys', !!o.nokeys);
  T.flag('tl-nocar', !!o.nocar);
  g.hud.message('', '', 0);
  g.rig.set(cams === 'fp' ? 'cockpit' : 'chase', g.player);
}
// Looking back at the kids from the front passenger side, lights and all.
function kidsCam(T) {
  return attached(T, [0.1, 1.2, -0.15], [0, 1.12, -1.05], 62, { cockpit: true, front: false, fx: 0.4, dark: 0.7, shake: 0.012, hz: 2 });
}
// Side-on wide of the standoff: Dad by his car, the unit behind, a slow push in.
function standoffWide(T, self) {
  let P0 = null, A0 = null, t0 = 0;
  return (t, dt) => {
    const sh = g.shoot, me = sh.me, c = self.cop.car, car = g.player;
    if (!P0) {
      const mx = (me.x + c.x) / 2, mz = (me.z + c.z) / 2;
      let dx = c.x - me.x, dz = c.z - me.z;
      const L = Math.hypot(dx, dz) || 1;
      let nx = -dz / L, nz = dx / L;
      if ((me.x - car.x) * nx + (me.z - car.z) * nz < 0) (nx = -nx), (nz = -nz);
      P0 = T.V(mx + nx * 9, 1.0, mz + nz * 9);
      A0 = T.V(mx, 1.15, mz);
      t0 = t;
    }
    const P = P0.clone().lerp(A0, 0.14 * T.smooth((t - t0) / 3.6));
    T.look(P, A0, 36);
    return { cockpit: false, drink: false, fx: 0.2, after: false };
  };
}
// No police on this run: clear the patrols and send no new ones (the game raises
// nCops every step, so it's pinned at 0).
function noCops() {
  const C = g.city;
  for (const c of C.cops.slice()) C.remove(C.cops, c);
  Object.defineProperty(C, 'nCops', { get: () => 0, set() {}, configurable: true });
}
// Fixed in the world, looking at a fixed point; `o.pos2` dollies there over `o.dolly` s.
function still(T, pos, at, fov, o = {}) {
  const P0 = T.V(...pos), P1 = o.pos2 ? T.V(...o.pos2) : null, A = T.V(...at);
  return (t) => {
    const P = P1 ? P0.clone().lerp(P1, T.smooth(Math.min(1, t / (o.dolly || 8)))) : P0;
    T.look(P, A, fov, 0);
    return { cockpit: false, drink: false, fx: o.fx ?? 0.15, after: false };
  };
}
// Wheel position that steers a car at a world point (pure pursuit, as the city drivers do).
function aimAt(car, x, z) {
  const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
  const dx = x - car.x, dz = z - car.z;
  const lf = dx * sy + dz * cy, ll = dx * cy - dz * sy;
  const kappa = (2 * Math.sin(Math.atan2(ll, lf))) / Math.max(3, Math.hypot(dx, dz));
  const ang = Math.atan(car.wb * kappa) + 0.1 * (Math.max(0, car.u) * kappa - car.r);
  return Math.max(-1, Math.min(1, ang / car.maxSteerAt(car.u)));
}
const T_auto = () => window.__tl.auto;
