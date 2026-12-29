// What each craft's engine sounds like, for src/audio.js.
//
// The first group of numbers shapes the synthesised engine loops: how many
// firing pulses there are per two revolutions (fires), how uneven they are
// (cylOff, cylAmp, lump), which exhaust resonances ring (f, bw, g), how much
// breath and thump each firing has, diesel clatter (knock) and dead
// cylinders (miss). The rest says what goes on top of the loops:
//
//   voices   how many engines you hear (twins and triples drift in and out
//            of step, which is the wah-wah of a real multi-engine boat)
//   exhaust  'wet': a jet ski's water-cooled exhaust, muffled until the hull
//            leaves the water. 'under': an outboard's, out through the prop
//            under water at speed, out of the idle relief at rest. 'open':
//            straight pipes. 'muffled': a road car's silencer.
//   gear     gear whine, from the engine speed or the road speed
//   blower   a supercharger: Roots (a buzzy whine at six pulses per blower
//            rev) or twin-screw (higher and purer)
//   turbo    a turbo's whistle (gain, pitch from f0 to f1, and curve: how
//            soon it gets loud as the shaft speeds up), how soon and how
//            fast it spools, and whether it has a blow-off valve
//   crackle  pops and bangs on the overrun
//   turbine  a gas turbine instead of pistons: compressor whine and jet roar
//   pipe     a two-stroke's expansion chamber: between these revs it comes
//            "on the pipe" and the upper resonances ring out (pipeG louder)
//   cam      a race camshaft: low down, half the cylinders hardly fire
//            (which ones is `camFire`), fading out by `camRpm`
//   deep     a voice that stays deep on the gas. Between these revs (rpm) the
//            far bank drops behind the near one (bank), which is the low
//            burble of a V8 with a pipe for each bank; the four resonances
//            are reweighted (g), the hiss (noise) and intake roar come down,
//            the low thump stays (thump) and the top comes off the tone
//   lope     the idle that cam gives: the engine stumbles, catches and barks
//            (src/lope.js keeps the time). rpm: how far the revs jump with each
//            bark, lo and hi: how loud it is between barks and on one

// a straight six: six even-ish fires per two revs
const I6_OFF = [0, 0.012, -0.008, 0.015, -0.01, 0.006];
const I6_AMP = [1, 0.9, 0.95, 0.88, 0.97, 0.92];
// a cross-plane V8 (firing order 1-8-4-3-6-5-7-2) fires
// left-right-right-left-right-left-left-right, so each bank's pulses come
// unevenly (90, 180, 270, 180 degrees apart). The bank nearest you is
// louder, and that lopsided beat, once per two revolutions, is the burble.
const XPLANE_OFF = [0, 0.03, -0.025, 0.02, -0.03, 0.012, -0.015, 0.025];
const XPLANE_AMP = [1, 0.78, 0.8, 0.97, 0.76, 1, 0.95, 0.8];
// inside an outboard both banks meet in the midsection, so the lope is softer
const OUTBOARD_V8_AMP = [1, 0.88, 0.9, 0.98, 0.86, 1, 0.97, 0.9];
// a V12 and a big ship's V16: smooth, nearly even
const V12_OFF = [0, 0.006, -0.004, 0.008, -0.006, 0.003, 0.005, -0.007, 0.004, -0.003, 0.006, -0.005];
const V12_AMP = [1, 0.95, 0.97, 0.93, 1, 0.96, 0.94, 0.98, 0.95, 1, 0.93, 0.97];
const V16_OFF = Array.from({ length: 16 }, (_, i) => Math.sin(i * 2.4) * 0.006);
const V16_AMP = Array.from({ length: 16 }, (_, i) => 0.93 + 0.07 * Math.cos(i * 1.7));

// The jet skis (unchanged from before this file).
function skiVoice(spec) {
  const base = { kind: 'ski', exhaust: 'wet', pump: true, voices: 1 };
  if (spec.twoStroke) {
    // two-stroke twin: fires every revolution on each cylinder, through a
    // ringing expansion chamber: high, raspy and busy ("braap")
    return { ...base, name: 'ski2t', fires: 4, cylOff: [0, 0.012, 0.004, 0.016], cylAmp: [1, 0.86, 0.97, 0.9], f: [160, 440, 1020, 2450], bw: [85, 170, 360, 1000], g: [0.8, 0.8, 0.52, 0.3], noise: 0.95, lump: 0.15, thump: 0.7, seed: 13 };
  }
  if (spec.style === 'spark') {
    // the small 900: smaller, raspier, higher resonances
    return { ...base, name: 'spark', f: [124, 350, 840, 1950], bw: [70, 140, 300, 900], g: [1.0, 0.62, 0.36, 0.16], noise: 0.55, lump: 0.1, thump: 0.9, seed: 3 };
  }
  if (spec.turbo) {
    // built motor with a big cam: deeper, lumpier, more bark
    return { ...base, name: 'skiturbo', f: [82, 240, 560, 1320], bw: [52, 110, 240, 700], g: [1.0, 0.72, 0.44, 0.22], noise: 0.75, lump: 0.17, thump: 1.15, seed: 9 };
  }
  // 1630 cc
  return { ...base, name: 'ace', f: [92, 272, 645, 1540], bw: [58, 120, 260, 760], g: [1.0, 0.64, 0.38, 0.18], noise: 0.6, lump: 0.11, thump: 1.0, seed: 5 };
}

const VOICES = {
  // ---- dirt bikes (singles: one fire per two revs for the four-stroke,
  // one per rev for the two-strokes; a chain whir from the road speed)
  // The 125: a little two-stroke that's all top end. A tinny ring-ding at
  // idle, then it comes on the pipe near 9,000 and screams.
  db125: {
    kind: 'bike', fires: 2, cylOff: [0, 0.006], cylAmp: [1, 0.94],
    f: [230, 660, 1500, 3400], bw: [110, 220, 420, 1200], g: [0.7, 0.85, 0.62, 0.36],
    noise: 1.15, lump: 0.24, thump: 0.5, seed: 101, pipe: [7600, 10600], pipeG: 1.3,
    exhaust: 'open', open: 1, bright: 520, gurgle: 0.1, intake: 0.8, level: 1.0, drive: 1.35,
    gear: { by: 'speed', k: 24, gain: 0.005 }, shiftCut: 0.7,
  },
  // The 250: the wild one. Lazy and burbly down low, then the expansion
  // chamber kicks in with a hard, raspy "braaap".
  db250: {
    kind: 'bike', fires: 2, cylOff: [0, 0.008], cylAmp: [1, 0.92],
    f: [170, 500, 1120, 2700], bw: [90, 190, 380, 1050], g: [0.85, 0.85, 0.6, 0.34],
    noise: 1.1, lump: 0.26, thump: 0.65, seed: 103, pipe: [5600, 7800], pipeG: 1.5,
    exhaust: 'open', open: 1, bright: 440, gurgle: 0.12, intake: 0.9, level: 1.12, drive: 1.4,
    gear: { by: 'speed', k: 24, gain: 0.005 }, shiftCut: 0.7,
  },
  // The 450: a big four-stroke thumper. A lumpy, popping idle, a deep bark
  // that pulls from nothing, the airbox honking under the seat and pops on
  // the overrun.
  db450: {
    kind: 'bike', fires: 1, cylOff: [0], cylAmp: [1],
    f: [105, 290, 680, 1650], bw: [60, 130, 280, 850], g: [1.0, 0.8, 0.46, 0.26],
    noise: 0.95, lump: 0.2, thump: 1.6, seed: 105,
    exhaust: 'open', open: 0.9, bright: 260, gurgle: 0.15, intake: 1.6, level: 1.15, drive: 1.25,
    gear: { by: 'speed', k: 24, gain: 0.005 }, crackle: 0.6, shiftCut: 0.6,
  },

  // ---- 4WDs
  // the Musterer: a 4.2 straight-six diesel with a little bolt-on turbo.
  // Clatter at idle, a soft chug, and the turbo whistling in from 1500 rpm
  // and winding down when you lift. The transfer case whines in low range.
  lc80: {
    kind: 'diesel', fires: 6, cylOff: I6_OFF, cylAmp: I6_AMP,
    f: [62, 170, 430, 1250], bw: [40, 90, 210, 900], g: [1.0, 0.7, 0.4, 0.34],
    noise: 1.1, lump: 0.12, thump: 1.3, seed: 21, knock: 1, knockF: [1650, 3000],
    exhaust: 'muffled', open: 0.5, bright: 200, gurgle: 0.35, intake: 1,
    gear: { by: 'speed', k: 34, gain: 0.006, low: 2.6 },
    turbo: { gain: 0.05, f0: 1500, f1: 5200, from: 0.2, up: 0.45, down: 1.5, whoosh: 0.05, lift: 0.7, curve: 1 },
    shiftCut: 0.4,
  },
  // the Brigalow: the same size, rougher and louder, a bigger turbo that comes in later,
  // and the snorkel's roar right outside your window
  gq: {
    kind: 'diesel', fires: 6, cylOff: [0, 0.018, -0.012, 0.02, -0.016, 0.01], cylAmp: [1, 0.86, 0.94, 0.84, 0.97, 0.9],
    f: [56, 150, 390, 1150], bw: [36, 80, 200, 850], g: [1.0, 0.74, 0.44, 0.36],
    noise: 1.3, lump: 0.17, thump: 1.45, seed: 23, knock: 1.25, knockF: [1500, 2800],
    exhaust: 'muffled', open: 0.55, bright: 180, gurgle: 0.45, intake: 2.4,
    gear: { by: 'speed', k: 31, gain: 0.007, low: 2.8 },
    turbo: { gain: 0.055, f0: 1200, f1: 4400, from: 0.28, up: 0.8, down: 1.9, whoosh: 0.07, lift: 0.7, curve: 1 },
    shiftCut: 0.4,
  },
  // the station ute: a 4.5 V8 diesel through a three inch pipe. Deeper and
  // lazier than the sixes, a slow lopsided rumble under the clatter, and a
  // big single turbo that whistles early
  ringer: {
    kind: 'diesel', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [50, 138, 360, 1080], bw: [34, 76, 190, 800], g: [1.0, 0.8, 0.46, 0.3],
    noise: 1.2, lump: 0.19, thump: 1.6, seed: 27, knock: 0.9, knockF: [1400, 2600],
    exhaust: 'muffled', open: 0.7, bright: 210, gurgle: 0.5, intake: 2.0, level: 1.05,
    gear: { by: 'speed', k: 30, gain: 0.007, low: 2.8 },
    turbo: { gain: 0.05, f0: 1100, f1: 4000, from: 0.18, up: 0.6, down: 1.7, whoosh: 0.07, lift: 0.7, curve: 1 },
    shiftCut: 0.4,
  },
  // the rock buggy: a crate V8 on short open pipes right beside you. A mild
  // cam, so it burbles more than it lopes; the crawl box whines in low range
  goanna: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [82, 225, 560, 1450], bw: [50, 105, 240, 740], g: [1.0, 0.76, 0.46, 0.26],
    noise: 0.9, lump: 0.14, thump: 1.25, seed: 33,
    exhaust: 'open', open: 0.95, bright: 280, gurgle: 0.3, intake: 1.5, level: 1.08, drive: 1.2,
    gear: { by: 'speed', k: 40, gain: 0.007, low: 3.2 },
    crackle: 0.45, shiftCut: 0.5,
  },
  // the desert truck: a big race V8 on open pipes. A lumpy cam at idle, a howl
  // at the top, straight-cut gears whining, and it crackles when you lift.
  // (Its boost button is a nitrous shot: you hear the hiss.)
  trophy: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [75, 205, 520, 1350], bw: [48, 100, 230, 700], g: [1.0, 0.8, 0.5, 0.3],
    noise: 0.95, lump: 0.2, thump: 1.2, seed: 31,
    exhaust: 'open', open: 1, bright: 300, gurgle: 0.25, intake: 1.3, level: 1.15, drive: 1.25,
    gear: { by: 'rpm', k: 14, gain: 0.005 },
    crackle: 1, shiftCut: 0.75, nos: 0.06,
  },

  // ---- boats
  // the tinny's 40: a three-cylinder two-stroke, buzzy and light, ringing
  // through the tin. It gargles at idle and flares up shrill when the prop
  // sucks air
  tinny: {
    kind: 'outboard', fires: 6, cylOff: [0, 0.012, -0.01, 0, 0.012, -0.01], cylAmp: [1, 0.92, 0.97, 1, 0.92, 0.97],
    f: [150, 390, 920, 2300], bw: [80, 160, 330, 1000], g: [0.85, 0.85, 0.6, 0.3],
    noise: 1.0, lump: 0.17, thump: 0.6, seed: 47,
    exhaust: 'under', voices: 1, gurgle: 1.15, intake: 1.1, level: 1.0, drive: 1.2,
    gear: { by: 'rpm', k: 13, gain: 0.004 },
  },
  // the other tinny's 15: a two-cylinder four-stroke, soft and even, more hum
  // than bark until it is wound right out
  larrikin: {
    kind: 'outboard', fires: 2, cylOff: [0, 0.01], cylAmp: [1, 0.94],
    f: [118, 300, 700, 1750], bw: [66, 130, 280, 850], g: [0.95, 0.75, 0.42, 0.18],
    noise: 0.62, lump: 0.1, thump: 0.75, seed: 53,
    exhaust: 'under', voices: 1, gurgle: 1.25, intake: 0.7, level: 0.85, drive: 1.05,
    gear: { by: 'rpm', k: 14, gain: 0.004 },
  },
  // the racing cat's 90: a three-cylinder two-stroke in race tune, on a boat
  // with nothing to deaden it. Sharper and louder than the tinny's 40, a hard
  // rasp that goes to a scream every time the prop comes out of the water
  squall: {
    kind: 'outboard', fires: 6, cylOff: [0, 0.012, -0.01, 0, 0.012, -0.01], cylAmp: [1, 0.9, 0.96, 1, 0.9, 0.96],
    f: [172, 450, 1080, 2700], bw: [84, 170, 350, 1050], g: [0.8, 0.9, 0.7, 0.38],
    noise: 1.1, lump: 0.2, thump: 0.5, seed: 59,
    exhaust: 'under', voices: 1, gurgle: 1.0, intake: 1.35, level: 1.05, drive: 1.3,
    gear: { by: 'rpm', k: 13, gain: 0.004 },
  },
  // the Taipan's V8 race outboard: one big cross-plane V8 with hardly any
  // silencing, its exhaust out of the back of the midsection above the
  // water (so it does not go quiet on the plane like a family outboard, and
  // it has none of their gearcase whine). A deep, lumpy burble at rest, a
  // low hard bellow on the gas and a few pops when you lift
  taipan: {
    kind: 'outboard', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [72, 195, 470, 1150], bw: [46, 96, 215, 670], g: [1.0, 0.8, 0.46, 0.22],
    noise: 0.85, lump: 0.19, thump: 1.3, seed: 59,
    exhaust: 'open', open: 0.5, bright: -250, voices: 1, gurgle: 1.2, intake: 0.7, level: 1.15, drive: 1.25,
    crackle: 0.25,
  },
  // three V8 outboards: the exhaust goes out through the props, so on the
  // plane you mostly hear the powerheads and the gearcases whining; at rest
  // they burble out of the idle relief
  cat37: {
    kind: 'outboard', fires: 8, cylOff: XPLANE_OFF, cylAmp: OUTBOARD_V8_AMP,
    f: [96, 240, 540, 1300], bw: [58, 115, 250, 760], g: [1.0, 0.7, 0.4, 0.2],
    noise: 0.7, lump: 0.1, thump: 1.0, seed: 41,
    exhaust: 'under', voices: 3, spread: 0.012, gurgle: 1.3, intake: 0.8, level: 0.95,
    gear: { by: 'rpm', k: 15, gain: 0.007 },
  },
  // two V12 outboards: smooth, high and hushed, with a big intake hum
  rib50: {
    kind: 'outboard', fires: 12, cylOff: V12_OFF, cylAmp: V12_AMP,
    f: [130, 320, 760, 1800], bw: [70, 140, 300, 900], g: [0.85, 0.7, 0.45, 0.24],
    noise: 0.45, lump: 0.05, thump: 0.7, seed: 43,
    exhaust: 'under', voices: 2, spread: 0.008, gurgle: 1.0, intake: 1.3, level: 0.95,
    gear: { by: 'rpm', k: 15, gain: 0.004 },
  },
  // two blown big blocks out through the transom: thunder, a screw
  // blower's scream on top, and a wet gurgle at idle
  cigarette: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [64, 175, 440, 1100], bw: [42, 88, 200, 640], g: [1.0, 0.78, 0.48, 0.28],
    noise: 0.9, lump: 0.15, thump: 1.25, seed: 51,
    exhaust: 'open', open: 1, voices: 2, spread: 0.01, gurgle: 0.7, level: 1.2, drive: 1.15,
    blower: { type: 'screw', k: 14, gain: 0.01 }, crackle: 0.3,
  },
  // twin-turbo race V8s: the turbos smooth the exhaust a little, whistle
  // as they spool and blow off ("pssh") when you lift
  racer: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [70, 190, 470, 1200], bw: [46, 95, 215, 680], g: [1.0, 0.74, 0.44, 0.24],
    noise: 0.85, lump: 0.12, thump: 1.15, seed: 53,
    exhaust: 'open', open: 1, voices: 2, spread: 0.008, gurgle: 0.5, level: 1.25, drive: 1.2,
    turbo: { gain: 0.048, f0: 900, f1: 3900, from: 0.3, up: 0.55, down: 1.3, whoosh: 0.07, bov: true, curve: 1.1 },
    crackle: 0.4,
  },
  // a blown big block on a jet: the Roots blower's whine, a lumpy cam and
  // the jet unit roaring behind you
  jetboat: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [68, 185, 460, 1150], bw: [44, 92, 210, 660], g: [1.0, 0.8, 0.5, 0.3],
    noise: 1.0, lump: 0.22, thump: 1.3, seed: 61,
    exhaust: 'open', open: 1, gurgle: 0.3, level: 1.15, drive: 1.2, pump: true,
    blower: { type: 'roots', k: 7.2, gain: 0.012 }, crackle: 0.5,
  },
  // a big block with a huge cam on open pipes swept up over the transom, no
  // blower and no silencer: at idle a handful of slow, uneven thuds, then it
  // catches and barks; on the gas a hard, dry, crackling roar, and it pops
  // and bangs when you lift
  lumpy: {
    kind: 'v8', fires: 8, cylOff: [0, 0.045, -0.035, 0.03, -0.045, 0.02, -0.025, 0.04], cylAmp: XPLANE_AMP,
    f: [74, 200, 500, 1300], bw: [46, 96, 220, 700], g: [1.0, 0.86, 0.58, 0.36],
    noise: 1.15, lump: 0.3, thump: 1.5, seed: 67,
    cam: 0.85, camFire: [0, 0.8, 0.2, 0.92, 0.05, 0.7, 0.9, 0.3], camRpm: [1300, 2600],
    lope: { rpm: 950, lo: 0.36, hi: 1.18 }, // (rpm: as the spec's lopeRpm, which the rev counter shows)
    exhaust: 'open', open: 1, bright: 240, gurgle: 0.12, intake: 1.5, level: 1.2, drive: 1.3, pump: true,
    crackle: 0.9, idlePops: 0.7,
    // on the gas it stays as deep as its idle: a big block that turns 5200,
    // not a screamer (the loops are the ones it had when it revved to 6800,
    // so the idle is note for note what it was)
    deep: { rpm: [2400, 4000], bank: 0.6, g: [1.15, 1.0, 0.5, 0.22], noise: 0.55, thump: 1, tone: 0.5, intake: 0.4 },
    loopRpm: [765, 7208],
  },
  // five supercharged V8 outboards, never quite in step
  mx37: {
    kind: 'outboard', fires: 8, cylOff: XPLANE_OFF, cylAmp: OUTBOARD_V8_AMP,
    f: [100, 250, 560, 1400], bw: [60, 120, 260, 780], g: [1.0, 0.7, 0.42, 0.22],
    noise: 0.7, lump: 0.1, thump: 1.0, seed: 71,
    exhaust: 'under', voices: 3, spread: 0.016, gurgle: 1.3, intake: 0.9, level: 1.05,
    gear: { by: 'rpm', k: 15, gain: 0.008 }, blower: { type: 'screw', k: 15, gain: 0.007 },
  },
  // a nitro hemi: so rough at idle it misses, a huge Roots blower, dry
  // zoomie pipes and crackle everywhere
  jethydro: {
    kind: 'v8', fires: 8, cylOff: XPLANE_OFF, cylAmp: XPLANE_AMP,
    f: [58, 165, 440, 1200], bw: [40, 90, 220, 700], g: [1.0, 0.85, 0.55, 0.35],
    noise: 1.45, lump: 0.32, miss: 0.07, thump: 1.45, seed: 81,
    exhaust: 'open', open: 1, gurgle: 0, level: 1.4, drive: 1.45, pump: true,
    blower: { type: 'roots', k: 9, gain: 0.016 }, crackle: 1.2, idlePops: 3,
  },
  // two helicopter turbines: compressor whine, a howl and the jet roar, and
  // they take their time to spool up and down
  turbinecat: {
    kind: 'turbine', exhaust: 'open', intake: 0,
    turbine: { twin: true, whine: [2300, 4300], gain: 0.1, howl: 0.6, roar: 3.2, idle: 0.55, up: 2.0, down: 3.2 },
  },
  hydro: {
    kind: 'turbine', exhaust: 'open', intake: 0,
    turbine: { twin: false, whine: [2500, 4700], gain: 0.105, howl: 0.65, roar: 3.4, idle: 0.55, up: 1.8, down: 3.0 },
    gear: { by: 'rpm', k: 18, gain: 0.004 },
  },
  // diesel-electric: big V16 generators that run at a steady 500-odd rpm
  // whatever the speed (they just work harder), and the pod motors' hum
  cruise: {
    kind: 'ship', fires: 16, cylOff: V16_OFF, cylAmp: V16_AMP,
    f: [40, 105, 250, 640], bw: [25, 60, 150, 500], g: [1.0, 0.7, 0.4, 0.2],
    noise: 0.5, lump: 0.06, thump: 1.6, seed: 91,
    exhaust: 'muffled', open: 0.2, gurgle: 0, intake: 0.5, level: 0.9,
    loopRpm: [480, 600], genRpm: [500, 560],
    gear: { by: 'rpm', k: 90, gain: 0.003 },
    turbo: { gain: 0.006, f0: 900, f1: 1800, from: 0, up: 4, down: 6, whoosh: 0.02, lift: 0.8 },
  },
};

export function engineVoice(spec) {
  const v = VOICES[spec.id];
  if (v) return { name: spec.id, voices: 1, ...v };
  if (spec.car) return { name: 'lc80', voices: 1, ...VOICES.lc80 };
  if (spec.boat) return { name: 'cat37', voices: 1, ...VOICES.cat37 };
  return skiVoice(spec);
}
