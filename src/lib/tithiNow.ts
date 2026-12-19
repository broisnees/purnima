/**
 * A day is named by the tithi at its sunrise, as printed patros do, but the next tithi can begin
 * later that day. Once that time has passed the wording must say so, not "starts at".
 */

import { useEffect, useState } from 'react'
import { tithiName } from './astro'
import { tr, type Lang } from './i18n'

/** True once `ms` has passed. Arms one timer for that instant; nothing polls. */
export function usePassed(ms: number | undefined): boolean {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    if (ms === undefined) return
    const wait = ms - Date.now()
    // Only today's change matters live; longer waits are refreshed on the next render anyway.
    if (wait <= 0 || wait > 86_400_000) return
    const id = setTimeout(() => setNow(Date.now()), wait + 500)
    return () => clearTimeout(id)
  }, [ms])
  return ms !== undefined && now >= ms
}

/**
 * The line under a day's tithi: "until 10:24 PM" while it lasts, then "Ekadashi since 10:24 PM"
 * on today, or "Ekadashi from 10:24 PM" on a past day.
 */
export function tithiChangeLine(tithi: number, endLabel: string, passed: boolean, isToday: boolean, lang: Lang): string {
  if (!passed) return tr('untilTime', lang, endLabel)
  const next = tithiName((tithi + 1) % 30, lang === 'ne')
  if (lang === 'ne') return isToday ? `${endLabel} देखि ${next} लागिसक्यो` : `${endLabel} देखि ${next}`
  return isToday ? `${next} since ${endLabel}` : `${next} from ${endLabel}`
}
