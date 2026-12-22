/**
 * One month-grid cell and what it shows. `decorate` turns a cell plus my Day cells settings into
 * a label and dot colours once per month (or settings change), so the cell itself only draws.
 */

import { memo, useContext } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { digits, type Lang } from '../lib/i18n'
import type { Cell } from '../lib/month'
import type { CellPrefs } from '../state/settings'
import { Pressable } from './Pressable'
import { T, TypeContext } from './T'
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
  readonly oneLine: boolean
  /** Up to three dot colours under the number. */
  readonly dots: readonly string[]
  /** A reminder or one-off routine item that day. */
  readonly mark: boolean
}

/**
 * Whether a name takes one line: it is short, or its first word alone is wider than a cell. On two
 * lines such a word would break in the middle ("Gorak / hkali Puja"), so it ends in dots instead.
 */
function takesOneLine(label: string): boolean {
  // Vowel signs and joiners in Devanagari take no width of their own.
  const name = label.replace(/\p{M}/gu, '')
  const fits = /[\u0900-\u097F]/.test(name) ? 7 : 9
  const word = name.indexOf(' ')
  return name.length <= fits || word < 0 || word > fits
}

const EMPTY: CellDeco = { extra: 0, tithi: '', label: '', labelColor: '', labelBold: false, oneLine: false, dots: [], mark: false }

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
    // Like a printed calendar: holiday names in red, everything else in quiet grey.
    const color = f.holiday ? t.holiday : f.color ?? t.secondary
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
  return { extra, tithi, label, labelColor, labelBold, oneLine: takesOneLine(label), dots: dots.slice(0, 3), mark: mark && p.dots }
}

/** Cell height at the 16 pt body; it grows with the text size so the four lines never collide. */
const CELL_H = 80

export const DayCell = memo(function DayCell({
  cell, deco, other, width, edge, last = false, lang, theme: t, today, selected, past = false, onSelect, onLong,
}: {
  cell: Cell
  deco: CellDeco
  /** Show the other calendar's date in the corner. */
  other: boolean
  width: string
  /** Last column: no rule on the right. */
  edge: boolean
  /** Bottom row: the grid's own border closes it. */
  last?: boolean
  lang: Lang
  theme: Theme
  today: boolean
  selected: boolean
  /** A day before today, drawn faded (Appearance setting). */
  past?: boolean
  onSelect: (day: number) => void
  onLong: (day: number) => void
}) {
  const { scale } = useContext(TypeContext)
  // Text in a cell stops growing at 1.25: past that a name in a seventh of the screen is two letters long.
  const k = Math.min(1.25, Math.max(1, scale))
  const fit = k / scale
  const red = cell.weekend || cell.holiday
  const numColor = !cell.inMonth ? t.muted : today ? t.primaryText : red ? t.holiday : t.foreground
  return (
    <Pressable
      onPress={() => onSelect(cell.day)}
      onLongPress={() => onLong(cell.day)}
      haptic="selection"
      pressScale={1}
      layout={{ width: width as `${number}%`, height: CELL_H * k }}
    >
      {/* A ruled paper-calendar cell. Every piece has a fixed slot, so numbers line up across a row
          whether or not a day has a name or a tithi under it. */}
      <View
        layout={{ flex: 1, alignItems: 'center' }}
        style={{
          background: selected ? (today ? t.primarySoft : t.selected) : undefined,
          opacity: past && !selected ? 0.55 : 1,
        }}
      >
        <T size={23 * fit} weight={today || selected ? 'bold' : 'semibold'} color={numColor} numberOfLines={1} iosRenderer="core-text" textAlign="center" layout={{ position: 'absolute', top: 15 * k, left: 0, right: 0 }}>
          {digits(cell.num, lang)}
        </T>
        {deco.extra > 0 && (
          <T size={11 * fit} weight="bold" color={t.secondary} numberOfLines={1} layout={{ position: 'absolute', top: 4, left: 5 }}>
            {`+${digits(deco.extra, lang)}`}
          </T>
        )}
        {other && (
          <T size={11 * fit} weight="medium" color={t.muted} numberOfLines={1} iosRenderer="core-text" layout={{ position: 'absolute', top: 4, right: 5 }}>
            {digits(cell.other, lang)}
          </T>
        )}
        {deco.dots.length > 0 && (
          <View layout={{ position: 'absolute', left: 0, right: 0, top: 48 * k, flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
            {deco.dots.map((c, i) => (
              <View key={i} layout={{ width: 6, height: 6 }} style={{ background: c, cornerRadius: 3 }} />
            ))}
          </View>
        )}
        {deco.label !== '' && (
          <T size={11 * fit} weight={deco.labelBold ? 'semibold' : 'regular'} color={deco.labelColor} numberOfLines={deco.oneLine || deco.tithi !== '' || deco.dots.length > 0 ? 1 : 2} ellipsizeMode="tail" textAlign="center" layout={{ position: 'absolute', left: 1, right: 1, bottom: deco.tithi || deco.oneLine ? 16 * k : 3 }}>
            {deco.label}
          </T>
        )}
        {deco.tithi !== '' && (
          <T size={11 * fit} color={t.muted} numberOfLines={1} textAlign="center" layout={{ position: 'absolute', left: 2, right: 2, bottom: 3 }}>
            {deco.tithi}
          </T>
        )}
        {deco.mark && <View layout={{ position: 'absolute', top: deco.extra ? 19 * k : 6, left: 6, width: 7, height: 7 }} style={{ background: t.primary, cornerRadius: 3.5 }} />}
      </View>
      {/* On top rather than around, so today's number and names keep the slots of every other day. */}
      {today && <View isUserInteractionEnabled={false} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2 }} style={{ borderColor: t.primary }} />}
      {!last && <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1 }} style={{ background: t.separator }} />}
      {!edge && <View layout={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 1 }} style={{ background: t.separator }} />}
    </Pressable>
  )
})
