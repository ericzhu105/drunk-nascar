// Touch controls for phones and tablets. A stick on the left steers the car, or walks
// you on foot (push it to the edge to run); pedals and buttons sit under the right
// thumb, and dragging anywhere else on the right looks round the car or aims. They feed
// the same Input the keyboard and mouse do (keys held, keys pressed, look deltas), so the
// rest of the game doesn't know the difference. They show when the device's main
// pointer is a finger, or from the first touch.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);

export function isTouchDevice() {
  return matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
}

const DEAD = 0.07; // stick dead zone, as a fraction of its reach
// Steering is soft in the middle: half way across is a quarter of the lock, so a small
// thumb movement is a small correction, and the edge is full lock (Eric, 2026-12-04:
// "make the steering less sensitive on phone"). Walking is closer to straight.
const STEER_CURVE = 1.8, WALK_CURVE = 1.2;
const LOOK = 1.15; // a finger dragged this many px turns the view as far as 1 px of mouse
const AIM = 0.8; // and on foot, a little finer for aiming

export class TouchControls {
  constructor(input, game) {
    this.input = input;
    this.game = game;
    this.on = false;
    this.root = $('touch');
    this.hud = $('hud');
    this.base = $('t-stick');
    this.knob = this.base.querySelector('i');
    this.fingers = new Map(); // touch id -> what it's doing
    this.held = new Map(); // key code -> how many fingers hold it
    // What the game reads: steering (-1..1, + = left) and walking (x right, y forward).
    this.steerOn = false;
    this.steer = 0;
    this.moveOn = false;
    this.move = { x: 0, y: 0, run: false };
    this.zoom = false;
    this.crouch = false;
    this.set = '';
    this.bits = 0;
    this.autoPaused = false;

    const opts = { passive: false };
    const grab = (el, fn) => el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) fn(t, el);
    }, opts);
    grab($('t-left'), (t) => this.stickDown(t));
    grab($('t-look'), (t) => this.lookDown(t, false));
    grab($('t-fire'), (t) => {
      this.input.look.fire = true;
      this.lookDown(t, true);
    });
    for (const el of this.root.querySelectorAll('[data-key]')) grab(el, (t) => this.hold(t, el, el.dataset.key));
    for (const el of this.root.querySelectorAll('[data-tap]')) grab(el, (t) => this.tap(t, el, el.dataset.tap));
    for (const el of this.root.querySelectorAll('[data-toggle]')) grab(el, (t) => this.toggle(t, el, el.dataset.toggle));
    // The "Get out" / "Get in" prompt is a button you tap.
    grab($('act'), (t) => this.tap(t, $('act'), 'KeyF'));
    // A finger anywhere on the picture (the intro, a drink) skips it, as a click does.
    const canvas = input.canvas;
    if (canvas) grab(canvas, () => (this.input.look.clicked = true));
    const move = (e) => {
      let mine = false;
      for (const t of e.changedTouches) {
        const f = this.fingers.get(t.identifier);
        if (!f) continue;
        mine = true;
        if (f.kind === 'stick') this.stickMove(t);
        else if (f.kind === 'look') this.lookMove(t, f);
      }
      if (mine) e.preventDefault();
    };
    const up = (e) => {
      for (const t of e.changedTouches) this.release(t.identifier);
    };
    window.addEventListener('touchmove', move, opts);
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    window.addEventListener('blur', () => this.releaseAll());
    // iOS zooms the page on a pinch whatever touch-action says; not in a game.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    // A device that starts with a mouse but gets touched: switch on.
    window.addEventListener('touchstart', () => this.enable(), { passive: true, capture: true, once: true });
    if (isTouchDevice()) this.enable();
  }

  enable() {
    if (this.on) return;
    this.on = true;
    document.body.classList.add('touch');
    // No pointer lock to ask for: the right thumb aims.
    this.input.lockFails = 9;
    this.input.touch = this;
    const text = (id, s) => $(id) && ($(id).textContent = s);
    text('intro-skip', 'Tap to skip');
    text('cine-skip', 'TAP TO SKIP');
    text('controls-close', 'Close');
    const c = $('show-controls');
    if (c) c.dataset.desc = 'Touch controls, and keys or a gamepad if you have one.';
  }

  // Phones: go full screen and turn sideways where the browser allows it (Android).
  // Called from a tap on Play, which is the only time the browser lets a page ask.
  fullscreen() {
    if (!this.on || document.fullscreenElement || document.webkitFullscreenElement) return;
    const d = document.documentElement;
    const req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(d, { navigationUI: 'hide' });
      const lock = () => screen.orientation?.lock?.('landscape').catch(() => {});
      if (p && p.then) p.then(lock).catch(() => {});
    } catch {
      // Not allowed here: play in the browser as it is.
    }
  }

  // ------------------------------------------------------------------ the stick
  stickDown(t) {
    if (this.stickId != null) return;
    this.stickId = t.identifier;
    this.fingers.set(t.identifier, { kind: 'stick' });
    // The stick is measured from exactly where the thumb lands, so landing never turns
    // the wheel; its ring is drawn there, kept on the screen.
    const r = this.reach();
    const half = this.base.getBoundingClientRect().width / 2;
    this.ox = t.clientX;
    this.oy = t.clientY;
    this.base.style.left = clamp(this.ox, half + 6, innerWidth - half - 6) - half + 'px';
    this.base.style.top = clamp(this.oy, half + 6, innerHeight - half - 6) - half + 'px';
    this.base.style.bottom = 'auto';
    this.base.classList.add('on');
    this.r = r;
    this.stickMove(t);
  }
  stickMove(t) {
    const r = this.r, foot = this.set === 'foot';
    let dx = t.clientX - this.ox, dy = foot ? t.clientY - this.oy : 0;
    const d = Math.hypot(dx, dy);
    if (d > r) {
      dx *= r / d;
      dy *= r / d;
    }
    this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const shape = (v, p) => {
      const a = Math.abs(v);
      return a < DEAD ? 0 : Math.sign(v) * Math.pow((a - DEAD) / (1 - DEAD), p);
    };
    if (foot) {
      this.moveOn = true;
      const m = Math.min(1, d / r);
      const k = m < DEAD ? 0 : shape(m, WALK_CURVE) / m;
      this.move.x = (dx / r) * k;
      this.move.y = (-dy / r) * k;
      this.move.run = m > 0.97;
      this.base.classList.toggle('run', this.move.run);
    } else {
      this.steerOn = true;
      this.steer = -shape(dx / r, STEER_CURVE);
    }
  }
  stickUp() {
    this.stickId = null;
    this.steerOn = this.moveOn = false;
    this.steer = 0;
    this.move.x = this.move.y = 0;
    this.move.run = false;
    this.base.classList.remove('on', 'run');
    this.base.style.left = this.base.style.top = this.base.style.bottom = '';
    this.knob.style.transform = '';
  }
  // How far the thumb moves for full lock (to the ring), or to walk flat out.
  reach() {
    return this.base.getBoundingClientRect().width * (this.set === 'foot' ? 0.4 : 0.5);
  }

  // ------------------------------------------------------------------ looking, aiming
  // Whether a finger is on FIRE (the machine gun keeps firing while one is).
  get firing() {
    for (const f of this.fingers.values()) if (f.fire) return true;
    return false;
  }
  lookDown(t, fire) {
    // One finger looks; FIRE can always aim as well while it's held.
    if (!fire && this.lookId != null) return;
    if (!fire) this.lookId = t.identifier;
    this.fingers.set(t.identifier, { kind: 'look', x: t.clientX, y: t.clientY, fire });
    if (fire) $('t-fire').classList.add('on');
  }
  lookMove(t, f) {
    const k = this.set === 'foot' ? AIM : LOOK, L = this.input.look;
    L.dx += (t.clientX - f.x) * k;
    L.dy += (t.clientY - f.y) * k;
    f.x = t.clientX;
    f.y = t.clientY;
  }

  // ------------------------------------------------------------------ buttons
  keyDown(code) {
    const n = this.held.get(code) || 0;
    this.held.set(code, n + 1);
    if (!n) {
      const I = this.input;
      if (!I.keys.has(code)) I.pressed.add(code);
      I.keys.add(code);
    }
  }
  keyUp(code) {
    const n = (this.held.get(code) || 0) - 1;
    if (n > 0) return this.held.set(code, n);
    this.held.delete(code);
    if (!(code === 'KeyC' && this.crouch)) this.input.keys.delete(code);
  }
  hold(t, el, code) {
    this.fingers.set(t.identifier, { kind: 'key', code, el });
    el.classList.add('on');
    this.keyDown(code);
  }
  tap(t, el, code) {
    this.input.pressed.add(code);
    this.fingers.set(t.identifier, { kind: 'tap', el });
    el.classList.add('on');
  }
  toggle(t, el, what) {
    this.fingers.set(t.identifier, { kind: 'toggle' });
    if (what === 'zoom') this.zoom = !this.zoom;
    else if (what === 'crouch') {
      this.crouch = !this.crouch;
      if (this.crouch) this.input.keys.add('KeyC');
      else if (!this.held.has('KeyC')) this.input.keys.delete('KeyC');
    }
    el.classList.toggle('on', what === 'zoom' ? this.zoom : this.crouch);
  }

  release(id) {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    if (f.kind === 'stick') this.stickUp();
    else if (f.kind === 'look') {
      if (f.fire) {
        if (![...this.fingers.values()].some((g) => g.fire)) $('t-fire').classList.remove('on');
      } else this.lookId = null;
    } else if (f.kind === 'key') {
      this.keyUp(f.code);
      if (![...this.fingers.values()].some((g) => g.el === f.el)) f.el.classList.remove('on');
    } else if (f.kind === 'tap') f.el.classList.remove('on');
  }
  releaseAll() {
    for (const id of [...this.fingers.keys()]) this.release(id);
    this.stickUp();
    this.lookId = null;
    this.zoom = false;
    if (this.crouch) {
      this.crouch = false;
      this.input.keys.delete('KeyC');
    }
    for (const el of this.root.querySelectorAll('[data-toggle]')) el.classList.remove('on');
    $('t-fire').classList.remove('on');
  }

  // ------------------------------------------------------------------ each frame
  // Called by Input.update before the game reads anything.
  update() {
    if (!this.on) return;
    const g = this.game, L = this.input.look;
    const shown = !this.hud.classList.contains('hidden') && !g.paused;
    const set = !shown ? '' : g.shoot && g.shoot.active ? 'foot' : 'drive';
    if (set !== this.set) {
      // In or out of the car, or the controls hidden: let go of everything, so no
      // pedal or button stays down.
      this.releaseAll();
      this.set = set;
      this.root.classList.toggle('off', !set); // paused: just the pause menu
    }
    // Held "mouse buttons": a finger looking round the car (1), zoomed in on foot (2).
    const bits = (set === 'drive' && this.lookId != null ? 1 : 0) | (set === 'foot' && this.zoom ? 2 : 0);
    L.held = (L.held & ~this.bits) | bits;
    this.bits = bits;

    // Held upright the picture is far too narrow to drive: pause, and carry on when
    // the phone turns sideways again.
    const playing = g.mode !== 'menu' && g.mode !== 'ended' && g.mode !== 'choice';
    const upright = innerHeight > innerWidth * 1.05;
    document.body.classList.toggle('playing', playing);
    document.body.classList.toggle('upright', upright);
    if (upright && playing && !g.paused) {
      g.togglePause();
      this.autoPaused = true;
    } else if (!upright && this.autoPaused) {
      this.autoPaused = false;
      if (g.paused && playing) g.togglePause();
    } else if (!playing) this.autoPaused = false;
  }
}
