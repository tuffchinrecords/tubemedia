-- Tube Media email accounts + Love data (Cloudflare D1).
-- Optional: the site creates all of these tables on first use (see d1/README.md).

CREATE TABLE IF NOT EXISTS users (
  email   TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  salt    TEXT NOT NULL,
  hash    TEXT NOT NULL,
  created INTEGER NOT NULL,
  love    TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  exp        INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_email ON sessions (email);

CREATE TABLE IF NOT EXISTS attempts (
  k     TEXT PRIMARY KEY,
  n     INTEGER NOT NULL,
  start INTEGER NOT NULL
);

-- Love: real likes, passes, blocks and a chat between accounts. The pages create
-- these tables on first use too, so a database made before them still works.
CREATE TABLE IF NOT EXISTS love_likes (
  a  TEXT NOT NULL,
  b  TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);

CREATE TABLE IF NOT EXISTS love_passes (
  a  TEXT NOT NULL,
  b  TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);

CREATE TABLE IF NOT EXISTS love_blocks (
  a  TEXT NOT NULL,
  b  TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);

CREATE TABLE IF NOT EXISTS love_messages (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  a    TEXT NOT NULL,
  b    TEXT NOT NULL,
  text TEXT NOT NULL,
  at   INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS love_messages_to ON love_messages (b, seen);
CREATE INDEX IF NOT EXISTS love_messages_from ON love_messages (a, at);
