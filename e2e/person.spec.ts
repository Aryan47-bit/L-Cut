import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const input = process.env.LCUT_VIDEO
test('local moving-person acceptance', async ({ page }, info) => {
  test.skip(!input, 'Set LCUT_VIDEO to a local single-person clip (5–12s)')
  test.setTimeout(160000)
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  const status = page.getByRole('status')
  const branch = page.getByLabel('Current branch')
  const track = (name: string) =>
    page.locator('[data-track=' + name + '] .clip')
  const output = async (name: string, url: string) =>
    writeFile(info.outputPath(name), Buffer.from(url.split(',')[1], 'base64'))
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(input!)
  await click('Add to timeline')
  await expect(track('V1')).toBeVisible()
  await click('Agent')
  await click('Subject composite prompt')
  await click('Preview draft')
  await expect(status).toContainText('frames ·', { timeout: 80000 })
  console.log(await status.textContent())
  await click('Before')
  await expect(page.locator('.clip')).toHaveCount(1)
  await click('After')
  await expect(page.locator('.clip')).toHaveCount(3)
  await page.getByLabel('New branch').fill('cinematic')
  await click('Apply to new branch')
  await expect(branch).toHaveValue('cinematic')
  const inspection = await page.evaluate(async () => {
    const store = '/src/persistence/store.ts',
      path = '/src/roto/masks.ts'
    const { db, load } = await import(store)
    const { readMask, alphaCanvas } = await import(path)
    const { rev, assets } = await load()
    const clip = rev.snapshot.clips.find((c: any) => c.mask)
    const source = assets.find((a: any) => a.id === clip.assetId)
    const v = document.createElement('video')
    v.src = URL.createObjectURL(source.blob)
    await new Promise((r) => (v.onloadeddata = r))
    const ac = new AudioContext()
    const audio = await ac
      .decodeAudioData(await source.blob.arrayBuffer())
      .catch(() => null)
    const energy = audio
      ? Array.from(
          { length: audio.numberOfChannels },
          (_, ch) =>
            audio.getChannelData(ch).reduce((s, x) => s + x * x, 0) /
            audio.length,
        )
      : []
    await ac.close()
    const sheet = document.createElement('canvas')
    sheet.width = 1440
    sheet.height = 810
    const ctx = sheet.getContext('2d')!
    const stats = []
    let previous: Uint8ClampedArray | undefined
    const samples = [0.12, 0.49, 0.86].map((u) => Math.floor(clip.duration * u))
    for (const [i, f] of samples.entries()) {
      v.currentTime = f / 30
      await new Promise((r) => (v.onseeked = r))
      const data = await readMask(clip.mask, f)
      const alpha = alphaCanvas(data)
      ctx.drawImage(v, 0, i * 270, 480, 270)
      ctx.drawImage(v, 480, i * 270, 480, 270)
      ctx.globalAlpha = 0.55
      ctx.drawImage(alpha, 480, i * 270, 480, 270)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'black'
      ctx.fillRect(960, i * 270, 480, 270)
      ctx.drawImage(alpha, 960, i * 270, 480, 270)
      let count = 0,
        difference = 0
      for (let j = 0; j < data.alpha.length; j++) {
        if (data.alpha[j] >= 128) count++
        if (previous && Math.abs(previous[j] - data.alpha[j]) > 64) difference++
      }
      stats.push({ f, coverage: count / data.alpha.length, difference })
      previous = data.alpha
    }
    const total = await db.maskFrames
      .where('maskId')
      .equals(clip.mask.assetId)
      .count()
    URL.revokeObjectURL(v.src)
    return {
      total,
      energy,
      stats,
      samples,
      duration: clip.duration,
      sheet: sheet.toDataURL(),
    }
  })
  const { sheet, ...stats } = inspection
  await output('masks.png', sheet)
  console.log(JSON.stringify(stats))
  expect(stats.total).toBe(stats.duration)
  for (const [i, sample] of stats.stats.entries()) {
    expect(sample.coverage).toBeGreaterThan(0.005)
    expect(sample.coverage).toBeLessThan(0.95)
    if (i) expect(sample.difference).toBeGreaterThan(100)
  }
  await click('History')
  await page.getByLabel('New branch').fill('review')
  await click('Create branch')
  await expect(branch).toHaveValue('review')
  await click('Inspector')
  const seek = async (f: number) => {
    const box = (await page.locator('.ruler').boundingBox())!
    await page.mouse.click(box.x + f * 4 + 1, box.y + 4)
  }
  await seek(120)
  for (const name of ['V1', 'V3']) {
    await track(name).click()
    const key = page.locator('input[name=value]')
    await key.fill('1.08')
    await page.getByRole('button', { name: /Update key/ }).click()
    await expect(status).toContainText('setKeyframe')
    await expect(key).toHaveValue('1.08')
  }
  const feather = page.getByLabel('Feather px')
  await feather.fill('3')
  await feather.press('Enter')
  await expect(status).toContainText('updateMask')
  await expect(button('Reset frame')).toBeEnabled()
  const brush = page.getByLabel('Mask brush')
  await brush.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await brush.click({ position: { x: 12, y: 12 } })
  await expect(status).toContainText('Saved correction')
  const corrected = await page.evaluate(async () => {
    const store = '/src/persistence/store.ts',
      path = '/src/roto/masks.ts'
    const { db, load } = await import(store)
    const { readMask } = await import(path)
    const { rev } = await load()
    const m = rev.snapshot.clips.find((c: any) => c.mask).mask
    const changes = []
    for (const f of [119, 120, 121]) {
      const a = await readMask(m, f),
        b = await readMask({ assetId: m.assetId }, f)
      changes.push(
        a.alpha.reduce(
          (n: number, x: number, i: number) => n + Number(x !== b.alpha[i]),
          0,
        ),
      )
    }
    const refs = await db.branches.toArray()
    const snapshots = await Promise.all(
      refs.map((b: any) => db.revisions.get(b.head)),
    )
    return {
      changes,
      branches: snapshots.map((r: any, i: number) => [
        refs[i].name,
        r.snapshot.clips.length,
        !!r.snapshot.clips.find((c: any) => c.mask)?.mask.correctionAssetId,
      ]),
    }
  })
  console.log(corrected)
  expect(corrected.changes[0] + corrected.changes[2]).toBe(0)
  expect(corrected.changes[1]).toBeGreaterThan(0)
  expect(corrected.branches).toEqual([
    ['cinematic', 3, false],
    ['main', 1, false],
    ['review', 3, true],
  ])
  await click('Reset frame')
  await expect(button('Reset frame')).toBeEnabled()
  await page.reload()
  await expect(branch).toHaveValue('review')
  await seek(120)
  await track('V3').click()
  await expect(feather).toHaveValue('3')
  await expect(page.locator('input[name=value]')).toHaveValue('1.08')
  await expect(button('Reset frame')).toBeEnabled()
  await page.screenshot({ path: info.outputPath('editor.png') })
  const download = page.waitForEvent('download', { timeout: 35000 })
  await click('Export')
  const file = await download
  const dest = info.outputPath(file.suggestedFilename())
  await file.saveAs(dest)
  console.log(file.suggestedFilename(), await status.textContent())
  await page.locator('input[type=file]').setInputFiles(dest)
  await expect(page.locator('.asset')).toHaveCount(2)
  const report = await page.evaluate(
    async ({ name, samples }) => {
      const store = '/src/persistence/store.ts',
        domain = '/src/domain/editor.ts',
        render = '/src/render/plan.ts',
        player = '/src/media/player.ts'
      const { load } = await import(store)
      const { applyCommand } = await import(domain)
      const { resolveRenderPlan } = await import(render)
      const { Player } = await import(player)
      const { rev, assets } = await load()
      const p = rev.snapshot,
        fg = p.clips.find((c: any) => c.mask)
      const split = applyCommand(
        p,
        {
          op: 'splitClip',
          clipId: fg.id,
          rightClipId: 'right',
          timelineFrame: 90,
        },
        assets,
      )
      const trimmed = applyCommand(
        split,
        {
          op: 'trimClip',
          clipId: 'right',
          newStart: 100,
          newSourceIn: 100,
          newDuration: fg.duration - 100,
        },
        assets,
      )
      const layer = resolveRenderPlan(trimmed, 120).find(
        (l: any) => l.c.id === 'right',
      )
      const aligned =
        layer.sourceFrame === 120 && layer.c.mask.assetId === fg.mask.assetId
      const blob = assets.find((a: any) => a.name === name).blob
      const v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(blob)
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
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 720
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const engine = new Player(canvas)
      const sheet = document.createElement('canvas')
      sheet.width = 640
      sheet.height = 360 * samples.length
      const pixels = () => ctx.getImageData(0, 0, 1280, 720).data
      const counts = []
      try {
        // Only count white glyph interiors. Compare encoded pixels with the
        // expected title-only shape and the actual masked preview at this time.
        const title = {
          ...p,
          clips: p.clips.filter((c: any) => c.kind === 'title'),
        }
        await engine.draw(title, assets, 0)
        const letters = pixels()
        for (const [i, f] of samples.entries()) {
          await engine.draw(p, assets, f)
          const preview = pixels()
          await seek(f / 30)
          ctx.drawImage(v, 0, 0)
          const encoded = pixels()
          sheet.getContext('2d')!.drawImage(canvas, 0, i * 360, 640, 360)
          let hidden = 0,
            visible = 0
          for (let j = 0; j < letters.length; j += 4) {
            if (letters[j] < 250) continue
            if (preview[j] < 110 && encoded[j] < 140) hidden++
            if (preview[j] > 245 && encoded[j] > 225) visible++
          }
          counts.push({ f, hidden, visible })
        }
        const audio = await engine.audio.decodeAudioData(
          await blob.arrayBuffer(),
        )
        const energy = Array.from(
          { length: audio.numberOfChannels },
          (_, i) =>
            audio
              .getChannelData(i)
              .reduce((s: number, x: number) => s + x * x, 0) / audio.length,
        )
        return {
          aligned,
          width: v.videoWidth,
          height: v.videoHeight,
          duration: v.duration,
          audio: audio.duration,
          energy,
          counts,
          sheet: sheet.toDataURL(),
        }
      } finally {
        engine.dispose()
        URL.revokeObjectURL(v.src)
      }
    },
    { name: file.suggestedFilename(), samples: stats.samples },
  )
  const { sheet: encoded, ...metrics } = report
  await output('encoded.png', encoded)
  console.log(JSON.stringify(metrics))
  expect(metrics.aligned).toBe(true)
  expect([metrics.width, metrics.height]).toEqual([1280, 720])
  expect(Math.abs(metrics.duration - stats.duration / 30)).toBeLessThan(0.25)
  expect(Math.abs(metrics.audio - stats.duration / 30)).toBeLessThan(0.25)
  expect(metrics.energy.some((x) => x > 1e-8)).toBe(
    stats.energy.some((x) => x > 1e-8),
  )
  for (const frame of metrics.counts) {
    expect(frame.hidden).toBeGreaterThan(100)
    expect(frame.visible).toBeGreaterThan(100)
  }
})
