import { z } from 'zod'
import type { Session, Revision } from '../persistence/store'
import type { Project } from '../domain/editor'

export const branchName = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/)
const pos = z.int().positive()
export const metadata = z.strictObject({
  id: z.uuid(),
  name: z.string().max(512),
  kind: z.enum(['image', 'audio', 'video', 'mask']),
  mime: z.string().max(160),
  bytes: z.int().nonnegative().max(104857600),
  thumb: z
    .string()
    .regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/)
    .max(81920)
    .optional(),
  durationFrames: pos.max(900).optional(),
  width: pos.optional(),
  height: pos.optional(),
  from: z.int().nonnegative().optional(),
  to: pos.max(900).optional(),
  completed: z.literal(true).optional(),
  source: z.uuid().optional(),
  sourceMask: z.uuid().optional(),
})
export const packet = z.strictObject({
  asset: metadata,
  blobSize: pos.max(104857600),
  frames: z.array(z.int().nonnegative().max(899)).max(360),
})
export type Packet = z.infer<typeof packet>
export function checkPacket(p: Packet, length: number) {
  const { asset: a, frames, blobSize } = p
  if (a.kind !== 'mask') {
    if (
      frames.length ||
      blobSize !== length ||
      length !== a.bytes ||
      a.source ||
      a.sourceMask ||
      (a.kind !== 'audio' && (!a.width || !a.height)) ||
      (a.kind !== 'image' && !a.durationFrames)
    )
      throw Error('Invalid media payload')
  } else {
    if (
      !a.completed ||
      !a.source ||
      !a.width ||
      !a.height ||
      a.width > 640 ||
      a.height > 360 ||
      a.from === undefined ||
      !a.to ||
      a.to <= a.from ||
      a.to - a.from > 360 ||
      new Set(frames).size !== frames.length ||
      frames.some((f) => f < a.from! || f >= a.to!) ||
      (!a.sourceMask && frames.length !== a.to - a.from) ||
      length !== blobSize + a.width * a.height * frames.length
    )
      throw Error('Invalid mask payload')
  }
}
export type Role = 'owner' | 'editor' | 'reviewer'
export type Member = { id: string; name: string; role: Role }
export type Request = {
  id: number
  source: string
  target: string
  title: string
  author: string
  status: 'open' | 'closed' | 'merged'
  comments: { by: string; text: string; at: string }[]
  approvals: string[]
  result?: string
  tip?: string
  base?: string
}
export type Repo = {
  id: string
  name: string
  projectId: string
  members: Member[]
  me: Member
  refs: { name: string; head: string }[]
  revisions: Revision[]
  assets: z.infer<typeof metadata>[]
  requests: Request[]
  protected: boolean
}
export type Link = { id: string; token: string; name: string }
export function dependencies(p: Project) {
  const ids = new Set<string>()
  for (const c of p.clips)
    if (c.kind === 'media') {
      ids.add(c.assetId)
      if (c.mask) {
        ids.add(c.mask.assetId)
        if (c.mask.correctionAssetId) ids.add(c.mask.correctionAssetId)
      }
    }
  return ids
}
export function ancestry(
  all: Revision[],
  head: string,
  known = new Set<string>(),
) {
  const byId = new Map(all.map((r) => [r.id, r])),
    result: Revision[] = []
  const todo = [head],
    visiting = new Set<string>(),
    done = new Set(known)
  while (todo.length) {
    const id = todo.at(-1)!
    if (done.has(id)) {
      todo.pop()
      continue
    }
    const r = byId.get(id)
    if (!r) throw Error('Missing revision ' + id)
    if (visiting.has(id)) {
      if (r.parents.some((parent) => !done.has(parent)))
        throw Error('Circular history')
      done.add(id)
      todo.pop()
      result.push(r)
    } else {
      visiting.add(id)
      todo.push(...r.parents)
    }
  }
  return result
}
export type Branch = Session['branch']
