// Brands. The web version (Vercel, claude.ai) uses the real names: Sea-Doo
// and its models, and the boat builders. The CrazyGames build swaps them all
// for made-up ones, as CrazyGames wants games free of other companies'
// brands: tools/build-crazygames.mjs sets JR_BRANDFREE, and nothing else
// does, so everywhere else this file changes nothing.

/* global JR_BRANDFREE */
export const BRANDFREE = typeof JR_BRANDFREE !== 'undefined' && JR_BRANDFREE === true;

// the maker on the hulls, the life jackets and the ski chip
export const MAKER = BRANDFREE ? 'SURGE' : 'SEA-DOO';

// Every rename, most specific first. The game runs its text through these
// (debrand), and the build runs them over the built files too, so the real
// names are not even in the files uploaded to CrazyGames.
const WORDS = [
  // model names (the horsepower stays in the name)
  ['SPARK TRIXX', 'TRICKSTER 90'],
  ['SPARK 2UP', 'BREEZE 60'],
  ['GTI SE 170', 'CRUISER 170'],
  ['GTR 230', 'CRUISER R 230'],
  ['RXP-X 325', 'VIPER 325'],
  ['RXT-X 325', 'BLADE 325'],
  ['RXP-X 600 TUNED', 'VIPER 600 TUNED'],
  ['EXPLORER PRO 170', 'VOYAGER 170'],
  ['WAKE PRO 230', 'WAKE SPORT 230'],
  ['GTX LIMITED 325', 'GRAND TOURER 325'],
  ['RXP-X 450 TURBO', 'VIPER 450 TURBO'],
  ['RXP-X 800 R', 'VIPER 800 R'],
  ['RXP-X 1500 APEX', 'VIPER 1500 APEX'],
  ['RXP-X 2000 HYPER', 'VIPER 2000 HYPER'],
  ['CIGARETTE 46', 'GO-FAST 46'],
  ['LAND CRUISER 80', 'TRAILMASTER 80'],
  ['LAND CRUISER', 'TRAILMASTER'],
  ['Land Cruiser', 'Trailmaster'],
  ['PATROL GQ', 'OUTBACK 4.2'],
  ['Patrol GQ', 'Outback 4.2'],
  ['GQ wagon', '4WD wagon'],
  ['old GQ', 'old 4WD'],
  ['TD42', '4.2 diesel'],
  ['TROPHY TRUCK', 'DESERT RACER'],
  ['Trophy Truck', 'Desert Racer'],
  ['Trophy truck', 'Desert racer'],
  ['trophy truck', 'desert racer'],
  ['80 series', '4WD wagon'],
  ['80-series', '4WD wagon'],
  ['MIDNIGHT EXPRESS 43', 'NIGHT RUNNER 43'],
  // the two boats whose write-ups name their builder
  ['A 46 ft cigarette go-fast (think Cigarette or Fountain): ', 'A 46 ft offshore go-fast: '],
  ['The Midnight Express 43 Open: a 43 ft', 'A 43 ft'],
  ['Open-water freestyle. Sea-Doo only.', 'Open-water freestyle on jet skis and boats.'],
  ['Sea-Doo models', 'Skis and boats'],
  ['Sea-Doo never built one', 'no factory builds one'],
  ['Sea-Doo God', 'Jet God'],
  ['SEA-DOO', 'SURGE'],
  ['Sea-Doo', 'Surge'],
  ['SPARK TRIXX', 'TRICKSTER 90'],
  ['Spark Trixx', 'Trickster 90'],
  ['Trixx', 'Trickster'],
  ['RXP-X skis', 'Viper skis'],
  ['RXP-X', 'Viper'],
  ['RXT-X', 'Blade'],
  ['playful GTI hull', 'playful Cruiser hull'],
  ['T3-R hull', 'race hull'],
  ['ST3 hull', 'deep-V hull'],
  ['Rotax ', ''],
  [/(\d{3,4}) ACE\b/g, '$1 cc'],
  ['iBR brake', 'Brake'],
  ['Extended VTS trim', 'Extended trim'],
  ['VTS trim up', 'Trim up'],
  ['title="VTS trim"', 'title="Trim"'],
  ['>VTS<', '>TRIM<'],
  ['Midnight Express', 'Night Runner'],
  ['MIDNIGHT EXPRESS', 'NIGHT RUNNER'],
  // the maker's own paint names
  ['Manta Green', 'Ray Green'],
  ['Gulfstream Blue', 'Gulf Blue'],
  ['Millenium Yellow', 'Sun Yellow'],
  ['Ice Metal', 'Ice Silver'],
];

export function debrand(s) {
  if (!BRANDFREE || typeof s !== 'string') return s;
  for (const [a, b] of WORDS) s = typeof a === 'string' ? s.split(a).join(b) : s.replace(a, b);
  return s;
}

// rename the skis and boats in the shop (specs.js calls this once)
export function debrandSpecs(list) {
  if (!BRANDFREE) return;
  for (const s of list) {
    s.name = debrand(s.name);
    s.tagline = debrand(s.tagline);
    s.blurb = debrand(s.blurb);
    for (const c of s.colorways || []) c.name = debrand(c.name);
  }
}

// What must not be left anywhere a player could read it (the build checks
// the page and the code against this).
export const BRANDS = /SEA-DOO|Sea-Doo|Rotax|RXP-X|RXT-X|SPARK|Spark Trixx|Trixx|TRIXX|GTI SE|GTX LIMITED|GTR 230|EXPLORER PRO|WAKE PRO|Cigarette|CIGARETTE|MIDNIGHT EXPRESS|Midnight Express|Fountain|\biBR\b|>VTS<|450R|\d ACE\b|Manta Green|Gulfstream|Millenium|LAND CRUISER|Land Cruiser|PATROL GQ|Patrol GQ|TD42|TROPHY TRUCK|Trophy [Tt]ruck/;
