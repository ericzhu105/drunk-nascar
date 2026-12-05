// DOM overlay: speedo, BAC meter, car health, race tower, objective, messages, minimap.
import { CITY, OVAL, ACCESS, PARKING, PARKS, MPH, roadCenters } from './config.js';
import * as T from './track.js';

const $ = (id) => document.getElementById(id);
const X0 = -330, Z0 = -320, X1 = 330, Z1 = 660, S = 1.25; // minimap base: px per metre

export class Hud {
  constructor() {
    this.el = {};
    for (const id of ['hud', 'speed', 'gear', 'bac-value', 'bac-fill', 'bac-note', 'car-panel', 'health-state', 'health-value', 'health-fill', 'race-info', 'pos', 'poscount', 'lap', 'laps', 'laptime', 'tower', 'message', 'msg-title', 'msg-sub', 'objective', 'obj-text', 'obj-arrow', 'countdown', 'flash', 'minimap', 'cam-label', 'sim-info', 'sim-time', 'sim-bottle-fill', 'sim-shots', 'sim-drink', 'sim-score', 'sim-lv', 'sim-lvfill', 'lvup', 'swig-pop', 'bac-panel', 'police', 'police-title', 'police-sub', 'police-fill', 'limit', 'speedo', 'kid-line', 'fact-card', 'fact-text', 'fact-src'])
      this.el[id] = $(id);
    this.mm = this.el.minimap.getContext('2d');
    this.base = this.drawBase();
    this.msgT = 0;
    this.zoom = 0.6;
  }

  show(on) {
    this.el.hud.classList.toggle('hidden', !on);
  }
  setRaceMode(on) {
    this.el['race-info'].classList.toggle('hidden', !on);
    this.el.tower.classList.toggle('hidden', !on);
  }
  setSimMode(on) {
    this.el['sim-info'].classList.toggle('hidden', !on);
  }
  setLimit(on) {
    this.limit = on ? 30 : 0;
    this.el.limit.classList.toggle('hidden', !on);
    if (!on) this.el.speedo.classList.remove('over');
  }
  sim({ t, bottle, next, score, level, prog, shots }) {
    this.el['sim-time'].textContent = mmss(t);
    this.el['sim-score'].textContent = Math.floor(score).toLocaleString();
    this.el['sim-lv'].textContent = 'LV ' + level;
    this.el['sim-lvfill'].style.width = Math.max(0, Math.min(100, prog * 100)) + '%';
    this.el['sim-bottle-fill'].style.height = Math.round(bottle * 100) + '%';
    if (shots !== this.shots) {
      // How many shots Dad has had; the number jumps when it goes up.
      const e = this.el['sim-shots'];
      e.textContent = String(shots);
      e.classList.remove('bump');
      if (shots > (this.shots || 0)) {
        void e.offsetWidth;
        e.classList.add('bump');
      }
      this.shots = shots;
    }
    this.el['sim-drink'].textContent = Math.max(0, Math.ceil(next)) + 's';
    this.el['sim-drink'].classList.toggle('soon', next < 1.5);
  }
  // What the kids say: a subtitle near the bottom, name in their colour, then it
  // fades. An empty line clears it.
  kidLine(who, text, color) {
    const e = this.el['kid-line'];
    clearTimeout(this.kidT);
    if (!text) { e.classList.remove('show'); return; }
    e.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = who.toUpperCase();
    b.style.color = color;
    e.append(b, document.createTextNode(text));
    e.classList.add('show');
    this.kidT = setTimeout(() => e.classList.remove('show'), 3600);
  }
  // A fact about drunk driving and where it's from, above the kids' subtitle for a
  // few seconds (KidTalk.fact). An empty text hides it.
  fact(text, src = '') {
    const e = this.el['fact-card'];
    clearTimeout(this.factHide);
    if (!text) { e.classList.remove('show'); return; }
    this.el['fact-text'].textContent = text;
    this.el['fact-src'].textContent = src ? 'Source: ' + src : '';
    e.classList.add('show');
    this.factHide = setTimeout(() => e.classList.remove('show'), 8500);
  }
  // Small and out of the way: a line under the top-left panel, then it fades.
  levelUp(level) {
    const e = this.el.lvup;
    e.textContent = `LEVEL ${level}`;
    e.classList.remove('go');
    void e.offsetWidth;
    e.classList.add('go');
  }
  // A little "+0.010 BAC" that floats up beside the BAC meter on every swig.
  swigPop(title, sub, bad) {
    const e = this.el['swig-pop'];
    e.innerHTML = `<b>${title}</b><span>${sub}</span>`;
    e.classList.toggle('bad', !!bad);
    e.classList.remove('go');
    void e.offsetWidth;
    e.classList.add('go');
    const p = this.el['bac-panel'];
    p.classList.remove('gulp');
    void p.offsetWidth;
    p.classList.add('gulp');
  }
  // st: null, { mode: 'watch', sus }, or { mode: 'pursuit', level, units, lost, evading, pull }
  police(st) {
    const e = this.el.police;
    if (!st) {
      e.classList.add('hidden');
      return;
    }
    e.classList.remove('hidden');
    e.classList.toggle('below', !this.el.objective.classList.contains('hidden'));
    e.classList.toggle('watch', st.mode === 'watch');
    e.classList.toggle('pursuit', st.mode === 'pursuit' || st.mode === 'fight');
    if (st.mode === 'fight') {
      this.el['police-title'].textContent = st.threat ? 'SHOOTOUT' : 'STANDOFF';
      const up = `${st.up} officer${st.up === 1 ? '' : 's'} on you`;
      // On a phone the keys are buttons.
      const t = document.body.classList.contains('touch');
      const how = st.door ? (t ? ' · Tap GET IN' : ' · F to get in') : st.threat ? (t ? ' · Get to your door to drive' : ' · Get to your door (F) to drive') : t ? ' · HANDS UP drops the gun' : ' · G to drop the gun';
      this.el['police-sub'].textContent = (st.down ? `${up} · ${st.down} down` : up) + how;
      this.el['police-fill'].style.width = '0%';
    } else if (st.mode === 'watch') {
      this.el['police-title'].textContent = 'COP NEARBY';
      this.el['police-sub'].textContent = st.sus > 0.05 ? 'You are being watched' : 'Drive normal';
      this.el['police-fill'].style.width = Math.min(100, st.sus * 100) + '%';
    } else {
      this.el['police-title'].textContent = `PURSUIT · LEVEL ${st.level}`;
      const units = `${st.units} unit${st.units === 1 ? '' : 's'}`;
      this.el['police-sub'].textContent = st.lost > 0.6
        ? `${units} · Lost sight of you ${Math.floor(st.lost)}s`
        : st.evading ? `${units} · Evading. Stopping now is an arrest.` : `${units} · Stop the car to pull over`;
      this.el['police-fill'].style.width = st.lost > 0.6 ? Math.min(100, (st.lost / 14) * 100) + '%' : Math.min(100, (st.pull / 3) * 100) + '%';
    }
  }
  setObjective(text) {
    this.el.objective.classList.toggle('hidden', !text);
    if (text) this.el['obj-text'].textContent = text;
  }

  message(title, sub = '', secs = 2.6, tone = '') {
    this.el['msg-title'].textContent = title;
    this.el['msg-sub'].textContent = sub;
    this.el.message.className = 'show ' + tone;
    this.msgT = secs;
  }
  countdown(text) {
    const c = this.el.countdown;
    c.textContent = text;
    c.classList.toggle('hidden', !text);
    c.classList.remove('pop');
    void c.offsetWidth;
    c.classList.add('pop');
  }
  flash(color = 'rgba(255,255,255,0.8)') {
    const f = this.el.flash;
    f.style.background = color;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  update(dt, { car, drunk, cam }) {
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.el.message.className = '';
    }
    const mph = Math.round(car.speed * MPH);
    this.el.speed.textContent = mph;
    if (this.limit) this.el.speedo.classList.toggle('over', mph > this.limit + 10);
    this.el.gear.textContent = car.reverse ? 'R' : car.speed < 0.5 ? 'N' : String(car.gear);
    const b = drunk.bac;
    this.el['bac-value'].textContent = b.toFixed(3);
    this.el['bac-fill'].style.height = Math.min(100, (b / 0.3) * 100) + '%';
    this.el['bac-fill'].className = b >= 0.08 ? 'over' : b >= 0.05 ? 'warn' : '';
    this.el['bac-note'].textContent = drunk.label;
    // Car health: 100 minus the damage, in its own card. The card shakes red when the
    // number drops, shows a green arrow while it creeps back, and pulses when it's
    // critical.
    const hpRaw = Math.max(0, 100 - (car.damage || 0)), hp = Math.ceil(hpRaw);
    const panel = this.el['car-panel'];
    if (!this.hpBound) {
      this.hpBound = true;
      panel.addEventListener('animationend', (e) => e.animationName === 'hpHit' && panel.classList.remove('hit'));
    }
    if (car !== this.hpCar) this.hp = undefined;
    if (this.hpRaw !== undefined) {
      if (hpRaw < this.hpRaw - 0.5) {
        panel.classList.remove('hit');
        void panel.offsetWidth; // restart the animation
        panel.classList.add('hit');
        this.healT = 0;
      } else if (hpRaw > this.hpRaw + 1e-4) this.healT = 0.6;
    }
    this.healT = Math.max(0, (this.healT || 0) - dt);
    panel.classList.toggle('healing', this.healT > 0 && hp < 100);
    this.hpRaw = hpRaw;
    if (hp !== this.hp) {
      this.hp = hp;
      this.el['health-value'].textContent = hp + '%';
      this.el['health-fill'].style.width = hpRaw + '%';
      const state = hp >= 85 ? ['Good', ''] : hp >= 60 ? ['Dented', 'ok2'] : hp >= 40 ? ['Damaged', 'warn'] : hp >= 20 ? ['Smoking', 'smoke'] : ['Critical', 'bad'];
      this.el['health-state'].textContent = state[0];
      for (const c of ['ok2', 'warn', 'smoke', 'bad']) panel.classList.toggle(c, c === state[1]);
    }
    this.hpCar = car;
    this.el['cam-label'].textContent = { chase: 'Chase cam', cockpit: 'Cockpit', far: 'Far chase' }[cam];
  }

  race(st, nCars, lapTime, tower) {
    this.el.pos.textContent = st.pos;
    this.el.poscount.textContent = nCars;
    this.el.lap.textContent = Math.max(1, Math.min(st.lap, st.laps));
    this.el.laps.textContent = st.laps;
    this.el.laptime.textContent = fmt(lapTime);
    this.el.tower.innerHTML = tower
      .map((r, i) => `<div class="row${r.player ? ' me' : ''}${r.out ? ' out' : ''}"><b>${i + 1}</b><span class="num" style="background:${r.color}">${r.number}</span>${r.name}<em>${r.out ? 'OUT' : r.gap}</em></div>`)
      .join('');
  }

  objectiveArrow(angle, dist) {
    this.el['obj-arrow'].style.transform = `rotate(${angle}rad)`;
    this.el['obj-text'].dataset.dist = dist;
  }

  drawBase() {
    const w = Math.round((X1 - X0) * S), h = Math.round((Z1 - Z0) * S);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const P = (x, z) => [(x - X0) * S, (z - Z0) * S];
    g.fillStyle = '#1c2a22';
    g.fillRect(0, 0, w, h);
    const cs = roadCenters();
    const hw = CITY.road / 2;
    for (let i = 0; i < CITY.N; i++)
      for (let j = 0; j < CITY.N; j++) {
        const [x, z] = P(cs[i] + hw, cs[j] + hw);
        g.fillStyle = PARKS.has(i + ',' + j) ? '#2d5a3a' : '#33404f';
        g.fillRect(x, z, CITY.block * S, CITY.block * S);
      }
    g.fillStyle = '#8c97a6';
    for (const c0 of cs) {
      let [x, z] = P(c0 - hw, -CITY.half);
      g.fillRect(x, z, CITY.road * S, CITY.half * 2 * S);
      [x, z] = P(-CITY.half, c0 - hw);
      g.fillRect(x, z, CITY.half * 2 * S, CITY.road * S);
    }
    let [x, z] = P(-ACCESS.halfWidth, CITY.half);
    g.fillRect(x, z, ACCESS.halfWidth * 2 * S, (ACCESS.z1 - CITY.half) * S);
    [x, z] = P(PARKING.x0, PARKING.z0);
    g.fillStyle = '#4a5462';
    g.fillRect(x, z, (PARKING.x1 - PARKING.x0) * S, (PARKING.z1 - PARKING.z0) * S);
    // Speedway
    const f = {};
    const ring = (d, fill, stroke, lw) => {
      g.beginPath();
      for (let s = 0; s <= T.LAP; s += 5) {
        T.frame(s, f);
        const [px, pz] = P(f.ox + f.nx * d, f.oz + f.nz * d);
        s === 0 ? g.moveTo(px, pz) : g.lineTo(px, pz);
      }
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
    };
    ring(OVAL.R + OVAL.W + OVAL.standsGap + OVAL.standsDepth, '#2b3440');
    ring(OVAL.R + OVAL.W, '#9aa5b4');
    ring(OVAL.R - OVAL.W - OVAL.apron, '#28503a');
    const [sx, sz] = P(OVAL.cx, OVAL.cz + OVAL.R - OVAL.W);
    g.fillStyle = '#fff';
    g.fillRect(sx - 1.5, sz, 3, OVAL.W * 2 * S);
    return c;
  }

  minimap({ car, others = [], target = null, race = false }) {
    const g = this.mm;
    const W = g.canvas.width, H = g.canvas.height;
    const want = race ? 0.36 : 0.62 - Math.min(0.2, car.speed * 0.004);
    this.zoom += (want - this.zoom) * 0.05;
    const Z = this.zoom;
    g.save();
    g.clearRect(0, 0, W, H);
    g.beginPath();
    g.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#16201a';
    g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    g.rotate(-Math.PI / 2 - Math.atan2(fz, fx));
    g.scale(Z, Z);
    g.translate(-(car.x - X0) * S, -(car.z - Z0) * S);
    g.drawImage(this.base, 0, 0);
    for (const o of others) {
      g.fillStyle = o.color;
      g.beginPath();
      g.arc((o.x - X0) * S, (o.z - Z0) * S, 5 / Z, 0, Math.PI * 2);
      g.fill();
    }
    if (target) {
      g.fillStyle = '#ffd23f';
      g.strokeStyle = '#000';
      g.lineWidth = 2 / Z;
      g.beginPath();
      g.arc((target.x - X0) * S, (target.z - Z0) * S, 8 / Z, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.restore();
    // Player arrow (always points up) and a ring.
    g.save();
    g.translate(W / 2, H / 2);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6.5, 7);
    g.lineTo(0, 3.5);
    g.lineTo(-6.5, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2);
    g.stroke();
  }
}

export function mmss(t) {
  const m = Math.floor(t / 60), s = Math.floor(t - m * 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function fmt(t) {
  if (!isFinite(t) || t < 0) return '-:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
