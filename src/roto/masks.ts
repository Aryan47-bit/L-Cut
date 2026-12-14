import { db, uuid, type Source } from '../persistence/store'
import { waitFor } from '../media/source'
import { provider } from './provider'
import type { Clip } from '../domain/editor'
export type Mask = NonNullable<Extract<Clip, { kind: 'media' }>['mask']>
const frames = db.table('maskFrames'),
  corrections = db.table('maskCorrections')
export async function generatePersonMask(
  c: Clip,
  a: Source,
  signal: AbortSignal,
  progress: (s: string) => void,
  manual = false,
) {
  if (
    c.kind !== 'media' ||
    a.kind !== 'video' ||
    c.duration > 360 ||
    c.assetId !== a.id ||
    c.sourceIn + c.duration > a.durationFrames!
  )
    throw Error('Select up to 12 seconds of video')
  const expectedName = manual ? 'Manual ellipse' : 'MediaPipe selfie float16 v1'
  const from = c.sourceIn,
    to = from + c.duration
  const existing = (await db.assets.toArray()).find(
    (x) =>
      x.kind === 'mask' &&
      x.completed &&
      !x.sourceMask &&
      x.source === a.id &&
      x.name === expectedName &&
      (x.from ?? 0) <= from &&
      (x.to ?? 0) >= to,
  )
  if (existing) {
    const count = await frames.where('maskId').equals(existing.id).count()
    if (count >= (existing.to ?? 0) - (existing.from ?? 0)) {
      progress(
        `${expectedName} · ${c.duration} frames · ${existing.width}×${existing.height} · 0.0s (cached)`,
      )
      return existing
    }
  }
  const id = uuid(),
    video = document.createElement('video'),
    url = URL.createObjectURL(a.blob)
  const canvas = document.createElement('canvas'),
    scale = Math.min(1, 640 / a.width!, 360 / a.height!)
  canvas.width = Math.max(1, Math.round(a.width! * scale))
  canvas.height = Math.max(1, Math.round(a.height! * scale))
  const ctx = canvas.getContext('2d')!
  const started = performance.now()
  let model: Awaited<ReturnType<typeof provider>> | undefined
  try {
    if (!manual) {
      progress('Loading local model…')
      try {
        model = await provider()
      } catch (e) {
        throw Error(
          'Person segmentation model unavailable (' +
            (e instanceof Error ? e.message : String(e)) +
            '). Use Manual ellipse or run model setup.',
        )
      }
    }
    video.muted = true
    video.src = url
    await waitFor(video, 'loadeddata')
    let width = 0,
      height = 0,
      extreme = 0
    for (let f = from; f < to; f++) {
      signal.throwIfAborted()
      if (video.currentTime !== f / 30) {
        video.currentTime = f / 30
        await waitFor(video, 'seeked')
      }
      signal.throwIfAborted()
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const result = model
        ? model.segment(canvas)
        : ellipse(canvas.width, canvas.height)
      if (width && (result.width !== width || result.height !== height))
        throw Error('Mask dimensions changed')
      width = result.width
      height = result.height
      if (result.alpha.length !== width * height)
        throw Error('Invalid mask length')
      const coverage =
        result.alpha.reduce((n, x) => n + x, 0) / (width * height * 255)
      if (coverage < 0.001 || coverage > 0.999) extreme++
      signal.throwIfAborted()
      await frames.add({
        maskId: id,
        sourceFrame: f,
        alpha: result.alpha,
        mediaTime: video.currentTime,
        width,
        height,
      })
      progress(
        (manual ? 'Manual ellipse' : 'Person mask') +
          ' · ' +
          (f - from + 1) +
          ' / ' +
          c.duration,
      )
      await new Promise((r) => setTimeout(r, 0))
    }
    if ((await frames.where('maskId').equals(id).count()) !== c.duration)
      throw Error('Missing mask frames')
    signal.throwIfAborted()
    const name = manual ? 'Manual ellipse' : 'MediaPipe selfie float16 v1'
    const blob = new Blob([
      JSON.stringify({
        source: a.id,
        from,
        to,
        width,
        height,
        provider: name,
        stride: 1,
        fps: 30,
      }),
    ])
    const asset: Source = {
      id,
      source: a.id,
      from,
      to,
      completed: true,
      width,
      height,
      kind: 'mask',
      name,
      bytes: width * height * c.duration,
      blob,
      mime: 'application/json',
    }
    await db.assets.add(asset)
    progress(
      name +
        ' · ' +
        c.duration +
        ' frames · ' +
        width +
        '×' +
        height +
        ' · ' +
        ((performance.now() - started) / 1000).toFixed(1) +
        's' +
        (extreme > c.duration / 2
          ? ' · Warning: mostly empty or full masks'
          : ''),
    )
    return asset
  } catch (e) {
    await frames.where('maskId').equals(id).delete()
    throw e
  } finally {
    model?.dispose()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
function ellipse(width: number, height: number) {
  const alpha = new Uint8ClampedArray(width * height)
  for (let i = 0; i < alpha.length; i++)
    if (
      (((i % width) / width - 0.5) * 4) ** 2 +
        ((Math.floor(i / width) / height - 0.5) * 2.4) ** 2 <
      1
    )
      alpha[i] = 255
  return { width, height, alpha }
}
export async function readMask(m: Mask, f: number) {
  const override = m.correctionAssetId
    ? await corrections.get([m.correctionAssetId, f])
    : undefined
  const data = override ?? (await frames.get([m.assetId, f]))
  if (!data || data.alpha.length !== data.width * data.height)
    throw Error('Missing mask at source frame ' + f)
  return data as { width: number; height: number; alpha: Uint8ClampedArray }
}
export async function correct(m: Mask, f: number, alpha?: Uint8ClampedArray) {
  const base = await db.assets.get(m.assetId)
  if (
    !base ||
    f < base.from! ||
    f >= base.to! ||
    (alpha && alpha.length !== base.width! * base.height!)
  )
    throw Error('Invalid correction')
  const id = uuid(),
    asset = { ...base, id, name: 'Frame correction', sourceMask: m.assetId }
  await db.transaction('rw', corrections, db.assets, async () => {
    if (m.correctionAssetId) {
      const old = await corrections
        .where('correctionId')
        .equals(m.correctionAssetId)
        .toArray()
      for (const row of old)
        if (row.sourceFrame !== f)
          await corrections.add({ ...row, correctionId: id })
    }
    if (alpha)
      await corrections.add({
        correctionId: id,
        sourceFrame: f,
        alpha,
        width: base.width,
        height: base.height,
      })
    await db.assets.add(asset)
  })
  return asset
}
export function alphaCanvas(data: Awaited<ReturnType<typeof readMask>>) {
  const canvas = document.createElement('canvas')
  canvas.width = data.width
  canvas.height = data.height
  const ctx = canvas.getContext('2d')!,
    pixels = ctx.createImageData(data.width, data.height)
  data.alpha.forEach((value, i) => {
    pixels.data[i * 4 + 3] = value
    pixels.data[i * 4 + 1] = 240
  })
  ctx.putImageData(pixels, 0, 0)
  return canvas
}
