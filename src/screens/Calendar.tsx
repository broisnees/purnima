import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, ScrollView, ScrollViewContent, View, useSafeAreaInsets,
  type ViewRef,
} from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { localSunriseMs, localSunsetMs, KARANA_EN, KARANA_NE, limbs, NAKSHATRA_EN, NAKSHATRA_NE, YOGA_EN, YOGA_NE } from '../lib/astro'
import { dayToAd, dayToBs, dayToMs, todayDay } from '../lib/bs'
import type { Festival } from '../lib/festivals'
import { patroDate } from '../lib/tithiRepeat'
import { eventsOn } from '../lib/remote'
import { adLabel, bsLabel, formatTime, otherRangeLabel, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import { addMonths, inRange, monthModel, monthOf, type MonthModel, type MonthRef } from '../lib/month'
import { agenda } from '../state/agenda'
import { hasJump, takeJump, useJumpVersion } from '../state/jump'
import { completeWithUndo, remindersBetween, useRemindersVersion, type Reminder } from '../state/reminders'
import { getSettings, updateSettings, useSettings } from '../state/settings'
import { markDays, setMarking, startMarking, toggleMark, useMarking, useMarks, type Mark } from '../state/marks'
import { dayStatus, useWeek } from '../state/week'
import { routinesOn, useRoutinesVersion, type Routine } from '../state/routines'
import { useCalendarDataVersion } from '../state/sync'
import { DetailsRow, EventLine, HolidayPill, RoutineSection, WorkDayButton, WorkingPill, eventTone } from '../ui/CalendarBits'
import { WeatherChip } from '../ui/WeatherCard'
import { Chip, Header, IconButton, Page, Row, Section, Separator, SplitPage } from '../ui/components'
import { DayCell, TILE_MIN, ZOOMS, cellGrow, decorate, fitMonth, monthPrints, tileHeight, type Zoom } from '../ui/DayCell'
import { EDGE, GridZoom, LABEL } from '../ui/gridZoom'
import { dismissSheet, presentSheet } from '../ui/Sheet'
import { haptic } from '../ui/feedback'
import { Icon } from '../ui/Icon'
import { RAIL, useWindow } from '../ui/window'
import { MarkBar } from '../ui/Marks'
import { useMonthSwipe } from '../ui/useMonthSwipe'
import { SPRING, project, rubberBand, heading } from '../ui/motion'
import { Pressable } from '../ui/Pressable'
import { T, TypeContext } from '../ui/T'
import { useTheme, type Theme } from '../ui/theme'
import { once } from '../lib/once'
import { MonthPicker } from './MonthPicker'
import type { RootNav } from './routes'
import { Timeline, type Landing } from './Timeline'
import { TodayView } from './TodayView'
import { LunarView } from './LunarView'
import { MinimalView } from './MinimalView'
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
  /** Day and Minimal are screens of their own; the rest share the month's. */
  const page = calView === 'day' || calView === 'minimal' ? calView : 'month'
  // A search result opens the grid; the month view then takes the day and selects it.
  const jumpVersion = useJumpVersion()
  useEffect(() => {
    if (hasJump() && (getSettings().calView === 'day' || getSettings().calView === 'minimal')) updateSettings({ calView: 'grid' })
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
  }, [page])
  return (
    <View ref={wrap} layout={{ flex: 1 }}>
      {page === 'minimal' ? (
        <MinimalView today={today} lang={lang} primary={primary} onLong={(d) => openDayActions(d, lang, primary, {
          reminder: (x) => once(() => nav.push('Reminder', { day: x })),
          routine: (x) => once(() => nav.push('Routine', { day: x })),
        })} />
      ) : page === 'day' ? (
        <TodayView
          today={today}
          lang={lang}
          primary={primary}
          remindersVersion={remindersVersion}
          onSearch={() => once(() => nav.push('Search'))}
          onAdd={(d) => once(() => nav.push('Reminder', { day: d }))}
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
/** The weekday names over the grid. */
const WEEKDAYS_HEIGHT = 38
/** A window this wide is a tablet's, even upright. */
const TABLET = 600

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
  // Zoom: the tiles are drawn for `zoom`; the controller moves them between zooms and sideways.
  const [zoom, setZoom] = useState<Zoom>(() => getSettings().gridZoom)
  const win = useWindow()
  const insets = useSafeAreaInsets()
  /** Sideways the grid takes the left of the page and shows the whole month; what goes with it is on the right. */
  const split = win.wide
  const pageWidth = win.w - (split ? RAIL + 1 + insets.left + insets.right : 0)
  const gridWidth = split ? Math.round(pageWidth * (win.w >= 1000 ? 0.64 : 0.55)) : pageWidth
  const type = useContext(TypeContext)
  const grid = useMemo(() => new GridZoom(), [])
  grid.onLevel = setZoom
  grid.onRest = (z) => updateSettings({ gridZoom: z })
  const rows = model.cells.length / 7
  const tiles = useMemo(() => ZOOMS.map((z, i) => {
    const width = (gridWidth - 2 * EDGE) / z.columns
    const k = cellGrow(i as Zoom, type.scale, type.system)
    const own = tileHeight(i as Zoom, k, cellPrefs.other, monthPrints(cellPrefs))
    if (i > 0 || (!split && gridWidth < TABLET)) return { width, height: own, look: i as Zoom, grow: k }
    // The whole month fills the height there is; on an upright tablet, a little over half.
    const room = split ? win.h - insets.top - Math.max(insets.bottom, 8) - WEEKDAYS_HEIGHT : win.h * 0.55
    const height = Math.max(split ? TILE_MIN : own, Math.min(168, room / rows))
    return { width, height, ...fitMonth(width, height, type.scale * type.system, cellPrefs.other, monthPrints(cellPrefs)) }
  }), [gridWidth, type, cellPrefs, split, win.h, insets, rows])

  const live = useRef({ go, goToday, goTo, ref, primary, today })
  live.current = { go, goToday, goTo, ref, primary, today }

  const gridRef = useRef<ViewRef>(null)
  /** The day card and month list under the grid. */
  const panelsRef = useRef<ViewRef>(null)
  // A month opens at the top. A ScrollView has no scroll-to, so when the grid is mostly scrolled away
  // the new month gets a fresh one; closer than that the grid is in view and keeps its cells.
  const scrollY = useRef(0)
  const strip = useRef<ViewRef>(null)
  /** How far the weekday names are pushed off the top. */
  const pushed = useRef(0)
  if (calView !== 'grid') scrollY.current = 0
  const page = useRef({ id: model.id, key: 0 })
  if (page.current.id !== model.id) {
    const away = calView === 'grid' && scrollY.current > SCROLLED_AWAY
    page.current = { id: model.id, key: page.current.key + (away ? 1 : 0) }
    if (away) scrollY.current = 0
  }
  const motion = useRef({ busy: false, queued: 0 })
  /** Set by a swipe past the end of a zoomed month: the next one opens at the end it came from. */
  const turnedTo = useRef(0)
  /** The grid is moving under a finger. A day that moves along with it would still take the touch for a tap. */
  const dragging = useRef(false)

  /**
   * Slides the month out, swaps it while it is invisible, and springs the new one in from the other
   * side. A swipe or tap made mid-flight is buffered and played right after, never dropped.
   */
  const slide = (dir: number, apply?: () => void, turned = false) => {
    const v = gridRef.current
    const m = motion.current
    if (v === null) {
      // Timeline and Lunar have no grid to slide: change the month in place.
      apply?.()
      return
    }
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
      if (turned) turnedTo.current = dir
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
  // stay free for scrolling and the moon).
  const titlePan = useMonthSwipe((dir) => {
    if (gridRef.current !== null) slideRef.current(dir) // the grid slides its month across
    else if (inRange(addMonths(live.current.ref, dir), live.current.primary)) {
      haptic('selection')
      live.current.go(dir)
    } else haptic('warning')
  })

  /** Days being selected: from the one under the finger's start to the one under it now, marked or cleared. */
  const [paint, setPaint] = useState<{ from: number; to: number; on: boolean } | null>(null)
  const painting = useRef<{ from: number; to: number; on: boolean } | null>(null)
  const brushRef = useRef<Mark | undefined>(undefined)
  const firstCell = useRef(0)
  firstCell.current = model.cells[0]!.day
  const paintPan = (state: GestureRecognizerState, dx: number, dy: number) => {
    const mark = brushRef.current
    if (mark === undefined) return
    const { x, y } = grid.down
    if (state === GestureRecognizerState.Began) {
      const from = firstCell.current + grid.tileUnder(x, y)
      // A selection that starts on a marked day clears.
      painting.current = { from, to: from, on: !mark.days.includes(from) }
    }
    const now = painting.current
    if (now === null) return
    if (state === GestureRecognizerState.Began || state === GestureRecognizerState.Changed) {
      const to = firstCell.current + grid.tileUnder(x + dx, y + dy)
      if (state === GestureRecognizerState.Changed && to === now.to) return
      painting.current = { ...now, to }
      haptic('selection')
      setPaint(painting.current)
      return
    }
    painting.current = null
    setPaint(null)
    if (state === GestureRecognizerState.Ended) markDays(mark.id, Math.min(now.from, now.to), Math.max(now.from, now.to), now.on)
  }
  const paintRef = useRef(paintPan)
  paintRef.current = paintPan

  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.maximumNumberOfTouches = 1
    let from = 0
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = heading(r, v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (r, v) => {
      const width = v.getFrame().width || 1
      if (r.state === GestureRecognizerState.Began) dragging.current = true
      else if (r.state !== GestureRecognizerState.Changed) setTimeout(() => { dragging.current = false }, 60)
      // While I mark days the finger selects them; the title still turns the month.
      if (painting.current !== null || (brushRef.current !== undefined && !grid.zoomed && !grid.pinching && r.state === GestureRecognizerState.Began)) {
        const { x, y } = r.translation(v)
        paintRef.current(r.state, x, y)
        return
      }
      // The finger leaves the grid's own slide to the zoom while two are down.
      if (grid.pinching) {
        if (!motion.current.busy) { v.setTranslation(0, 0, 0); v.opacity = 1 }
        return
      }
      if (r.state === GestureRecognizerState.Began) from = grid.left
      let raw = r.translation(v).x
      if (grid.zoomed && !motion.current.busy) {
        // A zoomed month goes sideways first. Only a swipe that starts at its end turns the page.
        const atEnd = raw < 0 ? from >= grid.reach - 1 : from <= 1
        if (!atEnd) {
          if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
            v.setTranslation(rubberBand(-grid.drag(from, raw), 60), 0, 0)
            return
          }
          if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
          grid.release(from - raw - project(r.velocity(v).x, 0.994))
          v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
          return
        }
      }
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
      slideRef.current(dir, undefined, true)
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
  // Quick add (header + or long press on a day): a reminder or routine dated that day.
  const dayActions = (day: number) => {
    if (dragging.current) return
    setSelected(day)
    openDayActions(day, lang, primary, {
      reminder: addOn,
      routine: (d) => once(() => nav.push('Routine', { day: d })),
    })
  }
  const marking = useMarking()
  const marks = useMarks()
  useEffect(() => { if (calView !== 'grid' && marking !== null) setMarking(null) }, [calView, marking])
  const brush = marking === null ? undefined : marks.find((m) => m.id === marking)
  brushRef.current = brush
  // Marking shows the whole month, so a selection can run across it; my own zoom comes back after.
  useEffect(() => { if (calView === 'grid') grid.go(marking !== null ? 0 : getSettings().gridZoom) }, [marking !== null])
  const lit = (day: number) => {
    if (brush === undefined) return false
    if (paint !== null && day >= Math.min(paint.from, paint.to) && day <= Math.max(paint.from, paint.to)) return paint.on
    return brush.days.includes(day)
  }
  const select = (day: number) => {
    if (dragging.current) return
    if (marking !== null) {
      if (brush !== undefined) toggleMark(brush.id, day)
      return
    }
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

  useLayoutEffect(() => {
    if (gridRef.current === null) return
    grid.laidOut(zoom, gridWidth, model.cells.length / 7, tiles.map((x) => x.height))
  }, [grid, zoom, model, tiles, gridWidth, calView, split])
  const drawn = useRef(zoom)
  useLayoutEffect(() => {
    if (drawn.current !== zoom) grid.fade()
    drawn.current = zoom
  }, [grid, zoom])
  // The picked day comes into view, except right after a swipe into this month.
  const shownMonth = useRef('')
  useLayoutEffect(() => {
    const same = shownMonth.current === model.id
    shownMonth.current = model.id
    if (turnedTo.current !== 0) {
      grid.jump(-turnedTo.current)
      turnedTo.current = 0
      return
    }
    const i = model.cells.findIndex((c) => c.day === selected)
    if (i >= 0) grid.reveal(i % 7, same)
  }, [grid, model, selected, gridWidth, calView])

  const detailDay = useLagged(selected, 16)
  // The list trails a month flip; new data for the month already shown lands with the grid, in one frame.
  const laggedModel = useLagged(model, 90)
  const listModel = laggedModel.id === model.id ? model : laggedModel
  const highlights = useMemo(() => (calView === 'grid' ? monthHighlights(listModel, lang) : []), [calView, listModel, lang])

  // Back to today floats at the bottom centre whenever viewing another month or another selected day.
  const todayFab = marking !== null || (isCurrent && selected === today) ? null : (
    <View layout={{ position: 'absolute', bottom: 16, alignSelf: 'center' }}>
      <Pressable onPress={jumpToday} haptic="selection" pressScale={0.95}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, minHeight: 44 }}
        style={{ background: t.primary, cornerRadius: 22, boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 18, color: '#00000040' }] }}>
        <Icon name="calendar" size={22} color={t.onPrimary} />
        <T weight="semibold" color={t.onPrimary}>{tr('today', lang)}</T>
      </Pressable>
    </View>
  )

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
          <IconButton icon="search" size={44} onPress={() => once(() => nav.push('Search'))} />
          <ViewButton view={calView} lang={lang} />
        </>
      }
    />
    <WeatherChip lang={lang} open={split && calView === 'grid'} />
    </View>
  )

  const gridTall = tiles[zoom]!.height * rows
  const pushWeekdays = () => {
    const up = Math.min(WEEKDAYS_HEIGHT, Math.max(0, scrollY.current - gridTall))
    if (up === pushed.current) return
    pushed.current = up
    strip.current?.setTranslation(0, -up, 0)
  }
  // Another month has more or fewer weeks, or opens at its top.
  useLayoutEffect(() => {
    pushed.current = -1
    pushWeekdays()
  }, [gridTall, model.id, split, calView])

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
          onJump={select}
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

  const weekdays = (
      <View isUserInteractionEnabled={false} layout={{ height: WEEKDAYS_HEIGHT, overflow: 'hidden' }}>
        {week.order.map((wd, i) => (
          <View key={i} ref={(v) => { grid.labels[i] = v }} layout={{ position: 'absolute', top: 12, left: 0, width: LABEL }}>
            <T size="footnote" maxScale={1.15} weight="semibold" color={(week.weekend & (1 << wd)) !== 0 ? t.holiday : t.secondary} textAlign="center" numberOfLines={1}>
              {WEEKDAYS_SHORT[lang][wd]!}
            </T>
          </View>
        ))}
      </View>
  )
  const month = (
          <View ref={gridRef} gestureRecognizers={[pan, grid.pinch]}>
            <View ref={(v) => { grid.sheet = v }} layout={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: EDGE, width: tiles[zoom]!.width * 7 }}>
              {model.cells.map((c, i) => (
                <DayCell
                  key={i}
                  cell={c}
                  deco={decos[i]!}
                  other={cellPrefs.other}
                  zoom={tiles[zoom]!.look}
                  grow={tiles[zoom]!.grow}
                  width={tiles[zoom]!.width}
                  height={tiles[zoom]!.height}
                  lang={lang}
                  theme={t}
                  today={c.day === today}
                  selected={marking === null && c.day === selected}
                  marked={lit(c.day) ? brush!.color : undefined}
                  joined={lit(c.day) ? (lit(c.day - 1) ? 1 : 0) | (lit(c.day + 1) ? 2 : 0) : 0}
                  past={fadePast && c.day < today}
                  onSelect={onCellSelect}
                  onLong={brush === undefined ? onCellLong : undefined}
                />
              ))}
            </View>
          </View>
  )
  const panels = (
    <View ref={panelsRef}>
          <DayDetail open={split} day={detailDay} today={today} lang={lang} primary={primary} dataVersion={remindersVersion + syncVersion + routinesVersion} onAdd={() => addOn(selected)} onOpen={(id) => once(() => nav.push('Reminder', { id }))} onRoutine={(id) => once(() => nav.push('Routine', { id }))} />
          {highlights.length > 0 && (
            <View layout={{ paddingHorizontal: 16, paddingTop: 24, gap: 8 }}>
              <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{tr('thisMonth', lang)}</T>
              <MonthDays items={highlights} lang={lang} primary={primary} onPick={setSelected} />
            </View>
          )}
    </View>
  )
  const edges = (
    <>
      {/* A neighbouring column stops at the margin instead of showing a sliver of itself. */}
      {zoom > 0 && (['left', 'right'] as const).map((side) => (
        <View key={side} isUserInteractionEnabled={false} layout={{ position: 'absolute', top: 0, bottom: 0, width: EDGE, [side]: 0 }} style={{ background: t.screen }} />
      ))}
    </>
  )

  if (split) {
    return (
      <SplitPage
        leftWidth={gridWidth}
        header={header}
        left={
          <View layout={{ flex: 1 }}>
            {weekdays}
            <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              <ScrollViewContent>{month}</ScrollViewContent>
            </ScrollView>
            {edges}
            {todayFab}
          </View>
        }
      >
        <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ paddingBottom: 24 + insets.bottom }}>{marking !== null ? <MarkBar marking={marking} lang={lang} docked={false} /> : panels}</ScrollViewContent>
        </ScrollView>
      </SplitPage>
    )
  }

  return (
    <Page header={header}>
      <View layout={{ flex: 1 }}>
      <ScrollView key={page.current.key} layout={{ flex: 1 }} showsVerticalScrollIndicator={false} onScroll={(e) => { scrollY.current = e.contentOffset.y; pushWeekdays() }}>
        <ScrollViewContent layout={{ paddingTop: WEEKDAYS_HEIGHT, paddingBottom: 32 }}>
          {month}
          <View ref={(v) => { grid.below = v }}>{panels}</View>
        </ScrollViewContent>
      </ScrollView>
      {/* The weekdays stay over the month as it scrolls, and leave with its last week. */}
      <View ref={strip} isUserInteractionEnabled={false} layout={{ position: 'absolute', top: 0, left: 0, right: 0 }} style={{ background: t.screen }}>{weekdays}</View>
      {edges}
      {todayFab}
      </View>
      {marking !== null && <MarkBar marking={marking} lang={lang} docked />}
    </Page>
  )
}

const NO_ROUTINES: readonly Routine[] = []

function DayDetail({
  open = false, day, today, lang, primary, dataVersion, onAdd, onOpen, onRoutine,
}: {
  /** On the page itself, without a card, beside the grid. */
  open?: boolean
  day: number
  today: number
  lang: Lang
  primary: 'bs' | 'ad'
  /** Changes when reminders, routines or synced calendars change. */
  dataVersion: number
  onAdd: () => void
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
  const status = dayStatus(useWeek(), day)
  const { showRoutines, dayDetails } = useSettings()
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
    <View layout={{ paddingHorizontal: open ? 20 : 16, paddingTop: open ? 8 : 16, gap: 12 }}>
      <View ref={card} layout={{ padding: open ? 0 : 18, gap: 12 }} style={open ? undefined : { background: t.groupedCard, cornerRadius: 22 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View layout={{ flex: 1, gap: 2 }}>
            {/* The day's status sits with its name: today, the weekday and, on a public holiday, one red tag. */}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 }}>
              <T size="footnote" weight="semibold" color={day === today ? t.primaryText : t.secondary} numberOfLines={1} layout={{ flexShrink: 1 }}>
                {day === today ? `${tr('today', lang)} · ${weekdayName(day, lang)}` : weekdayName(day, lang)}
              </T>
              {holiday && <HolidayPill lang={lang} />}
              {status === 'worked' && <WorkingPill lang={lang} />}
            </View>
            <T size="title" weight="bold" color={holiday ? t.holiday : t.foreground}>{primaryDate}</T>
            <T size="sm" color={t.secondary}>{otherDate}</T>
          </View>
          <Pressable onPress={onAdd} haptic="light" pressScale={0.88} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.primary, cornerRadius: 22 }}>
            <Icon name="plus" size={26} color={t.onPrimary} />
          </Pressable>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="moon" size={22} color={t.iconMuted} />
          <View layout={{ flex: 1 }}>
            <T weight="medium" color={t.foreground}>{full}</T>
          </View>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {/* The icons say which is which, so the two times always fit on one line. */}
          <Icon name="sunrise" size={22} color={t.iconMuted} />
          <T size="sm" color={t.secondary} numberOfLines={1}>{formatTime(localSunriseMs(day), lang)}</T>
          <View layout={{ width: 8 }} />
          <Icon name="sunset" size={22} color={t.iconMuted} />
          <T size="sm" color={t.secondary} numberOfLines={1}>{formatTime(localSunsetMs(day), lang)}</T>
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
        <DetailsRow lang={lang} bare />
        {dayDetails && <T size="sm" color={t.secondary}>{limbLine}</T>}
        {dayDetails && <TithiSchedule day={day} primary={primary} lang={lang} bare />}
        {status !== 'normal' && <WorkDayButton day={day} status={status} lang={lang} />}
      </View>
      {reminders.length > 0 && (
        <Section>
          {reminders.map((r, i) => (
            <View key={r.id}>
              {i > 0 && <Separator inset={52} />}
              <Pressable onPress={() => onOpen(r.id)} pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 16, paddingVertical: 6, minHeight: 56 }}>
                <Pressable onPress={() => completeWithUndo(r.id, lang)} haptic="success" pressScale={0.8} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="circle" size={26} color={t.iconMuted} />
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
      <Section>
        {reminders.length === 0 && day >= today && (
          <>
            <Row label={tr('addReminder', lang)} icon="bell" iconColor={t.foreground} iconBackground="#00000000" onPress={onAdd} />
            <Separator inset={74} />
          </>
        )}
        <Row label={tr('markDays', lang)} icon="pencil" iconColor={t.foreground} iconBackground="#00000000" onPress={startMarking} />
      </Section>
    </View>
  )
}
