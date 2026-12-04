// Blood alcohol and what it does to the driver: delayed and drifting inputs,
// overcorrection, microsleeps, and the screen effects (double vision, blur,
// warping, tunnel vision, smear).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Drunk {
  constructor() {
    this.reset(0);
  }
  reset(bac) {
    this.bac = bac;
    this.target = bac;
    this.shots = 0;
    this.peak = bac;
  }
  // One standard drink is roughly +0.02-0.025 for an average adult.
  drink(amount) {
    this.target += amount;
    this.shots++;
  }
  update(dt) {
    // Absorption is sped up for play: a shot reaches the blood over ~10 seconds.
    this.bac += (this.target - this.bac) * (1 - Math.exp(-dt / 5));
    this.peak = Math.max(this.peak, this.bac);
  }
  // Extra reaction time in seconds (sober ~0, 0.08 ~ +0.2 s, 0.15 ~ +0.34 s).
  get delay() {
    return 0.04 + 2.0 * this.bac;
  }
  get label() {
    const b = this.bac;
    if (b < 0.02) return 'Sober';
    if (b < 0.05) return 'Buzzed';
    if (b < 0.08) return 'Impaired';
    if (b < 0.15) return 'Over the limit';
    if (b < 0.25) return 'Drunk';
    return 'Dangerously drunk';
  }
}

// Sits between the controls and the car.
export class Impairment {
  constructor() {
    this.reset();
  }
  reset() {
    this.buf = [];
    this.t = 0;
    this.sleep = 0;
    this.held = null;
  }
  process(raw, dt, bac) {
    this.t += dt;
    const t = this.t;
    this.buf.push({ t, steer: raw.steer, throttle: raw.throttle, brake: raw.brake, handbrake: raw.handbrake });
    const delay = 0.04 + 2.0 * bac;
    while (this.buf.length > 2 && this.buf[1].t <= t - delay) this.buf.shift();
    const d = this.buf[0];
    const k = Math.min(1.6, bac / 0.2);

    // Microsleeps past ~0.18: the eyes close and the hands keep doing what they were doing.
    if (this.sleep > 0) this.sleep -= dt;
    else if (bac > 0.18 && Math.random() < (bac - 0.18) * 0.9 * dt) this.sleep = 0.35 + Math.random() * 0.8;
    if (this.sleep > 0) {
      if (!this.held) this.held = { ...d };
      return { ...this.held, sleeping: true };
    }
    this.held = null;

    const drift = Math.sin(t * 0.37 + 1.1) * 0.55 + Math.sin(t * 0.91 + 0.3) * 0.3 + Math.sin(t * 2.3) * 0.15;
    const steer = clamp(d.steer * (1 + 0.5 * k) + drift * 0.11 * k, -1, 1);
    const throttle = clamp(d.throttle * (1 + 0.18 * k * Math.sin(t * 0.8 + 0.5)), 0, 1);
    return { steer, throttle, brake: d.brake, handbrake: d.handbrake, sleeping: false };
  }
}

export function visuals(bac) {
  return {
    double: smooth(0.03, 0.2, bac),
    blur: smooth(0.05, 0.25, bac),
    warp: smooth(0.05, 0.22, bac),
    vignette: smooth(0.03, 0.25, bac),
    desat: 0.45 * smooth(0.1, 0.3, bac),
    after: 0.84 * smooth(0.04, 0.2, bac),
    sway: smooth(0.02, 0.18, bac),
  };
}

export const DrunkShader = {
  name: 'DrunkShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDouble: { value: 0 },
    uBlur: { value: 0 },
    uWarp: { value: 0 },
    uVignette: { value: 0 },
    uDesat: { value: 0 },
    uDark: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: [1, 1, 1] },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uDouble, uBlur, uWarp, uVignette, uDesat, uDark, uFlash, uAspect;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    vec3 samp(vec2 uv) {
      vec3 c = texture2D(tDiffuse, uv).rgb;
      if (uBlur > 0.002) {
        float r = uBlur * 0.0065;
        c += texture2D(tDiffuse, uv + vec2(r, 0.0)).rgb;
        c += texture2D(tDiffuse, uv - vec2(r, 0.0)).rgb;
        c += texture2D(tDiffuse, uv + vec2(0.0, r * uAspect)).rgb;
        c += texture2D(tDiffuse, uv - vec2(0.0, r * uAspect)).rgb;
        c *= 0.2;
      }
      return c;
    }
    void main() {
      vec2 uv = vUv;
      float t = uTime;
      vec2 w = vec2(sin(uv.y * 7.0 + t * 1.1) + sin(uv.y * 3.1 - t * 0.7),
                    cos(uv.x * 6.0 + t * 0.9) + sin(uv.x * 2.3 + t * 0.5));
      uv += w * uWarp * 0.0035 + vec2(sin(t * 0.43), cos(t * 0.37)) * uWarp * 0.005;
      float sep = uDouble * (0.011 + 0.008 * sin(t * 0.6));
      vec2 off = vec2(sep, sep * 0.3 * sin(t * 0.9));
      vec3 col = (uDouble > 0.002) ? 0.5 * (samp(uv - off) + samp(uv + off)) : samp(uv);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), uDesat);
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      float d = length(p);
      float inner = mix(0.62, 0.18, uVignette);
      float vig = 1.0 - smoothstep(inner, inner + 0.55, d) * mix(0.45, 0.96, uVignette);
      col *= vig;
      col = mix(col, uFlashColor * 2.0, uFlash);
      col *= (1.0 - uDark);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
