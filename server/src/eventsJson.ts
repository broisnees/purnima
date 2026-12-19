/** The readable event shape used by JSON export, bulk replace, AI proposals and the agent API. */
import type { WireEvent } from '../../shared/api'
import { dayToAd } from '../../src/lib/bs'
import { formatBs } from './dates'
import { HttpError } from './http'
import { type EventInput, parseEvent } from './validate'

export interface JsonEvent {
  id?: string
  title: string
  titleNe?: string
  start: string
  end?: string
  holiday?: boolean
  icon?: string
  color?: string
  note?: string
  repeat?: WireEvent['repeat']
}

export function formatAd(day: number): string {
  const a = dayToAd(day)
  return `ad:${a.y}-${String(a.m).padStart(2, '0')}-${String(a.d).padStart(2, '0')}`
}

export function toJson(e: WireEvent): JsonEvent {
  return {
    id: e.id,
    title: e.title,
    ...(e.titleNe !== undefined && { titleNe: e.titleNe }),
    start: formatBs(e.start),
    ...(e.end !== e.start && { end: formatBs(e.end) }),
    ...(e.holiday && { holiday: true }),
    ...(e.icon !== undefined && { icon: e.icon }),
    ...(e.color !== undefined && { color: e.color }),
    ...(e.note !== undefined && { note: e.note }),
    ...(e.repeat !== 'none' && { repeat: e.repeat }),
  }
}

/** Validates a list; every entry is checked and every problem reported before anything is written. */
export function parseJsonEvents(list: unknown, max = 2000): (EventInput & { id?: string })[] {
  if (!Array.isArray(list)) throw new HttpError(400, 'events must be a list')
  if (list.length > max) throw new HttpError(400, `at most ${max} events at once`)
  const errors: { index: number; title?: string; error: string }[] = []
  const out: (EventInput & { id?: string })[] = []
  list.forEach((raw, index) => {
    try {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new HttpError(400, 'must be an object')
      const { id, ...rest } = raw as Record<string, unknown>
      if (id !== undefined && id !== null && typeof id !== 'string') throw new HttpError(400, 'id must be a string')
      out.push({ ...parseEvent(rest, false), ...(typeof id === 'string' && id !== '' && { id }) })
    } catch (e) {
      if (!(e instanceof HttpError)) throw e
      const title = (raw as { title?: unknown })?.title
      errors.push({ index, ...(typeof title === 'string' && { title }), error: e.message })
    }
  })
  if (errors.length > 0) throw new HttpError(400, `${errors.length} of ${list.length} events have problems; nothing was saved`, { errors })
  return out
}
