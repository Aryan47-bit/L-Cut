import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
import { cloudHandler } from '../server/cloud.mjs'

const store = {
  async read(path) {
    const result = await get(path, { access: 'private', useCache: false })
    if (!result) return null
    if (!result.stream || !result.blob.etag) throw Error('Missing Blob version')
    return {
      bytes: Buffer.from(await new Response(result.stream).arrayBuffer()),
      etag: result.blob.etag,
    }
  },
  async write(path, body, etag) {
    try {
      await put(path, body, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/octet-stream',
        ...(etag
          ? { allowOverwrite: true, ifMatch: etag }
          : { allowOverwrite: false }),
      })
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError)
        throw Object.assign(Error('Repository changed. Refresh and retry.'), {
          status: 409,
        })
      throw e
    }
  },
}
export default { fetch: cloudHandler(store, process.env) }
