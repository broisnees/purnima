import { SystemBars as SystemBarsObject } from './SystemBars.nitro'

export { SystemBars } from './SystemBars.nitro'

let bars: SystemBarsObject | null = null

/** Light icons on a dark screen, dark icons on a light one. */
export function setBarIcons(style: 'light' | 'dark') {
  bars ??= new SystemBarsObject()
  bars.setIconStyle(style)
}
