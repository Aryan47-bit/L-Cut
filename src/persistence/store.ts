import { propose, type Choices, type Mode, type Patch } from '../history/merge'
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
  pushedBy?: string
  cherryPickedFrom?: string
  patch?: Patch
  id: string
  projectId: string
  parents: string[]
  snapshot: Project
  batch: Command[]
  author: string
  label: string
  createdAt: string
}
export function workspaceStore(workspace: string) {
  const db = new Dexie(workspace ? 'l-cut-' + workspace : 'l-cut') as Dexie & {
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
  return db
}
const query =
  typeof location === 'undefined'
    ? ''
    : new URLSearchParams(location.search).get('workspace') || ''
export const workspace = /^([a-f0-9-]{36}|demo)$/.test(query) ? query : ''
export const db = workspaceStore(workspace)
export async function clearWorkspace(name: string) {
  if (!name) throw Error('Refusing to clear home workspace')
  const target = workspaceStore(name)
  target.close()
  await target.delete()
}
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
    const project = await db.table('projects').toCollection().first()
    let branch = project
      ? await db.branches.get([project.id, project.currentBranch])
      : undefined
    if (project && !branch) throw Error('Missing current branch')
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
    return { rev, assets, branch, refs: await db.branches.toArray() }
  })
}
export type Session = Awaited<ReturnType<typeof load>>
export async function save(
  s: Session,
  action: Revision | 'undo' | 'redo',
  fork?: string,
): Promise<Session> {
  return db.transaction(
    'rw',
    db.revisions,
    db.branches,
    db.table('projects'),
    async () => {
      let branch = await db.branches.get([s.branch.projectId, s.branch.name])
      if (!branch || branch.head !== s.rev.id)
        throw Error('Head changed. Reload to continue.')
      if (fork !== undefined) branch = await createBranch(s, fork)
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
      return { ...s, rev, branch, refs: await db.branches.toArray() }
    },
  )
}
export function storeSource(a: Source) {
  return db.transaction('rw', db.assets, async () => {
    if ((await db.assets.filter((a) => a.kind !== 'mask').count()) >= 8)
      throw Error('Eight source limit')
    await db.assets.add(a)
  })
}
async function createBranch(s: Session, name: string) {
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(name))
    throw Error('Use 1–40 letters, digits, underscores or dashes.')
  if (
    (await db.branches.toArray()).some(
      (b) => b.name.toLowerCase() === name.toLowerCase(),
    )
  )
    throw Error('Branch name already in use')
  const branch = { ...s.branch, name, head: s.rev.id, redo: [] }
  await db.branches.add(branch)
  await db.table('projects').update(branch.projectId, { currentBranch: name })
  return branch
}
export async function checkout(
  s: Session,
  name: string,
  create = false,
): Promise<Session> {
  return db.transaction('rw', db.tables, async () => {
    const id = s.rev.projectId
    if ((await db.branches.get([id, s.branch.name]))?.head !== s.rev.id)
      throw Error('Head changed. Reload to continue.')
    if (create) await createBranch(s, name)
    else {
      if (!(await db.branches.get([id, name]))) throw Error('Missing branch')
      await db.table('projects').update(id, { currentBranch: name })
    }
    return load()
  })
}
export async function integrate(
  s: Session,
  target: string,
  mode: Mode,
  choices: Choices,
  source?: string,
): Promise<Session> {
  return db.transaction('rw', db.tables, async () => {
    const id = s.rev.projectId
    const branch = await db.branches.get([id, s.branch.name])
    if (!branch || branch.head !== s.rev.id)
      throw Error('Head changed. Reload to continue.')
    if (
      mode === 'merge' &&
      (!source ||
        source === branch.name ||
        (await db.branches.get([id, source]))?.head !== target)
    )
      throw Error('Source changed. Refresh history.')
    const incoming = await db.revisions.get(target)
    if (!incoming) throw Error('Unknown revision')
    const assets = await db.assets.toArray()
    const result = propose(
      await db.revisions.where('projectId').equals(id).toArray(),
      s.rev,
      incoming,
      mode,
      assets,
      choices,
    )
    if (result.error) throw Error(result.error)
    if (result.fast) {
      branch.head = target
      branch.redo = []
      await db.branches.put(branch)
      return {
        ...s,
        branch,
        rev: incoming,
        assets,
        refs: await db.branches.toArray(),
      }
    }
    const rev = revision(
      result.snapshot,
      mode === 'merge' ? [s.rev.id, target] : [s.rev.id],
      [],
      mode + ' ' + (source || target.slice(0, 8)),
      mode === 'merge' ? 'merge' : 'human',
    )
    if (mode === 'pick') rev.cherryPickedFrom = target
    rev.patch = { clips: result.snapshot.clips, tracks: result.snapshot.tracks }
    return save({ ...s, assets }, rev)
  })
}
