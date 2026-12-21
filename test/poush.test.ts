import { expect, mock, test } from 'bun:test'
import { CORE_EDITION } from '../shared/api'
import core from '../server/core/core.json'
import { parseCore } from '../server/src/core'
import { adToDay, bsToDay } from '../src/lib/bs'
import { eventsOn, setRemote } from '../src/lib/remote'
import { patroDate } from '../src/lib/tithiRepeat'
import { buildLunarMonth } from '../src/lib/lunar'
import { yearIndex } from '../src/lib/search'

mock.module('nitro-mmkv', () => import('../server/worker/mmkv-stub'))
const { monthModel } = await import('../src/lib/month')
const day = bsToDay(2083, 9, 9)
const names = ['Udhauli Parva', 'Yomari Punhi', 'Jyapu Diwas', 'Dhanya Poornima']

// Zero-based printed tithi labels for Poush 2083.
const tithis = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 21,
  22, 23, 24, 25, 26, 27, 28, 29, 0, 1, 2, 2, 3, 4, 5,
]

for (const synced of [false, true]) {
  test(`Poush 2083 in BS, AD, lunar and search (${synced ? 'synced' : 'offline'})`, () => {
    const data = parseCore(core)
    setRemote(synced ? [{ source: 'core', events: data.events }] : [],
      new Map(synced ? data.tithis.map(r => [r.day, r.tithi]) : []), synced ? CORE_EDITION : 0)
    expect(day).toBe(adToDay(2026, 12, 24))
    expect(patroDate(day, 'en').full).toBe('Mangsir Shukla Purnima')
    expect(patroDate(day + 1, 'en').full).toBe('Poush Krishna Dwitiya')
    expect(eventsOn(day - 1).map(f => f.en)).toEqual(['Dattatreya Jayanti'])
    expect(eventsOn(day).map(f => f.en)).toEqual(names)
    expect(eventsOn(day).every(f => f.ne !== f.en)).toBe(true)
    expect(yearIndex(2026).events.filter(e => e.f.day === day).map(e => e.f.en)).toEqual(names)
    for (const primary of ['bs', 'ad'] as const) {
      const model = monthModel(primary === 'bs' ? { y: 2083, m: 9 } : { y: 2026, m: 12 }, primary, 0, 64)
      const cell = model.cells.find(c => c.day === day)!
      expect(cell.holiday).toBe(true)
      expect(cell.events.map(f => f.en)).toEqual(names)
      expect(model.festivals.filter(f => f.day === day).map(f => f.en)).toEqual(names)
      const lunar = buildLunarMonth(model, day, day, 'en', primary, 64, new Map())
      expect(lunar.focus.lunarMonth).toBe(9)
      const days = lunar.groups.flatMap(g => g.days)
      expect(days.find(d => d.day === day)?.festivals.map(f => f.en)).toEqual(names)
      if (primary === 'bs') {
        expect(days.map(d => d.tithi)).toEqual(tithis)
        expect(days[26]?.anomaly).toBe('repeated')
        expect(days.map(d => d.festivals.length)).toEqual([
          1,1,1,0,2,2,0,1,4,1,0,0,0,0,2,1,3,0,1,0,2,0,1,2,0,0,2,0,1,0,
        ])
      }
    }
  })
}
