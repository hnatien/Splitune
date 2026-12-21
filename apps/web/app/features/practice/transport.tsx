import { Link } from '@tanstack/react-router'
import {
  MetronomeIcon,
  RepeatIcon,
  RotateCcwIcon,
  SkipBackIcon,
  SkipForwardIcon,
  SlidersVerticalIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { CountInIcon } from '@/ui/icons'
import type { LoopState } from '@/ui/loop-badge'
import { PassControl } from '@/ui/pass-control'
import { PedalHud } from '@/ui/pedal-hud'
import { SpeedControl } from '@/ui/speed-control'
import { TransportButton } from '@/ui/transport-button'
import { pedalMoment } from './input-mapper'
import { isPhone, type PracticeLayout, useTransportStacked } from './layout'
import { barsLabel, cycleCountIn } from './loop-actions'
import { presetName, presetShortName } from './mix-copy'
import { presetOf } from './model/mixer'
import { usePractice } from './practice-context'
import { toggleTool, usePracticeUi } from './practice-store'
import { VolumeControl } from './volume-control'
import { useWaitAvailability } from './wait-availability'

// Piano's wait mode loads only where it is offered (12 §10 route budget).
const WaitForMe = lazy(() =>
  import('./wait-for-me').then((module) => ({ default: module.WaitForMe })),
)
// The Fix page's "Listen to" loads with the page (27 §3.8).
const FixListenChoice = lazy(() =>
  import('./fix-mode').then((module) => ({ default: module.FixListenChoice })),
)

// The transport (27 §3.7.1–§3.7.2, 26 §7–§8): one toolbar at the bottom of the practice screen,
// three groups in one order at every width: the tools (Loop, Mix, Count-in, Click) on the left,
// the position with Play in the centre, the speed and the volume on the right. Each tool says its
// name over its value in words ("Count-in" over "1 bar"). Under 1280 px it is two rows, the tools
// with speed and volume over the position; a phone puts the five value controls in equal cells
// over the position and the speed, so no word is clipped at 375 px. After a looped pass the pass
// question takes the tools' place, and on the Fix page "Listen to" does, so neither covers the
// music. Every control keeps its own target (48 px; 44 on a phone).

export const PLAYING = new Set(['countIn', 'playing', 'loopRest', 'assess', 'audition'])

const time = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The loop's range as the transport says it (27 §3.7.1): "Bars 25–28" over "pass 2 · rest 1
 * beat"; with none, how to make one; while one is being chosen, "From bar 17: tap the last bar". */
export function useLoopPill(): {
  state: LoopState
  text: string
  /** The range alone, "14–17", for a phone's row, under its caption. */
  short?: string
  /** "Bar" or "Bars", the phone's caption over `short`, so the range is never a bare number. */
  caption?: string
  detail?: string
} {
  const { player, state, layers, ladder } = usePractice()
  const selection = usePracticeUi((s) => s.selection)
  const loop = player.loop
  if (selection.kind === 'armed') {
    return { state: 'armed', text: m['practice.loop_armed']({ bar: String(selection.bar + 1) }) }
  }
  if (!loop) return { state: 'off', text: m['practice.loop_pick']() }
  const text = barsLabel(loop.startBar, loop.endBar)
  const short =
    loop.startBar === loop.endBar
      ? String(loop.startBar + 1)
      : `${loop.startBar + 1}–${loop.endBar + 1}`
  const detail = !player.loopOn
    ? m['practice.hud_loop_off']()
    : [
        ladder
          ? m['practice.loop_pass_ladder']({
              pass: String(ladder.pass),
              of: String(ladder.of),
              speed: formatPercent(ladder.speedPct),
            })
          : player.pass > 0
            ? m['practice.loop_pass']({ pass: String(player.pass) })
            : '',
        player.rest === 'beat'
          ? m['practice.loop_rest_beat']()
          : player.rest === 'bar'
            ? m['practice.loop_rest_bar']()
            : '',
        !layers.stems && !ladder && player.pass === 0 && player.rest === 'none'
          ? m['practice.loop_original']()
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
  return {
    state: !player.loopOn
      ? 'off'
      : state === 'loopRest' || state === 'assess'
        ? 'resting'
        : 'active',
    text,
    short,
    caption:
      loop.startBar === loop.endBar
        ? m['practice.bar_prefix']()
        : m['practice.loop_lengths_label'](),
    ...(detail ? { detail } : {}),
  }
}

/** A bar has at most this many beats drawn as pips (12/8 has twelve). */
const MAX_PIPS = 12
const PIPS = Array.from({ length: MAX_PIPS }, (_, index) => index)

// Each readout is written straight into its elements once per frame when it changes (no
// re-render, no layout read). The place is words and shape, "Bar 26" with one pip per beat and
// the beat playing filled, so it reads at a glance and from a distance (26 §6.3).
export function Position({
  part,
  compact = false,
  className,
}: {
  part: 'bars' | 'time'
  /** Two-row transport: the bar alone, without its pips and the song's length. */
  compact?: boolean
  className?: string
}) {
  const { audio, grid, data } = usePractice()
  const main = useRef<HTMLSpanElement>(null)
  const beat = useRef<HTMLSpanElement>(null)
  const pips = useRef<HTMLSpanElement>(null)
  const duration = audio.duration || data.song.data?.duration_s || 0
  useEffect(() => {
    let frame = 0
    let last = ''
    let lastBar: number | undefined
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const seconds = audio.position()
      if (part === 'time') {
        const text = time(seconds)
        if (text === last) return
        last = text
        if (main.current) main.current.textContent = text
        return
      }
      const found = grid?.positionAt(seconds)
      // The recording's tail after the last beat still reads as the last bar, never "95 of 93".
      const at = found && grid && found.bar > grid.lastBar ? { ...found, bar: grid.lastBar } : found
      // Before the first bar there is no bar to name (the score shows none either).
      const named = at !== undefined && at.bar >= 0
      const text = named ? `${at.bar + 1}.${at.beat}` : '–'
      if (text === last) return
      last = text
      if (main.current) main.current.textContent = named ? String(at.bar + 1) : '–'
      if (beat.current) beat.current.textContent = named ? String(at.beat) : ''
      const row = pips.current
      if (!row || !grid || !at) return
      if (at.bar !== lastBar) {
        lastBar = at.bar
        const count = named ? Math.min(MAX_PIPS, grid.beatsOf(at.bar).length) : 0
        for (let i = 0; i < row.children.length; i++) {
          const pip = row.children[i] as HTMLElement
          pip.hidden = i >= count
        }
      }
      for (let i = 0; i < row.children.length; i++) {
        row.children[i]?.toggleAttribute('data-on', named && i === at.beat - 1)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [audio, grid, part])
  if (part === 'time') {
    return (
      <p
        data-slot="position-time"
        className={cn(
          'flex h-10 shrink-0 items-center justify-end gap-1 text-label-sm whitespace-nowrap text-muted-foreground tabular-nums',
          className,
        )}
      >
        <span className="sr-only">{m['practice.position_time']()}: </span>
        <span ref={main} />
        <span className="text-faint-foreground">/ {time(duration)}</span>
      </p>
    )
  }
  return (
    <p
      data-slot="position"
      className={cn(
        'flex h-10 shrink-0 items-center gap-2 whitespace-nowrap tabular-nums',
        className,
      )}
    >
      <span className="font-reading text-read-readout font-medium">
        {m['practice.bar_prefix']()} <span ref={main} />
      </span>
      <span className="sr-only">
        , {m['practice.position_beat']()} <span ref={beat} />
      </span>
      {!compact && (
        <span ref={pips} aria-hidden data-slot="beat-pips" className="flex items-center gap-1">
          {PIPS.map((index) => (
            <span
              key={index}
              hidden={index >= 4}
              className="size-1.5 rounded-full bg-beat-slot data-on:bg-beat-now"
            />
          ))}
        </span>
      )}
      {!compact && grid && (
        <span className="text-body-sm text-faint-foreground">
          {m['practice.position_of']({ total: String(grid.lastBar + 1) })}
        </span>
      )}
    </p>
  )
}

/** Play and Pause as one mark: the triangle's two halves open into the two bars (styles.css). */
export function PlayMark({ playing }: { playing: boolean }) {
  return (
    <span
      aria-hidden
      data-slot="play-mark"
      data-playing={playing || undefined}
      className="play-mark relative block size-8"
    >
      <span />
      <span />
    </span>
  )
}

/** Mix (27 §3.7.1): opens the Mix dialog, or closes it, as X does. Its name never changes; the
 * mix in play is its second line, the way a setting states its value. */
function MixButton({ phone, iconless }: { phone: boolean; iconless: boolean }) {
  const { channels, mix, layers } = usePractice()
  const open = usePracticeUi((s) => s.tool === 'mix')
  const preset = layers.stems ? presetOf(channels, mix) : null
  // A mix the learner set by hand is still a value: "Your mix", never nothing. With no stems there
  // is no mix to name, and it says "Mix" alone.
  const value = !layers.stems
    ? undefined
    : preset
      ? phone
        ? presetShortName(preset)
        : presetName(preset)
      : m['mixer.custom']()
  return (
    <TransportButton
      size="practice"
      icon={<SlidersVerticalIcon aria-hidden />}
      iconless={iconless}
      label={m['practice.tab_mix']()}
      value={value}
      showLabel="always"
      tooltip={m['practice.mix_open']()}
      shortcut="X"
      active={open}
      onClick={() => toggleTool('mix')}
    />
  )
}

function usePass() {
  const practice = usePractice()
  const promptPass = usePracticeUi((s) => s.promptPass)
  const loopActive = practice.player.loop !== null
  return {
    asking: loopActive && promptPass > 0,
    loopActive,
    promptPass,
    props: {
      prompting: promptPass > 0,
      question: m['practice.pass_prompt']({
        pass: String(promptPass),
        speed: formatPercent(practice.player.speedPct),
      }),
      labels: {
        prompt: m['practice.pass_rate'](),
        clean: m['practice.felt_clean'](),
        notYet: m['practice.not_yet'](),
      },
      best:
        practice.best === null
          ? undefined
          : m['practice.best_tempo']({ pct: String(practice.best) }),
      shortcuts: { clean: 'C', notYet: 'N' },
      onClean: () => practice.markPass('clean'),
      onNotYet: () => practice.markPass('not_yet'),
    },
  }
}

/**
 * What the pedal's two sides do at this moment (27 §3.7.6), once a pedal has been pressed here:
 * "◀ Restart loop · Play ▶", after a looped pass "◀ Not yet · Felt clean ▶", in Fix the previous
 * and next unsure spot. Left is always "again" and right "go"; the words say which.
 */
function PedalLegend({ className }: { className?: string }) {
  const { player, state } = usePractice()
  const seen = usePracticeUi((s) => s.pedalSeen)
  const promptPass = usePracticeUi((s) => s.promptPass)
  const fixing = usePracticeUi((s) => s.fixing)
  if (!seen) return null
  const moment = pedalMoment({ promptPass, loop: player.loop !== null, fixing })
  const [left, right] =
    moment === 'pass'
      ? [m['practice.not_yet'](), m['practice.felt_clean']()]
      : moment === 'fix'
        ? [m['shortcuts.previous_unsure'](), m['shortcuts.next_unsure']()]
        : [
            player.loop && player.loopOn
              ? m['practice.restart_loop']()
              : m['practice.previous_bar'](),
            PLAYING.has(state) ? m['practice.pause']() : m['practice.play'](),
          ]
  return (
    <p
      data-slot="pedal-legend"
      data-moment={moment}
      className={cn(
        'flex shrink-0 items-center gap-1.5 text-caption whitespace-nowrap text-muted-foreground',
        className,
      )}
    >
      <span className="sr-only">{m['practice.pedal_now']()}: </span>
      <span>
        <span aria-hidden>◀ </span>
        <span className="sr-only">{m['practice.pedal_left']()}, </span>
        {left}
      </span>
      <span aria-hidden>·</span>
      <span>
        <span className="sr-only">{m['practice.pedal_right']()}, </span>
        {right}
        <span aria-hidden> ▶</span>
      </span>
    </p>
  )
}

/** Loop opens the Loop dialog, where the bars are chosen and how they repeat; pressed again it
 * closes it. Its value is the loop in words ("Bars 25–28"; a phone's "25–28"), "Off" while it
 * isn't repeating. L still turns the loop on or off without opening anything. */
function LoopButton({
  ready,
  phone,
  iconless,
}: {
  ready: boolean
  phone: boolean
  iconless: boolean
}) {
  const { player } = usePractice()
  const open = usePracticeUi((s) => s.tool === 'loop')
  const loop = player.loop
  const on = loop !== null && player.loopOn
  const value = !on
    ? m['practice.value_off']()
    : phone
      ? loop.startBar === loop.endBar
        ? String(loop.startBar + 1)
        : `${loop.startBar + 1}–${loop.endBar + 1}`
      : barsLabel(loop.startBar, loop.endBar)
  return (
    <TransportButton
      size="practice"
      icon={<RepeatIcon aria-hidden />}
      iconless={iconless}
      label={m['practice.loop']()}
      value={value}
      showLabel="always"
      tooltip={m['practice.loop_open']()}
      active={on || open}
      onClick={() => toggleTool('loop')}
      disabled={!ready}
    />
  )
}

/** While a loop is being chosen on the music, what to tap next ("From bar 17: tap the last bar"). */
function LoopArmed({ className }: { className?: string }) {
  const pill = useLoopPill()
  return (
    <p
      data-slot="loop-range"
      data-state={pill.state}
      aria-live="polite"
      className={cn(
        'm-0 flex min-h-target-practice min-w-0 items-center px-3 font-reading text-read-label font-medium text-foreground tabular-nums max-sm:text-label',
        className,
      )}
    >
      <span className="truncate">{pill.text}</span>
    </p>
  )
}

// The key and pedal confirmation (26 §13), beside the music on every layout and never over it.
// It ignores the pointer, so what is under it still takes a press.
function Hud({ className }: { className?: string }) {
  const hud = usePracticeUi((s) => s.hud)
  return (
    <PedalHud
      message={hud.message}
      sequence={hud.sequence}
      source={hud.source}
      className={cn('absolute z-(--z-hud) max-w-[calc(100%-1.5rem)]', className)}
      action={
        hud.setUp
          ? (content, chip) => (
              <Link to="/settings/keyboard" hash="pedal" tabIndex={-1} className={chip}>
                {content}
              </Link>
            )
          : undefined
      }
    />
  )
}

/** The 44 px row of a phone, and of the tools' cells: the words fit and nothing overflows. */
const PHONE_TARGETS =
  '[&_[data-slot=transport-button]:not([data-tone=primary])]:min-w-target [&_[data-slot=transport-button]:not([data-tone=primary])]:min-h-target [&_[data-slot=volume-control]]:min-h-target [&_[data-slot=volume-control]]:min-w-target'

export function Transport({ layout }: { layout: PracticeLayout }) {
  const practice = usePractice()
  const { player, state, layers, grid, audioStatus, ladder, best } = practice
  const playing = PLAYING.has(state)
  const loopActive = player.loop !== null
  const ready = audioStatus === 'ready' && state !== 'loading'
  const phone = isPhone(layout)
  const stacked = useTransportStacked(layout)
  // Two rows under 1280 px: the glyphs come back from 1024, where the row has the room for them.
  const roomy = useMediaQuery('(min-width: 1024px)', true)
  const iconless = phone || (stacked && !roomy)
  const pass = usePass()
  const speedOpen = usePracticeUi((s) => s.speedOpen)
  const armed = usePracticeUi((s) => s.selection.kind === 'armed')
  // Fix mode (27 §3.7.4): the same transport on the selected bars. "Listen to" stands where the
  // tools were, the tools leave, and back and next step the selection.
  const fixing = usePracticeUi((s) => s.fixing)
  const target = usePracticeUi((s) => s.editor)
  const waitAvailability = useWaitAvailability()
  // "Wait for me" (21 V5): piano with a MIDI keyboard's browser only; absent everywhere else.
  const wait = waitAvailability !== 'none' && !fixing && (
    <Suspense fallback={null}>
      <WaitForMe availability={waitAvailability} />
    </Suspense>
  )
  const stepSelection = (direction: 1 | -1) => {
    if (!grid || !target) return
    const bar = Math.min(grid.lastBar, Math.max(grid.firstBar, target.bar + direction))
    usePracticeUi.setState({ editor: { kind: 'bar', bar } })
  }

  const restart = (
    <TransportButton
      size="practice"
      icon={<RotateCcwIcon aria-hidden />}
      label={loopActive ? m['practice.restart_loop']() : m['practice.from_the_top']()}
      showLabel={false}
      shortcut="R"
      disabled={!ready}
      onClick={() => practice.restart()}
    />
  )
  const previous = (
    <TransportButton
      size="practice"
      icon={<SkipBackIcon aria-hidden />}
      label={m['practice.previous_bar']()}
      showLabel={false}
      shortcut="←"
      disabled={!ready}
      onClick={() => (fixing ? stepSelection(-1) : practice.stepBar(-1))}
    />
  )
  const play = (
    <TransportButton
      tone="primary"
      icon={<PlayMark playing={playing} />}
      label={playing ? m['practice.pause']() : m['practice.play']()}
      showLabel={false}
      shortcut={m['practice.key_space']()}
      disabled={!ready}
      onClick={() => practice.togglePlay()}
    />
  )
  const next = (
    <TransportButton
      size="practice"
      icon={<SkipForwardIcon aria-hidden />}
      label={m['shortcuts.next']()}
      showLabel={false}
      shortcut="→"
      disabled={!ready}
      onClick={() => (fixing ? stepSelection(1) : practice.stepBar(1))}
    />
  )
  const countInOn = player.countIn && layers.beats
  // One press steps Off → 1 bar → 2 bars, as I does; the clip keeps it (loop-actions.ts).
  const countIn = (
    <TransportButton
      size="practice"
      icon={<CountInIcon aria-hidden />}
      iconless={iconless}
      label={m['practice.count_in']()}
      value={
        !countInOn
          ? m['practice.value_off']()
          : player.countInBars === 2
            ? m['practice.count_in_two']()
            : m['practice.count_in_one']()
      }
      showLabel="always"
      tooltip={m['practice.count_in_cycle']()}
      unavailableLabel={m['practice.needs_beat']()}
      shortcut="I"
      active={countInOn}
      disabled={!layers.beats}
      onClick={() => cycleCountIn(practice)}
    />
  )
  const clickOn = player.metronome && layers.beats
  const click = (
    <TransportButton
      size="practice"
      icon={<MetronomeIcon aria-hidden />}
      iconless={iconless}
      label={m['practice.metronome']()}
      value={clickOn ? m['practice.value_on']() : m['practice.value_off']()}
      showLabel="always"
      tooltip={clickOn ? m['practice.click_turn_off']() : m['practice.click_turn_on']()}
      unavailableLabel={m['practice.needs_beat']()}
      shortcut="T"
      pressed={clickOn}
      disabled={!layers.beats}
      onPressedChange={(on) => practice.send({ type: 'SET_METRONOME', on })}
    />
  )
  const speed = (
    <SpeedControl
      compact={phone || (stacked && !roomy)}
      steppers={!phone}
      value={player.speedPct}
      onValueChange={(value) => practice.setSpeed(value)}
      bpm={grid?.bpm}
      goal={
        ladder
          ? {
              text: m['ladder.goal_readout']({ goal: String(ladder.rungs.at(-1)) }),
              label: m['ladder.goal_label']({ speed: formatPercent(ladder.rungs.at(-1) ?? 100) }),
            }
          : undefined
      }
      inlinePresets={false}
      best={
        best !== null && !ladder
          ? {
              value: best,
              text: m['practice.best_tempo']({ pct: String(best) }),
              action: m['practice.speed_use_best']({ speed: formatPercent(best) }),
            }
          : undefined
      }
      labels={{
        speed: m['practice.speed'](),
        decrease: m['shortcuts.slower'](),
        increase: m['shortcuts.faster'](),
        presets: m['practice.speed_presets'](),
      }}
      shortcuts={{ decrease: ',', increase: '.', open: 'S' }}
      open={speedOpen}
      onOpenChange={(open) => usePracticeUi.setState({ speedOpen: open })}
      className="shrink-0"
    />
  )
  const volume = phone ? (
    <VolumeControl iconless className="w-full px-1" />
  ) : (
    <VolumeControl iconless={iconless} />
  )
  const listen = (
    <Suspense fallback={null}>
      <FixListenChoice />
    </Suspense>
  )
  const announce = (
    <span className="sr-only" aria-live="polite">
      {pass.promptPass > 0
        ? m['practice.pass_done']({
            pass: String(pass.promptPass),
            speed: formatPercent(player.speedPct),
          })
        : ''}
    </span>
  )
  const position = (
    <fieldset
      aria-label={m['practice.group_position']()}
      className={cn('m-0 flex shrink-0 items-center border-0 p-0', phone ? 'gap-0.5' : 'gap-1')}
    >
      {restart}
      {previous}
      {play}
      {next}
    </fieldset>
  )

  if (phone) {
    // Row one: the five value controls as equal cells, words only. Row two: the position with
    // Play, and the speed. While a loop is chosen on the music its line takes the cells' place;
    // after a looped pass the question does. On the Fix page only Volume stays in row one.
    const cell = 'w-full min-w-0'
    return (
      <div
        role="toolbar"
        aria-label={m['practice.transport']()}
        data-slot="transport"
        data-layout="phone"
        className={cn('flex shrink-0 flex-col gap-1 px-0.5 pt-1', PHONE_TARGETS)}
      >
        {pass.asking && !fixing ? (
          <PassControl {...pass.props} compact className="w-full justify-between px-1" />
        ) : armed && !fixing ? (
          <div className="flex min-h-target items-center">
            <LoopArmed className="flex-1" />
          </div>
        ) : fixing ? (
          <div className="flex justify-end">{volume}</div>
        ) : (
          <fieldset
            aria-label={m['practice.group_tools']()}
            data-slot="transport-tools"
            className="m-0 grid grid-cols-5 gap-0.5 border-0 p-0 [&_[data-slot=transport-button]]:w-full [&_[data-slot=transport-button]]:min-w-0 [&_[data-slot=transport-button]]:px-1"
          >
            <LoopButton ready={ready} phone iconless />
            <MixButton phone iconless />
            {countIn}
            {click}
            <div className={cell}>{volume}</div>
          </fieldset>
        )}
        <div className="flex items-center justify-between gap-0.5">
          {position}
          {speed}
        </div>
        {wait && <div className="flex justify-center">{wait}</div>}
        {announce}
      </div>
    )
  }

  const tools = (
    <fieldset
      aria-label={m['practice.group_tools']()}
      data-slot="transport-tools"
      className={cn(
        'm-0 flex shrink-0 items-center gap-1 border-0 p-0',
        // Under 1536 px the pass question's two answers need this room while it is up (their
        // keys, I and T, keep working).
        pass.asking && 'hidden',
      )}
    >
      <LoopButton ready={ready} phone={false} iconless={iconless} />
      <MixButton phone={false} iconless={iconless} />
      {countIn}
      {click}
      {wait}
    </fieldset>
  )
  const left = fixing ? (
    listen
  ) : (
    <>
      {pass.asking && <PassControl {...pass.props} compact={stacked} />}
      {tools}
      {armed && !pass.asking && <LoopArmed className="min-w-0" />}
    </>
  )
  const right = (
    <fieldset
      aria-label={m['practice.group_speed_volume']()}
      className="m-0 flex shrink-0 items-center gap-1 border-0 p-0"
    >
      {speed}
      {volume}
    </fieldset>
  )

  if (stacked) {
    return (
      <div
        role="toolbar"
        aria-label={m['practice.transport']()}
        data-slot="transport"
        data-layout="compact"
        className="mx-auto flex w-full max-w-5xl shrink-0 flex-col px-2"
      >
        {/* Row one: the tools on the left, the speed and the volume on the right. */}
        <div className="flex min-h-target-practice items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">{left}</div>
          {right}
        </div>
        {/* Row two: the position with Play, on the centre line. */}
        <div className="flex justify-center pt-1">{position}</div>
        {announce}
      </div>
    )
  }

  return (
    <div
      role="toolbar"
      aria-label={m['practice.transport']()}
      data-slot="transport"
      data-layout="wide"
      // Play stands on the screen's centre line (27 §3.7.1); neither side ever shrinks below its
      // words, so nothing slides under Play.
      className="grid h-18 shrink-0 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-4 px-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        {left}
        {/* The pass question and a loop being chosen need the room: the pedal line steps aside. */}
        {!pass.asking && !armed && <PedalLegend className="max-2xl:hidden" />}
      </div>
      <fieldset
        aria-label={m['practice.group_position']()}
        className="m-0 flex shrink-0 items-center gap-1 border-0 p-0"
      >
        {restart}
        {previous}
        {play}
        {next}
        {/* Balances Restart, so Play is the centre of its group and of the screen. */}
        <span aria-hidden className="size-target-practice shrink-0" />
      </fieldset>
      <div className="flex min-w-0 items-center justify-end">{right}</div>
      {announce}
    </div>
  )
}

/** The key and pedal line: over the transport's top edge on one row, over the song map on two. */
export function DeckHud({ stacked }: { stacked: boolean }) {
  return (
    <Hud
      className={
        stacked ? 'top-1 left-1/2 -translate-x-1/2' : 'bottom-full left-1/2 mb-2 -translate-x-1/2'
      }
    />
  )
}
