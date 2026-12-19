/**
 * The small slice of bun:sqlite the store uses, so the same code runs on bun:sqlite (local, tests)
 * and on a Durable Object's SQLite (Cloudflare). Both are synchronous.
 */
export type SqlValue = string | number | bigint | boolean | null | Uint8Array
export type Row = Record<string, unknown>

export interface Stmt {
  // unknown like bun:sqlite: callers cast to their row shape.
  get(...params: SqlValue[]): unknown
  all(...params: SqlValue[]): unknown[]
  run(...params: SqlValue[]): { changes: number }
}

export interface Sql {
  query(sql: string): Stmt
  /** One or more statements, no parameters. */
  exec(sql: string): void
  /** Runs fn in a transaction; nested calls join the outer one. */
  transaction<T>(fn: () => T): T
  close(): void
}
