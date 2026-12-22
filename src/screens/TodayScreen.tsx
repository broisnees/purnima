/**
 * Today and nothing else, for a phone left on a desk: the date in front of a living light (TodayFace, a
 * native shader). No bars, and the screen stays on. A swipe changes the design; a tap shows the
 * close button for a moment, so a stray touch never ends it. Back closes it too.
 */

import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SystemBars, setBarIcons } from 'app-systembars'
import { AnimationCurve, GestureRecognizerState, PanGestureRecognizer, View, useSafeAreaInsets, type ViewRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { tithiName } from '../lib/astro'
import { dayToAd, dayToBs } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, digits, tr } from '../lib/i18n'
import { eventsOn } from '../lib/remote'
import { patroDate } from '../lib/tithiRepeat'
import { getSettings, updateSettings, useSettings } from '../state/settings'
import { useCalendarDataVersion } from '../state/sync'
import { useToday } from '../state/today'
import { heading } from '../ui/motion'
import { IconButton } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Pressable } from '../ui/Pressable'
import { T, TypeContext } from '../ui/T'
import { currentTheme } from '../ui/theme'
import { DESIGNS, TodayFace } from '../ui/TodayFace'
import type { RootNav } from './routes'

/** The text moves this far at most, once a minute, so nothing burns into an OLED screen. */
const DRIFT = 6

export function TodayScreen() {
  const nav = useNavigation<RootNav>()
  const { lang, primary, todayDesign } = useSettings()
  const today = useToday()
  const version = useCalendarDataVersion()
  const insets = useSafeAreaInsets()
  const type = useContext(TypeContext)
  const bars = useMemo(() => new SystemBars(), [])
  const root = useRef<ViewRef>(null)
  const date = useRef<ViewRef>(null)
  const words = useRef<ViewRef>(null)
  /** The design just swiped to; shown for a moment. */
  const [name, setName] = useState('')
  const label = useRef<ViewRef>(null)
  /** The close button, up for a moment after a tap. */
  const [exit, setExit] = useState(false)
  /** The number on screen now: the main calendar's, or the other one it melts into. */
  const [other, setOther] = useState(false)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useLayoutEffect(() => {
    bars.setImmersive(true, true)
    setBarIcons('light')
    return () => {
      bars.setImmersive(false, false)
      setBarIcons(currentTheme().dark ? 'light' : 'dark')
    }
  }, [bars])

  // The insets change when the bars go and when the phone turns; the size is right a moment later.
  useEffect(() => {
    const read = () => {
      const f = root.current?.getFrame()
      if (f === undefined || f.width === 0) return
      setSize((s) => (s !== null && s.w === f.width && s.h === f.height ? s : { w: f.width, h: f.height }))
    }
    read()
    // Android rebuilds the window on a turn, which brings its bars back.
    const id = setTimeout(() => { bars.setImmersive(true, true); read() }, 300)
    return () => clearTimeout(id)
  }, [insets, bars])

  // The weekday comes up with the number, the other words once the light has settled.
  const ready = size !== null
  useLayoutEffect(() => {
    const d = date.current
    const w = words.current
    if (!ready || d === null || w === null) return
    d.opacity = 0
    w.opacity = 0
    w.setTranslation(0, 14, 0)
    d.animate(0.9, AnimationCurve.EaseOut, () => { d.opacity = 1 }).startAnimation(0.8)
    w.animate(0.9, AnimationCurve.EaseOut, () => { w.opacity = 1; w.setTranslation(0, 0, 0) }).startAnimation(2.4)
  }, [ready])

  useEffect(() => {
    const id = setInterval(() => {
      const x = (Math.random() * 2 - 1) * DRIFT
      const y = (Math.random() * 2 - 1) * DRIFT
      for (const v of [date.current, words.current]) v?.animate(6, AnimationCurve.EaseInOut, () => v.setTranslation(x, y, 0)).startAnimation()
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  // The words change with the number: out, over, and back in.
  const turn = (second: boolean) => {
    const v = words.current
    if (v === null) return setOther(second)
    v.animate(0.35, AnimationCurve.EaseIn, () => { v.opacity = 0 }).startAnimation()
    setTimeout(() => {
      setOther(second)
      v.animate(0.6, AnimationCurve.EaseOut, () => { v.opacity = 1 }).startAnimation()
    }, 380)
  }

  const swipe = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (g, v) => {
      const { x, y } = heading(g, v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (g, v) => {
      const x = g.translation(v).x
      if (g.state !== GestureRecognizerState.Ended || Math.abs(x) < 40) return
      const { todayDesign: shown, lang: l } = getSettings()
      const count = DESIGNS.length
      const next = DESIGNS[(DESIGNS.findIndex((d) => d.scene === shown) + (x < 0 ? 1 : -1) + count) % count]!
      haptic('selection')
      updateSettings({ todayDesign: next.scene })
      setName(tr(next.name, l))
    }
    return p
  }, [])

  useLayoutEffect(() => {
    const tag = label.current
    if (name === '' || tag === null) return
    tag.opacity = 1
    const id = setTimeout(() => tag.animate(0.6, AnimationCurve.EaseIn, () => { tag.opacity = 0 }).startAnimation(), 1100)
    return () => clearTimeout(id)
  }, [name])

  useEffect(() => {
    if (!exit) return
    const id = setTimeout(() => setExit(false), 4000)
    return () => clearTimeout(id)
  }, [exit])

  const design = DESIGNS.find((d) => d.scene === todayDesign) ?? DESIGNS[0]!
  const bs = dayToBs(today)
  const ad = dayToAd(today)
  const nepali = bs !== null && (primary === 'bs') !== other
  const month = nepali ? `${BS_MONTHS[lang][bs.m - 1]} ${digits(bs.y, lang)}` : `${AD_MONTHS[lang][ad.m - 1]} ${digits(ad.y, lang)}`
  const { tithi } = patroDate(today, lang)
  const paksha = tithi % 15 === 14 ? '' : `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} `
  const line = `${nepali ? adLabel(today, lang) : bsLabel(today, lang)}, ${paksha}${tithiName(tithi, lang === 'ne')}`
  const event = useMemo(() => {
    const all = eventsOn(today)
    return all.find((f) => f.holiday) ?? all[0]
  }, [today, version])

  // The ring's centre and radius, the same numbers as TodayMoment in TodayLightTextureView.kt and TodayLightView.swift.
  const { w, h } = size ?? { w: 0, h: 0 }
  const wide = w > h
  const ringY = h * (wide ? 0.4 : 0.315)
  const ring = h * (wide ? 0.3 : 0.173)
  // Android multiplies its own font scale into every label. These fill a fixed space, so it is taken back out.
  const fixed = (n: number) => n / (bars.fontScale(n) || 1)
  // The words follow my text size, up to a fifth larger.
  const grow = Math.min(1.2, Math.max(1, type.scale * type.system))

  return (
    <View layout={{ flex: 1 }}>
    <Pressable onPress={() => setExit(!exit)} pressScale={1} layout={{ flex: 1 }} style={{ background: '#0b0b0c' }}>
      <View ref={root} gestureRecognizers={[swipe]} layout={{ flex: 1, overflow: 'hidden' }}>
        <TodayFace design={design} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} onTurn={turn} />
        <TypeContext.Provider value={{ ...type, scale: 1 }}>
          {size !== null && (
            <>
              <View ref={date} layout={{ position: 'absolute', top: ringY - ring, left: 0, width: w, height: ring * 2 }}>
                <View layout={{ position: 'absolute', top: ring * 0.06, left: 0, width: w, height: ring * 0.4, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={fixed(ring * 0.15)} weight="medium" color="#c9c9cb" textAlign="center" numberOfLines={1}>{weekdayName(today, lang)}</T>
                </View>
              </View>
              <View ref={words} layout={{ position: 'absolute', left: 0, width: w, bottom: wide ? h * 0.05 : h * 0.09, alignItems: 'center', gap: 6, paddingHorizontal: 28 }}>
                {event !== undefined && <T size={fixed(17 * grow)} weight="medium" color={design.tint} textAlign="center" numberOfLines={wide ? 1 : 2} layout={{ marginBottom: 6 }}>{lang === 'ne' ? event.ne : event.en}</T>}
                <T size={fixed(22 * grow)} weight="medium" color="#f4f4f2" textAlign="center" numberOfLines={1}>{month}</T>
                <T size={fixed(16 * grow)} color="#a3a3a8" textAlign="center" numberOfLines={1}>{line}</T>
              </View>
              <View ref={label} isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, width: w, bottom: h * 0.03, alignItems: 'center' }}>
                <T size={fixed(15)} weight="medium" color="#a3a3a8" textAlign="center" numberOfLines={1}>{name}</T>
              </View>
            </>
          )}
        </TypeContext.Provider>
      </View>
    </Pressable>
    {exit && (
      <View layout={{ position: 'absolute', top: Math.max(insets.top, 16) + 8, right: 20 }}>
        <IconButton icon="x" size={48} color="#f4f4f2" background="#ffffff1f" onPress={() => nav.goBack()} />
      </View>
    )}
    </View>
  )
}
