import {
  db,
  load,
  save,
  revision,
  workspace,
  workspaceStore,
  type Session,
  type Source,
} from '../persistence/store'
import { validate } from '../domain/editor'
import {
  packet,
  checkPacket,
  dependencies,
  ancestry,
  branchName,
  type Repo,
  type Link,
} from './protocol'

export const hosted = import.meta.env.MODE === 'vercel'
const key = 'lcut.repo.'
export function connection(id = workspace): Link | undefined {
  const stored = localStorage.getItem(key + id)
  return stored ? JSON.parse(stored) : undefined
}
export function workspaces() {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(key))
    .map((k) => k.slice(key.length))
    .map((id) => ({ workspace: id, name: connection(id)!.name }))
}
export function address(id: string) {
  return location.pathname + (id ? '?workspace=' + id : '')
}
type Body = Record<string, unknown>
async function send(body: Body, link?: Link, blob?: Blob) {
  if (hosted) {
    const chunk = 3 * 1024 * 1024
    const headers = {
      'x-lcut': '1',
      'x-repo': link?.id ?? '',
      authorization: link?.token ?? '',
      'content-type': 'application/octet-stream',
    }
    async function post(payload: Blob, extra: Record<string, string> = {}) {
      if (payload.size > chunk) throw Error('Compressed request exceeds 3 MiB.')
      const res = await fetch('/api/repos', {
        method: 'POST',
        headers: { ...headers, ...extra },
        body: payload,
      })
      if (!res.ok)
        throw Error(
          (await res.json().catch(() => null))?.error ??
            'Repository service unavailable.',
        )
      return res
    }
    if (blob) {
      const transfer = crypto.randomUUID()
      for (let offset = 0; offset < blob.size; offset += chunk) {
        await post(blob.slice(offset, offset + chunk), {
          'x-lcut-upload': transfer,
          'x-part': String(offset / chunk),
          'x-size': String(blob.size),
        })
      }
      return new Response(null)
    }
    async function request(part: number) {
      const json = JSON.stringify({ ...body, part, id: link?.id ?? body.id })
      const raw = new Blob([json])
      if (raw.size > 24 * 1024 * 1024) throw Error('Request exceeds 24 MiB.')
      return post(
        await new Response(
          raw.stream().pipeThrough(new CompressionStream('gzip')),
        ).blob(),
      )
    }
    const first = await request(0)
    if (body.action === 'download') {
      const count = Number(first.headers.get('x-parts'))
      if (!Number.isInteger(count) || count < 1 || count > 36)
        throw Error('Invalid media response')
      const parts = [await first.blob()]
      for (let i = 1; i < count; i++)
        parts.push(await (await request(i)).blob())
      return new Response(new Blob(parts))
    }
    if (!first.body || first.headers.get('x-lcut-gzip') !== '1')
      throw Error('Repository API unavailable. Check the deployment.')
    return new Response(first.body.pipeThrough(new DecompressionStream('gzip')))
  }
  const res = await fetch('/api/repos', {
    method: 'POST',
    headers: {
      'x-lcut': '1',
      'x-repo': link?.id ?? '',
      authorization: link?.token ?? '',
      'content-type': blob ? 'application/octet-stream' : 'application/json',
    },
    body: blob ?? JSON.stringify({ ...body, id: link?.id ?? body.id }),
  })
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error ??
        'Repository service unavailable. Start the L Cut server.',
    )
  return res
}
export async function api<T = Repo>(
  body: Body,
  link = connection(),
): Promise<T> {
  return (await send(body, link)).json()
}
export async function create(
  name: string,
  repo: string,
  projectId: string,
  creationKey?: string,
) {
  if (connection()) throw Error('Already connected.')
  const result = await api<Link>({
    action: 'create',
    name,
    repo,
    projectId,
    creationKey,
  })
  localStorage.setItem(key + workspace, JSON.stringify(result))
  return api({ action: 'state' }, result)
}
export async function join(name: string, invite: string) {
  const [id, code] = invite.trim().split('.')
  if (!id || !code) throw Error('Paste the full invitation code.')
  if (
    connection(id) ||
    workspaces().some((w) => connection(w.workspace)?.id === id)
  )
    throw Error('Repository already connected in this browser.')
  const link: Link = await (
    await send({ action: 'join', id, name, code })
  ).json()
  localStorage.setItem(key + id, JSON.stringify(link))
  await clone(link)
}
export async function clone(link: Link) {
  const repo = await api({ action: 'state' }, link)
  const target = workspaceStore(link.id)
  try {
    await pull(repo, 'main', 'main', target, link)
  } finally {
    target.close()
  }
  location.assign(address(link.id))
}
export async function commit(s: Session, label: string, author: string) {
  const message = label.trim()
  if (!message || message.length > 240 || !author.trim())
    throw Error('Enter a commit message and author.')
  return save(
    s,
    revision(s.rev.snapshot, [s.rev.id], [], message, author.trim()),
  )
}
function required(revs: Repo['revisions']) {
  return new Set(revs.flatMap((r) => [...dependencies(r.snapshot)]))
}
async function pack(a: Source) {
  const { blob, ...asset } = a
  const rows =
    a.kind !== 'mask'
      ? []
      : a.sourceMask
        ? await db
            .table('maskCorrections')
            .where('correctionId')
            .equals(a.id)
            .toArray()
        : await db.table('maskFrames').where('maskId').equals(a.id).toArray()
  const header = packet.parse({
    asset,
    blobSize: blob.size,
    frames: rows.map((r) => r.sourceFrame),
  })
  const metadata = new TextEncoder().encode(JSON.stringify(header)),
    size = new ArrayBuffer(4)
  new DataView(size).setUint32(0, metadata.length)
  const payload = new Blob([size, metadata, blob, ...rows.map((r) => r.alpha)])
  checkPacket(header, payload.size - 4 - metadata.length)
  return payload
}
async function unpack(payload: Blob, id: string) {
  const n = new DataView(await payload.slice(0, 4).arrayBuffer()).getUint32(0)
  const { asset, frames, blobSize } = packet.parse(
    JSON.parse(await payload.slice(4, n + 4).text()),
  )
  checkPacket({ asset, frames, blobSize }, payload.size - 4 - n)
  if (asset.id !== id) throw Error('Mismatched asset')
  const start = n + 4
  const blob = payload.slice(start, start + blobSize, asset.mime)
  const size = asset.width! * asset.height!
  const data = await payload.slice(start + blobSize).arrayBuffer()
  const rows = frames.map((sourceFrame, i) => ({
    ...(asset.sourceMask ? { correctionId: id } : { maskId: id }),
    sourceFrame,
    width: asset.width,
    height: asset.height,
    alpha: new Uint8ClampedArray(data, size * i, size).slice(),
  }))
  return { source: { ...asset, blob }, rows }
}
export async function push(
  s: Session,
  repo: Repo,
  progress: (t: string) => void,
) {
  const branch = s.branch.name,
    head = s.rev.id
  const remote = repo.refs.find((b) => b.name === branch)
  const all = await db.revisions.toArray()
  if ((await db.branches.get([s.rev.projectId, branch]))?.head !== head)
    throw Error('Local head changed. Reload first.')
  if (remote && !ancestry(all, head).some((r) => r.id === remote.head))
    throw Error(
      'Pull the remote into a separate branch, then merge locally before pushing.',
    )
  const revisions = ancestry(
    all,
    head,
    new Set(repo.revisions.map((r) => r.id)),
  )
  const ids = required(revisions)
  for (const id of ids) {
    if (repo.assets.some((a) => a.id === id)) continue
    const asset = s.assets.find((a) => a.id === id)
    if (!asset) throw Error('Missing local asset ' + id)
    progress('Sharing ' + asset.name)
    await send({}, connection(), await pack(asset))
  }
  progress('Publishing ' + branch)
  return api({
    action: 'push',
    branch,
    head,
    expected: remote?.head ?? null,
    revisions,
  })
}
export async function pull(
  repo: Repo,
  remote: string,
  local: string,
  target = db,
  link = connection(),
  progress = (msg: string) => {
    void msg
  },
) {
  const ref = repo.refs.find((r) => r.name === remote)
  if (!ref || !branchName.safeParse(local).success)
    throw Error('Select a branch and a valid local name.')
  const id = repo.projectId
  const before = await target.branches.get([id, local])
  const chain = ancestry(repo.revisions, ref.head)
  if (before && !chain.some((r) => r.id === before.head))
    throw Error(
      'Local changes would be lost. Enter a fresh local name, pull, then merge in History.',
    )
  const missing: Awaited<ReturnType<typeof unpack>>[] = []
  for (const asset of required(chain)) {
    if (await target.assets.get(asset)) continue
    progress(
      'Downloading ' + (repo.assets.find((a) => a.id === asset)?.name || asset),
    )
    const res = await send({ action: 'download', asset }, link)
    missing.push(await unpack(await res.blob(), asset))
  }
  await target.transaction('rw', target.tables, async () => {
    const project = await target.table('projects').toCollection().first()
    if (project && project.id !== id)
      throw Error('Different local project. Open a clean workspace.')
    const current = await target.branches.get([id, local])
    if (current?.head !== before?.head)
      throw Error('Local branch changed while pulling.')
    if (
      !current &&
      (await target.branches.toArray()).some(
        (b) => b.name.toLowerCase() === local.toLowerCase(),
      )
    )
      throw Error('Branch name already used.')
    for (const { source, rows } of missing) {
      await target.assets.add(source)
      if (rows.length)
        await target
          .table(source.sourceMask ? 'maskCorrections' : 'maskFrames')
          .bulkAdd(rows)
    }
    const assets = await target.assets.toArray()
    for (const r of chain) {
      if (await target.revisions.get(r.id)) continue
      validate(r.snapshot, assets)
      await target.revisions.add(r)
    }
    await target.branches.put({
      projectId: id,
      name: local,
      head: ref.head,
      redo: current?.head === ref.head ? current.redo : [],
    })
    await target.table('projects').put({ id, currentBranch: local })
  })
  if (target === db) return load()
}
