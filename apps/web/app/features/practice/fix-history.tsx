import { type Beats, type Chords, chordDisplayName, type Notes } from '@splitune/music-core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { orpc } from '@/lib/api'
import { formatRelativeDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
import { Button } from '@/ui/button'
import { chordText } from '@/ui/chord-chip'
import { PanelSection } from '@/ui/panel'
import { Status } from '@/ui/status'
import { SwitchRow } from '../common/switch-row'
import { barLabel } from './fix-cards'
import { type Op, useCorrections } from './model/corrections'
import type { ArtefactEntry } from './model/data'
import { type Edit, revertOp, UNCONFIRM } from './model/edits'
import type { PracticeGrid } from './model/grid'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// EditHistory (26 §12.2, 27 §3.7.4): "Your edits", newest first. Revert appends its inverse (the
// overlay is append-only). Nothing here says the model learns from the fixes.

const OP_LABEL: Record<Op['op'], () => string> = {
  set_chord: () => m['history.set_chord'](),
  split_chord: () => m['history.split_chord'](),
  set_note: () => m['history.set_note'](),
  add_note: () => m['history.add_note'](),
  delete_note: () => m['history.delete_note'](),
  shift_downbeat: () => m['history.shift_downbeat'](),
  tempo_octave: () => m['history.tempo_octave'](),
  nudge_beat: () => m['history.nudge_beat'](),
  report_wrong: () => m['history.report_wrong'](),
  mark_correct: () => m['history.mark_correct'](),
  set_section: () => m['history.set_section'](),
}

const HOUR_MS = 3600 * 1000

/** Where an op's chord or note sounds (seconds), from the artefact it corrects. */
function opTime(op: Op, base: Chords | Notes | Beats | undefined): number | undefined {
  if (!base) return undefined
  if (op.op === 'split_chord') return op.at_s
  if (op.op === 'add_note') return op.note.onset_s
  const id =
    'segment_id' in op
      ? op.segment_id
      : 'note_id' in op
        ? op.note_id
        : 'entity_id' in op
          ? op.entity_id
          : undefined
  if (id === undefined) return undefined
  if ('segments' in base) {
    // A split's tail is named after the chord it came from (`{id}.{n}`).
    return base.segments.find((s) => s.id === id || id.startsWith(`${s.id}.`))?.t0
  }
  if ('notes' in base) return base.notes.find((n) => n.id === id)?.onset_s
  return undefined
}

function useRecords(entry: ArtefactEntry | undefined) {
  return useQuery({
    ...orpc.artefacts.listCorrections.queryOptions({ input: { id: entry?.id ?? '' } }),
    enabled: entry !== undefined,
  }).data?.ops
}

export function EditHistory() {
  const { data, artefactFor, grid, music, edit, editAll } = usePractice()
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const waiting = useCorrections((s) => s.offline)
  const titleId = useId()
  const records = {
    chords: useRecords(data.entry.chords),
    notes: useRecords(data.entry.notes),
    beats: useRecords(data.entry.beats),
  }
  const groups: { kind: Edit['kind']; base: Chords | Notes | Beats | undefined }[] = [
    { kind: 'chords', base: data.chords.data },
    // Drum hits have no edits yet (step 25), so only pitched notes have a history.
    {
      kind: 'notes',
      base: data.notes.data && 'notes' in data.notes.data ? data.notes.data : undefined,
    },
    { kind: 'beats', base: data.beats.data },
  ]
  const now = Date.now()
  const rows = groups
    .flatMap(({ kind, base }) =>
      data.ops[kind].ops.map((op, index) => {
        // Server ops come first, in rev order; this device's unsent ones follow.
        const sent = records[kind]?.[index]?.created_at
        return { kind, base, op, index, at: sent ? Date.parse(sent) : now, pending: !sent }
      }),
    )
    // A taken-back "It's right" is not an edit of its own.
    .filter(({ op }) => !(op.op === 'report_wrong' && op.comment === UNCONFIRM))
    .sort((a, b) => b.at - a.at || b.index - a.index)
  if (rows.length === 0) {
    return (
      <PanelSection
        aria-labelledby={titleId}
        title={<span id={titleId}>{m['edit.history']()}</span>}
        data-slot="edit-history"
      >
        <p className="text-body-sm text-muted-foreground">{m['edit.history_empty']()}</p>
      </PanelSection>
    )
  }
  return (
    <PanelSection
      aria-labelledby={titleId}
      title={<span id={titleId}>{m['edit.history']()}</span>}
      data-slot="edit-history"
      className="gap-1"
    >
      <ol className="m-0 flex list-none flex-col p-0">
        {rows.map(({ kind, base, op, index, at, pending }) => {
          const inverse = base ? revertOp(kind, base, data.ops[kind].ops, index) : null
          const target = artefactFor(kind)
          return (
            <li
              key={`${kind}-${index}`}
              className="flex min-h-target-practice items-center gap-2 border-b border-border py-1.5"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body-sm tabular-nums">
                  {describe(op, inverse, base, grid, music?.noteNames)}
                </span>
                {pending && waiting ? (
                  <Status kind="offline" className="text-caption">
                    {m['fix.saved_device']()}
                  </Status>
                ) : (
                  <span className="text-caption text-muted-foreground">
                    {now - at < HOUR_MS ? m['fix.just_now']() : formatRelativeDate(new Date(at))}
                  </span>
                )}
              </span>
              {inverse && target && !showOriginal && (
                <Button
                  size="practice"
                  variant="quiet"
                  onClick={() => edit({ kind, op: inverse, inverse: op })}
                >
                  {m['edit.revert']()}
                </Button>
              )}
            </li>
          )
        })}
      </ol>
      <SwitchRow
        label={m['fix.show_original']()}
        checked={showOriginal}
        onCheckedChange={(checked) => usePracticeUi.setState({ showOriginal: checked })}
      />
      {!showOriginal && (
        <RevertAll
          count={rows.length}
          inverses={rows.flatMap(({ kind, base, op, index }) => {
            const inverse = base ? revertOp(kind, base, data.ops[kind].ops, index) : null
            return inverse && artefactFor(kind) ? [{ kind, op: inverse, inverse: op }] : []
          })}
          onRevert={(edits) => editAll(edits)}
        />
      )}
      <p className="text-body-sm text-muted-foreground">{m['practice.fix_saved_note']()}</p>
    </PanelSection>
  )
}

// "Revert all edits" (27 §3.7.4): the mode's one confirmation, Cancel first and focused (an
// accidental Enter keeps the work). Each edit's revert is an edit of its own, newest first (the
// rows' order), sent as one change like Replace all, so the part comes back exactly.
function RevertAll({
  count,
  inverses,
  onRevert,
}: {
  count: number
  inverses: Edit[]
  onRevert: (edits: Edit[]) => void
}) {
  const [open, setOpen] = useState(false)
  if (inverses.length === 0) return null
  const one = count === 1
  return (
    <>
      <Button
        size="practice"
        variant="outline"
        className="self-start"
        data-slot="revert-all"
        onClick={() => setOpen(true)}
      >
        {m['edit.revert_all']()}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {one
                ? m['edit.revert_all_title_one']()
                : m['edit.revert_all_title']({ count: String(count) })}
            </AlertDialogTitle>
            <AlertDialogDescription>{m['edit.revert_all_body']()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="max-sm:flex-col">
            <AlertDialogCancel>{m['common.cancel']()}</AlertDialogCancel>
            <Button
              variant="primary"
              onClick={() => {
                onRevert(inverses)
                setOpen(false)
              }}
            >
              {one
                ? m['edit.revert_all_confirm_one']()
                : m['edit.revert_all_confirm']({ count: String(count) })}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** The artefact an undo entry corrects, as the base its ops apply to. */
function useEntryBase() {
  const { data } = usePractice()
  return (artefactId: string): Chords | Notes | Beats | undefined => {
    const kind = (['chords', 'notes', 'beats'] as const).find(
      (k) => data.entry[k]?.id === artefactId,
    )
    if (kind === 'chords') return data.chords.data
    if (kind === 'beats') return data.beats.data
    return kind === 'notes' && data.notes.data && 'notes' in data.notes.data
      ? data.notes.data
      : undefined
  }
}

/**
 * Calls `onBar` with the bar of the edit that Undo or Redo just took back or put back (brief §7:
 * the bar it changed comes into view). A new edit is not one: it is made where the learner is.
 * An entry keeps its op object across the two stacks, so a move is told apart by identity.
 */
export function useUndoneBar(onBar: (bar: number) => void) {
  const { grid } = usePractice()
  const baseOf = useEntryBase()
  const latest = useRef({ grid, baseOf, onBar })
  latest.current = { grid, baseOf, onBar }
  useEffect(() => {
    let before = useCorrections.getState()
    return useCorrections.subscribe((state) => {
      const was = before
      before = state
      const undone = state.redo.at(-1)
      const redone = state.undo.at(-1)
      const moved =
        undone && state.redo.length > was.redo.length && undone.op === was.undo.at(-1)?.op
          ? undone
          : redone && redone.op === was.redo.at(-1)?.op && state.redo.length < was.redo.length
            ? redone
            : undefined
      const { grid: at, baseOf: base, onBar: tell } = latest.current
      if (!moved || !at) return
      const time = opTime(moved.op, base(moved.artefactId))
      if (time !== undefined) tell(at.positionAt(time + 1e-6).bar)
    })
  }, [])
}

/**
 * What Undo (or Redo) would take back, in the history's words ("Changed a chord · bar 12 · F →
 * Fmaj7"), for its tooltip (27 §3.7.4); undefined when there is nothing to take back.
 */
export function useHistoryLabel(which: 'undo' | 'redo'): string | undefined {
  const entry = useCorrections((s) => s[which].at(-1))
  const { data, grid, music } = usePractice()
  if (!entry) return undefined
  const kind = (['chords', 'notes', 'beats'] as const).find(
    (k) => data.entry[k]?.id === entry.artefactId,
  )
  const base =
    kind === 'chords'
      ? data.chords.data
      : kind === 'beats'
        ? data.beats.data
        : data.notes.data && 'notes' in data.notes.data
          ? data.notes.data
          : undefined
  return describe(entry.op, entry.inverse, base, grid, music?.noteNames)
}

/** "Changed a chord · bar 12 · F → Fmaj7": what happened, where, and for a chord what changed. */
function describe(
  op: Op,
  inverse: Op | null,
  base: Chords | Notes | Beats | undefined,
  grid: PracticeGrid | undefined,
  names: readonly string[] | undefined,
): string {
  const time = opTime(op, base)
  const parts = [OP_LABEL[op.op]()]
  if (time !== undefined && grid) {
    parts.push(m['fix.detail_bar']({ bar: barLabel(grid.positionAt(time + 1e-6).bar) }))
  }
  if (op.op === 'set_chord' && inverse?.op === 'set_chord') {
    parts.push(
      m['fix.change']({
        from: chordText(chordDisplayName(inverse.label, inverse.bass, names)),
        to: chordText(chordDisplayName(op.label, op.bass, names)),
      }),
    )
  }
  return parts.join(' · ')
}
