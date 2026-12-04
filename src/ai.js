// AI drivers for the oval. They follow a lane with pure pursuit, brake for the
// turns based on banked-corner grip, pass slower cars, and get drunk too:
// their steering wanders more and they carry a little more speed every lap.
import { OVAL } from './config.js';
import * as T from './track.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _p = {}, _q = {}, _t = {};

export class RaceDriver {
  constructor(car, i, { cooldown = false } = {}) {
    this.car = car;
    this.home = [-3.5, 3.5, -1, 4.5, -4.5, 2][i % 6];
    this.off = this.home;
    this.offTarget = this.home;
    this.skill = 0.9 + Math.random() * 0.07;
    this.phase = Math.random() * 100;
    this.cool = 0;
    this.cooldown = cooldown; // slow lap after the flag
  }

  update(dt, t, cars, hold) {
    const car = this.car;
    const inp = car.input;
    if (hold || car.wrecked) {
      inp.throttle = 0; inp.brake = 0; inp.steer = 0; inp.handbrake = 1;
      return;
    }
    const pr = T.project(car.x, car.z, _p);
    const speed = car.speed;
    const k = clamp((car.bac || 0) / 0.2, 0, 1.6);

    // Traffic: who is just ahead in my lane, and are the lanes beside me free?
    let block = null, innerBusy = false, outerBusy = false;
    for (const o of cars) {
      if (o === car) continue;
      const po = T.project(o.x, o.z, _q);
      let ds = po.s - pr.s;
      if (ds > T.LAP / 2) ds -= T.LAP;
      if (ds < -T.LAP / 2) ds += T.LAP;
      const lat = po.off - this.off;
      if (ds > 0 && ds < 28 && Math.abs(lat) < 3) {
        if (!block || ds < block.ds) block = { ds, o };
      }
      if (ds > -9 && ds < 16) {
        if (lat > 0.5 && lat < 6) outerBusy = true;
        if (lat < -0.5 && lat > -6) innerBusy = true;
      }
    }
    this.cool -= dt;
    let follow = Infinity;
    if (block && !this.cooldown) {
      if (this.cool <= 0 && block.o.speed < speed + 2) {
        if (!innerBusy && this.offTarget - 4.5 >= -7.5) { this.offTarget -= 4.5; this.cool = 2.5; }
        else if (!outerBusy && this.offTarget + 4.5 <= 7.5) { this.offTarget += 4.5; this.cool = 2.5; }
      }
      follow = block.o.speed + (block.ds - 9) * 0.6;
    } else if (this.cool <= -3) {
      this.offTarget += clamp(this.home - this.offTarget, -dt, dt);
    }
    this.off += clamp(this.offTarget - this.off, -1.6 * dt, 1.6 * dt);

    // Pure pursuit on the chosen lane.
    // Pure pursuit runs wide in a long banked turn, so an integral term shifts the aim
    // point until the car actually sits in its lane; a yaw-rate term damps the steering.
    const laneErr = pr.off - this.off;
    this.bias = clamp((this.bias || 0) + laneErr * dt * 0.6, -5, 5);
    const look = 11 + speed * 0.5;
    const tp = T.pointAt(pr.s + look, this.off - this.bias, _t);
    const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
    const dx = tp.x - car.x, dz = tp.z - car.z;
    const lf = dx * sy + dz * cy, ll = dx * cy - dz * sy;
    const alpha = Math.atan2(ll, lf);
    const kappa = (2 * Math.sin(alpha)) / Math.max(4, Math.hypot(dx, dz));
    let ang = Math.atan(car.wb * kappa) + 0.12 * (speed * kappa - car.r);
    ang += k * 0.022 * (Math.sin(t * 0.7 + this.phase) + 0.6 * Math.sin(t * 1.9 + this.phase * 2));
    inp.steer = clamp(ang / car.maxSteerAt(car.u), -1, 1);

    // Speed: banked-corner limit, braking distance to the next turn, overconfidence when drunk.
    const R = OVAL.R + this.off;
    const vTurn = Math.sqrt(1.72 * 9.81 * R) * this.skill * (1 + 0.05 * k);
    const vMax = T.inTurn(pr.s) ? vTurn : Math.sqrt(vTurn * vTurn + 2 * 7.5 * T.distToTurn(pr.s));
    let vT = Math.min(vMax, 72, follow);
    if (this.cooldown) vT = Math.min(vT, 22);
    const err = vT - speed;
    if (err > 0) {
      inp.throttle = clamp(err * 0.18, 0, T.inTurn(pr.s) ? 0.6 : 1);
      inp.brake = 0;
    } else {
      inp.throttle = 0;
      inp.brake = clamp(-err * 0.22, 0, 1);
    }
    inp.handbrake = 0;
  }
}
