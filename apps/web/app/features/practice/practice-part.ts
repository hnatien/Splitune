import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { client, errorCode, errorData, orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { apiErrorMessage } from '@/lib/reasons'
import { track } from '@/lib/track'
import { toast } from '@/ui/toast'
import { confirmedEntities } from './model/confirmed'
import type { Op } from './model/corrections'
import type { PracticeData } from './model/data'
import type { PracticeReturn } from './model/fix-return'
import { type PracticeGrid, practiceGrid } from './model/grid'
import type { Mix } from './model/mixer'
import type { MusicInput, MusicOptions, MusicOutput } from './model/music'
import { nextPart } from './model/parts'
import type { ResumeState } from './model/player-state'
import {
  type PartMemory,
  type PartsMemory,
  partSaved,
  rememberedParts,
  savedParts,
  savedTabChoices,
  savedView,
  startOptions,
} from './model/resume'
import { useMusic } from './model/use-music'
import { buildViewModel, type Confirmed, type ViewModel } from './model/view-model'
import { INITIAL_UI, showHud, usePracticeUi } from './practice-store'

// The part on screen and its music, and moving to another part (29 §5, §6). The next part's music
// is made, and its tab drawn, while the part before it is still on screen, so the notation never
// drops to the chords in between and no part's notation stands under another part's name.

/** How long a switch of part waits for the next part's music before it shows the part anyway,
 * and then for the tab view to have drawn it. */
const PART_WAIT_MS = 600
const PAPER_WAIT_MS = 1000

// One grid per beats document and one view model per music: the paper drawn ahead of a switch of
// part is then the very object the part shows after it, and the score is not drawn twice.
type BeatsDoc = Parameters<typeof practiceGrid>[0]
const grids = new WeakMap<BeatsDoc, PracticeGrid>()
function gridOf(beats: BeatsDoc): PracticeGrid {
  const known = grids.get(beats)
  if (known) return known
  const grid = practiceGrid(beats)
  grids.set(beats, grid)
  return grid
}
const views = new WeakMap<MusicOutput, { grid: PracticeGrid; confirmed: string; view: ViewModel }>()
function viewOf(music: MusicOutput, grid: PracticeGrid, confirmed?: Confirmed): ViewModel {
  const signature = confirmed
    ? JSON.stringify([[...confirmed.chords], [...confirmed.notes]])
    : 'original'
  const known = views.get(music)
  if (known && known.grid === grid && known.confirmed === signature) return known.view
  const view = buildViewModel(music, grid, confirmed)
  views.set(music, { grid, confirmed: signature, view })
  return view
}

/** A part's tab as the tab view draws it. */
export interface Paper {
  tab: NonNullable<MusicOutput['tab']>
  grid: PracticeGrid
  view: ViewModel
  noteOps: readonly Op[]
}

export function usePracticePart({
  songId,
  data,
  guest,
  handBack,
  chosenMix,
  setMix,
}: {
  songId: string
  data: PracticeData
  guest: boolean
  /** Practice as it was left for the Fix page: its part opens with the options it had. */
  handBack: PracticeReturn | undefined
  /** The mix is the part's own: kept when the learner leaves a part, set when they come to one. */
  chosenMix: Mix | undefined
  setMix: (mix: Mix | undefined) => void
}) {
  const instrument = data.instrument
  const [options, setAllOptions] = useState<MusicOptions>(() =>
    handBack?.part === instrument
      ? {
          capo: handBack.capo,
          level: handBack.level,
          fingeringMode: handBack.fingeringMode ?? 'easiest',
          tuningMidi: handBack.tuningMidi,
        }
      : startOptions(instrument),
  )
  const setOptions = (patch: Partial<MusicOptions>) =>
    setAllOptions((current) => ({ ...current, ...patch }))

  // Effective music: recomputed in the Worker when an input it depends on changes.
  const beatsDoc = data.beats.data
  // "Show original" (12 §4): the transcription as it came, without the learner's edits.
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const chordOps = data.ops.chords.ops
  const noteOps = data.ops.notes.ops
  /** What the Worker makes one part's music from; nothing before the beats are read. */
  const inputFor = (
    notes: MusicInput['notes'],
    ops: MusicInput['ops']['notes'],
    of: MusicOptions,
  ): MusicInput | undefined =>
    beatsDoc && {
      beats: beatsDoc,
      chords: data.chords.data,
      notes,
      ops: showOriginal
        ? { beats: [], chords: [], notes: [] }
        : { beats: data.ops.beats.ops, chords: chordOps, notes: ops },
      beatsRev: data.ops.beats.rev,
      swingBars: data.summary.data?.swing_bars,
      options: of,
    }
  // The key leads with the part, so music computed for another part is told apart.
  const keyFor = (part: InstrumentName, notesId: string | undefined, of: MusicInput) =>
    `${part}|` +
    JSON.stringify([
      data.entry.beats?.id,
      data.entry.chords?.id,
      of.notes ? notesId : null,
      of.chords ? 1 : 0,
      of.ops,
      of.beatsRev,
      of.swingBars,
      of.options,
    ])
  const songOpsReady = data.ops.beats.ready && data.ops.chords.ready

  const input = inputFor(data.notes.data, noteOps, options)
  // The summary carries the swing bars, so the music waits for it rather than being made twice.
  const inputReady = songOpsReady && data.ops.notes.ready && !data.summary.isLoading
  const musicKey = input && inputReady ? keyFor(instrument, data.entry.notes?.id, input) : ''
  const musicState = useMusic(input, musicKey)
  const answered = musicState.key === musicKey
  // A level, tuning or edit that could not be written out (07 §6): the notation on screen stays, so
  // the controls go back to what it shows, and the learner is told instead of left guessing.
  const written = useRef<{ part: InstrumentName; options: MusicOptions } | undefined>(undefined)
  const musicAnswered = useEffectEvent((failed: boolean) => {
    if (!failed) {
      written.current = { part: instrument, options }
      return
    }
    const known = written.current
    setAllOptions(known?.part === instrument ? known.options : startOptions(instrument))
    toast.add({ title: m['practice.notation_unwritten'](), type: 'error' })
  })
  const { key: answeredKey, failed: musicFailed } = musicState
  useEffect(() => {
    if (answeredKey !== undefined && answeredKey === musicKey) musicAnswered(musicFailed)
  }, [answeredKey, musicFailed, musicKey])

  // The part being switched to, prepared before it is shown.
  const ahead = data.ahead
  // What it opens with: its level and capo, and whether on its notation (not chords).
  const [aheadPlan, setAheadPlan] = useState({ options, paper: false })
  const aheadInput = ahead && inputFor(ahead.notes.data, ahead.ops.ops, aheadPlan.options)
  const aheadKey =
    ahead && aheadInput && songOpsReady && ahead.ops.ready && !ahead.notes.isLoading
      ? keyFor(ahead.instrument, ahead.entry.notes?.id, aheadInput)
      : ''
  const aheadState = useMusic(aheadInput, aheadKey)
  // The music the switch was prepared with, until the part's own request has answered (the same
  // object, from the Worker's kept answers).
  const [prepared, setPrepared] = useState<{ key: string; music: MusicOutput }>()
  // Just after an unprepared switch the Worker's answer is still the part before: its beats and
  // chords stand, its notation does not.
  const music = useMemo((): MusicOutput | undefined => {
    const latest = musicState.music
    const own = `${instrument}|`
    if (!latest || musicState.madeFrom?.startsWith(own)) return latest
    if (prepared?.key.startsWith(own)) return prepared.music
    return { ...latest, tab: undefined, piano: undefined, drums: undefined, melody: undefined }
  }, [musicState.music, musicState.madeFrom, instrument, prepared])
  const beats = music?.beats ?? beatsDoc
  const grid = beats ? gridOf(beats) : undefined
  // "It's right" (12 §4): a confirmed chord or note keeps its place and loses its unsure mark.
  const confirmed = useMemo(
    () =>
      showOriginal
        ? undefined
        : { chords: confirmedEntities(chordOps), notes: confirmedEntities(noteOps) },
    [chordOps, noteOps, showOriginal],
  )
  const view = useMemo(
    () => (music && grid ? viewOf(music, grid, confirmed) : undefined),
    [music, grid, confirmed],
  )
  // The next part's tab, once its music is there, for a tab view that is showing the tab of the
  // part before it: the score draws it first, and the screen moves when it has (alphaTab keeps the
  // score it has until the new one is laid out, which would stand under the new part's name).
  const aheadMusic =
    aheadKey !== '' && aheadState.madeFrom === aheadKey ? aheadState.music : undefined
  const aheadNoteOps = ahead?.ops.ops
  const showsTab = music?.tab !== undefined
  const nextPaper = useMemo((): Paper | undefined => {
    const aheadBeats = aheadMusic?.beats ?? beatsDoc
    if (!aheadPlan.paper || !aheadMusic?.tab || !aheadNoteOps || !showsTab || !aheadBeats) {
      return undefined
    }
    const paperGrid = gridOf(aheadBeats)
    const marks = showOriginal
      ? undefined
      : { chords: confirmedEntities(chordOps), notes: confirmedEntities(aheadNoteOps) }
    return {
      tab: aheadMusic.tab,
      grid: paperGrid,
      view: viewOf(aheadMusic, paperGrid, marks),
      noteOps: aheadNoteOps,
    }
  }, [aheadPlan.paper, aheadMusic, aheadNoteOps, showsTab, beatsDoc, showOriginal, chordOps])
  /** How many tab views are on screen: each counts itself in. */
  const tabViews = useRef(0)

  const { parts, findParts, findingParts } = useSongParts({ songId, data, guest })

  // What each part was left on (29 §5), from the saved state and from this visit. State, not a ref:
  // what is saved for every part is worked out from it as the screen renders.
  const [memory, setMemory] = useState<PartsMemory>({})
  const leftOn = (part: InstrumentName): PartMemory =>
    memory[part] ?? partSaved(data.song.data?.player_state ?? {}, part, false)
  const optionsOf = (part: InstrumentName) => memory[part]?.options ?? startOptions(part)

  /** Shows `to`: its view, mix, level and capo, with the music prepared for it if there is any. */
  const showPart = (to: InstrumentName) => {
    const from = instrument
    const ui = usePracticeUi.getState()
    const left = savedView(ui.view, ui.forceTab)
    const leaving: PartMemory = {
      ...(left ? { view: left } : {}),
      ...(chosenMix ? { mix: chosenMix } : {}),
      options,
    }
    setMemory((known) => ({ ...known, [from]: leaving }))
    const next = leftOn(to)
    usePracticeUi.setState({
      editor: null,
      view: next.view === 'chords_only' ? 'chords' : null,
      forceTab: next.view === 'tab',
      selection: INITIAL_UI.selection,
    })
    setMix(next.mix)
    setAllOptions(optionsOf(to))
    setPrepared(aheadMusic ? { key: aheadKey, music: aheadMusic } : undefined)
    data.setAhead(null)
    data.setPart(to)
    track('part_switched', { from, to, song_ready: !parts.older })
  }
  const setPart = (to: InstrumentName) => {
    const listed = parts.parts.find((part) => part.instrument === to)
    if (!listed) return
    // The press is confirmed at once (27 §3.7.6); the screen follows when the music is there.
    if (to !== (ahead?.instrument ?? instrument)) {
      showHud(m['practice.hud_part']({ part: instrumentLabel(to) }))
    }
    if (to === instrument) {
      data.setAhead(null)
      return
    }
    const { view: left } = leftOn(to)
    setAheadPlan({
      options: optionsOf(to),
      paper: left === 'tab' || (left !== 'chords_only' && !listed.chordsOnly),
    })
    data.setAhead(to)
  }
  // The switch itself: when the next part's music has been computed and, where a tab view is
  // showing, drawn (it says so with `paperDrawn`); at once on a song with no beat to compute from;
  // and in any case after PART_WAIT_MS (its notes may still be on the way: the notation then
  // arrives as a layer) or PAPER_WAIT_MS (the score gave no answer).
  const pending = ahead?.instrument
  const aheadReady =
    pending !== undefined && (!input || (aheadKey !== '' && aheadState.key === aheadKey))
  const offered = nextPaper !== undefined
  const showPending = useEffectEvent(() => {
    if (pending !== undefined) showPart(pending)
  })
  useEffect(() => {
    if (pending === undefined) return
    if (aheadReady && !(offered && tabViews.current > 0)) {
      showPending()
      return
    }
    const timer = setTimeout(showPending, aheadReady ? PAPER_WAIT_MS : PART_WAIT_MS)
    return () => clearTimeout(timer)
  }, [pending, aheadReady, offered])

  return {
    options,
    setOptions,
    music,
    musicState,
    /** `music` has every edit made so far in it (the Worker has answered the latest request). */
    musicCurrent: musicKey !== '' && answered,
    /** The part's edits are read and its music is made, or there is none to make. */
    musicIn: inputReady && (musicKey === '' || answered),
    /** The beats as the learner corrected them. */
    beats,
    grid,
    view,
    nextPaper: aheadReady ? nextPaper : undefined,
    tabViews,
    paperDrawn: () => {
      if (aheadReady && pending !== undefined) showPart(pending)
    },
    parts,
    setPart,
    nextPart: () => setPart(nextPart(parts, ahead?.instrument ?? instrument)),
    findParts,
    findingParts,
    /** Brings back what every part was left on (13 §5); the options handed back from the Fix page
     * win over the saved ones. */
    restore: (saved: ResumeState) => {
      setMemory((known) => ({ ...known, ...rememberedParts(saved) }))
      if (handBack?.part !== instrument) setOptions(savedTabChoices(saved, instrument))
    },
    /** What every part is left on now, to save; `own` is the view and mix on screen. */
    saved: (own: Pick<PartMemory, 'view' | 'mix'>) =>
      savedParts({ ...memory, [instrument]: { ...own, options } }),
  }
}

/** The song's parts, and finding the other ones of an older song by analysing it again. */
function useSongParts({
  songId,
  data,
  guest,
}: {
  songId: string
  data: PracticeData
  guest: boolean
}) {
  const queryClient = useQueryClient()
  const instrument = data.instrument
  // An example song has no audio of its own to analyse again (13 §1), and a visitor has no
  // account to do it with: its one part is all there is, so nothing offers to find the others.
  const example = guest || data.song.data?.source_kind === 'example'
  const parts = useMemo(
    () => (example && data.parts.older ? { ...data.parts, older: false } : data.parts),
    [data.parts, example],
  )

  const [findingStarted, setFindingStarted] = useState(false)
  const findParts = () => {
    const analysis = data.analysis.data
    if (!analysis || findingStarted || data.rerun) return
    setFindingStarted(true)
    void client.analyses
      .rerun({ id: analysis.id })
      .then(() =>
        queryClient.invalidateQueries({
          queryKey: orpc.songs.get.queryKey({ input: { id: songId } }),
        }),
      )
      .catch((failure) => {
        setFindingStarted(false)
        toast.add({ title: apiErrorMessage(errorCode(failure), errorData(failure)), type: 'error' })
      })
  }

  // The newer analysis has ended. One that worked moved the song to it, with every part it found;
  // one that failed left the song as it was, and says so.
  const wasFinding = useRef<'parts' | 'analysis' | undefined>(undefined)
  const older = parts.older
  const latestStatus = data.song.data?.latest_analysis?.status
  useEffect(() => {
    if (data.rerun) {
      if (!wasFinding.current) wasFinding.current = older ? 'parts' : 'analysis'
    } else if (wasFinding.current) {
      const sought = wasFinding.current
      wasFinding.current = undefined
      setFindingStarted(false)
      if (latestStatus === 'failed' || latestStatus === 'cancelled') {
        toast.add({ title: m['analysis.again_failed'](), type: 'error' })
      } else {
        toast.add({
          title: sought === 'parts' ? m['practice.parts_found']() : m['analysis.again_ready'](),
        })
      }
    }
  }, [data.rerun, older, latestStatus])

  // The song's saved part isn't in it (29 §6): it opened on the first part it has. Said once; the
  // part on screen is saved with the resume state, so the next visit opens there.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !data.summary.isFetched || instrument === data.songPart) return
    opened.current = true
    if (!parts.absent.includes(data.songPart)) return
    toast.add({
      title: m['practice.part_absent']({
        absent: instrumentLabel(data.songPart).toLowerCase(),
        part: instrumentLabel(instrument).toLowerCase(),
      }),
    })
  }, [data.summary.isFetched, data.songPart, instrument, parts])

  return { parts, findParts, findingParts: data.rerun || findingStarted }
}
