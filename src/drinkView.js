// First-person drink: your right hand brings a bottle of vodka (a shot glass on
// race night) up to your mouth. It lives in its own little scene drawn over the main one,
// with its own camera and lights, so it never clips into the dashboard.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Hand poses in camera space (metres; x right, y up, -z ahead). tip: where the
// bottle's mouth is; dir: which way the bottle points (base -> mouth); roll: turn
// about the bottle so the knuckles face out; head: how far the head tips back.
const BOTTLE = {
  len: 0.3,
  prop: 'vodka',
  keys: [
    // [time s, tip, dir, roll, head]
    [0.0, V(0.36, -0.52, -0.42), V(-0.1, 1, 0.08), 0, 0],
    [0.45, V(0.1, -0.01, -0.32), V(-0.3, 0.9, 0.3), -0.1, 0.04],
    // At the lips: the neck comes in from the bottom of the view and the bottle
    // runs up and right (a little in front of the real mouth so it reads).
    [0.8, V(0.0, -0.1, -0.15), V(-0.6, -0.6, 0.53), -0.9, 0.36],
    [1.05, V(-0.002, -0.098, -0.145), V(-0.56, -0.66, 0.5), -0.9, 0.44],
    [1.35, V(0.0, -0.1, -0.148), V(-0.58, -0.62, 0.52), -0.9, 0.42],
    [1.65, V(-0.002, -0.097, -0.142), V(-0.54, -0.7, 0.48), -0.9, 0.5],
    [1.95, V(0.1, -0.03, -0.32), V(-0.3, 0.9, 0.3), -0.1, 0.05],
    [2.25, V(0.38, -0.56, -0.4), V(-0.1, 1, 0.08), 0, 0],
  ],
  glugs: [0.86, 1.14, 1.42, 1.7],
  exhale: 1.98,
  end: 2.25,
};
const SHOT = {
  len: 0.062,
  prop: 'shot',
  keys: [
    [0.0, V(0.3, -0.42, -0.36), V(-0.1, 1, 0.1), 0, 0],
    [0.38, V(0.07, -0.06, -0.25), V(-0.25, 0.9, 0.3), -0.1, 0.03],
    [0.6, V(0.0, -0.088, -0.135), V(-0.5, -0.5, 0.7), -0.9, 0.62],
    [0.9, V(0.0, -0.086, -0.13), V(-0.45, -0.6, 0.66), -0.9, 0.7],
    [1.18, V(0.08, -0.1, -0.26), V(-0.25, 0.9, 0.3), -0.1, 0.05],
    [1.45, V(0.32, -0.46, -0.36), V(-0.1, 1, 0.1), 0, 0],
  ],
  glugs: [0.66],
  exhale: 1.0,
  end: 1.45,
};
// The quick swig while you drive (every few seconds): up from the bottom right, a
// beat upright with the label to you, two gulps at the lips, back down.
const SWIG = {
  len: 0.3,
  prop: 'vodka',
  keys: [
    [0.0, V(0.4, -0.6, -0.42), V(-0.05, 1, 0.05), 0, 0],
    [0.24, V(0.2, 0.11, -0.4), V(-0.1, 1, 0.14), 0, 0],
    [0.46, V(0.18, 0.115, -0.39), V(-0.16, 1, 0.18), -0.03, 0.02],
    [0.7, V(0.0, -0.1, -0.15), V(-0.6, -0.6, 0.53), -0.9, 0.3],
    [0.95, V(-0.002, -0.098, -0.145), V(-0.56, -0.66, 0.5), -0.9, 0.38],
    [1.2, V(0.0, -0.1, -0.148), V(-0.58, -0.62, 0.52), -0.9, 0.36],
    [1.45, V(0.12, -0.05, -0.32), V(-0.3, 0.9, 0.3), -0.1, 0.04],
    [1.7, V(0.4, -0.6, -0.42), V(-0.05, 1, 0.05), 0, 0],
  ],
  glugs: [0.78, 1.04],
  exhale: 1.42,
  end: 1.7,
};
export const DRINKS = { bottle: BOTTLE, swig: SWIG, shot: SHOT };

export class DrinkView {
  constructor(environment) {
    const scene = (this.scene = new THREE.Scene());
    scene.environment = environment;
    scene.environmentIntensity = 0.5;
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.01, 4);
    // Night in a car: dim cool fill, a warm streetlight through the windscreen,
    // a cold rim from behind.
    scene.add(new THREE.HemisphereLight(0x3a4458, 0x140d08, 0.9));
    const key = new THREE.DirectionalLight(0xffc08a, 2.5);
    key.position.set(-0.5, 0.9, -0.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb2e8, 0.7);
    rim.position.set(1, 0.4, 0.6);
    scene.add(rim);
    const dash = new THREE.DirectionalLight(0xff7a3a, 0.5);
    dash.position.set(0, -1, -0.6);
    scene.add(dash);

    this.skin = new THREE.MeshStandardMaterial({ color: 0xb57d5e, roughness: 0.6, emissive: 0x1c0b05 });
    this.sleeve = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.92 });
    this.vodka = this.buildVodka();
    this.shot = this.buildShot();
    this.hand = this.buildHand();
    this.arm = this.buildArm();
    for (const o of [this.vodka, this.shot, this.hand, this.arm.group]) {
      o.visible = false;
      scene.add(o);
    }
    this._q = new THREE.Quaternion();
    this.gulp = 0.02; // how far one gulp drops the level
    this._m = new THREE.Matrix4();
  }

  setAspect(a) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }

  // A tall bottle of vodka: clear glass, clear spirit you can see slosh, a big white
  // label with VODKA in red, a red cap. Same girth as a long-neck so the hand fits,
  // with the label above the hand so the fingers never cover it.
  buildVodka() {
    const g = new THREE.Group();
    const prof = [
      [0, 0], [0.027, 0], [0.03, 0.003], [0.0302, 0.012], [0.0302, 0.208], [0.0294, 0.218], [0.026, 0.229], [0.0205, 0.238],
      [0.0148, 0.246], [0.0128, 0.254], [0.0128, 0.28], [0.011, 0.28], [0.011, 0.252], [0.028, 0.22], [0.0284, 0.012], [0.0255, 0.004], [0, 0.004],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const glass = new THREE.MeshStandardMaterial({ color: 0xdcebf7, roughness: 0.03, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 3, side: THREE.DoubleSide });
    const bottle = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), glass);
    bottle.renderOrder = 3;
    g.add(bottle);
    // The spirit: clear with a cold blue cast and bright reflections, so it reads as
    // liquid in glass. Its top is the level, which drops as you drink.
    const liqGeo = new THREE.CylinderGeometry(0.0276, 0.0276, 1, 32);
    liqGeo.translate(0, 0.5, 0);
    const liquid = new THREE.Mesh(liqGeo, new THREE.MeshStandardMaterial({ color: 0xc8e2ff, roughness: 0.02, emissive: 0x16283c, transparent: true, opacity: 0.42, envMapIntensity: 3.5, depthWrite: false }));
    liquid.position.y = 0.005;
    liquid.renderOrder = 1;
    g.add(liquid);
    g.liquid = liquid;
    // The label all the way round (front and back panels), above where the hand
    // grips, so VODKA faces you however the bottle is turned.
    const tex = vodkaLabel();
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0309, 0.0309, 0.082, 64, 1, true, -Math.PI / 2, Math.PI * 2),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }),
    );
    label.position.y = 0.168;
    label.renderOrder = 4;
    g.add(label);
    // Red neck band and cap.
    const red = new THREE.MeshStandardMaterial({ color: 0xc0222a, roughness: 0.35, metalness: 0.4, envMapIntensity: 1.4 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0134, 0.0136, 0.016, 32, 1, true), red);
    band.position.y = 0.262;
    band.renderOrder = 4;
    g.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.022, 32), red);
    cap.position.y = 0.289;
    g.add(cap);
    this.setLevel(1, g);
    return g;
  }

  // How full the bottle is, 0..1.
  setLevel(level, g = this.vodka) {
    g.level = Math.max(0.03, Math.min(1, level));
    g.liquid.scale.y = LIQ_H * g.level;
  }

  buildShot() {
    const g = new THREE.Group();
    const prof = [[0, 0], [0.021, 0], [0.023, 0.006], [0.025, 0.062], [0.0225, 0.062], [0.019, 0.012], [0, 0.012]].map(([r, y]) => new THREE.Vector2(r, y));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 36), new THREE.MeshStandardMaterial({ color: 0xd8e4ea, roughness: 0.04, transparent: true, opacity: 0.38, envMapIntensity: 2.5 })));
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.0218, 0.019, 0.034, 32), new THREE.MeshStandardMaterial({ color: 0x8a4a10, roughness: 0.1, emissive: 0x3a1800, transparent: true, opacity: 0.85 }));
    liq.position.y = 0.03;
    g.add(liq);
    g.liquid = liq;
    return g;
  }

  // Right hand gripping a 6 cm bottle, built round the bottle's own axis (+y up the
  // bottle, +z toward the drinker). The palm sits flat against the bottle's right
  // side, the fingers curl round the far side and the thumb crosses the near side.
  buildHand() {
    const g = new THREE.Group();
    const skin = this.skin;
    const add = (geo, x, y, z) => {
      const m = new THREE.Mesh(geo, skin);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    // A bone from a to b: a capsule of radius r that tapers to r2 at b.
    const bone = (a, b, r, r2 = r) => {
      const d = new THREE.Vector3().subVectors(b, a);
      const len = d.length();
      const geo = new THREE.CapsuleGeometry(1, 1, 4, 12);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const y = pa.getY(i); // -1.5 .. 1.5 (caps reach past the 1-long body)
        const k = THREE.MathUtils.clamp((y + 0.5), 0, 1);
        const rr = r + (r2 - r) * k;
        pa.setXYZ(i, pa.getX(i) * rr, (y < -0.5 ? -len / 2 + (y + 0.5) * rr : y > 0.5 ? len / 2 + (y - 0.5) * rr : y * len), pa.getZ(i) * rr);
      }
      geo.computeVertexNormals();
      const m = add(geo, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return m;
    };
    const R = 0.0302;
    // Palm and back of the hand: a rounded slab flat against the right of the bottle,
    // from the knuckles (far side) to the wrist (near side).
    const palm = add(new RoundedBoxGeometry(0.026, 0.082, 0.096, 3, 0.011), R + 0.013, 0.09, 0.02);
    palm.rotation.y = -0.12;
    // Fleshy base of the thumb.
    const ball = add(new THREE.SphereGeometry(1, 16, 12), R + 0.012, 0.066, 0.05);
    ball.scale.set(0.014, 0.022, 0.026);
    // Fingers: knuckle on the palm's far edge, then three bones round the bottle.
    const fingers = [
      // [height, radius, bone lengths]
      [0.121, 0.0083, [0.044, 0.026, 0.021]],
      [0.099, 0.0087, [0.048, 0.029, 0.022]],
      [0.077, 0.0082, [0.044, 0.027, 0.02]],
      [0.058, 0.0073, [0.035, 0.021, 0.018]],
    ];
    for (const [y, r, lens] of fingers) {
      const rr = R + r * 0.92;
      let p = V(R + 0.02, y, -0.024);
      let th = Math.atan2(-p.z, p.x) + 0.25;
      let w = r;
      for (let j = 0; j < 3; j++) {
        // Walk round the bottle until this bone is long enough.
        let q;
        for (let k = 0; k < 40; k++) {
          th += 0.04;
          q = V(rr * Math.cos(th), y - j * 0.0015, -rr * Math.sin(th));
          if (q.distanceTo(p) >= lens[j]) break;
        }
        bone(p, q, w, w * 0.92);
        p = q;
        w *= 0.92;
      }
    }
    // Thumb: from the base of the palm across the near face of the bottle.
    const t0 = V(R + 0.014, 0.07, 0.052), t1 = V(0.022, 0.093, 0.044), t2 = V(-0.006, 0.108, 0.04);
    bone(t0, t1, 0.0115, 0.0105);
    bone(t1, t2, 0.0104, 0.0092);
    g.wrist = V(R + 0.016, 0.082, 0.078);
    return g;
  }

  // Forearm from the wrist to an elbow down out of shot: bare wrist, then a hoodie sleeve.
  buildArm() {
    const group = new THREE.Group();
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.034, 1, 16, 1, true), this.skin);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.05, 1, 18, 1, true), this.sleeve);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.007, 8, 22), this.sleeve);
    group.add(fore, sleeve, cuff);
    return { group, fore, sleeve, cuff };
  }

  hide() {
    for (const o of [this.vodka, this.shot, this.hand, this.arm.group]) o.visible = false;
  }

  // Pose the hand `s` seconds into a drink. Returns how far the head tips back.
  pose(kind, s) {
    const D = DRINKS[kind];
    const K = D.keys;
    let i = 0;
    while (i < K.length - 2 && s > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1];
    const k = ease((s - a[0]) / (b[0] - a[0]));
    const tip = _t.copy(a[1]).lerp(b[1], k);
    const dir = _d.copy(a[2]).normalize().lerp(_d2.copy(b[2]).normalize(), k).normalize();
    const roll = lerp(a[3], b[3], k);
    const head = lerp(a[4], b[4], k);
    // Small swallow bob while it's at the lips.
    let bob = 0;
    for (const gt of D.glugs) bob += Math.exp(-((s - gt - 0.06) ** 2) / 0.004) * 0.004;
    tip.y -= bob;

    // Bottle basis: y along the bottle, x toward the camera's right (turned by roll).
    _x.set(Math.cos(roll), Math.sin(roll), 0);
    _x.addScaledVector(dir, -_x.dot(dir)).normalize();
    _z.crossVectors(_x, dir);
    this._m.makeBasis(_x, dir, _z);
    const q = this._q.setFromRotationMatrix(this._m);
    const prop = D.prop === 'vodka' ? this.vodka : this.shot;
    const other = D.prop === 'vodka' ? this.shot : this.vodka;
    other.visible = false;
    prop.visible = this.hand.visible = this.arm.group.visible = true;
    prop.quaternion.copy(q);
    prop.position.copy(tip).addScaledVector(dir, -D.len);
    prop.updateMatrix();
    if (kind === 'shot') prop.liquid.scale.y = s > 0.62 ? Math.max(0.02, 1 - (s - 0.62) * 6) : 1;
    else {
      // The level visibly drops with each gulp.
      let gone = 0;
      for (const gt of D.glugs) gone += ease((s - gt + 0.05) / 0.2);
      prop.liquid.scale.y = LIQ_H * Math.max(0.03, prop.level - gone * this.gulp);
    }
    // The hand grips the bottle low (a shot glass is held by its sides).
    this.hand.quaternion.copy(q);
    this.hand.position.copy(prop.position);
    if (kind === 'shot') {
      this.hand.scale.setScalar(0.92);
      this.hand.position.addScaledVector(dir, -0.065);
      this.hand.position.addScaledVector(_x, -0.006);
    } else this.hand.scale.setScalar(1);
    this.hand.updateMatrixWorld(true);
    // Arm: from the wrist to an elbow low and right, out of shot.
    const w = _w.copy(this.hand.wrist).applyMatrix4(this.hand.matrixWorld);
    const elbow = _e.set(0.36, -0.62, 0.02);
    const A = this.arm;
    const len = w.distanceTo(elbow);
    const ad = _a.subVectors(elbow, w).normalize();
    const up = _u.set(0, 1, 0);
    A.fore.quaternion.setFromUnitVectors(up, ad);
    A.fore.scale.set(1, len, 1);
    A.fore.position.copy(w).addScaledVector(ad, len / 2);
    const cuffAt = 0.05;
    A.sleeve.quaternion.copy(A.fore.quaternion);
    A.sleeve.scale.set(1, len - cuffAt, 1);
    A.sleeve.position.copy(w).addScaledVector(ad, cuffAt + (len - cuffAt) / 2);
    A.cuff.quaternion.setFromUnitVectors(_u2.set(0, 0, 1), ad);
    A.cuff.position.copy(w).addScaledVector(ad, cuffAt);
    return head;
  }
}
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _d2 = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3();
const _w = new THREE.Vector3(), _e = new THREE.Vector3(), _a = new THREE.Vector3(), _u = new THREE.Vector3(), _u2 = new THREE.Vector3();

// A made-up vodka label: white, red rules, huge red VODKA, proof and ABV, printed
// twice (front and back). Each panel has its own shape on the bottle (pi of a 3 cm
// bottle by 8.2 cm: ~1.18:1) so the type isn't squashed when it wraps.
function vodkaLabel() {
  const W = 620, H = 524;
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H;
  const g = c.getContext('2d');
  for (const x0 of [0, W]) {
    g.save();
    g.translate(x0, 0);
    vodkaPanel(g, W, H);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function vodkaPanel(g, W, H) {
  g.fillStyle = '#f4f2ec';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#c0222a';
  g.fillRect(0, 22, W, 14);
  g.fillRect(0, H - 36, W, 14);
  g.fillStyle = '#1d2c5a';
  g.fillRect(0, 42, W, 4);
  g.fillRect(0, H - 46, W, 4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Fit a line into the front of the label (the edges wrap out of view).
  const line = (text, y, size, weight, color, family, maxW = 360) => {
    g.font = `${weight} ${size}px ${family}`;
    const w = g.measureText(text).width;
    if (w > maxW) g.font = `${weight} ${Math.floor((size * maxW) / w)}px ${family}`;
    g.fillStyle = color;
    g.fillText(text, W / 2, y);
  };
  const serif = 'Georgia, "Times New Roman", serif', sans = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
  line('LAST CALL', 104, 46, '700', '#1d2c5a', serif);
  line('VODKA', 228, 150, '900', '#c0222a', sans, 380);
  line('IMPORTED', 326, 40, '700', '#1d2c5a', serif);
  line('40% ALC/VOL · 80 PROOF', 410, 40, '700', '#1d2c5a', sans);
}
const LIQ_H = 0.2; // full: the spirit fills the body up to the shoulder
