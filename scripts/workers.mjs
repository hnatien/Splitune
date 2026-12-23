// `pnpm workers <install|restart|status|uninstall>`: this machine's production workers (node-worker
// and ml-worker), started at login, restarted on crash, with log files (25-personal-mode.md §6): two
// launchd agents of the signed-in user on a Mac, one scheduled task on Windows. Both workers read
// .env.worker only, so they are the only processes here that reach production.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOGS_DIR } from './workers/paths.mjs'
import { renderPlist } from './workers/plist.mjs'
import { renderTask, TASK_NAME } from './workers/windows-task.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const home = homedir()
const AGENTS_DIR = join(home, 'Library/LaunchAgents')
const ENV_FILE = join(root, '.env.worker')
const DOMAIN = `gui/${userInfo().uid}`
const AGENTS = [
  { label: 'com.splitune.node-worker', template: 'apps/node-worker/deploy' },
  { label: 'com.splitune.ml-worker', template: 'services/ml/deploy' },
]

const plistPath = (label) => join(AGENTS_DIR, `${label}.plist`)
const loaded = (label) =>
  spawnSync('launchctl', ['print', `${DOMAIN}/${label}`], { stdio: 'ignore' }).status === 0
const launchctl = (...args) => execFileSync('launchctl', args, { stdio: 'inherit' })

function install() {
  if ((statSync(ENV_FILE).mode & 0o077) !== 0) {
    throw new Error('.env.worker is readable by other users: run `chmod 600 .env.worker`')
  }
  mkdirSync(AGENTS_DIR, { recursive: true })
  mkdirSync(LOGS_DIR, { recursive: true })
  for (const { label, template } of AGENTS) {
    const source = readFileSync(join(root, template, `${label}.plist`), 'utf8')
    const plist = renderPlist(source, { REPO: root, USER_HOME: home, NODE: process.execPath })
    if (loaded(label)) launchctl('bootout', `${DOMAIN}/${label}`)
    writeFileSync(plistPath(label), plist)
    launchctl('bootstrap', DOMAIN, plistPath(label))
    console.log(`${label}: installed, logs in ${LOGS_DIR}`)
  }
}

function restart() {
  for (const { label } of AGENTS) launchctl('kickstart', '-k', `${DOMAIN}/${label}`)
}

function status() {
  for (const { label } of AGENTS) {
    if (!loaded(label)) {
      console.log(`${label}: not installed`)
      continue
    }
    const info = execFileSync('launchctl', ['print', `${DOMAIN}/${label}`], { encoding: 'utf8' })
    const field = (name) => info.match(new RegExp(`^\\s*${name} = (.+)$`, 'm'))?.[1] ?? '-'
    console.log(
      `${label}: ${field('state')}, pid ${field('pid')}, runs ${field('runs')}, last exit ${field('last exit code')}`,
    )
  }
}

function uninstall() {
  for (const { label } of AGENTS) {
    if (loaded(label)) launchctl('bootout', `${DOMAIN}/${label}`)
    rmSync(plistPath(label), { force: true })
    console.log(`${label}: removed`)
  }
}

const schtasks = (...args) => execFileSync('schtasks', args, { stdio: 'inherit' })
const taskExists = () =>
  spawnSync('schtasks', ['/Query', '/TN', TASK_NAME], { stdio: 'ignore' }).status === 0

const windows = {
  install() {
    mkdirSync(LOGS_DIR, { recursive: true })
    const xml = join(tmpdir(), `splitune-workers-${process.pid}.xml`)
    const task = renderTask({
      user: `${process.env.USERDOMAIN}\\${process.env.USERNAME}`,
      node: process.execPath,
      script: join(root, 'scripts/workers/supervise.mjs'),
      root,
    })
    // Task Scheduler reads UTF-16 with a byte order mark.
    writeFileSync(xml, `\ufeff${task}`, 'utf16le')
    try {
      if (taskExists()) windows.stop()
      schtasks('/Create', '/TN', TASK_NAME, '/XML', xml, '/F')
    } finally {
      rmSync(xml, { force: true })
    }
    schtasks('/Run', '/TN', TASK_NAME)
    console.log(`logs in ${LOGS_DIR}`)
  },
  // Not /End's fault if the task is not running: it only fails to stop nothing.
  stop: () => spawnSync('schtasks', ['/End', '/TN', TASK_NAME], { stdio: 'ignore' }),
  restart() {
    windows.stop()
    schtasks('/Run', '/TN', TASK_NAME)
  },
  status() {
    if (!taskExists()) console.log('not installed')
    else schtasks('/Query', '/TN', TASK_NAME, '/V', '/FO', 'LIST')
  },
  uninstall() {
    if (!taskExists()) return
    windows.stop()
    schtasks('/Delete', '/TN', TASK_NAME, '/F')
  },
}

const { stop: _, ...windowsCommands } = windows
const commands =
  process.platform === 'win32' ? windowsCommands : { install, restart, status, uninstall }
const command = commands[process.argv[2] ?? '']
if (!command) {
  console.error('usage: pnpm workers <install|restart|status|uninstall>')
  process.exit(2)
}
if (process.argv[2] === 'install' && !existsSync(ENV_FILE)) {
  throw new Error('.env.worker is missing: copy .env.worker.example and fill it in first')
}
command()
