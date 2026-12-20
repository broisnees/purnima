/**
 * Cloudflare entry. Static assets (dist/) answer /, /icon.svg, /admin, /admin/bs.js and /admin/icons/*; every
 * other request goes to one Durable Object, which runs the same routes as the Bun server on its
 * own SQLite.
 */
import { DurableObject } from 'cloudflare:workers'
import coreJson from '../core/core.json'
import { parseCore } from '../src/core'
import { type App, createHandler } from '../src/routes'
import { initSchema } from '../src/schema'
import { doSql } from '../src/sql-do'

export interface Env {
  readonly THITHI: DurableObjectNamespace<Thithi>
  /** Secret: the super token. Only its hash is compared. */
  readonly THITHI_ADMIN_TOKEN?: string
  readonly THITHI_PUBLIC_URL?: string
}

export class Thithi extends DurableObject<Env> {
  private app!: App

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Schema and core.json sync once per start, before any request is let in.
    void ctx.blockConcurrencyWhile(async () => {
      const db = doSql(ctx.storage)
      initSchema(db)
      this.app = createHandler({
        db,
        core: parseCore(coreJson),
        logCore: true,
        adminToken: env.THITHI_ADMIN_TOKEN || undefined,
        publicUrl: env.THITHI_PUBLIC_URL,
        // Google sign-in and AI import read process.env (nodejs_compat fills it from vars and secrets): off until their secrets are set.
      })
    })
  }

  override fetch(req: Request): Promise<Response> {
    // Set by Cloudflare's edge on the incoming request; the Worker forwards it unchanged.
    return this.app.fetch(req, req.headers.get('cf-connecting-ip') ?? 'unknown')
  }
}

export default {
  fetch(req, env) {
    return env.THITHI.getByName('main').fetch(req)
  },
} satisfies ExportedHandler<Env>
