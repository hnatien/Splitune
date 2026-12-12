// Stop: before Claude ends a turn with a changed working tree, run the fast tier of the golden
// check (`pnpm check fast`: Biome, check-db-access, check-ui-tokens, ruff; about 3 s). Exit 2 sends
// the failure back to Claude, which then fixes it. The full check is `pnpm check`.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
// Claude is already continuing because of this hook: do not loop.
if (input.stop_hook_active) process.exit(0)

// The checkout Claude is working in: the project directory stays at the session's start
// directory even after it moves into a worktree, so ask git from the current directory.
const here = input.cwd ?? process.cwd()
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: here, encoding: 'utf8' })
if (top.status !== 0) process.exit(0)
const cwd = top.stdout.trim()
const status = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' })
const changed = (status.stdout ?? '').split('\n').filter(Boolean)
// Nothing to check when the tree is clean or only Markdown changed.
if (!changed.some((line) => !/\.md"?$/.test(line))) process.exit(0)

const lint = spawnSync('pnpm check fast', { cwd, encoding: 'utf8', shell: true })
if (lint.status !== 0) {
  const output = `${lint.stdout ?? ''}${lint.stderr ?? ''}`.trim().split('\n')
  console.error(`pnpm check fast failed; fix it before finishing.\n${output.slice(-60).join('\n')}`)
  process.exit(2)
}
