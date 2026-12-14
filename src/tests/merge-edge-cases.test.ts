import { describe, expect, test } from 'vitest'
import { initial, makeClip, type Asset } from '../domain/editor'
import { propose } from '../history/merge'
import type { Revision } from '../persistence/store'

function makeRev(id: string, parents: string[] = ['base']): Revision {
  const snapshot = initial('p1')
  snapshot.clips.push(makeClip('clip', 'V1', 0, 120, 'vid1'))
  return {
    id,
    parents,
    snapshot,
    author: 'human',
    batch: [],
    projectId: 'p1',
    createdAt: '',
    label: id,
  }
}

const vidAsset: Asset = {
  id: 'vid1',
  kind: 'video',
  name: 'walk.webm',
  mime: 'video/webm',
  bytes: 1000,
  durationFrames: 180,
  width: 640,
  height: 360,
}

const maskAsset: Asset = {
  id: 'mask1',
  kind: 'mask',
  name: 'Selfie mask',
  mime: 'application/json',
  bytes: 1000,
  source: 'vid1',
  from: 0,
  to: 120,
  completed: true,
  width: 640,
  height: 360,
}

const corrA: Asset = {
  ...maskAsset,
  id: 'corrA',
  sourceMask: 'mask1',
}

const corrB: Asset = {
  ...maskAsset,
  id: 'corrB',
  sourceMask: 'mask1',
}

describe('Version control realistic merge & conflict scenarios', () => {
  test('detects same effect parameter conflict and resolves with ours/theirs', () => {
    const base = makeRev('base', [])
    base.snapshot.clips[0].effects.push({
      id: 'fx1',
      type: 'blur',
      value: 4,
      enabled: true,
    })
    const a = structuredClone(base)
    a.id = 'a'
    a.parents = ['base']
    a.snapshot.clips[0].effects[0].value = 10

    const b = structuredClone(base)
    b.id = 'b'
    b.parents = ['base']
    b.snapshot.clips[0].effects[0].value = 18

    const assets = [vidAsset]
    const conflict = propose([base, a, b], a, b, 'merge', assets)
    expect(conflict.error).toMatch(/Choose/)
    expect(conflict.conflicts.some((c) => c.path.includes('effects.fx1.value'))).toBe(true)

    const resolved = propose([base, a, b], a, b, 'merge', assets, {
      'clips.clip.effects.fx1.value': 'theirs',
    })
    expect(resolved.error).toBe('')
    expect(resolved.snapshot.clips[0].effects[0].value).toBe(18)
  })

  test('detects keyframe value conflict and mask correction conflict', () => {
    const base = makeRev('base', [])
    base.snapshot.clips[0].keyframes.push({
      id: 'kf1',
      property: 'transform.scale',
      frame: 0,
      value: 1,
      interpolation: 'ease',
    })
    base.snapshot.clips[0].kind === 'media' &&
      (base.snapshot.clips[0].mask = {
        assetId: 'mask1',
        mode: 'foreground',
        featherPx: 2,
        invert: false,
      })

    const a = structuredClone(base)
    a.id = 'a'
    a.parents = ['base']
    a.snapshot.clips[0].keyframes[0].value = 1.2
    if (a.snapshot.clips[0].kind === 'media' && a.snapshot.clips[0].mask) {
      a.snapshot.clips[0].mask.correctionAssetId = 'corrA'
    }

    const b = structuredClone(base)
    b.id = 'b'
    b.parents = ['base']
    b.snapshot.clips[0].keyframes[0].value = 1.5
    if (b.snapshot.clips[0].kind === 'media' && b.snapshot.clips[0].mask) {
      b.snapshot.clips[0].mask.correctionAssetId = 'corrB'
    }

    const assets = [vidAsset, maskAsset, corrA, corrB]
    const merged = propose([base, a, b], a, b, 'merge', assets)
    expect(merged.conflicts.map((c) => c.path)).toEqual(
      expect.arrayContaining([
        'clips.clip.mask',
        'clips.clip.keyframes.transform.scale',
      ]),
    )
  })

  test('auto-merges added effect on one branch with unrelated transform change on another', () => {
    const base = makeRev('base', [])
    const a = structuredClone(base)
    a.id = 'a'
    a.parents = ['base']
    a.snapshot.clips[0].transform.opacity = 0.8

    const b = structuredClone(base)
    b.id = 'b'
    b.parents = ['base']
    b.snapshot.clips[0].effects.push({
      id: 'fx-new',
      type: 'saturation',
      value: 0.5,
      enabled: true,
    })

    const merged = propose([base, a, b], a, b, 'merge', [vidAsset])
    expect(merged.error).toBe('')
    expect(merged.conflicts).toHaveLength(0)
    expect(merged.snapshot.clips[0].transform.opacity).toBe(0.8)
    expect(merged.snapshot.clips[0].effects).toHaveLength(1)
    expect(merged.snapshot.clips[0].effects[0].id).toBe('fx-new')
  })
})
