// City life: traffic around the player, patrol cars, and the police response.
//
// Police notice what they can see: speeding, the wrong side of the road, the
// sidewalk, red lights, hitting things. Enough of it and a unit lights you up.
// Stop and you're breathalyzed. Run and it escalates: more units the longer the
// chase goes on, and they start ramming. Break line of sight long enough and you
// lose them. Crashes into other cars also get called in by witnesses.
import * as R from './roads.js';
import { CityDriver } from './traffic.js';
import { collideCircle, SURF } from './worldQuery.js';
import { CITY, MPH, PARKS } from './config.js';

const CIVS = [0xd8d8d4, 0x1e2124, 0x8a8f96, 0x575d66, 0x1d3557, 0x6e1a1a, 0xe2b400, 0x2e4a33, 0xb39f7a, 0xf4f4f4, 0x33415c, 0x8a5a2b];
const _l = {}, _c = {}, _p = {};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const SPEED_LIMIT = 30;
export const PULL_T = 3; // stopped this long with a unit close: pulled over (or arrested)

export class City {
  // game: { cars, player, drunk, spawnCity(kind, color), removeCar(car), policeEvent(type, info) }
  constructor(game) {
    this.game = game;
    this.active = false;
    this.civs = [];
    this.cops = [];
    this.heat = this.freshHeat();
    this.suspicion = 0;
  }

  freshHeat() {
    return { level: 0, pursuitT: 0, lostT: 0, pullT: 0, reportT: 0, reports: 0, coolT: 0, lastSeen: null, reason: '', escapes: 0, warnings: 0, units: 0 };
  }

  start({ traffic = 24, cops = 2 } = {}) {
    this.active = true;
    this.civs = [];
    this.cops = [];
    this.heat = this.freshHeat();
    this.nCiv = traffic;
    this.nCops = cops;
    this.prevBox = -1;
    this.losT = 0;
    this.burst = 0;
    this.burstWhy = '';
    this.why = '';
    this.suspicion = 0;
    for (let k = 0; k < traffic; k++) this.spawnCiv(true);
    for (let k = 0; k < cops; k++) this.spawnCop(false, 80, 200);
  }

  stop() {
    this.active = false;
    this.civs = [];
    this.cops = [];
  }

  // ---------------------------------------------------------------- spawning

  // A free lane spot between minD and maxD from the player, out of view if asked.
  // `toward`: facing the player (police heading their way).
  findSpot(minD, maxD, hidden, toward = false) {
    const p = this.game.player;
    for (let tries = 0; tries < 60; tries++) {
      const i = Math.floor(Math.random() * R.NN), j = Math.floor(Math.random() * R.NN), h = Math.floor(Math.random() * 4);
      const [fx, fz] = R.DIRS[h];
      if (!R.valid(i + fx, j + fz)) continue;
      const along = 14 + Math.random() * 46;
      const lane = Math.random() < 0.5 ? 0 : 1;
      R.lanePoint(i, j, h, along, R.LANE[lane], _p);
      if (p) {
        const dx = _p.x - p.x, dz = _p.z - p.z, d = Math.hypot(dx, dz);
        if (d < minD || d > maxD) continue;
        if (toward && (-dx * fx - dz * fz) / d < 0.3) continue;
        // Never pop in where the player can see it: behind them, or around a corner.
        if (hidden && d < 170 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d > -0.2 && this.los(p, _p)) continue;
      }
      if (this.game.cars.some((c) => Math.hypot(c.x - _p.x, c.z - _p.z) < 14)) continue;
      return { i, j, h, along, lane, x: _p.x, z: _p.z };
    }
    return null;
  }

  place(car, s, speed) {
    const yaw = Math.atan2(R.DIRS[s.h][0], R.DIRS[s.h][1]);
    car.place(s.x, s.z, yaw);
    car.vx = Math.sin(yaw) * speed;
    car.vz = Math.cos(yaw) * speed;
  }

  spawnCiv(initial) {
    const s = this.findSpot(initial ? 18 : 60, 165, !initial);
    if (!s) return null;
    const r = Math.random();
    const kind = r < 0.36 ? 'sedan' : r < 0.56 ? 'hatch' : r < 0.8 ? 'suv' : r < 0.92 ? 'pickup' : 'taxi';
    const car = this.game.spawnCity(kind, kind === 'taxi' ? 0xf2b705 : pick(CIVS));
    this.place(car, s, 7);
    const drv = new CityDriver(car, { cruise: 10 + Math.random() * 3.5 }).startAt(s.i, s.j, s.h, s.along, s.lane);
    this.civs.push(drv);
    return drv;
  }

  spawnCop(pursuit, minD, maxD) {
    const s = (pursuit && this.findSpot(minD, maxD, true, true)) || this.findSpot(minD, maxD, true) || this.findSpot(minD, maxD + 120, false);
    if (!s) return null;
    const car = this.game.spawnCity('police', 0x15171b);
    car.power = 330000;
    car.isCop = true;
    this.place(car, s, 8);
    const drv = new CityDriver(car, { cop: true, cruise: 12 }).startAt(s.i, s.j, s.h, s.along, s.lane);
    const cop = { car, drv, sus: 0, state: 'patrol', sees: false, dist: 999, why: '', backup: pursuit };
    this.cops.push(cop);
    if (pursuit) this.joinPursuit(cop);
    return cop;
  }

  // The first cop of the day: parked on the grass across the road from the house, half
  // asleep. He only notices what happens right in front of him, takes a few seconds to
  // get going once he does, and never drives fast.
  spawnDumb(x, z, yaw) {
    const car = this.game.spawnCity('police', 0x15171b);
    car.power = 210000;
    car.isCop = true;
    car.place(x, z, yaw);
    const drv = new CityDriver(car, { cop: true, cruise: 9 });
    drv.maxV = 16;
    const cop = { car, drv, sus: 0, state: 'patrol', sees: false, vis: false, dist: 999, why: '', backup: false, dumb: true, idle: true };
    this.cops.push(cop);
    return cop;
  }

  remove(list, item) {
    list.splice(list.indexOf(item), 1);
    this.game.removeCar(item.car);
  }

  // ---------------------------------------------------------------- frame

  update(dt, t, live) {
    if (!this.active) return;
    const g = this.game, p = g.player, cars = g.cars;
    for (const d of this.civs) d.update(dt, t, cars);
    // Units whose officers are out on foot (shootout.js) stay put, and so does the dumb
    // cop until he wakes up. A unit whose driver was shot rolls on with nobody driving.
    for (const c of this.cops) {
      if (c.wakeT > 0 && (c.wakeT -= dt) <= 0) c.idle = false;
      if (c.out) c.drv.coast(c.drift);
      else if (c.parked || c.idle) c.drv.hold();
      else c.drv.update(dt, t, cars);
    }
    if (!p) return;

    // Recycle traffic that's far behind, wrecked out of sight, or lost.
    for (const d of this.civs.slice()) {
      const dd = dist(d.car, p);
      if (dd > 190 || (dd > 70 && (d.car.wrecked || d.offT > 1 || !d.pts.length))) this.remove(this.civs, d);
    }
    let budget = 2;
    while (this.civs.length < this.nCiv && budget-- > 0) if (!this.spawnCiv(false)) break;

    // Patrols out of range swap for closer ones; backup leaves once things calm down.
    for (const c of this.cops.slice()) {
      const dd = dist(c.car, p);
      if (c.state === 'patrol' && dd > 250) this.remove(this.cops, c);
      else if ((c.state === 'leaving' && dd > 130) || (c.state === 'abandoned' && dd > 160)) this.remove(this.cops, c);
      else if (c.state === 'pursuit' && !c.parked) {
        // Hopelessly far behind: re-dispatch from somewhere closer, heading your way.
        c.farT = dd > 200 ? (c.farT || 0) + dt : 0;
        if (c.farT > 8) {
          c.farT = 0;
          const s = this.findSpot(100, 160, true, true);
          if (s) {
            this.place(c.car, s, 10);
            c.drv.startAt(s.i, s.j, s.h, s.along, s.lane);
          }
        }
      }
    }
    const patrols = this.cops.filter((c) => !c.dumb && (c.state === 'patrol' || (c.state === 'pursuit' && !c.backup))).length;
    if (patrols < this.nCops) this.spawnCop(false, 90, 200);
    this.yieldToSirens();

    if (live) this.police(dt, t);
  }

  // Traffic ahead of a unit running lights and siren pulls over to let it by.
  yieldToSirens() {
    const lit = this.cops.filter((c) => c.state === 'pursuit');
    if (!lit.length) return;
    for (const d of this.civs) {
      const o = d.car;
      for (const c of lit) {
        const k = c.car, dx = o.x - k.x, dz = o.z - k.z, dd = Math.hypot(dx, dz);
        if (dd > 55 || dd < 1) continue;
        const kx = Math.sin(k.yaw), kz = Math.cos(k.yaw);
        const ahead = (dx * kx + dz * kz) / dd;
        const same = Math.sin(o.yaw) * kx + Math.cos(o.yaw) * kz;
        if (ahead > 0.8 && same > 0.5) { d.yieldT = 3; break; }
      }
    }
  }

  // ---------------------------------------------------------------- police

  police(dt, t) {
    const p = this.game.player, H = this.heat;
    const off = this.offenses(t);
    this.losT -= dt;
    const doLos = this.losT <= 0;
    if (doLos) this.losT = 0.12;
    for (const c of this.cops) {
      c.dist = dist(c.car, p);
      if (doLos) {
        // vis: you and the unit can see each other (so you can get out and face them).
        // A shot-up unit sees nothing; the dumb cop only notices what's close.
        c.vis = !c.out && (c.dist < 16 || (c.dist < 85 && this.los(c.car, p)));
        c.sees = c.vis && (!c.dumb || c.dist < 35);
      }
    }

    if (H.level === 0) {
      H.coolT -= dt;
      let top = 0;
      for (const c of this.cops) {
        if (c.state !== 'patrol') continue;
        if (c.sees && H.coolT <= 0 && (off.rate > 0 || off.burst > 0)) {
          c.sus += (off.rate * dt + off.burst) * (c.dumb ? 0.3 : 1);
          c.why = off.why || c.why;
        } else c.sus = Math.max(0, c.sus - 0.1 * dt);
        if (c.sus >= 1) {
          this.startPursuit(c, c.why);
          break;
        }
        top = Math.max(top, c.sees ? c.sus : 0);
      }
      this.suspicion = H.level ? 0 : top;
      this.watched = this.cops.some((c) => c.state === 'patrol' && c.sees);
      // Witnesses call it in.
      if (H.level === 0 && H.reportT > 0 && (H.reportT -= dt) <= 0) {
        const c = this.cops.filter((k) => k.state === 'patrol').sort((a, b) => a.dist - b.dist)[0];
        if (c) this.startPursuit(c, 'A witness called 911 on your car');
      }
    } else this.pursue(dt);
  }

  // What the player is doing wrong this frame: a steady rate and one-off bursts.
  offenses(t) {
    const p = this.game.player;
    let rate = 0, why = '';
    const mph = p.speed * MPH;
    if (mph > SPEED_LIMIT + 10) {
      rate = (mph - SPEED_LIMIT - 8) / 22;
      why = `Speeding, ${Math.round(mph)} in a ${SPEED_LIMIT}`;
    }
    const inCity = Math.abs(p.x) < CITY.half && Math.abs(p.z) < CITY.half;
    if (inCity && p.speed > 3 && (p.surf.type === SURF.SIDEWALK || (p.surf.type === SURF.GRASS && p.surf.h > 0.1))) {
      if (0.9 > rate) { rate = 0.9; why = 'Driving on the sidewalk'; }
    }
    const loc = inCity ? R.locate(p.x, p.z, p.yaw, _l) : null;
    if (loc && !loc.inBox && loc.off < -0.9 && p.speed > 3 && p.u > 0) {
      if (0.7 > rate) { rate = 0.7; why = 'Driving on the wrong side of the road'; }
    }
    // Entering an intersection on red.
    const i = R.nodeIndex(p.x), j = R.nodeIndex(p.z);
    const inBox = inCity && Math.abs(p.x - R.CS[i]) < R.HW && Math.abs(p.z - R.CS[j]) < R.HW;
    const key = inBox ? i * 16 + j : -1;
    if (inBox && key !== this.prevBox && p.speed > 4) {
      const h = R.headingOf(Math.atan2(p.vx, p.vz));
      if (R.hasApproach(i, j, h) && R.signal(i, j, h, t) === R.RED) this.addBurst(0.85, 'Ran a red light');
    }
    this.prevBox = key;
    const burst = this.burst;
    if (burst > 0) why = this.burstWhy;
    this.burst = 0;
    this.burstWhy = '';
    return { rate, burst, why };
  }

  addBurst(amount, why) {
    this.burst += amount;
    this.burstWhy = why;
  }

  // Line of sight between two cars, blocked by buildings.
  // Line of sight. In the city only buildings block it (not poles or trees), so
  // test the segment against the blocks; outside the grid, against the world.
  los(a, b) {
    const d = dist(a, b);
    const n = Math.ceil(d / 3);
    const lim = R.CS[R.NN - 1] + R.HW, wall = R.HW + CITY.sidewalk - 0.5;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      if (Math.abs(x) < lim && Math.abs(z) < lim) {
        if (Math.abs(x - R.CS[R.nodeIndex(x)]) < wall || Math.abs(z - R.CS[R.nodeIndex(z)]) < wall) continue;
        const bi = Math.floor((x - R.CS[0]) / CITY.pitch), bj = Math.floor((z - R.CS[0]) / CITY.pitch);
        if (!PARKS.has(bi + ',' + bj)) return false;
      } else if (collideCircle(x, z, 0.3, _c) && _c.depth > 0.05) return false;
    }
    return true;
  }

  onPlayerHit(other, vn) {
    if (vn < 1.5) return;
    if (other.isCop) {
      const c = this.cops.find((k) => k.car === other);
      if (this.heat.level === 0 && c) this.startPursuit(c, 'Hit a police car');
      return;
    }
    this.addBurst(1.2, 'Hit another car');
    this.heat.reports++;
    if (this.heat.reportT <= 0) this.heat.reportT = 7;
  }

  onPlayerStatic(vn) {
    if (vn < 4) return;
    this.addBurst(0.5, 'Crashed into something');
    if (vn > 9) {
      this.heat.reports++;
      if (this.heat.reportT <= 0) this.heat.reportT = 9;
    }
  }

  startPursuit(cop, why) {
    const H = this.heat, p = this.game.player;
    H.level = 1;
    H.pursuitT = 0;
    H.lostT = 0;
    H.pullT = 0;
    H.reportT = 0;
    H.lastSeen = { x: p.x, z: p.z };
    H.reason = why || 'Erratic driving';
    for (const c of this.cops) c.sus = 0;
    this.suspicion = 0;
    this.joinPursuit(cop);
    this.game.policeEvent('pursuit', { why: H.reason });
  }

  joinPursuit(cop) {
    cop.state = 'pursuit';
    cop.car.lightsOn = true;
    const d = cop.drv;
    d.pursuit = true;
    d.cruise = cop.dumb ? 9 : 14;
    d.target = this.heat.lastSeen || { x: this.game.player.x, z: this.game.player.z };
    d.replanT = 0;
    // The dumb cop: lights on, then a few seconds to put the coffee down and find reverse.
    if (cop.idle && !cop.wakeT) cop.wakeT = 2.5;
  }

  // A unit whose driver you shot through the glass (shootout.js, on foot): out of the
  // chase, rolling to a stop with its lights still on.
  unitDown(c) {
    c.out = true;
    c.state = 'abandoned';
    c.vis = c.sees = false;
    c.drift = Math.random() < 0.5 ? -1 : 1;
    const d = c.drv;
    d.pursuit = false;
    d.mode = 'route';
    d.chaseTarget = null;
  }

  pursue(dt) {
    const H = this.heat, p = this.game.player;
    H.pursuitT += dt;
    const chasers = this.cops.filter((c) => c.state === 'pursuit');
    let seen = false, near = Infinity;
    for (const c of chasers) {
      near = Math.min(near, c.dist);
      if (c.sees) seen = true;
      const d = c.drv;
      // Chase directly while they have you in sight (and briefly after).
      c.chaseHold = c.sees ? 1.2 : (c.chaseHold || 0) - dt;
      if (c.chaseHold > 0 && c.dist < 80) {
        d.mode = 'chase';
        d.chaseTarget = p;
      } else if (d.mode === 'chase') {
        d.mode = 'route';
        d.chaseTarget = null;
        d.pts = [];
      }
      d.aggro = H.level >= 3 ? 1 : H.level === 2 ? 0.45 : 0;
      d.target = H.lastSeen;
    }
    H.units = chasers.length;
    if (seen) {
      H.seenOnce = true;
      H.lostT = 0;
      H.lastSeen = { x: p.x, z: p.z };
    } else if (!H.seenOnce) {
      // Responding to a call: the caller (and dispatch) keep them on your trail.
      H.lastSeen = { x: p.x, z: p.z };
    } else {
      H.lostT += dt;
      // Radio updates for a few seconds after they lose sight of you.
      if (H.lostT < 5) H.lastSeen = { x: p.x, z: p.z };
    }

    // The longer you run, the more units and the harder they drive.
    const want = 1 + (H.pursuitT > 15) + (H.pursuitT > 35) + (H.pursuitT > 60);
    while (H.level < want) {
      H.level++;
      const n = H.level === 2 ? 1 : 2;
      for (let k = 0; k < n; k++) this.spawnCop(true, 100, 190);
      this.game.policeEvent('level', { level: H.level });
    }

    // Stopped with a unit right there: pulled over (or, after a chase, arrested).
    // With a unit close, holding the brake keeps you stopped instead of reversing.
    p.autoReverse = near > 25;
    if (near < 25 && p.reverse && p.input.brake > 0.05 && p.input.throttle < 0.05) p.reverse = false;
    if (p.speed < 1.3 && near < 20) {
      H.pullT += dt;
      if (H.pullT > PULL_T) return this.stopped();
    } else H.pullT = 0;

    if (H.seenOnce && H.lostT > 14 && near > 80) this.calmDown('escaped');
    // A call nobody could follow up on fizzles out.
    if (!H.seenOnce && H.pursuitT > 50) this.calmDown('escaped');
  }

  stopped() {
    const H = this.heat;
    if (H.pursuitT > 12 || H.level >= 2) return this.game.policeEvent('busted', { t: H.pursuitT });
    const bac = this.game.drunk.bac;
    if (bac >= 0.08) return this.game.policeEvent('arrest', { bac });
    H.warnings++;
    this.calmDown('warning');
    this.heat.coolT = 20; // calmDown replaced the heat object
    this.game.policeEvent('warning', { bac });
  }

  calmDown(why) {
    const H = this.heat;
    if (this.game.player) this.game.player.autoReverse = true;
    for (const c of this.cops) {
      if (c.state !== 'pursuit') continue;
      c.state = c.backup ? 'leaving' : 'patrol';
      c.car.lightsOn = false;
      const d = c.drv;
      d.pursuit = false;
      d.mode = 'route';
      d.chaseTarget = null;
      d.target = null;
      d.aggro = 0;
      d.cruise = c.dumb ? 9 : 12;
      d.pts = [];
      c.sus = 0;
    }
    const keep = { escapes: H.escapes + (why === 'escaped' ? 1 : 0), warnings: H.warnings };
    this.heat = Object.assign(this.freshHeat(), keep, { coolT: why === 'escaped' ? 8 : 0 });
    if (why === 'escaped') this.game.policeEvent('escaped', {});
  }

  // Nearest unit with its lights on (for the siren and the light flashes).
  nearestLit() {
    const p = this.game.player;
    let best = null, bd = Infinity;
    for (const c of this.cops) {
      if (!c.car.lightsOn) continue;
      const d = dist(c.car, p);
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { cop: best, dist: bd } : null;
  }
}
