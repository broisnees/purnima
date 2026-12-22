import { useLayoutEffect, useMemo, useRef } from 'react'
import { GestureRecognizerState, PanGestureRecognizer } from 'nitro-ui-renderer'
import { SPRING, project, rubberBand, heading } from './motion'

/** A sideways swipe on a month's title (or its list) turns the month. The view follows the finger, then springs back. */
export function useMonthSwipe(turn: (dir: 1 | -1) => void): PanGestureRecognizer[] {
  const live = useRef(turn)
  useLayoutEffect(() => { live.current = turn })
  return useMemo(() => {
    const p = new PanGestureRecognizer()
    p.gestureRecognizerShouldBegin = (r, v) => {
      const { x, y } = heading(r, v)
      return Math.abs(x) > Math.abs(y)
    }
    p.onPan = (r, v) => {
      const dx = rubberBand(r.translation(v).x, 90)
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        v.setTranslation(dx, 0, 0)
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const landing = dx + project(r.velocity(v).x, 0.99)
      if (r.state === GestureRecognizerState.Ended && Math.abs(landing) > 60) live.current(landing < 0 ? 1 : -1)
      v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setTranslation(0, 0, 0)).startAnimation()
    }
    return [p]
  }, [])
}
