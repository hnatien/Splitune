import { defineConfig, devices } from '@playwright/test'

// End-to-end journeys against the production build (`pnpm --filter @splitune/web build`) with the
// mock-mode workers (e2e/global-setup.ts), kept to what only a real browser on the built app can
// catch (18 §1, docs/research/e2e-audit.md). Projects run one after another: they share one
// server, one worker pair and the per-IP sign-in limit.
// Nightly: Chromium, Firefox and WebKit on desktop, and the practice screen on an iPad (24 §6).
// E2E_SMOKE=1 (`e2e:smoke`, every push and PR): the tests tagged @smoke on Chromium and WebKit.
// Its own port, so the tests run while `pnpm dev:web` holds 3000. The local bucket's CORS allows both
// (infra/seaweedfs/cors.json).
export const APP_URL = 'http://localhost:3100'
// Firefox doesn't start on macOS 27, and Playwright's WebKit for Windows has no Web Audio:
// PW_FIREFOX_WS_ENDPOINT and PW_WEBKIT_WS_ENDPOINT run them in the Linux Playwright image (as the
// audio engine's suite does), with loopback traffic tunnelled back to this machine. `e2e:linux`
// (scripts/e2e-linux.mjs) starts that server, with the audio output Firefox needs, and sets both.
const {
  PW_FIREFOX_WS_ENDPOINT: firefoxEndpoint,
  PW_WEBKIT_WS_ENDPOINT: webkitEndpoint,
  E2E_SMOKE,
} = process.env
const remote = (wsEndpoint: string | undefined) =>
  wsEndpoint ? { connectOptions: { wsEndpoint, exposeNetwork: '<loopback>' } } : {}
const smoke = E2E_SMOKE === '1'
const SMOKE = ['chromium', 'webkit']

export default defineConfig({
  testDir: './e2e',
  // The visual matrix (playwright.visual.config.ts, in Docker) and the performance budgets and
  // recordings (playwright.perf.config.ts, `perf` and `perf:record`) have their own configs.
  testIgnore: ['visual/**', 'perf/**'],
  ...(smoke ? { grep: /@smoke/ } : {}),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: APP_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], ...remote(firefoxEndpoint) } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], ...remote(webkitEndpoint) } },
    // The practice screen's primary place, a tablet on a music stand in landscape (12 §1), so its
    // spots are fixed by touch. Phone layouts are the stories' and the visual baselines'.
    {
      name: 'tablet-safari',
      testMatch: 'practice.spec.ts',
      use: { ...devices['iPad Pro 11 landscape'], ...remote(webkitEndpoint) },
    },
  ].filter((project) => !smoke || SMOKE.includes(project.name)),
})
