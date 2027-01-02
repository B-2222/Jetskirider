// Online riding: two lobbies, each a named room. Every rider shares their
// ski's state as presence (12-15 times a second, compactly), and everyone
// else draws them smoothly a moment in the past so jitter never shows.
// Nothing is kept: when you leave, you are gone.
//
// Inside the claude.ai viewer this rides on its `room` capability (signed-in
// people who can open the page). Anywhere else (e.g. on Vercel) it uses a
// Firebase Realtime Database when src/firebase-config.js has a config;
// without one the game stays solo.

import { mapById } from './maps.js';
import * as THREE from 'three';
import { JetskiModel } from './jetski.js';
import { BoatModel } from './boatmodels.js';
import { CarModel, CAR_VIEW } from './carmodel.js';
import { BikeModel } from './bikemodel.js';
import { isBike, motoKit } from './bikes.js';
import { Trailer, canTrailer } from './trailer.js';
import { applyTune, lookTune, tuneLook } from './tune.js';
import { Rider } from './rider.js';
import { poseWalker } from './walker.js';
import { seatRig, poseSeated, poseAtWheel } from './aboard.js';
import { SurfModel, Rope } from './surfmodel.js';
import { BOARDS, ROPE_LEN } from './surfing.js';
import { boardOfCode } from './surfboards.js';
import { packChar, unpackChar } from './look.js';
import { skiById } from './specs.js';
import { clamp, smoothstep } from './util.js';
import { makeFakeRoom } from './fakeroom.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { firebase } from './fbapp.js';
import { CLOUD } from './backend.js';
import { makeCloudRoom } from './cloudroom.js';
import { JetStream } from './jetstream.js';
import { SkiEffects, boilParticles, streamVel, tailParticles, tailSize, bashSpray } from './effects.js';
import { itemOf, skiLook, applyFinish, riderLook, jetAt } from './cosmetics.js';
import { addFlair } from './flair.js';
import { applyPaint, PAINT_T } from './paint.js';
import { addLights } from './lights.js';
import { DEFAULT_WORLD, cleanWorld, sign, verify } from './world.js';
import { fingerprint, signAct, verifyAct, HELPER_COOLDOWN, HELPER_BANNER_MAX, ACT_KEEP } from './helpers.js';
import { cleanWords, setRenames, renamed, sameName, reservedName } from './filter.js';
import { SEA_STATES } from './waves.js';
import { kv } from './storage.js';
import { step } from './steps.js';
import { legendTitle } from './progress.js';
import { MAP_IDS, mapRooms, roomMap, roomMax, isPrivate, newCode } from './rooms.js';

// The numbered lobbies from before each map had its own (src/rooms.js): two
// big ones and three small ones (max: riders it holds). A server that has
// not been updated yet only knows these, and old invite links name them.
export const LOBBIES = [
  { id: 'lobby-1', name: 'Lobby 1', max: 32 },
  { id: 'lobby-2', name: 'Lobby 2', max: 32 },
  { id: 'lobby-3', name: 'Lobby 3', max: 8 },
  { id: 'lobby-4', name: 'Lobby 4', max: 8 },
  { id: 'lobby-5', name: 'Lobby 5', max: 8 },
];
export const MAX_PER_LOBBY = 32; // the biggest
export const lobbyMax = (id) => roomMax(id) || MAX_PER_LOBBY;
const SEND_HZ = 15;
const DELAY = 0.12; // seconds behind real time that remote riders are drawn
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;
// (bad words come out as stars: see filter.js)
const cleanChat = (s) => cleanWords(String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90));
// a name as typed, cleaned (no bad words, no hidden characters)
export const plainName = (s) => cleanWords(String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').trim().slice(0, 16));
// ...and as everyone sees it (after any rename by the admin)
const cleanName = (s) => renamed(plainName(s));
// the signed world settings ride in presence beside an admin command, and the
// whole presence has to fit in 1100 characters (fireroom.js): keep them under this
const WS_MAX = 620;

const rx0 = (s) => (Number.isFinite(s.rx) ? clamp(s.rx, 1, 2.5) : 1);

// A ski's rooster tail as its rider's own game draws it (effects.js
// tailNet), so everyone else draws the very same one: the jet's way (turned
// into the ski's own frame, so on their screen it turns with the ski), its
// speed and scatter, how big the tail is, how much water, how tall, how
// heavy, and the mist round it with its speed and lift.
const NO_CREW = Object.freeze({});
const _tq = new THREE.Quaternion();
const _tv = new THREE.Vector3();
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
function packTail(N, p) {
  _tv.set(N.x, N.y, N.z).applyQuaternion(_tq.set(p.qx, p.qy, p.qz, p.qw).invert());
  return [r3(_tv.x), r3(_tv.y), r3(_tv.z), r1(N.s), r3(N.a), r2(N.R), r2(N.k), r2(N.tall), r2(N.sc), Math.round(N.mist), r1(N.vjet), r2(N.boost)];
}
// ...and read back, checked (null: not sent, from an older version, or bad)
function unpackTail(a, quat, out) {
  if (!Array.isArray(a) || a.length !== 12) return null;
  for (let i = 0; i < 12; i++) if (!Number.isFinite(a[i])) return null;
  _tv.set(a[0], a[1], a[2]);
  if (_tv.lengthSq() < 0.25 || _tv.lengthSq() > 4) return null;
  _tv.normalize().applyQuaternion(quat);
  out.x = _tv.x;
  out.y = _tv.y;
  out.z = _tv.z;
  out.s = clamp(a[3], 0, 120);
  out.a = clamp(a[4], 0, 1);
  out.R = clamp(a[5], 0, 1);
  out.k = clamp(a[6], 0, 1);
  out.tall = clamp(a[7], 0.5, 2.5);
  out.sc = clamp(a[8], 0, 3);
  out.mist = clamp(a[9], 0, 30000);
  out.vjet = clamp(a[10], 0, 120);
  out.boost = clamp(a[11], 1, 3);
  return out;
}

// (surfing: what each mode is called in what everyone sends, sf[6])
const SURF_MODES = ['sit', 'lie', 'paddle', 'pop', 'ride', 'air', 'duck', 'wipe', 'tow'];

// (a craft posed by whoever made it, not from what a mate sends)
const TRUE = () => true;

export class Remote {
  constructor(mp, peer) {
    this.mp = mp;
    this.peer = peer;
    this.samples = [];
    this.group = new THREE.Group();
    this.skiId = null;
    this.cw = -1;
    this.name = 'Rider';
    this.score = 0;
    this.trickI = -1;
    this.wasAir = false;
    this.lastVy = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.state = null;
    this.frame = 0;
    this.shadow = true;
    this.tag = document.createElement('div');
    this.tag.className = 'tag';
    this.tagName = document.createElement('b');
    this.tagDist = document.createElement('span');
    this.tag.append(this.tagName, this.tagDist);
    mp.tagRoot.appendChild(this.tag);
    mp.game.scene.add(this.group);
    this.acc = 0;
    // their jet and pump wash, the same real streams of water as your own
    const u = mp.game.spray.uniforms;
    // trimmed right down for whoever is behind it, 0..1: the jet stays under the
    // water and only a low boil shows (the tow buddy's ski; a mate's is never
    // changed, their trim is theirs)
    this.trimIn = 0;
    // their stream a touch fuller than your own (you see it from further away)
    // (followed but not drawn: it is drawn as spray particles, as your own)
    this.jet = new JetStream(u, { wide: 1.2, thick: 2.7, bold: 1.9, draw: false });
    this.wash = new JetStream(u, { wide: 1.7, sheath: 1.45, draw: false });
    mp.game.scene.add(this.jet.mesh, this.wash.mesh);
  }

  // their ski, colourway and style (wrap, outfit, jet colour)
  setLook(skiId, cw, cs, tu, ch) {
    const base = skiById(skiId);
    // a 4WD: their lift kit and tyres
    const tune = base.car ? lookTune(base, tu) : null;
    const spec = tune ? applyTune(base, tune) : base;
    const cwI = clamp(cw | 0, 0, spec.colorways.length - 1);
    const st = cs && typeof cs === 'object' ? cs : {};
    const wrap = typeof st.wrap === 'string' && itemOf('wrap', st.wrap) ? st.wrap : '';
    const fit = typeof st.fit === 'string' && itemOf('fit', st.fit) ? st.fit : '';
    const jetI = typeof st.jet === 'string' ? itemOf('jet', st.jet) : null;
    const gold = !!wrap && itemOf('wrap', wrap).flair === 'barsa';
    const jetKey = (jetI ? jetI.id : '') + (gold ? '|gold' : '');
    if (jetKey !== this.jetKey) {
      this.jetKey = jetKey;
      this.jet.setTint(jetI ? jetI.color : gold ? 0xffc531 : null);
      // (a colour-changing spray: moved on each frame, update())
      this.jetCycle = jetI && jetI.cycle ? jetI : null;
    }
    const tag = typeof st.tag === 'string' ? itemOf('tag', st.tag) : null;
    this.tagColor = tag ? tag.color : '';
    this.tagFx = (tag && tag.fx) || '';
    const dec = typeof st.dec === 'string' && itemOf('dec', st.dec) ? st.dec : '';
    const glow = typeof st.glow === 'string' && itemOf('glow', st.glow) ? st.glow : '';
    const char = unpackChar(ch);
    const key = spec.id + '|' + cwI + '|' + wrap + '|' + fit + '|' + dec + '|' + glow + '|' + (tune ? tune.lift + '/' + tune.tyre : '') + '|' + (char ? packChar(char).join('') : '');
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.dispose(true);
    this.skiId = spec.id;
    this.cw = cwI;
    this.spec = spec;
    const look = skiLook(spec, cwI, spec.car ? '' : wrap);
    if (this.flair) this.flair.dispose();
    this.flair = null;
    this.bike = isBike(spec);
    if (this.bike) {
      // a dirt bike: two wheels on their forks and swingarm, rider on top
      const C = spec.car;
      this.model = new BikeModel(spec, look.cw);
      this.carW = [C.travelF - C.sagF, C.travelR - C.sagR].map((d) => ({ d, dv: 0, steer: 0, ang: 0, rest: d }));
    } else if (spec.car) {
      this.model = new CarModel(spec, look.cw);
      this.carW = [0, 1, 2, 3].map(() => ({ d: spec.car.bump, steer: 0, ang: 0 }));
    } else if (spec.boat) {
      // (its own paint: of the wraps, only the lights go on a boat)
      this.model = new BoatModel(spec, spec.colorways[cwI] || spec.colorways[0]);
    } else {
      this.model = new JetskiModel(spec, look.cw);
      applyFinish(this.model.group, look.finish, look.cw);
      applyPaint(this.model.group, look.paint, THREE);
      this.flair = addFlair(this.model, look, spec, this.mp.game.scene, { dec, glow });
    }
    addLights(this.model, look.lights, spec);
    this.riderLk = { ...riderLook(look.cw, fit), char };
    this.rider = new Rider(this.riderLk);
    if (this.bike) this.rider.setMoto(motoKit(look.cw));
    this.group.add(this.model.group, this.rider.group);
    this.dropWalker();
    this.dropSurfer();
    this.applyEnv();
  }

  // their trailer, tw: [x, y, z, yaw, pitch, roll, boat on it, boat it's
  // for, colourway], and the 4WD they left on it at the ramp, pk: [car,
  // colourway, x, y, z, qx, qy, qz, qw, lift, tyre]
  setRig(tw, pk) {
    const scene = this.mp.game.scene;
    const okT = Array.isArray(tw) && tw.length === 9 && tw.slice(0, 6).every((v) => Number.isFinite(v) && Math.abs(v) < 4000) && typeof tw[6] === 'string' && typeof tw[7] === 'string';
    const fitIn = (id) => (id && canTrailer(skiById(id)) && skiById(id).id === id ? skiById(id) : null);
    const forS = okT ? fitIn(tw[7]) : null, onS = okT ? fitIn(tw[6]) : null;
    const cwI = okT ? clamp(tw[8] | 0, 0, 7) : 0;
    const tKey = okT ? (forS ? forS.id : '') + '|' + (onS ? onS.id : '') + '|' + cwI : '';
    if (tKey !== this.twKey) {
      this.twKey = tKey;
      this.dropRig(true, false);
      if (okT) {
        const cw = onS && !onS.boat ? onS.colorways[Math.min(cwI, onS.colorways.length - 1)] : null;
        this.trailer = new Trailer(forS || onS, cw);
        if (onS !== (forS || onS)) this.trailer.setBoat(onS, cw);
        scene.add(this.trailer.group);
      }
    }
    if (this.trailer && okT) this.trailer.pose(tw[0], tw[1], tw[2], tw[3], tw[4], tw[5]);
    const okP = Array.isArray(pk) && pk.length === 11 && typeof pk[0] === 'string' && pk.slice(1).every((v) => Number.isFinite(v)) && Math.abs(pk[2]) < 4000 && Math.abs(pk[4]) < 4000;
    const base = okP ? skiById(pk[0]) : null;
    const car = base && base.car && base.id === pk[0] ? base : null;
    const pKey = car ? car.id + '|' + (pk[1] | 0) + '|' + pk[9] + '|' + pk[10] : '';
    if (pKey !== this.pkKey) {
      this.pkKey = pKey;
      this.dropRig(false, true);
      if (car) {
        const tune = lookTune(car, [pk[9], pk[10]]);
        const spec = tune ? applyTune(car, tune) : car;
        const cw = spec.colorways[clamp(pk[1] | 0, 0, spec.colorways.length - 1)];
        this.parked = new CarModel(spec, cw);
        this.parked.update({ wheels: null }, 1);
        scene.add(this.parked.group);
      }
    }
    if (this.parked && car) {
      this.parked.group.position.set(pk[2], pk[3], pk[4]);
      this.parked.group.quaternion.set(pk[5], pk[6], pk[7], pk[8]).normalize();
    }
  }

  // the boat they left on the water, pb: [boat, colourway, x, y, z, qx, qy, qz, qw]
  setParkedBoat(pb) {
    const ok = Array.isArray(pb) && pb.length === 9 && typeof pb[0] === 'string' && pb.slice(1).every((v) => Number.isFinite(v)) && Math.abs(pb[2]) < 4000 && Math.abs(pb[4]) < 4000;
    const base = ok ? skiById(pb[0]) : null;
    const spec = base && base.id === pb[0] && !base.car && canTrailer(base) ? base : null;
    const key = spec ? spec.id + '|' + (pb[1] | 0) : '';
    if (key !== this.pbKey) {
      this.pbKey = key;
      this.dropParkedBoat();
      if (spec) {
        const cw = spec.colorways[clamp(pb[1] | 0, 0, spec.colorways.length - 1)];
        this.pboat = spec.boat ? new BoatModel(spec, cw) : new JetskiModel(spec, cw);
        this.mp.game.scene.add(this.pboat.group);
      }
    }
    if (this.pboat && spec) {
      this.pboat.group.position.set(pb[2], pb[3], pb[4]);
      this.pboat.group.quaternion.set(pb[5], pb[6], pb[7], pb[8]).normalize();
    }
  }

  dropParkedBoat() {
    if (!this.pboat) return;
    this.pboat.group.removeFromParent();
    this.pboat.dispose();
    this.pboat = null;
  }

  dropRig(tr = true, pk = true) {
    if (tr && this.trailer) {
      this.trailer.group.removeFromParent();
      this.trailer.dispose();
      this.trailer = null;
    }
    if (pk && this.parked) {
      this.parked.group.removeFromParent();
      this.parked.dispose();
      this.parked = null;
    }
  }

  applyEnv() {
    const k = this.mp.game.sky.time.ambient * 1.05;
    this.group.traverse((o) => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = k;
    });
  }

  setShadow(on) {
    if (on === this.shadow) return;
    this.shadow = on;
    this.group.traverse((o) => {
      if (o.isMesh && !o.userData.decal) o.castShadow = on;
    });
  }

  push(p) {
    const s = p.presence;
    if (!s || !Array.isArray(s.p) || !Array.isArray(s.q)) return;
    const ok = (a, n) => a.length === n && a.every((v) => Number.isFinite(v));
    if (!ok(s.p, 3) || !ok(s.q, 4) || (s.u && !ok(s.u, 3))) return;
    if (Math.abs(s.p[0]) > 3000 || Math.abs(s.p[2]) > 3000 || Math.abs(s.p[1]) > 200) return;
    this.setLook(typeof s.k === 'string' ? s.k : 'trixx', s.c, s.cs, s.tn, s.ch);
    this.setRig(s.tw, s.pk);
    this.setParkedBoat(s.pb);
    this.lv = Number.isInteger(s.lv) ? clamp(s.lv, 1, 50) : 0;
    this.pr = Number.isInteger(s.pr) ? clamp(s.pr, 0, 10) : 0;
    this.cr = Number.isInteger(s.cr) ? clamp(s.cr, 0, 3) : 0;
    // how many craft they have taken to LEGEND: the title on their name tag
    this.lg = Number.isInteger(s.lg) ? clamp(s.lg, 0, 99) : 0;
    this.name = cleanName(s.n) || this.mp.profileName(p.by) || 'Rider';
    // the admin, as the server checked (never anything they say themselves)
    this.staff = !!p.staff;
    this.score = Number.isFinite(s.sc) ? Math.max(0, Math.min(1e8, s.sc | 0)) : 0;
    // Samples go on the local clock that sample() is called with
    // (performance.now). Spaced by the sender's own timestamps, so network
    // bunching does not show, with the sender-to-local offset tracked (it
    // snaps down to the fastest delivery seen, creeps up slowly, and resets
    // if the sender's clock jumps).
    const recv = performance.now() / 1000;
    this.heard = recv;
    let t = recv;
    if (Number.isFinite(s.t)) {
      const off = recv - s.t / 1000;
      if (this.off === undefined || off < this.off || Math.abs(off - this.off) > 1) this.off = off;
      else this.off += (off - this.off) * 0.02;
      t = s.t / 1000 + this.off;
    }
    const last = this.samples[this.samples.length - 1];
    if (last && t <= last.t) return;
    this.samples.push({ t, s });
    if (this.samples.length > 6) this.samples.shift();
    this.state = s;
    // a new trick in their feed (whatever they had before we arrived is old news)
    const ti = s.tk && Number.isFinite(s.tk.i) ? s.tk.i : 0;
    if (this.trickI < 0) this.trickI = ti;
    else if (ti !== this.trickI) {
      this.trickI = ti;
      if (s.tk) this.mp.feed(this.name, cleanName(s.tk.l).slice(0, 28), Math.max(0, s.tk.p | 0));
    }
  }

  // where they are at local time `now` (seconds), drawn DELAY behind
  sample(now) {
    const S = this.samples;
    if (!S.length) return false;
    const rt = now - DELAY;
    let a = S[0];
    let b = null;
    for (let i = 0; i < S.length; i++) {
      if (S[i].t <= rt) a = S[i];
      else {
        b = S[i];
        break;
      }
    }
    const sa = a.s;
    this._gap = b && b.t > a.t ? b.t - a.t : 0;
    // how old what's drawn is: everyone shares the one clock
    const age = (at) => (Number.isFinite(sa.t) ? clamp(this.mp.worldClock() - sa.t / 1000 - at, 0, 0.6) : 0);
    if (b && b.t > a.t) {
      const k = clamp((rt - a.t) / (b.t - a.t), 0, 1);
      this.lag = age(clamp(rt - a.t, 0, b.t - a.t));
      const sb = b.s;
      this.pos.set(sa.p[0] + (sb.p[0] - sa.p[0]) * k, sa.p[1] + (sb.p[1] - sa.p[1]) * k, sa.p[2] + (sb.p[2] - sa.p[2]) * k);
      this.quat.set(sa.q[0], sa.q[1], sa.q[2], sa.q[3]).normalize();
      const qb = new THREE.Quaternion(sb.q[0], sb.q[1], sb.q[2], sb.q[3]).normalize();
      this.quat.slerp(qb, k);
      if (sa.u && sb.u) this.vel.set(sa.u[0] + (sb.u[0] - sa.u[0]) * k, sa.u[1] + (sb.u[1] - sa.u[1]) * k, sa.u[2] + (sb.u[2] - sa.u[2]) * k);
      this.sampleWalk(sa.wk, sb.wk, k);
      this.sampleAboard(sa.wb, sb.wb, k);
      this.sampleSurf(sa.sf, sb.sf, k, sa.tp);
      this.sampleBuddy(sa.sb, sb.sb, k, 0);
    } else {
      // past the newest sample: carry on along their velocity for a moment
      const ex = clamp(rt - a.t, 0, 0.35);
      this.lag = age(ex);
      const u = sa.u || [0, 0, 0];
      this.vel.set(u[0], u[1], u[2]);
      this.pos.set(sa.p[0] + u[0] * ex, sa.p[1] + u[1] * ex * 0.5, sa.p[2] + u[2] * ex);
      this.quat.set(sa.q[0], sa.q[1], sa.q[2], sa.q[3]).normalize();
      this.sampleWalk(sa.wk, null, 0);
      this.sampleAboard(sa.wb, null, 0);
      this.sampleSurf(sa.sf, null, 0, sa.tp, ex);
      this.sampleBuddy(sa.sb, null, 0, ex);
    }
    return true;
  }

  // Everyone is drawn a moment late, and in that moment a big wave has moved on
  // by metres: left there, they'd be sunk in its face or hanging off the back.
  // Carry them on to now and sit them on the wave as it is now, as far off the
  // water as they were. o: {x, y, z}; m: where the last rise is kept, so a steep
  // lip passing under them is a lift, not a jump; k: how much of it (0..1)
  rideOn(o, vx, vz, dt, m, k = 1) {
    const g = this.mp.game, lag = this.lag || 0;
    if (lag < 0.005 || k <= 0.001) {
      m.rise = 0;
      return;
    }
    const t = g.phys.time;
    const h0 = g.waves.height(o.x, o.z, t - lag);
    o.x += vx * lag * k;
    o.z += vz * lag * k;
    m.rise = (m.rise || 0) + (g.waves.height(o.x, o.z, t) - h0 - (m.rise || 0)) * Math.min(1, dt * 18);
    o.y += m.rise * k;
  }

  // surfing: sf = [x, y, z, yaw, pitch, roll, mode, board, lean, crouch, k,
  // nose, grab] (k: how far through popping up, up on a tow rope, held under,
  // or paddling), tp: whose rope they're holding
  sampleSurf(a, b, k, tp, ex = 0) {
    const ok = (w) => Array.isArray(w) && w.length === 13 && w.every((v) => Number.isFinite(v)) && Math.abs(w[0]) < 3000 && Math.abs(w[2]) < 3000 && Math.abs(w[1]) < 300;
    this.sfOn = ok(a);
    if (!this.sfOn) return;
    const o = this.sf || (this.sf = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, wx: 0, wz: 0 });
    // (how fast they're going, from one update to the next)
    if (ok(b) && this._gap > 0.02) {
      const far = Math.hypot(b[0] - a[0], b[2] - a[2]) > 30 * Math.max(1, this._gap);
      o.wx = far ? 0 : clamp((b[0] - a[0]) / this._gap, -30, 30);
      o.wz = far ? 0 : clamp((b[2] - a[2]) / this._gap, -30, 30);
    }
    const lerpA = (p, q) => p + Math.atan2(Math.sin(q - p), Math.cos(q - p)) * k;
    if (ok(b)) {
      o.x = a[0] + (b[0] - a[0]) * k;
      o.y = a[1] + (b[1] - a[1]) * k;
      o.z = a[2] + (b[2] - a[2]) * k;
      o.yaw = lerpA(a[3], b[3]);
      o.pitch = lerpA(a[4], b[4]);
      o.roll = lerpA(a[5], b[5]);
    } else {
      o.x = a[0] + o.vx * ex;
      o.y = a[1];
      o.z = a[2] + o.vz * ex;
      o.yaw = a[3];
      o.pitch = a[4];
      o.roll = a[5];
    }
    o.mode = SURF_MODES[clamp(a[6] | 0, 0, SURF_MODES.length - 1)];
    o.board = boardOfCode(a[7]);
    o.lean = clamp(a[8], -1.2, 1.2);
    o.crouch = clamp(a[9], 0, 1.6);
    o.k = clamp(a[10], 0, 2);
    o.nose = clamp(a[11], 0, 1);
    // (the grab, with which grab it is in its third decimal place)
    o.gk = clamp(Math.round(a[12] * 1000) % 10, 0, 3);
    o.grab = clamp(Math.floor(a[12] * 100 + 0.01) / 100, 0, 1);
    o.tp = typeof tp === 'string' ? tp.slice(0, 64) : null;
  }

  // their tow buddy's ski, while they're surfing: sb = [x, y, z, yaw, pitch,
  // roll, vx, vz, steer, throttle, trimmed down]
  sampleBuddy(a, b, k, ex) {
    const ok = (w) => Array.isArray(w) && w.length === 11 && w.every((v) => Number.isFinite(v)) && Math.abs(w[0]) < 3000 && Math.abs(w[2]) < 3000 && Math.abs(w[1]) < 300 && Math.abs(w[6]) < 60 && Math.abs(w[7]) < 60;
    this.bdOn = this.sfOn && ok(a);
    if (!this.bdOn) return;
    const o = this.bd || (this.bd = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, st: 0, pw: 0, dn: 0 });
    // (sent home and called again: he's somewhere else, not racing between)
    const two = ok(b) && Math.hypot(b[0] - a[0], b[2] - a[2]) < 40;
    const at = (i) => (two ? a[i] + (b[i] - a[i]) * k : a[i]);
    const turn = (i) => (two ? a[i] + Math.atan2(Math.sin(b[i] - a[i]), Math.cos(b[i] - a[i])) * k : a[i]);
    o.vx = at(6);
    o.vz = at(7);
    o.x = at(0) + (two ? 0 : o.vx * ex);
    o.y = at(1);
    o.z = at(2) + (two ? 0 : o.vz * ex);
    o.yaw = turn(3);
    o.pitch = turn(4);
    o.roll = turn(5);
    o.st = clamp(at(8), -1, 1);
    o.pw = clamp(at(9), 0, 1);
    o.dn = clamp(at(10), 0, 1);
  }

  // (a ski of his own, drawn as anybody's is, with his rooster tail down)
  buddyUpdate(dt, now, camPos, budget) {
    const o = this.bd, g = this.mp.game;
    if (!this.bdOn || !this.sfOn || !o) return this.dropBuddy();
    let R = this.buddy;
    if (!R) {
      R = this.buddy = new Remote(this.mp, 'tow-buddy');
      R.sample = TRUE;
      R.state = { m: g.mapId, st: 0, pw: 0, tr: 0, ln: 0, li: 0, a: 0, w: 0, f: 0 };
      R.setLook('rxt', 1, { fit: '' }, null, null);
    }
    this.rideOn(o, o.vx, o.vz, dt, o);
    R.pos.set(o.x, o.y, o.z);
    R.quat.setFromEuler((this._be || (this._be = new THREE.Euler())).set(o.roll, o.yaw, o.pitch, 'YZX'));
    R.vel.set(o.vx, 0, o.vz);
    R.trimIn = o.dn;
    Object.assign(R.state, { m: g.mapId, st: o.st, pw: o.pw, tr: -R.spec.trimDown * o.dn });
    R.setShadow(this.shadow);
    R.update(dt, now, camPos, budget * 0.6);
    R.tag.hidden = true;
  }

  dropBuddy() {
    if (!this.buddy) return;
    this.buddy.dispose();
    this.buddy = null;
  }

  // their surfer: posed on their board, and the rope if they're on one
  surfUpdate(dt, camPos) {
    const o = this.sf;
    if (!this.sfOn || !o || !this.riderLk) return this.dropSurfer();
    const g = this.mp.game;
    const vk = Math.min(1, dt * 9);
    o.vx += (o.wx - o.vx) * vk;
    o.vz += (o.wz - o.vz) * vk;
    this.rideOn(o, o.vx, o.vz, dt, o);
    const B = BOARDS[o.board];
    if (!this.surfer) {
      this.surfer = new SurfModel(g.scene, this.riderLk, B);
      this.surfer.setLight(g.sky.time.ambient * 1.05);
      this.sfRs = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, mode: 'sit', modeT: 0, popT: 0.38, stroke: 0, stroking: 0, crouch: 0, weight: 0, lean: 0, nose: 0, air: { grab: 0 }, barrel: 0, _turnIn: 0, wipe: { t: 0, hold: 2, spin: 4 }, surfY: 0, towUp: 0 };
    } else if (this.surfer.spec !== B) {
      this.surfer.setBoard(B);
      this.surfer.setLight(g.sky.time.ambient * 1.05);
    }
    const rs = this.sfRs;
    if (rs.mode !== o.mode) {
      rs.mode = o.mode;
      rs.modeT = 0;
    }
    rs.modeT += dt;
    rs.popT = B.L > 2.4 ? 0.38 * 1.35 : 0.38;
    rs.x = o.x;
    rs.y = o.y;
    rs.z = o.z;
    rs.surfY = o.y;
    rs.yaw = o.yaw;
    rs.pitch = o.pitch;
    rs.roll = o.roll;
    rs.lean = o.lean;
    rs.crouch = o.crouch;
    rs.nose = o.nose;
    rs.air.grab = o.grab;
    rs.air.gk = o.gk || 1;
    rs.towUp = o.mode === 'tow' ? clamp(o.k, 0, 1) : 0;
    if (o.mode === 'pop') rs.modeT = clamp(o.k, 0, 1) * rs.popT;
    if (o.mode === 'wipe') rs.wipe.t = clamp(o.k, 0, 1) * rs.wipe.hold;
    const paddling = o.mode === 'paddle' || o.mode === 'lie' ? clamp(o.k, 0, 1) : 0;
    rs.stroking = paddling;
    if (paddling > 0.3) rs.stroke = (rs.stroke + dt * 1.1) % 1;
    const d = Math.hypot(o.x - camPos.x, o.z - camPos.z);
    const vis = d < 420;
    this.surfer.rider.group.visible = vis;
    this.surfer.boardGroup.visible = vis;
    this.surfer.leash.visible = vis;
    this.sfF = (this.sfF || 0) + 1;
    if (vis && (d < 90 || this.sfF % 3 === 0)) this.surfer.update(d < 90 ? dt : dt * 3, rs);
    // the rope: from the craft they're holding on to (mine, or another
    // rider's) to their hands
    let from = null;
    if (o.mode === 'tow' && o.tp) {
      const p = g.phys;
      if (o.tp === this.mp.myId() && !(g.surf && g.surf.on) && !g.isCar && !g.walker) {
        const l = Math.hypot(p.fhx, p.fhz) || 1;
        const hl = (g.spec.L || 3.4) / 2 + 0.1;
        from = this._rf || (this._rf = new THREE.Vector3());
        from.set(p.px - (p.fhx / l) * hl, p.py + 0.45, p.pz - (p.fhz / l) * hl);
        this.mine = true;
      } else {
        const R = o.tp === 'bot' ? this.buddy : this.mp.remotes.get(o.tp);
        if (R && R.model && R.group.visible) {
          const fx = fxz(R.quat);
          const hl = (R.spec.L || 3.4) / 2 + 0.1;
          from = this._rf || (this._rf = new THREE.Vector3());
          from.set(R.pos.x - fx.x * hl, R.pos.y + 0.45, R.pos.z - fx.z * hl);
        }
      }
    }
    // (towing them yourself: you're told who's on, and when they let go)
    const mineNow = !!from && o.tp === this.mp.myId();
    if (mineNow !== !!this.towingMe) {
      this.towingMe = mineNow;
      if (mineNow) g.showHint(`<b>${this.name}</b> has hold of your rope. Tow them out, then run them in ahead of a wave and they'll let go on it. ${g.mobile ? 'The look-back button' : '<kbd>B</kbd>'} shows them behind you.`, 6);
      else if (o.mode === 'ride') g.showHint(`${this.name} let go. Peel off over the shoulder!`, 2.2);
    }
    if (from && vis) {
      if (!this.rope) this.rope = new Rope(g.scene);
      const to = this.surfer.handle(this._rt || (this._rt = new THREE.Vector3()));
      const sa = this._rs || (this._rs = {});
      this.rope.set(from, to, ROPE_LEN, (x, z) => g.waves.sample(x, z, g.phys.time, sa).h);
    } else if (this.rope) this.rope.hide();
  }

  dropSurfer() {
    if (this.towingMe) {
      this.towingMe = false;
      this.mp.game.showHint(this.name + ' let go of your rope.', 1.8);
    }
    if (this.rope) {
      this.rope.dispose();
      this.rope = null;
    }
    if (!this.surfer) return;
    this.surfer.dispose();
    this.surfer = null;
  }

  // what they last said about their boat's crew (bc: see send())
  get crew() {
    const c = this.state && this.state.bc;
    return c && typeof c === 'object' ? c : NO_CREW;
  }

  // out walking: wk = [x, y, z, yaw, speed, mode]
  sampleWalk(a, b, k) {
    const ok = (w) => Array.isArray(w) && w.length === 6 && w.every((v) => Number.isFinite(v)) && Math.abs(w[0]) < 3000 && Math.abs(w[2]) < 3000 && Math.abs(w[1]) < 300;
    this.wkOn = ok(a);
    if (!this.wkOn) return;
    const wp = this.wkPos || (this.wkPos = new THREE.Vector3());
    if (ok(b)) {
      wp.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
      let d = b[3] - a[3];
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.wkYaw = a[3] + d * k;
    } else {
      wp.set(a[0], a[1], a[2]);
      this.wkYaw = a[3];
    }
    this.wkV = clamp(a[4], -8, 8);
    this.wkMode = clamp(a[5] | 0, 0, 2);
  }

  // their walker, posed (a rider of their own, off the craft)
  walkUpdate(dt, camPos, here) {
    if (!here || !this.wkOn || !this.riderLk) return this.dropWalker();
    if (!this.walker) {
      this.walker = new Rider(this.riderLk);
      // (out of a 4WD: dressed as they drove, no life vest)
      if (this.spec.car && !this.bike) {
        this.walker.dry = true;
        this.walker.dress();
      }
      this.mp.game.scene.add(this.walker.group);
    }
    const g = this.walker.group;
    g.position.copy(this.wkPos);
    g.rotation.set(0, this.wkYaw, 0);
    const d = this.wkPos.distanceTo(camPos);
    g.visible = d < 420;
    this.wkF = (this.wkF || 0) + 1;
    // (sat down or at a wheel: posed once the boat they're on has moved, rideAlong)
    if (g.visible && !(this.wbOn && this.wb.mode) && (d < 90 || this.wkF % 3 === 0)) poseWalker(this.walker, d < 90 ? dt : dt * 3, { v: this.wkV, mode: this.wkMode, turn: 0 });
  }

  dropWalker() {
    if (!this.walker) return;
    this.walker.group.removeFromParent();
    this.walker.dispose();
    this.walker = null;
  }

  // aboard a boat (somebody's, or their own): wb = [whose, x, y, z, yaw],
  // where they stand in that boat's own frame (aboard.js). Their walker goes
  // wherever that boat is drawn here, so they stay planted on its deck however
  // fast it's going. Sat down or at the wheel: [whose, x, y, z, yaw, 1 or 2,
  // how far under the seat the floor is].
  sampleAboard(a, b, k) {
    const ok = (w) => Array.isArray(w) && (w.length === 5 || (w.length === 7 && (w[5] === 1 || w[5] === 2) && Number.isFinite(w[6]))) && typeof w[0] === 'string' && w[0].length < 80 && Number.isFinite(w[1]) && Number.isFinite(w[2]) && Number.isFinite(w[3]) && Number.isFinite(w[4]) && Math.abs(w[1]) < 200 && Math.abs(w[2]) < 120 && Math.abs(w[3]) < 200;
    this.wbOn = !!this.wkOn && ok(a);
    if (!this.wbOn) return;
    const o = this.wb || (this.wb = { peer: '', x: 0, y: 0, z: 0, yaw: 0, mode: 0, drop: 0.45 });
    o.peer = a[0];
    o.mode = a.length === 7 ? a[5] : 0;
    o.drop = a.length === 7 ? clamp(a[6], 0, 0.9) : 0.45;
    if (ok(b) && b[0] === a[0] && b.length === a.length) {
      o.x = a[1] + (b[1] - a[1]) * k;
      o.y = a[2] + (b[2] - a[2]) * k;
      o.z = a[3] + (b[3] - a[3]) * k;
      let d = b[4] - a[4];
      d = Math.atan2(Math.sin(d), Math.cos(d));
      o.yaw = a[4] + d * k;
    } else {
      o.x = a[1];
      o.y = a[2];
      o.z = a[3];
      o.yaw = a[4];
    }
  }

  // ...and once every boat has been moved for this frame, onto the deck (me:
  // my own label in the lobby, for somebody on my boat)
  rideAlong(me, dt) {
    if (!this.wbOn || !this.walker) return void (this.wbWith = null);
    const mp = this.mp, G = mp.game, o = this.wb;
    let host = null, mine = false, r = null;
    if (o.peer === me) {
      mine = true;
      // (not if I've put them off it: crew.js)
      if (G.spec.boat && G.state === 'ride' && !G.crew.barred.has(this.peer)) host = G.skiGroup;
    } else {
      // (their own boat, up from its wheel, or somebody else's that hasn't
      // put them off it)
      r = mp.remotes.get(o.peer);
      const bk = r && r.state && r.crew.k;
      if (r && r.spec && r.spec.boat && r.group.visible && r.model && !(r !== this && Array.isArray(bk) && bk.includes(this.peer))) host = r.group;
    }
    // (said once, to whoever's boat it is)
    if (mine && host && this.wbWith !== o.peer) G.showHint('<b>' + this.name.replace(/[<>&"'`]/g, '') + '</b> hopped aboard your boat.', 2.6);
    this.wbWith = host ? o.peer : null;
    // (their boat isn't drawn here: they stay where they say they are)
    if (!host) return;
    const g = this.walker.group;
    if (o.mode === 1) {
      // sat down on a seat
      if (g.visible) poseSeated(this.walker, this.seatRig || (this.seatRig = seatRig()), host, o, dt);
      this.wkPos.set(o.x, o.y, o.z).applyQuaternion(host.quaternion).add(host.position);
      return;
    }
    // at the wheel, if it has been given to them (the owner's say-so)
    const model = mine ? G.model : r.model;
    if (o.mode === 2 && model.anchors && (mine ? G.crew.driver : r.crew.w) === this.peer) {
      if (g.visible) poseAtWheel(this.walker, host, model, mine ? G.phys.ctrl.steer : r.state.st || 0, mine ? G.phys.tele : r.tele || G.phys.tele, dt);
      const H = model.anchors.seat;
      this.wkPos.set(H.x, H.y, H.z).applyQuaternion(host.quaternion).add(host.position);
      return;
    }
    if (o.mode === 2 && g.visible) poseWalker(this.walker, dt, { v: 0, mode: 0, turn: 0 });
    g.position.set(o.x, o.y, o.z).applyQuaternion(host.quaternion).add(host.position);
    g.quaternion.copy(host.quaternion).multiply(_tq.setFromAxisAngle(_tv.set(0, 1, 0), o.yaw));
    this.wkPos.copy(g.position);
  }

  update(dt, now, camPos, budget) {
    // riders on another map are in another world: not drawn here
    const here = !!this.state && (this.state.m || 'bay') === this.mp.game.mapId;
    if (this.trailer) this.trailer.group.visible = here;
    if (this.parked) this.parked.group.visible = here;
    if (!this.model || !this.sample(now) || (this.state.m || 'bay') !== this.mp.game.mapId) {
      this.dropWalker();
      this.dropSurfer();
      this.dropBuddy();
      this.group.visible = false;
      this.tag.hidden = true;
      if (this.flair) this.flair.hide();
      if (this.jet) {
        this.jet.clear();
        this.wash.clear();
      }
      return;
    }
    // (their boat with me at its wheel is run on my own game, and that is the
    // one I'm shown: helm.js. Just after I let go, theirs, eased from mine)
    const G = this.mp.game, H = G.helm;
    const s = (H && (H.r === this || (H.out && H.out.r === this)) && H.show(this, dt)) || this.state;
    // (a ski in the surf, the same as a surfer: only where there's a wave, and
    // not while it's in the air over one)
    const wv = G.waves.surf;
    if (this.lag > 0.005 && wv && !(this.spec && this.spec.car) && this.sample !== TRUE) {
      const t = G.phys.time, h = Math.max(Math.abs(wv.height(this.pos.x, this.pos.z, t - this.lag)), Math.abs(wv.height(this.pos.x + this.vel.x * this.lag, this.pos.z + this.vel.z * this.lag, t)));
      const k = s.a || s.w ? 0 : clamp((h - 0.15) / 0.6, 0, 1);
      this.onK = (this.onK || 0) + (k * k * (3 - 2 * k) - (this.onK || 0)) * Math.min(1, dt * 6);
      this.rideOn(this.pos, this.vel.x, this.vel.z, dt, this, this.onK);
    }
    const dist = this.pos.distanceTo(camPos);
    const far = dist > 1800;
    this.walkUpdate(dt, camPos, true);
    this.buddyUpdate(dt, now, camPos, budget);
    this.surfUpdate(dt, camPos);
    this.group.visible = !far;
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.quat);
    if (this.flair) {
      const surfAt = this.mp.game._surfAt;
      if (far || !surfAt) this.flair.hide();
      else {
        const hx = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
        // their engine, from what they send: pump power and speed
        const pw = Number.isFinite(s.pw) ? clamp(s.pw, 0, 1) : 0;
        const spd = Math.hypot(this.vel.x, this.vel.z) / (this.spec.top || 30);
        this.flair.update(now, this.pos.x, surfAt, this.pos.z, this.pos.y, Math.atan2(-hx.z, hx.x), { rpm: 0.11 + 0.89 * Math.max(Math.pow(pw, 0.6), spd * 0.8), thr: pw, spd, day: this.mp.game.sky.time.ambient });
      }
    }
    this.frame++;
    if (far) return;
    const wiped = !!s.w;
    // (a 4WD's driver sits behind glass: only worth drawing close up)
    this.rider.group.visible = !wiped && dist < (this.spec.car && !this.bike ? (CAR_VIEW.lite ? 0 : 70) : 420) && !this.wkOn && !this.sfOn;
    if (this.bike) return this.bikeUpdate(dt, s, dist, budget);
    if (this.spec.car) return this.carUpdate(dt, s, dist, budget);
    // telemetry-shaped state for the model and rider poses
    const fx = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const ux = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const tele = {
      steerAngle: (s.st || 0) * this.spec.steerMax,
      trimAngle: s.tr || 0,
      reverse: s.f & 1 ? 1 : 0,
      // (the revs, from the throttle they send: a boat's props spin with it)
      rpmN: 0.11 + 0.89 * Math.pow(clamp(Number.isFinite(s.pw) ? s.pw : 0, 0, 1), 0.6),
      u: this.vel.x * fx.x + this.vel.z * fx.z,
      pitch: Math.asin(clamp(fx.y, -1, 1)),
      slip: 0,
      gLat: 0,
      gLong: 0,
      airborne: !!s.a,
      impact: 0,
      leanIn: s.li || 0,
      uy: ux.y,
      tuck: clamp(s.tu || 0, 0, 1),
    };
    this.model.update(tele, dt);
    // (a big cam idling: their boat hops and rocks to its own beat)
    if (this.model.lope && dist < 260) this.model.lope.pose(this.group);
    this.tele = tele; // (kept: a mate at this boat's wheel is posed from it too)
    // full rider IK up close, every few frames further out
    if (this.rider.group.visible && (dist < 90 || this.frame % 4 === 0)) {
      this.group.updateMatrixWorld(true);
      this.rider.update(dist < 90 ? dt : dt * 4, this.model, this.group, { steer: s.st || 0, lean: s.ln || 0, tele, sea: 0.5, superman: clamp(s.sm || 0, 0, 1) });
    }
    this.effects(dt, s, tele, dist, speed, budget);
  }

  // someone's 4WD: its wheels where they say they are (travel, steering),
  // spinning at road speed, and dust behind it
  carUpdate(dt, s, dist, budget) {
    const C = this.spec.car;
    const fx = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const u = this.vel.x * fx.x + this.vel.z * fx.z;
    const wd = Array.isArray(s.wd) && s.wd.length === 4 ? s.wd : null;
    const sa = Number.isFinite(s.sa) ? clamp(s.sa, -0.7, 0.7) : 0;
    for (let i = 0; i < 4; i++) {
      const w = this.carW[i];
      const d = wd && Number.isFinite(wd[i]) ? clamp(wd[i], -0.1, C.bump + C.droop + 0.1) : C.bump;
      w.d += (d - w.d) * Math.min(1, dt * 12);
      w.steer = i < 2 ? sa : 0;
      w.ang += (u / C.R) * dt;
    }
    this.model.update({ wheels: this.carW, steerAngle: sa, brakeLight: s.f & 2 ? 1 : 0 }, dt);
    // their driver, behind the wheel (close up only)
    if (this.rider.group.visible && (dist < 40 || this.frame % 4 === 0)) {
      this.group.updateMatrixWorld(true);
      const tl = this._carT || (this._carT = { u: 0, pitch: 0, slip: 0, gLat: 0, gLong: 0, airborne: false, impact: 0 });
      tl.u = u;
      tl.pitch = Math.asin(clamp(fx.y, -1, 1));
      this.rider.update(dist < 40 ? dt : dt * 4, this.model, this.group, { steer: clamp(-sa / (C.steerMax || 0.5), -1, 1), lean: 0, tele: tl, sea: 0, superman: 0 });
    }
    const g = this.mp.game;
    if (dist < 260 && g.carFx) g.carFx.remote(dt, this, this.pos.x, this.pos.y, this.pos.z, this.vel.x, this.vel.z, typeof s.sf === 'string' ? s.sf : 'track', budget);
  }

  // someone's dirt bike: its forks and shock where they say they are, the
  // bars turned, the wheels spinning, the rider leaning with it (the lean
  // comes from how the bike is tilted), and dust
  bikeUpdate(dt, s, dist, budget) {
    const C = this.spec.car;
    const fx = (this._bf || (this._bf = new THREE.Vector3())).set(1, 0, 0).applyQuaternion(this.quat);
    const rx = (this._br || (this._br = new THREE.Vector3())).set(0, 0, 1).applyQuaternion(this.quat);
    const u = this.vel.x * fx.x + this.vel.z * fx.z;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const wd = Array.isArray(s.wd) && s.wd.length === 2 ? s.wd : null;
    const sa = Number.isFinite(s.sa) ? clamp(s.sa, -0.7, 0.7) : 0;
    for (let i = 0; i < 2; i++) {
      const w = this.carW[i];
      const top = i === 0 ? C.travelF : C.travelR;
      const d = wd && Number.isFinite(wd[i]) ? clamp(wd[i], -0.05, top + 0.05) : w.rest;
      const was = w.d;
      w.d += (d - w.d) * Math.min(1, dt * 12);
      w.dv = dt > 0 ? (w.d - was) / dt : 0;
      w.steer = i === 0 ? sa : 0;
      w.ang += (u / (i === 0 ? C.Rf : C.Rr)) * dt;
    }
    const tele = {
      wheels: this.carW,
      steerAngle: sa,
      u,
      speed,
      pitch: Math.asin(clamp(fx.y, -1, 1)),
      lean: Math.asin(clamp(-rx.y, -1, 1)),
      rider: clamp(s.ln || 0, -1, 1),
      airborne: !!s.a,
      slip: 0,
      // (their tricks: stretched out, hands off, tucked for a flip, whipped)
      sman: clamp(+s.sm || 0, 0, 1),
      nohand: clamp(+s.nh || 0, 0, 1),
      tuck: clamp(+s.tu || 0, 0, 1),
      whip: clamp(+s.wh || 0, -1, 1),
      flip: s.fl > 0 ? 1 : s.fl < 0 ? -1 : 0,
      // (and the steps on: a seat grab, a Lazy Boy, a Nac-Nac, a whip held flat)
      sgrab: Array.isArray(s.tv) ? clamp(+s.tv[0] || 0, 0, 1) : 0,
      lazy: Array.isArray(s.tv) ? clamp(+s.tv[1] || 0, 0, 1) : 0,
      nac: Array.isArray(s.tv) ? clamp(+s.tv[2] || 0, -1, 1) : 0,
      whipBig: Array.isArray(s.tv) ? clamp(+s.tv[3] || 0, 0, 1) : 0,
      // (a slide they asked for: the inside boot out; + turning right)
      slideK: Array.isArray(s.tv) ? Math.abs(clamp(+s.tv[4] || 0, -1, 1)) : 0,
      slideDir: Array.isArray(s.tv) && +s.tv[4] < 0 ? -1 : 1,
    };
    this.model.update(tele, dt);
    if (this.rider.group.visible && (dist < 90 || this.frame % 4 === 0)) {
      this.group.updateMatrixWorld(true);
      this.rider.update(dist < 90 ? dt : dt * 4, this.model, this.group, { steer: s.st || 0, lean: s.ln || 0, tele, sea: 0.5, superman: 0 });
    }
    const g = this.mp.game;
    const kind = typeof s.sf === 'string' ? s.sf : 'dirt';
    if (dist < 260 && g.carFx) g.carFx.remote(dt, this, this.pos.x, this.pos.y, this.pos.z, this.vel.x, this.vel.z, kind, budget);
    // (and the roost off their back tyre, as much of it as they're throwing)
    const ro = clamp(+s.ro || 0, 0, 3);
    if (ro > 0.05 && dist < 140 && g.carFx && !s.a && !s.w) {
      const hl = Math.hypot(fx.x, fx.z) || 1;
      g.carFx.remoteRoost(dt, ro, kind, this.pos.x - (fx.x / hl) * C.b, this.pos.y - C.cgH, this.pos.z - (fx.z / hl) * C.b, fx.x / hl, fx.z / hl, this.vel.x, this.vel.z, budget * (dist < 60 ? 1 : 0.5));
    }
  }

  // a light version of the local spray: their jet / rooster tail, wake foam
  // and landing splashes, only near the camera and within a shared budget
  effects(dt, s, tele, dist, speed, budget) {
    const g = this.mp.game;
    const air = !!s.a;
    if (this.wasAir && !air && this.lastVy < -3 && dist < 200) {
      const im = Math.min(-this.lastVy, 12);
      const n = Math.round(Math.min(220, im * 22) * budget);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28;
        const sp = 1.5 + im * (0.25 + Math.random() * 0.4);
        g.spray.emit(this.pos.x + Math.cos(a), this.pos.y - 0.2, this.pos.z + Math.sin(a), Math.cos(a) * sp + this.vel.x * 0.5, 1.5 + im * (0.25 + Math.random() * 0.5), Math.sin(a) * sp + this.vel.z * 0.5, 0.8 + Math.random(), 0.07 + Math.random() * 0.06, 0.3 + Math.random() * 0.4, 1, 0.4, 0.85, 0.15);
      }
    }
    this.wasAir = air;
    this.lastVy = this.vel.y;
    const power = clamp(s.pw || 0, 0, 1);
    const surf = g._surfAt;
    // their motor's cooling water (telltale.js)
    if (dist < 75 && this.model) g.telltales.feed(this.model, this._cw || (this._cw = {}), dt, !s.w, tele.rpmN ? (tele.rpmN - 0.11) / 0.89 : power, !air || speed > 3, this.vel, g.camera.position, surf, dist < 25 ? g.splashes : null);
    // a boat: its rooster tail, standing blast and mist come from the same
    // spray code as your own boat, run on what they send (a prop boat has no
    // jet stream of its own; a jet boat keeps one at the core of its tail)
    const propBoat = !!this.spec.boat && this.spec.drive !== 'jet';
    if (this.spec.boat) this.boatSpray(dt, s, dist, speed, budget, surf);
    // their rooster tail exactly as their own game draws it (older versions
    // send none: then it is worked out here from what else they send)
    const J = !this.spec.boat && dist < 220 && !s.w && this.model ? unpackTail(s.jt, this.quat, this._jt || (this._jt = {})) : null;
    if (!propBoat && dist < 260 && !s.w && (power > 0.03 || J) && !(s.f & 1) && this.model && surf) {
      const exit = this._exit || (this._exit = new THREE.Vector3());
      this.model.nozzleExit.getWorldPosition(exit);
      const q = this._q || (this._q = new THREE.Quaternion());
      this.model.nozzlePitch.getWorldQuaternion(q);
      const jd = (this._jd || (this._jd = new THREE.Vector3())).set(-1, 0, 0).applyQuaternion(q);
      const trimK = clamp(jd.y * 3, 0, 1);
      // how much is out in the air and how much boils up as wash: sent by
      // their game (older versions: worked out from the nozzle)
      const over = 1 - this.trimIn;
      const jo = (Number.isFinite(s.jo) ? clamp(s.jo, 0, 1) : power * (air ? 1 : clamp(0.35 + jd.y * 3, 0.15, 1))) * over;
      const jw = Number.isFinite(s.jw) ? clamp(s.jw, 0, 1) : air ? 0 : power * 0.6;
      const vj = this.spec.jet * (0.5 + 0.5 * power) * (1 + (rx0(s) - 1) * 0.22);
      // a TRIM-X kit on their ski: a taller rooster tail
      const rx = Number.isFinite(s.rx) ? clamp(s.rx, 1, 2.5) : 1;
      // trimmed right up in its own range (as on your own ski)
      const trimN = clamp((s.tr || 0) / Math.max(this.spec.trimUp, s.tr || 0, 1e-3), 0, 1);
      const trimLift = Math.max(0, trimN - trimK) * 0.5;
      const ly = jd.y * (1 + trimK * 1.25) + (air ? 0 : 0.08 + 0.2 * trimK) * (1 - jo) + (rx - 1) * 0.4 * trimK + trimLift * (1 - jo * 0.5);
      const ll = Math.hypot(jd.x, ly, jd.z) || 1;
      const wy = surf(exit.x, exit.z);
      let fdx = jd.x / ll, fdy = ly / ll, fdz = jd.z / ll, fsp = vj * (0.5 + 0.5 * jo / Math.max(power, 0.05));
      let fam = Math.min(1, jo * 1.3), fsw = (0.8 + 0.5 * (1 - clamp(jo / Math.max(power, 0.05), 0, 1)) - trimK * 0.15 + Math.min(speed, 30) / 80) * 1.15;
      if (this.spec.boat) {
        // their jet boat: the stream hangs behind with its fan (as on your own)
        const R = this.fx ? this.fx.boatR || 0 : 0;
        const hl = Math.hypot(fdx, fdz) || 1;
        const hs = Math.max(fsp * hl, speed * 0.93 + 2);
        const us = Math.max(fsp * fdy, (5 + 16 * R) * ((this.spec.rooster || 3) / 3.2));
        const sp2 = Math.hypot(hs, us);
        fdx = ((fdx / hl) * hs) / sp2;
        fdz = ((fdz / hl) * hs) / sp2;
        fdy = us / sp2;
        fsp = sp2;
        fam = Math.max(fam, Math.min(1, R * 1.2));
        fsw *= 1.5 + R;
      }
      // (a stand-up's jet stays in the water: none of it thrown into the air)
      const standup = !!this.spec.standup;
      if (standup) this.jet.last = null;
      else this.jet.feed(dt, exit.x, Math.max(exit.y, wy + 0.02), exit.z, this.vel.x, this.vel.y, this.vel.z, fdx, fdy, fdz, fsp, fam, fsw);
      // their jet: its rooster tail, the same as your own (within the shared
      // spray budget). A jet boat's is its fan, from boatSpray; a stand-up
      // has none.
      if (dist < 220 && (jo > 0.03 || J) && !this.spec.boat && !standup) {
        const e = clamp(jo / Math.max(power, 0.05), 0, 1);
        const ex = exit.x, ey = Math.max(exit.y, wy + 0.02), ez = exit.z;
        const vx0 = this.vel.x, vy0 = this.vel.y, vz0 = this.vel.z;
        const outV = Math.max(e, 0.6 * clamp((speed - 3) / 7, 0, 1));
        this.pAcc = this.pAcc || {};
        const near = budget * (dist < 90 ? 1 : dist < 160 ? 0.75 : 0.5);
        if (J) {
          // (what they sent: the same jet, size, height and weight of water
          // as on their own screen, thinned only by distance and how many
          // riders are about, the same way as everything else of theirs)
          const jh = Math.hypot(J.x, J.z) || 1;
          tailParticles(g.spray, dt, this.pAcc, ex, ey, ez, vx0, vy0, vz0, J.x / jh, J.z / jh, speed, J.R, J.tall, near * J.sc, this.jet.tint, J.k, J);
        } else {
          const sv = streamVel(fdx, fdy, fdz, fsp, speed, power, this._sv || (this._sv = {}));
          sv.a = (0.075 + 0.1 * (1 - e) + 0.03 * power + trimK * 0.06 * (1 - e * 0.5)) * 1.3;
          const R = tailSize(Math.min(1, power * (0.55 + 0.45 * outV)) * over, speed, trimN);
          const jh = Math.hypot(jd.x, jd.z) || 1;
          tailParticles(g.spray, dt, this.pAcc, ex, ey, ez, vx0, vy0, vz0, jd.x / jh, jd.z / jh, speed, R,
            (1 + (rx - 1) * 0.3 * trimN) * (1 + 0.15 * clamp((speed - 25) / 35, 0, 1)), near * (1 + (rx - 1) * trimN * 0.5), this.jet.tint,
            Math.min(1, power * outV) * over, sv);
        }
      }
      const hl = Math.hypot(jd.x, jd.z) || 1;
      const up = (1.0 + 4.2 * power) * (0.4 + 0.6 * Math.min(1, speed / 12)) * (1 - 0.65 * this.trimIn);
      const wv = vj * 0.42;
      const wl = Math.hypot(wv, up) || 1;
      this.wash.feed(dt, exit.x - (jd.x / hl) * 0.25, wy + 0.04, exit.z - (jd.z / hl) * 0.25, this.vel.x * 0.55, 0, this.vel.z * 0.55,
        ((jd.x / hl) * wv) / wl, up / wl, ((jd.z / hl) * wv) / wl, wl, jw, 1);
      // (their stand-up's jet in the water, as on your own)
      if (standup && dist < 160 && !air) {
        this.wAcc = this.wAcc || {};
        boilParticles(g.spray, dt, this.wAcc, exit.x, wy + 0.04, exit.z, this.vel.x, this.vel.z, jd.x / hl, jd.z / hl, speed, power, budget * (dist < 90 ? 1 : 0.6), this.jet.tint);
      }
    } else {
      this.jet.last = null;
      this.wash.last = null;
    }
    if (surf) {
      const dn = budget * (g.effects.density || 1);
      if (this.jetCycle) this.jet.setTint(jetAt(this.jetCycle, PAINT_T.value));
      this.jet.update(dt, surf, dist < 160 ? g.foam : null, dist < 120 ? g.spray : null, dn);
      this.wash.update(dt, surf, dist < 160 ? g.foam : null, null, dn);
    }
    // wake foam
    if (!air && speed > 2 && dist < 140) {
      const k = clamp(speed / 18, 0, 1.2);
      g.foam.stamp(this.pos.x - fxz(this.quat).x * 0.8, this.pos.z - fxz(this.quat).z * 0.8, 0.55, k * dt * 2.6, k * dt * 2.6);
    }
  }

  // Their boat's spray, through a SkiEffects of its own fed a stand-in for
  // their physics: the prop (or nozzle) placed from their position and trim,
  // and the power, prop bite and prop depth they send (older versions: the
  // depth worked out from where the prop sits). Thinned with distance and
  // the shared budget, so a lobby full of boats does not drown the frame.
  boatSpray(dt, s, dist, speed, budget, surf) {
    const g = this.mp.game;
    const sp = this.spec;
    // (in the air: nothing off a jet boat; a propeller boat's goes through,
    // as on their own screen: their prop is out of the water, so its tail
    // dies away instead of stopping dead each time the hull skips off a chop)
    if (!surf || !this.model || dist > 260 || s.w || (s.a && !sp.bash && sp.drive === 'jet')) {
      if (this.fx) this.fx.prevPower = 0;
      return;
    }
    if (!this.fx) {
      this.fx = new SkiEffects(g.spray, g.foam, g.world);
      this.fx.jets = [];
      this.fakeT = { nozzle: { x: 0, y: 0, z: 0 }, jetDir: { x: -1, y: 0, z: 0 } };
      this.fakeP = { spec: sp, tele: this.fakeT, fhx: 1, fhz: 0, vx: 0, vz: 0 };
    }
    const fx = this.fx, T = this.fakeT, P = this.fakeP;
    P.spec = sp;
    fx.jetTint = this.jet.tint; // (their jet colour on their jet boat's fan)
    fx.jetOffsets = this.model.offsets || [0];
    fx.props = this.model.props || null;
    fx.density = budget * (dist < 90 ? 1 : dist < 160 ? 0.7 : 0.45);
    const q = this.quat;
    const f = (this._bf || (this._bf = new THREE.Vector3())).set(1, 0, 0).applyQuaternion(q);
    const u = (this._bu || (this._bu = new THREE.Vector3())).set(0, 1, 0).applyQuaternion(q);
    const r = (this._br || (this._br = new THREE.Vector3())).set(0, 0, 1).applyQuaternion(q);
    const fl = Math.hypot(f.x, f.z) || 1;
    P.fhx = f.x / fl;
    P.fhz = f.z / fl;
    P.vx = this.vel.x;
    P.vz = this.vel.z;
    // where the prop (or jet nozzle) is
    const jet = sp.drive === 'jet';
    const nlx = jet ? -0.5 * sp.L - 0.3 : -0.5 * sp.L - (sp.propX ?? 0.7);
    const nly = jet ? -0.18 : sp.propY ?? -0.62;
    T.nozzle.x = this.pos.x + f.x * nlx + u.x * nly;
    T.nozzle.y = this.pos.y + f.y * nlx + u.y * nly;
    T.nozzle.z = this.pos.z + f.z * nlx + u.z * nly;
    T.waterAtNozzle = surf(T.nozzle.x, T.nozzle.z);
    const bp = Array.isArray(s.bp) && s.bp.length === 3 && s.bp.every((v) => Number.isFinite(v)) ? s.bp : null;
    const pw = clamp(s.pw || 0, 0, 1);
    T.power = bp ? clamp(bp[0], 0, 1) : pw;
    T.pumpLoad = bp ? clamp(bp[1], 0, 1) : pw > 0.02 ? 1 : 0;
    T.nozzleDepth = bp ? clamp(bp[2], -2, 2) : T.waterAtNozzle - T.nozzle.y;
    const flying = !!s.a && !sp.bash;
    if (flying && !bp) T.nozzleDepth = -1;
    if (s.f & 1) T.power = 0;
    T.trimAngle = s.tr || 0;
    T.speed = speed;
    T.wet = flying ? 0 : 1;
    T.lope = this.model.lope ? this.model.lope.e : 0; // (a cammed motor's bark, for the cough at its jet)
    // the way the water leaves: aft, up with trim, swung with the wheel
    const tr = T.trimAngle, de = (s.st || 0) * (sp.steerMax || 0.4);
    const jlx = -Math.cos(tr) * Math.cos(de), jly = Math.sin(tr), jlz = Math.cos(tr) * Math.sin(de);
    T.jetDir.x = jlx * f.x + jly * u.x + jlz * r.x;
    T.jetDir.y = jlx * f.y + jly * u.y + jlz * r.y;
    T.jetDir.z = jlx * f.z + jly * u.z + jlz * r.z;
    fx.updateBoat(dt, P);
    if (sp.bash) {
      // their tinny up on its stern: the same water as off your own
      const o = this._bo || (this._bo = {});
      const rl = Math.hypot(r.x, r.z);
      if (u.y > 0 && rl > 0.25) {
        P.fhx = r.z / rl;
        P.fhz = -r.x / rl;
      }
      o.px = this.pos.x; o.py = this.pos.y; o.pz = this.pos.z;
      o.fx = f.x; o.fy = f.y; o.fz = f.z; o.uy = u.y;
      o.fhx = P.fhx; o.fhz = P.fhz;
      o.vx = P.vx; o.vz = P.vz;
      o.L = sp.L; o.B = sp.B;
      o.wy = surf(this.pos.x, this.pos.z);
      o.power = T.power * T.pumpLoad;
      bashSpray(g.spray, g.foam, this.bashSt || (this.bashSt = {}), dt, fx.density * (g.effects.density || 1), o);
    }
  }

  dispose(keepTag) {
    this.fx = null;
    if (!keepTag && this.jet) {
      this.jet.mesh.removeFromParent();
      this.wash.mesh.removeFromParent();
      this.jet.dispose();
      this.wash.dispose();
      this.jet = this.wash = null;
    }
    if (this.flair) {
      this.flair.dispose();
      this.flair = null;
    }
    if (this.model) {
      this.group.remove(this.model.group);
      this.model.dispose();
      this.model = null;
    }
    if (this.rider) {
      this.group.remove(this.rider.group);
      this.rider.dispose();
      this.rider = null;
    }
    if (!keepTag) this.dropWalker();
    if (!keepTag) this.dropSurfer();
    if (!keepTag) this.dropBuddy();
    if (!keepTag) {
      this.tag.remove();
      this.group.removeFromParent();
      this.dropRig();
      this.dropParkedBoat();
      this.pbKey = '';
    }
  }
}

const _f = new THREE.Vector3();
function fxz(q) {
  _f.set(1, 0, 0).applyQuaternion(q);
  _f.y = 0;
  return _f.normalize();
}

export class Multiplayer {
  constructor(game) {
    this.game = game;
    this.status = 'connecting'; // connecting | offline | ready
    this.room = null;
    this.user = null;
    this.lobby = null;
    this.lobbyId = null;
    this.joining = false;
    this.remotes = new Map();
    this.clockOffset = 0; // ms added to Date.now() for the shared wave clock
    this.sendT = 0;
    this.sendHz = SEND_HZ;
    this.offlineWhy = 'none'; // none: no way online here · failed: could not connect
    this.trickI = 0;
    this.lastTrick = null;
    this.names = new Map();
    this.onChange = null;
    // the shared world (time, water, fun extras): see world.js
    this.world = cleanWorld(DEFAULT_WORLD, SEA_STATES.length);
    this.worldPack = null; // { j: settings JSON, g: admin signature }
    this.onWorld = null;
    this.adminKey = null;
    // chat: everyone online. Each rider carries their last few messages in
    // their presence; everyone shows the ones they have not seen yet.
    this.chatOut = [];
    this.chatId = Date.now() % 1e9; // ids keep rising across reloads
    this.chatSeen = new Map(); // peer -> newest message id shown
    this.chatTimes = [];
    this.onChat = null; // (name, text, kind)
    this.peersKnown = false;
    this.tagRoot = document.getElementById('tags');
    this.feedEl = document.getElementById('mpFeed');
    let nick = '';
    try {
      nick = kv.getItem('jetski-rider-nick') || '';
    } catch {
      /* ignore */
    }
    this.nick = cleanName(nick);
    this.init();
  }

  async init() {
    const q = new URLSearchParams(location.search);
    // ?fbemu=9000: the local Firebase emulator (testing only)
    const emu = q.get('fbemu');
    try {
      // (a pretend lobby, for the automated tests only)
      if (q.get('mpfake') && navigator.webdriver) this.room = makeFakeRoom();
      else if (emu) {
        const { makeFireRoom } = await import('./fireroom.js');
        const shared = await firebase();
        if (shared) this.room = await makeFireRoom(null, { shared });
      } else if (window.claude && typeof window.claude.use === 'function') {
        this.room = await window.claude.use('room');
        this.user = await window.claude.use('user').catch(() => null);
      }
    } catch {
      this.room = null;
    }
    // a server of our own only outside claude.ai (inside it, the page's own room
    // is the way): backend.js says which
    const useCloud = CLOUD && !window.claude;
    const useFire = !CLOUD && !!FIREBASE_CONFIG && !window.claude;
    if (!this.room && useCloud) {
      try {
        this.room = await makeCloudRoom();
      } catch (e) {
        console.warn('jetski online: could not start', e);
        this.room = null;
      }
    } else if (!this.room && useFire && !emu) {
      try {
        const { makeFireRoom } = await import('./fireroom.js');
        const shared = await firebase();
        if (shared) this.room = await makeFireRoom(FIREBASE_CONFIG, { shared });
      } catch (e) {
        console.warn('jetski online: Firebase did not start', e);
        this.room = null;
      }
    }
    this.transport = this.room ? this.room.transport || 'claude' : null;
    this.sendHz = (this.room && this.room.sendHz) || SEND_HZ;
    if (!this.room) {
      this.status = 'offline';
      this.offlineWhy = useFire || useCloud || emu ? 'failed' : 'none';
      this.changed();
      return;
    }
    if (!this.nick && this.user) {
      try {
        const n = await this.user.name();
        this.nick = cleanName(String(n || '').split(' ')[0]);
      } catch {
        /* ignore */
      }
    }
    if (!this.nick) this.nick = 'Rider ' + (100 + Math.floor(Math.random() * 900));
    this.room.onPeers(
      (ch) => {
        this.readWorld();
        this.readChat(ch);
        this.readGifts();
        this.readHelperActs();
        this.changed();
      },
      () => {
        this.status = 'offline';
        this.offlineWhy = 'failed';
        this.changed();
      }
    );
    this.room.presence({ lobby: null, n: this.nick }).catch(() => {});
    this._hpk = null;
    this.helperPresence();
    if (this.transport === 'firebase' || this.transport === 'cloudflare') {
      // ready once the server has actually connected; say so if it cannot
      // (e.g. a network that blocks it), and recover if it connects later
      this.status = 'connecting';
      const giveUp = setTimeout(() => {
        if (this.status === 'connecting') {
          this.status = 'offline';
          this.offlineWhy = 'failed';
          this.changed();
        }
      }, 12000);
      this.room.onConnection((on) => {
        if (on && this.status !== 'ready') {
          clearTimeout(giveUp);
          this.status = 'ready';
          this.changed();
          this.autoJoin();
        }
      });
    } else {
      this.status = 'ready';
      this.autoJoin();
    }
    this.changed();
  }

  changed() {
    if (this.onChange) this.onChange();
  }

  setNick(n) {
    if (this.nameLockedFor() > 0) return; // the admin set your name for now
    // a name the admin changed: you get the new one, and keep it a while
    const plain = plainName(n), nn = renamed(plain);
    if (plain && nn !== plain) return this.takeName(nn, plain);
    // a kept name (the admin's, or one dressed up as staff): only the admin's
    // own account, or an account that already had it (the server checks too)
    if (reservedName(cleanName(n)) && !this.mayUse(cleanName(n))) return 'kept';
    this.nick = cleanName(n) || this.nick;
    try {
      kv.setItem('jetski-rider-nick', this.nick);
    } catch {
      /* ignore */
    }
    if (this.room) this.room.presence({ n: this.nick }).catch(() => {});
  }

  mayUse(n) {
    const A = this.game.accounts;
    return !!(A && (A.admin || (A.savedNick && sameName(A.savedNick, n))));
  }

  profileName(by) {
    if (!by || !this.user) return '';
    if (this.names.has(by)) return this.names.get(by);
    this.names.set(by, '');
    this.user
      .profiles([by])
      .then((ps) => {
        const n = ps && ps[by] && ps[by].name;
        if (n) this.names.set(by, cleanName(n.split(' ')[0]));
      })
      .catch(() => {});
    return '';
  }

  // draw everyone else's jets for this frame's camera
  buildJets(camPos, camDir) {
    for (const r of this.remotes.values()) {
      if (!r.jet) continue;
      r.jet.build(camPos, camDir);
      r.wash.build(camPos, camDir);
    }
  }

  // Everyone starts in Lobby 1 (Lobby 2 if it is full), once, shortly after
  // connecting; leave it and you stay out.
  autoJoin() {
    // the player picks a lobby when they press RIDE (?autolobby=1: join
    // Lobby 1 by itself, as before)
    if (!new URLSearchParams(location.search).get('autolobby')) return;
    if (this.autoTried || this.lobbyId) return;
    this.autoTried = true;
    setTimeout(async () => {
      if (this.lobbyId || this.joining || this.status !== 'ready') return;
      for (const l of LOBBIES) if ((await this.joinLobby(l.id)) !== 'full') break;
    }, 1200);
  }

  // my own peer label (the same one everyone else sees)
  myId() {
    const ps = this.lobby ? this.lobby.peers() : [];
    const me = ps.find((p) => p.sameTab || p.isMe);
    return me ? me.peer : 'me';
  }

  // riders per lobby, from everyone's lobby-room presence
  counts() {
    const c = {};
    for (const l of LOBBIES) c[l.id] = 0;
    if (!this.room) return c;
    for (const p of this.room.peers()) {
      const id = p.presence && p.presence.lobby;
      if (typeof id === 'string' && id !== 'lobby' && roomMax(id)) c[id] = (c[id] || 0) + 1;
    }
    return c;
  }

  // does the server have a lobby for each map, and private lobbies? (one
  // from before the map screen only has the numbered lobbies)
  mapsMode() {
    return !!(this.room && this.room.serverV && this.room.serverV() >= 2);
  }

  // Riders on each map right now (in a lobby there), and everyone online:
  // { at: { bay: 3, ... }, total }. A public map lobby's name says its map;
  // a private one's riders say which map they are on.
  mapCounts() {
    const at = {};
    let total = 0;
    if (!this.room) return { at, total };
    for (const p of this.room.peers()) {
      total++;
      const pr = p.presence || {};
      if (typeof pr.lobby !== 'string' || !pr.lobby) continue;
      const m = roomMap(pr.lobby) || (typeof pr.mp === 'string' && MAP_IDS.includes(pr.mp) ? pr.mp : '');
      if (m) at[m] = (at[m] || 0) + 1;
    }
    return { at, total };
  }

  // what to call the lobby I am in: 'Palm Bay', 'Palm Bay 2', 'a private lobby', 'Lobby 3'
  lobbyTitle(id = this.lobbyId) {
    if (!id) return '';
    const map = roomMap(id);
    if (map) {
      const n = mapRooms(map).indexOf(id) + 1;
      return this.game.mapTitleOf(map) + (n > 1 ? ' ' + n : '');
    }
    if (isPrivate(id)) return 'a private lobby';
    // (the numbered lobbies. On a server from before the map lobbies, 1 and 2
    // stand in for the map's lobby and 3 to 5 for a private one)
    const old = LOBBIES.find((l) => l.id === id);
    if (!old) return 'a lobby';
    if (this.mapsMode()) return old.name;
    return old.max > 8 ? this.game.mapTitleOf(this.game.mapId) : 'a private lobby';
  }

  // is this lobby one only mates with the link find? (the numbered small ones stand in for it on an old server)
  isPrivate(id = this.lobbyId) {
    return !!id && (isPrivate(id) || (!this.mapsMode() && lobbyMax(id) <= 8));
  }

  // PLAY on the map screen: into this map's own lobby (the busiest one with
  // room, so riders end up together), or how === 'private': a lobby of my
  // own that only mates with the invite link find. On a server from before
  // maps had lobbies it is the numbered ones: 1 and 2 for everyone (riders on
  // other maps are in there too, but you only see the ones on yours), 3 to 5
  // for mates. Answers 'ok', 'full', 'kicked', 'offline' or 'error'.
  async joinMap(map, how) {
    if (!this.room || this.status !== 'ready') return 'offline';
    const c = this.counts();
    const maps = this.mapsMode();
    let tries;
    if (how === 'private') {
      if (this.isPrivate()) return 'ok';
      tries = maps ? ['p-' + newCode()] : LOBBIES.filter((l) => l.max <= 8).map((l) => l.id).sort((a, b) => (c[a] || 0) - (c[b] || 0));
    } else {
      const all = maps ? mapRooms(map) : LOBBIES.filter((l) => l.max > 8).map((l) => l.id);
      if (all.includes(this.lobbyId)) return 'ok';
      tries = all.filter((id) => (c[id] || 0) < lobbyMax(id)).sort((a, b) => (c[b] || 0) - (c[a] || 0));
      if (!tries.length) return 'full';
    }
    let r = 'full';
    for (const id of tries) {
      r = (await this.joinLobby(id)) || 'error';
      if (r !== 'full') break;
    }
    return r;
  }

  // kicked by the admin: out of the lobbies for ten minutes
  kickedFor() {
    let until = 0;
    try {
      until = parseInt(kv.getItem('jetski-kick') || '0', 10) || 0;
    } catch {
      /* ignore */
    }
    return Math.max(0, until - Date.now());
  }

  async joinLobby(id) {
    if (!this.room || this.joining || this.lobbyId === id) return;
    if (this.kickedFor() > 0) return 'kicked';
    const c = this.counts();
    if (c[id] >= lobbyMax(id)) return 'full';
    this.joining = true;
    this.changed();
    let full = false;
    try {
      await this.leaveLobby(true);
      const room = await this.room.join(id);
      this.lobby = room;
      this.lobbyId = id;
      step('lobby');
      this.unsub = room.onPeers((ch) => this.onPeers(ch), () => this.leaveLobby());
      // (which map I am on rides along, so the map screen can count a private lobby's riders too)
      this.room.presence({ lobby: id, mp: this.game.mapId || null }).catch(() => {});
      this.sendT = 0;
    } catch (e) {
      this.lobby = null;
      this.lobbyId = null;
      full = !!e && e.message === 'full'; // (our server counts for itself)
    }
    this.joining = false;
    this.changed();
    return this.lobbyId ? 'ok' : full ? 'full' : 'error';
  }

  async leaveLobby(quiet) {
    if (this.unsub) this.unsub();
    this.unsub = null;
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    const room = this.lobby;
    this.lobby = null;
    this.lobbyId = null;
    this.clockOffset = 0;
    if (room) await room.leave().catch(() => {});
    if (this.room) this.room.presence({ lobby: null, mp: null }).catch(() => {});
    if (!quiet) this.changed();
  }

  onPeers(ch) {
    for (const p of ch.left) {
      const r = this.remotes.get(p.peer);
      if (r) {
        r.dispose();
        this.remotes.delete(p.peer);
      }
    }
    for (const list of [ch.joined, ch.updated]) {
      for (const p of list) {
        if (p.sameTab || p.kind !== 'viewer') continue;
        let r = this.remotes.get(p.peer);
        if (!r) {
          if (this.remotes.size >= lobbyMax(this.lobbyId) - 1) continue;
          r = new Remote(this, p.peer);
          this.remotes.set(p.peer, r);
        }
        r.push(p);
      }
    }
    this.syncClock();
    this.changed();
  }

  // ms added to Date.now() for the shared clock that the waves, the sky and
  // the weather run on. On our own server it is the server's clock, the same
  // for every rider whoever is in the lobby, so somebody joining or leaving
  // never moves it (it used to follow whichever rider had the lowest label:
  // a newcomer with a lower one handed everybody a new clock, and the sets
  // and the sky jumped under riders already on a wave).
  get clockOffset() {
    const sk = this.room && this.room.clockSkew ? this.room.clockSkew() : null;
    return sk === null ? this.hostOffset : sk;
  }
  set clockOffset(ms) {
    this.hostOffset = ms;
  }

  // Without a server clock (the other ways online): the rider with the lowest
  // peer label keeps the wave clock; everyone else lines their surf up with
  // it so the same waves break for everybody.
  syncClock() {
    if (!this.lobby) return;
    if (this.room && this.room.clockSkew && this.room.clockSkew() !== null) return;
    const peers = this.lobby.peers();
    if (!peers.length) return;
    let host = null;
    for (const p of peers) if (p.kind === 'viewer' && (!host || p.peer < host.peer)) host = p;
    if (!host || host.sameTab) {
      this.isHost = true;
      return;
    }
    this.isHost = false;
    const t = host.presence && host.presence.t;
    if (!Number.isFinite(t)) return;
    const est = t - host.updatedAt + 40; // ~latency
    if (!this.clockSet || Math.abs(est - this.clockOffset) > 1500) {
      this.clockOffset = est;
      this.clockSet = true;
    } else this.clockOffset += (est - this.clockOffset) * 0.08;
  }

  // the shared clock in seconds (does not wrap)
  worldClock() {
    return (Date.now() + this.clockOffset) / 1000;
  }

  // Send a chat line to everyone online. Returns why not, if it was not sent.
  // the admin muted this rider (by their label this visit, or their name)
  isMuted(peer, name) {
    const now = Date.now() + this.clockOffset;
    return (this.world.mute || []).some((m) => m.u > now && ((peer && m.p === peer) || (name && m.n === name)));
  }

  sendChat(text) {
    const t = cleanChat(text);
    if (!t) return 'empty';
    if (!this.room || this.status !== 'ready') return 'offline';
    if (this.isMuted(this.generalId(), this.nick)) return 'muted';
    const now = Date.now();
    this.chatTimes = this.chatTimes.filter((x) => now - x < 10000);
    if (this.chatTimes.length >= 5 || (this.chatTimes.length && now - this.chatTimes[this.chatTimes.length - 1] < 900)) return 'slow';
    this.chatTimes.push(now);
    this.chatOut.push({ i: ++this.chatId, m: t });
    while (this.chatOut.length > 3) this.chatOut.shift();
    this.room.presence({ chat: this.chatOut.slice() }).catch(() => {});
    if (this.onChat) this.onChat(this.nick, t, 'me', false, this.game.legendCount ? this.game.legendCount() : 0);
    return null;
  }

  // New lines from everyone else (and who came and went).
  readChat(ch) {
    if (!this.onChat) return;
    const first = !this.peersKnown;
    this.peersKnown = true;
    for (const p of ch.peers || []) {
      if (p.sameTab || p.isMe) continue;
      const pr = p.presence || {};
      const name = cleanName(pr.n) || this.profileName(p.by) || 'Rider';
      const list = Array.isArray(pr.chat) && !this.isMuted(p.peer, name) ? pr.chat.slice(-3) : [];
      const seen = this.chatSeen.get(p.peer);
      let top = seen === undefined ? -1 : seen;
      for (const c of list) {
        if (!c || !Number.isFinite(c.i) || typeof c.m !== 'string') continue;
        // on first sight of a rider, what they said before you arrived is old news
        if (seen !== undefined && c.i > seen) this.onChat(name, cleanChat(c.m), 'them', !!p.staff, Number.isInteger(pr.lg) ? clamp(pr.lg, 0, 99) : 0);
        if (c.i > top) top = c.i;
      }
      this.chatSeen.set(p.peer, top);
    }
    if (!first) {
      for (const p of ch.joined || []) if (!p.sameTab && !p.isMe) this.onChat(cleanName(p.presence && p.presence.n) || 'A rider', 'is online', 'sys');
      for (const p of ch.left || []) if (!p.sameTab && !p.isMe) {
        this.onChat(cleanName(p.presence && p.presence.n) || 'A rider', 'left', 'sys');
        this.chatSeen.delete(p.peer);
      }
    }
  }

  // Adopt the newest admin-signed world settings anyone online is carrying.
  readWorld() {
    if (!this.room) return;
    let best = null;
    let bestV = this.world.v;
    for (const p of this.room.peers()) {
      const w = p.presence && p.presence.ws;
      if (!w || typeof w.j !== 'string' || typeof w.g !== 'string' || w.j.length > 3000) continue;
      let o;
      try {
        o = JSON.parse(w.j);
      } catch {
        continue;
      }
      if (o && Number.isFinite(o.v) && o.v > bestV) {
        best = { pack: { j: w.j, g: w.g }, o };
        bestV = o.v;
      }
    }
    if (!best || this.checking === best.pack.g) return;
    this.checking = best.pack.g;
    verify(best.pack.j, best.pack.g).then((ok) => {
      this.checking = null;
      if (ok && best.o.v > this.world.v) this.adoptWorld(best.pack, best.o);
    });
  }

  adoptWorld(pack, o) {
    this.world = cleanWorld(o, SEA_STATES.length);
    this.worldPack = pack;
    setRenames(this.world.rn);
    this.applyMyRename();
    this.helperPresence();
    // pass it on, so it holds after the admin has gone
    if (this.room) this.room.presence({ ws: pack }).catch(() => {});
    if (this.onWorld) this.onWorld(this.world);
  }

  // ---------------------------------------------------------------- helpers
  // (see helpers.js) My account's key on this device: show its fingerprint
  // so the admin can pick me, and the key itself while I am a helper.
  setHelperKey(k) {
    this.hkey = k;
    this.helperPresence();
  }

  // am I a helper right now? { banner: allowed } or null
  helperMe() {
    const k = this.hkey;
    if (!k) return null;
    const e = (this.world.hp || []).find((h) => h[0] === k.f);
    return e ? { banner: e[1] === 1 } : null;
  }

  helperPresence() {
    if (!this.room) return;
    const k = this.hkey;
    const me = this.helperMe();
    const key = (k ? k.f : '') + (me ? '+' : '');
    if (this._hpk === key) return;
    this._hpk = key;
    this.room.presence({ hf: k ? k.f : null, hk: me ? { x: k.x, y: k.y } : null }).catch(() => {});
  }

  // seconds until I can use this power again (0 = now)
  helperWait(kind) {
    let at = 0;
    try {
      at = parseInt(kv.getItem('jetski-help-' + kind) || '0', 10) || 0;
    } catch {
      /* ignore */
    }
    return Math.max(0, Math.ceil((at + HELPER_COOLDOWN - Date.now()) / 1000));
  }

  // Use a helper power: 'banner' ({ m }) or 'huge' ({ set }). Signed with my
  // key and carried in my presence for a minute. 'ok', or why not.
  async helperAct(kind, data = {}) {
    const me = this.helperMe();
    if (!me || !this.room) return 'not';
    if (kind === 'banner' && !me.banner) return 'off';
    if (this.helperWait(kind) > 0) return 'wait';
    const o = { k: kind, t: Date.now() + this.clockOffset, i: Math.random().toString(36).slice(2, 10) };
    if (kind === 'banner') {
      o.m = cleanWords(String(data.m || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').trim()).slice(0, HELPER_BANNER_MAX);
      if (!o.m) return 'empty';
    } else if (kind === 'huge') {
      if (!Number.isInteger(data.set)) return 'not';
      o.set = data.set;
    } else return 'not';
    const j = JSON.stringify(o);
    const g = await signAct(this.hkey.priv, j);
    const k = this.hkey;
    let sent = await this.room.presence({ ha: { j, g }, hk: { x: k.x, y: k.y } }).then(() => true, () => false);
    // (no room left in my presence: drop my last chat lines and try again)
    if (!sent) sent = await this.room.presence({ chat: [], ha: { j, g }, hk: { x: k.x, y: k.y } }).then(() => true, () => false);
    if (!sent) return 'fail';
    try {
      kv.setItem('jetski-help-' + kind, String(Date.now()));
    } catch {
      /* ignore */
    }
    clearTimeout(this.haT);
    this.haT = setTimeout(() => this.room && this.room.presence({ ha: null }).catch(() => {}), ACT_KEEP);
    this.takeHelperAct(o, this.nick, k.f);
    return 'ok';
  }

  // everyone else's helper actions: only from a key on the admin's list,
  // only fresh, only once, and never one the admin has undone
  readHelperActs() {
    if (!this.room) return;
    const seen = this.actsSeen || (this.actsSeen = new Set());
    for (const p of this.room.peers()) {
      if (p.sameTab || p.isMe) continue;
      const pr = p.presence || {};
      const a = pr.ha, hk = pr.hk;
      if (!a || !hk || typeof a.j !== 'string' || typeof a.g !== 'string' || a.j.length > 300) continue;
      if (seen.has(a.g)) continue;
      seen.add(a.g);
      if (seen.size > 200) seen.clear();
      let o;
      try {
        o = JSON.parse(a.j);
      } catch {
        continue;
      }
      if (!o || typeof o.i !== 'string' || !Number.isFinite(o.t) || Math.abs(Date.now() + this.clockOffset - o.t) > 90000) continue;
      const name = cleanName(pr.n) || 'Helper';
      fingerprint(hk.x, hk.y).then(async (f) => {
        const e = (this.world.hp || []).find((h) => h[0] === f);
        if (!e || (o.k === 'banner' && e[1] !== 1)) return;
        if (!(await verifyAct(hk.x, hk.y, a.j, a.g))) return;
        // (and not too often, whatever their game says)
        const last = this.actLast || (this.actLast = new Map());
        const lk = f + o.k;
        if (Date.now() - (last.get(lk) || -1e12) < HELPER_COOLDOWN * 0.9) return;
        last.set(lk, Date.now());
        this.takeHelperAct(o, name, f);
      });
    }
  }

  takeHelperAct(o, name, f) {
    if ((this.world.hx || []).includes(o.i)) return;
    const act = { k: o.k, m: typeof o.m === 'string' ? cleanWords(o.m).slice(0, HELPER_BANNER_MAX) : '', set: Number.isInteger(o.set) ? o.set : null, i: o.i, name, f, t: Date.now() };
    const log = this.helperLog || (this.helperLog = []);
    log.unshift(act);
    if (log.length > 30) log.pop();
    if (this.onHelperAct) this.onHelperAct(act);
  }

  // for the admin: everyone online who is signed in (and so can be a helper)
  onlineAccounts() {
    if (!this.room) return [];
    return this.room
      .peers()
      .filter((p) => !p.sameTab && !p.isMe && p.presence && typeof p.presence.hf === 'string' && /^[A-Za-z0-9_-]{8,16}$/.test(p.presence.hf))
      .map((p) => ({ peer: p.peer, name: cleanName(p.presence.n) || 'Rider', f: p.presence.hf }));
  }

  // ---------------------------------------------------------------- gifts
  // The admin can give cash to one rider online. The gift rides in the
  // admin's presence, signed with the admin key like the world settings, and
  // names the rider by their label for this visit; only that rider's game
  // takes it, once. Nobody else can fake one.
  generalId() {
    const ps = this.room ? this.room.peers() : [];
    const me = ps.find((p) => p.sameTab) || ps.find((p) => p.isMe);
    return me ? me.peer : null;
  }

  // everyone online right now (all lobbies and maps), for the admin's list
  online() {
    if (!this.room) return [];
    return this.room
      .peers()
      .filter((p) => !p.sameTab && !p.isMe && p.kind === 'viewer')
      .map((p) => ({ peer: p.peer, name: cleanName(p.presence && p.presence.n) || 'Rider', lobby: (p.presence && p.presence.lobby) || null }));
  }

  async sendGift(peer, amount) {
    // negative takes cash away
    const a = Math.max(-1000000, Math.min(1000000, Math.round(amount)));
    if (!a) return false;
    return this.sendSigned({ to: peer, a });
  }

  // Admin only: other signed commands for one rider, on the same channel:
  // 'trial' (a wrap to try for 2 minutes), 'xp' (give XP), 'kick'
  async sendCmd(peer, k, extra = {}) {
    return this.sendSigned({ to: peer, k, ...extra });
  }

  // sign it and put it in my presence; false if it could not go out (then
  // it is taken back out, so it does not block the next one)
  async sendSigned(o) {
    if (!this.adminKey || !this.room || !o.to) return false;
    const j = JSON.stringify({ ...o, i: Math.random().toString(36).slice(2, 9), t: Date.now() + this.clockOffset });
    if (j.length > 300) return false;
    const g = await sign(this.adminKey, j);
    const sent = this.room.presence({ gf: { j, g } }).then(() => true, () => false);
    // Firebase answers once the server has it; offline it waits, so do not hang the button
    const ok = await Promise.race([sent, new Promise((r) => setTimeout(() => r(true), 6000))]);
    if (!ok) this.room.presence({ gf: null }).catch(() => {});
    return ok;
  }

  // ---------------------------------------------------------- check rider
  // The admin asks one rider's game how it got its money (a signed 'check'
  // like the other commands); the game answers in its presence for a
  // minute and a half. checkRider() sends the question, checkAnswer() reads
  // the answer once it is there (null until then).
  async checkRider(peer) {
    const q = Math.random().toString(36).slice(2, 10);
    this.checkQ = { peer, q, t: Date.now(), res: null };
    const ok = await this.sendCmd(peer, 'check', { q });
    return ok ? q : null;
  }

  checkAnswer(q) {
    const c = this.checkQ;
    if (!c || c.q !== q || !this.room) return null;
    if (c.res) return c.res;
    const p = this.room.peers().find((x) => x.peer === c.peer);
    const ck = p && p.presence && p.presence.ck;
    if (!ck || ck.q !== q || typeof ck.r !== 'string' || ck.r.length > 700) return null;
    try {
      const r = JSON.parse(ck.r);
      if (r && typeof r === 'object') c.res = r;
    } catch {
      /* not an answer */
    }
    return c.res;
  }

  // my answer to the admin's question
  async answerCheck(q, report) {
    if (!this.room) return;
    const r = JSON.stringify(report);
    if (r.length > 700) return;
    let sent = await this.room.presence({ ck: { q, r } }).then(() => true, () => false);
    // no room left in my presence: drop my last chat lines and try again
    if (!sent) sent = await this.room.presence({ chat: [], ck: { q, r } }).then(() => true, () => false);
    clearTimeout(this.ckT);
    this.ckT = setTimeout(() => this.room && this.room.presence({ ck: null }).catch(() => {}), 90000);
  }

  // The admin renamed me: my name stays as they set it for a week (or until
  // they undo it). Kept as { f: old name, n: new name, u: until, at: when }.
  nameLock() {
    try {
      const v = kv.getItem('jetski-namelock');
      if (!v) return null;
      if (/^\d+$/.test(v)) return { f: '', n: '', u: parseInt(v, 10), at: 0 }; // older saves
      const o = JSON.parse(v);
      return o && Number.isFinite(o.u) ? o : null;
    } catch {
      return null;
    }
  }

  nameLockedFor() {
    const l = this.nameLock();
    return l ? Math.max(0, l.u - Date.now()) : 0;
  }

  setNameLock(f, n, ms) {
    try {
      if (!ms) kv.removeItem('jetski-namelock');
      else kv.setItem('jetski-namelock', JSON.stringify({ f, n, u: Date.now() + ms, at: Date.now() + this.clockOffset }));
    } catch {
      /* ignore */
    }
  }

  // take a name the admin gave me
  takeName(n, from) {
    this.setNameLock(from || this.nick, n, 7 * 86400000);
    this.nick = n;
    try {
      kv.setItem('jetski-rider-nick', n);
    } catch {
      /* ignore */
    }
    if (this.room) this.room.presence({ n }).catch(() => {});
    if (this.onRenamed) this.onRenamed(n);
  }

  // after new world settings: did the admin rename the name I am using (or
  // undo my rename)?
  applyMyRename() {
    const lock = this.nameLock();
    if (lock && lock.f && this.worldPack && this.world.v > lock.at && !this.world.rn.some((r) => sameName(r.f, lock.f) || sameName(r.f, lock.n))) {
      this.setNameLock('', '', 0); // undone: free to pick a name again
    }
    if (!this.nick) return;
    const n = renamed(this.nick);
    if (n && n !== this.nick) this.takeName(n, this.nick);
  }

  // Admin only: rename a name, for everyone, from now on (online or not,
  // on the leaderboards too). It lives in the signed world settings; this
  // device remembers the list and puts it back after everyone has gone.
  async renameName(from, to) {
    if (!this.adminKey) return false;
    const f = plainName(from), n = plainName(to);
    if (!f || !n || sameName(f, n)) return false;
    let list = (this.world.rn || []).filter((r) => !sameName(r.f, f) && !sameName(r.f, n));
    list = list.map((r) => (sameName(r.n, f) ? { f: r.f, n } : r)); // A to B, then B to C: A goes to C
    list.push({ f, n });
    list = list.slice(-12);
    this.saveRenames(list);
    return this.setWorld({ rn: list });
  }

  async unrename(from) {
    if (!this.adminKey) return false;
    const list = (this.world.rn || []).filter((r) => !sameName(r.f, from));
    this.saveRenames(list);
    return this.setWorld({ rn: list });
  }

  saveRenames(list) {
    try {
      kv.setItem('jetski-renames', JSON.stringify(list));
    } catch {
      /* ignore */
    }
  }

  // (admin, a little after unlocking) put back any renames the world lost
  restoreRenames() {
    if (!this.adminKey) return;
    let mine = [];
    try {
      mine = JSON.parse(kv.getItem('jetski-renames') || '[]');
    } catch {
      mine = [];
    }
    if (!Array.isArray(mine) || !mine.length) return;
    const have = this.world.rn || [];
    const missing = mine.filter((r) => r && r.f && r.n && !have.some((h) => sameName(h.f, r.f)));
    if (missing.length) this.setWorld({ rn: [...have, ...missing].slice(-12) });
  }

  async sendKick(peer, minutes = 10) {
    return this.sendSigned({ to: peer, k: 'kick', m: Math.max(1, Math.min(10080, Math.round(minutes))) });
  }

  // Admin only: put a rider's save back to a new one
  async sendWipe(peer) {
    return this.sendSigned({ to: peer, k: 'wipe' });
  }

  // Admin only: mute (or unmute) a rider's chat for everyone
  async setMute(peer, name, minutes) {
    const now = Date.now() + this.clockOffset;
    const keep = (this.world.mute || []).filter((m) => m.u > now && m.p !== peer && m.n !== name);
    if (minutes > 0) keep.push({ p: peer, n: String(name || '').slice(0, 16), u: now + minutes * 60000 });
    return this.setWorld({ mute: keep.slice(-20) });
  }

  // Anyone: report a rider to the admin. It rides in your presence (the
  // admin's game lists it live) and is kept in the database for the admin.
  report(peer, name, why) {
    if (!this.room || this.status !== 'ready') return 'offline';
    const now = Date.now();
    if (now - (this.reportT || 0) < 60000) return 'slow';
    this.reportT = now;
    const r = { w: String(peer || '').slice(0, 40), n: cleanName(name), y: String(why || 'other').slice(0, 12), t: now, i: Math.random().toString(36).slice(2, 9) };
    this.room.presence({ rp: r }).catch(() => {});
    if (this.onReportOut) this.onReportOut({ ...r, by: this.nick });
    return null;
  }

  // Anyone: send the admin an idea for the game (rides in your presence; the
  // game also keeps it in the database)
  idea(text) {
    if (!this.room || this.status !== 'ready') return 'offline';
    const m = cleanChat(text).slice(0, 200);
    if (m.length < 3) return 'short';
    const now = Date.now();
    if (now - (this.ideaT || 0) < 120000) return 'slow';
    this.ideaT = now;
    const r = { m, t: now, i: Math.random().toString(36).slice(2, 9) };
    this.room.presence({ id: r }).catch(() => {});
    if (this.onIdeaOut) this.onIdeaOut({ ...r, by: this.nick });
    return null;
  }

  // (admin) ideas in everyone's presence, newest first
  ideas() {
    if (!this.room) return [];
    const out = [];
    for (const p of this.room.peers()) {
      const r = p.presence && p.presence.id;
      if (!r || typeof r.m !== 'string' || !Number.isFinite(r.t) || Date.now() - r.t > 6 * 3600000) continue;
      out.push({ by: cleanName(p.presence.n) || 'Rider', m: cleanChat(r.m).slice(0, 200), t: r.t });
    }
    return out.sort((a, b) => b.t - a.t).slice(0, 30);
  }

  // (admin) reports in everyone's presence, newest first
  reports() {
    if (!this.room) return [];
    const out = [];
    for (const p of this.room.peers()) {
      const r = p.presence && p.presence.rp;
      if (!r || typeof r.n !== 'string' || !Number.isFinite(r.t) || Date.now() - r.t > 3600000) continue;
      out.push({ by: cleanName(p.presence.n) || 'Rider', who: cleanName(r.n), why: String(r.y || '').slice(0, 12), t: r.t, w: typeof r.w === 'string' ? r.w : '' });
    }
    return out.sort((a, b) => b.t - a.t).slice(0, 20);
  }

  readGifts() {
    if (!this.room || !this.onGift) return;
    const me = this.generalId();
    if (!me) return;
    const seen = this.giftsSeen || (this.giftsSeen = new Set());
    for (const p of this.room.peers()) {
      const gf = p.presence && p.presence.gf;
      if (!gf || typeof gf.j !== 'string' || typeof gf.g !== 'string' || gf.j.length > 300 || seen.has(gf.g)) continue;
      let o;
      try {
        o = JSON.parse(gf.j);
      } catch {
        continue;
      }
      seen.add(gf.g);
      if (!o || o.to !== me || Math.abs(Date.now() + this.clockOffset - o.t) > 600000) continue;
      if (o.k === 'trial' || o.k === 'xp' || o.k === 'rename') {
        verify(gf.j, gf.g).then((ok) => {
          if (!ok) return;
          if (o.k === 'trial' && typeof o.w === 'string' && this.onTrial) this.onTrial(o.w);
          if (o.k === 'xp' && Number.isFinite(o.a) && o.a > 0 && this.onXpGift) this.onXpGift(Math.min(1000000, Math.round(o.a)), gf);
          if (o.k === 'rename' && typeof o.n === 'string') {
            const n = plainName(o.n);
            if (n) this.takeName(n, this.nick);
          }
        });
        continue;
      }
      if (o.k === 'check') {
        if (typeof o.q !== 'string' || o.q.length > 12) continue;
        verify(gf.j, gf.g).then((ok) => {
          if (ok && this.onCheck) this.onCheck(o.q);
        });
        continue;
      }
      if (o.k === 'kick') {
        // (for 10 minutes, or as long as the admin picked: up to a week)
        const mins = Number.isFinite(o.m) ? Math.max(1, Math.min(10080, Math.round(o.m))) : 10;
        verify(gf.j, gf.g).then((ok) => {
          if (!ok) return;
          try {
            kv.setItem('jetski-kick', String(Date.now() + mins * 60000));
          } catch {
            /* ignore */
          }
          this.leaveLobby();
          if (this.onKick) this.onKick(mins);
        });
        continue;
      }
      // the admin resets a cheater's save (cash, skis, boats, everything)
      if (o.k === 'wipe') {
        verify(gf.j, gf.g).then((ok) => {
          if (ok && this.onWipe) this.onWipe();
        });
        continue;
      }
      if (!Number.isFinite(o.a) || !o.a || Math.abs(o.a) > 1000000) continue;
      verify(gf.j, gf.g).then((ok) => {
        if (ok && this.onGift) this.onGift(Math.round(o.a), gf);
      });
    }
  }

  // Admin only: change the world for everyone (and for you, offline).
  async setWorld(changes) {
    if (!this.adminKey) return false;
    // build on any change still being signed, so quick clicks all count
    const base = this.nextWorld || this.world;
    const w = { ...base, ...changes, fun: { ...base.fun, ...(changes.fun || {}) } };
    w.v = Math.max(base.v + 1, Math.round(this.worldClock() * 1000));
    // keep it small enough to ride in presence: old mutes go, then the
    // oldest renames, then the end of a long banner
    const now = Date.now() + this.clockOffset;
    w.mute = (w.mute || []).filter((m) => m.u > now);
    w.rn = (w.rn || []).slice(-12);
    w.hp = (w.hp || []).slice(0, 6);
    w.hx = (w.hx || []).slice(-8);
    let j = JSON.stringify(w);
    while (JSON.stringify(j).length > WS_MAX) {
      if (w.hx.length > 2) w.hx = w.hx.slice(1);
      else if (w.mute.length) w.mute = w.mute.slice(1);
      else if (w.rn.length > 4) w.rn = w.rn.slice(1);
      else if (w.banner && w.banner.m.length > 40) w.banner = { ...w.banner, m: w.banner.m.slice(0, -20) };
      else break;
      j = JSON.stringify(w);
    }
    this.nextWorld = w;
    const g = await sign(this.adminKey, j);
    if (w.v > this.world.v) this.adoptWorld({ j, g }, w);
    if (this.nextWorld === w) this.nextWorld = null;
    return true;
  }

  worldTime() {
    return (((Date.now() + this.clockOffset) / 1000) % 3600 + 3600) % 3600;
  }

  noteTrick(label, pts) {
    this.trickI++;
    this.lastTrick = { i: this.trickI, l: String(label).slice(0, 28), p: pts | 0 };
  }

  feed(name, label, pts) {
    if (!this.feedEl) return;
    const el = document.createElement('div');
    el.className = 'feed-line';
    const b = document.createElement('b');
    b.textContent = name;
    el.append(b, document.createTextNode(' ' + label + ' +' + pts.toLocaleString()));
    this.feedEl.prepend(el);
    while (this.feedEl.children.length > 4) this.feedEl.lastChild.remove();
    setTimeout(() => el.remove(), 5000);
  }

  // what everyone else needs to draw me
  send(dt) {
    if (!this.lobby) return;
    const g = this.game;
    const idle = g.state !== 'ride';
    this.sendT -= dt;
    if (this.sendT > 0) return;
    // a full lobby sends a little less often each, so the total traffic
    // (everyone hears everyone) stays reasonable
    const n = this.remotes.size + 1;
    const crowd = n > 24 ? 0.38 : n > 16 ? 0.46 : n > 10 ? 0.6 : n > 5 ? 0.8 : 1;
    this.sendT = idle ? 0.5 : 1 / (this.sendHz * crowd);
    // (a boat with a mate at the wheel: the two of them, as often as allowed,
    // so it answers the wheel)
    if (!idle && ((g.aboard && g.aboard.driving) || (g.crew && g.crew.driving))) this.sendT = Math.min(this.sendT, 1 / 16);
    const p = g.phys;
    const T = p.tele;
    const st = {
      n: this.nick,
      k: g.spec.id,
      c: g.cwIndex[g.spec.id] || 0,
      p: [r2(p.px), r2(p.py), r2(p.pz)],
      q: [r4(p.qx), r4(p.qy), r4(p.qz), r4(p.qw)],
      u: [r2(p.vx + g.crew.moved(0)), r2(p.vy), r2(p.vz + g.crew.moved(1))],
      st: r2(p.ctrl.steer),
      tr: r4(T.trimAngle || 0),
      pw: r2(T.power * T.pumpLoad),
      ln: r2(p.ctrl.lean),
      li: r2(p.leanIn || 0),
      sm: r2(T.superman || T.sman || 0),
      jo: r2(g.effects.jetOut || 0),
      jw: r2(g.effects.washAmt || 0),
      tu: r2(T.tuck || 0),
      rx: g.spec.rooster || 1,
      m: g.mapId,
      lv: g.career.data.lv,
      pr: g.career.data.pr,
      cs: g.lookEq ? g.lookEq() : g.career.data.eq,
      ch: packChar(g.career.data.char),
      cr: g.crown || 0,
      lg: g.legendCount ? g.legendCount() : 0,
      a: T.airborne ? 1 : 0,
      w: g.wipe.on ? 1 : 0,
      f: T.reverse > 0.05 ? 1 : 0,
      sc: g.tricks.score | 0,
      t: Date.now() + this.clockOffset,
    };
    // a boat: engine power, how hard the prop bites and how deep it runs
    // (what everyone else needs to draw its rooster tail and standing blast)
    if (g.spec.boat) st.bp = [r2(T.power || 0), r2(T.pumpLoad || 0), r2(T.nozzleDepth || 0)];
    // a dirt bike: hands off, a whip, which way it's flipping (the Superman
    // and the tuck go as a ski's do)
    if (g.isBike) {
      st.nh = r2(T.nohand || 0);
      st.wh = r2(T.whip || 0);
      st.fl = T.flip || 0;
      st.ro = r2(g.carFx ? g.carFx.roostAmt : 0);
      // (0 when there's none of them: it clears the last one sent)
      const sl = (T.slideK || 0) > 0.05 ? r2((T.slideK || 0) * (T.slideDir || 1)) : 0;
      st.tv = (T.sgrab || 0) > 0.02 || (T.lazy || 0) > 0.02 || Math.abs(T.nac || 0) > 0.02 || (T.whipBig || 0) > 0.02 || sl ? [r2(T.sgrab || 0), r2(T.lazy || 0), r2(T.nac || 0), r2(T.whipBig || 0), sl] : 0;
    }
    // a ski: its rooster tail exactly as I see it (presence merges: null
    // clears it when the jet stops)
    const J = g.effects.tailNet;
    st.jt = !idle && !g.spec.boat && !g.isCar && J && J.on && performance.now() - J.t < 400 ? packTail(J, p) : null;
    // (a style being tried on in the garage, tryon.js: the craft drives about
    // for my own camera only; everyone else keeps seeing it parked where it was)
    const park = g.preview && g.preview.on && g.preview.on.speed ? g.preview.on : null;
    if (park) {
      st.p = [r2(park.x), r2(park.y), r2(park.z)];
      st.q = park.q.map(r4);
      st.u = [0, 0, 0];
      st.st = st.pw = st.jo = st.jw = 0;
      if (st.bp) st.bp = [0, 0, st.bp[2]];
    }
    // a 4WD: how far each wheel is up or down, the steering, the brake lights
    // and what it's driving on (for the dust)
    if (g.isCar && T.wheels) {
      st.wd = T.wheels.map((w) => r2(w.d));
      st.sa = r2(T.steerAngle || 0);
      st.sf = T.surface || 'track';
      if (T.brakeLight) st.f |= 2;
    }
    // (presence merges: always sent, null clears it)
    st.tn = g.isCar && g.spec.tune ? tuneLook(g.spec.tune) : null;
    // a trailer (on the car, or left at the ramp) and the 4WD parked on it
    st.tw = g.trailer ? g.trailer.look(g.trailerFor, g.trailerCwI) : null;
    st.pk = g.parked ? g.parkedLook() : null;
    // and the boat left on the water while they drive the 4WD
    st.pb = g.parkedBoat ? g.parkedBoatLook() : null;
    // out walking: where, which way, how fast, walking / swimming / in the air
    st.wk = g.walker ? g.walker.pack() : null;
    // ...and aboard a mate's boat: whose, and where on its deck
    st.wb = g.walker && g.aboard && g.aboard.on ? g.aboard.pack() : null;
    // boat crew, all under one name (presence merges: null clears it). At a
    // mate's wheel: what my hands and feet are doing (d); asking for it (q).
    // My boat: who may drive it (w), who I've put off it (k)
    const bc = {};
    if (st.wb && g.aboard.driving && g.aboard.dv) bc.d = g.aboard.dv;
    // (and where my copy of their boat is, for theirs to follow: helm.js)
    if (bc.d && g.helm.on) bc.s = g.helm.pack();
    if (st.wb && g.aboard.ask > 0) bc.q = 1;
    if (g.crew) g.crew.pack(bc);
    st.bc = bc.d || bc.q || bc.w || bc.k ? bc : null;
    // surfing: on the board (and whose tow rope they're on)
    st.sf = g.surf && g.surf.on ? g.surf.pack() : null;
    st.tp = g.surf && g.surf.on ? g.surf.towPeer() : null;
    // and the tow buddy's ski out there with them
    st.sb = g.surf && g.surf.on ? g.surf.packBuddy() : null;
    // anchored (and where the anchor is), rafted up (and to whom) or beached
    // (presence merges, so these are always sent: null clears a key)
    const mo = g.mooring ? g.mooring.code() : 0;
    st.mo = mo;
    st.ma = mo === 1 ? [r2(g.mooring.anchor.x), r2(g.mooring.anchor.z), r2(g.mooring.anchor.depth)] : null;
    st.rp = mo === 2 ? g.mooring.peer : null;
    if (this.lastTrick) st.tk = this.lastTrick;
    // racing: waiting in the race circle, or how far round the course I am
    // (always sent: null clears them, or I'd still be in the circle, or the
    // race, on everyone else's game after I'd gone)
    st.rq = g.raceQ || g.raceQClosed || null;
    st.rr = g.raceRun || null;
    // an MX race: waiting in the race box (or just lined up from it), or how
    // far round I am
    const R = g.mxRace;
    st.mq = R ? R.q || R.closed || null : null;
    st.mr = R && R.run ? R.run : null;
    // (the rooster tail is the one thing that can go: if all of it would not
    // fit, everyone else works the tail out from the rest, as before)
    if (st.jt && JSON.stringify(st).length > 1040) st.jt = null;
    this.lobby.presence(st).catch(() => {});
  }

  update(dt, camPos) {
    if (!this.lobby) return;
    this.send(dt);
    const now = performance.now() / 1000;
    // Shadows only for the two nearest riders; spray budget shrinks with
    // more riders around so a full lobby stays smooth.
    const list = [...this.remotes.values()];
    for (const r of list) r._d = r.state ? Math.hypot(r.state.p[0] - camPos.x, r.state.p[2] - camPos.z) : 1e9;
    list.sort((a, b) => a._d - b._d);
    const budget = clamp(1.6 / Math.max(1, list.length), list.length > 16 ? 0.12 : 0.25, 0.8) * (this.game.effects.density || 1);
    list.forEach((r, i) => {
      r.setShadow(i < 2 && r._d < 45);
      r.update(dt, now, camPos, budget);
    });
    // (anyone standing on somebody's boat goes where that boat was just put)
    let me = null;
    for (const r of list) if (r.wbOn) r.rideAlong(me ?? (me = this.myId()), dt);
    this.collide();
  }

  // skis bump off each other (each rider resolves their own side)
  collide() {
    const p = this.game.phys;
    for (const r of this.remotes.values()) {
      if (!r.group.visible || (r.state && r.state.w)) continue;
      const dx = p.px - r.pos.x;
      const dz = p.pz - r.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.3 || d < 1e-3 || Math.abs(p.py - r.pos.y) > 1.5) continue;
      const nx = dx / d;
      const nz = dz / d;
      const push = (2.3 - d) * 0.6;
      p.px += nx * push;
      p.pz += nz * push;
      const rv = (p.vx - r.vel.x) * nx + (p.vz - r.vel.z) * nz;
      if (rv < 0) {
        p.vx -= nx * rv * 1.3;
        p.vz -= nz * rv * 1.3;
        const s = clamp(-rv / 10, 0.15, 1);
        this.game.audio.slap(s);
        this.game.input.rumble(0.5 * s + 0.2, 0.6 * s, 160);
      }
    }
  }

  // project name tags over the riders
  tags(camera) {
    if (!this.remotes.size) return;
    camera.updateMatrixWorld();
    const v = new THREE.Vector3();
    const w = innerWidth;
    const h = innerHeight;
    for (const r of this.remotes.values()) {
      if (!r.group.visible || this.game.state !== 'ride') {
        r.tag.hidden = true;
        continue;
      }
      if (r.sfOn && r.sf) v.set(r.sf.x, r.sf.y, r.sf.z);
      else v.copy(r.wkOn && r.walker ? r.wkPos : r.pos);
      v.y += 2.1;
      const d = v.distanceTo(camera.position);
      v.project(camera);
      if (v.z > 1 || d > 700) {
        r.tag.hidden = true;
        continue;
      }
      r.tag.hidden = false;
      r.tag.style.transform = `translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%, -100%)`;
      // name, level, their tag colour (and how it moves), a crown if they are
      // top 3 this week and the LEGEND title (a craft taken all the way up its mastery)
      const key = r.name + '|' + r.lv + '|' + r.pr + '|' + r.tagColor + '|' + r.tagFx + '|' + r.cr + '|' + r.staff + '|' + r.lg;
      if (r.tagKey !== key) {
        r.tagKey = key;
        r.tagName.textContent = r.name;
        r.tagName.style.color = r.tagColor || '';
        // (an animated name tag: style.css)
        if (r.tagFx) r.tagName.dataset.fx = r.tagFx;
        else delete r.tagName.dataset.fx;
        if (!r.tagLv) {
          r.tagLv = document.createElement('em');
          r.tag.insertBefore(r.tagLv, r.tagName);
        }
        r.tagLv.textContent = r.lv ? (r.pr ? '★' + r.pr + ' ' : '') + 'LV ' + r.lv : '';
        if (r.cr && !r.tagCrown) {
          r.tagCrown = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          r.tagCrown.setAttribute('viewBox', '0 0 24 18');
          r.tagCrown.setAttribute('class', 'crown');
          r.tagCrown.innerHTML = '<path d="M2 16 L4 5 L9 10 L12 2 L15 10 L20 5 L22 16 Z" stroke="#04121a" stroke-width="1.2"/>';
          r.tag.insertBefore(r.tagCrown, r.tag.firstChild);
        }
        // the ADMIN badge: only for the account the server checked
        if (r.staff && !r.tagAdm) {
          r.tagAdm = document.createElement('i');
          r.tagAdm.className = 'adm';
          r.tagAdm.textContent = 'ADMIN';
          r.tag.insertBefore(r.tagAdm, r.tagName);
        }
        if (r.tagAdm) r.tagAdm.hidden = !r.staff;
        if (r.lg && !r.tagTtl) {
          r.tagTtl = document.createElement('i');
          r.tagTtl.className = 'ttl';
          r.tag.insertBefore(r.tagTtl, r.tagName);
        }
        if (r.tagTtl) {
          r.tagTtl.hidden = !r.lg;
          r.tagTtl.textContent = legendTitle(r.lg);
        }
        if (r.tagCrown) {
          r.tagCrown.style.display = r.cr ? '' : 'none';
          r.tagCrown.style.fill = ['', '#ffd54a', '#d9e2e8', '#e0a36a'][r.cr] || '';
        }
      }
      const dt = d > 60 ? Math.round(d) + ' m' : '';
      if (r.tagDist.textContent !== dt) r.tagDist.textContent = dt;
      r.tag.style.opacity = String(1 - smoothstep(300, 700, d) * 0.6);
    }
  }

  // leaderboard rows for the HUD: me plus everyone here, best first
  board() {
    const rows = [{ name: this.nick, who: this.nick, where: '', score: this.game.tricks.score | 0, me: true }];
    for (const r of this.remotes.values()) {
      const m = r.state ? r.state.m || 'bay' : this.game.mapId;
      const where = m !== this.game.mapId ? mapById(m).name.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ') : '';
      rows.push({ name: r.name + (where ? ' · ' + where : ''), who: r.name, where, score: r.score, me: false });
    }
    rows.sort((a, b) => b.score - a.score);
    return rows;
  }
}
