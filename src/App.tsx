import { useEffect, useMemo } from 'react'
import { useSettings } from './state/settings'
import { TypeContext } from './ui/T'
import { IconSetContext, preloadIcons } from './ui/Icon'
import { NavigationContainer, createStackNavigator } from 'nitro-ui-navigation'
import { Home } from './screens/Home'
import { ReminderEditor } from './screens/ReminderEditor'
import type { RootRoutes } from './screens/routes'
import { SettingsPageScreen, SettingsScreen } from './screens/Settings'
import { SearchScreen } from './screens/Search'
import { MonthDaysScreen } from './screens/MonthDaysScreen'
import { MoonScreen } from './screens/MoonScreen'
import { RoutineEditor } from './screens/RoutineEditor'
import { CalendarsScreen } from './screens/Calendars'
// Registers holiday alerts with the alarm engine before the first reschedule runs.
import './state/holidayAlerts'
// Applies my working days before the first month is built.
import './state/workDays'
// Hands the screensaver its choices, for Android's own screen saver as well.
import './state/moonSaver'

const Stack = createStackNavigator<RootRoutes>()

export function App() {
  const { font, fontNe, textSize, iconSet } = useSettings()
  const type = useMemo(() => ({ family: font, familyNe: fontNe === 'same' ? font : fontNe, scale: textSize / 16 }), [font, fontNe, textSize])
  // Decode the icons once after the first frame; Hugeicons falls back to the classic set per name.
  useEffect(() => {
    preloadIcons('tabler')
    if (iconSet === 'huge') preloadIcons('huge')
  }, [iconSet])
  return (
    <TypeContext.Provider value={type}>
    <IconSetContext.Provider value={iconSet}>
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Home" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={Home} />
        <Stack.Screen name="Reminder" component={ReminderEditor} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Routine" component={RoutineEditor} />
        <Stack.Screen name="Calendars" component={CalendarsScreen} />
        <Stack.Screen name="SettingsPage" component={SettingsPageScreen} />
        <Stack.Screen name="Search" component={SearchScreen} />
        <Stack.Screen name="Moon" component={MoonScreen} />
        <Stack.Screen name="MonthDays" component={MonthDaysScreen} />
      </Stack.Navigator>
    </NavigationContainer>
    </IconSetContext.Provider>
    </TypeContext.Provider>
  )
}
