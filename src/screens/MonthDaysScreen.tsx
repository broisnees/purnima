/**
 * This month: the month's holidays, festivals and tithis on a page of their own. Back (or the
 * system back swipe) closes it; a row goes back to the calendar with that day selected. The
 * arrows step through months without leaving the page.
 */

import { useLayoutEffect, useMemo, useState } from 'react'
import { List, ListDataSource, ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { todayDay } from '../lib/bs'
import { AD_MONTHS, BS_MONTHS, digits, tr } from '../lib/i18n'
import { addMonths, monthModel, monthOf, type MonthRef } from '../lib/month'
import { requestJump } from '../state/jump'
import { useSettings } from '../state/settings'
import { useWeek } from '../state/week'
import { Empty, Header, IconButton, Page } from '../ui/components'
import { openDayActions } from '../ui/DayActions'
import { SheetHost } from '../ui/Sheet'
import { createNote } from '../state/notes'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { once } from '../lib/once'
import { FILTERS, MonthDays, filterRenderers, monthHighlights, onFilter, type Filter, type FilterRows, type GlanceKind } from '../ui/MonthGlance'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import type { RootNav, RootRoutes } from './routes'

export function MonthDaysScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const route = useRoute() as { params?: RootRoutes['MonthDays'] }
  const { lang, primary } = useSettings()
  const week = useWeek()
  const [ref, setRef] = useState<MonthRef>(() => route.params?.ref ?? monthOf(todayDay(), primary))
  const model = useMemo(() => monthModel(ref, primary, week.start, week.weekend), [ref, primary, week])
  const items = useMemo(() => monthHighlights(model, lang, t), [model, lang, t])
  const [filter, setFilter] = useState<Filter>('all')
  onFilter(setFilter)
  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter)

  const chipItems = () => FILTERS.map((x) => ({ type: 'chip' as const, key: x.value, data: { value: x.value, label: tr(x.label, lang), active: filter === x.value, dark: t.dark } }))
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

  // The same quick add as a long press on a calendar day: reminder, routine or a note dated that day.
  const add = (day: number) => openDayActions(day, lang, primary, {
    reminder: (d) => once(() => nav.push('Reminder', { day: d })),
    routine: (d) => once(() => nav.push('Routine', { day: d })),
    note: (d) => once(() => nav.push('Note', { id: createNote(`${weekdayName(d, lang)}, ${primary === 'bs' ? bsLabel(d, lang, true) : adLabel(d, lang, true)}\n\n`).id })),
  })

  const pick = (day: number) => {
    requestJump(day)
    nav.goBack()
  }

  return (
    <Page
      header={
        <Header
          title={`${months[ref.m - 1]} ${digits(ref.y, lang)}`}
          subtitle={summary || tr('nothingThisMonth', lang)}
          leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
          actions={
            <>
              <IconButton icon="chevron-left" size={40} onPress={() => setRef((r) => addMonths(r, -1))} />
              <IconButton icon="chevron-right" size={40} onPress={() => setRef((r) => addMonths(r, 1))} />
            </>
          }
        />
      }
    >
      {/* Filters scroll sideways across the full width. */}
      <List dataSource={chips} renderers={filterRenderers} horizontal layout={{ flex: 0, height: 34, marginTop: 8 }} contentPadding={{ left: 16, right: 8 }} showsHorizontalScrollIndicator={false} />
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32 }}>
          {shown.length === 0
            ? <Empty icon="calendar" title={tr('nothingThisMonth', lang)} body="" />
            : <MonthDays items={shown} lang={lang} primary={primary} onPick={pick} onAdd={add} />}
          {shown.length > 0 && <T size="footnote" color={t.muted} layout={{ paddingTop: 12, paddingHorizontal: 4 }}>{tr('monthDaysHint', lang)}</T>}
        </ScrollViewContent>
      </ScrollView>
      <SheetHost overlay />
    </Page>
  )
}
