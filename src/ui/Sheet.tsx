/**
 * A bottom sheet above everything, tab bar included. NitroUI 0.6.1 has no sheet presentation for
 * a stack screen, so the host sits at the root of Home like the toast host: rounded top corners,
 * a grabber, drag down or tap outside to dismiss.
 */

import { createContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  AnimationCurve, GestureRecognizerState, Keyboard, PanGestureRecognizer, ScrollView, ScrollViewContent, TapGestureRecognizer, View, useSafeAreaInsets,
  type ViewRef,
} from 'nitro-ui-renderer'
import { SystemBars } from 'app-systembars'
import { Signal } from '../state/storage'
import { useKeyboard } from './components'
import { SPRING, project, rubberBand, heading } from './motion'
import { RADIUS, useTheme } from './theme'
import { useWindow } from './window'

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
/** Wider than this a sheet stands in the middle. */
const SHEET_MAX = 640

function SheetFrame({ children, scrolls }: { children: ReactNode; scrolls: boolean }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const win = useWindow()
  // A field in the sheet stays above the keyboard.
  const keyboard = useKeyboard((inset) => inset)
  const up = useRef(0)
  up.current = keyboard
  // On its side a phone is too low for most sheets: the content scrolls inside one no taller than the screen.
  const inner = useRef<ViewRef>(null)
  const [tall, setTall] = useState(0)
  const low = win.wide && win.h < 560 && !scrolls
  useLayoutEffect(() => {
    const h = low ? inner.current?.getFrame().height ?? 0 : 0
    if (Math.abs(h - tall) > 0.5) setTall(h)
  })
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
      if (up.current > 0) void Keyboard.dismiss({ animated: true })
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
      const { x, y } = heading(g, still)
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

  const body = <SheetSettled.Provider value={settled}>{children}</SheetSettled.Provider>
  return (
    <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' }}>
      <View ref={scrim} gestureRecognizers={[tap]} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} style={{ background: t.scrim }} />
      <View
        ref={panel}
        gestureRecognizers={scrolls ? [] : [pan]}
        layout={{ paddingBottom: insets.bottom + keyboard + 12, maxHeight: win.h > 0 && win.h < 560 ? '96%' : '88%', ...(win.w > SHEET_MAX ? { width: SHEET_MAX, alignSelf: 'center' } : undefined) }}
        style={{ background: t.screen, cornerRadius: RADIUS.group, maskedCorners: ['topLeft', 'topRight'] }}
      >
        <View gestureRecognizers={scrolls ? [pan] : []} layout={{ alignItems: 'center', paddingTop: scrolls ? 10 : 8, paddingBottom: scrolls ? 12 : 4 }}>
          <View layout={{ width: 36, height: 5 }} style={{ background: t.selected, cornerRadius: 2.5 }} />
        </View>
        {low ? (
          <ScrollView layout={{ height: Math.min(tall === 0 ? win.h * 0.8 : tall, win.h * 0.96 - insets.bottom - keyboard - 34), flex: 0 }} showsVerticalScrollIndicator={false}>
            <ScrollViewContent><View ref={inner}>{body}</View></ScrollViewContent>
          </ScrollView>
        ) : body}
      </View>
    </View>
  )
}
