import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  retries: process.env.CI ? 2 : 0,
  use: { baseURL: 'http://localhost:3702', trace: 'on-first-retry' },
  projects: [{ name: 'iphone', use: { ...devices['iPhone 15'], browserName: 'chromium' } }],
  webServer: {
    command: 'rm -f data/e2e.db* && npm run build && tsx server/index.ts',
    url: 'http://localhost:3702/api/health',
    timeout: 120_000,
    reuseExistingServer: false,
    // No AI in tests: the app must work fully in multiple-choice mode
    env: { PORT: '3702', DB_PATH: './data/e2e.db', OPENAI_API_KEY: '' },
  },
})
