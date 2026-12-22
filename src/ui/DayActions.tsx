/**
 * Long press on a day, a quick look without leaving the page: its dates, tithi, festivals, sun and reminders,
 * then add a reminder or a routine for it, or work on a day off.
 */

import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { localSunriseMs, localSunsetMs } from '../lib/astro'
import { dayToMs, todayDay } from '../lib/bs'
import { adLabel, bsLabel, formatTime, weekdayName } from '../lib/format'
import { digits, relativeDays, tr, type Lang } from '../lib/i18n'
import { eventsOn } from '../lib/remote'
import { patroDate } from '../lib/tithiRepeat'
import { remindersBetween } from '../state/reminders'
import { useRoutineShown } from '../state/routines'
import { dayStatus, getWeek } from '../state/week'
import { toggleWorkDay } from '../state/workDays'
import { EventLine, HolidayPill } from './CalendarBits'
import { requestJump } from '../state/jump'
import { startMarking, toggleMark, useMarks } from '../state/marks'
import { updateSettings } from '../state/settings'
import { useCalendarDataVersion } from '../state/sync'
import { openTab } from '../state/tabs'
import { MarkNames } from './Marks'
import { Row, Separator } from './components'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { dismissSheet, presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

export interface DayActionHandlers {
  readonly reminder: (day: number) => void
  readonly routine: (day: number) => void
}

export function openDayActions(day: number, lang: Lang, primary: 'bs' | 'ad', on: DayActionHandlers) {
  haptic('medium')
  presentSheet(<DayActions day={day} lang={lang} primary={primary} on={on} />)
}

/** Opens the grid on a day's month, ready to mark days. */
export function markFrom(day: number) {
  updateSettings({ calView: 'grid' })
  openTab('calendar')
  requestJump(day)
  startMarking()
}

/** Festivals and reminders shown each; a busy day counts the rest. */
const LISTED = 4

function DayActions({ day, lang, primary, on }: { day: number; lang: Lang; primary: 'bs' | 'ad'; on: DayActionHandlers }) {
  const t = useTheme()
  const main = primary === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true)
  const other = primary === 'bs' ? adLabel(day, lang, true) : bsLabel(day, lang, true)
  const routineShown = useRoutineShown()
  // The names tick in place, and the list above follows.
  const marks = useMarks()
  // While a new name is typed only the date stays above it, so the field is clear of the keyboard.
  const [naming, setNaming] = useState(false)
  useCalendarDataVersion()
  const today = todayDay()
  // My own marks are the lit names below.
  const festivals = eventsOn(day).filter((f) => f.source !== 'mine')
  const holiday = festivals.some((f) => f.holiday)
  const reminders = remindersBetween(dayToMs(day), dayToMs(day + 1))
  const hidden = Math.max(0, festivals.length - LISTED) + Math.max(0, reminders.length - LISTED)
  const status = dayStatus(getWeek(), day)
  const rows: { icon: IconName; label: string; run: (day: number) => void }[] = [
    { icon: 'bell', label: tr('addReminder', lang), run: on.reminder },
  ]
  if (routineShown) rows.push({ icon: 'alarm', label: tr('addRoutine', lang), run: on.routine })
  rows.push({ icon: 'pencil', label: tr('markMore', lang), run: markFrom })
  if (status !== 'normal') {
    rows.push({
      icon: status === 'off' ? 'briefcase' : 'calendar-event',
      label: tr(status === 'off' ? 'markWorking' : 'markHoliday', lang),
      run: (d) => toggleWorkDay(d, lang),
    })
  }
  return (
    <View layout={{ paddingHorizontal: 16, gap: 10 }}>
      <View layout={{ paddingHorizontal: 4, paddingTop: 6 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size="sm" weight="semibold" color={day === today ? t.primaryText : t.secondary}>{weekdayName(day, lang)}</T>
          <T size="sm" color={t.muted} numberOfLines={1} layout={{ flex: 1 }}>{day === today ? tr('today', lang) : relativeDays(day - today, lang)}</T>
          {holiday && <HolidayPill lang={lang} />}
        </View>
        <T size="title" weight="bold" color={holiday ? t.holiday : t.foreground} layout={{ marginTop: 2 }}>{main}</T>
        <T size="sm" color={t.secondary}>{`${other} · ${patroDate(day, lang).full}`}</T>
        {!naming && <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8 }}>
          <Icon name="sunrise" size={20} color={t.iconMuted} />
          <T size="sm" color={t.secondary} numberOfLines={1}>{formatTime(localSunriseMs(day), lang)}</T>
          <View layout={{ width: 8 }} />
          <Icon name="sunset" size={20} color={t.iconMuted} />
          <T size="sm" color={t.secondary} numberOfLines={1}>{formatTime(localSunsetMs(day), lang)}</T>
        </View>}
      </View>
      {!naming && (festivals.length > 0 || reminders.length > 0) && (
        <View layout={{ paddingHorizontal: 4, paddingTop: 6 }}>
          <View layout={{ height: 1 }} style={{ background: t.separator }} />
          {festivals.slice(0, LISTED).map((f) => <EventLine key={f.id ?? f.en} f={f} lang={lang} />)}
          {reminders.slice(0, LISTED).map((r) => (
            <View key={r.id} layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              <Icon name="bell" size={18} color={t.iconMuted} />
              <T weight="medium" numberOfLines={1} layout={{ flex: 1 }}>{r.title}</T>
              <T size="sm" color={t.secondary}>{formatTime(r.at, lang)}</T>
            </View>
          ))}
          {hidden > 0 && <T size="sm" color={t.muted}>{`+${digits(hidden, lang)}`}</T>}
        </View>
      )}
      <View layout={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}>
        <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{tr('markAs', lang)}</T>
        <MarkNames inset={16} onNaming={setNaming} lang={lang} on={(id) => marks.some((m) => m.id === id && m.days.includes(day))} onPick={(id) => toggleMark(id, day)} />
      </View>
      {!naming && <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <View key={r.label}>
            {i > 0 && <Separator inset={74} />}
            <Row icon={r.icon} iconColor={t.foreground} iconBackground="#00000000" label={r.label} onPress={() => dismissSheet(() => r.run(day))} />
          </View>
        ))}
      </View>}
    </View>
  )
}
