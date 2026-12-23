import type { CorrectionOp } from '@splitune/contracts'
import type { QueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { create } from 'zustand'
import { client, errorCode, orpc } from '@/lib/api'
import { uuidv7 } from '@/lib/uuid'
import { createOutboxDb, type OutboxDb, safely } from './outbox-db'

// Corrections (12 §4, 05 "Corrections overlay"): every edit is a CorrectionOp with a client_op_id,
// applied at once (optimistic) and sent to POST /v1/artefacts/{id}/corrections from an IndexedDB
// outbox; replays are idempotent server-side. Undo/redo is per session: an op still in the outbox
// is simply dropped, a sent one gets its inverse appended (the overlay is append-only).

export type Op = z.infer<typeof CorrectionOp>

export interface PendingOp {
  id: string // client_op_id
  artefactId: string
  op: Op
  at: number
}

/** An edit as the history takes it (edits.ts `Edit`): `opThen` and `inverseThen` go with their op. */
export interface Change {
  op: Op
  inverse: Op | null
  opThen?: Op
  inverseThen?: Op
}

interface HistoryEntry extends Change {
  artefactId: string
  /** The client_op_ids of what was last sent for it: `op` (or `inverse`) first. */
  ids: string[]
  /** Edits made as one decision share it: one Undo takes them all back. */
  group: string
}

type FlushError = 'rejected' | 'offline'

interface CorrectionsStore {
  pending: PendingOp[]
  undo: HistoryEntry[]
  redo: HistoryEntry[]
  /** Ops the API refused (contract errors): rolled back with an inline notice (26 §13). */
  rejected: number
  /** The last send didn't get through: edits wait on this device ("Saved on this device"). */
  offline: boolean
  hydrated: boolean
}

export const useCorrections = create<CorrectionsStore>()(() => ({
  pending: [],
  undo: [],
  redo: [],
  rejected: 0,
  offline: false,
  hydrated: false,
}))

let outbox: OutboxDb = createOutboxDb()
let queryClient: QueryClient | undefined
let flushing: Promise<void> | undefined
let again = false
/** Ops of the request under way: the server may already have them, so undo can't just drop them. */
let sending: ReadonlySet<string> = new Set()
let retry: ReturnType<typeof setTimeout> | undefined

/** For tests: another database (fake-indexeddb) and Query client. */
export function configureCorrections(options: { db?: OutboxDb; queryClient?: QueryClient }) {
  if (options.db) outbox = options.db
  if (options.queryClient) queryClient = options.queryClient
}

export async function hydrateCorrections(): Promise<void> {
  if (useCorrections.getState().hydrated) return
  const stored = await safely(() => outbox.all<PendingOp>('corrections'), [])
  useCorrections.setState((state) => ({
    hydrated: true,
    pending: [
      ...stored.filter((s) => !state.pending.some((p) => p.id === s.id)),
      ...state.pending,
    ].sort((a, b) => a.at - b.at),
  }))
  if (stored.length > 0) void flushCorrections()
}

function enqueue(artefactId: string, op: Op): string {
  const pending: PendingOp = { id: uuidv7(), artefactId, op, at: Date.now() }
  useCorrections.setState((state) => ({ pending: [...state.pending, pending] }))
  void safely(() => outbox.put('corrections', pending), undefined).then(() => flushCorrections())
  return pending.id
}

/** Drops the ops that are still only on this device; true when the first one was among them. */
function dropQueued(ids: readonly string[]): boolean {
  const { pending } = useCorrections.getState()
  const queued = ids.filter((id) => !sending.has(id) && pending.some((p) => p.id === id))
  if (queued.length > 0) {
    useCorrections.setState({ pending: pending.filter((p) => !queued.includes(p.id)) })
    void safely(() => outbox.delete('corrections', queued), undefined)
  }
  return ids[0] !== undefined && queued.includes(ids[0])
}

const send = (artefactId: string, op: Op, opThen?: Op): string[] => [
  enqueue(artefactId, op),
  ...(opThen ? [enqueue(artefactId, opThen)] : []),
]

/**
 * Applies an edit. A null `inverse` can't be undone. Edits given the same `group` are one step of
 * the history (a chord changed with every other one like it).
 */
export function applyCorrection(
  artefactId: string,
  change: Change,
  group: string = uuidv7(),
): void {
  const ids = send(artefactId, change.op, change.opThen)
  if (change.inverse === null) return
  useCorrections.setState((state) => ({
    undo: [...state.undo, { ...change, artefactId, ids, group }],
    redo: [],
  }))
}

/** The entries of the last step of a stack, in the order they were made. */
function lastStep(stack: readonly HistoryEntry[]): HistoryEntry[] {
  const group = stack.at(-1)?.group
  let from = stack.length
  while (from > 0 && stack[from - 1]?.group === group) from--
  return stack.slice(from)
}

export function undoCorrection(): boolean {
  const step = lastStep(useCorrections.getState().undo)
  if (step.length === 0) return false
  // Last made, first taken back; the redo stack keeps them in the order they were made.
  const undone = step
    .toReversed()
    .map((entry) => {
      const dropped = dropQueued(entry.ids)
      if (dropped || !entry.inverse) return entry
      return { ...entry, ids: send(entry.artefactId, entry.inverse, entry.inverseThen) }
    })
    .toReversed()
  useCorrections.setState((state) => ({
    undo: state.undo.slice(0, -step.length),
    redo: [...state.redo, ...undone],
  }))
  return true
}

export function redoCorrection(): boolean {
  const step = lastStep(useCorrections.getState().redo)
  if (step.length === 0) return false
  const redone = step.map((entry) => ({
    ...entry,
    ids: send(entry.artefactId, entry.op, entry.opThen),
  }))
  useCorrections.setState((state) => ({
    redo: state.redo.slice(0, -step.length),
    undo: [...state.undo, ...redone],
  }))
  return true
}

/**
 * Sends the outbox, one batch per artefact, until nothing new is left (ops queued during a send go
 * in the next round); keeps what didn't get through for a retry.
 */
export function flushCorrections(): Promise<void> {
  if (flushing) {
    // A send is under way: it takes another round before it finishes.
    again = true
    return flushing
  }
  // Cleared in .finally: a round with nothing to send finishes before the assignment.
  flushing = (async () => {
    const tried = new Set<string>()
    for (;;) {
      again = false
      const pending = useCorrections.getState().pending.filter((p) => !tried.has(p.id))
      if (pending.length === 0 && !again) return
      let offline = false
      for (const artefactId of new Set(pending.map((p) => p.artefactId))) {
        const batch = pending.filter((p) => p.artefactId === artefactId).slice(0, 500)
        for (const p of batch) tried.add(p.id)
        if ((await sendBatch(artefactId, batch)) === 'offline') offline = true
      }
      useCorrections.setState({ offline })
      if (offline) {
        scheduleRetry()
        return
      }
    }
  })().finally(() => {
    flushing = undefined
  })
  return flushing
}

async function sendBatch(artefactId: string, batch: PendingOp[]): Promise<FlushError | undefined> {
  if (batch.length === 0) return undefined
  const ids = batch.map((p) => p.id)
  sending = new Set(ids)
  try {
    const { rejected } = await client.artefacts.applyCorrections({
      id: artefactId,
      ops: batch.map((p) => ({ client_op_id: p.id, op: p.op })),
    })
    // Ids the user already stored on another artefact aren't echoed back; done either way.
    await settle(artefactId, ids)
    // The server keeps the good ones and names the others (04 "Corrections").
    return refuse(rejected.map((op) => op.client_op_id))
  } catch (error) {
    const code = errorCode(error)
    if (code === 'not_found' || code === 'invalid_input' || code === 'forbidden') {
      await settle(artefactId, ids)
      return refuse(ids)
    }
    return 'offline'
  } finally {
    sending = new Set()
  }
}

/** Counts refused ops, whose edits are off the screen again: they can't be undone or redone. */
function refuse(ids: readonly string[]): FlushError | undefined {
  if (ids.length === 0) return undefined
  const refused = new Set(ids)
  const kept = (entry: HistoryEntry) => !entry.ids.some((id) => refused.has(id))
  useCorrections.setState((state) => ({
    rejected: state.rejected + ids.length,
    undo: state.undo.filter(kept),
    redo: state.redo.filter(kept),
  }))
  return 'rejected'
}

async function settle(artefactId: string, ids: string[]) {
  // Refetch the server overlay first, so the edit never flickers out of the effective view.
  await queryClient?.invalidateQueries({
    queryKey: orpc.artefacts.listCorrections.queryKey({ input: { id: artefactId } }),
  })
  const done = new Set(ids)
  useCorrections.setState((state) => ({ pending: state.pending.filter((p) => !done.has(p.id)) }))
  await safely(() => outbox.delete('corrections', ids), undefined)
}

function scheduleRetry() {
  if (retry !== undefined) return
  retry = setTimeout(() => {
    retry = undefined
    void flushCorrections()
  }, 10_000)
}

/** Server ops (rev order) followed by this device's pending ops for one artefact. */
export function effectiveOps(
  server: readonly { client_op_id: string; op: Op }[],
  pending: readonly PendingOp[],
  artefactId: string | undefined,
): Op[] {
  if (!artefactId) return []
  const sent = new Set(server.map((s) => s.client_op_id))
  return [
    ...server.map((s) => s.op),
    ...pending.filter((p) => p.artefactId === artefactId && !sent.has(p.id)).map((p) => p.op),
  ]
}

export function dismissRejected() {
  useCorrections.setState({ rejected: 0 })
}
