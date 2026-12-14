import { test, expect } from 'vitest'
import {
  initial,
  applyBatch,
  makeClip,
  sample,
  type Command,
} from '../domain/editor'
const p = initial('demo'),
  clip = makeClip('a', 'V1', 0, 180, 'src'),
  assets = [
    {
      id: 'src',
      name: 'test',
      kind: 'video' as const,
      mime: 'video/webm',
      durationFrames: 180,
      bytes: 1,
    },
  ]
const run = (...ops: Command[]) =>
  applyBatch(p, [{ op: 'insertClip', clip }, ...ops], assets).snapshot
const clipId = 'a',
  target = { clipId }
test('atomic rollback, locks, bounds, missing assets and overlap', () => {
  for (const op of [
    {
      op: 'duplicateClip',
      clipId,
      newId: 'b',
      trackId: 'V1',
      start: 0,
      audioEnabled: false,
    },
    { op: 'trimClip', clipId, newStart: 0, newSourceIn: 0, newDuration: 181 },
    { op: 'insertClip', clip: makeClip('z', 'V2', 0, 10, 'missing') },
  ] as Command[])
    expect(() => run(op)).toThrow()
  expect(() =>
    run(
      { op: 'setTrackFlags', trackId: 'V1', flags: { locked: true } },
      { op: 'removeClip', clipId },
    ),
  ).toThrow(/locked/)
  expect(p.clips).toEqual([])
})
test('split and trim preserve sampled boundaries', () => {
  const key = (frame: number): Command => ({
    op: 'setKeyframe',
    clipId,
    keyframe: {
      id: 'k' + frame,
      frame,
      property: 'transform.x',
      value: frame,
      interpolation: 'linear',
    },
  })
  const args: Command[] = [
    key(0),
    key(179),
    { op: 'splitClip', clipId, timelineFrame: 60, rightClipId: 'b' },
    {
      op: 'trimClip',
      clipId: 'b',
      newStart: 70,
      newSourceIn: 70,
      newDuration: 100,
    },
  ]
  const r = run(...args)
  expect(run(...args)).toEqual(r)
  expect(sample(r.clips[0], 'transform.x', 59, 0)).toBeCloseTo(59)
  expect(sample(r.clips[1], 'transform.x', 0, 0)).toBeCloseTo(70)
})
test('editable copies and effects', () => {
  const fx = { ...target, effectId: 'fx' }
  const r = run(
    { op: 'addTrack', id: 'top', kind: 'video', label: 'V4', order: 5 },
    {
      op: 'duplicateClip',
      clipId,
      newId: 'b',
      trackId: 'top',
      start: 0,
      audioEnabled: false,
    },
    { op: 'moveClip', clipId, targetTrackId: 'V2', start: 20 },
    { op: 'setAudio', clipId, values: { gainDb: -6 } },
    { op: 'setTransform', clipId, values: { scale: 2 } },
    { op: 'addEffect', ...fx, type: 'blur', value: 2 },
    { op: 'setEffect', ...fx, value: 3 },
    { op: 'removeEffect', ...fx },
    { op: 'removeClip', clipId: 'b' },
    { op: 'insertClip', clip: makeClip('t', 'V3', 0, 50) },
    { op: 'setTitle', clipId: 't', values: { text: 'hello' } },
  )
  expect(r.clips[0]).toMatchObject({
    gainDb: -6,
    effects: [],
    transform: { scale: 2 },
  })
  expect(clip.transform.scale).toBe(1)
})
