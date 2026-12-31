# The online backend (Cloudflare)

What Firebase used to do: lobbies, accounts, saves, leaderboards, reports and ideas. The game picks it in `src/backend.js`.

- Address: `https://jetski-api.jetskirider.workers.dev` (open it on a network to test whether the game gets through there)
- `src/room.js`: one lobby = one Durable Object. `src/auth.js`, `src/passwords.js`, `src/mail.js`: accounts. `src/saves.js`, `src/save-rules.js`: saves and the checks on them. `src/boards.js`: leaderboards.
- The database is D1, `jetski`. Tables: `migrations/`.

## Changing the game? Deploy this too

The save checks use the game's own files (`src/career.js`, `specs.js`, `cosmetics.js`, `missions.js`, `progress.js`, `levels.js`, `daily.js`). After adding a craft, changing a price or changing what something pays, run this **before** the new game goes live:

```
cd server
npm install
npm test
npx wrangler deploy
```

A craft the server has not heard of is kept, and noted in `flags`. The two schools' pay and the crate rules are copied at the top of `src/save-rules.js`.

## Looking at things

Cloudflare dashboard > Storage & databases > D1 > `jetski` > Console:

- Reports: `SELECT datetime(t/1000,'unixepoch','+8 hours') AS time, by_name, who, why FROM reports ORDER BY t DESC LIMIT 50`
- Ideas: `SELECT datetime(t/1000,'unixepoch','+8 hours') AS time, by_name, idea FROM ideas ORDER BY t DESC LIMIT 50`
- Saves that asked for more than the rules allow: `SELECT s.n AS name, f.why, f.note, f.times FROM flags f LEFT JOIN saves s ON s.uid = f.uid ORDER BY f.t DESC LIMIT 50`
- Who was given a reset link by hand: `SELECT datetime(h.t/1000,'unixepoch','+8 hours') AS time, u.email FROM helped h JOIN users u ON u.uid = h.uid ORDER BY h.t DESC LIMIT 50`
- Make an account an admin: `INSERT INTO admins (uid) SELECT uid FROM users WHERE email = '...'`

## Where new players stop (totals only)

The game counts a new player's first steps (`src/steps.js`: the game loaded, PLAY pressed, on the water, Trick School and each lesson, first craft bought, first lobby, account made, came back) and posts them to `/step` (`src/steps.js` here), which adds one to a total in the table `steps` for the day that device first played, phone or computer, and step. Nothing else is read or kept: no name, account, address or device. A device that had played before this went in is never counted, each step counts once a device, and a device stops after 30 days. The privacy page says so.

- Reading them: `node tools/steps.mjs` (the last 14 days; `--days 30`, `--local`). It only reads.
- Needs migration `0005_steps.sql` before the deploy. An older server answers "Not found" and the game simply keeps the steps for later, so the order of going live does not matter much: database, server, game.
- Not counted on this computer, a branch's test link or inside claude.ai (`countSteps` in the game's `src/main.js`), unless the page is opened with `?api=local`.
- Tests: `node --test test/steps.test.mjs` (the second half needs the local server).

## Crowd tests

`test/crowd.mjs` plays a crowd of pretend players (everyone in the room all players share, the first 88 in the five lobbies, sending as often as the game does) and `test/crowd-saves.mjs` saves at crowd speed. Both refuse the live server: run them against `npx wrangler dev` on this computer (good to about 300 players; past that the local dev server itself gives up) or a separate test deployment with its own empty database, deleted afterwards. What the 30 December 2026 runs found is in the comment at the top of `test/crowd.mjs`.

## Cheat watch (log only)

`src/watch.js` writes notes about odd saves, scores and lobbies into `flags`. It never changes or refuses anything: what is enforced is in `src/save-rules.js` and `src/boards.js`, as before. Admin accounts are never noted. The admin reads the list, and bans, unbans or takes items off, under the admin panel in the game (CHEAT WATCH; `src/desk.js`). What an admin did is kept in `acts` for a year, notes for 120 days.

- Off switch: the WATCH button there, or `npx wrangler d1 execute jetski --remote --command "INSERT OR REPLACE INTO settings VALUES ('watch','off')"`. Up to 20 seconds. Back on: the same with `'on'`.
- Needs migration `0004_watch.sql` before the deploy. Going back to an older server is safe with it in place.
- Tests: `node --test test/watch.test.mjs`, and the last five in `test/api.test.mjs`.

## When a reset email does not arrive

Schools often block our emails. Three ways round it:

- Players with a school email are asked in the garage for a backup email (`src/backupbox.js`; the ONLINE tab has a row for it too). It takes their password, and counts once they open the link sent to it. Reset links then go to both.
- PASSWORDS, under the admin panel (`src/admin-reset.js`): find the player, get a link that works once for 1 hour, and give it to them. It needs the admin's account and the admin code. Nobody sees the new password, and their old backup email is taken off.
- The domain has SPF, DKIM and DMARC records. A school can also allow `deadrisegame.com` in its filter.

Emails are capped at 95 a day (Resend's free plan stops at 100), and at most 50 of those are backup confirmations.

## Testing here

```
npx wrangler d1 migrations apply jetski --local
npx wrangler dev --port 8787
npm test                          (the save checks)
node --test test/api.test.mjs     (accounts, saves, leaderboards)
node test/room-live.mjs http://127.0.0.1:8787
```

`.dev.vars` needs the made-up hash settings from Firebase's own example (see `test/api.test.mjs`) and `DEV="1"`, which prints reset links instead of emailing them, and `FB_CERTS="http://127.0.0.1:9199/certs"` with `FB_DB="http://127.0.0.1:9199"` for the tests' stand-in Firebase. Then open the game from this computer with `?api=local`, or `?api=down` to see it with no server.

## Secrets

Set with `npx wrangler secret put <name>`, never in a file: `FB_SIGNER_KEY`, `FB_SALT_SEPARATOR`, `FB_ROUNDS`, `FB_MEM_COST` (Firebase's hash settings, for passwords from before the move) and `RESEND_KEY` (emails).

## Moving data

`tools/import.mjs` takes a Firebase backup into D1, `tools/to-firebase.mjs` goes the other way. Backups hold players' emails and password hashes: never in this repo.
