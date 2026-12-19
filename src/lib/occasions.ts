/**
 * Occasions: the big festivals and days that recolour the app while they last, and ten of them
 * carry a one-shot effect (snow at Christmas, lamps in Tihar, colour at Holi). Windows come from the
 * computed festival calendar, so they follow the lunar dates year to year.
 */

import { adToDay, bsTableVersion, dayToAd } from './bs'
import { BoundedCache } from './cache'
import { festivalKey, festivalsForYear } from './festivals'
import type { IconName } from '../ui/Icon'

type Text = { readonly en: string; readonly ne: string }

/** primary, primaryText, primarySoft */
type Accent = readonly [string, string, string]

export type EffectKind = 'fall' | 'rise' | 'burst' | 'drift' | 'kites'

export interface Effect {
  readonly kind: EffectKind
  readonly icons: readonly IconName[]
  readonly colors: readonly string[]
  /** A gift box waits at the bottom after the effect; opening it bursts confetti and shows the greeting. */
  readonly gift?: boolean
}

export interface Occasion {
  readonly id: string
  readonly name: Text
  readonly greeting: Text
  readonly icon: IconName
  readonly color: string
  readonly light: Accent
  readonly dark: Accent
  readonly effect?: Effect
  /** Festival keys: the window runs from `lead` days before the first to the last. */
  readonly from?: string
  readonly to?: string
  readonly lead?: number
  /** Fixed Gregorian window [month, day] to [month, day], for days the festival list doesn't hold. */
  readonly ad?: readonly [number, number, number, number]
  /** Computed Gregorian date (Easter). */
  readonly adOf?: (year: number) => readonly [number, number]
  readonly nepali: boolean
}

/** Easter Sunday, Gregorian (Meeus/Jones/Butcher). */
function easter(y: number): readonly [number, number] {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return [month, day]
}

export const OCCASIONS: readonly Occasion[] = [
  // Nepali, with effects
  {
    id: 'dashain', nepali: true, name: { en: 'Dashain', ne: 'दशैं' },
    greeting: { en: 'Happy Dashain! May the tika and jamara bring you blessings.', ne: 'विजया दशमीको हार्दिक शुभकामना! टीका र जमराले आशीर्वाद ल्याओस्।' },
    icon: 'plant-2', color: '#d97706', from: 'ghatasthapana', to: 'kojagrat-purnima',
    light: ['#b4231b', '#9f1f18', '#fbe9e6'], dark: ['#e0453a', '#ff8a7f', '#3a1412'],
    effect: { kind: 'kites', icons: [], colors: ['#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#db2777'] },
  },
  {
    id: 'tihar', nepali: true, name: { en: 'Tihar', ne: 'तिहार' },
    greeting: { en: 'Happy Tihar! May the lights of the diyo fill your home.', ne: 'शुभ दीपावली! दियोको उज्यालोले घर भरियोस्।' },
    icon: 'candle', color: '#f59e0b', from: 'kag-tihar', to: 'bhai-tika', lead: 1,
    light: ['#c2410c', '#a8380a', '#fdeee3'], dark: ['#f97316', '#fdba74', '#33190a'],
    effect: { kind: 'rise', icons: ['candle-fill', 'flower-fill', 'sparkles-fill'], colors: ['#f59e0b', '#fb923c', '#facc15'] },
  },
  {
    id: 'holi', nepali: true, name: { en: 'Holi', ne: 'होली' },
    greeting: { en: 'Happy Holi! Bura na mano, Holi hai.', ne: 'होलीको शुभकामना! बुरा न मानो, होली है।' },
    icon: 'droplet', color: '#ec4899', from: 'holi-hills', to: 'holi-terai', lead: 1,
    light: ['#c026d3', '#a21caf', '#fae8fc'], dark: ['#d946ef', '#f0abfc', '#341038'],
    effect: { kind: 'burst', icons: ['droplet-fill'], colors: ['#ec4899', '#22c55e', '#eab308', '#3b82f6', '#a855f7', '#f97316'] },
  },
  {
    id: 'nepali-new-year', nepali: true, name: { en: 'Nepali New Year', ne: 'नयाँ वर्ष' },
    greeting: { en: 'Happy Nepali New Year! Naya barsha ko shubhakamana.', ne: 'नयाँ वर्षको हार्दिक शुभकामना!' },
    icon: 'sparkles', color: '#dc143c', from: 'nepali-new-year', to: 'nepali-new-year',
    light: ['#c8102e', '#b00e28', '#fbe7ea'], dark: ['#dc143c', '#ff7088', '#3a1119'],
    effect: { kind: 'burst', icons: ['star-fill', 'sparkles-fill'], colors: ['#dc143c', '#2563eb', '#facc15', '#ffffff'], gift: true },
  },
  {
    id: 'buddha-jayanti', nepali: true, name: { en: 'Buddha Jayanti', ne: 'बुद्ध जयन्ती' },
    greeting: { en: 'Happy Buddha Jayanti. Peace to all beings.', ne: 'बुद्ध जयन्तीको शुभकामना। सबैमा शान्ति होस्।' },
    icon: 'flower', color: '#eab308', from: 'buddha-jayanti', to: 'buddha-jayanti', lead: 1,
    light: ['#b45309', '#9a4708', '#fbf0dc'], dark: ['#eab308', '#fde047', '#2f2508'],
    effect: { kind: 'rise', icons: ['candle-fill', 'flower-fill'], colors: ['#facc15', '#fde68a', '#f9a8d4', '#ffffff'] },
  },
  // Nepali, theme only
  {
    id: 'teej', nepali: true, name: { en: 'Teej', ne: 'तीज' },
    greeting: { en: 'Happy Teej!', ne: 'तीजको शुभकामना!' },
    icon: 'heart', color: '#e11d48', from: 'hartalika-teej', to: 'rishi-panchami', lead: 2,
    light: ['#be123c', '#a50f34', '#fde6eb'], dark: ['#e11d48', '#fb7194', '#3a1019'],
  },
  {
    id: 'chhath', nepali: true, name: { en: 'Chhath', ne: 'छठ' },
    greeting: { en: 'Happy Chhath! Pranam to the rising sun.', ne: 'छठ पर्वको शुभकामना!' },
    icon: 'sunrise', color: '#ea580c', from: 'chhath-parva', to: 'chhath-parva', lead: 3,
    light: ['#c2410c', '#a8380a', '#fdeee3'], dark: ['#ea580c', '#fdba74', '#33190a'],
  },
  {
    id: 'lhosar', nepali: true, name: { en: 'Lhosar', ne: 'ल्होसार' },
    greeting: { en: 'Happy Lhosar! Tashi delek.', ne: 'ल्होसारको शुभकामना! ताशी देलेक।' },
    icon: 'mountain', color: '#0d9488', from: 'tamu-lhosar', to: 'tamu-lhosar',
    light: ['#0f766e', '#0c6660', '#dff3f0'], dark: ['#14b8a6', '#5eead4', '#0b2a27'],
  },
  {
    id: 'shivaratri', nepali: true, name: { en: 'Maha Shivaratri', ne: 'महाशिवरात्रि' },
    greeting: { en: 'Har Har Mahadev! Happy Shivaratri.', ne: 'हर हर महादेव! महाशिवरात्रिको शुभकामना।' },
    icon: 'trident', color: '#6366f1', from: 'maha-shivaratri', to: 'maha-shivaratri',
    light: ['#4338ca', '#3730a3', '#e8e7fb'], dark: ['#6366f1', '#a5b4fc', '#1c1c3c'],
  },
  {
    id: 'janai-purnima', nepali: true, name: { en: 'Janai Purnima', ne: 'जनै पूर्णिमा' },
    greeting: { en: 'Happy Janai Purnima and Raksha Bandhan!', ne: 'जनै पूर्णिमा तथा रक्षाबन्धनको शुभकामना!' },
    icon: 'om', color: '#ca8a04', from: 'janai-purnima', to: 'gai-jatra',
    light: ['#a16207', '#8a5406', '#fbf2d9'], dark: ['#eab308', '#fde047', '#2f2508'],
  },
  {
    id: 'janmashtami', nepali: true, name: { en: 'Krishna Janmashtami', ne: 'कृष्ण जन्माष्टमी' },
    greeting: { en: 'Happy Krishna Janmashtami!', ne: 'कृष्ण जन्माष्टमीको शुभकामना!' },
    icon: 'feather', color: '#0284c7', from: 'krishna-janmashtami', to: 'krishna-janmashtami',
    light: ['#0369a1', '#075985', '#e0f0fa'], dark: ['#0ea5e9', '#7dd3fc', '#0b2533'],
  },
  {
    id: 'saraswati', nepali: true, name: { en: 'Saraswati Puja', ne: 'सरस्वती पूजा' },
    greeting: { en: 'Happy Saraswati Puja! Wishing you wisdom.', ne: 'सरस्वती पूजाको शुभकामना! विद्या बुद्धि प्राप्त होस्।' },
    icon: 'book', color: '#ca8a04', from: 'basanta-panchami', to: 'basanta-panchami',
    light: ['#a16207', '#8a5406', '#fbf2d9'], dark: ['#eab308', '#fde047', '#2f2508'],
  },
  {
    id: 'indra-jatra', nepali: true, name: { en: 'Indra Jatra', ne: 'इन्द्रजात्रा' },
    greeting: { en: 'Happy Indra Jatra!', ne: 'इन्द्रजात्राको शुभकामना!' },
    icon: 'mask', color: '#be123c', from: 'indra-jatra', to: 'indra-jatra', lead: 1,
    light: ['#9f1239', '#88102f', '#fbe4ea'], dark: ['#e11d48', '#fb7194', '#3a1019'],
  },
  {
    id: 'maghe-sankranti', nepali: true, name: { en: 'Maghe Sankranti', ne: 'माघे संक्रान्ति' },
    greeting: { en: 'Happy Maghe Sankranti!', ne: 'माघे संक्रान्तिको शुभकामना!' },
    icon: 'sun', color: '#d97706', from: 'maghe-sankranti', to: 'maghe-sankranti',
    light: ['#b45309', '#9a4708', '#fbf0dc'], dark: ['#f59e0b', '#fcd34d', '#2f2208'],
  },
  // English, with effects
  {
    id: 'christmas', nepali: false, name: { en: 'Christmas', ne: 'क्रिसमस' },
    greeting: { en: 'Merry Christmas! Wishing you joy and warmth.', ne: 'मेरी क्रिसमस! खुसी र न्यानोपनको शुभकामना।' },
    icon: 'christmas-tree', color: '#16a34a', ad: [12, 20, 12, 26],
    light: ['#15803d', '#116b33', '#e2f3e7'], dark: ['#16a34a', '#5fe08f', '#0d2618'],
    effect: { kind: 'fall', icons: ['snowflake', 'snowflake', 'star-fill'], colors: ['#ffffff', '#e0f2fe', '#bae6fd'], gift: true },
  },
  {
    id: 'new-year', nepali: false, name: { en: 'New Year', ne: 'नयाँ वर्ष (अंग्रेजी)' },
    greeting: { en: 'Happy New Year! Here is to a great year ahead.', ne: 'नयाँ अंग्रेजी वर्षको शुभकामना!' },
    icon: 'confetti', color: '#eab308', ad: [12, 31, 1, 1],
    light: ['#a16207', '#8a5406', '#fbf2d9'], dark: ['#eab308', '#fde047', '#2f2508'],
    effect: { kind: 'burst', icons: ['star-fill', 'sparkles-fill', 'circle'], colors: ['#facc15', '#f472b6', '#60a5fa', '#34d399', '#ffffff'], gift: true },
  },
  {
    id: 'valentines', nepali: false, name: { en: "Valentine's Day", ne: 'भ्यालेन्टाइन डे' },
    greeting: { en: "Happy Valentine's Day! Spread the love.", ne: 'भ्यालेन्टाइन डेको शुभकामना! माया बाँड्नुहोस्।' },
    icon: 'heart', color: '#e11d48', from: 'valentines-day', to: 'valentines-day',
    light: ['#db2777', '#be185d', '#fce7f0'], dark: ['#ec4899', '#f9a8d4', '#37111f'],
    effect: { kind: 'rise', icons: ['heart-fill'], colors: ['#e11d48', '#f43f5e', '#ec4899', '#fb7185'] },
  },
  {
    id: 'halloween', nepali: false, name: { en: 'Halloween', ne: 'ह्यालोविन' },
    greeting: { en: 'Happy Halloween! Boo.', ne: 'ह्यालोविनको शुभकामना!' },
    icon: 'pumpkin-scary', color: '#ea580c', ad: [10, 31, 10, 31],
    light: ['#c2410c', '#a8380a', '#fdeee3'], dark: ['#f97316', '#fdba74', '#33190a'],
    effect: { kind: 'drift', icons: ['bat', 'ghost-2-fill', 'pumpkin-scary', 'bat'], colors: ['#f97316', '#a855f7', '#e5e7eb'] },
  },
  {
    id: 'easter', nepali: false, name: { en: 'Easter', ne: 'इस्टर' },
    greeting: { en: 'Happy Easter!', ne: 'इस्टरको शुभकामना!' },
    icon: 'egg', color: '#a855f7', adOf: easter,
    light: ['#7c3aed', '#6d28d9', '#efe8fd'], dark: ['#a855f7', '#d8b4fe', '#2a1440'],
    effect: { kind: 'fall', icons: ['egg-fill', 'egg-fill', 'butterfly-fill', 'flower-fill'], colors: ['#f9a8d4', '#a5b4fc', '#86efac', '#fde68a', '#c4b5fd'] },
  },
]

const byId = new Map(OCCASIONS.map((o) => [o.id, o]))

export function occasionById(id: string): Occasion | undefined {
  return byId.get(id)
}

/** Windows for one Gregorian year, as [first day, last day, occasion], bounded and invalidated with the BS table. */
const cache = new BoundedCache<string, readonly (readonly [number, number, Occasion])[]>(16)

function windows(year: number): readonly (readonly [number, number, Occasion])[] {
  const key = `${bsTableVersion()}:${year}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const days = new Map<string, number>()
  for (const f of festivalsForYear(year)) {
    const k = festivalKey(f.en)
    if (!days.has(k)) days.set(k, f.day)
  }
  const out: (readonly [number, number, Occasion])[] = []
  for (const o of OCCASIONS) {
    if (o.ad !== undefined) {
      const [m1, d1, m2, d2] = o.ad
      const start = adToDay(year, m1, d1)
      const end = m2 < m1 ? adToDay(year + 1, m2, d2) : adToDay(year, m2, d2)
      out.push([start, end, o])
      // A window that crosses New Year also covers the first days of this year.
      if (m2 < m1) out.push([adToDay(year - 1, m1, d1), adToDay(year, m2, d2), o])
    } else if (o.adOf !== undefined) {
      const [m, d] = o.adOf(year)
      const day = adToDay(year, m, d)
      out.push([day - 2, day, o])
    } else if (o.from !== undefined) {
      const a = days.get(o.from)
      const b = days.get(o.to ?? o.from)
      if (a !== undefined && b !== undefined && b >= a) out.push([a - (o.lead ?? 0), b, o])
    }
  }
  cache.set(key, out)
  return out
}

/** The occasion on this day, if any. The shorter window wins when two overlap (New Year inside Christmas week). */
export function occasionOn(day: number): Occasion | undefined {
  const ad = dayToAd(day)
  let best: readonly [number, number, Occasion] | undefined
  // Only late December can touch an early-January lead window from the next year.
  const list = ad.m === 12 && ad.d >= 25 ? [...windows(ad.y), ...windows(ad.y + 1)] : windows(ad.y)
  for (const w of list) {
    if (day < w[0] || day > w[1]) continue
    if (best === undefined || w[1] - w[0] < best[1] - best[0]) best = w
  }
  return best?.[2]
}

/** The next first day of this occasion on or after `day`, for the test page. */
export function nextStart(o: Occasion, day: number): number | undefined {
  const y = dayToAd(day).y
  for (const yy of [y, y + 1, y + 2]) {
    const w = windows(yy).filter((x) => x[2] === o && x[1] >= day).sort((a, b) => a[0] - b[0])[0]
    if (w !== undefined) return Math.max(w[0], day)
  }
  return undefined
}
