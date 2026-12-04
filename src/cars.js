// The 4WDs. They share the SKIS list (so the garage, the shop, saves and
// online all work the same) with `car` holding the drivetrain and chassis
// numbers that src/carphysics.js runs on. Body frame: +X forward, +Y up,
// +Z right, origin at the centre of mass.

// A 1HZ-style 4.2 litre non-turbo diesel: slow, unkillable, all its pull
// down low. Nm against rpm.
const DIESEL_42 = [
  [600, 150],
  [1000, 215],
  [1600, 262],
  [2200, 285],
  [3000, 270],
  [3800, 241],
  [4200, 190],
];

// where the body (not the wheels) can touch the ground: bumpers, sills,
// chassis rails, tow bar, roof (for rollovers)
function wagonHull(a, b, cgH) {
  const g = -cgH; // ground level at rest
  const pts = [];
  for (const z of [-0.84, 0.84]) {
    pts.push([a + 0.9, g + 0.52, z]); // front bumper corners
    pts.push([-b - 1.0, g + 0.56, z]); // rear bumper corners
    pts.push([0.95, g + 0.46, z * 1.04]); // sills
    pts.push([-0.7, g + 0.46, z * 1.04]);
    pts.push([1.9, g + 1.15, z * 1.12]); // shoulders
    pts.push([-2.35, g + 1.15, z * 1.12]);
    pts.push([0.1, g + 1.35, z * 1.15]);
    pts.push([0.9, g + 1.88, z * 0.95]); // roof
    pts.push([-2.2, g + 1.88, z * 0.95]);
  }
  pts.push([a + 0.95, g + 0.48, 0]); // front bumper middle
  pts.push([-b - 1.1, g + 0.45, 0]); // tow bar
  pts.push([0.15, g + 0.34, -0.42]); // chassis rails and transfer case
  pts.push([0.15, g + 0.34, 0.42]);
  pts.push([-0.9, g + 0.36, 0]); // fuel tank
  return pts;
}

const WB = 2.85, FRONT = 0.53, CGH = 0.95;

export const LC80 = {
  id: 'lc80',
  car: null, // (set below)
  style: 'car',
  price: 0,
  name: 'LAND CRUISER 80',
  tagline: '400,000 km and still going',
  blurb: 'A tired old 80 series on its third diesel pump. Solid axles front and rear, all three diff locks, low range. Slow on the road, unstoppable off it.',
  L: 4.82,
  B: 1.93,
  mass: 2350,
  thrust: 0,
  top: 40,
  idleRpm: 750, // (for the engine sound and the rev counter)
  maxRpm: 4000,
  cyl: 6,
  stats: { speed: 3, accel: 3, grip: 8, tricks: 2 },
  colorways: [
    { name: 'French Vanilla', hull: 0xe9e4d4, deck: 0xe9e4d4, accent: 0x7a7468, seat: 0x3a3530, trim: 0x2a2a2a },
    { name: 'Desert Gold', hull: 0xc7a462, deck: 0xc7a462, accent: 0x5e4a2a, seat: 0x3a3026, trim: 0x262626 },
    { name: 'Thunder Blue', hull: 0x2f4a6a, deck: 0x2f4a6a, accent: 0x9aa6b2, seat: 0x2a2c30, trim: 0x202020 },
    { name: 'Moss Green', hull: 0x4e5a3c, deck: 0x4e5a3c, accent: 0xa7a58c, seat: 0x2e2e28, trim: 0x222222 },
    { name: 'Rust Bucket', hull: 0x8a4a2c, deck: 0xb8a890, accent: 0x4a3a2c, seat: 0x30281f, trim: 0x252525 },
  ],
};

LC80.car = {
  model: 'lc80',
  H: 1.9,
  R: 0.4, // 285/75R16 muddies
  cgH: CGH,
  wb: WB,
  frontShare: FRONT,
  track: 1.6,
  springTrack: 1.475, // coils (and the sway bars) sit inboard, so the axles flex
  bump: 0.11,
  droop: 0.16,
  hz: 1.35, // soft, like an old Cruiser on tired coils
  zeta: 0.3,
  brakeF: 2900,
  brakeR: 2000,
  Iw: 3.4,
  Ie: 0.35,
  steerMax: 0.5,
  torque: DIESEL_42.map(([r, t]) => [r, t * 0.95]), // (400,000 km takes a bit off)
  idle: 750,
  stall: 2000,
  redline: 4000,
  conv: 2.0,
  engineBrake: 110,
  eff: 0.85,
  gears: [4.081, 2.294, 1.49, 1.0, 0.881],
  rev: 4.313,
  final: 4.1,
  low: 2.488,
  shiftUp: 3700,
  shiftDown: 1300,
  diffDrop: 0.19,
  hull: wagonHull(WB * (1 - FRONT), WB * FRONT, CGH),
  intake: [1.2, 0.0, 0.85], // in the guard, about 0.95 m off the ground
  snorkel: false,
  Cd: 0.55,
  A: 3.0,
  lockers: 3, // centre, rear and front
};

// A TD42-style 4.2 litre non-turbo diesel: the one that never dies
const DIESEL_TD42 = [
  [600, 140],
  [1000, 198],
  [1600, 236],
  [2200, 255],
  [2800, 264],
  [3400, 250],
  [4000, 205],
  [4400, 150],
];

const GQ_WB = 2.97, GQ_FRONT = 0.52, GQ_CGH = 0.97;

export const GQ = {
  id: 'gq',
  car: null, // (set below)
  style: 'car',
  price: 18000,
  name: 'PATROL GQ',
  tagline: 'TD42 · part-time 4WD · snorkel',
  blurb: 'A square old GQ wagon with the TD42: no turbo, all torque, and it will not die. Part-time 4WD (2H, 4H, 4L), a rear locker and coils that flex forever. The snorkel is on, so it wades deep.',
  L: 4.87,
  B: 1.93,
  mass: 2250,
  thrust: 0,
  top: 40,
  idleRpm: 700,
  maxRpm: 4400,
  cyl: 6,
  stats: { speed: 3, accel: 3, grip: 8, tricks: 3 },
  colorways: [
    { name: 'Glacier White', hull: 0xeceee9, deck: 0xeceee9, accent: 0x8c7d63, seat: 0x3b3833, trim: 0x2a2a2a },
    { name: 'Sandstone Two-Tone', hull: 0xd8c8a6, deck: 0xd8c8a6, accent: 0x6b5237, seat: 0x3d332a, trim: 0x262626 },
    { name: 'Cobalt Blue', hull: 0x2b3e66, deck: 0x2b3e66, accent: 0xb9c0c8, seat: 0x2a2c30, trim: 0x202020 },
    { name: 'Bush Green', hull: 0x3d4a37, deck: 0x3d4a37, accent: 0xb0aa8c, seat: 0x2e2e28, trim: 0x222222 },
    { name: 'Outback Red', hull: 0x7c2a22, deck: 0x7c2a22, accent: 0xd6d0c4, seat: 0x30281f, trim: 0x232323 },
  ],
};

GQ.car = {
  model: 'gq',
  H: 1.85,
  R: 0.394, // 31x10.5R15 all terrains
  cgH: GQ_CGH,
  wb: GQ_WB,
  frontShare: GQ_FRONT,
  track: 1.56,
  springTrack: 1.44,
  bump: 0.12,
  droop: 0.2, // (GQs flex: long coils, long shocks)
  hz: 1.25,
  zeta: 0.32,
  brakeF: 2800,
  brakeR: 1800,
  Iw: 3.3,
  Ie: 0.33,
  steerMax: 0.52,
  torque: DIESEL_TD42,
  idle: 700,
  stall: 2000,
  redline: 4300,
  conv: 1.9,
  engineBrake: 105,
  eff: 0.85,
  gears: [4.556, 2.465, 1.488, 1.0, 0.849],
  rev: 4.505,
  final: 4.111,
  low: 2.02,
  shiftUp: 3900,
  shiftDown: 1300,
  diffDrop: 0.19,
  hull: wagonHull(GQ_WB * (1 - GQ_FRONT), GQ_WB * GQ_FRONT, GQ_CGH),
  intake: [1.2, 0.0, -0.85], // (the snorkel takes it up to the roof)
  snorkel: true,
  Cd: 0.6,
  A: 3.1,
  drive: 'part', // 2H, or 4H/4L with the axles locked together
  locks: ['OPEN', 'REAR'],
  lockers: 1,
};

export const CARS = [LC80, GQ];
