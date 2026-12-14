import { gzipSync } from 'node:zlib'
// Exercise the production browser bundle and the same API handler as Vercel.
// Only the private Blob service is substituted. Nothing is published.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { cloudHandler } from '../server/cloud.mjs'
import runtime from '../api/repos.js'

const data = new Map(),
  key = randomUUID()
let uploaded = 0,
  downloaded = 0,
  conflict = false
const storage = {
  async read(path) {
    return data.get(path)
  },
  async write(path, value, etag) {
    if (conflict || etag !== data.get(path)?.etag)
      throw Object.assign(Error('Refresh and retry.'), { status: 409 })
    data.set(path, { bytes: Buffer.from(value), etag: randomUUID() })
  },
}
const handler = cloudHandler(storage, {
  BLOB_STORE_ID: 'store_test',
  LCUT_CREATE_KEY: key,
})
assert.equal(typeof runtime.fetch, 'function')
for (const [env, expected] of [
  [{}, 503],
  [{ BLOB_READ_WRITE_TOKEN: 'legacy' }, 404],
  [{ BLOB_STORE_ID: 'store_test' }, 404],
]) {
  const response = await cloudHandler(storage, env)(
    new Request('https://test.invalid/api/repos', {
      method: 'POST',
      headers: { 'x-lcut': '1' },
      body: gzipSync(JSON.stringify({ action: 'state', id: randomUUID() })),
    }),
  )
  assert.equal(response.status, expected)
}
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 5196, strictPort: true, open: false },
  plugins: [
    {
      name: 'cloud-check',
      configurePreviewServer(s) {
        s.middlewares.use('/api/repos', async (req, res) => {
          try {
            const chunks = []
            for await (const buf of req) chunks.push(buf)
            const body = Buffer.concat(chunks)
            assert.ok(body.length <= 3 * 1024 * 1024)
            if (req.headers['x-lcut-upload']) uploaded++
            const reply = await handler(
              new Request('http://' + req.headers.host + '/api/repos', {
                method: 'POST',
                headers: req.headers,
                body,
              }),
            )
            if (reply.headers.has('x-parts')) downloaded++
            const result = Buffer.from(await reply.arrayBuffer())
            assert.ok(result.length <= 3 * 1024 * 1024)
            res.writeHead(reply.status, Object.fromEntries(reply.headers))
            res.end(result)
          } catch (e) {
            console.error(e)
            res.writeHead(500)
            res.end()
          }
        })
      },
    },
  ],
})
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const url = 'http://127.0.0.1:5196'
  const open = async () => {
    const p = await browser.newPage()
    p.setDefaultTimeout(10000)
    await p.goto(url)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    const field = (name) => p.getByLabel(name, { exact: true })
    return { p, field, click }
  }
  const owner = await open()
  await owner.p.getByText('Capabilities', { exact: true }).click()
  await owner.click('Check model')
  await owner.p.getByText(/Ready · selfie/).waitFor()
  const png = await owner.p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 32
    c.getContext('2d').fillRect(0, 0, 32, 32)
    return c.toDataURL().split(',')[1]
  })
  const file = Buffer.concat([
    Buffer.from(png, 'base64'),
    Buffer.alloc(7 * 1024 * 1024, 37),
  ])
  await owner.p
    .locator('input[type=file]')
    .setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer: file })
  await owner.click('Add to timeline')
  await owner.p.locator('.clip').waitFor()
  await owner.click('Repository')
  await owner.click('Connect')
  await owner.field('Display name').fill('Owner')
  await owner.field('Repository name').fill('Cloud test')
  await owner.field('Creation key').fill('wrong')
  await owner.click('Create repository')
  await owner.p.getByText('Invalid repository creation key.').waitFor()
  await owner.field('Creation key').fill(key)
  await owner.click('Create repository')
  await owner.click('Push main')
  await owner.p.getByText('Pushed main', { exact: true }).waitFor()
  assert.equal(uploaded, 3)
  await owner.click('People')
  conflict = true
  await owner.click('Generate invitation')
  await owner.p.getByText('Refresh and retry.').waitFor()
  conflict = false
  await owner.click('Generate invitation')
  const invite = await owner.field('One-time code').inputValue()
  const guest = await open()
  await guest.click('Repository')
  await guest.click('Connect')
  await guest.field('Display name').fill('Editor')
  await guest.field('Invitation code').fill(invite)
  await guest.click('Join & clone')
  await guest.p.locator('.clip').waitFor()
  assert.equal(downloaded, 3)
  const copy = await guest.p.evaluate(async () => {
    const req = indexedDB.open(
      'l-cut-' + new URLSearchParams(location.search).get('workspace'),
    )
    await new Promise((resolve) => (req.onsuccess = resolve))
    const rows = req.result.transaction('assets').objectStore('assets').getAll()
    await new Promise((resolve) => (rows.onsuccess = resolve))
    return Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          await rows.result[0].blob.arrayBuffer(),
        ),
      ),
    )
  })
  const { createHash } = await import('node:crypto')
  assert.deepEqual(copy, Array.from(createHash('sha256').update(file).digest()))
  console.log(
    'PASS: built editor, local model, creation key, write conflict, invitation and exact 7 MiB+ media clone in three parts',
  )
} finally {
  await browser?.close()
  await server.close()
}
