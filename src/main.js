import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld } from './world.js';
import { setAnisotropy } from './textures.js';
import { DrunkShader } from './drunk.js';
import { CameraRig } from './cameraRig.js';
import { Hud } from './hud.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { DrinkView } from './drinkView.js';

const params = new URLSearchParams(location.search);
const quality = localStorage.getItem('dn-quality') || (params.get('q') === 'low' ? 'low' : 'high');
const high = quality === 'high';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.5 : 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = high;
// three.js swaps PCFSoft for PCF on the first shadow render; asking for PCF up front
// keeps precompiled shaders matching.
renderer.shadowMap.type = THREE.PCFShadowMap;
document.getElementById('app').appendChild(renderer.domElement);
setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 6000);
performance.mark('dn-start');
const world = buildWorld(scene, renderer, { shadows: high });
performance.mark('dn-world');

const size = () => [window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio()];
const [w0, h0] = size();
const target = new THREE.WebGLRenderTarget(w0, h0, { type: THREE.HalfFloatType, samples: high ? 4 : 2 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
// The first-person hand and bottle, drawn over the world during a drink (its scene is
// filled in once the menu is up).
const drinkPass = new RenderPass(new THREE.Scene(), camera);
drinkPass.clear = false;
drinkPass.clearDepth = true;
drinkPass.enabled = false;
composer.addPass(drinkPass);
const afterPass = new AfterimagePass(0);
afterPass.enabled = false;
composer.addPass(afterPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(w0 / 2, h0 / 2), 0.42, 0.4, 0.95);
bloom.enabled = high;
composer.addPass(bloom);
const drunkPass = new ShaderPass(DrunkShader);
composer.addPass(drunkPass);
composer.addPass(new OutputPass());

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  drunkPass.uniforms.uAspect.value = w / h;
  if (game && game.drinkView) game.drinkView.setAspect(w / h);
}
window.addEventListener('resize', onResize);
let game = null;
onResize();

// ------------------------------------------------------------------ screens
const $ = (id) => document.getElementById(id);
const screens = ['menu', 'choice', 'end', 'pause'];
const ui = {
  hideAll() {
    for (const s of screens) $(s).classList.add('hidden');
  },
  showChoice(d) {
    ui.hideAll();
    $('ch-pos').textContent = `P${d.pos}`;
    $('ch-of').textContent = `of ${d.of}`;
    $('ch-best').textContent = d.best;
    $('ch-shots').textContent = d.shots;
    $('ch-bac').textContent = d.bac.toFixed(3);
    $('ch-note').textContent = d.bac >= 0.08
      ? `That's ${(d.bac / 0.08).toFixed(1)}× the legal limit. Your car is in the lot. How are you getting home?`
      : 'Your car is in the lot. How are you getting home?';
    $('choice').classList.remove('hidden');
    game.hud.show(false);
  },
  showEnd(d) {
    ui.hideAll();
    const e = $('end');
    e.dataset.tone = d.tone;
    $('end-title').textContent = d.title;
    $('end-sub').textContent = d.sub;
    $('end-stats').innerHTML = d.stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    $('end-fact').textContent = d.fact;
    const raceEnd = d.kind === 'ride' || d.kind === 'dnf';
    $('end-drive').className = raceEnd ? 'btn alt' : 'btn';
    $('end-race').className = raceEnd ? 'btn' : 'btn alt';
    $('end-race').textContent = raceEnd ? 'Race again' : 'Race night';
    e.classList.remove('hidden');
    game.hud.show(false);
    lastEnd = d;
  },
  showPause(on) {
    $('pause').classList.toggle('hidden', !on);
  },
  setMuted(m) {
    $('mute').textContent = m ? 'Sound: off' : 'Sound: on';
  },
  showCine({ title, sub, tone, from, to }) {
    const c = $('cine');
    c.dataset.tone = tone;
    $('cine-title').textContent = title;
    $('cine-sub').textContent = sub;
    $('cine-to').textContent = to.toFixed(3);
    ui.cineBac(from);
    c.classList.remove('hidden');
    void c.offsetWidth;
    c.classList.add('on');
  },
  cineBac(v) {
    $('cine-bac').textContent = v.toFixed(3);
  },
  hideCine() {
    $('cine').classList.remove('on');
    $('cine').classList.add('hidden');
  },
};
let lastEnd = null;

const hud = new Hud();
const audio = new Audio();
const input = new Input();
input.attach(renderer.domElement);
const rig = new CameraRig(camera);
game = new Game({ scene, rig, hud, audio, input, world, drunkPass, afterPass, drinkPass, ui });

$('play-race').onclick = () => game.startRace();
$('play-sim').onclick = () => game.startSim();
$('ch-ride').onclick = () => game.end('ride');
$('ch-drive').onclick = () => game.startDrive({ from: 'stadium', bac: game.drunk.target });
$('end-race').onclick = () => game.startRace();
$('end-drive').onclick = () => game.startSim();
$('end-menu').onclick = toMenu;
$('pause-resume').onclick = () => game.togglePause();
$('pause-restart').onclick = () => {
  game.togglePause();
  game.driveFrom === 'sim' && game.mode !== 'race' && game.mode !== 'countdown' ? game.startSim() : game.startRace();
};
$('pause-menu').onclick = () => {
  game.togglePause();
  toMenu();
};
$('mute').onclick = () => {
  audio.setMuted(!audio.muted);
  ui.setMuted(audio.muted);
};
const qBtn = $('quality');
qBtn.textContent = `Graphics: ${high ? 'High' : 'Low'}`;
qBtn.onclick = () => {
  localStorage.setItem('dn-quality', high ? 'low' : 'high');
  location.reload();
};
function toMenu() {
  ui.hideAll();
  $('menu').classList.remove('hidden');
  game.startAttract();
  audio.silenceCar();
}

// ------------------------------------------------------------------ loop
let last = performance.now();
let fpsT = 0, frames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.update(dt);
  composer.render(dt);
  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    $('fps').textContent = `${frames} fps`;
    frames = 0;
    fpsT = 0;
  }
  requestAnimationFrame(frame);
}
// Compile every shader the first frame needs at once, in parallel on the GPU driver
// (KHR_parallel_shader_compile), while the menu is already up, rather than one at a
// time inside the first frame. Compiled as the composer draws: into a render target.
function precompile() {
  if (!renderer.compileAsync) return Promise.resolve();
  const passScene = new THREE.Scene();
  // Same attributes as the passes' full-screen triangle (no normals), so keys match.
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  for (const p of composer.passes) {
    if (p.isOutputPass) continue; // its defines are set on its first render
    for (const v of Object.values(p)) for (const m of [].concat(v)) if (m && m.isMaterial) passScene.add(new THREE.Mesh(quad, m));
  }
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(composer.renderTarget1);
  const done = Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(passScene, camera)]);
  renderer.setRenderTarget(prev);
  performance.mark('dn-compile-issued', { detail: renderer.info.programs.length });
  // While the driver compiles, send the textures to the GPU.
  const seen = new Set();
  scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) seen.add(v);
  });
  for (const t of seen) renderer.initTexture(t);
  performance.mark('dn-textures', { detail: seen.size });
  return done.catch(() => {});
}

// ?prof: time each post-processing pass on the first frames (load profiling only).
if (params.has('prof')) {
  for (const [i, p] of composer.passes.entries()) {
    const r = p.render.bind(p);
    p.render = (...a) => {
      const t0 = performance.now();
      r(...a);
      if (frames < 2) performance.measure(`dn-pass-${i}-${p.constructor.name}`, { start: t0, end: performance.now() });
    };
  }
}

performance.mark('dn-precompile');
(params.has('nopre') ? Promise.resolve() : precompile()).then(() => {
  performance.mark('dn-compiled');
  requestAnimationFrame((t) => {
    performance.mark('dn-first-raf');
    frame(t);
    // Load timing, read with performance.getEntriesByType('mark'); detail = shader programs compiled.
    performance.mark('dn-first-frame', { detail: renderer.info.programs.length });
    document.body.classList.add('ready');
    // Once the menu is on screen, build the speedway and get the city's cars and
    // shaders ready in the background.
    setTimeout(() => {
      for (const f of world.later) f();
      const dv = (game.drinkView = new DrinkView(scene.environment));
      dv.setAspect(window.innerWidth / window.innerHeight);
      drinkPass.scene = dv.scene;
      drinkPass.camera = dv.camera;
      game.prewarm(renderer, composer.renderTarget1);
    }, 250);
  });
});
if (import.meta.env.DEV) {
  window.__game = game;
  window.__renderer = renderer;
  // Step the simulation without waiting for animation frames (for automated checks).
  window.__tick = (frames, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) game.update(dt);
    composer.render(dt);
  };
}
