/**
 * Nepal's holidays and festivals for a Gregorian year.
 *
 * Fixed-date days come from the BS or AD calendar. Lunar festivals come from the amanta lunar
 * month and the tithi at the moment the festival is observed (sunrise for most, sunset for
 * evening pujas). A skipped tithi falls to the first day past it; a repeated one keeps the first.
 */

import {
  jdFromMs, lunarMonthOfLunation, lunationAt, newMoonJde, msFromJd, panchang, sunriseMs, sunsetMs,
} from './astro'
import { adToDay, bsTableVersion, bsToDay, dayToBs } from './bs'
import { BoundedCache } from './cache'
// The sync server shares these rules but has no native storage.
interface FestivalStore {
  getString(key: string): string | undefined
  set(key: string, value: string): void
  remove(key: string): void
}
let cacheStore: (() => FestivalStore) | undefined
export function setFestivalStore(getStore: () => FestivalStore) {
  cacheStore = getStore
}

export interface Festival {
  readonly day: number
  readonly en: string
  readonly ne: string
  /** Public holiday (red in the grid). */
  readonly holiday: boolean
  /** A holiday on a day I marked as a working day; `holiday` is then false. */
  readonly worked?: boolean
  /** Where it came from: undefined for the computed calendar, `core`, or an organisation slug. */
  readonly source?: string
  /** Server event id, for remote events. */
  readonly id?: string
  readonly icon?: string
  /** `#rrggbb`. */
  readonly color?: string
  readonly note?: string
  /** Part of a multi-day event (a school break). */
  readonly span?: boolean
}

/** Stable key of a computed festival, used by the server to replace it: "Holi (Hills)" → `holi-hills`. */
export function festivalKey(en: string): string {
  return en.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** `pradosh`: the tithi at sunset, preferring the later of two such evenings. */
type Rule = 'sunrise' | 'sunset' | 'pradosh'

interface LunarDef {
  /** Amanta month, 1 = Chaitra. */
  readonly month: number
  /** 0–29 */
  readonly tithi: number
  readonly rule: Rule
  readonly en: string
  readonly ne: string
  readonly holiday: boolean
  /** Days after the matched day (Holi in the Terai is the day after the hills). */
  readonly offset?: number
}

const LUNAR: readonly LunarDef[] = [
  { month: 1, tithi: 8, rule: 'sunrise', en: 'Ram Navami', ne: 'रामनवमी', holiday: true },
  { month: 2, tithi: 14, rule: 'sunrise', en: 'Buddha Jayanti', ne: 'बुद्ध जयन्ती', holiday: true },
  { month: 2, tithi: 14, rule: 'sunrise', en: 'Ubhauli Parva', ne: 'उभौली पर्व', holiday: false },
  { month: 2, tithi: 14, rule: 'sunrise', en: 'Chandi Purnima', ne: 'चण्डी पूर्णिमा', holiday: false },
  { month: 5, tithi: 14, rule: 'sunrise', en: 'Janai Purnima', ne: 'जनै पूर्णिमा', holiday: true },
  { month: 5, tithi: 14, rule: 'sunrise', en: 'Raksha Bandhan', ne: 'रक्षा बन्धन', holiday: false },
  { month: 5, tithi: 14, rule: 'sunrise', en: 'Kwati Punhi', ne: 'क्वाँटी पुन्ही', holiday: false },
  { month: 5, tithi: 15, rule: 'sunrise', en: 'Gai Jatra', ne: 'गाईजात्रा', holiday: false },
  { month: 5, tithi: 22, rule: 'sunrise', en: 'Krishna Janmashtami', ne: 'कृष्ण जन्माष्टमी', holiday: true },
  { month: 5, tithi: 29, rule: 'sunrise', en: 'Kushe Aunsi (Father’s Day)', ne: 'कुशे औंसी (बुबाको मुख हेर्ने दिन)', holiday: false },
  { month: 6, tithi: 2, rule: 'sunrise', en: 'Hartalika Teej', ne: 'हरितालिका तीज', holiday: true },
  { month: 6, tithi: 4, rule: 'sunrise', en: 'Rishi Panchami', ne: 'ऋषि पञ्चमी', holiday: false },
  { month: 6, tithi: 13, rule: 'sunrise', en: 'Indra Jatra', ne: 'इन्द्रजात्रा', holiday: false },
  { month: 7, tithi: 0, rule: 'sunrise', en: 'Ghatasthapana', ne: 'घटस्थापना', holiday: true },
  { month: 7, tithi: 6, rule: 'sunrise', en: 'Fulpati', ne: 'फूलपाती', holiday: true },
  { month: 7, tithi: 7, rule: 'sunrise', en: 'Maha Ashtami', ne: 'महाअष्टमी', holiday: true },
  { month: 7, tithi: 8, rule: 'sunrise', en: 'Maha Navami', ne: 'महानवमी', holiday: true },
  { month: 7, tithi: 9, rule: 'sunrise', en: 'Vijaya Dashami', ne: 'विजया दशमी', holiday: true },
  { month: 7, tithi: 10, rule: 'sunrise', en: 'Dashain Ekadashi', ne: 'पापाङ्कुशा एकादशी', holiday: true },
  { month: 7, tithi: 14, rule: 'sunset', en: 'Kojagrat Purnima', ne: 'कोजाग्रत पूर्णिमा', holiday: true },
  { month: 7, tithi: 29, rule: 'pradosh', en: 'Kag Tihar', ne: 'काग तिहार', holiday: false, offset: -2 }, // two days before Laxmi Puja
  { month: 7, tithi: 29, rule: 'pradosh', en: 'Kukur Tihar', ne: 'कुकुर तिहार', holiday: true, offset: -1 }, // the day before Laxmi Puja
  { month: 7, tithi: 29, rule: 'pradosh', en: 'Laxmi Puja', ne: 'लक्ष्मी पूजा', holiday: true },
  { month: 8, tithi: 0, rule: 'sunrise', en: 'Govardhan Puja', ne: 'गोवर्धन पूजा', holiday: true },
  { month: 8, tithi: 0, rule: 'sunrise', en: 'Mha Puja', ne: 'म्ह पूजा', holiday: false },
  { month: 8, tithi: 1, rule: 'sunrise', en: 'Bhai Tika', ne: 'भाइटीका', holiday: true },
  { month: 8, tithi: 5, rule: 'sunset', en: 'Chhath Parva', ne: 'छठ पर्व', holiday: true },
  { month: 9, tithi: 14, rule: 'sunrise', en: 'Udhauli Parva', ne: 'उधौली पर्व', holiday: true },
  { month: 9, tithi: 14, rule: 'sunrise', en: 'Yomari Punhi', ne: 'योमरी पुन्ही', holiday: false },
  { month: 9, tithi: 14, rule: 'sunrise', en: 'Jyapu Diwas', ne: 'ज्यापु दिवस', holiday: false },
  { month: 9, tithi: 14, rule: 'sunrise', en: 'Dhanya Poornima', ne: 'धान्य पूर्णिमा', holiday: false },
  { month: 11, tithi: 4, rule: 'sunrise', en: 'Basanta Panchami', ne: 'वसन्त पञ्चमी (सरस्वती पूजा)', holiday: false },
  { month: 11, tithi: 28, rule: 'sunset', en: 'Maha Shivaratri', ne: 'महाशिवरात्रि', holiday: true },
  { month: 12, tithi: 14, rule: 'sunset', en: 'Holi (Hills)', ne: 'होली (पहाड)', holiday: true },
  { month: 12, tithi: 14, rule: 'sunset', en: 'Holi (Terai)', ne: 'होली (तराई)', holiday: true, offset: 1 },
  { month: 12, tithi: 29, rule: 'sunrise', en: 'Ghode Jatra', ne: 'घोडेजात्रा', holiday: false },
]

// Avoid backdating modern civic days to years before their establishment.
const FIRST_BS: Record<string, number> = {
  'Loktantra Diwas': 2063, 'Ganatantra Diwas': 2065, 'Sambidhan Diwas': 2072,
  'Prajatantra Diwas': 2007, 'Shahid Diwas': 1997, 'Ropain Diwas': 2061, 'Jyapu Diwas': 2061,
}
const FIRST_AD: Record<string, number> = {
  'Earth Day': 1970, 'World Environment Day': 1973, 'International Yoga Day': 2015,
  'International Mountain Day': 2003, 'International Everest Day': 2008,
}

const BS_FIXED: readonly { m: number; d: number; en: string; ne: string; holiday: boolean }[] = [
  { m: 1, d: 1, en: 'Nepali New Year', ne: 'नयाँ वर्ष', holiday: true },
  { m: 1, d: 11, en: 'Loktantra Diwas', ne: 'लोकतन्त्र दिवस', holiday: true },
  { m: 2, d: 15, en: 'Ganatantra Diwas', ne: 'गणतन्त्र दिवस', holiday: true },
  { m: 3, d: 15, en: 'Ropain Diwas', ne: 'असार १५ (धान दिवस)', holiday: false },
  { m: 6, d: 3, en: 'Sambidhan Diwas', ne: 'संविधान दिवस', holiday: true },
  { m: 9, d: 15, en: 'Tamu Lhosar', ne: 'तमु ल्होसार', holiday: true },
  { m: 9, d: 27, en: 'Prithvi Jayanti', ne: 'पृथ्वी जयन्ती', holiday: true },
  { m: 10, d: 1, en: 'Maghe Sankranti', ne: 'माघे संक्रान्ति', holiday: true },
  { m: 10, d: 16, en: 'Shahid Diwas', ne: 'सहिद दिवस', holiday: false },
  { m: 11, d: 7, en: 'Prajatantra Diwas', ne: 'प्रजातन्त्र दिवस', holiday: true },
]

const AD_FIXED: readonly { m: number; d: number; en: string; ne: string; holiday: boolean }[] = [
  { m: 1, d: 1, en: 'New Year (AD)', ne: 'अंग्रेजी नयाँ वर्ष', holiday: false },
  { m: 3, d: 8, en: 'Women’s Day', ne: 'नारी दिवस', holiday: true },
  { m: 5, d: 1, en: 'Labour Day', ne: 'मजदुर दिवस', holiday: true },
  { m: 12, d: 25, en: 'Christmas', ne: 'क्रिसमस', holiday: true },
  // International observances: shown with their own icon, never a day off.
  { m: 2, d: 14, en: 'Valentine’s Day', ne: 'भ्यालेन्टाइन डे', holiday: false },
  { m: 4, d: 22, en: 'Earth Day', ne: 'पृथ्वी दिवस', holiday: false },
  { m: 5, d: 29, en: 'International Everest Day', ne: 'अन्तर्राष्ट्रिय सगरमाथा दिवस', holiday: false },
  { m: 6, d: 5, en: 'World Environment Day', ne: 'विश्व वातावरण दिवस', holiday: false },
  { m: 6, d: 21, en: 'International Yoga Day', ne: 'अन्तर्राष्ट्रिय योग दिवस', holiday: false },
  { m: 12, d: 11, en: 'International Mountain Day', ne: 'अन्तर्राष्ट्रिय पर्वत दिवस', holiday: false },
]

function tithiOn(day: number, rule: Rule): number {
  return panchang(day, rule === 'sunrise' ? sunriseMs(day) : sunsetMs(day)).tithi
}

const lunarCache = new BoundedCache<string, number>(512)

function lunarDay(k: number, def: LunarDef): number {
  const key = `${k}:${def.month}:${def.tithi}:${def.rule}`
  let day = lunarCache.get(key)
  if (day === undefined) {
    day = matchDay(k, def)
    if (def.rule === 'pradosh' && tithiOn(day + 1, def.rule) === def.tithi) day++
    lunarCache.set(key, day)
  }
  return day + (def.offset ?? 0)
}

function matchDay(k: number, def: LunarDef): number {
  // Work in Nepal civil days, independent of the device time zone. Unwrap the
  // previous/next lunation so a skipped Aunsi cannot slip several days into Shukla.
  const start = Math.floor(msFromJd(newMoonJde(k)) / 86400000 + 345 / 1440)
  let day = start + def.tithi
  const relative = (d: number) => {
    const t = tithiOn(d, def.rule)
    if (d <= start + 2 && t >= 27) return t - 30
    if (d >= start + 26 && t <= 3) return t + 30
    return t
  }
  while (day > start && relative(day - 1) >= def.tithi) day--
  while (day < start + 31 && relative(day) < def.tithi) day++
  return day
}

const yearCache = new BoundedCache<number, readonly Festival[]>(16)
const FEST_PERSIST_MAX = 8

/** Drops cached years after the BS month table changed. */
export function clearFestivalCache() {
  yearCache.clear()
}

function readPersistedYear(year: number): readonly Festival[] | undefined {
  const key = `fest:v4:${bsTableVersion()}:${year}`
  try {
    const raw = cacheStore?.().getString(key)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as Festival[]
    if (!Array.isArray(parsed)) return undefined
    return parsed
  } catch {
    return undefined
  }
}

function persistYear(year: number, list: readonly Festival[]) {
  if (!cacheStore) return
  const store = cacheStore()
  const key = `fest:v4:${bsTableVersion()}:${year}`
  try {
    store.set(key, JSON.stringify(list))
    const rawIdx = store.getString('fest:keys')
    const keys: string[] = rawIdx ? (JSON.parse(rawIdx) as string[]) : []
    const next = [...keys.filter((k) => k !== key), key]
    while (next.length > FEST_PERSIST_MAX) {
      const old = next.shift()
      if (old !== undefined) store.remove(old)
    }
    store.set('fest:keys', JSON.stringify(next))
  } catch {}
}

/** Every listed festival in a Gregorian year, sorted by day. Cached in memory and MMKV per year. */
export function festivalsForYear(year: number): readonly Festival[] {
  const hit = yearCache.get(year)
  if (hit !== undefined) return hit
  const persisted = readPersistedYear(year)
  if (persisted !== undefined) {
    yearCache.set(year, persisted)
    return persisted
  }
  const first = adToDay(year, 1, 1)
  const last = adToDay(year + 1, 1, 1) - 1
  const out: Festival[] = []
  for (const f of AD_FIXED) {
    if (year < (FIRST_AD[f.en] ?? 0)) continue
    out.push({ day: adToDay(year, f.m, f.d), en: f.en, ne: f.ne, holiday: f.holiday })
  }
  const bsFirst = dayToBs(first)
  if (bsFirst !== null) {
    for (const by of [bsFirst.y, bsFirst.y + 1]) {
      for (const f of BS_FIXED) {
        if (by < (FIRST_BS[f.en] ?? 0)) continue
        const day = bsToDay(by, f.m, f.d)
        if (day >= first && day <= last && dayToBs(day)?.y === by) out.push({ day, en: f.en, ne: f.ne, holiday: f.holiday })
      }
    }
  }
  const k0 = lunationAt(jdFromMs(Date.UTC(year, 0, 1)) - 31)
  for (let k = k0; k < k0 + 15; k++) {
    const month = lunarMonthOfLunation(k)
    if (month.adhik) continue
    for (const def of LUNAR) {
      if (def.month !== month.amanta) continue
      const day = lunarDay(k, def)
      if ((dayToBs(day)?.y ?? 0) < (FIRST_BS[def.en] ?? 0)) continue
      if (day >= first && day <= last) out.push({ day, en: def.en, ne: def.ne, holiday: def.holiday })
    }
  }
  out.sort((a, b) => a.day - b.day)
  yearCache.set(year, out)
  persistYear(year, out)
  return out
}

/** Festivals between two day numbers, inclusive. */
export function festivalsBetween(from: number, to: number, yearOf: (day: number) => number): Festival[] {
  const out: Festival[] = []
  for (let y = yearOf(from); y <= yearOf(to); y++) {
    for (const f of festivalsForYear(y)) if (f.day >= from && f.day <= to) out.push(f)
  }
  return out
}
