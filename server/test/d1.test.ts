import { Database } from 'bun:sqlite'
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { createStore } from '../src/store'
import { createAccounts } from '../src/accounts'
import { initSchema } from '../src/db'
import type { Sql } from '../src/sql'
import { bunSql } from '../src/sql-bun'
import { setup } from './helpers'

const MIGRATIONS = new URL('../migrations/', import.meta.url).pathname

function migrated(): Database {
  const db = new Database(':memory:', { strict: true })
  db.exec('PRAGMA foreign_keys = ON')
  for (const f of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(MIGRATIONS + f, 'utf8'))
  return db
}

/**
 * Like D1 under load: every batch waits a turn, so two calls started together really interleave
 * between their read and their write.
 */
function slow(db: Database): Sql {
  const sql = bunSql(db)
  return { ...sql, batch: async (q) => (await new Promise((r) => setTimeout(r, 1)), sql.batch(q)) }
}

const ORG = { name: 'A', kind: 'school', color: '#112233', visibility: 'code' } as const
const event = (title: string) => ({ title, start: 20000, end: 20000, holiday: false, repeat: 'none' }) as const

function fresh() {
  const raw = migrated()
  const db = slow(raw)
  return { raw, store: createStore(db), accounts: createAccounts(db), rev: () => (raw.query("SELECT CAST(value AS INTEGER) AS rev FROM meta WHERE key = 'rev'").get() as { rev: number }).rev }
}

describe('D1', () => {
  test('migrations make the same tables as a local file', () => {
    const local = new Database(':memory:')
    initSchema(local)
    const shape = (db: Database) =>
      (db.query("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all() as { type: string; name: string }[]).map((o) => [
        o.type, o.name, o.type === 'table' ? db.query(`PRAGMA table_info(${o.name})`).all() : db.query(`PRAGMA index_info(${o.name})`).all(),
        o.type === 'table' ? db.query(`PRAGMA foreign_key_list(${o.name})`).all() : [],
      ])
    expect(shape(migrated())).toEqual(shape(local))
  })

  test('edits made at the same moment all survive', async () => {
    const { store, rev } = fresh()
    await store.createOrg('abc', ORG)
    const [e] = await store.insertEvents('abc', [event('one')])
    const before = rev()
    await Promise.all([
      store.updateOrg('abc', { name: 'New name' }),
      store.updateOrg('abc', { about: 'New about' }),
      store.changeEvent('abc', e!.id, (cur) => ({ ...cur, title: 'two' })),
      store.changeEvent('abc', e!.id, (cur) => ({ ...cur, note: 'kept' })),
    ])
    expect(await store.adminOrg('abc')).toMatchObject({ name: 'New name', about: 'New about' })
    expect((await store.listEvents('abc', 0, 99999))[0]).toMatchObject({ title: 'two', note: 'kept' })
    // One revision per edit: an attempt that lost the race takes none.
    expect(rev()).toBe(before + 4)
  })

  test('a failed write takes no revision and changes nothing', async () => {
    const { store, rev } = fresh()
    await store.createOrg('abc', ORG)
    const [a] = await store.insertEvents('abc', [event('a')])
    const before = rev()
    await expect(store.deleteEvents('abc', [a!.id, 'nope'])).rejects.toMatchObject({ status: 404 })
    await expect(store.createOrg('abc', ORG)).rejects.toMatchObject({ status: 409 })
    await expect(store.changeEvent('abc', 'nope', (e) => e)).rejects.toMatchObject({ status: 404 })
    expect(rev()).toBe(before)
    expect(await store.listEvents('abc', 0, 99999)).toHaveLength(1)
  })

  test('a one-time link works once, and the last owner stays, however many try at once', async () => {
    const { raw, store, accounts } = fresh()
    const [u, v] = [await accounts.upsertGoogleUser({ sub: '1', email: 'a@x', name: 'A' }), await accounts.upsertGoogleUser({ sub: '2', email: 'b@x', name: 'B' })]
    await store.createOrg('abc', ORG, false, u.id)
    const [link] = await accounts.createInvites('abc', 'follow', 1, null, 1)
    const got = await Promise.allSettled(Array.from({ length: 5 }, () => accounts.followInvite(link!.token)))
    expect(got.filter((g) => g.status === 'fulfilled')).toHaveLength(1)
    expect(raw.query('SELECT COUNT(*) AS n FROM follow_keys').get()).toEqual({ n: 1 })

    const [team] = await accounts.createInvites('abc', 'editor', 1, null, 1)
    await accounts.acceptInvite(team!.token, v.id)
    await accounts.setRole('abc', v.id, 'owner')
    const left = await Promise.allSettled([accounts.removeMember('abc', u.id), accounts.removeMember('abc', v.id)])
    expect(left.filter((g) => g.status === 'fulfilled')).toHaveLength(1)
    expect(await accounts.members('abc')).toHaveLength(1)
  })

  test('2,000 events go in, change and leave in a handful of statements', async () => {
    const raw = migrated()
    let statements = 0
    const sql = bunSql(raw)
    const store = createStore({ ...sql, batch: (q) => ((statements += q.length), sql.batch(q)) })
    await store.createOrg('abc', ORG)
    statements = 0
    const added = await store.insertEvents('abc', Array.from({ length: 2000 }, (_, i) => event(`कार्यक्रम "${i}"`)))
    expect(await store.replaceEvents('abc', added.slice(0, 1500).map((e, i) => (i < 700 ? { ...e, note: 'x' } : e)), false)).toEqual({ added: 0, updated: 700, removed: 500, unchanged: 800 })
    expect(statements).toBeLessThan(20)
    const [d] = await store.deltas([['abc', 0, 3]])
    expect(d!.events).toHaveLength(1500)
    expect(d!.events[1499]!.title).toBe('कार्यक्रम "1499"')
  })

  test('the lockout after failed sign-ins is shared and stores no address', async () => {
    const { app, call } = setup()
    for (let i = 0; i < 10; i++) expect((await call('GET', '/v1/admin/me', { token: 'wrong', ip: '9.9.9.9' })).status).toBe(401)
    expect((await call('GET', '/v1/admin/me', { token: 'tho_test-super-token', ip: '9.9.9.9' })).status).toBe(429)
    expect((await call('GET', '/v1/admin/me', { token: 'tho_test-super-token', ip: '8.8.8.8' })).status).toBe(200)
    const [rows] = await app.db.batch([{ sql: 'SELECT who, n FROM auth_fails', params: [] }])
    expect(JSON.stringify(rows!.rows)).not.toContain('9.9.9.9')
  })
})
