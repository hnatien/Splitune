// `pnpm --filter @splitune/web lighthouse [lhci args…]`: Lighthouse CI (lighthouserc.json) with
// Playwright's Chromium, so no system Chrome is needed. The app gets the e2e suite's port, so a dev
// server on 3000 can stay up; these win over the server's own --env-file.
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'

const line = ['lhci', 'autorun', ...process.argv.slice(2)].join(' ')
const APP_URL = 'http://localhost:3100'
const env = {
  ...process.env,
  PORT: new URL(APP_URL).port,
  APP_URL,
  BETTER_AUTH_URL: APP_URL,
  CORS_ORIGINS: APP_URL,
  CHROME_PATH: process.env.CHROME_PATH ?? chromium.executablePath(),
}
const { status } = spawnSync(line, { stdio: 'inherit', shell: true, env })
process.exit(status ?? 1)
