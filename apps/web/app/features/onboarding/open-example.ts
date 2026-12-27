import type { Instrument } from '@splitune/contracts'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { z } from 'zod'
import { client } from '@/lib/api'
import type { PracticeSearch } from '../practice/practice-context'
import { examplePractice } from './defaults'
import type { ExampleSong } from './examples'
import { guestStore } from './guest-store'

// Opens an example song on practice (27 §3.3, 13 §1): from a press on
// /start's shelf or Change's. A visitor practises it on the device; a signed-in learner gets it as a song
// in their library first. The song and the instrument ride in practice's URL, so Back
// and reload keep them.

type InstrumentName = z.infer<typeof Instrument>

export interface ExampleChoice {
  example: ExampleSong
  /** The shelf it was picked from. */
  instrument: InstrumentName
}

/** Practice's search for an example: its loop, speed, mix and level, then the choice. */
export type ExampleSearch = PracticeSearch & {
  example: string
  instrument: InstrumentName
}

export function exampleSearch({ example, instrument }: ExampleChoice): ExampleSearch {
  return {
    ...examplePractice(example, instrument),
    example: example.id,
    instrument,
  }
}

/**
 * What the visitor plays and when they first arrived (time to the first slowed loop, 16 §2), for
 * the guide's events and the claim.
 */
async function remember(instrument: InstrumentName) {
  const [profile] = await guestStore.all('profile')
  await guestStore.put('profile', {
    id: 'me',
    instrument,
    landedAt: profile?.landedAt ?? Date.now(),
  })
}

export function useOpenExample(signedIn: boolean) {
  const navigate = useNavigate()
  const go = (songId: string, choice: ExampleChoice) =>
    navigate({ to: '/songs/$songId/practice', params: { songId }, search: exampleSearch(choice) })
  const claim = useMutation({
    mutationFn: (choice: ExampleChoice) =>
      client.examples.claim({
        id: choice.example.id,
        instrument: choice.instrument,
        loops: [],
        sessions: [],
        attempts: [],
        corrections: [],
      }),
    onSuccess: ({ song_id }, choice) => go(song_id, choice),
  })
  return {
    pending: claim.isPending,
    failed: claim.isError,
    open: (choice: ExampleChoice) => {
      if (signedIn) {
        claim.mutate(choice)
        return
      }
      // This only feeds the guide's events and a later claim: practice opens either way.
      const onward = () => go(choice.example.song.id, choice)
      void remember(choice.instrument).then(onward, onward)
    },
  }
}
