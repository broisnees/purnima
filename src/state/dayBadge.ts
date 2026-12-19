/**
 * Today's BS day in the Android status bar. The native side draws and refreshes it on its own
 * (midnight, phone start, clock changes) and can be turned off from the notification's own button,
 * so the native mode is the truth: on start the app adopts it, then pushes every later change.
 */

import { AppIcons } from 'app-appicons'
import { isIOS } from '../ui/feedback'
import { getSettings, subscribeSettings, updateSettings, type Settings } from './settings'

let native: AppIcons | undefined
let sent = ''

function push() {
  const mode = getSettings().dayBadge
  if (native === undefined || mode === sent) return
  sent = mode
  void native.setDayBadge(mode).catch(() => {})
}

async function adopt() {
  if (native === undefined) return
  const mode = await native.dayBadgeMode().catch(() => 'off')
  sent = mode
  if (mode !== getSettings().dayBadge && (mode === 'off' || mode === 'nepali' || mode === 'latin')) {
    updateSettings({ dayBadge: mode as Settings['dayBadge'] })
  }
}

export function startDayBadge() {
  if (isIOS()) return
  native = new AppIcons()
  void adopt().then(() => subscribeSettings(push))
}

/** Call when the app returns to the foreground: the badge may have been turned off meanwhile. */
export function refreshDayBadge() {
  void adopt()
}
