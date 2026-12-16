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
- Make an account an admin: `INSERT INTO admins (uid) SELECT uid FROM users WHERE email = '...'`

## Testing here

```
npx wrangler d1 migrations apply jetski --local
npx wrangler dev --port 8787
npm test                          (the save checks)
node --test test/api.test.mjs     (accounts, saves, leaderboards)
node test/room-live.mjs http://127.0.0.1:8787
```

`.dev.vars` needs the made-up hash settings from Firebase's own example (see `test/api.test.mjs`) and `DEV="1"`, which prints reset links instead of emailing them. Then open the game from this computer with `?api=local`, or `?api=down` to see it with no server.

## Secrets

Set with `npx wrangler secret put <name>`, never in a file: `FB_SIGNER_KEY`, `FB_SALT_SEPARATOR`, `FB_ROUNDS`, `FB_MEM_COST` (Firebase's hash settings, for passwords from before the move) and `RESEND_KEY` (emails).

## Moving data

`tools/import.mjs` takes a Firebase backup into D1, `tools/to-firebase.mjs` goes the other way. Backups hold players' emails and password hashes: never in this repo.
