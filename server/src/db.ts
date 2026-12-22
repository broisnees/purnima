import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { ACCOUNTS_SCHEMA } from './accounts'
import type { Sql } from './sql'
import { bunSql } from './sql-bun'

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

/**
 * Creates or upgrades a local database file. Runs on every start; each step is idempotent. D1 gets
 * the same tables from migrations/ (`wrangler d1 migrations apply`): a change here needs one there,
 * and test/d1.test.ts fails when the two differ.
 */
export function initSchema(db: Database): void {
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
  db.exec(ACCOUNTS_SCHEMA)
  db.exec("INSERT OR IGNORE INTO meta (key, value) VALUES ('rev', '0')")
}

/** bun:sqlite for local runs and tests. On Cloudflare D1 takes its place. */
export function openDb(path: string): Sql {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true, strict: true })
  // D1 always enforces foreign keys; bun:sqlite needs it turned on.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;')
  initSchema(db)
  return bunSql(db)
}
