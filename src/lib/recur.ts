/** Upcoming fire times for a repeating reminder, including BS-calendar repeats. */

import { bsMonthLength, bsToDay, dateToDay, dayToAd, dayToBs, bsMaxYear } from './bs'
import type { Repeat } from './nlp'
import { tithiOccurrences, type LunarTarget, type TithiMode } from './tithiRepeat'

const TITHI_MODE: Partial<Record<Repeat, TithiMode>> = { monthlyTithi: 'month', yearlyTithi: 'year', pakshaTithi: 'paksha' }

function atDay(day: number, hour: number, minute: number): number {
  const { y, m, d } = dayToAd(day)
  return new Date(y, m - 1, d, hour, minute, 0, 0).getTime()
}

/**
 * The first `count` fire times strictly after `afterMs`, for a reminder first due at `startMs`.
 * Native code arms them one by one, so repeats keep ringing even if the app is never opened.
 */
export function occurrences(startMs: number, repeat: Repeat, afterMs: number, count: number, lunar?: LunarTarget): number[] {
  if (repeat === 'none') return startMs > afterMs ? [startMs] : []
  const mode = TITHI_MODE[repeat]
  if (mode !== undefined) return tithiOccurrences(startMs, mode, afterMs, count, lunar)
  const start = new Date(startMs)
  const hour = start.getHours()
  const minute = start.getMinutes()
  const startDay = dateToDay(start)
  const out: number[] = []
  const push = (ms: number) => { if (ms > afterMs && ms >= startMs) out.push(ms) }
  switch (repeat) {
    case 'daily':
    case 'weekly': {
      const step = repeat === 'daily' ? 1 : 7
      const afterDay = dateToDay(new Date(afterMs))
      let n = Math.max(0, Math.floor((afterDay - startDay) / step))
      while (out.length < count) push(atDay(startDay + step * n++, hour, minute))
      break
    }
    case 'monthlyAd':
    case 'yearlyAd': {
      const s = dayToAd(startDay)
      const stepMonths = repeat === 'monthlyAd' ? 1 : 12
      const a = new Date(afterMs)
      let i = Math.max(0, Math.floor(((a.getFullYear() - s.y) * 12 + (a.getMonth() + 1 - s.m)) / stepMonths) - 1)
      for (let guard = 0; out.length < count && guard < count * 2 + 24; guard++, i++) {
        const total = s.m - 1 + i * stepMonths
        const y = s.y + Math.floor(total / 12)
        const m = (total % 12) + 1
        const last = new Date(y, m, 0).getDate()
        push(new Date(y, m - 1, Math.min(s.d, last), hour, minute).getTime())
      }
      break
    }
    case 'monthlyBs':
    case 'yearlyBs': {
      const s = dayToBs(startDay)
      if (s === null) return startMs > afterMs ? [startMs] : []
      const stepMonths = repeat === 'monthlyBs' ? 1 : 12
      const aBs = dayToBs(dateToDay(new Date(afterMs))) ?? s
      let i = Math.max(0, Math.floor(((aBs.y - s.y) * 12 + (aBs.m - s.m)) / stepMonths) - 1)
      for (let guard = 0; out.length < count && guard < count * 2 + 24; guard++, i++) {
        const total = s.m - 1 + i * stepMonths
        const y = s.y + Math.floor(total / 12)
        if (y > bsMaxYear()) break
        const m = (total % 12) + 1
        push(atDay(bsToDay(y, m, Math.min(s.d, bsMonthLength(y, m))), hour, minute))
      }
      break
    }
  }
  return out
}

/** How many upcoming times native code keeps per reminder: about a year of dailies. */
export function horizonCount(repeat: Repeat): number {
  switch (repeat) {
    case 'none': return 1
    case 'daily': return 370
    case 'weekly': return 104
    case 'monthlyAd':
    case 'monthlyBs':
    case 'monthlyTithi':
    case 'pakshaTithi': return 36
    case 'yearlyAd':
    case 'yearlyBs':
    case 'yearlyTithi': return 10
  }
}
