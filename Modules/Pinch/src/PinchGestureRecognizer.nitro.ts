import { Android, iOS } from 'nitro-core'
import type { GestureRecognizer, View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/PinchGestureRecognizer'

/**
 * Two fingers moving apart or together on a view, inside a scroll view or not. While it runs the scroll view
 * holds still and the touches under the fingers are cancelled.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridPinchGestureRecognizer' }, allowInheritance: false })
@Android({ language: 'kotlin', implementation: { className: 'HybridPinchGestureRecognizer' } })
export declare class PinchGestureRecognizer extends GestureRecognizer {
  public constructor()
  /** How far apart the fingers are now, 1 when the pinch began. */
  readonly scale: number
  /** Change of `scale` a second. */
  readonly velocity: number
  /** The point between the fingers, in the view's own points. */
  readonly focusX: number
  readonly focusY: number
  /** Where the last touch came down in the view, one finger or two: a pan only knows how far it has gone. */
  readonly downX: number
  readonly downY: number
  /** Scrolls the scroll view around the view, without animation, and returns how far it could go. */
  scrollBy(y: number): number
  onPinch?: (recognizer: PinchGestureRecognizer, view: View) => void
}
