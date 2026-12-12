// PreToolUse (Edit|Write): generated files change through their generator, never by hand.
// Exit 2 blocks the edit and shows Claude the command to run instead.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CONTRACTS = 'pnpm contracts:gen (after editing the Zod source in packages/contracts/src)'
const RULES = [
  [/\/packages\/contracts\/schema\//, CONTRACTS],
  [/\/contracts\/_generated\.py$/, CONTRACTS],
  [/\/packages\/music-core\/golden\//, 'pnpm --filter @splitune/music-core golden:update'],
  [/\/packages\/db\/migrations\/meta\//, 'pnpm --filter @splitune/db generate'],
  [/\/apps\/web\/app\/(paraglide\/|routeTree\.gen\.ts$)/, 'pnpm --filter @splitune/web generate'],
]

const input = JSON.parse(readFileSync(0, 'utf8'))
const file = input.tool_input?.file_path
if (!file) process.exit(0)

const path = resolve(input.cwd ?? process.cwd(), file).replaceAll('\\', '/')
const rule = RULES.find(([pattern]) => pattern.test(path))
if (rule) {
  console.error(`${path} is generated; do not edit it by hand. Regenerate it with: ${rule[1]}`)
  process.exit(2)
}
