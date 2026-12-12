// `pnpm --filter @splitune/web lighthouse [lhci args…]`: Lighthouse CI (lighthouserc.json) with
// Playwright's Chromium, so no system Chrome is needed.
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'

const line = ['lhci', 'autorun', ...process.argv.slice(2)].join(' ')
const env = { ...process.env, CHROME_PATH: chromium.executablePath() }
const { status } = spawnSync(line, { stdio: 'inherit', shell: true, env })
process.exit(status ?? 1)
