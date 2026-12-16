-- Only the 1,000 best completed runs are kept. Insertion order breaks exact ties.
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  run TEXT NOT NULL UNIQUE,
  wave INTEGER NOT NULL CHECK (wave > 0),
  kills INTEGER NOT NULL CHECK (kills >= 0),
  seconds INTEGER NOT NULL CHECK (seconds >= 0),
  host TEXT NOT NULL,
  players INTEGER NOT NULL CHECK (players > 0),
  roster TEXT NOT NULL CHECK (json_array_length(roster) = players),
  finished INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS games_rank ON games(wave DESC, kills DESC, id ASC);

-- A database-specific signing key for offline-capable solo play. Starting
-- a run needs no row of its own. Applying this migration again keeps the key.
CREATE TABLE IF NOT EXISTS signing_key (id INTEGER PRIMARY KEY CHECK (id = 1), value BLOB NOT NULL) STRICT;
INSERT OR IGNORE INTO signing_key VALUES (1, randomblob(32));
