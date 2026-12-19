/**
 * The day's mood: a festival when one is on, otherwise Nepal's season. It picks the small mark in the
 * corner of the Day card and what drifts across it when tapped (snow in winter, lamps in Tihar).
 */

import { dayToBs } from './bs'
import { festivalKey, type Festival } from './festivals'
import type { IconName } from '../ui/Icon'

export interface Mood {
  readonly id: string
  /** The corner mark and the drifting particle. */
  readonly icon: IconName
  readonly color: string
  readonly label: { readonly en: string; readonly ne: string }
}

const DASHAIN = new Set(['ghatasthapana', 'fulpati', 'maha-ashtami', 'maha-navami', 'vijaya-dashami', 'dashain-ekadashi'])
const TIHAR = new Set(['kag-tihar', 'kukur-tihar', 'laxmi-puja', 'govardhan-puja', 'bhai-tika'])
const NEW_YEAR = new Set(['new-year-ad', 'nepali-new-year', 'tamu-lhosar'])
const HOLI = new Set(['holi-hills', 'holi-terai'])

const FESTIVE: { set: ReadonlySet<string>; mood: Mood }[] = [
  { set: DASHAIN, mood: { id: 'dashain', icon: 'plant-2', color: '#22a35a', label: { en: 'Dashain', ne: 'दशैं' } } },
  { set: TIHAR, mood: { id: 'tihar', icon: 'candle', color: '#f59e0b', label: { en: 'Tihar', ne: 'तिहार' } } },
  { set: NEW_YEAR, mood: { id: 'newyear', icon: 'sparkles', color: '#eab308', label: { en: 'New Year', ne: 'नयाँ वर्ष' } } },
  { set: HOLI, mood: { id: 'holi', icon: 'droplet', color: '#ec4899', label: { en: 'Holi', ne: 'होली' } } },
  { set: new Set(['christmas']), mood: { id: 'christmas', icon: 'snowflake', color: '#38bdf8', label: { en: 'Christmas', ne: 'क्रिसमस' } } },
]

// BS months 1 Baishakh to 12 Chaitra.
const SEASONS: { months: readonly number[]; mood: Mood }[] = [
  { months: [8, 9, 10], mood: { id: 'winter', icon: 'snowflake', color: '#38bdf8', label: { en: 'Winter', ne: 'हिउँद' } } },
  { months: [11, 12], mood: { id: 'spring', icon: 'flower', color: '#ec4899', label: { en: 'Spring', ne: 'वसन्त' } } },
  { months: [1, 2], mood: { id: 'summer', icon: 'sun-high', color: '#f59e0b', label: { en: 'Summer', ne: 'ग्रीष्म' } } },
  { months: [3, 4], mood: { id: 'monsoon', icon: 'droplet', color: '#0ea5e9', label: { en: 'Monsoon', ne: 'वर्षा' } } },
  { months: [5, 6, 7], mood: { id: 'autumn', icon: 'leaf', color: '#ea7a2b', label: { en: 'Autumn', ne: 'शरद' } } },
]

export function moodFor(day: number, festivals: readonly Festival[]): Mood | undefined {
  for (const f of festivals) {
    const key = festivalKey(f.en)
    const hit = FESTIVE.find((x) => x.set.has(key))
    if (hit !== undefined) return hit.mood
  }
  const bs = dayToBs(day)
  if (bs === null) return undefined
  return SEASONS.find((s) => s.months.includes(bs.m))?.mood
}
