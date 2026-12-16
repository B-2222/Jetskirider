// A second email for players who signed up with a school one. Schools often
// block our emails, so a reset link would never reach them. The box asks once
// in a while in the garage, never on the water, and "Not now" is fine; the row
// in the ONLINE tab is always there. Only with our own server (cloud-accounts.js).
import { isSchool } from './school.js';
import { authError } from './accounts.js';
import { kv } from './storage.js';

const ASKED = 'jetski-rider-backup-asked'; // when, and how many times
const EVERY = 4 * 86400000;
const TIMES = 4;
const $ = (id) => document.getElementById(id);

export class BackupBox {
  constructor(game) {
    this.game = game;
    this.box = $('backupBox');
    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('bkClose', () => this.close());
    on('bkOff', () => this.send(true));
    on('btnBackup', () => this.open());
    $('backupForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.send(false);
    });
    // (typing here must not drive the game)
    this.box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.close();
    });
  }

  // the account changed: the row, and whether to ask
  refresh() {
    const A = this.game.accounts;
    const school = isSchool(A.email);
    const here = A.state === 'in' && typeof A.backup === 'string' && (school || !!A.backup);
    $('backupRow').hidden = !here;
    if (!here) return this.close();
    $('backupNow').textContent = A.wait ? 'Waiting for you to confirm ' + A.wait : A.backup || 'None yet. Add one in case you forget your password.';
    $('btnBackup').textContent = A.backup || A.wait ? 'CHANGE' : 'ADD';
    if (school && !A.backup && !A.wait && !this.later) this.later = setTimeout(() => this.ask(), 2500);
  }

  ask() {
    this.later = 0;
    const A = this.game.accounts;
    if (this.asked || this.game.state !== 'menu' || A.state !== 'in' || A.backup || A.wait || !isSchool(A.email)) return;
    if (['authBox', 'help', 'lobbyPick', 'raceGo'].some((id) => !$(id).hidden) || this.game.showcaseOn) return;
    let n = 0, t = 0;
    try {
      [n, t] = JSON.parse(kv.getItem(ASKED)) || [0, 0];
    } catch {
      /* never asked */
    }
    if (n >= TIMES || Date.now() - t < EVERY) return;
    this.asked = true;
    try {
      kv.setItem(ASKED, JSON.stringify([n + 1, Date.now()]));
    } catch {
      /* no storage */
    }
    this.open();
  }

  say(t, kind = '') {
    $('bkMsg').textContent = t;
    $('bkMsg').className = 'auth-msg ' + kind;
  }

  open() {
    const A = this.game.accounts;
    $('bkUser').value = A.email;
    $('bkEmail').value = $('bkPass').value = '';
    $('bkOff').hidden = !A.backup && !A.wait;
    $('bkNow').textContent = A.wait ? 'We sent a link to ' + A.wait + '. Nothing there? Check its spam, or type the email again.' : A.backup ? 'Your backup is ' + A.backup + '.' : '';
    $('bkClose').textContent = 'Not now';
    $('bkFields').hidden = false;
    this.say('');
    this.box.hidden = false;
    // (a phone would pop its keyboard up over the words)
    if (matchMedia('(pointer: fine)').matches) $('bkEmail').focus();
  }

  close() {
    if (this.box.hidden) return;
    this.box.hidden = true;
    $('bkPass').value = '';
  }

  async send(off) {
    const email = $('bkEmail').value.trim(), pass = $('bkPass').value;
    if (!off && !email) return this.say('Type your personal email.', 'bad');
    if (!pass) return this.say('Type your Jetski Rider password too, so we know it is you.', 'bad');
    const btns = [$('bkGo'), $('bkOff')];
    for (const b of btns) b.disabled = true;
    this.say(off ? 'Taking it off…' : 'Sending…');
    try {
      await this.game.accounts.setBackup(off ? '' : email, pass);
      $('bkPass').value = '';
      $('bkFields').hidden = $('bkOff').hidden = true;
      $('bkNow').textContent = '';
      $('bkClose').textContent = 'Done';
      this.say(off ? 'Taken off. You have no backup email now.' : 'One more step: open the email we just sent to ' + email + ' and press the button in it. It may be in spam.', 'good');
    } catch (e) {
      this.say(e && e.code === 'auth/invalid-credential' ? 'That is not your Jetski Rider password.' : authError(e), 'bad');
    }
    for (const b of btns) b.disabled = false;
  }
}
