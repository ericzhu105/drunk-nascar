// First-person drink: your right hand brings a beer bottle (a shot glass on race
// night) up to your mouth. It lives in its own little scene drawn over the main one,
// with its own camera and lights, so it never clips into the dashboard.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Hand poses in camera space (metres; x right, y up, -z ahead). tip: where the
// bottle's mouth is; dir: which way the bottle points (base -> mouth); roll: turn
// about the bottle so the knuckles face out; head: how far the head tips back.
const BEER = {
  len: 0.228,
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
export const DRINKS = { beer: BEER, shot: SHOT };

export class DrinkView {
  constructor(environment) {
    const scene = (this.scene = new THREE.Scene());
    scene.environment = environment;
    scene.environmentIntensity = 0.5;
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.01, 4);
    // Night in a car: dim cool fill, a warm streetlight through the windscreen,
    // a cold rim from behind.
    scene.add(new THREE.HemisphereLight(0x323a4c, 0x140d08, 0.7));
    const key = new THREE.DirectionalLight(0xffa458, 3.4);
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
    this.beer = this.buildBeer();
    this.shot = this.buildShot();
    this.hand = this.buildHand();
    this.arm = this.buildArm();
    for (const o of [this.beer, this.shot, this.hand, this.arm.group]) {
      o.visible = false;
      scene.add(o);
    }
    this._q = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
  }

  setAspect(a) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }

  buildBeer() {
    const g = new THREE.Group();
    // A long-neck: 6 cm across, 23 cm tall, amber glass.
    const prof = [
      [0, 0], [0.026, 0], [0.0296, 0.004], [0.0302, 0.014], [0.0302, 0.132], [0.0285, 0.148], [0.023, 0.163], [0.0158, 0.18],
      [0.0128, 0.196], [0.0118, 0.214], [0.0134, 0.216], [0.0136, 0.226], [0.0112, 0.228], [0.0094, 0.228], [0.0094, 0.21],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const glass = new THREE.MeshStandardMaterial({ color: 0x6b3209, roughness: 0.06, metalness: 0.1, emissive: 0x2a0e02, transparent: true, opacity: 0.9, envMapIntensity: 2.2 });
    g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), glass));
    // Paper label and a foil neck band.
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0306, 0.0306, 0.074, 40, 1, true), new THREE.MeshStandardMaterial({ map: labelTex(), roughness: 0.7 }));
    label.position.y = 0.068;
    label.rotation.y = Math.PI * 0.62;
    g.add(label);
    const foil = new THREE.Mesh(new THREE.CylinderGeometry(0.0128, 0.0162, 0.026, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.5 }));
    foil.position.y = 0.19;
    g.add(foil);
    return g;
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
    for (const o of [this.beer, this.shot, this.hand, this.arm.group]) o.visible = false;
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
    const prop = kind === 'beer' ? this.beer : this.shot;
    const other = kind === 'beer' ? this.shot : this.beer;
    other.visible = false;
    prop.visible = this.hand.visible = this.arm.group.visible = true;
    prop.quaternion.copy(q);
    prop.position.copy(tip).addScaledVector(dir, -D.len);
    prop.updateMatrix();
    if (kind === 'shot') prop.liquid.scale.y = s > 0.62 ? Math.max(0.02, 1 - (s - 0.62) * 6) : 1;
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

// A made-up lager label: cream paper, red oval, black type.
function labelTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#efe4c8';
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#b3241d';
  g.fillRect(0, 8, 512, 6);
  g.fillRect(0, 146, 512, 6);
  g.beginPath();
  g.ellipse(256, 80, 120, 58, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d9b35a';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#fff6e0';
  g.textAlign = 'center';
  g.font = 'italic 900 40px "Arial Black", Arial, sans-serif';
  g.fillText('LAST CALL', 256, 84);
  g.font = '700 20px Arial, sans-serif';
  g.fillText('L A G E R', 256, 112);
  g.fillStyle = '#3a2a1a';
  g.font = '600 14px Arial, sans-serif';
  g.fillText('5.0% ALC/VOL', 64, 86);
  g.fillText('12 FL OZ', 448, 86);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
