# Jetski Rider

Open-water jet ski freestyle in the browser. No build step, no assets: every model, texture and sound is generated in code.

## Play

Serve the folder with any static server and open it:

```bash
python3 -m http.server 8000
```

Then go to `http://localhost:8000`.

## Controls

| Key | Action |
| --- | --- |
| `W` / `Up` | Throttle |
| `S` / `Down` | Brake, then reverse |
| `A` `D` / `Left` `Right` | Steer (almost no steering off the throttle, like a real ski) |
| `E` / `Q` | Trim up / down. Trim up for big rooster tails |
| `Space` | Pull back: wheelies and tail stands (backflip on stand-ups) |
| `Shift` | Slide: hold while turning to break the hull loose. Without it the ski carves |
| `X` | Superman in the air (sit-down skis) |
| `C` | Camera: chase, wide, low, handlebar, first person, side on |
| `F` | First person camera |
| `B` | Look behind you (toggle) |
| `S` + `W` stopped | Launch control (Dugite skis): hold both, let go of `S` to launch |
| `N` | Rolling anti-lag on/off (600 turbo) |
| `R` | Reset to open water |
| `G` | Go to the wave zone (and back) |
| `Z` | Races and jobs: jump straight to a buoy race or drag strip, on this map or another, go to a taxi fare or lost cargo, run your ski hire shacks, or start a police job where you are (`K` on a bike or in a 4WD on the Turquoise Coast, where it has the MX race) |
| `I` | Show / hide the FPS counter |
| `L` | Lobby board: top riders, everyone (scrolls), or folded (or tap its title) |
| `Enter` | Chat with everyone online (or the CHAT button) |
| `T` / `V` | Admin only: move the clock on / change the water, for everyone |
| `M` / `Esc` | Sound / garage |
| `Y` | On CrazyGames: watch an ad to double the money from the race you just finished |

On the sit-down skis there is one trick in the air, the Superman: off a wave jump press `X` right after take-off and the rider hangs on to the bars with their legs kicked out behind the ski. Let go before you land or you bail. To spin, throw the ski into a hard turn right at the lip and the rotation carries through the air (a Superman on top makes it a SUPERMAN + 360). Otherwise `Space` / `Shift` only shift the rider's weight to nudge the nose.

Touch controls work too: put a thumb anywhere on the lower left of the screen and the steering stick comes to it. Phones and tablets get a lighter set of graphics by themselves (`src/quality.js`), which steps down until it runs smoothly; SETTINGS in the garage has the switch. On jetski-rider.com the game can be installed as an app (`tools/pwa.mjs`, `app/sw.js`, `src/install.js`).

### Xbox controller

| Button | Action |
| --- | --- |
| `RT` / `LT` | Throttle / brake and reverse |
| Left stick | Steer (pull down to pull back) |
| `A` (hold) | Slide |
| `B` (hold) | Pull back (backflip on stand-ups) |
| `RB` / `LB` | Trim up / down |
| `X` | Hold to look behind (in the air on a sit-down: Superman) |
| `Y` | Camera |
| Right stick | Look around |
| D-pad | Up: wave zone, Down: reset, Right: first person, Left: look-behind toggle |
| `View` / `Menu` | Anti-lag / garage |

In the garage the D-pad or left stick moves between buttons, `A` picks, `B` goes back, and `LB` / `RB` change ski. The controller rumbles on landings, slaps and wipeouts.

## Stand-up skis

The Freestyle and Race stand-ups ride differently: no trim, a light hull that you lean right over into turns (`Shift` still slides it), no reverse, and a two-stroke engine. They flip.

- Off a jump: `Space` backflip, steer to spin. Let go once the flip is under way and the rider lands it.
- Space starts the flip as soon as you are in the air, whatever the jump. On a smaller one the rider tucks tighter to get round, but too small and you will not make it. Hold `Space` up the face and through the lip for the biggest flips. The Freestyle rotates faster and can double off the biggest sets.
- Flat-water backflip: at low speed hold `Shift` without steering to sink the nose, then hit `Space`. The nose pops out of the water; keep holding `Space` to flip.

## Day, night and the admin

A day lasts 20 minutes of the shared clock: sunrise, a long day, golden hour, sunset, then a short moonlit night with stars (about two minutes) before dawn. Everyone online sees the same time of day and the same water.

Only the admin changes them, from a panel that only exists once the right code goes in the CODE box (ONLINE tab). The panel is not in the page or its code: it is sealed (AES-GCM, with a key made from the code) in `src/sealed.js` and opened only on the admin's device. The code is not stored in this repository or in the browser: a device that has unlocked it remembers browser keys that cannot be read back out for 30 days, and LOCK in the panel forgets them (use it on shared computers). The check value and public key in `src/world.js` come from the code through 250,000 rounds of PBKDF2, so guessing codes against them is far too slow. If the code ever leaks, change it: `ADMIN_CODE=<new> node tools/admin-keys.mjs` prints the two lines for `src/world.js`, then reseal the panel (below). Everything the old code signed stops counting, and devices that remembered it forget it. Every change the admin makes is signed with a key made from the code and every other game checks the signature, so nobody else can fake one, and riders pass the latest settings on to each other so they hold after the admin leaves. Reports and ideas from riders (ONLINE tab) are stored under `reports/` and `ideas/` (Firebase console only). Chat, names and leaderboard names go through a word filter (`src/filter.js`).

**Helpers** (`src/helpers.js`): the admin can make up to six riders helpers from the admin panel. Only riders signed in to an account can be picked. A helper can call a huge set, and send a banner (labelled HELPER and their name) only if the admin switches banners on for them, each at most once every 10 minutes. There is no code to share: a signed-in player's device makes its own key (a browser key that cannot be read back out), the admin's signed world settings list the fingerprints of helpers' keys, and every game checks a helper's action against that list, so copying someone's files or using their name does nothing. The admin sees who the helpers are and who is online, can switch banners on or off per helper, can remove a helper (their powers stop straight away, no refresh), and has a log of every helper action with an UNDO button that takes it back for everyone.

To work on the panel: `ADMIN_CODE=... node tools/seal-admin.mjs open` writes a readable copy to `private/admin.js` (git-ignored, never committed), and `ADMIN_CODE=... node tools/seal-admin.mjs seal` seals it back into `src/sealed.js`.

## Online

Five lobbies: Lobbies 1 and 2 hold up to 32 riders each, Lobbies 3, 4 and 5 up to 8 each (in a big lobby everyone sends a little less often and far riders throw less spray, so it stays smooth) (a rider who has gone quiet, such as a phone that went to sleep, is dropped from the count within a minute); pressing RIDE asks where to ride (one of the five lobbies, showing how many are in each, or solo); switch later in the garage's ONLINE tab. Riders, skis, names, jet streams and tricks show for everyone, with a live leaderboard and trick feed, and you can hose each other with your jet. Press `Enter` (or CHAT) to talk to everyone online. The wave sets, time of day and water are the same for all.

- Inside claude.ai it uses the page's built-in room (everyone needs the shared link and must be signed in).
- On any other host (Vercel, Netlify, GitHub Pages...) it uses a free Firebase Realtime Database. Set it up once as below; without it the game stays solo there.

**Which server:** `src/backend.js` picks one for lobbies, accounts, saves and leaderboards: `'cloudflare'` (our own, in [`server/`](server/README.md)) or `'firebase'` (the notes below). [MIGRATION.md](MIGRATION.md) has how to switch and how to go back.

### Put it online (Vercel + Firebase)

1. **Firebase** (free Spark plan, no card needed): at [console.firebase.google.com](https://console.firebase.google.com) add a project (Analytics off). Open **Build > Realtime Database > Create database**, pick the nearest location (Singapore for Australia), start in **locked mode**.
2. In the database's **Rules** tab, replace everything with the contents of [`database.rules.json`](database.rules.json) and press **Publish**. Riders can then only write their own small node in the three rooms the game uses, and nothing else.
3. **Project settings** (gear icon) > **Your apps** > the web icon `</>` > register an app (no hosting). Copy the `firebaseConfig` object into [`src/firebase-config.js`](src/firebase-config.js) as `FIREBASE_CONFIG`. Make sure it has a `databaseURL` (if not, copy the URL shown at the top of the Realtime Database page). These values are not secret.
4. **Vercel**: at [vercel.com](https://vercel.com) sign in with GitHub, **Add New > Project**, import this repository. Framework preset **Other**; leave the build settings alone, `vercel.json` sets them (it runs `npm run build` and publishes `dist/web`, see below). **Deploy**. Every push to the branch redeploys.
5. **Accounts**: in the Firebase console open **Build > Authentication > Get started**, then **Sign-in method > Email/Password > Enable > Save**. Under **Authentication > Settings > Authorized domains** add your Vercel domain (for example `jetskirider.vercel.app`). Re-publish the rules from step 2 whenever `database.rules.json` changes.
6. Send friends the Vercel link; everyone picks the same lobby in the garage.

The free plan allows 100 riders online at once and 10 GB of downloads a month: roughly 40 hours a month of four friends riding together. If the monthly allowance ever runs out, online riding pauses until the next month; the free plan never charges.

**On Cloudflare Pages** (instead of Vercel): in the Cloudflare dashboard, **Workers & Pages > Create > Pages > Connect to Git**, pick this repository, production branch `claude/happy-mccarthy-1at6ys`, build command `npm run build`, output folder `dist/web`. The build writes its settings itself (`_headers`, `_redirects` and `404.html`, see `tools/build-web.mjs`). A new web address also has to be in `SITES` in `server/src/index.js`.

**What the website serves**: on every deploy the host builds the game (`tools/build-web.mjs`, with esbuild): all of `src/`, three.js and Firebase go into one minified file, `assets/game-<hash>.js`, and `style.css` goes inline into the page. A visit is two requests (the page and that file) instead of about a hundred, and a repeat visit is one: `_headers` (Cloudflare) and `vercel.json` (Vercel) let browsers keep everything in `assets/` for a year without asking again, and each build's file has a new name, so updates still load straight away (the page itself is always checked). The fonts come from Google Fonts. Anything static added later goes in `assets/` with a hash in its name. `index.html` and `src/` still run as they are with no build (local testing, GitHub Pages); to try the built version, `npm install`, `npm run build`, and serve `dist/web`.

**The pages next to the game**: `how-to-play.html`, `maps.html`, `tricks.html`, `surfing.html`, `craft-guide.html`, `updates.html`, `about.html` and `privacy.html`, linked from the bottom of the garage and styled by `pages.css`. A new page also goes in `PAGES` in `tools/build-web.mjs` and `tools/ads.mjs`, in `sitemap.xml`, and in the links at the top and bottom of every page. Their pictures are in `shots/`. Below the garage, the front page itself has a section to read (`#site` in `index.html`): scroll down to it, and it is there even when the game can't start. Add a new update to `updates.html` when it goes live. After adding or changing a craft, run `node tools/craft-guide.mjs` to bring the craft guide up to date (the Vercel build does it by itself, GitHub Pages serves the file as it is). Change `privacy.html` and its date whenever the game starts keeping something new or uses another company. The page's main address for Google is `https://jetski-rider.com/` (the canonical links, `sitemap.xml`, `robots.txt`, and `share.jpg` for link previews). The CrazyGames and claude.ai builds leave out the links and the saves note (the `web only` part of `index.html`).

To test locally without Firebase, open the game with `?mpfake=1` in two tabs of one browser. To test the Firebase path, run the emulators (`firebase emulators:start --only database,auth --project demo-jetski` with `database.rules.json`, database on port 9000 and auth on 9099) and open `?fbemu=9000`.

## Wave zone

Breaking surf rolls through a marked patch of open water east of the lagoon: waves arrive in sets with calm gaps between, peak, then peel and barrel (follow the WAVE ZONE marker, press `G`, or pick it under START in the garage). Hit the faces flat out to launch, throw flat spins off the lip, ride the barrel under the curl, and land straight for the clean-landing bonus.

Sets vary: in every six (about six and a half minutes) two are bigger and one is huge, with faces up to about 5 m, and the game calls it out when one is on the horizon. Everyone online rides the same sets. Watch the lip: punch through it at speed and you ride on, but sit under a big one as it comes down and you get smashed. In the wave zone the ski helps you ride: it keeps its deck up against the face, the whitewater shoves less, and it takes a harder, more crooked landing to put you off (tested with a wave-riding autopilot on every kind of ski).

## Drag strip

Every map with open water (all but the Gorge) has a quarter-mile drag strip: two lanes of floating balls, a light tree at the start and a chequered gantry at the finish, with an orange beam over the lane boxes and a DRAG dot on the mini map. Ride slowly into a lane box, pointing up the strip, and you are staged on the line against a rival on the same craft as yours, tuned the same. Get off the throttle and watch the tree: three ambers half a second apart, then green. Going before green is a red light, and leaving your lane (over the red and white middle line or past the yellow outside one) is a lane foul. First across the finish wins. On skis with launch control, hold brake and gas on the line and let the brake go on green. The results show your reaction time (RT), elapsed time from the line (ET) and speed at the finish for both lanes. A win pays more than a loss, a reaction under 0.05 s on a clean run (no red light, no lane foul) pays a perfect-light bonus, and your best clean ET is kept for each craft (`src/drag.js`).

## Race teleporter

Press `Z` on the water (or tap the RACE pointer at the top of the screen) for the RACES panel. It lists this map's buoy race, with your best time and medal, and its drag strip, with your best ET on the craft you are riding; pick one and you are put straight there: at the race circle, where the countdown starts, or sitting in a drag lane box, where you are staged a moment later. Below that are the other maps, each with a Buoy race and a Drag button (no drag strip in the Gorge); those reload the game into that map and put you at that race. The drag strip is also the fourth spot under START in the garage. In a 4WD the races are greyed out (press `Tab` to get back to your ski or boat), but on the Turquoise Coast `K` opens the panel for the MX race and the 4WD's money jobs. It's off during 4WD School.

## Police missions

Every map but the Gorge has three police jobs, listed under POLICE MISSIONS in the RACES panel (`Z`). A job starts right where you are, with the marine police coming for you: black and orange RIBs with POLICE down the cabin, red and blue lights and a siren. They steer round the islands and quays, try to box you in (one goes for where you're heading, others for your sides and ahead of you), and are a bit slower than your craft flat out, but they turn wide at speed, so a sharp turn can shake them. If one stays right on you for a couple of seconds, or you stop or wipe out with one close, you are BUSTED: a fine, and the job is over.

- **Getaway** ($1,500): one police boat (a second joins after 45 seconds). Lose them: get about 280 m clear of every boat, or 130 m with an island between you, and stay there for 5 seconds.
- **Hot Delivery** ($3,000): get a crate of party fireworks to a green light about a kilometre away, against the clock, with two police boats waiting along the way and a third coming from the drop's side.
- **Most Wanted** ($6,000): stay free for 2 minutes. At 35 seconds the heat goes to three stars: another boat, quicker boats and the police helicopter, which follows you with its searchlight. Another boat joins at 75 seconds.

Pay goes up with the map's bonus and your prestige stars. Your best Getaway and Delivery times and your Most Wanted count are kept for each map, and three missions go with them (lose the police, pull off all three jobs on one map, stay free on Most Wanted). Teleporting, opening the garage or changing craft calls a job off. Only you see the police: it's your job, not the lobby's (`src/police.js`).


## Money jobs

Three more ways to make money, on every map but the Gorge. They're under MONEY JOBS in the RACES panel (`Z`), which can also put you straight at a waiting passenger or the lost cargo. A pointer under the race pointer at the top of the screen shows the way to whichever is nearer (TAXI in yellow, CARGO in purple). On the Turquoise Coast the taxi and the cargo work in a 4WD as well, along the tracks (the panel is `K` there).

- **Taxi fares**: somebody waves you down from a TAXI stop (little pontoons with a yellow sign and a beam of light on the water; signs and benches beside the tracks in a 4WD). Stop right beside it to pick them up (on a sit-down ski they ride on the back), then follow the card at the top to the stop they want. The fare goes by distance; the tip by their star rating, and each passenger is after something different: a **tourist** loses a star for every big jump, a **thrill seeker** gives a bonus for big air but hates dawdling, and someone **in a hurry** takes stars off for being late. Wipe out (or roll the 4WD) and they've had enough: no fare. Teleporting, changing craft or starting a race or police job calls the fare off.
- **Lost cargo**: a ship has lost some of its deck cargo (on the coast, a truck has shed its load along the tracks). Ride or drive through the barrels ($120) and crates ($250) to pick them up, and look out for the odd gold case ($1,500). Clear the lot for a $500 salvage bonus; another spill turns up somewhere else a little later. The pieces show as purple dots on the mini map.
- **Ski hire**: open a hire shack on a map ($12,000) and it takes money while you ride, on any map: $120 a minute, up to $1,250 a minute with four upgrades ($30,000 to $320,000). Each map's shack is its own, so more shacks take more. The till holds 45 minutes of takings, then it's full until you COLLECT TAKINGS in the panel.

Pay (not the hire takings) goes up with the map's bonus and your prestige stars. Six missions go with them: the first fare, a five-star rating, 20 fares, 25 pieces of cargo, opening a shack and maxing one out (`src/taxi.js`, `src/salvage.js`, ski hire in `src/career.js`).

## Money, the garage and TRIM-X

Every trick pays cash (points turn into dollars, so big tricks and combos pay most), and so do buoy races (by medal), drag races, missions (one-off challenges with a reward each), police jobs, taxi fares, lost cargo, your ski hire shacks and spraying other riders online with your jet. Cash, skis, kits, missions and best race times are saved in the browser on that device.

You start on the Shenanigan 90 with $500. The garage lists every ski in price order: pick a locked one to look at it, then BUY it when you have the cash. Fourteen skis from the Shenanigan 90 (free) to the 600 hp tuned DUGITE ($120,000): Spark 2UP, Explorer Pro 170, BETTONG 170, the Freestyle, Race and Pro Freestyle stand-ups, BETTONG S 230, Wake Pro 230, GROUNDSWELL 325, GTX Limited 325, DUGITE 325, DUGITE 450 Turbo and the 600. Each has its own weight, thrust, grip, trim range and colourways.

TRIM-X kits are bought per sit-down ski. Stage 1 extends the trim range for a proper rooster tail, Stage 2 trims even further for a massive one (the Shenanigan has Stage 1 built in). A ski without a kit rides exactly as before.

## Levels, daily challenges, style and the leaderboards

- **Levels 1 to 50**: XP from every trick (worked out per trick, so combos do not skip the climb), races, missions and daily challenges. Each level pays cash, every five levels give a new title (Grom, Rookie, Wave Rat... Jet God) shown with your name online, and some style items unlock free. At 50 you can **prestige**: back to level 1 with a star (up to 10) and +10% cash for good per star.
- **Daily challenges**: three a day, the same for everyone, new at midnight Perth time, with a bonus for doing all three. Riding on days in a row builds a streak bonus (up to day 10). Some are riding time, which only counts while you are moving.
- **Party Lights and the monthly challenge**: five days in a row win the Party Lights wrap for good. A missed day starts the streak again, except that every player has one pause, once ever, covering one missed day. Each month has a challenge of three tasks for a free wrap that is only won that month. To add a month: a line in `MONTHS` (`src/daily.js`) and its wrap in `EARNED_WRAPS` (`src/cosmetics.js`), then deploy the server as well, which checks both (`server/src/save-rules.js`). The bulbs are `src/lights.js`: they go on jet skis and boats.
- **Style shop**: ski wraps (Hot Pink, Carbon, Neon Glow, Chrome, Solid Gold), jet stream colours, animated decals (Scanner, Liquid Chrome, Tide Line, Afterburn, Shift Lights: some react to the revs, the throttle or your speed), underglow (Ice, Toxic, Ultraviolet, Red Line, Chase), full rider kits (vest, tee, shorts, cap and gloves) and name tag colours. The admin also has their own wrap, Barsa Edition (black chrome and glowing gold). Everyone online sees them.
- **Ski mastery**: every ski levels from M1 to M10 the more you ride it (time on the water, trick points, races). Each level pays cash, every second level a mystery crate, and M10 unlocks that ski's own animated wrap (Toxic Flow, Pearl Shift, Glacier, Live Wire, Ember, Hazard Grid, Deep Caustic, Storm Cell, Champagne Shift, Manta Scan, Inferno, Cobalt Scan, Liquid Gold and more). PREVIEW shows it on your ski in the garage. The paint is a shader on the ski's panels (`src/paint.js`), and everyone online sees it move.
- **Trick book**: a page of six tricks for every map (the BOOK tab); each tick pays, a full page pays $6,000 and a crate.
- **Challenges**: ten hard ones (a rock-free Gorge Run, a 5-second barrel, 5 seconds of air, gold without a wipeout, 10 minutes without a wipeout, 100 km/h through the bridge slot, a double flip off a Gorge drop, gold on all six races, master three skis...), each with big cash and crates.
- **Elite crates and MYTHIC wraps**: Elite crates ($60,000, free when you master a ski and every 8th free crate) have no commons and far better odds: rare 40%, epic 35%, legendary 20%, MYTHIC 5% (a normal crate's MYTHIC chance is 0.2%). The MYTHIC wraps are the best in the game, with their own effects: Nebula (a starfield with shooting stars), Reactor Core and Solar Flare (surging plasma), Phantom (a sweep that reveals a glowing hex pattern).
- **Mystery crates**: a free one for every 15 minutes of riding, and from mastery levels, trick book pages, challenges, every fifth level and a full daily sweep; or buy one for $12,000. Inside: crate-only jet colours, decals, underglow, outfits, tags and wraps, from common to legendary (animated wraps: Quicksilver, Thunderhead, Magma Core, Lagoon Light, Neural). Duplicates turn into cash. Rules: `src/progress.js`.
- **The top of the shop**: the DUGITE 800 R (800 hp, $250,000), the TURBO RACE STANDUP (500 hp, about 120 km/h, $140,000, mastery wrap Arc Flash) and the DUGITE 1500 FANG (1500 hp, about 205 km/h, 0 to 200 in 4.5 s with launch control, $500,000, mastery wrap Molten Chrome). Their thrust and top speed are scaled from the 600 hp and the race stand-up the same way as the admin's skis. The 800 R, the 1500 FANG and the admin's 2000 HYPER also have a race setup (`rideStab`, `rideDamp` in `src/specs.js`): a ride plate and a braced rider settle the hull at very high speed instead of porpoising and rocking over chop (only on the water, so jumps off waves stay big). The trim is all yours: trim down (or use launch control, brake + gas) for a clean launch, or the nose kites up on a big-power hole shot.
- **The admin's own skis**: the DUGITE 2000 HYPER (2000 hp) and the HYPER STANDUP 1000 (1000 hp), only with the admin code. Both carry 3.57 hp per kg; thrust and top speed are scaled from the real-feeling 600 hp and race stand-up. They stay off the weekly leaderboards.
- **Weekly leaderboard**: the biggest single trick of the week and the fastest lap on each map's race, Monday to Sunday (Perth time). You need an account to be on it; the top 3 wear a crown over their name online.
- **MX leaderboards**: the fastest lap of the MX track on the Turquoise Coast, one board for the dirt bikes and one for the 4WDs, each this week (resets Monday) and all time. One entry per player, your best, with what you rode. A lap that counts goes on by itself when you're signed in, and a toast says where it put you; the lap card's TOP shows this week's fastest in your class (gold when it's yours). Garage, PROGRESS tab: MX lap, then Bikes or 4WD and This week or All time. Code: `src/boards.js`, `src/mxlaps.js`.
- **Cheats on the leaderboard**: the database rules only take scores the game can make (a single trick up to 500,000, a race lap between 14 s and 6 min, an MX lap of at least 40 s on a bike or 45 s in a 4WD and at most 10 min) and nothing from a banned account; an MX entry can only ever get faster. The game hides anything else too, and only posts an MX lap that really counted: every checkpoint in order, no cutting the infield, no teleports, never faster than the bike or 4WD can go, and none of the admin's fun modes (turbo, moon gravity). The fastest scripted laps are about a minute on the 450 and 72 s in the desert truck, so the floors leave room for good riding. A ban clears the all-time MX boards too; to take one all-time entry off without a ban, delete `boardsAll/<board>/<account id>` in the Firebase console. The admin can remove scores and ban accounts from the panel's BOARDS row, once their own account is listed in the database: Firebase console, Realtime Database, add `admins` > `<their account id>` = `true` (the panel shows the id). The database checks that list itself, so the admin code alone cannot remove or ban. The panel can also reset a cheater's save and kick for 10 minutes, a day or a week.

## Maps

Pick the map in the garage (the game reloads into it). Riders online only see others on the same map; the leaderboard shows who is where.

- **Palm Bay**: the original lagoon with kickers and slalom buoys. Bonus: air off the ramps pays double.
- **Thunder Reef**: a volcanic island with an outer reef. The surf comes in giant, fast sets of three. Bonus: wave tricks and barrels pay double.
- **Glass Lake**: a flat lake in a ring of forest hills, with a wave pool kicking out quick little rollers. Bonus: slides, wheelies and flat-water flips pay double.
- **Storm Coast**: cliffs and sea stacks, always rough, heavy surf that keeps coming, rain and lightning. Bonus: everything pays 1.5x.
- **The Gorge**: a glacial river deep in a layered schist canyon, with an old concrete arch bridge over the narrowest slot. No sea and no waves: the river steps down 12 m through nine drops and chutes, with ankle-deep rock gardens, gravel bars, boulders and a current that pulls hard over every lip. The race runs downstream from the top lake to the bottom one. Bonus: air pays 2x. (Its own land, water and physics surface: `src/gorge.js`; what you see: `src/gorgescene.js`.)
- **Breaker Beach**: a long white-sand surf beach with dunes, Norfolk pines, a lifeguard tower and the flags. Clean, steady sets stand up on the outer sandbar: made for wave jumping. Bonus: wave tricks pay 2x. (`src/beach.js`, `src/beachscene.js`.)
- **Harbour City** (`src/harbour.js`, `src/harbourscene.js`): a harbour town on a river mouth. Stone quays with real walls (bounce off them; hit one hard and you are off), the old town on an island between two canals, and seven stone bridges over the canals. The Limbo has only 2.3 m of headroom: aim for the middle of the arch, and a boat too tall for a bridge is pushed back. There is a marina inside a line of yellow no-wake buoys, a container terminal with a ship under the cranes, rock breakwaters with a lighthouse that sweeps the bay at night, three kickers, the ferry, tugs and ships coming and going, and a cruise ship and a cargo ship out at sea. Go over 5 knots in the marina and the Harbour Patrol comes after you (it stays moored while you're on a police job), light bar flashing: get caught and you are fined, lose them and you get a bonus. Spray lands on the bridges, quays and roofs and leaves them wet, and the people walking on the quays and bridges throw their arms up and run when you soak them (soaking them pays, a crowd pays double). The race is the Canal Sprint: up Canal A, across the top under Top Bridge, back down Canal B. Bonus: air off boat wakes pays double.

Each map has a buoy race: a loop of gates, started from a glowing race circle on the water near the spawn (a green RACE arrow at the top of the screen points to it). Stay in the circle for 10 seconds and you go to the start grid; anyone who is in the circle with you races you. Three, two, one, GO: cross the start line, take every gate in order and come back to the finish, following the green arrow over your ski. Live positions show during the race and a results board at the end. Medals pay by time (gold, silver and bronze times are on screen), and every mate you beat pays extra.

On the Turquoise Coast, the bikes and 4WDs have the **MX race**. Stop in the orange RACE box in the paddock beside the MX track. An orange MX RACE arrow at the top of the screen points to it, or pick MX RACE in the races panel (`K`). Anyone who stops in the box in the next 10 seconds races you: dirt bikes and 4WDs together, up to 12 riders. Alone, it's you against the clock. Everyone goes onto the grid behind the start gate and is held there for three, two, one, GO, then races three laps. A lap counts the same as on the lap timer: every checkpoint in order and no cutting the infield. A rollover or `R` that puts you back a little way along the track doesn't spoil the lap. The race card shows the race clock, your lap and your position live, and a results board comes up as you finish. Finishing pays, every rider you beat pays more and a win pays a bonus. Laps that count still go on the MX leaderboards. You're out if you leave the track for 20 seconds, get off, teleport or change vehicles. (`src/mxrace.js`.)

## Boats, wakes, wildlife and the mini map

- **Boat traffic** on every sea map: speedboats, cruisers, yachts under sail, fishing boats, a wakeboard boat towing a rider (Glass Lake), ferries, container ships, the harbour patrol, and the drivable-class boats (a 37 ft centre-console cat, a 50 ft luxury RIB, an offshore racer and a go-fast) running past at full chat. Each runs a loop (`src/routes.js`) laid out automatically round the islands, shallows, ramps, the race circle and the surf, and placed by the shared world clock, so everyone online sees the same boats in the same places. They ride the swell, light their windows and navigation lights at night, throw bow spray and leave white water. Hit one and you bounce off; hit one hard and it is a wipeout.
- **Real wakes** (`src/wakes.js`): the V of crests behind a moving boat, the bow wave, the trough along the hull and the prop wash, worked out the same way for the physics and in the water shader, so you can jump exactly what you see. A wake is left on the water where the boat went: each boat keeps a trail of where its bow has been, and each arm of the V is laid out from that path, so on a turn the wake curves away behind the boat (the inner arm bunches up and crosses) and the old part stays where it was made, spreading out and fading. Traffic boats' trails come from their routes, so everyone online sees the same wakes; boats driven by players leave theirs too (your own is drawn but does not push your own hull). Crests are a realistic steepness; the big ships leave long rolling swells, the fast boats a narrower, sharper V.
- **Wildlife** (`src/wildlife.js`): ride fast through deep water and a pod of dolphins finds you and leaps alongside (stay with them for a bonus); whales surface out at sea (a blow, the long back, a dive with the flukes up, sometimes a breach); gulls circle the fishing boats and scatter when you blast past; flying fish burst out ahead in the tropics; turtles pop up when you cruise slowly; geese fly over Glass Lake and hawks circle above the Gorge.
- **Drivable boats** (BOATS in the garage, `src/boatmodels.js`): the BLOWN JET BOAT (a classic 21 ft white jet boat with a red stripe and a supercharged big block on a jet drive, about 150 km/h, $95,000), the TWIN-HULL 37 (a 37 ft centre-console power cat with three V8 outboards, about 124 km/h, $160,000), the LONG LUNCH 50 (a 50 ft luxury RIB with twin V12 outboards, about 117 km/h, $260,000), the SCARPER 46 (bronze and champagne go-fast on surface drives, about 198 km/h, $420,000) and the OFFSHORE RACER (a twin-engine race boat in Jetski Rider factory colours, about 227 km/h, $650,000). You drive them standing at the console or sitting at the wheel. They grip and turn hard, lean a little into the turn and keep their speed through it. Boats have no TRIM-X: they have power trim like the real thing. Hold E (or Q) and the drive creeps up (or down), and the gauge reads 0 to 100% of the trim range, then the tilt. Trimmed in the bow stays down and the prop bites for a hard launch; trimmed out the bow lifts and the boat goes faster; push into the tilt and the prop climbs to the surface, vents, and the hull porpoises. The spray follows the prop: fully under it just churns, half out of the water it throws the most, clear of the water it throws nothing. Sitting still, only an outboard can lift its prop to the surface and blast a white column straight up; inboards (the cigarette and the racer) cannot, but every drive throws a rooster tail under way. The jet boat throws its jet like a jet ski: trim the nozzle up at speed and it leaves a huge fan of water standing behind it. The really fast ones cost millions: the LIGHTS OUT 43 (a gloss black 43 ft deep-V centre console with a red and white interior, red T-top legs under a black hardtop with radar, horns and tower speakers, and five black and red 450 hp outboards, about 240 km/h, $5.5 million), the DRAG JET (a metal-flake blue jet drag boat with a glass canopy and a blown hemi, about 270 km/h, $6.5 million), the TURBINE CAT (a 50 ft white and carbon race cat with twin turbines and a canopy, about 290 km/h, $9 million) and the UNLIMITED HYDROPLANE (a three-point hydro riding on its sponsons with a tail wing, about 330 km/h, $15 million). The CRUISE SHIP is $25 million. Online, everyone else sees your boat's spray as you see it: the rooster tail, the standing column and the jet boat's fan come from the same spray code, run on the power, trim and prop depth your game sends, and thinned out with distance and with how many riders are in the lobby so it doesn't lag. Flat out (over about 120 km/h) a craft outruns its own water, so the jet is left behind along the track: it is drawn as a ragged cloud of spray rising behind you rather than one rope, and a jet boat's stream leaves as fast as its fan of spray so the two hang behind together as one rooster tail. Press C until SIDE CAMERA to watch it side on.
- **Engines and props** (`src/boatmotors.js`, shapes in `src/boatgeo.js`): outboards have a lofted cowling with a brand-free decal (horsepower and engine type), a lower cowl, clamp brackets and a power-trim unit with rams that slide, a leg down to the anti-splash and cavitation plates, a gearcase with water intakes, a skeg and a trim-tab anode, and a proper propeller (twisted, raked blades round a hub with an exhaust bore). They tilt and trim with the boat's trim, as far up as the physics lifts the prop, and steer on their swivel. The cigarette, the racer, the turbine cat and the hydro run surface drives (ball and gimbal on the transom, trim and steering rams, a skeg and a cleaver prop half out of the water), with exhaust tips on the transom and an engine hatch on deck. Traffic cruisers have twin stern legs, the wakeboat an inboard on a shaft with a strut and rudder, and the cruise ship two azimuth pods. Props spin with the revs (counter-rotating on twins, backwards in reverse) and blur into a disc at speed, and the spray comes off each prop.
- **Mini map** (`src/minimap.js`): heading-up, drawn from the real terrain with hill shading, showing you, other riders, boats, wildlife, ramps, the wave zone and the race (the next gate glows). **J** or a tap cycles small, big and off.

## Accounts

SIGN UP in the garage with an email and a password and your progress (cash, skis, kits, missions, race times) saves to your account in the Firebase database; log in on any other device to carry on. Signing up moves what you have done so far into the new account. Without an account progress stays in that browser. Accounts use Firebase Authentication (Email/Password); the rules in `database.rules.json` let each player read and write only their own save.

## CrazyGames

`node tools/build-crazygames.mjs` (with esbuild on `NODE_PATH`) builds `dist/crazygames/` and `dist/crazygames.zip`, the file to upload in the CrazyGames Developer Portal. It is self-contained (three.js, Firebase and the fonts from `vendor/fonts` are inside, about 650 KB zipped); only the CrazyGames SDK loads from their site. `src/crazy.js` is the one place that talks to the SDK, and off CrazyGames it does nothing, so the Vercel and claude.ai versions are unchanged.

On CrazyGames:

- **Brand-free:** there are no real brand names anywhere, on the web or in the CrazyGames build: the maker on the hulls, the life jackets and the ski chip is KICKTIDE, and every craft, paint and part has a made-up or everyday name. Saves keep craft by id (`rxp`, `cigarette`...), so the ids never change. `src/brand.js` lists the names that must not come back, and both builds stop if they find one.
- **Ads:** a short break ad when you go back to the garage after a ride of a minute or more, and when a race's results board closes (at most one every 3 minutes). Rewarded ads only when the player chooses: **WATCH AD · DOUBLE IT** on the race results (or `Y`) pays the race money again, and **WATCH AD** next to your cash in the garage pays $1,500 plus $150 a level (once every 5 minutes). Money is only paid when the ad plays to the end. The game holds still and goes silent while an ad is on screen. Ad money is its own source in the save ("watching ads" in the admin's Check rider).
- **No logins of our own** (their rule for a first launch): the SIGN UP box is hidden and progress saves through their Data module (`src/storage.js` swaps localStorage for it), so it follows a CrazyGames account. Turn on **Progress Save** in the submission, or saves stay in that browser only. Online play works as normal, your CrazyGames username is your online name unless you pick one, and the weekly leaderboards can be looked at (posting a score still needs a Jetski Rider account).
- **Their settings:** sound off and chat off are obeyed; the in-game sound button cannot turn sound back on over theirs.
- The SDK tells them when you are riding (gameplay start and stop), when loading is done, and happy moments (a gold medal, winning a race).

Test it locally by serving the folder on `localhost` (the SDK runs in its local mode with fake ads).

## How it works

- `src/physics.js`: 6-DOF rigid body. The hull is sampled at 11 points for buoyancy, planing lift, drag and a tyre-like lateral grip that saturates and lets go (powerslides). Thrust acts at the steering nozzle along its steer and trim angles, and only while the intake grate is in the water.
- `src/waves.js`: Gerstner waves shared by the GPU ocean and the CPU physics, so the hull rides the waves you see.
- `src/water.js`: ocean shader plus a scrolling foam map. Hull wash and every spray droplet that lands stamp white water into it, which then ages into lace.
- `src/particles.js`, `src/effects.js`: jet stream, rooster tail, bow and slide spray, landing splashes. Every droplet that comes down, even one that has faded out in the air, leaves foam where it lands.
- Post effects (desktop): a light bloom on sun glints and backlit spray, a grade and a vignette, from three.js's own add-ons in `vendor/addons`. They switch off if the frame rate drops; `?bloom=0` turns them off.
- `src/jetski.js`, `src/rider.js`: lofted ski hulls and an IK-posed rider. `src/riderbody.js` sculpts the person in code (spray jacket, inflatable vest, boardshorts, cap, face) on a small skeleton, `src/riderkit.js` paints the cloth.
- `src/audio.js`: engine loops synthesised at start-up from three-cylinder (or two-stroke twin) firing pulses through fixed exhaust resonances, crossfaded by rpm and load. Wet-exhaust gurgle, intake roar, jet pump, supercharger whine, turbo spool and flutter, and a rev limiter when the pump runs dry.

- `src/multiplayer.js`: online lobbies over the claude.ai room capability, or `src/fireroom.js` (the same interface on a Firebase Realtime Database, SDK bundled in `vendor/firebase-db.js`) on other hosts; `src/fakeroom.js` stands in locally (`?mpfake=1` in two tabs).

`tools/` holds headless test helpers: `node tools/physics-test.mjs trixx`, `node tools/wave-test.mjs trixx`, `node tools/spin-test.mjs trixx airsteer`, `node tools/standup-test.mjs sfree` (stand-up flips, rolls, spins and the flat-water pop), `node tools/superman-test.mjs trixx` (sit-down Supermans), `node tools/launch-test.mjs rxp`, `node tools/mp-test.mjs <dir> [fake|fbemu]` (two players, over the stand-in room or the Firebase emulator), `node tools/pad-test.mjs <dir>` (simulated Xbox controller) and `node tools/audio-render.mjs <dir> rxp600` (renders a scripted ride to WAV).
