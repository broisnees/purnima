/** The month grid model: which day sits in each cell, with its other-calendar date, tithi and holidays. */

import { panchang } from './astro'
import { adMonthLength, adToDay, bsMonthLength, bsToDay, dayToAd, dayToBs, weekday, bsMaxYear, BS_MIN_YEAR } from './bs'
import { BoundedCache } from './cache'
import { cacheStore } from '../state/storage'
import type { Festival } from './festivals'
import { eventsOn, isWorked, remoteVersion, tithiOverride } from './remote'

export interface Cell {
  readonly day: number
  readonly inMonth: boolean
  /** Primary calendar's day of month. */
  readonly num: number
  /** Other calendar's day of month. */
  readonly other: number
  /** True on the first of an other-calendar month, so the cell can show its name. */
  readonly otherFirst: boolean
  readonly otherMonth: number
  readonly tithi: number
  /** A weekly day off (Saturday in Nepal), drawn red. */
  readonly weekend: boolean
  /** All events, holidays first, including followed organisations. */
  readonly events: readonly Festival[]
  /** Any event that day is a public holiday or day off. */
  readonly holiday: boolean
  /** It would be a day off, but I marked it as a working day. */
  readonly worked: boolean
}

export interface MonthModel {
  /** Changes with the data too; for caches. */
  readonly key: string
  /** Which month this is, whatever its data: a sync does not change it. */
  readonly id: string
  readonly year: number
  /** 1–12 in the primary calendar. */
  readonly month: number
  readonly first: number
  readonly last: number
  readonly cells: readonly Cell[]
  readonly festivals: readonly Festival[]
}

export interface MonthRef {
  readonly y: number
  readonly m: number
}

export function addMonths(ref: MonthRef, n: number): MonthRef {
  const total = ref.y * 12 + (ref.m - 1) + n
  return { y: Math.floor(total / 12), m: (total % 12) + 1 }
}

export function monthOf(day: number, primary: 'bs' | 'ad'): MonthRef {
  const d = primary === 'bs' ? dayToBs(day) : dayToAd(day)
  return d === null ? { y: dayToAd(day).y + 57, m: 1 } : { y: d.y, m: d.m }
}

export function inRange(ref: MonthRef, primary: 'bs' | 'ad'): boolean {
  if (primary === 'ad') return ref.y >= 1914 && ref.y <= 2033
  return ref.y >= BS_MIN_YEAR && ref.y <= bsMaxYear()
}

const cache = new BoundedCache<string, MonthModel>(48)
const TITHI_PERSIST_MAX = 12

/** Reads or computes the immutable sunrise tithis for [start, start + count), cached compactly in MMKV. */
function sunriseTithis(start: number, count: number): Uint8Array {
  const key = `mt:v2:${start}:${count}`
  const store = cacheStore()
  const raw = store.getString(key)
  if (raw !== undefined && raw.length === count) {
    const out = new Uint8Array(count)
    for (let i = 0; i < count; i++) out[i] = raw.charCodeAt(i) - 65
    return out
  }
  const out = new Uint8Array(count)
  let encoded = ''
  for (let i = 0; i < count; i++) {
    const t = panchang(start + i).tithi
    out[i] = t
    encoded += String.fromCharCode(65 + t)
  }
  try {
    store.set(key, encoded)
    const rawIdx = store.getString('mt:keys')
    const keys: string[] = rawIdx ? (JSON.parse(rawIdx) as string[]) : []
    const next = [...keys.filter((k) => k !== key), key]
    while (next.length > TITHI_PERSIST_MAX) {
      const old = next.shift()
      if (old !== undefined) store.remove(old)
    }
    store.set('mt:keys', JSON.stringify(next))
  } catch {}
  return out
}

/** Builds (or returns the cached) grid for a month. About 1 ms cold, mostly the 42 tithis. */
export function monthModel(ref: MonthRef, primary: 'bs' | 'ad', weekStart: number, weekend: number): MonthModel {
  const key = `${primary}:${ref.y}:${ref.m}:${weekStart}:${weekend}:${remoteVersion()}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const first = primary === 'bs' ? bsToDay(ref.y, ref.m, 1) : adToDay(ref.y, ref.m, 1)
  const len = primary === 'bs' ? bsMonthLength(ref.y, ref.m) : adMonthLength(ref.y, ref.m)
  const last = first + len - 1
  const lead = (weekday(first) - weekStart + 7) % 7
  const rows = Math.ceil((lead + len) / 7)
  const start = first - lead
  const monthFestivals: Festival[] = []
  const listed = new Set<string>()
  const count = rows * 7
  const tithis = sunriseTithis(start, count)
  const cells: Cell[] = []
  for (let i = 0; i < count; i++) {
    const day = start + i
    const ad = dayToAd(day)
    const bs = dayToBs(day)
    const num = primary === 'bs' ? (bs?.d ?? 0) : ad.d
    const other = primary === 'bs' ? ad.d : (bs?.d ?? 0)
    const events = eventsOn(day)
    const weekly = (weekend & (1 << weekday(day))) !== 0
    const mine = isWorked(day)
    if (day >= first && day <= last) {
      for (const f of events) {
        // List multi-day events once in the month summary.
        if (f.id !== undefined && listed.has(f.id)) continue
        monthFestivals.push(f)
        if (f.id !== undefined) listed.add(f.id)
      }
    }
    cells.push({
      day,
      inMonth: day >= first && day <= last,
      num,
      other,
      otherFirst: other === 1,
      otherMonth: primary === 'bs' ? ad.m : (bs?.m ?? 1),
      tithi: tithiOverride(day) ?? tithis[i]!,
      weekend: weekly && !mine,
      events,
      holiday: events.some(f => f.holiday),
      worked: mine && (weekly || events.some(f => f.worked)),
    })
  }
  const model: MonthModel = { key, id: `${primary}:${ref.y}:${ref.m}`, year: ref.y, month: ref.m, first, last, cells, festivals: monthFestivals }
  cache.set(key, model)
  return model
}
