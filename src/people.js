// People for the school run: Mia (8), Leo (6) and you, the parent. Built in code
// from simple shapes and drawn textures (no downloaded models). Each is a jointed
// figure facing +z with its feet on y = 0: hips, spine, neck and head, arms to the
// hands, legs to the shoes. pose() sets walking, running, sitting, driving and
// reaching. Faces have real eyes that blink and look around, and an expression drawn
// on the face (mood 0 fine, 1 worried, 2 scared) with a mouth that moves as they talk.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const CAST = {
  mia: { name: 'Mia', kid: true, h: 1.26, skin: '#eab48d', hair: '#3a2215', style: 'pony', tie: '#ff4f9a', coat: '#8458d4', trim: '#f2edf8', legs: '#2a2e48', shoe: '#f3f3f5', shoeTrim: '#ff4f9a', pack: '#25b0a0', iris: '#6a4320', lip: '#cf7a72' },
  leo: { name: 'Leo', kid: true, h: 1.15, skin: '#f2c8a4', hair: '#b4853f', style: 'short', coat: '#2f9157', trim: '#203027', legs: '#3d5f95', shoe: '#2b63cc', shoeTrim: '#f3f3f5', pack: '#e4492e', iris: '#4f86b8', lip: '#d4847a', freckles: true },
  parent: { name: 'You', kid: false, h: 1.76, skin: '#deaa84', hair: '#2b1e17', style: 'adult', coat: '#3f444b', trim: '#8c2f2f', legs: '#283246', shoe: '#2c2119', shoeTrim: '#1b1512', iris: '#4b3a28', lip: '#b8746a', longCoat: true },
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- proportions

function dims(s) {
  const h = s.h, kid = s.kid;
  const headH = kid ? h / 6.1 : h / 7.4; // chin to crown: children have big heads
  const R = headH / 2.1;
  const neck = kid ? 0.03 : 0.065, ankle = kid ? 0.05 : 0.075;
  const leg = h * (kid ? 0.45 : 0.49); // hip joint height
  const thigh = (leg - ankle) * 0.52, shin = leg - ankle - thigh;
  const T = h - leg - neck - headH; // hip joint to the base of the neck
  const shoulder = h * (kid ? 0.1 : 0.098);
  const hipX = h * (kid ? 0.05 : 0.048);
  const chestR = shoulder * (kid ? 1.08 : 1.0);
  return {
    h, kid, headH, R, neck, ankle, leg, thigh, shin, T, shoulder, hipX, chestR,
    hipR: hipX * (kid ? 2.2 : 2.0),
    dz: kid ? 0.74 : 0.62, // torso depth over width
    neckR: R * (kid ? 0.34 : 0.38),
    upper: h * 0.175, fore: h * 0.15, hand: h * (kid ? 0.055 : 0.06),
    limb: kid ? 0.04 : 0.05,
    sy: kid ? 1.04 : 1.1, // head stretch
  };
}

// Face layout, in angles on the head sphere: az from the front towards the person's
// left, el up from the equator.
function layout(kid) {
  return kid
    ? { eyeAz: 0.3, eyeEl: -0.04, rE: 0.148, browEl: 0.23, noseEl: -0.2, nose: 0.12, mouthEl: -0.43, mouthW: 0.15 }
    : { eyeAz: 0.29, eyeEl: 0.04, rE: 0.115, browEl: 0.31, noseEl: -0.17, nose: 0.15, mouthEl: -0.47, mouthW: 0.17 };
}

function shapeHead(v, kid) {
  const r = v.length() || 1, ny = v.y / r;
  let x = v.x * (kid ? 0.9 : 0.84), y = v.y * (kid ? 1.04 : 1.1), z = v.z;
  if (ny < 0) {
    const k = -ny;
    x *= 1 - (kid ? 0.2 : 0.22) * k * k; // narrower jaw and chin
    y *= kid ? 0.9 : 0.96; // and a shorter lower face
    if (z > 0) z *= 1 - 0.05 * k;
  }
  if (z < 0) z *= kid ? 1.07 : 1.05; // the back of the skull
  return v.set(x, y, z);
}
const dirOf = (az, el, r = 1) => new THREE.Vector3(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r);

// ---------------------------------------------------------------- textures

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const shared = {};

// Hair: fine light and dark strands running down from the crown.
function strandTex() {
  if (shared.strand) return shared.strand;
  const t = canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#d8d8d8';
    g.fillRect(0, 0, W, H);
    const r = rng(7);
    for (let i = 0; i < 1400; i++) {
      const x = r() * W, y = r() * H, len = 20 + r() * 90, dark = r() < 0.6;
      g.strokeStyle = dark ? `rgba(0,0,0,${0.08 + r() * 0.22})` : `rgba(255,255,255,${0.12 + r() * 0.3})`;
      g.lineWidth = 0.6 + r() * 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (r() - 0.5) * 6, y + len / 2, x + (r() - 0.5) * 4, y + len);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 1);
  return (shared.strand = t);
}

// Puffer jacket: quilted bands (light in the middle, a dark stitched seam between).
// The same image is the bump map. `zip`: a zip down the front (u = 0).
function quiltTex(zip, bands) {
  const key = 'quilt' + zip + bands;
  if (shared[key]) return shared[key];
  const t = canvasTex(64, 256, (g, W, H) => {
    const bh = H / bands;
    for (let b = 0; b < bands; b++) {
      const gr = g.createLinearGradient(0, b * bh, 0, (b + 1) * bh);
      gr.addColorStop(0, '#6e6e6e');
      gr.addColorStop(0.18, '#e0e0e0');
      gr.addColorStop(0.5, '#ffffff');
      gr.addColorStop(0.82, '#d8d8d8');
      gr.addColorStop(1, '#5e5e5e');
      g.fillStyle = gr;
      g.fillRect(0, b * bh, W, bh);
    }
    if (zip) {
      g.fillStyle = '#2a2a2a';
      g.fillRect(0, 0, 2, H);
      g.fillRect(W - 2, 0, 2, H);
    }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (shared[key] = t);
}

// Wool coat: a fine woven noise.
function woolTex() {
  if (shared.wool) return shared.wool;
  const t = canvasTex(128, 128, (g, W, H) => {
    const img = g.createImageData(W, H), r = rng(3);
    for (let i = 0; i < W * H; i++) {
      const v = 205 + r() * 50 + ((i % W) % 4 < 2 ? 6 : -6);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return (shared.wool = t);
}

// An eyeball, looking down +z (u = 0.25): white, an iris with fine spokes, the pupil
// and a catch light.
function eyeTex(iris) {
  const key = 'eye' + iris;
  if (shared[key]) return shared[key];
  return (shared[key] = canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = '#f3efe9';
    g.fillRect(0, 0, W, H);
    const x = W * 0.25, y = H / 2, ri = 0.5 * (W / TAU);
    const gr = g.createRadialGradient(x, y, ri * 0.2, x, y, ri);
    gr.addColorStop(0, iris);
    gr.addColorStop(0.75, iris);
    gr.addColorStop(1, '#1a120c');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, ri, ri, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 1;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * TAU;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * ri * 0.4, y + Math.sin(a) * ri * 0.4);
      g.lineTo(x + Math.cos(a) * ri * 0.92, y + Math.sin(a) * ri * 0.92);
      g.stroke();
    }
    g.fillStyle = '#080605';
    g.beginPath();
    g.ellipse(x, y, ri * 0.42, ri * 0.42, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(x - ri * 0.32, y - ri * 0.34, ri * 0.16, ri * 0.16, 0, 0, TAU);
    g.fill();
  }));
}

// The face, painted on the head sphere: skin shading, brows, nose, lips, cheeks.
// Brows and mouth change with mood; mouth: 0 shut, 1 a little open, 2 open (talking).
function drawFace(f, s, L, mood, mouth) {
  const key = mood + ':' + mouth;
  if (f.key === key) return;
  f.key = key;
  const { g, W, H } = f;
  const S = W / TAU;
  const X = (az) => (0.25 + az / TAU) * W, Y = (el) => (0.5 - el / Math.PI) * H;
  const blob = (az, el, r, rgb, a) => {
    const x = X(az), y = Y(el), rr = r * S;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr);
  };
  const oval = (az, el, rx, ry) => {
    g.beginPath();
    g.ellipse(X(az), Y(el), rx * S, ry * S, 0, 0, TAU);
  };
  g.fillStyle = s.skin;
  g.fillRect(0, 0, W, H);
  blob(0, 0.35, 0.5, '255,240,226', 0.16);
  blob(0, -0.1, 0.18, '255,238,224', 0.12);
  for (const k of [-1, 1]) {
    blob(k * 0.42, -0.22, 0.18, '232,110,104', s.kid ? 0.26 : 0.1);
    blob(k * L.eyeAz, L.eyeEl + 0.03, 0.17, '110,58,50', 0.18);
  }
  const sh = g.createLinearGradient(0, Y(-0.6), 0, Y(-1.0));
  sh.addColorStop(0, 'rgba(90,42,32,0)');
  sh.addColorStop(1, 'rgba(90,42,32,0.38)');
  g.fillStyle = sh;
  g.fillRect(0, Y(-0.6), W, Y(-1.0) - Y(-0.6));
  if (s.freckles) {
    const r = rng(11);
    g.fillStyle = 'rgba(158,84,46,0.42)';
    for (let i = 0; i < 46; i++) {
      const az = (r() - 0.5) * 0.9, el = -0.08 - r() * 0.2 + Math.abs(az) * 0.1;
      oval(az, el, 0.005 + r() * 0.006, 0.005 + r() * 0.005);
      g.fill();
    }
  }
  // Brows: inner end, middle and outer end lifted by mood.
  const lift = [[0, 0, -0.01], [0.055, 0.035, -0.02], [0.1, 0.075, 0.035]][mood];
  g.strokeStyle = s.kid ? mix(s.hair, s.skin, 0.25) : s.hair;
  g.lineCap = 'round';
  g.lineWidth = (s.kid ? 0.026 : 0.034) * S;
  for (const k of [-1, 1]) {
    const e = L.browEl;
    g.beginPath();
    g.moveTo(X(k * (L.eyeAz - 0.13)), Y(e + lift[0]));
    g.quadraticCurveTo(X(k * L.eyeAz), Y(e + 0.04 + lift[1]), X(k * (L.eyeAz + 0.15)), Y(e - 0.025 + lift[2]));
    g.stroke();
  }
  // Nose: shade under the tip, two nostrils.
  blob(0, L.noseEl - 0.075, 0.07, '120,60,50', 0.25);
  g.fillStyle = 'rgba(88,38,34,0.6)';
  for (const k of [-1, 1]) {
    oval(k * 0.034, L.noseEl - 0.07, 0.014, 0.008);
    g.fill();
  }
  // Mouth.
  const m = L.mouthEl, w = L.mouthW;
  blob(0, m + 0.085, 0.05, '150,80,70', 0.14);
  const open = mood === 2 ? Math.max(1, mouth) : mouth;
  if (open) {
    const ry = mood === 2 ? (open === 2 ? 0.08 : 0.062) : open === 2 ? 0.045 : 0.026;
    const rx = w * (mood === 2 ? 0.5 : open === 2 ? 0.52 : 0.46);
    const cy = m - ry * 0.3;
    g.fillStyle = s.lip;
    oval(0, cy, rx + 0.024, ry + 0.022);
    g.fill();
    g.fillStyle = '#3a100f';
    oval(0, cy, rx, ry);
    g.fill();
    g.save();
    oval(0, cy, rx, ry);
    g.clip();
    g.fillStyle = '#f1ede4';
    g.fillRect(X(-rx), Y(cy + ry), 2 * rx * S, ry * S * 0.6);
    g.fillStyle = '#b4545a';
    oval(0, cy - ry * 0.9, rx * 0.7, ry * 0.45);
    g.fill();
    g.restore();
  } else {
    const smile = mood === 0;
    g.fillStyle = s.lip;
    g.globalAlpha = 0.85;
    oval(0, m - 0.022, w * 0.6, 0.024);
    g.fill();
    oval(0, m + 0.012, w * 0.64, 0.015);
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(104,38,36,0.9)';
    g.lineWidth = 0.008 * S;
    const corner = smile ? 0.016 : -0.014;
    g.beginPath();
    g.moveTo(X(-w), Y(m + corner));
    g.quadraticCurveTo(X(0), Y(m + (smile ? -0.03 : 0.012)), X(w), Y(m + corner));
    g.stroke();
  }
  f.tex.needsUpdate = true;
}

function mix(a, b, t) {
  const A = new THREE.Color(a), B = new THREE.Color(b);
  return '#' + A.lerp(B, t).getHexString();
}

// ---------------------------------------------------------------- geometry

// A limb segment hanging from its joint: tapered, with a ball at the lower end.
function limbGeo(r0, r1, len) {
  const c = new THREE.CylinderGeometry(r0, r1, len, 14, 1, true);
  c.translate(0, -len / 2, 0);
  return c;
}
function ball(r) {
  return new THREE.SphereGeometry(r, 14, 10);
}

function torsoGeo(d, below) {
  const T = d.T, c = d.chestR, hp = d.hipR, w = c * 0.86, n = d.neckR;
  const pts = [
    [0, -below], [hp * 0.94, -below], [hp * 1.03, -below * 0.45], [hp, 0.05 * T], [w, 0.42 * T],
    [c, 0.7 * T], [c * 0.96, 0.84 * T], [c * 0.72, 0.96 * T], [n * 1.5, T], [n * 1.15, T + 0.02], [0, T + 0.02],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 28);
  g.scale(1, 1, d.dz);
  g.computeVertexNormals();
  return g;
}

// The head: a sphere shaped to a face, mapped so the face texture's centre (u 0.25)
// looks down +z.
function headGeo(d) {
  const g = new THREE.SphereGeometry(d.R, 48, 32);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    shapeHead(v.fromBufferAttribute(p, i), d.kid);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Hair: a cap over the head, pulled in under the skin below the hairline so its edge
// follows the hairline. Style sets the hairline and the volume.
const HAIRLINE = {
  //       front  temple  over ear  back (nape)
  pony: [0.5, 0.38, 0.22, -0.74],
  short: [0.47, 0.4, 0.2, -0.52],
  adult: [0.62, 0.48, 0.2, -0.58],
};
function hairline(style, az) {
  const [f, t, e, b] = HAIRLINE[style], a = Math.abs(az);
  const knots = [[0, f], [0.75, t], [1.3, e], [1.85, e], [2.5, b], [Math.PI, b]];
  for (let i = 1; i < knots.length; i++)
    if (a <= knots[i][0]) {
      const [a0, v0] = knots[i - 1], [a1, v1] = knots[i];
      return v0 + (v1 - v0) * ((a - a0) / (a1 - a0));
    }
  return b;
}
function hairGeo(d, style) {
  const g = new THREE.SphereGeometry(d.R, 80, 52);
  const p = g.attributes.position, v = new THREE.Vector3();
  const vol = style === 'short' ? 1.08 : style === 'pony' ? 1.04 : 1.055;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const az = Math.atan2(v.x, v.z), el = Math.asin(clamp(v.y, -1, 1));
    let hl = hairline(style, az);
    if (style === 'short' && Math.abs(az) < 0.6) hl -= 0.05 + 0.04 * Math.sin(az * 11); // a ragged fringe
    if (style === 'pony' && Math.abs(az) < 0.5) hl += 0.03 * Math.cos(az * 6); // a soft centre part
    let k = vol + (style === 'short' ? 0.025 * Math.sin(az * 9 + el * 7) * Math.sin(el * 11) : 0.006 * Math.sin(az * 23));
    if (el > 0.9) k += (el - 0.9) * (style === 'pony' ? 0.02 : 0.06);
    const below = hl - el;
    if (below > 0) k -= (k - 0.95) * Math.min(1, below / 0.06);
    shapeHead(v.multiplyScalar(d.R * k), d.kid);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Mia's ponytail: a lathed lock, thick under the tie and tapering to a tip.
function ponyGeo(len, r) {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(new THREE.Vector2(r * (0.6 + 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.4))) * Math.pow(1 - t, 0.6) + 0.001, -t * len));
  }
  const g = new THREE.LatheGeometry(pts, 14);
  g.computeVertexNormals();
  return g;
}

function bottleGroup() {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: 0xdfeaf0, transparent: true, opacity: 0.5, roughness: 0.06, metalness: 0.1 });
  const label = new THREE.MeshStandardMaterial({
    roughness: 0.6,
    map: canvasTex(256, 64, (c, W, H) => {
      c.fillStyle = '#f4f1ea';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#b3141d';
      c.fillRect(0, 0, W, 9);
      c.fillRect(0, H - 9, W, 9);
      c.fillStyle = '#1b1b1b';
      c.font = '900 30px "Avenir Next Condensed", Impact, sans-serif';
      c.textAlign = 'center';
      c.fillText('VODKA', W / 4, 44);
      c.fillText('VODKA', (3 * W) / 4, 44);
    }),
  });
  const cap = new THREE.MeshStandardMaterial({ color: 0xb3141d, roughness: 0.4, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.2, 16), glass);
  body.position.y = -0.17;
  const sh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 8, 0, TAU, 0, Math.PI / 2), glass);
  sh.position.y = -0.07;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.07, 12), glass);
  neck.position.y = -0.02;
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.08, 16, 1, true), label);
  lab.position.y = -0.17;
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 12), cap);
  c.position.y = 0.025;
  g.add(body, sh, neck, lab, c);
  return g;
}

// ---------------------------------------------------------------- the person

export function buildPerson(s) {
  const d = dims(s), L = layout(s.kid), R = d.R;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const M = {
    skin: std(s.skin, { roughness: 0.6 }),
    coat: s.longCoat
      ? std(s.coat, { map: woolTex(), roughness: 0.92 })
      : std(s.coat, { map: quiltTex(true, 7), bumpMap: quiltTex(true, 7), bumpScale: 3, roughness: 0.55 }),
    sleeve: s.longCoat
      ? std(s.coat, { map: woolTex(), roughness: 0.92 })
      : std(s.coat, { map: quiltTex(false, 5), bumpMap: quiltTex(false, 5), bumpScale: 3, roughness: 0.55 }),
    trim: std(s.trim, { roughness: 0.95 }),
    legs: std(s.legs, { roughness: 0.9 }),
    shoe: std(s.shoe, { roughness: 0.6 }),
    shoeTrim: std(s.shoeTrim, { roughness: 0.6 }),
    sole: std(s.kid ? '#f6f6f6' : '#141110', { roughness: 0.8 }),
    hair: std(s.hair, { map: strandTex(), roughness: 0.5 }),
  };
  const root = new THREE.Group();
  root.name = s.name;
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const joint = (parent, x, y, z) => {
    const j = new THREE.Group();
    j.position.set(x, y, z);
    parent.add(j);
    return j;
  };
  const J = {};
  J.hips = joint(root, 0, d.leg, 0);
  const pelvis = add(J.hips, ball(1), M.legs, 0, -0.01, 0);
  pelvis.scale.set(d.hipR * 0.95, 0.09, d.hipR * d.dz * 0.95);
  J.spine = joint(J.hips, 0, 0, 0);
  add(J.spine, torsoGeo(d, s.longCoat ? 0.3 : 0.09), M.coat);

  // Collar: a fur ring for Mia, a scarf for you, a rolled collar for Leo.
  const collar = add(J.spine, new THREE.TorusGeometry(d.neckR * 1.55, d.neckR * (s.style === 'pony' ? 0.62 : 0.45), 10, 22), s.longCoat ? M.trim : s.style === 'pony' ? M.trim : M.coat, 0, d.T + 0.005, 0);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, d.dz * 1.05, 1);
  if (s.kid) {
    // The hood, folded down behind the neck.
    const hood = add(J.spine, ball(1), M.coat, 0, d.T * 0.95, -d.chestR * d.dz * 0.78);
    hood.scale.set(R * 1.05, R * 0.5, R * 0.6);
  }

  // Neck and head.
  J.neck = joint(J.spine, 0, d.T, 0);
  add(J.neck, limbGeo(d.neckR, d.neckR * 1.08, d.neck + R * 0.6).translate(0, d.neck + R * 0.6, 0), M.skin);
  J.head = joint(J.neck, 0, d.neck, 0);
  const headC = joint(J.head, 0, 0.8 * R * d.sy, 0.01 * R);
  const face = { c: document.createElement('canvas'), key: '' };
  face.c.width = 1024;
  face.c.height = 512;
  face.g = face.c.getContext('2d');
  face.W = 1024;
  face.H = 512;
  face.tex = new THREE.CanvasTexture(face.c);
  face.tex.colorSpace = THREE.SRGBColorSpace;
  face.tex.anisotropy = 8;
  drawFace(face, s, L, 0, 0);
  add(headC, headGeo(d), std(0xffffff, { map: face.tex, roughness: 0.58 }));

  // Eyes: an eyeball each that turns to look, with upper and lower lids (and lashes)
  // that close to blink and open wide when scared.
  const rE = L.rE * R;
  const eyeMat = new THREE.MeshStandardMaterial({ map: eyeTex(s.iris), roughness: 0.15 });
  const lashMat = std('#1c120c', { roughness: 0.9 });
  const eyes = [], lids = [];
  for (const k of [1, -1]) {
    const c = shapeHead(dirOf(k * L.eyeAz, L.eyeEl, R - rE * 0.5), s.kid);
    const eye = add(headC, new THREE.SphereGeometry(rE, 24, 16), eyeMat, c.x, c.y, c.z);
    eye.castShadow = false;
    eyes.push(eye);
    const lidG = joint(headC, c.x, c.y, c.z);
    const up = add(lidG, new THREE.SphereGeometry(rE * 1.06, 22, 8, 0, TAU, 0, 1.0), M.skin);
    up.castShadow = false;
    const lash = new THREE.Mesh(new THREE.TorusGeometry(rE * 1.06 * Math.sin(1.0), rE * 0.07, 6, 24), lashMat);
    lash.rotation.x = Math.PI / 2;
    lash.position.y = rE * 1.06 * Math.cos(1.0);
    up.add(lash);
    const low = add(lidG, new THREE.SphereGeometry(rE * 1.04, 22, 6, 0, TAU, Math.PI - 0.92, 0.92), M.skin);
    low.castShadow = false;
    lids.push(up);
  }
  // Nose and ears.
  const nc = shapeHead(dirOf(0, L.noseEl, R * 0.96), s.kid);
  const nose = add(headC, ball(1), M.skin, nc.x, nc.y, nc.z);
  nose.scale.set(L.nose * R, L.nose * R * (s.kid ? 0.85 : 1.25), L.nose * R * 0.95);
  nose.castShadow = false;
  if (!s.kid) {
    const bc = shapeHead(dirOf(0, L.noseEl + 0.12, R * 0.97), s.kid);
    const bridge = add(headC, ball(1), M.skin, bc.x, bc.y, bc.z);
    bridge.scale.set(R * 0.07, R * 0.17, R * 0.08);
    bridge.castShadow = false;
  }
  for (const k of [1, -1]) {
    const ec = shapeHead(dirOf(k * 1.6, -0.1, R * 0.96), s.kid);
    const ear = add(headC, ball(1), M.skin, ec.x, ec.y, ec.z);
    ear.scale.set(R * 0.07, R * 0.2, R * 0.13);
    ear.rotation.y = k * 0.25;
  }
  add(headC, hairGeo(d, s.style), M.hair);
  if (s.style === 'pony') {
    const at = shapeHead(dirOf(Math.PI, 0.28, R * 1.02), s.kid);
    J.pony = joint(headC, at.x, at.y, at.z);
    add(J.pony, ponyGeo(R * 2.7, R * 0.3), M.hair);
    const tie = add(J.pony, new THREE.TorusGeometry(R * 0.2, R * 0.08, 8, 18), std(s.tie, { roughness: 0.7 }), 0, -R * 0.12, 0);
    tie.rotation.x = Math.PI / 2;
  }

  // Arms.
  const r0 = d.limb, kidPuff = s.kid ? 0.004 : 0;
  for (const k of [1, -1]) {
    const side = k > 0 ? 'L' : 'R';
    const sh = (J['sh' + side] = joint(J.spine, k * d.shoulder, d.T * 0.84, 0));
    add(sh, ball(r0 * 1.12 + kidPuff), M.sleeve);
    add(sh, limbGeo(r0 + kidPuff, r0 * 0.84 + kidPuff, d.upper), M.sleeve);
    const el = (J['el' + side] = joint(sh, 0, -d.upper, 0));
    add(el, ball(r0 * 0.86 + kidPuff), M.sleeve);
    add(el, limbGeo(r0 * 0.84 + kidPuff, r0 * 0.7 + kidPuff, d.fore), M.sleeve);
    const cuff = add(el, limbGeo(r0 * 0.74 + kidPuff, r0 * 0.74 + kidPuff, 0.022), M.trim, 0, -d.fore + 0.02, 0);
    cuff.castShadow = false;
    const ha = (J['ha' + side] = joint(el, 0, -d.fore, 0));
    const hr = d.hand * 0.42;
    const palm = add(ha, ball(1), M.skin, 0, -d.hand * 0.45, 0);
    palm.scale.set(hr * 0.8, hr * 1.15, hr * 0.48);
    const thumb = add(ha, ball(1), M.skin, k * hr * 0.55, -d.hand * 0.32, hr * 0.32);
    thumb.scale.set(hr * 0.24, hr * 0.5, hr * 0.24);
  }

  // Legs and shoes.
  const tr = s.kid ? [0.05, 0.038, 0.036, 0.028] : [0.072, 0.052, 0.05, 0.04];
  const shoeL = s.kid ? d.h * 0.15 : 0.27, shoeW = shoeL * (s.kid ? 0.4 : 0.37), shoeH = s.kid ? 0.055 : 0.085;
  for (const k of [1, -1]) {
    const side = k > 0 ? 'L' : 'R';
    const hp = (J['hip' + side] = joint(J.hips, k * d.hipX, 0, 0));
    add(hp, ball(tr[0]), M.legs);
    add(hp, limbGeo(tr[0], tr[1], d.thigh), M.legs);
    const kn = (J['kn' + side] = joint(hp, 0, -d.thigh, 0));
    add(kn, ball(tr[1] * 1.02), M.legs);
    add(kn, limbGeo(tr[2], tr[3], d.shin), M.legs);
    const ft = (J['ft' + side] = joint(kn, 0, -d.shin, 0));
    const sole = shoeH * 0.28;
    add(ft, new RoundedBoxGeometry(shoeW, shoeH - sole, shoeL, 2, Math.min(shoeW, shoeH) * 0.42), M.shoe, 0, -d.ankle + sole + (shoeH - sole) / 2, shoeL * 0.27);
    add(ft, new RoundedBoxGeometry(shoeW * 1.04, sole, shoeL * 1.02, 1, sole * 0.45), M.sole, 0, -d.ankle + sole / 2, shoeL * 0.27);
    const lace = add(ft, new THREE.BoxGeometry(shoeW * 0.5, 0.006, shoeL * 0.34), M.shoeTrim, 0, -d.ankle + shoeH + 0.002, shoeL * 0.33);
    lace.castShadow = false;
  }

  // Backpack (kids) and seat belt (hidden until they sit).
  let pack = null, belt = null;
  if (s.kid) {
    const pm = std(s.pack, { roughness: 0.75 });
    const pw = d.h * 0.2, ph = d.h * 0.25, pd = d.h * 0.09;
    pack = joint(J.spine, 0, d.T * 0.55, -(d.chestR * d.dz + pd / 2 - 0.012));
    add(pack, new RoundedBoxGeometry(pw, ph, pd, 3, pd * 0.4), pm);
    add(pack, new RoundedBoxGeometry(pw * 0.72, ph * 0.42, pd * 0.4, 2, pd * 0.16), std(mix(s.pack, '#000000', 0.25), { roughness: 0.75 }), 0, -ph * 0.18, -pd * 0.5);
    for (const k of [1, -1]) {
      const strap = add(pack, new THREE.BoxGeometry(0.032, 0.012, d.chestR * d.dz * 2 + pd * 0.5), M.trim, k * pw * 0.28, d.T * 0.43 + 0.012, pd * 0.25 + d.chestR * d.dz);
      strap.castShadow = false;
      const front = add(pack, new THREE.BoxGeometry(0.03, d.T * 0.42, 0.01), M.trim, k * pw * 0.28, d.T * 0.2, pd / 2 + d.chestR * d.dz * 2 - 0.004);
      front.castShadow = false;
    }
    belt = new THREE.Group();
    const bm = std('#24262b', { roughness: 0.7 });
    const fz = d.chestR * d.dz, hz = d.hipR * d.dz;
    const strap = (a, b, w) => {
      const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.006), bm);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      belt.add(m);
    };
    belt.side = (sx) => {
      belt.clear();
      const sh = new THREE.Vector3(sx * d.shoulder * 0.62, d.T * 0.93, fz * 0.55 + 0.012);
      const mid = new THREE.Vector3(sx * d.chestR * 0.05, d.T * 0.5, fz * 1.0 + 0.012);
      const hip = new THREE.Vector3(-sx * d.hipR * 0.85, 0.02, hz + 0.014);
      strap(sh, mid, 0.04);
      strap(mid, hip, 0.04);
      strap(new THREE.Vector3(-d.hipR * 0.95, 0.0, hz + 0.014), new THREE.Vector3(d.hipR * 0.95, 0.0, hz + 0.014), 0.04);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.012), std('#9aa0a8', { metalness: 0.7, roughness: 0.3 }));
      buckle.position.set(-sx * d.hipR * 0.85, 0.02, hz + 0.02);
      belt.add(buckle);
    };
    belt.visible = false;
    J.spine.add(belt);
  }
  let bottle = null;
  if (!s.kid) {
    bottle = bottleGroup();
    bottle.position.set(0, -d.hand * 0.55, 0.0);
    J.haR.add(bottle);
  }

  const P = {
    spec: s, d, root, j: J, pack, belt, bottle, eyes, lids,
    mood: 0, mouth: 0, talkT: 0, blinkT: 1 + Math.random() * 3, blink: 0,
    lookYaw: 0, lookPitch: 0, eyeYaw: 0, eyePitch: 0,
    setMood(m) {
      this.mood = m;
    },
    // Talk for `sec` seconds: the mouth opens and closes.
    talk(sec = 1.6) {
      this.talkT = sec;
    },
    update(dt) {
      // Blinks every few seconds.
      if ((this.blinkT -= dt) <= 0) {
        this.blink = 0.16;
        this.blinkT = 2 + Math.random() * 3.5;
      }
      this.blink = Math.max(0, this.blink - dt);
      const b = this.blink > 0 ? Math.sin((this.blink / 0.16) * Math.PI) : 0;
      const open = [0.0, 0.06, -0.14][this.mood];
      for (const l of lids) l.rotation.x = open + (1.35 - open) * b;
      this.eyeYaw += (this.lookYaw - this.eyeYaw) * Math.min(1, dt * 14);
      this.eyePitch += (this.lookPitch - this.eyePitch) * Math.min(1, dt * 14);
      for (const e of eyes) e.rotation.set(-this.eyePitch, this.eyeYaw, 0);
      let mouth = 0;
      if (this.talkT > 0) {
        this.talkT -= dt;
        mouth = [1, 2, 1, 0, 2, 1, 2, 0][Math.floor(this.talkT * 9) % 8];
      }
      if (this.real) this.real.face(b, mouth, this.mood, this.eyeYaw, this.eyePitch);
      else drawFace(face, s, L, this.mood, mouth);
    },
    pose(o) {
      pose(this, o);
      // A real body (realPeople.js) copies the pose; hands close on whatever they hold.
      if (this.real) {
        const hold = Math.max(o.drive || 0, 0.8 * (o.grip || 0), 0.75 * (o.hold || 0));
        const turn = 2.6 * Math.max(o.sit || 0, 0.85 * (o.drive || 0));
        this.real.twist[0] = turn * (1 - (o.reachL || 0));
        this.real.twist[1] = -turn * (1 - (o.reachR || 0));
        this.real.curl(Math.max(0.25, hold, 0.6 * (o.reachL || 0)), Math.max(0.25, hold, 0.6 * (o.reachR || 0), this.bottle && this.bottle.visible ? 0.85 : 0));
        this.real.sync();
      }
    },
  };
  P.pose({});
  P.update(0);
  return P;
}

// ---------------------------------------------------------------- poses

// o: walk (0..1), ph (gait phase), run (0..1), sit (0..1; knee: how far the knees bend), drive (0..1, seated with
// hands on the wheel), lean (spine forward), reachR (right arm out to a handle),
// reachL, headYaw, headPitch, kick (legs swinging on a seat), grip (0..1, scared, holding on),
// hold (0..1, both hands holding a sign up in front).
export function pose(P, o) {
  const J = P.j, d = P.d;
  const walk = o.walk || 0, ph = o.ph || 0, run = o.run || 0, sit = o.sit || 0, drive = o.drive || 0, grip = o.grip || 0;
  const sn = Math.sin(ph), cs = Math.cos(ph);
  const hA = walk * (0.4 + 0.32 * run), kA = walk * (0.55 + 0.75 * run), aA = walk * (0.32 + 0.5 * run);
  const hip0 = -1.5 * sit - 1.3 * drive, knee0 = (o.knee ?? 1.45) * sit + 1.0 * drive;
  const kick = o.kick || 0;
  const hl = hip0 - sn * hA, hr = hip0 + sn * hA;
  const kl = knee0 + kA * Math.max(0, cs) + 0.08 * walk + kick * Math.sin(o.t * 2.3 || 0) * 0.25 + (o.stepL || 0);
  const kr = knee0 + kA * Math.max(0, -cs) + 0.08 * walk + kick * Math.sin((o.t || 0) * 2.3 + 2) * 0.25 + (o.stepR || 0);
  J.hipL.rotation.set(hl - (o.stepL || 0) * 0.8, 0, 0.03 + 0.06 * sit);
  J.hipR.rotation.set(hr - (o.stepR || 0) * 0.8, 0, -0.03 - 0.06 * sit);
  J.knL.rotation.x = kl;
  J.knR.rotation.x = kr;
  J.ftL.rotation.x = -(hl + kl) * 0.45 + 0.15 * sit;
  J.ftR.rotation.x = -(hr + kr) * 0.45 + 0.15 * sit;
  J.hips.position.y = d.leg - walk * (0.018 + 0.03 * run) * (1 - Math.abs(cs)) + walk * run * 0.03 * Math.abs(cs);
  J.hips.rotation.set(0, -sn * 0.06 * walk, 0);
  const lean = (o.lean || 0) + 0.14 * run * walk - 0.07 * sit + 0.05 * grip;
  J.spine.rotation.set(lean, sn * 0.1 * walk, 0);
  // Arms: swing against the legs, rest on the lap seated, reach the wheel driving.
  const puff = d.kid ? 0.14 : 0.07;
  J.shL.rotation.set(sn * aA - 0.35 * sit - 1.25 * drive - 0.55 * grip - 1.15 * (o.reachL || 0), 0, puff * (1 - 0.6 * sit) + 0.04 * walk + 0.35 * (o.reachL || 0));
  J.shR.rotation.set(-sn * aA - 0.35 * sit - 1.25 * drive - 0.55 * grip - 1.15 * (o.reachR || 0), 0, -puff * (1 - 0.6 * sit) - 0.04 * walk - 0.35 * (o.reachR || 0));
  const elb = -(0.22 + 0.95 * run) * walk - 0.12 - 0.3 * sit - 0.45 * drive - 0.6 * grip;
  J.elL.rotation.x = elb + 0.6 * (o.reachL || 0) * (1 - sit);
  J.elR.rotation.x = elb + 0.6 * (o.reachR || 0) * (1 - sit);
  // Holding something up in front with both hands (the first-day chalkboard): upper
  // arms forward and in, forearms up.
  const hold = o.hold || 0;
  if (hold) {
    J.shL.rotation.x -= 0.42 * hold;
    J.shR.rotation.x -= 0.42 * hold;
    J.shL.rotation.z -= (puff + 0.06) * hold;
    J.shR.rotation.z += (puff + 0.06) * hold;
    J.elL.rotation.x -= 1.05 * hold;
    J.elR.rotation.x -= 1.05 * hold;
  }
  // Head: keep looking where they're going as the body leans and bobs.
  const yaw = o.headYaw || 0;
  J.neck.rotation.set(-lean * 0.4, yaw * 0.35, 0);
  J.head.rotation.set((o.headPitch || 0) - lean * 0.35 + 0.04 * Math.abs(sn) * walk, yaw * 0.65, 0);
  if (J.pony) J.pony.rotation.set(0.4 + run * walk * 0.5 + 0.12 * Math.abs(sn) * walk - lean, 0, sn * 0.15 * walk);
}
