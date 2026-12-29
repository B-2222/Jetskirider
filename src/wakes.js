// Boat wakes: the V of crests trailing a moving boat, the bulge at its bow,
// the trough along its hull and the churned white water of its prop wash.
//
// A wake is left on the water, it does not swing round with the boat: each
// boat carries a trail of the points its bow has passed (TRAIL of them,
// newest first, with how far behind the bow each one is). A point on the
// water is measured from that path: how far behind the bow (d) and how far
// out to the side (b). The arms sit out at B/2 + d * tan(half angle), so on a
// turn the V bends behind the boat and the old part stays where it was made,
// still spreading out and fading as it ages.
//
// The same shape is worked out here (for the physics: you can jump them) and
// in the water shader (WAKE_GLSL, so you see exactly what you hit).
//
// Each slot: { tr (Float32Array TRAIL * 3: x, z, d), hx, hz (heading), v,
// L, B, A (crest height), lam (crest spacing), tanT (how wide the V opens),
// len (how long it lasts), foam, self (your own boat: drawn, no physics) }.

export const WAKE_MAX = 6; // slots the water shader draws (the nearest)
export const TRAIL = 10; // points along each wake's path

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function makeSlot() {
  return { tr: new Float32Array(TRAIL * 3), hx: 1, hz: 0, v: 0, L: 5, B: 2, A: 0, lam: 5, tanT: 0.3, len: 100, foam: 0.8, self: false, cx: 0, cz: 0, r2: 0 };
}

// after filling a slot's trail: the circle it all fits in (to skip it fast)
export function prepareSlot(s) {
  const tr = s.tr;
  let cx = 0, cz = 0;
  for (let k = 0; k < TRAIL; k++) {
    cx += tr[k * 3];
    cz += tr[k * 3 + 1];
  }
  cx /= TRAIL;
  cz /= TRAIL;
  let r = 0;
  for (let k = 0; k < TRAIL; k++) r = Math.max(r, Math.hypot(tr[k * 3] - cx, tr[k * 3 + 1] - cz));
  const dEnd = tr[(TRAIL - 1) * 3 + 2];
  r += s.B + 3 * s.lam + Math.min(dEnd, s.len) * s.tanT + s.L + 4;
  s.cx = cx;
  s.cz = cz;
  s.r2 = r * r;
  return s;
}

// a straight-line trail (the boat has been going straight): for tests and
// for slots that have no history yet
export function straightTrail(s, x, z, hx, hz, len) {
  for (let k = 0; k < TRAIL; k++) {
    const d = (k / (TRAIL - 1)) * len;
    s.tr[k * 3] = x + hx * (s.L * 0.5 - d);
    s.tr[k * 3 + 1] = z + hz * (s.L * 0.5 - d);
    s.tr[k * 3 + 2] = d;
  }
  s.hx = hx;
  s.hz = hz;
  return prepareSlot(s);
}

// where (px, pz) is from a slot's path: { d behind the bow, b out to the side }
const _q = { d: 0, b: 0 };
function measure(s, px, pz) {
  const tr = s.tr;
  let best = 1e18;
  let found = false;
  for (let i = 0; i < TRAIL - 1; i++) {
    const o = i * 3;
    const ax = tr[o], az = tr[o + 1], ad = tr[o + 2];
    const ex = tr[o + 3] - ax, ez = tr[o + 4] - az;
    const l2 = ex * ex + ez * ez;
    if (l2 < 1e-4) continue;
    let t = ((px - ax) * ex + (pz - az) * ez) / l2;
    // (ahead of the bow on the first piece; past the end on the last)
    if (i > 0 && t < 0) t = 0;
    if (i < TRAIL - 2 && t > 1) t = 1;
    const qx = ax + ex * t - px, qz = az + ez * t - pz;
    const e2 = qx * qx + qz * qz;
    if (e2 < best) {
      best = e2;
      _q.d = ad + (tr[o + 5] - ad) * t;
      found = true;
    }
  }
  if (!found) return null;
  _q.b = Math.sqrt(best);
  return _q;
}

// Where (px, pz) is across a slot's wake, for someone riding behind it:
// out.lat (m out to the side of the path, + to the right of the way the boat
// went), out.half (how far out the crest of the V is there), out.nx, out.nz
// (the path's sideways direction there, to its right) and out.d (m behind
// the bow). Follows the path round a turn. False if there is no path.
export function wakeAcross(s, px, pz, out) {
  const tr = s.tr;
  let best = 1e18, found = false;
  let bx = 0, bz = 0, ox = 0, oz = 0, d = 0;
  for (let i = 0; i < TRAIL - 1; i++) {
    const o = i * 3;
    const ax = tr[o], az = tr[o + 1], ad = tr[o + 2];
    const ex = tr[o + 3] - ax, ez = tr[o + 4] - az;
    const l2 = ex * ex + ez * ez;
    if (l2 < 1e-4) continue;
    let t = ((px - ax) * ex + (pz - az) * ez) / l2;
    if (i > 0 && t < 0) t = 0;
    if (i < TRAIL - 2 && t > 1) t = 1;
    const qx = px - (ax + ex * t), qz = pz - (az + ez * t);
    const e2 = qx * qx + qz * qz;
    if (e2 < best) {
      best = e2;
      const l = Math.sqrt(l2);
      // (the way it went: from the older point to the newer)
      bx = -ex / l;
      bz = -ez / l;
      ox = qx;
      oz = qz;
      d = ad + (tr[o + 5] - ad) * t;
      found = true;
    }
  }
  if (!found) return false;
  out.nx = -bz;
  out.nz = bx;
  out.lat = ox * out.nx + oz * out.nz;
  out.d = d;
  out.half = 0.5 * s.B + Math.max(d, 0) * s.tanT;
  return true;
}

// the path's sideways direction at trail point k (from its neighbours)
function nrmAt(tr, k, out) {
  const a = Math.max(0, k - 1), b = Math.min(TRAIL - 1, k + 1);
  let dx = tr[a * 3] - tr[b * 3], dz = tr[a * 3 + 1] - tr[b * 3 + 1];
  const l = Math.hypot(dx, dz);
  if (l < 1e-4) return false;
  out.x = dz / l;
  out.z = -dx / l;
  return true;
}

// Where (px, pz) is from one arm of the V (side +1 or -1): the arm is its own
// line, laid out from the path at B/2 + d * tanT, so on the inside of a turn
// it bunches up and crosses over like a real wake instead of breaking up.
// { q: distance outside the arm (negative inside the V), d: behind the bow }
const _a = { q: 0, d: 0 };
const _na = { x: 0, z: 0 }, _nb = { x: 0, z: 0 };
function measureArm(s, side, px, pz) {
  const tr = s.tr;
  let best = 1e18, found = false;
  for (let i = 0; i < TRAIL - 1; i++) {
    const o = i * 3;
    if (!nrmAt(tr, i, _na) || !nrmAt(tr, i + 1, _nb)) continue;
    const da = tr[o + 2], db = tr[o + 5];
    const ya = (0.5 * s.B + Math.max(da, 0) * s.tanT) * side, yb = (0.5 * s.B + Math.max(db, 0) * s.tanT) * side;
    const pax = tr[o], paz = tr[o + 1], pbx = tr[o + 3], pbz = tr[o + 4];
    const ax = pax + _na.x * ya, az = paz + _na.z * ya;
    const ex = pbx + _nb.x * yb - ax, ez = pbz + _nb.z * yb - az;
    const l2 = ex * ex + ez * ez;
    if (l2 < 1e-4) continue;
    let t = ((px - ax) * ex + (pz - az) * ez) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t, qz = az + ez * t;
    const e2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
    if (e2 < best) {
      best = e2;
      // outward: from the path out to the arm
      const cx = pax + (pbx - pax) * t, cz = paz + (pbz - paz) * t;
      const out = (px - qx) * (qx - cx) + (pz - qz) * (qz - cz);
      _a.q = out >= 0 ? 1 : -1;
      _a.d = da + (db - da) * t;
      found = true;
    }
  }
  if (!found) return false;
  _a.q *= Math.sqrt(best);
  return true;
}

// one boat's wake height at (px, pz)
export function wakeOne(s, px, pz) {
  const rx = px - s.cx, rz = pz - s.cz;
  if (rx * rx + rz * rz > s.r2) return 0;
  let h = 0;
  // the V: from whichever arm is nearer
  let q = 1e9, d = 0;
  if (measureArm(s, 1, px, pz)) {
    q = _a.q;
    d = _a.d;
  }
  if (measureArm(s, -1, px, pz) && Math.abs(_a.q) < Math.abs(q)) {
    q = _a.q;
    d = _a.d;
  }
  // (a craft towing a wakeboarder: its towing wake, A, starts at its stern
  // and is full a few metres behind it. Along the hull the water is flat, as
  // the hull itself rides it, with only its usual bow wave, An: no hollow
  // under the stern that leaves the props hanging in the air)
  const near = s.An !== undefined;
  if (q < 1e8 && d > 0 && d < s.len && q < 3 * s.lam) {
    const A = near ? s.A * sm(s.L + 1, s.L + 7, d) : s.A;
    const env = A * sm(0, 0.4 * s.L, d) / Math.sqrt(1 + d / (1.5 * s.L)) * (1 - sm(0.55 * s.len, s.len, d));
    const prof = q < 0 ? Math.cos((6.2832 * q) / s.lam) * Math.exp(q / (1.3 * s.lam)) : Math.exp(-(q * q) / (0.09 * s.lam * s.lam));
    h += env * prof;
  }
  // the bow wave and the trough along the hull: from the path itself
  const m = measure(s, px, pz);
  if (m && m.d < 1.5 * s.L) {
    const ab = m.b, dd = m.d;
    const A = near ? s.An : s.A;
    if (dd > 0 && !near) {
      const e1 = (dd - 0.45 * s.L) / (0.5 * s.L), e2 = ab / (0.7 * s.B);
      h -= A * 0.35 * Math.exp(-e1 * e1 - e2 * e2);
    }
    const f1 = (dd + 0.02 * s.L) / (0.13 * s.L), f2 = ab / (0.75 * s.B);
    h += A * 0.45 * Math.exp(-f1 * f1 - f2 * f2);
  }
  return h;
}

// The trail behind a boat that is driven (not on a route): where its bow has
// been, sampled every fifth of a second, kept as long as its wake lasts.
export class WakeTrail {
  constructor() {
    this.h = []; // { t, x, z } newest last
  }

  // t: seconds, (x, z): the bow
  push(t, x, z) {
    const h = this.h;
    const last = h[h.length - 1];
    if (last && t < last.t) h.length = 0; // (the clock jumped back: start again)
    if (!last || t - last.t >= 0.2 || Math.hypot(x - last.x, z - last.z) > 6) h.push({ t, x, z });
    while (h.length > 2 && t - h[1].t > 150) h.shift();
    if (h.length > 900) h.shift();
  }

  // fill a slot's trail from now (bow at x, z) back along the history
  fill(s, t, x, z, hx, hz) {
    const h = this.h;
    // how far back it reaches: until the path is as long as the wake lasts
    const pts = [{ t, x, z, c: 0 }];
    let c = 0;
    for (let i = h.length - 1; i >= 0; i--) {
      const p = pts[pts.length - 1];
      c += Math.hypot(h[i].x - p.x, h[i].z - p.z);
      pts.push({ t: h[i].t, x: h[i].x, z: h[i].z, c });
      if (c > s.len || t - h[i].t > 120) break;
    }
    if (pts.length < 2) return straightTrail(s, x - hx * s.L * 0.5, z - hz * s.L * 0.5, hx, hz, 0.01);
    const T = t - pts[pts.length - 1].t;
    let j = 0;
    for (let k = 0; k < TRAIL; k++) {
      const age = Math.pow(k / (TRAIL - 1), 1.25) * T;
      const tt = t - age;
      while (j < pts.length - 2 && pts[j + 1].t > tt) j++;
      const a = pts[j], b = pts[j + 1];
      const f = a.t === b.t ? 0 : Math.min(1, Math.max(0, (a.t - tt) / (a.t - b.t)));
      s.tr[k * 3] = a.x + (b.x - a.x) * f;
      s.tr[k * 3 + 1] = a.z + (b.z - a.z) * f;
      // distance behind the bow along the path, plus a little for its age
      // (so a wake left behind a stopped boat still spreads out and fades)
      s.tr[k * 3 + 2] = a.c + (b.c - a.c) * f + age * 0.8;
    }
    s.hx = hx;
    s.hz = hz;
    return prepareSlot(s);
  }
}

// The wake a craft makes while it is TOWING a wakeboarder, from its hull,
// weight, speed and trim (the wakes of craft that are just being driven are
// not changed by this):
// - how much water it pushes aside: its weight against the size of its hull
//   (the volume of a box L x B a metre deep, times a block coefficient), so a
//   heavy boat on a short beam makes the biggest
// - the speed against its length (the Froude number, v / sqrt(g L)): the wake
//   grows as it gets going, is biggest pushing through the water at about
//   hull speed (Fr 0.4-0.55), then drops away once it is up on the plane
// - the bow up (more trim, or more weight aft) digs the stern in: a bigger
//   wake; trimmed down and planing flat, a smaller one
// - the V narrows at speed (19.5 degrees each side at displacement speeds,
//   then about 1/Fr), and the crests spread with speed
// - catamarans and hydroplanes slice through or ride on top: small wakes
// out: the slot fields { A, lam, tanT, len, foam }
const WAKE_HULL = { cat37: 0.6, turbinecat: 0.6, hydro: 0.4, jethydro: 0.55, cruise: 1 };
export function wakeFor(spec, v, pitch, out) {
  const g = 9.81;
  const boat = !!spec.boat;
  const m = spec.mass + (boat ? 250 : 85); // (and the people aboard)
  const D = m / (1025 * spec.L * spec.B * 0.72);
  const Fr = v / Math.sqrt(g * spec.L);
  const rise = sm(0.1, 0.45, Fr);
  const fall = Fr < 0.55 ? 1 : Math.pow(0.55 / Fr, 1.35);
  let hullK = WAKE_HULL[spec.boat] ?? 1;
  if (spec.standup) hullK = 0.6;
  const deg = (pitch * 180) / Math.PI;
  const trimK = Math.min(1.5, Math.max(0.7, 1 + 0.05 * deg * (Fr < 1.6 ? 1 : 0.4)));
  // (the biggest, heaviest boats level off: a big hull spreads its wake
  // longer rather than ever higher)
  const raw = 12 * D * rise * fall * hullK * trimK;
  const A = raw < 0.9 ? raw : 0.9 + 0.5 * Math.tanh((raw - 0.9) / 0.5);
  out.A = spec.boat === 'cruise' ? 1.6 * rise : A;
  // (a wake's face is never much steeper than about 30 degrees: any steeper
  // and it breaks, so the bigger the wake, the longer the wave)
  out.lam = Math.min(20, Math.max(1.8, 0.25 * spec.L + 0.016 * v * v, 7.7 * out.A));
  out.tanT = Math.min(0.354, Math.max(0.09, 0.354 * Math.min(1, Math.pow(0.5 / Math.max(Fr, 0.01), 1.5))));
  out.len = Math.min(420, Math.max(60, 60 + 120 * A + 6 * spec.L));
  out.foam = Math.min(1, (boat ? 0.85 : 0.7) * sm(0.15, 0.6, Fr));
  return out;
}

export class Wakes {
  constructor() {
    this.slots = []; // every moving boat this frame
    this.uN = { value: 0 };
    this._v = null;
  }

  // three.js uniform values for the water shader
  uniforms(THREE) {
    if (!this._v) {
      this._v = {
        uWakeA: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uWakeB: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(1, 1, 0, 1)) },
        uWakeC: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(0.3, 0, 0, 0)) },
        uWakeT: { value: Array.from({ length: WAKE_MAX * TRAIL }, () => new THREE.Vector3(0, 0, 0)) },
        // (the light graphics only: where the two arms of the V are at each
        // point of the path, worked out here once instead of at every pixel)
        uWakeArm: { value: Array.from({ length: WAKE_MAX * TRAIL }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uWakeN: this.uN,
      };
    }
    return this._v;
  }

  // the arms of slot s's V for the shader (see wakeArm in WAKE_GLSL): the
  // path's point pushed out sideways, left in xy and right in zw; x is huge
  // where the path has no direction
  arms(s, i) {
    const tr = s.tr, A = this._v.uWakeArm.value, n = _na;
    for (let k = 0; k < TRAIL; k++) {
      const v = A[i * TRAIL + k];
      if (!nrmAt(tr, k, n)) {
        v.set(1e30, 0, 0, 0);
        continue;
      }
      const y = 0.5 * s.B + Math.max(tr[k * 3 + 2], 0) * s.tanT;
      v.set(tr[k * 3] + n.x * y, tr[k * 3 + 1] + n.z * y, tr[k * 3] - n.x * y, tr[k * 3 + 1] - n.z * y);
    }
  }

  // set this frame's boats; the shader gets the ones nearest (cx, cz)
  set(slots, cx, cz) {
    this.slots = slots;
    if (!this._v) return;
    const order = slots
      .filter((s) => s.A > 0.01)
      .map((s) => [s, Math.hypot(s.cx - cx, s.cz - cz) - Math.sqrt(s.r2)])
      .sort((a, b) => a[1] - b[1])
      .slice(0, WAKE_MAX);
    this.uN.value = order.length;
    order.forEach(([s], i) => {
      this._v.uWakeA.value[i].set(s.cx, s.cz, s.r2, s.An !== undefined ? s.An : s.A);
      this._v.uWakeB.value[i].set(s.L, s.B, s.A, s.lam);
      this._v.uWakeC.value[i].set(s.tanT, s.len, s.foam ?? 0.8, s.An !== undefined ? 1 : 0);
      for (let k = 0; k < TRAIL; k++) this._v.uWakeT.value[i * TRAIL + k].set(s.tr[k * 3], s.tr[k * 3 + 1], s.tr[k * 3 + 2]);
      if (this.lite) this.arms(s, i);
    });
  }

  // (a slot marked self is your own boat's wake: drawn on the water, but it
  // does not push your own hull about)
  height(x, z) {
    let h = 0;
    for (const s of this.slots) if (s.A > 0.01 && !s.self) h += wakeOne(s, x, z);
    return h;
  }

  // add the wakes into a water sample (height, slope, rise speed); withSelf:
  // your own craft's too (for a wakeboarder behind it)
  addTo(x, z, out, withSelf = false) {
    const e = 0.3;
    for (const s of this.slots) {
      if (s.A <= 0.01 || (s.self && !withSelf)) continue;
      const h0 = wakeOne(s, x, z);
      if (h0 === 0) continue;
      const gx = (wakeOne(s, x + e, z) - h0) / e;
      const gz = (wakeOne(s, x, z + e) - h0) / e;
      out.h += h0;
      out.nx -= gx;
      out.nz -= gz;
      // near the boat the pattern travels with it: the surface rises as its
      // slope arrives (capped: right by a bow it would be a slam, not a wave)
      out.vy += Math.max(-2.2, Math.min(2.2, -s.v * (s.hx * gx + s.hz * gz)));
    }
  }
}

// (LITE, the light graphics: the nearest four wakes, and the arms of the V
// come ready worked out in uWakeArm. The shape is the same.)
export const WAKE_GLSL = /* glsl */ `
#ifdef LITE
#define WAKE_MAX 4
#else
#define WAKE_MAX ${WAKE_MAX}
#endif
#define WAKE_TRAIL ${TRAIL}
uniform vec4 uWakeA[WAKE_MAX]; // centre x, z, radius squared (to skip it fast), crest height right at the boat
uniform vec4 uWakeB[WAKE_MAX]; // length, beam, crest height, crest spacing
uniform vec4 uWakeC[WAKE_MAX]; // tan(half angle), wake length, white water, 1 = towing a wakeboarder
uniform vec3 uWakeT[WAKE_MAX * WAKE_TRAIL]; // the path: x, z, distance behind the bow
uniform int uWakeN;

// how far behind the bow (x) and out to the side (y) p is, from wake i's path
vec2 wakeMeasure(vec2 p, int i) {
  float best = 1e18;
  vec2 q = vec2(0.0, -1.0);
  for (int k = 0; k < WAKE_TRAIL - 1; k++) {
    vec3 a = uWakeT[i * WAKE_TRAIL + k];
    vec3 b = uWakeT[i * WAKE_TRAIL + k + 1];
    vec2 e = b.xy - a.xy;
    float l2 = dot(e, e);
    if (l2 < 1e-4) continue;
    float t = dot(p - a.xy, e) / l2;
    if (k > 0) t = max(t, 0.0);
    if (k < WAKE_TRAIL - 2) t = min(t, 1.0);
    vec2 r = a.xy + e * t - p;
    float e2 = dot(r, r);
    if (e2 < best) {
      best = e2;
      q = vec2(mix(a.z, b.z, t), 0.0);
    }
  }
  q.y = q.y < 0.0 ? -1.0 : sqrt(best);
  return q;
}

#ifdef LITE
uniform vec4 uWakeArm[WAKE_MAX * WAKE_TRAIL]; // each arm at each point of the path: left x, z, right x, z

// distance outside one arm of the V (x; negative inside) and how far behind
// the bow (y), for side +1 or -1. z is 0 if there is no arm here.
vec3 wakeArm(vec2 p, int i, float side) {
  float best = 1e18, bt = 0.0;
  int bk = -1;
  vec2 bq = vec2(0.0);
  for (int k = 0; k < WAKE_TRAIL - 1; k++) {
    vec4 qa = uWakeArm[i * WAKE_TRAIL + k];
    vec4 qb = uWakeArm[i * WAKE_TRAIL + k + 1];
    if (qa.x > 1e20 || qb.x > 1e20) continue;
    vec2 a = side > 0.0 ? qa.xy : qa.zw;
    vec2 e = (side > 0.0 ? qb.xy : qb.zw) - a;
    float l2 = dot(e, e);
    if (l2 < 1e-4) continue;
    float t = clamp(dot(p - a, e) / l2, 0.0, 1.0);
    vec2 q = a + e * t;
    float e2 = dot(p - q, p - q);
    if (e2 < best) {
      best = e2;
      bk = k;
      bt = t;
      bq = q;
    }
  }
  if (bk < 0) return vec3(0.0);
  vec3 pa = uWakeT[i * WAKE_TRAIL + bk];
  vec3 pb = uWakeT[i * WAKE_TRAIL + bk + 1];
  vec2 c = mix(pa.xy, pb.xy, bt);
  return vec3((dot(p - bq, bq - c) >= 0.0 ? 1.0 : -1.0) * sqrt(best), mix(pa.z, pb.z, bt), 1.0);
}
#else
// the path's sideways direction at trail point k
vec2 wakeNrm(int i, int k) {
  vec2 a = uWakeT[i * WAKE_TRAIL + max(k - 1, 0)].xy;
  vec2 b = uWakeT[i * WAKE_TRAIL + min(k + 1, WAKE_TRAIL - 1)].xy;
  vec2 d = a - b;
  float l = length(d);
  return l < 1e-4 ? vec2(0.0) : vec2(d.y, -d.x) / l;
}

// distance outside one arm of the V (x; negative inside) and how far behind
// the bow (y), for side +1 or -1. z is 0 if there is no arm here.
vec3 wakeArm(vec2 p, int i, float side) {
  vec4 B = uWakeB[i], C = uWakeC[i];
  float best = 1e18;
  vec3 r = vec3(0.0);
  for (int k = 0; k < WAKE_TRAIL - 1; k++) {
    vec3 pa = uWakeT[i * WAKE_TRAIL + k];
    vec3 pb = uWakeT[i * WAKE_TRAIL + k + 1];
    vec2 na = wakeNrm(i, k), nb = wakeNrm(i, k + 1);
    if (dot(na, na) < 0.5 || dot(nb, nb) < 0.5) continue;
    vec2 a = pa.xy + na * (0.5 * B.y + max(pa.z, 0.0) * C.x) * side;
    vec2 e = pb.xy + nb * (0.5 * B.y + max(pb.z, 0.0) * C.x) * side - a;
    float l2 = dot(e, e);
    if (l2 < 1e-4) continue;
    float t = clamp(dot(p - a, e) / l2, 0.0, 1.0);
    vec2 q = a + e * t;
    float e2 = dot(p - q, p - q);
    if (e2 < best) {
      best = e2;
      vec2 c = mix(pa.xy, pb.xy, t);
      r = vec3(dot(p - q, q - c) >= 0.0 ? 1.0 : -1.0, mix(pa.z, pb.z, t), 1.0);
    }
  }
  r.x *= sqrt(best);
  return r;
}
#endif

// the nearer arm of wake i: (distance outside it, behind the bow, found)
vec3 wakeV(vec2 p, int i) {
  vec3 l = wakeArm(p, i, 1.0), r = wakeArm(p, i, -1.0);
  if (l.z < 0.5) return r;
  if (r.z < 0.5) return l;
  return abs(l.x) < abs(r.x) ? l : r;
}

float wakeOneG(vec2 p, int i) {
  vec4 A = uWakeA[i];
  vec2 rr = p - A.xy;
  if (dot(rr, rr) > A.z) return 0.0;
  vec4 B = uWakeB[i], C = uWakeC[i];
  float h = 0.0;
  vec3 v = wakeV(p, i);
  float q = v.x, d = v.y;
  if (v.z > 0.5 && d > 0.0 && d < C.y && q < 3.0 * B.w) {
    float env = B.z * mix(1.0, smoothstep(B.x + 1.0, B.x + 7.0, d), C.w) * smoothstep(0.0, 0.4 * B.x, d) * inversesqrt(1.0 + d / (1.5 * B.x)) * (1.0 - smoothstep(0.55 * C.y, C.y, d));
    float prof = q < 0.0 ? cos(6.2832 * q / B.w) * exp(q / (1.3 * B.w)) : exp(-(q * q) / (0.09 * B.w * B.w));
    h += env * prof;
  }
  vec2 m = wakeMeasure(p, i);
  if (m.y >= 0.0 && m.x < 1.5 * B.x) {
    float dd = m.x, ab = m.y;
    float aH = mix(B.z, A.w, C.w);
    if (dd > 0.0 && C.w < 0.5) {
      float e1 = (dd - 0.45 * B.x) / (0.5 * B.x), e2 = ab / (0.7 * B.y);
      h -= aH * 0.35 * exp(-e1 * e1 - e2 * e2);
    }
    float f1 = (dd + 0.02 * B.x) / (0.13 * B.x), f2 = ab / (0.75 * B.y);
    h += aH * 0.45 * exp(-f1 * f1 - f2 * f2);
  }
  return h;
}

float wakeField(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < WAKE_MAX; i++) {
    if (i >= uWakeN) break;
    h += wakeOneG(p, i);
  }
  return h;
}

// white water: the prop wash down the middle, broken crests near the boat, the bow wave
float wakeFoam(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < WAKE_MAX; i++) {
    if (i >= uWakeN) break;
    vec4 A = uWakeA[i];
    vec2 rr = p - A.xy;
    if (dot(rr, rr) > A.z) continue;
    vec4 B = uWakeB[i], C = uWakeC[i];
    float wash = 0.0, bow = 0.0, crest = 0.0;
    // (towing a wakeboarder: the prop wash is gone a few boat lengths back
    // and the white on the two crests is a thin line, so the rider is on
    // clear water with the two wakes plain to see)
    float tow = C.w;
    vec2 m = wakeMeasure(p, i);
    if (m.y >= 0.0 && m.x > -0.1 * B.x && m.x < C.y) {
      float d = m.x, b = m.y;
      wash = exp(-pow(b / (0.42 * B.y + 0.03 * max(d - B.x, 0.0)), 2.0)) * smoothstep(0.8 * B.x, 1.0 * B.x, d) * (1.0 - smoothstep(B.x, B.x + mix(0.5 * C.y, 15.0, tow), d));
      bow = exp(-pow((d - 0.05 * B.x) / (0.12 * B.x), 2.0)) * exp(-pow((b - 0.5 * B.y) / (0.3 * B.y), 2.0)) * 0.8;
    }
    vec3 v = wakeV(p, i);
    if (v.z > 0.5 && v.y > 0.0) {
      float cw = mix(0.16 * B.w, min(0.1 * B.w, 0.45), tow);
      float far = 1.0 - smoothstep(0.08 * C.y, 0.4 * C.y, v.y);
      float line = (1.0 - smoothstep(0.3 * C.y, 0.6 * C.y, v.y)) * mix(1.0, 0.55, smoothstep(B.x + 4.0, B.x + 14.0, v.y));
      crest = exp(-pow(v.x / cw, 2.0)) * mix(far, line * smoothstep(B.x + 1.0, B.x + 7.0, v.y), tow) * smoothstep(0.0, 0.2 * B.x, v.y) * 0.75;
    }
    f = max(f, max(wash, max(crest, bow)) * C.z * min(1.0, max(B.z, A.w) * 2.5));
  }
  return f;
}
`;
