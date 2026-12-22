/**
 * Space with the 3D moon in it, for the welcome. Three layers of stars sit at different depths: turning a
 * step moves the near ones further than the far ones, and all of them drift. The moon sways by itself.
 */

import { useEffect, useLayoutEffect, useRef } from 'react'
import { MoonGlobe } from 'app-moonglobe'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'

/** Star count, size, brightness, and how far a step and the drift move the layer. */
const LAYERS = [
  { count: 46, size: 1.4, alpha: 0.4, step: 14, drift: 6 },
  { count: 22, size: 2.1, alpha: 0.65, step: 34, drift: 14 },
  { count: 9, size: 3, alpha: 0.95, step: 70, drift: 26 },
] as const
/** Room beside the screen, so no layer runs out of stars as it moves. */
const SPARE = 170
const DRIFT_SECONDS = 24

/** The same scatter every time: 0 to 1 for a star and an axis. */
function scatter(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

/** Where the moon sits on each step, in its own sizes from the centre, and how big it looks. */
const PLACES = [{ x: 0, y: 0, scale: 0.8 }, { x: 0.2, y: 0.1, scale: 0.94 }, { x: 0, y: 0.05, scale: 1 }] as const

export function Space({ width, height, step, tithi }: { width: number; height: number; step: number; tithi: number }) {
  const layers = useRef<(ViewRef | null)[]>([])
  const drifts = useRef<(ViewRef | null)[]>([])
  const moon = useRef<ViewRef>(null)
  const comet = useRef<ViewRef>(null)
  const first = useRef(true)
  const size = Math.min(width * 0.78, height * 0.38)
  const top = height * 0.3 - size / 2

  useLayoutEffect(() => {
    const place = PLACES[step]!
    const m = moon.current
    const settle = () => {
      m?.setTranslation(place.x * size, place.y * size, 0)
      m?.setScale(place.scale, place.scale, 1)
      if (m !== null) m.opacity = 1
      LAYERS.forEach((l, i) => layers.current[i]?.setTranslation(-l.step * step, 0, 0))
    }
    if (first.current) {
      first.current = false
      // It rises out of the dark on the first step.
      if (m !== null) m.opacity = 0
      m?.setTranslation(0, size * 0.25, 0)
      m?.setScale(0.6, 0.6, 1)
      m?.animate(1.6, AnimationCurve.EaseOut, settle).startAnimation(0.15)
      return
    }
    m?.animate(0.9, AnimationCurve.EaseInOut, settle).startAnimation()
  }, [step, size])

  useEffect(() => {
    let side = -1
    const drift = () => {
      side = -side
      LAYERS.forEach((l, i) => {
        const v = drifts.current[i]
        v?.animate(DRIFT_SECONDS, AnimationCurve.EaseInOut, () => v.setTranslation(side * l.drift, side * l.drift * 0.4, 0)).startAnimation()
      })
    }
    drift()
    const id = setInterval(drift, DRIFT_SECONDS * 1000)
    return () => clearInterval(id)
  }, [])

  // A shooting star now and then, behind the moon.
  useEffect(() => {
    let n = 0
    const fly = () => {
      const v = comet.current
      if (v === null) return
      const x = width * (0.35 + 0.6 * scatter(++n * 3.3))
      const y = height * (0.04 + 0.16 * scatter(n * 7.9))
      v.setTranslation(x, y, 0)
      v.opacity = 0.9
      v.animate(0.9, AnimationCurve.EaseOut, () => { v.setTranslation(x - 240, y + 138, 0); v.opacity = 0 }).startAnimation()
    }
    const start = setTimeout(fly, 2600)
    const id = setInterval(fly, 7000)
    return () => { clearTimeout(start); clearInterval(id) }
  }, [width, height])

  return (
    <View isUserInteractionEnabled={false} layout={{ position: 'absolute', top: 0, left: 0, width, height, overflow: 'hidden' }}>
      {LAYERS.map((l, i) => (
        <View key={l.size} ref={(v) => { layers.current[i] = v }} layout={{ position: 'absolute', top: 0, left: -SPARE / 2, width: width + SPARE, height }}>
          <View ref={(v) => { drifts.current[i] = v }} layout={{ flex: 1 }}>
            {Array.from({ length: l.count }, (_, s) => (
              <View key={s} layout={{ position: 'absolute', left: scatter(s + i * 100) * (width + SPARE), top: scatter(s + i * 100 + 500) * height * 0.92, width: l.size, height: l.size }}
                style={{ background: s % 7 === 0 ? '#ffe2c0' : s % 5 === 0 ? '#c8d8ff' : '#ffffff', cornerRadius: l.size / 2, opacity: l.alpha * (0.5 + 0.5 * scatter(s + i * 100 + 900)) }} />
            ))}
          </View>
        </View>
      ))}
      <View ref={comet} layout={{ position: 'absolute', top: 0, left: 0, width: 90, height: 1.5 }}
        style={{ opacity: 0, rotate: -30, background: { type: 'linear-gradient', colors: ['#ffffff', '#ffffff00'], start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } }} />
      <View ref={moon} layout={{ position: 'absolute', top, left: (width - size) / 2, width: size, height: size }}>
        <MoonGlobe tithi={tithi} ambient layout={{ width: size, height: size }} />
      </View>
    </View>
  )
}
