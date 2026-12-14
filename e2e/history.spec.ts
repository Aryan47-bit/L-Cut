import { test, expect } from '@playwright/test'
test('branch, compare, merge, cherry-pick and conflict resolution', async ({
  page,
}) => {
  await page.goto('/')
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  const branch = page.getByLabel('Current branch')
  const create = async (name: string) => {
    await page.getByLabel('New branch').fill(name)
    await click('Create branch')
    await expect(branch).toHaveValue(name)
  }
  const switchTo = async (name: string) => {
    await branch.selectOption(name)
    await expect(branch).toHaveValue(name)
  }
  const edit = async (label: string, value: string) => {
    await click('Inspector')
    await page.locator('.clip').click()
    const input = page.getByLabel(label, { exact: true })
    await input.fill(value)
    await input.press('Enter')
    await expect(input).toHaveValue(value)
    await click('History')
  }
  const select = (name: string) =>
    page
      .locator('.history button')
      .filter({ hasText: new RegExp('^' + name + ' ·') })
      .click()
  await click('Titles')
  await click('Add title at playhead')
  await expect(page.locator('.clip')).toHaveCount(1)
  await click('History')
  await create('title')
  await edit('Text', 'Sunrise')
  await switchTo('main')
  await expect(page.locator('.clip')).toContainText('L CUT')
  await create('clean')
  await edit('scale', '1.2')
  await select('title')
  await click('B · Incoming')
  await expect(page.locator('.clip')).toContainText('Sunrise')
  await click('A · Current')
  await expect(page.locator('.clip')).toContainText('L CUT')
  await click('Preview merge')
  await click('Show result')
  await click('Confirm merge')
  await expect(page.locator('.revision').first()).toContainText('merge title')
  await edit('scale', '1.3')
  await switchTo('main')
  await select('title')
  await click('Cherry-pick')
  await click('Confirm pick')
  await expect(page.locator('.clip')).toContainText('Sunrise')
  await select('title')
  await click('Cherry-pick')
  await expect(page.getByRole('alert')).toContainText('No changes')
  await click('Cancel')
  await edit('scale', '1.5')
  await select('clean')
  await click('Preview merge')
  await expect(page.getByRole('alert')).toContainText('Choose')
  await expect(page.getByText('Confirm merge')).toHaveCount(0)
  await click('theirs')
  await click('Confirm merge')
  await expect(page.locator('.revision').first()).toContainText('merge clean')
  await page.reload()
  await expect(branch).toHaveValue('main')
  await page.locator('.clip').click()
  await expect(page.getByLabel('scale', { exact: true })).toHaveValue('1.3')
  await page.getByTitle('Undo').click()
  await expect(page.getByLabel('scale', { exact: true })).toHaveValue('1.5')
})
test('stale source refuses merge and fast-forward preserves branch redo isolation', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('Current branch').waitFor()
  const result = await page.evaluate(async () => {
    const path = '/src/persistence/store.ts'
    const { load, checkout, save, revision, integrate } = await import(path)
    const domain = '/src/domain/editor.ts'
    const { makeClip, applyCommand } = await import(domain)
    const main = await load()
    const other = await checkout(main, 'alt', true)
    let duplicate = false
    try {
      await checkout(other, 'ALT', true)
    } catch {
      duplicate = true
    }
    const insert = { op: 'insertClip', clip: makeClip('title', 'V1', 0, 30) }
    const child = await save(
      other,
      revision(
        applyCommand(other.rev.snapshot, insert, []),
        [other.rev.id],
        [insert],
        'title',
      ),
    )
    const current = await checkout(child, 'main')
    const undone = await save(child, 'undo')
    let stale = false
    try {
      await integrate(current, child.rev.id, 'merge', {}, 'alt')
    } catch (e) {
      stale = String(e).includes('Source changed')
    }
    const unchanged = (await load()).rev.id === main.rev.id
    await save(undone, 'redo')
    const ff = await integrate(current, child.rev.id, 'merge', {}, 'alt')
    const restored = await integrate(ff, main.rev.id, 'restore', {})
    return {
      duplicate,
      stale,
      unchanged,
      fast: ff.rev.id === child.rev.id,
      restored:
        restored.rev.parents[0] === child.rev.id &&
        restored.rev.snapshot.clips.length === 0,
    }
  })
  expect(result).toEqual({
    duplicate: true,
    stale: true,
    unchanged: true,
    fast: true,
    restored: true,
  })
})
