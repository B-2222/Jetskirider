// Aboard a mate's boat: stop beside it (or swim up to it), press O and you are
// standing on its deck. You walk about on it as it drives, wherever there is
// deck to stand on (deckmap.js works that out from the boat's own shape), and
// you can jump over the side. Where you stand is kept in the boat's own frame
// and sent that way, so on everybody's screen you stay planted on the deck
// however fast the boat is going.

import * as THREE from 'three';
import { deckMapFor, NO_DECK } from './deckmap.js';
import { wrapAngle } from './util.js';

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

export class Aboard {
  constructor(game) {
    this.g = game;
    // aboard: { r: their boat, peer, id, deck, x, y, z, yaw } (in the boat's frame)
    this.on = null;
    // the mate's boat near enough to hop onto (or null)
    this.nearR = null;
    this.M = new THREE.Matrix4();
    this.Q = new THREE.Quaternion();
    this.t = 0;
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

  // a mate's boat that is there to stand on
  boatOk(r) {
    return !!(r && r.model && r.spec && r.spec.boat && r.state && r.group.visible && r.model.group);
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
  // come up to it)
  watch(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.2;
    const g = this.g;
    const can = g.state === 'ride' && !this.on && !g.surf.on && !g.wipe.on && !g.carPreview && !g.watching && (g.walker ? g.nearestRide().d > 2.2 : !g.isCar && g.phys.tele.speed < 2);
    const r = can ? this.near() : null;
    if (r === this.nearR) return;
    this.nearR = r;
    if (r && Math.hypot(r.vel.x, r.vel.z) < HOP_MAX && !(g.school && g.school.on) && !(g.firstRide && g.firstRide.on)) {
      const how = g.input.usingGamepad ? 'Hold <span class="pb pb-Y">Y</span>' : g.mobile ? 'Tap <b>BOARD</b>' : 'Press <kbd>O</kbd>';
      g.showHint(`${how} to hop aboard <b>${plain(r.name)}</b>'s boat.`, 3);
    }
    g.syncFootBtn();
  }

  // O beside a mate's boat: onto its deck (true: that's dealt with)
  board(r) {
    const g = this.g;
    if (!this.boatOk(r)) return false;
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
    this.on = { r, peer: r.peer, id: r.spec.id, deck, x: s.x, y: s.y, z: s.z, yaw: 0 };
    this.jump = false;
    this.M.compose(r.group.position, r.group.quaternion, ONE);
    this.Q.copy(r.group.quaternion);
    w.v = w.vy = w.lift = w.turnV = 0;
    w.mode = 0;
    w.grounded = true;
    this.place();
    this.nearR = null;
    g.carried = true;
    g.walkNear = null;
    g.cam.yaw = w.yaw;
    g.cam.userYaw = g.cam.userPitch = 0;
    g.cam.wty = null;
    g.updateCamera(1, true);
    g.syncFootBtn();
    const back = g.isCar ? 'your ' + g.craftWord() : 'your ' + g.craftWord() + ', and it comes to you';
    g.showHint(
      g.input.usingGamepad
        ? `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. Left stick walks, <span class="pb pb-A">A</span> jumps (over the side too). Hold <span class="pb pb-Y">Y</span> to go back to ${back}.`
        : g.mobile
          ? `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. Push the stick to walk about. Tap <b>OFF</b> to go back to ${back}.`
          : `<b>ABOARD ${plain(r.name).toUpperCase()}'S BOAT</b>. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk about, <kbd>Space</kbd> jumps (over the side too). <kbd>O</kbd> goes back to ${back}.`,
      6
    );
    return true;
  }

  // the walker, from where they stand on the deck to where that is in the world
  place() {
    const A = this.on, w = this.g.walker;
    w.pos.set(A.x, A.y, A.z).applyMatrix4(this.M);
    w.group.position.set(A.x, A.y + w.lift, A.z).applyMatrix4(this.M);
    w.group.quaternion.copy(this.Q).multiply(_q.setFromAxisAngle(YAX, A.yaw));
    w.yaw = wrapAngle(A.yaw + yawOf(this.Q));
  }

  // turned by hand (first person: dragging turns you)
  turn(a) {
    if (!this.on) return;
    this.on.yaw = wrapAngle(this.on.yaw + a);
    this.place();
  }

  // a frame of walking on the deck (the controls go the way the camera looks)
  step(dt, inp, camYaw) {
    const A = this.on, g = this.g, w = g.walker;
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
    // off the deck and down to the water: overboard
    if (A.deck.top(A.x, A.z, A.y + 1.2) === NO_DECK && w.pos.y < g.world.carWater(w.pos.x, w.pos.z, g.phys.time) + 0.25) this.leave('over');
  }

  // after everyone else has been moved for this frame: the boat has moved on,
  // and you and your camera go with it
  sync() {
    const A = this.on;
    if (!A) return;
    const g = this.g, r = A.r, w = g.walker;
    if (!w) return void (this.on = null);
    if (g.mp.remotes.get(A.peer) !== r || !this.boatOk(r) || r.spec.id !== A.id) return this.leave('gone');
    _m.compose(r.group.position, r.group.quaternion, ONE);
    _d.copy(this.M).invert().premultiply(_m); // (from where the boat was to where it is)
    const y0 = w.pos.y, yaw0 = yawOf(this.Q);
    this.M.copy(_m);
    this.Q.copy(r.group.quaternion);
    this.place();
    const c = g.cam, cam = g.camera;
    cam.position.applyMatrix4(_d);
    c.pos.applyMatrix4(_d);
    c.look.applyMatrix4(_d);
    cam.quaternion.premultiply(_q.setFromRotationMatrix(_d));
    c.yaw = wrapAngle(c.yaw + yawOf(this.Q) - yaw0);
    if (c.wty != null) c.wty += w.pos.y - y0;
  }

  // off the boat. how: 'over' (walked or jumped over the side), 'gone' (the
  // boat left, or isn't a boat any more), 'quiet' (the walk is ending anyway)
  leave(how) {
    const A = this.on, g = this.g, w = g.walker;
    if (!A) return;
    this.on = null;
    this.t = 0;
    if (!w || how === 'quiet') return;
    // (as they stand, in the world's own frame again, falling till it says otherwise)
    w.group.position.copy(w.pos);
    w.group.rotation.set(0, w.yaw, 0);
    w.mode = 2;
    w.grounded = false;
    g.walkNear = null;
    g.syncFootBtn();
    const call = g.isCar ? 'takes you back to your ' + g.craftWord() : 'calls your ' + g.craftWord() + ' over';
    const key = g.input.usingGamepad ? 'holding <span class="pb pb-Y">Y</span>' : g.mobile ? 'tapping <b>IN</b>' : '<kbd>O</kbd>';
    if (how === 'gone') g.showHint(`<b>${plain(A.r.name)}</b>'s boat has gone. Away from any boat, ${key} ${call}.`, 4);
    else g.showHint(`Overboard! Swim back to the boat to climb aboard again. Away from it, ${key} ${call}.`, 4);
  }

  // O while aboard: back to your own craft
  // (if there's no water beside the boat for your ski, you stay aboard)
  home() {
    const A = this.on, g = this.g;
    if (!A) return;
    this.t = 0;
    if (!g.walker) return void (this.on = null);
    g.callCraft(this.boatOk(A.r) ? A.r : null);
  }

  // what everyone else needs to stand you on that deck: whose boat, and where
  // on it (in the boat's frame)
  pack() {
    const A = this.on;
    return A ? [A.peer, r2(A.x), r2(A.y), r2(A.z), Math.round(A.yaw * 1000) / 1000] : null;
  }
}
