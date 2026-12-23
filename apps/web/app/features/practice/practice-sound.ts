import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActorRefFrom } from 'xstate'
import { client } from '@/lib/api'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { track } from '@/lib/track'
import { localFile } from '../import/local-files'
import { presetName } from './mix-copy'
import { useMixerPrefs } from './mixer-prefs'
import { audioSourceKey } from './model/audio-source'
import { type PracticeData, sourceBytes, stemBytes } from './model/data'
import { soundMix } from './model/fix-listen'
import { loadStems } from './model/load-stems'
import {
  defaultMix,
  engineMix,
  type Mix,
  type MixPreset,
  mixChannels,
  presetMix,
  resolveMix,
  sameMix,
  toDefault,
} from './model/mixer'
import type { playerMachine } from './model/player-machine'
import type { AudioInput, Lane, PracticeAudio } from './model/practice-audio'
import { waveformSummary } from './model/waveform-summary'
import { showHud, usePracticeUi } from './practice-store'

// What is heard: the song's audio (its stems, else this page's own file, else the song itself),
// loaded once and swapped only while nothing plays, and the mix it is played through (12 §4, §7).

export type AudioStatus = 'none' | 'loading' | 'ready' | 'failed'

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

export function usePracticeSound({
  songId,
  data,
  audio,
  actor,
  busy,
  guest,
  fixing,
  fetchAudio = fetchFromApi,
}: {
  songId: string
  data: PracticeData
  audio: PracticeAudio
  actor: ActorRefFrom<typeof playerMachine>
  /** The song is playing, or about to go on: its audio is left alone. */
  busy: boolean
  guest: boolean
  /** The Fix page is open: its question decides what is heard, not the learner's mix. */
  fixing: boolean
  /** The API by default; stories pass generated audio. */
  fetchAudio?: FetchAudio | undefined
}) {
  // Not for the React Compiler: which audio to load depends on the load in flight and on this
  // page's own files, neither of them state, so it is worked out on every render.
  'use no memo'
  const { soundDelayMs, volumePct } = usePracticeDefaults()
  useEffect(() => audio.setDisplayOffset(soundDelayMs / 1000), [audio, soundDelayMs])
  // Squared so the slider's travel follows loudness rather than linear amplitude.
  useEffect(() => audio.setVolume((volumePct / 100) ** 2), [audio, volumePct])

  const instrument = data.instrument
  const channels = useMemo(
    () => (data.stems.data ? mixChannels(data.stems.data, instrument) : []),
    [data.stems.data, instrument],
  )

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
  const [status, setStatus] = useState<AudioStatus>('none')
  const [missingIds, setMissingIds] = useState<readonly string[]>([])
  const [reloads, setReloads] = useState(0)
  const reload = () => {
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloads asks for the same source again
  useEffect(() => {
    // Never swap audio under the learner's hands: a new source waits until playback stops.
    if (!targetKey || loading.current?.key === targetKey || busy) return
    const replacing = loading.current !== null
    loading.current?.abort.abort()
    const abort = new AbortController()
    loading.current = { key: targetKey, abort }
    if (replacing) actor.send({ type: 'UNLOADED' })
    setStatus('loading')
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
      } else {
        const request: AudioRequest =
          targetKey === 'local' && local
            ? { kind: 'local', file: local }
            : { kind: 'source', songId }
        inputs = [{ id: 'mix', role: 'mix', bytes: await fetchAudio(request, abort.signal) }]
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
      setStatus('ready')
      actor.send({ type: 'LOADED' })
    })().catch(() => {
      if (abort.signal.aborted) return
      // The source may not be in storage yet (upload in another tab): try again on a change.
      loading.current = null
      setStatus('failed')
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

  // The mix: saved per stem in player_state; the engine gets linear gains.
  const [chosenMix, setMix] = useState<Mix | undefined>(undefined)
  const deviceDefault = useMixerPrefs((s) => s.defaults[instrument])
  const baseMix = useMemo(() => defaultMix(channels, deviceDefault), [channels, deviceDefault])
  const mix = useMemo(
    () => resolveMix(channels, chosenMix, baseMix),
    [channels, chosenMix, baseMix],
  )
  const clickDb = useMixerPrefs((s) => s.clickDb)
  useEffect(() => audio.setClickLevel(clickDb), [audio, clickDb])
  // The Fix page plays the recording as its question needs it (model/fix-listen.ts), never the
  // learner's mix.
  const fixSound = usePracticeUi((s) => s.fixSound)
  const heard = useMemo(
    () => (fixing ? soundMix(channels, fixSound) : mix),
    [channels, fixing, fixSound, mix],
  )
  // Before the stems exist the one lane is the song itself.
  const songMuted = fixing && fixSound === 'silent'
  useEffect(() => {
    audio.setMixer(
      stemsLoaded
        ? engineMix(
            channels,
            heard,
            lanes.map((lane) => lane.id),
          )
        : [{ gainDb: 0, muted: songMuted, soloed: false }],
    )
  }, [audio, channels, lanes, heard, stemsLoaded, songMuted])

  const applyPreset = (preset: MixPreset) => {
    setMix(presetMix(channels, preset))
    // The analytics enum predates Rhythm only (a contracts change); its use isn't counted yet.
    if (preset !== 'rhythm') {
      track('mix_preset_applied', {
        preset:
          preset === 'part-loud' ? 'part_loud' : preset === 'minus-one' ? 'minus_one' : 'original',
      })
    }
    showHud(presetName(preset))
  }

  return {
    status,
    /** The channels whose audio didn't arrive; the song plays without them. */
    missing: channels.filter((c) => missingIds.includes(c.stemId)),
    /** Loads the song's audio again, pausing it first. */
    reload,
    lanes,
    /** The stems are decoded and playing through the mixer, not just listed. */
    stemsLoaded,
    channels,
    mix,
    /** The mix the learner made or came back to; none while the part's default plays. */
    chosenMix,
    setMix,
    applyPreset,
    mixChanged: channels.length > 0 && !sameMix(channels, mix, baseMix),
    resetMix: () => setMix(baseMix),
    saveDefaultMix: () => {
      useMixerPrefs.getState().setDefault(instrument, toDefault(channels, mix))
      showHud(m['mixer.default_saved']({ part: instrumentLabel(instrument).toLowerCase() }))
    },
  }
}
