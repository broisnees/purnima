import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, ScrollView, ScrollViewContent, View,
  type ViewRef,
} from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { localSunriseMs, localSunsetMs, KARANA_EN, KARANA_NE, limbs, NAKSHATRA_EN, NAKSHATRA_NE, YOGA_EN, YOGA_NE } from '../lib/astro'
import { dayToAd, dayToBs, dayToMs, todayDay } from '../lib/bs'
import type { Festival } from '../lib/festivals'
import { patroDate } from '../lib/tithiRepeat'
import { eventsOn } from '../lib/remote'
import { adLabel, bsLabel, formatTime, weekdayName } from '../lib/format'
import { AD_MONTHS, AD_MONTHS_SHORT, BS_MONTHS, WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import { addMonths, inRange, monthModel, monthOf, type MonthModel, type MonthRef } from '../lib/month'
import { agenda } from '../state/agenda'
import { hasJump, takeJump, useJumpVersion } from '../state/jump'
import { completeWithUndo, remindersBetween, useRemindersVersion, type Reminder } from '../state/reminders'
import { getSettings, updateSettings, useSettings } from '../state/settings'
import { useWeek } from '../state/week'
import { routinesOn, useRoutinesVersion, type Routine } from '../state/routines'
import { useCalendarDataVersion } from '../state/sync'
import { EventLine, HolidayPill, RoutineSection, eventTone } from '../ui/CalendarBits'
import { WeatherChip } from '../ui/WeatherCard'
import { Chip, Header, IconButton, Page, Row, Section, Separator } from '../ui/components'
import { DayCell, decorate } from '../ui/DayCell'
import { dismissSheet, presentSheet } from '../ui/Sheet'
import { haptic } from '../ui/feedback'
import { Icon } from '../ui/Icon'
import { SPRING, project, rubberBand } from '../ui/motion'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme, type Theme } from '../ui/theme'
import { once } from '../lib/once'
import { MonthPicker } from './MonthPicker'
import type { RootNav } from './routes'
import { Timeline, type Landing } from './Timeline'
import { TodayView } from './TodayView'
import { LunarView } from './LunarView'
import { createNote } from '../state/notes'
import { openDayActions } from '../ui/DayActions'
import { TithiSchedule } from '../ui/TithiSchedule'
import { openDateConverter } from '../ui/DateConverter'
import { ViewButton } from '../ui/ViewSwitch'
import { MonthDays, monthHighlights } from '../ui/MonthGlance'
import { useToday } from '../state/today'

/**
 * The value as it was a moment ago. Lets the grid swap in one frame and the heavier panels below
 * (day card, festival list) follow in the next, so no single frame does all the work.
 */
function useLagged<T>(value: T, ms: number): T {
  const [lagged, setLagged] = useState(value)
  useEffect(() => {
    if (Object.is(lagged, value)) return
    const id = setTimeout(() => setLagged(value), ms)
    return () => clearTimeout(id)
  }, [value])
  return lagged
}

/**
 * The Calendar tab shows one of three modes: Grid, Timeline or Day. The app reopens on the last
 * one used. Switching between Day and the month modes fades so it reads as one surface, not a jump.
 */
export function CalendarScreen() {
  const nav = useNavigation<RootNav>()
  const { lang, primary, calView } = useSettings()
  const today = useToday()
  const remindersVersion = useRemindersVersion()
  const wrap = useRef<ViewRef>(null)
  const firstMount = useRef(true)
  const day = calView === 'day'
  // A search result opens the grid; the month view then takes the day and selects it.
  const jumpVersion = useJumpVersion()
  useEffect(() => {
    if (hasJump() && getSettings().calView === 'day') updateSettings({ calView: 'grid' })
  }, [jumpVersion])
  useLayoutEffect(() => {
    if (firstMount.current) {
      firstMount.current = false
      return
    }
    const v = wrap.current
    if (v === null) return
    v.opacity = 0
    v.setScale(0.985, 0.985, 1)
    v.animate(0.2, AnimationCurve.EaseOut, () => { v.opacity = 1; v.setScale(1, 1, 1) }).startAnimation()
  }, [day])
  const newDatedNote = (d: number) =>
    once(() => nav.push('Note', { id: createNote(`${weekdayName(d, lang)}, ${primary === 'bs' ? bsLabel(d, lang, true) : adLabel(d, lang, true)}\n\n`).id }))
  return (
    <View ref={wrap} layout={{ flex: 1 }}>
      {day ? (
        <TodayView
          today={today}
          lang={lang}
          primary={primary}
          remindersVersion={remindersVersion}
          onSearch={() => once(() => nav.push('Search'))}
          onSettings={() => once(() => nav.push('Settings'))}
          onAdd={(d) => once(() => nav.push('Reminder', { day: d }))}
          onNote={newDatedNote}
          onRoutineNew={(d) => once(() => nav.push('Routine', { day: d }))}
          onOpen={(id) => once(() => nav.push('Reminder', { id }))}
          onRoutine={(id) => once(() => nav.push('Routine', { id }))}
        />
      ) : (
        <MonthScreen />
      )}
    </View>
  )
}

/** Points scrolled past which most of the grid is off screen. */
const SCROLLED_AWAY = 120

function MonthScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary, calView, cells: cellPrefs, timeline: timelinePrefs, showRoutines, fadePast } = useSettings()
  const week = useWeek()
  const today = useToday()
  const [ref, setRef] = useState<MonthRef>(() => monthOf(todayDay(), primary))
  const [selected, setSelected] = useState(today)
  // A request for the lists to scroll to a day even when its month is already open: a jump, or Today.
  const [land, setLand] = useState<Landing | null>(null)
  const landOn = (day: number) => setLand((l) => ({ day, n: (l?.n ?? 0) + 1 }))
  const jumpVersion = useJumpVersion()
  useEffect(() => {
    const day = takeJump()
    if (day === null) return
    setRef(monthOf(day, primary))
    setSelected(day)
    landOn(day)
  }, [jumpVersion])
  const remindersVersion = useRemindersVersion()
  const syncVersion = useCalendarDataVersion()
  const routinesVersion = useRoutinesVersion()

  // Switching BS/AD keeps the selected day in view.
  const lastPrimary = useRef(primary)
  if (lastPrimary.current !== primary) {
    lastPrimary.current = primary
    setRef(monthOf(selected, primary))
  }

  const model = useMemo(() => monthModel(ref, primary, week.start, week.weekend), [ref, primary, week, syncVersion])
  // Warm the neighbours once the frame is up, so a swipe swaps in a ready month.
  useEffect(() => {
    const id = setTimeout(() => {
      for (const n of [-1, 1]) {
        const next = addMonths(ref, n)
        if (inRange(next, primary)) monthModel(next, primary, week.start, week.weekend)
      }
    }, 300)
    return () => clearTimeout(id)
  }, [ref, primary, week])

  // Reminders and one-off routine items by day: one pass per month or data change.
  const agendaDays = useMemo(
    () => agenda(model.cells[0]!.day, model.cells[model.cells.length - 1]!.day, showRoutines),
    [model, remindersVersion, routinesVersion, showRoutines],
  )
  // What every cell shows, decided once here when Grid is active; skipped in Timeline and Lunar.
  const decos = useMemo(
    () => (calView === 'grid' ? model.cells.map((c) => decorate(c, cellPrefs, lang, t, agendaDays.has(c.day))) : []),
    [calView, model, cellPrefs, lang, t, agendaDays],
  )

  /** Where Timeline and Lunar open a month I turn to: today in the current month, else the 1st. */
  const startOf = (m: MonthModel) => (today >= m.first && today <= m.last ? today : m.first)
  const go = (n: number) => {
    const next = addMonths(ref, n)
    if (!inRange(next, primary)) return
    setRef(next)
    const m2 = monthModel(next, primary, week.start, week.weekend)
    if (calView !== 'grid') return setSelected(startOf(m2))
    // The grid keeps the selection on the same day of month where it exists.
    const sel = primary === 'bs' ? dayToBs(selected) : dayToAd(selected)
    if (sel !== null) setSelected(Math.min(m2.first + sel.d - 1, m2.last))
  }
  const goToday = () => {
    setRef(monthOf(today, primary))
    setSelected(today)
    landOn(today)
  }
  /** From the month picker: show that month; the grid keeps the selected day of month where it exists. */
  const goTo = (next: MonthRef) => {
    if (!inRange(next, primary)) return
    const sel = primary === 'bs' ? dayToBs(selected) : dayToAd(selected)
    const m2 = monthModel(next, primary, week.start, week.weekend)
    setRef(next)
    if (calView !== 'grid') return setSelected(startOf(m2))
    setSelected(today >= m2.first && today <= m2.last ? today : Math.min(m2.first + (sel?.d ?? 1) - 1, m2.last))
  }
  const live = useRef({ go, goToday, goTo, ref, primary, today })
  live.current = { go, goToday, goTo, ref, primary, today }

  const gridRef = useRef<ViewRef>(null)
  /** The day card and month list under the grid. */
  const panelsRef = useRef<ViewRef>(null)
  // A month opens at the top. A ScrollView has no scroll-to, so when the grid is mostly scrolled away
  // the new month gets a fresh one; closer than that the grid is in view and keeps its cells.
  const scrollY = useRef(0)
  if (calView !== 'grid') scrollY.current = 0
  const page = useRef({ id: model.id, key: 0 })
  if (page.current.id !== model.id) {
    const away = calView === 'grid' && scrollY.current > SCROLLED_AWAY
    page.current = { id: model.id, key: page.current.key + (away ? 1 : 0) }
    if (away) scrollY.current = 0
  }
  const motion = useRef({ busy: false, queued: 0 })

  /**
   * Slides the month out, swaps it while it is invisible, and springs the new one in from the other
   * side. A swipe or tap made mid-flight is buffered and played right after, never dropped.
   */
  const slide = (dir: number, apply?: () => void) => {
    const v = gridRef.current
    const m = motion.current
    if (v === null) return
    if (m.busy) {
      m.queued = dir
      return
    }
    if (apply === undefined && !inRange(addMonths(live.current.ref, dir), live.current.primary)) {
      haptic('warning')
      v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      return
    }
    m.busy = true
    const width = v.getFrame().width
    v.animate(0.1, AnimationCurve.EaseIn, () => { v.setTranslation(-dir * width * 0.28, 0, 0); v.opacity = 0 }).startAnimation()
    // A month with more or fewer weeks moves everything below the grid, and the panels follow a few
    // frames later. They fade out with the old month and back in once the new one has settled.
    const old = panelsRef.current
    old?.animate(0.1, AnimationCurve.EaseIn, () => { old.opacity = 0 }).startAnimation()
    setTimeout(() => {
      ;(apply ?? (() => live.current.go(dir)))()
      haptic('selection')
      v.setTranslation(dir * width * 0.28, 0, 0)
      v.animateSpring(SPRING.settle[0], SPRING.settle[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      setTimeout(() => {
        const panels = panelsRef.current
        panels?.animate(0.16, AnimationCurve.EaseOut, () => { panels.opacity = 1 }).startAnimation()
        m.busy = false
        if (m.queued !== 0) {
          const q = m.queued
          m.queued = 0
          slideRef.current(q)
        }
      }, 140)
    }, 100)
  }
  const slideRef = useRef(slide)
  slideRef.current = slide

  // Every month view: a sideways swipe on the month title turns the month (the lists themselves
  // stay free for scrolling and the moon). The title follows the finger, then springs back.
  const titlePan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = r.translation(v)
      return Math.abs(x) > Math.abs(y)
    }
    p.onPan = (r, v) => {
      const dx = rubberBand(r.translation(v).x, 90)
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        v.setTranslation(dx, 0, 0)
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const landing = dx + project(r.velocity(v).x, 0.99)
      if (r.state === GestureRecognizerState.Ended && Math.abs(landing) > 60) {
        const dir = landing < 0 ? 1 : -1
        if (gridRef.current !== null) slideRef.current(dir) // the grid slides its month across
        else if (inRange(addMonths(live.current.ref, dir), live.current.primary)) {
          haptic('selection')
          live.current.go(dir)
        } else haptic('warning')
      }
      v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setTranslation(0, 0, 0)).startAnimation()
    }
    return [p]
  }, [])

  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = r.translation(v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (r, v) => {
      const width = v.getFrame().width || 1
      const raw = r.translation(v).x
      const dir = raw < 0 ? 1 : -1
      const busy = motion.current.busy
      const open = inRange(addMonths(live.current.ref, dir), live.current.primary)
      // Past the first or last month the grid resists like a rubber band.
      const dx = open ? raw : rubberBand(raw, width * 0.25)
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        if (busy) return
        v.setTranslation(dx, 0, 0)
        v.opacity = 1 - Math.min(0.45, Math.abs(dx) / width)
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const vx = r.velocity(v).x
      // Where the flick would land decides, not just how far the finger went.
      const landing = dx + project(vx, 0.99)
      const flip = r.state === GestureRecognizerState.Ended && open && Math.abs(landing) > width * 0.3 && Math.sign(landing) === Math.sign(dx)
      if (busy) {
        if (flip) motion.current.queued = dir
        return
      }
      if (!flip) {
        v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
        return
      }
      slideRef.current(dir)
    }
    return p
  }, [])

  const months = primary === 'bs' ? BS_MONTHS[lang] : AD_MONTHS[lang]
  const title = `${months[ref.m - 1]} ${digits(ref.y, lang)}`
  const yearBs = dayToBs(model.last)?.y
  const status = yearBs === undefined || yearBs > 2083 ? (lang === 'ne' ? 'अनुमानित' : 'Projected')
    : yearBs < 2067 ? (lang === 'ne' ? 'गणना' : 'Calculated') : ''
  const subtitle = [status, otherRangeLabel(model.first, model.last, primary, lang)].filter(Boolean).join(' · ')
  const isCurrent = today >= model.first && today <= model.last
  const jumpToday = () => {
    if (calView === 'timeline' || calView === 'lunar') {
      goToday()
      return
    }
    const target = monthOf(today, primary)
    const dir = target.y * 12 + target.m > ref.y * 12 + ref.m ? 1 : -1
    slide(dir, () => live.current.goToday())
  }
  const openPicker = () => {
    haptic('light')
    presentSheet(
      <MonthPicker
        primary={primary}
        lang={lang}
        current={ref}
        todayRef={monthOf(today, primary)}
        onPick={(next) => dismissSheet(() => live.current.goTo(next))}
        onToday={() => dismissSheet(() => live.current.goToday())}
        onConvert={() => dismissSheet(() => openDateConverter(lang, primary, (d) => dismissSheet(() => {
          live.current.goTo(monthOf(d, primary))
          setSelected(d)
        })))}
      />,
      // The year list scrolls, so only the grabber drags the sheet down.
      { scrolls: true },
    )
  }
  // In the timeline a tap on a day opens it in the grid, selected, with its detail card.
  // Picking a day in the timeline or lunar list selects it in place; the view never changes under me.
  const pickFromTimeline = (day: number) => setSelected(day)

  const addOn = (day: number) => once(() => nav.push('Reminder', { day }))
  const addNoteOn = (day: number) =>
    once(() => nav.push('Note', { id: createNote(`${weekdayName(day, lang)}, ${primary === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true)}\n\n`).id }))
  // Quick add (header + or long press on a day): reminder, routine or a note dated that day.
  const dayActions = (day: number) => {
    setSelected(day)
    openDayActions(day, lang, primary, {
      reminder: addOn,
      routine: (d) => once(() => nav.push('Routine', { day: d })),
      note: addNoteOn,
    })
  }
  const select = (day: number) => {
    if (day === selected) return
    // Tapping a greyed day from the next or previous month turns the page to it.
    const outside = day < model.first ? -1 : day > model.last ? 1 : 0
    if (outside !== 0) slide(outside, () => { setRef(monthOf(day, primary)); setSelected(day) })
    else setSelected(day)
  }

  // Stable handlers for the cells: with fresh closures every render, memo could not skip any of
  // the 42 cells; now picking a day re-renders the two cells whose selection changed.
  const handlers = useRef({ select, dayActions })
  handlers.current = { select, dayActions }
  const onCellSelect = useCallback((day: number) => handlers.current.select(day), [])
  const onCellLong = useCallback((day: number) => handlers.current.dayActions(day), [])

  const detailDay = useLagged(selected, 16)
  // The list trails a month flip; new data for the month already shown lands with the grid, in one frame.
  const laggedModel = useLagged(model, 90)
  const listModel = laggedModel.id === model.id ? model : laggedModel
  const highlights = useMemo(() => (calView === 'grid' ? monthHighlights(listModel, lang, t) : []), [calView, listModel, lang, t])

  // Back to today floats at the bottom centre whenever viewing another month or another selected day.
  const todayFab = isCurrent && selected === today ? null : (
    <View layout={{ position: 'absolute', bottom: 20, alignSelf: 'center' }}>
      <Pressable onPress={jumpToday} haptic="selection" pressScale={0.95}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, minHeight: 44 }}
        style={{ background: t.primary, cornerRadius: 22, boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 18, color: '#00000040' }] }}>
        <Icon name="calendar" size={18} color={t.onPrimary} />
        <T weight="semibold" color={t.onPrimary}>{tr('today', lang)}</T>
      </Pressable>
    </View>
  )

  const cellWidth = '14.2857%'
  // The title opens the month picker; the view button opens the view sheet.
  const header = (
    <View>
    <Header
      title={title}
      subtitle={subtitle}
      onTitlePress={openPicker}
      titleGestures={titlePan}
      actions={
        <>
          <IconButton icon="search" size={40} onPress={() => once(() => nav.push('Search'))} />
          <IconButton icon="star" size={40} onPress={() => once(() => nav.push('MonthDays', { ref }))} />
          <ViewButton view={calView} lang={lang} />
          <IconButton icon="settings" size={40} onPress={() => once(() => nav.push('Settings'))} />
        </>
      }
    />
    <WeatherChip lang={lang} />
    </View>
  )

  if (calView === 'lunar') {
    return (
      <Page header={header}>
        <View layout={{ flex: 1 }}>
        <LunarView
          model={model}
          today={today}
          selected={selected}
          land={land}
          lang={lang}
          primary={primary}
          weekend={week.weekend}
          agendaDays={agendaDays}
          dataKey={`${remindersVersion}:${routinesVersion}:${syncVersion}`}
          onPick={pickFromTimeline}
          onLong={dayActions}
          onMoon={(tithi) => once(() => nav.push('Moon', { tithi }))}
          onOpen={(id, routine) => once(() => (routine ? nav.push('Routine', { id }) : nav.push('Reminder', { id })))}
        />
        {todayFab}
        </View>
      </Page>
    )
  }

  if (calView === 'timeline') {
    return (
      <Page header={header}>
        <View layout={{ flex: 1 }}>
        <Timeline
          model={model}
          today={today}
          selected={selected}
          land={land}
          lang={lang}
          primary={primary}
          agendaDays={agendaDays}
          dataKey={`${remindersVersion}:${routinesVersion}:${syncVersion}`}
          prefs={timelinePrefs}
          onPick={pickFromTimeline}
          onLong={dayActions}
          onOpen={(id, routine) => once(() => (routine ? nav.push('Routine', { id }) : nav.push('Reminder', { id })))}
        />
        {todayFab}
        </View>
      </Page>
    )
  }

  return (
    <Page header={header}>
      <View layout={{ flex: 1 }}>
      <ScrollView key={page.current.key} layout={{ flex: 1 }} showsVerticalScrollIndicator={false} onScroll={(e) => { scrollY.current = e.contentOffset.y }}>
        <ScrollViewContent layout={{ paddingBottom: 32 }}>
          <View layout={{ flexDirection: 'row', paddingHorizontal: 8, paddingTop: 14, paddingBottom: 8 }}>
            {week.order.map((wd, i) => {
              return (
                <T key={i} size="caption" weight="semibold" color={(week.weekend & (1 << wd)) !== 0 ? t.holiday : t.secondary} textAlign="center" layout={{ width: cellWidth }} numberOfLines={1}>
                  {WEEKDAYS_SHORT[lang][wd]!}
                </T>
              )
            })}
          </View>
          <View ref={gridRef} gestureRecognizers={[pan]} layout={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: 8, borderWidth: 1 }} style={{ borderColor: t.separator }}>
            {model.cells.map((c, i) => (
              <DayCell
                key={i}
                cell={c}
                deco={decos[i]!}
                other={cellPrefs.other}
                width={cellWidth}
                edge={i % 7 === 6}
                last={i >= model.cells.length - 7}
                lang={lang}
                theme={t}
                today={c.day === today}
                selected={c.day === selected}
                past={fadePast && c.day < today}
                onSelect={onCellSelect}
                onLong={onCellLong}
              />
            ))}
          </View>
          <View ref={panelsRef}>
          <DayDetail day={detailDay} today={today} lang={lang} primary={primary} dataVersion={remindersVersion + syncVersion + routinesVersion} onAdd={() => addOn(selected)} onNote={() => addNoteOn(selected)} onOpen={(id) => once(() => nav.push('Reminder', { id }))} onRoutine={(id) => once(() => nav.push('Routine', { id }))} />
          {highlights.length > 0 && (
            <View layout={{ paddingHorizontal: 16, paddingTop: 24, gap: 8 }}>
              <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{tr('thisMonth', lang)}</T>
              <MonthDays items={highlights} lang={lang} primary={primary} onPick={setSelected} />
            </View>
          )}
          </View>
        </ScrollViewContent>
      </ScrollView>
      {todayFab}
      </View>
    </Page>
  )
}

function otherRangeLabel(first: number, last: number, primary: 'bs' | 'ad', lang: Lang): string {
  if (primary === 'bs') {
    const a = dayToAd(first)
    const b = dayToAd(last)
    const am = lang === 'en' ? AD_MONTHS_SHORT : AD_MONTHS[lang]
    if (a.y === b.y) return `${am[a.m - 1]} – ${am[b.m - 1]} ${digits(b.y, lang)}`
    return `${am[a.m - 1]} ${digits(a.y, lang)} – ${am[b.m - 1]} ${digits(b.y, lang)}`
  }
  const a = dayToBs(first)
  const b = dayToBs(last)
  if (a === null || b === null) return ''
  const bm = BS_MONTHS[lang]
  if (a.y === b.y) return `${bm[a.m - 1]} – ${bm[b.m - 1]} ${digits(b.y, lang)}`
  return `${bm[a.m - 1]} ${digits(a.y, lang)} – ${bm[b.m - 1]} ${digits(b.y, lang)}`
}

const NO_ROUTINES: readonly Routine[] = []

function DayDetail({
  day, today, lang, primary, dataVersion, onAdd, onNote, onOpen, onRoutine,
}: {
  day: number
  today: number
  lang: Lang
  primary: 'bs' | 'ad'
  /** Changes when reminders, routines or synced calendars change. */
  dataVersion: number
  onAdd: () => void
  onNote: () => void
  onOpen: (id: string) => void
  onRoutine: (id: string) => void
}) {
  const t = useTheme()
  const card = useRef<ViewRef>(null)
  const prevDay = useRef(day)
  // The card slides in from the side of the newly picked day, so the eye follows the change.
  useLayoutEffect(() => {
    const v = card.current
    const dir = Math.sign(day - prevDay.current)
    prevDay.current = day
    if (v === null || dir === 0) return
    v.setTranslation(dir * 18, 0, 0)
    v.opacity = 0.4
    v.animateSpring(SPRING.settle[0], SPRING.settle[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
  }, [day])
  const reminders = useMemo<Reminder[]>(() => {
    void dataVersion
    return remindersBetween(dayToMs(day), dayToMs(day + 1))
  }, [day, dataVersion])
  const festivals = useMemo(() => eventsOn(day), [day, dataVersion])
  const holiday = festivals.some((f) => f.holiday)
  const { showRoutines } = useSettings()
  const routines = useMemo(() => (showRoutines ? routinesOn(day) : NO_ROUTINES), [day, dataVersion, showRoutines])

  const primaryDate = primary === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true)
  const otherDate = primary === 'bs' ? adLabel(day, lang, true) : bsLabel(day, lang, true)
  const { full } = patroDate(day, lang)
  // Yoga · karana · nakshatra at sunrise, the way a printed patro lists them.
  const limbLine = useMemo(() => {
    const l = limbs(day)
    const ne = lang === 'ne'
    return [(ne ? YOGA_NE : YOGA_EN)[l.yoga], (ne ? KARANA_NE : KARANA_EN)[l.karana], (ne ? NAKSHATRA_NE : NAKSHATRA_EN)[l.nakshatra]].join(' · ')
  }, [day, lang])

  return (
    <View layout={{ paddingHorizontal: 16, paddingTop: 16, gap: 12 }}>
      <View ref={card} layout={{ padding: 18, gap: 12 }} style={{ background: t.groupedCard, cornerRadius: 22 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View layout={{ flex: 1, gap: 2 }}>
            {/* The day's status sits with its name: today, the weekday and, on a public holiday, one red tag. */}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 }}>
              <T size="footnote" weight="semibold" color={day === today ? t.primaryText : t.secondary} numberOfLines={1} layout={{ flexShrink: 1 }}>
                {day === today ? `${tr('today', lang)} · ${weekdayName(day, lang)}` : weekdayName(day, lang)}
              </T>
              {holiday && <HolidayPill lang={lang} />}
            </View>
            <T size="title" weight="bold" color={holiday ? t.holiday : t.foreground}>{primaryDate}</T>
            <T size="sm" color={t.secondary}>{otherDate}</T>
          </View>
          <View layout={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={onNote} haptic="light" pressScale={0.88} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.selected, cornerRadius: 22 }}>
              <Icon name="notes" size={20} color={t.foreground} />
            </Pressable>
            <Pressable onPress={onAdd} haptic="light" pressScale={0.88} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.primary, cornerRadius: 22 }}>
              <Icon name="plus" size={22} color={t.onPrimary} />
            </Pressable>
          </View>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="moon" size={18} color={t.iconMuted} />
          <View layout={{ flex: 1 }}>
            <T weight="medium" color={t.foreground}>{full}</T>
          </View>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="sparkles" size={18} color={t.iconMuted} />
          <T size="sm" color={t.secondary} layout={{ flex: 1 }}>{limbLine}</T>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="sun" size={18} color={t.iconMuted} />
          <T size="sm" color={t.secondary} layout={{ flex: 1 }}>
            {`${tr('sunrise', lang)} ${formatTime(localSunriseMs(day), lang)}   ·   ${tr('sunset', lang)} ${formatTime(localSunsetMs(day), lang)}`}
          </T>
        </View>
        {festivals.length > 0 && (
          <View layout={{ paddingTop: 12, gap: 2 }}>
            <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1 }} style={{ background: t.separator }} />
            <View layout={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <T size="footnote" weight="semibold" color={t.secondary} layout={{ flex: 1 }}>{tr('dayObservances', lang)}</T>
              <T size="caption" color={t.muted}>{digits(festivals.length, lang)}</T>
            </View>
            {festivals.map((f) => <EventLine key={f.id ?? f.en} f={f} lang={lang} />)}
          </View>
        )}
        <TithiSchedule day={day} primary={primary} lang={lang} bare />
      </View>
      {reminders.length > 0 && (
        <Section>
          {reminders.map((r, i) => (
            <View key={r.id}>
              {i > 0 && <Separator inset={52} />}
              <Pressable onPress={() => onOpen(r.id)} pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 16, paddingVertical: 6, minHeight: 56 }}>
                <Pressable onPress={() => completeWithUndo(r.id, lang)} haptic="success" pressScale={0.8} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="circle" size={22} color={t.iconMuted} />
                </Pressable>
                <View layout={{ flex: 1 }}>
                  <T weight="medium" color={t.foreground} numberOfLines={2}>{r.title}</T>
                  <T size="sm" color={t.secondary}>{formatTime(r.at, lang)}{r.repeat !== 'none' ? ' · ↻' : ''}</T>
                </View>
              </Pressable>
            </View>
          ))}
        </Section>
      )}
      <RoutineSection routines={routines} day={day} lang={lang} onOpen={onRoutine} />
      {reminders.length === 0 && day >= today && (
        <Section>
          <Row label={tr('addReminder', lang)} icon="bell" iconColor={t.primaryText} iconBackground={t.primarySoft} onPress={onAdd} />
        </Section>
      )}
    </View>
  )
}
