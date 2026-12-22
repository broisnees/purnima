/** Calendar pieces shared by the month view, the day view and the routine tab. */

import { View } from 'nitro-ui-renderer'
import type { Festival } from '../lib/festivals'
import { digits, tr, type Lang } from '../lib/i18n'
import { rangeLabel, routineColor, tick, useDayProgress, useDoneOn, type Routine } from '../state/routines'
import { updateSettings, useSettings } from '../state/settings'
import { orgProfile } from '../state/sync'
import { toggleWorkDay } from '../state/workDays'
import { clearDaysWithUndo, markIdOf } from '../state/marks'
import { IconButton, Section, Separator } from './components'
import { haptic } from './feedback'
import { festivalIcon } from '../lib/festivalIcons'
import { canExplain, explain } from './ExplainSheet'
import { EventMark } from './EventMark'
import { Icon } from './Icon'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme, type Theme } from './theme'

/** Holidays are red; an organisation's event wears its colour; computed observances the accent. */
export function eventTone(f: Festival, t: Theme): { fg: string; bg: string } {
  if (f.holiday) return { fg: t.holiday, bg: t.dangerSoft }
  if (f.color !== undefined) return { fg: f.color, bg: `${f.color}1f` }
  return { fg: t.primaryText, bg: t.primarySoft }
}

function eventText(f: Festival, lang: Lang): string {
  const name = lang === 'ne' ? f.ne : f.en
  return f.holiday ? `${name} · ${tr('holiday', lang)}` : name
}

/** Who published it, for events from a followed organisation. */
function sourceName(f: Festival): string | undefined {
  return f.source !== undefined && f.source !== 'core' ? orgProfile(f.source)?.name : undefined
}

/** A centred pill under the big date. */
export function EventPill({ f, lang }: { f: Festival; lang: Lang }) {
  const t = useTheme()
  const tone = eventTone(f, t)
  const org = sourceName(f)
  const mark = markIdOf(f.id)
  return (
    <Pressable
      onPress={() => explain({ kind: 'festival', f }, lang)}
      disabled={mark === undefined && !canExplain({ kind: 'festival', f })}
      pressScale={0.96}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 12, minHeight: 30, maxWidth: '100%' }}
      style={{ background: tone.bg, cornerRadius: 15 }}
    >
      <EventMark source={f.source} icon={festivalIcon(f)} size={16} color={tone.fg} />
      <T size="sm" weight="semibold" color={tone.fg} numberOfLines={1} layout={{ flexShrink: 1 }}>
        {org !== undefined ? `${eventText(f, lang)} · ${org}` : eventText(f, lang)}
      </T>
    </Pressable>
  )
}

/** A line inside the day card. The card's header carries the holiday tag, so every line looks the same. */
export function EventLine({ f, lang }: { f: Festival; lang: Lang }) {
  const t = useTheme()
  const org = sourceName(f)
  const mark = markIdOf(f.id)
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        onPress={() => explain({ kind: 'festival', f }, lang)}
        disabled={!canExplain({ kind: 'festival', f })}
        pressScale={0.98}
        layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
      >
        <EventMark source={f.source} icon={festivalIcon(f)} size={18} color={t.iconMuted} />
        <View layout={{ flex: 1 }}>
          <T weight="medium" color={t.foreground} numberOfLines={2}>{lang === 'ne' ? f.ne : f.en}</T>
          {(org !== undefined || f.note !== undefined) && (
            <T size="sm" color={t.secondary} numberOfLines={2}>{[org, f.note].filter(Boolean).join(' · ')}</T>
          )}
        </View>
      </Pressable>
      {mark !== undefined && <IconButton icon="x" size={36} iconSize={18} color={t.iconMuted} onPress={() => clearDaysWithUndo(mark, f.day, f.day, lang)} />}
    </View>
  )
}

/** The one red mark a holiday gets in a list, so every name stays the same calm colour. */
export function HolidayPill({ lang }: { lang: Lang }) {
  const t = useTheme()
  return (
    <View layout={{ paddingHorizontal: 8, height: 22, justifyContent: 'center' }} style={{ background: t.dangerSoft, cornerRadius: 11 }}>
      <T size="caption" weight="semibold" color={t.holiday} numberOfLines={1}>{tr('holiday', lang)}</T>
    </View>
  )
}

/** Says a day off is a working day for me, in plain grey: nothing about it is special any more. */
export function WorkingPill({ lang }: { lang: Lang }) {
  const t = useTheme()
  return (
    <View layout={{ paddingHorizontal: 8, height: 22, justifyContent: 'center' }} style={{ background: `${t.secondary}26`, cornerRadius: 11 }}>
      <T size="caption" weight="semibold" color={t.secondary} numberOfLines={1}>{tr('workingDay', lang)}</T>
    </View>
  )
}

/** On a day off: turns it into a working day for me, and back. */
export function WorkDayButton({ day, status, lang }: { day: number; status: 'off' | 'worked'; lang: Lang }) {
  const t = useTheme()
  return (
    <Pressable onPress={() => toggleWorkDay(day, lang)} haptic="light" pressScale={0.97}
      layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16 }}
      style={{ background: t.card, cornerRadius: 14 }}>
      <Icon name={status === 'off' ? 'briefcase' : 'calendar-event'} size={20} color={t.primaryText} />
      <T size="sm" weight="semibold" color={t.foreground} numberOfLines={1}>{tr(status === 'off' ? 'markWorking' : 'markHoliday', lang)}</T>
    </Pressable>
  )
}

/** The day's checklist as a compact grouped list; the circle ticks an item for that day. */
/** One row that folds the tithi timings and the panchang away, and remembers the choice. */
export function DetailsRow({ lang, bare = false }: { lang: Lang; bare?: boolean }) {
  const t = useTheme()
  const { dayDetails } = useSettings()
  return (
    <Pressable onPress={() => updateSettings({ dayDetails: !dayDetails })} haptic="light" pressScale={0.98}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: bare ? 0 : 16 }}
      style={bare ? undefined : { background: t.groupedCard, cornerRadius: 16 }}>
      <Icon name="sparkles" size={22} color={t.iconMuted} />
      <T size="sm" weight="medium" color={bare ? t.secondary : t.foreground} layout={{ flex: 1 }}>{tr('dayDetails', lang)}</T>
      <Icon name={dayDetails ? 'chevron-down' : 'chevron-right'} size={20} color={t.iconMuted} />
    </Pressable>
  )
}

export function RoutineSection({ routines, day, lang, onOpen }: { routines: readonly Routine[]; day: number; lang: Lang; onOpen: (id: string) => void }) {
  const t = useTheme()
  // Hooks before the early return; they hand back fresh values after each tick.
  const p = useDayProgress(day)
  const doneSet = useDoneOn(day)
  if (routines.length === 0) return null
  return (
    <Section title={tr('routine', lang)} trailing={<T size="footnote" weight="medium" color={p.done === p.total ? t.success : t.secondary}>{`${digits(p.done, lang)}/${digits(p.total, lang)}`}</T>}>
      {routines.map((r, i) => {
        const c = routineColor(r.color)
        const done = doneSet.has(r.id)
        return (
          <View key={r.id}>
            {i > 0 && <Separator inset={58} />}
            {/* Sibling hit areas: the circle ticks, the rest opens. */}
            <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6, minHeight: 56 }}>
              <Pressable onPress={() => haptic(tick(r, day) ? 'success' : 'selection')} pressScale={0.8} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={done ? 'circle-check' : 'circle'} size={26} color={done ? c : t.iconMuted} />
              </Pressable>
              <Pressable onPress={() => onOpen(r.id)} pressScale={0.98} layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 16, minHeight: 56 }}>
                <T weight="medium" color={done ? t.secondary : t.foreground} numberOfLines={1} layout={{ flex: 1 }} style={{ opacity: done ? 0.6 : 1 }}>{r.title}</T>
                <T size="sm" color={t.secondary} numberOfLines={1}>{rangeLabel(r, lang)}</T>
              </Pressable>
            </View>
          </View>
        )
      })}
    </Section>
  )
}
