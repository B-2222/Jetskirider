// Under the admin panel: CHEAT WATCH. The server's notes about odd saves,
// scores and lobbies, a look at one player, and the buttons to ban, unban or
// take an item off them. The notes change nothing for anybody by themselves,
// and nothing here happens without a press. Nothing here is secret: the server
// only answers the admin's own account, and only requests signed with the key
// the admin code unlocks (server/src/desk.js).
import { ask, CLOUD } from './backend.js';
import { sign } from './world.js';
import { money } from './career.js';

const WHY = {
  'not the admin': 'Log in to your own admin account first.',
  login: 'Log in to your own admin account first.',
  code: "The server did not accept your admin key. Check this computer's clock, or press LOCK and type the code again.",
  'what?': 'That cannot be done to this account.',
  'not theirs': 'They do not have that any more.',
  'auth/network-request-failed': 'Could not reach the server. Check your connection.',
};
const TITLE = {
  earned: 'Cash too fast', cash: "Cash doesn't add up", unpaid: 'Craft not paid for', crates: 'Too many crates', elite: 'Too many Elite crates', 'crate cash': 'Crate cash too high', track: '4WD track pay not earned',
  xp: 'Levelled too fast', 'xp today': 'Too much XP today', mastery: 'Mastery too fast', 'mastery today': 'Too much mastery today', 'old money': 'Huge old balance',
  'admin craft': 'Admin craft in save', 'admin style': 'Admin style in save', 'admin craft online': 'Riding admin craft', 'edited save': 'Save edited outside the game', 'unknown items': 'Unknown items',
  'score refused': 'Impossible score', 'high score': 'Very high score', 'fast time': 'Very fast time', 'score jump': 'Score jumped',
};
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const signed = async (game, act, what) => {
  const j = JSON.stringify({ act, t: Date.now(), ...what });
  return { j, g: await sign(game.mp.adminKey, j) };
};

// what the lobby is told when it asks who is on the admin's craft (cloudroom.js)
export const whoAmI = async (game) => ({ k: game.accounts.k || undefined, ...(game.mp.adminKey ? await signed(game, 'here') : {}) });

export function mountWatch(host, game) {
  if (!CLOUD || host.querySelector('.watch-box')) return;
  const note = el('p', { className: 'mp-status' });
  note.setAttribute('role', 'status');
  const body = el('div', { className: 'pw-list' });
  const open = el('button', { type: 'button', textContent: 'OPEN LIST' });
  const power = el('button', { type: 'button', hidden: true });

  const send = async (act, what) => {
    const A = game.accounts;
    if (A.state !== 'in' || !A.k) throw Object.assign(new Error(), { code: 'login' });
    return ask('/admin/' + act, { k: A.k, ...(await signed(game, act, what)) });
  };
  const oops = (e) => (note.textContent = WHY[e && e.code] || 'That did not work. Try again.');
  // a button that does something to a player: a second tap, so a slip does nothing
  const btn = (text, fn, sure) => {
    const b = el('button', { type: 'button', textContent: text });
    let armed = 0;
    b.addEventListener('click', async () => {
      if (sure && Date.now() - armed > 4000) {
        armed = Date.now();
        b.textContent = 'SURE?';
        note.textContent = sure;
        setTimeout(() => b.isConnected && !b.disabled && (b.textContent = text), 4000);
        return;
      }
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        oops(e);
      }
      b.disabled = false;
      b.textContent = text;
    });
    return b;
  };
  const acts = (...b) => el('div', { className: 'watch-acts' }, ...b);
  const banBtn = (u, n, banned, then) =>
    banned
      ? btn('UNBAN', async () => {
          if (!(await game.boards.unban(u))) throw new Error();
          await then();
          note.textContent = (n || 'They') + ' can be on the leaderboards again.';
        })
      : btn('BAN', async () => {
          if (!(await game.boards.ban(u, n))) throw new Error();
          await then();
          note.textContent = (n || 'They') + ' is off the leaderboards and cannot post scores. UNBAN undoes it, but not the scores that were cleared.';
        }, 'This takes ' + (n || 'them') + ' off the leaderboards, clears this week’s and all-time scores, and stops new ones. They can still ride.');

  const list = async () => {
    note.textContent = 'Looking…';
    const r = await send('watch');
    power.hidden = false;
    power.textContent = r.on ? 'WATCH IS ON' : 'WATCH IS OFF';
    power.setAttribute('aria-pressed', r.on ? 'true' : 'false');
    open.textContent = 'REFRESH';
    const rows = r.rows.map((x) => {
      const name = x.n || (x.acct ? 'No name' : 'Guest');
      const row = el(
        'div', { className: 'pw-one' },
        el('b', { textContent: name + (x.banned ? ' (banned)' : '') }),
        el('span', { className: 'watch-tag', textContent: TITLE[x.why] || x.why }),
        el('small', { textContent: x.note }),
        el('small', { textContent: when(x.t) + (x.times > 1 ? ' · ' + x.times + ' times that day' : '') + (x.fixed ? ' · the server already stopped this' : ' · noted only, nothing changed') }),
      );
      const ok = btn('IT’S FINE', async () => {
        await send('fine', { u: x.u, day: x.day, why: x.why });
        row.remove();
        note.textContent = 'Off the list.';
      });
      row.append(acts(...(x.acct ? [btn('LOOK', () => look(x.u))] : []), ok));
      return row;
    });
    const done = r.acts.map((x) => {
      const text = { ban: 'Banned', unban: 'Unbanned', take: 'Took ' + x.what + ' off', back: 'Gave ' + x.what + ' back to' }[x.act] || x.act;
      const row = el('div', { className: 'pw-one' }, el('b', { textContent: text + ' ' + (x.n || 'No name') }), el('small', { textContent: when(x.t) }));
      if (x.undo) row.append(acts(btn('PUT IT BACK', async () => (await send('back', { id: x.id }), await list(), (note.textContent = 'Put back.')))));
      return row;
    });
    body.replaceChildren(...rows, ...(done.length ? [el('span', { className: 'lbl', textContent: 'WHAT YOU DID' }), ...done] : []));
    note.textContent = rows.length ? rows.length + (rows.length === 1 ? ' note. ' : ' notes. ') + 'A note is not proof: LOOK before you act.' : 'Nothing to look at.';
  };

  const look = async (u) => {
    note.textContent = 'Looking…';
    const p = await send('look', { u });
    const items = (title, kind, arr) => [
      el('span', { className: 'lbl', textContent: title + ' (' + arr.length + ')' }),
      el('div', { className: 'watch-items' }, ...arr.map((i) =>
        el('div', {}, el('span', { textContent: i.name + (i.admin ? ' · ADMIN ONLY' : '') + (i.price ? ' · ' + money(i.price) : '') }),
          ...(i.keep || p.admin ? [] : [btn('REMOVE', async () => {
            await send('take', { u, kind, id: i.id });
            await look(u);
            note.textContent = i.name + ' is gone. You can put it back from the list.';
          }, 'This takes ' + i.name + ' off ' + (p.n || 'them') + ' with no refund.')])))),
    ];
    body.replaceChildren(
      el('div', { className: 'pw-one' }, el('b', { textContent: (p.n || 'No name') + (p.banned ? ' (banned)' : p.admin ? ' (admin)' : '') })),
      el('p', { className: 'watch-facts', textContent: 'Level ' + p.lv + (p.pr ? ', prestige ' + p.pr : '') + ' · ' + money(p.cash) + ' cash · earned ' + money(p.earned) + (p.gifts ? ' (' + money(p.gifts) + ' of it your gifts)' : '') + ' · spent ' + money(p.spent) + ' · ' + (p.rt / 3600).toFixed(1) + ' hours ridden · ' + p.crates + ' crates waiting · saved ' + when(p.t) }),
      acts(btn('BACK TO LIST', list), ...(p.admin ? [] : [banBtn(u, p.n, p.banned, () => look(u))])),
      ...items('CRAFT', 'craft', p.craft), ...items('STYLE', 'style', p.style),
      ...(p.notes.length ? [el('span', { className: 'lbl', textContent: 'NOTES' }), ...p.notes.map((x) => el('p', { className: 'watch-facts', textContent: when(x.t) + ' · ' + (TITLE[x.why] || x.why) + ': ' + x.note + (x.ok ? ' (you said it’s fine)' : '') }))] : []),
    );
    note.textContent = '';
  };

  // anybody at all, by online name
  const q = el('input', { type: 'text', maxLength: 40, placeholder: "Player's online name", autocomplete: 'off', spellcheck: false });
  q.setAttribute('aria-label', "Player's online name");
  const find = async () => {
    if (q.value.trim().length < 3) return (note.textContent = 'Type at least 3 letters.');
    note.textContent = 'Looking…';
    const { rows } = await send('find', { q: q.value.trim() });
    note.textContent = rows.length ? '' : 'Nobody with that name.';
    body.replaceChildren(...rows.map((r) => el('div', { className: 'pw-one' }, el('b', { textContent: (r.n || 'No name') + (r.admin ? ' (admin)' : '') }), el('small', { textContent: r.t ? 'last saved ' + when(r.t) : 'never saved' }), ...(r.t ? [acts(btn('LOOK', () => look(r.u)))] : []))));
  };
  const go = btn('FIND', find);
  q.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go.click();
  });
  open.addEventListener('click', async () => {
    open.disabled = true;
    await list().catch(oops);
    open.disabled = false;
  });
  power.addEventListener('click', async () => {
    power.disabled = true;
    try {
      const { on } = await send('power', { on: power.getAttribute('aria-pressed') !== 'true' });
      power.textContent = on ? 'WATCH IS ON' : 'WATCH IS OFF';
      power.setAttribute('aria-pressed', on ? 'true' : 'false');
      note.textContent = on ? 'New odd things are noted again.' : 'No new notes. The old checks still work, and the game is the same either way.';
    } catch (e) {
      oops(e);
    }
    power.disabled = false;
  });
  const box = el('div', { className: 'pw-help watch-box' }, el('div', { className: 'row' }, el('span', { className: 'lbl', textContent: 'CHEAT WATCH' }), open, power), el('div', { className: 'row' }, q, go), note, body);
  host.append(box);
  // (for the list of players on now, admin-players.js: a look at one of them, or a name looked up)
  const show = () => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  game.adminLook = (u) => (show(), look(u).catch(oops));
  game.adminFind = (name) => {
    q.value = String(name).slice(0, 40);
    show();
    go.click();
  };
}
