// What the Windows scheduled task runs (`pnpm workers install`, 25-personal-mode.md §6): both
// production workers, restarted when they exit, each with its own rotating log. Both read
// .env.worker only, as the Mac's launchd agents do.
import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOGS_DIR } from './paths.mjs'
import { restartDelay, rotate } from './windows-task.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const envFile = join(root, '.env.worker')

const WORKERS = [
  {
    name: 'node-worker',
    cwd: join(root, 'apps/node-worker'),
    command: [process.execPath, `--env-file=${envFile}`, 'src/main.ts'],
  },
  {
    name: 'ml-worker',
    cwd: join(root, 'services/ml'),
    command: ['uv', 'run', '--no-sync', 'splitune-ml-worker'],
    env: { ML_MODE: 'local', SPLITUNE_ENV_FILE: envFile },
  },
]

/** Runs `worker` for good; `log(line)` and `wait(ms)` are arguments so that a test can stand in. */
export async function supervise(worker, { log, wait, keepRunning = () => true }) {
  let failures = 0
  while (keepRunning()) {
    const startedAt = Date.now()
    log(`starting ${worker.name}`)
    const code = await runOnce(worker, log)
    const next = restartDelay(failures, Date.now() - startedAt)
    failures = next.failures
    log(`${worker.name} exited (${code}); restarting in ${next.delayMs / 1000} s`)
    await wait(next.delayMs)
  }
}

function runOnce(worker, log) {
  const [command, ...args] = worker.command
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: worker.cwd,
      env: { ...process.env, ...worker.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8')
      stream.on('data', (text) => log(text.trimEnd()))
    }
    child.on('error', (error) => resolve(error.message))
    child.on('close', (code, signal) => resolve(code ?? signal))
  })
}

function fileLog(name) {
  const path = join(LOGS_DIR, `${name}.log`)
  return (text) => {
    if (!text) return
    rotate(path)
    appendFileSync(path, `${text}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(LOGS_DIR, { recursive: true })
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  for (const worker of WORKERS) void supervise(worker, { log: fileLog(worker.name), wait })
}
