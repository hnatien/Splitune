import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { Beats, Chords, Sections, Summary } from '@splitune/contracts'
import { createDb, createRepositories, type Database, queue } from '@splitune/db'
import {
  artefactKey,
  createStorage,
  renderKey,
  storageConfigFromEnv,
  userPrefix,
} from '@splitune/storage'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { WorkerConfig } from '../src/config.ts'
import { createLogger } from '../src/log.ts'
import { loadViews } from '../src/views.ts'
import { NodeWorker, WORKER_VERSION } from '../src/worker.ts'
import { beats, chords, drumNotes, guitarNotes, stems } from './fixtures.ts'

// The worker connects as node_worker (grants of migration 0002) to a throwaway database; the
// owner connection seeds users and reads results back.
const ownerUrl = inject('databaseUrl')
const workerUrl = (() => {
  const url = new URL(ownerUrl)
  url.username = 'node_worker'
  const { DB_NODE_WORKER_PASSWORD = '' } = process.env
  url.password = DB_NODE_WORKER_PASSWORD
  return url.toString()
})()

const owner = new pg.Client({ connectionString: ownerUrl })
const ownerDb: Database = createDb({ url: ownerUrl, max: 2 })
const workerDb: Database = createDb({ url: workerUrl, max: 2 })
const storage = createStorage(storageConfigFromEnv())
const userId = `nw${randomUUID().slice(0, 8)}`
const logs: string[] = []

// A long poll interval: a job finishing quickly proves NOTIFY woke the worker.
const config: WorkerConfig = {
  databaseUrl: workerUrl,
  workerId: 'node-test',
  pollIntervalMs: 60_000,
  jobHeartbeatMs: 1_000,
  workerHeartbeatMs: 60_000,
  staleAfterS: 120,
}
const worker = new NodeWorker(
  {
    db: workerDb,
    storage,
    views: loadViews(),
    workerId: config.workerId,
    log: createLogger((line) => logs.push(line)),
    jobHeartbeatMs: config.jobHeartbeatMs,
    hashUser: (id) => `test-hash-${id}`,
  },
  config,
  'test-host',
)

beforeAll(async () => {
  await owner.connect()
  await owner.query('insert into users (id, email) values ($1, $2)', [
    userId,
    `${userId}@test.splitune.localhost`,
  ])
  await worker.start()
})

afterAll(async () => {
  await worker.stop()
  await storage.deletePrefix(userPrefix(userId))
  storage.client.destroy()
  await owner.end()
  await ownerDb.$client.end()
  await workerDb.$client.end()
})

async function seedAnalysis(requestedInstrument: 'guitar' | null = 'guitar') {
  const repos = createRepositories(ownerDb)
  const song = await repos.songs.create(userId, {
    title: 'Test',
    sourceKind: 'upload',
    instrument: 'guitar',
  })
  const created = await repos.analyses.create(
    userId,
    song.id,
    {
      pipelineVersion: 'test',
      configProfile: 'personal',
      requestedInstrument,
      analysisType: 'full',
      idempotencyKey: randomUUID(),
    },
    () => ({ jobs: [] }),
  )
  if (!created) throw new Error('seed failed')
  return created.analysis.id
}

// Fixture artefacts re-issued for the analysis, recorded like a worker records them (finalize
// reads only inputs that have an artefact row).
async function record(analysisId: string, file: string) {
  const key = artefactKey(userId, analysisId, 1, file)
  await owner.query(
    `insert into artefacts (user_id, analysis_id, kind, version, object_key, bytes, sha256, model_refs)
     values ($1, $2, $3, 1, $4, 1, $5, '[]')`,
    [userId, analysisId, file.replace(/\.json$/, ''), key, 'f'.repeat(64)],
  )
  return key
}

async function upload(analysisId: string, file: string, document: Record<string, unknown>) {
  const key = await record(analysisId, file)
  await storage.putBytes(
    key,
    JSON.stringify({ ...document, analysis_id: analysisId, user_id: userId }),
    'application/json',
  )
  return key
}

function request(
  analysisId: string,
  inputs: Record<string, string>,
  outputs?: Record<string, string>,
  params: Record<string, unknown> = { instruments: ['guitar'] },
) {
  return {
    analysis_id: analysisId,
    user_id: userId,
    stage: 'finalize',
    inputs,
    outputs: outputs ?? {
      summary: artefactKey(userId, analysisId, 1, 'summary.json'),
    },
    params,
  }
}

const summaryKey = (payload: ReturnType<typeof request>) => {
  const { summary } = payload.outputs
  return summary as string
}

async function waitForJob(id: number, timeoutMs = 10_000) {
  const until = Date.now() + timeoutMs
  for (;;) {
    const { rows } = await owner.query('select status, error_code from jobs where id = $1', [id])
    const row = rows[0] as { status: string; error_code: string | null }
    if (row.status === 'done' || row.status === 'failed' || row.status === 'cancelled') return row
    if (Date.now() > until) throw new Error(`job ${id} still ${row.status}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

// The worker records an analysis' product events (16 §2) after it has completed the finalize job,
// best effort and outside the job's transaction, so a test waits for the next analysis_done.
async function analysisDoneEvents() {
  const { rows } = await owner.query(
    `select props from analytics_events where user_hash = $1 and name = 'analysis_done' order by id`,
    [`test-hash-${userId}`],
  )
  return rows.map((row) => row.props as Record<string, unknown>)
}

async function waitForAnalysisDone(seen: number, timeoutMs = 10_000) {
  const until = Date.now() + timeoutMs
  for (;;) {
    const events = await analysisDoneEvents()
    const last = events.at(-1)
    if (events.length > seen && last) return last
    if (Date.now() > until) throw new Error(`no analysis_done after ${seen}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

const text = async (key: string) =>
  new TextDecoder().decode(await storage.getBytes(key, { maxBytes: 1 << 24 }))

// 24 bars at 120 BPM, one chord per bar: verse, chorus, verse (fallback parts a, b, a).
function sectionSong() {
  const verse = ['A:min', 'F:maj', 'C:maj', 'G:maj']
  const chorus = ['F:maj', 'G:maj', 'E:min', 'A:min']
  const bars = [...verse, ...verse, ...chorus, ...chorus, ...verse, ...verse]
  const duration = 0.5 + bars.length * 2 + 1
  const id = (prefix: string, i: number) => `${prefix}${String(i).padStart(4, '0')}`
  return {
    beats: Beats.parse({
      ...beats(),
      duration_s: duration,
      bpm: 120,
      first_downbeat_t: 0.5,
      beats: Array.from({ length: bars.length * 4 }, (_, i) => ({
        id: id('b', i),
        t: 0.5 + i * 0.5,
        activation: 0.9,
        is_downbeat: i % 4 === 0,
        bar_index: Math.floor(i / 4),
        beat_in_bar: (i % 4) + 1,
      })),
    }),
    chords: Chords.parse({
      ...chords(),
      duration_s: duration,
      segments: bars.map((label, k) => ({
        id: id('c', k),
        t0: 0.5 + 2 * k,
        t1: 2.5 + 2 * k,
        label,
        confidence: 0.9,
        top_k: [],
        beat_aligned: true,
      })),
    }),
  }
}

describe('node worker finalize', () => {
  it('claims a finalize job on NOTIFY and writes the summary and bookkeeping', async () => {
    const analysisId = await seedAnalysis()
    const inputs = {
      beats: await upload(analysisId, 'beats.json', beats()),
      chords: await upload(analysisId, 'chords.json', chords()),
      stems: await upload(analysisId, 'stems.json', stems()),
      'notes.guitar': await upload(analysisId, 'notes.guitar.json', guitarNotes()),
    }
    const payload = request(analysisId, inputs)
    const seen = (await analysisDoneEvents()).length
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    // Done within waitForJob's 10 s, long before the worker's next poll: NOTIFY woke it.
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })

    const summary = Summary.parse(JSON.parse(await text(summaryKey(payload))))
    expect(summary.per_instrument[0]?.recommended_view).toBe('tab')

    const { rows: arts } = await owner.query(
      'select kind, object_key from artefacts where analysis_id = $1 order by kind',
      [analysisId],
    )
    // The inputs' rows (recorded by the test) plus finalize's one output.
    expect(arts.map((r) => r.kind)).toEqual(['beats', 'chords', 'notes.guitar', 'stems', 'summary'])
    const { rows: analysis } = await owner.query(
      `select status, progress, finished_at, recommended_view, part_views from analyses
       where id = $1`,
      [analysisId],
    )
    expect(analysis[0]).toMatchObject({
      status: 'done',
      progress: 1,
      recommended_view: 'tab',
      part_views: { guitar: 'tab' },
    })
    const { rows: runs } = await owner.query(
      "select metrics from stage_runs where analysis_id = $1 and stage = 'finalize'",
      [analysisId],
    )
    expect(runs[0]?.metrics).toEqual({
      wall_s: expect.any(Number),
      audio_s: beats().duration_s,
      cache_hit: false,
      host: hostname(),
      version: WORKER_VERSION,
    })
    const { rows: song } = await owner.query(
      'select s.status from songs s join analyses a on a.song_id = s.id where a.id = $1',
      [analysisId],
    )
    expect(song[0]).toEqual({ status: 'ready' })
    const { rows: events } = await owner.query(
      "select event->>'type' as type from job_events where analysis_id = $1 order by id",
      [analysisId],
    )
    expect(events.map((e) => e.type)).toEqual(['stage.started', 'stage.completed', 'analysis.done'])
    const { rows: presence } = await owner.query(
      "select runner from worker_heartbeats where worker_id = 'node-test'",
    )
    expect(presence).toEqual([{ runner: 'node' }])
    // Product events (16 §2) under the user's hash, with declared props only.
    const done = await waitForAnalysisDone(seen)
    expect(done).toMatchObject({
      status: 'done',
      type: 'full',
      instrument: 'guitar',
      recommended_view: 'tab',
    })
    expect(Object.keys(done).sort()).toEqual([
      'compute_ms',
      'fallback_stages',
      'instrument',
      'recommended_view',
      'status',
      'total_ms',
      'type',
    ])
    // No object keys or URLs in the logs.
    expect(logs.join('')).not.toContain(userId)
  })

  it('finishes a song-level analysis with the views of the parts in the song', async () => {
    // No requested instrument (29): every part was planned, the song is on piano, and the stems
    // fixture has a guitar and drums but no piano, bass or vocals.
    const analysisId = await seedAnalysis(null)
    const inputs = {
      beats: await upload(analysisId, 'beats.json', beats()),
      chords: await upload(analysisId, 'chords.json', chords()),
      stems: await upload(analysisId, 'stems.json', stems()),
      'notes.guitar': await upload(analysisId, 'notes.guitar.json', guitarNotes()),
      'notes.drums': await upload(analysisId, 'notes.drums.json', drumNotes()),
      // Skipped stages (part_absent): planned outputs that were never written.
      'notes.piano': artefactKey(userId, analysisId, 1, 'notes.piano.json'),
      'notes.bass': artefactKey(userId, analysisId, 1, 'notes.bass.json'),
      'notes.vocals': artefactKey(userId, analysisId, 1, 'notes.vocals.json'),
    }
    const payload = request(
      analysisId,
      inputs,
      {
        summary: artefactKey(userId, analysisId, 1, 'summary.json'),
        'tab.guitar': artefactKey(userId, analysisId, 1, 'tab.guitar.json'),
        'render.guitar': renderKey(userId, analysisId, 1, 'guitar'),
        'tab.bass': artefactKey(userId, analysisId, 1, 'tab.bass.json'),
        'render.bass': renderKey(userId, analysisId, 1, 'bass'),
      },
      {
        instruments: ['piano', 'guitar', 'bass', 'drums', 'vocals'],
        profile: 'full',
        scope: 'song',
      },
    )
    const seen = (await analysisDoneEvents()).length
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const summary = Summary.parse(JSON.parse(await text(summaryKey(payload))))
    expect(summary.per_instrument.map((p) => p.instrument)).toEqual(['piano', 'guitar', 'drums'])
    const { rows } = await owner.query(
      'select status, recommended_view, part_views from analyses where id = $1',
      [analysisId],
    )
    // Done, not partial: the absent parts are no failure. `recommended_view` is the current
    // part, for readers that know one part.
    expect(rows[0]).toEqual({
      status: 'done',
      recommended_view: 'chords_only',
      part_views: {
        piano: 'chords_only',
        guitar: 'tab',
        drums: summary.per_instrument[2]?.recommended_view,
      },
    })
    const { rows: arts } = await owner.query(
      "select kind from artefacts where analysis_id = $1 and kind like any(array['tab.%', 'render.%']) order by kind",
      [analysisId],
    )
    // Queued before finalize stopped building tabs: accepted, and nothing is written there.
    expect(arts).toEqual([])
    // Telemetry has no instrument for an analysis of every part.
    expect(await waitForAnalysisDone(seen)).toMatchObject({
      status: 'done',
      instrument: null,
      recommended_view: 'chords_only',
    })
  })

  it('finishes a partial analysis when notes and chords are missing', async () => {
    const analysisId = await seedAnalysis()
    const payload = request(analysisId, {
      beats: await upload(analysisId, 'beats.json', beats()),
      chords: artefactKey(userId, analysisId, 1, 'chords.json'), // never written
    })
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    expect((await waitForJob(job.id)).status).toBe('done')
    const summary = Summary.parse(JSON.parse(await text(summaryKey(payload))))
    expect(summary.per_instrument[0]).toMatchObject({
      recommended_view: 'chords_only',
      reasons: ['notes_unavailable'],
    })
    const { rows } = await owner.query(
      'select status, recommended_view from analyses where id = $1',
      [analysisId],
    )
    expect(rows[0]).toEqual({ status: 'partial', recommended_view: 'chords_only' })
  })

  it('finishes with the parts it can read when an artefact of another part is broken', async () => {
    const analysisId = await seedAnalysis(null)
    const broken = await record(analysisId, 'notes.bass.json')
    await storage.putBytes(broken, '{"artefact":"notes.bass"', 'application/json')
    const payload = request(
      analysisId,
      {
        beats: await upload(analysisId, 'beats.json', beats()),
        chords: await upload(analysisId, 'chords.json', { ...chords(), schema_version: '2.0.0' }),
        stems: await upload(analysisId, 'stems.json', stems()),
        'notes.guitar': await upload(analysisId, 'notes.guitar.json', guitarNotes()),
        'notes.bass': broken,
        'notes.drums': await upload(analysisId, 'notes.drums.json', drumNotes()),
      },
      undefined,
      { instruments: ['guitar', 'bass', 'drums'], profile: 'full', scope: 'song' },
    )
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const summary = Summary.parse(JSON.parse(await text(summaryKey(payload))))
    expect(summary.per_instrument.map((p) => [p.instrument, p.reasons])).toEqual([
      ['guitar', []],
      ['bass', ['notes_unavailable']],
      ['drums', []],
    ])
    expect(summary.chords_confidence_mean).toBe(0)
    const { rows } = await owner.query('select status, part_views from analyses where id = $1', [
      analysisId,
    ])
    expect(rows[0]).toMatchObject({
      status: 'partial',
      part_views: { guitar: 'tab', bass: 'chords_only' },
    })
  })

  it('finishes a Lite analysis with beats and chords as done', async () => {
    const analysisId = await seedAnalysis()
    const payload = request(
      analysisId,
      {
        beats: await upload(analysisId, 'beats.json', beats()),
        chords: await upload(analysisId, 'chords.json', chords()),
      },
      undefined,
      { instruments: ['guitar'], profile: 'lite' },
    )
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    expect((await waitForJob(job.id)).status).toBe('done')
    const { rows } = await owner.query('select status from analyses where id = $1', [analysisId])
    expect(rows[0]).toEqual({ status: 'done' })
  })

  it("writes the fallback sections when the stage left none, and keeps the stage's own", async () => {
    const song = sectionSong()
    const lite = { instruments: ['guitar'], profile: 'lite' }
    const outputs = (analysisId: string) => ({
      summary: artefactKey(userId, analysisId, 1, 'summary.json'),
      sections: artefactKey(userId, analysisId, 1, 'sections.json'),
    })

    const failed = await seedAnalysis()
    const payload = request(
      failed,
      {
        beats: await upload(failed, 'beats.json', song.beats),
        chords: await upload(failed, 'chords.json', song.chords),
        sections: artefactKey(userId, failed, 1, 'sections.json'), // the stage failed
      },
      outputs(failed),
      lite,
    )
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId: failed })
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const fallback = Sections.parse(JSON.parse(await text(outputs(failed).sections)))
    expect(fallback).toMatchObject({ analysis_id: failed, user_id: userId, artefact_version: 1 })
    expect(fallback.segments.map((s) => s.id)).toEqual(['part-a1', 'part-b1', 'part-a2'])
    const { rows } = await owner.query(
      `select a.status, r.kind from analyses a join artefacts r on r.analysis_id = a.id
       where a.id = $1 and r.kind = 'sections'`,
      [failed],
    )
    expect(rows).toEqual([{ status: 'done', kind: 'sections' }])

    const ran = await seedAnalysis()
    const own = Sections.parse({
      ...song.beats,
      artefact: 'sections',
      analysis_id: ran,
      user_id: userId,
      segments: [{ id: 's0000', t0: 0, t1: 49.5, label: 'verse', boundary_confidence: 1 }],
    })
    const kept = request(
      ran,
      {
        beats: await upload(ran, 'beats.json', song.beats),
        chords: await upload(ran, 'chords.json', song.chords),
        sections: await upload(ran, 'sections.json', own),
      },
      outputs(ran),
      lite,
    )
    const second = await queue.enqueue(ownerDb, 'finalize', 'node', kept, { analysisId: ran })
    expect(await waitForJob(second.id)).toEqual({ status: 'done', error_code: null })
    expect(Sections.parse(JSON.parse(await text(outputs(ran).sections))).segments).toEqual(
      own.segments,
    )
  })

  it('writes the fallback over a sections artefact it cannot read', async () => {
    const song = sectionSong()
    const analysisId = await seedAnalysis()
    const sectionsKey = await record(analysisId, 'sections.json')
    await storage.putBytes(
      sectionsKey,
      JSON.stringify({ artefact: 'sections' }),
      'application/json',
    )
    const payload = request(
      analysisId,
      {
        beats: await upload(analysisId, 'beats.json', song.beats),
        chords: await upload(analysisId, 'chords.json', song.chords),
        sections: sectionsKey,
      },
      {
        summary: artefactKey(userId, analysisId, 1, 'summary.json'),
        sections: sectionsKey,
      },
      { instruments: ['guitar'], profile: 'lite' },
    )
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, { analysisId })
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const written = Sections.parse(JSON.parse(await text(sectionsKey)))
    expect(written.segments.map((s) => s.id)).toEqual(['part-a1', 'part-b1', 'part-a2'])
    const { rows } = await owner.query('select status from analyses where id = $1', [analysisId])
    expect(rows[0]).toEqual({ status: 'done' })
  })

  it('ends the analysis done when the sections job fails on its only attempt', async () => {
    const song = sectionSong()
    const analysisId = await seedAnalysis()
    const sectionsKey = artefactKey(userId, analysisId, 1, 'sections.json')
    const sections = await queue.enqueue(
      ownerDb,
      'sections',
      'python',
      { analysis_id: analysisId, user_id: userId, stage: 'sections' },
      { analysisId, maxAttempts: 1 },
    )
    const payload = request(
      analysisId,
      {
        beats: await upload(analysisId, 'beats.json', song.beats),
        chords: await upload(analysisId, 'chords.json', song.chords),
        sections: sectionsKey,
      },
      {
        summary: artefactKey(userId, analysisId, 1, 'summary.json'),
        sections: sectionsKey,
      },
      { instruments: ['guitar'], profile: 'lite' },
    )
    const job = await queue.enqueue(ownerDb, 'finalize', 'node', payload, {
      analysisId,
      softDependsOn: [sections.id],
    })
    // The ML worker's part: a timeout asks for a retry, and one attempt leaves none.
    const claimed = await queue.claim(ownerDb, 'python', 'ml-test', { kinds: ['sections'] })
    expect(claimed?.id).toBe(sections.id)
    expect(await queue.fail(ownerDb, sections.id, 'ml-test', 'stage_timeout')).toBe('failed')
    await owner.query('select pg_notify($1, $2)', [queue.channelFor('node'), String(job.id)])
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const { rows } = await owner.query(
      `select a.status, s.status as song_status from analyses a join songs s on s.id = a.song_id
       where a.id = $1`,
      [analysisId],
    )
    expect(rows[0]).toEqual({ status: 'done', song_status: 'ready' })
    const fallback = Sections.parse(JSON.parse(await text(sectionsKey)))
    expect(fallback.segments.map((s) => s.id)).toEqual(['part-a1', 'part-b1', 'part-a2'])
  })

  it('ends the analysis failed when beats never succeeded', async () => {
    const analysisId = await seedAnalysis()
    const job = await queue.enqueue(
      ownerDb,
      'finalize',
      'node',
      request(analysisId, { beats: artefactKey(userId, analysisId, 1, 'beats.json') }),
      { analysisId },
    )
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    const { rows } = await owner.query(
      `select a.status, s.status as song_status, r.status as stage_status
       from analyses a join songs s on s.id = a.song_id
       join stage_runs r on r.analysis_id = a.id and r.stage = 'finalize'
       where a.id = $1`,
      [analysisId],
    )
    expect(rows[0]).toEqual({ status: 'failed', song_status: 'failed', stage_status: 'skipped' })
    const { rows: events } = await owner.query(
      'select event from job_events where analysis_id = $1 order by id',
      [analysisId],
    )
    expect(events.map((e) => e.event)).toEqual([
      { type: 'stage.started', stage: 'finalize', at: expect.any(String) },
      { type: 'analysis.done', status: 'failed' },
    ])
  })

  it('fails permanently when recorded beats are gone, and on outputs outside the analysis prefix', async () => {
    const analysisId = await seedAnalysis()
    const noBeats = await queue.enqueue(
      ownerDb,
      'finalize',
      'node',
      request(analysisId, { beats: await record(analysisId, 'beats.json') }),
      { analysisId },
    )
    expect(await waitForJob(noBeats.id)).toEqual({ status: 'failed', error_code: 'beats_missing' })
    const { rows } = await owner.query('select status from analyses where id = $1', [analysisId])
    expect(rows[0]).toEqual({ status: 'failed' })

    const other = await seedAnalysis()
    const escaping = await queue.enqueue(
      ownerDb,
      'finalize',
      'node',
      request(
        other,
        { beats: await upload(other, 'beats.json', beats()) },
        {
          summary: artefactKey(userId, other, 1, 'summary.json'),
          sections: artefactKey(userId, analysisId, 1, 'sections.json'),
        },
      ),
      { analysisId: other },
    )
    expect(await waitForJob(escaping.id)).toEqual({
      status: 'failed',
      error_code: 'invalid_request',
    })
  })
})

describe('node worker delete_prefix', () => {
  it('deletes every object under the payload prefixes and leaves the rest', async () => {
    const gone = [
      `${userPrefix(userId)}raw/${randomUUID()}/`,
      `${userPrefix(userId)}a/${randomUUID()}/`,
    ]
    const kept = `${userPrefix(userId)}a/${randomUUID()}/v1/beats.json`
    for (const prefix of gone) {
      await storage.putBytes(`${prefix}source.bin`, 'x', 'application/octet-stream')
      await storage.putBytes(`${prefix}v1/stems/guitar.m4a`, 'x', 'audio/mp4')
    }
    await storage.putBytes(kept, '{}', 'application/json')
    const job = await queue.enqueue(ownerDb, 'delete_prefix', 'node', {
      user_id: userId,
      prefixes: gone,
    })
    expect(await waitForJob(job.id)).toEqual({ status: 'done', error_code: null })
    for (const prefix of gone) expect(await storage.listKeys(prefix)).toEqual([])
    expect(await storage.listKeys(kept)).toEqual([kept])
  })

  it('refuses prefixes outside the payload user and malformed payloads', async () => {
    const foreign = await queue.enqueue(ownerDb, 'delete_prefix', 'node', {
      user_id: userId,
      prefixes: [`u/someone-else/raw/${randomUUID()}/`],
    })
    const traversal = await queue.enqueue(ownerDb, 'delete_prefix', 'node', {
      user_id: userId,
      prefixes: [`${userPrefix(userId)}../x/`],
    })
    const empty = await queue.enqueue(ownerDb, 'delete_prefix', 'node', {
      user_id: userId,
      prefixes: [],
    })
    for (const job of [foreign, traversal, empty]) {
      expect(await waitForJob(job.id)).toEqual({ status: 'failed', error_code: 'invalid_request' })
    }
  })
})
