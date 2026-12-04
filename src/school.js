// Maple Street Preschool, where the school run ends. The building itself is a plain
// brick block from world.js; this file adds everything that says "school" at a
// glance: the lit sign over the doors, the sign on the lawn, the flag, a parked
// school bus, school-zone signs, SCHOOL painted on the avenue, a crosswalk, and the
// yellow student drop-off lane at the kerb. Every texture is drawn here.
import * as THREE from 'three';
import * as Q from './worldQuery.js';
import { makeCanvas, toTex } from './textures.js';
import { SCHOOL, DROPOFF } from './config.js';

const FONT = '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
const FRONT_X = 178; // the school's west wall
const YELLOW = '#f5b800'; // school-bus yellow
const FYG = '#c8f016'; // fluorescent yellow-green, school-zone signs

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });
const lit = (map, k = 1, o = {}) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k), ...o });
const tex = (c, o) => toTex(c, { repeat: false, ...o });

function place(scene, m, x, y, z, ry = 0) {
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  scene.add(m);
  return m;
}
function box(scene, mat, x0, y0, z0, x1, y1, z1, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return place(scene, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
// Flat paint on the road, texture top pointing along -z (away from a northbound driver).
function paint(scene, map, x, z, w, l, flip = false, y = 0.022) {
  const g = new THREE.PlaneGeometry(w, l);
  g.rotateX(-Math.PI / 2);
  if (flip) g.rotateY(Math.PI);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true;
  m.renderOrder = 1;
  return place(scene, m, x, y, z);
}

// ---------------------------------------------------------------- textures

function fitText(g, text, x, y, maxW, px, weight = 900, style = '') {
  let s = px;
  do {
    g.font = `${style} ${weight} ${s}px ${FONT}`;
    s -= 2;
  } while (g.measureText(text).width > maxW && s > 8);
  g.fillText(text, x, y);
}

function bigSignTex() {
  const W = 1536, H = 200;
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = '#132a52';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e8c35a';
  g.lineWidth = 8;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, 'MAPLE STREET PRESCHOOL', W / 2 + 40, H / 2 + 6, W - 300, 132);
  leaf(g, 118, H / 2, 64, '#e04a1f');
  return tex(c);
}

// A simple maple leaf: five points round a stem.
function leaf(g, cx, cy, r, col) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = col;
  g.beginPath();
  const pts = [[0, -1], [0.2, -0.55], [0.55, -0.72], [0.45, -0.3], [0.95, -0.32], [0.6, 0.05], [0.75, 0.25], [0.2, 0.2], [0.1, 0.55], [0, 0.42], [-0.1, 0.55], [-0.2, 0.2], [-0.75, 0.25], [-0.6, 0.05], [-0.95, -0.32], [-0.45, -0.3], [-0.55, -0.72], [-0.2, -0.55]];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r)));
  g.closePath();
  g.fill();
  g.fillRect(-r * 0.04, r * 0.4, r * 0.08, r * 0.5);
  g.restore();
}

function monumentTex() {
  const W = 1110, H = 300;
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = '#f3efe4';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#132a52';
  g.fillRect(0, 0, W, 190);
  leaf(g, 110, 96, 62, '#e04a1f');
  g.fillStyle = '#fff';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  fitText(g, 'MAPLE STREET', 200, 66, 860, 92);
  g.fillStyle = '#e8c35a';
  fitText(g, 'PRESCHOOL', 202, 140, 860, 58, 800);
  // LED message board.
  g.fillStyle = '#111';
  g.fillRect(40, 208, W - 80, 76);
  g.fillStyle = '#ffb020';
  g.textAlign = 'center';
  fitText(g, 'WELCOME BACK, STUDENTS!', W / 2, 248, W - 140, 52, 800);
  return tex(c);
}

function doorsTex() {
  const W = 600, H = 280;
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = '#2a2d33';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const x = 18 + i * 146, w = 128;
    const gr = g.createLinearGradient(0, 30, 0, H);
    gr.addColorStop(0, '#fff2cf');
    gr.addColorStop(1, '#e6c98c');
    g.fillStyle = gr;
    g.fillRect(x, 30, w, H - 30);
    g.fillStyle = '#9aa0a8';
    g.fillRect(x + (i % 2 ? 8 : w - 16), 150, 8, 40);
  }
  g.fillStyle = '#1b1d21';
  g.fillRect(0, 0, W, 30);
  return tex(c);
}

function flagTex() {
  const W = 380, H = 200;
  const { c, g } = makeCanvas(W, H);
  for (let i = 0; i < 13; i++) {
    g.fillStyle = i % 2 ? '#f4f4f0' : '#b22234';
    g.fillRect(0, (i * H) / 13, W, H / 13 + 1);
  }
  g.fillStyle = '#3c3b6e';
  g.fillRect(0, 0, W * 0.4, (H * 7) / 13);
  g.fillStyle = '#fff';
  for (let r = 0; r < 9; r++)
    for (let k = 0; k < (r % 2 ? 5 : 6); k++) {
      g.beginPath();
      g.arc(10 + (r % 2 ? 12 : 0) + k * 24, 8 + r * 11.4, 3.2, 0, Math.PI * 2);
      g.fill();
    }
  return tex(c);
}

function busSideTex(flip) {
  const W = 1024, H = 256; // 11 m x 2.65 m
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = YELLOW;
  g.fillRect(0, 0, W, H);
  // Window band with pillars, the driver's window at the front end.
  g.fillStyle = '#1a1f26';
  g.fillRect(0, 44, W, 78);
  g.fillStyle = YELLOW;
  for (let x = 0; x <= W; x += 78) g.fillRect(x, 44, 10, 78);
  g.fillStyle = 'rgba(255,220,150,0.18)';
  for (let x = 10; x < W; x += 78) g.fillRect(x, 48, 68, 24);
  // Black rub rails.
  g.fillStyle = '#111';
  for (const y of [138, 176, 214]) g.fillRect(0, y, W, 7);
  g.fillStyle = '#111';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  fitText(g, 'MAPLE STREET PRESCHOOL', W / 2, 157, 620, 30, 800);
  const t = tex(c);
  if (flip) { t.repeat.x = -1; t.offset.x = 1; }
  return t;
}

function busEndTex(front) {
  const W = 256, H = 256; // 2.5 m x 2.65 m
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = YELLOW;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#111';
  g.fillRect(10, 8, W - 20, 36);
  g.fillStyle = YELLOW;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, 'SCHOOL BUS', W / 2, 27, W - 40, 30, 900);
  // Red and amber warning lamps.
  for (const x of [26, W - 26]) {
    g.fillStyle = '#ff3b2f';
    g.beginPath(); g.arc(x, 64, 11, 0, Math.PI * 2); g.fill();
  }
  for (const x of [58, W - 58]) {
    g.fillStyle = '#ffb000';
    g.beginPath(); g.arc(x, 64, 9, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#1a1f26';
  if (front) g.fillRect(14, 80, W - 28, 92); // windshield
  else { g.fillRect(84, 78, 88, 80); g.fillRect(84, 166, 88, 60); } // emergency door
  g.fillStyle = '#111';
  g.fillRect(0, 214, W, 8);
  return tex(c);
}

function busNoseTex() {
  const W = 256, H = 128; // 2.4 m x 1.15 m
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = YELLOW;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#16181b';
  g.fillRect(70, 18, 116, 66);
  g.fillStyle = '#7e858d';
  for (let y = 24; y < 80; y += 10) g.fillRect(76, y, 104, 3);
  g.fillStyle = '#fff6d8';
  for (const x of [30, W - 30]) { g.beginPath(); g.arc(x, 46, 16, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#222';
  g.fillRect(0, 100, W, 28);
  return tex(c);
}

// School-zone sign: the fluorescent pentagon with two children walking, and a
// SCHOOL SPEED LIMIT 20 plate under it.
function zoneSignTex() {
  const W = 256, H = 448;
  const { c, g } = makeCanvas(W, H);
  g.clearRect(0, 0, W, H);
  const pent = (s, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(128, 8 + s); g.lineTo(248 - s, 96); g.lineTo(248 - s, 236 - s); g.lineTo(8 + s, 236 - s); g.lineTo(8 + s, 96);
    g.closePath(); g.fill();
  };
  pent(0, '#111');
  pent(6, FYG);
  pent(11, '#111');
  pent(15, FYG);
  // Two children walking: the big one in front.
  const kid = (x, y, k) => {
    g.fillStyle = '#111';
    g.beginPath(); g.arc(x, y, 13 * k, 0, Math.PI * 2); g.fill();
    g.lineCap = 'round';
    g.lineWidth = 15 * k;
    g.strokeStyle = '#111';
    g.beginPath(); g.moveTo(x, y + 18 * k); g.lineTo(x - 2 * k, y + 62 * k); g.stroke();
    g.lineWidth = 11 * k;
    g.beginPath(); g.moveTo(x - 2 * k, y + 60 * k); g.lineTo(x - 22 * k, y + 100 * k); g.moveTo(x - 2 * k, y + 60 * k); g.lineTo(x + 16 * k, y + 100 * k); g.stroke();
    g.lineWidth = 9 * k;
    g.beginPath(); g.moveTo(x, y + 26 * k); g.lineTo(x - 20 * k, y + 56 * k); g.moveTo(x, y + 26 * k); g.lineTo(x + 22 * k, y + 50 * k); g.stroke();
  };
  kid(152, 88, 1.15);
  kid(96, 110, 0.85);
  // Plate.
  g.fillStyle = '#111';
  g.fillRect(28, 250, 200, 192);
  g.fillStyle = '#f4f4f0';
  g.fillRect(33, 255, 190, 182);
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, 'SCHOOL', 128, 282, 170, 34, 900);
  fitText(g, 'SPEED LIMIT', 128, 318, 170, 26, 800);
  fitText(g, '20', 128, 374, 170, 74, 900);
  fitText(g, 'WHEN FLASHING', 128, 420, 170, 18, 800);
  return tex(c);
}

function dropSignTex() {
  const W = 256, H = 300;
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = '#132a52';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#fff';
  g.lineWidth = 6;
  g.strokeRect(9, 9, W - 18, H - 18);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, 'STUDENT', W / 2, 56, 200, 46);
  fitText(g, 'DROP-OFF', W / 2, 108, 210, 46);
  g.fillStyle = YELLOW;
  fitText(g, 'PULL UP · STOP · LET THEM OUT', W / 2, 152, 210, 18, 800);
  // Arrow up.
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(W / 2, 176); g.lineTo(W / 2 + 46, 226); g.lineTo(W / 2 + 18, 226); g.lineTo(W / 2 + 18, 274); g.lineTo(W / 2 - 18, 274); g.lineTo(W / 2 - 18, 226); g.lineTo(W / 2 - 46, 226);
  g.closePath(); g.fill();
  return tex(c);
}

// Road lettering is stretched along the lane so it reads from a low angle.
function roadWordTex(word, col = '#f2f2ee') {
  const W = 512, H = 400;
  const { c, g } = makeCanvas(W, H);
  g.clearRect(0, 0, W, H);
  g.save();
  g.scale(1, 2.6);
  g.fillStyle = col;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, word, W / 2, H / 2.6 / 2 + 4, W - 30, 150, 800);
  g.restore();
  return tex(c);
}

function crosswalkTex() {
  const W = 700, H = 150; // 14 m x 3 m
  const { c, g } = makeCanvas(W, H);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f2f2ee';
  for (let x = 12; x < W - 20; x += 60) g.fillRect(x, 0, 30, H);
  return tex(c);
}

// The drop-off lane: a yellow outline, hatching at both ends, DROP OFF and an arrow
// for a northbound driver.
function dropLaneTex() {
  const W = 160, H = 1600; // 3.2 m x 32 m, 50 px a metre
  const { c, g } = makeCanvas(W, H);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = '#ffc61a';
  g.lineWidth = 10;
  g.strokeRect(6, 6, W - 12, H - 12);
  g.lineWidth = 7;
  for (const [y0, y1] of [[6, 120], [H - 120, H - 6]]) {
    g.save();
    g.beginPath(); g.rect(6, y0, W - 12, y1 - y0); g.clip();
    for (let k = -W; k < W + 140; k += 30) { g.beginPath(); g.moveTo(k, y1); g.lineTo(k + 140, y0); g.stroke(); }
    g.restore();
  }
  g.fillStyle = '#ffc61a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [word, y] of [['DROP', H - 230], ['OFF', H - 395]]) {
    g.save();
    g.translate(W / 2, y);
    g.scale(1, 2.2);
    fitText(g, word, 0, 0, W - 30, 70, 900);
    g.restore();
  }
  for (const [word, y] of [['KIDS', 360], ['ONLY', 210]]) {
    g.save();
    g.translate(W / 2, y);
    g.scale(1, 2.2);
    fitText(g, word, 0, 0, W - 30, 70, 900);
    g.restore();
  }
  return tex(c);
}

// ---------------------------------------------------------------- build

export function buildSchool(scene) {
  const facing = -Math.PI / 2; // planes facing west, onto the avenue

  // Lit sign over the doors, and the doors under a white canopy.
  place(scene, new THREE.Mesh(new THREE.PlaneGeometry(17, 2.2), lit(bigSignTex(), 1.0)), FRONT_X - 0.12, 6.75, 120, facing);
  place(scene, new THREE.Mesh(new THREE.PlaneGeometry(6, 2.8), lit(doorsTex(), 1.05)), FRONT_X - 0.05, 1.55, 120, facing);
  const white = std({ color: 0xe9e6de, roughness: 0.6 });
  box(scene, white, FRONT_X - 4, 3.15, 115, FRONT_X, 3.45, 125);
  for (const z of [115.4, 124.6]) {
    box(scene, white, FRONT_X - 3.85, 0.15, z - 0.15, FRONT_X - 3.55, 3.15, z + 0.15);
    Q.addPole(FRONT_X - 3.7, z, 0.2);
  }

  // Sign on the lawn by the avenue.
  const brick = std({ color: 0x7a3b2a, roughness: 0.95 });
  box(scene, brick, 168.9, 0.15, 103, 169.9, 0.65, 111);
  box(scene, std({ color: 0x1b1f26 }), 169.1, 0.65, 103.3, 169.7, 2.75, 110.7);
  place(scene, new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2.0), lit(monumentTex(), 1.0)), 169.08, 1.7, 107, facing);
  Q.addBox(168.9, 103, 169.9, 111);

  // Flag.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 11, 10), std({ color: 0xd8dade, metalness: 0.6, roughness: 0.35 }));
  pole.castShadow = true;
  place(scene, pole, 171.5, 0.15 + 5.5, 131);
  place(scene, new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), std({ color: 0xd9b24a, metalness: 0.7, roughness: 0.3 })), 171.5, 11.2, 131);
  const fg = new THREE.PlaneGeometry(2.7, 1.45, 16, 1);
  const fp = fg.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const u = fp.getX(i) + 1.35;
    fp.setZ(i, Math.sin(u * 2.3) * 0.16 * u * 0.6);
    fp.setY(i, fp.getY(i) - u * 0.07);
  }
  fg.computeVertexNormals();
  fg.translate(1.36, 0, 0);
  const flagT = flagTex();
  const flag = new THREE.Mesh(fg, std({ map: flagT, emissiveMap: flagT, emissive: 0xffffff, emissiveIntensity: 0.15, side: THREE.DoubleSide, roughness: 0.9 }));
  flag.castShadow = true;
  place(scene, flag, 171.5, 10.2, 131, -Math.PI / 2 + 0.25);
  Q.addPole(171.5, 131, 0.15);

  buildBus(scene, 184, 93.2);

  // School-zone signs for both directions, and the drop-off sign at the lane.
  const zone = lit(zoneSignTex(), 0.95, { transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const post = std({ color: 0x8d9298, metalness: 0.6, roughness: 0.4 });
  const signPost = (x, z, ry, mat, w, h, top) => {
    box(scene, post, x - 0.04, 0, z - 0.04, x + 0.04, top, z + 0.04, false);
    place(scene, new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), x, top - h / 2, z, ry);
    Q.addPole(x, z, 0.12);
  };
  signPost(164.7, 147.2, 0, zone, 0.95, 1.66, 3.3); // northbound, south of the school
  signPost(147.3, 87.6, Math.PI, zone, 0.95, 1.66, 3.3); // southbound, north of it
  signPost(164.7, 138.4, 0, lit(dropSignTex(), 0.95), 1.05, 1.23, 2.9);

  // Paint: SCHOOL in both directions, a crosswalk, the drop-off lane and kerb.
  const word = roadWordTex('SCHOOL');
  paint(scene, word, 159.5, 144.5, 6.4, 5.0);
  paint(scene, word, 152.5, 90, 6.4, 5.0, true);
  paint(scene, crosswalkTex(), 156, 101.5, 14, 3, false, 0.021);
  paint(scene, dropLaneTex(), SCHOOL.x, 120, 3.2, 32, false, 0.023);
  const kerb = std({ color: 0xf2c200, emissive: 0xf2c200, emissiveIntensity: 0.22, roughness: 0.6 });
  box(scene, kerb, 162.93, 0.0, DROPOFF.z0, 163.28, 0.162, DROPOFF.z1, false);
}

function buildBus(scene, x0, zc) {
  // Parked in the yard north of the school, nose towards the avenue (west).
  const L = 11, W = 2.5, y0 = 0.5, y1 = 3.15, nose = 1.3;
  const xb = x0 + nose; // where the body starts
  const side = std({ map: busSideTex(false), roughness: 0.5 });
  const side2 = std({ map: busSideTex(true), roughness: 0.5 });
  const roof = std({ color: 0xf0eee6, roughness: 0.6 });
  const front = std({ map: busEndTex(true), roughness: 0.5 });
  const back = std({ map: busEndTex(false), roughness: 0.5 });
  const under = std({ color: 0x15171a });
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z.
  const body = new THREE.Mesh(new THREE.BoxGeometry(L, y1 - y0, W), [back, front, roof, under, side, side2]);
  body.castShadow = body.receiveShadow = true;
  place(scene, body, xb + L / 2, (y0 + y1) / 2, zc);
  const noseMat = std({ map: busNoseTex(), roughness: 0.5 });
  const yellow = std({ color: 0xf5b800, roughness: 0.5 });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(nose, 1.15, W - 0.1), [yellow, noseMat, yellow, under, yellow, yellow]);
  hood.castShadow = true;
  place(scene, hood, x0 + nose / 2, y0 + 0.575, zc);
  box(scene, std({ color: 0x222 }), x0 - 0.12, 0.3, zc - W / 2 + 0.05, x0 + 0.02, 0.55, zc + W / 2 - 0.05); // bumper
  // Stop arm, folded against the left side behind the driver.
  const oct = new THREE.Mesh(new THREE.CircleGeometry(0.32, 8), lit(null, 1, { color: new THREE.Color(1.6, 0.15, 0.1) }));
  oct.rotation.z = Math.PI / 8;
  place(scene, oct, xb + 0.9, 2.0, zc + W / 2 + 0.03);
  const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 16);
  wheel.rotateX(Math.PI / 2);
  const tyre = std({ color: 0x111214, roughness: 0.9 });
  for (const wx of [x0 + 1.9, xb + L - 2.6])
    for (const s of [-1, 1]) place(scene, new THREE.Mesh(wheel, tyre), wx, 0.5, zc + s * (W / 2 - 0.12));
  Q.addBox(x0 - 0.15, zc - W / 2, xb + L, zc + W / 2);
  Q.addCamBox(x0 - 0.15, zc - W / 2, xb + L, zc + W / 2, y1);
}
