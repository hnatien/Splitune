import type { LoopClip } from '@splitune/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronLeftIcon, ChevronRightIcon, EllipsisIcon, XIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { z } from 'zod'
import { client, orpc } from '@/lib/api'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { Input } from '@/ui/input'
import { Label } from '@/ui/label'
import { ListRow } from '@/ui/list-row'
import { NumberField } from '@/ui/number-field'
import { PanelSection } from '@/ui/panel'
import { Switch } from '@/ui/switch'
import { OptionSegments } from '../common/option-segments'
import { SwitchRow } from '../common/switch-row'
import { BarMap } from './bar-map'
import { deleteClip, renameClip, useHiddenClips } from './clip-actions'
import { keyLabel } from './input-mapper'
import { LadderCard } from './ladder-card'
import { barsLabel, loopBars } from './loop-actions'
import { barRange, type LoopRange, restSeconds } from './model/loops'
import type { RestBetween } from './model/player-machine'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'
import { ToolDialog } from './tool-dialog'

// The Loop dialog (27 §3.7.4, 12 §1.1, §5; design in docs/research/loop-mix-dialogs.md §2). Every
// loop control in one view, no tabs and nothing folded away: the bars (the bar map, From and To,
// the length, Move, Clear) in the widest column; each repeat and the saved clips beside it; the
// speed ladder in a column of its own when `v1.speed_trainer` is on. At 1280 × 800 all of it is in
// view; only the bar map of a long song scrolls within itself. The head says the loop in words and
// holds its switch (L).

type Clip = z.infer<typeof LoopClip>

const LENGTHS = [1, 2, 4, 8] as const

const lengthOf = (loop: LoopRange) => loop.endBar - loop.startBar + 1

const lengthWords = (bars: number) =>
  bars === 1 ? m['practice.bars_one']() : m['practice.bars_n']({ n: String(bars) })

export function LoopDialog() {
  const practice = usePractice()
  const { player, grid, best, ladderEnabled } = practice
  const loop = player.loop
  const summary = !grid
    ? m['practice.loop_needs_beats']()
    : !loop
      ? m['practice.loop_none']()
      : [
          barsLabel(loop.startBar, loop.endBar),
          lengthWords(lengthOf(loop)),
          player.loopOn ? '' : m['practice.hud_loop_off'](),
          best !== null ? m['practice.best_tempo']({ pct: String(best) }) : '',
        ]
          .filter(Boolean)
          .join(' · ')
  const ladder = ladderEnabled && loop !== null
  return (
    <ToolDialog
      tool="loop"
      title={m['practice.loop']()}
      summary={summary}
      aside={loop && <RepeatSwitch loop={loop} />}
    >
      {!grid ? (
        <div data-slot="loop-body" className="flex flex-col">
          <SavedClips />
        </div>
      ) : (
        <div
          data-slot="loop-body"
          className={cn(
            'grid gap-x-10 md:grid-cols-2 lg:h-full',
            ladder
              ? 'lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]'
              : 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
            // Columns stand apart by space and one hairline; stacked, sections do.
            '[&>*]:min-w-0 lg:[&>*+*]:border-l lg:[&>*+*]:border-border lg:[&>*+*]:pl-10',
          )}
        >
          <Bars />
          {/* A column scrolls down only, never sideways: a switch's hit area (switch.tsx) reaches
              past its edge and made a sideways scrollbar (owner's review). */}
          <div
            data-slot="loop-column"
            className="flex min-h-0 flex-col max-md:border-t max-md:border-border lg:overflow-x-hidden lg:overflow-y-auto lg:pr-1 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0 max-md:[&>section:first-child]:pt-4"
          >
            {loop && <EachRepeat loop={loop} />}
            <SavedClips />
          </div>
          {ladder && (
            <div
              data-slot="loop-column"
              className="flex min-h-0 flex-col border-t border-border md:col-span-2 lg:col-span-1 lg:overflow-x-hidden lg:overflow-y-auto lg:pr-1 lg:border-t-0 [&>section]:border-t-0 [&>section]:pt-4 lg:[&>section]:pt-0"
            >
              <LadderCard />
            </div>
          )}
        </div>
      )}
    </ToolDialog>
  )
}

/** "Repeat bars 25–28": the loop on or off, as L does, without losing its bars. */
function RepeatSwitch({ loop }: { loop: LoopRange }) {
  const { player, send } = usePractice()
  const id = useId()
  return (
    <div className="flex min-h-target-practice items-center gap-3">
      <Label htmlFor={id} className="text-label">
        {loop.startBar === loop.endBar
          ? m['practice.loop_repeat_one']({ bar: String(loop.startBar + 1) })
          : m['practice.loop_repeat']({ bars: `${loop.startBar + 1}–${loop.endBar + 1}` })}
      </Label>
      <Switch
        id={id}
        aria-keyshortcuts="L"
        checked={player.loopOn}
        onCheckedChange={(on) => send({ type: 'SET_LOOP_ON', on })}
      />
    </div>
  )
}

// The bars: tap them in the map, or set them by number, by length or by moving the loop along.
function Bars() {
  const practice = usePractice()
  const loop = practice.player.loop
  const armed = usePracticeUi((s) => (s.selection.kind === 'armed' ? s.selection.bar : null))
  return (
    <section
      aria-labelledby="loop-bars-title"
      data-slot="loop-bars"
      className="flex min-h-0 flex-col gap-4 max-md:pb-4"
    >
      <div className="flex flex-col gap-0.5">
        <h3 id="loop-bars-title" className="text-label">
          {m['practice.loop_section_bars']()}
        </h3>
        <p aria-live="polite" className="text-body-sm text-muted-foreground">
          {armed === null
            ? m['practice.bar_map_hint']()
            : m['practice.loop_armed']({ bar: String(armed + 1) })}
        </p>
      </div>
      <BarMap className="max-h-[40dvh] lg:max-h-none lg:flex-1" />
      <FromTo />
      <Length loop={loop} />
      {loop && <Move loop={loop} />}
      {loop && (
        <Button
          variant="quiet"
          size="practice"
          className="self-start"
          onClick={() => {
            practice.setLoop(null)
            usePracticeUi.setState({ selection: { kind: 'none' } })
            practice.send({ type: 'SET_LOOP_ON', on: false })
          }}
        >
          <XIcon aria-hidden />
          {m['practice.clear_loop']()}
        </Button>
      )}
    </section>
  )
}

// From bar / To bar (− 25 +): one bar per step; typing a bar works too.
function FromTo() {
  const practice = usePractice()
  const { grid, player } = practice
  const loop = player.loop
  if (!grid) return null
  const first = grid.firstBar + 1
  const last = grid.lastBar + 1
  const setBars = (from: number, to: number) =>
    practice.setLoop(barRange(grid, from - 1, to - 1), 'numeric')
  const edges = [
    {
      edge: 'start',
      label: m['practice.from_bar'](),
      earlier: m['practice.earlier_start'](),
      later: m['practice.later_start'](),
      value: loop ? loop.startBar + 1 : null,
      set: (value: number) => setBars(value, Math.max(value, (loop?.endBar ?? value - 1) + 1)),
    },
    {
      edge: 'end',
      label: m['practice.to_bar'](),
      earlier: m['practice.earlier_end'](),
      later: m['practice.later_end'](),
      value: loop ? loop.endBar + 1 : null,
      set: (value: number) => setBars(Math.min(value, (loop?.startBar ?? value - 1) + 1), value),
    },
  ]
  return (
    <div className="grid shrink-0 grid-cols-2 gap-3">
      {edges.map(({ edge, label, earlier, later, value, set }) => (
        <div key={edge} className="flex min-w-0 flex-col gap-1.5">
          <span aria-hidden className="text-label-sm text-muted-foreground">
            {label}
          </span>
          <NumberField
            fill
            value={value}
            min={first}
            max={last}
            step={1}
            inputLabel={label}
            decrementLabel={earlier}
            incrementLabel={later}
            onValueChange={(next) => next !== null && set(next)}
          />
        </div>
      ))}
    </div>
  )
}

// 1 · 2 · 4 · 8 bars, each in words (keys 1 2 4 8). With a loop they set its length from its first
// bar and the one it has carries the ink edge; with none they loop that many from the bar playing.
function Length({ loop }: { loop: LoopRange | null }) {
  const practice = usePractice()
  const { grid } = practice
  const titleId = useId()
  if (!grid) return null
  const length = loop ? lengthOf(loop) : null
  return (
    <fieldset
      aria-labelledby={titleId}
      className="m-0 flex min-w-0 shrink-0 flex-col gap-1.5 border-0 p-0"
    >
      <span id={titleId} className="text-label-sm text-muted-foreground">
        {loop ? m['practice.loop_length']() : m['practice.loop_new']()}
      </span>
      <div className="grid grid-cols-4 gap-1">
        {LENGTHS.map((bars) => {
          const end = loop ? Math.min(grid.lastBar, loop.startBar + bars - 1) : 0
          const fits = !loop || end - loop.startBar + 1 === bars
          return (
            <Button
              key={bars}
              variant={length === bars ? 'selected' : 'outline'}
              size="practice"
              aria-pressed={loop ? length === bars : undefined}
              aria-keyshortcuts={String(bars)}
              disabled={!fits}
              className="px-2 tabular-nums"
              onClick={() =>
                loop
                  ? practice.setLoop(barRange(grid, loop.startBar, end), 'numeric')
                  : loopBars(practice, bars)
              }
            >
              {lengthWords(bars)}
            </Button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The loop moved back (−1) or on (1) by its own length, inside the song (Shift ← / →). */
function shiftedLoop(
  grid: NonNullable<ReturnType<typeof usePractice>['grid']>,
  loop: LoopRange,
  direction: 1 | -1,
): LoopRange {
  const length = lengthOf(loop)
  const start = Math.min(
    Math.max(grid.firstBar, loop.startBar + direction * length),
    Math.max(grid.firstBar, grid.lastBar - length + 1),
  )
  if (start === loop.startBar) return loop
  return barRange(grid, start, Math.min(grid.lastBar, start + length - 1))
}

// "Previous 4 bars" · "Next 4 bars": the loop moved by its own length, as Shift ← / → do.
function Move({ loop }: { loop: LoopRange }) {
  const practice = usePractice()
  const { grid } = practice
  const titleId = useId()
  if (!grid) return null
  const back = shiftedLoop(grid, loop, -1)
  const on = shiftedLoop(grid, loop, 1)
  const length = lengthOf(loop)
  const n = { n: String(length) }
  return (
    <fieldset
      aria-labelledby={titleId}
      className="m-0 flex min-w-0 shrink-0 flex-col gap-1.5 border-0 p-0"
    >
      <span id={titleId} className="text-label-sm text-muted-foreground">
        {m['practice.loop_move']()}
      </span>
      <div className="grid grid-cols-2 gap-1">
        <Button
          variant="outline"
          size="practice"
          className="px-3"
          aria-keyshortcuts={keyLabel('Shift+ArrowLeft')}
          disabled={back === loop}
          onClick={() => practice.setLoop(back, 'numeric')}
        >
          <ChevronLeftIcon aria-hidden />
          {length === 1
            ? m['practice.loop_move_previous_one']()
            : m['practice.loop_move_previous'](n)}
        </Button>
        <Button
          variant="outline"
          size="practice"
          className="px-3"
          aria-keyshortcuts={keyLabel('Shift+ArrowRight')}
          disabled={on === loop}
          onClick={() => practice.setLoop(on, 'numeric')}
        >
          {length === 1 ? m['practice.loop_move_next_one']() : m['practice.loop_move_next'](n)}
          <ChevronRightIcon aria-hidden />
        </Button>
      </div>
    </fieldset>
  )
}

// What happens each time round: the pause between repeats, and the question after each pass.
function EachRepeat({ loop }: { loop: LoopRange }) {
  const practice = usePractice()
  const { player, grid, send } = practice
  const passPrompt = usePracticeDefaults((s) => s.passPrompt)
  const update = usePracticeDefaults((s) => s.update)
  const rests: Record<RestBetween, string> = {
    none: m['settings.rest_none'](),
    beat: m['settings.rest_beat'](),
    bar: m['settings.rest_bar'](),
  }
  return (
    <PanelSection
      title={m['practice.loop_section_repeats']()}
      aria-label={m['practice.loop_section_repeats']()}
      className="[&>div:first-child_h3]:text-label [&>div:first-child_h3]:text-foreground"
    >
      <OptionSegments
        label={m['practice.loop_rest']()}
        value={player.rest}
        options={(['none', 'beat', 'bar'] as const).map((value) => ({
          value,
          label: rests[value],
        }))}
        onChange={(rest) => {
          send({ type: 'SET_REST', rest, restSeconds: restSeconds(grid ?? null, loop, rest) })
          // The player has the new value already; a save that fails (offline) leaves the clip's
          // stored one, as the loop's own saves do (practice-context), never an unhandled error.
          if (practice.clip) {
            void client.loops
              .update({ id: practice.songId, loop_id: practice.clip.id, rest_between: rest })
              .catch(() => undefined)
          }
        }}
      />
      <SwitchRow
        label={m['practice.ask_after_pass']()}
        hint={m['practice.ask_after_pass_hint']()}
        checked={passPrompt}
        onCheckedChange={(on) => {
          update({ passPrompt: on })
          send({ type: 'SET_ASSESS', on })
        }}
      />
    </PanelSection>
  )
}

// Saved clips (27 §3.7.4): a clip loops as it was left.
function SavedClips() {
  const practice = usePractice()
  const queryClient = useQueryClient()
  const clip = practice.clip
  const hidden = useHiddenClips((s) => s.ids)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const id = useId()
  const named = practice.clips.filter((c) => c.name !== null && !hidden.includes(c.id))
  const unsaved = clip !== undefined && clip.name === null
  return (
    <PanelSection
      title={m['practice.clips']()}
      data-slot="saved-clips"
      className="[&>div:first-child_h3]:text-label [&>div:first-child_h3]:text-foreground"
    >
      {named.length === 0 && !naming && (
        <p className="text-body-sm text-muted-foreground">{m['practice.clips_empty']()}</p>
      )}
      {unsaved && !naming && (
        <Button
          variant="outline"
          size="practice"
          className="self-start"
          onClick={() => setNaming(true)}
        >
          {m['practice.save_this_loop']()}
        </Button>
      )}
      {unsaved && naming && (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = name.trim()
            if (!trimmed) return
            void client.loops
              .update({ id: practice.songId, loop_id: clip.id, name: trimmed })
              .then(() => {
                setNaming(false)
                setName('')
                return queryClient.invalidateQueries({
                  queryKey: orpc.loops.list.queryKey({ input: { id: practice.songId } }),
                })
              })
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            // Esc leaves the name, not the dialog.
            event.stopPropagation()
            setNaming(false)
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor={id}>{m['practice.clip_name']()}</Label>
            <Input
              id={id}
              autoFocus
              required
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Button type="submit" variant="outline">
            {m['practice.save_clip']()}
          </Button>
        </form>
      )}
      {named.length > 0 && (
        <ul className="m-0 flex list-none flex-col border-t border-border p-0">
          {named.map((c) =>
            renaming === c.id ? (
              <li key={c.id} className="border-b border-border">
                <RenameClip
                  clip={c}
                  onDone={(next) => {
                    setRenaming(null)
                    if (next) renameClip(queryClient, c, next)
                  }}
                />
              </li>
            ) : (
              <ClipRow
                key={c.id}
                clip={c}
                active={c.id === clip?.id}
                onRename={() => setRenaming(c.id)}
                onDelete={() => deleteClip(queryClient, c)}
              />
            ),
          )}
        </ul>
      )}
    </PanelSection>
  )
}

function ClipRow({
  clip,
  active,
  onRename,
  onDelete,
}: {
  clip: Clip
  active: boolean
  onRename: () => void
  onDelete: () => void
}) {
  const practice = usePractice()
  const bars = `${clip.start_bar + 1}–${clip.end_bar + 1}`
  return (
    <ListRow
      current={active}
      className="min-h-target-practice px-0 pl-2"
      title={clip.name}
      meta={
        clip.best_clean_tempo_pct === null
          ? m['practice.clip_bars']({ bars })
          : m['practice.clip_bars_best']({ bars, pct: String(clip.best_clean_tempo_pct) })
      }
      render={
        <button
          type="button"
          aria-current={active ? 'true' : undefined}
          className="text-left"
          onClick={() => practice.selectClip(clip, 'clip')}
        />
      }
      aside={
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="quiet"
                size="icon-practice"
                aria-label={m['practice.clip_more']({ name: clip.name ?? '' })}
              />
            }
          >
            <EllipsisIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={onRename}>{m['practice.clip_rename']()}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              {m['practice.clip_delete']()}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    />
  )
}

// The row's name as a field: Enter or "Save name" renames, Escape or leaving it empty keeps the
// old name.
function RenameClip({ clip, onDone }: { clip: Clip; onDone: (name: string | null) => void }) {
  const [name, setName] = useState(clip.name ?? '')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2 py-2"
      onSubmit={(event) => {
        event.preventDefault()
        onDone(name.trim() || null)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onDone(null)
      }}
    >
      <Input
        ref={field}
        aria-label={m['practice.clip_rename_label']({ name: clip.name ?? '' })}
        className="min-w-0 flex-1 basis-40"
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" variant="outline" size="sm">
        {m['practice.clip_rename_save']()}
      </Button>
      <Button type="button" variant="quiet" size="sm" onClick={() => onDone(null)}>
        {m['common.cancel']()}
      </Button>
    </form>
  )
}
