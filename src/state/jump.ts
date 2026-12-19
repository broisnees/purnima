/** A request from another screen (Search) for the Calendar tab to show and select a day. */

import { useSyncExternalStore } from 'react'
import { Signal } from './storage'

let pending: number | null = null
const signal = new Signal()

export function requestJump(day: number) {
  pending = day
  signal.emit()
}

/** Re-renders when a jump is requested. */
export function useJumpVersion(): number {
  return useSyncExternalStore(signal.subscribe, signal.getVersion)
}

export function hasJump(): boolean {
  return pending !== null
}

/** The requested day, once: the month view takes it when it shows. */
export function takeJump(): number | null {
  const day = pending
  pending = null
  return day
}
