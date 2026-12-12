// PostToolUse (Edit|Write): format the file Claude just wrote, so `pnpm lint` never fails on layout.
// Formatting only (no lint fixes): an auto-fix could remove an import that the next edit uses.
// PostToolUse cannot block; exit 2 only shows Claude the formatter's error (a syntax error, usually).
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8'))
const base = input.cwd ?? process.cwd()
const file = input.tool_input?.file_path && resolve(base, input.tool_input.file_path)
if (!file || !existsSync(file)) process.exit(0)

// The checkout that holds the file (a worktree has its own node_modules and venv).
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: dirname(file),
  encoding: 'utf8',
})
if (top.status !== 0) process.exit(0)
const root = top.stdout.trim()

const ext = extname(file)
let run
if (/^\.(ts|tsx|js|jsx|mjs|cjs|json|jsonc|css)$/.test(ext)) {
  const biome = join(root, 'node_modules/@biomejs/biome/bin/biome')
  if (!existsSync(biome)) process.exit(0)
  const args = [biome, 'format', '--write', '--no-errors-on-unmatched', file]
  run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
} else if (ext === '.py' && existsSync(join(root, 'services/ml/.venv'))) {
  const args = ['run', '--no-sync', 'ruff', 'format', '--quiet', file]
  run = spawnSync('uv', args, { cwd: join(root, 'services/ml'), encoding: 'utf8' })
}
if (run && run.status !== 0) {
  console.error(`${run.stdout ?? ''}${run.stderr ?? ''}`.trim().slice(-2000))
  process.exit(2)
}
