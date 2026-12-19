import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Haptics'

/** The feel of a haptic: a light tick, a firmer bump, or the outcome of an action. */
export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'warning'

/**
 * Short system haptics. Android plays them through the window's view, so they follow the user's
 * "touch feedback" setting and need no vibrate permission. Fire-and-forget; cheap enough per tap.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridHaptics' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridHaptics' } })
export declare class Haptics extends HybridObject {
  public constructor()
  play(kind: HapticKind): void
  /** 'ios' or 'android'. Lets JS pick gestures that each platform's recognizers combine well. */
  platform(): string
}
