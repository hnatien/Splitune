import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  analyses,
  artefacts,
  jobEvents,
  jobs,
  queue,
  stageRuns,
  workerHeartbeats,
} from '../src/index.ts'
import { asRole, createUser, seedUserGraph, testDb } from './helpers.ts'

const {
  claim,
  enqueue,
  finishStage,
  loadAnalysis,
  markStageStarted,
  recordStageFailure,
  requeueStale,
  settleFailedJobs,
  stageTimings,
} = queue
const db = testDb(4)

let alice: string
let analysisId: string

beforeAll(async () => {
  alice = await createUser(db)
  analysisId = (await seedUserGraph(db, alice)).analysis.id
})

beforeEach(async () => {
  await db.delete(jobs)
  await db.delete(jobEvents)
  await db.delete(stageRuns).where(eq(stageRuns.stage, 'finalize'))
  await db.update(analyses).set({ status: 'running', progress: 0, finishedAt: null })
})

afterAll(() => db.$client.end())

const eventsOf = async () =>
  (await db.select().from(jobEvents).where(eq(jobEvents.analysisId, analysisId))).map(
    (e) => e.event,
  )

async function claimedFinalize() {
  await enqueue(db, 'finalize', 'node', {}, { analysisId })
  const job = await asRole(db, 'node_worker', (tx) => claim(tx, 'node', 'mac:node'))
  if (!job) throw new Error('nothing claimed')
  const analysis = await asRole(db, 'node_worker', (tx) => loadAnalysis(tx, analysisId))
  if (!analysis) throw new Error('analysis missing')
  return { job, analysis }
}

async function waitForLockWaiters(count: number) {
  for (let i = 0; i < 500; i++) {
    const result = await db.execute(sql`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
    `)
    if ((result.rows[0] as { n: number }).n >= count) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`expected ${count} transactions waiting for a lock`)
}

const summary = (key: string) => ({
  kind: 'summary',
  key,
  sha256: 'd'.repeat(64),
  bytes: 42,
})

describe('stage bookkeeping as node_worker', () => {
  it('records artefacts, stage run, events and the analysis end state with complete', async () => {
    const { job, analysis } = await claimedFinalize()
    await asRole(db, 'node_worker', (tx) => markStageStarted(tx, job, analysis, 'finalize'))
    const key = `u/${alice}/a/${analysisId}/v1/summary.json`
    const ok = await asRole(db, 'node_worker', (tx) =>
      finishStage(tx, {
        job,
        workerId: 'mac:node',
        analysis,
        stage: 'finalize',
        status: 'done',
        written: [summary(key)],
        modelRefs: [],
        primaryKind: 'summary',
        metrics: { wall_s: 1.5, cache_hit: false, host: 'mac' },
        analysisDone: {
          status: 'partial',
          summaryKind: 'summary',
          recommendedView: 'chords_only',
          partViews: { piano: 'chords_only', guitar: 'tab' },
        },
      }),
    )
    expect(ok).toBe(true)
    const [row] = await db
      .select()
      .from(artefacts)
      .where(and(eq(artefacts.analysisId, analysisId), eq(artefacts.kind, 'summary')))
    expect(row).toMatchObject({ objectKey: key, bytes: 42, version: 1, userId: alice })
    const [run] = await db
      .select()
      .from(stageRuns)
      .where(and(eq(stageRuns.analysisId, analysisId), eq(stageRuns.stage, 'finalize')))
    expect(run?.status).toBe('done')
    expect(run?.finishedAt).not.toBeNull()
    expect(run?.metrics).toEqual({ wall_s: 1.5, cache_hit: false, host: 'mac' })
    const [done] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(done).toMatchObject({
      status: 'partial',
      progress: 1,
      recommendedView: 'chords_only',
      partViews: { piano: 'chords_only', guitar: 'tab' },
    })
    const [jobRow] = await db.select().from(jobs).where(eq(jobs.id, job.id))
    expect(jobRow?.status).toBe('done')
    const events = await eventsOf()
    expect(events.map((e) => e.type)).toEqual(['stage.started', 'stage.completed', 'analysis.done'])
    expect(events[1]).toMatchObject({ artefact: { id: row?.id, kind: 'summary', version: 1 } })
    expect(events[2]).toEqual({
      type: 'analysis.done',
      status: 'partial',
      summary_artefact_id: row?.id,
    })
  })

  it('starts two stages of one analysis at the same moment without a deadlock', async () => {
    const { job, analysis } = await claimedFinalize()
    await db.delete(stageRuns).where(eq(stageRuns.stage, 'chords'))
    await db.update(analyses).set({ status: 'queued' }).where(eq(analyses.id, analysisId))
    // A third transaction holds the analysis row until both starts wait on it, then lets them go
    // at once: the interleaving two workers otherwise hit by chance.
    let starts: Promise<unknown> = Promise.resolve()
    await db.transaction(async (blocker) => {
      await blocker.execute(sql`select 1 from analyses where id = ${analysisId} for no key update`)
      starts = Promise.all(
        (['finalize', 'chords'] as const).map((stage) =>
          asRole(db, 'node_worker', (tx) => markStageStarted(tx, job, analysis, stage)),
        ),
      )
      await waitForLockWaiters(2)
    })
    await starts
    const runs = await db.select().from(stageRuns).where(eq(stageRuns.analysisId, analysisId))
    expect(runs.filter((r) => r.status === 'running').map((r) => r.stage)).toEqual(
      expect.arrayContaining(['finalize', 'chords']),
    )
    const [row] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(row?.status).toBe('running')
    expect((await eventsOf()).map((e) => e.type)).toEqual(['stage.started', 'stage.started'])
  })

  it('rolls everything back when the lock was lost', async () => {
    const { job, analysis } = await claimedFinalize()
    await asRole(db, 'node_worker', (tx) => markStageStarted(tx, job, analysis, 'finalize'))
    await db.update(jobs).set({ status: 'queued', lockedBy: null }).where(eq(jobs.id, job.id))
    const ok = await asRole(db, 'node_worker', (tx) =>
      finishStage(tx, {
        job,
        workerId: 'mac:node',
        analysis,
        stage: 'finalize',
        status: 'done',
        written: [summary(`u/${alice}/a/${analysisId}/v1/summary.json`)],
        modelRefs: [],
        primaryKind: 'summary',
        analysisDone: { status: 'done', summaryKind: 'summary' },
      }),
    )
    expect(ok).toBe(false)
    const [row] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(row?.status).toBe('running')
    expect((await eventsOf()).map((e) => e.type)).toEqual(['stage.started'])
  })

  it('marks a retry pending and a permanent finalize failure as a failed analysis', async () => {
    const { job, analysis } = await claimedFinalize()
    await asRole(db, 'node_worker', (tx) => markStageStarted(tx, job, analysis, 'finalize'))
    const retry = await asRole(db, 'node_worker', (tx) =>
      recordStageFailure(tx, job, 'mac:node', analysis, 'finalize', 'internal_error', {
        retry: true,
      }),
    )
    expect(retry).toBe('queued')
    const [pending] = await db
      .select()
      .from(stageRuns)
      .where(and(eq(stageRuns.analysisId, analysisId), eq(stageRuns.stage, 'finalize')))
    expect(pending).toMatchObject({ status: 'pending', errorCode: 'internal_error' })

    await db.update(jobs).set({ runAfter: sql`now()` }).where(eq(jobs.id, job.id))
    const again = await asRole(db, 'node_worker', (tx) => claim(tx, 'node', 'mac:node'))
    if (!again) throw new Error('nothing claimed')
    const final = await asRole(db, 'node_worker', (tx) =>
      recordStageFailure(tx, again, 'mac:node', analysis, 'finalize', 'beats_missing', {
        retry: false,
      }),
    )
    expect(final).toBe('failed')
    const [row] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(row?.status).toBe('failed')
    expect((await eventsOf()).slice(-2)).toMatchObject([
      { type: 'stage.failed', stage: 'finalize', error_code: 'beats_missing' },
      { type: 'analysis.done', status: 'failed' },
    ])
  })

  // Audit R1: the sweep that fails such a job touches the jobs table only, so the song read
  // "analysing" for good.
  it('ends the analysis of a finalize job whose worker died on its last attempt', async () => {
    const { job, analysis } = await claimedFinalize()
    await asRole(db, 'node_worker', (tx) => markStageStarted(tx, job, analysis, 'finalize'))
    await db
      .update(jobs)
      .set({ attempts: 3, maxAttempts: 3, heartbeatAt: sql`now() - interval '10 minutes'` })
      .where(eq(jobs.id, job.id))
    await asRole(db, 'node_worker', (tx) => requeueStale(tx))
    expect(await asRole(db, 'node_worker', (tx) => settleFailedJobs(tx))).toEqual([job.id])
    const [run] = await db
      .select()
      .from(stageRuns)
      .where(and(eq(stageRuns.analysisId, analysisId), eq(stageRuns.stage, 'finalize')))
    expect(run?.status).toBe('failed')
    const [row] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(row?.status).toBe('failed')
    const ended = (await eventsOf()).filter((e) => e.type !== 'stage.started')
    expect(ended.map((e) => e.type)).toEqual(['stage.failed', 'analysis.done'])
    // A second sweep, or another worker's, finds nothing left to say.
    expect(await asRole(db, 'node_worker', (tx) => settleFailedJobs(tx))).toEqual([])
  })

  it('reports a dead Python stage without ending the analysis finalize can still finish', async () => {
    await db.delete(stageRuns).where(eq(stageRuns.stage, 'chords'))
    const job = await enqueue(db, 'chords', 'python', {}, { analysisId })
    await db.update(jobs).set({ status: 'failed', errorCode: 'stale' }).where(eq(jobs.id, job.id))
    expect(await asRole(db, 'node_worker', (tx) => settleFailedJobs(tx))).toEqual([job.id])
    expect(await eventsOf()).toMatchObject([
      { type: 'stage.failed', stage: 'chords', error_code: 'stale' },
    ])
    const [row] = await db.select().from(analyses).where(eq(analyses.id, analysisId))
    expect(row?.status).toBe('running')
    await db.delete(stageRuns).where(eq(stageRuns.stage, 'chords'))
  })

  it('times a stage per minute of song, from runs that did the work', async () => {
    const others = [await createUser(db), await createUser(db), await createUser(db)]
    const metrics = [
      { wall_s: 30, audio_s: 180, cache_hit: false },
      { wall_s: 20, audio_s: 60, cache_hit: false },
      { wall_s: 0.1, audio_s: 180, cache_hit: true },
    ]
    for (const [i, user] of others.entries()) {
      const id = (await seedUserGraph(db, user)).analysis.id
      await db.insert(stageRuns).values({
        analysisId: id,
        stage: 'finalize',
        status: 'done',
        modelRefs: [],
        cacheKey: '',
        metrics: metrics[i],
        startedAt: sql`now() - interval '10 seconds'`,
        finishedAt: sql`now()`,
      })
    }
    const timing = (await stageTimings(db)).find((t) => t.stage === 'finalize')
    expect(timing?.runs).toBe(3)
    expect(timing?.secondsPerMinute).toBeCloseTo(15) // the median of 10 and 20
  })

  it('upserts the worker heartbeat row', async () => {
    const worker = { workerId: 'node-test', runner: 'node' as const, hostname: 'mac', version: '1' }
    await asRole(db, 'node_worker', (tx) => queue.writeWorkerHeartbeat(tx, worker, { first: true }))
    await asRole(db, 'node_worker', (tx) =>
      queue.writeWorkerHeartbeat(tx, { ...worker, version: '2' }, { first: false }),
    )
    const rows = await db
      .select()
      .from(workerHeartbeats)
      .where(eq(workerHeartbeats.workerId, 'node-test'))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ runner: 'node', version: '2' })
  })
})

describe('job_events ids', () => {
  const insert = (
    client: { query: (text: string, values: unknown[]) => Promise<unknown> },
    id: string,
    userId = alice,
  ) =>
    client.query(
      `insert into job_events (analysis_id, user_id, event)
       values ($1, $2, '{"type":"progress","value":0.5}') returning id`,
      [id, userId],
    ) as Promise<{ rows: { id: string }[] }>

  // Readers page through an analysis' events by id: an event committed after a higher id was
  // already visible would be skipped (migration 0007).
  it('follow commit order within an analysis, and only block that analysis', async () => {
    const bob = await createUser(db)
    const other = (await seedUserGraph(db, bob)).analysis.id
    const first = await db.$client.connect()
    const second = await db.$client.connect()
    try {
      await first.query('begin')
      const early = await insert(first, analysisId)
      await second.query('begin')
      const late = insert(second, analysisId)
      const elsewhere = await insert(db.$client, other, bob)
      expect(Number(elsewhere.rows[0]?.id)).toBeGreaterThan(Number(early.rows[0]?.id))
      const state = await Promise.race([
        late.then(() => 'inserted'),
        waitForLockWaiters(1).then(() => 'waiting'),
      ])
      expect(state).toBe('waiting')
      await first.query('commit')
      const lateId = Number((await late).rows[0]?.id)
      await second.query('commit')
      expect(lateId).toBeGreaterThan(Number(elsewhere.rows[0]?.id))
    } finally {
      first.release()
      second.release()
    }
  })
})
