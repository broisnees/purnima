/**
 * Occasion effects over the whole app: snow and eggs fall, lamps and hearts rise, colour and
 * fireworks burst, bats drift, kites sway. One shot of about five seconds on native view animations,
 * then the layer unmounts, so nothing runs at idle. Touches pass through, except the gift box.
 */

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import type { Effect, Occasion } from '../lib/occasions'
import type { Lang } from '../lib/i18n'
import { Signal, settingsStore } from '../state/storage'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { Pressable } from './Pressable'
import { T } from './T'

let current: { readonly id: number; readonly occasion: Occasion; readonly lang: Lang } | null = null
let seq = 0
let overlays = 0
const signal = new Signal()

/*
 * Rarity. The launch effect plays at most once a day per occasion, not on every open, and the gift
 * box waits at the end only the first time in a year an occasion plays. A tap on the Day card's
 * corner icon still replays the effect, without the gift.
 */
const year = () => new Date().getFullYear()
const dayStamp = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() }

/** The day of the welcome stays quiet: snow or a gift over an app seen for the first time only confuses. */
export function skipLaunchEffect() {
  settingsStore.set('fx.quiet', dayStamp())
}

/** True when the occasion's effect hasn't played on launch today; marks it as played. */
export function claimLaunchEffect(occasion: Occasion): boolean {
  if (settingsStore.getNumber('fx.quiet') === dayStamp()) return false
  const key = `fx.launch.${occasion.id}`
  const today = dayStamp()
  if (settingsStore.getNumber(key) === today) return false
  settingsStore.set(key, today)
  return true
}

/** True the first time this year; marks the gift as given. */
function claimGift(occasion: Occasion): boolean {
  const key = `fx.gift.${occasion.id}`
  if (settingsStore.getNumber(key) === year()) return false
  settingsStore.set(key, year())
  return true
}

/** Plays the occasion's effect over the topmost effect host. */
export function playEffect(occasion: Occasion, lang: Lang) {
  if (occasion.effect === undefined) return
  current = { id: ++seq, occasion, lang }
  signal.emit()
}

const read = () => current
const readOverlays = () => overlays

/** Home mounts one; a stack screen that should show effects above Home mounts one with `overlay`. */
export function EffectHost({ overlay = false }: { overlay?: boolean }) {
  useLayoutEffect(() => {
    if (!overlay) return
    overlays += 1
    signal.emit()
    return () => {
      overlays -= 1
      signal.emit()
    }
  }, [overlay])
  const run = useSyncExternalStore(signal.subscribe, read)
  const covered = useSyncExternalStore(signal.subscribe, readOverlays) > 0 && !overlay
  if (run === null || covered || run.occasion.effect === undefined) return null
  return <EffectLayer key={run.id} effect={run.occasion.effect} occasion={run.occasion} lang={run.lang} />
}

interface Particle {
  readonly icon: IconName | 'kite' | 'dot'
  readonly color: string
  readonly size: number
  readonly x: number
  readonly y: number
  readonly dx: number
  readonly dy: number
  readonly spin: number
  readonly delay: number
  readonly dur: number
  readonly fade: boolean
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!

function particles(e: Effect, w: number, h: number): Particle[] {
  const out: Particle[] = []
  const icon = () => (e.icons.length > 0 ? pick(e.icons) : 'dot')
  switch (e.kind) {
    case 'fall':
      for (let i = 0; i < 34; i++) {
        out.push({ icon: icon(), color: pick(e.colors), size: rnd(12, 24), x: rnd(0, w), y: rnd(-60, -20), dx: rnd(-50, 50), dy: h + 80, spin: rnd(-180, 180), delay: rnd(0, 2.2), dur: rnd(3, 4.6), fade: false })
      }
      break
    case 'rise':
      for (let i = 0; i < 26; i++) {
        out.push({ icon: icon(), color: pick(e.colors), size: rnd(16, 30), x: rnd(0, w), y: h + 20, dx: rnd(-40, 40), dy: -(h * rnd(0.6, 1.05)), spin: rnd(-20, 20), delay: rnd(0, 2.2), dur: rnd(3, 4.4), fade: true })
      }
      break
    case 'burst':
      // Five or six bursts at random points, each a ring of particles flying out and fading.
      for (let b = 0; b < 6; b++) {
        const cx = rnd(w * 0.15, w * 0.85)
        const cy = rnd(h * 0.12, h * 0.6)
        const color = pick(e.colors)
        const at = b * 0.55 + rnd(0, 0.2)
        const n = 14
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + rnd(-0.15, 0.15)
          const r = rnd(70, 130)
          out.push({ icon: icon(), color: Math.random() < 0.7 ? color : pick(e.colors), size: rnd(10, 18), x: cx, y: cy, dx: Math.cos(a) * r, dy: Math.sin(a) * r + 30, spin: rnd(-90, 90), delay: at, dur: rnd(1.1, 1.6), fade: true })
        }
      }
      break
    case 'drift':
      for (let i = 0; i < 12; i++) {
        const ltr = Math.random() < 0.5
        out.push({ icon: icon(), color: pick(e.colors), size: rnd(22, 36), x: ltr ? -50 : w + 10, y: rnd(h * 0.08, h * 0.75), dx: (ltr ? 1 : -1) * (w + 80), dy: rnd(-120, 120), spin: rnd(-25, 25), delay: rnd(0, 2.6), dur: rnd(2.6, 3.8), fade: false })
      }
      break
    case 'kites':
      for (let i = 0; i < 9; i++) {
        out.push({ icon: 'kite', color: pick(e.colors), size: rnd(26, 40), x: rnd(0, w * 0.8), y: h + 40, dx: rnd(-30, 90), dy: -(h * rnd(0.55, 0.85)), spin: rnd(-35, 35), delay: rnd(0, 1.8), dur: rnd(3.6, 4.8), fade: true })
      }
      break
  }
  return out
}

/** A diamond kite with a short tail, drawn from views. */
function Kite({ color, size }: { color: string; size: number }) {
  return (
    <View layout={{ width: size, height: size * 1.9, alignItems: 'center' }}>
      <View ref={(r) => r?.setRotation(45)} layout={{ width: size * 0.72, height: size * 0.72, marginTop: size * 0.14 }} style={{ background: color, cornerRadius: 3 }} />
      <View layout={{ width: 1.5, height: size * 0.9, marginTop: size * 0.12 }} style={{ background: `${color}cc` }} />
    </View>
  )
}

function EffectLayer({ effect, occasion, lang }: { effect: Effect; occasion: Occasion; lang: Lang }) {
  const root = useRef<ViewRef>(null)
  const refs = useRef<(ViewRef | null)[]>([])
  const [list, setList] = useState<Particle[] | null>(null)
  const [gift, setGift] = useState(false)
  const [done, setDone] = useState(false)
  const opened = useRef(false)
  // Decided once per run: a gift only the first time this year.
  const [withGift] = useState(() => effect.gift === true && claimGift(occasion))

  // Measure once, then lay the particles out for this screen.
  useLayoutEffect(() => {
    const f = root.current?.getFrame()
    const w = f !== undefined && f.width > 0 ? f.width : 400
    const h = f !== undefined && f.height > 0 ? f.height : 860
    setList(particles(effect, w, h))
  }, [effect])

  useLayoutEffect(() => {
    if (list === null) return
    const timers: ReturnType<typeof setTimeout>[] = []
    refs.current.forEach((v, i) => {
      const p = list[i]
      if (v === null || p === undefined) return
      v.opacity = 0
      timers.push(setTimeout(() => {
        v.opacity = 0.95
        v.animate(p.dur, effect.kind === 'fall' ? AnimationCurve.Linear : AnimationCurve.EaseOut, () => {
          v.setTranslation(p.dx, p.dy, 0)
          v.setRotation(p.spin)
          if (p.fade) v.opacity = 0
        }).startAnimation()
      }, p.delay * 1000))
    })
    const end = Math.max(...list.map((p) => p.delay + p.dur)) * 1000 + 200
    timers.push(setTimeout(() => (withGift && !opened.current ? setGift(true) : setDone(true)), end))
    return () => timers.forEach(clearTimeout)
  }, [list, effect, withGift])

  // The gift waits ten seconds, then the layer goes.
  useLayoutEffect(() => {
    if (!gift) return
    const t = setTimeout(() => setDone(true), 10000)
    return () => clearTimeout(t)
  }, [gift])

  if (done) return null
  return (
    <View ref={root} isUserInteractionEnabled={gift} layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {!gift && list?.map((p, i) => (
        <View key={i} ref={(r) => { refs.current[i] = r }} isUserInteractionEnabled={false}
          layout={{ position: 'absolute', left: p.x - p.size / 2, top: p.y - p.size / 2 }}>
          {p.icon === 'kite' ? <Kite color={p.color} size={p.size} />
            : p.icon === 'dot' ? <View layout={{ width: p.size, height: p.size }} style={{ background: p.color, cornerRadius: p.size / 2 }} />
            : <Icon name={p.icon} size={p.size} color={p.color} />}
        </View>
      ))}
      {gift && (
        <View layout={{ position: 'absolute', bottom: 120, alignSelf: 'center', alignItems: 'center', gap: 8 }}>
          <Pressable
            onPress={() => {
              haptic('success')
              opened.current = true
              setGift(false)
              setDone(false)
              setList(particles({ kind: 'burst', icons: ['star-fill', 'heart-fill', 'sparkles-fill'], colors: [occasion.color, '#facc15', '#f472b6', '#60a5fa', '#ffffff'] }, root.current?.getFrame().width || 400, root.current?.getFrame().height || 860))
            }}
            pressScale={0.9}
            layout={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}
            style={{ background: occasion.color, cornerRadius: 24, boxShadow: [{ offsetX: 0, offsetY: 8, blurRadius: 22, color: '#00000055' }] }}
          >
            <Icon name="gift-fill" size={40} color="#ffffff" />
          </Pressable>
          <View layout={{ paddingHorizontal: 12, minHeight: 28, justifyContent: 'center' }} style={{ background: '#000000aa', cornerRadius: 14 }}>
            <T size="caption" weight="semibold" color="#ffffff">{lang === 'ne' ? 'उपहार खोल्नुहोस्' : 'Open your gift'}</T>
          </View>
        </View>
      )}
    </View>
  )
}
