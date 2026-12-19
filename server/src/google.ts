import { createHash, randomBytes } from 'node:crypto'
import type { GoogleProfile } from './accounts'
import { HttpError } from './http'

/**
 * Google sign-in: OpenID Connect authorization code flow with PKCE. The ID token comes straight
 * from Google's token endpoint over HTTPS, so checking iss, aud and exp is enough (no JWKS fetch).
 */
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const STATE_MS = 10 * 60_000
const MAX_PENDING = 5_000

export interface GoogleConfig {
  readonly clientId: string
  readonly clientSecret: string
}

/** Code to verified profile. Tests replace it; the default talks to Google. */
export type Exchange = (code: string, verifier: string, redirectUri: string, cfg: GoogleConfig) => Promise<GoogleProfile>

export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.THITHI_GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.THITHI_GOOGLE_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

export const googleExchange: Exchange = async (code, verifier, redirectUri, cfg) => {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new HttpError(502, `Google refused the sign-in (${res.status})`)
  const { id_token } = (await res.json()) as { id_token?: string }
  if (typeof id_token !== 'string') throw new HttpError(502, 'Google sent no ID token')
  const claims = JSON.parse(Buffer.from(id_token.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') throw new HttpError(502, 'ID token from the wrong issuer')
  if (claims.aud !== cfg.clientId) throw new HttpError(502, 'ID token for another app')
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) throw new HttpError(502, 'ID token expired')
  if (claims.email_verified !== true || typeof claims.email !== 'string' || typeof claims.sub !== 'string') throw new HttpError(403, 'this Google account has no verified email')
  return {
    sub: claims.sub,
    email: claims.email,
    name: typeof claims.name === 'string' ? claims.name : claims.email,
    ...(typeof claims.picture === 'string' && { picture: claims.picture }),
  }
}

/** Pending sign-ins, in memory: a restart only means pressing the button again. */
export function createGoogleFlow() {
  const pending = new Map<string, { verifier: string; next: string; until: number }>()
  return {
    start(cfg: GoogleConfig, redirectUri: string, next: string): string {
      const now = Date.now()
      if (pending.size >= MAX_PENDING) for (const [k, v] of pending) if (v.until <= now) pending.delete(k)
      if (pending.size >= MAX_PENDING) throw new HttpError(429, 'too many sign-ins in progress; try again in a minute')
      const state = randomBytes(24).toString('base64url')
      const verifier = randomBytes(48).toString('base64url')
      pending.set(state, { verifier, next, until: now + STATE_MS })
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      const url = new URL(AUTH_URL)
      url.search = new URLSearchParams({
        client_id: cfg.clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile',
        state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
      }).toString()
      return url.toString()
    },
    /** One use per state. */
    finish(state: string): { verifier: string; next: string } {
      const p = pending.get(state)
      pending.delete(state)
      if (p === undefined || p.until <= Date.now()) throw new HttpError(400, 'the sign-in took too long or was already used; try again')
      return p
    },
  }
}

/** Only same-dashboard hash routes, so the redirect after sign-in can't leave the site. */
export function safeNext(v: string | null): string {
  return v !== null && /^#\/[\w\-/.]{0,200}$/.test(v) ? v : '#/'
}
