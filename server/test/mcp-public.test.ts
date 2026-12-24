import { expect, setSystemTime, afterEach, test } from 'bun:test'
import { eventsForYear } from '../../src/lib/remote'
import { nepalToday, parseDay } from '../src/dates'
import { setup } from './helpers'

const { call } = setup()
const rpc = (method: string, params?: unknown) => call('POST', '/mcp/public', { body: { jsonrpc: '2.0', id: 1, method, params } })
const tool = async (name: string, args: Record<string, unknown> = {}) => (await rpc('tools/call', { name, arguments: args })).body.result
const ask = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await tool(name, args)
  expect(r.isError).toBeUndefined()
  return r.structuredContent
}
const at = (iso: string) => setSystemTime(new Date(iso))
afterEach(() => setSystemTime())

test('connects without a key and only offers read-only tools', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18' })
  expect(init.status).toBe(200)
  expect(init.body.result.protocolVersion).toBe('2025-06-18')
  expect((await call('POST', '/mcp/public', { body: { jsonrpc: '2.0', method: 'notifications/initialized' } })).status).toBe(202)
  const { tools } = (await rpc('tools/list')).body.result
  expect(tools.map((t: any) => t.name)).toEqual(['get_day', 'find_festival', 'list_festivals', 'find_tithi', 'convert_date'])
  for (const t of tools) expect(t.annotations.readOnlyHint).toBe(true)
  // The organisation server still asks for its key, and its tools are not reachable here.
  expect((await call('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status).toBe(401)
  expect((await rpc('tools/call', { name: 'add_events', arguments: { events: [] } })).body.error.code).toBe(-32602)
})

test('today is the date in Nepal, not the server', async () => {
  expect(nepalToday(Date.parse('2026-12-24T18:14:00Z'))).toBe(parseDay('ad:2026-12-24', 'd'))
  expect(nepalToday(Date.parse('2026-12-24T18:15:00Z'))).toBe(parseDay('ad:2026-12-25', 'd'))
  at('2026-12-24T18:15:00Z')
  const day = await ask('get_day')
  expect(day).toMatchObject({ bs: 'bs:2083-09-10', ad: 'ad:2026-12-25', weekday: 'Friday', daysFromToday: 0, publicHoliday: true })
  expect(day.festivals.map((f: any) => f.name)).toContain('Christmas')
})

test('next Dashain is the whole season, in English or Nepali, and says it is calculated', async () => {
  at('2026-12-24T06:00:00Z')
  const en = await ask('find_festival', { name: 'Dashain', count: 1 })
  const [season] = en.occurrences
  expect(season.days.map((d: any) => d.name)).toEqual(['Ghatasthapana', 'Fulpati', 'Maha Ashtami', 'Maha Navami', 'Vijaya Dashami', 'Dashain Ekadashi', 'Kojagrat Purnima'])
  expect(season.days[0].bs).toStartWith('bs:2084-06')
  expect(season.days[0].calculated).toBe(true)
  expect(en.answer).toContain('Main day: Vijaya Dashami, Sunday, Oct 10, 2027 (24 Asoj 2084 BS)')
  expect(en.answer).toContain('the official one can differ')
  expect(en.note).toContain('official date can differ')
  expect((await ask('find_festival', { name: 'दशैं', count: 1 })).occurrences).toEqual(en.occurrences)
})

test('published years use the corrected dates and carry no note', async () => {
  at('2026-10-01T06:00:00Z')
  const r = await ask('find_festival', { name: 'dashain', count: 1 })
  expect(r.note).toBeUndefined()
  const days = Object.fromEntries(r.occurrences[0].days.map((d: any) => [d.name, d.bs]))
  expect(days.Fulpati).toBe('bs:2083-06-31')
  expect(days['Maha Ashtami']).toBe('bs:2083-07-01')
})

test('a season under way comes back whole, and a finished one does not', async () => {
  at('2026-10-21T06:00:00Z')
  const now = await ask('find_festival', { name: 'dashain', count: 1 })
  expect(now.occurrences[0].startsInDays).toBeLessThan(0)
  expect(now.occurrences[0].days[0].name).toBe('Ghatasthapana')
  expect(now.answer).toContain('on now')
  at('2026-12-24T06:00:00Z')
  expect((await ask('find_festival', { name: 'dashain', count: 1 })).occurrences[0].startsInDays).toBeGreaterThan(0)
})

test('festival names: whole words win, spellings and word starts work, unknown names say so', async () => {
  const names = async (name: string) => (await ask('find_festival', { name, count: 1, after: 'bs:2083-06-01' })).occurrences.flatMap((o: any) => o.days.map((d: any) => d.name))
  expect(await names('holi')).toEqual(['Holi (Hills)', 'Holi (Terai)'])
  expect(await names('Tihar')).toContain('Mha Puja')
  expect(await names('shivratri')).toEqual(['Maha Shivaratri'])
  expect(await names("Father's Day")).toEqual(['Kushe Aunsi (Father’s Day)'])
  expect(await names('janma')).toEqual(['Krishna Janmashtami'])
  expect(await ask('find_festival', { name: 'qqqq' })).toMatchObject({ occurrences: [], answer: expect.stringContaining('No festival called') })
})

test('list_festivals matches the app for a whole year', async () => {
  const r = await ask('list_festivals', { from: 'ad:2026-01-01', to: 'ad:2026-12-31' })
  expect(r.festivals.map((f: any) => f.name)).toEqual(eventsForYear(2026).map((f) => f.en))
  const off = await ask('list_festivals', { from: 'ad:2026-01-01', to: 'ad:2026-12-31', holidays_only: true })
  expect(off.festivals).toEqual(r.festivals.filter((f: any) => f.publicHoliday))
})

test('find_tithi: both halves, one half, and a tithi without a sunrise', async () => {
  const after = 'ad:2026-12-25'
  expect((await ask('find_tithi', { tithi: 'ekadashi', after, count: 2 })).days.map((d: any) => d.tithiAtSunrise)).toEqual(['Poush Krishna Ekadashi', 'Poush Shukla Ekadashi'])
  const krishna = await ask('find_tithi', { tithi: 'ashtami', paksha: 'krishna', after, count: 4 })
  for (const d of krishna.days) expect(d.tithiAtSunrise).toContain('Krishna Ashtami')
  expect((await ask('find_tithi', { tithi: 'aunsi', after, count: 1 })).days[0].tithiAtSunrise).toContain('Aunsi')
  const purnima = await ask('find_tithi', { tithi: 'purnima', after, count: 2 })
  expect(purnima.days[0].startsAfterSunrise).toBeUndefined()
  expect(purnima.days[1]).toMatchObject({ ad: 'ad:2027-02-20', startsAfterSunrise: expect.any(String) })
})

test('convert_date goes both ways', async () => {
  expect((await ask('convert_date', { date: 'bs:2083-09-15' })).ad).toBe('ad:2026-12-30')
  expect((await ask('convert_date', { date: 'ad:2026-12-30' })).bs).toBe('bs:2083-09-15')
})

test('every day at the edges of the calendar answers', async () => {
  for (const date of ['bs:1970-01-01', 'bs:2090-12-30']) expect((await ask('get_day', { date })).calculated).toBe(true)
  expect((await ask('find_festival', { name: 'dashain', after: 'bs:2090-12-30' })).occurrences).toEqual([])
  expect((await ask('find_tithi', { tithi: 'aunsi', after: 'bs:2090-12-30' })).days).toEqual([])
})

test('bad input is a readable tool error, never a 500', async () => {
  const bad: [string, Record<string, unknown>][] = [
    ['find_festival', {}], ['find_festival', { name: '!!' }], ['find_festival', { name: 'tihar', count: 99 }], ['find_festival', { name: 'tihar', count: '2' }],
    ['get_day', { date: 'someday' }], ['convert_date', {}], ['find_tithi', { tithi: 'monday' }], ['find_tithi', { tithi: 'ekadashi', paksha: 'dark' }],
    ['list_festivals', { from: 'bs:2083-01-01', to: 'bs:2085-01-01' }], ['list_festivals', { from: 'bs:2083-02-01', to: 'bs:2083-01-01' }], ['get_day', { date: 'constructor' }], ['get_day', { date: '32 Poush 2083' }], ['get_day', { date: 'mar 5' }], ['get_day', { date: 7 }],
  ]
  for (const [name, args] of bad) {
    const r = await tool(name, args)
    expect(r.isError).toBe(true)
    expect(JSON.parse(r.content[0].text).error).toBeString()
  }
  expect((await call('POST', '/mcp/public', { body: [null, 3] })).body.map((m: any) => m.error.code)).toEqual([-32600, -32600])
  expect((await call('POST', '/mcp/public', { body: Array(51).fill({ jsonrpc: '2.0', id: 1, method: 'ping' }) })).body.error.code).toBe(-32600)
  expect((await call('POST', '/mcp/public', { body: { pad: 'x'.repeat(70_000) } })).status).toBe(413)
  expect((await call('GET', '/mcp/public')).status).toBe(405)
})

test('close spellings find the festival and say it was a guess', async () => {
  for (const name of ['dashian', 'dashan', 'dahsain']) {
    const r = await ask('find_festival', { name, after: 'bs:2083-06-01', count: 1 })
    expect(r.answer).toStartWith(`Closest match for "${name}"`)
    expect(r.occurrences[0].days.map((d: any) => d.name)).toContain('Vijaya Dashami')
  }
  expect((await ask('find_festival', { name: 'dashain' })).answer).not.toContain('Closest')
})

test('dates can be written the way people say them', async () => {
  at('2026-12-24T06:00:00Z')
  const ad = async (date: string) => (await ask('get_day', { date })).ad
  for (const [text, want] of [
    ['today', '2026-12-24'], ['Tomorrow', '2026-12-25'], ['yesterday', '2026-12-23'], ['भोलि', '2026-12-25'],
    ['15 Poush 2083', '2026-12-30'], ['Poush 15, 2083 BS', '2026-12-30'], ['2083-09-15', '2026-12-30'], ['२०८३-०९-१५', '2026-12-30'],
    ['2026-12-30', '2026-12-30'], ['Dec 30 2026', '2026-12-30'], ['30th December 2026', '2026-12-30'], ['Mar 5 2027', '2027-03-05'], ['bs:2083-09-15', '2026-12-30'],
  ] as const) expect([text, await ad(text)]).toEqual([text, `ad:${want}`])
})

test('cached answers are the same, and change when the day does in Nepal', async () => {
  at('2026-12-24T18:14:59Z')
  const first = await tool('find_festival', { name: 'dashain' })
  expect(await tool('find_festival', { name: 'dashain' })).toEqual(first)
  expect((await ask('get_day')).ad).toBe('ad:2026-12-24')
  at('2026-12-24T18:15:00Z')
  expect((await ask('get_day')).ad).toBe('ad:2026-12-25')
  expect((await ask('find_festival', { name: 'dashain' })).occurrences[0].startsInDays).toBe(first.structuredContent.occurrences[0].startsInDays - 1)
  // Same arguments, other order.
  expect(await ask('find_tithi', { count: 2, tithi: 'purnima' })).toEqual(await ask('find_tithi', { tithi: 'purnima', count: 2 }))
})

const V = '2026-07-28'
const meta = { 'io.modelcontextprotocol/protocolVersion': V, 'io.modelcontextprotocol/clientCapabilities': {} }
const modern = (method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}, path = '/mcp/public', token?: string) =>
  call('POST', path, {
    token, body: { jsonrpc: '2.0', id: 7, method, params: { _meta: meta, ...params } },
    headers: { 'MCP-Protocol-Version': V, 'Mcp-Method': method, ...(typeof params.name === 'string' && { 'Mcp-Name': params.name }), ...headers },
  })

test('MCP 2026-07-28: no handshake, and lists a client can cache', async () => {
  const found = await modern('server/discover')
  expect(found.body.result).toMatchObject({ resultType: 'complete', capabilities: { tools: {} }, cacheScope: 'public', _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'purnima' } } })
  expect(found.body.result.supportedVersions).toContain(V)
  const list = await modern('tools/list')
  expect(list.body.result).toMatchObject({ resultType: 'complete', cacheScope: 'public', ttlMs: 3_600_000 })
  expect(list.body.result.tools).toEqual((await rpc('tools/list')).body.result.tools)
  const r = await modern('tools/call', { name: 'convert_date', arguments: { date: 'bs:2083-09-15' } })
  expect(r.body).toMatchObject({ id: 7, result: { resultType: 'complete', structuredContent: { ad: 'ad:2026-12-30' } } })
  expect((await modern('tools/call', { name: 'convert_date', arguments: { date: 'x' } })).body.result).toMatchObject({ resultType: 'complete', isError: true })
  expect((await modern('tools/call', { name: 'get_day' }, { 'Mcp-Name': `=?base64?${btoa('get_day')}?=` })).status).toBe(200)
})

test('MCP 2026-07-28: errors carry the right status and code', async () => {
  const check = async (r: ReturnType<typeof modern>, status: number, code: number) => expect([(await r).status, (await r).body.error.code]).toEqual([status, code])
  await check(modern('ping'), 404, -32601)
  await check(modern('tools/call', { name: 'nope' }), 200, -32602)
  await check(modern('tools/call', { name: 'get_day' }, { 'Mcp-Name': 'find_tithi' }), 400, -32020)
  await check(modern('tools/list', {}, { 'Mcp-Method': 'tools/call' }), 400, -32020)
  await check(modern('tools/list', {}, { 'MCP-Protocol-Version': '2025-11-25' }), 400, -32020)
  await check(modern('tools/list', { _meta: {} }), 400, -32020)
  await check(modern('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': V } }), 400, -32602)
  const old = await modern('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } })
  expect(old.status).toBe(400)
  expect(old.body.error).toMatchObject({ code: -32022, data: { requested: '1900-01-01', supported: expect.arrayContaining([V, '2025-11-25']) } })
})

test('an organisation speaks the new protocol too, and its answers are never shared or cached', async () => {
  const s = setup()
  const { token } = await s.createOrg('school-v')
  const go = (method: string, params: Record<string, unknown> = {}) =>
    s.call('POST', '/mcp', { token, body: { jsonrpc: '2.0', id: 1, method, params: { _meta: meta, ...params } }, headers: { 'MCP-Protocol-Version': V, 'Mcp-Method': method, ...(typeof params.name === 'string' && { 'Mcp-Name': params.name }) } })
  expect((await go('server/discover')).body.result.cacheScope).toBe('private')
  const count = async () => (await go('tools/call', { name: 'list_events', arguments: {} })).body.result.structuredContent.events.length
  expect(await count()).toBe(0)
  await go('tools/call', { name: 'add_events', arguments: { events: [{ title: 'Exam', start: 'bs:2083-10-01' }] } })
  expect(await count()).toBe(1)
})

test('a browser is sent to the instructions, and the database is never needed', async () => {
  const page = await call('GET', '/mcp/public', { headers: { Accept: 'text/html,*/*' } })
  expect([page.status, page.res.headers.get('location')]).toEqual([302, '/#ask'])
  expect((await call('GET', '/mcp/public', { headers: { Accept: 'text/event-stream' } })).status).toBe(405)
  const s = setup()
  s.app.close()
  expect((await s.call('POST', '/mcp/public', { body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_day' } } })).status).toBe(200)
})
