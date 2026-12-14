import {
  applyBatch,
  frames,
  makeClip,
  type Command,
  type Clip,
  type Asset,
  type Project,
} from '../domain/editor'
import { uuid } from '../persistence/store'
import { execute } from './planner'

export const flagship =
  'Isolate the person, blur and desaturate the background, add a title behind the person, and slowly zoom in.'

export interface CompositeOptions {
  titleText?: string
  blurAmount?: number
  desaturate?: number
  zoomScale?: number
  zoomSeconds?: number
}

export function composite(
  c: Clip,
  p: Project,
  assets: Asset[],
  base: string,
  mask: Asset,
  full: boolean,
  options: CompositeOptions = {},
) {
  if (c.kind !== 'media' || c.mask) throw Error('Select an unmasked video')
  const batch: Command[] = []
  let clipId = c.id
  if (full) {
    if (
      c.trackId !== 'V1' ||
      c.effects.length ||
      c.keyframes.length ||
      c.duration < 2
    )
      throw Error(
        'Use a plain V1 clip of at least two frames with V2 and V3 free',
      )
    clipId = uuid()
    const blurAmount = options.blurAmount ?? 8
    const desaturate = options.desaturate ?? 0.25
    const zoomScale = options.zoomScale ?? 1.12
    const zoomEnd = Math.min(
      frames(options.zoomSeconds ?? 4),
      c.duration - 1,
    )
    batch.push(
      {
        op: 'duplicateClip',
        clipId: c.id,
        newId: clipId,
        trackId: 'V3',
        start: c.start,
        audioEnabled: false,
      },
      {
        op: 'insertClip',
        clip: makeClip(
          uuid(),
          'V2',
          c.start,
          c.duration,
          undefined,
          options.titleText ?? 'L CUT',
        ),
      },
      {
        op: 'addEffect',
        clipId: c.id,
        effectId: uuid(),
        type: 'blur',
        value: blurAmount,
      },
      {
        op: 'addEffect',
        clipId: c.id,
        effectId: uuid(),
        type: 'saturation',
        value: desaturate,
      },
    )
    for (const id of [c.id, clipId])
      for (const frame of [0, Math.max(1, zoomEnd)])
        batch.push({
          op: 'setKeyframe',
          clipId: id,
          keyframe: {
            id: uuid(),
            frame,
            property: 'transform.scale',
            value: c.transform.scale * (frame ? zoomScale : 1),
            interpolation: 'ease',
          },
        })
  }
  batch.push({
    op: 'attachMask',
    clipId,
    maskAssetId: mask.id,
    mode: 'foreground',
    featherPx: 2,
    invert: false,
  })
  const catalog = [...assets, mask]
  applyBatch(p, batch, catalog)
  return execute(
    p,
    catalog,
    {
      schemaVersion: 1,
      goal: full ? flagship : 'Mask',
      baseRevisionId: base,
      steps: batch.map((command) => ({
        kind: 'command',
        description: command.op,
        command,
        id: uuid(),
      })),
    },
    base,
  )
}
