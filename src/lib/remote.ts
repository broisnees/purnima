/**
 * The calendar the app shows: the computed one, corrected and extended by synced data.
 *
 * - Core events from the server can hide a computed festival in a BS year and replace it.
 * - Followed organisations add their holidays and events, in their colour and icon.
 * - Days I marked myself (an exam, leave) come first on their day.
 * - Days I marked as working days lose their holiday, whoever published it.
 * - Tithi overrides replace the computed tithi on a day where the published panchang differs.
 *
 * Everything here is in memory and cached per Gregorian year; `setRemote` swaps it in one step
 * and bumps a version so the month cache and screens rebuild once.
 */

import core from '../../server/core/core.json'
import { CORE_EDITION, type WireEvent } from '../../shared/api'
import { adMonthLength, adToDay, bsMonthLength, bsToDay, dayToAd, dayToBs } from './bs'
import { BoundedCache } from './cache'
import { festivalKey, festivalsForYear, type Festival } from './festivals'

export interface SourceEvents {
  readonly source: string
  /** Fallback colour for events without their own. */
  readonly color?: string
  readonly events: readonly WireEvent[]
}

// The checked-in calendar is also the offline baseline. Resolve dates after applying
// synced BS month lengths. Use the same stable IDs as server/src/core.ts.
function bundledDay(date: string): number {
  const [year, month, day] = date.slice(3).split('-').map(Number)
  return date.startsWith('bs:') ? bsToDay(year!, month!, day!) : adToDay(year!, month!, day!)
}

let sources: readonly SourceEvents[] = []
/** `bsYear:key` of computed festivals replaced by core events. */
let hidden = new Set<string>()
let tithis = new Map<number, number>()
let worked: ReadonlySet<number> = new Set()
/** Days I marked myself, by day. */
let mine: ReadonlyMap<number, readonly Festival[]> = new Map()
let version = 0
const cache = new BoundedCache<number, readonly Festival[]>(16)
const byDayCache = new BoundedCache<number, ReadonlyMap<number, readonly Festival[]>>(16)

export function remoteVersion(): number {
  return version
}

export function setRemote(next: readonly SourceEvents[], tithiRows: ReadonlyMap<number, number>, edition = 0) {
  const offline = edition < CORE_EDITION
  const events = new Map<string, WireEvent>()
  for (const row of offline ? core.events : []) {
    const start = bundledDay(row.start)
    const id = 'core.' + row.id
    events.set(id, {
      ...row, id, start, end: start, holiday: row.holiday ?? false,
      repeat: row.repeat === 'yearly-bs' ? 'yearly-bs' : 'none',
    })
  }
  for (const source of next) {
    if (source.source === 'core') for (const event of source.events) events.set(event.id, event)
  }
  sources = [{ source: 'core', events: [...events.values()] }, ...next.filter(s => s.source !== 'core')]
  hidden = new Set()
  for (const s of sources) {
    if (s.source !== 'core') continue
    for (const e of s.events) {
      const y = dayToBs(e.start)?.y
      if (e.hides !== undefined && y !== undefined) hidden.add(`${y}:${e.hides}`)
    }
  }
  tithis = new Map()
  if (offline) for (const [date, t] of Object.entries(core.tithis)) tithis.set(bundledDay(date), t)
  for (const [day, value] of tithiRows) tithis.set(day, value)
  cache.clear()
  byDayCache.clear()
  version++
}

/** Replaces the days I marked myself. */
export function setMine(days: ReadonlyMap<number, readonly Festival[]>) {
  mine = days
  cache.clear()
  byDayCache.clear()
  version++
}

/** Replaces the days I work whatever the calendar says. */
export function setWorked(days: ReadonlySet<number>) {
  worked = days
  cache.clear()
  byDayCache.clear()
  version++
}

export function isWorked(day: number): boolean {
  return worked.has(day)
}

/** The published tithi for a day, when it differs from the computed one. */
export function tithiOverride(day: number): number | undefined {
  return tithis.get(day)
}

/** First day of each occurrence of an event that can touch [first, last]. */
function occurrenceStarts(e: WireEvent, first: number, last: number): number[] {
  if (e.repeat === 'none') return [e.start]
  const out: number[] = []
  if (e.repeat === 'yearly-ad') {
    const a = dayToAd(e.start)
    for (let y = dayToAd(first).y - 1; y <= dayToAd(last).y; y++) {
      if (adToDay(y, a.m, 1) < e.start - 31) continue
      out.push(adToDay(y, a.m, Math.min(a.d, adMonthLength(y, a.m))))
    }
    return out
  }
  const b = dayToBs(e.start)
  const from = dayToBs(first)?.y
  const to = dayToBs(last)?.y
  if (b === null || from === undefined || to === undefined) return [e.start]
  for (let y = Math.max(b.y, from - 1); y <= to; y++) out.push(bsToDay(y, b.m, Math.min(b.d, bsMonthLength(y, b.m))))
  return out
}

/** The calendar's events in a Gregorian year: computed festivals plus synced ones, sorted by day. */
export function eventsForYear(year: number): readonly Festival[] {
  const hit = cache.get(year)
  if (hit !== undefined) return hit
  const first = adToDay(year, 1, 1)
  const last = adToDay(year + 1, 1, 1) - 1
  const out: Festival[] = []
  for (const f of festivalsForYear(year)) {
    if (hidden.size > 0 && hidden.has(`${dayToBs(f.day)?.y}:${festivalKey(f.en)}`)) continue
    out.push(f)
  }
  for (const s of sources) {
    for (const e of s.events) {
      const span = Math.max(0, e.end - e.start)
      for (const start of occurrenceStarts(e, first, last)) {
        for (let day = Math.max(start, first); day <= Math.min(start + span, last); day++) {
          out.push({
            day, en: e.title, ne: e.titleNe ?? e.title, holiday: e.holiday, source: s.source, id: e.id,
            icon: e.icon, color: e.color ?? s.color, note: e.note, span: span > 0,
          })
        }
      }
    }
  }
  for (const [day, list] of mine) if (day >= first && day <= last) out.push(...list)
  if (worked.size > 0) {
    for (let i = 0; i < out.length; i++) {
      const f = out[i]!
      if (f.holiday && worked.has(f.day)) out[i] = { ...f, holiday: false, worked: true }
    }
  }
  out.sort((a, b) => a.day - b.day)
  cache.set(year, out)
  return out
}

function dayIndexForYear(year: number): ReadonlyMap<number, readonly Festival[]> {
  const hit = byDayCache.get(year)
  if (hit !== undefined) return hit
  const map = new Map<number, Festival[]>()
  for (const f of eventsForYear(year)) {
    const list = map.get(f.day)
    if (list === undefined) map.set(f.day, [f])
    else list.push(f)
  }
  for (const list of map.values()) {
    if (list.length > 1) list.sort((a, b) => Number(b.source === 'mine') - Number(a.source === 'mine') || Number(b.holiday) - Number(a.holiday))
  }
  byDayCache.set(year, map)
  return map
}

const EMPTY_FESTIVALS: readonly Festival[] = []

/** Events on one day, my own first, then holidays. O(1) via the per-year day index. */
export function eventsOn(day: number): readonly Festival[] {
  return dayIndexForYear(dayToAd(day).y).get(day) ?? EMPTY_FESTIVALS
}

setRemote([], new Map())
