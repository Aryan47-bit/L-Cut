import { test, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
test('real CPU model on empty frame (runtime only)', async ({ page }) => {
  test.skip(!existsSync('public/models/person.tflite'), 'Run local model setup')
  await page.goto('/')
  const stats = await page.evaluate(async () => {
    const path = '/src/roto/provider.ts'
    const m = await (await import(path)).provider()
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    c.getContext('2d')!.fillRect(0, 0, 320, 180)
    const { width, height, alpha } = m.segment(c)
    m.dispose()
    return {
      labels: m.labels,
      width,
      height,
      count: alpha.length,
      max: Math.max(...alpha),
    }
  })
  console.log(stats)
  expect(stats.labels).toEqual(['selfie'])
  expect(stats.count).toBe(stats.width * stats.height)
  expect(stats.max).toBeLessThan(128)
})
test('synthetic alpha blocks the lower layer and respects invert and feather', async ({
  page,
}) => {
  await page.goto('/')
  const pixels = await page.evaluate(async () => {
    const path = '/src/render/mask.ts'
    const { MaskLayer } = await import(path)
    const source = document.createElement('canvas'),
      mask = document.createElement('canvas'),
      output = document.createElement('canvas')
    for (const c of [source, mask, output]) {
      c.width = 1280
      c.height = 720
    }
    const layer = new MaskLayer(),
      ctx = output.getContext('2d')!
    source.getContext('2d')!.fillRect(0, 0, 1280, 720)
    mask.getContext('2d')!.fillRect(0, 0, 640, 720)
    function render(invert: boolean, featherPx: number) {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 1280, 720)
      ctx.drawImage(
        layer.paint(
          source,
          mask,
          { mode: 'foreground', invert, featherPx },
          1280,
          720,
          'none',
        ),
        0,
        0,
      )
      return [40, 640, 1200].map((x) => ctx.getImageData(x, 300, 1, 1).data[0])
    }
    return [render(false, 0), render(true, 0), render(false, 10)]
  })
  expect(pixels[0]).toEqual([0, 255, 255])
  expect(pixels[1]).toEqual([255, 0, 0])
  expect(pixels[2][1]).toBeGreaterThan(0)
  expect(pixels[2][1]).toBeLessThan(255)
})
