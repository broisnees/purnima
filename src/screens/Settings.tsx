import { applyHolidayAlerts } from '../state/holidayAlerts'
import { AppIconPicker } from '../ui/AppIconPicker'
import { useMemo, type ReactNode } from 'react'
import { MoonGlobe } from 'app-moonglobe'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import { DEFAULT_SERVER } from '../config'
import { todayDay } from '../lib/bs'
import { WEEKDAYS, WEEKDAYS_SHORT, digits, plural, tr, type Lang, type StringKey } from '../lib/i18n'
import { monthModel, monthOf } from '../lib/month'
import { agenda } from '../state/agenda'
import {
  allReminders, requestBatteryExemption, requestNotifications, sendTestReminder, useAlarmHealth,
} from '../state/reminders'
import { presentExactAlarmSheet, presentNotificationSheet, presentUpdateReadySheet } from '../ui/PermissionSheet'
import { allRoutines } from '../state/routines'
import {
  DEFAULT_CELLS, DEFAULT_TIMELINE, getSettings, updateCells, updateSettings, updateTimeline, useSettings, type CellPrefs, type LabelStyle, type Settings,
} from '../state/settings'
import { publishesWeek, useWeek } from '../state/week'
import { followedOrgs, getSyncStatus, resetCursors, serverUrl, syncNow, useSyncVersion } from '../state/sync'
import { VIEWS } from '../ui/ViewSwitch'
import { TimelinePreview } from './Timeline'
import { OccasionsPage } from './Occasions'
import { WallpaperPicker } from '../ui/WallpaperPicker'
import { Button, Header, IconButton, Page, Row, Section, Segmented, Separator, SwitchRow, StepSlider, Toggle } from '../ui/components'
import { DayCell, decorate } from '../ui/DayCell'
import { isIOS } from '../ui/feedback'
import { Pressable } from '../ui/Pressable'
import { Icon, IconSetContext, type IconName, type IconSet } from '../ui/Icon'
import { BODY_SIZES, FONT_NAMES, T } from '../ui/T'
import { openFontSheet } from '../ui/FontSheet'
import { SheetHost } from '../ui/Sheet'
import { showToast } from '../ui/toast'
import { PALETTES, RADIUS, useTheme, type PaletteId } from '../ui/theme'
import type { RootNav, RootRoutes, SettingsPageId } from './routes'
import { setWeatherEnabled, useWeather } from '../state/weather'
import { moonNow, openSaverSettings, startMoonSaver } from '../state/moonSaver'
import { appVersion, checkForUpdateNow } from '../state/appUpdate'
import { Platform } from 'nitro-ui-core'


/** A value at the end of a row, before its chevron. */
function Value({ text, color }: { text: string; color?: string }) {
  const t = useTheme()
  return <T size="sm" color={color ?? t.secondary} numberOfLines={1} layout={{ flexShrink: 1, maxWidth: 160 }}>{text}</T>
}

function host(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
}

/** Settings home: rounded groups of rows, each opening a page, as in T3 Code's mobile app. */
export function SettingsScreen() {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const s = useSettings()
  const week = useWeek()
  const health = useAlarmHealth()
  const { lang } = s
  useSyncVersion()
  const followed = followedOrgs()
  const ok = health.notifications && health.exact && health.unrestricted
  const open = (page: SettingsPageId) => nav.push('SettingsPage', { page })
  const cellsDefault = JSON.stringify(s.cells) === JSON.stringify(DEFAULT_CELLS)
  const offDays = week.order.filter((d) => (week.weekend & (1 << d)) !== 0).map((d) => WEEKDAYS_SHORT[lang][d]!).join(', ')

  const row = (page: SettingsPageId | (() => void), icon: IconName, label: string, value?: ReactNode) => (
    <Row icon={icon} iconColor={t.foreground} iconBackground={NO_TILE} label={label} trailing={value} chevron
      onPress={typeof page === 'function' ? page : () => open(page)} />
  )

  return (
    <Page header={<Header title={tr('settings', lang)} leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />} />}>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ padding: 16, gap: 22, paddingBottom: 40 }}>
          <Section title={tr('calendar', lang)}>
            {row('calendarView', VIEWS.find((v) => v.value === s.calView)!.icon, tr('calendarView', lang), <Value text={tr(VIEWS.find((v) => v.value === s.calView)!.label, lang)} />)}
            <Separator inset={74} />
            {row('dayCells', 'layout-grid', tr('dayCells', lang), <Value text={tr(cellsDefault ? 'defaultValue' : 'custom', lang)} />)}
            <Separator inset={74} />
            {row('timeline', 'layout-list', tr('timelineLook', lang), <Value text={tr(JSON.stringify(s.timeline) === JSON.stringify(DEFAULT_TIMELINE) ? 'defaultValue' : 'custom', lang)} />)}
            <Separator inset={74} />
            {row('week', 'calendar-time', tr('week', lang), <Value text={offDays} />)}
            <Separator inset={74} />
            {row(() => nav.navigate('Calendars'), 'building-community', tr('calendarsIFollow', lang), <Value text={followed.length > 0 ? digits(followed.length, lang) : tr('none', lang)} />)}
          </Section>
          <Section title={tr('app', lang)}>
            {row('appearance', 'palette', tr('appearance', lang), <Value text={tr(s.theme, lang)} />)}
            <Separator inset={74} />
            {row('saver', 'moon-stars', tr('saver', lang))}
            <Separator inset={74} />
            {row('language', 'language', tr('language', lang), <Value text={lang === 'ne' ? 'नेपाली' : 'English'} />)}
            <Separator inset={74} />
            {row('notifications', 'bell-ringing', tr('notifications', lang), <Value text={tr(ok ? 'on' : 'needsAttention', lang)} color={ok ? undefined : t.warning} />)}
          </Section>
          <Section title={tr('data', lang)}>
            {row('storage', 'database', tr('storage', lang), <Value text={tr('onThisPhone', lang)} />)}
          </Section>
          <Section title={tr('about', lang)}>
            {row('about', 'info-circle', tr('version', lang), <Value text={appVersion()} />)}
            <Separator inset={74} />
            {Platform.OS === 'android' && (
              <>
                {row(() => checkForUpdateNow(() => lang, presentUpdateReadySheet), 'cloud-download', tr('updCheck', lang))}
                <Separator inset={74} />
              </>
            )}
            {row('licenses', 'book', tr('licenses', lang))}
          </Section>
        </ScrollViewContent>
      </ScrollView>
    </Page>
  )
}

/** Settings rows show a bare monochrome icon; the tile keeps its width so labels and separators stay aligned. */
const NO_TILE = '#00000000'


const TITLES: Record<SettingsPageId, StringKey> = {
  calendarView: 'calendarView', dayCells: 'dayCells', timeline: 'timelineLook', week: 'week', appearance: 'appearance', language: 'language',
  notifications: 'notifications', storage: 'storage', about: 'about', licenses: 'licenses', occasions: 'occasions', saver: 'saver',
}

/** One Settings sub-page. */
export function SettingsPageScreen({ route }: { route: { params: RootRoutes['SettingsPage'] } }) {
  const nav = useNavigation<RootNav>()
  const { page } = route.params
  const { lang } = useSettings()
  return (
    <Page header={<Header title={tr(TITLES[page], lang)} leading={<IconButton icon="arrow-left" onPress={() => nav.goBack()} />} />}>
      {page === 'dayCells' ? <DayCellsPage lang={lang} /> : page === 'timeline' ? <TimelinePage lang={lang} /> : page === 'occasions' ? <OccasionsPage lang={lang} /> : (
        <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ padding: 16, gap: 22, paddingBottom: 40 }}>
            <PageBody page={page} lang={lang} />
          </ScrollViewContent>
        </ScrollView>
      )}
      <SheetHost overlay />
    </Page>
  )
}

function PageBody({ page, lang }: { page: SettingsPageId; lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  switch (page) {
    case 'calendarView':
      return (
        <>
          <Section title={tr('calendarView', lang)} footer={tr('calendarViewHint', lang)}>
            <View layout={{ padding: 8 }}>
              <Segmented options={VIEWS.map((v) => ({ value: v.value, label: tr(v.label, lang) }))} value={s.calView} onChange={(v) => updateSettings({ calView: v })} />
            </View>
          </Section>
          <Section title={tr('primaryCalendar', lang)}>
            <View layout={{ padding: 8 }}>
              <Segmented options={[{ value: 'bs', label: tr('calBs', lang) }, { value: 'ad', label: tr('calAd', lang) }] as const} value={s.primary} onChange={(v) => updateSettings({ primary: v })} />
            </View>
          </Section>
        </>
      )
    case 'week':
      return <WeekSection lang={lang} weekFrom={s.weekFrom} orgs={followedOrgs()} />
    case 'appearance':
      return (
        <>
          <TextSection lang={lang} />
          <Section title={tr('appearance', lang)}>
            <View layout={{ padding: 8 }}>
              <Segmented options={[{ value: 'system', label: tr('system', lang) }, { value: 'light', label: tr('light', lang) }, { value: 'dark', label: tr('dark', lang) }] as const} value={s.theme} onChange={(v) => updateSettings({ theme: v })} />
            </View>
            <Separator />
            <PalettePicker lang={lang} value={s.palette} />
            <Separator />
            <OccasionsRow lang={lang} />
            <Separator />
            <WeatherToggle lang={lang} />
            <Separator />
            <SwitchRow label={tr('fadePast', lang)} description={tr('fadePastHint', lang)} value={s.fadePast} onChange={(v) => updateSettings({ fadePast: v })} />
            <Separator />
            <SwitchRow label={tr('showRoutines', lang)} description={tr('showRoutinesHint', lang)} value={s.showRoutines} onChange={(v) => updateSettings({ showRoutines: v })} />
          </Section>
          {!isIOS() && (
            <Section title={tr('dayBadge', lang)} footer={tr('dayBadgeHint', lang)}>
              <View layout={{ padding: 8 }}>
                <Segmented options={[{ value: 'off', label: tr('off', lang) }, { value: 'nepali', label: '४' }, { value: 'latin', label: '4' }] as const}
                  value={s.dayBadge} onChange={(v) => { if (v !== 'off') void requestNotifications(); updateSettings({ dayBadge: v }) }} />
              </View>
            </Section>
          )}
          <AppIconPicker lang={lang} />
          <WallpaperPicker lang={lang} />
          <Section title={tr('yearWidget', lang)}>
            <View layout={{ padding: 16 }}>
              <T size="sm" color={t.secondary}>{tr('yearWidgetHelp', lang)}</T>
            </View>
          </Section>
        </>
      )
    case 'language':
      return (
        <>
        <Section title={tr('language', lang)}>
          <View layout={{ padding: 8 }}>
            <Segmented options={[{ value: 'en', label: 'English' }, { value: 'ne', label: 'नेपाली' }] as const} value={lang} onChange={(v) => updateSettings({ lang: v })} />
          </View>
        </Section>
        <Section title={tr('fonts', lang)} footer={tr('fontsHint', lang)}>
          <FontRows lang={lang} />
        </Section>
        </>
      )
    case 'notifications':
      return <NotificationsPage lang={lang} />
    case 'saver':
      return <SaverPage lang={lang} />
    case 'storage':
      return <StoragePage lang={lang} />
    case 'about':
      return (
        <Section title={tr('about', lang)}>
          <View layout={{ padding: 16, gap: 6 }}>
            <T weight="semibold" color={t.foreground}>{`Purnima ${appVersion()}`}</T>
            <T size="sm" color={t.secondary}>{tr('festivalsNote', lang)}</T>
            <T size="sm" color={t.secondary}>{tr('privacyNote', lang)}</T>
          </View>
        </Section>
      )
    case 'licenses':
      return <LicensesPage lang={lang} />
    case 'dayCells':
    case 'timeline':
      return null
  }
}

/** The calendar's busiest week this month, drawn with the live settings above the controls. */
function DayCellsPage({ lang }: { lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  const week = useWeek()
  const p = s.cells
  const today = useMemo(todayDay, [])
  const model = useMemo(() => monthModel(monthOf(today, s.primary), s.primary, week.start, week.weekend), [today, s.primary, week])
  const marks = useMemo(() => agenda(model.cells[0]!.day, model.cells[model.cells.length - 1]!.day, s.showRoutines), [model, s.showRoutines])
  // A real week from this month: the one with the most events, so every setting shows its effect.
  const start = useMemo(() => {
    let best = 0
    let bestScore = -1
    for (let r = 0; r < model.cells.length; r += 7) {
      let score = 0
      for (let i = r; i < r + 7; i++) {
        const c = model.cells[i]!
        if (!c.inMonth) continue
        score += Math.min(2, c.events.length) * 2 + (c.tithi === 14 || c.tithi === 29 ? 1 : 0) + (c.day === today ? 1 : 0)
      }
      if (score > bestScore) { best = r; bestScore = score }
    }
    return best
  }, [model, today])
  const cells = model.cells.slice(start, start + 7)
  const decos = cells.map((c) => decorate(c, p, lang, t, marks.has(c.day)))
  const noop = () => {}
  const styles = [
    { value: 'text', label: tr('styleText', lang) }, { value: 'dot', label: tr('styleDot', lang) }, { value: 'none', label: tr('styleNone', lang) },
  ] as const
  const styleRow = (key: 'festivals' | 'orgs' | 'tithi', label: StringKey, icon: IconName) => (
    <Section title={tr(label, lang)}>
      <View layout={{ padding: 8, gap: 8 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 4 }}>
          <Icon name={icon} size={22} color={t.iconMuted} />
          <T size="sm" color={t.secondary} layout={{ flex: 1 }}>{tr(`${key}StyleHint` as StringKey, lang)}</T>
        </View>
        <Segmented options={styles} value={p[key]} onChange={(v: LabelStyle) => updateCells({ [key]: v } as Partial<CellPrefs>)} />
      </View>
    </Section>
  )
  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10 }} style={{ background: t.screen }}>
        <View style={{ background: t.groupedCard, cornerRadius: 20 }} layout={{ paddingVertical: 8, paddingHorizontal: 2 }}>
          <View layout={{ flexDirection: 'row', paddingBottom: 2 }}>
            {cells.map((c) => (
              <T key={c.day} size="caption" weight="semibold" color={(week.weekend & (1 << ((((c.day + 4) % 7) + 7) % 7))) !== 0 ? t.holiday : t.secondary} textAlign="center" layout={{ width: '14.2857%' }} numberOfLines={1}>
                {WEEKDAYS_SHORT[lang][(((c.day + 4) % 7) + 7) % 7]!}
              </T>
            ))}
          </View>
          <View layout={{ flexDirection: 'row' }}>
            {cells.map((c, i) => (
              <DayCell key={c.day} cell={c} deco={decos[i]!} other={p.other} width="14.2857%" edge={i % 7 === 6} last={i >= decos.length - 7} lang={lang} theme={t} today={c.day === today} selected={false} past={s.fadePast && c.day < today} onSelect={noop} onLong={noop} />
            ))}
          </View>
        </View>
        <T size="footnote" color={t.secondary} textAlign="center" layout={{ paddingTop: 8 }}>{tr('previewHint', lang)}</T>
      </View>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 6, gap: 22, paddingBottom: 40 }}>
          {styleRow('festivals', 'cellFestivals', 'confetti')}
          {styleRow('orgs', 'cellOrgs', 'building-community')}
          <Section title={tr('cellTithi', lang)}>
            <View layout={{ padding: 8, gap: 8 }}>
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 4 }}>
                <Icon name="moon" size={22} color={t.iconMuted} />
                <T size="sm" color={t.secondary} layout={{ flex: 1 }}>{tr('tithiStyleHint', lang)}</T>
              </View>
              <Segmented options={styles} value={p.tithi} onChange={(v: LabelStyle) => updateCells({ tithi: v })} />
            </View>
            {p.tithi !== 'none' && (
              <>
                <Separator />
                <SwitchRow label={tr('tithiKeyOnly', lang)} description={tr('tithiKeyOnlyHint', lang)} value={p.tithiKeyOnly} onChange={(v) => updateCells({ tithiKeyOnly: v })} />
              </>
            )}
          </Section>
          <Section>
            <SwitchRow icon="calendar" label={tr('cellOther', lang)} description={tr('cellOtherHint', lang)} value={p.other} onChange={(v) => updateCells({ other: v })} />
            <Separator inset={74} />
            <SwitchRow icon="circle" label={tr('cellDots', lang)} description={tr('cellDotsHint', lang)} value={p.dots} onChange={(v) => updateCells({ dots: v })} />
          </Section>
          <Section>
            <Row label={tr('resetCells', lang)} labelColor={t.primaryText} onPress={() => updateSettings({ cells: DEFAULT_CELLS })} />
          </Section>
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

/** Timeline look and content, with three real days drawn live above the controls. */
function TimelinePage({ lang }: { lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  const week = useWeek()
  const p = s.timeline
  const today = useMemo(todayDay, [])
  const model = useMemo(() => monthModel(monthOf(today, s.primary), s.primary, week.start, week.weekend), [today, s.primary, week])
  const marks = useMemo(() => agenda(model.first, model.last, s.showRoutines), [model, s.showRoutines])
  // Three days around today, kept inside the month so the preview always has rows.
  const from = Math.max(model.first, Math.min(today - 1, model.last - 2))
  const toggle = (label: StringKey, hint: StringKey | undefined, value: boolean, set: (v: boolean) => void, icon?: IconName) => (
    <Row icon={icon} iconColor={t.foreground} iconBackground="#00000000" label={tr(label, lang)} description={hint !== undefined ? tr(hint, lang) : undefined}
      trailing={<Toggle value={value} onChange={set} />} onPress={() => set(!value)} />
  )
  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10 }} style={{ background: t.screen }}>
        <View style={{ background: t.groupedCard, cornerRadius: 20 }} layout={{ paddingBottom: 10, overflow: 'hidden' }}>
          <TimelinePreview model={model} from={from} to={from + 2} today={today} selected={today} lang={lang} primary={s.primary} fadePast={s.fadePast}
            agendaDays={marks} prefs={p} dark={t.dark} />
        </View>
        <T size="footnote" color={t.secondary} textAlign="center" layout={{ paddingTop: 8 }}>{tr('previewHint', lang)}</T>
      </View>
      <ScrollView layout={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingTop: 6, gap: 22, paddingBottom: 40 }}>
          <Section title={tr('tlLayout', lang)}>
            <View layout={{ padding: 8, gap: 8 }}>
              <Segmented options={[{ value: 'left', label: tr('tlLeft', lang) }, { value: 'right', label: tr('tlRight', lang) }] as const}
                value={p.side} onChange={(v) => updateTimeline({ side: v })} />
              <Segmented options={[{ value: 'comfortable', label: tr('tlComfortable', lang) }, { value: 'compact', label: tr('tlCompact', lang) }] as const}
                value={p.density} onChange={(v) => updateTimeline({ density: v })} />
            </View>
            <Separator />
            {toggle('tlTile', 'tlTileHint', p.tile, (v) => updateTimeline({ tile: v }))}
            <Separator />
            {toggle('tlLarge', 'tlLargeHint', p.large, (v) => updateTimeline({ large: v }))}
          </Section>
          <Section title={tr('tlSecondLine', lang)}>
            {toggle('cellOther', undefined, p.other, (v) => updateTimeline({ other: v }), 'calendar')}
            <Separator inset={74} />
            {toggle('cellTithi', undefined, p.tithi, (v) => updateTimeline({ tithi: v }), 'moon')}
            <Separator inset={74} />
            {toggle('tlPaksha', undefined, p.paksha, (v) => updateTimeline({ paksha: v }), 'moon-stars')}
          </Section>
          <Section title={tr('tlShow', lang)}>
            {toggle('cellFestivals', undefined, p.festivals, (v) => updateTimeline({ festivals: v }), 'confetti')}
            <Separator inset={74} />
            {toggle('cellOrgs', undefined, p.orgs, (v) => updateTimeline({ orgs: v }), 'building-community')}
            <Separator inset={74} />
            {toggle('tlItems', undefined, p.items, (v) => updateTimeline({ items: v }), 'bell')}
            <Separator inset={74} />
            {toggle('tlBusyOnly', 'tlBusyOnlyHint', p.busyOnly, (v) => updateTimeline({ busyOnly: v }), 'list-check')}
          </Section>
          <Section>
            <Row label={tr('resetCells', lang)} labelColor={t.primaryText} onPress={() => updateSettings({ timeline: DEFAULT_TIMELINE })} />
          </Section>
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

function NotificationsPage({ lang }: { lang: Lang }) {
  const t = useTheme()
  const health = useAlarmHealth()
  const ok = health.notifications && health.exact && health.unrestricted
  const status = (good: boolean) => <Icon name={good ? 'circle-check' : 'chevron-right'} size={24} color={good ? t.success : t.iconMuted} />
  return (
    <>
    <Section title={tr('reliability', lang)} footer={ok ? tr('allGood', lang) : undefined}>
      <Row icon="bell-ringing" iconColor={health.notifications ? t.success : t.danger} iconBackground={NO_TILE}
        label={tr(health.notifications ? 'notifOn' : 'notifOff', lang)}
        description={health.notifications ? undefined : tr('notifOffBody', lang)} trailing={status(health.notifications)}
        onPress={health.notifications ? undefined : () => presentNotificationSheet(lang)} />
      <Separator inset={74} />
      <Row icon="alarm" iconColor={health.exact ? t.success : t.warning} iconBackground={NO_TILE}
        label={tr(health.exact ? 'exactOn' : 'exactOff', lang)}
        description={health.exact ? undefined : tr('exactOffBody', lang)} trailing={status(health.exact)}
        onPress={health.exact ? undefined : () => presentExactAlarmSheet(lang)} />
      <Separator inset={74} />
      <Row icon="battery-charging" iconColor={health.unrestricted ? t.success : t.warning} iconBackground={NO_TILE}
        label={tr(health.unrestricted ? 'batteryOk' : 'batteryOn', lang)}
        description={health.unrestricted ? undefined : tr('batteryOnBody', lang)} trailing={status(health.unrestricted)}
        onPress={health.unrestricted ? undefined : requestBatteryExemption} />
      <Separator inset={74} />
      <Row icon="bell" iconColor={t.foreground} iconBackground={NO_TILE} label={tr('testReminder', lang)} chevron
        onPress={() => sendTestReminder(tr('testTitle', lang), tr('testBody', lang))} />
    </Section>
    <HolidayAlertsSection lang={lang} />
    </>
  )
}

/** Off, public holidays, or every festival: a notification the evening before. */
function HolidayAlertsSection({ lang }: { lang: Lang }) {
  const t = useTheme()
  const { holidayAlerts } = useSettings()
  const pick = (v: Settings['holidayAlerts']) => {
    if (v === holidayAlerts) return
    updateSettings({ holidayAlerts: v })
    applyHolidayAlerts()
  }
  const options: readonly { v: Settings['holidayAlerts']; key: StringKey; icon: IconName }[] = [
    { v: 'off', key: 'alertsOff', icon: 'x' },
    { v: 'holidays', key: 'alertsHolidays', icon: 'flag' },
    { v: 'all', key: 'alertsAll', icon: 'confetti' },
  ]
  return (
    <Section title={tr('holidayAlertsTitle', lang)} footer={tr('holidayAlertsFooter', lang)}>
      {options.map((o, i) => (
        <View key={o.v}>
          {i > 0 && <Separator inset={74} />}
          <Row icon={o.icon} iconColor={t.foreground} iconBackground={NO_TILE} label={tr(o.key, lang)}
            trailing={holidayAlerts === o.v ? <Icon name="check" size={24} color={t.primaryText} /> : undefined}
            onPress={() => pick(o.v)} />
        </View>
      ))}
    </Section>
  )
}

/** Text size on a stepped track and the font, with a live sample above them. */
const ICON_SETS: readonly { readonly id: IconSet; readonly label: StringKey }[] = [
  { id: 'tabler', label: 'iconsTabler' }, { id: 'huge', label: 'iconsHuge' },
]
const ICON_PREVIEW: readonly IconName[] = ['calendar', 'bell', 'star', 'moon', 'settings']

/** Two cards, each drawing a few icons in its own set. */
function IconSetPicker({ lang, value }: { lang: Lang; value: IconSet }) {
  const t = useTheme()
  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10 }}>
      <T>{tr('icons', lang)}</T>
      <View layout={{ flexDirection: 'row', gap: 10 }}>
        {ICON_SETS.map((o) => {
          const on = o.id === value
          return (
            <Pressable key={o.id} onPress={() => updateSettings({ iconSet: o.id })} haptic="selection" pressScale={0.97}
              layout={{ flex: 1, padding: 12, gap: 10, borderWidth: 1.5 }}
              style={{ background: on ? t.primarySoft : t.selected, cornerRadius: RADIUS.card - 6, borderColor: on ? t.primary : t.selected }}>
              <IconSetContext.Provider value={o.id}>
                <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  {ICON_PREVIEW.map((n) => <Icon key={n} name={n} size={21} color={on ? t.primaryText : t.foreground} />)}
                </View>
              </IconSetContext.Provider>
              <T size="sm" weight="semibold" color={on ? t.primaryText : t.secondary}>{tr(o.label, lang)}</T>
            </Pressable>
          )
        })}
      </View>
      <T size="sm" color={t.secondary}>{tr('iconsHint', lang)}</T>
    </View>
  )
}

/** The body size the Large and easy switch sets. */
const EASY_SIZE = 20

function TextSection({ lang }: { lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  const at = Math.max(0, BODY_SIZES.indexOf(s.textSize as (typeof BODY_SIZES)[number]))
  return (
    <Section title={tr('text', lang)}>
      {/* One switch for anyone who finds the text small, before the finer controls. */}
      <SwitchRow label={tr('easyView', lang)} description={tr('easyViewHint', lang)} value={s.textSize >= EASY_SIZE} onChange={(v) => updateSettings({ textSize: v ? EASY_SIZE : 16 })} />
      <Separator />
      <View layout={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14, gap: 4 }}>
        <T size="headline">{tr('textSample', lang)}</T>
        <T size="sm" color={t.secondary}>{tr('textSampleHint', lang)}</T>
      </View>
      <Separator />
      <View layout={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, gap: 12 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 }}>
          <Icon name="text-size" size={24} color={t.icon} />
          <T layout={{ flex: 1 }} numberOfLines={1}>{tr('textSize', lang)}</T>
          <T color={t.secondary} numberOfLines={1}>{`${digits(s.textSize, lang)} pt`}</T>
        </View>
        <StepSlider count={BODY_SIZES.length} index={at} onChange={(i) => updateSettings({ textSize: BODY_SIZES[i]! })}
          leading={<T size={13} family="dm-sans" color={t.secondary} weight="semibold">A</T>}
          trailing={<T size={22} family="dm-sans" color={t.secondary} weight="semibold">A</T>} />
      </View>
      <Separator />
      <FontRows lang={lang} />
      <Separator />
      <IconSetPicker lang={lang} value={s.iconSet} />
    </Section>
  )
}

/** The moon screensaver: start it, choose how it turns and what it says, and hand it to Android. */
function SaverPage({ lang }: { lang: Lang }) {
  const s = useSettings()
  const tithi = useMemo(moonNow, [])
  return (
    <>
      <View layout={{ alignItems: 'center', padding: 20, gap: 16 }} style={{ background: '#000000', cornerRadius: RADIUS.group }}>
        <MoonGlobe tithi={tithi} layout={{ width: 260, height: 260 }} />
        <T color="#d6d8e2" textAlign="center">{tr('saverHint', lang)}</T>
      </View>
      <Button icon="moon-stars" label={tr('saverStart', lang)} onPress={startMoonSaver} />
      <Section title={tr('saverTurn', lang)}>
        <View layout={{ padding: 8 }}>
          <Segmented options={[{ value: 'auto', label: tr('saverAuto', lang) }, { value: 'portrait', label: tr('saverPortrait', lang) }, { value: 'landscape', label: tr('saverLandscape', lang) }] as const}
            value={s.saverTurn} onChange={(v) => updateSettings({ saverTurn: v })} />
        </View>
      </Section>
      <Section>
        <SwitchRow label={tr('saverClock', lang)} description={tr('saverClockHint', lang)} value={s.saverClock} onChange={(v) => updateSettings({ saverClock: v })} />
        {!isIOS() && (
          <>
            <Separator />
            <Row label={tr('saverSystem', lang)} description={tr('saverSystemHint', lang)} chevron
              onPress={() => void openSaverSettings().then((ok) => { if (!ok) showToast(tr('saverSystemMissing', lang)) })} />
          </>
        )}
      </Section>
    </>
  )
}

/** The two font choices: one for English (and everything when Nepali is Same), one for Nepali text. */
function FontRows({ lang }: { lang: Lang }) {
  const t = useTheme()
  const s = useSettings()
  return (
    <>
      <Pressable onPress={() => openFontSheet(lang)} haptic="selection" pressScale={0.99}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 }}>
        <T size={18} weight="semibold" color={t.icon} family="dm-sans" layout={{ width: 32 }} textAlign="center" numberOfLines={1}>Aa</T>
        <T layout={{ flex: 1 }} numberOfLines={1}>{tr('fontEn', lang)}</T>
        <T family={s.font} color={t.secondary} numberOfLines={1}>{FONT_NAMES[s.font]}</T>
        <Icon name="chevron-right" size={22} color={t.iconMuted} />
      </Pressable>
      <Separator />
      {/* Nepali text can take its own face: DM Sans for English with Mukta for नेपाली, say. */}
      <Pressable onPress={() => openFontSheet(lang, true)} haptic="selection" pressScale={0.99}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 }}>
        <T size={18} weight="semibold" color={t.icon} family="mukta" layout={{ width: 32 }} textAlign="center" numberOfLines={1}>क</T>
        <T layout={{ flex: 1 }} numberOfLines={1}>{tr('fontNe', lang)}</T>
        <T family={s.fontNe === 'same' ? s.font : s.fontNe} color={t.secondary} numberOfLines={1}>{s.fontNe === 'same' ? tr('fontNeSameShort', lang) : FONT_NAMES[s.fontNe]}</T>
        <Icon name="chevron-right" size={22} color={t.iconMuted} />
      </Pressable>
    </>
  )
}

/** Opens the Occasions page: occasion themes, effects and a preview of each. */
function OccasionsRow({ lang }: { lang: Lang }) {
  const nav = useNavigation<RootNav>()
  const s = useSettings()
  return <Row icon="confetti" iconBackground={NO_TILE} label={tr('occasions', lang)} description={tr(s.occasionTheme ? 'occasionsOn' : 'occasionsOff', lang)} onPress={() => nav.push('SettingsPage', { page: 'occasions' })} />
}

/** Colour themes as swatches, four to a row; the ring marks the one in use. */
function PalettePicker({ lang, value }: { lang: Lang; value: PaletteId }) {
  const t = useTheme()
  return (
    <View layout={{ paddingHorizontal: 8, paddingTop: 12, paddingBottom: 8, gap: 4 }}>
      <T size="footnote" weight="semibold" color={t.secondary} layout={{ paddingHorizontal: 8 }}>{tr('colorTheme', lang)}</T>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {PALETTES.map((p) => {
          const on = p.id === value
          return (
            <Pressable key={p.id} onPress={() => updateSettings({ palette: p.id })} haptic="selection" pressScale={0.94}
              layout={{ width: '25%', alignItems: 'center', gap: 6, paddingVertical: 10 }}>
              <View layout={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 2 }}
                style={{ cornerRadius: 24, borderColor: on ? t.foreground : '#00000000' }}>
                <View layout={{ width: 38, height: 38 }}
                  style={{ cornerRadius: 19, background: { type: 'linear-gradient', colors: [p.swatch[0], p.swatch[0], p.swatch[1], p.swatch[1]], locations: [0, 0.5, 0.5, 1], start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } }} />
              </View>
              <T size="caption" weight={on ? 'semibold' : 'medium'} color={on ? t.foreground : t.secondary} numberOfLines={1}>{p.name[lang]}</T>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function StoragePage({ lang }: { lang: Lang }) {
  const t = useTheme()
  useSyncVersion()
  const status = getSyncStatus()
  const line = status.syncing ? tr('syncing', lang) : status.error !== '' ? tr('offline', lang) : `${tr('syncedAt', lang)} ${status.lastSync === 0 ? '-' : new Date(status.lastSync).toLocaleString()}`
  const followed = followedOrgs()
  const events = followed.reduce((n, f) => n + f.events, 0)
  const count = (n: number) => <Value text={digits(n, lang)} />
  return (
    <>
    <Section title={tr('onThisPhone', lang)} footer={tr('privacyNote', lang)}>
      <Row icon="bell" label={tr('reminders', lang)} trailing={count(allReminders().length)} />
      <Separator inset={74} />
      <Row icon="list-check" label={tr('routine', lang)} trailing={count(allRoutines().length)} />
      <Separator inset={74} />
      <Row icon="building-community" label={tr('calendarsIFollow', lang)} description={plural(events, 'event', lang)} trailing={count(followed.length)} />
    </Section>
    <Section>
      <Row icon="cloud-download" iconColor={t.foreground} iconBackground={NO_TILE} label={tr('syncNow', lang)} description={line} onPress={() => void syncNow(true)} />
    </Section>
    </>
  )
}

const LICENSES: readonly { name: string; by: string; license: string }[] = [
  { name: 'NitroUI', by: 'nitro-ui-renderer, nitro-ui-navigation, nitro-mmkv', license: 'MIT' },
  { name: 'React', by: 'Meta Platforms, Inc.', license: 'MIT' },
  { name: 'Play In-App Updates (Android)', by: 'Google LLC', license: 'Play Core Software Development Kit Terms of Service' },
  { name: 'Tabler Icons', by: 'Paweł Kuna', license: 'MIT' },
  { name: 'Hugeicons (free)', by: 'Hugeicons', license: 'MIT' },
  { name: 'DM Sans', by: 'The DM Sans Project Authors', license: 'SIL Open Font License 1.1' },
  { name: 'Mukta, Hind, Yantramanav, Khula, Martel Sans, Biryani, Amiko, Sarala, Arya', by: 'Ek Type, Indian Type Foundry, Erin McLaughlin, Andres Torresi, Vaibhav Singh and others', license: 'SIL Open Font License 1.1' },
  { name: 'Tiro Devanagari, Laila, Karma, Kadwa, Sura, Halant, Rozha One, Amita, Kalam', by: 'Tiro Typeworks, Indian Type Foundry, Sol Matas, Eduardo Tunni and others', license: 'SIL Open Font License 1.1' },
  { name: 'Annapurna SIL', by: 'SIL International', license: 'SIL Open Font License 1.1' },
  { name: 'astronomia', by: 'Moon longitude table (Meeus ch. 47)', license: 'MIT' },
]

function LicensesPage({ lang }: { lang: Lang }) {
  const t = useTheme()
  return (
    <Section footer={tr('licensesHint', lang)}>
      {LICENSES.map((l, i) => (
        <View key={l.name}>
          {i > 0 && <Separator />}
          {/* Name across the full width, then who made it, then the licence as a tag: a long list of
              font names no longer squeezes into a narrow column beside the licence. */}
          <View layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 4 }}>
            <T weight="semibold" color={t.foreground}>{l.name}</T>
            <T size="sm" color={t.secondary}>{l.by}</T>
            <View layout={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, height: 24, justifyContent: 'center' }} style={{ background: t.primarySoft, cornerRadius: 12 }}>
              <T size="caption" weight="semibold" color={t.primaryText} numberOfLines={1}>{l.license}</T>
            </View>
          </View>
        </View>
      ))}
    </Section>
  )
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const

/**
 * Week start and weekly holidays. When a followed organisation publishes its week, I can follow
 * it instead; the pickers then show its week, read-only, and update on every sync.
 */
function WeekSection({ lang, weekFrom, orgs }: { lang: Lang; weekFrom: string; orgs: ReturnType<typeof followedOrgs> }) {
  const t = useTheme()
  const week = useWeek()
  const sources = orgs.filter((o) => publishesWeek(o.profile))
  const following = week.org !== undefined
  const check = (on: boolean) => (on ? <Icon name="check" size={24} color={t.primaryText} /> : undefined)
  const toggleHoliday = (d: number) => {
    const current = getSettings().weekend
    const next = current.includes(d) ? current.filter((x) => x !== d) : [...current, d].sort()
    updateSettings({ weekend: next })
  }
  return (
    <Section
      title={tr('week', lang)}
      footer={following ? tr('weekSetBy', lang).replace('%s', week.org!.name) : tr('weeklyHolidaysHint', lang)}
    >
      {sources.length > 0 && (
        <>
          <Row label={tr('myOwnWeek', lang)} trailing={check(!following)} onPress={() => updateSettings({ weekFrom: '' })} />
          {sources.map((o) => (
            <View key={o.slug}>
              <Separator inset={16} />
              <Row
                label={tr('useOrgWeek', lang).replace('%s', o.profile!.name)}
                trailing={check(following && weekFrom === o.slug)}
                onPress={() => updateSettings({ weekFrom: o.slug })}
              />
            </View>
          ))}
          <Separator inset={16} />
        </>
      )}
      <View layout={{ padding: 12, gap: 10 }} isUserInteractionEnabled={!following} style={{ opacity: following ? 0.55 : 1 }}>
        <T size="footnote" weight="medium" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{`${tr('weekStarts', lang)}: ${WEEKDAYS[lang][week.start]!}`}</T>
        <DayPicker lang={lang} days={ALL_DAYS} isOn={(d) => d === week.start} onColor={t.foreground} onText={t.screen} onPick={(d) => updateSettings({ weekStart: d })} />
        <T size="footnote" weight="medium" color={t.secondary} layout={{ paddingHorizontal: 4, paddingTop: 6 }}>{tr('weeklyHolidays', lang)}</T>
        <DayPicker lang={lang} days={week.order} isOn={(d) => (week.weekend & (1 << d)) !== 0} onColor={t.holiday} onText="#ffffff" onPick={toggleHoliday} />
      </View>
    </Section>
  )
}

function DayPicker({ lang, days, isOn, onColor, onText, onPick }: {
  lang: Lang
  days: readonly number[]
  isOn: (d: number) => boolean
  onColor: string
  onText: string
  onPick: (d: number) => void
}) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {days.map((d) => {
        const on = isOn(d)
        return (
          // The whole column is the tap target (about 48 pt tall); the circle inside is the visual.
          <Pressable key={d} onPress={() => onPick(d)} haptic="selection" pressScale={0.9}
            layout={{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <View layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: on ? onColor : t.screen, cornerRadius: 20 }}>
              <T size="caption" weight="semibold" color={on ? onText : t.secondary} numberOfLines={1}>
                {WEEKDAYS_SHORT[lang][d]!.slice(0, lang === 'ne' ? 4 : 2)}
              </T>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Local weather on the Day view; off forgets the stored location. */
function WeatherToggle({ lang }: { lang: Lang }) {
  const w = useWeather()
  return <SwitchRow label={tr('weatherSetting', lang)} description={tr('weatherSettingHint', lang)} value={w.enabled} onChange={setWeatherEnabled} />
}
