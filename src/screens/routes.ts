import type { StackNavigationProp } from 'nitro-ui-navigation'

export type RootRoutes = {
  Home: undefined
  Reminder: { id?: string; day?: number; text?: string; tithi?: boolean }
  Routine: { id?: string; day?: number }
  Calendars: undefined
  /** A grouped Settings sub-page. */
  SettingsPage: { page: SettingsPageId }
  Search: undefined
  Moon: { tithi?: number }
  /** Only today's date, full screen, with no bars. */
  Today: undefined
}

export type SettingsPageId =
  | 'more' | 'dayCells' | 'timeline' | 'week' | 'appearance' | 'language' | 'notifications' | 'storage' | 'about' | 'licenses' | 'occasions' | 'saver'

export type RootNav = StackNavigationProp<RootRoutes>
