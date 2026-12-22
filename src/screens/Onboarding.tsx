/**
 * The first open: three choices under the moon, one a step. It waxes from a crescent to full on the way
 * through. App.tsx shows this until `onboarded`, then fades it over the app.
 */

import { heading } from '../ui/motion'
import { skipLaunchEffect } from '../ui/Effects'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SystemBars, setBarIcons } from 'app-systembars'
import { AnimationCurve, GestureRecognizerState, PanGestureRecognizer, View, useSafeAreaInsets, type ViewRef } from 'nitro-ui-renderer'
import { adLabel, bsLabel } from '../lib/format'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { applyHolidayAlerts } from '../state/holidayAlerts'
import { requestNotifications, useAlarmHealth } from '../state/reminders'
import { updateSettings, useSettings, type Settings } from '../state/settings'
import { useToday } from '../state/today'
import { Icon } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { Space } from '../ui/Space'
import { T } from '../ui/T'
import { currentTheme } from '../ui/theme'

const INK = '#08080a'
const PAPER = '#f4f4f2'
const SOFT = '#a3a3a8'
const LINE = '#ffffff17'

const STEPS: readonly { title: StringKey; hint: StringKey; /** The moon over it: crescent, gibbous, full. */ tithi: number }[] = [
  { title: 'introWelcome', hint: 'introLanguage', tithi: 4 },
  { title: 'primaryCalendar', hint: 'introCalendar', tithi: 9 },
  { title: 'holidayAlertsTitle', hint: 'holidayAlertsFooter', tithi: 14 },
]

const ALERTS: readonly { value: Settings['holidayAlerts']; label: StringKey }[] = [
  { value: 'holidays', label: 'alertsHolidays' }, { value: 'all', label: 'alertsAll' }, { value: 'off', label: 'alertsOff' },
]

export function Onboarding({ leaving, onGone }: { leaving: boolean; onGone: () => void }) {
  const { lang, primary, holidayAlerts } = useSettings()
  const insets = useSafeAreaInsets()
  const today = useToday()
  const health = useAlarmHealth()
  const bars = useMemo(() => new SystemBars(), [])
  const [step, setStep] = useState(0)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const root = useRef<ViewRef>(null)
  const panel = useRef<ViewRef>(null)
  /** The way the next step comes in: 1 from the right, -1 from the left. */
  const way = useRef(1)

  useEffect(() => {
    const read = () => {
      const f = root.current?.getFrame()
      if (f !== undefined && f.width > 0) setSize((s) => (s !== null && s.w === f.width && s.h === f.height ? s : { w: f.width, h: f.height }))
    }
    read()
    const id = setTimeout(read, 300)
    return () => clearTimeout(id)
  }, [insets])

  useLayoutEffect(() => {
    setBarIcons('light')
    return () => setBarIcons(currentTheme().dark ? 'light' : 'dark')
  }, [])

  const finish = () => {
    skipLaunchEffect()
    updateSettings({ onboarded: true })
    applyHolidayAlerts()
  }
  const go = (to: number) => {
    if (leaving || to < 0) return
    if (to < STEPS.length) {
      way.current = to > step ? 1 : -1
      setStep(to)
      return
    }
    finish()
    if (holidayAlerts !== 'off' && !health.notifications) void requestNotifications()
  }
  const live = useRef(go)
  const at = useRef(step)
  useLayoutEffect(() => { live.current = go; at.current = step })

  // Android Back goes one step back, and leaves the app from the first.
  useEffect(() => {
    bars.setBackHandler(step > 0 && !leaving ? () => live.current(at.current - 1) : undefined)
    return () => bars.setBackHandler(undefined)
  }, [bars, step, leaving])

  // A swipe turns the steps too; only the button finishes.
  const swipe = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (g, v) => {
      const { x, y } = heading(g, v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (g, v) => {
      const x = g.translation(v).x
      if (g.state !== GestureRecognizerState.Ended || Math.abs(x) < 40) return
      const to = at.current + (x < 0 ? 1 : -1)
      if (to < STEPS.length) live.current(to)
    }
    return p
  }, [])

  const ready = size !== null
  useLayoutEffect(() => {
    const v = panel.current
    if (!ready || v === null) return
    v.opacity = 0
    v.setTranslation(way.current * 28, 0, 0)
    v.animate(0.45, AnimationCurve.EaseOut, () => { v.opacity = 1; v.setTranslation(0, 0, 0) }).startAnimation(0.08)
  }, [step, ready])

  useEffect(() => {
    if (!leaving) return
    root.current?.animate(0.5, AnimationCurve.EaseInOut, () => { if (root.current !== null) root.current.opacity = 0 }).startAnimation(0.1)
    const id = setTimeout(onGone, 650)
    return () => clearTimeout(id)
  }, [leaving])

  const choices: readonly { label: string; detail?: string; on: boolean; pick: () => void }[] =
    step === 0 ? (['en', 'ne'] as const satisfies readonly Lang[]).map((l) => ({ label: l === 'en' ? 'English' : 'नेपाली', on: lang === l, pick: () => updateSettings({ lang: l }) }))
    : step === 1 ? (['bs', 'ad'] as const).map((c) => ({
      label: tr(c === 'bs' ? 'calBs' : 'calAd', lang), detail: c === 'bs' ? bsLabel(today, lang) : adLabel(today, lang), on: primary === c, pick: () => updateSettings({ primary: c }),
    }))
    : ALERTS.map((a) => ({ label: tr(a.label, lang), on: holidayAlerts === a.value, pick: () => updateSettings({ holidayAlerts: a.value }) }))

  const { w, h } = size ?? { w: 0, h: 0 }
  const wide = w > h
  const last = step === STEPS.length - 1
  const short = h < 720
  const row = short ? 46 : 52

  return (
    <View ref={root} isUserInteractionEnabled={!leaving} gestureRecognizers={[swipe]}
      layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }} style={{ background: INK }}>
      {size !== null && (
        <>
          <Space width={wide ? w / 2 : w} height={h} step={step} tithi={STEPS[step]!.tithi} />
          <View layout={{ position: 'absolute', left: wide ? w / 2 : 0, right: 0, bottom: 0, paddingHorizontal: 24, paddingBottom: insets.bottom + (short ? 12 : 24), gap: short ? 12 : 16 }}>
            <View ref={panel} layout={{ gap: short ? 12 : 18 }}>
              <View layout={{ gap: 4 }}>
                <T size={26} weight="semibold" maxScale={1.15} color={PAPER} numberOfLines={2}>{tr(STEPS[step]!.title, lang)}</T>
                <T size="sm" maxScale={1.2} color={SOFT} numberOfLines={2}>{tr(STEPS[step]!.hint, lang)}</T>
              </View>
              {/* One quiet panel with hairlines; the tick alone says what is chosen. */}
              <View layout={{ overflow: 'hidden', borderWidth: 1 }} style={{ background: '#111114', borderColor: LINE, cornerRadius: 12 }}>
                {choices.map((c, i) => (
                  <View key={c.label}>
                    {i > 0 && <View layout={{ height: 1 }} style={{ background: LINE }} />}
                    <Pressable onPress={c.pick} haptic="selection" pressScale={1}
                      layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: row, paddingHorizontal: 14 }}
                      style={{ background: c.on ? '#ffffff0d' : undefined }}>
                      <T size="sm" weight="medium" maxScale={1.2} color={c.on ? PAPER : SOFT} numberOfLines={1} layout={{ flex: 1 }}>{c.label}</T>
                      {c.detail !== undefined && <T size="footnote" maxScale={1.2} color={SOFT} numberOfLines={1}>{c.detail}</T>}
                      <View layout={{ width: 20, height: 20 }}>{c.on && <Icon name="check" size={20} color={PAPER} />}</View>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
            <Pressable onPress={() => go(step + 1)} haptic="light" pressScale={0.98}
              layout={{ alignItems: 'center', justifyContent: 'center', minHeight: 48 }} style={{ background: PAPER, cornerRadius: 12 }}>
              <T size="sm" weight="semibold" maxScale={1.2} color={INK} numberOfLines={1}>{tr(last ? 'introStart' : 'introNext', lang)}</T>
            </Pressable>
          </View>
          <View layout={{ position: 'absolute', top: insets.top + 4, left: 24, right: 12, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View layout={{ flexDirection: 'row', gap: 5 }}>
              {STEPS.map((s, i) => (
                <View key={s.title} layout={{ width: 18, height: 3 }} style={{ background: i <= step ? PAPER : '#ffffff2e', cornerRadius: 1.5 }} />
              ))}
            </View>
            {!last && (
              <Pressable onPress={finish} haptic="light" layout={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>
                <T size="sm" weight="medium" maxScale={1.2} color={SOFT} numberOfLines={1}>{tr('introSkip', lang)}</T>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  )
}
