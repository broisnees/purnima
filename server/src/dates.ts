import { adToDay, bsInRange, bsMaxYear, bsMonthLength, bsToDay, BS_MIN_YEAR, dayToAd, dayToBs } from '../../src/lib/bs'
import { NPT_OFFSET_MIN } from '../../src/lib/astro'
import { festivalsForYear } from '../../src/lib/festivals'
import { HttpError } from './http'

const DATE = /^(bs|ad):(\d{4})-(\d{1,2})-(\d{1,2})$/i

/** First and last day of the BS table, which grows when core publishes later years. */
export function dayRange(): { min: number; max: number } {
  const last = bsMaxYear()
  return { min: bsToDay(BS_MIN_YEAR, 1, 1), max: bsToDay(last, 12, bsMonthLength(last, 12)) }
}

/**
 * A day number from a day number, `"bs:2083-09-15"` or `"ad:2026-12-30"`. Every date must fall
 * inside the BS table the apps ship, or they could not draw it.
 */
export function parseDay(value: unknown, field: string): number {
  let day: number
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new HttpError(400, `${field}: day numbers are whole numbers`)
    day = value
  } else if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    day = Number(value.trim())
  } else if (typeof value === 'string') {
    const m = DATE.exec(value.trim())
    if (m === null) throw new HttpError(400, `${field}: expected a day number, "bs:YYYY-MM-DD" or "ad:YYYY-MM-DD"`)
    const [y, mo, d] = [Number(m[2]), Number(m[3]), Number(m[4])]
    if (mo < 1 || mo > 12) throw new HttpError(400, `${field}: month ${mo} is not 1 to 12`)
    if (m[1]!.toLowerCase() === 'bs') {
      if (!bsInRange(y)) throw new HttpError(400, `${field}: BS year ${y} is outside ${BS_MIN_YEAR} to ${bsMaxYear()}`)
      const len = bsMonthLength(y, mo)
      if (d < 1 || d > len) throw new HttpError(400, `${field}: BS ${y}-${mo} has ${len} days`)
      day = bsToDay(y, mo, d)
    } else {
      day = adToDay(y, mo, d)
      // Round-tripping catches 2026-02-30 and friends.
      const back = dayToAd(day)
      if (back.m !== mo || back.d !== d) throw new HttpError(400, `${field}: ${value} is not a real date`)
    }
  } else {
    throw new HttpError(400, `${field} is required`)
  }
  const { min, max } = dayRange()
  if (day < min || day > max) throw new HttpError(400, `${field}: outside the supported BS range`)
  return day
}

/** Today in Nepal, wherever the server runs. */
export const nepalToday = (now = Date.now()) => Math.floor((now + NPT_OFFSET_MIN * 60_000) / 86_400_000)

/** `"bs:2083-09-15"` for a day number, for messages and CSV. */
export function formatBs(day: number): string {
  const bs = dayToBs(day)
  return bs === null ? String(day) : `bs:${bs.y}-${String(bs.m).padStart(2, '0')}-${String(bs.d).padStart(2, '0')}`
}

/** Key of a computed festival: "Kushe Aunsi (Father’s Day)" -> "kushe-aunsi-fathers-day". */
export function festivalKey(en: string): string {
  return en
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface FestivalKey {
  readonly key: string
  readonly en: string
  readonly ne: string
}

let keys: readonly FestivalKey[] | null = null

/** Every computed festival, in calendar order. Two AD years cover each of them at least once. */
export function festivalKeys(): readonly FestivalKey[] {
  if (keys !== null) return keys
  const year = new Date().getUTCFullYear()
  const seen = new Map<string, FestivalKey>()
  for (const f of [...festivalsForYear(year), ...festivalsForYear(year + 1)]) {
    const key = festivalKey(f.en)
    if (!seen.has(key)) seen.set(key, { key, en: f.en, ne: f.ne })
  }
  keys = [...seen.values()]
  return keys
}
