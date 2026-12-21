/**
 * The web calendar's data layer: the app's own month model, tithi labels, observances and tithi
 * intervals, with nothing recomputed here. The page imports this; test/web-calendar.test.ts checks it.
 */
import { tithiName } from '../../../src/lib/astro'
import { BS_MIN_YEAR, bsMaxYear, dayToAd, dayToBs, weekday } from '../../../src/lib/bs'
import type { Festival } from '../../../src/lib/festivals'
import { type Lang, tr, WEEKDAYS } from '../../../src/lib/i18n'
import { addMonths, inRange, monthModel, monthOf, type MonthModel, type MonthRef } from '../../../src/lib/month'
import { patroDate } from '../../../src/lib/tithiRepeat'
import { nepalStamp, tithiSpans } from '../../../src/lib/tithiTimes'

export type Primary = 'bs' | 'ad'
export type { Lang, MonthModel, MonthRef }
export { addMonths, inRange, monthOf }

/** Sunday first, Saturday off: the week the app shows by default. */
export const WEEK_START = 0
export const WEEKEND = 1 << 6

/** One month of cells, cached by the app's month model (one pass over at most 42 days). */
export function month(ref: MonthRef, primary: Primary): MonthModel {
  return monthModel(ref, primary, WEEK_START, WEEKEND)
}

/** Years the month and year pickers offer. */
export function yearRange(primary: Primary): readonly [number, number] {
  return primary === 'bs' ? [BS_MIN_YEAR, bsMaxYear()] : [1914, 2033]
}

/** "Shukla Purnima", "Krishna Pratipada". */
export function tithiTitle(tithi: number, lang: Lang): string {
  return `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(tithi, lang === 'ne')}`
}

export interface Interval {
  readonly tithi: number
  readonly name: string
  readonly start: string
  readonly end: string
  readonly startMs: number
  readonly endMs: number
}

export interface DayDetail {
  readonly day: number
  readonly weekday: string
  /** Printed tithi label with its lunar month: "Mangsir Shukla Purnima". */
  readonly tithi: string
  readonly events: readonly Festival[]
  readonly holiday: boolean
  readonly weekend: boolean
  /** Every tithi touching the Nepal civil date, with its start and end in Nepal time. */
  readonly intervals: readonly Interval[]
}

/** The day panel: computed on demand for one day, never for the whole month. */
export function dayDetail(day: number, primary: Primary, lang: Lang, events: readonly Festival[]): DayDetail {
  const intervals = tithiSpans(day).map((s) => ({
    tithi: s.tithi,
    name: tithiTitle(s.tithi, lang),
    start: nepalStamp(s.start, primary, lang),
    end: nepalStamp(s.end, primary, lang),
    startMs: s.start,
    endMs: s.end,
  }))
  return {
    day,
    weekday: WEEKDAYS[lang][weekday(day)]!,
    tithi: patroDate(day, lang).full,
    events,
    holiday: events.some((f) => f.holiday),
    weekend: (WEEKEND & (1 << weekday(day))) !== 0,
    intervals,
  }
}

/** Day number of a hash like `bs:2083-09-09` or `ad:2026-12-24`, or null. */
export function parseDayHash(hash: string): { day: number; primary: Primary } | null {
  const m = /^#?(bs|ad):(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(hash)
  if (m === null) return null
  const primary = m[1] as Primary
  const y = Number(m[2])
  const mo = Number(m[3])
  const d = Number(m[4])
  if (mo < 1 || mo > 12 || d < 1 || !inRange({ y, m: mo }, primary)) return null
  const model = month({ y, m: mo }, primary)
  const day = model.first + d - 1
  return day > model.last ? null : { day, primary }
}

export function dayHash(day: number, primary: Primary): string {
  const p = primary === 'bs' ? dayToBs(day) : dayToAd(day)
  if (p === null) return ''
  return `${primary}:${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}
