// Boat wakes: the V of crests trailing a moving boat, the bulge at its bow,
// the trough along its hull and the churned white water of its prop wash.
// The same shape is worked out here (for the physics: you can jump them) and
// in the water shader (WAKE_GLSL, so you see exactly what you hit).
//
// Each slot: position, heading, length and beam, crest height, crest spacing
// (lam), how wide the V opens (tan of its half-angle), how long it lasts, how
// much white water. Slow, heavy boats (ferries, ships) leave the classic
// 19.5 degree Kelvin wake; fast planing boats a narrower, steeper one.

export const WAKE_MAX = 8; // slots the water shader draws (the nearest)

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// one boat's wake height at (px, pz); s = { x, z, dx, dz, L, B, A, lam, tanT, len }
export function wakeOne(s, px, pz) {
  const rx = px - s.x, rz = pz - s.z;
  const a = rx * s.dx + rz * s.dz; // ahead of the middle
  const d = 0.5 * s.L - a; // behind the bow
  if (d < -0.3 * s.L || d > s.len) return 0;
  const b = -rx * s.dz + rz * s.dx;
  const ab = Math.abs(b);
  const yArm = 0.5 * s.B + Math.max(d, 0) * s.tanT;
  if (ab > yArm + 3 * s.lam) return 0;
  let h = 0;
  if (d > 0) {
    const q = ab - yArm;
    const env = s.A * sm(0, 0.4 * s.L, d) / Math.sqrt(1 + d / (1.5 * s.L)) * (1 - sm(0.55 * s.len, s.len, d));
    const prof = q < 0 ? Math.cos((6.2832 * q) / s.lam) * Math.exp(q / (1.3 * s.lam)) : Math.exp(-(q * q) / (0.09 * s.lam * s.lam));
    h += env * prof;
    const e1 = (d - 0.45 * s.L) / (0.5 * s.L), e2 = b / (0.7 * s.B);
    h -= s.A * 0.35 * Math.exp(-e1 * e1 - e2 * e2);
  }
  const f1 = (d + 0.02 * s.L) / (0.13 * s.L), f2 = b / (0.75 * s.B);
  h += s.A * 0.45 * Math.exp(-f1 * f1 - f2 * f2);
  return h;
}

export class Wakes {
  constructor() {
    this.slots = []; // every moving boat this frame
    this.uA = Array.from({ length: WAKE_MAX }, () => [0, 0, 1, 0]);
    this.uB = Array.from({ length: WAKE_MAX }, () => [1, 1, 0, 1]);
    this.uC = Array.from({ length: WAKE_MAX }, () => [0.3, 0, 0, 0]);
    this.uN = { value: 0 };
    this._v = null;
  }

  // three.js uniform values (Vector4 arrays) for the water shader
  uniforms(THREE) {
    if (!this._v) {
      this._v = {
        uWakeA: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(0, 0, 1, 0)) },
        uWakeB: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(1, 1, 0, 1)) },
        uWakeC: { value: Array.from({ length: WAKE_MAX }, () => new THREE.Vector4(0.3, 0, 0, 0)) },
        uWakeN: this.uN,
      };
    }
    return this._v;
  }

  // set this frame's boats; the shader gets the ones nearest (cx, cz)
  set(slots, cx, cz) {
    this.slots = slots;
    if (!this._v) return;
    const order = slots
      .filter((s) => s.A > 0.01)
      .map((s) => [s, Math.hypot(s.x - cx, s.z - cz) - s.len * 0.5])
      .sort((a, b) => a[1] - b[1])
      .slice(0, WAKE_MAX);
    this.uN.value = order.length;
    order.forEach(([s], i) => {
      this._v.uWakeA.value[i].set(s.x, s.z, s.dx, s.dz);
      this._v.uWakeB.value[i].set(s.L, s.B, s.A, s.lam);
      this._v.uWakeC.value[i].set(s.tanT, s.len, s.foam ?? 0.8, 0);
    });
  }

  // (a slot marked self is your own boat's wake: drawn on the water, but it
  // does not push your own hull about)
  height(x, z) {
    let h = 0;
    for (const s of this.slots) if (s.A > 0.01 && !s.self) h += wakeOne(s, x, z);
    return h;
  }

  // add the wakes into a water sample (height, slope, rise speed)
  addTo(x, z, out) {
    const e = 0.3;
    for (const s of this.slots) {
      if (s.A <= 0.01 || s.self) continue;
      const h0 = wakeOne(s, x, z);
      if (h0 === 0) continue;
      const gx = (wakeOne(s, x + e, z) - h0) / e;
      const gz = (wakeOne(s, x, z + e) - h0) / e;
      out.h += h0;
      out.nx -= gx;
      out.nz -= gz;
      // the pattern travels with the boat: the surface here rises as its slope
      // arrives (capped: right by a bow it would be a slam, not a wave)
      out.vy += Math.max(-2.2, Math.min(2.2, -s.v * (s.dx * gx + s.dz * gz)));
    }
  }
}

export const WAKE_GLSL = /* glsl */ `
#define WAKE_MAX ${WAKE_MAX}
uniform vec4 uWakeA[WAKE_MAX]; // x, z, dir x, dir z
uniform vec4 uWakeB[WAKE_MAX]; // length, beam, crest height, crest spacing
uniform vec4 uWakeC[WAKE_MAX]; // tan(half angle), wake length, white water
uniform int uWakeN;

float wakeOneG(vec2 p, vec4 A, vec4 B, vec4 C) {
  vec2 r = p - A.xy;
  float a = dot(r, A.zw);
  float d = 0.5 * B.x - a;
  if (d < -0.3 * B.x || d > C.y) return 0.0;
  float b = -r.x * A.w + r.y * A.z;
  float ab = abs(b);
  float yArm = 0.5 * B.y + max(d, 0.0) * C.x;
  if (ab > yArm + 3.0 * B.w) return 0.0;
  float h = 0.0;
  if (d > 0.0) {
    float q = ab - yArm;
    float env = B.z * smoothstep(0.0, 0.4 * B.x, d) * inversesqrt(1.0 + d / (1.5 * B.x)) * (1.0 - smoothstep(0.55 * C.y, C.y, d));
    float prof = q < 0.0 ? cos(6.2832 * q / B.w) * exp(q / (1.3 * B.w)) : exp(-(q * q) / (0.09 * B.w * B.w));
    h += env * prof;
    float e1 = (d - 0.45 * B.x) / (0.5 * B.x), e2 = b / (0.7 * B.y);
    h -= B.z * 0.35 * exp(-e1 * e1 - e2 * e2);
  }
  float f1 = (d + 0.02 * B.x) / (0.13 * B.x), f2 = b / (0.75 * B.y);
  h += B.z * 0.45 * exp(-f1 * f1 - f2 * f2);
  return h;
}

float wakeField(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < WAKE_MAX; i++) {
    if (i >= uWakeN) break;
    h += wakeOneG(p, uWakeA[i], uWakeB[i], uWakeC[i]);
  }
  return h;
}

// white water: the prop wash down the middle, broken crests near the boat, the bow wave
float wakeFoam(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < WAKE_MAX; i++) {
    if (i >= uWakeN) break;
    vec4 A = uWakeA[i], B = uWakeB[i], C = uWakeC[i];
    vec2 r = p - A.xy;
    float a = dot(r, A.zw);
    float d = 0.5 * B.x - a;
    if (d < -0.1 * B.x || d > C.y) continue;
    float b = abs(-r.x * A.w + r.y * A.z);
    float wash = exp(-pow(b / (0.42 * B.y + 0.03 * max(d - B.x, 0.0)), 2.0)) * smoothstep(0.8 * B.x, 1.0 * B.x, d) * (1.0 - smoothstep(B.x, B.x + 0.5 * C.y, d));
    float yArm = 0.5 * B.y + max(d, 0.0) * C.x;
    float crest = exp(-pow((b - yArm) / (0.16 * B.w), 2.0)) * (1.0 - smoothstep(0.08 * C.y, 0.4 * C.y, d)) * smoothstep(0.0, 0.2 * B.x, d) * 0.75;
    float bow = exp(-pow((d - 0.05 * B.x) / (0.12 * B.x), 2.0)) * exp(-pow((b - 0.5 * B.y) / (0.3 * B.y), 2.0)) * 0.8;
    f = max(f, (max(wash, max(crest, bow))) * C.z * min(1.0, B.z * 2.5));
  }
  return f;
}
`;
