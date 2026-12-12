// PreToolUse (Bash): on a machine where the main checkout must stay on `dev` untouched
// (docs/steps/00-shared-context.md, "On the owner's Windows PC"), block git commands that change
// it and `uv sync` on its shared ML venv. Work happens in a worktree instead.
//
// Opt-in: active only when SPLITUNE_MAIN_CHECKOUT_READONLY=1, which belongs in the main checkout's
// own .claude/settings.local.json ("env"). Worktrees and other machines are unaffected.
// It reads the command text, so a script that runs git itself is not covered.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const { SPLITUNE_MAIN_CHECKOUT_READONLY: readOnly } = process.env
if (readOnly !== '1') process.exit(0)

const input = JSON.parse(readFileSync(0, 'utf8'))
const command = input.tool_input?.command ?? ''
const PATH = String.raw`(?:"([^"]+)"|'([^']+)'|(\S+))`

/** Git Bash writes D:/x as /d/x; Node on Windows needs the drive form. */
function toNative(path) {
  const drive = process.platform === 'win32' && path.match(/^\/([a-zA-Z])\/(.*)$/)
  return drive ? `${drive[1]}:/${drive[2]}` : path
}

function pick(match) {
  return toNative(match[1] ?? match[2] ?? match[3])
}

/** True when `start` is inside a main checkout (`.git` is a directory; in a worktree it is a file). */
function inMainCheckout(start) {
  for (let dir = start; ; dir = dirname(dir)) {
    const dotGit = join(dir, '.git')
    if (existsSync(dotGit)) return statSync(dotGit).isDirectory()
    if (dirname(dir) === dir) return false
  }
}

let cwd = toNative(input.cwd ?? process.cwd())
const cd = command.match(new RegExp(String.raw`^\s*cd\s+${PATH}\s*(?:&&|;)`))
if (cd) cwd = resolve(cwd, pick(cd))

const CHANGES =
  /^(commit|add|switch|checkout|stash|reset|clean|rebase|cherry-pick|revert|restore|rm|mv|am|apply)$/
const git = new RegExp(
  String.raw`\bgit((?:\s+-C\s+${PATH})?)(?:\s+-c\s+\S+)*\s+([a-z-]+)([^|;&]*)`,
  'g',
)
for (const call of command.matchAll(git)) {
  const dir = call[1] ? resolve(cwd, toNative(call[2] ?? call[3] ?? call[4])) : cwd
  const [verb, rest] = [call[5], call[6]]
  const changes = CHANGES.test(verb) || (/^(merge|pull)$/.test(verb) && !rest.includes('--ff-only'))
  if (changes && inMainCheckout(dir)) {
    console.error(
      `Blocked: \`git ${verb}\` in the main checkout ${dir}. It stays on dev; only \`git merge --ff-only origin/dev\` may change it. Create a worktree (skill /new-worktree) and run this there.`,
    )
    process.exit(2)
  }
}

if (/\buv\s+sync\b/.test(command) && inMainCheckout(cwd)) {
  console.error(
    'Blocked: `uv sync` in the main checkout would rebuild the shared ML venv (CUDA torch). Sync a worktree’s own venv instead: `cd services/ml && uv sync --extra cpu` inside the worktree.',
  )
  process.exit(2)
}
