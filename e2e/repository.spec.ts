import { test, expect, type Page } from '@playwright/test'

function ui(page: Page) {
  page.setDefaultTimeout(6000)
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  const field = (name: string) => page.getByLabel(name, { exact: true })
  const note = page.locator('.repoStatus')
  const repo = () => click('Repository')
  const close = () => page.getByTitle('Close repository').click()
  const refresh = () => page.getByTitle('Refresh repository').click()
  const invite = async (role: string) => {
    await click('People')
    await field('Invitation role').selectOption(role)
    await click('Generate invitation')
    await expect(field('One-time code')).toBeVisible()
    return field('One-time code').inputValue()
  }
  const join = async (name: string, code: string) => {
    await page.goto('/')
    await repo()
    await click('Connect')
    await field('Display name').fill(name)
    await field('Invitation code').fill(code)
    await click('Join & clone')
  }
  const publish = async () => {
    await repo()
    await click('Connect')
    await field('Display name').fill('Owner')
    await field('Repository name').fill('Studio')
    await click('Create repository')
    await click('Push main')
    await expect(note).toHaveText('Pushed main')
  }
  return {
    button,
    click,
    field,
    note,
    repo,
    close,
    refresh,
    invite,
    join,
    publish,
  }
}
test('independent editor clones media, commits, pushes, reviews and merges', async ({
  page,
  browser,
}) => {
  test.setTimeout(45000)
  const a = ui(page)
  const second = await browser.newPage(),
    b = ui(second)
  await page.goto('/')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 100
    c.height = 100
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'teal'
    ctx.fillRect(0, 0, 100, 100)
    return c.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'still.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await a.click('Add to timeline')
  await expect(page.locator('.clip')).toHaveCount(1)
  await a.publish()
  const code = await a.invite('editor')
  await b.join('Editor', code)
  await expect(second.locator('.clip')).toHaveCount(1)
  await expect(second.locator('.asset')).toContainText('still.png')
  await b.repo()
  await b.click('Branches')
  await b.field('Branch name').fill('titles')
  await b.click('Create branch')
  await expect(b.note).toHaveText('Switched to titles')
  await b.close()
  await b.click('Titles')
  await b.click('Add title at playhead')
  await expect(second.locator('.clip')).toHaveCount(2)
  await b.repo()
  await b.field('Commit message').fill('Opening credits')
  await b.click('Commit')
  await expect(b.note).toContainText('Committed')
  await b.click('Push titles')
  await expect(b.note).toHaveText('Pushed titles')
  await b.click('Pull requests · 0')
  await b.field('Request title').fill('Please review credits')
  await b.click('Open pull request')
  await expect(b.note).toHaveText('Request opened')
  await expect(b.button('Approve')).toHaveCount(0)
  await a.refresh()
  await a.click('Pull requests · 1')
  await expect(a.button('Merge pull request')).toBeDisabled()
  await a.field('Comment on #1').fill('Ready to ship')
  await a.click('Comment')
  await expect(a.note).toHaveText('Comment added')
  await a.click('Approve')
  await expect(a.button('Merge pull request')).toBeEnabled()
  await b.click('Changes')
  await b.field('Commit message').fill('Second pass')
  await b.click('Commit')
  await expect(b.note).toContainText('Committed')
  await b.click('Push titles')
  await expect(b.note).toHaveText('Pushed titles')
  await a.click('Merge pull request')
  await expect(a.note).toContainText('Branches changed')
  await a.refresh()
  await expect(a.button('Merge pull request')).toBeDisabled()
  await a.click('Approve')
  await a.click('Merge pull request')
  await expect(a.note).toContainText('Merged remotely')
  await expect(page.locator('.clip')).toHaveCount(1)
  await a.click('Branches')
  await a.click('Pull main')
  await expect(a.note).toContainText('Pulled main')
  await a.close()
  await page.reload()
  await expect(page.locator('.clip')).toHaveCount(2)
  await a.click('History')
  await expect(page.locator('.revision').first()).toContainText('Merge #1')
  await expect(
    page.locator('.revision').filter({ hasText: 'Opening credits' }),
  ).toContainText('Editor')
  await b.refresh()
  await b.click('Pull requests · 0')
  await expect(second.locator('.request')).toContainText('Ready to ship')
  await expect(second.locator('.request')).toContainText('merged')
  await second.close()
})
test('single-use reviewer access, protected main and revocation', async ({
  page,
  browser,
}) => {
  const a = ui(page),
    reader = await browser.newPage(),
    b = ui(reader),
    extra = await browser.newPage()
  await page.goto('/')
  await a.publish()
  const code = await a.invite('reviewer')
  await b.join('Reader', code)
  await expect(reader).toHaveURL(/workspace=/)
  await ui(extra).join('Replay', code)
  await expect(ui(extra).note).toContainText('already used')
  await b.repo()
  await expect(reader.locator('.repoBody')).toContainText('Reviewer access')
  const attempt = await reader.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith('lcut.repo.'),
    )!
    const { id, token } = JSON.parse(localStorage.getItem(key)!)
    return Promise.all(
      ['invite', 'push', 'protect'].map(
        async (action) =>
          (
            await fetch('/api/repos', {
              method: 'POST',
              headers: { 'x-lcut': '1', authorization: token },
              body: JSON.stringify({
                action,
                id,
                branch: 'main',
                role: 'editor',
              }),
            })
          ).status,
      ),
    )
  })
  expect(attempt).toEqual([403, 403, 403])
  await a.refresh()
  page.once('dialog', (dialog) => dialog.accept())
  await a.click('Remove')
  await expect(a.note).toHaveText('Access revoked')
  await b.refresh()
  await expect(b.note).toContainText('revoked')
  await extra.close()
  await reader.close()
})

test('video, editable mask and frame correction survive a clone', async ({
  page,
  browser,
}) => {
  const a = ui(page),
    reader = await browser.newPage(),
    b = ui(reader)
  await page.goto('/')
  await page.locator('input[type=file]').waitFor({ state: 'attached' })
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')!,
      stream = c.captureStream(30)
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp8',
    })
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    const done = new Promise<void>((r) => (recorder.onstop = () => r()))
    recorder.start()
    for (let x = 0; x < 30; x++) {
      ctx.fillStyle = 'teal'
      ctx.fillRect(x * 10, 0, 10, 180)
      await new Promise((r) => setTimeout(r, 35))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach((t) => t.stop())
    const files = new DataTransfer()
    files.items.add(new File(parts, 'video.webm', { type: 'video/webm' }))
    const el = document.querySelector<HTMLInputElement>('input[type=file]')!
    el.files = files.files
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await a.click('Add to timeline')
  await a.click('Manual ellipse')
  await a.click('Apply draft')
  await expect(a.button('Reset frame')).toBeEnabled()
  const brush = a.field('Mask brush')
  await brush.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await brush.click({ position: { x: 15, y: 15 } })
  await expect(page.getByRole('status')).toContainText('Saved correction')
  await a.publish()
  const code = await a.invite('editor')
  await b.join('Second', code)
  await reader.locator('.clip').click()
  await expect(b.button('Reset frame')).toBeEnabled()
  const result = await reader.evaluate(async () => {
    const path = '/src/persistence/store.ts',
      masks = '/src/roto/masks.ts'
    const { load, db } = await import(path),
      { readMask } = await import(masks)
    const { rev } = await load()
    const clip = rev.snapshot.clips[0]
    const corrected = await readMask(clip.mask, 0),
      base = await readMask({ assetId: clip.mask.assetId }, 0)
    return {
      frames: await db.maskFrames.count(),
      duration: clip.duration,
      changes: corrected.alpha.some(
        (x: number, i: number) => base.alpha[i] !== x,
      ),
    }
  })
  expect(result.frames).toBe(result.duration)
  expect(result.changes).toBeTruthy()
  await reader.close()
})

test('protected main and diverged branches preserve both histories', async ({
  page,
  browser,
}) => {
  const a = ui(page),
    editor = await browser.newPage(),
    b = ui(editor)
  await page.goto('/')
  await a.publish()
  const code = await a.invite('editor')
  await b.join('Editor', code)
  await expect(editor).toHaveURL(/workspace=/)
  const publish = async (p: Page, label: string, createBranch: boolean) =>
    p.evaluate(
      async ({ label, createBranch }) => {
        const store = '/src/persistence/store.ts',
          client = '/src/repo/client.ts'
        const { load, checkout } = await import(store)
        const { commit, push, api } = await import(client)
        const r = await api({ action: 'state' })
        let s = await load()
        if (createBranch) s = await checkout(s, 'scene', true)
        s = await commit(s, label, r.me.name)
        await push(s, r, () => {})
        return s.rev.id
      },
      { label, createBranch },
    )
  await publish(page, 'First edit', true)
  await editor.evaluate(async () => {
    const client = '/src/repo/client.ts'
    const { api, pull } = await import(client)
    const r = await api({ action: 'state' })
    await pull(r, 'scene', 'scene')
  })
  const incoming = await publish(page, 'Owner edit', false)
  const result = await editor.evaluate(async () => {
    const client = '/src/repo/client.ts',
      store = '/src/persistence/store.ts'
    const { api, commit, push, pull } = await import(client)
    const { load } = await import(store)
    const r = await api({ action: 'state' })
    const s = await commit(await load(), 'Independent edit', r.me.name)
    const messages = []
    for (const op of [
      () =>
        api({
          action: 'push',
          branch: 'main',
          head: s.rev.id,
          revisions: [s.rev],
          expected: r.refs.find((b: any) => b.name === 'main').head,
        }),
      () => push(s, r, () => {}),
      () => pull(r, 'scene', 'scene'),
      () =>
        api({
          action: 'push',
          branch: 'scene',
          head: s.rev.id,
          revisions: [s.rev],
          expected: r.refs.find((b: any) => b.name === 'scene').head,
        }),
    ]) {
      try {
        await op()
      } catch (e) {
        messages.push(String(e))
      }
    }
    const local = await load()
    const copy = await pull(r, 'scene', 'scene-remote')
    return { messages, preserved: local.rev.id === s.rev.id, copy: copy.rev.id }
  })
  expect(result.messages).toHaveLength(4)
  expect(result.messages[0]).toContain('protected')
  expect(result.messages[3]).toContain('overwrite')
  expect(result.preserved).toBe(true)
  expect(result.copy).toBe(incoming)
  await editor.close()
})
