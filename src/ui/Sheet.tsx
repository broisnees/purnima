/**
 * A bottom sheet above everything, tab bar included. NitroUI 0.6.1 has no sheet presentation for
 * a stack screen, so the host sits at the root of Home like the toast host: rounded top corners,
 * a grabber, drag down or tap outside to dismiss.
 */

import { createContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  AnimationCurve, GestureRecognizerState, PanGestureRecognizer, TapGestureRecognizer, View, useSafeAreaInsets,
  type ViewRef,
} from 'nitro-ui-renderer'
import { SystemBars } from 'app-systembars'
import { Signal } from '../state/storage'
import { SPRING, project, rubberBand } from './motion'
import { RADIUS, useTheme } from './theme'

let content: { readonly id: number; readonly node: ReactNode; readonly scrolls: boolean } | null = null
let seq = 0
let close: ((then?: () => void) => void) | null = null
const signal = new Signal()

// Android Back (button or edge swipe) closes an open sheet instead of the screen or the app.
let bars: SystemBars | null = null
function claimBack(on: boolean) {
  try {
    bars ??= new SystemBars()
    bars.setBackHandler(on ? () => dismissSheet() : undefined)
  } catch {}
}

/** `scrolls`: the content scrolls itself, so only the grabber strip drags the sheet down. */
export function presentSheet(node: ReactNode, opts?: { scrolls?: boolean }) {
  if (content === null) claimBack(true)
  content = { id: ++seq, node, scrolls: opts?.scrolls === true }
  signal.emit()
}

/** Slides the sheet away, then runs `then` (a jump the sheet asked for lands as it leaves). */
export function dismissSheet(then?: () => void) {
  if (content === null) {
    then?.()
    return
  }
  if (close !== null) {
    close(then)
    return
  }
  content = null
  claimBack(false)
  signal.emit()
  then?.()
}

function clear() {
  content = null
  close = null
  claimBack(false)
  signal.emit()
}

const readContent = () => content

/** Stack screens above Home mount their own host; Home's stays empty while one is mounted. */
let overlays = 0
const readOverlays = () => overlays

export function SheetHost({ overlay = false }: { overlay?: boolean }) {
  useLayoutEffect(() => {
    if (!overlay) return
    overlays += 1
    signal.emit()
    return () => {
      overlays -= 1
      signal.emit()
    }
  }, [overlay])
  const covered = useSyncExternalStore(signal.subscribe, readOverlays) > 0 && !overlay
  // The content itself is the snapshot: the React Compiler treats a module variable read during
  // render as constant, and kept showing the first sheet it rendered.
  const current = useSyncExternalStore(signal.subscribe, readContent)
  if (current === null || covered) return null
  return <SheetFrame key={current.id} scrolls={current.scrolls}>{current.node}</SheetFrame>
}

/**
 * Bumps once the sheet has slid in. Android left images that first loaded while the panel was
 * still off-screen unpainted (icons the app had not drawn yet); Icon keys its image on this so it
 * loads again on-screen.
 */
export const SheetSettled = createContext(0)

/** Off-screen start; taller than any sheet here, short enough that the spring stays quick. */
const OFFSCREEN = 720

function SheetFrame({ children, scrolls }: { children: ReactNode; scrolls: boolean }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const scrim = useRef<ViewRef>(null)
  const panel = useRef<ViewRef>(null)
  const [settled, setSettled] = useState(0)

  useLayoutEffect(() => {
    const p = panel.current
    const s = scrim.current
    if (p === null || s === null) return
    // The panel lays out in place but invisible for one frame: on Android, images inside a view
    // first laid out off-screen did not paint until the next re-render.
    p.opacity = 0
    s.opacity = 0
    const enter = setTimeout(() => {
      p.setTranslation(0, p.getFrame().height || OFFSCREEN, 0)
      p.opacity = 1
      s.animate(0.22, AnimationCurve.EaseOut, () => { s.opacity = 1 }).startAnimation()
      p.animateSpring(SPRING.settle[0], SPRING.settle[1], () => p.setTranslation(0, 0, 0)).startAnimation()
    }, 16)
    const settle = setTimeout(() => setSettled(1), 120)
    let leaving = false
    close = (then) => {
      if (leaving) return
      leaving = true
      const h = p.getFrame().height || OFFSCREEN
      s.animate(0.18, AnimationCurve.EaseIn, () => { s.opacity = 0 }).startAnimation()
      p.animate(0.2, AnimationCurve.EaseIn, () => p.setTranslation(0, h, 0)).startAnimation()
      setTimeout(() => {
        clear()
        then?.()
      }, 200)
    }
    return () => {
      clearTimeout(enter)
      clearTimeout(settle)
      close = null
    }
  }, [])

  const tap = useMemo(() => {
    const r = new TapGestureRecognizer()
    r.onTap = () => dismissSheet()
    return r
  }, [])

  const pan = useMemo(() => {
    const r = new PanGestureRecognizer()
    r.gestureRecognizerShouldBegin = (g) => {
      const still = scrim.current
      if (still === null) return false
      const { x, y } = g.translation(still)
      return y > 0 && y > Math.abs(x)
    }
    r.onPan = (g) => {
      const v = panel.current
      const still = scrim.current
      if (v === null || still === null) return
      const y = g.translation(still).y
      // Dragging up past the rest position resists; down follows the finger.
      const dy = y < 0 ? rubberBand(y, 120) : y
      if (g.state === GestureRecognizerState.Began || g.state === GestureRecognizerState.Changed) {
        v.setTranslation(0, dy, 0)
        return
      }
      if (g.state !== GestureRecognizerState.Ended && g.state !== GestureRecognizerState.Cancelled) return
      const h = v.getFrame().height || OFFSCREEN
      const landing = dy + project(g.velocity(still).y, 0.99)
      if (g.state === GestureRecognizerState.Ended && landing > h * 0.4) dismissSheet()
      else v.animateSpring(SPRING.snappy[0], SPRING.snappy[1], () => v.setTranslation(0, 0, 0)).startAnimation()
    }
    return r
  }, [])

  return (
    <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' }}>
      <View ref={scrim} gestureRecognizers={[tap]} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} style={{ background: t.scrim }} />
      <View
        ref={panel}
        gestureRecognizers={scrolls ? [] : [pan]}
        layout={{ paddingBottom: insets.bottom + 12, maxHeight: '88%' }}
        style={{ background: t.screen, cornerRadius: RADIUS.group, maskedCorners: ['topLeft', 'topRight'] }}
      >
        <View gestureRecognizers={scrolls ? [pan] : []} layout={{ alignItems: 'center', paddingTop: scrolls ? 10 : 8, paddingBottom: scrolls ? 12 : 4 }}>
          <View layout={{ width: 36, height: 5 }} style={{ background: t.selected, cornerRadius: 2.5 }} />
        </View>
        <SheetSettled.Provider value={settled}>{children}</SheetSettled.Provider>
      </View>
    </View>
  )
}
