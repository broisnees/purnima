/**
 * The public MCP server as a Worker of its own (wrangler.mcp.jsonc). The main Worker is pinned next
 * to its database in Seoul; this one has no database, so it runs in the data centre nearest the
 * caller. Its route takes /mcp/public ahead of the main Worker, which still answers if this is gone.
 */
import { fetchPublicMcp, PUBLIC_MCP_PATH, warmPublicMcp } from '../src/mcp-public'

warmPublicMcp()

export default {
  fetch: (req) => (new URL(req.url).pathname === PUBLIC_MCP_PATH ? fetchPublicMcp(req) : new Response('not found', { status: 404 })),
} satisfies ExportedHandler
