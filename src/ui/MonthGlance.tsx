/**
 * The month at a glance: its public holidays, festivals, events from followed calendars and tithis
 * (Purnima, Aunsi, Ekadashi) in date order. The This month tab and page (screens/MonthDays) and the grid's list under the month share
 * these rows.
 */

import { View, type ListRenderers } from 'nitro-ui-renderer'
import { patroDate } from '../lib/tithiRepeat'
import { dayToAd, dayToBs, todayDay, weekday } from '../lib/bs'
import { festivalIcon } from '../lib/festivalIcons'
import { adLabel, bsLabel } from '../lib/format'
import { WEEKDAYS_SHORT, digits, relativeDays, tr, type Lang } from '../lib/i18n'
import type { MonthModel } from '../lib/month'
import { useSettings } from '../state/settings'
import { orgProfile } from '../state/sync'
import { eventTone } from './CalendarBits'
import { Chip, Separator } from './components'
import { EventMark } from './EventMark'
import type { IconName } from './Icon'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme, type Theme } from './theme'

/** `event` is a followed organisation's event that is not a day off. */
export type GlanceKind = 'holiday' | 'festival' | 'event' | 'moon'

export interface GlanceItem {
  readonly key: string
  readonly day: number
  readonly kind: GlanceKind
  readonly title: string
  /** Who published it, for an organisation's event. */
  readonly org?: string
  readonly source?: string
  readonly icon: IconName
  readonly fg: string
  readonly bg: string
}

/** Purnima, Aunsi and the two Ekadashis. */
const MOON_TITHIS = new Set([10, 14, 25, 29])

/** Every highlight of the month in date order: holidays first on a shared day, moon days last. */
export function monthHighlights(model: MonthModel, lang: Lang, t: Theme): GlanceItem[] {
  const out: GlanceItem[] = []
  const rank: Record<GlanceKind, number> = { holiday: 0, festival: 1, event: 2, moon: 3 }
  for (const f of model.festivals) {
    const tone = eventTone(f, t)
    const followed = f.source !== undefined && f.source !== 'core'
    const org = followed ? orgProfile(f.source)?.name : undefined
    out.push({
      key: `f:${f.day}:${f.id ?? f.en}`, day: f.day, kind: f.holiday ? 'holiday' : followed ? 'event' : 'festival',
      title: lang === 'ne' ? f.ne : f.en, org, source: f.source, icon: festivalIcon(f), fg: tone.fg, bg: tone.bg,
    })
  }
  for (const c of model.cells) {
    if (!c.inMonth || !MOON_TITHIS.has(c.tithi)) continue
    const full = c.tithi === 14
    const icon: IconName = full ? 'moon-fill' : c.tithi === 29 ? 'moon' : 'moon-stars'
    out.push({
      key: `m:${c.day}`, day: c.day, kind: 'moon', title: patroDate(c.day, lang).full, icon,
      fg: t.primaryText, bg: t.primarySoft,
    })
  }
  return out.sort((a, b) => a.day - b.day || rank[a.kind] - rank[b.kind])
}

export type Filter = 'all' | GlanceKind
export const FILTERS: readonly { value: Filter; label: 'searchAll' | 'glanceHolidays' | 'glanceFestivals' | 'glanceEvents' | 'glanceMoon' }[] = [
  { value: 'all', label: 'searchAll' },
  { value: 'holiday', label: 'glanceHolidays' },
  { value: 'festival', label: 'glanceFestivals' },
  { value: 'event', label: 'glanceEvents' },
  { value: 'moon', label: 'glanceMoon' },
]

/** The filter chips in a horizontal list, so the row scrolls sideways when it overflows. */
export type FilterRows = { chip: { value: Filter; label: string; active: boolean; dark: boolean; /** Per row: the tab and the pushed page can both be mounted. */ pick: (f: Filter) => void } }
export const filterRenderers: ListRenderers<FilterRows> = {
  chip: ({ item }) => (
    <View layout={{ paddingRight: 8, justifyContent: 'center' }}>
      <Chip compact active={item.data.active} label={item.data.label} onPress={() => item.data.pick(item.data.value)} />
    </View>
  ),
}

/** Row height in the list. */
const ROW = 64

/** The highlight rows in one rounded group; consecutive rows on one day share its date tile. */
export function MonthDays({ items, lang, primary, onPick, onAdd }: {
  items: readonly GlanceItem[]
  lang: Lang
  primary: 'bs' | 'ad'
  onPick: (day: number) => void
  /** Adds a reminder or routine on a day, from a long press on any of its rows. */
  onAdd?: (day: number) => void
}) {
  const t = useTheme()
  const { fadePast } = useSettings()
  const today = todayDay()
  return (
    <View style={{ background: t.groupedCard, cornerRadius: 20 }} layout={{ overflow: 'hidden' }}>
      {items.map((it, i) => {
        const first = i === 0 || items[i - 1]!.day !== it.day
        const n = it.day - today
        const past = n < 0
        const rel = relativeDays(n, lang)
        const other = primary === 'bs' ? adLabel(it.day, lang) : bsLabel(it.day, lang)
        const num = primary === 'bs' ? (dayToBs(it.day)?.d ?? 0) : dayToAd(it.day).d
        // The red name marks a public holiday; the line under it says when in the other calendar.
        const sub = [first ? other : undefined, it.org].filter((x) => x !== undefined).join(' · ')
        return (
          <View key={it.key}>
            {i > 0 && <Separator inset={first ? 0 : 84} />}
            <View layout={{ flexDirection: 'row', alignItems: 'center' }} style={{ opacity: fadePast && past ? 0.6 : 1 }}>
            <Pressable
              onPress={() => onPick(it.day)}
              onLongPress={onAdd !== undefined ? () => onAdd(it.day) : undefined}
              pressScale={0.98}
              layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 14, paddingVertical: 8, minHeight: ROW }}
            >
              {/* The date tile once per day; a second item on the same day lines up under it. */}
              <View layout={{ width: 58, alignItems: 'center' }}>
                {first && (
                  <View layout={{ width: 58, minHeight: 58, paddingVertical: 3, alignItems: 'center', justifyContent: 'center' }} style={{ background: n === 0 ? t.primary : t.selected, cornerRadius: 14 }}>
                    <T size="caption" weight="medium" color={n === 0 ? t.onPrimary : t.secondary}>{WEEKDAYS_SHORT[lang][weekday(it.day)]!}</T>
                    <T size="headline" weight="bold" color={n === 0 ? t.onPrimary : it.kind === 'holiday' ? t.holiday : t.foreground}>{digits(num, lang)}</T>
                  </View>
                )}
              </View>
              <EventMark source={it.source} icon={it.icon} size={24} color={it.fg} tile={{ size: 40, radius: 12, background: it.bg }} />
              <View layout={{ flex: 1, gap: 1 }}>
                <T weight="semibold" color={it.kind === 'holiday' ? t.holiday : t.foreground} numberOfLines={2}>{it.title}</T>
                {sub !== '' && <T size="sm" color={t.secondary} numberOfLines={1}>{sub}</T>}
              </View>
              {first && <T size="footnote" weight={n >= 0 && n <= 7 ? 'semibold' : 'regular'} color={n >= 0 && n <= 7 ? t.primaryText : t.muted} numberOfLines={1}>{rel}</T>}
            </Pressable>
            </View>
          </View>
        )
      })}
    </View>
  )
}
