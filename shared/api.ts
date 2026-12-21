/**
 * The wire contract between the Purnima server and the apps. Types only: both sides import it.
 *
 * Model: the app computes Bikram Sambat dates, tithis and the standard festivals on the device,
 * so it works offline and opens instantly. The server publishes corrections and additions:
 *
 * - "core" (maintained by the Purnima maintainer): BS month-length tables, tithi overrides for
 *   days where the published panchang differs from the computation, and national events, which
 *   can hide a computed festival (`hides`) and replace it with the official date.
 * - organisations (schools, offices, government bodies, communities): their own holidays and
 *   events, a brand colour and a logo. Users follow an organisation with its join code, or pick
 *   it from the public directory.
 *
 * Dates are day numbers: whole days since 1970-01-01 (see src/lib/bs.ts), so there is no time
 * zone and no format to parse.
 *
 * Sync is a delta per source. The app sends its cursor for every source it holds
 * (`GET /v1/sync?c=core:120,kmc-school:0`) and gets only rows whose revision is newer, plus
 * tombstones. Cursor 0 means "send everything". The response carries an ETag; an unchanged
 * request answers 304 without touching the event tables.
 */

export const API_VERSION = 1

export type OrgKind = 'school' | 'office' | 'government' | 'community'

/** Built-in icon names the app ships. Unknown names fall back to `calendar-event`. */
export const EVENT_ICONS = [
  'calendar-event', 'school', 'briefcase', 'building', 'building-bank', 'building-community', 'flag', 'star',
  'gift', 'book', 'trophy', 'heart', 'confetti', 'users', 'friends', 'beach', 'cake', 'music', 'plane',
  'run', 'barbell', 'coffee', 'world', 'sparkles', 'tools', 'sunrise', 'moon-stars', 'bed', 'list-check',
  'calendar-time', 'pencil', 'sun', 'moon', 'bell',
] as const
export type EventIcon = (typeof EVENT_ICONS)[number]

export interface OrgProfile {
  readonly slug: string
  readonly name: string
  readonly kind: OrgKind
  /** `#rrggbb`. */
  readonly color: string
  /** Path of the PNG logo on the server, with a content hash so it caches forever; absent when none. */
  readonly logo?: string
  readonly about?: string
  readonly website?: string
  /** Listed in the public directory. Private organisations are reachable only by join code. */
  readonly public: boolean
  /** First day of the week, 0 Sunday to 6 Saturday. Absent means Sunday, as in Nepal. */
  readonly weekStart?: number
  /** Weekly days off, 0 Sunday to 6 Saturday, shown as holidays. Absent means Saturday only. */
  readonly weekend?: readonly number[]
}

export type EventRepeat = 'none' | 'yearly-bs' | 'yearly-ad'

export interface WireEvent {
  readonly id: string
  readonly title: string
  readonly titleNe?: string
  /** First day (day number). */
  readonly start: number
  /** Last day, inclusive. Equal to `start` for a one-day event. */
  readonly end: number
  /** A day off: drawn red like a public holiday. */
  readonly holiday: boolean
  readonly icon?: string
  /** `#rrggbb`; defaults to the organisation's colour. */
  readonly color?: string
  readonly note?: string
  readonly repeat: EventRepeat
  /**
   * Core only: the key of a computed festival this event replaces in the BS year of `start`,
   * for example `laxmi-puja`. Keys are the English names in kebab case (src/lib/festivals.ts).
   */
  readonly hides?: string
}

export interface BsYearRow {
  readonly year: number
  /** Twelve month lengths, 29–32 days. */
  readonly months: readonly number[]
}

export interface TithiRow {
  readonly day: number
  /** 0–29: Shukla Pratipada … Purnima (14), Krishna Pratipada (15) … Aunsi (29). */
  readonly tithi: number
}

export interface SourceDelta {
  /** `core` or an organisation slug. */
  readonly source: string
  /** The new cursor for this source. */
  readonly rev: number
  /** True when the request's cursor was 0: the client replaces what it holds for this source. */
  readonly full: boolean
  /** Organisations only, present when the profile changed since the cursor. */
  readonly org?: OrgProfile
  /** The organisation no longer exists: the client drops it. */
  readonly gone?: boolean
  /** With `gone`: the calendar is invite-only and this install has no valid follower key. */
  readonly locked?: boolean
  readonly events: readonly WireEvent[]
  /** Ids of events deleted since the cursor. */
  readonly deleted: readonly string[]
  /** Core only. A row with no months withdraws that year (back to the built-in table). */
  readonly bsYears?: readonly BsYearRow[]
  /** Core only. Rows with `tithi: -1` remove an override. */
  readonly tithis?: readonly TithiRow[]
}

// Raise when a new offline calendar baseline ships. A matching feed is
// authoritative, including removals of events and corrected tithis.
export const CORE_EDITION = 1

/** `GET /v1/sync?c=source:cursor,…` (at most 20 sources). */
export interface SyncResponse {
  readonly coreEdition?: number
  readonly sources: readonly SourceDelta[]
  /** Server time, epoch ms. */
  readonly now: number
}

/** `GET /v1/join/:code`, and `POST /v1/invite/:token` for a one-time link. */
export interface JoinResponse {
  readonly org: OrgProfile
  /** Follower key for this install. Sent back in `X-Thithi-Keys`; invite-only calendars need it to sync. */
  readonly key?: string
}

/** `GET /v1/orgs?q=` — the public directory, at most 50 rows. */
export interface DirectoryResponse {
  readonly orgs: readonly OrgProfile[]
}

/** Every error body. */
export interface ApiError {
  readonly error: string
}
