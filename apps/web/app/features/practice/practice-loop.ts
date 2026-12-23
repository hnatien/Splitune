import { FLAGS } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActorRefFrom } from 'xstate'
import { orpc } from '@/lib/api'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { meQuery } from '@/lib/session'
import { track } from '@/lib/track'
import { type Clip, createClipSaver } from './model/clip-saver'
import type { PracticeGrid } from './model/grid'
import {
  defaultLadder,
  fromTrainer,
  type Ladder,
  type LadderSettings,
  ladderView,
  toTrainer,
} from './model/ladder'
import { clipBeats, type LoopRange, restSeconds } from './model/loops'
import type { PlayerContext, playerMachine } from './model/player-machine'
import { lastInput, recordAttempt } from './model/practice-sync'
import { showHud, usePracticeUi } from './practice-store'

// Looping (12 §5): the bars, the clip they are kept in, the rest and count-in between passes, the
// speed ladder and how each pass felt. A change is made here once: the player hears of it and the
// clip keeps it.

/** The trainer to store: a move waiting for the seam is already where the learner is. */
const trainerOf = ({ ladder, speedPct, pendingSpeed }: PlayerContext) =>
  ladder ? toTrainer(ladder, pendingSpeed ?? speedPct) : null

export function usePracticeLoop({
  songId,
  actor,
  player,
  grid,
}: {
  songId: string
  actor: ActorRefFrom<typeof playerMachine>
  player: PlayerContext
  grid: PracticeGrid | undefined
}) {
  const queryClient = useQueryClient()
  const defaults = usePracticeDefaults()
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
  const saver = useMemo(
    () =>
      createClipSaver(songId, queryClient, {
        trainer: () => trainerOf(actor.getSnapshot().context),
        onClip: setClipId,
      }),
    [songId, queryClient, actor],
  )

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
    saver.saveLadder()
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
      if (grid) {
        saver.saveLoop(
          () => ({
            ...clipBeats(grid, range),
            start_s: range.start,
            end_s: range.end,
            ...(ladderEnabled ? { trainer: trainerOf(actor.getSnapshot().context) } : {}),
          }),
          { count_in_bars: player.countInBars, rest_between: player.rest },
        )
      }
      setBest(null)
    } else {
      actor.send({ type: 'SET_LADDER', ladder: null })
      saver.select(null)
    }
  }

  const selectClip = (saved: Clip, method?: 'clip') => {
    if (method) track('loop_created', { method, bars: saved.end_bar - saved.start_bar + 1 })
    saver.select(saved.id)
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

  const setRest = (rest: Clip['rest_between']) => {
    if (!player.loop) return
    actor.send({
      type: 'SET_REST',
      rest,
      restSeconds: restSeconds(grid ?? null, player.loop, rest),
    })
    saver.saveSettings({ rest_between: rest })
  }

  const setCountIn = (bars: number) => {
    actor.send({ type: 'SET_COUNT_IN', on: bars > 0, ...(bars > 0 ? { bars } : {}) })
    saver.saveSettings({ count_in_bars: bars })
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

  // A speed the learner sets is a new place on the ladder, so it is kept with it.
  const setSpeed = (pct: number) => {
    const clamped = Math.min(100, Math.max(50, Math.round(pct)))
    actor.send({ type: 'SET_SPEED', pct: clamped })
    track('speed_changed', { speed_pct: clamped, input_mode: lastInput() })
    showHud(m['practice.hud_speed']({ speed: formatPercent(clamped) }))
    if (player.ladder) saver.saveLadder()
  }

  const markPass = (outcome: 'clean' | 'not_yet') => {
    recordAttempt({ loopClipId: clip?.id, tempoPct: player.speedPct, outcome })
    track('loop_pass_completed', { tempo_pct: player.speedPct, outcome, input_mode: lastInput() })
    if (outcome === 'clean') setBest((previous) => Math.max(previous ?? 0, player.speedPct))
    usePracticeUi.setState({ promptPass: 0 })
    showHud(outcome === 'clean' ? m['practice.felt_clean']() : m['practice.not_yet']())
    // The ladder counts the pass (and may move at the seam); a loop waiting for the answer goes on.
    actor.send({ type: 'PASS_RATED', outcome })
    if (player.ladder) saver.saveLadder()
  }

  const speedPct = player.pendingSpeed ?? player.speedPct
  return {
    clips,
    /** The song's clips have been read (or could not be). */
    clipsRead: clipsQuery.isFetched,
    clipId,
    clip,
    best,
    ladderEnabled,
    ladder:
      player.ladder && player.loop ? { ...ladderView(player.ladder, speedPct), speedPct } : null,
    setLadder,
    setLoop,
    selectClip,
    nameClip: saver.name,
    setRest,
    setCountIn,
    setSpeed,
    markPass,
  }
}
