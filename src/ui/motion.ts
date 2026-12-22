/** Shared motion tokens, so every surface moves with the same physics. */

import type { PanGestureRecognizer } from 'nitro-ui-renderer'

/** Spring presets: [duration s, damping ratio]. */
export const SPRING = {
  /** Press release and small settles: quick, with a hint of overshoot. */
  snappy: [0.32, 0.72],
  /** Pages and cards settling into place. */
  settle: [0.42, 0.86],
  /** Tab indicator and toasts. */
  bouncy: [0.45, 0.68],
} as const

/**
 * Which way a finger is going as a drag is about to begin. On iOS a slow drag has not moved by then as far
 * as `translation` knows, and only its velocity tells.
 */
export function heading(r: PanGestureRecognizer, v: Parameters<PanGestureRecognizer['translation']>[0]): { x: number; y: number } {
  const moved = r.translation(v)
  return moved.x === 0 && moved.y === 0 ? r.velocity(v) : moved
}

/**
 * iOS-style rubber band: resistance grows the further past the edge you pull, so an edge
 * feels soft instead of a wall.
 */
export function rubberBand(offset: number, dimension: number, c = 0.55): number {
  const sign = offset < 0 ? -1 : 1
  const x = Math.abs(offset)
  return sign * (1 - 1 / ((x * c) / dimension + 1)) * dimension
}

/** Where a flick would come to rest, from its release velocity (points/s). */
export function project(velocity: number, decelerationRate = 0.998): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate)
}
