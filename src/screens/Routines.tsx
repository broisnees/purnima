import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, Keyboard, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { dayToAd, dayToBs, dayToMs, todayDay, weekday } from '../lib/bs'
import { adLabel, bsLabel, formatTime, weekdayName } from '../lib/format'
import { WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import {
  addForDay, deleteRoutineWithUndo, isRepeating, journalOn, rangeLabel, routineColor, setJournal, skipDayWithUndo,
  tick, getRoutine, targetOf, useCountsOn, dayProgress, useDayProgress, useDoneOn, useJournal, useRoutinesOn, useRoutinesVersion, type Routine,
} from '../state/routines'
import { useSettings } from '../state/settings'
import { useCalendarDataVersion } from '../state/sync'
import { isWeekend, useWeek, weekOf } from '../state/week'
import { Chip, Empty, Header, IconButton, KeyboardDismissLayer, Page, Section, SplitPage, useToolsWidth, useKeyboardLiftInTab, useKeyboardUp, TodayPill } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Icon, iconOr } from '../ui/Icon'
import { once } from '../lib/once'
import { pickTime } from '../ui/pickTime'
import { Pressable } from '../ui/Pressable'
import { SwipeRow } from '../ui/SwipeRow'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import { useWindow } from '../ui/window'
import { DayStrip } from '../ui/DayStrip'
import { showToast } from '../ui/toast'
import type { RootNav } from './routes'

/** Minutes since local midnight, refreshed on each minute boundary while `active`. */
function useMinuteOfDay(active: boolean): number {
  const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
  const [now, setNow] = useState(read)
  useEffect(() => {
    if (!active) return
    setNow(read())
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      timer = setTimeout(() => { setNow(read()); tick() }, 60_000 - (Date.now() % 60_000) + 50)
    }
    tick()
    return () => clearTimeout(timer)
  }, [active])
  return now
}

/** Ticks one item on a day, with a success haptic on done and a light one on undo. */
/** Opens a routine's editor; set by the mounted screen (the toast runs outside it). */
let openRoutine = (_id: string, _day: number) => {}

export function tickRoutine(id: string, day: number) {
  const r = getRoutine(id)
  if (r !== undefined) haptic(tick(r, day) ? 'success' : 'selection')
}

/**
 * The day's checklist and journal. Pick a day of this week on the strip, tick items as they get
 * done, add one-offs from the line under the list, and write how the day went at the bottom.
 */
export function RoutinesScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const keyboardUp = useKeyboardUp()
  const { wide } = useWindow()
  const tools = useToolsWidth()
  const today = todayDay()
  const [day, setDay] = useState(today)
  const isToday = day === today
  // The bottom bar holds the quick-add line, or the journal while I write in it.
  const [writing, setWriting] = useState(false)

  // Closing the keyboard (a tap outside, Done, a swipe) ends a journal edit.
  const keyboardWasUp = useRef(false)
  useEffect(() => {
    if (keyboardUp) keyboardWasUp.current = true
    else if (keyboardWasUp.current) {
      keyboardWasUp.current = false
      setWriting(false)
    }
  }, [keyboardUp])

  const w = useWeek()
  // The strip redraws its dots when any tick or item changes.
  const routinesVer = useRoutinesVersion()
  const dataVersion = useCalendarDataVersion()
  // Store hooks: each hands back a new value exactly when that data changes, so a tick, a new item
  // or a deleted one shows at once. Cached per day in the store: a tick recomputes only its day.
  const list = useRoutinesOn(day)
  const done = useDoneOn(day)
  const counts = useCountsOn(day)
  const selected = useDayProgress(day)

  const hasTimed = list.some((r) => r.anytime !== true)
  const now = useMinuteOfDay(isToday && hasTimed)
  const live = isToday ? list.find((r) => r.anytime !== true && r.start <= now && now < Math.max(r.end, r.start + 1)) : undefined

  // Stable handlers so a tick re-renders only the row whose state changed.
  const dayRef = useRef(day)
  dayRef.current = day
  const langRef = useRef(lang)
  langRef.current = lang
  openRoutine = (id, d) => once(() => nav.navigate('Routine', { id, day: d }))
  const actions = useMemo(() => ({
    open: (id?: string) => once(() => nav.navigate('Routine', id !== undefined ? { id, day: dayRef.current } : { day: dayRef.current })),
    toggle: (id: string) => tickRoutine(id, dayRef.current),
    remove: (r: Routine) => {
      if (isRepeating(r)) skipDayWithUndo(r.id, dayRef.current, langRef.current)
      else deleteRoutineWithUndo(r.id, langRef.current)
    },
  }), [nav])

  const header = (
    <Header
      title={tr('routine', lang)}
      subtitle={`${weekdayName(day, lang)} · ${primary === 'bs' ? bsLabel(day, lang) : adLabel(day, lang)}`}
      actions={
        <>
          <IconButton icon="plus" onPress={() => actions.open()} background={t.primary} color={t.onPrimary} size={44} iconSize={24} />
        </>
      }
    />
  )

  const strip = (
    <>
          {/* Days scroll freely, one at a time; the dot shows each day's ticks: none, some, all. */}
          <DayStrip
            day={day} today={today} lang={lang} primary={primary} dark={t.dark}
            isRed={(d) => isWeekend(w, d)}
            dot={(d) => {
              const p = dayProgress(d)
              return p.total === 0 ? undefined : p.done === p.total ? t.success : p.done > 0 ? t.primary : d === day ? `${t.screen}99` : t.iconMuted
            }}
            dotKey={`${routinesVer}:${dataVersion}:${JSON.stringify(w)}`}
            onPick={setDay}
          />

          {selected.total > 0 && <ProgressCard done={selected.done} total={selected.total} lang={lang} />}
    </>
  )
  const items = (
    <>
          {list.length === 0 ? (
            <Empty icon="list-check" title={tr('noItems', lang)} body={tr('noItemsHint', lang)} />
          ) : (
            <View layout={{ gap: 8 }}>
              {list.map((r) => (
                <ItemRow key={r.id} r={r} day={day} done={done.has(r.id)} count={counts[r.id] ?? 0} live={r.id === live?.id} lang={lang} actions={actions} />
              ))}
            </View>
          )}

          <JournalCard day={day} isToday={isToday} lang={lang} writing={writing} onWrite={() => setWriting(true)} />
    </>
  )
  const bar = (
      <KeyboardBar>
        {writing
          ? <JournalEditor key={`j${day}`} day={day} isToday={isToday} lang={lang} />
          : <Composer key={`c${day}`} day={day} isToday={isToday} lang={lang} />}
      </KeyboardBar>
  )
  const pill = !isToday && !keyboardUp && <TodayPill label={tr('today', lang)} onPress={() => setDay(today)} />

  // Sideways: the days and the line to add on the left, the day's list on the right.
  if (wide) {
    return (
      <SplitPage leftWidth={tools} header={null} left={
        <View layout={{ flex: 1 }}>
          {header}
          <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 4, gap: 14, paddingBottom: 8 }}>{strip}</ScrollViewContent>
          </ScrollView>
          {bar}
        </View>
      }>
        <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ padding: 16, gap: 14, paddingBottom: 24 }}>{items}</ScrollViewContent>
        </ScrollView>
        <KeyboardDismissLayer />
        {pill}
      </SplitPage>
    )
  }

  return (
    <Page header={header}>
      <View layout={{ flex: 1 }}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ padding: 16, gap: 14, paddingBottom: 24 }}>
          {strip}
          {items}
        </ScrollViewContent>
      </ScrollView>
      {/* While the keyboard is up, a tap or drag anywhere above the bar only closes it. */}
      <KeyboardDismissLayer />
      {pill}
      </View>
      {bar}
    </Page>
  )
}

/** The bottom bar, riding on the keyboard. Only this re-renders while the keyboard moves. */
function KeyboardBar({ children }: { children: ReactNode }) {
  const t = useTheme()
  const lift = useKeyboardLiftInTab()
  return (
    <View layout={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 + lift }} style={{ background: t.screen }}>
      {children}
    </View>
  )
}

function ProgressCard({ done, total, lang }: { done: number; total: number; lang: Lang }) {
  const t = useTheme()
  const all = done === total
  const share = total === 0 ? 0 : done / total
  const label = all
    ? tr('allDone', lang)
    : lang === 'ne' ? `${digits(total, lang)} ${tr('of', lang)} ${digits(done, lang)} ${tr('doneOf', lang)}` : `${done} ${tr('of', lang)} ${total} ${tr('doneOf', lang)}`
  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10 }} style={{ background: t.groupedCard, cornerRadius: 18 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {all && <Icon name="circle-check" size={22} color={t.success} />}
        <T weight="semibold" color={all ? t.success : t.foreground} layout={{ flex: 1 }}>{label}</T>
        <T size="sm" weight="medium" color={t.secondary}>{`${digits(Math.round(share * 100), lang)}%`}</T>
      </View>
      <View layout={{ height: 4 }} style={{ background: t.selected, cornerRadius: 2 }}>
        <View layout={{ height: 4, width: `${Math.round(share * 100)}%` }} style={{ background: all ? t.success : t.primary, cornerRadius: 2 }} />
      </View>
    </View>
  )
}

interface RowActions {
  open: (id?: string) => void
  toggle: (id: string) => void
  remove: (r: Routine) => void
}

/** A line drawn through its child, standing in for strike-through text. */
function Struck({ on, color, children }: { on: boolean; color: string; children: ReactNode }) {
  return (
    <View layout={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
      {children}
      {on && <View layout={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1.5, marginTop: -0.5 }} style={{ background: color }} />}
    </View>
  )
}

const ItemRow = memo(function ItemRow({ r, day, done, count, live, lang, actions }: { r: Routine; day: number; done: boolean; count: number; live: boolean; lang: Lang; actions: RowActions }) {
  const target = targetOf(r)
  const t = useTheme()
  const c = routineColor(r.color)
  const repeating = isRepeating(r)
  return (
    <SwipeRow
      resetKey={`${r.id}:${day}`}
      surface={t.groupedCard}
      cornerRadius={18}
      start={{ icon: done ? 'x' : 'check', color: '#ffffff', background: t.success, run: () => actions.toggle(r.id) }}
      end={{ icon: repeating ? 'x' : 'trash', color: '#ffffff', background: repeating ? t.warning : t.danger, run: () => actions.remove(r) }}
    >
      {/* Sibling hit areas: the circle ticks, the rest opens. Nested, the row's tap swallowed the tick. */}
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6, minHeight: 64 }}>
        {live && <View layout={{ position: 'absolute', left: 0, top: 12, bottom: 12, width: 3 }} style={{ background: c, cornerRadius: 1.5 }} />}
        <Pressable onPress={() => actions.toggle(r.id)} pressScale={0.8} layout={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          {target > 1 && !done ? (
            // A counted item (8 glasses): a ring with how many so far; each tap adds one.
            <View layout={{ width: 26, height: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center' }} style={{ borderColor: count > 0 ? c : t.iconMuted, cornerRadius: 13 }}>
              <T size="caption" weight="bold" color={count > 0 ? c : t.secondary}>{digits(count, lang)}</T>
            </View>
          ) : (
            <Icon name={done ? 'circle-check' : 'circle'} size={30} color={done ? c : t.iconMuted} />
          )}
        </Pressable>
        <Pressable onPress={() => actions.open(r.id)} pressScale={0.985} layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2, paddingRight: 16, minHeight: 64 }}>
        <View layout={{ flex: 1, paddingVertical: 10, gap: 2 }} style={{ opacity: done ? 0.5 : 1 }}>
          <Struck on={done} color={t.secondary}>
            <T weight="semibold" color={done ? t.secondary : t.foreground} numberOfLines={1}>{r.title}</T>
          </Struck>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {live && <T size="sm" weight="semibold" color={c}>{tr('nowLabel', lang)}</T>}
            <T size="sm" color={t.secondary} numberOfLines={1} layout={{ flexShrink: 1 }}>{rangeLabel(r, lang)}</T>
            {target > 1 && <T size="sm" weight="semibold" color={c}>{`${digits(Math.min(count, target), lang)}/${digits(target, lang)}`}</T>}
            {repeating && <Icon name="repeat" size={16} color={t.iconMuted} />}
            {r.remind && r.anytime !== true && <Icon name="alarm" size={16} color={t.iconMuted} />}
          </View>
        </View>
        <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} style={{ background: `${c}1f`, cornerRadius: 10, opacity: done ? 0.5 : 1 }}>
          <Icon name={iconOr(r.icon, 'clock')} size={22} color={c} />
        </View>
        </Pressable>
      </View>
    </SwipeRow>
  )
})

/**
 * One line to add a one-off item to the selected day. Return adds it (a newline never lands in
 * the text), the clock attaches a time, and the field stays focused for the next item.
 */
function Composer({ day, isToday, lang }: { day: number; isToday: boolean; lang: Lang }) {
  const t = useTheme()
  const input = useRef<TextInputRef>(null)
  const [text, setText] = useState('')
  const [at, setAt] = useState(-1)

  const submit = (raw: string) => {
    const value = raw.replace(/\s+/g, ' ').trim()
    if (value === '') return
    const r = addForDay(value, day, at)
    haptic('light')
    // Lands on every day from here on; Edit opens it to change days, time or count.
    showToast(tr('addedEveryDay', lang), { label: tr('edit', lang), run: () => openRoutine(r.id, day) }, 'info')
    input.current?.setText('')
    setText('')
    setAt(-1)
  }

  const chooseTime = () => {
    const d = new Date()
    const h = at >= 0 ? Math.floor(at / 60) : Math.min(23, d.getHours() + 1)
    void pickTime(h, at >= 0 ? at % 60 : 0).then((m) => {
      if (m < 0) return
      setAt(m)
      haptic('selection')
      setTimeout(() => input.current?.focus(), 150)
    })
  }

  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, minHeight: 52, gap: 8 }} style={{ background: t.groupedCard, cornerRadius: 26 }}>
      <Icon name="plus" size={24} color={t.iconMuted} />
      <TextInput
        ref={input}
        // Single line, like the reminder field: it centres on the icons. (A multiline field draws
        // from its top on Android and grows to its max height.) The send button adds the item.
        placeholder={tr(isToday ? 'addToToday' : 'addToDay', lang)}
        layout={{ flex: 1, height: 44 }}
        onTextChanged={(c) => setText(c.text)}
        onBeforeTextChange={(e) => {
          if (!e.proposedText.includes('\n')) return e.proposedText
          // Return submits: reject the newline and add the item once this edit has settled.
          const value = e.proposedText
          setTimeout(() => submit(value), 0)
          return e.text
        }}
      />
      {at >= 0 ? (
        <Pressable onPress={() => setAt(-1)} haptic="light" keepKeyboard layout={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32 }} style={{ background: t.primarySoft, cornerRadius: 16 }}>
          <T size="sm" weight="semibold" color={t.primaryText}>{formatTime(dayToMs(day) + at * 60_000, lang)}</T>
          <Icon name="x" size={17} color={t.primaryText} />
        </Pressable>
      ) : (
        <IconButton icon="clock" onPress={chooseTime} color={t.iconMuted} size={44} iconSize={24} />
      )}
      {/* Always in place; dimmed while empty, so the field never resizes as I type. */}
      <View style={{ opacity: text.trim() === '' ? 0.35 : 1 }}>
        <IconButton icon="arrow-up" onPress={() => { if (text.trim() !== '') submit(text) }} background={text.trim() === '' ? t.separator : t.primary} color={text.trim() === '' ? t.iconMuted : t.onPrimary} size={44} iconSize={24} keepKeyboard haptic={text.trim() === '' ? false : undefined} />
      </View>
    </View>
  )
}

/** The day's journal as it reads; a tap opens it for writing in the bar above the keyboard. */
function JournalCard({ day, isToday, lang, writing, onWrite }: { day: number; isToday: boolean; lang: Lang; writing: boolean; onWrite: () => void }) {
  const t = useTheme()
  const text = useJournal(day)
  const empty = text.trim() === ''
  const words = empty ? 0 : text.trim().split(/\s+/).length
  return (
    <Section title={tr('journal', lang)}>
      <Pressable onPress={onWrite} pressScale={0.985} layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10, minHeight: 88 }} style={{ opacity: writing ? 0.5 : 1 }}>
        {empty ? (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 20 }}>
              <Icon name="pencil" size={22} color={t.primaryText} />
            </View>
            <View layout={{ flex: 1, gap: 2 }}>
              <T weight="medium" color={t.foreground}>{tr(isToday ? 'howDidItGo' : 'howDidDayGo', lang)}</T>
              <T size="sm" color={t.secondary}>{tr('journalHint', lang)}</T>
            </View>
          </View>
        ) : (
          <>
            <T color={t.foreground} numberOfLines={8}>{text}</T>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="pencil" size={17} color={t.iconMuted} />
              <T size="caption" weight="medium" color={t.muted} layout={{ flex: 1 }}>{tr('tapToEdit', lang)}</T>
              <T size="caption" color={t.muted}>{`${digits(words, lang)} ${tr(words === 1 ? 'word' : 'words', lang)}`}</T>
            </View>
          </>
        )}
      </Pressable>
    </Section>
  )
}

/**
 * Writes the day's journal from the bottom bar, so it always sits above the keyboard. Every edit
 * goes straight to storage (MMKV writes are memory-mapped and cheap), so nothing waits on a timer
 * that a kill or a trip to the background could drop.
 */
function JournalEditor({ day, isToday, lang }: { day: number; isToday: boolean; lang: Lang }) {
  const t = useTheme()
  const input = useRef<TextInputRef>(null)
  const [initial] = useState(() => journalOn(day))

  useEffect(() => {
    const id = setTimeout(() => input.current?.focus(), 0)
    return () => clearTimeout(id)
  }, [])

  return (
    <View layout={{ gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8 }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
        <T size="footnote" weight="medium" color={t.secondary} layout={{ flex: 1 }}>{tr('journal', lang)}</T>
        <Pressable onPress={() => void Keyboard.dismiss({ animated: true })} haptic="light" layout={{ paddingHorizontal: 12, height: 32, justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 16 }}>
          <T size="sm" weight="semibold" color={t.primaryText}>{tr('done', lang)}</T>
        </Pressable>
      </View>
      <TextInput
        ref={input}
        multiline
        defaultValue={initial}
        placeholder={tr(isToday ? 'howDidItGo' : 'howDidDayGo', lang)}
        layout={{ height: 120 }}
        onTextChanged={(c) => setJournal(day, c.text)}
      />
    </View>
  )
}
