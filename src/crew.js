// The owner's side of having mates aboard: who is on my boat, who may drive
// it, and who has been put off it. A mate at the wheel runs the boat on their
// own game while they hold it, so it answers their hands at once (helm.js);
// they send me what their hands and feet are doing and where their copy of
// the boat is, and my boat does the same and follows theirs (steer, follow).
// Mine is still the one everybody else is shown. I can take the wheel back
// whenever I like (O, or TAKE WHEEL) and put anybody off the boat (KICK OFF:
// they are in the water beside it and can't climb back aboard for a minute).
// It all goes out with my own position, under bc: w (who may drive) and k
// (who is barred), which every screen goes by.

import { clamp, wrapAngle } from './util.js';

const plain = (s) => String(s || '').replace(/[<>&"'`]/g, '');
// kicked off: how long before they can climb aboard again (s)
const BAR = 60;
// a mate at the wheel: how fast my boat closes on where theirs has it (s),
// and how old the last I heard of theirs can be and still be followed (s)
const FOLLOW = 0.25;
const STALE = 0.3;
// a wheel just taken: how long my boat takes to settle onto their copy of it
// (s). And how far apart the two can be and still be the same boat (m)
const SETTLE = 1.2;
const FAR = 60;

export class Crew {
  constructor(game) {
    this.g = game;
    this.driver = null; // the mate allowed at the wheel (their id in the lobby)
    this.barred = new Map(); // put off the boat: id -> seconds left
    this.asking = new Set(); // asking for the wheel right now
    this.t = 0;
    this.sig = '';
    this.s = { steer: 0 };
    // my boat settling onto a driver's copy of it: { r, t, x, z, a }
    this.fol = null;
    // how fast it is being moved over to theirs, on top of its own speed
    // (m/s: x, z), and when that was last so
    this.cv = [0, 0];
    this.cvAt = -1e9;
    this.el = document.getElementById('crew');
    if (this.el) {
      this.el.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]');
        if (b) this.act(b.dataset.act, b.dataset.id);
      });
    }
  }

  // the mates on my boat right now
  list() {
    const g = this.g, mp = g.mp, out = [];
    if (!mp.lobbyId || !g.spec.boat || g.state !== 'ride') return out;
    const me = mp.myId();
    for (const r of mp.remotes.values()) if (r.wbOn && r.wbWith === me && r.wb.peer === me && !this.barred.has(r.peer)) out.push(r);
    return out;
  }

  // the mate at my wheel this moment (or null)
  get driving() {
    const g = this.g;
    if (!this.driver || !g.walker) return null;
    const r = g.mp.remotes.get(this.driver);
    return r && r.wbOn && r.wb.mode === 2 && r.wbWith === g.mp.myId() ? r : null;
  }

  update(dt) {
    for (const [id, t] of this.barred) {
      if (t - dt <= 0) this.barred.delete(id);
      else this.barred.set(id, t - dt);
    }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.25;
    const g = this.g, list = this.list();
    // (the one who could drive has gone: off the boat, or out of the lobby)
    if (this.driver && !list.some((r) => r.peer === this.driver)) {
      const was = g.mp.remotes.get(this.driver);
      this.driver = null;
      if (g.walker) g.showHint(`${was ? '<b>' + plain(was.name) + '</b> is off your boat.' : 'Your driver has gone.'} Nobody is at the wheel.`, 2.6);
    }
    // somebody asking for the wheel: said once each time they ask
    const now = new Set();
    for (const r of list) {
      if (!r.crew.q || r.peer === this.driver) continue;
      now.add(r.peer);
      if (this.asking.has(r.peer)) continue;
      const how = g.input.usingGamepad || !g.mobile ? 'Press <kbd>Y</kbd> to hand over the wheel' : 'Tap <b>LET DRIVE</b> to hand over the wheel';
      g.showHint(`<b>${plain(r.name)}</b> asks to drive your boat. ${how}. You can take it back at any time.`, 5);
    }
    this.asking = now;
    this.draw(list);
  }

  // the list of who is aboard, with the buttons
  draw(list) {
    const el = this.el;
    if (!el) return;
    const at = this.driving;
    const sig = list.map((r) => r.peer + ':' + r.name + ':' + (at === r ? 'd' : r.peer === this.driver ? 'a' : this.asking.has(r.peer) ? 'q' : '')).join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    if (el.hidden === !!list.length) el.hidden = !list.length;
    if (!list.length) return void (el.innerHTML = '');
    let h = '<div class="crew-h">ON YOUR BOAT</div>';
    for (const r of list) {
      const id = plain(r.peer), may = r.peer === this.driver, ask = this.asking.has(r.peer);
      const note = at === r ? 'at the wheel' : may ? 'can drive' : ask ? 'asks to drive' : '';
      h += `<div class="crew-row${ask ? ' ask' : ''}"><span class="crew-n">${plain(r.name)}</span><span class="crew-s">${note}</span>` +
        `<button type="button" data-act="${may ? 'take' : 'allow'}" data-id="${id}">${may ? 'TAKE WHEEL' : 'LET DRIVE'}</button>` +
        `<button type="button" class="warn" data-act="kick" data-id="${id}">KICK OFF</button></div>`;
    }
    el.innerHTML = h;
  }

  act(what, id) {
    const g = this.g, r = g.mp.remotes.get(id);
    if (!r) return;
    if (what === 'allow') this.allow(r);
    else if (what === 'take') this.take(true);
    else if (what === 'kick') this.kick(r);
    this.t = 0;
    this.sig = null;
  }

  // Y: yes to whoever is asking
  yes() {
    for (const r of this.list()) {
      if (!this.asking.has(r.peer)) continue;
      this.allow(r);
      this.t = 0;
      return true;
    }
    return false;
  }

  // hand the wheel to a mate (I get up from it, if I'm sat at it)
  allow(r) {
    const g = this.g;
    this.driver = r.peer;
    // (not while that isn't allowed: in a race, say. Then it's off again)
    if (!g.walker && (!g.aboard.standUp() || !g.walker)) {
      this.driver = null;
      return;
    }
    const back = g.input.usingGamepad ? 'Hold <span class="pb pb-Y">Y</span>' : g.mobile ? 'Tap <b>WHEEL</b>' : 'Press <kbd>O</kbd>';
    g.showHint(`<b>${plain(r.name)}</b> can drive your boat now. ${back} to take the wheel back at any time.`, 4);
  }

  // the wheel is mine again. sit: and I'm back sat at it, if I'm on deck
  take(sit) {
    const g = this.g;
    this.driver = null;
    this.t = 0;
    if (sit && g.aboard.on && g.aboard.on.own) g.aboard.o();
  }

  // off my boat, and not back on it for a minute
  kick(r) {
    const g = this.g;
    this.barred.set(r.peer, BAR);
    if (this.driver === r.peer) this.driver = null;
    g.showHint(`<b>${plain(r.name)}</b> is off your boat, and can't climb back aboard for a minute.`, 3);
  }

  // the boat's controls this frame, when I'm not at the wheel: a mate's, if
  // one is driving (true then)
  steer(c, dt) {
    const r = this.driving;
    if (!r) return false;
    const d = r.crew.d;
    // (nothing heard from them for a moment: the boat idles)
    const fresh = performance.now() / 1000 - (r.heard || 0) < 1.2;
    if (!fresh || !Array.isArray(d) || d.length < 4 || d.length > 5 || !d.every((v) => Number.isFinite(v))) {
      this.s.steer = 0;
      return true;
    }
    // (a tinny: the driver's weight is what stands it on its stern)
    c.lean = this.g.spec.bash && d.length > 4 ? clamp(d[4], -1, 1) : 0;
    c.throttle = clamp(d[0], 0, 1);
    c.brake = clamp(d[1], 0, 1);
    // (what they send comes a dozen times a second: eased, so the wheel
    // turns, not ticks)
    this.s.steer += (clamp(d[2], -1, 1) - this.s.steer) * (1 - Math.exp(-dt / 0.06));
    c.steer = this.s.steer;
    c.trimCmd = clamp(Math.round(d[3]), -1, 1);
    return true;
  }

  // My boat with a mate at the wheel, after it has moved this frame: it goes
  // where their copy of it goes. The two run the same boat from the same
  // hands, so they stay close by themselves; this takes up what little they
  // drift apart (and all of it, when one of them hits something the other
  // missed), eased, so that nothing on my screen jumps. Only where it is on
  // the water, which way it points and how fast: how it sits on the waves is
  // its own.
  follow(p, dt) {
    const r = this.driving;
    if (!r) return;
    const S = r.crew.s, now = performance.now() / 1000;
    if (!Array.isArray(S) || S.length !== 6 || !S.every((v) => Number.isFinite(v))) return;
    if (Math.abs(S[0]) > 3000 || Math.abs(S[1]) > 3000) return;
    // (on from when it was sent to now, along the way it was going. Nothing
    // new from them for a moment, a hiccup on the line: my boat carries on by
    // itself with the last they did, and closes up again when they're back;
    // held to a place that has stopped coming, it would stall)
    const last = r.samples[r.samples.length - 1];
    const age = last ? now - last.t : 9;
    if (age > STALE) return;
    const k = 1 - Math.exp(-dt / FOLLOW);
    const t = Math.max(0, age);
    const tx = S[0] + S[3] * t, tz = S[1] + S[4] * t, ta = S[2] + S[5] * t;
    // (a wheel just taken, or picked up again after a gap: their copy starts
    // from where my boat is DRAWN on their screen, a moment behind where it
    // is. Going at any speed that is metres: taken up slowly, not in one tug)
    let F = this.fol;
    if (!F || F.r !== r || now - F.t > 0.5) F = this.fol = { r, t: now, x: p.px - tx, z: p.pz - tz, a: wrapAngle(p.yaw - ta) };
    // (nowhere near: not my boat they have. Theirs comes back to mine, helm.js)
    if (Math.hypot(p.px - tx, p.pz - tz) > FAR) {
      this.fol = null;
      return;
    }
    const e = Math.exp(-dt / SETTLE);
    F.x *= e;
    F.z *= e;
    F.a *= e;
    F.t = now;
    const mx = (tx + F.x - p.px) * k, mz = (tz + F.z - p.pz) * k;
    p.px += mx;
    p.pz += mz;
    // (everybody else is told the speed it is really moving at: the ones
    // whose line is slow draw it on ahead by that, between what they hear)
    if (dt > 0.001) {
      this.cv[0] = clamp(mx / dt, -15, 15);
      this.cv[1] = clamp(mz / dt, -15, 15);
      this.cvAt = now;
    }
    p.vx += (S[3] - p.vx) * k;
    p.vz += (S[4] - p.vz) * k;
    // (turned about straight up, so the trim and the heel stay its own)
    const a = wrapAngle(ta + F.a - p.yaw) * k * 0.5, s = Math.sin(a), c = Math.cos(a);
    const qx = p.qx, qy = p.qy, qz = p.qz, qw = p.qw;
    p.qx = c * qx + s * qz;
    p.qy = c * qy + s * qw;
    p.qz = c * qz - s * qx;
    p.qw = c * qw - s * qy;
    p.wy += (S[5] - p.wy) * k;
  }

  // (multiplayer.js) what following a driver's copy adds to my boat's speed
  // over the water right now (i: 0 x, 1 z)
  moved(i) {
    return performance.now() / 1000 - this.cvAt < 0.1 ? this.cv[i] : 0;
  }

  // out with my position: who may drive (w), who is barred (k)
  pack(bc) {
    if (this.driver) bc.w = this.driver;
    if (this.barred.size) bc.k = [...this.barred.keys()].slice(0, 6);
  }
}
