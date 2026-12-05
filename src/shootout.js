// Shootouts. Once a cop has had you in sight for a few seconds, you can get out of the
// car with a pistol (F; you don't have to; moving, you stand on the brake first). Units
// that see you get out come for you: they pull up, officers get out by their cars and
// draw on you. They hold fire and shout commands until you threaten them (raise the gun
// at one of them, or fire); then they fight from behind their cars: down behind the
// bonnet, up for a burst of two or three, down again, and they duck when rounds come
// close. They wear vests. Stand there long enough without dropping it and they close in
// and take you down; G puts the gun down and your hands up.
//
// On foot it plays like a third-person shooter: the mouse moves a crosshair fixed in
// the middle of the screen and the round goes where it points, give or take a spread
// (drawn as the gap in the crosshair) that grows with moving, jumping, firing fast and
// drink. Right mouse zooms in over your shoulder and tightens it. Recoil kicks the view
// up; drink makes the aim drift. Space jumps. You take several hits before you go down.
//
// Cars, buildings, poles and trees stop bullets, so their cars and yours are cover:
// crouch (C) behind your car's cabin and nothing reaches you; behind the bonnet or the
// boot you can still fire over it. Rounds leave holes in cars and walls, brass flies
// out of the ejection port, the muzzle flash lights the street, and a near miss cracks
// past your ear.
//
// Out of the car you can also shoot the cops still sitting in their cars: enough rounds
// into a police car (fewer through the glass) and its driver's out of the chase; the car
// rolls to a stop with nobody getting out of it. The first cop of the day (city.js
// spawnDumb) is the dumb one: slow to notice, slow to get out, a poor shot, alone, and
// backup takes its time.
//
// You on foot are the parent from the opening scene, the same body that sits in the
// driver's seat. The officers are built in code (people.js) in navy uniforms and caps.
// Everyone carries Poly Haven's Service Pistol (CC0, public/weapons); until it has
// loaded, a pistol built from boxes stands in.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildPerson } from './people.js';
import { seatDriver, SEATS } from './kids.js';
import { setCockpitView } from './carModel.js';
import { collideCircle, surfaceAt, camReach } from './worldQuery.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => clamp(t, 0, 1);
const smooth = (t) => ((t = clamp01(t)), t * t * (3 - 2 * t));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 0.577;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Keyframes [u, x, z, rootY, sit, lean, yaw], eased between keys (as in intro.js).
function keys(K, u) {
  let i = 1;
  while (i < K.length - 1 && K[i][0] < u) i++;
  const a = K[i - 1], b = K[i], k = smooth((u - a[0]) / (b[0] - a[0] || 1));
  return a.map((v, j) => (j === 6 ? a[6] + wrap(b[6] - a[6]) * k : lerp(v, b[j], k)));
}

export const EXIT_NEAR = 22; // a police car this close (m) and you can get out
// "Get out" (and F) come once a cop has watched you for EXIT_WAIT s, not at a glimpse,
// and go EXIT_HOLD s after they lose you, so the prompt doesn't flicker (Eric,
// 2026-12-04: "the f is annoying… should it have like 3 seconds before it starts appearing").
const EXIT_WAIT = 3, EXIT_HOLD = 1.5;
// And it's a tip, not a sign that stays up (Eric, 2026-12-04: "the f to get out on screen
// all the time is kinda annoying… it should be more as an instructional"): it shows for
// EXIT_TIP s when you can get out, EXIT_TIPS times a run, and F works whenever a cop is
// watching. A phone keeps its Get out button (its only way out), quiet once the tip is over.
const EXIT_TIP = 4, EXIT_TIPS = 2;
// Your guns (Eric, 2026-12-04: "make the magazine longer and after 5 kills it should
// unlock a machine gun"). The pistol is semi-automatic, as fast as you click. Put
// KILLS_FOR_MG officers down in a run (a police car's driver taken out counts too) and a
// machine gun takes its place until the run ends: it fires while the button is held,
// with a longer magazine, more spread and a lighter kick per round. gap: seconds
// between rounds; bloom: spread added per round, up to bloomMax; kick: how far a round
// throws the view up.
const PISTOL = { kind: 'pistol', mag: 20, reload: 1.6, gap: 0.12, auto: false, bloom: 0.0045, bloomMax: 0.016, kick: 0.034 };
const MG = { kind: 'mg', mag: 40, reload: 2.2, gap: 0.09, auto: true, bloom: 0.0028, bloomMax: 0.024, kick: 0.016 };
const KILLS_FOR_MG = 5;
const JUMP_V = 3.6, GRAV = 13; // a jump about half a metre high
const FOV_HIP = 62, FOV_ADS = 38;
const COP_MAG = 15, COP_RELOAD = 2.3;
const WALK = 1.8, RUN = 4.6;
const MY_HP = 100;
const BODY_R = 0.28, HEAD_R = 0.13, NECK = 1.5, TOP = 1.84, DUCK = 0.42; // crouching drops you DUCK m
// Each car has three collision circles (nose, middle, tail); bullets below these
// heights hit the bonnet, the cabin and the boot.
const CAR_TOP = [1.0, 1.45, 1.05];
const DOOR = { x: 1.5, z: -0.75 }; // where you stand to get in (car frame: +x left)
const STANDOFF = 18; // seconds of standoff before officers close in and take you down
const MAX_COPS = 6;
// Officers get smarter as the run goes on (city.js SMART_AT; Eric, 2026-12-04: "make the
// officers smarter as time goes on"). At full smarts their spread is `aim` smaller, they
// fire `up` sooner after popping up, stay down behind cover `cover` less, duck `duck`
// less long when rounds come close, and come round after you `round` s sooner.
const SMART_FOOT = { aim: 0.35, up: 0.4, cover: 0.35, duck: 0.3, round: 1.3 };

const ORDERS = ['Police! Drop the gun!', 'Drop it! Drop the weapon now!', 'Put it on the ground! Do it now!', "Hands where I can see them!", "Don't do it! Put it down!", 'Get on the ground!'];
const SHOUTS = { fired: ['Shots fired! Shots fired!', 'Taking fire!'], raised: ["Gun's coming up! Drop it!", "Gun! Don't do it!"], down: ['Officer down! Officer down!', 'Officer down, send backup!'], reload: ['Reloading!', 'Cover me, reloading!'], cuff: ['Stay down! Hands behind your back!', "Don't move!"] };
// The dumb cop, when he's the only one there.
const DUMB = {
  orders: ['Uh... police! Freeze! Or... stop!', 'Hold on, I just got my coffee!', 'Sir! Sir! Stop... being drunk!', 'Okay, nobody move! Including me!', 'Is that a real gun? Put it down!'],
  fired: ['Whoa whoa whoa!', 'Hey! That almost hit me!'],
  raised: ["Don't point that at me!", 'Hey! Hey! Easy!'],
  reload: ['How do you reload this thing?', 'Hold on, hold on!'],
  cuff: ['Okay, uh, stay down! Please!', "Don't move! I mean it!"],
};
// Rounds into a police car before it's out of the chase (a hit through the glass counts
// more); the dumb cop's car takes fewer.
const UNIT_HITS = 5, DUMB_HITS = 3;

// ---------------------------------------------------------------- looks

const COP_SKIN = ['#deaa84', '#8d5a3b', '#c68e63', '#f0c8a8', '#6b4430', '#b07a52'];
const COP_HAIR = ['#1d1712', '#111111', '#2b1e17', '#3a2a1c', '#111111', '#5a4632'];
const copSpec = (i) => ({
  name: 'Officer', kid: false, h: 1.77 + (i % 3) * 0.035, skin: COP_SKIN[i % 6], hair: COP_HAIR[i % 6], style: 'adult',
  coat: '#18212f', trim: '#c9a54a', legs: '#1a2230', shoe: '#0c0c0e', shoeTrim: '#0c0c0e', iris: '#3b2f24', lip: '#a86a60', longCoat: true,
});

let MAT = null;
const mats = () =>
  (MAT ||= {
    metal: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, metalness: 0.65, roughness: 0.36 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.85 }),
    navy: new THREE.MeshStandardMaterial({ color: 0x18212f, roughness: 0.8 }),
    visor: new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.35, metalness: 0.2 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a54a, roughness: 0.35, metalness: 0.85 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8963e, roughness: 0.28, metalness: 1 }),
  });

// A pistol in the right hand. Built barrel along +z, top +y, then turned so the barrel
// runs down the hand (-y in the hand joint) and the top faces the back of the hand:
// with the arm out straight it points where the arm points.
// The Service Pistol model, loaded once and shared. Its parts are in metres with the
// barrel along +x; in a pistol group the barrel is +z, up is +y and the grip sits at
// the origin.
const GUN = { parts: null };
// Where the model's grip goes in the hand: the realistic body (you) and the built-in
// one (officers) close their hands in slightly different places.
const GUN_FIT = { real: { y: 0.03, z: -0.06 }, built: { y: 0.004, z: -0.035 } };
function loadGun() {
  if (GUN.promise) return GUN.promise;
  GUN.promise = new GLTFLoader()
    .loadAsync(import.meta.env.BASE_URL + 'weapons/service_pistol/service_pistol.gltf')
    .then((gltf) => {
      const parts = {};
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.material.envMapIntensity = 1.2;
        parts[o.name] = o;
      });
      GUN.parts = parts;
      for (const fn of GUN.waiting || []) fn();
      GUN.waiting = null;
    })
    .catch(() => {}); // keep the box pistol
  return GUN.promise;
}

// Put the model on a pistol group (now, or once it has loaded) and hide the boxes.
function dressGun(g, F) {
  if (!GUN.parts) {
    (GUN.waiting ||= []).push(() => dressGun(g, F));
    return;
  }
  const fit = (o) => {
    const w = new THREE.Group();
    w.rotation.y = -Math.PI / 2;
    w.position.set(0, F.y, F.z);
    const c = o.clone();
    w.add(c);
    return w;
  };
  for (const name of ['frame', 'hammer', 'trigger']) if (GUN.parts[name]) g.add(fit(GUN.parts[name]));
  if (GUN.parts.slide) g.userData.slide.add(fit(GUN.parts.slide));
  g.userData.boxes.visible = false;
  // The model's slide stops short of the barrel, which ends 17.6 cm ahead.
  g.userData.muzzle.position.set(0, 0.06 + F.y, 0.178 + F.z);
}

function pistol(P) {
  const M = mats();
  const g = new THREE.Group();
  const boxes = new THREE.Group(); // stand-in until the model loads
  g.add(boxes);
  const box = (w, h, d, m, x, y, z, rx = 0, to = boxes) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    b.castShadow = true;
    to.add(b);
    return b;
  };
  const slide = new THREE.Group(); // moves back with each shot
  g.add(slide);
  box(0.029, 0.033, 0.19, M.metal, 0, 0.064, 0.055, 0, boxes);
  box(0.026, 0.022, 0.15, M.metal, 0, 0.038, 0.045); // frame
  box(0.031, 0.11, 0.046, M.grip, 0, 0.0, -0.005, 0.24); // grip
  box(0.006, 0.026, 0.05, M.metal, 0, 0.018, 0.045); // trigger guard
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.064, 0.16);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.slide = slide;
  g.userData.boxes = boxes;
  g.userData.kind = 'pistol';
  dressGun(g, P.real ? GUN_FIT.real : GUN_FIT.built);
  g.rotation.x = Math.PI / 2;
  g.position.set(0, -P.d.hand * 0.55, 0.012);
  P.j.haR.add(g);
  return g;
}

// The machine gun: a compact one, held like the pistol (grip in the right hand, the left
// hand round it), built from boxes in the pistol group's frame (barrel along +z, top
// +y, the grip where the Service Pistol's grip sits): a long receiver and barrel, a
// straight magazine ahead of the trigger guard, a wire stock, sights, and a bolt handle
// that snaps back with each round (the "slide").
function machineGun(P) {
  const M = mats();
  const g = new THREE.Group();
  const part = (geo, m, x, y, z, rx = 0, to = g) => {
    const b = new THREE.Mesh(geo, m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    b.castShadow = true;
    to.add(b);
    return b;
  };
  const box = (w, h, d, m, x, y, z, rx, to) => part(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, to);
  const rod = (r, len, m, x, y, z) => part(new THREE.CylinderGeometry(r, r, len, 12), m, x, y, z, Math.PI / 2);
  box(0.046, 0.062, 0.32, M.metal, 0, 0.085, 0.04); // receiver, z -0.12..0.20
  box(0.05, 0.034, 0.11, M.grip, 0, 0.052, 0.15); // handguard under the front
  rod(0.012, 0.1, M.metal, 0, 0.09, 0.25); // barrel, to z 0.30
  rod(0.016, 0.03, M.metal, 0, 0.09, 0.29); // muzzle
  box(0.034, 0.11, 0.05, M.grip, 0, 0.02, -0.05, 0.3); // grip
  box(0.028, 0.16, 0.04, M.metal, 0, -0.03, 0.045, -0.12); // magazine, raked forward
  box(0.006, 0.006, 0.05, M.metal, 0, 0.015, -0.01); // trigger guard
  box(0.006, 0.02, 0.006, M.metal, 0, 0.035, -0.012); // trigger
  box(0.016, 0.022, 0.012, M.metal, 0, 0.124, 0.18); // front sight
  box(0.024, 0.018, 0.016, M.metal, 0, 0.122, -0.09); // rear sight
  // Wire stock: two rods back from the receiver and a butt plate.
  box(0.008, 0.008, 0.13, M.metal, 0.016, 0.075, -0.185);
  box(0.008, 0.008, 0.13, M.metal, -0.016, 0.075, -0.185);
  box(0.04, 0.09, 0.014, M.grip, 0, 0.06, -0.25);
  const slide = new THREE.Group(); // the bolt handle
  g.add(slide);
  box(0.03, 0.012, 0.014, M.metal, 0.03, 0.1, 0.06, 0, slide);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.09, 0.305);
  g.add(muzzle);
  Object.assign(g.userData, { muzzle, slide, kind: 'mg' });
  g.rotation.x = Math.PI / 2;
  g.position.set(0, -P.d.hand * 0.55, 0.012);
  P.j.haR.add(g);
  return g;
}

// A peaked police cap with a badge.
function cap(P) {
  const M = mats(), R = P.d.R, sy = P.d.sy;
  const g = new THREE.Group();
  g.position.set(0, 0.8 * R * sy + R * 0.62, 0.01 * R);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.04, R * 0.9, R * 0.62, 22), M.navy);
  crown.position.y = R * 0.22;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R * 0.92, R * 0.2, 22), M.visor);
  band.position.y = -0.04 * R;
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.85, R * 0.85, R * 0.05, 18, 1, false, -Math.PI / 2, Math.PI), M.visor);
  peak.scale.set(1, 1, 0.75);
  peak.position.set(0, -0.1 * R, R * 0.38);
  peak.rotation.x = 0.22;
  const badge = new THREE.Mesh(new THREE.BoxGeometry(R * 0.28, R * 0.3, R * 0.04), M.gold);
  badge.position.set(0, R * 0.2, R * 0.98);
  badge.rotation.x = -0.12;
  for (const m of [crown, band, peak, badge]) {
    m.castShadow = true;
    g.add(m);
  }
  P.j.head.add(g);
  return g;
}

// The pose on top of a base pose `o` (walking, standing): crouch (0..1) drops the hips
// and bends the knees; aim (0..1) brings both hands up onto the gun at `pitch` with
// `kick` of recoil; hands (0..1) puts them up.
function poseBody(P, o, { aim = 0, pitch = 0, crouch = 0, hands = 0, kick = 0 } = {}) {
  P.pose(o);
  const J = P.j;
  if (crouch > 0.001) {
    const k = P.d.leg / 0.86;
    J.hips.position.y -= 0.38 * k * crouch;
    J.hipL.rotation.x -= 1.25 * crouch;
    J.hipR.rotation.x -= 1.25 * crouch;
    J.knL.rotation.x += 2.0 * crouch;
    J.knR.rotation.x += 2.0 * crouch;
    J.ftL.rotation.x -= 0.75 * crouch;
    J.ftR.rotation.x -= 0.75 * crouch;
    J.spine.rotation.x += 0.3 * crouch;
    J.neck.rotation.x -= 0.12 * crouch;
    J.head.rotation.x -= 0.16 * crouch;
  }
  if (aim > 0.001) {
    // Both arms out to the gun (an isosceles stance), relative to however far the
    // spine leans, so the gun stays level.
    const x = -Math.PI / 2 + 0.04 - pitch - J.spine.rotation.x - kick * 0.35;
    J.shR.rotation.set(lerp(J.shR.rotation.x, x, aim), 0, lerp(J.shR.rotation.z, 0.2, aim));
    J.elR.rotation.x = lerp(J.elR.rotation.x, -0.06 - kick * 0.25, aim);
    J.shL.rotation.set(lerp(J.shL.rotation.x, x + 0.16, aim), 0, lerp(J.shL.rotation.z, -0.52, aim));
    J.elL.rotation.x = lerp(J.elL.rotation.x, -0.5 - kick * 0.25, aim);
    J.head.rotation.x -= 0.06 * aim;
  }
  if (hands > 0.001) {
    J.shL.rotation.set(lerp(J.shL.rotation.x, -2.8, hands), 0, lerp(J.shL.rotation.z, 0.45, hands));
    J.shR.rotation.set(lerp(J.shR.rotation.x, -2.8, hands), 0, lerp(J.shR.rotation.z, -0.45, hands));
    J.elL.rotation.x = lerp(J.elL.rotation.x, -1.2, hands);
    J.elR.rotation.x = lerp(J.elR.rotation.x, -1.2, hands);
  }
  if (P.real) {
    P.real.curl(0.75 * aim, hands > 0.5 ? 0.1 : 0.95);
    P.real.sync();
  }
}

// Lying on their back.
function poseDown(P, k, side) {
  P.pose({});
  const J = P.j;
  J.shL.rotation.set(-0.3 * k, 0, 0.07 + 1.1 * k);
  J.shR.rotation.set(-0.5 * k, 0, -0.07 - 0.9 * k);
  J.knL.rotation.x = 0.5 * k;
  J.hipL.rotation.x = -0.35 * k;
  J.head.rotation.set(0.1 * k, 0.6 * k * side, 0);
  if (P.real) P.real.sync();
}

// ---------------------------------------------------------------- effects

function radialTex(stops, star = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  // Drawn round the middle. The gradient lives in the same (moved) coordinates, so it
  // has to be made after the move, centred on 0, 0.
  g.translate(32, 32);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 32);
  for (const [at, col] of stops) r.addColorStop(at, col);
  g.fillStyle = r;
  for (let k = 0; k < star; k++) {
    g.rotate(TAU / star);
    g.beginPath();
    g.moveTo(-4, 0);
    g.lineTo(0, 30);
    g.lineTo(4, 0);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, star ? 14 : 32, 0, TAU);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Muzzle flashes (with a light that flashes on the street), tracers, brass, holes.
class GunFx {
  constructor(scene) {
    this.scene = scene;
    const N = (this.n = 48);
    this.life = new Float32Array(N);
    this.max = new Float32Array(N).fill(1);
    this.ends = new Float32Array(N * 6);
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.k = 0;
    const tex = radialTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,220,150,0.9)'], [1, 'rgba(255,140,40,0)']], 5);
    this.flashes = [];
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(9, 6, 3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.visible = false;
      s.userData.t = 0;
      scene.add(s);
      this.flashes.push(s);
    }
    this.f = 0;
    // One light, always in the scene (a fixed light count keeps shaders from
    // recompiling), that jumps to each shot.
    this.light = new THREE.PointLight(0xffc27a, 0, 11, 2);
    scene.add(this.light);
    this.lightT = 0;

    // Spent brass.
    const B = (this.nb = 60);
    this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.019, 6), mats().brass, B);
    this.brass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.brass.frustumCulled = false;
    this.brass.castShadow = false;
    scene.add(this.brass);
    this.bp = new Float32Array(B * 3);
    this.bv = new Float32Array(B * 3);
    this.ba = new Float32Array(B * 3); // tumble angles
    this.bw = new Float32Array(B * 3); // tumble rates
    this.bg = new Float32Array(B); // ground height under it
    this.bs = new Uint8Array(B); // 0 unused, 1 flying, 2 at rest
    this.bk = 0;
    this.bLive = 0;
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < B; i++) this.brass.setMatrixAt(i, m);

    // Bullet holes.
    const hole = radialTex([[0, 'rgba(8,8,8,1)'], [0.35, 'rgba(12,12,12,0.95)'], [0.55, 'rgba(40,38,36,0.55)'], [1, 'rgba(60,58,55,0)']]);
    this.holeMat = new THREE.MeshBasicMaterial({ map: hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.holeGeo = new THREE.PlaneGeometry(0.075, 0.075);
    this.holes = [];
    this.hk = 0;
  }
  tracer(a, b) {
    const i = this.k;
    this.k = (i + 1) % this.n;
    const L = a.distanceTo(b);
    if (L < 1) return;
    this.ends.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
    this.life[i] = this.max[i] = Math.min(0.11, 0.025 + L / 500);
  }
  flash(p) {
    const s = this.flashes[this.f];
    this.f = (this.f + 1) % this.flashes.length;
    s.position.copy(p);
    s.scale.setScalar(rand(0.3, 0.44));
    s.material.rotation = rand(0, TAU);
    s.visible = true;
    s.userData.t = 0.04;
    this.light.position.copy(p);
    this.light.intensity = 26;
    this.lightT = 0.045;
  }
  // A case flies out of the right side of the gun.
  eject(p, d) {
    const i = this.bk;
    this.bk = (i + 1) % this.nb;
    const rx = -d.z, rz = d.x, rl = Math.hypot(rx, rz) || 1; // shooter's right
    this.bp.set([p.x - d.x * 0.09, p.y + 0.02, p.z - d.z * 0.09], i * 3);
    const s = rand(1.6, 2.6);
    this.bv.set([(rx / rl) * s - d.x * 0.4, rand(1.6, 2.6), (rz / rl) * s - d.z * 0.4], i * 3);
    this.ba.set([rand(0, TAU), rand(0, TAU), rand(0, TAU)], i * 3);
    this.bw.set([rand(-30, 30), rand(-30, 30), rand(-30, 30)], i * 3);
    surfaceAt(p.x, p.z, _s);
    this.bg[i] = _s.h + 0.005;
    this.bs[i] = 1;
    this.bLive = 3;
  }
  // A hole where it hit: on a car (it moves with the car), a wall or the road.
  hole(H, d) {
    let m = this.holes[this.hk];
    if (!m) {
      m = new THREE.Mesh(this.holeGeo, this.holeMat);
      m.renderOrder = 2;
      this.holes.push(m);
    }
    this.hk = (this.hk + 1) % 90;
    const n = _n;
    if (H.kind === 'wall') n.set(H.nx, 0, H.nz);
    else if (H.kind === 'ground') n.set(0, 1, 0);
    else if (H.kind === 'car') {
      if (H.y > H.top - 0.06) n.set(0, 1, 0);
      else n.set(H.x - H.cx, 0, H.z - H.cz).normalize();
    } else return;
    this.scene.add(m);
    m.position.set(H.x, H.y, H.z).addScaledVector(n, 0.012);
    m.lookAt(_v3.copy(m.position).add(n));
    m.rotateZ(rand(0, TAU));
    m.scale.setScalar(rand(0.8, 1.2));
    if (H.kind === 'car') H.car.mesh.root.attach(m);
  }
  clear() {
    this.life.fill(0);
    for (const s of this.flashes) s.visible = false;
    for (const m of this.holes) m.removeFromParent();
    this.bs.fill(0);
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.nb; i++) this.brass.setMatrixAt(i, z);
    this.brass.instanceMatrix.needsUpdate = true;
  }
  update(dt, audio) {
    for (const s of this.flashes) {
      if (!s.visible) continue;
      if ((s.userData.t -= dt) <= 0) s.visible = false;
    }
    if (this.lightT > 0 && (this.lightT -= dt) <= 0) this.light.intensity = 0;
    const P = this.pos.array, C = this.col.array, E = this.ends;
    for (let i = 0; i < this.n; i++) {
      const b = i * 6;
      if (this.life[i] <= 0) {
        P.fill(0, b, b + 6);
        C.fill(0, b, b + 6);
        continue;
      }
      this.life[i] -= dt;
      const u = 1 - Math.max(0, this.life[i]) / this.max[i]; // 0 -> 1 along the flight
      const L = Math.hypot(E[b + 3] - E[b], E[b + 4] - E[b + 1], E[b + 5] - E[b + 2]);
      const head = Math.min(1, u * 1.15), tail = Math.max(0, head - 3 / L);
      for (let k = 0; k < 3; k++) {
        P[b + k] = lerp(E[b + k], E[b + 3 + k], tail);
        P[b + 3 + k] = lerp(E[b + k], E[b + 3 + k], head);
      }
      const v = 1 - u * 0.5;
      C.set([0.5 * v, 0.38 * v, 0.16 * v, 2.6 * v, 2.0 * v, 1.0 * v], b);
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
    // Brass: thrown, tumbling, bouncing on the ground, then lying there.
    if (this.bLive > 0) {
      this.bLive -= dt;
      const { bp, bv, ba, bw, bg, bs } = this;
      for (let i = 0; i < this.nb; i++) {
        if (bs[i] !== 1) continue;
        const a = i * 3;
        this.bLive = Math.max(this.bLive, 0.2);
        bv[a + 1] -= 9.8 * dt;
        for (let k = 0; k < 3; k++) {
          bp[a + k] += bv[a + k] * dt;
          ba[a + k] += bw[a + k] * dt;
        }
        if (bp[a + 1] < bg[i]) {
          bp[a + 1] = bg[i];
          if (bv[a + 1] < -1.2) {
            if (audio && Math.random() < 0.7) audio.casing();
            bv[a + 1] *= -0.35;
            bv[a] *= 0.5;
            bv[a + 2] *= 0.5;
            for (let k = 0; k < 3; k++) bw[a + k] *= 0.5;
          } else {
            bs[i] = 2; // lies on its side
            ba[a] = Math.PI / 2;
            ba[a + 2] = 0;
          }
        }
        _e.set(ba[a], ba[a + 1], ba[a + 2]);
        _m.compose(_v3.set(bp[a], bp[a + 1] + (bs[i] === 2 ? 0.004 : 0), bp[a + 2]), _q.setFromEuler(_e), _one);
        this.brass.setMatrixAt(i, _m);
      }
      this.brass.instanceMatrix.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- ray casts

// Where a ray (o + d t, d unit) enters an upright cylinder at (cx, cz), radius r, from
// height y0 to y1. -1 for a miss.
function cyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const px = ox - cx, pz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t0 = (-b - sq) / a, t1 = (-b + sq) / a;
  if (t1 < 0) return -1;
  t0 = Math.max(t0, 0);
  if (Math.abs(dy) < 1e-9) {
    if (oy < y0 || oy > y1) return -1;
  } else {
    let s0 = (y0 - oy) / dy, s1 = (y1 - oy) / dy;
    if (s0 > s1) [s0, s1] = [s1, s0];
    t0 = Math.max(t0, s0);
    t1 = Math.min(t1, s1);
  }
  return t0 <= t1 ? t0 : -1;
}

// How close a ray (from o along d, out to t) comes to point p.
function missBy(o, d, t, px, py, pz) {
  const k = clamp((px - o.x) * d.x + (py - o.y) * d.y + (pz - o.z) * d.z, 0, t);
  return Math.hypot(o.x + d.x * k - px, o.y + d.y * k - py, o.z + d.z * k - pz);
}

const _c = {}, _s = {}, _v4 = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _n = new THREE.Vector3(), _o = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1);
const HIT = { kind: 'none', t: 0, who: null, head: false, car: null, x: 0, y: 0, z: 0 };

export class Shootout {
  constructor(game) {
    this.g = game;
    this.active = false; // out of the car (getting out and in included)
    this.phase = '';
    this.cops = []; // officers on foot
    this.pool = [];
    this.built = 0;
    this.me = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, air: false, land: 0, speed: 0, hp: MY_HP, mag: PISTOL.mag, ph: 0, run: false, crouch: 0 };
    this.guns = {}; // your pistol and machine gun, each made the first time it's needed (arm)
    this.tg = { x: 0, z: 0, vx: 0, vz: 0, speed: 0 }; // what the police cars drive at while you're on foot
    this.fx = new GunFx(game.scene);
    loadGun();
    this.camYaw = 0;
    this.camPitch = 0.12;
    this.aim = 0; // how far the gun is up (0 low ready, 1 aimed)
    this.ads = 0; // right mouse: zoomed in over the shoulder
    this.aimPt = new THREE.Vector3(); // the point the crosshair is on
    this.over = null; // the officer under the crosshair
    Object.assign(this, { kickP: 0, kickY: 0, bloom: 0, spreadNow: 0, markT: 0, markKill: false, camR: 1 });
    const $ = (id) => document.getElementById(id);
    this.el = { hud: $('hud'), foot: $('foot'), state: $('foot-state'), fill: $('foot-fill'), mag: $('foot-mag'), cap: $('foot-cap'), ammo: $('foot-ammo'), mgRow: $('foot-mg'), reload: $('foot-reload'), ret: $('reticle'), act: $('act'), actText: $('act-text'), keys: $('keys') };
    this.el.pips = this.el.mgRow ? [...this.el.mgRow.querySelectorAll('i')] : [];
    this.keysText = this.el.keys ? this.el.keys.innerHTML : '';
    this.reset();
  }

  // A new run (or the end of one): everyone off the street, you back in your seat.
  reset() {
    for (const o of this.cops) this.stow(o);
    this.cops = [];
    if (this.P && this.active) {
      if (this.P.root.parent) this.P.root.parent.remove(this.P.root);
      this.P.scripted = false;
    }
    for (const k in this.guns) this.guns[k].visible = false;
    if (this.dropped) this.dropped.removeFromParent();
    // kills and mg last the whole run (getting back in the car keeps them).
    Object.assign(this, { active: false, phase: '', fired: false, threat: false, surrendered: false, downed: 0, kills: 0, mg: false, hudW: '', reloadT: 0, fireT: 0, over: null, markT: 0, spawnT: 0, standT: 0, pointT: 0, cmdT: 0, warned: false, limp: false, how: '', bail: 0, seenT: 0, tips: 0, tipT: 0, couldExit: false });
    this.me.hp = MY_HP;
    this.me.mag = PISTOL.mag;
    this.me.crouch = 0;
    this.me.air = false;
    this.g.input?.unlockPointer?.();
    this.fx.clear();
    this.showHud(false);
    this.prompt('');
  }

  // The gun you have: the pistol, or the machine gun once it's unlocked.
  get W() {
    return this.mg ? MG : PISTOL;
  }

  say(text) {
    this.g.hud.kidLine('Officer', text, '#8fb0ff');
  }

  // A line to shout: the dumb cop's version when he's the only officer standing.
  line(kind) {
    const up = this.cops.filter((o) => o.hp > 0);
    const dumb = up.length > 0 && up.every((o) => o.dumb);
    return pick(dumb && DUMB[kind] ? DUMB[kind] : kind === 'orders' ? ORDERS : SHOUTS[kind]);
  }

  // ---------------------------------------------------------------- officers

  officer() {
    let o = this.pool.pop();
    if (!o) {
      const P = buildPerson(copSpec(this.built++));
      if (P.bottle) P.bottle.visible = false;
      P.scripted = true;
      o = { P, gun: pistol(P) };
      cap(P);
      P.root.traverse((m) => {
        if (m.isMesh) m.castShadow = true;
      });
    }
    Object.assign(o, { hp: 100, state: 'exit', t: 0, fireT: 0, moveT: rand(6, 10), hitT: 0, ph: 0, speed: 0, losT: 0, fall: 0, side: 1, aim: 0, crouch: 0, mode: 'cover', modeT: rand(0.2, 1), burst: 0, ammo: COP_MAG, reloadT: 0, supT: 0, kick: 0, limp: false, spot: null, yaw: undefined, stepK: -1, opened: false, fell: false, dumb: false });
    this.g.scene.add(o.P.root);
    return o;
  }

  stow(o) {
    if (o.P.root.parent) o.P.root.parent.remove(o.P.root);
    this.pool.push(o);
  }

  // A unit stops near you: its officers get out on one or both sides.
  park(c) {
    c.parked = true;
    c.drv.hold();
    const alive = this.cops.filter((o) => o.hp > 0).length;
    const n = Math.min(c.dumb ? 1 : this.threat || Math.random() < 0.5 ? 2 : 1, MAX_COPS - alive);
    c.crew = [];
    for (let k = 0; k < n; k++) {
      const o = this.officer();
      o.cop = c;
      o.side = k === 0 ? 1 : -1; // driver (car's left, +x), then passenger
      o.t = -k * 0.35;
      if (c.dumb) {
        // He takes his time getting out, and there isn't much fight in him. Nobody's in
        // a hurry to back him up, either.
        o.dumb = true;
        o.hp = 70;
        o.t = -1.2;
        this.spawnT = Math.max(this.spawnT, 20);
      }
      this.toWorld(c.car, o.side * 0.95, -0.25, o);
      o.y = c.car.visY;
      c.crew.push(o);
      this.cops.push(o);
    }
  }

  // Car frame (+x left, +z forward) to world, into out.x / out.z.
  toWorld(car, lx, lz, out) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    out.x = car.x + s * lz + c * lx;
    out.z = car.z + c * lz - s * lx;
    return out;
  }
  toLocal(car, x, z, out) {
    const dx = x - car.x, dz = z - car.z, s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    out.x = dx * c - dz * s;
    out.z = dx * s + dz * c;
    return out;
  }

  // Cover by their car: the corner on the far side from you, behind the bonnet (where
  // the engine block stops rounds) or the boot.
  pickSpot(o) {
    const car = o.cop.car, L = this.toLocal(car, this.me.x, this.me.z, {});
    const far = Math.abs(L.x) > 1.1 ? -Math.sign(L.x) : o.side;
    const front = L.z > 0 ? 1 : -1;
    const lz = (o.side > 0) === (Math.random() < 0.75) ? front * 1.45 : -front * 1.6;
    o.spot = this.toWorld(car, far * 1.6 + rand(-0.1, 0.1), lz + rand(-0.2, 0.2), {});
  }

  // ---------------------------------------------------------------- shooting

  // The nearest thing a ray from (ox, oy, oz) along d (unit) hits within maxD.
  // from: the shooter (their own body and, within a metre, the car they're shooting
  // over don't count). mine: test your body. cops: test officers' bodies.
  cast(ox, oy, oz, dx, dy, dz, maxD, from, { mine = true, cops = true } = {}) {
    const H = HIT;
    H.kind = 'none';
    H.t = maxD;
    H.who = null;
    H.head = false;
    H.car = null;
    const body = (x, y, z, who, crouch) => {
      const top = y + NECK - DUCK * crouch;
      let t = cyl(ox, oy, oz, dx, dy, dz, x, z, BODY_R, y + 0.05, top);
      if (t >= 0 && t < H.t) {
        H.t = t; H.kind = 'body'; H.who = who; H.head = false;
      }
      t = cyl(ox, oy, oz, dx, dy, dz, x, z, HEAD_R, top, top + TOP - NECK);
      if (t >= 0 && t < H.t) {
        H.t = t; H.kind = 'body'; H.who = who; H.head = true;
      }
    };
    const me = this.me;
    if (mine && from !== me && this.phase === 'foot' && me.hp > 0) body(me.x, me.y, me.z, me, me.crouch);
    if (cops) for (const o of this.cops) if (o !== from && o.hp > 0 && o.state !== 'gone' && o.t > 0.2) body(o.x, o.y, o.z, o, o.crouch);
    for (const car of this.g.cars) {
      const ex = car.x - ox, ez = car.z - oz;
      if (ex * ex + ez * ez > (H.t + 4) * (H.t + 4)) continue;
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      car.circles.forEach((q, i) => {
        const cx = car.x + s * q.o, cz = car.z + c * q.o, top = car.visY + CAR_TOP[i];
        const t = cyl(ox, oy, oz, dx, dy, dz, cx, cz, q.r * 0.9, car.visY + 0.2, top);
        if (t >= 0 && t < H.t && (t >= 1.0 || oy + dy * t < top - 0.3)) {
          H.t = t; H.kind = 'car'; H.car = car; H.who = null;
          H.cx = cx; H.cz = cz; H.top = top; H.part = i;
        }
      });
    }
    // Walls, poles and trees (the static world is 2D: anything there stands taller
    // than a person), and the ground.
    for (let t = 0.5; t < H.t; t += 0.4) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      surfaceAt(x, z, _s);
      if (y <= _s.h + 0.02) {
        H.t = Math.max(0, t - (_s.h + 0.02 - y) / Math.max(1e-3, -dy)); H.kind = 'ground'; H.who = null;
        break;
      }
      if (collideCircle(x, z, 0.02, _c) && _c.depth > 0.01) {
        H.t = t - _c.depth; H.kind = 'wall'; H.who = null;
        H.nx = _c.nx; H.nz = _c.nz;
        break;
      }
    }
    H.x = ox + dx * H.t;
    H.y = oy + dy * H.t;
    H.z = oz + dz * H.t;
    return H;
  }

  // Aim point on a target: the chest, or the head if a car hides the chest.
  aimAt(m, who, from, out) {
    const drop = DUCK * (who.crouch || 0);
    for (const h of [1.2 - drop, 1.66 - drop]) {
      out.set(who.x, who.y + h, who.z).sub(m).normalize();
      const H = this.cast(m.x, m.y, m.z, out.x, out.y, out.z, 120, from, { mine: who === this.me, cops: who !== this.me });
      if (H.who === who) return out;
    }
    return out.set(who.x, who.y + 1.2 - drop, who.z).sub(m).normalize();
  }

  // Bend a direction by a random angle (radians, one sigma).
  spread(d, sig) {
    const yaw = Math.atan2(d.x, d.z) + gauss() * sig;
    const pitch = Math.asin(clamp(d.y, -1, 1)) + gauss() * sig * 0.8;
    return d.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  }

  // What a bullet does where it lands.
  impact(H, d) {
    const fx = this.g.fx;
    if (H.kind === 'car') {
      for (let i = 0; i < 7; i++) fx.sparks.emit(H.x, H.y, H.z, -d.x * rand(1, 4) + rand(-2, 2), rand(0.5, 3), -d.z * rand(1, 4) + rand(-2, 2), rand(0.15, 0.35));
      H.car.damage = Math.min(99, H.car.damage + 0.6);
      // Through a window: glass everywhere.
      const glass = H.part === 1 && H.y > H.car.visY + 0.95;
      for (let i = 0; i < (glass ? 14 : Math.random() < 0.2 ? 2 : 0); i++) fx.glass.emit(H.x, H.y, H.z, d.x * rand(0.5, 2) + rand(-1, 1), rand(0.3, 1.8), d.z * rand(0.5, 2) + rand(-1, 1), rand(0.5, 1));
      if (!glass) this.fx.hole(H, d);
    } else if (H.kind === 'wall' || H.kind === 'ground') {
      fx.puffs.emit(H.x, H.y + 0.05, H.z, rand(-0.3, 0.3), rand(0.3, 0.8), rand(-0.3, 0.3), 0.14, 0.7, 0.7, 0.72, 0.68, 0.62, 0.55);
      for (let i = 0; i < 4; i++) fx.sparks.emit(H.x, H.y + 0.03, H.z, rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5), rand(0.06, 0.16));
      this.fx.hole(H, d);
    } else if (H.kind === 'body') {
      // Cloth kicks up; no gore.
      fx.puffs.emit(H.x, H.y, H.z, d.x * 0.6, 0.2, d.z * 0.6, 0.08, 0.35, 0.35, 0.3, 0.32, 0.36, 0.45);
    }
  }

  // A shot leaves a gun: flash, light, tracer, brass, recoil, sound.
  shot(gun, m, d, H, dist, auto = false) {
    this.fx.flash(m);
    this.fx.tracer(m, _v3.set(H.x, H.y, H.z));
    this.fx.eject(m, d);
    this.impact(H, d);
    this.g.audio.gunshot(1, dist, auto);
    gun.userData.slideT = 0.07;
  }

  // A shot goes where the crosshair is: from the muzzle to the point the middle of the
  // screen is on, bent by the spread. Recoil kicks the view up; it settles back.
  fire() {
    const me = this.me, g = this.g, W = this.W;
    if (this.reloadT > 0 || this.fireT > 0 || this.phase !== 'foot' || me.hp <= 0) return;
    if (me.mag <= 0) return this.reload();
    me.mag--;
    // Held down, the machine gun keeps a steady rate: whatever this frame overshot the
    // gap by comes off the next one (a long pause doesn't bank any).
    this.fireT = W.gap + (this.fireT > -0.05 ? this.fireT : 0);
    this.lastShot = g.time;
    this.aim = Math.max(this.aim, 0.85);
    const T = this.aimRay();
    if (Math.hypot(T.x - me.x, T.z - me.z) > 1.5) me.yaw = Math.atan2(T.x - me.x, T.z - me.z); // square up to it
    const m = this.gun.userData.muzzle.getWorldPosition(_o);
    const d = _v2.copy(T).sub(m);
    if (d.lengthSq() < 0.25) g.rig.camera.getWorldDirection(d);
    d.normalize();
    this.spread(d, this.spreadNow);
    const H = this.cast(m.x, m.y, m.z, d.x, d.y, d.z, 150, me, { mine: false });
    this.shot(this.gun, m, d, H, 0, W.auto);
    this.recoil = 1;
    this.bloom = Math.min(W.bloomMax, this.bloom + W.bloom);
    this.kickP += W.kick * rand(0.82, 1.18) * (1 - 0.3 * me.crouch);
    this.kickY += gauss() * 0.008;
    this.camKick = (this.camKick || 0) + 0.006;
    if (H.kind === 'body' && H.who !== me) {
      this.hurtCop(H.who, H, d);
      this.markT = 0.2;
      this.markKill = H.who.hp <= 0;
      g.audio.hitmark?.(this.markKill);
    } else if (H.kind === 'car' && H.car.isCop) this.hitUnit(H, d);
    // Rounds that go close make officers duck (smarter ones not for as long).
    for (const o of this.cops) if (o.hp > 0 && o !== H.who && missBy(m, d, H.t, o.x, o.y + 1.2 - DUCK * o.crouch, o.z) < 1.6) o.supT = rand(1.2, 2.4) * (1 - SMART_FOOT.duck * this.smarts(o));
    if (!this.fired) {
      this.fired = true;
      this.makeThreat('fired');
      // Shots fired at police: every unit comes.
      const Ht = g.city.heat;
      Ht.level = Math.max(Ht.level, 4);
      Ht.pursuitT = Math.max(Ht.pursuitT, 61);
      g.hud.message('SHOTS FIRED', 'Every unit in the city is on the way.', 2.8, 'police');
      g.talk.say('shots', { force: true });
    } else if (Math.random() < 0.25) g.talk.say('shots');
    if (me.mag === 0) this.reload();
  }

  // A round into a police car with its driver still at the wheel (driving, or the dumb
  // cop dozing): enough of them, fewer through the glass, and he's out. The car rolls to
  // a stop and nobody gets out of it. Pulled up, through the glass it finds whoever is
  // still in their seat.
  hitUnit(H, d) {
    const g = this.g, u = g.city.cops.find((k) => k.car === H.car);
    if (!u || u.out) return;
    const glass = H.part === 1 && H.y > H.car.visY + 0.95;
    if (u.parked) {
      const o = glass && u.crew && u.crew.find((k) => k.hp > 0 && k.state === 'exit' && k.t <= 0.2);
      if (!o) return;
      this.hurtCop(o, H, d, 55);
      this.markT = 0.2;
      this.markKill = o.hp <= 0;
      g.audio.hitmark?.(this.markKill);
      return;
    }
    u.hits = (u.hits || 0) + (glass ? 1.6 : 1);
    this.markT = 0.2;
    this.markKill = u.hits >= (u.dumb ? DUMB_HITS : UNIT_HITS);
    g.audio.hitmark?.(this.markKill);
    if (!this.markKill) return;
    g.city.unitDown(u);
    g.hud.message('UNIT DOWN', 'That car is out of the chase.', 1.8, 'police');
    this.kill(); // after the message, so an unlock shows over it
  }

  makeThreat(why) {
    if (this.threat) return;
    this.threat = true;
    this.surrendered = false;
    if (this.cops.some((o) => o.hp > 0) && SHOUTS[why]) this.say(this.line(why));
  }

  reload() {
    const W = this.W;
    if (this.reloadT > 0 || this.me.mag === W.mag) return;
    this.reloadT = W.reload;
    this.g.audio.reload(W.reload);
  }

  // One more down: an officer, or a police car's driver. The KILLS_FOR_MG-th of a run
  // unlocks the machine gun, loaded, straight into your hands if you're out of the car.
  kill() {
    this.kills++;
    if (this.mg || this.kills < KILLS_FOR_MG) return;
    const g = this.g;
    this.mg = true;
    this.reloadT = 0;
    this.me.mag = MG.mag;
    if (this.active) {
      this.arm();
      this.showHud(true); // "Hold click to shoot"
    }
    g.hud.message('MACHINE GUN UNLOCKED', g.input.touch ? 'Hold FIRE to keep shooting.' : 'Hold the mouse button to keep shooting.', 3, 'amber');
    g.audio.reload(0.9); // racking it
    g.audio.chime();
  }

  // The gun in your hand: the pistol, or the machine gun once it's unlocked. Each is made
  // the first time it's needed and kept (for this body); the one not in use is hidden.
  arm() {
    const P = this.P, kind = this.W.kind;
    if (this.gunOwner !== P) {
      for (const k in this.guns) this.guns[k].removeFromParent();
      this.guns = {};
      this.gunOwner = P;
    }
    const gun = (this.guns[kind] ||= (kind === 'mg' ? machineGun : pistol)(P));
    if (this.gun && this.gun !== gun) {
      gun.visible = this.gun.visible;
      this.gun.visible = false;
    }
    this.gun = gun;
  }

  // Officers wear vests: rounds to the chest knock them back but don't put them down
  // until the third or fourth; legs put them on the ground faster; the head at once.
  hurtCop(o, H, d, dmg = 0) {
    if (!dmg) {
      const rel = (H.y - o.y) / (NECK - DUCK * o.crouch);
      dmg = H.head ? 100 : rel < 0.58 ? 40 : rand(20, 26);
      if (!H.head && rel < 0.58) o.limp = true;
    }
    o.hp -= dmg;
    o.hitT = 0.35;
    o.supT = Math.max(o.supT, 1.2);
    if (o.hp > 0) return;
    o.hp = 0;
    o.state = 'down';
    o.fall = 0;
    o.fallSide = Math.random() < 0.5 ? -1 : 1;
    o.yaw = Math.atan2(-d.x, -d.z); // falls away from the shot
    this.downed++;
    this.kill();
    const c = o.cop;
    if (c && c.crew && c.crew.every((k) => k.hp <= 0)) c.state = 'abandoned'; // the car stays, lights on
    if (this.cops.some((k) => k.hp > 0)) this.say(this.line('down'));
  }

  // How sharp this officer is, 0..1: the police's smarts on the run clock (city.js), and
  // never for the dumb cop.
  smarts(o) {
    return o.dumb ? 0 : this.g.city.smarts || 0;
  }

  // An officer shoots at you (the dumb cop barely aims; smarter ones aim tighter).
  copFire(o) {
    const me = this.me, g = this.g;
    const m = o.gun.userData.muzzle.getWorldPosition(_o);
    const d = this.aimAt(m, me, o, _v2);
    const dd = dist(o, me);
    const sig = (0.04 + dd * 0.0016 + (me.speed > 0.6 ? 0.03 : 0) + (me.speed > 3 ? 0.035 : 0) + (o.limp ? 0.02 : 0) + o.kick * 0.03) * (1 - SMART_FOOT.aim * this.smarts(o));
    this.spread(d, o.dumb ? sig * 2.2 + 0.03 : sig);
    const H = this.cast(m.x, m.y, m.z, d.x, d.y, d.z, 120, o, { cops: false });
    this.shot(o.gun, m, d, H, dd);
    o.kick = 1;
    if (H.who === me) {
      const rel = (H.y - me.y) / (NECK - DUCK * me.crouch);
      // Several hits before you go down, wherever they land (no one-shot kills): the
      // head hurts most, the legs slow you.
      const dmg = H.head ? rand(26, 32) : rel < 0.58 ? rand(8, 11) : rand(11, 15);
      if (!H.head && rel < 0.58) this.limp = true;
      me.hp = Math.max(0, me.hp - dmg);
      this.hurtT = g.time;
      this.stagger = 0.25;
      g.hit = Math.min(1, (g.hit || 0) + dmg / 45);
      g.hud.flash('rgba(170,0,0,0.42)');
      g.audio.ring(0.8);
      this.camKick = (this.camKick || 0) + 0.05;
      if (me.hp <= 0) this.die(d);
    } else if (this.phase === 'foot' && missBy(m, d, H.t, me.x, me.y + 1.5 - DUCK * me.crouch, me.z) < 1.3) {
      // A near miss cracks past.
      g.audio.snap();
      this.camKick = (this.camKick || 0) + 0.008;
    }
  }

  die(d) {
    const g = this.g;
    this.phase = 'dead';
    this.fall = 0;
    this.fell = false;
    this.me.yaw = Math.atan2(-d.x, -d.z);
    g.input.unlockPointer?.();
    g.pendingEnd = 'shot';
    g.endTimer = 2.6;
    g.slowmo = 0.45;
    g.mode = 'wrecking';
    g.hud.message('', '', 0.1);
    this.prompt('');
  }

  // G: the gun goes down on the road and your hands go up.
  surrender(how = 'dropped') {
    const g = this.g, me = this.me;
    this.phase = 'hands';
    this.how = how;
    this.surrendered = true;
    this.t = 0;
    this.knelt = false;
    g.input.unlockPointer?.();
    {
      this.gun.visible = false;
      // Whichever gun you had goes down on the road.
      const kind = this.W.kind;
      if (this.dropped && this.dropped.userData.kind !== kind) {
        this.dropped.removeFromParent();
        this.dropped = null;
      }
      const gun = (this.dropped ||= (() => {
        const p = (kind === 'mg' ? machineGun : pistol)(this.P);
        p.removeFromParent();
        return p;
      })());
      g.scene.add(gun);
      gun.visible = true;
      gun.position.set(me.x + Math.sin(me.yaw) * 0.5, me.y + 0.02, me.z + Math.cos(me.yaw) * 0.5);
      gun.rotation.set(0, me.yaw + 1.2, Math.PI / 2);
      g.audio.clatter(gun.position);
      this.say(pick(SHOUTS.cuff));
    }
    g.pendingEnd = 'surrender';
    g.endTimer = 3.4;
    g.mode = 'wrecking';
    this.prompt('');
  }

  // ---------------------------------------------------------------- getting out and in

  // Whether you could get out now, cops aside: in your own car, driving, no cutscene.
  mayExit() {
    const g = this.g, p = g.player;
    return !this.active && !!p && !g.cine && !p.wrecked && (g.mode === 'sim' || g.mode === 'drive') && !!p.mesh.kids;
  }
  // Whether a cop can see you: a unit in sight (city.js keeps `vis` current), a chasing
  // or parked one close by, or an officer on foot near. A few seconds of it and you can
  // get out (EXIT_WAIT); moving, F stands on the brake first.
  copSees() {
    const g = this.g, p = g.player;
    for (const c of g.city.cops) if (!c.out && (c.vis || ((c.state === 'pursuit' || c.parked) && dist(c.car, p) < EXIT_NEAR))) return true;
    return this.cops.some((o) => o.hp > 0 && dist(o, p) < 30);
  }

  exit() {
    const g = this.g, car = g.player, K = car.mesh.kids, P = K.cast.parent;
    g.stopSwig();
    Object.assign(this, { active: true, phase: 'out', t: 0, car, K, P, seenT: 0 });
    g.audio.carDoor(this.toWorld(car, DOOR.x - 0.45, DOOR.z + 0.2, { y: 0.9 }), true);
    P.scripted = true;
    P.seated = false;
    P.root.visible = true;
    if (P.bottle) P.bottle.visible = false;
    setCockpitView(car.mesh, false);
    this.arm();
    this.gun.visible = false;
    const dy = SEATS.driver.hipY - P.d.leg;
    this.inKeys = [[0, DOOR.x, DOOR.z, 0, 0, 0, -Math.PI / 2], [0.3, 1.22, -0.3, -0.04, 0.15, 0.32, -Math.PI / 2], [0.62, 0.85, -0.3, dy + 0.14, 0.6, 0.5, -0.8], [1, SEATS.driver.x, SEATS.driver.z, dy, 1, -0.12, 0]];
    // Look at the nearest unit.
    let best = null, bd = Infinity;
    for (const c of g.city.cops) {
      const d = dist(c.car, car);
      if (d < bd) { bd = d; best = c.car; }
    }
    this.camYaw = best ? Math.atan2(best.x - car.x, best.z - car.z) : car.yaw;
    this.camPitch = 0.12;
    this.camInit = false;
    Object.assign(this, { over: null, aim: 0, ads: 0, recoil: 0, kickP: 0, kickY: 0, bloom: 0, markT: 0, camR: 1 });
    Object.assign(this.me, { air: false, vy: 0, land: 0 });
    // Grab the mouse for aiming (F counts as the click that allows it; if not, the
    // first click on the game does).
    g.input.wantLock = true;
    g.input.lockPointer();
    this.standT = 0;
    this.cmdT = 0.6;
    this.showHud(true);
    this.prompt('');
    g.talk.say('out', { force: true });
    // Any unit that can see you get out with a gun comes for you.
    const city = g.city;
    for (const c of city.cops) {
      if (c.state !== 'patrol' || !c.vis || c.out) continue;
      if (city.heat.level === 0) city.startPursuit(c, 'Man with a gun');
      else city.joinPursuit(c);
    }
  }

  canEnter() {
    if (this.phase !== 'foot') return false;
    const car = this.car, L = this.toLocal(car, this.me.x, this.me.z, {});
    return Math.hypot(L.x - DOOR.x, L.z - DOOR.z) < 1.7 && !car.wrecked;
  }

  enter() {
    const car = this.car, P = this.P, L = this.toLocal(car, this.me.x, this.me.z, {});
    this.K.front.attach(P.root);
    const yaw = wrap(this.me.yaw - car.yaw);
    this.enterKeys = [[0, L.x, L.z, 0, 0, 0, yaw], [0.25, DOOR.x, DOOR.z, 0, 0, 0, -Math.PI / 2], ...this.inKeys.slice(1).map((k) => [0.25 + k[0] * 0.75, ...k.slice(1)])];
    this.phase = 'in';
    this.t = 0;
    this.g.input.unlockPointer?.();
    this.me.crouch = 0;
    this.prompt('');
  }

  // Back in the seat with the door shut: driving again.
  seated() {
    const g = this.g, P = this.P;
    seatDriver(P);
    P.scripted = false;
    this.gun.visible = false;
    this.K.doors.front.set(0);
    g.audio.carDoor(this.toWorld(this.car, DOOR.x - 0.45, DOOR.z + 0.2, { y: 0.9 }), false);
    this.active = false;
    this.phase = '';
    setCockpitView(this.car.mesh, g.rig.mode === 'cockpit');
    g.rig.apply(this.car);
    g.city.heat.pullT = 0;
    this.showHud(false);
  }

  // ---------------------------------------------------------------- frame

  update(dt) {
    const g = this.g, inp = g.input;
    this.fx.update(dt, g.audio);
    if (!g.city.active) return;
    const live = g.mode === 'sim' || g.mode === 'drive';
    this.fireT -= dt;
    this.markT = Math.max(0, this.markT - dt);
    if (this.reloadT > 0 && (this.reloadT -= dt) <= 0) this.me.mag = this.W.mag;

    if (!this.active) {
      const p = g.player;
      if (this.bail && (!live || !p || p.wrecked || g.cine)) this.bail = 0;
      // How long a cop has been watching: it counts up while one is and back down when
      // none is, so a glimpse doesn't put "Get out" up and a moment out of sight doesn't
      // take it down. A cutscene holds the count; getting out starts it again.
      const ok = live && this.mayExit();
      if (ok) this.seenT = this.copSees() ? Math.min(EXIT_WAIT + EXIT_HOLD, this.seenT + dt) : Math.max(0, this.seenT - dt);
      const can = ok && this.seenT >= EXIT_WAIT;
      // The tip: EXIT_TIP s each time you can newly get out, EXIT_TIPS times a run.
      if (can && !this.couldExit && this.tips < EXIT_TIPS) {
        this.tips++;
        this.tipT = EXIT_TIP;
      }
      this.couldExit = can;
      this.tipT = can ? Math.max(0, this.tipT - dt) : 0;
      if (this.bail) {
        // F while moving: game.js stands on the brake; out as soon as it's slow enough.
        this.bail += dt;
        if (p.speed <= 2.5 || this.bail > 4) {
          this.bail = 0;
          this.exit();
        }
      } else if (can && inp.hit('KeyF')) {
        if (p.speed <= 2.5) this.exit();
        else this.bail = 1e-3;
      }
      if (!this.active) {
        const touch = !!inp.touch, up = can && !this.bail && (touch || this.tipT > 0);
        this.prompt(up ? (touch ? 'Get out' : 'Get out · a cop can see you') : '', 'F', { quiet: touch && this.tipT <= 0, out: !touch && this.tipT < 0.45 });
      }
    }
    if (this.active) this.updateMe(dt, live);
    this.updatePolice(dt);
    this.updateCops(dt);
    if (this.active) {
      // Until you threaten them, officers give orders; stand there long enough and
      // they close in.
      const up = this.cops.filter((o) => o.hp > 0 && o.state !== 'exit');
      if (up.length && !this.threat && !this.surrendered && this.phase === 'foot') {
        this.standT += dt;
        if ((this.cmdT -= dt) <= 0) {
          this.cmdT = rand(2.8, 3.8);
          this.say(this.line(this.standT > STANDOFF ? 'cuff' : 'orders'));
        }
      }
      this.updateHud();
    }
  }

  updateMe(dt, live) {
    const g = this.g, me = this.me, P = this.P, car = this.car;
    this.t += dt;
    if (this.phase === 'out') {
      const u = 1 - clamp01((this.t - 0.12) / 0.7);
      this.K.doors.front.set(1.1 * smooth(this.t / 0.3));
      const [, x, z, y, sit, lean, yaw] = keys(this.inKeys, u);
      P.root.position.set(x, y, z);
      P.root.rotation.set(0, yaw, 0);
      P.pose({ drive: sit, lean });
      this.gun.visible = u < 0.25;
      P.root.getWorldPosition(_v);
      me.x = _v.x;
      me.z = _v.z;
      me.y = _v.y;
      if (this.t >= 0.85) {
        // Out: you're a person in the street now, not part of the car.
        g.scene.attach(P.root);
        me.yaw = car.yaw + yaw;
        me.vx = me.vz = me.speed = 0;
        surfaceAt(me.x, me.z, _s);
        me.y = _s.h;
        this.phase = 'foot';
      }
    } else if (this.phase === 'in') {
      const u = clamp01(this.t / 0.95);
      const [, x, z, y, sit, lean, yaw] = keys(this.enterKeys, u);
      P.root.position.set(x, y, z);
      P.root.rotation.set(0, yaw, 0);
      P.pose({ drive: sit, lean });
      this.gun.visible = u < 0.3;
      P.root.getWorldPosition(_v);
      me.x = _v.x;
      me.z = _v.z;
      if (u >= 1) {
        this.phase = 'shut';
        this.t = 0;
        seatDriver(P);
      }
    } else if (this.phase === 'shut') {
      this.K.doors.front.set(1.1 * (1 - smooth(this.t / 0.3)));
      if (this.t >= 0.3) this.seated();
      return;
    } else if (this.phase === 'dead') {
      this.fall = Math.min(1, this.fall + dt / 0.7);
      if (this.fall >= 0.9 && !this.fell) {
        this.fell = true;
        g.audio.fall(me, 1.2);
      }
      const k = this.fall * this.fall;
      P.root.position.set(me.x, me.y + 0.14 * k, me.z);
      P.root.rotation.set(-Math.PI / 2 * k * 0.97, me.yaw, 0, 'YXZ');
      poseDown(P, k, 1);
      this.look(dt);
      return;
    } else if (this.phase === 'hands') {
      // Hands up, then down on your knees.
      const k = smooth(this.t / 0.5), kneel = smooth((this.t - 1.0) / 0.8);
      if (kneel > 0.85 && !this.knelt) {
        this.knelt = true;
        g.audio.land(me, 0.2);
      }
      P.root.position.set(me.x, me.y, me.z);
      P.root.rotation.set(0, me.yaw, 0);
      poseBody(P, {}, { hands: k, crouch: 0.85 * kneel });
    } else if (this.phase === 'foot') this.walk(dt, live);
    this.look(dt);
  }

  // On foot, like a third-person shooter: the mouse aims (the crosshair in the middle
  // of the screen), WASD moves relative to the view, Shift runs, Space jumps, C
  // crouches, a left click shoots, right mouse zooms in over your shoulder, R reloads,
  // G gives up, F at your door gets back in. Q/E or the arrows turn without a mouse.
  // On a phone the touch stick walks (pushed to its edge, runs) and the right thumb aims.
  walk(dt, live) {
    const g = this.g, inp = g.input, k = inp.keys, me = this.me, P = this.P;
    const door = live && this.canEnter();
    if (door) this.prompt('Get in');
    else if (live && inp.wantLock && !inp.look.locked && inp.lockFails < 2) this.prompt('Aim with the mouse', 'Click');
    else this.prompt('');
    if (door && inp.hit('KeyF')) return this.enter();
    if (!live) return;
    if (inp.hit('KeyR')) this.reload();
    if (inp.hit('KeyG')) return this.surrender();
    if (inp.hit('KeyF')) g.hud.message('', "Get to your driver's door to get back in.", 1.4);
    let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let s = (k.has('KeyA') ? 1 : 0) - (k.has('KeyD') ? 1 : 0);
    // The touch stick: how far it's pushed is how fast you walk.
    const stick = inp.touch && inp.touch.moveOn ? inp.touch.move : null;
    let amt = 1;
    if (stick) {
      f = stick.y;
      s = -stick.x;
      amt = Math.min(1, Math.hypot(stick.x, stick.y) / 0.85);
    }
    const crouch = (k.has('KeyC') || k.has('ControlLeft') || k.has('ControlRight')) && !me.air;
    me.crouch += ((crouch ? 1 : 0) - me.crouch) * Math.min(1, dt * 9);
    const zoom = (inp.look.held & 2) !== 0;
    me.run = (k.has('ShiftLeft') || k.has('ShiftRight') || (stick && stick.run)) && !crouch && !zoom;
    const cy = this.camYaw, fx = Math.sin(cy), fz = Math.cos(cy), lx = fz, lz = -fx;
    let wx = fx * f + lx * s, wz = fz * f + lz * s;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx /= wl;
      wz /= wl;
    }
    this.stagger = Math.max(0, (this.stagger || 0) - dt);
    const vmax = (me.run ? RUN : WALK) * amt * (this.reloadT > 0 ? 0.75 : 1) * (this.ads > 0.5 ? 0.7 : 1) * (1 - 0.55 * me.crouch) * (this.limp ? 0.6 : 1) * (this.stagger > 0 ? 0.3 : 1);
    // Drunk: you weave as you walk.
    const bac = g.drunk.bac, t = g.time;
    const wob = bac * 3.2 * (Math.sin(t * 1.1) * 0.7 + Math.sin(t * 2.3 + 1) * 0.3) * (wl > 0 ? 1 : 0.15);
    const tvx = wx * vmax + lx * wob, tvz = wz * vmax + lz * wob;
    const acc = Math.min(1, dt * (me.air ? 1.5 : wl > 0 ? 7 : 10)); // little control in the air
    me.vx += (tvx - me.vx) * acc;
    me.vz += (tvz - me.vz) * acc;
    me.x += me.vx * dt;
    me.z += me.vz * dt;
    this.push(me);
    me.speed = Math.hypot(me.vx, me.vz);
    // Jump (Space) from the ground; land with a dip in the knees.
    surfaceAt(me.x, me.z, _s);
    if (inp.hit('Space') && !me.air && me.crouch < 0.5 && !(this.stagger > 0)) {
      me.vy = JUMP_V * (this.limp ? 0.6 : 1);
      me.air = true;
      g.audio.step(me, { run: 1, vol: 0.55 }); // pushing off
    }
    if (me.air) {
      me.vy -= GRAV * dt;
      me.y += me.vy * dt;
      if (me.y <= _s.h && me.vy < 0) {
        me.y = _s.h;
        me.air = false;
        me.land = clamp01(-me.vy / 5);
        g.audio.land(me, me.land);
        me.vy = 0;
      }
    } else me.y += (_s.h - me.y) * Math.min(1, dt * 14);
    me.land = Math.max(0, me.land - dt * 4);

    // Aim: right mouse zooms in; the gun comes up for that and for a moment after each
    // shot. A left click fires where the crosshair is; the machine gun keeps firing while
    // the button (or FIRE on a phone) is held.
    this.ads += ((zoom ? 1 : 0) - this.ads) * Math.min(1, dt * 12);
    if (inp.look.fire || (this.W.auto && ((inp.look.held & 1) || inp.touch?.firing))) this.fire();
    const raised = zoom || g.time - (this.lastShot ?? -9) < 1.6;
    const want = raised ? 1 : this.reloadT > 0 ? 0.35 : 0;
    this.aim += (want - this.aim) * Math.min(1, dt * 9);
    const T = this.aimRay();
    // Holding the gun on an officer for a second is a threat.
    if (raised && this.over && this.aim > 0.7) {
      this.pointT += dt;
      if (this.pointT > 0.9) this.makeThreat('raised');
    }
    // Spread (radians, one sigma), drawn as the gap in the crosshair.
    this.bloom = Math.max(0, this.bloom - dt * 0.03);
    this.spreadNow = (lerp(0.009, 0.0015, this.ads) + (me.speed > 0.6 ? lerp(0.007, 0.004, this.ads) : 0) + (me.run && me.speed > 3 ? 0.03 : 0) + (me.air ? 0.04 : 0) + this.bloom + bac * 0.03 + (this.limp ? 0.003 : 0)) * (1 - 0.3 * me.crouch);
    // Face where you aim (strafing), unless you're sprinting with the gun down.
    const tx = T.x - me.x, tz = T.z - me.z, far = Math.hypot(tx, tz) > 1.5;
    const face = me.run && me.speed > 3 && !raised ? Math.atan2(me.vx, me.vz) : far ? Math.atan2(tx, tz) : this.camYaw;
    me.yaw += wrap(face - me.yaw) * Math.min(1, dt * (raised ? 16 : 10));
    const step = P.d.leg * (me.run ? 1.3 : 0.8);
    me.ph += (me.speed * dt) / (2 * step) * TAU;
    const amp = me.air ? 0 : smooth(me.speed / 1.2);
    // A footstep each time a heel comes down (legs furthest apart at ph = pi/2 + k pi):
    // softer creeping in a crouch, scuffing more the drunker you are.
    const sk = Math.floor(me.ph / Math.PI - 0.5);
    if (sk > this.stepK && amp > 0.3) g.audio.step(me, { run: me.run && me.speed > 3, soft: me.crouch, drag: bac * 3 });
    this.stepK = sk;
    P.root.position.set(me.x, me.y, me.z);
    P.root.rotation.set(0, me.yaw, 0);
    const pitch = Math.atan2(T.y - (me.y + 1.42 - DUCK * me.crouch), Math.max(1, Math.hypot(tx, tz)));
    this.recoil = Math.max(0, (this.recoil || 0) - dt * 7);
    const ready = 0.32 * (1 - smooth(me.speed / RUN) * (me.run ? 1 : 0.5)); // low ready unless raised
    poseBody(P, { walk: amp * (1 - 0.5 * me.crouch), ph: me.ph, run: me.run && me.speed > 3 ? 1 : 0 }, { aim: Math.max(this.aim, ready), pitch: this.aim > 0.32 ? pitch : pitch * this.aim - 0.25 * (1 - this.aim), crouch: Math.min(1, me.crouch + 0.35 * me.land + (me.air ? 0.25 : 0)), kick: this.recoil });
    this.slide(this.gun, dt);
  }

  // The slide snaps back after each shot.
  slide(gun, dt) {
    const s = gun.userData.slide;
    if (!s) return;
    gun.userData.slideT = Math.max(0, (gun.userData.slideT || 0) - dt);
    s.position.z = -0.035 * Math.sin(Math.PI * clamp01((gun.userData.slideT || 0) / 0.07));
  }

  // Keep a person out of walls and cars.
  push(o) {
    if (collideCircle(o.x, o.z, 0.32, _c) && _c.depth > 0) {
      o.x += _c.nx * _c.depth;
      o.z += _c.nz * _c.depth;
    }
    for (const car of this.g.cars) {
      const ex = car.x - o.x, ez = car.z - o.z;
      if (ex * ex + ez * ez > 25) continue;
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      for (const q of car.circles) {
        const cx = car.x + s * q.o, cz = car.z + c * q.o;
        const dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz), r = q.r * 0.88 + 0.3;
        if (d < r && d > 1e-4) {
          o.x = cx + (dx / d) * r;
          o.z = cz + (dz / d) * r;
        }
      }
    }
  }

  // The point the crosshair (the middle of the screen) is on: a ray from the camera,
  // starting level with you so nothing between the camera and you counts. Sets
  // this.over to the officer under it.
  aimRay() {
    const cam = this.g.rig.camera, me = this.me, c = cam.position, d = cam.getWorldDirection(_v4);
    const t0 = Math.max(0, (me.x - c.x) * d.x + (me.y + 1.3 - c.y) * d.y + (me.z - c.z) * d.z);
    const H = this.cast(c.x + d.x * t0, c.y + d.y * t0, c.z + d.z * t0, d.x, d.y, d.z, 150, me, { mine: false });
    this.over = H.kind === 'body' && H.who !== me ? H.who : null;
    return this.aimPt.set(H.x, H.y, H.z);
  }

  // Over-the-shoulder camera, turned by the mouse (or Q/E). Right mouse brings it in
  // close and narrows the view. Recoil kicks it up and it settles back; drink makes the
  // aim drift, more the drunker you are.
  look(dt) {
    const g = this.g, inp = g.input, k = inp.keys, me = this.me, cam = g.rig.camera;
    const L = inp.look;
    const turn = this.phase === 'foot' ? (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0) - (k.has('ArrowRight') || k.has('KeyE') ? 1 : 0) : 0;
    const sens = (L.locked ? 0.0022 : 0.004) * (cam.fov / FOV_HIP);
    this.camYaw -= L.dx * sens;
    this.camYaw += turn * 2.3 * dt * (1 - 0.5 * this.ads);
    this.camPitch = clamp(this.camPitch + L.dy * sens, -0.6, 0.9);
    this.kickP *= Math.exp(-dt * 5);
    this.kickY *= Math.exp(-dt * 5);
    this.camKick = (this.camKick || 0) * Math.exp(-dt * 9);
    const sway = g.vis ? g.vis.sway : 0, t = g.time;
    const sw = 0.01 * sway + g.drunk.bac * 0.12 * (0.6 + 0.4 * this.ads);
    const shake = this.camKick;
    const cy = this.camYaw + (Math.sin(t * 0.41 + 1) * 0.7 + Math.sin(t * 1.13) * 0.3) * sw + this.kickY + Math.sin(t * 53) * shake * 0.5;
    const cp = clamp(this.camPitch + (Math.sin(t * 0.53) * 0.7 + Math.sin(t * 1.37 + 2) * 0.3) * sw * 0.7 - this.kickP - shake, -0.75, 1.0);
    const cosp = Math.cos(cp), fx = Math.sin(cy) * cosp, fy = -Math.sin(cp), fz = Math.cos(cy) * cosp;
    const rx = -Math.cos(cy), rz = Math.sin(cy); // right
    const z = this.ads, sprint = me.run && me.speed > 3;
    const D = this.phase === 'dead' ? 4.2 : lerp(2.9, 1.25, z) + (sprint ? 0.4 : 0);
    const side = lerp(0.6, 0.5, z);
    const hx = me.x + rx * side, hy = me.y + 1.61 - DUCK * 0.85 * me.crouch, hz = me.z + rz * side;
    let px = hx - fx * D, py = Math.max(me.y + 0.3, hy - fy * D + 0.12 * (1 - z)), pz = hz - fz * D;
    const reach = camReach(me.x, hy, me.z, px, py, pz, 0.3);
    this.camR = !this.camInit || reach < this.camR ? reach : this.camR + (reach - this.camR) * Math.min(1, dt * 5);
    if (this.camR < 1) {
      const r = Math.max(0.12, this.camR);
      px = me.x + (px - me.x) * r;
      py = hy + (py - hy) * r;
      pz = me.z + (pz - me.z) * r;
    }
    cam.position.set(px, py, pz);
    this.camInit = true;
    cam.lookAt(px + fx, py + fy, pz + fz);
    cam.fov += (lerp(FOV_HIP, FOV_ADS, z) + (sprint ? 4 : 0) - cam.fov) * Math.min(1, dt * 12);
    cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- the police

  // While you're on foot, units drive at you, stop short and their officers get out.
  // Backup keeps coming.
  updatePolice(dt) {
    const g = this.g, city = g.city, me = this.me;
    if (!this.active || this.phase === 'hands' || this.phase === 'dead') return;
    this.tg.x = me.x;
    this.tg.z = me.z;
    let rolling = 0;
    for (const c of city.cops) {
      if (c.parked || c.state !== 'pursuit') continue;
      rolling++;
      if (c.idle) continue; // the dumb cop dozes a moment before he does anything
      const d = c.drv, dd = dist(c.car, me);
      d.aggro = 0;
      if (dd < 120) {
        d.mode = 'chase';
        d.chaseTarget = this.tg;
      } else {
        if (d.mode === 'chase') {
          d.mode = 'route';
          d.chaseTarget = null;
          d.pts = [];
        }
        d.target = { x: me.x, z: me.z };
      }
      c.stopT = c.car.speed < 0.7 && dd < 60 ? (c.stopT || 0) + dt : 0;
      if ((dd < 26 && c.car.speed < 0.7) || c.stopT > 2.5) this.park(c);
    }
    // Backup on the way: one unit at a time, more once you've threatened them.
    this.spawnT -= dt;
    const alive = this.cops.filter((o) => o.hp > 0).length;
    if (this.spawnT <= 0 && rolling < (this.threat ? 2 : 1) && alive < MAX_COPS && this.phase === 'foot') {
      this.spawnT = this.threat ? 7 : 12;
      city.spawnCop(true, 70, 150);
    }
  }

  updateCops(dt) {
    const g = this.g, me = this.me, city = g.city;
    const onFoot = this.active && (g.mode === 'sim' || g.mode === 'drive' || this.phase === 'hands' || this.phase === 'dead');
    for (const o of this.cops.slice()) {
      const P = o.P, c = o.cop;
      // Their car went (recycled far away): so do they.
      if (!city.cops.includes(c)) {
        this.stow(o);
        this.cops.splice(this.cops.indexOf(o), 1);
        continue;
      }
      o.t += dt;
      o.hitT = Math.max(0, o.hitT - dt);
      o.kick = Math.max(0, o.kick - dt * 7);
      if (o.state === 'down') {
        o.fall = Math.min(1, o.fall + dt / 0.6);
        if (o.fall >= 0.9 && !o.fell) {
          o.fell = true;
          g.audio.fall(o);
        }
        const k = o.fall * o.fall;
        P.root.position.set(o.x, o.y + 0.14 * k, o.z);
        P.root.rotation.set(-Math.PI / 2 * k * 0.97, o.yaw, 0, 'YXZ');
        poseDown(P, k, o.fallSide);
        P.update(dt);
        continue;
      }
      let speed = 0, face = Math.atan2(me.x - o.x, me.z - o.z), aim = 1, run = false, crouch = 0;
      if (o.t < 0) {
        P.root.visible = false;
        continue;
      }
      P.root.visible = true;
      if (o.state === 'exit') {
        // Out of the door and a step away from the car, drawing (the dumb cop fumbles).
        const T = o.dumb ? 1.7 : 0.7;
        const u = smooth(o.t / T);
        this.toWorld(c.car, o.side * lerp(0.95, 1.6, u), -0.25, o);
        if (!o.opened) {
          o.opened = true;
          g.audio.carDoor({ x: o.x, y: 0.9, z: o.z }, true);
        }
        face = c.car.yaw + (o.side > 0 ? Math.PI / 2 : -Math.PI / 2) * (1 - u) + wrap(face - c.car.yaw) * u;
        aim = u;
        crouch = 0.3 * (1 - u);
        if (o.yaw === undefined) o.yaw = face;
        if (o.t >= T) {
          o.state = 'fight';
          this.pickSpot(o);
          o.t = T;
          if (!this.warned) {
            this.warned = true;
            this.say(this.line('orders'));
            this.cmdT = 3;
          }
        }
      } else if (!onFoot) {
        // You drove off: back to the car and after you.
        o.state = 'return';
        const door = this.toWorld(c.car, o.side * 1.4, -0.3, {});
        const dd = dist(o, door);
        face = Math.atan2(door.x - o.x, door.z - o.z);
        aim = 0;
        if (dd < 0.4) {
          o.state = 'gone';
          g.audio.carDoor({ x: o.x, y: 0.9, z: o.z }, false);
          this.stow(o);
          this.cops.splice(this.cops.indexOf(o), 1);
          if (!this.cops.some((k) => k.cop === c)) {
            c.parked = false;
            c.drv.pts = [];
          }
          continue;
        }
        speed = Math.min(o.limp ? 1.6 : 3.6, dd * 3);
        run = !o.limp;
        o.x += ((door.x - o.x) / dd) * speed * dt;
        o.z += ((door.z - o.z) / dd) * speed * dt;
      } else ({ speed, run, aim, crouch } = this.fight(o, dt));
      this.push(o);
      o.speed = speed;
      surfaceAt(o.x, o.z, _s);
      o.y = _s.h;
      o.yaw = o.yaw === undefined ? face : o.yaw + wrap(face - o.yaw) * Math.min(1, dt * 9);
      o.aim += (aim - o.aim) * Math.min(1, dt * 8);
      o.crouch += (crouch - o.crouch) * Math.min(1, dt * 8);
      o.ph += (speed * dt) / (2 * P.d.leg * (run ? 1.3 : 0.8)) * TAU;
      const sk = Math.floor(o.ph / Math.PI - 0.5);
      if (sk > o.stepK && speed > 0.5) g.audio.step(o, { kind: 'boot', run });
      o.stepK = sk;
      P.root.position.set(o.x, o.y, o.z);
      P.root.rotation.set(0, o.yaw, 0);
      const pitch = Math.atan2(me.y + 1.2 - DUCK * me.crouch - (o.y + 1.42 - DUCK * o.crouch), Math.max(1, dist(o, me)));
      poseBody(P, { walk: smooth(speed / 1.2), ph: o.ph, run: run ? 1 : 0, lean: o.hitT > 0 ? -0.3 * (o.hitT / 0.35) : 0 }, { aim: o.aim, pitch, crouch: o.crouch, kick: o.kick });
      this.slide(o.gun, dt);
      P.update(dt);
    }
  }

  // One officer in a fight: get to cover by their car; if you've threatened them,
  // bob up for a burst and back down, duck when rounds come close, reload behind the
  // car; if you haven't, hold you at gunpoint, and after a while close in.
  fight(o, dt) {
    const me = this.me, city = this.g.city, k = this.smarts(o);
    const dme = dist(o, me);
    o.losT = city.los(o, me) ? 0 : o.losT + dt;
    let speed = 0, run = false, aim = 1, crouch = 0;
    if (this.surrendered || (!this.threat && this.standT > STANDOFF)) {
      // Close in to cuff you.
      o.spot = dme > 1.4 ? { x: me.x + ((o.x - me.x) / dme) * 1.2, z: me.z + ((o.z - me.z) / dme) * 1.2 } : null;
      if (!this.surrendered && dme < 1.6 && this.phase === 'foot') this.surrender('tackled');
    } else if (o.losT > 2.5 - SMART_FOOT.round * k) o.spot = { x: me.x, z: me.z }; // round the corner after you
    else if ((o.moveT -= dt) <= 0) {
      o.moveT = rand(6, 11);
      if (this.threat && Math.random() < 0.45) this.pickSpot(o);
    }
    if (o.spot) {
      const sp = o.spot, dd = Math.hypot(sp.x - o.x, sp.z - o.z);
      if (dd > 0.3) {
        run = dd > 3 && !o.limp;
        speed = Math.min(run ? 3.8 : o.limp ? 0.9 : 1.5, dd * 2.5) * (o.dumb ? 0.6 : 1);
        o.x += ((sp.x - o.x) / dd) * speed * dt;
        o.z += ((sp.z - o.z) / dd) * speed * dt;
        return { speed, run, aim: run ? 0.35 : 0.9, crouch: this.threat ? 0.3 : 0 };
      }
      o.spot = null;
    }
    if (!this.threat || this.surrendered) return { speed, run, aim: 1, crouch: 0 }; // gun on you, waiting
    if (o.reloadT > 0) {
      if ((o.reloadT -= dt) <= 0) o.ammo = COP_MAG;
      return { speed, run, aim: 0.25, crouch: 1 };
    }
    if (o.supT > 0) {
      o.supT -= dt;
      o.mode = 'cover';
      o.modeT = Math.max(o.modeT, 0.3);
      return { speed, run, aim: 0.35, crouch: 1 };
    }
    if (o.mode === 'cover') {
      if ((o.modeT -= dt) <= 0) {
        o.mode = 'peek';
        o.modeT = rand(1.3, 2.3);
        o.burst = o.dumb ? (Math.random() < 0.5 ? 1 : 2) : Math.random() < 0.5 ? 2 : 3;
        o.fireT = o.dumb ? rand(0.6, 1) : rand(0.3, 0.5) * (1 - SMART_FOOT.up * k); // up, find you, then fire
      }
      crouch = 1;
      aim = 0.5;
    } else {
      o.fireT -= dt;
      o.modeT -= dt;
      if (o.fireT <= 0 && o.burst > 0 && o.losT === 0 && o.crouch < 0.3 && o.hitT <= 0 && this.phase === 'foot') {
        this.copFire(o);
        o.burst--;
        o.ammo--;
        o.fireT = o.dumb ? rand(0.45, 0.8) : rand(0.2, 0.32);
        if (o.ammo <= 0) {
          o.reloadT = COP_RELOAD * (o.dumb ? 1.8 : 1);
          if (Math.random() < 0.6) this.say(o.dumb ? pick(DUMB.reload) : pick(SHOUTS.reload));
        }
      }
      if (o.burst <= 0 || o.modeT <= 0) {
        o.mode = 'cover';
        o.modeT = rand(0.9, 2.4) * (o.hp < 50 ? 1.6 : 1) * (o.dumb ? 1.6 : 1) * (1 - SMART_FOOT.cover * k);
      }
    }
    return { speed, run, aim, crouch };
  }

  // ---------------------------------------------------------------- HUD

  showHud(on) {
    const e = this.el;
    if (!e.hud) return;
    e.hud.classList.toggle('on-foot', on);
    if (e.ret) e.ret.classList.toggle('hidden', !on);
    if (e.keys) e.keys.innerHTML = on ? `Mouse aim &nbsp;·&nbsp; ${this.mg ? 'Hold click to shoot' : 'Click shoot'} &nbsp;·&nbsp; Right mouse zoom &nbsp;·&nbsp; WASD move &nbsp;·&nbsp; Shift run &nbsp;·&nbsp; Space jump &nbsp;·&nbsp; C crouch &nbsp;·&nbsp; R reload &nbsp;·&nbsp; G give up &nbsp;·&nbsp; F at your door to get in` : this.keysText;
  }

  // text '' hides it. quiet: a phone's Get out button once its tip is over (there, but not
  // calling for attention). out: fading away.
  prompt(text, key = 'F', { quiet = false, out = false } = {}) {
    const e = this.el, s = `${text}|${key}|${quiet}|${out}`;
    if (!e.act || this.promptState === s) return;
    this.promptState = s;
    e.act.classList.toggle('hidden', !text);
    e.act.classList.toggle('quiet', quiet);
    e.act.classList.toggle('out', out);
    if (text) {
      e.actText.textContent = text;
      e.act.firstElementChild.textContent = key;
    }
  }

  updateHud() {
    const e = this.el, me = this.me;
    if (!e.foot) return;
    const hp = Math.round(me.hp);
    e.fill.style.width = hp + '%';
    e.state.textContent = hp >= 85 ? 'Unhurt' : hp >= 55 ? (this.limp ? 'Hit in the leg' : 'Hit') : hp >= 25 ? 'Badly hurt' : 'Critical';
    e.foot.className = 'panel ' + (hp >= 85 ? 'ok' : hp >= 55 ? 'warn' : 'bad');
    e.mag.textContent = String(me.mag);
    e.reload.classList.toggle('hidden', !(this.reloadT > 0));
    // Which gun, and how far to the machine gun: a pip for each one down, all amber once
    // it's yours. Only touched when it changes.
    const w = `${this.mg}|${Math.min(this.kills, KILLS_FOR_MG)}`;
    if (this.hudW !== w) {
      this.hudW = w;
      if (e.cap) e.cap.textContent = '/ ' + this.W.mag;
      if (e.ammo) e.ammo.classList.toggle('mg', this.mg);
      if (e.mgRow) e.mgRow.classList.toggle('on', this.mg);
      e.pips.forEach((p, i) => p.classList.toggle('on', this.mg || i < this.kills));
    }
    // Crosshair, fixed in the middle: the gap is the spread, red over an officer, and a
    // hit marker when a round connects.
    const r = e.ret;
    if (!r) return;
    const on = this.phase === 'foot';
    r.classList.toggle('hidden', !on);
    if (!on) return;
    const fov = this.g.rig.camera.fov;
    const gap = 3 + (Math.tan(2 * this.spreadNow) / Math.tan((fov * Math.PI) / 360)) * (innerHeight / 2);
    r.style.setProperty('--gap', Math.min(60, gap).toFixed(1) + 'px');
    r.classList.toggle('hot', !!this.over);
    r.classList.toggle('mark', this.markT > 0);
    r.classList.toggle('kill', this.markT > 0 && this.markKill);
  }

  // For the police panel.
  status() {
    const up = this.cops.filter((o) => o.hp > 0).length;
    return { up, down: this.downed, door: this.canEnter(), threat: this.threat };
  }
}
