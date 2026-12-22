import { type Mix, type MixChannel, presetMix } from './mixer'

// What the Fix page plays over a spot (12 §4): the recording, the answer chosen (the synth), or
// both at once. The recording is the whole song or the part on its own.

export const HEAR = ['recording', 'both', 'answer'] as const
export type Hear = (typeof HEAR)[number]

/** What of the recording sounds: the song, the part's own stem, or nothing. */
export type FixSound = 'song' | 'part' | 'silent'

/** Whether the synth plays the answer. */
export const hearsAnswer = (hear: Hear) => hear !== 'recording'

/**
 * A note is told apart in the part alone; a chord is what every instrument makes together, so it
 * is heard in the whole song. `alone` is the learner's own choice, which wins once made.
 */
export function soundOf(
  hear: Hear,
  about: { chord: boolean; stems: boolean; alone: boolean | null },
): FixSound {
  if (hear === 'answer') return 'silent'
  return about.stems && (about.alone ?? !about.chord) ? 'part' : 'song'
}

/** The stems' mix for it; before the stems exist the one lane is the song itself. */
export function soundMix(channels: readonly MixChannel[], sound: FixSound): Mix {
  if (sound === 'song') return presetMix(channels, 'original')
  return Object.fromEntries(
    channels.map((channel) => [
      channel.stemId,
      { gain_db: 0, muted: sound === 'silent' || channel.role !== 'part', solo: false },
    ]),
  )
}
