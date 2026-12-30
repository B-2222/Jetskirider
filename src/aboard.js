// Aboard a boat on foot: a mate's (stop beside it or swim up to it, press O)
// or your own (O at the wheel gets you up from it). You walk about on it as
// it drives, wherever there is deck to stand on (deckmap.js works that out
// from the boat's own shape), you can sit down on its seats, and you can jump
// over the side. Where you are is kept in the boat's own frame and sent that
// way, so on everybody's screen you stay planted on the deck however fast the
// boat is going. On a mate's boat you can ask for the wheel: if they let you,
// you drive it (your controls go to them: crew.js) until they take it back.

import * as THREE from 'three';
import { deckMapFor, NO_DECK } from './deckmap.js';
import { clamp, wrapAngle } from './util.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _d = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const YAX = new THREE.Vector3(0, 1, 0);
const plain = (s) => String(s || '').replace(/[<>&"'`]/g, '');
// which way a boat points, from how it's turned
const yawOf = (q) => {
  _v.set(1, 0, 0).applyQuaternion(q);
  return Math.atan2(-_v.z, _v.x);
};
// too fast to hop onto (m/s)
const HOP_MAX = 6;
const r2 = (v) => Math.round(v * 100) / 100;
// how near the helm you stand to take the wheel (m)
const HELM_R = 1.6;
// how long an ask for the wheel stays up (s)
const ASK = 10;

// --- sat down, or at the wheel: the same figure, posed the way a driver is ---
// What a rider sat on a seat is posed against (rider.js poses a driver from a
// craft's seat, footrests and grips: this stands in for the craft). Its own
// frame: the seat's cushion at the origin, facing +x.
export function seatRig() {
  const rig = new THREE.Object3D();
  const gl = new THREE.Object3D(), gr = new THREE.Object3D();
  // (hands on the thighs)
  gl.position.set(0.33, 0.17, -0.15);
  gr.position.set(0.33, 0.17, 0.15);
  rig.add(gl, gr);
  const V = () => new THREE.Vector3();
  rig.fake = { anchors: { boat: true, standup: false, seat: new THREE.Vector3(0, 0.1, 0), footL: V(), footR: V(), footBackL: V(), footBackR: V() }, gripL: gl, gripR: gr };
  rig.tele = { u: 0, pitch: 0, slip: 0, gLat: 0, gLong: 0, airborne: false, impact: 0 };
  return rig;
}

// rider: a Rider (rider.js) standing in the scene; host: the boat's group;
// s: { x, y, z, yaw, drop } where the seat is in the boat's frame, which way
// it faces and how far under it the floor is
export function poseSeated(rider, rig, host, s, dt) {
  rig.position.set(s.x, s.y, s.z).applyQuaternion(host.quaternion).add(host.position);
  rig.quaternion.copy(host.quaternion).multiply(_q.setFromAxisAngle(YAX, s.yaw));
  rig.updateMatrixWorld(true);
  const A = rig.fake.anchors, G = rig.fake;
  if (s.drop < 0.12) {
    // sat on the deck itself: legs out in front, knees up, hands on them
    A.footL.set(0.8, 0.03, -0.14);
    A.footR.set(0.8, 0.03, 0.14);
    G.gripL.position.set(0.42, 0.37, -0.17);
    G.gripR.position.set(0.42, 0.37, 0.17);
  } else {
    // (a low seat: legs out in front; a high one: feet under the knees.
    // Hands on the thighs)
    const d = clamp(s.drop, 0.22, 0.85), fx = clamp(0.78 - 0.62 * d, 0.3, 0.64);
    A.footL.set(fx, 0.02 - d, -0.13);
    A.footR.set(fx, 0.02 - d, 0.13);
    G.gripL.position.set(0.33, 0.17, -0.15);
    G.gripR.position.set(0.33, 0.17, 0.15);
  }
  A.footBackL.copy(A.footL);
  A.footBackR.copy(A.footR);
  // (sat upright whichever way the boat is pitching under the seat)
  _v.set(1, 0, 0).applyQuaternion(rig.quaternion);
  rig.tele.pitch = Math.asin(clamp(_v.y, -1, 1));
  rider.group.position.copy(rig.position);
  rider.group.quaternion.copy(rig.quaternion);
  rider.update(dt, rig.fake, rig, { steer: 0, lean: 0, tele: rig.tele, sea: 0.5, superman: 0 });
}

// at the wheel of a boat: exactly as its own driver sits (or stands) at it
export function poseAtWheel(rider, host, model, steer, tele, dt) {
  host.updateMatrixWorld(true);
  rider.group.position.copy(host.position);
  rider.group.quaternion.copy(host.quaternion);
  rider.update(dt, model, host, { steer, lean: 0, tele, sea: 0.5, superman: 0 });
}

const STILL = { u: 0, pitch: 0, slip: 0, gLat: 0, gLong: 0, airborne: false, impact: 0 };

export class Aboard {
  constructor(game) {
    this.g = game;
    // aboard: { own: on my own boat, r: their boat (a mate's), peer, id, deck,
    // x, y, z, yaw: where I stand, in the boat's frame, mode: 0 on foot, 1 sat
    // down, 2 at the wheel (a mate's), seat: where I'm sat, look: which way
    // I'm looking (sat down, first person) }
    this.on = null;
    // the mate's boat near enough to hop onto (or null)
    this.nearR = null;
    this.M = new THREE.Matrix4();
    this.Q = new THREE.Quaternion();
    this.t = 0;
    // what E (or the SIT button) would do here: '', 'sit', 'stand'; and Q (or
    // the DRIVE button) on a mate's boat: '', 'ask', 'wheel'
    this.act = '';
    this.wact = '';
    this.hush = 0; // (seconds the seat and wheel tips keep quiet for, just after coming aboard)
    this.seatAt = null; // (the seat in reach, if there is one: else it's the deck you sit on)
    this.ask = 0; // (asking for the wheel: seconds left)
    this.dv = null; // (at a mate's wheel: what my hands and feet are doing)
    this.dt = 0.016;
    // the deck as the walker sees the ground (walker.js), in the boat's frame
    this.env = {
      ground: (x, z, y) => {
        const h = this.on.deck.top(x, z, y);
        return h === NO_DECK ? -500 : h;
      },
      water: () => -1e4,
      // (a hand's width ahead of you, so you stop at a wall, not in it)
      blocked: (x, z, y, dx, dz) => {
        const l = Math.hypot(dx, dz) || 1, d = this.on.deck;
        if (d.wall(x + (dx / l) * 0.2, z + (dz / l) * 0.2, y + 0.62, y + 1.25)) return true;
        // (the edge of the deck holds you: over the side takes a jump)
        // (where you would stand, and a little further: no stepping into a gap)
        return !this.jump && (d.top(x, z, y + 0.7) === NO_DECK || d.top(x + (dx / l) * 0.12, z + (dz / l) * 0.12, y + 0.7) === NO_DECK);
      },
    };
  }

  // the boat I'm on: how it's drawn, its model, what it is, how fast it's going
  group(A = this.on) {
    return A.own ? this.g.skiGroup : A.r.group;
  }
  model(A = this.on) {
    return A.own ? this.g.model : A.r.model;
  }
  spec(A = this.on) {
    return A.own ? this.g.spec : A.r.spec;
  }
  speed(A = this.on) {
    return A.own ? this.g.phys.tele.speed : Math.hypot(A.r.vel.x, A.r.vel.z);
  }
  // at a mate's wheel
  get driving() {
    return !!this.on && this.on.mode === 2;
  }
  // sat down, or at the wheel
  get sat() {
    return !!this.on && this.on.mode > 0;
  }

  // a mate's boat that is there to stand on
  boatOk(r) {
    return !!(r && r.model && r.spec && r.spec.boat && r.state && r.group.visible && r.model.group);
  }

  // kicked off this one, for now
  barred(r) {
    const bk = r && r.crew.k;
    return Array.isArray(bk) && bk.includes(this.g.mp.myId());
  }

  // the nearest mate's boat you could hop onto from where you are (or null)
  near() {
    const g = this.g, mp = g.mp;
    if (!mp.lobbyId || !mp.remotes.size) return null;
    const w = g.walker, p = g.phys;
    let best = null, bd = w ? 2.6 : 4.5 + (g.spec.B || 1.2) / 2;
    for (const r of mp.remotes.values()) {
      if (!this.boatOk(r)) continue;
      _v.set(w ? w.pos.x : p.px, w ? w.pos.y : p.py, w ? w.pos.z : p.pz).sub(r.group.position).applyQuaternion(_q.copy(r.group.quaternion).invert());
      if (_v.y < -10 || _v.y > 70) continue;
      const d = Math.hypot(Math.max(Math.abs(_v.x) - r.spec.L / 2, 0), Math.max(Math.abs(_v.z) - r.spec.B / 2, 0));
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }

  // every now and then: is there a mate's boat to hop onto? (said once, as you
  // come up to it) And aboard: a seat or the wheel within reach?
  watch(dt) {
    if (this.ask > 0 && (this.ask -= dt) <= 0 && this.on && !this.on.own) this.g.showHint(`No answer from <b>${plain(this.on.r.name)}</b>. Ask them again in a bit.`, 2.2);
    if (this.hush > 0) this.hush -= dt;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.2;
    const g = this.g;
    if (this.on) {
      const live = g.walker && g.state === 'ride';
      const had = !!this.seatAt;
      const act = live ? this.what() : '', wact = live ? this.wheelAct() : '';
      if (act === this.act && wact === this.wact && had === !!this.seatAt) return;
      if (wact !== this.wact) this.tip(wact);
      else if (this.seatAt && !had && act === 'sit') this.tip('sit');
      this.act = act;
      this.wact = wact;
      return g.syncFootBtn();
    }
    if (this.act || this.wact) {
      this.act = this.wact = '';
      g.syncFootBtn();
    }
    const can = g.state === 'ride' && !g.surf.on && !g.wipe.on && !g.carPreview && !g.watching && (g.walker ? g.nearestRide().d > 2.2 : !g.isCar && g.phys.tele.speed < 2);
    const r = can ? this.near() : null;
    if (r === this.nearR) return;
    this.nearR = r;
    if (r && Math.hypot(r.vel.x, r.vel.z) < HOP_MAX && !this.barred(r) && !(g.school && g.school.on) && !(g.firstRide && g.firstRide.on)) {
      const how = g.input.usingGamepad ? 'Hold <span class="pb pb-Y">Y</span>' : g.mobile ? 'Tap <b>BOARD</b>' : 'Press <kbd>O</kbd>';
      g.showHint(`${how} to hop aboard <b>${plain(r.name)}</b>'s boat.`, 3);
    }
    g.syncFootBtn();
  }

  // what E would do where I am now: down onto the seat in reach (or the
  // deck, where there is none), or up again
  what() {
    const A = this.on, w = this.g.walker;
    this.seatAt = null;
    if (A.mode === 1) return 'stand';
    if (A.mode === 2 || !w.grounded) return '';
    this.seatAt = A.deck.seat(A.x, A.z, A.y, (x, z) => this.taken(x, z));
    return 'sit';
  }

  // what Q would do: a mate's wheel, stood by it. It is theirs to give, and
  // not while somebody else has been given it. (My own wheel: that's O)
  wheelAct() {
    const A = this.on, g = this.g;
    if (A.own || A.mode === 2 || !g.walker.grounded) return '';
    const H = this.helm(A);
    const at = A.mode === 1 ? A.seat : A;
    if (!H || Math.abs(at.y - H.y) > 1.9 || Math.hypot(at.x - H.x, at.z - H.z) > HELM_R) return '';
    const r = A.r, d = r.crew.w;
    return d === g.mp.myId() ? (r.wkOn ? 'wheel' : '') : typeof d === 'string' && d ? '' : 'ask';
  }

  // where the driver sits, in the boat's frame (or null)
  helm(A = this.on) {
    const m = this.model(A);
    return (m && m.anchors && m.anchors.seat) || null;
  }

  // is this seat somebody's already (or the driver's)?
  taken(x, z) {
    const A = this.on, g = this.g, H = this.helm(A);
    if (H && Math.hypot(x - H.x, z - H.z) < 0.55) return true;
    const host = A.own ? g.mp.myId() : A.peer;
    for (const r of g.mp.remotes.values()) {
      if (r.wbOn && r.wb.mode === 1 && r.wb.peer === host && Math.hypot(x - r.wb.x, z - r.wb.z) < 0.5) return true;
    }
    return false;
  }

  // said as you come up to a seat or the wheel (the first few times)
  tip(act) {
    const A = this.on, g = this.g;
    // (not over the top of the words that greet you as you come aboard)
    if (!A || !act || act === 'stand' || this.hush > 0) return;
    A.tips = A.tips || {};
    const n = (A.tips[act] = (A.tips[act] || 0) + 1);
    if (n > (act === 'sit' ? 2 : 3)) return;
    const pad = g.input.usingGamepad, key = pad ? 'Press <span class="pb pb-X">X</span>' : g.mobile ? null : 'Press <kbd>E</kbd>';
    const wkey = pad ? 'Press <span class="pb pb-B">B</span>' : g.mobile ? null : 'Press <kbd>Q</kbd>';
    const who = A.own ? '' : plain(A.r.name);
    if (act === 'sit') g.showHint(key ? `${key} to sit down.` : 'Tap <b>SIT</b> to sit down.', 1.8);
    else if (act === 'ask') g.showHint(wkey ? `${wkey} to ask <b>${who}</b> for the wheel.` : `Tap <b>ASK TO DRIVE</b> to ask <b>${who}</b> for the wheel.`, 2.6);
    else if (act === 'wheel') g.showHint(wkey ? `${wkey} to take the wheel. <b>${who}</b> said you can drive.` : `Tap <b>DRIVE</b> to take the wheel. <b>${who}</b> said you can drive.`, 2.6);
  }

  // E, or the SIT button: sit down (on the seat in reach, else on the deck
  // where I stand), or stand up
  use() {
    const A = this.on, g = this.g;
    if (!A || !g.walker || g.state !== 'ride' || A.mode === 2) return;
    if (A.mode === 1) return this.stand();
    if (this.what() !== 'sit') return;
    this.sit(this.seatAt || { x: A.x, y: A.y, z: A.z, ax: Math.cos(A.yaw), az: -Math.sin(A.yaw), drop: 0, sx: A.x, sy: A.y, sz: A.z });
  }

  // Q, or the DRIVE button, by a mate's wheel: ask for it, or take it if
  // they've said I can. At the wheel: let go of it
  useWheel() {
    const A = this.on, g = this.g;
    if (!A || A.own || !g.walker || g.state !== 'ride') return;
    if (A.mode === 2) return this.offWheel('self');
    const act = this.wheelAct();
    if (act === 'wheel') return this.takeWheel();
    if (act === 'ask') return this.askWheel();
    const d = A.r.crew.w;
    if (typeof d === 'string' && d && d !== g.mp.myId()) return g.showHint(`<b>${plain(A.r.name)}</b> has given the wheel to somebody else.`, 2);
    g.showHint(g.mobile ? 'Walk up to the wheel first.' : 'Walk up to the wheel first, then press <kbd>Q</kbd>.', 1.8);
  }

  // O while aboard. My own boat: back at the wheel. A mate's: let go of the
  // wheel if I have it, else back to my own craft
  o() {
    const A = this.on, g = this.g;
    if (!A) return;
    if (A.own) {
      g.endWalk();
      g.snapCamera();
      return g.showHint('Back at the wheel.', 1.4);
    }
    if (A.mode === 2) return this.offWheel('self');
    this.home();
  }

  // up from the wheel of my own boat, onto its deck (true: that's dealt with)
  standUp() {
    const g = this.g;
    if (this.on || g.walker || !g.spec.boat || !g.model || !g.model.anchors) return false;
    // (the same checks as getting out any other way, bar having to stop)
    if (!g.getOut('own')) return true;
    const w = g.walker;
    const deck = deckMapFor(g.spec, g.model.group);
    // (on the floor by the wheel: where the driver's feet are, not up on the seat)
    const H = g.model.anchors.seat, F = g.model.anchors.footL || H;
    const s = deck.spot(H.x, H.z, Math.min(H.y, F.y) + 0.3);
    if (!s) {
      g.endWalk();
      g.showHint('There is nowhere to stand on this one.', 2);
      return true;
    }
    this.on = { own: true, r: null, peer: '', id: g.spec.id, deck, x: s.x, y: s.y, z: s.z, yaw: 0, mode: 0, seat: null, look: 0 };
    this.settle(g.skiGroup);
    this.hush = 5;
    const way = g.phys.tele.speed > 2 ? ' Nobody is at the wheel, so the boat slows to a stop.' : '';
    g.showHint(
      g.input.usingGamepad
        ? `<b>ON DECK</b>. Left stick walks, <span class="pb pb-X">X</span> sits you down, <span class="pb pb-A">A</span> jumps (over the side too). Hold <span class="pb pb-Y">Y</span> to take the wheel again.${way}`
        : g.mobile
          ? `<b>ON DECK</b>. Push the stick to walk about, <b>SIT</b> sits you down. Tap <b>WHEEL</b> to take the wheel again.${way}`
          : `<b>ON DECK</b>. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk about, <kbd>E</kbd> sits you down, <kbd>Space</kbd> jumps (over the side too). <kbd>O</kbd> takes the wheel again.${way}`,
      6
    );
    return true;
  }

  // O beside a mate's boat: onto its deck (true: that's dealt with)
  board(r) {
    const g = this.g;
    if (!this.boatOk(r)) return false;
    if (this.barred(r)) {
      g.showHint(`<b>${plain(r.name)}</b> doesn't want you aboard right now.`, 2.4);
      return true;
    }
    if (Math.hypot(r.vel.x, r.vel.z) > HOP_MAX) {
      g.showHint(`<b>${plain(r.name)}</b> is going too fast to hop aboard. Get them to slow down.`, 2.4);
      return true;
    }
    const fresh = !g.walker;
    // (off your own craft: the same checks as getting out any other way)
    if (fresh && !g.getOut(r)) return true;
    const w = g.walker;
    const deck = deckMapFor(r.spec, r.model.group);
    _v.copy(fresh ? _v.set(g.phys.px, g.phys.py, g.phys.pz) : w.pos).sub(r.group.position).applyQuaternion(_q.copy(r.group.quaternion).invert());
    const s = deck.spot(_v.x, _v.z, r.model.boardTop ?? 2);
    if (!s) {
      if (fresh) g.endWalk();
      g.showHint('There is nowhere to stand on that one.', 2);
      return true;
    }
    this.on = { own: false, r, peer: r.peer, id: r.spec.id, deck, x: s.x, y: s.y, z: s.z, yaw: 0, mode: 0, seat: null, look: 0 };
    this.settle(r.group);
    this.hush = 6;
    g.carried = true;
    const back = g.isCar ? 'your ' + g.craftWord() : 'your ' + g.craftWord() + ', and it comes to you';
    g.showHint(
      g.input.usingGamepad
        ? `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. Left stick walks, <span class="pb pb-X">X</span> sits you down, <span class="pb pb-B">B</span> at the wheel asks to drive, <span class="pb pb-A">A</span> jumps (over the side too). Hold <span class="pb pb-Y">Y</span> to go back to ${back}.`
        : g.mobile
          ? `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. Push the stick to walk about, <b>SIT</b> sits you down, <b>ASK TO DRIVE</b> shows up at the wheel. Tap <b>OFF</b> to go back to ${back}.`
          : `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk about, <kbd>E</kbd> sits you down, <kbd>Q</kbd> at the wheel asks to drive, <kbd>Space</kbd> jumps (over the side too). <kbd>O</kbd> goes back to ${back}.`,
      6
    );
    return true;
  }

  // just come aboard: stood where this.on says, the camera behind me
  settle(host) {
    const g = this.g, w = g.walker;
    this.jump = false;
    this.ask = 0;
    this.dv = null;
    this.act = this.wact = '';
    this.t = 0;
    this.M.compose(host.position, host.quaternion, ONE);
    this.Q.copy(host.quaternion);
    w.v = w.vy = w.lift = w.turnV = 0;
    w.mode = 0;
    w.grounded = true;
    this.place();
    this.nearR = null;
    g.walkNear = null;
    g.cam.yaw = w.yaw;
    g.cam.userYaw = g.cam.userPitch = 0;
    g.cam.wty = null;
    g.updateCamera(1, true);
    g.syncFootBtn();
  }

  // the walker, from where they are on the boat to where that is in the world
  place() {
    const A = this.on, w = this.g.walker;
    if (A.mode === 1) {
      // (sat down: the figure is posed on the seat, pose())
      w.pos.set(A.seat.x, A.seat.y, A.seat.z).applyMatrix4(this.M);
      w.yaw = wrapAngle(A.seat.yaw + A.look + yawOf(this.Q));
      return;
    }
    if (A.mode === 2) {
      const H = this.helm(A);
      w.pos.set(H.x, H.y - 0.1, H.z).applyMatrix4(this.M);
      w.yaw = wrapAngle(A.look + yawOf(this.Q));
      return;
    }
    w.pos.set(A.x, A.y, A.z).applyMatrix4(this.M);
    w.group.position.set(A.x, A.y + w.lift, A.z).applyMatrix4(this.M);
    w.group.quaternion.copy(this.Q).multiply(_q.setFromAxisAngle(YAX, A.yaw));
    w.yaw = wrapAngle(A.yaw + yawOf(this.Q));
  }

  // sat down or at the wheel: the figure, posed there
  pose(dt) {
    const A = this.on, g = this.g, w = g.walker, host = this.group(A);
    if (A.mode === 1) poseSeated(w.rider, this.rig || (this.rig = seatRig()), host, A.seat, dt);
    else if (A.mode === 2) poseAtWheel(w.rider, host, this.model(A), A.own ? 0 : g.helm.on ? g.helm.p.ctrl.steer : A.r.state.st || 0, (!A.own && A.r.tele) || STILL, dt);
  }

  // turned by hand (first person: dragging turns you; sat down, it's your
  // head that turns)
  turn(a) {
    const A = this.on;
    if (!A) return;
    if (A.mode) A.look = clamp(A.look + a, -2.3, 2.3);
    else A.yaw = wrapAngle(A.yaw + a);
    this.place();
  }

  // down onto a seat (s: from deckmap's seat())
  sit(s) {
    const A = this.on, g = this.g, w = g.walker;
    if (!s) return;
    A.seat = { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(-s.az, s.ax), drop: s.drop, sx: s.sx, sy: s.sy, sz: s.sz };
    A.mode = 1;
    A.look = 0;
    A.armed = false;
    w.v = w.vy = w.lift = 0;
    this.place();
    this.pose(0.016);
    this.act = 'stand';
    g.cam.wty = null;
    g.syncFootBtn();
    if (!A.satTip) {
      A.satTip = true;
      g.showHint(g.input.usingGamepad ? 'Sat down. <span class="pb pb-X">X</span> or a push on the stick stands you up.' : g.mobile ? 'Sat down. Tap <b>STAND</b> or push the stick to get up.' : 'Sat down. <kbd>E</kbd> or any of <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> stands you up.', 2.6);
    }
  }

  // up off the seat: stood on the floor in front of it
  stand() {
    const A = this.on, g = this.g, w = g.walker, s = A.seat;
    if (A.mode !== 1) return;
    A.mode = 0;
    A.x = s.sx;
    A.y = s.sy;
    A.z = s.sz;
    A.yaw = s.yaw;
    A.seat = null;
    A.look = 0;
    this.afoot();
  }

  // on my feet again (off a seat, or the wheel)
  afoot() {
    const g = this.g, w = g.walker;
    w.v = w.vy = w.lift = w.turnV = 0;
    w.mode = 0;
    w.grounded = true;
    this.jump = false;
    this.place();
    this.act = this.wact = '';
    this.t = 0;
    g.cam.wty = null;
    g.syncFootBtn();
  }

  // asking the owner for the wheel (they see it, and say yes or nothing)
  askWheel() {
    const A = this.on, g = this.g;
    if (!A || A.own || A.mode) return;
    if (this.ask > 0) return g.showHint(`Still waiting on <b>${plain(A.r.name)}</b>.`, 1.6);
    this.ask = ASK;
    g.showHint(`You asked <b>${plain(A.r.name)}</b> for the wheel. It is theirs to say yes.`, 2.6);
  }

  // they said yes: at the wheel of their boat
  takeWheel() {
    const A = this.on, g = this.g;
    if (!A || A.own || A.mode === 2 || !this.helm(A)) return;
    if (A.mode === 1) this.stand();
    this.ask = 0;
    A.mode = 2;
    A.look = 0;
    this.dv = [0, 0, 0, 0, 0];
    // (their boat is run here while I hold its wheel, so it answers at once)
    g.helm.start(A.r);
    this.place();
    this.pose(0.016);
    this.act = this.wact = '';
    const c = g.cam;
    c.yaw = yawOf(this.Q);
    c.userYaw = c.userPitch = 0;
    c.wty = null;
    g.updateCamera(1, true);
    g.syncFootBtn();
    const n = plain(A.r.name).toUpperCase();
    g.showHint(
      g.input.usingGamepad
        ? `<b>YOU HAVE THE WHEEL OF ${n}'S BOAT</b>. It drives like your own. Hold <span class="pb pb-Y">Y</span> to let go of the wheel.`
        : g.mobile
          ? `<b>YOU HAVE THE WHEEL OF ${n}'S BOAT</b>. It drives like your own. Tap <b>LEAVE WHEEL</b> to let go.`
          : `<b>YOU HAVE THE WHEEL OF ${n}'S BOAT</b>. It drives like your own. <kbd>O</kbd> lets go of the wheel.`,
      6
    );
  }

  // off the wheel, stood beside it again. why: 'self' (I let go), 'taken'
  // (the owner took it back), 'wipe' (the boat came to grief)
  offWheel(why) {
    const A = this.on, g = this.g;
    if (!A || A.mode !== 2) return;
    A.mode = 0;
    A.look = 0;
    this.dv = null;
    // (a wipeout: their boat is put back on the water somewhere else, there
    // is nothing of it to settle onto)
    if (why === 'wipe') g.helm.drop();
    else g.helm.stop();
    // (and what just happened stays up to be read: the tips wait)
    this.hush = 2.6;
    this.afoot();
    g.cam.yaw = g.walker.yaw;
    g.cam.userYaw = g.cam.userPitch = 0;
    g.updateCamera(1, true);
    const n = plain(A.r.name);
    g.showHint(why === 'wipe' ? `That was a wipeout. <b>${n}</b> has the wheel again.` : why === 'taken' ? `<b>${n}</b> has the wheel again.` : `You let go of the wheel. Nobody is driving, so the boat slows to a stop.`, 2.6);
  }

  // at a mate's wheel: this frame's controls, to go to them (ctl: input.js)
  drive(ctl) {
    if (!this.driving) return;
    const d = this.dv || (this.dv = [0, 0, 0, 0, 0]);
    d[0] = r2(clamp(ctl.throttle || 0, 0, 1));
    d[1] = r2(clamp(ctl.brake || 0, 0, 1));
    d[2] = r2(clamp(ctl.steer || 0, -1, 1));
    d[3] = clamp(Math.round(ctl.trimCmd || 0), -1, 1);
    // (a tinny: the driver's weight is what stands it on its stern)
    d[4] = this.spec().bash ? r2(clamp(ctl.lean || 0, -1, 1)) : 0;
  }

  // the boat has moved on to where host is now: I, and my camera, go with it
  ride(host) {
    const g = this.g, w = g.walker;
    _m.compose(host.position, host.quaternion, ONE);
    _d.copy(this.M).invert().premultiply(_m); // (from where the boat was to where it is)
    const y0 = w.pos.y, yaw0 = yawOf(this.Q);
    this.M.copy(_m);
    this.Q.copy(host.quaternion);
    this.place();
    const c = g.cam, cam = g.camera;
    cam.position.applyMatrix4(_d);
    c.pos.applyMatrix4(_d);
    c.look.applyMatrix4(_d);
    cam.quaternion.premultiply(_q.setFromRotationMatrix(_d));
    c.yaw = wrapAngle(c.yaw + yawOf(this.Q) - yaw0);
    if (c.wty != null) c.wty += w.pos.y - y0;
  }

  // a frame of being aboard (the controls go the way the camera looks)
  step(dt, inp, camYaw) {
    const A = this.on, g = this.g, w = g.walker;
    this.dt = dt;
    // (my own boat has already moved this frame; a mate's moves later: sync())
    if (A.own) {
      if (!g.spec.boat || g.spec.id !== A.id) return this.leave('gone');
      this.ride(g.skiGroup);
    }
    if (A.mode) {
      // sat down: a push on the stick (let go of since you sat) or a jump
      // stands you up. At the wheel the controls are the boat's
      const push = Math.hypot(inp.fwd, inp.side);
      if (A.mode === 1 && push < 0.2) A.armed = true;
      if (A.mode === 1 && ((A.armed && push > 0.5) || inp.jump)) this.stand();
      else {
        if (A.own) this.pose(dt);
        return;
      }
    }
    w.pos.set(A.x, A.y, A.z);
    w.yaw = A.yaw;
    // (in the air from a jump, not from stepping down off something)
    if (inp.jump && w.grounded) this.jump = true;
    w.update(dt, inp, camYaw - yawOf(this.Q), this.env);
    if (w.grounded) this.jump = false;
    A.x = w.pos.x;
    A.y = w.pos.y;
    A.z = w.pos.z;
    A.yaw = w.yaw;
    this.place();
    // off the deck and down to the water (or the beach, or a jetty): overboard
    if (A.deck.top(A.x, A.z, A.y + 1.2) === NO_DECK) {
      const wl = g.world.carWater(w.pos.x, w.pos.z, g.phys.time) + 0.25;
      const gr = g.walkGround(w.pos.x, w.pos.z, w.pos.y + 1.2) + 0.03;
      if (w.pos.y < Math.max(wl, gr)) this.leave('over');
    }
  }

  // after everyone else has been moved for this frame: a mate's boat has
  // moved on, and you and your camera go with it
  sync() {
    const A = this.on;
    if (!A) return;
    const g = this.g, r = A.r, w = g.walker;
    if (!w) {
      g.helm.stop();
      return void (this.on = null);
    }
    if (A.own) return;
    if (g.mp.remotes.get(A.peer) !== r || !this.boatOk(r) || r.spec.id !== A.id) return this.leave('gone');
    if (this.barred(r)) return this.leave('kick');
    const mine = r.crew.w === g.mp.myId();
    // (the wheel is theirs to give and to take back, and theirs when they sit at it)
    if (A.mode === 2 && (!mine || !r.wkOn || (r.state && r.state.w))) this.offWheel(r.state && r.state.w ? 'wipe' : 'taken');
    else if (this.ask > 0 && mine && r.wkOn && A.mode !== 2) this.takeWheel();
    else if (mine && !A.mine && A.mode !== 2) {
      // (said yes without being asked, or after the ask ran out)
      const how = g.input.usingGamepad ? 'press <span class="pb pb-B">B</span>' : g.mobile ? 'tap <b>DRIVE</b>' : 'press <kbd>Q</kbd>';
      g.showHint(`<b>${plain(r.name)}</b> says you can drive. Go to the wheel and ${how}.`, 3.2);
      this.t = 0;
    }
    A.mine = mine;
    this.ride(r.group);
    if (A.mode) this.pose(this.dt);
  }

  // off the boat. how: 'over' (walked or jumped over the side), 'gone' (the
  // boat left, or isn't a boat any more), 'kick' (the owner put me off it),
  // 'quiet' (the walk is ending anyway)
  leave(how) {
    const A = this.on, g = this.g, w = g.walker;
    if (!A) return;
    this.on = null;
    this.t = 0;
    this.ask = 0;
    this.dv = null;
    this.act = this.wact = '';
    // (at its wheel: my copy of it stops here. Gone: nothing to settle onto)
    if (how === 'gone') g.helm.drop();
    else g.helm.stop();
    if (!w || how === 'quiet') return;
    // (put off it: over the nearer side, not left stood where the deck is)
    if (how === 'kick') w.pos.set(A.x, 0.4, (A.z < 0 ? -1 : 1) * (A.r.spec.B / 2 + 0.9)).applyMatrix4(this.M);
    // (as they stand, in the world's own frame again, falling till it says otherwise)
    w.group.position.copy(w.pos);
    w.group.rotation.set(0, w.yaw, 0);
    w.v = 0;
    w.mode = 2;
    w.grounded = false;
    g.walkNear = null;
    g.cam.wty = null;
    // (off my own boat it comes when called, the same as my ski would)
    g.carried = true;
    g.syncFootBtn();
    const call = g.isCar ? 'takes you back to your ' + g.craftWord() : 'calls your ' + g.craftWord() + ' over';
    const key = g.input.usingGamepad ? 'holding <span class="pb pb-Y">Y</span>' : g.mobile ? 'tapping <b>IN</b>' : '<kbd>O</kbd>';
    if (A.own) {
      if (how === 'over') g.showHint(`Overboard! Swim back to your boat and ${g.input.usingGamepad ? 'hold <span class="pb pb-Y">Y</span>' : g.mobile ? 'tap <b>IN</b>' : 'press <kbd>O</kbd>'} to climb back in. Away from it, the same brings it to you.`, 4);
      return;
    }
    const n = plain(A.r.name);
    if (how === 'kick') g.showHint(`<b>${n}</b> put you off their boat. Away from it, ${key} ${call}.`, 4);
    else if (how === 'gone') g.showHint(`<b>${n}</b>'s boat has gone. Away from any boat, ${key} ${call}.`, 4);
    else g.showHint(`Overboard! Swim back to the boat to climb aboard again. Away from it, ${key} ${call}.`, 4);
  }

  // back to my own craft from a mate's boat
  // (if there's no water beside the boat for your ski, you stay aboard)
  home() {
    const A = this.on, g = this.g;
    if (!A) return;
    this.t = 0;
    if (!g.walker) return void (this.on = null);
    g.callCraft(this.boatOk(A.r) ? A.r : null);
  }

  // what everyone else needs to put you on that deck: whose boat, and where
  // on it (in the boat's frame); sat down or at the wheel, that too, and how
  // far under the seat the floor is
  pack() {
    const A = this.on;
    if (!A) return null;
    const peer = A.own ? this.g.mp.myId() : A.peer;
    if (A.mode === 1) return [peer, r2(A.seat.x), r2(A.seat.y), r2(A.seat.z), Math.round(A.seat.yaw * 1000) / 1000, 1, r2(A.seat.drop)];
    if (A.mode === 2) return [peer, r2(A.x), r2(A.y), r2(A.z), 0, 2, 0];
    return [peer, r2(A.x), r2(A.y), r2(A.z), Math.round(A.yaw * 1000) / 1000];
  }
}
