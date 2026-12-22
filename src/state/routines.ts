/**
 * Routines: the day's checklist. A routine repeats on chosen weekdays (school 10 to 4 Sun to Fri,
 * gym on Mon/Wed/Fri) or belongs to one day only, at a time or anytime. Each day keeps its own
 * ticks and a short journal entry. Items show on the calendar and can notify at their start.
 */

import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { dayToMs, todayDay, weekday } from '../lib/bs'
import { formatTime } from '../lib/format'
import { digits, tr, type Lang } from '../lib/i18n'
import { showToast } from '../ui/toast'
import { nativeAlarms, registerAlarmOwner } from './reminders'
import { useSettings } from './settings'
import { Signal, newId } from './storage'

export interface Routine {
  readonly id: string
  readonly title: string
  readonly icon: string
  /** Index into the routine palette. */
  readonly color: number
  /** Bit per weekday: 1 = Sunday … 64 = Saturday. 0 for a one-off (see `on`). */
  readonly days: number
  /** The only day of a one-off item. */
  readonly on?: number
  /** First day a repeating item shows; it never back-fills days before it was added. */
  readonly from?: number
  /** No set time: a to-do for the day rather than a block. `start`/`end` are then ignored. */
  readonly anytime?: boolean
  /** Days a repeating item was skipped from. */
  readonly skip?: readonly number[]
  /** Minutes since midnight. */
  readonly start: number
  /** Minutes since midnight; equal to `start` for a moment rather than a block. */
  readonly end: number
  readonly remind: boolean
  /** Repeats through the day: minutes between times (drink water every 2 h). Off when unset. */
  readonly every?: number
  /** Ticks a day to count it done (8 glasses). One when unset: a plain tick. */
  readonly times?: number
  readonly created: number
}

/** Latest a repeating-through-the-day item runs when it has no end time: 10 PM. */
export const DAY_UNTIL = 22 * 60

/** Start times on one day: the start alone, or every `every` minutes until its end (or 10 PM). */
export function slotsOf(r: Pick<Routine, 'start' | 'end' | 'every' | 'anytime'>): number[] {
  if (r.anytime === true) return []
  if (r.every === undefined || r.every <= 0) return [r.start]
  const until = r.end > r.start ? r.end : DAY_UNTIL
  const out: number[] = []
  for (let m = r.start; m <= until && out.length < 48; m += r.every) out.push(m)
  return out
}

/** Ticks needed for the day: the set count, else one. */
export const targetOf = (r: Pick<Routine, 'times'>) => Math.max(1, r.times ?? 1)

export const EVERY_DAY = 0b1111111
/** Nepal's working week. */
export const SUN_TO_FRI = 0b0111111

let storeInstance: MMKV | null = null
function routineStore(): MMKV {
  storeInstance ??= new MMKV({ id: 'routines' })
  return storeInstance
}

let loaded: Map<string, Routine> | null = null
function map(): Map<string, Routine> {
  if (loaded !== null) return loaded
  loaded = new Map<string, Routine>()
  const s = routineStore()
  for (const key of s.getAllKeys()) {
    try {
      const r = JSON.parse(s.getString(key) ?? '') as Routine
      if (r && typeof r.title === 'string') loaded.set(r.id, r)
    } catch {}
  }
  return loaded
}
const signal = new Signal()
let sorted: readonly Routine[] | null = null

export function routinesVersion(): number {
  return signal.version
}

export function useRoutinesVersion(): number {
  return useSyncExternalStore(signal.subscribe, signal.getVersion)
}

/** Timed items by start, then anytime items in the order they were added. */
const sortKey = (r: Routine) => (r.anytime === true ? 24 * 60 : r.start)

export function allRoutines(): readonly Routine[] {
  if (sorted === null) sorted = [...map().values()].sort((a, b) => sortKey(a) - sortKey(b) || a.created - b.created)
  return sorted
}

/** Routines stay out of the way until there is one, or until they are switched on in Settings, More. */
export function useRoutineShown(): boolean {
  const { routineTab } = useSettings()
  useRoutinesVersion()
  return routineTab ?? allRoutines().length > 0
}

export function getRoutine(id: string): Routine | undefined {
  return map().get(id)
}

export const isRepeating = (r: Routine) => r.days !== 0

export function occursOn(r: Routine, day: number): boolean {
  if (r.days === 0) return r.on === day
  if (r.from !== undefined && day < r.from) return false
  return (r.days & (1 << weekday(day))) !== 0 && (r.skip === undefined || !r.skip.includes(day))
}

// Per-day lists, cached until the routines change, so a hook snapshot keeps its identity between
// changes and gets a new one on each change.
const dayLists = new Map<number, readonly Routine[]>()

/** Items on a day: timed by start time, then anytime ones. */
export function routinesOn(day: number): readonly Routine[] {
  let l = dayLists.get(day)
  if (l === undefined) {
    l = allRoutines().filter((r) => occursOn(r, day))
    if (dayLists.size > 64) dayLists.clear()
    dayLists.set(day, l)
  }
  return l
}

/*
 * Hooks for screens. Each returns a value whose identity changes exactly when the data does, so
 * React (and the React Compiler's caching) always sees a fresh tick, item or journal. Reading the
 * plain functions during render instead can show a stale value after an edit.
 */
export function useRoutinesOn(day: number): readonly Routine[] {
  return useSyncExternalStore(signal.subscribe, () => routinesOn(day))
}

export function useDoneOn(day: number): ReadonlySet<string> {
  return useSyncExternalStore(signal.subscribe, () => doneSet(day))
}

export function useDayProgress(day: number): DayProgress {
  return useSyncExternalStore(signal.subscribe, () => dayProgress(day))
}

let weekSnap: { key: string; version: number; value: readonly DayProgress[] } | null = null
/** Progress for several days at once (the week strip), one snapshot per change. */
export function useProgressFor(days: readonly number[]): readonly DayProgress[] {
  return useSyncExternalStore(signal.subscribe, () => {
    const key = days.join(',')
    if (weekSnap === null || weekSnap.key !== key || weekSnap.version !== signal.version) {
      weekSnap = { key, version: signal.version, value: days.map(dayProgress) }
    }
    return weekSnap.value
  })
}

export function useJournal(day: number): string {
  return useSyncExternalStore(journalSignal.subscribe, () => journalOn(day))
}

export function rangeLabel(r: Pick<Routine, 'start' | 'end' | 'anytime' | 'every'>, lang: Lang): string {
  if (r.anytime === true) return tr('anytime', lang)
  const at = (min: number) => formatTime(dayToMs(todayDay()) + min * 60_000, lang)
  const span = r.end > r.start ? `${at(r.start)} – ${at(r.end)}` : at(r.start)
  if (r.every === undefined || r.every <= 0) return span
  const until = r.end > r.start ? '' : ` – ${at(DAY_UNTIL)}`
  return `${everyLabel(r.every, lang)} · ${span}${until}`
}

/** "Every 30 min", "Every 2 h". */
export function everyLabel(minutes: number, lang: Lang): string {
  const n = minutes % 60 === 0 ? `${digits(minutes / 60, lang)} ${tr('hoursShort', lang)}` : `${digits(minutes, lang)} ${tr('minutesShort', lang)}`
  return `${tr('every', lang)} ${n}`
}

// Per-day ticks and journal. Keys: `done:<day>` holds a JSON array of routine ids,
// `journal:<day>` the day's text. Days load on first use and stay cached.
let logInstance: MMKV | null = null
function log(): MMKV {
  logInstance ??= new MMKV({ id: 'routine-log' })
  return logInstance
}
const doneCache = new Map<number, Set<string>>()
const progressCache = new Map<number, DayProgress>()

export interface DayProgress {
  readonly done: number
  readonly total: number
}

function doneSet(day: number): ReadonlySet<string> {
  let s = doneCache.get(day)
  if (s === undefined) {
    s = new Set<string>()
    const raw = log().getString(`done:${day}`)
    if (raw !== undefined) {
      try { for (const id of JSON.parse(raw) as string[]) s.add(id) } catch {}
    }
    doneCache.set(day, s)
  }
  return s
}

// Counts for items ticked several times a day, `count:<day>` → { id: n }. Replaced, never mutated.
const countCache = new Map<number, Readonly<Record<string, number>>>()
function countsOn(day: number): Readonly<Record<string, number>> {
  let c = countCache.get(day)
  if (c === undefined) {
    c = {}
    const raw = log().getString(`count:${day}`)
    if (raw !== undefined) { try { c = JSON.parse(raw) as Record<string, number> } catch {} }
    countCache.set(day, c)
  }
  return c
}

/** How many times an item was ticked on a day. */
export function countOf(id: string, day: number): number {
  return countsOn(day)[id] ?? 0
}

export function useCountsOn(day: number): Readonly<Record<string, number>> {
  return useSyncExternalStore(signal.subscribe, () => countsOn(day))
}

/**
 * One tap on an item's circle. A plain item toggles done. A counted one (8 glasses) adds one; the
 * tap that reaches the target marks it done, and a tap on a done one clears the day's count.
 * Returns true when the tap completed it.
 */
export function tick(r: Routine, day: number): boolean {
  const target = targetOf(r)
  if (target === 1) return toggleDone(r.id, day)
  const c = { ...countsOn(day) }
  const doneNow = doneSet(day).has(r.id)
  const n = doneNow ? 0 : (c[r.id] ?? 0) + 1
  if (n === 0) delete c[r.id]
  else c[r.id] = n
  countCache.set(day, c)
  if (Object.keys(c).length === 0) log().remove(`count:${day}`)
  else log().set(`count:${day}`, JSON.stringify(c))
  const shouldBeDone = n >= target
  if (shouldBeDone !== doneNow) return toggleDone(r.id, day)
  signal.emit()
  return false
}

export function isDone(id: string, day: number): boolean {
  return doneSet(day).has(id)
}

/** Ticks or unticks one item on one day; only that day's progress is recomputed. */
export function toggleDone(id: string, day: number): boolean {
  // A new set per change (never mutated in place), so readers see a new snapshot.
  const s = new Set(doneSet(day))
  const now = !s.has(id)
  if (now) s.add(id)
  else s.delete(id)
  doneCache.set(day, s)
  if (s.size === 0) log().remove(`done:${day}`)
  else log().set(`done:${day}`, JSON.stringify([...s]))
  progressCache.delete(day)
  signal.emit()
  return now
}

/** Done and total for a day, cached until that day's ticks or the routines change. */
export function dayProgress(day: number): DayProgress {
  let p = progressCache.get(day)
  if (p === undefined) {
    const s = doneSet(day)
    let total = 0
    let done = 0
    for (const r of allRoutines()) {
      if (!occursOn(r, day)) continue
      total++
      if (s.has(r.id)) done++
    }
    p = { done, total }
    progressCache.set(day, p)
  }
  return p
}

export function journalOn(day: number): string {
  return log().getString(`journal:${day}`) ?? ''
}

// Its own signal: a keystroke re-renders only what shows the journal, not the checklist.
const journalSignal = new Signal()

/** Re-renders when any day's journal is saved. Edits can land late (on blur), so readers subscribe. */
export function useJournalVersion(): number {
  return useSyncExternalStore(journalSignal.subscribe, journalSignal.getVersion)
}

/** Saves the day's journal; an empty one is removed rather than stored. */
export function setJournal(day: number, text: string) {
  if (text.trim() === '') log().remove(`journal:${day}`)
  else log().set(`journal:${day}`, text)
  journalSignal.emit()
}

const alarmId = (id: string) => `routine:${id}`
/** Two weeks of start times, enough until the app next opens and re-arms. */
function schedule(r: Routine) {
  const alarms = nativeAlarms()
  if (!r.remind || r.anytime === true || (r.days === 0 && r.on === undefined)) {
    alarms.cancelReminder(alarmId(r.id))
    return
  }
  const now = Date.now()
  const today = todayDay()
  const times: number[] = []
  const slots = slotsOf(r)
  // Two weeks of times, a week for one that repeats through the day (it has many a day).
  const span = slots.length > 1 ? 7 : 14
  for (let day = today; day < today + span; day++) {
    if (!occursOn(r, day)) continue
    for (const m of slots) {
      const at = dayToMs(day) + m * 60_000
      if (at > now) times.push(at)
    }
  }
  if (times.length === 0) alarms.cancelReminder(alarmId(r.id))
  else alarms.setReminder(alarmId(r.id), r.title, rangeLabel(r, 'en'), times, false)
}

registerAlarmOwner(() => {
  const ids: string[] = []
  for (const r of map().values()) {
    if (!r.remind || r.anytime === true) continue
    ids.push(alarmId(r.id))
    schedule(r)
  }
  return ids
})

function changed() {
  sorted = null
  dayLists.clear()
  progressCache.clear()
  signal.emit()
}

function put(r: Routine) {
  map().set(r.id, r)
  routineStore().set(r.id, JSON.stringify(r))
  schedule(r)
  changed()
}

export function addRoutine(fields: Omit<Routine, 'id' | 'created'>): Routine {
  const r: Routine = { ...fields, id: newId(), created: Date.now() }
  put(r)
  return r
}

export function updateRoutine(id: string, patch: Partial<Omit<Routine, 'id' | 'created'>>) {
  const r = map().get(id)
  if (r !== undefined) put({ ...r, ...patch })
}

/**
 * From the quick-add line: an everyday item starting on `day` (shows on that day and every day
 * after, never before). `at` is minutes since midnight, or -1 for anytime.
 */
export function addForDay(title: string, day: number, at: number): Routine {
  return addRoutine({
    title, icon: 'list-check', color: 0, days: EVERY_DAY, from: day,
    anytime: at < 0 ? true : undefined, start: Math.max(0, at), end: Math.max(0, at), remind: at >= 0,
  })
}

export function deleteRoutineWithUndo(id: string, lang: Lang) {
  const r = map().get(id)
  if (r === undefined) return
  map().delete(id)
  routineStore().remove(id)
  nativeAlarms().cancelReminder(alarmId(id))
  changed()
  showToast(tr('itemDeleted', lang), { label: tr('undo', lang), run: () => put(r) }, 'delete')
}

/** Hides a repeating item from one day only; Undo brings it back. */
export function skipDayWithUndo(id: string, day: number, lang: Lang) {
  const r = map().get(id)
  if (r === undefined) return
  // Capped so a long-lived routine never carries an unbounded list.
  const skip = [...(r.skip ?? []).filter((d) => d !== day), day].slice(-64)
  put({ ...r, skip })
  showToast(tr('skippedDay', lang), {
    label: tr('undo', lang),
    run: () => {
      const cur = map().get(id)
      if (cur !== undefined) put({ ...cur, skip: (cur.skip ?? []).filter((d) => d !== day) })
    },
  }, 'skip')
}

/** Accent per routine; picked so each reads on both light and dark sheets. */
export const ROUTINE_COLORS = ['#2563eb', '#0e9f6e', '#e8590c', '#d6336c', '#7c3aed', '#0891b2', '#ca8a04'] as const

export function routineColor(i: number): string {
  return ROUTINE_COLORS[((i % ROUTINE_COLORS.length) + ROUTINE_COLORS.length) % ROUTINE_COLORS.length]!
}

export const ROUTINE_ICONS = [
  'school', 'briefcase', 'book', 'run', 'barbell', 'coffee', 'sunrise', 'moon-stars', 'bed', 'heart',
  'music', 'users', 'list-check', 'tools', 'sparkles', 'clock',
] as const
