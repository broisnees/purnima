import { useEffect, useMemo, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { tr, type Lang } from '../lib/i18n'
import { nepalStamp, tithiSpans } from '../lib/tithiTimes'
import { T } from './T'
import { useTheme } from './theme'

/** Live timing is independent of the selected day's published calendar label. */
export function TithiSchedule({ day, primary, lang }: { day: number; primary: 'bs' | 'ad'; lang: Lang }) {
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
  const next = tithiName((last.tithi + 1) % 30, ne)
  const ekadashi = spans.some(s => s.tithi % 15 === 10)
  return (
    <View layout={{ gap: 8, padding: 12 }} style={{ background: t.groupedCard, cornerRadius: 16 }}>
      <T size="footnote" weight="semibold" color={t.secondary}>
        {ne ? 'तिथिको अनुमानित समय · नेपाल समय' : 'Estimated tithi times · Nepal time'}
      </T>
      {spans.map(({ tithi, start, end }) => {
        const active = start <= now && now < end
        return (
          <View key={tithi} layout={{ gap: 6, padding: 10 }} style={{ background: active ? t.primarySoft : t.card, cornerRadius: 12 }}>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T weight="semibold" color={active ? t.primaryText : t.foreground} layout={{ flex: 1 }}>
                {`${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(tithi, ne)}`}
              </T>
              {active && <T size="footnote" weight="bold" color={t.primaryText}>{ne ? 'अहिले' : 'Now'}</T>}
            </View>
            {[start, end].map((ms, i) => (
              <View key={i} layout={{ flexDirection: 'row', gap: 6, alignItems: 'baseline' }}>
                <T size="footnote" color={t.secondary}>{i ? (ne ? 'समाप्त' : 'Ends') : (ne ? 'सुरु' : 'Starts')}</T>
                <T size="sm" weight="medium" textAlign="end" color={t.foreground} layout={{ flex: 1 }}>{nepalStamp(ms, primary, lang)}</T>
              </View>
            ))}
          </View>
        )
      })}
      <T size="footnote" weight="medium" color={t.secondary}>
        {ne ? `${nepalStamp(last.end, primary, lang)} देखि ${next}` : `${next} starts ${nepalStamp(last.end, primary, lang)}`}
      </T>
      {ekadashi && <T size="footnote" color={t.secondary}>{ne ? 'व्रत र पारणको समयका लागि आफ्नो परम्पराको पञ्चाङ्ग हेर्नुहोस्।' : 'For fasting and parana, confirm the observance times in your tradition’s panchang.'}</T>}
    </View>
  )
}
