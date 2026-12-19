/**
 * Pure lunar-cycle model for a displayed month: groups the month's days into Shukla (waxing) and
 * Krishna (waning) paksha fortnights, finds Purnima / Aunsi / Ekadashi milestones, detects
 * repeated (vriddhi) and skipped (kshaya) tithis, and prepares the focus day's panchang summary.
 *
 * Complexity is O(n) over the 29 to 32 days of the month, using cached per-year festival tables
 * and calling panchang() only once per paksha header plus once for the focus day.
 */

import { localSunriseMs, localSunsetMs, lunarMonthOfLunation, panchang, sunPlaceKey, tithiEndMs, tithiName, type Panchang } from './astro'
import { dateToDay, dayToAd, dayToBs, weekday } from './bs'
import { BoundedCache } from './cache'
import type { Festival } from './festivals'
import { adLabel, bsLabel, formatTime } from './format'
import { LUNAR_MONTHS, WEEKDAYS_SHORT, digits, relativeDays, tr, type Lang } from './i18n'
import type { MonthModel } from './month'
import { eventsForYear, tithiOverride } from './remote'
import type { AgendaItem } from '../state/agenda'

export type TithiBadge = 'purnima' | 'aunsi' | 'ekadashi' | 'normal'
export type TithiAnomaly = 'none' | 'repeated' | 'skipped'

export interface LunarMilestone {
  readonly day: number
  readonly tithi: number
  readonly kind: 'purnima' | 'aunsi' | 'ekadashi'
  readonly shukla: boolean
  readonly name: string
  readonly date: string
  readonly countdown?: string
}

export interface LunarDay {
  readonly day: number
  readonly tithi: number
  readonly shukla: boolean
  /** 1 to 15 within the paksha (15 is Purnima in Shukla, Aunsi in Krishna). */
  readonly step: number
  readonly badge: TithiBadge
  readonly anomaly: TithiAnomaly
  /** The skipped tithi index (0 to 29) when anomaly is 'skipped'. */
  readonly skippedTithi?: number
  readonly num: number
  readonly weekdayIndex: number
  readonly weekend: boolean
  readonly holiday: boolean
  readonly festivals: readonly Festival[]
  readonly agenda: readonly AgendaItem[]
  readonly isKey: boolean
}

export interface PakshaGroup {
  readonly key: string
  readonly shukla: boolean
  /** 1 to 12 lunar month index matching LUNAR_MONTHS[lang][lunarMonth - 1]. */
  readonly lunarMonth: number
  readonly adhik: boolean
  readonly firstDay: number
  readonly lastDay: number
  readonly days: readonly LunarDay[]
}

export interface LunarFocus {
  readonly day: number
  readonly tithi: number
  readonly shukla: boolean
  /** 1 to 15 within the fortnight. */
  readonly step: number
  readonly badge: TithiBadge
  readonly lunarMonth: number
  readonly adhik: boolean
  readonly sunriseMs: number
  readonly sunsetMs: number
  readonly transition: string
  readonly isToday: boolean
}

export interface LunarMonthModel {
  readonly focus: LunarFocus
  readonly milestones: readonly LunarMilestone[]
  readonly groups: readonly PakshaGroup[]
  readonly totalDays: number
  readonly keyCount: number
}

const COPY = {
  allDays: { en: 'All days', ne: 'सबै दिन' },
  keyDays: { en: 'Key days', ne: 'विशेष दिन' },
  lunarMonth: { en: 'Lunar month (amanta)', ne: 'अमान्त चन्द्रमास' },
  waxing: { en: 'Waxing', ne: 'बढ्दो चन्द्रमा' },
  waning: { en: 'Waning', ne: 'घट्दो चन्द्रमा' },
  vriddhi: { en: 'Repeated tithi', ne: 'वृद्धि तिथि' },
  kshaya: { en: 'Skipped', ne: 'क्षय' },
  adhik: { en: 'Adhik', ne: 'अधिक' },
  selected: { en: 'Selected', ne: 'छानिएको' },
  noKeyDays: { en: 'No key lunar days or events in this month', ne: 'यो महिनामा मुख्य तिथि वा कार्यक्रम छैनन्' },
} as const

export type LunarCopyKey = keyof typeof COPY

export function lunarCopy(key: LunarCopyKey, lang: Lang): string {
  return COPY[key][lang]
}

/** Approximate phase at the end of each 12 degree tithi, from Aunsi (0) to Purnima (1). */
const illumination = Array.from({ length: 30 }, (_, i) => (1 - Math.cos((i + 1) * Math.PI / 15)) / 2)

export function tithiIllumination(tithi: number): number {
  return illumination[((tithi % 30) + 30) % 30]!
}

export function tithiBadgeKind(tithi: number): TithiBadge {
  if (tithi === 14) return 'purnima'
  if (tithi === 29) return 'aunsi'
  if (tithi === 10 || tithi === 25) return 'ekadashi'
  return 'normal'
}

export function isKeyTithi(tithi: number): boolean {
  return tithiBadgeKind(tithi) !== 'normal'
}

export function lunarMonthLabel(lunarMonth: number, adhik: boolean, lang: Lang): string {
  const base = LUNAR_MONTHS[lang][lunarMonth - 1] ?? ''
  const month = adhik ? `${lunarCopy('adhik', lang)} ${base}` : base
  return `${lunarCopy('lunarMonth', lang)} · ${month}`
}

export function shortPrimaryDate(day: number, primary: 'bs' | 'ad', lang: Lang): string {
  return primary === 'bs' ? bsLabel(day, lang, false) : adLabel(day, lang, false)
}

export function shortOtherDate(day: number, primary: 'bs' | 'ad', lang: Lang): string {
  if (primary === 'bs') return adLabel(day, lang, false)
  const bs = dayToBs(day)
  return bs !== null ? bsLabel(day, lang, false) : ''
}

export function pakshaLabel(shukla: boolean, lang: Lang): string {
  return `${tr(shukla ? 'shukla' : 'krishna', lang)} ${tr('paksha', lang)}`
}

export function pakshaSpanLabel(firstDay: number, lastDay: number, primary: 'bs' | 'ad', lang: Lang): string {
  const first = shortPrimaryDate(firstDay, primary, lang)
  const last = primary === 'bs' ? dayToBs(lastDay)?.d : dayToAd(lastDay).d
  return firstDay === lastDay || last === undefined ? first : `${first} - ${digits(last, lang)}`
}

function countdown(days: number, lang: Lang): string {
  return relativeDays(days, lang)
}

/** A published correction can invalidate the computed boundary, so omit the time in that case. */
function transitionLabel(tithi: number, day: number, end: number | undefined, primary: 'bs' | 'ad', lang: Lang): string {
  const next = tithiName((tithi + 1) % 30, lang === 'ne')
  if (end === undefined) return lang === 'ne' ? `अर्को तिथि · ${next}` : `Next tithi · ${next}`
  const endDay = dateToDay(new Date(end))
  const date = endDay === day ? '' : `${shortPrimaryDate(endDay, primary, lang)} · `
  const time = formatTime(end, lang)
  // Past the change the next tithi has begun: "since" on today, "from" on an earlier day.
  if (Date.now() >= end) {
    const today = dateToDay(new Date()) === day
    if (lang === 'ne') return `${date}${time} देखि ${next}${today ? ' लागिसक्यो' : ''}`
    return `${date}${next} ${today ? 'since' : 'from'} ${time}`
  }
  return lang === 'ne' ? `${date}${time} देखि ${next}` : `${date}${next} starts at ${time}`
}

/** A published correction across Aunsi also moves the amanta month boundary. */
function monthAtSunrise(p: Panchang, tithi: number) {
  if (p.tithi === 29 && tithi === 0) return lunarMonthOfLunation(p.lunation + 1)
  if (p.tithi === 0 && tithi === 29) return lunarMonthOfLunation(p.lunation - 1)
  return p.month
}

const lunarMonthModelCache = new BoundedCache<string, LunarMonthModel>(12)

export function buildLunarMonth(
  model: MonthModel,
  today: number,
  selected: number,
  lang: Lang,
  primary: 'bs' | 'ad',
  weekend: number,
  agendaDays: ReadonlyMap<number, readonly AgendaItem[]>,
  dataKey = '',
): LunarMonthModel {
  const cacheKey = `${model.key}|${today}|${selected}|${lang}|${primary}|${weekend}|${dataKey}|${sunPlaceKey()}`
  const cached = lunarMonthModelCache.get(cacheKey)
  if (cached !== undefined) return cached
  const { first, last } = model

  // Group every festival and followed-org event for this month in one pass over at most two cached years.
  const byDay = new Map<number, Festival[]>()
  for (let y = dayToAd(first).y; y <= dayToAd(last).y; y++) {
    for (const f of eventsForYear(y)) {
      if (f.day < first || f.day > last) continue
      const list = byDay.get(f.day)
      if (list === undefined) byDay.set(f.day, [f])
      else list.push(f)
    }
  }

  // Previous day's tithi lets us spot repeated (vriddhi) or skipped (kshaya) tithis on day 1 too.
  let prevTithi: number | undefined
  for (const c of model.cells) {
    if (c.day === first - 1) {
      prevTithi = c.tithi
      break
    }
  }
  if (prevTithi === undefined) {
    prevTithi = tithiOverride(first - 1) ?? panchang(first - 1).tithi
  }

  const milestones: LunarMilestone[] = []
  const groups: {
    key: string
    shukla: boolean
    lunarMonth: number
    adhik: boolean
    firstDay: number
    lastDay: number
    days: LunarDay[]
  }[] = []

  let highlighted = false
  let totalDays = 0
  let keyCount = 0

  for (const c of model.cells) {
    if (!c.inMonth) continue
    totalDays++
    const day = c.day
    const tithi = c.tithi
    const shukla = tithi < 15
    const step = (tithi % 15) + 1
    const badge = tithiBadgeKind(tithi)

    const delta = (tithi - prevTithi + 30) % 30
    const anomaly: TithiAnomaly = delta === 0 ? 'repeated' : delta === 2 ? 'skipped' : 'none'
    const skippedTithi = delta === 2 ? (prevTithi + 1) % 30 : undefined
    prevTithi = tithi

    const events = byDay.get(day) ?? []
    const festivals = events.length < 2 ? events : events.filter(f => f.holiday).concat(events.filter(f => !f.holiday))
    const agenda = agendaDays.get(day) ?? []
    const wd = weekday(day)
    const isWknd = (weekend & (1 << wd)) !== 0
    const isHoliday = c.holiday || festivals.some((f) => f.holiday)
    const skippedKey = skippedTithi !== undefined && isKeyTithi(skippedTithi)
    const isKey = badge !== 'normal' || skippedKey || festivals.length > 0 || agenda.length > 0 || day === today
    if (isKey) keyCount++

    // One entry for a repeated tithi, even when the pair spans the month boundary.
    if (badge !== 'normal' && (day === first || anomaly !== 'repeated')) {
      const name = tithiName(tithi, lang === 'ne')
      const upcoming = !highlighted && day >= today && today >= first
      if (upcoming) highlighted = true
      milestones.push({
        day,
        tithi,
        kind: badge,
        shukla,
        name: badge === 'ekadashi' ? `${tr(shukla ? 'shukla' : 'krishna', lang)} ${name}` : name,
        date: `${WEEKDAYS_SHORT[lang][wd]} · ${shortPrimaryDate(day, primary, lang)}`,
        countdown: upcoming ? countdown(day - today, lang) : undefined,
      })
    }

    const lunarDay: LunarDay = {
      day,
      tithi,
      shukla,
      step,
      badge,
      anomaly,
      skippedTithi,
      num: c.num,
      weekdayIndex: wd,
      weekend: isWknd,
      holiday: isHoliday,
      festivals,
      agenda,
      isKey,
    }

    const cur = groups[groups.length - 1]
    if (cur === undefined || cur.shukla !== shukla) {
      const month = monthAtSunrise(panchang(day), tithi)
      groups.push({
        key: `${day}:${shukla ? 's' : 'k'}`,
        shukla,
        lunarMonth: month.amanta,
        adhik: month.adhik,
        firstDay: day,
        lastDay: day,
        days: [lunarDay],
      })
    } else {
      cur.lastDay = day
      cur.days.push(lunarDay)
    }
  }

  // Focus day for the hero card: the selected day when inside this month, else today when inside, else day 1.
  const focusDay = selected >= first && selected <= last
    ? selected
    : today >= first && today <= last
      ? today
      : first
  const fp = panchang(focusDay)
  const published = tithiOverride(focusDay)
  const focusTithi = published ?? fp.tithi
  const focusShukla = focusTithi < 15
  const focusMonth = monthAtSunrise(fp, focusTithi)
  const end = focusTithi === fp.tithi ? tithiEndMs(fp.sunriseMs) : undefined

  const focus: LunarFocus = {
    day: focusDay,
    tithi: focusTithi,
    shukla: focusShukla,
    step: (focusTithi % 15) + 1,
    badge: tithiBadgeKind(focusTithi),
    lunarMonth: focusMonth.amanta,
    adhik: focusMonth.adhik,
    sunriseMs: localSunriseMs(focusDay),
    sunsetMs: localSunsetMs(focusDay),
    transition: transitionLabel(focusTithi, focusDay, end, primary, lang),
    isToday: focusDay === today,
  }

  const result: LunarMonthModel = { focus, milestones, groups, totalDays, keyCount }
  lunarMonthModelCache.set(cacheKey, result)
  return result
}

export function anomalySummary(day: LunarDay, lang: Lang): string {
  if (day.anomaly === 'repeated') return lunarCopy('vriddhi', lang)
  if (day.anomaly === 'skipped' && day.skippedTithi !== undefined) {
    return `${lunarCopy('kshaya', lang)}: ${tithiName(day.skippedTithi, lang === 'ne')}`
  }
  return lang === 'ne' ? `तिथि ${digits(day.step, lang)}/१५` : `Tithi ${day.step} of 15`
}
