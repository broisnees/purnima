import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { List, ListDataSource, View, type ListItem, type ListRenderers, type ViewRef } from 'nitro-ui-renderer'
import { patroDate } from '../lib/tithiRepeat'
import { panchang, tithiName } from '../lib/astro'
import { TithiSchedule } from '../ui/TithiSchedule'
import { festivalIcon } from '../lib/festivalIcons'
import { formatTime } from '../lib/format'
import { WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import {
  anomalySummary, buildLunarMonth, lunarCopy, lunarMonthLabel, pakshaSpanLabel, shortOtherDate,
  pakshaLabel, type LunarMilestone,
} from '../lib/lunar'
import { tithiOverride } from '../lib/remote'
import type { Festival } from '../lib/festivals'
import type { MonthModel } from '../lib/month'
import type { AgendaItem } from '../state/agenda'
import { orgProfile } from '../state/sync'
import { useTabReselect } from '../state/tabs'
import { Icon, type IconName } from '../ui/Icon'
import { EventMark } from '../ui/EventMark'
import { explain } from '../ui/ExplainSheet'
import { MoonGlobe } from 'app-moonglobe'
import { MoonGlyph } from '../ui/MoonGlyph'
import { SPRING } from '../ui/motion'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { DARK, LIGHT, RADIUS, useTheme, type Theme } from '../ui/theme'
import type { Landing } from './Timeline'

type FilterMode = 'all' | 'key'

interface Row {
  readonly dark: boolean
  readonly sig: string
}

type Rows = {
  hero: Row & {
    day: number
    lang: Lang
    tithi: number
    step: number
    today: boolean
    label: string
    date: string
    other: string
    title: string
    paksha: string
    primary: 'bs' | 'ad'
    observances: string
    riseLabel: string
    setLabel: string
    rise: string
    set: string
  }
  keys: Row & {
    title: string
    slots: readonly LunarMilestone[]
  }
  filter: Row & {
    mode: FilterMode
    allLabel: string
    keyLabel: string
  }
  paksha: Row & {
    title: string
    month: string
    span: string
  }
  day: Row & {
    day: number
    num: string
    wd: string
    tithi: number
    highlight: boolean
    title: string
    sub: string
    red: boolean
    today: boolean
    selected: boolean
    anomaly: boolean
    /** Nothing follows on this day, so the row closes its own card. */
    alone: boolean
  }
  detail: Row & {
    day: number
    id?: string
    routine?: boolean
    f?: Festival
    text: string
    /** Holiday tag, organisation and note, on their own line. */
    sub?: string
    icon: IconName
    holiday: boolean
    today: boolean
    selected: boolean
    last: boolean
  }
  empty: Row & { text: string }
}

export interface LunarViewProps {
  model: MonthModel
  today: number
  selected: number
  land: Landing | null
  lang: Lang
  primary: 'bs' | 'ad'
  weekend: number
  agendaDays: ReadonlyMap<number, readonly AgendaItem[]>
  /** Changes when reminders, routines or synced calendars change. */
  dataKey: string
  onPick: (day: number) => void
  /** Selects a day that may lie outside this month. */
  onJump: (day: number) => void
  onOpen: (id: string, routine: boolean) => void
  onLong?: (day: number) => void
  onMoon?: (tithi: number) => void
}

/** Row callbacks for recycled List cells, refreshed by the mounted view. */
const actions = {
  pick: (_day: number) => {},
  /** Selects a day and scrolls up to the card that shows it. */
  show: (_day: number) => {},
  open: (_id: string, _routine: boolean) => {},
  setFilter: (_mode: FilterMode) => {},
  explain: (_tithi: number, _note: string, _day: number) => {},
  festival: (_f: Festival) => {},
  long: (_day: number) => {},
  moon: (_tithi: number) => {},
  /** Opens the day of a tithi in the hero's fortnight. */
  tithi: (_from: number, _tithi: number) => {},
}

const renderers: ListRenderers<Rows> = {
  hero: ({ item }) => <HeroRow {...item.data} />,
  keys: ({ item }) => <KeyDatesRow {...item.data} />,
  filter: ({ item }) => <FilterRow {...item.data} />,
  paksha: ({ item }) => <PakshaRow {...item.data} />,
  day: ({ item }) => <DayRow {...item.data} />,
  detail: ({ item }) => <DetailRow {...item.data} />,
  empty: ({ item }) => <EmptyRow {...item.data} />,
}

function createSource() {
  return new ListDataSource<Rows>({
    isContentEqualByType: {
      hero: (a, b) => a.data.sig === b.data.sig,
      keys: (a, b) => a.data.sig === b.data.sig,
      filter: (a, b) => a.data.sig === b.data.sig,
      paksha: (a, b) => a.data.sig === b.data.sig,
      day: (a, b) => a.data.sig === b.data.sig,
      detail: (a, b) => a.data.sig === b.data.sig,
      empty: (a, b) => a.data.sig === b.data.sig,
    },
  })
}

export function LunarView({
  model, today, selected, land, lang, primary, weekend, agendaDays, dataKey, onPick, onJump, onOpen, onLong, onMoon,
}: LunarViewProps) {
  const t = useTheme()
  const [filter, setFilter] = useState<FilterMode>('all')
  actions.pick = onPick
  actions.open = onOpen
  actions.setFilter = setFilter
  actions.long = onLong ?? (() => {})
  actions.moon = onMoon ?? (() => {})
  actions.tithi = (from, tithi) => onJump(dayOfTithi(from, tithi))
  actions.explain = (tithi, note) => explain({ kind: 'tithi', tithi, note }, lang)
  actions.festival = (f) => explain({ kind: 'festival', f }, lang)

  const lunar = useMemo(
    () => buildLunarMonth(model, today, selected, lang, primary, weekend, agendaDays, dataKey),
    [model, today, selected, lang, primary, weekend, agendaDays, dataKey],
  )
  const items = useMemo(() => {
    const dark = t.dark
    // The month, not its data version: after a sync only rows whose content changed bind again.
    const base = `${model.id}|${lang}|${primary}|${dark}`
    const out: ListItem<Rows>[] = []
    const f = lunar.focus
    const calendar = tr(primary === 'bs' ? 'bsShort' : 'adShort', lang)
    const label = f.isToday ? `${tr('today', lang)} · ${weekdayName(f.day, lang)}` : weekdayName(f.day, lang)
    const date = primary === 'bs' ? bsLabel(f.day, lang, true) : adLabel(f.day, lang, true)
    const other = primary === 'bs' ? adLabel(f.day, lang, true) : bsLabel(f.day, lang, true)
    const printed = patroDate(f.day, lang)
    const paksha = `${printed.lunar} ${printed.paksha} · ${digits(f.step, lang)}/${digits(15, lang)}`
    const rise = formatTime(f.sunriseMs, lang)
    const set = formatTime(f.sunsetMs, lang)
    const observances = model.cells.find(c => c.day === f.day)?.events
      .filter(e => e.source === undefined || e.source === 'core')
      .map(e => lang === 'ne' ? e.ne : e.en).join(' / ') ?? ''
    out.push({
      type: 'hero',
      key: 'hero',
      data: {
        day: f.day, tithi: f.tithi, step: f.step, today: f.isToday, label, date, other,
        title: tithiName(f.tithi, lang === 'ne'),
        observances, paksha, primary, rise, set, dark, lang,
        riseLabel: tr('sunrise', lang), setLabel: tr('sunset', lang),
        sig: `${base}|${f.day}|${label}|${f.tithi}|${date}|${other}|${paksha}|${observances}|${rise}|${set}`,
      },
    })

    if (lunar.milestones.length > 0) {
      const title = lunarCopy('keyDates', lang)
      out.push({
        type: 'keys',
        key: 'keys',
        data: { title, slots: lunar.milestones, dark, sig: `${base}|${lunar.milestones.map((m) => `${m.tithi}:${m.date}:${m.countdown ?? ''}`).join('|')}` },
      })
    }

    const allLabel = lunarCopy('allDays', lang)
    const keyLabel = lunarCopy('keyDays', lang)
    out.push({
      type: 'filter',
      key: 'filter',
      data: {
        mode: filter,
        allLabel,
        keyLabel,
        dark: t.dark,
        sig: `${base}|${filter}|${allLabel}|${keyLabel}`,
      },
    })

    for (const g of lunar.groups) {
      const visible = filter === 'all' ? g.days : g.days.filter((d) => d.isKey)
      if (visible.length === 0) continue

      const title = `${pakshaLabel(g.shukla, lang)} · ${lunarCopy(g.shukla ? 'waxing' : 'waning', lang)}`
      const month = lunarMonthLabel(g.lunarMonth, g.adhik, lang)
      const span = `${pakshaSpanLabel(g.firstDay, g.lastDay, primary, lang)} ${calendar}`
      out.push({
        type: 'paksha',
        key: `p:${g.key}`,
        data: { title, month, span, dark, sig: `${base}|${title}|${month}|${span}` },
      })

      for (const d of visible) {
        const day = d.day
        const isToday = day === today
        const isSel = day === selected
        const alone = d.festivals.length === 0 && d.agenda.length === 0
        const red = d.weekend || d.holiday
        const name = tithiName(d.tithi, lang === 'ne')
        const title = isToday ? `${name} · ${tr('today', lang)}` : name
        const sub = [shortOtherDate(day, primary, lang), d.worked ? tr('workingDay', lang) : '', anomalySummary(d, lang)].filter(Boolean).join(' · ')
        out.push({
          type: 'day',
          key: `d:${day}`,
          data: {
            day, num: digits(d.num, lang), wd: WEEKDAYS_SHORT[lang][d.weekdayIndex]!,
            tithi: d.tithi, highlight: d.badge !== 'normal', title, sub, red,
            today: isToday, selected: isSel, anomaly: d.anomaly !== 'none', alone, dark,
            sig: `${base}|${d.num}|${d.tithi}|${d.badge}|${isToday}|${isSel}|${red}|${alone}|${sub}`,
          },
        })

        d.festivals.forEach((ev, i) => {
          const org = ev.source !== undefined && ev.source !== 'core' ? orgProfile(ev.source)?.name : undefined
          const name = lang === 'ne' ? ev.ne : ev.en
          const sub = [ev.holiday ? tr('holiday', lang) : '', org, ev.note].filter(Boolean).join(' · ')
          const icon = festivalIcon(ev)
          const last = i === d.festivals.length - 1 && d.agenda.length === 0
          out.push({
            type: 'detail',
            key: `e:${day}:${ev.source ?? 'local'}:${ev.id ?? i}`,
            data: {
              day, f: ev, text: name, sub, icon, holiday: ev.holiday, today: isToday, selected: isSel, last, dark,
              sig: `${base}|${ev.source ?? ''}|${name}|${sub}|${icon}|${ev.holiday}|${isToday}|${isSel}|${last}`,
            },
          })
        })

        d.agenda.forEach((ag, i) => {
          const text = ag.timed ? `${formatTime(ag.at, lang)} · ${ag.title}` : ag.title
          const routine = ag.kind === 'routine'
          const last = i === d.agenda.length - 1
          out.push({
            type: 'detail',
            key: `i:${day}:${ag.kind}:${ag.id}`,
            data: {
              day, id: ag.id, text, routine, icon: routine ? 'circle-check' : 'bell',
              holiday: false, today: isToday, selected: isSel, last, dark, sig: `${base}|${text}|${isToday}|${isSel}|${last}`,
            },
          })
        })
      }
    }

    if (filter === 'key' && lunar.keyCount === 0) {
      const emptyText = lunarCopy('noKeyDays', lang)
      out.push({
        type: 'empty',
        key: 'empty',
        data: { text: emptyText, dark: t.dark, sig: `${base}|${emptyText}` },
      })
    }

    return out
  }, [model.key, lunar, today, selected, lang, primary, filter, t.dark])

  const [source] = useState(() => {
    const s = createSource()
    s.replaceData(items)
    return s
  })
  const firstSync = useRef(true)
  useLayoutEffect(() => {
    if (firstSync.current) {
      firstSync.current = false
      return
    }
    source.replaceData(items)
  }, [source, items])

  // Another month, a jump, Today or a second tap on the tab opens at the top, where the hero shows the
  // day. The hero is always the same row, so the alignment flips by a hair to ask again.
  const [taps, setTaps] = useState(0)
  useTabReselect('calendar', () => setTaps((n) => n + 1))
  actions.show = (day) => {
    onPick(day)
    setTaps((n) => n + 1)
  }
  const seen = useRef({ id: model.id, land, n: 0 })
  if (seen.current.id !== model.id || seen.current.land !== land) seen.current = { id: model.id, land, n: seen.current.n + 1 }

  return (
    <List
      anchorItem={{ type: 'hero', key: 'hero', alignment: (seen.current.n + taps) % 2 === 1 ? 0.000001 : 0 }}
      dataSource={source}
      renderers={renderers}
      estimatedItemSize={64}
      layout={{ flex: 1 }}
      contentPadding={{ bottom: 32 }}
      showsVerticalScrollIndicator={false}
    />
  )
}

function HeroRow({ day, tithi, step, today, label, date, other, title, paksha, primary, observances, riseLabel, setLabel, rise, set, dark, lang }: Rows['hero']) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ marginHorizontal: 16, marginTop: 10, padding: 16, gap: 12 }} style={{ cornerRadius: RADIUS.group, background: t.groupedCard }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View layout={{ flex: 1 }}>
          <T size="footnote" weight="semibold" color={today ? t.primaryText : t.secondary} iosRenderer="label">{label}</T>
          {/* Only the tithi name opens its explainer. */}
          <Pressable onPress={() => actions.explain(tithi, paksha, day)} haptic="selection" pressScale={0.96} layout={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }}>
            <T size={24} weight="bold" color={t.foreground} iosRenderer="label">{title}</T>
          </Pressable>
          <T size="sm" weight="medium" color={t.secondary} iosRenderer="label">{paksha}</T>
          <T size="sm" weight="semibold" color={t.foreground} layout={{ marginTop: 6 }} iosRenderer="label">{date}</T>
          <T size="footnote" color={t.secondary} iosRenderer="label">{other}</T>
        </View>
        {/* The moon turns under a finger and opens its own page on a tap. */}
        <MoonGlobe tithi={tithi} onTap={() => actions.moon(tithi)} layout={{ width: 108, height: 108 }} />
      </View>
      <Fortnight day={day} shukla={tithi < 15} step={step} dark={dark} />
      {observances !== '' && <T size="sm" weight="semibold" color={t.primaryText}>{observances}</T>}
      <TithiSchedule day={day} primary={primary} lang={lang} bare />
      <View layout={{ flexDirection: 'row', gap: 12, paddingTop: 12 }}>
        <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1 }} style={{ background: t.separator }} />
        <SunTime label={riseLabel} time={rise} rise dark={dark} />
        <SunTime label={setLabel} time={set} rise={false} dark={dark} />
      </View>
    </View>
  )
}

/**
 * The day a tithi falls on, walking from `from` inside the same fortnight. A tithi that no sunrise
 * touches has no day of its own, so the walk stops on the day after it.
 */
function dayOfTithi(from: number, tithi: number): number {
  const at = (d: number) => tithiOverride(d) ?? panchang(d).tithi
  const start = at(from)
  if (start === tithi) return from
  const dir = tithi > start ? 1 : -1
  for (let d = from + dir; Math.abs(d - from) <= 17; d += dir) {
    const x = at(d)
    if (x === tithi || (dir > 0 ? x > tithi || x < start : x < tithi || x > start)) return d
  }
  return from
}

/** The fifteen moons of the fortnight, the day's own one larger with a mark under it. A tap goes to that tithi's day. */
function Fortnight({ day, shukla, step, dark }: { day: number; shukla: boolean; step: number; dark: boolean }) {
  const t = dark ? DARK : LIGHT
  const current = useRef<ViewRef>(null)
  // The chosen moon springs up to size; the first draw is still.
  const seen = useRef(day)
  useLayoutEffect(() => {
    const v = current.current
    if (v === null || seen.current === day) return
    seen.current = day
    v.setScale(0.6, 0.6, 1)
    v.animateSpring(SPRING.bouncy[0], SPRING.bouncy[1], () => v.setScale(1, 1, 1)).startAnimation()
  }, [day])
  return (
    <View layout={{ flexDirection: 'row', marginHorizontal: -4 }}>
      {Array.from({ length: 15 }, (_, i) => {
        const on = i + 1 === step
        const tithi = shukla ? i : i + 15
        return (
          <Pressable key={i} onPress={() => { if (!on) actions.tithi(day, tithi) }} haptic="selection" pressScale={0.8}
            layout={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View ref={on ? current : undefined}>
              <MoonGlyph tithi={tithi} size={on ? 22 : 14} dark={dark} />
            </View>
            {on && <View layout={{ position: 'absolute', bottom: 1, width: 6, height: 6 }} style={{ background: t.primary, cornerRadius: 3 }} />}
          </Pressable>
        )
      })}
    </View>
  )
}

function SunTime({ label, time, rise, dark }: { label: string; time: string; rise: boolean; dark: boolean }) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Icon name={rise ? 'sunrise' : 'sunset'} size={22} color={t.iconMuted} />
      <View layout={{ flex: 1 }}>
        <T size="caption" color={t.secondary} iosRenderer="label">{label}</T>
        <T size="sm" weight="semibold" color={t.foreground} iosRenderer="label">{time}</T>
      </View>
    </View>
  )
}

/** Purnima, Aunsi and the Ekadashis, two to a row. A tap selects the day. */
function KeyDatesRow({ title, slots, dark }: Rows['keys']) {
  const t = dark ? DARK : LIGHT
  const pairs = Array.from({ length: Math.ceil(slots.length / 2) }, (_, i) => slots.slice(i * 2, i * 2 + 2))
  return (
    <View layout={{ marginHorizontal: 16, marginTop: 20, gap: 8 }}>
      <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 4 }} iosRenderer="label">{title}</T>
      {pairs.map((pair) => (
        <View key={pair[0]!.day} layout={{ flexDirection: 'row', gap: 8 }}>
          {pair.map((slot) => (
            <Pressable
              key={slot.day}
              onPress={() => actions.show(slot.day)}
              haptic="selection"
              pressScale={0.97}
              layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: 84 }}
              style={{ background: slot.countdown !== undefined ? t.primarySoft : t.groupedCard, cornerRadius: RADIUS.card }}
            >
              <MoonGlyph tithi={slot.tithi} size={MOON} dark={dark} sphere />
              <View layout={{ flex: 1, gap: 1 }}>
                <T size="sm" weight="semibold" color={t.foreground} iosRenderer="label">{slot.name}</T>
                <T size="footnote" color={t.secondary} iosRenderer="label">{slot.date}</T>
                {/* Only the next one counts down. */}
                {slot.countdown !== undefined && <T size="footnote" weight="semibold" color={t.primaryText} iosRenderer="label">{slot.countdown}</T>}
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  )
}

function FilterRow({ mode, allLabel, keyLabel, dark }: Rows['filter']) {
  const t = dark ? DARK : LIGHT
  return (
    <View
      layout={{ flexDirection: 'row', padding: 4, marginHorizontal: 16, marginTop: 20 }}
      style={{ background: t.groupedCard, cornerRadius: 24 }}
    >
      {(['all', 'key'] as const).map((value) => (
        <Pressable
          key={value}
          onPress={() => actions.setFilter(value)}
          haptic="selection"
          layout={{ flex: 1, minHeight: 40, paddingVertical: 6, paddingHorizontal: 8, justifyContent: 'center' }}
          style={{ background: value === mode ? (dark ? '#55565a' : '#ffffff') : undefined, cornerRadius: 20 }}
        >
          <T size="sm" weight={value === mode ? 'bold' : 'medium'} textAlign="center" color={value === mode ? t.foreground : t.secondary} iosRenderer="label">
            {value === 'all' ? allLabel : keyLabel}
          </T>
        </Pressable>
      ))}
    </View>
  )
}

function PakshaRow({ title, month, span, dark }: Rows['paksha']) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ marginHorizontal: 20, marginTop: 22, marginBottom: 2, gap: 3 }}>
      <T size="headline" weight="bold" color={t.foreground} iosRenderer="label">{title}</T>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 10, rowGap: 3 }}>
        <T size="footnote" weight="medium" color={t.secondary} iosRenderer="label" layout={{ maxWidth: '100%' }}>{month}</T>
        <T size="footnote" weight="medium" color={t.secondary} iosRenderer="label" layout={{ maxWidth: '100%' }}>{span}</T>
      </View>
    </View>
  )
}

/** A day and its events share one card: the day row is its top, the last event its bottom. */
function dayCard(t: Theme, today: boolean, selected: boolean): string {
  return today ? t.primarySoft : selected ? t.selected : t.groupedCard
}

function DayRow({ day, num, wd, tithi, highlight, title, sub, red, today, selected, anomaly, alone, dark }: Rows['day']) {
  const t = dark ? DARK : LIGHT
  const accent = today || highlight
  const holiday = today && !dark ? t.danger : t.holiday
  return (
    <Pressable
      onPress={() => actions.pick(day)}
      onLongPress={() => actions.long(day)}
      haptic="selection"
      pressScale={alone ? 0.985 : 1}
      layout={{
        flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 8,
        paddingLeft: 10, paddingRight: 14, paddingVertical: 10, minHeight: 68,
      }}
      style={{ background: dayCard(t, today, selected), cornerRadius: RADIUS.card, maskedCorners: alone ? undefined : ['topLeft', 'topRight'] }}
    >
      <View layout={{ minWidth: 44, maxWidth: '25%' }}>
        <T size={21} weight="bold" color={red ? holiday : today ? t.primaryText : t.foreground} textAlign="center" iosRenderer="label">{num}</T>
        <T size="caption" weight="semibold" color={red ? holiday : t.secondary} textAlign="center" iosRenderer="label">{wd}</T>
      </View>
      <MoonGlyph tithi={tithi} size={MOON} dark={dark} sphere />
      <View layout={{ flex: 1, gap: 2 }}>
        <T weight={accent ? 'bold' : 'semibold'} color={accent ? t.primaryText : t.foreground} iosRenderer="label">{title}</T>
        <T size="footnote" color={anomaly ? t.warning : t.secondary} iosRenderer="label">{sub}</T>
      </View>
    </Pressable>
  )
}

/** The moon in a day row; an event's icon is centred under it. */
const MOON = 38

function DetailRow({ day, id, routine, f, text, sub, icon, holiday, today, selected, last, dark }: Rows['detail']) {
  const t = dark ? DARK : LIGHT
  return (
    <Pressable
      onPress={() => f !== undefined ? actions.festival(f) : id === undefined ? actions.pick(day) : actions.open(id, routine === true)}
      haptic="selection"
      pressScale={1}
      layout={{
        marginHorizontal: 16, paddingLeft: 66, paddingRight: 14, minHeight: last ? 50 : 44, paddingTop: 4, paddingBottom: last ? 10 : 4,
        flexDirection: 'row', alignItems: 'center', gap: 12,
      }}
      style={{ background: dayCard(t, today, selected), cornerRadius: last ? RADIUS.card : 0, maskedCorners: ['bottomLeft', 'bottomRight'] }}
    >
      <View layout={{ width: MOON, alignItems: 'center' }}>
        <EventMark source={f?.source} icon={icon} size={22} color={holiday ? t.holiday : t.primaryText} />
      </View>
      <View layout={{ flex: 1 }}>
        <T size="sm" weight="medium" color={holiday ? t.holiday : t.foreground} iosRenderer="label">{text}</T>
        {sub !== undefined && sub !== '' && <T size="caption" color={t.secondary} numberOfLines={1} iosRenderer="label">{sub}</T>}
      </View>
    </Pressable>
  )
}

function EmptyRow({ text, dark }: Rows['empty']) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ paddingHorizontal: 24, paddingVertical: 32 }}>
      <T size="sm" color={t.secondary} textAlign="center" iosRenderer="label">{text}</T>
    </View>
  )
}
