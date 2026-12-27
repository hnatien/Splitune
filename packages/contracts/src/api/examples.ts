import { z } from 'zod'
import { ArtefactKind, Instrument } from '../analysis/common.ts'
import { CorrectionsBatchInput } from './corrections.ts'
import { CreateLoopInput } from './loops.ts'
import { Level } from './me.ts'
import { PracticeAttemptInput, PracticeSessionInput } from './practice.ts'
import { PlayerState, SongDetail } from './songs.ts'

// Example songs (13 §1, 03 "Example songs"): Splitune's own analysed recordings, built by
// `pnpm examples:build` into the bucket under assets/examples/{id}/{build}/ and described by the
// committed examples.json manifest (examples-manifest.ts, server-side only). Visitors practise
// them before signing up; claiming one gives the account a `source_kind: example` song that
// points at the shared artefacts.

export const ExampleId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/)

// What the phrase is (13 §1): the learner reads it on the song's card.
export const ExamplePart = z.enum([
  'rhythm',
  'riff',
  'bass_line',
  'piano_part',
  'drum_groove',
  'vocal_melody',
])

// Bars are the beat grid's 0-based bar_index (05 "indexing"), inclusive.
export const ExampleLoop = z
  .object({ start_bar: z.number().int().min(-1), end_bar: z.number().int().min(-1) })
  .refine((loop) => loop.end_bar >= loop.start_bar && loop.end_bar - loop.start_bar <= 3, {
    message: 'a suggested loop is 1–4 bars',
  })

// The phrase as its card draws it (27 §3.3): one mark per note or drum hit as [start, length,
// height], each a share of the picture (height 0 is the lowest sound).
export const ExamplePhrase = z
  .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)]))
  .max(400)

// What a visitor gets: the example as a ready song (the practice screen reads it like any other).
export const Example = z.object({
  id: ExampleId,
  title: z.string(),
  artist: z.string().nullable(),
  instrument: Instrument,
  part: ExamplePart,
  duration_s: z.number().positive(),
  // How much playing the song asks for; it also sets how the part is written out (13 §1).
  level: Level,
  loop: ExampleLoop,
  // The speed the phrase starts at.
  speed_pct: z.number().int().min(50).max(100),
  phrase: ExamplePhrase,
  song: SongDetail,
})

export const ListExamplesOutput = z.object({ items: z.array(Example) })

// Like ArtefactUrlInput: a document, or with `stem_id` that stem's audio in `variant`.
export const ExampleUrlInput = z.object({
  id: ExampleId,
  artefact_id: z.uuid(),
  stem_id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/)
    .optional(),
  variant: z.enum(['opus_webm', 'aac_mp4']).optional(),
})

// Progress made before signing up (13 §1), kept on the device and sent once signed in. Client ids
// make the claim idempotent: loops keep the ids the device gave them, sessions and attempts their
// client ids, corrections their client_op_ids.
export const ClaimLoop = CreateLoopInput.omit({ id: true }).extend({ id: z.uuid() })

export const ClaimExampleInput = z.object({
  id: ExampleId,
  // The visitor's onboarding answers; they become the profile's unless it has its own.
  instrument: Instrument.optional(),
  level: Level.optional(),
  player_state: PlayerState.optional(),
  loops: z.array(ClaimLoop).max(100),
  sessions: z.array(PracticeSessionInput.omit({ song_id: true })).max(100),
  attempts: z.array(PracticeAttemptInput).max(1000),
  corrections: z
    .array(z.object({ kind: ArtefactKind, ops: CorrectionsBatchInput.shape.ops }))
    .max(10),
})

export const ClaimExampleOutput = z.object({ song_id: z.uuid() })
