import { FLAGS, instrumentProfile, type LoopClip } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActorRef, useSelector } from '@xstate/react'
import type * as React from 'react'
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { z } from 'zod'
import { client, errorCode, errorData, orpc } from '@/lib/api'
import { usePlaybackActive } from '@/lib/app-state'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { apiErrorMessage } from '@/lib/reasons'
import { meQuery } from '@/lib/session'
import { track, trackCorrection } from '@/lib/track'
import { uuidv7 } from '@/lib/uuid'
import { toast } from '@/ui/toast'
import { localFile } from '../import/local-files'
import { presetName } from './mix-copy'
import { useMixerPrefs } from './mixer-prefs'
import { audioSourceKey } from './model/audio-source'
import { confirmedEntities } from './model/confirmed'
import {
  applyCorrection,
  configureCorrections,
  dismissRejected,
  hydrateCorrections,
  type Op,
  redoCorrection,
  undoCorrection,
  useCorrections,
} from './model/corrections'
import {
  type ArtefactEntry,
  type PracticeData,
  type SongAnalysis,
  sourceBytes,
  stemBytes,
  usePracticeData,
  useSongAnalysis,
} from './model/data'
import type { Edit } from './model/edits'
import { soundMix } from './model/fix-listen'
import { clearReturn, readReturn } from './model/fix-return'
import { type PracticeGrid, practiceGrid } from './model/grid'
import {
  defaultLadder,
  fromTrainer,
  type Ladder,
  type LadderSettings,
  type LadderView,
  ladderView,
  toTrainer,
} from './model/ladder'
import { loadStems } from './model/load-stems'
import { barRange, clipBeats, type LoopRange, restSeconds, tapBar } from './model/loops'
import {
  defaultMix,
  limitToUnity,
  type Mix,
  type MixChannel,
  type MixPreset,
  mixChannels,
  presetMix,
  resolveMix,
  sameMix,
  toDefault,
} from './model/mixer'
import type { MusicInput, MusicOptions, MusicOutput } from './model/music'
import { nextPart, type PartList } from './model/parts'
import { type PlayerContext, type PlayerState, playerMachine } from './model/player-machine'
import { createResumeWriter, type ResumeState } from './model/player-state'
import { type AudioInput, type Lane, PracticeAudio } from './model/practice-audio'
import {
  endSession,
  flushPractice,
  lastInput,
  noteInput,
  recordAttempt,
  startSession,
} from './model/practice-sync'
import {
  type PracticeSearch,
  partSaved,
  planResume,
  savedTabChoices,
  savedView,
  tabChoices,
} from './model/resume'
import type { Layers } from './model/screen'
import { createTransport, type Hud } from './model/transport'
import { type MusicState, useMusic } from './model/use-music'
import { buildViewModel, type Confirmed, type ViewModel } from './model/view-model'
import { waveformSummary } from './model/waveform-summary'
import { INITIAL_UI, showHud, usePracticeUi } from './practice-store'

// PracticeProvider (12 §2): the player machine, the audio adapter, the effective music from the
// Worker and everything that persists (resume state, clips, passes, corrections). Components read
// it through usePractice() and send intents; only the machine talks to the engine.

type Clip = z.infer<typeof LoopClip>

export type { PracticeSearch } from './model/resume'

export type AudioStatus = 'none' | 'loading' | 'ready' | 'failed'

export interface PracticeValue {
  songId: string
  /** A visitor's example song, kept on the device until they sign in (13 §1). */
  guest: boolean
  data: PracticeData
  /** The first load is in: what the song already has is on screen, not on its way. */
  settled: boolean
  audio: PracticeAudio
  audioStatus: AudioStatus
  /** The channels whose audio didn't arrive; the song plays without them. */
  missingStems: MixChannel[]
  /** Loads the song's audio again, pausing it first. */
  reloadAudio: () => void
  /** The saved loop, speed and mix are back (13 §5): from here the player is the learner's. */
  resumed: boolean
  lanes: Lane[]
  state: PlayerState
  player: PlayerContext
  send: ReturnType<typeof useActorRef<typeof playerMachine>>['send']
  music: MusicOutput | undefined
  musicState: MusicState
  /** `music` has every edit made so far in it (the Worker has answered the latest request). */
  musicCurrent: boolean
  grid: PracticeGrid | undefined
  view: ViewModel | undefined
  layers: Layers
  /** The song's parts (29 §6); the one on screen is `data.instrument`. */
  parts: PartList
  /** Moves to another present part: its notation, tools, view and mix; the position, speed, loop
   * and clips stay, and the audio is not loaded again. */
  setPart: (instrument: InstrumentName) => void
  nextPart: () => void
  /** An older song: analyse it again for every part, practising on as it is meanwhile. */
  findParts: () => void
  /** The other parts are being found (a newer analysis is running). */
  findingParts: boolean
  /** The next part's tab while a switch of part waits for the score to have drawn it (29 §6): a
   * tab view shows it at once, counts itself in `tabViews` and calls `paperDrawn` when it is on
   * screen, and the rest of the screen then moves to the part. */
  nextPaper: Paper | undefined
  tabViews: React.RefObject<number>
  paperDrawn: () => void
  channels: MixChannel[]
  mix: Mix
  setMix: (mix: Mix) => void
  applyPreset: (preset: MixPreset) => void
  /** The mix differs from the one Reset mix goes back to (the Mix tab's dot). */
  mixChanged: boolean
  /** Back to this part's default on this device, else the built-in one. */
  resetMix: () => void
  /** "Use as default for {part}": this mix starts every song of the part on this device. */
  saveDefaultMix: () => void
  options: MusicOptions
  setOptions: (patch: Partial<MusicOptions>) => void
  clips: Clip[]
  clip: Clip | undefined
  best: number | null
  /** Loops a saved clip as it was left: its bars, rest, count-in and speed ladder. `method`: the
   * learner picked it (16 §2 loop_created); none when it comes back on resume. */
  selectClip: (clip: Clip, method?: 'clip') => void
  /** The speed ladder is available (`v1.speed_trainer`, 16 §5). */
  ladderEnabled: boolean
  /** Where the loop's ladder stands (a move waiting for the seam already counts); null when off. */
  ladder: (LadderView & { speedPct: number }) | null
  /** Turns the loop's speed ladder on with these settings, changes them, or (null) turns it off. */
  setLadder: (settings: LadderSettings | null) => void
  tapBar: (bar: number) => void
  /** `method`: how the learner made a new loop (16 §2 loop_created); none for adjustments. */
  setLoop: (range: LoopRange | null, method?: 'tap' | 'numeric' | 'clip') => void
  togglePlay: () => void
  restart: () => void
  stepBar: (direction: 1 | -1) => void
  setSpeed: (pct: number) => void
  markPass: (outcome: 'clean' | 'not_yet') => void
  /** Applies edits at once, as one step of Undo, and gives that step's group (null when none could
   * be applied). The Fix page says what was done (fix-session.ts). */
  edit: (edits: Edit[]) => string | null
  undo: () => void
  redo: () => void
  /** Vocals: to the next or previous phrase (a phrase loop moves with it). */
  stepPhrase: (direction: 1 | -1) => void
  /** Vocals: loop a phrase's bars, or stop looping it. */
  loopPhrase: (index: number) => void
  /** Vocals: play the first note of the phrase about to be sung (or the looped one). */
  cueNote: () => void
  artefactFor: (kind: Edit['kind']) => ArtefactEntry | undefined
}

const Context = createContext<PracticeValue | null>(null)

export function usePractice(): PracticeValue {
  const value = useContext(Context)
  if (!value) throw new Error('usePractice must be used inside PracticeProvider')
  return value
}

const BUSY: PlayerState[] = ['countIn', 'playing', 'loopRest', 'assess']
/** How long a switch of part waits for the next part's music before it shows the part anyway,
 * and then for the tab view to have drawn it. */
const PART_WAIT_MS = 600
const PAPER_WAIT_MS = 1000

// One grid per beats document and one view model per music: the paper drawn ahead of a switch of
// part (29 §6) is then the very object the part shows after it, and the score is not drawn twice.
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

function hudText(hud: Hud): string {
  switch (hud.kind) {
    case 'bar':
      return m['practice.hud_bar']({ bar: String(hud.bar) })
    case 'restart':
      return m['practice.hud_restart']()
    case 'phrase':
      return m['practice.hud_phrase']({ n: String(hud.phrase) })
    case 'no-phrases':
      return m['practice.hud_no_phrases']()
    case 'loop':
      return m['practice.hud_loop']({ bars: `${hud.range.startBar + 1}–${hud.range.endBar + 1}` })
    case 'loop-off':
      return m['practice.hud_loop_off']()
    case 'note':
      return hud.name
  }
}

/** Where audio bytes come from: a stem's file, this page's own file or the song's audio. */
export type AudioRequest =
  | { kind: 'stem'; artefactId: string; stemId: string }
  | { kind: 'local'; file: File }
  | { kind: 'source'; songId: string }

export type FetchAudio = (request: AudioRequest, signal: AbortSignal) => Promise<ArrayBuffer>

const fetchFromApi: FetchAudio = (request, signal) =>
  request.kind === 'stem'
    ? stemBytes(request.artefactId, request.stemId, signal)
    : request.kind === 'local'
      ? request.file.arrayBuffer()
      : sourceBytes(request.songId, signal)

interface ProviderProps {
  songId: string
  search: PracticeSearch
  guest?: boolean
  /** The API by default; stories pass generated audio. */
  fetchAudio?: FetchAudio
  /** The Fix page (27 §3.8): it plays spots, not the song, so nothing of it is a practice session
   * (no session, no resume state written) and `part` is the part being fixed. */
  fix?: { part?: InstrumentName | undefined } | undefined
  children: React.ReactNode
}

/** The provider for a screen that reads the song itself (the editor). */
export function PracticeProvider(props: ProviderProps) {
  const source = useSongAnalysis(props.songId)
  return <PracticeSession {...props} source={source} />
}

/** The provider under the practice route, which has already read the song to decide between the
 * waiting screen and practice (29 §6). */
export function PracticeSession({
  songId,
  search,
  guest = false,
  fetchAudio = fetchFromApi,
  fix,
  source,
  children,
}: ProviderProps & { source: SongAnalysis }) {
  // Practice as the learner left it for the Fix page (12 §4): read once, cleared once restored,
  // and only on the way back; the Fix page reads its part from it.
  const [handBack] = useState(() => readReturn(songId, { returning: !fix }))
  const data = usePracticeData(source, fix?.part ?? handBack?.part)
  const queryClient = useQueryClient()
  const defaults = usePracticeDefaults()
  const [audio] = useState(() => new PracticeAudio())
  const actor = useActorRef(playerMachine, {
    input: {
      engine: audio,
      speedPct: defaults.speedPct,
      countInBars: defaults.countInBars,
      rest: defaults.restBetween,
    },
  })
  const state = useSelector(actor, (snapshot) => snapshot.value as PlayerState)
  const player = useSelector(actor, (snapshot) => snapshot.context)
  const instrument = data.instrument
  const instrumentRef = useRef(instrument)
  instrumentRef.current = instrument
  const startOptions = (part: InstrumentName): MusicOptions => ({
    capo: 0,
    level: instrumentProfile(part).defaultLevel,
    fingeringMode: 'easiest',
  })
  const [options, setOptionsState] = useState<MusicOptions>(() =>
    handBack?.part === instrument
      ? {
          capo: handBack.capo,
          level: handBack.level,
          fingeringMode: handBack.fingeringMode ?? 'easiest',
          tuningMidi: handBack.tuningMidi,
        }
      : startOptions(instrument),
  )

  // One practice screen at a time: fresh UI state (a tool dialog on ?tab=, or as it was left for
  // the Fix page), the stored edits, a session and the wake lock. The Fix page is no session.
  const opening = useRef({ tab: search.tab, fix: fix !== undefined, handBack })
  useEffect(() => {
    const { tab: asked, fix: fixPage, handBack: left } = opening.current
    // `?tab=` opens the Loop or Mix dialog, the Progress dialog or the Aa popover (27 §1);
    // otherwise a dialog left open for the Fix page is open again, or none until asked for.
    const tool = fixPage
      ? null
      : asked === 'loop' || asked === 'mix'
        ? asked
        : !asked && left?.toolOpen
          ? left.tool
          : null
    usePracticeUi.setState({
      ...INITIAL_UI,
      tool,
      progressOpen: !fixPage && asked === 'progress',
      displayOpen: !fixPage && asked === 'display',
      ...(left ? { view: left.view, forceTab: left.forceTab } : {}),
    })
    configureCorrections({ queryClient })
    void hydrateCorrections()
    if (!fixPage) startSession(songId, instrumentRef.current)
    void audio
      .keepScreenOn()
      .then((held) => !held && usePracticeUi.setState({ screenMayLock: true }))
      .catch(() => undefined)
    return () => {
      if (!fixPage) endSession()
      void audio.dispose()
    }
  }, [songId, audio, queryClient])

  const soundDelayMs = defaults.soundDelayMs
  useEffect(() => audio.setDisplayOffset(soundDelayMs / 1000), [audio, soundDelayMs])
  // Squared so the slider's travel follows loudness rather than linear amplitude.
  const volumePct = defaults.volumePct
  useEffect(() => audio.setVolume((volumePct / 100) ** 2), [audio, volumePct])

  // Effective music: recomputed in the Worker when an input it depends on changes.
  const beatsDoc = data.beats.data
  // "Show original" (12 §4): the transcription as it came, without the learner's edits.
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const input: MusicInput | undefined = beatsDoc
    ? {
        beats: beatsDoc,
        chords: data.chords.data,
        notes: data.notes.data,
        ops: showOriginal
          ? { beats: [], chords: [], notes: [] }
          : { beats: data.ops.beats.ops, chords: data.ops.chords.ops, notes: data.ops.notes.ops },
        beatsRev: data.ops.beats.rev,
        swingBars: data.summary.data?.swing_bars,
        options,
      }
    : undefined
  // The summary carries the swing bars, so the music waits for it rather than being made twice.
  const opsReady =
    data.ops.beats.ready && data.ops.chords.ready && data.ops.notes.ready && !data.summary.isLoading
  // The key leads with the part, so music computed for another part is told apart.
  const keyOf = (
    part: InstrumentName,
    of: MusicInput,
    notes: { id: string | undefined; read: boolean },
  ) =>
    `${part}|` +
    JSON.stringify([
      data.entry.beats?.id,
      data.entry.chords?.id,
      notes.read ? notes.id : null,
      data.chords.data ? 1 : 0,
      of.ops,
      of.beatsRev,
      of.swingBars,
      of.options,
    ])
  const musicKey =
    input && opsReady
      ? keyOf(instrument, input, {
          id: data.entry.notes?.id,
          read: data.notes.data !== undefined,
        })
      : ''
  const musicState = useMusic(input, musicKey)
  // A level, tuning or edit that could not be written out (07 §6): the notation on screen stays, so
  // the controls go back to what it shows, and the learner is told instead of left guessing.
  const written = useRef<{ part: InstrumentName; options: MusicOptions } | undefined>(undefined)
  const musicAnswered = useEffectEvent((failed: boolean) => {
    if (!failed) {
      written.current = { part: instrument, options }
      return
    }
    const known = written.current
    setOptionsState(known?.part === instrument ? known.options : startOptions(instrument))
    toast.add({ title: m['practice.notation_unwritten'](), type: 'error' })
  })
  const { key: answeredKey, failed: musicFailed } = musicState
  useEffect(() => {
    if (answeredKey !== undefined && answeredKey === musicKey) musicAnswered(musicFailed)
  }, [answeredKey, musicFailed, musicKey])

  // A switch of part (29 §6) is prepared before it is shown, so the notation never drops to the
  // chords in between and no part's notation stands under another part's name.
  const ahead = data.ahead
  // What the next part opens with: its level and capo, and whether on its notation (not chords).
  const [aheadPlan, setAheadPlan] = useState({ options, paper: false })
  const aheadInput: MusicInput | undefined =
    ahead && input
      ? {
          ...input,
          notes: ahead.notes.data,
          ops: showOriginal ? input.ops : { ...input.ops, notes: ahead.ops.ops },
          options: aheadPlan.options,
        }
      : undefined
  const aheadKey =
    ahead && aheadInput && data.ops.beats.ready && data.ops.chords.ready && ahead.ops.ready
      ? !ahead.notes.isLoading
        ? keyOf(ahead.instrument, aheadInput, {
            id: ahead.entry.notes?.id,
            read: ahead.notes.data !== undefined,
          })
        : ''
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
  const effectiveBeats = music?.beats ?? beatsDoc
  const grid = effectiveBeats ? gridOf(effectiveBeats) : undefined
  // "It's right" (12 §4): a confirmed chord or note keeps its place and loses its unsure mark.
  const chordOps = data.ops.chords.ops
  const noteOps = data.ops.notes.ops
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
    const beats = aheadMusic?.beats ?? beatsDoc
    if (!aheadPlan.paper || !aheadMusic?.tab || !aheadNoteOps || !showsTab || !beats) {
      return undefined
    }
    const paperGrid = gridOf(beats)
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
  const channels = useMemo(
    () => (data.stems.data ? mixChannels(data.stems.data, instrument) : []),
    [data.stems.data, instrument],
  )

  // The first load is in (27 §4): the song, its analysis, every artefact it has and the music
  // made from them, so the screen opens complete. It stays true: a part's notes fetched after a
  // switch arrive as a layer.
  const loads = [
    data.song,
    data.analysis,
    data.summary,
    data.beats,
    data.stems,
    data.chords,
    data.notes,
  ]
  const firstLoadIn =
    !loads.some((query) => query.isLoading) &&
    opsReady &&
    (musicKey === '' || musicState.key === musicKey)
  const [settled, setSettled] = useState(firstLoadIn)
  if (firstLoadIn && !settled) setSettled(true)

  const local = localFile(songId)
  // The load in flight (or done) and its key: a re-render never cancels it, a new source does.
  const loading = useRef<{ key: string; abort: AbortController } | null>(null)
  // Stems that are loaded stay loaded whatever the part on screen (29 §6): a part switch never
  // changes the audio, also on a song whose stems don't include that part.
  const stemsId = data.entry.stems?.id
  const stemsLoadedKey = stemsId !== undefined && loading.current?.key === `stems:${stemsId}`
  const targetKey = audioSourceKey({
    stemsId: channels.length > 0 || stemsLoadedKey ? stemsId : undefined,
    local: local !== undefined,
    sourceKind: data.song.data?.source_kind,
    download: data.analysis.data?.stages['url_import']?.status,
    analysed: Boolean(data.song.data?.latest_analysis || data.upload?.analysisId),
  })
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('none')
  const [missingIds, setMissingIds] = useState<readonly string[]>([])
  const [reloads, setReloads] = useState(0)
  const reloadAudio = () => {
    actor.send({ type: 'UNLOADED' })
    // The new audio opens where this one stopped.
    audio.seek(audio.position())
    loading.current?.abort.abort()
    loading.current = null
    setReloads((count) => count + 1)
  }
  // The audio is decoded once for every part (29 §6): a lane's role follows the part on screen.
  const [decoded, setLanes] = useState<Lane[]>([])
  const lanes = useMemo(
    () =>
      decoded.map((lane) => {
        const role = channels.find((c) => c.stemId === lane.id)?.role
        return role && role !== lane.role ? { ...lane, role } : lane
      }),
    [decoded, channels],
  )
  // One of a song's stems that arrived alone is still a stem: it has the mixer's channel.
  const stemsLoaded = lanes.some((lane) => lane.role !== 'mix')
  const layers: Layers = {
    beats: grid !== undefined,
    // Once the stems are decoded and playing through the mixer, not just listed.
    stems: stemsLoaded,
    chords: (view?.chords.length ?? 0) > 0,
    tab: music?.tab !== undefined,
    roll: (music?.piano?.notes.length ?? 0) > 0,
    // The sung notes, whatever the level shows: at Chords the melody page stays, without notes.
    melody: (music?.melody?.sung ?? 0) > 0,
    drums: (music?.drums?.hits.length ?? 0) > 0,
  }
  const busy = BUSY.includes(state)
  useEffect(() => {
    usePlaybackActive.setState({ active: busy })
  }, [busy])
  useEffect(() => () => usePlaybackActive.setState({ active: false }), [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloads asks for the same source again
  useEffect(() => {
    // Never swap audio under the learner's hands: a new source waits until playback stops.
    if (!targetKey || loading.current?.key === targetKey || busy) return
    const replacing = loading.current !== null
    loading.current?.abort.abort()
    const abort = new AbortController()
    loading.current = { key: targetKey, abort }
    if (replacing) actor.send({ type: 'UNLOADED' })
    setAudioStatus('loading')
    void (async () => {
      let inputs: AudioInput[]
      let duration: number | undefined
      const stems = data.entry.stems
      if (targetKey.startsWith('stems:') && stems && data.stems.data) {
        inputs = await loadStems(
          channels,
          (stemId) => fetchAudio({ kind: 'stem', artefactId: stems.id, stemId }, abort.signal),
          abort.signal,
        )
        duration = data.stems.data.duration_s
      } else if (targetKey === 'local' && local) {
        inputs = [
          {
            id: 'mix',
            role: 'mix',
            bytes: await fetchAudio({ kind: 'local', file: local }, abort.signal),
          },
        ]
      } else {
        inputs = [
          {
            id: 'mix',
            role: 'mix',
            bytes: await fetchAudio({ kind: 'source', songId }, abort.signal),
          },
        ]
      }
      const prepared = await audio.prepare(inputs, duration)
      if (abort.signal.aborted) return
      setLanes(prepared)
      const arrived = new Set(prepared.map((lane) => lane.id))
      setMissingIds(
        targetKey.startsWith('stems:')
          ? channels.map((c) => c.stemId).filter((id) => !arrived.has(id))
          : [],
      )
      setAudioStatus('ready')
      actor.send({ type: 'LOADED' })
    })().catch(() => {
      if (abort.signal.aborted) return
      // The source may not be in storage yet (upload in another tab): try again on a change.
      loading.current = null
      setAudioStatus('failed')
    })
  }, [
    targetKey,
    busy,
    actor,
    audio,
    channels,
    data.entry.stems,
    data.stems.data,
    local,
    songId,
    fetchAudio,
    reloads,
  ])
  useEffect(() => () => loading.current?.abort.abort(), [])

  useEffect(() => {
    if (data.song.data) audio.setTitle(data.song.data.title)
  }, [audio, data.song.data])

  // Beat grid → engine (count-in, metronome, beat events) and machine.
  useEffect(() => {
    if (!effectiveBeats) return
    audio.setBeats(effectiveBeats.beats.map((b) => ({ time: b.t, downbeat: b.is_downbeat })))
    actor.send({ type: 'SET_BEATS', hasBeats: true })
  }, [effectiveBeats, audio, actor])

  // The mix: saved per stem in player_state; the engine gets linear gains.
  const [savedMix, setSavedMix] = useState<Mix | undefined>(undefined)
  const deviceDefault = useMixerPrefs((s) => s.defaults[instrument])
  const baseMix = useMemo(() => defaultMix(channels, deviceDefault), [channels, deviceDefault])
  const mix = useMemo(() => resolveMix(channels, savedMix, baseMix), [channels, savedMix, baseMix])
  const clickDb = useMixerPrefs((s) => s.clickDb)
  useEffect(() => audio.setClickLevel(clickDb), [audio, clickDb])
  // The library's miniature of the song (27 §3.5): your part once its stem is decoded, the song
  // before that. A visitor's example song stays on the device and has no library.
  const mapLane = lanes.find((lane) => lane.role === 'part') ?? lanes[0]
  // Its waveform is read once the song is playable; the map fills in when it arrives.
  const unread = mapLane?.rms.length === 0 ? mapLane : undefined
  const unreadId = unread?.id
  const unreadPeaks = unread?.peaks
  useEffect(() => {
    if (unreadId === undefined) return
    audio
      .levels(unreadId)
      .then((levels) =>
        // The same lane of the same audio: another source's lane can have the same id.
        setLanes((lanes) =>
          lanes.map((lane) => (lane.peaks === unreadPeaks ? { ...lane, ...levels } : lane)),
        ),
      )
      .catch(() => undefined)
  }, [audio, unreadId, unreadPeaks])
  useEffect(() => {
    const waveform = mapLane && !guest ? waveformSummary(mapLane.rms) : null
    // Not saved: the next visit sends it again.
    if (waveform) void client.songs.update({ id: songId, waveform }).catch(() => undefined)
  }, [mapLane, guest, songId])
  // The Fix page plays the recording as its question needs it (model/fix-listen.ts), never the
  // learner's mix.
  const fixing = fix !== undefined
  const fixSound = usePracticeUi((s) => s.fixSound)
  const heard = useMemo(
    () => (fixing ? soundMix(channels, fixSound) : mix),
    [channels, fixing, fixSound, mix],
  )
  // Before the stems exist the one lane is the song itself.
  const songMuted = fixing && fixSound === 'silent'
  useEffect(() => {
    const states = channels.map((c) => heard[c.stemId] ?? { gain_db: 0, muted: false, solo: false })
    // The limiter rule (12 §7): the loudest audible stem plays at unity, the balance kept.
    const limited = limitToUnity(
      states.map((s) => (s.muted ? Number.NEGATIVE_INFINITY : s.gain_db)),
    )
    // The engine's channels are the lanes as they were decoded; the mixer's order ("Your part"
    // first) changes with the part.
    audio.setMixer(
      stemsLoaded
        ? lanes.map((lane) => {
            const i = channels.findIndex((c) => c.stemId === lane.id)
            const s = states[i] ?? { gain_db: 0, muted: false, solo: false }
            const gainDb = s.muted ? s.gain_db : (limited[i] ?? s.gain_db)
            const soloGainDb = channels[i]?.soloGainDb
            return {
              gainDb,
              muted: s.muted,
              soloed: s.solo,
              ...(soloGainDb === undefined ? {} : { soloGainDb }),
            }
          })
        : [{ gainDb: 0, muted: songMuted, soloed: false }],
    )
  }, [audio, channels, lanes, heard, stemsLoaded, songMuted])

  // Loop clips (12 §5): the active loop is a clip so it survives a reload; an unnamed clip is
  // reused for the next loop instead of piling up.
  const clipsQuery = useQuery(orpc.loops.list.queryOptions({ input: { id: songId } }))
  const clips = clipsQuery.data?.items ?? []
  const [clipId, setClipId] = useState<string | null>(null)
  const clip = clips.find((c) => c.id === clipId)
  const [best, setBest] = useState<number | null>(null)
  useEffect(() => setBest(clip?.best_clean_tempo_pct ?? null), [clip?.best_clean_tempo_pct])

  // The speed ladder (12 §5, 21 V1): the machine holds it; the clip keeps it, place included, so
  // a reload picks up on the same rung. Guests have no account flags: the declared default counts.
  const me = useQuery(meQuery).data
  const ladderEnabled = me?.flags['v1.speed_trainer'] ?? FLAGS['v1.speed_trainer'].default
  /** The trainer to store now: a move waiting for the seam is already where the learner is. */
  const trainerNow = () => {
    const { ladder, speedPct, pendingSpeed } = actor.getSnapshot().context
    return ladder ? toTrainer(ladder, pendingSpeed ?? speedPct) : null
  }
  const clipIdRef = useRef(clipId)
  clipIdRef.current = clipId
  const ladderTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The loop's clip may still be on its way to the server: the ladder is saved once it has an id.
  const ladderUnsaved = useRef(false)
  const saveLadder = () => {
    clearTimeout(ladderTimer.current)
    ladderTimer.current = setTimeout(() => {
      const loopId = clipIdRef.current
      ladderUnsaved.current = !loopId
      if (!loopId) return
      void client.loops
        .update({ id: songId, loop_id: loopId, trainer: trainerNow() })
        .then((saved) =>
          queryClient.setQueryData(
            orpc.loops.list.queryKey({ input: { id: songId } }),
            (list: { items: Clip[] } | undefined) =>
              list && { items: list.items.map((c) => (c.id === saved.id ? saved : c)) },
          ),
        )
        .catch(() => undefined)
    }, 300)
  }

  useEffect(() => {
    if (clipId && ladderUnsaved.current) saveLadder()
  })

  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const persistLoop = (range: LoopRange) => {
    if (!grid) return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const fields = {
        ...clipBeats(grid, range),
        start_s: range.start,
        end_s: range.end,
        ...(ladderEnabled ? { trainer: trainerNow() } : {}),
      }
      const reuse = clip && clip.name === null ? clip.id : null
      const request = reuse
        ? client.loops.update({ id: songId, loop_id: reuse, ...fields })
        : client.loops.create({
            id: songId,
            ...fields,
            count_in_bars: player.countInBars,
            rest_between: player.rest,
          })
      void request
        .then((saved) => {
          setClipId(saved.id)
          return queryClient.invalidateQueries({
            queryKey: orpc.loops.list.queryKey({ input: { id: songId } }),
          })
        })
        .catch(() => undefined)
    }, 500)
  }

  /** Puts the ladder on the loop and the speed on its rung (never above the goal). */
  const applyLadder = (ladder: Ladder, speedPct: number) => {
    const pct = Math.min(ladder.settings.end_pct, speedPct)
    if (pct !== actor.getSnapshot().context.speedPct) {
      actor.send({ type: 'SET_SPEED', pct })
      showHud(m['ladder.hud_speed']({ speed: formatPercent(pct) }))
    }
    actor.send({ type: 'SET_LADDER', ladder })
  }

  const setLadder = (settings: LadderSettings | null) => {
    const { ladder, speedPct } = actor.getSnapshot().context
    if (!settings) {
      actor.send({ type: 'SET_LADDER', ladder: null })
    } else if (!ladder) {
      // Turned on: the loop starts on the ladder's first rung.
      applyLadder({ settings, clean: 0, misses: 0 }, settings.start_pct)
    } else {
      // Settings changed: the counts stay; the speed only moves when it falls off the ladder.
      applyLadder(
        { ...ladder, settings, clean: Math.min(ladder.clean, settings.plays_per_step) },
        Math.max(settings.start_pct, speedPct),
      )
    }
    saveLadder()
  }

  const setLoop = (range: LoopRange | null, method?: 'tap' | 'numeric' | 'clip') => {
    const { loop: previous, speedPct } = actor.getSnapshot().context
    actor.send({ type: 'SET_LOOP', loop: range })
    if (range && method) {
      track('loop_created', { method, bars: range.endBar - range.startBar + 1 })
    }
    usePracticeUi.setState({ promptPass: 0 })
    if (range) {
      actor.send({
        type: 'SET_REST',
        rest: player.rest,
        restSeconds: restSeconds(grid ?? null, range, player.rest),
      })
      // A new loop gets the ladder when Settings say so (27 §3.9); it never speeds the learner
      // up. A loop that is only moved or resized keeps what it had.
      if (!previous && ladderEnabled && defaults.ladderNewLoops) {
        const settings = defaultLadder(null, defaults.ladderCleanPasses, speedPct)
        applyLadder({ settings, clean: 0, misses: 0 }, settings.start_pct)
      }
      persistLoop(range)
      setBest(null)
    } else {
      actor.send({ type: 'SET_LADDER', ladder: null })
      setClipId(null)
    }
  }

  const selectClip = (saved: Clip, method?: 'clip') => {
    if (method) track('loop_created', { method, bars: saved.end_bar - saved.start_bar + 1 })
    clearTimeout(saveTimer.current)
    setClipId(saved.id)
    const range = {
      startBar: saved.start_bar,
      endBar: saved.end_bar,
      start: saved.start_s,
      end: saved.end_s,
    }
    actor.send({ type: 'SET_LOOP', loop: range })
    actor.send({
      type: 'SET_REST',
      rest: saved.rest_between,
      restSeconds: restSeconds(grid ?? null, range, saved.rest_between),
    })
    actor.send({
      type: 'SET_COUNT_IN',
      on: saved.count_in_bars > 0,
      bars: Math.max(1, saved.count_in_bars),
    })
    usePracticeUi.setState({ promptPass: 0 })
    if (saved.trainer && ladderEnabled) {
      const { ladder, speedPct } = fromTrainer(saved.trainer)
      applyLadder(ladder, speedPct)
    } else {
      actor.send({ type: 'SET_LADDER', ladder: null })
    }
  }

  // The ladder moved the speed at a seam, or ended the loop at its goal: say so, keep the place.
  const ladderMoves = player.ladderMoves.count
  const ladderFinishes = player.ladderFinishes
  const announced = useRef({ moves: 0, finishes: 0 })
  useEffect(() => {
    const context = actor.getSnapshot().context
    if (ladderMoves > announced.current.moves) {
      showHud(m['ladder.hud_speed']({ speed: formatPercent(context.speedPct) }))
    }
    if (ladderFinishes > announced.current.finishes) {
      showHud(m['ladder.hud_goal']({ speed: formatPercent(context.speedPct) }))
    }
    announced.current = { moves: ladderMoves, finishes: ladderFinishes }
  }, [ladderMoves, ladderFinishes, actor])

  // What each part was left on (29 §5): its view, mix, tuning and fingering, from the saved state
  // and from this visit; its level and capo for this visit only.
  type PartMemory = { view?: NonNullable<ResumeState['view']>; mix?: Mix; options?: MusicOptions }
  const remembered = useRef<Partial<Record<InstrumentName, PartMemory>>>({})
  // An example song has no audio of its own to analyse again (13 §1), and a visitor has no
  // account to do it with: its one part is all there is, so nothing offers to find the others.
  const example = guest || data.song.data?.source_kind === 'example'
  const parts = useMemo(
    () => (example && data.parts.older ? { ...data.parts, older: false } : data.parts),
    [data.parts, example],
  )
  const optionsFor = (part: InstrumentName) =>
    remembered.current[part]?.options ?? startOptions(part)
  /** Shows `to`: its view, mix, level and capo, with the music prepared for it if there is any. */
  const showPart = (to: InstrumentName) => {
    const from = instrument
    const ui = usePracticeUi.getState()
    const view = savedView(ui.view, ui.forceTab)
    remembered.current[from] = {
      ...(view ? { view } : {}),
      ...(savedMix ? { mix: savedMix } : {}),
      options,
    }
    const next = remembered.current[to] ?? partSaved(data.song.data?.player_state ?? {}, to, false)
    usePracticeUi.setState({
      editor: null,
      view: next.view === 'chords_only' ? 'chords' : null,
      forceTab: next.view === 'tab',
      selection: INITIAL_UI.selection,
    })
    setSavedMix(next.mix as Mix | undefined)
    setOptionsState(optionsFor(to))
    setPrepared(aheadMusic ? { key: aheadKey, music: aheadMusic } : undefined)
    data.setAhead(null)
    data.setPart(to)
    track('part_switched', { from, to, song_ready: !parts.older })
  }
  const setPart = (to: InstrumentName) => {
    if (!parts.parts.some((part) => part.instrument === to)) return
    // The press is confirmed at once (27 §3.7.6); the screen follows when the music is there.
    if (to !== (ahead?.instrument ?? instrument)) {
      showHud(m['practice.hud_part']({ part: instrumentLabel(to) }))
    }
    if (to === instrument) {
      data.setAhead(null)
      return
    }
    const saved = (
      remembered.current[to] ?? partSaved(data.song.data?.player_state ?? {}, to, false)
    ).view
    const chordsOnly = parts.parts.some((part) => part.instrument === to && part.chordsOnly)
    setAheadPlan({
      options: optionsFor(to),
      paper: saved === 'tab' || (saved !== 'chords_only' && !chordsOnly),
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
  const paperDrawn = () => {
    if (aheadReady && pending !== undefined) showPart(pending)
  }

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
      wasFinding.current ??= older ? 'parts' : 'analysis'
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

  // Resume (13 §5): search params first (bookmarkable), then the song's player_state.
  const resumed = useRef(false)
  const [isResumed, setIsResumed] = useState(false)
  useEffect(() => {
    const song = data.song.data
    if (resumed.current || !song || !clipsQuery.isFetched) return
    // A saved clip or a ?loop= needs the bars, so wait for the beat grid when the song has one.
    const left = fix ? undefined : handBack
    if (
      (song.player_state.selected_loop_id || search.loop || left?.loop) &&
      !grid &&
      data.entry.beats
    )
      return
    resumed.current = true
    setIsResumed(true)
    for (const [key, saved] of Object.entries(song.player_state.parts ?? {})) {
      const part = key as InstrumentName
      remembered.current[part] = {
        ...(saved.view ? { view: saved.view } : {}),
        ...(saved.mix ? { mix: saved.mix } : {}),
        options: { ...startOptions(part), ...savedTabChoices(song.player_state, part) },
      }
    }
    const plan = planResume({
      search,
      saved: song.player_state,
      instrument,
      level: options.level,
      channels: channels.length > 0,
      grid,
      clips,
    })
    const { level } = plan
    if (level && !handBack) setOptionsState((current) => ({ ...current, level }))
    const choices = savedTabChoices(song.player_state, instrument)
    if (handBack?.part !== instrument && Object.keys(choices).length > 0) {
      setOptionsState((current) => ({ ...current, ...choices }))
    }
    const speed = handBack?.speedPct ?? plan.speed
    if (speed !== undefined) actor.send({ type: 'SET_SPEED', pct: speed })
    setSavedMix(
      left
        ? left.mix
        : 'preset' in plan.mix
          ? presetMix(channels, plan.mix.preset)
          : plan.mix.saved,
    )
    if (!handBack && plan.view === 'tab') usePracticeUi.setState({ forceTab: true })
    else if (!handBack && plan.view === 'chords') usePracticeUi.setState({ view: 'chords' })
    // The Fix page's loop is the spot's (fix-player.ts); Practice comes back as left.
    if (fix) return
    if (left) {
      const leftClip = left.clipId ? clips.find((c) => c.id === left.clipId) : undefined
      if (leftClip) selectClip(leftClip)
      else if (left.loop && grid) setLoop(barRange(grid, left.loop.startBar, left.loop.endBar))
      if (left.loop && !left.loopOn) actor.send({ type: 'SET_LOOP_ON', on: false })
      // The clip's own speed gives way to the one the learner left at.
      if (leftClip) actor.send({ type: 'SET_SPEED', pct: left.speedPct })
      actor.send({ type: 'SEEK', seconds: left.positionS })
      clearReturn(songId)
      return
    }
    if (plan.loop && 'range' in plan.loop) {
      setLoop(plan.loop.range)
    } else if (plan.loop) {
      selectClip(plan.loop.clip)
    }
    if (plan.seek !== undefined) actor.send({ type: 'SEEK', seconds: plan.seek })
  })

  // Resume state out: debounced whole-state PATCH, and a keepalive send when the page goes.
  const [writer] = useState(() => createResumeWriter(songId))
  const resumeView = usePracticeUi((s) => savedView(s.view, s.forceTab))
  const own = {
    ...(resumeView ? { view: resumeView } : {}),
    ...(channels.length > 0 ? { mix } : {}),
  }
  // The view and the mix are kept per part (29 §5); the top-level pair is the part on screen. The
  // tuning and the fingering are the part's alone.
  const resumeState: ResumeState = {
    speed_pct: player.speedPct,
    ...own,
    selected_loop_id: clipId,
    parts: {
      ...Object.fromEntries(
        Object.entries(remembered.current).map(([part, { options: left, ...kept }]) => [
          part,
          { ...kept, ...(left ? tabChoices(left) : {}) },
        ]),
      ),
      [instrument]: { ...own, ...tabChoices(options) },
    },
  }
  const resumeKey = JSON.stringify(resumeState)
  // The Fix page's loop and speed are the spot's, never the learner's to resume.
  const writes = fix === undefined
  useEffect(() => {
    if (!resumed.current || !writes) return
    writer.write(
      { ...(JSON.parse(resumeKey) as ResumeState), position_s: audio.position() },
      instrument,
    )
  }, [resumeKey, writer, audio, instrument, writes])
  useEffect(() => {
    if (!resumed.current || busy || !writes) return
    writer.write(
      { ...(JSON.parse(resumeKey) as ResumeState), position_s: audio.position() },
      instrument,
    )
  }, [busy, resumeKey, writer, audio, instrument, writes])
  useEffect(() => {
    const leave = () => {
      writer.flush()
      void flushPractice()
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [writer])

  // Engine events → machine, pass prompt and the visual beat counter.
  useEffect(() => {
    audio.onEvent((event) => {
      switch (event.type) {
        case 'started':
          actor.send({ type: 'ENGINE.STARTED' })
          usePracticeUi.setState({ beat: null })
          return
        case 'loopWrap':
        case 'stopReached': {
          actor.send({
            type: event.type === 'loopWrap' ? 'ENGINE.LOOP_WRAP' : 'ENGINE.STOP_REACHED',
          })
          const snapshot = actor.getSnapshot()
          // The Fix page loops the spot to listen, not to be rated.
          if (snapshot.context.loop && !fixing) {
            usePracticeUi.setState({ promptPass: snapshot.context.pass })
          }
          return
        }
        case 'ended':
          actor.send({ type: 'ENGINE.ENDED' })
          return
        case 'underrun':
          track('audio_underrun', {
            rate: actor.getSnapshot().context.speedPct / 100,
            preset: event.event.tier,
          })
          return
        case 'interrupted':
          actor.send({ type: 'ENGINE.INTERRUPTED' })
          return
        case 'countIn': {
          const delay = Math.max(0, event.at - performance.now())
          setTimeout(
            () =>
              usePracticeUi.setState({
                beat: { index: event.index, accent: event.accent, countIn: true },
              }),
            delay,
          )
          return
        }
        default:
          return
      }
    })
  }, [audio, actor, fixing])

  const setMix = (next: Mix) => setSavedMix(next)
  const applyPreset = (preset: MixPreset) => {
    setSavedMix(presetMix(channels, preset))
    // The analytics enum predates Rhythm only (a contracts change); its use isn't counted yet.
    if (preset !== 'rhythm') {
      track('mix_preset_applied', {
        preset:
          preset === 'part-loud' ? 'part_loud' : preset === 'minus-one' ? 'minus_one' : 'original',
      })
    }
    showHud(presetName(preset))
  }

  const setSpeed = (pct: number) => {
    const clamped = Math.min(100, Math.max(50, Math.round(pct)))
    actor.send({ type: 'SET_SPEED', pct: clamped })
    track('speed_changed', { speed_pct: clamped, input_mode: lastInput() })
    showHud(m['practice.hud_speed']({ speed: formatPercent(clamped) }))
    if (player.ladder) saveLadder()
  }

  const togglePlay = () => {
    actor.send({ type: 'TOGGLE' })
  }

  const transport = createTransport(
    { grid, player, music },
    {
      send: actor.send,
      position: () => audio.position(),
      cue: (pitch) => audio.cue(pitch),
      hud: (hud) => showHud(hudText(hud)),
      setLoop,
    },
  )

  const markPass = (outcome: 'clean' | 'not_yet') => {
    recordAttempt({ loopClipId: clip?.id, tempoPct: player.speedPct, outcome })
    track('loop_pass_completed', { tempo_pct: player.speedPct, outcome, input_mode: lastInput() })
    if (outcome === 'clean') setBest((previous) => Math.max(previous ?? 0, player.speedPct))
    usePracticeUi.setState({ promptPass: 0 })
    showHud(outcome === 'clean' ? m['practice.felt_clean']() : m['practice.not_yet']())
    // The ladder counts the pass (and may move at the seam); a loop waiting for the answer goes on.
    actor.send({ type: 'PASS_RATED', outcome })
    if (player.ladder) saveLadder()
  }

  const artefactFor = (kind: Edit['kind']) =>
    kind === 'chords' ? data.entry.chords : kind === 'notes' ? data.entry.notes : data.entry.beats

  const apply = ({ kind, ...change }: Edit, group: string): boolean => {
    const target = artefactFor(kind)
    if (!target) return false
    applyCorrection(target.id, change, group)
    const doc =
      kind === 'chords' ? data.chords.data : kind === 'notes' ? data.notes.data : data.beats.data
    const model = doc?.models[0]
    trackCorrection(kind, change.op.op, model)
    return true
  }

  // Optimistic (26 §13): the edit shows at once.
  const edit = (changes: Edit[]) => {
    const group = uuidv7()
    return changes.filter((change) => apply(change, group)).length > 0 ? group : null
  }

  // Refused ops roll back with a notice (26 §13); on the Fix page it is in the page itself.
  const rejected = useCorrections((s) => s.rejected)
  useEffect(() => {
    if (rejected === 0 || fixing) return
    toast.add({ title: m['editor.rejected'](), type: 'error' })
    dismissRejected()
  }, [rejected, fixing])

  const value: PracticeValue = {
    songId,
    guest,
    data,
    settled,
    audio,
    audioStatus,
    missingStems: channels.filter((c) => missingIds.includes(c.stemId)),
    reloadAudio,
    resumed: isResumed,
    lanes,
    state,
    player,
    send: actor.send,
    music,
    musicState,
    musicCurrent: musicKey !== '' && musicState.key === musicKey,
    grid,
    view,
    layers,
    parts,
    setPart,
    nextPart: () => setPart(nextPart(parts, ahead?.instrument ?? instrument)),
    findParts,
    findingParts: data.rerun || findingStarted,
    nextPaper: pending !== undefined && aheadReady ? nextPaper : undefined,
    tabViews,
    paperDrawn,
    channels,
    mix,
    setMix,
    applyPreset,
    mixChanged: channels.length > 0 && !sameMix(channels, mix, baseMix),
    resetMix: () => setSavedMix(baseMix),
    saveDefaultMix: () => {
      useMixerPrefs.getState().setDefault(instrument, toDefault(channels, mix))
      showHud(m['mixer.default_saved']({ part: instrumentLabel(instrument).toLowerCase() }))
    },
    options,
    setOptions: (patch) => setOptionsState((current) => ({ ...current, ...patch })),
    clips,
    clip,
    best,
    selectClip,
    ladderEnabled,
    ladder:
      player.ladder && player.loop
        ? {
            ...ladderView(player.ladder, player.pendingSpeed ?? player.speedPct),
            speedPct: player.pendingSpeed ?? player.speedPct,
          }
        : null,
    setLadder,
    tapBar: (bar) => {
      if (!grid) return
      noteInput('touch')
      const next = tapBar(usePracticeUi.getState().selection, bar, grid)
      usePracticeUi.setState({ selection: next })
      // A tap means "go here": while paused the first tap also takes the playhead to the bar.
      // While it plays it only marks the loop's start, so a stray touch never moves the song.
      if (next.kind === 'armed' && !audio.playing()) {
        actor.send({ type: 'SEEK', seconds: grid.barStart(bar) })
      }
      if (next.kind === 'active') {
        setLoop(next.range, 'tap')
        showHud(hudText({ kind: 'loop', range: next.range }))
      }
    },
    setLoop,
    togglePlay,
    restart: transport.restart,
    stepBar: transport.stepBar,
    setSpeed,
    markPass,
    edit,
    undo: () => {
      if (undoCorrection()) showHud(m['editor.undone']())
    },
    redo: () => {
      if (redoCorrection()) showHud(m['editor.redone']())
    },
    stepPhrase: transport.stepPhrase,
    loopPhrase: transport.loopPhrase,
    cueNote: transport.cueNote,
    artefactFor,
  }
  return <Context.Provider value={value}>{children}</Context.Provider>
}
