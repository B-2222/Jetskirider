// The map screen: PLAY opens a bird's eye picture of the whole world, with a
// pin on each map that says how many riders are there. Pick a pin and the
// card tells you what the place is like, shows its leaderboards, and its
// PLAY takes you in (into that map's own lobby, with everyone riding there).
//
// The picture is drawn once when the screen opens (worldmap.js) and again
// only if the window changes shape; while it is open it is a plain picture
// with buttons on it, so it costs a phone nothing.
import { MAPS, mapById } from './maps.js';
import { drawWorld } from './worldmap.js';
import { clock } from './races.js';
import { lapClock } from './mxlaps.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const pts = (v) => Math.round(v).toLocaleString();

// the leaderboards a map has of its own
export const mapBoards = (m) => [
  { id: 'race-' + m.id, tab: 'FASTEST LAP', note: 'The ' + ((m.race && m.race.name) || 'buoy race') + ', one lap.', fmt: clock },
  { id: 'tricks-' + m.id, tab: 'BIGGEST TRICK', note: 'The biggest single trick landed here.', fmt: pts },
  ...(m.coast && m.coast.mx ? [{ id: 'mx-bike', tab: 'MX BIKES', note: 'The fastest lap of the MX track on a dirt bike.', fmt: lapClock }, { id: 'mx-4wd', tab: 'MX 4WDs', note: 'The fastest lap of the MX track in a 4WD.', fmt: lapClock }] : []),
];

export class MapScreen {
  constructor(game) {
    this.game = game;
    this.sel = null;
    this.board = {}; // which leaderboard tab each map was left on
    this.drawn = ''; // the size the picture was last drawn for
    this.pins = new Map();
    this.root = $('mapScreen');
    for (const m of MAPS) {
      const b = el('button', 'ms-pin');
      b.type = 'button';
      b.dataset.map = m.id;
      const chip = el('span', 'ms-chip');
      const sub = el('small');
      sub.append(el('i'), el('span'));
      chip.append(el('b', '', m.name), sub);
      b.append(chip);
      b.addEventListener('click', () => this.select(m.id));
      // (a second press on the pin you are on: go)
      b.addEventListener('dblclick', () => this.play());
      $('msPins').append(b);
      this.pins.set(m.id, b);
    }
    $('msBack').addEventListener('click', () => this.close(true));
    $('msPlay').addEventListener('click', () => this.play());
    // (what these two do depends on where you are riding: see refresh)
    for (const id of ['msSolo', 'msPrivate']) $(id).addEventListener('click', () => this.go($(id).dataset.how));
    // the window changed shape: the picture is fitted again
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        if (!this.isOpen) return;
        clearTimeout(this.sizeT);
        this.sizeT = setTimeout(() => this.draw(), 180);
      }).observe($('msLand'));
    }
  }

  get isOpen() {
    return !this.root.hidden;
  }

  open(id) {
    this.root.hidden = false;
    this.busy = false;
    $('msNote').hidden = true;
    this.select(mapById(id || this.sel || this.game.mapId).id, true);
    this.refresh();
    clearInterval(this.tick);
    this.tick = setInterval(() => this.refresh(), 2500);
    // (after the screen is laid out, so the picture knows its size)
    requestAnimationFrame(() => this.isOpen && this.draw());
    if (this.game.input.usingGamepad) this.game.setPadFocus($('msPlay'));
  }

  // the map you were just riding on is picked: its button carries on from there
  get resuming() {
    return this.sel === this.game.mapId && this.game.hasRidden;
  }

  close(back) {
    if (!this.isOpen) return;
    this.root.hidden = true;
    clearInterval(this.tick);
    if (back) this.game.mapBack();
  }

  // the picture of the world, as big as the screen shows it (not bigger than
  // a phone can hold), with the places fitted into the part the card leaves
  draw() {
    const world = $('msLand');
    const r = world.getBoundingClientRect();
    if (r.width < 60 || r.height < 60) return;
    const card = $('msCard').getBoundingClientRect();
    const top = $('msBack').getBoundingClientRect().bottom - $('msWorld').getBoundingClientRect().top + 6;
    // (the card stands beside the picture on a wide screen, under it on an upright phone)
    const beside = card.top < r.top + r.height * 0.5 && card.left > r.left + r.width * 0.3 && card.left < r.right;
    const free = { x: 8, y: top, w: (beside ? card.left - r.left : r.width) - 16, h: r.height - top - 8 };
    const key = [Math.round(r.width), Math.round(r.height), Math.round(free.w), Math.round(free.h)].join('x');
    if (key === this.drawn) return;
    const small = matchMedia('(pointer: coarse)').matches;
    let s = Math.min(window.devicePixelRatio || 1, 2);
    const most = small ? 1.3e6 : 2.6e6;
    if (r.width * r.height * s * s > most) s = Math.sqrt(most / (r.width * r.height));
    const d = drawWorld(this.game.renderer, r.width * s, r.height * s, { x: free.x * s, y: free.y * s, w: free.w * s, h: free.h * s });
    this.drawn = key;
    const old = world.querySelector('canvas');
    if (old) old.remove();
    if (d.canvas) world.insertBefore(d.canvas, world.firstChild);
    for (const [id, b] of this.pins) {
      const p = d.at[id];
      b.hidden = !p;
      if (!p) continue;
      b.style.left = (p[0] * 100).toFixed(2) + '%';
      b.style.top = (p[1] * 100).toFixed(2) + '%';
    }
    this.show(false);
  }

  // (an upright phone, where the world is wider than the screen: slide it to the map picked)
  show(smooth = true) {
    const world = $('msWorld'), pin = this.pins.get(this.sel);
    if (!pin || world.scrollWidth <= world.clientWidth + 2) return;
    const left = Math.max(0, pin.offsetLeft - world.clientWidth / 2);
    try {
      world.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
    } catch {
      world.scrollLeft = left;
    }
  }

  select(id, quiet) {
    const m = mapById(id);
    this.sel = m.id;
    for (const [k, b] of this.pins) b.setAttribute('aria-pressed', k === m.id ? 'true' : 'false');
    const shot = $('msShot');
    const pic = shot.dataset[m.id];
    shot.style.backgroundImage = pic ? 'url("' + pic + '")' : '';
    $('msName').textContent = m.name;
    $('msHere').hidden = m.id !== this.game.mapId;
    $('msBlurb').textContent = m.blurb;
    const facts = $('msFacts');
    facts.textContent = '';
    const fact = (k, v, cls) => facts.append(el('dt', '', k), el('dd', cls, v));
    fact('WAVES', m.waves);
    if (m.bonus) fact('BONUS', m.bonus.text, 'pay');
    if (m.race && m.race.name) fact('RACE', m.race.name + (m.race.medals ? ': gold in ' + clock(m.race.medals[2]) : ''));
    // its leaderboards
    const boards = mapBoards(m);
    const tabs = $('msBoardTabs');
    tabs.textContent = '';
    if (!boards.some((b) => b.id === this.board[m.id])) this.board[m.id] = boards[0].id;
    for (const b of boards) {
      const t = el('button', '', b.tab);
      t.type = 'button';
      t.setAttribute('aria-pressed', b.id === this.board[m.id] ? 'true' : 'false');
      t.addEventListener('click', () => {
        this.board[m.id] = b.id;
        for (const o of tabs.children) o.setAttribute('aria-pressed', o === t ? 'true' : 'false');
        this.showBoard();
      });
      tabs.append(t);
    }
    $('msBody').scrollTop = 0;
    this.show();
    this.showBoard();
    this.refresh();
    if (!quiet) $('msNote').hidden = true;
  }

  async showBoard() {
    const m = mapById(this.sel);
    const b = mapBoards(m).find((x) => x.id === this.board[m.id]);
    const list = $('msBoardList');
    const note = $('msBoardNote');
    const tok = (this.boardTok = (this.boardTok || 0) + 1);
    const G = this.game;
    if (G.accounts.state === 'off') {
      list.textContent = '';
      note.textContent = 'Leaderboards are on the web version of the game.';
      return;
    }
    if (!G.boardReady(b.id)) {
      list.innerHTML = '<li class="empty">This leaderboard opens with the update.</li>';
      note.textContent = b.note;
      return;
    }
    note.textContent = b.note + (G.accounts.state === 'in' ? ' Resets every Monday.' : ' Sign up to get on it.');
    list.innerHTML = '<li class="empty">…</li>';
    const rows = await G.boards.top(b.id, 20000);
    if (tok !== this.boardTok) return;
    list.innerHTML = rows.length ? rows.slice(0, 5).map((r, i) => `<li class="${r.me ? 'me' : ''}${i < 3 ? ' top' + (i + 1) : ''}"><span>${i + 1}. ${r.name}</span><b>${b.fmt(r.v)}</b></li>`).join('') : '<li class="empty">Nobody yet this week. Be first!</li>';
  }

  // the riders on each map, and what PLAY will do
  refresh() {
    if (!this.isOpen) return;
    const G = this.game;
    const on = G.mapRiders();
    for (const [id, b] of this.pins) {
      const n = on.at[id] || 0;
      b.classList.toggle('busy', n > 0);
      b.classList.toggle('here', id === G.mapId);
      b.querySelector('small span').textContent = !on.ready ? 'Solo' : n > 0 ? n + ' riding' : 'No one yet';
    }
    $('msOnline').textContent = !on.ready ? (on.connecting ? 'Connecting to the riders online…' : 'Online is not available right now. You can still ride solo.') : on.total === 1 ? '1 rider online right now' : on.total + ' riders online right now';
    const n = on.at[this.sel] || 0;
    const line = $('msOn');
    line.classList.toggle('busy', on.ready && n > 0);
    line.lastChild.textContent = !on.ready ? 'Online is not connected' : n > 0 ? (n === 1 ? '1 rider here now' : n + ' riders here now') : 'Nobody here right now. Be the first!';
    // Three ways to ride there. If you were riding there already, the big one
    // carries on just as you were, and the other two are the ways to change it.
    const back = this.resuming;
    const inLobby = back && !!G.mp.lobbyId;
    const priv = inLobby && G.mp.isPrivate();
    const mates = inLobby ? G.mp.remotes.size : 0;
    $('msPlay').firstChild.textContent = back ? 'RESUME' : 'PLAY';
    $('msPlaySub').textContent = back
      ? !inLobby ? 'Carry on, riding solo' : mates ? 'Back with ' + (mates === 1 ? '1 other rider' : mates + ' other riders') : priv ? 'Back to your private lobby' : 'Carry on where you were'
      : !on.ready ? 'Ride solo for now' : n > 0 ? 'Join ' + (n === 1 ? '1 rider' : n + ' riders') + ' here' : "Open this map's lobby";
    $('msPlay').disabled = !!this.busy;
    this.offer($('msSolo'), back && !inLobby ? 'public' : 'solo', on.ready);
    this.offer($('msPrivate'), priv ? 'public' : 'private', on.ready);
  }

  // one of the two smaller buttons: what it does, and whether it can right now
  offer(b, how, online) {
    b.dataset.how = how;
    b.textContent = { solo: 'RIDE SOLO', private: 'PRIVATE LOBBY', public: 'JOIN THE LOBBY' }[how];
    b.disabled = !!this.busy || (how !== 'solo' && !online);
  }

  note(text) {
    $('msNote').textContent = text;
    $('msNote').hidden = !text;
  }

  // the big button: into that map's lobby, or carry on if you were riding there
  play() {
    return this.go(this.resuming ? 'resume' : 'public');
  }

  // 'public' (with everyone on that map), 'solo', 'private' (a lobby for mates) or 'resume'
  async go(how) {
    if (this.busy) return;
    this.busy = true;
    this.refresh();
    try {
      await this.game.playMap(this.sel, how);
    } finally {
      this.busy = false;
      this.refresh();
    }
  }

  // arrow keys step to the nearest pin that way
  step(dx, dy) {
    const cur = this.pins.get(this.sel).getBoundingClientRect();
    let best = null, bestScore = 1e9;
    for (const [id, b] of this.pins) {
      if (id === this.sel || b.hidden) continue;
      const r = b.getBoundingClientRect();
      const ox = r.left - cur.left, oy = r.top - cur.top;
      const along = ox * dx + oy * dy;
      if (along <= 6) continue;
      const score = along + Math.abs(ox * dy - oy * dx) * 1.8;
      if (score < bestScore) {
        bestScore = score;
        best = id;
      }
    }
    if (best) this.select(best);
  }
}
