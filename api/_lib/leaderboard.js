// School-run leaderboard, shared by the Vercel functions (api/run.js, api/scores.js)
// and the Vite dev server (vite.config.js).
//
// POST /api/run     -> { token }  a signed, single-use run token, issued as a run starts
// GET  /api/scores  -> { board }  the top 10
// POST /api/scores  { token, name, trace, dur } -> { score, rank, board }
//
// The server never takes a score from the client. It recomputes it from the trace
// (where the car was every half second) with src/rules.js, and rejects a run that
// doesn't start at home, end stopped at school, outlast the blackout, move faster
// than the car can, or finish sooner in real time than it took in game time. Tokens
// are signed with LEADERBOARD_SECRET and work once.
//
// Storage: Upstash Redis over REST (KV_REST_API_URL / KV_REST_API_TOKEN, as Vercel's
// marketplace sets them, or UPSTASH_REDIS_REST_URL / _TOKEN). With neither, on this
// machine, an in-memory store stands in; deployed, the board answers 503 until set up.
//
// Under load: the top 10 (GET /api/scores) is cached on Vercel's CDN for a few
// seconds, so a crowd reading it costs one function call and one store read per
// window, not one per player. Every store call gives up after STORE_TIMEOUT, so a
// slow store fails a request quickly instead of holding functions open.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { RUN, checkRun } from '../../src/rules.js';

const env = process.env;
const DEPLOYED = !!env.VERCEL;
const KEY = `dn:${env.VERCEL_ENV || 'dev'}:`; // previews and production keep separate boards
const KEEP = 100; // entries kept; RUN.BOARD shown
const TOKEN_TTL = 45 * 60; // seconds a run token lasts
// [requests, per seconds] per IP. Generous, because a school, dorm or phone carrier
// can put many players behind one address; scores are checked on the server anyway.
const LIMITS = { run: [120, 600], score: [30, 600] };
const STORE_TIMEOUT = 4000; // ms
// Cache-Control for the top 10. s-maxage is for Vercel's CDN only; browsers revalidate.
const CACHE_BOARD = 'public, max-age=0, s-maxage=10, stale-while-revalidate=50';
const CACHE_OFF = 'public, max-age=60, s-maxage=300'; // "not set up" changes only with a deploy

// ---------------------------------------------------------------- store

function upstash(url, token) {
  const cmd = async (...args) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(STORE_TIMEOUT),
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  };
  return {
    cmd,
    async top(n) {
      const flat = await cmd('ZRANGE', KEY + 'lb', 0, n - 1, 'REV', 'WITHSCORES');
      const out = [];
      for (let i = 0; i < flat.length; i += 2) out.push([flat[i], Number(flat[i + 1])]);
      return out;
    },
    async add(member, score) {
      await cmd('ZADD', KEY + 'lb', score, member);
      await cmd('ZREMRANGEBYRANK', KEY + 'lb', 0, -(KEEP + 1));
      const r = await cmd('ZREVRANK', KEY + 'lb', member);
      return r === null ? null : r + 1;
    },
    async once(key, ttl) {
      return (await cmd('SET', KEY + key, '1', 'NX', 'EX', ttl)) === 'OK';
    },
    async count(key, ttl) {
      const n = await cmd('INCR', KEY + key);
      if (n === 1) await cmd('EXPIRE', KEY + key, ttl);
      return n;
    },
  };
}

function memory() {
  const lb = new Map(), keys = new Map();
  const live = (k) => { const e = keys.get(k); if (e && e.until < Date.now()) keys.delete(k); return keys.get(k); };
  const sorted = () => [...lb].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1));
  return {
    async top(n) { return sorted().slice(0, n); },
    async add(member, score) {
      lb.set(member, score);
      const s = sorted();
      for (const [m] of s.slice(KEEP)) lb.delete(m);
      const i = s.findIndex(([m]) => m === member);
      return i < 0 || i >= KEEP ? null : i + 1;
    },
    async once(key, ttl) {
      if (live(key)) return false;
      keys.set(key, { v: 1, until: Date.now() + ttl * 1000 });
      return true;
    },
    async count(key, ttl) {
      const e = live(key) || { v: 0, until: Date.now() + ttl * 1000 };
      e.v++;
      keys.set(key, e);
      return e.v;
    },
  };
}

let store = null;
function getStore() {
  if (store) return store;
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) store = upstash(url, token);
  else if (!DEPLOYED) store = memory();
  return store;
}
function secret() {
  return env.LEADERBOARD_SECRET || (DEPLOYED ? null : 'local-dev-only-secret');
}

// ---------------------------------------------------------------- tokens

const b64 = (buf) => Buffer.from(buf).toString('base64url');
function sign(id, t0) {
  return b64(createHmac('sha256', secret()).update(`run.${id}.${t0}`).digest());
}
function makeToken() {
  const id = b64(randomBytes(12)), t0 = Date.now();
  return `${id}.${t0}.${sign(id, t0)}`;
}
function readToken(tok) {
  const [id, t0s, sig] = String(tok || '').split('.');
  const t0 = Number(t0s);
  if (!id || !sig || !Number.isFinite(t0)) return null;
  const want = Buffer.from(sign(id, t0)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id, t0 };
}

// ---------------------------------------------------------------- names

// A short list, matched after folding look-alike characters. Not exhaustive; names
// can also be removed from the store by hand.
const BLOCK = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'fag', 'retard', 'rape', 'nazi', 'hitler', 'kike', 'spic', 'chink', 'whore', 'slut', 'cock', 'dick', 'pussy', 'penis', 'vagina', 'porn', 'kkk', 'twat', 'wank'];
const FOLD = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'l' };
export function checkName(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').trim();
  if (name.length < RUN.NAME_MIN || name.length > RUN.NAME_MAX) return { ok: false, why: `Names are ${RUN.NAME_MIN} to ${RUN.NAME_MAX} characters.` };
  if (!/^[A-Za-z0-9 ._\-'!?]+$/.test(name)) return { ok: false, why: 'Letters, numbers, spaces and . _ - \' ! ? only.' };
  const folded = name.toLowerCase().replace(/./g, (c) => FOLD[c] || c).replace(/[^a-z]/g, '');
  if (BLOCK.some((w) => folded.includes(w))) return { ok: false, why: 'Pick a different name.' };
  return { ok: true, name };
}

// ---------------------------------------------------------------- handler

const reply = (status, json, cache = 'no-store') => ({ status, json, cache });

async function board(S) {
  return (await S.top(RUN.BOARD)).map(([m, score]) => {
    let e = {};
    try { e = JSON.parse(m); } catch { /* skip */ }
    return { name: e.n || '?', score, at: e.t || 0, id: e.id };
  });
}

export async function handle({ method, path, body, ip }) {
  const route = String(path || '').replace(/\?.*$/, '').replace(/\/$/, '');
  const S = getStore();
  if (!S || !secret()) return reply(503, { error: 'The leaderboard is not set up yet.' }, method === 'GET' ? CACHE_OFF : 'no-store');
  ip = String(ip || 'unknown').split(',')[0].trim();
  try {
    if (route === '/api/run' && method === 'POST') {
      if ((await S.count(`rl:run:${ip}`, LIMITS.run[1])) > LIMITS.run[0]) return reply(429, { error: 'Too many runs. Try again in a few minutes.' });
      return reply(200, { token: makeToken() });
    }
    if (route === '/api/scores' && method === 'GET') return reply(200, { board: await board(S) }, CACHE_BOARD);
    if (route === '/api/scores' && method === 'POST') {
      if ((await S.count(`rl:score:${ip}`, LIMITS.score[1])) > LIMITS.score[0]) return reply(429, { error: 'Too many scores sent. Try again in a few minutes.' });
      let b;
      try {
        b = typeof body === 'string' ? JSON.parse(body || '{}') : body || {};
      } catch {
        return reply(400, { error: 'Bad request.' });
      }
      const tok = readToken(b.token);
      if (!tok) return reply(400, { error: 'This run has no valid token.' });
      const n = checkName(b.name);
      if (!n.ok) return reply(400, { error: n.why });
      const run = checkRun(b.trace, b.dur);
      if (!run.ok) return reply(400, { error: `Run rejected: ${run.why}.` });
      const wall = (Date.now() - tok.t0) / 1000;
      if (wall > TOKEN_TTL) return reply(400, { error: 'This run is too old to submit.' });
      // Cutscenes and pauses only add real time, so a real run is never shorter in
      // real time than in game time. A sped-up game is.
      if (wall < b.dur * 0.9 - 5) return reply(400, { error: 'Run rejected: finished faster than real time.' });
      if (!(await S.once(`used:${tok.id}`, TOKEN_TTL + 60))) return reply(400, { error: 'This run was already submitted.' });
      const member = JSON.stringify({ id: tok.id, n: n.name, t: Date.now() });
      const rank = await S.add(member, run.score);
      return reply(200, { score: run.score, rank, board: await board(S), id: tok.id });
    }
    return reply(404, { error: 'Not found' });
  } catch (e) {
    return reply(500, { error: 'Leaderboard error.' });
  }
}

// Vercel's Node functions: (req, res) with a parsed JSON body. Nothing a request
// sends can throw out of here: Vercel parses the body when it's first read, and
// throws on bad JSON.
export function vercel(path) {
  return async (req, res) => {
    let out;
    try {
      let body;
      try {
        body = req.body;
      } catch {
        body = undefined; // bad JSON: handled as an empty body, which fails the checks
      }
      const ip = req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress;
      out = await handle({ method: req.method, path, body, ip });
    } catch {
      out = reply(500, { error: 'Leaderboard error.' });
    }
    res.setHeader('cache-control', out.cache);
    res.status(out.status).json(out.json);
  };
}
