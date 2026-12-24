import { CORE_EDITION } from '../../shared/api'
import type { JoinResponse, DirectoryResponse, SyncResponse } from '../../shared/api'
import { API_VERSION, EVENT_ICONS } from '../../shared/api'
import { applyBsYears } from '../../src/lib/bs'
import type { CoreData } from './core'
import { parseCsv } from './csv'
import { newToken, sameHash, sha256 } from './crypto'
import { dayRange, festivalKeys } from './dates'
import { getMeta, setMeta } from './schema'
import { first, query, type Sql } from './sql'
import { ADMIN_PAGE_HEADERS, CORS, LEGAL_PAGES, errorResponse, HttpError, json, readBody, readJson, WEB_FILE_HEADERS } from './http'
import { createStore, eventInput, type Store } from './store'
import { type EventInput, parseEvent, parseOrgFields, parseSlug } from './validate'
import { unfurl } from './unfurl'
import { todayDay } from '../../src/lib/bs'
import { aiEnabled, extractEvents } from './extract'
import { parseJsonEvents, toJson } from './eventsJson'
import { createMcp } from './mcp'
import { publicMcp } from './mcp-public'
import { type Accounts, createAccounts, type InviteKind, type User } from './accounts'
import { createGoogleFlow, type Exchange, type GoogleConfig, googleConfig, googleExchange, safeNext } from './google'

const MAX_BODY = 1 << 20
const MAX_PUBLIC_MCP = 64 << 10
const MAX_LOGO = 256 << 10
const MAX_UPLOAD = 10 << 20
const MAX_SOURCES = 20
const MAX_CSV_ROWS = 2000
const AUTH_FAILS = 10
const AUTH_WINDOW_MS = 60_000
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const CSV_COLUMNS: Record<string, string> = {
  title: 'title', title_ne: 'titleNe', start: 'start', end: 'end', holiday: 'holiday',
  icon: 'icon', color: 'color', note: 'note', repeat: 'repeat',
}

/** The web files: `landing.html`, the legal pages, `icon.svg`, `admin.html`, `bs.js`, `icons/<name>.svg`, `shots/<name>.webp`, the web calendar (`calendar.html`, `calendar/<file>`, `calendar-sw.js`) and `fonts/<file>`. Null when there is no such file. */
export type StaticFiles = (path: string) => Promise<BodyInit | null>

/** Everything that differs between Bun and Cloudflare is passed in here. */
export interface HandlerOptions {
  /** bun:sqlite locally, D1 on Cloudflare. The schema must already exist. */
  readonly db: Sql
  /** The super token. When absent, its hash is read from the database or a new one is made. */
  readonly adminToken?: string
  /** The core calendar, from core/core.json. */
  readonly core: CoreData
  /** Logs how many core rows changed. */
  readonly logCore?: boolean
  /** Base for invite links and the MCP address. Defaults to the request's origin. */
  readonly publicUrl?: string
  /** Gzips large sync bodies. Absent on Cloudflare, which compresses responses itself. */
  readonly gzip?: (bytes: Uint8Array) => Uint8Array
  /** Serves the dashboard. On Cloudflare static assets answer those paths before the Worker runs. */
  readonly files?: StaticFiles
  /** Google sign-in. Defaults to THITHI_GOOGLE_CLIENT_ID and THITHI_GOOGLE_CLIENT_SECRET; null turns it off. */
  readonly google?: GoogleConfig | null
  /** Tests swap the call to Google's token endpoint. */
  readonly googleExchange?: Exchange
}

export interface App {
  readonly fetch: (req: Request, ip?: string) => Promise<Response>
  readonly db: Sql
  readonly store: Store
  /**
   * Publishes core.json into the database and settles the super token. The first request does it
   * too; call it to have it done before then. `createdAdminToken` is set when this start generated
   * the super token: print it once, it is not stored.
   */
  readonly start: () => Promise<{ createdAdminToken?: string }>
  readonly close: () => void
}

/**
 * super: the server operator's token. org: an agent key or the calendar's own admin token, limited
 * to one calendar (the admin token acts as owner, agent keys as editor). user: someone signed in
 * with Google, allowed what their memberships allow.
 */
type Auth =
  | { readonly role: 'super' }
  | { readonly role: 'org'; readonly slug: string; readonly level: 'owner' | 'editor' }
  | { readonly role: 'user'; readonly user: User }
type Level = 'owner' | 'editor'

interface Ctx {
  readonly req: Request
  readonly url: URL
  readonly params: readonly string[]
  readonly ip: string
}

type Handler = (c: Ctx) => Response | Promise<Response>
type AdminHandler = (c: Ctx, auth: Auth) => Response | Promise<Response>

/** Super token hash: from the env token, or the one stored on first start, or a new one. */
async function superTokenHash(db: Sql, envToken: string | undefined): Promise<{ hash: string; created?: string }> {
  if (envToken) return { hash: sha256(envToken) }
  const stored = await getMeta(db, 'admin_token_hash')
  if (stored !== null) return { hash: stored }
  const created = newToken()
  await db.batch([setMeta('admin_token_hash', sha256(created))])
  return { hash: sha256(created), created }
}

const SESSION_COOKIE = 'thithi_session'

function sessionCookie(req: Request): string | null {
  const m = /(?:^|;\s*)thithi_session=([\w-]{10,80})(?:;|$)/.exec(req.headers.get('cookie') ?? '')
  return m === null ? null : m[1]!
}

/** `X-Thithi-Keys: slug=key,slug=key`: follower keys for invite-only calendars. Malformed pairs are skipped. */
function parseKeys(h: string | null): Map<string, string> {
  const out = new Map<string, string>()
  for (const part of (h ?? '').split(',').slice(0, MAX_SOURCES)) {
    const m = /^\s*([a-z0-9][a-z0-9-]{1,39})=(thk_[\w-]{20,80})\s*$/.exec(part)
    if (m !== null) out.set(m[1]!, m[2]!)
  }
  return out
}

const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

/** The page a link to follow a calendar opens in a browser: a button into the app, which asks and does the following. */
function followPage(org: { name: string; about?: string; color: string } | null, app: string, link: string, once: boolean): string {
  const body =
    org === null
      ? '<h1>This link does not work</h1><p>It was already used, it ran out, or the calendar is no longer open. Ask for a new one.</p>'
      : `<p class="k">You're invited to follow</p><h1 style="color:${esc(org.color)}">${esc(org.name)}</h1>${org.about ? `<p>${esc(org.about)}</p>` : ''}
         <p><a class="b" href="${esc(app)}">Open in Purnima</a></p>
         <p class="small">Nothing happened? Open the app, go to <b>Settings</b>, then <b>Calendars</b>, and paste this link:</p>
         <code>${esc(link)}</code>${once ? '<p class="small">The link works once. Don\'t share it after you use it.</p>' : ''}`
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Purnima invite</title>
<style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:480px;margin:12vh auto;padding:0 20px;color:#111;background:#fcfcfc}
.b{display:inline-block;padding:12px 22px;border-radius:24px;background:#111;color:#fff;text-decoration:none;font-weight:600}
@media(prefers-color-scheme:dark){body{background:#000;color:#f5f5f5}code{background:#111!important}.b{background:#f5f5f5;color:#111}}
h1{margin:.2em 0 .4em;font-size:28px}.k{margin:0;color:#888;font-size:14px}code{display:block;padding:12px;border-radius:8px;background:#f0f0f0;word-break:break-all;font-size:13px}.small{font-size:13px;color:#888}</style>${body}`
}

const followResponse = (org: Parameters<typeof followPage>[0], app: string, link: string, once: boolean) =>
  new Response(followPage(org, app, link, once), { status: org === null ? 404 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })

/** Lets Android open the links above in the app without asking. The Play signing key, then the key of the APK on GitHub. */
const ASSET_LINKS = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: 'app.purnima.calendar',
    sha256_cert_fingerprints: [
      '5D:A9:CD:79:9C:F8:3B:10:76:26:89:81:2E:71:34:D9:21:22:6E:57:6C:F1:C4:51:E4:57:F8:F1:41:79:1B:5C',
      '4C:B8:57:2C:32:E5:40:DF:B0:B0:C7:98:21:D9:A4:27:26:65:19:AC:6D:DC:95:D9:72:0E:97:D9:86:39:8C:DF',
    ],
  },
}]

/** `c=core:0,kmc-school:12` as ordered [source, cursor] pairs; 400 on anything else. */
function parseCursors(c: string | null): [string, number][] {
  if (c === null || c === '') throw new HttpError(400, 'c is required: source:cursor,...')
  const parts = c.split(',')
  if (parts.length > MAX_SOURCES) throw new HttpError(400, `at most ${MAX_SOURCES} sources`)
  const seen = new Set<string>()
  return parts.map((p) => {
    const m = /^([a-z0-9][a-z0-9-]{1,39}):(\d{1,15})$/.exec(p)
    if (m === null) throw new HttpError(400, `bad cursor "${p}"`)
    if (seen.has(m[1]!)) throw new HttpError(400, `source "${m[1]}" listed twice`)
    seen.add(m[1]!)
    return [m[1]!, Number(m[2])]
  })
}

function intParam(v: string | null, name: string, fallback: number): number {
  if (v === null || v === '') return fallback
  if (!/^-?\d+$/.test(v)) throw new HttpError(400, `${name} must be a day number`)
  return Number(v)
}

function gzipped(body: string, req: Request, headers: Record<string, string>, gzip: HandlerOptions['gzip']): Response {
  const h = { ...CORS, 'Content-Type': 'application/json; charset=utf-8', Vary: 'Accept-Encoding', ...headers }
  const bytes = new TextEncoder().encode(body)
  if (gzip !== undefined && bytes.length > 1024 && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')) {
    return new Response(gzip(bytes) as Uint8Array<ArrayBuffer>, { headers: { ...h, 'Content-Encoding': 'gzip' } })
  }
  return new Response(bytes, { headers: h })
}

export function createHandler(opts: HandlerOptions): App {
  const db = opts.db
  const store = createStore(db)
  const mcp = createMcp(store)
  const accounts: Accounts = createAccounts(db)
  const google = opts.google === undefined ? googleConfig() : opts.google
  const exchange = opts.googleExchange ?? googleExchange
  const googleFlow = createGoogleFlow(db)
  const publicUrl = (c: Ctx) => (opts.publicUrl || c.url.origin).replace(/\/+$/, '')

  let adminHash: string | null = null

  // Only finished work is remembered, never the promise: on Cloudflare one request must not wait on
  // another's I/O. Requests that arrive together repeat the check, and the database keeps that safe.
  async function start(): Promise<{ createdAdminToken?: string }> {
    if (adminHash !== null) return {}
    const admin = await superTokenHash(db, opts.adminToken)
    // core.json is the only way core changes. Its hash says whether this copy is in already.
    const version = sha256(JSON.stringify(opts.core))
    if ((await getMeta(db, 'core_hash')) !== version) {
      const changed = await store.syncCore(opts.core, setMeta('core_hash', version))
      if (changed > 0 && opts.logCore) console.log(`core: ${changed} change(s) from core.json`)
    }
    applyBsYears(opts.core.bsYears)
    adminHash = admin.hash
    return { createdAdminToken: admin.created }
  }

  // Counted in the database so the limit holds across every copy of the server. The address is kept
  // only as a keyed hash, and only until the minute is over.
  const visitor = (ip: string) => sha256(`${adminHash}|${ip}`)

  async function failedAuth(ip: string): Promise<never> {
    const now = Date.now()
    await db.batch([
      query('DELETE FROM auth_fails WHERE expires <= ?', now),
      query('INSERT INTO auth_fails (who, n, expires) VALUES (?, 1, ?) ON CONFLICT (who) DO UPDATE SET n = n + 1', visitor(ip), now + AUTH_WINDOW_MS),
    ])
    throw new HttpError(401, 'invalid or missing token')
  }

  async function authenticate(c: Ctx): Promise<Auth> {
    const m = /^Bearer\s+(\S+)$/i.exec(c.req.headers.get('authorization') ?? '')
    const session = m === null ? sessionCookie(c.req) : null
    // No credentials at all is a visitor, not a guess: it does not count toward the lockout.
    if (m === null && session === null) throw new HttpError(401, 'sign in first')
    const hash = sha256(m === null ? session! : m[1]!)
    // One round trip: is this address locked out, and whose credential is it? Indexed lookups on the
    // SHA-256 of a 256-bit random token: timing reveals nothing usable.
    const r = (await first<{ fails: number | null; slug: string | null; id: number | null; email: string; name: string; picture: string | null }>(
      db,
      `SELECT (SELECT n FROM auth_fails WHERE who = ?1 AND expires > ?2) AS fails,
         (SELECT slug FROM orgs WHERE token_hash = ?3 AND deleted = 0) AS slug, u.id, u.email, u.name, u.picture
       FROM (SELECT 1) LEFT JOIN sessions s ON s.hash = ?3 AND s.expires > ?2 LEFT JOIN users u ON u.id = s.user_id`,
      visitor(c.ip), Date.now(), hash,
    ))!
    if ((r.fails ?? 0) >= AUTH_FAILS) throw new HttpError(429, 'too many failed sign-ins; try again in a minute')
    if (m === null) return r.id === null ? failedAuth(c.ip) : { role: 'user', user: { id: r.id, email: r.email, name: r.name, picture: r.picture } }
    if (sameHash(hash, adminHash!)) return { role: 'super' }
    if (r.slug !== null) return { role: 'org', slug: r.slug, level: 'owner' }
    const agentSlug = await accounts.slugByApiKeyHash(hash)
    return agentSlug === null ? failedAuth(c.ip) : { role: 'org', slug: agentSlug, level: 'editor' }
  }

  function requireSuper(auth: Auth): void {
    if (auth.role !== 'super') throw new HttpError(403, 'needs the super token')
  }

  /** Super may manage any org; an org token only its own; a user what their membership allows. */
  async function requireOrg(auth: Auth, slug: string, need: Level = 'editor'): Promise<void> {
    if (auth.role === 'org') {
      if (auth.slug !== slug) throw new HttpError(403, 'this token belongs to another organisation')
      if (need === 'owner' && auth.level !== 'owner') throw new HttpError(403, 'agent keys can edit events, not manage the calendar')
    } else if (auth.role === 'user') {
      const role = await accounts.role(slug, auth.user.id)
      if (role === null) throw new HttpError(404, `no organisation "${slug}"`)
      if (need === 'owner' && role !== 'owner') throw new HttpError(403, 'only an owner can do this')
    }
    await store.adminOrg(slug)
  }

  function requireUser(auth: Auth): User {
    if (auth.role !== 'user') throw new HttpError(403, 'sign in with Google for this')
    return auth.user
  }

  /** Reading `core` needs the super token; an org slug is that org or super. 404 for an unknown org. */
  async function requireSource(auth: Auth, source: string): Promise<void> {
    if (source === 'core') requireSuper(auth)
    else await requireOrg(auth, source)
  }

  /** Writes: core is read-only for everyone, it comes from core/core.json. */
  async function requireWritable(auth: Auth, source: string): Promise<void> {
    if (source === 'core') throw new HttpError(403, 'the core calendar is read-only: it is published from core/core.json')
    await requireOrg(auth, source)
  }

  const guarded =
    (h: AdminHandler): Handler =>
    async (c) =>
      h(c, await authenticate(c))

  /** CSV rows to events; every row is checked before anything is written. */
  function csvEvents(csv: string): EventInput[] {
    const rows = parseCsv(csv)
    if (rows.length < 2) throw new HttpError(400, 'csv needs a header row and at least one event')
    if (rows.length - 1 > MAX_CSV_ROWS) throw new HttpError(400, `csv has more than ${MAX_CSV_ROWS} events`)
    const header = rows[0]!.cells.map((h) => h.trim().toLowerCase())
    for (const h of header) if (!(h in CSV_COLUMNS)) throw new HttpError(400, `csv: unknown column "${h}"`)
    if (new Set(header).size !== header.length) throw new HttpError(400, 'csv: a column is listed twice')
    for (const need of ['title', 'start']) if (!header.includes(need)) throw new HttpError(400, `csv: missing column "${need}"`)
    const errors: { line: number; error: string }[] = []
    const out: EventInput[] = []
    for (const { line, cells } of rows.slice(1)) {
      try {
        if (cells.length > header.length) throw new HttpError(400, `${cells.length} cells for ${header.length} columns`)
        const body: Record<string, unknown> = {}
        header.forEach((h, i) => {
          const v = cells[i]?.trim() ?? ''
          if (v === '') return
          if (h === 'holiday') {
            const b = v.toLowerCase()
            if (['yes', 'true', '1'].includes(b)) body.holiday = true
            else if (['no', 'false', '0'].includes(b)) body.holiday = false
            else throw new HttpError(400, `holiday "${v}" is not yes/no/true/false/1/0`)
          } else {
            body[CSV_COLUMNS[h]!] = v
          }
        })
        out.push(parseEvent(body, false))
      } catch (e) {
        if (!(e instanceof HttpError)) throw e
        errors.push({ line, error: e.message })
      }
    }
    if (errors.length > 0) {
      throw new HttpError(400, `${errors.length} of ${rows.length - 1} rows failed; nothing was imported`, { errors })
    }
    return out
  }

  const routes: [string, RegExp, Handler][] = [
    ['GET', /^\/healthz$/, () => json({ ok: true, version: API_VERSION })],

    [
      'GET',
      /^\/v1\/sync$/,
      async (c) => {
        const cursors = parseCursors(c.url.searchParams.get('c'))
        // Invite-only calendars sync only with a follower key from an invite link or join.
        const keys = parseKeys(c.req.headers.get('x-thithi-keys'))
        const heads = await store.heads(cursors.map(([s]) => s), new Map([...keys].map(([s, k]) => [s, sha256(k)])))
        const head = (s: string) => heads.get(s) ?? { rev: 0, locked: false }
        // Cheap: that one query is the whole cost when nothing changed. The event tables are read only on a miss.
        const tag = `W/"${sha256(`${API_VERSION}|${CORE_EDITION}|${cursors.map(([s, n]) => `${s}:${n}:${head(s).locked ? 'L' : head(s).rev}`).join(',')}`).slice(0, 16)}"`
        const inm = c.req.headers.get('if-none-match')
        if (inm !== null && inm.split(',').some((t) => t.trim() === tag || t.trim() === '*')) {
          return new Response(null, { status: 304, headers: { ...CORS, ETag: tag, Vary: 'Accept-Encoding' } })
        }
        const deltas = await store.deltas(cursors.flatMap(([s, n]) => (head(s).locked ? [] : [[s, n, head(s).rev] as const])))
        const open = new Map(deltas.map((d) => [d.source, d]))
        const body: SyncResponse = { coreEdition: CORE_EDITION, sources: cursors.map(([s]) => open.get(s) ?? { source: s, rev: 0, full: true, gone: true, locked: true, events: [], deleted: [] }), now: Date.now() }
        return gzipped(JSON.stringify(body), c.req, { ETag: tag, 'Cache-Control': 'no-cache' }, opts.gzip)
      },
    ],

    [
      'GET',
      /^\/v1\/join\/([^/]+)$/,
      async (c) => {
        const org = await store.orgByJoinCode(decodeURIComponent(c.params[0]!))
        if (org === null) throw new HttpError(404, 'no organisation has that join code')
        // A key per join: if the calendar later turns invite-only, people who joined keep it.
        return json({ org, key: await accounts.issueFollowKey(org.slug) } satisfies JoinResponse)
      },
    ],

    [
      'POST',
      /^\/v1\/orgs\/([^/]+)\/follow$/,
      async (c) => {
        // Following from the directory: a random key per phone, so the organisation sees how many phones follow and never who.
        const org = await store.orgBySlug(c.params[0]!)
        if (!org.public) throw new HttpError(404, `no organisation "${c.params[0]}"`)
        return json({ org, key: await accounts.issueFollowKey(org.slug) } satisfies JoinResponse, 201)
      },
    ],

    [
      'DELETE',
      /^\/v1\/orgs\/([^/]+)\/follow$/,
      async (c) => {
        const key = c.req.headers.get('x-thithi-key') ?? ''
        if (!/^thk_[\w-]{10,100}$/.test(key)) throw new HttpError(400, 'send the follower key in X-Thithi-Key')
        return (await accounts.dropFollowKey(c.params[0]!, key)) ? new Response(null, { status: 204, headers: CORS }) : json({ ok: false }, 404)
      },
    ],

    ['GET', /^\/v1\/orgs$/, async (c) => json({ orgs: await store.directory(c.url.searchParams.get('q')?.trim() ?? '') } satisfies DirectoryResponse, 200, { 'Cache-Control': 'public, max-age=60' })],

    [
      'GET',
      /^\/v1\/orgs\/([^/]+)$/,
      async (c) => {
        const org = await store.orgBySlug(c.params[0]!)
        // Private orgs are unlisted: reachable through their join code, not by guessing slugs here.
        if (!org.public) throw new HttpError(404, `no organisation "${c.params[0]}"`)
        return json(org)
      },
    ],

    [
      'GET',
      /^\/v1\/orgs\/([^/]+)\/logo\/([0-9a-f]{16})\.png$/,
      async (c) => {
        const png = await store.logo(c.params[0]!, c.params[1]!)
        if (png === null) throw new HttpError(404, 'no such logo')
        return new Response(png as Uint8Array<ArrayBuffer>, { headers: { ...CORS, 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' } })
      },
    ],

    ['GET', /^\/v1\/festival-keys$/, () => json({ festivals: festivalKeys() }, 200, { 'Cache-Control': 'public, max-age=86400' })],

    // Admin

    [
      'GET',
      /^\/v1\/admin\/me$/,
      guarded(async (_, auth) =>
        json(
          auth.role === 'super' ? { role: 'super' }
          : auth.role === 'user' ? { role: 'user', user: auth.user, orgs: await store.orgsOf(auth.user.id) }
          : { role: 'org', org: await store.adminOrg(auth.slug), level: auth.level },
        ),
      ),
    ],

    [
      'GET',
      /^\/v1\/admin\/orgs$/,
      guarded(async (_, auth) => {
        if (auth.role === 'user') return json({ orgs: await store.orgsOf(auth.user.id) })
        requireSuper(auth)
        return json({ orgs: await store.listOrgs() })
      }),
    ],

    // Reads an organisation's website to prefill its profile (name, about, kind, colour, logo).
    [
      'GET',
      /^\/v1\/admin\/unfurl$/,
      guarded(async (c) => {
        const url = c.url.searchParams.get('url')?.trim() ?? ''
        if (url === '' || url.length > 300) throw new HttpError(400, 'give a website address')
        const result = await unfurl(url)
        const taken = await store.slugTaken(result.slug)
        return json({ ...result, slugTaken: taken })
      }),
    ],

    [
      'POST',
      /^\/v1\/admin\/orgs$/,
      guarded(async (c, auth) => {
        // Anyone signed in can make calendars; they own what they make.
        if (auth.role === 'user') {
          if (!await accounts.canOwnAnother(auth.user.id)) throw new HttpError(409, 'you own the most calendars one account can; delete one first')
        } else requireSuper(auth)
        const body = await readJson(c.req, MAX_BODY)
        const slug = parseSlug(body.slug)
        const f = parseOrgFields(body, true) as Parameters<Store['createOrg']>[1]
        return json(await store.createOrg(slug, f, auth.role === 'super', auth.role === 'user' ? auth.user.id : undefined), 201)
      }),
    ],

    [
      'PATCH',
      /^\/v1\/admin\/orgs\/([^/]+)$/,
      guarded(async (c, auth) => {
        const f = parseOrgFields(await readJson(c.req, MAX_BODY), false)
        // Who can see the calendar is an owner's call; the profile is any editor's.
        await requireOrg(auth, c.params[0]!, f.visibility === undefined ? 'editor' : 'owner')
        return json(await store.updateOrg(c.params[0]!, f, auth.role === 'super' && f.visibility !== undefined))
      }),
    ],

    // The operator approves or rejects a calendar's request to be listed publicly.
    [
      'POST',
      /^\/v1\/admin\/orgs\/([^/]+)\/review$/,
      guarded(async (c, auth) => {
        requireSuper(auth)
        const body = await readJson(c.req, MAX_BODY)
        if (typeof body.approve !== 'boolean') throw new HttpError(400, 'approve must be true or false')
        const note = body.note === undefined || body.note === null ? '' : body.note
        if (typeof note !== 'string' || note.trim().length > 500) throw new HttpError(400, 'note must be text up to 500 characters')
        return json(await store.reviewOrg(c.params[0]!, body.approve, note.trim() || null))
      }),
    ],

    [
      'DELETE',
      /^\/v1\/admin\/orgs\/([^/]+)$/,
      guarded(async (c, auth) => {
        // Owners, the operator and the calendar's own admin token; agent keys are editors and cannot.
        await requireOrg(auth, c.params[0]!, 'owner')
        await store.deleteOrg(c.params[0]!)
        return json({ ok: true })
      }),
    ],

    [
      'PUT',
      /^\/v1\/admin\/orgs\/([^/]+)\/logo$/,
      guarded(async (c, auth) => {
        await requireOrg(auth, c.params[0]!)
        const png = await readBody(c.req, MAX_LOGO)
        if (png.length < 8 || PNG_SIGNATURE.some((b, i) => png[i] !== b)) throw new HttpError(415, 'logo must be a PNG')
        return json(await store.setLogo(c.params[0]!, png))
      }),
    ],

    ['DELETE', /^\/v1\/admin\/orgs\/([^/]+)\/logo$/, guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!), json(await store.setLogo(c.params[0]!, null))))],

    ['POST', /^\/v1\/admin\/orgs\/([^/]+)\/token$/, guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!, 'owner'), json({ token: await store.rotateToken(c.params[0]!) })))],

    ['GET', /^\/v1\/admin\/orgs\/([^/]+)\/join-code$/, guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!), json({ joinCode: await store.joinCode(c.params[0]!) })))],

    ['POST', /^\/v1\/admin\/orgs\/([^/]+)\/join-code$/, guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!, 'owner'), json({ joinCode: await store.rotateJoinCode(c.params[0]!) })))],

    [
      'GET',
      /^\/v1\/admin\/sources\/([^/]+)\/events$/,
      guarded(async (c, auth) => {
        const source = c.params[0]!
        await requireSource(auth, source)
        const { min, max } = dayRange()
        const from = intParam(c.url.searchParams.get('from'), 'from', min)
        const to = intParam(c.url.searchParams.get('to'), 'to', max)
        return json({ events: await store.listEvents(source, from, to) })
      }),
    ],

    [
      'POST',
      /^\/v1\/admin\/sources\/([^/]+)\/events$/,
      guarded(async (c, auth) => {
        const source = c.params[0]!
        await requireWritable(auth, source)
        const [event] = await store.insertEvents(source, [parseEvent(await readJson(c.req, MAX_BODY), false)])
        return json(event, 201)
      }),
    ],

    [
      'POST',
      /^\/v1\/admin\/sources\/([^/]+)\/events\/import$/,
      guarded(async (c, auth) => {
        const source = c.params[0]!
        await requireWritable(auth, source)
        const body = await readJson(c.req, MAX_BODY)
        if (typeof body.csv !== 'string') throw new HttpError(400, 'csv must be a string')
        const events = await store.insertEvents(source, csvEvents(body.csv))
        return json({ imported: events.length, events }, 201)
      }),
    ],

    [
      'PATCH',
      /^\/v1\/admin\/sources\/([^/]+)\/events\/([^/]+)$/,
      guarded(async (c, auth) => {
        const [source, id] = [c.params[0]!, c.params[1]!]
        await requireWritable(auth, source)
        const patch = await readJson(c.req, MAX_BODY)
        if ('id' in patch) throw new HttpError(400, 'id cannot change')
        return json(await store.changeEvent(source, id, (cur) => parseEvent({ ...eventInput(cur), ...patch }, false)))
      }),
    ],

    [
      'DELETE',
      /^\/v1\/admin\/sources\/([^/]+)\/events\/([^/]+)$/,
      guarded(async (c, auth) => {
        await requireWritable(auth, c.params[0]!)
        await store.deleteEvents(c.params[0]!, [c.params[1]!])
        return json({ ok: true })
      }),
    ],

    // Any token: the dashboard needs published years to convert dates, and sync makes them public anyway.
    ['GET', /^\/v1\/admin\/core\/bs-years$/, guarded(async () => json({ years: await store.listBsYears() }))],

    ['GET', /^\/v1\/admin\/core\/tithis$/, guarded(async (_, auth) => (requireSuper(auth), json({ tithis: await store.listTithis() })))],

    // What this server can do, so the dashboard shows only working features.
    ['GET', /^\/v1\/admin\/features$/, guarded((c) => json({ ai: aiEnabled(), google: google !== null, publicUrl: publicUrl(c), mcp: `${publicUrl(c)}/mcp` }))],

    // The whole calendar as readable JSON (BS dates), and the same shape back to replace it.
    [
      'GET',
      /^\/v1\/admin\/sources\/([^/]+)\/events\.json$/,
      guarded(async (c, auth) => {
        await requireSource(auth, c.params[0]!)
        const { min, max } = dayRange()
        return json({ source: c.params[0], events: (await store.listEvents(c.params[0]!, min, max)).map(toJson) })
      }),
    ],

    [
      'PUT',
      /^\/v1\/admin\/sources\/([^/]+)\/events\.json$/,
      guarded(async (c, auth) => {
        await requireWritable(auth, c.params[0]!)
        const body = await readJson(c.req, MAX_BODY)
        const dry = c.url.searchParams.get('dry') === '1'
        return json({ dryRun: dry, ...(await store.replaceEvents(c.params[0]!, parseJsonEvents(body.events), dry)) })
      }),
    ],

    // A photo or PDF of a calendar the organisation already made, read into proposed events. Writes nothing.
    [
      'POST',
      /^\/v1\/admin\/sources\/([^/]+)\/extract$/,
      guarded(async (c, auth) => {
        await requireWritable(auth, c.params[0]!)
        if (!aiEnabled()) throw new HttpError(503, 'AI import is turned off on this server')
        const org = await store.adminOrg(c.params[0]!)
        const type = (c.req.headers.get('content-type') ?? '').split(';')[0]!.trim()
        const file = await readBody(c.req, MAX_UPLOAD)
        const out = await extractEvents(file, type, org, todayDay(), (c.url.searchParams.get('hint') ?? '').slice(0, 500))
        // Each proposal is checked with the same rules as a save, so the review shows what would fail.
        const events = out.events.map((e) => {
          const clean = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== null))
          try {
            parseJsonEvents([clean])
            return { ...clean, ok: true }
          } catch (err) {
            const detail = err instanceof HttpError ? ((err.extra?.errors as { error: string }[] | undefined)?.[0]?.error ?? err.message) : String(err)
            return { ...clean, ok: false, error: detail }
          }
        })
        return json({ events, notes: out.notes })
      }),
    ],

    // Team: owners and editors, signed in with Google.
    [
      'GET',
      /^\/v1\/admin\/orgs\/([^/]+)\/members$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!), json({ members: await accounts.members(c.params[0]!) }))),
    ],

    [
      'PATCH',
      /^\/v1\/admin\/orgs\/([^/]+)\/members\/(\d+)$/,
      guarded(async (c, auth) => {
        await requireOrg(auth, c.params[0]!, 'owner')
        const { role } = await readJson(c.req, MAX_BODY)
        if (role !== 'owner' && role !== 'editor') throw new HttpError(400, 'role must be owner or editor')
        await accounts.setRole(c.params[0]!, Number(c.params[1]), role)
        return json({ members: await accounts.members(c.params[0]!) })
      }),
    ],

    [
      'DELETE',
      /^\/v1\/admin\/orgs\/([^/]+)\/members\/(\d+)$/,
      guarded(async (c, auth) => {
        const slug = c.params[0]!
        const id = Number(c.params[1])
        // Anyone may leave; removing someone else is an owner's call.
        await requireOrg(auth, slug, auth.role === 'user' && auth.user.id === id ? 'editor' : 'owner')
        await accounts.removeMember(slug, id)
        return json({ members: await accounts.members(slug) })
      }),
    ],

    // One-time links: follow (for invite-only calendars) or join the team as an editor.
    [
      'GET',
      /^\/v1\/admin\/orgs\/([^/]+)\/invites$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!), json({ invites: await accounts.invites(c.params[0]!), followers: await accounts.followers(c.params[0]!) }))),
    ],

    [
      'POST',
      /^\/v1\/admin\/orgs\/([^/]+)\/invites$/,
      guarded(async (c, auth) => {
        const slug = c.params[0]!
        const body = await readJson(c.req, MAX_BODY)
        const kind: InviteKind = body.kind === 'editor' ? 'editor' : 'follow'
        if (body.kind !== undefined && body.kind !== 'follow' && body.kind !== 'editor') throw new HttpError(400, 'kind must be follow or editor')
        await requireOrg(auth, slug, kind === 'editor' ? 'owner' : 'editor')
        const days = body.days === undefined ? 7 : Number(body.days)
        if (!Number.isInteger(days) || days < 1 || days > 30) throw new HttpError(400, 'days must be 1 to 30')
        const count = body.count === undefined ? 1 : Number(body.count)
        if (!Number.isInteger(count) || count < 1 || count > 50) throw new HttpError(400, 'count must be 1 to 50')
        const label = typeof body.label === 'string' && body.label.trim() !== '' ? body.label.trim().slice(0, 60) : null
        const links = (await accounts.createInvites(slug, kind, days, label, count)).map((inv) => (
          { id: inv.id, kind, label, expires: inv.expires, url: `${publicUrl(c)}/i/${inv.token}` }))
        return json({ links }, 201)
      }),
    ],

    [
      'DELETE',
      /^\/v1\/admin\/orgs\/([^/]+)\/invites\/(\d+)$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!), await accounts.revokeInvite(c.params[0]!, Number(c.params[1])), json({ ok: true }))),
    ],

    // Everyone who follows has to be invited again (people who left a team, a leaked link).
    [
      'DELETE',
      /^\/v1\/admin\/orgs\/([^/]+)\/followers$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!, 'owner'), json({ removed: await accounts.revokeFollowers(c.params[0]!) }))),
    ],

    [
      'POST',
      /^\/v1\/admin\/invites\/accept$/,
      guarded(async (c, auth) => {
        const user = requireUser(auth)
        const { token } = await readJson(c.req, MAX_BODY)
        if (typeof token !== 'string') throw new HttpError(400, 'token is required')
        // Deleting a calendar drops its links, so a link that works leads to a live one.
        const slug = await accounts.acceptInvite(token, user.id)
        return json({ org: { ...await store.adminOrg(slug), role: await accounts.role(slug, user.id) } })
      }),
    ],

    // Agent keys: one per agent or script, each revocable on its own.
    [
      'GET',
      /^\/v1\/admin\/orgs\/([^/]+)\/keys$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!, 'owner'), json({ keys: await accounts.apiKeys(c.params[0]!) }))),
    ],

    [
      'POST',
      /^\/v1\/admin\/orgs\/([^/]+)\/keys$/,
      guarded(async (c, auth) => {
        await requireOrg(auth, c.params[0]!, 'owner')
        const { label } = await readJson(c.req, MAX_BODY)
        if (typeof label !== 'string' || label.trim() === '') throw new HttpError(400, 'give the key a name, like "Claude" or "timetable script"')
        return json(await accounts.createApiKey(c.params[0]!, label.trim().slice(0, 60)), 201)
      }),
    ],

    [
      'DELETE',
      /^\/v1\/admin\/orgs\/([^/]+)\/keys\/(\d+)$/,
      guarded(async (c, auth) => (await requireOrg(auth, c.params[0]!, 'owner'), await accounts.revokeApiKey(c.params[0]!, Number(c.params[1])), json({ ok: true }))),
    ],

    // The app follows through a one-time link. GET only looks, so a link preview does not use it up.
    [
      'GET',
      /^\/v1\/invite\/([\w-]{10,80})$/,
      async (c) => {
        const inv = await accounts.peekInvite(c.params[0]!)
        const org = inv?.kind === 'follow' ? await store.findOrg(inv.slug) : null
        if (org === null) throw new HttpError(404, 'this link is not valid, or was already used')
        return json({ org })
      },
    ],

    [
      'POST',
      /^\/v1\/invite\/([\w-]{10,80})$/,
      async (c) => {
        const { slug, key } = await accounts.followInvite(c.params[0]!)
        return json({ org: await store.orgBySlug(slug), key } satisfies JoinResponse)
      },
    ],

    // What a one-time link opens in a browser: the team link goes to the dashboard, a follow link explains the app.
    [
      'GET',
      /^\/i\/([\w-]{10,80})$/,
      async (c) => {
        const token = c.params[0]!
        const inv = await accounts.peekInvite(token)
        if (inv?.kind === 'editor') return new Response(null, { status: 302, headers: { Location: `/admin#/accept/${token}` } })
        const org = inv === null ? null : await store.findOrg(inv.slug)
        return followResponse(org, `purnima://i/${token}`, `${publicUrl(c)}/i/${token}`, true)
      },
    ],

    // Links that keep working: a public calendar by its slug, a hidden one by its join code.
    [
      'GET',
      /^\/follow\/([a-z0-9][a-z0-9-]{1,39})$/,
      async (c) => {
        const slug = c.params[0]!
        const org = await store.findOrg(slug)
        return followResponse(org?.public ? org : null, `purnima://follow/${slug}`, `${publicUrl(c)}/follow/${slug}`, false)
      },
    ],
    [
      'GET',
      /^\/join\/([A-Za-z0-9-]{4,16})$/,
      async (c) => {
        const code = c.params[0]!
        return followResponse(await store.orgByJoinCode(code).catch(() => null), `purnima://join/${code}`, `${publicUrl(c)}/join/${code}`, false)
      },
    ],
    ['GET', /^\/\.well-known\/assetlinks\.json$/, () => json(ASSET_LINKS, 200, { 'Cache-Control': 'public, max-age=3600' })],

    // Google sign-in for the dashboard.
    ['GET', /^\/v1\/auth$/, () => json({ google: google !== null })],

    [
      'GET',
      /^\/auth\/google$/,
      async (c) => {
        if (google === null) throw new HttpError(503, 'Google sign-in is not set up on this server (THITHI_GOOGLE_CLIENT_ID and THITHI_GOOGLE_CLIENT_SECRET)')
        const url = await googleFlow.start(google, `${publicUrl(c)}/auth/google/callback`, safeNext(c.url.searchParams.get('next')))
        return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } })
      },
    ],

    [
      'GET',
      /^\/auth\/google\/callback$/,
      async (c) => {
        if (google === null) throw new HttpError(503, 'Google sign-in is not set up on this server')
        const state = c.url.searchParams.get('state') ?? ''
        const code = c.url.searchParams.get('code')
        const { verifier, next } = await googleFlow.finish(state)
        if (code === null) return new Response(null, { status: 302, headers: { Location: '/admin#/signin' } })
        const profile = await exchange(code, verifier, `${publicUrl(c)}/auth/google/callback`, google)
        const user = await accounts.upsertGoogleUser(profile)
        const { token, maxAge } = await accounts.createSession(user.id)
        const secure = publicUrl(c).startsWith('https://') ? '; Secure' : ''
        return new Response(null, {
          status: 302,
          headers: { Location: `/admin${next}`, 'Set-Cookie': `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`, 'Cache-Control': 'no-store' },
        })
      },
    ],

    [
      'POST',
      /^\/auth\/logout$/,
      async (c) => {
        const session = sessionCookie(c.req)
        if (session !== null) await accounts.endSession(session)
        return json({ ok: true }, 200, { 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` })
      },
    ],

    // AI agents: MCP over HTTP with an organisation token, and a plain-text guide.
    [
      'POST',
      /^\/mcp$/,
      guarded(async (c, auth) => {
        if (auth.role !== 'org') throw new HttpError(403, 'connect with an organisation token; the core calendar is read-only')
        const out = await mcp.handle(auth.slug, await readJson(c.req, MAX_BODY, true))
        return out === null ? new Response(null, { status: 202, headers: CORS }) : json(out)
      }),
    ],

    // The national calendar for any AI agent: read-only and computed in memory, so it needs no account.
    [
      'POST',
      /^\/mcp\/public$/,
      async (c) => {
        const out = await publicMcp.handle(undefined, await readJson(c.req, MAX_PUBLIC_MCP, true))
        return out === null ? new Response(null, { status: 202, headers: CORS }) : json(out)
      },
    ],

    ['GET', /^\/llms\.txt$/, (c) => new Response(llmsTxt(publicUrl(c)), { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } })],

    [
      'GET',
      /^\/admin\/icons\/([a-z0-9-]{1,40})\.svg$/,
      async (c) => {
        const f = await file(`icons/${c.params[0]}.svg`)
        if (f === null) throw new HttpError(404, 'no such icon')
        return new Response(f, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } })
      },
    ],

    // Landing page

    [
      'GET',
      /^\/$/,
      async () =>
        new Response(await file('landing.html', true), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...ADMIN_PAGE_HEADERS },
        }),
    ],

    [
      'GET',
      /^\/shots\/([a-z0-9-]{1,40})\.webp$/,
      async (c) => {
        const f = await file(`shots/${c.params[0]}.webp`)
        if (f === null) throw new HttpError(404, 'no such screenshot')
        return new Response(f, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400' } })
      },
    ],

    [
      'GET',
      new RegExp(`^/(${LEGAL_PAGES.join('|')})$`),
      async (c) =>
        new Response(await file(`${c.params[0]}.html`, true), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...ADMIN_PAGE_HEADERS },
        }),
    ],

    // Web calendar and fonts

    [
      'GET',
      /^\/calendar\/?$/,
      async () =>
        new Response(await file('calendar.html', true), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...ADMIN_PAGE_HEADERS },
        }),
    ],

    [
      'GET',
      /^\/(calendar\/[A-Za-z0-9_-]{1,60}\.(?:js|png|webmanifest)|fonts\/[a-z0-9-]{1,60}\.(?:woff2|css|txt)|calendar-sw\.js)$/,
      async (c) => {
        const path = c.params[0]!
        const f = await file(path)
        if (f === null) throw new HttpError(404, 'no such file')
        const h = WEB_FILE_HEADERS[path.slice(path.lastIndexOf('.') + 1)]!
        // The service worker and manifest are checked on every visit so a deploy reaches installed copies.
        const cache = path === 'calendar-sw.js' ? 'no-cache' : h.cache
        return new Response(f, { headers: { 'Content-Type': h.type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } })
      },
    ],

    ['GET', /^\/icon\.svg$/, async () => new Response(await file('icon.svg', true), { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } })],

    // Dashboard

    [
      'GET',
      /^\/admin\/?$/,
      async () =>
        new Response(await file('admin.html', true), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...ADMIN_PAGE_HEADERS },
        }),
    ],

    [
      'GET',
      /^\/admin\/bs\.js$/,
      async () => {
        // bs.ts and EVENT_ICONS bundled for the browser (src/admin-entry.ts), so the page shares the app's conversions.
        return new Response(await file('bs.js', true), { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } })
      },
    ],
  ]

  async function file(path: string, required: true): Promise<BodyInit>
  async function file(path: string): Promise<BodyInit | null>
  async function file(path: string, required = false): Promise<BodyInit | null> {
    const body = opts.files === undefined ? null : await opts.files(path)
    if (body === null && required) throw new HttpError(404, 'the dashboard is not served here')
    return body
  }

  async function fetch(req: Request, ip = 'unknown'): Promise<Response> {
    const url = new URL(req.url)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    let pathMatched = false
    try {
      for (const [method, re, handler] of routes) {
        const m = re.exec(url.pathname)
        if (m === null) continue
        pathMatched = true
        if (method !== req.method && !(method === 'GET' && req.method === 'HEAD')) continue
        await start()
        return await handler({ req, url, params: m.slice(1), ip })
      }
      throw pathMatched ? new HttpError(405, `${req.method} is not allowed here`) : new HttpError(404, 'not found')
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e)
      console.error(`${req.method} ${url.pathname}:`, e)
      return json({ error: 'internal error' }, 500)
    }
  }

  return { fetch, db, store, start, close: () => db.close() }
}


function llmsTxt(base: string): string {
  return `# Purnima calendar API

> Purnima is a Nepali Bikram Sambat calendar. Organisations (schools, offices, government bodies)
> publish their own events to it. People see them in the app next to the national calendar.

## Nepali dates, festivals and tithis (no account)

MCP:    ${base}/mcp/public  (Streamable HTTP, read-only, no key)
Tools:  get_day, find_festival, list_festivals, find_tithi, convert_date

## An organisation's calendar

An agent can manage one organisation's events with an agent key the organisation made in
its dashboard (AI agents tab), or with the organisation's admin token (it starts with tho_). National days, festivals, BS month lengths and tithis are the core
calendar: read-only, nobody edits them through the API.

### MCP (recommended)

Endpoint: ${base}/mcp  (Streamable HTTP, JSON responses)
Header:   Authorization: Bearer <agent key or organisation token>
Tools:    get_calendar_info, list_events, add_events, update_event, delete_events,
          replace_all_events (with dry_run), convert_date

Example config for an MCP client:
{"mcpServers":{"Purnima":{"type":"http","url":"${base}/mcp","headers":{"Authorization":"Bearer tho_..."}}}}

### Plain HTTP

All need: Authorization: Bearer <agent key or organisation token>. <slug> is the organisation id.

GET    ${base}/v1/admin/me                                  who the token belongs to
GET    ${base}/v1/admin/sources/<slug>/events.json          every event, BS dates
PUT    ${base}/v1/admin/sources/<slug>/events.json[?dry=1]  replace all: {"events":[...]}
POST   ${base}/v1/admin/sources/<slug>/events               add one event
PATCH  ${base}/v1/admin/sources/<slug>/events/<id>          change fields of one event
DELETE ${base}/v1/admin/sources/<slug>/events/<id>          delete one event

### Event fields

title     English title (required, up to 120 characters)
titleNe   Nepali title in Devanagari
start     "bs:2083-09-15" or "ad:2026-12-30" (required)
end       last day of a multi-day event, same format
holiday   true when the organisation is closed
icon      one of: ${EVENT_ICONS.join(', ')}
color     "#rrggbb"
note      short detail shown on the day card
repeat    "none", "yearly-bs" or "yearly-ad"

Writes are all-or-nothing: if one event is invalid, nothing is saved and the error lists
each problem by index.
`
}
