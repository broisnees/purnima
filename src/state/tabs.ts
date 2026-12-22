/**
 * Tab requests between screens. Tapping the tab that is already open sends its screen back to today,
 * like iOS's tap-to-top; a screen can also open another tab.
 */

import { useEffect, useRef } from 'react'

export type TabId = 'calendar' | 'routine' | 'reminders' | 'month' | 'settings'

let open = (_tab: TabId) => {}
/** Home registers how a tab opens. */
export function onOpenTab(f: (tab: TabId) => void) { open = f }
export function openTab(tab: TabId) { open(tab) }

const listeners = new Map<TabId, Set<() => void>>()

export function reselectTab(tab: TabId) {
  for (const l of listeners.get(tab) ?? []) l()
}

/** Runs `fn` (always the latest one) when `tab` is tapped while open. */
export function useTabReselect(tab: TabId, fn: () => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const l = () => ref.current()
    let set = listeners.get(tab)
    if (set === undefined) listeners.set(tab, (set = new Set()))
    set.add(l)
    return () => { set.delete(l) }
  }, [tab])
}
