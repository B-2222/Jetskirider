// CrazyGames (crazygames.com). The CrazyGames build (tools/build-crazygames.mjs)
// puts their SDK on the page, and this file is the only place that talks to
// it:
//  - video ads: a short one at natural breaks (back to the garage, the end
//    of a race), and rewarded ones the player picks (double race winnings,
//    free cash in the garage)
//  - telling them when you are riding (gameplayStart / gameplayStop)
//  - their settings: sound off, chat off
//  - their save storage (the Data module), so progress follows a CrazyGames
//    account to any device
// Anywhere else (Vercel, claude.ai) CG.on stays false and every call here
// does nothing.

import { useStorage } from './storage.js';

const sdk = () => (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK) || null;
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

// at most one break ad every few minutes (CrazyGames also spaces them out)
const MID_GAP = 180000;
// a rewarded ad that has not started by then is not coming
const START_WAIT = 12000;

export const CG = {
  on: false,
  env: 'off',
  settings: { muteAudio: false, disableChat: false },
  name: '', // the CrazyGames username, when they are logged in there
  adOn: false, // an ad is on screen: the game holds still and goes quiet
  onAd: null, // called with true when an ad starts, false when it ends
  onSettings: null,
  playing: false,
  lastAd: 0,
  lastError: '',

  async init() {
    const S = sdk();
    if (!S) return false;
    try {
      await within(S.init(), 8000);
    } catch (e) {
      console.warn('jetski: CrazyGames SDK did not start', e);
      return false;
    }
    if (S.environment !== 'crazygames' && S.environment !== 'local') return false;
    this.on = true;
    this.env = S.environment;
    try {
      this.settings = { ...this.settings, ...S.game.settings };
      S.game.addSettingsChangeListener((s) => {
        this.settings = { ...this.settings, ...s };
        if (this.onSettings) this.onSettings(this.settings);
      });
    } catch {
      /* older SDK: keep the defaults */
    }
    // saves go to their Data module (when the game has Progress Save on)
    try {
      const D = S.data;
      if (D) {
        D.getItem('jetski-rider-career'); // throws when it is switched off
        if (D.getItem('jetski-moved') === null) {
          // anything this browser saved here before moves across, once
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith('jetski') && D.getItem(k) === null) D.setItem(k, localStorage.getItem(k));
            }
          } catch {
            /* no browser storage: nothing to move */
          }
          D.setItem('jetski-moved', '1');
        }
        useStorage(D);
      }
    } catch (e) {
      console.warn('jetski: CrazyGames saves are off, saving in this browser', e);
    }
    try {
      if (S.user && S.user.isUserAccountAvailable) {
        const u = await within(S.user.getUser(), 4000);
        if (u && u.username) this.name = String(u.username);
      }
    } catch {
      /* not logged in, or no account system here */
    }
    return true;
  },

  call(fn) {
    const S = sdk();
    if (!this.on || !S) return;
    try {
      fn(S);
    } catch (e) {
      console.warn('jetski: CrazyGames SDK', e);
    }
  },

  loading(on) {
    this.call((S) => (on ? S.game.loadingStart() : S.game.loadingStop()));
  },

  // riding (true) or in a menu, paused or watching an ad (false)
  gameplay(on) {
    on = !!on && !this.adOn;
    if (on === this.playing) return;
    this.playing = on;
    this.call((S) => (on ? S.game.gameplayStart() : S.game.gameplayStop()));
  },

  // a big moment (a gold medal, a new ski)
  happy() {
    this.call((S) => S.game.happytime());
  },

  // resolves true if the ad played to the end, false if there was none
  ad(type) {
    const S = sdk();
    if (!this.on || !S || this.adOn) return Promise.resolve(false);
    return new Promise((done) => {
      let started = false, over = false;
      const end = (ok) => {
        if (over) return;
        over = true;
        clearTimeout(wait);
        if (started) {
          this.adOn = false;
          if (this.onAd) this.onAd(false);
        }
        done(ok);
      };
      const wait = setTimeout(() => {
        if (!started) {
          this.lastError = 'timeout';
          end(false);
        }
      }, START_WAIT);
      try {
        S.ad.requestAd(type, {
          adStarted: () => {
            if (over) return;
            started = true;
            this.adOn = true;
            this.lastAd = Date.now();
            this.gameplay(false);
            if (this.onAd) this.onAd(true);
          },
          adFinished: () => end(true),
          adError: (err) => {
            this.lastError = String((err && (err.code || err.message)) || 'error');
            end(false);
          },
        });
      } catch (e) {
        this.lastError = 'error';
        end(false);
      }
    });
  },

  // a short ad at a break in play (skipped if one played recently)
  midgame() {
    if (!this.on || Date.now() - this.lastAd < MID_GAP) return Promise.resolve(false);
    return this.ad('midgame');
  },

  // the player asked for it, for a reward: only reward on true
  rewarded() {
    return this.ad('rewarded');
  },
};
