/**
 * The moon screensaver. The scene is native (MoonSaverActivity and MoonDream on Android,
 * MoonSaverController on iOS); this keeps its saved choices in step with my settings, so Android's
 * own screen saver shows them with the app closed.
 */

import { MoonSaver } from 'app-moonglobe'
import { elongation, jdFromMs, tithiAtMs, tithiName } from '../lib/astro'
import { todayDay } from '../lib/bs'
import { bsLabel, weekdayName } from '../lib/format'
import { getSettings, subscribeSettings } from './settings'

let native: MoonSaver | undefined
let sent = ''

function push() {
  const { saverTurn, saverClock, lang } = getSettings()
  const key = `${saverTurn}:${saverClock}:${lang}`
  if (key === sent) return
  sent = key
  native ??= new MoonSaver()
  native.configure(saverTurn, saverClock, lang === 'ne')
}

push()
subscribeSettings(push)

/** The sun's angle now on MoonGlobe's tithi scale, where each whole step is 12 degrees. */
export function moonNow(): number {
  return elongation(jdFromMs(Date.now())) / 12 - 1
}

export function startMoonSaver() {
  push()
  const { lang } = getSettings()
  const today = todayDay()
  const now = Date.now()
  native?.start(`${weekdayName(today, lang)}, ${bsLabel(today, lang, true)}`, tithiName(tithiAtMs(now), lang === 'ne'), elongation(jdFromMs(now)))
}

/** Android's Screen saver settings; false where the phone has none. */
export function openSaverSettings(): Promise<boolean> {
  native ??= new MoonSaver()
  return native.openSystemSettings().catch(() => false)
}
