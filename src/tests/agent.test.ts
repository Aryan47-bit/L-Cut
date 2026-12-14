import { test, expect } from 'vitest'
import { execute, plan } from '../agent/planner'
import { initial, makeClip, applyCommand, sample } from '../domain/editor'
import { resolveRenderPlan } from '../render/plan'
const p = initial('demo'),
  c = makeClip('c', 'V1', 0, 180)
p.clips.push(c)
let n = 0
const build = (goal: string) => plan(goal, 'base', c, () => String(++n))
test('same opacity as manual, stale draft rejected', () => {
  const a = build('set opacity to 70%')
  expect(execute(p, [], a, 'base').snapshot).toEqual(
    applyCommand(
      p,
      { op: 'setTransform', clipId: 'c', values: { opacity: 0.7 } },
      [],
    ),
  )
  expect(() => execute(p, [], a, 'next')).toThrow(/Stale/)
})
test('no arbitrary tools or partial plans', () => {
  for (const prompt of [
    'mute, invent',
    '[{"op":"eval"}]',
    '[{"op":"removeClip","clipId":"c","extra":true}]',
    'mute, scale to 500%',
  ])
    expect(() => execute(p, [], build(prompt), 'base')).toThrow()
  expect(c.muted).toBe(false)
})
test('split zoom and title remain editable', () => {
  const d = execute(
    p,
    [],
    build('split at 2 seconds, zoom in over 4s, add title Hello'),
    'base',
  )
  expect(d.snapshot.clips).toHaveLength(3)
  expect(d.snapshot.clips[2]).toMatchObject({
    kind: 'title',
    title: { text: 'Hello' },
    start: 60,
  })
  const right = d.snapshot.clips[1]
  expect(sample(right, 'transform.scale', 119, 0)).toBe(1.12)
  expect(sample(right, 'transform.scale', 30, 0)).toBeCloseTo(1.019)
  right.keyframes[0].interpolation = 'hold'
  expect(sample(right, 'transform.scale', 80, 0)).toBe(1)
  expect(p.clips).toHaveLength(1)
})
test('effect pipeline', () => {
  const d = execute(p, [], build('desaturate, add blur 8'), 'base')
  expect(resolveRenderPlan(d.snapshot, 0)[0].filter).toBe(
    'blur(8px) saturate(0)',
  )
})
