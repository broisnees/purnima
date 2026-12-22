/**
 * Events: the month's holidays, festivals, events from the calendars I follow and tithis. The
 * title picks the month and a sideways swipe turns it; a row opens the calendar with that day selected.
 */

import { useMemo, useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { adToDay, bsToDay } from '../lib/bs'
import { AD_MONTHS, BS_MONTHS, digits, tr } from '../lib/i18n'
import { otherRangeLabel } from '../lib/format'
import { addMonths, inRange, monthModel, monthOf, type MonthRef } from '../lib/month'
import { once } from '../lib/once'
import { requestJump } from '../state/jump'
import { markRuns, useMarks } from '../state/marks'
import { useSettings } from '../state/settings'
import { followedOrgs, useCalendarDataVersion } from '../state/sync'
import { openTab, useTabReselect } from '../state/tabs'
import { useToday } from '../state/today'
import { useWeek } from '../state/week'
import { Button, Empty, Header, IconButton, Page, SplitPage, TodayPill, useToolsWidth } from '../ui/components'
import { markFrom, openDayActions } from '../ui/DayActions'
import { haptic } from '../ui/feedback'
import { openDateConverter } from '../ui/DateConverter'
import { FilterBar, MonthDays, MyDays, monthHighlights, type Filter, type GlanceKind } from '../ui/MonthGlance'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { dismissSheet, presentSheet } from '../ui/Sheet'
import { useMonthSwipe } from '../ui/useMonthSwipe'
import { WeatherChip } from '../ui/WeatherCard'
import { useWindow } from '../ui/window'
import { useTheme } from '../ui/theme'
import { MonthPicker } from './MonthPicker'
import type { RootNav } from './routes'

/** The Events tab. Tapping it again returns to the top of the current month. */
export function MonthTab() {
  const [anchor, setAnchor] = useState<number | null>(null)
  const [top, setTop] = useState(0)
  useTabReselect('month', () => { setAnchor(null); setTop((n) => n + 1) })
  const pick = (day: number) => {
    requestJump(day)
    openTab('calendar')
  }
  return (
    <MonthPage
      anchor={anchor}
      setAnchor={setAnchor}
      top={top}
      onPick={pick}
    />
  )
}

function midMonth(ref: MonthRef, primary: 'bs' | 'ad'): number {
  return primary === 'bs' ? bsToDay(ref.y, ref.m, 15) : adToDay(ref.y, ref.m, 15)
}

function MonthPage({ anchor, setAnchor, top = 0, onPick }: {
  /**
   * A day inside the month shown; null follows today. A day rather than a month number, so the tab,
   * which stays mounted, survives a BS/AD switch and turns over with the month.
   */
  anchor: number | null
  setAnchor: (day: number | null) => void
  /** A new value scrolls back to the top. */
  top?: number
  onPick: (day: number) => void
}) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const week = useWeek()
  const { wide } = useWindow()
  const tools = useToolsWidth()
  const today = useToday()
  const syncVersion = useCalendarDataVersion()
  const current = monthOf(today, primary)
  const ref = anchor === null ? current : monthOf(anchor, primary)
  const model = useMemo(() => monthModel(ref, primary, week.start, week.weekend), [ref.y, ref.m, primary, week, syncVersion])
  const items = useMemo(() => monthHighlights(model, lang), [model, lang, syncVersion])
  const [filter, setFilter] = useState<Filter>('all')
  // My own days are events of their own above the list, not a line on each of their days.
  const marks = useMarks()
  const runs = filter === 'all' || filter === 'mine' ? markRuns(marks, model.first, model.last) : []
  const mine = [...runs.filter((r) => r.last >= today), ...runs.filter((r) => r.last < today)]
  const shown = items.filter((i) => i.kind !== 'mine' && (filter === 'all' || i.kind === filter))

  const goTo = (next: MonthRef) => setAnchor(next.y === current.y && next.m === current.m ? null : midMonth(next, primary))
  const step = (n: number) => {
    const next = addMonths(ref, n)
    if (!inRange(next, primary)) return haptic('warning')
    haptic('selection')
    goTo(next)
  }
  const titlePan = useMonthSwipe(step)
  const listPan = useMonthSwipe(step)
  const openPicker = () => {
    haptic('light')
    presentSheet(
      <MonthPicker
        primary={primary}
        lang={lang}
        current={ref}
        todayRef={current}
        onPick={(next) => dismissSheet(() => goTo(next))}
        onToday={() => dismissSheet(() => setAnchor(null))}
        onConvert={() => dismissSheet(() => openDateConverter(lang, primary, (d) => dismissSheet(() => goTo(monthOf(d, primary)))))}
      />,
      // The year list scrolls, so only the grabber drags the sheet down.
      { scrolls: true },
    )
  }

  const count = (k: GlanceKind) => items.filter((i) => i.kind === k).length
  const summary = ([[count('holiday'), 'holidayCount', 'holidaysCount'], [count('festival'), 'festivalCount', 'festivalsCount'], [count('event'), 'event', 'events'], [count('moon'), 'moonDaysCount', 'moonDaysCount']] as const)
    .filter(([n]) => n > 0).map(([n, one, many]) => `${digits(n, lang)} ${tr(n === 1 ? one : many, lang)}`).join(' · ')

  // This month starts at today, with the days already gone after the rest; another month runs in order.
  const ahead = shown.filter((i) => i.day >= today)
  const gone = shown.filter((i) => i.day < today)
  const split = ahead.length > 0 && gone.length > 0
  const months = primary === 'bs' ? BS_MONTHS[lang] : AD_MONTHS[lang]

  // The same quick add as a long press on a calendar day: a reminder or routine dated that day.
  const add = (day: number) => openDayActions(day, lang, primary, {
    reminder: (d) => once(() => nav.push('Reminder', { day: d })),
    routine: (d) => once(() => nav.push('Routine', { day: d })),
  })

  const mark = () => markFrom(anchor === null ? today : model.first)

  // The calendar's header without the view button: the title picks the month, a swipe turns it.
  const header = (
        <View>
          <Header
            title={`${months[ref.m - 1]} ${digits(ref.y, lang)}`}
            subtitle={otherRangeLabel(model.first, model.last, primary, lang)}
            onTitlePress={openPicker}
            titleGestures={titlePan}
            actions={<IconButton icon="search" size={44} onPress={() => once(() => nav.push('Search'))} />}
          />
          <WeatherChip lang={lang} open={wide} />
        </View>
  )
  const list = (
    <View layout={{ flex: 1 }}>
      <View gestureRecognizers={listPan} layout={{ flex: 1 }}>
      {/* Another month or filter is another list, so it opens at its start (a ScrollView has no scroll-to). */}
      <ScrollView key={`${model.id}:${filter}:${top}`} layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 32 }}>
          {(mine.length > 0 || filter === 'mine') && (
            <View layout={{ paddingBottom: 18 }}>
              {mine.length > 0 && (
                <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6 }}>
                  <T size="footnote" weight="semibold" color={t.secondary} layout={{ flex: 1 }}>{`${tr('myDays', lang)} · ${digits(mine.length, lang)}`}</T>
                  <Pressable onPress={mark} haptic="light" layout={{ minHeight: 36, paddingHorizontal: 6, justifyContent: 'center' }}>
                    <T size="footnote" weight="semibold" color={t.primaryText}>{tr('markDays', lang)}</T>
                  </Pressable>
                </View>
              )}
              <MyDays runs={mine} lang={lang} primary={primary} onPick={onPick} onAdd={add} />
              {mine.length === 0 && (
                <View>
                  <Empty icon="pencil" title={tr('myDaysNone', lang)} body={tr('myDaysNoneBody', lang)} />
                  <Button label={tr('markDays', lang)} tone="secondary" onPress={mark} />
                </View>
              )}
            </View>
          )}
          {filter === 'mine' ? null : shown.length > 0
            ? (split ? [['upcoming', ahead], ['searchPast', gone]] as const : [[null, shown]] as const).map(([title, list]) => (
              <View key={title ?? 'all'} layout={{ paddingBottom: 18 }}>
                {title !== null && <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 6, paddingBottom: 2 }}>{`${tr(title, lang)} · ${digits(list.length, lang)}`}</T>}
                <MonthDays items={list} lang={lang} primary={primary} onPick={onPick} onAdd={add} />
              </View>
            ))
            : filter === 'event' && followedOrgs().length === 0
              ? (
                <View>
                  <Empty icon="building-community" title={tr('eventsFollowTitle', lang)} body={tr('eventsFollowBody', lang)} />
                  <Button label={tr('calendarsIFollow', lang)} tone="secondary" onPress={() => once(() => nav.push('Calendars'))} />
                </View>
              )
              : <Empty icon="calendar" title={tr('nothingThisMonth', lang)} body="" />}
          {shown.length > 0 && <T size="footnote" weight="medium" color={t.secondary} layout={{ paddingTop: 12, paddingHorizontal: 4 }}>{summary}</T>}
          {shown.length > 0 && <T size="footnote" color={t.muted} layout={{ paddingTop: 4, paddingHorizontal: 4 }}>{tr('monthDaysHint', lang)}</T>}
        </ScrollViewContent>
      </ScrollView>
      {/* Rows fade out under the filters instead of being cut off by them. */}
      <View isUserInteractionEnabled={false} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 18 }}
        style={{ background: { type: 'linear-gradient', colors: [t.screen, `${t.screen}00`], start: { x: 0, y: 0 }, end: { x: 0, y: 1 } } }} />
      </View>
      {anchor !== null && <TodayPill label={tr('today', lang)} onPress={() => setAnchor(null)} />}
    </View>
  )
  if (wide) {
    return (
      <SplitPage leftWidth={tools} header={null} left={
        <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent>
            {header}
            <FilterBar column value={filter} onChange={setFilter} lang={lang} />
          </ScrollViewContent>
        </ScrollView>
      }>
        {list}
      </SplitPage>
    )
  }
  return (
    <Page header={header}>
      <FilterBar value={filter} onChange={setFilter} lang={lang} />
      {list}
    </Page>
  )
}
