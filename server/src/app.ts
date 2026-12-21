/**
 * The Bun server: bun:sqlite on disk, dashboard files read from the repo, bs.js bundled on first
 * request. The routes live in routes.ts; worker/index.ts runs the same routes in a Durable Object.
 */
import { buildCalendar } from './calendar'
import { type CoreData, loadCore } from './core'
import { openDb } from './db'
import { LEGAL_PAGES } from './http'
import { type App, createHandler, type HandlerOptions, type StaticFiles } from './routes'

export type { App } from './routes'

export interface AppOptions extends Pick<HandlerOptions, 'adminToken' | 'google' | 'googleExchange'> {
  /** SQLite path, or `:memory:`. */
  readonly dbPath: string
  /** The core calendar. Defaults to core/core.json; tests pass their own. */
  readonly core?: CoreData
}

const ICONS_DIR = new URL('../../src/assets/icons/', import.meta.url).pathname
const ADMIN_HTML = new URL('./admin.html', import.meta.url).pathname
const LANDING_HTML = new URL('./landing.html', import.meta.url).pathname
const SHOTS_DIR = new URL('../web/shots/', import.meta.url).pathname
const APP_ICON = new URL('../../assets/icon.svg', import.meta.url).pathname
const ADMIN_ENTRY = new URL('./admin-entry.ts', import.meta.url).pathname
const FONTS_DIR = new URL('../web/fonts/', import.meta.url).pathname

let adminJs: Promise<string> | null = null
let calendar: ReturnType<typeof buildCalendar> | null = null

const bunFiles: StaticFiles = async (path) => {
  if (path === 'admin.html') return Bun.file(ADMIN_HTML)
  if (path === 'landing.html') return Bun.file(LANDING_HTML)
  if ((LEGAL_PAGES as readonly string[]).includes(path.replace(/\.html$/, ''))) return Bun.file(new URL(`./${path}`, import.meta.url).pathname)
  if (path === 'icon.svg') return Bun.file(APP_ICON)
  if (path === 'bs.js') {
    adminJs ??= Bun.build({ entrypoints: [ADMIN_ENTRY], format: 'esm', target: 'browser' }).then(async (r) => {
      if (!r.success) throw new Error(r.logs.map(String).join('\n'))
      return r.outputs[0]!.text()
    })
    return adminJs
  }
  if (path === 'calendar.html' || path === 'calendar-sw.js' || path.startsWith('calendar/')) {
    // Built once per process, like bs.js; a failed build is retried on the next request.
    calendar ??= buildCalendar().catch((e: unknown) => {
      calendar = null
      throw e
    })
    const body = (await calendar).get(path)
    return body === undefined ? null : (body as BodyInit)
  }
  const font = /^fonts\/([a-z0-9-]{1,60}\.(?:woff2|css|txt))$/.exec(path)
  if (font !== null) {
    const f = Bun.file(`${FONTS_DIR}${font[1]}`)
    return (await f.exists()) ? f : null
  }
  const shot = /^shots\/([a-z0-9-]{1,40})\.webp$/.exec(path)
  if (shot !== null) {
    const f = Bun.file(`${SHOTS_DIR}${shot[1]}.webp`)
    return (await f.exists()) ? f : null
  }
  const icon = /^icons\/([a-z0-9-]{1,40})\.svg$/.exec(path)
  if (icon === null) return null
  const f = Bun.file(`${ICONS_DIR}${icon[1]}.svg`)
  return (await f.exists()) ? f : null
}

export function createApp(opts: AppOptions): App {
  return createHandler({
    ...opts,
    db: openDb(opts.dbPath),
    core: opts.core ?? loadCore(),
    logCore: opts.dbPath !== ':memory:',
    publicUrl: process.env.THITHI_PUBLIC_URL,
    gzip: (bytes) => Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>),
    files: bunFiles,
  })
}
