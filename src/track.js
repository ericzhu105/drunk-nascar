// Geometry of the speedway: a "stadium" oval (two straights joined by two
// semicircles), raced counter-clockwise seen from above (left turns only).
// s = distance along the centreline from the start/finish line,
// d = distance from the nearest point of the inner axis (R at the centreline).
import { OVAL } from './config.js';

const { L, R, W, cx, cz } = OVAL;
const PI = Math.PI;

export const BANK = (OVAL.bankDeg * PI) / 180;
export const LAP = 4 * L + 2 * PI * R;
export const S_TURN1 = L;
export const S_BACK = L + PI * R;
export const S_TURN3 = 3 * L + PI * R;
export const S_FRONT2 = 3 * L + 2 * PI * R;
export const S_GAP = 2 * L + PI * R; // middle of the backstretch (local x = 0)

export const wrapS = (s) => ((s % LAP) + LAP) % LAP;

function smooth(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Banking ramps in at the end of each straight and is full through the turns.
export function bankAt(px) {
  return BANK * smooth(L - 70, L + 5, Math.abs(px));
}
export function edgeHeight(px) {
  return 2 * W * Math.tan(bankAt(px));
}
export function heightLocal(px, d) {
  if (d <= R - W) return 0;
  const t = Math.min(d, R + W) - (R - W);
  return t * Math.tan(bankAt(px));
}

// Centreline frame at s: world point, tangent (direction of travel), outward normal,
// and the origin the normal radiates from.
export function frame(s, out = {}) {
  s = wrapS(s);
  let x, z, tx, tz, ox;
  if (s < S_TURN1) {
    x = s; z = R; tx = 1; tz = 0; ox = x;
  } else if (s < S_BACK) {
    const th = (s - S_TURN1) / R;
    x = L + R * Math.sin(th); z = R * Math.cos(th); tx = Math.cos(th); tz = -Math.sin(th); ox = L;
  } else if (s < S_TURN3) {
    x = L - (s - S_BACK); z = -R; tx = -1; tz = 0; ox = x;
  } else if (s < S_FRONT2) {
    const th = (s - S_TURN3) / R;
    x = -L - R * Math.sin(th); z = -R * Math.cos(th); tx = -Math.cos(th); tz = Math.sin(th); ox = -L;
  } else {
    x = -L + (s - S_FRONT2); z = R; tx = 1; tz = 0; ox = x;
  }
  const nx = x - ox, nz = z;
  const nl = Math.hypot(nx, nz);
  out.s = s;
  out.px = x;
  out.pz = z;
  out.tx = tx;
  out.tz = tz;
  out.nx = nx / nl;
  out.nz = nz / nl;
  out.ox = ox + cx;
  out.oz = cz;
  out.x = x + cx;
  out.z = z + cz;
  return out;
}

// Point at s, `off` metres outward of the centreline (negative = toward the infield).
export function pointAt(s, off, out = {}) {
  frame(s, out);
  out.x = out.ox + out.nx * (R + off);
  out.z = out.oz + out.nz * (R + off);
  out.px = out.x - cx;
  out.pz = out.z - cz;
  return out;
}

export function project(wx, wz, out = {}) {
  const px = wx - cx, pz = wz - cz;
  const ox = Math.max(-L, Math.min(L, px));
  const dx = px - ox, dz = pz;
  const d = Math.hypot(dx, dz) || 1e-6;
  let s;
  if (px >= -L && px <= L) s = pz >= 0 ? (px >= 0 ? px : LAP + px) : S_BACK + (L - px);
  else if (px > L) s = S_TURN1 + R * Math.atan2(px - L, pz);
  else s = S_TURN3 + R * Math.atan2(-(px + L), -pz);
  out.s = s;
  out.d = d;
  out.off = d - R;
  out.nx = dx / d;
  out.nz = dz / d;
  out.px = px;
  out.pz = pz;
  return out;
}

export function inTurn(s) {
  s = wrapS(s);
  return (s >= S_TURN1 && s < S_BACK) || (s >= S_TURN3 && s < S_FRONT2);
}

export function distToTurn(s) {
  s = wrapS(s);
  if (s < S_TURN1) return S_TURN1 - s;
  if (s < S_BACK) return 0;
  if (s < S_TURN3) return S_TURN3 - s;
  if (s < S_FRONT2) return 0;
  return LAP - s + S_TURN1;
}

// Which turn (1-2 or 3-4) or straight a point is on, for race messages.
export function sectionName(s) {
  s = wrapS(s);
  if (s < S_TURN1 || s >= S_FRONT2) return 'the frontstretch';
  if (s < S_TURN1 + (PI * R) / 2) return 'turn 1';
  if (s < S_BACK) return 'turn 2';
  if (s < S_TURN3) return 'the backstretch';
  if (s < S_TURN3 + (PI * R) / 2) return 'turn 3';
  return 'turn 4';
}
