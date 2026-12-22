/**
 * The month as a day-by-day agenda: a header row per day with both dates and the tithi, then one
 * row per event, holiday and reminder in full. Every row type has a fixed shape (no child count
 * that depends on the data), so binding a recycled cell only swaps strings and colours instead of
 * creating native views. Rows are prepared once per month or data change.
 */

import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { List, ListDataSource, View, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { tithiName } from '../lib/astro'
import { dayToBs } from '../lib/bs'
import type { Festival } from '../lib/festivals'
import { adLabel, bsLabel, formatTime } from '../lib/format'
import { WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import type { MonthModel } from '../lib/month'
import type { AgendaItem } from '../state/agenda'
import { isDone } from '../state/routines'
import { useSettings, type TimelinePrefs } from '../state/settings'
import { useTabReselect } from '../state/tabs'
import { orgProfile } from '../state/sync'
import { festivalIcon } from '../lib/festivalIcons'
import { HolidayPill, WorkingPill } from '../ui/CalendarBits'
import { canExplain, explain } from '../ui/ExplainSheet'
import { EventMark } from '../ui/EventMark'
import type { IconName } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T, TypeContext } from '../ui/T'
import { DARK, LIGHT, useTheme } from '../ui/theme'

interface Line {
  readonly f?: Festival
  readonly text: string
  readonly sub: string
  readonly color: string
  readonly icon: IconName
  readonly holiday: boolean
}

interface Item {
  readonly id: string
  readonly text: string
  readonly routine: boolean
  readonly done: boolean
}

/** The Timeline preferences a row needs to draw itself, plus a key that changes with any of them. */
interface Look {
  readonly right: boolean
  readonly compact: boolean
  readonly tile: boolean
  readonly large: boolean
  readonly dark: boolean
  readonly key: string
}

interface DayData {
  readonly day: number
  readonly num: string
  readonly title: string
  readonly sub: string
  /** The other calendar's date: never cut, the tithi before it gives way. */
  readonly other: string
  readonly red: boolean
  /** A public holiday: tagged on the day itself, not on each event. */
  readonly holiday: boolean
  readonly worked: boolean
  readonly today: boolean
  readonly selected: boolean
  /** Before today, drawn faded. */
  readonly past: boolean
  readonly look: Look
  /** Preview rows ignore taps. */
  readonly inert: boolean
  /** Changes whenever anything above does; the list compares only this. */
  readonly sig: string
}

// `day` has a second line; `day1` is the same row when every second-line detail is turned off,
// so each type keeps a fixed shape.
type Rows = {
  day: DayData
  day1: DayData
  event: { readonly day: number; readonly f?: Festival; readonly text: string; /** Its organisation and note, on their own line. */ readonly sub: string; readonly icon: IconName; readonly color: string; readonly holiday: boolean; readonly last: boolean; readonly past: boolean; readonly look: Look; readonly inert: boolean; readonly sig: string }
  item: { readonly day: number; readonly id: string; readonly text: string; readonly routine: boolean; readonly done: boolean; readonly last: boolean; readonly past: boolean; readonly look: Look; readonly inert: boolean; readonly sig: string }
}

/** Row callbacks for the recycled cells, set by the mounted timeline. */
const actions = {
  pick: (_day: number) => {},
  open: (_id: string, _routine: boolean) => {},
  lang: 'en' as Lang,
  long: (_day: number) => {},
}

const renderers: ListRenderers<Rows> = {
  day: ({ item }) => <DayRow {...item.data} two />,
  day1: ({ item }) => <DayRow {...item.data} two={false} />,
  event: ({ item }) => <EventRow {...item.data} />,
  item: ({ item }) => <ItemRow {...item.data} />,
}

function createSource() {
  return new ListDataSource<Rows>({
    isContentEqualByType: {
      day: (a, b) => a.data.sig === b.data.sig,
      day1: (a, b) => a.data.sig === b.data.sig,
      event: (a, b) => a.data.sig === b.data.sig,
      item: (a, b) => a.data.sig === b.data.sig,
    },
  })
}

function sourceName(f: Festival): string | undefined {
  return f.source !== undefined && f.source !== 'core' ? orgProfile(f.source)?.name : undefined
}

export interface BuildInput {
  model: MonthModel
  /** Only days in this range (inclusive); the whole month when omitted. */
  from?: number
  to?: number
  today: number
  selected: number
  lang: Lang
  primary: 'bs' | 'ad'
  agendaDays: ReadonlyMap<number, readonly AgendaItem[]>
  prefs: TimelinePrefs
  dark: boolean
  inert?: boolean
  /** Draw days before today faded. */
  fadePast?: boolean
}

/** Every row of the timeline for a month (or a slice of it), shaped by the Timeline preferences. */
export function buildRows(input: BuildInput): ListItem<Rows>[] {
  const { model, today, selected, lang, primary, agendaDays, prefs: p, dark } = input
  const inert = input.inert === true
  const from = Math.max(model.first, input.from ?? model.first)
  const to = Math.min(model.last, input.to ?? model.last)
  const theme = dark ? DARK : LIGHT
  const look: Look = {
    right: p.side === 'right', compact: p.density === 'compact', tile: p.tile, large: p.large, dark,
    key: `${p.side}${p.density}${p.tile}${p.large}${dark}`,
  }
  const out: ListItem<Rows>[] = []
  // Rows compare by what they draw, never by a data version: after a sync only the rows whose text
  // changed bind again, so the rest of the list stays still.
  const base = `${model.id}|${lang}|${look.key}|${p.other}${p.tithi}${p.paksha}`
  for (const c of model.cells) {
    if (!c.inMonth || c.day < from || c.day > to) continue
    const day = c.day
    const fs = c.events.filter(f => f.source && f.source !== 'core' ? p.orgs : p.festivals)
    const events = fs.map<Line>((f) => {
      const org = sourceName(f)
      const sub = [org ?? '', f.note ?? ''].filter((x) => x !== '').join(' · ')
      // Every icon and name wears the same calm colours; the day header carries the holiday tag.
      const color = theme.iconMuted
      return { f, text: lang === 'ne' ? f.ne : f.en, sub, color, icon: festivalIcon(f), holiday: f.holiday }
    })
    const its = p.items
      ? (agendaDays.get(day) ?? []).map<Item>((a) => ({
        id: a.id,
        text: a.timed ? `${formatTime(a.at, lang)} · ${a.title}` : a.title,
        routine: a.kind === 'routine',
        done: a.kind === 'routine' && isDone(a.id, day),
      }))
      : []
    const isToday = day === today
    const isSel = day === selected
    const past = input.fadePast === true && day < today
    if (p.busyOnly && !isToday && !isSel && events.length === 0 && its.length === 0) continue
    const wd = (((day + 4) % 7) + 7) % 7
    const bs = dayToBs(day)
    const other = !p.other ? '' : primary === 'bs' ? adLabel(day, lang) : bs !== null ? bsLabel(day, lang) : ''
    // Without the lunar month, which would push the tithi's own name out of the line.
    const sub = [
      p.tithi && p.paksha ? `${tr(c.tithi < 15 ? 'shukla' : 'krishna', lang)} ${tithiName(c.tithi, lang === 'ne')}`
        : p.tithi ? tithiName(c.tithi, lang === 'ne')
        : p.paksha ? tr(c.tithi < 15 ? 'shukla' : 'krishna', lang) : '',
    ].join('')
    const title = `${WEEKDAYS_SHORT[lang][wd]!} · ${primary === 'bs' ? bsLabel(day, lang, true) : adLabel(day, lang, true)}`
    const red = c.weekend || c.holiday
    out.push({
      type: sub === '' && other === '' ? 'day1' : 'day',
      key: String(day),
      data: {
        day,
        num: digits(c.num, lang),
        title,
        sub,
        other,
        red,
        holiday: c.holiday,
        worked: c.worked,
        today: isToday,
        selected: isSel,
        past,
        look,
        inert,
        sig: `${base}|${title}|${sub}|${other}|${red}|${c.holiday}|${c.worked}|${isToday}|${isSel}|${past}`,
      },
    })
    const rows = events.length + its.length
    events.forEach((e, i) => {
      const last = i === rows - 1
      out.push({ type: 'event', key: `${day}:e:${e.f?.source ?? 'local'}:${e.f?.id ?? e.f?.en}`, data: { day, f: e.f, text: e.text, sub: e.sub, icon: e.icon, color: e.color, holiday: e.holiday, last, past, look, inert, sig: `${base}|${e.f?.source ?? ''}|${e.text}|${e.sub}|${e.icon}|${e.color}|${e.holiday}|${last}|${past}` } })
    })
    its.forEach((it, i) => {
      const last = events.length + i === rows - 1
      out.push({ type: 'item', key: `${day}:${it.id}`, data: { day, id: it.id, text: it.text, routine: it.routine, done: it.done, last, past, look, inert, sig: `${base}|${it.text}|${it.done}|${last}|${past}` } })
    })
  }
  return out
}

/** A few real days drawn exactly as the Timeline draws them, for the settings page. */
export function TimelinePreview(input: BuildInput) {
  const rows = buildRows({ ...input, inert: true })
  return (
    <View>
      {rows.map((r) => {
        switch (r.type) {
          case 'day': return <DayRow key={r.key} {...r.data} two />
          case 'day1': return <DayRow key={r.key} {...r.data} two={false} />
          case 'event': return <EventRow key={r.key} {...r.data} />
          case 'item': return <ItemRow key={r.key} {...r.data} />
        }
      })}
    </View>
  )
}

/** Asks a list to scroll to a day; a new object asks again. */
export interface Landing {
  readonly day: number
  readonly n: number
}

export function Timeline({
  model, today, selected, land, lang, primary, agendaDays, dataKey, prefs, onPick, onOpen, onLong,
}: {
  model: MonthModel
  today: number
  selected: number
  land: Landing | null
  lang: Lang
  primary: 'bs' | 'ad'
  agendaDays: ReadonlyMap<number, readonly AgendaItem[]>
  /** Changes when reminders, routines or synced calendars change. */
  dataKey: string
  prefs: TimelinePrefs
  onPick: (day: number) => void
  onOpen: (id: string, routine: boolean) => void
  onLong?: (day: number) => void
}) {
  const t = useTheme()
  const { fadePast } = useSettings()
  actions.pick = onPick
  actions.open = onOpen
  actions.lang = lang
  actions.long = onLong ?? (() => {})

  const items = useMemo(
    () => buildRows({ model, today, selected, lang, primary, agendaDays, prefs, dark: t.dark, fadePast }),
    [model, today, selected, lang, primary, agendaDays, dataKey, prefs, t.dark, fadePast],
  )
  const [source] = useState(() => {
    const s = createSource()
    s.replaceData(items)
    return s
  })
  const firstSync = useRef(true)
  // Layout effect: rows change in the same frame as the header, not one frame later.
  useLayoutEffect(() => {
    if (firstSync.current) {
      firstSync.current = false
      return
    }
    source.replaceData(items)
  }, [source, items])

  // Land on the selected day (today when the screen opens, or a search result), else the 1st. Only
  // when the month changes: tapping a day selects it in place and never scrolls the list.
  const inMonth = (d: number) => d >= model.first && d <= model.last
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => (inMonth(selected) ? selected : inMonth(today) ? today : model.first), [model.id])
  // Tapping the Calendar tab again puts the list back where it opens: today at the top (or the 1st),
  // without changing the month or the selection. The list re-anchors only when the anchor changes,
  // so the alignment flips by a hair to ask again.
  const [asked, setAsked] = useState<{ id: string; day: number; n: number } | null>(null)
  const ask = (day: number) => setAsked((r) => ({ id: model.id, day, n: (r?.n ?? 0) + 1 }))
  useTabReselect('calendar', () => ask(inMonth(today) ? today : model.first))
  const landed = useRef(land)
  useLayoutEffect(() => {
    if (land === null || land === landed.current) return
    landed.current = land
    ask(land.day)
  }, [land])
  // Tied to its month, so turning the page never aims one frame at a day of the month before.
  const reset = asked?.id === model.id ? asked : null
  // The row itself, since a day is `day` or `day1` by its second line and "busy days only" may hide it
  // (then the next day shown). Settled once per month or request: a tap that hides that row never scrolls.
  const anchor = useMemo(() => {
    const day = reset?.day ?? opening
    const row = items.find((i) => (i.type === 'day' || i.type === 'day1') && i.data.day >= day) ?? items[0]
    return row === undefined ? undefined : { type: row.type, key: row.key, alignment: reset !== null && reset.n % 2 === 1 ? 0.000001 : 0 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.id, reset])
  return (
    <List
      dataSource={source}
      renderers={renderers}
      anchorItem={anchor}
      estimatedItemSize={prefs.density === 'compact' ? 40 : 52}
      layout={{ flex: 1 }}
      // No top padding: the list lands on a day below it, and the row before showed through the gap.
      contentPadding={{ bottom: 32 }}
      showsVerticalScrollIndicator={false}
    />
  )
}

// Fixed shapes. DayRow: up to 7 native views (4 for day1). EventRow: 6 (its festival icon, name and source). ItemRow: 2
// (the marker is the text's own leading glyph, not a separate view). No row has a fixed height, so larger text grows
// the row instead of clipping; every row is at least 44 pt tall to tap.

/** Width of the date tile and the indent that lines event rows up with the day's text. */
function metrics(look: Look) {
  const tile = look.large ? 52 : look.compact ? 36 : 44
  return { tile, indent: 12 + 10 + tile + 14 }
}

function DayRow({ day, num, title, sub, other, red, holiday, worked, today, selected, past, look, inert, two }: DayData & { two: boolean }) {
  const t = look.dark ? DARK : LIGHT
  const { tile } = metrics(look)
  const filled = today || look.tile
  return (
    <Pressable
      onPress={() => { if (!inert) actions.pick(day) }}
      onLongPress={() => { if (!inert) actions.long(day) }}
      pressScale={1}
      layout={{
        flexDirection: look.right ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, minHeight: 44,
        marginHorizontal: 12, marginTop: look.compact ? 4 : 10, paddingHorizontal: 10, paddingVertical: look.compact ? 4 : 8,
      }}
      style={{ background: today ? t.primarySoft : selected ? t.selected : undefined, cornerRadius: look.compact ? 12 : 16, opacity: past && !selected ? 0.45 : 1 }}
    >
      <View
        layout={{ minWidth: tile, minHeight: tile, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' }}
        style={{ background: today ? t.primary : filled ? t.groupedCard : undefined, cornerRadius: look.compact ? 10 : 12 }}
      >
        <T size={look.large ? 24 : look.compact ? 17 : 20} weight="bold" color={today ? t.onPrimary : red ? t.holiday : t.foreground} numberOfLines={1} iosRenderer="core-text">{num}</T>
      </View>
      <View layout={{ flex: 1, gap: 2 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={look.large ? 'headline' : 'body'} weight="semibold" color={red && !today ? t.holiday : t.foreground} numberOfLines={1} iosRenderer="core-text" layout={{ flexShrink: 1 }}>{title}</T>
          {holiday && <HolidayPill lang={actions.lang} />}
          {worked && <WorkingPill lang={actions.lang} />}
        </View>
        {two && (
          <View layout={{ flexDirection: 'row' }}>
            {sub !== '' && <T size={look.large ? 'body' : 'sm'} color={t.secondary} numberOfLines={1} iosRenderer="core-text" layout={{ flexShrink: 1 }}>{sub}</T>}
            {other !== '' && <T size={look.large ? 'body' : 'sm'} color={t.secondary} numberOfLines={1} iosRenderer="core-text" layout={{ flexShrink: 0 }}>{sub !== '' ? ` · ${other}` : other}</T>}
          </View>
        )}
      </View>
    </Pressable>
  )
}

function lineLayout(look: Look, last: boolean) {
  const { indent } = metrics(look)
  return {
    marginLeft: look.right ? 22 : indent,
    marginRight: look.right ? indent : 16,
    minHeight: 32,
    justifyContent: 'center' as const,
    paddingTop: look.compact ? 2 : 4,
    paddingBottom: last ? (look.compact ? 2 : 4) : 0,
  }
}

function EventRow({ day, f, text, sub, icon, color, last, past, look, inert }: Rows['event']) {
  const t = look.dark ? DARK : LIGHT
  const { scale, system } = useContext(TypeContext)
  // One line of the name, so the icon stays beside the first line however many follow.
  const line = Math.ceil((look.large ? 19 : 16) * 1.31 * scale * system)
  return (
    <Pressable onPress={() => {
      if (inert) return
      // A festival explains itself; anything else selects its day.
      if (f !== undefined && canExplain({ kind: 'festival', f })) explain({ kind: 'festival', f }, actions.lang)
      else actions.pick(day)
    }} pressScale={0.98}
      layout={{ ...lineLayout(look, last), paddingTop: look.compact ? 3 : 6, flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'flex-start', gap: 10 }} style={{ opacity: past ? 0.45 : 1 }}>
      <View layout={{ height: line, justifyContent: 'center' }}>
        <EventMark source={f?.source} icon={icon} size={look.large ? 22 : 20} color={color} />
      </View>
      <View layout={{ flex: 1 }}>
        <T size={look.large ? 'headline' : 'body'} weight="medium" color={t.foreground} numberOfLines={2}>{text}</T>
        {sub !== '' && <T size={look.large ? 'sm' : 'footnote'} color={t.secondary} numberOfLines={1}>{sub}</T>}
      </View>
    </Pressable>
  )
}

function ItemRow({ id, text, routine, done, last, past, look, inert }: Rows['item']) {
  const t = look.dark ? DARK : LIGHT
  return (
    <Pressable onPress={() => { if (!inert) actions.open(id, routine) }} pressScale={1} layout={lineLayout(look, last)} style={{ opacity: past ? 0.45 : 1 }}>
      <T size={look.large ? 'headline' : 'body'} color={done ? t.secondary : t.foreground}>{`${routine ? (done ? '☑' : '□') : '○'}  ${text}`}</T>
    </Pressable>
  )
}
