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
  hz: 1.35, // soft, like an old wagon on tired coils
  zeta: 0.30,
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
  zeta: 0.37,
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

// A big V8 diesel: lazy, low revving, a wall of torque from just off idle
const DIESEL_V8 = [
  [600, 330],
  [1000, 440],
  [1400, 520],
  [2000, 560],
  [2800, 540],
  [3400, 470],
  [4000, 360],
];

// a single cab with a steel tray: nothing hangs low behind the back axle
function uteHull(a, b, cgH) {
  const g = -cgH;
  const pts = [];
  for (const z of [-0.86, 0.86]) {
    pts.push([a + 0.92, g + 0.62, z]); // bull bar corners
    pts.push([-b - 1.18, g + 0.9, z * 1.1]); // the tray's back corners
    pts.push([-b + 0.75, g + 0.86, z * 1.1]); // the tray, ahead of the back wheels
    pts.push([0.95, g + 0.56, z * 1.04]); // sills
    pts.push([-0.6, g + 0.56, z * 1.04]);
    pts.push([1.9, g + 1.24, z * 1.1]); // shoulders
    pts.push([-0.7, g + 1.3, z * 1.12]);
    pts.push([0.25, g + 1.96, z * 0.92]); // the cab roof
    pts.push([-0.7, g + 1.96, z * 0.92]);
    pts.push([-0.95, g + 2.02, z * 0.9]); // the headboard
  }
  pts.push([a + 0.98, g + 0.58, 0]); // bull bar middle
  pts.push([-b - 1.22, g + 0.62, 0]); // tow bar
  pts.push([0.15, g + 0.42, -0.42]); // chassis rails and transfer case
  pts.push([0.15, g + 0.42, 0.42]);
  pts.push([-1.0, g + 0.46, 0]); // the long-range tank
  return pts;
}

const RG_WB = 3.18, RG_FRONT = 0.56, RG_CGH = 1.02;

export const RINGER = {
  id: 'ringer',
  car: null, // (set below)
  style: 'car',
  price: 55000,
  name: 'RINGER TRAYBACK',
  tagline: 'V8 diesel · 35s · snorkel · front and rear lockers',
  blurb: 'A station ute that has done twenty years on a cattle run: single cab, steel tray, a big lazy V8 diesel and a two inch lift on 35s. Part-time 4WD with low range, and a locker in each axle. It sits higher than the wagons, nothing hangs down behind the back wheels, and the snorkel lets it wade.',
  L: 5.25,
  B: 1.95,
  mass: 2300,
  thrust: 0,
  top: 42,
  idleRpm: 650,
  maxRpm: 4200,
  cyl: 8,
  stats: { speed: 4, accel: 4, grip: 9, tricks: 3 },
  colorways: [
    { name: 'Station White', hull: 0xe8e8e2, deck: 0x8d9296, accent: 0x2a2c2e, seat: 0x3a3632, trim: 0x232323 },
    { name: 'Sandy Taupe', hull: 0xb8a37e, deck: 0x8d9296, accent: 0x2a2c2e, seat: 0x3d332a, trim: 0x232323 },
    { name: 'Mine Spec', hull: 0xe8e8e2, deck: 0x2b2d30, accent: 0xe3c21f, seat: 0x33332f, trim: 0x202020 },
    { name: 'Midnight Blue', hull: 0x1f2c44, deck: 0x8d9296, accent: 0x2a2c2e, seat: 0x2a2c30, trim: 0x202020 },
    { name: 'Red Dirt', hull: 0x8f3a26, deck: 0x2b2d30, accent: 0x2a2c2e, seat: 0x30281f, trim: 0x222222 },
  ],
};

RINGER.car = {
  model: 'ringer',
  H: 2.0,
  R: 0.445, // 35 inch muddies
  tyreW: 0.31,
  cgH: RG_CGH,
  wb: RG_WB,
  frontShare: RG_FRONT, // (nose heavy with nothing on the tray)
  track: 1.62,
  springTrack: 1.02, // coils up front, long leaves at the back
  swayF: 1.1,
  swayR: 0.55,
  bump: 0.12,
  droop: 0.22,
  abs: true,
  hz: 1.4, // (the leaves ride firm with the tray empty)
  zeta: 0.34,
  brakeF: 3300,
  brakeR: 2100,
  Iw: 4.4,
  Ie: 0.42,
  steerMax: 0.5,
  torque: DIESEL_V8,
  idle: 650,
  stall: 1900,
  redline: 4000,
  conv: 1.9,
  engineBrake: 150,
  eff: 0.85,
  gears: [4.529, 2.464, 1.49, 1.0, 0.75],
  rev: 4.313,
  final: 4.3, // (regeared for the 35s)
  low: 2.488,
  shiftUp: 3600,
  shiftDown: 1200,
  diffDrop: 0.2,
  hull: uteHull(RG_WB * (1 - RG_FRONT), RG_WB * RG_FRONT, RG_CGH),
  intake: [1.2, 0.0, -0.85], // (the snorkel takes it up to the roof)
  hitch: [-3.02, -0.4],
  bonnetCam: [1.0, 0.5, 0],
  snorkel: true,
  Cd: 0.64,
  A: 3.3,
  tyreMin: 33,
  tyreMax: 37,
  drive: 'part',
  locks: ['OPEN', 'REAR', 'REAR + FRONT'],
  lockers: 2,
  noseHelp: 1, // (eases the gas when it stands up on its back wheels)
};

// A crate V8 on a mild cam: built to pull from nothing, not to rev
const CRAWL_V8 = [
  [800, 360],
  [1500, 440],
  [2500, 500],
  [3500, 520],
  [4500, 480],
  [5200, 420],
  [5800, 330],
];

// a tube frame: a flat skid plate between the axles, the ends tucked up
// behind the tyres, rock sliders down each side, a cage over the seats
function buggyHull(a, b, cgH) {
  const g = -cgH;
  const pts = [];
  for (const z of [-1, 1]) {
    pts.push([a + 0.42, g + 0.86, z * 0.4]); // the nose, between the front tyres
    pts.push([-b - 0.5, g + 0.92, z * 0.44]); // the tail
    pts.push([0.9, g + 0.62, z * 0.74]); // rock sliders
    pts.push([-0.95, g + 0.62, z * 0.74]);
    pts.push([0.75, g + 1.2, z * 0.66]); // the dash hoop
    pts.push([0.2, g + 1.86, z * 0.58]); // the cage
    pts.push([-0.9, g + 1.88, z * 0.58]);
    pts.push([0.8, g + 0.58, z * 0.45]); // the belly skid
    pts.push([-0.9, g + 0.58, z * 0.45]);
  }
  pts.push([0, g + 0.57, 0]);
  return pts;
}

const GO_WB = 2.95, GO_FRONT = 0.5, GO_CGH = 0.84;

export const GOANNA = {
  id: 'goanna',
  car: null, // (set below)
  style: 'car',
  price: 120000,
  name: 'GOANNA BUGGY',
  tagline: 'Tube frame · V8 · 42s on beadlocks · both diffs locked',
  blurb: 'A rock buggy: a tube frame with two seats, a V8 behind the front axle and 42 inch tyres aired right down on beadlocks. Solid axles on long links and coilovers, a crawl box under the low range, a locker in each axle. It climbs ledges a wagon cannot get a wheel on to, and it leans a long way before it goes over.',
  L: 4.4,
  B: 2.46,
  mass: 1850,
  thrust: 0,
  top: 40,
  idleRpm: 850,
  maxRpm: 5800,
  cyl: 8,
  stats: { speed: 5, accel: 6, grip: 10, tricks: 6 },
  colorways: [
    { name: 'Bone White', hull: 0xe9e7df, deck: 0xe9e7df, accent: 0xe9e7df, seat: 0x242424, trim: 0x1a1a1a },
    { name: 'Lizard Green', hull: 0x6c9c2e, deck: 0x1d1e20, accent: 0x1d1e20, seat: 0x242424, trim: 0x1a1a1a },
    { name: 'Ochre', hull: 0xc9792b, deck: 0x1d1e20, accent: 0x2b2d30, seat: 0x242424, trim: 0x1a1a1a },
    { name: 'Dam Blue', hull: 0x2f6f9c, deck: 0xe9e7df, accent: 0xe9e7df, seat: 0x202020, trim: 0x18191a },
    { name: 'Raw Steel', hull: 0x7d8286, deck: 0x7d8286, accent: 0xb5482a, seat: 0x242424, trim: 0x1a1a1a },
  ],
};

GOANNA.car = {
  model: 'goanna',
  H: 1.9,
  R: 0.535, // 42 inch rock tyres
  tyreW: 0.37,
  cgH: GO_CGH, // (the engine and the boxes sit right down between the axles: it climbs very steep rock before the nose comes up)
  wb: GO_WB,
  frontShare: GO_FRONT,
  track: 2.08,
  springTrack: 1.2, // (coilovers well inboard: the axles twist a long way)
  swayF: 0.3,
  swayR: 0.2,
  bump: 0.2,
  droop: 0.32, // about 20 inches of travel at each wheel
  hz: 1.15,
  zeta: 0.4,
  bypass: 0.08,
  brakeF: 4200,
  brakeR: 3000,
  hbT: 6000,
  Iw: 7.5,
  Ie: 0.26,
  steerMax: 0.62, // (full hydraulic steering)
  torque: CRAWL_V8,
  idle: 850,
  stall: 2300,
  redline: 5600,
  conv: 2.0,
  engineBrake: 150,
  eff: 0.85,
  gears: [3.06, 1.63, 1.0],
  rev: 2.29,
  final: 8.6, // (with the reduction in the hubs)
  low: 2.72, // (a crawl box: about 70 to 1 in first low)
  shiftUp: 5200,
  shiftDown: 1900,
  diffDrop: 0.21,
  hull: buggyHull(GO_WB * (1 - GO_FRONT), GO_WB * GO_FRONT, GO_CGH),
  intake: [-0.7, 0.88, -0.4], // (the air filter sits up under the roof)
  hitch: [-2.0, 0.02],
  bonnetCam: [1.7, 0.48, 0], // (out past the shock hoops, over the winch)
  snorkel: true,
  psi: 14,
  grip: 1.2, // sticky rock tyres
  liftMin: -1,
  liftMax: 3,
  tyreMin: 40,
  tyreMax: 44,
  Cd: 1.05,
  A: 3.5,
  drive: 'part',
  locks: ['OPEN', 'REAR', 'REAR + FRONT'],
  lockStart: 1,
  lockers: 2,
  noseHelp: 1, // (eases the gas when it stands up on its back wheels)
};

export const CARS = [LC80, GQ, RINGER, GOANNA, TROPHY];
