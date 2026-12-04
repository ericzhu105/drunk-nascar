// Cars: a lofted body shell per type (see carBody.js) plus wheels, lights, grille,
// plates and per-type extras (police light bar, taxi sign, race decals). Geometry and
// most materials are shared; each car owns only its paint, tail-light and siren
// materials. The player's car also gets a cockpit, shown instead of the cabin in
// first person.
// Local frame: +z forward, +x the car's left, +y up; wheels rest on y = 0.
import * as THREE from 'three';
import { addKids } from './kids.js';
import * as TX from './textures.js';
import { bodyParts, bodySpec } from './carBody.js';

export const WHEEL_R = 0.34;
export { bodySpec };

let shared = null;
function sharedParts() {
  if (shared) return shared;
  shared = {
    tireMat: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.9 }),
    rimMat: new THREE.MeshStandardMaterial({ map: rimTexture(), metalness: 0.85, roughness: 0.32 }),
    darkMat: new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.8, side: THREE.DoubleSide }),
    headMat: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 3.2, roughness: 0.2 }),
    grilleMat: new THREE.MeshStandardMaterial({ map: grilleTexture(), metalness: 0.6, roughness: 0.45 }),
    plateMat: new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }),
    blackMat: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 }),
    cageMat: new THREE.MeshStandardMaterial({ color: 0x9a9ea4, roughness: 0.35, metalness: 0.8 }),
    shadowMat: new THREE.MeshBasicMaterial({ map: TX.softShadow(), transparent: true, depthWrite: false, opacity: 0.85 }),
    beamMat: new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xffe2b0, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
    wheels: {},
    extras: {},
  };
  return shared;
}

// ---------------------------------------------------------------- small textures
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d') };
}
function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Five-spoke alloy, seen face on.
function rimTexture() {
  const S = 128, { c, g } = canvas(S, S), m = S / 2;
  g.fillStyle = '#0c0d0f';
  g.fillRect(0, 0, S, S);
  g.translate(m, m);
  const lip = g.createRadialGradient(0, 0, 50, 0, 0, 64);
  lip.addColorStop(0, '#6d7277');
  lip.addColorStop(0.5, '#d4d8dc');
  lip.addColorStop(1, '#585c61');
  g.fillStyle = lip;
  g.beginPath(); g.arc(0, 0, 63, 0, Math.PI * 2); g.arc(0, 0, 52, 0, Math.PI * 2, true); g.fill();
  for (let k = 0; k < 5; k++) {
    g.save();
    g.rotate((k / 5) * Math.PI * 2);
    const sp = g.createLinearGradient(-9, 0, 9, 0);
    sp.addColorStop(0, '#8d9297');
    sp.addColorStop(0.5, '#e1e4e7');
    sp.addColorStop(1, '#7b8085');
    g.fillStyle = sp;
    g.beginPath();
    g.moveTo(-7, -12); g.lineTo(-13, -53); g.lineTo(13, -53); g.lineTo(7, -12);
    g.fill();
    g.restore();
  }
  g.fillStyle = '#b9bdc1';
  g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a2c30';
  g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + Math.PI / 5;
    g.beginPath(); g.arc(Math.sin(a) * 10, Math.cos(a) * 10, 1.6, 0, Math.PI * 2); g.fill();
  }
  return tex(c);
}
function grilleTexture() {
  const W = 128, H = 48, { c, g } = canvas(W, H);
  g.fillStyle = '#101113';
  g.fillRect(0, 0, W, H);
  for (let y = 5; y < H - 3; y += 6) {
    g.fillStyle = '#2c2f33';
    g.fillRect(4, y, W - 8, 2);
  }
  g.strokeStyle = '#8d9196';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, W - 3, H - 3);
  return tex(c);
}
function plateTexture() {
  const W = 128, H = 64, { c, g } = canvas(W, H);
  g.fillStyle = '#eef0ea';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#4a5560';
  g.lineWidth = 3;
  g.strokeRect(2, 2, W - 4, H - 4);
  g.fillStyle = '#1d3f7a';
  g.font = '700 11px sans-serif';
  g.textAlign = 'center';
  g.fillText('NIGHT CITY', W / 2, 15);
  g.fillStyle = '#16181b';
  g.font = '700 30px "Avenir Next Condensed", sans-serif';
  g.fillText('7KD 3L9', W / 2, 49);
  return tex(c);
}
// Light pool ahead of the car: bright near the bumper, fading out and to the sides.
function beamTexture() {
  const W = 64, H = 128, { c, g } = canvas(W, H);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = y / H; // 0 far, 1 near
      const spread = 0.18 + 0.82 * (1 - v);
      const dx = (x / W - 0.5) / (0.5 * spread);
      const lat = Math.max(0, 1 - dx * dx);
      const lon = Math.pow(v, 0.7) * (1 - Math.pow(v, 14));
      const a = Math.min(1, lat * lon * 1.1);
      const k = (y * W + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
      img.data[k + 3] = a * 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function signTexture(text, bg, fg) {
  const W = 128, H = 48, { c, g } = canvas(W, H);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = fg;
  g.font = '900 30px "Avenir Next Condensed", Impact, sans-serif';
  g.textAlign = 'center';
  g.fillText(text, W / 2, 35);
  return tex(c);
}

// ---------------------------------------------------------------- wheels
function wheelGeo(wr, w) {
  const P = sharedParts(), key = wr + ':' + w;
  if (P.wheels[key]) return P.wheels[key];
  const rimR = wr * 0.66;
  // Tyre: a lathed cross-section with rounded shoulders, axis along x.
  const prof = [
    [rimR, w / 2 - 0.005], [wr - 0.035, w / 2], [wr - 0.008, w / 2 - 0.025], [wr, w / 2 - 0.06],
    [wr, -w / 2 + 0.06], [wr - 0.008, -w / 2 + 0.025], [wr - 0.035, -w / 2], [rimR, -w / 2 + 0.005],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tire = new THREE.LatheGeometry(prof, 28);
  tire.rotateZ(Math.PI / 2);
  // Rim faces, outward on each side, set slightly into the tyre.
  const faceL = new THREE.CircleGeometry(rimR + 0.004, 28).rotateY(Math.PI / 2).translate(w / 2 - 0.03, 0, 0);
  const faceR = new THREE.CircleGeometry(rimR + 0.004, 28).rotateY(-Math.PI / 2).translate(-w / 2 + 0.03, 0, 0);
  return (P.wheels[key] = { tire, faceL, faceR });
}

function add(parent, geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  parent.add(m);
  return m;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// The player's headlamps are two spot lights owned by the game and moved onto
// whichever car the player drives (adding lights would recompile every shader).
export function mountHeadlights(car, spots) {
  const S = car.spec, half = S.L / 2;
  spots.forEach((l, k) => {
    const sx = k ? 1 : -1;
    l.position.set(sx * (S.W / 2 - 0.32), car.parts.noseY - 0.1, half - 0.1);
    l.target.position.set(sx * 0.9, 0, half + 20);
    car.body.add(l, l.target);
  });
}

// kind: a body type from carBody.js ('sedan', 'hatch', 'suv', 'pickup', 'taxi',
// 'police') or 'stock' for the race cars.
export function buildCar({ kind = 'stock', color = 0xc81d25, accent = '#ffd200', number = 13, sponsor = 'LAST CALL', player = false, kids = false } = {}) {
  const stock = kind === 'stock';
  const P = sharedParts();
  const B = bodyParts(kind), S = B.spec;
  const half = S.L / 2;
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans with roll and pitch
  root.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color: kind === 'police' ? 0xffffff : color,
    vertexColors: true,
    metalness: 0.35,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const exterior = new THREE.Group();
  body.add(exterior);
  const shellMesh = add(exterior, B.shell, paint);
  const darkMesh = add(exterior, B.dark, P.darkMat, 0, 0, 0, false);
  const grilleMesh = add(exterior, B.grille, P.grilleMat, 0, 0, 0, false);
  const plateMesh = add(exterior, B.plates, P.plateMat, 0, 0, 0, false);
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1a12, emissiveIntensity: 0.35, roughness: 0.25 });
  const headMesh = add(body, B.heads, P.headMat, 0, 0, 0, false);
  const tailMesh = add(exterior, B.tails, tailMat, 0, 0, 0, false);

  // Race car extras: splitter, spoiler, door and roof numbers.
  if (stock) {
    add(exterior, box(S.W - 0.02, 0.04, 0.35), P.blackMat, 0, 0.2, half - 0.12, false);
    const spoiler = add(exterior, box(S.W - 0.12, 0.2, 0.04), P.blackMat, 0, B.deckY + 0.08, -half + 0.08);
    spoiler.rotation.x = -0.35;
    const door = new THREE.MeshStandardMaterial({ map: TX.doorPanel(number, sponsor, accent), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.55), door);
      d.position.set(sx * (B.sideX + 0.008), 0.6, -0.05);
      d.rotation.y = (sx * Math.PI) / 2;
      exterior.add(d);
    }
    const roofNum = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshStandardMaterial({ map: TX.roofNumber(number), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
    roofNum.rotation.x = -Math.PI / 2;
    roofNum.rotation.z = Math.PI / 2;
    roofNum.position.set(0, B.roofY + 0.005, (S.gh.frontTop + S.gh.rearTop) / 2);
    exterior.add(roofNum);
  }

  // Police: light bar (red on the driver's side), push bar, door panels.
  let siren = null;
  if (kind === 'police') {
    const y = B.roofY, z = (S.gh.frontTop + S.gh.rearTop) / 2 + 0.12;
    add(exterior, box(1.3, 0.07, 0.3), P.blackMat, 0, y + 0.02, z, false);
    const red = new THREE.MeshStandardMaterial({ color: 0x400008, emissive: 0xff1424, emissiveIntensity: 0.15, roughness: 0.2 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1a4dff, emissiveIntensity: 0.15, roughness: 0.2 });
    add(exterior, box(0.56, 0.1, 0.26), red, 0.33, y + 0.1, z, false);
    add(exterior, box(0.56, 0.1, 0.26), blue, -0.33, y + 0.1, z, false);
    add(exterior, box(1.2, 0.3, 0.06), P.blackMat, 0, 0.55, half + 0.08);
    for (const sx of [-1, 1]) add(exterior, box(0.06, 0.3, 0.18), P.blackMat, sx * 0.45, 0.55, half - 0.01, false);
    if (!P.extras.policeDoor) P.extras.policeDoor = new THREE.MeshStandardMaterial({ map: TX.policeDoor(), transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.45), P.extras.policeDoor);
      d.position.set(sx * (B.sideX + 0.008), 0.62, B.zB + 0.05);
      d.rotation.y = (sx * Math.PI) / 2;
      exterior.add(d);
    }
    siren = { red, blue };
  }

  // Taxi: lit roof sign.
  if (kind === 'taxi') {
    if (!P.extras.taxi) P.extras.taxi = new THREE.MeshStandardMaterial({ color: 0xffffff, map: signTexture('TAXI', '#f4c20d', '#111'), emissive: 0xffffff, emissiveMap: signTexture('TAXI', '#b08a00', '#000'), emissiveIntensity: 0.9 });
    add(exterior, box(0.7, 0.2, 0.26), P.extras.taxi, 0, B.roofY + 0.11, (S.gh.frontTop + S.gh.rearTop) / 2, false);
  }

  // Wheels: steer group -> spin group.
  const W = wheelGeo(S.wr, S.tyreW);
  const track = S.W / 2 - 0.035 - S.tyreW / 2;
  const wheels = [];
  for (const [x, z, front] of [[track, S.axleF, true], [-track, S.axleF, true], [track, S.axleR, false], [-track, S.axleR, false]]) {
    const steer = new THREE.Group();
    steer.position.set(x, S.wr, z);
    const spin = new THREE.Group();
    steer.add(spin);
    add(spin, W.tire, P.tireMat);
    add(spin, x > 0 ? W.faceL : W.faceR, P.rimMat, 0, 0, 0, false);
    root.add(steer);
    wheels.push({ steer, spin, front });
  }

  // Soft contact shadow so the car sits on the road even without shadow maps, and
  // the pool of headlight on the road ahead.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(S.W + 0.6, S.L + 0.7), P.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.renderOrder = 1;
  root.add(shadow);
  if (!P.extras.beam) P.extras.beam = new THREE.PlaneGeometry(3.6, 11).rotateX(-Math.PI / 2);
  const beam = new THREE.Mesh(P.extras.beam, P.beamMat);
  beam.position.set(0, 0.05, half + 5.6);
  beam.renderOrder = 2;
  root.add(beam);

  // The bodywork that dents in a crash (crashFx.js); the lights and grille go with it.
  const dentable = [shellMesh, darkMesh, grilleMesh, plateMesh, headMesh, tailMesh];
  const car = { root, body, exterior, shellMesh, darkMesh, dentable, wheels, paint, tailMat, headMat: P.headMat, siren, beam, spec: S, parts: B, cockpit: null, steeringWheel: null };

  if (player) buildCockpit(car, paint, stock);
  if (kids) {
    addKids(car, { driver: player });
    // Real windows and a lined cabin replace the cockpit's own pillars and panels.
    if (car.cockpitFrame) for (const m of car.cockpitFrame) m.visible = false;
  }
  return car;
}

function buildCockpit(car, paint, cage = true) {
  const P = sharedParts();
  const c = new THREE.Group();
  c.visible = false;
  car.body.add(c);
  const frame = [add(c, car.parts.shell, paint, 0, 0, 0, false)]; // the shell's inside faces cull, so only the hood shows
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.3 });
  add(c, new THREE.BoxGeometry(1.74, 0.05, 2.6), dark, 0, 0.32, -0.1, false); // floor
  const dash = add(c, new THREE.BoxGeometry(1.74, 0.42, 0.5), dark, 0, 0.76, 0.86, false);
  dash.rotation.x = 0.12;
  add(c, new THREE.BoxGeometry(1.74, 0.03, 0.12), carbon, 0, 1.0, 1.07, false); // cowl lip
  for (const sx of [-1, 1]) {
    frame.push(add(c, new THREE.BoxGeometry(0.08, 0.74, 2.4), dark, sx * 0.86, 0.68, -0.05, false)); // door panels
    const pil = add(c, new THREE.BoxGeometry(0.07, 0.84, 0.08), carbon, sx * 0.75, 1.22, 0.69, false); // A-pillars
    pil.rotation.x = -1.07;
    frame.push(pil, add(c, new THREE.BoxGeometry(0.07, 0.42, 0.07), carbon, sx * 0.8, 1.22, -0.45, false)); // B-pillars
    if (cage) add(c, new THREE.BoxGeometry(0.04, 0.04, 1.1), P.cageMat, sx * 0.7, 1.4, -0.1, false); // cage rails
  }
  frame.push(add(c, new THREE.BoxGeometry(1.56, 0.04, 1.3), dark, 0, 1.44, -0.25, false)); // roof liner
  car.cockpitFrame = frame;
  if (cage) {
    const cross = add(c, new THREE.CylinderGeometry(0.022, 0.022, 1.4, 8), P.cageMat, 0, 1.38, 0.3, false);
    cross.rotation.z = Math.PI / 2;
  }
  car.mirror = add(c, new THREE.BoxGeometry(0.22, 0.06, 0.03), carbon, -0.05, 1.35, 0.4, false); // mirror

  // Digital dash in front of the driver, redrawn by the game.
  const dc = document.createElement('canvas');
  dc.width = 256;
  dc.height = 96;
  const dTex = new THREE.CanvasTexture(dc);
  dTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), new THREE.MeshBasicMaterial({ map: dTex, color: new THREE.Color(1.3, 1.3, 1.3) }));
  screen.position.set(0.38, 1.0, 0.72);
  screen.rotation.set(0.35, Math.PI, 0);
  c.add(screen);
  const hoodBin = add(c, new THREE.BoxGeometry(0.42, 0.05, 0.16), carbon, 0.38, 1.085, 0.74, false);
  hoodBin.rotation.x = -0.2;
  car.dash = { canvas: dc, ctx: dc.getContext('2d'), tex: dTex, t: 0 };

  const wheel = new THREE.Group();
  wheel.position.set(0.38, 0.97, 0.5);
  wheel.rotation.x = -0.42;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 32), P.blackMat);
  wheel.add(rim);
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.02), carbon);
    s.position.y = -0.08;
    const piv = new THREE.Group();
    piv.rotation.z = (k / 3) * Math.PI * 2 + Math.PI;
    piv.add(s);
    wheel.add(piv);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12).rotateX(Math.PI / 2), carbon);
  wheel.add(hub);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0xffd200 }));
  mark.position.y = 0.17;
  wheel.add(mark);
  c.add(wheel);
  car.cockpit = c;
  car.steeringWheel = wheel;
}

export function drawDash(car, rpm, mph, gear) {
  const d = car.dash;
  if (!d) return;
  const g = d.ctx;
  g.fillStyle = '#050608';
  g.fillRect(0, 0, 256, 96);
  const n = 16, lit = Math.round((Math.min(7400, rpm) / 7400) * n);
  for (let i = 0; i < n; i++) {
    g.fillStyle = i >= lit ? '#1a1d22' : i > 13 ? '#ff3b30' : i > 10 ? '#ffb627' : '#3ee07a';
    g.fillRect(8 + i * 15, 8, 12, 14);
  }
  g.fillStyle = '#fff';
  g.font = 'italic 900 54px "Avenir Next Condensed", Impact, sans-serif';
  g.textAlign = 'right';
  g.fillText(String(mph), 170, 82);
  g.font = '700 16px "Avenir Next Condensed", sans-serif';
  g.fillStyle = '#9aa';
  g.fillText('MPH', 214, 82);
  g.textAlign = 'center';
  g.fillStyle = '#ffb627';
  g.font = 'italic 900 40px "Avenir Next Condensed", Impact, sans-serif';
  g.fillText(gear, 236, 70);
  d.tex.needsUpdate = true;
}

export const EYE = new THREE.Vector3(0.38, 1.24, -0.1);

// The school-run car keeps its body on in first person (its windows are real and its
// cabin is lined); only the front row hides, since you are the driver.
export function setCockpitView(car, on) {
  if (!car.cockpit) return;
  car.cockpit.visible = on;
  if (car.kids) {
    car.exterior.visible = true;
    car.kids.front.visible = !on;
  } else car.exterior.visible = !on;
}
