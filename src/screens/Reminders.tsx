import { useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import {
  List, ListDataSource, TextInput, View, type ListItem, type ListRenderers, type TextInputRef,
} from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { dateToDay } from '../lib/bs'
import { formatTime, relativeLabel, whenLabel } from '../lib/format'
import { digits, tr, type Lang, type StringKey } from '../lib/i18n'
import { parseQuickAdd, type Repeat } from '../lib/nlp'
import {
  addReminder, allReminders, clearCompletedWithUndo, completeWithUndo, deleteWithUndo,
  requestBatteryExemption, restoreReminder, useAlarmHealth, useRemindersVersion, type Reminder,
} from '../state/reminders'
import { presentExactAlarmSheet, presentNotificationSheet } from '../ui/PermissionSheet'
import { useSettings } from '../state/settings'
import { Chip, Empty, Header, IconButton, KeyboardDismissLayer, Page, SplitPage, useToolsWidth } from '../ui/components'
import { Icon, type IconName } from '../ui/Icon'
import { once } from '../lib/once'
import { haptic } from '../ui/feedback'
import { Pressable } from '../ui/Pressable'
import { SwipeRow } from '../ui/SwipeRow'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import { useWindow } from '../ui/window'
import type { RootNav } from './routes'
import { lunarRepeatPhrase, tithiKey } from '../lib/tithiRepeat'

export const REPEAT_KEY: Record<Repeat, StringKey> = {
  none: 'never', daily: 'daily', weekly: 'weekly', monthlyAd: 'monthlyAd', monthlyBs: 'monthlyBs', yearlyAd: 'yearlyAd', yearlyBs: 'yearlyBs',
  monthlyTithi: 'monthlyTithi', yearlyTithi: 'yearlyTithi', pakshaTithi: 'pakshaTithi',
}

type Rows = {
  notice: { id: string; icon: IconName; title: string; body: string; tone: 'warning' | 'danger'; dark: boolean }
  header: { title: string; count: string; toggle?: boolean; open?: boolean; action?: string; dark: boolean }
  reminder: {
    id: string; title: string; when: string; rel: string; overdue: boolean; repeat: boolean; done: boolean; dark: boolean
    /** "Every year · Poush Shukla Dashami" for a tithi reminder. */
    lunar: string; alarm: boolean
  }
  empty: { title: string; body: string; dark: boolean }
}

/** Row callbacks for the recycled cells. Set by the mounted screen. */
const actions = {
  open: (_id: string) => {},
  toggle: (_id: string, _done: boolean) => {},
  remove: (_id: string) => {},
  notice: (_key: string) => {},
  header: (_title: string) => {},
}

const renderers: ListRenderers<Rows> = {
  notice: ({ item }) => <NoticeRow {...item.data} />,
  header: ({ item }) => <HeaderRow {...item.data} />,
  reminder: ({ item }) => <ReminderRow {...item.data} />,
  empty: ({ item }) => <Empty icon="bell" title={item.data.title} body={item.data.body} />,
}

function same<T extends object>(a: T, b: T): boolean {
  for (const k in a) if (a[k] !== b[k]) return false
  return true
}

function createSource() {
  return new ListDataSource<Rows>({
    isContentEqualByType: {
      notice: (a, b) => same(a.data, b.data),
      header: (a, b) => same(a.data, b.data),
      reminder: (a, b) => same(a.data, b.data),
      empty: (a, b) => same(a.data, b.data),
    },
  })
}

export function RemindersScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const version = useRemindersVersion()
  const health = useAlarmHealth()
  const { wide } = useWindow()
  const tools = useToolsWidth()
  const [source] = useState(createSource)
  const [showDone, setShowDone] = useState(false)
  const [tick, setTick] = useState(0)

  actions.open = (id) => once(() => nav.push('Reminder', { id }))
  actions.toggle = (id, done) => (done ? restoreReminder(id) : completeWithUndo(id, lang))
  actions.remove = (id) => deleteWithUndo(id, lang)
  actions.notice = (key) => {
    if (key === 'notif') presentNotificationSheet(lang)
    else if (key === 'exact') presentExactAlarmSheet(lang)
    else if (key === 'battery') requestBatteryExemption()
  }
  actions.header = (title) => {
    if (title === 'done') setShowDone((v) => !v)
    else if (title === 'clear') clearCompletedWithUndo(lang)
  }

  // Re-group when the next reminder becomes overdue: one timer, never a poll.
  useEffect(() => {
    const now = Date.now()
    const next = allReminders().find((r) => !r.done && r.at > now)
    if (next === undefined) return
    const id = setTimeout(() => setTick((v) => v + 1), Math.min(next.at - now + 500, 6 * 3600_000))
    return () => clearTimeout(id)
  }, [version, tick])

  const filled = useRef(false)
  // Layout effect: the list is filled before the first frame, so it never flashes empty; only later
  // changes animate.
  useLayoutEffect(() => {
    const now = Date.now()
    const today = dateToDay(new Date(now))
    const items: ListItem<Rows>[] = []
    const dark = t.dark
    // A permission matters once something is due to ring; before that it is only noise.
    const waiting = allReminders().some((r) => !r.done)
    if (waiting && !health.notifications) items.push({ type: 'notice', key: 'notif', data: { id: 'notif', icon: 'bell', title: tr('notifOff', lang), body: tr('notifOffBody', lang), tone: 'danger', dark } })
    else if (waiting && !health.exact) items.push({ type: 'notice', key: 'exact', data: { id: 'exact', icon: 'alarm', title: tr('exactOff', lang), body: tr('exactOffBody', lang), tone: 'warning', dark } })
    const all = allReminders()
    const groups: { key: StringKey; list: Reminder[] }[] = [
      { key: 'overdue', list: [] }, { key: 'today', list: [] }, { key: 'tomorrow', list: [] }, { key: 'upcoming', list: [] },
    ]
    const done: Reminder[] = []
    for (const r of all) {
      if (r.done) { done.push(r); continue }
      const d = dateToDay(new Date(r.at))
      if (r.at <= now) groups[0]!.list.push(r)
      else if (d === today) groups[1]!.list.push(r)
      else if (d === today + 1) groups[2]!.list.push(r)
      else groups[3]!.list.push(r)
    }
    const row = (r: Reminder) => ({
      type: 'reminder' as const,
      key: r.id,
      data: {
        id: r.id,
        title: r.title,
        when: r.done ? whenLabel(r.doneAt ?? r.at, lang, primary, now) : whenLabel(r.at, lang, primary, now),
        rel: r.done ? '' : relativeLabel(r.at, lang, now),
        overdue: !r.done && r.at <= now,
        repeat: r.repeat !== 'none',
        done: r.done,
        dark,
        lunar: r.repeat.endsWith('Tithi') ? lunarRepeatPhrase(r.lunar ?? tithiKey(dateToDay(new Date(r.anchor))), r.repeat === 'yearlyTithi' ? 'year' : r.repeat === 'monthlyTithi' ? 'month' : 'paksha', lang) : '',
        alarm: r.alarm === true,
      },
    })
    for (const g of groups) {
      if (g.list.length === 0) continue
      items.push({ type: 'header', key: g.key, data: { title: tr(g.key, lang), count: digits(g.list.length, lang), dark } })
      for (const r of g.list) items.push(row(r))
    }
    if (groups.every((g) => g.list.length === 0)) {
      items.push({ type: 'empty', key: 'empty', data: { title: tr('noReminders', lang), body: tr('noRemindersBody', lang), dark } })
    }
    if (done.length > 0) {
      items.push({ type: 'header', key: 'done', data: { title: tr('completed', lang), count: digits(done.length, lang), toggle: true, open: showDone, action: showDone ? tr('clearCompleted', lang) : undefined, dark } })
      if (showDone) for (const r of done.slice(0, 200)) items.push(row(r))
    }
    source.replaceData(items, filled.current)
    filled.current = true
  }, [source, version, lang, primary, showDone, health, t.dark, tick])

  const header = <Header title={tr('reminders', lang)} />
  const composer = <Composer lang={lang} primary={primary} onPick={(text, tithi) => once(() => nav.push('Reminder', { text, tithi }))} />
  const list = (
    <View layout={{ flex: 1 }}>
      <List dataSource={source} renderers={renderers} layout={{ flex: 1 }} contentPadding={{ bottom: 24 }} showsVerticalScrollIndicator={false} />
      <KeyboardDismissLayer />
    </View>
  )
  if (wide) return <SplitPage leftWidth={tools} header={null} left={<View>{header}{composer}</View>}>{list}</SplitPage>
  return <Page header={header}>{composer}{list}</Page>
}

/** Type a reminder in plain words; Enter adds it. Shows what it understood as you type. */
function Composer({ lang, primary, onPick }: { lang: Lang; primary: 'bs' | 'ad'; onPick: (text: string, tithi?: boolean) => void }) {
  const t = useTheme()
  const input = useRef<TextInputRef>(null)
  const [text, setText] = useState('')
  const lastSent = useRef('')
  const parsed = useMemo(() => (text.trim() === '' ? null : parseQuickAdd(text)), [text])

  const submit = (raw: string, at?: number) => {
    const value = raw.trim()
    // Enter and the send button can both fire for one intent: the second is a no-op.
    if (value === '' || value === lastSent.current) return
    lastSent.current = value
    setTimeout(() => { lastSent.current = '' }, 600)
    const p = parseQuickAdd(value)
    const when = at ?? p.at
    if (when === null) {
      onPick(value)
    } else {
      addReminder(p.title, when, p.repeat)
      haptic('success')
    }
    input.current?.setText('')
    setText('')
  }

  const inHour = () => Date.now() + 3600_000 - (Date.now() % 60_000)
  const evening = () => { const d = new Date(); d.setHours(d.getHours() >= 18 ? 20 : 18, 0, 0, 0); return d.getTime() }
  const tomorrowMorning = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime() }

  // One hint row under the field, always 34 high: shortcuts while empty, the parsed time once it
  // has one, quick times otherwise. Its height never changes, so the list below never jumps.
  composerTap = (id) => {
    if (id === 'tithi') onPick('', true)
    else if (id === 'date') onPick('')
    else if (id === 'hour') submit(text, inHour())
    else if (id === 'evening') submit(text, evening())
    else if (id === 'tomorrow') submit(text, tomorrowMorning())
    else { onPick(text.trim()); input.current?.setText(''); setText('') }
  }
  const chips: ListItem<ComposerRows>[] = parsed === null
    ? [
        { type: 'chip', key: 'tithi', data: { id: 'tithi', icon: 'moon', label: tr('onATithi', lang) } },
        { type: 'chip', key: 'date', data: { id: 'date', icon: 'calendar', label: tr('onADate', lang) } },
      ]
    : [
        { type: 'chip', key: 'hour', data: { id: 'hour', icon: 'clock', label: tr('inOneHour', lang) } },
        { type: 'chip', key: 'evening', data: { id: 'evening', label: `${tr('today', lang)} ${formatTime(evening(), lang)}` } },
        { type: 'chip', key: 'tomorrow', data: { id: 'tomorrow', label: `${tr('tomorrow', lang)} ${formatTime(tomorrowMorning(), lang)}` } },
        { type: 'chip', key: 'pick', data: { id: 'pick', icon: 'calendar', label: tr('pickTime', lang) } },
      ]
  const chipKey = chips.map((c) => c.data.label).join('|')
  const [chipSource] = useState(() => {
    const s = new ListDataSource<ComposerRows>({ isContentEqualByType: { chip: (a, b) => a.data.label === b.data.label } })
    s.replaceData(chips)
    return s
  })
  useLayoutEffect(() => { chipSource.replaceData(chips) }, [chipSource, chipKey])
  const showPreview = parsed !== null && parsed.at !== null
  const empty = text.trim() === ''

  return (
    <View layout={{ paddingTop: 12, paddingBottom: 8, gap: 8 }}>
      <View layout={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, minHeight: 52, gap: 10 }} style={{ background: t.groupedCard, cornerRadius: 26 }}>
        <Icon name="bell" size={24} color={t.iconMuted} />
        <TextInput
          ref={input}
          placeholder={tr('remindMe', lang)}
          layout={{ flex: 1, height: 44 }}
          onTextChanged={(c) => setText(c.text)}
        />
        {/* Always in place; dimmed while there is nothing to add, so the field never resizes. */}
        <View style={{ opacity: empty ? 0.35 : 1 }}>
          <IconButton icon="arrow-up" onPress={() => { if (!empty) submit(text) }} background={empty ? t.separator : t.primary} color={empty ? t.iconMuted : t.onPrimary} size={44} iconSize={24} keepKeyboard haptic={empty ? false : undefined} />
        </View>
      </View>
      <View layout={{ height: 40 }}>
        {showPreview ? (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 24, height: 40 }}>
            <Icon name="clock" size={20} color={t.primaryText} />
            <T size="sm" weight="medium" color={t.primaryText} numberOfLines={1} layout={{ flexShrink: 1 }}>
              {`${parsed.title} · ${whenLabel(parsed.at!, lang, primary)}${parsed.repeat !== 'none' ? ` · ${tr(REPEAT_KEY[parsed.repeat], lang)}` : ''}`}
            </T>
          </View>
        ) : (
          <List dataSource={chipSource} renderers={composerRenderers} horizontal layout={{ flex: 1 }} contentPadding={{ left: 16, right: 8 }} showsHorizontalScrollIndicator={false} />
        )}
      </View>
    </View>
  )
}

type ComposerRows = { chip: { id: string; icon?: IconName; label: string } }
let composerTap = (_id: string) => {}
const composerRenderers: ListRenderers<ComposerRows> = {
  chip: ({ item }) => (
    <View layout={{ paddingRight: 8, justifyContent: 'center' }}>
      <Chip compact icon={item.data.icon} label={item.data.label} onPress={() => composerTap(item.data.id)} />
    </View>
  ),
}

function NoticeRow({ id: k, icon, title, body, tone }: Rows['notice']) {
  const t = useTheme()
  const fg = tone === 'danger' ? t.danger : t.warning
  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: 6 }}>
      <Pressable onPress={() => actions.notice(k)} layout={{ flexDirection: 'row', gap: 12, padding: 14 }} style={{ background: tone === 'danger' ? t.dangerSoft : t.warningSoft, cornerRadius: 20 }}>
        <Icon name={icon} size={24} color={fg} />
        <View layout={{ flex: 1 }}>
          <T weight="semibold" color={t.foreground}>{title}</T>
          <T size="sm" color={t.secondary}>{body}</T>
        </View>
      </Pressable>
    </View>
  )
}

function HeaderRow({ title, count, toggle, open, action }: Rows['header']) {
  const t = useTheme()
  const content = (
    <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6, gap: 6 }}>
      <T size="footnote" weight="semibold" color={t.secondary} numberOfLines={1}>{title}</T>
      <T size="footnote" weight="medium" color={t.muted}>{count}</T>
      {toggle === true && <View style={{ rotate: open === true ? 90 : 0 }}><Icon name="chevron-right" size={20} color={t.iconMuted} /></View>}
      <View layout={{ flex: 1 }} />
      {action !== undefined && open === true && (
        <Pressable onPress={() => actions.header('clear')} layout={{ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' }}>
          <T size="footnote" weight="semibold" color={t.primaryText}>{action}</T>
        </Pressable>
      )}
    </View>
  )
  return toggle === true ? <Pressable onPress={() => actions.header('done')}>{content}</Pressable> : content
}

function ReminderRow({ id, title, when, rel, overdue, repeat, done, lunar, alarm }: Rows['reminder']) {
  const t = useTheme()
  const tint = done ? t.success : overdue ? t.danger : t.iconMuted
  return (
    <SwipeRow
      resetKey={id}
      surface={t.screen}
      start={done ? undefined : { icon: 'check', color: '#ffffff', background: t.success, run: () => actions.toggle(id, false) }}
      end={{ icon: 'trash', color: '#ffffff', background: t.danger, run: () => actions.remove(id) }}
    >
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8, minHeight: 68 }}>
        {/* The circle completes; the rest of the row opens the reminder. Separate targets, so a tap on one never reaches the other. */}
        <Pressable onPress={() => actions.toggle(id, done)} haptic={done ? 'light' : 'success'} pressScale={0.8} layout={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={done ? 'circle-check' : 'circle'} size={30} color={tint} />
        </Pressable>
        <Pressable onPress={() => actions.open(id)} pressScale={0.99} layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 4, paddingRight: 16, paddingVertical: 10 }}>
          <View layout={{ flex: 1, gap: 2 }}>
            <T weight="medium" color={done ? t.secondary : t.foreground} numberOfLines={2}>{title}</T>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {alarm && <Icon name="alarm" size={17} color={done ? t.iconMuted : t.primaryText} />}
              <T size="sm" color={overdue ? t.danger : t.secondary} numberOfLines={1} layout={{ flexShrink: 1 }}>{when}</T>
              {repeat && lunar === '' && <Icon name="repeat" size={17} color={t.iconMuted} />}
            </View>
            {lunar !== '' && (
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="moon" size={17} color={t.primaryText} />
                <T size="footnote" color={t.primaryText} numberOfLines={1} layout={{ flexShrink: 1 }}>{lunar}</T>
              </View>
            )}
          </View>
          {rel !== '' && (
            <View layout={{ paddingHorizontal: 10, minHeight: 26, justifyContent: 'center' }} style={{ background: overdue ? t.dangerSoft : t.groupedCard, cornerRadius: 13 }}>
              <T size="caption" weight="semibold" color={overdue ? t.danger : t.secondary} numberOfLines={1}>{rel}</T>
            </View>
          )}
        </Pressable>
      </View>
    </SwipeRow>
  )
}
