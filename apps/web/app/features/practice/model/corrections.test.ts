import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryOutbox } from './outbox-memory'

const applyCorrections = vi.fn()
vi.mock('@/lib/api', () => ({
  client: { artefacts: { applyCorrections: (...args: unknown[]) => applyCorrections(...args) } },
  errorCode: (error: unknown) => (error as { code?: string }).code,
  orpc: { artefacts: { listCorrections: { queryKey: () => ['corrections'] } } },
}))

const {
  applyCorrection,
  configureCorrections,
  effectiveOps,
  flushCorrections,
  redoCorrection,
  undoCorrection,
  useCorrections,
} = await import('./corrections')

const SET_F = { op: 'set_chord', segment_id: 'c0002', label: 'F:maj' } as const
const SET_DM = { op: 'set_chord', segment_id: 'c0002', label: 'D:min' } as const
const OTHER_F = { op: 'set_chord', segment_id: 'c0006', label: 'F:maj' } as const
const OTHER_DM = { op: 'set_chord', segment_id: 'c0006', label: 'D:min' } as const
const REOPEN = {
  op: 'report_wrong',
  entity_id: 'c0002',
  comment: 'undo:mark_correct',
} as const

describe('corrections outbox', () => {
  let db: ReturnType<typeof memoryOutbox>
  beforeEach(() => {
    db = memoryOutbox()
    configureCorrections({ db })
    useCorrections.setState({
      pending: [],
      undo: [],
      redo: [],
      rejected: 0,
      offline: false,
      hydrated: true,
    })
    applyCorrections.mockReset()
  })

  it('applies at once, sends idempotent batches and clears what the API took', async () => {
    applyCorrections.mockResolvedValue({ applied: [], rejected: [] })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    expect(useCorrections.getState().pending).toHaveLength(1)
    await flushCorrections()
    await flushCorrections()
    const [call] = applyCorrections.mock.calls
    expect(call?.[0]).toMatchObject({ id: 'art-1', ops: [{ op: SET_DM }] })
    expect(useCorrections.getState().pending).toEqual([])
    expect(db.rows.size).toBe(0)
  })

  it('keeps ops for the next try when the API is unreachable', async () => {
    vi.useFakeTimers()
    try {
      applyCorrections.mockRejectedValue(new TypeError('Failed to fetch'))
      applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
      await flushCorrections()
      expect(useCorrections.getState().pending).toHaveLength(1)
      expect(db.rows.size).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says edits wait on this device while the API is unreachable, until they get through', async () => {
    vi.useFakeTimers()
    try {
      applyCorrections.mockRejectedValue(new TypeError('Failed to fetch'))
      applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
      await flushCorrections()
      expect(useCorrections.getState().offline).toBe(true)
      // Still applied: the effective ops carry it.
      expect(effectiveOps([], useCorrections.getState().pending, 'art-1')).toEqual([SET_DM])
      applyCorrections.mockResolvedValue({ applied: [], rejected: [] })
      await flushCorrections()
      expect(useCorrections.getState().offline).toBe(false)
      expect(useCorrections.getState().pending).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('rolls back ops the API refuses and counts them for the notice', async () => {
    applyCorrections.mockRejectedValue({ code: 'invalid_input' })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    await flushCorrections()
    expect(useCorrections.getState().pending).toEqual([])
    expect(useCorrections.getState().rejected).toBe(1)
  })

  it('undoes a queued op by dropping it and a sent one with its inverse', async () => {
    applyCorrections.mockRejectedValue(new TypeError('offline'))
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    expect(undoCorrection()).toBe(true)
    expect(useCorrections.getState().pending).toEqual([])
    expect(redoCorrection()).toBe(true)
    expect(useCorrections.getState().pending.map((p) => p.op)).toEqual([SET_DM])

    applyCorrections.mockResolvedValue({ applied: [], rejected: [] })
    await flushCorrections()
    expect(undoCorrection()).toBe(true)
    expect(useCorrections.getState().pending.map((p) => p.op)).toEqual([SET_F])
  })

  it('takes a group back, and puts it back, in one step', () => {
    applyCorrection('art-1', { op: SET_F, inverse: SET_DM })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F }, 'both')
    applyCorrection('art-1', { op: OTHER_DM, inverse: OTHER_F }, 'both')
    const ops = () => useCorrections.getState().pending.map((p) => p.op)
    expect(undoCorrection()).toBe(true)
    expect(ops()).toEqual([SET_F])
    expect(redoCorrection()).toBe(true)
    expect(ops()).toEqual([SET_F, SET_DM, OTHER_DM])
  })

  it('sends what makes a spot unsure again after the inverse, once the edit is on the server', async () => {
    applyCorrections.mockResolvedValue({ applied: [], rejected: [] })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F, inverseThen: REOPEN })
    await flushCorrections()
    expect(undoCorrection()).toBe(true)
    expect(useCorrections.getState().pending.map((p) => p.op)).toEqual([SET_F, REOPEN])
  })

  it('does not drop an edit that is being sent: the server may have it, so its inverse follows', async () => {
    let answer: (value: unknown) => void = () => undefined
    applyCorrections.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    applyCorrections.mockResolvedValue({ applied: [], rejected: [] })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    await vi.waitFor(() => expect(applyCorrections).toHaveBeenCalledTimes(1))
    expect(undoCorrection()).toBe(true)
    expect(useCorrections.getState().pending.map((p) => p.op)).toEqual([SET_DM, SET_F])
    answer({ applied: [], rejected: [] })
    await flushCorrections()
    expect(applyCorrections.mock.calls.at(-1)?.[0]).toMatchObject({ ops: [{ op: SET_F }] })
  })

  it('leaves nothing to undo of an edit the API refused', async () => {
    applyCorrections.mockRejectedValue({ code: 'invalid_input' })
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    await flushCorrections()
    expect(undoCorrection()).toBe(false)
  })

  it('takes back only the edits the API named, and keeps the rest of their batch', async () => {
    applyCorrections.mockImplementation(async ({ ops }: { ops: { client_op_id: string }[] }) => ({
      applied: [],
      rejected: [{ client_op_id: ops[0]?.client_op_id, code: 'invalid_op' }],
    }))
    applyCorrection('art-1', { op: SET_DM, inverse: SET_F })
    applyCorrection('art-1', { op: OTHER_DM, inverse: OTHER_F })
    await flushCorrections()
    const { pending, rejected, undo } = useCorrections.getState()
    expect(pending).toEqual([])
    expect(rejected).toBe(1)
    expect(undo.map((entry) => entry.op)).toEqual([OTHER_DM])
  })

  it('never puts a report on the undo stack', () => {
    applyCorrection('art-1', { op: { op: 'report_wrong', entity_id: 'n1' }, inverse: null })
    expect(undoCorrection()).toBe(false)
  })

  it('orders server ops before this device’s pending ones, without duplicates', () => {
    const pending = [
      { id: 'a', artefactId: 'art-1', op: SET_DM, at: 1 },
      { id: 'b', artefactId: 'art-1', op: SET_F, at: 2 },
      { id: 'c', artefactId: 'art-2', op: SET_F, at: 3 },
    ]
    expect(effectiveOps([{ client_op_id: 'a', op: SET_DM }], pending, 'art-1')).toEqual([
      SET_DM,
      SET_F,
    ])
    expect(effectiveOps([], pending, undefined)).toEqual([])
  })
})
