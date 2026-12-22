import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/SystemBars'

/** The status and navigation bar icon colour, Back and the phone's font scale, for screens that paint their own dark or light backdrop. */
@iOS({ language: 'swift', implementation: { className: 'HybridSystemBars' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridSystemBars' } })
export declare class SystemBars extends HybridObject {
  public constructor()
  /** `light`: light icons for a dark backdrop. `dark`: dark icons for a light backdrop. */
  setIconStyle(style: string): void
  /**
   * Android: while set, Back (button or gesture) calls `handler` instead of leaving the screen or
   * the app; an open sheet uses it to close itself. `undefined` gives Back back. iOS: no-op.
   */
  setBackHandler(handler: (() => void) | undefined): void
  /**
   * How much Android's own font size setting enlarges text of this size (1.3 at "Large", less for
   * headings since Android 14), on top of what the app asks for. iOS: always 1.
   */
  fontScale(size: number): number
  /** Hides the status and navigation bars until called with `false`; with `awake` the screen stays on meanwhile. */
  setImmersive(on: boolean, awake: boolean): void
}
