/**
 * Days I work although the calendar gives them off: a public holiday my office does not keep, or a
 * Saturday I am on duty. They stay on this phone, one date at a time, and win over the national
 * calendar and every followed organisation. The festival keeps its name; only the day off goes.
 */

import { tr, type Lang } from '../lib/i18n'
import { isWorked, setWorked } from '../lib/remote'
import { showToast } from '../ui/toast'
import { settingsStore } from './storage'
import { calendarDataChanged } from './sync'

const KEY = 'workDays'

function load(): Set<number> {
  try {
    const raw = JSON.parse(settingsStore.getString(KEY) ?? '[]') as unknown
    return new Set(Array.isArray(raw) ? raw.filter((d): d is number => Number.isInteger(d)) : [])
  } catch {
    return new Set()
  }
}

let days = load()
setWorked(days)

/** Every calendar view redraws from this, and the evening-before alert is armed or dropped. */
export function setWorkDay(day: number, on: boolean) {
  if (days.has(day) === on) return
  const next = new Set(days)
  if (on) next.add(day)
  else next.delete(day)
  days = next
  settingsStore.set(KEY, JSON.stringify([...next].sort((a, b) => a - b)))
  setWorked(next)
  calendarDataChanged()
}

export function toggleWorkDay(day: number, lang: Lang) {
  const on = !isWorked(day)
  setWorkDay(day, on)
  showToast(tr(on ? 'markedWorking' : 'markedHoliday', lang), { label: tr('undo', lang), run: () => setWorkDay(day, !on) }, 'done')
}
