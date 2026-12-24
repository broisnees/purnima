/**
 * The MCP protocol part (Streamable HTTP, stateless JSON) shared by the organisation server
 * (mcp.ts) and the public one (mcp-public.ts). Each brings its own tools.
 */
import { HttpError } from './http'

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const MAX_BATCH = 50

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }

export interface McpOptions<C> {
  readonly name: string
  readonly instructions: (ctx: C) => string
  readonly tools: readonly object[]
  /** Runs one tool. An HttpError becomes a tool error the agent can read and correct. */
  readonly call: (ctx: C, name: string, args: Record<string, unknown>) => unknown
}

const failure = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

export function createMcpServer<C>(opts: McpOptions<C>) {
  async function one(ctx: C, body: unknown): Promise<object | null> {
    if (typeof body !== 'object' || body === null || typeof (body as Rpc).method !== 'string') return failure(null, -32600, 'invalid request')
    const msg = body as Rpc
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result })
    switch (msg.method) {
      case 'initialize': {
        const asked = String(msg.params?.protocolVersion ?? '')
        return reply({
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: opts.name, version: '1.0.0' },
          instructions: opts.instructions(ctx),
        })
      }
      case 'ping':
        return reply({})
      case 'tools/list':
        return reply({ tools: opts.tools })
      case 'tools/call': {
        try {
          const out = await opts.call(ctx, String(msg.params?.name ?? ''), (msg.params?.arguments ?? {}) as Record<string, unknown>)
          return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out })
        } catch (e) {
          if (!(e instanceof HttpError)) throw e
          return reply({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: e.message, ...e.extra }) }] })
        }
      }
      default:
        return msg.method.startsWith('notifications/') ? null : failure(msg.id, -32601, `method ${msg.method} not found`)
    }
  }

  return {
    /** One message or a batch; null when every message was a notification (the reply is 202). */
    async handle(ctx: C, body: unknown): Promise<object | null> {
      if (!Array.isArray(body)) return one(ctx, body)
      if (body.length > MAX_BATCH) return failure(null, -32600, `at most ${MAX_BATCH} messages in a batch`)
      // One after the other, in the order the agent sent them.
      const out: object[] = []
      for (const m of body) {
        const r = await one(ctx, m)
        if (r !== null) out.push(r)
      }
      return out.length > 0 ? out : null
    },
  }
}
