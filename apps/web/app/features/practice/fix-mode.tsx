import { Redo2Icon, Undo2Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { WithTooltip } from '@/ui/tooltip'
import { barLabel, barsLabel } from './fix-cards'
import { useHistoryLabel, useUndoneBar } from './fix-history'
import { useFix } from './fix-store'
import { FixSynth } from './fix-synth'
import { useCorrections } from './model/corrections'
import { FIX_LISTEN, type FixListen, listensToSynth } from './model/fix-listen'
import { buildQueue, type Spot, spotFor, stepSpot } from './model/fix-queue'
import { ignoredTarget } from './model/keymap'
import { barRange, type LoopRange } from './model/loops'
import type { RestBetween } from './model/player-machine'
import { chordEvents, chordVoicing, noteEvents, type SynthEvent } from './model/synth-schedule'
import { usePractice } from './practice-context'
import { leaveFix, showHud, usePracticeUi } from './practice-store'

// Fix mode (12 §4, 27 §3.7.4), loaded when it is entered. The player is handed over to the
// selected bars (they loop at Fix mode's own speed, with nothing asked between passes) and handed
// back as it was.

/** The queue and where the selection sits in it. */
export function useFixQueue(): { queue: Spot[]; spot: Spot | undefined; position: number } {
  const { view, music, grid } = usePractice()
  const target = usePracticeUi((s) => s.editor)
  const queue = useMemo(
    () => (view && music && grid ? buildQueue(view, music, grid) : []),
    [view, music, grid],
  )
  const spot = target ? spotFor(queue, target) : undefined
  return { queue, spot, position: spot ? queue.indexOf(spot) + 1 : 0 }
}

export function selectSpot(spot: Spot) {
  usePracticeUi.setState({
    editor: {
      kind: 'bar',
      bar: spot.startBar,
      endBar: spot.endBar,
      chordId: spot.chordId,
      noteId: spot.noteId,
    },
  })
  useFix.setState({ audition: null, replaceable: null })
}

/** To the next (1) or previous (−1) unsure spot; says so when there is none. */
export function stepSelection(
  queue: readonly Spot[],
  current: Spot | undefined,
  direction: 1 | -1,
) {
  const next = stepSpot(queue, current?.id, direction)
  if (!next) {
    showHud(m['practice.hud_no_unsure']())
    return
  }
  selectSpot(next)
  showHud(m['practice.hud_bar']({ bar: barsLabel(next.startBar, next.endBar) }))
}

interface Before {
  loop: LoopRange | null
  loopOn: boolean
  speedPct: number
  rest: RestBetween
  restSeconds: number
  assessPrompt: boolean
  ladder: ReturnType<typeof usePractice>['player']['ladder']
}

/** The controller: mounted while Fix mode is on. `onLeave` is Done's and Esc's way out. */
export function FixMode({ onLeave = leaveFix }: { onLeave?: () => void }) {
  const practice = usePractice()
  const { grid, view, music, data, send, audio, player } = practice
  const { queue, spot } = useFixQueue()
  const target = usePracticeUi((s) => s.editor)
  const command = usePracticeUi((s) => s.fixCommand)
  const listen = usePracticeUi((s) => s.fixListen)
  const audition = useFix((s) => s.audition)
  const latest = useRef({ practice, queue, spot, onLeave })
  latest.current = { practice, queue, spot, onLeave }
  // Undo and Redo show where they acted (brief §7): the bar they changed is selected, so it is
  // drawn in view and the inspector shows it.
  useUndoneBar((bar) => usePracticeUi.setState({ editor: { kind: 'bar', bar } }))

  // The player is Fix mode's while it lasts: no ladder, rest or pass prompt between passes, and
  // Fix mode's own speed. Leaving puts the learner's loop, speed and ladder back. It waits
  // for the saved loop and speed to be restored, so what it hands back is the learner's.
  const resumed = practice.resumed
  useEffect(() => {
    if (!resumed) return
    const { player: now, send: tell } = latest.current.practice
    const before: Before = {
      loop: now.loop,
      loopOn: now.loopOn,
      speedPct: now.speedPct,
      rest: now.rest,
      restSeconds: now.restSeconds,
      assessPrompt: now.assessPrompt,
      ladder: now.ladder,
    }
    tell({ type: 'SET_LADDER', ladder: null })
    tell({ type: 'SET_REST', rest: 'none', restSeconds: 0 })
    tell({ type: 'SET_ASSESS', on: false })
    const fixSpeed = useFix.getState().speedPct
    if (fixSpeed !== null && fixSpeed !== now.speedPct) tell({ type: 'SET_SPEED', pct: fixSpeed })
    usePracticeUi.setState({ promptPass: 0 })
    return () => {
      const { player: then, send: restore } = latest.current.practice
      useFix.setState({ speedPct: then.speedPct, audition: null, replaceable: null })
      restore({ type: 'PAUSE' })
      restore({ type: 'SET_LOOP', loop: before.loop })
      if (!before.loopOn) restore({ type: 'SET_LOOP_ON', on: false })
      restore({ type: 'SET_REST', rest: before.rest, restSeconds: before.restSeconds })
      restore({ type: 'SET_ASSESS', on: before.assessPrompt })
      if (then.speedPct !== before.speedPct) restore({ type: 'SET_SPEED', pct: before.speedPct })
      restore({ type: 'SET_LADDER', ladder: before.ladder })
    }
  }, [resumed])

  // J / K / E (12 §8): the last one pressed, taken once the queue exists.
  const taken = useRef(0)
  const ready = grid !== undefined && view !== undefined
  useEffect(() => {
    if (!command || command.sequence === taken.current || !ready) return
    taken.current = command.sequence
    const { queue: spots, spot: current } = latest.current
    if (command.kind === 'bar') {
      // Before the first downbeat the playhead is in no bar yet: E takes the first one.
      const { grid: bars } = latest.current.practice
      const bar = bars ? Math.min(bars.lastBar, Math.max(bars.firstBar, command.bar)) : command.bar
      const at = spotFor(spots, { bar })
      if (at) selectSpot(at)
      else usePracticeUi.setState({ editor: { kind: 'bar', bar } })
      showHud(m['practice.hud_bar']({ bar: barLabel(bar) }))
    } else {
      stepSelection(spots, current, command.kind === 'next' ? 1 : -1)
    }
    // Keys only (27 §2): the spot's first action takes focus (in the Fix tab, once its cards are
    // drawn), so Enter hears or confirms it.
    useFix.setState({ focus: true })
  }, [command, ready])

  // Entered with nothing chosen (the top bar's Fix): the first spot of the queue.
  const first = queue[0]
  useEffect(() => {
    // The live selection, not this render's: J / K / E may have chosen one in the same commit.
    if (target || !first || usePracticeUi.getState().editor) return
    const pending = usePracticeUi.getState().fixCommand
    if (pending && pending.sequence !== taken.current) return
    selectSpot(first)
  }, [target, first])

  // The selected bars loop; a selection elsewhere starts from its first bar.
  const bar = target?.bar
  const endBar = target?.endBar ?? bar
  useEffect(() => {
    if (!resumed || !grid || bar === undefined || endBar === undefined) return
    const range = barRange(grid, bar, endBar)
    send({ type: 'SET_LOOP', loop: range })
    const at = audio.position()
    if (at < range.start || at >= range.end - 0.01) send({ type: 'SEEK', seconds: range.start })
  }, [resumed, grid, bar, endBar, send, audio])

  // The synth (12 §6 "Audition"): the alternative being heard and, for "Tab synth" and "Both",
  // the transcribed part, scheduled from the engine's clock over the loop.
  const [synth] = useState(
    () =>
      new FixSynth({
        output: () => {
          const engine = latest.current.practice.audio.engine
          return engine && { context: engine.context, input: engine.input }
        },
        read: () => {
          const { audio: engine, player: now } = latest.current.practice
          return {
            position: engine.position(),
            rate: now.speedPct / 100,
            playing: engine.playing(),
            loop: now.loop && now.loopOn ? { start: now.loop.start, end: now.loop.end } : null,
          }
        },
      }),
  )
  useEffect(() => () => synth.stop(), [synth])
  const loop = player.loop
  const guitar = data.instrument === 'guitar'
  const capo = music?.tab?.capo ?? 0
  const events = useMemo(() => {
    if (!grid || !view || !loop) return []
    const out: SynthEvent[] = []
    if (listensToSynth(listen)) {
      out.push(...noteEvents(view.notes.filter((n) => n.onset >= loop.start && n.onset < loop.end)))
    }
    const chord = audition ? view.chords.find((c) => c.id === audition.chordId) : undefined
    if (audition && chord) {
      const beats = grid.bars
        .filter((b) => b >= loop.startBar && b <= loop.endBar)
        .flatMap((b) => grid.beatsOf(b))
      out.push(
        ...chordEvents(chordVoicing(audition.label, { guitar, capo }), beats, {
          start: Math.max(chord.t0, loop.start),
          end: Math.min(chord.t1, loop.end),
        }),
      )
    }
    return out
  }, [grid, view, loop, listen, audition, guitar, capo])
  useEffect(() => synth.setEvents(events), [synth, events])

  // Esc leaves Fix mode, unless a field or a popup has the key.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || ignoredTarget(event)) return
      latest.current.onLeave()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return null
}

// The top bar's centre in Fix mode (27 §3.7.4): the mode by name, with the one thing to know about
// it (every change is saved), Undo, Redo and the way out. Done is an outline control: Play stays
// the screen's one filled control.
export function FixPill({ onDone = leaveFix }: { onDone?: () => void }) {
  const { undo, redo, data } = usePractice()
  const undoCount = useCorrections((s) => s.undo.length)
  const redoCount = useCorrections((s) => s.redo.length)
  // The tooltips name what would be taken back (27 §3.7.4): "Undo: Changed a chord · bar 12".
  const undoWhat = useHistoryLabel('undo')
  const redoWhat = useHistoryLabel('redo')
  const part = instrumentLabel(data.instrument).toLowerCase()
  return (
    <div data-slot="fix-pill" className="flex min-w-0 items-center gap-1">
      <p className="flex min-w-0 items-baseline gap-2 pr-2">
        <span className="truncate text-label text-foreground">
          <span className="max-sm:hidden">{m['fix.fixing_part']({ part })}</span>
          <span className="sm:hidden">{m['fix.fixing_short']()}</span>
        </span>
        <span className="truncate text-caption text-muted-foreground max-lg:hidden">
          {m['fix.saved_as_you_go']()}
        </span>
      </p>
      <WithTooltip
        label={undoWhat ? m['editor.undo_what']({ what: undoWhat }) : m['editor.undo']()}
        shortcut={[m['shortcuts.key_undo_mac'](), m['shortcuts.key_undo']()]}
      >
        <Button
          variant="quiet"
          size="icon"
          aria-label={m['editor.undo']()}
          aria-keyshortcuts="Meta+Z Control+Z"
          disabled={undoCount === 0}
          onClick={() => undo()}
        >
          <Undo2Icon aria-hidden />
        </Button>
      </WithTooltip>
      <WithTooltip
        label={redoWhat ? m['editor.redo_what']({ what: redoWhat }) : m['editor.redo']()}
        shortcut={[m['shortcuts.key_redo_mac'](), m['shortcuts.key_redo']()]}
      >
        <Button
          variant="quiet"
          size="icon"
          aria-label={m['editor.redo']()}
          aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z"
          disabled={redoCount === 0}
          onClick={() => redo()}
        >
          <Redo2Icon aria-hidden />
        </Button>
      </WithTooltip>
      <Button variant="outline" shortcut={m['fix.key_escape']()} onClick={onDone}>
        {m['fix.done']()}
      </Button>
    </div>
  )
}

const LISTEN_LABEL: Record<FixListen, () => string> = {
  original: () => m['fix.listen_original'](),
  part: () => m['fix.listen_part'](),
  synth: () => m['fix.listen_synth'](),
  both: () => m['fix.listen_both'](),
}

// "Listen to" (27 §3.7.4): what plays over the selected bars. It stands where the loop group is in
// practice, so the transport is the same transport in both; on a phone it heads the Fix sheet.
export function FixListenChoice({ className }: { className?: string }) {
  const { layers } = usePractice()
  const listen = usePracticeUi((s) => s.fixListen)
  // "Your part" needs the isolated stem; the synth needs notes to play.
  const choices = FIX_LISTEN.filter(
    (choice) => (choice !== 'part' || layers.stems) && (!listensToSynth(choice) || layers.tab),
  )
  if (choices.length < 2) return null
  return (
    // Named at every width (brief §7): bare, "Original · Your part" reads as a choice of version.
    <div
      data-slot="fix-listen"
      className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1', className)}
    >
      <span className="shrink-0 text-label-sm text-muted-foreground">{m['fix.listen']()}</span>
      <ToggleGroup
        aria-label={m['fix.listen']()}
        value={[choices.includes(listen) ? listen : 'original']}
        onValueChange={(next) => {
          const picked = next[0] as FixListen | undefined
          if (picked) usePracticeUi.setState({ fixListen: picked })
        }}
      >
        {choices.map((choice) => (
          <ToggleGroupItem key={choice} value={choice} className="min-h-target-practice">
            {LISTEN_LABEL[choice]()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
