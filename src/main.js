// Jetski Rider - game bootstrap and main loop.

import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, wrapAngle } from './util.js';
import { Waves, SEA_STATES, WAVE_ZONE } from './waves.js';
import { Terrain, World } from './terrain.js';
import { SKIS, TRIMX, tunedSpec, trimxBase } from './specs.js';
import { SkiPhysics } from './physics.js';
import { CarPhysics, locksOf } from './carphysics.js';
import { BikePhysics } from './bikephysics.js';
import { BikeModel } from './bikemodel.js';
import { isBike, motoKit } from './bikes.js';
import { CarModel, setCarNight, CAR_VIEW } from './carmodel.js';
import { setCockpitNight } from './cockpit.js';
import { applyTune, cleanTune, stockTune, tuneRange, isStock } from './tune.js';
import { CarEffects } from './careffects.js';
import { carChase, NO_CAR_CAM } from './carcam.js';
import { DroneCam, DRONE_CAM } from './dronecam.js';
import { CoastScene } from './coastscene.js';
import { RangeScene } from './rangescene.js';
import { Courses } from './course.js';
import { CrawlHud } from './crawlhud.js';
import { CAR_PARK, TRAILER_BAYS } from './coastland.js';
import { Trailer, canTrailer } from './trailer.js';
import { Mooring } from './mooring.js';
import { makeNoiseTexture, makeWaterNormalTexture, makeHeightTexture } from './textures.js';
import { Sky, TIMES } from './sky.js';
import { Ocean, FoamField } from './water.js';
import { Spray } from './particles.js';
import { Telltales } from './telltale.js';
import { Breakers } from './breakers.js';
import { SkiEffects } from './effects.js';
import { JetStream } from './jetstream.js';
import { TestMoney } from './testmoney.js';
import { WetLens } from './wetlens.js';
import { todAt, DAY_LEN, PRESET_PHASE, clockText, hourOf, phaseOfHour } from './daycycle.js';
import { FUN } from './world.js';
import { openAdmin, resumeAdmin, forgetAdmin } from './admin-gate.js';
import { mountReset } from './admin-reset.js';
import { mountWatch, whoAmI } from './admin-watch.js';
import { mountPlayers } from './admin-players.js';
import { setWhoAmI, setStaffKey } from './cloudroom.js';
import { BackupBox } from './backupbox.js';
import { isSchool } from './school.js';
import { SURF } from './surf.js';
import { MAPS, mapById, applyMap } from './maps.js';
import { Locker } from './locker.js';
import { MapScreen } from './mapscreen.js';
import { Career, START_SKI, START_CASH, REFUND_MAX, CASH_PER_POINT, RACE_PAY, SPRAY_PAY, HIRE, money, checkReport } from './career.js';
import { Accounts, authError } from './accounts.js';
import { SHOP, WRAPS, itemOf, skiLook, applyFinish, riderLook, RARITY, tierWrapOf, jetAt } from './cosmetics.js';
import { Walker, WADE, FLOAT } from './walker.js';
import { SurfMode } from './surfmode.js';
import { BOARDS as SURF_DECKS } from './surfboards.js';
import { SurfShop } from './surfshop.js';
import { PhotoMode } from './photo.js';
import { addFlair } from './flair.js';
import { applyPaint, PAINT_T } from './paint.js';
import { addLights } from './lights.js';
import { BOOK, BOOK_ENTRY_PAY, BOOK_PAGE_PAY, CHALLENGES, CRATE_PRICE, ELITE_PRICE, ELITE_EVERY, CRATE_EVERY, MASTERY_MAX, MASTERY_TIERS, bookHits, pageDone, masteryWrapOf, legendTitle } from './progress.js';
import { GorgeScene } from './gorgescene.js';
import { BeachScene } from './beachscene.js';
import { HarbourScene } from './harbourscene.js';
import { HarbourPatrol } from './harbourpatrol.js';
import { helperKey, HELPER_BANNER_MAX } from './helpers.js';
import { BOAT_KIND } from './routes.js';
const COP_WAKE = { boat: 'patrol', L: 11, B: 3.6 }; // (a police boat's wake)
import { makeSlot, WakeTrail } from './wakes.js';
import { QUAY as HQUAY, CANAL_W, BRIDGES as HBRIDGES, BRIDGE_W } from './harbour.js';
import { firebase } from './fbapp.js';
import { CLOUD, ask } from './backend.js';
import { CloudAccounts } from './cloud-accounts.js';
import { CloudBoards } from './cloud-boards.js';
import { MAX_LEVEL, xpFor, trickXp, titleFor, PRESTIGE_BONUS } from './levels.js';
import { dayNow, msToNextDay, monthFor, progText, MONTHS, SWEEP_PAY, STREAK_DAYS, STREAK_WRAP } from './daily.js';
import { Boards, thisWeek, MX_BOARDS, SURF_BOARDS, possible } from './boards.js';
import { MISSIONS, checkMissions } from './missions.js';
import { Race, clock, QUEUE_S } from './races.js';
import { DragRace, DRAG_PAY, DRAG_MAX_L } from './drag.js';
import { Police, COP_JOBS, FIRST_BONUS } from './police.js';
import { Taxi, KINDS as TAXI_KINDS } from './taxi.js';
import { Salvage, CARGO, CLEAR_PAY } from './salvage.js';
import { CarSchool, SCHOOL_ID, savedLesson } from './tutorial.js';
import { TrackSchool, TRACK_SCHOOL_ID, savedTrackLesson } from './trackschool.js';
import { SurfSchool, SURF_SCHOOL_ID, SURF_SCHOOL_MAP, savedSurfLesson } from './surfschool.js';
import { Rain } from './rain.js';
import { Traffic } from './traffic.js';
import { MiniMap } from './minimap.js';
import { Wildlife } from './wildlife.js';
import { kv } from './storage.js';
import { initSteps, step } from './steps.js';
import { Quality, gfxStart } from './quality.js';
import { Ultra } from './ultra.js';
import { FarDetail } from './fardetail.js';
import { Install } from './install.js';
import { FullScreen } from './fullscreen.js';
import { Earn } from './earn.js';
import { Pass } from './passui.js';
import { TryOn } from './tryon.js';
import { FirstRide, SCHOOL_MAP } from './firstride.js';
import { BlackBox } from './blackbox.js';
import { PROBE } from './probe.js';
import { KeyGuide } from './keyguide.js';
import { BikeSchool, savedBikeLesson, bikeSchoolDone, bikeSchoolOwes } from './bikeschool.js';
import { CG } from './crazy.js';
import { arrive, welcome } from './arrive.js';
import { MAKER } from './brand.js';

// names come from other players: keep them out of anything read as HTML
const plain = (s) => String(s || '').replace(/[<>&"'`]/g, '');
import { JetskiModel } from './jetski.js';
import { BoatModel } from './boatmodels.js';
import { Rider } from './rider.js';
import { setRiderDetail } from './riderbody.js';
import { setKitSize, tickKits } from './riderkit.js';
import { cleanChar } from './look.js';
import { RiderUI } from './riderui.js';
import { News } from './news.js';
import { buildTerrainMesh, buildVegetation, buildRampMesh, buildZoneArch, Buoys } from './scenery.js';
import { Input, PAD } from './input.js';
import { Multiplayer, lobbyMax } from './multiplayer.js';
import { Aboard } from './aboard.js';
import { Crew } from './crew.js';
import { Helm } from './helm.js';
import { Invite } from './invite.js';
import { Audio } from './audio.js';
import { Tricks } from './tricks.js';
import { BikeTricks } from './biketricks.js';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';
import { MxLaps, lapClock, mxBoard } from './mxlaps.js';
import { MxRace, MX_BOX, MX_LAPS } from './mxrace.js';

// Final grade before tone mapping: a touch more colour and a soft vignette.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.24 }, uSat: { value: 1.07 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVig, uSat;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = max(mix(vec3(l), c.rgb, uSat), 0.0);
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVig * smoothstep(0.2, 0.9, dot(d, d) * 2.0);
      gl_FragColor = c;
    }`,
};

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// how long between free-cash ads in the garage (CrazyGames only)
const FREE_CASH_GAP = 5 * 60000;
const store = {
  get(k, d) {
    try {
      const v = kv.getItem('jetski-rider-' + k);
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      kv.setItem('jetski-rider-' + k, String(v));
    } catch {
      /* private mode etc. */
    }
  },
};

// The map is picked before the world is built (switching maps reloads the
// page), so every module sees the same islands, surf and spawn point.
const MAP = applyMap(mapById(params.get('map') || store.get('map', 'bay')));
const SPAWN = MAP.spawn;
// points round the hull checked against the quay walls (along, across: fractions of length and beam)
const WALL_PTS = [[0.5, 0], [0.36, 0.5], [0.36, -0.5], [0, 0.5], [0, -0.5], [-0.45, 0.5], [-0.45, -0.5], [-0.5, 0]];
{
  const t = document.getElementById('loadText');
  if (t) t.textContent = MAP.load;
}

// The storm map's weather: greyer light, darker water, less sun.
function moodify(t, m) {
  for (const k of ['sun', 'zenith', 'horizon', 'glow', 'cloudLit', 'cloudShade']) {
    const c = t[k];
    const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
    const dk = k === 'sun' ? 1 : m.dark;
    for (let j = 0; j < 3; j++) c[j] = (c[j] + (l - c[j]) * m.grey) * dk;
  }
  for (const k of ['deep', 'shallow']) for (let j = 0; j < 3; j++) t[k][j] *= m.water[j];
  t.sunPower *= m.sun;
  t.exposure *= m.exposure;
  t.ambient *= 0.85;
}

// Xbox button glyph for hints
const PB_LABEL = { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', LS: 'LS', RS: 'RS', VIEW: 'VIEW', MENU: 'MENU', UP: '▲', DOWN: '▼', LEFT: '◀', RIGHT: '▶' };
const pb = (k) => `<span class="pb pb-${k}">${PB_LABEL[k]}</span>`;
// wave zone entry: downwave of the swell, pointing into it
const ZONE_IN = (() => {
  // (a map with no wave zone has its own second spot instead)
  if (MAP.zoneSpot) return { ...MAP.zoneSpot, hx: Math.cos(MAP.zoneSpot.yaw), hz: -Math.sin(MAP.zoneSpot.yaw) };
  const hx = -Math.cos(WAVE_ZONE.dir);
  const hz = -Math.sin(WAVE_ZONE.dir);
  const r = WAVE_ZONE.rOut + 60;
  return { x: WAVE_ZONE.x - hx * r, z: WAVE_ZONE.z - hz * r, yaw: Math.atan2(-hz, hx), hx, hz };
})();
const FIXED = 1 / 240;

// the boat ramp's rule: a rig (4WD and trailer) left outside the car park
// while its boat is out gets towed after this long (s)
const RIG_LIMIT = 120;
// a phone held upright: how far up the screen the picture is moved, as a part
// of its height (more on a tall screen, where the gap over the buttons is higher up)
const LIFT = (h) => Math.min(0.12, Math.max(0.05, 0.07 + ((h - 664) / 180) * 0.04));
// the garage's kinds of craft
const SKI_CATS = [['ski', 'JET SKIS'], ['standup', 'STAND-UPS'], ['boat', 'BOATS'], ['car', '4WDS'], ['bike', 'DIRT BIKES']];
const skiCat = (s) => (isBike(s) ? 'bike' : s.car ? 'car' : s.boat ? 'boat' : s.standup ? 'standup' : 'ski');
// PLAY on the map screen for another map: the page loads that map, and this
// note (kept for this tab only, used once, and only for a minute) says what
// to do when it has
const GO_KEY = 'jetski-rider-go';
function mapGo() {
  try {
    const o = JSON.parse(sessionStorage.getItem(GO_KEY) || 'null');
    sessionStorage.removeItem(GO_KEY);
    if (o && o.map === MAP.id && Date.now() - o.t < 60000 && ['public', 'solo', 'private'].includes(o.how)) return o;
  } catch {
    /* no storage */
  }
  return null;
}
// the leaderboards every server has had (the rest came with the map lobbies)
const FIRST_BOARDS = ['tricks', 'race-bay', 'race-reef', 'race-lake', 'race-storm', 'race-gorge', 'race-beach', 'race-harbour', ...MX_BOARDS, ...SURF_BOARDS];
// a map's name in title case (Turquoise Coast), and this map's
const mapTitleOf = (id) => mapById(id).name.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
const mapTitle = () => mapTitleOf(MAP.id);

class Game {
  constructor() {
    this.canvas = $('gl');
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.mobile = coarse;
    // what the graphics start on (quality.js). A computer that starts on the
    // light graphics because it is a slow one draws without anti-aliasing,
    // like a phone: on a weak graphics chip that is a good part of each frame.
    // (The full graphics smooth their edges in their own pass, so they look
    // the same either way.)
    const gs = gfxStart(coarse);
    // (a test start with no surf at all: probe.js)
    if (PROBE.nowaves) SURF.off = true;
    // (what the game was doing if the browser takes the 3D picture away, and
    // the way back when it does not give it back: blackbox.js)
    this.box = new BlackBox(this, MAP.id);
    this.box.stage = 'renderer';
    // (a SAFE start, after the picture was lost to the last one, asks the
    // graphics for nothing special: no smoothed edges, no choice of chip)
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !coarse && !gs.noAA, ...(gs.safe ? {} : { powerPreference: 'high-performance' }) });
    this.box.attach(this.renderer, this.canvas);
    this.maxPR = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    if (params.get('pr')) this.maxPR = parseFloat(params.get('pr'));
    this.pr = this.maxPR;
    this.renderer.setPixelRatio(this.drawPR);
    this.renderer.setSize(innerWidth, innerHeight, false);
    // (the 4WD cockpit cuts the body away inside the cabin)
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.15, 20000);
    // bloom on the brightest highlights (sun glints, backlit spray), a light
    // grade and a vignette. Desktop only; it switches itself off if the frame
    // rate struggles (?bloom=0 turns it off).
    // (not set up on a device that starts on the light graphics, until the
    // full ones are picked: quality.js)
    this.wantPost = !coarse && params.get('bloom') !== '0';
    this.setupPost(this.wantPost && !gs.lite);

    // --- world -------------------------------------------------------------
    this.box.stage = 'world';
    this.waves = new Waves();
    this.terrain = new Terrain();
    this.world = new World(this.waves, this.terrain);
    for (const r of MAP.ramps) this.world.addRamp(r[0], r[1], r[2]);

    this.noiseTex = makeNoiseTexture();
    this.normalTex = makeWaterNormalTexture();
    this.heightTex = makeHeightTexture(this.terrain);

    this.box.stage = 'world: sky and sea';
    this.sky = new Sky(this.noiseTex);
    this.sky.mesh.name = 'sky';
    this.scene.add(this.sky.mesh);
    this.foam = new FoamField(this.renderer);
    this.ocean = new Ocean({ waves: this.waves, sky: this.sky, noiseTex: this.noiseTex, normalTex: this.normalTex, heightTex: this.heightTex, foam: this.foam });
    this.ocean.mesh.name = 'sea';
    this.scene.add(this.ocean.mesh);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -4.5;
    sc.right = 4.5;
    sc.top = 4.5;
    sc.bottom = -4.5;
    sc.near = 1;
    sc.far = 80;
    this.sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x224455, 0.5);
    this.scene.add(this.hemi);
    this.scene.fog = new THREE.FogExp2(0xffffff, 1 / 7000); // a long way before the haze closes in

    this.box.stage = 'world: land, buoys, weather';
    this.terrainMesh = buildTerrainMesh(this.terrain);
    this.terrainMesh.userData.seabed = true; // (ULTRA: the sea draws its own floor)
    this.scene.add(this.terrainMesh);
    this.scene.add(buildVegetation(this.terrain, MAP.veg));
    for (const r of this.world.ramps) this.scene.add(buildRampMesh(this.world, r));
    this.buoys = new Buoys(this.world, this.makeBuoyList());
    this.scene.add(this.buoys.group);
    if (!MAP.noZone && !MAP.noArch) this.scene.add(buildZoneArch(ZONE_IN.x + ZONE_IN.hx * 30, ZONE_IN.z + ZONE_IN.hz * 30, ZONE_IN.yaw));
    // the map's buoy race
    this.race = new Race(this.world, MAP.race);
    this.race.onEvent = (kind, d) => this.onRace(kind, d);
    this.scene.add(this.race.group);
    // weather
    if (MAP.mood) {
      this.sky.uniforms.uCloudCover.value = MAP.mood.cloud;
      this.scene.fog.density = 1 / MAP.mood.fog;
      // (rain and lightning on the storm map only; everywhere else boltT
      // stays unset and there's no flashing. A new map reloads the page.)
      if (MAP.mood.rain) {
        this.rain = new Rain();
        this.scene.add(this.rain.mesh);
        this.boltT = 6 + Math.random() * 10;
        this.bolt = 0;
      }
    }

    this.box.stage = 'world: spray and breaking waves';
    this.spray = new Spray({ max: coarse ? 11000 : 30000, noiseTex: this.noiseTex });
    this.spray.uniforms.uSunDir = this.sky.uniforms.uSunDir;
    this.spray.uniforms.uSunColor = this.sky.uniforms.uSunColor;
    this.scene.add(this.spray.mesh);
    this.breakers = new Breakers({ waves: this.waves, ocean: this.ocean, sky: this.sky, spray: this.spray, foam: this.foam });
    this.breakers.mesh.name = 'breaking waves';
    this.spray.mesh.name = 'spray';
    this.telltales = new Telltales(this.spray.uniforms);
    this.scene.add(this.telltales.mesh);
    this.scene.add(this.breakers.mesh);
    this.breakers.camPos = this.camera.position;
    this.box.stage = 'world: surfing, boats, wildlife';
    // surfing: off the ski or boat onto a surfboard (U)
    this.surf = new SurfMode(this);
    // boats on their loops (wakes you can jump), and the wildlife
    this.traffic = new Traffic({ map: MAP, world: this.world, waves: this.waves, scene: this.scene, zone: WAVE_ZONE, foam: this.foam, spray: this.spray });
    this.wildlife = new Wildlife({ map: MAP, scene: this.scene, world: this.world, waves: this.waves, spray: this.spray, foam: this.foam, traffic: this.traffic });
    this.wildlife.onEscort = () => {
      const pay = Math.round(600 * this.mapMult());
      this.career.earn(pay, 'o');
      this.gainXp(150);
      this.toast('DOLPHIN ESCORT', 'A pod rode with you', pay);
    };
    // THE GORGE: its canyon, river, rocks and bridge (and no sea)
    if (MAP.beach) {
      this.beachScene = new BeachScene({ beach: MAP.beach, terrain: this.terrain, scene: this.scene });
      // a gentle beach: the wash is a thin line of foam, not a wide band
      this.ocean.uniforms.uShoreW.value = 0.35;
    }
    // QUOKKA POINT: a thin line of wash on the rocks and the bay's beach
    if (MAP.point) this.ocean.uniforms.uShoreW.value = 0.45;
    // HARBOUR CITY: quays, town, bridges, people; spray lands on what is solid
    if (MAP.harbour) {
      this.harbourScene = new HarbourScene({ harbour: MAP.harbour, scene: this.scene });
      this.ocean.uniforms.uShoreW.value = 0.1;
      this.spray.onLand = (x, y, z, sz) => this.sprayLanded(x, y, z, sz);
      // the Harbour Patrol, moored by the marina
      this.patrol = new HarbourPatrol({ scene: this.scene, harbour: MAP.harbour, waves: this.waves });
      this.patrol.onEvent = (e) => this.onPatrol(e);
    }
    if (MAP.gorge) {
      this.ocean.mesh.visible = false;
      this.breakers.hide();
      this.gorge = new GorgeScene({ gorge: MAP.gorge, terrain: this.terrain, scene: this.scene, sky: this.sky, normalTex: this.normalTex, noiseTex: this.noiseTex, foam: this.foam, spray: this.spray });
    }
    // TURQUOISE COAST: the land in fine detail, the tracks, rocks and heath,
    // the car park and the signs
    if (MAP.coast) {
      // (IRONBARK RANGE is car land too, with its own look: rangescene.js)
      this.coastScene = MAP.coast.range ? new RangeScene({ land: MAP.coast, scene: this.scene, lite: !!gs.lite }) : new CoastScene({ land: MAP.coast, scene: this.scene });
      this.ocean.uniforms.uShoreW.value = 0.3;
    }

    // --- player ------------------------------------------------------------
    // your progress: cash, skis owned, kits, missions, race times
    this.mapId = MAP.id;
    this.map = MAP;
    this.box.stage = 'craft and rider';
    this.career = new Career();
    this.testMoney = new TestMoney(this); // (test links only: a code for test money, src/testmoney.js)
    this.career.onChange = () => this.refreshCareerUi();
    // an email account keeps it (on our own server, or Firebase: backend.js)
    this.accounts = new (CLOUD ? CloudAccounts : Accounts)(this.career);
    this.accounts.onChange = () => this.onAccount();
    this.boards = new (CLOUD ? CloudBoards : Boards)(this.accounts);
    this.careerKey = this.career.key;
    // the garage in price order
    // skis by price, then the boats, then the admin's own
    const rank = (s) => (s.admin ? 2e9 : s.boat ? 1e9 : isBike(s) ? 0.95e9 : s.car ? 0.9e9 : 0) + (s.price || 0); // (skis, then the 4WDs, the bikes, then the boats)
    this.order = SKIS.map((s, i) => i).filter((i) => !SKIS[i].wip || params.get('wip')).sort((a, b) => rank(SKIS[a]) - rank(SKIS[b]));
    // the last ski you rode, if you own it
    const oldIdx = parseInt(store.get('ski', '-1'), 10);
    const want = store.get('ski-id', SKIS[oldIdx] ? SKIS[oldIdx].id : START_SKI);
    let idx = SKIS.findIndex((s) => s.id === want);
    // the admin's own skis wait for the admin code (it unlocks a moment later)
    this.adminSkiWanted = idx >= 0 && SKIS[idx].admin ? idx : -1;
    if (idx < 0 || SKIS[idx].admin || !this.career.owns(SKIS[idx].id)) idx = SKIS.findIndex((s) => s.id === START_SKI);
    this.skiIndex = idx;
    this.cwIndex = {};
    this.spec = this.tuned(SKIS[this.skiIndex]);
    this.phys = this.makePhys(this.spec.car && !MAP.coast ? SKIS.find((s) => s.id === START_SKI) : this.spec);
    this.effects = new SkiEffects(this.spray, this.foam, this.world);
    // a 4WD's dust, mud and splashes
    this.carFx = new CarEffects(this.scene, this.spray, this.foam, coarse ? 0.6 : 1);
    this.mooring = new Mooring(this);
    // a boat trailer on the 4WD (or left at the ramp), and the 4WD parked
    // while its boat is in the water
    this.trailer = null;
    this.parked = null;
    // the boat (or ski) left on the water or the sand while you drive the 4WD
    this.parkedBoat = null;
    this.rigT = RIG_LIMIT;
    this.rigBay = 0;
    this.groundFn = (x, z) => this.world.groundAt(x, z);
    this._hv = new THREE.Vector3();
    this._hq = new THREE.Quaternion();
    this._hp = new THREE.Vector3();
    // the jet as a real stream of water, and the wash it throws up when the
    // pump is under the surface
    // (followed but not drawn: what you see is a mass of spray particles
    // along it, thrown by SkiEffects)
    this.effects.jet = new JetStream(this.spray.uniforms, { thick: 2.7, bold: 1.9, draw: false });
    this.effects.wash = new JetStream(this.spray.uniforms, { wide: 1.7, sheath: 1.45, draw: false });
    this.scene.add(this.effects.jet.mesh, this.effects.wash.mesh);
    if (coarse) this.effects.density = 0.6;
    // the map's drag strip (most maps): a quarter mile against a rival
    this.drag = new DragRace(this.world, MAP.drag, { spray: this.spray, foam: this.foam });
    this.drag.onEvent = (kind, d) => this.onDrag(kind, d);
    this.scene.add(this.drag.group);
    // police missions (every map but the Gorge): started from the RACES panel
    this.cops = new Police({ game: this, harbour: MAP.harbour || null, on: !MAP.gorge });
    // money jobs (every map but the Gorge): taxi fares and lost cargo, on the
    // water and, on the Turquoise Coast, for the 4WDs too
    {
      const jobs = { map: MAP, world: this.world, waves: this.waves, scene: this.scene, clear: (x, z) => this.cops.clear(x, z), on: !MAP.gorge };
      this.taxi = new Taxi(jobs);
      this.taxi.onEvent = (kind, d) => this.onTaxi(kind, d);
      this.salvage = new Salvage(jobs);
      this.salvage.onEvent = (kind, d) => this.onSalvage(kind, d);
    }
    this.skiGroup = new THREE.Group();
    this.scene.add(this.skiGroup);
    this.input = new Input($('touch'));
    this.audio = new Audio();
    this.buildSki();
    this.tricks = new Tricks((label, pts, kind, combo, info) => {
      const paid = this.earnTrick(pts, kind, info);
      this.popTrick(label, pts, kind, paid);
      if (this.firstRide) this.firstRide.onTrick(label, pts, kind, info, paid);
      if (this.bikeSchool) this.bikeSchool.onTrick(label, pts, kind, info);
      if (kind !== 'note') this.progressTrick(label, pts, combo, info || {});
      if (kind !== 'note' && this.mp) this.mp.noteTrick(label, pts);
      this.missionEvent('trick', label);
      if (kind !== 'note') {
        this.missionEvent('combo', combo);
        this.missionEvent('score', this.tricks.score);
        if (info && info.air) this.missionEvent('air', info.air);
      }
    });
    // (a dirt bike's: flips, whips, Supermans and wheelies, through the same book)
    this.bikeTricks = new BikeTricks(this.tricks);
    this.wetLens = new WetLens(document.body);
    this.box.stage = 'online and menus';
    this.mp = new Multiplayer(this);
    // (on a mate's boat: aboard.js)
    this.aboard = new Aboard(this);
    this.crew = new Crew(this);
    this.helm = new Helm(this);
    // (?join=2: a mate's invite link brought you here)
    this.invite = new Invite(this, params);
    this.photo = new PhotoMode(this);
    // 4WD School: the tutorial (it lives on the coast, where the 4WDs drive).
    // The range has its own: Track School (trackschool.js)
    this.school = MAP.coast ? (MAP.coast.range ? new TrackSchool(this) : new CarSchool(this)) : null;
    // the range's track runs: gates in order, a payout at the finish
    this.courses = MAP.coast && MAP.coast.range ? new Courses(this, MAP.coast, this.coastScene) : null;
    this.crawlHud = MAP.coast ? new CrawlHud(this, !!MAP.coast.range) : null;
    if (store.get('tut4-go', '')) {
      store.set('tut4-go', '');
      this.schoolPending = !!this.school;
    }
    // Surf School: offered the first time you grab a board (its lessons are at
    // Breaker Beach)
    this.surfSchool = new SurfSchool(this);
    if (store.get('sfs-go', '')) {
      store.set('sfs-go', '');
      this.surfSchool.want = this.surfSchool.here;
    }
    this.mp.onChange = () => this.refreshMp();
    this.mp.onChat = (name, text, kind, staff, lg) => this.addChat(name, text, kind, staff, lg);
    this.input.onPadChange = () => this.refreshPadUi();
    this.input.onPadConnect = (gp) => {
      if (gp && gp.mapping === 'standard') this.showHint('Controller connected. ' + this.ctlHint(), 6);
    };
    this.tricks.zoneAt = (x, z) => this.waves.zoneMask(x, z);
    this.tricks.barrelAt = (x, z) => this.waves.surf.barrelAt(x, z, this.phys.time);
    this.tricks.rampAt = (x, z) => this.world.ramps.some((r) => Math.hypot(r.x - x, r.z - z) < 30);
    this.tricks.wakeAt = (x, z) => !!this.waves.wakes && this.waves.wakes.height(x, z) > 0.12;
    this.inZone = false;

    // --- state ---------------------------------------------------------------
    this.state = 'menu';
    this.hasRidden = false;
    // The time of day and the water belong to the shared world (the admin
    // sets them, the same for everyone); ?sea= and ?tod= pin them for testing.
    this.seaFixed = params.get('sea') !== null || MAP.sea != null;
    this.seaIndex = params.get('sea') !== null ? clamp(parseInt(params.get('sea'), 10) || 0, 0, SEA_STATES.length - 1) : MAP.sea != null ? MAP.sea : this.mp.world.sea;
    this.fixedPhase = params.get('tod') !== null ? PRESET_PHASE[TIMES[clamp(parseInt(params.get('tod'), 10) || 0, 0, TIMES.length - 1)].id] : null;
    this.camMode = 0;
    let fpsOn = true;
    try {
      fpsOn = kv.getItem('jetski-rider-fps') !== '0';
    } catch {
      /* storage unavailable */
    }
    this.showFps = fpsOn;
    $('fps').hidden = !fpsOn;
    this.cam = { yaw: SPAWN.yaw + Math.PI, pos: new THREE.Vector3(), look: new THREE.Vector3(), orbit: 0.6, shake: 0, userYaw: 0, userPitch: 0, userT: 0, fov: 60 };
    this.drone = new DroneCam();
    this.wipe = { on: false, t: 0, vel: new THREE.Vector3(), spin: new THREE.Vector3(), flipT: 0 };
    this.safe = { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, t: 0 };
    this.frameMs = 16;
    this.prTimer = 0;
    this.hintTimer = 0;
    this.stuckT = 0;
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    // (for a rider thrown off a bike)
    this._wv1 = new THREE.Vector3();
    this._wv2 = new THREE.Vector3();
    this._wv3 = new THREE.Vector3();
    this._wv4 = new THREE.Vector3();
    this._wm4 = new THREE.Matrix4();

    this.applySea(true);
    this.applyTime(true);
    this.mp.onWorld = (w) => this.applyWorld(w);
    this.mp.onHelperAct = (a) => this.onHelperAct(a);
    this.mp.onTrial = (id) => this.startTrial(id);
    this.mp.onXpGift = (a, signed) => {
      if (CLOUD) this.accounts.noteGift(signed);
      this.toast('XP FROM THE ADMIN', '+' + a.toLocaleString() + ' XP', 0);
      this.gainXp(a);
    };
    this.mp.onRenamed = (n) => {
      $('mpName').value = n;
      this.accounts.setNick(n);
      this.toast('THE ADMIN CHANGED YOUR NAME', 'You are now ' + n + ' (for at least an hour)', 0);
      this.refreshMp();
    };
    this.mp.onIdeaOut = async (r) => {
      try {
        if (CLOUD) return void (await ask('/idea', { i: r.i, by: r.by || 'Rider', m: r.m }));
        const F = await firebase();
        if (!F) return;
        const d = new Date();
        const day = 'd' + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
        await F.fb.set(F.fb.ref(F.db, 'ideas/' + day + '/' + r.i), { by: String(r.by || 'Rider').slice(0, 16), m: r.m.slice(0, 200), t: F.fb.serverTimestamp() });
      } catch (e) {
        console.warn('jetski: idea not stored', e);
      }
    };
    this.mp.onKick = (mins = 10) => {
      const how = mins >= 10080 ? 'a week' : mins >= 1440 ? Math.round(mins / 1440) + (mins >= 2880 ? ' days' : ' day') : mins >= 60 ? Math.round(mins / 60) + ' h' : mins + ' minutes';
      this.toast('REMOVED BY THE ADMIN', 'You are out of the lobbies for ' + how + '. You can still ride solo.', 0);
      this.refreshMp();
    };
    // the admin reset my save (for cheating)
    this.mp.onWipe = () => {
      this.career.wipe();
      if (!this.career.owns(this.spec.id) && this.spec.id !== this.lentId) this.selectSki(SKIS.findIndex((x) => x.id === START_SKI));
      this.refreshCareerUi();
      this.toast('THE ADMIN RESET YOUR SAVE', 'Cheating is not allowed. You are starting again.', 0);
      this.refreshMp();
    };
    // reports also go to the database, where the admin can read them later
    this.mp.onReportOut = async (r) => {
      try {
        if (CLOUD) return void (await ask('/report', { i: r.i, by: r.by || 'Rider', who: r.n, why: r.y }));
        const F = await firebase();
        if (!F) return;
        const d = new Date();
        const day = 'd' + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
        await F.fb.set(F.fb.ref(F.db, 'reports/' + day + '/' + r.i), { by: String(r.by || 'Rider').slice(0, 16), who: r.n.slice(0, 16), why: r.y.slice(0, 12), t: F.fb.serverTimestamp() });
      } catch (e) {
        console.warn('jetski: report not stored', e);
      }
    };
    // the admin's Check rider: answer with how this save got its money
    this.mp.onCheck = (q) => this.mp.answerCheck(q, checkReport(this.career, this.accounts && this.accounts.state === 'in'));
    this.mp.onGift = (amount, signed) => {
      if (amount > 0) {
        if (CLOUD) this.accounts.noteGift(signed);
        this.career.earn(amount, 'g');
        this.toast('GIFT FROM THE ADMIN', 'You got ' + money(amount) + '!', amount);
      } else {
        const took = this.career.take(-amount);
        this.toast('THE ADMIN TOOK CASH', money(took) + ' was taken from your wallet', 0);
      }
    };
    // one wave clock for everyone, so friends in a lobby see the same surf
    // (start a second early: the settle below runs the clock forward)
    this.phys.time = this.mp.worldTime() - 1;
    {
      const s0 = this.startSpot();
      this.resetAt(s0.x, s0.z, s0.yaw);
      this.safe.x = s0.x;
      this.safe.z = s0.z;
      this.safe.yaw = s0.yaw;
      this.cam.yaw = s0.yaw + Math.PI;
    }
    this.setupUI();
    this.refreshMp();
    this.setupPointerOrbit();
    addEventListener('resize', () => this.resize());
    this.resize();

    // settle the hull on the water before the first frame
    for (let i = 0; i < 240; i++) this.phys.step(FIXED);
    this.syncSki();
    this.snapCamera();
    // the race teleporter sent us to this map: put at that race, then
    // straight on to RIDE (the lobby picker on a first ride), not the garage
    const jump = store.get('race-jump', '');
    if (jump) {
      store.set('race-jump', '');
      if (!this.isCar) {
        this.goRace(jump === 'drag' ? 'drag' : 'circle');
        this.jumpHint = jump === 'drag' ? '' : 'circle';
      }
    }

    this.box.stage = 'graphics level';
    this.ultra = new Ultra(this);
    this.quality = new Quality(this, gs);
    this.breakers.noCut = !!gs.safe; // (see where breakers.js uses it)
    // (plainer riders on phones, and where the graphics are light)
    if (this.mobile || this.quality.wantsLite) {
      setRiderDetail(0.72);
      setKitSize(0.5);
    }
    // (AUTO found this computer too slow for the full graphics)
    this.onLighter = () => {
      if (this.state === 'ride') this.showHint('<b>LIGHTER GRAPHICS ON</b> to keep it smooth on this computer. Change it in Settings.', 5);
      this.refreshSettings?.();
    };
    // The light graphics (quality.js), each time they go on, off or a step up
    // or down: the small parts of far-off things are left out (bigger ones on
    // the plainest steps), and the sea and the sky are drawn after the things
    // in front of them, so a slow graphics chip only works out the part of
    // each that shows. The picture is the same either way round; the full
    // graphics keep the order they have always had.
    this.far = new FarDetail(this.scene);
    this.onQuality = () => {
      const q = this.quality, lite = !!q.lite;
      this.far.set(lite ? (q.plain ? 4 : 2.5) : 0);
      this.sky.setBehind(lite);
      this.ocean.mesh.renderOrder = lite ? 900 : -10;
    };
    this.install = new Install(this);
    this.full = new FullScreen(this);
    // what you're saving for and every way to earn it; and a new player's first minute
    this.earn = new Earn(this);
    // (the surf shop: a pop-out screen of the garage, and over the water, surfshop.js)
    this.surfShop = new SurfShop(this);
    this.preview = new TryOn(this);
    this.pass = new Pass(this); // the free season pass and Pearls
    this.firstRide = new FirstRide(this);
    // a dirt bike's keys, and what each does right now
    this.keyGuide = new KeyGuide(this);
    // Bike School: the dirt bike tutorial, at the jump park
    // (?bikeschool=1, or sent here from another map by the garage: play it)
    this.bikeSchool = new BikeSchool(this);
    const bsGo = !!store.get('bs-go', '') && this.bikeSchool.here;
    store.set('bs-go', '');
    if (params.get('bikeschool') || bsGo) this.bikeSchool.force = true;
    // (?firstride=1, or sent here from another map by Controls: play it)
    const tsGo = !!store.get('ts-go', '') && this.firstRide.here;
    store.set('ts-go', '');
    if (params.get('firstride') || tsGo) this.firstRide.force = true;
    this.quality.apply();

    this.last = performance.now();
    $('loading').classList.add('done');
    $('menu').hidden = false;
    CG.loading(false);
    this.setupCrazy();
    this.box.stage = 'running';
    this.renderer.setAnimationLoop((t) => this.frame(t));
    this.claimTiers();
    this.countSteps();
    // On a test build only (a branch's preview link, or this computer):
    // ?try=<craft id> lends you that craft for the visit, so a new one can be
    // driven before the server knows its price. Never on the live game.
    if (params.get('try') && /^(localhost|127\.0\.0\.1)$|^[a-z0-9-]+\.jetskirider\.pages\.dev$/.test(location.hostname)) this.lend(params.get('try'));
    const go = mapGo();
    if (params.get('autostart')) this.ride();
    else if (this.jumpHint !== undefined || this.surfSchool.want || tsGo) this.rideClick();
    // (PLAY on the map screen, for a map that had to load first: straight in)
    else if (go && this.career.owns(this.spec.id) && !this.carPreview) this.playMap(MAP.id, go.how);
  }

  // Where new players stop (steps.js): anonymous totals of the first steps.
  // Only on the real game: not on this computer, a branch's test link or
  // inside claude.ai, and only for a save that has never been played.
  countSteps() {
    const test = /^(localhost|127\.0\.0\.1)$|^[a-z0-9-]+\.jetskirider\.pages\.dev$/.test(location.hostname) && params.get('api') !== 'local';
    if (!CLOUD || window.claude || test) return;
    const d = this.career.data;
    let rode = true;
    try {
      rode = !!kv.getItem('jetski-rider-counted');
    } catch {
      /* no storage: nothing is counted */
    }
    const fresh = !rode && d.rt < 90 && d.owned.length === 1 && !d.stats.races && !Object.keys(d.missions).length && d.lv === 1;
    initSteps({ fresh, touch: this.mobile, send: (body, last) => ask('/step', body, { keepalive: last }) });
  }

  makeBuoyList() {
    const list = [];
    const red = 0xe53935;
    const yel = 0xffc81f;
    // slalom from the start to the first ramp (Palm Bay)
    if (MAP.slalom) for (let i = 0; i < 6; i++) list.push({ x: (i % 2 ? 7 : -7), z: -120 + i * 24, color: i % 2 ? red : yel });
    // ramp approach gates
    for (const r of this.world.ramps) {
      for (const s of [-1, 1]) {
        const lx = -14;
        const lz = s * 4.6;
        list.push({ x: r.x + lx * r.c + lz * r.s, z: r.z - lx * r.s + lz * r.c, color: s > 0 ? red : 0x2e9e4f, scale: 1.15 });
      }
    }
    // a wide slalom arc in the lagoon
    for (let i = 0; i < (MAP.slalom ? 14 : 0); i++) {
      const a = -0.6 + i * 0.26;
      const rad = 210 + (i % 2) * 22;
      const x = 60 + Math.cos(a) * rad;
      const z = 120 + Math.sin(a) * rad;
      if (this.terrain.heightAt(x, z) < -2) list.push({ x, z, color: i % 2 ? red : yel });
    }
    // big orange markers around the wave zone (out on the water)
    for (let i = 0; i < (MAP.noZone ? 0 : 18); i++) {
      const a = (i / 18) * Math.PI * 2;
      if (this.world.depthAt(WAVE_ZONE.x + Math.cos(a) * (WAVE_ZONE.rOut + 15), WAVE_ZONE.z + Math.sin(a) * (WAVE_ZONE.rOut + 15)) < 3) continue;
      list.push({ x: WAVE_ZONE.x + Math.cos(a) * (WAVE_ZONE.rOut + 15), z: WAVE_ZONE.z + Math.sin(a) * (WAVE_ZONE.rOut + 15), color: 0xff6a13, scale: 1.7 });
    }
    return list;
  }

  // ------------------------------------------------------------------ ski
  buildSki() {
    if (this.photo && this.photo.on) this.photo.exit();
    const spec = this.spec;
    const cwI = this.cwIndex[spec.id] ?? clamp(parseInt(store.get('cw-' + spec.id, '0'), 10) || 0, 0, spec.colorways.length - 1);
    this.cwIndex[spec.id] = cwI;
    // your style: a wrap over the colourway, an outfit, a jet colour
    // (CUSTOMISE: one item tried on before it is yours. On this screen only:
    // what everyone else sees, and what is saved, is still career.data.eq)
    const tr = this.state === 'menu' ? this.tryOn : null;
    const eq = tr ? { ...this.career.data.eq, [tr.kind]: tr.id } : this.career.data.eq;
    // (a mastery wrap can be previewed from the garage before it is yours)
    // (the admin can try any wrap without owning it: testWrap)
    const wrapId = this.previewWrap || (tr && tr.kind === 'wrap' && tr.id) || (this.trial && this.trial.id) || (this.career.isAdmin && this.testWrap) || (eq.wrap && this.career.hasCos('wrap', eq.wrap) ? eq.wrap : null);
    const wrapIt = wrapId && itemOf('wrap', wrapId);
    // (wraps are for the water: a 4WD wears its own colours)
    const noWrap = spec.car || (wrapIt && wrapIt.admin && !this.career.isAdmin);
    const look = skiLook(spec, cwI, noWrap ? null : wrapId);
    const cw = look.cw;
    // (a new craft: whoever was out walking is back aboard)
    if (this.walker) this.endWalk();
    if (this.surf && this.surf.on) this.surf.stop(false);
    if (this.model) {
      this.skiGroup.remove(this.model.group);
      this.model.dispose();
    }
    if (this.rider) {
      this.rider.group.removeFromParent();
      this.rider.dispose();
    }
    if (this.flair) this.flair.dispose();
    this.flair = null;
    // a 4WD drives on its own physics (and a dirt bike on its own again);
    // picking one (or going back to the water) swaps them over. Off the
    // coast a 4WD or a bike is only looked at.
    const wantCar = !!spec.car && !!MAP.coast;
    const bike = isBike(spec);
    const physKind = (p) => (p instanceof BikePhysics ? 'bike' : p instanceof CarPhysics ? 'car' : 'water');
    if ((wantCar ? (bike ? 'bike' : 'car') : 'water') !== physKind(this.phys)) {
      const t = this.phys.time;
      this.phys = this.makePhys(wantCar ? spec : SKIS.find((s) => s.id === START_SKI));
      this.phys.time = t;
      this.craftSwapped = true;
    }
    this.isCar = wantCar;
    this.isBike = wantCar && bike;
    if (this.bikeTricks) this.bikeTricks.reset(); // (a jump half counted on the last bike isn't this one's)
    if (this.input) this.input.bike = this.isBike;
    this.carPreview = !!spec.car && !MAP.coast;
    if (bike) {
      // a dirt bike: its own plastics and graphics
      this.model = new BikeModel(spec, cw);
    } else if (spec.car) {
      // a 4WD: its own paint (wraps and flair are for the water)
      this.model = new CarModel(spec, cw);
    } else if (spec.boat) {
      // a boat: its own paint (of the wraps, only the lights go on one)
      this.model = new BoatModel(spec, spec.colorways[cwI] || spec.colorways[0]);
    } else {
      this.model = new JetskiModel(spec, cw);
      applyFinish(this.model.group, look.finish, cw);
      applyPaint(this.model.group, look.paint, THREE);
      // (tryEq: a decal, an underglow or a jet colour being shown off in a preview, tryon.js)
      const has = (k) => (this.tryEq && this.tryEq.kind === k ? this.tryEq.id : eq[k] && ((tr && tr.kind === k) || this.career.hasCos(k, eq[k])) ? eq[k] : null);
      this.flair = addFlair(this.model, look, spec, this.scene, { dec: has('dec'), glow: has('glow') });
    }
    addLights(this.model, look.lights, spec);
    this.setJets(spec);
    // how tall it stands above the water (for the bridges)
    {
      this.skiGroup.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(this.model.group);
      const base = this.skiGroup.position.y;
      this.craftTop = bike ? 2.0 : spec.car ? 1.95 : spec.boat ? Math.max(1.7, Math.min(bb.max.y - base, (this.model.roofTop ?? 99))) : spec.standup ? 1.85 : 1.6;
    }
    this.setHudLabels(spec);
    this.skiGroup.add(this.model.group);
    // (your outfit and your character: skin, hair, hat, shades)
    // (previewFit: an outfit being tried on from the PASS tab)
    this.riderLk = { ...riderLook(cw, this.previewFit || eq.fit), char: this.career.data.char };
    this.rider = new Rider(this.riderLk);
    this._fpArms = undefined;
    this.skiGroup.add(this.rider.group);
    // (on a bike: helmet, jersey, pants and boots in the bike's colours;
    // kept for when you get off and walk about)
    this.kit = bike ? this.motoKit(cw) : null;
    if (this.kit) this.rider.setMoto(this.kit);
    this.rider.group.visible = this.riderShown(spec);
    const jetId = this.tryEq && this.tryEq.kind === 'jet' ? this.tryEq.id : eq.jet;
    const jet = jetId && itemOf('jet', jetId);
    // the Barsa Edition throws gold water unless you picked a jet colour
    this.effects.jet.setTint(jet ? jet.color : look.flair === 'barsa' ? 0xffc531 : null);
    // (a colour-changing spray: moved on each frame)
    this.jetCycle = jet && jet.cycle ? jet : null;
    if (!this.carPreview) this.phys.setSpec(spec);
    // (the gearbox the way you left it: automatic or manual)
    if (spec.car && this.phys instanceof CarPhysics) this.phys.manual = !!(spec.tune && spec.tune.manual);
    this.audio.setSpec(this.carPreview ? SKIS.find((s) => s.id === START_SKI) : spec);
    this.ocean.uniforms.uSkiDim.value.set(spec.L * 0.56, spec.B * 0.62);
    // (a 4WD's trim is black rubber and steel: too dark to read on the
    // panels, so it gets a warm sand highlight instead)
    // (the green tinny too: its yellow lettering instead of its dark gunwale)
    const accC = (spec.car || spec.bash) && new THREE.Color(cw.trim).getHSL({}).l < 0.35 ? new THREE.Color(spec.car ? 0xe9b44c : cw.accent) : new THREE.Color(cw.trim);
    document.documentElement.style.setProperty('--accent', '#' + accC.getHexString());
    // (dark or light writing on it, whichever reads better)
    const hx = accC.getHexString();
    const lin = (i) => {
      const v = parseInt(hx.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const lum = 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
    document.documentElement.style.setProperty('--accent-ink', lum > 0.18 ? '#07131a' : '#f1f7f9');
    if (this.scene.environment) this.applyEnv();
  }

  // the ski, 4WD or dirt bike physics for this craft
  makePhys(spec) {
    return isBike(spec) ? new BikePhysics(spec, this.world) : spec.car ? new CarPhysics(spec, this.world) : new SkiPhysics(spec, this.world);
  }

  // is the rider out in the open on this craft? (a 4WD's driver is inside)
  // (a 4WD's driver sits inside: you see them through the glass, but not
  // on light graphics, where the cabins stay closed, and not in the garage,
  // where you stand by the door)
  riderShown(spec) {
    return !(spec.car && !isBike(spec) && ((this.quality && this.quality.lite) || this.menuWalker));
  }

  // a motocross kit in the bike's colours (bikes.js)
  motoKit(cw) {
    return motoKit(cw);
  }

  // where this craft starts: a 4WD in the car park, anything else on the water
  startSpot() {
    return this.isCar && MAP.carSpots ? MAP.carSpots[0] : SPAWN;
  }

  // the dash reads differently in a 4WD: range, diff locks and gear
  // the engine you hear when it's your own craft's again
  ownEngine() {
    return this.carPreview ? SKIS.find((s) => s.id === START_SKI) : this.spec;
  }

  // wave-riding help in the wave zone, for a hull at (x, z)
  waveHelp(x, z) {
    return MAP.noZone || params.get('assist') === '0' ? 0 : smoothstep(0.02, 0.3, this.waves.zoneMask(x, z));
  }

  setHudLabels(spec) {
    const rows = document.querySelectorAll('.cluster.left .mini-row .lbl');
    const car = !!spec.car;
    const bike = isBike(spec);
    if (rows.length >= 3) {
      // (a dirt bike: where the rider's weight is, what's under the tyres)
      rows[0].textContent = bike ? 'RIDER' : car ? 'DRIVE' : 'TRIM';
      rows[1].textContent = bike ? 'GROUND' : car ? 'LOCKS' : spec.boat && spec.drive !== 'jet' ? 'PROP' : 'PUMP';
      rows[2].textContent = car ? 'GEAR' : 'MODE';
    }
    const vts = document.querySelector('.cluster.left .vts');
    if (vts) vts.style.display = car ? 'none' : '';
    $('boostVal').classList.remove('hot');
    this.uiCache = {};
  }

  // Z / View: low range (only when nearly stopped, like the real thing)
  carLow() {
    const p = this.phys;
    if (!this.isCar || this.isBike) return;
    if (!this.spec.car.low) return this.showHint('No low range on this one: it is built to go fast, not crawl.', 2);
    if (!p.awd && !p.low) return this.showHint('Low range needs 4WD: press <kbd>C</kbd> first.', 2);
    if (!p.toggleLow()) return this.showHint('Stop first: low range only goes in below 10 km/h.', 2);
    this.audio.slap && this.audio.slap(0.15);
    this.showHint(p.low ? '<b>LOW RANGE</b>: slow and strong. For climbs, rocks, the bog and soft sand.' : '<b>HIGH RANGE</b>: normal gearing for the tracks and the beach.', 2.4);
  }

  // C / LS click: 2WD (rear wheels) or 4WD
  carDrive() {
    const p = this.phys;
    if (!this.isCar || this.isBike || !p.toggleDrive) return;
    if (!p.toggleDrive()) return this.showHint('Slow down first: change between 2WD and 4WD below 30 km/h.', 2);
    this.audio.slap && this.audio.slap(0.12);
    const part = this.spec.car.drive === 'part';
    this.showHint(p.awd ? (part ? '<b>4WD</b>: front and rear locked together (part-time, no centre diff). Grip for sand, mud and climbs; it binds turning on hard ground.' : '<b>4WD</b>: all four wheels drive. Grip for sand, mud and climbs.') : (/REAR/.test(p.tele.lockName || '') ? '<b>2WD</b>: rear wheels only, rear diff locked. <kbd>Space</kbd> for handbrake slides; floor it and steer for a cyclone skid.' : '<b>2WD</b>: rear wheels only. <kbd>Space</kbd> for handbrake slides; lock the rear diff with <kbd>X</kbd> for cyclone skids.'), 2.6);
  }

  // E / Q (RB / LB): up and down a gear. The first press takes the box
  // off automatic; the Tuning page puts it back.
  carShift(dir) {
    const p = this.phys;
    if (!this.isCar || !p.shiftUp) return;
    const was = p.manual;
    const ok = dir > 0 ? p.shiftUp() : p.shiftDown();
    if (!ok) return this.showHint(dir > 0 ? (p.gear < 0 ? 'Stop rolling back first.' : 'Top gear.') : p.gear === 1 ? (this.isBike ? 'First gear. (Hold <kbd>S</kbd> stopped to paddle it backwards.)' : 'Stop first to go into reverse.') : 'Too fast for that gear: it would over-rev.', 1.4);
    this.audio.slap && this.audio.slap(0.08);
    // (a bike has no tuning page: manual until you pick it again)
    if (!was && this.isBike) this.showHint('<b>MANUAL</b>: <kbd>E</kbd> up, <kbd>Q</kbd> down. Back to automatic next time you pick the bike.', 2.6);
    else if (!was) {
      // (remembered: it stays manual until you set it back under Tuning)
      const base = SKIS[this.skiIndex];
      this.saveTune(base, { ...this.tuneOf(base), manual: true });
      if (this.spec.tune) this.spec.tune.manual = true;
      this.showHint('<b>MANUAL</b>: <kbd>E</kbd> up, <kbd>Q</kbd> down. Put it back on auto in the garage under Tuning.', 2.6);
    }
  }

  // X / pad X: the diff locks, one more each press
  carLock() {
    const p = this.phys;
    if (!this.isCar || this.isBike) return;
    if (!p.cycleLock()) return this.showHint('Slow down first: lock the diffs below 15 km/h.', 2);
    this.audio.slap && this.audio.slap(0.15);
    const say = {
      OPEN: '<b>DIFFS OPEN</b>: best for steering on firm ground.',
      CENTRE: '<b>CENTRE LOCKED</b>: front and rear axles turn together. For sand and climbs.',
      'CENTRE + REAR': '<b>CENTRE + REAR LOCKED</b>: both back wheels turn together. For ruts and rocks.',
      'ALL LOCKED': '<b>ALL LOCKED</b>: every wheel turns together. Steering gets heavy; for the worst of it.',
      REAR: '<b>REAR LOCKED</b>: both back wheels turn together. For ruts, rocks and cyclone skids.',
      'REAR + FRONT': '<b>FRONT AND REAR LOCKED</b>: every wheel turns together. Steering gets heavy; for the worst of it.',
    };
    const name = locksOf(this.spec.car)[p.lock] || 'OPEN';
    this.showHint(say[name] || name, 2.6);
  }

  // ------------------------------------------- boat trailers (on the coast)
  // the boats and skis you could tow: what you own that fits on a trailer
  towChoices() {
    return SKIS.filter((s) => canTrailer(s) && (!s.admin || this.career.isAdmin) && this.career.owns(s.id)).sort((a, b) => (a.price || 0) - (b.price || 0));
  }

  // the one picked under TOW in the garage ('none' for none; at first the
  // dearest one you own)
  towSpec() {
    const id = store.get('tow-id', '');
    if (id === 'none') return null;
    const own = this.towChoices();
    return own.find((s) => s.id === id) || own[own.length - 1] || null;
  }

  // the TOW button: none, then each boat in price order
  stepTow() {
    const list = [null, ...this.towChoices()];
    const cur = this.towSpec();
    const k = list.indexOf(cur);
    const next = list[(k + 1) % list.length];
    store.set('tow-id', next ? next.id : 'none');
    // (a trailer already out keeps its boat until you unhitch and drop it)
    this.refreshMenu();
  }

  // the tow ball in the world
  hitchPoint(out) {
    const p = this.phys;
    const h = (this.spec.car && this.spec.car.hitch) || [-2.8, -0.35];
    return out.set(h[0], h[1], 0).applyQuaternion(this._hq.set(p.qx, p.qy, p.qz, p.qw)).add(this._hp.set(p.px, p.py, p.pz));
  }

  // the water's height at the trailer
  trailerWater() {
    const tr = this.trailer;
    return tr ? this.world.waterHeight(tr.ax, tr.az, this.phys.time) : 0;
  }

  // U: hook a trailer up, unhitch it, or hitch back on to it
  carHitch() {
    if (!this.isCar || !MAP.coast) return;
    if (this.isBike) return this.showHint('A dirt bike can’t tow a trailer: take a 4WD for that.', 2.2);
    const p = this.phys, tr = this.trailer;
    const H = this.hitchPoint(this._hv);
    this._tow = null;
    if (tr && tr.hitched) {
      if (p.tele.speed > 1) return this.showHint('Stop first to unhitch the trailer.', 1.6);
      tr.hitched = false;
      p.tow = null;
      this.audio.slap && this.audio.slap(0.2);
      if (this.school && this.school.trailerOut) return this.showHint('<b>UNHITCHED</b>', 1.6);
      return this.showHint('<b>UNHITCHED</b>. Back the tow ball up to the drawbar and press <kbd>U</kbd> to hitch on again.', 3);
    }
    if (tr) {
      const d = Math.hypot(tr.H.x - H.x, tr.H.z - H.z);
      if (d < 1.6) {
        if (p.tele.speed > 1.5) return this.showHint('Stop first.', 1.4);
        tr.hitched = true;
        this.audio.slap && this.audio.slap(0.25);
        return this.showHint('<b>HITCHED</b>. Watch it on the corners, and steer the other way to back it up.', 3);
      }
      if (d < 40) return this.showHint('Back the tow ball up to the trailer (' + d.toFixed(1) + ' m away) and press <kbd>U</kbd>.', 2.4);
      // a long way off: fetch it here
    }
    // (4WD School lends a boat only for its trailer lesson)
    const boat = (tr ? tr.spec || this.towSpec() : this.towSpec()) || (this.school && this.school.trailerOut ? this.loanBoat() : null);
    if (!boat) return this.showHint('Pick a boat to tow under <b>TOW</b> in the garage.', 2.4);
    if (p.tele.speed > 1) return this.showHint('Stop first to hook up a trailer.', 1.6);
    this.makeTrailer(boat);
    this.showHint('<b>' + boat.name + '</b> on the trailer. Head for the boat ramp by the car park, back it down into the water and press <kbd>Tab</kbd> to launch.', 4.5);
  }

  // 4WD School's boat when you have none to tow: the cheapest one that fits
  loanBoat() {
    return this.towSpec() || SKIS.filter((s) => canTrailer(s) && !s.admin).sort((a, b) => (a.price || 0) - (b.price || 0))[0] || null;
  }

  // 4WD School: a boat on its trailer, unhitched, its tow ball at (x, z) pointing along yaw
  schoolTrailer(x, z, yaw) {
    const boat = this.loanBoat();
    if (!boat || !this.isCar) return;
    this.makeTrailer(boat);
    const tr = this.trailer;
    tr.hitched = false;
    this.phys.tow = null;
    this._tow = null;
    tr.place(new THREE.Vector3(x, this.world.groundAt(x, z) + 0.42, z), yaw, this.groundFn);
  }

  // 4WD School: a skipped step puts the trailer back on the ball
  schoolHitch() {
    const tr = this.trailer;
    if (!tr || tr.hitched || !this.isCar) return;
    tr.hitched = true;
    this.replaceTrailer();
  }

  makeTrailer(boat) {
    this.dropTrailer();
    const cwI = this.cwIndex[boat.id] ?? clamp(parseInt(store.get('cw-' + boat.id, '0'), 10) || 0, 0, boat.colorways.length - 1);
    const tr = new Trailer(boat, boat.colorways[cwI]);
    this.trailer = tr;
    this.trailerFor = boat;
    this.trailerCwI = cwI;
    this.scene.add(tr.group);
    tr.hitched = true;
    tr.place(this.hitchPoint(this._hv), this.phys.yaw, this.groundFn);
  }

  // the trailer and the parked 4WD go (a new craft from the garage)
  dropTrailer() {
    if (this.trailer) {
      this.trailer.group.removeFromParent();
      this.trailer.dispose();
      this.trailer = null;
    }
    if (this.parked) {
      this.parked.group.removeFromParent();
      this.parked.model.dispose();
      this.parked = null;
    }
    if (this.parkedBoat) {
      this.parkedBoat.group.removeFromParent();
      this.parkedBoat.model.dispose();
      this.parkedBoat = null;
    }
    if (this.phys) this.phys.tow = null;
    this._tow = null;
    this.rigT = RIG_LIMIT;
  }

  // what Tab would do now: 'launch', 'load' or nothing
  trailerAction() {
    const tr = this.trailer, p = this.phys;
    if (!tr || !MAP.coast || this.state !== 'ride') return '';
    // (4WD School's boat stays on its trailer: launching it would end the lesson)
    if (this.isCar) return !(this.school && this.school.trailerOut) && tr.hitched && tr.spec && tr.floats(this.trailerWater()) && p.tele.speed < 1.5 ? 'launch' : '';
    if (this.parked && !tr.spec && this.leftTrailer && tr.canLoad(SKIS[this.skiIndex], p.px, p.pz, p.yaw, p.tele.speed, this.trailerWater())) return 'load';
    return '';
  }

  // Tab: launch the boat off the trailer, or drive it back on
  trailerTab() {
    if (!MAP.coast || this.wipe.on) return;
    const tr = this.trailer, p = this.phys;
    const act = this.trailerAction();
    if (act === 'launch') return this.launchBoat();
    if (act === 'load') return this.loadBoat();
    if (this.isCar && this.school && this.school.trailerOut) return this.showHint('<b>4WD SCHOOL</b>: the boat stays on the trailer this time. Follow the card.', 2.4);
    if (this.swapTarget()) return this.swapCraft();
    if (this.isBike) return;
    if (this.isCar) {
      if (!tr) return this.showHint('No trailer: press <kbd>U</kbd> to hook one up with your boat.', 2.4);
      if (!tr.hitched) return this.showHint('Hitch up first: back up to it and press <kbd>U</kbd>.', 2.4);
      if (!tr.spec) return this.showHint('The trailer is empty.', 1.8);
      if (p.tele.speed >= 1.5) return this.showHint('Stop first: hold <kbd>Space</kbd> for the handbrake.', 1.8);
      return this.showHint('Not deep enough yet: keep backing down the ramp until the boat floats.', 2.4);
    }
    if (this.parked && tr && !tr.spec) {
      const at = tr.toWorld(tr.D.boatX, 0, 0, this._hv);
      const d = Math.hypot(p.px - at.x, p.pz - at.z);
      return this.showHint(d > 15 ? 'Your trailer is waiting at the ramp (' + d.toFixed(0) + ' m away).' : 'Come in slowly, bow first, lined up with the trailer, then press <kbd>Tab</kbd>.', 2.6);
    }
  }

  // off the trailer: the 4WD stays parked on the ramp, you are in the boat
  launchBoat() {
    const tr = this.trailer, boat = tr.spec;
    this.parkRig();
    const at = tr.boatSpot(new THREE.Vector3());
    const yaw = tr.yaw;
    tr.setBoat(null);
    this.skiIndex = SKIS.indexOf(boat);
    this.spec = this.tuned(boat);
    this.buildSki();
    this.craftSwapped = false;
    this.mooring.clear(true);
    const q = this.phys;
    q.reset(at.x, at.z, yaw);
    // she slides back off the bunks
    q.vx = -Math.cos(yaw) * 1.3;
    q.vz = Math.sin(yaw) * 1.3;
    // (a wipeout puts you back out in the water past the ramp, not on it)
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    this.safe.x = at.x - fx * 40;
    this.safe.z = at.z - fz * 40;
    this.safe.yaw = yaw + Math.PI;
    // (it loads again once you have been away and come back)
    this.leftTrailer = false;
    this.loadHint = true;
    this.syncSki();
    this.syncSkiHud();
    this.refreshMenu();
    this.snapCamera();
    this.audio.splash && this.audio.splash(0.25);
    this.rigT = RIG_LIMIT;
    this.showHint('<b>LAUNCHED</b>. Now clear the ramp: press <kbd>Tab</kbd> to jump into your 4WD and park it anywhere in the <b>car park</b>, then <kbd>Tab</kbd> back to your ' + (boat.boat ? 'boat' : 'ski') + '. You have <b>2 minutes</b> before it gets towed.', 7);
  }

  // the 4WD you're in stays where it is, trailer and all (you're off to the boat)
  parkRig() {
    const p = this.phys;
    const carSpec = SKIS[this.skiIndex];
    const H = this.hitchPoint(new THREE.Vector3());
    const grp = new THREE.Group();
    grp.position.copy(this.skiGroup.position);
    grp.quaternion.copy(this.skiGroup.quaternion);
    if (this.model.setFirstPerson) this.model.setFirstPerson(false);
    this.skiGroup.remove(this.model.group);
    grp.add(this.model.group);
    this.scene.add(grp);
    const tune = this.spec.tune || {};
    this.parked = { spec: carSpec, model: this.model, group: grp, x: p.px, z: p.pz, yaw: p.yaw, H, cwI: this.cwIndex[carSpec.id] || 0, lift: tune.lift || 0, tyre: tune.tyre || 0 };
    this.model = null;
    p.tow = null;
    this._tow = null;
  }

  // the boat you're in stays where it is, on the water or the sand
  parkBoat() {
    const p = this.phys;
    const spec = SKIS[this.skiIndex];
    const grp = new THREE.Group();
    grp.position.copy(this.skiGroup.position);
    grp.quaternion.copy(this.skiGroup.quaternion);
    if (this.model.setFirstPerson) this.model.setFirstPerson(false);
    this.skiGroup.remove(this.model.group);
    grp.add(this.model.group);
    this.scene.add(grp);
    const wl = this.world.carWater(p.px, p.pz, p.time);
    const afloat = !this.mooring.beached && wl - this.world.groundAt(p.px, p.pz) > 0.35;
    this.parkedBoat = { spec, model: this.model, group: grp, x: p.px, z: p.pz, yaw: p.yaw, cwI: this.cwIndex[spec.id] || 0, afloat, dy: grp.position.y - wl };
    this.model = null;
    // (where a wipeout puts you once you're back aboard: out on the water,
    // not wherever the 4WD was last)
    this.seaSafe = { x: this.safe.x, z: this.safe.z, yaw: this.safe.yaw };
  }

  // on foot at the parked 4WD: in you get (the boat waits where you left it)
  intoRig() {
    const tr = this.trailer, pk = this.parked;
    if (!pk) return;
    // (the walker is done with: buildSki tidies it away)
    this.parkBoat();
    pk.group.removeFromParent();
    pk.model.dispose();
    this.parked = null;
    this.skiIndex = SKIS.indexOf(pk.spec);
    this.spec = this.tuned(pk.spec);
    this.buildSki();
    this.craftSwapped = false;
    this.mooring.clear(true);
    this.phys.reset(pk.x, pk.z, pk.yaw);
    this.safe.x = pk.x;
    this.safe.z = pk.z;
    this.safe.yaw = pk.yaw;
    if (tr) tr.hitched = true;
    this._tow = null;
    for (let i = 0; i < 60; i++) this.phys.step(FIXED);
    this.syncSki();
    this.syncSkiHud();
    this.refreshMenu();
    this.snapCamera();
    const word = this.parkedBoat && !this.parkedBoat.spec.boat ? 'ski' : 'boat';
    this.showHint(this.rigInBay(pk.x, pk.z, pk.yaw) ? `<b>IN THE 4WD</b>. Your ${word} waits where you left it: press <kbd>Tab</kbd> to jump back to it.` : `<b>IN THE 4WD</b>. Park it anywhere in the <b>car park</b>, then press <kbd>Tab</kbd> to jump back to your ${word}.`, 5);
  }

  // on foot at your boat: in you get (the 4WD stays where it is). towed: the
  // 4WD has been towed away, so it doesn't stay anywhere (and you stay on foot)
  intoBoat(o = {}) {
    const pb = this.parkedBoat;
    if (!pb) return;
    const tr = this.trailer, p = this.phys;
    const keep = o.towed ? this.walker : null;
    if (keep) this.walker = null;
    if (o.towed) {
      if (tr) {
        tr.group.removeFromParent();
        tr.dispose();
        this.trailer = null;
      }
      p.tow = null;
      this._tow = null;
    } else this.parkRig();
    pb.group.removeFromParent();
    pb.model.dispose();
    this.parkedBoat = null;
    this.skiIndex = SKIS.indexOf(pb.spec);
    this.spec = this.tuned(pb.spec);
    this.buildSki();
    this.craftSwapped = false;
    this.mooring.clear(true);
    this.phys.reset(pb.x, pb.z, pb.yaw);
    for (let i = 0; i < 20; i++) this.phys.step(FIXED);
    // a wipeout or a reset puts you back on this craft out on the water
    // (here, if it's deep enough; else where you last rode it)
    const ss = this.world.depthAt(pb.x, pb.z) > 4 ? { x: pb.x, z: pb.z, yaw: pb.yaw } : this.seaSafe || SPAWN;
    this.safe.x = ss.x;
    this.safe.z = ss.z;
    this.safe.yaw = ss.yaw;
    this.safe.t = 0;
    // (it loads straight back on if you take it to the trailer)
    this.leftTrailer = true;
    this.loadHint = false;
    if (keep) {
      this.walker = keep;
      if (this.rider) this.rider.group.visible = false;
    }
    this.syncSki();
    this.syncSkiHud();
    this.refreshMenu();
    this.syncFootBtn();
    if (!keep) this.snapCamera();
  }

  // Tab: jump between your 4WD and your ski or boat (no walking). What it
  // would do now: 'rig' (to the parked 4WD), 'boat' (to the parked ski or
  // boat), 'fetch' (no 4WD here yet: yours, from the car park) or nothing
  swapTarget() {
    if (!MAP.coast || this.state !== 'ride' || this.wipe.on || this.carPreview) return '';
    if ((this.photo && this.photo.on) || this.race.state === 'run' || this.race.state === 'grid' || this.drag.busy) return '';
    if (this.parked) return 'rig';
    if (this.parkedBoat) return 'boat';
    if (!this.isCar && this.myCar()) return 'fetch';
    return '';
  }

  // the 4WD you drive to the ramp: the one you drove last, else your first
  myCar() {
    const owned = (s) => s && s.car && !isBike(s) && (!s.admin || this.career.isAdmin) && this.career.owns(s.id);
    const last = SKIS.find((s) => s.id === store.get('car-id', ''));
    if (owned(last)) return last;
    for (const i of this.order) if (owned(SKIS[i])) return SKIS[i];
    return null;
  }

  swapLabel() {
    const t = this.swapTarget();
    if (t === 'rig' || t === 'fetch') return 'TO 4WD';
    if (t === 'boat') return 'TO ' + this.craftWordOf(this.parkedBoat.spec).toUpperCase();
    return '';
  }

  swapCraft() {
    const t = this.swapTarget();
    if (!t) return this.showHint(MAP.coast && !this.isCar ? 'Buy a 4WD in the garage and <kbd>Tab</kbd> jumps you between it and your ' + this.craftWord() + '.' : 'Nothing to jump to: launch a boat off the trailer first.', 2.4);
    if (!this.walker && this.phys.tele.speed > 6) return this.showHint('Slow down first, then press <kbd>Tab</kbd>.', 1.6);
    const wasWalking = !!this.walker;
    if (t === 'rig') this.intoRig();
    else if (t === 'boat') {
      this.intoBoat();
      this.showHint(`Back on your ${this.craftWord()}. <kbd>Tab</kbd> jumps you to your 4WD.`, 2.6);
    } else this.fetchCar(this.myCar());
    if (wasWalking && this.walker) this.endWalk();
    this.cam.userYaw = this.cam.userPitch = 0;
    this.snapCamera();
    this.audio.splash && this.audio.splash(0.15);
  }

  // on a ski with no 4WD at the coast yet: yours comes out of the car park,
  // an empty trailer behind it, and the ski waits where you left it
  fetchCar(car) {
    if (!car) return;
    const boat = SKIS[this.skiIndex];
    this.parkBoat();
    this.skiIndex = SKIS.indexOf(car);
    this.spec = this.tuned(car);
    this.buildSki();
    this.craftSwapped = false;
    this.mooring.clear(true);
    // a trailer bay (nose in, to the north), the trailer behind
    const bays = MAP.coast.bays || TRAILER_BAYS;
    const b = bays[Math.floor(Math.random() * bays.length)];
    const x = b.x, z = b.z - b.l / 2 + 3.2, yaw = Math.PI / 2;
    this.phys.reset(x, z, yaw);
    // (not at the range: nobody tows a trailer up a rock crawl)
    if (canTrailer(boat) && !MAP.coast.range) {
      // (a new trailer clears anything parked: keep the ski)
      const pb = this.parkedBoat;
      this.parkedBoat = null;
      this.makeTrailer(boat);
      this.parkedBoat = pb;
      this.trailer.setBoat(null);
      this.leftTrailer = true;
      this.loadHint = false;
    }
    for (let i = 0; i < 60; i++) this.phys.step(FIXED);
    this.replaceTrailer();
    this.safe.x = x;
    this.safe.z = z;
    this.safe.yaw = yaw;
    this.safe.t = 0;
    this.rigT = RIG_LIMIT;
    this.syncSki();
    this.syncSkiHud();
    this.refreshMenu();
    const word = this.craftWordOf(boat);
    this.showHint(`<b>IN YOUR 4WD</b> in the car park. Your ${word} waits where you left it: <kbd>Tab</kbd> takes you back to it.` + (this.trailer ? ' Its trailer is hooked on, to load it at the ramp.' : ''), 5);
  }

  // the parked boat rides the water (or sits on the sand)
  updateParkedBoat() {
    const pb = this.parkedBoat;
    if (!pb || !pb.afloat) return;
    pb.group.position.y = this.world.carWater(pb.x, pb.z, this.phys.time) + pb.dy;
  }

  // is a rig (4WD at x, z facing yaw, and its trailer) parked in the car
  // park? Anywhere in it will do, any way round
  rigInBay(x, z, yaw) {
    if (!MAP.coast) return 0;
    const tr = this.trailer, cp = MAP.coast.park || CAR_PARK;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const inP = (px, pz) => Math.abs(px - cp.x) < cp.w / 2 - 0.3 && Math.abs(pz - cp.z) < cp.d / 2 - 0.3;
    if (!inP(x, z) || !inP(x + fx * 2.3, z + fz * 2.3) || !inP(x - fx * 2.3, z - fz * 2.3)) return 0;
    if (tr && tr.hitched && !inP(tr.ax, tr.az)) return 0;
    return 1;
  }

  // the ramp's rule: a rig left outside the car park while its boat is out
  // (you're in the boat, or walking from the 4WD to it) gets towed
  updateRig(dt) {
    const tr = this.trailer, p = this.phys;
    // (the clock holds while you're in the menu: it doesn't start again)
    if (this.state !== 'ride') return this.rigChip(null);
    let r = null;
    if (MAP.coast && tr && tr.hitched) {
      if (this.parked) r = this.parked;
      else if (this.isCar && this.walker && this.parkedBoat) r = { x: p.px, z: p.pz, yaw: p.yaw };
    }
    if (!r) {
      this.rigT = RIG_LIMIT;
      this.rigBay = 0;
      return this.rigChip(null);
    }
    const bay = this.rigInBay(r.x, r.z, r.yaw);
    if (bay) {
      if (!this.rigBay) this.showHint(`<b>PARKED</b> in the car park. It's safe there for as long as you're out on the water${this.parkedBoat ? ': press <kbd>Tab</kbd> to jump back to your ' + this.craftWordOf(this.parkedBoat.spec) : ''}.`, 3.5);
      this.rigBay = bay;
      this.rigT = RIG_LIMIT;
      return this.rigChip(null);
    }
    this.rigBay = 0;
    const t0 = this.rigT;
    this.rigT -= dt;
    for (const at of [60, 30, 10]) if (t0 > at && this.rigT <= at) this.showHint(`Your 4WD and trailer get towed in <b>${at} s</b>. Park them anywhere in the car park${this.parked ? ' (<kbd>Tab</kbd> jumps you into the 4WD)' : ''}.`, 3.5);
    if (this.rigT <= 0) {
      this._towDue = true;
      return this.rigChip(0);
    }
    this.rigChip(this.rigT);
  }

  rigChip(t) {
    const el = $('rigChip');
    if (!el) return;
    if (t == null) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    if (el.hidden) el.hidden = false;
    const s = Math.max(0, Math.ceil(t));
    const txt = `<small>RIG UNATTENDED</small><b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b><small>car park or towed</small>`;
    if (el._t !== txt) {
      el._t = txt;
      el.innerHTML = txt;
    }
    el.classList.toggle('warn', t < 30);
  }

  // time's up: the tow truck takes the 4WD and the trailer away
  towRig() {
    this._towDue = false;
    if (this.state !== 'ride' || !this.trailer) return;
    const name = (this.parked ? this.parked.spec : SKIS[this.skiIndex]).name;
    if (this.parked) {
      const tr = this.trailer;
      if (tr) {
        tr.group.removeFromParent();
        tr.dispose();
        this.trailer = null;
      }
      this.parked.group.removeFromParent();
      this.parked.model.dispose();
      this.parked = null;
      this._tow = null;
    } else if (this.isCar && this.walker && this.parkedBoat) this.intoBoat({ towed: true });
    this.rigT = RIG_LIMIT;
    this.rigBay = 0;
    this.rigChip(null);
    this.banner('TOWED', 2.2);
    this.showHint(`<b>TOWED</b>. Your ${name} and its trailer were left outside the car park. Pick the 4WD in the garage to bring it back.`, 7);
  }

  // back on the trailer: you are in the 4WD again, where you left it
  loadBoat() {
    const tr = this.trailer, pk = this.parked;
    const boat = SKIS[this.skiIndex];
    tr.setBoat(boat, boat.colorways[this.cwIndex[boat.id] || 0]);
    pk.group.removeFromParent();
    pk.model.dispose();
    this.parked = null;
    this.skiIndex = SKIS.indexOf(pk.spec);
    this.spec = this.tuned(pk.spec);
    this.buildSki();
    this.craftSwapped = false;
    this.mooring.clear(true);
    this.phys.reset(pk.x, pk.z, pk.yaw);
    this.safe.x = pk.x;
    this.safe.z = pk.z;
    this.safe.yaw = pk.yaw;
    tr.hitched = true;
    this._tow = null;
    for (let i = 0; i < 60; i++) this.phys.step(FIXED);
    this.syncSki();
    this.syncSkiHud();
    this.refreshMenu();
    this.snapCamera();
    this.audio.slap && this.audio.slap(0.3);
    this.showHint('<b>LOADED</b>. Ease it up the ramp: a boat full of water is heavy.', 3);
  }

  // the trailer pulling on the tow ball (CarPhysics reads it every step)
  towLoad() {
    const tr = this.trailer;
    if (!tr || !tr.hitched || !this.isCar) return null;
    const t = this._tow || (this._tow = {});
    const h = this.spec.car.hitch || [-2.8, -0.35];
    // in the water the boat floats and the trailer weighs less
    const wet = clamp(tr.bunkDepth(this.trailerWater()) / (tr.D.floatAt + 0.3), 0, 1);
    t.m = tr.D.mass * (1 - 0.4 * wet) + (tr.spec ? tr.spec.mass * (1 - wet) : 0);
    t.x = h[0];
    t.y = h[1];
    t.tfx = Math.cos(tr.yaw);
    t.tfz = -Math.sin(tr.yaw);
    t.slope = clamp((this.world.groundAt(tr.H.x, tr.H.z) - this.world.groundAt(tr.ax, tr.az)) / tr.D.Lt, -0.6, 0.6);
    t.rr = 0.02 + 0.1 * wet;
    return t;
  }

  // the trailer follows the ball (on the 4WD, or the parked one)
  // driving onto the rock crawl or Red Gully: say what it wants (once each
  // time you go on, and only if you're not set up for it)
  updateCrawlHint() {
    // trying for a burnout in 4WD: tell them how
    if (this.isCar && this.phys.burnTry && !this.burnHinted) {
      this.burnHinted = true;
      this.showHint('<b>BURNOUT</b>: switch to 2WD (<kbd>C</kbd>), then hold the gas and the brake together.', 4);
    }
    const land = this.coastScene && this.isCar ? this.coastScene.land : null;
    if (!land) return;
    const p = this.phys;
    const q = land.nearestTrack(p.px, p.pz, 4, this._cq || (this._cq = {}));
    const hard = q && q.d < q.w + 1 && (q.t.crawl || (q.t.climb && q.t.climb.ledges)) ? q.t : null;
    if (hard && hard !== this.onHard) {
      const C = this.spec.car, locks = locksOf(C);
      const ready = (!C.low || p.low) && p.lock === locks.length - 1;
      const name = hard.crawl ? 'ROCK CRAWL' : 'RED GULLY';
      if (!ready) this.showHint(`<b>${name}</b>: ${C.low ? 'low range (<kbd>Z</kbd>), ' : ''}every diff locked (<kbd>X</kbd>${p.awd ? '' : ', 4WD on <kbd>C</kbd>'}). Then crawl: a little throttle, one wheel at a time, pick your line over the rocks.`, 5);
      else this.showHint(`<b>${name}</b>: you're set. Easy on the throttle and pick your line.`, 3);
    }
    this.onHard = hard;
  }

  updateTrailer(dt) {
    const tr = this.trailer;
    if (!tr) return;
    const pk = this.parked;
    const H = tr.hitched ? (this.isCar ? this.hitchPoint(this._hv) : pk ? pk.H : null) : null;
    tr.update(dt, H, this.isCar ? this.phys.yaw : pk ? pk.yaw : tr.yaw, this.groundFn);
    if (this.state !== 'ride') return;
    // a word when the boat floats, or when you come back to the trailer
    const fl = this.isCar && tr.hitched && !!tr.spec && tr.floats(this.trailerWater());
    // (in 4WD School the card says what to do next)
    if (fl && !this.floatHint && !(this.school && this.school.trailerOut)) this.showHint('<b>FLOATING</b>: stop (<kbd>Space</kbd> holds it) and press <kbd>Tab</kbd> to launch the ' + tr.spec.name + '.', 3);
    this.floatHint = fl;
    let near = false;
    if (!this.isCar && pk && !tr.spec) {
      const p = this.phys;
      const at = tr.toWorld(tr.D.boatX, 0, 0, this._hv);
      const d = Math.hypot(p.px - at.x, p.pz - at.z);
      near = d < 14;
      if (d > 9) this.leftTrailer = true;
    }
    if (near && !this.loadHint) this.showHint('Your trailer. Line up with it, nose first and slow, and press <kbd>Tab</kbd> to load.', 3);
    this.loadHint = near;
  }

  // a hitched trailer goes back on the ball after the 4WD is moved
  replaceTrailer() {
    const tr = this.trailer;
    if (!tr || !tr.hitched || !this.isCar) return;
    this._tow = null;
    tr.place(this.hitchPoint(this._hv), this.phys.yaw, this.groundFn);
  }

  // what others online see of your 4WD parked at the ramp
  parkedLook() {
    const pk = this.parked;
    const g = pk.group;
    const r = (v, n = 2) => +v.toFixed(n);
    return [pk.spec.id, pk.cwI, r(g.position.x), r(g.position.y), r(g.position.z), r(g.quaternion.x, 4), r(g.quaternion.y, 4), r(g.quaternion.z, 4), r(g.quaternion.w, 4), pk.lift, pk.tyre];
  }

  // what others online see of the boat you left on the water
  parkedBoatLook() {
    const pb = this.parkedBoat;
    const g = pb.group;
    const r = (v, n = 2) => +v.toFixed(n);
    return [pb.spec.id, pb.cwI, r(g.position.x), r(g.position.y), r(g.position.z), r(g.quaternion.x, 4), r(g.quaternion.y, 4), r(g.quaternion.z, 4), r(g.quaternion.w, 4)];
  }

  // a boat with two or three engines throws a rooster tail off each one
  setJets(spec) {
    const n = spec.boat ? Math.max(1, spec.drives || 1) : 1;
    this.extraJets = this.extraJets || [];
    while (this.extraJets.length < n - 1) {
      const j = new JetStream(this.spray.uniforms, { thick: 2.7, bold: 1.9, draw: false });
      this.scene.add(j.mesh);
      this.extraJets.push(j);
    }
    this.extraJets.forEach((j, i) => {
      j.mesh.visible = i < n - 1;
      j.clear();
      j.setTint(null);
    });
    if (n > 1) {
      this.effects.jets = [this.effects.jet, ...this.extraJets.slice(0, n - 1)];
      this.effects.jetOffsets = this.model.offsets;
    } else {
      this.effects.jets = null;
      this.effects.jetOffsets = null;
    }
    // (a prop boat's spray comes off the props on its model)
    this.effects.props = (spec.boat && this.model.props) || null;
  }

  applyEnv() {
    this.skiGroup.traverse((o) => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = this.sky.time.ambient * 1.05;
    });
  }

  // a ski with whatever TRIM-X kit you have fitted to it
  tuned(spec) {
    const s = tunedSpec(spec, this.career.trimx(spec));
    return spec.car && !isBike(spec) ? applyTune(s, this.tuneOf(spec)) : s;
  }

  // ------------------------------------------------ 4WD tuning (per car)
  tuneOf(spec) {
    let t = null;
    try {
      t = JSON.parse(store.get('tune:' + spec.id, 'null'));
    } catch {
      t = null;
    }
    return cleanTune(spec, t);
  }

  saveTune(spec, t) {
    store.set('tune:' + spec.id, JSON.stringify(cleanTune(spec, t)));
  }

  tuneText(spec, t) {
    if (isStock(spec, t)) return 'Stock' + (t.manual ? ' · manual' : '');
    const r = tuneRange(spec);
    const bits = [];
    if (t.lift) bits.push((t.lift > 0 ? '+' : '') + t.lift + ' in');
    if (t.tyre !== r.stockTyre) bits.push(t.tyre + 's');
    if (t.psi !== r.stockPsi) bits.push(t.psi + ' psi');
    if (Math.abs(t.soft - 0.5) > 0.01) bits.push(t.soft > 0.5 ? 'soft' : 'stiff');
    if (t.manual) bits.push('manual');
    return bits.join(' · ') || 'Stock';
  }

  openTune(on) {
    $('tunePanel').hidden = !on;
    $('tuneRow').hidden = on;
    if (MAP.coast) $('towRow').hidden = on;
    if (on) this.syncTuneUi();
  }

  // the sliders, read from the saved tune; `what` picks the tip to show
  syncTuneUi(what) {
    const base = SKIS[this.skiIndex];
    if (!base.car) return;
    const r = tuneRange(base);
    const t = this.tuneOf(base);
    const setR = (id, [a, b], v) => {
      const el = $(id);
      el.min = a;
      el.max = b;
      if (+el.value !== v) el.value = v;
    };
    setR('tuLift', r.lift, t.lift);
    setR('tuTyre', r.tyre, t.tyre);
    setR('tuPsi', r.psi, t.psi);
    if (+$('tuSoft').value !== Math.round(t.soft * 100)) $('tuSoft').value = Math.round(t.soft * 100);
    $('tuLiftV').textContent = t.lift === 0 ? 'Stock' : (t.lift > 0 ? '+' : '') + t.lift + ' in (' + Math.round(t.lift * 25.4) + ' mm)';
    $('tuSoftV').textContent = Math.abs(t.soft - 0.5) < 0.01 ? 'Stock' : t.soft > 0.5 ? 'Soft ' + Math.round((t.soft - 0.5) * 20) : 'Stiff ' + Math.round((0.5 - t.soft) * 20);
    $('tuTyreV').textContent = t.tyre + ' in' + (t.tyre === r.stockTyre ? ' (stock)' : '');
    $('tuPsiV').textContent = t.psi + ' psi' + (t.psi === r.stockPsi ? ' (road)' : '');
    for (const b of $('tuBox').children) b.setAttribute('aria-pressed', (b.dataset.v === 'manual') === t.manual ? 'true' : 'false');
    const tips = {
      lift: t.lift > 0 ? 'Lifted: more clearance over rocks and deeper water before the engine drowns, but it leans more and rolls over sooner.' : t.lift < 0 ? 'Lowered: steadier on the road and in fast corners, but it scrapes on rocks and ledges.' : 'Stock ride height.',
      soft: t.soft > 0.55 ? 'Soft springs: the axles flex over rough ground and keep the tyres down, but it wallows and leans in corners.' : t.soft < 0.45 ? 'Stiff springs: flat and sharp in corners, but it skips over bumps and lifts wheels on the rocks.' : 'Stock springs.',
      tyre: t.tyre > r.stockTyre ? 'Bigger tyres: they roll over ledges and ruts and lift the body, but take longer to spin up and make the gearing taller.' : t.tyre < r.stockTyre ? 'Smaller tyres: quicker off the line, but less clearance and they drop into holes.' : 'Stock tyres.',
      psi: t.psi <= 20 ? 'Aired down: the tyres spread out and float over soft sand and grip rocks, but they drag on hard tracks. Air back up for the road.' : t.psi >= 38 ? 'Pumped up: rolls easily on hard tracks, but digs in and bogs on soft sand.' : 'Road pressure. Let them down to about 16 psi for the soft sand.',
      box: t.manual ? 'Manual: change gear yourself with E (up) and Q (down).' : 'Automatic: it changes gear for you. Press E or Q while driving to take over.',
    };
    $('tuNote').textContent = tips[what] || (isStock(base, t) ? 'Everything stock. Try airing down for the beach, or a lift and bigger tyres for the rocks.' : tips.psi);
  }

  // ---- for 4WD School (tutorial.js)
  // the tyre pressures this 4WD can run
  psiRange() {
    const b = SKIS[this.skiIndex];
    return b.car && !isBike(b) ? tuneRange(b) : null;
  }

  // let air out or pump it up, as you drive (kept, like the Tuning page)
  airTo(psi) {
    const b = SKIS[this.skiIndex];
    if (!b.car || isBike(b) || !this.isCar) return 0;
    const r = tuneRange(b);
    psi = clamp(Math.round(psi), r.psi[0], r.psi[1]);
    this.saveTune(b, { ...this.tuneOf(b), psi });
    this.spec = this.tuned(b);
    this.phys.setSpec(this.spec);
    if (!$('tunePanel').hidden) this.syncTuneUi('psi');
    return psi;
  }

  carSpot0() {
    const s = MAP.carSpots ? MAP.carSpots[0] : SPAWN;
    return { x: s.x, z: s.z, yaw: s.yaw };
  }

  storeGet(k, d) {
    return store.get(k, d);
  }

  storeSet(k, v) {
    store.set(k, v);
  }

  // the garage's school button: 4WD School for a 4WD, Surf School for a ski or
  // a boat. It says where you're up to
  schoolChanged() {
    const b = $('btnSchool');
    if (!b) return;
    const s = SKIS[this.skiIndex];
    const bike = isBike(s);
    const show = this.career.owns(s.id);
    if (b.hidden === show) b.hidden = !show;
    if (!show) return;
    // (on the range the 4WDs' school is Track School)
    const surf = !s.car, trk = !surf && !bike && !!(MAP.coast && MAP.coast.range);
    const name = bike ? 'BIKE SCHOOL' : surf ? 'SURF SCHOOL' : trk ? 'TRACK SCHOOL' : '4WD SCHOOL';
    const li = bike ? (store.get('bs-at', '') ? savedBikeLesson(this) : 0) : surf ? savedSurfLesson(this) : trk ? savedTrackLesson(this) : savedLesson(this);
    const done = bike ? bikeSchoolDone(this) : this.career.done(surf ? SURF_SCHOOL_ID : trk ? TRACK_SCHOOL_ID : SCHOOL_ID);
    // (Bike School finished with lessons skipped: it still has its pay to give)
    const owes = bike ? bikeSchoolOwes(this) : 0;
    const txt = name + (li > 0 ? ' · LESSON ' + (li + 1) : done ? (owes ? ' · ' + money(owes) : ' ✓') : '');
    if (b.textContent !== txt) b.textContent = txt;
    b.classList.toggle('surf', surf);
    b.title = bike ? 'Bike School: 7 short lessons at the jump park, from the brakes to a backflip' + (owes ? '. Pass all seven and it pays ' + money(owes) + ', once' : '') : surf ? 'Surf School: 6 short lessons, from paddling out to a barrel and your first air' : trk ? 'Track School: 4 short lessons on low range, lockers, track runs, rock and soft sand' : '4WD School: 9 short lessons on the garage, trailers and driving a 4WD off road';
    b.classList.toggle('new', !done && li === 0);
  }

  // start (or pick up) 4WD School: on the coast in this 4WD
  openSchool() {
    if (this.carPreview || !this.school) {
      if (this.career.owns(this.spec.id)) {
        store.set('ski-id', this.spec.id);
        store.set('car-id', this.spec.id);
      }
      store.set('tut4-go', '1');
      return this.switchMap('coast');
    }
    if (this.school.on) return this.state === 'ride' ? null : this.ride();
    this.schoolPending = true;
    this.rideClick();
  }

  // Trick School again (Controls): from its first lesson, at Palm Bay
  replayFirstRide() {
    $('help').hidden = true;
    const F = this.firstRide;
    if (!F.here) {
      store.set('ts-go', '1');
      return this.switchMap(SCHOOL_MAP);
    }
    if (this.state === 'ride' && !this.isCar) {
      F.pause();
      F.force = true;
      return F.onRide();
    }
    if (this.spec.car || !this.career.owns(this.spec.id)) this.selectSki(Math.max(0, this.skiIndexOf(START_SKI)));
    if (this.carPreview || this.spec.car) return;
    F.force = true;
    this.rideClick();
  }

  // A craft lent for a while (Trick School): yours to ride, not to keep. It
  // is never saved as your ski, earns no mastery, and goes back with unlend().
  lend(id) {
    const i = this.skiIndexOf(id);
    if (i < 0) return;
    if (!this.lentId) this.ownIndex = this.skiIndex;
    this.lentId = id;
    this.selectSki(i);
    if (this.state === 'ride') {
      this.syncSkiHud();
      this.refreshHudProg();
    }
  }

  unlend() {
    if (!this.lentId) return;
    this.lentId = null;
    const i = this.ownIndex;
    const mine = i >= 0 && SKIS[i] && this.career.owns(SKIS[i].id) ? i : this.skiIndexOf(START_SKI);
    this.selectSki(mine);
    if (this.state === 'ride') {
      this.syncSkiHud();
      this.refreshHudProg();
    }
  }

  // start (or pick up) Bike School: at the jump park on the coast, on a dirt
  // bike of your own. again (Controls): from its first lesson
  openBikeSchool(again) {
    const B = this.bikeSchool;
    $('help').hidden = true;
    // (on something else, or looking at a bike you don't own: your first bike)
    let s = SKIS[this.skiIndex];
    if (!isBike(s) || !this.career.owns(s.id)) {
      const i = SKIS.findIndex((x) => isBike(x) && this.career.owns(x.id));
      if (i < 0) return this.state === 'ride' ? this.showHint('Bike School needs a dirt bike. They are in the garage, under 4WDs and bikes.', 5) : this.toast('BIKE SCHOOL', 'It needs a dirt bike of your own: the cheapest is in the garage.');
      if (this.state === 'ride' && B.here && !this.isBike) return this.showHint('Bike School is ridden on a dirt bike: pick yours in the garage, then press BIKE SCHOOL.', 6);
      if (this.state === 'menu') this.selectSki(i);
      s = SKIS[i];
    }
    B.again = !!again;
    if (!B.here || this.carPreview) {
      store.set('ski-id', s.id);
      store.set('bs-go', '1');
      return this.switchMap('coast');
    }
    if (this.state === 'ride') {
      B.pause();
      B.force = true;
      return B.onRide();
    }
    B.force = true;
    this.rideClick();
  }

  // start (or pick up) Surf School: at Breaker Beach, off your ski or boat
  openSurfSchool() {
    const s = this.surfSchool;
    if (s.on) return;
    $('help').hidden = true;
    // (in a 4WD, on a bike, or looking at something you don't own: a ski)
    const b = SKIS[this.skiIndex];
    if (b.car || !this.career.owns(b.id)) {
      const i = SKIS.findIndex((x) => !x.car && this.career.owns(x.id));
      if (this.state === 'menu') this.selectSki(i);
      store.set('ski-id', SKIS[i].id);
    } else store.set('ski-id', b.id);
    if (!s.here) {
      store.set('sfs-go', '1');
      return this.switchMap(SURF_SCHOOL_MAP);
    }
    if (this.state === 'ride') return s.start();
    s.want = true;
    this.rideClick();
  }

  setTune(patch, what) {
    const base = SKIS[this.skiIndex];
    if (!base.car) return;
    this.saveTune(base, { ...this.tuneOf(base), ...patch });
    this.syncTuneUi(what);
    if ('manual' in patch) {
      if (this.phys instanceof CarPhysics) this.phys.manual = !!patch.manual;
      if (this.spec.tune) this.spec.tune.manual = !!patch.manual;
      if (Object.keys(patch).length === 1) return this.refreshMenu();
    }
    // rebuild the car with it (a few times a second at most while dragging)
    if (this.retuneT) return;
    this.retuneT = setTimeout(() => {
      this.retuneT = 0;
      const p = this.phys;
      this.spec = this.tuned(SKIS[this.skiIndex]);
      this.buildSki();
      if (this.isCar) this.resetAt(p.px, p.pz, p.yaw);
      this.refreshMenu();
    }, 120);
  }

  // put the craft down here, or (a ship too big for these shallows) in the
  // nearest water deep and wide enough for it
  resetAt(x, z, yaw) {
    if (this.mooring) this.mooring.clear(true);
    const sp = this.spec;
    if (sp && sp.L > 40) {
      const need = 9, L = sp.L * 0.55;
      const hx = Math.cos(yaw), hz = -Math.sin(yaw);
      const ok = (cx, cz) => [[0, 0], [L, 0], [-L, 0], [0, sp.B], [0, -sp.B]].every(([a, b]) => this.world.depthAt(cx + hx * a - hz * b, cz + hz * a + hx * b) > need);
      if (!ok(x, z)) {
        search: for (let r = 30; r < 2000; r += 30) {
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
            if (ok(cx, cz)) {
              x = cx;
              z = cz;
              break search;
            }
          }
        }
      }
    }
    this.phys.reset(x, z, yaw);
    this.replaceTrailer();
    if (this.coastScene) this.coastScene.warmNear(x, z);
  }

  selectSki(i) {
    // (a new craft: the trailer and anything parked go)
    this.dropTrailer();
    this.skiIndex = (i + SKIS.length) % SKIS.length;
    $('tunePanel').hidden = true;
    const big = this.spec && this.spec.L > 40;
    this.spec = this.tuned(SKIS[this.skiIndex]);
    if (this.career.owns(this.spec.id)) store.set('ski-id', this.spec.id);
    if (this.spec.car && !isBike(this.spec) && this.career.owns(this.spec.id)) store.set('car-id', this.spec.id);
    this.buildSki();
    if (this.craftSwapped) {
      // from the water to the land (or back): start again at this craft's spot
      this.craftSwapped = false;
      this.placeAtStart();
    } else if (this.spec.L > 40 || big) this.resetAt(this.phys.px, this.phys.pz, this.phys.yaw);
    this.phys.trim = 0;
    this.refreshMenu();
  }

  // is this craft in your garage list? (the admin's own need the code, and a
  // retired craft is only there for whoever already has one)
  inGarage(s) {
    return (!s.admin || this.career.isAdmin) && (!s.retired || this.career.owns(s.id));
  }

  // A school that owns the ride (4WD School, or Trick School and its lent
  // craft): races, jobs and teleports wait until it is over.
  get schooling() {
    return !!(this.school && this.school.on) || !!(this.firstRide && this.firstRide.on) || !!(this.bikeSchool && this.bikeSchool.on);
  }

  // step through the garage in price order
  stepSki(d) {
    const order = this.order.filter((i) => this.inGarage(SKIS[i]));
    const k = Math.max(0, order.indexOf(this.skiIndex));
    this.selectSki(order[(k + d + order.length) % order.length]);
  }

  buySki() {
    const spec = SKIS[this.skiIndex];
    const r = this.career.buy(spec);
    if (r === 'poor') return this.toast('NOT YET', 'You need ' + money(spec.price - this.career.cash) + ' more for the ' + spec.name, 0);
    if (r !== 'ok') return;
    step('buy');
    store.set('ski-id', spec.id);
    this.audio.cash?.();
    this.toast('NEW SKI', spec.name + ' is yours!', 0);
    this.missionEvent('owned', this.career.data.owned.length);
    this.refreshMenu();
  }

  buyTrimx() {
    const base = SKIS[this.skiIndex];
    const cur = this.career.trimx(base);
    const next = TRIMX[cur + 1];
    const r = this.career.buyTrimx(base);
    if (r === 'poor') return this.toast('NOT YET', 'You need ' + money(next.price - this.career.cash) + ' more for ' + next.name, 0);
    if (r !== 'ok') return;
    this.spec = this.tuned(base);
    this.buildSki();
    this.toast('FITTED', TRIMX[cur + 1].name + ' on the ' + base.name, 0);
    this.missionEvent('trimx', 1);
    this.refreshMenu();
  }

  // ------------------------------------------------------------- money
  // Storm Coast's danger pay doubles up everything except missions
  mapMult() {
    return (MAP.bonus.id === 'all' ? 1.5 : 1) * this.starMult();
  }

  // every prestige star: +10% cash for good
  starMult() {
    return 1 + this.career.data.pr * PRESTIGE_BONUS;
  }

  // a trick's points turn into cash (with the map's bonus where it applies)
  earnTrick(pts, kind, info = {}) {
    if (kind === 'note' || !(pts > 0)) return null;
    const b = MAP.bonus.id;
    let mult = 1;
    if ((b === 'ramp' && info.ramp) || (b === 'wave' && info.wave) || (b === 'flat' && (info.water || info.flat)) || (b === 'drop' && info.air) || (b === 'wake' && info.wake) || (b === 'land' && info.bike && info.air && !MAP.coast.range)) mult = 2; // (bike air pays double on the Turquoise Coast, where the jump park is; the range's bonus is its tracks)
    else if (b === 'all') mult = 1.5;
    const cash = this.career.earn(pts * CASH_PER_POINT * mult * this.starMult() + (info.spray ? SPRAY_PAY * this.mapMult() : 0), 't');
    this.gainXp(trickXp(pts));
    // the daily challenges and this week's best trick
    this.dailyEvent('pts', pts);
    if (info.air) this.dailyEvent('air', info.air);
    if (info.ramp) this.dailyEvent('ramp', 1);
    if (info.spray) this.dailyEvent('spray', 1);
    this.weekTrick(pts);
    return { cash, mult };
  }

  missionEvent(ev, v) {
    const done = checkMissions(this.career, ev, v);
    for (const m of done) {
      this.career.earn(m.pay, 'm');
      this.toast('MISSION COMPLETE', m.text, m.pay);
      this.gainXp(Math.round(m.pay / 8));
    }
    if (ev === 'trick' || ev === 'combo') this.dailyEvent(ev, v);
  }

  // ------------------------------------------------------------- levels
  gainXp(n) {
    const C = this.career;
    for (const u of C.addXp(n)) {
      const unlocked = SHOP.flatMap((s) => s.items.filter((i) => i.lv === u.lv && C.data.pr === 0).map((i) => i.name + ' ' + s.title.toLowerCase()));
      const crate = u.lv % 5 === 0;
      if (crate) C.addCrates(1);
      this.toast('LEVEL ' + u.lv, (u.title ? 'New title: ' + u.title : 'Level up!') + (unlocked.length ? ' · Unlocked: ' + unlocked.join(', ') : '') + (crate ? ' · +1 mystery crate' : ''), u.pay);
      if (u.lv >= MAX_LEVEL) this.toast('LEVEL ' + MAX_LEVEL, 'You can PRESTIGE in the garage: a star and +10% cash for good', 0);
    }
    this.refreshLevelUi();
  }

  // ------------------------------------------------------------- mastery,
  // the trick book, challenges and crates
  masteryXp(n) {
    const spec = SKIS[this.skiIndex];
    if (!this.career.owns(spec.id)) return;
    const ups = this.career.addMastery(spec.id, n);
    for (const u of ups) {
      if (u.tier) this.tierUp(spec, u);
      else if (u.lv >= MASTERY_MAX) {
        const w = masteryWrapOf(spec.id);
        this.toast(spec.name + ' MASTERED', (w ? w.name + ' (animated wrap) unlocked · ' : '') + '+1 mystery crate · next: ' + MASTERY_TIERS[0].name, u.pay);
        this.audio.cash?.();
        if (this.career.mastered() >= 3) this.challenge('master3');
        if (w) this.showcaseSoon(w.id, { kicker: spec.name + ' MASTERED', sub: 'Its own animated wrap is yours', owned: true });
      } else {
        this.toast('MASTERY ' + u.lv + ' · ' + spec.name, u.crate ? '+1 mystery crate' : masteryWrapOf(spec.id) ? 'Keep riding it: M' + MASTERY_MAX + ' unlocks its own wrap' : 'Keep riding it: every level pays more', u.pay);
        if (this.ui && this.state === 'ride') this.banner('MASTERY ' + u.lv, 1.8);
      }
    }
    if (this.ui) this.refreshHudProg(ups.length || n >= 40 ? 'mastery' : null);
    if (this.state === 'menu') {
      this.refreshMasteryUi();
      this.refreshPlaySide();
    }
  }

  // past MASTERED: this craft has reached GOLD, DIAMOND or LEGEND
  tierUp(spec, u) {
    const w = tierWrapOf(spec.id, u.lv - MASTERY_MAX);
    // (LEGEND: the title on your name tag, for everyone to see)
    const top = u.lv === MASTERY_MAX + MASTERY_TIERS.length;
    this.toast(spec.name + ' · ' + u.tier.name, (top ? 'LEGEND title on your name tag · ' : '') + (w ? w.name + ' (wrap) unlocked · ' : '') + '+' + u.elite + (u.elite > 1 ? ' Elite crates' : ' Elite crate'), u.pay);
    this.audio.cash?.();
    if (this.ui && this.state === 'ride') this.banner(u.tier.name, 2.2);
    this.tierChallenges();
    if (this.ui) this.buildStyleShop();
    if (top) this.refreshTagUi();
    if (w && !w.admin) this.showcaseSoon(w.id, { kicker: spec.name + ' · ' + u.tier.name + ' MASTERY', sub: top ? 'Its LEGEND wrap is yours, and everyone now sees LEGEND on your name tag' : 'The ' + u.tier.name + ' edition of its wrap is yours', owned: true, color: u.tier.color });
  }

  // how many craft are LEGEND: the title on your name tag (multiplayer.js
  // sends it many times a second, so it is only counted again when a tier
  // has been claimed or another save has loaded)
  legendCount() {
    const d = this.career.data;
    if (this._lgD !== d || this._lgN !== d.chal.length) {
      this._lgD = d;
      this._lgN = d.chal.length;
      this._lg = this.career.tierCount(MASTERY_TIERS.length);
    }
    return this._lg;
  }

  tierChallenges() {
    const C = this.career;
    if (C.mastered() >= 3) this.challenge('master3');
    if (C.tierCount(1) >= 5) this.challenge('gold5');
    if (C.tierCount(3) >= 1) this.challenge('legend1');
    if (C.tierCount(3) >= 5) this.challenge('legend5');
  }

  // Tiers already ridden for: riding past MASTERED was always counted, so a
  // save from before the tiers can be most of the way up them (or all the
  // way). Claimed and paid in one go, the first time this game sees the save.
  claimTiers() {
    // (not on the copy of an account's save kept on this device while the
    // account itself is still loading: the account's own save is the one)
    if (this.accounts && this.accounts.state === 'loading') return;
    const ups = this.career.claimTiers();
    if (!ups.length) return;
    const best = {};
    let pay = 0, elite = 0;
    for (const u of ups) {
      best[u.skiId] = Math.max(best[u.skiId] || 0, u.lv - MASTERY_MAX);
      pay += u.pay;
      elite += u.elite;
    }
    const tiers = Object.values(best);
    const said = MASTERY_TIERS.map((t, i) => [t.name, tiers.filter((x) => x === i + 1).length]).filter((x) => x[1]).reverse().map((x) => x[0] + ' ×' + x[1]).join(' · ');
    this.toast('MASTERY GOES HIGHER', 'You had already ridden far enough for ' + said + ' · +' + elite + (elite > 1 ? ' Elite crates' : ' Elite crate'), pay);
    this.audio.cash?.();
    this.tierChallenges();
    if (!this.ui) return;
    this.buildStyleShop();
    this.refreshCareerUi();
    if (this.state === 'menu') {
      this.refreshMasteryUi();
      this.refreshPlaySide();
      // (the craft you are on: its new edition, shown off)
      const mine = best[SKIS[this.skiIndex].id];
      const w = mine && tierWrapOf(SKIS[this.skiIndex].id, mine);
      const t = mine && MASTERY_TIERS[mine - 1];
      if (w && !w.admin && !this.showcaseOn) setTimeout(() => this.state === 'menu' && !this.showcaseOn && this.showcase(w.id, { kicker: SKIS[this.skiIndex].name + ' · ' + t.name + ' MASTERY', sub: 'The ' + t.name + ' edition of its wrap is yours', owned: true, color: t.color }), 1400);
    } else this.refreshHudProg('mastery');
  }

  // a trick landed: mastery XP, the trick book, challenges
  progressTrick(label, pts, combo, info) {
    this.masteryXp(pts / 15);
    const G = MAP.gorge;
    let drop = false;
    if (G && info.air) {
      const s = G.st(this.phys.px, this.phys.pz, {}).s;
      drop = G.drops.some((d) => s > d.s - 6 && s < d.s + d.len + 70);
    }
    const H = MAP.harbour;
    const ctx = { drop, standup: !!this.spec.standup, canal: !!H && H.inCanal(this.phys.px, this.phys.pz) };
    if (H && info.wake && /FLIP/.test(label) && this.spec.standup) this.challenge('wakeflip');
    // the trick book
    const C = this.career;
    const hits = bookHits(MAP.id, label, info, ctx, C.data.book);
    if (hits.length && C.bookTick(hits.map((h) => h.id))) {
      const page = hits[0].page;
      C.earn(BOOK_ENTRY_PAY * hits.length, 'b');
      this.toast('TRICK BOOK', hits.map((h) => h.text).join(' · ') + ' (' + page.entries.filter((e) => C.data.book.includes(page.map + ':' + e.id)).length + '/' + page.entries.length + ')', BOOK_ENTRY_PAY * hits.length);
      if (pageDone(page, C.data.book)) {
        C.earn(BOOK_PAGE_PAY, 'b');
        C.addCrates(1);
        this.toast('PAGE COMPLETE · ' + page.title.toUpperCase(), 'Every trick on this map · +1 mystery crate', BOOK_PAGE_PAY);
      }
      if (this.state === 'menu') this.refreshBookUi();
    }
    // challenges
    if (info.air >= 5) this.challenge('air5');
    if (info.barrel >= 5) this.challenge('tube5');
    if (MAP.id === 'beach' && combo >= 8) this.challenge('beachcombo');
    if (drop && label.includes('DOUBLE ')) this.challenge('dropdouble');
  }

  challenge(id) {
    const c = CHALLENGES.find((x) => x.id === id);
    if (!c || !this.career.completeChal(id, c.crates)) return;
    this.career.earn(c.pay, 'c');
    this.gainXp(2500);
    this.toast('CHALLENGE COMPLETE', c.text + ' · +' + c.crates + ' mystery crate' + (c.crates > 1 ? 's' : ''), c.pay);
    this.audio.cash?.();
    if (this.state === 'menu') this.refreshBookUi();
  }

  // every frame you are riding: mastery, free crates, the clean-riding clock
  progressTick(dt) {
    const p = this.phys;
    const T = p.tele;
    if (T.speed > 3) {
      this.mastAcc = (this.mastAcc || 0) + dt;
      if (this.mastAcc >= 5) {
        this.masteryXp(Math.floor(this.mastAcc));
        this.mastAcc -= Math.floor(this.mastAcc);
      }
      const got = this.career.ridden(dt, CRATE_EVERY);
      if (got) {
        this.toast('MYSTERY CRATE', 'For riding ' + CRATE_EVERY / 60 + ' minutes. Open it next to RIDE in the garage', 0);
        this.refreshHudProg('crate');
      }
      // time on the water, for the challenges that ask for it (and somebody
      // still riding at midnight has ridden the new day too)
      this.rideAcc = (this.rideAcc || 0) + dt;
      if (this.rideAcc >= 15) {
        this.dailyEvent('ride', Math.floor(this.rideAcc));
        this.rideAcc -= Math.floor(this.rideAcc);
        this.checkStreak();
      }
      this.cleanT = (this.cleanT || 0) + dt;
      if (this.cleanT >= 600) this.challenge('untouchable');
    }
    const G = MAP.gorge;
    if (G) {
      if (T.speed * 3.6 >= 100) {
        const s = G.st(p.px, p.pz, {}).s;
        if (Math.abs(s - G.bridgeS) < 45) this.challenge('slot100');
      }
      if (this.race.state === 'run' && T.ground > 0.3) this.raceTouched = true;
    }
  }

  refreshLevelUi() {
    const d = this.career.data;
    const frac = d.lv >= MAX_LEVEL ? 1 : d.xp / xpFor(d.lv);
    const stars = d.pr ? '★' + d.pr + ' ' : '';
    const lbl = stars + 'LV ' + d.lv;
    if (this.ui && this.uiCache.lv !== lbl) {
      this.uiCache.lv = lbl;
      $('lvLbl').textContent = lbl;
    }
    if (this.ui) $('xpFill').style.transform = `scaleX(${frac.toFixed(3)})`;
    $('mLevel').textContent = stars + 'LV ' + d.lv + ' · ' + titleFor(d.lv);
    $('mXpFill').style.transform = `scaleX(${frac.toFixed(3)})`;
    $('mXpText').textContent = d.lv >= MAX_LEVEL ? 'Max level' : d.xp.toLocaleString() + ' / ' + xpFor(d.lv).toLocaleString() + ' XP';
    $('btnPrestige').hidden = !this.career.canPrestige();
    this.refreshTagUi();
  }

  // the pinned name tag: as everyone else sees it over your ski
  refreshTagUi() {
    const d = this.career.data;
    $('tagLv').textContent = (d.pr ? '★' + d.pr + ' ' : '') + 'LV ' + d.lv;
    const tag = d.eq.tag && this.career.hasCos('tag', d.eq.tag) ? itemOf('tag', d.eq.tag) : null;
    $('mpName').style.color = tag ? tag.color : '';
    const lg = this.legendCount();
    $('tagTitle').hidden = !lg;
    $('tagTitle').textContent = legendTitle(lg);
    if (tag && tag.fx) $('mpName').dataset.fx = tag.fx;
    else delete $('mpName').dataset.fx;
    const cr = $('tagCrown');
    cr.hidden = !this.crown;
    cr.style.fill = ['', '#ffd54a', '#d9e2e8', '#e0a36a'][this.crown || 0] || '';
  }

  // ------------------------------------------------------------- daily
  dailyEvent(ev, v) {
    const r = this.career.dailyEvent(dayNow(), ev, v, MAP.id);
    // (the season pass: riding time, each daily, all three)
    if (ev === 'ride') this.pass.event('ride', v);
    for (const c of r.done) {
      this.career.earn(c.pay, 'd');
      this.gainXp(500);
      this.toast('DAILY CHALLENGE', c.text, c.pay);
      this.pass.event('daily');
    }
    if (r.sweep) {
      this.pass.event('sweep');
      this.career.earn(SWEEP_PAY, 'd');
      this.gainXp(1500);
      this.toast('ALL 3 DAILIES DONE', 'Come back tomorrow for new ones · +1 mystery crate', SWEEP_PAY);
      this.career.addCrates(1);
      this.monthEvent('sweep', 1);
    }
    this.monthEvent(ev, v);
    if (r.done.length && this.state === 'menu') this.refreshDailyUi();
  }

  // the monthly challenge: a free wrap for all of its tasks
  monthEvent(ev, v) {
    const r = this.career.monthEvent(dayNow(), ev, v, MAP.id);
    if (!r.done.length) return;
    const m = monthFor(dayNow());
    const w = itemOf('wrap', m.wrap);
    for (const t of r.done) this.toast(m.name + ' CHALLENGE', t.text + (r.wrap ? '' : ' · done. Finish the rest for the ' + w.name + ' wrap'), 0);
    if (r.wrap) this.wonWrap(r.wrap, m.name + ' CHALLENGE DONE');
  }

  // a wrap won: on the shelf in STYLE, and shown off on what you are riding
  wonWrap(id, kicker) {
    this.audio.cash?.();
    if (this.ui) this.buildStyleShop();
    const show = () => {
      // (never in the middle of a race, a chase or a lesson, or on a 4WD)
      const busy = this.spec.car || this.walker || this.race.state === 'run' || this.race.state === 'grid' || this.drag.state !== 'idle' || this.cops.active || (this.school && this.school.on) || (this.surf && this.surf.on) || this.showcaseOn;
      if (busy) return this.toast('NEW WRAP', itemOf('wrap', id).name + ' is yours: wear it in STYLE', 0);
      this.showcase(id, { kicker, sub: 'Yours to keep · jet skis and boats', owned: true });
    };
    setTimeout(show, 1200);
  }

  refreshDailyUi() {
    const list = this.career.today(dayNow());
    const ol = $('dailyList');
    const html = list
      .map((c) => {
        const pct = Math.min(1, c.prog / c.n);
        const shown = progText(c, c.prog);
        return `<li class="${c.done ? 'done' : ''}"><span>${c.text}</span><b>${money(c.pay)}</b><i style="transform:scaleX(${pct.toFixed(3)})"></i><small>${c.done ? 'Done' : shown}</small></li>`;
      })
      .join('');
    if (ol.innerHTML !== html) ol.innerHTML = html;
    const ms = msToNextDay();
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    $('dailyInfo').textContent = 'New in ' + h + 'h ' + m + 'm';
    this.refreshStreakUi();
  }

  // the streak (five days for the Party Lights) and the monthly challenge
  refreshStreakUi() {
    const day = dayNow();
    const C = this.career;
    const set = (id, t) => {
      if ($(id).textContent !== t) $(id).textContent = t;
    };
    const s = C.streakNow(day);
    const have = C.hasCos('wrap', STREAK_WRAP);
    const lit = Math.min(STREAK_DAYS, s.n);
    set('streakInfo', s.n + (s.n === 1 ? ' day' : ' days') + ' in a row');
    [...$('streakDots').children].forEach((d, i) => {
      d.classList.toggle('on', i < lit);
      d.classList.toggle('next', i === lit && !s.today);
    });
    const go = STREAK_DAYS - s.n;
    set('streakNote', have ? 'Party Lights is yours. Keep the streak going for up to $2,500 a day' : s.atRisk ? 'You missed yesterday. Ride today and your one pause saves the streak' : s.today ? 'Ridden today. ' + go + (go === 1 ? ' more day' : ' more days') + ' for Party Lights' : 'Ride today to ' + (s.n ? 'keep it going' : 'start a streak'));
    set('streakPause', s.left ? '1 pause left: it covers one missed day, once ever' : 'Pause used: miss a day and it starts again');
    const pv = (el, id, got) => {
      const t = !got ? 'PREVIEW' : C.data.eq.wrap === id ? 'WEARING' : 'WEAR IT';
      if (el.textContent !== t) el.textContent = t;
    };
    pv($('streakPreview'), STREAK_WRAP, have);
    const M = C.month(day);
    $('monthBox').hidden = !M;
    if (!M) return;
    const w = itemOf('wrap', M.m.wrap);
    const left = M.m.to - day;
    set('monthLbl', M.m.name);
    set('monthInfo', M.have ? 'Challenge done' : 'Challenge · ' + (left > 0 ? left + (left === 1 ? ' day left' : ' days left') : 'last day'));
    set('monthName', w.name);
    set('monthNote', M.have ? 'Yours to keep. The next one starts next month' : 'Free wrap for finishing all ' + M.tasks.length + '. Gone at the end of the month');
    $('monthSwatch').style.setProperty('--sw', '#' + new THREE.Color(w.color).getHexString());
    pv($('monthPreview'), M.m.wrap, M.have);
    const html = M.tasks.map((t) => `<li class="${t.done || M.have ? 'done' : ''}"><span>${t.text}</span><small>${t.done || M.have ? 'Done' : progText(t, t.prog)}</small><i style="transform:scaleX(${(M.have ? 1 : t.prog / t.n).toFixed(3)})"></i></li>`).join('');
    if ($('monthList')._html !== html) $('monthList').innerHTML = $('monthList')._html = html;
  }

  // see a wrap you can win on your own craft, full screen (or put it on, once
  // it is yours)
  previewEarned(id) {
    if (this.career.hasCos('wrap', id)) {
      this.career.wear('wrap', id);
      this.afterStyle('wrap');
      return;
    }
    if (this.spec.car) return this.toast('ON THE WATER ONLY', 'Pick a jet ski or a boat to see it', 0);
    clearTimeout(this.previewT);
    const it = itemOf('wrap', id);
    this.showcase(id, { kicker: 'PREVIEW', sub: it.earn === 'streak' ? 'Ride ' + STREAK_DAYS + ' days in a row to win it · jet skis and boats' : 'Finish the ' + this.howEarned(it).toLowerCase().replace(/^./, (c) => c.toUpperCase()) + ' to win it · jet skis and boats' });
  }

  // how a wrap that is only won is won
  howEarned(it) {
    const m = MONTHS.find((x) => x.id === it.earn);
    return m ? m.name + ' CHALLENGE' : STREAK_DAYS + '-DAY STREAK';
  }

  // the first ride of the day keeps the streak going
  checkStreak() {
    const r = this.career.streakTick(dayNow());
    if (!r) return;
    const n = r.n;
    const pay = this.career.streakPay(n);
    this.career.earn(pay, 'd');
    const go = STREAK_DAYS - n;
    const party = this.career.hasCos('wrap', STREAK_WRAP) ? '' : go + (go === 1 ? ' more day' : ' more days') + ' in a row for the Party Lights wrap';
    if (r.paused) this.toast('STREAK SAVED · DAY ' + n, 'You missed a day, so your one pause was used', pay);
    else if (n > 1) this.toast('DAY ' + n + ' STREAK', party || 'Ride every day for a bigger bonus (up to day 10)', pay);
    else this.toast('DAY 1', (r.lost > 1 ? 'Your ' + r.lost + '-day streak ended. ' : '') + (party || 'Ride tomorrow to start a streak'), pay);
    if (r.wrap) this.wonWrap(r.wrap, n + ' DAYS IN A ROW');
    this.pass.event('streak');
  }

  // ------------------------------------------------------------- leaderboards
  // (the admin's own skis stay off the boards, so they stay fair)
  // The biggest trick of the week: on the all-maps board, and on this map's
  // own board (its best is kept in this browser, like the surfing bests, so
  // only a better one is ever sent). The server puts a trick sent for a map's
  // board on the all-maps board too; a server from before the map boards
  // only has that one.
  weekTrick(pts) {
    if (this.spec.admin) return;
    const wk = this.career.week(thisWeek());
    let here = false;
    if (this.mp.mapsMode()) {
      let mt = null;
      try {
        mt = JSON.parse(kv.getItem('trick-week') || 'null');
      } catch {
        /* start again */
      }
      if (!mt || mt.w !== wk.w || !mt.m || typeof mt.m !== 'object') mt = { w: wk.w, m: {} };
      if (pts > (mt.m[MAP.id] || 0)) {
        mt.m[MAP.id] = pts;
        here = true;
        try {
          kv.setItem('trick-week', JSON.stringify(mt));
        } catch {
          /* ignore */
        }
      }
    }
    const best = pts > wk.tricks;
    if (best) {
      wk.tricks = pts;
      this.career.save();
    }
    if (!best && !here) return;
    this.wkBest = Math.max(this.wkBest || 0, pts);
    clearTimeout(this.wkTimer);
    this.wkTimer = setTimeout(() => {
      const v = this.wkBest;
      this.wkBest = 0;
      this.boards.submit(this.mp.mapsMode() ? 'tricks-' + MAP.id : 'tricks', v, this.mp.nick);
    }, 4000);
  }

  weekRace(time) {
    if (this.spec.admin) return;
    const wk = this.career.week(thisWeek());
    const prev = wk.race[MAP.id];
    if (prev && prev <= time) return;
    wk.race[MAP.id] = time;
    this.career.save();
    this.boards.submit('race-' + MAP.id, time, this.mp.nick);
  }

  // Surfing: this week's best wave (its score out of 10) and longest barrel
  // (seconds, one you came out of). Kept in this browser, so only a better one
  // is ever sent; the server only ever takes a better one too. Which were new
  // bests for me this week: { wave, barrel }
  // (board: the surfboard it was ridden on, shown beside the score)
  weekSurf(score, barrel, board) {
    const out = { wave: false, barrel: false };
    const w = thisWeek();
    let wk = null;
    try {
      wk = JSON.parse(kv.getItem('surf-week') || 'null');
    } catch {
      /* start again */
    }
    if (!wk || wk.w !== w) wk = { w, wave: 0, barrel: 0 };
    if (possible('surf-wave', score) && score > (wk.wave || 0)) {
      wk.wave = score;
      out.wave = true;
    }
    if (possible('surf-barrel', barrel) && barrel > (wk.barrel || 0)) {
      wk.barrel = Math.round(barrel * 100) / 100;
      out.barrel = true;
    }
    if (!out.wave && !out.barrel) return out;
    try {
      kv.setItem('surf-week', JSON.stringify(wk));
    } catch {
      /* ignore */
    }
    if (out.wave) this.boards.submit('surf-wave', wk.wave, this.mp.nick, board);
    if (out.barrel) this.boards.submit('surf-barrel', wk.barrel, this.mp.nick, board);
    return out;
  }

  // the leaderboard in the menu: the best trick, this map's race lap, the MX
  // track (bikes or 4WDs, this week or all time), or surfing (the best wave
  // or the longest barrel)
  async refreshBoardUi() {
    const kind = this.boardKind || 'tricks';
    const mx = kind === 'mx';
    const surf = kind === 'surf';
    const sb = this.boardSurf || 'surf-wave';
    const cls = this.boardMx || (this.spec && this.spec.car ? mxBoard(this.spec) : 'mx-bike');
    const all = mx && !!this.boardAll;
    const board = kind === 'tricks' ? 'tricks' : mx ? cls : surf ? sb : 'race-' + MAP.id;
    const tok = (this.boardTok = (this.boardTok || 0) + 1);
    for (const b of $('boardTabs').children) b.setAttribute('aria-pressed', b.dataset.b === kind ? 'true' : 'false');
    $('boardMxRow').hidden = !mx;
    $('boardSurfRow').hidden = !surf;
    for (const b of $('boardSurfCls').children) b.setAttribute('aria-pressed', b.dataset.c === sb ? 'true' : 'false');
    for (const b of $('boardMxCls').children) b.setAttribute('aria-pressed', b.dataset.c === cls ? 'true' : 'false');
    for (const b of $('boardSpan').children) b.setAttribute('aria-pressed', (b.dataset.s === 'all') === all ? 'true' : 'false');
    $('boardLbl').textContent = all ? 'ALL TIME' : 'WEEKLY';
    const note = $('boardNote');
    if (this.accounts.state === 'off') {
      note.textContent = 'Leaderboards are on the web version of the game.';
      $('boardList').textContent = '';
      return;
    }
    const when = all ? 'Your best lap ever. Never resets.' : 'Resets every Monday.';
    note.textContent = (kind === 'race' ? mapTitle() + ' buoy race. ' : surf ? (sb === 'surf-wave' ? 'Your best single wave, scored out of 10. ' : 'The longest barrel you came out of. ') : '') + (this.accounts.state === 'in' ? (all ? when : 'Resets every Monday. Top 3 wear a crown online.') : this.accounts.state === 'cg' ? (all ? 'The fastest laps ever.' : 'The top riders this week. Resets every Monday.') : 'Sign up to get on the leaderboard. ' + when);
    const rows = await this.boards.top(board, 8000, all);
    if (tok !== this.boardTok) return;
    const fmt = (v) => (kind === 'tricks' ? Math.round(v).toLocaleString() : mx ? lapClock(v) : surf ? (sb === 'surf-wave' ? v.toFixed(2) : v.toFixed(1) + ' s') : clock(v));
    // (an MX lap says what it was ridden on, and a surfing score which
    // surfboard: a board from the surf shop is better than a free one)
    const rode = (k) => {
      const s = mx && k ? SKIS.find((x) => x.id === k) : surf && k ? SURF_DECKS.find((x) => x.id === k) : null;
      return s ? ' <small>' + (s.short || s.name).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) + '</small>' : '';
    };
    const ol = $('boardList');
    ol.innerHTML = rows.length ? rows.map((r, i) => `<li class="${r.me ? 'me' : ''}${i < 3 ? ' top' + (i + 1) : ''}"><span>${i + 1}. ${r.name}${rode(r.k)}</span><b>${fmt(r.v)}</b></li>`).join('') : `<li class="empty">${all ? 'Nobody yet. Be first!' : 'Nobody yet this week. Be first!'}</li>`;
    // a crown on the pinned tag (checked once here, then every 90 s riding)
    if (this.accounts.state === 'in' && !this.crownSeen) {
      this.crownSeen = true;
      this.checkCrown();
    }
  }

  // a crown online if I am top 3 this week (checked now and then)
  async checkCrown() {
    this.crown = await this.boards.crown(['tricks', 'race-' + MAP.id, ...(MAP.coast && MAP.coast.mx ? MX_BOARDS : []), ...(MAP.surf ? SURF_BOARDS : [])]);
    this.refreshTagUi();
  }

  // a message across the top: missions, purchases, race results
  toast(title, text, pay) {
    const q = this.toastQ || (this.toastQ = []);
    q.push({ title, text, pay });
    if (q.length === 1) this.nextToast();
  }

  nextToast() {
    const q = this.toastQ;
    const el = $('toast');
    if (!q.length) {
      el.classList.remove('show');
      return;
    }
    const t = q[0];
    el.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = t.title;
    const sp = document.createElement('span');
    sp.textContent = t.text;
    el.append(b, sp);
    if (t.pay) {
      const i = document.createElement('i');
      i.textContent = '+' + money(t.pay);
      el.append(i);
    }
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(() => {
      q.shift();
      this.nextToast();
    }, 3200);
  }

  refreshCareerUi() {
    const c = money(this.career.cash);
    $('wallet').textContent = c;
    if (this.ui) this.ui.cash.textContent = c;
    if (this.earn) this.earn.refresh();
    if (this.surfShop) this.surfShop.refresh();
    if (this.state === 'menu') this.refreshMenu();
  }

  // ------------------------------------------------------------- races
  // Racing starts in the race circle: wait in it for QUEUE_S seconds and you
  // (and any mates in it with you) go to the start grid. Everyone in the
  // circle shares their arrival time (presence `rq`), so all their games
  // agree on when the wait ends, who is racing and the grid order. During
  // the race each rider shares their progress (`rr`) for live positions.
  updateRaceQueue() {
    const r = this.race;
    const p = this.phys;
    const now = this.mp.worldClock();
    // (not in Trick School: its first lesson is right beside the start circle)
    const free = this.state === 'ride' && !this.wipe.on && (r.state === 'idle' || r.state === 'done') && !this.cops.active && !this.taxi.carrying && !(this.firstRide && this.firstRide.on);
    const tall = this.raceTooTall();
    const inside = free && !tall && r.inCircle(p.px, p.pz);
    // (too tall for a bridge on the course: say so, rather than trap it there)
    if (tall && free && !this.isCar && r.inCircle(p.px, p.pz)) {
      if (!this.tallRaceSaid) this.circleHint();
      this.tallRaceSaid = true;
    } else this.tallRaceSaid = false;
    // (the wait just ended: still shared until GO, see below)
    if (this.raceQClosed && (r.state !== 'grid' || now - this.raceQClosed.s > 8)) this.raceQClosed = null;
    if (inside && !this.raceQ) this.raceQ = { t: Math.round(now * 100) / 100 };
    if (!inside && this.raceQ) this.raceQ = null;
    if (!this.raceQ) {
      r.setQueue(0, false);
      this.queueInfo = null;
      return;
    }
    if (r.state === 'done') this.endRace();
    // mates waiting in the circle with me. (A wait that has just ended is
    // still shared until GO, with when it ended, `s`: a game that gets there
    // a moment after the others still lines up in the same race. It only
    // counts for whoever was in the circle before it ended.)
    const mates = [];
    for (const m of this.mp.remotes.values()) {
      const q = m.state && m.state.rq;
      if (!q || !Number.isFinite(q.t) || now - q.t >= 40 || (Number.isFinite(q.s) && !(this.raceQ.t < q.s))) continue;
      if (m.group.visible) mates.push(m);
    }
    const startAt = Math.min(this.raceQ.t + QUEUE_S, ...mates.map((m) => (Number.isFinite(m.state.rq.s) ? m.state.rq.s : m.state.rq.t + QUEUE_S)));
    r.setQueue(Math.min(1, 1 - (startAt - now) / QUEUE_S), true);
    this.queueInfo = { left: startAt - now, names: mates.map((m) => plain(m.name)) };
    if (now < startAt) return;
    // go: everyone in the circle lines up, in the same order on every game
    const me = this.mp.myId();
    const ids = [me, ...mates.map((m) => m.peer)].sort();
    this.raceQClosed = { t: this.raceQ.t, s: startAt };
    this.raceQ = null;
    this.queueInfo = null;
    this.startRace(Math.round(startAt * 10), ids.indexOf(me), ids.length, startAt + 5);
  }

  // (a boat that can't get under the lowest bridge on this map's course)
  raceTooTall() {
    return !!(MAP.race && MAP.race.clear && this.craftTop > MAP.race.clear);
  }

  startRace(id, slot, n, goAt) {
    const spot = this.race.gridSpot(slot, n);
    this.teleport('race', spot);
    this.race.begin(goAt);
    this.raceRun = { id, g: 0, d: 0, f: 0 };
    this.raceTouched = false;
    this.raceWiped = false;
    this.raceField = new Map(); // peer -> { name, rr } of everyone racing with me
    this.countShown = 0;
    this.input.rumble(0.3, 0.5, 120);
    this.showHint('<b>' + MAP.race.name + '</b>' + (n > 1 ? ' against ' + (n - 1) + (n === 2 ? ' mate' : ' mates') : '') + (MAP.race.open ? '. Follow the green arrow: the start line, then every gate down the river to the finish.' : '. Follow the green arrow: the start line, every gate, then back to the finish.'), 5);
  }

  // back to free riding (the results stay up a moment)
  endRace() {
    this.race.reset();
    this.raceRun = null;
    this.raceField = null;
    this.ui.raceResults.hidden = true;
    this.adOffer = null;
    $('btnDouble').hidden = true;
  }

  // everyone in my race, in order: finished first (fastest first), then the
  // most lines crossed, then the closest to the next one
  standings() {
    const rows = [{ me: true, name: this.mp.nick || 'You', ...this.raceRun }];
    if (this.raceField) {
      for (const m of this.mp.remotes.values()) {
        const rr = m.state && m.state.rr;
        if (rr && rr.id === this.raceRun.id) this.raceField.set(m.peer, { name: plain(m.name), rr });
      }
      for (const [peer, e] of this.raceField) {
        const m = this.mp.remotes.get(peer);
        const quit = !m || !m.state || !m.state.rr || m.state.rr.id !== this.raceRun.id;
        rows.push({ me: false, name: e.name, ...e.rr, quit: quit && !e.rr.f });
      }
    }
    rows.sort((a, b) => (a.quit - b.quit) || ((b.f > 0) - (a.f > 0)) || (a.f && b.f ? a.f - b.f : 0) || b.g - a.g || a.d - b.d);
    return rows;
  }

  onRace(kind, d) {
    const race = MAP.race;
    if (kind === 'go') {
      this.banner('GO!', 1.1);
      this.input.rumble(0.5, 0.8, 200);
    } else if (kind === 'gate') {
      this.audio.tick?.();
    } else if (kind === 'finish') {
      this.raceRun.f = Math.round(d.time * 100) / 100;
      const rows = this.standings();
      const place = rows.findIndex((r) => r.me);
      const field = rows.filter((r) => !r.quit).length;
      const beaten = rows.slice(place + 1).filter((r) => !r.quit).length;
      const best = this.career.finishRace(MAP.id, d.time, d.medal);
      const pay = Math.round(((d.medal >= 0 ? RACE_PAY[d.medal] : 150) + beaten * 750) * this.mapMult());
      this.career.earn(pay, 'r');
      this.offerDouble(pay);
      if (d.medal === 2 || (place === 0 && field > 1)) CG.happy();
      const medal = ['BRONZE', 'SILVER', 'GOLD'][d.medal] || 'FINISHED';
      const ord = (k) => k + (['th', 'st', 'nd', 'rd'][k % 100 > 10 && k % 100 < 14 ? 0 : Math.min(k % 10, 4) % 4] || 'th');
      this.banner(field > 1 ? ord(place + 1).toUpperCase() + ' · ' + clock(d.time) : medal + ' · ' + clock(d.time), 2.6);
      this.toast(race.name.toUpperCase(), (field > 1 ? ord(place + 1) + ' of ' + field + ' · ' : '') + medal.charAt(0) + medal.slice(1).toLowerCase() + ' in ' + clock(d.time) + (best ? ' · new best!' : ''), pay);
      this.gainXp(300 + Math.max(0, d.medal) * 150 + beaten * 200);
      this.masteryXp(300 + Math.max(0, d.medal) * 200);
      if (MAP.id === 'gorge' && !this.raceTouched) this.challenge('rockfree');
      if (MAP.id === 'harbour' && !this.raceTouched) this.challenge('canalclean');
      if (d.medal === 2 && !this.raceWiped) this.challenge('cleangold');
      if (Object.values(this.career.data.races).filter((r) => r.medal === 2).length >= MAPS.filter((m) => m.race).length) this.challenge('allgold');
      this.dailyEvent('race', 1);
      if (d.medal === 2) this.dailyEvent('gold', 1);
      this.weekRace(d.time);
      this.missionEvent('race', d.medal);
      this.missionEvent('golds', Object.values(this.career.data.races).filter((r) => r.medal === 2).length);
      if (place === 0 && field > 1) this.missionEvent('racewin', 1);
      this.resultsT = 30;
    } else if (kind === 'cancel') {
      this.raceRun = null;
      this.raceField = null;
      this.showHint('Race over: you went off course. Ride back into the race circle to race again.', 3);
    }
  }

  // free to line up on the drag strip: on the water (not in a 4WD), not in
  // the buoy race or 4WD School
  dragOk() {
    return !this.isCar && !this.carPreview && !this.spec.car && this.race.state === 'idle' && !this.raceQ && !this.schooling && !(this.photo && this.photo.on) && !this.watching && !this.showcaseOn && !this.cops.active && !this.taxi.carrying;
  }

  // start a police job where you are
  goCops(id) {
    this.closeRaces();
    if (this.race.state === 'run' || this.race.state === 'grid') return this.showHint('Finish the race first.', 2);
    if (!this.cops.fits(this.spec)) return this.showHint('Nobody outruns the police in a cruise ship. Bring something smaller.', 3);
    // (on foot, or aboard a mate's boat: there is nothing of yours to chase)
    if (this.walker) return this.showHint('Get back on your ' + this.craftWord() + ' first, then start the police mission.', 2.4);
    if (this.wipe.on) return;
    this.drag.cancel();
    this.raceQ = null;
    this.copSpecId = this.spec.id;
    this.taxi.cancel('busy');
    this.cops.cancel();
    this.cops.start(id, this.phys, this.spec);
  }

  // taxi fares: who's waiting, what they say, what they pay
  onTaxi(kind, d) {
    const P = d && d.pax;
    const car = this.isCar;
    if (kind === 'waiting') {
      // (not on a dirt bike: there's nowhere for a passenger to sit)
      if (!this.taxiTold && this.state === 'ride' && !this.isBike && !this.cops.active && !this.surf.on) {
        this.taxiTold = true;
        if (!this.career.data.jobs.fares) this.showHint('<b>TAXI</b>: somebody wants a lift. Follow the yellow <b>TAXI</b> pointer at the top, or ' + (this.mobile ? 'tap it' : 'press <kbd>' + this.jobsKey() + '</kbd>') + '.', 4);
      }
    } else if (kind === 'near') {
      this.showHint('<b>' + P.name + '</b> (' + TAXI_KINDS[P.kind].name.toLowerCase() + ') wants a lift. Stop right beside the <b>TAXI</b> sign to pick them up.', 3.4);
    } else if (kind === 'aboard') {
      this.taxiSpecId = this.spec.id;
      this.banner('TAXI', 1.2);
      this.showHint('<b>' + P.name + '</b>: "' + TAXI_KINDS[P.kind].want + '" Follow the arrow to the drop-off.', 4.5);
      this.audio.chime('step');
    } else if (kind === 'say') {
      this.showHint('<b>' + P.name + '</b>: "' + d.line + '"', 2.2);
      if (d.bad) this.input.rumble(0.2, 0.3, 120);
    } else if (kind === 'paid') {
      // the fare goes by distance; the tip by the stars (and the thrill
      // seeker's bonus for big air)
      const m = this.mapMult();
      const fare = Math.round((120 + d.dist * 0.8) * m);
      const tip = Math.round(fare * 0.6 * ((d.stars - 1) / 4) + fare * 0.12 * d.fun);
      this.career.earn(fare + tip, 'j');
      const st = '★'.repeat(d.stars) + '☆'.repeat(5 - d.stars);
      this.banner('FARE PAID', 1.6);
      this.toast('TAXI · ' + P.name.toUpperCase(), st + ' · ' + clock(d.t) + (tip ? ' · tip ' + money(tip) : ' · no tip'), fare + tip);
      this.gainXp(60 + 25 * d.stars);
      this.masteryXp(40);
      this.audio.chime('lesson');
      this.missionEvent('fares', this.career.job('fares'));
      if (d.stars === 5) this.missionEvent('stars5', this.career.job('stars5'));
      CG.happy();
    } else if (kind === 'fail') {
      const why = d.why === 'roll' ? P.name + ' climbed out of the wreck and walked off.' : P.name + ' swam for the shore.';
      this.banner('NO FARE', 1.6);
      this.showHint(why + ' No fare this time.', 3);
      this.audio.chime('fail');
    } else if (kind === 'lost') {
      const why = { teleport: P.name + ' stayed behind when you teleported.', swap: P.name + ' got out when you changed ' + (car ? 'vehicle' : 'craft') + '.', busy: P.name + ' got out: something else came up.', walk: P.name + ' got out when you did.' }[d.reason];
      if (why) this.toast('NO FARE', why, 0);
    }
  }

  // lost cargo: picking it up
  onSalvage(kind, d) {
    if (kind === 'near') {
      this.showHint('<b>LOST CARGO</b>: ' + (this.isCar ? 'drive' : 'ride') + ' through the barrels and crates to pick them up. Gold cases are worth the most.', 3.4);
    } else if (kind === 'item') {
      const it = CARGO[d.item.kind];
      const pay = this.career.earn(Math.round(it.pay * this.mapMult()), 'j');
      this.popTrick(it.name.toUpperCase() + ' ' + (d.n - d.left) + '/' + d.n, null, 'cash', { cash: pay });
      this.audio.chime(d.item.kind === 'gold' ? 'lesson' : 'step');
      this.missionEvent('cargo', this.career.job('cargo'));
    } else if (kind === 'clear') {
      const pay = this.career.earn(Math.round(CLEAR_PAY * this.mapMult()), 'j');
      this.toast('CARGO CLEARED', 'Every last piece picked up', pay);
      this.gainXp(150);
      this.masteryXp(50);
    }
  }

  // to the waiting taxi passenger or the lost cargo
  goJob(kind) {
    this.closeRaces();
    if (this.schooling) return;
    const s = kind === 'taxi' ? this.taxi.goSpot() : this.salvage.goSpot();
    if (!s) return this.showHint('Nothing to go to just now.', 2);
    this.teleport(s);
  }

  // ski hire: open or upgrade this map's shack, or empty the till
  hireBuy() {
    const lv = this.career.data.hire[MAP.id] || 0;
    const cost = HIRE.cost[lv];
    if (cost === undefined) return;
    if (this.career.cash < cost) return this.showHint('Not enough cash: ' + money(cost) + ' needed.', 2.2);
    const n = this.career.buyHire(MAP.id);
    if (!n) return;
    this.toast(n === 1 ? 'SKI HIRE OPEN' : 'SKI HIRE · LEVEL ' + n, money(HIRE.rate[n]) + ' a minute here · ' + money(this.career.hireRate()) + ' a minute in all', 0);
    this.audio.chime('lesson');
    this.missionEvent('hire', Math.max(...Object.values(this.career.data.hire)));
    this.openRaces();
  }

  hireCollect() {
    const n = this.career.collect();
    if (!n) return;
    this.toast('SKI HIRE', 'Takings collected from your shacks', n);
    this.audio.chime('step');
    this.tillFullSaid = false;
    this.openRaces();
  }

  // HARBOUR CITY's own patrol: too fast in the marina
  onPatrol(e) {
    if (e === 'start') {
      this.banner('HARBOUR PATROL', 1.8);
      this.showHint('Speeding in the marina! Lose the patrol boat, or stop and take the fine.', 3);
      this.input.rumble(0.3, 0.5, 200);
    } else if (e === 'caught') {
      const fine = this.career.fine(Math.round(500 * this.mapMult()));
      this.toast('CAUGHT BY THE PATROL', fine ? 'Speeding in the no-wake zone: fined ' + money(fine) : 'Speeding in the no-wake zone: a warning this time', 0);
    } else if (e === 'escaped') {
      const pay = Math.round(1200 * this.mapMult());
      this.career.earn(pay, 'j');
      this.gainXp(200);
      this.toast('OUTRUN THE PATROL', 'They gave up the chase', pay);
      this.tricks.award('OUTRUN THE PATROL', 500, 'trick', {});
    }
  }

  // the drag strip's news: put you on the line, the lights, the results
  onDrag(kind, d) {
    const dr = this.drag;
    if (kind === 'near') {
      if (!d.fits) return this.showHint('<b>DRAG STRIP</b>: too big for a lane. Bring a ski or a smaller boat.', 3);
      this.showHint('<b>DRAG STRIP</b>: ride slowly into a lane box, pointing up the strip, to line up against a rival.', 4);
    } else if (kind === 'slow') {
      if (d.fits) this.showHint(d.wrongWay ? 'Point up the strip (towards the light tree) to line up.' : 'Slow down to line up: roll into the box under 25 km/h.', 2.4);
    } else if (kind === 'stage') {
      this.dragSnap = true;
      this.teleport(d.spot);
      this.dragSnap = false;
      this.input.rumble(0.3, 0.5, 120);
      this.showHint('<b>STAGED</b> against ' + dr.rivalName + '. Off the throttle and watch the tree: go on <b>green</b>. Going early is a red light.' + (this.spec.launchControl ? ' Launch control: hold brake and throttle, let the brake go on green.' : ''), 5);
    } else if (kind === 'early') {
      this.showHint('Too soon: wait for the ambers. The tree starts again.', 2);
    } else if (kind === 'go') {
      this.input.rumble(0.5, 0.8, 160);
    } else if (kind === 'red') {
      this.banner('RED LIGHT', 1.6);
      this.input.rumble(0.6, 0.6, 250);
    } else if (kind === 'foul') {
      this.banner('LANE FOUL', 1.6);
      this.showHint('Stay in your lane: between the red and white middle line and the yellow outside one.', 3);
    } else if (kind === 'finish') {
      const me = d.me;
      // (a red light or a lane foul is no time to keep)
      const best = (d.why === 'win' || d.why === 'loss') && this.career.finishDrag(this.spec.id, me.et, me.kmh, d.win);
      let pay = d.win ? DRAG_PAY.win : d.why === 'loss' ? DRAG_PAY.loss : 0;
      if (d.perfect) pay += DRAG_PAY.perfect;
      pay = Math.round(pay * this.mapMult());
      if (pay) this.career.earn(pay, 'r');
      const head = { win: 'WIN', loss: 'LOSS', red: 'RED LIGHT', foul: 'LANE FOUL' }[d.why];
      this.banner(head + ' · ' + me.et.toFixed(2) + ' s', 2.4);
      this.toast('DRAG STRIP', head.charAt(0) + head.slice(1).toLowerCase() + ' vs ' + d.name + ' · ' + me.et.toFixed(2) + ' s at ' + Math.round(me.kmh) + ' km/h' + (d.perfect ? ' · perfect light!' : '') + (best ? ' · new best!' : ''), pay);
      this.gainXp(150 + (d.win ? 150 : 0) + (d.perfect ? 50 : 0));
      this.masteryXp(150 + (d.win ? 100 : 0));
      if (d.win) CG.happy();
    } else if (kind === 'cancel') {
      const why = { wipe: 'Wiped out: the drag race is off.', off: 'Race over: you left the strip.', time: 'Race over: too slow to the finish.', asleep: 'Race over: you never left the line.', swap: 'Race over: you changed craft.' }[d.reason];
      if (why) this.showHint(why + ' Ride back into a lane box to race again.', 3);
    }
  }

  updateRaceHud(dt) {
    const r = this.race;
    const el = this.ui.race;
    const p = this.phys;
    const now = this.mp.worldClock();
    const racing = r.state === 'grid' || r.state === 'run';
    const q = this.queueInfo;
    const show = this.state === 'ride' && !this.wipe.on && (racing || !!q);
    if (el.hidden === show) el.hidden = !show;
    // the guide arrow over the ski
    {
      const fp = this.camMode === 4;
      const at = this._guideAt || (this._guideAt = new THREE.Vector3());
      if (fp) {
        // out over the bow, just under your eye line
        const c = this.camera.position;
        at.set(c.x + p.fhx * 7, c.y - 0.45, c.z + p.fhz * 7);
      } else at.set(p.px + p.fhx * 3.2, p.py + 1.9, p.pz + p.fhz * 3.2);
      r.steer(at, dt, show && racing);
    }
    // finished: the results board until everyone is in (or 30 s)
    if (r.state === 'done') {
      this.resultsT -= dt;
      const rows = this.standings();
      this.renderResults(rows);
      const waiting = rows.some((x) => !x.f && !x.quit);
      if (this.resultsT <= 0 || (!waiting && this.resultsT < (this.adOffer ? 14 : 24))) {
        this.endRace();
        this.breakAd();
      }
    }
    if (!show) return;
    let big, sub, goal;
    if (q) {
      big = String(Math.max(1, Math.ceil(q.left)));
      sub = 'RACE STARTS IN';
      goal = q.names.length ? 'You + ' + q.names.join(', ') : 'Stay in the circle. Mates who ride in race you.';
    } else if (r.state === 'grid') {
      const left = r.goAt - now;
      big = left > 3 ? 'READY' : String(Math.max(1, Math.ceil(left)));
      sub = MAP.race.name.toUpperCase();
      goal = 'Hold on… the clock starts on GO';
      if (left <= 3 && Math.ceil(left) !== this.countShown) {
        this.countShown = Math.ceil(left);
        if (this.countShown > 0) this.banner(String(this.countShown), 0.8);
      }
    } else {
      big = clock(r.t);
      const rows = this.standings();
      const n = rows.filter((x) => !x.quit).length;
      const pos = rows.findIndex((x) => x.me) + 1;
      sub = r.stage() + (n > 1 ? ' · ' + pos + ' / ' + n : '');
      const tg = r.target();
      const dist = Math.hypot(tg.x - p.px, tg.z - p.pz);
      this.raceRun.g = r.next;
      this.raceRun.d = Math.round(dist);
      const m = MAP.race.medals;
      goal = Math.round(dist) + ' m to go · Gold ' + clock(m[2]) + ' · Silver ' + clock(m[1]);
    }
    if (this.uiCache.raceT !== big) {
      this.uiCache.raceT = big;
      this.ui.raceTime.textContent = big;
    }
    if (this.uiCache.raceSub !== sub) {
      this.uiCache.raceSub = sub;
      this.ui.raceSub.textContent = sub;
    }
    if (this.uiCache.raceGoal !== goal) {
      this.uiCache.raceGoal = goal;
      this.ui.raceGoal.textContent = goal;
    }
    el.classList.toggle('queue', !!q);
    // the arrow to the next gate (or to nothing while waiting)
    this.ui.raceArrow.style.visibility = racing ? 'visible' : 'hidden';
    if (racing) {
      const tg = r.target();
      const dx = tg.x - p.px, dz = tg.z - p.pz;
      this.camera.getWorldDirection(this._v);
      const ang = Math.atan2(dx * this._v.z - dz * this._v.x, dx * this._v.x + dz * this._v.z);
      this.ui.raceArrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    }
  }

  // a pointer to the race circle while you are free riding
  updateCirclePointer() {
    const r = this.race;
    const p = this.phys;
    const el = this.ui.circleDir;
    // (the buoy race is on the water: not for a 4WD. A bike or a 4WD on the
    // coast gets the MX race box instead, until it's on the MX track: the box
    // is beside it, in sight)
    const R = this.isCar ? this.mxRace : null;
    const c = R ? MX_BOX : r.circle;
    const dx = c.x - p.px, dz = c.z - p.pz;
    const d = Math.hypot(dx, dz);
    const free = this.state === 'ride' && !this.wipe.on && d > 25 && this.drag.state === 'idle' && !this.cops.active && !this.taxi.carrying;
    const show = free && (R ? !R.hush && !(this.mxLaps && this.mxLaps.on) && !this.walker && !(this.school && this.school.on) : !this.isCar && r.state !== 'grid' && r.state !== 'run' && !this.raceQ);
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    const mx = !!R;
    if (this.uiCache.circleMx !== mx) {
      this.uiCache.circleMx = mx;
      el.classList.toggle('mx', mx);
      this.ui.circleLbl.textContent = mx ? 'MX RACE' : 'RACE';
      this.ui.circleKey.textContent = mx ? 'K' : 'Z';
    }
    this.camera.getWorldDirection(this._v);
    const ang = Math.atan2(dx * this._v.z - dz * this._v.x, dx * this._v.x + dz * this._v.z);
    this.ui.circleArrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    const txt = d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m';
    if (this.uiCache.circle !== txt) {
      this.uiCache.circle = txt;
      this.ui.circleDist.textContent = txt;
    }
  }

  // a pointer to the nearest money job: a taxi passenger waiting, or lost
  // cargo (not while you're carrying a fare: its own card points the way)
  updateJobPointer() {
    const p = this.phys;
    const el = this.ui.jobDir;
    const r = this.race;
    let tg = null, lbl = '', dmin = Infinity;
    const free = this.state === 'ride' && !this.wipe.on && !this.taxi.carrying && !this.cops.active && this.drag.state === 'idle' && r.state !== 'grid' && r.state !== 'run' && !this.raceQ && !this.schooling && !(this.mxRace && this.mxRace.hush);
    if (free) {
      const tx = this.isBike ? null : this.taxi.mark(); // (no room on a bike)
      if (tx) {
        dmin = Math.hypot(tx.x - p.px, tx.z - p.pz);
        tg = tx;
        lbl = 'TAXI';
      }
      const cg = this.salvage.mark();
      if (cg) {
        const d = Math.hypot(cg.x - p.px, cg.z - p.pz);
        if (d < dmin) {
          dmin = d;
          tg = cg;
          lbl = 'CARGO';
        }
      }
    }
    const show = !!tg && dmin > 12;
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (this.uiCache.jobLbl !== lbl + this.isCar) {
      this.uiCache.jobLbl = lbl + this.isCar;
      this.ui.jobLbl.textContent = lbl;
      this.ui.jobKey.textContent = this.isCar ? 'K' : 'Z';
      el.classList.toggle('cargo', lbl === 'CARGO');
    }
    const dx = tg.x - p.px, dz = tg.z - p.pz;
    this.camera.getWorldDirection(this._v);
    const ang = Math.atan2(dx * this._v.z - dz * this._v.x, dx * this._v.x + dz * this._v.z);
    this.ui.jobArrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    const txt = dmin > 950 ? (dmin / 1000).toFixed(1) + ' km' : Math.round(dmin / 10) * 10 + ' m';
    if (this.uiCache.job !== txt) {
      this.uiCache.job = txt;
      this.ui.jobDist.textContent = txt;
    }
  }

  renderResults(rows) {
    const box = this.ui.raceResults;
    if (box.hidden) box.hidden = false;
    const ol = this.ui.raceList;
    const ord = (k) => k + (['th', 'st', 'nd', 'rd'][k % 100 > 10 && k % 100 < 14 ? 0 : Math.min(k % 10, 4) % 4] || 'th');
    const html = rows.map((x, i) => `<li class="${x.me ? 'me' : ''}"><span>${ord(i + 1)} ${x.me ? 'You' : x.name}</span><b>${x.f ? clock(x.f) : x.quit ? 'out' : 'racing…'}</b></li>`).join('');
    if (this.uiCache.results !== html) {
      this.uiCache.results = html;
      ol.innerHTML = html;
    }
  }

  syncSki() {
    const p = this.phys;
    this.skiGroup.position.set(p.px, p.py, p.pz);
    this.skiGroup.quaternion.set(p.qx, p.qy, p.qz, p.qw);
    this.skiGroup.updateMatrixWorld(true);
  }

  // --------------------------------------------------------- environment
  applySea(immediate = false) {
    const s = SEA_STATES[this.seaIndex];
    this.waves.setSeaState(s.scale, immediate);
    this.ocean.setSea(s);
    store.set('sea', this.seaIndex);
  }

  // where we are in the day: the admin's clock if they set one, else the
  // shared world clock (the same for everyone online)
  dayPhase() {
    if (this.fixedPhase !== null) return this.fixedPhase;
    const d = this.mp.world.day;
    const now = this.mp.worldClock();
    if (d) return (((d.p0 + ((now - d.t0) * d.speed) / DAY_LEN) % 1) + 1) % 1;
    return (((now / DAY_LEN + 0.3) % 1) + 1) % 1;
  }

  // Light the world for the time of day. Cheap enough to run every frame;
  // the sky reflections are re-baked only every few seconds.
  applyTime(force = false) {
    const tod = todAt(this.dayPhase(), this._tod || (this._tod = {}));
    if (MAP.mood) moodify(tod, MAP.mood);
    if (this.bolt > 0.01) {
      tod.exposure *= 1 + this.bolt * 1.6;
      tod.ambient *= 1 + this.bolt * 2.5;
    }
    this.sky.setTime(tod);
    this.ocean.setTime(tod);
    if (this.gorge) this.gorge.setAmbient(tod.ambient);
    this.spray.setLight(tod);
    if (this.traffic) this.traffic.setNight(clamp((0.8 - tod.ambient) / 0.45, 0, 1));
    if (this.harbourScene) this.harbourScene.setNight(clamp((0.8 - tod.ambient) / 0.45, 0, 1));
    this.renderer.toneMappingExposure = tod.exposure;
    this.sun.color.setRGB(tod.sun[0], tod.sun[1], tod.sun[2]);
    this.sun.intensity = tod.sunPower * 0.92;
    this.hemi.color.setRGB(
      tod.zenith[0] * 0.6 + tod.horizon[0] * 0.5,
      tod.zenith[1] * 0.6 + tod.horizon[1] * 0.5,
      tod.zenith[2] * 0.6 + tod.horizon[2] * 0.5
    );
    this.hemi.groundColor.setRGB(tod.shallow[0] * 0.5 + 0.05, tod.shallow[1] * 0.5 + 0.05, tod.shallow[2] * 0.5 + 0.05);
    this.hemi.intensity = 0.9 * tod.ambient;
    this.scene.fog.color.setRGB(tod.horizon[0], tod.horizon[1], tod.horizon[2]);
    const now = performance.now();
    const moved = Math.abs(tod.phase - (this.envPhase ?? -1));
    // (on the light graphics a re-bake is a stutter a slow computer can feel,
    // so there it waits four times as long: the light moves too slowly to tell)
    const step = this.quality && this.quality.lite ? 0.008 : 0.002;
    // (a safe start bakes it once and keeps it: blackbox.js)
    const safe = this.quality && this.quality.safe;
    if (force || !this.envTex || (!safe && now - (this.envT || 0) > 2500 && Math.min(moved, 1 - moved) > step)) {
      this.envT = now;
      this.envPhase = tod.phase;
      this.envTex = this.sky.makeEnvironment(this.renderer);
      this.scene.environment = this.envTex;
      this.applyEnv();
      if (this.mp) for (const r of this.mp.remotes.values()) r.applyEnv();
    }
    return tod;
  }

  // the shared world changed (or arrived): water, fun extras, events
  applyWorld(w) {
    if (!this.seaFixed && w.sea !== this.seaIndex) {
      this.seaIndex = w.sea;
      this.applySea();
    }
    const f = w.fun;
    this.phys.fun.lowGrav = f.lowGrav ? 0.62 : 0;
    this.phys.fun.turbo = f.turbo ? 1.45 : 1;
    this.effects.mega = f.mega ? 1.7 : 1;
    this.waves.surf.allHuge = !!f.allHuge;
    this.applyHuge();
    // helper actions the admin has undone, and my own helper status
    if (this.bannerAct && (w.hx || []).includes(this.bannerAct)) {
      $('admBannerShow').hidden = true;
      this.bannerAct = null;
    }
    if (this.ui) this.refreshHelper();
    if (w.summon && w.summon !== this.lastSummon) {
      const fresh = this.mp.worldClock() * 1000 - w.summon < 60000;
      if (this.lastSummon !== undefined && fresh && this.state === 'ride' && !this.wipe.on) {
        this.teleport('zone');
        this.showHint('The admin called everyone to the wave zone!', 3);
      }
      this.lastSummon = w.summon;
    }
    if (this.lastSummon === undefined) this.lastSummon = w.summon;
    // the admin's banner: shown once, if it is fresh
    const b = w.banner;
    if (b && b.i !== this.bannerSeen) {
      this.bannerSeen = b.i;
      if (Date.now() + this.mp.clockOffset - b.t < 60000) {
        this.bannerAct = null;
        this.showAdminBanner(b.m);
      }
    }
    this.refreshWorldUi();
  }

  showAdminBanner(m, label = 'ADMIN') {
    $('admBannerShow').querySelector('b').textContent = label;
    $('admBannerMsg').textContent = m;
    const el = $('admBannerShow');
    el.hidden = false;
    // restart the slide-in
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => (el.hidden = true), 10000);
  }

  // ------------------------------------------------------------- helpers
  // (see helpers.js) my account's key on this device, once I am signed in
  syncHelperKey() {
    const A = this.accounts;
    const uid = A && A.state === 'in' && A.user ? A.user.uid : null;
    if (uid === this.helperUid) return;
    this.helperUid = uid;
    if (!uid) {
      this.hkeyCache = null;
      if (this.mp) this.mp.setHelperKey(null);
      if (this.ui) this.refreshHelper();
      return;
    }
    helperKey(uid)
      .then((k) => {
        if (this.helperUid !== uid) return;
        this.hkeyCache = k;
        if (this.mp) this.mp.setHelperKey(k);
        if (this.ui) this.refreshHelper();
      })
      .catch(() => {});
  }

  // the huge set: the admin's, or a helper's that has not been undone
  applyHuge() {
    const w = this.mp.world;
    const hh = this.helperHuge;
    const hs = hh && !(w.hx || []).includes(hh.i) && performance.now() < hh.until ? hh.set : null;
    if (hh && hs === null) this.helperHuge = null;
    this.waves.surf.forcedSet = hs !== null && (w.huge == null || hs > w.huge) ? hs : w.huge;
  }

  // a helper's banner or huge set arrived (it was checked: see multiplayer.js)
  onHelperAct(a) {
    if (a.k === 'banner' && a.m) {
      this.bannerAct = a.i;
      this.showAdminBanner(a.m, 'HELPER · ' + a.name.toUpperCase());
    } else if (a.k === 'huge' && a.set !== null) {
      this.helperHuge = { set: a.set, i: a.i, until: performance.now() + 240000 };
      this.applyHuge();
      if (this.state === 'ride') this.showHint(a.name + ' called a huge set!', 3);
    }
    if (this.adm) this.refreshMp();
  }

  setupHelper() {
    $('helpBannerText').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') $('helpBanner').click();
    });
    $('helpBanner').addEventListener('click', async () => {
      const r = await this.mp.helperAct('banner', { m: $('helpBannerText').value });
      if (r === 'ok') $('helpBannerText').value = '';
      $('helpNote').textContent = { ok: 'Banner sent to everyone online.', off: 'Banners are off for you. The admin can turn them on.', wait: 'One banner every 10 minutes.', empty: 'Type a message first.', fail: 'Could not send it. Are you online?', not: 'You are not a helper right now.' }[r] || '';
      this.refreshHelper();
    });
    $('helpHuge').addEventListener('click', async () => {
      if (MAP.noZone) return ($('helpNote').textContent = 'No surf on this map.');
      // the next set that has not got close to breaking yet
      const t = this.phys.time;
      const cur = Math.floor(t / SURF.period);
      const sc = SURF.spawnS + SURF.c * (t - cur * SURF.period);
      const set = sc < -180 ? cur : cur + 1;
      const r = await this.mp.helperAct('huge', { set });
      $('helpNote').textContent = { ok: 'A huge set is on its way for everyone.', wait: 'One huge set every 10 minutes.', fail: 'Could not send it. Are you online?', not: 'You are not a helper right now.' }[r] || '';
      this.refreshHelper();
    });
    setInterval(() => this.refreshHelper(), 1000);
  }

  // the helper panel (ONLINE tab): only while the admin has me on the list
  refreshHelper() {
    const me = this.mp.helperMe();
    const box = $('helperBox');
    if (!!me !== !!this.wasHelper && this.wasHelper !== undefined) {
      if (me) this.toast('YOU ARE A HELPER', 'The admin gave you helper powers: see the ONLINE tab', 0);
      else this.toast('HELPER POWERS REMOVED', 'The admin took your helper powers away', 0);
    }
    this.wasHelper = !!me;
    box.hidden = !me;
    if (!me) return;
    const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    const bw = this.mp.helperWait('banner'), hw = this.mp.helperWait('huge');
    $('helpBanner').disabled = !me.banner || bw > 0;
    $('helpBannerText').disabled = !me.banner;
    $('helpBannerText').placeholder = me.banner ? 'A message for everyone (' + HELPER_BANNER_MAX + ' max)' : 'Banners are off: the admin can turn them on';
    $('helpBanner').textContent = bw > 0 && me.banner ? fmt(bw) : 'SEND';
    $('helpHuge').disabled = hw > 0 || !!MAP.noZone;
    $('helpHuge').textContent = hw > 0 ? 'HUGE SET IN ' + fmt(hw) : 'CALL A HUGE SET';
  }

  // ------------------------------------------------------------- spectate
  // The admin watches another rider in their lobby (same map). Your own ski
  // waits where it is.
  startSpectate(peer) {
    const r = this.mp.remotes.get(peer);
    if (!r || !r.model || (r.state.m || 'bay') !== this.mapId) return false;
    this.watching = peer;
    if (this.state !== 'ride') this.ride();
    $('specBar').hidden = false;
    $('specName').textContent = r.name;
    this.cam.specPos = null;
    return true;
  }

  stopSpectate() {
    if (!this.watching) return;
    this.watching = null;
    $('specBar').hidden = true;
    this.snapCamera();
  }

  stepSpectate(d) {
    const list = [...this.mp.remotes.entries()].filter(([, r]) => r.model && (r.state ? r.state.m || 'bay' : '') === this.mapId).map(([k]) => k);
    if (!list.length) return this.stopSpectate();
    const i = list.indexOf(this.watching);
    this.startSpectate(list[(i + d + list.length) % list.length]);
  }

  // chase camera behind the rider being watched; false if they are gone
  spectateCamera(dt) {
    const r = this.mp.remotes.get(this.watching);
    if (!r || !r.group.visible) {
      this.stopSpectate();
      this.showHint('They left, so you are back on your ski.', 2);
      return false;
    }
    const c = this.cam;
    const fwd = this._v2 || (this._v2 = new THREE.Vector3());
    fwd.set(1, 0, 0).applyQuaternion(r.quat);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(1, 0, 0);
    fwd.normalize();
    const des = this._v3 || (this._v3 = new THREE.Vector3());
    des.copy(r.pos).addScaledVector(fwd, -7.5);
    des.y = r.pos.y + 2.8;
    if (!c.specPos) c.specPos = des.clone();
    c.specPos.lerp(des, 1 - Math.exp(-dt * 4));
    const cam = this.camera;
    cam.position.copy(c.specPos);
    const wh = this.world.waterHeight(cam.position.x, cam.position.z, this.phys.time);
    if (cam.position.y < wh + 0.6) cam.position.y = wh + 0.6;
    cam.up.set(0, 1, 0);
    cam.lookAt(r.pos.x + fwd.x * 3, r.pos.y + 0.9, r.pos.z + fwd.z * 3);
    if (Math.abs(cam.fov - 62) > 0.01) {
      cam.fov = 62;
      cam.updateProjectionMatrix();
    }
    if ($('specName').textContent !== r.name) $('specName').textContent = r.name;
    return true;
  }

  refreshWorldUi() {
    const tod = this._tod;
    $('worldSea').textContent = SEA_STATES[this.seaIndex].name;
    if (tod) $('worldTime').textContent = clockText(tod.phase) + ' · ' + tod.name + (this.mp.world.day && this.mp.world.day.speed === 0 ? ' (frozen)' : '');
    if (this.adm) this.adm.refreshWorld(tod);
  }

  // ------------------------------------------------------------- admin
  setupAdmin(seg) {
    const mp = this.mp;
    const deps = () => ({
      $, SKIS, WRAPS, itemOf, FUN, SEA_STATES, SURF, money, clockText, phaseOfHour, hourOf, seg,
      cash: { START_CASH, REFUND_MAX },
      host: $('codeBox'),
      lock: async () => {
        await forgetAdmin();
        location.reload();
      },
    });
    setWhoAmI(() => whoAmI(this));
    // (only the admin's own account: the server checks the login and tells
    // everyone, so the ADMIN badge can't be put on by anyone else)
    setStaffKey(() => (this.accounts.admin && this.accounts.k) || null);
    const open = (got, quiet) => {
      if (this.adm) return;
      if (!got) {
        if (!quiet) {
          const el = $('codeIn');
          el.classList.remove('code-bad');
          void el.offsetWidth;
          el.classList.add('code-bad');
          this.showHint('That code does not work.', 2);
        }
        return;
      }
      mp.adminKey = got.key;
      // once the world settings from riders online have come in, put back
      // any renames that were lost while nobody was on
      clearTimeout(this.renameT);
      this.renameT = setTimeout(() => mp.restoreRenames(), 8000);
      $('codeRow').hidden = true;
      $('codeIn').value = '';
      try {
        this.adm = got.mount(this, deps());
      } catch (e) {
        console.error(e);
      }
      mountReset($('codeBox'), this);
      mountWatch($('codeBox'), this);
      mountPlayers($('codeBox'), this);
      this.career.isAdmin = true;
      for (const i of this.order) if (SKIS[i].admin) this.addSkiButton(i);
      this.buildStyleShop();
      if (this.adm) this.adm.refreshWrap();
      // back on the admin ski you rode last time
      if (this.adminSkiWanted >= 0 && this.state === 'menu') this.selectSki(this.adminSkiWanted);
      this.adminSkiWanted = -1;
      this.buildSki();
      this.refreshMenu();
      // the all-time rider count, for the admin's eyes
      this.accounts.watchRiders((n) => {
        this.accounts.riders = n;
        this.refreshRiderStats();
      });
      if (!quiet) this.showHint('Unlocked.', 1.6);
      this.refreshWorldUi();
    };
    const tryCode = async () => {
      const btn = $('codeGo');
      if (btn.disabled) return;
      btn.disabled = true;
      const got = await openAdmin($('codeIn').value).catch(() => null);
      btn.disabled = false;
      open(got, false);
    };
    $('codeGo').addEventListener('click', tryCode);
    $('codeIn').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') tryCode();
    });
    resumeAdmin()
      .then((got) => got && open(got, true))
      .catch(() => {});
  }

  setupPost(on) {
    this.bloomOn = false;
    if (!on) return;
    try {
      const w = innerWidth;
      const h = innerHeight;
      const rt = new THREE.WebGLRenderTarget(Math.round(w * this.pr), Math.round(h * this.pr), { type: THREE.HalfFloatType, samples: 4 });
      const c = new EffectComposer(this.renderer, rt);
      c.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.45, 1.05);
      // a single NaN or infinite pixel (a bad shader on one GPU) would smear
      // through the bloom blur into a big black box, so drop those pixels here
      const hp = this.bloom.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace(
        'vec4 texel = texture2D( tDiffuse, vUv );',
        'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\tif ( !( texel.r <= 60000.0 && texel.g <= 60000.0 && texel.b <= 60000.0 && texel.a <= 60000.0 ) ) texel = vec4( 0.0 );'
      );
      hp.needsUpdate = true;
      c.addPass(this.bloom);
      c.addPass(new ShaderPass(GradeShader));
      c.addPass(new OutputPass());
      this.composer = c;
      this.bloomOn = true;
    } catch (e) {
      console.warn('post effects off:', e);
      this.composer = null;
    }
  }

  // pixels drawn for each screen point (half as many each way on a test
  // start that draws small: probe.js)
  get drawPR() {
    return PROBE.small ? this.pr * 0.5 : this.pr;
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(this.drawPR);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.drawPR);
      this.composer.setSize(w, h);
    }
    this.ultra?.resize();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- UI
  addSkiButton(i) {
    const s = SKIS[i];
    const b = document.createElement('button');
    b.className = 'ski-opt';
    b.dataset.i = i;
    b.setAttribute('role', 'option');
    const hp = document.createElement('small');
    hp.textContent = s.tagline.split('·').pop().trim();
    const pr = document.createElement('em');
    pr.className = 'price';
    b.append(s.name, hp, pr);
    if (s.admin) b.classList.add('admin-ski');
    b.addEventListener('click', () => this.selectSki(i));
    $('skiList').appendChild(b);
  }

  setupUI() {
    // (the admin's own skis are only added once the admin unlocks)
    for (const i of this.order) {
      if (SKIS[i].admin) continue;
      this.addSkiButton(i);
    }
    // what kind: jet skis, stand-ups, boats, 4WDs (one kind shows at a time)
    for (const [k, label] of SKI_CATS) {
      if (!this.order.some((i) => skiCat(SKIS[i]) === k)) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.cat = k;
      b.textContent = label;
      b.addEventListener('click', () => {
        this.skiCat = k;
        this.refreshMenu();
      });
      $('skiCats').appendChild(b);
    }
    $('btnBuy').addEventListener('click', () => this.buySki());
    $('btnTrimx').addEventListener('click', () => this.buyTrimx());
    // 4WD tuning
    $('btnTune').addEventListener('click', () => this.openTune(true));
    $('btnTow').addEventListener('click', () => this.stepTow());
    $('tuDone').addEventListener('click', () => this.openTune(false));
    $('tuStock').addEventListener('click', () => {
      const base = SKIS[this.skiIndex];
      const st = stockTune(base);
      this.setTune({ ...st, manual: this.tuneOf(base).manual }, '');
    });
    $('tuLift').addEventListener('input', (e) => this.setTune({ lift: +e.target.value }, 'lift'));
    $('tuSoft').addEventListener('input', (e) => this.setTune({ soft: +e.target.value / 100 }, 'soft'));
    $('tuTyre').addEventListener('input', (e) => this.setTune({ tyre: +e.target.value }, 'tyre'));
    $('tuPsi').addEventListener('input', (e) => this.setTune({ psi: +e.target.value }, 'psi'));
    for (const b of $('tuBox').children) b.addEventListener('click', () => this.setTune({ manual: b.dataset.v === 'manual' }, 'box'));
    // maps (switching rebuilds the world: the page reloads into the new map)
    MAPS.forEach((m) => {
      const b = document.createElement('button');
      b.textContent = m.name.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
      b.dataset.map = m.id;
      b.addEventListener('click', () => this.switchMap(m.id));
      $('segMap').appendChild(b);
    });
    this.buildMissionList();
    const seg = (el, items, get, set) => {
      items.forEach((it, i) => {
        const b = document.createElement('button');
        b.textContent = it.name;
        b.addEventListener('click', () => {
          set(i);
          this.refreshMenu();
        });
        el.appendChild(b);
      });
      el._get = get;
    };
    this.spotIndex = 0;
    // (more buttons for the land spots: the rock crawl, Red Gully, the MX
    // track and the jump park)
    seg($('segSpot'), [...(MAP.spots || ['Lagoon', 'Wave zone', 'Race circle']), '', '', '', ''].map((name) => ({ name })), () => this.spotIndex, (i) => {
      this.spotIndex = i;
      if (this.isCar && MAP.carSpots && MAP.carSpots[i]) this.teleport(i);
      else this.teleport(['lagoon', 'zone', 'circle', 'drag'][i]);
    });
    this.setupAdmin(seg);
    this.setupHelper();
    this.syncHelperKey();
    if (this.hkeyCache) this.mp.setHelperKey(this.hkeyCache);
    const bars = $('vtsBars');
    for (let i = 0; i < 9; i++) {
      const b = document.createElement('i');
      if (i === 4) b.className = 'mid';
      bars.appendChild(b);
    }
    this.vtsBars = [...bars.children];

    $('btnRide').addEventListener('click', () => this.playClick());
    // the race teleporter: Z, or tap the RACE pointer
    $('circleDir').addEventListener('click', () => this.openRaces());
    $('jobDir').addEventListener('click', () => this.openRaces());
    $('raceGoClose').addEventListener('click', () => this.closeRaces());
    $('btnSchool').addEventListener('click', () => (isBike(SKIS[this.skiIndex]) ? this.openBikeSchool() : SKIS[this.skiIndex].car ? this.openSchool() : this.openSurfSchool()));
    $('helpBike').addEventListener('click', () => this.openBikeSchool(true));
    $('helpSurf').addEventListener('click', () => this.openSurfSchool());
    $('helpFirst').addEventListener('click', () => this.replayFirstRide());
    $('specStop').addEventListener('click', () => this.stopSpectate());
    $('specPrev').addEventListener('click', () => this.stepSpectate(-1));
    $('specNext').addEventListener('click', () => this.stepSpectate(1));
    $('btnReport').addEventListener('click', () => {
      const sel = $('repWho');
      if (!sel.value) return this.showHint('Pick who to report.', 2);
      const r = this.mp.report(sel.value, sel.options[sel.selectedIndex].dataset.name || '', $('repWhy').value);
      if (r === 'slow') this.showHint('One report a minute, thanks.', 2);
      else if (r === 'offline') this.showHint('Reports work when you are online.', 2);
      else {
        this.showHint('Thanks. The admin will see your report.', 2.5);
        $('mpStatus').textContent = 'Report sent. Thanks for keeping it friendly.';
      }
    });
    if (window.ResizeObserver) {
      new ResizeObserver(() => $('menu').style.setProperty('--ride-h', Math.ceil($('rideCard').offsetHeight) + 'px')).observe($('rideCard'));
      // (a phone on its side: the pointers under the buttons are kept as
      // narrow as the buttons, so they can't run over your cash)
      const btns = document.querySelector('#hud .hud-btns');
      if (btns) new ResizeObserver(() => { const w = btns.offsetWidth; if (w > 0) { $('hud').style.setProperty('--btns-w', w + 'px'); $('hud').style.setProperty('--btns-h', btns.offsetHeight + 'px'); } }).observe(btns);
    }
    this.setupTabs();
    this.riderUi = new RiderUI(this);
    this.news = new News(this);
    this.mapScreen = new MapScreen(this);
    // CUSTOMISE: everything you can wear, popped out beside your craft
    this.locker = new Locker(this);
    for (const id of ['btnLocker', 'btnLockerHero']) $(id).addEventListener('click', () => this.locker.open());
    this.buildStyleShop();
    $('btnHelp').addEventListener('click', () => ($('help').hidden = false));
    $('btnHelpClose').addEventListener('click', () => ($('help').hidden = true));
    this.setupSettings();
    // the web version's page links, and the note about what the browser keeps
    // (until it has been read; '2' because it says more since AdSense, so it
    // comes back once). Enter on one of them is not RIDE
    if ($('keepNote')) {
      this.input.away = () => this.state === 'menu' && scrollY > innerHeight / 2;
      $('keepNote').hidden = store.get('notice', '') === '2';
      $('keepOk').addEventListener('click', () => {
        store.set('notice', '2');
        $('keepNote').hidden = true;
        if (this.install) this.install.offer();
      });
      for (const id of ['siteLinks', 'keepNote', 'site']) $(id).addEventListener('keydown', (e) => e.stopPropagation());
    }
    $('btnPause').addEventListener('click', () => this.openMenu());
    $('btnCam').addEventListener('click', () => (this.surf.on ? this.surf.nextCam() : this.nextCam()));
    $('btnChat').addEventListener('click', () => ($('chat').classList.contains('open') ? this.closeChat() : this.openChat()));
    // (a phone: SEND and ✕ by the box, and tapping the water closes it too)
    if (this.mobile) {
      $('chatInput').placeholder = 'Say something';
      const place = () => this.placeChat();
      addEventListener('resize', place);
      if (window.visualViewport) for (const ev of ['resize', 'scroll']) visualViewport.addEventListener(ev, place);
    }
    for (const id of ['chatSend', 'chatX']) $(id).addEventListener('pointerdown', (e) => e.preventDefault());
    $('chatX').addEventListener('click', () => this.closeChat());
    $('chatSend').addEventListener('click', () => $('chatInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    this.canvas.addEventListener('pointerdown', () => $('chat').classList.contains('open') && this.closeChat());
    $('chatInput').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const r = this.mp.sendChat(e.target.value);
        if (r === 'slow') return this.showHint('Easy, one message at a time.', 1.4);
        if (r === 'offline') this.showHint('Chat works when you are online.', 2);
        if (r === 'muted') this.showHint('The admin has muted your chat for a bit.', 2.5);
        e.target.value = '';
        this.closeChat();
      } else if (e.key === 'Escape') this.closeChat();
    });
    $('btnRear').addEventListener('click', () => this.toggleLookBack());
    // (a phone: the buttons there's no room for drop down from •••)
    const more = (on) => {
      if (on) this.closeChat(); // (they drop down where it sits)
      $('hudMore').classList.toggle('open', on);
      $('btnMore').classList.toggle('on', on);
      $('btnMore').setAttribute('aria-expanded', String(on));
    };
    $('btnMore').addEventListener('click', () => more(!$('hudMore').classList.contains('open')));
    addEventListener('pointerdown', (e) => {
      if ($('hudMore').classList.contains('open') && !e.target.closest('#hudMore, #btnMore')) more(false);
    }, true);
    $('hudMore').addEventListener('click', () => setTimeout(() => more(false), 150));
    $('btnFoot').addEventListener('click', () => this.footToggle());
    $('btnSit').addEventListener('click', () => this.aboard.use());
    $('btnWheel').addEventListener('click', () => this.aboard.useWheel());
    $('btnSurf').addEventListener('click', () => this.surf.toggle());
    $('btnLineup').addEventListener('click', () => this.surf.lineup());
    $('btnTowIn').addEventListener('click', () => this.surf.callTow());
    $('btnSwap').addEventListener('click', () => (this.walker ? this.swapCraft() : this.trailerTab()));
    $('btnPhoto').addEventListener('click', () => this.photo.enter());
    $('btnAls').addEventListener('click', () => this.toggleAls());
    $('mpPublic').addEventListener('click', () => this.joinHere('public'));
    $('mpPrivate').addEventListener('click', () => this.joinHere('private'));
    $('mpLeave').addEventListener('click', () => this.toggleLobby(this.mp.lobbyId));
    $('mpMaps').addEventListener('click', () => this.mapScreen.open());
    $('btnInvite').addEventListener('click', () => this.invite.share());
    $('mpTitle').addEventListener('click', (e) => {
      e.currentTarget.blur(); // so Space keeps steering the game
      this.toggleBoard();
    });
    // (a phone: the list is a quick look that shuts itself; a touch on it keeps it open)
    for (const ev of ['scroll', 'pointerdown']) $('mpBoard').addEventListener(ev, () => (this.boardPeek = 8), { passive: true });
    $('mpBoard').addEventListener('click', (e) => {
      const li = e.target.closest('li');
      if (li && li.classList.contains('more')) this.setBoardMode('all');
      else if (li && li.classList.contains('less')) this.setBoardMode('top');
    });
    $('ideaText').addEventListener('keydown', (e) => e.stopPropagation());
    $('btnIdea').addEventListener('click', () => {
      const r = this.mp.idea($('ideaText').value);
      if (r === 'short') return this.showHint('Write a bit more first.', 2);
      if (r === 'slow') return this.showHint('One idea every 2 minutes, thanks.', 2);
      if (r === 'offline') return this.showHint('Ideas send when you are online.', 2);
      $('ideaText').value = '';
      this.showHint('Thanks! Barsa will see your idea.', 2.5);
    });
    $('mpName').addEventListener('change', (e) => {
      const lock = this.mp.nameLockedFor();
      if (lock > 0) {
        e.target.value = this.mp.nick;
        return this.showHint('The admin set your name. You can change it again in ' + Math.ceil(lock / 60000) + ' min.', 3);
      }
      if (this.mp.setNick(e.target.value) === 'kept') this.showHint("That name is kept for the game's admin. Pick another one.", 3.5);
      $('stageNick').textContent = (this.mp.nick || 'Rider').toUpperCase();
      e.target.value = this.mp.nick; // (a name the admin changed comes out as the new one)
      this.accounts.setNick(this.mp.nick);
    });
    $('mpName').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.target.blur();
      e.stopPropagation();
    });
    $('btnMute').addEventListener('click', () => this.toggleMute());
    this.refreshMenu();
    this.ui = {
      moorChip: $('moorChip'),
      speed: $('speed'), rpmFill: $('rpmFill'), rpmVal: $('rpmVal'), trimVal: $('trimVal'), pumpVal: $('pumpVal'), modeVal: $('modeVal'), boostVal: $('boostVal'),
      score: $('score'), best: $('best'), cash: $('cash'), live: $('live'),
      race: $('race'), raceTime: $('raceTime'), raceSub: $('raceSub'), raceGoal: $('raceGoal'), raceArrow: $('raceArrow'), drag: $('drag'), cops: $('cops'), job: $('job'), jobDir: $('jobDir'), jobArrow: $('jobArrow'), jobLbl: $('jobLbl'), jobDist: $('jobDist'), jobKey: $('jobKey'),
      raceResults: $('raceResults'), raceList: $('raceList'), circleDir: $('circleDir'), circleArrow: $('circleArrow'), circleDist: $('circleDist'), circleLbl: $('circleLbl'), circleKey: $('circleKey'), liveName: $('liveName'), livePts: $('livePts'), combo: $('combo'), pops: $('pops'),
      banner: $('banner'), hint: $('hint'), flash: $('flash'),
      zoneDir: $('zoneDir'), zoneArrow: $('zoneArrow'), zoneDist: $('zoneDist'), zoneLbl: $('zoneLbl'), zoneKeyTip: $('zoneKey'),
    };
    this.uiCache = {};
    this.career.visit(MAP.id);
    this.missionEvent('maps', Object.keys(this.career.data.stats.maps).length);
    this.missionEvent('owned', this.career.data.owned.length);
    this.refreshCareerUi();
    this.setupAccountUi();
    this.setupEndgameUi();
    this.accounts.init();
    // come from the old address: say so, inside the saves note if it is up
    // (it would cover the message)
    const hello = welcome(), note = $('keepNote');
    if (hello && note && !note.hidden) {
      const b = document.createElement('b');
      b.textContent = 'Welcome to jetski-rider.com! ' + hello[1] + '.';
      note.querySelector('p').prepend(b, document.createElement('br'));
    } else if (hello) this.toast(...hello, 0);
    this.invite.hello();
  }

  // ------------------------------------------------------------- style shop,
  // prestige and the weekly leaderboard (garage)
  // the STYLE tab: what you are wearing of each kind, as picture tiles. Each
  // one opens CUSTOMISE (locker.js) on that kind, where everything you own
  // and everything you can get is laid out. (Rebuilt when your collection or
  // what you wear changes.)
  buildStyleShop() {
    if (!this.locker) return;
    const shop = $('styleShop');
    const sum = this.locker.summary();
    let have = 0, all = 0;
    const key = sum.map((s) => s.kind + s.name + s.have + '/' + s.all + s.sw.style).join('|') + (this.mp ? this.mp.nick : '');
    for (const s of sum) {
      have += s.have;
      all += s.all;
    }
    const note = 'You own ' + have + ' of ' + all + ' · see what you can still get';
    if ($('styleNote').textContent !== note) $('styleNote').textContent = note;
    const n = have + '/' + all;
    if ($('lkOpenN').textContent !== n) $('lkOpenN').textContent = n;
    if (shop._key === key) return;
    shop._key = key;
    shop.textContent = '';
    for (const s of sum) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lk-slot';
      const sw = document.createElement('span');
      sw.className = 'lk-sw ' + s.sw.cls;
      sw.style.background = s.sw.style;
      if (s.sw.text) {
        const t = document.createElement('i');
        t.textContent = s.sw.text;
        t.style.color = s.sw.color;
        sw.append(t);
      }
      const txt = document.createElement('span');
      txt.className = 'lk-slot-txt';
      const k = document.createElement('small');
      k.textContent = s.title;
      const nm = document.createElement('b');
      nm.textContent = s.name;
      const c = document.createElement('i');
      c.textContent = s.have + ' of ' + s.all + ' owned';
      txt.append(k, nm, c);
      b.append(sw, txt);
      b.addEventListener('click', () => this.locker.open(s.kind));
      shop.append(b);
    }
  }

  setupEndgameUi() {
    this.buildStyleShop();
    $('btnOpenCrate').addEventListener('click', () => this.openCrate());
    $('btnBuyCrate').addEventListener('click', () => this.buyCrate());
    $('crateNext').addEventListener('click', () => this.openCrate(this.crateType));
    $('crateDone').addEventListener('click', () => this.closeCrate());
    $('crateWear').addEventListener('click', () => {
      const r = this.crateLast;
      if (r && r.kind) {
        this.career.wear(r.kind, r.it.id);
        this.afterStyle(r.kind);
      }
      this.closeCrate();
    });
    $('mstPreview').addEventListener('click', () => this.previewMastery());
    $('streakPreview').addEventListener('click', () => this.previewEarned(STREAK_WRAP));
    $('monthPreview').addEventListener('click', () => {
      const m = monthFor(dayNow());
      if (m) this.previewEarned(m.wrap);
    });
    $('scWear').addEventListener('click', () => this.closeShowcase(true));
    $('scLater').addEventListener('click', () => this.closeShowcase(false));
    $('scNext').addEventListener('click', () => {
      this.closeShowcase(false);
      this.openCrate(this.crateType);
    });
    $('btnOpenElite').addEventListener('click', () => this.openCrate('elite'));
    $('btnBuyElite').addEventListener('click', () => this.buyCrate('elite'));
    $('pinCrates').addEventListener('click', () => {
      if (this.career.data.elite > 0) this.openCrate('elite');
      else if (this.career.data.crates > 0) this.openCrate();
      else {
        this.showTab('style');
        this.showHint('Ride for 15 minutes for a free crate, earn them from mastery, the trick book and challenges, or buy one here.', 4);
      }
    });
    $('pinMastery').addEventListener('click', () => {
      this.showTab('garage');
      this.previewMastery();
    });
    $('btnPrestige').addEventListener('click', () => {
      const b = $('btnPrestige');
      if (!b.classList.contains('arm')) {
        b.classList.add('arm');
        b.textContent = 'SURE? BACK TO LEVEL 1 · +10% CASH';
        setTimeout(() => {
          b.classList.remove('arm');
          this.refreshLevelUi();
        }, 4000);
        return;
      }
      if (this.career.prestige()) this.toast('PRESTIGE ★' + this.career.data.pr, 'Back to level 1 with +' + this.career.data.pr * 10 + '% cash for good', 0);
      b.classList.remove('arm');
      this.refreshLevelUi();
    });
    for (const b of $('boardTabs').children) {
      b.addEventListener('click', () => {
        this.boardKind = b.dataset.b;
        this.refreshBoardUi();
      });
    }
    for (const b of $('boardMxCls').children) {
      b.addEventListener('click', () => {
        this.boardMx = b.dataset.c;
        this.refreshBoardUi();
      });
    }
    for (const b of $('boardSpan').children) {
      b.addEventListener('click', () => {
        this.boardAll = b.dataset.s === 'all';
        this.refreshBoardUi();
      });
    }
    for (const b of $('boardSurfCls').children) {
      b.addEventListener('click', () => {
        this.boardSurf = b.dataset.c;
        this.refreshBoardUi();
      });
    }
    this.refreshStyleUi();
    this.refreshLevelUi();
    this.refreshDailyUi();
  }

  afterStyle(kind) {
    if (kind !== 'tag') this.buildSki();
    this.refreshMenu();
  }

  // ------------------------------------------------------------- crates
  refreshCrateUi() {
    const C = this.career;
    const n = C.data.crates;
    $('crateCount').textContent = n;
    $('btnOpenCrate').disabled = n < 1;
    $('btnBuyCrate').textContent = 'BUY ' + money(CRATE_PRICE);
    $('btnBuyCrate').disabled = C.cash < CRATE_PRICE;
    const left = Math.max(0, Math.ceil((CRATE_EVERY - C.data.play) / 60));
    $('crateNote').textContent = 'Next free crate in ' + left + ' min of riding · also from mastery, the trick book and challenges';
    $('cratePanel').classList.toggle('has', n > 0);
    const e = C.data.elite;
    $('eliteCount').textContent = e;
    $('btnOpenElite').disabled = e < 1;
    $('btnBuyElite').textContent = 'BUY ' + money(ELITE_PRICE);
    $('btnBuyElite').disabled = C.cash < ELITE_PRICE;
    $('eliteNote').textContent = 'No commons, far better odds, the only real shot at MYTHIC wraps · free when you master a ski or reach GOLD, DIAMOND or LEGEND, and every ' + ELITE_EVERY + 'th free crate';
    $('elitePanel').classList.toggle('has', e > 0);
  }

  buyCrate(type = 'normal') {
    if (!this.career.buyCrate(type)) return this.toast('NOT YET', (type === 'elite' ? 'An Elite crate costs ' + money(ELITE_PRICE) : 'A crate costs ' + money(CRATE_PRICE)), 0);
    this.audio.cash?.();
    this.refreshCrateUi();
    this.refreshMenu();
  }

  openCrate(type = 'normal') {
    const C = this.career;
    const key = type === 'elite' ? 'elite' : 'crates';
    if (C.data[key] < 1) {
      this.closeCrate();
      return this.toast('NO ' + (type === 'elite' ? 'ELITE ' : '') + 'CRATES', 'Ride, master skis and finish the trick book to earn more, or buy one', 0);
    }
    const r = C.openCrate(undefined, type);
    this.crateLast = r;
    this.crateType = type;
    const box = $('crateBox');
    const res = $('crateResult');
    $('crateOpen').hidden = false;
    $('crateOpen').classList.toggle('elite', type === 'elite');
    res.hidden = true;
    box.className = 'crate-big shaking' + (type === 'elite' ? ' elite' : '');
    box.style.setProperty('--rar', RARITY[r.rarity].color);
    clearTimeout(this.crateT);
    this.crateT = setTimeout(() => {
      box.className = 'crate-big burst ' + r.rarity + (type === 'elite' ? ' elite' : '');
      $('crateRarity').textContent = RARITY[r.rarity].name + (r.dupe ? ' · DUPLICATE' : '');
      $('crateRarity').style.color = RARITY[r.rarity].color;
      const kinds = { wrap: r.it && r.it.paint ? 'Animated ski wrap' : 'Ski wrap', jet: 'Jet colour', dec: 'Animated decal', glow: 'Underglow', fit: 'Rider outfit', tag: 'Name tag colour' };
      $('crateName').textContent = r.it ? r.it.name : money(r.cash);
      $('crateKind').textContent = r.it ? kinds[r.kind] + (r.dupe ? ' (already yours: ' + money(r.cash) + ' instead)' : '') : 'Cash';
      $('crateWear').hidden = !r.it || r.dupe;
      $('crateNext').hidden = C.data[key] < 1;
      res.hidden = false;
      res.style.setProperty('--rar', RARITY[r.rarity].color);
      this.audio.cash?.();
      this.input.rumble(0.4, r.rarity === 'legendary' ? 1 : 0.5, 220);
      if (r.it && !r.dupe) this.buildStyleShop();
      this.refreshCrateUi();
      this.refreshMenu();
      // a new wrap: show it off on your ski
      if (r.kind === 'wrap' && !r.dupe) {
        clearTimeout(this.crateT2);
        this.crateT2 = setTimeout(() => this.showcase(r.it.id, { kicker: RARITY[r.rarity].name + ' WRAP', sub: (r.it.paint ? 'Animated wrap' : 'Ski wrap') + ' · from ' + (type === 'elite' ? 'an Elite crate' : 'a mystery crate'), rarity: r.rarity, owned: true, next: true }), r.rarity === 'mythic' ? 2200 : 1500);
      }
    }, r.rarity === 'mythic' ? 2600 : r.rarity === 'legendary' ? 1900 : 1300);
  }

  closeCrate() {
    clearTimeout(this.crateT);
    clearTimeout(this.crateT2);
    $('crateOpen').hidden = true;
  }

  // ------------------------------------------------------------- mastery (garage)
  refreshMasteryUi() {
    const spec = SKIS[this.skiIndex];
    const C = this.career;
    const m = C.mastery(spec.id);
    const w = masteryWrapOf(spec.id);
    $('mastery').hidden = !C.owns(spec.id) || !w;
    if (!w) return;
    const T = this.masteryNow(spec.id, m);
    $('mstLv').textContent = 'SKI MASTERY · ' + (T.at ? T.at.name : m.max ? 'MASTERED' : 'M' + m.lv + ' of ' + MASTERY_MAX);
    this.renderPips($('mstPips'), m);
    $('mstNext').textContent = m.top ? '' : T.next ? Math.floor(m.xp).toLocaleString() + ' / ' + T.next.xp.toLocaleString() + ' to ' + T.next.name : Math.round(m.into).toLocaleString() + ' / ' + m.need.toLocaleString() + ' to M' + (m.lv + 1);
    $('mstSwatch').style.setProperty('--sw', T.color);
    $('mstReward').textContent = m.top ? T.wrap.name + ' is yours: wear it in STYLE' : T.next ? T.next.name + ': ' + T.wrap.name + ' · ' + money(T.next.pay) + ' · ' + T.next.elite + (T.next.elite > 1 ? ' Elite crates' : ' Elite crate') : 'M10 reward: ' + w.name + ' · animated wrap';
    $('mstPreview').textContent = this.previewWrap === T.wrap.id ? 'PREVIEWING…' : m.top ? 'WEAR IT' : 'PREVIEW';
    $('mastery').classList.toggle('done', m.max);
    $('mastery').dataset.tier = m.tier;
  }

  // Where this craft's mastery stands: at (the tier it holds, or null), next
  // (the tier it is riding toward, or null below MASTERED and at LEGEND),
  // wrap (what it is riding toward, or at LEGEND what it holds) and color
  // (that wrap's, or the tier's).
  masteryNow(skiId, m = this.career.mastery(skiId)) {
    const at = m.tier ? MASTERY_TIERS[m.tier - 1] : null;
    const next = m.max && !m.top ? MASTERY_TIERS[m.tier] : null;
    const base = masteryWrapOf(skiId);
    const wrap = (m.max && tierWrapOf(skiId, Math.min(MASTERY_TIERS.length, m.tier + 1))) || base;
    const color = next ? next.color : at ? at.color : base ? '#' + new THREE.Color(base.paint.c).getHexString() : '#ffc531';
    return { at, next, wrap, color };
  }

  // ten pips: full for each level, the next one filling up. Past MASTERED
  // the same ten fill again toward the next tier, in that tier's colour
  // (data-t: the tier being ridden toward; LEGEND itself is all ten).
  renderPips(el, m) {
    if (el.children.length !== MASTERY_MAX) {
      el.textContent = '';
      for (let i = 0; i < MASTERY_MAX; i++) el.appendChild(document.createElement('i'));
    }
    const t = !m.max ? 0 : Math.min(MASTERY_TIERS.length, m.tier + 1);
    if (el.dataset.t !== String(t)) el.dataset.t = t;
    const at = m.top ? MASTERY_MAX : m.max ? (m.into / m.need) * MASTERY_MAX : m.lv + m.into / m.need;
    const full = Math.floor(at + 1e-9);
    [...el.children].forEach((p, i) => {
      const c = i < full ? 'on' : i === full ? 'part' : '';
      if (p.className !== c) p.className = c;
      p.style.setProperty('--p', i === full ? (at - full).toFixed(3) : '0');
    });
  }

  // next to RIDE: your crates and this ski's mastery, always in view
  refreshPlaySide() {
    const C = this.career;
    if (this.pass) this.pass.refresh();
    const n = C.data.crates;
    const e = C.data.elite;
    $('pinCrateN').textContent = n + e;
    $('pinCrates').classList.toggle('has', n + e > 0);
    $('pinCrates').classList.toggle('elite', e > 0);
    $('pinCrateOpen').textContent = n + e > 0 ? 'OPEN' : 'GET';
    const left = Math.max(0, Math.ceil((CRATE_EVERY - C.data.play) / 60));
    $('pinCrateNote').textContent = e > 0 ? e + ' ELITE' + (n ? ' + ' + n + ' mystery' : '') + ' to open!' : n > 0 ? n + (n === 1 ? ' crate' : ' crates') + ' to open!' : 'Free one in ' + left + ' min of riding';
    const spec = SKIS[this.skiIndex];
    const w = masteryWrapOf(spec.id);
    const show = !!w && C.owns(spec.id);
    $('pinMastery').hidden = !show;
    if (show) {
      const m = C.mastery(spec.id);
      const T = this.masteryNow(spec.id, m);
      $('pinMstLv').textContent = T.at ? '★ ' + T.at.name : m.max ? '★ MASTERED' : 'MASTERY M' + m.lv;
      $('pinMstSki').textContent = spec.name;
      this.renderPips($('pinMstPips'), m);
      $('pinMstReward').textContent = m.top ? T.wrap.name + ' unlocked' : T.next ? T.next.name + ': ' + T.wrap.name : 'M10: ' + w.name + ' (animated wrap)';
      $('pinMastery').style.setProperty('--sw', T.color);
      $('pinMastery').dataset.tier = m.tier;
    }
  }

  // on the water: the mastery chip and the crate chip
  refreshHudProg(bump) {
    const C = this.career;
    const spec = SKIS[this.skiIndex];
    const w = masteryWrapOf(spec.id);
    const chip = $('mstChip');
    chip.hidden = !w || !C.owns(spec.id);
    if (!chip.hidden) {
      const m = C.mastery(spec.id);
      const T = this.masteryNow(spec.id, m);
      $('mstChipLv').textContent = m.max ? '★' : 'M' + m.lv;
      this.renderPips($('mstChipPips'), m);
      $('mstChipNext').textContent = m.top ? T.at.name : T.next ? 'to ' + T.next.name : 'M10: ' + w.name;
      chip.style.setProperty('--sw', T.color);
      if (chip.dataset.tier !== String(m.tier)) chip.dataset.tier = m.tier;
      if (bump === 'mastery') {
        chip.classList.remove('bump');
        void chip.offsetWidth;
        chip.classList.add('bump');
      }
    }
    const cc = $('crateChip');
    const n = C.data.crates + C.data.elite;
    cc.classList.toggle('elite', C.data.elite > 0);
    cc.hidden = n < 1;
    $('crateChipN').textContent = n;
    if (bump === 'crate') {
      cc.classList.remove('bump');
      void cc.offsetWidth;
      cc.classList.add('bump');
    }
  }

  // ------------------------------------------------------------- showcase
  // A new wrap, shown off on your ski with the camera circling it.
  // o: { kicker, sub, rarity, trial, owned, next }
  showcase(id, o = {}) {
    const w = itemOf('wrap', id);
    if (!w) return;
    this.closeCrate();
    this.showcaseOn = { id, t: 0 };
    this.previewWrap = id;
    this.buildSki();
    $('scKicker').textContent = o.kicker || 'NEW WRAP UNLOCKED';
    $('scName').textContent = w.name;
    const col = o.color || (o.rarity ? RARITY[o.rarity].color : '#ffc531');
    $('showcase').style.setProperty('--rar', col);
    $('scSub').textContent = o.sub || (w.paint ? 'Animated wrap' : 'Ski wrap');
    $('scWear').hidden = !o.owned;
    $('scNext').hidden = !o.next || this.career.data[this.crateType === 'elite' ? 'elite' : 'crates'] < 1;
    $('scLater').textContent = o.owned ? 'LATER' : 'OK';
    $('showcase').hidden = false;
    document.body.classList.add('showcasing');
    this.cam.scOrbit = this.cam.orbit;
  }

  // A wrap won out on the water is shown off once you are free: the reveal
  // holds your controls, so it waits out a police chase, a race or a drag
  // run, where the police and the clock would carry on without you.
  showcaseSoon(id, o, wait = 1200) {
    setTimeout(() => {
      const held = this.state === 'ride' && (this.cops.active || this.race.state === 'run' || this.race.state === 'grid' || this.drag.state !== 'idle' || !!(this.mxRace && this.mxRace.busy()));
      if (held) this.showcaseSoon(id, o, 1000);
      else this.showcase(id, o);
    }, wait);
  }

  closeShowcase(wear) {
    if (!this.showcaseOn) return;
    const id = this.showcaseOn.id;
    this.showcaseOn = null;
    this.previewWrap = null;
    $('showcase').hidden = true;
    document.body.classList.remove('showcasing');
    if (wear && this.career.hasCos('wrap', id)) {
      this.career.wear('wrap', id);
      this.afterStyle('wrap');
    } else this.buildSki();
    if (this.state === 'ride') this.snapCamera();
  }

  // the camera circling close round the ski during a showcase
  showcaseCamera(dt) {
    const p = this.phys;
    const c = this.cam;
    c.scOrbit = (c.scOrbit || 0) + dt * 0.45;
    const r = 4.4;
    const cam = this.camera;
    cam.position.set(p.px + Math.cos(c.scOrbit) * r, p.py + 1.25, p.pz + Math.sin(c.scOrbit) * r);
    const wh = this.world.waterHeight(cam.position.x, cam.position.z, p.time);
    if (cam.position.y < wh + 0.5) cam.position.y = wh + 0.5;
    cam.up.set(0, 1, 0);
    cam.lookAt(p.px, p.py + 0.45, p.pz);
    if (Math.abs(cam.fov - 46) > 0.01) {
      cam.fov = 46;
      cam.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------- trials
  // The admin can give a rider any wrap to try for two minutes.
  startTrial(id) {
    const w = itemOf('wrap', id);
    if (!w) return;
    this.trial = { id, until: performance.now() + 120000 };
    this.buildSki();
    this.showcase(id, { kicker: 'THE ADMIN GAVE YOU A WRAP', sub: 'Yours to try for 2 minutes · everyone online sees it', rarity: w.crate || null });
  }

  tickTrial() {
    const t = this.trial;
    const chip = $('trialChip');
    if (!t) {
      if (!chip.hidden) chip.hidden = true;
      return;
    }
    const left = Math.max(0, t.until - performance.now());
    if (left <= 0) {
      const w = itemOf('wrap', t.id);
      this.trial = null;
      this.buildSki();
      chip.hidden = true;
      const wSki = w.mastery ? SKIS.find((k) => k.id === w.mastery) : null;
      const how = wSki ? (wSki.retired && !this.career.owns(wSki.id) ? '' : w.tier ? 'Take the ' + wSki.name + ' to ' + MASTERY_TIERS[w.tier - 1].name + ' to unlock it' : 'Master the ' + wSki.name + ' to unlock it') : w.crate ? 'Find it in mystery crates' : w.earn ? 'Win it: ' + this.howEarned(w).toLowerCase() : w.price ? 'Buy it in STYLE' : '';
      this.toast('TRIAL OVER', w.name + (how ? ' · ' + how : ''), 0);
      return;
    }
    chip.hidden = false;
    const w = itemOf('wrap', t.id);
    if ($('trialName').textContent !== w.name) $('trialName').textContent = w.name;
    const sec = Math.ceil(left / 1000);
    const txt = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    if ($('trialTime').textContent !== txt) $('trialTime').textContent = txt;
  }

  // what you look like to everyone else (a trial wrap counts)
  lookEq() {
    const eq = this.career.data.eq;
    return this.trial ? { ...eq, wrap: this.trial.id } : eq;
  }

  previewMastery() {
    const spec = SKIS[this.skiIndex];
    if (!masteryWrapOf(spec.id)) return;
    // (what it is riding toward: its own wrap, then each tier's edition of it)
    const w = this.masteryNow(spec.id).wrap;
    if (this.career.hasCos('wrap', w.id)) {
      this.career.wear('wrap', w.id);
      this.afterStyle('wrap');
      return;
    }
    this.previewWrap = w.id;
    this.buildSki();
    this.refreshMasteryUi();
    clearTimeout(this.previewT);
    this.previewT = setTimeout(() => {
      this.previewWrap = null;
      this.buildSki();
      this.refreshMasteryUi();
    }, 9000);
  }

  // ------------------------------------------------------------- the book
  refreshBookUi() {
    const C = this.career;
    const done = C.data.book;
    const wrap = $('bookPages');
    wrap.textContent = '';
    let n = 0, all = 0;
    for (const page of BOOK) {
      const card = document.createElement('div');
      card.className = 'book-page';
      const got = page.entries.filter((e) => done.includes(page.map + ':' + e.id)).length;
      n += got;
      all += page.entries.length;
      if (got === page.entries.length) card.classList.add('done');
      if (page.map === MAP.id) card.classList.add('here');
      const h = document.createElement('div');
      h.className = 'book-head';
      const t = document.createElement('b');
      t.textContent = page.title;
      const c = document.createElement('small');
      c.textContent = got === page.entries.length ? 'COMPLETE' : got + ' / ' + page.entries.length + ' · ' + money(BOOK_PAGE_PAY) + ' + crate';
      h.append(t, c);
      const ul = document.createElement('ul');
      for (const e of page.entries) {
        const li = document.createElement('li');
        li.textContent = e.text;
        if (done.includes(page.map + ':' + e.id)) li.className = 'got';
        ul.appendChild(li);
      }
      card.append(h, ul);
      wrap.appendChild(card);
    }
    $('bookCount').textContent = n + ' / ' + all + ' tricks';
    const ol = $('chalList');
    ol.textContent = '';
    let cd = 0;
    for (const ch of CHALLENGES) {
      const li = document.createElement('li');
      const ok = C.chalDone(ch.id);
      if (ok) {
        li.className = 'done';
        cd++;
      }
      const a = document.createElement('span');
      a.textContent = ch.text;
      const b = document.createElement('b');
      b.textContent = ok ? 'DONE' : money(ch.pay) + ' + ' + ch.crates + (ch.crates > 1 ? ' crates' : ' crate');
      li.append(a, b);
      ol.appendChild(li);
    }
    $('chalCount').textContent = cd + ' / ' + CHALLENGES.length + ' done';
  }

  // (what you wear or own changed: the STYLE tab's tiles, and CUSTOMISE if it is open)
  refreshStyleUi() {
    this.buildStyleShop();
    if (this.locker) this.locker.refresh();
  }

  // ------------------------------------------------------------- account
  setupAccountUi() {
    const A = this.accounts;
    const box = $('authBox');
    const msg = (t, kind = '') => {
      $('authMsg').textContent = t;
      $('authMsg').className = 'auth-msg ' + kind;
    };
    const busy = (on) => {
      for (const id of ['authSignUp', 'authLogIn', 'authForgot']) $(id).disabled = on;
    };
    const go = async (how) => {
      const email = $('authEmail').value;
      const pass = $('authPass').value;
      if (!email) return msg('Type your email.', 'bad');
      if (how !== 'forgot' && pass.length < 6) return msg('Passwords are at least 6 characters.', 'bad');
      busy(true);
      msg(how === 'up' ? 'Making your account…' : how === 'in' ? 'Logging in…' : 'Sending…');
      try {
        if (how === 'up') await A.signUp(email, pass);
        else if (how === 'in') await A.logIn(email, pass);
        else {
          await A.resetPassword(email);
          msg('Check your email for a link to set a new password.' + (CLOUD && isSchool(email) ? ' Schools often block it: if you added a backup email, look there too, or ask the admin for a link.' : ''), 'good');
          busy(false);
          return;
        }
        $('authPass').value = '';
        box.hidden = true;
        this.toast(how === 'up' ? 'ACCOUNT MADE' : 'WELCOME BACK', how === 'up' ? 'Your progress now saves to your account' : 'Your progress is loaded', 0);
      } catch (e) {
        msg(authError(e), 'bad');
      }
      busy(false);
    };
    $('authForm').addEventListener('submit', (e) => {
      e.preventDefault();
      go('up');
    });
    $('authLogIn').addEventListener('click', () => go('in'));
    $('authForgot').addEventListener('click', () => go('forgot'));
    $('authClose').addEventListener('click', () => (box.hidden = true));
    this.backupBox = new BackupBox(this);
    for (const id of ['authEmail', 'authPass']) $(id).addEventListener('keydown', (e) => e.stopPropagation());
    $('btnAccount').addEventListener('click', async () => {
      if (A.state === 'in' || A.state === 'offline') {
        await A.logOut().catch(() => {});
        this.toast('LOGGED OUT', 'Playing as a guest on this device', 0);
      } else {
        msg('');
        box.hidden = false;
        $('authEmail').focus();
      }
    });
  }

  // riders online right now (everyone connected, all lobbies and maps); the
  // admin also sees how many have ever played
  refreshRiderStats() {
    const mp = this.mp;
    const online = mp.room && mp.status === 'ready' ? mp.room.peers().filter((p) => p.kind === 'viewer').length : 0;
    const t = online ? online.toLocaleString() + ' online now' : '';
    if ($('mpStats').textContent !== t) $('mpStats').textContent = t;
    {
      const sel = $('repWho');
      const list = mp.online();
      const key = list.map((o) => o.peer + o.name).join('|');
      if (sel._key !== key && document.activeElement !== sel) {
        sel._key = key;
        const keep = sel.value;
        sel.textContent = '';
        if (!list.length) sel.append(new Option('Nobody online', ''));
        for (const o of list) {
          const op = new Option(o.name, o.peer);
          op.dataset.name = o.name;
          sel.append(op);
        }
        if (list.some((o) => o.peer === keep)) sel.value = keep;
      }
    }
    if (this.adm) this.adm.refreshMp(online);
  }

  onAccount() {
    const A = this.accounts;
    this.syncHelperKey();
    if (this.ui) this.buildStyleShop();
    const el = $('account');
    el.hidden = A.state === 'off' || A.state === 'cg';
    el.classList.toggle('guest', A.state === 'guest');
    const t = $('accountText');
    t.textContent = '';
    if (A.state === 'in' || A.state === 'offline') {
      const b = document.createElement('b');
      b.textContent = A.email || 'your account';
      t.append(A.state === 'offline' ? 'Offline · ' : A.saving ? 'Saving · ' : 'Saved to ', b);
      t.title = A.email;
      $('btnAccount').textContent = 'LOG OUT';
      // your online name follows your account
      if (A.nick && A.nick !== this.mp.nick) {
        this.mp.setNick(A.nick);
        $('mpName').value = this.mp.nick;
        // a name the admin set wins over the one saved in the account
        if (this.mp.nick !== A.nick) this.accounts.setNick(this.mp.nick);
      }
    } else {
      t.textContent = A.state === 'loading' ? 'Loading your account…' : 'Guest (saved on this device)';
      $('btnAccount').textContent = 'SIGN UP / LOG IN';
    }
    $('btnAccount').hidden = A.state === 'loading';
    if (this.backupBox) this.backupBox.refresh();
    this.refreshRiderStats();
    // a different save: make sure the ski you are on is one you own
    // (A.swapped: the server sent a different one back)
    if (this.careerKey !== this.career.key || A.swapped) {
      this.careerKey = this.career.key;
      A.swapped = false;
      if (this.spec.id === this.lentId) this.buildSki(); // (on a lent craft: it stays lent)
      else if (!this.career.owns(this.spec.id)) this.selectSki(SKIS.findIndex((s) => s.id === START_SKI));
      else {
        this.spec = this.tuned(SKIS[this.skiIndex]);
        this.buildSki();
      }
      this.refreshCareerUi();
      this.refreshMenu();
    }
    this.claimTiers();
  }

  // ------------------------------------------------------------- menu tabs
  setupTabs() {
    let last = 'garage';
    try {
      last = kv.getItem('jetski-rider-tab') || 'garage';
    } catch {
      /* ignore */
    }
    // (PASS, SHOP and SURF SHOP are not tabs: each opens a screen of its own, passui.js and surfshop.js)
    for (const b of $('menuTabs').children) b.addEventListener('click', () => this.showTab(b.dataset.pop || b.dataset.tab));
    this.showTab(last === 'pass' || last === 'shop' ? 'garage' : last);
  }

  showTab(name) {
    // (the season pass and the Pearl shop have screens of their own: passui.js)
    if ((name === 'pass' || name === 'shop') && this.pass) return void this.pass.show(name);
    if (name === 'surf' && this.surfShop) return void this.surfShop.open();
    if (!document.querySelector('.tab[data-tab="' + name + '"]')) name = 'garage';
    this.menuTab = name;
    $('menu').dataset.tab = name;
    for (const b of $('menuTabs').children) b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false');
    // (the strip of tabs scrolls sideways when it does not fit: keep the one you are on in sight)
    const strip = $('menuTabs'), on = strip.querySelector('[aria-selected="true"]');
    if (on && strip.scrollWidth > strip.clientWidth + 1) strip.scrollLeft += on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2;
    for (const t of document.querySelectorAll('.tab-body .tab')) t.hidden = t.dataset.tab !== name;
    document.querySelector('.tab-body').scrollTop = 0;
    try {
      kv.setItem('jetski-rider-tab', name);
    } catch {
      /* ignore */
    }
    if (name === 'progress') {
      this.boardAt = 0;
      this.refreshBoardUi();
    }
  }

  // The big PLAY button (and Enter, and the pad's menu button): the map
  // screen, every time. Once you have ridden, the map you are on is already
  // picked there and its button is RESUME, so carrying on is one more press.
  // (Escape goes straight back to the ride, and so does this in Track School,
  // whose lesson says to press it.)
  playClick() {
    if (!this.hasRidden || (this.school && this.school.on) || this.carPreview || !this.career.owns(this.spec.id) || params.get('autostart') || params.get('nopick')) return this.rideClick();
    this.mapScreen.open(MAP.id);
  }

  // Everything else that starts a ride (the schools, GO on the ways to earn):
  // back on the water if you were riding; the first time, the map screen
  rideClick() {
    step('press');
    // the 4WDs live on the coast: take this one there
    if (this.carPreview) {
      if (this.career.owns(this.spec.id)) store.set('ski-id', this.spec.id);
    if (this.spec.car && !isBike(this.spec) && this.career.owns(this.spec.id)) store.set('car-id', this.spec.id);
      return this.switchMap('coast');
    }
    if (!this.career.owns(this.spec.id)) return this.ride();
    // (a mate's invite link: straight into their lobby)
    if (this.invite.to && !this.hasRidden) return this.invite.go();
    // (?nopick=1: straight on the water, for the test tools)
    if (this.hasRidden || params.get('autostart') || params.get('nopick')) return this.ride();
    this.mapScreen.open();
  }

  // ------------------------------------------------------------ the map screen
  mapTitleOf(id) {
    return mapTitleOf(id);
  }

  // (BACK on the map screen: changed your mind, so PLAY is just PLAY again, no school)
  mapBack() {
    this.afterRide = null;
    if (this.firstRide) this.firstRide.force = false;
    if (this.bikeSchool) this.bikeSchool.force = false;
    this.surfSchool.want = false;
    this.schoolPending = false;
  }

  // riders on each map right now: { ready, connecting, total, at: { bay: 3, ... } }
  mapRiders() {
    const mp = this.mp;
    return { ready: mp.status === 'ready' && !!mp.room, connecting: mp.status === 'connecting', ...mp.mapCounts() };
  }

  // Can this leaderboard be read yet? Each map's trick board, and the lap
  // boards of the three newest maps, came with the map lobbies: a server
  // from before them does not have those.
  boardReady(board) {
    return FIRST_BOARDS.includes(board) || this.mp.mapsMode();
  }

  // The map screen's PLAY (how: 'public', with everyone on that map),
  // RIDE SOLO ('solo') or PRIVATE LOBBY ('private', for mates with the
  // link). Another map than this one loads first, then carries on from here.
  // 'resume': carry on exactly where you were, in the lobby you were in.
  async playMap(id, how) {
    const mp = this.mp;
    if (id !== MAP.id) {
      try {
        sessionStorage.setItem(GO_KEY, JSON.stringify({ map: id, how, t: Date.now() }));
      } catch {
        /* no storage: they press PLAY again there */
      }
      return this.switchMap(id);
    }
    if (how === 'resume') {
      // (nothing to change)
    } else if (how === 'solo') {
      if (mp.lobbyId) await mp.leaveLobby();
    } else {
      // (the page has only just loaded: give the connection a moment)
      const t0 = performance.now();
      while (mp.status === 'connecting' && performance.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 150));
      const was = mp.lobbyId;
      const r = await mp.joinMap(MAP.id, how);
      if (r === 'kicked') return this.mapScreen.note('The admin removed you from the lobbies. Try again in ' + Math.ceil(mp.kickedFor() / 60000) + ' min, or ride solo.');
      if (r === 'full') return this.mapScreen.note(how === 'private' ? 'Every private lobby is taken right now. Try again in a moment.' : mapTitle() + ' is full right now. Ride solo, or pick another map.');
      if (r === 'ok' && mp.lobbyId !== was) this.lobbySpot();
      if (r === 'ok' && how === 'private' && mp.lobbyId !== was) this.afterJoin = 'private';
      if (r !== 'ok') this.showHint('Could not reach the lobby right now, so you are riding solo.', 3);
    }
    if (this.state !== 'menu') return;
    this.mapScreen.close();
    this.ride();
    // a private lobby is only any use with mates in it: hand over the link
    if (this.afterJoin === 'private') {
      this.afterJoin = null;
      this.invite.share();
    }
  }

  switchMap(id) {
    if (id === MAP.id) return;
    store.set('map', id);
    $('loadText').textContent = mapById(id).load;
    $('loading').classList.remove('done');
    $('menu').hidden = true;
    setTimeout(() => {
      if (params.has('map')) {
        params.set('map', id);
        location.search = params.toString();
      } else location.reload();
    }, 60);
  }

  buildMissionList() {
    const ol = $('missionList');
    ol.textContent = '';
    this.missionEls = MISSIONS.map((m) => {
      const li = document.createElement('li');
      const t = document.createElement('span');
      t.textContent = m.text;
      const p = document.createElement('b');
      p.textContent = money(m.pay);
      li.append(t, p);
      ol.appendChild(li);
      return li;
    });
  }

  refreshMenu() {
    const s = this.spec;
    const C = this.career;
    // (the list shows the kind you're on, until you pick another kind)
    if (this._catFor !== this.skiIndex) {
      this._catFor = this.skiIndex;
      this.skiCat = skiCat(SKIS[this.skiIndex]);
    }
    for (const b of $('skiCats').children) b.setAttribute('aria-pressed', b.dataset.cat === this.skiCat ? 'true' : 'false');
    for (const b of $('skiList').children) {
      if (!b.dataset.i) continue;
      const i = +b.dataset.i;
      const sk = SKIS[i];
      const own = C.owns(sk.id);
      b.hidden = !this.inGarage(sk) || skiCat(sk) !== this.skiCat;
      b.setAttribute('aria-selected', i === this.skiIndex ? 'true' : 'false');
      b.classList.toggle('locked', !own);
      const pr = b.querySelector('.price');
      const mst = own ? C.mastery(sk.id) : null;
      const t = sk.admin ? 'ADMIN' : own ? (mst.tier ? '★ ' + MASTERY_TIERS[mst.tier - 1].name : mst.max ? '★ MASTERED' : mst.lv ? 'M' + mst.lv : 'OWNED') : money(sk.price);
      if (pr.textContent !== t) pr.textContent = t;
      const tier = String(own && !sk.admin ? mst.tier : 0);
      if (pr.dataset.tier !== tier) pr.dataset.tier = tier;
      pr.classList.toggle('owned', own);
    }
    // buy / owned: a craft you don't own has BUY in the ride card, where RIDE
    // goes, so it is in sight on any screen without scrolling
    const own = C.owns(s.id);
    const short = own ? 0 : s.price - C.cash;
    $('btnBuy').hidden = own;
    $('btnRide').hidden = !own;
    $('rcLbl').textContent = own ? 'YOUR RIDE' : 'FOR SALE';
    if (!own) {
      $('btnBuy').textContent = 'BUY ' + money(s.price);
      $('btnBuy').disabled = short > 0;
      $('btnBuy').classList.toggle('long', money(s.price).length > 9);
    }
    // TRIM-X
    const base = SKIS[this.skiIndex];
    const tb = trimxBase(base);
    $('trimxRow').hidden = tb < 0;
    if (tb >= 0) {
      const cur = C.trimx(base);
      $('trimxVal').textContent = cur === 0 ? 'Stock trim' : TRIMX[cur].name.replace('TRIM-X ', '') + (cur === tb && tb > 0 ? ' (built in)' : '');
      const next = TRIMX[cur + 1];
      const btn = $('btnTrimx');
      btn.hidden = !next || !own;
      if (next) {
        btn.textContent = (cur === 0 ? 'STAGE 1 ' : 'STAGE 2 ') + money(next.price);
        btn.disabled = next.price > C.cash;
        btn.title = cur === 0 ? 'More trim range for a proper rooster tail' : 'Even more trim for a massive rooster tail';
      }
    }
    // 4WD tuning
    const tOn = !!s.car && !isBike(s) && own;
    if (!tOn) $('tunePanel').hidden = true;
    $('tuneRow').hidden = !tOn || !$('tunePanel').hidden;
    if (tOn) $('tuneVal').textContent = this.tuneText(base, this.tuneOf(base));
    // the boat it tows (on the coast)
    const towOn = tOn && !!MAP.coast;
    $('towRow').hidden = !towOn || !$('tunePanel').hidden;
    if (towOn) {
      const t = this.towSpec();
      $('towVal').textContent = t ? t.name : 'Nothing';
    }
    $('btnRide').disabled = !own;
    if (this.earn) this.earn.refresh();
    // (a controller on RIDE stays on the button in its place)
    if (this.padFocusEl && this.padFocusEl.hidden && (this.padFocusEl === $('btnRide') || this.padFocusEl === $('btnBuy'))) this.setPadFocus(own ? $('btnRide') : $('btnBuy'));
    if (this.adm) this.adm.refreshMenu(s);
    // map
    for (const b of $('segMap').children) b.setAttribute('aria-pressed', b.dataset.map === MAP.id ? 'true' : 'false');
    const rb = C.race(MAP.id);
    const medal = rb ? ['', ' (bronze)', ' (silver)', ' (gold)'][rb.medal + 1] : '';
    $('mapInfo').innerHTML = '';
    {
      const a = document.createElement('span');
      a.textContent = MAP.blurb;
      const b = document.createElement('span');
      b.className = 'map-meta';
      b.textContent = 'Waves: ' + MAP.waves + ' · Race: ' + MAP.race.name + (rb ? ' · best ' + clock(rb.best) + medal : '');
      const c = document.createElement('b');
      c.className = 'map-bonus';
      c.textContent = 'BONUS: ' + MAP.bonus.text;
      $('mapInfo').append(a, b, c);
    }
    // missions: done ones ticked and moved to the end
    let nDone = 0;
    MISSIONS.forEach((m, i) => {
      const done = C.done(m.id);
      if (done) nDone++;
      this.missionEls[i].classList.toggle('done', done);
      this.missionEls[i].style.order = done ? 100 + i : i;
    });
    $('missionCount').textContent = nDone + ' / ' + MISSIONS.length + ' done';
    this.refreshLevelUi();
    this.refreshDailyUi();
    this.refreshStyleUi();
    this.refreshCrateUi();
    this.refreshMasteryUi();
    this.refreshBookUi();
    this.refreshPlaySide();
    $('boardTabs').children[1].title = 'The fastest buoy race lap on ' + mapTitle();
    if (!this.boardAt || performance.now() - this.boardAt > 20000) {
      this.boardAt = performance.now();
      this.refreshBoardUi();
    }
    $('wallet').textContent = money(C.cash);
    $('mName').textContent = s.name;
    $('mTag').textContent = s.tagline;
    $('mBlurb').textContent = s.blurb;
    $('skiName').textContent = s.name;
    const brand = isBike(s) ? 'BIKE' : s.car ? '4WD' : s.boat ? 'BOAT' : MAKER;
    document.querySelector('#skiChip .chip-brand').textContent = brand;
    // (on a phone a long name goes smaller, without the badge)
    $('skiChip').classList.toggle('long', (s.name + brand).length > 20);
    const st = $('mStats');
    const rows = [
      ['TOP SPEED', s.stats.speed, Math.round(s.top * 3.6) + ' km/h'],
      ['LAUNCH', s.stats.accel],
      ['GRIP', s.stats.grip],
      ['FREESTYLE', s.stats.tricks],
    ];
    if (!st.children.length) {
      for (const r of rows) {
        const l = document.createElement('span');
        l.className = 'lbl';
        l.textContent = r[0];
        const b = document.createElement('div');
        b.className = 'bar';
        b.appendChild(document.createElement('i'));
        st.append(l, b);
      }
    }
    rows.forEach((r, i) => {
      st.children[i * 2 + 1].firstChild.style.transform = `scaleX(${r[1]})`;
      st.children[i * 2 + 1].title = r[2] || '';
    });
    const cols = $('mColors');
    cols.textContent = '';
    const cwI = this.cwIndex[s.id] || 0;
    s.colorways.forEach((cw, i) => {
      const b = document.createElement('button');
      b.className = 'sw';
      b.title = cw.name;
      b.setAttribute('aria-label', cw.name);
      b.setAttribute('aria-pressed', i === cwI ? 'true' : 'false');
      b.style.setProperty('--c1', '#' + new THREE.Color(cw.deck).getHexString());
      b.style.setProperty('--c2', '#' + new THREE.Color(cw.accent).getHexString());
      b.addEventListener('click', () => {
        this.cwIndex[s.id] = i;
        store.set('cw-' + s.id, i);
        this.buildSki();
        this.refreshMenu();
      });
      cols.appendChild(b);
    });
    const wrapOn = this.career.data.eq.wrap && itemOf('wrap', this.career.data.eq.wrap);
    $('mColorName').textContent = wrapOn ? wrapOn.name + ' wrap on (STYLE below)' : s.colorways[cwI].name;
    // the spot buttons are named for this craft (land or water)
    {
      const names = this.spotNames();
      [...$('segSpot').children].forEach((b, i) => {
        if (names[i] && b.textContent !== names[i]) b.textContent = names[i];
        b.hidden = !names[i];
      });
    }
    if (this.spotIndex !== undefined && !this.isCar) {
      const rs = this.race.startSpot();
      const p = this.phys;
      const dm = this.drag.on ? Math.hypot(p.px - this.drag.mark.x, p.pz - this.drag.mark.z) : 1e9;
      this.spotIndex = this.waves.zoneMask(p.px, p.pz) > 0.05 || Math.hypot(p.px - ZONE_IN.x, p.pz - ZONE_IN.z) < 200 ? 1 : Math.hypot(p.px - rs.x, p.pz - rs.z) < 60 ? 2 : dm < 80 ? 3 : 0;
    }
    for (const id of ['segSpot']) {
      const el = $(id);
      [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', i === el._get() ? 'true' : 'false'));
    }
    const rl = this.carPreview ? (isBike(this.spec) ? 'RIDE ON THE COAST' : 'DRIVE ON THE COAST') : (this.invite && this.invite.label()) || (this.career.owns(this.spec.id) ? 'PLAY' : this.hasRidden ? 'RESUME' : this.isCar && !this.isBike ? 'DRIVE' : 'RIDE');
    $('btnRide').textContent = rl;
    $('btnRide').classList.toggle('long', rl.length > 8);
    // the ride card: what you're on and where
    const sn = this.spotNames();
    const spot = !this.isCar && this.spotIndex !== undefined && sn[this.spotIndex] ? ' · ' + sn[this.spotIndex] : '';
    const where = !own ? (short > 0 ? money(short) + ' more to go' : 'You can afford it!') : this.carPreview ? (isBike(this.spec) ? 'Rides on the Turquoise Coast' : 'Drives on the Turquoise Coast') : MAP.name.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ') + spot;
    $('rcWhere').classList.toggle('can-buy', !own && short <= 0);
    if ($('rcName').textContent !== s.name) $('rcName').textContent = s.name;
    this.schoolChanged();
    if ($('rcWhere').textContent !== where) $('rcWhere').textContent = where;
    const nick = (this.mp.nick || 'Rider').toUpperCase();
    if ($('stageNick').textContent !== nick) $('stageNick').textContent = nick;
  }

  skiIndexOf(id) {
    return SKIS.findIndex((k) => k.id === id);
  }

  // the RIDER tab: a new look for your character (saved, and sent online)
  setChar(patch) {
    const c = cleanChar({ ...this.career.data.char, ...patch });
    this.career.data.char = c;
    this.career.save();
    this.riderLk = { ...this.riderLk, char: c };
    if (this.rider) {
      const vis = this.rider.group.visible;
      this.rider.group.removeFromParent();
      this.rider.dispose();
      this.rider = new Rider(this.riderLk);
      this._fpArms = undefined;
      this.skiGroup.add(this.rider.group);
      this.rider.group.visible = vis;
      if (this.kit) this.rider.setMoto(this.kit);
      if (this.riderShown(this.spec)) this.rider.update(0, this.model, this.skiGroup, { steer: 0, lean: 0, tele: this.phys.tele, sea: SEA_STATES[this.seaIndex].scale, superman: 0 });
    }
    if (this.menuWalker) this.dropMenuWalker();
    this.applyEnv();
    if (this.riderUi) this.riderUi.refresh();
  }

  ride() {
    if (!this.career.owns(this.spec.id) && this.spec.id !== this.lentId) {
      this.toast('LOCKED', 'That ski is not yours yet. Buy it, or pick one you own.', 0);
      return;
    }
    // (nothing tried on in CUSTOMISE, on the pass or in the Pearl shop comes along)
    this.closePop();
    this.state = 'ride';
    scrollTo(0, 0); // (from the page under the garage)
    this.hasRidden = true;
    this.rideAt = performance.now();
    this.accounts.countRider();
    step('ride');
    this.checkStreak();
    $('menu').hidden = true;
    $('help').hidden = true;
    $('hud').hidden = false;
    $('touch').hidden = !this.mobile;
    this.audio.start(this.spec);
    this.input.enabled = true;
    this.canvas.focus?.();
    this.syncSkiHud();
    this.refreshHudProg();
    if (this.school) this.school.onRide();
    // (a brand-new player's first ride has its own card: no other hints over it)
    // (and Bike School, the first few rides on a dirt bike)
    const first = this.firstRide.onRide() || this.bikeSchool.onRide();
    if (first) this.shownHint = true;
    if (!first && !store.get('mst-hint', '') && masteryWrapOf(SKIS[this.skiIndex].id) && this.career.owns(SKIS[this.skiIndex].id)) {
      store.set('mst-hint', '1');
      setTimeout(() => !this.surf.on && this.showHint('<b>SKI MASTERY</b>: every ski levels up as you ride it (top left). Reach M10 and it unlocks its own animated wrap.', 7), 9500);
    }
    if (first) {
      // (Trick School says what to press: the other how-tos wait their turn)
    } else if (!this.shownHint || (this.spec.bash && !this.shownBash)) {
      // (a tinny rides like nothing else: its own how-to the first time)
      if (this.spec.bash) this.shownBash = true;
      this.shownHint = true;
      this.showHint(this.ctlHint(), 9);
      setTimeout(() => {
        if (this.state === 'ride' && this.spec.launchControl && !this.shownLaunchHint) {
          this.shownLaunchHint = true;
          this.showLaunchHint();
        } else if (this.state === 'ride' && this.spec.standup && !this.shownStandupHint) {
          this.shownStandupHint = true;
          this.showStandupHint();
        }
      }, 9500);
    } else if (this.spec.launchControl && !this.shownLaunchHint) {
      this.shownLaunchHint = true;
      this.showLaunchHint();
    } else if (this.spec.standup && !this.shownStandupHint) {
      this.shownStandupHint = true;
      this.showStandupHint();
    }
    // (just teleported to the race circle from another map: say what it is)
    if (this.jumpHint === 'circle' && !this.isCar) this.circleHint();
    this.jumpHint = undefined;
    // (GO on the ways to earn list, pressed in the garage)
    if (this.afterRide) {
      const f = this.afterRide;
      this.afterRide = null;
      f();
    }
  }

  circleHint() {
    if (this.raceTooTall()) return this.showHint('<b>' + MAP.race.name + '</b> goes under a bridge only ' + MAP.race.clear + ' m high: this one is too tall. Bring a ski or a low boat.', 5);
    this.showHint('<b>Race circle</b>: stay in it for ' + QUEUE_S + ' seconds and you go to the start line. Anyone in it with you races you.', 5);
  }

  // The breaking lip caught the rider: it shoves them along with the wave and
  // down, explodes into white water around them, and a big one landing on a
  // slow rider takes them out. Punch through it at speed and you ride on.
  lipHit(dt) {
    const p = this.phys;
    const b = this.breakers;
    const k = b.lipHit;
    const soft = 1 - 0.5 * (p.assist || 0);
    p.vx += b.lipDir.x * 10 * k * soft * dt;
    p.vz += b.lipDir.z * 10 * k * soft * dt;
    p.vy -= 7 * k * soft * dt;
    const now = performance.now();
    if (now - (this.lipT || -1e9) > 450) {
      this.lipT = now;
      const n = Math.round(70 * Math.min(1, k) * (this.effects.density || 1));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 1.2;
        const sv = 3 + Math.random() * 6 * k;
        this.spray.emit(p.px + Math.cos(a) * r, p.py + 0.3 + Math.random() * 0.8, p.pz + Math.sin(a) * r,
          b.lipDir.x * sv + Math.cos(a) * 2, 2 + Math.random() * 5 * k, b.lipDir.z * sv + Math.sin(a) * 2,
          0.8 + Math.random() * 0.9, 0.1 + Math.random() * 0.1, 0.7 + Math.random() * 0.9, 1, 0.6, 0.85, 0.3);
      }
      this.foam.stamp(p.px, p.pz, 2.2 + k, 0.9 * k, 1.2 * k);
      this.cam.shake = Math.max(this.cam.shake, 0.5 + 0.5 * Math.min(1, k));
      this.input.rumble(0.6 + 0.4 * Math.min(1, k), 0.7, 260);
      this.audio.splash(Math.min(1, 0.4 + 0.6 * k));
    }
    if (b.lipLand && k > 0.55 + 0.3 * (p.assist || 0) && p.tele.speed < 11 - 3 * (p.assist || 0)) this.startWipeout('SMASHED BY THE LIP');
  }

  // Online: someone's jet catching you (water all over your lens), and yours
  // catching them (a burst of spray on them, and points). Each game works
  // this out from the streams it draws, so both players see the same thing.
  sprayHits(dt) {
    const mp = this.mp;
    if (!mp.lobbyId || !mp.remotes.size) return;
    this.sprayT = (this.sprayT || 0) + dt;
    if (this.sprayT < 1 / 30) return;
    this.sprayT = 0;
    const p = this.phys;
    const now = performance.now();
    // (you or they may be out on foot, on the sand or swimming: the jet
    // finds the person, not the craft left behind)
    const wk = this.walker;
    const me = this._sprMe || (this._sprMe = new THREE.Vector3());
    if (wk) me.set(wk.pos.x, wk.pos.y + (wk.mode === 1 ? 0.25 : 1.1), wk.pos.z);
    else me.set(p.px, p.py + 0.9, p.pz);
    const them = this._sprThem || (this._sprThem = new THREE.Vector3());
    for (const r of mp.remotes.values()) {
      if (!r.jet || !r.state || !r.group.visible) continue;
      const theirs = r.jet.hits(me.x, me.y, me.z, 0.7) + 0.4 * r.wash.hits(me.x, me.y - 0.4, me.z, 0.7);
      if (theirs > 0.8) {
        const k = Math.min(1, theirs / 6);
        this.wetLens.splash(k);
        this.splashAt(me.x, me.y, me.z, k, r.vel);
        this.input.rumble(0.3 + 0.5 * k, 0.6, 160);
        if (now - (r.hitMeT || -1e9) > 3500) {
          r.hitMeT = now;
          this.showHint('<b>' + plain(r.name) + '</b> sprayed you!', 2);
        }
      }
      if (r.wkOn && r.walker) them.set(r.wkPos.x, r.wkPos.y + (r.wkMode === 1 ? 0.25 : 1.1), r.wkPos.z);
      else them.set(r.pos.x, r.pos.y + 0.9, r.pos.z);
      const mine = wk ? 0 : this.effects.jet.hits(them.x, them.y, them.z, 0.7) + 0.4 * this.effects.wash.hits(them.x, them.y - 0.4, them.z, 0.7);
      if (mine > 0.8) {
        this.splashAt(them.x, them.y, them.z, Math.min(1, mine / 6), p.tele.nozzleVel);
        if (now - (r.hitThemT || -1e9) > 5000) {
          r.hitThemT = now;
          // a bounty for hosing them (pays out with the trick)
          this.tricks.award('SPRAYED ' + plain(r.name).toUpperCase(), 150, 'trick', { spray: true });
          this.career.spray();
          this.missionEvent('spray', this.career.data.stats.sprays);
        }
      }
    }
  }

  // water bursting off someone who is being hosed
  splashAt(x, y, z, k, v) {
    const n = Math.round((8 + 30 * k) * (this.effects.density || 1));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4 * k;
      this.spray.emit(x + Math.cos(a) * 0.4, y + (Math.random() - 0.3) * 0.8, z + Math.sin(a) * 0.4,
        Math.cos(a) * sp + (v ? v.x * 0.15 : 0), 1 + Math.random() * 3, Math.sin(a) * sp + (v ? v.z * 0.15 : 0),
        0.5 + Math.random() * 0.6, 0.07 + Math.random() * 0.06, 0.3 + Math.random() * 0.4, 1, 0.6, 0.8, 0.15);
    }
  }

  // ------------------------------------------------------------- chat
  addChat(name, text, kind, staff, lg) {
    if (!text || (this.chatOff && kind !== 'sys')) return;
    const log = $('chatLog');
    const el = document.createElement('div');
    el.className = 'chat-line ' + kind;
    if (kind === 'sys') el.textContent = name + ' ' + text;
    else {
      const b = document.createElement('b');
      b.textContent = name;
      // (the admin, as the server checked)
      if (staff) {
        const i = document.createElement('i');
        i.className = 'adm';
        i.textContent = 'ADMIN';
        el.append(i);
      }
      // (a LEGEND: a craft taken all the way up its mastery)
      if (lg) {
        const i = document.createElement('i');
        i.className = 'ttl';
        i.textContent = legendTitle(lg);
        el.append(i);
      }
      el.append(b, document.createTextNode(text));
    }
    log.appendChild(el);
    while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => el.classList.add('old'), 14000);
  }

  openChat() {
    if (this.state !== 'ride' || this.mp.status !== 'ready' || this.chatOff) return;
    this.input.keys.clear(); // let go of the throttle while typing
    if (this.input.releaseTouch) this.input.releaseTouch();
    $('chat').classList.add('open');
    $('btnChat').classList.add('on');
    const inp = $('chatInput');
    inp.hidden = false;
    this.placeChat();
    inp.focus();
  }

  // a phone: under the top bar, never over it, and above the keyboard. Upright
  // that is below your score and cash; sideways there's no room for that, so it
  // goes beside them, below the buttons
  placeChat() {
    const box = $('chat');
    if (!this.mobile || !box.classList.contains('open')) return;
    const vv = window.visualViewport;
    const seen = vv ? vv.height + vv.offsetTop : innerHeight; // (down to the keyboard)
    const rects = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
    const low = (list) => Math.max(0, ...list.map((r) => r.bottom));
    const btns = low(rects('.hud-btns'));
    const row = 62;
    let top = btns + 6;
    let left = '';
    let right = '';
    if (innerHeight <= 520) left = Math.max(0, ...rects('#hud .score, #surfHud').filter((r) => r.top < btns).map((r) => r.right)) + 8 + 'px';
    else top = Math.max(top, Math.min(low(rects('#skiChip, #fps, #hud .score, #surfHud').filter((r) => r.top < btns + 60)) + 8, seen - row - 60));
    top = Math.max(4, Math.min(top, seen - row - 4));
    // (a tablet has the mini map up there: beside it, not over it)
    if (innerHeight > 520 && innerWidth > 720) right = Math.min(innerWidth, ...rects('.minimap:not(.big)').map((r) => r.left)) - 10;
    const room = seen - top - row - 10;
    box.style.setProperty('--chat-top', Math.round(top) + 'px');
    box.style.setProperty('--chat-log', (room < 24 ? 0 : Math.min(92, Math.round(room))) + 'px');
    box.style.setProperty('--chat-left', left);
    box.style.setProperty('--chat-right', right ? innerWidth - right + 'px' : '');
  }

  closeChat() {
    $('chat').classList.remove('open');
    $('btnChat').classList.remove('on');
    const inp = $('chatInput');
    inp.hidden = true;
    inp.blur();
    this.canvas.focus?.();
  }

  // ------------------------------------------------------------- settings
  setupSettings() {
    const show = (id, v) => {
      for (const b of $(id).children) b.setAttribute('aria-pressed', String((b.dataset.g || b.dataset.v) === v));
    };
    // (ULTRA is for a strong computer: phones and tablets aren't offered it)
    const ub = $('setGfx').querySelector('[data-g="ultra"]');
    if (ub) ub.hidden = this.mobile;
    const buzz = this.mobile && !!navigator.vibrate;
    $('setBuzzRow').hidden = !buzz;
    this.input.haptics = store.get('buzz', '1') !== '0';
    this.refreshSettings = () => {
      const q = this.quality;
      show('setGfx', q.mode);
      $('setGfxNote').textContent = q.safe
        ? 'Safe graphics are on: the 3D picture stopped on this computer the last time the game started, so it is drawing as plainly as it can. Pick any of these to go back (it takes effect when the game is loaded again).'
        : q.mode === 'auto'
          ? q.lite
            ? this.mobile
              ? 'Light graphics are on, as this is a phone or tablet. They turn themselves down if it gets slow.'
              : q.guess
                ? 'Light graphics are on, as this looks like a Chromebook or a slow computer. They turn themselves down if it gets slow. Pick Full to try the full ones.'
                : 'Light graphics are on, as this computer was running slow with the full ones. Pick Full to go back to them.'
            : this.mobile
              ? 'Full graphics on this device. Phones and tablets get the light ones.'
              : 'Full graphics on this computer. If it runs slow, light ones turn on by themselves.'
          : q.mode === 'mobile'
            ? 'Light: lower resolution, less spray, simpler water and shadows. Smoother on slow computers and phones, and it turns itself down further if it needs to.'
            : q.mode === 'ultra'
              ? 'Ultra: for a strong gaming PC. See-through water (the hull, the prop and the sea floor show under the surface), the land and the boats mirrored in the sea, a sharper picture and sharper shadows. Too slow? Go back to Full.'
              : 'Everything on. On a phone or a slow computer this can be choppy and use more battery.';
      show('setFps', this.showFps ? '1' : '0');
      show('setSnd', this.audio.muted ? '0' : '1');
      show('setBuzz', this.input.haptics ? '1' : '0');
      show('setKeys', this.keyGuide.off ? '0' : '1');
    };
    const on = (id, fn) =>
      $(id).addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        fn(b.dataset.g || b.dataset.v);
        this.refreshSettings();
      });
    on('setGfx', (v) => this.quality.set(v));
    on('setFps', (v) => this.setFps(v === '1'));
    on('setSnd', (v) => this.audio.muted === (v === '1') && this.toggleMute());
    on('setKeys', (v) => this.keyGuide.set(v === '1'));
    on('setBuzz', (v) => {
      this.input.haptics = v === '1';
      store.set('buzz', v);
      this.input.buzz(40);
    });
    // from the ride card, the garage's top bar, and SETTINGS while riding
    // (the ride goes on behind it: it is online, there is no pausing)
    const open = () => {
      this.refreshSettings();
      this.install.refresh();
      this.full.refresh();
      $('settings').hidden = false;
      if (this.input.usingGamepad) this.setPadFocus($('setGfx').querySelector('[aria-pressed="true"]') || $('btnSetClose'));
    };
    const close = () => {
      $('settings').hidden = true;
      if (this.state === 'ride') this.canvas.focus?.();
    };
    this.openSettings = open;
    for (const id of ['btnSet', 'btnSetTop', 'btnSetHud']) $(id).addEventListener('click', open);
    $('btnSetClose').addEventListener('click', close);
    $('settings').addEventListener('click', (e) => e.target === $('settings') && close());
  }

  // frames per second, counted over half a second at a time
  countFps(dt) {
    if (!this.showFps) return;
    this.fpsN = (this.fpsN || 0) + 1;
    this.fpsT = (this.fpsT || 0) + dt;
    if (this.fpsT < 0.5) return;
    const fps = this.fpsN / this.fpsT;
    const el = $('fpsVal');
    el.textContent = Math.round(fps);
    el.className = fps >= 50 ? '' : fps >= 30 ? 'mid' : 'low';
    $('fpsMs').textContent = ((this.fpsT / this.fpsN) * 1000).toFixed(1) + ' ms';
    this.fpsN = 0;
    this.fpsT = 0;
  }

  setFps(on) {
    this.showFps = on;
    $('fps').hidden = !on;
    this.fpsN = this.fpsT = 0;
    try {
      kv.setItem('jetski-rider-fps', on ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  // pressed for a trick the jump could not fit: say why, now and then
  trickTryHint() {
    const now = performance.now();
    if (now - (this.lastTryHint || -1e9) < 9000 || (this.tryHints || 0) >= 6) return;
    this.lastTryHint = now;
    this.tryHints = (this.tryHints || 0) + 1;
    const pad = this.input.usingGamepad;
    if (this.isBike) return this.showHint('Not enough air left for a trick: hit a bigger jump, and go for it as you leave the lip', 3);
    if (this.spec.standup) {
      const pull = pad ? 'hold ' + pb('B') : this.mobile ? 'hold PULL BACK' : 'hold <kbd>Space</kbd>';
      this.showHint('Not enough air left to flip: hit a bigger wave flat out and ' + pull + ' as you leave the lip', 3);
    } else {
      const x = pad ? pb('X') : this.mobile ? 'TRICK' : '<kbd>X</kbd>';
      this.showHint('Not enough air for a Superman: hit a bigger jump and press ' + x + ' right after take-off', 3);
    }
  }

  // a dirt bike's first few big jumps: what you can do up there
  bikeAirHint(dt) {
    const T = this.phys.tele;
    if (!T.airborne || T.airTime < 0.5 || (T.tLand || 0) < 0.7 || this.hintTimer > 0) return;
    const n = parseInt(store.get('bike-air', '0'), 10) || 0;
    if (n >= 4 || performance.now() - (this.lastAirHint || -1e9) < 25000) return;
    this.lastAirHint = performance.now();
    store.set('bike-air', String(n + 1));
    this.showHint(this.bikeTrickTip(), 8);
  }

  // a dirt bike's moments: a pop off a lip, and how it came down
  bikeMoments(T, p) {
    let w = this._bkEv;
    if (!w || w.p !== p) w = this._bkEv = { p, pops: T.pops || 0, lands: T.lands || 0 };
    if ((T.pops || 0) !== w.pops) {
      w.pops = T.pops || 0;
      const q = T.pop || 0;
      if (q > 0.25) {
        this.carFx.kick(p, this.world, q);
        this.cam.kick = Math.max(this.cam.kick || 0, q);
        this.input.rumble(0.2 + 0.3 * q, 0.5, 90);
        this.popTrick(q > 0.9 ? 'BIG POP' : 'POP', 0, 'note', null);
      }
    }
    if ((T.lands || 0) !== w.lands) {
      w.lands = T.lands || 0;
      const hv = T.landHv || 0, bad = Math.max(T.landCk || 0, T.landNs || 0);
      if (hv > 0.1 || bad > 0.2) {
        const s = Math.max(hv, bad * 0.6);
        this.cam.shake = Math.max(this.cam.shake, 0.45 + 0.55 * s);
        this.cam.dip = Math.max(this.cam.dip || 0, 0.2 + 0.35 * hv);
        this.input.rumble(0.5 + 0.5 * s, 0.6, 180 + 200 * s);
      }
      if ((T.landAir || 0) > 0.5 && !(p.down > 0)) {
        if (hv > 0.3) this.popTrick('HEAVY LANDING', 0, 'note', null);
        else if (bad > 0.4) this.popTrick('SKETCHY LANDING', 0, 'note', null);
      }
    }
  }

  bikeTrickTip() {
    if (this.input.usingGamepad) return 'In the air: hold ' + pb('A') + ' off the lip to <b>backflip</b> (stick up for a front flip) · steer to <b>whip</b> · ' + pb('LT') + ' <b>Superman</b> · ' + pb('B') + ' <b>no-hander</b> · both for a <b>Rock Solid</b>';
    if (this.mobile) return 'In the air: hold <b>LEAN BACK</b> off the lip to backflip (<b>LEAN FWD</b> front flips) · steer to whip · <b>BRAKE</b> is a Superman · <b>REAR BRAKE</b> a no-hander';
    return 'In the air: hold <kbd>Shift</kbd> off the lip to <b>backflip</b> (<kbd>X</kbd> front flips) · <kbd>A</kbd><kbd>D</kbd> <b>whip</b> · <kbd>S</kbd> <b>Superman</b> · <kbd>Space</kbd> <b>no-hander</b> · both for a <b>Rock Solid</b>';
  }

  showStandupHint() {
    const pad = this.input.usingGamepad;
    this.showHint(
      pad
        ? 'Stand-up: no trim, lean into turns, hold ' + pb('A') + ' to slide. Off a wave: hold ' + pb('B') + ' up the face and through the lip to backflip, steer to spin. Flat water: hold ' + pb('A') + ' slow to sink the nose, then ' + pb('B') + ' to pop.'
        : this.mobile
          ? 'Stand-up: no trim. Off a wave: hold PULL BACK through the lip to backflip. Flat water: hold SLIDE slow to sink the nose, then PULL BACK to pop.'
          : 'Stand-up: no trim, lean into turns, hold <kbd>Shift</kbd> to slide. Off a wave: hold <kbd>Space</kbd> up the face and through the lip to backflip, steer to spin. Flat water: hold <kbd>Shift</kbd> slow to sink the nose, then <kbd>Space</kbd> to pop.',
      11
    );
  }

  showLaunchHint() {
    const pad = this.input.usingGamepad;
    const als = this.spec.turbo ? (pad ? ' ' + pb('VIEW') + ' rolling anti-lag.' : this.mobile ? ' ALS button: rolling anti-lag.' : ' <kbd>N</kbd> rolling anti-lag.') : '';
    this.showHint((pad ? 'Launch control: hold ' + pb('LT') + ' + ' + pb('RT') + ' stopped, let go of ' + pb('LT') + ' to launch.' : this.mobile ? 'Launch control: hold BRAKE + GAS stopped, let go of BRAKE to launch.' : 'Launch control: hold <kbd>S</kbd> + <kbd>W</kbd> stopped, let go of <kbd>S</kbd> to launch.') + als, 8);
  }

  // show the turbo / launch-control bits of the HUD for the current ski
  syncSkiHud() {
    const turbo = !!this.spec.turbo;
    $('boostRow').hidden = (!turbo && !this.isCar) || !!this.isBike; // (a 4WD's row is its boost bottle; a bike has none)
    $('btnAls').hidden = !turbo;
    $('btnAls').classList.toggle('on', turbo && this.phys.als);
    $('tTrick').hidden = !!this.spec.standup; // Superman on sit-downs
    // stand-ups have no trim system, so no trim gauge
    document.querySelector('#hud .vts').hidden = !!this.spec.standup;
    // (a ship has no trim; a 4WD's top row is its range)
    $('trimVal').parentElement.hidden = !this.isCar && (!!this.spec.standup || !this.spec.trimUp);
    $('tTrick').hidden = $('tTrick').hidden || this.isCar || !!this.spec.boat;
    $('alsTag').hidden = !(turbo && this.phys.als);
    // (a dirt bike's touch buttons: lean either way and the back brake,
    // no trim)
    const bk = !!this.isBike;
    const tb = (n) => document.querySelector('#touch [data-btn="' + n + '"]');
    // (a 4WD's: the handbrake and the boost, and the gears if you change them
    // yourself; nobody to throw about on a boat, and no trim on a stand-up)
    const four = this.isCar && !bk;
    tb('fwd').textContent = bk ? 'LEAN FWD' : four ? 'HAND BRAKE' : 'SLIDE';
    tb('back').textContent = bk ? 'LEAN BACK' : four ? 'BOOST' : 'PULL BACK';
    tb('fwd').hidden = tb('back').hidden = !!this.spec.boat && !this.spec.bash;
    tb('trimDown').textContent = four ? 'GEAR −' : 'TRIM −';
    tb('trimUp').textContent = four ? 'GEAR +' : 'TRIM +';
    tb('trimDown').hidden = tb('trimUp').hidden = bk || four || !!this.spec.standup || !this.spec.trimUp;
    $('tRbrake').hidden = !bk;
    $('tRbrake').textContent = 'REAR BRAKE';
    tb('brake').textContent = 'BRAKE';
    $('touch').classList.remove('air');
    tb('back').classList.remove('hot');
    $('tRbrake').classList.remove('hot');
    $('hud').classList.toggle('bike', bk); // (its tricks and the lap clock share a spot: see the styles)
    this.input.bike = bk;
    this.input.bash = !!this.spec.bash;
    this.input.four = four;
    const it = this.input.touch;
    it.lean = it.trim = it.trick = it.rbrake = it.boost = 0;
    this._touch = {};
    this.syncTouch(0);
  }

  // a phone's buttons that come and go: a 4WD's drive, range, locks and
  // trailer, a boat's anchor, and RECOVER when you're stuck
  syncTouch(dt) {
    if (!this.mobile) return;
    const was = this._touch || (this._touch = {});
    // (on foot the stick walks you any way you push it, and there's JUMP.
    // At the wheel of a mate's boat it's the driving controls again)
    const foot = !!this.walker && !this.aboard.driving;
    if (this.input.foot !== foot) {
      this.input.foot = foot;
      $('touch').classList.toggle('foot', foot);
      document.querySelector('#touch .t-lbl').textContent = foot ? 'WALK' : 'STEER';
    }
    const p = this.phys, T = p.tele;
    const on = this.state === 'ride' && !this.walker && !this.surf.on && !this.wipe.on;
    const four = on && this.isCar && !this.isBike;
    const set = (id, show, txt, lit) => {
      const key = show ? txt + (lit ? '*' : '') : '';
      if (was[id] === key) return;
      was[id] = key;
      const b = $(id);
      b.hidden = !show;
      if (!show) return;
      if (b.textContent !== txt) b.textContent = txt;
      b.classList.toggle('lit', !!lit);
    };
    set('tDrive', four && !!p.toggleDrive, '4WD', p.awd);
    set('tLow', four && !!this.spec.car.low, 'LOW', p.low);
    set('tLock', four && !!p.cycleLock, 'LOCKS', p.lock > 0);
    const tr = this.trailer;
    set('tHitch', four && !!MAP.coast && T.speed < 1.5 && (!!tr || !!this.towSpec()), tr ? (tr.hitched ? 'UNHITCH' : 'HITCH') : 'TRAILER', false);
    const man = four && !!p.manual;
    if (this.isCar && !this.isBike && was.man !== man) {
      was.man = man;
      for (const n of ['trimDown', 'trimUp']) document.querySelector('#touch [data-btn="' + n + '"]').hidden = !man;
    }
    const mo = this.mooring;
    set('tAnchor', on && !!this.spec.boat && !!mo && (!!mo.state || (T.speed < 2.6 && !mo.beached)), mo && mo.state === 'raft' ? 'CAST OFF' : mo && mo.state ? 'ANCHOR UP' : 'ANCHOR', mo && !!mo.state);
    // (stuck: up for as long as you are, and a few seconds after)
    // (not holding it on the brakes for a launch)
    if (on && this.stuckT > (this.isCar ? 2.5 : 1.2) && !T.lcArmed && this.drag.state === 'idle') this.recoverT = 4;
    else this.recoverT = on ? Math.max(0, (this.recoverT || 0) - dt) : 0;
    set('tRecover', this.recoverT > 0, 'RECOVER', false);
    // (a dirt bike's buttons say what they'll do right now: tricks in the
    // air, a pop going up a face, a slide in a turn)
    const { up, pp, sl } = this.bikeNow();
    const key = up + (pp ? 10 : 0) + (sl ? 20 : 0);
    if (this.isBike && was.air !== key) {
      was.air = key;
      const tb = (n) => document.querySelector('#touch [data-btn="' + n + '"]');
      tb('fwd').textContent = up ? 'FRONT FLIP' : 'LEAN FWD';
      tb('back').textContent = up ? 'BACKFLIP' : pp ? 'POP' : 'LEAN BACK';
      tb('brake').textContent = up === 2 ? 'NAC-NAC' : up ? 'SUPERMAN' : 'BRAKE';
      $('tRbrake').textContent = up ? 'NO HANDS' : sl ? 'SLIDE' : 'REAR BRAKE';
      $('touch').classList.toggle('air', !!up);
      // (the two that have turned into something on the ground glow)
      tb('back').classList.toggle('hot', pp);
      $('tRbrake').classList.toggle('hot', sl);
    }
  }

  // What a dirt bike's controls would do right now (the phone's buttons and
  // the key guide both say it). up: in the air with room for a trick (2:
  // whipped over, where the lever's a Nac-Nac). pp: going up the face of a
  // jump, where lean back is a pop. sl: turning at speed, where the back
  // brake is a slide.
  bikeNow() {
    const n = this._bikeNow || (this._bikeNow = { on: false, up: 0, pp: false, sl: false });
    const T = this.phys.tele;
    n.on = this.state === 'ride' && !!this.isBike && !this.walker && !this.surf.on && !this.wipe.on;
    n.up = n.on && T.airborne && T.airTime > 0.2 && (T.tLand || 0) > 0.55 ? ((Math.abs(T.whip || 0) > 0.45 && (T.sman || 0) < 0.1) || Math.abs(T.nac || 0) > 0.1 ? 2 : 1) : 0;
    const gnd = n.on && !T.airborne && !n.up;
    n.sl = gnd && T.speed > 6 && (Math.abs(this.phys.ctrl.steer || 0) > 0.3 || (T.slideK || 0) > 0.3);
    // (upright up a face: not banked round a berm)
    n.pp = gnd && !n.sl && T.speed > 8 && (T.pitch || 0) > 0.15 && Math.abs(T.roll || 0) < 0.2 && !(T.wheelie > 0.2);
    return n;
  }

  // what the keys in a tip are called on a phone's buttons
  phoneKeys(html) {
    const map = this.isBike
      ? { W: 'GAS', S: 'BRAKE', Space: 'REAR BRAKE', Shift: 'LEAN BACK', X: 'LEAN FWD', R: 'RECOVER' }
      : this.isCar
        ? { W: 'GAS', S: 'BRAKE', Space: 'HAND BRAKE', Shift: 'BOOST', C: '4WD', Z: 'LOW', X: 'LOCKS', U: this.trailer ? 'HITCH' : 'TRAILER', E: 'GEAR +', Q: 'GEAR −', R: 'RECOVER', O: 'OUT' }
        : { W: 'GAS', S: 'BRAKE', Space: 'PULL BACK', Shift: 'SLIDE', X: 'TRICK', E: 'TRIM +', Q: 'TRIM −', K: 'ANCHOR', R: 'RECOVER', U: 'SURF', O: 'OUT' };
    return html.replace(/<kbd>(\w+)<\/kbd>/g, (m, k) => (map[k] ? '<b>' + map[k] + '</b>' : m));
  }

  toggleAls() {
    if (!this.spec.turbo) return;
    this.phys.als = !this.phys.als;
    this.syncSkiHud();
    this.showHint(this.phys.als ? 'Rolling anti-lag ON: boost stays up when you lift' : 'Rolling anti-lag OFF', 1.6);
  }

  openMenu() {
    this.closeChat();
    // (Trick School waits, and its lent craft goes back: the garage is yours)
    if (this.firstRide) this.firstRide.pause();
    if (this.bikeSchool) this.bikeSchool.pause();
    if (this.photo && this.photo.on) this.photo.exit();
    if (this.walker) this.endWalk();
    // (the surf shop, open over the water: shut, it opens again as one of the garage's screens)
    if (this.surfShop && this.surfShop.isOpen) this.surfShop.close();
    if (this.surf.on) this.surf.stop(true);
    // back in the garage after a proper ride: a natural break for an ad
    if (this.state === 'ride' && performance.now() - (this.rideAt || 0) > 60000) this.breakAd();
    this.cops.cancel('menu');
    this.taxi.cancel('menu');
    this.state = 'menu';
    this.closeRaces();
    $('menu').hidden = false;
    $('hud').hidden = true;
    $('touch').hidden = true;
    this.cam.orbit = this.cam.yaw + 0.5;
    this.boardAt = 0; // fresh leaderboard each time the garage opens
    this.refreshMenu();
    this.claimTiers();
    if (this.install && performance.now() - (this.rideAt || 0) > 45000) this.install.offer(true);
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    $('btnMute').classList.toggle('off', this.audio.muted);
  }

  // ------------------------------------------------------------- CrazyGames
  // (crazy.js; none of this shows anywhere else)
  setupCrazy() {
    if (!CG.on) return;
    document.body.classList.add('cg');
    CG.onAd = (on) => {
      this.adHold = on;
      this.input.keys.clear();
      this.syncSound();
    };
    CG.onSettings = () => this.syncCrazySettings();
    this.syncCrazySettings();
    // online you go by your CrazyGames name, unless you picked one here
    let mine = null;
    try {
      mine = kv.getItem('jetski-rider-nick');
    } catch {
      /* ignore */
    }
    if (CG.name && !mine) {
      this.mp.setNick(CG.name);
      $('mpName').value = this.mp.nick;
    }
    this.freeCashAt = parseInt(store.get('freecash', '0'), 10) || 0;
    $('btnFreeCash').hidden = false;
    $('btnFreeCash').addEventListener('click', () => this.freeCash());
    $('btnDouble').addEventListener('click', () => this.doubleRace());
    setInterval(() => {
      if (this.state === 'menu') this.refreshFreeCash();
    }, 10000);
    this.refreshFreeCash();
  }

  syncSound() {
    this.audio.setForced(CG.adOn || !!CG.settings.muteAudio);
  }

  syncCrazySettings() {
    this.syncSound();
    this.chatOff = !!CG.settings.disableChat;
    if (this.chatOff) {
      this.closeChat();
      $('chatLog').textContent = '';
    }
    this.refreshMp();
  }

  // a short ad at a natural break (crazy.js spaces them out)
  breakAd() {
    if (CG.on && !this.adBusy) CG.midgame();
  }

  // after a race: watch an ad and get the winnings again
  offerDouble(pay) {
    if (!CG.on || !(pay > 0)) return;
    this.adOffer = { pay };
    const b = $('btnDouble');
    b.textContent = '\u25B6 WATCH AD · DOUBLE IT +' + money(pay) + (this.mobile ? '' : ' (Y)');
    b.disabled = false;
    b.hidden = false;
  }

  async doubleRace() {
    const o = this.adOffer;
    if (!o || this.adBusy) return;
    this.adBusy = true;
    const b = $('btnDouble');
    b.disabled = true;
    b.textContent = 'LOADING AD…';
    const ok = await CG.rewarded();
    this.adBusy = false;
    if (this.adOffer === o) this.adOffer = null;
    b.hidden = true;
    if (ok) this.toast('WINNINGS DOUBLED', 'Race money paid again', this.career.earn(o.pay, 'v'));
    else this.toast('NO AD RIGHT NOW', 'Your race money is safe. Try again after your next race.', 0);
  }

  freeCashAmount() {
    return Math.round((1500 + 150 * (this.career.data.lv || 1)) / 100) * 100;
  }

  refreshFreeCash() {
    const b = $('btnFreeCash');
    if (!CG.on) return;
    const left = this.freeCashAt - Date.now();
    b.disabled = left > 0 || !!this.adBusy;
    b.textContent = this.adBusy ? 'LOADING AD…' : left > 0 ? 'FREE CASH IN ' + Math.ceil(left / 60000) + ' MIN' : '\u25B6 WATCH AD · +' + money(this.freeCashAmount());
  }

  async freeCash() {
    if (this.adBusy || this.freeCashAt > Date.now()) return;
    this.adBusy = true;
    this.refreshFreeCash();
    const n = this.freeCashAmount();
    const ok = await CG.rewarded();
    this.adBusy = false;
    if (ok) {
      this.freeCashAt = Date.now() + FREE_CASH_GAP;
      store.set('freecash', this.freeCashAt);
      this.toast('FREE CASH', 'Thanks for watching', this.career.earn(n, 'v'));
      this.refreshMenu();
    } else this.toast('NO AD RIGHT NOW', 'Try again in a little while.', 0);
    this.refreshFreeCash();
  }

  nextCam() {
    this.setCam((this.camMode + 1) % 7);
  }

  // How much of a breaking wave's spray is thrown. The light graphics halve
  // every other spray, but a wave with half its spray looks like a smaller
  // wave with holes in its white water, and all of it is under two thousand
  // drops: the light graphics have room for six thousand. So a wave keeps all
  // of its spray on their first step, and loses it slowly on the lower ones.
  get surfSpray() {
    const d = this.effects.density;
    return this.quality && this.quality.lite ? Math.min(1, d * 2) : d;
  }

  // My craft's cooling water (telltale.js): whenever its motor runs, which is
  // all the time it is out on the water, ticking over too, until a wipeout
  // pulls the cord.
  coolingWater(dt) {
    if (this.isCar || this.carPreview || this.state !== 'ride' || !this.skiGroup.visible) return;
    const p = this.phys, T = p.tele;
    const fed = T.pumpLoad > 0.08 || T.nozzleDepth > -0.05;
    const v = this._cwV || (this._cwV = { x: 0, z: 0 });
    v.x = p.vx;
    v.z = p.vz;
    this.telltales.feed(this.model, this._cw || (this._cw = {}), dt, !this.wipe.on, (T.rpmN - 0.11) / 0.89, fed, v, this.camera.position, this._surfAt, this.splashes);
  }

  // where cooling water lands it dimples the sea, but not on the light graphics
  get splashes() {
    return this.quality.lite ? null : this._splash || (this._splash = { spray: this.spray, foam: this.foam });
  }

  // is the drone the camera right now? (on foot and on a surfboard the
  // cameras are their own; at the wheel of a mate's boat it films that boat)
  droneOn() {
    return this.camMode === DRONE_CAM && this.state === 'ride' && (!this.walker || !!this.helm.live) && !this.surf.on && !this.photo.on && !this.showcaseOn;
  }

  toggleLookBack() {
    this.lookBack = !this.lookBack;
    $('btnRear').classList.toggle('on', this.lookBack);
    this.showHint(this.lookBack ? 'Looking back' : 'Looking forward', 1.2);
  }

  // ------------------------------------------------------------- on foot
  // (beta) O: off the ski, out of the boat or the 4WD and walking about; O
  // again next to it to get back on. A controller holds Y.
  footToggle() {
    if (this.surf.on) return this.showHint(this.mobile ? 'Tap ' + this.surf.craftWord() + ' to get back on first.' : 'Press <kbd>U</kbd> to get back on first.', 1.8);
    // (on a mate's boat: back to your own craft)
    if (this.aboard.on) return this.aboard.o();
    // (beside a mate's boat, and not right at your own craft: hop aboard)
    const mate = this.aboard.near();
    if (mate && (!this.walker || this.nearestRide().d > 2.2) && this.aboard.board(mate)) return;
    if (this.walker) return this.getIn();
    // (a boat: up from the wheel onto your own deck, under way or not)
    if (this.spec.boat && !this.carPreview && this.aboard.standUp()) return;
    this.getOut();
  }

  // pad Y: tap for the camera, hold for getting out (and back in)
  padY() {
    if (this.padYAt == null) return;
    const pad = this.input.pad;
    const b = pad && pad.buttons && pad.buttons[PAD.Y];
    const held = !!b && b.value > 0.5;
    const t = performance.now() - this.padYAt;
    if (held && t > 450) {
      this.padYAt = null;
      this.footToggle();
    } else if (!held) {
      this.padYAt = null;
      if (t <= 450) this.nextCam();
    }
  }

  craftWord() {
    return this.isBike ? 'bike' : this.isCar ? '4WD' : this.spec.boat ? 'boat' : 'ski';
  }

  craftWordOf(spec) {
    return isBike(spec) ? 'bike' : spec.car ? '4WD' : spec.boat ? 'boat' : 'ski';
  }

  // the craft as a box on the ground: centre, heading, half length and width
  craftBox() {
    const p = this.phys, s = this.spec;
    const b = this._cb || (this._cb = {});
    const l = Math.hypot(p.fhx, p.fhz) || 1;
    b.x = p.px;
    b.z = p.pz;
    b.y = p.py;
    b.fx = p.fhx / l;
    b.fz = p.fhz / l;
    b.hl = (s.L || 3.4) / 2;
    b.hw = (s.B || 1.2) / 2;
    b.top = p.py + (this.craftTop || 1.6);
    return b;
  }

  // how far (x, z) is from the side of a box
  boxDist(b, x, z) {
    const dx = x - b.x, dz = z - b.z;
    const lx = dx * b.fx + dz * b.fz, lz = -dx * b.fz + dz * b.fx;
    return Math.hypot(Math.max(Math.abs(lx) - b.hl, 0), Math.max(Math.abs(lz) - b.hw, 0));
  }

  // push o (x, z) out of a box (r: how wide you are)
  boxPush(b, o, y, r) {
    if (y > b.top - 0.15 || y < b.y - 4) return false;
    const dx = o.x - b.x, dz = o.z - b.z;
    const lx = dx * b.fx + dz * b.fz, lz = -dx * b.fz + dz * b.fx;
    const px = b.hl + r - Math.abs(lx), pz = b.hw + r - Math.abs(lz);
    if (px <= 0 || pz <= 0) return false;
    let nx = lx, nz = lz;
    if (px < pz) nx = (lx < 0 ? -1 : 1) * (b.hl + r);
    else nz = (lz < 0 ? -1 : 1) * (b.hw + r);
    o.x = b.x + nx * b.fx - nz * b.fz;
    o.z = b.z + nx * b.fz + nz * b.fx;
    return true;
  }

  // underfoot: the ground, rocks and ramps (and the quays, decks and
  // buildings in the harbour)
  walkGround(x, z, y) {
    let g = this.world.groundAt(x, z);
    const HB = MAP.harbour;
    if (HB) {
      const s = HB.solidAt(x, z, y);
      if (s > g) g = s;
    }
    return g;
  }

  // you can't walk through your own craft (or the 4WD parked at the ramp)
  walkPush(x, z, y, o) {
    let hit = this.boxPush(this.craftBox(), o, y, 0.3);
    for (const k of ['rig', 'boat']) {
      const b = this.pkBox(k);
      if (b) hit = this.boxPush(b, o, y, 0.3) || hit;
    }
    return hit;
  }

  // the 4WD parked at the ramp ('rig') or the boat left on the water
  // ('boat') as a box, like craftBox
  pkBox(kind) {
    const rig = kind === 'rig';
    const o = rig ? this.parked : this.parkedBoat;
    if (!o) return null;
    const b = rig ? this._pkb || (this._pkb = {}) : this._pbb || (this._pbb = {});
    const g = o.group.position;
    b.x = o.x;
    b.z = o.z;
    b.y = g.y;
    b.fx = Math.cos(o.yaw);
    b.fz = -Math.sin(o.yaw);
    b.hl = (o.spec.L || (rig ? 4.8 : 3.4)) / 2;
    b.hw = (o.spec.B || (rig ? 1.9 : 1.2)) / 2;
    b.top = g.y + (rig ? 1.9 : 1.5);
    return b;
  }

  // on foot: the nearest thing you could get into (your craft, the parked
  // 4WD, the boat you left) and how far away it is
  nearestRide() {
    const w = this.walker;
    let best = null, bd = 1e9;
    for (const k of ['craft', 'rig', 'boat']) {
      const b = k === 'craft' ? this.craftBox() : this.pkBox(k);
      if (!b || w.pos.y > b.top + 0.6) continue;
      const d = this.boxDist(b, w.pos.x, w.pos.z);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return { kind: best, d: bd };
  }

  // (onto: a mate's boat to step straight across to; aboard.js stands you on
  // its deck. True then if you're out)
  getOut(onto) {
    const p = this.phys, T = p.tele;
    if (this.state !== 'ride' || this.wipe.on || this.watching) return;
    if (this.carPreview) return this.showHint((isBike(this.spec) ? 'Dirt bikes ride' : '4WDs drive') + ' on the Turquoise Coast map: take it there to get out and walk about.', 2.6);
    if (this.race.state === 'run' || this.race.state === 'grid' || this.raceQ) return this.showHint('Not in the middle of a race.', 1.8);
    if (onto !== 'own' && T.speed > (this.isCar ? 1.2 : 1.8)) return this.showHint(this.input.usingGamepad ? 'Stop first, then hold ' + pb('Y') + ' to get out.' : 'Stop first, then press <kbd>O</kbd> to get out.', 1.8);
    const b = this.craftBox();
    const rx = -b.fz, rz = b.fx;
    // which side: a 4WD's driver's door (on the right), anything else
    // whichever side is shallowest (the beach, if you're beached)
    const sides = [[rx, rz, b.hw + 0.55], [-rx, -rz, b.hw + 0.55], [-b.fx, -b.fz, b.hl + 0.6], [b.fx, b.fz, b.hl + 0.6]];
    let best = null;
    for (let i = 0; i < sides.length && !onto; i++) {
      const [dx, dz, d] = sides[i];
      const x = b.x + dx * d, z = b.z + dz * d;
      const g = this.walkGround(x, z, b.y + 2);
      if (g > b.y + 1.6) continue; // a wall
      const wl = this.world.carWater(x, z, p.time);
      const depth = wl - g;
      const score = (this.isCar ? i : i >= 2 ? 0.6 : 0) + Math.max(depth, -0.5);
      if (!best || score < best.score) best = { x, z, g, wl, depth, score };
    }
    if (!best && !onto) return this.showHint('No room to get out here.', 1.8);
    const swim = !onto && best.depth > WADE;
    const w = new Walker(this.scene, this.riderLk);
    if (this.kit && this.isBike) w.rider.setMoto(this.kit);
    // (out of a 4WD you are dressed as you drove: no life vest)
    else if (this.isCar && !this.isBike) {
      w.rider.dry = true;
      w.rider.dress();
    }
    this.walker = w;
    const face = Math.atan2(-b.fz, b.fx);
    if (onto) w.place(b.x, b.y, b.z, face);
    else w.place(best.x, swim ? best.wl - FLOAT : best.g, best.z, face);
    w.mode = swim ? 1 : 0;
    const k = this.sky.time.ambient * 1.05;
    w.group.traverse((o) => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = k;
    });
    if (this.model && this.model.setFirstPerson) this.model.setFirstPerson(false);
    if (this.rider) this.rider.group.visible = false;
    if (this.lookBack) this.toggleLookBack();
    this.cam.yaw = face;
    this.cam.userYaw = this.cam.userPitch = 0;
    this.walkNear = 'craft';
    if (onto) return true;
    this.updateCamera(1, true);
    this.syncFootBtn();
    const word = this.craftWord();
    this.showHint(this.input.usingGamepad ? `<b>ON FOOT</b> (beta). Left stick walks, click it or hold ${pb('RT')} to run, ${pb('A')} jumps. Back at your ${word}, hold ${pb('Y')} to get in.` : this.mobile ? `<b>ON FOOT</b> (beta). Push the stick to walk, all the way to run. Back at your ${word}, tap IN.` : `<b>ON FOOT</b> (beta). <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk, <kbd>Shift</kbd> runs, <kbd>Space</kbd> jumps${swim ? ' (you\'re swimming)' : ''}. Back at your ${word}, press <kbd>O</kbd> to get in.`, 5);
  }

  getIn() {
    const w = this.walker;
    if (!w) return;
    const n = this.nearestRide();
    if (!n.kind || n.d > 2.2) {
      const d = this.boxDist(this.craftBox(), w.pos.x, w.pos.z);
      // (you have been on a mate's boat: it comes to you)
      if (this.carried) return this.callCraft(null);
      return this.showHint(`Your ${this.craftWord()} is ${Math.max(1, Math.round(d))} m away. Walk back to it to get in.`, 2.2);
    }
    if (n.kind === 'rig') return this.intoRig();
    if (n.kind === 'boat') return this.intoBoat();
    this.endWalk();
    this.snapCamera();
  }

  // back aboard (wherever you were)
  endWalk() {
    if (!this.walker) return;
    this.aboard.leave('quiet');
    this.crew.take(false);
    this.carried = false;
    this.walker.dispose();
    this.walker = null;
    if (this.rider) this.rider.group.visible = this.riderShown(this.spec);
    this.syncFootBtn();
  }

  // Back on your own craft after a ride on a mate's boat (from its deck, or
  // from the water once you're off it): a 4WD is where you parked it, a ski
  // or a boat comes to you. r: the boat you're stepping off, if you're on one
  callCraft(r) {
    const w = this.walker, p = this.phys;
    if (!w) return;
    if (!this.isCar && this.boxDist(this.craftBox(), w.pos.x, w.pos.z) > 12) {
      const sp = this.spec;
      // (off a boat: astern of it or off either side, clear of its hull; in
      // the water: beside you)
      const half = r ? [r.spec.L / 2 + 4 + sp.L / 2, r.spec.B / 2 + 3 + (sp.B || 1.2) / 2] : [2.5 + sp.L / 2, 2 + (sp.B || 1.2) / 2];
      const o = r ? r.group.position : w.pos;
      const bow = r ? new THREE.Vector3(1, 0, 0).applyQuaternion(r.group.quaternion) : null;
      const yaw = r ? Math.atan2(-bow.z, bow.x) : w.yaw;
      const bx = Math.cos(yaw), bz = -Math.sin(yaw);
      let spot = null;
      for (const [a, s] of [[-1, 0], [0, 1], [0, -1], [1, 0], [-2, 0], [0, 2], [0, -2]]) {
        const x = o.x + bx * a * half[0] - bz * s * half[1], z = o.z + bz * a * half[0] + bx * s * half[1];
        if (this.world.depthAt(x, z) > 1.2) {
          spot = { x, z };
          break;
        }
      }
      // (aground, or up a beach: the nearest water further out)
      if (!spot) {
        const r0 = Math.max(half[0], half[1]);
        rings: for (const k of [1.5, 2.5, 4, 6, 9, 14, 20, 30]) {
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2, x = o.x + Math.cos(a) * r0 * k, z = o.z + Math.sin(a) * r0 * k;
            if (this.world.depthAt(x, z) > 1.2) {
              spot = { x, z };
              break rings;
            }
          }
        }
      }
      // (still on the boat, if you were)
      if (!spot) return this.showHint(`There's no water right here for your ${this.craftWord()}. Try again in deeper water.`, 2.6);
      this.resetAt(spot.x, spot.z, yaw);
      p.trim = 0;
      p.ctrl.throttle = p.ctrl.brake = p.ctrl.steer = 0;
      // (settled on the water before you're on it; the clock stays the world's)
      p.time -= 60 * FIXED;
      for (let i = 0; i < 60; i++) p.step(FIXED);
      this.safe.x = p.px;
      this.safe.z = p.pz;
      this.safe.yaw = yaw;
      this.syncSki();
    }
    const word = this.craftWord();
    this.endWalk();
    this.snapCamera();
    this.showHint(this.isCar ? `Back in your ${word}.` : `Back on your ${word}.`, 1.8);
  }

  updateWalk(dt, inp, walking) {
    const w = this.walker;
    const env = this._wEnv || (this._wEnv = {
      ground: (x, z, y) => this.walkGround(x, z, y),
      water: (x, z) => this.world.carWater(x, z, this.phys.time),
      push: (x, z, y, o) => this.walkPush(x, z, y, o),
    });
    // (the controls go the way the camera looks)
    const cd = this.camera.getWorldDirection(this._wcd || (this._wcd = new THREE.Vector3()));
    const camYaw = Math.atan2(-cd.z, cd.x);
    const wi = walking ? inp : (this._wNone || (this._wNone = { fwd: 0, side: 0, run: false, jump: false }));
    // (on a mate's boat: walking its deck, in the boat's own frame)
    if (this.aboard.on) return this.aboard.step(dt, wi, camYaw);
    w.update(dt, wi, camYaw, env);
    if (this.state !== 'ride') return;
    // back at the craft (or the parked 4WD, or your boat): say how to get in
    // (once each time you come up to it)
    const n = this.nearestRide();
    const near = n.d < 2.2 ? n.kind : null;
    if (near && near !== this.walkNear) {
      const what = near === 'rig' ? ' your 4WD' : near === 'boat' ? ' your ' + (this.parkedBoat.spec.boat ? 'boat' : 'ski') : '';
      this.showHint((this.input.usingGamepad ? 'Hold ' + pb('Y') + ' to get in' : this.mobile ? 'Tap IN to get in' : 'Press <kbd>O</kbd> to get in') + (what ? ' to' + what : '') + '.', 2);
    }
    this.walkNear = near;
  }

  // the camera on foot: behind and over your shoulder, swinging round behind
  // you as you go (drag or the right stick to look about), or at your eyes
  walkCamera(dt, snap, look) {
    const w = this.walker, c = this.cam, cam = this.camera, p = this.phys;
    const cs = this.input.camStick;
    if (cs.x || cs.y) {
      c.userYaw -= cs.x * dt * 2.8;
      c.userPitch = clamp(c.userPitch + cs.y * dt * 1.4, -0.25, 0.7);
      c.userT = 0.9;
    }
    if (c.userT > 0 && !this._orbiting() && !(cs.x || cs.y)) c.userT -= dt;
    const fp = this.camMode === 4;
    if (c.userT <= 0 && !fp) {
      // (the yaw you looked round to becomes the view, so walking that way
      // doesn't fight it)
      c.yaw += c.userYaw * (1 - Math.exp(-dt * 1.5));
      c.userYaw *= Math.exp(-dt * 1.5);
      c.userPitch = damp(c.userPitch, 0, 0.6, dt);
    }
    // swing round behind you, but only while you're heading away from the
    // camera: walking sideways or back toward it leaves the view alone (so
    // holding D just walks you to the right)
    const wi = this._wIn;
    if (!fp && wi && wi.fwd > 0.2 && Math.abs(w.v) > 0.4 && c.userT <= 0) {
      const ia = Math.atan2(Math.abs(wi.side), wi.fwd);
      const follow = 1 - smoothstep(0.2, 0.55, ia);
      const diff = wrapAngle(w.yaw - c.yaw);
      if (follow > 0 && Math.abs(diff) < 1.2) c.yaw += diff * (1 - Math.exp(-dt * 1.5 * follow));
    }
    if (snap) c.yaw = w.yaw;
    // (first person: your own head and shoulders out of the way)
    const r = w.rider;
    if (w._fp !== fp) {
      if (fp && w._fp === false) this.showHint(this.input.usingGamepad ? `First person: left stick walks and turns, the right stick looks round.` : this.mobile ? 'First person: GAS walks, steer turns.' : 'First person: <kbd>W</kbd> <kbd>S</kbd> walk, <kbd>A</kbd> <kbd>D</kbd> turn, drag to look round.', 3);
      w._fp = fp;
      r.setFirstPerson(fp);
    }
    const near = fp ? 0.05 : 0.12;
    if (cam.near !== near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    const v = this._wv || (this._wv = new THREE.Vector3());
    if (fp) {
      // at your eyes, looking the way you face: dragging (or the right stick)
      // turns you, like looking round in any first-person game
      if (c.userYaw && this.aboard.on) {
        this.aboard.turn(c.userYaw);
        c.userYaw = 0;
      } else if (c.userYaw) {
        w.yaw = wrapAngle(w.yaw + c.userYaw);
        c.userYaw = 0;
        w.group.rotation.y = w.yaw;
      }
      c.yaw = w.yaw;
      const eye = w.eye(v);
      const yaw = w.yaw + (look ? Math.PI : 0);
      const pitch = -0.06 - c.userPitch * 0.9;
      cam.position.copy(eye);
      cam.up.set(0, 1, 0);
      cam.lookAt(eye.x + Math.cos(yaw) * Math.cos(pitch), eye.y + Math.sin(pitch), eye.z - Math.sin(yaw) * Math.cos(pitch));
      c.pos.copy(eye);
      c.look.copy(eye);
    } else {
      const yaw = c.yaw + c.userYaw + (look ? Math.PI : 0);
      const fx = Math.cos(yaw), fz = -Math.sin(yaw);
      // (the height eases, so steps and bumps don't jolt the view)
      // (sat down or at a wheel: the head is lower, and it's the seat that's followed)
      const sat = this.aboard.sat, drv = this.aboard.driving;
      const ty = sat ? w.pos.y + 0.78 : w.group.position.y + (w.mode === 1 ? FLOAT + 0.2 : 1.42);
      c.wty = snap || c.wty == null || Math.abs(c.wty - ty) > 3 ? ty : damp(c.wty, ty, 0.1, dt);
      const tgt = v.set(w.pos.x, c.wty, w.pos.z);
      // (at a mate's wheel: back far enough to see the boat you're driving)
      const bl = drv ? clamp(this.aboard.spec().L || 6, 4, 60) : 0;
      const dist = (drv ? 3.5 + bl * 0.95 : 3.3 + 0.9 * smoothstep(2, 5, Math.abs(w.v))) + c.userPitch * 2.2;
      const h = (drv ? 1.3 + bl * 0.14 : 0.42) + c.userPitch * 3.2;
      const dx = tgt.x - fx * dist, dy = tgt.y + h, dz = tgt.z - fz * dist;
      const k = snap ? 1 : 1 - Math.exp(-dt * 10);
      c.pos.x += (dx - c.pos.x) * k;
      c.pos.y += (dy - c.pos.y) * k;
      c.pos.z += (dz - c.pos.z) * k;
      const gh = Math.max(this.world.carWater(c.pos.x, c.pos.z, p.time), this.walkGround(c.pos.x, c.pos.z, c.pos.y)) + 0.3;
      if (c.pos.y < gh) c.pos.y = gh;
      // (and out of the craft: up over it if it's in the way)
      const cb = this.craftBox();
      const co = this._wco || (this._wco = { x: 0, z: 0 });
      co.x = c.pos.x;
      co.z = c.pos.z;
      // (not on my own deck: there the view stays behind my shoulder)
      if (!(this.aboard.on && this.aboard.on.own) && this.boxPush(cb, co, c.pos.y, 0.35)) c.pos.y = Math.max(c.pos.y, cb.top + 0.4);
      cam.position.copy(c.pos);
      if (snap) c.look.copy(tgt);
      else c.look.lerp(tgt, 1 - Math.exp(-dt * 14));
      cam.up.set(0, 1, 0);
      cam.lookAt(c.look);
    }
    c.fov = damp(c.fov, fp ? 72 : 60, 0.4, dt);
    if (Math.abs(cam.fov - c.fov) > 0.02) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
  }

  // the OUT / IN button (stopped, or on foot)
  syncFootBtn() {
    const sb = $('btnSwap');
    if (sb) {
      const act = this.state === 'ride' ? this.trailerAction() : '';
      const lbl = this.surf && this.surf.on ? '' : act === 'launch' ? 'LAUNCH' : act === 'load' ? 'LOAD' : this.swapLabel();
      if (sb.hidden === !!lbl) sb.hidden = !lbl;
      if (lbl && sb.textContent !== lbl) sb.textContent = lbl;
    }
    // (SURF: off a ski or boat onto a board, and back)
    const sf = $('btnSurf');
    if (sf && this.surf) {
      const on = this.surf.on;
      const ss = this.state === 'ride' && !this.carPreview && !this.isCar && !this.walker && !this.world.river && (on || this.phys.tele.speed < 2);
      if (sf.hidden === ss) sf.hidden = !ss;
      const sl = on ? this.surf.craftWord() : 'SURF';
      if (sf.textContent !== sl) sf.textContent = sl;
    }
    const b = $('btnFoot');
    if (!b) return;
    const show = this.state === 'ride' && !this.carPreview && !(this.surf && this.surf.on) && (!!this.walker || this.phys.tele.speed < 2 || !!this.spec.boat);
    // (BOARD: onto the mate's boat beside you; OFF: back to your own craft.
    // Your own boat: GET UP from the wheel, WHEEL back to it)
    const ab = this.aboard.on;
    const lbl = ab ? (ab.own ? 'WHEEL' : ab.mode === 2 ? 'LEAVE WHEEL' : 'OFF') : this.aboard.nearR ? 'BOARD' : this.walker ? 'IN' : this.spec.boat ? 'GET UP' : 'OUT';
    if (b.hidden === show) b.hidden = !show;
    if (b.textContent !== lbl) b.textContent = lbl;
    // (aboard: SIT down, STAND up again; by a mate's wheel ASK TO DRIVE, or
    // DRIVE once they've said yes)
    const on = this.state === 'ride' && ab && this.walker;
    for (const [id, act] of [['btnSit', on ? this.aboard.act : ''], ['btnWheel', on ? this.aboard.wact : '']]) {
      const el = $(id);
      if (!el) continue;
      const sl = act === 'sit' ? 'SIT' : act === 'stand' ? 'STAND' : act === 'ask' ? 'ASK TO DRIVE' : act === 'wheel' ? 'DRIVE' : '';
      if (el.hidden === !!sl) el.hidden = !sl;
      if (sl && el.textContent !== sl) el.textContent = sl;
    }
  }

  setCam(mode) {
    this.camMode = mode;
    if (mode === DRONE_CAM) {
      // (how to fly it further out or closer in, said once each time)
      this.drone.start();
      const fly = (!this.walker || !!this.helm.live) && !this.surf.on;
      return this.showHint('Drone camera' + (!fly ? '' : this.input.usingGamepad ? ' · right stick up or down flies it closer or further out' : this.mobile ? ' · drag up or down on the picture to fly it closer or further out' : ' · mouse wheel, or <kbd>-</kbd> and <kbd>=</kbd>, flies it further out or closer'), fly ? 4 : 1.6);
    }
    this.showHint(['Chase camera', 'Wide camera', 'Low action camera', this.isCar && !this.isBike ? 'Bonnet camera' : 'Handlebar camera', this.isCar && !this.isBike ? 'Driver\'s seat' : 'First person', 'Side camera'][mode], 1.6);
  }

  // what opens the races and jobs list: its button on a phone, K on land
  // (Z is the 4WD's low range there), Z on the water
  jobsKey() {
    return this.mobile ? 'RACE' : this.isCar ? 'K' : 'Z';
  }

  showHint(html, secs = 4) {
    // (Tab is a button up top on a phone, D-pad right on a gamepad)
    if ((this.mobile || this.input.usingGamepad) && html.includes('<kbd>Tab</kbd>')) html = html.replaceAll('<kbd>Tab</kbd>', this.input.usingGamepad ? pb('RIGHT') : 'the <b>TO</b> button');
    if (this.mobile && !this.input.usingGamepad && !this.walker && !(this.surf && this.surf.on)) html = this.phoneKeys(html);
    this.ui.hint.innerHTML = html;
    this.ui.hint.classList.add('show');
    this.hintTimer = secs;
  }

  popTrick(label, pts, kind, earned) {
    const el = document.createElement('div');
    el.className = 'pop' + (kind === 'note' ? ' note' : '');
    el.textContent = label;
    if (kind !== 'note') {
      // (pts null: just the cash, for things picked up)
      if (pts !== null) {
        const b = document.createElement('b');
        b.textContent = '+' + pts.toLocaleString();
        el.appendChild(b);
      }
      if (earned && earned.cash) {
        const c = document.createElement('i');
        c.className = 'cash';
        c.textContent = '+' + money(earned.cash) + (earned.mult > 1 ? ' · ' + earned.mult + 'x' : '');
        el.appendChild(c);
      }
    }
    const pops = this.ui.pops;
    while (pops.children.length > 2) pops.firstChild.remove();
    pops.appendChild(el);
    // (the older ones step down by the new one's height: one with a cash line
    // under it is taller, and used to sit over the next)
    const step = Math.max(44, el.offsetHeight + 2);
    for (const c of pops.children) if (c !== el) c.style.marginTop = (parseFloat(c.style.marginTop || '0') + step) + 'px';
    setTimeout(() => el.remove(), 2200);
  }

  banner(text, secs = 1.6) {
    this.ui.banner.textContent = text;
    this.ui.banner.hidden = false;
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => (this.ui.banner.hidden = true), secs * 1000);
  }

  setupPointerOrbit() {
    let id = null;
    let lx = 0;
    let ly = 0;
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.state !== 'ride') return;
      id = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      this.cam.userYaw -= (e.clientX - lx) * 0.006;
      // (the drone: up and down flies it closer or further out)
      if (this.droneOn()) this.drone.zoomBy(Math.exp((e.clientY - ly) * 0.006));
      else this.cam.userPitch = clamp(this.cam.userPitch + (e.clientY - ly) * 0.004, -0.25, 0.7);
      this.cam.userT = 1.8;
      lx = e.clientX;
      ly = e.clientY;
    });
    const up = (e) => {
      if (e.pointerId === id) id = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    // the drone camera: the wheel flies it further out or closer in
    c.addEventListener(
      'wheel',
      (e) => {
        if (!this.droneOn()) return;
        e.preventDefault();
        this.drone.zoomBy(Math.exp(clamp(e.deltaY, -400, 400) * 0.0014));
      },
      { passive: false }
    );
    this._orbiting = () => id !== null;
  }

  // ------------------------------------------------------------- wipeout
  startWipeout(reason) {
    if (this.wipe.on) return;
    // (a boat that goes over while I'm up from the wheel, or a mate has it:
    // I'm back at it, and in the water with it)
    if (this.walker && this.spec.boat) this.endWalk();
    this.cleanT = 0;
    if (this.race.state === 'run') this.raceWiped = true;
    if (this.drag.busy) this.drag.cancel('wipe');
    const w = this.wipe;
    const p = this.phys;
    w.on = true;
    w.t = 0;
    w.why = reason;
    // (off a bike in the middle of a trick, or as it lands: that jump's worth nothing)
    const lost = this.isBike ? this.bikeTricks.fail() : 0;
    this.tricks.fail();
    this.banner(reason, 1.8);
    if (lost > 0) this.popTrick('TRICK LOST · ' + money(Math.round(lost * CASH_PER_POINT * this.starMult())) + ' GONE', 0, 'note', null);
    // throw the rider clear
    const rg = this.rider.group;
    this.rider.ragdoll = true;
    if (this.isBike) {
      // off a bike: from where their hips were, on with the bike's speed
      // (over the bars: thrown forward and tumbling head first)
      const hw = rg.localToWorld(this._wv1.copy(this.rider.hip));
      this.scene.attach(rg);
      rg.position.copy(hw);
      const sp = Math.hypot(p.vx, p.vz);
      const over = /BARS|CASED/.test(reason);
      w.vel.set(p.vx * (over ? 0.95 : 0.8), Math.max(p.vy, 0) + 1.6 + Math.min(2.5, sp * 0.08) + (over ? 1.2 : 0), p.vz * (over ? 0.95 : 0.8));
      w.spin.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, -(over ? 5 : 2.5) - Math.random() * 3);
      w.spin.applyQuaternion(rg.quaternion);
      w.landed = false;
      this.audio.crunch(0.5);
    } else {
      this.scene.attach(rg);
      w.vel.set(p.vx * 0.85, Math.max(p.vy, 0) + 3.2, p.vz * 0.85);
      w.spin.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6 - 3);
      this.audio.splash(0.8);
    }
    this.cam.shake = 1;
    this.input.rumble(1, 1, 450);
  }

  updateWipeout(dt) {
    if (this.isBike) return this.updateBikeWipe(dt);
    const w = this.wipe;
    const p = this.phys;
    w.t += dt;
    const rg = this.rider.group;
    const wh = this.world.waterHeight(rg.position.x, rg.position.z, p.time);
    if (rg.position.y > wh - 0.25) {
      w.vel.y -= 9.81 * dt;
      rg.position.addScaledVector(w.vel, dt);
      this._e.set(w.spin.x * dt, w.spin.y * dt, w.spin.z * dt);
      this._q.setFromEuler(this._e);
      rg.quaternion.premultiply(this._q);
      if (rg.position.y <= wh - 0.25 && !w.splashed) {
        w.splashed = true;
        for (let i = 0; i < 160; i++) {
          const a = Math.random() * 6.28;
          const s = 1 + Math.random() * 4;
          this.spray.emit(rg.position.x, wh + 0.05, rg.position.z, Math.cos(a) * s + w.vel.x * 0.3, 2 + Math.random() * 5, Math.sin(a) * s + w.vel.z * 0.3, 0.8 + Math.random(), 0.07, 0.35, 1, 0.5, 0.85, 0.12);
        }
        this.foam.stamp(rg.position.x, rg.position.z, 1.6, 1.2, 0.8);
        this.audio.splash(0.6);
      }
    } else {
      w.vel.multiplyScalar(Math.exp(-dt * 3));
      rg.position.x += w.vel.x * dt;
      rg.position.z += w.vel.z * dt;
      rg.position.y = damp(rg.position.y, wh - 0.35, 0.2, dt);
    }
    if (w.t > 2.6) this.respawn(false);
  }

  // off a dirt bike: they fly, hit the dirt, tumble and slide to a stop
  // and lie there (the bike does its own thing on its own physics). Back
  // on it a moment after everything stops.
  updateBikeWipe(dt) {
    const w = this.wipe;
    const p = this.phys;
    w.t += dt;
    const rg = this.rider.group;
    const gp = this._wg || (this._wg = {});
    const pos = rg.position;
    const floorAt = (x, z) => {
      const g = this.world.carGround(x, z, gp).h;
      const wl = this.world.carWater ? this.world.carWater(x, z, p.time) : -1e9;
      return Math.max(g, wl - 0.3);
    };
    const floor = floorAt(pos.x, pos.z) + 0.13;
    const sp = Math.hypot(w.vel.x, w.vel.z);
    if (!w.landed || pos.y > floor + 0.05 || w.vel.y > 0.5) {
      // flying (or bouncing)
      w.vel.y -= 9.81 * dt;
      pos.addScaledVector(w.vel, dt);
      this._e.set(w.spin.x * dt, w.spin.y * dt, w.spin.z * dt);
      this._q.setFromEuler(this._e);
      rg.quaternion.premultiply(this._q);
      if (pos.y <= floor) {
        const vy = -w.vel.y;
        pos.y = floor;
        // (a thump and a cloud of dust; a big one bounces)
        if (vy > 1.2) {
          this.audio.crunch(clamp(vy / 9, 0.2, 1));
          this.cam.shake = Math.max(this.cam.shake, clamp(vy / 12, 0.1, 0.6));
          this.input.rumble(0.4, 0.5, 160);
          this.dustPuff(pos.x, floor - 0.13, pos.z, 6 + vy * 3, sp);
        }
        w.vel.y = vy > 3 && !w.landed ? vy * 0.28 : 0;
        w.vel.x *= 0.72;
        w.vel.z *= 0.72;
        w.spin.multiplyScalar(0.55);
        w.landed = true;
      }
    } else {
      // tumbling and sliding along the ground
      pos.y = damp(pos.y, floor, 0.06, dt);
      const k = sp > 0.01 ? Math.max(0, sp - 6.5 * dt) / sp : 0;
      w.vel.x *= k;
      w.vel.z *= k;
      w.vel.y = 0;
      pos.x += w.vel.x * dt;
      pos.z += w.vel.z * dt;
      if (sp > 2 && Math.random() < dt * 12) this.dustPuff(pos.x, floor - 0.13, pos.z, 2, sp);
      // (lying flat, on their back, head the way they were going)
      const hx = sp > 0.3 ? w.vel.x / sp : w.hx ?? 1, hz = sp > 0.3 ? w.vel.z / sp : w.hz ?? 0;
      w.hx = hx;
      w.hz = hz;
      this._wm4.makeBasis(this._wv2.set(0, 1, 0), this._wv3.set(hx, 0, hz), this._wv4.set(hz, 0, -hx));
      this._q.setFromRotationMatrix(this._wm4);
      rg.quaternion.slerp(this._q, 1 - Math.exp(-dt * (sp > 2 ? 4 : 7)));
    }
    // arms and legs: flailing in the air, limp once they stop
    const still = w.landed ? clamp(1 - sp / 4, 0, 1) : 0;
    w.limp = Math.max(w.limp || 0, still);
    this.rider.sprawl(w.t, 1 - w.limp);
    if (w.landed && sp < 0.3) w.restT = (w.restT || 0) + dt;
    if (w.restT > 1.1 || w.t > 6) {
      w.restT = 0;
      w.limp = 0;
      this.respawn(false);
    }
  }

  // a little cloud of dust off the ground (a rider hitting the dirt)
  dustPuff(x, y, z, n, sp) {
    const g = this.world.carGround(x, z, this._wg2 || (this._wg2 = {}));
    this.carFx.puff(x, g.h, z, g.kind, n, sp);
  }

  respawn(toSafe) {
    // (on a track run: back to the last gate, with time added)
    if (this.courses && this.courses.onRespawn()) return;
    if (this.photo && this.photo.on) this.photo.exit();
    if (this.walker) this.endWalk();
    if (this.surf.on) this.surf.stop(false);
    const p = this.phys;
    const T0 = p.tele;
    const w = this.wipe;
    let x = p.px;
    let z = p.pz;
    let yaw = p.yaw;
    if (this.isCar) {
      // a 4WD: back on its wheels where it was, or at the last good spot
      // (a bike's picked up where it fell, unless it's in the water)
      const pickUp = this.isBike && !toSafe && !T0.drowned && T0.wet < 0.2;
      if (!pickUp && (toSafe || T0.uy < 0.5 || T0.drowned || T0.wet > 0.2)) {
        x = this.safe.x;
        z = this.safe.z;
        yaw = this.safe.yaw;
        // bogged: the last good spot's the same hole, so back the way you
        // came, to the last one clear of it
        const b = this.bogged;
        if (toSafe && b && p.time - b.t < 15 && Math.hypot(p.px - b.x, p.pz - b.z) < 6) {
          const q = (this.trail || []).filter((s) => Math.abs(Math.hypot(s.x - b.x, s.z - b.z) - 66) < 54).pop();
          if (q) ({ x, z, yaw } = q);
          this.bogged = null;
        }
      }
    } else if (MAP.gorge) {
      // on the river: back on the water just upstream, facing downstream
      const sp = MAP.gorge.safeSpot(MAP.gorge.st(x, z, {}).s);
      x = sp.x;
      z = sp.z;
      yaw = sp.yaw;
    } else if (toSafe || this.world.depthAt(x, z) < 1.2) {
      x = this.safe.x;
      z = this.safe.z;
      yaw = this.safe.yaw;
    }
    p.reset(x, z, yaw);
    this.replaceTrailer();
    this.race.jumped();
    w.on = false;
    w.splashed = false;
    w.landed = false;
    w.restT = w.limp = 0;
    this.rider.ragdoll = false;
    this.skiGroup.add(this.rider.group);
    this.rider.group.position.set(0, 0, 0);
    this.rider.group.quaternion.identity();
    this.rider.group.scale.set(1, 1, 1);
    this.ui.flash.style.transition = 'none';
    this.ui.flash.style.opacity = '0.55';
    requestAnimationFrame(() => {
      this.ui.flash.style.transition = 'opacity 0.5s';
      this.ui.flash.style.opacity = '0';
    });
    this.tricks.lastYaw = null;
    this.stuckT = 0;
  }

  // a 4WD on its roof or side (or drowned in the creek) goes back on its
  // wheels after a moment
  checkRollover(dt) {
    const T = this.phys.tele;
    const w = this.wipe;
    if (T.uy < 0.3 && T.speed < 3) w.flipT += dt;
    else w.flipT = Math.max(0, w.flipT - dt);
    w.drownT = T.drowned && T.speed < 1 ? (w.drownT || 0) + dt : 0;
    if (w.flipT > 2.2 || w.drownT > 3) {
      this.banner(w.drownT > 3 ? 'DROWNED IT' : 'ROLLED IT', 1.8);
      if (this.race.state === 'run') this.raceWiped = true;
      w.flipT = 0;
      w.drownT = 0;
      this.respawn(true);
    }
  }

  // a dirt bike: the physics says when you've come off (and why)
  checkBikeCrash(dt) {
    const p = this.phys;
    if (p.crashed) {
      const why = p.crashed;
      p.crashed = '';
      return this.startWipeout(why);
    }
    // (stuck on its side without a crash: off you get)
    const T = p.tele, w = this.wipe;
    if (T.uy < 0.35 && T.speed < 2) w.flipT += dt;
    else w.flipT = Math.max(0, w.flipT - dt);
    if (w.flipT > 1.2) {
      w.flipT = 0;
      p.crash('CRASHED');
    }
  }

  checkWipeout(dt) {
    if (this.isBike) return this.checkBikeCrash(dt);
    if (this.isCar) return this.checkRollover(dt);
    const T = this.phys.tele;
    const w = this.wipe;
    // riding waves is forgiving: more time to come back from a roll, and it
    // takes a harder, more crooked landing to put you off
    const a = this.phys.assist || 0;
    const touching = T.wet > 0.15 || T.ground > 0.05;
    // (a tinny stood right up on its stern is not a crash)
    const bs = this.phys.bs;
    // a racing cat with the wind under its floor: over backwards and on to its
    // back, and nobody is driving it from there
    if (bs && bs.st === 'over' && (T.uy < -0.3 || bs.t > 1.2)) return this.startWipeout('BLOWN OVER');
    if (T.uy < (bs && bs.st !== 'flat' ? -0.1 : 0.12) && touching) w.flipT += dt;
    else w.flipT = Math.max(0, w.flipT - dt * 2);
    if (w.flipT > 0.3 + 0.5 * a) return this.startWipeout('WIPEOUT');
    // landed still stretched out in a Superman: off the back you go
    if (T.superman > 0.45 && touching && !T.airborne) return this.startWipeout('BAILED');
    const im = this.effects.impactFlag || 0;
    if (im > 9.5 + 4 * a && (Math.abs(T.roll) > 0.75 + 0.35 * a || T.pitch < -0.6 - 0.3 * a || T.pitch > 1.25 + 0.2 * a)) return this.startWipeout('WIPEOUT');
    if (T.ground > 0.3 && T.speed > 14 && this.world.depthAt(this.phys.px, this.phys.pz) < 0.3) return this.startWipeout(this.world.river ? 'HIT THE ROCKS' : 'BEACHED IT');
  }

  // --------------------------------------------------------------- camera
  snapCamera() {
    const c = this.cam;
    c.yaw = this.phys.yaw;
    this.updateCamera(1, true);
  }

  // the menu: a slow orbit round your craft, or (on the RIDER tab) close on
  // you. The picture is shifted so you sit in the clear middle of the screen,
  // between the open tab and the right-hand column.
  // a pop-out screen over the menu: CUSTOMISE, the season pass, the Pearl shop or the surf shop
  get popOpen() {
    return (!!this.locker && this.locker.isOpen) || (!!this.pass && this.pass.isOpen) || (!!this.surfShop && this.surfShop.inMenu);
  }

  closePop() {
    if (this.locker && this.locker.isOpen) this.locker.close();
    if (this.pass && this.pass.isOpen) this.pass.close();
    if (this.surfShop && this.surfShop.inMenu) this.surfShop.close();
  }

  // (the one that is open: { stage: its clear space, kind: what is being looked at }, or null)
  popOut() {
    if (this.locker && this.locker.isOpen) return { stage: $('lkStage'), kind: this.locker.kind };
    // (the surf shop: a surfboard held up where your craft is, surfshop.js)
    if (this.surfShop && this.surfShop.inMenu) return this.surfShop.stage();
    return this.pass ? this.pass.stage() : null;
  }

  menuCamera(dt, snap) {
    const p = this.phys, c = this.cam, cam = this.camera;
    const W = innerWidth, H = innerHeight;
    // (a pop-out screen: the clear space beside its tiles, and close on you for the outfits)
    const pop = this.popOut();
    const lk = !!pop;
    // (a style being shown off has the screen to itself: tryon.js)
    const tr = this.preview ? this.preview.on : null;
    const riderTab = tr ? tr.cam === 'you' : lk ? pop.kind === 'fit' && !this.spec.car : this.menuTab === 'rider';
    // where on the screen: the middle of the clear space (none on small
    // screens, where the panels cover the middle)
    this.stageT = (this.stageT || 0) - dt;
    if (this.stageT <= 0 || snap || this.snapStage) {
      this.snapStage = false;
      this.stageT = 0.4;
      const st = lk ? pop.stage : $('stage');
      this.stageRect = st && st.offsetParent !== null ? st.getBoundingClientRect() : null;
    }
    const sr = !tr && this.stageRect && this.stageRect.width > 60 && this.stageRect.height > 60 ? this.stageRect : null;
    // boats are three or four times longer than a ski: stand back to match
    const big = this.spec.boat ? 1 + Math.max(0, (this.spec.L || 3.4) / 3.6 - 1) * 0.75 : isBike(this.spec) ? 1.1 : this.spec.car ? 1.5 : 1;
    const des = this._mcd || (this._mcd = new THREE.Vector3());
    const lookAt = this._mcl || (this._mcl = new THREE.Vector3());
    let fov = 40;
    const mw = this.menuWalker;
    if (riderTab && (mw || (this.rider && this.rider.group.visible))) {
      // you, filling the clear space: waist up on your craft, head to toe
      // standing by the 4WD
      c.rOrbit = (c.rOrbit || 0) + dt * 0.3;
      const head = mw ? mw.rider.head : this.rider.head;
      head.updateWorldMatrix(true, false);
      const hp = head.getWorldPosition(this._mch || (this._mch = new THREE.Vector3()));
      const base = mw ? mw.yaw : p.yaw;
      const a = base + 0.5 + Math.sin(c.rOrbit) * 0.5;
      fov = 34;
      // (a name tag being tried on sits over the head: room for it)
      const span = mw ? 2.0 + (tr && tr.span ? 0.7 : 0) : (tr && tr.span) || 1.25; // metres to fit
      const mid = mw ? 0.78 - (tr && tr.span ? 0.3 : 0) : tr && tr.mid !== undefined ? tr.mid : 0.36; // how far below the head the middle is
      const room = (sr ? Math.min(sr.height, sr.width * 1.4) : H * 0.55) * 0.82;
      const d = clamp((H * span) / (room * 2 * Math.tan((fov * Math.PI) / 360)), 1.6, 14);
      des.set(hp.x + Math.cos(a) * d, hp.y - mid + 0.12 + d * 0.06, hp.z - Math.sin(a) * d);
      lookAt.set(hp.x, hp.y - mid, hp.z);
    } else if (tr && this.preview.camera(des, lookAt, big)) {
      fov = 46;
    } else if (lk && pop.board && pop.board.camera(des, lookAt, sr, dt)) {
      // (the surf shop: the board you are looking at, turning in the clear space)
      fov = 34;
    } else {
      c.orbit += dt * 0.22;
      let r = (this.mobile || innerWidth < 760 ? 7.2 : 8.2) * big;
      // (CUSTOMISE: closer, for a good look, but back far enough to fit the space there is)
      if (lk && sr) r = Math.max(6 * big, H / (0.728 * Math.min(sr.width / ((this.spec.L || 3.4) + 1), sr.height / 2.4)));
      des.set(p.px + Math.cos(c.orbit) * r, p.py + 1.55 * Math.sqrt(big) + 0.5 * (big - 1), p.pz + Math.sin(c.orbit) * r);
      lookAt.set(p.px, p.py + 0.35 + 0.35 * (big - 1), p.pz);
      if (mw) lookAt.lerp(mw.pos, 0.25);
    }
    // (keeping up with a craft that is moving)
    const k = snap ? 1 : 1 - Math.exp(-dt * (tr && tr.speed ? 7 : 3));
    c.pos.lerp(des, k);
    c.look.lerp(lookAt, k);
    c.fov = damp(c.fov, fov, 0.3, dt);
    cam.position.copy(c.pos);
    const wh = Math.max(this.world.waterHeight(cam.position.x, cam.position.z, p.time), this.world.groundAt(cam.position.x, cam.position.z));
    if (cam.position.y < wh + 0.4) cam.position.y = wh + 0.4;
    cam.up.set(0, 1, 0);
    cam.lookAt(c.look);
    if (Math.abs(cam.fov - c.fov) > 0.01) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
    let tx = 0, ty = 0;
    if (sr) {
      tx = sr.left + sr.width / 2 - W / 2;
      ty = sr.top + sr.height * (riderTab || (lk && pop.board) ? 0.5 : 0.55) - H / 2;
    }
    const o = this._stageOff || (this._stageOff = { x: 0, y: 0 });
    const ko = snap ? 1 : 1 - Math.exp(-dt * 5);
    o.x += (tx - o.x) * ko;
    o.y += (ty - o.y) * ko;
    if (Math.abs(o.x) > 0.5 || Math.abs(o.y) > 0.5) cam.setViewOffset(W, H, -o.x, -o.y, W, H);
    else if (cam.view && cam.view.enabled) cam.clearViewOffset();
    // (a name tag being tried on: over your head, where the camera now is)
    if (tr && tr.kind === 'tag') {
      cam.updateMatrixWorld();
      this.preview.place(cam, (mw ? mw.rider : this.rider).head, this._mct || (this._mct = new THREE.Vector3()));
    }
  }

  // a 4WD in the garage: you stand by the driver's door, arms crossed (on
  // the water you sit on your craft)
  syncMenuWalker(dt) {
    const want = this.state === 'menu' && this.isCar && !this.isBike && !this.carPreview && !!MAP.coast && !this.showcaseOn;
    if (!want) {
      if (this.menuWalker) this.dropMenuWalker();
      return;
    }
    let w = this.menuWalker;
    if (!w) {
      w = this.menuWalker = new Walker(this.scene, this.riderLk);
      w.pose = 'crossed';
      w.rider.dry = true; // (dressed to drive: no life vest)
      w.rider.dress();
      const k = this.sky.time.ambient * 1.05;
      w.group.traverse((o) => {
        if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = k;
      });
    }
    const b = this.craftBox();
    const rx = -b.fz, rz = b.fx;
    const x = b.x + rx * (b.hw + 0.7) + b.fx * 0.9, z = b.z + rz * (b.hw + 0.7) + b.fz * 0.9;
    w.place(x, this.walkGround(x, z, b.y + 2), z, Math.atan2(-rz, rx) + 0.35);
    w.hold(dt);
    // (so nobody is in the seat)
    if (this.rider) this.rider.group.visible = false;
  }

  dropMenuWalker() {
    if (!this.menuWalker) return;
    this.menuWalker.dispose();
    this.menuWalker = null;
    if (this.rider) this.rider.group.visible = this.riderShown(this.spec);
  }

  updateCamera(dt, snap = false) {
    // (at the wheel of a mate's boat: their boat is followed the way my own
    // is, by the copy of it that runs here, helm.js. First person stays at
    // my own eyes, as on foot)
    const hp = this.state === 'ride' && this.walker && this.camMode !== 4 && !this.wipe.on && !this.watching && !this.showcaseOn ? this.helm.live : null;
    if (!!hp !== !!this._helmCam) {
      this._helmCam = !!hp;
      snap = true;
    }
    // (out of first person: my own head and shoulders are drawn again)
    if (hp && this.walker._fp) {
      this.walker._fp = false;
      this.walker.rider.setFirstPerson(false);
    }
    const p = hp || this.phys;
    const spec = hp ? this.helm.r.spec : this.spec;
    const car = !hp && this.isCar, bike = !hp && this.isBike;
    const T = p.tele;
    const c = this.cam;
    const cam = this.camera;
    // a phone held upright: the picture sits higher, so your craft is in the
    // clear between the top of the HUD and the buttons, not behind them
    const W = innerWidth;
    const H = innerHeight;
    const lift = this.state === 'ride' && this.mobile && !this.showcaseOn && !this.photo.on && W <= 720 && H > W * 1.2 ? Math.round(H * LIFT(H)) : 0;
    if (lift) {
      const v = cam.view;
      if (!v || !v.enabled || v.offsetY !== lift || v.fullWidth !== W || v.fullHeight !== H) cam.setViewOffset(W, H, 0, lift, W, H);
    } else if ((this.state !== 'menu' || this.showcaseOn) && cam.view && cam.view.enabled) {
      // (only the menu shifts the picture over, into the gap between its panels)
      cam.clearViewOffset();
      if (this._stageOff) this._stageOff.x = this._stageOff.y = 0;
    }
    // on a stand-up, X is the trick button rather than look-behind
    // pad X: hold to look behind on the water. In the air a fresh press of X
    // is a Superman on a sit-down, so only keep looking back if it was
    // already held when the ski took off.
    if (!T.airborne) this.lookHeldAir = true;
    else if (!this.input.padLook) this.lookHeldAir = false;
    const look = this.lookBack || (this.input.padLook && !spec.standup && (!car || bike) && this.lookHeldAir);
    // (one bad number would freeze the camera for good: start it afresh)
    if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.look.x + c.look.y + c.look.z + c.yaw + (c.rooster || 0))) {
      c.pos.set(p.px, p.py + 2, p.pz);
      c.look.set(p.px, p.py, p.pz);
      c.yaw = p.yaw;
      c.rooster = 0;
      snap = true;
    }
    const target = this._v.set(p.px, p.py, p.pz);
    if (this.wipe.on) target.lerp(this.rider.group.position, 0.5);

    if (this.showcaseOn) return this.showcaseCamera(dt);
    if (this.watching && this.state === 'ride' && spectateCamera(dt)) return;
    if (this.walker && this.state === 'ride' && !hp) return this.walkCamera(dt, snap, look);
    if (this.surf.on && this.state === 'ride') return this.surf.camera(dt, snap, look);
    if (this.state === 'menu') return this.menuCamera(dt, snap);

    const modes = [
      { dist: 6.8, h: 2.35, look: 1.4, lookH: 0.75, fov: 62 },
      { dist: 11.5, h: 4.6, look: 1.0, lookH: 0.6, fov: 58 },
      { dist: 4.4, h: 1.05, look: 1.6, lookH: 0.7, fov: 70 },
      { dist: 0, h: 0, look: 6, lookH: 0, fov: 78 },
      { dist: 0, h: 0, look: 6, lookH: 0, fov: 80 },
      // side on, a little behind, looking back past the craft so the rooster
      // tail is in the picture
      { dist: 8.5, h: 1.6, look: 0, lookH: 0.8, fov: 56, side: 1.32, back: 1.6 },
      // the drone: far out behind and above (dronecam.js flies it)
      { dist: 1, h: 0, look: 0, lookH: 0, fov: 44, drone: true },
    ];
    let m = modes[this.camMode];
    // a boat is far bigger than a ski: pull the camera back and up to match
    if (spec.boat && m.dist > 0) {
      const k = Math.max(1, spec.L / 4.6);
      m = { ...m, dist: m.dist * k, h: m.h * k * 0.8, look: m.look * k, lookH: m.lookH * k * 0.7, back: (m.back || 0) * k };
    }
    // a 4WD: a touch further back and higher, to see the ground ahead
    if (car && !bike && m.dist > 0) m = { ...m, dist: m.dist * 1.12 + 0.6, h: m.h * 1.08, lookH: m.lookH + 0.35 };
    // (a bike: a little higher than for a ski, to see the jumps coming)
    else if (bike && m.dist > 0) m = { ...m, dist: m.dist + 0.3, h: m.h * 1.06 + 0.1, lookH: m.lookH + 0.3 };
    // on the drag strip: pulled back and turned a little towards the other
    // lane, so the rival is in the picture alongside you
    c.drag = damp(c.drag || 0, this.drag.camSide && m.dist > 0 && !m.side && !look ? 1 : 0, 0.6, dt);
    if (c.drag > 0.001) m = { ...m, dist: m.dist * (1 + 0.35 * c.drag), h: m.h * (1 + 0.15 * c.drag) };
    const spd = T.speed;

    // follow a blend of where the ski points and where it is actually going
    let dx = p.fhx;
    let dz = p.fhz;
    if (spd > 2.5) {
      const vx = p.vx / spd;
      const vz = p.vz / spd;
      const back = vx * p.fhx + vz * p.fhz;
      let k = 0.62 * smoothstep(2.5, 9, spd);
      if (back < 0) k = Math.max(k, smoothstep(0.1, -0.5, back));
      // (a bike in the air: behind the way it's flying, not the way it's
      // pointing, so a whip is seen side on and a flip doesn't spin the view)
      if (bike && T.airborne) k = Math.max(k, smoothstep(0.08, 0.3, T.airTime || 0));
      // (and in a slide: behind the way it's going, so the bike's seen
      // crossed up with its back wheel hung out, not the world swinging round)
      if (bike && (T.slideK || 0) > 0.02) k = Math.max(k, 0.62 + 0.3 * T.slideK);
      dx = lerp(p.fhx, vx, k);
      dz = lerp(p.fhz, vz, k);
    }
    const want = Math.atan2(-dz, dx);
    const diff = wrapAngle(want - c.yaw);
    // (a 4WD: a little looser, so you see it turn in and slide)
    const four = car && !bike;
    c.yaw = snap ? want : c.yaw + diff * (1 - Math.exp(-dt * (four ? 1.75 + spd * 0.08 : 2.2 + spd * 0.12)));
    const cs = this.input.camStick;
    if (this.state === 'ride' && (cs.x || cs.y)) {
      c.userYaw -= cs.x * dt * 2.8;
      // (the drone: the stick flies it closer or further out)
      if (m.drone) this.drone.zoomBy(Math.exp(cs.y * dt * 1.6));
      else c.userPitch = clamp(c.userPitch + cs.y * dt * 1.4, -0.25, 0.7);
      c.userT = 0.9;
    }
    if (m.drone) {
      // (- and = too, and the square brackets)
      const ks = this.input.keys;
      const dz = (ks.has('Minus') || ks.has('NumpadSubtract') || ks.has('BracketLeft') ? 1 : 0) - (ks.has('Equal') || ks.has('NumpadAdd') || ks.has('BracketRight') ? 1 : 0);
      if (dz) this.drone.zoomBy(Math.exp(dz * dt * 1.6));
    }
    if (c.userT > 0 && !this._orbiting() && !(cs.x || cs.y)) c.userT -= dt;
    if (c.userT <= 0) {
      c.userYaw = damp(c.userYaw, 0, 0.35, dt);
      c.userPitch = damp(c.userPitch, 0, 0.35, dt);
    }
    // swing out to a rear three-quarter view when the rooster tail is up so you can see it
    c.rooster = damp(c.rooster || 0, clamp((hp ? 0 : this.effects.rooster || 0) * 1.6, 0, 1) * smoothstep(4, 12, spd), 0.9, dt);
    // (bashing a tinny: round to the side of it, clear of the water it throws
    // back at you, and it stays there from one bounce to the next)
    if (spec.bash) {
      const bs = p.bs;
      if (bs && (bs.st !== 'flat' || bs.since < 0.1)) c.bashT = 1.6;
      else c.bashT = Math.max(0, (c.bashT || 0) - dt);
    } else c.bashT = 0;
    c.bash = damp(c.bash || 0, c.bashT > 0 ? 1 : 0, c.bashT > 0 ? 0.35 : 0.8, dt);
    const swing = Math.max(c.rooster * 0.62, c.bash * 0.85);
    if (this.drag.camSide) c.dragSide = this.drag.camSide;
    const yaw = c.yaw + c.userYaw + (m.side ? m.side : swing * (1 - c.drag)) + c.drag * 0.25 * (c.dragSide || 0) + (look ? Math.PI : 0);
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);

    const fp = this.camMode === 4 && !this.wipe.on;
    // (your head, body and shoulders, right beside your eyes, out of the way)
    if (!hp && this._fpArms !== fp) {
      this._fpArms = fp;
      this.rider.setFirstPerson(fp);
    }
    // (a 4WD swaps its glass and rough inside for a proper cockpit)
    // (a boat: your own hands on its wheel, its gauges; the rider steps aside)
    // (a tinny has no helm: you look out of the driver's own eyes)
    const helmFp = fp && !!spec.boat && !this.model.tiller;
    if (!hp && this.model && this.model.setFirstPerson) this.model.setFirstPerson(fp && (car || helmFp), this.rider && this.rider.colors);
    // (in a 4WD's driver's seat the cockpit has your own arms on the wheel)
    if (!hp && this.rider) this.rider.group.visible = this.riderShown(spec) && !helmFp && !(fp && car && !bike);
    const near = fp ? 0.04 : 0.15;
    if (cam.near !== near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    if (m.drone) {
      this._fpWas = false;
      this.drone.update(this, dt, snap, look, target, p, spec);
    } else if ((fp || this.camMode === 3) && car && !bike) {
      // in the 4WD: the driver's seat (right-hand drive), or on the bonnet
      const g = this.skiGroup;
      const ck = fp && this.model.cockpit;
      // (in the cockpit: at the driver's eyes, looking a touch down the road
      // so the dash and the gauges are in view; looking back, over the seats)
      const eL = ck ? (look ? ck.eyeBack : ck.eye) : null;
      const eye = (ck ? eL.clone() : new THREE.Vector3(...(spec.car.bonnetCam || [1.05, 0.42, 0]))).applyMatrix4(g.matrixWorld);
      const ahead = (ck ? new THREE.Vector3(eL.x + (look ? -10 : 10), eL.y + (look ? -0.5 : -1.0), eL.z) : new THREE.Vector3(12, 0.0, 0)).applyMatrix4(g.matrixWorld);
      cam.position.copy(eye);
      cam.up.set(T.ux, T.uy, T.uz).lerp(new THREE.Vector3(0, 1, 0), 0.4).normalize();
      const prev = cam.quaternion.clone();
      cam.lookAt(ahead);
      if (!snap && this._fpWas) {
        const target = cam.quaternion.clone();
        cam.quaternion.copy(prev).slerp(target, 1 - Math.exp(-dt * 18));
      }
      this._fpWas = true;
    } else if (helmFp && this.model.helm) {
      // at a boat's helm: rigid on the boat (like the 4WD), the horizon
      // steadied a little the way your head does it
      const hm = this.model.helm, bg = this.model.b.group;
      const eL = hm.eye;
      const eye = eL.clone().applyMatrix4(bg.matrixWorld);
      const ahead = new THREE.Vector3(eL.x + (look ? -10 : 10), eL.y - (look ? 0.6 : 10 * Math.tan(-hm.pitch)), eL.z).applyMatrix4(bg.matrixWorld);
      cam.position.copy(eye);
      cam.up.set(T.ux, T.uy, T.uz).lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
      const prev = cam.quaternion.clone();
      cam.lookAt(ahead);
      if (!snap && this._fpWas) {
        const target = cam.quaternion.clone();
        cam.quaternion.copy(prev).slerp(target, 1 - Math.exp(-dt * 16));
      }
      this._fpWas = true;
    } else if (fp) {
      // first person: at the rider's eyes. Looks where the ski is heading
      // plus some of the rider's head turn into the corner, with the horizon
      // steadied the way a real head does it (the body's lean is ignored).
      const g = this.skiGroup;
      const head = this.rider.head;
      const eye = new THREE.Vector3().copy(head.position).applyMatrix4(g.matrixWorld);
      const hy = this.rider.headYaw * 0.4;
      const c0 = Math.cos(hy);
      const s0 = Math.sin(hy);
      // rotate the heading left for +hy (ski +Z is starboard)
      let hx = p.fhx * c0 + p.fhz * s0;
      let hz = p.fhz * c0 - p.fhx * s0;
      // (looking down past the bars and your hands to the water ahead)
      let pitch = clamp(T.pitch, -0.6, 1.2) * 0.55 - (spec.standup ? 0.46 : 0.33);
      if (look) {
        // turn round to look over your shoulder at the wake
        hx = -p.fhx;
        hz = -p.fhz;
        pitch = -clamp(T.pitch, -0.6, 1.2) * 0.4 - 0.1;
      }
      const dir = new THREE.Vector3(hx * Math.cos(pitch), Math.sin(pitch), hz * Math.cos(pitch));
      const md = this.model;
      if (look) {
        eye.addScaledVector(dir, -0.05);
        eye.y += 0.1;
      } else if (md.tiller) {
        eye.addScaledVector(this._v.set(T.fx, T.fy, T.fz), 0.06);
        eye.y += 0.05;
      } else if (md.gripL && md.gripR) {
        // behind and over the bars (the rider's head moves about; this is
        // steady, and the bars, your hands and the display stay in view)
        const gl = md.gripL.getWorldPosition(this._v), gr = md.gripR.getWorldPosition(new THREE.Vector3());
        const su = !!spec.standup;
        eye.copy(gl).add(gr).multiplyScalar(0.5);
        eye.x -= p.fhx * (su ? 0.5 : 0.5);
        eye.z -= p.fhz * (su ? 0.5 : 0.5);
        eye.addScaledVector(this._v.set(T.ux, T.uy, T.uz).lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize(), su ? 0.68 : 0.5);
      } else {
        eye.x -= hx * 0.12;
        eye.z -= hz * 0.12;
        eye.y += 0.07;
      }
      cam.position.copy(eye);
      cam.up.set(T.ux, T.uy, T.uz).lerp(new THREE.Vector3(0, 1, 0), 0.65).normalize();
      const prev = cam.quaternion.clone();
      cam.lookAt(this._v.copy(eye).add(dir));
      // smooth toward the new view (slerp from a copy: slerping a quaternion
      // into itself froze the camera on its first direction)
      if (!snap && this._fpWas) {
        const target = cam.quaternion.clone();
        cam.quaternion.copy(prev).slerp(target, 1 - Math.exp(-dt * 16));
      }
      this._fpWas = true;
    } else if (this.camMode === 3) {
      // handlebar cam: rigidly on the ski, behind the rider's shoulders
      const g = hp ? this.helm.r.group : this.skiGroup;
      const local = new THREE.Vector3(-0.55, 1.42, 0);
      cam.position.copy(local).applyMatrix4(g.matrixWorld);
      const look = new THREE.Vector3(8, 0.6, 0).applyMatrix4(g.matrixWorld);
      cam.up.set(T.ux, T.uy, T.uz).lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
      cam.lookAt(look);
      this._fpWas = false;
    } else {
      this._fpWas = false;
      const rk = m.side ? 0 : Math.max(c.rooster, c.bash * 0.45);
      // (towing: back and up far enough to see over the boat on the trailer)
      const tw = car && this.trailer && this.trailer.hitched && !m.side ? this.trailer.D.Lt * 0.8 + 1.5 : 0;
      // (a 4WD pulls away as it accelerates, the view opens into a corner)
      const cc = four ? carChase(c, T, dt, snap) : NO_CAR_CAM;
      // (a dirt bike off a jump: back and up a little, to see what the rider
      // does up there and where it's coming down; and going right round in
      // a flip the camera stays where it was, it doesn't climb with the nose)
      const bk = !!bike && !this.wipe.on;
      c.air = damp(c.air || 0, bk && T.airborne && T.airTime > 0.25 && (T.tLand || 0) > 0.25 ? 1 : 0, 0.45, dt);
      const cp = bk ? clamp(T.pitch, -0.6, 0.9) * (1 - (T.tuck || 0)) : T.pitch;
      // (in a slide: in closer and lower, down where the dirt's flying)
      c.slide = damp(c.slide || 0, bk && !T.airborne ? T.slideK || 0 : 0, 0.35, dt);
      const dist = m.dist + spd * 0.055 * (1 - 0.5 * c.air) * (1 - 0.45 * c.slide) + c.userPitch * 2 + rk * 3.5 + tw + c.air * 0.3 + cc.pull;
      const h = m.h + c.userPitch * 5 + Math.max(0, cp) * 1.2 + rk * 0.6 + tw * 0.3 + c.air * 0.45 - (m.dist > 0 ? c.slide * 0.22 : 0) + cc.lift;
      const des = new THREE.Vector3(target.x - fx * dist, target.y + h, target.z - fz * dist);
      if (snap) c.pos.copy(des);
      else {
        c.pos.x = des.x;
        c.pos.z = des.z;
        c.pos.y = damp(c.pos.y, des.y, 0.16, dt);
      }
      const wh = Math.max(this.world.waterHeight(c.pos.x, c.pos.z, p.time), this.world.groundAt(c.pos.x, c.pos.z)) + 0.45;
      if (c.pos.y < wh) c.pos.y = wh;
      cam.position.copy(c.pos);
      // (a bike landing off a jump: the camera sinks with the hit and comes back up)
      c.dip = damp(c.dip || 0, 0, 0.22, dt);
      cam.position.y -= c.dip;
      c.shake = Math.max(0, c.shake - dt * 2.2);
      const sh = c.shake * 0.12 + smoothstep(18, 32, spd) * 0.012 + cc.rough;
      if (sh > 0) {
        cam.position.x += (Math.random() - 0.5) * sh;
        cam.position.y += (Math.random() - 0.5) * sh;
        cam.position.z += (Math.random() - 0.5) * sh;
      }
      const la = new THREE.Vector3(target.x + fx * m.look - dx * (m.back || 0) - fz * cc.side, target.y + m.lookH, target.z + fz * m.look - dz * (m.back || 0) + fx * cc.side);
      if (snap) c.look.copy(la);
      else c.look.lerp(la, 1 - Math.exp(-dt * 14));
      cam.up.set(-T.roll * 0.12 * fz * 0, 1, 0);
      cam.lookAt(c.look);
      // (a bike laid over in a whip: the horizon stays where it is)
      // (and the bars shaking after a bad landing: the view rocks with them)
      cam.rotateZ(-T.roll * 0.1 * (1 - (c.air || 0)) + (bk ? (T.wobble || 0) * 0.04 : 0));
    }
    // (first person: a natural view, a little wider with speed)
    const fovT = fp ? (car && !bike ? 60 : spec.boat ? 66 : 72) + smoothstep(8, 32, spd) * (car ? 5 : 8) : m.fov + (four ? smoothstep(5, 28, spd) * 15 : smoothstep(8, 32, spd) * 14) - (m.dist > 0 ? (c.air || 0) * 9 : 0);
    // (up off a jump on a bike the view closes in on the rider: the hang at the top)
    c.fov = damp(c.fov, fovT, 0.4, dt);
    // (a pop off a lip: the view jumps wide for a moment as it's flung up)
    c.kick = damp(c.kick || 0, 0, 0.2, dt);
    const fovNow = c.fov + (fp ? 0 : c.kick * 7);
    if (Math.abs(cam.fov - fovNow) > 0.02) {
      cam.fov = fovNow;
      cam.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------------ HUD
  updateHUD(dt) {
    this.syncFootBtn();
    this.syncTouch(dt);
    this.updateBoard(dt);
    // (at the wheel of a mate's boat: that boat's gauges, as my hands have it)
    const hp = this.isCar ? null : this.helm.live;
    const P = hp || this.phys, S = hp ? this.helm.r.spec : this.spec;
    const T = P.tele;
    const u = this.ui;
    const cch = this.uiCache;
    const set = (k, el, v) => {
      if (cch[k] !== v) {
        cch[k] = v;
        el.textContent = v;
      }
    };
    set('speed', u.speed, String(Math.round((this.aboard.driving ? this.aboard.speed() : T.speed) * 3.6)));
    if (this.isCar) return this.updateCarHud(T, set, dt);
    const rn = clamp((T.rpmN - 0.11) / 0.89, 0, 1.03);
    u.rpmFill.style.transform = `scaleX(${clamp(0.08 + rn * 0.92, 0, 1).toFixed(3)})`;
    const lim = this.audio.limiter || (T.rpmN > 1.02 && P.ctrl.throttle > 0.5 ? 1 : 0);
    const rpmTop = T.lcArmed ? S.idleRpm + (S.maxRpm - S.idleRpm) * (((S.launchRpm ?? 0.62) - 0.11) / 0.89) : S.maxRpm;
    // (a cammed motor at idle: the revs jump with every bark)
    const lopeRpm = (S.lopeRpm || 0) * (T.lope || 0) * (T.lopeQ || 0);
    const rpmShow = lim > 0.5 ? rpmTop - (Math.sin(performance.now() * 0.069) > 0 ? 0 : 350) : S.idleRpm + (S.maxRpm - S.idleRpm) * Math.min(rn, 1) + lopeRpm;
    set('rpm', u.rpmVal, String(Math.round(rpmShow / 50) * 50));
    if (lopeRpm) u.rpmFill.style.transform = `scaleX(${clamp(0.08 + (rn + lopeRpm / (S.maxRpm - S.idleRpm)) * 0.92, 0, 1).toFixed(3)})`;
    u.rpmFill.classList.toggle('lim', lim > 0.5);
    const trim = P.trim;
    const lit = Math.round(trim * 4);
    // (a boat's power trim reads out like the gauge on the dash: trimmed in
    // below zero, up to 100% of the trim range, then the tilt)
    const propBoat = S.boat && S.drive !== 'jet';
    const fine = propBoat ? Math.round(trim * 40) : lit;
    if (cch.trim !== fine) {
      cch.trim = fine;
      this.vtsBars.forEach((b, i) => {
        const k = i - 4;
        b.classList.toggle('on', k === 0 || (lit > 0 && k > 0 && k <= lit) || (lit < 0 && k < 0 && k >= lit));
      });
      u.trimVal.textContent = S.standup ? '—' : propBoat ? (trim > 0.7 ? 'TILT ' + Math.round(((trim - 0.7) / 0.3) * 100) + '%' : Math.round((trim / (trim < 0 ? 1 : 0.7)) * 100) + '%') : (lit > 0 ? '+' : '') + lit;
    }
    // (a boat's prop: biting, venting near the surface, or right out)
    const pump = S.boat && S.drive !== 'jet' ? (T.pumpLoad > 0.85 ? 'BITING' : T.pumpLoad > 0.3 ? 'VENTING' : 'AIR') : T.pumpLoad > 0.5 ? 'LOADED' : 'AIR';
    if (cch.pump !== pump) {
      cch.pump = pump;
      u.pumpVal.textContent = pump;
      u.pumpVal.classList.toggle('warn', pump === 'AIR' || pump === 'VENTING');
    }
    set('mode', u.modeVal, T.lcArmed ? 'LAUNCH' : T.lcLaunch > 0 ? 'GO' : lim > 0.5 ? 'LIMIT' : T.reverse > 0.05 ? (T.u < 0.5 ? 'R' : 'BRK') : T.power > 0.02 ? 'F' : 'N');
    if (S.turbo) set('boost', u.boostVal, Math.round((T.boost || 0) * 32) + ' psi');
    set('score', u.score, this.tricks.score.toLocaleString());
    set('best', u.best, this.tricks.best.toLocaleString());
    const live = this.tricks.live;
    if (live) {
      u.live.hidden = false;
      set('liveName', u.liveName, live);
      set('livePts', u.livePts, String(Math.round(this.tricks.livePts)));
    } else u.live.hidden = true;
    const combo = this.tricks.combo;
    u.combo.hidden = combo < 2;
    if (combo >= 2) set('combo', u.combo, 'x' + combo);
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) u.hint.classList.remove('show');
    }
  }

  // the 4WD's dash: revs, range, diff locks and the gear
  updateCarHud(T, set, dt) {
    const u = this.ui;
    const C = this.spec.car;
    const rn = clamp((T.rpm - C.idle) / (C.redline - C.idle), 0, 1.03);
    u.rpmFill.style.transform = `scaleX(${clamp(0.08 + rn * 0.92, 0, 1).toFixed(3)})`;
    u.rpmFill.classList.toggle('lim', T.rpm > C.redline - 60);
    set('rpm', u.rpmVal, String(Math.round(T.rpm / 50) * 50));
    if (this.isBike) {
      // a bike: the rider's weight (and a wheelie), the ground under it
      set('trimC', u.trimVal, T.down ? 'OFF' : T.wheelie > 0.3 ? 'WHEELIE' : T.rider < -0.2 ? 'BACK' : T.rider > 0.2 ? 'FORWARD' : 'CENTRE');
      const gnd = { seal: 'BITUMEN', heath: 'SCRUB', lime: 'LIMESTONE', air: 'AIR' }[T.surface] || String(T.surface || 'dirt').toUpperCase();
      if (this.uiCache.pump !== gnd) {
        this.uiCache.pump = gnd;
        u.pumpVal.textContent = gnd;
        u.pumpVal.classList.toggle('warn', T.surface === 'mud' || T.surface === 'seal');
      }
    }
    // 2H / 4H / 4L, like the dial in a real one
    else set('trimC', u.trimVal, this.spec.car.low ? (T.awd === false ? '2' : '4') + (T.low ? 'L' : 'H') : T.awd === false ? '2WD' : '4WD');
    const lk = { 'CENTRE + REAR': 'C + REAR', 'ALL LOCKED': 'ALL', 'REAR + FRONT': 'R + F' }[T.lockName] || T.lockName || 'OPEN';
    if (!this.isBike && this.uiCache.pump !== lk) {
      this.uiCache.pump = lk;
      u.pumpVal.textContent = lk;
      u.pumpVal.classList.toggle('warn', T.lockName === 'ALL LOCKED' || T.lockName === 'REAR + FRONT');
    }
    // D3 on the automatic, M3 once you change gear yourself
    set('mode', u.modeVal, T.drowned ? 'DEAD' : this.isBike && T.down ? '—' : T.gear < 0 ? 'R' : !T.manual && T.speed < 0.3 && this.phys.ctrl.throttle < 0.05 ? 'N' : (T.manual ? 'M' : 'D') + T.gear);
    // the boost bottle: how full, and lit while it fires
    const bl = Math.round((T.boostLeft ?? 1) * 100);
    set('boost', u.boostVal, T.boosting ? 'FIRING' : bl >= 100 ? 'READY' : bl + '%');
    if (this.uiCache.boostHot !== !!T.boosting) {
      this.uiCache.boostHot = !!T.boosting;
      u.boostVal.classList.toggle('hot', !!T.boosting);
    }
    if (this.isBike) {
      // (a bike does tricks: the score, what it's doing now and the combo)
      set('score', u.score, this.tricks.score.toLocaleString());
      set('best', u.best, this.tricks.best.toLocaleString());
      const live = this.tricks.live;
      if (live) {
        u.live.hidden = false;
        set('liveName', u.liveName, live);
        set('livePts', u.livePts, String(Math.round(this.tricks.livePts)));
      } else u.live.hidden = true;
      const combo = this.tricks.combo;
      u.combo.hidden = combo < 2;
      if (combo >= 2) set('combo', u.combo, 'x' + combo);
    } else {
      u.live.hidden = true;
      u.combo.hidden = true;
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) u.hint.classList.remove('show');
    }
  }

  // ----------------------------------------------------------------- loop
  handleKeys() {
    const inp = this.input;
    // (Tab launches and loads boats at the ramp, not the browser's focus)
    inp.grabTab = this.state === 'ride' && !!MAP.coast;
    // (a style being tried on: Esc, P or B goes back, A does what its button
    // says, and nothing else gets the keys)
    if (this.preview.on) {
      if (inp.was('Escape') || inp.was('KeyP') || inp.padWas(PAD.B)) this.preview.stop();
      else if (inp.padWas(PAD.A)) this.preview.act();
      return;
    }
    if ((inp.was('Escape') || inp.was('KeyP')) && this.showcaseOn) this.closeShowcase(false);
    else if ((inp.was('Escape') || inp.was('KeyP')) && this.watching) this.stopSpectate();
    else if (inp.was('KeyP') && this.state === 'ride' && $('authBox').hidden && $('help').hidden && $('settings').hidden && !this.mapScreen.isOpen && $('raceGo').hidden) this.photo.enter();
    else if (inp.was('Escape') || inp.was('KeyP')) {
      if (!$('authBox').hidden) $('authBox').hidden = true;
      else if (!$('backupBox').hidden) this.backupBox.close();
      else if (!$('settings').hidden) $('settings').hidden = true;
      else if (!$('help').hidden) $('help').hidden = true;
      else if (this.popOpen) this.closePop();
      else if (this.mapScreen.isOpen) this.mapScreen.close(true);
      else if (!$('raceGo').hidden) this.closeRaces();
      else if (this.surfShop.isOpen) this.surfShop.close();
      else if (this.earn.isOpen) this.earn.close();
      else if (this.state === 'ride') this.openMenu();
      else if (this.hasRidden) this.ride();
    }
    if (this.state === 'ride') this.padY();
    else this.padYAt = null;
    if (inp.was('Enter') && this.mapScreen.isOpen) this.mapScreen.play();
    else if (inp.was('Enter') && this.state === 'menu' && !this.popOpen) this.playClick();
    else if (inp.was('Enter') && this.state === 'ride' && this.mp.status === 'ready' && !this.chatOff) this.openChat();
    if (inp.was('KeyM')) this.toggleMute();
    if (inp.was('KeyY') && this.adOffer) this.doubleRace();
    // (a mate asking to drive my boat: yes)
    else if (inp.was('KeyY') && this.state === 'ride') this.crew.yes();
    // time and water belong to the shared world: only the admin moves them
    if ((inp.was('KeyT') && !(this.state === 'ride' && this.surf.on)) || inp.was('KeyV')) {
      if (!this.mp.adminKey) this.showHint('The time and the water are the same for everyone. The admin sets them.', 2.2);
      else if (inp.was('KeyT')) {
        const p = phaseOfHour(hourOf(this.dayPhase()) + 1.5);
        const d = this.mp.world.day;
        this.mp.setWorld({ day: { t0: this.mp.worldClock(), p0: p, speed: d ? d.speed : 1 } });
        this.showHint('Time: ' + clockText(p), 1.4);
      } else {
        const i = (this.seaIndex + 1) % SEA_STATES.length;
        this.mp.setWorld({ sea: i });
        this.showHint('Water: ' + SEA_STATES[i].name, 1.4);
      }
    }
    if (inp.was('KeyH')) $('help').hidden = !$('help').hidden;
    if (inp.was('KeyI')) this.setFps(!this.showFps);
    if (inp.was('KeyL') && this.mp.lobbyId) this.toggleBoard();
    if (inp.was('KeyJ') && this.minimap) this.minimap.cycle();
    if (this.state === 'ride' && inp.was('KeyO')) this.footToggle();
    if (this.state === 'ride' && this.surf.on) {
      // surfing: U back on the craft, G the line-up, T a tow, C and F the
      // cameras, B look behind, R reset
      if (inp.was('KeyU')) this.surf.toggle();
      if (inp.was('KeyG')) this.surf.lineup();
      if (inp.was('KeyT')) this.surf.callTow();
      if (inp.was('KeyC')) this.surf.nextCam();
      if (inp.was('KeyF')) this.surf.setCam(this.surf.camMode === 2 ? 0 : 2);
      if (inp.was('KeyB')) this.toggleLookBack();
      if (inp.was('KeyR') && !this.wipe.on) this.surfSchool.on ? this.surfSchool.again() : this.respawn(true);
    } else if (this.state === 'ride' && this.walker) {
      // on foot: the cameras, look behind, reset (back aboard first)
      if (inp.was('KeyC')) this.nextCam();
      if (inp.was('KeyF')) this.setCam(this.camMode === 4 ? 0 : 4);
      if (inp.was('KeyB')) this.toggleLookBack();
      if (inp.was('KeyR') && !this.wipe.on) this.respawn(true);
      if (inp.was('Tab')) this.swapCraft();
      // (aboard a boat: E sits you down and stands you up, Q by a mate's
      // wheel asks for it. At that wheel they are the trim, as on your own)
      if (inp.was('KeyE') && this.aboard.on && !this.aboard.driving) this.aboard.use();
      if (inp.was('KeyQ') && this.aboard.on && !this.aboard.driving) this.aboard.useWheel();
    } else if (this.state === 'ride') {
      // (in a 4WD, C is 2WD/4WD and F works the cameras)
      if (this.isCar) {
        if (inp.was('KeyF')) this.nextCam();
        if (inp.was('KeyC')) this.carDrive();
        if (inp.was('KeyE')) this.carShift(1);
        if (inp.was('KeyQ')) this.carShift(-1);
        if (inp.was('KeyZ')) this.carLow();
        if (inp.was('KeyX')) this.carLock();
        if (inp.was('KeyU')) this.carHitch();
        // (K: the jobs panel, the 4WD's taxi fares and lost loads)
        if (inp.was('KeyK') && MAP.coast) $('raceGo').hidden ? this.openRaces() : this.closeRaces();
      } else {
        if (inp.was('KeyC')) this.nextCam();
        if (inp.was('KeyF')) this.setCam(this.camMode === 4 ? 0 : 4);
        if (inp.was('KeyK') && !this.wipe.on) this.mooring.toggle();
        if (inp.was('KeyU')) this.surf.toggle();
        // (Z: the race teleporter; in a 4WD it's low range)
        if (inp.was('KeyZ')) $('raceGo').hidden ? this.openRaces() : this.closeRaces();
      }
      if (inp.was('Tab')) this.trailerTab();
      if (inp.was('KeyB')) this.toggleLookBack();
      if (inp.was('KeyN')) this.toggleAls();
      if (inp.was('KeyR') && !this.wipe.on) this.respawn(true);
      if (inp.was('KeyG') && !this.wipe.on) this.jumpSpot();
    } else if (this.state === 'menu') {
      // (the map screen: the arrows step from pin to pin)
      if (this.mapScreen.isOpen) {
        for (const [k, dx, dy] of [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]]) if (inp.was(k) && !this.padFocusEl) this.mapScreen.step(dx, dy);
      } else if (!this.popOpen) {
        if (inp.was('ArrowRight') && !this.padFocusEl) this.stepSki(1);
        if (inp.was('ArrowLeft') && !this.padFocusEl) this.stepSki(-1);
      }
    }
    this.handlePad();
  }

  // ---------------------------------------------------------------- gamepad
  handlePad() {
    const inp = this.input;
    if (!inp.padPressed.size) return;
    if (!$('settings').hidden && (inp.padWas(PAD.B) || inp.padWas(PAD.MENU))) return void ($('settings').hidden = true);
    const helpOpen = !$('help').hidden || !$('settings').hidden;
    // the race teleporter open: the D-pad moves the highlight, A picks, B shuts it
    if (!helpOpen && !$('raceGo').hidden) {
      for (const [b, dx, dy] of [[PAD.UP, 0, -1], [PAD.DOWN, 0, 1], [PAD.LEFT, -1, 0], [PAD.RIGHT, 1, 0]]) {
        if (inp.padWas(b)) this.padNav(dx, dy);
      }
      if (inp.padWas(PAD.A) && this.padFocusEl && document.contains(this.padFocusEl)) this.padFocusEl.click();
      if (inp.padWas(PAD.B) || inp.padWas(PAD.MENU)) this.closeRaces();
      return;
    }
    if (this.state === 'ride' && !helpOpen) {
      if (inp.padWas(PAD.MENU)) return this.openMenu();
      if (inp.padWas(PAD.Y)) this.padYAt = performance.now();
      if (this.surf.on) {
        if (inp.padWas(PAD.LS)) this.surf.toggle();
        if (inp.padPressed.has(PAD.UP) && !this.surfSchool.padUp()) this.surf.lineup();
        if (inp.padPressed.has(PAD.RIGHT)) this.surf.callTow();
        if (inp.padWas(PAD.RS)) this.surf.nextCam();
        if (inp.padPressed.has(PAD.LEFT)) this.toggleLookBack();
        if (inp.padPressed.has(PAD.DOWN) && !this.wipe.on) this.surfSchool.on ? this.surfSchool.again() : this.respawn(true);
        return;
      }
      if (this.walker) {
        // (D-pad right: jump to your other craft, if there is one, else first person)
        if (inp.padPressed.has(PAD.RIGHT) && this.swapTarget()) this.swapCraft();
        else if (inp.padPressed.has(PAD.RIGHT) || inp.padWas(PAD.RS)) this.setCam(this.camMode === 4 ? 0 : 4);
        if (inp.padPressed.has(PAD.LEFT)) this.toggleLookBack();
        if (inp.padPressed.has(PAD.DOWN) && !this.wipe.on) this.respawn(true);
        if (inp.padPressed.has(PAD.UP)) this.photo.enter();
        if (inp.padWas(PAD.X) && this.aboard.on) this.aboard.driving ? this.aboard.useWheel() : this.aboard.use();
        if (inp.padWas(PAD.B) && this.aboard.on && !this.aboard.driving) this.aboard.useWheel();
        return;
      }
      if (inp.padWas(PAD.VIEW)) this.isCar ? this.carLow() : this.toggleAls();
      // (D-pad right: launch or load at the ramp, jump to your other craft,
      // hitch in a 4WD on the coast, else first person)
      if (inp.padPressed.has(PAD.RIGHT) && (this.trailerAction() || this.swapTarget())) this.trailerTab();
      else if (inp.padPressed.has(PAD.RIGHT) && this.isCar && MAP.coast) this.carHitch();
      else if (inp.padWas(PAD.RS) || inp.padPressed.has(PAD.RIGHT)) this.setCam(this.camMode === 4 ? 0 : 4);
      if (inp.padPressed.has(PAD.LEFT)) this.toggleLookBack();
      if (inp.padPressed.has(PAD.DOWN) && !this.wipe.on) this.respawn(true);
      if (inp.padPressed.has(PAD.UP) && !this.wipe.on) this.school && this.school.on ? this.school.padAct() : this.firstRide.on ? this.firstRide.padAct() : this.bikeSchool.on || this.bikeSchool.offering ? this.bikeSchool.padAct() : this.jumpSpot();
      if (!this.isCar && inp.padWas(PAD.LS)) this.surf.toggle();
      if (this.isCar) {
        if (inp.padWas(PAD.LB)) this.carShift(-1);
        if (inp.padWas(PAD.RB)) this.carShift(1);
        if (inp.padWas(PAD.X)) this.carLock();
        if (inp.padWas(PAD.LS)) this.carDrive();
      }
      return;
    }
    // garage / help: move a highlight with the D-pad or stick, A presses it
    for (const [b, dx, dy] of [[PAD.UP, 0, -1], [PAD.DOWN, 0, 1], [PAD.LEFT, -1, 0], [PAD.RIGHT, 1, 0]]) {
      if (inp.padWas(b)) this.padNav(dx, dy);
    }
    if (inp.padWas(PAD.A) && this.padFocusEl && document.contains(this.padFocusEl)) this.padFocusEl.click();
    if (inp.padWas(PAD.B)) {
      if (helpOpen) $('help').hidden = true;
      else if (this.surfShop.isOpen) this.surfShop.close();
      else if (this.earn.isOpen) this.earn.close();
      else if (this.popOpen) this.closePop();
      else if (this.mapScreen.isOpen) this.mapScreen.close(true);
      else if (this.hasRidden) this.ride();
    }
    if (inp.padWas(PAD.MENU)) {
      if (helpOpen) $('help').hidden = true;
      else if (this.popOpen) this.closePop();
      else if (this.mapScreen.isOpen) this.mapScreen.play();
      else this.playClick();
    }
    if (!helpOpen && !this.popOpen && inp.padWas(PAD.RB)) this.stepSki(1);
    if (!helpOpen && !this.popOpen && inp.padWas(PAD.LB)) this.stepSki(-1);
    if (!helpOpen && inp.padWas(PAD.Y)) $('help').hidden = false;
  }

  padNav(dx, dy) {
    const root = !$('settings').hidden ? $('settings') : !$('help').hidden ? $('help') : this.surfShop.isOpen ? $('surfShop') : this.earn.isOpen ? $('earnBox') : !$('raceGo').hidden ? $('raceGo') : this.locker.isOpen ? $('locker') : this.pass.isOpen ? $(this.pass.screen === 'pass' ? 'passScreen' : 'shopScreen') : this.mapScreen.isOpen ? $('mapScreen') : $('menu');
    const items = [...root.querySelectorAll('button, input')].filter((el) => el.offsetParent !== null && !el.disabled);
    if (!items.length) return;
    let cur = this.padFocusEl;
    if (!cur || !items.includes(cur)) return this.setPadFocus(root.querySelector('.go, .best, .ms-play, .lk-item.sel') || items[0]);
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    let best = null;
    let bestScore = 1e9;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const ox = r.left + r.width / 2 - ax;
      const oy = r.top + r.height / 2 - ay;
      const along = ox * dx + oy * dy;
      if (along <= 4) continue;
      const across = Math.abs(ox * dy - oy * dx);
      const score = along + across * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) this.setPadFocus(best);
  }

  setPadFocus(el) {
    if (this.padFocusEl) this.padFocusEl.classList.remove('pad-focus');
    this.padFocusEl = el;
    if (!el) return;
    el.classList.add('pad-focus');
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // controller or keyboard glyphs in hints and help
  refreshPadUi() {
    const on = this.input.usingGamepad;
    document.body.classList.toggle('pad', on);
    if (!on && this.padFocusEl) this.setPadFocus(null);
    if (on && this.state === 'menu' && !this.padFocusEl) this.setPadFocus($('btnRide').hidden ? $('btnBuy') : $('btnRide'));
  }

  ctlHint() {
    if (this.isBike) {
      if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LT') + ' front brake · ' + pb('B') + ' back brake (in a turn: slide it, gas to hold it) · ' + pb('LS') + ' steer, push up to lean forward, down to lean back · ' + pb('A') + ' lean back (tap it at a lip to pop) · ' + pb('RB') + pb('LB') + ' gears · ' + pb('DOWN') + ' recover · in the air: ' + pb('A') + ' backflip, steer to whip, ' + pb('LT') + ' Superman, ' + pb('B') + ' no-hander';
      return this.mobile ? 'GAS to go, BRAKE for the front brake. REAR BRAKE in a turn slides the back out, and GAS holds it there. LEAN BACK for wheelies; tap it at the lip of a jump to pop higher. LEAN FWD in a turn to turn tighter. In the air: hold LEAN BACK to backflip, steer to whip, BRAKE for a Superman, REAR BRAKE for a no-hander.' : '<kbd>W</kbd> gas · <kbd>S</kbd> front brake · <kbd>Space</kbd> back brake (in a turn: slide it, gas to hold it) · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>Shift</kbd> lean back (wheelies; tap it at a lip to pop) · <kbd>X</kbd> lean forward (tighter turns) · <kbd>E</kbd><kbd>Q</kbd> gears · <kbd>R</kbd> recover · in the air: <kbd>Shift</kbd> backflip, <kbd>A</kbd><kbd>D</kbd> whip, <kbd>S</kbd> Superman, <kbd>Space</kbd> no-hander';
    }
    if (this.isCar) {
      if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LT') + ' brake (hold when stopped to reverse) · ' + pb('LS') + ' steer · ' + pb('RB') + pb('LB') + ' gears · ' + pb('A') + ' boost · ' + pb('B') + ' handbrake · ' + pb('X') + ' diff locks · ' + pb('VIEW') + ' low range · ' + pb('DOWN') + ' recover';
      return this.mobile ? 'GAS to go, BRAKE to stop (hold it when stopped to reverse). <b>4WD</b>, <b>LOW</b> and <b>LOCKS</b> for the soft and steep stuff.' : '<kbd>W</kbd> gas · <kbd>S</kbd> brake (hold when stopped to reverse) · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>E</kbd><kbd>Q</kbd> gears · <kbd>Shift</kbd> boost · <kbd>Space</kbd> handbrake · <kbd>C</kbd> 2WD/4WD · <kbd>Z</kbd> low range · <kbd>X</kbd> diff locks · <kbd>R</kbd> recover';
    }
    if (this.spec.tunnel) {
      // (a racing cat: it stands up from a jog, floats off waves, and must not be stood up flat out)
      if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LS') + ' steer · hold ' + pb('B') + ' to pop the bow up and steer to balance · let go and it drops · <b>not flat out</b>: above 110 km/h the wind gets under it and blows it over backwards · off a wave ' + pb('B') + ' floats it further, ' + pb('A') + ' puts the nose down';
      return this.mobile ? 'Hold GAS to get going, then PULL BACK to pop the bow up. STEER to balance, let go and it drops. <b>Not flat out</b>: above 110 km/h the wind gets under it and blows it over backwards. Off a wave PULL BACK floats it further, LEAN FWD puts the nose down.' : '<kbd>W</kbd> gas, then hold <kbd>Space</kbd> to pop the bow up · <kbd>A</kbd><kbd>D</kbd> to balance · let go and it drops · <b>not flat out</b>: above 110 km/h the wind gets under it and blows it over backwards · off a wave <kbd>Space</kbd> floats it further, <kbd>Shift</kbd> puts the nose down (and slides it on the water)';
    }
    if (this.spec.bash) {
      if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LS') + ' steer · get going, then hold ' + pb('B') + ' to stand it up and steer to balance · let go to slam it down, and hold again on the slam to bash · ' + pb('A') + ' slide';
      return this.mobile ? 'Hold GAS to get going, then move your thumb to PULL BACK to stand it up (it keeps the gas on). STEER to balance. Let go to slam it down, and pull again on the slam to bash.' : '<kbd>W</kbd> gas, then hold <kbd>Space</kbd> to stand it up · <kbd>A</kbd><kbd>D</kbd> to balance · let go to slam it down, and hold it again on the slam to bash · hold <kbd>Shift</kbd> to slide · <kbd>S</kbd> reverse';
    }
    if (this.spec.standup) {
      if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LS') + ' steer · hold ' + pb('A') + ' to slide · ' + pb('B') + ' backflip';
      return this.mobile ? 'Hold GAS to go. Lean into turns. PULL BACK off big launches to backflip.' : '<kbd>W</kbd> gas · <kbd>A</kbd><kbd>D</kbd> steer · hold <kbd>Shift</kbd> to slide · <kbd>Space</kbd> backflip · <kbd>K</kbd> anchor';
    }
    if (this.input.usingGamepad) return pb('RT') + ' gas · ' + pb('LS') + ' steer · ' + pb('LB') + pb('RB') + ' trim · ' + pb('B') + ' pull back · hold ' + pb('A') + ' to slide · ' + pb('X') + ' look back (Superman in the air)';
    if (this.mobile && this.spec.boat) return 'Hold GAS to go, BRAKE to slow and reverse. TRIM + lifts the bow once you’re up and running. Stop and tap ANCHOR to stay put.';
    return this.mobile ? 'Hold GAS to go. No gas means no steering. TRIM + for rooster tails. TRICK in the air for a Superman.' : this.spec.boat ? '<kbd>W</kbd> gas · <kbd>S</kbd> reverse · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>E</kbd>/<kbd>Q</kbd> trim · <kbd>K</kbd> anchor' : '<kbd>W</kbd> gas · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>E</kbd>/<kbd>Q</kbd> trim · <kbd>Space</kbd> pull back · hold <kbd>Shift</kbd> to slide · <kbd>X</kbd> Superman in the air · <kbd>K</kbd> anchor';
  }

  // keep the shared wave clock: tiny slews, a snap if it ever drifts far
  syncWorldClock(dt) {
    const p = this.phys;
    let drift = this.mp.worldTime() - p.time;
    if (drift < -1800) drift += 3600;
    else if (drift > 1800) drift -= 3600;
    if (Math.abs(drift) > 0.3) {
      p.time = this.mp.worldTime();
      this.foam.clear();
    } else p.time += drift * Math.min(1, dt * 0.8);
    if (p.time >= 3600) p.time -= 3600;
  }

  // ------------------------------------------------------------ multiplayer
  refreshMp() {
    const mp = this.mp;
    const st = $('mpStatus');
    this.refreshRiderStats();
    // this map's lobby (everyone riding here), a private one for mates, or solo
    const here = mp.mapCounts().at[MAP.id] || 0;
    const ready = mp.status === 'ready' && !mp.joining;
    const priv = mp.isPrivate();
    $('mpPublic').hidden = !!mp.lobbyId && !priv;
    $('mpPublic').textContent = 'JOIN ' + MAP.name + (here ? ' · ' + here + ' RIDING' : '');
    $('mpPublic').disabled = !ready;
    $('mpPrivate').hidden = priv;
    $('mpPrivate').disabled = !ready;
    $('mpLeave').hidden = !mp.lobbyId;
    $('mpLeave').disabled = !ready;
    if (mp.status === 'offline') {
      st.textContent =
        mp.offlineWhy === 'failed'
          ? 'Could not reach the online server. Check your connection and reload.'
          : window.claude
            ? 'Online riding works on the shared claude.ai link, signed in.'
            : 'Online riding is not set up on this site yet (it needs a server: see the README).';
    }
    else if (mp.status === 'connecting') st.textContent = 'Connecting…';
    else if (mp.joining) st.textContent = 'Joining…';
    else if (priv) st.textContent = 'You are in a private lobby. Only mates you send the invite link to can join. It holds ' + lobbyMax(mp.lobbyId) + '.';
    else if (mp.lobbyId) st.textContent = 'You are in ' + mp.lobbyTitle() + "'s lobby. Everyone riding this map is here with you: you see each other, race and chat.";
    else st.textContent = 'You are riding solo. Every map has its own lobby' + (here ? ': ' + here + (here === 1 ? ' rider is' : ' riders are') + ' on ' + mapTitle() + ' right now.' : '. Join this one, or make a private lobby for your mates.');
    const nameEl = $('mpName');
    if (document.activeElement !== nameEl && nameEl.value !== mp.nick) nameEl.value = mp.nick;
    nameEl.disabled = mp.status !== 'ready';
    $('mpPanel').hidden = !mp.lobbyId;
    if (this.invite) this.invite.sync();
    $('btnChat').hidden = mp.status !== 'ready' || !!this.chatOff;
    this.boardT = 0;
  }

  // the ONLINE tab: into this map's lobby, or a private one (and its invite link)
  async joinHere(how) {
    const mp = this.mp;
    const was = mp.lobbyId;
    const r = await mp.joinMap(MAP.id, how);
    if (r === 'kicked') this.showHint('The admin removed you from the lobbies. Try again in ' + Math.ceil(mp.kickedFor() / 60000) + ' min.', 3);
    else if (r === 'full') this.showHint(how === 'private' ? 'Every private lobby is taken right now. Try again in a moment.' : mapTitle() + ' is full right now.', 2.5);
    else if (r !== 'ok') this.showHint('Could not join right now. Try again in a moment.', 2.5);
    else if (mp.lobbyId !== was) {
      this.lobbySpot();
      if (how === 'private') this.invite.share();
    }
  }

  async toggleLobby(id) {
    const mp = this.mp;
    if (!id) return;
    if (mp.lobbyId === id) {
      await mp.leaveLobby();
      this.showHint('Left the lobby. Riding solo.', 2);
      return;
    }
    const r = await mp.joinLobby(id);
    if (r === 'kicked') this.showHint('The admin removed you from the lobbies. Try again in ' + Math.ceil(mp.kickedFor() / 60000) + ' min.', 3);
    else if (r === 'full') this.showHint('That lobby is full.', 2);
    else if (r === 'ok') this.lobbySpot();
    else if (r === 'error') this.showHint('Could not join right now. Try again in a moment.', 2.5);
  }

  // just joined a lobby: spread everyone out at the start line
  lobbySpot() {
    const off = (Math.random() - 0.5) * 30;
    const s0 = this.startSpot();
    // a 4WD stays in the car park (a little apart from the others)
    if (this.isCar) this.resetAt(s0.x + off * 0.5, s0.z + (Math.random() - 0.5) * 6, s0.yaw);
    else this.resetAt(SPAWN.x + off, SPAWN.z + Math.random() * 10, SPAWN.yaw);
    this.safe.x = this.phys.px;
    this.safe.z = this.phys.pz;
    this.syncSki();
    this.snapCamera();
  }

  updateBoard(dt) {
    this.boardT = (this.boardT || 0) - dt;
    if (this.boardT > 0 || !this.mp.lobbyId) return;
    this.boardT = 0.25;
    const all = this.mp.board().map((r, i) => ({ ...r, rank: i + 1 }));
    const lobby = { name: this.mp.isPrivate() ? 'Private lobby' : this.mp.lobbyTitle() };
    // (a phone: the open list shuts itself after a few seconds)
    if (this.mobile && this.boardMode() !== 'shut' && (this.boardPeek -= 0.25) <= 0) this._boardMode = 'shut';
    const mode = this.boardMode();
    const me = all.find((r) => r.me);
    const head = lobby.name.toUpperCase() + ' · ' + all.length + (all.length === 1 ? ' RIDER' : ' RIDERS');
    // (a phone: a small chip with your place by the FPS counter, the lobby's name over the list it opens)
    const title = this.mobile ? (me ? '#' + me.rank + ' OF ' + all.length : head) : mode === 'shut' && me ? lobby.name.toUpperCase() + ' · YOU #' + me.rank + ' OF ' + all.length : head;
    if (this.mobile && $('mpBoard').dataset.head !== head) $('mpBoard').dataset.head = head;
    if ($('mpTitle').textContent !== title) $('mpTitle').textContent = title;
    $('mpPanel').classList.toggle('shut', mode === 'shut');
    $('mpPanel').classList.toggle('all', mode === 'all');
    if (mode === 'shut') return;
    // 'top': the top riders (and you, with your place, if you are further
    // down); 'all': everyone, scrolling inside the board
    const TOP = this.mobile ? (innerHeight < 700 ? 3 : 5) : innerHeight < 640 ? 5 : 8;
    if (this.mobile) this.fitBoard();
    let rows = all;
    if (mode === 'all') {
      if (all.length > TOP) rows = [...all, { less: true }];
    } else if (all.length > TOP) {
      rows = me && me.rank > TOP ? [...all.slice(0, TOP - 1), { gap: true }, me] : all.slice(0, TOP);
      rows.push({ more: all.length - rows.filter((r) => !r.gap).length });
    }
    const ol = $('mpBoard');
    while (ol.children.length > rows.length) ol.lastChild.remove();
    rows.forEach((r, i) => {
      let li = ol.children[i];
      if (!li) {
        li = document.createElement('li');
        li.append(document.createElement('span'), document.createElement('b'));
        ol.appendChild(li);
      }
      const [sp, b] = li.children;
      const kind = r.gap ? 'gap' : r.more ? 'more' : r.less ? 'less' : 'row';
      const key = kind === 'gap' ? '…' : kind === 'more' ? '+' + r.more : kind === 'less' ? '-' : r.rank + '|' + r.who + '|' + r.where;
      li.className = kind === 'row' ? (r.me ? 'me' : '') : kind;
      if (li._key !== key) {
        li._key = key;
        sp.textContent = '';
        if (kind === 'row') {
          sp.dataset.rank = r.rank;
          sp.append(r.who);
          if (r.where) {
            const s = document.createElement('small');
            s.textContent = ' · ' + r.where;
            sp.append(s);
          }
        } else {
          delete sp.dataset.rank;
          sp.textContent = kind === 'gap' ? '· · ·' : kind === 'less' ? 'SHOW TOP ' + TOP : '+' + r.more + ' more · SEE ALL';
        }
      }
      const sc = kind === 'row' ? r.score.toLocaleString() : '';
      if (b.textContent !== sc) b.textContent = sc;
    });
    // just opened everyone: make sure your own row is in view
    if (mode === 'all' && this.boardScroll) {
      this.boardScroll = false;
      const mine = ol.querySelector('li.me');
      if (mine && (mine.offsetTop < ol.scrollTop || mine.offsetTop + mine.offsetHeight > ol.scrollTop + ol.clientHeight)) ol.scrollTop = mine.offsetTop - ol.clientHeight / 2;
    }
  }

  // a phone: the open list drops down from its one line, and stops short of
  // whatever is under it (the trim and trick buttons, the steering, the map)
  fitBoard() {
    const box = $('mpBoard').getBoundingClientRect();
    const top = box.top;
    let room = innerHeight - top - 12;
    for (const el of document.querySelectorAll('#touch button, #touch .t-stick, #btnSwap, #minimap')) {
      if (el.hidden || getComputedStyle(el).visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.right > box.left && r.left < box.right && r.bottom > top) room = Math.min(room, r.top - top - 8);
    }
    $('mpBoard').style.maxHeight = Math.max(40, Math.round(room)) + 'px';
  }

  // the live board: 'top' (the top riders and you), 'all' (everyone,
  // scrolling) or 'shut' (one line). Tap its title or press L to go round.
  // (A phone starts on the one line every time: the list is a quick look.)
  boardMode() {
    if (this._boardMode === undefined) {
      let m = null;
      if (this.mobile) return (this._boardMode = 'shut');
      try {
        m = kv.getItem('jetski-board-mode');
        if (!m && kv.getItem('jetski-board-shut') === '1') m = 'shut';
      } catch {
        /* ignore */
      }
      this._boardMode = ['top', 'all', 'shut'].includes(m) ? m : 'top';
    }
    return this._boardMode;
  }

  setBoardMode(m) {
    this._boardMode = m;
    this.boardScroll = m === 'all';
    this.boardPeek = 8;
    try {
      if (!this.mobile) kv.setItem('jetski-board-mode', m);
    } catch {
      /* ignore */
    }
    this.boardT = 0;
    this.updateBoard(0);
  }

  toggleBoard() {
    const m = this.boardMode();
    if (this.mobile) return this.setBoardMode(m === 'shut' ? 'top' : 'shut');
    this.setBoardMode(m === 'top' ? 'all' : m === 'all' ? 'shut' : 'top');
  }

  frame(now) {
    // an ad is on screen: everything holds still until it is over
    if (this.adHold) {
      this.last = now;
      return;
    }
    // (a slow phone, holding a steady 30: every other frame)
    if (this.quality.skip()) return;
    const t0 = performance.now();
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!this.fixedQuality) this.quality.tick(dt);
    if (CG.on) CG.gameplay(this.state === 'ride' && !document.hidden);
    if (!(dt > 0)) dt = 1 / 60;
    this.frameMs = lerp(this.frameMs, dt * 1000, 0.05);
    this.countFps(dt);
    if (dt > 0.05) dt = 0.05;
    // photo mode: everything holds still, the camera is yours
    if (this.photo.on) {
      if (this.state !== 'ride') this.photo.exit();
      else {
        // (the picture is not moved up for the buttons here: a photo is framed on the middle)
        if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset();
        this.far.update(dt, this.camera, this.renderer.domElement.height);
        this.photo.frame(dt);
        this.frames = (this.frames || 0) + 1;
        return;
      }
    }
    // (keys first: launching or loading a boat swaps the craft over)
    this.handleKeys();
    // (a tow that swaps you into your boat waits for the top of a frame)
    if (this._towDue) this.towRig();
    const p = this.phys;
    const T = p.tele;

    const live = this.state === 'ride' && !this.wipe.on && $('help').hidden && $('raceGo').hidden && !this.watching && !this.showcaseOn;
    const walking = live && !!this.walker;
    const surfing = live && this.surf.on;
    const riding = live && !walking && !surfing;
    // (at the wheel of a mate's boat: its speed is what the steering goes by)
    const wheel = walking && this.aboard.driving;
    // (my boat, me up from the wheel and a mate driving it)
    const crewed = this.state === 'ride' && !this.wipe.on && !!this.walker && !!this.spec.boat && !!this.crew.driving;
    const ctl = this.input.update(dt, wheel ? this.aboard.speed() / (this.aboard.spec().top || 30) : T.speed / this.spec.top);
    if (wheel) this.aboard.drive(ctl);
    // on foot: the same controls walk you about (Shift runs, Space jumps)
    const wIn = this._wIn || (this._wIn = { fwd: 0, side: 0, run: false, jump: false, tank: false });
    if (walking) {
      const k = this.input.keys;
      // (straight from the keys or the stick: no handlebar ramp on foot)
      wIn.fwd = ctl.walkY;
      wIn.side = ctl.walkX;
      wIn.run = ctl.walkRun || (this.mobile && ctl.boost > 0.5);
      wIn.tank = this.camMode === 4;
      wIn.jump = this.input.was('Space') || this.input.padWas(PAD.A);
    } else wIn.fwd = wIn.side = 0;
    if (riding) {
      // on the start line until GO, and on the drag strip until you go
      // (there throttle and brake pass only to arm launch control)
      const dh = this.drag.control(ctl, this.spec);
      // (and on the MX race grid until GO, brakes on)
      const mxHeld = !!this.mxRace && this.mxRace.state === 'grid';
      const held = this.race.state === 'grid' || dh === 'hold' || mxHeld;
      p.ctrl.throttle = held ? 0 : ctl.throttle;
      p.ctrl.brake = held ? 0 : ctl.brake;
      p.ctrl.steer = ctl.steer;
      p.ctrl.lean = ctl.lean;
      p.ctrl.trimCmd = ctl.trimCmd;
      p.ctrl.trick = ctl.trick;
      // boats have no rider to throw about: no leaning, no tricks (and a
      // 4WD's Q and E are low range and the diff locks, not trim)
      // (a dirt bike's rider leans: back for wheelies, forward to keep the
      // front down; its tricks are the lean, the steering and the brakes
      // once it's in the air, not the trick button)
      // (except a tinny: the driver's weight is what stands it on its stern)
      if ((this.spec.boat && !this.spec.bash) || (this.isCar && !this.isBike)) p.ctrl.lean = 0;
      if (this.spec.boat || (this.isCar && !this.isBike)) p.ctrl.trick = 0;
      if (this.isBike) p.ctrl.trick = 0;
      if (this.isCar) {
        p.ctrl.trimCmd = 0;
        p.ctrl.boost = held ? 0 : ctl.boost;
        p.ctrl.handbrake = mxHeld ? 1 : ctl.handbrake;
      }
    } else {
      p.ctrl.throttle = 0;
      p.ctrl.brake = 0;
      p.ctrl.steer = this.state === 'menu' ? Math.sin(now * 0.0006) * 0.5 : 0;
      p.ctrl.lean = 0;
      p.ctrl.trimCmd = 0;
      p.ctrl.trick = 0;
      if (this.isCar) p.ctrl.boost = p.ctrl.handbrake = 0;
      // (parked: the handbrake's on while you're out)
      if (this.isCar && this.walker) p.ctrl.handbrake = 1;
      // (my boat with a mate at the wheel: their hands on it, crew.js. A
      // menu open over my game does not take the boat out of their hands)
      if (crewed) this.crew.steer(p.ctrl, dt);
      // (a style being tried on: the craft pulls away so it can be seen moving)
      if (this.preview.on) this.preview.drive(p.ctrl, dt);
    }
    // (my boat under way with me up from the wheel: it still hits things)
    const adrift = (walking || crewed) && !!this.spec.boat && T.speed > 1.5;
    this.input.endFrame();
    // anchored, rafted up or beached (skis and boats)
    // (a mate at the wheel: their gas takes it off the anchor, as mine would)
    this.mooring.update(dt, riding || crewed);

    PAINT_T.value = now / 1000;
    tickKits(PAINT_T.value);
    if (this.jetCycle) this.effects.jet.setTint(jetAt(this.jetCycle, PAINT_T.value));
    if (this.ui) this.tickTrial();
    // --- simulate ----------------------------------------------------------
    // wave-riding help in the wave zone
    p.assist = this.waveHelp(p.px, p.pz);
    const steps = clamp(Math.round(dt / FIXED), 1, 12);
    const h = dt / steps;
    this.wakeClock = (this.wakeClock || 0) + dt; // (steady: the game clock is nudged to match the world's)
    this.traffic.extra = this.driverWakes(riding || adrift);
    this.traffic.update(p.time + dt, dt, this.camera.position, this.state === 'ride' ? { x: p.px, z: p.pz } : null);
    if (this.isCar) p.tow = this.towLoad();
    for (let i = 0; i < steps; i++) {
      p.step(h);
      if (this.harbourScene && (riding || adrift)) this.wallHit(i === steps - 1);
    }
    if (riding || adrift) this.boatHit();
    // (my boat with a mate at the wheel goes where their copy of it goes)
    if (crewed) this.crew.follow(p, dt);
    // (and a mate's boat with me at its wheel is run here, from my hands)
    if (this.helm.on && !this.aboard.driving) this.helm.stop();
    if (this.helm.on) this.helm.step(steps, h, wheel ? ctl : null);
    this.syncWorldClock(dt);
    this.waves.update(dt);
    const time = p.time;

    this.syncSki();
    this.model.update(T, dt);
    // a big cam's idle: the hull hops and rocks with each bark, and the engine
    // sound keeps the same time (src/lope.js)
    const lope = this.model.lope;
    T.lope = lope ? lope.e : 0;
    T.lopeQ = lope ? lope.q : 0;
    // (at the wheel of a mate's cammed boat: its beat, for the rev counter
    // and the engine I hear, which are that boat's while I drive it)
    const hl = this.helm.live;
    if (hl) {
      const ml = this.helm.r.model && this.helm.r.model.lope;
      hl.tele.lope = ml ? ml.e : 0;
      hl.tele.lopeQ = ml ? ml.q : 0;
    }
    if (lope) {
      lope.pose(this.skiGroup);
      if (lope.beat && riding) this.input.rumble(0.2, 0.42, 110, false);
    }
    if (this.walker) this.updateWalk(dt, wIn, walking);
    if (this.surf.on) this.surf.update(dt, ctl, surfing);
    // (surfing: the effects, the surf and the light follow you, not the craft)
    const fx0 = this.surf.on ? this.surf.focus.x : p.px, fz0 = this.surf.on ? this.surf.focus.z : p.pz;
    this.updateTrailer(dt);
    this.updateParkedBoat();
    this.updateRig(dt);
    this.updateCrawlHint();
    if (this.school) this.school.update(dt);
    if (this.courses) this.courses.update(dt);
    if (this.crawlHud) this.crawlHud.update(dt);
    this.firstRide.update(dt);
    this.bikeSchool.update(dt);
    this.surfSchool.update(dt);
    this.keyGuide.update();
    if (this.riderShown(this.spec) && !(this.isBike && this.wipe.on)) this.rider.update(dt, this.model, this.skiGroup, { steer: p.ctrl.steer, lean: p.ctrl.lean, tele: T, sea: SEA_STATES[this.seaIndex].scale, superman: T.superman || 0 });

    // --- effects -----------------------------------------------------------
    this.effects.impactFlag = 0;
    this.effects.smallImpact = 0;
    if (this.isCar) {
      // a 4WD: dust, mud and splashes (and a thump when it lands hard)
      const fx = this.carFx;
      fx.impactFlag = 0;
      fx.budget = this.quality.lite ? (this.quality.plain ? 0.35 : 0.6) : 1; // (a bike's roost: less of it on the light graphics)
      fx.update(dt, p, this.world, this.sky.time.ambient);
      if (this.isBike) this.bikeMoments(T, p);
      const e = this.effects;
      e.sprayLevel = fx.sprayLevel;
      e.rooster = e.jetOut = e.washAmt = 0;
      if (fx.impactFlag > 3) {
        const s = clamp((fx.impactFlag - 3) / 7, 0.1, 1);
        this.audio.slap(0.4 + 0.6 * s);
        this.cam.shake = Math.max(this.cam.shake, s * 0.8);
        if (this.isBike) this.cam.dip = Math.max(this.cam.dip || 0, 0.12 + 0.3 * s);
        this.input.rumble(0.3 + 0.6 * s, 0.5 * s + 0.2, 100 + 220 * s);
      }
    } else {
      this.carFx.settle(dt, this.world);
      this.effects.update(dt, p, time);
    }
    // a tinny: the stern digging in as it rears, and the tin belly slapping
    // down flat
    if (this.spec.bash) {
      if (T.dig > 0) {
        this.audio.splash(0.25 + 0.4 * T.dig);
        this.input.rumble(0.25, 0.4, 130);
      }
      if (T.slam > 0) {
        const s = clamp(T.slam, 0.15, 1);
        // (a tin belly bangs, an inflatable's tubes whump)
        if (this.spec.tunnel) this.audio.tubeSlam(s);
        else this.audio.tinSlam(s);
        this.cam.shake = Math.max(this.cam.shake, s * 0.9);
        this.input.rumble(0.4 + 0.6 * s, 0.6 * s + 0.2, 140 + 160 * s);
        this.effects.impactFlag = this.effects.smallImpact = 0;
      }
      if (T.lost) this.tricks.bashLost = true;
      T.dig = T.slam = T.lost = T.blown = 0;
    }
    if (this.effects.impactFlag > 2.4) {
      const s = clamp((this.effects.impactFlag - 2) / 9, 0.1, 1);
      this.audio.splash(s);
      this.cam.shake = Math.max(this.cam.shake, s);
      this.input.rumble(0.35 + 0.65 * s, 0.6 * s + 0.2, 120 + 260 * s);
    } else if (this.effects.smallImpact > 1.3 && T.speed > 4) {
      const ss = clamp((this.effects.smallImpact - 1.1) / 2.5, 0, 1);
      this.audio.slap(ss);
      this.input.rumble(0.1 + 0.3 * ss, 0.25 + 0.3 * ss, 70);
    }
    const river = this.world.river;
    const shallow = !!river || this.terrain.heightAt(fx0, fz0) > -3;
    const HB = MAP.harbour;
    let bound = shallow ? 1e9 : this.waves.maxHeight(fx0, fz0, time) + 0.4;
    if (HB) bound = Math.max(bound, HB.solidMaxNear(this.camera.position.x, this.camera.position.z, 120) + 0.5);
    const waves = this.waves;
    const terrain = this.terrain;
    const tmp = this._d || (this._d = {});
    const surfAt = (this._surfAt = (x, z, y) => {
      const wy = river ? river.waterLevel(x, z) : waves.displace(x, z, time, tmp).y;
      if (HB) {
        const sh = HB.solidAt(x, z, y === undefined ? 99 : y);
        return sh > wy ? sh : wy;
      }
      if (!shallow) return wy;
      const g = terrain.heightAt(x, z);
      return g > wy ? g : wy;
    });
    // the wind: the way the swell runs, stronger in a rougher sea, with gusts
    const wt = time;
    const wind = (0.8 + 5.2 * (SEA_STATES[this.seaIndex] || SEA_STATES[1]).wind) * (1 + 0.2 * Math.sin(wt * 0.23) + 0.12 * Math.sin(wt * 0.71 + 1));
    const windA = 0.4 + 0.25 * Math.sin(wt * 0.05);
    this.spray.windX = Math.cos(windA) * wind;
    this.spray.windZ = Math.sin(windA) * wind;
    this.spray.update(dt, surfAt, bound, this.foam);
    for (const j of this.effects.jets || [this.effects.jet]) j.update(dt, surfAt, this.foam, this.spray, this.effects.density);
    this.effects.wash.update(dt, surfAt, this.foam, null, this.effects.density);
    // breaking surf: lips, barrels, spray and whitewater foam (only nearby)
    if (Math.hypot(fx0 - WAVE_ZONE.x, fz0 - WAVE_ZONE.z) < 2400) {
      this.breakers.update(dt, time, this.surf.on ? this.surf.proxy : p, this.surfSpray);
      if (this.surf.on) this.surf.lip(this.breakers);
      else if (this.breakers.lipHit > 0.06 && this.state === 'ride' && !this.wipe.on) this.lipHit(dt);
    } else this.breakers.hide();
    this.audio.surfLevel = this.breakers.roar;
    if (this.beachScene) this.beachScene.update(dt, time);
    if (this.harbourScene) this.harbourScene.update(dt, time, this.camera.position);
    if (this.patrol) {
      const ride = this.state === 'ride' && !this.watching;
      // (the patrol stays moored while you're on a police job)
      this.patrol.update(dt, time, { x: p.px, z: p.pz, vx: p.vx, vz: p.vz, speed: p.tele.speed }, ride && !this.wipe.on && !(this.cops.active && this.patrol.state === 'moor'));
      // the no-wake zone: a word on the way in
      const inZ = ride && this.patrol.inZone(p.px, p.pz);
      if (inZ && !this.inNoWake && this.patrol.state === 'moor') this.showHint('No-wake zone: 5 knots. The Harbour Patrol is watching.', 2.6);
      this.inNoWake = inZ;
    }
    if (this.coastScene) this.coastScene.update(this.camera.position.x, this.camera.position.z);
    {
      const nk = smoothstep(0.55, 0.22, this.sky.time.ambient);
      if (MAP.coast) setCarNight(nk);
      CAR_VIEW.lite = !!this.quality.lite;
      setCockpitNight(nk);
    }
    if (this.gorge) {
      this.gorge.update(dt, time, this.camera.position, this._v4 || (this._v4 = { x: 0, z: 0 }), this.effects.density || 1);
      this._v4.x = p.px;
      this._v4.z = p.pz;
      this.audio.surfLevel = this.gorge.roar;
    }
    if (this.surf.on) this.foam.update(fx0 + this.surf.rider.vx * 0.8, fz0 + this.surf.rider.vz * 0.8, dt);
    else this.foam.update(p.px + p.vx * 0.8, p.pz + p.vz * 0.8, dt);
    this.buoys.update(dt, time, p);
    this.race.update(dt, time, p, this.state === 'ride' && !this.wipe.on, this.mp.worldClock());
    this.updateRaceQueue();
    this.drag.update(dt, p, this.spec, this.state === 'ride' && !this.wipe.on && !this.walker && !this.watching && !(this.photo && this.photo.on), this.dragOk(), this.cwIndex[this.spec.id] || 0);
    // the MX track's lap timer, and your best lap's ghost; and MX races
    if (MAP.coast && MAP.coast.mx) {
      if (!this.mxLaps) this.mxLaps = new MxLaps(this, MAP.coast.mx);
      if (!this.mxRace) this.mxRace = new MxRace(this, MAP.coast.mx);
      const onBike = this.state === 'ride' && this.isCar && !this.walker && !this.watching && !this.showcaseOn && !(this.photo && this.photo.on) && !(this.school && this.school.on);
      this.mxLaps.update(dt, p, this.spec, onBike, this.camera.position);
      this.mxRace.update(dt, p, this.spec, onBike && !this.wipe.on && !this.cops.active && !this.taxi.carrying && this.drag.state === 'idle');
    }
    if (this.cops.active) {
      if (this.cops.busy && (this.spec.id !== this.copSpecId || this.isCar)) this.cops.cancel('swap');
      // (a mate at the wheel of my boat is driving my getaway for me: it is
      // still being driven, not left sitting)
      this.cops.update(dt, time, p, this.spec, this.state === 'ride' && !this.wipe.on && (!this.walker || !!this.crew.driving), smoothstep(0.55, 0.22, this.sky.time.ambient));
    }
    this.audio.siren(this.state === 'ride' ? this.cops.siren() : 0, this.cops.near < 70);
    // money jobs: a taxi fare, lost cargo, the ski hire shacks' takings
    if (this.state === 'ride' && !this.watching && !this.showcaseOn) {
      const riding = !this.wipe.on && !this.walker;
      if (this.taxi.carrying && (this.walker ? 'walk' : this.spec.id !== this.taxiSpecId ? 'swap' : '')) this.taxi.cancel(this.walker ? 'walk' : 'swap');
      // (no fares on a dirt bike: nowhere for a passenger to sit)
      const busy = this.race.state === 'run' || this.race.state === 'grid' || this.drag.state !== 'idle' || this.cops.active || this.schooling || !!this.isBike || !!(this.mxRace && (this.mxRace.busy() || this.mxRace.q));
      this.taxi.update(dt, time, p, this.spec, riding, this.isCar, { steer: p.ctrl.steer, lean: p.ctrl.lean, tele: T, sea: SEA_STATES[this.seaIndex].scale, superman: 0 }, this.model, this.skiGroup, busy);
      this.taxi.tick(time, this.camera.position);
      // (cargo near by isn't worth a word in the middle of a race or a timed lap)
      const racing = this.race.state === 'run' || this.race.state === 'grid' || this.drag.state !== 'idle' || this.cops.active || !!(this.mxRace && (this.mxRace.busy() || this.mxRace.q)) || !!(this.mxLaps && this.mxLaps.state === 'run');
      this.salvage.update(dt, time, p, this.spec, riding && !this.schooling, this.isCar, racing);
      this.career.hireTick(dt);
      if (!this.tillFullSaid && this.career.data.till > 0 && this.career.data.till >= this.career.tillCap()) {
        this.tillFullSaid = true;
        this.toast('SKI HIRE', 'The till is full: collect your takings (' + this.jobsKey() + ')', 0);
      }
    }
    if (this.rain) this.rain.update(dt, this.camera.position);
    if (this.flair) this.flair.update(now / 1000, p.px, surfAt, p.pz, p.py, p.yaw, { rpm: T.rpmN, thr: T.power * T.pumpLoad, spd: T.speed / this.spec.top, day: this.sky.time.ambient });
    if (this.boltT !== undefined) {
      // lightning: a double flash every so often
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 7 + Math.random() * 16;
        this.bolt = 1;
        this.bolt2 = 0.14;
      }
      if (this.bolt2 > 0 && (this.bolt2 -= dt) <= 0) this.bolt = 0.8;
      this.bolt *= Math.exp(-dt * 9);
    }

    // --- rules -------------------------------------------------------------
    if (this.state === 'ride') {
      this.updateZone();
      if (this.wipe.on) this.updateWipeout(dt);
      else {
        if (this.surf.on) {
          // (the combo still runs out)
          const tr = this.tricks;
          if (tr.comboTimer > 0 && (tr.comboTimer -= dt) <= 0) tr.combo = 1;
        } else if (this.isBike) {
          this.bikeTricks.update(dt, p);
          this.bikeAirHint(dt);
        } else if (!this.isCar && !adrift) this.tricks.update(dt, p);
        // (up from the wheel, or a mate driving: nothing earned or counted)
        if (!adrift) this.progressTick(dt);
        if (!this.surf.on) this.checkWipeout(dt);
        // top 3 this week? (a crown over your name online)
        this.crownT = (this.crownT ?? 5) - dt;
        if (this.crownT <= 0) {
          this.crownT = 90;
          if (this.accounts.state === 'in') this.checkCrown();
        }
        this.missionT = (this.missionT || 0) - dt;
        if (this.missionT <= 0) {
          this.missionT = 0.25;
          if (!adrift) this.missionEvent('speed', T.speed * 3.6);
        }
        if (T.trickTry) this.trickTryHint();
        // remember a safe spot to reset to (a 4WD: all four wheels down,
        // upright, out of the water)
        this.safe.t += dt;
        if (this.isCar) {
          if (this.safe.t > 1 && T.ground > 0.99 && T.uy > 0.93 && T.wet < 0.01 && T.speed < 25) {
            this.safe.t = 0;
            this.safe.x = p.px;
            this.safe.z = p.pz;
            this.safe.yaw = p.yaw;
            // (and where you've come from, for when you bog it: see respawn)
            const Q = this.trail || (this.trail = []), q = Q[Q.length - 1];
            if ((!q || Math.hypot(p.px - q.x, p.pz - q.z) > 8) && this.world.carGround(p.px, p.pz, this._wg2 || (this._wg2 = {})).kind !== 'mud') {
              Q.push({ x: p.px, z: p.pz, yaw: p.yaw });
              if (Q.length > 24) Q.shift();
            }
          }
        } else if (this.safe.t > 1 && T.wet > 0.3 && T.uy > 0.8 && this.world.depthAt(p.px, p.pz) > (this.world.river ? 1.6 : 4)) {
          this.safe.t = 0;
          this.safe.x = p.px;
          this.safe.z = p.pz;
          this.safe.yaw = p.yaw;
        }
        // a 4WD bogged and going nowhere: a word on how to get out
        if (this.walker) this.stuckT = 0;
        else if (this.isCar) {
          if (p.ctrl.throttle + p.ctrl.brake > 0.5 && T.speed < 0.6) {
            this.stuckT += dt;
            if (this.stuckT > 2) this.bogged = { x: p.px, z: p.pz, t: p.time };
            if (this.stuckT > 4 && this.hintTimer <= 0 && this.isBike) this.showHint(this.input.usingGamepad ? 'Stuck? Rock it back and forth, or ' + pb('DOWN') + ' to recover.' : this.mobile ? 'Stuck? Rock it back and forth, or tap <b>RECOVER</b>.' : 'Stuck? Rock it back and forth, or <kbd>R</kbd> to recover.', 4);
            else if (this.stuckT > 4 && this.hintTimer <= 0) {
              const lo = !!this.spec.car.low;
              this.showHint(this.input.usingGamepad ? 'Stuck? ' + (lo ? pb('VIEW') + ' low range and ' : '') + pb('X') + ' lockers, rock it back and forth, or ' + pb('DOWN') + ' to recover.' : this.mobile ? 'Stuck? Turn on <b>4WD</b>' + (lo ? ', <b>LOW</b>' : '') + ' and <b>LOCKS</b>, rock it back and forth, or tap <b>RECOVER</b>.' : 'Stuck? 4WD on (<kbd>C</kbd>), ' + (lo ? '<kbd>Z</kbd> low range and ' : '') + '<kbd>X</kbd> lockers, rock it back and forth, or <kbd>R</kbd> to recover.', 4);
            }
          } else this.stuckT = 0;
        }
        // beached at the water's edge: that's fine, it sits there till you
        // push off (S). Stranded high and dry is another matter.
        else if (this.mooring.beached && this.world.depthAt(p.px, p.pz) > -1.5) this.stuckT = 0;
        else if (T.ground > 0.3 && T.speed < 1 && T.pumpLoad < 0.3) {
          this.stuckT += dt;
          if (this.stuckT > 1.2 && this.hintTimer <= 0) this.showHint(this.input.usingGamepad ? 'Beached. Press ' + pb('DOWN') + ' to get back on the water.' : this.mobile ? 'Beached. Tap <b>RECOVER</b> to get back on the water.' : 'Beached. Press <kbd>R</kbd> to get back on the water.', 3);
          if (this.stuckT > 5) this.respawn(true);
        } else this.stuckT = 0;
      }
    }

    // --- render state ------------------------------------------------------
    this.sky.update(dt);
    if (this.state === 'menu') {
      this.syncMenuWalker(dt);
      if (this.news) this.news.update(dt);
    } else if (this.menuWalker) this.dropMenuWalker();
    this.updateCamera(dt);
    // (see your ski through its own rooster tail: not in first person, on foot,
    // surfing or taking photos)
    const mine = this.state === 'ride' && !this.isCar && (!this.spec.boat || !!this.spec.bash) && this.camMode !== 4 && !this.walker && !this.surf.on && !(this.photo && this.photo.on);
    this.spray.uniforms.uMine.value.set(p.px, p.py + 0.55, p.pz, mine ? 0.92 : 0);
    this.applyTime();
    this.worldUiT = (this.worldUiT || 0) - dt;
    if (this.worldUiT <= 0 && this.state === 'menu') {
      this.worldUiT = 0.5;
      this.refreshWorldUi();
    }
    const sd = this.sky.sunDir;
    const fo = this.walker ? this.walker.pos : this.surf.on ? this.surf.focus : this._v3f || (this._v3f = new THREE.Vector3());
    if (!this.walker && !this.surf.on) fo.set(p.px, p.py, p.pz);
    this.sun.position.set(fo.x + sd.x * 40, fo.y + sd.y * 40, fo.z + sd.z * 40);
    this.sun.target.position.set(fo.x, fo.y, fo.z);
    const ou = this.ocean.uniforms;
    ou.uSkiPos.value.set(p.px, p.py, p.pz);
    ou.uSkiFwd.value.set(p.fhx, p.fhz);
    this.ocean.update(time, this.camera.position.x * 0.35 + fo.x * 0.65, this.camera.position.z * 0.35 + fo.z * 0.65);
    if (this.model.mScreen) {
      const v = 0.75 + 0.25 * Math.sin(now * 0.004);
      this.model.mScreen.color.setRGB(0.5 * v, 0.9 * v, 1.0 * v);
    }

    // the cooling water squirting out of everybody's motors: mine, then theirs
    this.telltales.begin(dt);
    this.coolingWater(dt);
    // other riders, their name tags and the lobby board
    this.mp.update(dt, this.camera.position);
    this.telltales.end();
    // (on a mate's boat: carried along with it, camera and all)
    this.aboard.sync();
    this.aboard.watch(dt);
    this.crew.update(dt);
    this.invite.watch(dt);
    if (this.state === 'ride' && !this.wipe.on) this.sprayHits(dt);
    this.wildlife.update(dt, time, p, this.state === 'ride' && !this.wipe.on);
    this.wetLens.update(dt);
    this.mp.tags(this.camera);
    if (this.state === 'ride') {
      this.updateHUD(dt);
      this.updateRaceHud(dt);
      this.drag.hud(this.ui.drag);
      if (this.cops.active || !this.ui.cops.hidden) {
        this.camera.getWorldDirection(this._v);
        this.cops.hud(this.ui.cops, this.phys, this._v);
      }
      if (this.taxi.carrying || !this.ui.job.hidden) {
        this.camera.getWorldDirection(this._v);
        this.taxi.hud(this.ui.job, this.phys, this._v);
      }
      this.updateCirclePointer();
      this.updateJobPointer();
      // (the light graphics redraw the mini map every other frame, and every
      // third on the plainest steps)
      this.mapT = (this.mapT || 0) + dt;
      if (!this.quality.lite || this.frames % (this.quality.plain ? 3 : 2) === 0) {
        this.drawMiniMap(this.mapT);
        this.mapT = 0;
      }
    } else {
      if (!this.ui.race.hidden) this.ui.race.hidden = true;
      if (!this.ui.drag.hidden) this.ui.drag.hidden = true;
      if (!this.ui.cops.hidden) this.ui.cops.hidden = true;
      if (!this.ui.job.hidden) this.ui.job.hidden = true;
      if (!this.ui.jobDir.hidden) this.ui.jobDir.hidden = true;
      this.race.steer(null, dt, false);
    }
    // (out walking: the engine ticks over quietly behind you)
    // (surfing: the engine you hear is the tow buddy's, or your own ticking
    // over where you left it, quieter the further off it is)
    // (at the wheel of a mate's boat: that boat's engine, as my hands have it)
    const eng = this.surf.on ? this.surf.engine(T, p) : null, hp = this.helm.live;
    this.audio.far = eng ? eng.vol : 1;
    if (hp && !eng) this.audio.update(hp.tele, hp.ctrl, 0, this.state !== 'ride', dt);
    else this.audio.update(eng ? eng.T : T, eng ? eng.ctrl : p.ctrl, this.effects.sprayLevel, this.state !== 'ride' || (!!this.walker && !(this.aboard.on && this.aboard.on.own && T.speed > 1.5)) || (this.surf.on && !eng.on), dt);
    // controller rumble follows the engine; hits and landings jolt it
    const rumbling = this.state === 'ride' && !this.wipe.on;
    this.input.rumbleEngine(rumbling ? 0.12 + 0.55 * T.power * T.pumpLoad + (this.audio.limiter || 0) * 0.6 + (T.lcArmed ? 0.35 : 0) : 0, dt);
    if (!this.noRender) {
      const cd = this.camera.getWorldDirection(this._camDir || (this._camDir = new THREE.Vector3()));
      for (const j of this.effects.jets || [this.effects.jet]) j.build(this.camera.position, cd);
      this.effects.wash.build(this.camera.position, cd);
      this.mp.buildJets(this.camera.position, cd);
      this.far.update(dt, this.camera, this.renderer.domElement.height);
      this.drawScene(dt);
    }
    this.quality.frame(t0);
    if (!this.fixedQuality) this.adaptQuality(dt);
    this.frames = (this.frames || 0) + 1;
  }

  // ----------------------------------------------------------- wave zone
  // where: 'lagoon', 'zone', 'circle' (the race circle) or 'race' with the
  // start-grid spot
  // ran into a boat: bounce off it, and a hard hit is a wipeout
  // (p: my own craft, or a mate's boat that is run here while I hold its
  // wheel: that one bounces off things too, but a wipeout is its owner's)
  boatHit(p = this.phys) {
    const mine = p === this.phys;
    const hit = this.traffic.hit(p.px, p.py, p.pz) || this.cops.hit(p.px, p.py, p.pz);
    if (!hit) return;
    p.px += hit.nx * hit.pen;
    p.pz += hit.nz * hit.pen;
    const rvx = p.vx - hit.vx, rvz = p.vz - hit.vz;
    const vn = rvx * hit.nx + rvz * hit.nz;
    // (the police: a bump counts towards being busted, and a ski hit hard spins out)
    if (mine && hit.cop) this.cops.bumped(hit, -vn);
    if (vn < 0) {
      p.vx -= 1.4 * vn * hit.nx;
      p.vz -= 1.4 * vn * hit.nz;
    }
    if (mine && -vn > (hit.ski ? 12 : 7)) this.startWipeout(hit.ski ? 'HIT A POLICE SKI' : 'HIT A BOAT');
    else if (-vn > 1.5) {
      this.cam.shake = Math.max(this.cam.shake, 0.5);
      this.audio.slap(0.8);
      this.input.rumble(0.6, 0.6, 140);
    }
  }

  // HARBOUR CITY: the quay walls, pontoons and moored boats are solid (you
  // bounce off them), and the bridges have a roof: mind your head
  wallHit(last, p = this.phys, sp = this.spec, top = this.craftTop || 1.6) {
    const H = MAP.harbour, mine = p === this.phys;
    const L = sp.L || 3.3, B = sp.B || 1.2;
    const fx = p.fhx, fz = p.fhz, rx = -fz, rz = fx;
    const n = this._wn || (this._wn = { x: 0, z: 0 });
    if (p.py < HQUAY + 0.6) {
      let best = 0, nx = 0, nz = 0;
      for (const [a, b] of WALL_PTS) {
        const x = p.px + fx * a * L + rx * b * B, z = p.pz + fz * a * L + rz * b * B;
        const pen = 0.15 - H.dist(x, z);
        if (pen > best) {
          best = pen;
          H.normal(x, z, n);
          nx = n.x;
          nz = n.z;
        }
      }
      if (best > 0) {
        p.px += nx * best;
        p.pz += nz * best;
        const vn = p.vx * nx + p.vz * nz;
        if (vn < 0) {
          p.vx -= 1.3 * vn * nx;
          p.vz -= 1.3 * vn * nz;
          p.vx *= 0.985;
          p.vz *= 0.985;
          this.wallVn = Math.max(this.wallVn || 0, -vn);
        }
        if (mine && this.race.state === 'run') this.raceTouched = true;
      }
    }
    // the bridges: the arch over a canal is a roof
    const bx = p.px + fx * L * 0.42, bz = p.pz + fz * L * 0.42;
    const ceil = Math.min(H.ceilingAt(bx, bz), H.ceilingAt(p.px, p.pz));
    if (ceil < 1e6 && p.py + top > ceil) {
      if (p.tele.airborne || p.vy > 0.6) {
        // up into the underside of the arch
        if (p.vy > 0) p.vy = -1.5;
        this.bonk = Math.max(this.bonk || 0, Math.hypot(p.vx, p.vz));
      } else {
        // too tall to fit under: pushed back the way you came
        const r = H.bridgeAt(bx, bz) || H.bridgeAt(p.px, p.pz);
        if (r) {
          const b = r.b, sgn = Math.sign(r.v) || 1, half = BRIDGE_W / 2 + L * 0.5 + 0.4;
          if (b.along === 'x') {
            p.pz = b.z + sgn * half;
            if (p.vz * sgn < 0) p.vz *= -0.3;
          } else {
            p.px = b.x + sgn * half;
            if (p.vx * sgn < 0) p.vx *= -0.3;
          }
          this.tooTall = b;
        }
      }
    }
    if (!last) return;
    // under a bridge right now? (the trick book and the challenges count them)
    if (mine) {
      const r = H.bridgeAt(p.px, p.pz);
      const under = r && Math.abs(r.u) < CANAL_W / 2 ? r.b : null;
      if (under !== this.underBridge) {
        if (under) this.passBridge(under);
        this.underBridge = under;
      }
    }
    if (this.wallVn) {
      const v = this.wallVn;
      this.wallVn = 0;
      if (mine && v > 9.5 && !this.wipe.on) this.startWipeout('HIT THE QUAY');
      else if (v > 1.5) {
        this.cam.shake = Math.max(this.cam.shake, Math.min(1, v / 8));
        this.audio.slap(Math.min(1, v / 6));
        this.input.rumble(0.4, 0.6, 120);
      }
    }
    if (this.bonk) {
      const v = this.bonk;
      this.bonk = 0;
      if (mine && v > 6 && !this.wipe.on) this.startWipeout('HIT THE BRIDGE');
      else this.cam.shake = Math.max(this.cam.shake, 0.6);
    }
    if (this.tooTall) {
      const now = performance.now();
      if (!(now - (this.tallHintAt || -1e9) < 5000)) {
        this.tallHintAt = now;
        this.showHint('Too tall for ' + this.tooTall.name + ' (' + this.tooTall.clear.toFixed(1) + ' m). Aim for the middle of the arch, or find a lower boat.', 2.6);
      }
      this.tooTall = null;
    }
  }

  // the wakes of boats people are driving: your own (drawn, but it does not
  // push your hull) and other players' (jump them)
  driverWakes(riding) {
    const out = this._dw || (this._dw = []);
    out.length = 0;
    const cache = this._dwc || (this._dwc = new Map());
    const now = this.wakeClock;
    const slot = (key, spec, x, z, hx, hz, v, self) => {
      const k = BOAT_KIND[spec.boat];
      if (!k) return;
      let c = cache.get(key);
      if (!c) cache.set(key, (c = { s: makeSlot(), trail: new WakeTrail(), seen: now }));
      c.seen = now;
      const s = c.s;
      const grow = smoothstep(2, 9, v);
      Object.assign(s, { v, L: spec.L, B: spec.B, A: k.A * grow, lam: k.lam, tanT: k.tanT, len: k.len, foam: k.foam * grow, self });
      // (the trail is where the bow has been: the wake stays on the water)
      const bx = x + hx * spec.L * 0.5, bz = z + hz * spec.L * 0.5;
      c.trail.push(now, bx, bz);
      c.trail.fill(s, now, bx, bz, hx, hz);
      out.push(s);
    };
    const p = this.phys;
    if (riding && this.spec.boat) slot('me', this.spec, p.px, p.pz, p.fhx, p.fhz, Math.hypot(p.vx, p.vz), true);
    for (const [id, r] of this.mp.remotes) {
      const sp = r.skiId && SKIS.find((q) => q.id === r.skiId);
      if (!sp || !sp.boat || !r.model || (r.state ? r.state.m || 'bay' : '') !== this.mapId) continue;
      const f = this._dwv || (this._dwv = new THREE.Vector3());
      f.set(1, 0, 0).applyQuaternion(r.quat);
      const l = Math.hypot(f.x, f.z) || 1;
      // (a mate's boat with me at its wheel is run here: its own wake does
      // not push it, the same as mine does not push me)
      slot(id, sp, r.pos.x, r.pos.z, f.x / l, f.z / l, Math.hypot(r.vel.x, r.vel.z), this.helm.r === r);
    }
    // (the police boats on a police job: the nearest that is under way, two on
    // Ultra, none on the light graphics. Every wake costs every wave sample, so
    // not the parked roadblock or the far ones. Their white water shows anyway.)
    let copWakes = this.quality.lite ? 0 : this.quality.ultra ? 2 : 1;
    this.cops.boats.forEach((b, i) => {
      if (!b.on || b.v < 3 || copWakes <= 0 || Math.hypot(b.x - p.px, b.z - p.pz) > 320) return;
      copWakes--;
      slot('cop' + i, COP_WAKE, b.x, b.z, b.dx, b.dz, b.v, false);
    });
    // forget boats that have gone (or a different boat of yours)
    for (const [k, c] of cache) if (now - c.seen > 5) cache.delete(k);
    return out;
  }

  passBridge(b) {
    const now = performance.now() / 1000;
    const seen = this.bridgesRun || (this.bridgesRun = new Map());
    for (const [k, t] of seen) if (now - t > 150) seen.delete(k);
    seen.set(b.name, now);
    if (seen.size >= HBRIDGES.length) this.challenge('sevenbridges');
    const kmh = this.phys.tele.speed * 3.6;
    if (b.low && kmh >= 80) this.tricks.award('LIMBO 80', 600, 'trick', { water: true });
    else if (b.low && kmh >= 40) this.tricks.award('LIMBO', 250, 'trick', { water: true });
  }

  // a drop of spray came down on something solid (a bridge, a quay, a roof)
  sprayLanded(x, y, z, sz) {
    const H = MAP.harbour;
    const top = H.solidAt(x, z, y + 1);
    if (top < 0.6) return false;
    const fresh = this.harbourScene.hit(x, y, z, sz, top);
    if (fresh > 0 && this.state === 'ride') {
      this.soakN = (this.soakN || 0) + fresh;
      clearTimeout(this.soakT);
      this.soakT = setTimeout(() => this.paySoak(), 1200);
    }
    return true;
  }

  paySoak() {
    const n = this.soakN || 0;
    this.soakN = 0;
    if (!n) return;
    const pay = Math.round(60 * n * (n >= 5 ? 2 : 1) * this.mapMult());
    this.career.earn(pay, 's');
    this.gainXp(20 * n);
    this.toast(n === 1 ? 'SOAKED SOMEONE' : 'SOAKED ' + n + ' PEOPLE', n >= 5 ? 'A whole crowd, double pay' : 'Right off the ' + (this.underBridge ? 'bridge' : 'quay'), pay);
    if (n >= 5) this.tricks.award('SOAKED x' + n, 300 + 60 * n, 'trick', { spray: false });
  }

  // the mini map in the corner
  drawMiniMap(dt) {
    if (!this.minimap) {
      const cv = $('minimap');
      if (!cv) return;
      this.minimap = new MiniMap({ world: this.world, terrain: this.terrain, canvas: cv, store });
      cv.addEventListener('click', () => this.minimap.cycle());
    }
    const p = this.phys;
    const riders = [];
    for (const r of this.mp.remotes.values()) if (r.model && (r.state ? r.state.m || 'bay' : '') === this.mapId) riders.push({ x: r.pos.x, z: r.pos.z });
    const racing = this.race.state === 'run' || this.race.state === 'grid';
    const wk = this.walker;
    this.minimap.draw(dt, {
      x: wk ? wk.pos.x : p.px,
      z: wk ? wk.pos.z : p.pz,
      hx: wk ? Math.cos(wk.yaw) : p.fhx,
      hz: wk ? -Math.sin(wk.yaw) : p.fhz,
      riders,
      boats: [...this.traffic.list(), ...(this.patrol ? [{ ...this.patrol.info(), L: 11, B: 3.6, type: 'patrol' }] : []), ...this.cops.list()],
      animals: this.wildlife.list(),
      ramps: this.world.ramps,
      zone: MAP.noZone ? null : { x: WAVE_ZONE.x, z: WAVE_ZONE.z, r: WAVE_ZONE.rOut },
      gates: this.race.gates,
      next: this.race.next,
      open: this.race.open,
      racing,
      circle: MAP.race && MAP.race.circle,
      // your parked 4WD and your boat left on the water (and, while the
      // tow clock runs, the car park)
      mine: this.mineMarks(),
    });
  }

  mineMarks() {
    const m = this._mine || (this._mine = []);
    m.length = 0;
    if (this.parked) m.push({ x: this.parked.x, z: this.parked.z, c: '#ff9a2e', label: '4WD' });
    if (this.parkedBoat) m.push({ x: this.parkedBoat.x, z: this.parkedBoat.z, c: '#36d7ff', label: this.parkedBoat.spec.boat ? 'BOAT' : 'SKI' });
    if (this.rigT < RIG_LIMIT) m.push({ x: ((MAP.coast && MAP.coast.park) || CAR_PARK).x, z: ((MAP.coast && MAP.coast.park) || CAR_PARK).z, c: '#e8c43a', bay: true });
    if (this.school && this.school.mark) m.push(this.school.mark);
    if (this.drag.on && !this.isCar) m.push({ x: this.drag.mark.x, z: this.drag.mark.z, c: '#ff8a1f', label: 'DRAG' });
    this.cops.marks(m);
    const tx = this.taxi.mark();
    if (tx) m.push(tx);
    for (const it of this.salvage.dots()) m.push({ x: it.x, z: it.z, c: it.kind === 'gold' ? '#ffd23a' : '#c48cff', bay: true });
    return m;
  }

  // the start spot for this craft, settled, with the camera behind it
  placeAtStart() {
    const s = this.startSpot();
    this.race.cancel(true);
    this.raceRun = null;
    this.raceField = null;
    this.resetAt(s.x, s.z, s.yaw);
    this.safe.x = s.x;
    this.safe.z = s.z;
    this.safe.yaw = s.yaw;
    this.foam.clear();
    this.spray.clear();
    this.carFx.clear();
    for (let i = 0; i < 120; i++) this.phys.step(FIXED);
    this.syncSki();
    this.snapCamera();
    this.spotIndex = 0;
  }

  // the spot names for this craft (a 4WD's are on the land)
  spotNames() {
    if (this.isCar && MAP.carSpots) return MAP.carSpots.map((s) => s.name);
    const water = MAP.waterSpots ? MAP.waterSpots : MAP.coast ? ['The bay', 'The beach', 'Race circle'] : MAP.spots || ['Lagoon', 'Wave zone', 'Race circle'];
    return this.drag && this.drag.on ? [...water, 'Drag strip'] : water;
  }

  // The race teleporter: every buoy race and drag strip, on this map and
  // the others. One on this map puts you straight in (the race circle's
  // wait starts; in a drag lane box you're staged a moment later). One on
  // another map reloads the game into that map, at that race.
  openRaces() {
    if (this.state !== 'ride') return;
    if (this.firstRide && this.firstRide.on) return this.firstRide.note('Races and jobs wait until Trick School is over. ✕ skips the school.');
    if (this.bikeSchool && this.bikeSchool.on && this.bikeSchool.phase !== 'end') return this.bikeSchool.note('Races and jobs wait until Bike School is over. ✕ leaves the school.');
    if (this.school && this.school.on) return this.showHint('Teleports are off during ' + this.school.cfg.nice + '. ✕ on the card leaves it.', 2.4);
    const car = this.isCar;
    if (car && !MAP.coast) return this.showHint('Races are on the water: <kbd>Tab</kbd> back to your ski or boat first.', 2.6);
    const list = $('raceGoList');
    list.textContent = '';
    const nice = (n) => n.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
    const head = (t) => {
      const h = document.createElement('div');
      h.className = 'rg-head';
      h.textContent = t;
      list.appendChild(h);
    };
    const big = (title, sub, go, off) => {
      const b = document.createElement('button');
      const t = document.createElement('span');
      t.textContent = title;
      const sm = document.createElement('small');
      sm.textContent = sub;
      b.append(t, sm);
      b.disabled = !!off;
      b.addEventListener('click', go);
      list.appendChild(b);
      return b;
    };
    const far = (d) => (d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m');
    const p = this.phys;
    big('WAYS TO EARN', 'Everything that pays, what it pays, and what you are saving for', () => {
      this.closeRaces();
      this.earn.open();
    }).classList.add('rg-job', 'rg-cash');
    head('HERE · ' + MAP.name);
    const r = this.career.race(MAP.id);
    const medal = r ? ['Bronze', 'Silver', 'Gold'][r.medal] : '';
    if (car) {
      // the MX race box (Turquoise Coast): bikes and 4WDs race together
      const lb = this.mxLaps && this.mxLaps.best(this.spec.id);
      big('MX RACE', MX_LAPS + ' laps of the MX track against whoever stops in the orange box with you · ' + (lb ? 'best lap ' + lapClock(lb.t) + ' on this one' : 'no lap on this one yet'), () => this.goMxRace(), !!this.walker).classList.add('best');
      // the jump park (Turquoise Coast): the dirt bikes' big jumps
      {
        const ji = (MAP.carSpots || []).findIndex((s) => s.name === 'Jump park');
        if (ji >= 0) big('JUMP PARK', this.isBike ? 'Four big jumps for big tricks, up to three seconds in the air: hold the gas and they send you' : 'Four big jumps built for the dirt bikes: bring one', () => this.goJumpPark(ji), !this.isBike || !!this.walker).classList.add('best');
      }
      big('BUOY RACE', 'Races are on the water: Tab back to your ski or boat first', () => {}, true);
    } else if (this.raceTooTall()) big('BUOY RACE', MAP.race.name + ' goes under a bridge only ' + MAP.race.clear + ' m high: bring a ski or a low boat', () => {}, true);
    else big('BUOY RACE', MAP.race.name + (r ? ' · best ' + clock(r.best) + (medal ? ' · ' + medal : '') : ' · no time yet'), () => this.goRace('circle')).classList.add('best');
    if (this.drag.on && !car) {
      const d = this.career.data.drag[this.spec.id];
      const tooBig = this.spec.L > DRAG_MAX_L;
      big('DRAG STRIP', tooBig ? 'Too big for a lane: bring a ski or a smaller boat' : 'Quarter mile · ' + (d ? 'best ' + d[0].toFixed(2) + ' s on this one' : 'no time on this one yet'), () => this.goRace('drag'), tooBig);
    }
    // money jobs: the taxi fare waiting, the lost cargo, the ski hire shacks
    if (this.taxi.on) {
      head(this.isBike ? 'MONEY JOBS · BIKE' : car ? 'MONEY JOBS · 4WD' : 'MONEY JOBS');
      const tx = this.taxi, P = tx.pax, name = car ? '4WD TAXI' : 'WATER TAXI';
      if (this.isBike) big(name, 'No room for a passenger on a dirt bike: take a 4WD for fares', () => {}, true).classList.add('rg-job');
      else if (tx.carrying) big(name, 'Taking ' + P.name + ' · ' + far(P.left || 0) + ' to go', () => this.closeRaces(), true).classList.add('rg-job');
      else if (tx.state === 'wait' && P) big(name, P.name + ' (' + TAXI_KINDS[P.kind].name.toLowerCase() + ') is waiting · ' + far(Math.hypot(P.stop.x - p.px, P.stop.z - p.pz)) + ' away · fares pay by distance, tips by stars', () => this.goJob('taxi')).classList.add('rg-job');
      else big(name, 'Nobody waiting just now: another fare soon', () => {}, true).classList.add('rg-job');
      const S = this.salvage.spill;
      if (S) big('LOST CARGO', S.left + ' of ' + S.n + ' pieces left · ' + far(Math.hypot(S.x - p.px, S.z - p.pz)) + ' away · worth ' + money(Math.round(this.salvage.worth() * this.mapMult())) + ' + ' + money(Math.round(CLEAR_PAY * this.mapMult())) + ' for the lot', () => this.goJob('cargo')).classList.add('rg-job');
      else big('LOST CARGO', 'Nothing adrift just now: more turns up soon', () => {}, true).classList.add('rg-job');
      // ski hire: buy or upgrade this map's shack, collect the takings
      const lv = this.career.data.hire[MAP.id] || 0;
      const cost = HIRE.cost[lv];
      const rate = this.career.hireRate();
      const sub = (lv ? 'Level ' + lv + ' · ' + money(HIRE.rate[lv]) + '/min here' : 'Open a hire shack here: it takes money while you ride') + (cost !== undefined ? ' · ' + (lv ? 'upgrade to ' + money(HIRE.rate[lv + 1]) + '/min for ' : 'costs ') + money(cost) : ' · fully upgraded');
      const hb = big(lv ? 'SKI HIRE · ' + nice(MAP.name) : 'SKI HIRE', sub, () => this.hireBuy(), cost === undefined || this.career.cash < cost);
      hb.classList.add('rg-job');
      if (rate) {
        const till = this.career.data.till, cap = this.career.tillCap();
        big('COLLECT TAKINGS', money(till) + ' in the till' + (till >= cap ? ' (full!)' : ' of ' + money(cap)) + ' · all your shacks: ' + money(rate) + '/min', () => this.hireCollect(), !till).classList.add('rg-job', 'rg-cash');
      }
    }
    if (this.cops.on && !car) {
      head('POLICE MISSIONS · START HERE');
      const fits = this.cops.fits(this.spec);
      for (const j of COP_JOBS) {
        // (the stars: how hot it gets; a mission's first time pays more)
        const r = this.career.copDone(j.id);
        const pay = money(Math.round(j.pay * (r ? 1 : FIRST_BONUS) * this.mapMult()));
        const b = big(j.name + ' ' + '★'.repeat(j.stars), fits ? pay + (r ? ' · done ' + r[0] + '× · best ' + clock(r[1]) : ' the first time') + ' · ' + j.text : 'Too big to run from anyone', () => this.goCops(j.id), !fits);
        b.classList.add('rg-cop');
        if (r) b.classList.add('rg-done');
      }
    }
    head('OTHER MAPS');
    for (const m of MAPS) {
      if (m.id === MAP.id) continue;
      const row = document.createElement('div');
      row.className = 'rg-row';
      const name = document.createElement('span');
      name.textContent = nice(m.name);
      row.appendChild(name);
      const add = (label, kind) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.addEventListener('click', () => {
          store.set('race-jump', kind);
          this.closeRaces();
          this.switchMap(m.id);
        });
        row.appendChild(b);
      };
      add('Buoy race', 'circle');
      if (m.drag) add('Drag', 'drag');
      list.appendChild(row);
    }
    $('raceGoNote').textContent = (this.taxi.on ? '' : 'No money jobs or police here: they run on every other map. ') + 'Another map reloads the game and puts you at that race. Hire shacks take money while you ride on any map.';
    $('raceGo').hidden = false;
    this.closeChat();
  }

  closeRaces() {
    const el = $('raceGo');
    if (el && !el.hidden) el.hidden = true;
  }

  // the races list: into the MX race box, ready to line up
  goMxRace() {
    this.closeRaces();
    if (!this.mxRace) return;
    this.teleport(this.mxRace.boxSpot());
    if (this.state === 'menu') this.refreshMenu();
  }

  // the races list: to the jump park's first straight
  goJumpPark(i) {
    this.closeRaces();
    this.spotIndex = i;
    this.teleport(i);
    if (this.state === 'menu') this.refreshMenu();
  }

  // to a race on this map: 'circle' (the buoy race) or 'drag'
  goRace(kind) {
    if (kind === 'drag' && !this.drag.on) kind = 'circle';
    this.closeRaces();
    this.spotIndex = kind === 'drag' ? 3 : 2;
    this.teleport(kind);
    if (this.state === 'menu') this.refreshMenu();
  }

  teleport(where, gridSpot) {
    if (this.photo && this.photo.on) this.photo.exit();
    if (this.walker) this.endWalk();
    if (this.surf.on) this.surf.stop(false);
    // (where: a name, a car spot number, or a spot of its own { x, z, yaw })
    const own = where && typeof where === 'object';
    // (off the drag strip, unless it's the strip putting you on its line;
    // and a police job's over)
    if (this.drag && !this.dragSnap) this.drag.cancel();
    if (this.cops) this.cops.cancel('teleport');
    if (this.taxi) this.taxi.cancel('teleport');
    // (out of an MX race, unless it's the race putting you on its grid)
    if (this.mxRace && !this.mxRace.placing) this.mxRace.cancel('teleport');
    if (this.courses && !this.courses.placing) this.courses.cancel('teleport');
    let spot = own ? where : where === 'zone' ? ZONE_IN : where === 'race' ? gridSpot : where === 'circle' ? this.race.startSpot() : where === 'drag' && this.drag.on ? this.drag.entry(this.spec.L) : SPAWN;
    if (this.isCar && MAP.carSpots && where !== 'race' && !own) spot = MAP.carSpots[typeof where === 'number' ? where : where === 'zone' ? 1 : where === 'circle' ? 2 : 0] || MAP.carSpots[0];
    if (where !== 'race') {
      this.race.cancel(true);
      if (this.race.state === 'done') this.endRace();
      this.raceRun = null;
      this.raceField = null;
    }
    this.phys.time = this.mp.worldTime() - 0.5;
    this.resetAt(spot.x, spot.z, spot.yaw);
    this.phys.trim = 0;
    this.safe.x = spot.x;
    this.safe.z = spot.z;
    this.safe.yaw = spot.yaw;
    this.foam.clear();
    this.spray.clear();
    this.carFx.clear();
    for (const j of this.effects.jets || [this.effects.jet]) j.clear();
    this.effects.wash.clear();
    this.tricks.lastYaw = null;
    // (settle where it's put, off the gas: holding it as you picked the spot
    // would drive you off it, out of a race box, before you'd seen it)
    const c = this.phys.ctrl;
    c.throttle = c.brake = c.steer = 0;
    if (this.isCar) c.boost = 0;
    for (let i = 0; i < 120; i++) this.phys.step(FIXED);
    this.syncSki();
    this.snapCamera();
    this.cam.orbit = this.cam.yaw + 0.5;
    this.race.jumped();
    if (where === 'circle' && this.state === 'ride' && !this.isCar) this.circleHint();
  }

  // G / pad up: hop between the first two spots
  jumpSpot() {
    if (this.firstRide && this.firstRide.on) return;
    if (this.bikeSchool && this.bikeSchool.on) return;
    if (this.school && this.school.on) return this.showHint('Teleports are off during ' + this.school.cfg.nice + '. ✕ on the card leaves it.', 2.4);
    const names = this.spotNames();
    if (this.isCar) {
      const back = this.spotIndex === 1;
      this.spotIndex = back ? 0 : 1;
      this.teleport(back ? 'lagoon' : 'zone');
      return this.showHint(names[this.spotIndex], 2.2);
    }
    this.teleport(this.inZone ? 'lagoon' : 'zone');
    this.showHint(MAP.waterSpots ? MAP.waterSpots[this.inZone ? 0 : 1] : MAP.coast ? (this.inZone ? 'The bay' : 'The beach') : this.inZone ? 'Back to the lagoon' : 'Wave zone. Ride into the swell flat out.', 2.2);
  }

  updateZone() {
    const p = this.phys;
    if (MAP.noZone) {
      if (!this.ui.zoneDir.hidden) this.ui.zoneDir.hidden = true;
      return;
    }
    const m = this.waves.zoneMask(p.px, p.pz);
    const inZone = this.inZone ? m > 0.25 : m > 0.45;
    if (inZone !== this.inZone) {
      this.inZone = inZone;
      if (inZone) {
        // (it's about the ski: not a word of it on a surfboard)
        if (!this.shownZoneHint && !this.surf.on) {
          this.shownZoneHint = true;
          this.showHint(this.mobile ? 'Waves come in sets. Hit the faces before they break to launch, or ride along under the curl for a barrel. To spin, turn hard at the lip.' : 'Waves come in sets. Hit the faces before they break to launch, or ride along the face under the curl for a barrel. To spin, throw the ski into a hard turn at the lip.', 9);
        }
      }
    }
    // marker pointing at the zone when you are away from it
    const el = this.ui.zoneDir;
    const dx = WAVE_ZONE.x - p.px;
    const dz = WAVE_ZONE.z - p.pz;
    const d = Math.hypot(dx, dz) - WAVE_ZONE.rIn;
    // a bigger set on the horizon: say so while there is time to get there
    const taken = this.race.state === 'run' || this.race.state === 'grid' || this.drag.state !== 'idle' || this.cops.active || this.taxi.carrying || this.schooling || !!(this.surfSchool && this.surfSchool.on);
    if (d < 450 && this.state === 'ride' && !taken) {
      const S = this.waves.surf;
      S.update(p.time);
      for (let i = 0; i < S.count; i++) {
        const w = S.waves[i];
        if (w.big > 1.2 && w.sc > -260 && w.sc < -140 && this.announcedSet !== w.set) {
          this.announcedSet = w.set;
          this.showHint(w.big > 1.6 ? '<b>HUGE SET</b> rolling in. Get out the back and line one up!' : 'Bigger set rolling in.', 4);
        }
      }
    }
    const show = this.state === 'ride' && !this.wipe.on;
    const inside = d <= 120;
    if (el.hidden === show) el.hidden = !show;
    if (el.classList.contains('inside') !== inside) {
      el.classList.toggle('inside', inside);
      this.ui.zoneLbl.textContent = inside ? 'IN THE WAVE ZONE' : 'WAVE ZONE';
      this.ui.zoneKeyTip.title = inside ? 'Back to the lagoon' : 'Go to the wave zone';
    }
    if (show && !inside) {
      const cam = this.camera;
      cam.getWorldDirection(this._v);
      const ang = Math.atan2(dx * this._v.z - dz * this._v.x, dx * this._v.x + dz * this._v.z);
      this.ui.zoneArrow.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
      const txt = d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m';
      if (this.uiCache.zone !== txt) {
        this.uiCache.zone = txt;
        this.ui.zoneDist.textContent = txt;
      }
    }
  }

  // the picture itself (ULTRA first draws what is under the water: ultra.js)
  drawScene(dt) {
    if (this.ultra.on) this.ultra.before();
    // (a test start with no sea drawn: probe.js)
    if (PROBE.seaoff) this.ocean.mesh.visible = this.breakers.mesh.visible = false;
    if (this.bloomOn && this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.box.drawn();
  }

  adaptQuality(dt) {
    // (the mobile graphics look after themselves: quality.js)
    if (this.quality.lite) return;
    // (not while the drawing is traced: blackbox.js)
    if (this.box.tracing) return;
    this.prTimer += dt;
    if (this.prTimer < 2) return;
    this.prTimer = 0;
    const ms = this.frameMs;
    let pr = this.pr;
    // AUTO on a computer: a sharp screen comes down to one pixel a point, no
    // further, and if that is still too slow the lighter graphics take over
    // (quality.js) rather than a blurry picture with the glow gone
    const auto = this.quality.watching;
    const low = auto ? Math.min(1, this.maxPR) : 0.6;
    if (ms > 26 && pr > low) pr = Math.max(low, pr - 0.2);
    else if (ms < 14 && pr < this.maxPR) pr = Math.min(this.maxPR, pr + 0.1);
    if (ms > 30 && !auto) this.effects.density = Math.max(0.35, this.effects.density - 0.15);
    // struggling: the glow goes first
    if (ms > 30 && this.bloomOn && !auto) this.bloomOn = false;
    if (pr !== this.pr) {
      this.pr = pr;
      this.resize();
    }
  }
}

async function boot() {
  window.jrBooting = true;
  // (a social app's own browser: only once they choose to try it there; see
  // #nogo in index.html)
  if (window.jrHold) await window.jrHold;
  // (the trail: the game's file is in and running; index.html)
  const crumb = (s) => window.jrCrumb?.({ t: Date.now() - Math.round(performance.now()), up: Math.round(performance.now() / 1000), s });
  crumb('game file running');
  // on CrazyGames their SDK starts first (it brings the saves with it)
  if (window.CrazyGames && (await CG.init())) CG.loading(true);
  else await arrive(); // (from the old address, with their progress)
  crumb('building the game');
  try {
    const game = new Game();
    window.jrStarted = true;
    // the browser console cannot reach the game (no free cash from there);
    // automated tests can
    if (navigator.webdriver) window.game = game;
  } catch (err) {
    console.error(err);
    const t = document.getElementById('loadText');
    if (t) t.textContent = 'Could not start the 3D engine: ' + (err && err.message ? err.message : err);
    // (in the start page's small print: what stopped it, where, and how far
    // the start had got)
    let why = err && err.message ? String(err.message) : String(err);
    try {
      const st = err && err.stack ? String(err.stack).split('\n').slice(0, 5).join(' < ') : '';
      if (st) why = st.includes(why) ? st : why + ' | ' + st;
      const b = window.jrBox;
      if (b) {
        const n = b.note();
        why += ' | ' + n.g + '; ' + n.x + (b.gl && b.gl.isContextLost() ? '; the 3D picture is lost' : '');
      }
    } catch {
      /* the message is enough */
    }
    // (and what to do about it: open it in Chrome or Safari)
    if (window.jrNoGo) window.jrNoGo('engine', why);
  }
}
// let the loading screen paint first
requestAnimationFrame(() => setTimeout(boot, 30));
