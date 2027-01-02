// The Craft Guide page (craft-guide.html): everything in the garage, with its
// price, top speed and bars read from the game's own list (src/specs.js), so
// the page cannot drift from the game. The admin's own craft are left out, and
// so is a craft that is no longer sold (retired).
//
//   node tools/craft-guide.mjs     rewrites the list inside craft-guide.html
//
// Run it after adding or changing a craft: GitHub Pages serves the page as it
// is in the repo. The Vercel build (build-web.mjs) runs it again by itself.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// [what it has, what it is like to ride]. A craft that is not here yet gets
// the garage's own words.
const WORDS = {
  trixx: ['90 hp', 'The ski you start on, and it is free. Light and loose, with the most trim range of any sit-down ski, so it is the easiest one to wheelie, hop and stand on its tail.'],
  explorer: ['170 hp', 'The adventure ski. Long, heavy and steady in rough water: good for cruising a big map, not for tricks.'],
  gti: ['170 hp', 'The all-rounder. Stable and predictable, with enough speed for your first buoy races.'],
  gtr: ['Supercharged, 230 hp', 'The all-rounder’s hull with a lot more push. The tail steps out if you are greedy with the gas.'],
  wake: ['Supercharged, 230 hp', 'A wide, stable hull built for towing, with extra trim range for a fat rooster tail straight out of the box.'],
  rxt: ['Supercharged, 325 hp', 'The big-water bruiser. It holds full throttle through chop that slows the smaller skis down.'],
  gtx: ['Supercharged, 325 hp', 'The luxury tourer. Nearly as quick as the race ski, with a smoother, heavier ride.'],
  rxp: ['Supercharged, 325 hp', 'The race ski. It carves as if it is on rails. Use launch control off the line: hold the brake and the gas, then let go of the brake.'],
  rxp450: ['Turbo build, 450 hp', 'A turbo on the race hull. The launch pins you to the back of the seat.'],
  rxp600: ['Big turbo build, 600 hp', 'Fully built and very hard to hold on to. It has rolling anti-lag too, which keeps the turbo awake between corners.'],
  rxp800: ['Twin-turbo build, 800 hp', 'A stiffened race hull with more grip in the turns than the 600. It gets to 100 km/h in under two seconds.'],
  rxp1500: ['Quad-turbo build, 1500 hp', 'The fastest ski in the shop. Start your turns early, because at this speed they get very wide.'],
  sfree: ['Two-stroke, 160 hp', 'A tiny, light stand-up for freestyle. There is no trim: you lean it, slide it and flip it.'],
  srace: ['Two-stroke, 260 hp', 'Longer and grippier than the freestyle stand-up. Rail it through the buoys flat out. It still does a backflip.'],
  sfreepro: ['Two-stroke, 200 hp', 'Lighter and harder hitting, and it rotates faster, so double flips come much more easily.'],
  srace500: ['Turbo two-stroke, 500 hp', 'A longer, stiffer race stand-up. It carves harder than anything else you stand on, and the air off a wave is huge.'],
  tinny: ['One outboard, 40 hp, tiller steer', 'A 4 m aluminium tinny, made for tinny bashing. Get it running, pull back and it stands up on its stern. Balance it there, slam it down, and go again on the bounce.'],
  larrikin: ['One outboard, 15 hp four-stroke, tiller steer', 'A 4.3 m bare alloy tinny, wide and easy. Cheaper and calmer than the Basher, and easier to steer when it rears up. A 15 cannot hold it on its stern for long, so it is all about the bounce.'],
  squall: ['One outboard, race-tuned 90 hp two-stroke, tiller steer', 'A 4.2 m inflatable racing catamaran. It weighs next to nothing, so it is at 100 km/h in about two seconds. It turns flat and hard on its two tubes, and floats off waves on the air under its floor. Pull back and the bow pops up quicker and from a lower speed than a tinny. Hold it up above about 110 km/h and the wind blows it over backwards.'],
  lumpy: ['Cammed V8, 600 hp, open headers, jet drive', 'A 19 ft seventies jet boat in candy paint, with a big block V8 out in the open and eight chrome pipes swept up over the back. Its cam is so big it can hardly idle: it stumbles and barks in a quick lumpy beat, and the whole boat hops and rocks with every bark. On the gas it cleans up into an open-pipe roar and runs 130 km/h.'],
  jetboat: ['Supercharged, 900 hp, jet drive', 'A classic 21 ft jet boat with the blower sticking out of the back. It steers like a jet ski. Trim the nozzle up at speed for a giant rooster tail.'],
  taipan: ['One V8 race outboard, 450 hp', 'An 18 ft 6 bullet boat: low, pointed and very light, with a V8 race outboard set back on a jack plate. It leaps out of the hole and runs 187 km/h. Trim it out and the bow climbs until it rides on the last metre of its hull. Trimmed out at speed it rocks from side to side like a real one, and bringing the trim back in steadies it. Trim it right in to plant the bow for a corner, but it is slower there.'],
  cat37: ['Three outboards, 1275 hp', 'A 37 ft centre-console catamaran with fishing rods on the roof. Trim the motors out and you get three rooster tails.'],
  rib50: ['Two V12 outboards, 1200 hp', 'A 50 ft luxury inflatable with teak decks and sunpads. Soft over the waves, and very quick for its size.'],
  cigarette: ['Two engines, 2700 hp', 'A long, narrow go-fast boat. Trim the drives out and it rides on the last few feet of its hull.'],
  racer: ['Two engines, 2200 hp', 'A full offshore race boat with two seats. Be gentle with the trim: too far out and it starts to dance.'],
  mx37: ['Five outboards, 2250 hp', 'A 43 ft centre console with five outboards across the back and nine seats. Trim them up while you sit still and they throw a wall of water.'],
  jethydro: ['Blown drag engine, 3000 hp, jet drive', 'A jet drag boat with the driver sealed in a glass capsule. You can see its roost from across the map.'],
  turbinecat: ['Two turbines, 5600 hp', 'A 50 ft race catamaran with a jet-fighter canopy. It rides on the air between its two hulls.'],
  hydro: ['One turbine, 3000 hp', 'The fastest thing on the water. It only touches in three places, so turn gently at full speed or it skates wide.'],
  cruise: ['150 m long, eight decks', 'Your own cruise ship, with a pool deck and a water slide. It is slow to get going, needs a lot of room to turn, and leaves the biggest wake in the game.'],
  lc80: ['Turbo diesel, three diff locks, low range', 'The 4WD you start with, and it is free. Slow on the road and very hard to stop off it.'],
  gq: ['Turbo diesel, rear diff lock, low range', 'Lots of torque and soft, flexible suspension. It has a snorkel, so it can wade deep.'],
  trophy: ['V8, 850 hp, 40 inch tyres', 'A desert race truck. Its long-travel suspension soaks up jumps that would break a normal 4WD. It has no low range, so keep your speed up.'],
  db125: ['125cc two-stroke, 88 kg', 'The lightest bike. Not much happens at low revs, then it screams. Keep it pinned and carry your speed through the corners.'],
  db250: ['250cc two-stroke, 98 kg', 'Old-school and angry. The power arrives with a bang and lifts the front wheel, so lean forward.'],
  db450: ['450cc four-stroke, 108 kg', 'Pulls hard at any revs. The fastest bike, and the heaviest, and it wheelies whenever you open it up.'],
};
const GROUPS = [
  ['skis', 'Jet skis', 'Sit-down skis with trim. Tilt the jet up for tricks and rooster tails, and down to hold the nose in a turn.', (s) => !s.car && !s.boat && !s.standup, ['wave-air', 'A black and green jet ski flying off the top of a wave']],
  ['stand-ups', 'Stand-up skis', 'Small, light and made for flips. You steer by leaning the whole ski.', (s) => s.standup, ['backflip', 'A stand-up ski upside down over the sea at sunset']],
  ['boats', 'Boats', 'You can drive every one of them. Stop to drop the anchor, or jump the wake of somebody else’s.', (s) => s.boat, ['centre-console', 'A black and red boat with five outboard motors running across turquoise water']],
  ['4wds', '4WDs', 'For the sand, mud and rocks of the Turquoise Coast. They can tow a ski or a small boat to the ramp.', (s) => s.car && !s.car.bike, ['desert-truck', 'A white desert race truck in the air over a sand dune']],
  ['dirt-bikes', 'Dirt bikes', 'For the motocross track and the tracks around the Turquoise Coast.', (s) => s.car && s.car.bike, ['motocross', 'A blue dirt bike in mid-air above a dirt track']],
];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pct = (v) => Math.max(2, Math.round(Math.min(1, v > 1 ? v / 10 : v) * 100)); // (the 4WDs and bikes are out of 10)

export async function craftList() {
  // (bundled first: specs.js is written for the browser)
  const r = await esbuild.build({ entryPoints: [path.join(root, 'src/specs.js')], bundle: true, format: 'esm', write: false, logLevel: 'warning' });
  const { SKIS } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'));
  const all = SKIS.filter((s) => !s.admin && !s.retired);
  const card = (s) => {
    const [spec, what] = WORDS[s.id] || [s.tagline, s.blurb];
    const bars = [['Speed', s.stats.speed], ['Launch', s.stats.accel], ['Grip', s.stats.grip], ['Freestyle', s.stats.tricks]];
    return `<article>
<h3>${esc(s.name)}</h3>
<p class="spec"><span class="price">${s.price ? '$' + s.price.toLocaleString('en-US') : 'Free'}</span> · ${Math.round(s.top * 3.6)} km/h · ${esc(spec)}</p>
<p class="what">${esc(what)}</p>
<dl>${bars.map(([n, v]) => `<dt>${n}</dt><dd><i style="width:${pct(v)}%"></i></dd>`).join('')}</dl>
</article>`;
  };
  let n = 0;
  const html = GROUPS.map(([id, title, about, is, [shot, alt]]) => {
    const these = all.filter(is).sort((a, b) => a.price - b.price);
    n += these.length;
    return `<h2 id="${id}">${title}</h2>\n<p>${about}</p>\n<figure class="shot"><img src="./shots/${shot}.jpg" width="1280" height="720" loading="lazy" decoding="async" alt="${alt}"></figure>\n<div class="craft">\n${these.map(card).join('\n')}\n</div>`;
  }).join('\n\n');
  if (n !== all.length) throw new Error('craft guide: ' + n + ' of ' + all.length + ' craft are in a group');
  return html;
}

export async function craftPage() {
  const html = fs.readFileSync(path.join(root, 'craft-guide.html'), 'utf8').replace(/\r\n/g, '\n');
  const mark = /(<!-- craft: made by tools\/craft-guide\.mjs -->\n)[\s\S]*?(\n<!-- \/craft -->)/;
  if (!mark.test(html)) throw new Error('craft-guide.html has lost its craft markers');
  const list = await craftList();
  return html.replace(mark, (_, a, b) => a + list + b);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(root, 'craft-guide.html'), await craftPage());
  console.log('wrote craft-guide.html');
}
