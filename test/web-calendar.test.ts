import { expect, mock, test } from 'bun:test'
import { adToDay, bsToDay } from '../src/lib/bs'

mock.module('nitro-mmkv', () => import('../server/worker/mmkv-stub'))
const { dayDetail, dayHash, month, parseDayHash } = await import('../server/web/calendar/data')

const day = bsToDay(2083, 9, 9)
const names = ['Udhauli Parva', 'Yomari Punhi', 'Jyapu Diwas', 'Dhanya Poornima']

test('Poush 9, 2083 in the web calendar', () => {
  expect(day).toBe(adToDay(2026, 12, 24))
  for (const primary of ['bs', 'ad'] as const) {
    const model = month(primary === 'bs' ? { y: 2083, m: 9 } : { y: 2026, m: 12 }, primary)
    const cell = model.cells.find((c) => c.day === day)!
    expect(cell.num).toBe(primary === 'bs' ? 9 : 24)
    expect(cell.other).toBe(primary === 'bs' ? 24 : 9)
    expect(cell.holiday).toBe(true)
    expect(cell.events.map((f) => f.en)).toEqual(names)
    expect(cell.events.filter((f) => f.holiday).map((f) => f.en)).toEqual(['Udhauli Parva'])
    expect(cell.tithi).toBe(14)
  }

  const d = dayDetail(day, 'bs', 'en', month({ y: 2083, m: 9 }, 'bs').cells.find((c) => c.day === day)!.events)
  expect(d.tithi).toBe('Mangsir Shukla Purnima')
  expect(d.weekday).toBe('Thursday')
  expect(d.holiday).toBe(true)
  expect(d.intervals.map((i) => [i.name, i.start, i.end])).toEqual([
    ['Shukla Purnima', 'Poush 8 · 11:03 AM', 'Poush 9 · 7:13 AM'],
    ['Krishna Pratipada', 'Poush 9 · 7:13 AM', 'Poush 10 · 3:23 AM'],
  ])

  const ne = dayDetail(day, 'bs', 'ne', d.events)
  expect(ne.intervals[0]!.name).toBe('शुक्ल पूर्णिमा')
  expect(ne.intervals[0]!.start).toBe('पुस ८ · बिहान ११:०३')
})

test('every month in range is a whole number of weeks and covers its days once', () => {
  for (const [primary, y0, y1] of [['bs', 2070, 2090], ['ad', 2015, 2033]] as const) {
    for (let y = y0; y <= y1; y++) {
      for (let m = 1; m <= 12; m++) {
        const model = month({ y, m }, primary)
        expect(model.cells.length % 7).toBe(0)
        expect(model.cells.filter((c) => c.inMonth).length).toBe(model.last - model.first + 1)
        expect(model.cells.find((c) => c.inMonth)!.num).toBe(1)
        for (let i = 1; i < model.cells.length; i++) expect(model.cells[i]!.day).toBe(model.cells[i - 1]!.day + 1)
      }
    }
  }
})

test('day hashes round-trip', () => {
  expect(dayHash(day, 'bs')).toBe('bs:2083-09-09')
  expect(dayHash(day, 'ad')).toBe('ad:2026-12-24')
  expect(parseDayHash('#bs:2083-09-09')).toEqual({ day, primary: 'bs' })
  expect(parseDayHash('ad:2026-12-24')).toEqual({ day, primary: 'ad' })
  expect(parseDayHash('#bs:2083-09-40')).toBeNull()
  expect(parseDayHash('#bs:1800-01-01')).toBeNull()
  expect(parseDayHash('#nope')).toBeNull()
})
