import { homedir } from 'node:os'
import { join } from 'node:path'

export const LOGS_DIR =
  process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'Splitune/Logs')
    : join(homedir(), 'Library/Logs/Splitune')
