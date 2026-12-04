// Crash effects. Where a car hits something: sparks off the metal, a puff of dust,
// a burst of window glass on a hard hit, and bits of the car flying off (Kenney Car
// Kit debris, CC0, recoloured in the car's paint). The bodywork dents where it hit
// and the body jolts. As a car's health runs down, smoke comes from under the
// bonnet: grey wisps, then thick black smoke once it's nearly wrecked.
// Each effect is a fixed pool drawn in one draw call.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GRAV = 9.8;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ sparks
// Line segments stretched along their velocity, additive and bright enough to bloom.
class Sparks {
  constructor(scene, n = 600) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.next = 0;
    this.live = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, life) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life;
    this.live = 1.5;
  }
  update(dt) {
    if (this.live <= 0) return;
    this.live -= dt;
    this.mesh.visible = true;
    const { p, v, life, max } = this, P = this.pos.array, C = this.col.array;
    for (let i = 0; i < this.n; i++) {
      const a = i * 3, b = i * 6;
      if (life[i] <= 0) {
        P.fill(0, b, b + 6);
        C.fill(0, b, b + 6);
        continue;
      }
      life[i] -= dt;
      v[a + 1] -= GRAV * dt;
      p[a] += v[a] * dt;
      p[a + 1] += v[a + 1] * dt;
      p[a + 2] += v[a + 2] * dt;
      if (p[a + 1] < 0.03) {
        p[a + 1] = 0.03;
        v[a + 1] = Math.abs(v[a + 1]) * 0.35;
        v[a] *= 0.6;
        v[a + 2] *= 0.6;
      }
      const f = Math.max(0, life[i] / max[i]), s = 0.028;
      P[b] = p[a]; P[b + 1] = p[a + 1]; P[b + 2] = p[a + 2];
      P[b + 3] = p[a] - v[a] * s; P[b + 4] = p[a + 1] - v[a + 1] * s; P[b + 5] = p[a + 2] - v[a + 2] * s;
      // White-hot head, orange tail, cooling to red as it dies.
      C[b] = 5 * f; C[b + 1] = 3.2 * f * f; C[b + 2] = 1.2 * f * f * f;
      C[b + 3] = 1.6 * f; C[b + 4] = 0.45 * f * f; C[b + 5] = 0.06 * f;
    }
    this.pos.needsUpdate = this.col.needsUpdate = true;
    if (this.live <= 0) this.mesh.visible = false;
  }
}

// ------------------------------------------------------------------ puffs
// Dust and smoke: camera-facing soft quads, each with its own size, colour and
// alpha (a small instanced shader), fogged like the rest of the scene.
function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  // A lumpy blob: a few soft circles, so a puff isn't a perfect disc.
  for (const [x, y, r, a] of [[32, 32, 27, 0.85], [23, 28, 16, 0.6], [41, 26, 15, 0.6], [29, 41, 16, 0.55], [43, 40, 12, 0.5]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${a})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}
class Puffs {
  constructor(scene, n = 360) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.a0 = new Float32Array(n);
    this.rgb = new Float32Array(n * 3);
    this.next = 0;
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos);
    g.setAttribute('iCol', this.iCol);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
      vertexShader: /* glsl */ `
        attribute vec4 iPos; attribute vec4 iCol;
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv; vCol = iCol;
          vec4 mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0);
          mvPosition.xy += position.xy * iPos.w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(vCol.rgb, texture2D(map, vUv).a * vCol.a);
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    mat.uniforms.map.value = puffTexture(); // after the merge: it clones textures
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.geo = g;
    scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, size, grow, life, r, gc, b, a) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.size[i] = size;
    this.grow[i] = grow;
    this.life[i] = this.max[i] = life;
    this.a0[i] = a;
    this.rgb.set([r, gc, b], i * 3);
  }
  update(dt) {
    const { p, v, size, grow, life, max, a0, rgb } = this, P = this.iPos.array, C = this.iCol.array;
    let k = 0;
    const drag = Math.exp(-dt * 1.6);
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) continue;
      const a = i * 3;
      v[a] *= drag;
      v[a + 2] *= drag;
      v[a + 1] = v[a + 1] * drag + 0.25 * dt; // warm smoke keeps rising
      p[a] += v[a] * dt;
      p[a + 1] += v[a + 1] * dt;
      p[a + 2] += v[a + 2] * dt;
      size[i] += grow[i] * dt;
      const t = 1 - life[i] / max[i];
      const alpha = a0[i] * Math.min(1, t * 8) * (1 - t);
      P[k * 4] = p[a]; P[k * 4 + 1] = p[a + 1]; P[k * 4 + 2] = p[a + 2]; P[k * 4 + 3] = size[i];
      C[k * 4] = rgb[a]; C[k * 4 + 1] = rgb[a + 1]; C[k * 4 + 2] = rgb[a + 2]; C[k * 4 + 3] = alpha;
      k++;
    }
    this.geo.instanceCount = k;
    this.mesh.visible = k > 0;
    if (k) this.iPos.needsUpdate = this.iCol.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ glass
// Little tumbling shards that glint, bounce, and lie on the road for a while.
class Glass {
  constructor(scene, n = 360) {
    this.n = n;
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.6, -0.5, 0, -0.4, 0.55, 0, -0.3], 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const mat = new THREE.MeshStandardMaterial({ color: 0xcfe7ee, roughness: 0.05, metalness: 0.85, transparent: true, opacity: 0.9, side: THREE.DoubleSide, envMapIntensity: 2 });
    this.mesh = new THREE.InstancedMesh(tri, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.s = [];
    for (let i = 0; i < n; i++) this.s.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), size: 0, life: 0, rest: false });
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.zero);
    this.next = 0;
    this.live = 0;
    this.m = new THREE.Matrix4();
    this.sc = new THREE.Vector3();
    this.dq = new THREE.Quaternion();
  }
  emit(x, y, z, vx, vy, vz, size) {
    const s = this.s[this.next];
    this.next = (this.next + 1) % this.n;
    s.p.set(x, y, z);
    s.v.set(vx, vy, vz);
    s.q.setFromEuler(new THREE.Euler(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3)));
    s.w.set(rand(-20, 20), rand(-20, 20), rand(-20, 20));
    s.size = size;
    s.life = rand(14, 20);
    s.rest = false;
    this.live = 21;
  }
  update(dt) {
    if (this.live <= 0) return;
    this.live -= dt;
    this.mesh.visible = true;
    const { m, sc, dq } = this;
    for (let i = 0; i < this.n; i++) {
      const s = this.s[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        this.mesh.setMatrixAt(i, this.zero);
        continue;
      }
      if (!s.rest) {
        s.v.y -= GRAV * dt;
        s.p.addScaledVector(s.v, dt);
        const wl = s.w.length();
        if (wl > 0.01) s.q.premultiply(dq.setFromAxisAngle(sc.copy(s.w).divideScalar(wl), wl * dt));
        if (s.p.y < 0.025) {
          s.p.y = 0.025;
          s.v.y = Math.abs(s.v.y) * 0.25;
          s.v.x *= 0.45;
          s.v.z *= 0.45;
          s.w.multiplyScalar(0.4);
          if (s.v.lengthSq() < 0.15) {
            s.rest = true;
            // Lie flat on the road at whatever angle it landed.
            s.q.setFromAxisAngle(sc.set(0, 1, 0), Math.random() * 6.3);
          }
        }
      }
      const k = s.size * Math.min(1, s.life);
      m.compose(s.p, s.q, sc.set(k, k, k));
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.live <= 0) this.mesh.visible = false;
  }
}

// ------------------------------------------------------------------ debris
const PARTS = {
  // name: [kind, how hard a hit has to be to throw it]
  'debris-bolt': ['steel', 8],
  'debris-nut': ['steel', 8],
  'debris-plate-small-a': ['paint', 10],
  'debris-plate-small-b': ['trim', 10],
  'debris-plate-a': ['paint', 14],
  'debris-plate-b': ['paint', 14],
  'debris-spoiler-a': ['paint', 15],
  'debris-bumper': ['paint', 16],
  'debris-door': ['paint', 22],
  'debris-tire': ['rubber', 22],
};
const SCALE = 1.25; // Kenney's cars are 1.5 m wide; ours are about 1.85

class Debris {
  constructor(scene, max = 36) {
    this.scene = scene;
    this.max = max;
    this.list = [];
    this.geos = {};
    this.mats = {};
    this.steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.35, metalness: 0.9 });
    this.rubber = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 });
    this.trim = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.6 });
    this.dq = new THREE.Quaternion();
    this.ax = new THREE.Vector3();
  }
  // Load the parts. The palette texture tells painted panels (orange in Kenney's
  // atlas) from trim and glass, so a door comes off in the car's colour with a dark
  // window frame.
  async load(base) {
    const loader = new GLTFLoader();
    await Promise.all(
      Object.keys(PARTS).map(async (name) => {
        try {
          const gltf = await loader.loadAsync(`${base}${name}.glb`);
          let mesh = null;
          gltf.scene.traverse((o) => (o.isMesh && !mesh ? (mesh = o) : null));
          if (!mesh) return;
          mesh.updateWorldMatrix(true, false);
          const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
          geo.scale(SCALE, SCALE, SCALE);
          geo.computeBoundingBox();
          geo.center();
          geo.computeBoundingSphere();
          const pal = palette(mesh.material.map && mesh.material.map.image);
          const uv = geo.attributes.uv, n = geo.attributes.position.count, col = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            const [r, g, b] = pal ? pal(uv.getX(i), uv.getY(i)) : [255, 120, 60];
            const painted = r > g + 50 && r > b + 50; // the orange panels
            const v = painted ? 1 : 0.035;
            col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
          }
          geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k);
          this.geos[name] = geo;
        } catch (e) {
          console.warn('debris', name, e);
        }
      }),
    );
  }
  paint(hex) {
    if (!this.mats[hex]) this.mats[hex] = new THREE.MeshPhysicalMaterial({ color: hex, vertexColors: true, metalness: 0.35, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    return this.mats[hex];
  }
  throw(name, x, y, z, vx, vy, vz, colorHex) {
    const geo = this.geos[name];
    if (!geo) return;
    const kind = PARTS[name][0];
    const mat = kind === 'paint' ? this.paint(colorHex) : kind === 'steel' ? this.steel : kind === 'rubber' ? this.rubber : this.trim;
    let d;
    if (this.list.length >= this.max) {
      d = this.list.shift();
      this.scene.remove(d.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    mesh.quaternion.setFromEuler(new THREE.Euler(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3)));
    this.scene.add(mesh);
    const r = geo.boundingSphere.radius;
    d = { mesh, v: new THREE.Vector3(vx, vy, vz), w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), r, rest: false, life: 40 };
    this.list.push(d);
  }
  update(dt, cx, cz) {
    const { dq, ax } = this;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i], m = d.mesh;
      d.life -= dt;
      // Gone after a while, or once you're far away.
      if (d.life <= 0 || (m.position.x - cx) ** 2 + (m.position.z - cz) ** 2 > 260 * 260) {
        this.scene.remove(m);
        this.list.splice(i, 1);
        continue;
      }
      if (d.rest) continue;
      d.v.y -= GRAV * dt;
      m.position.addScaledVector(d.v, dt);
      const wl = d.w.length();
      if (wl > 0.01) m.quaternion.premultiply(dq.setFromAxisAngle(ax.copy(d.w).divideScalar(wl), wl * dt));
      const floor = d.r * 0.3;
      if (m.position.y < floor) {
        m.position.y = floor;
        d.v.y = Math.abs(d.v.y) * 0.3;
        d.v.x *= 0.55;
        d.v.z *= 0.55;
        d.w.multiplyScalar(0.5);
        if (d.v.lengthSq() < 0.3 && wl < 1.5) {
          d.rest = true;
          // Settle flat-ish on the road.
          const e = new THREE.Euler().setFromQuaternion(m.quaternion, 'YXZ');
          m.quaternion.setFromEuler(new THREE.Euler(Math.round(e.x / Math.PI) * Math.PI, e.y, Math.round(e.z / Math.PI) * Math.PI, 'YXZ'));
          m.position.y = 0.02 + d.r * 0.15;
        }
      }
    }
  }
}
// Reads Kenney's palette texture: (u, v) -> [r, g, b].
function palette(image) {
  if (!image) return null;
  try {
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    return (u, v) => {
      const x = clamp(Math.floor(u * c.width), 0, c.width - 1), y = clamp(Math.floor(v * c.height), 0, c.height - 1);
      const k = (y * c.width + x) * 4;
      return [d[k], d[k + 1], d[k + 2]];
    };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ dents
// Pushes the bodywork in around a hit: a smooth dent (Gaussian), with the normals
// tilted toward its centre so it catches the light. Each car's geometry is cloned
// the first time it's dented; a dent is capped so a car crumples, not caves in.
const MAX_DENT = 0.24;
export function dent(car, hit, vn) {
  const m = car.mesh;
  if (!m || !m.dentable) return;
  // The hit point and the push direction in the car's own frame.
  const cs = Math.cos(car.yaw), sn = Math.sin(car.yaw);
  const dx = hit.x - car.x, dz = hit.z - car.z;
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
  const nx = hit.nx * cs - hit.nz * sn, nz = hit.nx * sn + hit.nz * cs;
  const depth = Math.min(0.14, 0.0065 * vn), rad = 0.32 + vn * 0.022, r2 = rad * rad;
  const cy = 0.62;
  for (const mesh of m.dentable) {
    if (!mesh.userData.own) {
      mesh.geometry = mesh.geometry.clone();
      mesh.userData.own = true;
      mesh.userData.dent = new Float32Array(mesh.geometry.attributes.position.count);
    }
    const pos = mesh.geometry.attributes.position, nrm = mesh.geometry.attributes.normal, acc = mesh.userData.dent;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const ex = px - lx, ey = (py - cy) * 0.8, ez = pz - lz;
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 > r2 * 4) continue;
      const w = Math.exp(-d2 / r2);
      const amt = Math.min(depth * w, MAX_DENT - acc[i]);
      if (amt <= 0.0005) continue;
      acc[i] += amt;
      pos.setXYZ(i, px + nx * amt, py - amt * 0.25, pz + nz * amt);
      if (nrm) {
        // Tilt toward the dent's centre by its slope.
        const k = (2 * amt) / r2;
        let ax = nrm.getX(i) - ex * k, ay = nrm.getY(i) - ey * k, az = nrm.getZ(i) - ez * k;
        const l = Math.hypot(ax, ay, az) || 1;
        nrm.setXYZ(i, ax / l, ay / l, az / l);
      }
      moved = true;
    }
    if (moved) {
      pos.needsUpdate = true;
      if (nrm) nrm.needsUpdate = true;
    }
  }
}

// ------------------------------------------------------------------ the effects
export class CrashFx {
  constructor(scene) {
    this.sparks = new Sparks(scene);
    this.puffs = new Puffs(scene);
    this.glass = new Glass(scene);
    this.debris = new Debris(scene);
    this.debris.load(import.meta.env.BASE_URL + 'cars/debris/');
    this.smokeT = new Map();
  }

  // A hit at `hit` ({x, z, nx, nz}: the contact point and the push-out normal) at
  // vn m/s. `soft` for trees and hedges: no sparks or glass, wood and leaves.
  hit(car, vn, hit, { soft = false, other = null } = {}) {
    if (!hit || vn < 1.2) return;
    const now = performance.now() / 1000;
    // Car-to-car contacts report every touching pair; one burst per car per moment.
    const fresh = !car.fxAt || now - car.fxAt > 0.12;
    car.fxAt = now;
    const { x, z, nx, nz } = hit;
    const tx = -nz, tz = nx; // along the surface
    const along = car.vx * tx + car.vz * tz; // which way the car was sliding along it
    const sgn = along >= 0 ? 1 : -1;
    const y = 0.5;
    // Sparks: metal on metal or concrete, scattering along the surface the way the
    // car was going, out from the wall, and up.
    if (!soft) {
      const n = Math.round(clamp((vn - 1) * (fresh ? 5 : 1.5), 2, 90));
      for (let i = 0; i < n; i++) {
        const sp = rand(3, 7 + vn * 0.5);
        const a = rand(-0.9, 0.9);
        this.sparks.emit(
          x + rand(-0.15, 0.15), y + rand(-0.25, 0.25), z + rand(-0.15, 0.15),
          (tx * sgn * Math.cos(a) + nx * Math.abs(Math.sin(a))) * sp + car.vx * 0.3, rand(0.5, 4 + vn * 0.15), (tz * sgn * Math.cos(a) + nz * Math.abs(Math.sin(a))) * sp + car.vz * 0.3,
          rand(0.25, 0.75),
        );
      }
    }
    if (!fresh) return;
    // Dust (and leaves off a tree).
    const nd = Math.round(clamp(vn / 3, 1, 7));
    for (let i = 0; i < nd; i++) {
      const leaf = soft && i % 2;
      this.puffs.emit(x + rand(-0.4, 0.4), rand(0.2, 0.9), z + rand(-0.4, 0.4), nx * rand(0.5, 2) + car.vx * 0.15, rand(0.2, 1), nz * rand(0.5, 2) + car.vz * 0.15,
        rand(0.6, 1.1), rand(1.2, 2.2), rand(0.9, 1.6),
        leaf ? 0.16 : 0.42, leaf ? 0.2 : 0.39, leaf ? 0.08 : 0.35, leaf ? 0.5 : 0.32 + vn * 0.012);
    }
    if (soft) return;
    // Window glass on a hard hit.
    if (vn > 9) {
      const n = Math.round(clamp((vn - 9) * 7, 8, 110));
      for (let i = 0; i < n; i++) {
        const sp = rand(1, 3 + vn * 0.18);
        this.glass.emit(x + rand(-0.4, 0.4), rand(0.85, 1.25), z + rand(-0.4, 0.4),
          nx * sp * rand(0.3, 1) + tx * rand(-2, 2) + car.vx * 0.5, rand(0.5, 3.5), nz * sp * rand(0.3, 1) + tz * rand(-2, 2) + car.vz * 0.5,
          rand(0.025, 0.06));
      }
    }
    // Bits of the car.
    if (vn > 8) {
      const paint = car.mesh && car.mesh.paint ? car.mesh.paint.color.getHex() : 0x888888;
      const names = Object.keys(PARTS).filter((k) => vn >= PARTS[k][1]);
      const n = vn > 22 ? 5 : vn > 15 ? 3 : vn > 11 ? 2 : 1;
      for (let i = 0; i < n && names.length; i++) {
        // The heavier pieces first on the biggest hits.
        const name = names[vn > 15 && i === 0 ? names.length - 1 - Math.floor(Math.random() * Math.min(3, names.length)) : Math.floor(Math.random() * names.length)];
        const sp = rand(2, 4 + vn * 0.2);
        this.debris.throw(name, x + rand(-0.3, 0.3), rand(0.5, 1), z + rand(-0.3, 0.3),
          nx * sp + tx * sgn * rand(0, 3) + car.vx * 0.45, rand(1.5, 3 + vn * 0.15), nz * sp + tz * sgn * rand(0, 3) + car.vz * 0.45, paint);
      }
    }
    // A hard hit: a burst of steam from the radiator.
    if (vn > 14) for (let i = 0; i < 6; i++) this.puffs.emit(x, rand(0.6, 1.1), z, rand(-1, 1), rand(1, 2.5), rand(-1, 1), rand(0.5, 0.9), rand(1.8, 2.6), rand(1.2, 2), 0.85, 0.86, 0.88, 0.55);
  }

  // Smoke from under the bonnet once health is down (health = 100 - damage).
  smoke(car, dt) {
    const health = 100 - (car.damage || 0);
    if (health > 50) return;
    const bad = clamp((50 - health) / 50, 0, 1); // 0 at half health, 1 wrecked
    let t = (this.smokeT.get(car) || 0) - dt;
    if (t <= 0) {
      t = car.wrecked ? 0.035 : 0.22 - bad * 0.15;
      const L = car.mesh && car.mesh.spec ? car.mesh.spec.L : 4.6;
      const off = L / 2 - 0.85, sn = Math.sin(car.yaw), cs = Math.cos(car.yaw);
      const x = car.x + sn * off, z = car.z + cs * off;
      const grey = car.wrecked ? 0.05 : 0.5 - bad * 0.42;
      this.puffs.emit(x + rand(-0.3, 0.3), 1.0, z + rand(-0.3, 0.3), car.vx * 0.25 + rand(-0.3, 0.3), rand(0.8, 1.5) + bad, car.vz * 0.25 + rand(-0.3, 0.3),
        0.45 + bad * 0.45, 0.9 + bad * 1.6, 2.2 + bad * 1.6, grey, grey, grey * 1.02, 0.55 + bad * 0.35);
    }
    this.smokeT.set(car, t);
  }

  update(dt, cars, focus) {
    this.sparks.update(dt);
    this.glass.update(dt);
    if (cars) for (const c of cars) if (c.damage > 50 && (!focus || (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 < 150 * 150)) this.smoke(c, dt);
    this.puffs.update(dt);
    if (focus) this.debris.update(dt, focus.x, focus.z);
  }
}
