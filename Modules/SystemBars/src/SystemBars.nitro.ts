import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/SystemBars'

/** The status and navigation bar icon colour, for screens that paint their own dark or light backdrop. */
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
}
