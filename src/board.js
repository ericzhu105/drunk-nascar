// Leaderboard client. Each school run asks the server for a signed run token when it
// starts; a drop-off sends the token, the trace and a name, and the server scores the
// run itself (api/_lib/leaderboard.js). Nothing here is trusted by the server.
//
// To keep the server's load down with a lot of players: once the server says the
// board isn't set up (503), this visit stops asking; and the top 10 is reused for a
// few seconds rather than fetched again for each screen that shows it.
import { RUN } from './rules.js';

const NAME_KEY = 'dn-name';
const FRESH_MS = 15000; // reuse the top 10 for this long

async function call(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  let j = null;
  try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw Object.assign(new Error((j && j.error) || `HTTP ${r.status}`), { status: r.status });
  return j;
}

export class Board {
  constructor() {
    this.token = null;
    this.top = null;
    this.down = ''; // why the board is unavailable, if it is
    this.off = false; // the server says it isn't set up; don't ask again this visit
    this.at = -Infinity; // when the top 10 was last fetched
  }
  fail(e) {
    this.down = e.message;
    if (e.status === 503) this.off = true;
  }
  async startRun() {
    this.token = null;
    if (this.off) return;
    try {
      this.token = (await call('/api/run', {})).token;
      this.down = '';
    } catch (e) {
      this.fail(e);
    }
  }
  async fetchTop() {
    if (this.off || (this.top && performance.now() - this.at < FRESH_MS)) return this.top;
    try {
      this.top = (await call('/api/scores')).board;
      this.at = performance.now();
      this.down = '';
    } catch (e) {
      this.fail(e);
    }
    return this.top;
  }
  // Would this score make the board as it stands?
  qualifies(score) {
    if (!this.top) return false;
    return this.top.length < RUN.BOARD || score > this.top[this.top.length - 1].score;
  }
  get canSubmit() {
    return !!this.token;
  }
  async submit(name, run) {
    const out = await call('/api/scores', { token: this.token, name, trace: run.trace, dur: run.dur });
    this.token = null;
    this.top = out.board;
    this.at = performance.now();
    localStorage.setItem(NAME_KEY, name);
    return out;
  }
  get lastName() {
    return localStorage.getItem(NAME_KEY) || '';
  }
}

// Same rule the server applies; the server has the last word.
export function cleanName(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, RUN.NAME_MAX);
}
