import type { StackNavigationProp } from 'nitro-ui-navigation'

export type RootRoutes = {
  Home: undefined
  Note: { id: string }
  Reminder: { id?: string; day?: number; text?: string; tithi?: boolean }
  Settings: undefined
  Routine: { id?: string; day?: number }
  Calendars: undefined
  /** A grouped Settings sub-page. */
  SettingsPage: { page: SettingsPageId }
  Search: undefined
  Moon: { tithi?: number }
  /** The month's holidays, festivals and tithis; opens on `ref` (primary calendar). */
  MonthDays: { ref?: { y: number; m: number } } | undefined
}

export type SettingsPageId =
  | 'calendarView' | 'dayCells' | 'timeline' | 'week' | 'appearance' | 'language' | 'notifications' | 'storage' | 'about' | 'licenses' | 'occasions'

export type RootNav = StackNavigationProp<RootRoutes>
