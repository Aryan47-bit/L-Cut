import Dexie, { type Table } from 'dexie'
import {
  initial,
  validate,
  type Project,
  type Command,
  type Asset,
} from '../domain/editor'
export const uuid = () => crypto.randomUUID()
export type Source = Asset & { blob: Blob; thumb?: string }
export type Revision = {
  id: string
  projectId: string
  parents: string[]
  snapshot: Project
  batch: Command[]
  author: string
  label: string
  createdAt: string
}
export const db = new Dexie('l-cut') as Dexie & {
  assets: Table<Source, string>
  revisions: Table<Revision, string>
  branches: Table<
    { projectId: string; name: string; head: string; redo: string[] },
    [string, string]
  >
}
db.version(1).stores({
  projects: 'id',
  assets: 'id',
  revisions: 'id,projectId',
  branches: '[projectId+name]',
  maskFrames: '[maskId+sourceFrame]',
  maskCorrections: '[correctionId+sourceFrame]',
  preferences: 'id',
})
export const revision = (
  snapshot: Project,
  parents: string[],
  batch: Command[],
  label: string,
  author = 'human',
): Revision => ({
  id: uuid(),
  projectId: snapshot.id,
  parents,
  snapshot,
  batch,
  label,
  author,
  createdAt: new Date().toISOString(),
})
export async function load() {
  return db.transaction('rw', db.tables, async () => {
    let branch = await db.branches.toCollection().first()
    if (!branch) {
      const root = revision(initial(uuid()), [], [], 'Empty sequence')
      branch = {
        projectId: root.projectId,
        name: 'main',
        head: root.id,
        redo: [],
      }
      await db
        .table('projects')
        .add({ id: root.projectId, currentBranch: 'main' })
      await db.revisions.add(root)
      await db.branches.add(branch)
    }
    const rev = (await db.revisions.get(branch.head))!,
      assets = await db.assets.toArray()
    validate(rev.snapshot, assets)
    return { rev, assets, branch }
  })
}
export type Session = Awaited<ReturnType<typeof load>>
export async function save(s: Session, action: Revision | 'undo' | 'redo') {
  return db.transaction('rw', db.revisions, db.branches, async () => {
    const branch = await db.branches.get([s.branch.projectId, s.branch.name])
    if (!branch || branch.head !== s.rev.id)
      throw Error('Head changed. Reload to continue.')
    let rev: Revision
    if (typeof action === 'string') {
      const next = action === 'undo' ? s.rev.parents[0] : branch.redo.pop()
      if (!next) throw Error('No ' + action)
      rev = (await db.revisions.get(next))!
      if (action === 'undo') branch.redo.push(s.rev.id)
      else if (rev.parents[0] !== branch.head) throw Error('Redo invalid')
    } else {
      rev = action
      if (rev.parents[0] !== branch.head) throw Error('Stale draft')
      await db.revisions.add(rev)
      branch.redo = []
    }
    branch.head = rev.id
    await db.branches.put(branch)
    return { ...s, rev, branch }
  })
}
export function storeSource(a: Source) {
  return db.transaction('rw', db.assets, async () => {
    if ((await db.assets.filter((a) => a.kind !== 'mask').count()) >= 8)
      throw Error('Eight source limit')
    await db.assets.add(a)
  })
}
