import { test, expect } from 'vitest'
import { initial, makeClip } from '../domain/editor'
import { diff, mergeBase, propose } from '../history/merge'
import type { Revision } from '../persistence/store'
function revision(id: string, parents: string[] = ['base']): Revision {
  const snapshot = initial('p')
  snapshot.clips.push(makeClip('clip', 'V1', 0, 90))
  return {
    id,
    parents,
    snapshot,
    author: 'human',
    batch: [],
    projectId: 'p',
    createdAt: '',
    label: id,
  }
}
function setup() {
  const base = revision('base', []),
    a = revision('a'),
    b = revision('b'),
    graph = [base, a, b]
  return {
    a,
    b,
    graph,
    x: a.snapshot.clips[0],
    y: b.snapshot.clips[0],
    merge: () => propose(graph, a, b, 'merge', []),
  }
}
test('independent fields preserved, conflicts need choices', () => {
  const { graph, a, b, x, y, merge } = setup()
  x.transform.x = 5
  y.transform.scale = 2
  expect(merge().snapshot.clips[0].transform).toMatchObject({ x: 5, scale: 2 })
  x.transform.scale = 3
  expect(merge().error).toMatch(/Choose/)
  expect(
    propose(graph, a, b, 'merge', [], {
      'clips.clip.transform.scale': 'theirs',
    }).snapshot.clips[0].transform.scale,
  ).toBe(2)
  expect(x.transform.scale).toBe(3)
  expect(propose(graph, a, b, 'pick', []).error).toMatch(/Choose/)
  x.transform.scale = 2
  expect(propose(graph, a, b, 'pick', []).error).toMatch(/No changes/)
})
test('delete/edit, timing coupling, locks and semantic collisions block', () => {
  const { a, b, x, y, merge } = setup()
  x.start = 1
  y.duration = 80
  expect(merge().conflicts[0].path).toBe('clips.clip.timing')
  a.snapshot.clips = []
  expect(merge().error).toMatch(/Choose/)
  x.start = 0
  a.snapshot.clips = [x]
  a.snapshot.tracks[0].locked = true
  expect(merge().error).toMatch(/Unlock/)
  a.snapshot.tracks[0].locked = false
  a.snapshot.clips.push(makeClip('other', 'V2', 0, 50))
  b.snapshot.clips.push(makeClip('another', 'V2', 40, 30))
  expect(merge().error).toMatch(/overlap/)
})
test('graph ancestry, criss-cross refusal and ID based comparison', () => {
  const { graph, a, b } = setup()
  expect(propose(graph, graph[0], a, 'merge', []).fast).toBe(true)
  expect(propose(graph, a, graph[0], 'merge', []).error).toMatch(/Already/)
  graph.push(revision('m', ['a', 'b']), revision('n', ['b', 'a']))
  expect(() => mergeBase(graph, 'm', 'n')).toThrow(/unique/)
  expect(mergeBase(graph, 'm', 'b')).toBe(b)
  b.snapshot.tracks.reverse()
  expect(diff(a.snapshot, b.snapshot)).toEqual([])
})
