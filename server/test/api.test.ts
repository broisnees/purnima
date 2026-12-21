import { describe, expect, test } from 'bun:test'
import { bsToDay } from '../../src/lib/bs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseCore } from '../src/core'
import { setup, SUPER } from './helpers'

const event = (extra: Record<string, unknown> = {}) => ({ title: 'Exams', start: 'bs:2083-04-15', end: 'bs:2083-04-21', ...extra })

describe('sync', () => {
  test('cursor 0 is a full snapshot without tombstones; later cursors get deltas and deletions', async () => {
    const { call, createOrg } = setup()
    await createOrg('kmc-school')
    const a = (await call('POST', '/v1/admin/sources/kmc-school/events', { token: SUPER, body: event() })).body
    const b = (await call('POST', '/v1/admin/sources/kmc-school/events', { token: SUPER, body: event({ title: 'Sports' }) })).body
    await call('DELETE', `/v1/admin/sources/kmc-school/events/${a.id}`, { token: SUPER })

    const full = (await call('GET', '/v1/sync?c=kmc-school:0')).body.sources[0]
    expect(full).toMatchObject({ source: 'kmc-school', full: true, deleted: [] })
    expect(full.org.slug).toBe('kmc-school')
    expect(full.events.map((e: any) => e.id)).toEqual([b.id])
    expect(full.events[0]).toMatchObject({ title: 'Sports', start: bsToDay(2083, 4, 15), holiday: false, repeat: 'none' })

    const cursor = full.rev
    const same = (await call('GET', `/v1/sync?c=kmc-school:${cursor}`)).body.sources[0]
    expect(same).toMatchObject({ full: false, events: [], deleted: [], rev: cursor })
    expect(same.org).toBeUndefined()

    await call('PATCH', `/v1/admin/sources/kmc-school/events/${b.id}`, { token: SUPER, body: { holiday: true } })
    await call('DELETE', `/v1/admin/sources/kmc-school/events/${b.id}`, { token: SUPER })
    const c = (await call('POST', '/v1/admin/sources/kmc-school/events', { token: SUPER, body: event({ title: 'New' }) })).body
    const delta = (await call('GET', `/v1/sync?c=kmc-school:${cursor}`)).body.sources[0]
    expect(delta.full).toBe(false)
    expect(delta.events.map((e: any) => e.id)).toEqual([c.id])
    expect(delta.deleted).toEqual([b.id])
    expect(delta.rev).toBeGreaterThan(cursor)
  })

  test('core comes only from core.json: changes sync as deltas, removals as tombstones', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'purnima-'))
    const dbPath = join(dir, 't.db')
    const day = bsToDay(2083, 1, 1)
    const v1 = parseCore({
      bsYears: { 2091: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30] },
      tithis: { 'bs:2083-01-01': 3 },
      events: [{ id: 'kids', title: 'Kids day', start: 'bs:2083-05-29', repeat: 'yearly-bs' }],
    })
    let s = setup({ dbPath, core: v1 })
    const full = (await s.call('GET', '/v1/sync?c=core:0')).body.sources[0]
    expect(full.bsYears).toEqual([{ year: 2091, months: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30] }])
    expect(full.tithis).toEqual([{ day, tithi: 3 }])
    expect(full.events.map((e: any) => e.id)).toEqual(['core.kids'])
    s.app.close()

    // Same file again: nothing changes, so the revision stays.
    s = setup({ dbPath, core: v1 })
    expect((await s.call('GET', '/v1/sync?c=core:0')).body.sources[0].rev).toBe(full.rev)
    // Nobody can write core over the API, the super token included.
    expect((await s.call('POST', '/v1/admin/sources/core/events', { token: SUPER, body: event() })).status).toBe(403)
    expect((await s.call('DELETE', '/v1/admin/sources/core/events/core.kids', { token: SUPER })).status).toBe(403)
    expect((await s.call('PUT', '/v1/admin/core/tithis/20000', { token: SUPER, body: { tithi: 1 } })).status).toBe(404)
    s.app.close()

    s = setup({ dbPath, core: parseCore({}) })
    const delta = (await s.call('GET', `/v1/sync?c=core:${full.rev}`)).body.sources[0]
    expect(delta.tithis).toEqual([{ day, tithi: -1 }])
    expect(delta.bsYears).toEqual([{ year: 2091, months: [] }])
    expect(delta.deleted).toEqual(['core.kids'])
    s.app.close()
    rmSync(dir, { recursive: true, force: true })
  })

  test('a bad core.json names every problem', () => {
    expect(() => parseCore({ events: [{ id: 'X', title: '' }, { id: 'ok', title: 'A', start: 'bs:2083-13-01' }], tithis: { 'bs:2083-01-01': 40 } })).toThrow(/3 problem/)
  })

  test('ETag answers 304 until the source changes', async () => {
    const { call, createOrg } = setup()
    await createOrg('kmc-school')
    const first = await call('GET', '/v1/sync?c=core:0,kmc-school:0')
    const tag = first.res.headers.get('etag')!
    expect(tag).toBeTruthy()
    const second = await call('GET', '/v1/sync?c=core:0,kmc-school:0', { headers: { 'If-None-Match': tag } })
    expect(second.status).toBe(304)
    // A different cursor is a different response.
    expect((await call('GET', '/v1/sync?c=core:0,kmc-school:1', { headers: { 'If-None-Match': tag } })).status).toBe(200)
    await call('POST', '/v1/admin/sources/kmc-school/events', { token: SUPER, body: event() })
    expect((await call('GET', '/v1/sync?c=core:0,kmc-school:0', { headers: { 'If-None-Match': tag } })).status).toBe(200)
  })

  test('a deleted or unknown org is gone', async () => {
    const { call, createOrg } = setup()
    await createOrg('kmc-school')
    const before = (await call('GET', '/v1/sync?c=kmc-school:0')).body.sources[0]
    expect(before.gone).toBeUndefined()
    expect((await call('DELETE', '/v1/admin/orgs/kmc-school', { token: SUPER })).status).toBe(200)
    const after = (await call('GET', `/v1/sync?c=kmc-school:${before.rev},nobody:0`)).body.sources
    expect(after[0]).toMatchObject({ source: 'kmc-school', gone: true, events: [] })
    expect(after[1]).toMatchObject({ source: 'nobody', gone: true })
    expect((await call('GET', '/v1/orgs/kmc-school')).status).toBe(404)
  })

  test('rejects malformed cursors and more than 20 sources', async () => {
    const { call } = setup()
    for (const c of ['', 'core', 'core:-1', 'Core:0', 'core:0,core:1', 'core:x']) {
      const r = await call('GET', `/v1/sync?c=${c}`)
      expect(r.status).toBe(400)
      expect(typeof r.body.error).toBe('string')
    }
    const many = Array.from({ length: 21 }, (_, i) => `org-${i}:0`).join(',')
    expect((await call('GET', `/v1/sync?c=${many}`)).status).toBe(400)
  })

  test('large responses are gzipped when the client accepts it', async () => {
    const { call, createOrg } = setup()
    await createOrg('kmc-school')
    for (let i = 0; i < 20; i++) await call('POST', '/v1/admin/sources/kmc-school/events', { token: SUPER, body: event({ title: `Event ${i}` }) })
    const r = await call('GET', '/v1/sync?c=kmc-school:0', { headers: { 'Accept-Encoding': 'gzip' } })
    expect(r.res.headers.get('content-encoding')).toBe('gzip')
    const body = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await r.res.arrayBuffer()))))
    expect(body.sources[0].events).toHaveLength(20)
  })
})

describe('auth', () => {
  test('an org token manages only its own org', async () => {
    const { call, createOrg } = setup()
    const a = await createOrg('school-a')
    await createOrg('school-b')
    expect((await call('GET', '/v1/admin/me', { token: a.token })).body).toMatchObject({ role: 'org', org: { slug: 'school-a' } })
    expect((await call('POST', '/v1/admin/sources/school-a/events', { token: a.token, body: event() })).status).toBe(201)
    expect((await call('POST', '/v1/admin/sources/core/events', { token: a.token, body: event() })).status).toBe(403)
    expect((await call('POST', '/v1/admin/sources/school-b/events', { token: a.token, body: event() })).status).toBe(403)
    expect((await call('GET', '/v1/admin/sources/school-b/events', { token: a.token })).status).toBe(403)
    expect((await call('PATCH', '/v1/admin/orgs/school-b', { token: a.token, body: { name: 'Mine' } })).status).toBe(403)
    expect((await call('GET', '/v1/admin/orgs', { token: a.token })).status).toBe(403)
    expect((await call('DELETE', '/v1/admin/orgs/school-b', { token: a.token })).status).toBe(403)
    expect((await call('PATCH', '/v1/admin/orgs/school-a', { token: a.token, body: { name: 'Renamed' } })).body.name).toBe('Renamed')
  })

  test("an org's admin token deletes its own calendar; the token dies with it", async () => {
    const { call, createOrg } = setup()
    const a = await createOrg('school-a')
    expect((await call('DELETE', '/v1/admin/orgs/school-a', { token: a.token })).status).toBe(200)
    expect((await call('GET', '/v1/orgs/school-a')).status).toBe(404)
    expect((await call('GET', '/v1/admin/me', { token: a.token })).status).toBe(401)
  })

  test('rotating a token revokes the old one', async () => {
    const { call, createOrg } = setup()
    const a = await createOrg('school-a')
    const { token } = (await call('POST', '/v1/admin/orgs/school-a/token', { token: a.token })).body
    expect((await call('GET', '/v1/admin/me', { token: a.token })).status).toBe(401)
    expect((await call('GET', '/v1/admin/me', { token })).status).toBe(200)
  })

  test('ten failures a minute from one IP lock it out', async () => {
    const { call } = setup()
    for (let i = 0; i < 10; i++) expect((await call('GET', '/v1/admin/me', { token: 'tho_wrong', ip: '10.0.0.9' })).status).toBe(401)
    expect((await call('GET', '/v1/admin/me', { token: SUPER, ip: '10.0.0.9' })).status).toBe(429)
    expect((await call('GET', '/v1/admin/me', { token: SUPER, ip: '10.0.0.10' })).status).toBe(200)
  })
})

describe('orgs', () => {
  test('join code lookup ignores case and dashes', async () => {
    const { call, createOrg } = setup()
    const { joinCode } = await createOrg('school-a', { public: false })
    expect(joinCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    for (const code of [joinCode, joinCode.toLowerCase(), joinCode.replace('-', ''), ` ${joinCode.toLowerCase().replace('-', ' ')} `]) {
      const r = await call('GET', `/v1/join/${encodeURIComponent(code)}`)
      expect(r.status).toBe(200)
      expect(r.body.org.slug).toBe('school-a')
    }
    expect((await call('GET', '/v1/join/AAAA-AAAA')).status).toBe(404)
    // Private: absent from the directory and the slug lookup.
    expect((await call('GET', '/v1/orgs')).body.orgs).toEqual([])
    expect((await call('GET', '/v1/orgs/school-a')).status).toBe(404)
    const { joinCode: next } = (await call('POST', '/v1/admin/orgs/school-a/join-code', { token: SUPER })).body
    expect((await call('GET', `/v1/join/${joinCode}`)).status).toBe(404)
    expect((await call('GET', `/v1/join/${next}`)).status).toBe(200)
  })

  test('create validates and reserves slugs', async () => {
    const { call, createOrg } = setup()
    await createOrg('school-a')
    const post = (body: Record<string, unknown>) => call('POST', '/v1/admin/orgs', { token: SUPER, body: { name: 'X', kind: 'school', color: '#000000', public: true, ...body } })
    expect((await post({ slug: 'school-a' })).status).toBe(409)
    expect((await post({ slug: 'core' })).status).toBe(400)
    expect((await post({ slug: 'Bad_Slug' })).status).toBe(400)
    expect((await post({ slug: 'ok-slug', kind: 'club' })).status).toBe(400)
    expect((await post({ slug: 'ok-slug', website: 'javascript:alert(1)' })).status).toBe(400)
  })

  test('directory search and logo upload', async () => {
    const { call, createOrg } = setup()
    await createOrg('kmc-school', { name: 'Kathmandu Model College' })
    await createOrg('ward-4', { name: 'Ward 4 Office', kind: 'government' })
    expect((await call('GET', '/v1/orgs?q=model')).body.orgs.map((o: any) => o.slug)).toEqual(['kmc-school'])
    expect((await call('GET', '/v1/orgs?q=%25')).body.orgs).toEqual([])

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
    expect((await call('PUT', '/v1/admin/orgs/kmc-school/logo', { token: SUPER, body: new Uint8Array([1, 2, 3]) })).status).toBe(415)
    expect((await call('PUT', '/v1/admin/orgs/kmc-school/logo', { token: SUPER, body: new Uint8Array(300 * 1024).fill(0) })).status).toBe(413)
    const org = (await call('PUT', '/v1/admin/orgs/kmc-school/logo', { token: SUPER, body: png })).body
    expect(org.logo).toMatch(/^\/v1\/orgs\/kmc-school\/logo\/[0-9a-f]{16}\.png$/)
    const res = await call('GET', org.logo)
    expect(new Uint8Array(await res.res.arrayBuffer())).toEqual(png)
    expect(res.res.headers.get('cache-control')).toContain('immutable')
    expect((await call('GET', org.logo.replace(/[0-9a-f]{16}/, '0000000000000000'))).status).toBe(404)
  })
})

describe('events', () => {
  test('CSV import is all or nothing', async () => {
    const { call, createOrg } = setup()
    await createOrg('school-a')
    const rev0 = (await call('GET', '/v1/sync?c=school-a:0')).body.sources[0].rev
    const bad = 'title,start,end,holiday\nExams,bs:2083-04-15,bs:2083-04-21,no\nBroken,bs:2083-13-01,,yes\nBreak,ad:2026-12-30,,maybe\n'
    const r = await call('POST', '/v1/admin/sources/school-a/events/import', { token: SUPER, body: { csv: bad } })
    expect(r.status).toBe(400)
    expect(r.body.errors.map((e: any) => e.line)).toEqual([3, 4])
    const after = (await call('GET', '/v1/sync?c=school-a:0')).body.sources[0]
    expect(after.events).toEqual([])
    expect(after.rev).toBe(rev0)

    const good = 'title,title_ne,start,end,holiday,icon,color,note,repeat\n"Exams, term 1",परीक्षा,bs:2083-04-15,bs:2083-04-21,no,pencil,,,none\nBreak,,ad:2026-12-30,,yes,beach,#123456,Rest,yearly-ad\n'
    const ok = await call('POST', '/v1/admin/sources/school-a/events/import', { token: SUPER, body: { csv: good } })
    expect(ok.status).toBe(201)
    expect(ok.body.imported).toBe(2)
    const list = (await call('GET', '/v1/admin/sources/school-a/events', { token: SUPER })).body.events
    expect(list.map((e: any) => e.title)).toEqual(['Exams, term 1', 'Break'])
    expect(list[1]).toMatchObject({ holiday: true, repeat: 'yearly-ad', color: '#123456', note: 'Rest' })
  })

  test('PATCH revalidates the merged event and null clears a field', async () => {
    const { call, createOrg } = setup()
    await createOrg('school-a')
    const e = (await call('POST', '/v1/admin/sources/school-a/events', { token: SUPER, body: event({ note: 'Bring pencils' }) })).body
    expect((await call('PATCH', `/v1/admin/sources/school-a/events/${e.id}`, { token: SUPER, body: { end: 'bs:2083-04-01' } })).status).toBe(400)
    const p = (await call('PATCH', `/v1/admin/sources/school-a/events/${e.id}`, { token: SUPER, body: { note: null, title: 'Finals' } })).body
    expect(p.note).toBeUndefined()
    expect(p.title).toBe('Finals')
    expect((await call('PATCH', '/v1/admin/sources/school-a/events/missing', { token: SUPER, body: { title: 'x' } })).status).toBe(404)
  })

  test('list filters by overlapping day range', async () => {
    const { call, createOrg } = setup()
    await createOrg('school-a')
    await call('POST', '/v1/admin/sources/school-a/events', { token: SUPER, body: event() })
    const from = bsToDay(2083, 4, 20)
    expect((await call('GET', `/v1/admin/sources/school-a/events?from=${from}&to=${from}`, { token: SUPER })).body.events).toHaveLength(1)
    expect((await call('GET', `/v1/admin/sources/school-a/events?from=${from + 5}`, { token: SUPER })).body.events).toHaveLength(0)
  })
})

test('errors are JSON with the right status', async () => {
  const { call } = setup()
  expect(await call('GET', '/nope')).toMatchObject({ status: 404, body: { error: 'not found' } })
  expect((await call('PUT', '/v1/sync')).status).toBe(405)
  expect((await call('GET', '/v1/festival-keys')).body.festivals.length).toBeGreaterThan(30)
})

describe('bulk JSON and agents', () => {
  test('events.json round-trips and replace adds, updates and deletes in one go', async () => {
    const { call, createOrg } = setup()
    const a = await createOrg('school-j')
    const keep = (await call('POST', '/v1/admin/sources/school-j/events', { token: a.token, body: event() })).body
    await call('POST', '/v1/admin/sources/school-j/events', { token: a.token, body: event({ title: 'Gone' }) })
    const out = (await call('GET', '/v1/admin/sources/school-j/events.json', { token: a.token })).body
    expect(out.events.find((e: any) => e.id === keep.id)).toMatchObject({ start: 'bs:2083-04-15', end: 'bs:2083-04-21' })
    const next = [{ ...out.events.find((e: any) => e.id === keep.id), title: 'Exams (moved)' }, { title: 'New', start: 'bs:2083-06-01' }]
    const dry = (await call('PUT', '/v1/admin/sources/school-j/events.json?dry=1', { token: a.token, body: { events: next } })).body
    expect(dry).toMatchObject({ dryRun: true, added: 1, updated: 1, removed: 1, unchanged: 0 })
    expect((await call('GET', '/v1/admin/sources/school-j/events.json', { token: a.token })).body.events).toHaveLength(2)
    await call('PUT', '/v1/admin/sources/school-j/events.json', { token: a.token, body: { events: next } })
    const after = (await call('GET', '/v1/admin/sources/school-j/events.json', { token: a.token })).body.events
    expect(after.map((e: any) => e.title).sort()).toEqual(['Exams (moved)', 'New'])
    const bad = await call('PUT', '/v1/admin/sources/school-j/events.json', { token: a.token, body: { events: [{ title: 'x', start: 'bs:2083-13-01' }, { start: 'bs:2083-01-01' }] } })
    expect(bad.status).toBe(400)
    expect(bad.body.errors).toHaveLength(2)
  })

  test('MCP lists tools and adds events for the token owner only', async () => {
    const { call, createOrg } = setup()
    const a = await createOrg('school-m')
    const rpc = (body: unknown, token = a.token) => call('POST', '/mcp', { token, body })
    const init = (await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).body
    expect(init.result.protocolVersion).toBe('2025-06-18')
    expect((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)
    const tools = (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).body.result.tools.map((t: any) => t.name)
    expect(tools).toContain('add_events')
    const add = (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'add_events', arguments: { events: [event()] } } })).body.result
    expect(add.isError).toBeUndefined()
    expect(add.structuredContent.added).toHaveLength(1)
    const bad = (await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'add_events', arguments: { events: [{ title: '' }] } } })).body.result
    expect(bad.isError).toBe(true)
    expect((await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, SUPER)).status).toBe(403)
  })
})
