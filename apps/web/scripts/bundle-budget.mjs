// Practice route JS budget (10-web-app-architecture.md §9: ≤ 360 KB gzip, alphaTab and WASM
// excluded; 300 KB until step 15's product events, 302 KB until the owner raised it on 2026-10-24
// during step 18b, 310 KB until they raised it again during step 18c, 320 KB until they raised it
// on 2026-12-21 after the Practice and Fix mode redesign): the entry
// chunk plus the practice route's chunk and every chunk they import statically, gzip-compressed, from the production build in .output/public/assets.
// Reports by default; `--enforce` fails over budget (enforced from step 12, when the practice
// screen exists).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const BUDGET_BYTES = 360 * 1024
const ASSETS = fileURLToPath(new URL('../.output/public/assets/', import.meta.url))
const IMPORT = /(?:import|from)\s*["']\.\/([^"']+\.js)["']/g

const chunks = readdirSync(ASSETS).filter((name) => name.endsWith('.js'))
// Every chunk with the prefix: a route can build to more than one (its component, its error
// component), and taking the first by name would measure whichever hash sorts first.
const findAll = (prefix) => {
  const matches = chunks.filter((name) => name.startsWith(prefix))
  if (matches.length === 0) {
    throw new Error(`no chunk starting with ${prefix} in ${ASSETS} — build the app first`)
  }
  return matches
}

const seen = new Set()
const visit = (name) => {
  if (seen.has(name)) return
  seen.add(name)
  for (const [, dep] of readFileSync(join(ASSETS, name), 'utf8').matchAll(IMPORT)) visit(dep)
}
for (const name of [...findAll('index-'), ...findAll('_songId.practice-')]) visit(name)

const sizes = [...seen].map((name) => ({
  name,
  gzip: gzipSync(readFileSync(join(ASSETS, name))).length,
}))
const total = sizes.reduce((sum, chunk) => sum + chunk.gzip, 0)
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`
for (const chunk of sizes.sort((a, b) => b.gzip - a.gzip)) {
  process.stdout.write(`${kb(chunk.gzip).padStart(9)}  ${chunk.name}\n`)
}
const over = total > BUDGET_BYTES
process.stdout.write(
  `practice route JS: ${kb(total)} gzip of ${kb(BUDGET_BYTES)} budget${over ? ' — OVER BUDGET' : ''}\n`,
)
if (over && process.argv.includes('--enforce')) process.exit(1)
