import { createServer } from 'vite'
export default async function setup() {
  const server = await createServer({
    mode: 'test',
    server: { host: '127.0.0.1', port: 5192, strictPort: true },
  })
  await server.listen()
  return () => server.close()
}
