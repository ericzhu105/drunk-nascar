// Keyboard + gamepad + mouse (and touch, through touch.js). Keys are smoothed so they
// feel like a wheel and pedals. Holding either mouse button on the game view and
// dragging looks around the car.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    this.kbSteer = 0;
    this.padPrev = [];
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return; // typing a name
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.look.held = 0;
    });
    // look: drag distance this frame (px), which buttons are held, and whether the
    // view was clicked this frame.
    this.look = { dx: 0, dy: 0, held: 0, clicked: false, fire: false };
  }

  // Mouse look only starts on the 3D view itself, never on menus or buttons. On foot
  // (wantLock) the first click grabs the mouse (pointer lock) like a shooter does, and
  // that click doesn't shoot. If the browser keeps refusing the lock, clicks just shoot.
  attach(canvas) {
    const L = this.look;
    this.canvas = canvas;
    this.wantLock = false;
    this.lockFails = canvas.requestPointerLock ? 0 : 9;
    this.lockAsked = false;
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      if (this.wantLock && !L.locked && this.lockFails < 2) {
        this.lockAsked = true;
        this.lockPointer();
        return;
      }
      L.held |= e.button === 0 ? 1 : 2;
      L.clicked = true;
      if (e.button === 0) L.fire = true;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!L.held && !L.locked) return;
      L.dx += e.movementX || 0;
      L.dy += e.movementY || 0;
    });
    window.addEventListener('mouseup', (e) => {
      L.held &= e.button === 0 ? ~1 : e.button === 2 ? ~2 : 3;
      if (!e.buttons) L.held = 0;
    });
    document.addEventListener('pointerlockchange', () => {
      L.locked = document.pointerLockElement === canvas;
      if (L.locked) this.lockFails = 0;
      else {
        L.held = 0;
        if (this.wantLock && this.onUnlock) this.onUnlock(); // Esc let go of the mouse
      }
    });
    document.addEventListener('pointerlockerror', () => {
      if (this.lockAsked) this.lockFails++;
      this.lockAsked = false;
    });
  }

  lockPointer() {
    if (this.look.locked || !this.canvas || this.lockFails >= 2) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch {
      // Not allowed right now (no click yet): the next click asks again.
    }
  }

  unlockPointer() {
    this.wantLock = false;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  }

  // Returns true once per press.
  hit(code) {
    return this.pressed.has(code);
  }

  update(dt) {
    if (this.touch) this.touch.update();
    const k = this.keys;
    const left = k.has('KeyA') || k.has('ArrowLeft');
    const right = k.has('KeyD') || k.has('ArrowRight');
    // A thumb on the touch stick steers directly (it's already analog), lightly smoothed.
    const T = this.touch && this.touch.steerOn ? this.touch : null;
    const want = T ? T.steer : (left ? 1 : 0) - (right ? 1 : 0);
    // Keys drive critically damped springs, so the wheel and pedals start gently,
    // move fastest in the middle and settle without overshoot (an S-curve, not a
    // linear ramp). Letting go returns a little faster than pressing.
    const S = this.springs || (this.springs = { steer: [0, 0], thr: [0, 0], brk: [0, 0] });
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    const spring = (s, target, w) => {
      for (let i = 0; i < n; i++) {
        s[1] += (w * w * (target - s[0]) - 2 * w * s[1]) * h;
        s[0] += s[1] * h;
      }
      if (s[0] > 1) { s[0] = 1; s[1] = Math.min(0, s[1]); }
      if (s[0] < -1) { s[0] = -1; s[1] = Math.max(0, s[1]); }
    };
    // Gentle enough that a tap is a small correction and holding a key turns the
    // wheel in over about 0.6 s.
    spring(S.steer, want, T ? 10 : want === 0 ? 8 : want * S.steer[0] < 0 ? 9.5 : 6);
    const wantThr = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    const wantBrk = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    spring(S.thr, wantThr, wantThr ? 4.8 : 8.5);
    spring(S.brk, wantBrk, wantBrk ? 9 : 12);
    this.kbSteer = S.steer[0];
    let steer = this.kbSteer;
    let throttle = Math.max(0, S.thr[0]);
    let brake = Math.max(0, S.brk[0]);
    let handbrake = k.has('Space') ? 1 : 0;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.08) steer = clamp(-Math.sign(ax) * Math.pow((Math.abs(ax) - 0.08) / 0.92, 1.3), -1, 1);
      const b = (i) => (p.buttons[i] ? p.buttons[i].value : 0);
      throttle = Math.max(throttle, b(7));
      brake = Math.max(brake, b(6));
      handbrake = Math.max(handbrake, b(0) > 0.5 ? 1 : 0);
      const edge = (i, code) => {
        const now = b(i) > 0.5;
        if (now && !this.padPrev[i]) this.pressed.add(code);
        this.padPrev[i] = now;
      };
      edge(3, 'KeyC');
      edge(9, 'Escape');
      edge(2, 'KeyR');
      break;
    }
    this.state.steer = steer;
    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.handbrake = handbrake;
  }

  endFrame() {
    this.pressed.clear();
    this.look.dx = 0;
    this.look.dy = 0;
    this.look.clicked = false;
    this.look.fire = false;
  }
}
