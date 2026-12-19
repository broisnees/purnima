/**
 * Search the calendar and my own things: tithis ("shukla ekadashi", "poush purnima", "next aunsi",
 * "ekadashi saturday"), festivals, holidays ("holidays in magh"), dates in BS or AD, relative days
 * ("in 100 days") and my reminders and notes. Chips narrow it to one kind. A calendar result opens
 * the month on that day; a reminder or note opens it.
 */

import { useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import { List, ListDataSource, TextInput, View, type ListItem, type ListRenderers, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { tithiName } from '../lib/astro'
import { dateToDay, dayToAd, todayDay } from '../lib/bs'
import { adLabel, bsLabel, weekdayName } from '../lib/format'
import { relativeDays, tr, type Lang, type StringKey } from '../lib/i18n'
import { allReminders } from '../state/reminders'
import { allNotes } from '../state/notes'
import { once } from '../lib/once'
import { timed } from '../lib/perf'
import { NO_RESULTS, isIndexed, search, searchScope, yearIndex, type Hit } from '../lib/search'
import { panchang } from '../lib/astro'
import { requestJump } from '../state/jump'
import { useSettings } from '../state/settings'
import { orgProfile } from '../state/sync'
import { eventTone } from '../ui/CalendarBits'
import { Chip, Empty, Header, IconButton, KeyboardDismissLayer, Page } from '../ui/components'
import { Icon, iconOr, type IconName } from '../ui/Icon'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { DARK, LIGHT, useTheme } from '../ui/theme'
import type { RootNav } from './routes'

type Rows = {
  header: { readonly title: string; readonly dark: boolean }
  result: {
    readonly day: number
    /** Opens this instead of the day: `r:<id>` a reminder, `n:<id>` a note. */
    readonly open?: string
    /** "In 5 days", "Today": how far the day is. */
    readonly rel: string
    readonly icon: IconName
    readonly color: string
    readonly title: string
    readonly sub: string
    readonly dark: boolean
  }
  empty: { readonly title: string; readonly body: string }
  /** Example searches, inside the list so typing swaps content in place instead of moving it. */
  examples: { readonly items: readonly string[]; readonly dark: boolean }
  /** "Including the last 2 years" while the clock toggle is on. */
  note: { readonly text: string; readonly dark: boolean }
}

let pick = (_day: number, _open?: string) => {}
let pickKind = (_k: Kind) => {}
let runExample = (_q: string) => {}

/** The kind chips, in a horizontal list so the row scrolls sideways on every platform. */
type KindRows = { kind: { value: Kind; label: string; active: boolean; dark: boolean } }
const kindRenderers: ListRenderers<KindRows> = {
  kind: ({ item }) => (
    <View layout={{ paddingRight: 8, justifyContent: 'center' }}>
      <Chip compact active={item.data.active} label={item.data.label} onPress={() => pickKind(item.data.value)} />
    </View>
  ),
}
function createKindSource() {
  return new ListDataSource<KindRows>({
    isContentEqualByType: { kind: (a, b) => a.data.label === b.data.label && a.data.active === b.data.active && a.data.dark === b.data.dark },
  })
}
/** "Today" in the current language, so the row can tint it. Set by the mounted screen. */
let relToday = ''

type Kind = 'all' | 'tithis' | 'events' | 'dates' | 'mine'
const KINDS: readonly { value: Kind; key: StringKey; icon: IconName }[] = [
  { value: 'all', key: 'searchAll', icon: 'search' },
  { value: 'tithis', key: 'searchTithis', icon: 'moon' },
  { value: 'events', key: 'searchEventsShort', icon: 'confetti' },
  { value: 'dates', key: 'searchDates', icon: 'calendar' },
  { value: 'mine', key: 'searchMine', icon: 'bell' },
]

/** A few example searches shown before I type; a tap runs one. */
const EXAMPLES: Record<Lang, readonly string[]> = {
  en: ['Next Purnima', 'Next Aunsi', 'Next holiday', 'Shukla Ekadashi'],
  ne: ['अर्को पूर्णिमा', 'अर्को औंसी', 'अर्को बिदा', 'शुक्ल एकादशी'],
}

const renderers: ListRenderers<Rows> = {
  header: ({ item }) => {
    const t = item.data.dark ? DARK : LIGHT
    return <T size="footnote" weight="semibold" color={t.secondary} numberOfLines={1} layout={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 }}>{item.data.title}</T>
  },
  result: ({ item }) => <ResultRow {...item.data} />,
  empty: ({ item }) => <Empty icon="search" title={item.data.title} body={item.data.body} />,
  examples: ({ item }) => (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 16 }}>
      {item.data.items.map((x) => <Chip key={x} compact icon="search" label={x} onPress={() => runExample(x)} />)}
    </View>
  ),
  note: ({ item }) => {
    const t = item.data.dark ? DARK : LIGHT
    return (
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingTop: 12 }}>
        <Icon name="clock" size={14} color={t.primaryText} />
        <T size="footnote" weight="medium" color={t.primaryText}>{item.data.text}</T>
      </View>
    )
  },
}

function createSource() {
  return new ListDataSource<Rows>({
    isContentEqualByType: {
      header: (a, b) => a.data.title === b.data.title && a.data.dark === b.data.dark,
      result: (a, b) => a.data.title === b.data.title && a.data.sub === b.data.sub && a.data.rel === b.data.rel && a.data.color === b.data.color && a.data.dark === b.data.dark,
      empty: (a, b) => a.data.title === b.data.title,
      examples: (a, b) => a.data.items === b.data.items && a.data.dark === b.data.dark,
      note: (a, b) => a.data.text === b.data.text && a.data.dark === b.data.dark,
    },
  })
}

/** "Sat, Poush 9, 2083 · Dec 24": main calendar with its year, the other without, so it fits one line. */
function dateLine(day: number, lang: Lang, primary: 'bs' | 'ad'): string {
  const wd = weekdayName(day, lang)
  const short = lang === 'en' ? wd.slice(0, 3) : wd
  return primary === 'bs' ? `${short}, ${bsLabel(day, lang, true)} · ${adLabel(day, lang)}` : `${short}, ${adLabel(day, lang, true)} · ${bsLabel(day, lang)}`
}

interface Mine {
  readonly reminders: readonly { id: string; title: string; at: number }[]
  readonly notes: readonly { id: string; title: string; snippet: string; updated: number }[]
}

/** My reminders and notes whose text holds the query. Both lists are small and already in memory. */
function searchMine(raw: string): Mine {
  const q = raw.trim().toLowerCase()
  if (q.length < 2) return { reminders: [], notes: [] }
  const reminders = allReminders().filter((r) => !r.done && r.title.toLowerCase().includes(q)).slice(0, 20).map((r) => ({ id: r.id, title: r.title, at: r.at }))
  const notes = allNotes().filter((n) => n.text.toLowerCase().includes(q)).slice(0, 20).map((n) => {
    const lines = n.text.split('\n').filter((l) => l.trim() !== '')
    return { id: n.id, title: lines[0] ?? '', snippet: lines.slice(1).join(' ').slice(0, 80), updated: n.updated }
  })
  return { reminders, notes }
}

function rows(hits: ReturnType<typeof search>, mine: Mine, kind: Kind, q: string, lang: Lang, primary: 'bs' | 'ad', dark: boolean, today: number, past: boolean, tithiTitle?: string): ListItem<Rows>[] {
  const out: ListItem<Rows>[] = []
  if (past) out.push({ type: 'note', key: 'note', data: { text: tr('searchPastOn', lang), dark } })
  if (q.trim() === '' && tithiTitle === undefined) {
    out.push({ type: 'examples', key: 'examples', data: { items: EXAMPLES[lang], dark } })
    return out
  }
  const theme = dark ? DARK : LIGHT
  const rel = (day: number) => relativeDays(day - today, lang)
  const section = (key: string, title: string, list: readonly Hit[]) => {
    if (list.length === 0) return
    out.push({ type: 'header', key: `h:${key}`, data: { title, dark } })
    for (const h of list) {
      const base = { day: h.day, dark, rel: rel(h.day) }
      if (h.kind === 'tithi') {
        const paksha = `${tr(h.tithi < 15 ? 'shukla' : 'krishna', lang)} ${tr('paksha', lang)}`
        out.push({ type: 'result', key: `t:${h.day}`, data: { ...base, icon: 'moon', color: theme.secondary, title: `${tithiName(h.tithi, lang === 'ne')} · ${paksha}`, sub: dateLine(h.day, lang, primary) } })
      } else if (h.kind === 'event') {
        const f = h.f
        const org = f.source !== undefined && f.source !== 'core' ? orgProfile(f.source)?.name : undefined
        const extra = org ?? ''
        out.push({
          type: 'result',
          key: `e:${f.id ?? f.en}:${h.day}`,
          data: { ...base, icon: iconOr(f.icon), color: eventTone(f, theme).fg, title: lang === 'ne' ? f.ne : f.en, sub: extra !== '' ? `${dateLine(h.day, lang, primary)} · ${extra}` : dateLine(h.day, lang, primary) },
        })
      } else {
        const label = h.cal === 'bs' ? bsLabel(h.day, lang, true) : adLabel(h.day, lang, true)
        const other = h.cal === 'bs' ? adLabel(h.day, lang, true) : bsLabel(h.day, lang, true)
        out.push({
          type: 'result',
          key: `d:${h.cal}:${h.day}:${h.kind}`,
          data: { ...base, icon: 'calendar', color: theme.primaryText, title: `${label} (${h.cal === 'bs' ? tr('bsShort', lang) : tr('adShort', lang)})`, sub: `${weekdayName(h.day, lang)} · ${other}` },
        })
      }
    }
  }
  const show = (k: Kind) => kind === 'all' || kind === k
  if (show('dates')) section('dates', tr('searchDates', lang), hits.dates)
  if (show('tithis')) section('tithis', tithiTitle ?? tr('searchTithis', lang), hits.tithis)
  if (show('events')) section('events', hits.smart && hits.tithis.length === 0 ? tr('holiday', lang) : tr('searchEvents', lang), hits.events)
  if (show('mine') && mine.reminders.length > 0) {
    out.push({ type: 'header', key: 'h:rem', data: { title: tr('reminders', lang), dark } })
    for (const r of mine.reminders) {
      const day = dateToDay(new Date(r.at))
      out.push({ type: 'result', key: `r:${r.id}`, data: { day, open: `r:${r.id}`, dark, rel: rel(day), icon: 'bell', color: theme.primaryText, title: r.title, sub: dateLine(day, lang, primary) } })
    }
  }
  if (show('mine') && mine.notes.length > 0) {
    out.push({ type: 'header', key: 'h:notes', data: { title: tr('notes', lang), dark } })
    for (const n of mine.notes) {
      const day = dateToDay(new Date(n.updated))
      out.push({ type: 'result', key: `n:${n.id}`, data: { day, open: `n:${n.id}`, dark, rel: '', icon: 'notes', color: theme.secondary, title: n.title, sub: n.snippet !== '' ? n.snippet : dateLine(day, lang, primary) } })
    }
  }
  if (!out.some((r) => r.type !== 'note')) {
    out.push({ type: 'empty', key: 'none', data: { title: tr('searchNone', lang), body: tr('searchHintBody', lang) } })
  }
  return out
}

export function SearchScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  // Both lists start filled, so the first frame already has its final layout (no empty-then-fill flash).
  const [source] = useState(() => {
    const s = createSource()
    s.replaceData(rows(NO_RESULTS, { reminders: [], notes: [] }, 'all', '', lang, primary, t.dark, todayDay(), false))
    return s
  })
  const [query, setQuery] = useState('')
  const input = useRef<TextInputRef>(null)
  const today = useMemo(todayDay, [])

  pick = (day, open) => {
    if (open?.startsWith('r:')) return once(() => nav.push('Reminder', { id: open.slice(2) }))
    if (open?.startsWith('n:')) return once(() => nav.push('Note', { id: open.slice(2) }))
    requestJump(day)
    nav.goBack()
  }
  const [kind, setKind] = useState<Kind>('all')
  pickKind = setKind
  const kindItems = (k0: Kind) => KINDS.map((k) => ({ type: 'kind' as const, key: k.value, data: { value: k.value, label: tr(k.key, lang), active: k0 === k.value, dark: t.dark } }))
  const [kindSource] = useState(() => {
    const s = createKindSource()
    s.replaceData(kindItems('all'))
    return s
  })
  useLayoutEffect(() => {
    kindSource.replaceData(kindItems(kind))
  }, [kindSource, kind, lang, t.dark])
  relToday = tr('today', lang)

  // Index this year, then the next and the last, one per idle slot after the screen is up, so
  // the first keystroke never pays for it.
  useEffect(() => {
    const y = dayToAd(today).y
    const timers = [y, y + 1, y - 1].map((year, i) =>
      setTimeout(() => { if (!isIndexed(year)) timed(`search index ${year}`, () => yearIndex(year)) }, 120 + i * 80),
    )
    return () => {
      for (const id of timers) clearTimeout(id)
    }
  }, [today])

  const [past, setPast] = useState(false)
  const scope = useMemo(() => searchScope(today, primary, past), [today, primary, past])
  const typing = query.trim() !== ''
  const hits = useMemo(() => (typing ? timed(`search "${query}"`, () => search(query, today, scope)) : NO_RESULTS), [typing, query, today, scope])
  const mine = useMemo(() => (typing ? searchMine(query) : { reminders: [], notes: [] }), [typing, query])
  useLayoutEffect(() => {
    source.replaceData(rows(hits, mine, kind, query, lang, primary, t.dark, today, past))
  }, [source, hits, mine, kind, lang, primary, t.dark, query, today, past])
  runExample = (text: string) => {
    input.current?.setText(text)
    setQuery(text)
  }
  const moon = () => {
    input.current?.blur()
    once(() => nav.push('Moon', { tithi: panchang(today).tithi }))
  }

  return (
    <Page header={<Header title={tr('search', lang)} leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />} actions={<IconButton icon="moon-stars" size={40} onPress={moon} />} />}>
      <View layout={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, minHeight: 52, gap: 4 }} style={{ background: t.groupedCard, cornerRadius: 26 }}>
          <Icon name="search" size={20} color={t.iconMuted} />
          <TextInput ref={input} placeholder={tr('searchPlaceholder', lang)} layout={{ flex: 1, height: 44, marginLeft: 6 }} onTextChanged={(c) => setQuery(c.text)} />
          {/* Clear sits just inside the clock and keeps its slot while hidden, so nothing moves as I type
              and the clock stays pinned to the edge. */}
          <View style={{ opacity: query !== '' ? 1 : 0 }}>
            <IconButton icon="x" size={36} iconSize={18} color={t.iconMuted} keepKeyboard haptic={false} onPress={() => { input.current?.setText(''); setQuery('') }} />
          </View>
          {/* Earlier years: off by default, so results start today and run a year ahead. */}
          <IconButton icon="clock" size={40} iconSize={18} keepKeyboard haptic="light" color={past ? t.onPrimary : t.iconMuted} background={past ? t.primary : undefined} onPress={() => setPast(!past)} />
        </View>
      </View>
      {/* Kinds scroll sideways across the full width. */}
      <List dataSource={kindSource} renderers={kindRenderers} horizontal layout={{ flex: 0, height: 34 }} contentPadding={{ left: 16, right: 8 }} showsHorizontalScrollIndicator={false} />
      <View layout={{ flex: 1 }}>
        <List dataSource={source} renderers={renderers} layout={{ flex: 1 }} contentPadding={{ bottom: 24 }} showsVerticalScrollIndicator={false} />
        <KeyboardDismissLayer />
      </View>
    </Page>
  )
}

function ResultRow({ day, open, rel, icon, color, title, sub, dark }: Rows['result']) {
  const t = dark ? DARK : LIGHT
  return (
    <Pressable onPress={() => pick(day, open)} pressScale={0.985} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10, minHeight: 64 }}>
      <View layout={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.groupedCard, cornerRadius: 12 }}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <View layout={{ flex: 1 }}>
        <T weight="medium" color={t.foreground} numberOfLines={1}>{title}</T>
        <T size="sm" color={t.secondary} numberOfLines={1}>{sub}</T>
      </View>
      {rel !== '' && <T size="caption" weight="semibold" color={rel === relToday ? t.primaryText : t.muted} numberOfLines={1}>{rel}</T>}
    </Pressable>
  )
}

