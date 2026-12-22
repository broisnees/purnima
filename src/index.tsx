import { registerApp } from 'nitro-ui-renderer'
import { setFestivalStore } from './lib/festivals'
import { cacheStore } from './state/storage'
import { App } from './App'
import { tr } from './lib/i18n'
import { onForeground, setAlarmLabels, startAlarmSync } from './state/reminders'
import { startSync } from './state/sync'
import { primeOccasionSync, startOccasions } from './state/occasion'
import { refreshDayBadge, startDayBadge } from './state/dayBadge'
import { applyTheme, applyTypography, getSettings } from './state/settings'
import { startWeather } from './state/weather'
import { startAppUpdates } from './state/appUpdate'
import { presentUpdateReadySheet } from './ui/PermissionSheet'
import { applyPalette } from './ui/theme'

setFestivalStore(cacheStore)
const settings = getSettings()
if (settings.theme !== 'system') applyTheme(settings.theme)
if (settings.palette !== 'classic') applyPalette(settings.palette)
if (settings.font !== 'dm-sans' || settings.textSize !== 16 || settings.iconSet !== 'tabler') applyTypography(settings.font, settings.textSize, settings.iconSet, settings.iconSize)
// Restore today's cached occasion accent in <0.1 ms before the first frame without running astronomy.
primeOccasionSync()

registerApp(App)

// Non-first-frame native setup and background passes run after the first frame is on screen.
setTimeout(() => {
  setAlarmLabels(tr('done', settings.lang), settings.lang === 'ne' ? '१० मिनेट पछि' : 'Snooze 10 min', tr('reminders', settings.lang))
  startAlarmSync()
  startOccasions(onForeground)
}, 60)

setTimeout(() => {
  startDayBadge()
  onForeground(refreshDayBadge)
}, 200)

startSync(onForeground)
startWeather(onForeground, settings.lang)
startAppUpdates(onForeground, () => getSettings().lang, presentUpdateReadySheet)

