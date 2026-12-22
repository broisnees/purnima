import { HttpError } from './http'
import { first, type Query, query, type Sql } from './sql'

/** The latest global revision, for stamping rows inside a batch that starts with `bump`. */
export const REV = "(SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'rev')"

/**
 * Takes the next global revision and records it as the source's latest. Goes first in every write
 * batch; the rows the write touches are stamped with REV.
 *
 * `when` is what the write assumes about the data (the event still exists, nobody edited the
 * calendar since it was read). When it does not hold, the revision becomes NULL, the NOT NULL rule
 * fails and the whole batch rolls back: `commit` sees that and tries again from a fresh read.
 */
export function bump(source: string, when?: Query): Query[] {
  return [
    when === undefined
      ? query("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'")
      : query(`UPDATE meta SET value = CASE WHEN ${when.sql} THEN CAST(value AS INTEGER) + 1 END WHERE key = 'rev'`, ...when.params),
    query(`INSERT INTO source_rev (source, rev) VALUES (?, ${REV}) ON CONFLICT (source) DO UPDATE SET rev = excluded.rev`, source),
  ]
}

const isStale = (e: unknown) => e instanceof Error && /NOT NULL constraint failed: (meta\.value|invites\.created)/.test(e.message)

/**
 * Runs a read-then-write until its assumption holds. `attempt` reads, throws an HttpError when the
 * request makes no sense any more, and sends one batch.
 */
export async function commit<T>(attempt: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt()
    } catch (e) {
      if (!isStale(e)) throw e
      if (i >= 5) throw new HttpError(409, 'someone else is changing this calendar right now; try again')
    }
  }
}

export async function getMeta(db: Sql, key: string): Promise<string | null> {
  return (await first<{ value: string }>(db, 'SELECT value FROM meta WHERE key = ?', key))?.value ?? null
}

export const setMeta = (key: string, value: string): Query =>
  query('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, value)
