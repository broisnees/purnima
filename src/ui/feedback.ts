import { Haptics, type HapticKind } from 'app-haptics'

let engine: Haptics | null = null
let os: string | null = null

/** True on iOS, where a 0-second long press would swallow taps (UIKit gestures are exclusive). */
export function isIOS(): boolean {
  if (os === null) {
    try {
      engine ??= new Haptics()
      os = engine.platform()
    } catch {
      os = 'unknown'
    }
  }
  return os === 'ios'
}
let last = 0

/**
 * Plays a system haptic. At most one per 40 ms, so a fast swipe through many cells ticks
 * instead of buzzing (a burst of requests coalesces into one, never queues).
 */
export function haptic(kind: HapticKind = 'selection') {
  const now = Date.now()
  if (now - last < 40) return
  last = now
  try {
    engine ??= new Haptics()
    engine.play(kind)
  } catch {
    // No haptics on this device: the UI still works without them.
  }
}
