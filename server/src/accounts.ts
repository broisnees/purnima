import type { Sql } from './sql'
import { randomBytes } from 'node:crypto'
import { newToken, sha256 } from './crypto'
import { HttpError } from './http'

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

export function createAccounts(db: Sql) {
  db.exec(ACCOUNTS_SCHEMA)
  const q = {
    userBySub: db.query('SELECT id, email, name, picture FROM users WHERE google_sub = ?'),
    userBySession: db.query(
      'SELECT u.id, u.email, u.name, u.picture, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?',
    ),
    role: db.query('SELECT role FROM members WHERE slug = ? AND user_id = ?'),
    orgsOf: db.query('SELECT slug, role FROM members WHERE user_id = ? ORDER BY added'),
    owned: db.query("SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND role = 'owner'"),
    members: db.query(
      'SELECT u.id, u.email, u.name, u.picture, m.role, m.added FROM members m JOIN users u ON u.id = m.user_id WHERE m.slug = ? ORDER BY m.added',
    ),
    owners: db.query("SELECT COUNT(*) AS n FROM members WHERE slug = ? AND role = 'owner'"),
    invites: db.query('SELECT id, kind, label, created, expires FROM invites WHERE slug = ? AND used IS NULL AND expires > ? ORDER BY created DESC'),
    openInvites: db.query('SELECT COUNT(*) AS n FROM invites WHERE slug = ? AND used IS NULL AND expires > ?'),
    inviteByHash: db.query('SELECT id, slug, kind, expires, used FROM invites WHERE hash = ?'),
    followKey: db.query('SELECT 1 AS ok FROM follow_keys WHERE hash = ? AND slug = ?'),
    followers: db.query('SELECT COUNT(*) AS n FROM follow_keys WHERE slug = ?'),
    apiKeys: db.query('SELECT id, label, created, last_used AS lastUsed FROM api_keys WHERE slug = ? ORDER BY created DESC'),
    apiKeyByHash: db.query('SELECT id, slug FROM api_keys WHERE hash = ?'),
  }

  return {
    /** Creates the user on first sign-in; later sign-ins refresh the name, email and picture. */
    upsertGoogleUser(p: GoogleProfile): User {
      db.query(
        `INSERT INTO users (google_sub, email, name, picture, created) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture`,
      ).run(p.sub, p.email, p.name.slice(0, 80) || p.email, p.picture ?? null, Date.now())
      return q.userBySub.get(p.sub) as User
    },

    createSession(userId: number): { token: string; maxAge: number } {
      const token = secret('ths_')
      const now = Date.now()
      db.query('DELETE FROM sessions WHERE expires <= ?').run(now)
      db.query('INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)').run(sha256(token), userId, now + SESSION_MS)
      return { token, maxAge: SESSION_MS / 1000 }
    },

    userBySession(token: string): User | null {
      const r = q.userBySession.get(sha256(token)) as (User & { expires: number }) | null
      if (r === null || r.expires <= Date.now()) return null
      return { id: r.id, email: r.email, name: r.name, picture: r.picture }
    },

    endSession(token: string): void {
      db.query('DELETE FROM sessions WHERE hash = ?').run(sha256(token))
    },

    role(slug: string, userId: number): Role | null {
      return (q.role.get(slug, userId) as { role: Role } | null)?.role ?? null
    },

    orgsOf(userId: number): { slug: string; role: Role }[] {
      return q.orgsOf.all(userId) as { slug: string; role: Role }[]
    },

    canOwnAnother(userId: number): boolean {
      return (q.owned.get(userId) as { n: number }).n < MAX_OWNED
    },

    addMember(slug: string, userId: number, role: Role): void {
      // An existing owner never drops to editor by accepting an editor link.
      db.query(
        `INSERT INTO members (slug, user_id, role, added) VALUES (?, ?, ?, ?)
         ON CONFLICT (slug, user_id) DO UPDATE SET role = CASE WHEN members.role = 'owner' THEN 'owner' ELSE excluded.role END`,
      ).run(slug, userId, role, Date.now())
    },

    members(slug: string) {
      return q.members.all(slug) as (User & { role: Role; added: number })[]
    },

    removeMember(slug: string, userId: number): void {
      const role = (q.role.get(slug, userId) as { role: Role } | null)?.role
      if (role === undefined) throw new HttpError(404, 'not a member')
      if (role === 'owner' && (q.owners.get(slug) as { n: number }).n <= 1) throw new HttpError(409, 'a calendar needs at least one owner')
      db.query('DELETE FROM members WHERE slug = ? AND user_id = ?').run(slug, userId)
    },

    setRole(slug: string, userId: number, role: Role): void {
      const cur = (q.role.get(slug, userId) as { role: Role } | null)?.role
      if (cur === undefined) throw new HttpError(404, 'not a member')
      if (cur === 'owner' && role !== 'owner' && (q.owners.get(slug) as { n: number }).n <= 1) throw new HttpError(409, 'a calendar needs at least one owner')
      db.query('UPDATE members SET role = ? WHERE slug = ? AND user_id = ?').run(role, slug, userId)
    },

    /** A one-time link. The token is returned once; only its hash is kept. */
    createInvite(slug: string, kind: InviteKind, days: number, label: string | null) {
      const now = Date.now()
      if ((q.openInvites.get(slug, now) as { n: number }).n >= MAX_OPEN_INVITES) throw new HttpError(409, `at most ${MAX_OPEN_INVITES} open links; revoke some first`)
      const token = secret('thi_')
      const expires = now + days * DAY_MS
      const r = db.query('INSERT INTO invites (hash, slug, kind, label, created, expires) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').get(sha256(token), slug, kind, label, now, expires) as { id: number }
      return { id: r.id, token, kind, label, created: now, expires }
    },

    /** Open (unused, unexpired) links. */
    invites(slug: string) {
      return q.invites.all(slug, Date.now()) as { id: number; kind: InviteKind; label: string | null; created: number; expires: number }[]
    },

    revokeInvite(slug: string, id: number): void {
      const r = db.query('DELETE FROM invites WHERE id = ? AND slug = ? AND used IS NULL').run(id, slug)
      if (r.changes === 0) throw new HttpError(404, 'no such open link')
    },

    /** Uses a link up. Throws 404 for an unknown, used or expired link, or one of the wrong kind. */
    takeInvite(token: string, kind: InviteKind): { slug: string } {
      const r = q.inviteByHash.get(sha256(token)) as { id: number; slug: string; kind: InviteKind; expires: number; used: number | null } | null
      if (r === null || r.kind !== kind) throw new HttpError(404, 'this link is not valid')
      if (r.used !== null) throw new HttpError(410, 'this link was already used')
      if (r.expires <= Date.now()) throw new HttpError(410, 'this link has expired')
      // The WHERE makes a race between two taps safe: only one UPDATE matches.
      const u = db.query('UPDATE invites SET used = ? WHERE id = ? AND used IS NULL').run(Date.now(), r.id)
      if (u.changes === 0) throw new HttpError(410, 'this link was already used')
      return { slug: r.slug }
    },

    /** Peeks without using it up, so opening the link in a browser does not burn it. */
    peekInvite(token: string): { slug: string; kind: InviteKind } | null {
      const r = q.inviteByHash.get(sha256(token)) as { slug: string; kind: InviteKind; expires: number; used: number | null } | null
      return r === null || r.used !== null || r.expires <= Date.now() ? null : { slug: r.slug, kind: r.kind }
    },

    issueFollowKey(slug: string): string {
      const key = secret('thk_')
      db.query('INSERT INTO follow_keys (hash, slug, created) VALUES (?, ?, ?)').run(sha256(key), slug, Date.now())
      return key
    },

    /** Unfollowing hands the key back, so the count drops. */
    dropFollowKey(slug: string, key: string): boolean {
      return db.query('DELETE FROM follow_keys WHERE hash = ? AND slug = ?').run(sha256(key), slug).changes > 0
    },

    followKeyValid(slug: string, key: string): boolean {
      return q.followKey.get(sha256(key), slug) !== null
    },

    followers(slug: string): number {
      return (q.followers.get(slug) as { n: number }).n
    },

    /** Everyone has to be invited again. */
    revokeFollowers(slug: string): number {
      return db.query('DELETE FROM follow_keys WHERE slug = ?').run(slug).changes
    },

    createApiKey(slug: string, label: string) {
      if (this.apiKeys(slug).length >= MAX_API_KEYS) throw new HttpError(409, `at most ${MAX_API_KEYS} agent keys; revoke one first`)
      const token = newToken()
      const r = db.query('INSERT INTO api_keys (hash, slug, label, created) VALUES (?, ?, ?, ?) RETURNING id').get(sha256(token), slug, label, Date.now()) as { id: number }
      return { id: r.id, token, label }
    },

    apiKeys(slug: string) {
      return q.apiKeys.all(slug) as { id: number; label: string; created: number; lastUsed: number | null }[]
    },

    revokeApiKey(slug: string, id: number): void {
      if (db.query('DELETE FROM api_keys WHERE id = ? AND slug = ?').run(id, slug).changes === 0) throw new HttpError(404, 'no such key')
    },

    /** The org an agent key belongs to; marks it used. */
    slugByApiKeyHash(hash: string): string | null {
      const r = q.apiKeyByHash.get(hash) as { id: number; slug: string } | null
      if (r === null) return null
      db.query('UPDATE api_keys SET last_used = ? WHERE id = ?').run(Date.now(), r.id)
      return r.slug
    },

    /** A deleted calendar takes its access with it. */
    dropOrg(slug: string): void {
      for (const t of ['members', 'invites', 'follow_keys', 'api_keys']) db.query(`DELETE FROM ${t} WHERE slug = ?`).run(slug)
    },
  }
}
