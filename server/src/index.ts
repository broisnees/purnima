import { createApp } from './app'

const app = createApp({ dbPath: process.env.THITHI_DB ?? './data/thithi.db', adminToken: process.env.THITHI_ADMIN_TOKEN || undefined })
// Behind a TLS proxy every request comes from the proxy; trust its X-Forwarded-For only when told to.
const trustProxy = process.env.THITHI_TRUST_PROXY === '1'

const { createdAdminToken } = await app.start()
if (createdAdminToken !== undefined) {
  console.log(`\nSuper admin token (shown once, only its hash is stored):\n\n  ${createdAdminToken}\n`)
}

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8787),
  maxRequestBodySize: 12 << 20, // calendar photos and PDFs for AI import
  fetch(req, srv) {
    const forwarded = trustProxy ? req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() : undefined
    return app.fetch(req, forwarded || srv.requestIP(req)?.address)
  },
})
console.log(`Purnima server on http://localhost:${server.port} (dashboard: /admin)`)

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.stop()
    app.close() // checkpoints the WAL into the main file
    process.exit(0)
  })
}
