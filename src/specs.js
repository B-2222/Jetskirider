// The garage. Masses include an 80 kg rider.
// Numbers are tuned to feel like the real machines: the Shenanigan 90 is light,
// loose and happy to stand on its tail; the DUGITE is brutally fast and rails
// through turns on its deep-V hull.

import { DEG } from './util.js';
import { CARS } from './cars.js';
import { BIKES } from './bikes.js';

export const SKIS = [
  {
    id: 'trixx',
    price: 0,
    name: 'SHENANIGAN 90',
    tagline: '900 cc · 90 hp',
    blurb: 'Extended trim, step wedges and a riser bar. Built to wheelie, slide and spin.',
    style: 'spark',
    turnR: 3.2,
    trixx: true,
    L: 2.79,
    B: 1.18,
    mass: 279,
    thrust: 2150,
    top: 22.6, // m/s  (~81 km/h)
    jet: 33,
    trimUp: 21 * DEG,
    trimDown: 8 * DEG,
    steerMax: 25 * DEG,
    grip: 19,
    gMax: 1.35, // hardest carve it can pull, in g
    slide: 0.4,
    sternBias: 0.9,
    leanTorque: 620,
    wheelieMax: 62 * DEG,
    idleRpm: 1800,
    maxRpm: 8000,
    cyl: 3,
    supercharged: false,
    stats: { speed: 0.40, accel: 0.44, grip: 0.45, tricks: 1.0 },
    colorways: [
      { name: 'Chilli Red / Neon', hull: 0x16181c, deck: 0xe8222e, accent: 0xd8ff2f, seat: 0x15171a, trim: 0xd8ff2f },
      { name: 'Ray Green / Blue', hull: 0x12161c, deck: 0x1fd67a, accent: 0x1b6dff, seat: 0x15171a, trim: 0x1b6dff },
      { name: 'Sunset Orange', hull: 0x15171c, deck: 0xff7a1a, accent: 0x18c9d6, seat: 0x15171a, trim: 0x18c9d6 },
    ],
  },
  {
    id: 'spark',
    // (retired: out of the shop, the goals and the website. Whoever bought one
    // keeps it: it stays in their garage, their saves and the lobbies.)
    retired: true,
    price: 1000,
    name: 'TIDDLER 60',
    tagline: '900 cc · 60 hp',
    blurb: 'The lightweight that started it all. Playful, flickable, easy to slide.',
    style: 'spark',
    turnR: 3.2,
    trixx: false,
    L: 2.79,
    B: 1.18,
    mass: 272,
    thrust: 1640,
    top: 18.9, // ~68 km/h
    jet: 29,
    trimUp: 9 * DEG,
    trimDown: 5 * DEG,
    steerMax: 24 * DEG,
    grip: 18,
    gMax: 1.25, // hardest carve it can pull, in g
    slide: 0.42,
    sternBias: 0.9,
    leanTorque: 400,
    wheelieMax: 45 * DEG,
    idleRpm: 1800,
    maxRpm: 7300,
    cyl: 3,
    supercharged: false,
    stats: { speed: 0.29, accel: 0.32, grip: 0.45, tricks: 0.7 },
    colorways: [
      { name: 'Haze Blue', hull: 0x14171c, deck: 0x35b6ff, accent: 0xffffff, seat: 0x15171a, trim: 0xff3b6b },
      { name: 'Lemonade', hull: 0x14171c, deck: 0xffd21f, accent: 0x18c9d6, seat: 0x15171a, trim: 0x18c9d6 },
      { name: 'Bubble Gum', hull: 0x14171c, deck: 0xff4fa3, accent: 0x29e0c8, seat: 0x15171a, trim: 0x29e0c8 },
    ],
  },
  {
    id: 'gti',
    price: 7500,
    name: 'BETTONG 170',
    tagline: '1630 cc · 170 hp',
    blurb: 'The all-rounder. Stable, predictable, quick enough to grin.',
    style: 'full',
    turnR: 4.4,
    L: 3.32,
    B: 1.25,
    mass: 415,
    thrust: 3280,
    top: 24.6, // ~89 km/h
    jet: 36,
    trimUp: 9 * DEG,
    trimDown: 6 * DEG,
    steerMax: 23 * DEG,
    grip: 24,
    gMax: 1.35, // hardest carve it can pull, in g
    slide: 0.45,
    sternBias: 1.05,
    leanTorque: 330,
    wheelieMax: 30 * DEG,
    idleRpm: 1750,
    maxRpm: 8000,
    cyl: 3,
    supercharged: false,
    stats: { speed: 0.43, accel: 0.48, grip: 0.65, tricks: 0.3 },
    colorways: [
      { name: 'Ice Silver / Mint', hull: 0xdfe5ea, deck: 0x9aa7b1, accent: 0x3df5c5, seat: 0x1b1e22, trim: 0x3df5c5 },
      { name: 'Lagoon Blue', hull: 0xf2f4f5, deck: 0x0b5ccc, accent: 0xff7a1a, seat: 0x1b1e22, trim: 0xff7a1a },
    ],
  },
  {
    id: 'gtr',
    price: 14000,
    name: 'BETTONG S 230',
    tagline: 'Supercharged 1630 cc · 230 hp',
    blurb: 'Supercharged muscle on the playful Bettong hull. Loud pedal, loose tail.',
    style: 'full',
    turnR: 4.4,
    L: 3.32,
    B: 1.25,
    mass: 446,
    thrust: 4010,
    top: 29.4, // ~106 km/h
    jet: 40,
    trimUp: 9 * DEG,
    trimDown: 6 * DEG,
    steerMax: 23 * DEG,
    grip: 25,
    gMax: 1.4, // hardest carve it can pull, in g
    slide: 0.44,
    sternBias: 1.0,
    leanTorque: 340,
    wheelieMax: 30 * DEG,
    idleRpm: 1750,
    maxRpm: 8000,
    cyl: 3,
    supercharged: true,
    stats: { speed: 0.58, accel: 0.64, grip: 0.65, tricks: 0.35 },
    colorways: [
      { name: 'Night Black / Orange', hull: 0x14161a, deck: 0x1c1f24, accent: 0xff6a13, seat: 0x16181b, trim: 0xff6a13 },
      { name: 'Sun Yellow', hull: 0x14161a, deck: 0xffd500, accent: 0x14161a, seat: 0x16181b, trim: 0xffd500 },
    ],
  },
  {
    id: 'rxp',
    price: 38000,
    name: 'DUGITE 325',
    tagline: 'Supercharged 1630 cc · 325 hp',
    blurb: 'The race ski. Violent launches, a hull that carves like it is on rails.',
    launchControl: true,
    launchRpm: 0.6,
    style: 'race',
    turnR: 4.0,
    L: 3.31,
    B: 1.25,
    mass: 436,
    thrust: 5200,
    top: 31.6, // ~114 km/h
    jet: 44,
    trimUp: 10 * DEG,
    trimDown: 7 * DEG,
    steerMax: 22 * DEG,
    grip: 36,
    gMax: 1.85, // hardest carve it can pull, in g
    slide: 0.5,
    sternBias: 1.15,
    leanTorque: 330,
    wheelieMax: 30 * DEG,
    idleRpm: 1750,
    maxRpm: 8300,
    cyl: 3,
    supercharged: true,
    stats: { speed: 0.72, accel: 0.80, grip: 1.0, tricks: 0.3 },
    colorways: [
      { name: 'Ice Silver / Ray Green', hull: 0x101216, deck: 0x8f9aa3, accent: 0x2dff8f, seat: 0x15171a, trim: 0x2dff8f },
      { name: 'Blackout', hull: 0x0c0d10, deck: 0x17191d, accent: 0xff2a2a, seat: 0x101114, trim: 0xff2a2a },
      { name: 'Gulf Blue', hull: 0x101216, deck: 0x0f8fd9, accent: 0xffe14a, seat: 0x15171a, trim: 0xffe14a },
    ],
  },
  {
    id: 'rxt',
    price: 28000,
    name: 'GROUNDSWELL 325',
    tagline: 'Supercharged 1630 cc · 325 hp',
    blurb: 'Big-water bruiser. The deep-V hull swallows chop at full throttle.',
    style: 'full',
    turnR: 4.4,
    big: true,
    L: 3.45,
    B: 1.26,
    mass: 462,
    thrust: 5200,
    top: 31.0,
    jet: 44,
    trimUp: 9 * DEG,
    trimDown: 6 * DEG,
    steerMax: 22 * DEG,
    grip: 30,
    gMax: 1.55, // hardest carve it can pull, in g
    slide: 0.46,
    sternBias: 1.15,
    leanTorque: 300,
    wheelieMax: 30 * DEG,
    idleRpm: 1750,
    maxRpm: 8300,
    cyl: 3,
    supercharged: true,
    stats: { speed: 0.70, accel: 0.74, grip: 0.8, tricks: 0.2 },
    colorways: [
      { name: 'All Black', hull: 0x0d0e11, deck: 0x191b20, accent: 0xffd21f, seat: 0x121316, trim: 0xffd21f },
      { name: 'Road Grey / Ember Red', hull: 0x16181c, deck: 0x5b636b, accent: 0xff3b1f, seat: 0x15171a, trim: 0xff3b1f },
    ],
  },
  {
    id: 'rxp600',
    price: 120000,
    name: 'DUGITE 600 TUNED',
    tagline: 'Built 1630 · big turbo · 600 hp',
    blurb: 'Not a factory ski. A fully built race hull that does 160 km/h and tries to rip your arms off. Just for fun.',
    launchControl: true,
    launchRpm: 0.66,
    style: 'race',
    turnR: 4.2,
    L: 3.31,
    B: 1.25,
    mass: 440,
    thrust: 7800,
    top: 44.4, // ~160 km/h
    jet: 58,
    trimUp: 10 * DEG,
    trimDown: 7 * DEG,
    steerMax: 22 * DEG,
    grip: 38,
    gMax: 1.75, // hardest carve it can pull, in g
    slide: 0.5,
    sternBias: 1.2,
    leanTorque: 330,
    wheelieMax: 30 * DEG,
    idleRpm: 1900,
    maxRpm: 9000,
    cyl: 3,
    supercharged: false,
    turbo: true,
    stats: { speed: 1.0, accel: 1.0, grip: 1.0, tricks: 0.3 },
    colorways: [
      { name: 'Carbon / Acid', hull: 0x0b0c0e, deck: 0x15171a, accent: 0xc6ff1a, seat: 0x101114, trim: 0xc6ff1a },
      { name: 'Candy Red / Gold', hull: 0x0b0c0e, deck: 0xb0121f, accent: 0xffc531, seat: 0x101114, trim: 0xffc531 },
    ],
  },
  {
    id: 'sfree',
    price: 9000,
    name: 'FREESTYLE STANDUP',
    tagline: 'Built 1100 two-stroke · 160 hp',
    blurb: 'A custom freestyle stand-up (no factory builds one). Tiny, light, no trim. Lean it, slide it, flip it.',
    style: 'standup',
    standup: true,
    turnR: 2.3,
    L: 2.05,
    B: 0.7,
    mass: 195,
    thrust: 3000,
    top: 20.5, // ~74 km/h: short hull, built for tricks
    jet: 33,
    trimUp: 0,
    trimDown: 0,
    steerMax: 27 * DEG,
    grip: 26,
    gMax: 1.4, // hardest carve it can pull, in g
    slide: 0.42,
    sternBias: 0.85,
    leanTorque: 520,
    leanRate: 2.4,
    unhook: 0.3,
    carve: 1.05,
    hop: 0,
    wheelieMax: 48 * DEG,
    flipRate: 5.6, // rad/s: an unhurried backflip, a little over a second round
    spinRate: 6.2,
    idleRpm: 1500,
    maxRpm: 7600,
    cyl: 2,
    twoStroke: true,
    supercharged: false,
    stats: { speed: 0.33, accel: 0.62, grip: 0.6, tricks: 1.0 },
    colorways: [
      { name: 'Lime / Carbon', hull: 0x111316, deck: 0xb6f01e, accent: 0x111316, seat: 0x1a1d21, trim: 0xb6f01e },
      { name: 'Race Red / White', hull: 0xf1f3f5, deck: 0xe0262f, accent: 0x14161a, seat: 0x1a1d21, trim: 0xe0262f },
      { name: 'Purple Haze', hull: 0x16131c, deck: 0x8a4dff, accent: 0x39e6ff, seat: 0x1a1d21, trim: 0x39e6ff },
    ],
  },
  {
    id: 'srace',
    price: 22000,
    name: 'RACE STANDUP',
    tagline: 'Built 1200 two-stroke · 260 hp',
    blurb: 'A custom race stand-up. Longer and grippier: rail it through the buoys flat out. Still flips if you dare.',
    style: 'standup',
    standup: true,
    turnR: 2.7,
    L: 2.45,
    B: 0.74,
    mass: 232,
    thrust: 4700,
    top: 27.5, // ~99 km/h
    jet: 42,
    trimUp: 0,
    trimDown: 0,
    steerMax: 25 * DEG,
    grip: 32,
    gMax: 1.7, // hardest carve it can pull, in g
    slide: 0.46,
    sternBias: 0.95,
    leanTorque: 480,
    leanRate: 2.0,
    unhook: 0.32,
    carve: 1.05,
    hop: 0,
    wheelieMax: 42 * DEG,
    flipRate: 5.2,
    spinRate: 5.2,
    popK: 1.1, // the longer hull stores more buoyancy for a flat-water pop
    idleRpm: 1600,
    maxRpm: 8200,
    cyl: 2,
    twoStroke: true,
    supercharged: false,
    stats: { speed: 0.62, accel: 0.86, grip: 0.85, tricks: 0.7 },
    colorways: [
      { name: 'Yellow / Blue', hull: 0x12305f, deck: 0xffd21f, accent: 0x12305f, seat: 0x1a1d21, trim: 0xffd21f },
      { name: 'Black / Orange', hull: 0x0f1013, deck: 0x1b1d22, accent: 0xff6a13, seat: 0x1a1d21, trim: 0xff6a13 },
    ],
  },
];

// More skis for the shop, built on the closest existing machine so every
// physics number is there, then changed where the real ski differs.
const from = (id, o) => ({ ...SKIS.find((s) => s.id === id), ...o });
SKIS.push(
  from('gti', {
    id: 'explorer',
    price: 6000,
    name: 'FAR CAPE 170',
    tagline: '1630 cc · 170 hp',
    blurb: 'The adventure ski. Long, heavy and planted: it shrugs off chop and goes all day. Not one for tricks.',
    big: true,
    L: 3.6,
    B: 1.27,
    mass: 486,
    thrust: 3150,
    top: 23.3, // ~84 km/h
    grip: 24,
    gMax: 1.25,
    sternBias: 1.12,
    leanTorque: 290,
    stats: { speed: 0.4, accel: 0.4, grip: 0.6, tricks: 0.12 },
    colorways: [
      { name: 'Sand / Teal', hull: 0xe9e2d0, deck: 0x6b6250, accent: 0x14b8a6, seat: 0x1b1e22, trim: 0x14b8a6 },
      { name: 'Expedition Green', hull: 0x1d2a22, deck: 0x3f5a46, accent: 0xffb020, seat: 0x16181b, trim: 0xffb020 },
    ],
  }),
  from('gtr', {
    id: 'wake',
    price: 16000,
    name: 'TOWLINE 230',
    tagline: 'Supercharged 1630 cc · 230 hp',
    blurb: 'Built to tow riders, with a wide stable hull. Extra trim range out of the box for a fat rooster tail.',
    L: 3.45,
    B: 1.27,
    mass: 462,
    thrust: 4050,
    top: 28.6, // ~103 km/h
    trimUp: 13 * DEG,
    grip: 26,
    gMax: 1.4,
    sternBias: 1.05,
    stats: { speed: 0.56, accel: 0.62, grip: 0.7, tricks: 0.45 },
    colorways: [
      { name: 'Neon Yellow / Black', hull: 0x111316, deck: 0xe8ff1a, accent: 0x111316, seat: 0x16181b, trim: 0xe8ff1a },
      { name: 'Shark Grey / Cyan', hull: 0xd9dee2, deck: 0x4a5560, accent: 0x18d6ff, seat: 0x16181b, trim: 0x18d6ff },
    ],
  }),
  from('rxt', {
    id: 'gtx',
    price: 32000,
    name: 'SILVERTAIL 325',
    tagline: 'Supercharged 1630 cc · 325 hp',
    blurb: 'The luxury tourer: everything on it, and 325 supercharged horses to make it fly. Smooth and very fast.',
    mass: 470,
    thrust: 5250,
    top: 31.4, // ~113 km/h
    grip: 30,
    gMax: 1.55,
    stats: { speed: 0.71, accel: 0.75, grip: 0.8, tricks: 0.22 },
    colorways: [
      { name: 'Champagne / Black', hull: 0x16171a, deck: 0xc9b38a, accent: 0x16171a, seat: 0x2a2018, trim: 0xd9b56a },
      { name: 'Deep Blue Metallic', hull: 0x0f1a2c, deck: 0x1f4f8f, accent: 0xe8eef3, seat: 0x15171a, trim: 0x7fb8ff },
    ],
  }),
  from('sfree', {
    id: 'sfreepro',
    price: 45000,
    name: 'PRO FREESTYLE STANDUP',
    tagline: 'Built 1200 two-stroke · 200 hp',
    blurb: 'The pro-level freestyle stand-up (another custom build). Lighter, harder hitting and it rotates faster: doubles come easy.',
    mass: 188,
    thrust: 3600,
    top: 22.0, // ~79 km/h
    jet: 35,
    grip: 27,
    flipRate: 6.2,
    spinRate: 6.9,
    popK: 1.08,
    stats: { speed: 0.36, accel: 0.75, grip: 0.62, tricks: 1.0 },
    colorways: [
      { name: 'Gold / Black', hull: 0x111316, deck: 0xffc531, accent: 0x111316, seat: 0x1a1d21, trim: 0xffc531 },
      { name: 'Ice / Hot Pink', hull: 0xeef2f5, deck: 0xff2f92, accent: 0x14161a, seat: 0x1a1d21, trim: 0xff2f92 },
    ],
  }),
  from('rxp600', {
    id: 'rxp450',
    price: 70000,
    name: 'DUGITE 450 TURBO',
    tagline: 'Built 1630 · turbo · 450 hp',
    blurb: 'A turbo build on the race hull (not a factory ski). 145 km/h and a launch that pins you to the back of the seat.',
    thrust: 6600,
    top: 40.3, // ~145 km/h
    jet: 53,
    grip: 37,
    stats: { speed: 0.9, accel: 0.9, grip: 1.0, tricks: 0.3 },
    colorways: [
      { name: 'Racing Orange', hull: 0x0b0c0e, deck: 0xff6a13, accent: 0x15171a, seat: 0x101114, trim: 0xff6a13 },
      { name: 'Electric Blue', hull: 0x0b0c0e, deck: 0x1f6bff, accent: 0xe9f1ff, seat: 0x101114, trim: 0x5fe1ff },
    ],
  })
);

// The top of the shop: a full race build, faster and grippier than the 600.
SKIS.push(
  from('rxp600', {
    id: 'rxp800',
    price: 250000,
    name: 'DUGITE 800 R',
    tagline: 'Twin-turbo race build · 800 hp',
    blurb: 'The fastest ski you can buy. A twin-turbo race build on a stiffened hull: 172 km/h, 0 to 100 in under two seconds with launch control, and more grip in the turns than the 600.',
    launchRpm: 0.68,
    mass: 465,
    thrust: 9450, // 7800 x (800 / 600)^(2/3)
    top: 48.2, // ~173 km/h
    jet: 62,
    grip: 41,
    gMax: 1.9,
    // race setup (see physics.js): ride plate and a braced rider settle the
    // hull at speed (the trim stays all yours)
    rideStab: 1.8,
    rideDamp: 4,
    idleRpm: 1950,
    maxRpm: 9200,
    stats: { speed: 1.0, accel: 1.0, grip: 1.0, tricks: 0.32 },
    colorways: [
      { name: 'Redline / Carbon', hull: 0x0b0c0e, deck: 0x15171a, accent: 0xff2a2a, seat: 0x101114, trim: 0xff2a2a },
      { name: 'Arctic White / Cyan', hull: 0xeef2f5, deck: 0x1b1e22, accent: 0x2ad8ff, seat: 0x101114, trim: 0x2ad8ff },
    ],
  }),
  // the stand-up for people who want speed: a turbo on the race stand-up
  from('srace', {
    id: 'srace500',
    price: 140000,
    name: 'TURBO RACE STANDUP',
    tagline: 'Turbo two-stroke · 500 hp',
    blurb: 'A turbo build on a longer, stiffer race stand-up. 120 km/h, 0 to 100 in under two seconds, and it carves harder than anything else you stand on. It still flips, and the air is huge.',
    turbo: true,
    L: 2.5,
    B: 0.76,
    mass: 255,
    thrust: 7270, // 4700 x (500 / 260)^(2/3)
    top: 33.1, // ~119 km/h
    jet: 50,
    grip: 36,
    gMax: 1.85,
    flipRate: 5.4,
    spinRate: 5.5,
    idleRpm: 1700,
    maxRpm: 8600,
    stats: { speed: 0.78, accel: 1.0, grip: 0.95, tricks: 0.75 },
    colorways: [
      { name: 'Carbon / Volt', hull: 0x0b0c0e, deck: 0x15171a, accent: 0xc8ff1f, seat: 0x1a1d21, trim: 0xc8ff1f },
      { name: 'Gunmetal / Orange', hull: 0x2a2e34, deck: 0x15171a, accent: 0xff6a13, seat: 0x1a1d21, trim: 0xff6a13 },
    ],
  }),
  // the fastest ski you can buy: 1500 hp, three quarters of the admin's 2000
  from('rxp600', {
    id: 'rxp1500',
    price: 500000,
    name: 'DUGITE 1500 FANG',
    tagline: 'Quad-turbo race build · 1500 hp',
    blurb: 'The fastest ski in the shop. 1500 hp in a stretched race hull: 0 to 100 in under a second and a half with launch control, 0 to 200 in four and a half, and about 205 flat out. Start your turns early.',
    launchRpm: 0.69,
    L: 3.4,
    B: 1.27,
    mass: 520,
    thrust: 14370, // 7800 x (1500 / 600)^(2/3)
    top: 57, // ~205 km/h
    jet: 75,
    grip: 43,
    gMax: 1.95,
    sternBias: 1.2,
    // race setup: settles at 200 km/h instead of porpoising (the trim stays all yours)
    rideStab: 2.5,
    rideDamp: 7,
    idleRpm: 2000,
    maxRpm: 9400,
    stats: { speed: 1.0, accel: 1.0, grip: 1.0, tricks: 0.3 },
    colorways: [
      { name: 'Gunmetal / Orange', hull: 0x1a1d22, deck: 0x2a2f36, accent: 0xff6a13, seat: 0x0f1013, trim: 0xff6a13 },
      { name: 'Satin Black / Ice', hull: 0x0a0b0d, deck: 0x131417, accent: 0x9fe8ff, seat: 0x0c0d0f, trim: 0x9fe8ff },
    ],
  })
);

// The admin's own two (admin: true): never in the shop, only with the admin
// code. Both carry 3.57 hp per kg with the rider on, so they pull the same
// way: the static jet thrust grows with power^(2/3) from the 600 and the race
// stand-up, the top speed with power^(1/3) (water and air drag go with speed
// cubed, a heavier hull drags a bit more), and the grip and the hardest carve
// go up for the stiffer, built hulls.
SKIS.push(
  from('rxp600', {
    id: 'hyper2000',
    admin: true,
    price: 0,
    name: 'DUGITE 2000 HYPER',
    tagline: 'Quad-turbo build · 2000 hp',
    blurb: 'The admin\'s own. 2000 hp in a stretched, stiffened race hull: 0 to 200 km/h in 3.5 seconds with launch control and about 220 flat out. Carve early: at that speed the turns get very wide.',
    launchRpm: 0.7,
    L: 3.45,
    B: 1.28,
    mass: 560, // bigger engine, intercoolers and a stronger hull
    thrust: 17400, // 7800 x (2000 / 600)^(2/3)
    top: 61.1, // ~220 km/h
    jet: 80,
    grip: 44,
    gMax: 2.0,
    sternBias: 1.25,
    rideStab: 2.8,
    rideDamp: 8,
    idleRpm: 2000,
    maxRpm: 9500,
    stats: { speed: 1.0, accel: 1.0, grip: 1.0, tricks: 0.3 },
    colorways: [
      { name: 'Stealth Black / Gold', hull: 0x0a0b0d, deck: 0x131417, accent: 0xffc531, seat: 0x0c0d0f, trim: 0xffc531 },
      { name: 'Titanium / Red', hull: 0x16181c, deck: 0x7c858e, accent: 0xff2a2a, seat: 0x0f1013, trim: 0xff2a2a },
    ],
  }),
  from('srace', {
    id: 'hyper1000',
    admin: true,
    price: 0,
    name: 'HYPER STANDUP 1000',
    tagline: 'Twin-turbo two-stroke · 1000 hp',
    blurb: 'The admin\'s own stand-up. 1000 hp on a longer race hull: 0 to 100 km/h in a second and a half, 150 flat out, and it lifts the nose off the line. It still flips, and the air is enormous.',
    turbo: true,
    L: 2.6,
    B: 0.78,
    mass: 280,
    thrust: 11500, // 4700 x (1000 / 260)^(2/3)
    top: 41.7, // ~150 km/h
    jet: 60,
    grip: 40,
    gMax: 2.0,
    stats: { speed: 0.95, accel: 1.0, grip: 1.0, tricks: 0.8 },
    colorways: [
      { name: 'Black / Gold', hull: 0x0a0b0d, deck: 0x15171a, accent: 0xffc531, seat: 0x1a1d21, trim: 0xffc531 },
      { name: 'White / Ice', hull: 0xeef2f5, deck: 0x1b1e22, accent: 0x7fd8ff, seat: 0x1a1d21, trim: 0x7fd8ff },
    ],
  })
);

// Boats (style 'boat'): driven from the helm, with outboards or surface
// drives you trim yourself. Trim in (down) for the hole shot and the turns,
// trim out (up) on the plane for a higher bow, less drag and more speed and a
// taller rooster tail; too far out and the prop ventilates (the revs flare)
// and the hull porpoises. Masses include fuel and crew.
SKIS.push(
  {
    id: 'cat37', boat: 'cat37', style: 'boat',
    price: 160000,
    name: 'TWIN-HULL 37',
    tagline: 'Power catamaran · triple 425 hp outboards',
    blurb: 'A 37 ft centre-console power cat: grey topsides, a T-top bristling with rods, three big V8 outboards. Trim them out on the plane and it flies, with three rooster tails behind you.',
    L: 11.3, B: 3.45, mass: 8200,
    thrust: 56000, top: 34.5, jet: 30, // ~124 km/h trimmed out
    trimUp: 18 * DEG, trimDown: 6 * DEG, steerMax: 34 * DEG,
    turnR: 9, grip: 90, gMax: 1.55, slide: 0.55, sternBias: 1.05, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.5, bankMax: 0.32, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 2.8, drive: 'outboard', propRise: 0.18, tiltRise: 0.5, rooster: 1.8, cgAft: 0.22, trimLift: 0.1, holeLift: 3.2,
    drives: 3, idleRpm: 700, maxRpm: 6000, cyl: 8, supercharged: true,
    stats: { speed: 0.55, accel: 0.5, grip: 0.45, tricks: 0.05 },
    colorways: [{ name: 'Shark Grey', hull: 0x646d74, deck: 0xf3f3f0, accent: 0x9ea5aa, seat: 0x2b3a46, trim: 0x9ea5aa }],
  },
  {
    id: 'rib50', boat: 'rib50', style: 'boat',
    price: 260000,
    name: 'LONG LUNCH 50',
    tagline: 'Luxury RIB · twin 600 hp V12 outboards',
    blurb: 'A 50 ft luxury RIB: charcoal tubes, teak decks, cream sunpads and a hardtop, pushed by two V12 outboards. Big, soft riding and very quick for its size.',
    L: 15.2, B: 3.3, mass: 9600,
    thrust: 62000, top: 32.5, jet: 29, // ~117 km/h trimmed out
    trimUp: 16 * DEG, trimDown: 6 * DEG, steerMax: 30 * DEG,
    turnR: 10, grip: 85, gMax: 1.45, slide: 0.55, sternBias: 1.05, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.5, bankMax: 0.32, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 2.7, drive: 'outboard', propRise: 0.16, tiltRise: 0.5, rooster: 1.6, cgAft: 0.2, trimLift: 0.08, holeLift: 2.8,
    drives: 2, idleRpm: 650, maxRpm: 5800, cyl: 12, supercharged: false,
    stats: { speed: 0.5, accel: 0.45, grip: 0.45, tricks: 0.05 },
    colorways: [{ name: 'Charcoal / Teak', hull: 0xf6f6f4, deck: 0xb68558, accent: 0x2a2e33, seat: 0xece6d8, trim: 0xb68558 }],
  },
  {
    id: 'cigarette', boat: 'cigarette', style: 'boat',
    price: 420000,
    name: 'SCARPER 46',
    tagline: 'Go-fast · twin 1350 hp, surface drives',
    blurb: 'A 46 ft offshore go-fast: a nose that goes on forever, bronze and champagne paint and two monster engines on surface drives. Trim the drives out and it rides on a few feet of hull at 200 km/h.',
    L: 14.2, B: 2.75, mass: 7400,
    thrust: 66000, top: 55, jet: 40, // ~198 km/h trimmed out
    trimUp: 14 * DEG, trimDown: 5 * DEG, steerMax: 30 * DEG,
    turnR: 13, grip: 90, gMax: 1.7, slide: 0.5, sternBias: 1.1, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.5, bankMax: 0.32, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 2.4, drive: 'inboard', surface: true, propRise: 0.14, tiltRise: 0.3, propY: -0.4, rooster: 2.0, cgAft: 0.2, trimLift: 0.07, holeLift: 2.3,
    drives: 2, idleRpm: 800, maxRpm: 6200, cyl: 8, supercharged: true,
    stats: { speed: 0.85, accel: 0.75, grip: 0.4, tricks: 0.05 },
    colorways: [{ name: 'Bronze / Champagne', hull: 0x5a3214, deck: 0xd6bf8c, accent: 0xe8c068, seat: 0xf1ece0, trim: 0xe8c068 }],
  },
  {
    id: 'racer', boat: 'racer', style: 'boat',
    price: 650000,
    name: 'OFFSHORE RACER',
    tagline: 'Race boat · twin 1100 hp, stepped hull',
    blurb: 'A full offshore race boat in orange and yellow flames, on a stepped V hull with two seats and twin surface drives. 225 km/h, and it wants a delicate hand on the trim: too far out and it starts to dance.',
    L: 12.4, B: 2.55, mass: 4200,
    thrust: 52000, top: 63, jet: 44, // ~227 km/h trimmed out
    trimUp: 14 * DEG, trimDown: 5 * DEG, steerMax: 24 * DEG,
    turnR: 12, grip: 95, gMax: 1.9, slide: 0.5, sternBias: 1.1, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.5, bankMax: 0.32, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.6, drive: 'inboard', surface: true, propRise: 0.14, tiltRise: 0.3, propY: -0.4, rooster: 2.2, cgAft: 0.18, trimLift: 0.07, holeLift: 2.4,
    drives: 2, idleRpm: 900, maxRpm: 6800, cyl: 8, supercharged: true,
    stats: { speed: 0.95, accel: 0.85, grip: 0.5, tricks: 0.05 },
    colorways: [{ name: 'Race Orange / Flames', hull: 0xff6a13, deck: 0xffc21a, accent: 0xff3d0f, seat: 0xffd21f, trim: 0xff8a12 }],
  },
  {
    id: 'jetboat', boat: 'jetboat', style: 'boat',
    price: 95000,
    name: 'BLOWN JET BOAT',
    tagline: 'Jet boat · 900 hp supercharged, jet drive',
    blurb: 'A classic blown jet boat: a 21 ft white hull with a red stripe, a supercharged big block with the chrome blower sticking out the back, and a jet unit instead of a propeller, the same idea as a jet ski. Trim the nozzle up at speed and it throws the biggest rooster tail on the water.',
    L: 6.6, B: 2.25, mass: 1500,
    thrust: 21000, top: 41, jet: 46, // ~148 km/h
    trimUp: 12 * DEG, trimDown: 6 * DEG, steerMax: 30 * DEG,
    turnR: 4.5, grip: 70, gMax: 2.4, slide: 0.62, sternBias: 1.05, carve: 1.0, unhook: 0.45,
    leanTorque: 330, yawK: 2.2, bankK: 0.5, bankMax: 0.34, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.25, drive: 'jet', rooster: 3.2, cgAft: 0.15, trimLift: 0.08, holeLift: 4.5,
    drives: 1, idleRpm: 900, maxRpm: 7000, cyl: 8, supercharged: true,
    stats: { speed: 0.7, accel: 0.9, grip: 0.8, tricks: 0.15 },
    colorways: [{ name: 'White / Red Stripe', hull: 0xf6f6f4, deck: 0xe23a1f, accent: 0xff8a1e, seat: 0xf4f1ea, trim: 0xe23a1f }],
  },
  // ---- the Taipan: an 18 ft 6 pad-bottom speedboat with a 2.5 litre race
  // outboard set back on a jack plate. Light, low and very fast for its
  // size; it rides on the last metre of its bottom, so once it is trimmed out
  // and moving it rocks from chine to chine, harder the further out the trim
  // and the faster it goes (`chineWalk`, physics.js), until you bring the trim
  // back in. Trim does a lot on it: in, the bow is planted (`trimTuck`) and it
  // turns tighter but drags (`trimDrag`); out, it flies.
  {
    id: 'taipan', boat: 'taipan', style: 'boat',
    price: 280000,
    name: 'TAIPAN 185',
    tagline: 'Bullet boat · 450 hp V8 race outboard, pad hull',
    blurb: 'An 18 ft 6 bullet of a speedboat: hardly any freeboard, a long pointed foredeck, two bucket seats sunk into the deck and a 450 hp V8 race outboard hung out the back on a jack plate. The motor is so big for the boat that it sits back on it at rest with its bow in the air. It jumps out of the hole and runs 187 km/h. Trim it out and the bow climbs until only the last metre of the hull is in the water, with a tall rooster tail behind; and like any real bullet boat it rocks from side to side the whole way up there, so ease the trim back in when you want it steady. Trim it in and the bow digs in for the corners, but it costs you speed.',
    L: 5.64, B: 2.06, mass: 800,
    thrust: 11800, top: 52, jet: 48, // ~187 km/h trimmed out
    trimUp: 14 * DEG, trimDown: 5 * DEG, steerMax: 30 * DEG,
    turnR: 6.5, grip: 58, gMax: 1.75, slide: 0.55, sternBias: 1.08, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.2, bankK: 0.55, bankMax: 0.4, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 0.75, drive: 'outboard', propX: 0.86, propY: -0.57, propRise: 0.5, tiltRise: 0.2, rooster: 2, surface: true, tailTrim: 0.5, cgAft: 0.2, trimLift: 0.24, holeLift: 3.4, bowMax: 0.24, restPitch: 0.13, airHold: 3,
    chineWalk: 0.16, trimTuck: 0.085, trimDrag: 3,
    drives: 1, idleRpm: 700, maxRpm: 6400, cyl: 8, supercharged: false,
    stats: { speed: 0.82, accel: 0.9, grip: 0.5, tricks: 0.1 },
    colorways: [
      { name: 'Reef Blue / Black', hull: 0x0b0d10, deck: 0x1273d6, accent: 0xe0261c, seat: 0x15171a, trim: 0xe9edf0 },
      { name: 'Signal Red / White', hull: 0xf2f3f1, deck: 0xd1201c, accent: 0x15171a, seat: 0x1a1c1f, trim: 0x15171a },
      { name: 'Sunburst / Black', hull: 0x0b0d10, deck: 0xf5b301, accent: 0xf26a1b, seat: 0x15171a, trim: 0xf5b301 },
      { name: 'Violet / White', hull: 0xf2f3f1, deck: 0x6427d6, accent: 0x12b5bd, seat: 0xeceae4, trim: 0x6427d6 },
    ],
  },
  // ---- the Lumpy: a 19 ft low-profile jet boat from the seventies with a
  // big block out in the open and a camshaft far too big for it. `lope` turns
  // on the cam's idle (src/lope.js): it stumbles, catches and barks in a
  // quick lumpy beat, and the whole boat hops and rocks with it. Off idle it
  // cleans up and goes like any jet boat. (`engine`: the block's colour.)
  {
    id: 'lumpy', boat: 'lumpy', style: 'boat',
    price: 120000,
    name: 'LUMPY 19',
    tagline: 'Jet boat · 600 hp cammed V8, open headers',
    blurb: 'A 19 ft seventies jet boat, low and flat, in candy paint and pinstripes, with the motor out in the open: a big block V8 with a huge cam, a red air cleaner and eight chrome pipes swept up over the back. The cam is so big it can hardly idle. It stumbles, catches and barks in a quick lumpy beat, and the whole boat hops and rocks with every bark. Put your foot down and it cleans up into a hard open-pipe roar and 130 km/h, steering like a jet ski.',
    L: 5.8, B: 2.1, mass: 1250,
    thrust: 15500, top: 36.1, jet: 42, // ~130 km/h
    trimUp: 12 * DEG, trimDown: 6 * DEG, steerMax: 30 * DEG,
    turnR: 4.2, grip: 66, gMax: 2.3, slide: 0.64, sternBias: 1.05, carve: 1.0, unhook: 0.45,
    leanTorque: 330, yawK: 2.2, bankK: 0.5, bankMax: 0.34, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.25, drive: 'jet', rooster: 3.0, cgAft: 0.16, trimLift: 0.08, holeLift: 4.4,
    lope: 1.6, lopeRpm: 950, lopeEvery: 0.64, // (the cam: how hard the hull hops at idle, how far the revs jump with each bark, and the seconds between barks)
    drives: 1, idleRpm: 850, maxRpm: 5200, cyl: 8, supercharged: false,
    stats: { speed: 0.62, accel: 0.82, grip: 0.8, tricks: 0.15 },
    colorways: [
      { name: 'Sunburst / Candy Red', hull: 0xf5c211, deck: 0xa3121d, accent: 0xff8a1e, seat: 0x7b4a2d, trim: 0xf5c211, engine: 0x1767c9 },
      { name: 'Black / Flame Orange', hull: 0x101114, deck: 0xf0641a, accent: 0xffd23a, seat: 0x1b1c1f, trim: 0xf0641a, engine: 0xe2521a },
      { name: 'Lagoon Teal / Cream', hull: 0x0f8f8c, deck: 0xf1e7cf, accent: 0x0b4f58, seat: 0xf1e7cf, trim: 0x12b5bd, engine: 0xd9dde1 },
      { name: 'Candy Purple / Silver', hull: 0x5a1fb8, deck: 0xd5d8dc, accent: 0xff4fb4, seat: 0xeceae4, trim: 0x8a4dff, engine: 0x15171a },
    ],
  },
  // ---- the tinny: a light aluminium runabout with a big motor on the back.
  // `bash` turns on the bow-up stand (physics.js: bashStep): how steep it
  // holds, how hard it pops, and how fast the balance gets away from you.
  {
    id: 'tinny', boat: 'tinny', style: 'boat',
    price: 4500,
    name: 'BASHER TINNY',
    tagline: 'Aluminium tinny · 40 hp tiller outboard',
    blurb: 'A 13 ft pressed-tin runabout with a 40 on the back that is far too big for it. Get it on the plane, pull back and it stands straight up on its stern. Steer to keep it there, let go to slam it down, and pull back again on the bounce to go bigger.',
    L: 4.0, B: 1.62, mass: 330,
    thrust: 2900, top: 16.2, jet: 17, // ~58 km/h
    trimUp: 14 * DEG, trimDown: 6 * DEG, steerMax: 36 * DEG,
    turnR: 3.6, grip: 34, gMax: 1.35, slide: 0.55, sternBias: 1.08, carve: 0.95, unhook: 0.3,
    leanTorque: 1500, yawK: 1.7, bankK: 0.42, bankMax: 0.36, leanRate: 1.5, wheelieMax: 1.12, hop: 0.6, popK: 1,
    hullK: 0.92, drive: 'outboard', propX: 0.5, propY: -0.72, propRise: 0.12, tiltRise: 0.34, trimRate: 0.8, rooster: 0.75, cgAft: 0.2, trimLift: 0.07, holeLift: 4,
    bash: { hold: 1.06, step: 0.045, max: 1.24, kick: 2.15, push: 1, tip: 1 },
    drives: 1, idleRpm: 850, maxRpm: 5800, cyl: 3, supercharged: false,
    stats: { speed: 0.18, accel: 0.35, grip: 0.4, tricks: 0.9 },
    colorways: [
      { name: 'Bare Tin', hull: 0xb9bfc4, deck: 0x9aa1a6, accent: 0x2f6fd0, seat: 0x2a2e33, trim: 0xd9dde0 },
      { name: 'Bush Green', hull: 0x3d4a36, deck: 0x9aa1a6, accent: 0xe7b12c, seat: 0x23261f, trim: 0x23261f },
      { name: 'Blackout', hull: 0x17191c, deck: 0x2b2f33, accent: 0xff5a1f, seat: 0x101214, trim: 0xff5a1f },
    ],
  },
  {
    id: 'larrikin', boat: 'larrikin', style: 'boat',
    price: 2500,
    name: 'LARRIKIN 430',
    tagline: 'Alloy tinny · 15 hp four-stroke tiller',
    blurb: 'A 14 ft bare alloy tinny straight off the trailer: five long pressed strakes, a carpeted casting deck, bent-tube rails and a quiet silver 15 on the back. Wider and calmer than the Basher. It will rear up on its stern, but a 15 has not got the push to hold it there, so make the most of the bounce.',
    L: 4.3, B: 1.84, mass: 340,
    thrust: 2650, top: 13.6, jet: 15.5, // ~49 km/h
    trimUp: 14 * DEG, trimDown: 6 * DEG, steerMax: 36 * DEG,
    turnR: 3.8, grip: 34, gMax: 1.3, slide: 0.5, sternBias: 1.08, carve: 0.95, unhook: 0.3,
    leanTorque: 1560, yawK: 1.65, bankK: 0.4, bankMax: 0.34, leanRate: 1.4, wheelieMax: 1.08, hop: 0.6, popK: 1,
    hullK: 0.96, drive: 'outboard', propX: 0.5, propY: -0.72, propRise: 0.12, tiltRise: 0.34, trimRate: 0.8, rooster: 0.62, cgAft: 0.2, trimLift: 0.07, holeLift: 4,
    bash: { hold: 1.0, step: 0.04, max: 1.16, kick: 2.0, push: 0.6, tip: 0.85 },
    drives: 1, idleRpm: 800, maxRpm: 5600, cyl: 2, supercharged: false,
    stats: { speed: 0.14, accel: 0.3, grip: 0.42, tricks: 0.82 },
    colorways: [
      { name: 'Bare Alloy', hull: 0xbdbab2, deck: 0xb3b0a8, accent: 0xd3261d, seat: 0x34383c, trim: 0xd9d8d3 },
      { name: 'Reef Blue', hull: 0x1d4f8c, deck: 0xb3b0a8, accent: 0xf2f4f6, seat: 0x24282c, trim: 0xe6e9eb },
      { name: 'Storm Grey', hull: 0x4a5157, deck: 0xb3b0a8, accent: 0xf0a92b, seat: 0x1c1f22, trim: 0xf0a92b },
    ],
  },
  // ---- the Squall Cat: an inflatable racing catamaran, the kind raced
  // through the surf two up. Two fat tubes with a floor between them and a
  // race-tuned 90 on the back, 340 kg with its crew aboard. A real one runs
  // about 85 km/h; this one was asked for far quicker, so it does 140, and
  // everything the air does to it (tunnel.k, tunnel.blow) is moved up to
  // match: it floats and blows over at 1.65 times the speed a real one would.
  //   tunnel  the air between the tubes (physics.js: the tunnel's air): it
  //           carries part of the boat at speed, floats it off waves, and gets
  //           under it when the bow comes up. half: how far out the tubes are
  //           (of the beam), h: how far the floor is above their bottoms,
  //           k: floor area over twice the mass (x air density), c0: the
  //           cushion when level, c1: the push with the floor to the wind,
  //           arm: how far ahead of the middle it pushes (of the length)
  //           when it is level, aft: the same with the floor square to the
  //           wind, crew: how hard the two aboard throw their weight about in
  //           the air
  //   bash    it stands on its stern like a tinny, but it weighs less up
  //           front, so it comes up quicker (kick) and the crew put it down
  //           quicker (down); goMax: the most the gas can add to the kick, so
  //           it pops the same from half speed as flat out; back: how hard they
  //           can hold the bow down against the wind (flat out it is not
  //           enough, and it blows over backwards); soft: its tubes take the
  //           sting out of the slam
  {
    id: 'squall', boat: 'squall', style: 'boat',
    price: 80000,
    name: 'SQUALL CAT 420',
    tagline: 'Inflatable racing cat · race-tuned 90 hp two-stroke',
    blurb: 'A 4.2 m inflatable racing catamaran: two fat tubes, a floor between them and a race-tuned 90 hp two-stroke on a tiller. It weighs next to nothing, so it is at 100 km/h in about two seconds and runs 140 flat out. It turns flat and hard on its two tubes and floats off every wave on the air under it. Pull back and the bow pops up from half the speed a tinny needs, and it comes back down quicker too. Above 110 km/h the wind gets under the floor and blows it over backwards, so do not stand it up flat out.',
    L: 4.2, B: 2.0, mass: 340,
    thrust: 6000, top: 38.9, jet: 30, // ~140 km/h
    trimUp: 14 * DEG, trimDown: 6 * DEG, steerMax: 38 * DEG,
    turnR: 2.5, grip: 58, gMax: 2.3, slide: 0.6, sternBias: 1.05, carve: 1.0, unhook: 0.34,
    leanTorque: 1500, yawK: 2.0, bankK: 0.1, bankMax: 0.07, leanRate: 1.6, wheelieMax: 1.1, hop: 0.6, popK: 1,
    hullK: 0.8, drive: 'outboard', propX: 0.42, propY: -0.72, propRise: 0.12, tiltRise: 0.34, trimRate: 0.8, rooster: 0.85, cgAft: 0.2, trimLift: 0.06, holeLift: 1.6, planeV: 3.6,
    tunnel: { half: 0.375, h: 0.27, k: 0.00546, c0: 0.25, c1: 1.1, arm: 0.2, aft: 0.14, crew: 1, blow: 31.3 },
    bash: { hold: 1.0, step: 0.04, max: 1.18, kick: 2.2, goMax: 0.6, push: 0.45, tip: 0.8, back: 2.4, down: 1.7, soft: 0.7 },
    drives: 1, idleRpm: 950, maxRpm: 7000, cyl: 3, supercharged: false,
    stats: { speed: 0.66, accel: 0.93, grip: 0.85, tricks: 0.9 },
    colorways: [
      { name: 'Blackout / White', hull: 0x111315, deck: 0x2a2d31, accent: 0xf2f4f5, seat: 0x17191c, trim: 0xf2f4f5, cowl: 0x1d3f8f },
      { name: 'Race Red / Black', hull: 0xc8201c, deck: 0x1b1d20, accent: 0xf2f4f5, seat: 0x15171a, trim: 0x111315, cowl: 0x121416 },
      { name: 'Signal Yellow / Black', hull: 0xf2c21a, deck: 0x1b1d20, accent: 0x111315, seat: 0x15171a, trim: 0x111315, cowl: 0x121416 },
      { name: 'Surf Rescue Orange', hull: 0xf05a12, deck: 0x24272b, accent: 0xf2f4f5, seat: 0x15171a, trim: 0x1a3a7a, cowl: 0xe9ecee },
    ],
  },
  // ---- the really fast ones (and really expensive)
  {
    id: 'mx37', boat: 'mx37', style: 'boat',
    price: 5500000,
    name: 'LIGHTS OUT 43',
    tagline: 'Centre console · five 450 hp outboards',
    blurb: 'A 43 ft deep-V centre console in gloss black with a red and white interior, and five black and red 450 hp outboards across the transom, 2250 hp in all. Four bolster seats at the helm and five more on the bench aft, red T-top legs under a black hardtop with an open-array radar, horns and tower speakers. Trim the five up sitting still and they throw a wall of water; flat out it runs 240 km/h.',
    L: 13.1, B: 3.5, mass: 7200,
    thrust: 92000, top: 66.7, jet: 44, // ~240 km/h trimmed out
    trimUp: 14 * DEG, trimDown: 5 * DEG, steerMax: 26 * DEG,
    turnR: 12.5, grip: 100, gMax: 1.95, slide: 0.5, sternBias: 1.1, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.5, bankK: 0.5, bankMax: 0.32, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.9, drive: 'outboard', propRise: 0.18, tiltRise: 0.5, rooster: 2.0, cgAft: 0.2, trimLift: 0.08, holeLift: 2.8,
    drives: 5, idleRpm: 700, maxRpm: 6400, cyl: 8, supercharged: true,
    stats: { speed: 0.96, accel: 0.88, grip: 0.55, tricks: 0.05 },
    colorways: [{ name: 'Gloss Black / Red', hull: 0x0b0c0e, deck: 0x111214, accent: 0xc8141c, seat: 0xc8141c, trim: 0xd71920 }],
  },
  {
    id: 'jethydro', boat: 'jethydro', style: 'boat',
    price: 6500000,
    name: 'DRAG JET',
    tagline: 'Jet drag boat · 3000 hp blown hemi, jet drive',
    blurb: 'The blown jet boat turned up to the limit: a low 24 ft metal-flake blue hull, the driver sealed in a glass capsule up front, and behind them a nitro-burning hemi with a huge blower, bug-catcher scoop and chrome zoomie pipes. It hits 270 km/h, steers like a jet ski and throws a roost you can see from across the map.',
    L: 7.3, B: 2.3, mass: 1700,
    thrust: 46000, top: 75, jet: 50, // ~270 km/h
    trimUp: 12 * DEG, trimDown: 6 * DEG, steerMax: 26 * DEG,
    turnR: 6, grip: 78, gMax: 2.5, slide: 0.6, sternBias: 1.05, carve: 1.0, unhook: 0.45,
    leanTorque: 330, yawK: 2.3, bankK: 0.5, bankMax: 0.34, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.1, drive: 'jet', rooster: 3.8, cgAft: 0.14, trimLift: 0.07, holeLift: 4.2,
    drives: 1, idleRpm: 1100, maxRpm: 8200, cyl: 8, supercharged: true,
    stats: { speed: 0.98, accel: 1.0, grip: 0.75, tricks: 0.15 },
    colorways: [{ name: 'Metal-Flake Blue / Chrome', hull: 0x1546c8, deck: 0x0d2f8a, accent: 0xd9dde1, seat: 0x15171b, trim: 0xd9dde1 }],
  },
  {
    id: 'turbinecat', boat: 'turbinecat', style: 'boat',
    price: 9000000,
    name: 'TURBINE CAT',
    tagline: 'Offshore catamaran · twin 2800 hp turbines',
    blurb: 'A 50 ft offshore race catamaran with two helicopter turbines in the back: white and carbon with a red stripe, a closed jet-fighter canopy over the cockpit, the turbine intakes behind it and twin exhaust stacks over the transom. It rides on air in the tunnel between its two hulls at 290 km/h.',
    L: 15.2, B: 3.6, mass: 7800,
    thrust: 100000, top: 80.5, jet: 46, // ~290 km/h trimmed out
    trimUp: 12 * DEG, trimDown: 5 * DEG, steerMax: 22 * DEG,
    turnR: 16, grip: 105, gMax: 1.8, slide: 0.5, sternBias: 1.1, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.35, bankMax: 0.22, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 2.0, drive: 'inboard', surface: true, propRise: 0.14, tiltRise: 0.3, propY: -0.4, rooster: 2.3, cgAft: 0.18, trimLift: 0.06, holeLift: 2.2,
    drives: 2, idleRpm: 1800, maxRpm: 9000, cyl: 12, supercharged: false,
    stats: { speed: 1.0, accel: 0.9, grip: 0.5, tricks: 0.05 },
    colorways: [{ name: 'White / Carbon / Red', hull: 0xf4f5f3, deck: 0x1b1d22, accent: 0xd22a1f, seat: 0x15171b, trim: 0xd22a1f }],
  },
  {
    id: 'hydro', boat: 'hydro', style: 'boat',
    price: 15000000,
    name: 'UNLIMITED HYDROPLANE',
    tagline: 'Unlimited hydro · 3000 hp turbine, three-point',
    blurb: 'The fastest thing on the water: an unlimited hydroplane that touches it in three places, the tips of its two sponsons and the propeller. A turbine behind the cockpit, a tail wing on two fins and a rooster tail taller than a house. 330 km/h, and it wants a gentle hand: turn too hard at full speed and it skates wide.',
    L: 9.4, B: 3.4, mass: 3100,
    thrust: 70000, top: 91.7, jet: 50, // ~330 km/h trimmed out
    trimUp: 12 * DEG, trimDown: 5 * DEG, steerMax: 18 * DEG,
    turnR: 18, grip: 90, gMax: 1.7, slide: 0.58, sternBias: 1.05, carve: 0.95, unhook: 0.4,
    leanTorque: 330, yawK: 2.4, bankK: 0.3, bankMax: 0.18, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 1.3, drive: 'inboard', surface: true, propRise: 0.14, tiltRise: 0.06, propY: -0.36, rooster: 3.4, cgAft: 0.16, trimLift: 0.05, holeLift: 2.0,
    drives: 1, idleRpm: 2000, maxRpm: 9500, cyl: 12, supercharged: false,
    stats: { speed: 1.0, accel: 0.95, grip: 0.45, tricks: 0.05 },
    colorways: [{ name: 'White / Navy / Red', hull: 0xf6f7f9, deck: 0x14264d, accent: 0xd22a1f, seat: 0x15171b, trim: 0xd22a1f }],
  },
  {
    id: 'cruise', boat: 'cruise', style: 'boat',
    price: 25000000,
    was: 10000000, // (the lowest it ever sold for: what the cheat check counts it at)
    name: 'CRUISE SHIP',
    tagline: 'Cruise ship · 150 m, twin pods',
    blurb: 'Your own 150 m cruise ship: eight decks of balconies, a pool deck with a water slide, lifeboats down both sides and a bridge with wings. It takes a long time to get going and a lot of room to turn, and its wake is the biggest thing on the water.',
    L: 150, B: 22, mass: 9000000,
    thrust: 5000000, top: 15, jet: 16, // ~54 km/h (29 knots)
    trimUp: 0, trimDown: 0, steerMax: 35 * DEG,
    turnR: 55, grip: 90, gMax: 0.2, slide: 0.5, sternBias: 1.0, carve: 0.95, unhook: 0.6,
    leanTorque: 330, yawK: 7, bankK: 0.12, bankMax: 0.05, leanRate: 0.4, wheelieMax: 0, hop: 0, popK: 1,
    hullK: 26, linDrag: 0.01, drive: 'inboard', propY: -4.2, propRise: 0, tiltRise: 0, rooster: 0.3, cgAft: 0, trimLift: 0, holeLift: 0, pitchK: 30,
    drives: 2, idleRpm: 300, maxRpm: 900, cyl: 16, supercharged: false,
    stats: { speed: 0.2, accel: 0.05, grip: 0.3, tricks: 0 },
    colorways: [{ name: 'Ocean White', hull: 0xf6f7f9, deck: 0xd9cdb5, accent: 0x1d2a44, seat: 0x1d2a44, trim: 0x1d2a44 }],
  }
);

// the 4WDs ride in the same list (garage, shop, saves and online all work the
// same); `car` holds what src/carphysics.js runs on
SKIS.push(...CARS);
// (and the dirt bikes: `car.bike` marks them; src/bikephysics.js and
// src/bikemodel.js)
SKIS.push(...BIKES);


// TRIM-X kits (bought per ski): more trim range for a taller rooster tail.
// The Shenanigan has stage 1 built in. Stand-ups have no trim to extend.
export const TRIMX = [
  { name: 'STOCK' },
  { name: 'TRIM-X STAGE 1', price: 3000, trimUp: 17, rooster: 1.3 },
  { name: 'TRIM-X STAGE 2', price: 9000, trimUp: 25, rooster: 1.75 },
];
export const trimxBase = (spec) => (spec.standup || spec.boat || spec.car ? -1 : spec.trixx ? 1 : 0);
export function tunedSpec(spec, stage) {
  const base = trimxBase(spec);
  if (base < 0 || stage <= base) return spec;
  const k = TRIMX[stage];
  return { ...spec, trimUp: Math.max(spec.trimUp, (k.trimUp + (spec.trixx ? 5 : 0)) * DEG), rooster: k.rooster * (spec.trixx ? 1.1 : 1), trimx: stage };
}

export const skiById = (id) => SKIS.find((s) => s.id === id) || SKIS[0];
