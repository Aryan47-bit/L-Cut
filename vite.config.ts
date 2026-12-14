import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite'
import { repositoryApi } from './server/repository.mjs'
function attach(server: ViteDevServer | PreviewServer) {
  const api = repositoryApi(
    server.config.mode === 'test' ? ':memory:' : '.lcut/repositories.sqlite',
  )
  server.middlewares.use('/api/repos', api)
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
