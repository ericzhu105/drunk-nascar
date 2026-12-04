// Builds the visible world: sky, light, the city grid and the speedway.
// Static colliders are registered with worldQuery as pieces are placed.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CITY, OVAL, ACCESS, PARKING, PARKS, HOME_BLOCK, SCHOOL_BLOCK, roadCenters } from './config.js';
import * as T from './track.js';
import * as Q from './worldQuery.js';
import * as TX from './textures.js';
import * as RD from './roads.js';
import { Geo } from './geo.js';
import { buildCityDetail } from './cityDetail.js';
import { buildSchool } from './school.js';
import { buildHome } from './home.js';
import { tod, setTime } from './timeOfDay.js';
import { photoTex } from './surfaces.js';

// Sweeps a cross-section (list of [d, y] in the track's radial plane) along the oval.
function loft(ranges, step, profile, uvFn) {
  const pos = [], uv = [], idx = [];
  const f = {};
  for (const [s0, s1] of ranges) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    const base = pos.length / 3;
    let m = 0;
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      T.frame(s, f);
      const prof = profile(s, f);
      m = prof.length;
      let acc = 0;
      for (let j = 0; j < m; j++) {
        const [d, y] = prof[j];
        if (j > 0) acc += Math.hypot(d - prof[j - 1][0], y - prof[j - 1][1]);
        pos.push(f.ox + f.nx * d, y, f.oz + f.nz * d);
        uv.push(...uvFn(s, acc, j));
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m - 1; j++) {
        const a = base + i * m + j, b = base + (i + 1) * m + j, c = b + 1, d = a + 1;
        idx.push(d, c, b, d, b, a);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Local x of a point at distance d along the frame's normal.
const pxAt = (f, d) => f.ox - OVAL.cx + f.nx * d;

function std(o) {
  return new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
}
function mesh(geo, mat, { cast = false, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}
function rep(tex, x, y) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(x, y);
  return t;
}

const mark = (n) => performance.mark('dn-w-' + n); // load profile, see performance.getEntriesByType('mark')

export function buildWorld(scene, renderer, { shadows }) {
  const { sky, sunDir } = buildSky(scene, renderer);
  mark('sky');
  const lights = buildLights(scene, sunDir, shadows);
  const shared = {
    glow: TX.radialGlow(),
    grass: TX.grass(),
    concrete: TX.concrete(),
  };
  buildGround(scene, shared);
  mark('ground');
  const lampSpots = [];
  const treeSpots = [];
  const detail = buildCity(scene, shared, lampSpots, treeSpots, shadows);
  mark('city');
  buildLamps(scene, shared, lampSpots);
  buildTrees(scene, treeSpots);
  const signals = buildSignals(scene);
  mark('props');
  const world = { sky, sunDir, ...lights, pylon: null, signals };
  world.home = buildHome(scene);
  // Morning for the school run, night for race night.
  world.setTime = (t) => {
    if (world.time === t) return;
    world.time = t;
    setTime(t);
    renderer.toneMappingExposure = t === 'morning' ? 0.6 : 0.85;
  };
  world.setTime('morning');
  // The speedway, its lot and the countryside can't be seen from the menu (a city
  // street), so they're built just after the first frame, or at once if a race
  // starts first.
  world.buildSpeedway = () => {
    if (world.speedway) return;
    world.speedway = true;
    const lamps = [], trees = [];
    world.pylon = buildSpeedway(scene, shared, lamps, trees);
    buildLamps(scene, shared, lamps);
    buildTrees(scene, trees);
    Q.addSpeedwayColliders();
    mark('speedway');
  };
  // Work that can wait until the first frame is on screen.
  world.later = [world.buildSpeedway, detail.later];
  return world;
}

// Two skies. Night (race night): dusk, the sun just set behind the city, an
// afterglow but no glare. Morning (the school run): a winter sunrise low in the
// south-east, soft and hazy; no sun disc, so nothing glares.
const SKIES = {
  night: { elev: -0.9, azim: 250, turbidity: 4.2, rayleigh: 2.2, mie: 0.0018, g: 0.72, clouds: 0.32 },
  morning: { elev: 6, azim: 38, turbidity: 5, rayleigh: 1.2, mie: 0.0025, g: 0.68, clouds: 0.45 },
};
const sunDirOf = (k) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - SKIES[k].elev), THREE.MathUtils.degToRad(SKIES[k].azim));

function buildSky(scene, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(3000);
  const setU = (s, k) => {
    const u = s.material.uniforms, S = SKIES[k];
    u.turbidity.value = S.turbidity;
    u.rayleigh.value = S.rayleigh;
    u.mieCoefficient.value = S.mie;
    u.mieDirectionalG.value = S.g;
    u.cloudCoverage.value = S.clouds;
    u.cloudDensity.value = 0.45;
    u.sunPosition.value.copy(sunDirOf(k));
    u.showSunDisc.value = 0; // no blinding disc, just the glow
  };
  scene.add(sky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky2 = new Sky();
  sky2.scale.setScalar(1000);
  envScene.add(sky2);
  const env = {};
  for (const k of ['night', 'morning']) {
    setU(sky2, k);
    env[k] = pmrem.fromScene(envScene, 0, 1, 3000).texture;
  }
  const fogs = { night: [0x2c2f3d, 260, 1700], morning: [0x9aa9bd, 170, 1350] };
  scene.fog = new THREE.Fog(0, 1, 2);
  const sunDir = sunDirOf('night');
  const look = { set time(k) {
    setU(sky, k);
    scene.environment = env[k];
    scene.environmentIntensity = k === 'morning' ? 0.55 : 1.6;
    scene.fog.color.setHex(fogs[k][0]);
    scene.fog.near = fogs[k][1];
    scene.fog.far = fogs[k][2];
    sunDir.copy(sunDirOf(k));
  } };
  tod(look, 'time', 'night', 'morning');
  return { sky, sunDir };
}

function buildLights(scene, sunDir, shadows) {
  // Night: soft skylight from the west, high enough to cast shadows (the sun itself
  // is down). Morning: low golden sun from the south-east, long shadows.
  const dirs = {
    night: new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(245)),
    morning: new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 22), THREE.MathUtils.degToRad(38)),
  };
  const lightDir = dirs.night.clone();
  const sun = new THREE.DirectionalLight(0xffb48a, 0.9);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 20; sc.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x6f86c4, 0x2b2420, 0.85);
  scene.add(hemi);
  const C = (h) => new THREE.Color(h);
  tod(sun, 'color', C(0xffb48a), C(0xffcf9e));
  tod(sun, 'intensity', 0.9, 2.0);
  tod(hemi, 'color', C(0x6f86c4), C(0xb4c8e8));
  tod(hemi, 'groundColor', C(0x2b2420), C(0x5e5248));
  tod(hemi, 'intensity', 0.85, 1.05);
  tod({ set k(t) { lightDir.copy(dirs[t]); } }, 'k', 'night', 'morning');
  const tmp = new THREE.Vector3();
  function followShadow(x, y, z) {
    // Snap to shadow-map texels so the shadows don't crawl while driving.
    const texel = 180 / 2048;
    const sx = Math.round(x / texel) * texel, sz = Math.round(z / texel) * texel;
    sun.target.position.set(sx, y, sz);
    sun.position.copy(sun.target.position).addScaledVector(tmp.copy(lightDir), 400);
    sun.target.updateMatrixWorld();
  }
  return { sun, hemi, followShadow };
}

function buildGround(scene, shared) {
  const g = new THREE.PlaneGeometry(4000, 4000);
  g.rotateX(-Math.PI / 2);
  const m = mesh(g, std({ map: rep(shared.grass, 4000 / 7, 4000 / 7), roughness: 1 }));
  m.position.set(0, -0.04, 200);
  m.updateMatrix();
  scene.add(m);
}

// --------------------------------------------------------------------------- city

const SIGNS = [
  ['LIQUOR', '#ff4fa3'], ['BAR', '#ff3355'], ['MOTEL', '#38e0ff'], ['PIZZA', '#ffb020'],
  ['OPEN 24H', '#6dff7a'], ['DINER', '#ff7a3a'], ['TATTOO', '#c86bff'], ['KARAOKE', '#ff55d0'],
];

function buildCity(scene, shared, lamps, trees, shadows) {
  const r = TX.rng(2024);
  const cs = roadCenters();
  const hw = CITY.road / 2;

  const roadG = new Geo(), interG = new Geo(), walkG = new Geo(), parkG = new Geo(), lotG = new Geo();
  for (const c of cs)
    for (let j = 0; j < cs.length - 1; j++) {
      const a = cs[j] + hw, b = cs[j + 1] - hw;
      roadG.flat(c - hw, a, c + hw, b, 0.01, (x, z) => [(x - (c - hw)) / CITY.road, (z - a) / 12]);
      roadG.flat(a, c - hw, b, c + hw, 0.01, (x, z) => [(z - (c - hw)) / CITY.road, (x - a) / 12]);
      const L1 = a + (b - a) / 3, L2 = a + (2 * (b - a)) / 3;
      lamps.push([c + hw + 0.9, L1, -1, 0], [c - hw - 0.9, L2, 1, 0]);
      lamps.push([L1, c + hw + 0.9, 0, -1], [L2, c - hw - 0.9, 0, 1]);
    }
  for (const ci of cs)
    for (const cj of cs)
      interG.flat(ci - hw, cj - hw, ci + hw, cj + hw, 0.012, (x, z) => [(x - (ci - hw)) / 14, (z - (cj - hw)) / 14]);
  // Access road to the speedway.
  roadG.flat(-hw, CITY.half, hw, ACCESS.z1 + 1, 0.01, (x, z) => [(x + hw) / 14, (z - CITY.half) / 12]);
  for (let z = CITY.half + 20, k = 0; z < ACCESS.z1 - 5; z += 28, k++) lamps.push(k % 2 ? [hw + 0.9, z, -1, 0] : [-hw - 0.9, z, 1, 0]);
  lotG.flat(PARKING.x0, PARKING.z0, PARKING.x1, PARKING.z1, 0.008, (x, z) => [x / 27, z / 27]);
  // Lot lamps stay clear of the centre aisle the player drives out of.
  for (const x of [-92, -52, 28, 68]) lamps.push([x, PARKING.z0 + 20, 0, 1], [x, PARKING.z1 - 20, 0, -1]);

  // Damp after rain: a little sheen here, and the light reflections in cityDetail.
  // On the real asphalt the grain and cracks are in the normal and roughness maps,
  // tiled at the photo's 3 m (wm x hm metres per UV unit).
  const asphalt = (map, wm, hm) => {
    const rx = wm / TX.ASPHALT_M, ry = hm / TX.ASPHALT_M;
    const normalMap = photoTex('asphalt', 'nor', rx, ry), roughnessMap = photoTex('asphalt', 'rough', rx, ry);
    if (!normalMap) return std({ map, roughness: 0.82, envMapIntensity: 0.6 });
    return std({ map, normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap, roughness: 0.92, envMapIntensity: 0.6 });
  };
  scene.add(mesh(roadG.build(), asphalt(TX.road(), CITY.road, 12)));
  scene.add(mesh(interG.build(), asphalt(TX.intersection(), 14, 14)));
  scene.add(mesh(lotG.build(), asphalt(TX.parking(), 27, 27)));

  // Buildings, grouped by facade style so each style is one draw call. The brick
  // styles (1 and 2) are real brick at a 14 m tile; the glass towers keep 28 m.
  const facades = [0, 1, 2, 3].map((v) => ((v === 1 || v === 2) && TX.brickFacade(v, 100 + v)) || TX.facade(v, 100 + v));
  const tileOf = facades.map((f) => (f.normalMap ? TX.BRICK_TILE : 28));
  const facadeG = facades.map(() => new Geo());
  const roofG = new Geo();
  const signs = [];
  const blds = [];
  let blk = null; // inner (building-line) bounds of the block being filled

  const building = (x0, z0, x1, z1, h, v, opts = {}) => {
    blds.push({ x0, z0, x1, z1, h, v, house: !!opts.groundFloor, blk });
    const g = facadeG[v];
    const tile = tileOf[v], n = tile / 3.5; // bays (and floors) per tile
    const uo = Math.floor(r() * n) / n, vo = opts.groundFloor ? 0 : Math.floor(r() * (n / 2)) / n;
    const w = (x1 - x0) / tile, d = (z1 - z0) / tile, hv = h / tile;
    g.wall(x0, z1, x1, z1, 0, h, uo, uo + w, vo, vo + hv);
    g.wall(x1, z0, x0, z0, 0, h, uo + 0.25, uo + 0.25 + w, vo, vo + hv);
    g.wall(x1, z1, x1, z0, 0, h, uo + 0.5, uo + 0.5 + d, vo, vo + hv);
    g.wall(x0, z0, x0, z1, 0, h, uo + 0.75, uo + 0.75 + d, vo, vo + hv);
    roofG.flat(x0, z0, x1, z1, h, (x, z) => [x / 6, z / 6]);
    // parapet + rooftop plant
    if (h > 14) {
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const sx = 2 + r() * 4, sz = 2 + r() * 4;
        const px = x0 + 2 + r() * Math.max(0.1, x1 - x0 - 4 - sx), pz = z0 + 2 + r() * Math.max(0.1, z1 - z0 - 4 - sz);
        roofG.box(px, pz, px + sx, pz + sz, h, h + 1.2 + r() * 2.2, 4);
      }
    }
    Q.addBox(x0, z0, x1, z1);
    Q.addCamBox(x0, z0, x1, z1, h);
  };

  const addSign = (x, z, nx, nz, y, idx) => signs.push({ x, z, nx, nz, y, idx });

  for (let bi = 0; bi < CITY.N; bi++)
    for (let bj = 0; bj < CITY.N; bj++) {
      const x0 = cs[bi] + hw, x1 = cs[bi + 1] - hw, z0 = cs[bj] + hw, z1 = cs[bj + 1] - hw;
      const id = bi + ',' + bj;
      walkG.box(x0, z0, x1, z1, 0, 0.15, 3);
      const ix0 = x0 + CITY.sidewalk, ix1 = x1 - CITY.sidewalk, iz0 = z0 + CITY.sidewalk, iz1 = z1 - CITY.sidewalk;
      blk = { ix0, ix1, iz0, iz1 };
      if (PARKS.has(id)) {
        parkG.flat(ix0, iz0, ix1, iz1, 0.155, (x, z) => [x / 7, z / 7]);
        for (let k = 0; k < 34; k++) trees.push([ix0 + 4 + r() * (ix1 - ix0 - 8), iz0 + 4 + r() * (iz1 - iz0 - 8), 0.8 + r() * 0.6, true]);
        continue;
      }
      if (id === HOME_BLOCK) {
        // A row of houses; the one in the middle of the north edge is home.
        for (let k = 0; k < 4; k++) {
          const hx = ix0 + 1 + k * 14;
          building(hx, iz0 + 1, hx + 11, iz0 + 11, 6.5 + (k % 2) * 1.5, 1, { groundFloor: true });
          building(hx, iz1 - 11, hx + 11, iz1 - 1, 6.5 + ((k + 1) % 2) * 1.5, 2, { groundFloor: true });
        }
        for (let k = 0; k < 10; k++) trees.push([ix0 + 3 + r() * (ix1 - ix0 - 6), iz0 + 16 + r() * 22, 0.7 + r() * 0.4, true]);
        continue;
      }
      if (id === SCHOOL_BLOCK) {
        // Maple Street Preschool: a two-storey brick school behind a lawn, facing the
        // avenue (west), with a path to the doors and a bus yard to the north. The
        // signs, flag, bus and road paint are in school.js.
        parkG.flat(ix0, 99, 177.6, 117.6, 0.155, (x, z) => [x / 7, z / 7]);
        parkG.flat(ix0, 122.4, 177.6, iz1, 0.155, (x, z) => [x / 7, z / 7]);
        building(178, 101, 218, 141, 9, 1, { groundFloor: true });
        building(201, iz0, ix1, 98, 7, 2, { groundFloor: true }); // gym
        for (const [x, z, s] of [[173, 141.5, 0.78], [175.6, 136.5, 0.7], [175.4, 102.5, 0.72], [172.6, 114.5, 0.66]]) trees.push([x, z, s, true]);
        buildSchool(scene);
        continue;
      }
      const ccx = (x0 + x1) / 2, ccz = (z0 + z1) / 2;
      const central = Math.max(0, 1 - Math.hypot(ccx, ccz) / 260);
      const lots = [];
      const roll = r();
      if (roll < 0.22) lots.push([ix0, iz0, ix1, iz1]);
      else if (roll < 0.58) {
        const m = ix0 + (ix1 - ix0) * (0.38 + r() * 0.24);
        if (r() < 0.5) lots.push([ix0, iz0, m - 1, iz1], [m + 1, iz0, ix1, iz1]);
        else {
          const mz = iz0 + (iz1 - iz0) * (0.38 + r() * 0.24);
          lots.push([ix0, iz0, ix1, mz - 1], [ix0, mz + 1, ix1, iz1]);
        }
      } else {
        const mx = ix0 + (ix1 - ix0) * (0.4 + r() * 0.2), mz = iz0 + (iz1 - iz0) * (0.4 + r() * 0.2);
        lots.push([ix0, iz0, mx - 1, mz - 1], [mx + 1, iz0, ix1, mz - 1], [ix0, mz + 1, mx - 1, iz1], [mx + 1, mz + 1, ix1, iz1]);
      }
      for (const [a0, b0, a1, b1] of lots) {
        const sh = 0.3 + r() * 1.6;
        const bx0 = a0 + sh, bz0 = b0 + sh, bx1 = a1 - sh, bz1 = b1 - sh;
        let h = 9 + r() * 16 + central * central * (20 + r() * 95);
        h = Math.max(7, Math.round(h / 3.5) * 3.5);
        const v = central > 0.45 ? (r() < 0.6 ? 0 : 3) : r() < 0.5 ? 1 : 2;
        building(bx0, bz0, bx1, bz1, h, v);
        if (h < 36 && r() < 0.35) {
          const sides = [];
          // Above the shop ledge, clear of the awnings.
          if (bx0 - ix0 < 3) sides.push([bx0 - 0.26, (bz0 + bz1) / 2, -1, 0]);
          if (ix1 - bx1 < 3) sides.push([bx1 + 0.26, (bz0 + bz1) / 2, 1, 0]);
          if (bz0 - iz0 < 3) sides.push([(bx0 + bx1) / 2, bz0 - 0.26, 0, -1]);
          if (iz1 - bz1 < 3) sides.push([(bx0 + bx1) / 2, bz1 + 0.26, 0, 1]);
          if (sides.length) {
            const s = sides[Math.floor(r() * sides.length)];
            addSign(s[0], s[1], s[2], s[3], 4.75, Math.floor(r() * SIGNS.length));
          }
        }
      }
    }

  // Pavement slabs: the walk boxes map 3 m to one UV unit; the photo is 1.8 m.
  const pv = 3 / TX.PAVEMENT_M, pvMap = photoTex('pavement', 'col', pv);
  const walkMat = pvMap
    ? std({ map: pvMap, color: new THREE.Color(1.45, 1.45, 1.45), normalMap: photoTex('pavement', 'nor', pv), roughnessMap: photoTex('pavement', 'rough', pv), roughness: 1 })
    : std({ map: TX.sidewalk(), roughness: 0.95 });
  scene.add(mesh(walkG.build(), walkMat));
  scene.add(mesh(parkG.build(), std({ map: shared.grass, roughness: 1 })));
  facadeG.forEach((g, v) => {
    const F = facades[v];
    const m = std({
      map: F.map,
      emissiveMap: F.emissive,
      emissive: 0xffffff,
      emissiveIntensity: 0.8,
      ...(F.normalMap
        ? { color: new THREE.Color(1.2, 1.2, 1.2), normalMap: F.normalMap, roughnessMap: F.roughnessMap, roughness: 1, envMapIntensity: 0.9 }
        : { roughness: v === 0 || v === 3 ? 0.5 : 0.85, metalness: v === 0 || v === 3 ? 0.2 : 0 }),
    });
    tod(m, 'emissiveIntensity', 0.8, 0.14); // lit windows
    scene.add(mesh(g.build(), m, { cast: true }));
  });
  scene.add(mesh(roofG.build(), std({ map: TX.concrete(31, '#55534f'), roughness: 0.95 }), { cast: true }));

  // Neon signs (unlit, pushed above the bloom threshold).
  const signMats = SIGNS.map(([t, c]) => tod(new THREE.MeshBasicMaterial({ map: TX.neonSign(t, c) }), 'color', new THREE.Color(2.2, 2.2, 2.2), new THREE.Color(0.95, 0.95, 0.95)));
  const signGeo = new THREE.PlaneGeometry(5.6, 1.4);
  for (const s of signs) {
    const m = new THREE.Mesh(signGeo, signMats[s.idx]);
    m.position.set(s.x, s.y, s.z);
    m.rotation.y = Math.atan2(s.nx, s.nz);
    scene.add(m);
  }

  mark('city-base');
  return buildCityDetail(scene, { blds, lamps, trees, signs, signColors: (i) => SIGNS[i][1], shadows });
}

function buildLamps(scene, shared, spots) {
  const n = spots.length;
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 8, 8);
  poleGeo.translate(0, 4, 0);
  const armGeo = new THREE.BoxGeometry(0.1, 0.1, 2.8);
  armGeo.translate(0, 7.9, 1.4);
  const headGeo = new THREE.BoxGeometry(0.45, 0.16, 0.9);
  headGeo.translate(0, 7.82, 2.85);
  const poolGeo = new THREE.PlaneGeometry(12, 12);
  poolGeo.rotateX(-Math.PI / 2);
  const metal = std({ color: 0x2a2d31, roughness: 0.5, metalness: 0.7 });
  const bulb = tod(new THREE.MeshBasicMaterial(), 'color', new THREE.Color(5.5, 4.2, 2.6), new THREE.Color(0.75, 0.72, 0.66));
  const pool = new THREE.MeshBasicMaterial({
    map: shared.glow, color: new THREE.Color(0.55, 0.42, 0.26), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const poles = new THREE.InstancedMesh(poleGeo, metal, n);
  const arms = new THREE.InstancedMesh(armGeo, metal, n);
  const heads = new THREE.InstancedMesh(headGeo, bulb, n);
  const pools = tod(new THREE.InstancedMesh(poolGeo, pool, n), 'visible', true, false);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  spots.forEach(([x, z, dx, dz], i) => {
    q.setFromAxisAngle(up, Math.atan2(dx, dz));
    m.compose(new THREE.Vector3(x, 0.15, z), q, one);
    poles.setMatrixAt(i, m);
    arms.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x + dx * 2.85, 0.05, z + dz * 2.85), q, one);
    pools.setMatrixAt(i, m);
    Q.addPole(x, z, 0.22);
  });
  poles.castShadow = true;
  for (const im of [poles, arms, heads, pools]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}

function buildTrees(scene, spots) {
  const n = spots.length;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3, 6);
  trunkGeo.translate(0, 1.5, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const pa = crownGeo.attributes.position;
  const r = TX.rng(77);
  for (let i = 0; i < pa.count; i++) {
    const k = 0.82 + r() * 0.36;
    pa.setXYZ(i, pa.getX(i) * k, pa.getY(i) * k * 1.15, pa.getZ(i) * k);
  }
  crownGeo.computeVertexNormals();
  crownGeo.translate(0, 4.8, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, std({ color: 0x4a3828 }), n);
  const crowns = new THREE.InstancedMesh(crownGeo, std({ color: 0xffffff, roughness: 0.95 }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  spots.forEach(([x, z, s, raised], i) => {
    q.setFromAxisAngle(up, r() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, raised ? 0.15 : 0, z), q, new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
    col.setHSL(0.22 + r() * 0.1, 0.35 + r() * 0.2, 0.16 + r() * 0.1);
    crowns.setColorAt(i, col);
    Q.addPole(x, z, 0.3 * s, Q.TREE_HIT);
    Q.addCamBall(x, (raised ? 0.15 : 0) + 4.8 * s, z, 2.5 * s);
  });
  trunks.castShadow = crowns.castShadow = true;
  for (const im of [trunks, crowns]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}

// --------------------------------------------------------------------------- speedway

function buildSpeedway(scene, shared, lamps, trees) {
  const { R, W, L, cx, cz, apron, gapHalf, standsGap, standsDepth } = OVAL;
  const dW = R + W;
  const LAP = T.LAP;

  // Racing surface, banked in the turns.
  const across = 10;
  const track = loft([[0, LAP]], 2, (s, f) => {
    const out = [];
    for (let j = 0; j <= across; j++) {
      const d = R - W + (2 * W * j) / across;
      out.push([d, T.heightLocal(pxAt(f, d), d)]);
    }
    return out;
  }, (s, acc) => [acc / 20, s / 10]);
  scene.add(mesh(track, std({ map: TX.trackSurface(), roughness: 0.86 })));

  const apronG = loft([[0, LAP]], 3, () => [[R - W - apron, 0.006], [R - W, 0.006]], (s, acc) => [acc / 8, s / 8]);
  scene.add(mesh(apronG, std({ map: TX.apron(), roughness: 0.9 })));

  // Infield grass.
  const shape = new THREE.Shape();
  const f = {};
  for (let s = 0, k = 0; s < LAP; s += 4, k++) {
    T.frame(s, f);
    const x = f.ox + f.nx * (R - W - apron), z = f.oz + f.nz * (R - W - apron);
    if (k === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  const infield = new THREE.ShapeGeometry(shape);
  infield.rotateX(-Math.PI / 2);
  scene.add(mesh(infield, std({ map: rep(shared.grass, 1 / 7, 1 / 7), roughness: 1 })));

  // Outer wall + catch fence, open on the backstretch.
  const wallRange = [[T.S_GAP + gapHalf, T.S_GAP - gapHalf + LAP]];
  const eh = (f, d) => T.edgeHeight(pxAt(f, d));
  const conc = std({ map: rep(shared.concrete, 1, 1), roughness: 0.9 });
  scene.add(mesh(loft(wallRange, 2, (s, f) => [[dW, eh(f, dW) - 0.15], [dW, eh(f, dW) + 1.15]], (s, acc) => [s / 10, acc / 1.3]), std({ map: TX.saferWall(), color: 0xa9a9a6, roughness: 0.75 }), { cast: true }));
  scene.add(mesh(loft(wallRange, 2, (s, f) => [[dW, eh(f, dW) + 1.15], [dW + 0.5, eh(f, dW) + 1.15]], (s, acc) => [s / 4, acc / 4]), conc));
  scene.add(mesh(loft(wallRange, 2, (s, f) => [[dW + 0.5, eh(f, dW) + 1.15], [dW + 0.5, -0.1]], (s, acc) => [s / 4, acc / 4]), conc));
  const fenceMat = std({ map: TX.fence(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.5 });
  scene.add(mesh(loft(wallRange, 2, (s, f) => [[dW + 0.15, eh(f, dW) + 1.15], [dW - 0.35, eh(f, dW) + 5.6]], (s, acc) => [s / 3.6, acc / 4.5]), fenceMat));
  const zw = cz - dW;
  const postG = new Geo();
  postG.box(cx - gapHalf - 0.45, zw - 0.45, cx - gapHalf + 0.45, zw + 0.45, 0, 2.2, 1);
  postG.box(cx + gapHalf - 0.45, zw - 0.45, cx + gapHalf + 0.45, zw + 0.45, 0, 2.2, 1);
  scene.add(mesh(postG.build(), std({ color: 0xd8a21d, roughness: 0.6 })));

  // Grandstands around the front stretch and both turns.
  const s0 = dW + standsGap, s1 = s0 + standsDepth;
  const standRange = [[T.S_TURN3, LAP], [0, T.S_BACK]];
  const h0 = (f) => T.edgeHeight(f.px) + 2.4;
  const standMat = std({ map: TX.crowd(), roughness: 0.95, side: THREE.DoubleSide });
  const concDS = std({ map: rep(shared.concrete, 1, 1), roughness: 0.9, side: THREE.DoubleSide });
  scene.add(mesh(loft(standRange, 3, (s, f) => [[s0, -0.1], [s0, h0(f)]], (s, acc) => [s / 4, acc / 4]), concDS));
  scene.add(mesh(loft(standRange, 3, (s, f) => [[s0, h0(f)], [s1, h0(f) + 15]], (s, acc) => [s / 24, acc / 33.6]), standMat, { cast: true }));
  scene.add(mesh(loft(standRange, 3, (s, f) => [[s1, h0(f) + 15], [s1 + 0.01, -0.1]], (s, acc) => [s / 4, acc / 4]), concDS));
  // Press box over the front stretch.
  const press = TX.facade(0, 909);
  const pressG = new Geo();
  pressG.box(cx - 70, cz + s1 - 7, cx + 70, cz + s1, 17.4, 25, 28);
  scene.add(mesh(pressG.build(), std({ map: press.map, emissiveMap: press.emissive, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3 })));
  const nameMat = new THREE.MeshBasicMaterial({ map: TX.textBanner('DRUNK NASCAR SPEEDWAY', '#0c0f14', '#f3c32f', 2048, 160), color: new THREE.Color(1.8, 1.8, 1.8) });
  const name = new THREE.Mesh(new THREE.PlaneGeometry(120, 9.4), nameMat);
  name.position.set(cx, 21.2, cz + s1 - 7.05);
  name.rotation.y = Math.PI;
  scene.add(name);

  // Start/finish line and gantry.
  const lineG = new Geo();
  const za = cz + R - W, zb = cz + R + W;
  lineG.flat(cx - 0.8, za, cx + 0.8, zb, 0.02, (x, z) => [(z - za) / (2 * W), (x - cx + 0.8) / 1.6]);
  scene.add(mesh(lineG.build(), std({ map: TX.checker(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })));
  const gz0 = cz + R - W - apron - 2, gz1 = cz + dW + 1.4;
  const gant = new Geo();
  gant.box(cx - 0.4, gz0 - 0.4, cx + 0.4, gz0 + 0.4, 0, 10.5, 2);
  gant.box(cx - 0.4, gz1 - 0.4, cx + 0.4, gz1 + 0.4, 0, 10.5, 2);
  gant.box(cx - 0.5, gz0 - 0.4, cx + 0.5, gz1 + 0.4, 9, 10.5, 2);
  scene.add(mesh(gant.build(), std({ color: 0x23262b, roughness: 0.5, metalness: 0.6 }), { cast: true }));
  Q.addPole(cx, gz0, 0.6);
  const banner = TX.textBanner('START  ·  FINISH  ·  ONE LAP = ONE SHOT', '#0c0f14', '#ffffff', 2048, 128);
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(gz1 - gz0, 1.4), new THREE.MeshBasicMaterial({ map: banner, color: new THREE.Color(1.5, 1.5, 1.5) }));
    b.position.set(cx + side * 0.52, 9.75, (gz0 + gz1) / 2);
    b.rotation.y = side * Math.PI * 0.5;
    scene.add(b);
  }

  // Infield garages.
  const gar = new Geo();
  gar.box(cx - 70, cz + 34, cx + 70, cz + 48, 0, 6, 28);
  Q.addBox(cx - 70, cz + 34, cx + 70, cz + 48);
  const garFacade = TX.facade(2, 404);
  scene.add(mesh(gar.build(), std({ map: garFacade.map, emissiveMap: garFacade.emissive, emissive: 0xffffff, emissiveIntensity: 0.8 }), { cast: true }));

  // Light towers.
  const towerG = new Geo();
  const lightG = new Geo();
  for (let k = 0; k < 10; k++) {
    const s = (k / 10) * LAP + 30;
    T.frame(s, f);
    const back = T.wrapS(s) > T.S_BACK && T.wrapS(s) < T.S_TURN3;
    const d = back ? dW + 34 : s1 + 6;
    const x = f.ox + f.nx * d, z = f.oz + f.nz * d;
    towerG.box(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 0, 44, 2);
    const tx = -f.nx * 0.8, tz = -f.nz * 0.8;
    lightG.wall(x + tx - f.tz * 3, z + tz + f.tx * 3, x + tx + f.tz * 3, z + tz - f.tx * 3, 42, 46, 0, 1, 0, 1);
    Q.addPole(x, z, 0.9);
  }
  scene.add(mesh(towerG.build(), std({ color: 0x3b3f45, roughness: 0.5, metalness: 0.6 }), { cast: true }));
  const lightMesh = mesh(lightG.build(), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5.4), side: THREE.DoubleSide }));
  scene.add(lightMesh);

  // Scoring pylon in the infield, redrawn by the game.
  const pc = TX.makeCanvas(256, 1024);
  const pTex = TX.toTex(pc.c, { repeat: false });
  const pylonMat = new THREE.MeshBasicMaterial({ map: pTex, color: new THREE.Color(1.35, 1.35, 1.35) });
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(5, 20, 5), pylonMat);
  pylon.position.set(cx, 12, cz - 5);
  scene.add(pylon);
  const base = new Geo();
  base.box(cx - 1, cz - 6, cx + 1, cz - 4, 0, 2.2, 2);
  scene.add(mesh(base.build(), std({ color: 0x2a2d31 })));
  Q.addBox(cx - 2.5, cz - 7.5, cx + 2.5, cz - 2.5);

  // Trees: a few in the infield, more scattered around the countryside.
  const r = TX.rng(4242);
  for (let k = 0; k < 18; k++) trees.push([cx + (r() - 0.5) * 170, cz + (r() - 0.5) * 70 - 12, 0.9 + r() * 0.5, false]);
  const pr = {};
  let tries = 0;
  while (trees.length < 420 && tries++ < 6000) {
    const x = (r() - 0.5) * 1300, z = -620 + r() * 1500;
    if (Math.abs(x) < CITY.half + 12 && Math.abs(z) < CITY.half + 12) continue;
    T.project(x, z, pr);
    if (pr.d < s1 + 16) continue;
    if (Math.abs(x) < 22 && z > CITY.half && z < ACCESS.z1 + 10) continue;
    if (x > PARKING.x0 - 10 && x < PARKING.x1 + 10 && z > PARKING.z0 - 10 && z < PARKING.z1 + 10) continue;
    trees.push([x, z, 0.9 + r() * 0.9, false]);
  }

  return { canvas: pc.c, ctx: pc.g, tex: pTex };
}

// --------------------------------------------------------------------------- signals

// A mast-arm signal on the far-right corner of every approach, two heads over the
// lanes. Bulbs are one instanced mesh whose colours follow roads.signal().
function buildSignals(scene) {
  const heads = [];
  const poleT = [], armT = [], headT = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const P = {}, A = {};
  for (let i = 0; i < RD.NN; i++)
    for (let j = 0; j < RD.NN; j++)
      for (let h = 0; h < 4; h++) {
        if (!RD.hasApproach(i, j, h)) continue;
        const [fx, fz] = RD.DIRS[h];
        const far = RD.HW + 3;
        RD.lanePoint(i, j, h, far, far, P);
        poleT.push([P.x, P.z]);
        Q.addPole(P.x, P.z, 0.25);
        // Arm runs from the pole back over the lanes (toward the centreline).
        RD.lanePoint(i, j, h, far, (far + 1.2) / 2, A);
        armT.push([A.x, A.z, Math.atan2(fz, -fx)]);
        for (const off of [RD.LANE[1], RD.LANE[0]]) {
          RD.lanePoint(i, j, h, far, off, A);
          heads.push({ i, j, h, x: A.x, z: A.z, fx, fz, st: -1 });
        }
      }
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.55, metalness: 0.6 });
  const housing = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.7 });
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.17, 6.4, 8).translate(0, 3.2, 0), metal, poleT.length);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, RD.HW + 3 - 1.2), metal, armT.length);
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(0.38, 1.05, 0.3), housing, heads.length);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), heads.length * 3);
  const one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  poleT.forEach(([x, z], k) => pole.setMatrixAt(k, m.makeTranslation(x, 0, z)));
  armT.forEach(([x, z, yaw], k) => {
    q.setFromAxisAngle(up, yaw);
    arm.setMatrixAt(k, m.compose(v.set(x, 6.25, z), q, one));
  });
  heads.forEach((hd, k) => {
    q.setFromAxisAngle(up, Math.atan2(hd.fx, hd.fz));
    box.setMatrixAt(k, m.compose(v.set(hd.x, 5.65, hd.z), q, one));
    for (let b = 0; b < 3; b++) {
      // Bulbs on the face toward approaching drivers: red top, yellow, green bottom.
      bulbs.setMatrixAt(k * 3 + b, m.makeTranslation(hd.x - hd.fx * 0.16, 5.98 - b * 0.33, hd.z - hd.fz * 0.16));
      bulbs.setColorAt(k * 3 + b, new THREE.Color(0, 0, 0));
    }
  });
  pole.castShadow = true;
  for (const im of [pole, arm, box, bulbs]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
  const LIT = [new THREE.Color(4, 0.25, 0.12), new THREE.Color(4, 2.4, 0.25), new THREE.Color(0.25, 3.6, 1.6)];
  const DIM = [new THREE.Color(0.09, 0.015, 0.01), new THREE.Color(0.09, 0.06, 0.01), new THREE.Color(0.01, 0.07, 0.04)];
  const ORDER = [RD.RED, RD.YELLOW, RD.GREEN];
  return {
    update(t) {
      let dirty = false;
      heads.forEach((hd, k) => {
        const st = RD.signal(hd.i, hd.j, hd.h, t);
        if (st === hd.st) return;
        hd.st = st;
        dirty = true;
        for (let b = 0; b < 3; b++) bulbs.setColorAt(k * 3 + b, ORDER[b] === st ? LIT[b] : DIM[b]);
      });
      if (dirty) bulbs.instanceColor.needsUpdate = true;
    },
  };
}
