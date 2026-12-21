import { describe, expect, test } from 'bun:test'
import boundaries from '../../src/lib/tithiBoundaries.json'
import { packBoundaries } from '../src/calendar'
import { setup } from './helpers'

test('packed tithi boundaries decode to the shipped table exactly', () => {
  const code = packBoundaries(boundaries)
  const decode = new Function('atob', code.replace('export default o', 'return o')) as (atob: (s: string) => string) => Int32Array
  const out = decode(globalThis.atob)
  expect(out.length).toBe(boundaries.length)
  for (let i = 0; i < boundaries.length; i++) if (out[i] !== boundaries[i]) throw new Error(`boundary ${i}: ${out[i]} != ${boundaries[i]}`)
  expect(code.length).toBeLessThan(JSON.stringify(boundaries).length / 3)
})

describe('web calendar files', () => {
  const { call } = setup()

  test('page, service worker, chunks, manifest and fonts', async () => {
    const page = await call('GET', '/calendar')
    expect(page.status).toBe(200)
    expect(page.res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(page.res.headers.get('content-security-policy')).toContain("default-src 'self'")
    const html = await page.res.text()
    expect(html).toContain("font-family: 'Adwaita Sans'")
    expect(html).not.toContain('__')
    const app = /<script type="module" src="(\/calendar\/main-[a-z0-9]+\.js)"><\/script>/.exec(html)![1]!

    const js = await call('GET', app)
    expect(js.status).toBe(200)
    expect(js.res.headers.get('cache-control')).toContain('immutable')
    const source = await js.res.text()
    expect(source).not.toContain('nitro-mmkv')
    expect(source).not.toContain('react-native')

    const sw = await call('GET', '/calendar-sw.js')
    expect(sw.res.headers.get('cache-control')).toBe('no-cache')
    const swText = await sw.res.text()
    const precache = JSON.parse(/const PRECACHE = (\[.*\])/.exec(swText)![1]!) as string[]
    expect(precache).toContain('/calendar')
    expect(precache).toContain(app)
    expect(precache).toContain('/fonts/adwaita-sans-latin-400-normal.woff2')
    expect(swText).toMatch(/const VERSION = '[0-9a-f]{12}'/)
    // Every precached path answers, so install never fails on a 404.
    for (const path of precache) expect((await call('GET', path)).status).toBe(200)

    const manifest = await call('GET', '/calendar/manifest.webmanifest')
    expect(manifest.res.headers.get('content-type')).toBe('application/manifest+json')
    const m = JSON.parse(await manifest.res.text()) as { start_url: string; icons: { sizes: string }[] }
    expect(m.start_url).toBe('/calendar')
    expect(m.icons.map((i) => i.sizes)).toContain('512x512')

    const font = await call('GET', '/fonts/adwaita-sans-latin-400-normal.woff2')
    expect(font.res.headers.get('content-type')).toBe('font/woff2')
    expect((await call('GET', '/fonts/ofl.txt')).status).toBe(200)
    expect((await call('GET', '/calendar/nope.js')).status).toBe(404)
    expect((await call('GET', '/fonts/../app.ts')).status).toBe(404)
  })

  test('the landing page opens the calendar first', async () => {
    const html = await (await call('GET', '/')).res.text()
    const cta = /<div class="cta">([\s\S]*?)<\/div>/.exec(html)![1]!
    expect(cta.indexOf('href="/calendar"')).toBeGreaterThan(-1)
    expect(cta.indexOf('href="/calendar"')).toBeLessThan(cta.indexOf('See what it does'))
    expect(cta).toContain('class="btn primary lg" href="/calendar"')
  })
})
