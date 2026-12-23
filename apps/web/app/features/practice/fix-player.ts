import { useEffect, useMemo, useRef, useState } from 'react'
import { chosenChord, type FixSession, OWN, useFix } from './fix-session'
import { FixSynth } from './fix-synth'
import { hearsAnswer, soundOf } from './model/fix-listen'
import { barRange } from './model/loops'
import { chordEvents, chordVoicing, noteEvents, type SynthEvent } from './model/synth-schedule'
import { PLAYING } from './play-mark'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// What the Fix page plays (12 §4, §6): the spot's bars over and over, the recording as the
// question needs it and, scheduled from the engine's clock, the answer that is chosen.

export function useFixPlayer({ subject, answering }: FixSession) {
  const practice = usePractice()
  const { grid, view, music, data, send, audio, state, resumed, layers } = practice
  const latest = useRef(practice)
  latest.current = practice
  const playing = PLAYING.has(state)

  // Listening, not practising: no count-in, ladder, rest or question between passes.
  useEffect(() => {
    if (!resumed) return
    send({ type: 'SET_LADDER', ladder: null })
    send({ type: 'SET_REST', rest: 'none', restSeconds: 0 })
    send({ type: 'SET_ASSESS', on: false })
    send({ type: 'SET_COUNT_IN', on: false })
  }, [resumed, send])

  // The spot's bars loop; one elsewhere starts from its first bar, and goes on playing if it was.
  const bar = subject?.bar
  const endBar = subject?.endBar
  const key = subject?.key
  // biome-ignore lint/correctness/useExhaustiveDependencies: another question about the same bars starts them again
  useEffect(() => {
    if (!resumed || !grid) return
    // At the end nothing is asked about, so nothing is marked out in the music.
    if (bar === undefined || endBar === undefined) return send({ type: 'SET_LOOP', loop: null })
    const range = barRange(grid, bar, endBar)
    send({ type: 'SET_LOOP', loop: range })
    send({ type: 'SEEK', seconds: range.start })
  }, [resumed, grid, bar, endBar, key, send])

  // Heard once it has sounded: the main button is then the decision (27 §3.8).
  useEffect(() => {
    if (!playing || key === undefined || (answering.key === key && answering.heard)) return
    useFix.setState({ answering: { ...answering, key, heard: true } })
  }, [playing, key, answering])

  const hear = useFix((s) => s.hear)
  const alone = useFix((s) => s.alone)
  const sound = soundOf(hear, {
    chord: subject?.kind === 'chord',
    stems: layers.stems,
    alone,
  })
  useEffect(() => usePracticeUi.setState({ fixSound: sound }), [sound])

  const [synth] = useState(
    () =>
      new FixSynth({
        output: () => {
          const engine = latest.current.audio.engine
          return engine && { context: engine.context, input: engine.input }
        },
        read: () => {
          const { audio: engine, player } = latest.current
          return {
            position: engine.position(),
            rate: player.speedPct / 100,
            playing: engine.playing(),
            loop:
              player.loop && player.loopOn
                ? { start: player.loop.start, end: player.loop.end }
                : null,
          }
        },
      }),
  )
  useEffect(() => () => synth.stop(), [synth])

  const guitar = data.instrument === 'guitar'
  const capo = music?.tab?.capo ?? 0
  const tuning = music?.tab?.tuningMidi
  const events = useMemo((): SynthEvent[] => {
    if (!grid || !view || !subject || !hearsAnswer(hear)) return []
    const { start, end } = barRange(grid, subject.bar, subject.endBar)
    if (subject.kind === 'chord') {
      const to = chosenChord(subject, answering)
      const beats = grid.bars
        .filter((b) => b >= subject.bar && b <= subject.endBar)
        .flatMap((b) => grid.beatsOf(b))
      const from = Math.max(subject.segment.t0, start)
      const until = Math.min(subject.segment.t1, end)
      const play = (chord: { label: string; bass?: string | undefined }, a: number, b: number) =>
        chordEvents(chordVoicing(chord.label, { bass: chord.bass, guitar, capo, tuning }), beats, {
          start: a,
          end: b,
        })
      const split = answering.chosen === OWN && answering.draft.later ? subject.later?.t : undefined
      if (!to) return []
      return split === undefined
        ? play(to, from, until)
        : [...play(subject.chord, from, split), ...play(to, split, until)]
    }
    const notes = view.notes.filter((n) => n.onset >= start && n.onset < end)
    if (subject.kind !== 'note') return noteEvents(notes)
    const { note, place, answers } = subject
    const { chosen, draft } = answering
    // The bar as it would be with this answer, so a note is heard in its phrase.
    return noteEvents(
      notes.flatMap((n) => {
        if (n.id !== note.id) return [n]
        if (chosen === 'gone') return []
        const to =
          chosen === OWN ? (draft.place ?? place) : answers.find((a) => a.id === chosen)?.place
        const open = to && tuning?.[to.string - 1]
        return [
          {
            ...n,
            pitch: to && open !== undefined ? open + to.fret : n.pitch,
            offset: chosen === OWN ? (draft.end ?? n.offset) : n.offset,
          },
        ]
      }),
    )
  }, [grid, view, subject, answering, hear, guitar, capo, tuning])
  useEffect(() => synth.setEvents(events), [synth, events])

  const ready = practice.audioStatus === 'ready' && state !== 'loading'
  return {
    playing,
    ready,
    failed: practice.audioStatus === 'failed',
    toggle: practice.togglePlay,
    /** From the spot's first beat, playing. */
    again: () => {
      if (grid && bar !== undefined) send({ type: 'SEEK', seconds: grid.barStart(bar) })
      else send({ type: 'SEEK', seconds: audio.position() })
      if (!playing) send({ type: 'PLAY' })
    },
    play: () => {
      if (!playing) send({ type: 'PLAY' })
    },
  }
}

export type FixPlayer = ReturnType<typeof useFixPlayer>
