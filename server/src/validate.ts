import type { EventRepeat, OrgKind, WireEvent } from '../../shared/api'
import { EVENT_ICONS } from '../../shared/api'
import { festivalKeys, parseDay } from './dates'
import { HttpError } from './http'

export type EventInput = Omit<WireEvent, 'id'>

const COLOR = /^#[0-9a-f]{6}$/i
const REPEATS: readonly EventRepeat[] = ['none', 'yearly-bs', 'yearly-ad']
const KINDS: readonly OrgKind[] = ['school', 'office', 'government', 'community']
const ICONS: ReadonlySet<string> = new Set(EVENT_ICONS)
const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/
const EVENT_FIELDS = new Set(['title', 'titleNe', 'start', 'end', 'holiday', 'icon', 'color', 'note', 'repeat', 'hides'])
const ORG_FIELDS = new Set(['slug', 'name', 'kind', 'color', 'public', 'visibility', 'about', 'website', 'weekStart', 'weekend', 'publicReason'])

function bad(message: string): never {
  throw new HttpError(400, message)
}

function onlyFields(body: Record<string, unknown>, allowed: Set<string>): void {
  for (const k of Object.keys(body)) if (!allowed.has(k)) bad(`unknown field "${k}"`)
}

/** Length in characters, not UTF-16 units, so Devanagari counts the way people see it. */
function chars(s: string): number {
  return [...s].length
}

function text(v: unknown, field: string, max: number, required: true): string
function text(v: unknown, field: string, max: number, required?: false): string | undefined
function text(v: unknown, field: string, max: number, required = false): string | undefined {
  if (v === undefined || v === null || v === '') {
    if (required) bad(`${field} is required`)
    return undefined
  }
  if (typeof v !== 'string') bad(`${field} must be a string`)
  const s = v.trim()
  if (s === '' && required) bad(`${field} is required`)
  if (chars(s) > max) bad(`${field} is longer than ${max} characters`)
  return s === '' ? undefined : s
}

function color(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string' || !COLOR.test(v)) bad(`${field} must be #rrggbb`)
  return v.toLowerCase()
}

/** Validates a whole event. `core` allows `hides`. Optional fields that are null or "" are dropped. */
export function parseEvent(body: Record<string, unknown>, core: boolean): EventInput {
  onlyFields(body, EVENT_FIELDS)
  const title = text(body.title, 'title', 120, true)
  const start = parseDay(body.start, 'start')
  const end = body.end === undefined || body.end === null || body.end === '' ? start : parseDay(body.end, 'end')
  if (end < start) bad('end is before start')
  if (end - start + 1 > 366) bad('an event spans at most 366 days')
  const holiday = body.holiday ?? false
  if (typeof holiday !== 'boolean') bad('holiday must be true or false')
  const icon = text(body.icon, 'icon', 40)
  if (icon !== undefined && !ICONS.has(icon)) bad(`icon "${icon}" is not one of the built-in icons`)
  const repeat = body.repeat ?? 'none'
  if (!REPEATS.includes(repeat as EventRepeat)) bad(`repeat must be one of ${REPEATS.join(', ')}`)
  const hides = text(body.hides, 'hides', 80)
  if (hides !== undefined) {
    if (!core) bad('only core events can hide a computed festival')
    if (!festivalKeys().some((f) => f.key === hides)) bad(`hides: "${hides}" is not a computed festival key`)
  }
  return {
    title,
    titleNe: text(body.titleNe, 'titleNe', 120),
    start,
    end,
    holiday,
    icon,
    color: color(body.color, 'color'),
    note: text(body.note, 'note', 1000),
    repeat: repeat as EventRepeat,
    hides,
  }
}

/** public: in the app's directory. code: hidden, anyone with the join code follows. invite: one-time links only. */
export type Visibility = 'public' | 'code' | 'invite'
export const VISIBILITIES: readonly Visibility[] = ['public', 'code', 'invite']

export interface OrgFields {
  name?: string
  kind?: OrgKind
  color?: string
  visibility?: Visibility
  about?: string | null
  website?: string | null
  /** Why the calendar should be listed publicly; required when asking for a listing. */
  publicReason?: string
  weekStart?: number
  weekend?: number[]
}

/** A partial org profile. `null` or "" clears about and website. */
export function parseOrgFields(body: Record<string, unknown>, create: boolean): OrgFields {
  onlyFields(body, create ? ORG_FIELDS : new Set([...ORG_FIELDS].filter((f) => f !== 'slug')))
  const out: OrgFields = {}
  if (create || body.name !== undefined) out.name = text(body.name, 'name', 80, true)
  if (create || body.kind !== undefined) {
    if (!KINDS.includes(body.kind as OrgKind)) bad(`kind must be one of ${KINDS.join(', ')}`)
    out.kind = body.kind as OrgKind
  }
  if (create || body.color !== undefined) out.color = color(body.color, 'color') ?? bad('color is required')
  if (body.visibility !== undefined) {
    if (!VISIBILITIES.includes(body.visibility as Visibility)) bad(`visibility must be one of ${VISIBILITIES.join(', ')}`)
    out.visibility = body.visibility as Visibility
  } else if (create || body.public !== undefined) {
    // The older boolean: listed, or reachable by join code.
    if (typeof body.public !== 'boolean') bad('visibility must be one of public, code, invite')
    out.visibility = body.public ? 'public' : 'code'
  }
  if (body.weekStart !== undefined) {
    if (!Number.isInteger(body.weekStart) || (body.weekStart as number) < 0 || (body.weekStart as number) > 6) bad('weekStart must be 0 (Sunday) to 6 (Saturday)')
    out.weekStart = body.weekStart as number
  }
  if (body.weekend !== undefined) {
    const w = body.weekend
    if (!Array.isArray(w) || w.length > 3 || !w.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || new Set(w).size !== w.length) bad('weekend must be up to 3 different days, 0 (Sunday) to 6 (Saturday)')
    out.weekend = [...(w as number[])].sort()
  }
  if (body.about !== undefined) out.about = text(body.about, 'about', 500) ?? null
  if (body.website !== undefined) {
    const w = text(body.website, 'website', 200) ?? null
    if (w !== null && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(w)) bad('website must be an http(s) URL')
    out.website = w
  }
  if (body.publicReason !== undefined) {
    const r = text(body.publicReason, 'publicReason', 500)
    if (r === undefined || chars(r) < 10) bad('publicReason must say in at least 10 characters why the calendar should be public')
    out.publicReason = r
  }
  return out
}

export function parseSlug(v: unknown): string {
  if (typeof v !== 'string' || !SLUG.test(v)) bad('slug must be 2 to 40 characters: lowercase letters, digits and dashes, starting with a letter or digit')
  if (v === 'core') bad('"core" is reserved')
  return v
}
