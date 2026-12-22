import { createContext, useMemo, useSyncExternalStore } from 'react'
import { useRootContext } from 'nitro-ui-renderer'

export interface WindowSize {
  readonly w: number
  readonly h: number
  /** Sideways, with room for two columns: the tabs move to the left edge and pages split. */
  readonly wide: boolean
}

/** The app's window in points; follows a turned phone, a folding screen and split view. */
export function useWindow(): WindowSize {
  const controller = useRootContext()
  const store = useMemo(() => {
    let last: WindowSize = { w: 0, h: 0, wide: false }
    return {
      read: () => {
        const { width: w, height: h } = controller.view.getFrame()
        if (w !== last.w || h !== last.h) last = { w, h, wide: w > h && w >= 560 }
        return last
      },
      subscribe: (onChange: () => void) => {
        const sub = controller.addOnSizeChangedListener(onChange)
        return () => sub.remove()
      },
    }
  }, [controller])
  return useSyncExternalStore(store.subscribe, store.read)
}

/** The tabs as a column on the left edge, without the notch beside them. */
export const RAIL = 78

/** True inside Home's tabs, where the rail already keeps clear of the notch on the left. */
export const InTabs = createContext(false)
