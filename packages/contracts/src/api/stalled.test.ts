import { describe, expect, it } from 'vitest'
import { analysisStalled, STALLED_AFTER_MS } from './stalled.ts'

const START = Date.parse('2026-12-23T10:00:00Z')
const run = {
  status: 'running' as const,
  created_at: '2026-12-23T09:00:00Z',
  stages: {
    decode: {
      status: 'done' as const,
      started_at: '2026-12-23T09:58:00Z',
      finished_at: '2026-12-23T09:59:00Z',
    },
    beats: { status: 'running' as const, started_at: '2026-12-23T10:00:00Z' },
    finalize: { status: 'pending' as const },
  },
}

describe('analysisStalled', () => {
  it('counts 30 minutes from the last stage change, not from the start', () => {
    expect(analysisStalled(run, START + STALLED_AFTER_MS - 1)).toBe(false)
    expect(analysisStalled(run, START + STALLED_AFTER_MS)).toBe(true)
  })

  it('leaves alone a run that has not started, has ended, or waits for an offline worker', () => {
    const late = START + 2 * STALLED_AFTER_MS
    expect(analysisStalled({ ...run, status: 'queued' }, late)).toBe(false)
    expect(analysisStalled({ ...run, status: 'done' }, late)).toBe(false)
    expect(analysisStalled({ ...run, waiting_for: 'python' }, late)).toBe(false)
  })
})
