// Breaking surf for the wave zone. Pure JS (no three.js) so physics can use it.
//
// Waves arrive in sets with lulls between them. Each one is a finite crest
// (a peak with shoulders that fade out, so there are gaps either side) that
// travels across the zone, steepens as it shoals, then breaks: it pitches at
// the peak and peels outward in both directions (an A-frame).
//
// Where it is about to break the face hollows out into a bowl, up to 70
// degrees at the top. At the peel point the top of the wave is thrown forward
// as a thick lip: a jet of water that arcs over and lands a wave height and a
// half ahead, leaving a tube open between it and the face. Further back the
// tube fills with white water and falls in on itself, and what is left is a
// rolling bore that slowly runs out of energy.
//
// The water you ride on (the face, the bowl, the bore) is a height at each
// point: eval(). The lip over it is worked out from the same numbers, here
// for the physics (the roof of the tube) and in breakers.js for the picture.
//
// Everything is a pure function of time, so the physics, the GPU and the
// wave meshes all agree on exactly where every wave is.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const WAVE_ZONE = { x: 900, z: -950, rIn: 190, rOut: 340, dir: 2.45 };

export const SURF = {
  c: 8.5, // wave speed, m/s
  vPeel: 7.5, // how fast the break runs along the crest, m/s
  curl: 18, // distance behind the peel point that the tube stays open, m
  A0: 3.0, // face height at the break, m
  setN: 4, // waves per set
  gap: 10.5, // seconds between waves in a set
  lull: 24, // seconds of calm between sets
  spawnS: -390, // where waves appear (along their travel axis, from the zone centre)
  endS: 380,
  sBreak: -15, // roughly where they break
  max: 8, // most waves alive at once
  faceK: 1, // face and back widths (x): a map of giant waves needs longer ones
  // which kinds of wave (KINDS below) the map gets, one after the other: a
  // set at a time, or wave by wave where the sea is a mess (messy)
  mix: ['aframe'],
  messy: false,
  way: 0, // which way its one-way waves peel: 1 right, -1 left, 0 the set's
  lenK: 1, // crest lengths (x): giants are longer
};
SURF.period = SURF.setN * SURF.gap + SURF.lull;
SURF.life = (SURF.endS - SURF.spawnS) / SURF.c;

// waves in a set build to the third and ease off again
// (a map with a different number of waves per set replaces this in place)
export const SET_SHAPE = [0.92, 1.0, 1.07, 0.97];

// ---- kinds of wave ------------------------------------------------------------
// Not every wave is the same shape. Each is one of these:
//   A-FRAME: a peak that is tallest in the middle and falls away to its
//     shoulders. It breaks both ways: go left or right.
//   POINT BREAK: a long even wall that starts breaking at one end and peels
//     all the way along, one way only, fast, with a long tube.
//   SLAB: short, thick and heavy. It stands up all at once out of deep water
//     over a trough below sea level, and throws a wide tube that runs fast.
//   WEDGE: a short steep peak a fifth taller than the rest of the set, gone
//     in a few seconds: a ramp for airs.
//   ROLLER: a long soft wave that crumbles from the top instead of throwing a
//     lip. No tube; slow, gentle and easy to stay on.
//   LONG WALL: a wave that starts breaking at one end and peels for as long
//     as the reef or the point runs: half a minute, a minute. Far longer
//     than a tube can stay open, so it comes in sections: a barrel, then an
//     open wall with no lip (room to turn, and to fly off the top), then the
//     next barrel.
// For each: peak = where the peak is along the crest (0 the middle, 1 right at
// one end, between: off to one side), half = half the crest's length (m,
// from..to), shift = how far the middle of the crest moves from wave to wave
// (m), pk = how much lower the crest is at its shoulders than at its peak,
// vp = how fast the break runs along the crest (m/s, from..to), tube = how
// long the tube stays open behind it (s), hol = how hollow the face (1 = the
// full bowl), lip = 1 if it throws a lip, amp and fw = its height and its
// length from front to back (x), tr = how deep the trough in front of it (x
// its height), fit = its crest is as long as the break has room to run on
// this map, sec = the length of one of its sections, a barrel and the open
// wall after it (m, from..to).
export const KINDS = {
  aframe: { id: 'aframe', name: 'A-FRAME', peak: 0, half: [48, 66], shift: 70, pk: 0.42, vp: [6.6, 7.4], tube: 2.4, hol: 1, lip: 1, amp: 1, fw: 1, tr: 0.1 },
  point: { id: 'point', name: 'POINT BREAK', peak: 1, half: [56, 66], shift: 16, pk: 0.1, vp: [7.6, 8.3], tube: 2.8, hol: 1, lip: 1, amp: 0.96, fw: 1.05, tr: 0.1 },
  slab: { id: 'slab', name: 'SLAB', peak: 0.5, half: [36, 48], shift: 10, pk: 0.25, vp: [8.2, 8.9], tube: 3.1, hol: 1, lip: 1, amp: 1.12, fw: 0.72, tr: 0.24 },
  wedge: { id: 'wedge', name: 'WEDGE', peak: 0, half: [30, 40], shift: 60, pk: 0.6, vp: [6.0, 6.8], tube: 2.0, hol: 1, lip: 1, amp: 1.22, fw: 0.85, tr: 0.14 },
  roller: { id: 'roller', name: 'ROLLER', peak: 0, half: [85, 120], shift: 30, pk: 0.18, vp: [5.6, 6.4], tube: 4.0, hol: 0.42, lip: 0, amp: 0.86, fw: 1.25, tr: 0.06 },
  long: { id: 'long', name: 'LONG WALL', peak: 1, fit: true, half: [56, 66], shift: 16, pk: 0.08, vp: [7.3, 7.9], tube: 2.8, hol: 1, lip: 1, amp: 0.96, fw: 1.05, tr: 0.1, sec: [124, 142] },
  // (Surf School's: the one plain wave its lessons were written on)
  plain: { id: 'plain', name: 'A-FRAME', plain: true, peak: 0, pk: 0, vp: [7.5, 7.5], tube: 2.4, hol: 1, lip: 1, amp: 1, fw: 1, tr: 0.1 },
};
// the break runs along one crest for no longer than this, s (the crest is cut
// to length). A barrel can outlast it: the tube is some 3 s long itself and
// carries on into the crest's fading end, so a perfect ride on a tall point
// break counts up to 24.6 s in one (the Bombie's peaks 23.3 s, a long wall's
// sections under 16 s). The BARREL leaderboard takes up to 26 s and the
// server looks twice over 25
const TUBE_MAX = 20;
// a long wall's sections: this much of each is barrel and the rest open wall,
// and the lip comes and goes over this many metres. (So its longest barrel is
// one section's: about 94 m of lip and the tube's own length, under 17 s)
const SEC_TUBE = 0.66, SEC_EDGE = 10;
// the surf is worked out this far from the middle of the wave zone, no further
const REACH = 560;

// ---- the shape of a breaking wave -------------------------------------------
// All of it in wave heights (across: the height of the wave; up: the height
// of the crest where you are), so a small wave is a big one scaled down.
const G = 9.81;
export const SHAPE = (() => {
  const etaR = 0.62; // the lip's root: this far up the face
  const sMax = 2.75; // the steepest the face gets (70 degrees), above the root
  const rho = 1.1; // the bowl under it: how tall its curve is for its width
  const xR = (1 - etaR) / sMax;
  const psiR = Math.atan(rho / sMax);
  const bB = etaR / (1 - Math.sin(psiR));
  const bA = bB / rho;
  const xE = xR + bA * Math.cos(psiR); // where the bowl has run out flat
  // the thrown lip: its top is the path of a jet leaving the crest (forward
  // and a little up, then falling), in units of sqrt(height / g)
  const vf = 0.89, vu = 0.25, land = 1.74;
  // the underside leaves the face lower down than the root and comes round to
  // meet the jet here (so the back of the tube is round, not a corner)
  const etaP = 0.45, aj = 0.55;
  const sP = 1 - etaP / bB, cP = Math.sqrt(1 - sP * sP);
  const xP = xE - bA * cP;
  const psiP = Math.asin(sP);
  const tl = Math.hypot(1, (rho * cP) / sP);
  const tPx = -1 / tl, tPy = (rho * cP) / sP / tl; // up the face at P
  const thick = (a) => 0.155 + (0.055 - 0.155) * smooth(0.5, 1.7, a);
  const nl = Math.hypot(aj - vu, vf);
  const jx = vf * aj - ((aj - vu) / nl) * thick(aj);
  const jy = 1 + vu * aj - 0.5 * aj * aj - (vf / nl) * thick(aj);
  const tJx = vf / nl, tJy = (vu - aj) / nl;
  return {
    etaR, sMax, rho, xR, bB, bA, xE, vf, vu, land, aj, etaP, xP, psiP, thick,
    // the round back of the tube: a curve from the face (P) to the jet (J)
    b1x: xP + 0.22 * tPx, b1y: 0.22 * tPy, // (b1y is added to the height at P)
    b2x: jx - 0.2 * tJx, b2y: jy - 0.2 * tJy, jx, jy,
    minA: 0.3, // a wave smaller than this has no lip to draw
    // where each wave's own mesh reaches (breakers.js): this far ahead of the
    // peel point and behind it along the crest, and from behind the crest (x
    // the back's width) to in front of it (x the height, plus)
    ahead: 40, behind: 40, backK: 0.4, frontK: 2.6, front0: 2,
    // the tube: the lip lets go of it (falls in) and the bore takes over
    fall0: 1.2, fall1: 1.7, bore0: 1.4, bore1: 1.95,
  };
})();

// the hollow face, 1 at the crest down to 0 where it runs out (x: wave heights
// in front of the crest)
function bowl(x) {
  if (x <= SHAPE.xR) return 1 - SHAPE.sMax * x;
  if (x >= SHAPE.xE) return 0;
  const c = (SHAPE.xE - x) / SHAPE.bA;
  return SHAPE.bB * (1 - Math.sqrt(1 - c * c));
}

const lerp = (a, b, t) => a + (b - a) * t;

function hash(k, s) {
  const x = Math.sin(k * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class Surf {
  constructor() {
    const d = WAVE_ZONE.dir;
    this.dx = Math.cos(d);
    this.dz = Math.sin(d);
    // crest axis (left/right along the wave)
    this.nx = -this.dz;
    this.nz = this.dx;
    this.cx = WAVE_ZONE.x;
    this.cz = WAVE_ZONE.z;
    this.waves = [];
    for (let i = 0; i < SURF.max; i++) {
      this.waves.push({ k: 0, sc: 0, amp: 0, faceW: 9, backW: 16, lp: 0, pd: -1, half: 90, lc: 0, sb: 0, big: 1, set: 0, kind: KINDS.aframe, way: 0, vp: 7.5, curl: 18, hol: 1, lip: 1, pk: 0, tr: 0.1, sec: 0, so: 0 });
    }
    // (Surf School: waves born before this time are the plain kind)
    this.plainUntil = -Infinity;
    this.count = 0;
    this._t = NaN;
    // GPU payload
    this.uA = new Float32Array(SURF.max * 4); // sc, amp, faceW, backW
    this.uB = new Float32Array(SURF.max * 4); // lp, pd, half, lc
    this.uC = new Float32Array([this.dx, this.dz, this.cx, this.cz]);
    this.uD = new Float32Array(SURF.max * 4); // vp, curl, hol, pk
    this.uE = new Float32Array(SURF.max * 4); // lip, tr, sec, so
    for (let i = 0; i < SURF.max; i++) {
      this.uD[i * 4] = 7.5;
      this.uD[i * 4 + 1] = 18;
    }
    this._o = {};
    this._c = {};
  }

  // Every set has a size. In each run of six sets (about six and a half
  // minutes) one is huge and two are bigger, in no fixed order, so a big one
  // is never far away but you cannot quite tell when.
  setScale(set) {
    // (Surf School: no big sets while you learn. calm 0..1 eases them in and out)
    return 1 + (this.setSize(set) - 1) * (1 - (this.calm || 0));
  }

  setSize(set) {
    // admin extras: every set huge, or this one set huge right now
    if (this.allHuge || set === this.forcedSet) return 1.8;
    const block = Math.floor(set / 6);
    const i = set - block * 6;
    const huge = Math.floor(hash(block, 7) * 6);
    const b1 = (huge + 1 + Math.floor(hash(block, 8) * 2)) % 6;
    const b2 = (huge + 3 + Math.floor(hash(block, 9) * 2)) % 6;
    return i === huge ? 1.8 : i === b1 || i === b2 ? 1.35 : 1.0;
  }

  spawnTime(k) {
    const set = Math.floor(k / SURF.setN);
    const i = k - set * SURF.setN;
    return set * SURF.period + i * SURF.gap + (hash(k, 1) - 0.5) * 2.4;
  }

  // which kind of wave (KINDS) wave k is: the map's own run of them, a set at
  // a time, or wave by wave where the sea is a mess
  kindOf(k, set) {
    if (this.spawnTime(k) < this.plainUntil) return KINDS.plain;
    const mix = SURF.mix, n = mix.length;
    const i = SURF.messy ? k : set;
    return KINDS[mix[((i % n) + n) % n]] || KINDS.aframe;
  }

  // how tall wave w's crest is at l metres along it (1 at its peak): it fades
  // out at its two ends, and is lower at its shoulders than at its peak
  env(w, l) {
    const e = 1 - smooth(w.half, w.half + 50, Math.abs(l - w.lc));
    return e <= 0 ? 0 : e * (1 - w.pk * smooth(0, 0.9 * w.half, Math.abs(l - w.lp)));
  }

  // how much of a lip wave w throws al metres along its crest from its peak
  // (0..1): all of it, or on a long wall a barrel and then an open wall, over
  // and over
  lipAt(w, al) {
    if (!w.sec) return w.lip;
    const u = (al + w.so) / w.sec, f = u - Math.floor(u), e = SEC_EDGE / w.sec;
    return w.lip * (1 - smooth(SEC_TUBE - e, SEC_TUBE, f) * (1 - smooth(1 - e, 1, f)));
  }

  // work out which waves are alive at time t and where they are
  update(t) {
    if (t === this._t) return;
    this._t = t;
    const kLo = Math.floor((t - SURF.life) / SURF.period) * SURF.setN - SURF.setN;
    const kHi = Math.floor(t / SURF.period) * SURF.setN + SURF.setN * 2;
    let n = 0;
    for (let k = kLo; k <= kHi && n < SURF.max; k++) {
      const age = t - this.spawnTime(k);
      if (age < 0 || age > SURF.life) continue;
      const w = this.waves[n++];
      const set = Math.floor(k / SURF.setN);
      const K = this.kindOf(k, set);
      const big = this.setScale(set);
      const sc = SURF.spawnS + SURF.c * age;
      // big waves feel the bottom sooner and break further out
      const sb = SURF.sBreak + (hash(k, 2) - 0.5) * 40 - (big - 1) * 40;
      const sh = smooth(SURF.spawnS, sb, sc);
      const fade = smooth(0, 9, age) * (1 - smooth(SURF.endS - 90, SURF.endS, sc));
      w.k = k;
      w.sc = sc;
      w.sb = sb;
      w.big = big;
      w.set = set;
      w.kind = K;
      w.amp = SURF.A0 * (0.85 + hash(k, 3) * 0.3) * big * SET_SHAPE[k - set * SURF.setN] * (0.45 + 0.55 * sh) * fade * K.amp;
      // (bigger waves are longer from front to back too)
      w.faceW = (9.5 - 5.6 * sh * sh) * (0.7 + 0.3 * big) * SURF.faceK * K.fw;
      w.backW = 17 * (0.7 + 0.3 * big) * Math.min(SURF.faceK, 1.6);
      w.vp = lerp(K.vp[0], K.vp[1], hash(k, 13));
      w.curl = w.vp * K.tube;
      w.hol = K.hol;
      w.lip = K.lip;
      w.pk = K.pk;
      w.tr = K.tr;
      if (K.plain) {
        w.way = 0;
        w.sec = w.so = 0;
        w.lp = (hash(k, 4) - 0.5) * 100; // where it peaks
        w.lc = w.lp * 0.4 + (hash(k, 5) - 0.5) * 30; // middle of the crest
        w.half = 65 + hash(k, 6) * 55; // half the crest length before it fades
      } else {
        // which way a one-way wave peels: the map's, or the set's
        const way = K.peak > 0 ? SURF.way || (hash(SURF.messy ? k : set, 12) < 0.5 ? -1 : 1) : 0;
        // the furthest the break can run from the peak, so the longest tube
        // there could be: the crest is no longer than that allows
        const far = TUBE_MAX * w.vp - 25;
        let half = lerp(K.half[0], K.half[1], hash(k, 6)) * SURF.lenK;
        // (a long wall: as long as the break has room to run before the wave
        // dies at the end of the zone, and no longer than the zone is wide)
        if (K.fit) {
          const run = ((SURF.endS - 90 - sb) / SURF.c) * w.vp;
          const room = Math.sqrt(Math.max(0, REACH * REACH - Math.max(SURF.spawnS * SURF.spawnS, SURF.endS * SURF.endS))) - 50 - K.shift / 2;
          half = Math.max(half, Math.min((run * (0.88 + 0.1 * hash(k, 6)) - 12) / 2, room));
        }
        let off; // the peak, from the middle of the crest
        if (K.peak >= 1) {
          // (one in sections is as long as it likes: no one barrel of it is)
          if (!K.sec) half = Math.min(half, (far - 12) / 2);
          off = -way * (half + 12);
        } else if (K.peak > 0) {
          const f = K.peak * (0.8 + 0.4 * hash(k, 4));
          half = Math.min(half, far / (1 + f));
          off = -way * half * f;
        } else {
          half = Math.min(half, far / 1.25);
          off = (hash(k, 4) - 0.5) * half * 0.5;
        }
        w.way = way;
        w.half = half;
        // (in sections only if it is longer than one tube may be)
        w.sec = K.sec && 2 * half + 12 > far ? lerp(K.sec[0], K.sec[1], hash(k, 14)) : 0;
        w.so = w.sec * hash(k, 15);
        w.lc = (hash(k, 5) - 0.5) * K.shift; // middle of the crest
        w.lp = w.lc + off; // where it peaks
      }
      w.pd = sc > sb ? ((sc - sb) / SURF.c) * w.vp : -1;
    }
    // (SURF.off: a test start with no surf at all: probe.js)
    this.count = SURF.off ? 0 : n;
  }

  pack(t) {
    this.update(t);
    for (let i = 0; i < SURF.max; i++) {
      const w = this.waves[i];
      const on = i < this.count;
      this.uA[i * 4] = w.sc;
      this.uA[i * 4 + 1] = on ? w.amp : 0;
      this.uA[i * 4 + 2] = w.faceW;
      this.uA[i * 4 + 3] = w.backW;
      this.uB[i * 4] = w.lp;
      this.uB[i * 4 + 1] = w.pd;
      this.uB[i * 4 + 2] = w.half;
      this.uB[i * 4 + 3] = w.lc;
      this.uD[i * 4] = w.vp;
      this.uD[i * 4 + 1] = w.curl;
      this.uD[i * 4 + 2] = w.hol;
      this.uD[i * 4 + 3] = w.pk;
      this.uE[i * 4] = w.lip;
      this.uE[i * 4 + 1] = w.tr;
      this.uE[i * 4 + 2] = w.sec;
      this.uE[i * 4 + 3] = w.so;
    }
  }

  // Height of the surf at (x, z): the water you can ride on. Also, for the
  // wave that matters most there: out.foam = whitewater, out.q = how far into
  // the breaking section (0 at the peel point, 1 = the tube's length, the bore
  // by 2; -1 where nothing has broken), out.d = metres behind the peel point
  // (negative ahead of it), out.sl = metres in front of that wave's crest,
  // out.k = how hollow the face is (0..1), out.kl = how much of a lip it
  // throws (0..1), out.A and out.H = that wave's height and its crest's height
  // where you are, out.reach = how far in front of the crest the lip lands,
  // out.w = the wave itself.
  eval(x, z, t, out = this._o) {
    out.h = 0;
    out.foam = 0;
    out.q = -1;
    out.d = -1e9;
    out.sl = 0;
    out.k = 0;
    out.kl = 0;
    out.A = 0;
    out.H = 0;
    out.reach = 0;
    out.w = null;
    const rx = x - this.cx;
    const rz = z - this.cz;
    if (rx * rx + rz * rz > REACH * REACH) return out;
    this.update(t);
    const s = rx * this.dx + rz * this.dz;
    const l = rx * this.nx + rz * this.nz;
    let best = 0;
    for (let i = 0; i < this.count; i++) {
      const w = this.waves[i];
      const sl = s - w.sc;
      // (long enough both ways that the trough and back have died out: a
      // giant wave's are long)
      if (sl < -Math.max(95, 3.6 * w.backW) || sl > Math.max(70, 5.2 * Math.max(w.faceW, 1.05 * w.amp))) continue;
      const env = this.env(w, l);
      if (env <= 0) continue;
      const al = Math.abs(l - w.lp);
      // how hollow: the section about to break stands up into a bowl, and
      // stays one under the open tube (eased in as the wave starts to break:
      // all at once, a giant's face would jolt you off). A soft wave only
      // goes part of the way there
      const kr = w.pd >= 0 ? (al > w.pd ? 1 - smooth(0, 40, al - w.pd) : 1) * smooth(0, 7, w.pd) : 0;
      const k = kr * w.hol;
      const lv = w.sec ? this.lipAt(w, al) : w.lip;
      const fw = w.faceW;
      const Aw = Math.max(w.amp, 0.3);
      const ct = 2.2 * fw + (1.3 * Aw - 2.2 * fw) * k;
      const wt = 1.4 * fw + (0.6 * Aw - 1.4 * fw) * k;
      const tr = (sl - ct) / wt;
      let g;
      if (sl > 0) {
        g = Math.exp(-(sl * sl) / (fw * fw));
        if (k > 0) g += (bowl(sl / Aw) - g) * k;
      } else g = Math.exp(-(sl * sl) / (w.backW * w.backW));
      let h = w.amp * (g - w.tr * Math.exp(-tr * tr));
      let foam = 0;
      const d = w.pd >= 0 ? w.pd - al : -1e9;
      if (d > 0) {
        const q = d / w.curl;
        const tl = d / w.vp;
        // the tube falls in: a rolling bore of white water
        const c = smooth(SHAPE.bore0, SHAPE.bore1, q);
        if (c > 0) {
          const sw = Math.max(Aw, 1) / 2.4;
          const sp = sl > 0 ? Math.exp(-(sl * sl) / (25 * sw)) : Math.exp(-(sl * sl) / (121 * sw));
          h += (w.amp * 0.5 * Math.exp(-tl / 18) * sp - h) * c;
        }
        const fs = (sl + 3) / 9;
        foam = c * Math.exp(-tl / 26) * Math.exp(-fs * fs);
        // the white water the lip churns up where it lands, drawn back up
        // into the tube until it fills it
        const ql = (SHAPE.land * Math.sqrt(Aw / G) * w.vp) / w.curl;
        const xh = sl / Aw;
        const back = 1.3 + (0.2 - 1.3) * smooth(ql, 1.25, q);
        const fl = lv * smooth(ql * 0.9, ql * 1.15, q) * smooth(back - 0.25, back + 0.15, xh) * (1 - smooth(1.7, 2.3, xh)) * (1 - c);
        if (fl > foam) foam = fl;
        // a wave with no lip spills: white water tumbling down its face from
        // the crest, further down the longer it has been breaking
        if (lv < 1) {
          const reach = 0.25 + 1.1 * smooth(0, 1.4, q);
          const sp = (1 - lv) * smooth(0, 0.25, q) * (1 - c) * smooth(-0.25, 0, xh) * (1 - smooth(reach - 0.2, reach + 0.1, xh));
          if (sp > foam) foam = sp;
        }
      }
      out.h += h * env;
      if (foam * env > out.foam) out.foam = foam * env;
      // the wave that matters here: the one whose crest stands tallest over you
      const score = w.amp * env * Math.exp(-Math.abs(sl) / (6 * Aw + 20));
      if (score > best) {
        best = score;
        out.w = w;
        out.sl = sl;
        out.k = k;
        out.kl = kr * lv;
        out.A = Aw;
        out.H = w.amp * env;
        out.d = d;
        out.q = d > 0 && d < 2 * w.curl ? d / w.curl : -1;
        out.reach = d > 0 ? SHAPE.vf * SHAPE.land * Aw * env : 0;
      }
    }
    return out;
  }

  height(x, z, t) {
    return this.eval(x, z, t).h;
  }

  // Highest the surf can be anywhere right now (for spray collision bounds)
  maxAmp(t) {
    this.update(t);
    let m = 0;
    for (let i = 0; i < this.count; i++) m = Math.max(m, this.waves[i].amp);
    return m;
  }

  // The thrown lip over (x, z). out.roof and out.top = the height of its
  // underside and of its top there (over the still sea, as eval's h is), or
  // roof = Infinity where there is nothing overhead. out.fall = 0..1, how far
  // down its fall the lip is there (1 = about to land), out.open = 0..1, how
  // much of the tube is still standing.
  canopy(x, z, t, out = this._c) {
    out.roof = Infinity;
    out.top = 0;
    out.fall = 0;
    out.open = 0;
    const e = this.eval(x, z, t, this._e || (this._e = {}));
    out.e = e;
    const w = e.w;
    if (!w || e.d <= 0 || e.H < SHAPE.minA) return out;
    const A = e.A;
    const xh = e.sl / A;
    if (xh < 0.19) return out;
    const tip = Math.min(e.d / w.vp / Math.sqrt(A / G), SHAPE.land + 0.1);
    const lipK = e.kl * smooth(SHAPE.minA, 2 * SHAPE.minA, e.H) * (1 - smooth(SHAPE.fall0, SHAPE.fall1, e.q < 0 ? 9 : e.q));
    if (lipK < 0.5 || tip < 0.2) return out;
    const { vf, vu, aj } = SHAPE;
    // the top of the lip straight overhead
    const at = xh / vf;
    if (at > tip) return out;
    // ... and its underside (a couple of steps to the point that is overhead)
    let a = at;
    for (let i = 0; i < 2; i++) {
      const nl = Math.hypot(a - vu, vf);
      a = Math.min(tip, (xh + ((a - vu) / nl) * SHAPE.thick(a)) / vf);
    }
    let roof;
    if (a >= aj) roof = 1 + vu * a - 0.5 * a * a - (vf / Math.hypot(a - vu, vf)) * SHAPE.thick(a);
    else roof = SHAPE.etaP + (SHAPE.jy - SHAPE.etaP) * smooth(0.15, 1, (xh - 0.19) / (SHAPE.jx - 0.19));
    out.roof = e.H * roof * lipK;
    out.top = e.H * (1 + vu * at - 0.5 * at * at);
    out.fall = smooth(0.5, SHAPE.land, a);
    out.open = lipK;
    return out;
  }

  // 0..1 when (x, z) is inside an open barrel: under the lip, on the face
  barrelAt(x, z, t) {
    const c = this.canopy(x, z, t, this._b || (this._b = {}));
    if (c.roof === Infinity) return 0;
    return c.open * smooth(0.1, 0.35, c.e.q);
  }
}

const f = (v) => {
  const s = (+v).toFixed(5);
  return s.includes('.') ? s : s + '.0';
};

// GLSL twin of Surf.eval (height + whitewater). Needs uniforms uSurfA/B/C.
// surfWave() is one wave on its own, for the wave meshes; surfCut() says where
// a wave's own mesh is drawn instead of the sea (breakers.js).
export const SURF_GLSL = /* glsl */ `
#define SURF_MAX ${SURF.max}
uniform vec4 uSurfA[SURF_MAX];
uniform vec4 uSurfB[SURF_MAX];
uniform vec4 uSurfC;
uniform vec4 uSurfD[SURF_MAX];
uniform vec4 uSurfE[SURF_MAX];
// (the tube length each wave's own mesh is cut for: breakers.js stretches it
// to the wave's)
const float SURF_CURL = ${f(SURF.curl)};
const float SURF_MINA = ${f(SHAPE.minA)};
float surfBowl(float x) {
  if (x <= ${f(SHAPE.xR)}) return 1.0 - ${f(SHAPE.sMax)} * x;
  if (x >= ${f(SHAPE.xE)}) return 0.0;
  float c = (${f(SHAPE.xE)} - x) / ${f(SHAPE.bA)};
  return ${f(SHAPE.bB)} * (1.0 - sqrt(1.0 - c * c));
}
// how much of a lip a wave throws al metres along its crest from its peak:
// all of it, or on a long wall (E.z: the length of one of its sections, E.w:
// where they start) a barrel and then an open wall, over and over: Surf.lipAt
float surfLip(vec4 E, float al) {
  float n = max(E.z, 1.0);
  float u = fract((al + E.w) / n);
  float e = ${f(SEC_EDGE)} / n;
  return E.x * (1.0 - step(0.5, E.z) * smoothstep(${f(SEC_TUBE)} - e, ${f(SEC_TUBE)}, u) * (1.0 - smoothstep(1.0 - e, 1.0, u)));
}
// how tall a wave's crest is l metres along it (1 at its peak): Surf.env
float surfEnv(vec4 B, vec4 D, float l) {
  return (1.0 - smoothstep(B.z, B.z + 50.0, abs(l - B.w))) * (1.0 - D.w * smoothstep(0.0, 0.9 * B.z, abs(l - B.x)));
}
// one wave: A = (crest position, height, face width, back width), B = (peak,
// peel distance, half length, middle), D = (peel speed, tube length, how
// hollow, how much lower at its shoulders), E = (throws a lip, trough depth,
// the length of its sections, where they start);
// sl = metres in front of its crest, l = metres along it
float surfWave(vec4 A, vec4 B, vec4 D, vec4 E, float sl, float l, out float foam) {
  foam = 0.0;
  float env = surfEnv(B, D, l);
  if (env <= 0.002) return 0.0;
  float al = abs(l - B.x);
  float k = B.y >= 0.0 ? (al > B.y ? 1.0 - smoothstep(0.0, 40.0, al - B.y) : 1.0) * smoothstep(0.0, 7.0, B.y) * D.z : 0.0;
  float fw = A.z;
  float Aw = max(A.y, 0.3);
  float ct = mix(2.2 * fw, 1.3 * Aw, k);
  float wt = mix(1.4 * fw, 0.6 * Aw, k);
  float tr = (sl - ct) / wt;
  float g;
  if (sl > 0.0) {
    g = exp(-(sl * sl) / (fw * fw));
    if (k > 0.0) g += (surfBowl(sl / Aw) - g) * k;
  } else g = exp(-(sl * sl) / (A.w * A.w));
  float h = A.y * (g - E.y * exp(-tr * tr));
  float d = B.y - al;
  if (B.y >= 0.0 && d > 0.0) {
    float q = d / D.y;
    float tl = d / D.x;
    float c = smoothstep(${f(SHAPE.bore0)}, ${f(SHAPE.bore1)}, q);
    if (c > 0.0) {
      float sw = max(Aw, 1.0) / 2.4;
      float sp = sl > 0.0 ? exp(-(sl * sl) / (25.0 * sw)) : exp(-(sl * sl) / (121.0 * sw));
      h += (A.y * 0.5 * exp(-tl / 18.0) * sp - h) * c;
    }
    float fs = (sl + 3.0) / 9.0;
    foam = c * exp(-tl / 26.0) * exp(-fs * fs);
    float ql = ${f(SHAPE.land)} * sqrt(Aw / ${f(G)}) * D.x / D.y;
    float xh = sl / Aw;
    float back = mix(1.3, 0.2, smoothstep(ql, 1.25, q));
    float lv = surfLip(E, al);
    foam = max(foam, lv * smoothstep(ql * 0.9, ql * 1.15, q) * smoothstep(back - 0.25, back + 0.15, xh) * (1.0 - smoothstep(1.7, 2.3, xh)) * (1.0 - c));
    if (lv < 1.0) {
      float reach = 0.25 + 1.1 * smoothstep(0.0, 1.4, q);
      foam = max(foam, (1.0 - lv) * smoothstep(0.0, 0.25, q) * (1.0 - c) * smoothstep(-0.25, 0.0, xh) * (1.0 - smoothstep(reach - 0.2, reach + 0.1, xh)));
    }
  }
  foam *= env;
  return h * env;
}
float surfField(vec2 p, out float foam) {
  foam = 0.0;
  vec2 r = p - uSurfC.zw;
  if (dot(r, r) > ${f(REACH)} * ${f(REACH)}) return 0.0;
  float s = dot(r, uSurfC.xy);
  float l = dot(r, vec2(-uSurfC.y, uSurfC.x));
  float hsum = 0.0;
  for (int i = 0; i < SURF_MAX; i++) {
    vec4 A = uSurfA[i];
    if (A.y <= 0.0) continue;
    float sl = s - A.x;
    if (sl < -max(95.0, 3.6 * A.w) || sl > max(70.0, 5.2 * max(A.z, 1.05 * A.y))) continue;
    float fo;
    hsum += surfWave(A, uSurfB[i], uSurfD[i], uSurfE[i], sl, l, fo);
    foam = max(foam, fo);
  }
  return hsum;
}
// inside the patch of a breaking wave that its own mesh draws (a metre in
// from that mesh's edge all round, so the two overlap): 1 inside, 0 outside.
// (Every wave is gone through and nothing leaves the loop early: the sea
// throws these pixels away, and what it runs for a pixel it throws away is
// kept as plain as can be. See main() in the sea's shader, water.js)
float surfCut(vec2 p) {
  vec2 r = p - uSurfC.zw;
  float cut = 0.0;
  if (dot(r, r) <= ${f(REACH)} * ${f(REACH)}) {
    float s = dot(r, uSurfC.xy);
    float l = dot(r, vec2(-uSurfC.y, uSurfC.x));
    for (int i = 0; i < SURF_MAX; i++) {
      vec4 A = uSurfA[i];
      vec4 B = uSurfB[i];
      float sl = s - A.x;
      float al = abs(l - B.x);
      cut = max(cut, step(0.0, B.y) * step(SURF_MINA, A.y)
        * step(1.0 - ${f(SHAPE.backK)} * A.w, sl) * step(sl, ${f(SHAPE.frontK)} * A.y + ${f(SHAPE.front0 - 1)})
        * step(al, B.y + ${f(SHAPE.ahead - 1)}) * step(B.y - (${f(SHAPE.behind)} * uSurfD[i].y / SURF_CURL - 1.0), al));
    }
  }
  return cut;
}
#ifdef CUTOLDFN
// (as it was worked out at first, for a test start: probe.js)
bool surfCutOld(vec2 p) {
  vec2 r = p - uSurfC.zw;
  if (dot(r, r) > ${f(REACH)} * ${f(REACH)}) return false;
  float s = dot(r, uSurfC.xy);
  float l = dot(r, vec2(-uSurfC.y, uSurfC.x));
  for (int i = 0; i < SURF_MAX; i++) {
    vec4 A = uSurfA[i];
    vec4 B = uSurfB[i];
    if (B.y < 0.0 || A.y < SURF_MINA) continue;
    float sl = s - A.x;
    if (sl < 1.0 - ${f(SHAPE.backK)} * A.w || sl > ${f(SHAPE.frontK)} * A.y + ${f(SHAPE.front0 - 1)}) continue;
    float al = abs(l - B.x);
    if (al > B.y + ${f(SHAPE.ahead - 1)} || al < B.y - (${f(SHAPE.behind)} * uSurfD[i].y / SURF_CURL - 1.0)) continue;
    return true;
  }
  return false;
}
#endif
`;
