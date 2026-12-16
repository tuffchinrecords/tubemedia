-- Tube Media email accounts + Love data (Cloudflare D1).
-- Run this once in the D1 database's console (see d1/README.md).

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
