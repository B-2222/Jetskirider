// The maps. Each one is a whole world: its own islands, its own surf (how big,
// how fast and how often the waves come through), its own sky and water mood,
// its own buoy race and its own cash bonus.
//
// The world modules keep their settings in plain objects (SURF, WAVE_ZONE,
// ISLANDS...). applyMap() rewrites them in place before the game builds the
// world, so everything (physics, GPU water, breakers) sees the same map.
// Palm Bay is the original world and changes nothing.
//
// Pure data and three-free, so the tools can use it too.

import { SURF, WAVE_ZONE, SET_SHAPE } from './surf.js';
import { ISLANDS, SANDBARS, TERRAIN } from './terrain.js';
import { Gorge } from './gorge.js';
import { Beach } from './beach.js';
import { Harbour, KICKERS, HARBOUR_RACE } from './harbour.js';
import { CoastLand } from './coastland.js';
import { RangeLand } from './rangeland.js';
import { PointLand, POINT_OFF } from './pointland.js';

const PI = Math.PI;

export const MAPS = [
  {
    id: 'bay',
    name: 'PALM BAY',
    blurb: 'The home lagoon: kickers, slalom buoys and a friendly reef break out past the point.',
    waves: 'Friendly sets of four',
    bonus: { id: 'ramp', text: 'Air off the ramps pays 2x' },
    load: 'Filling the lagoon…',
    spawn: { x: 0, z: -150, yaw: -PI / 2 },
    ramps: [
      [0, 40, -PI / 2],
      [-190, 250, -PI / 2 - 0.9],
      [270, -70, 0.4],
      [430, 320, 2.5],
      [-420, -20, PI * 0.8],
    ],
    slalom: true,
    // circle: where the race circle floats (wait in it to race)
    // medals: bronze, silver, gold times (s), set from autopilot laps: bronze
    // on the Shenanigan 90, silver on a Bettong, gold on a DUGITE 325
    race: { name: 'Lagoon Loop', circle: [40, -190], gates: [[-60, -160], [180, -170], [420, 40], [350, 380], [60, 330], [-220, 360], [-300, 120], [-200, -120]], medals: [113, 99, 77] },
    // the drag strip: its start line [x, z] and the way the lanes run (yaw),
    // on open water clear of the shore, the boat routes and the buoy race
    drag: [-568, -494, 4.123],
    // (the home break as it always was, its peaks a little longer)
    surf: { lenK: 1.3 },
  },
  {
    id: 'reef',
    name: 'THUNDER REEF',
    blurb: 'A volcanic island with an outer reef where the swell stands up into giant, fast walls.',
    waves: 'Giant, fast sets of three',
    bonus: { id: 'wave', text: 'Wave tricks and barrels pay 2x' },
    load: 'Waxing the reef…',
    seed: 4242,
    islands: [
      { x: -620, z: -420, r: 520, h: 150 },
      { x: -120, z: -980, r: 160, h: 34 },
      { x: 360, z: -1050, r: 70, h: 20 },
      { x: -1250, z: 520, r: 210, h: 48 },
      { x: 780, z: 820, r: 120, h: 26 },
      { x: -240, z: 1080, r: 95, h: 18 },
      { x: 520, z: -440, r: 30, h: 30 },
      { x: 590, z: -360, r: 24, h: 24 },
      { x: 1350, z: -1250, r: 180, h: 40 },
    ],
    sandbars: [{ x: 160, z: 560, r: 120, top: -1.0 }],
    zone: { x: 1050, z: -250, rIn: 230, rOut: 420, dir: 2.6 },
    // (a reef pass: long hollow walls that peel one way, left one set and
    // right another, the longest of them the whole length of the reef, a slab
    // every few sets, now and then a peak)
    surf: { A0: 3.5, c: 10.5, setN: 3, gap: 14, lull: 26, spawnS: -470, endS: 440, sBreak: -40, mix: ['long', 'slab', 'point', 'aframe', 'long'] },
    setShape: [0.95, 1.07, 1.0],
    spawn: { x: 250, z: 120, yaw: 0.2 },
    ramps: [],
    veg: { palms: 180, canopy: 1700, rocks: 420 },
    race: { name: 'Volcano Run', circle: [290, 180], gates: [[200, 0], [380, -600], [650, -850], [760, -620], [560, 120], [300, 330]], medals: [141, 123, 96] },
    drag: [82, 16, 3.731],
  },
  {
    id: 'bombie',
    name: 'THE BOMBIE',
    blurb: 'A lone outer reef off a wild cape, where the open-ocean swell stands up into giants: eight metres on a normal set, fifteen on the big ones. Too big and too fast to paddle into: get a mate to tow you in on a rope.',
    waves: 'Giant sets of three: tow-in surf',
    bonus: { id: 'wave', text: 'Wave tricks and barrels pay 2x' },
    load: 'Waiting for the swell…',
    seed: 6161,
    islands: [
      { x: -900, z: 420, r: 560, h: 190 },
      { x: -380, z: 760, r: 300, h: 90 },
      { x: -1250, z: -300, r: 330, h: 120 },
      { x: -560, z: -120, r: 70, h: 26 },
      { x: 300, z: 1150, r: 220, h: 55 },
      { x: 1350, z: 900, r: 160, h: 38 },
      { x: -200, z: -1350, r: 140, h: 30 },
    ],
    sandbars: [],
    zone: { x: 760, z: -620, rIn: 260, rOut: 470, dir: 2.5 },
    // big, fast and long from front to back; they break well out
    // (one giant peak, and every third set a slab)
    surf: { A0: 7.5, c: 13, setN: 3, gap: 17, lull: 32, spawnS: -470, endS: 430, sBreak: -50, faceK: 2.5, mix: ['aframe', 'aframe', 'slab'], lenK: 1.4 },
    setShape: [0.9, 1.08, 1.0],
    sea: 1,
    spawn: { x: 60, z: 140, yaw: -0.6 },
    zoneSpot: { x: 1000, z: -800, yaw: 0.64 },
    ramps: [],
    veg: { palms: 40, canopy: 1100, rocks: 800 },
    mood: { grey: 0.22, dark: 0.92, sun: 0.95, cloud: 0.6, fog: 3400, exposure: 1, water: [0.64, 0.86, 0.96] },
    race: { name: 'Cape Run', circle: [120, 60], gates: [[260, -120], [520, -260], [420, -1000], [40, -760], [-180, -420], [-60, 200]], medals: [150, 131, 102] },
    drag: [180, 420, 0.2],
  },
  {
    id: 'lake',
    name: 'GLASS LAKE',
    blurb: 'A mirror-flat lake in a ring of forest hills, with a wave pool kicking out quick rollers.',
    waves: 'Small, quick rollers in sixes',
    bonus: { id: 'flat', text: 'Slides, wheelies and flat-water flips pay 2x' },
    load: 'Smoothing the lake…',
    seed: 777,
    islands: (() => {
      // a ring of hills round the lake, with a couple of gaps out to sea
      const out = [];
      const n = 16;
      for (let i = 0; i < n; i++) {
        if (i === 5 || i === 12) continue;
        const a = (i / n) * PI * 2;
        const R = 1300 + ((i * 37) % 5) * 40;
        out.push({ x: Math.cos(a) * R, z: Math.sin(a) * R, r: 330 + ((i * 53) % 4) * 30, h: 95 + ((i * 29) % 5) * 22 });
      }
      out.push({ x: -380, z: 420, r: 70, h: 14 }, { x: 160, z: -620, r: 48, h: 9 }, { x: -620, z: -380, r: 90, h: 22 });
      return out;
    })(),
    sandbars: [{ x: -140, z: 180, r: 90, top: -0.8 }],
    zone: { x: 420, z: 330, rIn: 110, rOut: 230, dir: 2.45 },
    // (a wave pool: each set is one of its programmes)
    surf: { A0: 1.0, c: 7.5, setN: 6, gap: 6, lull: 8, spawnS: -200, endS: 180, sBreak: 0, mix: ['roller', 'point', 'aframe', 'roller', 'point'] },
    setShape: [0.9, 0.97, 1.03, 1.06, 1.0, 0.94],
    sea: 0, // always glassy
    spawn: { x: 0, z: -150, yaw: -PI / 2 },
    ramps: [
      [-120, -60, -PI / 2],
      [120, 120, 0.5],
    ],
    veg: { palms: 0, canopy: 3200, rocks: 260, pine: true },
    race: { name: 'Lake Sprint', circle: [50, -190], gates: [[0, -320], [380, -360], [500, -80], [160, 100], [-60, 480], [-420, 160], [-340, -180]], medals: [143, 125, 96] },
    drag: [-8, -606, PI / 2],
  },
  {
    id: 'storm',
    name: 'STORM COAST',
    blurb: 'Black cliffs, sea stacks and a storm that never quits. Big messy surf, rain and lightning.',
    waves: 'Heavy surf that keeps coming',
    bonus: { id: 'all', text: 'Danger pay: all cash 1.5x' },
    load: 'Brewing a storm…',
    seed: 9001,
    islands: [
      { x: -1500, z: -1250, r: 420, h: 120 },
      { x: -800, z: -1350, r: 380, h: 140 },
      { x: -100, z: -1300, r: 400, h: 110 },
      { x: 650, z: -1400, r: 420, h: 150 },
      { x: 1400, z: -1250, r: 400, h: 120 },
      { x: -300, z: -700, r: 40, h: 46 },
      { x: 150, z: -760, r: 30, h: 38 },
      { x: 950, z: -720, r: 36, h: 44 },
      { x: -1100, z: -650, r: 70, h: 30 },
      { x: -900, z: 700, r: 220, h: 70 },
      { x: 900, z: 900, r: 160, h: 40 },
    ],
    sandbars: [],
    zone: { x: 400, z: -380, rIn: 220, rOut: 400, dir: 0.15 },
    // (a right-hand point under the cliffs, in a storm: mostly long rights,
    // some of them all the way down the point, but every wave is its own, with
    // wedges, peaks and the odd slab among them)
    surf: { A0: 2.9, c: 11, setN: 5, gap: 8, lull: 9, spawnS: -380, endS: 360, sBreak: -30, mix: ['long', 'wedge', 'point', 'aframe', 'long', 'slab', 'aframe'], messy: true, way: 1 },
    setShape: [0.9, 1.05, 1.0, 1.1, 0.95],
    sea: 3, // always rough
    spawn: { x: -200, z: 250, yaw: -PI / 2 },
    ramps: [],
    veg: { palms: 50, canopy: 900, rocks: 650, dark: true },
    mood: { grey: 0.74, dark: 0.7, sun: 0.26, cloud: 0.95, fog: 1900, exposure: 0.92, water: [0.62, 0.74, 0.76], rain: true },
    race: { name: 'Headland Run', circle: [-150, 300], gates: [[-200, 150], [-600, 320], [-450, 800], [250, 950], [550, 520], [250, 220]], medals: [169, 150, 119] },
    drag: [-240, -94, 2.945],
  },
  {
    id: 'gorge',
    name: 'THE GORGE',
    blurb: 'A glacial river deep in a schist canyon. No waves: nine drops and chutes, rock gardens only ankle deep, boulders, and a current that pulls hard over every lip.',
    waves: 'No waves: drops, chutes and shallows',
    bonus: { id: 'drop', text: 'Air off the drops pays 2x' },
    load: 'Carving the canyon…',
    land: 'gorge', // its own land and water (see gorge.js)
    river: true,
    noZone: true,
    sea: 0,
    zone: { x: 99999, z: 99999, rIn: 1, rOut: 2, dir: 0 },
    spots: ['Top lake', 'The bridge', 'Race circle'],
    spawn: null, // (set from the river below)
    ramps: [],
    veg: { palms: 0, canopy: 0, rocks: 0 },
    mood: { grey: 0.18, dark: 0.95, sun: 0.92, cloud: 0.55, fog: 2600, exposure: 1.0, water: [0.75, 1.0, 1.0] },
    // down the river, top lake to bottom lake (gates set from the river)
    race: { name: 'Gorge Run', open: true, circle: null, gates: [], medals: [116, 101, 78] },
  },
  {
    id: 'beach',
    name: 'BREAKER BEACH',
    blurb: 'A long white-sand surf beach with dunes, pines and a lifeguard tower. Clean waves roll in all day and stand up on the sandbar: made for jumping.',
    waves: 'Clean, steady sets that stand up on the bar',
    bonus: { id: 'wave', text: 'Wave airs and tricks pay 2x' },
    load: 'Raking the sand…',
    land: 'beach', // its own beach and dunes (see beach.js)
    noArch: true,
    zone: { x: 0, z: 470, rIn: 250, rOut: 520, dir: -Math.PI / 2 },
    // (a beach break: peaks that shift along the sandbar, a set of wedges,
    // a set of soft rollers)
    surf: { A0: 2.6, c: 8.5, setN: 5, gap: 7, lull: 9, spawnS: -380, endS: 215, sBreak: 75, mix: ['aframe', 'wedge', 'aframe', 'roller', 'aframe'] },
    setShape: [0.92, 1.0, 1.08, 1.02, 0.95],
    spots: ['The beach', 'Out the back', 'Race circle'],
    zoneSpot: { x: 0, z: 600, yaw: Math.PI / 2 },
    spawn: { x: 30, z: 330, yaw: -Math.PI / 2 },
    ramps: [],
    veg: { palms: 0, canopy: 0, rocks: 0 },
    race: { name: 'Bar Run', circle: [120, 315], gates: [[-420, 610], [0, 650], [420, 610], [640, 430], [380, 330], [0, 320], [-380, 330], [-640, 430]], medals: [140, 127, 99] },
    drag: [598, 610, 5.694],
  },
  {
    id: 'point',
    name: 'QUOKKA POINT',
    blurb: 'A long green headland with a point break down its inside edge. Every wave starts to break off the rocks at the tip and peels along the point for about a minute, all the way into the bay: a barrel, an open wall to turn on and fly off, the next barrel. The longest waves in the game.',
    waves: 'Long walls that peel for a minute, in sets of three',
    bonus: { id: 'wave', text: 'Wave tricks and barrels pay 2x' },
    load: 'Lining up the sets…',
    land: 'point', // its own headland, bay and beach, laid out from the surf (see pointland.js)
    noArch: true,
    sandbars: [],
    zone: { x: 100, z: 300, rIn: 330, rOut: 520, dir: -1.9 },
    // (slow, even lines, a long way apart: three walls peeling down the point
    // at once, every one of them a right)
    surf: { A0: 2.6, c: 7.5, setN: 3, gap: 15, lull: 40, spawnS: -420, endS: 400, sBreak: -230, mix: ['long'], way: 1 },
    setShape: [0.94, 1.06, 1.0],
    sea: 1,
    spots: ['The bay', 'The point', 'Race circle'],
    spawn: null, // (these are set from the land below)
    ramps: [],
    veg: { palms: 260, canopy: 2600, rocks: 520 },
    // a clear morning: bright sun, a little haze, green water over the reef
    mood: { grey: 0.0, dark: 1, sun: 1.05, cloud: 0.32, fog: 8000, exposure: 1, water: [0.72, 1.0, 1.02] },
    // round the bay and out past the next headland (gates set from the land)
    race: { name: 'Point Loop', circle: null, gates: [], medals: [99, 87, 68] },
  },
  {
    id: 'harbour',
    name: 'HARBOUR CITY',
    blurb: 'A busy harbour town: stone canals under seven bridges (one only 2.3 m high), a marina with a harbour patrol, a container terminal, ferries and ships with big wakes, and people on every bridge waiting to be soaked.',
    waves: 'Light chop, ship wakes everywhere',
    bonus: { id: 'wake', text: 'Air off boat wakes pays 2x' },
    load: 'Opening the harbour…',
    land: 'harbour', // its own quays, canals and bridges (see harbour.js)
    noZone: true,
    noArch: true,
    sea: 1,
    zone: { x: 99999, z: 99999, rIn: 1, rOut: 2, dir: 0 },
    spots: ['The basin', 'The canals', 'Race circle'],
    zoneSpot: { x: -150, z: -215, yaw: Math.PI / 2 },
    spawn: { x: 0, z: 40, yaw: Math.PI / 2 }, // facing the town
    ramps: KICKERS,
    veg: { palms: 0, canopy: 0, rocks: 0 },
    // harbour water: greener and darker than the open lagoons
    mood: { grey: 0.05, dark: 1, sun: 1, cloud: 0.5, fog: 6500, exposure: 1, water: [0.62, 0.8, 0.74] },
    race: { ...HARBOUR_RACE },
    drag: [-120, 608, PI], // (out past the breakwaters)
  },
  {
    id: 'coast',
    name: 'TURQUOISE COAST',
    blurb: 'A stretch of the WA coast: white sand tracks through the heath, a limestone rock garden, axle twisters, a mud bog and a creek, orange clay hill climbs, big dunes, and a calm sheltered bay for the skis and boats.',
    waves: 'Calm and sheltered: glassy most days',
    bonus: { id: 'land', text: 'Dirt bike air tricks pay 2x' },
    load: 'Letting the tyres down…',
    land: 'coast', // its own land, tracks and bay (see coastland.js)
    noZone: true,
    noArch: true,
    sea: 0,
    zone: { x: 99999, z: 99999, rIn: 1, rOut: 2, dir: 0 },
    spots: ['Start', 'Second spot', 'Race circle'], // (named per craft: see main.js spotNames)
    // (a ski's second spot: the shallows off the beach)
    zoneSpot: { x: -120, z: 300, yaw: Math.PI / 2 },
    spawn: { x: 40, z: 340, yaw: -Math.PI / 2 }, // out in the bay, facing the open water
    // (the 4WDs' spots, carSpots, come from the land: see applyMap)
    ramps: [],
    veg: { palms: 0, canopy: 0, rocks: 0 },
    // WA light: hard, bright sun and clear air
    mood: { grey: 0.0, dark: 1, sun: 1.05, cloud: 0.3, fog: 9000, exposure: 1, water: [0.82, 1.08, 1.04] },
    race: { name: 'Bay Loop', circle: [140, 360], gates: [[-260, 420], [0, 470], [280, 430], [460, 560], [220, 690], [-200, 690], [-460, 560]], medals: [118, 104, 82] },
    drag: [0, 764, 3.338],
  },
  {
    id: 'range',
    name: 'IRONBARK RANGE',
    blurb: 'A 4WD park in the hills behind a dam. Three long tracks leave the camp and come back to it: soft white sand climbs, orange clay washouts and a chute into a bog hole, and bare granite ledges. Finish a track for its payout.',
    waves: 'A still dam: glassy all day',
    bonus: { id: 'land', text: 'Finish a 4WD track for a big payout' },
    load: 'Airing down…',
    land: 'range', // its own land and tracks (see rangeland.js)
    noZone: true,
    noArch: true,
    sea: 0,
    zone: { x: 99999, z: 99999, rIn: 1, rOut: 2, dir: 0 },
    spots: ['Start', 'Second spot', 'Race circle'], // (named per craft: see main.js spotNames)
    waterSpots: ['The dam', 'The far shore', 'Race circle'],
    zoneSpot: { x: 0, z: 1180, yaw: Math.PI / 2 },
    spawn: { x: 0, z: 520, yaw: -Math.PI / 2 }, // off the camp's shore, facing down the dam
    // (the 4WDs' spots, carSpots, come from the land: see applyMap)
    ramps: [],
    veg: { palms: 0, canopy: 0, rocks: 0 },
    // hill country: warm light, a little haze in the valleys, dark still water
    mood: { grey: 0.0, dark: 1, sun: 1.05, cloud: 0.35, fog: 7000, exposure: 1, water: [0.55, 0.72, 0.62] },
    race: { name: 'Dam Loop', circle: [0, 640], gates: [[-300, 700], [-520, 860], [-300, 1040], [0, 1100], [320, 1040], [540, 860], [300, 690]], medals: [114, 100, 79] },
    drag: [-330, 880, 0],
  },
];

export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];

// Rewrite the world settings for this map (once, before the world is built).
export function applyMap(map) {
  if (map.land === 'gorge') {
    const g = new Gorge();
    TERRAIN.land = g;
    TERRAIN.size = g.size;
    TERRAIN.res = g.res;
    map.gorge = g;
    const at = (s, t = 0) => {
      const p = g.toWorld(s, t);
      const a = g.at(s);
      return { x: p.x, z: p.z, yaw: a.yaw };
    };
    map.spawn = at(-10, -20);
    map.zoneSpot = at(g.bridgeS + 30); // "The bridge"
    // gates down the river, narrower where it is narrow; the finish is in the bottom lake
    const S = [40, 190, 330, 450, 560, 660, 760, 860, 960, 1060, 1170, 1270, 1380, 1480, 1590, 1700, 1810, 1920, 2020, g.L - 50];
    map.race.gates = S.map((s) => {
      const p = g.toWorld(s, 0);
      return [p.x, p.z, Math.min(22, Math.max(12, g.width(s) * 1.5))];
    });
    const c = g.toWorld(-60, 26);
    map.race.circle = [c.x, c.z];
  }
  if (map.land === 'beach') {
    const b = new Beach();
    TERRAIN.land = b;
    TERRAIN.size = b.size;
    TERRAIN.res = b.res;
    map.beach = b;
  }
  if (map.land === 'harbour') {
    const h = new Harbour();
    TERRAIN.land = h;
    TERRAIN.size = h.size;
    TERRAIN.res = h.res;
    map.harbour = h;
  }
  if (map.land === 'coast') {
    const c = new CoastLand();
    TERRAIN.land = c;
    TERRAIN.size = c.size;
    TERRAIN.res = c.res;
    map.coast = c;
    map.carSpots = c.carSpots();
  }
  if (map.land === 'range') {
    // (the car land is always map.coast: everything a 4WD needs reads it there)
    const r = new RangeLand();
    TERRAIN.land = r;
    TERRAIN.size = r.size;
    TERRAIN.res = r.res;
    map.coast = r;
    map.carSpots = r.carSpots();
  }
  if (map.land === 'point') {
    const p = new PointLand(map.zone, map.surf);
    TERRAIN.land = p;
    TERRAIN.size = p.size;
    TERRAIN.res = p.res;
    map.point = p;
    // everything is placed from the surf: s metres the way the waves go, l
    // metres along their crests, heading (hs, hl)
    const at = (s, l, hs = 0, hl = 0) => {
      const [x, z] = p.xz(s, l);
      const hx = p.dx * hs - p.dz * hl, hz = p.dz * hs + p.dx * hl;
      return { x, z, yaw: Math.atan2(-hz, hx) };
    };
    map.spawn = at(200, 430, -0.2, -1); // in the calm of the bay, looking back at the point
    map.zoneSpot = at(p.t0[0] - 70, p.t0[1] + 70, 1, 0.3); // out the back, off the tip
    const gates = [[140, 640], [-120, 590], [-330, 650], [-420, 860], [-300, 1080], [-60, 1120], [100, 900], [270, 770]];
    map.race.gates = gates.map(([s, l]) => p.xz(s, l));
    map.race.circle = p.xz(190, 560);
    const d = at(-620, 560, 0, 1);
    map.drag = [d.x, d.z, d.yaw];
    // (where the plants go: palms and rocks along the point and the two
    // headlands, bush on the ridge and behind the bay. The land is its own)
    const isl = [];
    const along = (t, back, r) => {
      const [x, z] = p.xz(p.tip[0] + p.us * t + p.ms * back, p.tip[1] + p.ul * t + p.ml * back);
      isl.push({ x, z, r, h: 10 });
    };
    for (let t = -20; t < p.len + 60; t += 62) along(t, 38, 58);
    for (let t = 40; t < p.len; t += 150) along(t, 190, 170);
    for (let t = 60; t < 420; t += 110) isl.push({ ...at(p.tip[0] + 0.909 * t + 0.416 * 40, p.tip[1] - 0.416 * t + 0.909 * 40), r: 60, h: 10 });
    for (const l of [380, 560, 740]) isl.push({ ...at(p.bayS + 150, l), r: 240, h: 10 });
    for (const [ds, dl, r] of [[0, 0, 300], [-150, -60, 150], [-80, -220, 150], [-60, 180, 150]]) isl.push({ ...at(p.far[0] + ds, p.far[1] + dl), r, h: 10 });
    map.islands = isl;
  }
  if (map.seed) TERRAIN.seed = map.seed;
  if (map.islands) ISLANDS.splice(0, ISLANDS.length, ...map.islands.map((o) => ({ ...o })));
  if (map.sandbars) SANDBARS.splice(0, SANDBARS.length, ...map.sandbars.map((o) => ({ ...o })));
  if (map.zone) Object.assign(WAVE_ZONE, map.zone);
  if (map.surf) {
    Object.assign(SURF, { mix: ['aframe'], messy: false, way: 0, lenK: 1 }, map.surf);
    SURF.period = SURF.setN * SURF.gap + SURF.lull;
    SURF.life = (SURF.endS - SURF.spawnS) / SURF.c;
  }
  if (map.setShape) SET_SHAPE.splice(0, SET_SHAPE.length, ...map.setShape);
  return map;
}
