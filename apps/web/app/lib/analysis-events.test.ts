import type { Analysis } from '@splitune/contracts'
import { environmentManager, QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

type AnalysisData = z.infer<typeof Analysis>

const get = vi.fn()
vi.mock('@/lib/api', () => ({
  errorCode: (error: { code?: string }) => error?.code,
  orpc: {
    analyses: {
      get: {
        queryOptions: ({ input }: { input: { id: string } }) => ({
          queryKey: ['analysis', input.id],
          queryFn: () => get(input.id),
          retry: false,
        }),
      },
    },
  },
}))

const { followQuery, newsBetween, pollInterval } = await import('./analysis-events')

const analysis = (
  stages: Record<string, string>,
  status: AnalysisData['status'] = 'running',
  id = 'a',
) =>
  ({
    id,
    status,
    stages: Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, { status: v }])),
  }) as AnalysisData

describe('newsBetween (26 §13)', () => {
  it('names the stages that finished between two looks, in the order a learner meets them', () => {
    const before = analysis({ separate: 'running', beats: 'running', decode: 'done' })
    const after = analysis({ separate: 'failed', beats: 'done', decode: 'done' })
    expect(newsBetween(before, after)).toEqual({
      stages: [
        { stage: 'beats', failed: false },
        { stage: 'separate', failed: true },
      ],
    })
  })

  it('has no news on a first look, for another analysis, or when nothing moved', () => {
    const now = analysis({ decode: 'done', beats: 'running' })
    expect(newsBetween(undefined, now)).toBeUndefined()
    expect(newsBetween(analysis({ decode: 'pending' }, 'running', 'b'), now)).toBeUndefined()
    expect(newsBetween(now, now)).toBeUndefined()
  })

  it('says nothing of a part that is not in the song, nor of a retired stage', () => {
    expect(
      newsBetween(
        analysis({ 'notes.piano': 'pending', sections: 'pending', tag: 'running' }),
        analysis({ 'notes.piano': 'skipped', sections: 'failed', tag: 'done' }),
      ),
    ).toBeUndefined()
  })

  it('says how the run ended: a failed or stopped one is not "finished"', () => {
    const before = analysis({ finalize: 'running' })
    const ended = (status: AnalysisData['status']) =>
      newsBetween(before, analysis({ finalize: 'done' }, status))?.ended
    expect(ended('done')).toBe('finished')
    expect(ended('partial')).toBe('finished')
    expect(ended('failed')).toBe('failed')
    expect(ended('cancelled')).toBe('failed')
    expect(ended('running')).toBeUndefined()
  })
})

describe('following an analysis (04)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Without a window the observer takes this for a server render, which never refetches.
    environmentManager.setIsServer(() => false)
    get.mockReset()
  })
  afterEach(() => {
    environmentManager.setIsServer(() => true)
    vi.useRealTimers()
  })

  const follow = () => {
    const start = Date.now()
    const client = new QueryClient()
    const observer = new QueryObserver(
      client,
      followQuery('a', () => start),
    )
    const stop = observer.subscribe(() => undefined)
    return () => {
      stop()
      client.clear()
    }
  }

  it('asks every 3 s for a minute, then every 10 s', async () => {
    expect([pollInterval(0), pollInterval(59_999), pollInterval(60_000)]).toEqual([
      3_000, 3_000, 10_000,
    ])
    get.mockResolvedValue(analysis({ beats: 'running' }))
    const stop = follow()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(get).toHaveBeenCalledTimes(20)
    await vi.advanceTimersByTimeAsync(4_000)
    const after = get.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(get).toHaveBeenCalledTimes(after + 3)
    stop()
  })

  it('asks once for a finished analysis, and stops when a running one ends', async () => {
    get.mockResolvedValue(analysis({ finalize: 'done' }, 'done'))
    let stop = follow()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(get).toHaveBeenCalledTimes(1)
    stop()

    get.mockReset()
    get.mockResolvedValueOnce(analysis({ finalize: 'running' }))
    get.mockResolvedValue(analysis({ finalize: 'done' }, 'done'))
    stop = follow()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(get).toHaveBeenCalledTimes(2)
    stop()
  })

  it('goes on after a dropped connection, but not for an analysis that is gone', async () => {
    get.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    get.mockResolvedValue(analysis({ finalize: 'done' }, 'done'))
    let stop = follow()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(get).toHaveBeenCalledTimes(2)
    stop()

    get.mockReset()
    get.mockRejectedValue(Object.assign(new Error('gone'), { code: 'not_found' }))
    stop = follow()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(get).toHaveBeenCalledTimes(1)
    stop()
  })
})
