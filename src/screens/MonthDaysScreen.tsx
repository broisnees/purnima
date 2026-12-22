/**
 * This month: the month's holidays, festivals, events from the calendars I follow and tithis. It is
 * the fourth tab, and also a page pushed from the calendar's header on the month shown there. The
 * arrows step through months in place; a row opens the calendar with that day selected.
 */

import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { List, ListDataSource, ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { adToDay, bsToDay } from '../lib/bs'
import { AD_MONTHS, BS_MONTHS, digits, tr } from '../lib/i18n'
import { addMonths, inRange, monthModel, monthOf, type MonthRef } from '../lib/month'
import { once } from '../lib/once'
import { requestJump } from '../state/jump'
import { useSettings } from '../state/settings'
import { followedOrgs, useCalendarDataVersion } from '../state/sync'
import { openTab, useTabReselect } from '../state/tabs'
import { useToday } from '../state/today'
import { useWeek } from '../state/week'
import { Button, Empty, Header, IconButton, Page } from '../ui/components'
import { openDayActions } from '../ui/DayActions'
import { haptic } from '../ui/feedback'
import { FILTERS, MonthDays, filterRenderers, monthHighlights, type Filter, type FilterRows, type GlanceKind } from '../ui/MonthGlance'
import { SheetHost } from '../ui/Sheet'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import type { RootNav, RootRoutes } from './routes'

/** The fourth tab. Tapping it again returns to the top of the current month. */
export function MonthTab() {
  const nav = useNavigation<RootNav>()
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
      action={<IconButton icon="settings" size={44} onPress={() => once(() => nav.push('Settings'))} />}
    />
  )
}

/** Pushed from the calendar's header. Back (or the system back swipe) closes it. */
export function MonthDaysScreen() {
  const nav = useNavigation<RootNav>()
  const route = useRoute() as { params?: RootRoutes['MonthDays'] }
  const { primary } = useSettings()
  const [anchor, setAnchor] = useState<number | null>(() => (route.params?.ref === undefined ? null : midMonth(route.params.ref, primary)))
  const pick = (day: number) => {
    requestJump(day)
    nav.goBack()
  }
  return (
    <MonthPage anchor={anchor} setAnchor={setAnchor} onPick={pick} leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}>
      <SheetHost overlay />
    </MonthPage>
  )
}

function midMonth(ref: MonthRef, primary: 'bs' | 'ad'): number {
  return primary === 'bs' ? bsToDay(ref.y, ref.m, 15) : adToDay(ref.y, ref.m, 15)
}

function MonthPage({ anchor, setAnchor, top = 0, onPick, leading, action, children }: {
  /**
   * A day inside the month shown; null follows today. A day rather than a month number, so the tab,
   * which stays mounted, survives a BS/AD switch and turns over with the month.
   */
  anchor: number | null
  setAnchor: (day: number | null) => void
  /** A new value scrolls back to the top. */
  top?: number
  onPick: (day: number) => void
  leading?: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const week = useWeek()
  const today = useToday()
  const syncVersion = useCalendarDataVersion()
  const current = monthOf(today, primary)
  const ref = anchor === null ? current : monthOf(anchor, primary)
  const model = useMemo(() => monthModel(ref, primary, week.start, week.weekend), [ref.y, ref.m, primary, week, syncVersion])
  const items = useMemo(() => monthHighlights(model, lang, t), [model, lang, t, syncVersion])
  const [filter, setFilter] = useState<Filter>('all')
  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter)

  const step = (n: number) => {
    const next = addMonths(ref, n)
    if (!inRange(next, primary)) return haptic('warning')
    setAnchor(next.y === current.y && next.m === current.m ? null : midMonth(next, primary))
  }

  const chipItems = () => FILTERS.map((x) => ({ type: 'chip' as const, key: x.value, data: { value: x.value, label: tr(x.label, lang), active: filter === x.value, dark: t.dark, pick: setFilter } }))
  // Filled at creation, so the first frame already has the chips.
  const [chips] = useState(() => {
    const s = new ListDataSource<FilterRows>({
      isContentEqualByType: { chip: (a, b) => a.data.label === b.data.label && a.data.active === b.data.active && a.data.dark === b.data.dark },
    })
    s.replaceData(chipItems())
    return s
  })
  useLayoutEffect(() => {
    chips.replaceData(chipItems())
  }, [chips, filter, lang, t.dark])

  const count = (k: GlanceKind) => items.filter((i) => i.kind === k).length
  // The line under the title has room for three counts; tithis, there every month, give way first.
  const summary = ([[count('holiday'), 'holidayCount', 'holidaysCount'], [count('festival'), 'festivalCount', 'festivalsCount'], [count('event'), 'event', 'events'], [count('moon'), 'moonDaysCount', 'moonDaysCount']] as const)
    .filter(([n]) => n > 0).slice(0, 3).map(([n, one, many]) => `${digits(n, lang)} ${tr(n === 1 ? one : many, lang)}`).join(' · ')
  const months = primary === 'bs' ? BS_MONTHS[lang] : AD_MONTHS[lang]

  // The same quick add as a long press on a calendar day: a reminder or routine dated that day.
  const add = (day: number) => openDayActions(day, lang, primary, {
    reminder: (d) => once(() => nav.push('Reminder', { day: d })),
    routine: (d) => once(() => nav.push('Routine', { day: d })),
  })

  return (
    <Page
      header={
        <Header
          title={`${months[ref.m - 1]} ${digits(ref.y, lang)}`}
          subtitle={summary || tr('nothingThisMonth', lang)}
          leading={leading}
          actions={
            <>
              <IconButton icon="chevron-left" size={44} onPress={() => step(-1)} />
              <IconButton icon="chevron-right" size={44} onPress={() => step(1)} />
              {action}
            </>
          }
        />
      }
    >
      {/* Filters scroll sideways across the full width. */}
      <List dataSource={chips} renderers={filterRenderers} horizontal layout={{ flex: 0, height: 40, marginTop: 8 }} contentPadding={{ left: 16, right: 8 }} showsHorizontalScrollIndicator={false} />
      {/* Another month or filter is another list, so it opens at its start (a ScrollView has no scroll-to). */}
      <ScrollView key={`${model.id}:${filter}:${top}`} layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32 }}>
          {shown.length > 0
            ? <MonthDays items={shown} lang={lang} primary={primary} onPick={onPick} onAdd={add} />
            : filter === 'event' && followedOrgs().length === 0
              ? (
                <View>
                  <Empty icon="building-community" title={tr('eventsFollowTitle', lang)} body={tr('eventsFollowBody', lang)} />
                  <Button label={tr('calendarsIFollow', lang)} tone="secondary" onPress={() => once(() => nav.push('Calendars'))} />
                </View>
              )
              : <Empty icon="calendar" title={tr('nothingThisMonth', lang)} body="" />}
          {shown.length > 0 && <T size="footnote" color={t.muted} layout={{ paddingTop: 12, paddingHorizontal: 4 }}>{tr('monthDaysHint', lang)}</T>}
        </ScrollViewContent>
      </ScrollView>
      {children}
    </Page>
  )
}
