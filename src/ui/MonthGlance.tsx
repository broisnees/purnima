/**
 * The month at a glance: its public holidays, festivals, events from followed calendars and tithis
 * (Purnima, Aunsi, Ekadashi) in date order. The Events tab (screens/MonthDaysScreen) and the grid's list under the month share
 * these rows.
 */

import { useContext } from 'react'
import { View } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { dayToAd, dayToBs, todayDay, weekday } from '../lib/bs'
import { festivalIcon } from '../lib/festivalIcons'
import { adLabel, bsLabel } from '../lib/format'
import { WEEKDAYS_SHORT, digits, relativeDays, tr, type Lang, type StringKey } from '../lib/i18n'
import type { MonthModel } from '../lib/month'
import { useSettings } from '../state/settings'
import { orgProfile } from '../state/sync'
import { clearDaysWithUndo, markIdOf, type MarkRun } from '../state/marks'
import { IconButton, Separator } from './components'
import { EventMark } from './EventMark'
import type { IconName } from './Icon'
import { MarkGlyph } from './Marks'
import { Pressable } from './Pressable'
import { T, TypeContext } from './T'
import { useTheme } from './theme'

/** `event` is a followed organisation's event that is not a day off; `mine` is a day I marked. */
export type GlanceKind = 'mine' | 'holiday' | 'festival' | 'event' | 'moon'

export interface GlanceItem {
  readonly key: string
  readonly day: number
  readonly kind: GlanceKind
  readonly title: string
  /** Who published it, for an organisation's event. */
  readonly org?: string
  readonly source?: string
  readonly icon: IconName
  /** The mark behind a day I named. */
  readonly mark?: string
}

/** Purnima, Aunsi and the two Ekadashis. */
const MOON_TITHIS = new Set([10, 14, 25, 29])

/** "Purnima", "Aunsi" or "Shukla Ekadashi": short enough for one line; the lunar month is on the day itself. */
function moonTitle(tithi: number, lang: Lang): string {
  const name = tithiName(tithi, lang === 'ne')
  return tithi % 15 === 14 ? name : `${tr(tithi < 15 ? 'shukla' : 'krishna', lang)} ${name}`
}

/** Every highlight of the month in date order: holidays first on a shared day, moon days last. */
export function monthHighlights(model: MonthModel, lang: Lang): GlanceItem[] {
  const out: GlanceItem[] = []
  const rank: Record<GlanceKind, number> = { mine: 0, holiday: 1, festival: 2, event: 3, moon: 4 }
  for (const f of model.festivals) {
    const followed = f.source !== undefined && f.source !== 'core'
    const org = followed ? orgProfile(f.source)?.name : undefined
    out.push({
      key: `f:${f.day}:${f.id ?? f.en}`, day: f.day, kind: f.source === 'mine' ? 'mine' : f.holiday ? 'holiday' : followed ? 'event' : 'festival',
      title: lang === 'ne' ? f.ne : f.en, org, source: f.source, icon: festivalIcon(f), mark: markIdOf(f.id),
    })
  }
  for (const c of model.cells) {
    if (!c.inMonth || !MOON_TITHIS.has(c.tithi)) continue
    const full = c.tithi === 14
    const icon: IconName = full ? 'moon-fill' : c.tithi === 29 ? 'moon' : 'moon-stars'
    out.push({
      key: `m:${c.day}`, day: c.day, kind: 'moon', title: moonTitle(c.tithi, lang), icon,
    })
  }
  return out.sort((a, b) => a.day - b.day || rank[a.kind] - rank[b.kind])
}

export type Filter = 'all' | GlanceKind
export const FILTERS: readonly { value: Filter; label: 'searchAll' | 'glanceMine' | 'glanceHolidays' | 'glanceFestivals' | 'glanceEvents' | 'glanceMoon' }[] = [
  { value: 'all', label: 'searchAll' },
  { value: 'mine', label: 'glanceMine' },
  { value: 'holiday', label: 'glanceHolidays' },
  { value: 'festival', label: 'glanceFestivals' },
  { value: 'event', label: 'glanceEvents' },
  { value: 'moon', label: 'glanceMoon' },
]

/** The filters on one track that fits the screen: each takes the room its word needs, so none hides off the edge. */
export function FilterBar({ value, onChange, lang, column = false }: { value: Filter; onChange: (f: Filter) => void; lang: Lang; /** One under the other, beside the list. */ column?: boolean }) {
  const t = useTheme()
  if (column) {
    return (
      <View layout={{ paddingHorizontal: 8, paddingTop: 4 }}>
        {FILTERS.map((f) => {
          const on = f.value === value
          return (
            <Pressable key={f.value} onPress={() => { if (!on) onChange(f.value) }} haptic="selection" pressScale={0.98}
              layout={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }} style={{ background: on ? t.selected : undefined, cornerRadius: 12 }}>
              <T size="sm" weight={on ? 'semibold' : 'medium'} color={on ? t.foreground : t.secondary} numberOfLines={1}>{tr(f.label, lang)}</T>
            </Pressable>
          )
        })}
      </View>
    )
  }
  return <View layout={{ marginTop: 14 }}><FilterTrack options={FILTERS} value={value} onChange={onChange} lang={lang} /></View>
}

/** One track of choices across the page, each as wide as its word needs. */
export function FilterTrack<V extends string>({ options, value, onChange, lang }: { options: readonly { value: V; label: StringKey }[]; value: V; onChange: (v: V) => void; lang: Lang }) {
  const t = useTheme()
  // Text here stops growing at 1.1: six words share one line.
  const { scale } = useContext(TypeContext)
  return (
    <View layout={{ flexDirection: 'row', marginHorizontal: 16, padding: 4 }} style={{ background: t.groupedCard, cornerRadius: 22 }}>
      {options.map((f) => {
        const on = f.value === value
        return (
          <Pressable key={f.value} onPress={() => { if (!on) onChange(f.value) }} haptic="selection" pressScale={0.95}
            layout={{ flexGrow: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}
            style={{ background: on ? t.foreground : undefined, cornerRadius: 18 }}>
            <T size={13 * Math.min(1, 1.1 / scale)} weight="semibold" maxScale={1.05} color={on ? t.screen : t.secondary} numberOfLines={1}>{tr(f.label, lang)}</T>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Each day once: its number and weekday on the left, everything on it beside them, then how far away it is. */
export function MonthDays({ items, lang, primary, onPick, onAdd }: {
  items: readonly GlanceItem[]
  lang: Lang
  primary: 'bs' | 'ad'
  onPick: (day: number) => void
  /** Adds a reminder or routine on a day, from a long press on it. */
  onAdd?: (day: number) => void
}) {
  const t = useTheme()
  const { fadePast } = useSettings()
  const today = todayDay()
  const days: { day: number; items: GlanceItem[] }[] = []
  for (const it of items) {
    const last = days[days.length - 1]
    if (last?.day === it.day) last.items.push(it)
    else days.push({ day: it.day, items: [it] })
  }
  return (
    <View>
      {days.map(({ day, items: on }, i) => {
        const n = day - today
        const soon = n >= 0 && n <= 7
        const red = on.some((x) => x.kind === 'holiday')
        const num = primary === 'bs' ? (dayToBs(day)?.d ?? 0) : dayToAd(day).d
        return (
          <View key={day}>
            {i > 0 && <Separator inset={64} />}
            <Pressable onPress={() => onPick(day)} onLongPress={onAdd !== undefined ? () => onAdd(day) : undefined} pressScale={0.98}
              layout={{ flexDirection: 'row', gap: 16, paddingVertical: 14 }} style={{ opacity: fadePast && n < 0 ? 0.55 : 1 }}>
              <View layout={{ width: 48, alignItems: 'center' }}>
                <View layout={{ width: 44, height: 36, alignItems: 'center', justifyContent: 'center' }} style={{ background: n === 0 ? t.primary : undefined, cornerRadius: 18 }}>
                  <T size={24} weight="bold" maxScale={1.15} color={n === 0 ? t.onPrimary : red ? t.holiday : t.foreground} numberOfLines={1}>{digits(num, lang)}</T>
                </View>
                <T size="caption" weight="medium" color={t.muted} numberOfLines={1}>{WEEKDAYS_SHORT[lang][weekday(day)]!}</T>
              </View>
              <View layout={{ flex: 1, gap: 8, paddingTop: 5 }}>
                {on.map((it) => (
                  <View key={it.key} layout={{ flexDirection: 'row', gap: 12 }}>
                    <View layout={{ flex: 1 }}>
                      <T weight="semibold" color={it.kind === 'holiday' ? t.holiday : t.foreground} numberOfLines={2}>{it.title}</T>
                      {it.org !== undefined && <T size="footnote" color={t.secondary} numberOfLines={1}>{it.org}</T>}
                    </View>
                    {it.mark !== undefined
                      ? <IconButton icon="x" size={28} iconSize={18} color={t.iconMuted} onPress={() => clearDaysWithUndo(it.mark!, day, day, lang)} />
                      : <EventMark source={it.source} icon={it.icon} size={22} color={it.kind === 'holiday' ? t.holiday : t.iconMuted} />}
                  </View>
                ))}
                <View layout={{ flexDirection: 'row' }}>
                  <T size="footnote" color={t.secondary} numberOfLines={1}>{primary === 'bs' ? adLabel(day, lang) : bsLabel(day, lang)}</T>
                  <T size="footnote" weight={soon ? 'semibold' : 'regular'} color={soon ? t.primaryText : t.muted} numberOfLines={1}>{` · ${relativeDays(n, lang)}`}</T>
                </View>
              </View>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

/** My own days as events: days in a row under one name are one row, with how long it runs and when. */
export function MyDays({ runs, lang, primary, onPick, onAdd }: {
  runs: readonly MarkRun[]
  lang: Lang
  primary: 'bs' | 'ad'
  onPick: (day: number) => void
  onAdd: (day: number) => void
}) {
  const t = useTheme()
  const { fadePast } = useSettings()
  const today = todayDay()
  const label = (d: number, bs: boolean) => (bs ? bsLabel(d, lang) : adLabel(d, lang))
  const num = (d: number, bs: boolean) => (bs ? (dayToBs(d)?.d ?? 0) : dayToAd(d).d)
  const month = (d: number, bs: boolean) => (bs ? dayToBs(d)?.m : dayToAd(d).m)
  const range = (a: number, b: number, bs: boolean) =>
    a === b ? label(a, bs) : `${label(a, bs)} - ${month(a, bs) === month(b, bs) ? digits(num(b, bs), lang) : label(b, bs)}`
  return (
    <View>
      {runs.map(({ mark, first, last }, i) => {
        const n = first > today ? first - today : last >= today ? 0 : last - today
        const soon = n >= 0 && n <= 7
        const count = last - first + 1
        const bs = primary === 'bs'
        return (
          <View key={`${mark.id}:${first}`}>
            {i > 0 && <Separator inset={64} />}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Pressable onPress={() => onPick(first)} onLongPress={() => onAdd(first)} pressScale={0.98}
              layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12 }} style={{ opacity: fadePast && n < 0 ? 0.55 : 1 }}>
              <View layout={{ width: 48, alignItems: 'center' }}>
                <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} style={{ background: mark.color, cornerRadius: 20 }}>
                  <MarkGlyph mark={mark} lang={lang} color="#ffffff" />
                </View>
              </View>
              <View layout={{ flex: 1, gap: 2 }}>
                <View layout={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <T weight="semibold" color={t.foreground} numberOfLines={1} layout={{ flex: 1 }}>{lang === 'ne' ? mark.ne : mark.en}</T>
                  {count > 1 && <T size="footnote" color={t.secondary} numberOfLines={1}>{`${digits(count, lang)} ${tr('dayMany', lang)}`}</T>}
                </View>
                <T size="footnote" color={t.secondary} numberOfLines={1}>{`${WEEKDAYS_SHORT[lang][weekday(first)]!}, ${range(first, last, bs)}`}</T>
                <View layout={{ flexDirection: 'row' }}>
                  <T size="footnote" color={t.muted} numberOfLines={1}>{range(first, last, !bs)}</T>
                  <T size="footnote" weight={soon ? 'semibold' : 'regular'} color={soon ? t.primaryText : t.muted} numberOfLines={1}>{` · ${relativeDays(n, lang)}`}</T>
                </View>
              </View>
            </Pressable>
            <IconButton icon="x" size={40} iconSize={20} color={t.iconMuted} onPress={() => clearDaysWithUndo(mark.id, first, last, lang)} />
            </View>
          </View>
        )
      })}
    </View>
  )
}
