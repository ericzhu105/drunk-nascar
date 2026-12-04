// Collects quads into one BufferGeometry (one draw call per material).
import * as THREE from 'three';

export class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.i = [];
  }
  quad(a, b, c, d, n, uv) {
    const k = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let j = 0; j < 4; j++) this.n.push(n[0], n[1], n[2]);
    for (const t of uv) this.u.push(t[0], t[1]);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  flat(x0, z0, x1, z1, y, uvFn) {
    const pts = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    this.quad(...pts.map(([x, z]) => [x, y, z]), [0, 1, 0], pts.map(([x, z]) => uvFn(x, z)));
  }
  // Downward-facing flat (soffits, ledge undersides).
  under(x0, z0, x1, z1, y, uvFn) {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    this.quad(...pts.map(([x, z]) => [x, y, z]), [0, -1, 0], pts.map(([x, z]) => uvFn(x, z)));
  }
  // Vertical quad; a -> b runs left to right seen from the outside.
  wall(ax, az, bx, bz, y0, y1, u0, u1, v0, v1) {
    const rx = bx - ax, rz = bz - az, l = Math.hypot(rx, rz);
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [-rz / l, 0, rx / l], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  box(x0, z0, x1, z1, y0, y1, tile = 3, top = true) {
    const h0 = y0 / tile, h1 = y1 / tile;
    const w = (x1 - x0) / tile, d = (z1 - z0) / tile;
    this.wall(x0, z1, x1, z1, y0, y1, 0, w, h0, h1);
    this.wall(x1, z0, x0, z0, y0, y1, 0, w, h0, h1);
    this.wall(x1, z1, x1, z0, y0, y1, 0, d, h0, h1);
    this.wall(x0, z0, x0, z1, y0, y1, 0, d, h0, h1);
    if (top) this.flat(x0, z0, x1, z1, y1, (x, z) => [x / tile, z / tile]);
  }
  get empty() {
    return this.i.length === 0;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
