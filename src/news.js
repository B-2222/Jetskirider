// What's new: the card at the top right of the menu, a new story every few
// seconds (hover holds it, the dots pick one). Each story can take you
// somewhere: a tab, a craft, the controls.
import { NEWS_ART } from './newsart.js';

export const NEWS = [
  { id: 'surfshop', title: 'SURF SHOP', body: 'Ten surfboards that really ride better, up to the $25,000,000 Black Opal. SURF SHOP, in the bar at the top.', go: { surfShop: true } },
  { id: 'menu', title: 'A NEW MENU', body: 'PLAY shows every map from above and who is riding where. All your style is in CUSTOMISE.', go: { locker: true } },
  { id: 'pass', title: 'FREE SEASON PASS', body: '50 tiers of free rewards won just by riding: outfits that move, Pearls, the Galaxy wrap.', go: { tab: 'pass' } },
  { id: 'point', title: 'QUOKKA POINT', body: 'A point break map: ride one wave for over a minute. Longer waves on three more maps too.', go: { tab: 'map' } },
  { id: 'surf', title: 'SURFING, REBUILT', body: 'New waves with real barrels, six kinds of wave, timed airs and two new leaderboards. Stop, tap SURF (or U) and jump in.', go: { help: true } },
  { id: 'cops', title: 'POLICE MISSIONS', body: 'Six chases, from Getaway to Most Wanted. Soak the police skis, thread the roadblocks, lose the helicopter, get paid.', go: { races: true } },
  { id: 'boats3', title: 'THREE NEW BOATS', body: 'The TAIPAN 185 bullet boat, the SQUALL CAT 420 racing inflatable, and the LUMPY 19: a jet boat with a cam so big it rocks at idle.', go: { ski: 'taipan' } },
  { id: 'tiers', title: 'GOLD, DIAMOND, LEGEND', body: 'Mastered a ski? It goes on now: three new mastery tiers, each with a new edition of its wrap, cash and Elite crates.', go: { tab: 'garage' } },
  { id: 'mates', title: 'RIDE ON A MATE\'S BOAT', body: 'In a lobby, stop beside a mate\'s boat and hop aboard (O). Walk about, sit down, or ask for the wheel. Invite them from the ONLINE tab.', go: { tab: 'online' } },
  { id: 'tinny', title: 'TINNY BASHING', body: 'Stand a tinny up on its stern, balance it, then slam it down and bounce it up again.', go: { ski: 'tinny' } },
  { id: 'rider', title: 'REAL RIDERS', body: 'Every rider is new: proper faces, spray jackets and life vests. Make yours in the RIDER tab.', go: { tab: 'rider' } },
  { id: 'lights', title: 'PARTY LIGHTS', body: 'Ride 5 days in a row and win the lights for your skis and boats. Plus a free wrap every month.', go: { tab: 'progress' } },
  { id: 'surfschool', title: 'SURF SCHOOL', body: 'Never surfed? 6 short lessons, up to your first barrel and your first air. Pays $1,500.', go: { surfSchool: true } },
  { id: 'bikes', title: 'DIRT BIKES', body: 'Three motocross bikes on the Turquoise Coast. Wheelies, big jumps, and you can crash.', go: { ski: 'db250' } },
  { id: 'mx', title: 'MX TRACK', body: 'Chase the ghost of your best lap, race your mates, and go for the leaderboard.', go: { races: true } },
  { id: 'motors', title: 'REAL BOAT MOTORS', body: 'Outboards, surface drives and stern legs that steer, tilt and throw their own spray.', go: { ski: 'cat37' } },
  { id: 'jobs', title: 'MONEY JOBS', body: 'Taxi fares, lost cargo and ski hire shacks that earn while you ride. Press Z (or tap RACE) for work.', go: { races: true } },
  { id: 'teleport', title: 'RACE TELEPORTER', body: 'Press Z (or tap RACE) to jump straight to any race or drag strip, on any map.', go: { races: true } },
  { id: 'drag', title: 'DRAG STRIP', body: 'Quarter-mile drags on the water against a rival. Watch the tree, go on green.', go: { drag: true } },
  { id: '4wd', title: '4WDs ARE HERE', body: 'Two old diesels and a desert race truck on the Turquoise Coast. Lockers, low range.', go: { ski: 'lc80' } },
  { id: 'walk', title: 'GET OUT AND WALK', body: 'Stop anywhere and hop out (O). Walk the beach, swim, then climb back aboard.', go: { help: true } },
  { id: 'photo', title: 'PHOTO MODE', body: 'Press P while you ride: freeze the world, strike a pose, add a filter and save the shot.', go: { help: true } },
  { id: 'ramp', title: 'BOAT RAMP', body: 'Tab swaps between 4WD and boat. Park in the car park within 2 minutes or get towed.', go: { ski: 'lc80' } },
  { id: 'school', title: '4WD SCHOOL', body: 'New to 4WDs? Nine lessons: the garage, trailers, tyres, low range, mud, a hill. $2,500.', go: { school: true } },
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
    if (go.locker) g.locker.open();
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
    if (go.surfSchool) g.openSurfSchool();
    if (go.surfShop) g.surfShop.open();
    if (go.school) {
      // (your 4WD, or the Musterer to look at if you've none yet)
      const id = g.storeGet('car-id', '') || 'lc80';
      const k = g.skiIndexOf(id);
      g.showTab('garage');
      if (k >= 0 && k !== g.skiIndex) g.selectSki(k);
      if (g.career.owns(id)) g.openSchool();
    }
  }
}
