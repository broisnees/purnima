/** Links that opened the app, or arrived while it runs. The Calendars page answers them. */

import { useSyncExternalStore } from 'react'
import { DeepLinks } from 'app-deeplinks'
import { Signal } from './storage'
import { followLink, type FollowLink } from './sync'

let pending: FollowLink | null = null
const signal = new Signal()
let native: DeepLinks | null = null

function collect() {
  const link = followLink(native?.take() ?? '')
  if (link === null) return
  pending = link
  signal.emit()
}

try {
  native = new DeepLinks()
  native.setListener(collect)
  collect()
} catch {}

const read = () => pending
/** The link waiting for an answer. */
export function useOpenedLink(): FollowLink | null {
  return useSyncExternalStore(signal.subscribe, read)
}

export function clearOpenedLink() {
  pending = null
  signal.emit()
}
