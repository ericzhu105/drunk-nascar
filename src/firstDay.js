// The end of a school run that gets there: the first-day-of-school photo (Eric,
// 2026-12-04: "make an end graphic to getting the kids to pre school like its their
// first day of school"). Once you stop in the drop-off lane, the view cuts to Mia and
// Leo outside Maple Street Preschool's doors with their backpacks on, each holding a
// little chalkboard: MY FIRST DAY OF PRESCHOOL. Mia asks for a picture, Leo says
// cheese, the camera clicks and the flash goes off. That frame is the photo on the end
// card. It's drawn straight from the scene, so the drink's blur and double vision
// (laid over the picture afterwards) aren't in it: the camera is sober.
import * as THREE from 'three';
import { surfaceAt } from './worldQuery.js';
import { makeCanvas, toTex } from './textures.js';
import { KIDS } from './kids.js';

const FRONT_X = 178, DOOR_Z = 120; // the school's doors, in its west wall (school.js)
// Where they stand, a couple of metres out from the doors, and Dad: crouched at their
// height a few metres back, so they fill the picture with the balloon arch behind them.
const STAND = { mia: { x: FRONT_X - 2.6, z: DOOR_Z - 0.42 }, leo: { x: FRONT_X - 2.6, z: DOOR_Z + 0.42 } };
const CAM = { x: FRONT_X - 6.0, y: 0.95, z: DOOR_Z, at: { x: FRONT_X - 2.6, y: 1.2, z: DOOR_Z }, fov: 44 };
const ARCH = { x: FRONT_X - 0.55, half: 1.3, top: 2.55 }; // the balloon arch round the doors
const LINES = [[0.3, 'Mia', 'Daddy, take our picture!'], [1.8, 'Leo', 'Cheese!']];
const SNAP = 2.55; // seconds to the shutter
const FLASH = 260; // the flash, borrowed from the gun light for the one frame
const PHOTO_H = 640; // pixels; the photo is 3:4
const HAND = '"Chalkboard SE", "Chalkboard", "Comic Sans MS", "Marker Felt", "Segoe Print", cursive';
const color = (name) => (KIDS.find((k) => k.name === name) || {}).tie || '#7fe0a0';
const _s = {};

// ---------------------------------------------------------------- the chalkboards

// Chalk on slate in a wooden frame: MY FIRST DAY OF / PRESCHOOL / the name, and doodles.
function boardTexture(name, ink) {
  const W = 512, H = 360;
  const { c, g } = makeCanvas(W, H);
  g.fillStyle = '#a5743f';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#8a5d30';
  for (let i = 0; i < 26; i++) g.fillRect(0, (i * H) / 26, W, 2); // wood grain
  g.fillStyle = '#243029';
  g.fillRect(20, 20, W - 40, H - 40);
  // Old chalk wiped off, not quite.
  for (let i = 0; i < 30; i++) {
    g.fillStyle = `rgba(255,255,255,${0.025 + Math.random() * 0.03})`;
    g.beginPath();
    g.ellipse(40 + Math.random() * (W - 80), 40 + Math.random() * (H - 80), 30 + Math.random() * 60, 8 + Math.random() * 16, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const chalk = (text, y, size, fill, weight = 'bold') => {
    let s = size;
    g.font = `${weight} ${s}px ${HAND}`;
    while (g.measureText(text).width > W - 84 && s > 12) g.font = `${weight} ${--s}px ${HAND}`;
    g.fillStyle = fill;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, y);
  };
  chalk('MY FIRST DAY OF', 82, 42, '#f3efe4');
  chalk('PRESCHOOL', 146, 66, '#ffd84a');
  chalk(name, 250, 100, ink);
  // A star and a heart either side of the name.
  const star = (x, y, r, fill) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.45 : 1;
      g.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  const heart = (x, y, r, fill) => {
    g.beginPath();
    g.moveTo(x, y + r * 0.9);
    g.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35);
    g.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
    g.fillStyle = fill;
    g.fill();
  };
  star(70, 250, 26, '#ffd84a');
  heart(W - 70, 252, 24, '#ff7aa8');
  // Chalk is grainy: knock specks out of everything drawn on the slate.
  const img = g.getImageData(20, 20, W - 40, H - 40), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] + d[i + 1] + d[i + 2] < 240 || Math.random() > 0.22) continue;
    const k = 0.45 + Math.random() * 0.35;
    d[i] = 36 + (d[i] - 36) * k;
    d[i + 1] = 48 + (d[i + 1] - 48) * k;
    d[i + 2] = 41 + (d[i + 2] - 41) * k;
  }
  g.putImageData(img, 20, 20);
  return toTex(c, { repeat: false });
}

// The board, held against the tummy: on the spine joint, so it moves with them.
function makeBoard(P, key) {
  const name = key === 'mia' ? 'Mia' : 'Leo';
  const w = key === 'mia' ? 0.38 : 0.34, h = w * 0.7;
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: boardTexture(name, key === 'mia' ? '#ff8cc0' : '#7fd6ff'), roughness: 0.9 }));
  face.position.z = 0.0065;
  const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), new THREE.MeshStandardMaterial({ color: 0x8a5d30, roughness: 0.85 }));
  face.castShadow = back.castShadow = true;
  g.add(back, face);
  const d = P.d;
  g.position.set(0, d.T * 0.3, d.chestR * d.dz + 0.08);
  g.rotation.x = -0.12;
  P.j.spine.add(g);
  return g;
}

// ---------------------------------------------------------------- the balloon arch

// The school's first-day welcome: an arch of balloons round the doors, in clusters of
// four that turn as they go, so the colours spiral.
const X_AXIS = new THREE.Vector3(1, 0, 0);
const BALLOONS = ['#ff4d5e', '#ff9a3c', '#ffd84a', '#5fd37a', '#4da3ff', '#b07cff'];
function makeArch() {
  const a = ARCH.half, b = ARCH.top - 0.15, N = 26;
  // Even steps along the curve (it's taller than wide, so even angles bunch at the top).
  const pts = [];
  let len = 0;
  for (let i = 0, prev = null; i <= 400; i++) {
    const th = (i / 400) * Math.PI;
    const p = { th, z: -a * Math.cos(th), y: 0.15 + b * Math.sin(th) };
    if (prev) len += Math.hypot(p.z - prev.z, p.y - prev.y);
    p.s = len;
    pts.push((prev = p));
  }
  const geo = new THREE.SphereGeometry(0.125, 14, 10);
  geo.scale(1, 1.18, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0, emissive: 0x161616 });
  const mesh = new THREE.InstancedMesh(geo, mat, N * 4);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  let k = 0, j = 0;
  for (let i = 0; i < N; i++) {
    const s = (i / (N - 1)) * len;
    while (j < pts.length - 2 && pts[j + 1].s < s) j++;
    const p = pts[j], th = p.th;
    // The curve's normal in its own plane, and across it (towards the camera).
    const nz = -b * Math.cos(th), ny = a * Math.sin(th), nl = Math.hypot(nz, ny) || 1;
    for (let c = 0; c < 4; c++) {
      const ph = (i * Math.PI) / 4 + (c * Math.PI) / 2, r = 0.115;
      v.set(ARCH.x + r * Math.sin(ph), p.y + (r * Math.cos(ph) * ny) / nl, DOOR_Z + p.z + (r * Math.cos(ph) * nz) / nl);
      q.setFromAxisAngle(X_AXIS, Math.atan2(p.z, p.y - 0.15) * 0.6); // leaning out
      m.compose(v, q, one);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k++, col.set(BALLOONS[(i + c) % BALLOONS.length]));
    }
  }
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- the moment

export class FirstDay {
  constructor(game) {
    this.g = game;
    this.t = 0;
    this.said = 0;
    this.url = null;
    const K = game.player.mesh.kids;
    this.K = K;
    this.kids = [['mia', K.cast.mia], ['leo', K.cast.leo]];
    for (const [key, P] of this.kids) {
      game.scene.add(P.root); // out of the car (the next car's addKids puts them back)
      const s = STAND[key];
      surfaceAt(s.x, s.z, _s);
      P.root.position.set(s.x, _s.h, s.z);
      P.root.rotation.set(0, Math.atan2(CAM.x - s.x, CAM.z - s.z), 0); // facing the camera
      P.root.visible = true;
      P.scripted = true;
      P.seated = false;
      P.setMood(0);
      P.lookYaw = P.lookPitch = 0;
      if (P.pack) P.pack.visible = true;
      if (P.belt) P.belt.visible = false;
      P.board ||= makeBoard(P, key);
      P.board.visible = true;
      P.pose({ hold: 1 });
    }
    this.arch = game.firstDayArch ||= makeArch();
    game.scene.add(this.arch);
    this.fov0 = game.rig.camera.fov;
  }

  update(dt) {
    const g = this.g, cam = g.rig.camera, t = (this.t += dt);
    // Dad's hands aren't steady.
    const sway = Math.min(1, g.drunk.bac * 5);
    cam.position.set(CAM.x, CAM.y + 0.025 * sway * Math.sin(t * 1.3), CAM.z + 0.06 * sway * Math.sin(t * 0.8));
    cam.lookAt(CAM.at.x, CAM.at.y, CAM.at.z);
    cam.rotateZ(0.02 * sway * Math.sin(t * 0.6));
    if (cam.fov !== CAM.fov) {
      cam.fov = CAM.fov;
      cam.updateProjectionMatrix();
    }
    // Leo can't keep still.
    for (const [key, P] of this.kids) P.pose({ hold: 1, headPitch: 0.04, lean: key === 'leo' ? 0.03 * Math.sin(t * 5) : 0 });
    while (this.said < LINES.length && t >= LINES[this.said][0]) {
      const [, who, text] = LINES[this.said++];
      g.hud.kidLine(who, text, color(who));
      this.K.speak(who, 1.3);
    }
    // A click, Enter or Space goes straight to the picture.
    const inp = g.input;
    if (t > 0.6 && t < SNAP && (inp.hit('Enter') || inp.hit('Space') || inp.look.clicked)) this.t = SNAP;
  }

  // After the frame is drawn: at SNAP, the photo.
  afterRender(renderer) {
    if (this.url || this.t < SNAP) return;
    this.url = this.snap(renderer);
    this.g.photoTaken(this.url);
  }

  // One more frame straight from the scene (no drink on it) with the flash on, cropped
  // to 3:4 from the middle.
  snap(renderer) {
    const g = this.g, cam = g.rig.camera, L = g.shoot && g.shoot.fx && g.shoot.fx.light;
    let col, far;
    if (L) {
      col = L.color.getHex();
      far = L.distance;
      L.color.set(0xffffff);
      L.distance = 18;
      L.position.copy(cam.position);
      L.intensity = FLASH;
    }
    renderer.setRenderTarget(null);
    renderer.render(g.scene, cam);
    if (L) {
      L.intensity = 0;
      L.color.setHex(col);
      L.distance = far;
    }
    const src = renderer.domElement, sw = src.width, sh = src.height;
    let cw = sh * 0.75, ch = sh;
    if (cw > sw) {
      cw = sw;
      ch = sw / 0.75;
    }
    const oh = Math.round(Math.min(PHOTO_H, ch)), ow = Math.round(oh * 0.75);
    const c = document.createElement('canvas');
    c.width = ow;
    c.height = oh;
    c.getContext('2d').drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, ow, oh);
    return c.toDataURL('image/jpeg', 0.9);
  }

  dispose() {
    if (this.arch) this.g.scene.remove(this.arch);
    for (const [, P] of this.kids) {
      if (P.board) P.board.visible = false;
      P.scripted = false;
    }
    const cam = this.g.rig.camera;
    cam.fov = this.fov0;
    cam.updateProjectionMatrix();
    this.g.hud.kidLine('', '', '');
  }
}
