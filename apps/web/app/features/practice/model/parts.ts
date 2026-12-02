import type { Analysis, Summary } from '@splitune/contracts'
import type { z } from 'zod'
import { INSTRUMENTS, type InstrumentName } from '@/lib/instruments'
import { MIXER_ORDER } from './mixer'

// The parts of a song as the switcher lists them (29 §6): the present parts of the analysis in one
// fixed order, each with what it opens on; the parts the analysis looked for and did not find; and
// whether the analysis is an older one made for a single part.

export interface PartEntry {
  instrument: InstrumentName
  /** The part's recommended view is the chords: its notes aren't good enough to lead. */
  chordsOnly: boolean
}

export interface PartList {
  parts: PartEntry[]
  /** Parts whose notes stage ended as `part_absent`. */
  absent: InstrumentName[]
  /** A Full analysis from before song-level analysis: one part, and the rest can be found. */
  older: boolean
}

const ABSENT: string = 'part_absent'

export function partList(
  analysis: z.infer<typeof Analysis> | undefined,
  summary: z.infer<typeof Summary> | undefined,
): PartList {
  const absent = INSTRUMENTS.filter((instrument) => {
    const stage = analysis?.stages[`notes.${instrument}`]
    return stage?.status === 'skipped' && stage.error_code === ABSENT
  })
  // Finalize lists the song's current part even when it is absent (29 §3.5): it is not a part.
  const listed = new Map(
    (summary?.per_instrument ?? [])
      .filter((part) => !absent.includes(part.instrument))
      .map((part) => [part.instrument, part.recommended_view === 'chords_only']),
  )
  return {
    parts: INSTRUMENTS.filter((instrument) => listed.has(instrument)).map((instrument) => ({
      instrument,
      chordsOnly: listed.get(instrument) === true,
    })),
    absent,
    older:
      analysis !== undefined && analysis.type !== 'lite' && analysis.requested_instrument !== null,
  }
}

/** Whether the song has parts to move between, or others to find. */
export function hasSwitcher(list: PartList): boolean {
  return list.parts.length > 1 || (list.older && list.parts.length > 0)
}

/** The part after `current` in the list, wrapping; `current` itself when there is no other. */
export function nextPart(list: PartList, current: InstrumentName): InstrumentName {
  const index = list.parts.findIndex((part) => part.instrument === current)
  return list.parts[(index + 1) % Math.max(1, list.parts.length)]?.instrument ?? current
}

/** The part a song opens on (29 §6): its current part, or, when the analysis found that part
 * absent, the first present part in mixer order. */
export function openingPart(list: PartList, current: InstrumentName): InstrumentName {
  if (!list.absent.includes(current) || list.parts.length === 0) return current
  const present = list.parts.map((part) => part.instrument)
  return MIXER_ORDER.find((instrument) => present.includes(instrument)) ?? current
}
