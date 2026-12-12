// `node scripts/with-env.mjs NAME=value … <command> [args…]`: runs a package script's command with
// extra environment variables on every OS (cmd.exe, which runs package scripts on Windows, has no
// `NAME=value command` form).
import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)
const env = { ...process.env }
while (/^[A-Z_][A-Z0-9_]*=/.test(args[0] ?? '')) {
  const [name, ...value] = (args.shift() ?? '').split('=')
  env[name] = value.join('=')
}
// One command line for the shell, which finds the tool in node_modules/.bin; arguments that pnpm
// passed through with spaces in them are quoted again.
const line = args.map((arg) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg)).join(' ')
const { status } = spawnSync(line, { stdio: 'inherit', shell: true, env })
process.exit(status ?? 1)
