import type { Instrument, Level } from '@splitune/contracts'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { z } from 'zod'
import { client } from '@/lib/api'
import { usePracticeDefaults } from '@/lib/display-store'
import type { PracticeSearch } from '../practice/practice-context'
import { examplePractice, startingSpeed } from './defaults'
import type { ExampleSong } from './examples'
import { guestStore } from './guest-store'

// Opens an example song on practice (27 §3.3, 13 §1): from /start's "Play this", and from the
// guide's Change sheet. A visitor practises it on the device; a signed-in learner gets it as a song
// in their library first. The answers ride in practice's URL, so Back and reload keep them.

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

export interface ExampleChoice {
  example: ExampleSong
  instrument: InstrumentName
  level: LevelName
}

/** Practice's search for an example: its loop, speed, mix and level, then the answers. */
export type ExampleSearch = PracticeSearch & {
  example: string
  instrument: InstrumentName
  played: LevelName
}

export function exampleSearch({ example, instrument, level }: ExampleChoice): ExampleSearch {
  return {
    ...examplePractice(example, instrument, level),
    example: example.id,
    instrument,
    played: level,
  }
}

/**
 * The visitor's answers and when they first arrived (time to the first slowed loop, 16 §2), for
 * the guide's events and the claim.
 */
async function rememberAnswers(instrument: InstrumentName, level: LevelName) {
  const [profile] = await guestStore.all('profile')
  await guestStore.put('profile', {
    id: 'me',
    instrument,
    level,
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
        level: choice.level,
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
      // The starting speed becomes this device's default for new songs too (13 §1).
      usePracticeDefaults
        .getState()
        .update({ speedPct: startingSpeed(choice.example, choice.level) })
      if (signedIn) {
        claim.mutate(choice)
        return
      }
      // The answers only feed the guide's events and a later claim: practice opens either way.
      const onward = () => go(choice.example.song.id, choice)
      void rememberAnswers(choice.instrument, choice.level).then(onward, onward)
    },
  }
}
