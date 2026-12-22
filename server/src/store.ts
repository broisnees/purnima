import type { BsYearRow, OrgKind, OrgProfile, SourceDelta, TithiRow, WireEvent } from '../../shared/api'
import { formatJoinCode, newId, newJoinCode, newToken, normalizeJoinCode, sha256 } from './crypto'
import { addMember, dropAccess, type Role } from './accounts'
import { bump, commit, REV } from './schema'
import { all, first, type Query, query, run, type Sql } from './sql'
import { HttpError } from './http'
import type { EventInput, OrgFields, Visibility } from './validate'

interface OrgRow {
  slug: string
  name: string
  kind: OrgKind
  color: string
  about: string | null
  website: string | null
  public: number
  visibility: Visibility
  review: Review | null
  public_reason: string | null
  review_note: string | null
  logo_hash: string | null
  join_code: string
  week: string | null
  rev: number
  deleted: number
}

interface EventRow {
  id: string
  title: string
  title_ne: string | null
  start_day: number
  end_day: number
  holiday: number
  icon: string | null
  color: string | null
  note: string | null
  repeat_rule: WireEvent['repeat']
  hides: string | null
  deleted: number
}

export type Review = 'pending' | 'approved' | 'rejected'

/** What the admin API shows for an org: the public profile, its join code and its listing review. */
export type AdminOrg = OrgProfile & {
  readonly visibility: Visibility
  readonly joinCode: string
  readonly review?: Review
  readonly publicReason?: string
  readonly reviewNote?: string
}

const ORG_COLS = 'slug, name, kind, color, about, website, public, visibility, review, public_reason, review_note, logo_hash, join_code, week, rev, deleted'
const EVENT_COLS = 'id, title, title_ne, start_day, end_day, holiday, icon, color, note, repeat_rule, hides, deleted'

function profile(r: OrgRow): OrgProfile {
  return {
    slug: r.slug,
    name: r.name,
    kind: r.kind,
    color: r.color,
    ...(r.logo_hash !== null && { logo: `/v1/orgs/${r.slug}/logo/${r.logo_hash}.png` }),
    ...(r.about !== null && { about: r.about }),
    ...(r.website !== null && { website: r.website }),
    public: r.public === 1,
    ...weekOf(r),
  }
}

function weekOf(r: OrgRow): { weekStart?: number; weekend?: number[] } {
  if (r.week === null) return {}
  const w = JSON.parse(r.week) as { start?: number; weekend?: number[] }
  return { ...(w.start !== undefined && { weekStart: w.start }), ...(w.weekend !== undefined && { weekend: w.weekend }) }
}

function weekJson(cur: string | null, f: OrgFields): string | null {
  if (f.weekStart === undefined && f.weekend === undefined) return cur
  const w = { ...(cur === null ? {} : JSON.parse(cur)), ...(f.weekStart !== undefined && { start: f.weekStart }), ...(f.weekend !== undefined && { weekend: f.weekend }) }
  return JSON.stringify(w)
}

function adminOrg(r: OrgRow): AdminOrg {
  return {
    ...profile(r),
    visibility: r.visibility,
    joinCode: formatJoinCode(r.join_code),
    ...(r.review !== null && { review: r.review }),
    ...(r.public_reason !== null && { publicReason: r.public_reason }),
    ...(r.review_note !== null && { reviewNote: r.review_note }),
  }
}

/**
 * The listing state after a change of visibility. Only the operator lists a calendar directly;
 * anyone else asks with a reason and waits for review. An approved listing stays approved while
 * the calendar stays public.
 */
function listing(cur: OrgRow | null, visibility: Visibility, reason: string | null, approve: boolean): { review: Review | null; reason: string | null; note: string | null } {
  if (visibility !== 'public') return { review: cur?.review === 'rejected' ? 'rejected' : null, reason, note: cur?.review === 'rejected' ? cur.review_note : null }
  if (approve || (cur?.visibility === 'public' && cur.review === 'approved')) return { review: 'approved', reason, note: null }
  if (reason === null) throw new HttpError(400, 'say why this calendar should be public (publicReason); the operator reviews every public calendar')
  return { review: 'pending', reason, note: null }
}

function wire(r: EventRow): WireEvent {
  return {
    id: r.id,
    title: r.title,
    ...(r.title_ne !== null && { titleNe: r.title_ne }),
    start: r.start_day,
    end: r.end_day,
    holiday: r.holiday === 1,
    ...(r.icon !== null && { icon: r.icon }),
    ...(r.color !== null && { color: r.color }),
    ...(r.note !== null && { note: r.note }),
    repeat: r.repeat_rule,
    ...(r.hides !== null && { hides: r.hides }),
  }
}

/** Back to the input shape, so a PATCH can merge into it and revalidate the whole event. */
export function eventInput(e: WireEvent): Record<string, unknown> {
  const { id: _, ...rest } = e
  return rest
}

const isTaken = (e: unknown, column: string) => e instanceof Error && e.message.includes(`UNIQUE constraint failed: ${column}`)

/** An event's stored columns after its id, in EVENT_FIELDS order. */
const values = (e: EventInput) =>
  [e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null] as const
const EVENT_FIELDS = ['title', 'title_ne', 'start_day', 'end_day', 'holiday', 'icon', 'color', 'note', 'repeat_rule', 'hides']
const sameEvent = (a: EventInput, b: EventInput) => JSON.stringify(values(a)) === JSON.stringify(values(b))

// D1 takes at most 100 parameters a statement and 50 to 1,000 statements a request, so a long list
// travels as one JSON parameter that SQLite unpacks. Chunks keep it far under the 2 MB value limit.
const CHUNK = 500
function chunks<T>(rows: readonly T[], make: (json: string) => Query): Query[] {
  return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => make(JSON.stringify(rows.slice(i * CHUNK, (i + 1) * CHUNK))))
}
const cell = (i: number) => `json_extract(j.value, '$[${i}]')`

/** Adds events ([id, event] pairs), or brings back and overwrites one that has the id (core events keep theirs). */
const putEvents = (source: string, rows: readonly (readonly [string, EventInput])[]): Query[] =>
  chunks(rows.map(([id, e]) => [id, ...values(e)]), (json) =>
    query(
      `INSERT INTO events (id, source, ${EVENT_FIELDS.join(', ')}, rev, deleted)
       SELECT ${cell(0)}, ?1, ${EVENT_FIELDS.map((_, i) => cell(i + 1)).join(', ')}, ${REV}, 0 FROM json_each(?2) AS j WHERE true
       ON CONFLICT (id) DO UPDATE SET ${EVENT_FIELDS.map((f) => `${f} = excluded.${f}`).join(', ')}, rev = excluded.rev, deleted = 0
       WHERE source = excluded.source`,
      source, json,
    ))

const dropEvents = (source: string, ids: readonly string[]): Query[] =>
  chunks(ids, (json) => query(`UPDATE events SET deleted = 1, rev = ${REV} WHERE source = ? AND id IN (SELECT value FROM json_each(?))`, source, json))

/** Holds while nobody has written to the source since `rev` was read. */
const unchanged = (source: string, rev: number) => query('COALESCE((SELECT rev FROM source_rev WHERE source = ?), 0) = ?', source, rev)

export type Store = ReturnType<typeof createStore>

const ORG = `SELECT ${ORG_COLS} FROM orgs WHERE slug = ?`
const EVENTS_LIVE = `SELECT ${EVENT_COLS} FROM events WHERE source = ? AND deleted = 0`
const YEARS_LIVE = "SELECT year, months FROM bs_years WHERE months != '[]' ORDER BY year"
const TITHIS_LIVE = 'SELECT day, tithi FROM tithis WHERE tithi >= 0 ORDER BY day'
const SOURCE_REV = 'SELECT rev FROM source_rev WHERE source = ?'

const revOf = (rows: unknown[]) => (rows[0] as { rev: number } | undefined)?.rev ?? 0
const bsYearRows = (rows: unknown[]): BsYearRow[] =>
  (rows as { year: number; months: string }[]).map((r) => ({ year: r.year, months: JSON.parse(r.months) as number[] }))

/** What /v1/sync needs to know about a source before it reads any events. */
export interface Head {
  readonly rev: number
  readonly locked: boolean
}

export function createStore(db: Sql) {
  /** A live org or a 404. */
  async function liveOrg(slug: string): Promise<OrgRow> {
    const r = await first<OrgRow>(db, ORG, slug)
    if (r === null || r.deleted === 1) throw new HttpError(404, `no organisation "${slug}"`)
    return r
  }

  /** Runs a write batch that ends by reading the org back. */
  async function writeOrg(slug: string, writes: readonly Query[]): Promise<AdminOrg> {
    return adminOrg((await db.batch([...writes, query(ORG, slug)])).at(-1)!.rows[0] as unknown as OrgRow)
  }

  /**
   * Changes an org based on what it holds now. When someone else changes it between the read and the
   * write, `sql` is worked out again, so no edit is lost.
   */
  function editOrg(slug: string, edit: (cur: OrgRow) => Query): Promise<AdminOrg> {
    return commit(async () => {
      const cur = await liveOrg(slug)
      const same = query('EXISTS (SELECT 1 FROM orgs WHERE slug = ? AND deleted = 0 AND rev = ?)', slug, cur.rev)
      return writeOrg(slug, [...bump(slug, same), edit(cur)])
    })
  }

  /** A fresh join code, retried on the (unlikely) collision with another org's. */
  async function withUniqueCode<T>(fn: (code: string) => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await fn(newJoinCode())
      } catch (e) {
        if (!isTaken(e, 'orgs.join_code') || i >= 5) throw e
      }
    }
  }

  return {
    /** True when a slug is in use, including by a deleted organisation (slugs are never reused). */
    async slugTaken(slug: string): Promise<boolean> {
      return slug === 'core' || (await first(db, 'SELECT 1 AS ok FROM orgs WHERE slug = ?', slug)) !== null
    },

    async orgBySlug(slug: string): Promise<OrgProfile> {
      return profile(await liveOrg(slug))
    },

    /** Like orgBySlug, but null for an unknown or deleted org. */
    async findOrg(slug: string): Promise<OrgProfile | null> {
      const r = await first<OrgRow>(db, `${ORG} AND deleted = 0`, slug)
      return r === null ? null : profile(r)
    },

    async adminOrg(slug: string): Promise<AdminOrg> {
      return adminOrg(await liveOrg(slug))
    },

    /** The live calendars someone belongs to, with their role, oldest membership first. */
    async orgsOf(userId: number): Promise<(AdminOrg & { role: Role })[]> {
      const cols = ORG_COLS.split(', ').map((c) => `o.${c}`).join(', ')
      const rows = await all<OrgRow & { role: Role }>(
        db, `SELECT ${cols}, m.role FROM members m JOIN orgs o ON o.slug = m.slug WHERE m.user_id = ? AND o.deleted = 0 ORDER BY m.added`, userId)
      return rows.map((r) => ({ ...adminOrg(r), role: r.role }))
    },

    async orgByJoinCode(code: string): Promise<OrgProfile | null> {
      const r = await first<OrgRow>(db, `SELECT ${ORG_COLS} FROM orgs WHERE join_code = ? AND deleted = 0 AND visibility != 'invite'`, normalizeJoinCode(code))
      return r === null ? null : profile(r)
    },

    async listOrgs(): Promise<AdminOrg[]> {
      return (await all<OrgRow>(db, `SELECT ${ORG_COLS} FROM orgs WHERE deleted = 0 ORDER BY name COLLATE NOCASE`)).map(adminOrg)
    },

    async directory(search: string): Promise<OrgProfile[]> {
      const like = `%${search.replace(/[\\%_]/g, (c) => '\\' + c)}%`
      const rows = await all<OrgRow>(
        db,
        `SELECT ${ORG_COLS} FROM orgs WHERE deleted = 0 AND public = 1
         AND (name LIKE ?1 ESCAPE '\\' OR slug LIKE ?1 ESCAPE '\\') ORDER BY name COLLATE NOCASE LIMIT 50`,
        like,
      )
      return rows.map(profile)
    },

    async logo(slug: string, hash: string): Promise<Uint8Array | null> {
      return (await first<{ logo_png: Uint8Array }>(db, 'SELECT logo_png FROM orgs WHERE slug = ? AND deleted = 0 AND logo_hash = ?', slug, hash))?.logo_png ?? null
    },

    /**
     * `approve`: the operator is acting, so a public calendar is listed without review.
     * `ownerId`: who made it; they become its owner in the same step.
     */
    async createOrg(slug: string, f: Required<Pick<OrgFields, 'name' | 'kind' | 'color' | 'visibility'>> & OrgFields, approve = true, ownerId?: number) {
      const token = newToken()
      const l = listing(null, f.visibility, f.publicReason ?? null, approve)
      try {
        return await withUniqueCode(async (code) => {
          const org = await writeOrg(slug, [
            ...bump(slug),
            query(
              `INSERT INTO orgs (slug, name, kind, color, about, website, public, visibility, review, public_reason, join_code, token_hash, week, rev)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${REV})`,
              slug, f.name, f.kind, f.color, f.about ?? null, f.website ?? null, l.review === 'approved' ? 1 : 0, f.visibility, l.review, l.reason, code, sha256(token), weekJson(null, f),
            ),
            ...(ownerId === undefined ? [] : [addMember(slug, ownerId, 'owner')]),
          ])
          return { org, token, joinCode: formatJoinCode(code) }
        })
      } catch (e) {
        if (isTaken(e, 'orgs.slug')) throw new HttpError(409, `slug "${slug}" is taken`)
        throw e
      }
    },

    updateOrg(slug: string, f: OrgFields, approve = true): Promise<AdminOrg> {
      return editOrg(slug, (cur) => {
        const visibility = f.visibility ?? cur.visibility
        const l = listing(cur, visibility, f.publicReason ?? cur.public_reason, approve)
        return query(
          `UPDATE orgs SET name = ?, kind = ?, color = ?, about = ?, website = ?, public = ?, visibility = ?, review = ?, public_reason = ?, review_note = ?, week = ?, rev = ${REV} WHERE slug = ?`,
          f.name ?? cur.name,
          f.kind ?? cur.kind,
          f.color ?? cur.color,
          f.about === undefined ? cur.about : f.about,
          f.website === undefined ? cur.website : f.website,
          l.review === 'approved' ? 1 : 0,
          visibility,
          l.review,
          l.reason,
          l.note,
          weekJson(cur.week, f),
          slug,
        )
      })
    },

    /**
     * The operator's decision on a pending listing. Approving lists the calendar; rejecting keeps it
     * followable by join code and records the note for its owners.
     */
    reviewOrg(slug: string, approve: boolean, note: string | null): Promise<AdminOrg> {
      return editOrg(slug, (cur) => {
        if (cur.review !== 'pending') throw new HttpError(409, `${cur.name} is not waiting for review`)
        return approve
          ? query(`UPDATE orgs SET public = 1, review = 'approved', review_note = ?, rev = ${REV} WHERE slug = ?`, note, slug)
          : query(`UPDATE orgs SET public = 0, visibility = 'code', review = 'rejected', review_note = ?, rev = ${REV} WHERE slug = ?`, note, slug)
      })
    },

    /**
     * A tombstone: the slug stays taken, so an old cursor can never pick up a stranger's calendar.
     * Everyone's access goes in the same step.
     */
    async deleteOrg(slug: string): Promise<void> {
      await commit(async () => {
        const cur = await liveOrg(slug)
        await db.batch([
          ...bump(slug, query('EXISTS (SELECT 1 FROM orgs WHERE slug = ? AND deleted = 0 AND rev = ?)', slug, cur.rev)),
          // A fresh random token hash, so the old token stops working even if `deleted` were ever cleared.
          query(`UPDATE orgs SET deleted = 1, rev = ${REV}, token_hash = ?, logo_png = NULL, logo_hash = NULL WHERE slug = ?`, sha256(newToken()), slug),
          ...dropAccess(slug),
        ])
      })
    },

    setLogo(slug: string, png: Uint8Array | null): Promise<AdminOrg> {
      const hash = png === null ? null : sha256(png).slice(0, 16)
      return editOrg(slug, () => query(`UPDATE orgs SET logo_png = ?, logo_hash = ?, rev = ${REV} WHERE slug = ?`, png, hash, slug))
    },

    // The token and join code are not synced, so rotating them does not take a revision.
    async rotateToken(slug: string): Promise<string> {
      const token = newToken()
      if ((await run(db, 'UPDATE orgs SET token_hash = ? WHERE slug = ? AND deleted = 0', sha256(token), slug)) === 0) await liveOrg(slug)
      return token
    },

    rotateJoinCode(slug: string): Promise<string> {
      return withUniqueCode(async (code) => {
        if ((await run(db, 'UPDATE orgs SET join_code = ? WHERE slug = ? AND deleted = 0', code, slug)) === 0) await liveOrg(slug)
        return formatJoinCode(code)
      })
    },

    async joinCode(slug: string): Promise<string> {
      return formatJoinCode((await liveOrg(slug)).join_code)
    },

    async listEvents(source: string, from: number, to: number): Promise<WireEvent[]> {
      const rows = await all<EventRow>(
        db, `SELECT ${EVENT_COLS} FROM events WHERE source = ? AND deleted = 0 AND end_day >= ? AND start_day <= ? ORDER BY start_day, title`, source, from, to)
      return rows.map(wire)
    },

    /** Inserts every event under one revision, all or none. */
    async insertEvents(source: string, inputs: readonly EventInput[]): Promise<WireEvent[]> {
      const added = inputs.map((e) => ({ id: newId(), ...e }))
      await db.batch([...bump(source), ...putEvents(source, added.map((e) => [e.id, e]))])
      return added
    },

    /**
     * Makes an org's events exactly `inputs`: an entry with a known `id` updates that event, one
     * without adds, and every event not listed is deleted. One revision; `dry` only counts.
     */
    replaceEvents(source: string, inputs: readonly (EventInput & { id?: string })[], dry: boolean) {
      return commit(async () => {
        const [head, events] = await db.batch([query(SOURCE_REV, source), query(EVENTS_LIVE, source)])
        const live = new Map((events!.rows as unknown as EventRow[]).map((r) => [r.id, wire(r)]))
        const keep = new Set<string>()
        const added: [string, EventInput][] = []
        const updated: [string, EventInput][] = []
        for (const { id, ...e } of inputs) {
          if (id === undefined) {
            added.push([newId(), e])
            continue
          }
          const cur = live.get(id)
          if (cur === undefined) throw new HttpError(400, `no event "${id}" in ${source}; leave id out to add one`)
          if (keep.has(id)) throw new HttpError(400, `event "${id}" is listed twice`)
          keep.add(id)
          if (!sameEvent(cur, e)) updated.push([id, e])
        }
        const removed = [...live.keys()].filter((id) => !keep.has(id))
        const counts = { added: added.length, updated: updated.length, removed: removed.length, unchanged: keep.size - updated.length }
        if (!dry && added.length + updated.length + removed.length > 0) {
          await db.batch([
            ...bump(source, unchanged(source, revOf(head!.rows))),
            ...putEvents(source, [...updated, ...added]),
            ...dropEvents(source, removed),
          ])
        }
        return counts
      })
    },

    /** Changes one event: `change` gets the event as it is now and returns all of its new fields. */
    changeEvent(source: string, id: string, change: (cur: WireEvent) => EventInput): Promise<WireEvent> {
      return commit(async () => {
        const r = await first<EventRow & { rev: number }>(db, `SELECT ${EVENT_COLS}, rev FROM events WHERE source = ? AND id = ? AND deleted = 0`, source, id)
        if (r === null) throw new HttpError(404, `no event "${id}" in ${source}`)
        const e = change(wire(r))
        await db.batch([
          ...bump(source, query('EXISTS (SELECT 1 FROM events WHERE source = ? AND id = ? AND deleted = 0 AND rev = ?)', source, id, r.rev)),
          ...putEvents(source, [[id, e]]),
        ])
        return { id, ...e }
      })
    },

    /** Deletes events by id under one revision, all or none. Returns how many. */
    deleteEvents(source: string, ids: readonly string[]): Promise<number> {
      const wanted = [...new Set(ids)]
      if (wanted.length === 0) return Promise.resolve(0)
      return commit(async () => {
        const json = JSON.stringify(wanted)
        const found = 'SELECT id FROM events WHERE source = ? AND deleted = 0 AND id IN (SELECT value FROM json_each(?))'
        const here = new Set((await all<{ id: string }>(db, found, source, json)).map((r) => r.id))
        const missing = wanted.find((id) => !here.has(id))
        if (missing !== undefined) throw new HttpError(404, `no event "${missing}" in ${source}`)
        await db.batch([
          ...bump(source, query(`(SELECT COUNT(*) FROM (${found})) = ?`, source, json, wanted.length)),
          ...dropEvents(source, wanted),
        ])
        return wanted.length
      })
    },

    /**
     * Makes the core source match core.json: upserts by id, tombstones what the file dropped, and
     * takes a revision only when something really changed. `done` joins the same batch. Returns how
     * many rows changed.
     */
    syncCore(data: { bsYears: readonly BsYearRow[]; tithis: readonly TithiRow[]; events: readonly WireEvent[] }, done: Query): Promise<number> {
      return commit(async () => {
        const [head, events, bsYears, tithiRows] = await db.batch([query(SOURCE_REV, 'core'), query(EVENTS_LIVE, 'core'), query(YEARS_LIVE), query(TITHIS_LIVE)])
        const live = new Map((events!.rows as unknown as EventRow[]).map((r) => [r.id, wire(r)]))
        const put: [string, EventInput][] = []
        for (const e of data.events) {
          const cur = live.get(e.id)
          live.delete(e.id)
          if (cur === undefined || !sameEvent(cur, e)) put.push([e.id, e])
        }

        const years: [number, string][] = []
        const oldYears = new Map(bsYearRows(bsYears!.rows).map((r) => [r.year, JSON.stringify(r.months)]))
        for (const y of data.bsYears) {
          const m = JSON.stringify(y.months)
          if (oldYears.get(y.year) !== m) years.push([y.year, m])
          oldYears.delete(y.year)
        }
        for (const y of oldYears.keys()) years.push([y, '[]'])

        const tithis: [number, number][] = []
        const oldTithis = new Map((tithiRows!.rows as unknown as TithiRow[]).map((r) => [r.day, r.tithi]))
        for (const t of data.tithis) {
          if (oldTithis.get(t.day) !== t.tithi) tithis.push([t.day, t.tithi])
          oldTithis.delete(t.day)
        }
        for (const d of oldTithis.keys()) tithis.push([d, -1])

        const changed = put.length + live.size + years.length + tithis.length
        await db.batch(changed === 0 ? [done] : [
          ...bump('core', unchanged('core', revOf(head!.rows))),
          ...putEvents('core', put),
          ...dropEvents('core', [...live.keys()]),
          ...chunks(years, (json) => query(
            `INSERT INTO bs_years (year, months, rev) SELECT ${cell(0)}, ${cell(1)}, ${REV} FROM json_each(?) AS j WHERE true
             ON CONFLICT (year) DO UPDATE SET months = excluded.months, rev = excluded.rev`, json)),
          ...chunks(tithis, (json) => query(
            `INSERT INTO tithis (day, tithi, rev) SELECT ${cell(0)}, ${cell(1)}, ${REV} FROM json_each(?) AS j WHERE true
             ON CONFLICT (day) DO UPDATE SET tithi = excluded.tithi, rev = excluded.rev`, json)),
          done,
        ])
        return changed
      })
    },

    async listBsYears(): Promise<BsYearRow[]> {
      return bsYearRows(await all(db, YEARS_LIVE))
    },

    listTithis(): Promise<TithiRow[]> {
      return all<TithiRow>(db, TITHIS_LIVE)
    },

    /**
     * Each source's latest revision, and whether it is invite-only without a valid follower key in
     * `keyHashes`. One query of indexed lookups: this is all an unchanged sync costs.
     */
    async heads(sources: readonly string[], keyHashes: ReadonlyMap<string, string>): Promise<Map<string, Head>> {
      const rows = await all<{ source: string; rev: number | null; locked: number }>(
        db,
        `SELECT ${cell(0)} AS source, (SELECT rev FROM source_rev WHERE source = ${cell(0)}) AS rev,
           (EXISTS (SELECT 1 FROM orgs WHERE slug = ${cell(0)} AND deleted = 0 AND visibility = 'invite')
            AND NOT EXISTS (SELECT 1 FROM follow_keys WHERE hash = ${cell(1)} AND slug = ${cell(0)})) AS locked
         FROM json_each(?) AS j`,
        JSON.stringify(sources.map((s) => [s, keyHashes.get(s) ?? null])),
      )
      return new Map(rows.map((r) => [r.source, { rev: r.rev ?? 0, locked: r.locked === 1 }]))
    },

    /**
     * What changed in each source since its cursor, read as one snapshot. `revs` are the revisions
     * `heads` found: a cursor ahead of them means the database was restored from a backup, so that
     * source starts over.
     */
    async deltas(cursors: readonly (readonly [source: string, cursor: number, rev: number])[]): Promise<SourceDelta[]> {
      if (cursors.length === 0) return []
      const parts = cursors.map(([source, requested, rev]) => {
        const cursor = requested > rev ? 0 : requested
        return { source, cursor, full: cursor === 0 }
      })
      const names = JSON.stringify(parts.map((p) => p.source))
      const core = parts.find((p) => p.source === 'core')
      const [revRows, orgRows, ...rest] = await db.batch([
        query('SELECT source, rev FROM source_rev WHERE source IN (SELECT value FROM json_each(?))', names),
        query(`SELECT ${ORG_COLS} FROM orgs WHERE slug IN (SELECT value FROM json_each(?))`, names),
        ...parts.map((p) => (p.full ? query(EVENTS_LIVE, p.source) : query(`SELECT ${EVENT_COLS} FROM events WHERE source = ? AND rev > ?`, p.source, p.cursor))),
        ...(core === undefined ? [] : core.full ? [query(YEARS_LIVE), query(TITHIS_LIVE)] : [
          query('SELECT year, months FROM bs_years WHERE rev > ? ORDER BY year', core.cursor),
          query('SELECT day, tithi FROM tithis WHERE rev > ? ORDER BY day', core.cursor),
        ]),
      ])
      const revs = new Map((revRows!.rows as unknown as { source: string; rev: number }[]).map((r) => [r.source, r.rev]))
      const orgs = new Map((orgRows!.rows as unknown as OrgRow[]).map((r) => [r.slug, r]))
      return parts.map(({ source, cursor, full }, i) => {
        const rev = revs.get(source) ?? 0
        const org = orgs.get(source)
        if (source !== 'core' && (org === undefined || org.deleted === 1)) return { source, rev, full: false, gone: true, events: [], deleted: [] }
        const rows = rest[i]!.rows as unknown as EventRow[]
        return {
          source,
          rev,
          full,
          ...(org !== undefined && org.rev > cursor && { org: profile(org) }),
          events: rows.filter((r) => r.deleted === 0).map(wire),
          deleted: rows.filter((r) => r.deleted === 1).map((r) => r.id),
          ...(source === 'core' && { bsYears: bsYearRows(rest[parts.length]!.rows), tithis: rest[parts.length + 1]!.rows as unknown as TithiRow[] }),
        }
      })
    },
  }
}
