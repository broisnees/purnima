/**
 * Cloudflare entry. Static assets (dist/) answer /, /icon.svg, /admin, /admin/bs.js and /admin/icons/*;
 * every other request runs the same routes as the Bun server, with D1 as the database.
 */
import { DurableObject } from 'cloudflare:workers'
import coreJson from '../core/core.json'
import { parseCore } from '../src/core'
import { type App, createHandler } from '../src/routes'
import { d1Sql } from '../src/sql-d1'

export interface Env {
  readonly DB: D1Database
  /** Secret: the super token. Only its hash is compared. */
  readonly THITHI_ADMIN_TOKEN?: string
  readonly THITHI_PUBLIC_URL?: string
}

/**
 * Where the data lived before D1. Nothing calls it; the class stays because removing it deletes
 * that last copy.
 */
export class Thithi extends DurableObject<Env> {}

// One per running copy of the Worker. It holds no request state, so requests can share it.
let app: App | undefined

export default {
  fetch(req, env) {
    app ??= createHandler({
      db: d1Sql(env.DB),
      core: parseCore(coreJson),
      logCore: true,
      adminToken: env.THITHI_ADMIN_TOKEN || undefined,
      publicUrl: env.THITHI_PUBLIC_URL,
      // Google sign-in and AI import read process.env (nodejs_compat fills it from vars and secrets): off until their secrets are set.
    })
    return app.fetch(req, req.headers.get('cf-connecting-ip') ?? 'unknown')
  },
} satisfies ExportedHandler<Env>
