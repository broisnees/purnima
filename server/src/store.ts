import type { BsYearRow, OrgKind, OrgProfile, SourceDelta, TithiRow, WireEvent } from '../../shared/api'
import { formatJoinCode, newId, newJoinCode, newToken, normalizeJoinCode, sha256 } from './crypto'
import { bump } from './schema'
import type { Sql } from './sql'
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

function isUnique(e: unknown): boolean {
  return e instanceof Error && /UNIQUE constraint failed/.test(e.message)
}

export type Store = ReturnType<typeof createStore>

export function createStore(db: Sql) {
  const q = {
    org: db.query(`SELECT ${ORG_COLS} FROM orgs WHERE slug = ?`),
    orgByToken: db.query(`SELECT ${ORG_COLS} FROM orgs WHERE token_hash = ? AND deleted = 0`),
    orgByCode: db.query(`SELECT ${ORG_COLS} FROM orgs WHERE join_code = ? AND deleted = 0 AND visibility != 'invite'`),
    orgs: db.query(`SELECT ${ORG_COLS} FROM orgs WHERE deleted = 0 ORDER BY name COLLATE NOCASE`),
    directory: db.query(
      `SELECT ${ORG_COLS} FROM orgs WHERE deleted = 0 AND public = 1
       AND (name LIKE ?1 ESCAPE '\\' OR slug LIKE ?1 ESCAPE '\\') ORDER BY name COLLATE NOCASE LIMIT 50`,
    ),
    logo: db.query('SELECT logo_png FROM orgs WHERE slug = ? AND deleted = 0 AND logo_hash = ?'),
    sourceRev: db.query('SELECT rev FROM source_rev WHERE source = ?'),
    event: db.query(`SELECT ${EVENT_COLS} FROM events WHERE source = ? AND id = ? AND deleted = 0`),
    eventsBetween: db.query(
      `SELECT ${EVENT_COLS} FROM events WHERE source = ? AND deleted = 0 AND end_day >= ? AND start_day <= ? ORDER BY start_day, title`,
    ),
    eventsLive: db.query(`SELECT ${EVENT_COLS} FROM events WHERE source = ? AND deleted = 0`),
    eventsSince: db.query(`SELECT ${EVENT_COLS} FROM events WHERE source = ? AND rev > ?`),
    insertEvent: db.query(
      `INSERT INTO events (id, source, title, title_ne, start_day, end_day, holiday, icon, color, note, repeat_rule, hides, rev)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    updateEvent: db.query(
      `UPDATE events SET title = ?, title_ne = ?, start_day = ?, end_day = ?, holiday = ?, icon = ?, color = ?, note = ?,
       repeat_rule = ?, hides = ?, rev = ? WHERE source = ? AND id = ? AND deleted = 0`,
    ),
    bsYearsLive: db.query("SELECT year, months FROM bs_years WHERE months != '[]' ORDER BY year"),
    bsYearsSince: db.query('SELECT year, months FROM bs_years WHERE rev > ? ORDER BY year'),
    tithisLive: db.query('SELECT day, tithi FROM tithis WHERE tithi >= 0 ORDER BY day'),
    tithisSince: db.query('SELECT day, tithi FROM tithis WHERE rev > ? ORDER BY day'),
  }

  const tx = <T>(fn: () => T): T => db.transaction(fn)

  function orgRow(slug: string): OrgRow | null {
    return q.org.get(slug) as OrgRow | null
  }

  /** A live org or a 404. */
  function liveOrg(slug: string): OrgRow {
    const r = orgRow(slug)
    if (r === null || r.deleted === 1) throw new HttpError(404, `no organisation "${slug}"`)
    return r
  }

  function sourceRev(source: string): number {
    return (q.sourceRev.get(source) as { rev: number } | null)?.rev ?? 0
  }

  /** A fresh join code, retried on the (unlikely) collision with another org's. */
  function withUniqueCode<T>(fn: (code: string) => T): T {
    for (let i = 0; ; i++) {
      try {
        return fn(newJoinCode())
      } catch (e) {
        if (!isUnique(e) || i >= 5) throw e
      }
    }
  }

  function bsYearRows(rows: { year: number; months: string }[]): BsYearRow[] {
    return rows.map((r) => ({ year: r.year, months: JSON.parse(r.months) as number[] }))
  }

  return {
    sourceRev,

    /** True when a slug is in use, including by a deleted organisation (slugs are never reused). */
    slugTaken(slug: string): boolean {
      return slug === 'core' || orgRow(slug) !== null
    },

    /** null for an unknown or deleted org. */
    visibility(slug: string): Visibility | null {
      const r = orgRow(slug)
      return r === null || r.deleted === 1 ? null : r.visibility
    },

    orgBySlug(slug: string): OrgProfile {
      return profile(liveOrg(slug))
    },

    adminOrg(slug: string): AdminOrg {
      return adminOrg(liveOrg(slug))
    },

    orgSlugByTokenHash(hash: string): string | null {
      return (q.orgByToken.get(hash) as OrgRow | null)?.slug ?? null
    },

    orgByJoinCode(code: string): OrgProfile | null {
      const r = q.orgByCode.get(normalizeJoinCode(code)) as OrgRow | null
      return r === null ? null : profile(r)
    },

    listOrgs(): AdminOrg[] {
      return (q.orgs.all() as OrgRow[]).map(adminOrg)
    },

    directory(search: string): OrgProfile[] {
      const like = `%${search.replace(/[\\%_]/g, (c) => '\\' + c)}%`
      return (q.directory.all(like) as OrgRow[]).map(profile)
    },

    logo(slug: string, hash: string): Uint8Array | null {
      return (q.logo.get(slug, hash) as { logo_png: Uint8Array } | null)?.logo_png ?? null
    },

    /** `approve`: the operator is acting, so a public calendar is listed without review. */
    createOrg(slug: string, f: Required<Pick<OrgFields, 'name' | 'kind' | 'color' | 'visibility'>> & OrgFields, approve = true) {
      const token = newToken()
      return tx(() => {
        if (orgRow(slug) !== null) throw new HttpError(409, `slug "${slug}" is taken`)
        const l = listing(null, f.visibility, f.publicReason ?? null, approve)
        const rev = bump(db, slug)
        const code = withUniqueCode((code) => {
          db.query(
            `INSERT INTO orgs (slug, name, kind, color, about, website, public, visibility, review, public_reason, join_code, token_hash, week, rev)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(slug, f.name, f.kind, f.color, f.about ?? null, f.website ?? null, l.review === 'approved' ? 1 : 0, f.visibility, l.review, l.reason, code, sha256(token), weekJson(null, f), rev)
          return code
        })
        return { org: adminOrg(liveOrg(slug)), token, joinCode: formatJoinCode(code) }
      })
    },

    updateOrg(slug: string, f: OrgFields, approve = true): AdminOrg {
      return tx(() => {
        const cur = liveOrg(slug)
        const visibility = f.visibility ?? cur.visibility
        const l = listing(cur, visibility, f.publicReason ?? cur.public_reason, approve)
        const rev = bump(db, slug)
        db.query('UPDATE orgs SET name = ?, kind = ?, color = ?, about = ?, website = ?, public = ?, visibility = ?, review = ?, public_reason = ?, review_note = ?, week = ?, rev = ? WHERE slug = ?').run(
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
          rev,
          slug,
        )
        return adminOrg(liveOrg(slug))
      })
    },

    /**
     * The operator's decision on a pending listing. Approving lists the calendar; rejecting keeps it
     * followable by join code and records the note for its owners.
     */
    reviewOrg(slug: string, approve: boolean, note: string | null): AdminOrg {
      return tx(() => {
        const cur = liveOrg(slug)
        if (cur.review !== 'pending') throw new HttpError(409, `${cur.name} is not waiting for review`)
        const rev = bump(db, slug)
        if (approve) db.query("UPDATE orgs SET public = 1, review = 'approved', review_note = ?, rev = ? WHERE slug = ?").run(note, rev, slug)
        else db.query("UPDATE orgs SET public = 0, visibility = 'code', review = 'rejected', review_note = ?, rev = ? WHERE slug = ?").run(note, rev, slug)
        return adminOrg(liveOrg(slug))
      })
    },

    /** A tombstone: the slug stays taken, so an old cursor can never pick up a stranger's calendar. */
    deleteOrg(slug: string): void {
      tx(() => {
        liveOrg(slug)
        const rev = bump(db, slug)
        // A fresh random token hash, so the old token stops working even if `deleted` were ever cleared.
        db.query('UPDATE orgs SET deleted = 1, rev = ?, token_hash = ?, logo_png = NULL, logo_hash = NULL WHERE slug = ?').run(
          rev,
          sha256(newToken()),
          slug,
        )
      })
    },

    setLogo(slug: string, png: Uint8Array | null): AdminOrg {
      return tx(() => {
        liveOrg(slug)
        const rev = bump(db, slug)
        const hash = png === null ? null : sha256(png).slice(0, 16)
        db.query('UPDATE orgs SET logo_png = ?, logo_hash = ?, rev = ? WHERE slug = ?').run(png, hash, rev, slug)
        return adminOrg(liveOrg(slug))
      })
    },

    // The token and join code are not synced, so rotating them does not take a revision.
    rotateToken(slug: string): string {
      liveOrg(slug)
      const token = newToken()
      db.query('UPDATE orgs SET token_hash = ? WHERE slug = ?').run(sha256(token), slug)
      return token
    },

    rotateJoinCode(slug: string): string {
      liveOrg(slug)
      return formatJoinCode(withUniqueCode((code) => (db.query('UPDATE orgs SET join_code = ? WHERE slug = ?').run(code, slug), code)))
    },

    joinCode(slug: string): string {
      return formatJoinCode(liveOrg(slug).join_code)
    },

    /** Throws 404 unless `source` is core or a live org. */
    checkSource(source: string): void {
      if (source !== 'core') liveOrg(source)
    },

    listEvents(source: string, from: number, to: number): WireEvent[] {
      return (q.eventsBetween.all(source, from, to) as EventRow[]).map(wire)
    },

    getEvent(source: string, id: string): WireEvent {
      const r = q.event.get(source, id) as EventRow | null
      if (r === null) throw new HttpError(404, `no event "${id}" in ${source}`)
      return wire(r)
    },

    /** Inserts every event in one transaction under one revision. */
    insertEvents(source: string, inputs: readonly EventInput[]): WireEvent[] {
      return tx(() => {
        const rev = bump(db, source)
        return inputs.map((e) => {
          const id = newId()
          q.insertEvent.run(id, source, e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null, rev)
          return { id, ...e }
        })
      })
    },

    /**
     * Makes an org's events exactly `inputs`: an entry with a known `id` updates that event, one
     * without adds, and every event not listed is deleted. One revision; `dry` only counts.
     */
    replaceEvents(source: string, inputs: readonly (EventInput & { id?: string })[], dry: boolean) {
      return tx(() => {
        const live = new Map((q.eventsLive.all(source) as EventRow[]).map((r) => [r.id, wire(r)]))
        const canon = (e: EventInput) =>
          JSON.stringify([e.title, e.titleNe ?? null, e.start, e.end, e.holiday, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null])
        const counts = { added: 0, updated: 0, removed: 0, unchanged: 0 }
        const keep = new Set<string>()
        let rev = 0
        const next = () => (rev ||= bump(db, source))
        for (const { id, ...e } of inputs) {
          const cur = id !== undefined ? live.get(id) : undefined
          if (id !== undefined && cur === undefined) throw new HttpError(400, `no event "${id}" in ${source}; leave id out to add one`)
          if (id !== undefined && keep.has(id)) throw new HttpError(400, `event "${id}" is listed twice`)
          if (cur !== undefined && id !== undefined) {
            keep.add(id)
            if (canon(cur) === canon(e)) counts.unchanged++
            else {
              counts.updated++
              if (!dry) q.updateEvent.run(e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null, next(), source, id)
            }
          } else {
            counts.added++
            if (!dry) q.insertEvent.run(newId(), source, e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null, next())
          }
        }
        for (const id of live.keys()) {
          if (keep.has(id)) continue
          counts.removed++
          if (!dry) db.query('UPDATE events SET deleted = 1, rev = ? WHERE source = ? AND id = ?').run(next(), source, id)
        }
        return counts
      })
    },

    logoPng(slug: string): Uint8Array | null {
      return (db.query('SELECT logo_png FROM orgs WHERE slug = ? AND deleted = 0').get(slug) as { logo_png: Uint8Array | null } | null)?.logo_png ?? null
    },

    updateEvent(source: string, id: string, e: EventInput): WireEvent {
      return tx(() => {
        const rev = bump(db, source)
        const res = q.updateEvent.run(e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null, rev, source, id)
        if (res.changes === 0) throw new HttpError(404, `no event "${id}" in ${source}`)
        return { id, ...e }
      })
    },

    deleteEvent(source: string, id: string): void {
      tx(() => {
        const rev = bump(db, source)
        const res = db.query('UPDATE events SET deleted = 1, rev = ? WHERE source = ? AND id = ? AND deleted = 0').run(rev, source, id)
        if (res.changes === 0) throw new HttpError(404, `no event "${id}" in ${source}`)
      })
    },

    /**
     * Makes the core source match core.json: upserts by id, tombstones what the file dropped, and
     * takes a revision only when something really changed. Returns how many rows changed.
     */
    syncCore(data: { bsYears: readonly BsYearRow[]; tithis: readonly TithiRow[]; events: readonly WireEvent[] }): number {
      return tx(() => {
        let rev = 0
        let changed = 0
        const next = () => {
          changed++
          return (rev ||= bump(db, 'core'))
        }
        const canon = (e: WireEvent) =>
          JSON.stringify([e.title, e.titleNe ?? null, e.start, e.end, e.holiday, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null])
        const live = new Map((q.eventsLive.all('core') as EventRow[]).map((r) => [r.id, wire(r)]))
        for (const e of data.events) {
          const cur = live.get(e.id)
          live.delete(e.id)
          if (cur !== undefined && canon(cur) === canon(e)) continue
          db.query(
            `INSERT INTO events (id, source, title, title_ne, start_day, end_day, holiday, icon, color, note, repeat_rule, hides, rev, deleted)
             VALUES (?, 'core', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
             ON CONFLICT (id) DO UPDATE SET title = excluded.title, title_ne = excluded.title_ne, start_day = excluded.start_day,
             end_day = excluded.end_day, holiday = excluded.holiday, icon = excluded.icon, color = excluded.color, note = excluded.note,
             repeat_rule = excluded.repeat_rule, hides = excluded.hides, rev = excluded.rev, deleted = 0 WHERE source = 'core'`,
          ).run(e.id, e.title, e.titleNe ?? null, e.start, e.end, e.holiday ? 1 : 0, e.icon ?? null, e.color ?? null, e.note ?? null, e.repeat, e.hides ?? null, next())
        }
        for (const id of live.keys()) db.query("UPDATE events SET deleted = 1, rev = ? WHERE source = 'core' AND id = ?").run(next(), id)

        const years = new Map(bsYearRows(q.bsYearsLive.all() as { year: number; months: string }[]).map((r) => [r.year, JSON.stringify(r.months)]))
        const setYear = db.query('INSERT INTO bs_years (year, months, rev) VALUES (?, ?, ?) ON CONFLICT (year) DO UPDATE SET months = excluded.months, rev = excluded.rev')
        for (const y of data.bsYears) {
          const m = JSON.stringify(y.months)
          if (years.get(y.year) !== m) setYear.run(y.year, m, next())
          years.delete(y.year)
        }
        for (const y of years.keys()) setYear.run(y, '[]', next())

        const tithis = new Map((q.tithisLive.all() as TithiRow[]).map((r) => [r.day, r.tithi]))
        const setTithi = db.query('INSERT INTO tithis (day, tithi, rev) VALUES (?, ?, ?) ON CONFLICT (day) DO UPDATE SET tithi = excluded.tithi, rev = excluded.rev')
        for (const t of data.tithis) {
          if (tithis.get(t.day) !== t.tithi) setTithi.run(t.day, t.tithi, next())
          tithis.delete(t.day)
        }
        for (const d of tithis.keys()) setTithi.run(d, -1, next())
        return changed
      })
    },

    listBsYears(): BsYearRow[] {
      return bsYearRows(q.bsYearsLive.all() as { year: number; months: string }[])
    },


    listTithis(): TithiRow[] {
      return q.tithisLive.all() as TithiRow[]
    },


    delta(source: string, requested: number): SourceDelta {
      const rev = sourceRev(source)
      let org: OrgRow | null = null
      if (source !== 'core') {
        org = orgRow(source)
        if (org === null || org.deleted === 1) return { source, rev, full: false, gone: true, events: [], deleted: [] }
      }
      // A cursor from the future means the database was restored from a backup: start over.
      const cursor = requested > rev ? 0 : requested
      const full = cursor === 0
      const rows = (full ? q.eventsLive.all(source) : q.eventsSince.all(source, cursor)) as EventRow[]
      const delta: SourceDelta = {
        source,
        rev,
        full,
        ...(org !== null && org.rev > cursor && { org: profile(org) }),
        events: rows.filter((r) => r.deleted === 0).map(wire),
        deleted: rows.filter((r) => r.deleted === 1).map((r) => r.id),
      }
      if (source !== 'core') return delta
      return {
        ...delta,
        bsYears: bsYearRows((full ? q.bsYearsLive.all() : q.bsYearsSince.all(cursor)) as { year: number; months: string }[]),
        tithis: (full ? q.tithisLive.all() : q.tithisSince.all(cursor)) as TithiRow[],
      }
    },
  }
}
