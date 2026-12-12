// `pnpm check [fast|static|test]`: the one check that developers, the pre-merge hook, Claude's
// Stop hook and CI all run, so a green run means the same thing everywhere.
//   fast    lint only (about 3 s): the Stop hook
//   static  lock files, generated-file drift, lint, typecheck (about 30 s): CI job `static`, pre-merge hook
//   test    unit and integration tests (about 90 s; needs the compose stack): CI job `test`
//   (none)  static, then test: run this before calling work done
// Run from the repo root (`pnpm check` does). Every step runs even after one fails, so one run
// shows everything that is red; the exit code is 1 if any step failed.
import { spawnSync } from 'node:child_process'

const STATIC = [
  'uv lock --check --project services/ml/islands/torch',
  'uv lock --check --project services/ml/islands/onnx-cpu',
  'uv lock --check --project services/ml/islands/legacy',
  'pnpm contracts:check',
  'pnpm db:check',
  'pnpm lint',
  'pnpm typecheck',
]
const TIERS = {
  fast: ['pnpm lint'],
  static: STATIC,
  test: ['pnpm test'],
  all: [...STATIC, 'pnpm test'],
}

const tier = process.argv[2] ?? 'all'
const steps = TIERS[tier]
if (!steps) {
  console.error(`Unknown tier "${tier}". Use: pnpm check [${Object.keys(TIERS).join('|')}]`)
  process.exit(2)
}

const started = Date.now()
const failed = []
for (const step of steps) {
  console.log(`\n> ${step}`)
  const { status } = spawnSync(step, { stdio: 'inherit', shell: true })
  if (status !== 0) failed.push(step)
}
const seconds = Math.round((Date.now() - started) / 1000)
if (failed.length > 0) {
  console.error(
    `\ncheck (${tier}) FAILED in ${seconds} s at:\n${failed.map((s) => `  ${s}`).join('\n')}`,
  )
  process.exit(1)
}
console.log(`\ncheck (${tier}) passed in ${seconds} s`)
