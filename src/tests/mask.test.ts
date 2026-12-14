import { test, expect } from 'vitest'
import { initial, makeClip, applyCommand, type Asset } from '../domain/editor'
import { resolveRenderPlan } from '../render/plan'
import { composite } from '../agent/composite'
test('split and trim retain source mask alignment and only one audio master', () => {
  const p = initial('p'),
    c = makeClip('clip', 'V1', 0, 90, 'video')
  p.clips.push(c)
  const video: Asset = {
    id: 'video',
    kind: 'video',
    name: 'source',
    bytes: 1,
    mime: 'video/webm',
    durationFrames: 120,
  }
  const mask: Asset = {
    id: 'mask',
    kind: 'mask',
    name: 'mask',
    bytes: 1,
    mime: 'application/json',
    source: 'video',
    completed: true,
    from: 0,
    to: 90,
  }
  const assets = [video, mask],
    d = composite(c, p, [video], 'head', mask, true)
  const layers = resolveRenderPlan(d.snapshot, 30)
  expect(layers.map((l) => l.c.trackId)).toEqual(['V1', 'V2', 'V3'])
  expect(layers[2].gain).toBe(0)
  expect(layers[2].tr.scale).toEqual(layers[0].tr.scale)
  const split = applyCommand(
    d.snapshot,
    {
      op: 'splitClip',
      clipId: layers[2].c.id,
      timelineFrame: 30,
      rightClipId: 'right',
    },
    assets,
  )
  const trim = applyCommand(
    split,
    {
      op: 'trimClip',
      clipId: 'right',
      newStart: 40,
      newDuration: 50,
      newSourceIn: 40,
    },
    assets,
  )
  expect(resolveRenderPlan(trim, 42)[2]).toMatchObject({
    sourceFrame: 42,
    c: { mask: { assetId: 'mask' } },
  })
  expect(() =>
    applyCommand(
      trim,
      {
        op: 'trimClip',
        clipId: 'right',
        newStart: 40,
        newDuration: 51,
        newSourceIn: 40,
      },
      assets,
    ),
  ).toThrow(/coverage/)
  expect(() =>
    composite(c, p, [video], 'head', { ...mask, completed: false }, true),
  ).toThrow(/coverage/)
  expect(
    applyCommand(trim, { op: 'removeMask', clipId: 'right' }, assets).clips.at(
      -1,
    ),
  ).not.toHaveProperty('mask')
})
