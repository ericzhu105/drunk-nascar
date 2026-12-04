// Home: the front door of your house (the middle house on the north edge of the
// home block, facing the street where the car is parked), in a small white porch
// with a light, a house number and a mat, and a lit hallway behind it. The opening
// scene of the school run opens the door and walks you and the kids out of it.
import * as THREE from 'three';
import { HOME, CITY, roadCenters } from './config.js';
import { makeCanvas, toTex } from './textures.js';
import { tod } from './timeOfDay.js';

const GROUND = 0.15; // the block is raised a kerb's height above the road

// The hall seen through the open door: warm walls, a runner, the stairs going up, a
// coat hook with a little coat.
function hallTex() {
  const W = 256, H = 512, { c, g } = makeCanvas(W, H);
  const wall = g.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, '#c9a77a');
  wall.addColorStop(1, '#8f6d4a');
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#6b4a2e';
  g.fillRect(0, H * 0.84, W, H * 0.16); // floor
  g.fillStyle = '#7d2f2b';
  g.fillRect(W * 0.3, H * 0.84, W * 0.4, H * 0.16); // runner
  g.fillStyle = 'rgba(60,38,22,0.55)';
  for (let k = 0; k < 9; k++) g.fillRect(W * 0.55 + k * 10, H * 0.84 - k * 26, W, 6); // stairs
  g.fillStyle = '#e8d9b8';
  g.fillRect(W * 0.12, H * 0.25, W * 0.28, H * 0.18); // a framed picture
  g.fillStyle = '#5b7da6';
  g.fillRect(W * 0.14, H * 0.27, W * 0.24, H * 0.14);
  g.fillStyle = '#c0392b';
  g.beginPath();
  g.ellipse(W * 0.2, H * 0.58, 16, 40, 0, 0, Math.PI * 2); // a coat on a hook
  g.fill();
  const lamp = g.createRadialGradient(W * 0.5, 0, 4, W * 0.5, 0, H * 0.6);
  lamp.addColorStop(0, 'rgba(255,230,170,0.55)');
  lamp.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = lamp;
  g.fillRect(0, 0, W, H);
  return toTex(c, { repeat: false });
}

// A six-panel front door, deep red, with a brass knob and letter slot.
function doorTex() {
  const W = 256, H = 560, { c, g } = makeCanvas(W, H);
  g.fillStyle = '#7a1d22';
  g.fillRect(0, 0, W, H);
  const panel = (x, y, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#8a242a';
    g.fillRect(x + 6, y + 6, w - 12, h - 12);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(x + 6, y + 6, w - 12, 4);
  };
  for (const [y, h] of [[30, 120], [175, 160], [365, 165]]) {
    panel(24, y, 92, h);
    panel(140, y, 92, h);
  }
  g.fillStyle = '#c9a54a';
  g.fillRect(96, 318, 64, 12); // letter slot
  return toTex(c, { repeat: false });
}

function numberTex() {
  const { c, g } = makeCanvas(128, 64);
  g.fillStyle = '#1f2a36';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#e9e4da';
  g.font = '700 44px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('24', 64, 48);
  return toTex(c, { repeat: false });
}

export function buildHome(scene) {
  // The house front is 8.5 m back from the kerb lane where the car parks; the porch
  // stands out from it to the back of the pavement.
  const kerbZ = roadCenters()[0] + CITY.road / 2; // the north kerb of the home block
  const wallZ = kerbZ + CITY.sidewalk + 1; // the house front
  const frontZ = wallZ - 0.95; // the porch front (towards the street, -z)
  const x = HOME.x;
  const g = new THREE.Group();
  scene.add(g);
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2d3036, roughness: 0.8 });
  const box = (w, h, d, mat, px, py, pz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, pz);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const depth = wallZ - frontZ, midZ = (wallZ + frontZ) / 2;
  const openW = 1.04, openH = 2.2, side = 0.32;
  // Two posts and a header, the porch roof, and a step.
  for (const s of [-1, 1]) box(side, openH, depth, white, x + s * (openW / 2 + side / 2), GROUND + openH / 2, midZ);
  box(openW + 2 * side, 0.5, depth, white, x, GROUND + openH + 0.25, midZ);
  box(openW + 2 * side + 0.5, 0.09, depth + 0.4, dark, x, GROUND + openH + 0.55, midZ - 0.2);
  box(openW + 0.3, 0.06, 0.5, white, x, GROUND + 0.03, frontZ - 0.25);
  // The hall behind the door, slightly lit.
  const hall = new THREE.Mesh(new THREE.PlaneGeometry(openW, openH), new THREE.MeshBasicMaterial({ map: hallTex(), color: 0xb8b0a4 }));
  hall.position.set(x, GROUND + openH / 2, wallZ - 0.02);
  hall.rotation.y = Math.PI;
  g.add(hall);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(openW, depth), new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x, GROUND + 0.005, midZ);
  g.add(floor);
  // House number on the header, a mat on the step.
  const num = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshStandardMaterial({ map: numberTex(), roughness: 0.5 }));
  num.position.set(x, GROUND + openH + 0.25, frontZ - 0.006);
  num.rotation.y = Math.PI;
  g.add(num);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.48), new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 1 }));
  mat.rotation.x = -Math.PI / 2;
  mat.position.set(x, GROUND + 0.065, frontZ - 0.3);
  g.add(mat);
  // A porch lantern on the right-hand post, still on in the morning.
  const glow = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc870, emissiveIntensity: 1.2 });
  tod(glow, 'emissiveIntensity', 2.2, 0.9);
  box(0.12, 0.2, 0.12, glow, x + openW / 2 + side / 2, GROUND + 1.75, frontZ - 0.1);
  box(0.16, 0.03, 0.16, dark, x + openW / 2 + side / 2, GROUND + 1.86, frontZ - 0.1);

  // The door: hinged on its east edge, it swings in (towards the house, +z), so the
  // opening scene's camera (east of the porch) sees into the hall.
  const door = new THREE.Group();
  door.position.set(x + openW / 2 - 0.01, GROUND, frontZ + 0.05);
  g.add(door);
  const leafW = openW - 0.02;
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, openH - 0.02, 0.05), [dark, dark, dark, dark, new THREE.MeshStandardMaterial({ color: 0x7a1d22, roughness: 0.5 }), new THREE.MeshStandardMaterial({ map: doorTex(), roughness: 0.45 })]);
  leaf.position.set(-leafW / 2, (openH - 0.02) / 2, 0);
  leaf.castShadow = true;
  door.add(leaf);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc9a54a, metalness: 0.9, roughness: 0.3 }));
  knob.position.set(-leafW + 0.09, 1.0, -0.05);
  door.add(knob);
  return {
    // Open by `a` radians (0 shut).
    open(a) {
      door.rotation.y = Math.max(0, a);
    },
    pos: new THREE.Vector3(x, GROUND, frontZ), // the middle of the doorway
    wallZ,
    frontZ,
    kerbZ,
  };
}
