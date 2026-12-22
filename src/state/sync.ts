/**
 * Calendar sync: the core corrections and every followed organisation, held on the device.
 *
 * The app never waits for the network. It starts from what MMKV holds (or the computed calendar
 * alone), then asks the server for deltas in one request: `?c=core:120,school:45`. Each source
 * keeps its own cursor, so following a new organisation fetches only that one in full.
 *
 * - First run: one background pass fetches initial data shortly after the first frame.
 * - Quiet refresh: coming to the foreground syncs when the last one is over 15 minutes old, so a
 *   date an organisation moves shows the next time I open the app; an unchanged answer is a 304. Manual refresh always runs.
 * - Offline resilience: cached data is never wiped on failure; backoff waits 5 s, 10 s, 20 s
 *   up to 30 min, and returning to foreground after a failure retries quietly.
 */

import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { ImageLoader, type Image } from 'nitro-ui-renderer/hybrids'
import type {
  DirectoryResponse, JoinResponse, OrgProfile, SourceDelta, SyncResponse, WireEvent,
} from '../../shared/api'
import { DEFAULT_ORGS, DEFAULT_SERVER } from '../config'
import { applyBsYears } from '../lib/bs'
import { clearFestivalCache } from '../lib/festivals'
import { setRemote, type SourceEvents } from '../lib/remote'
import { getSettings } from './settings'
import { Signal } from './storage'

const store = new MMKV({ id: 'sync' })

interface Held {
  rev: number
  events: Record<string, WireEvent>
}
interface CoreHeld extends Held {
  edition?: number
  bsYears: Record<string, number[]>
  tithis: Record<string, number>
}
interface OrgHeld extends Held {
  profile?: OrgProfile
}

function read<V>(key: string, fallback: V): V {
  try {
    const raw = store.getString(key)
    return raw ? (JSON.parse(raw) as V) : fallback
  } catch {
    return fallback
  }
}

let core: CoreHeld = read('core', { rev: 0, events: {}, bsYears: {}, tithis: {} })
let following: string[] = read<string[] | null>('following', null) ?? [...DEFAULT_ORGS]
const orgs = new Map<string, OrgHeld>(following.map((slug) => [slug, read<OrgHeld>(`org:${slug}`, { rev: 0, events: {} })]))
// Lazy-read on first network or org-mutation call so cold start does fewer MMKV reads.
let etag: string | null = null
function getEtag(): string {
  if (etag === null) etag = store.getString('etag') ?? ''
  return etag
}
function setEtag(next: string) {
  etag = next
  store.set('etag', next)
}
/** Follower keys per calendar: from a join code, a one-time link, or asked for when following from the directory. Invite-only calendars sync only with one. */
let keys: Record<string, string> | null = null
function getKeys(): Record<string, string> {
  if (keys === null) keys = read('keys', {})
  return keys
}
function saveKeys(next: Record<string, string>) {
  keys = next
  store.set('keys', JSON.stringify(next))
}

export interface SyncStatus {
  readonly syncing: boolean
  readonly lastSync: number
  readonly error: string
}
let status: SyncStatus = { syncing: false, lastSync: store.getNumber('lastSync') ?? 0, error: '' }
/** The sync itself: started, finished, failed, and which calendars I follow. */
const signal = new Signal()
/** Calendar data only: moves when an event, profile, tithi or month length really changed. */
const dataSignal = new Signal()

export function serverUrl(): string {
  return DEFAULT_SERVER.replace(/\/+$/, '')
}

/** Pushes what is held into the calendar layer. Cheap: a few hundred rows at most. */
function apply() {
  const years = Object.entries(core.bsYears).map(([year, months]) => ({ year: Number(year), months }))
  if (applyBsYears(years)) clearFestivalCache()
  const sources: SourceEvents[] = [{ source: 'core', events: Object.values(core.events) }]
  for (const slug of following) {
    const o = orgs.get(slug)
    if (o !== undefined) sources.push({ source: slug, color: o.profile?.color, events: Object.values(o.events) })
  }
  const tithis = new Map<number, number>()
  for (const [day, tithi] of Object.entries(core.tithis)) tithis.set(Number(day), tithi)
  setRemote(sources, tithis, core.edition)
  dataSignal.emit()
}
apply()

function merge(held: Held, d: SourceDelta) {
  if (d.full) held.events = {}
  for (const e of d.events) held.events[e.id] = e
  for (const id of d.deleted) delete held.events[id]
  held.rev = d.rev
}

function save() {
  store.set('core', JSON.stringify(core))
  store.set('following', JSON.stringify(following))
  for (const [slug, o] of orgs) store.set(`org:${slug}`, JSON.stringify(o))
}

async function getJson<V>(path: string, timeoutMs = 8000, headers: Record<string, string> = {}, method: 'GET' | 'POST' = 'GET'): Promise<{ status: number; body?: V; etag?: string }> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const res = await fetch(`${serverUrl()}${path}`, { method, headers, signal: abort.signal, credentials: 'omit' })
    if (res.status === 304) return { status: 304 }
    if (!res.ok) {
      let message = `HTTP ${res.status}`
      try {
        message = ((await res.json()) as { error?: string }).error ?? message
      } catch {}
      throw new Error(message)
    }
    return { status: res.status, body: (await res.json()) as V, etag: res.headers.get('etag') ?? undefined }
  } finally {
    clearTimeout(timer)
  }
}

/** How old the last sync may be before coming to the foreground runs another. */
export const SYNC_FRESH_MS = 15 * 60_000

let inflight: Promise<void> | null = null
/** A forced sync asked for while one was running (a new follow): run once more right after. */
let queued = false
let failures = 0
let retryAt = 0
let lastFailAt = 0

/** Syncs now if due (or always with `force`). Never throws; the outcome is in `useSyncStatus`. */
export function syncNow(force = false, fromForeground = false): Promise<void> {
  if (inflight !== null) {
    if (force) queued = true
    return inflight
  }
  const now = Date.now()
  if (!force) {
    const recoverFromError = fromForeground && status.error !== '' && now - lastFailAt >= 5000
    if (!recoverFromError) {
      if (now < retryAt) return Promise.resolve()
      if (status.lastSync > 0 && now - status.lastSync < SYNC_FRESH_MS) return Promise.resolve()
    }
  }
  if (serverUrl() === '') return Promise.resolve()
  status = { ...status, syncing: true }
  signal.emit()
  inflight = run()
    .then(() => {
      failures = 0
      retryAt = 0
      lastFailAt = 0
      status = { syncing: false, lastSync: Date.now(), error: '' }
      store.set('lastSync', status.lastSync)
    })
    .catch((e: unknown) => {
      failures++
      lastFailAt = Date.now()
      retryAt = lastFailAt + Math.min(5000 * 2 ** (failures - 1), 30 * 60_000)
      status = { ...status, syncing: false, error: e instanceof Error ? e.message : String(e) }
    })
    .finally(() => {
      inflight = null
      signal.emit()
      if (queued) {
        queued = false
        void syncNow(true)
      }
    })
  return inflight
}

async function run() {
  // Held data and cursors belong to the server they came from. A different server (a new default,
  // or one typed in Settings) starts from zero, or a cursor from the old one could skip events.
  if (store.getString('from') !== serverUrl()) {
    core = { rev: 0, events: {}, bsYears: {}, tithis: {} }
    for (const o of orgs.values()) o.rev = 0
    setEtag('')
    store.set('from', serverUrl())
  }
  await ensureFollowKeys()
  const cursors = [`core:${core.rev}`, ...following.map((slug) => `${slug}:${orgs.get(slug)?.rev ?? 0}`)]
  const curEtag = getEtag()
  const headers: Record<string, string> = curEtag ? { 'If-None-Match': curEtag } : {}
  const k = getKeys()
  const held = following.filter((slug) => k[slug] !== undefined).map((slug) => `${slug}=${k[slug]}`)
  if (held.length > 0) headers['X-Thithi-Keys'] = held.join(',')
  const res = await getJson<SyncResponse>(`/v1/sync?c=${encodeURIComponent(cursors.join(','))}`, 8000, headers)
  if (res.status === 304 || res.body === undefined) {
    await missingLogos()
    return
  }
  // An empty delta (only a cursor moving) changes nothing on screen: keep the calendar caches and
  // skip the re-render. Only real rows, a full reload, a profile or a removal count as a change.
  let changed = false
  let moved = false
  for (const d of res.body.sources) {
    if (d.full || d.events.length > 0 || d.deleted.length > 0 || (d.bsYears?.length ?? 0) > 0 || (d.tithis?.length ?? 0) > 0 || d.gone === true || d.org !== undefined) changed = true
    if (d.source === 'core') {
      const edition = res.body.coreEdition ?? 0
      if (core.edition !== edition) {
        core.edition = edition
        changed = true
      }
      if (d.rev !== core.rev) moved = true
      merge(core, d)
      if (d.full) core.bsYears = {}
      // An empty row means the maintainer withdrew that year: fall back to the built-in table.
      for (const row of d.bsYears ?? []) {
        if (row.months.length === 12) core.bsYears[row.year] = [...row.months]
        else delete core.bsYears[row.year]
      }
      if (d.full) core.tithis = {}
      for (const row of d.tithis ?? []) {
        if (row.tithi < 0) delete core.tithis[row.day]
        else core.tithis[row.day] = row.tithi
      }
      continue
    }
    // Deleted, or turned invite-only without a key for this phone.
    if (d.gone === true) {
      dropOrg(d.source)
      continue
    }
    const o = orgs.get(d.source)
    if (o === undefined) continue
    if (d.rev !== o.rev) moved = true
    merge(o, d)
    if (d.org !== undefined) o.profile = d.org
  }
  setEtag(res.etag ?? '')
  if (changed || moved) save()
  // Dates first: a slow logo download never holds back a moved event.
  if (changed) apply()
  await missingLogos()
}

/** Fetches any logo whose stored bytes are missing or stale (a join stores the path before the bytes). */
async function missingLogos() {
  const pending: Promise<void>[] = []
  for (const slug of following) {
    const path = orgs.get(slug)?.profile?.logo
    if ((path ?? '') !== (store.getString(`logoPath:${slug}`) ?? '')) pending.push(fetchLogo(slug, path))
  }
  await Promise.all(pending)
}

// ─── Organisations ───────────────────────────────────────────────────────────

/**
 * Decoded logos, one per followed calendar. Views get the decoded image, not a loader: on Android a
 * loader inside a sheet or a pushed screen never paints (see Icon).
 */
const logos = new Map<string, Image>()
const logoAsked = new Set<string>()
const logoSignal = new Signal()
/** Longest side in pixels: the largest place a logo shows (52 pt) at 3x. */
const LOGO_PX = 156

async function decodeLogo(slug: string) {
  logoAsked.add(slug)
  const bytes = store.getBuffer(`logo:${slug}`)
  if (bytes === undefined) return
  const path = store.getString(`logoPath:${slug}`)
  try {
    const full = await new ImageLoader(async () => bytes).loadImage()
    const scale = LOGO_PX / Math.max(full.width, full.height)
    const image = scale < 1 ? await full.resizeAsync(Math.max(1, Math.round(full.width * scale)), Math.max(1, Math.round(full.height * scale))) : full
    // Unfollowed, or replaced by a newer logo, while this one was decoding.
    if (!following.includes(slug) || store.getString(`logoPath:${slug}`) !== path) return
    logos.set(slug, image)
    logoSignal.emit()
  } catch {}
}

async function fetchLogo(slug: string, path: string | undefined) {
  // The old logo stays up until the new one is decoded, so a changed logo swaps in place.
  if (path === undefined) {
    logos.delete(slug)
    logoSignal.emit()
    store.remove(`logo:${slug}`)
    store.remove(`logoPath:${slug}`)
    return
  }
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 8000)
  try {
    const res = await fetch(`${serverUrl()}${path}`, { signal: abort.signal, credentials: 'omit' })
    if (res.ok) {
      store.set(`logo:${slug}`, await res.arrayBuffer())
      store.set(`logoPath:${slug}`, path)
      await decodeLogo(slug)
    }
  } catch {
  } finally {
    clearTimeout(timer)
  }
}

/** The organisation's logo, or undefined when it has none (yet). Re-renders when it arrives or changes. */
export function useOrgLogo(slug: string | undefined): Image | undefined {
  useSyncExternalStore(logoSignal.subscribe, logoSignal.getVersion)
  if (slug === undefined || slug === 'core') return undefined
  if (!logoAsked.has(slug)) void decodeLogo(slug)
  return logos.get(slug)
}

/** Calendars asked for a follower key this session, so a refusal is not retried on every sync. */
const keyAsked = new Set<string>()
/**
 * Every followed calendar holds a random follower key, including public ones followed from the
 * directory, so the organisation can count its followers. The key says nothing about the phone.
 */
async function ensureFollowKeys() {
  const missing = following.filter((slug) => getKeys()[slug] === undefined && !keyAsked.has(slug))
  if (missing.length === 0) return
  await Promise.all(missing.map(async (slug) => {
    keyAsked.add(slug)
    try {
      const key = (await getJson<JoinResponse>(`/v1/orgs/${encodeURIComponent(slug)}/follow`, 8000, {}, 'POST')).body?.key
      if (key !== undefined && following.includes(slug)) saveKeys({ ...getKeys(), [slug]: key })
    } catch {}
  }))
}

/** Hands the follower key back so the organisation's count drops. Best effort: the phone forgets the key either way. */
function returnFollowKey(slug: string) {
  const key = getKeys()[slug]
  if (key === undefined) return
  void fetch(`${serverUrl()}/v1/orgs/${encodeURIComponent(slug)}/follow`, { method: 'DELETE', headers: { 'X-Thithi-Key': key }, credentials: 'omit' }).catch(() => {})
}

function dropOrg(slug: string) {
  following = following.filter((s) => s !== slug)
  orgs.delete(slug)
  logos.delete(slug)
  logoAsked.delete(slug)
  store.remove(`org:${slug}`)
  store.remove(`logo:${slug}`)
  store.remove(`logoPath:${slug}`)
  const k = getKeys()
  if (k[slug] !== undefined) {
    const next = { ...k }
    delete next[slug]
    saveKeys(next)
  }
}

export function followedOrgs(): { slug: string; profile?: OrgProfile; events: number }[] {
  return following.map((slug) => {
    const o = orgs.get(slug)
    return { slug, profile: o?.profile, events: o === undefined ? 0 : Object.keys(o.events).length }
  })
}

export function orgProfile(slug: string | undefined): OrgProfile | undefined {
  return slug === undefined ? undefined : orgs.get(slug)?.profile
}

/** A one-time invite token inside a pasted link (`https://…/i/thi_…`) or on its own. */
export function inviteToken(input: string): string | null {
  return /thi_[\w-]{20,80}/.exec(input)?.[0] ?? null
}

/** What a link to follow a calendar points at: a public calendar, a join code or a one-time invite. */
export type FollowLink = { readonly kind: 'org' | 'code' | 'invite'; readonly id: string }

/** Reads `purnima://follow/<slug>`, `/join/<code>` or `/i/<invite>`, or the same page on the website. */
export function followLink(url: string): FollowLink | null {
  const m = /^(?:purnima:\/\/|https:\/\/purnima\.safis\.fyi\/)(follow|join|i)\/([\w-]{2,100})\/?(?:[?#].*)?$/i.exec(url.trim())
  if (m === null) return null
  const id = m[2]!
  switch (m[1]!.toLowerCase()) {
    case 'follow': return /^[a-z0-9][a-z0-9-]{1,39}$/.test(id) ? { kind: 'org', id } : null
    case 'join': return /^[a-z0-9-]{4,16}$/i.test(id) ? { kind: 'code', id: id.toUpperCase() } : null
    default: return inviteToken(id) === id ? { kind: 'invite', id } : null
  }
}

/** The calendar behind a link, without following it or using the invite up. A join code does not say. */
export async function peekFollowLink(link: FollowLink): Promise<OrgProfile | null> {
  if (link.kind === 'code') return null
  if (link.kind === 'org') return (await getJson<OrgProfile>(`/v1/orgs/${link.id}`)).body!
  return (await getJson<{ org: OrgProfile }>(`/v1/invite/${link.id}`)).body!.org
}

/** Follows by join code or one-time invite link. Resolves with the profile; rejects with a readable message. */
export async function joinWithCode(input: string): Promise<OrgProfile> {
  const token = inviteToken(input)
  let res: { body?: JoinResponse }
  if (token !== null) {
    res = await getJson<JoinResponse>(`/v1/invite/${token}`, 10000, {}, 'POST')
  } else {
    const clean = input.replace(/[^a-z0-9]/gi, '')
    if (clean.length < 4) throw new Error('code')
    res = await getJson<JoinResponse>(`/v1/join/${encodeURIComponent(clean)}`)
  }
  const { org, key } = res.body!
  if (key !== undefined) {
    saveKeys({ ...getKeys(), [org.slug]: key })
  }
  follow(org)
  return org
}

export function follow(org: OrgProfile) {
  if (!following.includes(org.slug)) {
    following = [...following, org.slug]
    orgs.set(org.slug, { rev: 0, events: {}, profile: org })
    save()
    signal.emit()
  }
  void syncNow(true)
}

export function unfollow(slug: string) {
  returnFollowKey(slug)
  dropOrg(slug)
  save()
  apply()
  signal.emit()
}

export function cachedDirectory(): readonly OrgProfile[] {
  return read<OrgProfile[]>('directory', [])
}

export async function searchDirectory(q: string): Promise<readonly OrgProfile[]> {
  const trimmed = q.trim()
  const res = await getJson<DirectoryResponse>(`/v1/orgs?q=${encodeURIComponent(trimmed)}`, 8000)
  const list = res.body?.orgs ?? []
  if (trimmed === '' && list.length > 0) store.set('directory', JSON.stringify(list))
  return list
}

/** Re-renders only when synced calendar data changed. Calendar views use this one. */
export function useCalendarDataVersion(): number {
  return useSyncExternalStore(dataSignal.subscribe, dataSignal.getVersion)
}

/** Re-renders on every sync state change, for the pages that show the sync itself. */
export function useSyncVersion(): number {
  return useSyncExternalStore(signal.subscribe, signal.getVersion)
}

/** For changes made on the phone that every calendar view must redraw for (my working days). */
export function calendarDataChanged() {
  dataSignal.emit()
}

/** For stores derived from synced data (an organisation's published week). */
export const subscribeSync = dataSignal.subscribe

export function getSyncStatus(): SyncStatus {
  return status
}

/** Called once at startup: first-run pass runs shortly after first paint, later runs check staleness on foreground. */
export function startSync(onForeground: (fn: () => void) => void) {
  const delay = status.lastSync === 0 ? 400 : 1200
  setTimeout(() => void syncNow(), delay)
  // Decoded just after the first frame, so event rows open with their logos in place.
  setTimeout(() => { for (const slug of following) if (!logoAsked.has(slug)) void decodeLogo(slug) }, 60)
  onForeground(() => void syncNow(false, true))
}

/** After the server changes: forget cursors so the next sync fetches everything from it. */
export function resetCursors() {
  core = { rev: 0, events: {}, bsYears: {}, tithis: {} }
  for (const o of orgs.values()) o.rev = 0
  setEtag('')
  save()
  apply()
  void syncNow(true)
}
