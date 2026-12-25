// The people: a sculpted body in a spray jacket, an inflatable life vest,
// boardshorts and a cap. Every shape is worked out in code from smooth solids
// (a rib cage, a jaw, a calf...), once, the first time it is needed, and
// shared by every rider on the map: only the colours and prints are your own.
//
// It is sculpted in one rest pose (half way between standing and riding) and
// bends on a small skeleton: rider.js poses the hips, chest, head, hands and
// feet as ever, and pose() here works out the bones between them.

import * as THREE from 'three';

// ------------------------------------------------------------------ numbers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hyp = Math.hypot;
// smooth union and smooth cut
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);
// distance to an ellipsoid (near enough) and to a tapered capsule
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz;
  const k0 = Math.sqrt(a * a + b * b + c * c);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
  return (k0 * (k0 - 1)) / k1;
};
const cap = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const px = x - ax, py = y - ay, pz = z - az;
  const t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t);
};
// smooth 3D noise, -1..1
const hsh = (i, j, k) => {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = lerp(lerp(hsh(i, j, k), hsh(i + 1, j, k), u), lerp(hsh(i, j + 1, k), hsh(i + 1, j + 1, k), u), v);
  const b = lerp(lerp(hsh(i, j, k + 1), hsh(i + 1, j, k + 1), u), lerp(hsh(i, j + 1, k + 1), hsh(i + 1, j + 1, k + 1), u), v);
  return lerp(a, b, w);
}
const norm = (v) => {
  const l = hyp(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];

// how fine the shapes are: 1, or less on phones and light graphics (set
// before the first rider is made)
let DETAIL = 1;
export function setRiderDetail(k) {
  DETAIL = k;
}
const N = (n) => Math.max(4, Math.round((n * DETAIL) / 2) * 2);

// ------------------------------------------------------------------ the rest pose
// (the hips at the origin, +X forward, +Y up, +Z the right hand side; the
// right side only: the left is its mirror image)
const LEN = { upper: 0.31, fore: 0.29, thigh: 0.45, shin: 0.45 };
const SH = [0, 0.455, 0.188];
const D_UP = norm([0.46, -0.76, 0.46]);
const D_FO = norm([0.86, -0.48, 0.12]);
const EL = along(SH, D_UP, LEN.upper);
const WR = along(EL, D_FO, LEN.fore);
const H_ARM = norm(cross(D_UP, D_FO));
const HJ = [0, -0.02, 0.11];
const D_TH = norm([0.66, -0.74, 0.13]);
const D_SN = norm([-0.14, -0.99, 0.02]);
const KN = along(HJ, D_TH, LEN.thigh);
const AN = along(KN, D_SN, LEN.shin);
const H_LEG = norm(cross(D_TH, D_SN));
// (the head's own frame starts here)
const HEAD = [0.015, 0.63, 0];

// bones: pelvis, spine, chest, head, then for each side the upper arm (as it
// swings from the shoulder, and as the elbow turns it), the elbow, the
// forearm, and the same down the leg
const PEL = 0, SPI = 1, CHE = 2, HED = 3;
const ARM0 = 4, LEG0 = 8; // left; the right side is 8 on
const BONES = 20;
const REST = [[0, 0, 0], [0, 0, 0], [0, 0, 0], HEAD];
for (const sg of [-1, 1]) for (const p of [SH, EL, EL, EL, HJ, KN, KN, KN]) REST.push([p[0], p[1], sg * p[2]]);

// ------------------------------------------------------------------ meshes
// Vertices gathered here, then packed into one geometry.
const A0 = [0, 0, 0], A1 = [0, 0, 0], B0 = [0, 0, 0], B1 = [0, 0, 0];
class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.si = [];
    this.sw = [];
    this.ix = [];
    this.skin = false;
  }

  get count() {
    return this.p.length / 3;
  }

  // a grid of (nu x nv) cells. at(u, v, out): a point; closed: u wraps round.
  // o: { uv(u, v, p) -> [s, t], weight(p, u, v) -> [[bone, w]...], shade(p, n, u, v)
  // -> brightness (or [r, g, b]), flip, keep(u, v) -> bool, us, vs: lists of
  // the grid's own u and v, fine: shade it by the shape itself, not the flats
  // between the points (all but this many rows at each end), on: it carries on
  // past [the first row, the last] in another piece }
  grid(nu, nv, at, o = {}) {
    const closed = o.closed !== false;
    const cols = closed ? nu : nu + 1;
    const P = new Float32Array(cols * (nv + 1) * 3);
    const q = [0, 0, 0];
    const U = (i) => (o.us ? o.us(i / nu) : i / nu), V = (j) => (o.vs ? o.vs(j / nv) : j / nv);
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      at(U(i), V(j), q);
      P.set(q, (j * cols + i) * 3);
    }
    // normals across the grid (and round the join)
    const base = this.count;
    const sg = o.flip ? -1 : 1;
    const full = closed ? cols + 1 : cols;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < full; i++) {
      const ii = closed ? i % cols : i;
      const a = (j * cols + ii) * 3;
      let i0 = ii - 1, i1 = ii + 1;
      if (closed) {
        i0 = (i0 + cols) % cols;
        i1 %= cols;
      } else {
        i0 = Math.max(i0, 0);
        i1 = Math.min(i1, cols - 1);
      }
      const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, nv);
      let nx = 0, ny = 0, nz = 0;
      // (at a pole the row is one point: take the next row's)
      for (const jj of [j, j === 0 ? 1 : j === nv ? nv - 1 : j]) {
        const A = (jj * cols + i0) * 3, B = (jj * cols + i1) * 3, C = (j0 * cols + ii) * 3, D = (j1 * cols + ii) * 3;
        const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2];
        const vx = P[D] - P[C], vy = P[D + 1] - P[C + 1], vz = P[D + 2] - P[C + 2];
        nx = uy * vz - uz * vy;
        ny = uz * vx - ux * vz;
        nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz > 1e-14) break;
      }
      const l = (hyp(nx, ny, nz) || 1) * sg;
      const pt = [P[a], P[a + 1], P[a + 2]];
      let nn = [nx / l, ny / l, nz / l];
      const u = closed && i === cols ? 1 : U(i), v = V(j);
      if (o.fine !== undefined && ((j >= o.fine && j > 0) || (o.on && o.on[0])) && ((j <= nv - o.fine && j < nv) || (o.on && o.on[1]))) {
        if (closed && i === cols) nn = this.n.slice((base + j * full) * 3, (base + j * full) * 3 + 3);
        else {
          const du = (U(ii + 1) - U(ii)) * 0.3, dv = (V(j + 1) - V(j)) * 0.3;
          at(u - du, v, A0);
          at(u + du, v, A1);
          at(u, v - dv, B0);
          at(u, v + dv, B1);
          const c = norm(cross([A1[0] - A0[0], A1[1] - A0[1], A1[2] - A0[2]], [B1[0] - B0[0], B1[1] - B0[1], B1[2] - B0[2]]));
          const k = dot(c, nn) * sg;
          if (k > 0.3) nn = norm([c[0] * sg + nn[0] * 0.25, c[1] * sg + nn[1] * 0.25, c[2] * sg + nn[2] * 0.25]);
        }
      }
      this.push(pt, nn, o.uv ? o.uv(u, v, pt, nn) : [u, v], o.weight ? o.weight(pt, u, v) : null, o.shade ? o.shade(pt, nn, u, v) : 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (o.keep && !o.keep((i + 0.5) / nu, (j + 0.5) / nv)) continue;
      const a = base + j * full + i, b = a + 1, c = a + full, d = c + 1;
      if (o.flip) this.ix.push(a, c, b, b, c, d);
      else this.ix.push(a, b, c, b, d, c);
    }
    return this;
  }

  push(p, n, uv, w, c) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    if (typeof c === 'number') this.c.push(c, c, c);
    else this.c.push(c[0], c[1], c[2]);
    const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
    if (w) {
      this.skin = true;
      w.sort((a, b) => b[1] - a[1]);
      let t = 0;
      for (let k = 0; k < 4 && k < w.length; k++) if (w[k][1] > 0.004) t += w[k][1];
      for (let k = 0; k < 4 && k < w.length; k++) if (w[k][1] > 0.004) {
        si[k] = w[k][0];
        sw[k] = w[k][1] / t;
      }
    }
    this.si.push(...si);
    this.sw.push(...sw);
  }

  // the same again on the left
  mirror(from = 0, fromIx = 0) {
    const n = this.count, ni = this.ix.length;
    for (let i = from; i < n; i++) {
      this.p.push(this.p[i * 3], this.p[i * 3 + 1], -this.p[i * 3 + 2]);
      this.n.push(this.n[i * 3], this.n[i * 3 + 1], -this.n[i * 3 + 2]);
      this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]);
      this.c.push(this.c[i * 3], this.c[i * 3 + 1], this.c[i * 3 + 2]);
      for (let k = 0; k < 4; k++) {
        const b = this.si[i * 4 + k];
        this.si.push(b < 4 ? b : b < 12 ? b + 8 : b - 8);
        this.sw.push(this.sw[i * 4 + k]);
      }
    }
    for (let k = fromIx; k < ni; k += 3) this.ix.push(this.ix[k] + n - from, this.ix[k + 2] + n - from, this.ix[k + 1] + n - from);
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.skin) {
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.ix);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), this.skin ? 1.7 : 0.6);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    g.userData.shared = true; // (every rider's: never thrown away with one of them)
    return g;
  }
}

// out from o along d to the surface of f (from inside it), rmax at most
function trace(f, ox, oy, oz, dx, dy, dz, rmax) {
  let t = 0;
  for (let i = 0; i < 28; i++) {
    const d = f(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d > -0.00025) break;
    t += -d * 0.92;
    if (t >= rmax) return rmax;
  }
  return t;
}
// in from outside to the outermost surface
function traceIn(f, ox, oy, oz, dx, dy, dz, rmax) {
  let t = rmax;
  for (let i = 0; i < 40; i++) {
    const d = f(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d < 0.0003) break;
    t -= d * 0.9;
    if (t <= 0) return 0;
  }
  return t;
}
const E = 0.0012;
function grad(f, p) {
  const [x, y, z] = p;
  return norm([f(x + E, y, z) - f(x - E, y, z), f(x, y + E, z) - f(x, y - E, z), f(x, y, z + E) - f(x, y, z - E)]);
}
// slide a point onto the surface of f (off: this far above it)
function snap(f, p, off = 0, it = 4) {
  for (let i = 0; i < it; i++) {
    const d = f(p[0], p[1], p[2]) - off;
    if (Math.abs(d) < 0.0003) break;
    const g = grad(f, p);
    p[0] -= g[0] * d;
    p[1] -= g[1] * d;
    p[2] -= g[2] * d;
  }
  return p;
}

// ------------------------------------------------------------------ the body
// what shades what: the whole body, roughly (for soft shadows in the creases)
function bodyAll(x, y, z) {
  z = Math.abs(z);
  let d = Math.min(ell(x, y, z, -0.005, 0.28, 0, 0.13, 0.24, 0.17), ell(x, y, z, 0, 0.02, 0, 0.125, 0.13, 0.165));
  d = Math.min(d, cap(x, y, z, SH[0], SH[1], SH[2], EL[0], EL[1], EL[2], 0.062, 0.052), cap(x, y, z, EL[0], EL[1], EL[2], WR[0], WR[1], WR[2], 0.052, 0.036));
  d = Math.min(d, cap(x, y, z, HJ[0], HJ[1], HJ[2], KN[0], KN[1], KN[2], 0.09, 0.06), cap(x, y, z, KN[0], KN[1], KN[2], AN[0], AN[1], AN[2], 0.056, 0.036));
  d = Math.min(d, ell(x, y, z, 0.01, 0.725, 0, 0.1, 0.12, 0.078), cap(x, y, z, -0.012, 0.48, 0, 0, 0.62, 0, 0.066, 0.055));
  return d;
}
function ao(p, n, k = 1) {
  let o = 0, w = 1;
  for (const h of [0.02, 0.045, 0.08, 0.13]) {
    const d = bodyAll(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h);
    o += Math.max(0, h - d) * w;
    w *= 0.7;
  }
  return clamp(1 - o * 4.2 * k, 0.32, 1);
}

// which bones move a point of the trunk
// (pull: how much of the arm's pull it feels. The vest hangs from the neck)
function trunkW(p, pull = 1) {
  const sg = p[2] >= 0 ? 1 : -1, az = Math.abs(p[2]);
  const arm = ss(-0.06, 0.062, (p[0] - SH[0]) * D_UP[0] + (p[1] - SH[1]) * D_UP[1] + (az - SH[2]) * D_UP[2]) * ss(0.085, 0.168, az) * ss(0.27, 0.4, p[1]) * pull;
  const w = [];
  const A0 = sg > 0 ? ARM0 + 8 : ARM0;
  if (arm > 0) w.push([A0, arm]);
  let leg = 0;
  if (p[1] < 0.12) {
    leg = ss(-0.055, 0.1, (p[0] - HJ[0]) * D_TH[0] + (p[1] - HJ[1]) * D_TH[1] + (az - HJ[2]) * D_TH[2]);
    const r = ss(-0.035, 0.035, p[2]);
    if (leg > 0) w.push([LEG0 + 8, leg * r], [LEG0, leg * (1 - r)]);
  }
  const left = Math.max(0, 1 - arm - leg);
  const wp = 1 - ss(-0.02, 0.13, p[1]), wc = ss(0.08, 0.25, p[1]);
  w.push([PEL, wp * left], [CHE, wc * left], [SPI, Math.max(0, 1 - wp - wc) * left]);
  return w;
}
// ... of the right arm, s metres down it, and the right leg
function armW(p, s) {
  if (s < 0.07) return trunkW(p);
  const B = ss(0.07, 0.25, s), e = ss(0.255, 0.31, s), f = ss(0.31, 0.365, s), a = ARM0 + 8;
  return [[a, 1 - B], [a + 1, B * (1 - e)], [a + 2, e * (1 - f)], [a + 3, f]];
}
function legW(p, s) {
  if (s < 0.13) return trunkW(p);
  const B = ss(0.13, 0.38, s), e = ss(0.375, 0.45, s), f = ss(0.45, 0.525, s), a = LEG0 + 8;
  return [[a, 1 - B], [a + 1, B * (1 - e)], [a + 2, e * (1 - f)], [a + 3, f]];
}

// the middle line of a limb: root, joint, end, rounded at the joint. Fills
// { p, t (which way it runs), i (the inside of the bend) } at s metres.
function limb(R, d1, d2, h, L1, bl) {
  const J = along(R, d1, L1);
  const a = along(J, d1, -bl), c = along(J, d2, bl);
  return (s, o) => {
    if (s <= L1 - bl) {
      o.p = along(R, d1, s);
      o.t = d1;
    } else if (s >= L1 + bl) {
      o.p = along(J, d2, s - L1);
      o.t = d2;
    } else {
      const u = (s - (L1 - bl)) / (2 * bl), v = 1 - u;
      o.p = [0, 1, 2].map((k) => v * v * a[k] + 2 * u * v * J[k] + u * u * c[k]);
      o.t = norm([0, 1, 2].map((k) => v * d1[k] + u * d2[k]));
    }
    o.i = cross(h, o.t);
    return o;
  };
}
const armLine = limb(SH, D_UP, D_FO, H_ARM, LEN.upper, 0.06);
const legLine = limb(HJ, D_TH, D_SN, H_LEG, LEN.thigh, 0.075);

// ------------------------------------------------------------------ the jacket
// the trunk under cloth: rib cage, shoulders, belly and hips, and the start
// of the arms
function trunk(x, y, z) {
  const az = Math.abs(z);
  let d = ell(x, y, az, -0.008, 0.3, 0, 0.128, 0.21, 0.168);
  d = smin(d, ell(x, y, az, 0.03, 0.375, 0.06, 0.088, 0.075, 0.082), 0.05); // the chest
  d = smin(d, ell(x, y, az, -0.062, 0.4, 0.075, 0.056, 0.1, 0.07), 0.05); // shoulder blades
  d = smin(d, cap(x, y, az, -0.012, 0.44, 0, -0.008, 0.435, 0.145, 0.078, 0.062), 0.06);
  d = smin(d, cap(x, y, az, -0.026, 0.53, 0.028, -0.014, 0.462, 0.15, 0.047, 0.044), 0.05);
  d = smin(d, ell(x, y, az, 0.006, 0.12, 0, 0.122, 0.15, 0.15), 0.08);
  d = smin(d, ell(x, y, az, -0.006, 0.0, 0, 0.13, 0.11, 0.171), 0.06);
  return d;
}
const armC = (x, y, az) => {
  let d = cap(x, y, az, SH[0], SH[1], SH[2], EL[0], EL[1], EL[2], 0.056, 0.05);
  d = smin(d, ell(x, y, az, SH[0] + 0.004, SH[1] - 0.024, SH[2] + 0.012, 0.06, 0.06, 0.052), 0.04);
  return smin(d, cap(x, y, az, EL[0], EL[1], EL[2], WR[0], WR[1], WR[2], 0.053, 0.037), 0.03);
};
const jacketAll = (x, y, z) => smin(trunk(x, y, z), armC(x, y, Math.abs(z)), 0.055);
// (the trunk's own piece: just the top of the arm)
const ST = along(SH, D_UP, 0.05);
const jacketTrunk = (x, y, z) => {
  const az = Math.abs(z);
  const a = smin(cap(x, y, az, SH[0], SH[1], SH[2], ST[0], ST[1], ST[2], 0.056, 0.0555), ell(x, y, az, SH[0] + 0.004, SH[1] - 0.024, SH[2] + 0.012, 0.06, 0.06, 0.052), 0.04);
  return smin(trunk(x, y, z), a, 0.055);
};

// how the trunk is mapped: a = round it from the front (0) to the right, v up
// it, 0 at the hem and 1 at the collar
const HEM = 0.03;
const BELT = 0.158;
function trunkRay(a, v, o) {
  const c = Math.cos(a), s = Math.sin(a);
  if (v < 0.6) {
    // (straight out, up to the chest)
    o.o = [-0.004, lerp(HEM + 0.018 * c, 0.33, v / 0.6), 0];
    o.d = [c, 0, s];
  } else {
    // (then up over the shoulders to the neck)
    const e = ((v - 0.6) / 0.4) * 1.27;
    o.o = [-0.004 - 0.012 * ss(0.8, 1, v), 0.33, 0];
    o.d = [c * Math.cos(e), Math.sin(e), s * Math.cos(e)];
  }
  return o;
}
// the folds in the cloth: gathered over the drawcord at the hem, dragged from
// the armpits, creased across the small of the back
function trunkFolds(a, v, p) {
  const hem = 1 - ss(0.02, 0.3, v);
  const sd = Math.abs(Math.sin(a));
  const belt = Math.exp(-(((p[1] - BELT) / 0.022) ** 2)); // (pulled in flat by the vest's belt)
  let d = 0.013 * hem * ss(0.0, 0.1, v); // (blouses out over the hem)
  d += 0.0042 * hem * Math.sin(a * 19 + 2.2 * Math.sin(a * 3)) * (0.5 + 0.5 * noise(a * 2, 3, 7));
  d += 0.0062 * ss(0.08, 0.3, v) * (1 - ss(0.5, 0.72, v)) * (0.35 + 0.65 * sd) * Math.sin(v * 34 - sd * 6 + 2.4 * noise(p[0] * 9, p[1] * 7, p[2] * 9));
  d += 0.0048 * noise(p[0] * 26, p[1] * 17, p[2] * 26) * (1 - ss(0.75, 0.95, v));
  d += 0.0018 * noise(p[0] * 60 + 9, p[1] * 38, p[2] * 60);
  d += 0.004 * Math.exp(-(((p[1] - BELT - 0.042) / 0.02) ** 2));
  return d * (1 - 0.9 * belt);
}
function sleeveFolds(s, f, p) {
  // f: round the arm, 0 the inside of the elbow
  const inn = 0.5 + 0.5 * Math.cos(f);
  const e = (s - 0.31) / 0.1;
  let d = 0.0085 * Math.exp(-e * e) * (0.25 + 0.75 * inn) * Math.sin(s * 118 + 1.6 * Math.cos(f * 2 + 0.6) + 2 * noise(p[0] * 14, p[1] * 14, p[2] * 14));
  d += 0.0036 * Math.sin(f * 2 + s * 30 + 3 * noise(p[0] * 9, p[1] * 9, 4)) * ss(0.08, 0.14, s) * (1 - ss(0.42, 0.52, s));
  const c = (s - 0.5) / 0.05;
  d += 0.0036 * Math.exp(-c * c) * Math.sin(s * 170 + 1.3 * Math.sin(f + 1));
  d += 0.0036 * noise(p[0] * 34, p[1] * 34, p[2] * 34);
  return d;
}

// rash: a tight, short-sleeved top instead (surfing)
function buildTop(rash) {
  const f = (x, y, z) => jacketAll(x, y, z) + (rash ? 0.009 : 0);
  const ft = (x, y, z) => jacketTrunk(x, y, z) + (rash ? 0.009 : 0);
  const ray = { o: null, d: null };
  const g = new Geo();
  const nu = N(40), nv = N(28);
  const trunkAt = (u, v, q) => {
    const a = u * Math.PI * 2;
    // (the first two rows turn under at the hem)
    const vv = v < 0.03 ? 0 : (v - 0.03) / 0.97;
    trunkRay(a, vv, ray);
    let t = traceIn(ft, ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], 0.36);
    const p = along(ray.o, ray.d, t);
    // (the start of the arm, tucked in under the sleeve)
    const ad = p[0] * D_UP[0] + (p[1] - SH[1]) * D_UP[1] + (Math.abs(p[2]) - SH[2]) * D_UP[2];
    const off = hyp(p[0] - ad * D_UP[0], p[1] - SH[1] - ad * D_UP[1], Math.abs(p[2]) - SH[2] - ad * D_UP[2]);
    t -= 0.032 * ss(-0.012, 0.04, ad) * (1 - ss(0.12, 0.17, ad)) * ss(0.1, 0.15, Math.abs(p[2])) * (1 - ss(0, 0.023, off - lerp(0.062, 0.085, ss(0.36, 0.42, p[1]))));
    t += rash ? 0.0012 * noise(p[0] * 40, p[1] * 30, p[2] * 40) : trunkFolds(a, vv, p);
    if (v < 0.029) t -= v < 0.01 ? 0.03 : 0.004;
    const r = along(ray.o, ray.d, t);
    q[0] = r[0];
    q[1] = r[1] + (v < 0.01 ? 0.014 : 0);
    q[2] = r[2];
  };
  g.grid(nu, nv, trunkAt, {
    flip: true,
    fine: 3,
    uv: (u, v) => [1 - u, 0.5 + 0.5 * v], // (it runs the other way seen from outside)
    weight: (p) => trunkW(p),
    shade: (p, n) => ao(p, n),
    vs: (v) => (v < 0.5 / nv ? 0 : v < 1.5 / nv ? 0.02 : 0.03 + 0.97 * ((v * nv - 2) / (nv - 2))),
  });
  // the collar: stands up round the neck, open a little at the front
  if (!rash) {
    const cu = N(28);
    g.grid(cu, 7, (u, v, q) => {
      const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const back = 0.5 - 0.5 * c;
      const k = v < 0.7 ? v / 0.7 : 1 - (v - 0.7) / 0.3 * 0.6;
      const out = v < 0.7 ? 0 : 0.007 * ((v - 0.7) / 0.3) + 0.004;
      const rx = 0.071 - 0.006 * k, rz = 0.076 - 0.006 * k;
      const y0 = 0.497 + 0.028 * back, h = 0.046 + 0.012 * back;
      const gap = 0.006 * Math.exp(-((a > Math.PI ? a - Math.PI * 2 : a) ** 2) / 0.02);
      q[0] = -0.012 + c * (rx - out) + 0.012 * (1 - back) - 0.012 * k * back;
      q[1] = y0 + h * k - gap * 2.4 * k + 0.0015 * Math.sin(a * 9);
      q[2] = s * (rz - out);
    }, { flip: true, uv: (u) => [1 - u, 0.985], weight: () => [[CHE, 1]], shade: (p, n, u, v) => (v > 0.72 ? 0.5 : ao(p, n, 0.6)) });
  }
  // the sleeves
  const L = { p: 0, t: 0, i: 0 };
  const S0 = -0.05, S1 = rash ? 0.2 : 0.578;
  const sleeve = (s0, s1, end) => {
    const from = g.count, fromIx = g.ix.length;
    const n = N(rash ? 10 : (s1 - s0) * 62);
    const at = (u, v, q, k = 1, back = 0) => {
      const s = lerp(s0, s1, v);
      const last = end && v > 1 - 0.5 / n;
      armLine(s, L);
      const fi = u * Math.PI * 2, c = Math.cos(fi), sn = Math.sin(fi);
      const d = [0, 1, 2].map((k) => L.i[k] * c + H_ARM[k] * sn);
      const near = s < 0.1;
      let r = trace(near ? f : (x, y, z) => armC(x, y, z) + (rash ? 0.002 : 0), L.p[0], L.p[1], L.p[2], d[0], d[1], d[2], 0.078 + 0.012 * ss(0.05, -0.02, s)) + 0.0022;
      const p = along(L.p, d, r);
      if (!rash) {
        // roomy, a touch longer over the elbow; a snug cuff with a tab
        r += 0.004 * ss(0.06, 0.2, s) * (1 - ss(0.5, 0.54, s));
        r += sleeveFolds(s, fi, p) * ss(0.02, 0.12, s) * (1 - ss(0.52, 0.54, s));
        if (s > 0.535) r = lerp(r, 0.0345, ss(0.535, 0.545, s));
      } else r += 0.001 * noise(p[0] * 40, p[1] * 40, p[2] * 40) + 0.003 * ss(0.14, 0.2, s);
      if (last) r -= 0.011;
      const e = along(L.p, d, r * k);
      for (let i = 0; i < 3; i++) q[i] = e[i] - L.t[i] * back;
    };
    // (the forearm's other end is rounded off inside the elbow: in first
    // person there is no arm above it)
    if (end && !rash) g.grid(N(16), 3, (u, v, q) => {
      const a = (1 - v) * Math.PI * 0.5;
      at(u, 0, q, Math.max(0.02, Math.cos(a)), 0.034 * Math.sin(a));
    }, { uv: (u) => [u, 0.5 * (1 - (s0 - S0) / (0.578 - S0))], weight: (p) => armW(p, s0 + 0.02), shade: () => 0.6 });
    g.grid(N(16), n, (u, v, q) => at(u, v, q), {
      fine: 1,
      on: [true, !end],
      uv: (u, v) => [u, 0.5 * (1 - (lerp(s0, s1, v) - S0) / (0.578 - S0))],
      weight: (p, u, v) => armW(p, lerp(s0, s1, v)),
      shade: (p, nn, u, v) => (end && v > 1 - 0.5 / n ? 0.4 : ao(p, nn, 0.85)),
    });
    g.mirror(from, fromIx);
  };
  if (rash) {
    sleeve(S0, S1, true);
    return { body: g.build() };
  }
  // (cut at the elbow: first person keeps only the forearms)
  sleeve(S0, 0.31, false);
  const body = g.build();
  Object.assign(g, new Geo());
  sleeve(0.31, S1, true);
  return { body, fore: g.build() };
}

// ------------------------------------------------------------------ the life vest
// An inflatable: a flat bladder in its cover round the neck and down the
// chest, on black webbing with a buckle at the front and a strap up the back.
// uv x: 0.25 the cover, 0.75 webbing; y picks the shade.
function buildPfd() {
  const g = new Geo();
  const jk = (x, y, z) => trunk(x, y, z) - 0.006;
  const half = [[0.16, 0.172, 0.06], [0.16, 0.25, 0.064], [0.15, 0.33, 0.068], [0.12, 0.42, 0.076], [0.055, 0.505, 0.09], [-0.03, 0.525, 0.09], [-0.098, 0.505, 0.056], [-0.124, 0.49, 0]];
  const pts = [...half, ...half.slice(0, -1).reverse().map((p) => [p[0], p[1], -p[2]])].map((p) => snap(jk, p.slice()));
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const T = new THREE.Vector3(), Pp = new THREE.Vector3();
  const vestW = (p) => trunkW(p, 0.22);
  const strip = (cv, n, m, wid, thick, sink, uvx, wfun) => {
    g.grid(m, n, (u, v, q) => {
      cv.getPointAt(clamp(v, 0, 1), Pp);
      cv.getTangentAt(clamp(v, 0.001, 0.999), T);
      const p = [Pp.x, Pp.y, Pp.z];
      const nn = grad(jk, p);
      const b = norm(cross(nn, [T.x, T.y, T.z]));
      const w = u * 2 - 1;
      const W = wid(v);
      let r = along(p, b, w * W);
      // (it lies on the jacket, its edges tucked against it)
      const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(w), 3.2)), 0.5);
      r = snap(jk, r, -sink, 3);
      const n2 = grad(jk, r);
      r = along(r, n2, (thick(v) + sink) * e);
      q[0] = r[0];
      q[1] = r[1];
      q[2] = r[2];
    }, { closed: false, flip: true, uv: (u, v) => [uvx + (u - 0.5) * 0.4, v], weight: wfun || vestW, shade: (p, nn, u) => ao(p, nn, 0.7) * (0.62 + 0.38 * ss(0, 0.12, Math.min(u, 1 - u))) });
  };
  // the bladder: rounded off at the bottom ends, widest across the back
  const nY = N(44);
  strip(curve, nY, N(8), (v) => {
    const e = Math.min(v, 1 - v);
    return (0.034 + 0.005 * ss(0.1, 0.3, e) + 0.009 * ss(0.34, 0.5, e)) * Math.pow(clamp(e / 0.022, 0, 1), 0.5) + 0.0002;
  }, (v) => {
    const e = Math.min(v, 1 - v);
    // (soft: it dimples where it folds over the shoulders)
    return (0.021 - 0.005 * ss(0.3, 0.5, e)) * (0.35 + 0.65 * ss(0, 0.03, e)) * (1 + 0.09 * Math.sin(v * 58) * ss(0.02, 0.08, e)) + 0.001;
  }, 0.004, 0.25);
  // the belt, round the ribs and under the front of it
  const by = BELT;
  const ring = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    ring.push(new THREE.Vector3(...snap(jk, [Math.cos(a) * 0.13, by + 0.003 * Math.sin(a * 2), Math.sin(a) * 0.16], -0.002)));
  }
  strip(new THREE.CatmullRomCurve3(ring, true, 'centripetal'), N(32), 4, () => 0.0175, () => 0.0005, 0.006, 0.75);
  // the strap up the back to the collar
  const back = [[-0.13, 0.15, 0], [-0.14, 0.27, 0], [-0.145, 0.38, 0], [-0.12, 0.47, 0]].map((p) => new THREE.Vector3(...snap(jk, p, 0.002)));
  strip(new THREE.CatmullRomCurve3(back, false, 'centripetal'), N(12), 4, () => 0.0175, () => 0.0022, 0.003, 0.75);
  // the buckle on the front of the belt, and the red pull tab
  const blk = (p, sx, sy, sz, uv) => {
    const c = snap(jk, p.slice(), 0.006);
    const n = grad(jk, c), up = [0, 1, 0];
    const b = norm(cross(up, n)), t = cross(n, b);
    g.grid(8, 4, (u, v, q) => {
      const a = (u + 0.0625) * Math.PI * 2, e = (v - 0.5) * Math.PI;
      const pw = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.35);
      const X = pw(Math.cos(e)) * pw(Math.cos(a)) * sx, Y = pw(Math.cos(e)) * pw(Math.sin(a)) * sy, Z = pw(Math.sin(e)) * sz;
      for (let k = 0; k < 3; k++) q[k] = c[k] + b[k] * X + t[k] * Y + n[k] * Z;
    }, { flip: false, uv: () => uv, weight: () => trunkW(c), shade: () => 1 });
  };
  blk([0.14, by, 0.0], 0.026, 0.022, 0.0065, [0.5275, 0.75]);
  blk([0.15, by, 0.0], 0.011, 0.014, 0.0085, [0.5275, 0.25]);
  blk([0.16, 0.148, 0.066], 0.0055, 0.017, 0.0055, [0.485, 0.5]);
  return g.build();
}

// ------------------------------------------------------------------ shorts, pants
const hipsC = (x, y, az) => {
  let d = ell(x, y, az, -0.004, 0.0, 0, 0.112, 0.115, 0.152);
  d = smin(d, ell(x, y, az, -0.05, -0.045, 0.068, 0.066, 0.076, 0.07), 0.05);
  return d;
};
const thighC = (x, y, az, r0, r1) => cap(x, y, az, HJ[0] - 0.006, HJ[1] - 0.004, HJ[2] - 0.022, KN[0], KN[1], KN[2], r0, r1);
// long: pants to the shin (motocross) instead of boardshorts
function buildLegwear(long) {
  const g = new Geo();
  const r0 = 0.088, r1 = long ? 0.072 : 0.078;
  const all = (x, y, z) => {
    const az = Math.abs(z);
    return smin(hipsC(x, y, az), thighC(x, y, az, r0, r1), 0.045) - (long ? 0.004 : 0.002);
  };
  // the seat: from the waistband down round to the crotch
  g.grid(N(32), N(14), (u, v, q) => {
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const o = [-0.004, 0, 0], d = [c, 0, s];
    if (v < 0.45) o[1] = lerp(0.115, -0.01, v / 0.45);
    else {
      const e = ((v - 0.45) / 0.55) * (Math.PI / 2);
      o[1] = -0.01;
      d[0] = c * Math.cos(e);
      d[1] = -Math.sin(e);
      d[2] = s * Math.cos(e);
    }
    let t = traceIn(all, o[0], o[1], o[2], d[0], d[1], d[2], 0.4);
    let p = along(o, d, t);
    // (the tops of the legs: tucked in under the leg pieces)
    const th = (p[0] - HJ[0]) * D_TH[0] + (p[1] - HJ[1]) * D_TH[1] + (Math.abs(p[2]) - HJ[2]) * D_TH[2];
    if (th > 0.0) {
      const h = traceIn((x, y, z) => hipsC(x, y, Math.abs(z)), o[0], o[1], o[2], d[0], d[1], d[2], 0.4);
      t = Math.min(t, Math.max(h, 0.03) + 0.012 * (1 - ss(0, 0.05, th)));
      p = along(o, d, t);
    }
    t += 0.0025 * noise(p[0] * 26, p[1] * 26, p[2] * 26);
    p = along(o, d, t);
    q[0] = p[0];
    q[1] = p[1];
    q[2] = p[2];
  }, { fine: 1, uv: (u, v) => [u, 0.5 + 0.5 * (1 - v)], weight: (p) => trunkW(p), shade: (p, n) => ao(p, n, 0.4) });
  // the legs
  const L = { p: 0, t: 0, i: 0 };
  const s0 = -0.03, s1 = long ? 0.66 : 0.335;
  const from = g.count, fromIx = g.ix.length;
  const n = N(long ? 30 : 16);
  g.grid(N(20), n, (u, v, q) => {
    const s = lerp(s0, s1, v);
    const last = v > 1 - 0.5 / n;
    legLine(s, L);
    const fi = u * Math.PI * 2, c = Math.cos(fi), sn = Math.sin(fi);
    const d = [0, 1, 2].map((k) => L.i[k] * c + H_LEG[k] * sn);
    let r;
    const lim = 0.098 + 0.02 * ss(0.04, -0.02, s);
    const rf = long ? lerp(r1 + 0.018, 0.07, ss(0.16, 0.5, s)) : 0.0865;
    r = s < 0.2 ? lerp(trace(all, L.p[0], L.p[1], L.p[2], d[0], d[1], d[2], lim) + 0.002, rf, ss(0.09, 0.2, s)) : rf;
    const p = along(L.p, d, r);
    if (long) {
      const e = (s - 0.45) / 0.09;
      r += 0.006 * Math.exp(-e * e) * (0.5 + 0.5 * c) * Math.sin(s * 105 + 1.5 * Math.cos(fi)) + 0.004 * Math.sin(fi * 2 + s * 24) * ss(0.1, 0.2, s);
      r += 0.012 * Math.exp(-(((s - 0.45) / 0.07) ** 2)) * ss(0.2, -0.6, c); // knee guards
    } else {
      // hanging folds down the leg, the hem flaring off the thigh
      r += ss(0.08, 0.24, s) * (0.0045 * Math.sin(fi * 5 + 1.2 * Math.sin(fi * 2) + s * 8) + 0.0025 * Math.sin(fi * 3 - s * 20));
      r += 0.0035 * ss(0.28, 0.33, s);
    }
    r += 0.003 * noise(p[0] * 24, p[1] * 24, p[2] * 24);
    if (last) r -= long ? 0.008 : 0.006;
    const e2 = along(L.p, d, r);
    q[0] = e2[0];
    q[1] = e2[1];
    q[2] = e2[2];
  }, {
    fine: 2,
    uv: (u, v) => [u, 0.5 * (1 - v)],
    weight: (p, u, v) => legW(p, lerp(s0, s1, v)),
    shade: (p, nn, u, v) => (v > 1 - 0.5 / n ? 0.35 : ao(p, nn, 0.4)),
  });
  g.mirror(from, fromIx);
  return g.build();
}

// ------------------------------------------------------------------ arms and legs
// bare: thigh, kneecap, calf and ankle; the forearm down to the wrist
function buildSkin(arms) {
  const g = new Geo();
  const L = { p: 0, t: 0, i: 0 };
  const leg = (x, y, z) => {
    let d = cap(x, y, z, HJ[0], HJ[1], HJ[2] - 0.01, KN[0], KN[1], KN[2], 0.08, 0.05);
    const at = (s, back, side) => {
      legLine(s, L);
      return [0, 1, 2].map((k) => L.p[k] + L.i[k] * back + H_LEG[k] * side);
    };
    if (!leg.pts) leg.pts = { quad: at(0.31, -0.016, 0), pat: at(0.45, -0.02, 0), calf: at(0.585, 0.02, 0.004), calf2: at(0.69, 0.012, 0), hamL: at(0.37, 0.024, 0.02), hamR: at(0.37, 0.024, -0.02), an: at(0.885, 0, 0.018), an2: at(0.89, 0.002, -0.018), ach: at(0.86, 0.018, 0), shin: at(0.53, -0.012, 0), shin2: at(0.83, -0.006, 0) };
    const P = leg.pts;
    const sph = (p, r) => hyp(x - p[0], y - p[1], z - p[2]) - r;
    d = smin(d, cap(x, y, z, KN[0], KN[1], KN[2], AN[0], AN[1], AN[2], 0.047, 0.032), 0.03);
    d = smin(d, sph(P.quad, 0.062), 0.05);
    d = smin(d, sph(P.pat, 0.0305), 0.03);
    d = smin(d, cap(x, y, z, ...P.hamL, ...along(P.hamL, D_TH, -0.12), 0.02, 0.04), 0.03);
    d = smin(d, cap(x, y, z, ...P.hamR, ...along(P.hamR, D_TH, -0.12), 0.02, 0.04), 0.03);
    d = smin(d, cap(x, y, z, ...P.calf, ...P.calf2, 0.051, 0.034), 0.05);
    d = smin(d, cap(x, y, z, ...P.shin, ...P.shin2, 0.04, 0.026), 0.02);
    d = smin(d, sph(P.an, 0.0165), 0.014);
    d = smin(d, sph(P.an2, 0.0165), 0.014);
    d = smin(d, cap(x, y, z, ...P.ach, ...along(P.ach, D_SN, 0.05), 0.012, 0.014), 0.018);
    return d;
  };
  const tone = (p, n, k) => {
    // (skin is never one flat colour)
    const m = 1 + 0.045 * noise(p[0] * 22, p[1] * 22, p[2] * 22) + 0.03 * noise(p[0] * 70, p[1] * 70, p[2] * 70);
    const a = ao(p, n, 0.75) * m;
    return [a * (1 + 0.02 * k), a * (1 - 0.05 * k), a * (1 - 0.06 * k)];
  };
  g.grid(N(16), N(24), (u, v, q) => {
    const s = lerp(0.18, 0.905, v);
    legLine(s, L);
    const fi = u * Math.PI * 2, c = Math.cos(fi), sn = Math.sin(fi);
    const o = L.p, i = L.i;
    const d = [0, 1, 2].map((k) => i[k] * c + H_LEG[k] * sn);
    const r = trace(leg, o[0], o[1], o[2], d[0], d[1], d[2], 0.12);
    const e = along(o, d, r);
    q[0] = e[0];
    q[1] = e[1];
    q[2] = e[2];
  }, { fine: 1, weight: (p, u, v) => legW(p, lerp(0.18, 0.905, v)), shade: (p, n, u, v) => tone(p, n, Math.exp(-(((v - 0.37) / 0.06) ** 2)) * 1.6) });
  // the arm (all of it, or just what shows out of a cuff)
  const arm = (x, y, z) => {
    if (!arm.pts) {
      const at = (s, inn, side) => {
        armLine(s, L);
        return [0, 1, 2].map((k) => L.p[k] + L.i[k] * inn + H_ARM[k] * side);
      };
      arm.pts = { bi0: at(0.12, 0.014, 0), bi1: at(0.22, 0.014, 0), tr0: at(0.08, -0.016, 0), tr1: at(0.22, -0.014, 0), f0: at(0.33, 0.004, 0.012), f1: at(0.42, 0.004, 0.006), ol: at(0.312, -0.018, 0) };
    }
    const P = arm.pts;
    let d = cap(x, y, z, SH[0], SH[1], SH[2], EL[0], EL[1], EL[2], 0.05, 0.037);
    d = smin(d, cap(x, y, z, EL[0], EL[1], EL[2], WR[0], WR[1], WR[2], 0.037, 0.0255), 0.02);
    d = smin(d, cap(x, y, z, ...P.bi0, ...P.bi1, 0.037, 0.033), 0.02);
    d = smin(d, cap(x, y, z, ...P.tr0, ...P.tr1, 0.036, 0.03), 0.02);
    d = smin(d, cap(x, y, z, ...P.f0, ...P.f1, 0.037, 0.03), 0.02);
    return smin(d, hyp(x - P.ol[0], y - P.ol[1], z - P.ol[2]) - 0.02, 0.012);
  };
  const s0 = arms ? 0.165 : 0.53;
  g.grid(N(14), N(arms ? 24 : 4), (u, v, q) => {
    const s = lerp(s0, 0.612, v);
    armLine(s, L);
    const fi = u * Math.PI * 2, c = Math.cos(fi), sn = Math.sin(fi);
    const d = [0, 1, 2].map((k) => L.i[k] * c + H_ARM[k] * sn);
    let r = trace(arm, L.p[0], L.p[1], L.p[2], d[0], d[1], d[2], 0.09);
    // (flatter at the wrist)
    r *= 1 - 0.14 * ss(0.5, 0.6, s) * Math.abs(c) - 0.05 * ss(0.55, 0.59, s);
    const e = along(L.p, d, r);
    q[0] = e[0];
    q[1] = e[1];
    q[2] = e[2];
  }, { fine: 1, weight: (p, u, v) => armW(p, lerp(s0, 0.612, v)), shade: (p, n) => tone(p, n, 0) });
  g.mirror();
  return g.build();
}
// tall motocross boots, over the shins
function buildBootShafts() {
  const g = new Geo();
  const L = { p: 0, t: 0, i: 0 };
  const strap = (v) => [4, 5, 9, 10, 14, 15].includes(Math.round(v * 21));
  g.grid(N(16), 21, (u, v, q) => {
    const s = lerp(0.6, 0.9, v);
    legLine(s, L);
    const fi = u * Math.PI * 2, c = Math.cos(fi), sn = Math.sin(fi);
    let r = lerp(0.077, 0.061, ss(0.62, 0.86, s)) + 0.004 * ss(0.2, -0.4, c);
    if (v < 0.03) r -= 0.012;
    // straps and buckles, a shin plate
    if (strap(v)) r += 0.0035;
    r += 0.003 * ss(0.5, 0.8, -c) * (1 - ss(0.82, 0.88, s));
    for (let k = 0; k < 3; k++) q[k] = L.p[k] + (L.i[k] * c + H_LEG[k] * sn) * r;
  }, { weight: (p, u, v) => legW(p, lerp(0.6, 0.9, v)), shade: (p, n, u, v) => (v < 0.03 ? 0.4 : strap(v) ? 0.14 : 0.9) });
  g.mirror();
  return g.build();
}

// ------------------------------------------------------------------ the head
// (in the head's own frame: +X forward, +Y up)
function skull(x, y, z) {
  const az = Math.abs(z);
  let d = ell(x, y, az, -0.012, 0.107, 0, 0.0965, 0.086, 0.0755);
  d = smin(d, ell(x, y, az, 0.032, 0.112, 0, 0.0585, 0.054, 0.059), 0.03);
  d = smin(d, ell(x, y, az, 0.028, 0.055, 0, 0.0605, 0.073, 0.0555), 0.03);
  d = smin(d, cap(x, y, az, -0.004, 0.022, 0.0455, 0.06, -0.019, 0.013, 0.0205, 0.0165), 0.024);
  return d;
}
function face(x, y, z) {
  const az = Math.abs(z);
  let d = skull(x, y, z);
  // the neck: its cords, the Adam's apple, down into the collar
  let nk = cap(x, y, az, -0.032, -0.18, 0, -0.018, 0.02, 0, 0.058, 0.05);
  nk = smin(nk, cap(x, y, az, 0.014, -0.15, 0.018, -0.026, 0.025, 0.053, 0.011, 0.013), 0.02);
  nk = smin(nk, hyp(x - 0.031, y + 0.062, az) - 0.0115, 0.02);
  d = smin(d, nk, 0.022);
  if (x < 0.02 || y < -0.06) return d;
  d = smin(d, ell(x, y, az, 0.0745, -0.0265, 0, 0.0175, 0.0155, 0.019), 0.016); // chin
  d = smin(d, ell(x, y, az, 0.052, 0.053, 0.0405, 0.0235, 0.0175, 0.019), 0.026); // cheekbones
  d = smin(d, ell(x, y, az, 0.043, 0.02, 0.0335, 0.031, 0.034, 0.0205), 0.022); // and the cheeks under them
  d = smin(d, cap(x, y, az, 0.0875, 0.0975, 0.011, 0.069, 0.1, 0.0455, 0.0092, 0.0078), 0.014); // brow
  d = smin(d, ell(x, y, az, 0.07, 0.014, 0, 0.0255, 0.026, 0.0295), 0.018); // round the mouth
  d = smax(d, -ell(x, y, az, 0.0985, 0.0785, 0.0318, 0.0195, 0.0122, 0.0172), 0.013); // the sockets
  d = smin(d, hyp(x - EYE[0], y - EYE[1], az - EYE[2]) - 0.0126, 0.005); // the eyes in them
  // the nose
  let n = cap(x, y, az, 0.0905, 0.09, 0, 0.1105, 0.049, 0, 0.0062, 0.0088);
  n = smin(n, cap(x, y, az, 0.083, 0.088, 0, 0.098, 0.0465, 0, 0.009, 0.0145), 0.006);
  n = smin(n, hyp(x - 0.1105, y - 0.0465, az) - 0.0104, 0.008);
  n = smin(n, ell(x, y, az, 0.1005, 0.0415, 0.0112, 0.0105, 0.0082, 0.0068), 0.006);
  d = smin(d, n, 0.011);
  // lips
  d = smin(d, cap(x, y, az, 0.0932, 0.018, 0, 0.0838, 0.0142, 0.0235, 0.0034, 0.0016), 0.009);
  d = smin(d, cap(x, y, az, 0.0917, 0.0062, 0, 0.0832, 0.0122, 0.0215, 0.0041, 0.0018), 0.009);
  d = smax(d, -ell(x, y, az, 0.0985, -0.0095, 0, 0.0055, 0.0045, 0.014), 0.01);
  return d;
}
const HO = [0.012, 0.074, 0];
// the head from inside it: a round from the front, v from the crown (0) to
// the bottom of the neck (1)
function headRay(a, v, o) {
  const c = Math.cos(a), s = Math.sin(a);
  const lim = -(0.62 + 0.42 * ss(-0.9, 0.9, c));
  let e, w = 0;
  if (v < 0.14) e = lerp(Math.PI / 2, 0.75, v / 0.14);
  else if (v < 0.84) e = lerp(0.75, lim, (v - 0.14) / 0.7);
  else {
    w = (v - 0.84) / 0.16;
    e = lim * (1 - w);
  }
  o.o = [HO[0] - 0.03 * w, HO[1] - 0.235 * w, 0];
  o.d = [c * Math.cos(e), Math.sin(e), s * Math.cos(e)];
  return o;
}
// (more of it round the front, where the face is)
const faceU = (k) => (u) => u - (k * Math.sin(u * Math.PI * 2)) / (Math.PI * 2);
// where the face paint goes: wrapped round from the front to the ears, with
// most of the picture spent on the front
export function faceX(z, x) {
  const t = Math.atan2(z, x + 0.035);
  return clamp(0.5 + (0.7 * t) / (Math.abs(t) + 0.6), 0.004, 0.996);
}
export const FACE_Y = [-0.09, 0.27];
const faceUV = (p) => [faceX(p[2], p[0]), clamp((p[1] - FACE_Y[0]) / FACE_Y[1], 0.004, 0.996)];

function buildHead() {
  const g = new Geo();
  const ray = { o: 0, d: 0 };
  // (the join is down the back, where the two ends of the face paint meet)
  const more = faceU(0.8);
  g.grid(N(46), N(50), (u, v, q) => {
    headRay((u - 0.5) * Math.PI * 2, v, ray);
    const r = trace(face, ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], 0.2);
    const p = along(ray.o, ray.d, r);
    q[0] = p[0];
    q[1] = p[1];
    q[2] = p[2];
  }, {
    fine: 1,
    us: (u) => 0.5 + more(u - 0.5),
    // (closer together from the brow to the chin)
    vs: (v) => v + 0.05 * Math.sin((clamp((v - 0.16) / 0.74, 0, 1)) * Math.PI * 2),
    uv: (u, v, p) => [u < 0.0001 ? 0.004 : u > 0.9999 ? 0.996 : faceUV(p)[0], faceUV(p)[1]],
    weight: (p) => {
      const h = ss(-0.13, -0.01, p[1]);
      return [[HED, h], [CHE, 1 - h]];
    },
    shade: (p, n) => {
      // creases: beside the nose, under the lip, in the eye sockets
      let o = 0, w = 1;
      for (const h of [0.004, 0.01, 0.022]) {
        o += Math.max(0, h - face(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) * w;
        w *= 0.6;
      }
      const a = clamp(1 - o * 12, 0.58, 1) * (0.62 + 0.38 * ss(-0.16, -0.05, p[1] + (p[0] < 0.03 ? 0.03 : 0)));
      const m = a * (1 + 0.03 * noise(p[0] * 40, p[1] * 40, p[2] * 40));
      return [m, m * (0.985 + 0.015 * a), m * (0.98 + 0.02 * a)];
    },
  });
  // (skinned in the rest pose, where the head sits above the hips)
  for (let i = 0; i < g.p.length; i += 3) {
    g.p[i] += HEAD[0];
    g.p[i + 1] += HEAD[1];
  }
  return g.build();
}
// ears: a curled rim, the hollow, a lobe
function buildEars() {
  const g = new Geo();
  g.grid(14, 8, (u, v, q) => {
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    // (v: from the back of the ear round the rim into the hollow)
    const out = [0.3, 0.8, 1, 1.03, 0.95, 0.82, 0.6, 0.35, 0][Math.round(v * 8)];
    const up = [-0.007, -0.004, 0.0005, 0.0045, 0.006, 0.0025, -0.003, -0.006, -0.007][Math.round(v * 8)];
    const h = s > 0 ? 0.031 : 0.03, w = 0.0175 * (s > 0 ? 1 : 1 - 0.32 * -s);
    const x = c * w * out, y = s * h * out;
    // tipped back, turned out from the head a little
    q[0] = -0.012 + x * 0.94 - y * 0.2 - Math.max(0, -x) * 0.1;
    q[1] = 0.069 + y;
    q[2] = 0.0755 + up + Math.max(0, -x) * 0.42 + 0.004 * ss(0, 1, s) - (c > 0.3 ? 0.004 * c : 0);
  }, { flip: true, shade: (p, n, u, v) => (v > 0.6 ? [0.72, 0.6, 0.58] : [1.0, 0.93, 0.92]) });
  g.mirror();
  return g.build();
}
// eyes: what shows of each between the lids (the iris is painted: see
// eyeTex), and the lids round them
const EYE = [0.0752, 0.0772, 0.0312];
// the lids' edges, up from the middle of the eye, across it (a: -1.2 at the
// nose to 1.2)
const lidEdge = (a, up) => {
  const c = Math.pow(Math.max(0, Math.cos(a * 1.28)), 0.72);
  return (up ? 0.37 * c : -0.36 * c) + 0.045 * a - 0.03;
};
export const EYE_UV = [2.5, 1.25]; // (how much of the ball the picture covers)
const onEye = (a, e, r, q) => {
  q[0] = EYE[0] + Math.cos(e) * Math.cos(a) * r;
  q[1] = EYE[1] + Math.sin(e) * r;
  q[2] = EYE[2] + Math.cos(e) * Math.sin(a) * r;
};
function buildEyes() {
  const g = new Geo();
  g.grid(12, 6, (u, v, q) => {
    const a = (u - 0.5) * 2.5;
    onEye(a, lerp(lidEdge(a, false) - 0.05, lidEdge(a, true) + 0.05, v), 0.0134, q);
  }, {
    closed: false,
    flip: true,
    uv: (u, v) => {
      const a = (u - 0.5) * 2.5;
      return [0.5 + a / EYE_UV[0], 0.5 + lerp(lidEdge(a, false) - 0.05, lidEdge(a, true) + 0.05, v) / EYE_UV[1]];
    },
  });
  g.mirror();
  return g.build();
}
function buildLids() {
  const g = new Geo();
  for (const up of [true, false]) g.grid(14, 5, (u, v, q) => {
    const a = (u - 0.5) * 2.6;
    // (the edge, its thickness, the fold, and down into the skin round it)
    const e = lidEdge(a, up) + (up ? 1 : -1) * [0, 0.02, 0.17, 0.32, 0.5, 0.78][Math.round(v * 5)];
    onEye(a, e, [0.0132, 0.0147, 0.0146, up ? 0.0138 : 0.0141, 0.0139, 0.0118][Math.round(v * 5)], q);
  }, {
    closed: false,
    flip: up,
    uv: (u, v, p) => faceUV(p),
    shade: (p, n, u, v) => (v < 0.25 ? (up ? [0.13, 0.1, 0.09] : v < 0.1 ? [0.55, 0.36, 0.34] : [0.8, 0.66, 0.63]) : v > 0.5 && v < 0.7 ? (up ? 0.72 : 0.86) : 0.95),
  });
  g.mirror();
  return g.build();
}

// ------------------------------------------------------------------ hair
// how high the hair starts, round the head from the front
const HAIRLINE = [[0, 0.158], [0.45, 0.155], [0.72, 0.139], [0.98, 0.118], [1.14, 0.082], [1.3, 0.052], [1.45, 0.052], [1.55, 0.092], [1.85, 0.088], [2.1, 0.035], [2.5, 0.006], [Math.PI, 0.0]];
function hairline(a) {
  a = Math.abs(a > Math.PI ? a - Math.PI * 2 : a);
  let i = 0;
  while (i < HAIRLINE.length - 2 && a > HAIRLINE[i + 1][0]) i++;
  const [a0, y0] = HAIRLINE[i], [a1, y1] = HAIRLINE[i + 1];
  return lerp(y0, y1, ss(0, 1, (a - a0) / (a1 - a0)));
}
// the same line on the face's picture
export function hairEdge() {
  const o = [];
  for (let a = -1.6; a <= 1.601; a += 0.05) {
    const y = hairline(Math.abs(a));
    // (out to the skin at that height)
    let e = 0, r = 0;
    for (let k = 0; k < 8; k++) {
      const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
      r = trace(skull, HO[0], HO[1], HO[2], d[0], d[1], d[2], 0.2);
      e = Math.asin(clamp((y - HO[1]) / r, -0.99, 0.99));
    }
    o.push(faceUV([HO[0] + Math.cos(a) * Math.cos(e) * r, y, Math.sin(a) * Math.cos(e) * r]));
  }
  return o;
}
const hairShade = (p, u, v, k = 1) => {
  // strands: light and dark running down from the crown
  const s = noise(u * 150, v * 5, 2) * 0.55 + noise(u * 62, v * 4, 8) * 0.45;
  return clamp(0.82 + 0.34 * s * k, 0.4, 1.25);
};
// style: short, buzz, long, curly, bun; hat: squashed flat under one
function buildHair(style, hat) {
  const g = new Geo();
  const ray = { o: 0, d: 0 };
  const curly = style === 'curly', T = { short: 0.013, buzz: 0.0035, long: 0.015, curly: 0.03, bun: 0.0075 }[style];
  const thick = (a, p) => {
    const aa = Math.abs(a > Math.PI ? a - Math.PI * 2 : a);
    const y = p[1] - hairline(a) - (style === 'buzz' ? 0 : 0.0035 * noise(a * 9, 1, 5) + 0.002 * noise(a * 26, 4, 5));
    let t = T;
    if (style === 'short') {
      // longer on top, swept up at the front, short round the sides
      const top = ss(0.12, 0.19, p[1]);
      t = lerp(0.0065, 0.017, top) + 0.012 * ss(0.03, 0.09, p[0]) * ss(0.13, 0.16, p[1]);
      t *= 1 + 0.42 * noise(a * 7, p[1] * 60, 3) * (0.4 + top) + 0.2 * noise(p[0] * 210, p[1] * 60, p[2] * 210);
    } else if (style === 'long') {
      t = lerp(0.011, 0.017, ss(0.08, 0.17, p[1])) * (1 + 0.22 * noise(a * 12, p[1] * 12, 3));
      t -= 0.007 * Math.exp(-((p[2] / 0.007) ** 2)) * ss(0.13, 0.17, p[1]) * ss(-0.06, 0, p[0]); // the parting
    } else if (style === 'bun') t *= 1 + 0.32 * noise(a * 16, p[1] * 8, 3);
    else if (curly) {
      // (round clumps)
      const n = 1 - Math.abs(noise(p[0] * 52, p[1] * 52, p[2] * 52)) * 1.6, m = noise(p[0] * 110 + 5, p[1] * 110, p[2] * 110);
      t = lerp(0.018, 0.031, ss(0.06, 0.17, p[1])) * (0.62 + 0.42 * n + 0.1 * m);
    }
    if (hat) t = Math.min(t, lerp(curly ? 0.02 : 0.0085, 0.0035, ss(hat - 0.028, hat + 0.004, p[1])));
    // (over the ears and at the edges it thins away to nothing)
    return t * ss(-0.002, style === 'buzz' ? 0.012 : 0.026, y) - 0.0035 * (1 - ss(0, 0.004, y)) - (aa > 1.44 && aa < 1.9 && p[1] < 0.1 ? 0.004 * (1 - ss(0.085, 0.1, p[1])) : 0);
  };
  const nu = N(style === 'buzz' ? 34 : 44), nv = N(style === 'buzz' ? 20 : 26);
  const ok = new Float32Array((nu + 1) * (nv + 1));
  let k = 0;
  g.grid(nu, nv, (u, v, q) => {
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = lerp(Math.PI / 2, -0.86, v);
    ray.o = HO;
    ray.d = [c * Math.cos(e), Math.sin(e), s * Math.cos(e)];
    const r = trace(skull, HO[0], HO[1], HO[2], ray.d[0], ray.d[1], ray.d[2], 0.2);
    const t = thick(a, along(HO, ray.d, r));
    ok[k++] = t;
    const p = along(HO, ray.d, r + t);
    q[0] = p[0];
    q[1] = p[1];
    q[2] = p[2];
  }, {
    // (only where there is hair)
    keep: (u, v) => {
      const i = Math.floor(u * nu), j = Math.floor(v * nv), i1 = (i + 1) % nu;
      return ok[j * nu + i] > -0.003 || ok[j * nu + i1] > -0.003 || ok[(j + 1) * nu + i] > -0.003 || ok[(j + 1) * nu + i1] > -0.003;
    },
    shade: (p, n, u, v) => hairShade(p, u, v, curly ? 0.6 : 1) * (0.72 + 0.28 * ss(-0.0, 0.1, p[1])),
  });
  if (style === 'long') {
    // down over the neck to the shoulders
    g.grid(N(36), N(12), (u, v, q) => {
      const a = lerp(1.32, Math.PI * 2 - 1.32, u), c = Math.cos(a), s = Math.sin(a);
      const y = lerp(0.105, -0.165 - 0.02 * noise(a * 7, 2, 2) + 0.035 * ss(0.6, 0, Math.abs(c)), v);
      const w = 1 + 0.07 * noise(a * 9, v * 2, 4) + 0.03 * noise(a * 30, v * 2, 9);
      const f = ss(0, 0.45, v);
      const rx = lerp(0.112, 0.098 + 0.018 * v, f) * w, rz = lerp(0.083, 0.087 + 0.02 * ss(0.4, 1, v), f) * w;
      const tuck = v > 0.97 ? 0.86 : 1;
      q[0] = -0.008 + c * rx * tuck;
      q[1] = y;
      q[2] = s * rz * tuck;
    }, { closed: false, shade: (p, n, u, v) => hairShade(p, u * 0.6, v) * lerp(0.85, 1.05, v) });
  }
  if (style === 'bun') {
    const by = hat ? 0.062 : 0.168, bx = hat ? -0.122 : -0.088;
    g.grid(N(18), N(10), (u, v, q) => {
      const a = u * Math.PI * 2, e = (v - 0.5) * Math.PI;
      const r = 0.036 * (1 + 0.09 * Math.sin(a * 5 + e * 5) + 0.05 * noise(a * 3, e * 4, 1));
      q[0] = bx - Math.sin(e) * r * 0.86;
      q[1] = by + Math.cos(e) * Math.sin(a) * r;
      q[2] = Math.cos(e) * Math.cos(a) * r;
    }, { flip: true, shade: (p, n, u, v) => hairShade(p, u * 0.4 + v * 0.3, v) });
  }
  return g.build();
}
// a full beard: off the jaw and the lip, clear of the mouth
function beardMask(p) {
  const az = Math.abs(p[2]);
  if (p[0] < -0.012) return 0;
  const front = ss(0.02, 0.085, p[0]);
  let top = lerp(0.058, 0.012, front);
  top = lerp(top, 0.0315, front * (1 - ss(0.016, 0.03, az))); // moustache
  let m = ss(top + 0.006, top - 0.009, p[1]) * ss(-0.02, 0.004, p[0]);
  const lip = ((p[1] - 0.0115) / 0.0092) ** 2 + (az / 0.0225) ** 2;
  m *= ss(0.75, 1.35, lip);
  m *= ss(-0.075, -0.05, p[1] + (p[0] - 0.03) * 0.2);
  return m;
}
function buildBeard() {
  const g = new Geo();
  const nu = N(40), nv = N(28);
  const ray = { o: 0, d: 0 }, ok = [];
  g.grid(nu, nv, (u, v, q) => {
    const a = (u - 0.5) * 3.5;
    headRay(a, lerp(0.5, 0.9, v), ray);
    const r = trace(face, ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], 0.2);
    const p = along(ray.o, ray.d, r), m = beardMask(p);
    const t = m * (0.0065 + 0.006 * ss(0.01, -0.03, p[1])) * (1 + 0.35 * noise(p[0] * 130, p[1] * 60, p[2] * 130)) - 0.002 * (1 - ss(0, 0.25, m));
    ok.push(m);
    const e = along(ray.o, ray.d, r + t);
    q[0] = e[0];
    q[1] = e[1];
    q[2] = e[2];
  }, {
    closed: false,
    keep: (u, v) => {
      const i = Math.floor(u * nu), j = Math.floor(v * nv), n = nu + 1;
      return ok[j * n + i] > 0.02 || ok[j * n + i + 1] > 0.02 || ok[(j + 1) * n + i] > 0.02 || ok[(j + 1) * n + i + 1] > 0.02;
    },
    shade: (p, n, u, v) => clamp(0.86 + 0.35 * noise(p[0] * 220, p[1] * 70, p[2] * 220), 0.5, 1.2),
  });
  return g.build();
}

// ------------------------------------------------------------------ hats
// the line a hat sits on: round the skull, over the hair
const hatRing = (a, grow) => [-0.008 + Math.cos(a) * (0.1015 + grow), Math.sin(a) * (0.081 + grow)];
// a peaked cap (built peak to the front): six panels, a curved peak
export const CAP_Y = 0.121;
function buildCap() {
  const crown = new Geo();
  const nu = N(36), nv = N(12);
  crown.grid(nu, nv, (u, v, q) => {
    const a = u * Math.PI * 2, c = Math.cos(a);
    const front = ss(0.1, 0.9, c);
    const w = v < 0.06 ? 0 : (v - 0.06) / 0.94;
    // (up the panels, then over: squarer at the front)
    const t = w * Math.PI * 0.5;
    const rr = Math.pow(Math.max(0, Math.cos(t)), 0.74 - 0.1 * front), h = Math.pow(Math.sin(t), 0.94);
    const [x, z] = hatRing(a, 0.0058);
    const seam = Math.pow(Math.abs(Math.cos(a * 3)), 22) * 0.0011 * ss(0, 0.2, w);
    const k = rr * (1 + 0.012 * Math.sin(a * 6 + 1) * w * (1 - front)) - seam * 9;
    q[0] = -0.008 + (x + 0.008) * k;
    q[1] = CAP_Y - 0.006 * (1 - c) * (1 - w) + h * (0.087 + 0.008 * front * (1 - w * w)) + (v < 0.03 ? 0.008 : 0);
    q[2] = z * k;
    if (v < 0.03) {
      q[0] = -0.008 + (q[0] + 0.008) * 0.95;
      q[2] *= 0.95;
    }
  }, {
    flip: true, vs: (v) => (v < 0.5 / nv ? 0 : v < 1.5 / nv ? 0.06 : lerp(0.06, 1, (v * nv - 1) / (nv - 1))),
    uv: (u, v) => [1 - u, clamp((v - 0.06) / 0.94, 0, 1) * 0.74],
    shade: (p, n, u, v) => (v < 0.03 ? 0.35 : 0.82 + 0.18 * ss(0.05, 0.4, v)),
  });
  // the button on top
  crown.grid(10, 4, (u, v, q) => {
    const a = u * Math.PI * 2, e = v * Math.PI * 0.5;
    q[0] = -0.008 + Math.sin(e) * Math.cos(a) * 0.0075;
    q[1] = CAP_Y + 0.085 + 0.004 * Math.cos(e);
    q[2] = Math.sin(e) * Math.sin(a) * 0.0075;
  }, { flip: false, uv: () => [0.3, 0.6], shade: () => 0.9 });
  // the peak, top and underneath
  const bn = N(20);
  for (const under of [0, 1]) crown.grid(bn, 6, (u, v, q) => {
    const w = u * 2 - 1; // across
    const a = w * 1.12;
    const [x, z] = hatRing(a, 0.0048);
    const reach = 0.074 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(w), 3.1)), 0.55);
    const t = Math.min(v / 0.8333, 1), far = reach / 0.074;
    const edge = v > 0.96 ? 1 : 0;
    const zz = z * (1 + 0.06 * t);
    q[0] = x + reach * t - 0.004;
    q[2] = zz;
    q[1] = CAP_Y + 0.0015 + (0.004 * t - 0.012 * t * t) * far - 2.2 * zz * zz * (0.4 + 0.6 * t * far) + 0.003 * (1 - Math.abs(w)) - (under ? 0.0032 * far : 0) - (edge && !under ? 0.0016 * far : 0) + (edge && under ? 0.0016 * far : 0);
  }, {
    closed: false, flip: !under,
    uv: (u, v) => [under ? 0.06 + u * 0.4 : 0.54 + u * 0.4, 0.78 + v * 0.2],
    shade: (p, n, u, v) => (under ? 0.4 : 0.7 + 0.3 * ss(0, 0.16, v)),
  });
  return crown.build();
}
function buildBucket() {
  const g = new Geo();
  g.grid(N(28), 15, (u, v, q) => {
    const a = u * Math.PI * 2;
    const [x, z] = hatRing(a, 0.007);
    // [out from the ring, y]: the brim's edge, up to the band, the crown
    const P = [[1.58, 0.083], [1.59, 0.0855], [1.42, 0.099], [1.2, 0.114], [1.04, 0.123], [1.0, 0.127], [1.0, 0.137], [0.985, 0.15], [0.96, 0.17], [0.92, 0.19], [0.88, 0.2], [0.85, 0.2045], [0.7, 0.208], [0.45, 0.211], [0.2, 0.2125], [0, 0.213]];
    const f = clamp(v * (P.length - 1), 0, P.length - 1.001), i = Math.floor(f), k = f - i;
    const r = lerp(P[i][0], P[i + 1][0], k), y = lerp(P[i][1], P[i + 1][1], k);
    const wob = r > 1.05 ? 0.005 * Math.sin(a * 3 + 1) * (r - 1) * 1.6 : 0.0015 * Math.sin(a * 7);
    q[0] = -0.008 + (x + 0.008) * r;
    q[1] = y + wob;
    q[2] = z * r;
  }, { flip: true, uv: (u, v) => [u, 0.05 + v * 0.65], shade: (p, n, u, v) => (v > 0.29 && v < 0.38 ? 0.6 : 0.92) });
  // (the underside of the brim)
  g.grid(N(28), 2, (u, v, q) => {
    const a = u * Math.PI * 2, [x, z] = hatRing(a, 0.007), r = lerp(1.575, 0.98, v);
    q[0] = -0.008 + (x + 0.008) * r;
    q[1] = lerp(0.0825, 0.121, v) + 0.005 * Math.sin(a * 3 + 1) * Math.max(0, r - 1) * 1.6;
    q[2] = z * r;
  }, { uv: () => [0.3, 0.3], shade: () => 0.45 });
  return g.build();
}
function buildBeanie() {
  const g = new Geo();
  g.grid(64, N(12), (u, v, q) => {
    const a = u * Math.PI * 2, c = Math.cos(a);
    const [x, z] = hatRing(a, 0.006);
    const rib = Math.cos(a * 32);
    let r, y;
    if (v < 0.4) {
      // the cuff, folded up
      const t = v / 0.4;
      r = 1.0 + 0.045 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.9) + 0.011 * rib;
      y = 0.108 + t * 0.043;
      if (t < 0.1) r -= 0.06;
    } else {
      const t = (v - 0.4) / 0.6, e = t * Math.PI * 0.5;
      r = 0.985 * Math.pow(Math.max(0, Math.cos(e)), 0.62) * (1 + 0.007 * rib * (1 - t));
      y = 0.148 + Math.sin(e) * 0.072;
    }
    q[0] = -0.008 + (x + 0.008) * r - 0.006 * ss(0.4, 1, v);
    q[1] = y + 0.005 * c;
    q[2] = z * r;
  }, { flip: true, uv: (u, v) => [u, 0.05 + v * 0.65], shade: (p, n, u, v) => (v < 0.03 ? 0.4 : v > 0.38 && v < 0.46 ? 0.62 : 0.86 + 0.14 * Math.cos(u * Math.PI * 2 * 32)) });
  return g.build();
}

// ------------------------------------------------------------------ sunglasses
// wraparounds: one curve round the brow, the lenses hanging from it
function buildShades() {
  const lens = new Geo(), frame = new Geo();
  const at = (w, h, o, q) => {
    // w: -1 (left temple) .. 1; h: -1 (bottom) .. 1; o: out from the face
    const s = Math.abs(w);
    const a = w * 1.2;
    const nose = Math.exp(-((s / 0.13) ** 2));
    const top = 0.0135 - 0.0035 * s * s, bot = -0.0185 + 0.0155 * nose + 0.0125 * Math.pow(s, 3);
    const y = lerp(bot, top, (h + 1) / 2);
    const R = 0.0785 + o;
    q[0] = 0.0325 + Math.cos(a) * R - 0.08 * y * y * 10 - y * 0.1;
    q[1] = 0.079 + y - 0.0015 * s;
    q[2] = Math.sin(a) * R * 1.035;
  };
  lens.grid(N(22), 4, (u, v, q) => at(u * 2 - 1, v * 2 - 1, 0.001 * (1 - (v * 2 - 1) ** 2), q), { closed: false, shade: () => 1 });
  // the top bar, and the arms back to the ears
  const tube = (n, path, r, ry) => frame.grid(5, n, (u, v, q) => {
    const c = [0, 0, 0], d = [0, 0, 0];
    path(v, c);
    path(Math.min(v + 0.01, 1), d);
    const e = [0, 0, 0];
    path(Math.max(v - 0.01, 0), e);
    const t = norm([d[0] - e[0], d[1] - e[1], d[2] - e[2]]);
    const s = norm(cross([0, 1, 0], t));
    const a = u * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    const k = v < 0.02 || v > 0.98 ? 0.5 : 1;
    for (let i = 0; i < 3; i++) q[i] = c[i] + s[i] * cs * r(v) * k;
    q[1] += sn * ry(v) * k;
  }, { flip: true, shade: () => 1 });
  tube(N(20), (v, c) => at(v * 2 - 1, 1.02, 0.0004, c), () => 0.0022, () => 0.0028);
  tube(N(20), (v, c) => at(v * 2 - 1, -1.0, 0.0004, c), () => 0.0014, () => 0.0014);
  for (const sg of [1, -1]) tube(8, (v, c) => {
    const b = [0, 0, 0];
    at(sg, 0.55, 0, b);
    c[0] = lerp(b[0], -0.022, v);
    c[1] = lerp(b[1], 0.089, v) + 0.002 * Math.sin(v * Math.PI) - 0.012 * ss(0.85, 1, v);
    c[2] = sg * lerp(Math.abs(b[2]), 0.0835, ss(0, 0.6, v));
  }, () => 0.0017, (v) => lerp(0.0052, 0.0024, v));
  return { lens: lens.build(), frame: frame.build() };
}

// ------------------------------------------------------------------ hands
// a finger: a tube through these points, round at the tip; the join with the
// palm is smoothed by shading it as one solid
function fingers(g, list, sdf, nseg, o) {
  for (const { p, r } of list) {
    const cv = new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
    const P = new THREE.Vector3(), T = new THREE.Vector3();
    const n = nseg;
    const side = norm(o.side);
    g.grid(N(7), n, (u, v, q) => {
      // (the last few rings close the tip)
      const e = v > 0.86 ? (v - 0.86) / 0.14 : 0;
      const w = v > 0.86 ? 0.9 + 0.1 * Math.sin(e * Math.PI * 0.5) : (v / 0.86) * 0.9;
      cv.getPointAt(clamp(w, 0, 1), P);
      cv.getTangentAt(clamp(w, 0, 1), T);
      const t = [T.x, T.y, T.z];
      const b = norm(cross(t, side)), s = norm(cross(b, t));
      const a = u * Math.PI * 2;
      const R = lerp(r[0], r[1], w) * (1 + 0.07 * Math.cos(w * Math.PI * 6)) * (e ? Math.cos(e * Math.PI * 0.497) : 1);
      for (let k = 0; k < 3; k++) q[k] = [P.x, P.y, P.z][k] + (s[k] * Math.cos(a) + b[k] * Math.sin(a) * 0.94) * R;
    }, { flip: true, shade: (pt, nn, u, v) => o.tone(pt, nn, v) });
  }
}
function handGeo(grip, ts) {
  const g = new Geo();
  const list = [];
  let palm;
  if (grip) {
    // round a handlebar (it runs along Z): the back of the hand on top, the
    // fingers over the front and under, the thumb round the back
    for (const [z, k, r] of [[0.031, 0.97, 0.0092], [0.0105, 1.04, 0.0096], [-0.0105, 1.0, 0.0092], [-0.0305, 0.9, 0.0082]]) {
      const pts = [];
      for (const a of [2.15, 1.72, 1.2, 0.55, -0.15, -0.85, -1.5]) {
        const R = 0.0275 * (a > 1.6 ? 1.12 : 1) * (0.94 + 0.06 * k);
        pts.push([Math.cos(a) * R, Math.sin(a) * R + 0.001, z * ts]);
      }
      list.push({ p: pts, r: [r * 1.12, r * 0.86] });
    }
    list.push({ p: [[-0.05, 0.016, 0.026 * ts], [-0.035, -0.002, 0.041 * ts], [-0.016, -0.02, 0.042 * ts], [0.008, -0.0285, 0.036 * ts]], r: [0.0135, 0.0095] });
    palm = (x, y, z) => {
      const c = 0.8, s = 0.6; // (tipped up to the knuckles)
      const X = (x + 0.034) * c + (y - 0.026) * s, Y = -(x + 0.034) * s + (y - 0.026) * c;
      let d = ell(X, Y, z, 0, 0, 0, 0.05, 0.0165, 0.043);
      d = smin(d, cap(x, y, z, -0.075, 0.035, 0, -0.045, 0.03, 0, 0.0265, 0.027), 0.02);
      return smin(d, ell(x, y, z * ts, -0.043, 0.012, 0.026, 0.026, 0.02, 0.02), 0.015);
    };
  } else {
    // hanging loose: the fingers curled a little
    for (const [z0, len, r, cu] of [[0.03, 0.074, 0.0092, 0.3], [0.0098, 0.083, 0.0096, 0.38], [-0.0105, 0.077, 0.0092, 0.46], [-0.0295, 0.061, 0.0082, 0.55]]) {
      const pts = [[0.07, 0.003, z0 * 0.88 * ts]];
      let x = 0.09, y = 0.002, a = -0.1 - cu * 0.35, z = z0;
      pts.push([x, y, z * ts]);
      for (const f of [0.44, 0.32, 0.24]) {
        a -= cu * 0.62;
        x += Math.cos(a) * len * f;
        y += Math.sin(a) * len * f;
        z *= 0.985;
        pts.push([x, y, z * ts]);
      }
      list.push({ p: pts, r: [r * 1.08, r * 0.84] });
    }
    list.push({ p: [[0.018, -0.006, 0.022 * ts], [0.042, -0.014, 0.042 * ts], [0.066, -0.022, 0.05 * ts], [0.09, -0.03, 0.048 * ts]], r: [0.0145, 0.0092] });
    palm = (x, y, z) => {
      let d = ell(x, y, z, 0.05, 0, 0, 0.056, 0.0165, 0.042);
      d = smin(d, cap(x, y, z, -0.022, 0, 0, 0.02, -0.001, 0, 0.0268, 0.0255), 0.022);
      return smin(d, ell(x, y, z * ts, 0.035, -0.008, 0.024, 0.03, 0.0165, 0.018), 0.016);
    };
  }
  const all = (x, y, z) => {
    let d = palm(x, y, z);
    for (const { p, r } of list) for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1], m = p.length - 1;
      d = smin(d, cap(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], lerp(r[0], r[1], i / m), lerp(r[0], r[1], (i + 1) / m)), 0.004);
    }
    return d;
  };
  const from = g.count;
  const tone = (p, n, v) => {
    const k = 1 + 0.05 * noise(p[0] * 60, p[1] * 60, p[2] * 60);
    // (redder at the knuckles and tips)
    const r = v > 0.8 ? 0.06 : 0.02;
    return [k, k * (1 - r), k * (1 - r)];
  };
  fingers(g, list, all, N(12), { side: grip ? [0, 0, 1] : [0, 0, 1], tone });
  const O = grip ? [-0.036, 0.024, 0] : [0.045, -0.001, 0], ax = grip ? norm([0.8, 0.6, 0]) : [1, 0, 0];
  const up = norm(cross([0, 0, 1], ax));
  g.grid(N(16), N(10), (u, v, q) => {
    const a = u * Math.PI * 2, e = (v - 0.5) * Math.PI;
    const d = [0, 1, 2].map((k) => ax[k] * Math.sin(e) + (up[k] * Math.sin(a) + (k === 2 ? Math.cos(a) : 0)) * Math.cos(e));
    const r = trace(palm, O[0], O[1], O[2], d[0], d[1], d[2], 0.1);
    for (let k = 0; k < 3; k++) q[k] = O[k] + d[k] * r;
  }, { flip: true, shade: (p, n) => tone(p, n, 0) });
  // one skin over all of it: shaded by the whole hand, darker in the gaps
  for (let i = from; i < g.count; i++) {
    const p = [g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]];
    const n = grad(all, p);
    g.n[i * 3] = n[0];
    g.n[i * 3 + 1] = n[1];
    g.n[i * 3 + 2] = n[2];
    let o = 0;
    for (const h of [0.004, 0.01, 0.02]) o += Math.max(0, h - all(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h));
    const s = clamp(1 - o * 17, 0.42, 1);
    for (let k = 0; k < 3; k++) g.c[i * 3 + k] *= s;
  }
  return g.build();
}

// ------------------------------------------------------------------ feet
// deck shoes: uv x picks the part (0.1 upper, 0.4 sole, 0.7 straps)
const FOOT = [[-0.128, 0.0, 0.0], [-0.122, 0.028, 0.05], [-0.105, 0.036, 0.066], [-0.075, 0.0385, 0.071], [-0.04, 0.0385, 0.066], [0.0, 0.0415, 0.05], [0.04, 0.0455, 0.036], [0.08, 0.046, 0.027], [0.11, 0.041, 0.022], [0.132, 0.03, 0.0165], [0.145, 0.0, 0.004]];
function footAt(x) {
  let i = 0;
  while (i < FOOT.length - 2 && x > FOOT[i + 1][0]) i++;
  const a = FOOT[i], b = FOOT[i + 1], k = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), e = i === 0 ? Math.sqrt(k) : i === FOOT.length - 2 ? 1 - Math.sqrt(1 - k) : k;
  return [lerp(a[1], b[1], e), lerp(a[2], b[2], e)];
}
const footX = (v) => {
  const t = (1 - Math.cos(v * Math.PI)) / 2;
  return lerp(-0.128, 0.145, lerp(t, v, 0.4));
};
// (the inside edge is straighter than the outside)
const footZ = (x, z) => z + 0.005 * Math.sin(((x + 0.13) / 0.275) * Math.PI);
function buildShoe() {
  const g = new Geo();
  const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  g.grid(N(16), N(18), (u, v, q) => {
    const x = footX(v), [w, h] = footAt(x), a = u * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const crease = 0.0014 * Math.sin(x * 150) * ss(0.03, 0.055, x) * ss(0.1, 0.07, x) * Math.max(0, s);
    q[0] = x;
    q[1] = s > 0 ? -0.03 + (h + 0.03) * pw(s, 0.8) + crease : -0.03 + 0.004 * s;
    q[2] = footZ(x, pw(c, 0.72) * w * (s > 0 ? 1 : 0.98));
  }, { flip: true, uv: () => [0.1, 0.5], shade: (p) => 0.72 + 0.28 * ss(-0.035, 0.0, p[1]) });
  // a sock line of padding round the ankle
  g.grid(N(16), 5, (u, v, q) => {
    const a = u * Math.PI * 2, b = v * Math.PI * 2;
    const R = 0.0365 + 0.0062 * Math.cos(b);
    q[0] = -0.062 + Math.cos(a) * R * 1.12;
    q[1] = 0.06 + 0.0085 * Math.sin(b) - Math.cos(a) * 0.01;
    q[2] = Math.sin(a) * R * 0.92;
  }, { flip: false, uv: () => [0.1, 0.5], shade: () => 0.6 });
  // the sole: outline, side wall, tread
  g.grid(N(24), 5, (u, v, q) => {
    const a = u * Math.PI * 2;
    const t = 0.5 - 0.5 * Math.cos(a), x = lerp(-0.133, 0.15, t);
    const w = (footAt(clamp(x, -0.1278, 0.1448))[0] + 0.0045) * (Math.sin(a) >= 0 ? 1 : -1);
    const r = [0, 0.94, 1, 1, 0.96, 0][Math.round(v * 5)], y = [-0.0475, -0.0475, -0.044, -0.026, -0.0235, -0.0235][Math.round(v * 5)];
    q[0] = 0.0085 + (x - 0.0085) * (0.98 + 0.02 * r) * (r ? r : 0.0);
    q[1] = y + 0.007 * ss(0.09, 0.15, x) * (r ? 1 : 0);
    q[2] = footZ(x, w) * r;
  }, { flip: false, uv: () => [0.4, 0.5], shade: () => 0.95 });
  // two straps over the instep
  for (const [x0, wd] of [[0.012, 0.011], [0.048, 0.011]]) g.grid(10, 3, (u, v, q) => {
    const a = lerp(0.12, Math.PI - 0.12, u);
    const x = x0 + lerp(-wd, wd, v), [w, h] = footAt(x);
    const o = v < 0.1 || v > 0.9 ? 0.0006 : 0.0034;
    q[0] = x;
    q[1] = -0.03 + (h + 0.03 + o) * pw(Math.sin(a), 0.8);
    q[2] = footZ(x, pw(Math.cos(a), 0.72) * (w + o));
  }, { closed: false, flip: true, uv: () => [0.7, 0.5], shade: () => 0.95 });
  return g.build();
}
// (barefoot: on a surfboard)
function buildBareFoot() {
  const g = new Geo();
  const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  g.grid(20, 18, (u, v, q) => {
    const x = lerp(-0.118, 0.1, (1 - Math.cos(v * Math.PI)) / 2), a = u * Math.PI * 2;
    const [w0, h0] = footAt(clamp(x, -0.12, 0.1));
    const w = w0 * (0.8 + 0.06 * ss(0, 0.08, x)) * Math.sqrt(clamp((0.1 - x) / 0.012, 0, 1)), h = (h0 * 0.86 - 0.004) * lerp(1, 0.5, ss(0.03, 0.1, x)) - 0.012 * ss(0.05, 0.1, x);
    const c = Math.cos(a), s = Math.sin(a);
    q[0] = x;
    q[1] = -0.03 + (s > 0 ? (h + 0.03) * pw(s, 0.85) : 0.014 * pw(s, 0.6) * (1 - 0.5 * Math.exp(-((x / 0.045) ** 2)) * ss(-0.2, 0.6, c)));
    q[2] = footZ(x, pw(c, 0.8) * w);
  }, { flip: true, shade: () => [1, 0.94, 0.92] });
  for (let i = 0; i < 5; i++) {
    const z = [0.027, 0.0105, -0.003, -0.0155, -0.027][i], L = [0.048, 0.047, 0.042, 0.035, 0.027][i], r = [0.0125, 0.0085, 0.008, 0.0077, 0.0077][i];
    g.grid(8, 6, (u, v, q) => {
      const a = u * Math.PI * 2, e = v * Math.PI * 0.5;
      q[0] = 0.088 - Math.abs(z) * 0.15 + Math.sin(e) * L;
      q[1] = -0.033 + Math.cos(e * 0.98) ** 0.4 * Math.sin(a) * r + 0.004 * Math.sin(e * 2);
      q[2] = z + 0.004 + Math.cos(e * 0.98) ** 0.4 * Math.cos(a) * r;
    }, { flip: true, shade: (p, n, uu, v) => (v > 0.8 ? [1.08, 0.98, 0.95] : [1, 0.9, 0.88]) });
  }
  return g.build();
}
// a motocross boot's foot
function buildBoot() {
  const g = new Geo();
  const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  g.grid(20, 20, (u, v, q) => {
    const x = lerp(-0.138, 0.158, v), a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const [w, h] = footAt(clamp(x * 0.92, -0.1279, 0.1449));
    const end = Math.pow(clamp(Math.min(x + 0.138, 0.158 - x) / 0.012, 0, 1), 0.5);
    const hh = Math.max(h, 0.03) + 0.012 + 0.02 * ss(0.0, -0.06, x);
    q[0] = x;
    q[1] = -0.03 + (s > 0 ? (hh + 0.03) * pw(s, 0.7) * (0.4 + 0.6 * end) : 0.004 * s);
    q[2] = pw(c, 0.62) * (Math.max(w, 0.03) + 0.0085) * (0.3 + 0.7 * end);
  }, { flip: true, uv: () => [0.1, 0.5], shade: (p) => 0.75 + 0.25 * ss(-0.03, 0, p[1]) });
  g.grid(24, 5, (u, v, q) => {
    const a = u * Math.PI * 2, x = lerp(-0.143, 0.163, 0.5 - 0.5 * Math.cos(a));
    const w = (Math.max(0.0, footAt(clamp(x * 0.9, -0.1279, 0.1449))[0]) + 0.0125) * (Math.sin(a) >= 0 ? 1 : -1) * Math.min(1, Math.abs(Math.sin(a)) * 3);
    const r = [0, 1, 1, 1, 0.97, 0][Math.round(v * 5)], y = [-0.051, -0.051, -0.048, -0.027, -0.024, -0.024][Math.round(v * 5)];
    q[0] = 0.01 + (x - 0.01) * r;
    q[1] = y;
    q[2] = w * r;
  }, { uv: () => [0.4, 0.5], shade: () => 0.12 });
  for (const x0 of [-0.008, 0.052]) g.grid(12, 3, (u, v, q) => {
    const a = lerp(0.05, Math.PI - 0.05, u), x = x0 + lerp(-0.013, 0.013, v), [w, h] = footAt(x * 0.92);
    const o = v < 0.1 || v > 0.9 ? 0.001 : 0.005;
    q[0] = x;
    q[1] = -0.03 + (Math.max(h, 0.03) + 0.042 + o) * pw(Math.sin(a), 0.7);
    q[2] = pw(Math.cos(a), 0.62) * (w + 0.0085 + o);
  }, { closed: false, flip: true, uv: () => [0.7, 0.5], shade: () => 0.14 });
  return g.build();
}

// ------------------------------------------------------------------ the motocross helmet
// shell (with a long chin bar and the eye port), peak, goggles
function buildHelmet() {
  const shell = new Geo(), trim = new Geo(), dark = new Geo(), lens = new Geo();
  const f = (x, y, z) => {
    const az = Math.abs(z);
    let d = ell(x, y, az, -0.012, 0.084, 0, 0.134, 0.128, 0.11);
    d = smin(d, ell(x, y, az, -0.034, 0.006, 0, 0.094, 0.08, 0.094), 0.05);
    // the chin bar: a wedge, narrowing to a square front
    const t = x - 0.02;
    let c = smax((az - (0.099 - 0.2 * t - 1.7 * t * t)) * 0.92, (y - 0.052 + 0.13 * t) * 0.97, 0.007);
    c = smax(c, (-0.07 + 0.2 * t - y) * 0.98, 0.014);
    c = smax(c, (x - 0.158 + 0.42 * Math.max(0, y - 0.0) + 0.55 * Math.max(0, -0.022 - y)) * 0.9, 0.008);
    c = smax(c, -0.03 - x, 0.02);
    return smin(d, c, 0.016);
  };
  const O = [0.01, 0.045, 0];
  const nu = 56, nv = 40;
  // (the eye port: a window in the grid)
  const A = 1.02, e0 = 0.47, e1 = 0.02;
  const port = (a, e) => Math.abs(a) < A && e < e0 && e > e1;
  const uu = (u) => u;
  shell.grid(nu, nv, (u, v, q) => {
    let a = u * Math.PI * 2, e = lerp(Math.PI / 2, -1.02, v);
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const r = traceIn(f, O[0], O[1], O[2], d[0], d[1], d[2], 0.3);
    for (let k = 0; k < 3; k++) q[k] = O[k] + d[k] * r;
  }, {
    us: uu,
    keep: (u, v) => !port(u > 0.5 ? (u - 1) * Math.PI * 2 : u * Math.PI * 2, lerp(Math.PI / 2, -1.02, v)),
    // (black along the bottom of it)
    shade: (p, n, u, v) => (v > 0.88 ? 0.05 : 1), flip: false,
  });
  // the rim round the port, and the dark inside it
  const rim = (t) => {
    // round the rectangle, 0..1
    const k = (t % 1) * 4, i = Math.floor(k), w = k - i;
    const sq = [[lerp(-1, 1, w), 1], [1, lerp(1, -1, w)], [lerp(1, -1, w), -1], [-1, lerp(-1, 1, w)]][i];
    return [sq[0] * A * 1.0, lerp(e1, e0, (sq[1] + 1) / 2)];
  };
  dark.grid(48, 4, (u, v, q) => {
    const [a, e] = rim(u);
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const r = traceIn(f, O[0], O[1], O[2], d[0], d[1], d[2], 0.3) + [0.003, 0.004, -0.001, -0.016, -0.03][Math.round(v * 4)];
    const m = [1.03, 1, 0.97, 0.96, 0.96][Math.round(v * 4)];
    for (let k = 0; k < 3; k++) q[k] = O[k] + d[k] * r * (k ? m : 1);
  }, { shade: () => 1, flip: true });
  // the grille in the chin bar, with a bar across it, and a slot each side
  const onBar = (y, z, out) => {
    // (straight in from the front)
    let x = 0.2;
    for (let i = 0; i < 40; i++) { const d = f(x, y, z); if (d < 0.0004) break; x -= d * 0.8; }
    return [x + out, y, z];
  };
  const patch = (G, y0, y1, za, zb, slant, out) => G.grid(8, 3, (u, v, q) => {
    const y = lerp(y0, y1, v), k = lerp(1, slant, v), p = onBar(y, lerp(za, zb, u) * k, out);
    q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
  }, { closed: false, flip: true, shade: () => 1 });
  patch(dark, -0.029, 0.007, -0.034, 0.034, 1.25, 0.0012);
  patch(trim, -0.0145, -0.0085, -0.037, 0.037, 1, 0.0032);
  // the peak: a ridge down the middle, up off the brow
  for (const un of [0, 1]) trim.grid(16, 8, (u, v, q) => {
    const w = u * 2 - 1, t = v;
    const z = w * lerp(0.096, 0.074, t);
    q[0] = lerp(0.075 - 0.05 * w * w, 0.225 - 0.028 * Math.pow(Math.abs(w), 3), t);
    q[1] = lerp(0.181, 0.214, t) - 0.016 * t * t - lerp(4.4, 2.6, t) * z * z + 0.006 * Math.exp(-((w / 0.3) ** 4)) - (un ? 0.004 : 0);
    q[2] = z;
  }, { closed: false, flip: !un, shade: () => (un ? 0.45 : 1) });
  // a stripe over the top, and the goggle strap round it
  trim.grid(4, 26, (u, v, q) => {
    const e = lerp(0.62, 2.75, v), z = (u * 2 - 1) * 0.021;
    const d = norm([Math.cos(e), Math.sin(e), z / 0.14]);
    const r = traceIn(f, O[0], O[1], O[2], d[0], d[1], d[2], 0.3) + 0.0012;
    for (let k = 0; k < 3; k++) q[k] = O[k] + d[k] * r;
  }, { closed: false, flip: true, shade: () => 1 });
  trim.grid(5, 36, (u, v, q) => {
    const a = lerp(A * 0.94, Math.PI * 2 - A * 0.94, v), e = 0.245 + (u - 0.5) * 0.22 - 0.05 * Math.cos(a);
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const r = traceIn(f, O[0], O[1], O[2], d[0], d[1], d[2], 0.3) + (u < 0.1 || u > 0.9 ? 0.0005 : 0.003);
    for (let k = 0; k < 3; k++) q[k] = O[k] + d[k] * r;
  }, { closed: false, shade: () => 0.85 });
  // goggles: the frame, the lens
  const gog = (w, h, o, q) => {
    const a = w * 0.93, R = 0.0965 + o;
    const nose = 0.013 * Math.exp(-((w / 0.16) ** 2)) * (h < 0 ? -h : 0);
    q[0] = 0.024 + Math.cos(a) * R;
    q[1] = 0.079 + h * 0.0325 + nose;
    q[2] = Math.sin(a) * R * 1.02;
  };
  lens.grid(18, 6, (u, v, q) => gog((u * 2 - 1) * 0.9, (v * 2 - 1) * 0.82, 0.004, q), { closed: false, shade: () => 1 });
  dark.grid(36, 4, (u, v, q) => {
    const a = u * Math.PI * 2, pw = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.5);
    const k = [0.86, 0.9, 1.0, 1.04, 1.0][Math.round(v * 4)], o = [0.004, 0.008, 0.007, 0.0, -0.02][Math.round(v * 4)];
    gog(pw(Math.cos(a)) * k * (k > 0.95 ? 1 : 1.03), pw(Math.sin(a)) * k * 1.02, o, q);
  }, { flip: false, shade: () => 1 });
  return { shell: shell.build(), trim: trim.build(), dark: dark.build(), lens: lens.build() };
}

// ------------------------------------------------------------------ made once
const CACHE = new Map();
const once = (k, f) => {
  if (!CACHE.has(k)) CACHE.set(k, f());
  return CACHE.get(k);
};
export const Body = {
  jacket: () => once('jacket', () => buildTop(false)),
  rash: () => once('rash', () => buildTop(true)),
  pfd: () => once('pfd', buildPfd),
  shorts: () => once('shorts', () => buildLegwear(false)),
  pants: () => once('pants', () => buildLegwear(true)),
  skin: (arms) => once('skin' + arms, () => buildSkin(arms)),
  boots: () => once('boots', buildBootShafts),
  head: () => once('head', buildHead),
  ears: () => once('ears', buildEars),
  eyes: () => once('eyes', buildEyes),
  lids: () => once('lids', buildLids),
  hair: (style, hat) => once('hair' + style + hat, () => buildHair(style, hat)),
  beard: () => once('beard', buildBeard),
  cap: () => once('cap', buildCap),
  bucket: () => once('bucket', buildBucket),
  beanie: () => once('beanie', buildBeanie),
  shades: () => once('shades', buildShades),
  hand: (grip, ts) => once('hand' + grip + ts, () => handGeo(grip, ts)),
  shoe: () => once('shoe', buildShoe),
  foot: () => once('foot', buildBareFoot),
  boot: () => once('boot', buildBoot),
  helmet: () => once('helmet', buildHelmet),
};

// ------------------------------------------------------------------ the bones
const _u = new THREE.Vector3(), _f = new THREE.Vector3(), _h = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qd = new THREE.Quaternion();
const _ma = new THREE.Matrix4();
const V3 = (p, sg = 1) => new THREE.Vector3(p[0], p[1], sg * p[2]);
// which way each limb points at rest, and the turn from its own axes
const LIMBS = [];
for (const sg of [-1, 1]) for (const [d1, d2] of [[D_UP, D_FO], [D_TH, D_SN]]) {
  const a = V3(d1, sg), b = V3(d2, sg), h = new THREE.Vector3().crossVectors(a, b).normalize();
  const inv = (d) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, h, new THREE.Vector3().crossVectors(d, h))).invert();
  LIMBS.push({ d: a, up: inv(a), lo: inv(b) });
}

export class Skel {
  constructor(group) {
    this.bones = [];
    const inv = [];
    for (let i = 0; i < BONES; i++) {
      const b = new THREE.Bone();
      b.position.set(...REST[i]);
      group.add(b);
      this.bones.push(b);
      inv.push(new THREE.Matrix4().makeTranslation(-REST[i][0], -REST[i][1], -REST[i][2]));
    }
    this.skeleton = new THREE.Skeleton(this.bones, inv);
    // each limb's joints, as rider.js last set them, and the way it hinges
    this.limb = [0, 1, 2, 3].map(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(0, -0.3, 0.1), c: new THREE.Vector3(0, -0.6, 0), h: new THREE.Vector3(0, 0, 1) }));
    this.dirty = true;
  }

  // which: 0 left arm, 1 left leg, 2 right arm, 3 right leg
  set(which, a, b, c) {
    const l = this.limb[which];
    l.a.copy(a);
    l.b.copy(b);
    l.c.copy(c);
    this.dirty = true;
  }

  // torso, head: where they are now
  pose(torso, head) {
    if (!this.dirty) return;
    this.dirty = false;
    const B = this.bones, tq = torso.quaternion;
    B[CHE].position.copy(torso.position);
    B[CHE].quaternion.copy(tq);
    B[HED].position.copy(head.position);
    B[HED].quaternion.copy(head.quaternion);
    // the pelvis tips back a little as the thighs come up (sat down), and
    // the small of the back bends between it and the chest
    _t.set(0, 0, 0);
    for (const i of [1, 3]) _t.add(_u.subVectors(this.limb[i].a, this.limb[i].b).normalize());
    _t.normalize();
    _u.set(0, 1, 0).applyQuaternion(tq);
    _f.copy(_u).lerp(_t, 0.24).normalize();
    _qa.setFromUnitVectors(_u, _f).multiply(tq);
    B[PEL].position.copy(torso.position);
    B[PEL].quaternion.copy(_qa);
    B[SPI].position.copy(torso.position);
    B[SPI].quaternion.copy(_qa).slerp(tq, 0.5);
    for (let k = 0; k < 4; k++) {
      const l = this.limb[k], R = LIMBS[k], i = ARM0 + k * 4;
      const root = k & 1 ? _qa : tq; // (legs hang from the pelvis, arms from the chest)
      _u.subVectors(l.b, l.a).normalize();
      _f.subVectors(l.c, l.b).normalize();
      _w.crossVectors(_u, _f);
      const bend = _w.length();
      if (bend > 0.003) l.h.copy(_w).normalize();
      // swung from the shoulder or hip with no twist of its own
      _h.copy(_u).applyQuaternion(_qi.copy(root).invert());
      B[i].position.copy(l.a);
      B[i].quaternion.setFromUnitVectors(R.d, _h).premultiply(root);
      // turned so the elbow or knee bends the right way
      _h.copy(l.h).addScaledVector(_u, -l.h.dot(_u)).normalize();
      _qb.setFromRotationMatrix(_ma.makeBasis(_u, _h, _w.crossVectors(_u, _h))).multiply(R.up);
      let off = 0;
      if (!(k & 1)) {
        // how far that twists the sleeve between the shoulder and the elbow.
        // An arm that is nearly straight has no need to, and the shoulder
        // takes its share (a sleeve wrung round in one place pinches shut)
        _qd.copy(B[i].quaternion).invert().multiply(_qb);
        let tw = 2 * Math.atan2(_qd.x * R.d.x + _qd.y * R.d.y + _qd.z * R.d.z, _qd.w);
        tw -= Math.PI * 2 * Math.round((tw - clamp(l.tw || 0, -1, 1)) / (Math.PI * 2));
        l.tw = tw;
        const to = clamp(tw * lerp(0.25, 1, ss(0.2, 0.75, bend)), -2.4, 2.4);
        off = to - tw;
        B[i].quaternion.multiply(_qd.setFromAxisAngle(R.d, to * 0.45));
        _qb.premultiply(_qd.setFromAxisAngle(_u, off));
      }
      B[i + 1].position.copy(l.b);
      B[i + 1].quaternion.copy(_qb);
      _h.copy(l.h).addScaledVector(_f, -l.h.dot(_f)).normalize();
      _qc.setFromRotationMatrix(_ma.makeBasis(_f, _h, _w.crossVectors(_f, _h))).multiply(R.lo);
      if (off) _qc.premultiply(_qd.setFromAxisAngle(_f, off));
      B[i + 3].position.copy(l.b);
      B[i + 3].quaternion.copy(_qc);
      B[i + 2].position.copy(l.b);
      B[i + 2].quaternion.copy(_qb).slerp(_qc, 0.5);
    }
  }

  dispose() {
    this.skeleton.dispose();
  }
}
