import { useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, Keyboard, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { dayToMs, todayDay, weekday } from '../lib/bs'
import { formatTime } from '../lib/format'
import { WEEKDAYS, WEEKDAYS_SHORT, digits, rangeLabel, tr } from '../lib/i18n'
import {
  EVERY_DAY, ROUTINE_COLORS, ROUTINE_ICONS, addRoutine, deleteRoutineWithUndo, everyLabel, getRoutine, routineColor, slotsOf, updateRoutine,
} from '../state/routines'
import { useSettings } from '../state/settings'
import { useWeek } from '../state/week'
import { Button, Chip, Header, IconButton, Page, Section, Separator, useKeyboard } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Icon, iconOr } from '../ui/Icon'
import { pickTime } from '../ui/pickTime'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import type { RootNav, RootRoutes } from './routes'

/** Gaps offered for "through the day": 30 min to 4 h. */
const EVERY_CHOICES = [30, 60, 120, 180, 240] as const


export function RoutineEditor({ route }: { route: { params: RootRoutes['Routine'] } }) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang } = useSettings()
  const week = useWeek()
  // Workdays and days off follow the resolved week (Sun to Fri in Nepal, Mon to Fri elsewhere).
  const presets = useMemo(() => {
    const work = EVERY_DAY & ~week.weekend
    const workDays = week.order.filter((d) => (work & (1 << d)) !== 0)
    const offDays = week.order.filter((d) => (week.weekend & (1 << d)) !== 0)
    const first = week.order.indexOf(workDays[0] ?? 0)
    const contiguous = workDays.every((d, i) => week.order[first + i] === d)
    const short = WEEKDAYS_SHORT[lang]
    return {
      work,
      off: week.weekend,
      workLabel: contiguous && workDays.length > 1 ? rangeLabel(short[workDays[0]!]!, short[workDays[workDays.length - 1]!]!, lang) : tr('workdays', lang),
      offLabel: offDays.length === 1 ? WEEKDAYS[lang][offDays[0]!]! : tr('weekend', lang),
    }
  }, [week, lang])
  const keyboard = useKeyboard((inset) => inset)
  const existing = route.params.id !== undefined ? getRoutine(route.params.id) : undefined
  const startDay = route.params.day ?? todayDay()

  const [title, setTitle] = useState(existing?.title ?? '')
  const [icon, setIcon] = useState(existing?.icon ?? 'clock')
  const [color, setColor] = useState(existing?.color ?? 0)
  // A new routine starts on the day it was added from, so the obvious case is one tap away.
  // A new routine repeats every day from the day it was added from; "Just this day" makes it a one-off.
  const [days, setDays] = useState(existing !== undefined ? existing.days : EVERY_DAY)
  // A one-off keeps its day; switching a repeating item to "just this day" uses the day it was opened from.
  const oneOffDay = existing?.on ?? startDay
  const [anytime, setAnytime] = useState(existing?.anytime === true)
  const [start, setStart] = useState(existing?.start ?? 6 * 60)
  const [end, setEnd] = useState(existing?.end ?? 7 * 60)
  const [remind, setRemind] = useState(existing?.remind ?? true)
  const [every, setEvery] = useState<number | undefined>(existing?.every)
  const [times, setTimes] = useState(existing?.times ?? 1)
  const input = useRef<TextInputRef>(null)
  const accent = routineColor(color)

  useEffect(() => {
    if (existing === undefined) setTimeout(() => input.current?.focus(), 250)
  }, [])

  const saved = useRef(false)
  const save = () => {
    const name = title.trim()
    if (name === '') {
      haptic('warning')
      if (name === '') input.current?.focus()
      return
    }
    if (saved.current) return
    saved.current = true
    const fields = {
      title: name, icon, color, days, start, end, remind,
      every: anytime ? undefined : every,
      times: times > 1 ? times : undefined,
      on: days === 0 ? oneOffDay : undefined,
      // Repeats start where they were made; an old routine keeps showing as before.
      from: days === 0 ? undefined : existing !== undefined ? existing.from : startDay,
      anytime: anytime ? true : undefined,
      skip: days === 0 ? undefined : existing?.skip,
    }
    if (existing === undefined) addRoutine(fields)
    else updateRoutine(existing.id, fields)
    haptic('success')
    nav.goBack()
  }

  const chooseStart = () => void pickTime(Math.floor(start / 60), start % 60).then((m) => {
    if (m < 0) return
    // Keep the block's length when its start moves.
    const length = Math.max(0, end - start)
    setStart(m)
    setEnd(Math.min(m + length, 24 * 60 - 1))
    haptic('selection')
  })
  const chooseEnd = () => void pickTime(Math.floor(end / 60), end % 60).then((m) => {
    if (m < 0) return
    setEnd(m < start ? start : m)
    haptic('selection')
  })
  const clock = (min: number) => formatTime(dayToMs(todayDay()) + min * 60_000, lang)

  const header = (
    <Header
      title={existing === undefined ? tr('newRoutine', lang) : tr('editRoutine', lang)}
      leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
      actions={<IconButton icon="check" onPress={save} haptic={false} background={accent} color="#ffffff" size={44} iconSize={24} />}
    />
  )

  return (
    <Page header={header}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false} onScroll={() => { if (keyboard > 0) void Keyboard.dismiss({ animated: true }) }}>
        <ScrollViewContent layout={{ padding: 16, gap: 18, paddingBottom: 32 + keyboard }}>
          {/* Name, with the chosen icon as its badge. */}
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 10, paddingRight: 16, minHeight: 64 }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
            <View layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background: `${accent}1f`, cornerRadius: 14 }}>
              <Icon name={iconOr(icon, 'clock')} size={28} color={accent} />
            </View>
            <TextInput ref={input} defaultValue={title} placeholder={tr('routineName', lang)} onTextChanged={(c) => setTitle(c.text)} layout={{ flex: 1, height: 48 }} />
          </View>

          <Section title={tr('time', lang)}>
            <View layout={{ flexDirection: 'row', gap: 8, padding: 12 }}>
              <Chip label={tr('atTime', lang)} icon="clock" surface={t.screen} active={!anytime} onPress={() => setAnytime(false)} />
              <Chip label={tr('anytime', lang)} surface={t.screen} active={anytime} onPress={() => setAnytime(true)} />
            </View>
            {!anytime && (
              <>
                <Separator />
                <TimeRow label={tr('starts', lang)} value={clock(start)} onPress={chooseStart} />
                <Separator />
                <TimeRow label={tr('ends', lang)} value={end > start ? clock(end) : tr('noEnd', lang)} muted={end <= start} onPress={chooseEnd}
                  onClear={end > start ? () => { setEnd(start); haptic('selection') } : undefined} />
              </>
            )}
          </Section>

          {/* Water, stretch breaks: again and again through the day, a reminder each time. */}
          {!anytime && (
            <Section title={tr('repeatInDay', lang)} footer={tr('repeatInDayHint', lang)}>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
                <Chip label={tr('once', lang)} surface={t.screen} active={every === undefined} onPress={() => setEvery(undefined)} />
                {EVERY_CHOICES.map((m) => (
                  <Chip key={m} label={everyLabel(m, lang)} surface={t.screen} active={every === m} onPress={() => {
                    setEvery(m)
                    // A first pick sets the count to the day's slots (every 2 h from 8 to 10 PM is 8).
                    if (times === 1) setTimes(slotsOf({ start, end, every: m }).length)
                  }} />
                ))}
              </View>
            </Section>
          )}

          <Section title={tr('timesADay', lang)} footer={tr('timesADayHint', lang)}>
            <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 12 }}>
              <IconButton icon="minus" size={44} iconSize={24} background={t.screen} color={times > 1 ? t.foreground : t.iconMuted} onPress={() => setTimes(Math.max(1, times - 1))} />
              <T size="headline" weight="bold" color={t.foreground} textAlign="center" layout={{ flex: 1 }}>{digits(times, lang)}</T>
              <IconButton icon="plus" size={44} iconSize={24} background={t.screen} color={times < 24 ? t.foreground : t.iconMuted} onPress={() => setTimes(Math.min(24, times + 1))} />
            </View>
          </Section>

          <Section title={tr('repeat', lang)}>
            <View layout={{ padding: 12, gap: 12 }}>
              <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {week.order.map((wd) => {
                  const on = (days & (1 << wd)) !== 0
                  return (
                    <Pressable
                      key={wd}
                      onPress={() => setDays(days ^ (1 << wd))}
                      haptic="selection"
                      pressScale={0.88}
                      layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                      style={{ background: on ? accent : t.screen, cornerRadius: 22 }}
                    >
                      <T size="caption" weight="semibold" color={on ? '#ffffff' : (week.weekend & (1 << wd)) !== 0 ? t.holiday : t.secondary} numberOfLines={1}>
                        {WEEKDAYS_SHORT[lang][wd]!.slice(0, lang === 'ne' ? 4 : 2)}
                      </T>
                    </Pressable>
                  )
                })}
              </View>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label={tr('justThisDay', lang)} surface={t.screen} active={days === 0} onPress={() => setDays(0)} />
                <Chip label={tr('everyDay', lang)} surface={t.screen} active={days === EVERY_DAY} onPress={() => setDays(EVERY_DAY)} />
                {presets.work !== 0 && presets.off !== 0 && (
                  <>
                    <Chip label={presets.workLabel} surface={t.screen} active={days === presets.work} onPress={() => setDays(presets.work)} />
                    <Chip label={presets.offLabel} surface={t.screen} active={days === presets.off} onPress={() => setDays(presets.off)} />
                  </>
                )}
              </View>
            </View>
          </Section>

          <Section title={tr('icon', lang)}>
            {/* Eight equal columns: the grid fills the card edge to edge at any width. */}
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', padding: 8 }}>
              {ROUTINE_ICONS.map((name) => {
                const on = name === icon
                return (
                  <Pressable key={name} onPress={() => setIcon(name)} haptic="selection" pressScale={0.86} layout={{ width: '12.5%', height: 48, padding: 2 }}>
                    <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} style={{ background: on ? `${accent}26` : undefined, cornerRadius: 12 }}>
                      <Icon name={name} size={26} color={on ? accent : t.iconMuted} />
                    </View>
                  </Pressable>
                )
              })}
            </View>
            <Separator />
            <View layout={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}>
              {ROUTINE_COLORS.map((c, i) => (
                <Pressable key={c} onPress={() => setColor(i)} haptic="selection" pressScale={0.86} layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                  <View layout={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }} style={{ background: c, cornerRadius: 15 }}>
                    {i === color && <Icon name="check" size={22} color="#ffffff" />}
                  </View>
                </Pressable>
              ))}
            </View>
          </Section>

          {!anytime && <Section>
            <Pressable onPress={() => setRemind(!remind)} haptic="selection" pressScale={0.99} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 56 }}>
              <Icon name="alarm" size={24} color={t.iconMuted} />
              <T weight="medium" color={t.foreground} layout={{ flex: 1 }}>{tr('notifyAtStart', lang)}</T>
              <Toggle on={remind} color={accent} />
            </Pressable>
          </Section>}

          {existing !== undefined && (
            <Button label={tr('delete', lang)} tone="danger" icon="trash" onPress={() => { if (saved.current) return; saved.current = true; nav.goBack(); deleteRoutineWithUndo(existing.id, lang) }} />
          )}
        </ScrollViewContent>
      </ScrollView>
    </Page>
  )
}

function TimeRow({ label, value, onPress, muted, onClear }: { label: string; value: string; onPress: () => void; muted?: boolean; onClear?: () => void }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable onPress={onPress} haptic="light" pressScale={0.98} layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: onClear !== undefined ? 4 : 16, minHeight: 60 }}>
        <T weight="medium" color={t.secondary} layout={{ flex: 1 }}>{label}</T>
        <T size="headline" weight="bold" color={muted === true ? t.muted : t.foreground}>{value}</T>
        <Icon name="chevron-right" size={22} color={t.iconMuted} />
      </Pressable>
      {/* Clears the end: a moment, not a block. A sibling, so it never opens the picker. */}
      {onClear !== undefined && <IconButton icon="x" size={44} iconSize={20} color={t.iconMuted} onPress={onClear} />}
    </View>
  )
}

/** A switch drawn in the app's style; the whole row is the touch target. */
function Toggle({ on, color }: { on: boolean; color: string }) {
  const t = useTheme()
  return (
    <View layout={{ width: 58, height: 34, padding: 3, alignItems: on ? 'flex-end' : 'flex-start' }} style={{ background: on ? color : t.toggleOff, cornerRadius: 17 }}>
      <View layout={{ width: 28, height: 28 }} style={{ background: '#ffffff', cornerRadius: 14, boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: '#0000002e' }] }} />
    </View>
  )
}
