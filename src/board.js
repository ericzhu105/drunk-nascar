// Leaderboard client. Each school run asks the server for a signed run token when it
// starts; a drop-off sends the token, the trace and a name, and the server scores the
// run itself (api/_lib/leaderboard.js). Nothing here is trusted by the server.
import { RUN } from './rules.js';

const NAME_KEY = 'dn-name';

async function call(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  let j = null;
  try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
}

export class Board {
  constructor() {
    this.token = null;
    this.top = null;
    this.down = ''; // why the board is unavailable, if it is
  }
  async startRun() {
    this.token = null;
    try {
      this.token = (await call('/api/run', {})).token;
      this.down = '';
    } catch (e) {
      this.down = e.message;
    }
  }
  async fetchTop() {
    try {
      this.top = (await call('/api/scores')).board;
      this.down = '';
    } catch (e) {
      this.down = e.message;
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
