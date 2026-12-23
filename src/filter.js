// A light word filter for chat, names and leaderboard names: swears and
// slurs turn into stars. It reads through l33t spelling, stretched letters
// (fuuuck) and symbols stuck in the middle (f.u.c.k). Short words that hide
// inside normal ones (ass in class, cock in peacock) only count on their own.

// anywhere inside a word
const ROOTS = ['fuck', 'fuk', 'fck', 'fuc', 'shit', 'cunt', 'nigg', 'niga', 'nigr', 'fagot', 'faggot', 'fagget', 'bitch', 'biatch', 'whore', 'slut', 'wank', 'bollock', 'twat', 'retard', 'dildo', 'porn', 'pussy', 'bastard', 'asshole', 'arsehole', 'motherf', 'dickhead', 'jizz', 'spastic', 'tranny', 'kike', 'chink', 'coon', 'wetback', 'beaner', 'rapist', 'molest', 'pedo', 'paedo'];
// only as a whole word
const WHOLE = new Set(['ass', 'arse', 'asses', 'cum', 'cock', 'cocks', 'dick', 'dicks', 'fag', 'fags', 'rape', 'raped', 'tits', 'titty', 'hoe', 'hoes', 'kys', 'penis', 'vagina', 'sex', 'nazi', 'nazis', 'hitler', 'spaz', 'prick', 'boob', 'boobs', 'damn']);

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e' };

function norm(w) {
  let s = '';
  for (const ch of w.toLowerCase()) {
    const c = LEET[ch] || ch;
    if (c >= 'a' && c <= 'z') s += c;
  }
  return s;
}

const squash = (s) => s.replace(/(.)\1+/g, '$1');

function bad(word) {
  const n = norm(word);
  if (!n) return false;
  const q = squash(n);
  if (WHOLE.has(n) || WHOLE.has(q)) return true;
  for (const r of ROOTS) if (n.includes(r) || q.includes(squash(r))) return true;
  return false;
}

// the text with any bad words starred out
export function cleanWords(text) {
  const s = String(text || '');
  if (!s) return s;
  // whole tokens first (keeps punctuation round normal words)
  let out = s.replace(/[^\s]+/g, (w) => (bad(w) ? '*'.repeat(Math.min(w.length, 8)) : w));
  // words split up with spaces or dots: "f u c k", "s.h.i.t"
  const joined = norm(out.replace(/\*/g, ''));
  if (ROOTS.some((r) => joined.includes(r))) {
    out = out.replace(/(?:\b\w\b[\s.\-_]*){3,}/g, (m) => (bad(m.replace(/[\s.\-_]/g, '')) ? '*'.repeat(Math.min(m.trim().length, 8)) : m));
  }
  return out;
}

export const isClean = (text) => cleanWords(text) === String(text || '');

// ------------------------------------------------------------- kept names
// Names nobody can pick: the admin's own, and anything dressed up as staff.
// Read through capitals, spaces and symbols (a d m i n, a.d.m.i.n), l33t
// (adm1n, 4dmin), letters that only look the same (rn for m, cl for d, a
// Cyrillic а, full-width letters, accents), stretched letters (aadmin,
// barsaa) and anything stuck on either side (xXadminXx, barsa_fan). The
// server checks names the same way (server/src/saves.js, boards.js, room.js).
const KEPT = ['admin', 'barsa', 'moderator'];
const KEPT_OK = ['badminton']; // (everyday words with one inside)
const LOOK = { ...LEET, 6: 'b', 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'м': 'm', 'т': 't', 'в': 'b', 'к': 'k', 'н': 'h', 'ь': 'b', 'α': 'a', 'β': 'b', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'μ': 'u', 'ε': 'e', 'ѵ': 'v' };
function keptForm(name) {
  let s = '';
  for (const ch of String(name || '').normalize('NFKD').toLowerCase()) {
    const c = LOOK[ch] || ch;
    if (c >= 'a' && c <= 'z') s += c;
  }
  return s;
}
export function reservedName(name) {
  const base = keptForm(name);
  if (!base) return false;
  // (an l is an I either way, after rn and cl have had their turn)
  for (const v of [base, base.replace(/rn/g, 'm').replace(/cl/g, 'd')]) {
    let q = squash(v.replace(/l/g, 'i'));
    for (const w of KEPT_OK) q = q.split(squash(w)).join('.');
    if (KEPT.some((k) => q.includes(squash(k)))) return true;
  }
  return false;
}

// ------------------------------------------------------------------ renames
// Names the admin changed (from the signed world settings): everyone's game
// shows the new name for anyone using the old one, matched without caring
// about case or spaces. Chains (A to B, then B to C) follow through.
const nameKey = (s) => cleanWords(String(s || '')).toLowerCase().replace(/\s+/g, ' ').trim();
let RENAMES = new Map();
export function setRenames(list) {
  RENAMES = new Map();
  for (const r of list || []) if (r && r.f && r.n) RENAMES.set(nameKey(r.f), r.n);
}
export function renamed(name) {
  let n = name;
  for (let i = 0; i < 4 && n; i++) {
    const m = RENAMES.get(nameKey(n));
    if (!m || nameKey(m) === nameKey(n)) break;
    n = m;
  }
  return n;
}
export const sameName = (a, b) => nameKey(a) === nameKey(b);
