/**
 * The calendar with everything taken off it: the picked day in words, the month as bare numbers, and what comes
 * next. No header and no tab bar (Home hides it); one round button opens the views. A sideways swipe turns the month, and a tap on the words
 * goes back to today.
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SystemBars } from 'app-systembars'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, ScrollView, ScrollViewContent, View, useSafeAreaInsets, type ViewRef,
} from 'nitro-ui-renderer'
import { dayToAd, dayToBs } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, WEEKDAYS_SHORT, digits, relativeDays, tr, type Lang } from '../lib/i18n'
import { addMonths, inRange, monthModel, monthOf } from '../lib/month'
import { patroDate } from '../lib/tithiRepeat'
import { useCalendarDataVersion } from '../state/sync'
import { useTabReselect } from '../state/tabs'
import { useWeek } from '../state/week'
import { haptic } from '../ui/feedback'
import { monthHighlights } from '../ui/MonthGlance'
import { SPRING, project, rubberBand, heading } from '../ui/motion'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import { useWindow } from '../ui/window'
import { ViewButton } from '../ui/ViewSwitch'

/** Everything lines up on this margin. */
const SIDE = 28
const DOT = 38
/** Events listed under the month. */
const NEXT = 12

export function MinimalView({ today, lang, primary, onLong }: { today: number; lang: Lang; primary: 'bs' | 'ad'; onLong: (day: number) => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const win = useWindow()
  const week = useWeek()
  const version = useCalendarDataVersion()
  const [day, setDay] = useState(today)
  const ref = monthOf(day, primary)
  const model = useMemo(() => monthModel(ref, primary, week.start, week.weekend), [ref.y, ref.m, primary, week, version])

  // What is ahead: from today on in this month, with the next month's after it; another month lists its own.
  const events = useMemo(() => {
    const current = today >= model.first && today <= model.last
    const own = monthHighlights(model, lang).filter((e) => !current || e.day >= today)
    const after = addMonths({ y: model.year, m: model.month }, 1)
    if (!current || own.length >= NEXT || !inRange(after, primary)) return own.slice(0, NEXT)
    return [...own, ...monthHighlights(monthModel(after, primary, week.start, week.weekend), lang)].slice(0, NEXT)
  }, [model, lang, today, primary, week, version])

  const bs = dayToBs(day)
  const ad = dayToAd(day)
  const inBs = primary === 'bs' && bs !== null
  const month = inBs ? `${BS_MONTHS[lang][bs.m - 1]} ${digits(bs.y, lang)}` : `${AD_MONTHS[lang][ad.m - 1]} ${digits(ad.y, lang)}`

  const grid = useRef<ViewRef>(null)
  const busy = useRef(false)
  /** The same day of the month before or after; today when it is in there. */
  const turn = (dir: number) => {
    const next = addMonths(ref, dir)
    if (!inRange(next, primary)) return haptic('warning')
    const m = monthModel(next, primary, week.start, week.weekend)
    haptic('selection')
    setDay(today >= m.first && today <= m.last ? today : Math.min(m.first + (inBs ? bs.d : ad.d) - 1, m.last))
  }
  const slide = (dir: number, apply: () => void) => {
    const v = grid.current
    if (v === null || busy.current) return
    busy.current = true
    const width = v.getFrame().width
    v.animate(0.1, AnimationCurve.EaseIn, () => { v.setTranslation(-dir * width * 0.25, 0, 0); v.opacity = 0 }).startAnimation()
    setTimeout(() => {
      apply()
      v.setTranslation(dir * width * 0.25, 0, 0)
      v.animateSpring(SPRING.settle[0], SPRING.settle[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      busy.current = false
    }, 100)
  }
  const live = useRef({ turn, slide })
  live.current = { turn, slide }
  /** The grid moves with the finger, so a day under it would still take the touch for a tap. */
  const dragging = useRef(false)
  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = heading(r, v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (r, v) => {
      const dx = r.translation(v).x
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        dragging.current = true
        if (!busy.current) v.setTranslation(rubberBand(dx, 260), 0, 0)
        return
      }
      setTimeout(() => { dragging.current = false }, 60)
      const landing = dx + project(r.velocity(v).x, 0.99)
      if (r.state === GestureRecognizerState.Ended && Math.abs(landing) > 90 && Math.sign(landing) === Math.sign(dx)) {
        const dir = dx < 0 ? 1 : -1
        live.current.slide(dir, () => live.current.turn(dir))
      } else v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setTranslation(0, 0, 0)).startAnimation()
    }
    return [p]
  }, [])

  const go = (to: number) => {
    if (dragging.current || to === day) return
    haptic('selection')
    if (to >= model.first && to <= model.last) setDay(to)
    else slide(to > day ? 1 : -1, () => setDay(to))
  }
  useTabReselect('calendar', () => go(today))

  // Sideways nothing else is on the screen, not even the phone's own bars. The screen still sleeps as usual.
  useLayoutEffect(() => {
    if (!win.wide) return
    const bars = new SystemBars()
    bars.setImmersive(true, false)
    return () => bars.setImmersive(false, false)
  }, [win.wide])

  const top = t.dark ? '#000000' : t.chrome
  const words = (
          <Pressable onPress={() => go(today)} pressScale={1} layout={{ paddingHorizontal: SIDE, paddingTop: 20, paddingBottom: 30 }} style={{ background: top }}>
            <T size={60} maxScale={1.15} lineHeight={70} numberOfLines={1}>{digits(inBs ? bs.d : ad.d, lang)}</T>
            <T size={30} maxScale={1.15} weight="bold" numberOfLines={1} layout={{ marginTop: 6 }}>{weekdayName(day, lang)}</T>
            <T size={30} maxScale={1.15} weight="bold" numberOfLines={1}>{month}</T>
            <T size="sm" weight="medium" color={t.secondary} numberOfLines={1} layout={{ marginTop: 14 }}>{patroDate(day, lang).full}</T>
            <T size="sm" weight="medium" color={t.secondary} numberOfLines={1} layout={{ marginTop: 2 }}>{inBs ? adLabel(day, lang, true) : bsLabel(day, lang, true)}</T>
          </Pressable>
  )
  const views = (
          <View layout={{ position: 'absolute', top: 14, right: 20, width: 44, height: 44 }} style={{ background: t.selected, cornerRadius: 22 }}>
            <ViewButton view="minimal" lang={lang} />
          </View>
  )
  const days = (
          <View ref={grid} gestureRecognizers={pan} layout={{ paddingHorizontal: SIDE - 12, paddingTop: 22, paddingBottom: 14 }}>
            <View layout={{ flexDirection: 'row', paddingBottom: 8 }}>
              {week.order.map((wd) => (
                <T key={wd} size="footnote" maxScale={1.15} color={t.muted} textAlign="center" numberOfLines={1} layout={{ width: '14.2857%', paddingRight: 0 }}>{WEEKDAYS_SHORT[lang][wd]!}</T>
              ))}
            </View>
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {model.cells.map((c, i) => {
                if (!c.inMonth) return <View key={i} layout={{ width: '14.2857%', height: DOT + 8 }} />
                const on = c.day === day
                const color = on ? t.screen : c.day === today ? t.primaryText : c.weekend || c.holiday ? t.holiday : t.foreground
                return (
                  <Pressable key={i} onPress={() => go(c.day)} onLongPress={() => { if (!dragging.current) onLong(c.day) }} pressScale={0.88}
                    layout={{ width: '14.2857%', height: DOT + 8, alignItems: 'center', justifyContent: 'center' }}>
                    <View layout={{ width: DOT, height: DOT, alignItems: 'center', justifyContent: 'center' }} style={{ background: on ? t.foreground : undefined, cornerRadius: DOT / 2 }}>
                      <T size={17} maxScale={1.15} weight={on || c.day === today ? 'bold' : 'medium'} color={color} textAlign="center" numberOfLines={1} iosRenderer="core-text">{digits(c.num, lang)}</T>
                    </View>
                  </Pressable>
                )
              })}
            </View>
          </View>
  )
  const next = (
          <View layout={{ paddingHorizontal: SIDE }}>
            {events.map((e) => (
              <View key={e.key}>
                <View layout={{ height: 1 }} style={{ background: t.separator }} />
                <Pressable onPress={() => go(e.day)} onLongPress={() => onLong(e.day)} pressScale={0.98} layout={{ flexDirection: 'row', gap: 12, paddingVertical: 14 }}>
                  <View layout={{ flex: 1, gap: 2 }}>
                    <T weight="semibold" color={e.kind === 'holiday' ? t.holiday : t.foreground} numberOfLines={2}>{e.title}</T>
                    <T size="footnote" color={t.muted} numberOfLines={1}>{primary === 'bs' ? bsLabel(e.day, lang) : adLabel(e.day, lang)}</T>
                  </View>
                  <T size="footnote" color={t.muted} numberOfLines={1} layout={{ marginTop: 3 }}>{relativeDays(e.day - today, lang)}</T>
                </Pressable>
              </View>
            ))}
            {events.length === 0 && <T size="sm" color={t.muted}>{tr('nothingThisMonth', lang)}</T>}
          </View>
  )

  // Sideways: the words and what comes next on the left, the whole month on the right.
  if (win.wide) {
    return (
      <View layout={{ flex: 1, flexDirection: 'row' }} style={{ background: t.screen }}>
        <View layout={{ width: '44%', paddingLeft: insets.left }} style={{ background: top }}>
          <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <ScrollViewContent layout={{ paddingTop: insets.top, paddingBottom: 24 + insets.bottom }}>
              {words}
              {next}
            </ScrollViewContent>
          </ScrollView>
        </View>
        <View layout={{ flex: 1, paddingTop: insets.top, paddingRight: insets.right }}>
          <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <ScrollViewContent layout={{ paddingRight: 56, paddingBottom: insets.bottom }}>{days}</ScrollViewContent>
          </ScrollView>
          <View layout={{ position: 'absolute', top: insets.top, right: insets.right, width: 72, height: 72 }}>{views}</View>
        </View>
      </View>
    )
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: t.screen }}>
      <View layout={{ height: insets.top }} style={{ background: top }} />
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingBottom: 40 + insets.bottom }}>
          {words}
          {views}
          {days}
          {next}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
