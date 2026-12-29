// Where you can walk on a boat, worked out from the boat's own shape: every
// surface flat enough to stand on (decks, the cockpit sole, sunpads, seats,
// the roof of a cruise ship) and everything that is in the way at body height
// (consoles, windscreens, T-top legs, cabin walls). Made once per kind of
// boat, in the boat's own frame (bow along +x, y up), so it works for any
// boat in the game without a deck being drawn up for it by hand.

import * as THREE from 'three';

export const NO_DECK = -1e3;
const BAND = 0.2; // how tall each slice of "something solid here" is
const FLAT = 0.64; // the least a surface's normal points up or down for it to be a floor (about 50 degrees)
const MAPS = new Map();

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

// is this mesh (and everything it hangs off, up to root) shown?
function shown(o, root) {
  for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false;
  return true;
}

class DeckMap {
  constructor(root) {
    root.updateWorldMatrix(true, true);
    _inv.copy(root.matrixWorld).invert();
    // every triangle of the boat, in the boat's frame
    const tris = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.decal || !shown(o, root)) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      _m.multiplyMatrices(_inv, o.matrixWorld);
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i + 2 < n; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        _a.fromBufferAttribute(pos, ia).applyMatrix4(_m);
        _b.fromBufferAttribute(pos, ib).applyMatrix4(_m);
        _c.fromBufferAttribute(pos, ic).applyMatrix4(_m);
        tris.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z);
        for (const v of [_a, _b, _c]) {
          if (v.x < x0) x0 = v.x;
          if (v.x > x1) x1 = v.x;
          if (v.y < y0) y0 = v.y;
          if (v.y > y1) y1 = v.y;
          if (v.z < z0) z0 = v.z;
          if (v.z > z1) z1 = v.z;
        }
      }
    });
    // (nothing under the water matters: nobody walks on the keel)
    y0 = Math.max(y0, -1.2);
    const c = (this.c = Math.min(0.5, Math.max(0.1, (x1 - x0) / 130)));
    this.x0 = x0 - c;
    this.z0 = z0 - c;
    this.y0 = y0;
    const nx = (this.nx = Math.max(1, Math.ceil((x1 - x0) / c) + 2));
    const nz = (this.nz = Math.max(1, Math.ceil((z1 - z0) / c) + 2));
    const nb = (this.nb = Math.max(1, Math.ceil((y1 - y0) / BAND) + 1));
    const tops = new Array(nx * nz);
    const solid = (this.solid = new Uint8Array(nx * nz * nb));
    const tol = c > 0.3 ? 0.3 : 0.1;
    const s = c * 0.5;
    for (let t = 0; t < tris.length; t += 9) {
      const ax = tris[t], ay = tris[t + 1], az = tris[t + 2];
      const ux = tris[t + 3] - ax, uy = tris[t + 4] - ay, uz = tris[t + 5] - az;
      const vx = tris[t + 6] - ax, vy = tris[t + 7] - ay, vz = tris[t + 8] - az;
      const nxn = uy * vz - uz * vy, nyn = uz * vx - ux * vz, nzn = ux * vy - uy * vx;
      const nl = Math.hypot(nxn, nyn, nzn);
      if (nl < 1e-9) continue;
      const flat = Math.abs(nyn) / nl > FLAT;
      const n1 = Math.min(1200, Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / s)));
      const n2 = Math.min(1200, Math.max(1, Math.ceil(Math.hypot(vx, vy, vz) / s)));
      // (points spread over the triangle, about half a cell apart; a small
      // one: its middle)
      const one = n1 === 1 && n2 === 1;
      for (let i = 0; i < n1; i++) {
        const u = one ? 1 / 3 : (i + 0.5) / n1;
        for (let j = 0; j < n2; j++) {
          const v = one ? 1 / 3 : (j + 0.5) / n2;
          if (u + v > 1.0001) continue;
          const x = ax + ux * u + vx * v, y = ay + uy * u + vy * v, z = az + uz * u + vz * v;
          if (y < y0) continue;
          const ci = Math.floor((z - this.z0) / c) * nx + Math.floor((x - this.x0) / c);
          const bi = Math.min(nb - 1, Math.floor((y - y0) / BAND));
          const si = ci * nb + bi;
          if (solid[si] < 255) solid[si]++;
          if (!flat) continue;
          const L = tops[ci] || (tops[ci] = []);
          let hit = false;
          for (let q = 0; q < L.length; q++) {
            if (Math.abs(L[q] - y) <= tol) {
              if (y > L[q]) L[q] = y;
              hit = true;
              break;
            }
          }
          if (!hit) L.push(y);
        }
      }
    }
    // a floor has to be a floor: the top of a rail, a tube or a cleat is too
    // thin to stand on (a floor's neighbours are floor too)
    const near = c > 0.3 ? 0.45 : 0.25;
    const keep = new Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const L = tops[j * nx + i];
      if (!L) continue;
      let out = null;
      for (const h of L) {
        let n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          const M = tops[jj * nx + ii];
          if (M && M.some((m) => Math.abs(m - h) <= near)) n++;
        }
        if (n >= 3) (out || (out = [])).push(h);
      }
      if (out) keep[j * nx + i] = out.sort((p, q) => p - q);
    }
    this.tops = keep;
  }

  cell(x, z) {
    const i = Math.floor((x - this.x0) / this.c), j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  // the floor under (x, z): the highest one at or below y (NO_DECK: none)
  top(x, z, y) {
    const ci = this.cell(x, z);
    const L = ci < 0 ? null : this.tops[ci];
    if (!L) return NO_DECK;
    for (let q = L.length - 1; q >= 0; q--) if (L[q] <= y) return L[q];
    return NO_DECK;
  }

  // is something solid at (x, z) between the heights ya and yb?
  wall(x, z, ya, yb) {
    const ci = this.cell(x, z);
    if (ci < 0) return false;
    const b0 = Math.max(0, Math.floor((ya - this.y0) / BAND)), b1 = Math.min(this.nb - 1, Math.floor((yb - this.y0) / BAND));
    for (let b = b0; b <= b1; b++) if (this.solid[ci * this.nb + b] >= 2) return true;
    return false;
  }

  // where somebody coming aboard near (x, z) is put: the nearest floor no
  // higher than maxY with room to stand up on it (and of two about as near,
  // the higher: the deck sooner than the swim step under it)
  // (it has to be a patch of floor at least a couple of paces across, with
  // nothing in the way all round: the cockpit or a deck, not the top of the
  // gunwale or a seat. If the boat has no such place, any floor will do)
  spot(x, z, maxY) {
    const c = this.c, nx = this.nx;
    const R = Math.max(1, Math.round(0.32 / c));
    const flat = (i, j, h) => {
      const L = i < 0 || j < 0 || i >= nx || j >= this.nz ? null : this.tops[j * nx + i];
      if (!L) return false;
      for (let q = 0; q < L.length; q++) if (Math.abs(L[q] - h) <= 0.22) return true;
      return false;
    };
    for (const roomy of [true, false]) {
      let best = null, bc = 1e9;
      for (let j = 0; j < this.nz; j++) for (let i = 0; i < nx; i++) {
        const L = this.tops[j * nx + i];
        if (!L) continue;
        const cx = this.x0 + (i + 0.5) * c, cz = this.z0 + (j + 0.5) * c;
        const d = Math.hypot(cx - x, cz - z);
        look: for (let q = L.length - 1; q >= 0; q--) {
          const h = L[q];
          if (h > maxY) continue;
          const cost = d - 0.3 * h;
          if (cost >= bc) continue;
          // (room to stand: nothing solid from the knees to over the head)
          if (this.wall(cx, cz, h + 0.45, h + 1.75)) continue;
          if (roomy) {
            for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
              if (!flat(i + di, j + dj, h) || this.wall(cx + di * c, cz + dj * c, h + 0.6, h + 1.6)) continue look;
            }
          }
          bc = cost;
          best = { x: cx, y: h, z: cz };
        }
      }
      if (best) return best;
    }
    return null;
  }

  // Somewhere to sit down near (x, z), for somebody standing at height y: the
  // top of something knee to hip high (a seat, a bench, a thwart, the edge of
  // a sunpad) with room to sit up on it, next to a lower floor for the feet.
  // skip(x, z): true where a seat is taken or not for sitting on (the helm).
  // -> { x, y, z: where you sit (on the cushion), ax, az: which way you face
  // (out over your feet), drop: how far down the floor is, sx, sy, sz: where
  // you stand when you get up } or null
  seat(x, z, y, skip, reach = 1.2) {
    const c = this.c;
    if (c > 0.2) return null; // (a ship: too coarse a map to tell a seat from a step)
    const nx = this.nx, nz = this.nz;
    const R = Math.ceil(reach / c), E = Math.round(0.45 / c);
    const i0 = Math.floor((x - this.x0) / c), j0 = Math.floor((z - this.z0) / c);
    const surf = (i, j, h) => {
      if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
      const L = this.tops[j * nx + i];
      if (!L) return false;
      for (let q = 0; q < L.length; q++) if (Math.abs(L[q] - h) <= 0.07) return true;
      return false;
    };
    let best = null, bs = 1e9;
    for (let j = Math.max(1, j0 - R); j <= Math.min(nz - 2, j0 + R); j++) for (let i = Math.max(1, i0 - R); i <= Math.min(nx - 2, i0 + R); i++) {
      const L = this.tops[j * nx + i];
      if (!L) continue;
      const cx = this.x0 + (i + 0.5) * c, cz = this.z0 + (j + 0.5) * c;
      const d = Math.hypot(cx - x, cz - z);
      if (d > reach) continue;
      for (let q = 0; q < L.length; q++) {
        const h = L[q];
        // (from the floor beside it, or stood on it already)
        const on = Math.abs(h - y) <= 0.12;
        if (!on && (h < y + 0.25 || h > y + 0.78)) continue;
        // a patch of cushion to sit on, and nothing over it
        let n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (surf(i + di, j + dj, h)) n++;
        if (n < 6 || this.wall(cx, cz, h + 0.3, h + 1.05)) continue;
        for (let a = 0; a < 4; a++) {
          const ax = a === 0 ? 1 : a === 1 ? -1 : 0, az = a === 2 ? 1 : a === 3 ? -1 : 0;
          // (the cushion's edge that way: about a thigh's length off, no more)
          let e = 0;
          while (e <= E && surf(i + ax * (e + 1), j + az * (e + 1), h)) e++;
          const edge = (e + 0.5) * c;
          if (edge < 0.15 || edge > 0.38) continue;
          // the floor your feet go on, a shin's length out from the edge
          const fx = cx + ax * (edge + 0.28), fz = cz + az * (edge + 0.28);
          const f = this.top(fx, fz, h - 0.2);
          if (f === NO_DECK || h - f < 0.25 || h - f > 0.8) continue;
          if (!on && Math.abs(f - y) > 0.3) continue;
          // (legroom, and room to stand up there afterwards)
          if (this.wall(fx, fz, f + 0.25, f + 0.75) || this.wall(cx + ax * (edge + 0.1), cz + az * (edge + 0.1), h + 0.1, h + 0.5)) continue;
          if (skip && skip(cx, cz)) continue;
          // (the nearest, and sooner one that faces you than one you'd have
          // to climb over the back of)
          const toward = d > 0.05 ? ((x - cx) * ax + (z - cz) * az) / d : 1;
          const score = d + 0.45 * (1 - toward) + Math.abs(edge - 0.25);
          if (score < bs) {
            bs = score;
            best = { x: cx, y: h, z: cz, ax, az, drop: h - f, sx: fx, sy: f, sz: fz };
          }
        }
      }
    }
    return best;
  }

  // (test only) the deck from above, a character a cell: how high the top
  // floor no higher than maxY is (0-9 from the lowest to the highest, '.' no
  // floor), '#' where something is in the way at body height over it
  dump(maxY = 1e9, step = 1) {
    let lo = 1e9, hi = -1e9;
    for (const L of this.tops) if (L) for (const h of L) if (h <= maxY) {
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    const rows = [];
    for (let j = 0; j < this.nz; j += step) {
      let s = '';
      for (let i = 0; i < this.nx; i += step) {
        const L = this.tops[j * this.nx + i];
        let h = null;
        if (L) for (let q = L.length - 1; q >= 0; q--) if (L[q] <= maxY) {
          h = L[q];
          break;
        }
        const x = this.x0 + (i + 0.5) * this.c, z = this.z0 + (j + 0.5) * this.c;
        s += h === null ? '.' : this.wall(x, z, h + 0.62, h + 1.25) ? '#' : String(Math.min(9, Math.floor(((h - lo) / Math.max(0.01, hi - lo)) * 10)));
      }
      rows.push(s);
    }
    return { lo, hi, c: this.c, rows };
  }
}

// the deck map for this kind of boat (root: the boat's model group, in the
// pose it was built in)
export function deckMapFor(spec, root) {
  let m = MAPS.get(spec.id);
  if (!m) {
    m = new DeckMap(root);
    MAPS.set(spec.id, m);
  }
  return m;
}
