import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeMoonGlobeView'

/** A lit 3D moon the finger can spin. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeMoonGlobeView' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeMoonGlobeView' } })
export declare class NativeMoonGlobeView extends View {
  public constructor()
  /** Lunar day 0 to 29. Sets the sun direction: 14 is full, 29 is new. */
  tithi: number
  /** Sways slowly by itself while it is on screen. */
  ambient: boolean
  /** Called once when a drag starts rotating the globe. */
  onSpinStart: (() => void) | undefined
  /** Called on a single tap (not part of a double tap). */
  onTap: (() => void) | undefined
}
