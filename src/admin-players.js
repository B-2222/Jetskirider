// Under the admin panel: PLAYERS ON NOW. Everyone with the game open right
// now, by the name they ride under, with where they are and, for a logged-in
// player, their numbers (level, cash, earned, spent, hours ridden, what they
// own). Game names and game numbers only: no emails, nothing else from the
// account. A rider who is not logged in is a guest: listed and marked, with
// no numbers (a guest's save lives in their own browser).
//
// Nothing here is secret, and nothing here trusts this page: the server only
// answers the admin's own account, and only a request signed with the key the
// admin code unlocks (server/src/desk.js, online). On a server from before
// this list, the names and places come from the lobby everyone is in, with
// no numbers.
import { ask, CLOUD } from './backend.js';
import { sign } from './world.js';
import { money } from './career.js';
import { roomMap, isPrivate, isOld } from './rooms.js';

const WHY = {
  'not the admin': 'Log in to your own admin account first.',
  login: 'Log in to your own admin account first.',
  code: "The server did not accept your admin key. Check this computer's clock, or press LOCK and type the code again.",
  'auth/network-request-failed': 'Could not reach the server. Check your connection.',
  'auth/too-many-requests': 'Too many requests. Wait a minute and try again.',
};
const EVERY = 20000; // ms between refreshes while the list is open
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const hours = (s) => (s >= 36000 ? Math.round(s / 3600) + ' h' : s >= 3600 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 60) + ' min');
const SORTS = [
  ['cash', 'MONEY', (a, b) => (b.cash ?? -1) - (a.cash ?? -1)],
  ['lv', 'LEVEL', (a, b) => (b.pr ?? -1) - (a.pr ?? -1) || (b.lv ?? -1) - (a.lv ?? -1)],
  ['rt', 'HOURS', (a, b) => (b.rt ?? -1) - (a.rt ?? -1)],
  ['n', 'NAME', (a, b) => a.n.localeCompare(b.n)],
];

export function mountPlayers(host, game) {
  if (!CLOUD || host.querySelector('.players-box')) return;
  const note = el('p', { className: 'mp-status' });
  note.setAttribute('role', 'status');
  const body = el('div', { className: 'pl-list' });
  const open = el('button', { type: 'button', textContent: 'OPEN LIST' });
  const shut = el('button', { type: 'button', textContent: 'CLOSE', hidden: true });
  const sorts = el('div', { className: 'pl-sorts', hidden: true });
  let rows = [], sort = 'cash', timer = 0, full = true;

  // where somebody is, in words
  const where = (r) => {
    const map = roomMap(r.lobby) || r.map;
    const at = map ? game.mapTitleOf(map) : '';
    if (!r.lobby) return 'In the menu or riding solo';
    if (isPrivate(r.lobby)) return 'Private lobby' + (at ? ' on ' + at : '');
    if (isOld(r.lobby)) return (at ? at + ', ' : '') + 'lobby ' + r.lobby.replace(/\D/g, '');
    return at ? at + ' lobby' + (/-\d$/.test(r.lobby) ? ' ' + r.lobby.slice(-1) : '') : 'In a lobby';
  };

  const draw = () => {
    const by = SORTS.find((s) => s[0] === sort)[2];
    const list = rows.slice().sort((a, b) => by(a, b) || a.n.localeCompare(b.n));
    body.replaceChildren(
      ...list.map((r) => {
        const tag = r.admin ? 'ADMIN' : r.banned ? 'BANNED' : r.guest ? (r.wait ? 'CHECKING' : 'GUEST') : '';
        const head = el('div', { className: 'pl-head' }, el('b', { textContent: r.n }), ...(tag ? [el('span', { className: 'pl-tag' + (r.guest ? ' guest' : r.banned ? ' bad' : ''), textContent: tag })] : []), ...(r.cash !== undefined ? [el('span', { className: 'pl-cash', textContent: money(r.cash) })] : []));
        const row = el('div', { className: 'pl-one' + (r.me ? ' me' : '') }, head, el('small', { className: 'pl-where', textContent: where(r) + (r.me ? ' · this is you' : '') }));
        if (r.cash !== undefined) {
          const fact = (k, v) => el('span', {}, el('i', { textContent: k }), v);
          row.append(
            el('div', { className: 'pl-facts' },
              fact('LEVEL', String(r.lv) + (r.pr ? ' · prestige ' + r.pr : '')), fact('EARNED', money(r.earned)), fact('SPENT', money(r.spent)), fact('RIDDEN', hours(r.rt || 0)),
              fact('CRAFT', String(r.craft)), fact('STYLE', String(r.style)), fact('CRATES', String(r.crates))),
          );
          if (r.acct && r.acct !== r.n) row.append(el('small', { className: 'pl-where', textContent: 'Account name: ' + r.acct }));
          if (game.adminLook && r.u) {
            const b = el('button', { type: 'button', textContent: 'LOOK' });
            b.addEventListener('click', () => game.adminLook(r.u));
            head.append(b);
          }
        } else if (r.guest && full) {
          row.append(el('small', { className: 'pl-where', textContent: r.wait ? 'Their game has not said who it is yet. Refresh in a moment.' : 'Not logged in: their money and progress are saved in their own browser, so there are no numbers.' }));
        } else if (!full && game.adminFind && r.n !== 'Rider') {
          const b = el('button', { type: 'button', textContent: 'FIND' });
          b.addEventListener('click', () => game.adminFind(r.n));
          head.append(b);
        }
        return row;
      }),
    );
    for (const b of sorts.children) b.setAttribute('aria-pressed', b.dataset.k === sort ? 'true' : 'false');
  };

  const load = async () => {
    const A = game.accounts;
    full = game.mp.mapsMode();
    if (!full) {
      // (a server from before this list: who the lobby says is on, no numbers)
      const me = game.mp.generalId && game.mp.generalId();
      rows = game.mp.room ? game.mp.room.peers().filter((p) => p.kind === 'viewer' && p.presence).map((p) => ({ id: p.peer, n: String(p.presence.n || 'Rider').slice(0, 16), lobby: typeof p.presence.lobby === 'string' ? p.presence.lobby : '', map: typeof p.presence.mp === 'string' ? p.presence.mp : '', me: p.peer === me })) : [];
      sorts.hidden = true;
      sort = 'n';
      draw();
      note.textContent = rows.length + (rows.length === 1 ? ' rider' : ' riders') + ' on now. Money and stats show here once the server update is live. Until then, FIND looks a name up in CHEAT WATCH.';
      return;
    }
    if (A.state !== 'in' || !A.k) throw Object.assign(new Error(), { code: 'login' });
    const j = JSON.stringify({ act: 'online', t: Date.now() });
    const r = await ask('/admin/online', { k: A.k, j, g: await sign(game.mp.adminKey, j) });
    const me = game.mp.generalId && game.mp.generalId();
    rows = r.rows.map((x) => ({ ...x, me: x.id === me }));
    sorts.hidden = false;
    if (sort === 'n' && !sorts.dataset.picked) sort = 'cash';
    draw();
    const guests = rows.filter((x) => x.guest).length, cash = rows.reduce((s, x) => s + (x.cash || 0), 0);
    note.textContent = rows.length + (rows.length === 1 ? ' rider' : ' riders') + ' on now: ' + (rows.length - guests) + ' logged in, ' + guests + (guests === 1 ? ' guest' : ' guests') + '. ' + money(cash) + ' between them. Refreshes by itself.';
  };
  const refresh = async (quiet) => {
    if (!quiet) note.textContent = 'Looking…';
    try {
      await load();
    } catch (e) {
      if (!quiet || !rows.length) note.textContent = WHY[e && e.code] || 'That did not work. Try again.';
    }
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };

  for (const [k, label] of SORTS) {
    const b = el('button', { type: 'button', textContent: label });
    b.dataset.k = k;
    b.addEventListener('click', () => {
      sort = k;
      sorts.dataset.picked = '1';
      draw();
    });
    sorts.append(b);
  }
  open.addEventListener('click', async () => {
    open.disabled = true;
    await refresh(false);
    open.disabled = false;
    open.textContent = 'REFRESH';
    shut.hidden = false;
    // (keeps itself up to date while it is open and on screen)
    if (!timer) timer = setInterval(() => (body.isConnected && body.offsetParent !== null && !document.hidden ? refresh(true) : 0), EVERY);
  });
  shut.addEventListener('click', () => {
    stop();
    rows = [];
    body.replaceChildren();
    sorts.hidden = true;
    shut.hidden = true;
    open.textContent = 'OPEN LIST';
    note.textContent = '';
  });
  host.append(el('div', { className: 'pw-help players-box' }, el('div', { className: 'row' }, el('span', { className: 'lbl', textContent: 'PLAYERS ON NOW' }), open, shut), sorts, note, body));
}
