// Chase camera (third person), cockpit (first person) and a far chase.
// Dragging with a mouse button held orbits the chase cams round the car, or turns
// the driver's head in the cockpit; let go and it drifts back after a moment.
import * as THREE from 'three';
import { EYE, setCockpitView } from './carModel.js';
import { camReach } from './worldQuery.js';

const MODES = ['chase', 'cockpit', 'far'];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _v = new THREE.Vector3(), _look = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.yaw = 0;
    this.shake = 0;
    this.pos = new THREE.Vector3();
    this.first = true;
    // Mouse look: yaw round the car (+ = left), pitch (+ = look up), seconds since let go.
    this.orbit = { yaw: 0, pitch: 0, ty: 0, tp: 0, idle: 10 };
    this.reach = 1;
  }
  // The drag moves a target; the view glides after it, so mouse look is smooth
  // even when the mouse reports in uneven jumps. Let go and it eases back.
  look(dt, L) {
    const o = this.orbit;
    if (L.held) {
      o.ty -= L.dx * 0.0055;
      if (this.mode === 'cockpit') o.ty = clamp(o.ty, -2.3, 2.3);
      o.tp = clamp(o.tp - L.dy * 0.004, -0.9, 0.5);
      o.idle = 0;
    } else {
      o.idle += dt;
      if (o.idle > 1.2) {
        // Head back the short way round.
        const w = wrap(o.ty);
        o.yaw += w - o.ty;
        o.ty = w;
        const k = Math.exp(-dt * 2.4);
        o.ty *= k;
        o.tp *= k;
      }
    }
    const f = 1 - Math.exp(-dt * 12);
    o.yaw += (o.ty - o.yaw) * f;
    o.pitch += (o.tp - o.pitch) * f;
  }
  resetLook() {
    const o = this.orbit;
    o.yaw = o.pitch = o.ty = o.tp = 0;
  }
  cycle(car) {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.apply(car);
    return this.mode;
  }
  set(mode, car) {
    this.mode = mode;
    this.apply(car);
  }
  apply(car) {
    if (car) setCockpitView(car.mesh, this.mode === 'cockpit');
    this.first = true;
    this.resetLook();
  }
  kick(amount) {
    this.shake = Math.min(1.5, this.shake + amount);
  }

  // The chase camera's resting spot behind the car (pos), before any mouse orbit.
  chaseBase(car, pos) {
    const far = this.mode === 'far';
    const back = far ? 11 : 6.6, up = far ? 3.6 : 2.15;
    pos.set(car.x - Math.sin(this.yaw) * back, car.visY + up, car.z - Math.cos(this.yaw) * back);
  }
  // Swing a resting spot round the car by the mouse orbit (yaw round, pitch up/down)
  // and say where to look. Orbiting the lagged spot keeps the swing on a circle.
  orbitPose(car, base, pos, look) {
    const o = this.orbit;
    const ox = base.x - car.x, oz = base.z - car.z, oy = base.y - car.visY;
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
    const rx = ox * c + oz * s, rz = -ox * s + oz * c;
    const r0 = Math.hypot(rx, rz) || 1;
    const elev = clamp(-o.pitch, -0.12, 0.9);
    const k = Math.cos(elev);
    pos.set(car.x + rx * k, car.visY + Math.max(0.7, oy + r0 * Math.sin(elev) * 1.1), car.z + rz * k);
    // From behind, aim a little ahead of the car; from the side or the front, at the car.
    const ahead = 3 * Math.max(0, c);
    look.set(car.x - (ox / r0) * ahead, car.visY + 1.05 - Math.max(0, elev) * 0.35, car.z - (oz / r0) * ahead);
  }

  update(dt, car, t, sway) {
    const cam = this.camera;
    const m = car.mesh;
    this.shake *= Math.exp(-dt * 4);
    const sh = this.shake;
    const jx = (Math.random() - 0.5) * sh * 0.25, jy = (Math.random() - 0.5) * sh * 0.2;

    if (this.mode === 'cockpit') {
      m.body.updateWorldMatrix(true, false);
      _v.copy(EYE).applyMatrix4(m.body.matrixWorld);
      cam.position.copy(_v);
      cam.quaternion.copy(m.body.getWorldQuaternion(_q)).multiply(_flip);
      // Head: look a little into the turn (or where the mouse turns it), plus drunk sway.
      const o = this.orbit;
      const look = car.steer * 0.35 * Math.max(0, 1 - Math.abs(o.yaw) * 2) + clamp(o.yaw, -2.3, 2.3);
      _e.set(
        Math.sin(t * 0.53) * 0.05 * sway + jy * 0.2 - 0.03 + clamp(o.pitch, -0.6, 0.45),
        look + Math.sin(t * 0.41 + 1) * 0.075 * sway + jx * 0.2,
        Math.sin(t * 0.67) * 0.09 * sway,
      );
      cam.quaternion.multiply(_q.setFromEuler(_e));
      cam.fov += (74 - cam.fov) * Math.min(1, dt * 6);
      cam.updateProjectionMatrix();
      this.first = false;
      return;
    }

    const far = this.mode === 'far';
    // Follow the direction of travel when sliding, so a spin shows the slide.
    let target = car.yaw;
    if (car.speed > 4 && car.u > 0) {
      const vy = Math.atan2(car.vx, car.vz);
      let d = vy - car.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      target = car.yaw + d * 0.45;
    }
    if (this.first) this.yaw = target;
    let dy = target - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 5);
    this.chaseBase(car, _v);
    if (this.first) this.pos.copy(_v);
    else this.pos.lerp(_v, Math.min(1, dt * 9));
    this.orbitPose(car, this.pos, _v, _look);
    // Pull in toward the car rather than sit inside a building or a tree; ease back out.
    const py = car.visY + 1.3;
    const reach = Math.max(0.22, camReach(car.x, py, car.z, _v.x, _v.y, _v.z));
    this.reach = this.first || reach < this.reach ? reach : this.reach + (reach - this.reach) * Math.min(1, dt * 2.5);
    _v.set(car.x + (_v.x - car.x) * this.reach, py + (_v.y - py) * this.reach, car.z + (_v.z - car.z) * this.reach);
    cam.position.set(_v.x + jx, _v.y + jy, _v.z);
    cam.lookAt(_look);
    if (sway > 0) {
      // The world rocks and the eyes drift off the road and back.
      cam.rotateZ((Math.sin(t * 0.6) * 0.075 + Math.sin(t * 1.7 + 2) * 0.02) * sway);
      cam.rotateY(Math.sin(t * 0.33 + 0.7) * 0.035 * sway);
      cam.rotateX(Math.sin(t * 0.47 + 1.9) * 0.02 * sway);
    }
    const fov = (far ? 58 : 64) + Math.min(16, car.speed * 0.22);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    this.first = false;
  }
}
