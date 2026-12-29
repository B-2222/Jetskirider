// What the riders' clothes, skin and hair are printed with: the jacket, the
// shorts and the life vest in your outfit's colours, the weave and creases of
// the cloth, brows, lips and stubble on the face, strands in the hair.

import * as THREE from 'three';
import { MAKER } from './brand.js';
import { faceX, FACE_Y, EYE_UV, hairEdge } from './riderbody.js';

let SIZE = 1; // (half size on phones)
export function setKitSize(k) {
  SIZE = k;
}

function canvas(w, h, draw, o = {}) {
  const c = document.createElement('canvas');
  const k = o.full ? 1 : SIZE * (o.scale || 1);
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (!o.data) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = THREE.RepeatWrapping;
  if (o.tile) t.wrapT = THREE.RepeatWrapping;
  return t;
}
export const hex = (c) => (typeof c === 'string' ? c : '#' + new THREE.Color(c).getHexString());
const lum = (c) => {
  const q = new THREE.Color(c);
  return 0.3 * q.r + 0.59 * q.g + 0.11 * q.b;
};
const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
// (a colour, see-through)
const al = (c, a) => {
  const h = new THREE.Color(c).getHexString();
  return 'rgba(' + [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)) + ',' + a + ')';
};

// a little deterministic noise
function rnd(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// one texture for everyone in the same kit: kept while someone wears it
const KEPT = new Map();
export function take(key, make) {
  let e = KEPT.get(key);
  if (!e) KEPT.set(key, (e = { t: make(), n: 0 }));
  e.n++;
  return e.t;
}
export function give(key) {
  const e = KEPT.get(key);
  if (!e || --e.n > 0) return;
  e.t.dispose();
  KEPT.delete(key);
}

// ------------------------------------------------------------------ the prints
// The season pass's later outfits: a print over a rectangle of cloth (the
// trunk, a sleeve, the shorts), top to bottom the way the cloth hangs. Each
// one repeats round the body, so there is no join at the zip.
const ART = {
  // traces round the body with a step here and there, a solder pad at each
  circuit(g, k, x0, y0, ww, hh) {
    const r = rnd(31), step = ww / 16;
    g.strokeStyle = g.fillStyle = k.panel;
    g.lineWidth = 5;
    g.lineJoin = 'round';
    for (let j = 0; j < 6; j++) {
      const base = y0 + hh * (0.14 + j * 0.135), pads = [];
      let lv = 0;
      g.beginPath();
      g.moveTo(x0, base);
      for (let i = 1; i <= 16; i++) {
        const x = x0 + i * step;
        const nl = i >= 15 ? 0 : r() < 0.4 ? Math.round(r() * 2 - 1) : lv;
        if (nl !== lv) {
          g.lineTo(x - step * 0.3, base + lv * hh * 0.04);
          pads.push([x - step * 0.3, base + lv * hh * 0.04]);
          lv = nl;
        }
        g.lineTo(x, base + lv * hh * 0.04);
      }
      g.stroke();
      for (const [x, y] of pads) {
        g.beginPath();
        g.arc(x, y, 7, 0, 7);
        g.fill();
      }
    }
  },
  // three layers of flame rising from the hem (or the cuff)
  flame(g, k, x0, y0, ww, hh) {
    const cols = k.camo || [k.panel], n = 10, bot = y0 + hh;
    cols.forEach((c, i) => {
      const r = rnd(41 + i * 7);
      g.fillStyle = c;
      g.fillRect(x0, bot - hh * (0.1 - i * 0.025), ww, hh * 0.1);
      for (let j = 0; j < n; j++) {
        const cx = x0 + ((j + 0.5 + (r() - 0.5) * 0.6) * ww) / n, wd = (ww / n) * (1.15 + r() * 0.6);
        const ht = hh * (0.64 - i * 0.17) * (0.5 + 0.5 * r()), lean = (r() - 0.5) * wd * 0.9;
        for (const dx of [0, -ww, ww]) {
          g.beginPath();
          g.moveTo(cx + dx - wd / 2, bot);
          g.quadraticCurveTo(cx + dx - wd * 0.42, bot - ht * 0.5, cx + dx + lean, bot - ht);
          g.quadraticCurveTo(cx + dx + wd * 0.12 + lean * 0.3, bot - ht * 0.38, cx + dx + wd / 2, bot);
          g.fill();
        }
      }
    });
  },
  // storm cloud, and forked lightning down through it
  bolt(g, k, x0, y0, ww, hh, sleeve) {
    const r = rnd(53 + (sleeve ? 9 : 0)), cols = k.camo || [];
    g.save();
    g.beginPath();
    g.rect(x0, y0, ww, hh);
    g.clip();
    for (let i = 0; i < 18 && cols.length; i++) {
      g.fillStyle = al(cols[i % cols.length], 0.4);
      const x = x0 + r() * ww, y = y0 + r() * hh, rx = ww * (0.06 + r() * 0.09), ry = hh * (0.05 + r() * 0.07);
      for (const dx of [0, -ww, ww]) {
        g.beginPath();
        g.ellipse(x + dx, y, rx, ry, 0, 0, 7);
        g.fill();
      }
    }
    const run = (pts, c, lw) => {
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.lineJoin = 'miter';
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    };
    for (const [fx, t0, t1] of sleeve ? [[0.28, 0.04, 0.9]] : [[0.5, 0.1, 0.88], [0.3, 0.3, 0.9], [0.7, 0.3, 0.9], [0.12, 0.16, 0.8], [0.88, 0.16, 0.8]]) {
      const pts = [], n = 9, sw = ww * (sleeve ? 0.04 : 0.05);
      let x = x0 + ww * fx;
      for (let i = 0; i <= n; i++) {
        pts.push([x, y0 + hh * (t0 + ((t1 - t0) * i) / n)]);
        x += (i % 2 ? 1 : -1) * sw * (0.5 + r());
      }
      const b = 3 + Math.floor(r() * 3), s = r() < 0.5 ? -1 : 1, fork = [pts[b]];
      let [bx, by] = pts[b];
      for (let i = 0; i < 4; i++) {
        bx += s * sw * (0.5 + r());
        by += hh * 0.05 * (0.6 + r());
        fork.push([bx, by]);
      }
      run(fork, k.panel, 7);
      run(pts, k.panel, 15);
      run(pts, k.text, 5);
    }
    g.restore();
  },
  // deep space: drifts of coloured gas, and far stars
  space(g, k, x0, y0, ww, hh) {
    const r = rnd(67 + y0), cols = k.camo || [k.panel];
    g.save();
    g.beginPath();
    g.rect(x0, y0, ww, hh);
    g.clip();
    for (let i = 0; i < 18; i++) {
      const x = x0 + r() * ww, y = y0 + r() * hh, rad = hh * (0.16 + r() * 0.22), c = cols[i % cols.length];
      for (const dx of [0, -ww, ww]) {
        const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad);
        gr.addColorStop(0, al(c, 0.75));
        gr.addColorStop(1, al(c, 0));
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2);
      }
    }
    for (let i = 0; i < 120; i++) {
      g.fillStyle = al(k.text, 0.3 + r() * 0.5);
      g.beginPath();
      g.arc(x0 + r() * ww, y0 + r() * hh, 0.9 + r() * 1.6, 0, 7);
      g.fill();
    }
    g.restore();
  },
};

// ------------------------------------------------------------------ outfits that move
// (kit.fx) Light over the cloth. glow is a small picture of the light (a tile
// that repeats, so it can slide for ever); the mask is the outfit drawn again
// in greys, white where the light shows. The light slides and its strength
// changes: two numbers a frame, so it costs a phone next to nothing.
const GREY = (v) => {
  const n = Math.round(255 * Math.max(0, Math.min(1, v || 0)));
  return 'rgb(' + n + ',' + n + ',' + n + ')';
};
// the outfit in mask colours
export function maskKit(k) {
  const l = k.fx.lit || {};
  return { ...k, vest: GREY(l.vest), panel: GREY(l.panel), sleeve: GREY(l.sleeve ?? (k.sleeve ? 0 : l.panel)), text: GREY(l.text), chest: GREY(l.text), tee: GREY(l.tee), camo: (k.camo || []).map((_, i) => GREY((l.camo || [])[i])), shorts: GREY(l.shorts), shortsPanel: GREY(l.shortsPanel), stripe: GREY(l.stripe) };
}
export function glowTex(fx) {
  const W = 512, H = 256, c = fx.c;
  const t = canvas(W, H, (g) => {
    const r = rnd(97);
    // (everything is drawn nine times over, so the tile's edges meet)
    const all = (f) => {
      for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) f(dx, dy);
    };
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);
    if (fx.art === 'flow') {
      // colours running into one another round the body
      const gr = g.createLinearGradient(0, 0, W, 0);
      c.forEach((col, i) => gr.addColorStop(i / c.length, col));
      gr.addColorStop(1, c[0]);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    } else if (fx.art === 'packets') {
      // a faint glow everywhere, and bright packets with a tail behind them
      g.fillStyle = al(c[0], 0.22);
      g.fillRect(0, 0, W, H);
      const rows = 12;
      for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) {
        const x = r() * W, len = 46 + r() * 60, y = (j * H) / rows;
        for (const dx of [0, -W, W]) {
          const gr = g.createLinearGradient(x + dx - len, 0, x + dx, 0);
          gr.addColorStop(0, al(c[0], 0));
          gr.addColorStop(0.8, c[0]);
          gr.addColorStop(1, c[1] || '#ffffff');
          g.fillStyle = gr;
          g.fillRect(x + dx - len, y, len, H / rows);
        }
      }
    } else if (fx.art === 'fire') {
      // tongues of flame, hotter in the middle
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 80; i++) {
        const x = r() * W, y = r() * H, rx = 9 + r() * 15, ry = 24 + r() * 40, hot = r() < 0.4;
        all((dx, dy) => {
          g.save();
          g.translate(x + dx, y + dy);
          g.scale(1, ry / rx);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
          gr.addColorStop(0, al(hot ? c[1] : c[0], 0.8));
          gr.addColorStop(1, al(c[0], 0));
          g.fillStyle = gr;
          g.fillRect(-rx, -rx, rx * 2, rx * 2);
          g.restore();
        });
      }
    } else if (fx.art === 'flash') {
      // lightning: all one light (the strength does the flashing)
      g.fillStyle = c[0];
      g.fillRect(0, 0, W, H);
    } else if (fx.art === 'glint') {
      // a soft shine, and two bright bars leaning across it
      g.fillStyle = al(c[0], 0.2);
      g.fillRect(0, 0, W, H);
      for (const [x, wd] of [[110, 64], [372, 34]]) for (const dx of [0, -W, W]) {
        g.save();
        g.transform(1, 0, -0.45, 1, x + dx + H * 0.22, 0);
        const gr = g.createLinearGradient(-wd, 0, wd, 0);
        gr.addColorStop(0, al(c[1], 0));
        gr.addColorStop(0.5, c[1]);
        gr.addColorStop(1, al(c[1], 0));
        g.fillStyle = gr;
        g.fillRect(-wd, 0, wd * 2, H);
        g.restore();
      }
    } else if (fx.art === 'stars') {
      // stars, a few of them bright enough to flare
      for (let i = 0; i < 95; i++) {
        const x = r() * W, y = r() * H, big = r() < 0.12, rad = big ? 2.4 + r() * 1.4 : 0.9 + r() * 1.3, col = c[i % c.length];
        all((dx, dy) => {
          g.fillStyle = al(col, big ? 1 : 0.55 + r() * 0.45);
          g.beginPath();
          g.arc(x + dx, y + dy, rad, 0, 7);
          g.fill();
          if (big) {
            g.fillStyle = al(col, 0.5);
            g.fillRect(x + dx - rad * 4, y + dy - 0.6, rad * 8, 1.2);
            g.fillRect(x + dx - 0.6, y + dy - rad * 4, 1.2, rad * 8);
          }
        });
      }
    }
  }, { tile: true });
  // (the tile covers the trunk and, again, a sleeve: the jacket's two halves)
  t.repeat.set(1, 2);
  return t;
}
// lights a material: the glow where the mask says
export function lightUp(mat, glow, mask) {
  mat.emissive.set(0xffffff);
  mat.emissiveMap = glow;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uKitMask = { value: mask };
    sh.fragmentShader = 'uniform sampler2D uKitMask;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= texture2D( uKitMask, vMapUv ).g;');
  };
  mat.customProgramCacheKey = () => 'kitfx';
}
// what is lit just now: { fx, glow, mats }
const LIT = new Set();
export function glowOn(fx, glow, mats) {
  const e = { fx, glow, mats };
  LIT.add(e);
  return e;
}
export const glowOff = (e) => LIT.delete(e);
// lightning: a low glow, then a flicker and a long flash, every few seconds
const FLASH = 3.7;
const flash = (t) => {
  const c = t % FLASH, f = (a, d) => (c >= a && c < a + d ? 1 - (c - a) / d : 0);
  return 0.32 + 1.8 * Math.max(f(0, 0.12), 0.7 * f(0.2, 0.1), f(0.34, 0.55));
};
// once a frame, for every lit outfit in the game (t: seconds)
export function tickKits(t) {
  for (const { fx, glow, mats } of LIT) {
    const m = fx.mode;
    const k = m === 'breathe' ? 0.78 + 0.22 * Math.sin(t * 1.7) : m === 'flicker' ? 0.8 + 0.13 * Math.sin(t * 9.1) + 0.07 * Math.sin(t * 23.7) : m === 'flash' ? flash(t) : 1;
    glow.offset.set(((fx.vx || 0) * t) % 1, ((fx.vy || 0) * t) % 1);
    for (const mat of mats) mat.emissiveIntensity = (fx.gain || 1) * k;
  }
}

// ------------------------------------------------------------------ the jacket
// The top half is the trunk: x runs round it (the middle of the front at both
// edges, the middle of the back at the centre), y 0 the collar to 512 the hem.
// The bottom half is a sleeve: x round it (0 the inside of the elbow, 256 the
// outside of the arm, 512 the point of the elbow), y down to the cuff at 1024.
// o.mask: the greys that say where an outfit's light shows (maskKit)
export function jacketTex(k, o = {}) {
  return canvas(1024, 1024, (g, w) => {
    const H = 512;
    const Y = (v) => H * (1 - v);
    const base = o.jersey ? hex(k.vest) : k.vest;
    g.save();
    g.beginPath();
    g.rect(0, 0, w, H);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, w, H);
    g.fillStyle = k.panel;
    const both = (f) => { f(0); f(w); f(w / 2); };
    if (k.pattern === 'split') {
      // a big diagonal: the lower half of the front and back in the panel colour
      for (const x0 of [0, 0.5]) {
        g.beginPath();
        g.moveTo(w * (x0 - 0.02), Y(0));
        g.lineTo(w * (x0 + 0.52), Y(0));
        g.lineTo(w * (x0 + 0.52), Y(0.24));
        g.lineTo(w * (x0 - 0.02), Y(0.56));
        g.fill();
      }
    } else if (k.pattern === 'chevron') {
      both((cx) => {
        for (const v0 of [0.14, 0.36]) {
          g.beginPath();
          g.moveTo(cx - w * 0.2, Y(v0));
          g.lineTo(cx, Y(v0 + 0.16));
          g.lineTo(cx + w * 0.2, Y(v0));
          g.lineTo(cx + w * 0.2, Y(v0 - 0.09));
          g.lineTo(cx, Y(v0 + 0.07));
          g.lineTo(cx - w * 0.2, Y(v0 - 0.09));
          g.fill();
        }
      });
    } else if (k.pattern === 'wave') {
      g.lineWidth = H * 0.05;
      g.strokeStyle = k.panel;
      for (const v0 of [0.16, 0.32, 0.48]) {
        g.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const y = Y(v0 + 0.035 * Math.sin((x / w) * Math.PI * 8));
          if (x) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      }
    } else if (k.pattern === 'race') {
      both((cx) => {
        g.fillRect(cx - w * 0.075, 0, w * 0.04, H);
        g.fillRect(cx + w * 0.035, 0, w * 0.04, H);
      });
    } else if (k.pattern === 'reflect') {
      g.fillRect(0, Y(0.3), w, H * 0.045);
      g.fillRect(0, Y(0.5), w, H * 0.045);
    } else if (k.pattern === 'camo') {
      const r = rnd(7), cols = k.camo || [k.panel];
      for (let i = 0; i < 110; i++) {
        g.fillStyle = cols[i % cols.length];
        const x = r() * w, y = r() * H, rr = 18 + r() * 44;
        for (const dx of [0, -w, w]) {
          g.beginPath();
          const q = rnd(i + 3);
          for (let a = 0; a < 8; a++) {
            const t = (a / 8) * Math.PI * 2, d = rr * (0.55 + q() * 0.65);
            g.lineTo(x + dx + Math.cos(t) * d * 1.4, y + Math.sin(t) * d * 0.8);
          }
          g.fill();
        }
      }
    } else if (k.pattern === 'swell') {
      // (season pass kits) three swells rolling round the body, the tallest
      // at the back, each with a line of foam on its crest
      const cols = k.camo || [k.panel];
      cols.forEach((c, i) => {
        const top = 0.5 - i * 0.15, amp = 0.045 - i * 0.008, ph = i * 1.9;
        const y = (x) => Y(top + amp * Math.sin((x / w) * Math.PI * 4 + ph) + 0.02 * Math.sin((x / w) * Math.PI * 10 + ph * 2));
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(0, H);
        for (let x = 0; x <= w; x += 8) g.lineTo(x, y(x));
        g.lineTo(w, H);
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.5)';
        g.lineWidth = 4;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) (x ? g.lineTo(x, y(x) + 3) : g.moveTo(x, y(x) + 3));
        g.stroke();
      });
    } else if (k.pattern === 'sunset') {
      // bands of sky from the hem up, and a low sun on the back and the chest
      const cols = k.camo || [k.panel];
      const band = 0.13;
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, Y(0.08 + (i + 1) * band), w, H * band + 1);
      });
      g.fillStyle = cols[cols.length - 1];
      const sunY = Y(0.08 + cols.length * band);
      for (const [cx, r] of [[w / 2, w * 0.075], [w * 0.1, w * 0.035], [w * 0.9, w * 0.035]]) {
        g.beginPath();
        g.arc(cx, sunY, r, Math.PI, 0);
        g.fill();
      }
    } else if (k.pattern === 'floral') {
      // a holiday shirt: flowers all over
      const r = rnd(11), cols = k.camo || [k.panel];
      for (let i = 0; i < 46; i++) {
        const x = r() * w, y = r() * H, s = 15 + r() * 15, a0 = r() * 6.3;
        for (const dx of [0, -w, w]) {
          if (x + dx < -40 || x + dx > w + 40) continue;
          g.fillStyle = cols[i % 2];
          for (let p = 0; p < 5; p++) {
            const a = a0 + (p / 5) * Math.PI * 2;
            g.beginPath();
            g.ellipse(x + dx + Math.cos(a) * s * 0.62, y + Math.sin(a) * s * 0.62, s * 0.56, s * 0.3, a, 0, 7);
            g.fill();
          }
          g.fillStyle = cols[2] || k.text;
          g.beginPath();
          g.arc(x + dx, y, s * 0.24, 0, 7);
          g.fill();
        }
      }
    } else if (ART[k.pattern]) {
      ART[k.pattern](g, k, 0, 0, w, H, false);
    } else if (!o.plain) {
      // plain: a panel under each arm, shaped to the waist
      g.fillStyle = mix(k.vest, lum(k.vest) > 0.2 ? '#000000' : '#ffffff', 0.07);
      for (const cx of [0.25, 0.75]) {
        g.beginPath();
        g.moveTo(w * (cx - 0.045), Y(0));
        g.quadraticCurveTo(w * (cx - 0.085), Y(0.35), w * (cx - 0.05), Y(0.72));
        g.lineTo(w * (cx + 0.05), Y(0.72));
        g.quadraticCurveTo(w * (cx + 0.085), Y(0.35), w * (cx + 0.045), Y(0));
        g.fill();
      }
    }
    // the sleeves' panel runs on up over the shoulder to a point by the collar
    if (!k.whole && (!o.jersey || k.panel !== k.vest)) for (const [cx, s] of [[0.25, 1], [0.75, -1]]) {
      // (s: which way is the front)
      g.beginPath();
      g.moveTo(w * (cx - s * 0.03), Y(0.7));
      g.lineTo(w * (cx - s * 0.046), Y(0.76));
      g.quadraticCurveTo(w * (cx - s * 0.05), Y(0.84), w * (cx - s * 0.006), Y(0.955));
      g.quadraticCurveTo(w * (cx + s * 0.034), Y(0.88), w * (cx + s * 0.046), Y(0.79));
      g.lineTo(w * (cx + s * 0.02), Y(0.7));
      g.closePath();
      g.fillStyle = k.sleeve || k.panel;
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.lineWidth = 4;
      g.stroke();
    }
    const light = lum(k.vest) > 0.35;
    const seam = light ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.6)', edge = light ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.1)';
    const line = (pts, c, lw) => {
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    };
    const stitch = (pts) => {
      line(pts, seam, 3);
      line(pts.map(([x, y]) => [x + 3, y + 2]), edge, 1.5);
    };
    // seams: across the shoulders, down the sides
    if (!o.plain) for (const cx of [0.25, 0.75]) for (const s of [-1, 1]) {
      const pts = [];
      for (let v = 0; v <= 0.7; v += 0.05) pts.push([w * (cx + s * (0.05 + 0.035 * Math.sin((v / 0.72) * Math.PI))), Y(v)]);
      stitch(pts);
    }
    stitch([[w * 0.31, Y(0.76)], [w * 0.5, Y(0.72)], [w * 0.69, Y(0.76)]]);
    // the zip, its flap and pull
    if (!o.jersey && !o.mask) {
      const zip = lum(k.vest) < 0.05 ? '#2b2f36' : '#0c0e12';
      g.fillStyle = zip;
      g.fillRect(0, 0, 6, H);
      g.fillRect(w - 6, 0, 6, H);
      g.fillStyle = mix(k.vest, '#000000', 0.3);
      g.fillRect(6, 0, 12, H);
      g.fillStyle = '#c9ced4';
      g.fillRect(w - 5, Y(0.93), 5, 16);
      g.fillRect(0, Y(0.93), 5, 16);
      // a chest pocket's zip
      line([[w * 0.86, Y(0.6)], [w * 0.93, Y(0.63)]], seam, 5);
      line([[w * 0.86, Y(0.6)], [w * 0.93, Y(0.63)]], '#8d949c', 1.6);
    }
    // the hem: a drawcord casing
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(0, Y(0.075), w, 3);
    // the maker, across the back and small on the chest
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = k.text;
    g.font = 'italic 900 46px "Arial Black", Arial, sans-serif';
    if (o.jersey) {
      g.save();
      g.translate(w * 0.5, Y(0.53));
      g.scale(0.78, 1);
      g.fillText(MAKER, 0, 0);
      g.restore();
    }
    g.fillStyle = k.chest || k.text;
    g.font = 'italic 800 19px "Arial Black", Arial, sans-serif';
    g.fillText(MAKER, w * 0.895, Y(0.7));
    g.restore();

    // the sleeve: the panel down the outside of the arm, piped along its edges
    const tee = hex(k.tee);
    g.fillStyle = tee;
    g.fillRect(0, H, w, H);
    if (k.whole) ART[k.pattern](g, k, 0, H, w, H, true);
    else if (!o.jersey || k.panel !== k.vest) {
      const L = (y) => w * (0.075 + 0.05 * y), R = (y) => w * (0.5 - 0.07 * y);
      const shape = () => {
        g.beginPath();
        for (let t = 0; t <= 1; t += 0.1) g.lineTo(L(t) + 14 * Math.sin(t * Math.PI), H + 474 * t);
        for (let t = 1; t >= -0.01; t -= 0.1) g.lineTo(R(t) - 16 * Math.sin(t * Math.PI), H + 474 * t);
        g.closePath();
      };
      g.save();
      shape();
      g.fillStyle = k.sleeve || k.panel;
      g.fill();
      g.clip();
      if (k.pattern === 'camo') {
        const r = rnd(19), cols = k.camo || [k.panel];
        for (let i = 0; i < 60; i++) {
          g.fillStyle = cols[i % cols.length];
          g.beginPath();
          g.ellipse(r() * w, H + r() * H, 30 + r() * 50, 12 + r() * 20, r() * 3, 0, 7);
          g.fill();
        }
      } else if (ART[k.pattern]) ART[k.pattern](g, k, 0, H, w, H, true);
      g.restore();
      shape();
      g.strokeStyle = seam;
      g.lineWidth = 5;
      g.stroke();
    }
    // the cuff and its tab
    g.fillStyle = mix(tee, '#000000', 0.45);
    g.fillRect(0, 988, w, 36);
    g.fillStyle = mix(tee, '#000000', 0.7);
    g.fillRect(w * 0.2, 992, w * 0.24, 26);
  }, o.mask ? { data: true, scale: 0.5 } : {});
}

// ------------------------------------------------------------------ the life vest
// left: the bladder's cover (y runs along it, the middle of the back at half
// way); right: webbing, plastic, metal
export function pfdTex(k) {
  return canvas(256, 1024, (g, w, h) => {
    const c = hex(k.pfd ?? k.accent);
    g.fillStyle = '#0d0f12';
    g.fillRect(0, 0, w, h);
    g.fillStyle = c;
    g.fillRect(0, 0, w * 0.5, h);
    const dk = mix(c, '#000000', 0.4);
    // piped edges, the seam down the middle where it opens
    g.fillStyle = dk;
    g.fillRect(w * 0.03, 0, w * 0.04, h);
    g.fillRect(w * 0.43, 0, w * 0.04, h);
    g.fillStyle = mix(c, '#000000', 0.22);
    for (const [a, b] of [[0, 0.4], [0.6, 1]]) g.fillRect(w * 0.245, h * a, w * 0.012, h * (b - a));
    // reflective patches at the shoulders
    g.fillStyle = '#cfd5da';
    for (const y of [0.3, 0.7]) g.fillRect(w * 0.1, h * y - 11, w * 0.3, 22);
    // the maker across the back of the neck
    g.save();
    g.translate(w * 0.25, h * 0.5);
    g.rotate(Math.PI / 2);
    g.scale(1, -1); // (seen from behind: the tops of the letters to the neck)
    g.fillStyle = lum(c) > 0.35 ? '#101317' : '#ffffff';
    g.font = 'italic 900 34px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(MAKER, 0, 2);
    g.restore();
    // the pull tab: red
    g.fillStyle = '#e0261c';
    g.fillRect(w * 0.47, 0, w * 0.03, h);
    // webbing: a fine rib along it
    for (let x = w * 0.5; x < w; x += 6) {
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(x, 0, 2, h);
    }
    // the buckle's plastic (above) and metal (below)
    g.fillStyle = '#1c2025';
    g.fillRect(w * 0.51, 0, w * 0.035, h / 2);
    g.fillStyle = '#b9c0c6';
    g.fillRect(w * 0.51, h / 2, w * 0.035, h / 2);
  });
}

// ------------------------------------------------------------------ the shorts
// top half: the seat, with its waistband; bottom half: a leg (x round it from
// the back: 128 the inside of the leg, 256 the front, 384 the outside)
export function shortsTex(k, o = {}) {
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = k.shorts;
    g.fillRect(0, 0, w, h);
    const dark = lum(k.shorts) < 0.3;
    if (k.whole) {
      // (the outfit's print, all over)
      ART[k.pattern](g, k, 0, 0, w, 256, false);
      ART[k.pattern](g, k, 0, 256, w, 256, true);
    } else {
      // the panel up the outside of each leg, its stripe
      g.fillStyle = k.shortsPanel;
      g.beginPath();
      g.moveTo(w * 0.81, 256);
      g.lineTo(w * 0.72, 256);
      g.quadraticCurveTo(w * 0.69, 400, w * 0.62, h);
      g.lineTo(w * 0.81, h);
      g.fill();
      g.strokeStyle = k.stripe;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(w * 0.72, 256);
      g.quadraticCurveTo(w * 0.69, 400, w * 0.62, h);
      g.stroke();
    }
    // the inside and outside seams, the hem
    g.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.25)';
    g.lineWidth = 2.5;
    for (const x of [0.81, 0.25]) {
      g.beginPath();
      g.moveTo(w * x, 256);
      g.lineTo(w * x, h);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, h - 24);
    g.lineTo(w, h - 24);
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, w, 46);
  }, o.mask ? { data: true, scale: 0.5 } : {});
}

// ------------------------------------------------------------------ the shoes
export function shoeTex(k) {
  return canvas(64, 16, (g) => {
    g.fillStyle = hex(k.shoe);
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = lum(k.shoe) > 0.4 ? '#30353b' : '#d9dcdc';
    g.fillRect(16, 0, 20, 16);
    g.fillStyle = hex(k.shoeStrap ?? k.accent);
    g.fillRect(36, 0, 28, 16);
  }, { full: true });
}

// ------------------------------------------------------------------ the cap
// white with darker seams and stitching (the cap's own colour goes over it),
// and an emblem on the front in the ski's colour
export function capTex(cap, badge) {
  return canvas(1024, 256, (g, w, h) => {
    g.fillStyle = hex(cap);
    g.fillRect(0, 0, w, h);
    const lt = lum(cap) > 0.3;
    const sh = lt ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.55)', hi = lt ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.16)';
    const top = h * 0.26; // (the button; the crown runs down from there to h)
    for (let i = 0; i < 6; i++) {
      const x = ((i + 0.5) / 6) * w;
      g.fillStyle = sh;
      g.fillRect(x - 2, top, 4, h);
      g.fillStyle = hi;
      g.fillRect(x - 9, top, 1.5, h);
      g.fillRect(x + 8, top, 1.5, h);
      // eyelets
      g.beginPath();
      g.arc((i / 6) * w, h * 0.52, 7, 0, 7);
      g.fillStyle = sh;
      g.fill();
    }
    g.fillStyle = hi;
    g.fillRect(0, h * 0.94, w, 1.5);
    // rows of stitching on the peak
    for (let i = 0; i < 6; i++) g.fillRect(0, 4 + i * 8, w, 1.4);
    // the emblem: a breaking wave in a ring
    for (const cx of [0, w]) {
      g.save();
      g.translate(cx, h * 0.755);
      g.scale(1.0, 1.1);
      g.strokeStyle = g.fillStyle = hex(badge);
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-34, 14);
      g.bezierCurveTo(-18, 14, -16, -20, 6, -20);
      g.bezierCurveTo(22, -20, 26, -4, 14, 0);
      g.stroke();
      g.beginPath();
      g.moveTo(-14, 16);
      g.bezierCurveTo(-2, 8, 14, 20, 34, 11);
      g.stroke();
      g.restore();
    }
  });
}

// ------------------------------------------------------------------ the face
// multiplied over the skin: brows, lips, a flush on the cheeks and nose, and
// stubble. (x: round the face from ear to ear, y: down it; see faceX.)
export function faceTex(ch, skin, hair) {
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    // (z across the face, on its surface: further back the further out it is)
    const X = (z) => w * faceX(z, 0.092 - 7.5 * z * z), Yy = (y) => h * (1 - (y - FACE_Y[0]) / FACE_Y[1]);
    const S = new THREE.Color(skin), dark = ch.skin >= 4;
    // a colour as it should come out, over this skin
    const over = (c, k = 1) => {
      const q = new THREE.Color(c);
      const f = (a, b) => Math.min(1, a / Math.max(b, 0.02));
      const r = new THREE.Color(f(q.r, S.r), f(q.g, S.g), f(q.b, S.b));
      return new THREE.Color(1, 1, 1).lerp(r, k);
    };
    const css = (c, a = 1) => {
      const q = new THREE.Color(c).convertLinearToSRGB();
      return `rgba(${Math.round(q.r * 255)},${Math.round(q.g * 255)},${Math.round(q.b * 255)},${a})`;
    };
    const blob = (z, y, r, c, a, sy = 1) => {
      g.save();
      g.translate(X(z), Yy(y));
      g.scale(1, sy);
      const R = X(r) - X(0), gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, css(c, a));
      gr.addColorStop(1, css(c, 0));
      g.fillStyle = gr;
      g.fillRect(-R, -R, R * 2, R * 2);
      g.restore();
    };
    const flush = new THREE.Color(1, dark ? 0.72 : 0.6, dark ? 0.66 : 0.55);
    for (const s of [-1, 1]) {
      blob(s * 0.041, 0.052, 0.026, flush, 0.42);
      blob(s * 0.0315, 0.0775, 0.02, new THREE.Color(0.62, 0.46, 0.44), 0.4, 0.8);
    }
    blob(0, 0.044, 0.018, flush, 0.55);
    blob(0, -0.028, 0.018, flush, 0.25);
    blob(0, 0.13, 0.05, flush, 0.14);
    // pores and freckles: never quite even
    const r = rnd(11);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = i % 3 ? 'rgba(120,60,40,0.05)' : 'rgba(255,255,255,0.05)';
      const q = 1 + r() * 2.4;
      g.fillRect(r() * w, r() * h, q, q);
    }
    // nostrils
    for (const s of [-1, 1]) blob(s * 0.0066, 0.034, 0.0045, new THREE.Color(0.2, 0.09, 0.07), 0.7, 0.62);
    // lips: the cupid's bow, the line between, the fuller lower one
    const lip = (dy, sy, c, a) => {
      g.save();
      g.translate(0, dy);
      g.fillStyle = css(c, a);
      g.beginPath();
      g.moveTo(X(-0.0235), Yy(0.0138));
      g.bezierCurveTo(X(-0.014), Yy(0.0205 * sy), X(-0.006), Yy(0.0245 * sy), X(-0.0035), Yy(0.0238 * sy));
      g.lineTo(X(0), Yy(0.0222 * sy));
      g.lineTo(X(0.0035), Yy(0.0238 * sy));
      g.bezierCurveTo(X(0.006), Yy(0.0245 * sy), X(0.014), Yy(0.0205 * sy), X(0.0235), Yy(0.0138));
      g.bezierCurveTo(X(0.013), Yy(-0.0035), X(-0.013), Yy(-0.0035), X(-0.0235), Yy(0.0138));
      g.fill();
      g.restore();
    };
    lip(0, 1, dark ? new THREE.Color(0.8, 0.6, 0.6) : new THREE.Color(0.88, 0.6, 0.57), 0.55);
    g.strokeStyle = css(new THREE.Color(0.2, 0.07, 0.06), 0.75);
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(X(-0.0235), Yy(0.0142));
    g.quadraticCurveTo(X(-0.008), Yy(0.0112), X(0), Yy(0.0124));
    g.quadraticCurveTo(X(0.008), Yy(0.0112), X(0.0235), Yy(0.0142));
    g.stroke();
    // brows: hair by hair
    const H = over(hair, 0.94);
    g.lineCap = 'round';
    for (const s of [-1, 1]) for (let i = 0; i < 150; i++) {
      const t = i / 150, j = r();
      const z = 0.0125 + 0.036 * t;
      const y = 0.0955 + 0.0085 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.006 * Math.max(0, t - 0.6) + (j - 0.5) * 0.0072 * (1 - 0.6 * t);
      const a = 1.15 - 1.05 * t, l = 0.0052;
      g.strokeStyle = css(H, 0.6);
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(X(s * z), Yy(y));
      g.lineTo(X(s * (z + Math.cos(a) * l)), Yy(y + Math.sin(a) * l));
      g.stroke();
    }
    if (ch.hair !== 'bald') {
      // the hairline: fine roots coming out of the skin, not an edge
      const E = hairEdge();
      g.lineWidth = 1.1;
      g.strokeStyle = css(H, 0.34);
      for (let i = 0; i < 2600; i++) {
        const q = r() * (E.length - 1), k = Math.floor(q), f = q - k;
        const x = (E[k][0] + (E[k + 1][0] - E[k][0]) * f) * w, y = (1 - (E[k][1] + (E[k + 1][1] - E[k][1]) * f)) * h;
        const d = 7 - 17 * r() * r();
        g.beginPath();
        g.moveTo(x, y + d);
        g.lineTo(x + (r() - 0.5) * 4, y + d - 11);
        g.stroke();
      }
    }
    if (ch.beard !== 'none') {
      // stubble (and the shadow under a full beard)
      const full = ch.beard === 'full';
      const amt = full ? 0.75 : 0.3;
      // (laid on in soft strips, up to a soft edge: high at the ears, across
      // the cheeks, over the lip)
      for (let x = 0; x < w; x += 4) {
        // (how far round: 0 the middle, 1 in front of the ear)
        const t = Math.abs(x / w - 0.5) / 0.5;
        const y1 = Yy(0.034 - 0.009 * Math.sin(Math.min(1, t / 0.62) * Math.PI) + 0.03 * Math.max(0, (t - 0.55) / 0.45) ** 1.5), y0 = Yy(-0.07);
        const side = amt * (1 - Math.max(0, (t - 0.9) / 0.1));
        const gr = g.createLinearGradient(0, y1 - 14, 0, y0);
        gr.addColorStop(0, css(H, 0));
        gr.addColorStop(30 / (y0 - y1 + 14), css(H, side));
        gr.addColorStop(0.62, css(H, side * 0.9));
        gr.addColorStop(1, css(H, 0));
        g.fillStyle = gr;
        g.fillRect(x, y1 - 14, 4, y0 - y1 + 14);
      }
      for (let i = 0; i < (full ? 0 : 2600); i++) {
        const x = r(), t = Math.abs(x - 0.5) * 2, y = -0.055 + r() * 0.1;
        if (t > 0.94 || y > 0.03 - 0.008 * Math.sin(Math.min(1, t / 0.62) * Math.PI) + 0.03 * Math.max(0, (t - 0.55) / 0.45) ** 1.5) continue;
        g.fillStyle = css(H, 0.36);
        g.fillRect(x * w, Yy(y), 1.5, 1.5);
      }
      lip(0, 0.98, dark ? new THREE.Color(0.8, 0.55, 0.55) : new THREE.Color(0.9, 0.56, 0.53), 0.9);
    }
  }, { full: true });
}

// an eye: the white, the iris and its rim, the pupil, the lid's shadow
let EYES = null;
export function eyeTex() {
  if (!EYES) EYES = canvas(256, 128, (g, w, h) => {
    const k = w / EYE_UV[0]; // (a radian)
    g.fillStyle = '#e9e3dd';
    g.fillRect(0, 0, w, h);
    for (const [x, a] of [[0.12 * w, 0.55], [0.9 * w, 0.4]]) {
      const gr = g.createRadialGradient(x, h / 2, 0, x, h / 2, 40);
      gr.addColorStop(0, `rgba(196,112,98,${a})`);
      gr.addColorStop(1, 'rgba(196,112,98,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
    g.translate(w / 2, h / 2);
    const R = 0.45 * k;
    let gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 1.08);
    gr.addColorStop(0, '#8a5a30');
    gr.addColorStop(0.55, '#6e4424');
    gr.addColorStop(0.86, '#3a2212');
    gr.addColorStop(0.95, '#1d120b');
    gr.addColorStop(1, 'rgba(29,18,11,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, R * 1.08, 0, 7);
    g.fill();
    const r = rnd(5);
    g.lineWidth = 1;
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.3, q = 0.45 + r() * 0.4;
      g.strokeStyle = r() > 0.5 ? 'rgba(190,130,72,.35)' : 'rgba(30,16,8,.3)';
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4);
      g.lineTo(Math.cos(a) * R * q, Math.sin(a) * R * q);
      g.stroke();
    }
    g.fillStyle = '#060505';
    g.beginPath();
    g.arc(0, 0, R * 0.4, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath();
    g.arc(R * 0.3, -R * 0.34, R * 0.13, 0, 7);
    g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    gr = g.createLinearGradient(0, h * 0.2, 0, h * 0.5);
    gr.addColorStop(0, 'rgba(40,24,20,.75)');
    gr.addColorStop(1, 'rgba(40,24,20,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, { full: true });
  return EYES;
}

// ------------------------------------------------------------------ cloth and hair
// (bump maps: tiling)
function tile(w, h, f) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'), d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.max(0, Math.min(255, f(x / w, y / h) * 255)), i = (y * w + x) * 4;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const h2 = (i, j) => {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
// noise that repeats every nx by ny
const tn = (x, y, nx, ny, s) => {
  x *= nx;
  y *= ny;
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const q = (a, b) => h2((((a % nx) + nx) % nx) + s * 131, (((b % ny) + ny) % ny) + s * 57);
  return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v;
};
let CLOTH = null, STRANDS = null;
// crisp nylon: soft creases, sharper ones across them, a fine weave
export function clothBump() {
  if (!CLOTH) CLOTH = tile(256, 256, (x, y) => {
    const warp = tn(x, y, 3, 3, 9) * 0.12;
    const a = 1 - Math.abs(tn(x + warp, y + warp, 5, 7, 1) * 2 - 1);
    const b = 1 - Math.abs(tn(x - warp, y + warp, 11, 13, 2) * 2 - 1);
    return 0.52 * a * a + 0.3 * b * b * b + 0.12 * tn(x, y, 24, 24, 3) + 0.05 * tn(x, y, 128, 128, 4);
  });
  return CLOTH;
}
// hair: strands running down it (the colour's light and dark, and the bump)
export function strands() {
  if (!STRANDS) {
    STRANDS = tile(512, 64, (x, y) => {
      const w = x + (tn(x, y, 6, 2, 5) - 0.5) * 0.02;
      return 0.42 + 0.3 * tn(((w % 1) + 1) % 1, y, 200, 2, 1) + 0.2 * tn(((w % 1) + 1) % 1, y, 90, 2, 2) + 0.18 * tn(((w % 1) + 1) % 1, y, 24, 1, 3);
    });
    STRANDS.repeat.set(2, 1);
  }
  return STRANDS;
}
