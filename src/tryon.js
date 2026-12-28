// Seeing a style on you before it is yours (the Pearl shop and the pass).
// The menu steps aside. A name tag hangs over your rider the way everyone
// online would see it, an outfit goes on, and for a jet colour, an underglow,
// a decal or a wrap your craft pulls away with the camera behind it, so the
// water and the paint are seen moving. Leaving puts the craft and the camera
// back exactly where they were: nothing is bought, worn or sent to anyone.

import { clamp, damp, wrapAngle } from './util.js';
import { itemOf } from './cosmetics.js';

const $ = (id) => document.getElementById(id);
const KIND = { wrap: 'WRAP', jet: 'JET COLOUR', dec: 'DECAL', glow: 'UNDERGLOW', fit: 'OUTFIT', tag: 'NAME TAG' };
// how each kind is shown. cam: 'you' close on the rider, 'chase' behind the
// craft, 'round' circling it. speed: m/s the craft is driven at (none: it sits)
const SCENE = {
  tag: { cam: 'you', span: 1.75, mid: 0.08 },
  fit: { cam: 'you' },
  jet: { cam: 'chase', speed: 13 },
  glow: { cam: 'round', speed: 7 },
  dec: { cam: 'round', speed: 6 },
  wrap: { cam: 'round', speed: 6 },
};
// the steer that swings the bow towards a rising yaw
const YAW_UP = -1;

export class TryOn {
  constructor(game) {
    this.g = game;
    this.on = null;
    $('tryBack').addEventListener('click', () => this.stop());
    $('tryBuy').addEventListener('click', () => this.act());
  }

  // o: { kicker, sub, act: { label, off, go() } } (act: the one thing you
  // can do about it from here: buy it, wear it, take it off)
  start(kind, id, o = {}) {
    const g = this.g;
    const it = itemOf(kind, id);
    const sc = SCENE[kind];
    if (!it || !sc || g.state !== 'menu') return false;
    if (this.on) this.stop();
    // (what it can be seen on: an outfit on anyone not in bike gear, a jet
    // colour on anything with a jet (a propeller's wash stays white), the
    // paint on a jet ski)
    const spec = g.spec;
    let why = '';
    if (kind === 'fit') {
      if (spec.car && !g.menuWalker) why = 'Pick a jet ski or a boat in the GARAGE to see the outfit';
    } else if (kind === 'wrap' && it.lights && !it.cw) {
      // (strings of lights go on anything that floats)
      if (spec.car) why = 'Pick a jet ski or a boat in the GARAGE to see the lights';
    } else if (kind !== 'tag' && (spec.car || (spec.boat && (kind !== 'jet' || spec.drive !== 'jet')))) why = 'Pick a jet ski in the GARAGE to see it';
    if (why) {
      g.toast('NOT ON THIS ONE', why, 0);
      return false;
    }
    if (g.showcaseOn) g.closeShowcase(false);
    if (g.photo && g.photo.on) g.photo.exit();
    const p = g.phys, m = g.mooring;
    this.on = {
      kind, id, o, ...sc, t: 0, slow: 0, steer: 0,
      // where everything was
      x: p.px, y: p.py, z: p.pz, q: [p.qx, p.qy, p.qz, p.qw], yaw: p.yaw, trim: p.trim, orbit: g.cam.orbit,
      moor: sc.speed && m && (m.state || m.beached) ? { state: m.state, anchor: { ...m.anchor }, peer: m.peer, peerName: m.peerName, side: m.side, beached: m.beached } : null,
    };
    // (at anchor or on the sand the gas would not take it anywhere)
    if (this.on.moor) m.clear(true);
    this.wear(kind, id);
    // (the race circle's floating sign would sit over the picture)
    const cg = g.race && g.race.circleGroup;
    if (cg) {
      this.on.sign = cg.visible;
      cg.visible = false;
    }
    $('tryKicker').textContent = (o.kicker || 'PREVIEW') + ' · ' + KIND[kind];
    $('tryName').textContent = it.name;
    $('trySub').textContent = o.sub || '';
    const col = typeof it.color === 'string' ? it.color : it.color != null ? '#' + (it.color >>> 0).toString(16).padStart(6, '0') : '';
    $('tryOn').style.setProperty('--rar', col || '#bff7ff');
    const tag = $('tryTag');
    tag.hidden = true;
    if (kind === 'tag') {
      $('tryTagLv').textContent = $('tagLv').textContent;
      $('tryTagName').textContent = $('mpName').value.trim() || 'Rider';
      $('tryTagName').style.color = col;
      if (it.fx) $('tryTagName').dataset.fx = it.fx;
      else delete $('tryTagName').dataset.fx;
    }
    this.button();
    $('tryOn').hidden = false;
    document.body.classList.add('showcasing', 'trying');
    return true;
  }

  // the look goes on (or comes off again)
  wear(kind, id) {
    const g = this.g;
    if (kind === 'tag') return;
    g.previewFit = kind === 'fit' ? id : null;
    g.previewWrap = kind === 'wrap' ? id : null;
    g.tryEq = id && kind !== 'fit' && kind !== 'wrap' ? { kind, id } : null;
    g.buildSki();
    // (by a 4WD you stand at the door: that figure changes too)
    if (kind === 'fit' && g.menuWalker) g.dropMenuWalker();
  }

  button() {
    const a = this.on && this.on.o.act;
    const b = $('tryBuy');
    b.hidden = !a;
    if (!a) return;
    b.innerHTML = a.label;
    b.disabled = !!a.off;
  }

  act() {
    const a = this.on && this.on.o.act;
    if (!a || a.off) return;
    // (back where you were first: what you bought goes on you there)
    this.stop();
    a.go();
  }

  stop() {
    const o = this.on;
    if (!o) return;
    const g = this.g;
    this.on = null;
    this.wear(o.kind, null);
    if (o.sign !== undefined && g.race && g.race.circleGroup) g.race.circleGroup.visible = o.sign;
    if (o.speed && g.state === 'menu') {
      const p = g.phys;
      p.reset(o.x, o.z, o.yaw);
      // (and the water as it was: no spray or wake left hanging from the run)
      if (g.foam) g.foam.clear();
      if (g.spray) g.spray.clear();
      if (g.effects && g.effects.jet && g.effects.jet.clear) g.effects.jet.clear();
      // (its heading reads right at once, not after the next step)
      if ('fhx' in p) {
        p.fhx = Math.cos(o.yaw);
        p.fhz = -Math.sin(o.yaw);
      }
      if (o.trim !== undefined) p.trim = o.trim;
      p.ctrl.throttle = p.ctrl.trimCmd = 0;
      // (and back on its anchor, if it was on one)
      if (o.moor) Object.assign(g.mooring, o.moor);
    }
    g.cam.orbit = o.orbit;
    $('tryOn').hidden = true;
    $('tryTag').hidden = true;
    document.body.classList.remove('showcasing', 'trying');
    if (g.state === 'menu') {
      g.updateCamera(0, true);
      g.refreshMenu();
    }
  }

  // every frame, in place of the menu's idle controls
  drive(c, dt) {
    const o = this.on;
    const g = this.g;
    if (!o) return;
    if (g.state !== 'menu') return this.stop();
    o.t += dt;
    if (!o.speed) return;
    const p = g.phys, T = p.tele;
    const want = Math.min(o.speed, g.spec.top * 0.6);
    c.throttle = clamp(0.3 + (want - T.speed) * 0.22, 0, 1);
    // (a jet colour is in the water it throws: trimmed up, there is more of it)
    c.trimCmd = o.kind === 'jet' && p.trim < 0.5 ? 1 : 0;
    // a lazy loop that stays near where it set off, turning away from the
    // shallows well before them
    const yaw = p.yaw;
    const deep = (da, d) => g.world.depthAt(p.px + Math.cos(yaw + da) * d, p.pz - Math.sin(yaw + da) * d);
    const L = Math.min(deep(0.6, 18), deep(0.5, 38)), R = Math.min(deep(-0.6, 18), deep(-0.5, 38)), F = Math.min(deep(0, 14), deep(0, 30));
    let turn = 0.16;
    const hx = o.x - p.px, hz = o.z - p.pz;
    if (hx * hx + hz * hz > 70 * 70) turn = clamp(wrapAngle(Math.atan2(-hz, hx) - yaw) * 0.9, -0.55, 0.55);
    if (Math.min(L, R, F) < 2.2) turn = L >= R ? 0.9 : -0.9;
    o.steer = damp(o.steer, turn, 0.25, dt);
    c.steer = YAW_UP * o.steer;
    // (run aground or against something all the same: start again from the spot)
    o.slow = o.t > 2.5 && T.speed < 1.2 ? o.slow + dt : 0;
    if (o.slow > 2.5) {
      o.slow = 0;
      o.t = 0;
      p.reset(o.x, o.z, o.yaw);
    }
  }

  // where the menu's camera should be (false: not ours, the rider close-up
  // does it)
  camera(des, lookAt, big) {
    const o = this.on;
    if (!o || o.cam === 'you') return false;
    const p = this.g.phys;
    const yaw = p.yaw;
    const chase = o.cam === 'chase';
    // behind the craft and off to one side, so the water it throws is seen
    // without hiding it (swaying a little), or going right round it
    // (an upright phone is narrow: more behind it and further back, so the
    // water stays in the picture)
    const tall = innerHeight > innerWidth * 1.2;
    const a = yaw + Math.PI + (chase ? (tall ? 0.38 : 0.72) + Math.sin(o.t * 0.4) * (tall ? 0.2 : 0.3) : 0.5 + o.t * 0.32);
    const r = (chase ? (tall ? 9.2 : 7.4) : tall ? 7.4 : 6.3) * big;
    des.set(p.px + Math.cos(a) * r, p.py + (chase ? 2.1 : 1.5) * Math.sqrt(big), p.pz - Math.sin(a) * r);
    const ahead = chase ? 1.2 : 0;
    lookAt.set(p.px + Math.cos(yaw) * ahead, p.py + 0.55, p.pz - Math.sin(yaw) * ahead);
    return true;
  }

  // the name tag, over your head (after the camera has moved)
  place(camera, head, v) {
    const o = this.on;
    if (!o || o.kind !== 'tag') return;
    const tag = $('tryTag');
    head.getWorldPosition(v);
    v.y += 0.36;
    v.project(camera);
    if (v.z > 1) return void (tag.hidden = true);
    tag.hidden = false;
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(1.5)`;
  }
}
