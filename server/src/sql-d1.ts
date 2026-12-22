import type { Sql, SqlValue } from './sql'

/** The parts of a D1 binding this adapter needs. */
export interface D1 {
  prepare(sql: string): { bind(...values: unknown[]): unknown }
  batch(statements: never[]): Promise<{ results?: unknown[]; meta: { changes?: number } }[]>
}

const bind = (v: SqlValue) => (typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null))

/** D1 returns a BLOB as a plain array of bytes; bun:sqlite as a Uint8Array. Nothing else comes back as an array. */
function row(r: Record<string, unknown>): Record<string, unknown> {
  for (const k in r) if (Array.isArray(r[k])) r[k] = Uint8Array.from(r[k] as number[])
  return r
}

export function d1Sql(db: D1): Sql {
  return {
    async batch(queries) {
      const out = await db.batch(queries.map(({ sql, params }) => db.prepare(sql).bind(...params.map(bind))) as never[])
      return out.map((r) => ({ rows: ((r.results ?? []) as Record<string, unknown>[]).map(row), changes: r.meta.changes ?? 0 }))
    },
    close: () => {},
  }
}
