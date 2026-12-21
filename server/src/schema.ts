import type { Sql } from './sql'

// `start`, `end` and `repeat` are SQL keywords, so their columns are start_day, end_day and repeat_rule.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS orgs (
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
  deleted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS events (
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
CREATE INDEX IF NOT EXISTS events_source_rev ON events (source, rev);
CREATE INDEX IF NOT EXISTS events_source_start ON events (source, start_day);

CREATE TABLE IF NOT EXISTS bs_years (year INTEGER PRIMARY KEY, months TEXT NOT NULL, rev INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tithis (day INTEGER PRIMARY KEY, tithi INTEGER NOT NULL, rev INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS source_rev (source TEXT PRIMARY KEY, rev INTEGER NOT NULL);
DROP TABLE IF EXISTS app_builds;
`

/** Creates or upgrades the tables. Runs on every start; each step is idempotent. */
export function initSchema(db: Sql): void {
  db.exec(SCHEMA)
  // Added after the first release: weekly rhythm per org, JSON {start, weekend}.
  const cols = (db.query('PRAGMA table_info(orgs)').all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('week')) db.exec('ALTER TABLE orgs ADD COLUMN week TEXT')
  // Added with accounts: public (directory), code (join code only) or invite (one-time links only).
  if (!cols.includes('visibility')) {
    db.exec("ALTER TABLE orgs ADD COLUMN visibility TEXT NOT NULL DEFAULT 'code'")
    db.exec("UPDATE orgs SET visibility = 'public' WHERE public = 1")
  }
  // Added with public-calendar review: a listing needs the operator's approval and a reason.
  // review is NULL (not asking), pending, approved or rejected; `public` is 1 only when approved.
  if (!cols.includes('review')) {
    db.exec('ALTER TABLE orgs ADD COLUMN review TEXT')
    db.exec('ALTER TABLE orgs ADD COLUMN public_reason TEXT')
    db.exec('ALTER TABLE orgs ADD COLUMN review_note TEXT')
    db.exec("UPDATE orgs SET review = 'approved' WHERE visibility = 'public'")
  }
  db.query("INSERT OR IGNORE INTO meta (key, value) VALUES ('rev', '0')").run()
}

/**
 * Takes the next global revision and records it as the source's latest. Call it once inside each
 * write transaction and stamp every row the write touches with the result.
 */
export function bump(db: Sql, source: string): number {
  const row = db.query("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev' RETURNING value").get() as { value: string }
  const rev = Number(row.value)
  db.query('INSERT INTO source_rev (source, rev) VALUES (?, ?) ON CONFLICT (source) DO UPDATE SET rev = excluded.rev').run(source, rev)
  return rev
}

export function getMeta(db: Sql, key: string): string | null {
  return (db.query('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | null)?.value ?? null
}

export function setMeta(db: Sql, key: string, value: string): void {
  db.query('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value)
}
