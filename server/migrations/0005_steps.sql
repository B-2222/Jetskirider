-- Where new players stop: totals of the first steps (src/steps.js), and
-- nothing else. One row for each day a device first played, phone or
-- computer, and step. No names, accounts, addresses or devices.
CREATE TABLE steps (
  day INTEGER NOT NULL,            -- the Perth day a device first played (days since 1970)
  kind TEXT NOT NULL,              -- 'm' phone or tablet, 'd' computer
  step TEXT NOT NULL,              -- 'load', 'ride', 'school', 'l1'... (src/steps.js)
  n INTEGER NOT NULL,              -- how many devices from that day got this far
  PRIMARY KEY (day, kind, step)
) WITHOUT ROWID;
