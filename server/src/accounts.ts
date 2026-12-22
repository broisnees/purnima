import { randomBytes } from 'node:crypto'
import { newToken, sha256 } from './crypto'
import { HttpError } from './http'
import { commit } from './schema'
import { all, first, type Query, query, run, type Sql } from './sql'

/**
 * People and access. A user signs in with Google and gets a session cookie. Users own or edit
 * calendars (members). One-time invite links let someone follow an invite-only calendar or join
 * its team. Following hands the app a follower key; agent keys let AI agents edit a calendar.
 * Every secret is stored as its SHA-256 only.
 */
export const ACCOUNTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  picture TEXT,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  slug TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor')),
  added INTEGER NOT NULL,
  PRIMARY KEY (slug, user_id)
);
CREATE INDEX IF NOT EXISTS members_user ON members (user_id);
CREATE TABLE IF NOT EXISTS invites (
  id INTEGER PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('follow', 'editor')),
  label TEXT,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER
);
CREATE INDEX IF NOT EXISTS invites_slug ON invites (slug);
CREATE TABLE IF NOT EXISTS follow_keys (
  hash TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS follow_keys_slug ON follow_keys (slug);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  created INTEGER NOT NULL,
  last_used INTEGER
);
CREATE INDEX IF NOT EXISTS api_keys_slug ON api_keys (slug);
CREATE TABLE IF NOT EXISTS signins (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  next TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_fails (
  who TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
`

export type Role = 'owner' | 'editor'
export type InviteKind = 'follow' | 'editor'

export interface User {
  readonly id: number
  readonly email: string
  readonly name: string
  readonly picture: string | null
}

export interface GoogleProfile {
  readonly sub: string
  readonly email: string
  readonly name: string
  readonly picture?: string
}

const SESSION_MS = 30 * 86_400_000
const DAY_MS = 86_400_000
/** How many calendars one person may own. Keeps a single account from filling the server. */
export const MAX_OWNED = 20
const MAX_OPEN_INVITES = 200
const MAX_API_KEYS = 20

const secret = (prefix: string) => prefix + randomBytes(32).toString('base64url')

export type Accounts = ReturnType<typeof createAccounts>

/** Makes someone a member; part of the batch that creates or joins a calendar. An owner never drops to editor by accepting an editor link. */
export const addMember = (slug: string, userId: number, role: Role): Query =>
  query(
    `INSERT INTO members (slug, user_id, role, added) VALUES (?, ?, ?, ?)
     ON CONFLICT (slug, user_id) DO UPDATE SET role = CASE WHEN members.role = 'owner' THEN 'owner' ELSE excluded.role END`,
    slug, userId, role, Date.now(),
  )

/** A deleted calendar takes its access with it; part of the batch that deletes it. */
export const dropAccess = (slug: string): Query[] =>
  ['members', 'invites', 'follow_keys', 'api_keys'].map((t) => query(`DELETE FROM ${t} WHERE slug = ?`, slug))

/** True while the member is not the calendar's only owner. */
const NOT_LAST_OWNER = "(role != 'owner' OR (SELECT COUNT(*) FROM members AS o WHERE o.slug = members.slug AND o.role = 'owner') > 1)"

export function createAccounts(db: Sql) {
  const role = async (slug: string, userId: number): Promise<Role | null> =>
    (await first<{ role: Role }>(db, 'SELECT role FROM members WHERE slug = ? AND user_id = ?', slug, userId))?.role ?? null

  const apiKeys = (slug: string) =>
    all<{ id: number; label: string; created: number; lastUsed: number | null }>(
      db, 'SELECT id, label, created, last_used AS lastUsed FROM api_keys WHERE slug = ? ORDER BY created DESC', slug)

  /** Nothing changed: either there is no such member, or they are the only owner. */
  async function memberError(slug: string, userId: number): Promise<never> {
    if ((await role(slug, userId)) === null) throw new HttpError(404, 'not a member')
    throw new HttpError(409, 'a calendar needs at least one owner')
  }

  /** Uses a link up and does what it is for, in one step: of two taps at once, only one gets through. */
  async function useInvite(token: string, kind: InviteKind, effect: (slug: string) => Query): Promise<string> {
    return commit(async () => {
      const r = await first<{ id: number; slug: string; kind: InviteKind; expires: number; used: number | null }>(
        db, 'SELECT id, slug, kind, expires, used FROM invites WHERE hash = ?', sha256(token))
      if (r === null || r.kind !== kind) throw new HttpError(404, 'this link is not valid')
      if (r.used !== null) throw new HttpError(410, 'this link was already used')
      if (r.expires <= Date.now()) throw new HttpError(410, 'this link has expired')
      // `created` turns NULL when someone else used it first, which rolls the batch back; the retry then says so.
      await db.batch([
        query('UPDATE invites SET created = CASE WHEN used IS NULL THEN created END, used = ? WHERE id = ?', Date.now(), r.id),
        effect(r.slug),
      ])
      return r.slug
    })
  }

  const followKey = (slug: string) => {
    const key = secret('thk_')
    return { key, insert: query('INSERT INTO follow_keys (hash, slug, created) VALUES (?, ?, ?)', sha256(key), slug, Date.now()) }
  }

  return {
    role,
    apiKeys,

    /** Creates the user on first sign-in; later sign-ins refresh the name, email and picture. */
    async upsertGoogleUser(p: GoogleProfile): Promise<User> {
      return (await first<User>(
        db,
        `INSERT INTO users (google_sub, email, name, picture, created) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture
         RETURNING id, email, name, picture`,
        p.sub, p.email, p.name.slice(0, 80) || p.email, p.picture ?? null, Date.now(),
      ))!
    },

    async createSession(userId: number): Promise<{ token: string; maxAge: number }> {
      const token = secret('ths_')
      const now = Date.now()
      await db.batch([
        query('DELETE FROM sessions WHERE expires <= ?', now),
        query('INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)', sha256(token), userId, now + SESSION_MS),
      ])
      return { token, maxAge: SESSION_MS / 1000 }
    },

    async endSession(token: string): Promise<void> {
      await run(db, 'DELETE FROM sessions WHERE hash = ?', sha256(token))
    },

    async canOwnAnother(userId: number): Promise<boolean> {
      return (await first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND role = 'owner'", userId))!.n < MAX_OWNED
    },

    members(slug: string) {
      return all<User & { role: Role; added: number }>(
        db, 'SELECT u.id, u.email, u.name, u.picture, m.role, m.added FROM members m JOIN users u ON u.id = m.user_id WHERE m.slug = ? ORDER BY m.added', slug)
    },

    async removeMember(slug: string, userId: number): Promise<void> {
      if ((await run(db, `DELETE FROM members WHERE slug = ? AND user_id = ? AND ${NOT_LAST_OWNER}`, slug, userId)) === 0) await memberError(slug, userId)
    },

    async setRole(slug: string, userId: number, to: Role): Promise<void> {
      if ((await run(db, `UPDATE members SET role = ?1 WHERE slug = ?2 AND user_id = ?3 AND (?1 = 'owner' OR ${NOT_LAST_OWNER})`, to, slug, userId)) === 0) await memberError(slug, userId)
    },

    /** One-time links, all or none. Each token is returned once; only its hash is kept. */
    async createInvites(slug: string, kind: InviteKind, days: number, label: string | null, count: number) {
      const now = Date.now()
      const open = (await first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM invites WHERE slug = ? AND used IS NULL AND expires > ?', slug, now))!.n
      if (open + count > MAX_OPEN_INVITES) throw new HttpError(409, `at most ${MAX_OPEN_INVITES} open links; revoke some first`)
      const expires = now + days * DAY_MS
      const tokens = Array.from({ length: count }, () => secret('thi_'))
      const rows = await all<{ id: number; hash: string }>(
        db,
        `INSERT INTO invites (hash, slug, kind, label, created, expires) SELECT value, ?, ?, ?, ?, ? FROM json_each(?) WHERE true RETURNING id, hash`,
        slug, kind, label, now, expires, JSON.stringify(tokens.map(sha256)),
      )
      const ids = new Map(rows.map((r) => [r.hash, r.id]))
      return tokens.map((token) => ({ id: ids.get(sha256(token))!, token, expires }))
    },

    /** Open (unused, unexpired) links. */
    invites(slug: string) {
      return all<{ id: number; kind: InviteKind; label: string | null; created: number; expires: number }>(
        db, 'SELECT id, kind, label, created, expires FROM invites WHERE slug = ? AND used IS NULL AND expires > ? ORDER BY created DESC', slug, Date.now())
    },

    async revokeInvite(slug: string, id: number): Promise<void> {
      if ((await run(db, 'DELETE FROM invites WHERE id = ? AND slug = ? AND used IS NULL', id, slug)) === 0) throw new HttpError(404, 'no such open link')
    },

    /** Joins the team through an editor link and returns its calendar. */
    acceptInvite: (token: string, userId: number) => useInvite(token, 'editor', (slug) => addMember(slug, userId, 'editor')),

    /** Follows through a follow link: its calendar and this phone's follower key. */
    async followInvite(token: string): Promise<{ slug: string; key: string }> {
      let key = ''
      const slug = await useInvite(token, 'follow', (s) => {
        const f = followKey(s)
        key = f.key
        return f.insert
      })
      return { slug, key }
    },

    /** Peeks without using it up, so opening the link in a browser does not burn it. */
    async peekInvite(token: string): Promise<{ slug: string; kind: InviteKind } | null> {
      return first(db, 'SELECT slug, kind FROM invites WHERE hash = ? AND used IS NULL AND expires > ?', sha256(token), Date.now())
    },

    async issueFollowKey(slug: string): Promise<string> {
      const f = followKey(slug)
      await db.batch([f.insert])
      return f.key
    },

    /** Unfollowing hands the key back, so the count drops. */
    async dropFollowKey(slug: string, key: string): Promise<boolean> {
      return (await run(db, 'DELETE FROM follow_keys WHERE hash = ? AND slug = ?', sha256(key), slug)) > 0
    },

    async followers(slug: string): Promise<number> {
      return (await first<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM follow_keys WHERE slug = ?', slug))!.n
    },

    /** Everyone has to be invited again. */
    revokeFollowers: (slug: string) => run(db, 'DELETE FROM follow_keys WHERE slug = ?', slug),

    async createApiKey(slug: string, label: string) {
      if ((await apiKeys(slug)).length >= MAX_API_KEYS) throw new HttpError(409, `at most ${MAX_API_KEYS} agent keys; revoke one first`)
      const token = newToken()
      const r = await first<{ id: number }>(db, 'INSERT INTO api_keys (hash, slug, label, created) VALUES (?, ?, ?, ?) RETURNING id', sha256(token), slug, label, Date.now())
      return { id: r!.id, token, label }
    },

    async revokeApiKey(slug: string, id: number): Promise<void> {
      if ((await run(db, 'DELETE FROM api_keys WHERE id = ? AND slug = ?', id, slug)) === 0) throw new HttpError(404, 'no such key')
    },

    /** The live calendar an agent key belongs to; marks the key used. */
    async slugByApiKeyHash(hash: string): Promise<string | null> {
      return (await first<{ slug: string }>(
        db,
        'UPDATE api_keys SET last_used = ? WHERE hash = ? AND EXISTS (SELECT 1 FROM orgs o WHERE o.slug = api_keys.slug AND o.deleted = 0) RETURNING slug',
        Date.now(), hash,
      ))?.slug ?? null
    },
  }
}
