import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Clip } from './clip-saver'
import type { Trainer } from './ladder'

const create = vi.fn()
const update = vi.fn()
const KEY = ['loops', 'song']
vi.mock('@/lib/api', () => ({
  client: { loops: { create, update } },
  orpc: { loops: { list: { queryKey: () => KEY } } },
}))

const { createClipSaver } = await import('./clip-saver')

const BARS = { start_bar: 4, start_beat: 1, end_bar: 5, end_beat: 4, start_s: 10, end_s: 15 }
const SETTINGS = { count_in_bars: 1, rest_between: 'none' as const }
const clip = (id: string, patch: Partial<Clip> = {}): Clip => ({
  id,
  song_id: 'song',
  name: null,
  ...BARS,
  ...SETTINGS,
  trainer: null,
  best_clean_tempo_pct: null,
  created_at: '2026-10-22T10:00:00Z',
  ...patch,
})
const trainerAt = (current_pct: number) => ({ start_pct: 70, current_pct }) as Trainer

function setup(items: Clip[] = []) {
  const queryClient = new QueryClient()
  queryClient.setQueryData(KEY, { items })
  const looped: (string | null)[] = []
  let trainer: Trainer | null = null
  const saver = createClipSaver('song', queryClient, {
    trainer: () => trainer,
    onClip: (id) => looped.push(id),
  })
  return {
    saver,
    looped,
    climb: (next: Trainer | null) => {
      trainer = next
    },
    listed: () => queryClient.getQueryData<{ items: Clip[] }>(KEY)?.items,
  }
}

/** A new clip that is on its way until the function is called with it. */
function creating() {
  let arrive: (saved: Clip) => void = () => undefined
  create.mockReturnValue(new Promise<Clip>((resolve) => (arrive = resolve)))
  return (saved: Clip) => arrive(saved)
}

describe('the clip a loop is kept in', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    create.mockReset().mockResolvedValue(clip('new'))
    update.mockReset().mockImplementation(async ({ loop_id }) => clip(loop_id))
  })
  afterEach(() => vi.useRealTimers())

  it('saves the last of quick changes once, as a new clip with the player’s settings', async () => {
    const { saver, looped } = setup()
    saver.saveLoop(() => ({ ...BARS, end_bar: 9 }), SETTINGS)
    await vi.advanceTimersByTimeAsync(400)
    expect(create).not.toHaveBeenCalled()
    saver.saveLoop(() => BARS, { count_in_bars: 2, rest_between: 'bar' })
    await vi.advanceTimersByTimeAsync(500)
    expect(create.mock.calls).toEqual([
      [{ id: 'song', ...BARS, count_in_bars: 2, rest_between: 'bar' }],
    ])
    expect(looped).toEqual(['new'])
  })

  it('reuses the unnamed clip being looped, and never a named one', async () => {
    const { saver } = setup([clip('unnamed'), clip('riff', { name: 'Riff' })])
    saver.select('unnamed')
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    expect(update.mock.calls).toEqual([[{ id: 'song', loop_id: 'unnamed', ...BARS }]])
    saver.select('riff')
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    expect(create).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('drops a loop still to be saved when a clip is picked', async () => {
    const { saver, looped } = setup([clip('riff', { name: 'Riff' })])
    saver.saveLoop(() => BARS, SETTINGS)
    saver.select('riff')
    await vi.advanceTimersByTimeAsync(1000)
    expect(create).not.toHaveBeenCalled()
    expect(looped).toEqual(['riff'])
  })

  it('drops a loop cleared before it was saved, or while it is', async () => {
    const { saver, looped } = setup()
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(200)
    saver.select(null)
    await vi.advanceTimersByTimeAsync(1000)
    expect(create).not.toHaveBeenCalled()
    const arrive = creating()
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    saver.select(null)
    arrive(clip('new'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(looped).toEqual([null, null])
    // The next loop is a clip of its own.
    create.mockResolvedValue(clip('next'))
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    expect(create).toHaveBeenCalledTimes(2)
    expect(looped).toEqual([null, null, 'next'])
  })

  it('makes one clip of a loop changed while its first save is on its way', async () => {
    const { saver, listed } = setup([clip('riff', { name: 'Riff' })])
    saver.select('riff')
    const arrive = creating()
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    saver.saveLoop(() => ({ ...BARS, end_bar: 7 }), SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    saver.saveLoop(() => ({ ...BARS, end_bar: 8 }), SETTINGS)
    arrive(clip('new'))
    await vi.advanceTimersByTimeAsync(0)
    expect(listed()?.map((c) => c.id)).toEqual(['riff', 'new'])
    await vi.advanceTimersByTimeAsync(500)
    expect(create).toHaveBeenCalledTimes(1)
    expect(update.mock.calls).toEqual([
      [{ id: 'song', loop_id: 'new', ...BARS, end_bar: 7 }],
      [{ id: 'song', loop_id: 'new', ...BARS, end_bar: 8 }],
    ])
  })

  it('tries a new clip again when its first save failed', async () => {
    const { saver, looped } = setup()
    create.mockRejectedValueOnce(new TypeError('offline'))
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    expect(create).toHaveBeenCalledTimes(2)
    expect(looped).toEqual(['new'])
  })

  it('keeps what is set on a loop on its way for its own clip, not the one before', async () => {
    const { saver, climb } = setup([clip('riff', { name: 'Riff' })])
    saver.select('riff')
    const arrive = creating()
    saver.saveLoop(() => BARS, SETTINGS)
    saver.saveSettings({ count_in_bars: 2 })
    await vi.advanceTimersByTimeAsync(500)
    expect(create.mock.calls[0]?.[0]).toMatchObject({ count_in_bars: 2, rest_between: 'none' })
    saver.saveSettings({ rest_between: 'bar' })
    climb(trainerAt(75))
    saver.saveLadder()
    await vi.advanceTimersByTimeAsync(300)
    expect(update).not.toHaveBeenCalled()
    arrive(clip('new', { count_in_bars: 2 }))
    await vi.advanceTimersByTimeAsync(300)
    expect(update.mock.calls).toEqual([
      [{ id: 'song', loop_id: 'new', count_in_bars: 2, rest_between: 'bar' }],
      [{ id: 'song', loop_id: 'new', trainer: trainerAt(75) }],
    ])
  })

  it('leaves a clip as it was once it is named, before the list says so', async () => {
    const { saver } = setup([clip('a')])
    saver.select('a')
    const naming = saver.name('Riff')
    saver.saveLoop(() => BARS, SETTINGS)
    await naming
    await vi.advanceTimersByTimeAsync(500)
    expect(update.mock.calls).toEqual([[{ id: 'song', loop_id: 'a', name: 'Riff' }]])
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('keeps the ladder until the loop’s clip has an id, then saves where it stands', async () => {
    const { saver, climb } = setup()
    const arrive = creating()
    saver.saveLoop(() => BARS, SETTINGS)
    climb(trainerAt(70))
    saver.saveLadder()
    await vi.advanceTimersByTimeAsync(2000)
    expect(update).not.toHaveBeenCalled()
    climb(trainerAt(75))
    arrive(clip('new'))
    await vi.advanceTimersByTimeAsync(300)
    expect(update.mock.calls).toEqual([[{ id: 'song', loop_id: 'new', trainer: trainerAt(75) }]])
  })

  it('shows a saved ladder on the clip without reading the clips again', async () => {
    const { saver, climb, listed } = setup([clip('a'), clip('b')])
    update.mockResolvedValue(clip('a', { trainer: trainerAt(80) }))
    climb(trainerAt(80))
    saver.select('a')
    saver.saveLadder()
    await vi.advanceTimersByTimeAsync(300)
    expect(listed()?.map((c) => c.trainer)).toEqual([trainerAt(80), null])
  })

  it('saves a setting on the clip being looped and in the list, and nowhere without one', () => {
    const { saver, listed } = setup([clip('a')])
    saver.saveSettings({ rest_between: 'bar' })
    expect(update).not.toHaveBeenCalled()
    saver.select('a')
    saver.saveSettings({ rest_between: 'bar' })
    expect(update.mock.calls).toEqual([[{ id: 'song', loop_id: 'a', rest_between: 'bar' }]])
    expect(listed()).toEqual([clip('a', { rest_between: 'bar' })])
  })

  it('stays quiet when a save fails, but says so of a name', async () => {
    const { saver, looped } = setup([clip('a')])
    create.mockRejectedValue(new TypeError('offline'))
    update.mockRejectedValue(new TypeError('offline'))
    saver.saveLoop(() => BARS, SETTINGS)
    await vi.advanceTimersByTimeAsync(500)
    expect(looped).toEqual([])
    saver.select('a')
    saver.saveSettings({ count_in_bars: 0 })
    saver.saveLadder()
    await vi.advanceTimersByTimeAsync(300)
    await expect(saver.name('Riff')).rejects.toThrow('offline')
  })
})
