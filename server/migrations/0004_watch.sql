-- Anti-cheat: the list the admin looks through, and what the admin did.
ALTER TABLE flags ADD COLUMN ok INTEGER NOT NULL DEFAULT 0; -- 1: the admin looked, and it is fine

CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID; -- 'watch': 'off' stops the notes

CREATE TABLE acts (                -- bans, unbans and items taken off (or put back) by an admin
  id TEXT PRIMARY KEY,
  t INTEGER NOT NULL,
  by_uid TEXT NOT NULL,
  uid TEXT NOT NULL,
  act TEXT NOT NULL,               -- ban, unban, take, back
  what TEXT NOT NULL DEFAULT '',   -- the item's name
  undo TEXT                        -- what to put back (gone once it has been)
) WITHOUT ROWID;
CREATE INDEX acts_t ON acts (t);
