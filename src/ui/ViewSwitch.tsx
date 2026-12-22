import { useState } from 'react'
import { useNavigation } from 'nitro-ui-navigation'
import { View } from 'nitro-ui-renderer'
import { once } from '../lib/once'
import type { RootNav } from '../screens/routes'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { updateSettings, useSettings, type CalView } from '../state/settings'
import { IconButton, Row, Segmented, Separator } from './components'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { dismissSheet, presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

export const VIEWS: readonly { value: CalView; icon: IconName; label: StringKey; hint: StringKey }[] = [
  { value: 'grid', icon: 'layout-grid', label: 'viewGrid', hint: 'viewGridHint' },
  { value: 'day', icon: 'calendar-event', label: 'viewDay', hint: 'viewDayHint' },
  { value: 'minimal', icon: 'calendar', label: 'viewMinimal', hint: 'viewMinimalHint' },
  { value: 'timeline', icon: 'layout-list', label: 'viewTimeline', hint: 'viewTimelineHint' },
  { value: 'lunar', icon: 'moon-stars', label: 'viewLunar', hint: 'viewLunarHint' },
]

/** The three everyone starts with, plus the one in use. The rest wait behind More views. */
const mainViews = (current: CalView) => VIEWS.filter((v) => v.value === 'grid' || v.value === 'day' || v.value === 'minimal' || v.value === current)

/** One-tap mode bar in the calendar header: switches directly between Day, Grid, Timeline and Lunar. */
export function ViewStrip({ view, lang }: { view: CalView; lang: Lang }) {
  const t = useTheme()
  return (
    <View
      layout={{ flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, padding: 4 }}
      style={{ background: t.selected, cornerRadius: 18 }}
    >
      {VIEWS.map((v) => {
        const on = v.value === view
        return (
          <Pressable
            key={v.value}
            onPress={() => { if (!on) updateSettings({ calView: v.value }) }}
            haptic="selection"
            pressScale={0.96}
            layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 54, paddingHorizontal: 2, paddingVertical: 5 }}
            style={{ background: on ? t.card : undefined, cornerRadius: 14 }}
          >
            <Icon name={v.icon} size={24} color={on ? t.primaryText : t.iconMuted} />
            <T size="caption" weight={on ? 'semibold' : 'medium'} color={on ? t.foreground : t.secondary} numberOfLines={1} iosRenderer="core-text">
              {tr(v.label, lang)}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

/** The header button for the calendar's mode: it shows the current mode and opens the choice of all of them. A long press goes straight to the next main one. */
export function ViewButton({ view, lang }: { view: CalView; lang: Lang }) {
  const views = mainViews(view)
  const at = views.findIndex((v) => v.value === view)
  return (
    <IconButton icon={views[at]?.icon ?? 'layout-grid'} size={44} onLongPress={() => updateSettings({ calView: views[(at + 1) % views.length]!.value })} onPress={() => {
      haptic('light')
      openViewSheet(lang)
    }} />
  )
}

/** `main` adds the choice between Bikram Sambat and Gregorian, for Settings. */
export function openViewSheet(lang: Lang, main = false) {
  presentSheet(<ViewSheet lang={lang} main={main} />)
}

function ViewSheet({ lang, main }: { lang: Lang; main: boolean }) {
  const t = useTheme()
  const nav = useNavigation<RootNav>()
  const { calView: current, primary } = useSettings()
  const [all, setAll] = useState(false)
  return (
    <View layout={{ paddingHorizontal: 16, gap: 10 }}>
      <T size="headline" weight="bold" layout={{ paddingHorizontal: 4, paddingVertical: 6 }}>{tr('calendarView', lang)}</T>
      <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
        {(all ? VIEWS : mainViews(current)).map((v, i) => (
          <View key={v.value}>
            {i > 0 && <Separator inset={74} />}
            <Row
              icon={v.icon}
              iconColor={t.foreground}
              iconBackground="#00000000"
              label={tr(v.label, lang)}
              description={tr(v.hint, lang)}
              trailing={v.value === current ? <Icon name="check" size={24} color={t.primaryText} /> : undefined}
              onPress={() => {
                haptic('selection')
                dismissSheet(() => updateSettings({ calView: v.value }))
              }}
            />
          </View>
        ))}
        <Separator inset={74} />
        {/* Opens over the calendar and is never the saved view, so the app always starts with its bars. */}
        {all ? <Row
          icon="sparkles"
          iconColor={t.foreground}
          iconBackground="#00000000"
          label={tr('viewToday', lang)}
          description={tr('viewTodayHint', lang)}
          chevron
          onPress={() => {
            haptic('selection')
            dismissSheet(() => once(() => nav.push('Today')))
          }}
        /> : <Row
          icon="chevron-down"
          iconColor={t.iconMuted}
          iconBackground="#00000000"
          label={tr('moreViews', lang)}
          onPress={() => {
            haptic('selection')
            setAll(true)
          }}
        />}
      </View>
      {(current === 'grid' || current === 'timeline') && (
        <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
          <Row
            icon="tools"
            iconColor={t.foreground}
            iconBackground="#00000000"
            label={tr(current === 'grid' ? 'customizeGrid' : 'customizeTimeline', lang)}
            chevron
            onPress={() => {
              haptic('selection')
              dismissSheet(() => once(() => nav.push('SettingsPage', { page: current === 'grid' ? 'dayCells' : 'timeline' })))
            }}
          />
        </View>
      )}
      {main && (
        <View layout={{ gap: 8, paddingTop: 6 }}>
          <T size="footnote" weight="medium" color={t.secondary} layout={{ paddingHorizontal: 4 }}>{tr('primaryCalendar', lang)}</T>
          <Segmented options={[{ value: 'bs', label: tr('calBs', lang) }, { value: 'ad', label: tr('calAd', lang) }] as const} value={primary} onChange={(v) => updateSettings({ primary: v })} />
        </View>
      )}
    </View>
  )
}
