import type { Row, Sql, SqlValue } from './sql'

/** The parts of a Durable Object's `ctx.storage` this adapter needs. */
export interface DoStorage {
  readonly sql: {
    exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] }
  }
  transactionSync<T>(fn: () => T): T
}

// DO SQLite takes and returns BLOBs as ArrayBuffer; bun:sqlite uses Uint8Array. Booleans become 0/1 like bun.
function bind(p: SqlValue[]): unknown[] {
  return p.map((v) => {
    if (v instanceof Uint8Array) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)
    if (typeof v === 'boolean') return v ? 1 : 0
    if (typeof v === 'bigint') return Number(v)
    return v ?? null
  })
}

function row(r: Record<string, unknown>): Row {
  for (const k in r) if (r[k] instanceof ArrayBuffer) r[k] = new Uint8Array(r[k] as ArrayBuffer)
  return r
}

export function doSql(storage: DoStorage): Sql {
  let depth = 0
  return {
    query(sql) {
      return {
        get: (...p) => {
          const rows = storage.sql.exec(sql, ...bind(p)).toArray()
          return rows.length === 0 ? null : row(rows[0]!)
        },
        all: (...p) => storage.sql.exec(sql, ...bind(p)).toArray().map(row),
        run: (...p) => {
          storage.sql.exec(sql, ...bind(p)).toArray()
          const n = storage.sql.exec('SELECT changes() AS n').toArray()[0]?.n
          return { changes: Number(n ?? 0) }
        },
      }
    },
    exec: (sql) => void storage.sql.exec(sql).toArray(),
    transaction(fn) {
      if (depth > 0) return fn()
      depth++
      try {
        return storage.transactionSync(fn)
      } finally {
        depth--
      }
    },
    close: () => {},
  }
}
