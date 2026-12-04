// Street-level detail for the city: shopfronts with lit signs, ledges and
// cornices, awnings, fire escapes, water towers, kerbside props, street trees,
// road wear, light streaks on the wet road, and cars parked in the speedway lot.
// Everything is merged or instanced and every texture is drawn in code, so the
// whole layer is a couple of dozen draw calls and nothing to download.
import * as THREE from 'three';
import { tod } from './timeOfDay.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, PARKING, PARKS, HOME_BLOCK, HOME, DROPOFF, roadCenters } from './config.js';
import * as Q from './worldQuery.js';
import * as TX from './textures.js';
import { Geo } from './geo.js';
import { parkedParts } from './carBody.js';

const UP = new THREE.Vector3(0, 1, 0);

function std(o) {
  return new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
}
function fixed(m, { cast = false, receive = true } = {}) {
  m.castShadow = cast;
  m.receiveShadow = receive;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}

// Instances from [{ x, y, z, rot, s: number | [sx, sy, sz], color }].
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function instanced(geo, mat, list, { cast = false, receive = true } = {}) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, i) => {
    _q.setFromAxisAngle(UP, it.rot || 0);
    _p.set(it.x, it.y || 0, it.z);
    if (Array.isArray(it.s)) _s.set(it.s[0], it.s[1], it.s[2]);
    else _s.setScalar(it.s || 1);
    im.setMatrixAt(i, _m.compose(_p, _q, _s));
    if (it.color !== undefined || mat.vertexColors) im.setColorAt(i, _c.set(it.color ?? 0xffffff));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = cast;
  im.receiveShadow = receive;
  return im;
}

// Small helper for vertex-coloured props: transform a primitive, paint it, strip uv.
function part(geo, hex, { x = 0, y = 0, z = 0, rx = 0, rz = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const merge = (parts) => {
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
};
const Cyl = (r0, r1, h, n = 10, open = false, t0 = 0, tl = Math.PI * 2) => new THREE.CylinderGeometry(r0, r1, h, n, 1, open, t0, tl);
const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Dome = (r, n = 10) => new THREE.SphereGeometry(r, n, 5, 0, Math.PI * 2, 0, Math.PI / 2);

// --------------------------------------------------------------------------- prop shapes

function propGeos() {
  const steel = 0x3b3e42, dark = 0x1b1c1e;
  const hydrant = merge([
    part(Cyl(0.17, 0.19, 0.08), 0x8f1a14, { y: 0.04 }),
    part(Cyl(0.12, 0.13, 0.5), 0xa81e16, { y: 0.33 }),
    part(Dome(0.13), 0xb8b8b2, { y: 0.58 }),
    part(Cyl(0.035, 0.045, 0.08, 6), 0x9a9a95, { y: 0.73 }),
    part(Cyl(0.05, 0.05, 0.34, 8), 0xa81e16, { y: 0.45, rz: Math.PI / 2 }),
    part(Cyl(0.065, 0.065, 0.2, 8), 0xa81e16, { y: 0.42, z: 0.1, rx: Math.PI / 2 }),
  ]);
  const trash = merge([
    part(Cyl(0.3, 0.27, 0.9, 12), 0xffffff, { y: 0.45 }),
    part(Cyl(0.32, 0.32, 0.07, 12), 0x8a8a8a, { y: 0.93 }),
    part(Cyl(0.18, 0.18, 0.02, 10), 0x050505, { y: 0.97 }),
  ]);
  const news = merge([
    part(Box(0.42, 0.6, 0.4), 0xffffff, { y: 0.58 }),
    part(Box(0.34, 0.2, 0.02), 0x101418, { y: 0.72, z: 0.2 }),
    part(Box(0.3, 0.04, 0.02), 0x2a2a2a, { y: 0.5, z: 0.2 }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => part(Box(0.03, 0.28, 0.03), steel, { x: sx * 0.18, y: 0.14, z: sz * 0.17 }))),
  ]);
  const mailbox = merge([
    part(Box(0.5, 0.78, 0.46), 0x1c3f8c, { y: 0.6 }),
    part(Cyl(0.25, 0.25, 0.46, 12, false, -Math.PI / 2, Math.PI), 0x1c3f8c, { y: 0.99, rx: -Math.PI / 2 }),
    part(Box(0.3, 0.03, 0.02), 0x0c0c0c, { y: 0.86, z: 0.235 }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => part(Box(0.05, 0.22, 0.05), dark, { x: sx * 0.2, y: 0.11, z: sz * 0.18 }))),
  ]);
  const benchParts = () => [
    part(Box(1.8, 0.05, 0.42), 0x6b4a2c, { y: 0.45 }),
    part(Box(1.8, 0.34, 0.04), 0x6b4a2c, { y: 0.72, z: -0.2 }),
    part(Box(0.06, 0.45, 0.42), dark, { x: -0.78, y: 0.225 }),
    part(Box(0.06, 0.45, 0.42), dark, { x: 0.78, y: 0.225 }),
  ];
  const bench = merge(benchParts());
  // Bus shelter: local +z points away from the kerb; the open side faces the road.
  const shelter = merge([
    part(Box(3.9, 0.1, 1.8), 0x2a2d31, { y: 2.45, z: 0.85 }),
    ...[-1.88, 1.88].flatMap((x) => [0.02, 1.68].map((z) => part(Box(0.08, 2.4, 0.08), 0x2a2d31, { x, y: 1.2, z }))),
    part(Box(0.14, 1.9, 1.34), 0x1c1d20, { x: 1.88, y: 1.25, z: 0.85 }),
    ...benchParts().map((g) => g.rotateY(Math.PI).translate(-0.4, 0, 1.38)),
  ]);
  const glass = (() => {
    const back = new THREE.PlaneGeometry(3.6, 2.0);
    back.translate(0, 1.35, 1.68);
    const side = new THREE.PlaneGeometry(1.5, 2.0);
    side.rotateY(Math.PI / 2);
    side.translate(-1.88, 1.35, 0.88);
    return merge([back, side]);
  })();
  // Two lit posters, one on each face of the end panel.
  const ads = (() => {
    const a = new THREE.PlaneGeometry(1.2, 1.7);
    a.rotateY(Math.PI / 2);
    a.translate(1.96, 1.25, 0.85);
    const b = new THREE.PlaneGeometry(1.2, 1.7);
    b.rotateY(-Math.PI / 2);
    b.translate(1.8, 1.25, 0.85);
    const uvA = a.attributes.uv, uvB = b.attributes.uv;
    for (let i = 0; i < 4; i++) {
      uvA.setX(i, uvA.getX(i) / 3);
      uvB.setX(i, 2 / 3 + uvB.getX(i) / 3);
    }
    return merge([a, b]);
  })();
  const tower = merge([
    part(Cyl(1.75, 1.75, 2.9, 14), 0x6a5038, { y: 3.95 }),
    ...[3.0, 3.9, 4.8].map((y) => part(Cyl(1.78, 1.78, 0.06, 14), 0x2a2622, { y })),
    part(new THREE.ConeGeometry(1.95, 1.1, 14), 0x3a3029, { y: 5.95 }),
    part(Cyl(1.95, 1.95, 0.12, 14), 0x1d1d1f, { y: 2.45 }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => part(Box(0.16, 2.4, 0.16), 0x1d1d1f, { x: sx * 1.15, y: 1.2, z: sz * 1.15 }))),
  ]);
  return { hydrant, trash, news, mailbox, bench, shelter, glass, ads, tower };
}

// Fire escape, one floor: platform, railings and (optionally) the stair up to the
// next floor. Local x runs along the wall, +z points away from it.
function fireEscapeGeo(withStair) {
  const p = [], n = [], u = [];
  const quad = (a, b, c, d, uv) => {
    const e1 = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a));
    const e2 = new THREE.Vector3().subVectors(new THREE.Vector3(...d), new THREE.Vector3(...a));
    const nn = e1.cross(e2).normalize();
    for (const [v, t] of [[a, uv[0]], [b, uv[1]], [c, uv[2]], [a, uv[0]], [c, uv[2]], [d, uv[3]]]) {
      p.push(...v);
      n.push(nn.x, nn.y, nn.z);
      u.push(...t);
    }
  };
  const W = 2.3, D = 1.15, R = 0.95, T = 0.06;
  const solid = [[0.8, 0.1], [0.95, 0.1], [0.95, 0.9], [0.8, 0.9]];
  quad([-W, T, 0], [-W, T, D], [W, T, D], [W, T, 0], solid); // top
  quad([-W, 0, 0], [W, 0, 0], [W, 0, D], [-W, 0, D], solid); // underside
  quad([-W, 0, D], [W, 0, D], [W, T, D], [-W, T, D], solid); // front edge
  const rail = (a, b, len) => {
    const v1 = len * 0.52;
    quad([...a.slice(0, 1), T, a[1]], [b[0], T, b[1]], [b[0], R, b[1]], [a[0], R, a[1]], [[0.5, 0], [0.5, v1], [0, v1], [0, 0]]);
  };
  rail([-W, D], [W, D], 2 * W);
  rail([W, D], [W, 0], D);
  rail([-W, 0], [-W, D], D);
  if (withStair) {
    const L = Math.hypot(3.8, 3.5) * 0.39;
    quad([-1.9, T, 0.3], [-1.9, T, 0.9], [1.9, 3.5 + T, 0.9], [1.9, 3.5 + T, 0.3], [[0.5, 0], [0.75, 0], [0.75, L], [0.5, L]]);
  } else {
    // Gooseneck ladder up to the roof edge.
    quad([1.6, T, 0.15], [2.1, T, 0.15], [2.1, 2.6, 0.15], [1.6, 2.6, 0.15], [[0.5, 0], [0.75, 0], [0.75, 1.0], [0.5, 1.0]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.computeBoundingSphere();
  return g;
}

// --------------------------------------------------------------------------- light streaks

// Reflections of street lamps and neon on wet asphalt. A light at height H seen
// from a camera at height h has its mirror image on the ground d * h / (h + H)
// from the camera; on wet asphalt that smears into a streak running from the
// light's foot to just past that point. The streak is re-aimed in the vertex
// shader every frame and widens with distance so it keeps a steady width on
// screen. Instance scale: x = width, y = light height; colour = light colour.
function streakMesh(list) {
  if (!list.length) return null;
  const geo = new THREE.PlaneGeometry(1, 1, 1, 8);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 0.5);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vFade;
      varying float vMir;
      // 1 on asphalt: the city grid (roads every 78 m, 14 m wide), the access road
      // and the speedway lot; 0 on sidewalks, roofs and grass.
      float asphalt(vec2 p) {
        vec2 q = abs(p - 78.0 * floor(p / 78.0 + 0.5));
        float city = step(max(abs(p.x), abs(p.y)), 241.0) * (1.0 - smoothstep(6.0, 7.0, min(q.x, q.y)));
        float access = step(241.0, p.y) * step(p.y, 361.0) * (1.0 - smoothstep(6.0, 7.0, abs(p.x)));
        float lot = step(-110.0, p.x) * step(p.x, 110.0) * step(${PARKING.z0.toFixed(1)}, p.y) * step(p.y, ${PARKING.z1.toFixed(1)});
        return max(city, max(access, lot));
      }
      // 1 if a city block (beyond its sidewalk) stands between a and b.
      float blocked(vec2 a, vec2 b) {
        float occ = 0.0;
        for (int k = 1; k < 10; k++) {
          vec2 p = mix(a, b, float(k) / 10.0);
          vec2 q = abs(p - 78.0 * floor(p / 78.0 + 0.5));
          occ = max(occ, step(max(abs(p.x), abs(p.y)), 234.0) * step(11.5, min(q.x, q.y)));
        }
        return occ;
      }
      void main() {
        vec3 base = instanceMatrix[3].xyz;
        float w = length(instanceMatrix[0].xyz);
        float H = length(instanceMatrix[1].xyz);
        vec2 toCam = cameraPosition.xz - base.xz;
        float d = length(toCam);
        vec2 dir = toCam / max(d, 1e-3);
        vec2 side = vec2(-dir.y, dir.x);
        float ch = max(cameraPosition.y, 0.3);
        float dm = d * ch / (ch + H);
        float len = max(d - 0.55 * dm, 0.5);
        float along = position.z * len;
        float dv = max(d - along, 0.5);
        vec2 p = base.xz + side * position.x * w * clamp(dv / 16.0, 0.22, 3.0) + dir * along;
        vUv = vec2(position.x + 0.5, position.z);
        vMir = clamp((d - dm) / len, 0.05, 0.95);
        vCol = instanceColor;
        // Only where the mirror point itself lands on wet asphalt.
        float onRoad = asphalt(cameraPosition.xz - dir * dm) * (1.0 - blocked(cameraPosition.xz, base.xz));
        vFade = onRoad * (1.0 - smoothstep(110.0, 240.0, d)) * smoothstep(4.0, 12.0, d) * (1.0 - smoothstep(25.0, 50.0, cameraPosition.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.04, p.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vFade;
      varying float vMir;
      void main() {
        float xx = (vUv.x - 0.5) * 3.2;
        float a = exp(-xx * xx * 2.0);
        float y = clamp(vUv.y, 0.0, 1.0);
        float s = smoothstep(0.0, vMir, y);
        float l = smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(vMir, 1.0, y)) * (0.15 + 0.85 * s * s);
        gl_FragColor = vec4(max(vCol * a * l * vFade, 0.0), 1.0);
      }`,
  });
  const im = instanced(geo, mat, list);
  im.frustumCulled = false;
  im.renderOrder = 1;
  return im;
}

// --------------------------------------------------------------------------- main

export function buildCityDetail(scene, { blds, lamps, trees, signs, signColors, shadows }) {
  const r = TX.rng(9090);
  const cs = roadCenters();
  const hw = CITY.road / 2;

  // ---- Shopfronts, pilasters, ledges, cornices, awnings, fire escapes, water towers
  const shops = TX.shopAtlas();
  const shopG = new Geo(), stoneG = new Geo(), metalG = new Geo(), awnG = new Geo();
  const escapes = [], escapeTops = [], towers = [];
  const units = TX.SHOPS.length;
  const litCell = (k) => !!TX.SHOPS[k][3];
  const awningOK = (k) => TX.SHOPS[k][1] && TX.SHOPS[k][0] !== 'FOR LEASE';

  const streetSides = (b) => {
    const { x0, z0, x1, z1, blk } = b, out = [];
    if (z1 > blk.iz1 - 3.6) out.push([x0, z1, x1, z1, 0, 1]);
    if (z0 < blk.iz0 + 3.6) out.push([x1, z0, x0, z0, 0, -1]);
    if (x1 > blk.ix1 - 3.6) out.push([x1, z1, x1, z0, 1, 0]);
    if (x0 < blk.ix0 + 3.6) out.push([x0, z0, x0, z1, -1, 0]);
    return out;
  };
  // Axis-aligned box from a side, an along-wall span and an outward span.
  const sideBox = (g, side, s0, s1, o0, o1, y0, y1, tile = 3) => {
    const [ax, az, bx, bz, nx, nz] = side, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
    const xs = [ax + tx * s0 + nx * o0, ax + tx * s1 + nx * o1], zs = [az + tz * s0 + nz * o0, az + tz * s1 + nz * o1];
    g.box(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), y0, y1, tile);
  };

  for (const b of blds) {
    const { x0, z0, x1, z1, h, v } = b;
    const tower = v === 0 || v === 3;
    const trim = tower ? metalG : stoneG;
    if (b.house) {
      // Houses: a simple eave line and nothing at street level.
      trim.box(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h - 0.3, h, 3, false);
      trim.under(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h - 0.3, (x, z) => [x / 3, z / 3]);
      continue;
    }
    // Cornice / parapet ring round the roof.
    const o = tower ? 0.08 : 0.16, T = 0.5, ch = tower ? 1.1 : 0.65;
    const X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, ya = h - (tower ? 0.6 : 0.35), yb = h + ch;
    trim.box(X0, Z0, X1, Z0 + T, ya, yb);
    trim.box(X0, Z1 - T, X1, Z1, ya, yb);
    trim.box(X0, Z0 + T, X0 + T, Z1 - T, ya, yb);
    trim.box(X1 - T, Z0 + T, X1, Z1 - T, ya, yb);
    if (!tower) trim.under(X0, Z0, X1, Z1, ya, (x, z) => [x / 3, z / 3]);
    // Ledge over the shops.
    trim.box(x0 - 0.22, z0 - 0.22, x1 + 0.22, z1 + 0.22, 3.45, 3.8);
    trim.under(x0 - 0.22, z0 - 0.22, x1 + 0.22, z1 + 0.22, 3.45, (x, z) => [x / 3, z / 3]);

    const sides = streetSides(b);
    // Each building deals its shops from a shuffled deck, so no shop repeats on it.
    const deck = [...Array(units).keys()];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    let dealt = 0;
    for (const side of sides) {
      const [ax, az, bx, bz, nx, nz] = side, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
      const P = (s, off) => [ax + tx * s + nx * off, az + tz * s + nz * off];
      const n = Math.max(1, Math.round((L - 0.7) / 7.2)), w = (L - 0.7) / n;
      for (let i = 0; i < n; i++) {
        const k = deck[dealt++ % units];
        const s0 = 0.35 + i * w, s1 = s0 + w;
        const [qx0, qz0] = P(s0 + 0.15, 0.06), [qx1, qz1] = P(s1 - 0.15, 0.06);
        const cx = k % 4, cy = Math.floor(k / 4), e = 0.004;
        shopG.wall(qx0, qz0, qx1, qz1, 0.15, 3.45, cx / 4 + e, (cx + 1) / 4 - e, 1 - (cy + 1) / 4 + e, 1 - cy / 4 - e);
        // Awning over some open shops.
        if (!tower && awningOK(k) && r() < 0.4) {
          const way = litCell(k) || r() < 0.5 ? Math.floor(r() * 3) : 3;
          const sa = s0 + 0.35, sb = s1 - 0.35, out = 1.35, yT = 3.3, yB = 2.72, yV = 2.42;
          const [a1x, a1z] = P(sa, 0.06), [b1x, b1z] = P(sb, 0.06), [a2x, a2z] = P(sa, out), [b2x, b2z] = P(sb, out);
          const vt = 1 - way / 4 - 0.01, vm = 1 - way / 4 - 0.17, vb = 1 - (way + 1) / 4 + 0.005, uL = sb - sa;
          const sl = Math.hypot(out, yT - yB);
          const nrm = [nx * (yT - yB) / sl, out / sl, nz * (yT - yB) / sl];
          // Both faces are real geometry, so the material stays single-sided.
          const slope = [[a1x, yT, a1z], [b1x, yT, b1z], [b2x, yB, b2z], [a2x, yB, a2z]], sUV = [[0, vt], [uL, vt], [uL, vm], [0, vm]];
          const front = [[a2x, yB, a2z], [b2x, yB, b2z], [b2x, yV, b2z], [a2x, yV, a2z]], fUV = [[0, vm], [uL, vm], [uL, vb], [0, vb]];
          const flip = (q) => [q[1], q[0], q[3], q[2]];
          awnG.quad(...flip(slope), [-nrm[0], -nrm[1], -nrm[2]], flip(sUV));
          awnG.quad(...slope, nrm, sUV);
          awnG.quad(...front, [nx, 0, nz], fUV);
          awnG.quad(...flip(front), [-nx, 0, -nz], flip(fUV));
        }
      }
      // Pilasters between units.
      for (let i = 0; i <= n; i++) {
        const s = 0.35 + i * w;
        sideBox(trim, side, Math.max(0, s - 0.17), Math.min(L, s + 0.17), 0, 0.14, 0.15, 3.45, 3);
      }
    }

    // Fire escape on one street side of a mid-rise brick or concrete building.
    if (!tower && h >= 14 && h <= 46 && r() < 0.55) {
      const cand = sides.filter((sd) => Math.hypot(sd[2] - sd[0], sd[3] - sd[1]) >= 9);
      if (cand.length) {
        const [ax, az, bx, bz, nx, nz] = cand[Math.floor(r() * cand.length)];
        const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
        const bays = Math.floor(L / 3.5);
        const j = 1 + Math.floor(r() * Math.max(1, bays - 1));
        const s = Math.min(L - 2.5, Math.max(2.5, j * 3.5));
        const ex = ax + tx * s + nx * 0.02, ez = az + tz * s + nz * 0.02, rot = Math.atan2(nx, nz);
        const floors = Math.round(h / 3.5);
        for (let f = 1; f < floors; f++) (f === floors - 1 ? escapeTops : escapes).push({ x: ex, y: 3.5 * f + 0.75, z: ez, rot });
      }
    }
    // Water tower on some older roofs.
    if (!tower && h >= 17 && h <= 50 && x1 - x0 > 10 && z1 - z0 > 10 && r() < 0.3) {
      towers.push({ x: x0 + 3.5 + r() * (x1 - x0 - 7), y: h, z: z0 + 3.5 + r() * (z1 - z0 - 7), rot: r() * 6.3 });
    }
  }

  const shopMat = tod(std({ map: shops.map, emissiveMap: shops.emissive, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.35, metalness: 0.1 }), 'emissiveIntensity', 1.15, 0.5);
  scene.add(fixed(new THREE.Mesh(shopG.build(), shopMat)));
  // Materials are chosen to share shader programs with the rest of the city
  // (textured standard, vertex-coloured instanced), so the first frame compiles
  // only a few new shaders.
  const stoneTex = TX.concrete(41, '#a59c8e');
  scene.add(fixed(new THREE.Mesh(stoneG.build(), std({ map: stoneTex, roughness: 0.92 })), { cast: true }));
  scene.add(fixed(new THREE.Mesh(metalG.build(), std({ map: stoneTex, color: 0x3a3f46, roughness: 0.45, metalness: 0.55 })), { cast: true }));
  if (!awnG.empty) scene.add(fixed(new THREE.Mesh(awnG.build(), std({ map: TX.awnings(), roughness: 0.8 })), { cast: true }));
  const feTex = TX.fireEscape();
  const feMat = std({ map: feTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
  for (const [list, geo] of [[escapes, fireEscapeGeo(true)], [escapeTops, fireEscapeGeo(false)]]) {
    const im = instanced(geo, feMat, list, { cast: shadows });
    if (im) scene.add(im);
  }
  const G = propGeos();
  const vc = std({ vertexColors: true, roughness: 0.6, metalness: 0.15 });
  const towerMesh = instanced(G.tower, vc, towers, { cast: shadows });
  if (towerMesh) scene.add(towerMesh);

  // ---- Kerbside props and street trees
  const hydrants = [], cans = [], news = [], mail = [], benches = [], shelters = [];
  const lampPts = lamps.map(([x, z]) => [x, z]);
  const nearLamp = (x, z, d) => lampPts.some(([lx, lz]) => Math.abs(lx - x) < d && Math.abs(lz - z) < d && Math.hypot(lx - x, lz - z) < d);
  // Keep the kerb clear in front of home and along the school's drop-off lane.
  const nearHome = (x, z) => Math.hypot(x - HOME.x, z - HOME.z) < 14 || (x > 160 && x < 170 && z > DROPOFF.z0 - 8 && z < DROPOFF.z1 + 4);

  for (let bi = 0; bi < CITY.N; bi++)
    for (let bj = 0; bj < CITY.N; bj++) {
      const x0 = cs[bi] + hw, x1 = cs[bi + 1] - hw, z0 = cs[bj] + hw, z1 = cs[bj + 1] - hw;
      const id = bi + ',' + bj;
      const park = PARKS.has(id), home = id === HOME_BLOCK;
      const central = Math.max(0, 1 - Math.hypot((x0 + x1) / 2, (z0 + z1) / 2) / 260);
      // Each side: start point, along-kerb tangent, inward normal.
      const sides = [
        [x0, z0, 1, 0, 0, 1],
        [x1, z1, -1, 0, 0, -1],
        [x0, z1, 0, -1, 1, 0],
        [x1, z0, 0, 1, -1, 0],
      ];
      for (const [sx, sz, tx, tz, ix, iz] of sides) {
        const L = 64;
        const at = (s, d) => [sx + tx * s + ix * d, sz + tz * s + iz * d];
        const used = [];
        const free = (s, gap) => used.every((u) => Math.abs(u - s) > gap);
        const take = (s, d, lampGap, gap) => {
          const [x, z] = at(s, d);
          if (s < 7 || s > L - 7 || !free(s, gap) || nearLamp(x, z, lampGap) || nearHome(x, z)) return null;
          used.push(s);
          return [x, z];
        };
        const face = Math.atan2(ix, iz); // local +z pointing into the block
        if (park) {
          for (const s of [20, 44]) {
            const p = take(s + (r() - 0.5) * 4, 3.3, 2.5, 3);
            if (p) {
              benches.push({ x: p[0], z: p[1], rot: face + Math.PI });
              Q.addBox(p[0] - 1, p[1] - 1, p[0] + 1, p[1] + 1);
            }
          }
          continue;
        }
        if (r() < 0.6) {
          const p = take(r() < 0.5 ? 9 + r() * 3 : L - 9 - r() * 3, 0.6, 2, 2);
          if (p) {
            hydrants.push({ x: p[0], z: p[1], rot: r() * 6.3 });
            Q.addPole(p[0], p[1], 0.22);
          }
        }
        if (!home && r() < (central > 0.3 ? 0.14 : 0.08)) {
          const s = 22 + r() * 20, p = take(s, 0.7, 4.5, 5);
          if (p) {
            shelters.push({ x: p[0], z: p[1], y: 0.15, rot: face });
            const [c0x, c0z] = at(s - 2, 0.7), [c1x, c1z] = at(s + 2, 2.5);
            Q.addBox(Math.min(c0x, c1x), Math.min(c0z, c1z), Math.max(c0x, c1x), Math.max(c0z, c1z));
          }
        }
        if (r() < 0.65) {
          const p = take(14 + r() * 36, 0.8, 1.8, 2);
          if (p) {
            cans.push({ x: p[0], z: p[1], y: 0.15, rot: r() * 6.3, color: [0x1f3a2a, 0x18191b, 0x22314a][Math.floor(r() * 3)] });
            Q.addPole(p[0], p[1], 0.32);
          }
        }
        if (!home && r() < (central > 0.3 ? 0.5 : 0.22)) {
          const s0 = r() < 0.5 ? 12 + r() * 4 : L - 16 - r() * 4, k = 2 + Math.floor(r() * 2);
          if (free(s0, 3) && !nearLamp(...at(s0, 0.8), 2.5)) {
            for (let q = 0; q < k; q++) {
              const [x, z] = at(s0 + q * 0.5, 0.75);
              news.push({ x, z, y: 0.15, rot: face, color: [0xb3261e, 0x1d4e9a, 0xe0b100, 0xdedad0, 0x2c7a3f][Math.floor(r() * 5)] });
            }
            used.push(s0 + k * 0.25);
            const [ax, az] = at(s0 - 0.3, 0.5), [bx, bz] = at(s0 + k * 0.5, 1.0);
            Q.addBox(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
          }
        }
        if (!home && r() < 0.1) {
          const p = take(10 + r() * 44, 0.75, 2, 2);
          if (p) {
            mail.push({ x: p[0], z: p[1], y: 0.15, rot: face });
            Q.addPole(p[0], p[1], 0.32);
          }
        }
        // Street trees on the quieter blocks.
        if (central < 0.5 && r() < 0.55) {
          for (let s = 10 + r() * 3; s < L - 9; s += 8.5 + r() * 2) {
            const p = take(s, 1.1, 4.5, 3);
            if (p) trees.push([p[0], p[1], 0.62 + r() * 0.2, true]);
          }
        }
      }
    }
  for (const h of hydrants) h.y = 0.15;
  const props = vc;
  for (const [geo, list] of [[G.hydrant, hydrants], [G.trash, cans], [G.news, news], [G.mailbox, mail], [G.bench, benches.map((b) => ({ ...b, y: 0.15 }))], [G.shelter, shelters]]) {
    const im = instanced(geo, props, list, { cast: shadows });
    if (im) scene.add(im);
  }
  const glassMesh = instanced(G.glass, std({ color: 0x9fb4c4, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }), shelters);
  if (glassMesh) scene.add(glassMesh);
  const adMesh = instanced(G.ads, new THREE.MeshBasicMaterial({ map: TX.adPanels(), color: new THREE.Color(1.25, 1.25, 1.25) }), shelters);
  if (adMesh) scene.add(adMesh);

  // ---- Road wear: manholes, patches, cracks, oil (one alpha-blended draw)
  const decG = new Geo();
  const decal = (x, z, w, l, ang, cell, y = 0.02) => {
    const c = Math.cos(ang), s = Math.sin(ang), cx = cell % 2, cy = Math.floor(cell / 2);
    const corner = (u, v) => [x + u * c + v * s, y, z - u * s + v * c];
    const u0 = cx / 2 + 0.004, u1 = (cx + 1) / 2 - 0.004, v0 = 1 - (cy + 1) / 2 + 0.004, v1 = 1 - cy / 2 - 0.004;
    decG.quad(corner(-w / 2, l / 2), corner(w / 2, l / 2), corner(w / 2, -l / 2), corner(-w / 2, -l / 2), [0, 1, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  };
  const lanes = [-5.25, -1.75, 1.75, 5.25];
  for (const c of cs)
    for (let j = 0; j < cs.length - 1; j++) {
      const a = cs[j] + hw, b = cs[j + 1] - hw;
      for (const along of [0, 1]) {
        // along 0: road runs in z at x = c; along 1: runs in x at z = c.
        const put = (lat, s, w, l, ang, cell) => (along ? decal(a + s, c + lat, w, l, ang + Math.PI / 2, cell) : decal(c + lat, a + s, w, l, ang, cell));
        const len = b - a;
        if (r() < 0.65) put(lanes[Math.floor(r() * 4)], 6 + r() * (len - 12), 0.95, 0.95, r() * 6.3, 0);
        if (r() < 0.45) put(lanes[Math.floor(r() * 4)] + (r() - 0.5), 6 + r() * (len - 12), 2 + r() * 1.5, 2.5 + r() * 3, (r() - 0.5) * 0.1, 1);
        for (let k = 0; k < 2; k++) if (r() < 0.55) put((r() - 0.5) * 12, 4 + r() * (len - 8), 2.5 + r() * 2, 2.5 + r() * 2, r() * 6.3, 2);
        // Oil where cars wait at the stop lines, and a few drips down the lanes.
        for (const lat of lanes) {
          const stopS = (lat > 0) === (along === 1) ? len - 2.2 : 2.2;
          if (r() < 0.8) put(lat, stopS + (r() - 0.5), 0.9, 1.8 + r(), 0, 3);
          if (r() < 0.35) put(lat, 8 + r() * (len - 16), 0.7, 1.4, 0, 3);
        }
      }
    }
  for (let k = 0; k < 60; k++) decal(PARKING.x0 + 4 + r() * (PARKING.x1 - PARKING.x0 - 8), PARKING.z0 + 4 + r() * (PARKING.z1 - PARKING.z0 - 8), 1 + r(), 1.6 + r(), r() * 0.3, 3);
  const decMat = std({ map: TX.roadDecals(), transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const decMesh = fixed(new THREE.Mesh(decG.build(), decMat));
  decMesh.renderOrder = 1;
  scene.add(decMesh);

  // ---- Wet-road reflections of lamps and neon
  const streaks = [];
  for (const [x, z, dx, dz] of lamps) {
    const px = x + dx * 2.85, pz = z + dz * 2.85;
    streaks.push({ x: px, z: pz, s: [0.8, 7.8, 1], color: new THREE.Color(0.62, 0.41, 0.19) });
  }
  for (const sg of signs) {
    const col = new THREE.Color(signColors(sg.idx)).multiplyScalar(0.32);
    streaks.push({ x: sg.x + sg.nx * 0.5, z: sg.z + sg.nz * 0.5, s: [sg.idx < 0 ? 1.6 : 1.1, sg.y, 1], color: col });
  }
  const st = streakMesh(streaks);
  if (st) scene.add(tod(st, 'visible', true, false)); // dry by morning

  // ---- Cars parked in the speedway lot: built just after the first frame
  // (the lot is off screen until a race ends).
  return { later: () => buildParkedCars(scene, TX.rng(4242), vc) };
}

// Stall rows follow the lot texture: a 27 m tile with rows at [0, 5.5], [10.5, 16.5]
// and [21.5, 27] in z, and a stall every 2.7 m in x.
function buildParkedCars(scene, r, vc) {
  const rows = [];
  for (let zb = 270; zb < PARKING.z1; zb += 27)
    for (const [a, b] of [[0, 5.5], [10.5, 16.5], [21.5, 27]]) if (zb + a >= PARKING.z0 && zb + b <= PARKING.z1) rows.push([zb + a, zb + b]);
  const lampX = [-92, -52, 28, 68];
  const kinds = ['sedan', 'sedan', 'hatch', 'suv', 'suv', 'pickup'];
  const paints = [0xe6e6e3, 0xe6e6e3, 0x121315, 0x121315, 0x9a9da1, 0x5a5d61, 0x1d2b44, 0x6e1414, 0xb3a68b, 0x22352b, 0x2a4a7a];
  const byKind = {};
  const wheels = [], blobs = [];
  for (const [za, zb] of rows) {
    const zc = (za + zb) / 2, depth = zb - za;
    for (let x = PARKING.x0 + 1.35; x < PARKING.x1 - 1; x += 2.7) {
      if (Math.abs(x) < 16) continue;
      if ((Math.abs(zc - 313) < 4 || Math.abs(zc - 337) < 4) && lampX.some((lx) => Math.abs(lx - x) < 2.6)) continue;
      if (r() > (Math.abs(x) < 60 ? 0.55 : 0.2)) continue;
      const kind = kinds[Math.floor(r() * kinds.length)];
      const { spec } = parkedParts(kind);
      if (spec.L > depth + 0.4) continue;
      const rot = r() < 0.75 ? 0 : Math.PI;
      const jx = (r() - 0.5) * 0.25, z = zc + (r() - 0.5) * 0.3;
      (byKind[kind] ||= []).push({ x: x + jx, z, rot: rot + (r() - 0.5) * 0.04, color: paints[Math.floor(r() * paints.length)] });
      const dir = rot ? -1 : 1, tw = spec.W / 2 - 0.035 - 0.11;
      for (const az of [spec.axleF, spec.axleR]) for (const sx of [-1, 1]) wheels.push({ x: x + jx + sx * tw, y: spec.wr, z: z + az * dir, rot: sx < 0 ? Math.PI : 0, s: [0.22, spec.wr, spec.wr] });
      blobs.push({ x: x + jx, y: 0.02, z, s: [spec.W + 0.5, 1, spec.L + 0.6] });
      Q.addBox(x + jx - spec.W / 2, z - spec.L / 2, x + jx + spec.W / 2, z + spec.L / 2);
    }
  }
  // The lot lamps are glow only, so a faint warm fill stands in for their light.
  const paint = tod(std({ vertexColors: true, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.4, emissive: 0x3a2a14, emissiveIntensity: 0.5 }), 'emissiveIntensity', 0.5, 0.05);
  paint.onBeforeCompile = (sh) => {
    // Scale the fill by the paint colour, so dark glass stays dark.
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;');
  };
  for (const [kind, list] of Object.entries(byKind)) {
    const P = parkedParts(kind);
    const sh = instanced(P.shell, paint, list); // contact blobs instead of shadow-map casting
    scene.add(sh);
    scene.add(instanced(P.trim, vc, list.map(({ color, ...rest }) => rest)));
  }
  // Tyre plus a hubcap on the outside face (left-side wheels are turned round).
  const rim = new THREE.CircleGeometry(0.64, 14);
  rim.rotateY(Math.PI / 2);
  const wheelGeo = merge([part(new THREE.CylinderGeometry(1, 1, 1, 14), 0x121212, { rz: Math.PI / 2 }), part(rim, 0x7d8185, { x: 0.505 }), part(new THREE.CircleGeometry(0.2, 10).rotateY(Math.PI / 2), 0x2a2c2e, { x: 0.51 })]);
  const wm = instanced(wheelGeo, vc, wheels);
  if (wm) scene.add(wm);
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  blobGeo.rotateX(-Math.PI / 2);
  const bm = instanced(blobGeo, new THREE.MeshBasicMaterial({ map: TX.softShadow(), transparent: true, depthWrite: false, opacity: 0.8 }), blobs);
  if (bm) {
    bm.renderOrder = 1;
    scene.add(bm);
  }
}
