import { expect, test } from 'bun:test'
import { adToDay, bsToDay } from '../../src/lib/bs'
import { parseCsv } from '../src/csv'
import { festivalKey, festivalKeys, parseDay } from '../src/dates'
import { HttpError } from '../src/http'
import { parseEvent } from '../src/validate'

const fails = (fn: () => unknown) => expect(fn).toThrow(HttpError)

test('parseDay reads day numbers, bs: and ad: strings', () => {
  expect(parseDay('bs:2083-09-15', 'start')).toBe(bsToDay(2083, 9, 15))
  expect(parseDay('BS:2083-9-1', 'start')).toBe(bsToDay(2083, 9, 1))
  expect(parseDay('ad:2026-12-30', 'start')).toBe(adToDay(2026, 12, 30))
  expect(parseDay(20000, 'start')).toBe(20000)
  expect(parseDay('20000', 'start')).toBe(20000)
})

test('parseDay rejects impossible and out-of-range dates', () => {
  fails(() => parseDay('bs:2083-13-01', 'start'))
  fails(() => parseDay('bs:2083-01-33', 'start'))
  fails(() => parseDay('bs:2200-01-01', 'start'))
  fails(() => parseDay('ad:2026-02-30', 'start'))
  fails(() => parseDay('2083-09-15', 'start'))
  fails(() => parseDay(1.5, 'start'))
  fails(() => parseDay(undefined, 'start'))
  fails(() => parseDay(-999999, 'start'))
})

test('parseEvent validates every field', () => {
  const ok = parseEvent({ title: ' Exams ', start: 'bs:2083-04-15', end: 'bs:2083-04-21', icon: 'pencil', color: '#AABBCC' }, false)
  expect(ok).toMatchObject({ title: 'Exams', holiday: false, repeat: 'none', color: '#aabbcc' })
  expect(ok.end - ok.start).toBe(6)
  expect(parseEvent({ title: 'One day', start: 'bs:2083-04-15' }, false).end).toBe(bsToDay(2083, 4, 15))
  fails(() => parseEvent({ title: '', start: 'bs:2083-04-15' }, false))
  fails(() => parseEvent({ title: 'x'.repeat(121), start: 'bs:2083-04-15' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-04-15', end: 'bs:2083-04-14' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', end: 'bs:2084-01-05' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', color: 'red' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', icon: 'rocket' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', repeat: 'weekly' }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', extra: 1 }, false))
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', hides: 'laxmi-puja' }, false))
  expect(parseEvent({ title: 'a', start: 'bs:2083-01-01', hides: 'laxmi-puja' }, true).hides).toBe('laxmi-puja')
  fails(() => parseEvent({ title: 'a', start: 'bs:2083-01-01', hides: 'not-a-festival' }, true))
})

test('festivalKey matches the documented examples', () => {
  expect(festivalKey('Laxmi Puja')).toBe('laxmi-puja')
  expect(festivalKey('Holi (hills)')).toBe('holi-hills')
  expect(festivalKey('Kushe Aunsi (Father’s Day)')).toBe('kushe-aunsi-fathers-day')
  expect(festivalKey("Women's Day")).toBe('womens-day')
  const keys = festivalKeys().map((f) => f.key)
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys).toContain('laxmi-puja')
})

test('parseCsv handles quotes, CRLF and blank lines', () => {
  const rows = parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n"multi\nline",3\n')
  expect(rows.map((r) => r.cells)).toEqual([['a', 'b'], ['x, "y"', '2'], ['multi\nline', '3']])
  expect(rows.map((r) => r.line)).toEqual([1, 2, 4])
  fails(() => parseCsv('a\n"open'))
})
