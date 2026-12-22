import { type ReactNode, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AnimationCurve, GestureRecognizerState, Keyboard, LongPressGestureRecognizer, TapGestureRecognizer, View,
  type Animator, type ViewProps,
} from 'nitro-ui-renderer'
import type { HapticKind } from 'app-haptics'
import { haptic, isIOS } from './feedback'
import { SPRING } from './motion'

interface Handlers {
  keepKeyboard?: boolean
  onPress: () => void
  onLongPress?: () => void
  enabled: boolean
  haptic?: HapticKind | false
}

/**
 * A tap target with physical feedback: it sinks under the finger (anticipation), then springs
 * back past its size and settles (follow-through). The press-in waits 50 ms, so rows brushed
 * while scrolling don't flicker. Handlers live in a ref, so recognizers are created once per
 * mount, not on every render (list rows rebind often).
 */
export function Pressable(
  props: Omit<ViewProps, 'gestureRecognizers'> & {
    readonly onPress: () => void
    readonly onLongPress?: () => void
    readonly disabled?: boolean
    readonly children?: ReactNode
    /** Scale while held. 1 turns the effect off; large rows use a smaller dip. */
    readonly pressScale?: number
    /** Haptic on tap; long press always plays a firm one. Default: none. */
    readonly haptic?: HapticKind | false
    /** Leave the keyboard up on tap (send buttons, editor toolbars). By default a tap closes it. */
    readonly keepKeyboard?: boolean
  },
) {
  const { onPress, onLongPress, disabled, pressScale = 0.96, haptic: tapHaptic, keepKeyboard, ...viewProps } = props
  const enabled = disabled !== true
  const handlers = useRef<Handlers>({ onPress, onLongPress, enabled, haptic: tapHaptic, keepKeyboard })
  useLayoutEffect(() => {
    handlers.current = { onPress, onLongPress, enabled, haptic: tapHaptic, keepKeyboard }
  })
  const hasLong = onLongPress !== undefined
  const recognizers = useMemo(() => {
    let down: Animator | null = null
    // One press fires once even when two recognizers see it (the tap and the release below).
    let lastFire = 0
    let longFired = false
    const fire = (v: Parameters<NonNullable<TapGestureRecognizer['onTap']>>[1]) => {
      const h = handlers.current
      const now = Date.now()
      if (!h.enabled || now - lastFire < 200) return
      lastFire = now
      if (h.haptic) haptic(h.haptic)
      if (h.keepKeyboard !== true) void Keyboard.dismiss({ animated: true })
      // iOS gets the same feel from one recognizer: a quick dip and spring back on the tap.
      if (pulse) {
        v.setScale(pressScale, pressScale, 1)
        v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setScale(1, 1, 1)).startAnimation()
      }
      h.onPress()
      // The other recognizer's turn comes after this handler; a slow one must not let it through as a second tap.
      lastFire = Date.now()
    }
    const tap = new TapGestureRecognizer()
    tap.isEnabled = enabled
    const pulse = pressScale < 1 && isIOS()
    tap.onTap = (_r, v) => fire(v)
    const list: (TapGestureRecognizer | LongPressGestureRecognizer)[] = [tap]
    if (enabled && !isIOS()) {
      // Android: fire on release inside the button like an iOS button ("touch up inside"), however
      // long the finger rested. The plain tap gives up after the long-press timeout (about half a
      // second) or 8 dp of drift, so a slow, deliberate press used to do nothing. A scroll that takes
      // over cancels this, so brushing a row while scrolling still never fires it.
      const press = new LongPressGestureRecognizer()
      press.minimumPressDuration = 0
      press.allowableMovement = 24
      press.onLongPress = (r, v) => {
        if (r.state === GestureRecognizerState.Began) {
          longFired = false
          if (pressScale < 1) {
            down = v.animate(0.12, AnimationCurve.EaseOut, () => v.setScale(pressScale, pressScale, 1))
            down.startAnimation(0.05)
          }
        } else if (r.state === GestureRecognizerState.Ended || r.state === GestureRecognizerState.Cancelled || r.state === GestureRecognizerState.Failed) {
          down?.stopAnimation(false)
          down = null
          if (pressScale < 1) v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setScale(1, 1, 1)).startAnimation()
          if (r.state === GestureRecognizerState.Ended && !longFired) fire(v)
        }
      }
      list.push(press)
    }
    if (hasLong) {
      const long = new LongPressGestureRecognizer()
      long.isEnabled = enabled
      long.minimumPressDuration = 0.42
      long.onLongPress = (r) => {
        if (r.state === GestureRecognizerState.Began && handlers.current.enabled && handlers.current.onLongPress) {
          // A long press is its own action: the release that follows must not also tap.
          longFired = true
          haptic('medium')
          handlers.current.onLongPress()
        }
      }
      list.push(long)
    }
    return list
  }, [hasLong, enabled, pressScale])
  return <View {...viewProps} gestureRecognizers={recognizers} />
}
