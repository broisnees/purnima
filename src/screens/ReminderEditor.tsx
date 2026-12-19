/**
 * Add or edit a reminder. Two ways to say when: by date (a day in the calendar, then how it
 * repeats) or by tithi (pick the tithi itself, as a shraddha or a tithi birthday is kept, with no
 * need to know which day it falls on). Either can ring as an alarm.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, ScrollView, ScrollViewContent, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { tithiName } from '../lib/astro'
import { dateToDay, dayToAd, todayDay } from '../lib/bs'
import { adLabel, bsLabel, formatTime, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, LUNAR_MONTHS, WEEKDAYS_SHORT, digits, relativeDays, tr, type Lang, type StringKey } from '../lib/i18n'
import { addMonths, inRange, monthModel, monthOf, type MonthRef } from '../lib/month'
import { parseQuickAdd, type Repeat } from '../lib/nlp'
import { occurrences } from '../lib/recur'
import { amantaFromPatro, lunarRepeatPhrase, patroMonth, tithiDays, tithiKey, type LunarTarget, type TithiMode } from '../lib/tithiRepeat'
import { LEADS, addReminder, deleteWithUndo, getReminder, updateReminder } from '../state/reminders'
import { useSettings } from '../state/settings'
import { useWeek } from '../state/week'
import { Button, Header, IconButton, Page, Section, Segmented, Separator, Toggle, useKeyboard } from '../ui/components'
import { haptic } from '../ui/feedback'
import { Icon, type IconName } from '../ui/Icon'
import { MoonGlyph } from '../ui/MoonGlyph'
import { pickTime } from '../ui/pickTime'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme } from '../ui/theme'
import { REPEAT_KEY } from './Reminders'
import type { RootNav, RootRoutes } from './routes'

type Kind = 'date' | 'tithi'
type DateRepeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

const DATE_REPEATS: readonly { value: DateRepeat; key: StringKey }[] = [
  { value: 'none', key: 'once' },
  { value: 'daily', key: 'everyDay' },
  { value: 'weekly', key: 'everyWeek' },
  { value: 'monthly', key: 'everyMonth' },
  { value: 'yearly', key: 'everyYear' },
]
const OFTEN: readonly { value: TithiMode; key: StringKey; hint: StringKey; icon: IconName }[] = [
  { value: 'year', key: 'everyYear', hint: 'oftenYearHint', icon: 'calendar-event' },
  { value: 'month', key: 'everyMonth', hint: 'oftenMonthHint', icon: 'moon' },
  { value: 'paksha', key: 'everyPaksha', hint: 'oftenPakshaHint', icon: 'repeat' },
]
const TITHI_REPEAT: Record<TithiMode, Repeat> = { year: 'yearlyTithi', month: 'monthlyTithi', paksha: 'pakshaTithi' }

/** One tap fills in what each usual tithi reminder needs; the title only if I have not typed one. */
const TEMPLATES: readonly { key: StringKey; icon: IconName; mode: TithiMode; tithi?: number }[] = [
  { key: 'tplShraddha', icon: 'candle', mode: 'year' },
  { key: 'tplBirthday', icon: 'cake', mode: 'year' },
  { key: 'tplEkadashi', icon: 'flame', mode: 'paksha', tithi: 10 },
  { key: 'tplPurnima', icon: 'moon', mode: 'month', tithi: 14 },
  { key: 'tplAunsi', icon: 'moon', mode: 'month', tithi: 29 },
]

/** One-tap times for the usual parts of the day; anything else goes through the picker. */
const PRESETS = [
  { h: 5, key: 'earlyMorning' },
  { h: 7, key: 'morning' },
  { h: 12, key: 'noon' },
  { h: 18, key: 'evening' },
  { h: 20, key: 'night' },
] as const

function defaultTime(day: number): { h: number; m: number } {
  const now = new Date()
  if (day !== todayDay()) return { h: 9, m: 0 }
  // The next round quarter hour at least 30 minutes away.
  const t = new Date(now.getTime() + 30 * 60000)
  const m = Math.ceil(t.getMinutes() / 15) * 15
  return m === 60 ? { h: (t.getHours() + 1) % 24, m: 0 } : { h: t.getHours(), m }
}

function atDay(day: number, hour: number, minute: number): number {
  const a = dayToAd(day)
  return new Date(a.y, a.m - 1, a.d, hour, minute, 0, 0).getTime()
}

function toDateRepeat(r: Repeat): { repeat: DateRepeat; cal?: 'bs' | 'ad' } {
  switch (r) {
    case 'monthlyBs': return { repeat: 'monthly', cal: 'bs' }
    case 'monthlyAd': return { repeat: 'monthly', cal: 'ad' }
    case 'yearlyBs': return { repeat: 'yearly', cal: 'bs' }
    case 'yearlyAd': return { repeat: 'yearly', cal: 'ad' }
    case 'daily':
    case 'weekly': return { repeat: r }
    default: return { repeat: 'none' }
  }
}

function fromDateRepeat(r: DateRepeat, cal: 'bs' | 'ad'): Repeat {
  if (r === 'monthly') return cal === 'bs' ? 'monthlyBs' : 'monthlyAd'
  if (r === 'yearly') return cal === 'bs' ? 'yearlyBs' : 'yearlyAd'
  return r
}

export function ReminderEditor({ route }: { route: { params: RootRoutes['Reminder'] } }) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { lang, primary } = useSettings()
  const existing = route.params.id !== undefined ? getReminder(route.params.id) : undefined
  const keyboard = useKeyboard((inset) => inset)

  const initial = useMemo(() => {
    if (existing !== undefined) {
      const d = new Date(existing.at)
      return { title: existing.title, day: dateToDay(d), h: d.getHours(), m: d.getMinutes(), repeat: existing.repeat }
    }
    const parsed = route.params.text !== undefined ? parseQuickAdd(route.params.text) : null
    if (parsed !== null && parsed.at !== null) {
      const d = new Date(parsed.at)
      return { title: parsed.title, day: dateToDay(d), h: d.getHours(), m: d.getMinutes(), repeat: parsed.repeat }
    }
    const day = route.params.day ?? todayDay()
    const tm = defaultTime(day)
    return { title: parsed?.title ?? route.params.text ?? '', day, h: tm.h, m: tm.m, repeat: parsed?.repeat ?? ('none' as Repeat) }
  }, [])
  const initialTithi = initial.repeat.endsWith('Tithi')
  const initialDate = toDateRepeat(initial.repeat)

  const [title, setTitle] = useState(initial.title)
  const [kind, setKind] = useState<Kind>(initialTithi || route.params.tithi === true ? 'tithi' : 'date')
  const [day, setDay] = useState(initial.day)
  const [hour, setHour] = useState(initial.h)
  const [minute, setMinute] = useState(initial.m)
  const [dateRepeat, setDateRepeat] = useState<DateRepeat>(initialDate.repeat)
  const [cal, setCal] = useState<'bs' | 'ad'>(initialDate.cal ?? primary)
  const [target, setTarget] = useState<LunarTarget>(() => existing?.lunar ?? tithiKey(initial.day))
  const [mode, setMode] = useState<TithiMode>(initial.repeat === 'monthlyTithi' ? 'month' : initial.repeat === 'pakshaTithi' ? 'paksha' : 'year')
  const [alarm, setAlarm] = useState(existing?.alarm === true)
  const [before, setBefore] = useState<readonly number[]>(existing?.before ?? [])
  const toggleBefore = (lead: number) => setBefore((b) => (b.includes(lead) ? b.filter((x) => x !== lead) : [...b, lead].sort((x, y) => x - y)))
  const leadLabel = (lead: number) => tr(`lead${lead}` as StringKey, lang)
  const input = useRef<TextInputRef>(null)

  useEffect(() => {
    // Only an empty new reminder starts typing; a prefilled one is about picking the time.
    if (existing === undefined && initial.title.trim() === '') setTimeout(() => input.current?.focus(), 250)
  }, [])

  const today = todayDay()
  const repeat: Repeat = kind === 'tithi' ? TITHI_REPEAT[mode] : fromDateRepeat(dateRepeat, cal)
  // A tithi reminder starts on the next day that keeps its tithi.
  const anchorDay = useMemo(() => (kind === 'tithi' ? tithiDays(target, mode, today, 1)[0] ?? today : day), [kind, target, mode, today, day])
  const at = atDay(anchorDay, hour, minute)
  const past = at <= Date.now() && repeat === 'none'
  const upcoming = useMemo(
    () => (repeat === 'none' ? [at] : occurrences(at, repeat, Math.min(at - 1, Date.now()), 3, kind === 'tithi' ? target : undefined).filter((ms) => ms > Date.now())),
    [at, repeat, kind, target],
  )

  const dayText = (d: number) => `${weekdayName(d, lang)}, ${primary === 'bs' ? bsLabel(d, lang, true) : adLabel(d, lang, true)}`
  const summary = kind === 'tithi' ? lunarRepeatPhrase(target, mode, lang) : repeat === 'none' ? dayText(day) : `${dayText(day)} · ${tr(REPEAT_KEY[repeat], lang)}`

  const saved = useRef(false)
  const save = () => {
    const name = title.trim()
    if (name === '') {
      haptic('warning')
      input.current?.focus()
      return
    }
    // A double tap on the check saves once (idempotent), then leaves.
    if (saved.current) return
    saved.current = true
    const lunar = kind === 'tithi' ? target : undefined
    if (existing === undefined) addReminder(name, at, repeat, { lunar, alarm, before })
    else updateReminder(existing.id, { title: name, at, repeat, lunar, alarm, before })
    haptic('success')
    nav.goBack()
  }

  const chooseTime = () => {
    void pickTime(hour, minute).then((mins) => {
      if (mins < 0) return
      setHour(Math.floor(mins / 60))
      setMinute(mins % 60)
      haptic('selection')
    })
  }

  const applyTemplate = (tpl: (typeof TEMPLATES)[number]) => {
    const name = tr(tpl.key, lang)
    const typed = title.trim()
    if (typed === '' || TEMPLATES.some((x) => tr(x.key, lang) === typed)) {
      setTitle(name)
      input.current?.setText(name)
    }
    setMode(tpl.mode)
    if (tpl.tithi !== undefined) setTarget((x) => ({ tithi: tpl.tithi!, month: x.month }))
    if (hour === initial.h && minute === initial.m && existing === undefined) { setHour(7); setMinute(0) }
  }

  const header = (
    <Header
      title={existing === undefined ? tr('addReminder', lang) : tr('reminder', lang)}
      leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />}
      actions={<IconButton icon="check" onPress={save} haptic={false} background={t.primary} color={t.onPrimary} size={40} iconSize={20} />}
    />
  )

  return (
    <Page header={header}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false} onScroll={() => { if (keyboard > 0) void Keyboard.dismiss({ animated: true }) }}>
        <ScrollViewContent layout={{ padding: 16, gap: 18, paddingBottom: 32 + keyboard }}>
          <View layout={{ paddingHorizontal: 16, paddingVertical: 6, minHeight: 56, justifyContent: 'center' }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
            <TextInput ref={input} defaultValue={initial.title} placeholder={tr('remindMe', lang)} onTextChanged={(c) => setTitle(c.text)} layout={{ height: 48 }} />
          </View>

          <Segmented
            options={[{ value: 'date' as Kind, label: tr('byDate', lang) }, { value: 'tithi' as Kind, label: tr('byTithi', lang) }]}
            value={kind}
            onChange={setKind}
          />

          {/* What I chose, in words, and when it next rings. */}
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }} style={{ background: past ? t.dangerSoft : t.primarySoft, cornerRadius: 18 }}>
            {kind === 'tithi'
              ? <MoonGlyph tithi={target.tithi} size={34} dark={t.dark} />
              : <Icon name={alarm ? 'alarm' : 'bell'} size={22} color={past ? t.danger : t.primaryText} />}
            <View layout={{ flex: 1, gap: 2 }}>
              <T weight="bold" color={past ? t.danger : t.primaryText} numberOfLines={2}>{`${summary} · ${formatTime(at, lang)}`}</T>
              {before.length > 0 && (
                <T size="footnote" weight="medium" color={t.foreground} numberOfLines={1}>{tr('alsoBefore', lang, before.map(leadLabel).join(', '))}</T>
              )}
              {kind === 'tithi' && upcoming[0] !== undefined && (
                <T size="sm" color={t.foreground} numberOfLines={1}>{`${tr('nextOn', lang)}: ${dayText(dateToDay(new Date(upcoming[0])))} · ${relativeDays(dateToDay(new Date(upcoming[0])) - today, lang)}`}</T>
              )}
              {kind === 'tithi' && upcoming.length > 1 && (
                <T size="footnote" color={t.secondary} numberOfLines={1}>{`${tr('thenOn', lang)}: ${upcoming.slice(1).map((ms) => (primary === 'bs' ? bsLabel(dateToDay(new Date(ms)), lang, true) : adLabel(dateToDay(new Date(ms)), lang, true))).join(' · ')}`}</T>
              )}
            </View>
          </View>

          {kind === 'date'
            ? <DatePart lang={lang} day={day} onDay={setDay} allowPast={dateRepeat !== 'none'} />
            : <TithiPart lang={lang} target={target} mode={mode} onTarget={setTarget} onMode={setMode} onTemplate={applyTemplate} />}

          <Section title={tr('time', lang)}>
            {/* The time itself, large; tap it for the phone's own time picker. */}
            <Pressable onPress={chooseTime} haptic="light" pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 72 }}>
              <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 12 }}>
                <Icon name="clock" size={22} color={t.primaryText} />
              </View>
              <T size={28} weight="bold" color={t.foreground} layout={{ flex: 1 }} numberOfLines={1}>{formatTime(at, lang)}</T>
              <T size="sm" weight="semibold" color={t.primaryText}>{lang === 'ne' ? 'बदल्नुहोस्' : 'Change'}</T>
            </Pressable>
            <Separator />
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
              {PRESETS.map((p) => (
                <ChoiceChip
                  key={p.h}
                  label={`${tr(p.key, lang)} · ${formatTime(new Date(2000, 0, 1, p.h, 0).getTime(), lang)}`}
                  on={hour === p.h && minute === 0}
                  onPress={() => { setHour(p.h); setMinute(0) }}
                />
              ))}
            </View>
          </Section>

          {kind === 'date' && (
            <Section title={tr('repeat', lang)}>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
                {DATE_REPEATS.map((r) => (
                  <ChoiceChip key={r.value} label={tr(r.key, lang)} on={dateRepeat === r.value} onPress={() => setDateRepeat(r.value)} />
                ))}
              </View>
              {(dateRepeat === 'monthly' || dateRepeat === 'yearly') && (
                <View layout={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                  <Segmented
                    options={[{ value: 'bs' as const, label: `${tr('bsShort', lang)} ${tr('followCalendar', lang)}` }, { value: 'ad' as const, label: `${tr('adShort', lang)} ${tr('followCalendar', lang)}` }]}
                    value={cal}
                    onChange={setCal}
                  />
                </View>
              )}
            </Section>
          )}

          <Section title={tr('remindBefore', lang)} footer={tr('remindBeforeHint', lang)}>
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
              {LEADS.map((lead) => (
                <ChoiceChip key={lead} label={leadLabel(lead)} on={before.includes(lead)} onPress={() => toggleBefore(lead)} />
              ))}
            </View>
          </Section>

          <Section>
            <Pressable onPress={() => setAlarm(!alarm)} haptic="selection" pressScale={0.99} layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 68 }}>
              <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} style={{ background: alarm ? t.primarySoft : t.selected, cornerRadius: 12 }}>
                <Icon name="alarm" size={22} color={alarm ? t.primaryText : t.secondary} />
              </View>
              <View layout={{ flex: 1, gap: 2 }}>
                <T weight="semibold" color={t.foreground}>{tr('ringAsAlarm', lang)}</T>
                <T size="footnote" color={t.secondary}>{tr('ringAsAlarmHint', lang)}</T>
              </View>
              <Toggle value={alarm} onChange={setAlarm} />
            </Pressable>
          </Section>

          {existing !== undefined && (
            <Button label={tr('delete', lang)} tone="danger" icon="trash" onPress={() => { if (saved.current) return; saved.current = true; nav.goBack(); deleteWithUndo(existing.id, lang) }} />
          )}
        </ScrollViewContent>
      </ScrollView>
    </Page>
  )
}

/** A month of days to pick from. Past days are open for repeats (a birth date) and for finding a tithi. */
function DatePart({ lang, day, onDay, allowPast, title }: { lang: Lang; day: number; onDay: (d: number) => void; allowPast: boolean; title?: string }) {
  const t = useTheme()
  const { primary } = useSettings()
  const week = useWeek()
  const [month, setMonth] = useState<MonthRef>(() => monthOf(day, primary))
  const model = useMemo(() => monthModel(month, primary, week.start, week.weekend), [month, primary, week])
  const months = primary === 'bs' ? BS_MONTHS[lang] : AD_MONTHS[lang]
  const today = todayDay()
  const cell = 44
  return (
    <Section title={title ?? tr('date', lang)} trailing={
      <View layout={{ flexDirection: 'row' }}>
        <IconButton icon="chevron-left" size={44} iconSize={20} onPress={() => { const n = addMonths(month, -1); if (inRange(n, primary)) setMonth(n) }} />
        <IconButton icon="chevron-right" size={44} iconSize={20} onPress={() => { const n = addMonths(month, 1); if (inRange(n, primary)) setMonth(n) }} />
      </View>
    }>
      <View layout={{ padding: 8, alignItems: 'center' }}>
        <T weight="semibold" color={t.foreground} layout={{ paddingVertical: 6 }}>{`${months[month.m - 1]} ${digits(month.y, lang)}`}</T>
        <View layout={{ flexDirection: 'row' }}>
          {week.order.map((wd, i) => (
            <T key={i} size="caption" weight="medium" color={(week.weekend & (1 << wd)) !== 0 ? t.holiday : t.secondary} textAlign="center" layout={{ width: cell }} numberOfLines={1}>{WEEKDAYS_SHORT[lang][wd]!}</T>
          ))}
        </View>
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', width: cell * 7 }}>
          {model.cells.map((c, i) => {
            const on = c.day === day
            const disabled = c.day < today && !allowPast
            return (
              <Pressable key={i} disabled={disabled} haptic="selection" pressScale={0.88} onPress={() => onDay(c.day)} layout={{ width: cell, height: cell, padding: 2 }}>
                <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} style={{ background: on ? t.primary : c.day === today ? t.selected : undefined, cornerRadius: 20 }}>
                  <T weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : disabled || !c.inMonth ? t.muted : c.weekend ? t.holiday : t.foreground}>{digits(c.num, lang)}</T>
                </View>
              </Pressable>
            )
          })}
        </View>
      </View>
    </Section>
  )
}

/** Pick the tithi itself: how often, the lunar month (yearly), the paksha and the tithi. */
function TithiPart({ lang, target, mode, onTarget, onMode, onTemplate }: {
  lang: Lang
  target: LunarTarget
  mode: TithiMode
  onTarget: (x: LunarTarget) => void
  onMode: (m: TithiMode) => void
  onTemplate: (tpl: (typeof TEMPLATES)[number]) => void
}) {
  const t = useTheme()
  const [finding, setFinding] = useState(false)
  const [found, setFound] = useState(todayDay())
  const krishna = target.tithi >= 15
  const shown = patroMonth(target)
  const setPaksha = (k: boolean) => {
    const tithi = (target.tithi % 15) + (k ? 15 : 0)
    // Keep the month as the patro names it while the paksha changes.
    onTarget({ tithi, month: amantaFromPatro(shown, tithi) })
  }
  return (
    <View layout={{ gap: 18 }}>
      <Section title={tr('quickStart', lang)}>
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }}>
          {TEMPLATES.map((tpl) => (
            <Pressable key={tpl.key} onPress={() => onTemplate(tpl)} haptic="selection" pressScale={0.94}
              layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12 }}
              style={{ background: t.screen, cornerRadius: 20 }}>
              <Icon name={tpl.icon} size={16} color={t.primaryText} />
              <T size="sm" weight="medium" color={t.foreground}>{tr(tpl.key, lang)}</T>
            </Pressable>
          ))}
        </View>
      </Section>

      {/* Full rows rather than a three-way switch: each says what it is for, and nothing is cut off. */}
      <Section title={tr('howOften', lang)}>
        {OFTEN.map((o, i) => {
          const on = mode === o.value
          return (
            <View key={o.value}>
              {i > 0 && <Separator inset={66} />}
              <Pressable onPress={() => onMode(o.value)} haptic="selection" pressScale={0.99}
                layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: 64 }}>
                <View layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }} style={{ background: on ? t.primary : t.selected, cornerRadius: 12 }}>
                  <Icon name={o.icon} size={20} color={on ? t.onPrimary : t.secondary} />
                </View>
                <View layout={{ flex: 1, gap: 2 }}>
                  <T weight={on ? 'bold' : 'semibold'} color={t.foreground}>{tr(o.key, lang)}</T>
                  <T size="footnote" color={t.secondary}>{tr(o.hint, lang)}</T>
                </View>
                <View layout={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2 }} style={{ background: on ? t.primary : undefined, borderColor: t.iconMuted, cornerRadius: 11 }}>
                  {on && <Icon name="check" size={14} color={t.onPrimary} />}
                </View>
              </Pressable>
            </View>
          )
        })}
      </Section>

      {mode === 'year' && (
        <Section title={tr('lunarMonthPick', lang)}>
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', padding: 8 }}>
            {LUNAR_MONTHS[lang].map((name, i) => {
              const on = shown === i + 1
              return (
                <View key={i} layout={{ width: '33.333%', padding: 4 }}>
                  <Pressable onPress={() => onTarget({ tithi: target.tithi, month: amantaFromPatro(i + 1, target.tithi) })} haptic="selection" pressScale={0.94}
                    layout={{ minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}
                    style={{ background: on ? t.primary : t.screen, cornerRadius: 14 }}>
                    <T size="sm" weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : t.foreground} numberOfLines={1}>{name}</T>
                  </Pressable>
                </View>
              )
            })}
          </View>
        </Section>
      )}

      <Section title={tr('tithiLabel', lang)}>
        {mode !== 'paksha' && (
          <View layout={{ padding: 12, paddingBottom: 4 }}>
            <Segmented
              options={[{ value: 0, label: `${tr('shukla', lang)} ${tr('paksha', lang)}` }, { value: 1, label: `${tr('krishna', lang)} ${tr('paksha', lang)}` }]}
              value={krishna ? 1 : 0}
              onChange={(v) => setPaksha(v === 1)}
            />
          </View>
        )}
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', padding: 8 }}>
          {Array.from({ length: 15 }, (_, i) => {
            const tithi = mode === 'paksha' ? i : (krishna ? 15 : 0) + i
            const on = target.tithi % 15 === i
            // In "both pakshas" the last one is Purnima and Aunsi together.
            const name = mode === 'paksha' && i === 14 ? `${tithiName(14, lang === 'ne')} / ${tithiName(29, lang === 'ne')}` : tithiName(tithi, lang === 'ne')
            return (
              <View key={i} layout={{ width: '33.333%', padding: 4 }}>
                <Pressable onPress={() => onTarget({ tithi: mode === 'paksha' ? i : tithi, month: amantaFromPatro(shown, tithi) })} haptic="selection" pressScale={0.94}
                  layout={{ minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 }}
                  style={{ background: on ? t.primary : t.screen, cornerRadius: 14 }}>
                  <MoonGlyph tithi={tithi} size={20} dark={on ? !t.dark : t.dark} />
                  <T size="caption" weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : t.foreground} numberOfLines={1}>{name}</T>
                </Pressable>
              </View>
            )
          })}
        </View>
        <Separator />
        <Pressable onPress={() => setFinding(!finding)} haptic="selection" layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 }}>
          <Icon name="calendar-event" size={20} color={t.primaryText} />
          <T weight="medium" color={t.primaryText} layout={{ flex: 1 }}>{tr('fromADate', lang)}</T>
          <View style={{ rotate: finding ? 180 : 0 }}>
            <Icon name="chevron-down" size={18} color={t.iconMuted} />
          </View>
        </Pressable>
      </Section>

      {finding && (
        <View layout={{ gap: 8 }}>
          <DatePart lang={lang} day={found} allowPast onDay={(d) => { setFound(d); const k = tithiKey(d); onTarget({ tithi: k.tithi, month: k.month }) }} title={tr('fromADateHint', lang)} />
        </View>
      )}
    </View>
  )
}

function ChoiceChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Pressable
      onPress={onPress}
      haptic="selection"
      pressScale={0.9}
      layout={{ minHeight: 40, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' }}
      style={{ background: on ? t.primary : t.screen, cornerRadius: 20 }}
    >
      <T size="sm" weight={on ? 'bold' : 'medium'} color={on ? t.onPrimary : t.foreground}>{label}</T>
    </Pressable>
  )
}

export type { Lang }
