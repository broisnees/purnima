import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { View, processColor, useRootContext } from 'nitro-ui-renderer'
import { useSettings } from './state/settings'
import { TypeContext } from './ui/T'
import { useTheme } from './ui/theme'
import { IconScaleContext, IconSetContext, preloadIcons } from './ui/Icon'
import { SystemBars } from 'app-systembars'
import { NavigationContainer, createStackNavigator } from 'nitro-ui-navigation'
import { Onboarding } from './screens/Onboarding'
import { Home } from './screens/Home'
import { ReminderEditor } from './screens/ReminderEditor'
import type { RootRoutes } from './screens/routes'
import { SettingsPageScreen } from './screens/Settings'
import { SearchScreen } from './screens/Search'
import { MoonScreen } from './screens/MoonScreen'
import { TodayScreen } from './screens/TodayScreen'
import { RoutineEditor } from './screens/RoutineEditor'
import { CalendarsScreen } from './screens/Calendars'
// Registers holiday alerts with the alarm engine before the first reschedule runs.
import './state/holidayAlerts'
// Applies my working days before the first month is built.
import './state/workDays'
// Puts the days I marked on the calendar.
import './state/marks'
// Hands the screensaver its choices, for Android's own screen saver as well.
import './state/moonSaver'

const Stack = createStackNavigator<RootRoutes>()

/** At body text size. Read once: Android restarts the activity when its font size setting changes. */
function phoneFontScale(): number {
  try {
    return new SystemBars().fontScale(13) || 1
  } catch {
    return 1
  }
}

export function App() {
  const { onboarded, font, fontNe, textSize, iconSet, iconSize } = useSettings()
  // The view under everything is white, and it flashed at the edges while a turned phone laid out its new page.
  const root = useRootContext()
  const { screen } = useTheme()
  useLayoutEffect(() => root.view.setBackgroundColor(processColor(screen)), [root, screen])
  // The welcome stays a moment after its last step, to fade over the app.
  const [intro, setIntro] = useState(!onboarded)
  if (!onboarded && !intro) setIntro(true)
  const system = useMemo(phoneFontScale, [])
  const type = useMemo(() => ({ family: font, familyNe: fontNe === 'same' ? font : fontNe, scale: textSize / 16, system }), [font, fontNe, textSize, system])
  // Decode the icons once after the first frame; Hugeicons falls back to the classic set per name.
  useEffect(() => {
    preloadIcons('tabler')
    if (iconSet === 'huge') preloadIcons('huge')
  }, [iconSet])
  return (
    <TypeContext.Provider value={type}>
    <IconSetContext.Provider value={iconSet}>
    <IconScaleContext.Provider value={iconSize / 100}>
    <View layout={{ flex: 1 }}>
    {onboarded && <NavigationContainer>
      <Stack.Navigator initialRouteName="Home" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={Home} />
        <Stack.Screen name="Reminder" component={ReminderEditor} />
        <Stack.Screen name="Routine" component={RoutineEditor} />
        <Stack.Screen name="Calendars" component={CalendarsScreen} />
        <Stack.Screen name="SettingsPage" component={SettingsPageScreen} />
        <Stack.Screen name="Search" component={SearchScreen} />
        <Stack.Screen name="Moon" component={MoonScreen} />
        <Stack.Screen name="Today" component={TodayScreen} />
      </Stack.Navigator>
    </NavigationContainer>}
    {intro && <Onboarding leaving={onboarded} onGone={() => setIntro(false)} />}
    </View>
    </IconScaleContext.Provider>
    </IconSetContext.Provider>
    </TypeContext.Provider>
  )
}
