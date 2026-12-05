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

// How hard the police come at you (Eric, 2026-12-04: "make th cops more agressie").
const SEE = 110; // metres a unit can spot you from, with a clear view (was 85)
const OVER = 5; // mph over the limit before speeding counts (was 10)
const NOTICE = 1.5; // how fast what they see adds up to lights and siren
const LEVEL_AT = [10, 25, 45]; // seconds into a chase that more units are called (was 15, 35, 60)
const BACKUP = [2, 2, 3]; // units each call brings (was 1, 2, 2)
const AGGRO = [0.5, 0.8, 1, 1]; // by level: how close they drive and ram; 0.8+ also tries the PIT (was 0, 0.45, 1, 1)
const CHASE_D = 110; // they drive straight at you inside this, while they can see you (was 80)
const RADIO_T = 8; // dispatch keeps them on you this long after they lose sight (was 5)
const LOSE_T = 20, LOSE_D = 100; // out of sight this long and this far: you lost them (was 14 s, 80 m)
const STILL_T = 3; // a car standing this long (not at a light, not queuing) is in the way
// Smarter as the run goes on (Eric, 2026-12-04: "make the officers smarter as time goes
// on"). game.js raises `smarts` a third at a time at SMART_AT seconds on the run clock.
// At 1 they see SMART.see m further, notice SMART.notice times faster again, keep you on
// the radio and need you out of sight SMART.radio and SMART.lose s longer, and lead you
// by up to SMART.lead s more (they drive at where you're going). From 2/3 they go for
// the PIT at any level, and backup comes from ahead of you. The dumb cop never gets
// smarter. Officers on foot: shootout.js.
export const SMART_AT = [40, 80, 120];
const SMART = { see: 40, notice: 1, radio: 7, lose: 10, lead: 0.6 };
// Once you've lost them, they know your car: a unit that sees you this close lights you
// up even when you're driving fine, filling its suspicion at this rate (per second, more
// as they get smarter).
const KNOWN_D = 70, KNOWN_RATE = 0.5;

export class City {
  // game: { cars, player, drunk, spawnCity(kind, color), removeCar(car), policeEvent(type, info) }
  constructor(game) {
    this.game = game;
    this.active = false;
    this.civs = [];
    this.cops = [];
    this.heat = this.freshHeat();
    this.suspicion = 0;
    this.smarts = 0; // 0..1, how sharp the police are (set by game.js)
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
    this.smarts = 0;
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
  // ahead: in front of you (where you're heading), so a unit comes at you, not after you.
  findSpot(minD, maxD, hidden, toward = false, ahead = false) {
    const p = this.game.player;
    let ax = 0, az = 0;
    if (ahead && p) {
      const v = Math.hypot(p.vx, p.vz);
      ax = v > 3 ? p.vx / v : Math.sin(p.yaw);
      az = v > 3 ? p.vz / v : Math.cos(p.yaw);
    }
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
        if (ahead && (dx * ax + dz * az) / d < 0.5) continue;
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

  spawnCop(pursuit, minD, maxD, ahead = false) {
    const s = (ahead && this.findSpot(minD, maxD, true, true, true)) || (pursuit && this.findSpot(minD, maxD, true, true)) || this.findSpot(minD, maxD, true) || this.findSpot(minD, maxD + 120, false);
    if (!s) return null;
    const car = this.game.spawnCity('police', 0x15171b);
    car.power = 400000;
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
    this.unjam(dt, t);
    if (!p) return;

    // Recycle traffic that's far behind, wrecked out of sight, or lost.
    for (const d of this.civs.slice()) {
      const dd = dist(d.car, p);
      if (dd > 190 || (dd > 70 && (d.car.wrecked || d.offT > 1 || !d.pts.length || d.waitT > 25))) this.remove(this.civs, d);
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
          const s = (this.smarts > 0.5 && this.findSpot(100, 160, true, true, true)) || this.findSpot(100, 160, true, true);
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

  // ---------------------------------------------------------------- keeping traffic moving

  // Eric (2026-12-04): "the other cars should all be moving". Two things stopped them for
  // good: two cars meeting nose to nose in a junction, each waiting on the other, with
  // everyone behind queued up; and cars coming up behind something that never moves
  // (your car parked at the kerb, a wreck), which waited forever. Each car's driver
  // says what it's waiting on (traffic.js: waitT, blocker); follow that chain. A loop is
  // a gridlock: one of them backs out. A chain that ends at something standing still
  // (not at a light, not queuing) means the car right behind it goes round.
  unjam(dt, t) {
    const g = this.game, cars = g.cars;
    for (const c of cars) c.stillT = c.speed < 0.5 ? (c.stillT || 0) + dt : 0;
    if ((this.jamT = (this.jamT || 0) - dt) > 0) return;
    this.jamT = 0.25;
    const drv = new Map();
    for (const d of this.civs) drv.set(d.car, d);
    for (const c of this.cops) if (c.state === 'patrol' && !c.out && !c.parked && !c.idle) drv.set(c.car, c.drv);
    for (const c of cars) c.inWay = this.inTheWay(c, drv, t);
    for (const d of drv.values()) {
      if (d.unstickT > 0 || d.mode !== 'route' || !d.blocker) continue;
      // Still moving: coming up behind something parked, pull out before reaching it.
      if (!(d.waitT > 1.5)) {
        if (d.car.speed > 0.5 && d.blocker.inWay) d.pass(cars, d.blocker);
        continue;
      }
      const chain = [d];
      let k = d;
      for (let n = 0; n < 24; n++) {
        const o = k.blocker, od = o && drv.get(o);
        if (od && od.waitT > 0 && od.blocker) {
          const at = chain.indexOf(od);
          if (at >= 0) {
            if (d.waitT > 2.5) this.gridlock(chain.slice(at), cars);
            break;
          }
          chain.push((k = od));
          continue;
        }
        // The front of the line: go round it if it isn't going anywhere. Can't (in a
        // junction, no gap in the other lane) for a good while: back up and try again.
        if (o && o.inWay && !k.pass(cars, o) && k.waitT > 8 && k.roomBehind(cars, 7)) k.backUp();
        break;
      }
    }
  }

  // Standing a while for no reason we can see: not at a light, not queuing, not pulling
  // over or backing up.
  inTheWay(o, drv, t) {
    if (!(o.stillT > STILL_T)) return false;
    const od = drv.get(o);
    if (od && (od.atLine || od.waitT > 0 || od.yieldT > 0 || od.unstickT > 0)) return false;
    return !this.atLight(o, t);
  }

  // A loop of cars each waiting on the next: the one with room behind it backs out; if
  // none has room, one squeezes past.
  gridlock(loop, cars) {
    const free = loop.find((d) => d.roomBehind(cars, 7));
    if (free) free.backUp();
    else loop[0].nudge(loop[0].blocker);
  }

  // Standing at a stop line on red (or yellow): a queue, not an obstacle.
  atLight(car, t) {
    const loc = R.locate(car.x, car.z, car.yaw, _l);
    if (!loc || loc.inBox || !loc.ahead) return false;
    const toLine = CITY.pitch - R.STOP - loc.along;
    if (toLine < -1 || toLine > 16) return false;
    const [fx, fz] = R.DIRS[loc.h];
    return R.signal(loc.i + fx, loc.j + fz, loc.h, t) !== R.GREEN;
  }

  // ---------------------------------------------------------------- police

  police(dt, t) {
    const p = this.game.player, H = this.heat, k = this.smarts;
    const off = this.offenses(t);
    this.losT -= dt;
    const doLos = this.losT <= 0;
    if (doLos) this.losT = 0.12;
    const see = SEE + SMART.see * k;
    for (const c of this.cops) {
      c.dist = dist(c.car, p);
      if (doLos) {
        // vis: you and the unit can see each other (so you can get out and face them).
        // A shot-up unit sees nothing; the dumb cop only notices what's close.
        const los = c.dist < 16 || (c.dist < (c.dumb ? SEE : see) && this.los(c.car, p));
        c.vis = !c.out && los && c.dist < 85;
        c.sees = !c.out && los && (!c.dumb || c.dist < 35);
      }
    }

    if (H.level === 0) {
      H.coolT -= dt;
      let top = 0;
      for (const c of this.cops) {
        if (c.state !== 'patrol') continue;
        const known = H.escapes > 0 && !c.dumb && c.dist < KNOWN_D;
        if (c.sees && H.coolT <= 0 && (off.rate > 0 || off.burst > 0 || known)) {
          c.sus += (off.rate * dt + off.burst) * (c.dumb ? 0.3 : NOTICE * (1 + SMART.notice * k));
          if (known) c.sus += KNOWN_RATE * (1 + k) * dt;
          c.why = off.why || (known ? 'A unit recognized your car' : c.why);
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
    if (mph > SPEED_LIMIT + OVER) {
      rate = (mph - SPEED_LIMIT - OVER + 2) / 22;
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
    d.cruise = cop.dumb ? 9 : 16;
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
    const H = this.heat, p = this.game.player, k = this.smarts;
    H.pursuitT += dt;
    const chasers = this.cops.filter((c) => c.state === 'pursuit');
    let seen = false, near = Infinity;
    for (const c of chasers) {
      near = Math.min(near, c.dist);
      if (c.sees) seen = true;
      const d = c.drv;
      // Chase directly while they have you in sight (and briefly after).
      c.chaseHold = c.sees ? 1.2 : (c.chaseHold || 0) - dt;
      if (c.chaseHold > 0 && c.dist < CHASE_D) {
        d.mode = 'chase';
        d.chaseTarget = p;
      } else if (d.mode === 'chase') {
        d.mode = 'route';
        d.chaseTarget = null;
        d.pts = [];
      }
      // Smarter (2/3 on): the PIT from the first unit, not only once backup's called.
      d.aggro = c.dumb ? 0 : Math.max(AGGRO[Math.min(H.level, AGGRO.length) - 1], k > 0.5 ? 0.8 : 0);
      d.lead = c.dumb ? 0 : SMART.lead * k;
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
      if (H.lostT < RADIO_T + SMART.radio * k) H.lastSeen = { x: p.x, z: p.z };
    }

    // The longer you run, the more units and the harder they drive. Smarter (2/3 on),
    // backup comes round a corner ahead of you instead of up behind.
    const want = 1 + LEVEL_AT.filter((s) => H.pursuitT > s).length;
    while (H.level < want) {
      H.level++;
      const n = BACKUP[H.level - 2];
      for (let i = 0; i < n; i++) this.spawnCop(true, 100, 190, k > 0.5);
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

    if (H.seenOnce && H.lostT > LOSE_T + SMART.lose * k && near > LOSE_D) this.calmDown('escaped');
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
