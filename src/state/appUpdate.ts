/**
 * Store updates and the installed version. On Android Google Play shows its own update dialog:
 * the full-screen one for urgent releases (priority 4 or more, or out for a week), otherwise the
 * small one that downloads in the background. When a background download finishes I offer a
 * restart. A check runs a few seconds after launch and on return to the foreground, at most every
 * six hours, and a declined update is not offered again for three days.
 */

import { AppUpdate } from 'app-appupdate'
import { tr, type Lang } from '../lib/i18n'
import { showToast } from '../ui/toast'
import { cacheStore } from './storage'

const CHECK_EVERY_MS = 6 * 3600_000
const QUIET_AFTER_NO_MS = 3 * 86400_000
const URGENT_PRIORITY = 4
const URGENT_DAYS = 7

let native: AppUpdate | null = null
const api = () => (native ??= new AppUpdate())

let cachedVersion: string | null = null
/** "1.0.1", from the installed package. */
export function appVersion(): string {
  if (cachedVersion !== null) return cachedVersion
  try {
    cachedVersion = api().version() || '1.0.0'
  } catch {
    cachedVersion = '1.0.0'
  }
  return cachedVersion
}

let lastCheck = 0
let phase: 'idle' | 'checking' | 'updating' = 'idle'
/** The running check was asked for in Settings, so its result gets a toast. */
let asked = false

async function run(lang: () => Lang, presentReady: (lang: Lang, restart: () => void) => void, force: boolean) {
  const now = Date.now()
  if (phase !== 'idle') {
    // A tap during a background check waits for that check's answer.
    if (force && phase === 'checking') asked = true
    else if (force) showToast(tr('updDownloading', lang()))
    return
  }
  if (!force && now - lastCheck < CHECK_EVERY_MS) return
  phase = 'checking'
  asked = force
  lastCheck = now
  try {
    const u = await api().check()
    phase = 'updating'
    if (u.failed) {
      if (asked) showToast(tr('updFailed', lang()), undefined, 'skip')
      return
    }
    if (!u.available) {
      if (asked) showToast(tr('updLatest', lang()), undefined, 'done')
      return
    }
    if (u.downloaded) {
      presentReady(lang(), () => api().complete())
      return
    }
    if (asked) showToast(tr('updAvailable', lang()))
    const store = cacheStore()
    const urgent = u.priority >= URGENT_PRIORITY || u.staleDays >= URGENT_DAYS
    if (urgent && u.immediate) {
      await api().start(true)
      return
    }
    if (!u.flexible) return
    const declined = store.getString('update.declined')
    if (!asked && declined === `${u.versionCode}` && now - (store.getNumber('update.declinedAt') ?? 0) < QUIET_AFTER_NO_MS) return
    const ok = await api().start(false)
    if (ok) presentReady(lang(), () => api().complete())
    else {
      store.set('update.declined', `${u.versionCode}`)
      store.set('update.declinedAt', Date.now())
    }
  } catch {
    // The module is missing or the store flow broke. Only a tap needs to hear about it.
    if (asked && phase === 'checking') showToast(tr('updFailed', lang()), undefined, 'skip')
  } finally {
    phase = 'idle'
    asked = false
  }
}

/** Starts the launch and foreground checks. */
export function startAppUpdates(onForeground: (fn: () => void) => void, lang: () => Lang, presentReady: (lang: Lang, restart: () => void) => void) {
  setTimeout(() => void run(lang, presentReady, false), 4000)
  onForeground(() => void run(lang, presentReady, false))
}

/** "Check for updates" in Settings: ignores the six-hour wait and an earlier "not now", and says what it found. */
export function checkForUpdateNow(lang: () => Lang, presentReady: (lang: Lang, restart: () => void) => void) {
  void run(lang, presentReady, true)
}
