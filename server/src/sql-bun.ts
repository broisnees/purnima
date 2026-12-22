import type { Database } from 'bun:sqlite'
import type { Sql } from './sql'

export function bunSql(db: Database): Sql {
  const all = db.transaction((queries: Parameters<Sql['batch']>[0]) =>
    queries.map(({ sql, params }) => {
      const s = db.query(sql)
      // A statement with columns returns rows (SELECT or RETURNING); the others report their changes.
      if (s.columnNames.length === 0) return { rows: [], changes: s.run(...(params as never[])).changes }
      const rows = s.all(...(params as never[])) as Record<string, unknown>[]
      return { rows, changes: /^\s*SELECT\b/i.test(sql) ? 0 : rows.length }
    }),
  )
  return {
    batch: async (queries) => all.immediate(queries),
    close: () => db.close(),
  }
}
