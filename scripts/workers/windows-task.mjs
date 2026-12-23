// The Windows half of `pnpm workers`: the scheduled task's definition, the log files and the
// restart delay of `supervise.mjs`.
import { existsSync, renameSync, rmSync, statSync } from 'node:fs'
import { escapeXml } from './plist.mjs'

export const TASK_NAME = 'Splitune workers'

/** Task Scheduler XML: at the user's sign-in, one instance, no time limit, also on battery. The
 * supervisor restarts the workers; RestartOnFailure restarts the supervisor. conhost --headless
 * runs it without a console window. */
export function renderTask({ user, node, script, root }) {
  const action = `--headless "${node}" "${script}"`
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Splitune production workers (docs/specs/25-personal-mode.md 6)</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${escapeXml(user)}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${escapeXml(user)}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
    <RestartOnFailure>
      <Interval>PT1M</Interval>
      <Count>999</Count>
    </RestartOnFailure>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>conhost.exe</Command>
      <Arguments>${escapeXml(action)}</Arguments>
      <WorkingDirectory>${escapeXml(root)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`
}

const LOG_BYTES = 10 * 1024 * 1024
const LOG_FILES = 5

/** worker.log → worker.log.1 → … once it is `bytes` long; the oldest goes. */
export function rotate(path, { bytes = LOG_BYTES, files = LOG_FILES } = {}) {
  if (!existsSync(path) || statSync(path).size < bytes) return false
  rmSync(`${path}.${files - 1}`, { force: true })
  for (let i = files - 2; i >= 1; i--) {
    if (existsSync(`${path}.${i}`)) renameSync(`${path}.${i}`, `${path}.${i + 1}`)
  }
  renameSync(path, `${path}.1`)
  return true
}

const HEALTHY_MS = 10 * 60_000

/** 5 s, doubling to 5 min while a worker keeps dying; 5 s again after ten healthy minutes. */
export function restartDelay(failures, ranMs) {
  const count = ranMs >= HEALTHY_MS ? 0 : failures
  return { failures: count + 1, delayMs: Math.min(5000 * 2 ** count, 300_000) }
}
