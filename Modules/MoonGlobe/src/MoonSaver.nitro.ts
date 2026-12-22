import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/MoonSaver'

/** The moon full screen, and on Android the phone's own screen saver with the same moon. */
@iOS({ language: 'swift', implementation: { className: 'HybridMoonSaver' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridMoonSaver' } })
export declare class MoonSaver extends HybridObject {
  public constructor()
  /**
   * Saves the choices for `start` and for Android's screen saver. `orientation` is 'auto', 'portrait'
   * or 'landscape'; `clock` shows the time, date and tithi; `nepali` writes them in Nepali.
   */
  configure(orientation: string, clock: boolean, nepali: boolean): void
  /** Opens the moon. `date` and `tithi` are today's lines for iOS; Android works them out itself. */
  start(date: string, tithi: string, elongation: number): void
  /** Android: the system's Screen saver settings; resolves false if the phone has none. iOS: false. */
  openSystemSettings(): Promise<boolean>
}
