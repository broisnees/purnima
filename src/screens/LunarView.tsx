import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { List, ListDataSource, View, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { patroDate } from '../lib/tithiRepeat'
import { tithiName } from '../lib/astro'
import { TithiSchedule } from '../ui/TithiSchedule'
import { festivalIcon } from '../lib/festivalIcons'
import { formatTime } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import { dayToAd, dayToBs } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import {
  anomalySummary, buildLunarMonth, lunarCopy, lunarMonthLabel, pakshaSpanLabel, shortOtherDate,
  pakshaLabel, shortPrimaryDate, type LunarMilestone,
} from '../lib/lunar'
import type { Festival } from '../lib/festivals'
import type { MonthModel } from '../lib/month'
import type { AgendaItem } from '../state/agenda'
import { orgProfile } from '../state/sync'
import { useTabReselect } from '../state/tabs'
import { Icon, type IconName } from '../ui/Icon'
import { explain } from '../ui/ExplainSheet'
import { MoonGlobe } from 'app-moonglobe'
import { MoonGlyph } from '../ui/MoonGlyph'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { DARK, LIGHT, RADIUS, useTheme } from '../ui/theme'
import type { Landing } from './Timeline'

type FilterMode = 'all' | 'key'

interface Row {
  readonly dark: boolean
  readonly sig: string
}

type Rows = {
  hero: Row & {
    day: number
    isToday: boolean
    lang: Lang
    tithi: number
    step: number
    label: string
    num: string
    weekday: string
    monthLine: string
    otherLine: string
    title: string
    paksha: string
    primary: 'bs' | 'ad'
    observances: string
    riseLabel: string
    setLabel: string
    rise: string
    set: string
  }
  milestone: Row & {
    slot: LunarMilestone
    first: boolean
    last: boolean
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
  }
  detail: Row & {
    day: number
    id?: string
    routine?: boolean
    f?: Festival
    text: string
    icon: IconName
    holiday: boolean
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
}

const renderers: ListRenderers<Rows> = {
  hero: ({ item }) => <HeroRow {...item.data} />,
  milestone: ({ item }) => <MilestoneRow {...item.data} />,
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
      milestone: (a, b) => a.data.sig === b.data.sig,
      filter: (a, b) => a.data.sig === b.data.sig,
      paksha: (a, b) => a.data.sig === b.data.sig,
      day: (a, b) => a.data.sig === b.data.sig,
      detail: (a, b) => a.data.sig === b.data.sig,
      empty: (a, b) => a.data.sig === b.data.sig,
    },
  })
}

export function LunarView({
  model, today, selected, land, lang, primary, weekend, agendaDays, dataKey, onPick, onOpen, onLong, onMoon,
}: LunarViewProps) {
  const t = useTheme()
  const [filter, setFilter] = useState<FilterMode>('all')
  actions.pick = onPick
  actions.open = onOpen
  actions.setFilter = setFilter
  actions.long = onLong ?? (() => {})
  actions.moon = onMoon ?? (() => {})
  actions.explain = (tithi, note) => explain({ kind: 'tithi', tithi, note }, lang)
  actions.festival = (f) => explain({ kind: 'festival', f }, lang)

  const lunar = useMemo(
    () => buildLunarMonth(model, today, selected, lang, primary, weekend, agendaDays, dataKey),
    [model, today, selected, lang, primary, weekend, agendaDays, dataKey],
  )
  const items = useMemo(() => {
    const dark = t.dark
    const base = `${model.key}|${lang}|${primary}|${dark}`
    const out: ListItem<Rows>[] = []
    const f = lunar.focus
    const calendar = tr(primary === 'bs' ? 'bsShort' : 'adShort', lang)
    const dayLabel = f.isToday ? tr('today', lang) : lunarCopy('selected', lang)
    const bs = dayToBs(f.day)
    const ad = dayToAd(f.day)
    const num = digits(primary === 'bs' && bs !== null ? bs.d : ad.d, lang)
    const bsMonth = bs !== null ? `${BS_MONTHS[lang][bs.m - 1]} ${digits(bs.y, lang)}` : ''
    const adMonth = `${AD_MONTHS[lang][ad.m - 1]} ${digits(ad.y, lang)}`
    const monthLine = `${primary === 'bs' ? bsMonth : adMonth} ${calendar}`
    const otherLine = primary === 'bs' ? adLabel(f.day, lang, true) : bsLabel(f.day, lang, true)
    const weekday = weekdayName(f.day, lang)
    const printed = patroDate(f.day, lang)
    const paksha = `${printed.lunar} ${printed.paksha} · ${digits(f.step, lang)}/${digits(15, lang)}`
    const rise = formatTime(f.sunriseMs, lang)
    const set = formatTime(f.sunsetMs, lang)
    out.push({
      type: 'hero',
      key: 'hero',
      data: {
        day: f.day, tithi: f.tithi, step: f.step, label: dayLabel, num, weekday, monthLine, otherLine,
        title: tithiName(f.tithi, lang === 'ne'),
        observances: model.cells.find(c => c.day === f.day)?.events
          .filter(e => e.source === undefined || e.source === 'core')
          .map(e => lang === 'ne' ? e.ne : e.en).join(' / ') ?? '',
        paksha, primary, rise, set, dark, isToday: f.isToday, lang,
        riseLabel: tr('sunrise', lang), setLabel: tr('sunset', lang),
        sig: `${base}|${f.day}|${dayLabel}|${f.tithi}|${rise}|${set}`,
      },
    })

    lunar.milestones.forEach((slot, i) => {
      const first = i === 0
      const last = i === lunar.milestones.length - 1
      out.push({
        type: 'milestone',
        key: `m:${slot.day}`,
        data: {
          slot, first, last, dark,
          sig: `${base}|${slot.tithi}|${slot.date}|${slot.countdown}|${first}|${last}`,
        },
      })
    })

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
        const red = d.weekend || d.holiday
        const name = tithiName(d.tithi, lang === 'ne')
        const title = isToday ? `${name} · ${tr('today', lang)}` : name
        const sub = [shortOtherDate(day, primary, lang), anomalySummary(d, lang)].filter(Boolean).join(' · ')
        out.push({
          type: 'day',
          key: `d:${day}`,
          data: {
            day, num: digits(d.num, lang), wd: WEEKDAYS_SHORT[lang][d.weekdayIndex]!,
            tithi: d.tithi, highlight: d.badge !== 'normal', title, sub, red,
            today: isToday, selected: isSel, anomaly: d.anomaly !== 'none', dark,
            sig: `${base}|${d.tithi}|${isToday}|${isSel}|${red}|${sub}`,
          },
        })

        d.festivals.forEach((ev, i) => {
          const org = ev.source !== undefined && ev.source !== 'core' ? orgProfile(ev.source)?.name : undefined
          const name = lang === 'ne' ? ev.ne : ev.en
          const text = [name, ev.holiday ? tr('holiday', lang) : '', org, ev.note].filter(Boolean).join(' · ')
          const icon = festivalIcon(ev)
          const last = i === d.festivals.length - 1 && d.agenda.length === 0
          out.push({
            type: 'detail',
            key: `e:${day}:${ev.source ?? 'local'}:${ev.id ?? i}`,
            data: {
              day, f: ev, text, icon, holiday: ev.holiday, last, dark,
              sig: `${base}|${text}|${icon}|${ev.holiday}|${last}`,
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
              holiday: false, last, dark, sig: `${base}|${text}|${last}`,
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
      contentPadding={{ top: 4, bottom: 32 }}
      showsVerticalScrollIndicator={false}
    />
  )
}

function HeroRow({ day, tithi, step, label, num, weekday, monthLine, otherLine, title, paksha, primary, observances, riseLabel, setLabel, rise, set, dark, isToday, lang }: Rows['hero']) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ marginHorizontal: 16, marginTop: 10, padding: 6, gap: 6 }} style={{ cornerRadius: RADIUS.group + 6, background: t.groupedCard }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 }}>
        <T size={52} weight="bold" color={t.foreground} iosRenderer="label">{num}</T>
        <View layout={{ flex: 1, gap: 2 }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {/* Only today gets a badge; a picked day reads as itself, and the Today button brings me back. */}
            {isToday && (
              <View layout={{ paddingHorizontal: 8, minHeight: 20, justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 10 }}>
                <T size="caption" weight="bold" color={t.primaryText} iosRenderer="label">{label}</T>
              </View>
            )}
            <T size="headline" weight="bold" color={t.foreground} numberOfLines={1} layout={{ flexShrink: 1 }} iosRenderer="label">{weekday}</T>
          </View>
          <T size="sm" weight="medium" color={t.foreground} iosRenderer="label">{monthLine}</T>
          <T size="footnote" color={t.secondary} iosRenderer="label">{otherLine}</T>
        </View>
      </View>
      <View layout={{ padding: 16, gap: 14 }} style={{ cornerRadius: RADIUS.group, background: t.card }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {/* The words explain the tithi; the moon beside them (not inside) spins and opens the moon page. */}
          <View layout={{ flex: 1, gap: 4 }}>
            {/* Only the tithi name opens its explainer. */}
            <Pressable onPress={() => actions.explain(tithi, paksha, day)} haptic="selection" pressScale={0.96} layout={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
              <T size={24} weight="bold" color={t.foreground} iosRenderer="label">{title}</T>
            </Pressable>
            <T size="sm" weight="medium" color={t.secondary} iosRenderer="label">{paksha}</T>
            <View layout={{ flexDirection: 'row', gap: 3, marginTop: 6 }}>
              {Array.from({ length: 15 }, (_, i) => (
                <View key={i} layout={{ flex: 1, height: 4 }} style={{ background: i < step ? t.foreground : t.selected, cornerRadius: 2 }} />
              ))}
            </View>
          </View>
          <MoonGlobe tithi={tithi} onTap={() => actions.moon(tithi)} layout={{ width: 96, height: 96 }} />
        </View>
        {observances !== '' && <T size="sm" weight="semibold" color={t.primaryText}>{observances}</T>}
        <TithiSchedule day={day} primary={primary} lang={lang} bare />
        <View layout={{ flexDirection: 'row', gap: 12 }}>
          <SunTime label={riseLabel} time={rise} rise dark={dark} />
          <SunTime label={setLabel} time={set} rise={false} dark={dark} />
        </View>
      </View>
      {/* Today's weather where I am, inside the same frame (radius 24 inside the 30 frame, 6 apart). */}
      
    </View>
  )
}

function SunTime({ label, time, rise, dark }: { label: string; time: string; rise: boolean; dark: boolean }) {
  const t = dark ? DARK : LIGHT
  return (
    <View layout={{ flex: 1, gap: 2 }}>
      <View layout={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Icon name={rise ? 'sunrise' : 'sun'} size={16} color={t.iconMuted} />
        <T size="footnote" weight="medium" color={t.secondary} layout={{ flex: 1 }} iosRenderer="label">{label}</T>
      </View>
      <T size="body" weight="semibold" color={t.foreground} iosRenderer="label">{time}</T>
    </View>
  )
}

function MilestoneRow({ slot, first, last, dark }: Rows['milestone']) {
  const t = dark ? DARK : LIGHT
  const next = slot.countdown !== undefined
  return (
    <Pressable
      onPress={() => actions.pick(slot.day)}
      haptic="selection"
      pressScale={0.985}
      layout={{
        marginHorizontal: 16, marginTop: first ? 12 : 0, paddingHorizontal: 14, paddingVertical: 9,
        flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 46,
      }}
      style={{
        background: t.groupedCard,
        cornerRadius: first || last ? RADIUS.card : 0,
        maskedCorners: first && last ? undefined : first ? ['topLeft', 'topRight'] : ['bottomLeft', 'bottomRight'],
      }}
    >
      <MoonGlyph tithi={slot.tithi} size={22} dark={dark} />
      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8, rowGap: 2 }}>
        <T size={15} weight={next ? 'bold' : 'semibold'} color={t.foreground} iosRenderer="label" layout={{ maxWidth: '100%' }}>
          {slot.name}
        </T>
        {/* The next one stays on the same card; only its countdown carries the accent. */}
        <View layout={{ alignItems: 'flex-end', gap: 1 }}>
          <T size="footnote" weight="medium" color={t.secondary} textAlign="end" iosRenderer="label">{slot.date}</T>
          {next && <T size="caption" weight="bold" color={t.primaryText} textAlign="end" iosRenderer="label">{slot.countdown}</T>}
        </View>
      </View>
    </Pressable>
  )
}

function FilterRow({ mode, allLabel, keyLabel, dark }: Rows['filter']) {
  const t = dark ? DARK : LIGHT
  return (
    <View
      layout={{ flexDirection: 'row', padding: 4, marginHorizontal: 16, marginTop: 16 }}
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
    <View layout={{ marginHorizontal: 20, marginTop: 22, marginBottom: 4, gap: 5 }}>
      <T size="headline" weight="bold" color={t.foreground} iosRenderer="label">{title}</T>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 10, rowGap: 3 }}>
        <T size="footnote" weight="medium" color={t.secondary} iosRenderer="label" layout={{ maxWidth: '100%' }}>{month}</T>
        <T size="footnote" weight="medium" color={t.secondary} iosRenderer="label" layout={{ maxWidth: '100%' }}>{span}</T>
      </View>
      <View layout={{ height: 1, marginTop: 6 }} style={{ background: t.border }} />
    </View>
  )
}

function DayRow({ day, num, wd, tithi, highlight, title, sub, red, today, selected, anomaly, dark }: Rows['day']) {
  const t = dark ? DARK : LIGHT
  const accent = today || highlight
  const holiday = today && !dark ? t.danger : t.holiday
  const secondary = t.secondary
  const warning = t.warning
  return (
    <Pressable
      onPress={() => actions.pick(day)}
      onLongPress={() => actions.long(day)}
      haptic="selection"
      pressScale={0.985}
      layout={{
        flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12, marginTop: 3,
        paddingHorizontal: 8, paddingVertical: 9, minHeight: 62,
      }}
      style={{ background: today ? t.primarySoft : selected ? t.groupedCard : undefined, cornerRadius: 16 }}
    >
      <View layout={{ minWidth: 44, maxWidth: '25%', gap: 1 }}>
        <T size={19} weight="bold" color={red ? holiday : today ? t.primaryText : t.foreground} textAlign="center" iosRenderer="label">{num}</T>
        <T size="caption" weight="semibold" color={red ? holiday : secondary} textAlign="center" iosRenderer="label">{wd}</T>
      </View>
      <MoonGlyph tithi={tithi} size={26} dark={dark} />
      <View layout={{ flex: 1, gap: 3 }}>
        <T weight={accent ? 'bold' : 'semibold'} color={accent ? t.primaryText : t.foreground} iosRenderer="label">{title}</T>
        <T size="footnote" color={anomaly ? warning : secondary} iosRenderer="label">{sub}</T>
      </View>
    </Pressable>
  )
}

function DetailRow({ day, id, routine, f, text, icon, holiday, last, dark }: Rows['detail']) {
  const t = dark ? DARK : LIGHT
  return (
    <Pressable
      onPress={() => f !== undefined ? actions.festival(f) : id === undefined ? actions.pick(day) : actions.open(id, routine === true)}
      haptic="selection"
      pressScale={0.99}
      layout={{
        marginLeft: 80, marginRight: 20, minHeight: 44, paddingTop: 5, paddingBottom: last ? 10 : 5,
        flexDirection: 'row', alignItems: 'center', gap: 12,
      }}
    >
      <Icon name={icon} size={18} color={holiday ? t.holiday : t.primaryText} />
      <T size="sm" weight="medium" color={holiday ? t.holiday : t.foreground} layout={{ flex: 1 }} iosRenderer="label">{text}</T>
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
