/**
 * The week the calendar draws: which weekday opens each row and which weekdays are days off.
 * It comes from Settings, or live from a followed organisation that publishes its week, and is
 * resolved once per change so grids and strips only read a column order and a bit mask.
 */

import { useSyncExternalStore } from 'react'
import type { OrgProfile } from '../../shared/api'
import { weekday } from '../lib/bs'
import { eventsOn, isWorked } from '../lib/remote'
import { getSettings, subscribeSettings } from './settings'
import { orgProfile, subscribeSync } from './sync'
import { Signal } from './storage'

export interface Week {
  /** First weekday, 0 Sunday to 6 Saturday. */
  readonly start: number
  /** Bit per weekday off: 1 = Sunday … 64 = Saturday. */
  readonly weekend: number
  /** The weekday in each column, left to right. */
  readonly order: readonly number[]
  /** The organisation the week follows, when it follows one. */
  readonly org?: OrgProfile
}

/** True when an organisation publishes a week of its own. */
export function publishesWeek(p: OrgProfile | undefined): boolean {
  return p !== undefined && (p.weekStart !== undefined || p.weekend !== undefined)
}

const validDay = (n: number) => Number.isInteger(n) && n >= 0 && n <= 6

export function weekendMask(days: readonly number[]): number {
  let mask = 0
  for (const d of days) if (validDay(d)) mask |= 1 << d
  return mask
}

function resolve(): Week {
  const s = getSettings()
  // An organisation that is no longer followed, has not synced yet, or publishes no week of its own
  // falls back to my own week, so my edits always take effect.
  const followed = s.weekFrom !== '' ? orgProfile(s.weekFrom) : undefined
  const org = publishesWeek(followed) ? followed : undefined
  const rawStart = org !== undefined ? (org.weekStart ?? 0) : s.weekStart
  const start = validDay(rawStart) ? rawStart : 0
  const weekend = weekendMask(org !== undefined ? (org.weekend ?? [0, 6]) : s.weekend)
  return { start, weekend, order: [0, 1, 2, 3, 4, 5, 6].map((i) => (i + start) % 7), org }
}

let week = resolve()
const signal = new Signal()

function refresh() {
  const next = resolve()
  if (next.start === week.start && next.weekend === week.weekend && next.org?.slug === week.org?.slug && next.org?.name === week.org?.name) return
  week = next
  signal.emit()
}
subscribeSettings(refresh)
subscribeSync(refresh)

export function getWeek(): Week {
  return week
}

/** Re-renders only when the resolved week changes, not on every settings or sync update. */
export function useWeek(): Week {
  useSyncExternalStore(signal.subscribe, signal.getVersion)
  return week
}

/** A weekly day off, unless I marked that date as a working day. */
export function isWeekend(w: Week, day: number): boolean {
  return (w.weekend & (1 << weekday(day))) !== 0 && !isWorked(day)
}

/** `off`: a holiday or weekly day off. `worked`: one I marked as a working day. */
export function dayStatus(w: Week, day: number): 'off' | 'worked' | 'normal' {
  const weekly = (w.weekend & (1 << weekday(day))) !== 0
  const off = weekly || eventsOn(day).some((f) => f.holiday || f.worked === true)
  return !off ? 'normal' : isWorked(day) ? 'worked' : 'off'
}

/** The seven days of the week that holds `day`. */
export function weekOf(w: Week, day: number): number[] {
  const first = day - ((weekday(day) - w.start + 7) % 7)
  return [0, 1, 2, 3, 4, 5, 6].map((i) => first + i)
}
