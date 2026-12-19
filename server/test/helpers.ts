import { createApp } from '../src/app'
import { type CoreData, EMPTY_CORE } from '../src/core'

export const SUPER = 'tho_test-super-token'

export function setup(opts: { dbPath?: string; core?: CoreData } = {}) {
  const app = createApp({ dbPath: opts.dbPath ?? ':memory:', adminToken: SUPER, core: opts.core ?? EMPTY_CORE })
  async function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; ip?: string } = {}) {
    const headers: Record<string, string> = { ...opts.headers }
    if (opts.token !== undefined) headers.Authorization = `Bearer ${opts.token}`
    let body: BodyInit | undefined
    if (opts.body instanceof Uint8Array) body = opts.body as Uint8Array<ArrayBuffer>
    else if (opts.body !== undefined) {
      body = JSON.stringify(opts.body)
      headers['Content-Type'] = 'application/json'
    }
    const res = await app.fetch(new Request(`http://test${path}`, { method, headers, body }), opts.ip ?? '127.0.0.1')
    const isJson = res.headers.get('content-type')?.startsWith('application/json') && !res.headers.has('content-encoding')
    return { res, status: res.status, body: isJson ? (JSON.parse(await res.text()) as any) : null }
  }
  async function createOrg(slug: string, extra: Record<string, unknown> = {}) {
    const r = await call('POST', '/v1/admin/orgs', {
      token: SUPER,
      body: { slug, name: `Org ${slug}`, kind: 'school', color: '#112233', public: true, ...extra },
    })
    if (r.status !== 201) throw new Error(JSON.stringify(r.body))
    return r.body as { org: any; token: string; joinCode: string }
  }
  return { app, call, createOrg }
}
