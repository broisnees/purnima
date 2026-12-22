import { expect, mock, test } from 'bun:test'
import { bsToDay, weekday } from '../src/lib/bs'
import { eventsOn, setRemote, setWorked } from '../src/lib/remote'
import { buildLunarMonth } from '../src/lib/lunar'
import { search, searchScope } from '../src/lib/search'
import type { WireEvent } from '../shared/api'

mock.module('nitro-mmkv', () => import('../server/worker/mmkv-stub'))
const { monthModel } = await import('../src/lib/month')

const SAT_SUN = 1 | 64
const udhauli = bsToDay(2083, 9, 9)
const cellOn = (day: number) => monthModel({ y: 2083, m: 9 }, 'bs', 0, SAT_SUN).cells.find((c) => c.day === day)!
const plain = (day: number) => ({ red: cellOn(day).weekend || cellOn(day).holiday, worked: cellOn(day).worked })

test('a public holiday marked as a working day keeps its events and loses the day off', () => {
  setRemote([], new Map())
  const names = eventsOn(udhauli).map((f) => f.en).sort()
  expect(plain(udhauli)).toEqual({ red: true, worked: false })
  setWorked(new Set([udhauli]))
  expect(plain(udhauli)).toEqual({ red: false, worked: true })
  expect(eventsOn(udhauli).map((f) => f.en).sort()).toEqual(names)
  expect(eventsOn(udhauli).some((f) => f.holiday)).toBe(false)
  expect(eventsOn(udhauli).some((f) => f.worked)).toBe(true)
  const model = monthModel({ y: 2083, m: 9 }, 'bs', 0, SAT_SUN)
  const lunar = buildLunarMonth(model, udhauli, udhauli, 'en', 'bs', SAT_SUN, new Map())
  const d = lunar.groups.flatMap((g) => g.days).find((x) => x.day === udhauli)!
  expect([d.weekend, d.holiday, d.worked]).toEqual([false, false, true])
  setWorked(new Set())
  expect(plain(udhauli)).toEqual({ red: true, worked: false })
})

test('it survives a sync and wins over an organisation, on that date only', () => {
  const start = bsToDay(2083, 9, 13)
  const brk = { id: 'x.1', start, end: start + 2, title: 'Winter break', holiday: true, repeat: 'none' } as unknown as WireEvent
  setWorked(new Set([start + 1]))
  setRemote([{ source: 'x', events: [brk] }], new Map())
  expect([0, 1, 2].map((i) => eventsOn(start + i).some((f) => f.holiday))).toEqual([true, false, true])
  setWorked(new Set())
  setRemote([], new Map())
})

test('a weekly day off can be worked; a normal day is never tagged', () => {
  let sat = bsToDay(2083, 9, 15)
  while (weekday(sat) !== 6) sat++
  let wed = bsToDay(2083, 9, 15)
  while (weekday(wed) !== 3 || eventsOn(wed).some((f) => f.holiday)) wed++
  setWorked(new Set([sat, wed]))
  expect(plain(sat)).toEqual({ red: false, worked: true })
  expect(plain(wed)).toEqual({ red: false, worked: false })
  setWorked(new Set())
})

test('"holidays" in search leaves out a day I work', () => {
  const has = () => search('holidays in poush', udhauli, searchScope(udhauli, 'bs', false)).events.some((h) => h.day === udhauli)
  expect(has()).toBe(true)
  setWorked(new Set([udhauli]))
  expect(has()).toBe(false)
  setWorked(new Set())
})

test('applying a mark and rebuilding the month stays under a frame', () => {
  setRemote([], new Map())
  cellOn(udhauli)
  const many = Array.from({ length: 500 }, (_, i) => udhauli - 250 + i)
  const t = performance.now()
  for (let i = 0; i < 20; i++) { setWorked(new Set(many)); cellOn(udhauli) }
  const ms = (performance.now() - t) / 20
  console.log(`mark + rebuild: ${ms.toFixed(2)} ms`)
  expect(ms).toBeLessThan(16)
  setWorked(new Set())
})
