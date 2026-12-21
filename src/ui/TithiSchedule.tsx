import { useEffect, useMemo, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { tr, type Lang } from '../lib/i18n'
import { nepalStamp, tithiSpans } from '../lib/tithiTimes'
import { T } from './T'
import { useTheme } from './theme'

type Step = { key: string; name: string; when: string; state: 'past' | 'now' | 'next' }

/**
 * Every tithi that touches this Nepal date, start to end, on one rail. Times are JPL ephemeris
 * crossings to the minute. `bare` drops the card when the schedule sits inside another card.
 * Live timing is independent of the selected day's published calendar label.
 */
export function TithiSchedule({ day, primary, lang, bare = false }: { day: number; primary: 'bs' | 'ad'; lang: Lang; bare?: boolean }) {
  const t = useTheme()
  const ne = lang === 'ne'
  const spans = useMemo(() => tithiSpans(day), [day])
  const [, refresh] = useState(0)
  const now = Date.now()
  const boundary = spans.flatMap(s => [s.start, s.end]).find(ms => ms > now)
  useEffect(() => {
    if (boundary === undefined) return
    const delay = boundary - Date.now()
    if (delay > 3 * 86400000) return
    const timer = setTimeout(() => refresh(n => n + 1), Math.max(0, delay) + 100)
    return () => clearTimeout(timer)
  }, [boundary])
  const last = spans[spans.length - 1]!
  const ekadashi = spans.some(s => s.tithi % 15 === 10)
  const stamp = (ms: number) => nepalStamp(ms, primary, lang)
  const steps: Step[] = spans.map(({ tithi, start, end }) => ({
    key: String(tithi),
    name: `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(tithi, ne)}`,
    when: `${stamp(start)}  →  ${stamp(end)}`,
    state: end <= now ? 'past' : start <= now ? 'now' : 'next',
  }))
  const after = (last.tithi + 1) % 30
  steps.push({
    key: 'then',
    name: `${tr(after < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(after, ne)}`,
    when: ne ? `${stamp(last.end)} देखि` : `From ${stamp(last.end)}`,
    state: last.end <= now ? 'past' : 'next',
  })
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
          const dot = s.state === 'now' ? t.primary : s.state === 'past' ? t.muted : t.card
          const end = i === steps.length - 1
          return (
            <View key={s.key} layout={{ flexDirection: 'row', gap: 12 }}>
              <View layout={{ width: 12, alignItems: 'center' }}>
                <View layout={{ width: 12, height: 12, marginTop: 4, borderWidth: s.state === 'next' ? 2 : 0 }} style={{ background: dot, borderColor: t.iconMuted, cornerRadius: 6 }} />
                {!end && <View layout={{ width: 2, flex: 1, marginVertical: 3 }} style={{ background: t.separator }} />}
              </View>
              <View layout={{ flex: 1, gap: 2, paddingBottom: end ? 0 : 14 }}>
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T weight={s.state === 'now' ? 'bold' : 'semibold'} color={s.state === 'past' ? t.secondary : t.foreground} layout={{ flexShrink: 1 }}>{s.name}</T>
                  {s.state === 'now' && (
                    <View layout={{ paddingHorizontal: 8, height: 20, justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 10 }}>
                      <T size="caption" weight="bold" color={t.primaryText}>{ne ? 'अहिले' : 'Now'}</T>
                    </View>
                  )}
                </View>
                <T size="sm" color={t.secondary}>{s.when}</T>
              </View>
            </View>
          )
        })}
      </View>
      {ekadashi && <T size="footnote" color={t.muted}>{ne ? 'व्रत र पारणको समयका लागि आफ्नो परम्पराको पञ्चाङ्ग हेर्नुहोस्।' : 'For fasting and parana, confirm the observance times in your tradition’s panchang.'}</T>}
    </View>
  )
}
