// THE JUMP PARK: big freestyle jumps for the dirt bikes, on the heath east
// of the MX track on the Turquoise Coast. Four straights that snake back
// and forth, one big jump on each, a tall berm at every end to bring you
// round at the same pace each time (so the same run-up throws you the same
// distance), and a short leg home.
//
//   1 THE LONG SHOT   long and low: flat out at a gentle lip, a long way
//   2 WHIP TABLE      short and steep: up, hang it sideways, down
//   3 KANGA KICKER    a steep lip over a real gap: time for a flip
//   4 MOONSHOT        the big one: three seconds in the air
//
// Only the plan lives here. mxtrack.js turns it into ground (the same
// class that lays out the MX track), jumpscene.js puts up the flags.

// half the dirt's width; how far a jump's sides may run out
export const PARK_W = 5.5;
const R = 20; // the berms' radius

// from the west end of the first straight, heading east; z grows towards
// the sea, so the straights step north as they snake
const START = { x: 30, z: -170, dx: 1, dz: 0 };
const PLAN = [
  ['S', 195], // 0 THE LONG SHOT
  ['R', R, 180], // 1
  ['S', 134], // 2 WHIP TABLE, then three rollers
  ['L', R, 180], // 3
  ['S', 195], // 4 KANGA KICKER
  ['R', R, 180], // 5
  ['S', 256], // 6 MOONSHOT
  ['R', R, 90], // 7
  ['S', 80], // 8 the leg home
  ['R', R, 90], // 9 onto the first straight
];
// the jumps: which straight, how far along it the take-off starts, the
// take-off's curve (radius, and the angle it leaves at), the gap to the
// landing's knuckle, how much higher than the lip the landing stands, how
// far the dirt between them sits below (the whole way down: a real gap),
// the landing's slope and the hollow it runs out into
const FEAT = [
  { seg: 0, at: 80, kind: 'jump', name: 'THE LONG SHOT', send: 26, R: 30, ang: 20, gap: 31, rise: 0.3, sag: 0.8, top: 2, kR: 14, down: 13, dip: 1.6, runR: 34, out: 26 },
  { seg: 2, at: 12, kind: 'jump', name: 'WHIP TABLE', send: 17, R: 24, ang: 24, gap: 13, rise: 0, sag: 0.9, top: 2, down: 16, dip: 0.8, runR: 16, out: 14 },
  { seg: 2, at: 78, kind: 'roller', n: 3, len: 10, h: 1.0 },
  { seg: 4, at: 60, kind: 'jump', name: 'KANGA KICKER', send: 26.2, R: 30, ang: 31, gap: 40, rise: 1.0, sag: 9, top: 2, down: 22, dip: 3.0, runR: 26, out: 26 },
  { seg: 6, at: 84, kind: 'jump', name: 'MOONSHOT', send: 29.5, R: 44, ang: 35, gap: 52, rise: 1.2, sag: 9, top: 2, down: 26, dip: 2.5, runR: 30, out: 28 },
];

export const JUMP_PARK = {
  name: 'DUSTBOWL JUMP PARK',
  start: START,
  plan: PLAN,
  feat: FEAT,
  line: null,
  cps: [],
  paddock: null,
  hw: PARK_W,
  big: true,
  side: 14,
  smooth: 40,
  bermMax: 2.5,
  bermK: 60,
  // where you're dropped: on the first straight, facing down it
  spawn: { seg: 0, at: 6 },
};
