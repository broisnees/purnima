import { NPT_OFFSET_MIN, tithiAtMs, tithiBoundary, tithiEndMs } from './astro'
import { adLabel, bsLabel, formatClock } from './format'
import type { Lang } from './i18n'

const DAY = 86400000
const offset = NPT_OFFSET_MIN * 60000

export interface TithiSpan {
  tithi: number
  start: number
  end: number
}

/** All tithis overlapping the Nepal civil date, including ones between two sunrises.
 * Keep their actual endpoints, even when they fall on the previous or following date.
 * Printed day labels are deliberately independent of the astronomical intervals. */
export function tithiSpans(day: number): TithiSpan[] {
  const midnight = day * DAY - offset
  let start = tithiBoundary(midnight, 0)
  let instant = midnight
  const spans: TithiSpan[] = []
  while (start < midnight + DAY) {
    const end = tithiEndMs(instant)
    if (!Number.isFinite(end) || end <= start) throw new Error('Invalid tithi boundary')
    spans.push({ tithi: tithiAtMs(instant), start, end })
    start = end
    instant = end + 1000 // clear the root solver's rounding error
  }
  return spans
}

export function nepalStamp(ms: number, primary: 'bs' | 'ad', lang: Lang): string {
  const minute = Math.round((ms + offset) / 60000)
  const day = Math.floor(minute / 1440)
  const time = minute - day * 1440
  const date = (primary === 'bs' && bsLabel(day, lang)) || adLabel(day, lang)
  return `${date} · ${formatClock(Math.floor(time / 60), time % 60, lang)}`
}
