import { View } from 'nitro-ui-renderer'
import { tr, type Lang, type StringKey } from '../lib/i18n'
import { getSettings, updateSettings, type CalView } from '../state/settings'
import { IconButton, Row, Separator } from './components'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { dismissSheet, presentSheet } from './Sheet'
import { T } from './T'
import { useTheme } from './theme'

export const VIEWS: readonly { value: CalView; icon: IconName; label: StringKey; hint: StringKey }[] = [
  { value: 'day', icon: 'calendar-event', label: 'viewDay', hint: 'viewDayHint' },
  { value: 'grid', icon: 'layout-grid', label: 'viewGrid', hint: 'viewGridHint' },
  { value: 'timeline', icon: 'layout-list', label: 'viewTimeline', hint: 'viewTimelineHint' },
  { value: 'lunar', icon: 'moon-stars', label: 'viewLunar', hint: 'viewLunarHint' },
]

/** One-tap mode bar in the calendar header: switches directly between Day, Grid, Timeline and Lunar. */
export function ViewStrip({ view, lang }: { view: CalView; lang: Lang }) {
  const t = useTheme()
  return (
    <View
      layout={{ flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, padding: 3, minHeight: 38 }}
      style={{ background: t.selected, cornerRadius: 14 }}
    >
      {VIEWS.map((v) => {
        const on = v.value === view
        return (
          <Pressable
            key={v.value}
            onPress={() => { if (!on) updateSettings({ calView: v.value }) }}
            haptic="selection"
            pressScale={0.96}
            layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 32, paddingHorizontal: 4 }}
            style={{ background: on ? t.card : undefined, cornerRadius: 11 }}
          >
            <Icon name={v.icon} size={14} color={on ? t.primaryText : t.iconMuted} />
            <T size="caption" weight={on ? 'semibold' : 'medium'} color={on ? t.foreground : t.secondary} numberOfLines={1} iosRenderer="core-text">
              {tr(v.label, lang)}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

/** The header button for the calendar's mode: it shows the current mode and opens the choice of all four. */
export function ViewButton({ view, lang }: { view: CalView; lang: Lang }) {
  const icon = VIEWS.find((v) => v.value === view)?.icon ?? 'layout-grid'
  return (
    <IconButton icon={icon} size={40} onPress={() => {
      haptic('light')
      presentSheet(<ViewSheet lang={lang} />)
    }} />
  )
}

function ViewSheet({ lang }: { lang: Lang }) {
  const t = useTheme()
  const current = getSettings().calView
  return (
    <View layout={{ paddingHorizontal: 16, gap: 10 }}>
      <T size="headline" weight="bold" layout={{ paddingHorizontal: 4, paddingVertical: 6 }}>{tr('calendarView', lang)}</T>
      <View style={{ background: t.groupedCard, cornerRadius: 16 }} layout={{ overflow: 'hidden' }}>
        {VIEWS.map((v, i) => (
          <View key={v.value}>
            {i > 0 && <Separator inset={66} />}
            <Row
              icon={v.icon}
              iconColor={t.foreground}
              iconBackground="#00000000"
              label={tr(v.label, lang)}
              description={tr(v.hint, lang)}
              trailing={v.value === current ? <Icon name="check" size={20} color={t.primaryText} /> : undefined}
              onPress={() => {
                haptic('selection')
                dismissSheet(() => updateSettings({ calView: v.value }))
              }}
            />
          </View>
        ))}
      </View>
    </View>
  )
}
