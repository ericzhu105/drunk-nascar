// The city's road grid as data: intersections (nodes), headings, lane positions
// and signal timing. Shared by traffic, police and the signal meshes. No three.js.
import { CITY, roadCenters } from './config.js';

export const CS = roadCenters(); // road centrelines, west->east and north->south
export const NN = CS.length; // 7 x 7 intersections
export const HW = CITY.road / 2; // 7: half road width, also half an intersection box
export const LANE = [1.75, 5.25]; // inner and kerb lane, measured right of the centreline
export const STOP = HW + 1.5; // stop line, measured back from the intersection centre
export const EXIT = 12; // where a path through an intersection rejoins its lane

// Headings: 0 = +x, 1 = +z, 2 = -x, 3 = -z. A right turn is h + 1.
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const turnRight = (h) => (h + 1) & 3;
export const turnLeft = (h) => (h + 3) & 3;
export const ACTIONS = { S: (h) => h, R: turnRight, L: turnLeft };

export const valid = (i, j) => i >= 0 && j >= 0 && i < NN && j < NN;
export const nodeIndex = (x) => Math.max(0, Math.min(NN - 1, Math.round((x - CS[0]) / CITY.pitch)));

// A point on a lane: from the centre of node (i, j), `along` metres in heading h and
// `off` metres to the right of the road's centreline.
export function lanePoint(i, j, h, along, off, out = {}) {
  const [fx, fz] = DIRS[h];
  out.x = CS[i] + fx * along - fz * off;
  out.z = CS[j] + fz * along + fx * off;
  return out;
}

// Heading closest to a yaw (forward = (sin yaw, cos yaw)).
export function headingOf(yaw) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  if (Math.abs(fx) > Math.abs(fz)) return fx > 0 ? 0 : 2;
  return fz > 0 ? 1 : 3;
}

// Can traffic arriving at node (i, j) in heading h leave by `act`?
export function canTake(i, j, h, act) {
  const h2 = ACTIONS[act](h);
  return valid(i + DIRS[h2][0], j + DIRS[h2][1]);
}

// Where is (x, z) on the grid? Returns the node behind the point on its road, the
// heading closest to `yaw`, and the distance along the road from that node.
export function locate(x, z, yaw, out = {}) {
  const lim = CS[NN - 1] + HW;
  if (Math.abs(x) > lim || Math.abs(z) > lim) return null;
  const i = nodeIndex(x), j = nodeIndex(z);
  const dxr = Math.abs(x - CS[i]), dzr = Math.abs(z - CS[j]);
  const inBox = dxr <= HW && dzr <= HW;
  let h;
  if (inBox) h = headingOf(yaw);
  else if (dzr <= HW) h = Math.sin(yaw) >= 0 ? 0 : 2; // on an east-west road
  else if (dxr <= HW) h = Math.cos(yaw) >= 0 ? 1 : 3; // on a north-south road
  else return null; // inside a block
  const [fx, fz] = DIRS[h];
  const gx = (x - CS[0]) / CITY.pitch, gz = (z - CS[0]) / CITY.pitch;
  const cl = (v) => Math.max(0, Math.min(NN - 1, v));
  const bi = fx > 0 ? cl(Math.floor(gx)) : fx < 0 ? cl(Math.ceil(gx)) : i;
  const bj = fz > 0 ? cl(Math.floor(gz)) : fz < 0 ? cl(Math.ceil(gz)) : j;
  out.i = bi; out.j = bj; out.h = h; out.inBox = inBox;
  out.along = (x - CS[bi]) * fx + (z - CS[bj]) * fz;
  out.off = -(x - CS[bi]) * fz + (z - CS[bj]) * fx; // metres right of the centreline
  out.ahead = valid(bi + fx, bj + fz);
  return out;
}

// Signals: each intersection alternates east-west and north-south green, with
// yellow and a short all-red, offset per intersection so the city isn't in sync.
// 27 s round: 10 s green, 3 s yellow, then 14 s red (0.5 s of it red both ways). Was
// 34 s with 18 s red, which left a third of the traffic standing at lights.
export const CYCLE = 27;
const OFF = [];
for (let k = 0; k < NN * NN; k++) OFF.push(((k * 7919) % 97) / 97 * CYCLE);
export const GREEN = 0, YELLOW = 1, RED = 2;
export function signal(i, j, h, t) {
  const ph = (((t + OFF[i * NN + j]) % CYCLE) + CYCLE) % CYCLE;
  const p = (h & 1) === 0 ? ph : (ph + CYCLE / 2) % CYCLE;
  return p < 10 ? GREEN : p < 13 ? YELLOW : RED;
}

// Approaches that have a signal: the road behind exists (plus the stadium access road).
export function hasApproach(i, j, h) {
  const [fx, fz] = DIRS[h];
  return valid(i - fx, j - fz) || (h === 3 && i === (NN - 1) / 2 && j === NN - 1);
}
