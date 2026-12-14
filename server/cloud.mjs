import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { z } from 'zod'
import { handle, inspectUpload, requireThat } from './actions.mjs'

const chunk = 3 * 1024 * 1024
const maxState = 24 * 1024 * 1024
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}
const digest = (value) => createHash('sha256').update(value).digest()
const path = (id) => 'lcut/v1/' + id + '/state.json'
const encode = (value) => {
  const bytes = Buffer.from(JSON.stringify(value))
  requireThat(
    bytes.length <= maxState,
    'Repository metadata exceeds 24 MiB.',
    413,
  )
  const result = gzipSync(bytes)
  requireThat(
    result.length <= chunk,
    'Compressed repository metadata exceeds 3 MiB.',
    413,
  )
  return result
}

// Each request reads the latest private state, then conditionally replaces it.
// Chunk paths are immutable. Only completed assets appear in the public view.
export function cloudHandler(storage, env) {
  return async function serve(req) {
    try {
      const h = req.headers
      requireThat(
        req.method === 'POST' &&
          h.get('x-lcut') === '1' &&
          (!h.has('origin') ||
            new URL(h.get('origin')).host === new URL(req.url).host),
        'Same-origin POST required.',
        403,
      )
      requireThat(
        // Vercel supplies rotating OIDC credentials to the SDK at runtime.
        env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN,
        'Shared repositories need a private Vercel Blob store. Local editing remains available.',
        503,
      )
      const bytes = Buffer.from(await req.arrayBuffer())
      requireThat(bytes.length <= chunk, 'Transfer exceeds 3 MiB.', 413)
      const upload = h.get('x-lcut-upload')
      const q = upload
        ? { action: 'upload', id: h.get('x-repo') }
        : JSON.parse(
            gunzipSync(bytes, { maxOutputLength: maxState }).toString(),
          )
      requireThat(
        upload || q.action !== 'upload',
        'Missing upload header.',
        400,
      )
      if (q.action === 'create') {
        const key = env.LCUT_CREATE_KEY
        requireThat(
          key && key.length >= 24,
          'Configure LCUT_CREATE_KEY on this deployment (24+ characters).',
          503,
        )
        requireThat(
          timingSafeEqual(digest(key), digest(String(q.creationKey ?? ''))),
          'Invalid repository creation key.',
          403,
        )
      }
      const entry =
        q.action === 'create'
          ? null
          : await storage.read(path(z.uuid().parse(q.id)))
      const state = entry && JSON.parse(entry.bytes.toString())
      let dirty, writePart, download
      const result = handle(q, h.get('authorization') || '', {
        read: () => state,
        save: (r) => {
          dirty = r
        },
        download(r, id) {
          const list = r.media?.[id]
          const index = z.int().nonnegative().parse(q.part)
          requireThat(list?.[index], 'Missing media chunk.', 404)
          download = { file: list[index], count: list.length }
        },
        upload(r, me) {
          const index = z
            .int()
            .nonnegative()
            .parse(Number(h.get('x-part')))
          const size = z
            .int()
            .positive()
            .max(106 * 1024 * 1024)
            .parse(Number(h.get('x-size')))
          const transfer = z.uuid().parse(upload)
          requireThat(
            index * chunk < size &&
              bytes.length === Math.min(chunk, size - index * chunk),
            'Invalid media chunk size.',
            400,
          )
          r.transfers ??= {}
          if (index === 0) {
            const asset = inspectUpload(r, bytes, size)
            r.transfers[me.id] = { id: transfer, asset, size, parts: [] }
          }
          const pending = r.transfers[me.id]
          requireThat(
            pending &&
              pending.id === transfer &&
              pending.size === size &&
              pending.parts.length === index,
            'Upload interrupted. Refresh and push again.',
          )
          requireThat(
            !r.assets.some((a) => a.id === pending.asset.id),
            'Asset already shared. Refresh.',
          )
          writePart = 'lcut/v1/' + r.id + '/media/' + randomUUID()
          pending.parts.push(writePart)
          if (index * chunk + bytes.length < size) return null
          r.media ??= {}
          r.media[pending.asset.id] = pending.parts
          delete r.transfers[me.id]
          return pending.asset
        },
      })
      if (download) {
        const part = await storage.read(download.file)
        requireThat(part, 'Media unavailable.', 404)
        return new Response(part.bytes, {
          headers: {
            ...headers,
            'Content-Type': 'application/octet-stream',
            'x-parts': String(download.count),
          },
        })
      }
      const response = encode(upload ? { ok: true } : result)
      if (dirty) {
        // Enforce the read limit before making any change durable.
        encode(dirty)
        if (writePart) await storage.write(writePart, bytes)
        await storage.write(path(dirty.id), JSON.stringify(dirty), entry?.etag)
      }
      return new Response(response, {
        headers: {
          ...headers,
          'Content-Type': 'application/octet-stream',
          'x-lcut-gzip': '1',
        },
      })
    } catch (e) {
      const status =
        e.status ||
        (e instanceof z.ZodError ||
        e instanceof SyntaxError ||
        e.code === 'Z_DATA_ERROR'
          ? 400
          : 500)
      const error = e.status
        ? e.message
        : status === 400
          ? 'Invalid repository request.'
          : 'Storage operation failed. Check the private Blob store and retry.'
      return Response.json({ error }, { status, headers })
    }
  }
}
