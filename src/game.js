// Game flow. The school run: drive Mia and Leo from home to Maple Street
// Preschool with a bottle of vodka, a shot every few seconds; drop-offs go on the
// leaderboard. Race night: laps on the oval, one shot per lap, then choose how to
// get home: drive through the city, or crash, or call a ride.
import * as THREE from 'three';
import { OVAL, RACE, HOME, HOME_START, SCHOOL, MPH, DUMB_COP } from './config.js';
import { RUN, bacAt, stepPoints, levelAt, inDropoff, toDm, stepMid, swigGap } from './rules.js';
import { KidTalk } from './kidTalk.js';
import { Board } from './board.js';
import * as T from './track.js';
import { Car, collideCars } from './vehicle.js';
import { buildCar, drawDash, mountHeadlights, EYE, setCockpitView } from './carModel.js';
import { DRINKS } from './drinkView.js';
import { RaceDriver } from './ai.js';
import { Drunk, Impairment, visuals } from './drunk.js';
import { onRoad } from './worldQuery.js';
import { fmt, mmss } from './hud.js';
import { City, SPEED_LIMIT } from './city.js';
import { Intro } from './intro.js';
import { CrashFx, dent } from './crashFx.js';
import { Shootout } from './shootout.js';
import { FirstDay } from './firstDay.js';

const STEP = 1 / 240;
const TMP = { up: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(), q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), v: new THREE.Vector3() };
const CINE = { eye: new THREE.Vector3(), over: new THREE.Vector3(), rest: new THREE.Vector3(), look: new THREE.Vector3(), p: new THREE.Vector3(), fwd: new THREE.Quaternion(), q: new THREE.Quaternion(), qr: new THREE.Quaternion(), m: new THREE.Matrix4(), e: new THREE.Euler(0, 0, 0, 'YXZ'), flip: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI) };
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// Quadratic bezier a -> b -> c.
const bez = (out, a, b, c, u) => {
  const k = 1 - u;
  return out.set(k * k * a.x + 2 * k * u * b.x + u * u * c.x, k * k * a.y + 2 * k * u * b.y + u * u * c.y, k * k * a.z + 2 * k * u * b.z + u * u * c.z);
};

const LIVERIES = [
  { color: 0x1f5fd6, accent: '#ffffff', number: 42, sponsor: 'HANGOVER CO.' },
  { color: 0x0f9d58, accent: '#f5d000', number: 7, sponsor: 'TIPSY TIRES' },
  { color: 0xf2f2f2, accent: '#d21f2b', number: 21, sponsor: 'BAR TAB' },
  { color: 0xc81d25, accent: '#ffd200', number: 13, sponsor: 'LAST CALL', player: true },
  { color: 0x6b2bd9, accent: '#00e1ff', number: 55, sponsor: 'ROUND TWO' },
  { color: 0x23262b, accent: '#ff7a00', number: 86, sponsor: 'SHOTGUN SODA' },
];
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
// School run: a shot of vodka every swigGap(k) seconds (5 s for six, then slowly longer), each worth
// SWIG_BAC (rules.js).
// Every SIP_CINE-th one stops you for the full drinking cutscene (the opening scene
// already has you take a swig); the rest you take while you drive. From 0.040 that blacks you out
// (0.30) in under three minutes. Points come per metre driven, more the
// drunker you are, scored from the trace so the server can check them; dropping the
// kids off adds RUN.DROP_BONUS.
const SWIG_GAP = RUN.SWIG_GAP, SWIG_BAC = RUN.SWIG_BAC, SIP_CINE = 5;
// Crashes: your car's share of the damage from a hit, and the impact speeds (m/s
// square into the wall) that end a run on the spot: 60 mph for walls and posts, 74
// mph for trees. Health creeps back by HEAL a second once you've gone HEAL_WAIT
// seconds without a hit.
const PLAYER_HITS = 0.5, WRECK_HARD = 27, WRECK_SOFT = 33, HEAL = 0.5, HEAL_WAIT = 4;

// End-screen facts (checked against NHTSA and CDC in December 2026; the kids'
// in-game ones are in kidTalk.js). A school run draws from both lists. The "1 in 4
// children killed" one was too sad (Eric, 2026-12-04).
const KID_FACTS = [
  'Most US states add a child-endangerment charge, or a longer sentence, for a DUI with a child in the car.',
  'Of children killed riding with a drunk driver, half were not buckled up (CDC).',
];
const FACTS = [
  'Every day about 32 people in the US die in drunk-driving crashes: one every 44 minutes (NHTSA, 2024).',
  '0.08 is the legal limit in every US state except Utah, where it is 0.05.',
  'Your body clears roughly 0.015 BAC an hour. Coffee, food and cold showers do not speed it up.',
  'Even at 0.02 BAC, vision and the ability to do two things at once start to decline (NHTSA).',
];
const DUI_FACT = 'NHTSA says a first DUI can cost upwards of $10,000 in fines and legal fees, before higher insurance and time off work.';

export class Game {
  constructor({ scene, rig, hud, audio, input, world, drunkPass, afterPass, drinkPass, ui }) {
    Object.assign(this, { scene, rig, hud, audio, input, world, drunkPass, afterPass, drinkPass, ui });
    audio.cam = rig.camera; // street sounds are placed around the camera
    this.drinkView = null; // set once it's built, just after the menu shows
    this.cine = null;
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.talk = new KidTalk(hud);
    this.talk.onSay = (who) => this.player && this.player.mesh.kids && this.player.mesh.kids.speak(who);
    this.board = new Board();
    this.mode = 'menu';
    this.paused = false;
    this.time = 0;
    this.acc = 0;
    this.slowmo = 1;
    this.drunk = new Drunk();
    this.impair = new Impairment();
    this.vis = visuals(0);
    this.marker = this.makeMarker();
    this.flash = 0;
    this.flashColor = [1, 1, 1];
    this.pylonT = 0;
    this.city = new City(this);
    this.fx = new CrashFx(scene);
    this.shoot = new Shootout(this);
    // Esc lets go of the mouse on foot; if the key itself didn't reach the page, pause.
    this.input.onUnlock = () => setTimeout(() => {
      if (!this.paused && this.shoot.phase === 'foot' && (this.mode === 'sim' || this.mode === 'drive')) this.togglePause();
    }, 90);
    this.pool = { sedan: [], police: [] };
    // Two fixed lights borrowed by the nearest flashing police car (a fixed count
    // so materials never recompile).
    this.copLights = [new THREE.PointLight(0xff2030, 0, 32, 1.5), new THREE.PointLight(0x2a5cff, 0, 32, 1.5)];
    for (const l of this.copLights) this.scene.add(l);
    // The player's headlamps live in the scene all the time (a fixed light count keeps
    // shaders from recompiling) and ride on the player's car when there is one.
    this.headSpots = [0, 1].map(() => new THREE.SpotLight(0xfff0d0, 0, 110, 0.42, 0.55, 1.6));
    for (const l of this.headSpots) this.scene.add(l, l.target);
    this.startAttract();
  }

  // ------------------------------------------------------------------ setup

  clearCars(keepPlayer = false) {
    if (this.cine) this.endCine();
    this.stopSwig();
    if (this.shoot) this.shoot.reset();
    if (this.firstDay) this.firstDay.dispose();
    this.firstDay = null;
    for (const c of this.cars) {
      if (keepPlayer && c === this.player) continue;
      this.scene.remove(c.mesh.root);
      if (c.kind && this.pool[c.kind]) this.pool[c.kind].push(c);
    }
    this.cars = keepPlayer && this.player ? [this.player] : [];
    this.drivers = [];
    if (!keepPlayer) this.player = null;
    this.city.stop();
    this.blackout = false;
  }

  // Traffic and police cars, reused from a pool so the city doesn't leak meshes.
  spawnCity(kind, color) {
    let car = (this.pool[kind] || (this.pool[kind] = [])).pop();
    if (car) {
      const inp = car.input;
      inp.steer = inp.throttle = inp.brake = inp.handbrake = 0;
      car.wrecked = false;
      car.damage = 0;
      car.reverse = false;
      if (kind !== 'police') car.mesh.paint.color.setHex(color);
      car.color = hex(color);
      this.scene.add(car.mesh.root);
      this.cars.push(car);
    } else {
      car = this.spawn({ kind, color, number: 0, sponsor: '' });
      car.kind = kind;
    }
    car.lightsOn = false;
    car.isCop = kind === 'police';
    car.mmColor = car.isCop ? '#4d7dff' : '#8f99a3';
    return car;
  }

  removeCar(car) {
    const k = this.cars.indexOf(car);
    if (k >= 0) this.cars.splice(k, 1);
    this.scene.remove(car.mesh.root);
    if (car.kind) (this.pool[car.kind] || (this.pool[car.kind] = [])).push(car);
  }

  makeCar(liv) {
    const car = new Car();
    car.mesh = buildCar(liv);
    // Collision circles sized to the body.
    const S = car.mesh.spec, o = S.L / 2 - 0.98;
    car.circles = [{ o, r: 0.98 }, { o: 0, r: S.W / 2 + 0.06 }, { o: -o, r: 0.98 }];
    car.liv = liv;
    car.color = hex(liv.color);
    car.bac = 0;
    car.damage = 0;
    car.onImpact = (c, vn, before, other, k, hit) => this.impact(c, vn, before, other, k, hit);
    return car;
  }

  spawn(liv) {
    const car = this.makeCar(liv);
    this.scene.add(car.mesh.root);
    this.cars.push(car);
    return car;
  }

  // While the menu is up: build one of each city car into the pool and compile their
  // shaders (lit as the main scene is), then the rest of the city's, so starting a
  // drive doesn't stall. Runs in the background after the menu's first frame.
  prewarm(renderer, target) {
    const temp = new THREE.Scene();
    const made = [];
    for (const kind of ['sedan', 'hatch', 'suv', 'pickup', 'taxi', 'police']) {
      const car = this.makeCar({ kind, color: 0x8a8f96, number: 0, sponsor: '' });
      car.kind = kind;
      temp.add(car.mesh.root);
      made.push(car);
    }
    const cam = this.rig.camera;
    // Compile as the composer draws: into a render target (no tone mapping, linear
    // output), or the programs won't match and get built again on first use.
    const compile = (scene, lights, camera = cam) => {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      const p = renderer.compileAsync ? renderer.compileAsync(scene, camera, lights) : Promise.resolve(renderer.compile(scene, camera, lights));
      renderer.setRenderTarget(prev);
      return p;
    };
    const pool = () => {
      for (const car of made) {
        temp.remove(car.mesh.root);
        (this.pool[car.kind] || (this.pool[car.kind] = [])).push(car);
      }
    };
    compile(temp, this.scene)
      .then(() => compile(this.scene))
      .then(() => this.drinkView && compile(this.drinkView.scene, null, this.drinkView.camera))
      .catch(() => {})
      .then(pool);
  }

  gridCars(withPlayer) {
    const grid = [[-14, -3.5], [-14, 3.5], [-26, -3.5], [-26, 3.5], [-38, -3.5], [-38, 3.5]];
    const p = {};
    LIVERIES.forEach((liv, i) => {
      if (liv.player && !withPlayer) return;
      const car = this.spawn(liv);
      T.pointAt(T.LAP + grid[i][0], grid[i][1], p);
      car.place(p.x, p.z, Math.atan2(p.tx, p.tz));
      car.race = { lap: 0, lastS: null, laps: RACE.laps, finished: false, finishT: 0, lapStart: 0, best: Infinity, last: Infinity, pos: i + 1, out: false };
      if (liv.player) this.player = car;
      else this.drivers.push(new RaceDriver(car, i));
    });
  }

  // Menu backdrop: your car outside the house with the kids in the back, the camera
  // drifting past it.
  startAttract() {
    this.world.setTime('morning');
    this.clearCars();
    const car = this.spawn({ kind: 'sedan', color: 0x7a1820, number: 0, sponsor: '', kids: true });
    car.place(HOME_START.x, HOME_START.z, HOME_START.yaw);
    car.input.handbrake = 1;
    if (this.intro) this.intro.dispose();
    this.intro = null;
    this.mode = 'menu';
    this.menuCam = 0;
    this.hud.show(false);
    this.hud.setSimMode(false);
    this.hud.setLimit(false);
    this.hud.police(null);
    this.audio.setSiren(0);
    clearTimeout(this.goTimer);
    this.hud.countdown('');
    this.marker.visible = false;
    this.drunk.reset(0);
  }

  startRace() {
    this.world.setTime('night');
    this.world.buildSpeedway();
    this.audio.init();
    this.clearCars();
    this.gridCars(true);
    this.drunk.reset(0);
    this.impair.reset();
    this.mode = 'countdown';
    this.count = 4.2;
    this.lastBeep = 5;
    this.raceT = 0;
    this.hud.show(true);
    this.hud.setRaceMode(true);
    this.hud.setSimMode(false);
    this.hud.setLimit(false);
    this.hud.police(null);
    this.hud.setObjective('');
    this.marker.visible = false;
    this.rig.apply(this.player);
    this.ui.hideAll();
    this.hud.message('RACE NIGHT', `${RACE.laps} laps. One shot every lap.`, 3);
    this.dnfReason = null;
  }

  // From the stadium after the race, or from the bar with N drinks.
  startDrive({ from, bac }) {
    this.audio.init();
    if (from === 'stadium' && this.player) {
      this.clearCars(true);
      const p = this.player;
      p.place(OVAL.cx - 4, OVAL.cz - OVAL.R - OVAL.W - 14, Math.PI);
      p.race = null;
      this.drunk.target = Math.max(this.drunk.target, bac);
    } else {
      this.clearCars();
      const p = this.spawn(LIVERIES[3]);
      p.place(SCHOOL.x, SCHOOL.z, Math.PI);
      this.player = p;
      this.drunk.reset(bac);
    }
    this.goal = HOME;
    this.marker.position.set(HOME.x, 0, HOME.z);
    this.impair.reset();
    this.city.start({ traffic: 22, cops: 2 });
    this.mode = 'drive';
    this.driveT = 0;
    this.driveFrom = from;
    this.hud.show(true);
    this.hud.setRaceMode(false);
    this.hud.setSimMode(false);
    this.hud.setLimit(true);
    this.hud.setObjective('Get home');
    this.marker.visible = true;
    this.rig.apply(this.player);
    this.ui.hideAll();
    clearTimeout(this.goTimer);
    this.hud.countdown('');
    const b = this.drunk.target;
    this.hud.message('GET HOME', b >= 0.08 ? `BAC ${b.toFixed(3)}. That's over the legal limit.` : `BAC ${b.toFixed(3)}.`, 3.5, b >= 0.08 ? 'bad' : '');
  }

  // The main mode: the school run. Mia and Leo in the back, a bottle of vodka in the
  // cup holder, a shot every few seconds; stop in the school's drop-off lane.
  startSim() {
    this.world.setTime('morning');
    this.audio.init();
    this.clearCars();
    const p = this.spawn({ kind: 'sedan', color: 0x7a1820, player: true, number: 0, sponsor: '', kids: true });
    p.place(HOME_START.x, HOME_START.z, HOME_START.yaw);
    this.player = p;
    this.drunk.reset(RUN.START_BAC);
    this.drunk.shots = 2;
    this.impair.reset();
    this.city.start({ traffic: 24, cops: 3 });
    this.dumbCop = this.city.spawnDumb(DUMB_COP.x, DUMB_COP.z, DUMB_COP.yaw);
    this.mode = 'intro';
    this.driveFrom = 'sim';
    this.simT = 0;
    this.simDist = 0;
    this.drinkGap = SWIG_GAP;
    this.nextDrink = SWIG_GAP;
    this.swigs = 0;
    this.bottle = 1;
    this.score = 0;
    this.level = 1;
    this.fastT = 0;
    this.talk.reset();
    this.goal = SCHOOL;
    this.marker.position.set(SCHOOL.x, 0, SCHOOL.z);
    if (this.drinkView) this.drinkView.setLevel(1);
    this.blackout = false;
    this.slowmo = 1;
    this.hud.setRaceMode(false);
    this.hud.setSimMode(true);
    this.hud.setLimit(true);
    this.hud.setObjective('Drop the kids at school');
    this.marker.visible = true;
    this.rig.apply(this.player);
    this.ui.hideAll();
    clearTimeout(this.goTimer);
    this.hud.countdown('');
    // The opening scene: the kids and you come out of the house and get in. The run
    // (and its clock) starts when it ends or is skipped.
    this.intro = new Intro(this, p);
  }

  beginSim() {
    const p = this.player;
    this.intro = null;
    this.mode = 'sim';
    // The trace: where the car is every RUN.SAMPLE seconds, in whole decimetres.
    this.trace = [toDm(p.x), toDm(p.z)];
    this.traceN = 1;
    this.nextSample = RUN.SAMPLE;
    this.board.startRun();
    // They saw that.
    this.talk.mood = 1;
    this.talk.moodT = 8;
    this.talk.cool = 3;
    this.hud.show(true);
    this.hud.message('SCHOOL RUN', `Get Mia and Leo to Maple Street Preschool and stop in the yellow drop-off lane. A shot of vodka every ${SWIG_GAP} seconds at first, then a little further apart.`, 4.5, 'amber');
    setTimeout(() => this.mode === 'sim' && this.talk.say('start'), 4800);
  }

  updateSim(dt) {
    const p = this.player;
    this.simT += dt;
    this.simDist += p.speed * dt;
    if (!this.shoot.active) this.nextDrink -= dt;
    if (this.nextDrink <= 0) {
      this.sip(); // sets drinkGap to the gap before the next one
      this.nextDrink += this.drinkGap;
    }
    if (this.drunk.bac >= 0.3) this.passOut();
    // More patrols the longer you stay out: 3 to start, one more every 45 s, up to 6.
    this.city.nCops = Math.min(6, 3 + Math.floor(this.simT / 45));
    // Trace and points: a sample every RUN.SAMPLE seconds, scored as the server will.
    while (this.simT >= this.nextSample) {
      this.addSample(p.x, p.z, (this.traceN - 0.5) * RUN.SAMPLE);
      this.nextSample += RUN.SAMPLE;
    }
    const lo = levelAt(this.level), hi = levelAt(this.level + 1);
    this.hud.sim({ t: this.simT, bottle: this.bottle, next: this.nextDrink, score: this.score, level: this.level, prog: (this.score - lo) / (hi - lo), shots: this.swigs });
    const dist = this.pointGoal(p);
    this.updateKids(dt, dist);
    // The cop parked across from the house, still half asleep.
    const dc = this.dumbCop;
    if (dc && dc.idle && dc.vis && dc.dist < 45) this.talk.pair('dumb');
    if (inDropoff(p.x, p.z) && p.speed < 3 && this.mode === 'sim') this.dropOff();
  }

  addSample(x, z, tMid) {
    const T = this.trace, n = T.length;
    const X = toDm(x), Z = toDm(z);
    this.score += stepPoints(T[n - 2] / 10, T[n - 1] / 10, X / 10, Z / 10, tMid);
    T.push(X, Z);
    this.traceN++;
    while (this.score >= levelAt(this.level + 1)) {
      this.level++;
      this.hud.levelUp(this.level);
      this.audio.chime();
    }
  }

  // Stopped in the drop-off lane: the last trace point is here, now.
  dropOff() {
    const p = this.player;
    const n = this.traceN + 1;
    this.addSample(p.x, p.z, stepMid(n - 1, n, this.simT));
    this.runDur = this.simT;
    // The first-day-of-school photo, then the end card (firstDay.js). Not with you out
    // of the car.
    if (this.shoot.active || !p.mesh.kids) return this.end('school');
    this.stopSwig();
    this.mode = 'photo';
    this.hud.show(false);
    this.hud.fact('');
    this.hud.kidLine('', '', '');
    this.firstDay = new FirstDay(this);
  }

  // The shutter went: the photo is on the end card.
  photoTaken(url) {
    this.photo = url;
    this.audio.shutter();
    this.end('school');
  }

  // Their lines and faces: worried once you're over the limit, scared past 0.20.
  updateKids(dt, dist) {
    const p = this.player, b = this.drunk.bac;
    if (p.speed > 22) this.fastT += dt;
    else this.fastT = Math.max(0, this.fastT - dt * 2);
    if (this.fastT > 1.5 && this.talk.say('fast')) this.fastT = -8;
    if (b > 0.12) this.talk.say('drunk', { once: true });
    if (dist < 95) this.talk.say('near', { once: true });
    const mood = this.talk.update(dt, b > 0.2 ? 2 : b > 0.09 ? 1 : 0);
    if (p.mesh.kids) p.mesh.kids.setMood(mood);
  }

  // A shot of vodka. Every SIP_CINE-th one zooms in on the bottle and stops the clock
  // for the full drink; the rest are a swig while you keep driving: your arm brings
  // the bottle up, two gulps, a breath out (startSwig).
  sip() {
    const from = this.drunk.target;
    this.drunk.drink(SWIG_BAC);
    this.swigs++;
    this.drinkGap = swigGap(this.swigs + 1);
    this.bottle = Math.max(0.04, 1 - this.swigs * 0.032);
    const est = this.drunk.target;
    const n = this.swigs;
    if (n % SIP_CINE === 0) {
      const line = est >= 0.25 ? 'You can barely keep your eyes open.' : est >= 0.15 ? 'The road is starting to swim.' : est >= 0.08 ? "You're over the legal limit." : n === 1 ? 'For the road.' : 'Just one more.';
      if (this.drinkView) this.drinkView.setLevel(this.bottle + 0.032);
      if (this.startDrink('bottle', from, est, `SHOT #${n} · VODKA`, line, est >= 0.08 ? 'bad' : 'amber')) return;
    }
    // Every so often one of the kids begs him to stop and the other says a fact.
    if (this.mode === 'sim' && !this.talk.fact(this.drunk.bac) && (n === 2 || Math.random() < 0.35)) this.talk.say('swig');
    this.hud.swigPop(`SHOT #${n} · VODKA`, `+${SWIG_BAC.toFixed(3)} BAC`, est >= 0.08);
    if (this.startSwig()) return;
    this.audio.glug(0, 0.9 + Math.random() * 0.2);
    this.hud.flash('rgba(255,170,40,0.45)');
    this.rig.kick(0.25);
  }

  startSwig() {
    if (!this.drinkView || !this.player || this.cine) return false;
    this.drinkView.setLevel(this.bottle + 0.032);
    this.swig = { t: 0, glug: 0, breathed: false };
    this.drinkPass.enabled = true;
    return true;
  }

  stopSwig() {
    if (!this.swig) return;
    this.swig = null;
    if (this.drinkView) this.drinkView.hide();
    if (!this.cine) this.drinkPass.enabled = false;
  }

  // Runs after the camera is placed. Returns how far the head tips back.
  updateSwig(dt) {
    const w = this.swig, D = DRINKS.swig;
    w.t += dt;
    if (w.t >= D.end) {
      this.drinkView.setLevel(this.bottle);
      this.stopSwig();
      return 0;
    }
    const head = this.drinkView.pose('swig', w.t);
    while (w.glug < D.glugs.length && w.t >= D.glugs[w.glug]) {
      this.audio.glug(0, 0.9 + Math.random() * 0.2);
      this.hit = Math.min(1, (this.hit || 0) + 0.6);
      if (w.glug === 0) this.rig.kick(0.35);
      w.glug++;
    }
    if (!w.breathed && w.t >= D.exhale) {
      w.breathed = true;
      this.audio.exhale();
    }
    return head;
  }

  passOut() {
    if (this.blackout) return;
    this.blackout = true;
    this.crashSpeed = this.player.speed;
    this.pendingEnd = 'passout';
    this.endTimer = 3.2;
    this.mode = 'wrecking';
    this.hud.message('', '', 0.1);
  }

  // Called by the city's police logic.
  policeEvent(type, info) {
    const live = this.mode === 'sim' || this.mode === 'drive';
    if (type === 'pursuit') {
      // Out of the car, units are coming for you rather than pulling you over.
      const foot = this.shoot.active;
      if (this.mode === 'sim' && !foot) setTimeout(() => this.mode === 'sim' && !this.shoot.active && this.talk.say('police', { force: true }), 1800);
      this.hud.message('POLICE', foot ? `${info.why}. Units responding.` : `${info.why}. Pull over: stop the car.`, 3.4, 'police');
      this.audio.beep(980, 0.12);
    } else if (type === 'level') {
      const t = info.level === 2 ? ['BACKUP CALLED', 'A second unit joins the chase.'] : info.level === 3 ? ['MORE UNITS', "They're trying to box you in."] : ['EVERY UNIT', 'Half the city is after you now.'];
      this.hud.message(t[0], t[1], 2.8, 'police');
    } else if (type === 'escaped') {
      this.hud.message('YOU LOST THEM', 'For now. They know what your car looks like.', 3.2, 'amber');
    } else if (type === 'warning') {
      this.hud.message('PULLED OVER', `You blew ${info.bac.toFixed(3)}, under 0.08. The officer lets you go with a warning.`, 4.2, 'amber');
    } else if ((type === 'arrest' || type === 'busted') && live) {
      this.arrestInfo = info;
      this.arrestBac = this.drunk.bac;
      this.crashSpeed = 0;
      this.pendingEnd = type;
      this.endTimer = 2.8;
      this.mode = 'wrecking';
      this.hud.message(type === 'arrest' ? 'BREATHALYZER' : 'BUSTED', type === 'arrest' ? `You blew ${this.drunk.bac.toFixed(3)}. Step out of the car.` : 'Units box you in. Hands where we can see them.', 2.8, 'police');
      this.hud.flash('rgba(60,90,255,0.45)');
    }
  }

  makeMarker() {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 60, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.4), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 30;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.4, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.5), side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(beam, ring);
    g.position.set(SCHOOL.x, 0, SCHOOL.z);
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  // ------------------------------------------------------------------ events

  // k < 1 for soft things (trees): less damage, and only a very fast hit wrecks outright.
  // Your own car takes PLAYER_HITS of the damage an AI car would: a ram into a wall
  // at 40 mph costs about a fifth of its health and 30 mph about a tenth, a scrape
  // barely counts, and hitting something solid at WRECK_HARD (60 mph) ends the run.
  impact(car, vn, before, other, k = 1, hit = null) {
    const sev = Math.max(0, vn - 2.5);
    const dmg = Math.pow(sev, 1.35) * 1.15 * (other ? 0.7 : 1) * k * (car === this.player ? PLAYER_HITS : 1);
    car.damage = Math.min(100, car.damage + dmg);
    // Sparks, glass, dust and flying parts where it hit (near the player only), a
    // jolt through the body, and a dent in your own car.
    const near = this.player || this.cars[0];
    if (hit && (!near || (hit.x - near.x) ** 2 + (hit.z - near.z) ** 2 < 140 * 140)) {
      this.fx.hit(car, vn, hit, { soft: k < 1, other });
      const cs = Math.cos(car.yaw), sn = Math.sin(car.yaw);
      const lnx = hit.nx * cs - hit.nz * sn, lnz = hit.nx * sn + hit.nz * cs;
      const kick = Math.min(1.4, vn * 0.05) * (k < 1 ? 0.6 : 1);
      car.joltPv = (car.joltPv || 0) - lnz * kick; // hit in front: the nose dips
      car.joltRv = (car.joltRv || 0) + lnx * kick; // hit on the side: it rocks away
      if (car === this.player && vn > 3) dent(car, hit, vn * (k < 1 ? 0.6 : 1));
    }
    if (car === this.player) {
      if (vn > 2) this.hitT = this.time;
      this.audio.crash(Math.min(1, vn / 20));
      this.rig.kick(Math.min(1.2, vn / 14));
      if (vn > 6) this.hud.flash(`rgba(255,255,255,${Math.min(0.85, vn / 30)})`);
      const live = this.mode === 'race' || this.mode === 'drive' || this.mode === 'sim';
      if (this.mode === 'sim' && vn > 5) this.talk.say(k < 1 ? 'tree' : 'hit', { force: vn > 9 });
      if (live && this.city.active) other ? this.city.onPlayerHit(other, vn) : this.city.onPlayerStatic(vn);
      if (live && !other && vn > (k < 1 ? WRECK_SOFT : WRECK_HARD)) this.wreck(before, 'impact');
      else if (live && car.damage >= 100) this.wreck(before, 'damage');
    } else if (!car.wrecked && car.damage >= 100) {
      car.wrecked = true;
      if (car.race) car.race.out = true;
      if (this.mode === 'race') {
        const p = T.project(car.x, car.z);
        this.hud.message(`#${car.liv.number} WRECKS`, `${car.liv.sponsor} is out in ${T.sectionName(p.s)}.`, 2.5);
      }
    }
  }

  wreck(speedBefore, why) {
    const p = this.player;
    if (p.wrecked) return;
    p.wrecked = true;
    this.crashSpeed = speedBefore;
    this.crashWhy = why;
    this.slowmo = 0.3;
    this.audio.crash(1);
    this.hud.flash('rgba(255,255,255,0.95)');
    this.endTimer = 1.6;
    this.pendingEnd = this.mode === 'race' ? 'dnf' : 'crash';
    this.mode = 'wrecking';
  }

  takeShot(car) {
    car.bac = (car.bac || 0) + RACE.shot;
    if (car !== this.player) return;
    const from = this.drunk.target;
    this.drunk.drink(RACE.shot);
    const n = this.drunk.shots;
    const est = this.drunk.target;
    this.audio.clink();
    if (this.startDrink('shot', from, est, `SHOT #${n}`, est >= 0.08 ? 'Past the legal limit.' : 'One per lap.', est >= 0.08 ? 'bad' : 'amber')) return;
    this.hud.flash('rgba(255,170,40,0.55)');
    this.rig.kick(0.3);
    const note = est >= 0.08 ? `BAC heading to ${est.toFixed(3)}. Past the legal limit.` : `BAC heading to ${est.toFixed(3)}.`;
    this.hud.message(`SHOT #${n}`, note, 2.6, est >= 0.08 ? 'bad' : 'amber');
  }

  // ------------------------------------------------------------------ drink cutscene
  // Every drink stops the clock: the camera swoops in over your shoulder to your eyes,
  // you drink in first person, then it swoops back out and the game carries on.
  startDrink(kind, from, to, title, sub, tone) {
    if (!this.drinkView || !this.player || this.cine) return false;
    this.stopSwig();
    const cam = this.rig.camera;
    const inside = this.rig.mode === 'cockpit';
    const c = (this.cine = {
      kind, from, to, t: 0, inside,
      in: inside ? 0.3 : 0.95,
      drink: DRINKS[kind].end,
      out: inside ? 0.25 : 0.8,
      p0: cam.position.clone(),
      q0: cam.quaternion.clone(),
      fov0: cam.fov,
      glug: 0,
      breathed: false,
    });
    c.total = c.in + c.drink + c.out;
    this.hud.show(false);
    this.ui.showCine({ title, sub, tone, from, to });
    this.audio.duck(true);
    this.drinkPass.enabled = true;
    return true;
  }

  endCine() {
    const c = this.cine;
    this.cine = null;
    this.drinkView.hide();
    this.drinkPass.enabled = false;
    this.ui.hideCine();
    this.audio.duck(false);
    if (this.player) {
      setCockpitView(this.player.mesh, this.rig.mode === 'cockpit');
      if (c && this.mode !== 'menu' && this.mode !== 'ended') this.hud.show(true);
    }
  }

  updateCine(dt) {
    const c = this.cine, car = this.player, rig = this.rig, cam = rig.camera, inp = this.input;
    if (!car) return this.endCine();
    // Click, Enter or Space skips to the swoop back out.
    if (c.t > 0.25 && c.t < c.in + c.drink && (inp.hit('Enter') || inp.hit('Space') || inp.look.clicked)) c.t = c.in + c.drink;
    c.t += dt;
    if (c.t >= c.total) return this.endCine();
    const D = DRINKS[c.kind];
    const m = car.mesh;
    m.body.updateWorldMatrix(true, false);
    const eye = CINE.eye.copy(EYE).applyMatrix4(m.body.matrixWorld);
    const fwd = m.body.getWorldQuaternion(CINE.fwd).multiply(CINE.flip);
    // Over the driver's shoulder, outside the car: the swoop passes through here.
    const over = CINE.over.set(EYE.x - 0.15, EYE.y + 0.95, EYE.z - 2.6).applyMatrix4(m.body.matrixWorld);
    const s = c.t - c.in;
    const t = this.time + c.t;
    const sway = this.vis.sway;
    const head = (pitch, yaw = 0, roll = 0) =>
      cam.quaternion.copy(fwd).multiply(CINE.q.setFromEuler(CINE.e.set(pitch - 0.03 + Math.sin(t * 0.53) * 0.03 * sway, yaw + Math.sin(t * 0.41 + 1) * 0.04 * sway, roll + Math.sin(t * 0.67) * 0.05 * sway)));

    if (s < 0) {
      // Swoop in.
      const u = ease(c.t / c.in);
      if (c.inside) cam.position.copy(eye);
      else cam.position.copy(bez(CINE.p, c.p0, over, eye, u));
      setCockpitView(m, c.inside || u > 0.8);
      head(0);
      CINE.qr.copy(cam.quaternion);
      cam.quaternion.copy(c.q0).slerp(CINE.qr, ease(c.t / (c.in * 0.85)));
      cam.fov = c.fov0 + (70 - c.fov0) * u;
      this.drinkView.hide();
    } else if (s <= c.drink) {
      // First person: drink.
      cam.position.copy(eye);
      const tip = this.drinkView.pose(c.kind, s);
      head(tip, tip * 0.06, -tip * 0.1);
      cam.fov = 70;
      setCockpitView(m, true);
      while (c.glug < D.glugs.length && s >= D.glugs[c.glug]) {
        this.audio.glug(0, c.kind === 'shot' ? 1.3 : 0.9 + Math.random() * 0.2);
        this.hit = Math.min(1, (this.hit || 0) + 0.4);
        c.glug++;
      }
      if (!c.breathed && s >= D.exhale) {
        c.breathed = true;
        this.audio.exhale();
        if (c.kind === 'bottle') this.drinkView.setLevel(this.bottle);
      }
      // The caption's BAC climbs while you swallow.
      const g0 = D.glugs[0], g1 = D.glugs[D.glugs.length - 1] + 0.2;
      this.ui.cineBac(c.from + (c.to - c.from) * ease((s - g0) / (g1 - g0)));
    } else {
      // Swoop back out to where the camera normally sits.
      const u = ease((s - c.drink) / c.out);
      this.drinkView.hide();
      this.ui.cineBac(c.to);
      head(0);
      if (c.inside) {
        cam.position.copy(eye);
      } else {
        CINE.qr.copy(cam.quaternion);
        rig.orbitPose(car, rig.pos, CINE.rest, CINE.look);
        const py = car.visY + 1.3, k = rig.reach;
        CINE.rest.set(car.x + (CINE.rest.x - car.x) * k, py + (CINE.rest.y - py) * k, car.z + (CINE.rest.z - car.z) * k);
        cam.position.copy(bez(CINE.p, eye, over, CINE.rest, u));
        const restQ = CINE.q.setFromRotationMatrix(CINE.m.lookAt(CINE.rest, CINE.look, TMP.up));
        cam.quaternion.copy(CINE.qr).slerp(restQ, u);
        setCockpitView(m, u < 0.22);
        cam.fov = 70 + (c.fov0 - 70) * u;
      }
    }
    cam.updateProjectionMatrix();
    this.world.followShadow(car.x, 0, car.z);
    this.applyDrunkFx(dt, this.drunk.bac, false);
    this.drunkPass.uniforms.uTime.value = t;
  }

  // ------------------------------------------------------------------ frame

  update(dt) {
    const inp = this.input;
    inp.update(dt);
    if (inp.hit('Escape') && this.mode !== 'menu' && this.mode !== 'ended' && this.mode !== 'photo') this.togglePause();
    if (inp.hit('KeyM')) {
      this.audio.setMuted(!this.audio.muted);
      this.ui.setMuted(this.audio.muted);
    }
    if (this.player && !this.cine && !this.shoot.active && inp.hit('KeyC')) this.rig.cycle(this.player);
    if (this.paused) {
      inp.endFrame();
      return;
    }
    if (this.cine) {
      this.updateCine(dt);
      inp.endFrame();
      return;
    }
    if (this.player && this.mode !== 'menu' && !this.shoot.active) this.rig.look(dt, inp.look);
    if (inp.hit('KeyR') && this.player && !this.shoot.active && (this.mode === 'race' || this.mode === 'drive' || this.mode === 'sim')) {
      // Reset puts you back on the road, even in a chase (the police stay on you),
      // at most once every 3 seconds.
      if (this.time - (this.resetT ?? -99) < 3) this.hud.message('RESET', 'One moment.', 0.8);
      else {
        this.resetT = this.time;
        this.resetPlayer();
        if (this.city.heat.level > 0) this.hud.message('RESET', 'The police are still on you.', 1.6, 'police');
      }
    }

    const sdt = dt * this.slowmo;
    this.time += sdt;
    this.drunk.update(sdt);
    if (this.mode === 'race') this.raceT += sdt;

    // Player controls through the impairment filter.
    let proc = null;
    if (this.player) {
      // Full lock at speed asks far more grip than the tyres have and snaps the car
      // round. Scale the steering so full left or right is about the grip limit at
      // any speed: the car carves instead of spinning.
      const P = this.player, st = inp.state, u = Math.abs(P.u || 0);
      const lim = Math.max(0.3, Math.min(1, (9.5 * P.wb) / (Math.max(1, u * u) * P.maxSteerAt(u))));
      const raw = this.rawIn || (this.rawIn = {});
      Object.assign(raw, st);
      raw.steer = st.steer * lim;
      proc = this.impair.process(raw, sdt, this.drunk.bac);
      const pi = this.player.input;
      if (this.mode === 'countdown' || this.mode === 'intro' || this.shoot.active) {
        pi.throttle = 0; pi.brake = 0; pi.steer = 0; pi.handbrake = 1;
      } else if (this.mode === 'race' || this.mode === 'drive' || this.mode === 'sim') {
        Object.assign(pi, proc);
        // F to get out while moving: stand on the brake first (in reverse the gas pedal
        // brakes), and shootout.js lets you out once it's slow.
        if (this.shoot.bail) {
          if (P.reverse) { pi.throttle = 1; pi.brake = 0; } else { pi.throttle = 0; pi.brake = 1; }
        }
        // A badly damaged car limps: under half health it loses power and pulls to
        // one side, and under a fifth the engine misfires. Health creeps back while
        // you drive without hitting anything.
        const hp = 100 - P.damage;
        if (hp < 50) {
          const bad = (50 - hp) / 50;
          pi.throttle *= 1 - 0.35 * bad;
          if (!P.pull) P.pull = Math.random() < 0.5 ? -1 : 1;
          pi.steer += P.pull * 0.05 * bad * Math.min(1, u / 8);
          if (hp < 20 && Math.sin(this.time * 7.3) + Math.sin(this.time * 3.1) > 1.3) pi.throttle *= 0.15;
        }
        if (!P.wrecked && P.damage > 0 && this.time - (this.hitT ?? -99) > HEAL_WAIT) P.damage = Math.max(0, P.damage - HEAL * sdt);
      } else if (this.blackout) {
        // Passed out: foot off, hands slack, the car rolls on.
        pi.throttle = 0; pi.brake = 0; pi.handbrake = 0; pi.steer = pi.steer * 0.98 + 0.002;
      } else if (this.mode === 'wrecking' || this.mode === 'ended' || this.mode === 'choice' || this.mode === 'photo') {
        pi.throttle = 0; pi.brake = 0; pi.steer = 0; pi.handbrake = 1;
      }
    }
    const hold = this.mode === 'countdown';
    for (const d of this.drivers) d.update(sdt, this.time, this.cars, hold);
    if (this.city.active) this.city.update(sdt, this.time, (this.mode === 'sim' || this.mode === 'drive') && !this.shoot.active);
    this.world.signals.update(this.time);

    this.acc += sdt;
    let n = 0;
    while (this.acc >= STEP && n < 20) {
      for (const c of this.cars) c.step(STEP);
      collideCars(this.cars);
      this.acc -= STEP;
      n++;
    }
    if (n === 20) this.acc = 0;

    if (this.mode === 'countdown') this.updateCountdown(dt);
    if (this.mode === 'race' || this.mode === 'choice' || (this.mode === 'wrecking' && this.pendingEnd === 'dnf') || (this.mode === 'ended' && this.cars.length > 1)) this.updateRace();
    if (this.mode === 'drive') this.updateDrive(sdt);
    if (this.mode === 'sim') this.updateSim(sdt);
    if (this.mode === 'wrecking') {
      this.endTimer -= dt;
      this.slowmo += (1 - this.slowmo) * dt * 0.6;
      if (this.endTimer <= 0) this.end(this.pendingEnd);
    }
    if (this.mode === 'finishing') {
      this.updateRace();
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.showChoice();
    }

    // The street: far-off traffic and, by day, birds while you're out in the city,
    // dull through the glass from the driver's seat.
    const street = this.city.active && (this.mode === 'intro' || this.mode === 'sim' || this.mode === 'drive' || this.mode === 'wrecking' || this.mode === 'photo');
    this.audio.ambience(dt, street ? 1 : 0, this.world.time === 'morning');
    this.audio.setInside(this.mode === 'intro' ? (this.intro && this.intro.inside ? 1 : 0) : this.mode !== 'photo' && this.player && !this.shoot.active && this.rig.mode === 'cockpit' ? 1 : 0);

    this.shoot.update(sdt);
    this.syncMeshes(sdt);
    this.fx.update(sdt, this.cars, this.player || this.cars[0]);
    if (this.mode === 'intro' && this.intro) this.intro.update(dt);
    else if (this.mode === 'photo' && this.firstDay) this.firstDay.update(dt);
    else this.updateView(dt, proc);
    inp.endFrame();
  }

  updateCountdown(dt) {
    this.count -= dt;
    const c = Math.ceil(this.count - 1);
    if (c !== this.lastBeep && this.count < 4) {
      this.lastBeep = c;
      if (c >= 1 && c <= 3) {
        this.hud.countdown(String(c));
        this.audio.beep(440);
      }
    }
    if (this.count <= 1) {
      this.hud.countdown('GO');
      this.audio.beep(880, 0.4);
      this.mode = 'race';
      this.raceT = 0;
      for (const c of this.cars) c.race.lapStart = 0;
      this.takeShot(this.player);
      for (const d of this.drivers) this.takeShot(d.car);
      this.hud.message('PRE-RACE SHOT', 'Green flag. Drink up, drive safe.', 2.4, 'amber');
      clearTimeout(this.goTimer);
      this.goTimer = setTimeout(() => this.hud.countdown(''), 900);
    }
  }

  updateRace() {
    const pr = {};
    for (const c of this.cars) {
      const st = c.race;
      if (!st) continue;
      T.project(c.x, c.z, pr);
      if (st.lastS !== null) {
        const fwd = st.lastS > T.LAP - 60 && pr.s < 60 && pr.pz > 0;
        const back = st.lastS < 60 && pr.s > T.LAP - 60 && pr.pz > 0;
        if (fwd) this.lapDone(c);
        else if (back) st.lap--;
      }
      st.lastS = pr.s;
      st.progress = st.finished ? 1e9 - st.finishT : (st.lap - 1) * T.LAP + pr.s;
      if (st.out) st.progress -= 1e6;
    }
    const ranked = this.cars.filter((c) => c.race).sort((a, b) => b.race.progress - a.race.progress);
    ranked.forEach((c, i) => (c.race.pos = i + 1));
    if (this.player && this.player.race && this.mode !== 'menu') {
      const lead = ranked[0];
      const tower = ranked.map((c) => ({
        number: c.liv.number,
        name: c.liv.sponsor,
        color: c.color,
        player: c === this.player,
        out: c.race.out,
        gap: c === lead ? 'LEADER' : c.race.finished ? 'FIN' : `+${Math.max(0, (lead.race.progress - c.race.progress) / Math.max(20, c.speed || 20)).toFixed(1)}`,
      }));
      const st = this.player.race;
      this.hud.race(st, ranked.length, this.raceT - st.lapStart, tower);
    }
    this.pylonT -= 1 / 60;
    if (this.pylonT <= 0) {
      this.pylonT = 0.5;
      this.drawPylon(ranked);
    }
  }

  lapDone(c) {
    const st = c.race;
    if (st.finished) return;
    st.lap++;
    if (st.lap === 1) {
      st.lapStart = this.raceT;
      return;
    }
    const lt = this.raceT - st.lapStart;
    st.last = lt;
    st.best = Math.min(st.best, lt);
    st.lapStart = this.raceT;
    if (st.lap - 1 >= st.laps) {
      st.finished = true;
      st.finishT = this.raceT;
      if (c === this.player && this.mode === 'race') this.finishRace();
      else if (this.drivers.find((d) => d.car === c)) this.drivers.find((d) => d.car === c).cooldown = true;
      return;
    }
    if (this.mode === 'race' || c !== this.player) this.takeShot(c);
    if (c === this.player && st.lap === st.laps) setTimeout(() => this.hud.message('FINAL LAP', `Lap time ${fmt(lt)}`, 2.2), 2700);
  }

  finishRace() {
    const st = this.player.race;
    this.mode = 'finishing';
    this.endTimer = 2.5;
    this.hud.countdown('');
    this.hud.message('CHECKERED FLAG', `You finished P${st.pos}.`, 3);
    const auto = new RaceDriver(this.player, 3, { cooldown: true });
    this.drivers.push(auto);
  }

  showChoice() {
    this.mode = 'choice';
    const st = this.player.race;
    const b = this.drunk.target;
    this.ui.showChoice({
      pos: st.pos,
      of: this.cars.filter((c) => c.race).length,
      best: fmt(st.best),
      shots: this.drunk.shots,
      bac: b,
    });
  }

  updateDrive(dt) {
    const p = this.player;
    this.driveT += dt;
    const dist = this.pointGoal(p);
    if (dist < 9 && p.speed < 4) this.end('home');
  }

  // Aim the objective arrow at the goal (school, or home after race night) and say
  // how far it is.
  pointGoal(p) {
    const G = this.goal || HOME, school = G === SCHOOL;
    const dx = G.x - p.x, dz = G.z - p.z;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz) - p.yaw;
    this.hud.objectiveArrow(-ang, dist);
    const far = dist > 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m';
    if (school) this.hud.setObjective(dist < 40 ? 'Stop in the yellow drop-off lane' : `Drop the kids at school · ${far}`);
    else this.hud.setObjective(dist < 25 ? 'Home · pull up and stop' : `Get home · ${far}`);
    return dist;
  }

  resetPlayer() {
    const p = this.player;
    if (p.wrecked) return;
    if (p.race) {
      const pr = T.project(p.x, p.z);
      const q = T.pointAt(pr.s, Math.max(-6, Math.min(6, pr.off)));
      p.place(q.x, q.z, Math.atan2(q.tx, q.tz));
      p.race.lastS = null;
    } else {
      // Snap onto the nearest road lane, facing along it.
      const P = 78, snap = (v) => Math.max(-234, Math.min(234, Math.round(v / P) * P));
      const nx = snap(p.x), nz = snap(p.z);
      if (Math.abs(p.x - nx) < Math.abs(p.z - nz) || !onRoad(p.z)) p.place(nx + (Math.cos(p.yaw) < 0 ? 1.75 : -1.75), p.z, Math.cos(p.yaw) < 0 ? Math.PI : 0);
      else p.place(p.x, nz + (Math.sin(p.yaw) > 0 ? -1.75 : 1.75), Math.sin(p.yaw) > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
    p.damage = Math.min(99, p.damage + 5);
    this.hud.message('RESET', '+5 damage', 1.2);
  }

  end(kind) {
    const p = this.player;
    this.stopSwig();
    this.mode = 'ended';
    this.audio.silenceCar();
    if (kind === 'arrest' || kind === 'busted' || kind === 'surrender') this.audio.cuffs();
    const b = this.drunk.bac, peak = this.drunk.peak;
    const mph = Math.round((this.crashSpeed || 0) * MPH);
    const delay = (2.0 * peak).toFixed(2);
    let d;
    const sim = this.driveFrom === 'sim';
    const facts = sim ? [...KID_FACTS, ...FACTS] : FACTS;
    const fact = facts[Math.floor(Math.random() * facts.length)];
    const onRoad = mmss(sim ? this.simT : this.driveT || 0);
    if (sim && kind === 'school') this.score += RUN.DROP_BONUS;
    const pts = Math.round(this.score || 0);
    // School-run best (points changed with the school run, so a new key).
    let best = +(localStorage.getItem('dn-best-school') || 0);
    if (sim && pts > best) {
      best = pts;
      localStorage.setItem('dn-best-school', String(best));
    }
    const swigs = this.swigs || 0;
    const simStats = () => [['Points', pts.toLocaleString()], ['Level', String(this.level || 1)], ['On the road', onRoad], ['Shots', String(swigs)], ['Peak BAC', peak.toFixed(3)], ['Best', best.toLocaleString()]];
    const kidsIn = sim ? ' with Mia and Leo in the back' : '';
    if (kind === 'arrest') {
      const bb = this.arrestBac || b;
      d = sim
        ? { tone: 'bad', title: 'Arrested for DUI, kids in the car.', sub: `You blew ${bb.toFixed(3)} on the breathalyzer after ${onRoad} on the road and ${swigs} shots of vodka. Mia and Leo waited at the station for a relative to pick them up. A night in a cell, a suspended license, and a child-endangerment charge on top of the DUI.`, stats: simStats(), fact: DUI_FACT }
        : { tone: 'bad', title: 'Arrested for DUI.', sub: `You blew ${bb.toFixed(3)} on the breathalyzer. A night in a cell, a suspended license and a court date.`, stats: [['BAC', bb.toFixed(3)], ['Drive time', fmt(this.driveT)], ['Legal limit', '0.080']], fact: DUI_FACT };
    } else if (kind === 'busted') {
      const pt = this.arrestInfo ? this.arrestInfo.t : 0;
      d = { tone: 'bad', title: 'Busted.', sub: `You ran from police for ${mmss(pt)}${kidsIn}, at a BAC of ${b.toFixed(3)}. ` + (b >= 0.08 ? 'Fleeing an officer is charged on top of the DUI' : 'You were under the limit, but fleeing an officer is a crime on its own') + (sim ? ', and so is putting your kids in the car for it.' : '.'), stats: sim ? simStats() : [['BAC', b.toFixed(3)], ['Chase', mmss(pt)], ['Legal limit', '0.080']], fact: DUI_FACT };
    } else if (kind === 'shot') {
      const n = this.shoot.downed, how = this.shoot.fired ? 'got out of the car in a police chase and opened fire on officers' : 'got out of the car in a police chase with a gun in your hand';
      d = { tone: 'bad', title: 'Shot by police.', sub: `You ${how}${kidsIn}, at a BAC of ${b.toFixed(3)}.` + (n ? ` ${n} officer${n === 1 ? ' was' : 's were'} shot.` : '') + (sim ? ' Mia and Leo saw all of it from the back seat.' : ''), stats: sim ? simStats() : [['BAC', b.toFixed(3)], ['Officers shot', String(n)]] };
    } else if (kind === 'surrender') {
      const n = this.shoot.downed, sh = this.shoot;
      const what = sh.fired ? `opened fire on police${n ? `, shot ${n} officer${n === 1 ? '' : 's'}` : ''}` : 'held a gun on police officers';
      const how = sh.how === 'tackled' ? 'You stood in the road with the gun until officers rushed you and took you to the ground.' : 'You put the gun down and your hands up.';
      d = { tone: 'bad', title: 'Arrested at gunpoint.', sub: `You got out of the car in a police chase and ${what}${kidsIn}, at a BAC of ${b.toFixed(3)}. ${how} ` + (sim ? 'Mia and Leo were taken from the back seat by officers.' : ''), stats: sim ? simStats() : [['BAC', b.toFixed(3)], ['Officers shot', String(n)]], fact: DUI_FACT };
    } else if (kind === 'passout') {
      d = { tone: 'bad', title: 'You blacked out at the wheel.', sub: `At ${b.toFixed(3)} BAC you lost consciousness${sim ? ` after ${onRoad} on the road, with Mia and Leo still in the back` : ''}. Around 0.30, people pass out and risk alcohol poisoning.`, stats: sim ? simStats() : [['BAC', b.toFixed(3)]] };
    } else if (kind === 'crash' && sim) {
      d = { tone: 'bad', title: 'You crashed with the kids in the car.', sub: this.crashWhy === 'impact' ? `You hit it at ${mph} mph with a BAC of ${b.toFixed(3)} after ${onRoad} on the road. Mia and Leo were in the back seat.` : `Your car was wrecked after ${onRoad} on the road, at a BAC of ${b.toFixed(3)}. Mia and Leo were in the back seat.`, stats: simStats() };
    } else if (kind === 'school') {
      d = { tone: 'warn', title: 'Kids dropped off.', sub: `Mia and Leo made it to Maple Street Preschool after ${onRoad} on the road, ${swigs} shots of vodka and a peak BAC of ${peak.toFixed(3)} (+${RUN.DROP_BONUS} points for the drop-off). This time. Your reactions were about ${delay}s slower than sober, and you'll be picking them up at three.`, stats: simStats() };
      d.run = { trace: this.trace.slice(), dur: this.runDur, score: pts };
      d.photo = this.photo;
      this.photo = null;
    } else if (kind === 'ride') {
      d = { tone: 'good', title: 'Smart call.', sub: `You took a ride home at BAC ${b.toFixed(3)}. Your car can wait until morning.`, stats: [['Shots', this.drunk.shots], ['Peak BAC', peak.toFixed(3)], ['Ride', '~$30'], ['People hurt', '0']] };
    } else if (kind === 'home') {
      d = { tone: 'warn', title: 'You made it home.', sub: `This time. At a peak BAC of ${peak.toFixed(3)} your reactions were about ${delay}s slower than sober, and you probably didn't feel it.`, stats: [['Peak BAC', peak.toFixed(3)], ['Drive time', fmt(this.driveT)], ['Damage', Math.round(p.damage) + '%'], ['Legal limit', '0.080']] };
    } else if (kind === 'dnf') {
      const lap = p.race ? Math.max(1, Math.min(p.race.lap, p.race.laps)) : 1;
      d = { tone: 'bad', title: 'DNF. Wrecked.', sub: this.crashWhy === 'impact' ? `You hit it at ${mph} mph on lap ${lap} with a BAC of ${b.toFixed(3)}. Closed track, safety crew on standby. Real roads have neither.` : `Your car took too much damage on lap ${lap}. Closed track, safety crew on standby. Real roads have neither.`, stats: [['Shots', this.drunk.shots], ['BAC', b.toFixed(3)], ['Impact', mph + ' mph'], ['Lap', `${lap}/${RACE.laps}`]] };
    } else {
      d = { tone: 'bad', title: 'You crashed.', sub: this.crashWhy === 'impact' ? `You hit it at ${mph} mph with a BAC of ${b.toFixed(3)}.` : `Your car was wrecked on the way home with a BAC of ${b.toFixed(3)}.`, stats: [['BAC', b.toFixed(3)], ['Impact', mph + ' mph'], ['Drive time', fmt(this.driveT)], ['Legal limit', '0.080']] };
    }
    if (sim) {
      this.hud.kidLine('', '', '');
      this.hud.fact('');
    }
    d.fact = d.fact || fact;
    this.audio.setSiren(0);
    d.kind = kind;
    d.from = this.driveFrom;
    this.ui.showEnd(d);
  }

  togglePause() {
    this.paused = !this.paused;
    this.ui.showPause(this.paused);
    // On foot the mouse is captured for aiming: let it go for the menu, and ask for it
    // again (a click on the game) after.
    if (this.shoot && this.shoot.phase === 'foot') {
      if (this.paused) this.input.unlockPointer();
      else this.input.wantLock = true;
    }
  }

  // ------------------------------------------------------------------ visuals

  syncMeshes(dt) {
    const lit = this.player || (this.mode === 'menu' ? this.cars[0] : null);
    if (this.spotsOn !== lit) {
      this.spotsOn = lit;
      if (lit) mountHeadlights(lit.mesh, this.headSpots);
      else for (const l of this.headSpots) this.scene.add(l, l.target);
      for (const l of this.headSpots) l.intensity = lit ? 260 : 0;
    }
    const { up, n, q1, q2 } = TMP;
    for (const c of this.cars) {
      const m = c.mesh;
      c.visY += (c.y - c.visY) * Math.min(1, dt * 14);
      m.root.position.set(c.x, c.visY, c.z);
      n.set(c.surf.nx, c.surf.ny, c.surf.nz);
      q1.setFromUnitVectors(up, n);
      q2.setFromAxisAngle(up, c.yaw);
      m.root.quaternion.copy(q1).multiply(q2);
      const tRoll = Math.max(-0.07, Math.min(0.07, c.ayLat * 0.0085));
      const tPitch = Math.max(-0.05, Math.min(0.05, -c.axLong * 0.006));
      c.roll += (tRoll - c.roll) * Math.min(1, dt * 8);
      c.pitch += (tPitch - c.pitch) * Math.min(1, dt * 8);
      if (c.wrecked) c.roll += (0.05 - c.roll) * dt;
      // Crash jolt: a stiff, damped spring kicked by each impact.
      if (c.joltPv || c.joltP) {
        c.joltPv = (c.joltPv || 0) + (-140 * (c.joltP || 0) - 11 * c.joltPv) * dt;
        c.joltP = Math.max(-0.14, Math.min(0.14, (c.joltP || 0) + c.joltPv * dt));
        c.joltRv = (c.joltRv || 0) + (-140 * (c.joltR || 0) - 11 * c.joltRv) * dt;
        c.joltR = Math.max(-0.14, Math.min(0.14, (c.joltR || 0) + c.joltRv * dt));
        if (Math.abs(c.joltP) + Math.abs(c.joltR) + Math.abs(c.joltPv) + Math.abs(c.joltRv) < 1e-4) c.joltP = c.joltR = c.joltPv = c.joltRv = 0;
      }
      m.body.rotation.set(c.pitch + (c.joltP || 0), 0, -c.roll - (c.joltR || 0));
      for (const w of m.wheels) {
        w.spin.rotation.x = c.spin;
        if (w.front) w.steer.rotation.y = c.steer;
      }
      if (m.steeringWheel) m.steeringWheel.rotation.z = -c.steer * 6;
      if (m.dash && m.cockpit.visible && (m.dash.t -= dt) <= 0) {
        m.dash.t = 0.08;
        drawDash(m, c.rpm, Math.round(c.speed * MPH), c.reverse ? 'R' : c.speed < 0.5 ? 'N' : String(c.gear));
      }
      m.tailMat.emissiveIntensity = c.input.brake > 0.1 && !c.reverse ? 2.0 : 0.35;
      if (m.siren) {
        const f = this.sirenFlash(c);
        m.siren.red.emissiveIntensity = f[0] ? 16 : c.lightsOn ? 0.5 : 0.12;
        m.siren.blue.emissiveIntensity = f[1] ? 18 : c.lightsOn ? 0.5 : 0.12;
      }
      m.paint.roughness = 0.32 + c.damage * 0.004;
      if (m.kids) m.kids.update(dt, this.time);
    }
  }

  // Just before the frame is drawn: the rear-view mirror.
  beforeRender(renderer) {
    const k = this.player && this.player.mesh.kids;
    if (k && k.mirror) k.mirror.render(renderer, this.scene);
  }
  afterRender(renderer) {
    if (this.mode === 'photo' && this.firstDay) this.firstDay.afterRender(renderer);
  }

  updateView(dt, proc) {
    const t = this.time;
    let focus = this.player;
    if (this.mode === 'menu') {
      // Slow drift along the kerb past your car, outside the house.
      focus = this.cars[0];
      this.menuCam += dt;
      const a = this.menuCam * 0.07;
      const cam = this.rig.camera;
      const c = focus;
      // Front three-quarter view from across the street, aimed so the car sits to the
      // right of the menu card.
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), lx = fz, lz = -fx; // forward, left
      const f = 6.4 - Math.sin(a) * 1.1, l = 4.6 + Math.sin(a * 0.7) * 0.3;
      const px = c.x + fx * f + lx * l, pz = c.z + fz * f + lz * l;
      cam.position.set(px, c.visY + 1.25 + Math.sin(a * 1.3) * 0.08, pz);
      const dx = c.x - px, dz = c.z - pz, L = Math.hypot(dx, dz), k = 0.3 * L;
      cam.lookAt(c.x + (dz / L) * k, c.visY + 1.35, c.z - (dx / L) * k);
      cam.fov = 44;
      cam.updateProjectionMatrix();
      this.world.followShadow(c.x, 0, c.z);
      this.applyDrunkFx(dt, 0, false);
      return;
    }
    if (!focus) return;
    this.vis = visuals(this.drunk.bac);
    const foot = this.shoot.active;
    if (!foot) this.rig.update(dt, focus, t, this.vis.sway);
    if (this.swig) {
      const head = this.updateSwig(dt * this.slowmo);
      if (this.rig.mode === 'cockpit') {
        this.rig.camera.rotateX(head * 0.7);
        this.rig.camera.rotateZ(-head * 0.08);
      }
    }
    const me = foot ? { x: this.shoot.me.x, z: this.shoot.me.z, yaw: this.shoot.camYaw, speed: 0 } : focus;
    this.world.followShadow(me.x, 0, me.z);
    this.applyDrunkFx(dt, this.drunk.bac, this.blackout || (proc && proc.sleeping));
    this.hud.update(dt, { car: focus, drunk: this.drunk, cam: this.rig.mode });
    this.updatePoliceView();
    const blink = (this.time * 4) % 1 < 0.5;
    const others = this.cars.filter((c) => c !== me).map((c) => ({ x: c.x, z: c.z, color: c.lightsOn ? (blink ? '#ff3344' : '#4d7dff') : c.mmColor || c.color }));
    this.hud.minimap({ car: me, others, target: this.mode === 'drive' || this.driveFrom === 'sim' ? this.goal || HOME : null, race: !!focus.race });
    this.audio.update(focus, focus.input.throttle, this.drunk.bac);
    this.marker.rotation.y += dt;
  }

  // Red/blue double flashes, alternating sides.
  sirenFlash(c) {
    if (!c.lightsOn) return [false, false];
    const ph = (this.time * 2.1 + (c.flashPh || (c.flashPh = Math.random()))) % 1;
    return [ph < 0.1 || (ph > 0.17 && ph < 0.27), (ph > 0.5 && ph < 0.6) || (ph > 0.67 && ph < 0.77)];
  }

  updatePoliceView() {
    const city = this.city;
    const [lr, lb] = this.copLights;
    lr.intensity = lb.intensity = 0;
    if (!city.active || this.mode === 'ended') {
      this.hud.police(null);
      this.audio.setSiren(0);
      return;
    }
    const H = city.heat;
    if (this.shoot.active) this.hud.police({ mode: 'fight', ...this.shoot.status() });
    else if (H.level > 0) this.hud.police({ mode: 'pursuit', level: H.level, units: H.units, lost: H.lostT, pull: H.pullT, evading: H.pursuitT > 12 || H.level >= 2 });
    else if (city.watched) this.hud.police({ mode: 'watch', sus: city.suspicion });
    else this.hud.police(null);
    const lit = city.nearestLit();
    this.audio.setSiren(lit ? Math.max(0, 1 - lit.dist / 260) : 0);
    if (lit && lit.dist < 90) {
      const c = lit.cop.car, f = this.sirenFlash(c);
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      lr.position.set(c.x + cy * 0.4, c.visY + 2.1, c.z - sy * 0.4);
      lb.position.set(c.x - cy * 0.4, c.visY + 2.1, c.z + sy * 0.4);
      lr.intensity = f[0] ? 210 : 0;
      lb.intensity = f[1] ? 240 : 0;
    }
  }

  applyDrunkFx(dt, bac, sleeping) {
    const v = visuals(bac);
    const u = this.drunkPass.uniforms;
    u.uTime.value = this.time;
    u.uDouble.value = v.double;
    u.uBlur.value = v.blur;
    u.uWarp.value = v.warp;
    u.uVignette.value = v.vignette;
    u.uDesat.value = v.desat;
    u.uChroma.value = v.chroma;
    this.hit = (this.hit || 0) * Math.exp(-dt * 1.5);
    u.uHit.value = this.hit;
    const dark = sleeping ? 0.96 : 0;
    u.uDark.value += (dark - u.uDark.value) * Math.min(1, dt * (sleeping ? 9 : 4));
    this.afterPass.uniforms.damp.value = v.after;
    this.afterPass.enabled = v.after > 0.02;
  }

  drawPylon(ranked) {
    const P = this.world.pylon;
    if (!P) return;
    const g = P.ctx, W = 256, H = 1024;
    g.fillStyle = '#07090c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f3c32f';
    g.font = 'italic 900 64px "Avenir Next Condensed", Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText('DRUNK', W / 2, 80);
    g.fillText('NASCAR', W / 2, 140);
    g.font = 'italic 900 118px "Avenir Next Condensed", Impact, sans-serif';
    ranked.slice(0, 6).forEach((c, i) => {
      g.fillStyle = c.race.out ? '#555' : i === 0 ? '#ffffff' : '#ff4a3d';
      g.fillText(String(c.liv.number), W / 2, 280 + i * 130);
    });
    P.tex.needsUpdate = true;
  }
}
