import { handle, inspectUpload, requireThat } from './actions.mjs'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
export function repositoryApi(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS repos(id TEXT PRIMARY KEY, state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS media(repo TEXT,id TEXT,bytes BLOB,PRIMARY KEY(repo,id))',
  )
  async function api(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      requireThat(
        req.method === 'POST' &&
          req.headers['x-lcut'] === '1' &&
          (!req.headers.origin ||
            new URL(req.headers.origin).host === req.headers.host),
        'Same-origin requests only.',
        403,
      )
      const upload = req.headers['content-type'] === 'application/octet-stream'
      const parts = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        requireThat(
          length <= (upload ? 106 : 24) * 1024 * 1024,
          'Request too large.',
          413,
        )
        parts.push(chunk)
      }
      const bytes = Buffer.concat(parts)
      const q = upload
        ? { action: 'upload', id: req.headers['x-repo'] }
        : JSON.parse(bytes.toString())
      db.exec('BEGIN IMMEDIATE')
      let result
      try {
        result = handle(q, req.headers.authorization || '', {
          read(id) {
            const row = db.prepare('SELECT state FROM repos WHERE id=?').get(id)
            return row && JSON.parse(row.state)
          },
          save(r) {
            db.prepare(
              'INSERT INTO repos VALUES(?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
            ).run(r.id, JSON.stringify(r))
          },
          download(r, id) {
            const result = db
              .prepare('SELECT bytes FROM media WHERE repo=? AND id=?')
              .get(r.id, id)
            requireThat(result, 'Missing media.', 404)
            return result.bytes
          },
          upload(r) {
            const asset = inspectUpload(r, bytes, bytes.length)
            db.prepare('INSERT INTO media VALUES(?,?,?)').run(
              r.id,
              asset.id,
              bytes,
            )
            return asset
          },
        })
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      if (result instanceof Uint8Array) {
        res.setHeader('Content-Type', 'application/octet-stream')
        res.end(result)
      } else {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      }
    } catch (e) {
      res.statusCode = e.status || 400
      res.end(
        JSON.stringify({
          error:
            e instanceof z.ZodError
              ? 'Invalid request fields.'
              : e.message.slice(0, 300),
        }),
      )
    }
  }
  api.close = () => db.close()
  return api
}
