// The opening scene of the school run, before you drive off. The front door opens,
// Mia and Leo run out to the car with their backpacks, cheering (it's their first
// day of preschool), and climb into the back, you follow with the bottle, walk round
// the front and get in, take a swig, and the kids ask what you're drinking. Captions
// tell the story on the way out. About 14 seconds (the timeline below runs 1.5x
// outside, 1.15x in the car); a click, Enter or Space skips it.
// The car is parked and still, so everything happens in its frame: +x is its left
// (the street side), +z forward, and the house is off its right side (-x).
import * as THREE from 'three';
import { seatKid, seatDriver, kidSeatY, SEATS, KIDS } from './kids.js';
import { EYE, setCockpitView } from './carModel.js';

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t) => ((t = clamp01(t)), t * t * (3 - 2 * t));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const span = (t, [a, b]) => smooth((t - a) / (b - a));
const color = (name) => (KIDS.find((k) => k.name === name) || {}).tie || '#7fe0a0';

// When things happen (seconds).
const T = {
  houseDoor: [0.0, 0.8], houseShut: [4.1, 4.8],
  parent: 2.3,
  rearOpen: [3.3, 3.85], miaIn: [3.7, 4.8], miaSlide: [4.8, 5.6], leoIn: [4.9, 6.0], rearShut: [6.05, 6.45],
  cutB: 6.5,
  frontOpen: [9.1, 9.6], parentIn: [9.6, 10.9], frontShut: [10.9, 11.3],
  cutC: 11.5,
  swig: 11.75, worried: 12.4, turn: [13.4, 14.2], miaLine: 14.0, leoLine: 15.9, turnBack: [17.6, 18.2], end: 18.4,
};
const MIA_AT = 0.35, LEO_AT = 0.8; // when each kid sets off
const CRANK = 0.85; // seconds from turning the key to the engine catching
const RATE_OUT = 1.5, RATE_IN = 1.15; // timeline seconds per real second, outside / in the car
// The story, on screen while everyone walks out (timeline seconds).
const CAPS = [
  [0.15, 3.75, "Dad's having a bad day."],
  [3.85, 7.45, "He's been drinking since breakfast."],
  [7.55, 12.2, "And he's driving Mia and Leo to preschool anyway."],
];
// What they shout on the way out, under the captions (timeline seconds). Eric,
// 2026-12-04: "make the kids say first day of school lines".
const CHEERS = [
  [1.0, 'Mia', 'First day of preschool! Come on, Daddy!'],
  [4.4, 'Leo', "I'm a big kid now!"],
];

class Path {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.L = this.cum[this.cum.length - 1];
  }
  at(s) {
    s = Math.max(0, Math.min(this.L, s));
    let i = 1;
    while (i < this.pts.length - 1 && this.cum[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i], u = (s - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1);
    return { x: lerp(a[0], b[0], u), z: lerp(a[1], b[1], u), yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
}

// Keyframes [u, x, z, rootY, sit, lean, yaw] -> values at u, eased between keys.
function keys(K, u) {
  let i = 1;
  while (i < K.length - 1 && K[i][0] < u) i++;
  const a = K[i - 1], b = K[i], k = smooth((u - a[0]) / (b[0] - a[0] || 1));
  return a.map((v, j) => (j === 6 ? a[6] + wrap(b[6] - a[6]) * k : lerp(v, b[j], k)));
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

export class Intro {
  constructor(game, car) {
    this.g = game;
    this.car = car;
    this.m = car.mesh;
    this.K = car.mesh.kids;
    this.C = this.K.cast;
    this.home = game.world.home;
    this.t = 0;
    this.done = false;
    // World to the car's frame (from the car itself: its mesh isn't placed until the
    // first frame).
    const cs = Math.cos(car.yaw), sn = Math.sin(car.yaw);
    const loc = (x, z) => {
      const dx = x - car.x, dz = z - car.z;
      return { x: dx * cs - dz * sn, z: dx * sn + dz * cs };
    };
    const D = loc(this.home.pos.x, this.home.pos.z); // the doorway
    this.kerbX = loc(this.home.pos.x, this.home.kerbZ).x;
    const dx = D.x, dz = D.z;
    this.paths = {
      mia: new Path([[dx - 0.6, dz - 0.15], [dx + 0.5, dz - 0.25], [-2.4, -1.25], [-1.45, -1.0]]),
      leo: new Path([[dx - 0.62, dz + 0.18], [dx + 0.5, dz + 0.02], [-2.7, -1.55], [-1.8, -1.32]]),
      parent: new Path([[dx - 0.6, dz + 0.05], [dx + 0.7, dz + 0.35], [-4.0, 1.8], [-2.0, 3.0], [-0.4, 3.4], [1.25, 3.05], [1.62, 1.8], [1.5, -0.75]]),
    };
    this.parentJump = this.paths.parent.cum[5]; // after the cut he's at the front corner
    // Climbing in through the back door, from standing outside it to a seat.
    const kidKeys = (P, seat) => {
      const sy = kidSeatY(P, seat);
      return [
        [0, -1.45, -1.0, 0, 0, 0, Math.PI / 2],
        [0.35, -1.0, -0.68, sy + 0.02, 0.35, 0.55, Math.PI / 2],
        [0.7, -0.6, -0.82, sy + 0.03, 0.8, 0.35, 0.9],
        [1, -0.42, seat.z, sy, 1, 0, 0],
      ];
    };
    this.climb = { mia: kidKeys(this.C.mia, SEATS.mia), leo: kidKeys(this.C.leo, SEATS.leo) };
    const dy = SEATS.driver.hipY - this.C.parent.d.leg;
    this.getIn = [
      [0, 1.5, -0.75, 0, 0, 0, -Math.PI / 2],
      [0.3, 1.22, -0.3, -0.04, 0.15, 0.32, -Math.PI / 2],
      [0.62, 0.85, -0.3, dy + 0.14, 0.6, 0.5, -0.8],
      [1, SEATS.driver.x, SEATS.driver.z, dy, 1, -0.12, 0],
    ];
    this.W = {};
    this.fired = new Set(); // sounds already played
    this.crank = -1; // seconds since the key turned
    for (const [name, P] of Object.entries(this.C)) {
      P.seated = false;
      P.scripted = true;
      P.root.visible = false;
      P.setMood(0);
      if (P.pack) P.pack.visible = true;
      if (P.belt) P.belt.visible = false;
      if (P.bottle) P.bottle.visible = true;
      const p0 = this.paths[name].at(0);
      this.W[name] = { P, yaw: p0.yaw, ph: 0, s: 0 };
      this.place(this.W[name], p0.x, p0.z, this.ground(p0.x), p0.yaw, 1);
    }
    this.K.doors.rear.set(0);
    this.K.doors.front.set(0);
    this.home.open(0);
    setCockpitView(this.m, false);
    this.K.front.visible = true;
    this.cam = game.rig.camera;
    this.fov0 = this.cam.fov;
    this.lines = 0;
    this.cheers = 0;
    this.el = document.getElementById('intro');
    this.el.classList.remove('hidden');
    this.capEl = document.getElementById('intro-cap');
    this.capText = '';
    game.hud.show(false);
  }

  // From the driver's seat, looking out (for the street's sound).
  get inside() {
    return this.t >= T.cutC;
  }

  // A point in the car's frame, in the world.
  spot(x, y, z) {
    return this.m.root.localToWorld(new THREE.Vector3(x, y, z));
  }

  // The pavement is a kerb's height above the road.
  ground(x) {
    return 0.15 * smooth((this.kerbX - x) / 0.2 + 0.5);
  }

  place(W, x, z, y, yaw, dt, rate = 9) {
    W.yaw += wrap(yaw - W.yaw) * Math.min(1, dt * rate);
    W.P.root.position.set(x, y, z);
    W.P.root.rotation.set(0, W.yaw, 0);
  }

  // Along a path at a speed; returns true once there.
  walk(name, s, run, dt, extra = {}) {
    const W = this.W[name], P = W.P, path = this.paths[name];
    s = Math.min(s, path.L);
    const ds = Math.max(0, s - W.s);
    W.s = s;
    const step = P.d.leg * (run ? 1.3 : 0.8);
    W.ph += (ds / (2 * step)) * Math.PI * 2;
    const p = path.at(s);
    const amp = clamp01((path.L - s) / 0.35) * clamp01(ds / (dt || 1) / 0.4);
    this.place(W, p.x, p.z, this.ground(p.x), p.yaw, dt);
    // A footstep each time a heel comes down (the legs are furthest apart at
    // ph = pi/2 + k pi).
    const k = Math.floor(W.ph / Math.PI - 0.5);
    if (k > W.k && amp > 0.25) this.g.audio.step(P.root.getWorldPosition(_w), { kind: name === 'parent' ? 'shoe' : 'kid', run });
    W.k = k;
    P.pose({ walk: amp, ph: W.ph, run: run ? 1 : 0, ...extra });
    return s >= path.L;
  }

  // Climb/sit by keyframes at u (0..1).
  keyed(name, K, u, dt, extra = {}) {
    const W = this.W[name];
    const [, x, z, y, sit, lean, yaw] = keys(K, u);
    W.yaw = yaw;
    W.P.root.position.set(x, y, z);
    W.P.root.rotation.set(0, yaw, 0);
    const o = name === 'parent' ? { drive: sit, lean } : { sit, lean, knee: SEATS[name].knee, stepR: 0.9 * Math.sin(Math.PI * clamp01(u / 0.4)) };
    W.P.pose({ ...o, ...extra });
  }

  update(dt) {
    const g = this.g, inp = g.input;
    if (this.t > 0.4 && (inp.hit('Enter') || inp.hit('Space') || inp.look.clicked)) return this.finish();
    this.t += dt * (this.t < T.cutC ? RATE_OUT : RATE_IN);
    const t = this.t, C = this.C, K = this.K;
    this.caption(t);
    while (this.cheers < CHEERS.length && t >= CHEERS[this.cheers][0]) {
      const [, who, text] = CHEERS[this.cheers++];
      g.hud.kidLine(who, text, color(who));
      K.speak(who, 1.7);
    }
    this.home.open(1.3 * span(t, T.houseDoor) * (1 - span(t, T.houseShut)));

    // Mia: out of the door, across the pavement, opens the back door, climbs in and
    // slides across to her seat behind you.
    C.mia.root.visible = true;
    if (!C.mia.seated) {
      if (t < T.miaIn[0]) {
        const there = this.walk('mia', Math.max(0, t - MIA_AT) * 2.5, true, dt, { reachR: span(t, [T.rearOpen[0] - 0.15, T.rearOpen[0] + 0.25]) * (1 - span(t, [T.rearOpen[1], T.miaIn[0]])), headYaw: 0 });
        if (there) this.W.mia.yaw += wrap(Math.PI / 2 - this.W.mia.yaw) * Math.min(1, dt * 8);
      } else if (t < T.miaIn[1]) this.keyed('mia', this.climb.mia, (t - T.miaIn[0]) / (T.miaIn[1] - T.miaIn[0]), dt);
      else if (t < T.miaSlide[1]) {
        const u = smooth((t - T.miaSlide[0]) / (T.miaSlide[1] - T.miaSlide[0]));
        const sy = kidSeatY(C.mia, SEATS.mia);
        C.mia.root.position.set(lerp(-0.42, SEATS.mia.x, u), sy + 0.06 * Math.sin(Math.PI * u), SEATS.mia.z);
        C.mia.root.rotation.set(0, 0, 0);
        C.mia.pose({ sit: 1, knee: SEATS.mia.knee, lean: 0.1 * Math.sin(Math.PI * u) });
      } else {
        seatKid(C.mia, SEATS.mia);
        C.mia.scripted = false;
      }
    }
    // Leo: right behind her, waits his turn, climbs in and pulls the door shut.
    C.leo.root.visible = t > LEO_AT - 0.3;
    if (!C.leo.seated) {
      if (t < T.leoIn[0]) {
        const there = this.walk('leo', Math.max(0, t - LEO_AT) * 2.3, true, dt, { headYaw: 0 });
        if (there) {
          // Waiting: bouncing on his toes, watching his sister.
          const W = this.W.leo;
          W.yaw += wrap(Math.PI / 2 - W.yaw) * Math.min(1, dt * 6);
          W.P.root.rotation.y = W.yaw;
          const u = clamp01((t - 4.6) / 0.3);
          W.P.root.position.set(lerp(-1.8, -1.45, u), 0.02 * Math.abs(Math.sin(t * 7)), lerp(-1.32, -1.0, u));
          C.leo.pose({ headYaw: 0.25 });
        }
      } else if (t < T.leoIn[1]) this.keyed('leo', this.climb.leo, (t - T.leoIn[0]) / (T.leoIn[1] - T.leoIn[0]), dt);
      else {
        seatKid(C.leo, SEATS.leo);
        C.leo.scripted = false;
      }
    }
    K.doors.rear.set(1.15 * span(t, T.rearOpen) * (1 - span(t, T.rearShut)));

    // You: out last with the bottle, round the front of the car (the cut skips the
    // walk round), open your door and get in.
    const P = C.parent, W = this.W.parent;
    P.root.visible = t > T.parent - 0.3 && t < T.cutC;
    if (!P.seated) {
      if (t < T.frontOpen[0]) {
        const s = t < T.cutB ? Math.max(0, t - T.parent) * 1.45 : this.parentJump + (t - T.cutB) * 1.6;
        if (t >= T.cutB && W.s < this.parentJump) W.s = this.parentJump;
        const there = this.walk('parent', s, false, dt);
        if (there) {
          W.yaw += wrap(-Math.PI / 2 - W.yaw) * Math.min(1, dt * 8);
          P.root.rotation.y = W.yaw;
          P.pose({ reachL: span(t, [T.frontOpen[0] - 0.25, T.frontOpen[0] + 0.1]) });
        }
      } else if (t < T.parentIn[0]) {
        P.root.rotation.y = W.yaw = -Math.PI / 2;
        P.pose({ reachL: 1 - span(t, [T.frontOpen[1] - 0.1, T.parentIn[0]]) });
      } else if (t < T.parentIn[1]) {
        P.bottle.visible = t < lerp(T.parentIn[0], T.parentIn[1], 0.7);
        this.keyed('parent', this.getIn, (t - T.parentIn[0]) / (T.parentIn[1] - T.parentIn[0]), dt);
      } else {
        seatDriver(P);
        P.scripted = false;
      }
    }
    K.doors.front.set(1.05 * span(t, T.frontOpen) * (1 - span(t, T.frontShut)));

    // Inside: a swig from the bottle, the kids' faces drop, you turn round and they
    // ask what you're drinking.
    if (t >= T.swig && !this.swigged) {
      this.swigged = true;
      g.startSwig();
    }
    let tip = 0;
    if (g.swig) tip = g.updateSwig(dt);
    if (t >= T.worried && K.mood < 1) K.setMood(1);
    if (t >= T.miaLine && this.lines === 0) this.say('Mia', 'What are you drinking?');
    if (t >= T.leoLine && this.lines === 1) this.say('Leo', 'Is that juice?');

    this.camera(t, tip);
    this.sounds(t); // after the camera: they're placed around it
    g.world.followShadow(this.car.x, 0, this.car.z);
    g.applyDrunkFx(dt, g.drunk.bac, false);
    // The engine: you turn the key once your door is shut; it cranks, catches with
    // a rev and settles to idle.
    let rpm = 820, thr = 0;
    if (this.crank >= 0) {
      this.crank += dt;
      const x = (this.crank - CRANK) / 0.2;
      if (x > 0) {
        const f = x * Math.exp(1 - x);
        rpm += 1000 * f;
        thr = 0.5 * f;
      }
    }
    g.audio.update({ rpm, speed: 0, slip: 0, wrecked: !(this.crank >= CRANK) }, thr, g.drunk.bac);
    if (t >= T.end) this.finish();
  }

  // Each sound once, as its moment comes: the front door, the car doors, the kids
  // dropping onto the back seat and buckling up, you getting in, the key. The doors
  // and belts are turned up past what the distance alone would give: they're the
  // story's beats, heard from the road.
  sounds(t) {
    const A = this.g.audio, hp = this.home.pos;
    const cue = (key, at, fn) => {
      if (t >= at && !this.fired.has(key)) {
        this.fired.add(key);
        fn();
      }
    };
    const house = { x: hp.x, y: 1.1, z: hp.z };
    const rear = () => this.spot(-0.95, 0.9, -1.0), front = () => this.spot(1.0, 0.9, -0.55);
    cue('houseOpen', 0.02, () => A.houseDoor(house, true, 1.8));
    cue('rearOpen', T.rearOpen[0], () => A.carDoor(rear(), true, 1.6));
    cue('miaSeat', lerp(T.miaIn[0], T.miaIn[1], 0.38), () => A.seat(rear(), 0.6));
    cue('houseShut', T.houseShut[1] - 0.03, () => A.houseDoor(house, false, 1.8));
    cue('leoSeat', lerp(T.leoIn[0], T.leoIn[1], 0.38), () => A.seat(rear(), 0.5));
    cue('miaBelt', T.miaSlide[1], () => A.belt(this.spot(SEATS.mia.x, 0.8, SEATS.mia.z), 2));
    cue('rearShut', T.rearShut[1] - 0.03, () => A.carDoor(rear(), false, 1.6));
    cue('leoBelt', T.rearShut[1] + 0.1, () => A.belt(this.spot(SEATS.leo.x, 0.8, SEATS.leo.z), 1.2));
    cue('frontOpen', T.frontOpen[0], () => A.carDoor(front(), true));
    cue('parentSeat', lerp(T.parentIn[0], T.parentIn[1], 0.62), () => A.seat(this.spot(SEATS.driver.x, 0.6, SEATS.driver.z), 1.2));
    cue('frontShut', T.frontShut[1] - 0.03, () => A.carDoor(front(), false));
    cue('key', T.frontShut[1] + 0.2, () => {
      A.ignition(CRANK);
      this.crank = 0;
    });
  }

  caption(t) {
    const c = CAPS.find(([a, b]) => t >= a && t < b);
    const text = c ? c[2] : '';
    if (text === this.capText || !this.capEl) return;
    this.capText = text;
    this.capEl.classList.remove('on');
    this.capEl.textContent = text;
    if (text) {
      void this.capEl.offsetWidth; // restart the fade-in
      this.capEl.classList.add('on');
    }
  }

  say(who, text) {
    this.lines++;
    this.g.hud.kidLine(who, text, color(who));
    this.K.speak(who, 1.7);
  }

  // Three shots: the kids running out (from the road ahead of the car), you at your
  // door (from the street), then first person inside.
  camera(t, tip) {
    const cam = this.cam, root = this.m.root;
    root.updateMatrixWorld();
    const put = (p, look, fov) => {
      cam.position.copy(root.localToWorld(_v.set(...p)));
      cam.lookAt(root.localToWorld(new THREE.Vector3(...look)));
      cam.fov = fov;
    };
    if (t < T.cutB) {
      setCockpitView(this.m, false);
      const u = t / T.cutB;
      put([lerp(-2.6, -2.3, u), lerp(1.6, 1.55, u), lerp(7.4, 6.8, u)], [lerp(-4.6, -4.1, u), 1.0, -0.6], 50);
    } else if (t < T.cutC) {
      setCockpitView(this.m, false);
      const u = (t - T.cutB) / (T.cutC - T.cutB);
      put([lerp(4.5, 4.15, u), lerp(1.5, 1.42, u), lerp(3.0, 2.4, u)], [lerp(1.2, 0.95, u), 1.0, lerp(0.1, -0.3, u)], 50);
    } else {
      setCockpitView(this.m, true);
      // From your eyes, looking ahead; then round between the seats at the kids.
      const k = span(t, T.turn) * (1 - span(t, T.turnBack));
      const eye = _v.set(lerp(EYE.x, 0.1, k), lerp(EYE.y, 1.2, k), lerp(EYE.z, -0.15, k));
      const ahead = new THREE.Vector3(EYE.x, EYE.y - 0.05, EYE.z + 10);
      const back = new THREE.Vector3(0, 1.12, -1.05);
      const qA = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, ahead, _up));
      const qB = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, back, _up));
      _q.copy(qA).slerp(qB, k);
      cam.position.copy(root.localToWorld(eye.clone()));
      cam.quaternion.copy(root.quaternion).multiply(_q);
      if (tip) {
        cam.rotateX(tip * 0.7);
        cam.rotateZ(-tip * 0.08);
      }
      cam.fov = lerp(70, 62, k);
    }
    cam.updateProjectionMatrix();
  }

  // Everyone in their seats, doors shut, and the run starts.
  finish() {
    if (this.done) return;
    this.done = true;
    const g = this.g, C = this.C;
    seatKid(C.mia, SEATS.mia);
    seatKid(C.leo, SEATS.leo);
    seatDriver(C.parent);
    for (const P of Object.values(C)) {
      P.scripted = false;
      P.root.visible = true;
    }
    this.K.doors.rear.set(0);
    this.K.doors.front.set(0);
    this.home.open(0);
    if (g.swig) g.stopSwig();
    g.audio.stopCrank();
    if (this.lines < 2) g.hud.kidLine('Mia', 'What are you drinking?', color('Mia'));
    this.K.setMood(1);
    this.cam.fov = this.fov0;
    this.cam.updateProjectionMatrix();
    setCockpitView(this.m, g.rig.mode === 'cockpit');
    this.dispose();
    g.beginSim();
  }

  dispose() {
    this.el.classList.add('hidden');
    if (this.capEl) {
      this.capEl.classList.remove('on');
      this.capEl.textContent = '';
    }
    this.home.open(0);
  }
}
