// The game's black box: what was it doing when the 3D picture stopped?
//
// A browser can take a page's 3D picture away: its graphics restarted, ran
// out of memory, or were asked for something the graphics chip could not do.
// It does not say why. A picture it hands straight back is no trouble (the
// game carries on drawing). One it does not hand back used to leave a frozen
// screen for good; and a browser that has just lost a site's picture stops 3D
// on that site for a couple of minutes, so nothing draws until the page is
// loaded again. So:
//
// - Each time the picture is lost a note is kept: when, how long after the
//   page loaded, the graphics, the map, what the player was doing, and how far
//   the drawing had got. The start page (#nogo in index.html) shows the notes
//   in small print, to be sent in a screenshot.
// - If the picture is not back in a few seconds the game loads again, where
//   the start page waits for the browser to let it in. By itself the first
//   time, with a button after that, so a computer that keeps losing it is not
//   sent round in circles.
// - A picture lost in the game's first seconds was most likely lost to the
//   game's own drawing. The next start is then a SAFE one (quality.js): the
//   plainest graphics, with nothing switched on that a graphics chip is known
//   to trip over.
// - On a computer that has lost its picture lately (and on test links), the
//   first half minute of drawing is traced: after each thing drawn, the game
//   makes the graphics chip finish it (one pixel read back) and then asks the
//   graphics a question they must answer before it goes on (a few bytes
//   written to a buffer and read back). The first question that gets no
//   answer names the thing that was being drawn when they stopped.

import { PROBE, PROBE_MS } from './probe.js';

const KEY = 'jr-gl-lost'; // the notes (the start page reads them too)
const DIED = 'jr-died'; // the starts the browser ended, each with how far it had got (index.html keeps the list, from the trail below)
// when the next starts are to be safe ones (quality.js reads it). (2: the ones
// set before the sea's cut was mended, 2026-12-29, were set by that fault)
export const SAFE_KEY = 'jr-gl-safe2';
const EARLY = 40; // seconds after the page loads: a picture lost by then was lost to the start
const WAIT = 6000; // how long the browser gets to hand the picture back
const TRACE_MS = 30000; // how long the drawing is traced
const EVERY = 3; // frames in which every single thing drawn is asked after
const TEST = /^(localhost|127\.0\.0\.1)$|^[a-z0-9-]+\.jetskirider\.pages\.dev$/;
// what the graphics can say went wrong
const GL_ERR = { 0x500: 'INVALID_ENUM', 0x501: 'INVALID_VALUE', 0x502: 'INVALID_OPERATION', 0x505: 'OUT_OF_MEMORY', 0x506: 'INVALID_FRAMEBUFFER_OPERATION', 0x9242: 'CONTEXT_LOST' };

const read = () => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
};
const write = (all) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all.slice(-6)));
  } catch {
    /* no storage: no notes */
  }
};

// the nearest name up the tree: most small parts have none of their own
function named(o) {
  for (let i = 0; o && i < 5; i++, o = o.parent) if (o.name) return o.name;
  return '';
}

// one thing being drawn, in a few words
function what(o, m, geo) {
  let s = o ? named(o) || o.type : '?';
  if (o && o.isInstancedMesh) s += ' x' + o.count;
  if (m) {
    s += ' / ' + (m.name || m.type);
    if (m.isShaderMaterial && m.uniforms) s += ' {' + Object.keys(m.uniforms).slice(0, 3).join(',') + '}';
  }
  const p = geo && geo.attributes && geo.attributes.position;
  if (p) s += ' / ' + p.count + 'v';
  return s.slice(0, 120);
}

export class BlackBox {
  constructor(game, map) {
    this.g = game;
    this.map = map; // this map's id
    this.t0 = Date.now() - Math.round(performance.now()); // when the page began
    this._stage = 'start';
    this.trailed = 0; // when the trail was last written
    // (the start page can ask for the trail and the note: index.html, main.js)
    window.jrBox = this;
    window.jrTrail = () => this.trail();
    this.frames = 0; // frames drawn
    this.draws = 0; // things drawn in this frame so far
    this.lastDraws = 0; // and in the frame before
    this.first = 0; // when the first frame was drawn
    this.said = []; // what the 3D engine complained of
    this.tracing = false;
    this.asks = 0;
    this.stopped = ''; // where the graphics stopped answering
    this.err = ''; // the first error the graphics gave, and where
    this.noted = 0; // when this visit's note was last written
    this.safeSaid = false;
  }

  // how far the start has got (main.js sets it)
  get stage() {
    return this._stage;
  }

  set stage(s) {
    this._stage = s;
    this.trail();
  }

  // The trail: where this start is, kept where the next visit can read it. A
  // page that leaves in good order takes it away (index.html); one the
  // browser kills cannot, and that is how the next visit knows, and how far
  // it had got. (d: the thing about to be drawn, in the first frames)
  trail(d) {
    if (document.visibilityState === 'hidden') return;
    const q = this.g.quality;
    this.trailed = performance.now();
    if (d) this.at = d; // (the last thing sent to be drawn: for the note too)
    // (the start page keeps it: index.html)
    window.jrCrumb?.({ t: this.t0, up: Math.round(performance.now() / 1000), s: this._stage, f: this.frames, d: d || '', g: q ? (q.safe ? 'safe ' + q.tier : q.wantsUltra ? 'ultra' : q.lite ? 'light ' + q.tier : 'full') : '', e: this.said.length ? this.said.join(' | ').slice(0, 500) : '' });
  }

  // once the renderer is made: listen for the picture going, and trace
  attach(renderer, canvas) {
    this.r = renderer;
    this.canvas = canvas;
    this.gl = renderer.getContext();
    canvas.addEventListener('webglcontextlost', (e) => this.lost(e));
    canvas.addEventListener('webglcontextrestored', () => this.back());
    this.listen();
    // (every thing drawn goes through here: counted, and asked after while tracing)
    const box = this, draw = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      box.draws++;
      if (!box.tracing) return draw.call(this, camera, scene, geometry, material, object, group);
      const had = renderer.info.programs ? renderer.info.programs.length : 0;
      box.now = [object, material, geometry];
      // (in the first frames the trail names each thing before it is drawn)
      if (box.frames < EVERY) box.trail(box.where(false));
      draw.call(this, camera, scene, geometry, material, object, group);
      // (always in the first frames; after that only where a new shader came in)
      if (box.all || box.frames < EVERY || (renderer.info.programs ? renderer.info.programs.length : 0) !== had) box.ask(false);
    };
    // (on test links, and where the browser ended the last start)
    let on = TEST.test(location.hostname) || window.jrDied > 0;
    // (a computer that lost its picture in the last day and did not get it back)
    if (!on) on = read().some((n) => !n.back && Date.now() - n.t < 86400000);
    try {
      if (!on) on = !!localStorage.getItem(SAFE_KEY);
    } catch {
      /* no storage */
    }
    // (?gltrace=1 traces, =0 does not, =all asks after every single thing drawn
    // for the whole half minute, not just in the first frames)
    const ask = new URLSearchParams(location.search).get('gltrace');
    if (ask !== null) on = ask !== '0';
    this.all = ask === 'all';
    // (a test start is always traced, and its last one asks after every draw: probe.js)
    if (PROBE.on) {
      on = true;
      this.all = this.all || !!PROBE.asis;
    }
    // (the question needs WebGL 2, which the game needs anyway)
    this.tracing = on && !!this.gl && typeof this.gl.getBufferSubData === 'function';
  }

  // what the 3D engine complains of (a shader that would not build, say)
  listen() {
    const keep = (args) => {
      try {
        const s = Array.prototype.map.call(args, (a) => (typeof a === 'string' ? a : a && a.message ? a.message : '')).join(' ').replace(/\s+/g, ' ').trim();
        if (!/THREE|WebGL|shader|GL_/i.test(s)) return;
        const t = s.slice(0, 400);
        if (this.said.includes(t)) return;
        this.said.push(t);
        if (this.said.length > 4) this.said.shift();
        // (kept by the start page too, for the next visit: index.html)
        window.jrNote?.('3D: ' + s.slice(0, 1200));
      } catch {
        /* never in the way of the message itself */
      }
    };
    for (const k of ['warn', 'error']) {
      const was = console[k];
      console[k] = function () {
        keep(arguments);
        return was.apply(console, arguments);
      };
    }
  }

  // Make the graphics finish what was drawn, then ask them something they
  // must answer before the game goes on. No answer: this is where they
  // stopped.
  ask(end) {
    const gl = this.gl;
    let ok = false, err = 0;
    try {
      // (what the drawing itself got wrong, before the questions add their own)
      err = gl.getError();
      const T = gl.COPY_WRITE_BUFFER;
      if (!this.buf) {
        this.buf = gl.createBuffer();
        this.out = new Uint8Array(4);
        this.back4 = new Uint8Array(4);
        this.px = new Uint8Array(4);
        this.pxf = new Float32Array(4);
        gl.bindBuffer(T, this.buf);
        gl.bufferData(T, 4, gl.STREAM_READ);
      } else gl.bindBuffer(T, this.buf);
      // 1. one pixel read back: the chip has to finish the drawing to give it
      // (not from a target with smoothed edges, which cannot be read)
      const rt = this.r.getRenderTarget();
      if (!rt || !rt.samples) {
        const bytes = !rt || !rt.texture || rt.texture.type === 1009; // (THREE.UnsignedByteType)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, bytes ? gl.UNSIGNED_BYTE : gl.FLOAT, bytes ? this.px : this.pxf);
      }
      // 2. a few bytes written and read back: are the graphics still there?
      const a = this.out, b = this.back4;
      a[0] = (this.asks++ % 250) + 1;
      a[1] = 165;
      a[2] = 90;
      a[3] = 60;
      b.fill(0);
      gl.bufferSubData(T, 0, a);
      gl.getBufferSubData(T, 0, b);
      gl.bindBuffer(T, null);
      ok = b[0] === a[0] && b[1] === 165 && b[2] === 90;
      gl.getError(); // (the questions' own, if any)
    } catch {
      ok = false;
    }
    if (err && !this.err) this.err = (GL_ERR[err] || '0x' + err.toString(16)) + ' at ' + this.where(end);
    if (!ok) {
      this.stopped = this.where(end);
      this.tracing = false;
      // (kept at once: the browser may be slow to say the picture is gone)
      this.keep(false);
      this.probeEnd('lost');
    }
    return ok;
  }

  where(end) {
    const n = this.now, rt = this.r.getRenderTarget();
    const to = rt ? Math.round(rt.width) + 'x' + Math.round(rt.height) + ' target' : 'screen';
    const last = n ? what(n[0], n[1], n[2]) : 'nothing';
    return end ? 'end of frame ' + (this.frames + 1) + ' (' + this.draws + ' drawn, last ' + last + ')' : 'frame ' + (this.frames + 1) + ', draw ' + this.draws + ': ' + last + ' to ' + to;
  }

  // a frame has been drawn (main.js, after the picture is made)
  drawn() {
    const t = performance.now();
    if (!this.first) this.first = t;
    if (this.tracing) {
      if (t - this.first > TRACE_MS) this.tracing = false;
      else this.ask(true);
    }
    this.frames++;
    this.lastDraws = this.draws;
    this.draws = 0;
    // (a test start: how long it has been drawing, not counting time it was
    // not in front, and when it has drawn long enough it has passed: probe.js)
    if (PROBE.on && !this.probed) {
      const gap = t - (this.probeAt || t);
      this.probeT = (this.probeT || 0) + Math.min(gap, 100);
      this.probeAt = t;
      // (the last few frames' times: did it stall before the picture went?)
      const d = this.dts || (this.dts = []);
      d.push(Math.round(gap));
      if (d.length > 8) d.shift();
      if (this.probeT > PROBE_MS) this.probeEnd('ok');
      else if (this.frames === 1 || t - (this.probeSaid || 0) > 1000) {
        this.probeSaid = t;
        window.jrProbeRun?.({ f: this.frames, s: Math.round(this.probeT / 1000) });
      }
    }
    // (the trail: every frame at first, then every second, then now and then)
    const up = t - this.first;
    if (this.frames < 6 || t - this.trailed > (up < 60000 ? 1000 : 10000)) this.trail();
    // (a minute of drawing: this start is a good one, the bad ones are forgotten)
    if (up > 60000 && !this.held) {
      this.held = true;
      try {
        localStorage.removeItem(DIED);
      } catch {
        /* no storage */
      }
    }
    // (a safe start that is holding: say so, once, out on the water)
    const g = this.g;
    if (!this.safeSaid && g.quality && g.quality.safe && g.state === 'ride' && t - this.first > 8000) {
      this.safeSaid = true;
      g.showHint?.('<b>SAFE GRAPHICS ON</b>: the 3D picture stopped on this computer last time. Change it in Settings.', 7);
    }
  }

  // the note itself
  note() {
    const g = this.g, q = g.quality, r = this.r, i = r && r.info;
    const n = {
      t: Date.now(),
      up: Math.round(performance.now() / 1000),
      vis: document.visibilityState === 'visible' ? 1 : 0,
      g: q ? (q.safe ? 'safe ' + q.tier : q.wantsUltra ? 'ultra' : q.lite ? 'light ' + q.tier : 'full') : 'starting',
      m: this.map,
      w: g.surf && g.surf.on ? 'surfing' : g.state === 'ride' ? 'riding' : g.state || 'starting',
    };
    const x = [];
    if (this.stage !== 'running') x.push('start: ' + this.stage);
    x.push('frame ' + this.frames + (this.first ? ' after ' + ((performance.now() - this.first) / 1000).toFixed(1) + ' s of drawing' : ''));
    if (this.stopped) x.push('STOPPED AT ' + this.stopped);
    else if (this.asks) x.push('answered ' + this.asks + ' times' + (this.tracing ? '' : ', trace over'));
    if (!this.stopped && this.at) x.push('last sent to be drawn: ' + this.at);
    if (this.err) x.push('GL error ' + this.err);
    try {
      if (i) x.push((i.programs ? i.programs.length : 0) + ' shaders, ' + i.memory.textures + ' textures, ' + i.memory.geometries + ' shapes, ' + this.lastDraws + ' draws');
      const c = this.canvas, at = this.gl && this.gl.getContextAttributes && this.gl.getContextAttributes();
      x.push(c.width + 'x' + c.height + (at && at.antialias ? ' aa' : '') + ' @' + (window.devicePixelRatio || 1));
      if (g.spec && g.spec.id) x.push('craft ' + g.spec.id);
    } catch {
      /* whatever could be read */
    }
    if (this.said.length) x.push('said: ' + this.said.join(' | '));
    n.x = x.join('; ').slice(0, 900);
    return n;
  }

  // write this visit's note (one note a loss: the trace may write it first)
  keep(isNew) {
    const all = read(), n = this.note();
    if (!isNew && this.noted && all.length && all[all.length - 1].t === this.noted) all[all.length - 1] = n;
    else all.push(n);
    this.noted = n.t;
    write(all);
    // (a start page that is up shows it)
    window.jrMore?.();
  }

  // the browser took the picture away
  lost(e) {
    this.tracing = false;
    this.lostUp = performance.now() / 1000;
    if (e && e.statusMessage) this.said.push(String(e.statusMessage).slice(0, 150));
    // (the trace has just written a note for this very loss: fill it in)
    this.keep(!(this.noted && Date.now() - this.noted < 15000));
    // (a test start: that is its answer, and the next one follows: probe.js)
    if (PROBE.on) return this.probeEnd('lost');
    clearTimeout(this.wait);
    this.wait = setTimeout(() => this.gone(), WAIT);
  }

  // A test start is over (probe.js): the start page keeps how it went and
  // loads the next one. out: 'ok' (it kept its picture) or 'lost'.
  probeEnd(out) {
    if (!PROBE.on || this.probed) return;
    this.probed = true;
    const c = this.canvas, n = this.note();
    window.jrProbeEnd?.(out, { f: this.frames, s: +((this.probeT || 0) / 1000).toFixed(1), px: c ? c.width + 'x' + c.height : '', g: n.g, x: out === 'lost' ? n.x : '', d: (this.dts || []).join(' '), h: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0 });
  }

  // (it gave it back: the game draws again by itself)
  back() {
    clearTimeout(this.wait);
    this.wait = 0;
    const all = read();
    if (all.length) {
      all[all.length - 1].back = 1;
      write(all);
    }
  }

  // (it did not)
  gone() {
    // lost in the first seconds: the next starts are safe ones
    try {
      if (this.lostUp < EARLY) localStorage.setItem(SAFE_KEY, String(Date.now()));
    } catch {
      /* no storage */
    }
    let auto = false;
    try {
      auto = Date.now() - (+sessionStorage.getItem(KEY) || 0) > 180000;
      if (auto) sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* no storage: the button */
    }
    if (auto) location.reload();
    else if (window.jrNoGo) window.jrNoGo('lost');
  }
}
