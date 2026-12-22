/**
 * Pinch zoom for the month grid. The whole month is one sheet of tiles; between two zooms it is that sheet
 * stretched, which costs one transform a frame. Halfway to the next zoom the tiles are laid out again for
 * it under the fingers, so names appear while they still move, and letting go settles on whole columns.
 */

import { AnimationCurve, GestureRecognizerState, type ViewRef } from 'nitro-ui-renderer'
import { PinchGestureRecognizer } from 'app-pinch'
import { ZOOMS, type Zoom } from './DayCell'
import { haptic } from './feedback'
import { SPRING, rubberBand } from './motion'

/** Space beside the grid, inside which the neighbouring columns peek. */
export const EDGE = 10
/** A zoom's magnification, 1 for the whole month. */
const MAG = ZOOMS.map((z) => 7 / z.columns)
const MAX = MAG[2]!
/** Past the midpoint by this much before the tiles change, so they never flicker between two. */
const HOLD = 1.05

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export class GridZoom {
  readonly pinch = new PinchGestureRecognizer()
  sheet: ViewRef | null = null
  /** The weekday names over the columns. */
  readonly labels: (ViewRef | null)[] = []
  /** Everything under the grid. */
  below: ViewRef | null = null
  pinching = false
  /** Re-renders the tiles for a zoom. */
  onLevel: (level: Zoom) => void = () => {}
  /** The zoom I left the grid on. */
  onRest: (level: Zoom) => void = () => {}

  private level: Zoom = 0
  private asked: Zoom = 0
  private width = 0
  private rows = 5
  private heights: readonly number[] = [0, 0, 0]
  /** What is on screen: magnification, points scrolled sideways, and how far the sheet's top is off its place. */
  private z = 1
  private x = 0
  private y = 0
  /** The spot of the month under the fingers, as fractions of the sheet, and its magnification at the start. */
  private grip = { u: 0, v: 0, z: 1 }
  private settling: Zoom | null = null

  constructor() {
    this.pinch.onPinch = () => this.pinched()
  }

  /** After every layout: the size of the grid now. True when the tiles just changed zoom. */
  laidOut(level: Zoom, width: number, rows: number, heights: readonly number[]) {
    const first = this.width === 0
    const changed = level !== this.level
    this.width = width - 2 * EDGE
    this.rows = rows
    this.heights = heights
    this.level = level
    if (first || (changed && !this.pinching && this.settling === null)) {
      this.asked = level
      this.z = MAG[level]!
    }
    if (this.settling === level) this.settle(level)
    else this.place()
  }

  /** Where the finger came down, in the grid. */
  get down() { return { x: this.pinch.downX, y: this.pinch.downY } }

  /** Goes to a zoom on its own, without keeping it as mine. */
  go(level: Zoom) {
    if (level === this.level || this.pinching) return
    this.asked = level
    this.settling = level
    this.onLevel(level)
  }

  /** The tile under a point of the grid, as its place in the month's cells. Points beside or past it take the nearest. */
  tileUnder(x: number, y: number): number {
    const column = clamp(Math.floor((x - EDGE + this.x) / ((this.width * this.z) / 7)), 0, 6)
    const row = clamp(Math.floor((y - this.y) / this.tileAt(this.z)), 0, this.rows - 1)
    return row * 7 + column
  }

  get zoomed() { return this.level > 0 }
  get left() { return this.x }
  /** How far the month can go sideways. */
  get reach() { return this.reachAt(MAG[this.level]!) }
  private reachAt(z: number) { return Math.max(0, this.width * (z - 1)) }

  private tileAt(z: number): number {
    const h = this.heights
    if (z <= 1) return h[0]! * z
    const i = z < MAG[1]! ? 0 : 1
    const part = (z - MAG[i]!) / (MAG[i + 1]! - MAG[i]!)
    return h[i]! + (h[i + 1]! - h[i]!) * part
  }

  /** Puts the sheet, the weekday names and what is below where `z`, `x` and `y` say. */
  private place() {
    const own = MAG[this.level]!
    const wide = this.width * this.z
    const base = this.width * own
    const tall = this.tileAt(this.z) * this.rows
    const baseTall = this.heights[this.level]! * this.rows
    // A view scales about its centre.
    this.sheet?.setScale(this.z / own, baseTall === 0 ? 1 : tall / baseTall, 1)
    this.sheet?.setTranslation(-this.x + (wide - base) / 2, this.y + (tall - baseTall) / 2, 0)
    this.below?.setTranslation(0, this.y + tall - baseTall, 0)
    const column = wide / 7
    this.labels.forEach((l, i) => l?.setTranslation(EDGE - this.x + column * (i + 0.5) - LABEL / 2, 0, 0))
  }

  private spring(preset: readonly [number, number] = SPRING.settle) {
    this.sheet?.animateSpring(preset[0], preset[1], () => this.place()).startAnimation()
  }

  private pinched() {
    const p = this.pinch
    if (p.state === GestureRecognizerState.Began) {
      this.pinching = true
      this.settling = null
      const tall = this.tileAt(this.z) * this.rows
      this.grip = { u: (this.x + p.focusX - EDGE) / (this.width * this.z), v: (p.focusY - this.y) / tall, z: this.z }
      return
    }
    if (!this.pinching) return
    if (p.state === GestureRecognizerState.Changed) {
      const raw = this.grip.z * p.scale
      // Smaller than a month or larger than three days it resists.
      this.z = raw < 1 ? 1 + rubberBand(raw - 1, 0.35) : raw > MAX ? MAX + rubberBand(raw - MAX, 0.8) : raw
      this.x = clamp(this.grip.u * this.width * this.z - (p.focusX - EDGE), Math.min(0, this.reachAt(this.z)), this.reachAt(this.z))
      if (this.z < 1) this.x = (this.width * (this.z - 1)) / 2
      this.y = p.focusY - this.grip.v * this.tileAt(this.z) * this.rows
      const next = this.nearest(this.z, HOLD)
      if (next !== this.asked) {
        this.asked = next
        haptic('selection')
        this.onLevel(next)
      }
      this.place()
      return
    }
    this.pinching = false
    // A quick pinch carries on to the next zoom.
    const goal = this.nearest(clamp(this.z + clamp(p.velocity * this.grip.z * 0.12, -0.5, 0.5), 1, MAX), 1)
    if (goal !== this.asked) haptic('selection')
    this.asked = goal
    this.onRest(goal)
    if (goal === this.level) this.settle(goal)
    else {
      this.settling = goal
      this.onLevel(goal)
    }
  }

  /** The zoom closest to a magnification; the current one holds on by `hold`. */
  private nearest(z: number, hold: number): Zoom {
    let level = this.asked as number
    while (level < 2 && z > Math.sqrt(MAG[level]! * MAG[level + 1]!) * hold) level++
    while (level > 0 && z < Math.sqrt(MAG[level]! * MAG[level - 1]!) / hold) level--
    return level as Zoom
  }

  private settle(level: Zoom) {
    this.settling = null
    // The page takes over whatever the sheet moved up or down; only what it cannot take springs back.
    this.y += this.pinch.scrollBy(-this.y)
    this.place()
    const grown = MAG[level]! / this.z
    const middle = this.width / 2
    this.x = this.snap((this.x + middle) * grown - middle)
    this.z = MAG[level]!
    this.y = 0
    this.spring()
  }

  /** The nearest place where whole columns fill the screen. */
  private snap(x: number): number {
    const column = (this.width * MAG[this.level]!) / 7
    return clamp(Math.round(x / column) * column, 0, this.reach)
  }

  /** Follows a finger sideways and returns what the month could not take, for the page turn. */
  drag(from: number, dx: number): number {
    const want = from - dx
    this.x = clamp(want, 0, this.reach)
    this.place()
    return this.x - want
  }

  /** Lets go at a place: glides on to whole columns. */
  release(landing: number) {
    this.x = this.snap(landing)
    this.spring()
  }

  /** Shows an end of the month: -1 its first columns, 1 its last. */
  jump(side: number) {
    this.x = side < 0 ? 0 : this.reach
    this.place()
  }

  /** Brings a column into view. */
  reveal(column: number, animated: boolean) {
    if (!this.zoomed || this.pinching || this.width === 0) return
    const w = (this.width * MAG[this.level]!) / 7
    const at = column * w
    if (at >= this.x - 1 && at + w <= this.x + this.width + 1) return
    this.x = this.snap(at - (this.width - w) / 2)
    if (animated) this.spring()
    else this.place()
  }

  /** The tiles for the new zoom come up out of the old ones. */
  fade() {
    const v = this.sheet
    if (v === null) return
    v.opacity = 0.55
    v.animate(0.22, AnimationCurve.EaseOut, () => { v.opacity = 1 }).startAnimation()
  }
}

/** The width of a weekday name's box, centred on its column. */
export const LABEL = 54
