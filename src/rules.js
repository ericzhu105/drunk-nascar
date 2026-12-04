// The school run's rules, shared by the game and the leaderboard server. The game
// records where the car is every half second of game time (the trace); the server
// recomputes the score from that trace with these same functions, so a score can't
// be typed in, and a run can't be faster, longer or more teleport-y than the car.
// Plain JS, no DOM: imported by api/_lib/leaderboard.js too.
import { HOME_START, DROPOFF } from './config.js';

export const RUN = {
  SAMPLE: 0.5, // seconds of game time between trace points
  START_BAC: 0.04,
  SWIG_GAP: 5, // a shot of vodka every 5 s...
  SWIG_FLAT: 6, // ...for the first 6 shots; then...
  SWIG_STEP: 0.15, // ...each gap 0.15 s longer than the last...
  SWIG_MAX: 9, // ...up to 9 s
  SWIG_BAC: 0.01, // each shot worth +0.010
  ABSORB: 5, // BAC closes on its target with this time constant (drunk.js)
  BLACKOUT: 0.3,
  PTS_PER_M: 0.25, // points per metre driven, times (1 + 30 x BAC)
  DROP_BONUS: 500, // for getting the kids to school
  MAX_STEP: 47, // metres in one sample: 94 m/s (210 mph), more than the car can do
  JUMP: 62, // a reset can move the car this far in one sample; anything more is a teleport
  MAX_JUMPS: 6,
  START_R: 10, // the trace has to start this close to home
  STOP_SPEED: 12, // m/s over the last sample: stopped, or very nearly
  NAME_MIN: 2,
  NAME_MAX: 16,
  BOARD: 10, // names shown
};

// Seconds between shot k-1 and shot k (k from 1): 6, 6.15, 6.3 ... up to 9.
export const swigGap = (k) => Math.min(RUN.SWIG_MAX, RUN.SWIG_GAP + RUN.SWIG_STEP * Math.max(0, k - RUN.SWIG_FLAT));

// BAC at t seconds into the run: starts at 0.040, a shot every swigGap(k) seconds, each
// absorbed over about ten seconds. The game's BAC follows the same curve.
export function bacAt(t) {
  let b = RUN.START_BAC;
  for (let k = 1, at = swigGap(1); at <= t; at += swigGap(++k)) b += RUN.SWIG_BAC * (1 - Math.exp(-(t - at) / RUN.ABSORB));
  return b;
}

// First moment the curve reaches blackout (about 2:50).
export const BLACKOUT_T = (() => {
  let t = 0;
  while (bacAt(t) < RUN.BLACKOUT) t += 0.05;
  return t;
})();

// Points for one step of the trace: metres driven (capped at what the car can do)
// times how drunk you were.
export function stepPoints(x0, z0, x1, z1, tMid) {
  const d = Math.min(Math.hypot(x1 - x0, z1 - z0), RUN.MAX_STEP);
  return d * RUN.PTS_PER_M * (1 + 30 * bacAt(tMid));
}

// Level L needs levelAt(L) points: 150, 450, 900, 1500...
export const levelAt = (L) => 75 * (L - 1) * L;

export const inDropoff = (x, z) => x >= DROPOFF.x0 && x <= DROPOFF.x1 && z >= DROPOFF.z0 && z <= DROPOFF.z1;

// Trace format: a flat list of whole decimetres [x0, z0, x1, z1, ...]. Point i is at
// i * SAMPLE seconds, except the last, which is where the run ended, at `dur`.
export const toDm = (v) => Math.round(v * 10);
export const stepMid = (i, n, dur) => (i < n - 1 ? (i - 0.5) * RUN.SAMPLE : ((i - 1) * RUN.SAMPLE + dur) / 2);

// Score and checks for a finished run. Returns { ok, score, why }.
export function checkRun(trace, dur) {
  const no = (why) => ({ ok: false, score: 0, why });
  if (!Array.isArray(trace) || trace.length % 2 || trace.length < 6) return no('bad trace');
  if (trace.length > 2 * (BLACKOUT_T / RUN.SAMPLE + 4)) return no('trace too long'); // before any per-point work
  if (!trace.every((v) => Number.isInteger(v) && Math.abs(v) < 20000)) return no('bad trace');
  if (!(typeof dur === 'number' && dur > 0 && isFinite(dur))) return no('bad duration');
  const n = trace.length / 2;
  // The last point is at dur, after the n-1 regular ones.
  if (Math.abs((n - 2) * RUN.SAMPLE - dur) > RUN.SAMPLE + 0.02) return no('trace does not match the time');
  if (dur > BLACKOUT_T + 0.5) return no('blacked out before school');
  const X = (i) => trace[2 * i] / 10, Z = (i) => trace[2 * i + 1] / 10;
  if (Math.hypot(X(0) - HOME_START.x, Z(0) - HOME_START.z) > RUN.START_R) return no('did not start at home');
  if (!inDropoff(X(n - 1), Z(n - 1))) return no('did not end at school');
  let pts = 0, jumps = 0;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(X(i) - X(i - 1), Z(i) - Z(i - 1));
    if (d > RUN.JUMP) return no('teleported');
    if (d > RUN.MAX_STEP && ++jumps > RUN.MAX_JUMPS) return no('too fast');
    pts += stepPoints(X(i - 1), Z(i - 1), X(i), Z(i), stepMid(i, n, dur));
  }
  const last = dur - (n - 2) * RUN.SAMPLE;
  if (last > 0.05 && Math.hypot(X(n - 1) - X(n - 2), Z(n - 1) - Z(n - 2)) / last > RUN.STOP_SPEED) return no('did not stop');
  return { ok: true, score: Math.round(pts) + RUN.DROP_BONUS, why: '' };
}
