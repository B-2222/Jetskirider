// QUOKKA POINT: a green headland with a right-hand point break down its
// inside edge. The swell comes in past the tip of the point, starts to break
// there and peels along the point for about a minute, all the way into the
// bay behind it, where a long sand beach runs round to the next headland.
// The side of the point that faces the open sea is cliffs and deep water.
//
// Plain maths (no three.js): the terrain grid, the physics and the renderer
// all use it. Everything is laid out from the surf (which way the waves go,
// where they break, how fast the break runs along them), so the shore follows
// the wave. s = metres the way the waves travel, l = metres along their
// crests (to a surfer's right), both from the middle of the wave zone.

import { makeNoise2D, smoothstep, clamp, lerp } from './util.js';

const N = makeNoise2D(5151);
const sm = smoothstep;
// (round corners where two shores meet)
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);

// the break runs along the point this far off its waterline (m): close enough
// to see every rock, in 3 to 4 m of water
export const POINT_OFF = 75;
// the long wall's middling peel speed (surf.js: KINDS.long.vp)
const VP = 7.6;
// the side of the point that faces the sea: its inland normal (s, l). The
// two sides meet at the tip at about 70 degrees
const OUT_S = 0.416, OUT_L = 0.909;

export class PointLand {
  constructor(zone, surf) {
    this.size = 4096;
    this.res = 768;
    this.dx = Math.cos(zone.dir);
    this.dz = Math.sin(zone.dir);
    this.cx = zone.x;
    this.cz = zone.z;
    // the line the break runs along, from where the waves first break (out by
    // the tip): the wave's speed in, the break's speed across
    const k = Math.hypot(surf.c, VP);
    this.us = surf.c / k;
    this.ul = VP / k; // along the point
    this.ms = VP / k;
    this.ml = -surf.c / k; // square to it, toward the land
    const sb = surf.sBreak - 2;
    const secs = (surf.endS - 90 - sb) / surf.c; // how long the break runs for
    const half = (secs * VP * 0.93 - 12) / 2;
    this.t0 = [sb, -(half + 12)]; // where the break starts
    this.len = secs * k; // ... and how far it runs
    // the tip: on the waterline, a little further out to sea than the take-off
    this.tip = [this.t0[0] + this.ms * POINT_OFF - this.us * 70, this.t0[1] + this.ml * POINT_OFF - this.ul * 70];
    // the beach at the back of the bay (a crescent), and the next headland
    this.bayS = surf.endS + 45;
    this.bayL = 540;
    this.far = [surf.endS + 40, 1180, 340];
    this._o = {};
  }

  // (x, z) in the world to (s, l), and back
  sl(x, z) {
    const rx = x - this.cx, rz = z - this.cz;
    return [rx * this.dx + rz * this.dz, -rx * this.dz + rz * this.dx];
  }

  xz(s, l) {
    return [this.cx + this.dx * s - this.dz * l, this.cz + this.dz * s + this.dx * l];
  }

  // Where (x, z) is: o.d = metres inland from the waterline (negative: out to
  // sea), o.along = metres down the point from its tip, o.pt = 0..1 the point
  // (1) or the bay's beach (0), o.out = 0..1 the side of the point that faces
  // the open sea, o.tipK = 0..1 near the tip
  where(x, z, o = this._o) {
    const [s, l] = this.sl(x, z);
    const ps = s - this.tip[0], pl = l - this.tip[1];
    const along = ps * this.us + pl * this.ul;
    const wig = 9 * N.noise(along / 90, 3.1) + 3 * N.noise(along / 23, 7.7);
    const d1 = ps * this.ms + pl * this.ml + wig * sm(40, 160, along); // the inside of the point
    const d2 = ps * OUT_S + pl * OUT_L + 14 * N.noise(s / 70, l / 70); // the side that faces the sea
    const head = smin(d1, d2, 60);
    // the coast behind: the bay's crescent, and the open coast past the point
    const bay = this.bayS - 0.00042 * (l - this.bayL) * (l - this.bayL) + 8 * N.noise(l / 120, 5.5);
    const open = this.tip[0] + 300 + 30 * N.noise(l / 200, 9.2);
    const d3 = s - lerp(open, bay, sm(this.tip[1] - 260, this.tip[1] + 200, l));
    const d4 = this.far[2] * (1 + 0.18 * N.noise(s / 150, l / 150)) - Math.hypot(s - this.far[0], l - this.far[1]); // the next headland
    const land = smax(smax(head, d3, 110), d4, 90);
    o.d = land;
    o.s = s;
    o.l = l;
    o.along = along;
    // (which shore is nearest)
    o.pt = sm(-60, 60, head - d3) * (1 - sm(this.len - 140, this.len + 120, along));
    // (the further off the tip, the more gently the sea bed changes from one side to the other)
    const rt = Math.hypot(ps, pl);
    o.out = sm(-30 - 0.6 * rt, 50 + 0.6 * rt, d1 - d2) * sm(-60, 60, head - d3);
    o.tipK = 1 - sm(70, 300, rt);
    o.farK = sm(-80, 40, d4 - Math.max(head, d3));
    return o;
  }

  heightAt(x, z) {
    const o = this.where(x, z);
    const d = o.d;
    const rock = Math.max(o.pt * (1 - 0.75 * sm(this.len * 0.45, this.len * 0.9, o.along)), o.out, o.farK);
    const n = N.noise(x / 60, z / 60);
    if (d < 0) {
      const a = -d;
      // inside the point and in the bay the bottom shoals slowly (the break
      // runs in 3 to 4 m); the side that faces the sea drops away at once
      const calm = lerp(0.25 + 0.048 * a, 26, sm(60, 900, a));
      const open = lerp(1.0 + 0.16 * a, 26, sm(20, 220, a));
      let dep = lerp(calm, open, Math.max(o.out, 0.7 * o.farK));
      // a reef that is not flat, and boulders awash close in (never out where the break runs)
      dep += 0.35 * n * rock * sm(0, 30, a);
      dep -= 1.5 * Math.max(0, N.fbm(x / 9, z / 9, 2)) * rock * sm(26, 6, a);
      return -Math.max(dep, a > 30 ? 1.2 : -0.6);
    }
    // the bay: a beach face up to the berm, dry sand, dunes, bush behind
    let beach = 2.1 * sm(0, 38, d) + 0.02 * d * (1 - sm(0, 38, d)) + 0.5 * sm(40, 95, d);
    beach += sm(92, 128, d) * (5 + 3 * N.fbm(x / 70, z / 70, 3)) - sm(150, 200, d) * 2.2;
    // the point: a rock shelf at the waterline, a steep bank, the ridge of the headland
    let point = 0.5 + 1.5 * sm(0, 6, d) + 2.4 * sm(5, 28, d) * (1 + 0.35 * n);
    point += 0.9 * Math.max(0, N.fbm(x / 8, z / 8, 2)) * sm(14, 2, d);
    point += 62 * Math.pow(sm(10, 175, d), 1.1) * (0.74 + 0.45 * N.fbm(x / 170, z / 170, 3));
    // (cliffs on the side that faces the sea, and a bluff at the tip)
    point += 13 * sm(0, 14, d) * o.out + 9 * sm(6, 46, d) * o.tipK;
    let h = lerp(beach, point, rock);
    // the hills behind it all
    h += sm(150, 760, d) * (34 + 78 * (N.fbm(x / 420, z / 420, 3) * 0.5 + 0.5));
    return h;
  }

  // land colours: wet and dry rock, sand, grass, bush
  colorAt(x, z, h, slope, n, c) {
    const o = this.where(x, z);
    const d = o.d;
    const rock = Math.max(o.pt * (1 - 0.75 * sm(this.len * 0.45, this.len * 0.9, o.along)), o.out, o.farK);
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const wetSand = [0.17, 0.12, 0.07], sand = [0.5, 0.38, 0.2], wetRock = [0.035, 0.033, 0.032], dryRock = [0.13, 0.11, 0.095];
    const grass = [0.16, 0.24, 0.06], bush = [0.045, 0.085, 0.03], deep = [0.03, 0.06, 0.03];
    let shore = mix(wetSand, sand, sm(2, 14, d));
    shore = mix(shore, mix(wetRock, dryRock, sm(0.6, 5, h)), rock);
    let col = mix(shore, grass, sm(8, 30, d + 10 * (n - 0.5)) * rock + sm(100, 126, d + 12 * (n - 0.5)) * (1 - rock) * 0.85);
    col = mix(col, bush, sm(40, 150, d + 40 * (n - 0.5)) * rock + sm(150, 260, d + 30 * (n - 0.5)) * (1 - rock));
    col = mix(col, deep, sm(400, 1000, d) * 0.6 * n);
    // bare rock where it is steep
    col = mix(col, dryRock, sm(0.55, 0.95, slope) * sm(2, 7, h));
    if (h < -0.2) col = mix(mix([0.45, 0.37, 0.24], [0.1, 0.11, 0.09], rock), col, 0.2); // under the water: sand, or reef
    c.setRGB(col[0], col[1], col[2]);
  }
}
