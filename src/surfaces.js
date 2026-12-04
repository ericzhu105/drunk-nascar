// Real surfaces: photo-scanned asphalt, pavement and brick from Poly Haven (CC0,
// see public/surfaces/CREDITS.txt), each a colour, a normal and a roughness map.
// They load before the city is built, so the road, pavement and wall painters in
// textures.js can draw on them. If one fails to load, that painter falls back to
// its drawn version.
import * as THREE from 'three';

const NAMES = ['asphalt', 'pavement', 'brick', 'oldbrick'];
const KINDS = ['col', 'nor', 'rough'];
const img = {};
let aniso = 8;

function load(src) {
  return new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

export async function loadSurfaces(maxAniso = 8) {
  aniso = maxAniso;
  const base = import.meta.env.BASE_URL + 'surfaces/';
  await Promise.all(NAMES.flatMap((n) => KINDS.map(async (k) => (img[n + '_' + k] = await load(`${base}${n}_${k}.jpg`)))));
}

// The loaded image, or null.
export const photo = (name, kind = 'col') => img[name + '_' + kind] || null;

// A tiling texture straight from a photo (normal and roughness are linear data).
export function photoTex(name, kind, rx = 1, ry = rx) {
  const i = photo(name, kind);
  if (!i) return null;
  const t = new THREE.Texture(i);
  t.colorSpace = kind === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// Tiles a photo over a canvas region at `pxPerTile` (x and y may differ), each tile
// mirrored at random so a crack or a stain doesn't repeat in a straight line.
export function tilePhoto(g, name, kind, x0, y0, w, h, pxX, pxY, r) {
  const i = photo(name, kind);
  if (!i) return false;
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  for (let y = y0; y < y0 + h; y += pxY)
    for (let x = x0; x < x0 + w; x += pxX) {
      const fx = r && r() < 0.5, fy = r && r() < 0.5;
      g.save();
      g.translate(x + (fx ? pxX : 0), y + (fy ? pxY : 0));
      g.scale(fx ? -1 : 1, fy ? -1 : 1);
      g.drawImage(i, 0, 0, pxX + 0.5, pxY + 0.5);
      g.restore();
    }
  g.restore();
  return true;
}
