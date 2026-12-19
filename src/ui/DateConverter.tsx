/**
 * BS ⇄ AD date converter in a bottom sheet. The answer sits on top and updates on every tap: no
 * Convert button and no typing. Below it: which way to convert, the year (arrows), the twelve
 * months and the days of that month.
 */

import { useMemo, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { panchang } from '../lib/astro'
import { adMonthLength, adToDay, bsMaxYear, bsMonthLength, bsToDay, dayToAd, dayToBs, todayDay, BS_MIN_YEAR } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { AD_MONTHS, AD_MONTHS_SHORT, BS_MONTHS, digits, relativeDays, tr, type Lang } from '../lib/i18n'
import { tithiPhrase } from '../lib/tithiRepeat'
import { tithiOverride } from '../lib/remote'
import { YearList } from '../screens/MonthPicker'
import { Button, IconButton, Segmented } from './components'
import { Icon } from './Icon'
import { MoonGlyph } from './MoonGlyph'
import { Pressable } from './Pressable'
import { presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

type Mode = 'bs' | 'ad'
interface Ymd { readonly y: number; readonly m: number; readonly d: number }

// AD years that the BS table covers end to end.
const adMin = () => dayToAd(bsToDay(BS_MIN_YEAR, 1, 1)).y + 1
const adMax = () => dayToAd(bsToDay(bsMaxYear(), 12, 1)).y - 1

function fromDay(day: number, mode: Mode): Ymd {
  if (mode === 'ad') return dayToAd(day)
  return dayToBs(day) ?? dayToAd(day)
}

function length(mode: Mode, y: number, m: number): number {
  return mode === 'bs' ? bsMonthLength(y, m) : adMonthLength(y, m)
}

export function openDateConverter(lang: Lang, primary: Mode, onOpen?: (day: number) => void) {
  // The year list scrolls, so only the grabber drags the sheet down.
  presentSheet(<DateConverter lang={lang} primary={primary} onOpen={onOpen} />, { scrolls: true })
}

function DateConverter({ lang, primary, onOpen }: { lang: Lang; primary: Mode; onOpen?: (day: number) => void }) {
  const t = useTheme()
  const today = todayDay()
  const [mode, setMode] = useState<Mode>(primary)
  const [date, setDate] = useState<Ymd>(() => fromDay(today, primary))
  const [years, setYears] = useState(false)
  const [min, max] = mode === 'bs' ? [BS_MIN_YEAR, bsMaxYear()] : [adMin(), adMax()]
  const days = length(mode, date.y, date.m)
  const day = mode === 'bs' ? bsToDay(date.y, date.m, Math.min(date.d, days)) : adToDay(date.y, date.m, Math.min(date.d, days))

  const result = useMemo(() => {
    const tithi = tithiOverride(day) ?? panchang(day).tithi
    return {
      main: mode === 'bs' ? adLabel(day, lang, true) : bsLabel(day, lang, true),
      from: mode === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true),
      weekday: weekdayName(day, lang),
      tithi,
      tithiText: tithiPhrase(tithi, lang),
      rel: relativeDays(day - today, lang),
    }
  }, [day, mode, lang, today])

  // Switching direction keeps the same day, shown in the other calendar.
  const switchMode = (next: Mode) => {
    setYears(false)
    setMode(next)
    setDate(fromDay(day, next))
  }
  const setYear = (y: number) => setDate((d) => ({ ...d, y: Math.min(max, Math.max(min, y)) }))
  const months = mode === 'bs' ? BS_MONTHS[lang] : lang === 'en' ? AD_MONTHS_SHORT : AD_MONTHS.ne

  return (
    <View layout={{ paddingHorizontal: 16, paddingBottom: 4, gap: 12 }}>
      {/* The answer first. */}
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
        <View layout={{ flex: 1, gap: 2 }}>
          <T size="footnote" color={t.secondary} numberOfLines={1}>{`${result.from} ${tr(mode === 'bs' ? 'bsShort' : 'adShort', lang)} =`}</T>
          <T size={22} weight="bold" color={t.foreground} numberOfLines={1}>{`${result.main} ${tr(mode === 'bs' ? 'adShort' : 'bsShort', lang)}`}</T>
          <T size="sm" color={t.secondary} numberOfLines={1}>{`${result.weekday} · ${result.tithiText}`}</T>
          <T size="sm" weight="semibold" color={t.primaryText} numberOfLines={1}>{result.rel}</T>
        </View>
        <MoonGlyph tithi={result.tithi} size={44} dark={t.dark} />
      </View>

      <Segmented
        options={[
          { value: 'bs' as Mode, label: `${tr('bsShort', lang)} → ${tr('adShort', lang)}` },
          { value: 'ad' as Mode, label: `${tr('adShort', lang)} → ${tr('bsShort', lang)}` },
        ]}
        value={mode}
        onChange={switchMode}
      />

      {/* Arrows step a year; tap the year for the whole list. */}
      <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-left" onPress={() => setYear(date.y - 1)} />
        <Pressable onPress={() => setYears((v) => !v)} haptic="selection" layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 36 }} style={{ background: years ? t.primarySoft : t.groupedCard, cornerRadius: 18 }}>
            <T size="headline" weight="bold" color={years ? t.primaryText : t.foreground}>{digits(date.y, lang)}</T>
            <View style={{ rotate: years ? 180 : 0 }}>
              <Icon name="chevron-down" size={18} color={years ? t.primaryText : t.iconMuted} />
            </View>
          </View>
        </Pressable>
        <IconButton icon="chevron-right" onPress={() => setYear(date.y + 1)} />
      </View>

      {years ? (
        <YearList key={mode} min={min} max={max} year={date.y} lang={lang} dark={t.dark} onPick={(y) => { setYear(y); setYears(false) }} />
      ) : (
      <>

      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 }}>
        {months.map((name, i) => {
          const on = date.m === i + 1
          return (
            <View key={i} layout={{ width: '25%', padding: 3 }}>
              <Pressable onPress={() => setDate((d) => ({ ...d, m: i + 1 }))} haptic="selection" pressScale={0.94}
                layout={{ minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}
                style={{ background: on ? t.primary : t.groupedCard, cornerRadius: 12 }}>
                <T size="sm" weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : t.foreground} numberOfLines={1}>{name}</T>
              </Pressable>
            </View>
          )
        })}
      </View>

      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
        {Array.from({ length: days }, (_, i) => {
          const n = i + 1
          const on = Math.min(date.d, days) === n
          return (
            <View key={n} layout={{ width: '14.2857%', padding: 2 }}>
              <Pressable onPress={() => setDate((d) => ({ ...d, d: n }))} haptic="selection" pressScale={0.9}
                layout={{ height: 38, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: on ? t.primary : undefined, cornerRadius: 19 }}>
                <T weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : t.foreground}>{digits(n, lang)}</T>
              </Pressable>
            </View>
          )
        })}
      </View>

      </>
      )}

      <View layout={{ flexDirection: 'row', gap: 10 }}>
        <View layout={{ flex: 1 }}>
          <Button label={tr('today', lang)} icon="calendar-event" tone="secondary" onPress={() => { setDate(fromDay(today, mode)); setYears(false) }} />
        </View>
        {onOpen !== undefined && (
          <View layout={{ flex: 1 }}>
            <Button label={tr('openInCalendar', lang)} icon="calendar" onPress={() => onOpen(day)} />
          </View>
        )}
      </View>
    </View>
  )
}
