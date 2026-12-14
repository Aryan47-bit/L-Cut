import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  use: {
    channel: 'chrome',
    baseURL: 'http://127.0.0.1:5192',
    viewport: { width: 1440, height: 900 },
  },
  globalSetup: './e2e/setup.ts',
})
