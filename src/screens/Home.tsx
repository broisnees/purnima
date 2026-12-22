import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimationCurve, View, useSafeAreaInsets, type ViewRef } from 'nitro-ui-renderer'
import { tr } from '../lib/i18n'
import { useNavigation } from 'nitro-ui-navigation'
import { once } from '../lib/once'
import { useOpenedLink } from '../state/openedLink'
import { useShownOccasion } from '../state/occasion'
import { onOpenTab, reselectTab, type TabId } from '../state/tabs'
import { useRoutineShown } from '../state/routines'
import { useSettings } from '../state/settings'
import { EffectHost, claimLaunchEffect, playEffect } from '../ui/Effects'
import { haptic } from '../ui/feedback'
import { Icon, type IconName } from '../ui/Icon'
import { SPRING } from '../ui/motion'
import { tabBarHeight } from '../ui/components'
import { Pressable } from '../ui/Pressable'
import { T } from '../ui/T'
import { InTabs, RAIL, useWindow } from '../ui/window'
import { useTheme, useThemeKey } from '../ui/theme'
import { settingsStore } from '../state/storage'
import { SheetHost } from '../ui/Sheet'
import { ToastHost } from '../ui/toast'
import { CalendarScreen } from './Calendar'
import { MonthTab } from './MonthDaysScreen'
import { RemindersScreen } from './Reminders'
import { RoutinesScreen } from './Routines'
import { SettingsScreen } from './Settings'
import type { RootNav } from './routes'

const ALL_TABS: readonly { id: TabId; icon: IconName; iconOn: IconName; label: 'calendar' | 'glanceEvents' | 'routine' | 'reminders' | 'settings' }[] = [
  { id: 'calendar', icon: 'calendar', iconOn: 'calendar-filled', label: 'calendar' },
  { id: 'month', icon: 'star', iconOn: 'star-fill', label: 'glanceEvents' },
  { id: 'routine', icon: 'list-check', iconOn: 'list-check', label: 'routine' },
  { id: 'reminders', icon: 'bell', iconOn: 'bell-filled', label: 'reminders' },
  { id: 'settings', icon: 'settings', iconOn: 'settings', label: 'settings' },
]
const BAR_TOP = 6
const PILL_TOP = 4
const PILL_W = 60
const PILL_H = 36
/** One tab on the rail; five fit a small phone on its side. */
const RAIL_ITEM = 62

/** The last tab, kept apart from settings so a tab switch does not re-render every settings reader. */
const TAB_KEY = 'lastTab'
function savedTab(): TabId {
  const v = settingsStore.getString(TAB_KEY)
  return ALL_TABS.some((x) => x.id === v) ? (v as TabId) : 'calendar'
}

/**
 * Four tabs under a bottom bar, five with Routine in use. A tab mounts on first visit and stays mounted, so switching back
 * is instant; hidden tabs sit off-screen, take no touches and do no work. The indicator pill
 * slides between tabs on a spring, and the incoming page fades through.
 */
let playedLaunch = false

export function Home() {
  const t = useTheme()
  const { lang, celebrate, iconSet, calView } = useSettings()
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
  // A link to follow a calendar goes to the calendars page, which asks. An open one takes it by itself.
  const nav = useNavigation<RootNav>()
  const link = useOpenedLink()
  useEffect(() => { if (link !== null) once(() => nav.navigate('Calendars')) }, [link])
  const insets = useSafeAreaInsets()
  const win = useWindow()
  const { wide } = win
  const routineShown = useRoutineShown()
  const TABS = ALL_TABS.filter((x) => x.id !== 'routine' || routineShown)
  // Opens on the tab used last.
  const [picked, setTab] = useState<TabId>(savedTab)
  // Routine can leave the bar while it is the open tab (its last item deleted).
  const tab = picked === 'routine' && !routineShown ? 'calendar' : picked
  const [mounted, setMounted] = useState<ReadonlySet<TabId>>(() => new Set<TabId>([tab]))
  // New text, icons or colours redraw a tab from scratch: the open one now, the hidden ones when they are visited.
  const [drawn, setDrawn] = useState(themeKey)
  if (drawn !== themeKey) {
    setDrawn(themeKey)
    setMounted(new Set<TabId>([tab]))
  }
  const panes = useRef<Partial<Record<TabId, ViewRef | null>>>({})
  const pill = useRef<ViewRef>(null)
  const first = useRef(true)
  const shape = useRef('')

  const select = (next: TabId) => {
    if (next === tab) {
      // Already open: a second tap brings the tab back to today.
      haptic('light')
      reselectTab(next)
      return
    }
    haptic('selection')
    if (!mounted.has(next)) setMounted(new Set([...mounted, next]))
    setTab(next)
    // A visit to Settings is not where the app should open next time.
    if (next !== 'settings') settingsStore.set(TAB_KEY, next)
  }

  onOpenTab((next) => { if (next !== tab) select(next) })

  // The Minimal view has the whole screen. Its view button leads back to a view with the tabs.
  const bare = tab === 'calendar' && calView === 'minimal'
  const index = TABS.findIndex((x) => x.id === tab)
  useLayoutEffect(() => {
    const p = pill.current
    // The bar changed shape: the pill is put in its place, and the page has not changed.
    const turned = shape.current !== `${win.w}:${TABS.length}`
    shape.current = `${win.w}:${TABS.length}`
    if (p !== null) {
      const x = wide ? 0 : (index * win.w) / TABS.length
      const y = wide ? index * RAIL_ITEM : 0
      if (first.current || turned) p.setTranslation(x, y, 0)
      else p.animateSpring(SPRING.bouncy[0], SPRING.bouncy[1], () => p.setTranslation(x, y, 0)).startAnimation()
    }
    const v = panes.current[tab]
    if (!first.current && !turned && v) {
      v.opacity = 0
      v.setScale(0.985, 0.985, 1)
      v.animate(0.2, AnimationCurve.EaseOut, () => { v.opacity = 1; v.setScale(1, 1, 1) }).startAnimation()
    }
    first.current = false
  }, [tab, TABS.length, wide, bare, win.w])

  const pane = (id: TabId, node: () => React.ReactNode) =>
    mounted.has(id) || tab === id ? (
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

  const barHeight = wide ? insets.bottom : tabBarHeight(insets.bottom)
  return (
    <View layout={{ flex: 1 }} style={{ background: t.chrome }}>
      {/* Sideways the bar is a rail on the left edge, so the page keeps the height. */}
      <View layout={{ flex: 1, flexDirection: wide ? 'row-reverse' : 'column' }}>
      <InTabs.Provider value={!bare}>
      {/* A theme change remounts the tabs so recycled list rows repaint in the new tokens. */}
      <View key={themeKey} layout={{ flex: 1 }}>
        {pane('calendar', () => <CalendarScreen />)}
        {pane('routine', () => <RoutinesScreen />)}
        {pane('reminders', () => <RemindersScreen />)}
        {pane('month', () => <MonthTab />)}
        {pane('settings', () => <SettingsScreen />)}
      </View>
      </InTabs.Provider>
      {!bare && (
        <>
          <View layout={wide ? { width: 1 } : { height: 1 }} style={{ background: t.separator }} />
          <View style={{ background: t.chrome }}
            layout={wide
              ? { width: RAIL + insets.left, paddingLeft: insets.left, justifyContent: 'center' }
              : { flexDirection: 'row', paddingTop: BAR_TOP, paddingBottom: 6 + insets.bottom }}>
            <View layout={wide
              ? { position: 'absolute', left: insets.left, top: '50%', marginTop: PILL_TOP - (RAIL_ITEM * TABS.length) / 2, width: RAIL, height: PILL_H, alignItems: 'center' }
              : { position: 'absolute', left: 0, top: BAR_TOP + PILL_TOP, width: `${100 / TABS.length}%`, height: PILL_H, alignItems: 'center' }} ref={pill} isUserInteractionEnabled={false}>
              <View layout={{ width: PILL_W, height: PILL_H }} style={{ background: t.primarySoft, cornerRadius: PILL_H / 2 }} />
            </View>
            {TABS.map((item) => {
              const on = item.id === tab
              // Filled glyphs exist only in the classic set; Hugeicons keeps its outline on the accent pill.
              const icon = on && iconSet !== 'huge' ? item.iconOn : item.icon
              return (
                <Pressable key={item.id} onPress={() => select(item.id)} pressScale={0.92} layout={{ ...(wide ? { height: RAIL_ITEM } : { flex: 1 }), alignItems: 'center', gap: wide ? 2 : 4, paddingVertical: PILL_TOP }}>
                  <View layout={{ width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={icon} size={26} color={on ? t.primaryText : t.iconMuted} />
                  </View>
                  {/* Stretch to the tab's width: measured at its own width, "Reminders" was cut short. */}
                  <T size="caption" maxScale={1.05} weight="semibold" color={on ? t.primaryText : t.secondary} numberOfLines={1} textAlign="center" layout={{ alignSelf: 'stretch', paddingHorizontal: 1 }}>{tr(item.label, lang)}</T>
                </Pressable>
              )
            })}
          </View>
        </>
      )}
      </View>
      <EffectHost />
      <SheetHost />
      <ToastHost bottom={bare ? insets.bottom : barHeight} />
    </View>
  )
}
