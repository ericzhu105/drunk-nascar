// Car bodies built from cross-sections. Each body type is one smooth shell lofted
// along the car: lower body with wheel arches, a greenhouse (windows and roof), a
// pickup bed where there is one, and rounded, closed ends. Glass, trim, door gaps and
// two-tone paint are vertex colours on that one shared geometry, so a car's body is a
// single draw call and recolouring a car only changes its material colour.
// Pure geometry (no DOM), so the headless sims can import it.
// Local frame: +z forward, +x the car's left, +y up; wheels rest on y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// Body types. z runs rear (-L/2) to front (+L/2). `top` is the height of the lower
// body (bumper, hood, beltline, trunk) along z; `gh` is the greenhouse: where the
// windshield starts (front) and meets the roof (frontTop), where the roof ends
// (rearTop) and the rear glass meets the body (rear).
export const BODIES = {
  sedan: {
    L: 4.82, W: 1.84, axleF: 1.48, axleR: -1.32, wr: 0.33, tyreW: 0.24, rocker: 0.3,
    top: [[-2.41, 0.84], [-2.33, 0.95], [-2.15, 1.0], [-1.75, 1.01], [0.92, 1.0], [1.6, 0.93], [2.12, 0.86], [2.33, 0.8], [2.41, 0.68]],
    gh: { front: 0.92, frontTop: 0.08, rearTop: -1.05, rear: -1.78, roof: 1.45, tumble: 0.17, sideRear: -1.12 },
    trunkLine: -1.84,
    lights: { head: [0.44, 0.12], tail: [0.46, 0.13], tailBar: true, grille: [0.62, 0.15] },
  },
  hatch: {
    L: 4.2, W: 1.78, axleF: 1.28, axleR: -1.3, wr: 0.31, tyreW: 0.22, rocker: 0.29,
    top: [[-2.1, 0.9], [-2.02, 0.98], [-1.85, 1.0], [0.98, 0.98], [1.6, 0.9], [1.95, 0.83], [2.1, 0.68]],
    gh: { front: 0.98, frontTop: 0.18, rearTop: -1.72, rear: -2.04, roof: 1.49, tumble: 0.15, sideRear: -1.6 },
    lights: { head: [0.4, 0.12], tail: [0.24, 0.22], grille: [0.5, 0.12] },
  },
  suv: {
    L: 4.74, W: 1.92, axleF: 1.42, axleR: -1.4, wr: 0.37, tyreW: 0.26, rocker: 0.44, cladding: true,
    top: [[-2.37, 1.0], [-2.3, 1.12], [-2.1, 1.16], [1.02, 1.15], [1.7, 1.1], [2.2, 1.04], [2.37, 0.9]],
    gh: { front: 1.02, frontTop: 0.28, rearTop: -1.98, rear: -2.28, roof: 1.8, tumble: 0.14, sideRear: -2.12 },
    lights: { head: [0.46, 0.14], tail: [0.24, 0.3], grille: [0.78, 0.26] },
  },
  pickup: {
    L: 5.3, W: 1.95, axleF: 1.67, axleR: -1.68, wr: 0.38, tyreW: 0.27, rocker: 0.46, cladding: true,
    top: [[-2.65, 1.12], [-2.6, 1.2], [-0.6, 1.22], [1.2, 1.2], [1.9, 1.15], [2.45, 1.08], [2.65, 0.94]],
    gh: { front: 1.2, frontTop: 0.55, rearTop: -0.5, rear: -0.56, roof: 1.9, tumble: 0.12, sideRear: -0.48 },
    bed: { from: -2.6, to: -0.62, depth: 0.46 },
    lights: { head: [0.42, 0.16], tail: [0.16, 0.34], grille: [0.9, 0.34] },
  },
  stock: {
    L: 4.9, W: 1.92, axleF: 1.45, axleR: -1.39, wr: 0.34, tyreW: 0.28, rocker: 0.24, twoDoor: true,
    top: [[-2.45, 0.86], [-2.38, 0.98], [-2.2, 1.0], [-1.7, 1.0], [0.98, 0.97], [1.7, 0.88], [2.2, 0.8], [2.38, 0.7], [2.45, 0.56]],
    gh: { front: 0.98, frontTop: 0.02, rearTop: -0.95, rear: -1.78, roof: 1.36, tumble: 0.2, sideRear: -1.02 },
    lights: { head: [0.4, 0.1], tail: [0.5, 0.1], tailBar: true, grille: [0.7, 0.12] },
  },
};
BODIES.police = { ...BODIES.sedan, twoTone: true };
BODIES.taxi = BODIES.sedan;

export const bodySpec = (kind) => BODIES[kind] || BODIES.sedan;

// Vertex colours (linear; multiplied by the car's paint colour).
const PAINT = 1, GLASS = 0.012, TRIM = 0.022, GAP = 0.03, LINER = 0.045, CLAD = 0.05;
const BW_BLACK = 0.018, BW_WHITE = 0.85;

function profile(S) {
  const half = S.L / 2, g = S.gh;
  const lin = (pts, z) => {
    if (z <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++)
      if (z <= pts[i][0]) {
        const [z0, v0] = pts[i - 1], [z1, v1] = pts[i];
        return lerp(v0, v1, (z - z0) / (z1 - z0));
      }
    return pts[pts.length - 1][1];
  };
  // A light 5-tap smoothing over the piecewise-linear profile.
  const smooth = (pts, z, w) => {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += lin(pts, clamp(z + k * w, -half, half));
    return s / 5;
  };
  const yT = (z) => smooth(S.top, z, 0.05);
  const hw = (z) => {
    const Rz = 0.45, Rx = 0.15;
    const t = clamp((Math.abs(z) - (half - Rz)) / Rz, 0, 1);
    return S.W / 2 - Rx * (1 - Math.sqrt(1 - t * t)) - (t > 0.999 ? 0.01 : 0);
  };
  const yb = (z) => {
    const end = clamp((Math.abs(z) - (half - 0.6)) / 0.6, 0, 1);
    let y = S.rocker - 0.05 * end;
    const R = S.wr + 0.1;
    for (const za of [S.axleF, S.axleR]) {
      const dz = z - za;
      if (Math.abs(dz) < R) y = Math.max(y, S.wr + 0.03 + Math.sqrt(R * R - dz * dz));
    }
    return y;
  };
  // Greenhouse height above the lower body (negative inside a pickup bed).
  const gH = (z) => {
    if (S.bed && z > S.bed.from - 0.02 && z < S.bed.to + 0.02) {
      const r = clamp((z - S.bed.from) / 0.05, 0, 1) * clamp((S.bed.to - z) / 0.04, 0, 1);
      return -S.bed.depth * r;
    }
    if (z <= g.rear || z >= g.front) return 0;
    let f = 1;
    if (z < g.rearTop) f = Math.pow((z - g.rear) / (g.rearTop - g.rear), 0.75);
    else if (z > g.frontTop) f = Math.pow((g.front - z) / (g.front - g.frontTop), 0.8);
    const mid = (g.frontTop + g.rearTop) / 2, span = (g.frontTop - g.rearTop) / 2 + 0.3;
    const roof = g.roof - 0.025 * ((z - mid) / span) ** 2;
    return Math.max(0, (roof - yT(z)) * f);
  };
  return { yT, hw, yb, gH };
}

// The left half of a cross-section: 9 points from the bottom edge to the roof centre.
function section(S, w, yb, yT, h) {
  const yS = yT - 0.07, d = yS - yb;
  const P = [
    [w - 0.06, yb],
    [w - 0.005, yb + d * 0.3],
    [w, yb + d * 0.72],
    [w - 0.02, yS],
    [w - 0.08, yT],
  ];
  if (h >= 0) {
    const k = clamp(h / 0.12, 0, 1), kk = k * k * (3 - 2 * k);
    const gw = w - 0.16, tw = gw - S.gh.tumble;
    const hood = [[w - 0.2, yT + 0.012], [w * 0.6, yT + 0.03], [w * 0.3, yT + 0.04], [0, yT + 0.045]];
    const gh = [[gw, yT + 0.01], [tw, yT + Math.max(0.02, h - 0.075)], [tw - 0.09, yT + h], [0, yT + h + 0.03]];
    for (let i = 0; i < 4; i++) P.push([lerp(hood[i][0], gh[i][0], kk), lerp(hood[i][1], gh[i][1], kk)]);
  } else {
    P.push([w - 0.12, yT], [w - 0.14, yT + h], [w - 0.3, yT + h], [0, yT + h]);
  }
  return P;
}

const RING = 17; // 9 left points, mirrored (the centre is shared)

function buildShell(kind, lod = false) {
  const S = bodySpec(kind), half = S.L / 2, g = S.gh;
  const F = profile(S);
  const zB = S.twoDoor ? g.rearTop - 0.1 : lerp(g.frontTop, g.rearTop, 0.45);
  const doors = S.twoDoor ? [g.front - 0.02, zB] : [g.front - 0.02, zB, S.bed ? g.rear + 0.04 : Math.max(g.sideRear - 0.06, S.axleR + 0.5)];
  const gaps = [...doors, g.front + 0.07];
  if (S.trunkLine) gaps.push(S.trunkLine);

  // Stations along the car: an even spread, denser through the arches, and pairs at
  // every edge that needs to be crisp (glass, pillars, door gaps, the bed walls).
  const zs = [];
  // lod: a coarse body for parked cars (about a third of the triangles).
  for (let z = -half; z <= half + 1e-6; z += lod ? 0.26 : 0.09) zs.push(z);
  for (const za of [S.axleF, S.axleR]) {
    const R = S.wr + 0.1;
    for (let dz = -R; dz <= R + 1e-6; dz += lod ? 0.085 : 0.03) zs.push(za + dz);
    zs.push(za - R - 0.004, za + R + 0.004);
  }
  for (const z of [g.front, g.frontTop, g.rearTop, g.rear, g.sideRear, g.front - 0.06, zB - 0.035, zB + 0.035]) zs.push(z);
  if (!lod) for (const z of gaps) zs.push(z - 0.007, z + 0.007);
  if (S.bed) for (const z of [S.bed.from - 0.02, S.bed.from + 0.05, S.bed.to - 0.04, S.bed.to + 0.02, S.bed.to + 0.03]) zs.push(z);
  for (const d of lod ? [0.04, 0.16] : [0.015, 0.05, 0.11, 0.2, 0.3]) zs.push(half - d, -half + d);
  const st = [...new Set(zs.map((z) => Math.round(clamp(z, -half, half) * 1000) / 1000))].sort((a, b) => a - b);

  // Rings: body stations, plus each end closed by shrinking its last ring to a point.
  const rings = []; // { pts: [[x,y]] x RING, z, face: 0 | 1 (front) | -1 (rear), h }
  const fullRing = (L) => {
    const out = L.slice();
    for (let i = 7; i >= 0; i--) out.push([-L[i][0], L[i][1]]);
    return out;
  };
  const endRing = (z) => fullRing(section(S, F.hw(z), F.yb(z), F.yT(z), F.gH(z)));
  const collapse = (z, face, scales) => {
    const base = endRing(z);
    let cy = 0;
    for (const p of base) cy += p[1];
    cy /= base.length;
    for (const s of scales) rings.push({ pts: base.map(([x, y]) => [x * s, cy + (y - cy) * s]), z, face, h: 0 });
  };
  collapse(-half, -1, [0, 0.14, 0.38, 0.64, 0.86]);
  for (const z of st) rings.push({ pts: endRing(z), z, face: 0, h: F.gH(z) });
  collapse(half, 1, [0.86, 0.64, 0.38, 0.14, 0]);

  // Indexed grid -> smooth normals.
  const nS = rings.length;
  const pos = new Float32Array(nS * RING * 3);
  rings.forEach((r, i) => r.pts.forEach(([x, y], j) => pos.set([x, y, r.z], (i * RING + j) * 3)));
  const idx = [];
  for (let i = 0; i < nS - 1; i++)
    for (let j = 0; j < RING - 1; j++) {
      const a = i * RING + j, b = a + 1, c = a + RING, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  grid.setIndex(idx);
  grid.computeVertexNormals();

  // Per-quad colour.
  const nearGap = (z) => gaps.some((q) => Math.abs(z - q) < 0.0075);
  const inDoors = (z) => z < doors[0] && z > doors[doors.length - 1] - 0.02;
  const quadColor = (r0, r1, seg) => {
    const zm = (r0.z + r1.z) / 2, hm = (r0.h + r1.h) / 2;
    if (r0.face || r1.face) return S.twoTone ? BW_BLACK : PAINT;
    const body = S.twoTone ? (inDoors(zm) ? BW_WHITE : BW_BLACK) : PAINT;
    if (hm < -0.02 && seg >= 4) return seg === 4 ? body : LINER; // pickup bed
    if (seg <= 3) {
      if (seg <= 2 && nearGap(zm) && zm < g.front + 0.02) return GAP;
      if (S.cladding && seg === 0) return CLAD;
      return body;
    }
    const cabin = hm > 0.1;
    const top = S.twoTone ? (cabin ? BW_WHITE : BW_BLACK) : PAINT;
    if (!cabin && nearGap(zm)) return GAP; // hood and trunk shut lines
    if (seg === 4) return S.twoTone ? (cabin && inDoors(zm) ? BW_WHITE : BW_BLACK) : PAINT;
    if (seg === 5) {
      if (cabin && zm < g.front - 0.06 && zm > g.sideRear) return Math.abs(zm - zB) < 0.035 ? TRIM : GLASS;
      return cabin && S.twoTone ? BW_BLACK : top;
    }
    if (seg === 6) return top;
    if (hm > 0.05 && (zm > g.frontTop + 0.01 || zm < g.rearTop - 0.01)) return GLASS;
    return top;
  };

  const out = [], nrm = [], col = [];
  const P = grid.attributes.position.array, N = grid.attributes.normal.array;
  const put = (v, c) => {
    out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    nrm.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    col.push(c, c, c);
  };
  for (let i = 0; i < nS - 1; i++)
    for (let j = 0; j < RING - 1; j++) {
      const seg = j < 8 ? j : 15 - j;
      const c = quadColor(rings[i], rings[i + 1], seg);
      const a = i * RING + j, b = a + 1, cc = a + RING, d = cc + 1;
      put(a, c); put(b, c); put(cc, c);
      put(b, c); put(d, c); put(cc, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));

  // Painted add-ons merged into the shell: door mirrors.
  const parts = [geo];
  for (const sx of [-1, 1]) {
    const m = new THREE.BoxGeometry(0.1, 0.11, 0.2, 1, 1, 1).toNonIndexed();
    m.deleteAttribute('uv');
    m.translate(sx * (F.hw(g.front) - 0.02 + 0.07), F.yT(g.front - 0.1) + 0.1, g.front - 0.14);
    paintAll(m, S.twoTone ? BW_BLACK : PAINT);
    parts.push(m);
  }
  const shell = mergeGeometries(parts);
  shell.computeBoundingSphere();
  return { geo: shell, F, zB, doors };
}

function paintAll(g, c) {
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(c), 3));
  return g;
}

function plain(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
  return ng;
}

function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 4);
}

// Everything that isn't the painted shell, as shared geometries per body type.
// Parked-car body: coarse shell plus every unlit detail in one vertex-coloured mesh.
const lodCache = {};
export function parkedParts(kind) {
  if (lodCache[kind]) return lodCache[kind];
  const full = bodyParts(kind);
  const { geo } = buildShell(kind, true);
  const tint = (g, c) => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0).map((_, i) => c[i % 3]), 3)); return g; };
  const strip = (g) => { g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
  const trim = mergeGeometries([
    tint(strip(full.dark), [0.03, 0.03, 0.035]),
    tint(strip(full.heads), [0.55, 0.57, 0.6]),
    tint(strip(full.tails), [0.32, 0.02, 0.02]),
    tint(strip(full.grille), [0.04, 0.04, 0.045]),
    tint(strip(full.plates), [0.8, 0.8, 0.75]),
  ]);
  return (lodCache[kind] = { spec: full.spec, shell: geo, trim });
}

const cache = {};
export function bodyParts(kind) {
  if (cache[kind]) return cache[kind];
  const S = bodySpec(kind), half = S.L / 2, g = S.gh;
  const { geo, F, zB, doors } = buildShell(kind);
  const yF = F.yT(half), yR = F.yT(-half), wF = F.hw(half), wR = F.hw(-half);
  const ybF = F.yb(half), ybR = F.yb(-half);
  const front = (geo2, x, y, dz = 0.008) => geo2.translate(x, y, half + dz);
  const back = (geo2, x, y, dz = 0.008) => geo2.rotateY(Math.PI).translate(x, y, -half - dz);
  const L = S.lights;

  // Dark parts: underbody, wheel-well liners, grille surround, lower intake, door
  // handles, mirror arms, wipers. One mesh.
  const dark = [];
  const under = new THREE.BoxGeometry(S.W - 0.24, 0.04, S.L - 0.5);
  under.translate(0, S.rocker + 0.03, 0);
  dark.push(plain(under));
  for (const za of [S.axleF, S.axleR]) {
    const liner = new THREE.CylinderGeometry(S.wr + 0.09, S.wr + 0.09, S.W - 0.12, 14, 1, true, 0, Math.PI);
    liner.rotateZ(Math.PI / 2);
    liner.translate(0, S.wr + 0.03, za);
    dark.push(plain(liner));
  }
  const intake = roundRect(wF * 2 - 0.62, 0.1, 0.04);
  dark.push(plain(front(intake, 0, ybF + 0.12)));
  const rearBumper = roundRect(wR * 2 - 0.3, 0.08, 0.03);
  dark.push(plain(back(rearBumper, 0, ybR + 0.08)));
  for (const sx of [-1, 1])
    for (const z of doors.slice(0, -1)) {
      const hnd = new THREE.BoxGeometry(0.03, 0.035, 0.16);
      hnd.translate(sx * (F.hw(z - 0.3) + 0.005), F.yT(z - 0.3) - 0.17, z - 0.3);
      dark.push(plain(hnd));
    }
  for (const sx of [-1, 1]) {
    const arm = new THREE.BoxGeometry(0.12, 0.04, 0.06);
    arm.translate(sx * (F.hw(g.front) - 0.12), F.yT(g.front - 0.1) + 0.07, g.front - 0.12);
    dark.push(plain(arm));
    const wiper = new THREE.BoxGeometry(0.55, 0.015, 0.025);
    wiper.rotateY(sx * 0.2);
    wiper.translate(sx * 0.32, F.yT(g.front) + 0.03, g.front - 0.05);
    dark.push(plain(wiper));
  }
  if (S.bed) {
    // Cab back window and a tailgate handle.
    const tg = new THREE.BoxGeometry(0.3, 0.05, 0.02);
    tg.translate(0, yR - 0.12, -half - 0.01);
    dark.push(plain(tg));
  }

  // Lights.
  const heads = [], tails = [];
  for (const sx of [-1, 1]) {
    const h = roundRect(L.head[0], L.head[1], 0.04);
    heads.push(plain(front(h, sx * (wF - 0.08 - L.head[0] / 2), yF - 0.06 - L.head[1] / 2)));
    const t = roundRect(L.tail[0], L.tail[1], 0.03);
    tails.push(plain(back(t, sx * (wR - 0.06 - L.tail[0] / 2), yR - 0.05 - L.tail[1] / 2)));
    // Wrap the lamps a little round the corners.
    const hs = new THREE.PlaneGeometry(0.16, L.head[1] * 0.8);
    hs.rotateY(sx * Math.PI / 2);
    hs.translate(sx * (F.hw(half - 0.12) + 0.004), yF - 0.06 - L.head[1] / 2, half - 0.12);
    heads.push(plain(hs));
    const ts = new THREE.PlaneGeometry(0.14, L.tail[1] * 0.8);
    ts.rotateY(sx * Math.PI / 2);
    ts.translate(sx * (F.hw(-half + 0.11) + 0.004), yR - 0.05 - L.tail[1] / 2, -half + 0.11);
    tails.push(plain(ts));
  }
  if (L.tailBar) {
    const bar = roundRect(wR * 2 - 2 * (0.06 + L.tail[0]) + 0.02, 0.03, 0.01);
    tails.push(plain(back(bar, 0, yR - 0.05 - L.tail[1] / 2)));
  }

  const grille = front(roundRect(L.grille[0], L.grille[1], 0.04), 0, yF - 0.07 - L.grille[1] / 2, 0.012);
  const plateF = front(new THREE.PlaneGeometry(0.34, 0.16), 0, ybF + 0.25, 0.014);
  const plateR = back(new THREE.PlaneGeometry(0.34, 0.16), 0, Math.max(ybR + 0.22, yR - 0.33), 0.014);
  const plates = mergeGeometries([plateF, plateR]);

  cache[kind] = {
    spec: S,
    shell: geo,
    dark: mergeGeometries(dark),
    heads: mergeGeometries(heads),
    tails: mergeGeometries(tails),
    grille,
    plates,
    roofY: g.roof + 0.03,
    deckY: F.yT(-half + 0.3),
    noseY: yF,
    beltY: F.yT(0),
    sideX: F.hw(0),
    zB,
  };
  return cache[kind];
}
