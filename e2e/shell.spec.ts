import { test, expect } from '@playwright/test'
test('empty workspace', async ({ page }) => {
  const errors: string[] = []
  page
    .on('pageerror', (e) => errors.push(e.message))
    .on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
  await page.goto('/')
  await page.getByText('Capabilities').click()
  await expect(page.getByText(/IndexedDB/)).toBeVisible()
  expect(errors).toEqual([])
})
