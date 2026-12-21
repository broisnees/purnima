/**
 * Builds the web calendar at /calendar: the page, its hashed JS chunks, the manifest, icons and the
 * service worker. The Bun server builds it once on the first request; scripts/build-assets.ts writes
 * the same files into dist/ for Cloudflare.
 *
 * The browser bundle reuses the app's calendar code. Two swaps keep it small and free of native code:
 * nitro-mmkv becomes the Worker's no-op stub (the month cache just recomputes), and the tithi boundary
 * table ships as packed tithi lengths instead of 45,000 JSON numbers.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { BunPlugin } from 'bun'

const WEB = new URL('../web/calendar/', import.meta.url).pathname
const FONTS = new URL('../web/fonts/', import.meta.url).pathname
/** Adwaita Sans, served at /fonts/ for every page (SIL Open Font License 1.1, web/fonts/ofl.txt). */
export const FONT_FILES = [400, 500, 600, 700].map((w) => `adwaita-sans-latin-${w}-normal.woff2`)
const MMKV_STUB = new URL('../worker/mmkv-stub.ts', import.meta.url).pathname

/**
 * Boundaries as the first value plus each tithi's length in seconds minus the shortest one (fits in
 * 16 bits). High and low bytes go in separate base64 strings: the high bytes repeat a lot, so this
 * gzips to about 73 KB where the JSON takes 212 KB.
 */
export function packBoundaries(values: readonly number[]): string {
  let min = Infinity
  for (let i = 1; i < values.length; i++) min = Math.min(min, values[i]! - values[i - 1]!)
  const n = values.length - 1
  const hi = new Uint8Array(n)
  const lo = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const d = values[i + 1]! - values[i]! - min
    if (!Number.isInteger(d) || d < 0 || d > 0xffff) throw new Error('tithi length out of 16-bit range')
    hi[i] = d >> 8
    lo[i] = d & 0xff
  }
  const b64 = (bytes: Uint8Array) => JSON.stringify(Buffer.from(bytes).toString('base64'))
  // Decoded once at load into the Int32Array astro.ts indexes like the JSON array.
  return `const h=atob(${b64(hi)}),l=atob(${b64(lo)}),n=h.length,o=new Int32Array(n+1);let v=${values[0]};o[0]=v;for(let i=0;i<n;i++){v+=${min}+(h.charCodeAt(i)<<8|l.charCodeAt(i));o[i+1]=v}export default o`
}

const webPlugin: BunPlugin = {
  name: 'purnima-web',
  setup(build) {
    build.onResolve({ filter: /^nitro-mmkv$/ }, () => ({ path: MMKV_STUB }))
    build.onLoad({ filter: /tithiBoundaries\.json$/ }, (args) => ({
      contents: packBoundaries(JSON.parse(readFileSync(args.path, 'utf8')) as number[]),
      loader: 'js',
    }))
  },
}

/** Every file of the web calendar by served path, without a leading slash. */
export async function buildCalendar(): Promise<Map<string, string | Uint8Array>> {
  const r = await Bun.build({
    entrypoints: [`${WEB}main.ts`],
    format: 'esm',
    target: 'browser',
    minify: true,
    splitting: true,
    naming: { entry: '[name]-[hash].[ext]', chunk: '[name]-[hash].[ext]' },
    plugins: [webPlugin],
  })
  if (!r.success) throw new Error(r.logs.map(String).join('\n'))
  const files = new Map<string, string | Uint8Array>()
  let entry = ''
  for (const out of r.outputs) {
    const name = out.path.replace(/^.*\//, '')
    if (out.kind === 'entry-point') entry = name
    files.set(`calendar/${name}`, await out.text())
  }
  for (const icon of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
    files.set(`calendar/${icon}`, new Uint8Array(readFileSync(`${WEB}${icon}`)))
  }
  files.set('calendar/manifest.webmanifest', readFileSync(`${WEB}manifest.webmanifest`, 'utf8'))
  const chunks = [...files.keys()].filter((k) => k.endsWith('.js') && k !== `calendar/${entry}`)
  const html = readFileSync(`${WEB}index.html`, 'utf8')
    .replace('/*__FONTS__*/', readFileSync(`${FONTS}adwaita-sans.css`, 'utf8').trim().replace(/\n/g, '\n  '))
    .replace('__PRELOAD__', chunks.map((k) => `<link rel="modulepreload" href="/${k}">`).join('\n'))
    .replace('__APP__', `/calendar/${entry}`)
  files.set('calendar.html', html)

  // The worker's cache name changes whenever any precached byte does, so an update replaces it whole.
  const fonts = FONT_FILES.map((name) => `/fonts/${name}`)
  const precache = ['/calendar', '/icon.svg', ...fonts, ...[...files.keys()].filter((k) => k !== 'calendar.html').map((k) => `/${k}`)]
  const digest = createHash('sha256')
  for (const [path, f] of [...files].sort(([a], [b]) => a.localeCompare(b))) digest.update(path).update(f)
  digest.update(readFileSync(new URL('../../assets/icon.svg', import.meta.url)))
  for (const name of FONT_FILES) digest.update(name).update(readFileSync(`${FONTS}${name}`))
  const sw = readFileSync(`${WEB}sw.js`, 'utf8')
    .replace('__VERSION__', digest.digest('hex').slice(0, 12))
    .replace('__PRECACHE__', JSON.stringify(precache))
  files.set('calendar-sw.js', sw)
  return files
}
