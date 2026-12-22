/**
 * The small slice of SQL the server uses, so the same code runs on bun:sqlite (local, tests) and on
 * Cloudflare D1. D1 is a network away: every call is async, and the only transaction is a batch of
 * statements decided up front. A write that depends on what was read says so in the batch itself
 * (see `bump` in schema.ts).
 */
export type SqlValue = string | number | boolean | null | Uint8Array

/** One statement with its parameters. */
export interface Query {
  readonly sql: string
  readonly params: readonly SqlValue[]
}

export interface Result {
  readonly rows: Record<string, unknown>[]
  /** Rows written. 0 for a SELECT. */
  readonly changes: number
}

export interface Sql {
  /** Runs every statement in order in one transaction: all apply or, when one throws, none do. One round trip. */
  batch(queries: readonly Query[]): Promise<Result[]>
  close(): void
}

export const query = (sql: string, ...params: SqlValue[]): Query => ({ sql, params })

/** The first row, or null. The caller names the row's shape. */
export async function first<T>(db: Sql, sql: string, ...params: SqlValue[]): Promise<T | null> {
  return ((await db.batch([query(sql, ...params)]))[0]!.rows[0] as T | undefined) ?? null
}

export async function all<T>(db: Sql, sql: string, ...params: SqlValue[]): Promise<T[]> {
  return (await db.batch([query(sql, ...params)]))[0]!.rows as T[]
}

/** Runs one write and returns how many rows it changed. */
export async function run(db: Sql, sql: string, ...params: SqlValue[]): Promise<number> {
  return (await db.batch([query(sql, ...params)]))[0]!.changes
}
