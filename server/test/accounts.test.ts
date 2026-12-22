import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { EMPTY_CORE } from '../src/core'
import { SUPER } from './helpers'

function setup() {
  let next = { sub: 'g-1', email: 'a@example.com', name: 'Asha' }
  const app = createApp({
    dbPath: ':memory:',
    adminToken: SUPER,
    core: EMPTY_CORE,
    google: { clientId: 'cid', clientSecret: 'secret' },
    googleExchange: async () => next,
  })
  async function call(method: string, path: string, o: { token?: string; cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...o.headers }
    if (o.token) headers.Authorization = `Bearer ${o.token}`
    if (o.cookie) headers.Cookie = o.cookie
    if (o.body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await app.fetch(new Request(`http://test${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), redirect: 'manual' }))
    const text = await res.text()
    let body: any = null
    try { body = JSON.parse(text) } catch {}
    return { res, status: res.status, body, text }
  }
  /** Runs the Google round trip and returns the session cookie. */
  async function signIn(as: { sub: string; email: string; name: string }) {
    next = as
    const start = await call('GET', '/auth/google?next=%23/org/x')
    expect(start.status).toBe(302)
    const loc = new URL(start.res.headers.get('location')!)
    expect(loc.host).toBe('accounts.google.com')
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256')
    const cb = await call('GET', `/auth/google/callback?code=abc&state=${loc.searchParams.get('state')}`)
    expect(cb.status).toBe(302)
    expect(cb.res.headers.get('location')).toBe('/admin#/org/x')
    const set = cb.res.headers.get('set-cookie')!
    expect(set).toContain('HttpOnly')
    return set.split(';')[0]!
  }
  return { call, signIn }
}

const ORG = { slug: 'team-a', name: 'Team A', kind: 'office', color: '#112233', visibility: 'invite' }

describe('accounts', () => {
  test('sign in, create a calendar, own it; others cannot see it', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    const me = await call('GET', '/v1/admin/me', { cookie: asha })
    expect(me.body).toMatchObject({ role: 'user', user: { email: 'a@example.com' }, orgs: [] })
    expect((await call('POST', '/v1/admin/orgs', { cookie: asha, body: ORG })).status).toBe(201)
    const mine = await call('GET', '/v1/admin/orgs', { cookie: asha })
    expect(mine.body.orgs.map((o: any) => [o.slug, o.role, o.visibility])).toEqual([['team-a', 'owner', 'invite']])

    const bikash = await signIn({ sub: 'g-2', email: 'b@example.com', name: 'Bikash' })
    expect((await call('GET', '/v1/admin/orgs', { cookie: bikash })).body.orgs).toEqual([])
    expect((await call('GET', '/v1/admin/sources/team-a/events', { cookie: bikash })).status).toBe(404)
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: bikash, body: { name: 'x' } })).status).toBe(404)
    expect((await call('GET', '/v1/admin/me', { cookie: 'thithi_session=ths_forged-session-token' })).status).toBe(401)
  })

  test('a callback state works once', async () => {
    const { call } = setup()
    const start = await call('GET', '/auth/google')
    const state = new URL(start.res.headers.get('location')!).searchParams.get('state')
    expect((await call('GET', `/auth/google/callback?code=a&state=${state}`)).status).toBe(302)
    expect((await call('GET', `/auth/google/callback?code=a&state=${state}`)).status).toBe(400)
  })

  test('the redirect after sign-in stays on the dashboard', async () => {
    const { call } = setup()
    const start = await call('GET', '/auth/google?next=https://evil.example')
    const state = new URL(start.res.headers.get('location')!).searchParams.get('state')
    const cb = await call('GET', `/auth/google/callback?code=a&state=${state}`)
    expect(cb.res.headers.get('location')).toBe('/admin#/')
  })

  test('invite-only: no join code, sync locked without a key, one-time link gives a key', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    const created = await call('POST', '/v1/admin/orgs', { cookie: asha, body: ORG })
    expect((await call('GET', `/v1/join/${created.body.joinCode}`)).status).toBe(404)

    const locked = await call('GET', '/v1/sync?c=team-a:0')
    expect(locked.body.sources[0]).toMatchObject({ source: 'team-a', gone: true, locked: true })

    const made = await call('POST', '/v1/admin/orgs/team-a/invites', { cookie: asha, body: { kind: 'follow', count: 2 } })
    expect(made.status).toBe(201)
    const token = made.body.links[0].url.split('/i/')[1]
    // Looking (a browser opening the link) does not use it up.
    expect((await call('GET', `/v1/invite/${token}`)).body.org.slug).toBe('team-a')
    expect((await call('GET', `/i/${token}`)).text).toContain('Team A')
    const joined = await call('POST', `/v1/invite/${token}`)
    expect(joined.body.key).toStartWith('thk_')
    expect((await call('POST', `/v1/invite/${token}`)).status).toBe(410)

    const open = await call('GET', '/v1/sync?c=team-a:0', { headers: { 'X-Thithi-Keys': `team-a=${joined.body.key}` } })
    expect(open.body.sources[0].locked).toBeUndefined()
    expect(open.body.sources[0].org.name).toBe('Team A')

    // Revoking followers locks the key out again.
    await call('DELETE', '/v1/admin/orgs/team-a/followers', { cookie: asha })
    const again = await call('GET', '/v1/sync?c=team-a:0', { headers: { 'X-Thithi-Keys': `team-a=${joined.body.key}` } })
    expect(again.body.sources[0].locked).toBe(true)
  })

  test('code: join gives a key that survives a switch to invite-only', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    const created = await call('POST', '/v1/admin/orgs', { cookie: asha, body: { ...ORG, visibility: 'code' } })
    const join = await call('GET', `/v1/join/${created.body.joinCode}`)
    expect(join.body.key).toStartWith('thk_')
    await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { visibility: 'invite' } })
    const s = await call('GET', '/v1/sync?c=team-a:0', { headers: { 'X-Thithi-Keys': `team-a=${join.body.key}` } })
    expect(s.body.sources[0].locked).toBeUndefined()
    expect((await call('GET', '/v1/sync?c=team-a:0')).body.sources[0].locked).toBe(true)
  })

  test('follow pages open the app; hidden calendars show only through their code or invite', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    const { joinCode } = (await call('POST', '/v1/admin/orgs', { cookie: asha, body: { ...ORG, visibility: 'code' } })).body
    expect((await call('GET', `/join/${joinCode}`)).text).toContain(`purnima://join/${joinCode}`)
    expect((await call('GET', '/follow/team-a')).status).toBe(404)
    expect((await call('GET', '/join/AAAA-AAAA')).status).toBe(404)
    await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { visibility: 'invite' } })
    expect((await call('GET', `/join/${joinCode}`)).status).toBe(404)
    expect((await call('GET', '/.well-known/assetlinks.json')).body[0].target.package_name).toBe('app.purnima.calendar')
  })

  test('team: editor link, editors edit events but cannot manage', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    await call('POST', '/v1/admin/orgs', { cookie: asha, body: ORG })
    const link = await call('POST', '/v1/admin/orgs/team-a/invites', { cookie: asha, body: { kind: 'editor' } })
    const token = link.body.links[0].url.split('/i/')[1]
    expect((await call('GET', `/i/${token}`)).res.headers.get('location')).toBe(`/admin#/accept/${token}`)
    // The editor link cannot be used to follow.
    expect((await call('POST', `/v1/invite/${token}`)).status).toBe(404)

    const bikash = await signIn({ sub: 'g-2', email: 'b@example.com', name: 'Bikash' })
    const acc = await call('POST', '/v1/admin/invites/accept', { cookie: bikash, body: { token } })
    expect(acc.body.org.role).toBe('editor')
    expect((await call('POST', '/v1/admin/sources/team-a/events', { cookie: bikash, body: { title: 'Standup', start: 'bs:2083-09-10' } })).status).toBe(201)
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: bikash, body: { visibility: 'public' } })).status).toBe(403)
    expect((await call('POST', '/v1/admin/orgs/team-a/keys', { cookie: bikash, body: { label: 'x' } })).status).toBe(403)
    expect((await call('DELETE', '/v1/admin/orgs/team-a', { cookie: bikash })).status).toBe(403)
    const members = (await call('GET', '/v1/admin/orgs/team-a/members', { cookie: asha })).body.members
    expect(members.map((m: any) => m.role)).toEqual(['owner', 'editor'])
    // The last owner cannot leave.
    const ashaId = members[0].id
    expect((await call('DELETE', `/v1/admin/orgs/team-a/members/${ashaId}`, { cookie: asha })).status).toBe(409)
  })

  test('agent keys edit events, can be revoked, cannot manage', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    await call('POST', '/v1/admin/orgs', { cookie: asha, body: ORG })
    const key = await call('POST', '/v1/admin/orgs/team-a/keys', { cookie: asha, body: { label: 'Claude' } })
    expect(key.status).toBe(201)
    const agent = key.body.token
    expect((await call('POST', '/v1/admin/sources/team-a/events', { token: agent, body: { title: 'Picnic', start: 'bs:2083-09-12' } })).status).toBe(201)
    const mcp = await call('POST', '/mcp', { token: agent, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })
    expect(mcp.body.result.tools.length).toBeGreaterThan(0)
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { token: agent, body: { visibility: 'public' } })).status).toBe(403)
    expect((await call('GET', '/v1/admin/orgs/team-a/keys', { cookie: asha })).body.keys[0].lastUsed).toBeNumber()
    await call('DELETE', `/v1/admin/orgs/team-a/keys/${key.body.id}`, { cookie: asha })
    expect((await call('POST', '/v1/admin/sources/team-a/events', { token: agent, body: { title: 'x', start: 'bs:2083-09-12' } })).status).toBe(401)
  })

  test('without Google configured, sign-in says so', async () => {
    const app = createApp({ dbPath: ':memory:', adminToken: SUPER, core: EMPTY_CORE, google: null })
    const res = await app.fetch(new Request('http://test/auth/google'))
    expect(res.status).toBe(503)
  })

  test('a public calendar waits for the operator, with a reason, before it is listed', async () => {
    const { call, signIn } = setup()
    const asha = await signIn({ sub: 'g-1', email: 'a@example.com', name: 'Asha' })
    const listed = async () => (await call('GET', '/v1/orgs')).body.orgs.map((o: any) => o.slug)

    // No reason, no request.
    expect((await call('POST', '/v1/admin/orgs', { cookie: asha, body: { ...ORG, visibility: 'public' } })).status).toBe(400)
    expect((await call('POST', '/v1/admin/orgs', { cookie: asha, body: { ...ORG, visibility: 'public', publicReason: 'short' } })).status).toBe(400)

    const reason = 'Our school publishes exam and holiday dates for parents.'
    const made = await call('POST', '/v1/admin/orgs', { cookie: asha, body: { ...ORG, visibility: 'public', publicReason: reason } })
    expect(made.status).toBe(201)
    expect(made.body.org).toMatchObject({ visibility: 'public', public: false, review: 'pending', publicReason: reason })
    expect(await listed()).toEqual([])
    expect((await call('GET', '/v1/orgs/team-a')).status).toBe(404)
    // Still followable by its join code while it waits.
    expect((await call('GET', `/v1/join/${made.body.joinCode}`)).status).toBe(200)

    // A profile edit keeps it waiting; only the operator decides.
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { name: 'Team A School' } })).body.review).toBe('pending')
    expect((await call('POST', '/v1/admin/orgs/team-a/review', { cookie: asha, body: { approve: true } })).status).toBe(403)
    const all = await call('GET', '/v1/admin/orgs', { token: SUPER })
    expect(all.body.orgs.find((o: any) => o.slug === 'team-a')).toMatchObject({ review: 'pending', publicReason: reason })
    // An unrelated operator edit does not approve it either.
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { token: SUPER, body: { about: 'Exams and holidays' } })).body.review).toBe('pending')

    // Rejected: back to code-only, with the note for the owner.
    const no = await call('POST', '/v1/admin/orgs/team-a/review', { token: SUPER, body: { approve: false, note: 'Add a website first.' } })
    expect(no.body).toMatchObject({ visibility: 'code', public: false, review: 'rejected', reviewNote: 'Add a website first.' })
    expect((await call('POST', '/v1/admin/orgs/team-a/review', { token: SUPER, body: { approve: true } })).status).toBe(409)

    // Asked again, then approved: listed.
    const again = await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { visibility: 'public', website: 'https://team-a.example.com', publicReason: reason } })
    expect(again.body).toMatchObject({ review: 'pending', public: false })
    expect((await call('POST', '/v1/admin/orgs/team-a/review', { token: SUPER, body: { approve: true } })).body).toMatchObject({ review: 'approved', public: true })
    expect(await listed()).toEqual(['team-a'])

    // Edits keep an approved listing; leaving public ends it, and coming back asks again.
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { name: 'Team A' } })).body.public).toBe(true)
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { visibility: 'code' } })).body.public).toBe(false)
    expect((await call('PATCH', '/v1/admin/orgs/team-a', { cookie: asha, body: { visibility: 'public' } })).body.review).toBe('pending')
    expect(await listed()).toEqual([])
  })
})
