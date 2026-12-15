// Beaching, anchoring and rafting up, for jet skis and boats. The rider
// stays aboard the whole time.
//   K at walking pace in the water: drop the anchor (or, next to someone
//     who is anchored, raft up alongside them). K again, or the gas, to go.
//   Run up onto the sand slowly and you're beached: hold S to push off.
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const SEGS = 10;

export class Mooring {
  constructor(game) {
    this.g = game;
    this.state = null; // 'anchor' | 'raft' | null
    this.anchor = { x: 0, z: 0, rode: 6, depth: 2 };
    this.peer = null;
    this.peerName = '';
    this.side = 1;
    this.beached = false;
    this.beachT = 0;
    this.offT = 0;
    this.toldBeach = false;
    this.chipText = '';
    this.lines = new Map(); // key -> THREE.Line (mine is 'me')
    this.mat = new THREE.MeshStandardMaterial({ color: 0xb8a77e, roughness: 0.9 });
    this.pts = Array.from({ length: SEGS + 1 }, () => new THREE.Vector3());
  }

  // a code for what everyone else needs to know: 1 anchored, 2 rafted, 3 beached
  code() {
    return this.state === 'anchor' ? 1 : this.state === 'raft' ? 2 : this.beached ? 3 : 0;
  }

  // the breeze this map's boats swing to (m/s² on a hull at anchor)
  breeze() {
    const b = this.g.map && this.g.map.breeze;
    return b ? { x: b[0], z: b[1] } : { x: 0.045, z: -0.06 };
  }

  clear(quiet) {
    const p = this.g.phys;
    if (p) {
      p.moor = null;
      p.shove = null;
    }
    const was = this.state;
    this.state = null;
    this.peer = null;
    this.beached = false;
    this.beachT = this.offT = 0;
    if (!quiet && was === 'anchor') this.g.showHint('Anchor up', 1.6);
    if (!quiet && was === 'raft') this.g.showHint('Cast off', 1.6);
  }

  bow(p, spec, out) {
    const bl = spec.L * 0.47;
    out.x = p.px + p.fhx * bl;
    out.z = p.pz + p.fhz * bl;
    return out;
  }

  // K: drop or pull up the anchor, raft up or cast off
  toggle() {
    const g = this.g;
    if (g.isCar) return;
    if (this.state) return this.clear();
    const p = g.phys, T = p.tele, spec = g.spec;
    if (this.beached) return g.showHint('You\'re on the sand. Hold <kbd>S</kbd> to push off.', 2.4);
    if (T.speed > 2.6) return g.showHint('Slow right down to drop the anchor', 2);
    if (T.wet < 0.15) return g.showHint('Get back in the water first', 2);
    // someone anchored close by: raft up with them instead
    const r = this.raftCandidate();
    if (r) {
      this.state = 'raft';
      this.peer = r.peer;
      this.peerName = r.name || 'them';
      const hx = r._hx || (r._hx = new THREE.Vector3());
      hx.set(1, 0, 0).applyQuaternion(r.quat);
      const rx = -hx.z, rz = hx.x;
      this.side = (p.px - r.pos.x) * rx + (p.pz - r.pos.z) * rz >= 0 ? 1 : -1;
      g.showHint('Rafted up with <b>' + this.peerName + '</b>. <kbd>K</kbd> or gas to cast off.', 3);
      return;
    }
    const b = this.bow(p, spec, {});
    const depth = g.world.depthAt(b.x, b.z);
    if (depth < 0.35) return g.showHint('Too shallow to anchor. Run it up on the sand to beach it.', 2.4);
    if (depth > 45) return g.showHint('Too deep to anchor here. Find shallower water.', 2.2);
    // the anchor drops just ahead of the bow; the rode is about twice the depth
    this.anchor.x = b.x + p.fhx * 1.2;
    this.anchor.z = b.z + p.fhz * 1.2;
    this.anchor.depth = depth;
    this.anchor.rode = clamp(Math.sqrt(Math.max(0, (depth * 2 + 3) ** 2 - depth * depth)), 3, 24);
    this.state = 'anchor';
    g.showHint('Anchor down in ' + depth.toFixed(1) + ' m. <kbd>K</kbd> or gas to pull it up.', 2.6);
  }

  raftCandidate() {
    const g = this.g, mp = g.mp, p = g.phys, spec = g.spec;
    if (!mp || !mp.remotes) return null;
    let best = null, bd = 1e9;
    for (const r of mp.remotes.values()) {
      const s = r.state;
      if (!s || !r.group.visible || !r.spec || r.spec.car || (s.mo !== 1 && s.mo !== 2)) continue;
      if (s.mo === 2 && s.rp === mp.myId()) continue; // already tied to me
      const d = Math.hypot(r.pos.x - p.px, r.pos.z - p.pz);
      const reach = (spec.B + (r.spec.B || 1.2)) / 2 + 6;
      if (d < reach && d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }

  // every frame, before the physics steps
  update(dt, riding) {
    const g = this.g, p = g.phys, spec = g.spec, T = p.tele;
    if (g.isCar || !p || p.moor === undefined) {
      if (this.state || this.beached) this.clear(true);
      this.drawLines();
      return;
    }
    // the gas takes you off the anchor (or casts off); so does a wipeout
    if (this.state && riding && p.ctrl.throttle > 0.5) this.clear();
    if (this.state && g.wipe && g.wipe.on) this.clear(true);
    if (this.state === 'anchor') {
      const a = this.anchor, b = this.breeze();
      p.moor = { kind: 'anchor', x: a.x, z: a.z, rode: a.rode, wx: b.x, wz: b.z };
      // dragged a long way off (a teleport, a respawn): the anchor came too
      if (Math.hypot(p.px - a.x, p.pz - a.z) > a.rode + spec.L + 25) this.clear(true);
    } else if (this.state === 'raft') {
      const r = g.mp && g.mp.remotes.get(this.peer);
      const s = r && r.state;
      if (!r || !r.group.visible || !s || (s.mo !== 1 && s.mo !== 2) || Math.hypot(r.pos.x - p.px, r.pos.z - p.pz) > 30) {
        const who = this.peerName;
        this.clear(true);
        g.showHint('<b>' + who + '</b> cast off', 2);
      } else {
        const hx = r._hx || (r._hx = new THREE.Vector3());
        hx.set(1, 0, 0).applyQuaternion(r.quat);
        const fl = Math.hypot(hx.x, hx.z) || 1;
        const fx = hx.x / fl, fz = hx.z / fl;
        const rx = -fz, rz = fx;
        const gap = (spec.B + (r.spec.B || 1.2)) / 2 + 0.45; // a fender's width apart
        const along = (spec.L - (r.spec.L || 3)) / 2; // sterns about level
        p.moor = {
          kind: 'raft',
          x: r.pos.x + rx * gap * this.side + fx * along,
          z: r.pos.z + rz * gap * this.side + fz * along,
          yaw: Math.atan2(-fz, fx),
          vx: r.vel.x,
          vz: r.vel.z,
        };
      }
    } else p.moor = null;

    // beached: resting on the sand, barely moving
    const onSand = T.ground > 0.04 && T.speed < 1.4;
    if (!this.beached) {
      this.beachT = onSand && !this.state ? this.beachT + dt : 0;
      if (this.beachT > 0.7) {
        this.beached = true;
        this.offT = 0;
        if (!this.toldBeach) {
          this.toldBeach = true;
          g.showHint('Beached. Hold <kbd>S</kbd> to push off.', 3);
        }
      }
    } else {
      this.offT = T.ground < 0.02 ? this.offT + dt : 0;
      if (this.offT > 0.5) this.beached = false;
    }
    // pushing off: a shove astern while the hull is on the sand
    // (hard enough to beat the sand's grip, easing off once it slides)
    if (this.beached && riding && p.ctrl.brake > 0.4) {
      const k = 10 * clamp(2.4 - T.speed, 0, 1);
      p.shove = p.shove || { x: 0, z: 0 };
      p.shove.x = -p.fhx * k;
      p.shove.z = -p.fhz * k;
    } else p.shove = null;
    this.drawLines();
    this.updateChip();
  }

  updateChip() {
    const el = this.g.ui && this.g.ui.moorChip;
    if (!el) return;
    const txt = this.state === 'anchor' ? 'ANCHORED' : this.state === 'raft' ? 'RAFTED UP · ' + this.peerName.toUpperCase() : this.beached ? 'BEACHED' : '';
    const ph = this.g.mobile && !this.g.input.usingGamepad;
    const sub = this.state ? (ph ? 'GAS to go' : 'K to go') : this.beached ? (ph ? 'hold BRAKE to push off' : 'hold S to push off') : '';
    if (txt === this.chipText) return;
    this.chipText = txt;
    el.hidden = !txt;
    el.innerHTML = txt ? '<span class="moor-icon"></span><b>' + txt + '</b><small>' + sub + '</small>' : '';
  }

  // the anchor rodes: mine, and anyone else's who is anchored near me
  drawLines() {
    const g = this.g, seen = new Set();
    const p = g.phys;
    if (this.state === 'anchor' && p && !g.isCar) {
      const up = p._lineUp || (p._lineUp = new THREE.Vector3());
      const q = new THREE.Quaternion(p.qx, p.qy, p.qz, p.qw);
      up.set(g.spec.L * 0.5 + 0.03, g.spec.boat ? 0.75 : 0.14, 0).applyQuaternion(q);
      this.setLine('me', p.px + up.x, p.py + up.y, p.pz + up.z, p.fhx, p.fhz, this.anchor.x, this.anchor.z, this.anchor.depth, this.anchor.rode);
      seen.add('me');
    }
    const mp = g.mp;
    if (mp && mp.remotes) {
      let n = 0;
      for (const r of mp.remotes.values()) {
        const s = r.state;
        if (!s || s.mo !== 1 || !Array.isArray(s.ma) || !r.group.visible || !r.spec || n > 8) continue;
        if (Math.hypot(r.pos.x - g.camera.position.x, r.pos.z - g.camera.position.z) > 260) continue;
        const v = r._lineV || (r._lineV = new THREE.Vector3());
        v.set((r.spec.L || 3) * 0.5 + 0.03, r.spec.boat ? 0.75 : 0.14, 0).applyQuaternion(r.quat);
        const key = 'r' + r.peer;
        const dep = clamp(+s.ma[2] || 2, 0.3, 45), hl = Math.hypot(v.x, v.z) || 1;
        this.setLine(key, r.pos.x + v.x, r.pos.y + v.y, r.pos.z + v.z, v.x / hl, v.z / hl, +s.ma[0] || 0, +s.ma[1] || 0, dep, dep * 2 + 3);
        seen.add(key);
        n++;
      }
    }
    for (const [k, l] of this.lines) {
      if (!seen.has(k)) {
        l.visible = false;
        if (k !== 'me') {
          l.parent && l.parent.remove(l);
          l.geometry.dispose();
          this.lines.delete(k);
        }
      }
    }
  }

  // a rope over the bow roller and down into the water: hanging slack just
  // ahead of the bow, or streaming off toward the anchor once it comes tight
  setLine(key, bx, by, bz, hx, hz, ax, az, depth, rode) {
    let l = this.lines.get(key);
    if (!l) {
      l = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
      l.frustumCulled = false;
      this.g.scene.add(l);
      this.lines.set(key, l);
    }
    l.visible = true;
    const dx = ax - bx, dz = az - bz;
    const d = Math.hypot(dx, dz) || 1;
    const w = clamp((d - rode * 0.5) / (rode * 0.5), 0, 1);
    let ux = hx * (1 - w) + (dx / d) * w, uz = hz * (1 - w) + (dz / d) * w;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const water = this.g.world.levelAt ? this.g.world.levelAt(bx, bz) : 0;
    const run = 0.7 + w * (1.6 + depth * 0.4);
    const ex = bx + ux * run, ez = bz + uz * run, ey = water - Math.min(depth, 2.5);
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      const sag = Math.sin(t * Math.PI) * 0.25;
      this.pts[i].set(bx + (ex - bx) * t, by + (ey - by) * t * t - sag, bz + (ez - bz) * t);
    }
    // a rope, not a hairline: a thin tube along the curve
    l.geometry.dispose();
    l.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(this.pts), SEGS, 0.034, 5, false);
  }
}
