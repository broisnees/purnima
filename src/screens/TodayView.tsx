import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, ScrollView, ScrollViewContent, View, useSafeAreaInsets, type ViewRef,
} from 'nitro-ui-renderer'
import { localSunriseMs, localSunsetMs, KARANA_EN, KARANA_NE, NAKSHATRA_EN, NAKSHATRA_NE, YOGA_EN, YOGA_NE, limbs, tithiName } from '../lib/astro'
import { dayToAd, dayToBs, dayToMs, weekday } from '../lib/bs'
import { patroDate } from '../lib/tithiRepeat'
import { eventsOn } from '../lib/remote'
import { formatTime, weekdayName } from '../lib/format'
import { AD_MONTHS, BS_MONTHS, WEEKDAYS_SHORT, digits, tr, type Lang } from '../lib/i18n'
import { completeWithUndo, remindersBetween, type Reminder } from '../state/reminders'
import { Chip, Header, IconButton, Page, Section, Separator, SplitPage, TodayPill } from '../ui/components'
import { ViewButton } from '../ui/ViewSwitch'
import { TithiSchedule } from '../ui/TithiSchedule'
import { WeatherChip } from '../ui/WeatherCard'
import { useSettings } from '../state/settings'
import { dayStatus, isWeekend, useWeek, weekOf } from '../state/week'
import { useRoutineShown, useRoutinesOn } from '../state/routines'
import { useCalendarDataVersion } from '../state/sync'
import { DetailsRow, EventPill, RoutineSection, WorkDayButton } from '../ui/CalendarBits'
import { Celebration } from '../ui/Celebration'
import { moodFor } from '../lib/season'
import { occasionOn } from '../lib/occasions'
import { playEffect } from '../ui/Effects'
import { haptic } from '../ui/feedback'
import { explain } from '../ui/ExplainSheet'
import { Icon, type IconName } from '../ui/Icon'
import { SPRING, project, heading } from '../ui/motion'
import { DayStrip } from '../ui/DayStrip'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { RAIL, useWindow } from '../ui/window'
import { RADIUS, useTheme } from '../ui/theme'

/**
 * The calm opening view: what day it is, in both calendars, its tithi and any festival, and
 * nothing else unless you ask. Swipe the date to step a day; long-press it to add a reminder.
 */
const FESTIVE_IDS = new Set(['dashain', 'tihar', 'newyear', 'holi', 'christmas'])
/** Festival drifts already shown this session, so reopening the Day view does not replay them. */
const played = new Set<string>()

export function TodayView({
  today, lang, primary, remindersVersion, onSearch, onAdd, onRoutineNew, onOpen, onRoutine,
}: {
  today: number
  lang: Lang
  primary: 'bs' | 'ad'
  remindersVersion: number
  onSearch: () => void
  onAdd: (day: number) => void
  onRoutineNew: (day: number) => void
  onOpen: (id: string) => void
  onRoutine: (id: string) => void
}) {
  const t = useTheme()
  const [day, setDay] = useState(today)
  const isToday = day === today
  const syncVersion = useCalendarDataVersion()

  const festivals = useMemo(() => eventsOn(day), [day, syncVersion])
  const routines = useRoutinesOn(day)
  const reminders = useMemo<Reminder[]>(() => {
    void remindersVersion
    return remindersBetween(dayToMs(day), dayToMs(day + 1))
  }, [day, remindersVersion])

  // The big date is in the primary calendar; the other calendar sits underneath it.
  const bs = dayToBs(day)
  const ad = dayToAd(day)
  const big = primary === 'bs' && bs !== null ? bs.d : ad.d
  const monthYear = primary === 'bs' && bs !== null
    ? `${BS_MONTHS[lang][bs.m - 1]} ${digits(bs.y, lang)}`
    : `${AD_MONTHS[lang][ad.m - 1]} ${digits(ad.y, lang)}`
  const other = primary === 'bs'
    ? `${AD_MONTHS[lang][ad.m - 1]} ${digits(ad.d, lang)}, ${digits(ad.y, lang)}`
    : bs === null ? '' : `${BS_MONTHS[lang][bs.m - 1]} ${digits(bs.d, lang)}, ${digits(bs.y, lang)}`
  const { lunar, paksha, full, tithi } = patroDate(day, lang)
  const holiday = festivals.some((f) => f.holiday)
  const w = useWeek()
  const dayOff = isWeekend(w, day)
  const status = dayStatus(w, day)
  const accent = holiday || dayOff ? t.holiday : t.primary
  // The day's mood (a festival, else the season) marks the card's corner; tapping it lets the mood
  // drift across the card. A festival plays it once by itself per app session, unless turned off.
  const { celebrate, showRoutines, dayDetails } = useSettings()
  const routineShown = useRoutineShown()
  const win = useWindow()
  const insets = useSafeAreaInsets()
  const occasion = useMemo(() => occasionOn(day), [day])
  const mood = useMemo(() => moodFor(day, festivals), [day, festivals])
  const [play, setPlay] = useState(0)
  useEffect(() => {
    // An occasion with a full-screen effect plays from Home; the card's own drift is for the rest.
    if (occasion?.effect !== undefined) return
    if (!celebrate || mood === undefined || !FESTIVE_IDS.has(mood.id) || played.has(`${day}:${mood.id}`)) return
    played.add(`${day}:${mood.id}`)
    setPlay((n) => n + 1)
  }, [day, mood, celebrate, occasion])
  const week = useMemo(() => weekOf(w, day), [day, w])

  // Swipe the date card to step a day, with the same slide-out / spring-in as the month grid.
  const hero = useRef<ViewRef>(null)
  const busy = useRef(false)
  const step = (dir: number, target?: number) => {
    const v = hero.current
    if (v === null || busy.current) return
    busy.current = true
    const width = v.getFrame().width
    v.animate(0.1, AnimationCurve.EaseIn, () => { v.setTranslation(-dir * width * 0.25, 0, 0); v.opacity = 0 }).startAnimation()
    setTimeout(() => {
      setDay((d) => target ?? d + dir)
      haptic('selection')
      v.setTranslation(dir * width * 0.25, 0, 0)
      v.animateSpring(SPRING.settle[0], SPRING.settle[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      setTimeout(() => { busy.current = false }, 120)
    }, 100)
  }
  const stepRef = useRef(step)
  stepRef.current = step
  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = heading(r, v)
      return Math.abs(x) > Math.abs(y) * 1.2
    }
    p.onPan = (r, v) => {
      const width = v.getFrame().width || 1
      const dx = r.translation(v).x
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        if (busy.current) return
        v.setTranslation(dx, 0, 0)
        v.opacity = 1 - Math.min(0.4, Math.abs(dx) / width)
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const landing = dx + project(r.velocity(v).x, 0.99)
      if (r.state === GestureRecognizerState.Ended && Math.abs(landing) > width * 0.25 && Math.sign(landing) === Math.sign(dx)) {
        stepRef.current(dx < 0 ? 1 : -1)
      } else {
        v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      }
    }
    return p
  }, [])

  const header = (
    <View>
      <Header
        title={isToday ? tr('today', lang) : weekdayName(day, lang)}
        actions={
          <>
            {!isToday && <Chip compact label={tr('today', lang)} onPress={() => step(today > day ? 1 : -1, today)} />}
            <IconButton icon="search" size={44} onPress={onSearch} />
            <ViewButton view="day" lang={lang} />
          </>
        }
      />
      <WeatherChip lang={lang} />
    </View>
  )

  const leaf = (
    <>
          <View ref={hero} gestureRecognizers={[pan]}>
            <Pressable
              onPress={() => {}}
              onLongPress={() => onAdd(day)}
              pressScale={0.985}
              layout={{ overflow: 'hidden' }}
              style={{
                // Flat, like every other card: no drop shadow.
                background: t.groupedCard,
                cornerRadius: RADIUS.card,
              }}
            >
              {/* A wall-calendar leaf: the weekday in the day's colour, then the date. */}
              <View layout={{ alignItems: 'center', paddingTop: 22, paddingBottom: 24, paddingHorizontal: 20 }}>
                <T size="sm" weight="semibold" color={accent} numberOfLines={1}>
                  {[weekdayName(day, lang), isToday ? tr('today', lang) : '', status === 'worked' ? tr('workingDay', lang) : ''].filter(Boolean).join(' · ')}
                </T>
                <T size={112} weight="bold" color={holiday || dayOff ? t.holiday : t.foreground} textAlign="center" numberOfLines={1}>
                  {digits(big, lang)}
                </T>
                <T size="headline" weight="semibold" color={t.foreground} textAlign="center">{monthYear}</T>
                <T size="sm" color={t.secondary} textAlign="center" layout={{ marginTop: 2 }}>{other}</T>
                {festivals.map((f) => <EventPill key={f.id ?? f.en} f={f} lang={lang} />)}
                {status !== 'normal' && <View layout={{ marginTop: 14 }}><WorkDayButton day={day} status={status} lang={lang} /></View>}
              </View>
              {occasion?.effect !== undefined ? (
                <Pressable onPress={() => { if (celebrate) playEffect(occasion, lang) }} haptic="light" pressScale={0.85}
                  layout={{ position: 'absolute', top: 6, right: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={occasion.icon} size={24} color={occasion.color} />
                </Pressable>
              ) : mood !== undefined && (
                <>
                  <Celebration icon={mood.icon} color={mood.color} play={play} />
                  <Pressable onPress={() => { if (celebrate) setPlay((n) => n + 1) }} haptic="light" pressScale={0.85}
                    layout={{ position: 'absolute', top: 6, right: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={mood.icon} size={24} color={mood.color} />
                  </Pressable>
                </>
              )}
            </Pressable>
          </View>

          {/* Days scroll freely, one at a time, like the timeline; tap one to look at it. */}
          <DayStrip
            day={day} today={today} lang={lang} primary={primary} dark={t.dark}
            isRed={(d) => isWeekend(w, d)}
            dot={(d) => (d === today && d !== day ? t.primary : undefined)}
            dotKey={`${syncVersion}:${JSON.stringify(w)}`}
            onPick={(d) => { if (d !== day) step(d > day ? 1 : -1, d) }}
          />
    </>
  )
  const rest = (
    <>
          <View layout={{ flexDirection: 'row', gap: 12 }}>
            <Tile onPress={() => explain({ kind: 'tithi', tithi: tithi }, lang)} icon="moon" label={`${tr('tithiLabel', lang)} · ${lunar}`} value={tithiName(tithi, lang === 'ne')} sub={`${paksha} ${tr('paksha', lang)}`} />
            <Tile icon="sunrise" label={tr('sunLabel', lang)} value={formatTime(localSunriseMs(day), lang)} sub={`${tr('setsAt', lang)} ${formatTime(localSunsetMs(day), lang)}`} />
          </View>

          <DetailsRow lang={lang} />
          {dayDetails && <TithiSchedule day={day} primary={primary} lang={lang} />}
          {dayDetails && <PanchangCard day={day} lang={lang} line={full} />}

          {showRoutines && <RoutineSection routines={routines} day={day} lang={lang} onOpen={onRoutine} />}

          {reminders.length > 0 && (
            <Section title={tr('remindersToday', lang)}>
              {reminders.map((r, i) => (
                <View key={r.id}>
                  {i > 0 && <Separator inset={58} />}
                  <Pressable onPress={() => onOpen(r.id)} pressScale={0.98} layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 16, minHeight: 56 }}>
                    <Pressable onPress={() => completeWithUndo(r.id, lang)} haptic="success" pressScale={0.8} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="circle" size={26} color={t.iconMuted} />
                    </Pressable>
                    <T weight="medium" color={t.foreground} numberOfLines={1} layout={{ flex: 1 }}>{r.title}</T>
                    <T size="sm" color={t.secondary}>{formatTime(r.at, lang)}</T>
                  </Pressable>
                </View>
              ))}
            </Section>
          )}

          <View layout={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              onPress={() => onAdd(day)}
              haptic="light"
              pressScale={0.97}
              layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14 }}
              style={{ background: t.groupedCard, cornerRadius: 16 }}
            >
              <Icon name="bell" size={22} color={t.primaryText} />
              <T size="sm" weight="semibold" color={t.foreground} numberOfLines={1}>{tr('addReminder', lang)}</T>
            </Pressable>
            {routineShown && <Pressable
              onPress={() => onRoutineNew(day)}
              haptic="light"
              pressScale={0.97}
              layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14 }}
              style={{ background: t.groupedCard, cornerRadius: 16 }}
            >
              <Icon name="alarm" size={22} color={t.primaryText} />
              <T size="sm" weight="semibold" color={t.foreground} numberOfLines={1}>{tr('addRoutine', lang)}</T>
            </Pressable>}
          </View>
    </>
  )
  const pill = !isToday && <TodayPill label={tr('today', lang)} onPress={() => step(today > day ? 1 : -1, today)} />

  // Sideways the date stays on the left while the rest of the day scrolls beside it.
  if (win.wide) {
    return (
      <SplitPage
        leftWidth={Math.round((win.w - RAIL) * 0.48)}
        header={header}
        left={
          <View layout={{ flex: 1 }}>
            <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              <ScrollViewContent layout={{ padding: 16, gap: 14 }}>{leaf}</ScrollViewContent>
            </ScrollView>
            {pill}
          </View>
        }
      >
        <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 4, gap: 14, paddingBottom: 24 + insets.bottom }}>{rest}</ScrollViewContent>
        </ScrollView>
      </SplitPage>
    )
  }

  return (
    <Page header={header}>
      <View layout={{ flex: 1 }}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ padding: 16, gap: 14, paddingBottom: 72 }}>
          {leaf}
          {rest}
        </ScrollViewContent>
      </ScrollView>
      {pill}
      </View>
    </Page>
  )
}

function Tile({ icon, label, value, sub, sub2, onPress }: { icon: IconName; label: string; value: string; sub: string; sub2?: string; onPress?: () => void }) {
  const t = useTheme()
  return (
    <Pressable onPress={onPress ?? (() => {})} disabled={onPress === undefined} pressScale={0.97} layout={{ flex: 1, padding: 16, gap: 4 }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={icon} size={20} color={t.iconMuted} />
        <T size="caption" weight="semibold" color={t.secondary} numberOfLines={1}>{label}</T>
      </View>
      <T size="headline" weight="bold" color={t.foreground} numberOfLines={1}>{value}</T>
      <T size="caption" color={t.secondary} numberOfLines={1}>{sub}</T>
      {sub2 !== undefined && <T size="caption" color={t.secondary} numberOfLines={1}>{sub2}</T>}
    </Pressable>
  )
}

/** The day's panchang in one card: lunar month, paksha and tithi, then yoga, karana and nakshatra at sunrise. */
function PanchangCard({ day, lang, line }: { day: number; lang: Lang; line: string }) {
  const t = useTheme()
  const l = useMemo(() => limbs(day), [day])
  const ne = lang === 'ne'
  const cells: readonly [string, string][] = [
    [tr('yoga', lang), (ne ? YOGA_NE : YOGA_EN)[l.yoga]!],
    [tr('karana', lang), (ne ? KARANA_NE : KARANA_EN)[l.karana]!],
    [tr('nakshatra', lang), (ne ? NAKSHATRA_NE : NAKSHATRA_EN)[l.nakshatra]!],
  ]
  return (
    <View layout={{ padding: 16, gap: 12 }} style={{ background: t.groupedCard, cornerRadius: 20 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="sparkles" size={20} color={t.iconMuted} />
        <T size="caption" weight="semibold" color={t.secondary}>{tr('panchang', lang)}</T>
      </View>
      <T size="headline" weight="bold">{line}</T>
      {/* Full-width rows, never three narrow tiles: names like Uttara Bhadrapada and Vishkambha
          always show whole, wrapping if they must. */}
      <View style={{ background: t.card, cornerRadius: 14 }}>
        {cells.map(([label, value], i) => (
          <View key={label}>
            {i > 0 && <View layout={{ height: 1, marginLeft: 14 }} style={{ background: t.separator }} />}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 }}>
              <T size="sm" color={t.secondary} layout={{ width: 88 }}>{label}</T>
              <T weight="semibold" textAlign="end" layout={{ flex: 1 }}>{value}</T>
            </View>
          </View>
        ))}
      </View>
    </View>
  )
}
