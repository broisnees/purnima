/**
 * Reads an organisation's public website to prefill its profile: name, description, theme colour,
 * a guess at its kind, a slug, and the best square PNG icon it publishes.
 *
 * The server fetches a URL an admin typed, so it guards against reaching private networks: only
 * http(s) on default ports, every hop's host must resolve to public addresses, at most four
 * redirects, a 6 s budget per request and capped body sizes.
 */

import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { OrgKind } from '../../shared/api'
import { HttpError } from './http'

export interface Unfurled {
  readonly url: string
  readonly name: string
  readonly about: string
  readonly kind: OrgKind
  readonly color: string | null
  readonly slug: string
  /** `data:image/png;base64,…`, ready to preview and upload as the logo. */
  readonly logo: string | null
  readonly logoSource: string | null
}

const HTML_MAX = 1024 * 1024
const PNG_MAX = 256 * 1024
const UA = 'purnima-admin/1.0 (+organisation profile preview)'

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number) as [number, number]
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
}

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip)
  const v6 = ip.toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6)
  if (mapped) return privateV4(mapped[1]!)
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe8') || v6.startsWith('fe9') ||
    v6.startsWith('fea') || v6.startsWith('feb') || v6.startsWith('ff')
}

async function assertPublic(url: URL) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new HttpError(400, 'only http and https websites can be read')
  if (url.port !== '' && url.port !== '80' && url.port !== '443') throw new HttpError(400, 'only websites on the default ports can be read')
  if (url.username !== '' || url.password !== '') throw new HttpError(400, 'website addresses cannot carry a username or password')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
    throw new HttpError(422, `could not find ${host}`)
  })
  if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address))) {
    throw new HttpError(400, 'that address points inside a private network')
  }
}

/** GET with manual, re-checked redirects and a byte cap. */
async function get(start: URL, max: number, accept: string): Promise<{ url: URL; type: string; body: Uint8Array }> {
  let url = start
  for (let hop = 0; hop <= 4; hop++) {
    await assertPublic(url)
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'User-Agent': UA, Accept: accept } })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url)
      continue
    }
    if (!res.ok) throw new HttpError(422, `${url.host} answered ${res.status}`)
    const reader = res.body?.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    while (reader) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > max) {
        await reader.cancel()
        break
      }
      chunks.push(value)
    }
    return { url, type: res.headers.get('content-type') ?? '', body: Buffer.concat(chunks) }
  }
  throw new HttpError(422, 'too many redirects')
}

const isPng = (b: Uint8Array) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47

interface Head {
  title: string
  meta: Map<string, string>
  icons: { href: string; rel: string; sizes: number; type: string }[]
}

async function readHead(html: string): Promise<Head> {
  const head: Head = { title: '', meta: new Map(), icons: [] }
  const rewriter = new HTMLRewriter()
    .on('title', { text(t) { head.title += t.text } })
    .on('meta', {
      element(el) {
        const key = (el.getAttribute('property') ?? el.getAttribute('name') ?? '').toLowerCase()
        const content = el.getAttribute('content')
        if (key !== '' && content !== null && !head.meta.has(key)) head.meta.set(key, content.trim())
      },
    })
    .on('link', {
      element(el) {
        const rel = (el.getAttribute('rel') ?? '').toLowerCase()
        const href = el.getAttribute('href')
        if (href === null || !/\bicon\b|apple-touch-icon/.test(rel)) return
        const sizes = Math.max(0, ...(el.getAttribute('sizes') ?? '').split(/\s+/).map((s) => Number(s.split('x')[0]) || 0))
        head.icons.push({ href, rel, sizes, type: (el.getAttribute('type') ?? '').toLowerCase() })
      },
    })
  await rewriter.transform(new Response(html)).text()
  return head
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** "AITC | Home" → "AITC"; keeps the part that names the place, not the page. */
function siteName(head: Head, host: string): string {
  const named = head.meta.get('og:site_name') ?? head.meta.get('application-name') ?? head.meta.get('apple-mobile-web-app-title')
  if (named) return decode(named).slice(0, 80)
  const title = decode(head.meta.get('og:title') ?? head.title)
  const parts = title.split(/\s[|–—·:-]\s/).map((p) => p.trim()).filter(Boolean)
  const generic = /^(home|homepage|welcome|index|official (web)?site)$/i
  const best = parts.find((p) => !generic.test(p)) ?? parts[0] ?? host
  return best.slice(0, 80)
}

function guessKind(text: string, host: string): OrgKind {
  const t = `${host} ${text}`.toLowerCase()
  if (/\.gov(\.|$)|\bgov\.np\b|ministry|municipality|nagarpalika|gaunpalika|rural municipality|department of|government|सरकार|मन्त्रालय|पालिका/.test(t)) return 'government'
  if (/\.edu(\.|$)|\.ac\.|school|college|university|academy|vidyalaya|vidya|campus|institute of|शिक्षा|विद्यालय|क्याम्पस/.test(t)) return 'school'
  if (/club|association|samaj|society|community|foundation|guthi|sangh|network|church|temple|mandir|monastery|samiti/.test(t)) return 'community'
  return 'office'
}

/** aitc.ai → aitc, kmc.edu.np → kmc, www.moha.gov.np → moha. */
function slugFor(host: string): string {
  const labels = host.toLowerCase().replace(/^www\d*\./, '').split('.')
  const second = new Set(['com', 'edu', 'gov', 'org', 'net', 'ac', 'co', 'mil'])
  let i = labels.length - 2
  if (i > 0 && second.has(labels[i]!)) i--
  const base = (labels[Math.max(0, i)] ?? 'org').replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '')
  return (base.length >= 2 ? base : `${base}-org`).slice(0, 40)
}

function normaliseColor(c: string | undefined): string | null {
  if (!c) return null
  const v = c.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((x) => x + x).join('')}`
  return null
}

/** Best icon first: big apple-touch icons, then PNG icons by size, then the social image. */
function iconCandidates(head: Head, base: URL): URL[] {
  const ranked = head.icons
    .map((i) => {
      const png = i.type.includes('png') || /\.png(\?|$)/i.test(i.href)
      const score = (i.rel.includes('apple-touch-icon') ? 2000 : png ? 1000 : 0) + Math.min(i.sizes || 64, 512)
      return { href: i.href, score, ok: i.rel.includes('apple-touch-icon') || png }
    })
    .filter((i) => i.ok)
    .sort((a, b) => b.score - a.score)
    .map((i) => i.href)
  const out: URL[] = []
  for (const href of [...ranked, '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', head.meta.get('og:image') ?? '']) {
    if (!href) continue
    try {
      const u = new URL(href, base)
      if (!out.some((o) => o.href === u.href)) out.push(u)
    } catch {}
  }
  // Last resort: a public favicon service, which returns a PNG for almost any domain.
  out.push(new URL(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(base.hostname)}&sz=128`))
  return out
}

async function firstPng(candidates: URL[]): Promise<{ data: string; source: string } | null> {
  for (const u of candidates.slice(0, 6)) {
    try {
      const r = await get(u, PNG_MAX, 'image/png,image/*;q=0.8')
      if (isPng(r.body) && r.body.length <= PNG_MAX) return { data: `data:image/png;base64,${Buffer.from(r.body).toString('base64')}`, source: r.url.href }
    } catch {}
  }
  return null
}

export async function unfurl(input: string): Promise<Unfurled> {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`)
  } catch {
    throw new HttpError(400, 'that is not a website address')
  }
  const page = await get(url, HTML_MAX, 'text/html,application/xhtml+xml')
  const head = await readHead(new TextDecoder().decode(page.body))
  const host = page.url.hostname.replace(/^www\d*\./, '')
  const name = siteName(head, host)
  const about = decode(head.meta.get('og:description') ?? head.meta.get('description') ?? head.meta.get('twitter:description') ?? '').slice(0, 500)
  const logo = await firstPng(iconCandidates(head, page.url))
  return {
    url: `${page.url.protocol}//${page.url.host}`,
    name,
    about,
    kind: guessKind(`${name} ${about} ${head.meta.get('keywords') ?? ''}`, page.url.hostname),
    color: normaliseColor(head.meta.get('theme-color') ?? head.meta.get('msapplication-tilecolor')),
    slug: slugFor(page.url.hostname),
    logo: logo?.data ?? null,
    logoSource: logo?.source ?? null,
  }
}
