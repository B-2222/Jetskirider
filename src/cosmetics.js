// The style shop: things to buy once you have the skis you want, and to show
// off online (everyone sees your wrap, jet colour, outfit and name tag).
// Some unlock for free at a level (lv). Three-free (the save uses it).

// Wraps go on whichever ski you ride. finish: how the paint looks.
export const WRAPS = [
  { id: 'pink', name: 'Hot Pink', price: 8000, cw: { hull: 0xf4f6f8, deck: 0xff2f92, accent: 0xffffff, seat: 0x1a1d21, trim: 0xff2f92 } },
  { id: 'carbon', name: 'Carbon', price: 15000, lv: 20, cw: { hull: 0x121316, deck: 0x1c1e22, accent: 0x3a3f46, seat: 0x0e0f11, trim: 0xff3b1f }, finish: 'satin' },
  { id: 'neon', name: 'Neon Glow', price: 20000, cw: { hull: 0x0b0c0e, deck: 0x101114, accent: 0x39ff6a, seat: 0x101114, trim: 0x39ff6a }, finish: 'neon' },
  { id: 'chrome', name: 'Chrome', price: 30000, lv: 40, cw: { hull: 0xd9dde2, deck: 0xc8ced4, accent: 0x1a1c20, seat: 0x15171a, trim: 0x8fd8ff }, finish: 'chrome' },
  { id: 'gold', name: 'Solid Gold', price: 75000, cw: { hull: 0xd4a63a, deck: 0xe8c25a, accent: 0x1a1508, seat: 0x15120a, trim: 0xffe08a }, finish: 'gold' },
  // the admin's own: black chrome and glowing gold, only with the admin code
  { id: 'barsa', name: 'Barsa Edition', price: 0, admin: true, cw: { hull: 0x0c0d0f, deck: 0x14161a, accent: 0xffc531, seat: 0x0c0d0f, trim: 0xffc531, art: 'barsa' }, finish: 'owner', flair: 'barsa' },
];

// MASTERY WRAPS: one per ski, earned by mastering that ski (mastery 10).
// Animated paint (see paint.js): fx, and colours a (base), b (second), c (glow).
// Wear one on any ski once you have it.
const MW = (ski, name, fx, a, b, c, cw) => ({ id: 'm-' + ski, name, mastery: ski, price: 0, cw, paint: { fx, a, b, c } });
export const MASTERY_WRAPS = [
  MW('trixx', 'Toxic Flow', 1, 0x07140c, 0x1f3d18, 0x9dff3a, { hull: 0x0b120d, deck: 0x14211a, accent: 0x9dff3a, seat: 0x0c0f0d, trim: 0x9dff3a }),
  MW('spark', 'Pearl Shift', 0, 0xf2f5f7, 0x2f7dff, 0x7ff0ff, { hull: 0xe9eef2, deck: 0xdfe7ec, accent: 0x5fc8ff, seat: 0x1a1d21, trim: 0x5fc8ff }),
  MW('explorer', 'Copper Dusk', 0, 0x10202e, 0xc0643a, 0xffb27a, { hull: 0x10202e, deck: 0x173045, accent: 0xc0643a, seat: 0x14110f, trim: 0xe08a58 }),
  MW('gti', 'Glacier', 5, 0xbfd8e6, 0xf4fbff, 0xcff4ff, { hull: 0xd6e6ef, deck: 0xbfd8e6, accent: 0x6fc6ff, seat: 0x1b1e22, trim: 0x8fdcff }),
  MW('sfree', 'Live Wire', 4, 0x07090c, 0x1d2a33, 0x39e6ff, { hull: 0x07090c, deck: 0x0d1217, accent: 0x39e6ff, seat: 0x101316, trim: 0x39e6ff }),
  MW('gtr', 'Ember', 3, 0x0a0908, 0x2a120a, 0xff6a13, { hull: 0x0a0908, deck: 0x141110, accent: 0xff6a13, seat: 0x0c0b0a, trim: 0xff6a13 }),
  MW('wake', 'Hazard Grid', 4, 0x0c0c0a, 0x2a2a12, 0xffd21f, { hull: 0x0c0c0a, deck: 0x15150f, accent: 0xffd21f, seat: 0x0f0f0c, trim: 0xffd21f }),
  MW('srace', 'Deep Caustic', 7, 0x02202f, 0x063f55, 0x7ff0ff, { hull: 0x031a26, deck: 0x05293a, accent: 0x5fe1ff, seat: 0x0d1418, trim: 0x5fe1ff }),
  MW('rxt', 'Storm Cell', 6, 0x0e1117, 0x56606e, 0x9fd4ff, { hull: 0x14171d, deck: 0x262b33, accent: 0x8fc8ff, seat: 0x101216, trim: 0x8fc8ff }),
  MW('gtx', 'Champagne Shift', 0, 0x2a2018, 0xd9b56a, 0xfff0c8, { hull: 0x2a2018, deck: 0x3a2d20, accent: 0xd9b56a, seat: 0x1a140f, trim: 0xd9b56a }),
  MW('rxp', 'Manta Scan', 2, 0x16191c, 0x2dff8f, 0x2dff8f, { hull: 0x101216, deck: 0x1b1e22, accent: 0x2dff8f, seat: 0x101114, trim: 0x2dff8f }),
  MW('sfreepro', 'Inferno', 3, 0x0b0606, 0x3a0b08, 0xff2a10, { hull: 0x0b0606, deck: 0x160b0a, accent: 0xff2a10, seat: 0x0d0909, trim: 0xff3b1f }),
  MW('rxp450', 'Cobalt Scan', 2, 0x111522, 0x5f8dff, 0x4f7bff, { hull: 0x0c0f18, deck: 0x151a28, accent: 0x5f8dff, seat: 0x0f1116, trim: 0x5f8dff }),
  MW('rxp800', 'Redline Scan', 2, 0x140707, 0xff2a2a, 0xff2a2a, { hull: 0x0b0c0e, deck: 0x15171a, accent: 0xff2a2a, seat: 0x101114, trim: 0xff2a2a }),
  MW('srace500', 'Arc Flash', 6, 0x03060e, 0x10214a, 0xb8e4ff, { hull: 0x05070c, deck: 0x0c1220, accent: 0x8fd0ff, seat: 0x0c0e12, trim: 0x8fd0ff }),
  MW('rxp1500', 'Molten Chrome', 1, 0x3a414a, 0xdfe5ea, 0xff6a13, { hull: 0x1a1d22, deck: 0x2a2f36, accent: 0xff6a13, seat: 0x0f1013, trim: 0xff6a13 }),
  MW('rxp600', 'Liquid Gold', 1, 0x0b0905, 0x6b4f12, 0xffc531, { hull: 0x0b0905, deck: 0x17130a, accent: 0xffc531, seat: 0x0d0b07, trim: 0xffc531 }),
  MW('hyper2000', 'Event Horizon', 1, 0x030306, 0x1a1030, 0xb48cff, { hull: 0x030306, deck: 0x0b0912, accent: 0xb48cff, seat: 0x08070c, trim: 0xb48cff }),
  MW('hyper1000', 'Gold Storm', 6, 0x15120a, 0x4a3d16, 0xffd36b, { hull: 0x15120a, deck: 0x221c0f, accent: 0xffd36b, seat: 0x0f0d08, trim: 0xffd36b }),
];
MASTERY_WRAPS.forEach((w) => {
  if (w.mastery.startsWith('hyper')) w.admin = true;
});

// CRATE ITEMS: only from mystery crates (crate: rarity). Legendary wraps are
// animated like the mastery ones.
export const RARITY = {
  common: { name: 'COMMON', color: '#9fb6c2' },
  rare: { name: 'RARE', color: '#3fa9ff' },
  epic: { name: 'EPIC', color: '#b06bff' },
  legendary: { name: 'LEGENDARY', color: '#ffb020' },
  mythic: { name: 'MYTHIC', color: '#ff3b3b' },
};
const CW = (hull, deck, accent, trim) => ({ hull, deck, accent, seat: 0x111214, trim });
export const CRATE_WRAPS = [
  { id: 'c-pearl', name: 'White Pearl', crate: 'epic', price: 0, cw: CW(0xeef0ee, 0xe3e6e4, 0xb9c2c8, 0x9fd8ff), finish: 'chrome' },
  { id: 'c-titanium', name: 'Brushed Titanium', crate: 'epic', price: 0, cw: CW(0x8d949a, 0x7b8288, 0x1b1d20, 0xff6a13), finish: 'chrome' },
  { id: 'c-military', name: 'Matte Olive', crate: 'epic', price: 0, cw: CW(0x3c4430, 0x4a5339, 0x15160f, 0xffa630), finish: 'satin' },
  { id: 'c-copper', name: 'Burnt Copper', crate: 'epic', price: 0, cw: CW(0x7a3d22, 0x93502e, 0x140c08, 0xffb27a), finish: 'gold' },
  { id: 'c-quicksilver', name: 'Quicksilver', crate: 'legendary', price: 0, cw: CW(0xc9d0d6, 0xb3bcc4, 0x20242a, 0xffffff), paint: { fx: 1, a: 0x6e7881, b: 0xdfe6ec, c: 0xffffff } },
  { id: 'c-thunder', name: 'Thunderhead', crate: 'legendary', price: 0, cw: CW(0x120f1c, 0x241d36, 0xc18cff, 0xc18cff), paint: { fx: 6, a: 0x110e1a, b: 0x3b2f55, c: 0xc89bff } },
  { id: 'c-magma', name: 'Magma Core', crate: 'legendary', price: 0, cw: CW(0x0a0605, 0x1a0c08, 0xff4a1f, 0xff6a13), paint: { fx: 3, a: 0x0d0706, b: 0x4a1207, c: 0xff5a14 } },
  { id: 'c-lagoon', name: 'Lagoon Light', crate: 'legendary', price: 0, cw: CW(0x04303a, 0x075063, 0x9ff8ff, 0x9ff8ff), paint: { fx: 7, a: 0x03323e, b: 0x0a6e83, c: 0xb8fbff } },
  { id: 'c-neural', name: 'Neural', crate: 'legendary', price: 0, cw: CW(0x060a0c, 0x0e1519, 0x5dffc4, 0x5dffc4), paint: { fx: 4, a: 0x05090b, b: 0x14262a, c: 0x5dffc4 } },
  // MYTHIC: the rarest and best. Mostly from Elite crates.
  { id: 'x-nebula', name: 'Nebula', crate: 'mythic', price: 0, cw: CW(0x05040c, 0x0d0a1c, 0xbff4ff, 0xbff4ff), paint: { fx: 8, a: 0x04030a, b: 0x3a1a6a, c: 0xbff4ff } },
  { id: 'x-reactor', name: 'Reactor Core', crate: 'mythic', price: 0, cw: CW(0x040807, 0x0a1512, 0x5dffd0, 0x5dffd0), paint: { fx: 9, a: 0x030706, b: 0x0b4a42, c: 0x6dffd8 } },
  { id: 'x-solar', name: 'Solar Flare', crate: 'mythic', price: 0, cw: CW(0x120700, 0x1e0d03, 0xffc531, 0xffc531), paint: { fx: 9, a: 0x0f0500, b: 0x8a2e05, c: 0xffd36b } },
  { id: 'x-phantom', name: 'Phantom', crate: 'mythic', price: 0, cw: CW(0x0a0b0d, 0x121418, 0x9fe8ff, 0x9fe8ff), paint: { fx: 10, a: 0x07080a, b: 0x1a222b, c: 0x9fe8ff } },
];

// EARNED WRAPS: never sold and never in a crate, free for turning up (earn:
// 'streak' is five days in a row, a month's id is that month's challenge, see
// daily.js). Strings of lights (lights.js) over whatever you ride, boats too;
// the monthly ones also paint a jet ski. No cw: over your own colours.
export const EARNED_WRAPS = [
  { id: 'e-party', name: 'Party Lights', earn: 'streak', price: 0, color: 0xff3b6b, lights: { c: [0xff1f1f, 0x1fff4a, 0x2a4bff, 0xffb01f, 0xff2fd0, 0x7a3bff], mode: 'twinkle' } },
  { id: 'e-heatwave', name: 'Heatwave', earn: '2027-01', price: 0, color: 0xff7a1f, cw: CW(0x1a0806, 0x2a0e08, 0xff7a1f, 0xffb01f), paint: { fx: 1, a: 0x1c0608, b: 0xd8400f, c: 0xffc04a }, lights: { c: [0xff4a0f, 0xffb01f, 0xff2f6a, 0xffd84a], mode: 'wave' } },
  { id: 'e-heartbeat', name: 'Heartbeat', earn: '2027-02', price: 0, color: 0xff2f7a, cw: CW(0x1c0610, 0x2c0a1a, 0xff2f7a, 0xff6aa0), paint: { fx: 0, a: 0x3a0618, b: 0xff2f7a, c: 0xffc0dc }, lights: { c: [0xff1f4a, 0xff5fa0, 0xffd0e0], mode: 'beat' } },
  { id: 'e-cyclone', name: 'Cyclone', earn: '2027-03', price: 0, color: 0x3fe0ff, cw: CW(0x06141a, 0x0b222b, 0x3fe0ff, 0x8ff5ff), paint: { fx: 6, a: 0x06141a, b: 0x1d5a6a, c: 0x8ff5ff }, lights: { c: [0x1fd8ff, 0x2a7bff, 0xe0ffff], mode: 'chase' } },
];

WRAPS.push(...MASTERY_WRAPS, ...CRATE_WRAPS, ...EARNED_WRAPS);

// Jet stream colours (a tint over the white water).
export const JETS = [
  { id: 'ice', name: 'Ice Blue', price: 6000, lv: 10, color: 0x7fd8ff },
  { id: 'pink', name: 'Bubblegum', price: 6000, color: 0xff5fb0 },
  { id: 'lime', name: 'Toxic Lime', price: 8000, color: 0x9dff3a },
  { id: 'purple', name: 'Purple Haze', price: 8000, color: 0xa66bff },
  { id: 'gold', name: 'Gold', price: 12000, color: 0xffc531 },
  { id: 'inferno', name: 'Inferno', price: 40000, lv: 50, color: 0xff5a1f },
  { id: 'c-seaglass', name: 'Sea Glass', crate: 'common', price: 0, color: 0x8fe8d0 },
  { id: 'c-smoke', name: 'Smoke', crate: 'common', price: 0, color: 0x9aa3ad },
  { id: 'c-plasma', name: 'Plasma', crate: 'rare', price: 0, color: 0x7b6bff },
  { id: 'c-blood', name: 'Blood Orange', crate: 'rare', price: 0, color: 0xff6a3d },
];

// Rider outfits: a whole kit. The life vest (its colour, panels and print),
// the tee and sleeves, the boardshorts, the cap, gloves and the straps.
// color is the swatch in the shop.
export const OUTFITS = [
  { id: 'white', name: 'White Out', price: 3000, color: 0xf2f2f2, kit: { pattern: 'race', vest: '#eef1f4', panel: '#15171b', text: '#15171b', tee: 0xe6e9ec, shorts: '#eef1f4', shortsPanel: '#15171b', stripe: '#15171b', cap: 0xf2f4f6, accent: 0x15171b, gloves: 0x15171b, shoe: 0xe9ecef } },
  { id: 'blue', name: 'Deep Blue', price: 3000, lv: 5, color: 0x1f7bff, kit: { pattern: 'wave', vest: '#1360d8', panel: '#7fe3ff', text: '#ffffff', tee: 0x0f1d33, shorts: '#0f1d33', shortsPanel: '#1f7bff', stripe: '#7fe3ff', cap: 0x1f7bff, accent: 0x7fe3ff, gloves: 0x0f1d33, shoe: 0x0f1d33 } },
  { id: 'lime', name: 'Toxic Lime', price: 4000, color: 0xb6f01e, kit: { pattern: 'chevron', vest: '#b6f01e', panel: '#101114', text: '#101114', tee: 0x101114, shorts: '#101114', shortsPanel: '#b6f01e', stripe: '#b6f01e', cap: 0x101114, accent: 0xb6f01e, gloves: 0xb6f01e, shoe: 0x101114 } },
  { id: 'pink', name: 'Hot Pink', price: 4000, color: 0xff2f92, kit: { pattern: 'split', vest: '#ff2f92', panel: '#ffffff', text: '#ffffff', tee: 0xf4f4f2, shorts: '#ff2f92', shortsPanel: '#ffffff', stripe: '#15171b', cap: 0xff2f92, accent: 0xffffff, gloves: 0xffffff, shoe: 0xf4f4f2 } },
  { id: 'stealth', name: 'Stealth', price: 7000, color: 0x2a2d33, kit: { pattern: 'reflect', vest: '#0c0d0f', panel: '#9aa3ad', text: '#9aa3ad', tee: 0x0c0d0f, shorts: '#0c0d0f', shortsPanel: '#2a2d33', stripe: '#9aa3ad', cap: 0x0c0d0f, accent: 0x9aa3ad, gloves: 0x0c0d0f, shoe: 0x0c0d0f } },
  { id: 'camo', name: 'Reef Camo', price: 9000, lv: 15, color: 0x2f8f8a, kit: { pattern: 'camo', vest: '#1d5c63', panel: '#0e2a30', camo: ['#2f8f8a', '#0e2a30', '#7fc9b8'], text: '#e9f5f2', tee: 0x0e2a30, shorts: '#0e2a30', shortsPanel: '#2f8f8a', stripe: '#7fc9b8', cap: 0x1d5c63, accent: 0xff8a3d, gloves: 0x0e2a30, shoe: 0x0e2a30 } },
  { id: 'gold', name: 'Gold', price: 10000, color: 0xffc531, kit: { pattern: 'race', vest: '#101114', panel: '#ffc531', text: '#ffc531', tee: 0x101114, shorts: '#101114', shortsPanel: '#ffc531', stripe: '#ffc531', cap: 0xffc531, accent: 0xffc531, gloves: 0xffc531, shoe: 0x101114 } },
  { id: 'c-glacier', name: 'Glacier Kit', crate: 'rare', price: 0, color: 0xcfeeff, kit: { pattern: 'chevron', vest: '#e9f6ff', panel: '#5fb8e6', text: '#1b3a4b', tee: 0x1b3a4b, shorts: '#1b3a4b', shortsPanel: '#cfeeff', stripe: '#5fb8e6', cap: 0xe9f6ff, accent: 0x5fb8e6, gloves: 0x1b3a4b, shoe: 0x1b3a4b } },
  { id: 'c-midnight', name: 'Midnight Kit', crate: 'epic', price: 0, color: 0x1b2440, kit: { pattern: 'reflect', vest: '#0d1222', panel: '#c9a24a', text: '#c9a24a', tee: 0x0d1222, shorts: '#0d1222', shortsPanel: '#1b2440', stripe: '#c9a24a', cap: 0x0d1222, accent: 0xc9a24a, gloves: 0xc9a24a, shoe: 0x0d1222 } },
];

// Name tags: the colour of your name over your ski for everyone else.
export const TAGS = [
  { id: 'neon', name: 'Neon', price: 5000, lv: 30, color: '#39ff6a' },
  { id: 'pink', name: 'Pink', price: 5000, color: '#ff5fb0' },
  { id: 'gold', name: 'Gold', price: 12000, color: '#ffc531' },
  { id: 'ice', name: 'Ice', price: 25000, color: '#7fd8ff' },
  { id: 'c-mint', name: 'Mint', crate: 'common', price: 0, color: '#7dffcf' },
  { id: 'c-coral', name: 'Coral', crate: 'common', price: 0, color: '#ff8a70' },
  { id: 'c-steel', name: 'Steel', crate: 'common', price: 0, color: '#b8c4cc' },
  { id: 'c-violet', name: 'Violet', crate: 'rare', price: 0, color: '#b48cff' },
];

// Animated decals: light that lives on the hull sides and moves with the
// ski. Some react to the engine (shift lights fill with the revs, afterburn
// glows with the throttle, the tide line flows faster with speed). Others
// see them too. fx: the effect (see flair.js); color: the swatch.
export const DECALS = [
  { id: 'scan', name: 'Scanner', price: 12000, fx: 0, color: 0x9fe8ff, c2: 0xffffff },
  { id: 'chrome', name: 'Liquid Chrome', price: 15000, fx: 2, color: 0xdfe8f0, c2: 0xffffff },
  { id: 'tide', name: 'Tide Line', price: 18000, lv: 20, fx: 3, color: 0x2de2c8, c2: 0xd9fff8 },
  { id: 'heat', name: 'Afterburn', price: 25000, fx: 4, color: 0xffb020, c2: 0xff2a10 },
  { id: 'shift', name: 'Shift Lights', price: 35000, lv: 35, fx: 1, color: 0x39ff6a, c2: 0x5fb4ff },
  { id: 'c-redscan', name: 'Red Scanner', crate: 'rare', price: 0, fx: 0, color: 0xff3b3b, c2: 0xffd0d0 },
  { id: 'c-goldchrome', name: 'Gold Pinstripe', crate: 'rare', price: 0, fx: 2, color: 0xffc531, c2: 0xfff4c8 },
  { id: 'c-violettide', name: 'Violet Tide', crate: 'epic', price: 0, fx: 3, color: 0x9b6bff, c2: 0xe6d8ff },
  { id: 'c-blueburn', name: 'Blue Afterburn', crate: 'epic', price: 0, fx: 4, color: 0x7fd8ff, c2: 0x2a5cff },
];

// Underglow: neon under the hull that lights the water round the ski.
// mode: steady, breathe (a slow pulse), throttle (brighter on the gas),
// chase (a light runs round the hull).
export const GLOWS = [
  { id: 'ice', name: 'Ice', price: 8000, color: 0x5fd0ff, mode: 'steady' },
  { id: 'toxic', name: 'Toxic', price: 8000, color: 0x39ff6a, mode: 'steady' },
  { id: 'uv', name: 'Ultraviolet', price: 12000, color: 0x7a45ff, mode: 'breathe' },
  { id: 'red', name: 'Red Line', price: 16000, lv: 25, color: 0xff2a2a, mode: 'throttle' },
  { id: 'chase', name: 'Chase', price: 25000, color: 0xbff4ff, mode: 'chase' },
  { id: 'c-amber', name: 'Amber', crate: 'common', price: 0, color: 0xffa630, mode: 'steady' },
  { id: 'c-mint', name: 'Mint Breathe', crate: 'rare', price: 0, color: 0x5dffc4, mode: 'breathe' },
  { id: 'c-ruby', name: 'Ruby Chase', crate: 'epic', price: 0, color: 0xff3355, mode: 'chase' },
];

// SEASON PASS ITEMS: won on the free season pass (pass: the season's id; the
// tier each one sits on is in pass.js). Never sold, never in a crate, and gone
// from the pass when the season ends (whoever won one keeps it).
// PEARL SHOP ITEMS: bought with Pearls (pearls: the price), the currency the
// pass pays. Style only. Both kinds are kept in the save like anything bought.
const KIT = (pattern, vest, panel, text, tee, shorts, shortsPanel, stripe, cap, accent, gloves, shoe, camo) => ({ pattern, vest, panel, text, tee, shorts, shortsPanel, stripe, cap, accent, gloves, shoe, ...(camo ? { camo } : {}) });
export const PASS_ITEMS = {
  wrap: [
    { id: 's1-swell', name: 'Summer Swell', pass: 's01', price: 0, color: 0x1fb6d8, cw: CW(0x06283a, 0x0a4a66, 0xffc04a, 0x7fe8ff), paint: { fx: 7, a: 0x05303f, b: 0x1290b0, c: 0xffd98a } },
    { id: 'q-mother', name: 'Mother of Pearl', pearls: 500, price: 0, color: 0xe9e2ff, cw: CW(0xf1ecf7, 0xe4def0, 0xb9a8e8, 0xbff4ff), paint: { fx: 0, a: 0xf3eef8, b: 0xb7a2f0, c: 0xbff7ff } },
  ],
  jet: [
    { id: 's1-coral', name: 'Coral Spray', pass: 's01', price: 0, color: 0xff7a5a },
    { id: 's1-golden', name: 'Golden Hour', pass: 's01', price: 0, color: 0xffc04a },
    { id: 'q-mist', name: 'Pearl Mist', pearls: 150, price: 0, color: 0xe2d8ff },
  ],
  dec: [{ id: 's1-swell', name: 'Swell Line', pass: 's01', price: 0, fx: 3, color: 0x3fc8ff, c2: 0xfff0c0 }],
  glow: [
    { id: 's1-lagoon', name: 'Lagoon', pass: 's01', price: 0, color: 0x2de2c8, mode: 'breathe' },
    { id: 'q-moon', name: 'Moonlight', pearls: 200, price: 0, color: 0xdcd4ff, mode: 'breathe' },
  ],
  fit: [
    { id: 's1-boardwalk', name: 'Boardwalk', pass: 's01', price: 0, color: 0xff7a4a, kit: KIT('floral', '#ff7a4a', '#fff1d6', '#fff1d6', 0xfff6ea, '#0f6d7a', '#ff7a4a', '#fff1d6', 0xfff1d6, 0x0f6d7a, 0x0f3a44, 0xfff6ea, ['#fff1d6', '#ffd24a', '#0f6d7a']) },
    { id: 's1-reef', name: 'Reef Patrol', pass: 's01', price: 0, color: 0x0fb5a8, kit: KIT('swell', '#08384a', '#0fb5a8', '#bff4ee', 0x062a38, '#062a38', '#0fb5a8', '#bff4ee', 0x0fb5a8, 0xbff4ee, 0x062a38, 0x062a38, ['#0a6f8a', '#0fb5a8', '#bff4ee']) },
    { id: 's1-sunset', name: 'Sunset Session', pass: 's01', price: 0, color: 0xff8a3d, kit: KIT('sunset', '#2a1440', '#ff8a3d', '#ffe9c2', 0x2a1440, '#2a1440', '#ff4f7a', '#ffcf5a', 0xff8a3d, 0xffcf5a, 0x2a1440, 0x2a1440, ['#7a3bb8', '#ff4f7a', '#ff8a3d', '#ffcf5a']) },
    { id: 's1-night', name: 'Night Surf', pass: 's01', price: 0, color: 0x39e6ff, kit: KIT('swell', '#070b14', '#39e6ff', '#39e6ff', 0x070b14, '#070b14', '#ff3fd0', '#39e6ff', 0x070b14, 0x39e6ff, 0x39e6ff, 0x070b14, ['#1b2a6a', '#ff3fd0', '#39e6ff']) },
    { id: 's1-patrol', name: 'Beach Patrol', pass: 's01', price: 0, color: 0xe8261f, kit: KIT('split', '#e8261f', '#ffd21f', '#ffffff', 0xffd21f, '#e8261f', '#ffd21f', '#ffffff', 0xe8261f, 0xffd21f, 0xffd21f, 0xe8261f) },
    { id: 's1-champ', name: 'Swell Champion', pass: 's01', price: 0, color: 0xffc04a, kit: KIT('swell', '#0b0c0f', '#ffc04a', '#ffc04a', 0x0b0c0f, '#0b0c0f', '#ffc04a', '#7fe8ff', 0x0b0c0f, 0xffc04a, 0xffc04a, 0x0b0c0f, ['#0a4a66', '#7fe8ff', '#ffc04a']) },
    { id: 'q-diver', name: 'Pearl Diver', pearls: 300, price: 0, color: 0xf1ecf7, kit: KIT('wave', '#f1ecf7', '#b7a2f0', '#3a2f55', 0x3a2f55, '#3a2f55', '#f1ecf7', '#bff7ff', 0xf1ecf7, 0xbff7ff, 0x3a2f55, 0xf1ecf7) },
    { id: 'q-coral', name: 'Coral Camo', pearls: 250, price: 0, color: 0xff6f91, kit: KIT('camo', '#c8385e', '#5a1230', '#ffe3ea', 0x5a1230, '#5a1230', '#ff6f91', '#ffb3c4', 0xc8385e, 0xffb3c4, 0x5a1230, 0x5a1230, ['#ff6f91', '#5a1230', '#ffb3c4']) },
  ],
  tag: [
    { id: 's1-seafoam', name: 'Seafoam', pass: 's01', price: 0, color: '#8ff0d0' },
    { id: 's1-sunset', name: 'Sunset', pass: 's01', price: 0, color: '#ff8a5a' },
    { id: 'q-pearl', name: 'Pearl', pearls: 120, price: 0, color: '#efe6ff' },
  ],
};
WRAPS.push(...PASS_ITEMS.wrap);
JETS.push(...PASS_ITEMS.jet);
DECALS.push(...PASS_ITEMS.dec);
GLOWS.push(...PASS_ITEMS.glow);
OUTFITS.push(...PASS_ITEMS.fit);
TAGS.push(...PASS_ITEMS.tag);

export const SHOP = [
  { kind: 'wrap', title: 'WRAPS', items: WRAPS },
  { kind: 'jet', title: 'JET COLOUR', items: JETS },
  { kind: 'dec', title: 'DECALS (ANIMATED)', items: DECALS },
  { kind: 'glow', title: 'UNDERGLOW', items: GLOWS },
  { kind: 'fit', title: 'OUTFIT', items: OUTFITS },
  { kind: 'tag', title: 'NAME TAG', items: TAGS },
];

export const itemOf = (kind, id) => {
  const s = SHOP.find((x) => x.kind === kind);
  return (s && s.items.find((i) => i.id === id)) || null;
};

// The look for a ski: its own colourway, or a wrap over it.
export function skiLook(spec, cwI, wrapId) {
  const w = wrapId && itemOf('wrap', wrapId);
  const own = spec.colorways[cwI] || spec.colorways[0];
  return w ? { cw: w.cw || own, finish: w.finish || null, flair: w.flair || null, paint: w.paint || null, lights: w.lights || null } : { cw: own, finish: null, flair: null, paint: null, lights: null };
}

// Paint finish on a built ski: chrome and gold go metallic, neon glows.
export function applyFinish(group, finish, cw) {
  if (!finish) return;
  group.traverse((o) => {
    const m = o.material;
    if (!m || !m.isMeshPhysicalMaterial) return;
    const body = m.clearcoat > 0.4; // the painted panels
    if ((finish === 'chrome' || finish === 'gold') && body) {
      m.metalness = 1;
      m.roughness = finish === 'chrome' ? 0.12 : 0.2;
      m.clearcoat = 1;
    } else if (finish === 'owner' && body) {
      // black chrome
      m.metalness = 0.9;
      m.roughness = 0.16;
      m.clearcoat = 1;
      if (m.color && m.color.getHex() === cw.trim) {
        m.emissive.setHex(cw.trim);
        m.emissiveIntensity = 0.9;
      }
    } else if (finish === 'owner' && m.color && m.color.getHex() === cw.trim) {
      m.emissive.setHex(cw.trim);
      m.emissiveIntensity = 1.2;
    } else if (finish === 'satin' && body) {
      m.roughness = 0.55;
      m.clearcoat = 0.3;
    } else if (finish === 'neon' && m.color && m.color.getHex() === cw.trim) {
      m.emissive.setHex(cw.trim);
      m.emissiveIntensity = 1.4;
    }
  });
}

// The rider's colourway with an outfit on (the whole kit).
export function riderLook(cw, fitId) {
  const f = fitId && itemOf('fit', fitId);
  return f ? { ...cw, trim: f.color, kit: f.kit } : cw;
}
