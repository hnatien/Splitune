import { describe, expect, it, vi } from 'vitest'
import { loadStems } from './load-stems'

const channels = [
  { stemId: 'guitar', role: 'part' },
  { stemId: 'bass', role: 'stem' },
  { stemId: 'drums', role: 'stem' },
] as const
const bytes = new ArrayBuffer(4)

describe('loadStems', () => {
  const { signal } = new AbortController()

  it('asks twice more for a stem that did not come', async () => {
    const tries: Record<string, number> = {}
    const fetchStem = vi.fn(async (id: string) => {
      tries[id] = (tries[id] ?? 0) + 1
      if (id === 'bass' && tries[id] < 3) throw new Error('HTTP 503')
      return bytes
    })
    const inputs = await loadStems(channels, fetchStem, signal, 0)
    expect(inputs.map((input) => input.id)).toEqual(['guitar', 'bass', 'drums'])
    expect(tries).toEqual({ guitar: 1, bass: 3, drums: 1 })
  })

  it('goes on with what arrived', async () => {
    const fetchStem = vi.fn(async (id: string) => {
      if (id === 'bass') throw new Error('HTTP 404')
      return bytes
    })
    const inputs = await loadStems(channels, fetchStem, signal, 0)
    expect(inputs).toEqual([
      { id: 'guitar', role: 'part', bytes },
      { id: 'drums', role: 'stem', bytes },
    ])
    expect(fetchStem).toHaveBeenCalledTimes(5)
  })

  it('fails only when none arrived', async () => {
    const fetchStem = async () => {
      throw new Error('offline')
    }
    await expect(loadStems(channels, fetchStem, signal, 0)).rejects.toThrow('offline')
  })

  it('stops asking once another source is wanted', async () => {
    const abort = new AbortController()
    const fetchStem = vi.fn(async () => {
      abort.abort()
      throw new Error('aborted')
    })
    await expect(loadStems(channels.slice(0, 1), fetchStem, abort.signal, 0)).rejects.toThrow()
    expect(fetchStem).toHaveBeenCalledTimes(1)
  })
})
