import { z } from 'zod'
import { contracts } from '../registry.ts'
import { ArtefactHeader, Instrument, MachineCode, Sha256Hex } from './common.ts'

export const SeparatedStem = z
  .object({
    name: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/), // model output, e.g. "guitar", "instrumental"
    instrument: Instrument.optional(), // absent for complements such as "instrumental"
    // `part`: a stem of a song-level run (29 §3.2), which has no target and no complement.
    role: z.enum(['target', 'complement', 'extra', 'part']),
    // Worker-local intermediate (25-personal-mode.md §5: separated audio stays on the Mac's disk),
    // relative to the worker's separation cache directory. Never a bucket key. 24-bit FLAC, or
    // float32 WAV for a stem that peaks above full scale (a loud master's stems can; step 28).
    file: z.string().regex(/^[a-z0-9]{16,64}\/[a-z0-9][a-z0-9_.-]{0,63}\.(flac|wav)$/),
    sha256: Sha256Hex,
    frames: z.number().int().positive(), // 44.1 kHz stereo frames
    // The part isn't in the song (06 §4). Absent in documents from before `separate` measured it.
    empty: z.boolean().optional(),
  })
  .register(contracts, { id: 'SeparatedStem' })

export const SeparationAttempt = z
  .object({ model: z.string().min(1), error_code: MachineCode })
  .register(contracts, { id: 'SeparationAttempt' })

// Written by the `separate` stage: which model of the fallback chain produced the raw stems
// (config/separation.personal.yaml) and where they are. `stem_post` turns them into stems.json.
// Every run is song-level (29 §3.2): it keeps every stem as a `part`, has no target and writes no
// mix-minus. `scope: 'part'` (or none), `target` and the other roles and mix-minus modes are only
// in stored documents of runs for one learner instrument, which ended on 2026-12-23.
export const Separation = ArtefactHeader.extend({
  artefact: z.literal('separation'),
  scope: z.enum(['part', 'song']).optional(),
  target: Instrument.optional(),
  provider: z.string().min(1), // same naming as Stem.provider, e.g. "bs_roformer:BS-Roformer-SW"
  mix_minus: z.enum(['subtract', 'complement', 'none']),
  device: z.enum(['cuda', 'mps', 'cpu']),
  stems: z.array(SeparatedStem).min(1),
  // Samples the raw stems lag the mixture, one value for the run; what reads the stems shifts them
  // by it. Absent in documents from before `separate` measured it.
  alignment_offset_samples: z.number().int().optional(),
  failed_attempts: z.array(SeparationAttempt), // earlier models of the chain, in order
  // Solo-instrument check (step 24, piano): energy of a fast model's drums, bass and vocals outputs
  // relative to the mixture. `applied` = below the configured threshold: the song is the target
  // instrument alone, that model's run is this separation (the chain was skipped) and notes are
  // transcribed from the mixture. In a song-level run `instrument` names the rule's instrument
  // (absent = `target`) and, applied, the song has one stem: that instrument's, which is the
  // mixture itself.
  solo_bypass: z
    .object({ rhythm_db: z.number(), applied: z.boolean(), instrument: Instrument.optional() })
    .optional(),
  // Fallback when silent (step 29, piano): the chain's target stem energy relative to the mixture
  // (dB) and the tagger's present_prob for the target (absent without usable tags). `applied` =
  // below the configured threshold while the tagger heard the target: the outputs `provider` maps
  // to the target (keys + synth) replaced the target stem, which stem_post marks rough, and a kept
  // "other" became the mixture minus every other kept stem (step s40a), rough too. `instrument`
  // names the rule's instrument in a song-level run (absent = `target`).
  fallback_when_silent: z
    .object({
      instrument: Instrument.optional(),
      target_db: z.number(),
      present_prob: z.number().min(0).max(1).optional(),
      applied: z.boolean(),
      provider: z.string().min(1).optional(),
    })
    .optional(),
}).register(contracts, { id: 'Separation' })
