import { expect, test } from 'bun:test'
import { tithiAtMs, panchang } from '../src/lib/astro'
import { adToDay, bsMonthLength, bsToDay, dayToAd, dayToBs } from '../src/lib/bs'
import { eventsOn, setRemote, tithiOverride } from '../src/lib/remote'
import { nepalStamp, tithiSpans } from '../src/lib/tithiTimes'
import { CORE_EDITION } from '../shared/api'

test('1970–2090 BS dates and all Nepal civil-day tithi intervals are continuous', () => {
  let day = bsToDay(1970, 1, 1)
  const first = day
  const seen = new Set<number>()
  let prev = -1
  for (let y = 1970; y <= 2090; y++) {
    for (let m = 1; m <= 12; m++) {
      for (let d = 1; d <= bsMonthLength(y, m); d++, day++) {
        const ad = dayToAd(day)
        const bs = dayToBs(day)
        if (adToDay(ad.y, ad.m, ad.d) !== day || bsToDay(y, m, d) !== day ||
          bs?.y !== y || bs.m !== m || bs.d !== d) throw Error('Date mismatch at ' + day)
        const spans = tithiSpans(day)
        const midnight = day * 86400000 - 345 * 60000
        if (spans[0]!.start > midnight || spans.at(-1)!.end < midnight + 86400000) throw Error('Missing span at ' + day)
        for (const [i, span] of spans.entries()) {
          if (span.end <= span.start || (i && spans[i-1]!.end !== span.start) ||
              tithiAtMs(span.start) !== span.tithi || tithiAtMs(span.end - 1) !== span.tithi ||
              tithiAtMs(span.end) !== (span.tithi + 1) % 30) throw Error('Bad interval at ' + day)
          seen.add(span.tithi)
        }
        const p = panchang(day)
        if (p.tithi !== tithiAtMs(p.sunriseMs)) throw Error('Wrong sunrise tithi at ' + day)
        const printed = tithiOverride(day) ?? p.tithi
        if (prev >= 0 && (printed - prev + 30) % 30 > 2) throw Error('Unexpected label jump at ' + day)
        prev = printed
      }
    }
  }
  expect(day - first).toBe(44196)
  expect(seen.size).toBe(30)
})

test('Mokshada Ekadashi crosses midnight and ends when Dwadashi begins', () => {
  const day = bsToDay(2083, 9, 5)
  const spans = tithiSpans(day)
  expect(spans.map(s => s.tithi)).toEqual([10, 11])
  expect(nepalStamp(spans[0]!.start, 'bs', 'en')).toBe('Poush 4 · 10:25 PM')
  expect(nepalStamp(spans[0]!.end, 'ad', 'en')).toBe('Dec 20 · 8:30 PM')
  expect(spans[0]!.end).toBe(spans[1]!.start)
  expect(tithiSpans(day + 1)[0]).toEqual(spans[1]!)
  expect(tithiSpans(day + 4).map(s => s.tithi)).toEqual([14, 15])
  expect(tithiSpans(day + 21).map(s => s.tithi)).toEqual([1, 2])
})

test('observance dates can differ from each other and from the sunrise label', () => {
  const names = (m: number, d: number) => eventsOn(bsToDay(2083, m, d)).map(f => f.en)
  expect(names(3, 26)).toContain('Yogini Ekadashi Vrata (Smarta)')
  expect(names(3, 27)).toContain('Yogini Ekadashi Vrata (Vaishnava)')
  expect(names(6, 31)).toContain('Fulpati')
  expect(names(7, 21)).toContain('Kag Tihar')
  expect(names(7, 22)).toContain('Kukur Tihar')
  expect(names(7, 22)).toContain('Laxmi Puja')
  expect(names(12, 7)).toContain('Holi (Hills)')
  expect(names(12, 8)).toContain('Holi (Terai)')
  expect(names(12, 23)).toContain('Ghode Jatra')
  expect(eventsOn(bsToDay(2050, 2, 15)).map(f => f.en)).not.toContain('Ganatantra Diwas')
})

test('a current feed can withdraw a bundled correction', () => {
  try {
    setRemote([{source: 'core', events: []}], new Map(), CORE_EDITION)
    expect(tithiOverride(bsToDay(2083, 9, 26))).toBeUndefined()
    expect(eventsOn(bsToDay(2083, 9, 5))).toHaveLength(0)
  } finally {
    setRemote([], new Map())
  }
})
