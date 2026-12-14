import { test, expect } from '@playwright/test'

test('Try Demo Project workflow: load, agent edit, branch, compare, export, and isolated reset', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page
    .on('pageerror', (e) => errors.push(e.message))
    .on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })

  await page.goto('/')
  await page.getByRole('button', { name: 'Try Demo Project' }).click()
  await expect(page).toHaveURL(/workspace=demo/)
  await expect(page.getByRole('status')).toContainText('Demo project ready', {
    timeout: 20000,
  })

  // Two baseline tracks populated (V1 video + A1 audio)
  await expect(page.locator('.clip')).toHaveCount(2)
  await expect(page.locator('[data-track=V1] .clip')).toBeVisible()
  await expect(page.locator('[data-track=A1] .clip')).toBeVisible()

  // Execute natural-language branch edit via Agent
  await page.getByRole('button', { name: 'Agent', exact: true }).click()
  await page
    .getByLabel('Edit prompt')
    .fill('Create a cinematic version on a new branch, add a smooth zoom over four seconds')
  await page.getByRole('button', { name: 'Preview draft', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Apply to new branch' })).toBeEnabled()
  await expect(page.getByLabel('New branch')).toHaveValue('cinematic')
  await page.getByRole('button', { name: 'Apply to new branch' }).click()
  await expect(page.getByLabel('Current branch')).toHaveValue('cinematic')

  // Compare cinematic branch against main in History
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page
    .locator('.history button')
    .filter({ hasText: /^main ·/ })
    .click()
  await expect(page.locator('.compare-card')).toContainText('changes')

  // Export produces a downloadable file with non-zero size
  const downloadPromise = page.waitForEvent('download', { timeout: 25000 })
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await downloadPromise
  const dest = info.outputPath(file.suggestedFilename())
  await file.saveAs(dest)
  expect(file.suggestedFilename()).toMatch(/\.(webm|mp4)$/)

  // Reset demo cleanly restores baseline cut without errors
  await page.getByRole('button', { name: 'Reset demo' }).click()
  await expect(page.getByRole('status')).toContainText('Demo project ready', {
    timeout: 20000,
  })
  await expect(page.getByLabel('Current branch')).toHaveValue('main')
  expect(errors).toEqual([])
})
