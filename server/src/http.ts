export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message)
  }
}

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-None-Match, X-Thithi-Key, X-Thithi-Keys, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name',
  'Access-Control-Expose-Headers': 'ETag',
  'Access-Control-Max-Age': '86400',
}

/** Headers for the dashboard page, from Bun or from Cloudflare static assets (scripts/build-assets.ts). */
/** Static policy pages served at /<name> from <name>.html. */
export const LEGAL_PAGES = ['privacy', 'terms', 'security'] as const

/** Cache policy and type of the web calendar's files and the fonts, from Bun or Cloudflare static assets. */
export const WEB_FILE_HEADERS: Record<string, { type: string; cache: string }> = {
  // Chunk names carry a content hash.
  js: { type: 'text/javascript; charset=utf-8', cache: 'public, max-age=31536000, immutable' },
  png: { type: 'image/png', cache: 'public, max-age=86400' },
  webmanifest: { type: 'application/manifest+json', cache: 'no-cache' },
  woff2: { type: 'font/woff2', cache: 'public, max-age=2592000' },
  css: { type: 'text/css; charset=utf-8', cache: 'public, max-age=86400' },
  txt: { type: 'text/plain; charset=utf-8', cache: 'public, max-age=86400' },
}

export const ADMIN_PAGE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://*.googleusercontent.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
}


export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  })
}

export function errorResponse(e: HttpError): Response {
  return json({ error: e.message, ...e.extra }, e.status)
}

export async function readBody(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > max) throw new HttpError(413, `body is larger than ${max} bytes`)
  const buf = new Uint8Array(await req.arrayBuffer())
  if (buf.length > max) throw new HttpError(413, `body is larger than ${max} bytes`)
  return buf
}

export async function readJson(req: Request, max: number, anyShape = false): Promise<Record<string, unknown>> {
  const buf = await readBody(req, max)
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(buf))
  } catch {
    throw new HttpError(400, 'body is not valid JSON')
  }
  if (anyShape) return body as Record<string, unknown>
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpError(400, 'body must be a JSON object')
  return body as Record<string, unknown>
}
