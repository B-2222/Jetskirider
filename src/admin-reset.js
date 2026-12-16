// Under the admin panel: find a player's account and make them a link to set
// a new password, for when the email does not reach them (schools block ours).
// The admin never sees or picks the password. Nothing here is secret: the
// server only answers the admin's own account, and only requests signed with
// the key the admin code unlocks (server/src/auth.js).
import { ask, CLOUD } from './backend.js';
import { sign } from './world.js';

const WHY = {
  'not the admin': 'Log in to your own admin account first.',
  login: 'Log in to your own admin account first.',
  code: "The server did not accept your admin key. Check this computer's clock, or press LOCK and type the code again.",
  short: 'Type at least 3 letters.',
  'auth/too-many-requests': 'That is a lot of resets for one day. Try again tomorrow.',
  'auth/network-request-failed': 'Could not reach the server. Check your connection.',
};
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const ago = (t) => {
  if (!t) return 'never saved';
  const d = Math.floor((Date.now() - t) / 86400000);
  return d < 1 ? 'played today' : d === 1 ? 'played yesterday' : 'played ' + d + ' days ago';
};

export function mountReset(host, game) {
  if (!CLOUD || host.querySelector('.pw-help')) return;
  const note = el('p', { className: 'mp-status' });
  note.setAttribute('role', 'status');
  const list = el('div', { className: 'pw-list' });
  const q = el('input', { type: 'text', maxLength: 100, placeholder: "Player's email or online name", autocomplete: 'off', spellcheck: false });
  q.setAttribute('aria-label', "Player's email or online name");
  const go = el('button', { type: 'button', textContent: 'FIND' });
  const send = async (act, what) => {
    const A = game.accounts;
    if (A.state !== 'in' || !A.k) throw Object.assign(new Error(), { code: 'login' });
    const j = JSON.stringify({ act, t: Date.now(), ...what });
    return ask('/admin/' + act, { k: A.k, j, g: await sign(game.mp.adminKey, j) });
  };
  const oops = (e) => (note.textContent = WHY[e && e.code] || 'That did not work. Try again.');

  const show = (r, link) => {
    const out = el('input', { type: 'text', readOnly: true, value: link });
    out.setAttribute('aria-label', 'Link to set a new password');
    out.addEventListener('focus', () => out.select());
    out.addEventListener('keydown', (e) => e.stopPropagation());
    const copy = el('button', { type: 'button', textContent: 'COPY' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link);
      } catch {
        out.select();
        document.execCommand('copy');
      }
      copy.textContent = 'COPIED';
      setTimeout(() => (copy.textContent = 'COPY'), 1500);
    });
    list.replaceChildren(el('div', { className: 'pw-one' }, el('b', { textContent: r.n || 'No name' }), el('small', { textContent: r.email })), el('div', { className: 'pw-link' }, out, copy));
    note.textContent = 'Give this link to ' + (r.n || 'them') + ' and nobody else. It works once, for 1 hour, and logs them out everywhere.';
  };

  const row = (r) => {
    const b = el('button', { type: 'button', textContent: r.admin ? 'ADMIN' : 'RESET PASSWORD', disabled: !!r.admin });
    let armed = 0;
    b.addEventListener('click', async () => {
      // a second tap, so a slip does nothing
      if (Date.now() - armed > 4000) {
        armed = Date.now();
        b.textContent = 'SURE?';
        setTimeout(() => b.isConnected && !b.disabled && (b.textContent = 'RESET PASSWORD'), 4000);
        note.textContent = 'Only do this if you are sure it is really them asking.';
        return;
      }
      b.disabled = true;
      try {
        show(r, (await send('reset', { u: r.u })).link);
      } catch (e) {
        oops(e);
        b.disabled = false;
        b.textContent = 'RESET PASSWORD';
      }
    });
    return el('div', { className: 'pw-one' }, el('b', { textContent: r.n || 'No name' }), el('small', { textContent: r.email + ' · ' + ago(r.t) + (r.backup ? ' · has a backup email' : '') }), b);
  };

  const find = async () => {
    if (go.disabled) return;
    list.replaceChildren();
    if (q.value.trim().length < 3) return (note.textContent = WHY.short);
    go.disabled = true;
    note.textContent = 'Looking…';
    try {
      const { rows } = await send('find', { q: q.value.trim() });
      note.textContent = rows.length ? (rows.length > 7 ? 'The first 8. Type more of the email to narrow it down.' : '') : 'Nobody with that email or name.';
      list.replaceChildren(...rows.map(row));
    } catch (e) {
      oops(e);
    }
    go.disabled = false;
  };
  go.addEventListener('click', find);
  q.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') find();
  });
  host.append(el('div', { className: 'pw-help' }, el('div', { className: 'row' }, el('span', { className: 'lbl', textContent: 'PASSWORDS' }), q, go), list, note));
}
