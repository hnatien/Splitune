import type { Instrument } from '@splitune/contracts'
import type { z } from 'zod'
import type { PracticeSearch } from '../practice/practice-context'
import type { ExampleSong } from './examples'

// What pressing an example song sets on practice (13 §1): its loop, starting speed and mix, and how
// far its part is written out. The song carries all of it, so the learner is asked nothing.

type InstrumentName = z.infer<typeof Instrument>

/** The shelf /start opens on where nothing says what the visitor plays: what most learners do. */
export const DEFAULT_INSTRUMENT: InstrumentName = 'guitar'

function tabLevelFor(
  instrument: InstrumentName | null,
  { instrument: part, level }: Pick<ExampleSong, 'instrument' | 'level'>,
): NonNullable<PracticeSearch['level']> {
  // "Something else" borrows the guitar songs: their chords, which any instrument can play.
  if (instrument !== null && instrument !== part) return 'chords_only'
  // A bass song is on the shelf for its line: roots alone would not be the song.
  if (part === 'bass') return 'full'
  return level === 'just_started' ? 'simplified' : 'as_transcribed'
}

/** The example's practice setup as practice search params (bars 1-based, 27 §5.3). */
export function examplePractice(
  example: ExampleSong,
  instrument: InstrumentName | null,
): Required<Pick<PracticeSearch, 'loop' | 'speed' | 'mix' | 'level'>> {
  return {
    loop: `${example.loop.start_bar + 1}-${example.loop.end_bar + 1}`,
    speed: example.speed_pct,
    mix: 'your-part',
    level: tabLevelFor(instrument, example),
  }
}
