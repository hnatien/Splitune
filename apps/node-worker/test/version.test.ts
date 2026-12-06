import { describe, expect, it } from 'vitest'
import { codeVersion, WORKER_VERSION } from '../src/worker.ts'

describe('worker version', () => {
  it('is the checkout commit, so the heartbeat names the running code', () => {
    expect(codeVersion()).toMatch(/^[0-9a-f]{12}$/)
    expect(WORKER_VERSION).toBe(codeVersion())
  })
})
