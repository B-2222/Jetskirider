// Light graphics only: the small parts of things a long way off are left
// out. A cleat, a seat or a nav light that would cover two or three dots of
// the screen costs a slow computer as much to send to the graphics chip as
// the hull it sits on, and a bay of boats and a lobby of riders is hundreds
// of them. Nothing is ever left out on the full graphics.
//
// A part left out has its layers switched off, so whatever shows and hides
// things for its own reasons is not fought over. (The only other thing that
// uses layers is ULTRA, ultra.js, which adds two of its own to solid things
// and never runs with the light graphics: quality.js takes it off first.)

const BIG = 12; // metres: anything this size is a landmark, and stays
const AGAIN = 1.3; // (shown again a little nearer than it was dropped: no flicker)

export class FarDetail {
  constructor(scene) {
    this.scene = scene;
    this.px = 0; // parts under this many dots across are left out (0: off)
    this.parts = [];
    this.seen = new WeakMap();
    this.gen = 0;
    this.scanT = 0;
    this.out = 0; // how many are left out just now
  }

  // px: 0 puts everything back
  set(px) {
    if (px === this.px) return;
    this.px = px;
    this.scanT = 0;
    if (px) return;
    for (const p of this.parts) p.out = false;
    this.parts.length = 0;
    this.out = 0;
    // (and any copy made of a part while it was left out)
    this.scene.traverse((o) => {
      if (o.layers.mask === 0) o.layers.mask = 1;
    });
  }

  // every ordinary mesh in the scene, and how big it is. Not the sea, the sky
  // or anything else drawn wherever you look (their sizes mean nothing), and
  // not the ones drawn many at a time.
  scan() {
    const gen = ++this.gen, was = this.parts, now = [];
    this.scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || o.frustumCulled === false) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes.position) return;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const r = geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (!(r > 0) || r > BIG) return;
      let p = this.seen.get(o);
      if (!p) this.seen.set(o, (p = { o, r2: 0, c: null, out: o.layers.mask === 0, gen: 0 }));
      p.r2 = r * r;
      p.c = geo.boundingSphere.center;
      p.gen = gen;
      now.push(p);
    });
    // (gone from the scene, or grown: back to drawn, for when it returns)
    for (const p of was) {
      if (p.gen !== gen && p.out) {
        p.out = false;
        p.o.layers.mask = 1;
      }
    }
    this.parts = now;
  }

  // height: of the picture in dots; before the frame is drawn
  update(dt, camera, height) {
    if (!this.px) return;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 2;
      this.scan();
    }
    // a part r metres across, d metres off, covers r / d * height / tan(half
    // the field of view) dots
    const k = (this.px * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    const k2 = k * k, back2 = k2 / (AGAIN * AGAIN);
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14];
    let n = 0;
    for (const p of this.parts) {
      const m = p.o.matrixWorld.elements, c = p.c;
      const x = m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12] - cx;
      const y = m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13] - cy;
      const z = m[2] * c.x + m[6] * c.y + m[10] * c.z + m[14] - cz;
      const d2 = x * x + y * y + z * z;
      const out = p.r2 < (p.out ? k2 : back2) * d2;
      if (out !== p.out) {
        p.out = out;
        p.o.layers.mask = out ? 0 : 1;
      }
      if (out) n++;
    }
    this.out = n;
  }
}
