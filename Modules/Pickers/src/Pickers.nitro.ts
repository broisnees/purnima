import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Pickers'

/**
 * Time picker wheels in a bottom sheet on both platforms (iOS's own wheel, an iOS-style wheel sheet on Android). They
 * follow the phone's 12/24-hour setting, accessibility sizes and haptics for free.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridPickers' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridPickers' } })
export declare class Pickers extends HybridObject {
  public constructor()
  /** Resolves with minutes after midnight, or -1 if the user cancelled. */
  pickTime(hour: number, minute: number): Promise<number>
}
