// Lost cargo: a ship has lost part of its deck cargo (or, on the Turquoise
// Coast, a truck has shed its load along the 4WD tracks). Barrels and crates
// are scattered about, sometimes with a gold case among them. Ride (or drive)
// through them to pick them up; clear the lot for a salvage bonus, and a new
// spill turns up somewhere else a little later. The mini map shows where.

import * as THREE from 'three';

export const CARGO = {
  barrel: { name: 'Barrel', pay: 120 },
  crate: { name: 'Crate', pay: 250 },
  gold: { name: 'Gold case', pay: 1500 },
};
export const CLEAR_PAY = 500;
const N = 9;

const rnd = (a, b) => a + Math.random() * (b - a);

let glintTex = null;
function glint() {
  if (!glintTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,236,170,0.65)');
    r.addColorStop(1, 'rgba(255,220,120,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    glintTex = new THREE.CanvasTexture(c);
  }
  return glintTex;
}

function build(kind) {
  const g = new THREE.Group();
  let m;
  if (kind === 'barrel') {
    const col = [0xe0531f, 0x2f6fd8, 0x2a9b52][Math.floor(Math.random() * 3)];
    m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.3 }));
    m.rotation.z = Math.PI / 2;
    const ring = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.4, metalness: 0.6 });
    for (const x of [-0.3, 0.3]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.03, 6, 20), ring);
      r.rotation.y = Math.PI / 2;
      r.position.x = x;
      g.add(r);
    }
  } else if (kind === 'crate') {
    m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.9), new THREE.MeshStandardMaterial({ color: 0xa47a4a, roughness: 0.85 }));
    const slat = new THREE.MeshStandardMaterial({ color: 0x7c5734, roughness: 0.9 });
    for (const y of [-0.3, 0.3]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 0.94), slat);
      s.position.y = y;
      g.add(s);
    }
  } else {
    m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.32, 0.55), new THREE.MeshStandardMaterial({ color: 0xffc531, roughness: 0.22, metalness: 1, emissive: 0x5a3c00, emissiveIntensity: 0.6 }));
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5 }));
    h.position.y = 0.16;
    g.add(h);
  }
  g.add(m);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint(), color: kind === 'gold' ? 0xffd040 : 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.setScalar(kind === 'gold' ? 3.2 : 2.2);
  sp.position.y = 1.1;
  g.add(sp);
  g.userData.glint = sp;
  return g;
}

export class Salvage {
  // map; world, waves, scene; clear(x, z): metres of open water; on
  constructor({ map, world, waves, scene, clear, on }) {
    this.map = map;
    this.world = world;
    this.waves = waves;
    this.scene = scene;
    this.clearAt = clear;
    this.on = !!on;
    this.items = [];
    this.spill = null;
    this.t = 0;
    this.nextAt = 4;
    this.s = {};
    this.onEvent = () => {};
  }

  dropAll() {
    for (const it of this.items) {
      it.g.removeFromParent();
      it.g.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    this.items = [];
    this.spill = null;
  }

  // a new spill for this kind of craft, a fair way from p
  place(kind, p) {
    this.dropAll();
    const pts = [];
    if (kind === 'water') {
      let c = null;
      for (let k = 0; k < 300 && !c; k++) {
        const a = Math.random() * Math.PI * 2, R = rnd(350, 1100);
        const x = p.px + Math.cos(a) * R, z = p.pz + Math.sin(a) * R;
        if (this.clearAt(x, z) > 50) c = { x, z };
      }
      if (!c) return false;
      this.go = null;
      for (let k = 0; k < 400 && pts.length < N; k++) {
        const a = Math.random() * Math.PI * 2, R = Math.sqrt(Math.random()) * 150;
        const x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R;
        if (this.clearAt(x, z) < 10) continue;
        if (pts.some((q) => Math.hypot(q.x - x, q.z - z) < 14)) continue;
        pts.push({ x, z });
      }
    } else {
      // along the 4WD tracks: dropped off the back of a truck
      const L = this.map.coast, t = L && L.loop;
      if (!t) return false;
      const len = t.ss[t.n - 1];
      let s0 = null;
      for (let k = 0; k < 60 && s0 === null; k++) {
        const s = rnd(200, len - 200);
        const q = L.trackPoint(t, s);
        const d = Math.hypot(q.x - p.px, q.z - p.pz);
        if (d > 250 && d < 1100) s0 = s;
      }
      if (s0 === null) s0 = rnd(200, len - 200);
      const b = L.trackPoint(t, Math.max(5, s0 - 230));
      this.go = { x: b.x, z: b.z, yaw: b.yaw };
      for (let k = 0; k < 80 && pts.length < N; k++) {
        const s = s0 + rnd(-150, 150);
        const q = L.trackPoint(t, Math.max(5, Math.min(len - 5, s)));
        const off = rnd(-4, 4);
        const x = q.x + q.rx * off, z = q.z + q.rz * off;
        if (this.world.depthAt(x, z) > -0.3) continue;
        if (pts.some((o) => Math.hypot(o.x - x, o.z - z) < 12)) continue;
        pts.push({ x, z });
      }
    }
    if (pts.length < 4) return false;
    const gold = Math.random() < 0.4 ? Math.floor(Math.random() * pts.length) : -1;
    this.items = pts.map((q, i) => {
      const kindI = i === gold ? 'gold' : Math.random() < 0.6 ? 'barrel' : 'crate';
      const g = build(kindI);
      g.rotation.y = Math.random() * Math.PI * 2;
      g.position.set(q.x, kind === 'water' ? 0 : this.world.groundAt(q.x, q.z) + 0.45, q.z);
      this.scene.add(g);
      return { x: q.x, z: q.z, kind: kindI, g, ph: Math.random() * 6, got: false };
    });
    let cx = 0, cz = 0;
    for (const q of pts) (cx += q.x), (cz += q.z);
    this.spill = { kind, x: cx / pts.length, z: cz / pts.length, n: pts.length, left: pts.length, at: this.t, hinted: false };
    this.onEvent('spill', { spill: this.spill });
    return true;
  }

  get left() {
    return this.spill ? this.spill.left : 0;
  }

  // dt, time; p: your physics; spec; riding; isCar
  // quiet: you're racing, so don't speak up about it yet
  update(dt, time, p, spec, riding, isCar, quiet = false) {
    if (!this.on) return;
    this.t += dt;
    const kind = isCar ? 'land' : 'water';
    if (kind === 'land' && !this.map.coast) {
      if (this.spill) this.dropAll();
      this.nextAt = this.t + 4;
      return;
    }
    const S = this.spill;
    // nothing out there (or it's for the other kind of craft): a new one soon
    if (!S || S.kind !== kind) {
      if (S && S.kind !== kind) {
        this.dropAll();
        this.nextAt = Math.min(this.nextAt, this.t + 10);
      }
      if (this.t > this.nextAt && !this.place(kind, p)) this.nextAt = this.t + 15;
      return;
    }
    const d = Math.hypot(S.x - p.px, S.z - p.pz);
    if (!S.hinted && d < 220 && riding && !quiet) {
      S.hinted = true;
      this.onEvent('near', { spill: S });
    }
    // long ignored and far away: it drifts off, and another turns up
    if (this.t - S.at > 420 && d > 1400) {
      this.dropAll();
      this.nextAt = this.t + 5;
      return;
    }
    const R = isCar ? 3.6 : 2.6 + (spec.B || 1) * 0.5;
    const near = d < 400;
    for (const it of this.items) {
      if (it.got) continue;
      const g = it.g;
      if (near || g.visible) {
        if (S.kind === 'water') {
          const w = this.waves.sample(it.x, it.z, time, this.s);
          g.position.y = w.h + (it.kind === 'crate' ? 0.05 : 0.12);
          g.rotation.x = Math.sin(time * 1.3 + it.ph) * 0.12;
          g.rotation.z = Math.cos(time * 1.1 + it.ph) * 0.12;
        }
        const sp = g.userData.glint;
        sp.material.opacity = 0.45 + 0.4 * Math.max(0, Math.sin(time * 4 + it.ph * 3));
      }
      if (!riding) continue;
      const dx = it.x - p.px, dz = it.z - p.pz;
      if (dx * dx + dz * dz > R * R) continue;
      if (Math.abs(p.py - g.position.y) > 3.2) continue;
      it.got = true;
      g.visible = false;
      S.left--;
      this.onEvent('item', { item: it, left: S.left, n: S.n });
      if (S.left <= 0) {
        this.onEvent('clear', { spill: S });
        this.dropAll();
        this.nextAt = this.t + 40;
        return;
      }
    }
    // (the middle of what's left, for the mini map)
    let cx = 0, cz = 0, n = 0;
    for (const it of this.items) if (!it.got) (cx += it.x), (cz += it.z), n++;
    if (n) (S.x = cx / n), (S.z = cz / n);
  }

  // where a teleport to the spill puts you: a little way off, facing it
  goSpot() {
    const S = this.spill;
    if (!S) return null;
    if (S.kind === 'land') return this.go;
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      for (const R of [170, 220, 280]) {
        const x = S.x + Math.cos(a) * R, z = S.z + Math.sin(a) * R;
        const c = this.clearAt(x, z);
        if (c > 25 && (!best || c > best.c)) best = { x, z, c };
      }
      if (best && best.c > 60) break;
    }
    if (!best) return null;
    return { x: best.x, z: best.z, yaw: Math.atan2(-(S.z - best.z), S.x - best.x) };
  }

  // what's left out there is worth (before the map's bonus)
  worth() {
    let n = 0;
    for (const it of this.items) if (!it.got) n += CARGO[it.kind].pay;
    return n;
  }

  mark() {
    const S = this.spill;
    return S ? { x: S.x, z: S.z, c: '#ff8a3d', label: 'CARGO' } : null;
  }

  // every cargo item still out there (for the mini map dots when close)
  dots() {
    return this.items.filter((it) => !it.got);
  }
}
