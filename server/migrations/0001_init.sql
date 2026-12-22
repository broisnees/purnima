-- Every table, as src/db.ts and src/accounts.ts make them for a local file.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE orgs (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  color TEXT NOT NULL,
  about TEXT,
  website TEXT,
  public INTEGER NOT NULL DEFAULT 0,
  logo_png BLOB,
  logo_hash TEXT,
  join_code TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  week TEXT,
  visibility TEXT NOT NULL DEFAULT 'code',
  review TEXT,
  public_reason TEXT,
  review_note TEXT
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  title_ne TEXT,
  start_day INTEGER NOT NULL,
  end_day INTEGER NOT NULL,
  holiday INTEGER NOT NULL,
  icon TEXT,
  color TEXT,
  note TEXT,
  repeat_rule TEXT NOT NULL,
  hides TEXT,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX events_source_rev ON events (source, rev);
CREATE INDEX events_source_start ON events (source, start_day);

CREATE TABLE bs_years (year INTEGER PRIMARY KEY, months TEXT NOT NULL, rev INTEGER NOT NULL);
CREATE TABLE tithis (day INTEGER PRIMARY KEY, tithi INTEGER NOT NULL, rev INTEGER NOT NULL);
CREATE TABLE source_rev (source TEXT PRIMARY KEY, rev INTEGER NOT NULL);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  picture TEXT,
  created INTEGER NOT NULL
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE members (
  slug TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor')),
  added INTEGER NOT NULL,
  PRIMARY KEY (slug, user_id)
);
CREATE INDEX members_user ON members (user_id);
CREATE TABLE invites (
  id INTEGER PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('follow', 'editor')),
  label TEXT,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER
);
CREATE INDEX invites_slug ON invites (slug);
CREATE TABLE follow_keys (
  hash TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX follow_keys_slug ON follow_keys (slug);
CREATE TABLE api_keys (
  id INTEGER PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  created INTEGER NOT NULL,
  last_used INTEGER
);
CREATE INDEX api_keys_slug ON api_keys (slug);
CREATE TABLE signins (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  next TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE auth_fails (
  who TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  expires INTEGER NOT NULL
);

INSERT INTO meta (key, value) VALUES ('rev', '0');
