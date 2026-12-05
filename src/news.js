// What's new: the card at the top right of the menu, a new story every few
// seconds (hover holds it, the dots pick one). Each story can take you
// somewhere: a tab, a craft, the controls.
import { NEWS_ART } from './newsart.js';

export const NEWS = [
  { id: 'jobs', title: 'MONEY JOBS', body: 'Taxi fares, lost cargo and ski hire shacks that earn while you ride. Press Z for work.', go: { races: true } },
  { id: 'cops', title: 'POLICE MISSIONS', body: 'Getaway, Hot Delivery and Most Wanted. Lose the boats, beat the chopper, get paid.', go: { races: true } },
  { id: 'teleport', title: 'RACE TELEPORTER', body: 'Press Z (or tap RACE) to jump straight to any race or drag strip, on any map.', go: { races: true } },
  { id: 'drag', title: 'DRAG STRIP', body: 'Quarter-mile drags on the water against a rival. Watch the tree, go on green.', go: { drag: true } },
  { id: '4wd', title: '4WDs ARE HERE', body: 'A Land Cruiser 80, a Patrol GQ and a trophy truck on the WA Coast. Lockers, low range, real rock crawling.', go: { ski: 'lc80' } },
  { id: 'rider', title: 'MAKE YOUR RIDER', body: 'Skin, hair, hats, shades and beards. Open the RIDER tab and make it yours.', go: { tab: 'rider' } },
  { id: 'walk', title: 'GET OUT AND WALK', body: 'Stop anywhere and hop out (O). Walk the beach, swim, then climb back aboard.', go: { help: true } },
  { id: 'photo', title: 'PHOTO MODE', body: 'Press P while you ride: freeze the world, strike a pose, add a filter and save the shot.', go: { help: true } },
  { id: 'ramp', title: 'BOAT RAMP', body: 'Tab jumps you between your 4WD and your boat. Park the 4WD anywhere in the car park within 2 minutes or it gets towed.', go: { ski: 'lc80' } },
  { id: 'school', title: '4WD SCHOOL', body: 'Never driven off road? Seven short lessons: tyres, low range, lockers, mud, a creek and a hill climb. Pays $2,500.', go: { school: true } },
];

// (a story with no picture yet gets a wash of colour)
const WASH = ['#1d4f8a', '#0f6d5f', '#7a3d8f', '#8a5a1d', '#2a6f2f'];

export class News {
  constructor(game, items = NEWS) {
    this.g = game;
    this.items = items;
    this.i = 0;
    this.t = 0;
    this.hold = false;
    const $ = (id) => document.getElementById(id);
    this.card = $('newsCard');
    this.img = $('newsImg');
    this.kick = $('newsKick');
    this.title = $('newsTitle');
    this.body = $('newsBody');
    this.dots = items.map((it, i) => {
      const d = document.createElement('button');
      d.type = 'button';
      d.setAttribute('aria-label', it.title);
      d.addEventListener('click', () => this.show(i));
      $('newsDots').appendChild(d);
      return d;
    });
    this.card.addEventListener('pointerenter', () => (this.hold = true));
    this.card.addEventListener('pointerleave', () => (this.hold = false));
    this.card.addEventListener('focus', () => (this.hold = true));
    this.card.addEventListener('blur', () => (this.hold = false));
    this.card.addEventListener('click', () => this.open());
    this.show(0, true);
  }

  show(i, quiet) {
    this.i = (i + this.items.length) % this.items.length;
    this.t = 0;
    const it = this.items[this.i];
    // (the brand-free build only has the pictures with no maker's name on them)
    const art = NEWS_ART[it.id];
    this.img.style.backgroundImage = art ? `url(${art})` : `linear-gradient(135deg, ${WASH[this.i % WASH.length]}, #04121a)`;
    this.kick.textContent = it.kick || 'NEW';
    this.title.textContent = it.title;
    this.body.textContent = it.body;
    this.card.setAttribute('aria-label', 'What\'s new: ' + it.title + '. ' + it.body);
    this.dots.forEach((d, k) => d.setAttribute('aria-current', k === this.i ? 'true' : 'false'));
    if (!quiet) {
      this.card.classList.remove('swap');
      void this.card.offsetWidth;
      this.card.classList.add('swap');
    }
  }

  // (called every frame the menu is up)
  update(dt) {
    if (this.hold || document.hidden) return;
    this.t += dt;
    if (this.t > 6.5) this.show(this.i + 1);
  }

  open() {
    const go = this.items[this.i].go || {};
    const g = this.g;
    if (go.tab) g.showTab(go.tab);
    if (go.ski) {
      g.showTab('garage');
      const k = g.skiIndexOf(go.ski);
      if (k >= 0 && k !== g.skiIndex) g.selectSki(k);
    }
    if (go.help) document.getElementById('help').hidden = false;
    // (into the game, then the races and jobs panel, or onto the drag strip)
    if (go.races || go.drag) {
      if (g.state !== 'ride') g.ride();
      if (g.state !== 'ride') return;
      if (go.drag && g.drag.on && !g.isCar) g.goRace('drag');
      else g.openRaces();
    }
    if (go.school) {
      // (your 4WD, or the Land Cruiser to look at if you've none yet)
      const id = g.storeGet('car-id', '') || 'lc80';
      const k = g.skiIndexOf(id);
      g.showTab('garage');
      if (k >= 0 && k !== g.skiIndex) g.selectSki(k);
      if (g.career.owns(id)) g.openSchool();
    }
  }
}
