// The online rooms and their names, shared by the game and the server
// (server/src/room.js), so both agree on what exists and how many fit.
//
//   lobby              everyone online: names, chat, the shared world
//   m-<map>            a map's own public lobby; m-<map>-2 and -3 open when
//                      the one before is full
//   p-<code>           a private lobby: only riders sent its invite link know
//                      the code (six letters and digits)
//   lobby-1 … lobby-5  the numbered lobbies from before maps had their own
//                      (pages that have not reloaded yet, and old invite links)
// (point: the point break, a map on its way. Listed here already so the
// server that goes out with these lobbies knows its lobby and leaderboards too)
export const MAP_IDS = ['bay', 'reef', 'bombie', 'lake', 'storm', 'gorge', 'beach', 'point', 'harbour', 'coast', 'range'];
export const MAP_MAX = 32; // riders in one map lobby
export const MAP_ROOMS = 3; // public lobbies a map can fill
export const PRIVATE_MAX = 12;
const OLD = { 'lobby-1': 32, 'lobby-2': 32, 'lobby-3': 8, 'lobby-4': 8, 'lobby-5': 8 };
const MAP_RE = /^m-([a-z]{2,10})(?:-([2-9]))?$/;
const PRIVATE_RE = /^p-[a-z0-9]{6}$/;

export const mapRoom = (map, n = 1) => 'm-' + map + (n > 1 ? '-' + n : '');
export const mapRooms = (map) => Array.from({ length: MAP_ROOMS }, (_, i) => mapRoom(map, i + 1));
// the map a public room belongs to ('' for any other room)
export const roomMap = (name) => {
  const m = MAP_RE.exec(String(name || ''));
  return m && MAP_IDS.includes(m[1]) && (!m[2] || +m[2] <= MAP_ROOMS) ? m[1] : '';
};
export const isPrivate = (name) => PRIVATE_RE.test(String(name || ''));
export const isOld = (name) => Object.hasOwn(OLD, String(name || ''));
// how many riders a room holds: 0 for a name that is no room
export const roomMax = (name) => {
  name = String(name || '');
  if (name === 'lobby') return 1000;
  if (name === 'test') return 100;
  if (isOld(name)) return OLD[name];
  if (roomMap(name)) return MAP_MAX;
  if (isPrivate(name)) return PRIVATE_MAX;
  return 0;
};
// a new private lobby's code
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
