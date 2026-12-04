// Real people: Microsoft Rocketbox avatars (MIT, public/people/LICENSE-Rocketbox.md),
// rigged FBX with their textures shrunk to 1024 px for the web.
//
// Each one rides on a person from people.js: that person's joints still do all the
// walking, sitting, driving and climbing (invisibly), and every pose is copied onto
// the avatar's skeleton. The invisible joints are first moved to where the avatar's
// bones are, so things held or worn (the bottle, the backpacks, the seat belts) sit
// on the real body. Faces use the avatars' own blend shapes: blinks, talking,
// worried and scared looks, and eyes that follow what the person is looking at.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const AVATARS = {
  mia: { dir: 'Female_Child_01', h: 1.3 },
  leo: { dir: 'Male_Child_01', h: 1.2 },
  parent: { dir: 'Male_Adult_07', h: 1.8 },
};

const BASE = '/people/';

// The FBX names its textures as .tga files somewhere on the artist's disk; point
// each at our copy in the avatar's folder. Our copies are WebP (quality 85, alpha
// kept exact), about half the bytes of the JPG/PNG they came as.
function manager(dir) {
  const m = new THREE.LoadingManager();
  m.setURLModifier((url) => {
    if (url.startsWith('blob:') || url.startsWith('data:') || /\.fbx$/i.test(url)) return url;
    const file = url.split(/[\\/]/).pop().replace(/\.(tga|png|jpg)$/i, '');
    if (/opacity/i.test(file)) return `${BASE}${dir}/${file}.webp`;
    return `${BASE}${dir}/${file.replace(/specular/i, 'color')}.webp`;
  });
  return m;
}

const cache = {};
export function loadAvatar(key) {
  const A = AVATARS[key];
  if (!cache[key]) cache[key] = new FBXLoader(manager(A.dir)).loadAsync(`${BASE}${A.dir}/${A.dir}.fbx`);
  return cache[key];
}
export function preloadAvatars() {
  for (const k of Object.keys(AVATARS)) loadAvatar(k).catch((e) => console.warn('avatar', k, e));
}

// people.js joint -> Rocketbox bone.
const MAP = [
  ['hips', 'Pelvis'], ['spine', 'Spine'], ['neck', 'Neck'], ['head', 'Head'],
  ['shL', 'L_UpperArm'], ['elL', 'L_Forearm'], ['haL', 'L_Hand'],
  ['shR', 'R_UpperArm'], ['elR', 'R_Forearm'], ['haR', 'R_Hand'],
  ['hipL', 'L_Thigh'], ['knL', 'L_Calf'], ['ftL', 'L_Foot'],
  ['hipR', 'R_Thigh'], ['knR', 'R_Calf'], ['ftR', 'R_Foot'],
];
const JPARENT = { hips: null, spine: 'hips', neck: 'spine', head: 'neck', shL: 'spine', elL: 'shL', haL: 'elL', shR: 'spine', elR: 'shR', haR: 'elR', hipL: 'hips', knL: 'hipL', ftL: 'knL', hipR: 'hips', knR: 'hipR', ftR: 'knR' };
// Straighten the A-pose limbs so they hang the way the people.js joints do at rest.
const HANG = [['L_UpperArm', 'L_Forearm'], ['L_Forearm', 'L_Hand'], ['L_Hand', 'L_Finger2'], ['R_UpperArm', 'R_Forearm'], ['R_Forearm', 'R_Hand'], ['R_Hand', 'R_Finger2'], ['L_Thigh', 'L_Calf'], ['L_Calf', 'L_Foot'], ['R_Thigh', 'R_Calf'], ['R_Calf', 'R_Foot']];

// Blend shapes kept (the files carry 175; the rest only cost memory and time).
const SHAPES = {
  blinkL: 'AK_09_EyeBlinkLeft', blinkR: 'AK_10_EyeBlinkRight', jaw: 'AK_25_JawOpen',
  aa: 'AA_VI_10_aa', E: 'AA_VI_11_E', O: 'AA_VI_13_O', browUp: 'AK_03_BrowInnerUp',
  browDnL: 'AK_01_BrowDownLeft', browDnR: 'AK_02_BrowDownRight', frownL: 'AK_30_MouthFrownLeft', frownR: 'AK_31_MouthFrownRight',
  smileL: 'AK_44_MouthSmileLeft', smileR: 'AK_45_MouthSmileRight', wideL: 'AK_21_EyeWideLeft', wideR: 'AK_22_EyeWideRight',
  downL: 'AK_11_EyeLookDownLeft', downR: 'AK_12_EyeLookDownRight', inL: 'AK_13_EyeLookInLeft', inR: 'AK_14_EyeLookInRight',
  outL: 'AK_15_EyeLookOutLeft', outR: 'AK_16_EyeLookOutRight', upL: 'AK_17_EyeLookUpLeft', upR: 'AK_18_EyeLookUpRight',
};

function pruneShapes(mesh) {
  const dict = mesh.morphTargetDictionary, geo = mesh.geometry;
  if (!dict || !geo.morphAttributes.position) return {};
  const byName = {};
  for (const [full, i] of Object.entries(dict)) byName[full.replace(/^.*\./, '')] = i;
  const keys = Object.keys(SHAPES).filter((k) => byName[SHAPES[k]] !== undefined);
  for (const attr of Object.keys(geo.morphAttributes)) geo.morphAttributes[attr] = keys.map((k) => geo.morphAttributes[attr][byName[SHAPES[k]]]);
  mesh.morphTargetDictionary = Object.fromEntries(keys.map((k, i) => [k, i]));
  mesh.morphTargetInfluences = keys.map(() => 0);
  return mesh.morphTargetDictionary;
}

// Phong from the FBX to the PBR materials the rest of the scene uses.
function materials(mesh) {
  const conv = (m) => {
    const skin = /head/i.test(m.name), cut = /opacity/i.test(m.name);
    const out = new THREE.MeshStandardMaterial({
      name: m.name, map: m.map, normalMap: m.normalMap || null, roughness: skin ? 0.55 : 0.82, metalness: 0,
      alphaMap: m.alphaMap || null, alphaTest: cut ? 0.45 : 0, transparent: false, side: cut ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (out.normalMap) out.normalScale.set(0.8, 0.8);
    // Hair and lash cards: the colour image carries its own alpha.
    if (cut) {
      out.map = m.map || m.alphaMap;
      out.alphaMap = null;
    }
    m.dispose();
    return out;
  };
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

// Put the avatar for `key` on person P (people.js).
export function makeReal(P, key, fbx) {
  if (P.real) return P.real;
  const A = AVATARS[key];
  const bones = {};
  const order = [];
  let mesh = null;
  fbx.traverse((o) => {
    if (o.isBone) {
      bones[o.name.replace(/^Bip01_?/, '')] = o;
      order.push(o);
    }
    if (o.isSkinnedMesh) mesh = o;
  });
  if (!mesh || !bones.Pelvis) return null;
  const shapes = pruneShapes(mesh);
  materials(mesh);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const holder = new THREE.Group();
  holder.name = 'real-' + key;
  holder.add(fbx);
  fbx.position.set(0, 0, 0);
  const box = new THREE.Box3().setFromObject(fbx);
  const s = A.h / (box.max.y - box.min.y);
  holder.scale.setScalar(s);
  holder.updateMatrixWorld(true);

  // Avatar-space position and rotation of a bone (avatar space: inside fbx).
  const fbxInv = new THREE.Matrix4().copy(fbx.matrixWorld).invert();
  const fbxQInv = fbx.getWorldQuaternion(new THREE.Quaternion()).invert();
  const apos = (b) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(fbxInv);
  const arot = (b) => fbxQInv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()));

  // Straighten the arms and legs.
  for (const [a, b] of HANG) {
    const bone = bones[a], next = bones[b];
    if (!bone || !next) continue;
    const dir = apos(next).sub(apos(bone)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(dir, DOWN);
    const target = turn.multiply(arot(bone));
    const parentQ = bone.parent === fbx ? new THREE.Quaternion() : arot(bone.parent);
    bone.quaternion.copy(parentQ.invert().multiply(target));
    holder.updateMatrixWorld(true);
  }

  // Rest orientations (avatar space), and the invisible joints moved onto the bones.
  const rest = {}, at = {};
  for (const [j, b] of MAP) {
    rest[b] = arot(bones[b]);
    at[j] = apos(bones[b]);
  }
  const J = P.j;
  for (const [j] of MAP) {
    const p = JPARENT[j];
    const off = p ? at[j].clone().sub(at[p]) : at[j].clone();
    J[j].position.copy(off.multiplyScalar(s));
  }
  P.d.leg = at.hips.y * s;
  const bindLocal = new Map(order.map((b) => [b, b.quaternion.clone()]));
  const pelvisBind = bones.Pelvis.position.clone();
  const fingers = order.filter((b) => /Finger\d+$|Finger\d\d$/.test(b.name) && !/Finger0/.test(b.name));
  const thumbs = order.filter((b) => /Finger0\d?$/.test(b.name));

  // Hide the drawn body: keep the joints, and anything worn or held.
  const keep = new Set();
  for (const o of [P.pack, P.belt, P.bottle]) if (o) o.traverse((c) => keep.add(c));
  P.root.traverse((o) => {
    if (o.isMesh && !keep.has(o)) o.visible = false;
  });
  P.root.add(holder);

  // Bones whose parent isn't a bone (the skeleton's root) hang off a fixed frame.
  const base = new Map();
  for (const b of order) if (!b.parent.isBone) base.set(b, b.parent === fbx ? new THREE.Quaternion() : arot(b.parent));
  const mapped = new Map(MAP.map(([j, b]) => [bones[b], j]));
  const rq = new Map(); // avatar-space rotation of each bone this frame
  const jq = {};
  for (const [j] of MAP) jq[j] = new THREE.Quaternion();
  const infl = mesh.morphTargetInfluences;
  const set = (k, v) => {
    if (shapes[k] !== undefined) infl[shapes[k]] += (v - infl[shapes[k]]) * 0.35;
  };

  const R = {
    holder, mesh, bones, scale: s, twist: [0, 0],
    // Copy the pose of P's joints onto the skeleton.
    sync() {
      for (const [j] of MAP) {
        const p = JPARENT[j];
        jq[j].copy(J[j].quaternion);
        if (p) jq[j].premultiply(jq[p]);
      }
      // Mapped bones take the joint's rotation on top of their rest; the rest (spine
      // segments, collarbones, fingers) keep theirs relative to their parent.
      for (const b of order) {
        const parentQ = b.parent.isBone ? rq.get(b.parent) : base.get(b);
        const j = mapped.get(b);
        if (j) {
          const target = _q.copy(jq[j]).multiply(rest[b.name.replace(/^Bip01_?/, '')]);
          b.quaternion.copy(_q2.copy(parentQ).invert().multiply(target));
          // Turn the wrists (palms down on a lap, in on a wheel).
          if (j === 'haL' || j === 'haR') b.quaternion.multiply(_q.setFromAxisAngle(_v2.set(1, 0, 0), j === 'haL' ? R.twist[0] : R.twist[1]));
        }
        let q = rq.get(b);
        if (!q) rq.set(b, (q = new THREE.Quaternion()));
        q.copy(parentQ).multiply(b.quaternion);
      }
      // Hips bob: move the pelvis by the joint's height change.
      const dy = (J.hips.position.y - P.d.leg) / s;
      const pp = bones.Pelvis.parent;
      const pq = _q.copy(pp.isBone ? rq.get(pp) : base.get(bones.Pelvis)).invert();
      bones.Pelvis.position.copy(pelvisBind).add(_v.set(0, dy, 0).applyQuaternion(pq));
    },
    // Fingers curl round a wheel, a bottle or a door handle.
    curl(left, right) {
      for (const b of fingers) {
        const k = /_L_/.test(b.name) ? left : right;
        b.quaternion.copy(bindLocal.get(b)).multiply(_q.setFromAxisAngle(_v2.set(0, 0, 1), k * 1.1));
      }
      for (const b of thumbs) {
        const k = /_L_/.test(b.name) ? left : right;
        b.quaternion.copy(bindLocal.get(b)).multiply(_q.setFromAxisAngle(_v2.set(0, 0, 1), k * 0.45));
      }
    },
    // blink 0..1, mouth 0 shut / 1 half / 2 open, mood 0 fine / 1 worried / 2 scared.
    face(blink, mouth, mood, yaw, pitch) {
      const worried = mood === 1 ? 1 : 0, scared = mood === 2 ? 1 : 0;
      const lid = Math.max(blink, 0.12 * worried);
      set('blinkL', lid);
      set('blinkR', lid);
      set('wideL', 0.75 * scared * (1 - blink));
      set('wideR', 0.75 * scared * (1 - blink));
      set('browUp', 0.55 * worried + 0.9 * scared);
      set('browDnL', 0.12 * worried);
      set('browDnR', 0.12 * worried);
      set('frownL', 0.35 * worried + 0.45 * scared);
      set('frownR', 0.35 * worried + 0.45 * scared);
      set('smileL', mood === 0 ? 0.12 : 0);
      set('smileR', mood === 0 ? 0.12 : 0);
      set('aa', mouth === 2 ? 0.75 : 0);
      set('E', mouth === 1 ? 0.6 : 0);
      set('O', 0);
      set('jaw', 0.12 * scared + (mouth ? 0.08 : 0));
      // Eyes: + yaw is towards their left, + pitch up.
      const y = Math.max(-1, Math.min(1, yaw / 0.55)), p = Math.max(-1, Math.min(1, pitch / 0.4));
      set('outL', Math.max(0, y));
      set('inR', Math.max(0, y));
      set('inL', Math.max(0, -y));
      set('outR', Math.max(0, -y));
      set('upL', Math.max(0, p));
      set('upR', Math.max(0, p));
      set('downL', Math.max(0, -p));
      set('downR', Math.max(0, -p));
    },
  };
  P.real = R;
  R.sync();
  return R;
}
