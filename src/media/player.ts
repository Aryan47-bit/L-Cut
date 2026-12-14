import { MaskLayer } from '../render/mask'
import { readMask } from '../roto/masks'
import { duration, seconds, type Project } from '../domain/editor'
import { resolveRenderPlan } from '../render/plan'
import type { Source } from '../persistence/store'
import { waitFor } from './source'
import { capture, type CaptureOptions } from '../export/capture'

export interface ExportSettings extends CaptureOptions {
  resolution?: '720p' | '1080p'
}

type Decoder = {
  el: HTMLVideoElement | HTMLImageElement
  gain?: GainNode
  url: string
  ready: Promise<void>
}

export class Player {
  masks = new MaskLayer()
  audio = new AudioContext()
  bus = this.audio.createGain()
  pool = new Map<string, Decoder>()
  generation = 0
  running = false
  corrections = 0

  constructor(public canvas: HTMLCanvasElement) {
    this.bus.connect(this.audio.destination)
  }

  get(id: string, a: Source) {
    let d = this.pool.get(id)
    if (d) return d
    const url = URL.createObjectURL(a.blob)
    if (a.kind === 'image') {
      const el = new Image()
      el.src = url
      d = { el, url, ready: el.decode() }
    } else {
      const el = document.createElement('video')
      el.preload = 'auto'
      el.playsInline = true
      el.src = url
      const gain = this.audio.createGain()
      this.audio.createMediaElementSource(el).connect(gain).connect(this.bus)
      d = { el, url, gain, ready: waitFor(el, 'loadeddata') }
    }
    this.pool.set(id, d)
    return d
  }

  stop() {
    this.running = false
    this.generation++
    for (const { el } of this.pool.values())
      if (el instanceof HTMLVideoElement) el.pause()
  }

  dispose() {
    this.stop()
    for (const d of this.pool.values()) this.release(d)
    this.pool.clear()
    void this.audio.close()
  }

  release(d: Decoder) {
    d.gain?.disconnect()
    d.el.removeAttribute('src')
    URL.revokeObjectURL(d.url)
  }

  async draw(p: Project, assets: Source[], f: number, play = false) {
    const g = ++this.generation,
      plan = resolveRenderPlan(p, f)
    for (const [id, d] of this.pool)
      if (!plan.some((l) => l.c.id === id) && d.el instanceof HTMLVideoElement)
        d.el.pause()
    await Promise.all(
      plan.map(async ({ c, gain, sourceFrame }) => {
        if (c.kind === 'title') return
        const asset = assets.find((a) => a.id === c.assetId)
        if (!asset) throw Error('Missing media asset ' + c.assetId)
        const d = this.get(c.id, asset)
        await d.ready
        const el = d.el
        if (g !== this.generation || !(el instanceof HTMLVideoElement)) return
        d.gain!.gain.value = gain
        const time = seconds(sourceFrame)
        if (
          Math.abs(el.currentTime - time) >
          (play && !el.paused ? 2 / 30 : 0.0001)
        ) {
          if (play && !el.paused) this.corrections++
          el.currentTime = time
          await waitFor(el, 'seeked')
        } else if (el.seeking) await waitFor(el, 'seeked')
        if (play && g === this.generation && el.paused) await el.play()
      }),
    )
    if (g !== this.generation) return
    const mattes = new Map<string, HTMLCanvasElement>()
    for (const { c, sourceFrame } of plan)
      if (c.kind === 'media' && c.mask)
        mattes.set(c.id, await this.masks.get(c.mask, sourceFrame))
    if (g !== this.generation) return
    const ctx = this.canvas.getContext('2d')!
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, 1280, 720)
    for (const { c, tr, visible, filter } of plan) {
      if (!visible) continue
      ctx.save()
      ctx.filter = filter
      ctx.translate(640 + tr.x, 360 + tr.y)
      ctx.rotate((tr.rotation * Math.PI) / 180)
      ctx.scale(tr.scale, tr.scale)
      ctx.globalAlpha = tr.opacity
      if (c.kind === 'title') {
        const t = c.title
        ctx.font = 'bold ' + t.fontSize + 'px system-ui'
        ctx.textAlign = t.align
        ctx.textBaseline = 'middle'
        ctx.fillStyle = t.color
        ctx.fillText(t.text, t.x - 640, t.y - 360)
      } else {
        const a = assets.find((a) => a.id === c.assetId)
        if (!a) throw Error('Missing media asset ' + c.assetId)
        const w = a.width!,
          h = a.height!,
          s = Math.min(1280 / w, 720 / h)
        if (c.mask) {
          ctx.filter = 'none'
          ctx.drawImage(
            this.masks.paint(
              this.pool.get(c.id)!.el,
              mattes.get(c.id)!,
              c.mask,
              w * s,
              h * s,
              filter,
            ),
            -640,
            -360,
          )
        } else
          ctx.drawImage(
            this.pool.get(c.id)!.el,
            (-w * s) / 2,
            (-h * s) / 2,
            w * s,
            h * s,
          )
      }
      ctx.restore()
    }
  }

  async run(
    p: Project,
    assets: Source[],
    start: number,
    record: boolean,
    tick: (f: number) => void,
    exportSettings: ExportSettings = {},
  ) {
    this.stop()
    this.running = true
    this.corrections = 0
    let finish: ReturnType<typeof capture> | undefined
    let exportCanvas: HTMLCanvasElement | undefined
    let exportCtx: CanvasRenderingContext2D | null = null

    try {
      await this.audio.resume()
      for (const [id, d] of this.pool)
        if (!p.clips.some((c) => c.id === id)) {
          this.release(d)
          this.pool.delete(id)
        }
      if (record)
        await Promise.all(
          p.clips.map((c) => {
            if (c.kind !== 'media') return undefined
            const asset = assets.find((a) => a.id === c.assetId)
            if (!asset) throw Error('Missing media asset ' + c.assetId)
            return this.get(c.id, asset).ready
          }),
        )
      if (record)
        for (const c of p.clips)
          if (c.kind === 'media' && c.mask)
            for (let i = 0; i < c.duration; i++) {
              if (!this.running) return
              await readMask(c.mask, c.sourceIn + i)
            }
      await this.draw(p, assets, start)
      if (!this.running) return

      if (record) {
        let captureTarget = this.canvas
        if (exportSettings.resolution === '1080p') {
          exportCanvas = document.createElement('canvas')
          exportCanvas.width = 1920
          exportCanvas.height = 1080
          exportCtx = exportCanvas.getContext('2d')
          exportCtx?.drawImage(this.canvas, 0, 0, 1920, 1080)
          captureTarget = exportCanvas
        }
        finish = capture(captureTarget, this.bus, {
          mimeType: exportSettings.mimeType,
          videoBitsPerSecond: exportSettings.videoBitsPerSecond,
        })
      }

      const begin = performance.now(),
        total = duration(p)
      let last = -1,
        skipped = 0
      while (this.running) {
        const f = start + Math.floor((performance.now() - begin) * 0.03)
        if (record && last >= 0 && f - last > 15)
          throw Error('Export stalled. Close other tabs and retry.')
        if (f >= total) break
        if (last !== f) {
          if (last >= 0) skipped += f - last - 1
          last = f
          tick(f)
          await this.draw(p, assets, f, true)
          if (exportCtx) {
            exportCtx.drawImage(this.canvas, 0, 0, 1920, 1080)
          }
        }
        await new Promise(requestAnimationFrame)
      }
      const elapsed = performance.now() - begin
      if (finish && this.running) {
        const blob = await finish()
        finish = undefined
        return { blob, elapsed, skipped, corrections: this.corrections }
      }
    } finally {
      this.stop()
      if (finish) await finish().catch(() => {})
      if (exportCanvas) {
        exportCanvas.width = 0
        exportCanvas.height = 0
      }
    }
  }
}
