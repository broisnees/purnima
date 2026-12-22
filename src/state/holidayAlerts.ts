/**
 * Holiday alerts: a notification the evening before a public holiday (or any festival), so the
 * calendar tells me what's coming without being opened. One notification per day, naming every
 * event on it. Armed through the shared alarm engine, two months ahead, and rolled forward each
 * time reminders are refreshed (at start and once a day).
 */

import { dayToMs, todayDay } from '../lib/bs'
import { eventsOn } from '../lib/remote'
import { tr } from '../lib/i18n'
import { nativeAlarms, registerAlarmOwner, rescheduleAll } from './reminders'
import { getSettings } from './settings'
import { subscribeSync } from './sync'

export type HolidayAlerts = 'off' | 'holidays' | 'all'

/** Minutes after midnight on the day before: 7 PM. */
const EVENING = 19 * 60
const AHEAD_DAYS = 60

const idOf = (day: number) => `holiday:${day}`

function armAll(): string[] {
  const { holidayAlerts: mode, lang } = getSettings()
  if (mode === 'off') return []
  const ids: string[] = []
  const now = Date.now()
  const today = todayDay()
  for (let day = today + 1; day <= today + AHEAD_DAYS; day++) {
    const events = eventsOn(day).filter((f) => mode === 'all' || f.holiday)
    if (events.length === 0) continue
    const at = dayToMs(day - 1) + EVENING * 60_000
    if (at <= now) continue
    const names = events.map((f) => (lang === 'ne' ? f.ne : f.en)).join(', ')
    const holiday = events.some((f) => f.holiday)
    nativeAlarms().setReminder(idOf(day), `${tr('tomorrow', lang)}: ${names}`, holiday ? tr('publicHoliday', lang) : tr('festival', lang), [at], false)
    ids.push(idOf(day))
  }
  return ids
}

registerAlarmOwner(armAll)
// A holiday moved, added or removed by a sync moves its alert too.
subscribeSync(() => { if (getSettings().holidayAlerts !== 'off') rescheduleAll() })

/** Re-arms after the setting changes; switching off clears them (retainOnly drops unlisted ids). */
export function applyHolidayAlerts() {
  rescheduleAll()
}
