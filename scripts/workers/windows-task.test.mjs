import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { supervise } from './supervise.mjs'
import { renderTask, restartDelay, rotate } from './windows-task.mjs'

describe('renderTask', () => {
  it('starts the supervisor at sign-in, quoting and escaping its paths', () => {
    const xml = renderTask({
      user: 'PC\\me',
      node: 'C:\\Program Files\\nodejs\\node.exe',
      script: 'D:\\R&D\\scripts\\workers\\supervise.mjs',
      root: 'D:\\R&D',
    })
    expect(xml).toContain('<UserId>PC\\me</UserId>')
    expect(xml).toContain(
      '--headless &quot;C:\\Program Files\\nodejs\\node.exe&quot; &quot;D:\\R&amp;D\\scripts\\workers\\supervise.mjs&quot;',
    )
    expect(xml).toContain('<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>')
  })
})

describe('restartDelay', () => {
  it('backs off while a worker keeps dying, and starts over after a healthy run', () => {
    const delays = []
    let failures = 0
    for (let i = 0; i < 8; i++) {
      const next = restartDelay(failures, 1000)
      failures = next.failures
      delays.push(next.delayMs / 1000)
    }
    expect(delays).toEqual([5, 10, 20, 40, 80, 160, 300, 300])
    expect(restartDelay(failures, 11 * 60_000)).toEqual({ failures: 1, delayMs: 5000 })
  })
})

describe('log files and restarts', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'splitune-workers-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('keeps a fixed number of log files', () => {
    const path = join(dir, 'ml-worker.log')
    for (const text of ['first', 'second', 'third', 'fourth']) {
      writeFileSync(path, text)
      expect(rotate(path, { bytes: 5, files: 3 })).toBe(true)
    }
    expect(existsSync(path)).toBe(false)
    expect(readFileSync(`${path}.1`, 'utf8')).toBe('fourth')
    expect(readFileSync(`${path}.2`, 'utf8')).toBe('third')
    expect(existsSync(`${path}.3`)).toBe(false)
    writeFileSync(path, 'ab')
    expect(rotate(path, { bytes: 5, files: 3 })).toBe(false)
  })

  it('starts a worker again when it exits, and logs what it printed', async () => {
    const lines = []
    const waits = []
    const worker = {
      name: 'w',
      cwd: dir,
      command: [process.execPath, '-e', 'console.log("hello " + process.env.X); process.exit(3)'],
      env: { X: 'there' },
    }
    await supervise(worker, {
      log: (line) => lines.push(line),
      wait: async (ms) => void waits.push(ms),
      keepRunning: () => waits.length < 2,
    })
    expect(waits).toEqual([5000, 10_000])
    expect(lines.filter((l) => l === 'hello there')).toHaveLength(2)
    expect(lines).toContain('w exited (3); restarting in 5 s')
  })
})
