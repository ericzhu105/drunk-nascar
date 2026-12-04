// Vehicle dynamics: a planar two-axle (bicycle) model with load transfer, a
// saturating tyre curve, a friction circle per axle, power-limited rear drive,
// banking forces from the surface normal, and impulse-based collisions.
import { surfaceAt, collideCircle } from './worldQuery.js';
import { WHEEL_R } from './carModel.js';

const G = 9.81;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Lateral tyre curve: peaks near 10 degrees of slip, keeps ~80% when sliding.
const tyre = (a) => Math.sin(1.4 * Math.atan(12 * a));
const RATIOS = [0, 3.1, 2.15, 1.6, 1.25, 1.0, 0.82];
const FINAL = 3.5;

const _c = {};

export class Car {
  constructor(params = {}) {
    Object.assign(this, {
      mass: 1500,
      Iz: 2700,
      a: 1.3, // CG to front axle
      b: 1.5, // CG to rear axle
      cgH: 0.48,
      mu: 1.05,
      power: 280000,
      maxDrive: 12500,
      brakeMax: 16000,
      cDrag: 0.37,
      cRoll: 13,
      maxLock: 0.58,
      tc: true,
      rearGrip: 1.15, // more rear grip than front = stable, slightly understeering car
    }, params);
    this.wb = this.a + this.b;
    this.circles = [{ o: 1.5, r: 0.98 }, { o: 0, r: 1.0 }, { o: -1.5, r: 0.98 }];
    this.surf = {};
    this.input = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    this.onImpact = null;
    this.place(0, 0, 0);
  }

  place(x, z, yaw) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.vx = 0; this.vz = 0; this.r = 0;
    this.steer = 0; this.reverse = false;
    this.axLong = 0; this.ayLat = 0; this.awx = 0; this.awz = 0;
    this.roll = 0; this.pitch = 0; this.spin = 0;
    this.gear = 1; this.rpm = 900;
    this.slip = 0; this.wheelspin = 0;
    this.u = 0; this.speed = 0;
    surfaceAt(x, z, this.surf);
    this.y = this.surf.h;
    this.visY = this.y;
    this.damage = this.damage || 0;
  }

  maxSteerAt(u) {
    return this.maxLock / (1 + Math.abs(u) / 16);
  }

  step(dt) {
    const inp = this.input;
    const s = surfaceAt(this.x, this.z, this.surf);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const fx = sy, fz = cy, lx = cy, lz = -sy;
    const u = this.vx * fx + this.vz * fz;
    const v = this.vx * lx + this.vz * lz;
    const speed = Math.hypot(this.vx, this.vz);

    const lock = this.maxSteerAt(u);
    const target = clamp(inp.steer, -1, 1) * lock;
    this.steer += clamp(target - this.steer, -2.4 * dt, 2.4 * dt);

    // Normal load includes the extra load from cornering on a banked surface.
    const m = this.mass;
    const bankLoad = s.nx * this.awx + s.nz * this.awz;
    const Fz = Math.max(0.25 * m * G, m * (G * s.ny + bankLoad));
    const mu = this.mu * s.grip;
    let Fzf = (Fz * this.b) / this.wb - (m * this.axLong * this.cgH) / this.wb;
    let Fzr = (Fz * this.a) / this.wb + (m * this.axLong * this.cgH) / this.wb;
    Fzf = Math.max(Fzf, 0.15 * Fz);
    Fzr = Math.max(Fzr, 0.15 * Fz);

    // Driver demands -> drive and brake forces. Brake held at a standstill selects reverse.
    const thr = inp.throttle, brk = inp.brake;
    // Reverse engages after the brake is held at a standstill for a moment.
    if (this.reverse && thr > 0.05 && u > -0.8) this.reverse = false;
    this.revT = !this.reverse && brk > 0.05 && thr < 0.05 && u < 0.6 ? (this.revT || 0) + dt : 0;
    if (this.revT > 0.35 && this.autoReverse !== false) this.reverse = true;
    let drive = 0, brakeF = 0;
    if (this.reverse) {
      if (brk > 0 && u > -11) drive = -brk * 5200;
      if (thr > 0) brakeF = thr * this.brakeMax;
    } else {
      if (thr > 0) drive = thr * Math.min(this.maxDrive, this.power / Math.max(Math.abs(u), 1));
      if (brk > 0) brakeF = brk * this.brakeMax;
    }
    if (this.wrecked) { drive = 0; brakeF = Math.max(brakeF, 0.5 * this.brakeMax); }
    const sgn = u >= 0 ? 1 : -1;
    const low = Math.min(1, Math.abs(u) / 0.6);
    const hb = inp.handbrake > 0.5;

    // Front axle, in the wheel's frame.
    const cd = Math.cos(this.steer), sd = Math.sin(this.steer);
    const vfy = v + this.a * this.r;
    const ulf = u * cd + vfy * sd;
    const vlf = -u * sd + vfy * cd;
    const aF = Math.atan2(vlf, Math.max(Math.abs(ulf), 3));
    const FmaxF = mu * Fzf;
    const FxwF = clamp(-sgn * brakeF * 0.6 * low, -FmaxF, FmaxF);
    const FywF = -Math.sqrt(Math.max(0, FmaxF * FmaxF - FxwF * FxwF)) * tyre(aF);
    const FxF = FxwF * cd - FywF * sd;
    const FyF = FxwF * sd + FywF * cd;

    // Rear axle.
    const aR = Math.atan2(v - this.b * this.r, Math.max(Math.abs(u), 3));
    const FmaxR = mu * this.rearGrip * Fzr * (hb ? 0.55 : 1);
    // Traction control: only use the grip the rear tyres have left after cornering.
    if (this.tc && drive > 0 && !hb) {
      const lat = Math.min(1, Math.abs(tyre(aR)) * 1.08);
      const allow = FmaxR * Math.sqrt(Math.max(0.04, 1 - lat * lat)) * 0.92;
      if (drive > allow) { drive = allow; this.tcActive = true; } else this.tcActive = false;
    }
    let FxR = drive - sgn * brakeF * 0.4 * low - (hb ? sgn * 0.5 * mu * Fzr * low : 0);
    this.wheelspin = 0;
    if (Math.abs(FxR) > FmaxR * 0.97) {
      this.wheelspin = Math.abs(FxR) / FmaxR - 0.97;
      FxR = Math.sign(FxR) * FmaxR * 0.97;
    }
    const FyR = -Math.sqrt(Math.max(0, FmaxR * FmaxR - FxR * FxR)) * (hb ? 0.7 : 1) * tyre(aR);

    const FxB = FxF + FxR, FyB = FyF + FyR;
    const torque = this.a * FyF - this.b * FyR;
    let Fwx = FxB * fx + FyB * lx;
    let Fwz = FxB * fz + FyB * lz;
    const dragK = this.cDrag * speed + this.cRoll * s.roll;
    Fwx -= dragK * this.vx;
    Fwz -= dragK * this.vz;
    Fwx += m * G * s.ny * s.nx; // gravity along a banked surface
    Fwz += m * G * s.ny * s.nz;

    const ax = Fwx / m, az = Fwz / m;
    this.vx += ax * dt;
    this.vz += az * dt;
    this.r += (torque / this.Iz) * dt;
    if (speed < 0.35 && Math.abs(drive) < 1) {
      this.vx *= 0.9; this.vz *= 0.9; this.r *= 0.9;
    }
    this.yaw += this.r * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const k = 1 - Math.exp(-dt * 12);
    this.axLong += (ax * fx + az * fz - this.axLong) * k;
    this.ayLat += (ax * lx + az * lz - this.ayLat) * k;
    this.awx += (ax - this.awx) * k;
    this.awz += (az - this.awz) * k;
    this.slip = Math.max(Math.abs(aR), Math.abs(aF) * 0.8) * Math.min(1, speed / 6) + this.wheelspin;
    this.u = u;
    this.speed = speed;
    this.y = s.h;

    // Automatic gearbox, used for engine sound and the HUD.
    const wheelRpm = (Math.abs(u) / WHEEL_R / (2 * Math.PI)) * 60;
    let rpm = wheelRpm * RATIOS[this.gear] * FINAL;
    if (rpm > 6900 && this.gear < 6) this.gear++;
    else if (rpm < 2900 && this.gear > 1) this.gear--;
    rpm = wheelRpm * RATIOS[this.gear] * FINAL;
    const idle = 900 + thr * (this.wheelspin > 0 ? 5000 : 1400);
    this.rpm += (Math.max(idle, Math.min(7400, rpm)) - this.rpm) * Math.min(1, dt * 18);
    this.spin += (u / WHEEL_R) * dt;

    this.collideStatic();
  }

  collideStatic() {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    for (const c of this.circles) {
      const px = this.x + sy * c.o, pz = this.z + cy * c.o;
      if (!collideCircle(px, pz, c.r, _c)) continue;
      this.x += _c.nx * _c.depth;
      this.z += _c.nz * _c.depth;
      const before = this.speed;
      const vn = this.contact(c.o, _c.nx, _c.nz, 0.22, 0.35);
      // Where it touched (on the circle's rim) and the push-out normal, for the
      // sparks and dents.
      if (vn > 0.5 && this.onImpact) this.onImpact(this, vn, before, null, _c.k, { x: px - _c.nx * c.r, z: pz - _c.nz * c.r, nx: _c.nx, nz: _c.nz });
    }
  }

  // Impulse against an immovable surface at a point `off` metres along the car.
  contact(off, nx, nz, e, muC) {
    const rpx = Math.sin(this.yaw) * off, rpz = Math.cos(this.yaw) * off;
    const vpx = this.vx + this.r * rpz, vpz = this.vz - this.r * rpx;
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    const rn = rpz * nx - rpx * nz;
    const j = (-(1 + e) * vn) / (1 / this.mass + (rn * rn) / this.Iz);
    this.vx += (j * nx) / this.mass;
    this.vz += (j * nz) / this.mass;
    this.r += (j * rn) / this.Iz;
    const tx = -nz, tz = nx;
    const vt = vpx * tx + vpz * tz;
    const rt = rpz * tx - rpx * tz;
    const jt = clamp(-vt / (1 / this.mass + (rt * rt) / this.Iz), -muC * j, muC * j);
    this.vx += (jt * tx) / this.mass;
    this.vz += (jt * tz) / this.mass;
    this.r += (jt * rt) / this.Iz;
    return -vn;
  }
}

// Car-to-car contacts (three circles each), equal and opposite impulses.
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++)
    for (let k = i + 1; k < cars.length; k++) {
      const A = cars[i], B = cars[k];
      const dx0 = A.x - B.x, dz0 = A.z - B.z;
      if (dx0 * dx0 + dz0 * dz0 > 36) continue;
      const sa = Math.sin(A.yaw), ca = Math.cos(A.yaw), sb = Math.sin(B.yaw), cb = Math.cos(B.yaw);
      for (const p of A.circles)
        for (const q of B.circles) {
          const rApx = sa * p.o, rApz = ca * p.o, rBpx = sb * q.o, rBpz = cb * q.o;
          let nx = A.x + rApx - (B.x + rBpx), nz = A.z + rApz - (B.z + rBpz);
          const d = Math.hypot(nx, nz);
          const depth = p.r + q.r - d;
          if (depth <= 0 || d < 1e-6) continue;
          nx /= d; nz /= d;
          const wA = B.mass / (A.mass + B.mass), wB = 1 - wA;
          A.x += nx * depth * wA; A.z += nz * depth * wA;
          B.x -= nx * depth * wB; B.z -= nz * depth * wB;
          const vax = A.vx + A.r * rApz, vaz = A.vz - A.r * rApx;
          const vbx = B.vx + B.r * rBpz, vbz = B.vz - B.r * rBpx;
          const vn = (vax - vbx) * nx + (vaz - vbz) * nz;
          if (vn >= 0) continue;
          const rnA = rApz * nx - rApx * nz, rnB = rBpz * nx - rBpx * nz;
          const kk = 1 / A.mass + 1 / B.mass + (rnA * rnA) / A.Iz + (rnB * rnB) / B.Iz;
          const j = (-(1 + 0.25) * vn) / kk;
          A.vx += (j * nx) / A.mass; A.vz += (j * nz) / A.mass; A.r += (j * rnA) / A.Iz;
          B.vx -= (j * nx) / B.mass; B.vz -= (j * nz) / B.mass; B.r -= (j * rnB) / B.Iz;
          // Rubbing: bleed some tangential speed difference.
          const tx = -nz, tz = nx;
          const vt = (vax - vbx) * tx + (vaz - vbz) * tz;
          const jt = clamp(-vt / (1 / A.mass + 1 / B.mass), -0.25 * j, 0.25 * j);
          A.vx += (jt * tx) / A.mass; A.vz += (jt * tz) / A.mass;
          B.vx -= (jt * tx) / B.mass; B.vz -= (jt * tz) / B.mass;
          if (-vn > 0.6) {
            const hx = A.x + rApx - nx * p.r, hz = A.z + rApz - nz * p.r;
            if (A.onImpact) A.onImpact(A, -vn, A.speed, B, 1, { x: hx, z: hz, nx, nz });
            if (B.onImpact) B.onImpact(B, -vn, B.speed, A, 1, { x: hx, z: hz, nx: -nx, nz: -nz });
          }
        }
    }
}
