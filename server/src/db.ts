import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Sql } from './sql'
import { bunSql } from './sql-bun'
import { initSchema } from './schema'

export { bump, getMeta, setMeta } from './schema'

/** bun:sqlite for local runs and tests. On Cloudflare the Durable Object's SQLite takes its place. */
export function openDb(path: string): Sql {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true, strict: true })
  // A Durable Object's SQLite always enforces foreign keys; bun:sqlite needs it turned on.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;')
  const sql = bunSql(db)
  initSchema(sql)
  return sql
}
