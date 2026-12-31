// Invite a mate: a link that drops them into your lobby, on your map.
//
// The ONLINE tab makes the link (…/?join=m-coast&map=coast&mate=Bodhi, or
// ?join=p-<code> for a private lobby; an old link's ?join=2 is Lobby 2) and copies
// it, or opens the phone's share sheet. Whoever opens it gets the same map,
// a RIDE button that says who they are joining, and on RIDE goes straight
// into that lobby (no map screen) and is put on the water beside the mate
// who asked, if there is water there for what they ride. A full lobby, or no
// connection, falls back to the map screen with a line that says why.
//
// Nothing here goes through the server: the link only names a lobby, a map
// and the name the mate rides under.
import * as THREE from 'three';
import { LOBBIES, plainName } from './multiplayer.js';
import { roomMax } from './rooms.js';
import { mapById } from './maps.js';

const $ = (id) => document.getElementById(id);
const title = (s) => String(s).split(' ').map((w) => (w ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const _v = new THREE.Vector3();
// how long the new arrival looks for the mate who asked them (s)
const SEEK = 9;

export class Invite {
  constructor(game, params) {
    this.g = game;
    this.to = null; // { id, mate }: the invite this page was opened with
    this.seek = null; // { mate, lobby, t }: joined, now finding them
    this.busy = false;
    const j = String(params.get('join') || '');
    const mate = plainName(params.get('mate'));
    if (params.has('join') || params.has('mate')) {
      // (used once: a reload, or changing map, is not another invite)
      params.delete('join');
      params.delete('mate');
      try {
        const q = params.toString();
        history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
      } catch {
        /* a sandboxed frame */
      }
    }
    // (a number is one of the old numbered lobbies; else the room's own name)
    const id = /^[1-9]$/.test(j) ? (LOBBIES[+j - 1] || {}).id : j !== 'lobby' && j !== 'test' && roomMax(j) ? j : null;
    if (id) this.to = { id, mate };
  }

  // -------------------------------------------------------------- asking
  // the link to where you are riding now ('' out of a lobby)
  link() {
    const g = this.g, mp = g.mp;
    if (!mp.lobbyId) return '';
    const n = LOBBIES.findIndex((l) => l.id === mp.lobbyId) + 1;
    const q = new URLSearchParams();
    q.set('join', n || mp.lobbyId);
    q.set('map', g.mapId);
    if (mp.nick) q.set('mate', mp.nick);
    return location.origin + location.pathname + '?' + q;
  }

  // (inside someone else's page there is no address of ours to send)
  get can() {
    let framed = false;
    try {
      framed = window.top !== window;
    } catch {
      framed = true;
    }
    return !framed && !window.CrazyGames && /^https?:$/.test(location.protocol);
  }

  // the ONLINE tab's row: what the button does right now
  sync() {
    const row = $('inviteRow');
    if (!row) return;
    const mp = this.g.mp;
    row.hidden = !this.can || mp.status !== 'ready';
    const lobby = mp.lobbyId ? { name: mp.isPrivate() ? 'your private lobby' : mp.lobbyTitle() } : null;
    $('btnInvite').disabled = !lobby;
    // (a phone hands the link to its share sheet)
    const word = this.g.mobile && navigator.share ? 'SEND INVITE LINK' : 'COPY INVITE LINK';
    if ($('btnInvite').textContent !== word) $('btnInvite').textContent = word;
    if (!lobby) $('inviteLink').hidden = true;
    if (!this.noteT || performance.now() > this.noteT) $('inviteNote').textContent = lobby ? 'A link that drops your mate into ' + lobby.name + ' with you.' : 'Join a lobby, then send your mate the link.';
  }

  // what to call the lobby the invite is for
  name() {
    const mp = this.g.mp, to = this.to;
    return !to ? '' : mp.isPrivate(to.id) ? 'the private lobby' : mp.lobbyTitle(to.id);
  }

  note(text) {
    $('inviteNote').textContent = text;
    this.noteT = performance.now() + 4000;
    setTimeout(() => this.sync(), 4100);
  }

  async share() {
    const g = this.g;
    const url = this.link();
    if (!url) return this.sync();
    // a phone: its own share sheet (messages, socials)
    if (g.mobile && navigator.share) {
      try {
        await navigator.share({ title: 'Jetski Rider', text: 'Come for a ride with me on Jetski Rider', url });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.note('Link copied. Send it to your mate.');
    } catch {
      // (no clipboard here: the link itself, picked, to copy by hand)
      const box = $('inviteLink');
      box.value = url;
      box.hidden = false;
      box.focus();
      box.select();
      this.note('Copy this link and send it to your mate.');
    }
  }

  // ------------------------------------------------------------- arriving
  // the garage's RIDE button, while the invite stands ('' when it doesn't)
  label() {
    const to = this.to;
    if (!to || this.g.hasRidden) return '';
    if (this.busy) return 'JOINING…';
    return to.mate && to.mate.length <= 9 ? 'RIDE WITH ' + to.mate.toUpperCase() : 'JOIN YOUR MATE';
  }

  hello() {
    const to = this.to;
    if (to) this.g.toast('INVITED', (to.mate || 'A mate') + ' asked you to ride on ' + this.g.mapTitleOf(this.g.mapId) + '. Press ' + this.label() + ' to join.', 0);
  }

  // RIDE was pressed: into their lobby, then onto the water
  async go() {
    const g = this.g, mp = g.mp, to = this.to;
    if (!to || this.busy) return;
    const name = this.name();
    this.busy = true;
    g.refreshMenu();
    const t0 = performance.now();
    while (mp.status === 'connecting' && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 150));
    let r = 'offline';
    if (mp.status === 'ready' && mp.room) {
      r = mp.lobbyId === to.id ? 'ok' : (await mp.joinLobby(to.id)) || 'error';
      if (r === 'ok') g.lobbySpot();
    }
    this.busy = false;
    this.to = null;
    if (g.state !== 'menu') return; // (they went riding some other way meanwhile)
    if (r !== 'ok') {
      g.refreshMenu();
      g.mapScreen.open();
      const who = to.mate || 'your mate';
      g.mapScreen.note(
        r === 'full' ? cap(name) + ' is full right now. PLAY puts you with everyone else on this map: tell ' + who + ' to send a new link.'
        : r === 'kicked' ? 'The admin removed you from the lobbies for a while, so you can only ride solo right now.'
        : 'Could not reach ' + name + ' right now. PLAY rides this map with everyone here, or try the link again.'
      );
      return;
    }
    g.ride();
    this.seek = { mate: to.mate, lobby: mp.isPrivate() ? 'the private lobby' : cap(name), t: SEEK };
  }

  find(name) {
    if (!name) return null;
    const n = name.toLowerCase();
    for (const r of this.g.mp.remotes.values()) if ((r.name || '').toLowerCase() === n) return r;
    return null;
  }

  // every frame after joining: the mate shows up a moment after you do
  watch(dt) {
    const s = this.seek;
    if (!s) return;
    const g = this.g;
    if (g.state !== 'ride') return;
    // (a brand-new rider's Trick School comes first: they go to their mate
    // when it is over)
    if (g.schooling) {
      if (!s.told && s.mate) g.toast('IN ' + s.lobby.toUpperCase(), s.mate + ' is riding here. When the school is over you go straight to them.', 0);
      s.told = true;
      s.t = SEEK;
      return;
    }
    s.t -= dt;
    const r = this.find(s.mate);
    const here = r && r.model && r.group.visible;
    if (here) {
      this.seek = null;
      // (on wheels in the car park, on foot or on a board: stay put)
      const moved = !g.isCar && !g.walker && !g.surf.on && this.place(r);
      g.toast('WITH ' + r.name.toUpperCase(), moved ? "You're in " + s.lobby + ' together, right beside them.' : "You're in " + s.lobby + ' together. Look for their name tag.', 0);
      return;
    }
    if (s.t > 0) return;
    this.seek = null;
    // (in the lobby, but riding another map)
    const m = r && r.state ? r.state.m || 'bay' : null;
    if (m && m !== g.mapId) g.toast('IN ' + s.lobby.toUpperCase(), r.name + ' is over on ' + title(mapById(m).name) + ' now. Change map in the garage to ride with them.', 0);
    else g.toast('IN ' + s.lobby.toUpperCase(), s.mate ? s.mate + " isn't here right now. They'll show up in this lobby when they ride." : "You're in. Riders here see each other, race and chat.", 0);
  }

  // onto the water beside their craft: off either side, then astern
  place(r) {
    const g = this.g, sp = g.spec, o = r.group.position;
    const bow = _v.set(1, 0, 0).applyQuaternion(r.group.quaternion);
    const yaw = Math.atan2(-bow.z, bow.x);
    const bx = Math.cos(yaw), bz = -Math.sin(yaw);
    const rs = r.spec || {};
    const along = (rs.L || 3) / 2 + sp.L / 2 + 5, side = (rs.B || 1.2) / 2 + (sp.B || 1.2) / 2 + 5;
    const need = sp.L > 40 ? 9 : Math.max(1.5, (sp.draft || 0) + 0.8);
    for (const [a, b] of [[0, 1], [0, -1], [-1, 0], [0, 2], [0, -2], [-2, 0], [1, 0], [0, 4], [0, -4], [-4, 0]]) {
      const x = o.x + bx * a * along - bz * b * side, z = o.z + bz * a * along + bx * b * side;
      if (g.world.depthAt(x, z) < need) continue;
      g.resetAt(x, z, yaw);
      g.safe.x = g.phys.px;
      g.safe.z = g.phys.pz;
      g.safe.yaw = yaw;
      g.syncSki();
      g.snapCamera();
      return true;
    }
    return false;
  }
}
