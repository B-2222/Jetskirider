// Where the game keeps things between visits. Normally the browser's
// localStorage. On CrazyGames it is their Data module instead (crazy.js
// switches it over): the same calls, and it follows a CrazyGames account to
// any device. Every caller already wraps these in try/catch, as storage can
// be switched off in the browser.

let impl = null;
const S = () => impl || localStorage;

export const kv = {
  getItem: (k) => S().getItem(k),
  setItem: (k, v) => S().setItem(k, String(v)),
  removeItem: (k) => S().removeItem(k),
};

export function useStorage(s) {
  impl = s;
}
