// How hard the game works the graphics. FULL is the game as it was drawn for
// a computer. MOBILE is for phones: a lower resolution, less spray, simpler
// water, thinner trees and cheaper shadows, and it steps itself down (and
// back up) through the tiers below until the frame rate holds steady.
// AUTO, the default, is MOBILE on a phone or tablet and FULL anywhere else,
// unless a computer turns out too slow for FULL (a school Chromebook, say):
// then it gets the lighter set too, and keeps it for a fortnight. A computer
// that is plainly a slow one (weakComputer below) starts on the lighter set,
// rather than struggling through the full one first. The step it settles on
// is kept too, so the next visit starts there instead of working down again.

import { kv } from './storage.js';
import { SAFE_KEY } from './blackbox.js';
import { PROBE } from './probe.js';

const KEY = 'jetski-rider-gfx';
const SLOW_KEY = 'jetski-rider-gfx-slow'; // when this computer was found too slow
const TIER_KEY = 'jetski-rider-gfx-tier'; // the step it settled on: "step,when,smooth edges (1) or not (0)"
const SLOW_DAYS = 14;
// A SAFE start (blackbox.js): the browser took the 3D picture away in the
// first seconds of the last start and did not give it back, so for a few days
// the game starts as plainly as it can: the light graphics from their first
// plain step down (no shadows, the plainest water), no smoothed edges, no
// re-baked sky reflection, and nothing asked of the graphics that it can do
// without. Picking any graphics in Settings ends it.
const SAFE_DAYS = 3;
const SAFE_STEP = 3;
export const GFX_MODES = ['auto', 'mobile', 'full', 'ultra'];

// pr: pixels drawn per screen point; dens: how much spray; shadow: redraw the
// shadow every so many frames (0: none at all); plain: the plainest water, and
// far-off things drawn simpler (the steps only a struggling device gets to)
const TIERS = [
  { pr: 1.3, dens: 0.5, shadow: 3 },
  { pr: 1.1, dens: 0.42, shadow: 3 },
  { pr: 0.95, dens: 0.34, shadow: 4 },
  { pr: 0.8, dens: 0.28, shadow: 0, plain: true },
  { pr: 0.66, dens: 0.22, shadow: 0, plain: true },
  // (computers only: a phone's screen is too small to go lower)
  { pr: 0.55, dens: 0.18, shadow: 0, plain: true },
];
const ROUGH = 2; // from this step down, a computer gives up smoothed edges
const SPRAY_MAX = 6000;
const FOAM_RES = 640;
// how much more solid a breaking wave's white water is drawn on the light
// graphics, to make up for the glow they do without (breakers.js)
const SURF_GAIN = 1.3;

const fresh = (at) => Date.now() - at < SLOW_DAYS * 86400000;

// A computer that is plainly too slow for the full graphics, as far as it can
// be told before anything is drawn: a Chromebook (all but the strongest), a
// processor with only two threads, or a browser drawing in software because
// its graphics chip is switched off or not supported.
let weak = null;
export function weakComputer() {
  if (weak !== null) return weak;
  const n = navigator;
  const cores = n.hardwareConcurrency || 8, mem = n.deviceMemory || 8;
  if (/\bCrOS\b/.test(n.userAgent || '')) return (weak = !(cores >= 8 && mem >= 8));
  if (cores <= 2) return (weak = true);
  weak = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) weak = /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
    const lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  } catch {
    /* no way to tell */
  }
  return weak;
}

// What the game starts on, read before the renderer is made: lite (the light
// graphics from the first frame), step (how far down they begin), guess (a
// computer taken for a slow one without trying the full graphics) and noAA
// (a computer that draws the light graphics without smoothed edges, the
// costliest single thing on a weak graphics chip: a plainly slow one, or one
// that has had to go down to the third step; it then stays that way, so it
// does not swing between the two from one visit to the next).
export function gfxStart(coarse) {
  // (a test start is the same every time, whatever this device has kept: the
  // light graphics from their first step, or the full ones or ULTRA when that
  // is what the start is for: probe.js)
  if (PROBE.on) {
    const mode = PROBE.full ? 'full' : PROBE.ultra ? 'ultra' : 'mobile';
    return { mode, slowPC: false, guess: false, step: 0, lite: mode === 'mobile', safe: false, noAA: false };
  }
  let m = 'auto', slow = 0, step = 0, rough = false, safe = false;
  try {
    const at = +localStorage.getItem(SAFE_KEY) || 0;
    safe = at > 0 && Date.now() - at < SAFE_DAYS * 86400000;
    // (?safe=1 tries it, ?safe=0 goes without for this visit)
    const ask = new URLSearchParams(location.search).get('safe');
    if (ask !== null) safe = ask !== '0';
  } catch {
    /* storage unavailable */
  }
  try {
    m = kv.getItem(KEY) || 'auto';
    slow = +kv.getItem(SLOW_KEY) || 0;
    const [t, at, aa] = String(kv.getItem(TIER_KEY) || '').split(',').map(Number);
    if (t >= 0 && fresh(at)) {
      step = Math.min(t, TIERS.length - (coarse ? 2 : 1));
      rough = aa === 0 || step >= ROUGH;
    }
  } catch {
    /* storage unavailable */
  }
  // (ULTRA is for a strong computer: never on a phone)
  const mode = GFX_MODES.includes(m) && !(m === 'ultra' && coarse) ? m : 'auto';
  const slowPC = fresh(slow);
  // (a safe start does not look at the graphics chip either: weakComputer
  // opens a 3D picture of its own to do that)
  const guess = !safe && !coarse && mode === 'auto' && !slowPC && weakComputer();
  const lite = safe || mode === 'mobile' || (mode === 'auto' && (coarse || slowPC || guess));
  if (safe) step = Math.max(step, SAFE_STEP);
  return { mode, slowPC, guess, step, lite, safe, noAA: safe || (lite && !coarse && (rough || weakComputer())) };
}

export class Quality {
  constructor(game, start = gfxStart(game.mobile)) {
    this.g = game;
    this.mode = start.mode;
    // a computer found too slow for the full graphics, not long ago
    this.slowPC = start.slowPC;
    // or one that is plainly a slow one (never tried on the full graphics)
    this.guess = start.guess;
    this.step0 = start.step; // where the light graphics begin (last visit's step)
    this.noAA = start.noAA; // drawn without smoothed edges
    this.safe = !!start.safe; // a safe start: as plain as it gets, and it stays there
    this.slowRun = 0; // slow stretches in a row (full graphics on a computer)
    this.lite = null;
    this.plain = false; // on one of the plainest steps
    this.tier = 0;
    this.best = 0; // a tier that didn't hold is not tried again
    this.full = null; // what FULL uses, kept to go back to
    this.reset();
  }

  reset() {
    this.t = 0; // since the last look
    this.n = 0;
    this.good = 0; // seconds it has been smooth
    this.half = false; // every other frame, for a steady 30
    this.capped = false; // the phone itself runs at 30 (power saving)
    this.calm = 4; // (loading and the first seconds are always rough)
    this.work = 0; // our own share of each frame (ms)
  }

  get wantsLite() {
    return this.safe || this.mode === 'mobile' || (this.mode === 'auto' && (this.g.mobile || this.slowPC || this.guess));
  }

  // the lowest step this device can go to
  get last() {
    return TIERS.length - (this.g.mobile ? 2 : 1);
  }

  // ULTRA: only ever because the player picked it
  get wantsUltra() {
    return !this.safe && this.mode === 'ultra' && !this.g.mobile;
  }

  // AUTO on a computer is watching the frame rate (and may go lighter)
  get watching() {
    return this.mode === 'auto' && !this.g.mobile && !this.lite;
  }

  set(mode) {
    // (picking AUTO again gives this computer a fresh look at full graphics,
    // unless it is plainly a slow one: FULL is there to try them on that)
    if (mode === 'auto' && this.mode !== 'auto') this.forgetSlow();
    // (a new choice starts from the top step)
    if (mode !== this.mode) this.step0 = 0;
    // (and ends a safe start: the player has chosen)
    if (this.safe) {
      this.safe = false;
      this.step0 = 0;
      this.lite = null; // (so apply() sets everything again)
      try {
        localStorage.removeItem(SAFE_KEY);
      } catch {
        /* ignore */
      }
    }
    this.mode = mode;
    try {
      kv.setItem(KEY, mode);
    } catch {
      /* ignore */
    }
    this.apply();
  }

  forgetSlow() {
    this.slowPC = false;
    this.slowRun = 0;
    try {
      kv.removeItem(SLOW_KEY);
      kv.removeItem(TIER_KEY);
    } catch {
      /* ignore */
    }
  }

  // switch everything over (once the scene is built, and when you change it)
  apply() {
    const g = this.g;
    const on = this.wantsLite;
    // (ULTRA comes off before anything else changes, and goes on last)
    if (!this.wantsUltra) this.applyUltra(false);
    if (on === this.lite) return this.applyUltra(this.wantsUltra);
    // (the glow is only set up once the full graphics are asked for)
    if (!on && g.wantPost && !g.composer) g.setupPost(true);
    if (!this.full) this.full = { pr: g.maxPR, dens: g.effects.density, spray: g.spray.max, shadow: g.sun.shadow.mapSize.x, bloom: g.wantPost === undefined ? g.bloomOn : g.wantPost };
    const F = this.full;
    this.lite = on;
    this.tier = this.best = 0;
    this.reset();
    g.spray.max = on ? Math.min(F.spray, SPRAY_MAX) : F.spray;
    g.spray.count = Math.min(g.spray.count, g.spray.max);
    g.spray.lite = on;
    g.spray.ghostMax = on ? Math.min(g.spray.ghostAll, 3000) : g.spray.ghostAll;
    g.spray.ghostN = Math.min(g.spray.ghostN, g.spray.ghostMax);
    g.foam.setRes(on ? FOAM_RES : 1024);
    if (!on) {
      g.ocean.setLite(0);
      g.breakers.lite = false;
    }
    g.breakers.sprayGain = on ? SURF_GAIN : 1;
    // (thinner woods: they are scattered at random, so the first half of them
    // is an even half)
    g.scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.userData.thin) return;
      if (o.userData.all === undefined) o.userData.all = o.count;
      o.count = on ? Math.ceil(o.userData.all * o.userData.thin) : o.userData.all;
      if (o.userData.plain) {
        if (!o.userData.fine) o.userData.fine = o.geometry;
        else if (on) o.geometry.dispose();
        o.geometry = on ? o.userData.plain() : o.userData.fine;
      }
    });
    g.bloomOn = !on && !!g.composer && F.bloom;
    const sh = g.sun.shadow;
    const size = on ? 512 : F.shadow;
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size);
      if (sh.map) {
        sh.map.dispose();
        sh.map = null;
      }
    }
    if (on) {
      // (from the step it settled on last visit; it may climb two back up)
      const i = Math.min(this.step0, this.last);
      // (a safe start never climbs back to the steps with shadows)
      this.best = this.safe ? Math.max(SAFE_STEP, i - 2) : Math.max(0, i - 2);
      this.use(i, false);
    } else {
      this.plain = false;
      g.maxPR = g.pr = F.pr;
      g.effects.density = F.dens;
      g.sun.castShadow = true;
      g.renderer.shadowMap.autoUpdate = true;
      g.resize();
    }
    g.onQuality?.();
    this.applyUltra(this.wantsUltra);
  }

  // ULTRA, on top of FULL: see-through water (ultra.js), a sharper picture
  // (more pixels than the screen has, up to twice), sharper shadows, finer foam
  applyUltra(on) {
    const g = this.g, F = this.full;
    if (!F || !g.ultra || on === !!this.ultra) return;
    this.ultra = on;
    g.maxPR = g.pr = on ? Math.min(2, Math.max(F.pr, (window.devicePixelRatio || 1) * 1.25)) : F.pr;
    g.foam.setRes(on ? 2048 : 1024);
    const sh = g.sun.shadow;
    const size = on ? 4096 : F.shadow;
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size);
      if (sh.map) {
        sh.map.dispose();
        sh.map = null;
      }
    }
    g.ultra.set(on);
    g.resize();
  }

  use(i, keep = true) {
    const g = this.g, T = TIERS[i];
    const was = this.plain;
    this.tier = i;
    this.plain = !!T.plain;
    // (a safe start is plain, not blurred: a full pixel for each screen point
    // on its first step)
    g.maxPR = g.pr = Math.min(this.safe && i === SAFE_STEP ? 1 : T.pr, window.devicePixelRatio || 1, this.full.pr);
    g.effects.density = T.dens;
    g.sun.castShadow = T.shadow > 0;
    g.renderer.shadowMap.autoUpdate = false;
    g.renderer.shadowMap.needsUpdate = T.shadow > 0;
    g.ocean.setLite(T.plain ? 2 : 1);
    // (a breaking wave keeps every point of its shape on the light graphics:
    // with half of them its lip came out in straight edges and its barrel in
    // flat panels, on every phone. Only the plain steps, which a struggling
    // device gets down to, take the wave with fewer points.)
    g.breakers.lite = !!T.plain;
    g.resize();
    if (was !== this.plain) g.onQuality?.();
    // (a safe start's step is not what this device settled on by itself)
    // (nor is a test start's: probe.js)
    if (!keep || this.safe || PROBE.on) return;
    this.step0 = i;
    try {
      kv.setItem(TIER_KEY, i + ',' + Date.now() + ',' + (this.noAA || i >= ROUGH ? 0 : 1));
    } catch {
      /* ignore */
    }
  }

  // true: leave this frame out (holding a steady 30 on a slow phone)
  skip() {
    if (!this.half) return false;
    this.odd = !this.odd;
    return this.odd;
  }

  // at the end of a frame that began at t0
  frame(t0) {
    this.work += (performance.now() - t0 - this.work) * 0.05;
    if (!this.lite) return;
    const every = TIERS[this.tier].shadow;
    if (every && this.g.frames % every === 0) this.g.renderer.shadowMap.needsUpdate = true;
  }

  // AUTO on a computer: full graphics, unless it is clearly too slow for them.
  // Every couple of seconds: the middle frame time of the last two seconds (so
  // the odd stall, loading or another program busy, doesn't count) over 28 ms
  // (under ~36 frames a second) at a sharpness of 1 (on a sharp screen,
  // game.adaptQuality brings it down to that first), five times in a row, and
  // it goes lighter (three times, when it is under 22 frames a second). Not a
  // browser held to 30 (battery saver) when the game's own work is light, and
  // only out riding.
  watch(dt) {
    const g = this.g;
    const W = this.wBuf || (this.wBuf = new Float32Array(240));
    if (this.wn === undefined) this.wn = this.wt = 0;
    if (this.wn < W.length) W[this.wn++] = dt;
    this.wt += dt;
    if (this.wt < 2) return;
    const ms = W.subarray(0, this.wn).sort()[this.wn >> 1] * 1000;
    this.wt = this.wn = 0;
    this.ms = ms;
    if (g.state === 'menu' || g.photo?.on) return;
    const floor = g.pr <= Math.min(1, g.maxPR) + 0.01;
    const capped = ms > 31 && ms < 36 && this.work < 10;
    if (ms > 28 && floor && !capped) this.slowRun += ms > 45 ? 2 : 1;
    else this.slowRun = 0;
    if (this.slowRun < 5) return;
    this.slowPC = true;
    try {
      kv.setItem(SLOW_KEY, Date.now());
    } catch {
      /* ignore */
    }
    this.apply();
    g.onLighter?.();
  }

  // real seconds since the last frame: every couple of seconds, step down if
  // it's struggling, and back up once it has been smooth for a good while
  tick(dt) {
    // (a test start stays on the step it began on: probe.js)
    if (document.hidden || dt > 0.4 || PROBE.on) return;
    // (while the drawing is traced, blackbox.js, the frames are slow from the
    // questions and not from the device)
    if (this.g.box && this.g.box.tracing) return;
    if (this.calm > 0) {
      this.calm -= dt;
      return;
    }
    if (this.watching) return this.watch(dt);
    if (!this.lite) return;
    this.t += dt;
    this.n++;
    if (this.t < 2) return;
    const ms = (this.t / this.n) * 1000;
    this.t = this.n = 0;
    this.ms = ms;
    if (this.half || this.capped) return; // (settled at 30)
    const LAST = this.last;
    if (ms > 20.5) {
      this.good = 0;
      if (this.tier < LAST) {
        this.best = Math.max(this.best, this.tier + 1);
        // (way off: two steps at once)
        this.use(Math.min(LAST, this.tier + (ms > 34 ? 2 : 1)));
        this.calm = 0.6;
      } else if (ms > 31 && ms < 36 && this.work < 14) {
        // still 30, and not from the work: the phone is saving power and
        // runs everything at 30, so have the better picture
        this.capped = true;
        this.use(this.safe ? SAFE_STEP : 1, false);
      } else if (ms > 24) {
        // nothing left to turn down: an even 30 beats a jumpy 40
        this.half = true;
      }
    } else {
      this.good += 2;
      if (this.good >= 20 && this.tier > this.best) {
        this.good = 0;
        this.use(this.tier - 1);
        this.calm = 0.6;
      }
    }
  }
}
