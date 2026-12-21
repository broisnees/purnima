/**
 * One month-grid cell and what it shows. `decorate` turns a cell plus my Day cells settings into
 * a label and dot colours once per month (or settings change), so the cell itself only draws.
 */

import { memo } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { digits, type Lang } from '../lib/i18n'
import type { Cell } from '../lib/month'
import type { CellPrefs } from '../state/settings'
import { eventTone } from './CalendarBits'
import { Pressable } from './Pressable'
import { T } from './T'
import type { Theme } from './theme'

/** Purnima and Aunsi. */
const KEY_TITHIS = new Set([14, 29])

export interface CellDeco {
  /** The one name under the number, or ''. */
  readonly extra: number
  readonly tithi: string
  readonly label: string
  readonly labelColor: string
  readonly labelBold: boolean
  /** Up to three dot colours under the number. */
  readonly dots: readonly string[]
  /** A reminder or one-off routine item that day. */
  readonly mark: boolean
}

const EMPTY: CellDeco = { extra: 0, tithi: '', label: '', labelColor: '', labelBold: false, dots: [], mark: false }

// Keep the selected day's full list accessible even when the cell fits only one name.
export function decorate(c: Cell, p: CellPrefs, lang: Lang, t: Theme, mark: boolean): CellDeco {
  if (!c.inMonth) return mark && p.dots ? { ...EMPTY, mark: true } : EMPTY
  let label = ''
  let labelColor = ''
  let labelBold = false
  const dots: string[] = []
  let extra = 0
  let tithi = ''
  for (const f of c.events) {
    const style = f.source && f.source !== 'core' ? p.orgs : p.festivals
    if (style === 'none') continue
    const color = eventTone(f, t).fg
    if (style === 'dot') dots.push(color)
    else if (label === '') {
      label = lang === 'ne' ? f.ne : f.en
      labelColor = color
      labelBold = true
    } else extra++
  }
  if (p.tithi !== 'none' && (!p.tithiKeyOnly || KEY_TITHIS.has(c.tithi))) {
    if (p.tithi === 'text' && label === '') {
      label = tithiName(c.tithi, lang === 'ne')
      labelColor = t.secondary
    } else if (p.tithi === 'text') {
      tithi = tithiName(c.tithi, lang === 'ne')
    } else if (p.tithi === 'dot') {
      dots.push(t.muted)
    }
  }
  if (label === '' && dots.length === 0 && !(mark && p.dots)) return EMPTY
  return { extra, tithi, label, labelColor, labelBold, dots: dots.slice(0, 3), mark: mark && p.dots }
}

export const DayCell = memo(function DayCell({
  cell, deco, other, width, lang, theme: t, today, selected, past = false, onSelect, onLong,
}: {
  cell: Cell
  deco: CellDeco
  /** Show the other calendar's date in the corner. */
  other: boolean
  width: string
  lang: Lang
  theme: Theme
  today: boolean
  selected: boolean
  /** A day before today, drawn faded (Appearance setting). */
  past?: boolean
  onSelect: (day: number) => void
  onLong: (day: number) => void
}) {
  const red = cell.weekend || cell.holiday
  const numColor = today ? t.onPrimary : !cell.inMonth ? t.muted : red ? t.holiday : t.foreground
  const hasLabel = deco.label !== ''
  return (
    <Pressable
      onPress={() => onSelect(cell.day)}
      onLongPress={() => onLong(cell.day)}
      haptic="selection"
      pressScale={0.9}
      layout={{ width: width as `${number}%`, height: 64, padding: 1.5 }}
    >
      <View
        // Selection is a quiet neutral fill with no ring, so nothing inside the cell moves or gets clipped.
        // The day number is the only item in the flow, so it sits at the exact optical centre of
        // every cell; the other-calendar date, label and dots are pinned around it.
        layout={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        style={{
          background: today ? t.primary : selected ? t.selected : undefined,
          cornerRadius: 14,
          opacity: past && !selected ? 0.4 : 1,
        }}
      >
        <T size={18} weight={today || selected ? 'bold' : 'semibold'} color={numColor} numberOfLines={1} iosRenderer="core-text" textAlign="center" layout={{ marginTop: deco.tithi ? -10 : hasLabel ? -3 : 0 }}>
          {digits(cell.num, lang)}
        </T>
        {deco.extra > 0 && (
          <T size={9} weight="bold" color={today ? t.onPrimary : deco.labelColor} numberOfLines={1} layout={{ position: 'absolute', top: 4, left: 4 }}>
            {`+${digits(deco.extra, lang)}`}
          </T>
        )}
        {other && (
          <T size={9} weight="medium" color={today ? t.onPrimary : t.muted} numberOfLines={1} iosRenderer="core-text" layout={{ position: 'absolute', top: 5, right: 7 }}>
            {digits(cell.other, lang)}
          </T>
        )}
        {hasLabel && (
          <T size={9} weight={deco.labelBold ? 'semibold' : 'regular'} color={today ? t.onPrimary : deco.labelColor} numberOfLines={1} ellipsizeMode="tail" textAlign="center" layout={{ position: 'absolute', left: 4, right: 4, bottom: deco.tithi ? 13 : 5 }}>
            {deco.label}
          </T>
        )}
        {deco.tithi !== '' && (
          <T size={9} color={today ? t.onPrimary : t.secondary} numberOfLines={1} textAlign="center" layout={{ position: 'absolute', left: 2, right: 2, bottom: 1 }}>
            {deco.tithi}
          </T>
        )}
        {deco.dots.length > 0 && (
          <View layout={{ position: 'absolute', left: 0, right: 0, bottom: deco.tithi ? 26 : hasLabel ? 16 : 7, flexDirection: 'row', justifyContent: 'center', gap: 3 }}>
            {deco.dots.map((c, i) => (
              <View key={i} layout={{ width: 5, height: 5 }} style={{ background: today ? t.onPrimary : c, cornerRadius: 2.5 }} />
            ))}
          </View>
        )}
        {deco.mark && <View layout={{ position: 'absolute', top: deco.extra ? 18 : 7, left: 5, width: 6, height: 6 }} style={{ background: today ? t.onPrimary : t.primary, cornerRadius: 3 }} />}
      </View>
    </Pressable>
  )
})
