import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AnimationCurve, GestureRecognizerState, Keyboard, PanGestureRecognizer, TapGestureRecognizer, View, type Corner, type ViewRef,
} from 'nitro-ui-renderer'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { SPRING, rubberBand, heading } from './motion'

export interface SwipeAction {
  readonly icon: IconName
  readonly color: string
  readonly background: string
  readonly run: () => void
}

/** Commit point as a share of the row width; a fast flick commits earlier. */
const COMMIT = 0.32
const FLICK = 700

/**
 * A row you can swipe right (`start`) or left (`end`) to act on. The content follows the finger,
 * the action color is revealed underneath, one tick marks the commit point, and releasing past it
 * flies the row out before running the action. A direction with no action rubber-bands.
 * `resetKey` is the row's identity: a recycled cell snaps back when it shows a new item.
 * The action layers mount on the first drag, not with the row: a list binds rows far more often
 * than anyone swipes them, and the layers were most of a row's views and both of its hidden icons.
 */
export function SwipeRow({
  start, end, surface, resetKey, children, cornerRadius = 0, maskedCorners, onPress,
}: {
  start?: SwipeAction
  end?: SwipeAction
  /**
   * A tap on the row. Handled by the row's own front view, so a list row needs no wrapping
   * Pressable (two more recognizers and a view per cell).
   */
  onPress?: () => void
  surface: string
  resetKey: string
  children: ReactNode
  /** Clip shape, for rows that are part of a rounded group. */
  cornerRadius?: number
  maskedCorners?: Corner[]
}) {
  const front = useRef<ViewRef>(null)
  const startLayer = useRef<ViewRef>(null)
  const endLayer = useRef<ViewRef>(null)
  const acts = useRef({ start, end, onPress })
  acts.current = { start, end, onPress }
  const [revealed, setRevealed] = useState(false)
  const reveal = useRef(setRevealed)

  useLayoutEffect(() => {
    front.current?.setTranslation(0, 0, 0)
  }, [resetKey])

  const hasPress = onPress !== undefined
  // One stable array: a new one on every render would hand the native view new recognizers on
  // every bind of a recycled cell.
  const recognizers = useMemo(() => {
    const p = new PanGestureRecognizer()
    let armed = false
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = heading(r, v)
      return Math.abs(x) > Math.abs(y) * 1.4
    }
    p.onPan = (r, v) => {
      const width = v.getFrame().width || 1
      const raw = r.translation(v).x
      const act = raw > 0 ? acts.current.start : acts.current.end
      const dx = act === undefined ? rubberBand(raw, width * 0.15) : raw
      if (r.state === GestureRecognizerState.Began) reveal.current(true)
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        v.setTranslation(dx, 0, 0)
        if (startLayer.current) startLayer.current.opacity = dx > 0 ? 1 : 0
        if (endLayer.current) endLayer.current.opacity = dx < 0 ? 1 : 0
        const past = act !== undefined && Math.abs(dx) > width * COMMIT
        if (past !== armed) {
          armed = past
          haptic(past ? 'medium' : 'selection')
        }
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const vx = r.velocity(v).x
      const commit = r.state === GestureRecognizerState.Ended && act !== undefined
        && (Math.abs(dx) > width * COMMIT || (Math.abs(vx) > FLICK && Math.sign(vx) === Math.sign(dx)))
      armed = false
      if (!commit) {
        v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setTranslation(0, 0, 0)).startAnimation()
        return
      }
      const dir = dx > 0 ? 1 : -1
      v.animate(0.16, AnimationCurve.EaseOut, () => v.setTranslation(dir * width, 0, 0)).startAnimation()
      setTimeout(() => {
        act.run()
        // A row that stays (a repeating reminder moved to its next time) slides back in.
        setTimeout(() => {
          const f = front.current
          if (f !== null && Math.abs(f.translation.x) > 1) {
            f.animateSpring(SPRING.settle[0], SPRING.settle[1], () => f.setTranslation(0, 0, 0)).startAnimation()
          }
        }, 260)
      }, 170)
    }
    if (!hasPress) return [p]
    const tap = new TapGestureRecognizer()
    tap.onTap = () => {
      void Keyboard.dismiss({ animated: true })
      acts.current.onPress?.()
    }
    return [p, tap]
  }, [hasPress])

  return (
    <View layout={{ overflow: 'hidden' }} style={{ cornerRadius, maskedCorners }}>
      {revealed && start !== undefined && (
        <View ref={startLayer} layout={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingLeft: 24 }} style={{ background: start.background, opacity: 0 }}>
          <Icon name={start.icon} size={28} color={start.color} />
        </View>
      )}
      {revealed && end !== undefined && (
        <View ref={endLayer} layout={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', alignItems: 'flex-end', paddingRight: 24 }} style={{ background: end.background, opacity: 0 }}>
          <Icon name={end.icon} size={28} color={end.color} />
        </View>
      )}
      <View ref={front} gestureRecognizers={recognizers} style={{ background: surface }}>
        {children}
      </View>
    </View>
  )
}
