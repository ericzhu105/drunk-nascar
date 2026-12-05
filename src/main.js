import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld } from './world.js';
import { setAnisotropy } from './textures.js';
import { loadSurfaces } from './surfaces.js';
import { DrunkShader } from './drunk.js';
import { CameraRig } from './cameraRig.js';
import { Hud } from './hud.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { DrinkView } from './drinkView.js';
import { tod } from './timeOfDay.js';
import { cleanName } from './board.js';
import { TouchControls, isTouchDevice } from './touch.js';

const params = new URLSearchParams(location.search);
// Phones and tablets start on low graphics (no shadows or bloom, one pixel per CSS
// pixel): they run hot and the screen is small. Graphics in the menu switches.
const touchy = isTouchDevice();
if (touchy) document.body.classList.add('touch');
const quality = localStorage.getItem('dn-quality') || (params.get('q') === 'low' || params.get('q') === 'high' ? params.get('q') : touchy ? 'low' : 'high');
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
// The real asphalt, pavement and brick photos (about 3 MB) first: the city is
// painted on them.
await loadSurfaces(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
performance.mark('dn-surfaces');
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
tod(bloom, 'strength', 0.42, 0.14); // morning daylight is all over the threshold
tod(bloom, 'threshold', 0.95, 1.6);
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
    $('lb-menu').classList.add('hidden');
    $('controls').classList.add('hidden');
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
    // The first-day-of-school photo (firstDay.js), developing as the flash fades.
    const ph = $('end-photo');
    ph.classList.toggle('hidden', !d.photo);
    if (d.photo) {
      $('end-photo-img').src = d.photo;
      for (const el of [ph, e]) el.style.animation = 'none';
      void ph.offsetWidth;
      for (const el of [ph, e]) el.style.animation = '';
    }
    e.classList.toggle('snap', !!d.photo);
    $('name-entry').classList.add('hidden');
    const school = d.from === 'sim';
    e.querySelector('.card').classList.toggle('wide', school);
    $('end-lb').classList.toggle('hidden', !school);
    e.classList.remove('hidden');
    game.hud.show(false);
    lastEnd = d;
    if (school) endBoard(d);
  },
  showPause(on) {
    $('pause').classList.toggle('hidden', !on);
  },
  setMuted(m) {
    const b = $('mute');
    b.querySelector('b').textContent = m ? 'Off' : 'On';
    b.classList.toggle('off', m);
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

// ------------------------------------------------------------------ leaderboard
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function drawBoard(el, top, { me = null, note = '' } = {}) {
  const b = game.board;
  let html = '<h3>Leaderboard<small>School run · top 10</small></h3>';
  if (!top) html += `<div class="empty">${esc(b.down || 'Loading…')}</div>`;
  else if (!top.length) html += '<div class="empty">No one yet. Get the kids to school and the first name is yours.</div>';
  else html += '<ol>' + top.map((r, i) => `<li class="${me && r.id === me ? 'me' : ''}"><i>${String(i + 1).padStart(2, '0')}</i><span>${esc(r.name)}</span><b>${r.score.toLocaleString()}</b></li>`).join('') + '</ol>';
  if (note) html += `<div class="note2">${esc(note)}</div>`;
  el.innerHTML = html;
}
async function endBoard(d) {
  const el = $('end-lb'), b = game.board;
  drawBoard(el, null);
  const top = await b.fetchTop();
  if (lastEnd !== d) return;
  if (!d.run) return drawBoard(el, top, { note: 'Only drop-offs make the board.' });
  const score = d.run.score;
  if (!top) return drawBoard(el, top);
  if (!b.qualifies(score)) {
    const need = top[top.length - 1].score;
    return drawBoard(el, top, { note: `${score.toLocaleString()} points. The board starts at ${(need + 1).toLocaleString()}.` });
  }
  if (!b.canSubmit) return drawBoard(el, top, { note: 'This run could not be checked by the server, so it cannot go on the board.' });
  drawBoard(el, top, { note: `${score.toLocaleString()} points makes the top 10.` });
  $('name-entry').classList.remove('hidden');
  $('name-err').textContent = '';
  const input = $('name-input');
  input.value = b.lastName;
  setTimeout(() => input.focus(), 50);
  $('name-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const name = cleanName(input.value);
    if (name.length < 2) return ($('name-err').textContent = 'At least 2 characters.');
    $('name-go').disabled = true;
    $('name-err').textContent = '';
    try {
      const out = await b.submit(name, d.run);
      $('name-entry').classList.add('hidden');
      drawBoard(el, out.board, { me: out.id, note: out.rank ? `You're #${out.rank} with ${out.score.toLocaleString()} points.` : `Scored ${out.score.toLocaleString()} points.` });
    } catch (err) {
      $('name-err').textContent = err.message;
    } finally {
      $('name-go').disabled = false;
    }
  };
}
async function menuBoard() {
  const el = $('lb-menu');
  el.classList.remove('hidden');
  drawBoard(el, game.board.top);
  drawBoard(el, await game.board.fetchTop());
}

const hud = new Hud();
const audio = new Audio();
const input = new Input();
input.attach(renderer.domElement);
const rig = new CameraRig(camera);
game = new Game({ scene, rig, hud, audio, input, world, drunkPass, afterPass, drinkPass, ui });
const touch = new TouchControls(input, game);

// On a phone, starting a run also goes full screen and sideways where it can.
const play = () => {
  touch.fullscreen();
  game.startSim();
};
$('play-sim').onclick = play;
$('ch-ride').onclick = () => game.end('ride');
$('ch-drive').onclick = () => game.startDrive({ from: 'stadium', bac: game.drunk.target });
$('end-drive').onclick = play;
$('end-menu').onclick = toMenu;
$('pause-resume').onclick = () => game.togglePause();
$('pause-restart').onclick = () => {
  game.togglePause();
  play();
};
$('pause-menu').onclick = () => {
  game.togglePause();
  toMenu();
};
menuBoard();
$('mute').onclick = () => {
  audio.setMuted(!audio.muted);
  ui.setMuted(audio.muted);
};
const qBtn = $('quality');
qBtn.querySelector('b').textContent = high ? 'High' : 'Low';
qBtn.onclick = () => {
  localStorage.setItem('dn-quality', high ? 'low' : 'high');
  location.reload();
};
// ------------------------------------------------------------------ title screen
// Hover or the arrow keys pick an item (the amber bar) and show its line underneath;
// Enter plays it. Controls open in a sheet over the menu.
const items = [...document.querySelectorAll('#menu .mi')];
const pick = (b) => {
  for (const x of items) x.classList.toggle('on', x === b);
  $('m-desc').textContent = b.dataset.desc;
};
for (const b of items) {
  b.addEventListener('mouseenter', () => pick(b));
  b.addEventListener('focus', () => pick(b));
}
pick(items[0]);
const controlsOpen = () => !$('controls').classList.contains('hidden');
function showControls(on) {
  $('controls').classList.toggle('hidden', !on);
  if (on) $('controls-close').focus();
  else $('show-controls').focus();
}
$('show-controls').onclick = () => showControls(true);
$('controls-close').onclick = () => showControls(false);
$('controls').addEventListener('click', (e) => e.target === $('controls') && showControls(false));
window.addEventListener('keydown', (e) => {
  if ($('menu').classList.contains('hidden')) return;
  if (controlsOpen()) {
    if (e.key === 'Escape') showControls(false);
    return;
  }
  const i = items.findIndex((x) => x.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  } else if (e.key === 'Enter' && !items.includes(document.activeElement)) {
    e.preventDefault();
    items[Math.max(0, i)].click();
  }
});

function toMenu() {
  ui.hideAll();
  $('menu').classList.remove('hidden');
  menuBoard();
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
  game.beforeRender(renderer);
  composer.render(dt);
  game.afterRender(renderer);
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
  window.__people = () => import('./realPeople.js');
  window.__renderer = renderer;
  // Step the simulation without waiting for animation frames (for automated checks).
  window.__tick = (frames, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) game.update(dt);
    composer.render(dt);
  };
}
