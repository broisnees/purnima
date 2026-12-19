import { MMKV } from 'nitro-mmkv'

/** One MMKV store per collection. Reads are synchronous, so the first frame already has the data. */
export const settingsStore = new MMKV({ id: 'settings' })
export const notesStore = new MMKV({ id: 'notes' })
export const remindersStore = new MMKV({ id: 'reminders' })

let derivedCache: MMKV | null = null
/** Persistent cache for pure derived calendar data (festivals, month tithis, today's occasion). */
export function cacheStore(): MMKV {
  derivedCache ??= new MMKV({ id: 'cache' })
  return derivedCache
}

export function newId(): string {
  return Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)
}

/** A tiny observable value for useSyncExternalStore: one version number, narrow subscriptions. */
export class Signal {
  private listeners = new Set<() => void>()
  version = 0
  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getVersion = () => this.version
  emit() {
    this.version++
    for (const l of [...this.listeners]) l()
  }
}
