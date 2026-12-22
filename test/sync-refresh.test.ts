/** A date an organisation moves: it lands at once, wakes the calendar once, and redraws only its own rows. */
import { expect, mock, test } from 'bun:test'
import { adToDay } from '../src/lib/bs'
import type { SourceDelta, WireEvent } from '../shared/api'

class MMKV {
  private m = new Map<string, unknown>()
  constructor(o: { id: string }) {
    if (o.id === 'sync') {
      this.m.set('following', JSON.stringify(['school']))
      this.m.set('keys', JSON.stringify({ school: 'k' }))
    }
  }
  getString = (k: string) => this.m.get(k) as string | undefined
  getNumber = (k: string) => this.m.get(k) as number | undefined
  getBoolean = (k: string) => this.m.get(k) as boolean | undefined
  getBuffer = (k: string) => this.m.get(k) as ArrayBuffer | undefined
  set = (k: string, v: unknown) => void this.m.set(k, v)
  remove = (k: string) => void this.m.delete(k)
  contains = (k: string) => this.m.has(k)
  getAllKeys = () => [...this.m.keys()]
}
const anything: any = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything, construct: () => anything })
const names = ['View', 'List', 'Image', 'Text', 'TextInput', 'ScrollView', 'ScrollViewContent', 'AnimationCurve', 'GestureRecognizerState', 'Keyboard',
  'PanGestureRecognizer', 'TapGestureRecognizer', 'LongPressGestureRecognizer', 'useRootContext', 'useSafeAreaInsets', 'ListDataSource', 'Appearance', 'useColorScheme', 'Dimensions', 'Platform']
mock.module('nitro-mmkv', () => ({ MMKV }))
mock.module('nitro-ui-renderer', () => Object.fromEntries(names.map((n) => [n, anything])))
mock.module('nitro-ui-renderer/hybrids', () => ({ ImageLoader: anything }))
for (const m of ['app-haptics', 'app-systembars', 'app-alarms', 'app-pickers', 'app-appicons', 'app-moonglobe', 'app-location', 'app-appupdate']) {
  mock.module(m, () => new Proxy({ default: anything } as Record<string, unknown>, { get: () => anything }))
}

const event = (id: string, start: number): WireEvent => ({ id, title: id, start, end: start, holiday: false, repeat: 'none' })
const d = (n: number) => adToDay(2026, 12, n)
const reply: { events: WireEvent[]; full: boolean; logo?: string; rev: number } = { events: [], full: true, rev: 1 }
let releaseLogo = () => {}
globalThis.fetch = (async (url: string) => {
  if (url.includes('/logo/')) {
    await new Promise<void>((r) => { releaseLogo = r })
    return new Response(new Uint8Array(8))
  }
  const profile = { slug: 'school', name: 'School', kind: 'school' as const, color: '#112233', public: true, logo: reply.logo }
  const sources: SourceDelta[] = [
    { source: 'core', rev: 1, full: false, events: [], deleted: [] },
    { source: 'school', rev: reply.rev, full: reply.full, events: reply.events, deleted: [], ...(reply.logo !== undefined && { org: profile }) },
  ]
  return Response.json({ coreEdition: 0, sources, now: 0 })
}) as unknown as typeof fetch

const { subscribeSync, syncNow } = await import('../src/state/sync')
const { monthModel } = await import('../src/lib/month')
const { eventsOn } = await import('../src/lib/remote')
const { buildRows } = await import('../src/screens/Timeline')
const rows = () => {
  const model = monthModel({ y: 2026, m: 12 }, 'ad', 0, 64)
  const list = buildRows({
    model, today: d(1), selected: d(1), lang: 'en', primary: 'ad', weekend: 64, agendaDays: new Map(), dark: true,
    prefs: { side: 'left', density: 'comfortable', tile: true, large: false, other: true, tithi: true, paksha: true, festivals: true, orgs: true, items: true, busyOnly: false },
  } as unknown as Parameters<typeof buildRows>[0])
  return new Map(list.map((r) => [`${r.type}/${r.key}`, (r.data as { sig: string }).sig]))
}

test('a moved date redraws only its rows, and a sync with nothing new redraws none', async () => {
  let woke = 0
  subscribeSync(() => { woke++ })
  reply.events = [event('exam', d(10)), event('sports', d(20))]
  await syncNow(true)
  const before = rows()
  expect(before.has('event/' + d(10) + ':e:school:exam')).toBe(true)

  woke = 0
  Object.assign(reply, { events: [], full: false })
  await syncNow(true)
  expect(woke).toBe(0)

  Object.assign(reply, { events: [event('exam', d(12))], rev: 2 })
  await syncNow(true)
  expect(woke).toBe(1)
  const after = rows()
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((k) => before.get(k) !== after.get(k))
  // The old row, the new row, and at most a neighbour whose "last row of the day" spacing moved.
  expect(changed).toContain(`event/${d(10)}:e:school:exam`)
  expect(changed).toContain(`event/${d(12)}:e:school:exam`)
  expect(changed.length).toBeLessThanOrEqual(4)
})

test('a slow logo never holds back a moved date', async () => {
  Object.assign(reply, { events: [event('exam', d(15))], rev: 3, logo: '/v1/orgs/school/logo/0123456789abcdef.png' })
  const done = syncNow(true)
  await Bun.sleep(30)
  expect(eventsOn(d(15)).some((f) => f.id === 'exam')).toBe(true)
  releaseLogo()
  await done
})
