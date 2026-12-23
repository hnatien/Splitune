import { execFile, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { type AddressInfo, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DataExport } from '@splitune/contracts'
import { createDb, createRepositories, type Database, queue } from '@splitune/db'
import {
  artefactKey,
  createStorage,
  exportKey,
  stemKey,
  storageConfigFromEnv,
  userPrefix,
} from '@splitune/storage'
import { Ajv2020 } from 'ajv/dist/2020.js'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { z } from 'zod'
import { backupDatabase, pgDumpTarget } from '../src/backup.ts'
import type { LifecycleConfig } from '../src/config.ts'
import { renderDigest, runDigest } from '../src/digest.ts'
import {
  expireExports,
  lifecycleJobs,
  pruneRetention,
  sweepStems,
  sweepSupersededStems,
} from '../src/lifecycle.ts'
import { createLogger } from '../src/log.ts'
import { LifecycleError, lastDueAt, Scheduler } from '../src/scheduler.ts'
import { loadViews } from '../src/views.ts'
import { NodeWorker } from '../src/worker.ts'

const run = promisify(execFile)
// The PostgreSQL client tools are a prerequisite of one test only; CI installs them.
const hasPgClient = ['pg_dump', 'pg_restore'].every(
  (bin) => spawnSync(bin, ['--version']).status === 0,
)
const ownerUrl = inject('databaseUrl')
const roleUrl = (role: string, password: string | undefined) => {
  const url = new URL(ownerUrl)
  url.username = role
  url.password = password ?? ''
  return url.toString()
}
const { DB_NODE_WORKER_PASSWORD, DB_MAINTENANCE_PASSWORD } = process.env
const maintenanceUrl = roleUrl('maintenance', DB_MAINTENANCE_PASSWORD)

const owner = new pg.Client({ connectionString: ownerUrl })
const ownerDb: Database = createDb({ url: ownerUrl, max: 2 })
const workerDb: Database = createDb({
  url: roleUrl('node_worker', DB_NODE_WORKER_PASSWORD),
  max: 2,
})
const maintenance: Database = createDb({ url: maintenanceUrl, max: 2 })
const storage = createStorage(storageConfigFromEnv())
const repos = createRepositories(ownerDb)
const logs: string[] = []
const log = createLogger((line) => logs.push(line))
const DAY = 86_400_000
const hashUser = (id: string) => `lc-hash-${id}`

const config: LifecycleConfig = {
  maintenanceUrl,
  stemsInactiveDays: 180,
  stemsSupersededDays: 14,
  jobEventsDays: 30,
  accountJobsDays: 90,
  analyticsEventsDays: 365,
  expireRawUploads: false,
  nightlyAt: { hour: 3, minute: 30 },
  exportTtlS: 86_400,
  digest: { at: { hour: 8, minute: 0 }, cacheDir: join(tmpdir(), 'splitune-no-such-cache') },
}
const services = { maintenance, storage, log, config }
const users: string[] = []

async function newUser() {
  const id = `lc${randomUUID().slice(0, 8)}`
  users.push(id)
  await owner.query('insert into users (id, email) values ($1, $2)', [
    id,
    `${id}@test.splitune.localhost`,
  ])
  return id
}

// A song with a finished analysis whose stems artefact (stems.json + two stem files) is stored.
async function songWithStems(userId: string, lastOpened: Date | null) {
  const song = await repos.songs.create(userId, {
    title: 'Song',
    sourceKind: 'upload',
    instrument: 'guitar',
  })
  await owner.query(
    `update songs set last_opened_at = $2, created_at = now() - interval '400 days' where id = $1`,
    [song.id, lastOpened],
  )
  return { songId: song.id, ...(await analysisWithStems(userId, song.id)) }
}

// An analysis of the song whose stems artefact (stems.json + two stem files) is stored.
async function analysisWithStems(userId: string, songId: string) {
  const created = await repos.analyses.create(
    userId,
    songId,
    {
      pipelineVersion: 'test',
      configProfile: 'personal',
      requestedInstrument: 'guitar',
      analysisType: 'full',
      idempotencyKey: randomUUID(),
    },
    () => ({ jobs: [] }),
  )
  if (!created) throw new Error('seed failed')
  const analysisId = created.analysis.id
  const json = artefactKey(userId, analysisId, 1, 'stems.json')
  const files = [
    stemKey(userId, analysisId, 1, 'guitar', 'm4a'),
    stemKey(userId, analysisId, 1, 'minus_guitar', 'm4a'),
  ]
  await storage.putBytes(json, '{}', 'application/json')
  for (const file of files) await storage.putBytes(file, new Uint8Array(4096), 'audio/mp4')
  await owner.query(
    `insert into artefacts (user_id, analysis_id, kind, version, object_key, bytes, sha256, model_refs, created_at)
     values ($1, $2, 'stems', 1, $3, 2, $4, '[]', now() - interval '300 days')`,
    [userId, analysisId, json, 'e'.repeat(64)],
  )
  return { analysisId, json, files }
}

beforeAll(async () => {
  await owner.connect()
})

afterAll(async () => {
  for (const id of users) await storage.deletePrefix(userPrefix(id))
  storage.client.destroy()
  await owner.end()
  await Promise.all([ownerDb.$client.end(), workerDb.$client.end(), maintenance.$client.end()])
})

describe('scheduler', () => {
  it('computes the last due time per cadence', () => {
    const now = new Date(2026, 9, 22, 2, 10, 0) // 02:10 local
    expect(lastDueAt({ every: 'day', at: { hour: 3, minute: 30 } }, now)).toEqual(
      new Date(2026, 9, 21, 3, 30, 0),
    )
    expect(lastDueAt({ every: 'day', at: { hour: 1, minute: 0 } }, now)).toEqual(
      new Date(2026, 9, 22, 1, 0, 0),
    )
    const hourly = lastDueAt({ every: 'hour' }, new Date('2026-10-22T10:59:59Z'))
    expect(hourly.toISOString()).toBe('2026-10-22T10:00:00.000Z')
  })

  it('runs a job once per due time across workers and records failures by code', async () => {
    let runs = 0
    const name = `test-${randomUUID()}`
    const jobs = [
      { name, cadence: { every: 'hour' as const }, run: async () => ({ n: ++runs }) },
      {
        name: `${name}-failing`,
        cadence: { every: 'hour' as const },
        run: async () => {
          throw new LifecycleError('pg_dump_failed')
        },
      },
    ]
    const a = new Scheduler(maintenance, jobs, log)
    const b = new Scheduler(maintenance, jobs, log)
    const now = new Date()
    const [ranA, ranB] = await Promise.all([a.runDue(now), b.runDue(now)])
    expect([...ranA, ...ranB].filter((n) => n === name)).toHaveLength(1)
    expect(runs).toBe(1)
    expect(await a.runDue(now)).toEqual([])
    const rows = await queue.lifecycle.scheduledRuns(maintenance)
    expect(rows.find((r) => r.name === name)).toMatchObject({
      lastStatus: 'done',
      lastResult: { n: 1 },
    })
    expect(rows.find((r) => r.name === `${name}-failing`)).toMatchObject({
      lastStatus: 'failed',
      lastErrorCode: 'pg_dump_failed',
    })
  })
})

describe('sweep-stems', () => {
  it('deletes the stem files of inactive songs only, keeps stems.json, and is idempotent', async () => {
    const userId = await newUser()
    const stale = await songWithStems(userId, new Date(Date.now() - 200 * DAY))
    const active = await songWithStems(userId, new Date(Date.now() - 2 * DAY))

    const first = await sweepStems(services)
    expect(first.stems_swept).toBeGreaterThanOrEqual(1)
    expect(await storage.exists(stale.json)).toBe(true)
    for (const file of stale.files) expect(await storage.exists(file)).toBe(false)
    for (const file of [active.json, ...active.files]) expect(await storage.exists(file)).toBe(true)
    const { rows } = await owner.query(
      'select analysis_id, purged_at from artefacts where analysis_id = any($1)',
      [[stale.analysisId, active.analysisId]],
    )
    const purged = Object.fromEntries(rows.map((r) => [r.analysis_id, r.purged_at !== null]))
    expect(purged).toEqual({ [stale.analysisId]: true, [active.analysisId]: false })

    const second = await sweepStems(services)
    expect(second).toEqual({ stems_swept: 0, objects_deleted: 0, bytes_freed: 0 })
    const { rows: audit } = await owner.query(
      `select count(*)::int as n from audit_log where action = 'stems.swept' and subject->>'analysis_id' = $1`,
      [stale.analysisId],
    )
    expect(audit[0]).toEqual({ n: 1 })
  })
})

describe('sweep-superseded-stems', () => {
  it('deletes the stem files of analyses a newer finished one replaced, keeps the served ones', async () => {
    const userId = await newUser()
    // Opened today and analysed again: the first analysis was replaced 20 days ago.
    const { songId, ...replaced } = await songWithStems(userId, new Date())
    const served = await analysisWithStems(userId, songId)
    // Analysed again 2 days ago: still within the window.
    const recent = await songWithStems(userId, new Date())
    const recentServed = await analysisWithStems(userId, recent.songId)
    const finish = (analysisId: string, made: number, ended: number) =>
      owner.query(
        `update analyses set status = 'done', created_at = now() - make_interval(days => $2),
           finished_at = now() - make_interval(days => $3) where id = $1`,
        [analysisId, made, ended],
      )
    await finish(replaced.analysisId, 60, 59)
    await finish(served.analysisId, 21, 20)
    await finish(recent.analysisId, 60, 59)
    await finish(recentServed.analysisId, 3, 2)

    const first = await sweepSupersededStems(services)
    expect(first).toMatchObject({ stems_swept: 1, objects_deleted: 2, bytes_freed: 8192 })
    expect(await storage.exists(replaced.json)).toBe(true)
    for (const file of replaced.files) expect(await storage.exists(file)).toBe(false)
    for (const kept of [served, recent, recentServed]) {
      for (const file of [kept.json, ...kept.files]) expect(await storage.exists(file)).toBe(true)
    }
    expect(await sweepSupersededStems(services)).toEqual({
      stems_swept: 0,
      objects_deleted: 0,
      bytes_freed: 0,
    })
  })
})

describe('prune-retention', () => {
  it('deletes rows past their windows once and audits the counts', async () => {
    const hash = hashUser(randomUUID())
    await owner.query(
      `insert into analytics_events (user_hash, name, at) values
         ($1, 'speed_changed', now() - interval '400 days'), ($1, 'speed_changed', now())`,
      [hash],
    )
    const key = `test:retention:${randomUUID()}`
    await owner.query(
      `insert into rate_limits (key, window_start, count) values ($1, now() - interval '2 days', 3)`,
      [key],
    )
    const first = await pruneRetention(services)
    expect(first.analytics_events_deleted).toBeGreaterThanOrEqual(1)
    expect(first.rate_limits_deleted).toBeGreaterThanOrEqual(1)
    const { rows: events } = await owner.query(
      'select count(*)::int as n from analytics_events where user_hash = $1',
      [hash],
    )
    expect(events[0]).toEqual({ n: 1 })
    const { rows: limits } = await owner.query('select key from rate_limits where key = $1', [key])
    expect(limits).toEqual([])
    const { rows: audits } = await owner.query(
      `select subject from audit_log where action = 'retention.pruned' order by id desc limit 1`,
    )
    expect(audits[0]?.subject).toEqual(first)

    const second = await pruneRetention(services)
    expect(second).toEqual({
      job_events_deleted: 0,
      jobs_deleted: 0,
      rate_limits_deleted: 0,
      analytics_events_deleted: 0,
    })
    const { rows: after } = await owner.query(
      `select count(*)::int as n from audit_log where action = 'retention.pruned'`,
    )
    expect(after[0]).toEqual({ n: 1 })
  })

  it('runs nightly with the other lifecycle jobs', () => {
    const nightly = lifecycleJobs(services).filter((job) => job.cadence.every === 'day')
    expect(nightly.map((job) => job.name)).toEqual([
      'sweep-stems',
      'sweep-superseded-stems',
      'prune-retention',
      'refresh-youtube-data',
      'daily-digest',
    ])
  })
})

// The worker with its maintenance login handles the privacy jobs end to end.
describe('privacy jobs', () => {
  const worker = new NodeWorker(
    {
      db: workerDb,
      storage,
      views: loadViews(),
      workerId: 'node-lifecycle-test',
      log,
      jobHeartbeatMs: 1_000,
      hashUser,
      privacy: {
        db: workerDb,
        maintenance,
        storage,
        log,
        workerId: 'node-lifecycle-test',
        config,
        hashUser,
      },
    },
    {
      databaseUrl: roleUrl('node_worker', DB_NODE_WORKER_PASSWORD),
      workerId: 'node-lifecycle-test',
      pollIntervalMs: 200,
      jobHeartbeatMs: 1_000,
      workerHeartbeatMs: 60_000,
      staleAfterS: 120,
    },
    'test-host',
  )

  beforeAll(async () => {
    await worker.start()
  })
  afterAll(async () => {
    await worker.stop()
  })

  async function waitForJob(kind: string, userId: string, timeoutMs = 15_000) {
    const until = Date.now() + timeoutMs
    for (;;) {
      const { rows } = await owner.query(
        `select id, status, error_code from jobs where kind = $1
         and (payload->>'user_id' = $2 or (payload = '{}'::jsonb and status = 'done'))
         order by id desc limit 1`,
        [kind, userId],
      )
      const row = rows[0] as { status: string; error_code: string | null } | undefined
      if (row && (row.status === 'done' || row.status === 'failed')) return row
      if (Date.now() > until) throw new Error(`${kind} still ${row?.status ?? 'missing'}`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  it('writes an export bundle that validates against the JSON schema and expires it after a day', async () => {
    const userId = await newUser()
    const { songId } = await songWithStems(userId, null)
    const upload = await repos.uploads.create(userId, {
      songId,
      objectKey: `${userPrefix(userId)}raw/${randomUUID()}/source.mp3`,
      bytes: 5,
      mime: 'audio/mpeg',
      fileSha256: 'a'.repeat(64),
      status: 'uploaded',
      expiresAt: new Date(Date.now() + DAY),
    })
    await storage.putBytes(upload.objectKey, new Uint8Array(5), 'audio/mpeg')
    // A song-level analysis (29) beside the part-level one: no requested instrument.
    await repos.analyses.create(
      userId,
      songId,
      {
        pipelineVersion: 'test',
        configProfile: 'personal',
        requestedInstrument: null,
        analysisType: 'full',
        idempotencyKey: randomUUID(),
      },
      () => ({ jobs: [] }),
    )
    // One session that knows its part and one from before parts.
    await repos.practice.upsertSessions(userId, [
      { clientSessionId: randomUUID(), songId, startedAt: new Date(Date.now() - DAY) },
      { clientSessionId: randomUUID(), songId, startedAt: new Date(), instrument: 'bass' },
    ])
    const request = await repos.privacy.requestExport(userId, (id) => exportKey(userId, id))
    expect(await waitForJob('export_user_data', userId)).toMatchObject({
      status: 'done',
      error_code: null,
    })

    const ready = await repos.privacy.latestExport(userId)
    expect(ready).toMatchObject({ id: request.id, status: 'ready' })
    expect(ready?.expiresAt?.getTime()).toBeGreaterThan(Date.now() + DAY - 60_000)
    const bytes = await storage.getBytes(request.objectKey, { maxBytes: 1 << 24 })
    const bundle: unknown = JSON.parse(new TextDecoder().decode(bytes))

    const schema = z.toJSONSchema(DataExport, { target: 'draft-2020-12' })
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema)
    expect(validate(bundle), JSON.stringify(validate.errors)).toBe(true)
    const parsed = DataExport.parse(bundle)
    expect(parsed.account.id).toBe(userId)
    expect(parsed.songs).toHaveLength(1)
    expect(parsed.songs[0]?.analyses.map((a) => a.instrument).sort()).toEqual(['guitar', null])
    expect(parsed.practice_sessions.map((s) => s.instrument)).toEqual([null, 'bass'])
    // The user's own upload is linked while it exists.
    const link = parsed.songs[0]?.uploads[0]?.download_url
    expect(link).toBeTruthy()
    expect((await fetch(link as string)).status).toBe(200)

    // A day later the sweeper removes the bundle.
    await owner.query(
      `update data_exports set expires_at = now() - interval '1 minute' where id = $1`,
      [request.id],
    )
    expect((await expireExports(services)).exports_expired).toBeGreaterThanOrEqual(1)
    expect(await storage.exists(request.objectKey)).toBe(false)
    expect((await repos.privacy.latestExport(userId))?.status).toBe('expired')
  })

  it('deletes an account: no objects under the user prefix, no rows but the audit log', async () => {
    const userId = await newUser()
    const { songId } = await songWithStems(userId, null)
    await repos.loops.create(userId, songId, {
      startBar: 0,
      startBeat: 1,
      endBar: 1,
      endBeat: 4,
      startS: 0,
      endS: 2,
    })
    await owner.query(
      `insert into analytics_events (user_hash, name) values ($1, 'speed_changed')`,
      [hashUser(userId)],
    )
    expect((await storage.listKeys(userPrefix(userId))).length).toBeGreaterThan(0)

    await repos.privacy.requestDeletion(userId)
    expect(await waitForJob('delete_account', userId)).toMatchObject({
      status: 'done',
      error_code: null,
    })

    expect(await storage.listKeys(userPrefix(userId))).toEqual([])
    for (const table of ['users', 'songs', 'analyses', 'artefacts', 'loop_clips', 'data_exports']) {
      const column = table === 'users' ? 'id' : 'user_id'
      const { rows } = await owner.query(
        `select count(*)::int as n from ${table} where ${column} = $1`,
        [userId],
      )
      expect(rows[0], table).toEqual({ n: 0 })
    }
    const { rows: events } = await owner.query(
      'select count(*)::int as n from analytics_events where user_hash = $1',
      [hashUser(userId)],
    )
    expect(events[0]).toEqual({ n: 0 })
    const { rows: jobs } = await owner.query(
      `select count(*)::int as n from jobs where payload::text like $1`,
      [`%${userId}%`],
    )
    expect(jobs[0]).toEqual({ n: 0 })
    const { rows: audit } = await owner.query(
      `select action from audit_log where subject_user_id = $1 and action = 'account.deleted'`,
      [userId],
    )
    expect(audit).toHaveLength(1)
    // Logs carry codes and counts, never the user's keys.
    expect(logs.join('')).not.toContain(userPrefix(userId))
  })
})

describe('pg-dump', () => {
  // Skipped on a machine without pg_dump and pg_restore on PATH (PostgreSQL 18 client).
  it.skipIf(!hasPgClient)(
    'writes a restorable dump as maintenance and keeps the newest N',
    async () => {
      await songWithStems(await newUser(), null)
      const dir = await mkdtemp(join(tmpdir(), 'splitune-dump-'))
      const scratch = `splitune_restore_${randomUUID().replaceAll('-', '').slice(0, 10)}`
      try {
        const dump = { dir, keep: 2, databaseUrl: maintenanceUrl, bin: 'pg_dump' }
        const result = await backupDatabase(dump, new Date('2026-10-20T03:30:00Z'))
        expect(result.dump_bytes).toBeGreaterThan(0)
        await backupDatabase(dump, new Date('2026-10-21T03:30:00Z'))
        await backupDatabase(dump, new Date('2026-10-22T03:30:00Z'))
        // A file that is not a dump is left alone.
        await writeFile(join(dir, 'notes.txt'), 'keep me')
        expect((await readdir(dir)).sort()).toEqual([
          'notes.txt',
          'splitune-20261021T033000Z.dump',
          'splitune-20261022T033000Z.dump',
        ])

        await owner.query(`create database ${scratch}`)
        const target = new URL(ownerUrl)
        target.pathname = `/${scratch}`
        const password = decodeURIComponent(target.password)
        target.password = ''
        await run(
          'pg_restore',
          [
            '--no-owner',
            '--exit-on-error',
            `--dbname=${target}`,
            join(dir, 'splitune-20261022T033000Z.dump'),
          ],
          { env: { ...process.env, PGPASSWORD: password } },
        )
        const restored = new pg.Client({
          connectionString: ownerUrl.replace(/\/[^/?]+(\?|$)/, `/${scratch}$1`),
        })
        await restored.connect()
        try {
          const count = async (client: pg.Client, sql: string) =>
            ((await client.query(sql)).rows[0] as { n: number }).n
          for (const sql of [
            'select count(*)::int as n from users',
            'select count(*)::int as n from artefacts',
            'select count(*)::int as n from drizzle.__drizzle_migrations',
            `select count(*)::int as n from pg_views where schemaname = 'dashboards'`,
          ]) {
            expect(await count(restored, sql), sql).toBeGreaterThan(0)
          }
          expect(await count(restored, 'select count(*)::int as n from users')).toBe(
            await count(owner, 'select count(*)::int as n from users'),
          )
        } finally {
          await restored.end()
        }
      } finally {
        await owner.query(`drop database if exists ${scratch} with (force)`)
        await rm(dir, { recursive: true, force: true })
      }
    },
  )

  it("passes pg_dump a libpq URL: no password, Railway's no-verify TLS as require", () => {
    const railway = pgDumpTarget(
      'postgres://maintenance:p%40ss@proxy.example:42309/railway?sslmode=no-verify',
    )
    expect(railway).toEqual({
      dbname: 'postgres://maintenance@proxy.example:42309/railway?sslmode=require',
      password: 'p@ss',
    })
    expect(pgDumpTarget('postgres://maintenance:pw@localhost:5432/splitune').dbname).toBe(
      'postgres://maintenance@localhost:5432/splitune',
    )
  })

  it('fails with a code, not pg_dump output, and leaves no partial file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'splitune-dump-'))
    const failure = async (databaseUrl: string, bin: string) => {
      const now = new Date('2026-10-20T03:30:00Z')
      const error: unknown = await backupDatabase({ dir, keep: 2, databaseUrl, bin }, now).catch(
        (e: unknown) => e,
      )
      expect(error).toBeInstanceOf(LifecycleError)
      return (error as LifecycleError).message
    }
    try {
      // The database refuses the login, before pg_dump runs.
      const bad = new URL(maintenanceUrl)
      bad.password = 'wrong'
      expect(await failure(bad.toString(), 'pg_dump')).toBe('pg_dump_failed')
      expect(await readdir(dir)).toEqual([])
      // The dump itself fails part way. Node stands in for pg_dump: it refuses pg_dump's options
      // with a message on stderr. The file is what an interrupted pg_dump had written.
      await writeFile(join(dir, 'splitune-20261020T033000Z.dump.partial'), 'half a dump')
      expect(await failure(maintenanceUrl, process.execPath)).toBe('pg_dump_failed')
      expect(await readdir(dir)).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('daily digest', () => {
  const facts = {
    failedJobs: [{ kind: 'separate', errorCode: 'separation_failed', count: 2 }],
    analysesByStatus: [{ status: 'done' as const, count: 5 }],
    backlog: [{ runner: 'python' as const, queued: 3, oldestS: 1800 }],
    workers: [
      { worker_id: 'ml-mac', runner: 'python', version: 'aaa', heartbeat_age_s: 7200 },
      { worker_id: 'node-mac', runner: 'node', version: 'bbb', heartbeat_age_s: 10 },
    ],
    waitingEvents: 4,
    databaseBytes: 50_000_000,
    failedSchedules: [{ name: 'pg-dump', errorCode: 'pg_dump_failed' }],
    lastDump: { status: 'failed', ageS: 3600 },
  }
  const sizes = {
    database_bytes: 50_000_000,
    bucket_bytes: 8_500_000_000,
    bucket_objects: 1200,
    cache_bytes: 2_000_000_000,
    dumps_bytes: null,
  }

  it('reports failures, backlog, offline workers and growth against yesterday', () => {
    const { subject, text, problems } = renderDigest(
      facts,
      sizes,
      { database_bytes: 45_000_000, bucket_bytes: 8_000_000_000 },
      '2026-10-22',
    )
    // 2 failed jobs + 1 failed schedule + 1 offline worker + bucket ≥ 80 % of the free tier.
    expect(problems).toBe(5)
    expect(subject).toBe('Splitune digest 2026-10-22: 5 to look at')
    expect(text).toContain('separate — separation_failed: 2')
    expect(text).toContain('pg-dump — pg_dump_failed')
    expect(text).toContain('python: 3 queued, oldest 30 min')
    expect(text).toContain('ml-mac (python): OFFLINE, last heartbeat 120 min ago')
    expect(text).toContain('Analyses that waited for an offline worker: 4')
    expect(text).toContain('Database: 50.0 MB (+5.0 MB in a day)')
    expect(text).toContain('85.0 % of the 10 GB-month free tier')
    expect(text).toContain('Last run failed, 60 min ago')
  })

  it('flags a backlog older than 30 minutes and a missing or stale database dump', () => {
    const quiet = {
      ...facts,
      failedJobs: [],
      failedSchedules: [],
      workers: [{ worker_id: 'node-pc', runner: 'node', version: 'bbb', heartbeat_age_s: 30 }],
      backlog: [{ runner: 'python' as const, queued: 1, oldestS: 1801 }],
    }
    const small = { ...sizes, bucket_bytes: 0 }
    const day = '2026-12-07'
    const fresh = renderDigest(
      { ...quiet, lastDump: { status: 'done', ageS: 47 * 3600 } },
      small,
      null,
      day,
    )
    expect(fresh.text).toContain('python: 1 queued, oldest 30 min — WAITING OVER 30 MIN')
    expect(fresh.text).toContain('Last run succeeded, 47 h ago')
    expect(fresh.warnings).toEqual(['python backlog waiting 30 min'])
    expect(fresh.problems).toBe(1)

    const stale = renderDigest(
      { ...quiet, backlog: [], lastDump: { status: 'done', ageS: 40 * 86_400 } },
      small,
      null,
      day,
    )
    expect(stale.text).toContain('WARNING: the last run (succeeded) finished 960 h ago, over 48 h')
    expect(stale.warnings).toEqual(['last database dump 960 h ago'])
    expect(stale.subject).toBe('Splitune digest 2026-12-07: 1 to look at')

    const never = renderDigest({ ...quiet, backlog: [], lastDump: null }, small, null, day)
    expect(never.text).toContain('WARNING: no dump has ever finished')
    expect(never.warnings).toEqual(['no database dump has ever finished'])
  })

  it('warns when the online workers run different code', () => {
    const online = (worker_id: string, version: string) => ({
      worker_id,
      runner: 'python',
      version,
      heartbeat_age_s: 10,
    })
    const mixed = { ...facts, workers: [online('ml-mac', 'aaa'), online('ml-pc', 'bbb')] }
    const { text, warnings } = renderDigest(mixed, sizes, null, '2026-12-23')
    expect(warnings).toContain('workers run different code versions')
    expect(text).toContain('ml-pc (python): online, last heartbeat 0 min ago, code bbb')
  })

  it('runs without email: records its findings and logs a structured warning', async () => {
    expect(lifecycleJobs(services).map((j) => j.name)).toContain('daily-digest')
    const before = logs.length
    const result = await runDigest(services, config.digest)
    expect(result.emailed).toBe(false)
    expect(result.warnings).toContain('no database dump has ever finished')
    const warned = logs
      .slice(before)
      .map((line) => JSON.parse(line) as { msg: string; warnings?: string[] })
      .find((line) => line.msg === 'daily digest has problems')
    expect(warned).toMatchObject({ level: 'warn', problems: result.problems })
    expect(warned?.warnings).toEqual(result.warnings)
  })

  it('reads the last pg-dump run from its schedule row', async () => {
    await queue.lifecycle.claimScheduledRun(maintenance, 'pg-dump', new Date())
    await queue.lifecycle.finishScheduledRun(maintenance, 'pg-dump', {
      status: 'done',
      result: { dump_bytes: 1 },
    })
    const facts = await queue.lifecycle.digestFacts(maintenance, new Date(Date.now() - DAY))
    expect(facts.lastDump?.status).toBe('done')
    expect(facts.lastDump?.ageS).toBeLessThan(60)
    const result = await runDigest(services, config.digest)
    expect(result.warnings).not.toContain('no database dump has ever finished')
  })

  it('sends the digest by SMTP', async () => {
    const smtp = await smtpCatcher()
    try {
      const to = `digest-${randomUUID().slice(0, 8)}@test.splitune.localhost`
      const result = await runDigest(services, {
        ...config.digest,
        email: {
          to,
          from: 'Splitune <no-reply@splitune.localhost>',
          smtp: { host: '127.0.0.1', port: smtp.port, secure: false },
        },
      })
      expect(result.bucket_objects).toBeGreaterThanOrEqual(0)
      expect(result.cache_bytes).toBeNull()
      expect(result.emailed).toBe(true)
      expect(smtp.messages).toHaveLength(1)
      expect(smtp.messages[0]?.to).toBe(`<${to}>`)
      expect(smtp.messages[0]?.data).toMatch(/^Subject: Splitune digest \d{4}-\d{2}-\d{2}: /m)
    } finally {
      await smtp.close()
    }
  })
})

// The smallest SMTP server nodemailer talks to (no TLS, no auth): records each message's
// recipient and raw data.
async function smtpCatcher() {
  const messages: { to: string; data: string }[] = []
  const server = createServer((socket) => {
    let buffer = ''
    let to = ''
    let data = false
    socket.write('220 test ESMTP\r\n')
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (data) {
        const end = buffer.indexOf('\r\n.\r\n')
        if (end < 0) return
        messages.push({ to, data: buffer.slice(0, end) })
        buffer = buffer.slice(end + 5)
        data = false
        socket.write('250 queued\r\n')
      }
      let line = buffer.indexOf('\r\n')
      while (line >= 0 && !data) {
        const command = buffer.slice(0, line)
        buffer = buffer.slice(line + 2)
        const verb = command.slice(0, 4).toUpperCase()
        if (verb === 'RCPT') to = command.slice(command.indexOf(':') + 1).trim()
        if (verb === 'DATA') {
          data = true
          socket.write('354 go ahead\r\n')
        } else if (verb === 'QUIT') {
          socket.end('221 bye\r\n')
        } else {
          socket.write('250 ok\r\n')
        }
        line = buffer.indexOf('\r\n')
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    port,
    messages,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
