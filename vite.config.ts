import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite'
import { repositoryApi } from './server/repository.mjs'
import { agentHandler } from './server/agent.mjs'

function attach(server: ViteDevServer | PreviewServer) {
  const api = repositoryApi(
    server.config.mode === 'test' ? ':memory:' : '.lcut/repositories.sqlite',
  )
  const env =
    server.config.mode === 'test'
      ? process.env
      : { ...process.env, ...loadEnv(server.config.mode, process.cwd(), '') }
  const agent = agentHandler(env)

  server.middlewares.use('/api/repos', api)
  server.middlewares.use('/api/agent', async (req, res) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      const url = 'http://' + (req.headers.host || '127.0.0.1') + (req.url || '/api/agent')
      const reply = await agent(
        new Request(url, {
          method: req.method,
          headers: req.headers as HeadersInit,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        }),
      )
      res.writeHead(reply.status, Object.fromEntries(reply.headers))
      res.end(Buffer.from(await reply.arrayBuffer()))
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
    }
  })
  server.httpServer?.once('close', api.close)
}

export default defineConfig({
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.lcut/**',
        '**/local-demo/**',
        '**/test-results/**',
      ],
    },
    watch: { ignored: ['**/.lcut/**', '**/local-demo/**'] },
  },
  plugins: [
    {
      name: 'l-cut-repositories',
      configureServer: attach,
      configurePreviewServer: attach,
    },
  ],
})
