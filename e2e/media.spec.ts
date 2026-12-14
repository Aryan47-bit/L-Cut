import { test, expect, type Page } from '@playwright/test'
async function fixture(page: Page) {
  await page.getByTitle('Play', { exact: true }).waitFor()
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 360
    const ctx = c.getContext('2d')!,
      stream = c.captureStream(30),
      ac = new AudioContext()
    await ac.resume()
    const tone = ac.createOscillator(),
      dest = ac.createMediaStreamDestination()
    tone.connect(dest)
    tone.start()
    stream.addTrack(dest.stream.getAudioTracks()[0])
    const rec = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp8,opus',
      }),
      chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise<void>((r) => (rec.onstop = () => r()))
    rec.start()
    const t = performance.now()
    while (performance.now() - t < 6050) {
      ctx.fillStyle = 'teal'
      ctx.fillRect(0, 0, 640, 360)
      ctx.fillStyle = 'white'
      ctx.fillRect((performance.now() - t) / 10, 100, 40, 40)
      await new Promise(requestAnimationFrame)
    }
    rec.stop()
    await done
    tone.stop()
    await ac.close()
    stream.getTracks().forEach((t) => t.stop())
    const dt = new DataTransfer()
    dt.items.add(new File(chunks, 'fixture.webm', { type: 'video/webm' }))
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByText('Add to timeline').click()
  await expect(page.locator('.clip')).toHaveCount(1)
}
test('edit, reload and re-import real capture with sound', async ({
  page,
}, info) => {
  test.setTimeout(55000)
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('/')
  await fixture(page)
  const ruler = await page.locator('.ruler').boundingBox()
  await page.mouse.click(ruler!.x + 241, ruler!.y + 5)
  await page.keyboard.press('s')
  const clips = page.locator('.clip')
  await expect(clips).toHaveCount(2)
  await expect(clips.first()).toContainText('2.00s')
  async function drag(selector: string, x: number) {
    const box = (await page.locator(selector).last().boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 12)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + x, box.y + 12, { steps: 4 })
    await page.mouse.up()
  }
  await drag('[data-edge=left]', 40)
  await expect(page.getByRole('status')).toContainText('trimClip')
  await drag('.clip', 40)
  await expect(page.getByRole('status')).toContainText('moveClip')
  await page.getByTitle('Undo').click()
  await expect(page.getByTitle('Redo')).toBeEnabled()
  await page.reload()
  await expect(clips).toHaveCount(2)
  await expect(clips.last()).toHaveCSS('left', '410px')
  const expected = await clips
    .last()
    .evaluate((e) => (parseFloat(e.style.width) / 4 + 70) / 30)
  await page.getByTitle('Play', { exact: true }).click()
  await expect(page.locator('code')).not.toHaveText(/^00:00:00:00/)
  await page.getByTitle('Pause').click()
  const download = page.waitForEvent('download', { timeout: 16000 })
  await page.getByText('Export', { exact: true }).click()
  const file = await download,
    path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  console.log(await page.getByRole('status').textContent())
  const input = page.locator('input[type=file]')
  await input.setInputFiles(path)
  await expect(page.locator('.asset')).toHaveCount(2)
  const stats = await input.evaluate(async (el) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('l-cut')
      req.onsuccess = () => resolve(req.result)
    })
    const rows = await new Promise<{ name: string; blob: Blob }[]>(
      (resolve) => {
        const req = db.transaction('assets').objectStore('assets').getAll()
        req.onsuccess = () => resolve(req.result)
      },
    )
    const blob = rows.find((r) => r.name !== 'fixture.webm')!.blob
    const v = document.createElement('video')
    v.src = URL.createObjectURL(blob)
    v.muted = true
    await v.play()
    if (!isFinite(v.duration)) {
      v.currentTime = 1e6
      await new Promise((r) => (v.onseeked = r))
    }
    const ac = new AudioContext(),
      a = await ac.decodeAudioData(await blob.arrayBuffer())
    const energy = a.getChannelData(0).reduce((s, v) => s + v * v, 0) / a.length
    return {
      duration: v.duration,
      width: v.videoWidth,
      energy,
      audio: a.duration,
    }
  })
  console.log({ expected, ...stats })
  expect(stats.width).toBe(1280)
  expect(Math.abs(stats.duration - expected)).toBeLessThan(0.25)
  expect(Math.abs(stats.audio - expected)).toBeLessThan(0.25)
  expect(stats.energy).toBeGreaterThan(0.001)
})
import { existsSync } from 'node:fs'
test('composite plumbing on a synthetic non-person video', async ({
  page,
}, info) => {
  test.skip(!existsSync('public/models/person.tflite'), 'Model setup required')
  test.setTimeout(90000)
  await page.goto('/')
  await fixture(page)
  const click = (text: string) => page.getByText(text, { exact: true }).click()
  await click('Agent')
  await click('Subject composite prompt')
  await click('Preview draft')
  const status = page.getByRole('status')
  await expect(status).toContainText('frames ·', { timeout: 40000 })
  console.log(await status.textContent())
  await expect(page.locator('.clip')).toHaveCount(3)
  await click('Before')
  await expect(page.locator('.clip')).toHaveCount(1)
  await click('After')
  await page.getByLabel('New branch').fill('cinematic')
  await click('Apply to new branch')
  await expect(status).toContainText('Applied')
  await page.locator('[data-track=V3] .clip').click()
  const branch = page.getByLabel('Current branch')
  await expect(branch).toHaveValue('cinematic')
  async function fork(name: string) {
    await click('History')
    await page.getByLabel('New branch').fill(name)
    await click('Create branch')
    await expect(branch).toHaveValue(name)
    await click('Inspector')
  }
  async function checkout(name: string) {
    await branch.selectOption(name)
    await expect(branch).toHaveValue(name)
  }
  await fork('uncorrected')
  await checkout('cinematic')
  await page.locator('[data-track=V3] .clip').click()
  const feather = page.getByLabel('Feather px')
  await feather.fill('7')
  await feather.press('Enter')
  await expect(status).toContainText('updateMask')
  await expect(page.getByText('Reset frame')).toBeEnabled()
  const brush = page.getByLabel('Mask brush')
  await brush.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await brush.click()
  await expect(status).toContainText('Saved correction')
  const check = await page.evaluate(async () => {
    const path = '/src/persistence/store.ts'
    const { db, load } = await import(path)
    const { rev } = await load()
    const m = rev.snapshot.clips.find((c: any) => c.mask).mask
    const rows = await db.maskCorrections.toArray()
    const original = await db.maskFrames.get([m.assetId, 0])
    const i = 180 * 640 + 320
    return [
      rows.length,
      rows[0].sourceFrame,
      rows[0].alpha[i],
      original.alpha[i],
    ]
  })
  expect(check).toEqual([1, 0, 255, 0])
  await checkout('uncorrected')
  await page.locator('[data-track=V3] .clip').click()
  await expect(feather).toHaveValue('2')
  expect(
    await page.evaluate(async () => {
      const path = '/src/persistence/store.ts'
      const { load } = await import(path)
      const { rev } = await load()
      return !!rev.snapshot.clips.find((c: any) => c.mask).mask
        .correctionAssetId
    }),
  ).toBe(false)
  await checkout('main')
  await expect(page.locator('.clip')).toHaveCount(1)
  await fork('clean')
  await page.locator('.clip').click()
  const scale = page.getByLabel('scale', { exact: true })
  await scale.fill('1.15')
  await scale.press('Enter')
  await expect(status).toContainText('setTransform')
  await page.reload()
  await expect(branch).toHaveValue('clean')
  await page.locator('.clip').click()
  await expect(scale).toHaveValue('1.15')
  await checkout('cinematic')
  await page.reload()
  await page.locator('[data-track=V3] .clip').click()
  await expect(feather).toHaveValue('7')
  await expect(branch).toHaveValue('cinematic')
  console.log('Chrome', page.context().browser()?.version())
  const expected = await page
    .locator('[data-track=V1] .clip')
    .evaluate((el) => parseFloat(el.style.width) / 4 / 30)
  async function verifyExport(name: string, count: number) {
    const download = page.waitForEvent('download', { timeout: 20000 })
    await click('Export')
    const file = await download
    const filename = file.suggestedFilename()
    expect(filename.startsWith(name + '-')).toBe(true)
    const path = info.outputPath(filename)
    await file.saveAs(path)
    console.log(name, await status.textContent())
    await page.locator('input[type=file]').setInputFiles(path)
    await expect(page.locator('.asset')).toHaveCount(count)
    const stats = await page.evaluate(async (filename) => {
      const store = '/src/persistence/store.ts'
      const { db } = await import(store)
      const { blob } = await db.assets
        .filter((a: { name: string }) => a.name === filename)
        .first()
      const v = document.createElement('video')
      const ac = new AudioContext()
      v.muted = true
      v.src = URL.createObjectURL(blob)
      try {
        await v.play()
        v.pause()
        const seek = async (t: number) => {
          const done = new Promise<void>(
            (resolve) => (v.onseeked = () => resolve()),
          )
          v.currentTime = t
          await done
        }
        if (!isFinite(v.duration)) await seek(1e6)
        const c = document.createElement('canvas')
        c.width = v.videoWidth
        c.height = v.videoHeight
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        const frames = []
        for (const t of [1, 3, 5]) {
          await seek(t)
          ctx.drawImage(v, 0, 0)
          const pixels = ctx.getImageData(0, 0, c.width, c.height).data
          let center = 0,
            sides = 0,
            xSum = 0,
            samples = 0
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] < 210 || pixels[i + 1] < 210 || pixels[i + 2] < 210)
              continue
            const x = (i / 4) % c.width,
              y = Math.floor(i / 4 / c.width)
            if (y >= 320 && y <= 455) {
              if (Math.abs(x - 640) < 200) center++
              if (Math.abs(x - 640) > 380) sides++
            }
            if (y > 155 && y < 250) {
              xSum += x
              samples++
            }
          }
          frames.push({
            center,
            sides,
            motionX: samples ? Math.round(xSum / samples) : null,
          })
        }
        const audio = await ac.decodeAudioData(await blob.arrayBuffer())
        const data = audio.getChannelData(0)
        let crossings = 0
        for (let i = audio.sampleRate; i < 2 * audio.sampleRate; i++)
          if (data[i - 1] < 0 && data[i] >= 0) crossings++
        return {
          width: c.width,
          height: c.height,
          video: v.duration,
          audio: audio.duration,
          crossings,
          frames,
        }
      } finally {
        URL.revokeObjectURL(v.src)
        await ac.close()
      }
    }, filename)
    console.log(JSON.stringify({ name, expected, ...stats }))
    expect([stats.width, stats.height]).toEqual([1280, 720])
    expect(Math.abs(stats.video - expected)).toBeLessThan(0.25)
    expect(Math.abs(stats.audio - expected)).toBeLessThan(0.25)
    expect(Math.abs(stats.crossings - 440)).toBeLessThan(10)
    return stats.frames
  }
  const original = await verifyExport('cinematic', 2)
  for (const frame of original) expect(frame.center).toBeGreaterThan(1000)
  expect(original[2].motionX! - original[0].motionX!).toBeGreaterThan(500)

  // The model has no person to isolate here. A manual mask gives a known
  // occlusion boundary to verify in the actual encoded output.
  await fork('ellipse')
  await page.locator('[data-track=V2] .clip').click()
  const text = page.getByLabel('Text', { exact: true })
  await text.fill('L CUT   L CUT   L CUT')
  await text.press('Enter')
  await expect(status).toContainText('setTitle')
  await page.locator('[data-track=V3] .clip').click()
  await click('Remove mask')
  await click('Manual ellipse')
  await click('Apply draft')
  await expect(status).toContainText('Applied')
  await page.locator('[data-track=V2] .clip').click()
  await page.screenshot({ path: info.outputPath('workspace.png') })
  const masked = await verifyExport('ellipse', 3)
  for (const frame of masked) {
    expect(frame.center).toBeLessThan(30)
    expect(frame.sides).toBeGreaterThan(500)
  }
})
