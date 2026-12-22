import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimationCurve, View, useSafeAreaInsets, type ViewRef } from 'nitro-ui-renderer'
import { tr } from '../lib/i18n'
import { useShownOccasion } from '../state/occasion'
import { onOpenTab, reselectTab } from '../state/tabs'
import { useSettings } from '../state/settings'
import { EffectHost, claimLaunchEffect, playEffect } from '../ui/Effects'
import { haptic } from '../ui/feedback'
import { Icon, type IconName } from '../ui/Icon'
import { SPRING } from '../ui/motion'
import { tabBarHeight } from '../ui/components'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { useTheme, useThemeKey } from '../ui/theme'
import { settingsStore } from '../state/storage'
import { SheetHost } from '../ui/Sheet'
import { ToastHost } from '../ui/toast'
import { CalendarScreen } from './Calendar'
import { NotesScreen } from './Notes'
import { RemindersScreen } from './Reminders'
import { RoutinesScreen } from './Routines'

type Tab = 'calendar' | 'routine' | 'reminders' | 'notes'
const TABS: readonly { id: Tab; icon: IconName; iconOn: IconName; label: 'calendar' | 'routine' | 'reminders' | 'notes' }[] = [
  { id: 'calendar', icon: 'calendar', iconOn: 'calendar-filled', label: 'calendar' },
  { id: 'routine', icon: 'calendar-time', iconOn: 'calendar-time', label: 'routine' },
  { id: 'reminders', icon: 'bell', iconOn: 'bell-filled', label: 'reminders' },
  { id: 'notes', icon: 'notes', iconOn: 'notes-filled', label: 'notes' },
]
const BAR_TOP = 6
const PILL_TOP = 4
const PILL_W = 60
const PILL_H = 32

/** The last tab, kept apart from settings so a tab switch does not re-render every settings reader. */
const TAB_KEY = 'lastTab'
function savedTab(): Tab {
  const v = settingsStore.getString(TAB_KEY)
  return TABS.some((x) => x.id === v) ? (v as Tab) : 'calendar'
}

/**
 * Four tabs under a bottom bar. A tab mounts on first visit and stays mounted, so switching back
 * is instant; hidden tabs sit off-screen, take no touches and do no work. The indicator pill
 * slides between tabs on a spring, and the incoming page fades through.
 */
let playedLaunch = false

export function Home() {
  const t = useTheme()
  const { lang, celebrate, iconSet } = useSettings()
  const themeKey = useThemeKey()
  const occasion = useShownOccasion()
  // The occasion's effect plays on the first open of the day (picked or today's), unless effects are off.
  useEffect(() => {
    if (!celebrate || occasion?.effect === undefined || playedLaunch) return
    playedLaunch = true
    if (!claimLaunchEffect(occasion)) return
    const t = setTimeout(() => playEffect(occasion, lang), 700)
    return () => clearTimeout(t)
  }, [occasion, celebrate, lang])
  const insets = useSafeAreaInsets()
  // Opens on the tab used last.
  const [tab, setTab] = useState<Tab>(savedTab)
  const [mounted, setMounted] = useState<ReadonlySet<Tab>>(() => new Set<Tab>([tab]))
  const panes = useRef<Partial<Record<Tab, ViewRef | null>>>({})
  const bar = useRef<ViewRef>(null)
  const pill = useRef<ViewRef>(null)
  const first = useRef(true)

  const select = (next: Tab) => {
    if (next === tab) {
      // Already open: a second tap brings the tab back to today.
      haptic('light')
      reselectTab(next)
      return
    }
    haptic('selection')
    if (!mounted.has(next)) setMounted(new Set([...mounted, next]))
    setTab(next)
    settingsStore.set(TAB_KEY, next)
  }

  onOpenTab((next) => { if (next !== tab) select(next) })

  const index = TABS.findIndex((x) => x.id === tab)
  useLayoutEffect(() => {
    const p = pill.current
    const width = bar.current?.getFrame().width ?? 0
    if (p !== null && width > 0) {
      const x = (index * width) / TABS.length
      if (first.current) p.setTranslation(x, 0, 0)
      else p.animateSpring(SPRING.bouncy[0], SPRING.bouncy[1], () => p.setTranslation(x, 0, 0)).startAnimation()
    }
    const v = panes.current[tab]
    if (!first.current && v) {
      v.opacity = 0
      v.setScale(0.985, 0.985, 1)
      v.animate(0.2, AnimationCurve.EaseOut, () => { v.opacity = 1; v.setScale(1, 1, 1) }).startAnimation()
    }
    first.current = false
  }, [tab])

  const pane = (id: Tab, node: () => React.ReactNode) =>
    mounted.has(id) ? (
      <View
        key={id}
        ref={(v) => { panes.current[id] = v }}
        isUserInteractionEnabled={tab === id}
        layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        style={{ opacity: tab === id ? 1 : 0, translateX: tab === id ? 0 : 10000 }}
      >
        {node()}
      </View>
    ) : null

  const barHeight = tabBarHeight(insets.bottom)
  return (
    <View layout={{ flex: 1 }} style={{ background: t.chrome }}>
      {/* A theme change remounts the tabs so recycled list rows repaint in the new tokens. */}
      <View key={themeKey} layout={{ flex: 1 }}>
        {pane('calendar', () => <CalendarScreen />)}
        {pane('routine', () => <RoutinesScreen />)}
        {pane('reminders', () => <RemindersScreen />)}
        {pane('notes', () => <NotesScreen />)}
      </View>
      <View layout={{ height: 1 }} style={{ background: t.separator }} />
      <View ref={bar} layout={{ flexDirection: 'row', paddingTop: BAR_TOP, paddingBottom: 6 + insets.bottom }} style={{ background: t.chrome }}>
        <View layout={{ position: 'absolute', left: 0, top: BAR_TOP + PILL_TOP, width: `${100 / TABS.length}%`, height: PILL_H, alignItems: 'center' }} ref={pill} isUserInteractionEnabled={false}>
          <View layout={{ width: PILL_W, height: PILL_H }} style={{ background: t.primarySoft, cornerRadius: PILL_H / 2 }} />
        </View>
        {TABS.map((item) => {
          const on = item.id === tab
          // Filled glyphs exist only in the classic set; Hugeicons keeps its outline on the accent pill.
          const icon = on && iconSet !== 'huge' ? item.iconOn : item.icon
          return (
            <Pressable key={item.id} onPress={() => select(item.id)} pressScale={0.92} layout={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: PILL_TOP }}>
              <View layout={{ width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon} size={22} color={on ? t.primaryText : t.iconMuted} />
              </View>
              {/* Stretch to the tab's width: measured at its own width, "Reminders" was cut short. */}
              <T size="caption" weight="semibold" color={on ? t.primaryText : t.secondary} numberOfLines={1} textAlign="center" layout={{ alignSelf: 'stretch', paddingHorizontal: 2 }}>{tr(item.label, lang)}</T>
            </Pressable>
          )
        })}
      </View>
      <EffectHost />
      <SheetHost />
      <ToastHost bottom={barHeight} />
    </View>
  )
}
