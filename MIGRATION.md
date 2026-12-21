# Moving Jetski Rider from Firebase to Cloudflare

Status: **live on Cloudflare since 16 December 2026, 21:59 Perth** (655 accounts, 653 saves and 811 scores copied, every one matching). Firebase is kept as it was for at least a month, so section 7 (going back) still works. Sections 1 to 5 are the audit and plan from before the build.
Checked 16 December 2026 on commit 76c3647 (live and preview are the same).

## The short version

- The game uses Firebase for five things: live lobbies, accounts, saves, leaderboards, and a few small lists (bans, reports, ideas, rider count).
- All of it can move. The game should look and play the same.
- Hosting stays on Vercel. Only the part behind the scenes moves.
- Expected cost: **US$5 to $20 a month**, and about $35 if every lobby is busy day and night.
- One thing cannot be perfect: riding happens in the player's browser, so a server can stop impossible cash but cannot prove every trick was real. See "Stopping cheats".

## 1. Where the game uses Firebase

### Database

| Firebase path | What it holds | Who can change it today | Code |
|---|---|---|---|
| `jetski/lobby` | Everyone online: name, which lobby they are in, last 3 chat lines, and the admin's signed messages (weather, banners, gifts, kicks, mutes, renames, helpers) | Anyone, no login | `src/fireroom.js`, `src/multiplayer.js` |
| `jetski/lobby-1` to `lobby-5` | Each rider's position, craft, tricks and race state | Anyone, no login | `src/fireroom.js`, `src/multiplayer.js` |
| `accounts/<id>` | The save (one piece of text, up to 20,000 characters), online name, time saved | Only that player | `src/accounts.js` |
| `boards/w<week>/<board>/<id>` | Weekly leaderboards: tricks, 7 buoy races, MX bikes, MX 4WDs | Only that player, within score limits | `src/boards.js` |
| `boardsAll/<board>/<id>` | All-time MX leaderboards (never reset) | Only that player | `src/boards.js` |
| `bans/<id>` | Accounts banned from the leaderboards | Admins | `src/boards.js` |
| `admins/<id>` | Which accounts are admins | Only you, in the Firebase console | `src/boards.js` |
| `reports/<day>/<id>` | Player reports | Anyone can add, nobody can read in the game | `src/main.js` |
| `ideas/<day>/<id>` | Ideas sent to you | Anyone can add, nobody can read in the game | `src/main.js` |
| `stats/players` | How many riders have ever played | Anyone can add 1 | `src/accounts.js` |
| `.info/connected`, `.info/serverTimeOffset` | Am I connected, and the server's clock | Built in | `src/fireroom.js` |

### Accounts (Firebase Authentication)

| What | Firebase call | Code |
|---|---|---|
| Sign up | `createUserWithEmailAndPassword` | `src/accounts.js` |
| Log in | `signInWithEmailAndPassword` | `src/accounts.js` |
| Log out | `signOut` | `src/accounts.js` |
| Forgot password | `sendPasswordResetEmail` (Firebase's email and Firebase's reset page) | `src/accounts.js` |
| Stay logged in | `onAuthStateChanged` (kept in the browser) | `src/accounts.js` |

Guests do not use Firebase accounts. A guest's save stays on their device, and they can still join lobbies. Signing up moves the guest save into the new account.

### Other files involved

- `src/fbapp.js`, `src/firebase-config.js`, `vendor/firebase-db.js`: start Firebase.
- `src/mxlaps.js`: posts MX laps and reads the MX boards.
- `src/main.js`: account box, leaderboard panel, reports, ideas, crown.
- `src/crazy.js`: CrazyGames has no email login. Saves go to CrazyGames, while lobbies and leaderboards still use Firebase.
- `tools/build-web.mjs`, `tools/build-crazygames.mjs`, `tools/build-single.mjs`: pack the game for each site.
- `tools/mp-test.mjs`: the two-player test, which can use a local Firebase.
- `database.rules.json`: the server rules.
- `src/sealed.js`: your admin panel. It is encrypted, so I cannot read it. I will keep the game functions it can call the same.

### How the lobbies behave now (to be matched)

- Lobbies 1 and 2 hold 32 riders, Lobbies 3 to 5 hold 8, plus one room for everyone online.
- Each rider sends up to 12 updates a second, fewer when a lobby is full, and 2 a second in the menu.
- Each update is at most 1,100 characters.
- A rider who goes quiet disappears after 8 seconds (45 seconds in the everyone room).

## 2. What I found along the way

1. **The database still answers today**, so the backup can be taken now.
2. **The MX rules look published already.** The all-time bike board has 2 entries.
3. **Cash is not protected today.** Firebase accepts any save, so anyone who edits theirs can give themselves any amount.
4. **Lobby limits are only checked in the browser.** Firebase itself lets any number in, and lets anyone overwrite another rider's spot.
5. **Players can choose which week a score goes in.** There is already an entry in next week's trick board (`w2973`; this week is `w2972`).
6. **Dead riders pile up.** When I looked, the everyone room had 82 entries but only 30 live riders.
7. **Any CrazyGames copy you already uploaded will stay on Firebase** until you upload a new zip. Until then those players would be in separate lobbies, so Firebase must stay on.
8. **`build-crazygames.mjs` will not run on this Windows PC as written** (folder paths, and it needs a `zip` program). I will fix that and build into a new folder, not over your existing one.

## 3. What I would build

One Cloudflare Worker at `jetski-api.<your-subdomain>.workers.dev`.

| Now | New home |
|---|---|
| Lobbies | One Durable Object per room, over WebSockets. Same limits and same send rate, with the limits checked by the server |
| Accounts, saves, leaderboards, bans, admins, reports, ideas, rider count | D1 database |
| Password reset email | Resend, from deadrisegame.com |
| Reset page | A small page on the Worker's address |

You can read reports and ideas in the Cloudflare dashboard, like you do in the Firebase console now.

### Accounts

- Every player keeps the same account id, email and password.
- The first login checks the old Firebase password hash, then saves a new one in our own format.
- **Players stay logged in through the switch (my suggestion).** The game swaps their old Firebase login for a new one quietly. Without this, everyone would be logged out and see their guest save until they logged in again.
- Reset links last 1 hour and work once. Using one logs out every other device.
- Too many wrong passwords on one email locks it for a short time. Limits per internet address are looser, because a whole school can share one address.

### Stopping cheats

The server would run the game's own save rules (I checked that `src/career.js` runs outside the browser) and compare each save with the last one:

- Cash can only go up by what was earned, and down by what was spent.
- Earnings have a ceiling based on real time passed and real pay rates.
- A new craft, kit or style item must have been paid for.
- One-off rewards (missions, challenges, trick book) pay once.
- Admin gifts must carry your real admin signature.
- **Your admin account skips the cash and craft limits.**
- Guest progress moved into a new account gets the same ceiling, based on time ridden.
- Leaderboards: login needed, the server picks the week, scores must be possible, only a better score counts, and banned accounts are refused.

What it cannot do: tell a real $5,000 of tricks from a well-faked $5,000 over the same playing time. Saves that look odd are flagged for you to check.

Old saves are imported as they are, even big ones, so nobody loses anything.

### If the server is down

The game still loads from Vercel. Solo riding works, and progress is kept on the device and uploaded when the server is back.

### Rolling back

- One setting picks Firebase or Cloudflare, so going back is a one-line change and a push.
- A script copies saves and new accounts made on Cloudflare back into Firebase. I will pick a password format that Firebase can import.

## 4. Cost

| Item | Monthly (US$) |
|---|---|
| Workers Paid plan (you already have it) | $5 |
| Lobbies running | $0 to $13, up to $25 if all six rooms never go quiet |
| Lobby messages | $0 to $3 |
| Accounts, saves, leaderboards | $0 (well inside the plan) |
| Resend | $0 (free plan: 3,000 emails a month, 100 a day) |
| Vercel | No change. Backend calls go straight to Cloudflare |

These are estimates from one look, with about 30 riders online on a weekday morning. I will suggest a billing alert so there are no surprises.

## 5. Risks

| Risk | Plan |
|---|---|
| **School blocks `workers.dev`** | Put up the test page first, before the rest is built. If it is blocked we choose another address early |
| Firebase stops answering before the backup | Take the backup now |
| Saves made during the switch get missed | Export again just after the switch and bring in anything newer |
| Reset emails go to spam | Set up SPF, DKIM and DMARC on deadrisegame.com. I found no email records on it yet |
| The admin panel uses something I cannot see | You try it with your code on the preview site before the switch |

## 6. Switching over

Pick a quiet time, such as early morning before school. It takes about 15 minutes, and the game stays up the whole time.

1. **Fresh copy.** Export Firebase again (`node backup.mjs` in the backup folder), then in `server/`:
   `node tools/import.mjs <that folder> --fresh --admin <your email>`
   `--fresh` clears out everything from testing first. Every line must say SAME or MATCH.
2. **Publish.** Merge `claude/cloudflare-backend` into the preview branch, then into the public branch. Vercel and GitHub Pages update in a minute or two.
3. **Check the live site**, on jetski-rider.com as well as jetskirider.vercel.app and GitHub Pages. Still logged in, cash and craft right, two tabs in one lobby, a trick on the leaderboard. Then bring `privacy.html` up to date: the "We are moving servers" part and the list of companies.
   (A new web address has to be in `SITES` in `server/src/index.js`, and the server deployed, before the game is opened there. jetski-rider.com has been since 2026-12-16.)
4. **Catch up.** Anyone with the old page still open keeps saving to Firebase until they refresh. Export and import again after an hour, and again that night, this time **without** `--fresh`: a save only goes in if it is newer, a score only if it is better.
   Found the morning after: a player who went on riding on the old page and then refreshed got the copy from the switch, and the catch-up skipped them because their save here was newer. 23 players left something behind this way on the first night (about $801,000 earned; their old saves are still on Firebase and in the backups). Since 17 December, 07:13, the server fetches a player's own latest Firebase save as they move over. (Not for somebody who types their password on the new page: there is no Firebase login to fetch it with. give-back.mjs finds those.) What was left behind was given back as cash on 17 December, counted as a gift in the save (src.g), with `give-back.mjs` in the backup folder; who got what is in given.json there.
5. **Watch it for a few days.** Look at `flags` (server/README.md) for honest players being cut short. Leave the Firebase project alone for at least a month.

What players notice: nothing, if all goes well. For a little while, riders on the old page and the new page cannot see each other online.

## 7. Going back to Firebase

When: log in, saves or lobbies are broken for players and it cannot be fixed within about 15 minutes.

1. In `src/backend.js` change `'cloudflare'` to `'firebase'` and publish. Players are back on Firebase in a minute or two, most of them still logged in.
2. Export Firebase again, then bring back what was made on Cloudflare. In `server/`:
   `node tools/to-firebase.mjs <that folder> <a new folder outside the repo>`
   It prints two commands that put in the new accounts, changed passwords, newer saves and better scores.
3. Nothing on Cloudflare is deleted, so it can be fixed and switched to again.

This only works while Firebase still answers. If Firebase has stopped for good, the way back is Cloudflare's own history instead: D1 can go back to any minute in the last 30 days (`npx wrangler d1 time-travel restore jetski --timestamp <time>`), and `npx wrangler rollback` puts back the last version of the server.

Rehearsed on the preview on 2026-12-16: one account was copied back into Firebase and logged in there, and a real Firebase login was then swapped for one of ours with nothing typed. The full-size copy back has not been run.

## 8. Test results (16 December 2026)

| Test | Result |
|---|---|
| Counts match: 595 accounts, 593 saves, 735 scores | Pass, row by row |
| Old account logs in with its old password | Pass (real account) |
| Still logged in after the switch, cash and craft right | Pass (real account, Chrome) |
| Going back to Firebase with a password made here | Pass (one account) |
| Reset email arrives, link works | Pass on a personal address |
| Reset email at a school address | **Fail**: delivered to the school's mail system, never seen in the inbox. Since then: a DMARC record, backup emails, and reset links from the admin panel (server/README.md) |
| Backup email and the admin's reset link | Pass on a test copy with a made-up admin code |
| Sign up, cash and craft kept after refresh, cheated cash removed | Pass |
| Leaderboard submit and display | Pass |
| Two tabs in one lobby, chat, full lobby refused | Pass |
| Full lobby: 32 pretend riders for 20 s | Pass: all 85,312 updates arrived, about 75 ms there and back |
| Guest play, and playing on with the server down | Pass |
| CrazyGames build | Pass |
| Phone | Pass, at phone size and on the owner's phone |
| Admin panel and a signed gift | Pass (the owner tried it; a gift to a guest, not to an account) |
| School laptop test page | Pass (the owner tried it) |
