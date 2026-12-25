import { defineConfig, devices } from '@playwright/test'
import { APP_URL } from './playwright.config.ts'

// Timing on the built app, kept out of the e2e suite (18 §1): a busy machine
// slows a measurement, never a journey. The same global setup as e2e (built server, throwaway
// database, mock workers, example song). Desktop Chromium only: Long Animation Frames, Event
// Timing and CDP throttling are Chromium's.
//   `perf`         the budgets (12 §8, 12 §10, 28 §5): asserts, nightly in CI.
//   `perf:record`  the practice-screen record s35/s45 compare against: writes JSON, asserts nothing.
const desktop = devices['Desktop Chrome']

export default defineConfig({
  testDir: './e2e/perf',
  // Playwright empties its output folder first: in the shared one, CI's perf step deleted the E2E
  // traces before they were uploaded.
  outputDir: './test-results/perf',
  timeout: 300_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: APP_URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'budgets', testMatch: 'budgets.spec.ts', use: desktop },
    { name: 'record', testMatch: 'practice-record.spec.ts', use: desktop },
  ],
})
