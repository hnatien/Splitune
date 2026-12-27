import {
  type Instrument,
  instrumentProfile,
  type LoopClip,
  type PlayerState,
  type PracticeLevel,
} from '@splitune/contracts'
import type { z } from 'zod'
import type { PracticeGrid } from './grid'
import { barRange, type LoopRange } from './loops'
import type { Mix, MixPreset } from './mixer'
import type { MusicOptions } from './music'

// Resume (13 §5): where a practice screen starts. Search params come first (bookmarkable), then
// the song's player_state. Pure: the provider applies the plan once the song, its clips and (when
// a loop needs bars) the beat grid are in.

type Level = z.infer<typeof PracticeLevel>
type Clip = z.infer<typeof LoopClip>

type Saved = z.infer<typeof PlayerState>
type Part = z.infer<typeof Instrument>

/** The saved state as one part reads it (29 §5): its own view and mix from `parts`. `opening`:
 * the part the song opens on also takes the top-level view and mix, which is what state saved
 * before parts holds. */
export function partSaved(
  saved: Saved,
  instrument: Part,
  opening: boolean,
): Pick<Saved, 'view' | 'mix'> {
  const own = saved.parts?.[instrument]
  if (own) return own
  return opening ? { view: saved.view, mix: saved.mix } : {}
}

/** The saved state once the learner has picked `to` for a song saved on `from` (27 §3.7.8). The
 * place, speed and clip are the song's and stay; the top-level view and mix were `from`'s, so they
 * go under its name instead of opening the new part. A song never opened starts at the top. */
export function pickedState(saved: Saved, from: Part, to: Part): Saved {
  const { view, mix, ...song } = saved
  const state = { ...song, position_s: song.position_s ?? 0 }
  if (from === to) return { ...saved, ...state }
  if (saved.parts?.[from] || (!view && !mix)) return state
  return {
    ...state,
    parts: { ...saved.parts, [from]: { ...(view ? { view } : {}), ...(mix ? { mix } : {}) } },
  }
}

type TabChoices = Pick<MusicOptions, 'tuningMidi' | 'fingeringMode'>

/** The tuning and fingering a part was left on (07 §6.1); level and capo start afresh. */
export function savedTabChoices(saved: Saved, instrument: Part): Partial<TabChoices> {
  const own = saved.parts?.[instrument]
  return {
    ...(own?.tuning_midi ? { tuningMidi: own.tuning_midi } : {}),
    ...(own?.fingering ? { fingeringMode: own.fingering } : {}),
  }
}

/** The same choices as player_state keeps them; what was never chosen is left out. */
const tabChoices = ({ tuningMidi, fingeringMode }: TabChoices) => ({
  ...(tuningMidi ? { tuning_midi: [...tuningMidi] } : {}),
  ...(fingeringMode === 'easiest' ? {} : { fingering: fingeringMode }),
})

/** What a part's tab is written with until the learner chooses. */
export const startOptions = (part: Part): MusicOptions => ({
  capo: 0,
  level: instrumentProfile(part).defaultLevel,
  fingeringMode: 'easiest',
})

/** What a part was left on (29 §5): its view, mix, tuning and fingering, which are saved, and its
 * level and capo, for this visit only. */
export interface PartMemory extends Pick<Saved, 'view' | 'mix'> {
  options?: MusicOptions
}
export type PartsMemory = Partial<Record<Part, PartMemory>>

/** Every part's memory from the saved state. */
export const rememberedParts = (saved: Saved): PartsMemory =>
  Object.fromEntries(
    (Object.keys(saved.parts ?? {}) as Part[]).map((part) => {
      const { view, mix } = partSaved(saved, part, false)
      return [
        part,
        {
          ...(view ? { view } : {}),
          ...(mix ? { mix } : {}),
          options: { ...startOptions(part), ...savedTabChoices(saved, part) },
        },
      ]
    }),
  )

/** The same memory as player_state keeps it. */
export const savedParts = (memory: PartsMemory): NonNullable<Saved['parts']> =>
  Object.fromEntries(
    Object.entries(memory).map(([part, { options, ...kept }]) => [
      part,
      { ...kept, ...(options ? tabChoices(options) : {}) },
    ]),
  )

export interface PracticeSearch {
  view?: 'tab' | 'chords' | undefined
  loop?: string | undefined
  speed?: number | undefined
  mix?: 'your-part' | 'minus-one' | 'original' | undefined
  /** The level toggle's start (07 §6); ignored if the song's instrument has no such level. */
  level?: Level | undefined
  /** The panel's tab to open (27 §1), or `fix` for the Fix page; the device's last tab otherwise. */
  tab?: 'loop' | 'mix' | 'progress' | 'display' | 'fix' | undefined
  /** Where in the song to start, in seconds (the library's waveform); the saved place otherwise. */
  at?: number | undefined
  /** Opened from the library: the part is asked for before the song opens (27 §3.7.8). */
  ask?: 'part' | undefined
}

export interface ResumeInput {
  search: PracticeSearch
  saved: z.infer<typeof PlayerState>
  instrument: Part
  /** The level the toggle holds now (the default of the instrument assumed before the song). */
  level: Level
  /** The stems' channels are listed, so a preset can be applied to them. */
  channels: boolean
  grid: PracticeGrid | undefined
  clips: readonly Clip[]
}

export interface ResumePlan {
  /** A level to switch to; none keeps the current one. */
  level?: Level
  speed?: number
  mix: { preset: MixPreset } | { saved: Mix | undefined }
  /** The view to open on: the notation over a chords-only recommendation ("Show tab anyway"), or
   * the chords; asked for (?view=) or saved. None leaves it to the layout and the summary. */
  view?: 'tab' | 'chords'
  /** A ?loop= range (a new clip) or the saved clip. */
  loop: { range: LoopRange } | { clip: Clip } | null
  seek?: number
}

const PRESET_PARAM: Record<NonNullable<PracticeSearch['mix']>, MixPreset> = {
  'your-part': 'part-loud',
  'minus-one': 'minus-one',
  original: 'original',
}

export function planResume({
  search,
  saved,
  instrument,
  level,
  channels,
  grid,
  clips,
}: ResumeInput): ResumePlan {
  // The level toggle starts at the requested level, or the instrument's default once known.
  const { levels, defaultLevel } = instrumentProfile(instrument)
  const startLevel =
    search.level && levels.includes(search.level)
      ? search.level
      : levels.includes(level)
        ? undefined
        : defaultLevel
  const speed = search.speed ?? saved.speed_pct
  const own = partSaved(saved, instrument, true)
  const view =
    search.view ?? (own.view === 'chords_only' ? 'chords' : own.view === 'tab' ? 'tab' : undefined)
  const fromUrl = grid ? parseLoopParam(search.loop, grid) : null
  // URL bars that are a saved clip's bars open that clip (Worth a revisit, s39), so its passes,
  // ladder and history carry on.
  const urlClip =
    fromUrl && clips.find((c) => c.start_bar === fromUrl.startBar && c.end_bar === fromUrl.endBar)
  // A place picked outside the saved clip starts there, not inside the clip's loop.
  const { at } = search
  const inside = (c: Clip) => at === undefined || (at >= c.start_s && at <= c.end_s)
  const clip = urlClip || clips.find((c) => c.id === saved.selected_loop_id && inside(c))
  const seek = at ?? saved.position_s
  return {
    ...(startLevel ? { level: startLevel } : {}),
    ...(speed === undefined ? {} : { speed }),
    // A preset needs the channels; without them the saved mix waits for the stems.
    mix:
      search.mix && channels
        ? { preset: PRESET_PARAM[search.mix] }
        : { saved: own.mix as Mix | undefined },
    ...(view ? { view } : {}),
    loop: fromUrl && !urlClip ? { range: fromUrl } : clip ? { clip } : null,
    ...(seek === undefined ? {} : { seek }),
  }
}

/** The view to save: the chords when the learner chose them, the notation once they asked for it
 * (Notes and Staff open as the first notation next time), nothing while they haven't chosen. */
export function savedView(
  view: 'tab' | 'notes' | 'staff' | 'chords' | null,
  forceTab: boolean,
): 'tab' | 'chords_only' | undefined {
  if (view === 'chords') return 'chords_only'
  return forceTab ? 'tab' : undefined
}

function parseLoopParam(param: string | undefined, grid: PracticeGrid): LoopRange | null {
  const match = param?.match(/^(\d+)-(\d+)$/)
  if (!match) return null
  // URL bars are 1-based (27 §5.3).
  return barRange(grid, Number(match[1]) - 1, Number(match[2]) - 1)
}
