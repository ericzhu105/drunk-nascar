// City drivers. Each one follows a path of lane points through the road grid:
// down its lane, stop at the line on red or yellow, wait for oncoming traffic before
// turning left, keep a gap to whatever is ahead (the player included), and turn at
// intersections. Police use the same driver, routed toward a target or chasing directly.
import * as R from './roads.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _p = {}, _q = {}, _a = {}, _b = {}, _c = {}, _loc = {};
const ROAD = 78; // node spacing (CITY.pitch)

export class CityDriver {
  constructor(car, { cop = false, cruise = 12 } = {}) {
    this.car = car;
    this.cop = cop;
    this.cruise = cruise;
    this.pts = [];
    this.idx = 0;
    this.s = 0;
    this.err = 0;
    this.mode = 'route'; // route: follow lanes. chase: drive straight at the target.
    this.pursuit = false; // lights on: ignore signals, drive fast
    this.aggro = 0; // 0..1, how hard a pursuing cop closes in
    this.target = null; // {x, z} the route steers toward (police)
    this.chaseTarget = null; // car to chase directly
    this.stuckT = 0;
    this.unstickT = 0;
    this.offT = 0;
    this.replanT = 0;
    this.vT = 0;
    car.autoReverse = false;
  }

  // ---------------------------------------------------------------- paths

  // Put the driver on the road from node (i, j) in heading h, `along` metres past it.
  startAt(i, j, h, along, lane) {
    const [fx, fz] = R.DIRS[h];
    this.pts = [];
    this.idx = 0;
    this.cur = { ni: i + fx, nj: j + fz, h, lane, from: along - ROAD };
    R.lanePoint(i, j, h, along, R.LANE[lane], _p);
    this.push(_p.x, _p.z, this.cruise, null, false, along - ROAD);
    this.extend();
    this.s = 0;
    return this;
  }

  // Rebuild the path from wherever the car is now. Returns false off the grid.
  replan() {
    const car = this.car;
    const loc = R.locate(car.x, car.z, car.yaw, _loc);
    if (!loc || !loc.ahead) return false;
    const lane = loc.off > 3.5 ? 1 : 0;
    this.startAt(loc.i, loc.j, loc.h, Math.max(loc.along, -6), lane);
    return true;
  }

  // `a`: distance along the road relative to the next intersection, when known.
  push(x, z, v, stop, turn = false, a = undefined) {
    const P = this.pts;
    const last = P[P.length - 1];
    const s = last ? last.s + Math.hypot(x - last.x, z - last.z) : this.s;
    if (last && s - last.s < 0.5) return;
    P.push({ x, z, s, v, stop, turn, a });
  }

  chooseAction(i, j, h) {
    const opts = ['S', 'R', 'L'].filter((a) => R.canTake(i, j, h, a));
    if (this.target) {
      // Police: the exit that brings us closest (in blocks) to the target.
      const ti = R.nodeIndex(this.target.x), tj = R.nodeIndex(this.target.z);
      let best = opts[0], bd = Infinity;
      for (const a of opts) {
        const h2 = R.ACTIONS[a](h);
        const d = Math.abs(i + R.DIRS[h2][0] - ti) + Math.abs(j + R.DIRS[h2][1] - tj) + (a === 'S' ? 0 : 0.1);
        // Already at the target node: turn toward it rather than drive past.
        if (d < bd) { bd = d; best = a; }
      }
      return best;
    }
    const w = { S: 0.5, R: 0.27, L: 0.23 };
    let sum = 0;
    for (const a of opts) sum += w[a];
    let r = Math.random() * sum;
    for (const a of opts) if ((r -= w[a]) <= 0) return a;
    return opts[opts.length - 1];
  }

  // Append the rest of this road to the next stop line, then the turn through it.
  extend() {
    const c = this.cur;
    const { ni, nj, h } = c;
    const act = this.chooseAction(ni, nj, h);
    const need = act === 'R' ? 1 : act === 'L' ? 0 : this.cop ? 0 : c.lane;
    const v = this.cruise;
    for (const a of [-56, -40, -24]) {
      if (a <= c.from + 3) continue;
      R.lanePoint(ni, nj, h, a, R.LANE[a < -48 ? c.lane : need], _p);
      this.push(_p.x, _p.z, v, null, false, a);
    }
    R.lanePoint(ni, nj, h, -R.STOP, R.LANE[need], _p);
    this.push(_p.x, _p.z, v, { i: ni, j: nj, h, act }, false, -R.STOP);

    const h2 = R.ACTIONS[act](h);
    if (act === 'S') {
      for (const a of [-2, 5, R.EXIT]) {
        R.lanePoint(ni, nj, h, a, R.LANE[need], _p);
        this.push(_p.x, _p.z, v, null, a < R.HW, a === R.EXIT ? R.EXIT - ROAD : undefined);
      }
    } else {
      // Quadratic curve: from the stop line, through the corner where the two lanes
      // cross, into the inner lane of the new road.
      const right = act === 'R';
      R.lanePoint(ni, nj, h, -R.STOP, R.LANE[need], _a);
      R.lanePoint(ni, nj, h, right ? -R.LANE[0] : R.LANE[0], R.LANE[need], _b);
      R.lanePoint(ni, nj, h2, R.EXIT, R.LANE[0], _c);
      const vt = right ? 5.5 : 7.5;
      for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
        const u = 1 - t;
        this.push(u * u * _a.x + 2 * u * t * _b.x + t * t * _c.x, u * u * _a.z + 2 * u * t * _b.z + t * t * _c.z, t < 1 ? vt : v, null, t < 0.85, t === 1 ? R.EXIT - ROAD : undefined);
      }
    }
    const [fx, fz] = R.DIRS[h2];
    this.cur = { ni: ni + fx, nj: nj + fz, h: h2, lane: act === 'S' ? need : 0, from: R.EXIT - ROAD };
  }

  project() {
    const car = this.car, P = this.pts;
    while (this.idx < P.length - 2) {
      const a = P[this.idx], b = P[this.idx + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = ((car.x - a.x) * dx + (car.z - a.z) * dz) / (dx * dx + dz * dz);
      if (t > 1) this.idx++;
      else break;
    }
    const a = P[this.idx], b = P[this.idx + 1];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    const t = clamp(((car.x - a.x) * dx + (car.z - a.z) * dz) / (L * L), 0, 1);
    this.s = a.s + t * L;
    this.err = Math.hypot(car.x - (a.x + dx * t), car.z - (a.z + dz * t));
    if (this.idx > 8) {
      P.splice(0, this.idx - 2);
      this.idx = 2;
    }
  }

  pointAt(s, out) {
    const P = this.pts;
    let k = this.idx;
    while (k < P.length - 2 && P[k + 1].s < s) k++;
    const a = P[k], b = P[k + 1];
    const t = clamp((s - a.s) / Math.max(1e-3, b.s - a.s), 0, 1.5);
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    return out;
  }

  // ---------------------------------------------------------------- driving

  update(dt, t, cars) {
    const car = this.car, inp = car.input;
    if (car.wrecked) return this.hold();
    if (this.unstickT > 0) return this.unstick(dt);
    if (this.mode === 'chase' && this.chaseTarget) return this.chase(dt, cars);
    if (!this.pts.length && !this.replan()) return this.hold();

    this.project();
    const horizon = this.pursuit ? 60 : 80;
    while (this.pts[this.pts.length - 1].s - this.s < horizon) this.extend();

    // Police routing: re-pick the next turn as the target moves.
    if (this.pursuit && (this.replanT -= dt) <= 0) {
      this.replanT = 0.6;
      this.reroute();
    }

    // Lost the path (shoved, spun): rebuild it from here.
    this.offT = this.err > 5 ? this.offT + dt : 0;
    if (this.offT > 1.2) {
      this.offT = 0;
      if (!this.replan()) return this.hold();
      this.project();
    }

    // Steering: pure pursuit on the path. Pulling over for a siren shifts the
    // target toward the kerb (not mid-turn).
    const u = Math.max(0, car.u);
    const look = this.s + Math.max(5.5, 3.5 + u * 0.45);
    this.yieldT = Math.max(0, (this.yieldT || 0) - dt);
    const pull = this.yieldT > 0 && !this.pts[this.idx].turn && !this.pts[Math.min(this.idx + 1, this.pts.length - 1)].turn;
    this.yieldOff = clamp((this.yieldOff || 0) + (pull ? 2.5 : -2) * dt, 0, 2.6);
    this.pointAt(look, _p);
    if (this.yieldOff > 0) {
      this.pointAt(look + 1, _q);
      const tx = _q.x - _p.x, tz = _q.z - _p.z, tl = Math.hypot(tx, tz) || 1;
      _p.x += (-tz / tl) * this.yieldOff;
      _p.z += (tx / tl) * this.yieldOff;
    }
    this.steerTo(_p.x, _p.z);

    // Speed: path limits (turns), stop lines, the car ahead.
    const P = this.pts;
    const decel = this.pursuit ? 6 : 2.6;
    let vT = this.pursuit ? this.cruise * 2.1 : this.cruise;
    let stopDone = false;
    for (let k = this.idx + 1; k < P.length && P[k].s - this.s < horizon; k++) {
      const d = Math.max(0, P[k].s - this.s - 2);
      const vk = this.pursuit ? P[k].v * 1.25 : P[k].v;
      vT = Math.min(vT, Math.sqrt(vk * vk + 2 * decel * d));
      if (P[k].stop && !stopDone) {
        stopDone = true;
        if (!this.pursuit) vT = Math.min(vT, this.stopLimit(P[k], t, cars));
      }
    }
    vT = Math.min(vT, this.followLimit(cars));
    if (pull) vT = Math.min(vT, 2.5);
    this.vT = vT;
    this.drive(vT, dt);
  }

  // If the target moved, swap the turn at the next intersection (while it's far enough
  // away to change lanes), keeping the path up to just before its stop line.
  reroute() {
    const P = this.pts;
    let k = -1;
    for (let q = this.idx + 2; q < P.length; q++) if (P[q].stop) { k = q; break; }
    if (k < 0 || P[k].s - this.s < 26) return;
    const st = P[k].stop;
    if (this.chooseAction(st.i, st.j, st.h) === st.act) return;
    const last = P[k - 1];
    if (last.a === undefined) return;
    P.length = k;
    this.cur = { ni: st.i, nj: st.j, h: st.h, lane: 0, from: last.a };
    this.extend();
  }

  nextStop() {
    const P = this.pts;
    for (let k = this.idx + 1; k < P.length; k++) if (P[k].stop) return P[k];
    return null;
  }

  // Speed allowed by the next stop line.
  stopLimit(pt, t, cars) {
    const car = this.car;
    const d = pt.s - this.s - 2.3; // front bumper to the line
    if (d < -0.5 || pt.committed) return Infinity;
    const { i, j, h, act } = pt.stop;
    const sig = R.signal(i, j, h, t);
    const u = Math.max(0, car.u);
    let stop = false;
    if (sig === R.RED) stop = true;
    else if (sig === R.YELLOW) stop = d > (u * u) / (2 * 4) + 1;
    if (!stop && d < 12) {
      if (act === 'L' && this.oncoming(i, j, h, cars)) stop = true;
      else if (this.boxBlocked(i, j, h, cars)) stop = true;
    }
    if (!stop) {
      if (d < 1.5) pt.committed = true;
      return Infinity;
    }
    if (d < 0.6) return 0;
    return Math.sqrt(2 * 3 * (d - 0.6));
  }

  // Traffic coming the other way into node (i, j), which a left turn must wait for.
  oncoming(i, j, h, cars) {
    const oh = (h + 2) & 3;
    const [ofx, ofz] = R.DIRS[oh];
    const cx = R.CS[i], cz = R.CS[j];
    for (const o of cars) {
      if (o === this.car) continue;
      const rx = cx - o.x, rz = cz - o.z;
      const ahead = rx * ofx + rz * ofz; // distance o still has to the centre
      const lat = Math.abs(-rx * ofz + rz * ofx);
      if (lat > R.HW || ahead < -2 || ahead > 45) continue;
      const vAlong = o.vx * ofx + o.vz * ofz;
      if (vAlong > 1.5 || (ahead < R.HW + 2 && o.speed > 0.5)) return true;
    }
    return false;
  }

  // Someone crossing (or stuck) in the intersection box.
  boxBlocked(i, j, h, cars) {
    const cx = R.CS[i], cz = R.CS[j];
    const [fx, fz] = R.DIRS[h];
    for (const o of cars) {
      if (o === this.car) continue;
      if (Math.abs(o.x - cx) > R.HW + 1 || Math.abs(o.z - cz) > R.HW + 1) continue;
      const cross = Math.abs(o.vx * fz - o.vz * fx);
      if (cross > 1.5) return true;
    }
    return false;
  }

  // Speed that keeps a safe gap to anything on the path ahead.
  followLimit(cars) {
    const car = this.car, P = this.pts;
    const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
    let gap = Infinity, ov = 0;
    const reach = this.pursuit ? 14 : 42;
    for (const o of cars) {
      if (o === car) continue;
      const dx = o.x - car.x, dz = o.z - car.z;
      if (dx * dx + dz * dz > (reach + 6) * (reach + 6)) continue;
      // Straight ahead of the bonnet (catches cars cutting across).
      const lf = dx * sy + dz * cy, ll = dx * cy - dz * sy;
      let g = Infinity;
      if (lf > 0 && lf < 9 + car.speed * 0.6 && Math.abs(ll) < 1.9) g = lf - 4.6;
      // Or on the path ahead.
      for (let k = this.idx; k < P.length - 1 && P[k].s - this.s < reach; k++) {
        const a = P[k], b = P[k + 1];
        const ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
        const tt = clamp(((o.x - a.x) * ex + (o.z - a.z) * ez) / L2, 0, 1);
        const qx = a.x + ex * tt - o.x, qz = a.z + ez * tt - o.z;
        if (qx * qx + qz * qz < 2.3 * 2.3) {
          const sAt = a.s + tt * Math.sqrt(L2);
          if (sAt > this.s + 0.5) g = Math.min(g, sAt - this.s - 4.6);
          break;
        }
      }
      if (g < gap) {
        gap = g;
        ov = Math.max(0, o.vx * sy + o.vz * cy);
      }
    }
    if (gap === Infinity) return Infinity;
    if (gap < 1.2) return 0;
    return Math.min(Math.sqrt(2 * 4 * (gap - 1.2)), ov + (gap - 2.5) * 0.6 + 0.5);
  }

  // Police: drive straight at the target car, matching speed when close.
  chase(dt, cars) {
    const car = this.car, tg = this.chaseTarget;
    const dist = Math.hypot(tg.x - car.x, tg.z - car.z);
    const lead = Math.min(1.2, dist / 25);
    const tx = tg.x + tg.vx * lead, tz = tg.z + tg.vz * lead;
    this.steerTo(tx, tz);
    let vT;
    if (dist > 22) vT = Math.min(42, tg.speed + 7 + dist * 0.12);
    else vT = Math.max(0, tg.speed + (dist - (9 - 6.5 * this.aggro)) * (0.6 + 0.6 * this.aggro));
    // Don't plough through traffic on the way.
    vT = Math.min(vT, this.followLimit(cars.filter((c) => c !== tg)));
    this.vT = vT;
    this.drive(vT, dt);
  }

  steerTo(x, z) {
    const car = this.car;
    const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
    const dx = x - car.x, dz = z - car.z;
    const lf = dx * sy + dz * cy, ll = dx * cy - dz * sy;
    const alpha = Math.atan2(ll, lf);
    const kappa = (2 * Math.sin(alpha)) / Math.max(3, Math.hypot(dx, dz));
    const ang = Math.atan(car.wb * kappa) + 0.1 * (Math.max(0, car.u) * kappa - car.r);
    car.input.steer = clamp(ang / car.maxSteerAt(car.u), -1, 1);
  }

  drive(vT, dt) {
    const car = this.car, inp = car.input;
    if (this.maxV) vT = Math.min(vT, this.maxV); // a slow driver never really gets going
    const u = car.u;
    // Stuck against something while trying to go: back up a little.
    this.stuckT = vT > 2 && u < 0.6 ? this.stuckT + dt : 0;
    if (this.stuckT > (this.pursuit ? 1.4 : 3)) {
      this.stuckT = 0;
      this.unstickT = 1.3;
      this.unsteer = -Math.sign(inp.steer || 1);
      return;
    }
    if (vT < 0.2 && u < 1.2) {
      inp.throttle = 0; inp.brake = 0; inp.handbrake = 1;
      return;
    }
    inp.handbrake = 0;
    const err = vT - u;
    if (err > 0) {
      inp.throttle = clamp(err * 0.35, 0, this.pursuit ? 1 : 0.6);
      inp.brake = 0;
    } else {
      inp.throttle = 0;
      inp.brake = clamp(-err * 0.3, 0, 1);
    }
  }

  unstick(dt) {
    const car = this.car, inp = car.input;
    this.unstickT -= dt;
    car.reverse = true;
    inp.throttle = 0; inp.handbrake = 0;
    inp.brake = 0.7; // in reverse the brake pedal drives backwards
    inp.steer = this.unsteer;
    if (this.unstickT <= 0) {
      car.reverse = false;
      inp.brake = 0;
      this.pts = [];
      if (this.mode === 'route') this.replan();
    }
  }

  hold() {
    const inp = this.car.input;
    inp.throttle = 0; inp.brake = 0; inp.steer = 0; inp.handbrake = 1;
  }

  // Nobody driving: foot off the gas, the wheel drifting to one side (drift -1 or 1),
  // rolling on until it stops or hits something.
  coast(drift) {
    const car = this.car, inp = car.input;
    inp.throttle = 0;
    inp.brake = car.speed < 1 ? 1 : 0.12;
    inp.handbrake = car.speed < 0.5 ? 1 : 0;
    inp.steer = clamp(inp.steer * 0.97 + drift * 0.012, -0.45, 0.45);
  }
}
