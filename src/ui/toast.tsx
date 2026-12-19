import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, View, useSafeAreaInsets, type ViewRef,
} from 'nitro-ui-renderer'
import { Signal } from '../state/storage'
import { haptic } from './feedback'
import { Icon, type IconName } from './Icon'
import { SPRING, rubberBand } from './motion'
import { useKeyboard } from './components'
import { Pressable } from './Pressable'
import { T } from './T'
import { useTheme } from './theme'

/** What happened, which picks the toast's icon and tint. */
export type ToastKind = 'done' | 'delete' | 'skip' | 'pin' | 'moved' | 'follow' | 'info'

interface Toast {
  readonly id: number
  readonly text: string
  readonly kind: ToastKind
  readonly action?: { readonly label: string; readonly run: () => void }
}

let current: Toast | null = null
let seq = 0
const signal = new Signal()

/** Shows a short message with an optional action (usually Undo). A new toast replaces the old one. */
export function showToast(text: string, action?: Toast['action'], kind: ToastKind = 'info') {
  current = { id: ++seq, text, kind, action }
  signal.emit()
}

export function dismissToast(id?: number) {
  if (current === null || (id !== undefined && current.id !== id)) return
  current = null
  signal.emit()
}

const VISIBLE_MS = 4000
/** Drag distances and release speeds (points, points/s) that throw the toast away. */
const DISMISS_DOWN = 36
const DISMISS_SIDE = 0.32
const FLICK = 550

const KIND: Record<ToastKind, { icon: IconName; tint: 'success' | 'danger' | 'accent' | 'plain' }> = {
  done: { icon: 'circle-check', tint: 'success' },
  delete: { icon: 'trash', tint: 'danger' },
  skip: { icon: 'x', tint: 'plain' },
  pin: { icon: 'pinned', tint: 'accent' },
  moved: { icon: 'repeat', tint: 'accent' },
  follow: { icon: 'building-community', tint: 'accent' },
  info: { icon: 'check', tint: 'plain' },
}

/**
 * The single toast host, floating above the tab bar (and the keyboard). It springs up from the
 * bottom, hides after four seconds, and can be swiped down or sideways to dismiss: the pill
 * follows the finger, rubber-bands upward, and a fast flick throws it out even from a short drag.
 * Renders nothing and runs no timer while empty.
 */
export function ToastHost({ bottom }: { bottom: number }) {
  useSyncExternalStore(signal.subscribe, signal.getVersion)
  const toast = current
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboard((inset) => inset)
  const ref = useRef<ViewRef>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const live = useRef<number>(-1)
  live.current = toast?.id ?? -1

  // Leaves along a direction, then unmounts. Shared by the timer and the swipe.
  const leave = useRef((dx: number, dy: number, duration: number) => {
    const id = live.current
    clearTimeout(timer.current)
    const v = ref.current
    if (v === null) return dismissToast(id)
    v.animate(duration, AnimationCurve.EaseOut, () => { v.setTranslation(dx, dy, 0); v.opacity = 0 }).startAnimation()
    setTimeout(() => dismissToast(id), duration * 1000 + 20)
  }).current

  const arm = useRef(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => leave(0, 40, 0.2), VISIBLE_MS)
  }).current

  useLayoutEffect(() => {
    const v = ref.current
    if (toast === null || v === null) return
    v.setTranslation(0, 72, 0)
    v.setScale(0.94, 0.94, 1)
    v.opacity = 0
    v.animateSpring(SPRING.bouncy[0], SPRING.bouncy[1], () => { v.setTranslation(0, 0, 0); v.setScale(1, 1, 1); v.opacity = 1 }).startAnimation()
  }, [toast?.id])

  useEffect(() => {
    if (toast === null) return
    arm()
    return () => clearTimeout(timer.current)
  }, [toast?.id])

  const pan = useMemo(() => {
    const p = new PanGestureRecognizer()
    p.onPan = (r, v) => {
      const width = v.getFrame().width || 1
      const { x, y } = r.translation(v)
      // Down and sideways follow the finger; up resists like a scroll edge.
      const dy = y > 0 ? y : rubberBand(y, 60)
      if (r.state === GestureRecognizerState.Began) clearTimeout(timer.current)
      if (r.state === GestureRecognizerState.Began || r.state === GestureRecognizerState.Changed) {
        v.setTranslation(x, dy, 0)
        v.opacity = 1 - Math.min(0.6, Math.max(Math.abs(x) / width, Math.max(0, dy) / 160))
        return
      }
      if (r.state !== GestureRecognizerState.Ended && r.state !== GestureRecognizerState.Cancelled) return
      const vel = r.velocity(v)
      const ended = r.state === GestureRecognizerState.Ended
      const side = Math.abs(x) > Math.abs(dy)
      if (ended && side && (Math.abs(x) > width * DISMISS_SIDE || (Math.abs(vel.x) > FLICK && Math.sign(vel.x) === Math.sign(x)))) {
        haptic('light')
        // Faster flicks leave faster; never slower than a short ease-out.
        const speed = Math.max(Math.abs(vel.x), 900)
        leave(Math.sign(x || vel.x) * (width + 40), dy, Math.min(0.24, (width - Math.abs(x) + 40) / speed))
        return
      }
      if (ended && !side && (dy > DISMISS_DOWN || vel.y > FLICK)) {
        haptic('light')
        const speed = Math.max(vel.y, 700)
        leave(x, 140, Math.min(0.22, (140 - dy) / speed))
        return
      }
      v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => { v.setTranslation(0, 0, 0); v.opacity = 1 }).startAnimation()
      arm()
    }
    return p
  }, [])

  if (toast === null) return null
  const k = KIND[toast.kind]
  // An inverted pill: near-black on light screens, a raised grey on dark ones.
  const surface = t.dark ? '#2c2c30' : '#1d1d21'
  const tint = k.tint === 'success' ? '#4ade80' : k.tint === 'danger' ? '#ff6b7f' : k.tint === 'accent' ? '#8fb0ff' : '#e4e4e7'
  const lift = Math.max(bottom, keyboard + insets.bottom)
  return (
    <View layout={{ position: 'absolute', left: 16, right: 16, bottom: lift + 10, alignItems: 'center' }} isUserInteractionEnabled>
      {/* A compact pill that hugs its text: icon, message, a text Undo. One soft shadow. */}
      <View
        ref={ref}
        gestureRecognizers={[pan]}
        layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, maxWidth: 360, paddingLeft: 14, paddingRight: toast.action !== undefined ? 4 : 16, gap: 8 }}
        style={{
          background: surface,
          cornerRadius: 20,
          boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, color: t.dark ? '#00000066' : '#0000001f' }],
        }}
      >
        <Icon name={k.icon} size={16} color={tint} />
        <T size="footnote" weight="semibold" color="#fafafa" numberOfLines={1} layout={{ flexShrink: 1, paddingVertical: 10 }}>{toast.text}</T>
        {toast.action !== undefined && (
          <Pressable
            onPress={() => { haptic('light'); toast.action!.run(); leave(0, 24, 0.16) }}
            pressScale={0.92}
            keepKeyboard
            layout={{ height: 36, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }}
          >
            <T size="footnote" weight="bold" color={tint === '#e4e4e7' ? '#8fb0ff' : tint}>{toast.action.label}</T>
          </Pressable>
        )}
      </View>
    </View>
  )
}
