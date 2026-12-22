/**
 * The month picker in its bottom sheet: a year row (arrows, or tap the year for the full list)
 * above the twelve months of the main calendar, each with the other calendar's span under it.
 */

import { useMemo, useState } from 'react'
import { List, ListDataSource, View, type ListRenderers } from 'nitro-ui-renderer'
import { adToDay, bsMaxYear, bsToDay, bsMonthLength, adMonthLength, dayToAd, dayToBs, BS_MIN_YEAR } from '../lib/bs'
import { AD_MONTHS, AD_MONTHS_SHORT, BS_MONTHS, digits, tr, type Lang } from '../lib/i18n'
import type { MonthRef } from '../lib/month'
import { Button, IconButton } from '../ui/components'
import { Icon } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { DARK, LIGHT, useTheme } from '../ui/theme'
import { useWindow } from '../ui/window'

const AD_MIN = 1914
const AD_MAX = 2033

function yearRange(primary: 'bs' | 'ad'): [number, number] {
  return primary === 'bs' ? [BS_MIN_YEAR, bsMaxYear()] : [AD_MIN, AD_MAX]
}

/** "Dec - Jan" under a BS month; "Poush - Magh" under an AD one. */
function otherSpan(primary: 'bs' | 'ad', y: number, m: number, lang: Lang): string {
  const first = primary === 'bs' ? bsToDay(y, m, 1) : adToDay(y, m, 1)
  const last = first + (primary === 'bs' ? bsMonthLength(y, m) : adMonthLength(y, m)) - 1
  if (primary === 'bs') {
    const names = lang === 'en' ? AD_MONTHS_SHORT : AD_MONTHS.ne
    return `${names[dayToAd(first).m - 1]} - ${names[dayToAd(last).m - 1]}`
  }
  const a = dayToBs(first)
  const b = dayToBs(last)
  if (a === null || b === null) return ''
  return `${BS_MONTHS[lang][a.m - 1]} - ${BS_MONTHS[lang][b.m - 1]}`
}

export function MonthPicker({
  primary, lang, current, todayRef, onPick, onToday, onConvert,
}: {
  primary: 'bs' | 'ad'
  lang: Lang
  /** The month the calendar shows now. */
  current: MonthRef
  /** The month that holds today. */
  todayRef: MonthRef
  onPick: (ref: MonthRef) => void
  onToday: () => void
  onConvert: () => void
}) {
  const t = useTheme()
  const { wide } = useWindow()
  const [year, setYear] = useState(current.y)
  const [years, setYears] = useState(false)
  const [min, max] = yearRange(primary)
  const names = primary === 'bs' ? BS_MONTHS[lang] : lang === 'en' ? AD_MONTHS_SHORT : AD_MONTHS.ne
  const spans = useMemo(() => names.map((_, i) => otherSpan(primary, year, i + 1, lang)), [primary, year, lang, names])
  const step = (n: number) => setYear((y) => Math.min(max, Math.max(min, y + n)))

  return (
    <View layout={{ paddingHorizontal: 16, gap: 12 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-left" onPress={() => step(-1)} />
        <Pressable onPress={() => setYears((v) => !v)} haptic="selection" layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T size="headline" weight="bold" color={years ? t.primaryText : t.foreground}>{digits(year, lang)}</T>
            <View style={{ rotate: years ? 180 : 0 }}>
              <Icon name="chevron-down" size={22} color={t.iconMuted} />
            </View>
          </View>
        </Pressable>
        <IconButton icon="chevron-right" onPress={() => step(1)} />
      </View>
      {years ? (
        <YearList min={min} max={max} year={year} lang={lang} dark={t.dark} onPick={(y) => { setYear(y); setYears(false) }} />
      ) : (
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
          {names.map((name, i) => {
            const m = i + 1
            const isCurrent = year === current.y && m === current.m
            const isToday = year === todayRef.y && m === todayRef.m
            return (
              <View key={m} layout={{ width: wide ? '16.666%' : '33.333%', padding: 4 }}>
                <Pressable
                  onPress={() => onPick({ y: year, m })}
                  haptic="selection"
                  pressScale={0.94}
                  layout={{ minHeight: wide ? 58 : 64, alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1.5 }}
                  style={{
                    background: isCurrent ? t.primary : isToday ? t.primarySoft : t.groupedCard,
                    borderColor: isToday && !isCurrent ? t.primary : '#00000000',
                    cornerRadius: 16,
                  }}
                >
                  <T weight="semibold" color={isCurrent ? t.onPrimary : isToday ? t.primaryText : t.foreground} maxScale={wide ? 1 : undefined} numberOfLines={1}>{name}</T>
                  <T size="caption" color={isCurrent ? t.onPrimary : t.secondary} maxScale={wide ? 1 : undefined} numberOfLines={1}>{spans[i]!}</T>
                </Pressable>
              </View>
            )
          })}
        </View>
      )}
      <View layout={{ flexDirection: 'row', gap: 10 }}>
        <View layout={{ flex: 1 }}>
          <Button label={tr('goToToday', lang)} tone="secondary" onPress={onToday} />
        </View>
        <View layout={{ flex: 1 }}>
          <Button label={tr('convert', lang)} icon="arrows-exchange" tone="secondary" onPress={onConvert} />
        </View>
      </View>
    </View>
  )
}

type YearRows = { year: { readonly y: number; readonly label: string; readonly on: boolean; readonly dark: boolean } }

/** Rows of the recycled year list; the picker that owns it sets the handler. */
let pickYear = (_y: number) => {}

const yearRenderers: ListRenderers<YearRows> = {
  year: ({ item }) => {
    const { y, label, on, dark } = item.data
    const t = dark ? DARK : LIGHT
    return (
      <Pressable onPress={() => pickYear(y)} haptic="selection" pressScale={0.97} layout={{ height: 48, alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 }} style={{ background: on ? t.primarySoft : undefined, cornerRadius: 14 }}>
        <T size="body" weight={on ? 'bold' : 'medium'} color={on ? t.primaryText : t.foreground} numberOfLines={1} iosRenderer="core-text">{label}</T>
      </Pressable>
    )
  },
}

/** The full year list, centred on the current year; shared with the date converter. */
export function YearList({ min, max, year, lang, dark, onPick }: { min: number; max: number; year: number; lang: Lang; dark: boolean; onPick: (y: number) => void }) {
  pickYear = onPick
  const { wide, h } = useWindow()
  const [source] = useState(() => {
    const s = new ListDataSource<YearRows>({ isContentEqualByType: { year: (a, b) => a.data.on === b.data.on && a.data.label === b.data.label && a.data.dark === b.data.dark } })
    const items = []
    for (let y = min; y <= max; y++) items.push({ type: 'year' as const, key: String(y), height: 48, data: { y, label: digits(y, lang), on: y === year, dark } })
    s.replaceData(items)
    return s
  })
  return (
    <List
      dataSource={source}
      renderers={yearRenderers}
      anchorItem={{ type: 'year', key: String(year), alignment: 0.5 }}
      estimatedItemSize={48}
      layout={{ height: wide ? Math.min(312, h * 0.42) : 312, flex: 0 }}
      showsVerticalScrollIndicator={false}
    />
  )
}
