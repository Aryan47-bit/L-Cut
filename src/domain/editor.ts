import { z } from 'zod'
const obj = z.strictObject,
  id = z.string().regex(/^[\w-]+$/),
  flag = z.boolean(),
  frame = z.int().min(0),
  range = (a: number, b: number) => z.number().min(a).max(b)
const track = obj({
  id,
  kind: z.enum(['video', 'audio']),
  order: frame,
  label: z.string().min(1),
})
const flags = obj({ locked: flag, visible: flag, muted: flag })
const transform = obj({
  x: z.number(),
  y: z.number(),
  scale: range(0.1, 4),
  rotation: range(-360, 360),
  opacity: range(0, 1),
})
const audio = obj({ gainDb: range(-60, 12), muted: flag, audioEnabled: flag })
const title = obj({
  text: z.string().min(1).max(160),
  color: z.string().regex(/^#[\da-f]{6}$/i),
  fontSize: range(1, 720),
  x: z.number(),
  y: z.number(),
  align: z.enum(['left', 'center', 'right']),
})
const effect = obj({
  id,
  type: z.enum(['blur', 'brightness', 'contrast', 'saturation']),
  value: z.number(),
  enabled: flag,
})
const key = obj({
  id,
  property: z.string(),
  frame,
  value: z.number(),
  interpolation: z.enum(['linear', 'ease', 'hold']),
})
const mask = obj({
  assetId: id,
  mode: z.enum(['foreground', 'background']),
  featherPx: range(0, 30),
  invert: flag,
  correctionAssetId: id.optional(),
})
const common = {
  id,
  trackId: id,
  start: frame,
  duration: z.int().positive(),
  sourceIn: frame,
  transform,
  effects: z.array(effect),
  keyframes: z.array(key),
  ...audio.shape,
}
const clip = z.discriminatedUnion('kind', [
  obj({
    ...common,
    kind: z.literal('media'),
    assetId: id,
    mask: mask.optional(),
  }),
  obj({ ...common, kind: z.literal('title'), title }),
])
const project = obj({
  schemaVersion: z.literal(1),
  id,
  name: z.string().min(1),
  fps: z.literal(30),
  width: z.literal(1280),
  height: z.literal(720),
  tracks: z.array(track.extend(flags.shape)),
  clips: z.array(clip),
})
export type Project = z.infer<typeof project>
export type Clip = z.infer<typeof clip>
export interface Asset {
  id: string
  kind: 'video' | 'audio' | 'image' | 'mask'
  name: string
  mime: string
  bytes: number
  durationFrames?: number
  width?: number
  height?: number
  source?: string
  from?: number
  to?: number
  completed?: boolean
  sourceMask?: string
}
export const initial = (id: string): Project => ({
  schemaVersion: 1,
  id,
  name: 'Untitled sequence',
  fps: 30,
  width: 1280,
  height: 720,
  clips: [],
  tracks: ['V1', 'V2', 'V3', 'A1', 'A2'].map((label, order) => ({
    id: label,
    label,
    order,
    kind: order < 3 ? 'video' : 'audio',
    locked: false,
    visible: true,
    muted: false,
  })),
})
export const defaults = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
export function makeClip(
  id: string,
  trackId: string,
  start: number,
  duration: number,
  assetId?: string,
  text = 'L CUT',
): Clip {
  const base = {
    id,
    trackId,
    start,
    duration,
    sourceIn: 0,
    transform: { ...defaults },
    effects: [],
    keyframes: [],
    gainDb: 0,
    muted: false,
    audioEnabled: true,
  }
  return assetId
    ? { ...base, kind: 'media', assetId }
    : {
        ...base,
        kind: 'title',
        title: {
          text,
          fontSize: 96,
          x: 640,
          y: 360,
          align: 'center',
          color: '#ffffff',
        },
      }
}
const target = { clipId: id },
  fx = { ...target, effectId: id }
function tool<N extends string, S extends z.ZodRawShape>(name: N, args: S) {
  return obj({ op: z.literal(name), ...args })
}
export const command = z.discriminatedUnion('op', [
  tool('addTrack', track.shape),
  tool('setTrackFlags', { trackId: id, flags: flags.partial() }),
  tool('insertClip', { clip }),
  tool('moveClip', { ...target, targetTrackId: id, start: frame }),
  tool('trimClip', {
    ...target,
    newStart: frame,
    newSourceIn: frame,
    newDuration: frame,
  }),
  tool('splitClip', { ...target, timelineFrame: frame, rightClipId: id }),
  tool('removeClip', target),
  tool('duplicateClip', {
    ...target,
    newId: id,
    trackId: id,
    start: frame,
    audioEnabled: flag.default(false),
  }),
  tool('setTransform', { ...target, values: transform.partial() }),
  tool('setAudio', { ...target, values: audio.partial() }),
  tool('addEffect', { ...fx, type: effect.shape.type, value: z.number() }),
  tool('setEffect', {
    ...fx,
    value: z.number().optional(),
    enabled: flag.optional(),
  }),
  tool('removeEffect', fx),
  tool('setKeyframe', { ...target, keyframe: key }),
  tool('removeKeyframe', { ...target, property: z.string(), frame }),
  tool('setTitle', { ...target, values: title.partial() }),
  tool('attachMask', {
    ...target,
    maskAssetId: id,
    ...mask.omit({ assetId: true, correctionAssetId: true }).shape,
  }),
  tool('updateMask', {
    ...target,
    values: mask.omit({ assetId: true }).partial(),
  }),
  tool('removeMask', target),
])
export type Command = z.infer<typeof command>
export const end = (c: Clip) => c.start + c.duration
export const duration = (p: Project) => Math.max(0, ...p.clips.map(end))
export const seconds = (f: number) => f / 30
export const frames = (s: number) => Math.round(s * 30)
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
function unique(items: unknown[]) {
  check(new Set(items).size === items.length, 'Duplicate ID, order or key')
}
function find<T extends { id: string }>(list: T[], id: string) {
  const x = list.find((i) => i.id === id)
  check(x, 'Missing item ' + id)
  return x
}
function property(c: Clip, path: string) {
  if (path === 'gainDb') return audio.shape.gainDb
  const field = path.slice(10)
  if (path.startsWith('transform.') && Object.hasOwn(transform.shape, field))
    return transform.shape[field as keyof typeof defaults]
  const m = /^effects\.([\w-]+)\.value$/.exec(path)
  check(m, 'Unknown property')
  const t = find(c.effects, m[1]).type
  return t === 'blur' ? range(0, 30) : range(t === 'saturation' ? 0 : 0.25, 2)
}
export function validate(p: Project, assets: Asset[]) {
  project.parse(p)
  unique([...p.tracks, ...p.clips].map((x) => x.id))
  unique(p.tracks.map((t) => t.order))
  for (const c of p.clips) {
    const t = find(p.tracks, c.trackId)
    check(end(c) <= 900, 'Sequence limit is 30s')
    check(
      !p.clips.some(
        (o) =>
          o !== c &&
          o.trackId === c.trackId &&
          o.start < end(c) &&
          end(o) > c.start,
      ),
      'Clips overlap',
    )
    const a = c.kind === 'media' ? find(assets, c.assetId) : undefined
    check(
      a?.kind !== 'mask' && (a?.kind === 'audio') === (t.kind === 'audio'),
      'Incompatible track',
    )
    if (a && a.kind !== 'image')
      check(
        c.sourceIn + c.duration <= (a.durationFrames ?? 0),
        'Outside source range',
      )
    if (c.kind === 'media' && c.mask) {
      check(a?.kind === 'video', 'Video required')
      for (const mid of [c.mask.assetId, c.mask.correctionAssetId])
        if (mid) {
          const m = find(assets, mid)
          check(
            m.kind === 'mask' &&
              m.completed &&
              (mid === c.mask.assetId
                ? !m.sourceMask
                : m.sourceMask === c.mask.assetId) &&
              m.source === c.assetId &&
              m.from! <= c.sourceIn &&
              m.to! >= c.sourceIn + c.duration,
            'Missing mask coverage',
          )
        }
    }
    unique([...c.effects, ...c.keyframes].map((e) => e.id))
    unique(c.keyframes.map((k) => k.property + ':' + k.frame))
    for (const e of c.effects)
      property(c, 'effects.' + e.id + '.value').parse(e.value)
    for (const k of c.keyframes) {
      check(k.frame < c.duration, 'Key outside clip')
      property(c, k.property).parse(k.value)
    }
  }
  return p
}
export function sample(c: Clip, path: string, f: number, fallback: number) {
  const keys = c.keyframes
    .filter((k) => k.property === path)
    .sort((a, b) => a.frame - b.frame)
  const b = keys.find((k) => k.frame > f),
    a = keys.filter((k) => k.frame <= f).at(-1)
  if (!a) return b?.value ?? fallback
  if (!b || a.interpolation === 'hold') return a.value
  const u = (f - a.frame) / (b.frame - a.frame)
  return (
    a.value +
    (b.value - a.value) * (a.interpolation === 'ease' ? u * u * (3 - 2 * u) : u)
  )
}
function slice(c: Clip, start: number, duration: number): Clip {
  const offset = start - c.start,
    last = offset + duration - 1
  const keys = c.keyframes.filter((k) => k.frame >= offset && k.frame <= last)
  for (const path of new Set(c.keyframes.map((k) => k.property))) {
    const all = c.keyframes
      .filter((k) => k.property === path)
      .sort((a, b) => a.frame - b.frame)
    for (const f of new Set([offset, last])) {
      if (
        all.some((k) => k.frame === f) ||
        !all.some((k) => k.frame < f) ||
        !all.some((k) => k.frame > f)
      )
        continue
      const prev = all.filter((k) => k.frame < f).at(-1)!
      keys.push({
        ...prev,
        id: prev.id + '_' + f,
        frame: f,
        value: sample(c, path, f, 0),
      })
    }
    if (!keys.some((k) => k.property === path))
      keys.push({ ...all[0], frame: offset, value: sample(c, path, offset, 0) })
  }
  return {
    ...c,
    start,
    duration,
    sourceIn: c.sourceIn + offset,
    keyframes: keys.map((k) => ({ ...k, frame: k.frame - offset })),
  }
}
function reduce(p: Project, q: Command) {
  const unlocked = (id: string) =>
    check(!find(p.tracks, id).locked, 'Track locked')
  if (q.op === 'addTrack') {
    const { op, ...t } = q
    p.tracks.push({ ...t, locked: false, visible: true, muted: false })
    return
  }
  if (q.op === 'setTrackFlags') {
    Object.assign(find(p.tracks, q.trackId), q.flags)
    return
  }
  if (q.op === 'insertClip') {
    unlocked(q.clip.trackId)
    p.clips.push(q.clip)
    return
  }
  const c = find(p.clips, q.clipId)
  unlocked(c.trackId)
  switch (q.op) {
    case 'moveClip':
      unlocked(q.targetTrackId)
      c.trackId = q.targetTrackId
      c.start = q.start
      break
    case 'duplicateClip':
      unlocked(q.trackId)
      p.clips.push({
        ...structuredClone(c),
        id: q.newId,
        trackId: q.trackId,
        start: q.start,
        audioEnabled: q.audioEnabled,
      })
      break
    case 'trimClip':
      check(
        q.newSourceIn - c.sourceIn === q.newStart - c.start,
        'Invalid source offset',
      )
      Object.assign(c, slice(c, q.newStart, q.newDuration))
      break
    case 'splitClip': {
      const f = q.timelineFrame
      check(f > c.start && f < end(c), 'Split inside clip')
      p.clips.push({
        ...structuredClone(slice(c, f, end(c) - f)),
        id: q.rightClipId,
      })
      Object.assign(c, slice(c, c.start, f - c.start))
      break
    }
    case 'removeClip':
      p.clips.splice(p.clips.indexOf(c), 1)
      break
    case 'setTransform':
      Object.assign(c.transform, q.values)
      break
    case 'setAudio':
      Object.assign(c, q.values)
      break
    case 'setTitle':
      check(c.kind === 'title', 'Select title')
      Object.assign(c.title, q.values)
      break
    case 'addEffect':
      c.effects.push({
        id: q.effectId,
        type: q.type,
        value: q.value,
        enabled: true,
      })
      break
    case 'setEffect': {
      const e = find(c.effects, q.effectId)
      e.value = q.value ?? e.value
      e.enabled = q.enabled ?? e.enabled
      break
    }
    case 'removeEffect':
      c.effects.splice(c.effects.indexOf(find(c.effects, q.effectId)), 1)
      c.keyframes = c.keyframes.filter(
        (k) => k.property !== 'effects.' + q.effectId + '.value',
      )
      break
    case 'setKeyframe':
    case 'removeKeyframe': {
      const k = q.op === 'setKeyframe' ? q.keyframe : q
      property(c, k.property)
      c.keyframes = c.keyframes.filter(
        (x) => x.frame !== k.frame || x.property !== k.property,
      )
      if (q.op === 'setKeyframe') c.keyframes.push(q.keyframe)
      break
    }
    case 'attachMask':
      check(c.kind === 'media', 'Select video')
      c.mask = {
        assetId: q.maskAssetId,
        mode: q.mode,
        invert: q.invert,
        featherPx: q.featherPx,
      }
      break
    case 'updateMask':
      check(c.kind === 'media' && c.mask, 'No mask')
      Object.assign(c.mask, q.values)
      break
    case 'removeMask':
      check(c.kind === 'media' && c.mask, 'No mask')
      delete c.mask
  }
}
export function applyBatch(state: Project, batch: Command[], assets: Asset[]) {
  const snapshot = structuredClone(state)
  batch.forEach((raw, commandIndex) => {
    try {
      reduce(snapshot, command.parse(raw))
      validate(snapshot, assets)
    } catch (e) {
      throw Object.assign(
        new Error(e instanceof Error ? e.message : String(e)),
        { code: 'INVALID_EDIT', commandIndex },
      )
    }
  })
  const changedPaths = (['tracks', 'clips'] as const).flatMap((k) =>
    [...new Set([...state[k], ...snapshot[k]].map((x) => x.id))]
      .filter(
        (id) =>
          JSON.stringify(state[k].find((x) => x.id === id)) !==
          JSON.stringify(snapshot[k].find((x) => x.id === id)),
      )
      .map((id) => k + '.' + id),
  )
  return { snapshot, changedPaths }
}
export const applyCommand = (p: Project, q: Command, a: Asset[]) =>
  applyBatch(p, [q], a).snapshot
