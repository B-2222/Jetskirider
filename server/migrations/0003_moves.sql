-- Moving a login from one web address of the game to another: good once, for
-- 5 minutes (src/auth.js, moveCode).
CREATE TABLE moves (
  th TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  exp INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX moves_uid ON moves (uid);
