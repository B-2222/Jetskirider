// The dirt bikes. Like the 4WDs they share the SKIS list (garage, shop,
// saves and online all work the same) and ride on the coast's land; `car`
// holds what src/bikephysics.js and src/bikemodel.js run on, with
// `car.bike` set so the game knows it is a bike and not a 4WD.
//
// Body frame (as for everything else): +X forward, +Y up, +Z right, the
// origin at the centre of mass of the bike and its rider together. All the
// mass numbers include a 75 kg rider in full kit.

// Crank torque (Nm) against rpm. A 125 two-stroke is all top end: nothing
// down low, then it screams. A 250 two-stroke hits hard when it comes "on
// the pipe". A 450 four-stroke pulls from nothing all the way up.
const T125 = [
  [1500, 6], [3000, 8], [5000, 10.5], [7000, 14], [8500, 19.5], [9800, 24], [10800, 25.5], [11800, 23.5], [12600, 19], [13200, 13],
];
const T250 = [
  [1400, 13], [3000, 18], [4500, 23], [5800, 28], [6600, 36], [7400, 41.5], [8200, 41], [9000, 36], [9700, 29], [10300, 20],
];
const T450 = [
  [1600, 30], [2500, 36], [3500, 40], [5000, 44], [6500, 47.5], [7600, 48.5], [8600, 46.5], [9600, 43], [10600, 37], [11400, 28], [11900, 18],
];

// where the bike (not its tyres) can touch the ground. kind: 'peg',
// 'lever' and 'skid' (the bash plate under the engine) scrape and that's all; 'bar' (the handlebar ends), 'body' and
// 'rider' touching down hard means you've crashed.
function bikeHull(a, b, cgH, seatH, barH) {
  const g = -cgH; // the ground, at rest
  return [
    // footpegs (they fold up and drag when you lay it right over)
    { p: [-0.06, g + 0.36, -0.2], kind: 'peg' },
    { p: [-0.06, g + 0.36, 0.2], kind: 'peg' },
    // handlebar ends and the levers
    { p: [a - 0.42, g + barH, -0.41], kind: 'bar' },
    { p: [a - 0.42, g + barH, 0.41], kind: 'bar' },
    { p: [a - 0.32, g + barH - 0.05, -0.33], kind: 'lever' },
    { p: [a - 0.32, g + barH - 0.05, 0.33], kind: 'lever' },
    // the engine's skid plate (bottoming out on a jump's lip just drags
    // it), the radiator shrouds, the side panels
    { p: [0.12, g + 0.3, 0], kind: 'skid' },
    { p: [-0.25, g + 0.34, 0], kind: 'skid' },
    { p: [0.42, g + 0.72, -0.22], kind: 'body' },
    { p: [0.42, g + 0.72, 0.22], kind: 'body' },
    { p: [-0.52, g + 0.7, -0.18], kind: 'body' },
    { p: [-0.52, g + 0.7, 0.18], kind: 'body' },
    // the exhaust can (right side) and the rear fender's tip
    { p: [-0.72, g + 0.74, 0.17], kind: 'body' },
    { p: [-b - 0.42, g + seatH + 0.02, 0], kind: 'body' },
    // the front fender and the number plate
    { p: [a + 0.18, g + 0.72, 0], kind: 'body' },
    { p: [a - 0.3, g + barH + 0.08, 0], kind: 'body' },
    // the rider: knees, shoulders, helmet
    { p: [0.12, g + 0.82, -0.26], kind: 'rider' },
    { p: [0.12, g + 0.82, 0.26], kind: 'rider' },
    { p: [-0.05, g + seatH + 0.52, -0.24], kind: 'rider' },
    { p: [-0.05, g + seatH + 0.52, 0.24], kind: 'rider' },
    { p: [0.05, g + seatH + 0.82, 0], kind: 'rider' },
  ];
}

function bikeCar(o) {
  const wb = o.wb, fs = o.frontShare;
  const a = wb * (1 - fs); // CoM to the front axle
  const b = wb * fs; // CoM to the rear axle
  return {
    model: 'bike',
    bike: true,
    H: 1.25,
    R: o.Rr, // (the back tyre: the one the engine turns)
    Rf: o.Rf,
    Rr: o.Rr,
    tyreW: 0.11,
    crown: 0.055, // the tyre's round profile: what it rolls onto as it leans
    cgH: o.cgH,
    wb,
    frontShare: fs,
    a,
    b,
    track: 0, // (one track)
    rake: 27 * (Math.PI / 180), // the forks' angle back from vertical
    travelF: 0.3,
    travelR: 0.31,
    sagF: 0.1, // how far it sits into its travel with the rider on
    sagR: 0.105,
    hzF: o.hzF || 1.75,
    hzR: o.hzR || 1.85,
    zeta: 0.42,
    seatH: o.seatH,
    barH: o.barH,
    brakeF: o.brakeF, // Nm at the wheel, lever all the way in
    brakeR: o.brakeR,
    IwF: 0.62,
    IwR: 0.82,
    Ie: o.Ie, // the crank and flywheel (heavy on a four-stroke: it lugs, a two-stroke revs)
    steerMax: 0.62,
    torque: o.torque,
    idle: o.idle,
    clutchRpm: o.clutchRpm, // where the clutch bites when you launch it flat out
    redline: o.redline,
    engineBrake: o.engineBrake,
    eff: 0.9,
    gears: o.gears, // engine turns per back wheel turn, primary and chain included
    shiftUp: o.shiftUp,
    shiftDown: o.shiftDown,
    twoStroke: !!o.twoStroke,
    hull: bikeHull(a, b, o.cgH, o.seatH, o.barH),
    intake: [0.05, -o.cgH + 0.86, 0], // the airbox under the seat
    exhaust: [-b - 0.1, -o.cgH + o.seatH - 0.2, 0.19], // the end of the silencer (right side)
    grip: o.grip || 1,
    Cd: 1.0,
    A: 0.88,
    Ix: 28, // roll, yaw, pitch about the centre of mass (bike and rider)
    Iy: 46,
    Iz: 66,
    // (what the 4WD screens read: a bike has none of these)
    drive: 'rwd',
    low: 0,
    locks: ['OPEN'],
    lockStart: 0,
    psi: 13,
    hitch: null,
    snorkel: false,
  };
}

// a dirt bike's colours: plastics (hull), side panels and number plate
// (deck), graphics (accent), seat, frame (trim) and rims
export const DB125 = {
  id: 'db125',
  car: null, // (set below)
  style: 'bike',
  price: 8000,
  name: 'SANDFLY 125',
  tagline: '125cc two-stroke · 88 kg · light and flickable',
  blurb: 'The lightest thing on two wheels at the coast. Nothing happens below 8,000 rpm, then it screams to 13,000. Keep it pinned, carry your speed through the corners and it flies.',
  L: 2.15,
  B: 0.82,
  mass: 163,
  thrust: 0,
  top: 33,
  idleRpm: 1700,
  maxRpm: 13200,
  cyl: 1,
  stats: { speed: 5, accel: 5, grip: 8, tricks: 8 },
  plate: '12', // (the number on its plates)
  colorways: [
    { name: 'Lime Rush', hull: 0x7ad321, deck: 0xf4f6f2, accent: 0x111417, seat: 0x15181b, trim: 0x2a2d30, rim: 0x1b1d20 },
    { name: 'Sky Blue', hull: 0x1f7fe0, deck: 0xf4f6f2, accent: 0xffd23a, seat: 0x1a2a44, trim: 0x2a2d30, rim: 0xd6d9dc },
    { name: 'Ghost White', hull: 0xf2f3f0, deck: 0xf2f3f0, accent: 0xd8262e, seat: 0x15181b, trim: 0xb9bcbf, rim: 0x1b1d20 },
  ],
};
DB125.car = bikeCar({
  wb: 1.45, frontShare: 0.47, cgH: 0.82, Rf: 0.345, Rr: 0.33, seatH: 0.94, barH: 1.04,
  brakeF: 640, brakeR: 290, Ie: 0.014, torque: T125, idle: 1700, clutchRpm: 9000, redline: 13200,
  engineBrake: 3, gears: [24.5, 19.6, 16.4, 14.0, 12.4, 11.2], shiftUp: 12700, shiftDown: 8800,
  twoStroke: true, grip: 1.02, hzF: 1.8, hzR: 1.9,
});

export const DB250 = {
  id: 'db250',
  car: null,
  style: 'bike',
  price: 24000,
  name: 'MAGPIE 250',
  tagline: '250cc two-stroke · 98 kg · a wild hit on the pipe',
  blurb: 'Old-school and angry. Soft and lazy down low, then it comes on the pipe with a bang and the front wheel lifts in the first three gears. Lean forward or it will loop you out.',
  L: 2.18,
  B: 0.82,
  mass: 173,
  thrust: 0,
  top: 37,
  idleRpm: 1500,
  maxRpm: 10300,
  cyl: 1,
  stats: { speed: 7, accel: 8, grip: 6, tricks: 9 },
  plate: '25',
  colorways: [
    { name: 'Desert Orange', hull: 0xff6a13, deck: 0x15181b, accent: 0xf4f6f2, seat: 0x15181b, trim: 0xff6a13, rim: 0x15181b },
    { name: 'Factory Red', hull: 0xd8262e, deck: 0xf4f6f2, accent: 0x15181b, seat: 0xd8262e, trim: 0x2a2d30, rim: 0xd6d9dc },
    { name: 'Purple Haze', hull: 0x6a3bd1, deck: 0x15181b, accent: 0x29e0c8, seat: 0x15181b, trim: 0x2a2d30, rim: 0x6a3bd1 },
  ],
};
DB250.car = bikeCar({
  wb: 1.47, frontShare: 0.47, cgH: 0.83, Rf: 0.345, Rr: 0.335, seatH: 0.95, barH: 1.05,
  brakeF: 700, brakeR: 310, Ie: 0.022, torque: T250, idle: 1500, clutchRpm: 7300, redline: 10300,
  engineBrake: 4, gears: [19.0, 15.0, 12.5, 10.8, 9.4], shiftUp: 9700, shiftDown: 6400,
  twoStroke: true, grip: 1.0,
});

export const DB450 = {
  id: 'db450',
  car: null,
  style: 'bike',
  price: 48000,
  name: 'BULLDUST 450',
  tagline: '450cc four-stroke · 108 kg · torque everywhere',
  blurb: 'A big single-cylinder thumper with pull at any revs: short-shift it and let the torque do the work. The fastest bike at the coast, and the heaviest. Wheelies whenever you open it up.',
  L: 2.19,
  B: 0.84,
  mass: 183,
  thrust: 0,
  top: 40,
  idleRpm: 1800,
  maxRpm: 11900,
  cyl: 1,
  stats: { speed: 9, accel: 9, grip: 7, tricks: 7 },
  plate: '45',
  colorways: [
    { name: 'Factory Blue', hull: 0x1446c8, deck: 0xf4f6f2, accent: 0xffd23a, seat: 0x15181b, trim: 0x1446c8, rim: 0x15181b },
    { name: 'Yellow Fever', hull: 0xffd21f, deck: 0x15181b, accent: 0x15181b, seat: 0x15181b, trim: 0x2a2d30, rim: 0x15181b },
    { name: 'Stealth Black', hull: 0x1c1f22, deck: 0x1c1f22, accent: 0xff3a2e, seat: 0x15181b, trim: 0x2a2d30, rim: 0x8a8d90 },
  ],
};
DB450.car = bikeCar({
  wb: 1.49, frontShare: 0.47, cgH: 0.84, Rf: 0.35, Rr: 0.34, seatH: 0.96, barH: 1.06,
  brakeF: 760, brakeR: 330, Ie: 0.034, torque: T450, idle: 1800, clutchRpm: 5200, redline: 11900,
  engineBrake: 9, gears: [17.6, 14.3, 12.3, 10.9, 9.6], shiftUp: 10600, shiftDown: 5200,
  grip: 1.0, hzF: 1.7, hzR: 1.8,
});

export const BIKES = [DB125, DB250, DB450];
export const isBike = (spec) => !!(spec && spec.car && spec.car.bike);

// the rider's kit on a bike: the jersey and helmet in its plastics, the
// pants in its panels, the graphics colour on the gloves, and boots black
// or white, whichever stands out against the plastics
export function motoKit(cw) {
  const r = (cw.hull >> 16) & 255, g = (cw.hull >> 8) & 255, b = cw.hull & 255;
  const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  return { jersey: cw.hull, pants: cw.deck, accent: cw.accent, helmet: cw.hull, boots: l > 0.6 ? 0x1c1f22 : 0xeef0ee, gloves: cw.accent };
}
