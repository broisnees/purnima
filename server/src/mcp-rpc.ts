/**
 * The MCP protocol part shared by the organisation server (mcp.ts) and the public one
 * (mcp-public.ts): Streamable HTTP with plain JSON replies and no sessions. Each brings its tools.
 *
 * It speaks two eras on one endpoint. From 2026-07-28 a client sends its version with every request
 * and needs no handshake; older clients start with `initialize`.
 */
import { CORS, HttpError } from './http'

const MODERN = '2026-07-28'
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const MAX_BATCH = 50
/** How long a client may keep the tool list before asking again. */
const LIST_TTL_MS = 3_600_000
const META = 'io.modelcontextprotocol/'
/** Longer keys are odd one-off arguments, not worth keeping. */
const MAX_KEY = 300

type Id = string | number | null
type Rpc = { id?: Id; method: string; params?: Record<string, unknown> }

export interface McpOptions<C> {
  readonly name: string
  readonly title?: string
  readonly instructions: (ctx: C) => string
  /** Whether `instructions` is the same for everyone, so a shared cache may keep it. */
  readonly shared: boolean
  readonly tools: readonly { readonly name: string }[]
  /** Runs one tool. An HttpError becomes a tool error the agent can read and correct. */
  readonly call: (ctx: C, name: string, args: Record<string, unknown>) => unknown
  /** Set for tools whose answer depends only on this key and the arguments. */
  readonly cache?: { readonly maxBytes: number; readonly key: () => string }
}

/** Finished replies as JSON text, least recently used out first, bounded by size. */
class ReplyCache {
  private readonly map = new Map<string, string>()
  private bytes = 0
  constructor(private readonly max: number) {}

  get(key: string): string | undefined {
    const v = this.map.get(key)
    if (v === undefined) return undefined
    this.map.delete(key)
    this.map.set(key, v)
    return v
  }

  set(key: string, value: string): void {
    // Two bytes per character: Devanagari text is stored that way.
    const size = (k: string, v: string) => 2 * (k.length + v.length)
    if (size(key, value) > this.max / 8) return
    this.map.set(key, value)
    this.bytes += size(key, value)
    for (const [k, v] of this.map) {
      if (this.bytes <= this.max) break
      this.map.delete(k)
      this.bytes -= size(k, v)
    }
  }
}

const response = (body: string, status = 200) =>
  new Response(body, { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
const failure = (id: unknown, code: number, message: string, data?: object) =>
  JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data && { data }) } })
const success = (id: unknown, members: string) => `{"jsonrpc":"2.0","id":${JSON.stringify(id ?? null)},"result":{${members}}}`
/** An object's JSON without its braces, so replies can be put together from cached parts. */
const members = (o: object) => JSON.stringify(o).slice(1, -1)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A mirrored header, which clients send as `=?base64?...?=` when it is not plain ASCII. */
function headerValue(v: string | null): string | null {
  const m = v === null ? null : /^=\?base64\?(.*)\?=$/.exec(v)
  if (m === null) return v
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]!), (ch) => ch.charCodeAt(0)))
  } catch {
    return null
  }
}

export function createMcpServer<C>(opts: McpOptions<C>) {
  const serverInfo = { name: opts.name, ...(opts.title && { title: opts.title }), version: '1.1.0' }
  const known = new Set(opts.tools.map((t) => t.name))
  const cache = opts.cache && new ReplyCache(opts.cache.maxBytes)
  const listed = members({ tools: opts.tools })
  const modern = members({ resultType: 'complete', _meta: { [`${META}serverInfo`]: serverInfo } })
  const hints = (shared: boolean) => members({ ttlMs: LIST_TTL_MS, cacheScope: shared ? 'public' : 'private' })

  async function callTool(ctx: C, name: string, args: Record<string, unknown>): Promise<string> {
    let key: string | undefined
    if (cache !== undefined) {
      key = `${opts.cache!.key()}|${name}|${JSON.stringify(Object.entries(args).sort(([a], [b]) => (a < b ? -1 : 1)))}`
      if (key.length > MAX_KEY) key = undefined
      const hit = key === undefined ? undefined : cache.get(key)
      if (hit !== undefined) return hit
    }
    try {
      const out = await opts.call(ctx, name, args)
      const text = members({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out })
      if (key !== undefined) cache!.set(key, text)
      return text
    } catch (e) {
      if (!(e instanceof HttpError)) throw e
      return members({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: e.message, ...e.extra }) }] })
    }
  }

  /** The parts both eras share. Null when the method does not exist. */
  async function common(ctx: C, msg: Rpc): Promise<{ ok: string; list?: true } | { code: number; error: string } | null> {
    if (msg.method === 'tools/list') return { ok: listed, list: true }
    if (msg.method !== 'tools/call') return null
    const name = String(msg.params?.name ?? '')
    if (!known.has(name)) return { code: -32602, error: `Unknown tool: ${name}` }
    const args = msg.params?.arguments ?? {}
    if (!isObject(args)) return { code: -32602, error: 'arguments must be an object' }
    return { ok: await callTool(ctx, name, args) }
  }

  async function legacy(ctx: C, body: unknown): Promise<string | null> {
    if (!isObject(body) || typeof body.method !== 'string') return failure(null, -32600, 'invalid request')
    const msg = body as Rpc
    if (msg.method.startsWith('notifications/')) return null
    if (msg.method === 'ping') return success(msg.id, '')
    if (msg.method === 'initialize') {
      const asked = String(msg.params?.protocolVersion ?? '')
      return success(msg.id, members({
        protocolVersion: LEGACY.includes(asked) ? asked : LEGACY[0],
        capabilities: { tools: {} }, serverInfo, instructions: opts.instructions(ctx),
      }))
    }
    const r = await common(ctx, msg)
    if (r === null) return failure(msg.id, -32601, `method ${msg.method} not found`)
    return 'ok' in r ? success(msg.id, r.ok) : failure(msg.id, r.code, r.error)
  }

  async function current(ctx: C, headers: Headers, msg: Rpc, meta: Record<string, unknown>): Promise<Response> {
    if (msg.method.startsWith('notifications/')) return new Response(null, { status: 202, headers: CORS })
    // Proxies route on the headers, so they have to say what the body says.
    for (const [header, value] of [
      ['MCP-Protocol-Version', MODERN], ['Mcp-Method', msg.method], ...(msg.method === 'tools/call' ? [['Mcp-Name', String(msg.params?.name ?? '')]] : []),
    ] as [string, string][]) {
      if (headerValue(headers.get(header)) !== value) return response(failure(msg.id, -32020, `Header mismatch: ${header} is missing or does not match the body`), 400)
    }
    if (!isObject(meta[`${META}clientCapabilities`])) return response(failure(msg.id, -32602, `_meta needs ${META}clientCapabilities`), 400)
    if (msg.method === 'server/discover') {
      const about = members({ supportedVersions: [MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: opts.instructions(ctx) })
      return response(success(msg.id, `${modern},${about},${hints(opts.shared)}`))
    }
    const r = await common(ctx, msg)
    if (r === null) return response(failure(msg.id, -32601, `Method not found: ${msg.method}`), 404)
    if (!('ok' in r)) return response(failure(msg.id, r.code, r.error))
    return response(success(msg.id, `${modern},${r.ok}${r.list ? `,${hints(true)}` : ''}`))
  }

  return {
    /** Answers one POST. The body is a message, or a batch from an older client. */
    async handle(ctx: C, headers: Headers, body: unknown): Promise<Response> {
      if (isObject(body) && typeof body.method === 'string') {
        const params = isObject(body.params) ? body.params : {}
        const meta = isObject(params._meta) ? params._meta : {}
        const asked = meta[`${META}protocolVersion`] ?? headers.get('mcp-protocol-version') ?? undefined
        if (asked === MODERN) {
          if (meta[`${META}protocolVersion`] !== MODERN) return response(failure(body.id, -32020, 'Header mismatch: _meta does not carry the protocol version'), 400)
          return current(ctx, headers, body as unknown as Rpc, meta)
        }
        if (asked !== undefined && !LEGACY.includes(String(asked))) {
          return response(failure(body.id, -32022, 'Unsupported protocol version', { supported: [MODERN, ...LEGACY], requested: String(asked) }), 400)
        }
      }
      if (!Array.isArray(body)) {
        const out = await legacy(ctx, body)
        return out === null ? new Response(null, { status: 202, headers: CORS }) : response(out)
      }
      if (body.length > MAX_BATCH) return response(failure(null, -32600, `at most ${MAX_BATCH} messages in a batch`))
      // One after the other, in the order the agent sent them.
      const out: string[] = []
      for (const m of body) {
        const r = await legacy(ctx, m)
        if (r !== null) out.push(r)
      }
      return out.length === 0 ? new Response(null, { status: 202, headers: CORS }) : response(`[${out.join(',')}]`)
    },
  }
}
