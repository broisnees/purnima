/**
 * One month-grid cell and what it shows. `decorate` turns a cell plus my Day cells settings into
 * names and dot colours once per month (or settings change), so the cell itself only draws.
 */

import { memo, useContext } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { digits, type Lang } from '../lib/i18n'
import { festivalIcon } from '../lib/festivalIcons'
import type { Cell } from '../lib/month'
import type { CellPrefs } from '../state/settings'
import { Icon, IconScaleContext, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { T, TypeContext } from './T'
import { inkOf, type Theme } from './theme'

/** Purnima and Aunsi. */
const KEY_TITHIS = new Set([14, 29])

/** One thing on a day, in the order the tile lists them. */
interface CellName {
  readonly text: string
  readonly color: string
  readonly icon: IconName
  /** A tithi: quieter, and it has no icon beside the moon. */
  readonly tithi: boolean
  /** Only a dot on the whole month (Day cells settings); closer in it has its name. */
  readonly dot: boolean
}

export interface CellDeco {
  /** The day's names; the whole-month zoom has only an icon for the first. */
  readonly names: readonly CellName[]
  /** Up to three dot colours under the number, on the whole month. */
  readonly dots: readonly string[]
  /** What the whole month prints under the date, by my Day cells settings. Empty by default: it has an icon there. */
  readonly month: readonly CellName[]
  /** A reminder or one-off routine item that day. */
  readonly mark: boolean
  /** The moon drawn in the corner on Purnima and Aunsi, unless tithis are off. */
  readonly moon: '' | 'full' | 'new'
}

/** A name's width in average letters. */
function nameWidth(s: string): number {
  let w = 0
  // Vowel signs and joiners in Devanagari take no width of their own.
  for (const c of s.replace(/\p{M}/gu, '')) w += /[\u0900-\u097F]/.test(c) ? 1.25 : /[ijlftrI .()-]/.test(c) ? 0.5 : /[mwMW]/.test(c) ? 1.5 : /[A-Z]/.test(c) ? 1.2 : 1
  return w
}

/** The name broken between words into lines `fits` letters wide. Left alone, a label breaks inside a word. */
function wrap(name: string, fits: number): string[] {
  const lines: string[] = []
  for (const word of name.split(' ')) {
    const last = lines.length - 1
    if (last >= 0 && nameWidth(`${lines[last]!} ${word}`) <= fits) lines[last] += ` ${word}`
    else {
      // A word wider than the tile is cut here; the label would carry on with it in the middle of the next line.
      let cut = word
      while (cut.length > 2 && nameWidth(cut) > fits) cut = cut.slice(0, -1)
      lines.push(cut === word ? word : `${cut.slice(0, -1)}\u2026`)
    }
  }
  return lines
}

const EMPTY: CellDeco = { names: [], month: [], dots: [], mark: false, moon: '' }

export function decorate(c: Cell, p: CellPrefs, lang: Lang, t: Theme, mark: boolean): CellDeco {
  if (!c.inMonth) return mark && p.dots ? { ...EMPTY, mark: true } : EMPTY
  const names: CellName[] = []
  const dots: string[] = []
  for (const f of c.events) {
    const style = f.source === 'mine' ? 'name' : f.source && f.source !== 'core' ? p.orgs : p.festivals
    if (style === 'none') continue
    // Like a printed calendar: holiday names in red, everything else in quiet grey.
    const color = f.holiday ? t.holiday : f.color !== undefined ? inkOf(f.color, t.dark) : t.secondary
    if (style === 'dot') dots.push(color)
    names.push({ text: lang === 'ne' ? f.ne : f.en, color, icon: festivalIcon(f), tithi: false, dot: style === 'dot' })
  }
  if (p.tithi !== 'none' && (!p.tithiKeyOnly || KEY_TITHIS.has(c.tithi))) {
    names.push({ text: tithiName(c.tithi, lang === 'ne'), color: t.muted, icon: 'moon', tithi: true, dot: p.tithi === 'dot' })
    // Purnima and Aunsi already show as their moon.
    if (p.tithi === 'dot' && !KEY_TITHIS.has(c.tithi)) dots.push(t.muted)
  }
  const moon = p.tithi === 'none' || !KEY_TITHIS.has(c.tithi) ? '' : c.tithi === 14 ? 'full' : 'new'
  if (names.length === 0 && dots.length === 0 && moon === '' && !(mark && p.dots)) return EMPTY
  const month = names.filter((n) => !n.dot && (p.names || (n.tithi && !p.tithiKeyOnly)))
  return { names, month, dots: dots.slice(0, 3), mark: mark && p.dots, moon }
}

/**
 * The three zooms: the whole month with an icon a day, then two closer ones with the date in the corner and the
 * names under it. `num` sits in a circle `numLine` across on today and the picked day.
 */
export const ZOOMS = [
  { columns: 7, num: 22, numLine: 36, sub: 12, subLine: 15, name: 0, nameLine: 20, lines: 1, side: 0, top: 5, bottom: 4, grow: 1.15 },
  { columns: 5, num: 21, numLine: 32, sub: 11, subLine: 14, name: 11.5, nameLine: 15, lines: 3, side: 5, top: 5, bottom: 8, grow: 1.1 },
  { columns: 3, num: 28, numLine: 42, sub: 14, subLine: 18, name: 15, nameLine: 20, lines: 4, side: 8, top: 6, bottom: 10, grow: 1.15 },
] as const
export type Zoom = 0 | 1 | 2

/** The line over each week. */
const HAIR = 1
/** Between the date and the names. */
const NAMES_TOP = 3

/** Names on the whole month: up to two short lines. */
const MONTH_NAME = { size: 10.5, line: 13, block: 30 } as const

/** Whether the whole month prints names or every tithi, which takes a taller tile. */
export function monthPrints(p: CellPrefs): boolean {
  return p.names || (p.tithi === 'text' && !p.tithiKeyOnly)
}

/** The whole month's two lines: a name each when the day has two things, or one name over both. */
function layMonth(names: readonly CellName[], room: number, fits: number): { text: string; color: string }[] {
  const first = names[0]
  if (first === undefined) return []
  const second = names[1]
  const cut = (n: CellName, lines: number) => {
    const all = wrap(n.text, fits)
    const kept = all.slice(0, lines)
    if (kept.length < all.length && !kept[kept.length - 1]!.endsWith('\u2026')) kept[kept.length - 1] += '\u2026'
    return kept.map((text) => ({ text, color: n.color }))
  }
  return second !== undefined && room > 1 ? [...cut(first, 1), ...cut(second, 1)] : cut(first, room)
}

/** Text in a tile follows my text size and the phone's only so far: past that a name is two letters long. */
export function cellGrow(zoom: Zoom, scale: number, system: number): number {
  return Math.min(ZOOMS[zoom].grow, Math.max(1, scale * system))
}

/** What a day this wide prints: whole names while they fit, then a line that counts the rest. */
function layNames(deco: CellDeco, zoom: Zoom, width: number, height: number, k: number): { shown: { name: CellName; lines: string[] }[]; rest: number } {
  const z = ZOOMS[zoom]
  // The usual three or four lines, more on a tall tile.
  const lines = Math.max(1, Math.floor((height - HAIR - z.top - z.bottom - NAMES_TOP - z.numLine * k) / (z.nameLine * k) + 0.01))
  const fits = (width - 2 * z.side) / (z.name * k * 0.6)
  const all = deco.names.map((name) => ({ name, lines: wrap(name.text, fits) }))
  const total = all.reduce((n, x) => n + x.lines.length, 0)
  let room: number = total <= lines || all.length === 1 ? lines : lines - 1
  const shown: { name: CellName; lines: string[] }[] = []
  for (const x of all) {
    if (shown.length > 0 && x.lines.length > room) break
    const kept = x.lines.slice(0, room)
    if (kept.length < x.lines.length) kept[kept.length - 1] += '\u2026'
    shown.push({ name: x.name, lines: kept })
    room -= kept.length
    if (room <= 0) break
  }
  return { shown, rest: all.length - shown.length }
}

/** The whole month in tiles of this size: how it is drawn and how large, for a grid that fills a wide or tall window. */
export function fitMonth(width: number, height: number, k: number, other: boolean, prints: boolean): { look: Zoom; grow: number } {
  // Room for names: a tablet, or a phone's month spread wide.
  if (width >= 84 && height >= tileHeight(1, Math.min(k, ZOOMS[1].grow), other)) return { look: 1, grow: Math.min(k, ZOOMS[1].grow) }
  const z = ZOOMS[0]
  return { look: 0, grow: Math.min(k, (height - HAIR - z.top - z.bottom) / (z.numLine + (other ? z.subLine : 0) + (prints ? MONTH_NAME.block : z.nameLine))) }
}
/** The lowest tile that still reads: numbers at 16 points. */
export const TILE_MIN = 62

/** Every day of a grid has this height, whatever is on it. */
export function tileHeight(zoom: Zoom, k: number, other: boolean, prints = false): number {
  const z = ZOOMS[zoom]
  const text = zoom === 0 ? (other ? z.subLine : 0) + (prints ? MONTH_NAME.block : z.nameLine) : z.nameLine * z.lines
  return HAIR + z.top + z.bottom + (z.numLine + text) * k + (zoom === 0 ? 0 : NAMES_TOP)
}

/**
 * One day on an open page, like a printed calendar: no box and no fill, only a line over each week. The one
 * shape is the circle behind the date, in my accent for today and in ink for the picked day. In the whole
 * month everything is on one centre line; closer in it lines up on the left.
 */
export const DayCell = memo(function DayCell({
  cell, deco, other, zoom = 0, grow, marked, joined = 0, width, height, lang, theme: t, today, selected, past = false, onSelect, onLong,
}: {
  cell: Cell
  deco: CellDeco
  /** Show the other calendar's date under the number. */
  other: boolean
  zoom?: Zoom
  /** Text size in the tile when the tile was fitted to the window (`fitMonth`). */
  grow?: number
  /** The tile in points; it draws a seventh of its row. */
  width: number
  /** While marking days: the mark's colour on a day that has it. */
  marked?: string
  /** The day before (1) and after (2) carry the mark too: a band runs on to them. */
  joined?: number
  /** The grid's `tileHeight`. */
  height: number
  lang: Lang
  theme: Theme
  today: boolean
  selected: boolean
  /** A day before today, drawn faded (Appearance setting). */
  past?: boolean
  onSelect: (day: number) => void
  /** Absent while days are being marked: a finger that rests before it slides must not open the day. */
  onLong?: (day: number) => void
}) {
  const { scale, system } = useContext(TypeContext)
  const z = ZOOMS[zoom]
  const k = grow ?? cellGrow(zoom, scale, system)
  const size = (pt: number) => (pt * k) / (scale * system)
  const line = (pt: number) => (pt * k) / system
  const red = cell.weekend || cell.holiday
  const numColor = marked !== undefined ? '#ffffff' : today ? t.onPrimary : selected ? t.screen : !cell.inMonth ? t.muted : red ? t.holiday : t.foreground
  const round = z.numLine * k
  const month = zoom === 0
  const { shown, rest } = month ? { shown: [], rest: 0 } : layNames(deco, zoom, width, height, k)
  // The moon already says Purnima or Aunsi, so an icon is for something else.
  const icons = month ? deco.names.filter((n) => !n.tithi && !n.dot) : []
  const icon = icons[0]
  // Festivals and tithis I chose to read rather than see. An icon goes over a printed tithi.
  const named = month && deco.month.some((n) => !n.tithi)
  const room = height - HAIR - z.top - z.bottom - (z.numLine + (other ? z.subLine : 0)) * k
  const iconRow = !named && (icon !== undefined || deco.dots.length > 0)
  const printed = month ? layMonth(deco.month, Math.max(1, Math.min(iconRow ? 1 : 2, Math.floor(room / (MONTH_NAME.line * k) + 0.01))), (width - 2) / (MONTH_NAME.size * k * 0.56)) : []
  const unprinted = named ? deco.month.length - 2 : 0
  const moonlight = MOONLIGHT[t.dark ? 'dark' : 'light']
  const moonSize = 7 + zoom
  const moon = deco.moon !== '' && (
    <View layout={{ width: moonSize, height: moonSize, borderWidth: 1.5 }} style={{ background: deco.moon === 'full' ? moonlight : undefined, borderColor: moonlight, cornerRadius: moonSize / 2 }} />
  )
  const mark = deco.mark && <View layout={{ width: 5, height: 5 }} style={{ background: t.primary, cornerRadius: 2.5 }} />
  const date = (
    <View layout={{ width: round, height: round, alignItems: 'center', justifyContent: 'center' }} style={{ background: marked ?? (today ? t.primary : selected ? t.foreground : undefined), cornerRadius: round / 2 }}>
      <T size={size(z.num)} lineHeight={line(z.numLine)} weight={today || selected ? 'bold' : 'medium'} color={numColor} numberOfLines={1} iosRenderer="core-text" textAlign="center">{digits(cell.num, lang)}</T>
    </View>
  )
  const otherDate = other && (
    <T size={size(z.sub)} lineHeight={line(z.subLine)} color={t.muted} numberOfLines={1} iosRenderer="core-text" textAlign="center">{digits(cell.other, lang)}</T>
  )
  return (
    <Pressable
      onPress={() => onSelect(cell.day)}
      onLongPress={onLong === undefined ? undefined : () => onLong(cell.day)}
      haptic="selection"
      pressScale={0.95}
      layout={{ width: '14.2857%', height }}
    >
      <View layout={{ height: HAIR }} style={{ background: t.separator }} />
      <View
        layout={{ flex: 1, paddingTop: z.top, paddingHorizontal: z.side, overflow: 'hidden', alignItems: month ? 'center' : undefined }}
        style={{ opacity: !cell.inMonth ? 0.4 : past && !selected ? 0.5 : 1 }}
      >
        {month ? (
          <>
            {marked !== undefined && joined !== 0 && (
              <View layout={{ position: 'absolute', top: z.top, height: round, left: joined & 1 ? 0 : '50%', right: joined & 2 ? 0 : '50%' }} style={{ background: `${marked}4d` }} />
            )}
            {date}
            {otherDate}
            {(iconRow || printed.length === 0) && <View layout={{ height: (printed.length > 0 ? 16 : z.nameLine) * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              {icon !== undefined
                ? <IconScaleContext.Provider value={1}><Icon name={icon.icon} size={15 * k} color={icon.color} /></IconScaleContext.Provider>
                : deco.dots.map((c, i) => <View key={i} layout={{ width: 5, height: 5 }} style={{ background: c, cornerRadius: 2.5 }} />)}
              {icons.length > 1 && <T size={size(11)} lineHeight={line(z.nameLine)} weight="medium" color={t.muted} numberOfLines={1} iosRenderer="core-text">{`+${digits(icons.length - 1, lang)}`}</T>}
            </View>}
            {printed.map((p, i) => (
              <T key={i} size={size(MONTH_NAME.size)} lineHeight={line(MONTH_NAME.line)} color={p.color} numberOfLines={1} ellipsizeMode="tail" textAlign="center" layout={{ alignSelf: 'stretch' }}>{p.text}</T>
            ))}
            <View layout={{ position: 'absolute', top: 5, right: 4 }}>{moon}</View>
            <View layout={{ position: 'absolute', top: 5, left: 5, gap: 3 }}>
              {mark}
              {unprinted > 0 && <T size={size(10)} lineHeight={line(12)} weight="medium" color={t.muted} numberOfLines={1} iosRenderer="core-text">{`+${digits(unprinted, lang)}`}</T>}
            </View>
          </>
        ) : (
          <>
            {/* The circle hangs out by its own margin, so a bare number starts where the names do. */}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {today || selected || marked !== undefined ? <View layout={{ marginLeft: 1 - z.side }}>{date}</View> : (
                <T size={size(z.num)} lineHeight={line(z.numLine)} weight="medium" color={numColor} numberOfLines={1} iosRenderer="core-text">{digits(cell.num, lang)}</T>
              )}
              {otherDate}
              {mark}
              <View layout={{ flex: 1 }} />
              {moon}
            </View>
            <View layout={{ height: NAMES_TOP }} />
            {shown.map(({ name, lines }, i) => (
              <T key={i} size={size(z.name)} lineHeight={line(z.nameLine)} color={name.tithi ? t.muted : name.color} numberOfLines={lines.length} ellipsizeMode="tail" layout={{ alignSelf: 'stretch', paddingRight: 0 }}>
                {lines.join('\n')}
              </T>
            ))}
            {rest > 0 && <T size={size(z.name)} lineHeight={line(z.nameLine)} color={t.muted} numberOfLines={1}>{`+${digits(rest, lang)}`}</T>}
          </>
        )}
      </View>
    </Pressable>
  )
})

/** The moon beside a date: a disc for Purnima, a ring for Aunsi. */
const MOONLIGHT = { light: '#b7791f', dark: '#f3dfa2' } as const
