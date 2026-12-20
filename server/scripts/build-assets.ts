/**
 * Builds dist/, the static assets the Cloudflare Worker serves without waking the Durable Object:
 * the landing page at / with its screenshots, the dashboard page at /admin, its bs.js bundle and the event icons. Runs before `wrangler deploy`.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { ADMIN_PAGE_HEADERS, LEGAL_PAGES } from '../src/http'

const root = new URL('..', import.meta.url).pathname
const dist = `${root}dist`

rmSync(dist, { recursive: true, force: true })
mkdirSync(`${dist}/admin`, { recursive: true })

// auto-trailing-slash serves dist/admin.html at /admin.
cpSync(`${root}src/admin.html`, `${dist}/admin.html`)
cpSync(`${root}src/landing.html`, `${dist}/index.html`)
for (const page of LEGAL_PAGES) cpSync(`${root}src/${page}.html`, `${dist}/${page}.html`)
cpSync(`${root}../assets/icon.svg`, `${dist}/icon.svg`)
cpSync(`${root}web/shots`, `${dist}/shots`, { recursive: true })
cpSync(`${root}../src/assets/icons`, `${dist}/admin/icons`, { recursive: true })

const r = await Bun.build({ entrypoints: [`${root}src/admin-entry.ts`], format: 'esm', target: 'browser', minify: true })
if (!r.success) throw new Error(r.logs.map(String).join('\n'))
writeFileSync(`${dist}/admin/bs.js`, await r.outputs[0]!.text())

const rule = (path: string, h: Record<string, string>) => `${path}\n${Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`
writeFileSync(
  `${dist}/_headers`,
  [
    rule('/', ADMIN_PAGE_HEADERS),
    ...LEGAL_PAGES.map((page) => rule(`/${page}`, ADMIN_PAGE_HEADERS)),
    rule('/icon.svg', { 'Cache-Control': 'public, max-age=86400' }),
    rule('/shots/*', { 'Cache-Control': 'public, max-age=86400' }),
    rule('/admin', ADMIN_PAGE_HEADERS),
    rule('/admin/bs.js', { 'Cache-Control': 'no-cache' }),
    rule('/admin/icons/*', { 'Cache-Control': 'public, max-age=86400' }),
  ].join('\n'),
)
console.log(`dist: index.html, ${LEGAL_PAGES.join(', ')}, icon.svg, shots, admin.html, admin/bs.js (${r.outputs[0]!.size} bytes), admin/icons`)
