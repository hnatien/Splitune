import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig, mergeConfig, type TestProjectInlineConfiguration } from 'vitest/config'
import viteConfig from './vite.base.ts'

// `unit`: plain Node tests. `storybook`: every story rendered as a test in Chromium and WebKit
// with axe (a11y.test = 'error'), per docs/specs/28-ui-quality-and-design-review.md §2.
//
// The two browsers run one after the other (`sequence.groupOrder`), and WebKit one story file at a
// time. With files in parallel, Playwright's WebKit content process was killed part-way ("The
// webkit page crashed while running tests"), which either aborted the run or left it waiting
// forever (Windows, 2026-11-09, 21 GB free: crashes in 2 of 4 runs at two files at a time and with
// Chromium alongside; none in 3 runs at one file, 512 stories in about 190 s). Project names
// must be unique, so WebKit's project is `storybook-webkit`; its browser keeps the name
// `storybook (webkit)`, and `--project=storybook*` (`test:stories`) selects both.
//
// Playwright's WebKit build for Windows has no Web Audio (no AudioContext at all), so every story
// that waits for the practice screen's Play button ran out its 15 s there: 237 stories, an hour.
// PW_WEBKIT_WS_ENDPOINT runs the WebKit project in a Playwright server elsewhere, reaching this
// machine's Vite server through Playwright's loopback tunnel; `test:stories` (scripts/stories.mjs)
// starts one in the Linux Playwright image when the local build cannot play, and the project's
// global setup (scripts/stories-webkit.mjs) stops a direct run that could only time out.
const {
  PW_WEBKIT_WS_ENDPOINT: webkitEndpoint,
  CI: ci,
  STORIES_BROWSER_PORT: browserPort,
} = process.env

// Vitest serves the browser tests on 63315. On Windows that port can sit in a range Hyper-V
// reserved at boot (`netsh interface ipv4 show excludedportrange protocol=tcp`), and listening
// then fails with EACCES: STORIES_BROWSER_PORT names another base port (WebKit takes the next one).
const apiPort = (offset: number) =>
  browserPort ? { api: { port: Number(browserPort) + offset } } : {}

// The fix-flow story's redraw bound (12 §10: 150 ms). GitHub's runners measured 152–225 ms in
// WebKit and 198 ms in Chromium where the Mac measures 30–90 ms, so in CI the story guards at
// 300 ms in both browsers (owner's choice, s56); everywhere else it checks 150 ms.
const REDRAW_BOUND_MS = ci ? 300 : 150

const stories = (
  name: string,
  browser: 'chromium' | 'webkit',
  order: number,
  maxWorkers?: number,
): TestProjectInlineConfiguration => ({
  extends: true,
  define: { __REDRAW_BOUND_MS__: JSON.stringify(REDRAW_BOUND_MS) },
  plugins: [
    storybookTest({
      configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
      storybookScript: 'pnpm storybook --no-open',
    }),
  ],
  test: {
    name,
    sequence: { groupOrder: order },
    // The wait mode story follows a 100-stop part through ten seconds of real playback.
    testTimeout: 40_000,
    ...apiPort(browser === 'webkit' ? 1 : 0),
    ...(maxWorkers ? { maxWorkers } : {}),
    ...(browser === 'webkit' ? { globalSetup: ['./scripts/stories-webkit.mjs'] } : {}),
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(
        browser === 'webkit' && webkitEndpoint
          ? { connectOptions: { wsEndpoint: webkitEndpoint, exposeNetwork: '<loopback>' } }
          : browser === 'chromium'
            ? // Stories click with synthetic events, which are no user gesture: without this the
              // AudioContext never starts and nothing that plays can be checked (the wait mode
              // story follows the song through 100 stops). WebKit has no such switch.
              { launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } }
            : {},
      ),
      instances: [{ browser, name: `storybook (${browser})` }],
    },
  },
})

export default mergeConfig(
  viteConfig,
  defineConfig({
    // Only the import screen's hash worker imports hash-wasm, so Vite found it mid-run and reloaded
    // every open story ("Invalid hook call") on each run; pre-bundled, it is there from the start.
    optimizeDeps: { include: ['hash-wasm'] },
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'unit',
            environment: 'node',
            include: ['app/**/*.test.ts'],
          },
        },
        stories('storybook', 'chromium', 0),
        stories('storybook-webkit', 'webkit', 1, 1),
      ],
    },
  }),
)
