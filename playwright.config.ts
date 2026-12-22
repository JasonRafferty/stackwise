import { defineConfig, devices } from '@playwright/test'

// `npm test` builds first. Each suite has its own server and database, so they can run side by side.
const suite = (name: string, port: number, reducedMotion: 'reduce' | 'no-preference') => ({
  project: { name, testMatch: `${name}.spec.ts`, use: { ...devices['iPhone 15'], browserName: 'chromium' as const, baseURL: `http://localhost:${port}`, contextOptions: { reducedMotion } } },
  server: {
    command: `rm -f data/e2e-${name}.db* && tsx server/index.ts`,
    url: `http://localhost:${port}/api/health`,
    timeout: 30_000,
    reuseExistingServer: false,
    // No AI in tests: the app must work fully in multiple-choice mode
    env: { PORT: String(port), DB_PATH: `./data/e2e-${name}.db`, AI_DISABLED: '1' },
  },
})
const suites = [suite('quiz', 3702, 'reduce'), suite('fixes', 3703, 'no-preference')]

export default defineConfig({
  testDir: 'tests',
  timeout: 12_000,
  workers: 2,
  retries: process.env.CI ? 2 : 0,
  use: { trace: 'on-first-retry' },
  projects: suites.map((s) => s.project),
  webServer: suites.map((s) => s.server),
})
