import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeMoonGlobeView } from './NativeMoonGlobeView.nitro'

export interface MoonGlobeProps extends SharedViewProps {
  /** Lunar day 0 to 29. 14 is full, 29 is new, waxing is lit on the right. */
  tithi: number
  /** Fires when a drag starts spinning the globe, so a surrounding sheet can ignore it. */
  onSpinStart?: () => void
  /** A single tap on the globe. */
  onTap?: () => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    MoonGlobe: { view: NativeMoonGlobeView; props: MoonGlobeProps }
  }
}

/** A real 3D moon textured from the LRO colour map, lit for the given tithi. Square, transparent around the limb. */
export const MoonGlobe = registerView('MoonGlobe', () => new NativeMoonGlobeView(), {
  ...viewPropsSetters,
  tithi: (view, tithi) => { view.tithi = tithi },
  onSpinStart: (view, cb) => { view.onSpinStart = cb },
  onTap: (view, cb) => { view.onTap = cb },
})

export { MoonSaver } from './MoonSaver.nitro'
