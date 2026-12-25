// Your character's look (picked in the garage): skin, hair and its colour,
// a hat, shades, a beard. No three.js here: the save and the network use it.

export const SKINS = [0xeab896, 0xe2b08a, 0xc78f6a, 0xa8714d, 0x7e5034, 0x573522];
export const HAIR_COLORS = [0x17110c, 0x2a1c12, 0x5b3a1f, 0x9a6a36, 0xd8b06a, 0x8f8f8f, 0xb8382c, 0x2f6fd8];
export const HAIRS = ['short', 'buzz', 'long', 'curly', 'bun', 'bald'];
export const HATS = ['back', 'front', 'bucket', 'beanie', 'none'];
export const BEARDS = ['none', 'stubble', 'full'];
export const DEFAULT_CHAR = Object.freeze({ skin: 2, hair: 'short', hairC: 1, hat: 'front', shades: true, beard: 'none' });

// a saved look, cleaned up (anything odd falls back to the default)
export function cleanChar(c) {
  const d = DEFAULT_CHAR;
  if (!c || typeof c !== 'object') return { ...d };
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  const idx = (v, n, def) => (Number.isInteger(v) && v >= 0 && v < n ? v : def);
  return {
    skin: idx(c.skin, SKINS.length, d.skin),
    hair: pick(c.hair, HAIRS, d.hair),
    hairC: idx(c.hairC, HAIR_COLORS.length, d.hairC),
    hat: pick(c.hat, HATS, d.hat),
    shades: c.shades === undefined ? d.shades : !!c.shades,
    beard: pick(c.beard, BEARDS, d.beard),
  };
}
// (sent online as a short array)
export const packChar = (c) => [c.skin, HAIRS.indexOf(c.hair), c.hairC, HATS.indexOf(c.hat), c.shades ? 1 : 0, BEARDS.indexOf(c.beard)];
export function unpackChar(a) {
  if (!Array.isArray(a) || a.length !== 6) return null;
  return cleanChar({ skin: a[0], hair: HAIRS[a[1]], hairC: a[2], hat: HATS[a[3]], shades: !!a[4], beard: BEARDS[a[5]] });
}

