import { randomUUID } from 'node:crypto'
import { eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import {
  analyses,
  analyticsEvents,
  artefacts,
  auditLog,
  authSessions,
  createDb,
  createRepositories,
  DELETE_ACCOUNT_JOB,
  dataExports,
  EXPORT_JOB,
  jobEvents,
  jobs,
  queue,
  rateLimits,
  revokeSessions,
  songs,
  stageRuns,
  subscriptions,
  users,
  youtubeRefs,
} from '../src/index.ts'
import {
  asRole,
  createUser,
  INSUFFICIENT_PRIVILEGE,
  pgErrorCode,
  seedUserGraph,
  testDb,
} from './helpers.ts'

const { lifecycle } = queue
const db = testDb(3)
const repos = createRepositories(db)

// Lifecycle code runs as maintenance; the URL's options switch the session's role like a login.
const maintenanceUrl = new URL(inject('databaseUrl'))
maintenanceUrl.searchParams.set('options', '-c role=maintenance')
const maintenance = createDb({ url: maintenanceUrl.toString(), max: 2 })

afterAll(async () => {
  await maintenance.$client.end()
  await db.$client.end()
})

const DAY = 86_400_000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY)

async function songWithStems(
  userId: string,
  { lastOpened, stemsMade, key }: { lastOpened: Date | null; stemsMade: Date; key?: string },
) {
  const [song] = await db
    .insert(songs)
    .values({
      userId,
      title: 'Song',
      sourceKind: 'upload',
      instrument: 'guitar',
      lastOpenedAt: lastOpened,
      createdAt: daysAgo(400),
      status: 'ready',
    })
    .returning()
  if (!song) throw new Error('seed failed')
  const [analysis] = await db
    .insert(analyses)
    .values({
      userId,
      songId: song.id,
      version: 1,
      pipelineVersion: 'test',
      configProfile: 'production',
      requestedInstrument: 'guitar',
      analysisType: 'full',
      status: 'done',
      idempotencyKey: randomUUID(),
    })
    .returning()
  if (!analysis) throw new Error('seed failed')
  const [stems] = await db
    .insert(artefacts)
    .values({
      userId,
      analysisId: analysis.id,
      kind: 'stems',
      version: 1,
      objectKey: key ?? `u/${userId}/a/${analysis.id}/v1/stems.json`,
      bytes: 10,
      sha256: 'e'.repeat(64),
      modelRefs: [],
      createdAt: stemsMade,
    })
    .returning()
  if (!stems) throw new Error('seed failed')
  return { song, analysis, stems }
}

describe('scheduled runs', () => {
  it('claims a run once per due time, across callers', async () => {
    const name = `test-${randomUUID()}`
    // Due times far on either side of now(), so no gap between this clock and Postgres's matters.
    const due = new Date('2000-01-01T00:00:00Z')
    const next = new Date('2100-01-01T00:00:00Z')
    const claims = await Promise.all(
      Array.from({ length: 5 }, () => lifecycle.claimScheduledRun(maintenance, name, due)),
    )
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect(await lifecycle.claimScheduledRun(maintenance, name, due)).toBe(false)
    await lifecycle.finishScheduledRun(maintenance, name, { status: 'done', result: { n: 1 } })
    // The next due time is after the last start: claimable again.
    expect(await lifecycle.claimScheduledRun(maintenance, name, next)).toBe(true)
    // Postgres's clock is behind this due time: the run still can't be claimed twice.
    expect(await lifecycle.claimScheduledRun(maintenance, name, next)).toBe(false)
    const [row] = (await lifecycle.scheduledRuns(maintenance)).filter((r) => r.name === name)
    expect(row).toMatchObject({ lastStatus: 'done', lastResult: { n: 1 } })
  })
})

describe('stems sweeper', () => {
  let user: string
  let stale: Awaited<ReturnType<typeof songWithStems>>
  let neverOpened: Awaited<ReturnType<typeof songWithStems>>
  let recent: Awaited<ReturnType<typeof songWithStems>>
  let recreated: Awaited<ReturnType<typeof songWithStems>>
  let example: Awaited<ReturnType<typeof songWithStems>>

  beforeAll(async () => {
    user = await createUser(db)
    stale = await songWithStems(user, { lastOpened: daysAgo(200), stemsMade: daysAgo(300) })
    neverOpened = await songWithStems(user, { lastOpened: null, stemsMade: daysAgo(300) })
    recent = await songWithStems(user, { lastOpened: daysAgo(10), stemsMade: daysAgo(300) })
    // Re-created yesterday on a song nobody opened for 200 days.
    recreated = await songWithStems(user, { lastOpened: daysAgo(200), stemsMade: daysAgo(1) })
    example = await songWithStems(user, {
      lastOpened: daysAgo(200),
      stemsMade: daysAgo(300),
      key: 'assets/examples/riff/20261022T090536Z/stems.json',
    })
  })

  it('selects only stems inactive for the window, never shared example files', async () => {
    const candidates = await lifecycle.stemsToSweep(maintenance, {
      inactiveBefore: daysAgo(180),
      now: new Date(),
      limit: 1000,
    })
    const mine = candidates.filter((c) => c.userId === user).map((c) => c.artefactId)
    expect(mine.sort()).toEqual([stale.stems.id, neverOpened.stems.id].sort())
    expect(mine).not.toContain(recent.stems.id)
    expect(mine).not.toContain(recreated.stems.id)
    expect(mine).not.toContain(example.stems.id)
  })

  it('marks a sweep once, audits it and stops selecting it', async () => {
    const candidate = (
      await lifecycle.stemsToSweep(maintenance, {
        inactiveBefore: daysAgo(180),
        now: new Date(),
        limit: 1000,
      })
    ).find((c) => c.artefactId === stale.stems.id)
    if (!candidate) throw new Error('missing candidate')
    expect(
      await lifecycle.markStemsPurged(maintenance, candidate, { objects: 2, bytes: 2048 }),
    ).toBe(true)
    expect(await lifecycle.markStemsPurged(maintenance, candidate, { objects: 0, bytes: 0 })).toBe(
      false,
    )
    const after = await lifecycle.stemsToSweep(maintenance, {
      inactiveBefore: daysAgo(180),
      now: new Date(),
      limit: 1000,
    })
    expect(after.map((c) => c.artefactId)).not.toContain(stale.stems.id)
    const [row] = await db.select().from(artefacts).where(eq(artefacts.id, stale.stems.id))
    expect(row?.purgedAt).toBeInstanceOf(Date)
    const entries = await db
      .select()
      .from(auditLog)
      .where(sql`${auditLog.subject} ->> 'artefact_id' = ${stale.stems.id}`)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ actor: 'lifecycle', action: 'stems.swept' })
    // The library now reports the song's stems as expired.
    const page = await repos.songs.library(user, { limit: 50 })
    expect(page.find((e) => e.song.id === stale.song.id)?.stems).toBe('expired')
  })

  it('keeps the stems of an account on Ultra, until its period has ended', async () => {
    const now = new Date()
    const swept = async (userId: string) =>
      (
        await lifecycle.stemsToSweep(maintenance, {
          inactiveBefore: daysAgo(180),
          now,
          limit: 1000,
        })
      )
        .filter((c) => c.userId === userId)
        .map((c) => c.artefactId)
    const subscribe = async (plan: 'paid_yearly' | 'ultra_monthly', currentPeriodEnd: Date) => {
      const userId = await createUser(db)
      const { stems } = await songWithStems(userId, {
        lastOpened: daysAgo(200),
        stemsMade: daysAgo(300),
      })
      await db
        .insert(subscriptions)
        .values({ userId, provider: 'mock', plan, status: 'active', currentPeriodEnd })
      return { userId, stems }
    }
    const ultra = await subscribe('ultra_monthly', daysAgo(-10))
    const lapsed = await subscribe('ultra_monthly', daysAgo(1))
    const plus = await subscribe('paid_yearly', daysAgo(-10))
    expect(await swept(ultra.userId)).toEqual([])
    expect(await swept(lapsed.userId)).toEqual([lapsed.stems.id])
    expect(await swept(plus.userId)).toEqual([plus.stems.id])
  })
})

describe('superseded stems sweeper', () => {
  type Status = (typeof analyses.$inferSelect)['status']

  // An analysis of the song made `made` days ago that ended `ended` days ago (null: not yet),
  // with a stems artefact.
  async function analysisWithStems(
    userId: string,
    songId: string,
    {
      status,
      made,
      ended,
      key,
    }: { status: Status; made: number; ended: number | null; key?: string },
  ) {
    const [analysis] = await db
      .insert(analyses)
      .values({
        userId,
        songId,
        version: 1,
        pipelineVersion: 'test',
        configProfile: 'production',
        requestedInstrument: null,
        analysisType: 'full',
        status,
        idempotencyKey: randomUUID(),
        createdAt: daysAgo(made),
        finishedAt: ended === null ? null : daysAgo(ended),
      })
      .returning()
    if (!analysis) throw new Error('seed failed')
    const [stems] = await db
      .insert(artefacts)
      .values({
        userId,
        analysisId: analysis.id,
        kind: 'stems',
        version: 1,
        objectKey: key ?? `u/${userId}/a/${analysis.id}/v1/stems.json`,
        bytes: 10,
        sha256: 'e'.repeat(64),
        modelRefs: [],
        createdAt: daysAgo(made),
      })
      .returning()
    if (!stems) throw new Error('seed failed')
    return stems.id
  }

  async function song(userId: string) {
    const [row] = await db
      .insert(songs)
      .values({
        userId,
        title: 'Song',
        sourceKind: 'upload',
        instrument: 'guitar',
        lastOpenedAt: new Date(),
        status: 'ready',
      })
      .returning()
    if (!row) throw new Error('seed failed')
    return row.id
  }

  const candidates = async (user: string) =>
    (
      await lifecycle.supersededStemsToSweep(maintenance, {
        supersededBefore: daysAgo(14),
        limit: 1000,
      })
    )
      .filter((c) => c.userId === user)
      .map((c) => c.artefactId)
      .sort()

  it('selects stems of ended analyses a newer finished one replaced before the window', async () => {
    const user = await createUser(db)
    // Analysed again: done, then a newer done run 20 days ago, then a newer partial one 2 days ago.
    const a = await song(user)
    const first = await analysisWithStems(user, a, { status: 'done', made: 60, ended: 59 })
    await analysisWithStems(user, a, { status: 'done', made: 21, ended: 20 })
    await analysisWithStems(user, a, { status: 'partial', made: 3, ended: 2 })
    // A failed run replaced by a finished one is swept as well.
    const b = await song(user)
    const failed = await analysisWithStems(user, b, { status: 'failed', made: 60, ended: 59 })
    await analysisWithStems(user, b, { status: 'done', made: 40, ended: 39 })
    // The second run was replaced only 2 days ago; the partial one is what the song shows.
    expect(await candidates(user)).toEqual([first, failed].sort())
  })

  it('keeps the stems the song still serves', async () => {
    const user = await createUser(db)
    // The newer run failed or is still running: the older finished one is still served.
    const a = await song(user)
    await analysisWithStems(user, a, { status: 'done', made: 60, ended: 59 })
    await analysisWithStems(user, a, { status: 'failed', made: 40, ended: 39 })
    await analysisWithStems(user, a, { status: 'running', made: 30, ended: null })
    // An analysis that has not ended is never swept, even with a newer finished one.
    const b = await song(user)
    await analysisWithStems(user, b, { status: 'running', made: 60, ended: null })
    await analysisWithStems(user, b, { status: 'done', made: 40, ended: 39 })
    // Shared example files, and another song's newer analysis, don't count.
    const c = await song(user)
    await analysisWithStems(user, c, {
      status: 'done',
      made: 60,
      ended: 59,
      key: 'assets/examples/riff/20261022T090536Z/stems.json',
    })
    await analysisWithStems(user, c, { status: 'done', made: 40, ended: 39 })
    const d = await song(user)
    await analysisWithStems(user, d, { status: 'done', made: 60, ended: 59 })
    expect(await candidates(user)).toEqual([])
  })
})

describe('retention', () => {
  it('prunes old events of ended analyses only, keeping stage.failed for the replay', async () => {
    const user = await createUser(db)
    const { analysis: ended } = await songWithStems(user, {
      lastOpened: null,
      stemsMade: new Date(),
    })
    const { analysis: running } = await songWithStems(user, {
      lastOpened: null,
      stemsMade: new Date(),
    })
    await db.update(analyses).set({ status: 'running' }).where(eq(analyses.id, running.id))
    const at = daysAgo(40)
    const event = (type: 'progress' | 'stage.failed') =>
      type === 'progress'
        ? ({ type, value: 0.5 } as const)
        : ({
            type,
            stage: 'chords',
            error_code: 'internal_error',
            fallback: 'chords_unavailable',
            at: at.toISOString(),
          } as const)
    await db.insert(jobEvents).values([
      { analysisId: ended.id, userId: user, event: event('progress'), at },
      { analysisId: ended.id, userId: user, event: event('progress'), at },
      { analysisId: ended.id, userId: user, event: event('stage.failed'), at },
      { analysisId: ended.id, userId: user, event: event('progress'), at: daysAgo(1) },
      { analysisId: running.id, userId: user, event: event('progress'), at },
    ])
    expect(await lifecycle.pruneJobEvents(maintenance, { before: daysAgo(30), batch: 1 })).toBe(2)
    const left = await db
      .select({
        analysisId: jobEvents.analysisId,
        type: sql<string>`${jobEvents.event} ->> 'type'`,
      })
      .from(jobEvents)
      .where(eq(jobEvents.userId, user))
    expect(left.filter((e) => e.analysisId === ended.id).map((e) => e.type)).toEqual([
      'stage.failed',
      'progress',
    ])
    expect(left.filter((e) => e.analysisId === running.id)).toHaveLength(1)
    // The SSE replay of the ended analysis still has its failure.
    const replay = await repos.analyses.events(user, ended.id, 0, 100)
    expect(replay?.rows.map((r) => r.event.type)).toEqual(['stage.failed', 'progress'])
    expect(await lifecycle.pruneJobEvents(maintenance, { before: daysAgo(30) })).toBe(0)
  })

  it('prunes old ended account jobs nothing depends on, never analysis jobs', async () => {
    const user = await createUser(db)
    const { analysis } = await songWithStems(user, { lastOpened: null, stemsMade: new Date() })
    const job = (values: Partial<typeof jobs.$inferInsert>) => ({
      kind: 'delete_prefix',
      runner: 'node' as const,
      payload: { user_id: user },
      createdAt: daysAgo(100),
      ...values,
    })
    const inserted = await db
      .insert(jobs)
      .values([
        job({ status: 'done' }),
        job({ status: 'failed' }),
        job({ status: 'cancelled' }),
        job({ status: 'done', createdAt: daysAgo(10) }),
        job({ status: 'queued', runAfter: daysAgo(-1) }),
        job({ kind: 'url_import', runner: 'python', analysisId: analysis.id, status: 'done' }),
        job({ status: 'done' }),
      ])
      .returning({ id: jobs.id })
    const ids = inserted.map((r) => r.id)
    const referenced = ids[6] as number
    // A (recent) job that lists the last old one as a dependency keeps it.
    const [dependant] = await db
      .insert(jobs)
      .values(job({ status: 'done', createdAt: new Date(), softDependsOn: [referenced] }))
      .returning({ id: jobs.id })
    if (!dependant) throw new Error('seed failed')
    expect(await lifecycle.pruneAccountJobs(maintenance, { before: daysAgo(90), batch: 1 })).toBe(3)
    const left = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(inArray(jobs.id, [...ids, dependant.id]))
      .orderBy(jobs.id)
    expect(left.map((r) => r.id)).toEqual([ids[3], ids[4], ids[5], referenced, dependant.id])
    expect(await lifecycle.pruneAccountJobs(maintenance, { before: daysAgo(90) })).toBe(0)
  })

  it('prunes expired rate-limit windows and product events past the window', async () => {
    const key = (name: string) => `test:${name}:${randomUUID()}`
    const [expired, live] = [key('expired'), key('live')]
    await db.insert(rateLimits).values([
      { key: expired, windowStart: daysAgo(2), count: 9 },
      { key: live, windowStart: new Date(), count: 1 },
    ])
    expect(await lifecycle.pruneRateLimits(maintenance, { before: daysAgo(1) })).toBe(1)
    const keys = (await db.select({ key: rateLimits.key }).from(rateLimits)).map((r) => r.key)
    expect(keys).toContain(live)
    expect(keys).not.toContain(expired)

    // Other files share this database: dashboards.test.ts seeds a fixed week, which gets older than
    // the window as time passes.
    await lifecycle.pruneAnalyticsEvents(maintenance, { before: daysAgo(365) })
    const hash = `retention-${randomUUID()}`
    await db.insert(analyticsEvents).values([
      { userHash: hash, name: 'speed_changed', at: daysAgo(400) },
      { userHash: hash, name: 'speed_changed', at: daysAgo(370) },
      { userHash: hash, name: 'speed_changed', at: daysAgo(10) },
    ])
    expect(
      await lifecycle.pruneAnalyticsEvents(maintenance, { before: daysAgo(365), batch: 1 }),
    ).toBe(2)
    const events = await db.select().from(analyticsEvents).where(eq(analyticsEvents.userHash, hash))
    expect(events).toHaveLength(1)
    expect(await lifecycle.pruneRateLimits(maintenance, { before: daysAgo(1) })).toBe(0)
    expect(await lifecycle.pruneAnalyticsEvents(maintenance, { before: daysAgo(365) })).toBe(0)
  })
})

describe('raw uploads and YouTube data', () => {
  it('expires uploads past their date once', async () => {
    const user = await createUser(db)
    await seedUserGraph(db, user)
    await db.execute(
      sql`update uploads set expires_at = now() - interval '1 day' where user_id = ${user}`,
    )
    const due = (
      await lifecycle.uploadsToExpire(maintenance, { now: new Date(), limit: 100 })
    ).filter((u) => u.userId === user)
    expect(due).toHaveLength(1)
    const upload = due[0] as (typeof due)[number]
    expect(await lifecycle.markUploadExpired(maintenance, upload)).toBe(true)
    expect(await lifecycle.markUploadExpired(maintenance, upload)).toBe(false)
    expect(
      (await lifecycle.uploadsToExpire(maintenance, { now: new Date(), limit: 100 })).some(
        (u) => u.userId === user,
      ),
    ).toBe(false)
  })

  it('nulls fetched titles older than the window only', async () => {
    const user = await createUser(db)
    await seedUserGraph(db, user)
    const [ref] = await db.select().from(youtubeRefs).where(eq(youtubeRefs.userId, user))
    if (!ref) throw new Error('seed failed')
    await db
      .update(youtubeRefs)
      .set({ fetchedTitle: 'Some title', apiDataRefreshedAt: daysAgo(31) })
      .where(eq(youtubeRefs.songId, ref.songId))
    expect(await lifecycle.nullStaleYoutubeTitles(maintenance, daysAgo(30))).toBeGreaterThanOrEqual(
      1,
    )
    const [after] = await db.select().from(youtubeRefs).where(eq(youtubeRefs.songId, ref.songId))
    expect(after?.fetchedTitle).toBeNull()
    expect(await lifecycle.nullStaleYoutubeTitles(maintenance, daysAgo(30))).toBe(0)
  })
})

describe('privacy requests', () => {
  it('records one pending export at a time and enqueues its job', async () => {
    const user = await createUser(db)
    const key = (id: string) => `u/${user}/exports/${id}.json`
    const [first, second] = await Promise.all([
      repos.privacy.requestExport(user, key),
      repos.privacy.requestExport(user, key),
    ])
    expect(second?.id).toBe(first?.id)
    expect(first).toMatchObject({ status: 'pending', objectKey: key(first?.id ?? '') })
    const queued = await db.select().from(jobs).where(eq(jobs.kind, EXPORT_JOB))
    expect(queued.filter((j) => (j.payload as { user_id?: string }).user_id === user)).toHaveLength(
      1,
    )
    expect((await repos.privacy.latestExport(user))?.id).toBe(first?.id)
  })

  it('marks an account for deletion once and enqueues its purge', async () => {
    const user = await createUser(db)
    const at = await repos.privacy.requestDeletion(user)
    expect(at).toBeInstanceOf(Date)
    expect((await repos.privacy.requestDeletion(user))?.getTime()).toBe(at?.getTime())
    const queued = await db.select().from(jobs).where(eq(jobs.kind, DELETE_ACCOUNT_JOB))
    expect(queued.filter((j) => (j.payload as { user_id?: string }).user_id === user)).toHaveLength(
      1,
    )
    const [row] = await db.select().from(users).where(eq(users.id, user))
    expect(row?.deletedAt).toBeInstanceOf(Date)
  })

  it('refuses account jobs for another user', async () => {
    const alice = await createUser(db)
    const bob = await createUser(db)
    const code = await pgErrorCode(
      db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${alice}, true)`)
        await tx.execute(sql`set local role app`)
        await queue.enqueue(tx, DELETE_ACCOUNT_JOB, 'node', { user_id: bob })
      }),
    )
    expect(code).toBe(INSUFFICIENT_PRIVILEGE)
  })
})

describe('account purge', () => {
  it('leaves no row of the user except the audit log', async () => {
    const user = await createUser(db)
    const other = await createUser(db)
    await seedUserGraph(db, user)
    await seedUserGraph(db, other)
    const hash = `hash-${user}`
    await db.insert(analyticsEvents).values({ userHash: hash, name: 'speed_changed' })
    await db
      .insert(rateLimits)
      .values({ key: `uploads:user:${user}`, windowStart: new Date(), count: 1 })
    await db.insert(authSessions).values({
      id: randomUUID(),
      userId: user,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + DAY),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    await repos.privacy.requestExport(user, (id) => `u/${user}/exports/${id}.json`)
    await repos.privacy.requestDeletion(user)
    const [job] = await db
      .select()
      .from(jobs)
      .where(sql`${jobs.kind} = ${DELETE_ACCOUNT_JOB} and ${jobs.payload} ->> 'user_id' = ${user}`)
    if (!job) throw new Error('no delete job')

    expect(await revokeSessions(db, user)).toBe(1)
    expect(await lifecycle.hasRunningJobs(maintenance, user)).toBe(false)
    const result = await lifecycle.purgeUserRows(maintenance, {
      userId: user,
      userHash: hash,
      jobId: job.id,
      objects: 7,
    })
    // The seeded event and the one above.
    expect(result).toEqual({ users: 1, events: 2 })
    await lifecycle.scrubJobPayload(maintenance, job.id)

    // Every column of every table that could hold the id, compared as text.
    const columns = await db.execute<{ table_name: string; column_name: string }>(sql`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public' and data_type in ('text', 'jsonb', 'ARRAY', 'USER-DEFINED')
        and table_name <> 'audit_log'`)
    const leftovers: string[] = []
    for (const { table_name, column_name } of columns.rows) {
      const found = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table_name)}
            where ${sql.identifier(column_name)}::text like ${`%${user}%`}`,
      )
      if ((found.rows[0]?.n ?? 0) > 0) leftovers.push(`${table_name}.${column_name}`)
    }
    expect(leftovers).toEqual([])
    expect(
      await db.select().from(analyticsEvents).where(eq(analyticsEvents.userHash, hash)),
    ).toEqual([])
    const audits = await db.select().from(auditLog).where(eq(auditLog.subjectUserId, user))
    expect(audits.map((a) => a.action)).toContain('account.deleted')
    // The other user is untouched.
    expect(await db.select().from(songs).where(eq(songs.userId, other))).toHaveLength(1)
    // A second purge (a retried job) finds nothing and still succeeds.
    expect(
      await lifecycle.purgeUserRows(maintenance, {
        userId: user,
        userHash: hash,
        jobId: job.id,
        objects: 0,
      }),
    ).toEqual({ users: 0, events: 0 })
  })

  it('sees running analysis jobs of the user', async () => {
    const user = await createUser(db)
    const { analysis } = await songWithStems(user, { lastOpened: null, stemsMade: new Date() })
    await db
      .insert(jobs)
      .values({ kind: 'separate', runner: 'python', analysisId: analysis.id, status: 'running' })
    expect(await lifecycle.hasRunningJobs(maintenance, user)).toBe(true)
  })
})

describe('data export rows', () => {
  it('reads everything of one user in one snapshot', async () => {
    const user = await createUser(db)
    await seedUserGraph(db, user)
    const rows = await lifecycle.exportRows(maintenance, user)
    expect(rows?.user.id).toBe(user)
    expect(rows?.songs).toHaveLength(1)
    expect(rows?.analyses).toHaveLength(1)
    expect(rows?.uploads).toHaveLength(1)
    expect(rows?.loops).toHaveLength(1)
    expect(rows?.corrections).toHaveLength(1)
    expect(rows?.sessions).toHaveLength(1)
    expect(rows?.attempts).toHaveLength(1)
    expect(rows?.subscription?.plan).toBe('paid_monthly')
    expect(await lifecycle.exportRows(maintenance, 'nobody')).toBeUndefined()
  })

  it('finishes an export once and expires it after its date', async () => {
    const user = await createUser(db)
    const row = await repos.privacy.requestExport(user, (id) => `u/${user}/exports/${id}.json`)
    await lifecycle.finishExport(maintenance, row, {
      status: 'ready',
      bytes: 123,
      expiresAt: new Date(Date.now() - 1000),
    })
    const due = (await lifecycle.exportsToExpire(maintenance, new Date())).map((r) => r.id)
    expect(due).toContain(row.id)
    await lifecycle.markExportExpired(maintenance, row.id)
    const [after] = await db.select().from(dataExports).where(eq(dataExports.id, row.id))
    expect(after).toMatchObject({ status: 'expired', bytes: 123 })
  })
})

describe('analysis telemetry', () => {
  it('records stage and done events under the user hash, as node_worker', async () => {
    const user = await createUser(db)
    const { analysis } = await songWithStems(user, { lastOpened: null, stemsMade: new Date() })
    const started = new Date(Date.now() - 5000)
    await db
      .update(analyses)
      .set({ finishedAt: new Date(), recommendedView: 'tab' })
      .where(eq(analyses.id, analysis.id))
    await db.insert(stageRuns).values([
      {
        analysisId: analysis.id,
        stage: 'beats',
        status: 'done',
        modelRefs: [
          {
            model_id: 'beat_this/final0',
            version: '1.1.0',
            weights_sha256: 'a'.repeat(64),
            provider: 'self_hosted',
            register_tier: 'green',
          },
        ],
        cacheKey: 'k1',
        startedAt: started,
        finishedAt: new Date(started.getTime() + 2000),
      },
      {
        analysisId: analysis.id,
        stage: 'chords',
        status: 'fallback',
        modelRefs: [],
        cacheKey: 'k2',
      },
    ])
    const n = await asRole(db, 'node_worker', (tx) =>
      queue.recordAnalysisTelemetry(tx, analysis.id, (id) => `h:${id.length}`),
    )
    expect(n).toBe(3)
    const rows = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.userHash, `h:${user.length}`))
    const done = rows.find((r) => r.name === 'analysis_done')
    expect(done?.props).toMatchObject({
      status: 'done',
      fallback_stages: ['chords'],
      recommended_view: 'tab',
    })
    const beats = rows.find(
      (r) =>
        r.name === 'analysis_stage_completed' && (r.props as { stage?: string }).stage === 'beats',
    )
    expect(beats?.props).toEqual({
      stage: 'beats',
      status: 'done',
      duration_ms: 2000,
      model_ref: 'beat_this/final0@1.1.0',
    })
  })
})
