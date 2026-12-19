import { Database } from 'bun:sqlite'
import type { Sql, SqlValue } from './sql'

export function bunSql(db: Database): Sql {
  return {
    query(sql) {
      const s = db.query(sql)
      return {
        get: (...p: SqlValue[]) => s.get(...(p as never[])) as never,
        all: (...p: SqlValue[]) => s.all(...(p as never[])) as never,
        run: (...p: SqlValue[]) => ({ changes: s.run(...(p as never[])).changes }),
      }
    },
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn)(),
    close: () => db.close(),
  }
}
