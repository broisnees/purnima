import { AD_MONTHS, AD_MONTHS_SHORT, BS_MONTHS, WEEKDAYS, WEEKDAYS_SHORT, digits, relativeMinutes, tr, type Lang } from './i18n'
import { dateToDay, dayToAd, dayToBs } from './bs'

export function formatTime(ms: number, lang: Lang): string {
  const d = new Date(ms)
  return formatClock(d.getHours(), d.getMinutes(), lang)
}

export function formatClock(h: number, m: number, lang: Lang): string {
  if (lang === 'ne') {
    const part = h < 4 ? 'राति' : h < 12 ? 'बिहान' : h < 16 ? 'दिउँसो' : h < 19 ? 'बेलुका' : 'राति'
    return `${part} ${digits(((h + 11) % 12) + 1, lang)}:${digits(String(m).padStart(2, '0'), lang)}`
  }
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function bsLabel(day: number, lang: Lang, withYear = false): string {
  const b = dayToBs(day)
  if (b === null) return ''
  const s = `${BS_MONTHS[lang][b.m - 1]} ${digits(b.d, lang)}`
  return withYear ? `${s}, ${digits(b.y, lang)}` : s
}

export function adLabel(day: number, lang: Lang, withYear = false): string {
  const a = dayToAd(day)
  const s = lang === 'en' ? `${AD_MONTHS_SHORT[a.m - 1]} ${a.d}` : `${AD_MONTHS.ne[a.m - 1]} ${digits(a.d, lang)}`
  return withYear ? `${s}, ${digits(a.y, lang)}` : s
}

/** "Today", "Tomorrow", "Yesterday" or "Sat · Poush 6". */
export function dayLabel(day: number, today: number, lang: Lang, primary: 'bs' | 'ad'): string {
  if (day === today) return tr('today', lang)
  if (day === today + 1) return tr('tomorrow', lang)
  if (day === today - 1) return tr('yesterday', lang)
  const wd = WEEKDAYS_SHORT[lang][(((day + 4) % 7) + 7) % 7]
  // The year shows once the day is in another year, so next year's "Poush 6" never reads as this month's.
  const otherYear = primary === 'bs' ? dayToBs(day)?.y !== dayToBs(today)?.y : dayToAd(day).y !== dayToAd(today).y
  return `${wd}, ${primary === 'bs' ? bsLabel(day, lang, otherYear) : adLabel(day, lang, otherYear)}`
}

export function weekdayName(day: number, lang: Lang): string {
  return WEEKDAYS[lang][(((day + 4) % 7) + 7) % 7]!
}

/** "Tomorrow · 7:00 PM" */
export function whenLabel(ms: number, lang: Lang, primary: 'bs' | 'ad', now = Date.now()): string {
  const day = dateToDay(new Date(ms))
  return `${dayLabel(day, dateToDay(new Date(now)), lang, primary)} · ${formatTime(ms, lang)}`
}

export function relativeLabel(ms: number, lang: Lang, now = Date.now()): string {
  const diff = Math.round((ms - now) / 60000)
  return Math.abs(diff) < 1440 ? relativeMinutes(diff, lang) : ''
}

export function otherRangeLabel(first: number, last: number, primary: 'bs' | 'ad', lang: Lang): string {
  if (primary === 'bs') {
    const a = dayToAd(first)
    const b = dayToAd(last)
    const am = lang === 'en' ? AD_MONTHS_SHORT : AD_MONTHS[lang]
    if (a.y === b.y) return `${am[a.m - 1]} – ${am[b.m - 1]} ${digits(b.y, lang)}`
    return `${am[a.m - 1]} ${digits(a.y, lang)} – ${am[b.m - 1]} ${digits(b.y, lang)}`
  }
  const a = dayToBs(first)
  const b = dayToBs(last)
  if (a === null || b === null) return ''
  const bm = BS_MONTHS[lang]
  if (a.y === b.y) return `${bm[a.m - 1]} – ${bm[b.m - 1]} ${digits(b.y, lang)}`
  return `${bm[a.m - 1]} ${digits(a.y, lang)} – ${bm[b.m - 1]} ${digits(b.y, lang)}`
}
