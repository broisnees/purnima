import { useSyncExternalStore } from 'react'
import { Alarms, type AlarmHealth } from 'app-alarms'
import type { Repeat } from '../lib/nlp'
import { horizonCount, occurrences } from '../lib/recur'
import type { LunarTarget } from '../lib/tithiRepeat'
import { relativeDays, tr, type Lang } from '../lib/i18n'
import { getSettings } from './settings'
import { dayLabel } from '../lib/format'
import { dateToDay } from '../lib/bs'
import { showToast } from '../ui/toast'
import { Signal, newId, remindersStore } from './storage'

export interface Reminder {
  readonly id: string
  readonly title: string
  /** Next (or only) due time, local epoch ms. */
  readonly at: number
  readonly repeat: Repeat
  /** First due time; repeats are counted from it so "31st" months stay on the 31st where possible. */
  readonly anchor: number
  readonly done: boolean
  readonly doneAt?: number
  readonly created: number
  /** The tithi (and lunar month) a tithi repeat keeps, chosen directly rather than from a date. */
  readonly lunar?: LunarTarget
  /** Rings like an alarm clock: alarm volume, keeps ringing until Stop or Snooze. */
  readonly alarm?: boolean
  /** Extra heads-up alerts this many days before each time (1, 2, 3, 7). */
  readonly before?: readonly number[]
}

/** The early alerts I can add, in days before. */
export const LEADS = [1, 2, 3, 7] as const
const DAY_MS = 86_400_000
/** Each early alert is its own native alarm, so its notification says how far ahead it is. */
const leadId = (id: string, lead: number) => `${id}@${lead}`
function cancelAll(id: string) {
  alarms().cancelReminder(id)
  for (const lead of LEADS) alarms().cancelReminder(leadId(id, lead))
}

/** Optional parts of a reminder, set from the editor. */
export interface ReminderExtras {
  readonly lunar?: LunarTarget
  readonly alarm?: boolean
  readonly before?: readonly number[]
}

let loaded: Map<string, Reminder> | null = null
function map(): Map<string, Reminder> {
  if (loaded !== null) return loaded
  loaded = new Map<string, Reminder>()
  for (const key of remindersStore.getAllKeys()) {
    try {
      const r = JSON.parse(remindersStore.getString(key) ?? '') as Reminder
      if (r && typeof r.title === 'string') loaded.set(r.id, { ...r, anchor: r.anchor ?? r.at })
    } catch {}
  }
  return loaded
}

const signal = new Signal()
let nativeAlarmsInstance: Alarms | null = null
function alarms(): Alarms {
  nativeAlarmsInstance ??= new Alarms()
  return nativeAlarmsInstance
}

export function remindersVersion(): number {
  return signal.version
}

export function useRemindersVersion(): number {
  return useSyncExternalStore(signal.subscribe, signal.getVersion)
}

export function getReminder(id: string): Reminder | undefined {
  return map().get(id)
}

let cache: readonly Reminder[] | null = null
/** Active by due time, then completed by completion time. */
export function allReminders(): readonly Reminder[] {
  if (cache === null) {
    cache = [...map().values()].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1
      return a.done ? (b.doneAt ?? 0) - (a.doneAt ?? 0) : a.at - b.at
    })
  }
  return cache
}

/** Active reminders due on a local day [startMs, endMs), including later repeats. Cheap: no allocation per miss. */
export function remindersBetween(startMs: number, endMs: number): Reminder[] {
  const out: Reminder[] = []
  for (const r of allReminders()) {
    if (r.done) continue
    if (r.repeat === 'none') {
      if (r.at >= startMs && r.at < endMs) out.push(r)
    } else if (r.at < endMs) {
      const next = occurrences(r.anchor, r.repeat, startMs - 1, 1, r.lunar)[0]
      if (next !== undefined && next < endMs) out.push({ ...r, at: next })
    }
  }
  return out
}

function schedule(r: Reminder) {
  if (r.done) {
    cancelAll(r.id)
    return
  }
  const now = Date.now()
  const times = r.repeat === 'none' ? (r.at > now ? [r.at] : []) : occurrences(r.anchor, r.repeat, Math.max(now, r.at - 1), horizonCount(r.repeat), r.lunar)
  if (times.length === 0) alarms().cancelReminder(r.id)
  else alarms().setReminder(r.id, r.title, '', times, r.alarm === true)
  // Early alerts: the same times moved back, each with "Tomorrow" or "In 7 days" under the title.
  const lang = getSettings().lang
  for (const lead of LEADS) {
    const early = r.before?.includes(lead) === true ? times.map((t) => t - lead * DAY_MS).filter((t) => t > now) : []
    if (early.length === 0) alarms().cancelReminder(leadId(r.id, lead))
    else alarms().setReminder(leadId(r.id, lead), r.title, relativeDays(lead, lang), early, false)
  }
}

function put(r: Reminder, reschedule = true) {
  map().set(r.id, r)
  remindersStore.set(r.id, JSON.stringify(r))
  cache = null
  if (reschedule) schedule(r)
  signal.emit()
}

/** A repeat anchored in the past (a birth date) is due next at its first time after now. */
function nextDue(anchor: number, repeat: Repeat, lunar?: LunarTarget): number {
  if (repeat === 'none') return anchor
  // A lunar target may not fall on the anchor day itself, so always ask for the first real time.
  if (anchor > Date.now() && lunar === undefined) return anchor
  const now = Date.now()
  return occurrences(anchor, repeat, anchor > now ? anchor - 1 : now, 1, lunar)[0] ?? anchor
}

export function addReminder(title: string, at: number, repeat: Repeat, extras: ReminderExtras = {}): Reminder {
  const lunar = repeat.endsWith('Tithi') ? extras.lunar : undefined
  const before = extras.before !== undefined && extras.before.length > 0 ? [...extras.before].sort((a, b) => a - b) : undefined
  const r: Reminder = { id: newId(), title, at: nextDue(at, repeat, lunar), anchor: at, repeat, done: false, created: Date.now(), lunar, alarm: extras.alarm === true, before }
  put(r)
  return r
}

export function updateReminder(id: string, patch: Partial<Pick<Reminder, 'title' | 'at' | 'repeat' | 'lunar' | 'alarm' | 'before'>>) {
  const r = map().get(id)
  if (r === undefined) return
  const next = { ...r, ...patch }
  if (!next.repeat.endsWith('Tithi')) Object.assign(next, { lunar: undefined })
  if (patch.at !== undefined || patch.repeat !== undefined || patch.lunar !== undefined) Object.assign(next, { anchor: next.at, at: nextDue(next.at, next.repeat, next.lunar), done: false, doneAt: undefined })
  put(next)
}

/** Completes a one-off, or moves a repeating reminder to its next time. */
export function completeReminder(id: string, now = Date.now()) {
  const r = map().get(id)
  if (r === undefined || r.done) return
  if (r.repeat === 'none') {
    put({ ...r, done: true, doneAt: now })
    return
  }
  const next = occurrences(r.anchor, r.repeat, Math.max(now, r.at), 1, r.lunar)[0]
  if (next === undefined) put({ ...r, done: true, doneAt: now })
  else put({ ...r, at: next })
}

export function restoreReminder(id: string) {
  const r = map().get(id)
  if (r === undefined || !r.done) return
  const now = Date.now()
  put({ ...r, done: false, doneAt: undefined, at: r.at > now ? r.at : now + 3600_000 - (now % 60_000), anchor: r.at > now ? r.anchor : now + 3600_000 - (now % 60_000) })
}

/** Deletes a reminder and returns it, so the caller can offer Undo. */
export function deleteReminder(id: string): Reminder | undefined {
  const r = map().get(id)
  if (r === undefined) return undefined
  map().delete(id)
  remindersStore.remove(id)
  cancelAll(id)
  cache = null
  signal.emit()
  return r
}

/** Puts reminders back exactly as they were before a delete or completion (Undo). Re-arms alarms. */
export function restoreSnapshot(list: readonly Reminder[]) {
  const m = map()
  for (const r of list) {
    m.set(r.id, r)
    remindersStore.set(r.id, JSON.stringify(r))
    schedule(r)
  }
  cache = null
  signal.emit()
}

/** Removes every completed reminder and returns them for Undo. */
export function clearCompleted(): Reminder[] {
  const m = map()
  const removed: Reminder[] = []
  for (const r of [...m.values()]) {
    if (!r.done) continue
    removed.push(r)
    m.delete(r.id)
    remindersStore.remove(r.id)
  }
  cache = null
  signal.emit()
  return removed
}

interface NativeEvent {
  readonly type: 'fired' | 'done' | 'snooze'
  readonly id: string
  readonly at: number
}

/** Applies Done and Snooze taps made on notifications while the app was closed. */
export function syncFromNative() {
  let events: NativeEvent[] = []
  try {
    events = JSON.parse(alarms().drainEvents()) as NativeEvent[]
  } catch {}
  if (events.length > 0) {
    const m = map()
    for (const e of events) {
      const r = m.get(e.id)
      if (r === undefined) continue
      if (e.type === 'done') completeReminder(e.id, e.at)
      // A one-off snoozed from the notification shows its new time; native code already armed it.
      else if (e.type === 'snooze' && r.repeat === 'none') put({ ...r, at: e.at, anchor: e.at }, false)
    }
  }
  healthSignal.emit()
}

/** Re-arms every active reminder with a fresh horizon and drops alarms for deleted ones. */
export function rescheduleAll() {
  const active: string[] = []
  for (const r of map().values()) {
    if (r.done) continue
    active.push(r.id)
    for (const lead of r.before ?? []) active.push(leadId(r.id, lead))
    schedule(r)
  }
  for (const owner of alarmOwners) active.push(...owner())
  alarms().retainOnly(active)
}

/** Other features that arm native alarms (routines) list their ids so `retainOnly` keeps them. */
const alarmOwners: (() => string[])[] = []
export function registerAlarmOwner(ids: () => string[]) {
  alarmOwners.push(ids)
}

/** The shared native alarm engine, for features that arm their own notifications. */
export function nativeAlarms(): Alarms {
  return alarms()
}

const foreground: (() => void)[] = []
/** Runs when the app returns to the foreground (and when a notification event arrives). */
export function onForeground(fn: () => void) {
  foreground.push(fn)
}

/*
 * Native code keeps about a year of times per reminder (ten for yearly ones). Refreshing the full
 * schedule whenever the app has been away a day, or the time zone moved, keeps that horizon full
 * and recomputes lunar and BS dates in the current zone. It is one native call per reminder, so it
 * runs at most once a day otherwise.
 */
const REFRESH_MS = 20 * 3600_000
let refreshedAt = 0
let refreshedZone = 0
function refreshIfStale() {
  const zone = new Date().getTimezoneOffset()
  if (Date.now() - refreshedAt < REFRESH_MS && zone === refreshedZone) return
  refreshedAt = Date.now()
  refreshedZone = zone
  rescheduleAll()
}

export function startAlarmSync() {
  syncFromNative()
  // Re-arming every alarm is many native calls; do it after the first frame, not before it.
  setTimeout(refreshIfStale, 600)
  alarms().setListener(() => {
    syncFromNative()
    refreshIfStale()
    for (const fn of foreground) fn()
  })
}

export function setAlarmLabels(done: string, snooze: string, channel: string) {
  alarms().setLabels(done, snooze, channel)
}

// Health ---------------------------------------------------------------------------------------

const healthSignal = new Signal()
let health: AlarmHealth | null = null
let healthVersion = -1

export function useAlarmHealth(): AlarmHealth {
  const v = useSyncExternalStore(healthSignal.subscribe, healthSignal.getVersion)
  if (health === null || healthVersion !== v) {
    health = alarms().health()
    healthVersion = v
  }
  return health
}

export async function requestNotifications() {
  await alarms().requestNotifications()
  healthSignal.emit()
}

export function openExactAlarmSettings() {
  alarms().openExactAlarmSettings()
}

export function requestBatteryExemption() {
  alarms().requestBatteryExemption()
}

export function sendTestReminder(title: string, body: string) {
  alarms().test(title, body, 10_000)
}

// Optimistic actions with Undo ------------------------------------------------------------------

/** Completes now (the UI updates this frame) and offers Undo, which restores the exact prior state. */
export function completeWithUndo(id: string, lang: Lang) {
  const before = map().get(id)
  if (before === undefined || before.done) return
  completeReminder(id)
  const after = map().get(id)
  const moved = after !== undefined && !after.done
  // A repeating one stays in the list at its next time; the toast names that time so the tick
  // reads as done, not as "nothing happened".
  const text = moved ? `${tr('doneNext', lang)} ${dayLabel(dateToDay(new Date(after.at)), dateToDay(new Date()), lang, getSettings().primary)}` : tr('markedDone', lang)
  showToast(text, { label: tr('undo', lang), run: () => restoreSnapshot([before]) }, moved ? 'moved' : 'done')
}

export function deleteWithUndo(id: string, lang: Lang) {
  const r = deleteReminder(id)
  if (r !== undefined) showToast(tr('deleted', lang), { label: tr('undo', lang), run: () => restoreSnapshot([r]) }, 'delete')
}

export function clearCompletedWithUndo(lang: Lang) {
  const removed = clearCompleted()
  if (removed.length > 0) showToast(tr('cleared', lang), { label: tr('undo', lang), run: () => restoreSnapshot(removed) }, 'delete')
}
