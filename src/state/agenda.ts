/**
 * Reminders grouped by day for a range of days, in one pass, plus today's routine items. The month
 * grid uses the keys for its dots and the timeline lists the items. Routines show on today only:
 * a daily habit on every day ahead would say nothing.
 */

import { dateToDay, dayToMs, todayDay } from '../lib/bs'
import { BoundedCache } from '../lib/cache'
import { occurrences } from '../lib/recur'
import { allReminders, remindersVersion } from './reminders'
import { allRoutines, occursOn, routinesVersion } from './routines'

export interface AgendaItem {
  readonly id: string
  readonly title: string
  /** Local time in ms; for an anytime routine item, the day's midnight. */
  readonly at: number
  readonly kind: 'reminder' | 'routine'
  readonly repeat: boolean
  /** False for an anytime routine item. */
  readonly timed: boolean
}

const agendaCache = new BoundedCache<string, Map<number, AgendaItem[]>>(24)

export function agenda(first: number, last: number, withRoutines = true): Map<number, AgendaItem[]> {
  const today = todayDay()
  const key = `${first}:${last}:${today}:${withRoutines}:${remindersVersion()}:${routinesVersion()}`
  const hit = agendaCache.get(key)
  if (hit !== undefined) return hit
  const out = new Map<number, AgendaItem[]>()
  const add = (day: number, item: AgendaItem) => {
    const list = out.get(day)
    if (list === undefined) out.set(day, [item])
    else list.push(item)
  }
  const startMs = dayToMs(first)
  const endMs = dayToMs(last + 1)
  for (const r of allReminders()) {
    if (r.done) continue
    if (r.repeat === 'none') {
      if (r.at >= startMs && r.at < endMs) add(dateToDay(new Date(r.at)), { id: r.id, title: r.title, at: r.at, kind: 'reminder', repeat: false, timed: true })
      continue
    }
    // At most one fire per day in a 42-day window, so 43 is always enough.
    for (const ms of occurrences(r.anchor, r.repeat, Math.max(startMs - 1, r.at - 1), 43, r.lunar)) {
      if (ms >= endMs) break
      add(dateToDay(new Date(ms)), { id: r.id, title: r.title, at: ms, kind: 'reminder', repeat: true, timed: true })
    }
  }
  // Routines only on today: the day's checklist, not the same habit repeated down every day ahead.
  if (withRoutines && today >= first && today <= last) {
    for (const r of allRoutines()) {
      if (!occursOn(r, today)) continue
      const timed = r.anytime !== true
      add(today, { id: r.id, title: r.title, at: dayToMs(today) + (timed ? r.start * 60_000 : 0), kind: 'routine', repeat: r.days !== 0, timed })
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.at - b.at)
  agendaCache.set(key, out)
  return out
}
