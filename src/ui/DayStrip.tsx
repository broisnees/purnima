import { useLayoutEffect, useRef, useState } from 'react'
import { List, ListDataSource, View, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { dayToAd, dayToBs, weekday } from '../lib/bs'
import { WEEKDAYS_SHORT, digits, type Lang } from '../lib/i18n'
import { Pressable } from './Pressable'
import { T } from './T'
import { DARK, LIGHT } from './theme'

/** Days the strip spans around today: four months back, a year ahead. */
const BACK = 120
const AHEAD = 365
const CELL = 52
const HEIGHT = 74

type Rows = {
  day: {
    readonly d: number
    readonly wd: string
    readonly num: string
    readonly on: boolean
    readonly red: boolean
    /** Dot under the number (today marker, progress); transparent for none. */
    readonly dot: string
    readonly dark: boolean
    /** Per-strip callback holder, stable for the strip's life, so a cell always calls the live handler. */
    readonly pick: { current: (d: number) => void }
  }
}

const renderers: ListRenderers<Rows> = {
  day: ({ item }) => {
    const { d, wd, num, on, red, dot, dark, pick } = item.data
    const t = dark ? DARK : LIGHT
    return (
      <View layout={{ paddingRight: 6, height: HEIGHT }}>
        <Pressable
          onPress={() => pick.current(d)}
          haptic="selection"
          pressScale={0.9}
          layout={{ width: CELL, height: HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2 }}
          style={{ background: on ? t.foreground : t.groupedCard, cornerRadius: 16 }}
        >
          <T size="caption" weight="medium" color={on ? t.screen : red ? t.holiday : t.secondary} numberOfLines={1}>{wd}</T>
          <T size="headline" weight="bold" color={on ? t.screen : red ? t.holiday : t.foreground}>{num}</T>
          <View layout={{ position: 'absolute', bottom: 5, width: 6, height: 6 }} style={{ background: dot, cornerRadius: 3 }} />
        </Pressable>
      </View>
    )
  },
}

/**
 * A strip of days that scrolls freely, one day at a time, like the timeline. The selected day is
 * kept centred; a tap picks a day. Spans four months back and a year ahead of today, virtualised.
 * `dot` colours the mark under a day (or returns undefined for none); `dotKey` changes when those
 * colours do, so the strip rebuilds only then.
 */
export function DayStrip({ day, today, lang, primary, dark, isRed, dot, dotKey, onPick }: {
  day: number
  today: number
  lang: Lang
  primary: 'bs' | 'ad'
  dark: boolean
  isRed: (d: number) => boolean
  dot?: (d: number) => string | undefined
  dotKey?: unknown
  onPick: (d: number) => void
}) {
  const pick = useRef(onPick)
  pick.current = onPick
  const build = (): ListItem<Rows>[] => {
    const out: ListItem<Rows>[] = []
    for (let d = today - BACK; d <= today + AHEAD; d++) {
      const num = primary === 'bs' ? (dayToBs(d)?.d ?? 0) : dayToAd(d).d
      out.push({
        type: 'day',
        key: String(d),
        data: { d, wd: WEEKDAYS_SHORT[lang][weekday(d)]!, num: digits(num, lang), on: d === day, red: isRed(d), dot: dot?.(d) ?? '#00000000', dark, pick },
      })
    }
    return out
  }
  // Filled at creation, so the first frame already shows the days (no empty flash).
  const [source] = useState(() => {
    const s = new ListDataSource<Rows>({
      isContentEqualByType: { day: (a, b) => a.data.on === b.data.on && a.data.num === b.data.num && a.data.wd === b.data.wd && a.data.red === b.data.red && a.data.dot === b.data.dot && a.data.dark === b.data.dark },
    })
    s.replaceData(build())
    return s
  })
  useLayoutEffect(() => {
    source.replaceData(build())
  }, [source, day, today, lang, primary, dark, dotKey])

  return (
    <List
      dataSource={source}
      renderers={renderers}
      horizontal
      anchorItem={{ type: 'day', key: String(day), alignment: 0.5 }}
      layout={{ flex: 0, height: HEIGHT, marginHorizontal: -16 }}
      contentPadding={{ left: 16, right: 10 }}
      showsHorizontalScrollIndicator={false}
    />
  )
}
