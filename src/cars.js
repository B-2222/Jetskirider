// The 4WDs. They share the SKIS list (so the garage, the shop, saves and
// online all work the same) with `car` holding the drivetrain and chassis
// numbers that src/carphysics.js runs on. Body frame: +X forward, +Y up,
// +Z right, origin at the centre of mass.

// A 1HZ-style 4.2 litre diesel: slow, unkillable, all its pull down low.
// Nm against rpm. (It has a little bolt-on turbo you can hear whistle:
// src/enginesounds.js. The numbers here are the engine as it pulls.)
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
  name: 'MUSTERER DIESEL',
  tagline: '400,000 km and still going',
  blurb: 'A tired old 4WD wagon on its third diesel pump, with a little bolt-on turbo that whistles when you lean on it. Solid axles front and rear, all three diff locks, low range. Slow on the road, unstoppable off it.',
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
    { name: 'Old Vanilla', hull: 0xe9e4d4, deck: 0xe9e4d4, accent: 0x6e6658, seat: 0x3a3530, trim: 0x2a2a2a, rim: 0x2b2c2e },
    { name: 'Outback Gold', hull: 0xc7a462, deck: 0xc7a462, accent: 0x5e4a2a, seat: 0x3a3026, trim: 0x262626, rim: 0xb9bcbf },
    { name: 'Storm Blue', hull: 0x2f4a6a, deck: 0x2f4a6a, accent: 0x9aa6b2, seat: 0x2a2c30, trim: 0x202020, rim: 0xb9bcbf },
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
  // The coils sit inboard of the wheels and the links let the axle roll, so
  // it twists far more easily than it lifts: it flexes. The sway bars
  // stiffen it back up on the road and mostly let go in low range.
  springTrack: 1.3,
  swayF: 1.0, // (on the road they hold it flat: about 5 degrees of lean cornering as hard as it will)
  swayR: 0.7,
  bump: 0.11,
  droop: 0.2, // (about 12 inches of travel, a bit more than a tired stock one)
  abs: true,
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
  hitch: [-2.85, -0.37], // the tow ball (body frame: back, up)
  snorkel: false,
  Cd: 0.55,
  A: 3.0,
  lockers: 3, // centre, rear and front
};

// An old-school 4.2 litre diesel: the one that never dies (with a bolt-on
// turbo you can hear: src/enginesounds.js)
const DIESEL_SIX = [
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
  name: 'BRIGALOW TURBO',
  tagline: '4.2 turbo diesel · part-time 4WD · snorkel',
  blurb: 'A square old 4WD wagon with a turbo 4.2 diesel: all torque, a big whistle, and it will not die. Part-time 4WD (2H, 4H, 4L), a rear locker and coils that flex forever. The snorkel is on, so it wades deep.',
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
  springTrack: 1.04, // (coils on the axle tubes, a metre apart: the axles flex)
  swayF: 1.25,
  swayR: 0.9,
  bump: 0.13,
  droop: 0.25, // (GQs flex: long coils, long shocks)
  abs: true,
  hz: 1.25,
  zeta: 0.32,
  brakeF: 2800,
  brakeR: 1800,
  Iw: 3.3,
  Ie: 0.33,
  steerMax: 0.52,
  torque: DIESEL_SIX,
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
  hitch: [-2.89, -0.39],
  snorkel: true,
  Cd: 0.6,
  A: 3.1,
  drive: 'part', // 2H, or 4H/4L with the axles locked together
  locks: ['OPEN', 'REAR'],
  lockers: 1,
};

// A desert race V8: about 850 hp, pulls hard all the way to 7000
const RACE_V8 = [
  [900, 520],
  [2000, 700],
  [3000, 830],
  [4000, 920],
  [5000, 960],
  [6000, 940],
  [6800, 880],
  [7300, 760],
];

// a race truck's body: high nose, wide fenders, cage over the bed
function trophyHull(a, b, cgH) {
  const g = -cgH;
  const pts = [];
  for (const z of [-0.9, 0.9]) {
    pts.push([a + 1.02, g + 0.74, z * 0.8]); // front bumper corners
    pts.push([a + 0.95, g + 1.02, z * 0.75]); // nose
    pts.push([-b - 1.22, g + 0.78, z * 0.92]); // rear bumper corners
    pts.push([0.9, g + 0.62, z * 1.02]); // sills
    pts.push([-0.6, g + 0.62, z * 1.02]);
    pts.push([1.7, g + 1.3, z * 1.12]); // fender tops
    pts.push([-2.3, g + 1.3, z * 1.08]);
    pts.push([0.0, g + 1.9, z * 0.85]); // roof
    pts.push([-0.95, g + 1.9, z * 0.85]);
    pts.push([-1.9, g + 1.72, z * 0.65]); // the cage over the bed
  }
  pts.push([a + 1.05, g + 0.7, 0]); // front bumper middle
  pts.push([-b - 1.26, g + 0.72, 0]); // rear bumper middle
  pts.push([0.3, g + 0.5, -0.4]); // belly skid plate
  pts.push([0.3, g + 0.5, 0.4]);
  pts.push([a - 0.1, g + 0.55, 0]); // front skid
  return pts;
}

const TT_WB = 3.25, TT_FRONT = 0.47, TT_CGH = 1.02;

export const TROPHY = {
  id: 'trophy',
  car: null, // (set below)
  style: 'car',
  price: 350000,
  name: 'DUST DEVIL',
  tagline: '850 hp V8 · long travel · 40s on beadlocks',
  blurb: 'A desert race truck: tube chassis, 850 hp V8, a three-speed race box and 40 inch tyres on beadlocks. Long-travel arms up front and a four-link out back with bypass shocks: it flies over jumps that would fold a stock 4WD. Rear-wheel drive with a locked rear, so it slides; 4WD if you need it. No low range.',
  L: 5.6,
  B: 2.2,
  mass: 2900,
  thrust: 0,
  top: 62,
  idleRpm: 950,
  maxRpm: 7300,
  cyl: 8,
  stats: { speed: 9, accel: 9, grip: 6, tricks: 8 },
  colorways: [
    { name: 'Race White', hull: 0xedeeea, deck: 0x1d1e20, accent: 0xc8352a, seat: 0x222222, trim: 0x1a1a1a },
    { name: 'Stealth Black', hull: 0x202226, deck: 0x202226, accent: 0xe07b24, seat: 0x1c1c1c, trim: 0x151515 },
    { name: 'Desert Tan', hull: 0xc9ad7f, deck: 0x2b3644, accent: 0x2b3644, seat: 0x262626, trim: 0x1b1b1b },
    { name: 'Ocean Blue', hull: 0x2c5d8f, deck: 0xedeeea, accent: 0xedeeea, seat: 0x202020, trim: 0x18191a },
    { name: 'Signal Orange', hull: 0xd9682a, deck: 0x1d1e20, accent: 0x1d1e20, seat: 0x202020, trim: 0x18191a },
  ],
};

TROPHY.car = {
  model: 'trophy',
  H: 2.0,
  R: 0.51, // 40 inch desert race tyres
  tyreW: 0.34,
  cgH: TT_CGH,
  wb: TT_WB,
  frontShare: TT_FRONT,
  track: 2.0,
  springTrack: 1.9, // (independent front: each wheel has its own coilover)
  swayF: 0.55, // (sway bars: soft springs alone would let it lean right over in a fast corner)
  swayR: 0.45,
  indepF: true,
  bumpF: 0.3, // about 26 inches of travel up front
  droopF: 0.36,
  bumpR: 0.4, // and 33 in the back
  droopR: 0.45,
  bump: 0.3,
  droop: 0.36,
  hz: 1.0, // soft, so it floats over the whoops
  hzF: 1.05,
  hzR: 0.95,
  zeta: 0.42,
  bypass: 0.12, // bypass shocks with a hydraulic bump stop over the last 12 cm
  brakeF: 4800,
  brakeR: 3200,
  hbT: 6500,
  Iw: 6.0,
  Ie: 0.24,
  steerMax: 0.55,
  torque: RACE_V8,
  idle: 950,
  stall: 2800,
  redline: 7000,
  conv: 1.8,
  engineBrake: 150,
  eff: 0.88,
  gears: [2.48, 1.48, 1.0], // a three-speed race box
  rev: 2.08,
  final: 5.6,
  low: 0, // (no low range)
  shiftUp: 6700,
  shiftDown: 2400, // (wide gaps between three gears: no hunting)
  diffDrop: 0.2,
  hull: trophyHull(TT_WB * (1 - TT_FRONT), TT_WB * TT_FRONT, TT_CGH),
  intake: [-0.35, 0.95, 0], // the roof scoop
  hitch: [-2.98, -0.28], // (a receiver under the rear bumper)
  snorkel: false,
  psi: 26,
  grip: 1.15, // desert race tyres: soft compound, big blocks
  liftMin: -2,
  liftMax: 4,
  tyreMin: 37,
  tyreMax: 42,
  Cd: 0.72,
  A: 3.5,
  drive: 'rwd', // rear-wheel drive, 4WD on C
  locks: ['OPEN', 'REAR'],
  lockStart: 1, // (a spooled rear: it slides)
  lockers: 1,
};

export const CARS = [LC80, GQ, TROPHY];
