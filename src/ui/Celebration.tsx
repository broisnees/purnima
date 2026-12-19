import { useLayoutEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { Icon, type IconName } from './Icon'

const COUNT = 14
const FALL = 360

/**
 * A one-shot drift of small icons over its parent (snow, petals, lamps). It plays only when `play`
 * changes, runs about three seconds on native animations, then unmounts: nothing runs at idle.
 * Touches pass through.
 */
export function Celebration({ icon, color, play }: { icon: IconName; color: string; play: number }) {
  const [run, setRun] = useState(0)
  const refs = useRef<(ViewRef | null)[]>([])
  // Positions and timings are fixed per run, so a replay never jumps mid-flight.
  const flakes = useRef<{ left: number; drift: number; size: number; delay: number; dur: number }[]>([])

  useLayoutEffect(() => {
    if (play === 0) return
    flakes.current = Array.from({ length: COUNT }, (_, i) => ({
      left: (i + 0.5) * (100 / COUNT) + (Math.random() - 0.5) * 6,
      drift: (Math.random() - 0.5) * 60,
      size: 12 + Math.round(Math.random() * 8),
      delay: Math.random() * 0.6,
      dur: 2.2 + Math.random() * 1.2,
    }))
    setRun(play)
    const stop = setTimeout(() => setRun(0), 4200)
    return () => clearTimeout(stop)
  }, [play])

  useLayoutEffect(() => {
    if (run === 0) return
    const timers: ReturnType<typeof setTimeout>[] = []
    refs.current.forEach((v, i) => {
      const f = flakes.current[i]
      if (v === null || f === undefined) return
      v.opacity = 0
      v.setTranslation(0, -24, 0)
      timers.push(setTimeout(() => {
        v.opacity = 0.95
        v.animate(f.dur, AnimationCurve.EaseIn, () => {
          v.setTranslation(f.drift, FALL, 0)
          v.opacity = 0
        }).startAnimation()
      }, f.delay * 1000))
    })
    return () => timers.forEach(clearTimeout)
  }, [run])

  if (run === 0) return null
  return (
    <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {flakes.current.map((f, i) => (
        <View key={`${run}:${i}`} ref={(r) => { refs.current[i] = r }}
          layout={{ position: 'absolute', top: 0, left: `${f.left}%` as `${number}%` }}>
          <Icon name={icon} size={f.size} color={color} />
        </View>
      ))}
    </View>
  )
}
