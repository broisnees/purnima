import { expect, setSystemTime, afterEach, test } from 'bun:test'
import { eventsForYear } from '../../src/lib/remote'
import { nepalToday } from '../src/mcp-public'
import { parseDay } from '../src/dates'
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
  expect((await tool('add_events', { events: [] })).isError).toBe(true)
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
  expect(season.first.bs).toStartWith('bs:2084-06')
  expect(season.first.calculated).toBe(true)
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
  const now = (await ask('find_festival', { name: 'dashain', count: 1 })).occurrences[0]
  expect(now.first.daysFromToday).toBeLessThan(0)
  expect(now.last.daysFromToday).toBeGreaterThanOrEqual(0)
  at('2026-12-24T06:00:00Z')
  expect((await ask('find_festival', { name: 'dashain', count: 1 })).occurrences[0].first.daysFromToday).toBeGreaterThan(0)
})

test('festival names: whole words win, spellings and word starts work, unknown names say so', async () => {
  const names = async (name: string) => (await ask('find_festival', { name, count: 1, after: 'bs:2083-06-01' })).occurrences.flatMap((o: any) => o.days.map((d: any) => d.name))
  expect(await names('holi')).toEqual(['Holi (Hills)', 'Holi (Terai)'])
  expect(await names('Tihar')).toContain('Mha Puja')
  expect(await names('shivratri')).toEqual(['Maha Shivaratri'])
  expect(await names("Father's Day")).toEqual(['Kushe Aunsi (Father’s Day)'])
  expect(await names('janma')).toEqual(['Krishna Janmashtami'])
  expect(await ask('find_festival', { name: 'qqqq' })).toMatchObject({ occurrences: [], hint: expect.any(String) })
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
    ['get_day', { date: 'tomorrow' }], ['convert_date', {}], ['find_tithi', { tithi: 'monday' }], ['find_tithi', { tithi: 'ekadashi', paksha: 'dark' }],
    ['list_festivals', { from: 'bs:2083-01-01', to: 'bs:2085-01-01' }], ['list_festivals', { from: 'bs:2083-02-01', to: 'bs:2083-01-01' }], ['nope', {}],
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
