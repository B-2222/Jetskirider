-- Jetski Rider: accounts, saves, leaderboards and the small lists.
-- All times are milliseconds since 1970.

CREATE TABLE users (
  uid TEXT PRIMARY KEY,            -- the same id the player had on Firebase
  email TEXT NOT NULL UNIQUE,      -- lower case
  algo TEXT,                       -- 'fb' Firebase's scrypt, 's1' ours, NULL none yet
  hash TEXT,
  salt TEXT,
  made INTEGER NOT NULL,
  seen INTEGER,
  fb_off INTEGER NOT NULL DEFAULT 0 -- 1: an old Firebase login may no longer be swapped (password was reset)
) WITHOUT ROWID;

CREATE TABLE sessions (            -- logged-in devices (the token itself is never stored)
  th TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  made INTEGER NOT NULL,
  seen INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_uid ON sessions (uid);

CREATE TABLE resets (              -- password reset links: 1 hour, once
  th TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  exp INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE saves (
  uid TEXT PRIMARY KEY,
  c TEXT NOT NULL,                 -- the save, as the game packs it
  n TEXT NOT NULL DEFAULT '',      -- online name
  t INTEGER NOT NULL,              -- when it was last saved
  rev INTEGER NOT NULL DEFAULT 1,
  w TEXT NOT NULL DEFAULT '',      -- which page wrote it last
  m TEXT NOT NULL DEFAULT '{}'     -- the money checks' notes (src/save-rules.js)
) WITHOUT ROWID;

CREATE TABLE scores (
  span INTEGER NOT NULL,           -- the week number (Monday to Sunday, Perth); 0 = all time
  board TEXT NOT NULL,
  uid TEXT NOT NULL,
  n TEXT NOT NULL,
  v REAL NOT NULL,
  k TEXT NOT NULL DEFAULT '',      -- MX: what it was ridden on
  t INTEGER NOT NULL,
  PRIMARY KEY (span, board, uid)
) WITHOUT ROWID;
CREATE INDEX scores_top ON scores (span, board, v);

CREATE TABLE bans (uid TEXT PRIMARY KEY, n TEXT NOT NULL, t INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE admins (uid TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TABLE reports (id TEXT PRIMARY KEY, who TEXT NOT NULL, why TEXT NOT NULL, by_name TEXT NOT NULL, t INTEGER NOT NULL);
CREATE TABLE ideas (id TEXT PRIMARY KEY, idea TEXT NOT NULL, by_name TEXT NOT NULL, t INTEGER NOT NULL);
CREATE TABLE stats (k TEXT PRIMARY KEY, v INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE gifts (i TEXT PRIMARY KEY, uid TEXT NOT NULL, a INTEGER NOT NULL, t INTEGER NOT NULL) WITHOUT ROWID;

-- saves that asked for more than the rules allow, for the admin to look at
CREATE TABLE flags (uid TEXT NOT NULL, day INTEGER NOT NULL, why TEXT NOT NULL, note TEXT NOT NULL, times INTEGER NOT NULL DEFAULT 1, t INTEGER NOT NULL, PRIMARY KEY (uid, day, why)) WITHOUT ROWID;

-- how often (log in tries, sign ups, reset emails)
CREATE TABLE throttle (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;

-- saves the admin reset, as they were
CREATE TABLE wiped (uid TEXT NOT NULL, t INTEGER NOT NULL, c TEXT NOT NULL, PRIMARY KEY (uid, t)) WITHOUT ROWID;
