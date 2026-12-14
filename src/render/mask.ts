import { readMask, alphaCanvas, type Mask } from '../roto/masks'
export class MaskLayer {
  cache = new Map<string, HTMLCanvasElement>()
  layer = document.createElement('canvas')
  constructor() {
    this.layer.width = 1280
    this.layer.height = 720
  }
  async get(m: Mask, f: number) {
    const key = [m.assetId, m.correctionAssetId, f].join('/')
    let canvas = this.cache.get(key)
    if (!canvas) {
      canvas = alphaCanvas(await readMask(m, f))
      if (this.cache.size >= 12)
        this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, canvas)
    }
    return canvas
  }
  paint(
    source: CanvasImageSource,
    alpha: HTMLCanvasElement,
    m: Mask,
    w: number,
    h: number,
    filter: string,
  ) {
    const ctx = this.layer.getContext('2d')!,
      x = (1280 - w) / 2,
      y = (720 - h) / 2
    ctx.clearRect(0, 0, 1280, 720)
    ctx.save()
    ctx.filter = filter
    ctx.drawImage(source, x, y, w, h)
    ctx.globalCompositeOperation =
      (m.mode === 'background') !== m.invert
        ? 'destination-out'
        : 'destination-in'
    ctx.filter = m.featherPx ? 'blur(' + m.featherPx + 'px)' : 'none'
    ctx.drawImage(alpha, x, y, w, h)
    ctx.restore()
    return this.layer
  }
}
