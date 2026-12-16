-- A second email a password reset can go to (schools block ours), and the
-- reset links the admin makes by hand.
ALTER TABLE users ADD COLUMN backup TEXT; -- confirmed by its owner, lower case
ALTER TABLE resets ADD COLUMN adm INTEGER NOT NULL DEFAULT 0; -- 1: made by the admin

CREATE TABLE backups (             -- backup emails still to be confirmed
  th TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  email TEXT NOT NULL,
  exp INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX backups_uid ON backups (uid);

CREATE TABLE helped (              -- which admin made a reset link for whom
  t INTEGER NOT NULL,
  by_uid TEXT NOT NULL,
  uid TEXT NOT NULL
);
