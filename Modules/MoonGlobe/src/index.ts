import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeMoonGlobeView } from './NativeMoonGlobeView.nitro'
import { NativeTodayLightView } from './NativeTodayLightView.nitro'

export interface MoonGlobeProps extends SharedViewProps {
  /** Lunar day 0 to 29. 14 is full, 29 is new, waxing is lit on the right. */
  tithi: number
  /** Sways slowly by itself while it is on screen, the way libration rocks the real moon. */
  ambient?: boolean
  /** Fires when a drag starts spinning the globe, so a surrounding sheet can ignore it. */
  onSpinStart?: () => void
  /** A single tap on the globe. */
  onTap?: () => void
}

/** In the order the shader numbers them. */
export const TODAY_SCENES = ['arc', 'strings', 'aurora', 'drops', 'calm'] as const
export const TODAY_LOOKS = ['clear', 'electric', 'molten'] as const

export interface TodayLightProps extends SharedViewProps {
  scene: (typeof TODAY_SCENES)[number]
  look: (typeof TODAY_LOOKS)[number]
  /** `#rrggbb` */
  tint: string
  /** A bundled font asset; the phone's font without one. */
  font?: string
  first: string
  /** The number the first melts into and back. */
  second?: string
  /** True when the second number takes over, false when the first is back. */
  onTurn?: (second: boolean) => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    MoonGlobe: { view: NativeMoonGlobeView; props: MoonGlobeProps }
    TodayLight: { view: NativeTodayLightView; props: TodayLightProps }
  }
}

/** A real 3D moon textured from the LRO colour map, lit for the given tithi. Square, transparent around the limb. */
export const MoonGlobe = registerView('MoonGlobe', () => new NativeMoonGlobeView(), {
  ...viewPropsSetters,
  tithi: (view, tithi) => { view.tithi = tithi },
  ambient: (view, on) => { view.ambient = on === true },
  onSpinStart: (view, cb) => { view.onSpinStart = cb },
  onTap: (view, cb) => { view.onTap = cb },
})

/** Today's number and a living light behind it, 30 times a second and only while its window shows. Fills its box, opaque. */
export const TodayLight = registerView('TodayLight', () => new NativeTodayLightView(), {
  ...viewPropsSetters,
  scene: (view, scene) => { view.scene = TODAY_SCENES.indexOf(scene) },
  look: (view, look) => { view.look = TODAY_LOOKS.indexOf(look) },
  tint: (view, tint) => { view.tint = parseInt(tint.slice(1), 16) },
  font: (view, font) => { view.font = font ?? '' },
  first: (view, first) => { view.first = first },
  second: (view, second) => { view.second = second ?? '' },
  onTurn: (view, cb) => { view.onTurn = cb },
})

export { MoonSaver } from './MoonSaver.nitro'
