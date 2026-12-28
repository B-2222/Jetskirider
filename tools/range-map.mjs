// Draws the Ironbark Range from above (a PNG): hill shading, the tracks in
// their grade colours with a dot every 100 m, the gates, and the height
// profile of each track underneath.
//   node tools/range-map.mjs out.png [x0 z0 x1 z1] [px]
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { RangeLand, GRADES } from '../src/rangeland.js';

const [out = 'range-map.png', X0 = -2048, Z0 = -2048, X1 = 2048, Z1 = 2048, PX = 1024] = process.argv.slice(2);
const x0 = +X0, z0 = +Z0, x1 = +X1, z1 = +Z1, W = +PX, H = Math.round((W * (z1 - z0)) / (x1 - x0));
const t0 = Date.now();
const L = new RangeLand();
const tBuild = Date.now() - t0;
const PROF = 150 * L.tracks.length;
const img = new Uint8Array(W * (H + PROF) * 3);
const set = (x, y, r, g, b) => {
  if (x < 0 || y < 0 || x >= W || y >= H + PROF) return;
  const o = (y * W + x) * 3;
  img[o] = r;
  img[o + 1] = g;
  img[o + 2] = b;
};
const m = (x1 - x0) / W; // metres a pixel
const c = { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } };
let lo = 1e9, hi = -1e9;
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) {
    const x = x0 + (i + 0.5) * m, z = z0 + (j + 0.5) * m;
    const h = Math.max(L.heightAt(x, z), L.rockAt(x, z));
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    const e = Math.max(1, m);
    const dx = (L.heightAt(x + e, z) - L.heightAt(x - e, z)) / (2 * e), dz = (L.heightAt(x, z + e) - L.heightAt(x, z - e)) / (2 * e);
    L.colorAt(x, z, h, Math.hypot(dx, dz), 0.5, c);
    let sh = clamp01(0.62 + 0.9 * (-dx * 0.7 - dz * 0.5));
    // contours every 10 m
    const cl = Math.abs(((h / 10) % 1) - 0.5) > 0.5 - 0.06 * Math.hypot(dx, dz) * (10 / Math.max(m, 0.01)) / 10 - 0.012 ? 0.8 : 1;
    let r = Math.pow(c.r, 0.45) * 255 * sh * cl, g = Math.pow(c.g, 0.45) * 255 * sh * cl, b = Math.pow(c.b, 0.45) * 255 * sh * cl;
    if (h < 0) (r = 40), (g = 110 + h * 6), (b = 150 + h * 6);
    else if (L.pondAt(x, z) > h) (r = 120), (g = 90), (b = 50);
    set(i, j, r, g, b);
  }
}
function clamp01(v) { return v < 0 ? 0 : v > 1.25 ? 1.25 : v; }
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const dot = (x, z, rad, col) => {
  const i = Math.round((x - x0) / m), j = Math.round((z - z0) / m);
  for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) if (a * a + b * b <= rad * rad) set(i + a, j + b, ...col);
};
L.tracks.forEach((T, ti) => {
  const col = hex(GRADES[T.grade].col);
  for (let s = 0; s <= T.L; s += Math.max(0.5, m * 0.5)) {
    const p = L.trackPoint(T, s);
    dot(p.x, p.z, m < 1 ? 0 : 1, col);
  }
  for (let s = 0; s <= T.L; s += 100) {
    const p = L.trackPoint(T, s);
    dot(p.x, p.z, s % 500 === 0 ? 4 : 2, s % 500 === 0 ? [255, 255, 255] : [255, 230, 60]);
  }
  for (const Z of T.zones) if (Z.p.name) { const p = L.trackPoint(T, Z.s0); dot(p.x, p.z, 3, [255, 60, 200]); }
  // the profile: height against distance
  const y0 = H + ti * 150, yb = y0 + 140;
  let tl = 1e9, th = -1e9;
  for (let i = 0; i < T.n; i++) (tl = Math.min(tl, T.hs[i])), (th = Math.max(th, T.hs[i]));
  for (let i = 0; i < W; i++) {
    const s = (i / W) * T.L;
    const p = L.trackPoint(T, s);
    const y = Math.round(yb - ((p.y - tl) / Math.max(20, th - tl)) * 125);
    for (let yy = y; yy <= yb; yy++) set(i, yy, col[0] * 0.5 + 90, col[1] * 0.5 + 90, col[2] * 0.5 + 90);
    const g = L.heightAt(p.x, p.z);
    const yg = Math.round(yb - ((g - tl) / Math.max(20, th - tl)) * 125);
    set(i, yg, 255, 255, 255);
    if (Math.round(s / 100) !== Math.round(((i - 1) / W) * T.L / 100)) for (let yy = y0; yy < yb; yy += 3) set(i, yy, 60, 60, 60);
    const Z = T.zi[L.indexAt(T, s)] >= 0 ? L.zones[T.zi[L.indexAt(T, s)]] : null;
    if (Z) for (let yy = yb + 2; yy < yb + 7; yy++) set(i, yy, Z.p.slot ? 180 : Z.p.washout ? 255 : Z.p.steps || Z.p.rocks ? 120 : 60, Z.p.whoops ? 220 : 120, Z.p.pond ? 255 : 40);
  }
  console.log(T.id.padEnd(8), 'L', Math.round(T.L), 'm  height', tl.toFixed(0), 'to', th.toFixed(0), ' ends at', T.xs[T.n - 1].toFixed(0), T.zs[T.n - 1].toFixed(0), ' zones', T.zones.length, ' gates', (L.courses.find((c) => c.id === T.id) || { gates: [] }).gates.length);
});
// PNG
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cc = Buffer.alloc(4); cc.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cc]); };
const HH = H + PROF;
const raw = Buffer.alloc((W * 3 + 1) * HH);
for (let y = 0; y < HH; y++) { raw[y * (W * 3 + 1)] = 0; Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1); }
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(HH, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('land built in', tBuild, 'ms; heights', lo.toFixed(0), 'to', hi.toFixed(0), '; rocks', L.rocks.length, 'slabs', L.slabs.length, 'ponds', L.ponds.length, '→', out);
