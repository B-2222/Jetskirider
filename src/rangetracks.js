// The tracks of the IRONBARK RANGE. Each is a line of points from the camp
// and back: [x, z, grade, notes] is the straight leg that leaves that point
// (the corners are rounded off). Grade is rise over run: 0.2 is 11 degrees,
// 0.4 is 22, 0.6 is 31. The notes say what is cut into the leg: see
// rangeland.js ev() and dress(). Legs given the very same notes are one
// stretch.
//
// +x east, +z south. The camp is at (0, 300).

// ------------------------------------------------------------ BLUE: forest
// Up the middle valley through tall wet forest on orange clay, along the
// top, and back down the east side past the granite.
const WASH1 = { washout: 0.8, wide: 3.1, sides: 0.7, wet: 1, mu: 0.7, name: 'THE WASHAWAY', sub: 'Straddle the gutters', gate: true };
const WASH2 = { washout: 0.92, wide: 3.2, sides: 0.9, wet: 1, mu: 0.66, gate: true };
const WASH3 = { washout: 0.9, wide: 3.1, sides: 0.9, wet: 1, mu: 0.68, gate: true };
const HEARTBREAK = { ruts: 0.24, wide: 2.8, mu: 0.74, name: 'HEARTBREAK HILL', sub: 'Low range. Do not stop.', gate: true };
const SLIDE = { ruts: 0.2, mu: 0.7, name: 'THE SLIDE', sub: 'Low first. Stay off the brakes.', gate: true };
// (20 m in: level, then the floor falls 2.7 m into the bog, runs flat under
// the water, and ramps back out)
const CHUTE = { slot: 1.32, pond: 1.2, wet: 1, fade: 7, off: 20, len: 43.5, prof: [[29, -0.03], [5.5, -0.5], [13, 0], [9, 0.2], [7, 0.02]], name: 'THE CHUTE', sub: 'Deep water. Snorkel only.', gate: true };

const WASHAWAY = {
  id: 'washaway',
  name: 'Washaway',
  grade: 'blue',
  surf: 'clay',
  w: 2.3,
  r: 34,
  pay: 30000,
  par: [640, 550, 470], // seconds: bronze, silver, gold
  min: 130, // (no car gets round quicker: the server does not believe a faster finish)
  deep: 1.1, // (the bog hole: metres of water. An engine without a snorkel drowns)
  blurb: 'Clay ruts, washouts between the granite, Heartbreak Hill and the Chute into the bog hole.',
  pts: [
    [-12, 277, 0],
    [-12, 200, 0.03, { bars: 0.28 }],
    [-70, 110, 0.05],
    [-60, 0, 0.06, { ruts: 0.15 }],
    [-130, -90, 0.14, WASH1],
    [-150, -230, 0.08, { twist: 0.36 }],
    [-230, -300, 0.2, WASH2],
    [-250, -420, 0.04, { camber: 0.2 }],
    [-180, -500, 0.03],
    [-190, -540, 0.43, HEARTBREAK],
    [-215, -640, 0.02],
    [-200, -700, 0, { bars: 0.32 }],
    [-60, -760, -0.02, { bars: 0.38 }],
    [120, -740, -0.05],
    [260, -660, -0.3, SLIDE],
    [300, -560, -0.05],
    [380, -480, -0.04, CHUTE],
    [370, -380, -0.04, { twist: 0.4 }],
    [300, -290, -0.16, WASH3],
    [250, -170, -0.05],
    [170, -90, -0.08, { bars: 0.34 }],
    [160, 30, -0.08],
    [100, 120, -0.07],
    [40, 200, 0],
    [30, 277, 0, { y: 6 }],
  ],
};

// ------------------------------------------------------------ GREEN: sand
// (pace: the speed a stretch wants, m/s; the test driver reads it)
const SOFTY = { soft: 1, bumps: 0.13, ruts: 0.16, wide: 3, mu: 0.56, rr: 0.11, pace: 14, name: 'THE BIG SOFTY', sub: 'Momentum. Keep your foot in.', gate: true };
const BANKSIA = {
  id: 'banksia',
  name: 'Banksia Run',
  grade: 'green',
  surf: 'sand',
  w: 2.5,
  r: 42,
  pay: 12000,
  par: [600, 520, 450],
  min: 100,
  blurb: 'Fast white sand under the gums, whoops, and one long soft hill that needs a run-up.',
  pts: [
    [-49, 302, 0],
    [-130, 302, 0.02],
    [-260, 250, 0.02, { whoops: 0.1 }],
    [-420, 270, 0.01, { bars: 0.3 }],
    [-560, 200, 0.03, { soft: 1 }],
    [-700, 220, 0.02, { whoops: 0.12 }],
    [-820, 130, 0.04],
    [-900, 0, 0.3, SOFTY],
    [-930, -180, 0],
    [-900, -260, -0.02, { bars: 0.36 }],
    [-760, -330, -0.04],
    [-600, -300, -0.12, { whoops: 0.14, soft: 1 }],
    [-480, -380, -0.05, { camber: 0.16 }],
    [-390, -300, -0.06, { soft: 1 }],
    [-400, -170, -0.04, { whoops: 0.12 }],
    [-500, -60, -0.03, { bars: 0.3 }],
    [-440, 60, -0.06],
    [-300, 120, -0.06],
    [-200, 200, -0.05],
    [-110, 262, 0],
    [-60, 290, 0, { y: 6 }],
  ],
};

// ------------------------------------------------------------ BLACK: rock
const RUBBLE = { surf: 'rock', rocks: 1, sides: 1, wide: 2.8, name: 'THE RUBBLE', sub: 'A wheel on every rock', gate: true };
// (steps: the length of each ledge; its height is that times the grade.
// face: the run of each ledge's sloped front)
const STAIRS = { surf: 'rock', steps: 1.9, face: 0.14, sides: 1.2, wide: 2.8, off: 20, len: 26.6, prof: [[20, 0.05], [26.6, 0.16]], name: 'THE STAIRCASE', sub: 'Every diff locked', gate: true };
const SHELVES = { surf: 'rock', slick: 0.8, wide: 3.4 };
const FALLS = { surf: 'rock', steps: 4.5, face: 0.5, skew: 0.3, sides: 1.2, wide: 2.9, off: 30, len: 27, prof: [[30, 0.05], [27, 0.18]], name: 'THE WATERFALL', sub: 'One wheel at a time', gate: true };
const STAIRCASE = {
  id: 'staircase',
  name: "Devil's Staircase",
  grade: 'black',
  surf: 'clay',
  w: 2.4,
  r: 30,
  pay: 70000,
  par: [720, 610, 520],
  min: 150,
  blurb: 'Boulder fields, ledges and smooth rock shelves split by cracks. Every diff locked.',
  pts: [
    [49, 298, 0],
    [140, 298, 0.04, { bars: 0.3 }],
    [290, 240, 0.05],
    [430, 250, 0.08, RUBBLE],
    [540, 180, 0.05, STAIRS],
    [600, 90, 0.06, SHELVES],
    [720, 40, 0.05, { surf: 'rock', rocks: 0.6, sides: 1 }],
    [800, -70, 0.1, { surf: 'rock', rocks: 0.8, sides: 1 }],
    [790, -200, 0.05, { surf: 'rock', slick: 0.9, wide: 3.4 }],
    [880, -300, 0.05, FALLS],
    [850, -430, 0, { surf: 'rock', slick: 0.5 }],
    [730, -470, -0.2, { surf: 'rock', steps: 2, face: 0.3, sides: 1 }],
    [620, -400, -0.08, { surf: 'rock', rocks: 0.7, sides: 1 }],
    [560, -280, -0.06, { surf: 'rock', slick: 0.7, wide: 3.2 }],
    [460, -200, -0.1, { washout: 0.9, wide: 3.1, sides: 0.9 }],
    [460, -60, -0.06],
    [380, 60, -0.05],
    [270, 170, -0.04],
    [130, 250, 0],
    [60, 292, 0, { y: 6 }],
  ],
};

export const TRAILS = [BANKSIA, WASHAWAY, STAIRCASE];

// ------------------------------------------------------------ what a finish pays
// (course.js pays it, and the server works the same sum out for itself from
// the save: server/src/save-rules.js. Change the pay, the medal times or
// anything below, and the server has to be deployed with the game.)
// A medal time pays more...
export const TRACK_BONUS = [1.1, 1.25, 1.5]; // bronze, silver, gold
// ...and a track pays in full once a week (Monday to Sunday, Perth time, as
// the leaderboards run). The second finish of the same track that week pays
// half, the third to the ninth a fifth, and from the tenth on a tenth.
// n: finishes of it already this week
export const trackRepeat = (n) => (n < 1 ? 1 : n < 2 ? 0.5 : n < 9 ? 0.2 : 0.1);
export const trackMedal = (T, time) => {
  let medal = -1;
  if (T.par) for (let k = 0; k < 3; k++) if (time <= T.par[k]) medal = k;
  return medal;
};
export const trackPay = (T, medal, n = 0, star = 1) => Math.round(T.pay * (medal >= 0 ? TRACK_BONUS[medal] : 1) * trackRepeat(n) * star);
