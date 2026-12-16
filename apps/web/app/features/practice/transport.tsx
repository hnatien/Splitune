import { Link } from '@tanstack/react-router'
import {
  MetronomeIcon,
  RepeatIcon,
  RotateCcwIcon,
  SkipBackIcon,
  SkipForwardIcon,
  SlidersVerticalIcon,
  Volume1Icon,
  Volume2Icon,
  VolumeXIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { CountInIcon } from '@/ui/icons'
import { LoopBadge, type LoopState } from '@/ui/loop-badge'
import { PassControl } from '@/ui/pass-control'
import { PedalHud } from '@/ui/pedal-hud'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { SpeedControl } from '@/ui/speed-control'
import { TransportButton } from '@/ui/transport-button'
import { barAndBeat } from './bar-text'
import { pedalMoment } from './input-mapper'
import { isPhone, type PracticeLayout, useTransportStacked } from './layout'
import { presetName } from './mix-copy'
import { LOOP_BARS, type LoopBars } from './model/keymap'
import { barRange } from './model/loops'
import { presetOf } from './model/mixer'
import { usePractice } from './practice-context'
import { openTab, showHud, usePracticeUi } from './practice-store'
import { useWaitAvailability } from './wait-availability'

// Piano's wait mode loads only where it is offered (12 §10 route budget).
const WaitForMe = lazy(() =>
  import('./wait-for-me').then((module) => ({ default: module.WaitForMe })),
)
// The volume's fields load on first open (12 §10 route budget).
const VolumePanel = lazy(() =>
  import('./volume-panel').then((module) => ({ default: module.VolumePanel })),
)

// The transport (27 §3.7.1–§3.7.2, 26 §7–§8): the controls of the play deck, the one island at the
// bottom of the practice screen (practice-page.tsx puts the song map over it). Nothing arriving
// ever moves it.
//
// Wide (fine pointers, tablets in landscape): one 72 px row in three zones. Left: the loop, one
// capsule. With no loop it offers the loop itself, 1, 2, 4 or 8 bars from the bar that is playing,
// one press each (the keys 1, 2, 4 and 8 do the same); with a loop it is the toggle and the loop
// line, which opens the Loop tab. After a looped pass the pass prompt takes this place, so it
// never covers the music. Centre: From the top, Previous bar, Play (the one filled control on the
// screen, 64 px) and Next bar, Play in the middle of the deck from 1280 px. Right: the speed
// capsule, then the quiet helpers (Count-in, Click, Tools, the volume), which recede while the
// song plays untouched.
//
// Phones and screens under 1024 px: a status row (the loop line or the pass prompt, with the
// loop lengths while there is no loop) over two rows, loop · count-in · speed and Tools · previous
// · Play · next · from the top (with the click and the volume where there is room). Every
// control keeps its own 48 px target and nothing wraps or overflows at 375 px.

export const PLAYING = new Set(['countIn', 'playing', 'loopRest', 'assess', 'audition'])

const time = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The loop line's state and words (27 §3.7.1): "Loop · bars 25–28" / "pass 2 · rest 1 beat"; off
 * "No loop" / "tap two bars, or a section"; armed "Loop · from bar 17, tap the last bar". */
export function useLoopPill(): { state: LoopState; text: string; detail?: string } {
  const { player, state, layers, ladder } = usePractice()
  const selection = usePracticeUi((s) => s.selection)
  const loop = player.loop
  if (selection.kind === 'armed') {
    return { state: 'armed', text: m['practice.loop_armed']({ bar: String(selection.bar + 1) }) }
  }
  if (!loop) {
    return { state: 'off', text: m['practice.loop_off'](), detail: m['practice.loop_off_hint']() }
  }
  const text = m['practice.loop_badge']({ bars: `${loop.startBar + 1}–${loop.endBar + 1}` })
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
    ...(detail ? { detail } : {}),
  }
}

// The position, at the two ends of the song map as a player prints it: bar and beat of the song's
// bars before it, the clock of the song's length after it. Each is written straight into its
// readout once per frame when its text changes (no re-render, no layout read).
export function Position({ part, className }: { part: 'bars' | 'time'; className?: string }) {
  const { audio, grid, data } = usePractice()
  const main = useRef<HTMLSpanElement>(null)
  const duration = audio.duration || data.song.data?.duration_s || 0
  useEffect(() => {
    let frame = 0
    let last = ''
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const seconds = audio.position()
      const at = grid?.positionAt(seconds)
      const text = part === 'time' ? time(seconds) : at ? barAndBeat(at) : '–'
      if (text === last) return
      last = text
      if (main.current) main.current.textContent = text
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [audio, grid, part])
  const total = part === 'time' ? time(duration) : grid ? String(grid.lastBar + 1) : ''
  return (
    <p
      data-slot={part === 'time' ? 'position-time' : 'position'}
      className={cn(
        'flex h-10 shrink-0 items-center gap-1 whitespace-nowrap tabular-nums',
        part === 'time' ? 'justify-end text-label-sm text-muted-foreground' : 'text-title',
        className,
      )}
    >
      <span className="sr-only">
        {part === 'time' ? m['practice.position_time']() : m['practice.position']()}:{' '}
      </span>
      <span ref={main} />
      {total && (
        <span
          className={
            part === 'time' ? 'text-faint-foreground' : 'text-body-sm text-faint-foreground'
          }
        >
          / {total}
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

export const volumeIcon = (volume: number) =>
  volume === 0 ? VolumeXIcon : volume < 50 ? Volume1Icon : Volume2Icon

/** The master volume behind its icon: the transport keeps one row at every width. */
function VolumeControl() {
  const volume = usePracticeDefaults((s) => s.volumePct)
  const Icon = volumeIcon(volume)
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${m['practice.volume']()}: ${formatPercent(volume)}`}
        className="inline-grid size-target-practice shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-hover hover:text-foreground [&_svg]:size-5"
      >
        <Icon aria-hidden strokeWidth={1.8} />
      </PopoverTrigger>
      <Suspense fallback={null}>
        <VolumePanel />
      </Suspense>
    </Popover>
  )
}

/** Tools (27 §3.7.1): opens the panel on Mix and names the mix in play, so the transport shows
 * what is heard without a second readout. X does the same. */
function ToolsButton({ compact }: { compact: boolean }) {
  const { channels, mix, layers } = usePractice()
  const open = usePracticeUi((s) => s.inspectorOpen)
  const preset = layers.stems ? presetOf(channels, mix) : null
  const name = preset ? presetName(preset) : m['practice.tools']()
  return (
    <TransportButton
      size="practice"
      icon={<SlidersVerticalIcon aria-hidden />}
      label={compact ? m['practice.tools']() : name}
      // The mix's name can be long ("Your part loud"): it shows from 1280 px, where there is room.
      showLabel={compact ? false : 'wide'}
      shortcut="X"
      pressed={open}
      // The same as its key: open on Mix (the button names the mix in play), or close.
      onPressedChange={(next) =>
        next ? openTab('mix') : usePracticeUi.setState({ inspectorOpen: false })
      }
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

/** The loop toggle (L): the loop on or off, once there is one. */
function LoopToggle({ ready, className }: { ready: boolean; className?: string }) {
  const { player, send } = usePractice()
  const loopActive = player.loop !== null
  return (
    <TransportButton
      size="practice"
      icon={<RepeatIcon aria-hidden />}
      label={m['practice.loop']()}
      showLabel={false}
      shortcut="L"
      {...(loopActive
        ? {
            pressed: player.loopOn,
            onPressedChange: (on: boolean) => send({ type: 'SET_LOOP_ON', on }),
          }
        : { onClick: () => usePracticeUi.setState({ loopHint: true }) })}
      disabled={!ready}
      {...(className ? { className } : {})}
    />
  )
}

/**
 * The loop itself, one press: 1, 2, 4 or 8 bars from the bar that is playing become the loop, as
 * their keys do. It stands where the loop line will be, so the place to make a loop and the place
 * that names it are the same place.
 */
function LoopLengths({ ready, className }: { ready: boolean; className?: string }) {
  const practice = usePractice()
  const { grid, audio } = practice
  const loopBars = (bars: LoopBars) => {
    if (!grid) return
    const start = Math.max(grid.firstBar, grid.positionAt(audio.position()).bar)
    const end = Math.min(grid.lastBar, start + bars - 1)
    practice.setLoop(barRange(grid, start, end), 'numeric')
    showHud(m['nav.loop_bars']({ start: String(start + 1), end: String(end + 1) }))
  }
  return (
    <fieldset
      aria-label={m['shortcuts.loop_bars']()}
      data-slot="loop-lengths"
      disabled={!ready || !grid}
      className={cn('group/lengths m-0 flex shrink-0 items-center border-0 p-0', className)}
    >
      {LOOP_BARS.map((bars) => (
        <button
          key={bars}
          type="button"
          aria-keyshortcuts={String(bars)}
          onClick={() => loopBars(bars)}
          className="grid size-target-practice shrink-0 place-items-center rounded-full font-reading text-label text-foreground tabular-nums transition-[background-color,scale] duration-(--duration-fast) ease-standard hover:bg-hover active:scale-[0.94] disabled:text-faint-foreground"
        >
          <span aria-hidden>{bars}</span>
          <span className="sr-only">
            {bars === 1
              ? m['practice.loop_one_from_here']()
              : m['practice.loop_from_here']({ bars: String(bars) })}
          </span>
        </button>
      ))}
      <span aria-hidden className="pr-3 pl-1 text-caption text-muted-foreground max-xl:hidden">
        {m['practice.loop_lengths_unit']()}
      </span>
    </fieldset>
  )
}

/** The loop's place in the deck: with no loop, the capsule that makes one; with a loop, its
 * toggle joined to the loop line, which opens the Loop tab. */
function LoopControl({ ready }: { ready: boolean }) {
  const pill = useLoopPill()
  const { player } = usePractice()
  const none = player.loop === null && pill.state !== 'armed'
  if (none) {
    return (
      <fieldset
        aria-label={m['practice.group_loop']()}
        data-slot="loop-control"
        data-state="off"
        className="m-0 flex min-w-0 items-center rounded-full border-0 p-0 inset-ring inset-ring-border-strong"
      >
        <LoopBadge
          state="off"
          onClick={() => openTab('loop')}
          className="shrink-0 pr-3 inset-ring-transparent"
        >
          {m['practice.loop']()}
        </LoopBadge>
        <span aria-hidden className="h-5 w-px shrink-0 bg-border-strong" />
        <LoopLengths ready={ready} className="pl-1 max-xl:pr-1" />
      </fieldset>
    )
  }
  if (pill.state === 'armed') {
    return (
      <LoopBadge state="armed" onClick={() => openTab('loop')} className="max-w-80 min-w-0 shrink">
        {pill.text}
      </LoopBadge>
    )
  }
  // One capsule: its edge is the loop's state (ink while it runs, a hairline while it is off),
  // so the toggle and the line inside carry no edge of their own.
  return (
    <fieldset
      aria-label={m['practice.group_loop']()}
      data-slot="loop-control"
      data-state={pill.state}
      className={cn(
        'm-0 flex min-w-0 items-center rounded-full border-0 p-0 inset-ring transition-[box-shadow] duration-(--duration-base) ease-standard loop-set',
        player.loopOn ? 'inset-ring-[1.5px] inset-ring-selected' : 'inset-ring-border-strong',
      )}
    >
      <LoopToggle ready={ready} className="data-pressed:inset-ring-transparent" />
      <LoopBadge
        state={pill.state}
        icon={false}
        detail={pill.detail}
        onClick={() => openTab('loop')}
        className="max-w-72 min-w-0 shrink pl-1 inset-ring-transparent"
      >
        {pill.text}
      </LoopBadge>
    </fieldset>
  )
}

// The key and pedal confirmation (26 §13), beside the music on every layout and never over it:
// on the wide transport it sits on the key row just above the bar, on a phone at the end of the
// status row. It shows for 1.2 s and ignores the pointer, so what is under it still takes a press.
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

export function Transport({ layout }: { layout: PracticeLayout }) {
  const practice = usePractice()
  const { player, state, layers, grid, audioStatus, send, ladder } = practice
  const playing = PLAYING.has(state)
  const loopActive = player.loop !== null
  const ready = audioStatus === 'ready' && state !== 'loading'
  const phone = isPhone(layout)
  const compact = useTransportStacked(layout)
  const pass = usePass()
  const loopLine = useLoopPill()
  const speedOpen = usePracticeUi((s) => s.speedOpen)
  const waitAvailability = useWaitAvailability()
  // "Wait for me" (21 V5): piano with a MIDI keyboard's browser only; absent everywhere else.
  const wait = waitAvailability !== 'none' && (
    <Suspense fallback={null}>
      <WaitForMe availability={waitAvailability} />
    </Suspense>
  )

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
      onClick={() => practice.stepBar(-1)}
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
      onClick={() => practice.stepBar(1)}
    />
  )
  const countIn = (
    <TransportButton
      size="practice"
      icon={<CountInIcon aria-hidden />}
      label={m['practice.count_in']()}
      showLabel={false}
      shortcut="I"
      pressed={player.countIn && layers.beats}
      disabled={!layers.beats}
      onPressedChange={(on) => send({ type: 'SET_COUNT_IN', on })}
    />
  )
  const click = (
    <TransportButton
      size="practice"
      icon={<MetronomeIcon aria-hidden />}
      label={m['practice.metronome']()}
      showLabel={false}
      shortcut="T"
      pressed={player.metronome && layers.beats}
      disabled={!layers.beats}
      onPressedChange={(on) => send({ type: 'SET_METRONOME', on })}
    />
  )
  const speed = (
    <SpeedControl
      compact={phone}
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
      labels={{
        speed: m['practice.speed'](),
        decrease: m['shortcuts.slower'](),
        increase: m['shortcuts.faster'](),
        presets: m['practice.speed_presets'](),
      }}
      shortcuts={{ decrease: ',', increase: '.', open: 'S' }}
      open={speedOpen}
      onOpenChange={(open) => usePracticeUi.setState({ speedOpen: open })}
      // The loop's twin on the other side of Play: the two things changed all session, as capsules.
      capsule
      className="shrink-0"
    />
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

  if (compact) {
    return (
      <div
        role="toolbar"
        aria-label={m['practice.transport']()}
        data-slot="transport"
        data-layout="compact"
        // A phone keeps the click in the Mix tab and uses the device's volume; wider screens have room.
        className="flex shrink-0 flex-col"
      >
        <div data-slot="transport-status" className="px-3">
          <div className="relative mx-auto flex min-h-13 w-full max-w-xl items-center gap-1">
            <Hud className="top-1/2 right-0 -translate-y-1/2" />
            {pass.asking ? (
              <PassControl {...pass.props} compact className="w-full justify-between" />
            ) : (
              <>
                <button
                  type="button"
                  data-slot="loop-line"
                  onClick={() => openTab('loop')}
                  className="flex min-h-target min-w-0 flex-1 items-center rounded-field px-1 text-left text-label-sm text-muted-foreground hover:bg-hover"
                >
                  <span className="truncate">
                    <span className="text-foreground">{loopLine.text}</span>
                    {loopLine.detail && loopActive && ` · ${loopLine.detail}`}
                  </span>
                </button>
                {!loopActive && loopLine.state !== 'armed' && <LoopLengths ready={ready} />}
              </>
            )}
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-1 px-2">
          <LoopToggle ready={ready} />
          {countIn}
          {speed}
        </div>
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-1 px-2 pt-1 pb-2">
          <ToolsButton compact />
          {!phone && click}
          {wait}
          {previous}
          {play}
          {next}
          {restart}
          {!phone && <VolumeControl />}
        </div>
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
      // Play stands in the middle of the deck once both sides have the room (1280 px); under that
      // the loop takes what the helpers leave.
      className="grid h-18 shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 pb-2 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    >
      <div className="flex min-w-0 items-center gap-3">
        {pass.asking ? <PassControl {...pass.props} /> : <LoopControl ready={ready} />}
        {/* The pass question needs the room: the pedal line steps aside while it is up. */}
        {!pass.asking && <PedalLegend className="max-2xl:hidden" />}
      </div>
      <fieldset
        aria-label={m['practice.group_position']()}
        className="m-0 flex shrink-0 items-center gap-1 border-0 p-0"
      >
        {restart}
        {previous}
        {play}
        {next}
        {/* Balances From the top, so Play is the centre of its group and of the deck. */}
        <span aria-hidden className="size-target-practice shrink-0 max-xl:hidden" />
      </fieldset>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {speed}
        <div data-recede className="flex shrink-0 items-center gap-1">
          <fieldset
            aria-label={m['practice.group_helpers']()}
            // Under 1536 px the pass question's two answers need this room while it is up (their
            // keys, I and T, keep working); the controls after it don't move.
            className={cn(
              'm-0 flex shrink-0 items-center gap-1 border-0 p-0',
              pass.asking && 'max-2xl:hidden',
            )}
          >
            {countIn}
            {click}
            {wait}
          </fieldset>
          <ToolsButton compact={false} />
          <VolumeControl />
        </div>
      </div>
      {announce}
    </div>
  )
}

/** The key and pedal line of the deck: it shows over the deck's top edge, beside the music. */
export function DeckHud() {
  return <Hud className="bottom-full left-1/2 mb-1 -translate-x-1/2" />
}
