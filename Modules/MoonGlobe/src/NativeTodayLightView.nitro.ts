import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeTodayLightView'

/** The Today screen's light and its date, drawn by one shader. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeTodayLightView' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeTodayLightView' } })
export declare class NativeTodayLightView extends View {
  public constructor()
  /** 0 arc, 1 strings, 2 aurora, 3 drops, 4 calm. */
  scene: number
  /** The number: 0 clear, 1 electric, 2 molten. */
  look: number
  /** 0xRRGGBB. */
  tint: number
  /** A bundled font asset's name; empty for the phone's font. */
  font: string
  /** The number shown. */
  first: string
  /** The number it melts into and back every 36 seconds; empty to stay on the first. */
  second: string
  /** Called with true when the second number takes over and false when the first is back. */
  onTurn: ((second: boolean) => void) | undefined
}
