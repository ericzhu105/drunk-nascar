// Mia and Leo in the back of your car, and you at the wheel.
// Your car gets real windows: its shell is cut away where the glass is (a vertex
// alpha of 0 there, with alphaTest), lined inside with dark trim, and glazed with
// tinted glass that picks up reflections. Inside are the back seat with two booster
// seats and the kids belted in, the front seats, and you. The rear kerb-side door
// and your door can swing open (the opening scene uses them). In first person the
// rear-view mirror is a real mirror: a small camera renders the back seat into it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeCanvas, toTex } from './textures.js';
import { CAST, buildPerson } from './people.js';
import { loadAvatar, makeReal } from './realPeople.js';

export const KIDS = [CAST.mia, CAST.leo];
const GLASS_MAX = 0.015; // the glass vertex colour in carBody.js is 0.012

// Seats, in the car's frame (+x is the car's left, +z forward).
export const SEATS = {
  mia: { x: 0.42, z: -1.02, boost: 0.07, knee: 1.35 }, // behind you, on a backless booster
  leo: { x: -0.42, z: -1.02, boost: 0.085, knee: 0.5 }, // kerb side, high-back booster
  driver: { x: 0.38, z: -0.3, hipY: 0.5 },
};
const BENCH_Y = 0.55; // top of the back seat cushion

const LINING = new THREE.MeshStandardMaterial({ color: 0x3b3b40, roughness: 0.92, vertexColors: true, alphaTest: 0.5, side: THREE.BackSide });
const GLASS = new THREE.MeshPhysicalMaterial({ color: 0x1d262d, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.42, vertexColors: true, depthWrite: false, envMapIntensity: 1.6 });
const HANDLE = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.8 });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- shell surgery

// A copy of the shell with an alpha channel: 0 on the glass.
function alphaShell(src) {
  const geo = src.clone();
  const c3 = src.attributes.color.array, n = c3.length / 3, c4 = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    c4[i * 4] = c3[i * 3];
    c4[i * 4 + 1] = c3[i * 3 + 1];
    c4[i * 4 + 2] = c3[i * 3 + 2];
    c4[i * 4 + 3] = c3[i * 3] < GLASS_MAX ? 0 : 1;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c4, 4));
  return geo;
}

// The triangles of a non-indexed geometry that pick(cx, cy, cz, alpha) keeps, as a new
// geometry (shifted by -off) with RGBA colours, plus their indices in the source.
function extract(geo, pick, off = new THREE.Vector3()) {
  const pos = geo.attributes.position.array, nrm = geo.attributes.normal.array, col = geo.attributes.color, ca = col.array, cs = col.itemSize;
  const P = [], N = [], C = [], tris = [];
  for (let t = 0, n = pos.length / 9; t < n; t++) {
    const i = t * 9;
    const cx = (pos[i] + pos[i + 3] + pos[i + 6]) / 3, cy = (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3, cz = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3;
    if (!pick(cx, cy, cz, cs === 4 ? ca[t * 12 + 3] : 1)) continue;
    tris.push(t);
    for (let v = 0; v < 3; v++) {
      P.push(pos[i + v * 3] - off.x, pos[i + v * 3 + 1] - off.y, pos[i + v * 3 + 2] - off.z);
      N.push(nrm[i + v * 3], nrm[i + v * 3 + 1], nrm[i + v * 3 + 2]);
      for (let k = 0; k < 4; k++) C.push(k < cs ? ca[(t * 3 + v) * cs + k] : 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
  return { geo: g, tris };
}

// Set the alpha of some triangles: to `a`, or back to `orig` when given.
function setAlpha(geo, tris, a, orig = null) {
  const ca = geo.attributes.color.array;
  for (const t of tris) for (let v = 0; v < 3; v++) {
    const k = (t * 3 + v) * 4 + 3;
    ca[k] = orig ? orig[k] : a;
  }
  geo.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------- per body type

const kits = {};
function kit(B) {
  const S = B.spec;
  if (kits[S.L]) return kits[S.L];
  const gh = S.gh;
  const shell = alphaShell(B.shell);
  const orig = shell.attributes.color.array.slice();
  const glass = extract(shell, (x, y, z, a) => a < 0.5).geo;
  glass.attributes.color.array.fill(1);
  // Underbody and wheel-well liners, minus the middle of the liners (it would poke up
  // through the cabin floor) and the handles of the two doors that open (those go
  // with their doors).
  const darkSrc = B.dark.clone();
  darkSrc.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(darkSrc.attributes.position.count * 3).fill(1), 3));
  const isLiner = (x, y, z) => Math.abs(x) < 0.62 && y > S.rocker + 0.07 && (Math.abs(z - S.axleF) < S.wr + 0.12 || Math.abs(z - S.axleR) < S.wr + 0.12);
  const isHandle = (sx, zc) => (x, y, z) => sx * x > B.sideX - 0.05 && y > B.beltY - 0.3 && y < B.beltY && Math.abs(z - zc) < 0.1;
  const zRear = Math.max(gh.sideRear - 0.06, S.axleR + 0.5), zFront = gh.front - 0.02;
  const specs = [
    { key: 'rear', sx: -1, zr: zRear, zf: B.zB }, // back door, kerb side
    { key: 'front', sx: 1, zr: B.zB, zf: zFront }, // your door
  ];
  const dark = extract(darkSrc, (x, y, z) => !isLiner(x, y, z) && !specs.some((d) => isHandle(d.sx, d.zf - 0.3)(x, y, z))).geo;
  const doors = {};
  for (const d of specs) {
    const hinge = new THREE.Vector3(d.sx * B.sideX, 0, d.zf);
    const pick = (x, y, z) => d.sx * x > 0.45 && z > d.zr + 0.007 && z < d.zf - 0.007 && y > 0.12 && y < gh.roof - 0.05;
    const body = extract(shell, pick, hinge);
    const pane = extract(glass, pick, hinge);
    pane.geo.attributes.color.array.fill(1);
    const handle = extract(darkSrc, isHandle(d.sx, d.zf - 0.3), hinge).geo;
    doors[d.key] = { ...d, hinge, body, pane, handle };
  }
  return (kits[S.L] = { shell, orig, glass, dark, doors });
}

// ---------------------------------------------------------------- the rear sticker

const _rc = new THREE.Raycaster();
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function probe(mesh, ox, oy, oz, dx, dy, dz) {
  _rc.set(_o.set(ox, oy, oz), _d.set(dx, dy, dz));
  _rc.far = 3;
  const h = _rc.intersectObject(mesh, false)[0];
  if (!h) return null;
  return { p: h.point, n: h.face.normal, glass: mesh.geometry.attributes.color.getX(h.face.a) < GLASS_MAX };
}
// KIDS ON BOARD, low in the right-hand corner of the rear window, laid on the glass.
const stickers = {};
function stickerGeo(B) {
  if (stickers[B.spec.L] !== undefined) return stickers[B.spec.L];
  const mesh = new THREE.Mesh(B.shell, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  const back = (x, y) => probe(mesh, x, y, 0, 0, 0, -1);
  let y0 = B.spec.gh.roof - 0.12;
  while (y0 > 0.6) {
    const h = back(-0.4, y0 - 0.015);
    if (!h || !h.glass) break;
    y0 -= 0.015;
  }
  const pos = [], uv = [], idx = [], n = 6, s = 0.2;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = back(-0.48 + (i / (n - 1)) * s, y0 + 0.06 + (j / (n - 1)) * s * 0.8);
      if (!h) return (stickers[B.spec.L] = null);
      pos.push(h.p.x + h.n.x * 0.006, h.p.y + h.n.y * 0.006, h.p.z + h.n.z * 0.006);
      uv.push(1 - i / (n - 1), j / (n - 1));
    }
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return (stickers[B.spec.L] = g);
}
let stickerMat = null;
function sticker() {
  if (stickerMat) return stickerMat;
  const { c, g } = makeCanvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.save();
  g.translate(64, 64);
  g.rotate(Math.PI / 4);
  g.fillStyle = '#111';
  g.fillRect(-42, -42, 84, 84);
  g.fillStyle = '#ffd400';
  g.fillRect(-38, -38, 76, 76);
  g.restore();
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 15px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('KIDS', 64, 47);
  g.fillText('ON', 64, 64);
  g.fillText('BOARD', 64, 81);
  return (stickerMat = new THREE.MeshStandardMaterial({ map: toTex(c, { repeat: false }), transparent: true, roughness: 0.4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
}

// ---------------------------------------------------------------- seats

const seatMat = new THREE.MeshStandardMaterial({ color: 0x2a2b30, roughness: 0.95 });
const boosterMat = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.8 });
const accentMat = new THREE.MeshStandardMaterial({ color: 0x2f6fd6, roughness: 0.7 });
function rbox(parent, w, h, d, mat, x, y, z, rx = 0) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  m.castShadow = true;
  parent.add(m);
  return m;
}
function backSeat(cabin) {
  rbox(cabin, 1.46, 0.24, 0.45, seatMat, 0, BENCH_Y - 0.12, -0.98); // cushion
  rbox(cabin, 1.46, 0.64, 0.15, seatMat, 0, 0.88, -1.28, -0.12); // backrest
  for (const x of [-0.42, 0.42]) rbox(cabin, 0.24, 0.17, 0.09, seatMat, x, 1.27, -1.38, -0.12); // headrests
  rbox(cabin, 1.5, 0.03, 0.45, seatMat, 0, 1.0, -1.58); // parcel shelf
  // Mia: a backless booster with armrests. Leo: a high-back booster with head wings.
  const m = SEATS.mia, l = SEATS.leo;
  rbox(cabin, 0.36, m.boost, 0.38, boosterMat, m.x, BENCH_Y + m.boost / 2, m.z + 0.03);
  for (const s of [-1, 1]) rbox(cabin, 0.05, 0.07, 0.3, boosterMat, m.x + s * 0.19, BENCH_Y + m.boost + 0.03, m.z + 0.02);
  rbox(cabin, 0.38, l.boost, 0.4, boosterMat, l.x, BENCH_Y + l.boost / 2, l.z + 0.03);
  rbox(cabin, 0.4, 0.6, 0.08, boosterMat, l.x, BENCH_Y + 0.36, -1.15, -0.12);
  for (const s of [-1, 1]) {
    rbox(cabin, 0.05, 0.2, 0.11, boosterMat, l.x + s * 0.2, 1.13, -1.13, -0.12);
    rbox(cabin, 0.05, 0.08, 0.3, accentMat, l.x + s * 0.2, BENCH_Y + l.boost + 0.035, l.z + 0.02);
  }
}
function frontSeats(front) {
  for (const x of [-0.38, 0.38]) {
    rbox(front, 0.5, 0.13, 0.5, seatMat, x, SEATS.driver.hipY - 0.07, -0.12);
    rbox(front, 0.5, 0.66, 0.12, seatMat, x, 0.84, -0.5, -0.2);
    rbox(front, 0.26, 0.17, 0.1, seatMat, x, 1.26, -0.6, -0.2);
  }
}

// ---------------------------------------------------------------- people

let cast = null;
export function getCast() {
  if (!cast) {
    cast = { mia: buildPerson(CAST.mia), leo: buildPerson(CAST.leo), parent: buildPerson(CAST.parent) };
    // The real bodies (realPeople.js) arrive a moment later and take over.
    for (const [key, P] of Object.entries(cast)) {
      loadAvatar(key)
        .then((fbx) => {
          makeReal(P, key, fbx);
          if (P.seated && !P.scripted) key === 'parent' ? seatDriver(P) : seatKid(P, SEATS[key]);
        })
        .catch((e) => console.warn('No real body for', key, e));
    }
  }
  return cast;
}

// Root height that puts a kid's hips on their booster cushion.
export function kidSeatY(P, seat) {
  return BENCH_Y + seat.boost + (P.real ? 0.07 : 0.045) - P.d.leg;
}

// Sitting in their booster seats, belted in, bags off.
export function seatKid(P, seat) {
  P.root.position.set(seat.x, kidSeatY(P, seat), seat.z);
  P.root.rotation.set(0, 0, 0);
  P.pack.visible = false;
  P.belt.side(Math.sign(seat.x));
  P.belt.visible = true;
  P.seated = true;
  P.pose({ sit: 1, knee: seat.knee });
}
export function seatDriver(P) {
  const s = SEATS.driver;
  P.root.position.set(s.x, s.hipY - P.d.leg, s.z);
  P.root.rotation.set(0, 0, 0);
  P.bottle.visible = false;
  P.seated = true;
  P.pose({ drive: 1, lean: -0.12 });
}

// ---------------------------------------------------------------- the mirror

let mirrorKit = null;
function mirror(car) {
  if (!mirrorKit) {
    const rt = new THREE.WebGLRenderTarget(384, 120, { type: THREE.HalfFloatType });
    const cam = new THREE.PerspectiveCamera(30, 384 / 120, 0.05, 140);
    const geo = new THREE.PlaneGeometry(0.265, 0.083);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // a mirror flips left and right
    const face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture }));
    face.rotation.y = Math.PI;
    mirrorKit = { rt, cam, face, skip: 0 };
  }
  const K = mirrorKit;
  K.face.position.set(-0.05, 1.34, 0.381);
  car.cockpit.add(K.face);
  K.cam.position.set(-0.05, 1.33, 0.36);
  K.cam.rotation.set(0, 0, 0);
  K.cam.updateMatrixWorld();
  K.cam.lookAt(0.06, 1.06, -1.3);
  car.body.add(K.cam);
  if (car.mirror) car.mirror.scale.set(1.28, 1.5, 1);
  return {
    // Before each frame: the back seat into the mirror (every other frame, and only
    // while you're in first person).
    render(renderer, scene) {
      if (!car.cockpit.visible || (K.skip = (K.skip + 1) % 2)) return;
      const front = car.kids.front, fv = front.visible;
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      car.cockpit.visible = false;
      front.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(K.rt);
      renderer.render(scene, K.cam);
      renderer.setRenderTarget(prev);
      car.cockpit.visible = true;
      front.visible = fv;
      renderer.shadowMap.autoUpdate = auto;
    },
  };
}

// ---------------------------------------------------------------- the whole thing

export function addKids(car, { driver = true } = {}) {
  const B = car.parts, K = kit(B);
  // The kit is shared with the last car: start with every door shut.
  K.shell.attributes.color.array.set(K.orig);
  K.shell.attributes.color.needsUpdate = true;
  K.glass.attributes.color.array.fill(1);
  K.glass.attributes.color.needsUpdate = true;
  car.shellMesh.geometry = K.shell;
  car.paint.alphaTest = 0.5;
  if (car.darkMesh) car.darkMesh.geometry = K.dark;
  const ext = car.exterior;
  ext.add(new THREE.Mesh(K.shell, LINING));
  const glassMesh = new THREE.Mesh(K.glass, GLASS);
  glassMesh.renderOrder = 3;
  ext.add(glassMesh);
  const sg = stickerGeo(B);
  if (sg) ext.add(new THREE.Mesh(sg, sticker()));

  // Doors that open: paint, lining, glass and handle, hinged at the front edge.
  const doors = {};
  for (const [key, D] of Object.entries(K.doors)) {
    const g = new THREE.Group();
    g.position.copy(D.hinge);
    const pane = new THREE.Mesh(D.pane.geo, GLASS);
    pane.renderOrder = 3;
    g.add(new THREE.Mesh(D.body.geo, car.paint), new THREE.Mesh(D.body.geo, LINING), new THREE.Mesh(D.handle, HANDLE), pane);
    g.visible = false;
    ext.add(g);
    const shutHandle = new THREE.Mesh(D.handle, HANDLE);
    shutHandle.position.copy(D.hinge);
    ext.add(shutHandle);
    doors[key] = {
      angle: 0,
      // Open by `a` radians (0 is shut).
      set(a) {
        a = Math.max(0, a);
        const open = a > 0.002;
        if (open !== g.visible) {
          g.visible = open;
          shutHandle.visible = !open;
          setAlpha(K.shell, D.body.tris, 0, open ? null : K.orig);
          setAlpha(K.glass, D.pane.tris, open ? 0 : 1);
        }
        g.rotation.y = -D.sx * a;
        this.angle = a;
      },
    };
  }

  // The cabin (seen from outside and in first person) and the front row (outside
  // only: in first person you are the driver).
  const cabin = new THREE.Group(), front = new THREE.Group();
  car.body.add(cabin, front);
  backSeat(cabin);
  frontSeats(front);
  const C = getCast();
  cabin.add(C.mia.root, C.leo.root);
  front.add(C.parent.root);
  seatKid(C.mia, SEATS.mia);
  seatKid(C.leo, SEATS.leo);
  seatDriver(C.parent);
  C.parent.root.visible = driver;
  for (const P of [C.mia, C.leo, C.parent]) {
    P.setMood(0);
    P.lookYaw = P.lookPitch = 0;
    P.speakT = 0;
    P.scripted = false; // true while the opening scene poses them
  }

  const byName = { Mia: C.mia, Leo: C.leo };
  const kids = {
    cabin, front, doors, cast: C, mood: 0,
    mirror: car.cockpit ? mirror(car) : null,
    look: { Mia: 0, Leo: 0 },
    setMood(m) {
      this.mood = m;
      C.mia.setMood(m);
      C.leo.setMood(m);
    },
    // A kid says a line: their mouth moves and they look at you for a moment.
    speak(name, sec = 1.8) {
      const P = byName[name];
      if (!P) return;
      P.talk(sec);
      P.speakT = sec + 0.6;
    },
    showDriver(on) {
      C.parent.root.visible = on;
    },
    // Life on the back seat: looking out of the windows, legs swinging while they're
    // fine, holding on and watching you when they're scared.
    update(dt, t) {
      {
        for (const [name, P, seat, off, out] of [['Mia', C.mia, SEATS.mia, 0, 1], ['Leo', C.leo, SEATS.leo, 2.1, -1]]) {
          if (!P.seated || P.scripted) continue;
          P.speakT = Math.max(0, (P.speakT || 0) - dt);
          const m = P.mood;
          const toYou = name === 'Mia' ? -0.35 : 0.6;
          let want = out * (0.35 + 0.3 * Math.sin(t * 0.21 + off)) + 0.22 * Math.sin(t * 0.53 + off * 2);
          if (m === 2) want = toYou * 0.6 + 0.1 * Math.sin(t * 1.3 + off);
          else if (m === 1) want *= 0.5;
          if (P.speakT > 0) want = toYou;
          this.look[name] += (want - this.look[name]) * Math.min(1, dt * 3);
          const yaw = this.look[name];
          P.lookYaw = clamp((want - yaw) * 0.8, -0.35, 0.35);
          P.lookPitch = m === 2 ? -0.05 : 0;
          P.pose({ sit: 1, knee: seat.knee, kick: m === 0 ? 1 : 0, t: t + off, grip: m === 2 ? 1 : m === 1 ? 0.3 : 0, headYaw: yaw, headPitch: m === 2 ? -0.1 : 0 });
        }
        if (C.parent.seated && !C.parent.scripted) C.parent.pose({ drive: 1, lean: -0.12 });
      }
      C.mia.update(dt);
      C.leo.update(dt);
      C.parent.update(dt);
    },
  };
  car.kids = kids;
  return kids;
}
