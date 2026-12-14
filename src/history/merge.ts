import { validate, type Project, type Asset, type Clip } from '../domain/editor.ts'
import type { Revision } from '../persistence/store'

type Row = Record<string, unknown>
export type Choices = Record<string, 'ours' | 'theirs'>
export type Change = { path: string; before: unknown; after: unknown }
export type Patch = { tracks: Project['tracks']; clips: Clip[] }
export type Mode = 'merge' | 'pick' | 'restore'
function keyed<T extends { id: string }>(items: T[]) {
  return Object.fromEntries(items.map((x) => [x.id, x]))
}
function normalize(p: Project) {
  return {
    tracks: keyed(p.tracks),
    clips: keyed(
      p.clips.map((c) => {
        const {
          trackId,
          start,
          duration,
          sourceIn,
          effects,
          keyframes,
          ...rest
        } = c
        const groups = new Map<string, Clip['keyframes']>()
        for (const k of keyframes) {
          const keys = groups.get(k.property) ?? []
          keys.push(k)
          groups.set(k.property, keys)
        }
        return {
          ...rest,
          timing: { trackId, start, duration, sourceIn },
          effects: keyed(effects),
          keyframes: Object.fromEntries(
            [...groups].map(([prop, keys]) => [
              prop,
              keys.sort((a, b) => a.frame - b.frame),
            ]),
          ),
        }
      }),
    ),
  }
}
function restore(p: Project, data: ReturnType<typeof normalize>): Project {
  return {
    ...p,
    tracks: Object.values(data.tracks),
    clips: Object.values(data.clips).map(
      ({ timing, effects, keyframes, ...c }) => ({
        ...c,
        ...timing,
        effects: Object.values(effects),
        keyframes: Object.values(keyframes).flat(),
      }),
    ),
  }
}
function object(v: unknown): v is Row {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function names(...values: Row[]) {
  return [...new Set(values.flatMap((v) => Object.keys(v)))]
}
function get(v: Row, k: string) {
  return Object.hasOwn(v, k) ? v[k] : undefined
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (object(a) && object(b))
    return names(a, b).every((k) => same(get(a, k), get(b, k)))
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((x, i) => same(x, b[i]))
  )
}
export function diff(a: Project, b: Project) {
  const rows: Change[] = []
  function walk(path: string, x: unknown, y: unknown) {
    if (same(x, y)) return
    if (object(x) && object(y))
      for (const k of names(x, y))
        walk(path ? path + '.' + k : k, get(x, k), get(y, k))
    else rows.push({ path, before: x, after: y })
  }
  walk('', normalize(a), normalize(b))
  return rows
}
export function mergeBase(all: Revision[], a: string, b: string) {
  const graph = new Map(all.map((r) => [r.id, r]))
  function ancestors(id: string) {
    const visited = new Set<string>(),
      stack = [id]
    while (stack.length) {
      const next = stack.pop()!
      if (visited.has(next)) continue
      const r = graph.get(next)
      if (!r) throw Error('Incomplete revision history')
      visited.add(next)
      stack.push(...r.parents)
    }
    return visited
  }
  const other = ancestors(b),
    common = [...ancestors(a)].filter((id) => other.has(id))
  const older = new Set(common.flatMap((id) => graph.get(id)!.parents))
  const bases = common.filter((id) => !older.has(id))
  if (bases.length !== 1)
    throw Error('No unique merge base. Resolve on a separate branch.')
  return graph.get(bases[0])!
}
export function propose(
  all: Revision[],
  ours: Revision,
  theirs: Revision,
  mode: Mode,
  assets: Asset[],
  choices: Choices = {},
) {
  if (ours.projectId !== theirs.projectId) throw Error('Project mismatch')
  if (mode === 'pick' && theirs.parents.length !== 1)
    throw Error('Pick a single-parent revision')
  const base =
    mode === 'restore'
      ? ours
      : mode === 'merge'
        ? mergeBase(all, ours.id, theirs.id)
        : all.find((r) => r.id === theirs.parents[0])
  if (!base) throw Error('Missing parent')
  const conflicts: Change[] = []
  function combine(path: string, b: unknown, o: unknown, t: unknown): unknown {
    if (same(o, t) || same(b, t)) return o
    if (same(b, o)) return t
    if (
      object(b) &&
      object(o) &&
      object(t) &&
      !/^clips\.[^.]+\.(timing|mask)$/.test(path)
    ) {
      return Object.fromEntries(
        names(o, t, b).flatMap((k) => {
          const value = combine(
            path ? path + '.' + k : k,
            get(b, k),
            get(o, k),
            get(t, k),
          )
          return value === undefined ? [] : [[k, value]]
        }),
      )
    }
    conflicts.push({ path, before: o, after: t })
    return choices[path] === 'theirs' ? t : o
  }
  const fast = mode === 'merge' && base.id === ours.id
  const data = combine(
    '',
    normalize(base.snapshot),
    normalize(ours.snapshot),
    normalize(theirs.snapshot),
  )
  const snapshot =
    fast || mode === 'restore'
      ? theirs.snapshot
      : restore(ours.snapshot, data as ReturnType<typeof normalize>)
  const changes = diff(ours.snapshot, snapshot)
  let error = ''
  if (conflicts.some((c) => !choices[c.path]))
    error = 'Choose a side for each conflict.'
  else if (mode === 'merge' && base.id === theirs.id) error = 'Already merged.'
  else if (!changes.length && mode !== 'merge') error = 'No changes to apply.'
  else
    try {
      if (!fast && mode !== 'restore') {
        for (const track of ours.snapshot.tracks.filter((t) => t.locked)) {
          const onTrack = (p: Project) =>
            p.clips.filter((c) => c.trackId === track.id)
          if (!same(keyed(onTrack(ours.snapshot)), keyed(onTrack(snapshot))))
            throw Error('Unlock ' + track.label + ' before merging edits.')
        }
      }
      validate(snapshot, assets)
    } catch (e) {
      error = 'Cannot combine. Adjust the source branch. ' + String(e)
    }
  return { snapshot, changes, conflicts, error, fast, base: base.id }
}
