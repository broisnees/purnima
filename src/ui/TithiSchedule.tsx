import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { digits, tr, type Lang } from '../lib/i18n'
import { nepalStamp, tithiSpans } from '../lib/tithiTimes'
import { explain } from './ExplainSheet'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme } from './theme'

type Step = { key: string; tithi: number; name: string; from: string; state: 'past' | 'now' | 'next'; /** Share of the tithi that has passed, 0 to 1. */ done: number; left: string }

/** "13h left", then minutes in the last hour. */
function timeLeft(ms: number, lang: Lang): string {
  const min = Math.max(1, Math.ceil(ms / 60000))
  const n = min >= 60 ? Math.floor(min / 60) : min
  if (lang === 'ne') return `${digits(n, lang)} ${min >= 60 ? 'घण्टा' : 'मिनेट'} बाँकी`
  return `${n}${min >= 60 ? 'h' : 'm'} left`
}

/**
 * Every tithi that touches this Nepal date on one rail, each with the moment it begins; it ends where
 * the next one begins. The rail fills as the current tithi passes. Times are JPL ephemeris crossings
 * to the minute. A tap explains the tithi. `bare` drops the card when the schedule sits inside another
 * card. Live timing is independent of the selected day's published calendar label.
 */
export function TithiSchedule({ day, primary, lang, bare = false }: { day: number; primary: 'bs' | 'ad'; lang: Lang; bare?: boolean }) {
  const t = useTheme()
  const ne = lang === 'ne'
  const spans = useMemo(() => tithiSpans(day), [day])
  const [, refresh] = useState(0)
  const now = Date.now()
  const last = spans[spans.length - 1]!
  // Only a day whose tithi is running now moves; every other day has nothing to update.
  const live = now >= spans[0]!.start && now < last.end
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => refresh((n) => n + 1), 60000)
    return () => clearInterval(timer)
  }, [live])
  const ekadashi = spans.some(s => s.tithi % 15 === 10)
  const name = (tithi: number) => `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(tithi, ne)}`
  const from = (ms: number) => (ne ? `${nepalStamp(ms, primary, lang)} देखि` : `From ${nepalStamp(ms, primary, lang)}`)
  const steps: Step[] = spans.map(({ tithi, start, end }) => ({
    key: String(tithi),
    tithi,
    name: name(tithi),
    from: from(start),
    state: end <= now ? 'past' : start <= now ? 'now' : 'next',
    done: Math.min(1, Math.max(0, (now - start) / (end - start))),
    left: timeLeft(end - now, lang),
  }))
  const after = (last.tithi + 1) % 30
  steps.push({ key: 'then', tithi: after, name: name(after), from: from(last.end), state: last.end <= now ? 'past' : 'next', done: 0, left: '' })
  return (
    <View
      layout={bare ? { paddingTop: 12, gap: 10 } : { padding: 16, gap: 10 }}
      style={bare ? undefined : { background: t.groupedCard, cornerRadius: 22 }}
    >
      {bare && <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1 }} style={{ background: t.separator }} />}
      <View layout={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <T size="footnote" weight="semibold" color={t.secondary} layout={{ flex: 1 }}>{ne ? 'तिथिको समय' : 'Tithi timings'}</T>
        <T size="caption" color={t.muted}>{ne ? 'नेपाल समय' : 'Nepal time'}</T>
      </View>
      <View>
        {steps.map((s, i) => {
          const end = i === steps.length - 1
          const reached = s.state !== 'next'
          return (
            <Pressable key={s.key} onPress={() => explain({ kind: 'tithi', tithi: s.tithi }, lang)} haptic="selection" pressScale={0.98} layout={{ flexDirection: 'row', gap: 12 }}>
              <View layout={{ width: 12, alignItems: 'center' }}>
                <View layout={{ width: 12, height: 12, marginTop: 4, borderWidth: reached ? 0 : 2 }}
                  style={{ background: reached ? t.primary : undefined, borderColor: t.iconMuted, cornerRadius: 6, opacity: s.state === 'past' && !end ? 0.6 : 1 }} />
                {!end && (
                  <View layout={{ width: 3, flex: 1, marginVertical: 3 }} style={{ background: t.selected, cornerRadius: 1.5 }}>
                    {s.state === 'past' && <View layout={{ width: 3, height: '100%' }} style={{ background: t.primary, cornerRadius: 1.5, opacity: 0.6 }} />}
                    {s.state === 'now' && <LiveRail key={day} done={s.done} color={t.primary} glow={t.primaryText} />}
                  </View>
                )}
              </View>
              <View layout={{ flex: 1, paddingBottom: end ? 0 : 12 }}>
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T weight={s.state === 'now' ? 'bold' : 'semibold'} color={s.state === 'past' ? t.secondary : t.foreground} layout={{ flex: 1 }}>{s.name}</T>
                  {s.state === 'now' && (
                    <View layout={{ paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0 }} style={{ background: t.primarySoft, cornerRadius: 10 }}>
                      <T size="caption" weight="bold" color={t.primaryText} numberOfLines={1}>{s.left}</T>
                    </View>
                  )}
                </View>
                <T size="footnote" color={t.secondary}>{s.from}</T>
              </View>
            </Pressable>
          )
        })}
      </View>
      {ekadashi && <T size="footnote" color={t.muted}>{ne ? 'व्रत र पारणको समयका लागि आफ्नो परम्पराको पञ्चाङ्ग हेर्नुहोस्।' : 'For fasting and parana, confirm the observance times in your tradition’s panchang.'}</T>}
    </View>
  )
}

const DRAW_S = 0.9
const PULSE_S = 1.3
const PULSES = 4

/**
 * The running tithi's part of the rail. The line draws itself down to the present, then the bead at
 * its tip pulses a few times and rests with its glow: native animations that end, so an open screen
 * draws nothing while idle.
 */
function LiveRail({ done, color, glow }: { done: number; color: string; glow: string }) {
  const line = useRef<ViewRef>(null)
  const bead = useRef<ViewRef>(null)
  const halo = useRef<ViewRef>(null)
  useLayoutEffect(() => {
    const l = line.current
    const b = bead.current
    const h = halo.current
    if (l === null || b === null || h === null) return
    l.opacity = 0
    b.opacity = 0
    h.opacity = 0
    const timers: ReturnType<typeof setTimeout>[] = []
    // One frame later the line has its height to grow from.
    timers.push(setTimeout(() => {
      const height = l.getFrame().height
      l.setScale(1, 0.01, 1)
      l.setTranslation(0, -height / 2, 0)
      b.setTranslation(0, -height, 0)
      l.opacity = 1
      b.opacity = 1
      l.animate(DRAW_S, AnimationCurve.EaseOut, () => { l.setScale(1, 1, 1); l.setTranslation(0, 0, 0) }).startAnimation()
      b.animate(DRAW_S, AnimationCurve.EaseOut, () => b.setTranslation(0, 0, 0)).startAnimation()
    }, 32))
    for (let i = 0; i < PULSES; i++) {
      timers.push(setTimeout(() => {
        h.setScale(1, 1, 1)
        h.opacity = 0.55
        h.animate(PULSE_S, AnimationCurve.EaseOut, () => { h.setScale(2.6, 2.6, 1); h.opacity = 0 }).startAnimation()
      }, (DRAW_S + i * PULSE_S) * 1000 + 60))
    }
    return () => timers.forEach(clearTimeout)
  }, [])
  const at = `${done * 100}%` as `${number}%`
  return (
    <>
      <View ref={line} layout={{ position: 'absolute', top: 0, left: 0, width: 3, height: at }}
        style={{ background: color, cornerRadius: 1.5, boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 8, color: glow }] }} />
      <View ref={halo} layout={{ position: 'absolute', top: at, left: -3, width: 9, height: 9, marginTop: -4.5 }} style={{ background: glow, cornerRadius: 4.5, opacity: 0 }} />
      <View ref={bead} layout={{ position: 'absolute', top: at, left: -3, width: 9, height: 9, marginTop: -4.5 }}
        style={{ background: glow, cornerRadius: 4.5, boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 10, color: glow }] }} />
    </>
  )
}
