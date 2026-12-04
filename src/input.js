// Keyboard + gamepad + mouse. Keyboard steering is ramped so it feels like turning a wheel.
// Holding either mouse button on the game view and dragging looks around the car.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    this.kbSteer = 0;
    this.padPrev = [];
    window.addEventListener('keydown', (e) => {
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
    this.look = { dx: 0, dy: 0, held: 0, clicked: false };
  }

  // Mouse look only starts on the 3D view itself, never on menus or buttons.
  attach(canvas) {
    const L = this.look;
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      L.held |= e.button === 0 ? 1 : 2;
      L.clicked = true;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!L.held) return;
      L.dx += e.movementX || 0;
      L.dy += e.movementY || 0;
    });
    window.addEventListener('mouseup', (e) => {
      L.held &= e.button === 0 ? ~1 : e.button === 2 ? ~2 : 3;
      if (!e.buttons) L.held = 0;
    });
  }

  // Returns true once per press.
  hit(code) {
    return this.pressed.has(code);
  }

  update(dt) {
    const k = this.keys;
    const left = k.has('KeyA') || k.has('ArrowLeft');
    const right = k.has('KeyD') || k.has('ArrowRight');
    const want = (left ? 1 : 0) - (right ? 1 : 0);
    if (want !== 0) {
      const rate = this.kbSteer * want < 0 ? 6 : 2.6; // snap back faster when reversing
      this.kbSteer = clamp(this.kbSteer + want * rate * dt, -1, 1);
    } else {
      const d = Math.min(Math.abs(this.kbSteer), 4.5 * dt);
      this.kbSteer -= Math.sign(this.kbSteer) * d;
    }
    let steer = this.kbSteer;
    // Keys ramp the pedal instead of slamming it.
    const wantThr = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    this.kbThr = wantThr ? Math.min(1, (this.kbThr || 0) + dt * 3.2) : Math.max(0, (this.kbThr || 0) - dt * 6);
    let throttle = this.kbThr;
    let brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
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
  }
}
