import { describe, expect, it } from 'vitest'
import type { ApiClient } from '@/lib/api'
import type { ExampleSong } from './examples'
import { guestProcedures } from './guest-link'
import { createGuestStore } from './guest-store'

const ID = '00000000-0000-4000-8000-000000000001'
const example = {
  song: { id: ID, instrument: 'guitar', player_state: {}, artefacts: [], latest_analysis: null },
} as unknown as ExampleSong

describe('a visitor’s example song', () => {
  it('keeps the part it was left on, and each save keeps the other’s', async () => {
    const guest = guestProcedures([example], createGuestStore(undefined))
    const call = (procedure: string, input: object) =>
      guest.call(['songs', procedure], { id: ID, ...input }, {} as ApiClient)

    expect(await call('get', {})).toMatchObject({ instrument: 'guitar', player_state: {} })
    await call('update', { instrument: 'bass' })
    await call('update', { player_state: { position_s: 12 } })
    expect(await call('get', {})).toMatchObject({
      instrument: 'bass',
      player_state: { position_s: 12 },
    })
    await call('update', { instrument: 'drums' })
    expect(await call('get', {})).toMatchObject({
      instrument: 'drums',
      player_state: { position_s: 12 },
    })
  })
})
