/**
 * Today's occasion and its accent. With "Occasion themes" on (the default) the app wears the
 * occasion's colours while it lasts; a preview from Settings shows any occasion on demand.
 */

import { useSyncExternalStore } from 'react'
import { bsTableVersion, todayDay } from '../lib/bs'
import { occasionById, occasionOn, type Occasion } from '../lib/occasions'
import { applyAccentOverlay } from '../ui/theme'
import { getSettings, subscribeSettings, updateSettings } from './settings'
import { Signal, cacheStore } from './storage'

let today: Occasion | undefined
let primedDay = -1
const signal = new Signal()

const OCC_CACHE_KEY = 'occ:v1'

interface CachedOccasion {
  readonly day: number
  readonly v: number
  readonly id: string
}

/** The occasion the app wears now: the one I picked, else today's when occasion themes are on. */
export function shownOccasion(): Occasion | undefined {
  const s = getSettings()
  const picked = s.occasionPick !== '' ? occasionById(s.occasionPick) : undefined
  return picked ?? (s.occasionTheme ? today : undefined)
}

function apply() {
  const shown = shownOccasion()
  if (shown === undefined) applyAccentOverlay('', null, null)
  else applyAccentOverlay(shown.id, shown.light, shown.dark)
}

/**
 * Restores today's cached occasion overlay synchronously before the first frame with zero
 * astronomy work. Returns true when the cache matches today.
 */
export function primeOccasionSync(): boolean {
  const s = getSettings()
  if (s.occasionPick !== '') {
    apply()
    return true
  }
  const day = todayDay()
  try {
    const raw = cacheStore().getString(OCC_CACHE_KEY)
    if (raw) {
      const c = JSON.parse(raw) as CachedOccasion
      if (c.day === day && c.v === bsTableVersion()) {
        today = c.id !== '' ? occasionById(c.id) : undefined
        primedDay = day
        apply()
        return true
      }
    }
  } catch {}
  return false
}

/** Re-reads today's occasion; call after launch on a new day, on foreground and at midnight. */
export function refreshOccasion() {
  const day = todayDay()
  const next = occasionOn(day)
  primedDay = day
  try {
    const payload: CachedOccasion = { day, v: bsTableVersion(), id: next?.id ?? '' }
    cacheStore().set(OCC_CACHE_KEY, JSON.stringify(payload))
  } catch {}
  if (next?.id !== today?.id) {
    today = next
    signal.emit()
  }
  apply()
}

/** Picks an occasion to keep (saved), or null to follow the calendar again. */
export function pickOccasion(id: string | null) {
  updateSettings({ occasionPick: id ?? '' })
  apply()
  signal.emit()
}

export function todayOccasion(): Occasion | undefined {
  return today
}

const read = () => today

export function useTodayOccasion(): Occasion | undefined {
  return useSyncExternalStore(signal.subscribe, read)
}

/** The occasion shown now (picked or today's), re-read when settings or the day change. */
export function useShownOccasion(): Occasion | undefined {
  useSyncExternalStore(signal.subscribe, read)
  useSyncExternalStore(subscribeSettings, getSettings)
  return shownOccasion()
}

let started = false

export function startOccasions(onForeground: (fn: () => void) => void) {
  if (started) return
  started = true
  if (primedDay !== todayDay()) refreshOccasion()
  onForeground(refreshOccasion)
  // One timer to the next midnight, then the next: a new occasion starts without a relaunch.
  const tick = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5).getTime()
    setTimeout(() => { refreshOccasion(); tick() }, next - now.getTime())
  }
  tick()
  // The toggle in Settings takes effect at once.
  subscribeSettings(apply)
}
