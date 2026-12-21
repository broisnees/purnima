/**
 * Repeats that follow the lunar date: "every Shukla Ekadashi" or "every year on Poush Shukla
 * Dashami", the way birthdays by tithi and shraddha are kept.
 *
 * The rule matches the patro: a tithi belongs to the day whose sunrise falls in it. A skipped
 * (kshaya) tithi is kept on the day it begins, and a tithi that spans two sunrises (vriddhi) on
 * the first of them. A yearly repeat skips adhik months and lands in the regular month.
 *
 * Work is per lunation, not per day: about 13 lunar month lookups a year and a handful of
 * sunrise checks for each match.
 */

import { lunarMonthOfLunation, msFromJd, newMoonJde, panchang, tithiName } from './astro'
import { dateToDay, dayToAd } from './bs'
import { LUNAR_MONTHS, tr, type Lang } from './i18n'
import { tithiOverride } from './remote'

const SYNODIC = 29.530588861

export interface TithiKey {
  /** 0 to 29: 0 Shukla Pratipada, 14 Purnima, 29 Aunsi. */
  readonly tithi: number
  /** Amanta month, 1 Chaitra to 12 Falgun. */
  readonly month: number
  readonly adhik: boolean
  readonly lunation: number
}

/** Tithi at sunrise (a published correction wins) and the lunar month it belongs to. */
export function tithiKey(day: number): TithiKey {
  const p = panchang(day)
  const tithi = tithiOverride(day) ?? p.tithi
  // A correction across Aunsi also moves the month boundary.
  const lunation = p.tithi === 29 && tithi === 0 ? p.lunation + 1 : p.tithi === 0 && tithi === 29 ? p.lunation - 1 : p.lunation
  const m = lunarMonthOfLunation(lunation)
  return { tithi, month: m.amanta, adhik: m.adhik, lunation }
}

/** The day tithi `t` is kept in lunation `k`. */
export function dayOfTithi(k: number, t: number): number {
  const center = dateToDay(new Date(msFromJd(newMoonJde(k) + ((t + 0.5) * SYNODIC) / 30)))
  for (let d = center - 2; d <= center + 2; d++) {
    const key = tithiKey(d)
    if (key.tithi === t && key.lunation === k) return d
  }
  // Kshaya: no sunrise falls in it, so it is kept on the day it begins.
  const before = (t + 29) % 30
  const after = (t + 1) % 30
  for (let d = center - 2; d <= center + 2; d++) {
    if (tithiKey(d).tithi === before && tithiKey(d + 1).tithi === after) return d
  }
  return center
}

function atDay(day: number, hour: number, minute: number): number {
  const { y, m, d } = dayToAd(day)
  return new Date(y, m - 1, d, hour, minute, 0, 0).getTime()
}

export type TithiMode = 'month' | 'year' | 'paksha'

/** What a lunar repeat keeps: a tithi (0 to 29) and, for yearly ones, the amanta month (1 to 12). */
export interface LunarTarget {
  readonly tithi: number
  readonly month: number
}

/**
 * Days on or after `fromDay` that keep `target`: once a year in its month, once a lunar month, or
 * in both pakshas ("every Ekadashi" is Shukla and Krishna Ekadashi).
 */
export function tithiDays(target: LunarTarget, mode: TithiMode, fromDay: number, count: number): number[] {
  const tithis = mode === 'paksha' ? [target.tithi % 15, (target.tithi % 15) + 15] : [target.tithi]
  const out: number[] = []
  let k = tithiKey(fromDay).lunation - 1
  for (let guard = 0; out.length < count && guard < count * 14 + 30; guard++, k++) {
    if (mode === 'year') {
      const m = lunarMonthOfLunation(k)
      if (m.amanta !== target.month || m.adhik) continue
    }
    for (const t of tithis) {
      const day = dayOfTithi(k, t)
      if (day >= fromDay) out.push(day)
    }
  }
  return out.sort((x, y) => x - y).slice(0, count)
}

/**
 * The first `count` times strictly after `afterMs`, for a reminder first due at `startMs`. The
 * target is stored with the reminder; older reminders derive it from their first day.
 */
export function tithiOccurrences(startMs: number, mode: TithiMode, afterMs: number, count: number, target?: LunarTarget): number[] {
  const start = new Date(startMs)
  const hour = start.getHours()
  const minute = start.getMinutes()
  const startDay = dateToDay(start)
  const key = target ?? tithiKey(startDay)
  const from = Math.max(startDay, dateToDay(new Date(afterMs)))
  const out: number[] = []
  for (const day of tithiDays(key, mode, from, count + 2)) {
    const ms = atDay(day, hour, minute)
    if (ms > afterMs && out.length < count) out.push(ms)
  }
  return out
}

/** "Shukla Dashami", or just "Purnima" / "Aunsi", which name their own paksha. */
export function tithiPhrase(tithi: number, lang: Lang): string {
  const name = tithiName(tithi, lang === 'ne')
  if (tithi === 14 || tithi === 29) return name
  return `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${name}`
}

/**
 * The month name a patro prints for this tithi. Months are stored amanta (new moon to new moon);
 * Nepali patros name the Krishna paksha after the next month (purnimanta), so a shraddha reads
 * the way it is printed.
 */
export function patroMonth(target: LunarTarget): number {
  return target.tithi >= 15 ? (target.month % 12) + 1 : target.month
}

// The full printed date keeps the paksha even for Purnima and Aunsi.
export function patroDate(day: number, lang: Lang) {
  const key = tithiKey(day)
  const name = LUNAR_MONTHS[lang][patroMonth(key) - 1]!
  const lunar = key.adhik ? tr('adhikMonth', lang, name) : name
  const paksha = tr(key.tithi < 15 ? 'shukla' : 'krishna', lang)
  const full = `${lunar} ${paksha} ${tithiName(key.tithi, lang === 'ne')}`
  return { lunar, paksha, full, tithi: key.tithi }
}

/** The stored amanta month for a month picked by its patro name. */
export function amantaFromPatro(month: number, tithi: number): number {
  return tithi >= 15 ? ((month + 10) % 12) + 1 : month
}

/** "Poush Shukla Dashami": what a yearly tithi repeat keeps. */
export function tithiYearPhrase(day: number, lang: Lang): string {
  const key = tithiKey(day)
  return `${LUNAR_MONTHS[lang][patroMonth(key) - 1] ?? ''} ${tithiPhrase(key.tithi, lang)}`
}

/** "Every year · Poush Shukla Dashami", "Every Ekadashi", "Every month · Purnima". */
export function lunarRepeatPhrase(target: LunarTarget, mode: TithiMode, lang: Lang): string {
  if (mode === 'paksha') {
    const name = tithiName(target.tithi % 15, lang === 'ne')
    const both = target.tithi % 15 === 14 ? (lang === 'ne' ? 'पूर्णिमा र औंसी' : 'Purnima and Aunsi') : name
    return lang === 'ne' ? `हरेक ${both}` : `Every ${both}`
  }
  if (mode === 'month') return `${tr('monthlyTithi', lang)} · ${tithiPhrase(target.tithi, lang)}`
  return `${tr('yearlyTithi', lang)} · ${LUNAR_MONTHS[lang][patroMonth(target) - 1] ?? ''} ${tithiPhrase(target.tithi, lang)}`
}
