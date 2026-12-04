// Every texture is drawn into a canvas at load time. Roads, pavements and brick
// walls are drawn on real photo-scanned surfaces (surfaces.js) when they loaded.
import * as THREE from 'three';
import { tilePhoto } from './surfaces.js';

// Metres covered by one tile of each surface photo.
export const ASPHALT_M = 3, PAVEMENT_M = 1.8, BRICK_M = 1, OLDBRICK_M = 2;

let ANISO = 8;
export function setAnisotropy(a) {
  ANISO = a;
}

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function make(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // Noise is written straight into the pixels (see speckle), which is quick on a
  // canvas kept in main memory.
  return { c, g: c.getContext('2d', { willReadFrequently: true }) };
}
function toTex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  return t;
}
// n grey dots (1 or 2 px) blended over what's drawn. Written into the pixel data
// directly: thousands of fillRect calls were most of the load time.
function speckle(g, w, h, n, lo, hi, r, alpha = 1) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < n; i++) {
    const v = Math.round(lo + (hi - lo) * r());
    const s = r() < 0.85 ? 1 : 2;
    const x0 = Math.floor(r() * w), y0 = Math.floor(r() * h);
    for (let y = y0; y < y0 + s && y < h; y++)
      for (let x = x0; x < x0 + s && x < w; x++) {
        const k = (y * w + x) * 4;
        d[k] += (v - d[k]) * alpha;
        d[k + 1] += (v - d[k + 1]) * alpha;
        d[k + 2] += (v - d[k + 2]) * alpha;
      }
  }
  g.putImageData(img, 0, 0);
}
function hsl(h, s, l, out) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  out[0] = f(0) * 255;
  out[1] = f(8) * 255;
  out[2] = f(4) * 255;
  return out;
}
function asphaltBase(g, w, h, r, base = '#313235', n = 26000) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, n, 22, 92, r, 0.9);
  for (let i = 0; i < 7; i++) {
    const x = r() * w, y = r() * h, rad = 20 + r() * 70;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(0,0,0,${0.08 + r() * 0.12})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

// Large, soft variation over a tiled photo (patches, oil, sun-bleached spots), so
// the 3 m asphalt tile doesn't read as a grid.
function wear(g, w, h, r, n = 9) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = w * (0.08 + r() * 0.22);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() < 0.4;
    gr.addColorStop(0, light ? `rgba(160,158,150,${0.05 + r() * 0.07})` : `rgba(0,0,0,${0.06 + r() * 0.1})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}
// The asphalt photo over the whole canvas (w x h metres), or the drawn asphalt.
function asphaltPhoto(g, W, H, wm, hm, r, base, n) {
  if (tilePhoto(g, 'asphalt', 'col', 0, 0, W, H, (ASPHALT_M * W) / wm, (ASPHALT_M * H) / hm)) {
    wear(g, W, H, r);
    return true;
  }
  asphaltBase(g, W, H, r, base, n);
  return false;
}

// City road segment: 14 m across (u) by 12 m along (v).
export function road() {
  const W = 1024, H = 1024;
  const { c, g } = make(W, H);
  const r = rng(11);
  const real = asphaltPhoto(g, W, H, 14, 12, r);
  const pxm = W / 14, pym = H / 12;
  for (const lc of [1.75, 5.25, 8.75, 12.25])
    for (const o of [-0.85, 0.85]) {
      g.fillStyle = 'rgba(0,0,0,0.13)';
      g.fillRect((lc + o - 0.35) * pxm, 0, 0.7 * pxm, H);
    }
  // Paint on a real road is worn, so the asphalt shows through a little.
  g.globalAlpha = real ? 0.86 : 1;
  const line = (x0m, wm, color, dash) => {
    g.fillStyle = color;
    g.fillRect(x0m * pxm, 0, wm * pxm, dash ? 3 * pym : H);
  };
  line(0.4, 0.15, '#d6d6cf');
  line(14 - 0.55, 0.15, '#d6d6cf');
  line(7 - 0.27, 0.12, '#d8ad34');
  line(7 + 0.15, 0.12, '#d8ad34');
  line(3.44, 0.12, '#d6d6cf', true);
  line(10.44, 0.12, '#d6d6cf', true);
  g.globalAlpha = 1;
  if (!real) speckle(g, W, H, 9000, 35, 70, r, 0.55);
  return toTex(c);
}

export function intersection() {
  const W = 1024;
  const { c, g } = make(W, W);
  const r = rng(12);
  const real = asphaltPhoto(g, W, W, 14, 14, r);
  const p = W / 14;
  g.globalAlpha = real ? 0.88 : 1;
  g.fillStyle = '#d2d2cb';
  for (let m = 2.9; m < 11.1; m += 0.9) {
    g.fillRect(m * p, 0.3 * p, 0.45 * p, 2.4 * p);
    g.fillRect(m * p, W - 2.7 * p, 0.45 * p, 2.4 * p);
    g.fillRect(0.3 * p, m * p, 2.4 * p, 0.45 * p);
    g.fillRect(W - 2.7 * p, m * p, 2.4 * p, 0.45 * p);
  }
  g.globalAlpha = 1;
  if (!real) speckle(g, W, W, 9000, 35, 70, r, 0.55);
  return toTex(c);
}

export function sidewalk() {
  const W = 256;
  const { c, g } = make(W, W);
  const r = rng(13);
  g.fillStyle = '#8e8b85';
  g.fillRect(0, 0, W, W);
  speckle(g, W, W, 7000, 95, 165, r, 0.6);
  g.fillStyle = 'rgba(40,38,35,0.55)';
  for (const v of [0, W / 2]) {
    g.fillRect(v, 0, 2, W);
    g.fillRect(0, v, W, 2);
  }
  return toTex(c);
}

export function concrete(seed = 14, base = '#86847f') {
  const W = 256;
  const { c, g } = make(W, W);
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, W, W);
  speckle(g, W, W, 9000, 80, 160, r, 0.5);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`;
    g.fillRect(0, r() * W, W, 6 + r() * 30);
  }
  return toTex(c);
}

export function grass() {
  const W = 512;
  const { c, g } = make(W, W);
  const r = rng(15);
  g.fillStyle = '#3a5126';
  g.fillRect(0, 0, W, W);
  for (let i = 0; i < 40; i++) {
    const x = r() * W, y = r() * W, rad = 30 + r() * 90;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(20,30,10,0.25)' : 'rgba(110,120,50,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Blades: 1 px wide, 1-3 px tall, written straight into the pixels.
  const img = g.getImageData(0, 0, W, W), d = img.data, rgb = [0, 0, 0];
  for (let i = 0; i < 26000; i++) {
    hsl(75 + r() * 35, 30 + r() * 30, 16 + r() * 22, rgb);
    const x = Math.floor(r() * W), y0 = Math.floor(r() * W), tall = Math.floor(1 + r() * 3);
    for (let y = y0; y < y0 + tall && y < W; y++) {
      const k = (y * W + x) * 4;
      d[k] = rgb[0];
      d[k + 1] = rgb[1];
      d[k + 2] = rgb[2];
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c);
}

// Racing surface: 20 m across (u: inner edge -> wall) by 10 m along (v).
export function trackSurface() {
  const W = 512, H = 256;
  const { c, g } = make(W, H);
  const r = rng(16);
  asphaltBase(g, W, H, r, '#2b2c2f', 20000);
  const gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0.18, 'rgba(0,0,0,0)');
  gr.addColorStop(0.32, 'rgba(0,0,0,0.32)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.26)');
  gr.addColorStop(0.72, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.08})`;
    g.fillRect((0.25 + r() * 0.45) * W, 0, 1 + r() * 2, H);
  }
  const p = W / 20;
  g.fillStyle = '#e0ae2e';
  g.fillRect(0.2 * p, 0, 0.18 * p, H);
  g.fillRect(0.55 * p, 0, 0.18 * p, H);
  g.fillStyle = '#dcdcd4';
  g.fillRect(19.35 * p, 0, 0.15 * p, H);
  speckle(g, W, H, 4000, 30, 60, r, 0.5);
  return toTex(c);
}

export function apron() {
  const W = 256;
  const { c, g } = make(W, W);
  const r = rng(17);
  asphaltBase(g, W, W, r, '#4c4d51', 8000);
  return toTex(c);
}

// SAFER barrier face: 10 m along by 1.2 m tall.
export function saferWall() {
  const W = 512, H = 64;
  const { c, g } = make(W, H);
  const r = rng(18);
  g.fillStyle = '#e9e8e4';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#c3262e';
  g.fillRect(0, H - 9, W, 9);
  g.fillStyle = '#1d3f8f';
  g.fillRect(0, H - 13, W, 4);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let x = 0; x < W; x += W / 2) g.fillRect(x, 0, 2, H);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(10,10,10,${0.15 + r() * 0.45})`;
    const y = 12 + r() * 30;
    g.fillRect(r() * W, y, 20 + r() * 120, 1 + r() * 3);
  }
  return toTex(c);
}

export function fence() {
  const W = 256;
  const { c, g } = make(W, W);
  g.clearRect(0, 0, W, W);
  g.strokeStyle = 'rgba(40,44,48,0.85)';
  g.lineWidth = 1;
  for (let i = -W; i < W * 2; i += 14) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + W, W); g.stroke();
    g.beginPath(); g.moveTo(i, W); g.lineTo(i + W, 0); g.stroke();
  }
  g.fillStyle = 'rgba(30,32,36,1)';
  g.fillRect(0, 0, 7, W);
  g.fillRect(0, 0, W, 5);
  return toTex(c);
}

// Grandstand seating seen from the track: rows of people, ~1.1 m per row.
export function crowd() {
  const W = 1024, H = 512;
  const { c, g } = make(W, H);
  const r = rng(19);
  const rows = 26, rh = H / rows;
  g.fillStyle = '#5f6268';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < rows; i++) {
    const y = i * rh;
    g.fillStyle = '#7b7e84';
    g.fillRect(0, y, W, rh * 0.22);
    g.fillStyle = '#2b3a63';
    g.fillRect(0, y + rh * 0.22, W, rh * 0.5);
    let x = r() * 6;
    while (x < W) {
      const w = 9 + r() * 6;
      if (r() < 0.86) {
        g.fillStyle = `hsl(${Math.floor(r() * 360)},${45 + r() * 40}%,${30 + r() * 40}%)`;
        g.fillRect(x, y + rh * 0.38, w - 2, rh * 0.5);
        g.fillStyle = `hsl(${20 + r() * 20},${30 + r() * 30}%,${25 + r() * 45}%)`;
        g.beginPath();
        g.arc(x + w / 2 - 1, y + rh * 0.3, rh * 0.15, 0, Math.PI * 2);
        g.fill();
      }
      x += w;
    }
  }
  return toTex(c);
}

export function checker() {
  const W = 512, H = 64;
  const { c, g } = make(W, H);
  const n = 32, s = W / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#111' : '#eee';
      g.fillRect(i * s, j * (H / 4), s, H / 4);
    }
  return toTex(c, { repeat: false });
}

// 27 m x 27 m of parking with two rows of stalls.
export function parking() {
  const W = 1024;
  const { c, g } = make(W, W);
  const r = rng(20);
  const real = asphaltPhoto(g, W, W, 27, 27, r, '#37383b', 16000);
  const p = W / 27;
  if (real) g.globalAlpha = 0.86;
  g.fillStyle = '#cfcfc8';
  for (let x = 0; x < 27; x += 2.7) {
    g.fillRect(x * p, 0, 0.12 * p, 5.5 * p);
    g.fillRect(x * p, W - 5.5 * p, 0.12 * p, 5.5 * p);
    g.fillRect(x * p, 10.5 * p, 0.12 * p, 6 * p);
  }
  return toTex(c);
}

// Building facades: 8 bays x 8 floors (28 m x 28 m) per tile; colour + lit windows.
export function facade(variant, seed) {
  const S = 512, n = 8, cell = S / n;
  const a = make(S, S), b = make(S, S);
  const g = a.g, e = b.g;
  const r = rng(seed);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  const lit = (x, y, w, h, p, palette) => {
    if (r() < p) {
      const col = palette[Math.floor(r() * palette.length)];
      e.fillStyle = col;
      e.globalAlpha = 0.55 + r() * 0.45;
      e.fillRect(x, y, w, h);
      e.globalAlpha = 1;
    }
  };
  const warm = ['#ffc27a', '#f5c890', '#ffb060', '#f0dcb0'];
  const cool = ['#a8c4e8', '#94b4dc', '#c4d4e8'];
  if (variant === 0) {
    g.fillStyle = '#26323e';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const gr = g.createLinearGradient(0, j * cell, 0, (j + 1) * cell);
        gr.addColorStop(0, '#3e5669');
        gr.addColorStop(1, '#1c2733');
        g.fillStyle = gr;
        g.fillRect(i * cell + 2, j * cell + 6, cell - 4, cell - 8);
        lit(i * cell + 2, j * cell + 6, cell - 4, cell - 8, j === n - 1 ? 0.15 : 0.32, cool);
      }
    g.fillStyle = '#8a959e';
    for (let j = 0; j <= n; j++) g.fillRect(0, j * cell, S, 5);
  } else if (variant === 1) {
    g.fillStyle = '#74402f';
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 4)
      for (let x = (y / 4) % 2 ? 0 : 6; x < S; x += 12) {
        g.fillStyle = `rgba(${90 + r() * 50},${45 + r() * 25},${30 + r() * 20},0.6)`;
        g.fillRect(x, y, 11, 3);
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = i * cell + 18, y = j * cell + 14, w = cell - 36, h = cell - 26;
        g.fillStyle = '#d9d2c4';
        g.fillRect(x - 3, y - 3, w + 6, h + 6);
        g.fillStyle = '#161b22';
        g.fillRect(x, y, w, h);
        if (r() < 0.3) {
          g.fillStyle = `hsl(${r() * 60},40%,35%)`;
          g.fillRect(x, y, w, h * 0.35);
        }
        lit(x, y, w, h, 0.34, warm);
      }
  } else if (variant === 2) {
    g.fillStyle = '#8b8780';
    g.fillRect(0, 0, S, S);
    speckle(g, S, S, 6000, 100, 170, r, 0.4);
    for (let j = 0; j < n; j++) {
      const y = j * cell + cell * 0.3, h = cell * 0.45;
      g.fillStyle = '#1d242c';
      g.fillRect(0, y, S, h);
      g.fillStyle = '#5d636a';
      for (let i = 0; i <= n * 2; i++) g.fillRect(i * (cell / 2), y, 3, h);
      for (let i = 0; i < n * 2; i++) lit(i * (cell / 2) + 3, y, cell / 2 - 3, h, 0.28, warm);
    }
  } else {
    g.fillStyle = '#1e2024';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = i * cell + cell * 0.32, y = j * cell + 6, w = cell * 0.36, h = cell - 12;
        g.fillStyle = '#2f3a44';
        g.fillRect(x, y, w, h);
        lit(x, y, w, h, 0.3, r() < 0.5 ? cool : ['#9ff4ff', '#ffe0b0']);
      }
    g.fillStyle = '#3a3e44';
    for (let j = 0; j <= n; j++) g.fillRect(0, j * cell, S, 3);
  }
  return { map: toTex(a.c), emissive: toTex(b.c) };
}

// Real brick walls: 4 bays x 4 floors (14 m x 14 m) per tile, drawn on the brick
// photos at 73 px a metre, with stone surrounds, sills and lintels, white frames
// and glass. Colour, normal (flat where it isn't brick) and roughness (glass is
// near mirror-smooth, so it shows the sky) line up pixel for pixel; lit windows go
// in the emissive map. Variant 1 is red brick with sash windows, variant 2 old
// brick with ribbon windows (a converted warehouse). Null if the photos didn't load.
export const BRICK_TILE = 14, BRICK_BAYS = 4;
export function brickFacade(variant, seed, S = 1024) {
  const name = variant === 1 ? 'brick' : 'oldbrick';
  const tileM = variant === 1 ? BRICK_M : OLDBRICK_M;
  const col = make(S, S), nor = make(S, S), rough = make(S, S / 2), em = make(S / 4, S / 4);
  const px = (S / BRICK_TILE) * tileM;
  if (!tilePhoto(col.g, name, 'col', 0, 0, S, S, px, px)) return null;
  tilePhoto(nor.g, name, 'nor', 0, 0, S, S, px, px);
  tilePhoto(rough.g, name, 'rough', 0, 0, S, S / 2, px, px / 2);
  const r = rng(seed), n = BRICK_BAYS, cell = S / n;
  em.g.fillStyle = '#000';
  em.g.fillRect(0, 0, S / 4, S / 4);
  // One rectangle in all three maps: colour, roughness (0-1) and a flat normal.
  const rect = (x, y, w, h, color, ro) => {
    col.g.fillStyle = color;
    col.g.fillRect(x, y, w, h);
    nor.g.fillStyle = '#8080ff';
    nor.g.fillRect(x, y, w, h);
    const v = Math.round(ro * 255);
    rough.g.fillStyle = `rgb(${v},${v},${v})`;
    rough.g.fillRect(x, y / 2, w, h / 2);
  };
  // A stone ledge with a bevel: lit from above in the normal map.
  const ledge = (x, y, w, h, color) => {
    rect(x, y, w, h, color, 0.75);
    nor.g.fillStyle = '#80b0e8';
    nor.g.fillRect(x, y, w, h * 0.35);
    nor.g.fillStyle = '#8050e8';
    nor.g.fillRect(x, y + h * 0.7, w, h * 0.3);
  };
  const glass = (x, y, w, h, warm) => {
    const gr = col.g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#26303a');
    gr.addColorStop(1, '#10151b');
    rect(x, y, w, h, '#1b222a', 0.16);
    col.g.fillStyle = gr;
    col.g.fillRect(x, y, w, h);
    // Curtains or blinds in some, half drawn.
    if (r() < 0.3) {
      const ch = h * (0.15 + r() * 0.35);
      rect(x, y, w, ch, r() < 0.5 ? `hsl(${30 + r() * 30},${20 + r() * 25}%,${55 + r() * 25}%)` : `hsl(${r() * 360},25%,${30 + r() * 20}%)`, 0.9);
    }
    if (r() < 0.32) {
      em.g.fillStyle = warm[Math.floor(r() * warm.length)];
      em.g.globalAlpha = 0.55 + r() * 0.45;
      em.g.fillRect(x / 4, y / 4, w / 4, h / 4);
      em.g.globalAlpha = 1;
    }
  };
  const warm = ['#ffc27a', '#f5c890', '#ffb060', '#f0dcb0'];
  const k = cell / 64; // the old drawn facade's units
  if (variant === 1) {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = i * cell + 18 * k, y = j * cell + 14 * k, w = cell - 36 * k, h = cell - 26 * k;
        const s = 3.5 * k; // stone surround
        rect(x - s, y - s, w + 2 * s, h + 2 * s, '#c9bfae', 0.7);
        ledge(x - s * 2, y - s * 3.2, w + s * 4, s * 2.2, '#d4cbbb'); // lintel
        ledge(x - s * 1.6, y + h + s * 0.6, w + s * 3.2, s * 1.8, '#d9d1c2'); // sill
        glass(x, y, w, h, warm);
        // Sash frame: outline, a meeting rail and a centre bar.
        const f = 1.6 * k;
        const frame = (fx, fy, fw, fh) => rect(fx, fy, fw, fh, '#ece8e0', 0.45);
        frame(x, y, w, f);
        frame(x, y + h - f, w, f);
        frame(x, y, f, h);
        frame(x + w - f, y, f, h);
        frame(x, y + h * 0.5 - f / 2, w, f);
        frame(x + w / 2 - f / 2, y, f, h);
      }
  } else {
    for (let j = 0; j < n; j++) {
      const y = j * cell + cell * 0.3, h = cell * 0.45;
      ledge(0, y - 5 * k, S, 4.5 * k, '#b8b2a6'); // concrete lintel band
      ledge(0, y + h, S, 3.5 * k, '#c2bcb0'); // sill
      for (let i = 0; i < n * 2; i++) glass(i * (cell / 2), y, cell / 2, h, warm);
      for (let i = 0; i <= n * 2; i++) rect(i * (cell / 2) - 2 * k, y, 4 * k, h, '#3a3f45', 0.4); // steel mullions
    }
  }
  const map = toTex(col.c);
  const normalMap = toTex(nor.c, { srgb: false });
  const roughnessMap = toTex(rough.c, { srgb: false });
  return { map, normalMap, roughnessMap, emissive: toTex(em.c) };
}

export function neonSign(text, color) {
  const W = 512, H = 128;
  const { c, g } = make(W, H);
  g.fillStyle = '#07070a';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.strokeRect(8, 8, W - 16, H - 16);
  g.font = 'bold 76px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(text, W / 2, H / 2 + 4);
  g.shadowBlur = 30;
  g.fillStyle = color;
  g.globalAlpha = 0.6;
  g.fillText(text, W / 2, H / 2 + 4);
  return toTex(c, { repeat: false });
}

// Door panel for the race cars: number + sponsor.
export function doorPanel(number, sponsor, accent) {
  const W = 512, H = 256;
  const { c, g } = make(W, H);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f4f0';
  g.beginPath();
  g.roundRect(150, 10, 212, 190, 26);
  g.fill();
  g.font = 'italic 900 170px "Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = accent;
  g.strokeText(String(number), 256, 112);
  g.fillStyle = '#111';
  g.fillText(String(number), 256, 112);
  g.fillStyle = 'rgba(0,0,0,0.75)';
  g.fillRect(0, 208, W, 44);
  g.font = 'italic 800 36px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillStyle = '#fff';
  g.fillText(sponsor, 256, 232);
  return toTex(c, { repeat: false });
}

// Police door panel: white door with POLICE lettering.
export function policeDoor() {
  const W = 512, H = 128;
  const { c, g } = make(W, H);
  g.fillStyle = '#f2f3f5';
  g.beginPath();
  g.roundRect(8, 6, W - 16, H - 12, 14);
  g.fill();
  g.fillStyle = '#0f1d3a';
  g.font = '900 74px "Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('POLICE', W / 2 + 34, H / 2 + 4);
  // Star badge.
  g.fillStyle = '#c9a227';
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 17 : 40;
    g.lineTo(96 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  return toTex(c, { repeat: false });
}

export function roofNumber(number) {
  const W = 256;
  const { c, g } = make(W, W);
  g.clearRect(0, 0, W, W);
  g.font = 'italic 900 200px "Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 14;
  g.strokeStyle = '#111';
  g.strokeText(String(number), W / 2, W / 2 + 8);
  g.fillStyle = '#fff';
  g.fillText(String(number), W / 2, W / 2 + 8);
  return toTex(c, { repeat: false });
}

export function radialGlow() {
  const W = 128;
  const { c, g } = make(W, W);
  const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, W);
  return toTex(c, { repeat: false });
}

export function softShadow() {
  const W = 128;
  const { c, g } = make(W, W);
  const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)');
  gr.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, W);
  return toTex(c, { repeat: false });
}

export function textBanner(text, bg, fg, w = 1024, h = 128) {
  const { c, g } = make(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.font = `italic 900 ${Math.floor(h * 0.62)}px "Avenir Next Condensed", "Arial Narrow", Impact, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fg;
  g.fillText(text, w / 2, h / 2 + 4);
  return toTex(c, { repeat: false });
}

export function makeCanvas(w, h) {
  return make(w, h);
}
export { toTex };

// --------------------------------------------------------------------------- street level

// Ground-floor shops: a 4 x 4 atlas, each cell one 7 m x 3.3 m storefront
// (sign band on top, glass, door, kickplate). Colour map + emissive map.
export const SHOPS = [
  // name, sign bg, sign text, interior light (null = closed for the night), kind
  ['DELI', '#1d1f22', '#ffd27a', '#ffd9a0'],
  ['PHARMACY', '#f2f2ee', '#c8102e', '#eef4ff'],
  ['LAUNDROMAT', '#16324f', '#cfe8ff', '#d8ecff'],
  ['CAFE', '#2b1d14', '#f3d3a3', null],
  ['NAIL SALON', '#f4d7e3', '#b0306a', null],
  ['PAWN SHOP', '#111', '#ffcc00', '#ffe3a8'],
  ['CHECKS CASHED', '#0f5132', '#e8ffe8', '#e6fff0'],
  ['PHONE REPAIR', '#101826', '#5fd3ff', '#d6f2ff'],
  ['CORNER STORE', '#7a1712', '#fff0d0', '#fff1d8'],
  ['BAKERY', '#efe4cf', '#6b3a1e', null],
  ['DRY CLEANERS', '#1b2a4a', '#ffffff', null],
  ['WINE & SPIRITS', '#141414', '#ff5a5a', '#ffd6b0'],
  ['NOODLE HOUSE', '#8c1c13', '#ffd34d', '#ffc890'],
  ['BARBER', '#f4f4f0', '#1e3f8a', null],
  ['', null, null, null], // roll-down shutter
  ['FOR LEASE', null, null, null], // empty unit
];
export function shopAtlas() {
  const CW = 256, CH = 128, NX = 4;
  const a = make(CW * 4, CH * 4), b = make(CW * 4, CH * 4);
  const g = a.g, e = b.g;
  const r = rng(404);
  e.fillStyle = '#000';
  e.fillRect(0, 0, CW * 4, CH * 4);
  const font = (px) => `bold ${px}px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif`;
  SHOPS.forEach(([name, bg, fg, inner], k) => {
    const ox = (k % NX) * CW, oy = Math.floor(k / NX) * CH;
    g.save(); e.save();
    g.beginPath(); g.rect(ox, oy, CW, CH); g.clip();
    e.beginPath(); e.rect(ox, oy, CW, CH); e.clip();
    // Frame and kickplate.
    g.fillStyle = '#1a1b1d';
    g.fillRect(ox, oy, CW, CH);
    g.fillStyle = '#3a3532';
    g.fillRect(ox, oy + 110, CW, 18);
    if (!bg && !name) {
      // Roll-down shutter with tags.
      g.fillStyle = '#6d6f72';
      g.fillRect(ox + 4, oy + 8, CW - 8, 118);
      for (let y = oy + 8; y < oy + 126; y += 4) {
        g.fillStyle = `rgba(0,0,0,${0.18 + r() * 0.12})`;
        g.fillRect(ox + 4, y, CW - 8, 1);
      }
      for (let t = 0; t < 4; t++) {
        g.strokeStyle = ['#d63a3a', '#2a2a2a', '#3a7bd6', '#e0e0e0', '#8a3ad6'][Math.floor(r() * 5)];
        g.lineWidth = 3 + r() * 4;
        g.beginPath();
        let x = ox + 20 + r() * 180, y = oy + 40 + r() * 60;
        g.moveTo(x, y);
        for (let s = 0; s < 6; s++) g.quadraticCurveTo(x + r() * 30 - 5, y - 30 + r() * 60, (x += 8 + r() * 18), y + r() * 20 - 10);
        g.stroke();
      }
      g.restore(); e.restore();
      return;
    }
    // Sign band.
    const lease = name === 'FOR LEASE';
    g.fillStyle = lease ? '#2a2a2c' : bg;
    g.fillRect(ox + 2, oy + 2, CW - 4, 26);
    if (!lease) {
      g.font = font(name.length > 11 ? 17 : 21);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = fg;
      g.fillText(name, ox + CW / 2, oy + 16);
      // Lit letters (or a backlit box) on the emissive map.
      e.font = g.font;
      e.textAlign = 'center';
      e.textBaseline = 'middle';
      if (r() < 0.4) {
        e.fillStyle = bg;
        e.globalAlpha = 0.35;
        e.fillRect(ox + 2, oy + 2, CW - 4, 26);
        e.globalAlpha = 1;
      }
      e.fillStyle = fg;
      e.fillText(name, ox + CW / 2, oy + 16);
    }
    // Glass, door and mullions.
    const doorLeft = r() < 0.5;
    const gx0 = ox + 8, gx1 = ox + CW - 8, gy0 = oy + 34, gy1 = oy + 108;
    const dx0 = doorLeft ? gx0 : gx1 - 34, dx1 = dx0 + 34;
    const glass = (x0, y0, x1, y1) => {
      const gr = g.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, '#20262d');
      gr.addColorStop(1, '#0c0f12');
      g.fillStyle = gr;
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      if (inner) {
        // Ceiling lights wash the back wall; shelves and goods stand out against it.
        const lg = e.createLinearGradient(0, y0, 0, y1);
        lg.addColorStop(0, inner);
        lg.addColorStop(0.45, inner);
        lg.addColorStop(1, 'rgba(40,36,30,1)');
        e.globalAlpha = 0.42;
        e.fillStyle = lg;
        e.fillRect(x0, y0, x1 - x0, y1 - y0);
        e.globalAlpha = 1;
        e.fillStyle = 'rgba(255,255,255,0.35)';
        for (let q = x0 + 10; q < x1 - 10; q += 40) e.fillRect(q, y0 + 2, 22, 2);
        for (let s = y0 + 22; s < y1 - 8; s += 16 + r() * 5) {
          for (let q = x0 + r() * 6; q < x1 - 4; q += 4 + r() * 6) {
            e.fillStyle = `rgba(${10 + r() * 30},${10 + r() * 25},${10 + r() * 20},${0.35 + r() * 0.3})`;
            e.fillRect(q, s - 5 - r() * 3, 2 + r() * 4, 7);
          }
          e.fillStyle = 'rgba(0,0,0,0.55)';
          e.fillRect(x0, s + 2, x1 - x0, 2);
        }
        // A counter in front.
        e.fillStyle = 'rgba(0,0,0,0.6)';
        e.fillRect(x0 + (x1 - x0) * 0.15, y1 - 16, (x1 - x0) * 0.45, 16);
      } else if (!lease && r() < 0.6) {
        // Closed: a dim security light at the back.
        e.fillStyle = 'rgba(120,140,170,0.12)';
        e.fillRect(x0 + (x1 - x0) * 0.3, y0 + 6, (x1 - x0) * 0.4, 10);
      }
    };
    glass(doorLeft ? dx1 + 4 : gx0, gy0, doorLeft ? gx1 : dx0 - 4, gy1);
    glass(dx0 + 3, gy0 - 2, dx1 - 3, oy + 124); // door glass runs to the ground
    g.fillStyle = '#2b2d30';
    g.fillRect(dx0, gy0 - 4, 3, 94);
    g.fillRect(dx1 - 3, gy0 - 4, 3, 94);
    const ws = doorLeft ? dx1 + 4 : gx0, we = doorLeft ? gx1 : dx0 - 4;
    const panes = Math.max(2, Math.round((we - ws) / 64));
    for (let p = 1; p < panes; p++) {
      const x = ws + ((we - ws) * p) / panes;
      g.fillRect(x - 1.5, gy0, 3, gy1 - gy0);
      e.fillStyle = '#000';
      e.fillRect(x - 1.5, gy0, 3, gy1 - gy0);
    }
    g.fillRect(ox, gy0 - 4, CW, 4);
    // Window extras: a neon OPEN sign, posters, or the lease notice.
    if (lease) {
      g.fillStyle = '#e9e6dc';
      g.fillRect(ox + CW / 2 - 40, oy + 56, 80, 30);
      g.font = font(15);
      g.textAlign = 'center';
      g.fillStyle = '#b3261e';
      g.fillText('FOR LEASE', ox + CW / 2, oy + 72);
      e.fillStyle = 'rgba(40,40,40,1)';
      e.fillRect(ox + CW / 2 - 40, oy + 56, 80, 30);
    } else if (inner && r() < 0.7) {
      const x = doorLeft ? gx1 - 50 : gx0 + 8, y = oy + 46;
      e.font = font(16);
      e.textAlign = 'left';
      e.textBaseline = 'middle';
      e.fillStyle = r() < 0.5 ? '#ff3b3b' : '#3bd1ff';
      e.fillText('OPEN', x, y);
      g.font = e.font;
      g.textAlign = 'left';
      g.fillStyle = '#ff9a9a';
      g.fillText('OPEN', x, y);
    } else {
      for (let p = 0; p < 2; p++) {
        g.fillStyle = `hsl(${r() * 360},45%,${45 + r() * 20}%)`;
        g.fillRect(ws + 10 + p * 46 + r() * 10, gy0 + 20 + r() * 10, 30, 40);
      }
    }
    g.restore(); e.restore();
  });
  const map = toTex(a.c, { repeat: false }), emissive = toTex(b.c, { repeat: false });
  return { map, emissive };
}

// Awning canvas: four colourways stacked; u repeats every metre (two stripes).
export function awnings() {
  const { c, g } = make(64, 128);
  const ways = [['#1f5b3a', '#e8e2d0'], ['#8f1d1d', '#efe8da'], ['#1d3557', '#e9e4d6'], ['#2b2b2b', '#2b2b2b']];
  ways.forEach(([p, q], k) => {
    for (let s = 0; s < 4; s++) {
      g.fillStyle = s % 2 ? q : p;
      g.fillRect(s * 16, k * 32, 16, 32);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, k * 32 + 26, 64, 6);
  });
  const t = toTex(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Fire escape: u 0-0.5 railing (rails run along u, bars repeat along v),
// 0.5-0.75 stair treads (repeat along v), 0.75-1 solid steel. Alpha-tested.
export function fireEscape() {
  const W = 128;
  const { c, g } = make(W, W);
  g.clearRect(0, 0, W, W);
  g.fillStyle = '#26282b';
  g.fillRect(0, 0, 6, W);
  g.fillRect(30, 0, 3, W);
  g.fillRect(58, 0, 6, W);
  for (let y = 0; y < W; y += 8) g.fillRect(0, y, 64, 2);
  for (let y = 0; y < W; y += 10) g.fillRect(64, y, 32, 5);
  g.fillRect(64, 0, 3, W);
  g.fillRect(93, 0, 3, W);
  g.fillStyle = '#2c2e31';
  g.fillRect(96, 0, 32, W);
  const t = toTex(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  return t;
}

// Road wear decals: manhole, patch, cracks, oil stain (2 x 2 atlas, alpha).
export function roadDecals() {
  const W = 512, H = 256;
  const { c, g } = make(W, W);
  const r = rng(515);
  // 0: manhole cover
  let cx = H / 2, cy = H / 2;
  g.fillStyle = '#1c1c1d';
  g.beginPath(); g.arc(cx, cy, 104, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#3a3a3b';
  g.lineWidth = 5;
  for (let rad = 30; rad < 100; rad += 18) { g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.stroke(); }
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20); g.lineTo(cx + Math.cos(a) * 100, cy + Math.sin(a) * 100); g.stroke(); }
  g.strokeStyle = '#555';
  g.lineWidth = 8;
  g.beginPath(); g.arc(cx, cy, 106, 0, Math.PI * 2); g.stroke();
  // 1: patch (a darker, smoother rectangle with a sealed seam)
  cx = H + H / 2;
  g.fillStyle = 'rgba(18,18,20,0.72)';
  g.beginPath();
  g.moveTo(H + 26, 40); g.lineTo(2 * H - 30, 34); g.lineTo(2 * H - 22, H - 44); g.lineTo(H + 34, H - 30); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(8,8,8,0.9)';
  g.lineWidth = 5;
  g.stroke();
  // 2: crack network
  g.strokeStyle = 'rgba(10,10,10,0.9)';
  g.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    let x = 20 + r() * 216, y = H + 20 + r() * 216;
    g.lineWidth = 1.5 + r() * 2.5;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      x = Math.min(250, Math.max(6, x + (r() - 0.5) * 60));
      y = Math.min(H + 250, Math.max(H + 6, y + (r() - 0.5) * 60));
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // 3: oil stain
  cx = H + H / 2; cy = H + H / 2;
  for (let k = 0; k < 6; k++) {
    const x = cx + (r() - 0.5) * 80, y = cy + (r() - 0.5) * 120, rad = 30 + r() * 50;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(6,6,8,0.55)');
    gr.addColorStop(1, 'rgba(6,6,8,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return toTex(c, { repeat: false });
}

// Bus-shelter ad panels: three generic posters in one strip, drawn to glow.
export function adPanels() {
  const W = 384, H = 256;
  const { c, g } = make(W, H);
  const looks = [
    ['#0e2a47', '#ffd23f', 'CITY', 'TRANSIT'],
    ['#f3efe6', '#d1342f', 'COLD', 'BREW'],
    ['#1b1b1b', '#7cf0c8', 'NIGHT', 'MARKET'],
  ];
  looks.forEach(([bg, fg, l1, l2], k) => {
    const x = k * 128;
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, bg);
    gr.addColorStop(1, '#000');
    g.fillStyle = gr;
    g.fillRect(x, 0, 128, H);
    g.fillStyle = fg;
    g.beginPath(); g.arc(x + 64, 92, 38, 0, Math.PI * 2); g.fill();
    g.font = 'bold 26px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText(l1, x + 64, 176);
    g.fillText(l2, x + 64, 206);
  });
  return toTex(c, { repeat: false });
}
