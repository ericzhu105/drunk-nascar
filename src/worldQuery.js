// Physics-side view of the world: what surface is under a point, and what a
// circle at a point is touching. Meshes live in world.js; this file has no three.js.
import { CITY, OVAL, ACCESS, PARKING, PARKS } from './config.js';
import * as T from './track.js';

// Hitting a tree does this share of the damage of hitting a wall at the same speed,
// and it takes a much faster hit to wreck the car outright.
export const TREE_HIT = 0.35;

export const SURF = { GRASS: 0, ROAD: 1, SIDEWALK: 2, TRACK: 3, APRON: 4, INFIELD: 5, LOT: 6 };

const CELL = 24;
const grid = new Map();
let stamp = 0;

const key = (i, j) => (i + 2000) * 5000 + (j + 2000);

function insert(obj, minX, minZ, maxX, maxZ) {
  for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++)
    for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
      const k = key(i, j);
      let a = grid.get(k);
      if (!a) grid.set(k, (a = []));
      a.push(obj);
    }
}

export function addBox(minX, minZ, maxX, maxZ) {
  insert({ t: 0, minX, minZ, maxX, maxZ, st: 0 }, minX, minZ, maxX, maxZ);
}
// k scales the damage a hit does: trees give a little (TREE_HIT), everything else is 1.
export function addPole(x, z, r, k = 1) {
  insert({ t: 1, x, z, r, k, st: 0 }, x - r, z - r, x + r, z + r);
}

const roadC = (v) => Math.max(-CITY.edge, Math.min(CITY.edge, Math.round(v / CITY.pitch) * CITY.pitch));
// Things the chase camera must not pass into: buildings (boxes with a height) and
// tree crowns (balls). Kept apart from the physics colliders, which are flat and
// include low things like benches and parked cars that the camera can rise over.
const camGrid = new Map();
export function addCamBox(minX, minZ, maxX, maxZ, h) {
  const o = { t: 0, minX, minZ, maxX, maxZ, h };
  for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++)
    for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
      const k = key(i, j);
      let a = camGrid.get(k);
      if (!a) camGrid.set(k, (a = []));
      a.push(o);
    }
}
export function addCamBall(x, y, z, r) {
  const o = { t: 1, x, y, z, r };
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const k = key(i, j);
      let a = camGrid.get(k);
      if (!a) camGrid.set(k, (a = []));
      a.push(o);
    }
}
function camHit(x, y, z, m) {
  const a = camGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!a) return false;
  for (const o of a) {
    if (o.t === 0) {
      if (x > o.minX - m && x < o.maxX + m && z > o.minZ - m && z < o.maxZ + m && y < o.h + m) return true;
    } else if ((x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 < (o.r + m) ** 2) return true;
  }
  return false;
}
// How far (0..1) along a -> b the camera can go before it would be inside something.
export function camReach(ax, ay, az, bx, by, bz, margin = 0.45) {
  const L = Math.hypot(bx - ax, by - ay, bz - az);
  const n = Math.max(2, Math.ceil(L / 0.3));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (camHit(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, margin)) return (i - 1) / n;
  }
  return 1;
}

export const onRoad = (v) => Math.abs(v - roadC(v)) <= CITY.road / 2;
export function blockIndex(x, z) {
  return [Math.floor((x + CITY.edge) / CITY.pitch), Math.floor((z + CITY.edge) / CITY.pitch)];
}
export function isPark(x, z) {
  const [i, j] = blockIndex(x, z);
  return PARKS.has(i + ',' + j);
}

const _ps = {}, _ph = {}, _pc = {};
function hAt(x, z) {
  T.project(x, z, _ph);
  return T.heightLocal(_ph.px, _ph.d);
}

export function surfaceAt(x, z, out) {
  out.h = 0; out.nx = 0; out.ny = 1; out.nz = 0; out.grip = 1; out.roll = 1; out.type = SURF.GRASS;
  const { R, W } = OVAL;
  const pr = T.project(x, z, _ps);
  if (pr.d <= R + W + 0.6) {
    if (pr.d >= R - W) {
      out.type = SURF.TRACK;
      out.h = T.heightLocal(pr.px, pr.d);
      const e = 0.6;
      const gx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e);
      const gz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
      const n = Math.hypot(gx, 1, gz);
      out.nx = -gx / n; out.ny = 1 / n; out.nz = -gz / n;
    } else if (pr.d >= R - W - OVAL.apron) {
      out.type = SURF.APRON; out.grip = 0.95;
    } else {
      out.type = SURF.INFIELD; out.grip = 0.5; out.roll = 4;
    }
    return out;
  }
  if (Math.abs(x) <= ACCESS.halfWidth && z > CITY.half - 1 && z < ACCESS.z1 + 3) {
    out.type = SURF.ROAD;
    return out;
  }
  if (x >= PARKING.x0 && x <= PARKING.x1 && z >= PARKING.z0 && z <= PARKING.z1) {
    out.type = SURF.LOT;
    return out;
  }
  if (Math.abs(x) <= CITY.half && Math.abs(z) <= CITY.half) {
    if (onRoad(x) || onRoad(z)) {
      out.type = SURF.ROAD;
      return out;
    }
    out.h = 0.15;
    if (isPark(x, z)) { out.type = SURF.GRASS; out.grip = 0.55; out.roll = 3; }
    else { out.type = SURF.SIDEWALK; out.grip = 0.85; out.roll = 1.3; }
    return out;
  }
  out.grip = 0.6;
  out.roll = 3;
  return out;
}

// Deepest contact between a circle and the static world. Writes normal (pointing
// out of the obstacle) and depth into `out`; returns true on contact.
export function collideCircle(x, z, r, out) {
  let best = 0, bnx = 0, bnz = 0, bk = 1;
  stamp++;
  const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
  const j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const a = grid.get(key(i, j));
      if (!a) continue;
      for (const o of a) {
        if (o.st === stamp) continue;
        o.st = stamp;
        if (o.t === 0) {
          const qx = Math.max(o.minX, Math.min(o.maxX, x));
          const qz = Math.max(o.minZ, Math.min(o.maxZ, z));
          const dx = x - qx, dz = z - qz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          let nx, nz, depth;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            nx = dx / d; nz = dz / d; depth = r - d;
          } else {
            const l = x - o.minX, rr = o.maxX - x, t = z - o.minZ, b = o.maxZ - z;
            const m = Math.min(l, rr, t, b);
            if (m === l) { nx = -1; nz = 0; } else if (m === rr) { nx = 1; nz = 0; } else if (m === t) { nx = 0; nz = -1; } else { nx = 0; nz = 1; }
            depth = m + r;
          }
          if (depth > best) { best = depth; bnx = nx; bnz = nz; bk = 1; }
        } else {
          const dx = x - o.x, dz = z - o.z;
          const d = Math.hypot(dx, dz);
          const depth = r + o.r - d;
          if (depth > 0 && depth > best && d > 1e-6) { best = depth; bnx = dx / d; bnz = dz / d; bk = o.k; }
        }
      }
    }

  // Speedway: outer wall (open on the backstretch) and the grandstands behind it.
  const { R, W, L } = OVAL;
  const pr = T.project(x, z, _pc);
  const dWall = R + W;
  const bk0 = best;
  if (pr.d < dWall + OVAL.standsGap + OVAL.standsDepth + r + 1) {
    const inGap = pr.pz < 0 && Math.abs(pr.px) < OVAL.gapHalf;
    if (!inGap) {
      const half = 0.35;
      const g = pr.d - dWall;
      if (Math.abs(g) < r + half) {
        const depth = r + half - Math.abs(g);
        if (depth > best) { best = depth; const sg = g < 0 ? -1 : 1; bnx = pr.nx * sg; bnz = pr.nz * sg; }
      }
    }
    const s0 = dWall + OVAL.standsGap, s1 = s0 + OVAL.standsDepth;
    const backside = pr.pz < 0 && Math.abs(pr.px) <= L;
    if (!backside && pr.d + r > s0 && pr.d - r < s1) {
      const dIn = pr.d + r - s0, dOut = s1 - (pr.d - r);
      if (dIn < dOut) { if (dIn > best) { best = dIn; bnx = -pr.nx; bnz = -pr.nz; } }
      else if (dOut > best) { best = dOut; bnx = pr.nx; bnz = pr.nz; }
    }
  }

  // Edge of the map.
  const B = 900;
  if (x < -B + r) { const d = -B + r - x; if (d > best) { best = d; bnx = 1; bnz = 0; } }
  if (x > B - r) { const d = x - (B - r); if (d > best) { best = d; bnx = -1; bnz = 0; } }
  if (z < -B + r) { const d = -B + r - z; if (d > best) { best = d; bnx = 0; bnz = 1; } }
  if (z > B + 300 - r) { const d = z - (B + 300 - r); if (d > best) { best = d; bnx = 0; bnz = -1; } }

  out.depth = best; out.nx = bnx; out.nz = bnz;
  out.k = best > bk0 ? 1 : bk; // something past the grid (walls, map edge) won the contact
  return best > 0;
}

// Static pieces of the speedway that are easier as boxes/poles.
export function addSpeedwayColliders() {
  const { cx, cz, R, W, L, gapHalf, standsGap, standsDepth } = OVAL;
  const zw = cz - (R + W);
  addPole(cx - gapHalf, zw, 0.45);
  addPole(cx + gapHalf, zw, 0.45);
  const s0 = R + W + standsGap, s1 = s0 + standsDepth;
  addBox(cx + L - 0.5, cz - s1, cx + L + 0.5, cz - s0);
  addBox(cx - L - 0.5, cz - s1, cx - L + 0.5, cz - s0);
}
