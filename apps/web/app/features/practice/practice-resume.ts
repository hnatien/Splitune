import { useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@xstate/react'
import { useEffect, useRef, useState } from 'react'
import type { ActorRefFrom } from 'xstate'
import { orpc } from '@/lib/api'
import type { PracticeData } from './model/data'
import { clearReturn, type PracticeReturn } from './model/fix-return'
import type { PracticeGrid } from './model/grid'
import { barRange } from './model/loops'
import { presetMix } from './model/mixer'
import type { playerMachine } from './model/player-machine'
import { createResumeWriter, type ResumeState } from './model/player-state'
import type { PracticeAudio } from './model/practice-audio'
import { flushPractice } from './model/practice-sync'
import { type PracticeSearch, planResume, savedView } from './model/resume'
import type { usePracticeLoop } from './practice-loop'
import type { usePracticePart } from './practice-part'
import type { usePracticeSound } from './practice-sound'
import { usePracticeUi } from './practice-store'

// Resume (13 §5): the song opens as it was left, once, and what changes from then on is saved.
// Where it starts: Practice as it was left for the Fix page, else the address (bookmarkable), else
// the song's saved state.

/** True once the song is as it was left: from here the player is the learner's. */
export function usePracticeResume({
  songId,
  search,
  handBack,
  fixing,
  data,
  audio,
  actor,
  busy,
  grid,
  sound,
  part,
  loop,
}: {
  songId: string
  search: PracticeSearch
  handBack: PracticeReturn | undefined
  /** The Fix page: its loop and speed are the spot's, never the learner's to resume. */
  fixing: boolean
  data: PracticeData
  audio: PracticeAudio
  actor: ActorRefFrom<typeof playerMachine>
  busy: boolean
  grid: PracticeGrid | undefined
  sound: ReturnType<typeof usePracticeSound>
  part: ReturnType<typeof usePracticePart>
  loop: ReturnType<typeof usePracticeLoop>
}): boolean {
  const { instrument } = data
  const { channels } = sound
  const done = useRef(false)
  const [resumed, setResumed] = useState(false)
  useEffect(() => {
    const song = data.song.data
    if (done.current || !song || !loop.clipsRead) return
    // A saved clip or a ?loop= needs the bars, so wait for the beat grid when the song has one.
    const left = fixing ? undefined : handBack
    if (
      (song.player_state.selected_loop_id || search.loop || left?.loop) &&
      !grid &&
      data.entry.beats
    )
      return
    done.current = true
    setResumed(true)
    const plan = planResume({
      search,
      saved: song.player_state,
      instrument,
      level: part.options.level,
      channels: channels.length > 0,
      grid,
      clips: loop.clips,
    })
    const { level } = plan
    if (level && !handBack) part.setOptions({ level })
    part.restore(song.player_state)
    const speed = handBack?.speedPct ?? plan.speed
    if (speed !== undefined) actor.send({ type: 'SET_SPEED', pct: speed })
    sound.setMix(
      left
        ? left.mix
        : 'preset' in plan.mix
          ? presetMix(channels, plan.mix.preset)
          : plan.mix.saved,
    )
    if (!handBack && plan.view === 'tab') usePracticeUi.setState({ forceTab: true })
    else if (!handBack && plan.view === 'chords') usePracticeUi.setState({ view: 'chords' })
    // The Fix page's loop is the spot's (fix-player.ts); Practice comes back as left.
    if (fixing) return
    if (left) {
      const leftClip = left.clipId ? loop.clips.find((c) => c.id === left.clipId) : undefined
      if (leftClip) loop.selectClip(leftClip)
      else if (left.loop && grid) loop.setLoop(barRange(grid, left.loop.startBar, left.loop.endBar))
      if (left.loop && !left.loopOn) actor.send({ type: 'SET_LOOP_ON', on: false })
      // The clip's own speed gives way to the one the learner left at.
      if (leftClip) actor.send({ type: 'SET_SPEED', pct: left.speedPct })
      actor.send({ type: 'SEEK', seconds: left.positionS })
      clearReturn(songId)
      return
    }
    if (plan.loop && 'range' in plan.loop) {
      loop.setLoop(plan.loop.range)
    } else if (plan.loop) {
      loop.selectClip(plan.loop.clip)
    }
    if (plan.seek !== undefined) actor.send({ type: 'SEEK', seconds: plan.seek })
  })

  // Out again: a debounced PATCH of the whole state, and a keepalive send when the page goes.
  const queryClient = useQueryClient()
  const [writer] = useState(() => createResumeWriter(songId))
  const speedPct = useSelector(actor, (snapshot) => snapshot.context.speedPct)
  const view = usePracticeUi((s) => savedView(s.view, s.forceTab))
  const own = {
    ...(view ? { view } : {}),
    ...(channels.length > 0 ? { mix: sound.mix } : {}),
  }
  // The view and the mix are kept per part (29 §5); the top-level pair is the part on screen. The
  // tuning and the fingering are the part's alone.
  const state: ResumeState = {
    speed_pct: speedPct,
    ...own,
    selected_loop_id: loop.clipId,
    parts: part.saved(own),
  }
  const stateKey = JSON.stringify(state)
  useEffect(() => {
    if (!done.current || fixing) return
    writer.write(
      { ...(JSON.parse(stateKey) as ResumeState), position_s: audio.position() },
      instrument,
    )
  }, [stateKey, writer, audio, instrument, fixing])
  useEffect(() => {
    if (!done.current || busy || fixing) return
    writer.write(
      { ...(JSON.parse(stateKey) as ResumeState), position_s: audio.position() },
      instrument,
    )
  }, [busy, stateKey, writer, audio, instrument, fixing])
  useEffect(() => {
    const leave = () => {
      writer.flush()
      void flushPractice()
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
      // The song read earlier still holds the part and place it was opened with: opened again soon,
      // it would ask and start from those.
      const saved = writer.latest()
      if (!saved) return
      queryClient.setQueryData(
        orpc.songs.get.queryKey({ input: { id: songId } }),
        (old) => old && { ...old, ...saved },
      )
    }
  }, [writer, queryClient, songId])

  return resumed
}
