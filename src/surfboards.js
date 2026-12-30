// The surfboards: the four everyone has, and the ones the surf shop sells.
// Pure JS (no three.js): the game rides them (surfing.js), draws them
// (surfmodel.js, surfshop.js) and sells them, and the server reads their
// prices from here (cosmetics.js itemOf('board', id)).
//
// A board you buy is kept in your save with your style items, as
// 'board:<id>'. The one you ride is remembered on the device ('surf-board').

const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// L, W, T: length, width, thickness (m); vol: litres. paddle: a flat-out
// paddle (m/s; sprints measured on surfers are 1.8 to 1.9). lean: the hardest
// rail angle (tan of it is the most g a turn can pull). rail: seconds from
// rail to rail. drag: planing drag (per metre). pivot: how much weight on
// the tail tightens a turn. spin: in the air (rad/s). top: how fast it goes
// down the line on a steep face (m/s over the wave). pearl: how easily the
// nose digs on a steep drop (not used any more). feet: where your back and
// front foot go (m from the middle). flip: end over end in the air (rad/s; a
// longboard doesn't). pick: how early a wave picks it up as you paddle in
// (volume and length: the bigger the board, the gentler the face it gets
// going on).
//
// What the shop's boards have more of (left out, a board has none of it, as
// the four free ones always rode):
//   turn: how tight it carves (x the turn it comes round at)
//   pump: what a pump off the face gives (x)
//   pop: how hard it leaves the lip (x the speed upward; the height goes
//     with the square of it)
//   stick: how much it forgives a landing (0..1): further off line, harder
//     down, more tipped over, and still ridden away clean
//   tube: in the barrel (0..1): the foam ball holds it back less, and it
//     answers quicker to weight forward and back, so you can sit deeper and
//     still come out
//   hold: on a big wave (0..1): faster down a big face, and it brings you up
//     sooner after a fall
// price: what it costs in the surf shop (none: everyone has it). art, accent,
// accent2, gloss: how it is painted (boardPaint). tier: 1 club, 2 pro, 3 the
// treasures (what the server allows a board's owner to earn goes by its
// tier: LIFT, at the end of this file).
export const BOARDS = [
  {
    id: 'short', name: "6'0\" SHORTBOARD", short: 'SHORTBOARD', L: 1.83, W: 0.49, T: 0.062, vol: 28, fins: 3, tail: 'squash',
    nose: 0.3, rocker: [0.13, 0.065], top: 13, paddle: 1.8, lean: 58 * DEG, rail: 0.2, drag: 0.026, pivot: 1, spin: 8.2, flip: 7.8, pick: 0.85, pearl: 1, duck: true,
    feet: [-0.5, 0.12], deck: 0xf2efe6, rails: 0x2f80c8, pad: 0x26292e,
    about: 'Quick from rail to rail and the tightest turns. Harder to catch waves on.',
  },
  {
    id: 'fish', name: "5'8\" FISH", short: 'FISH', L: 1.73, W: 0.535, T: 0.066, vol: 34, fins: 2, tail: 'swallow',
    nose: 0.36, rocker: [0.09, 0.045], top: 14, paddle: 1.9, lean: 52 * DEG, rail: 0.25, drag: 0.021, pivot: 0.8, spin: 7.2, flip: 6.8, pick: 1.0, pearl: 0.85, duck: true,
    feet: [-0.46, 0.13], deck: 0xf7e7c4, rails: 0xe0663a, pad: 0x3a2c24,
    about: 'Wide and flat: fast down the line and easy to catch waves. Skates in the big ones.',
  },
  {
    id: 'step', name: "6'10\" STEP-UP", short: 'STEP-UP', L: 2.08, W: 0.49, T: 0.07, vol: 38, fins: 3, tail: 'pin',
    nose: 0.26, rocker: [0.15, 0.075], top: 13.5, paddle: 1.95, lean: 55 * DEG, rail: 0.28, drag: 0.024, pivot: 0.75, spin: 6.0, flip: 5.6, pick: 1.0, pearl: 0.55, duck: true,
    feet: [-0.6, 0.12], deck: 0xeef2f4, rails: 0x1d2d44, pad: 0x1b1d20, hold: 0.25,
    about: 'Longer, with a pin tail and more rocker: for the big sets and late drops.',
  },
  {
    id: 'long', name: "9'2\" LONGBOARD", short: 'LONGBOARD', L: 2.79, W: 0.57, T: 0.076, vol: 72, fins: 1, tail: 'square',
    nose: 0.46, rocker: [0.11, 0.05], top: 11.5, paddle: 2.2, lean: 40 * DEG, rail: 0.55, drag: 0.027, pivot: 0.45, spin: 3.2, flip: 0, pick: 1.4, pearl: 0.7, duck: false,
    feet: [-0.78, 0.0], deck: 0xf4ead8, rails: 0x3f8f6b, pad: null, nose10: true,
    about: 'Catches anything and glides. Walk to the nose (hold W while you trim) to hang ten.',
  },

  // ------------------------------------------------------------ the surf shop
  // Club boards: one thing each does better than anything free.
  {
    id: 'skipjack', name: "5'6\" SKIPJACK TWIN", short: 'SKIPJACK', price: 120000, tier: 1, L: 1.68, W: 0.53, T: 0.064, vol: 31, fins: 2, tail: 'swallow',
    nose: 0.36, rocker: [0.085, 0.04], top: 14.8, paddle: 1.9, lean: 54 * DEG, rail: 0.23, drag: 0.02, pivot: 0.85, spin: 7.6, flip: 7.0, pick: 1.0, pearl: 0.85, duck: true,
    turn: 1.04, pump: 1.15,
    feet: [-0.45, 0.13], deck: 0xfbe9b0, rails: 0x1f7a6d, pad: 0x24413c, art: 'bands', accent: 0xe2533a, accent2: 0x1f7a6d,
    about: 'A twin fin that flies. The fastest of the club boards, and every pump gives more.',
  },
  {
    id: 'galah', name: "5'9\" GALAH", short: 'GALAH', price: 200000, tier: 1, L: 1.75, W: 0.48, T: 0.058, vol: 26, fins: 3, tail: 'squash',
    nose: 0.31, rocker: [0.14, 0.07], top: 13.3, paddle: 1.8, lean: 58 * DEG, rail: 0.19, drag: 0.026, pivot: 1.05, spin: 9.2, flip: 8.6, pick: 0.85, pearl: 1, duck: true,
    pop: 1.06, stick: 0.25,
    feet: [-0.48, 0.12], deck: 0xf3a6b8, rails: 0x8d949c, pad: 0x4a4e55, art: 'fade', accent: 0xfdf3f0,
    about: 'Pink and grey like the bird, and as cheeky. Pops higher, spins quicker and forgives a rough landing.',
  },
  {
    id: 'petrel', name: "7'0\" PETREL", short: 'PETREL', price: 300000, tier: 1, L: 2.13, W: 0.485, T: 0.068, vol: 40, fins: 3, tail: 'pin',
    nose: 0.25, rocker: [0.155, 0.08], top: 14.2, paddle: 2.05, lean: 55 * DEG, rail: 0.27, drag: 0.023, pivot: 0.75, spin: 6.2, flip: 5.8, pick: 1.12, pearl: 0.5, duck: true,
    hold: 0.5, tube: 0.25,
    feet: [-0.62, 0.12], deck: 0xdfe5ea, rails: 0x23364f, pad: 0x1b1d20, art: 'stripe', accent: 0xf2c230,
    about: 'A semi-gun for the days the free boards feel small. Paddles in early and holds its speed down a big face.',
  },
  {
    id: 'oldmate', name: "9'6\" OLD MATE", short: 'OLD MATE', price: 600000, tier: 2, L: 2.9, W: 0.585, T: 0.078, vol: 80, fins: 1, tail: 'square',
    nose: 0.47, rocker: [0.105, 0.05], top: 12.7, paddle: 2.4, lean: 44 * DEG, rail: 0.46, drag: 0.025, pivot: 0.55, spin: 3.6, flip: 0, pick: 1.55, pearl: 0.7, duck: false,
    turn: 1.15, pump: 1.2, hold: 0.2, nose10: true,
    feet: [-0.8, 0.0], deck: 0xc98a4b, rails: 0x6b3f1c, pad: null, art: 'stripe3', accent: 0xf4ead8, gloss: 0.5,
    about: 'A timber log that catches a ripple. Faster and looser than the free longboard, and made for the nose.',
  },
  // Pro boards: built for one job, and far better at it.
  {
    id: 'razorback', name: "5'11\" RAZORBACK", short: 'RAZORBACK', price: 900000, tier: 2, L: 1.8, W: 0.475, T: 0.058, vol: 26.5, fins: 3, tail: 'squash',
    nose: 0.3, rocker: [0.135, 0.07], top: 14, paddle: 1.85, lean: 62 * DEG, rail: 0.15, drag: 0.024, pivot: 1.2, spin: 8.6, flip: 8.0, pick: 0.88, pearl: 1, duck: true,
    turn: 1.18, pump: 1.2, pop: 1.03, stick: 0.15, grip: 1,
    feet: [-0.49, 0.12], deck: 0x15181c, rails: 0xd62828, pad: 0x2a2d33, art: 'spine', accent: 0xd62828, gloss: 0.6,
    about: 'Carves like it is on rails. Rail to rail in a blink, a far tighter turn than any free board, and it holds the face at the top for a snap where other boards hop off.',
  },
  {
    id: 'willy', name: "5'8\" WILLY-WILLY", short: 'WILLY-WILLY', price: 1500000, tier: 2, L: 1.73, W: 0.485, T: 0.057, vol: 25.5, fins: 3, tail: 'squash',
    nose: 0.32, rocker: [0.14, 0.072], top: 13.8, paddle: 1.82, lean: 59 * DEG, rail: 0.17, drag: 0.025, pivot: 1.1, spin: 10.2, flip: 9.4, pick: 0.86, pearl: 1, duck: true,
    turn: 1.08, pop: 1.12, stick: 0.55,
    feet: [-0.47, 0.12], deck: 0xfaf6ee, rails: 0xff7a1a, pad: 0x2b2f36, art: 'swirl', accent: 0xff7a1a, accent2: 0x12a3a0,
    about: 'Named for the whirlwind. Leaves the lip a quarter higher, spins a quarter quicker, and rides away from landings that would throw you off another board.',
  },
  {
    id: 'keyhole', name: "6'3\" KEYHOLE", short: 'KEYHOLE', price: 2000000, tier: 2, L: 1.905, W: 0.47, T: 0.06, vol: 29, fins: 3, tail: 'pin',
    nose: 0.27, rocker: [0.145, 0.07], top: 14.6, paddle: 1.95, lean: 57 * DEG, rail: 0.2, drag: 0.023, pivot: 0.9, spin: 7.4, flip: 7.0, pick: 1.0, pearl: 0.6, duck: true,
    turn: 1.04, tube: 0.7, hold: 0.4,
    feet: [-0.54, 0.12], deck: 0x0f4c5c, rails: 0xe9d8a6, pad: 0x0b2a33, art: 'ring', accent: 0xe9d8a6, gloss: 0.5,
    about: 'A barrel board. The foam ball has far less hold on it, so you can sit deep in the tube and still make it out.',
  },
  // (its id is from the name it had first: a real gun board is called that)
  {
    id: 'bombora', name: "7'10\" ROARING FORTY", short: 'ROARING FORTY', price: 2500000, tier: 2, L: 2.39, W: 0.5, T: 0.072, vol: 50, fins: 3, tail: 'pin',
    nose: 0.22, rocker: [0.17, 0.085], top: 15.6, paddle: 2.3, lean: 53 * DEG, rail: 0.3, drag: 0.022, pivot: 0.7, spin: 5.0, flip: 4.6, pick: 1.35, pearl: 0.4, duck: true,
    tube: 0.5, hold: 1,
    feet: [-0.68, 0.12], deck: 0xb21e2b, rails: 0xf5efe0, pad: 0x1b1d20, art: 'stripe', accent: 0xf5efe0, gloss: 0.5,
    about: 'A big-wave gun for The Bombie. Gets in before the wave stands up, runs flat out down a giant face, and brings you up fast when it goes wrong.',
  },
  // The treasures.
  {
    id: 'southerly', name: "6'0\" SOUTHERLY", short: 'SOUTHERLY', price: 7500000, tier: 3, L: 1.83, W: 0.478, T: 0.059, vol: 27.5, fins: 3, tail: 'squash',
    nose: 0.3, rocker: [0.135, 0.068], top: 15, paddle: 2.0, lean: 61 * DEG, rail: 0.16, drag: 0.022, pivot: 1.15, spin: 9.8, flip: 9.0, pick: 1.02, pearl: 1, duck: true,
    turn: 1.14, pump: 1.25, pop: 1.1, stick: 0.5, tube: 0.5, hold: 0.5, grip: 0.6,
    feet: [-0.5, 0.12], deck: 0xe9f1f7, rails: 0x0b3d91, pad: 0x101a2e, art: 'chevron', accent: 0x0b3d91, accent2: 0x35b6ff, gloss: 0.7,
    about: 'The pro model: close to the Razorback in a turn, the Willy-Willy in the air and the Keyhole in the barrel, all in one board.',
  },
  {
    id: 'opal', name: "6'1\" BLACK OPAL", short: 'BLACK OPAL', price: 25000000, tier: 3, L: 1.85, W: 0.48, T: 0.059, vol: 28, fins: 3, tail: 'squash',
    nose: 0.3, rocker: [0.136, 0.068], top: 16, paddle: 2.15, lean: 63 * DEG, rail: 0.14, drag: 0.02, pivot: 1.25, spin: 11, flip: 10, pick: 1.2, pearl: 1, duck: true,
    turn: 1.2, pump: 1.35, pop: 1.18, stick: 0.8, tube: 0.9, hold: 1, grip: 0.8,
    feet: [-0.5, 0.12], deck: 0x0a0b12, rails: 0x14b89c, pad: 0x05060a, art: 'opal', accent: 0x1de9b6, accent2: 0xff4fa3, gloss: 1, glow: 0.3, finC: 0x2de2c5,
    about: 'One of a kind. The fastest, the tightest in a turn, the highest in the air and the deepest in the barrel: the best board there is.',
  },
];
export const boardById = (id) => BOARDS.find((b) => b.id === id) || BOARDS[0];
// one the shop sells (null: no such board, or a free one)
export const shopBoard = (id) => BOARDS.find((b) => b.id === id && b.price > 0) || null;
export const SHOP_BOARDS = BOARDS.filter((b) => b.price > 0);
export const TIERS = ['', 'CLUB', 'PRO', 'TREASURE'];

// a long board: it turns, pops up and comes round like one (surfing.js)
export const isLong = (b) => b.L > 2.4;

// --- the board's outline (shared by the model and the shop's drawing)
// u: 0 at the tail, 1 at the nose. Half its width there, m
export function halfWidth(b, u) {
  const tail = b.tail === 'pin' ? 0.2 : b.tail === 'swallow' ? 0.4 : b.tail === 'square' ? 0.42 : 0.34;
  if (u <= 0.48) {
    const k = u / 0.48;
    return (b.W / 2) * lerp(tail, 1, Math.pow(Math.sin((k * Math.PI) / 2), 0.8));
  }
  const k = (u - 0.48) / 0.52;
  // (a round longboard nose stays wide until near the end)
  const p = 2.0 + 4 * b.nose;
  return (b.W / 2) * Math.pow(Math.max(0, 1 - Math.pow(k, p)), 0.55 + 0.25 * (1 - b.nose));
}

// --- how good a board is at each thing, 1 to 10, for the shop's bars. Worked
// out from the numbers the physics uses, so a bar can never say what the
// board does not do. The free shortboard is the yardstick: 5 for carving and
// airs, 3 in the barrel.
const bar = (raw, lo, mid, hi, at = 5) => Math.round(10 * clamp(raw < mid ? lerp(1, at, (raw - lo) / (mid - lo)) : lerp(at, 10, (raw - mid) / (hi - mid)), 1, 10)) / 10;
export function rate(b) {
  const long = isLong(b);
  const turn = (long ? 1.9 : 3.3) * (b.turn || 1);
  const pop = b.pop || 1;
  return {
    speed: bar(b.top, 11, 13, 16, 4.5),
    carve: bar(0.45 * (turn / 3.3) + 0.35 * (0.2 / b.rail) + 0.2 * (b.lean / (58 * DEG)) + 0.08 * (b.grip || 0), 0.5, 1, 1.42),
    air: bar(0.4 * pop * pop + 0.3 * (b.spin / 8.2) + 0.15 * (b.flip / 7.8) + 0.15 * (1 + (b.stick || 0)), 0.55, 1, 1.42),
    barrel: bar((b.tube || 0) + 0.06 * (b.top - 13), -0.12, 0, 0.98, 3),
    big: bar((b.hold || 0) + 0.25 * (b.pick - 0.85) + 0.2 * (b.top - 13) / 3, -0.1, 0, 1.25, 2),
    paddle: bar(0.6 * (b.pick / 0.85) + 0.4 * (b.paddle / 1.8), 0.9, 1, 1.52, 3.5),
  };
}
export const RATED = [
  ['speed', 'SPEED'],
  ['carve', 'CARVING'],
  ['air', 'AIRS'],
  ['barrel', 'BARRELS'],
  ['big', 'BIG WAVES'],
  ['paddle', 'CATCHING WAVES'],
];

// --- paint ---------------------------------------------------------------------
// What colour the board is at a spot: u 0 tail .. 1 nose, e -1 .. 1 across it
// (0 the stringer), top: its deck (else its bottom). out: [r, g, b], 0..1, in
// the colours as written (sRGB). A free board is its deck colour with the
// rails' colour round the edge, as it always was; the shop's boards carry art.
const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const mix = (o, a, b, t) => {
  o[0] = a[0] + (b[0] - a[0]) * t;
  o[1] = a[1] + (b[1] - a[1]) * t;
  o[2] = a[2] + (b[2] - a[2]) * t;
  return o;
};
// (a hash for the opal's flecks: the same on every device)
const hash2 = (x, y) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), sx), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), sx), sy);
};
const OPAL = [0x1de9b6, 0x2979ff, 0xb388ff, 0xff4fa3, 0x00e5ff, 0x76ff03, 0xffab40].map(rgb);
const WHITE = [1, 1, 1];

export function boardPaint(b) {
  const deck = rgb(b.deck), rail = rgb(b.rails), bot = mix([0, 0, 0], deck, WHITE, 0.25);
  const acc = rgb(b.accent ?? b.rails), acc2 = rgb(b.accent2 ?? b.accent ?? b.rails);
  const art = b.art || '';
  const ar = b.L / b.W; // (so that a ring is round and a chevron is square)
  const t = [0, 0, 0];
  return (u, e, top, out) => {
    const ae = Math.abs(e);
    let c = top ? deck : bot;
    if (art === 'stripe') {
      // one fat stripe down the middle, deck and bottom
      if (ae < 0.2) c = acc;
    } else if (art === 'stripe3') {
      // a timber log: three pale stringers
      if (ae < 0.05 || (ae > 0.2 && ae < 0.27)) c = acc;
    } else if (art === 'spine') {
      // a thin line down the middle that swells into the nose
      if (ae < 0.07 + 0.5 * smooth(0.82, 1, u)) c = acc;
    } else if (art === 'bands') {
      // two bands across the front third
      if (top && u > 0.58 && u < 0.66) c = acc;
      else if (top && u > 0.69 && u < 0.72) c = acc2;
    } else if (art === 'fade') {
      // one colour at the tail running into another at the nose
      c = mix(t, c, acc, smooth(0.3, 0.95, u));
    } else if (art === 'swirl') {
      // bands curling across the deck
      const v = u * 5.2 + e * 0.55 + 0.35 * Math.sin(u * 9 + e * 1.3);
      const f = v - Math.floor(v);
      if (top && u > 0.22) c = f < 0.16 ? acc : f > 0.5 && f < 0.6 ? acc2 : c;
    } else if (art === 'ring') {
      // a pale ring near the nose (the way out of the barrel)
      const d = Math.hypot((u - 0.7) * ar * 2, e);
      if (top && d > 0.42 && d < 0.6) c = acc;
      else if (ae < 0.035) c = acc;
    } else if (art === 'chevron') {
      // chevrons pointing at the nose
      const v = u * ar * 2 - ae * 1.1;
      const f = v / 0.62 - Math.floor(v / 0.62);
      if (top && u > 0.4 && u < 0.86) c = f < 0.22 ? acc : f > 0.5 && f < 0.6 ? acc2 : c;
    } else if (art === 'opal') {
      // black opal: fine flecks of every colour in the dark, in drifts, deck
      // and bottom
      const x = u * ar * 13, y = e * 13;
      const drift = smooth(0.42, 0.68, noise(x * 0.22 + 3, y * 0.22 + 9));
      const n = noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.45;
      const k = smooth(0.56, 0.7, n) * (0.25 + 0.75 * drift);
      const hue = noise(x * 0.3 + 31, y * 0.3 + 17) * 1.6 * OPAL.length;
      const i = Math.floor(hue) % OPAL.length, a = OPAL[i], bb = OPAL[(i + 1) % OPAL.length];
      mix(t, a, bb, hue - Math.floor(hue));
      c = mix(t, c, t, k);
    }
    // the rails' colour round the edge (a little less of it underneath)
    const k = top ? smooth(0.78, 0.97, ae) * 0.85 : smooth(0.8, 0.98, ae) * 0.6;
    return mix(out, c, rail, k);
  };
}

// --- over the wire -------------------------------------------------------------
// Which board another player is on, as one number in their surfing pose. A
// free board is its place in the list (0 to 3), as it always was. A shop board
// is the free board it is most like, plus its own number as hundredths
// (0.01, 0.02 ...): a game page from before the surf shop reads only the
// whole part and draws that free board, and a page with the shop draws the
// real one.
const LIKE = { skipjack: 1, petrel: 2, oldmate: 3, keyhole: 2, bombora: 2 };
export function boardCode(b) {
  const i = BOARDS.indexOf(b);
  if (i < 0) return 0;
  if (!(b.price > 0)) return i;
  return (LIKE[b.id] || 0) + (SHOP_BOARDS.indexOf(b) + 1) / 100;
}
// (back to its place in BOARDS)
export function boardOfCode(v) {
  const n = +v || 0;
  const base = clamp(n | 0, 0, 3);
  const k = Math.round((n - (n | 0)) * 100);
  if (k >= 1 && k <= SHOP_BOARDS.length) return BOARDS.indexOf(SHOP_BOARDS[k - 1]);
  return base;
}

// --- what the server allows -------------------------------------------------------
// How much more a save may earn a minute by riding than one with only the free
// boards (server/src/save-rules.js): by the tier of the best board it has
// (cos: the save's style items). It changes nothing in the game.
// Measured 2026-12-31 with test riders that never miss, on Storm Coast, where
// waves pay half as much again. Going for airs, the free shortboard made
// $48,000 to $55,000 a minute (two sessions), the best club board $68,000,
// the best pro board $72,000 and the two treasures $82,500; carving, the
// free board $55,000, the best club board $69,000 and the Razorback up to
// $64,000. Each tier's number is how much more its best board made than the
// free board riding the same way, and 5% more. (Real players make about a
// third of what those riders do.)
export const LIFT = [1, 1.4, 1.5, 1.7];
export function payLift(cos) {
  let k = 1;
  if (Array.isArray(cos)) for (const b of SHOP_BOARDS) if (LIFT[b.tier] > k && cos.includes('board:' + b.id)) k = LIFT[b.tier];
  return k;
}

// --- on the leaderboards ---------------------------------------------------------
// The surfboard a surfing score says it was ridden on (the server keeps it
// with the score, and the leaderboard shows it): one the game has, and a board
// from the surf shop only if the save has it (cos: the save's style items).
// The score counts either way: without one it just says nothing about the
// board.
export function scoreBoard(id, cos) {
  const b = BOARDS.find((x) => x.id === id);
  if (!b) return '';
  if (!(b.price > 0)) return b.id;
  return Array.isArray(cos) && cos.includes('board:' + b.id) ? b.id : '';
}
