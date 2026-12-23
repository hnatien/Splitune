import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { JobEvent, PIPELINE_PROTOCOL, StageRequest } from '@splitune/contracts'
import { artefactKey, rawUploadKey, stemKey } from '@splitune/storage'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type Caller,
  caller,
  createTestApi,
  sha256Hex,
  signIn,
  subscribePlus,
  userIdOf,
} from './helpers.ts'

// Orchestration without workers; test/pipeline.test.ts runs the graphs through the real
// (mock-mode) workers.

const api = createTestApi()
const sql = (text: string, values: unknown[] = []) => api.db.$client.query(text, values)
let alice: Caller
let aliceId: string

beforeAll(async () => {
  const aliceCookie = await signIn(api)
  alice = caller(api, aliceCookie)
  aliceId = await userIdOf(api, aliceCookie)
  // Plenty of full analyses for the graphs below; allowances are tests/billing.test.ts's.
  await subscribePlus(api, aliceId)
})
afterAll(() => api.close())

const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T

interface AnalysisBody {
  type: string
  version: number
  stages: Record<string, { status: string }>
  artefacts: { id: string }[]
}
interface ErrorBody {
  code: string
  message: string
}

interface JobRow {
  id: number
  kind: string
  runner: string
  status: string
  priority: number
  max_attempts: number
  depends_on: number[]
  soft_depends_on: number[]
  payload: {
    inputs: { source?: string; probe?: string; beats?: string }
    outputs: { source?: string; video?: string }
    params: Record<string, unknown>
  }
}

async function jobsOf(analysisId: string) {
  const { rows } = await sql(
    `select id::int, kind, runner, status, priority, max_attempts, depends_on::int[],
            soft_depends_on::int[], payload
     from jobs where analysis_id = $1 order by id`,
    [analysisId],
  )
  return rows as JobRow[]
}

// Edges by kind instead of job ids.
function edges(rows: JobRow[]): Record<string, { hard: unknown[]; soft: unknown[] }> {
  const kind = new Map(rows.map((r) => [r.id, r.kind]))
  return Object.fromEntries(
    rows.map((r) => [
      r.kind,
      {
        hard: r.depends_on.map((id) => kind.get(id)),
        soft: r.soft_depends_on.map((id) => kind.get(id)),
      },
    ]),
  )
}

async function eventsOf(analysisId: string) {
  const { rows } = await sql('select event from job_events where analysis_id = $1 order by id', [
    analysisId,
  ])
  return rows.map((r) => r.event as Record<string, unknown>)
}

async function setPresence(
  state: 'offline' | 'online' | 'stale',
  protocol: number = PIPELINE_PROTOCOL,
) {
  await sql('delete from worker_heartbeats')
  if (state === 'offline') return
  const at = state === 'online' ? 'now()' : "now() - interval '3 minutes'"
  await sql(
    `insert into worker_heartbeats (worker_id, runner, hostname, version, protocol, heartbeat_at)
     values ('ml-test', 'python', 'mac', 't', $1, ${at}), ('node-test', 'node', 'mac', 't', $1, ${at})`,
    [protocol],
  )
}

// A song with a completed upload, as POST /v1/uploads/{id}/complete leaves it.
async function uploadedSong(instrument = 'guitar') {
  const res = await alice.request('POST', '/v1/songs', { instrument, source_kind: 'upload' })
  const { song_id: songId } = await json<{ song_id: string }>(res)
  const uploadId = randomUUID()
  const rawKey = rawUploadKey(aliceId, uploadId, 'song.mp3')
  await sql(
    `insert into uploads (id, user_id, song_id, object_key, bytes, mime, file_sha256, status, expires_at)
     values ($1, $2, $3, $4, 10, 'audio/mpeg', $5, 'uploaded', now() + interval '7 days')`,
    [uploadId, aliceId, songId, rawKey, sha256Hex(uploadId)],
  )
  return { songId, rawKey }
}

async function analyse(songId: string, type: 'full' | 'lite', instrument = 'guitar') {
  const res = await alice.request('POST', '/v1/analyses', { song_id: songId, instrument, type })
  expect(res.status).toBe(202)
  return json<{ analysis_id: string; status: string }>(res)
}

// What the workers leave behind for a finished stage: its run and artefact row.
async function finishStage(analysisId: string, stage: string, kind: string) {
  await sql(
    `insert into stage_runs (analysis_id, stage, status, model_refs, cache_key, started_at, finished_at)
     values ($1, $2, 'done', '[]', $3, now(), now())`,
    [analysisId, stage, sha256Hex(`${analysisId}${stage}`)],
  )
  const { rows } = await sql(
    `insert into artefacts (user_id, analysis_id, kind, version, object_key, bytes, sha256, model_refs)
     values ($1, $2, $3, 1, $4, 2, $5, '[]') returning id`,
    [
      aliceId,
      analysisId,
      kind,
      artefactKey(aliceId, analysisId, 1, `${kind}.json`),
      sha256Hex(kind),
    ],
  )
  return (rows[0] as { id: string }).id
}

beforeEach(async () => {
  await setPresence('online')
  // Together these tests start more analyses than one learner may in an hour (04 "Conventions").
  await sql('delete from rate_limits where key = $1', [`analyses:user:${aliceId}`])
})

describe('POST /v1/analyses', () => {
  it('refuses a song without uploaded audio', async () => {
    const res = await alice.request('POST', '/v1/songs', {
      instrument: 'guitar',
      source_kind: 'upload',
    })
    const { song_id } = await json<{ song_id: string }>(res)
    const refused = await alice.request('POST', '/v1/analyses', {
      song_id,
      instrument: 'guitar',
      type: 'full',
    })
    expect(refused.status).toBe(409)
    expect(await json(refused)).toMatchObject({
      code: 'conflict',
      details: { reason: 'source_not_ready' },
    })
  })

  it('enqueues the full graph with hard and soft edges, once per request', async () => {
    await setPresence('offline')
    const { songId, rawKey } = await uploadedSong()
    const accepted = await analyse(songId, 'full')
    expect(accepted.status).toBe('queued')
    const id = accepted.analysis_id
    const rows = await jobsOf(id)
    expect(rows.map((r) => r.kind)).toEqual([
      'decode',
      'beats',
      'separate',
      'stem_post',
      'chords',
      'notes.guitar',
      'notes.bass',
      'notes.piano',
      'notes.drums',
      'notes.vocals',
      'finalize',
    ])
    expect(edges(rows)).toEqual({
      decode: { hard: [], soft: [] },
      beats: { hard: ['decode'], soft: [] },
      separate: { hard: ['decode'], soft: [] },
      stem_post: { hard: ['decode', 'separate'], soft: [] },
      chords: { hard: ['decode', 'beats'], soft: ['separate'] },
      'notes.guitar': { hard: ['decode'], soft: ['separate'] },
      'notes.bass': { hard: ['decode'], soft: ['separate'] },
      'notes.piano': { hard: ['decode'], soft: ['separate'] },
      // Drums also wait for the beats: their kit choices read the bar starts.
      'notes.drums': { hard: ['decode'], soft: ['separate', 'beats'] },
      'notes.vocals': { hard: ['decode'], soft: ['separate'] },
      finalize: {
        hard: [],
        soft: [
          'decode',
          'beats',
          'separate',
          'stem_post',
          'chords',
          'notes.guitar',
          'notes.bass',
          'notes.piano',
          'notes.drums',
          'notes.vocals',
        ],
      },
    })
    // Alice is on Plus: priority processing (a Free user's jobs run at 100).
    expect(new Set(rows.map((r) => `${r.runner}:${r.priority}`))).toEqual(
      new Set(['python:50', 'node:50']),
    )
    for (const row of rows) {
      expect(StageRequest.parse(row.payload)).toMatchObject({
        analysis_id: id,
        user_id: aliceId,
        stage: row.kind,
      })
    }
    const byKind = new Map(rows.map((r) => [r.kind, r.payload]))
    const key = (file: string) => artefactKey(aliceId, id, 1, file)
    expect(byKind.get('decode')).toMatchObject({
      inputs: { source: rawKey },
      outputs: { probe: key('probe.json') },
    })
    // Song-level (29 §3.1): no target, and only the current part transcribes the mixture when
    // separation fails.
    expect(byKind.get('separate')?.params).toEqual({ scope: 'song', part: 'guitar' })
    expect(byKind.get('notes.guitar')?.params).toEqual({ required: true })
    expect(byKind.get('notes.bass')?.params).toEqual({ required: false })
    expect(byKind.get('chords')?.inputs).toEqual({
      source: rawKey,
      probe: key('probe.json'),
      beats: key('beats.json'),
      separation: key('separation.json'),
    })
    expect(byKind.get('finalize')).toMatchObject({
      inputs: {
        beats: key('beats.json'),
        chords: key('chords.json'),
        stems: key('stems.json'),
        'notes.guitar': key('notes.guitar.json'),
        'notes.bass': key('notes.bass.json'),
        'notes.piano': key('notes.piano.json'),
        'notes.drums': key('notes.drums.json'),
        'notes.vocals': key('notes.vocals.json'),
      },
      outputs: {
        summary: key('summary.json'),
        sections: key('sections.json'),
      },
      params: {
        instruments: ['guitar', 'bass', 'piano', 'drums', 'vocals'],
        profile: 'full',
        scope: 'song',
      },
    })
    // The Mac is offline: the stream will say why nothing happens.
    expect(await eventsOf(id)).toEqual([
      {
        type: 'analysis.waiting',
        reason: 'queued_waiting_for_worker',
        runner: 'python',
        at: expect.any(String),
      },
    ])

    const again = await analyse(songId, 'full')
    expect(again.analysis_id).toBe(id)
    expect(await jobsOf(id)).toHaveLength(11)

    const detail = await json<AnalysisBody>(await alice.request('GET', `/v1/analyses/${id}`))
    expect(detail).toMatchObject({
      id,
      song_id: songId,
      version: 1,
      type: 'full', // Alice is on Plus (a Free user's first full analysis is 'welcome')
      requested_instrument: null,
      status: 'queued',
      progress: 0,
      artefacts: [],
      finished_at: null,
    })
    expect(Object.values(detail.stages)).toHaveLength(11)
    expect(new Set(Object.values(detail.stages).map((s) => s.status))).toEqual(new Set(['pending']))
    const song = await json(await alice.request('GET', `/v1/songs/${songId}`))
    expect(song).toMatchObject({ status: 'analysing', latest_analysis: { id } })
  })

  it('plans Lite as decode → beats → chords on the mixture → finalize', async () => {
    const { songId, rawKey } = await uploadedSong('bass')
    const { analysis_id: id } = await analyse(songId, 'lite', 'bass')
    const rows = await jobsOf(id)
    expect(edges(rows)).toEqual({
      decode: { hard: [], soft: [] },
      beats: { hard: ['decode'], soft: [] },
      chords: { hard: ['decode', 'beats'], soft: [] },
      finalize: { hard: [], soft: ['decode', 'beats', 'chords'] },
    })
    const byKind = new Map(rows.map((r) => [r.kind, r.payload]))
    expect(Object.keys(byKind.get('chords')?.inputs ?? {}).sort()).toEqual([
      'beats',
      'probe',
      'source',
    ])
    expect(byKind.get('chords')?.inputs.source).toBe(rawKey)
    expect(byKind.get('finalize')?.params).toEqual({ instruments: ['bass'], profile: 'lite' })
    const detail = await json<AnalysisBody>(await alice.request('GET', `/v1/analyses/${id}`))
    // Lite has no parts: it stays tied to its instrument (test/song-level.test.ts).
    expect(detail).toMatchObject({ type: 'lite', requested_instrument: 'bass' })
  })

  it('upgrades Lite to Full by reusing its decode and beats', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: lite } = await analyse(songId, 'lite')
    const probeId = await finishStage(lite, 'decode', 'probe')
    const beatsId = await finishStage(lite, 'beats', 'beats')
    await sql("update analyses set status = 'done' where id = $1", [lite])

    const { analysis_id: full } = await analyse(songId, 'full')
    const rows = await jobsOf(full)
    expect(rows.map((r) => r.kind)).toEqual([
      'separate',
      'stem_post',
      'chords',
      'notes.guitar',
      'notes.bass',
      'notes.piano',
      'notes.drums',
      'notes.vocals',
      'finalize',
    ])
    expect(edges(rows)).toMatchObject({ chords: { hard: [], soft: ['separate'] } })
    const liteKey = (file: string) => artefactKey(aliceId, lite, 1, file)
    const byKind = new Map(rows.map((r) => [r.kind, r.payload]))
    expect(byKind.get('separate')?.inputs.probe).toBe(liteKey('probe.json'))
    expect(byKind.get('finalize')?.inputs.beats).toBe(liteKey('beats.json'))
    const events = await eventsOf(full)
    expect(events.slice(0, 2)).toEqual([
      {
        type: 'stage.completed',
        stage: 'decode',
        artefact: { id: probeId, kind: 'probe', version: 1 },
        at: expect.any(String),
      },
      {
        type: 'stage.completed',
        stage: 'beats',
        artefact: { id: beatsId, kind: 'beats', version: 1 },
        at: expect.any(String),
      },
    ])
    const detail = await json<AnalysisBody>(await alice.request('GET', `/v1/analyses/${full}`))
    expect(detail.version).toBe(2)
    expect(detail.stages).toMatchObject({
      decode: { status: 'done' },
      beats: { status: 'done' },
      separate: { status: 'pending' },
    })
    expect(detail.artefacts.map((a) => a.id).sort()).toEqual([beatsId, probeId].sort())
  })

  it('reruns as the next version, once per Idempotency-Key, keeping the old artefacts', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: first } = await analyse(songId, 'lite')
    const beatsId = await finishStage(first, 'beats', 'beats')
    const rerun = (key: string) =>
      alice.request('POST', `/v1/analyses/${first}/rerun`, undefined, { 'idempotency-key': key })
    const a = await json<{ analysis_id: string }>(await rerun('k1'))
    const b = await json<{ analysis_id: string }>(await rerun('k1'))
    const c = await json<{ analysis_id: string }>(await rerun('k2'))
    expect(b.analysis_id).toBe(a.analysis_id)
    expect(c.analysis_id).not.toBe(a.analysis_id)
    const versions = await sql('select version from analyses where song_id = $1 order by version', [
      songId,
    ])
    expect(versions.rows.map((r) => r.version)).toEqual([1, 2, 3])
    // A rerun recomputes (no reuse) under its own prefix; the first run's artefacts stay.
    expect((await jobsOf(a.analysis_id)).map((r) => r.kind)).toEqual([
      'decode',
      'beats',
      'chords',
      'finalize',
    ])
    const kept = await sql('select id from artefacts where analysis_id = $1', [first])
    expect(kept.rows).toEqual([{ id: beatsId }])
    expect((await alice.request('POST', `/v1/analyses/${randomUUID()}/rerun`)).status).toBe(404)
  })
})

describe('POST /v1/songs/import-url', () => {
  const importUrl = (body: Record<string, unknown>) =>
    alice.request('POST', '/v1/songs/import-url', {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      instrument: 'guitar',
      type: 'full',
      allow_duplicate: true,
      ...body,
    })

  it('creates the song and its analysis with url_import first', async () => {
    const res = await importUrl({})
    expect(res.status).toBe(202)
    const { song_id, analysis_id, status } = await json<{
      song_id: string
      analysis_id: string
      status: string
    }>(res)
    expect(status).toBe('queued')
    const song = await json(await alice.request('GET', `/v1/songs/${song_id}`))
    expect(song).toMatchObject({
      title: 'Untitled',
      source_kind: 'url',
      source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      status: 'importing',
    })
    const rows = await jobsOf(analysis_id)
    expect(rows[0]?.kind).toBe('url_import')
    const download = rows[0]?.payload
    expect(download?.inputs).toEqual({})
    expect(download?.params).toEqual({ download_video: true })
    const source = download?.outputs.source as string
    expect(source).toMatch(new RegExp(`^u/${aliceId}/raw/[0-9a-f-]{36}/source\\.bin$`))
    expect(download?.outputs.video).toBe(source.replace('source.bin', 'video.mp4'))
    expect(edges(rows)).toMatchObject({ decode: { hard: ['url_import'], soft: [] } })
    expect(rows.find((r) => r.kind === 'decode')?.payload.inputs.source).toBe(source)
    // The URL itself is read from the song by the worker, never copied into job payloads.
    expect(JSON.stringify(rows.map((r) => r.payload))).not.toContain('youtube')
  })

  it('offers the song a link was added as, whatever shape the link has now', async () => {
    const add = async (url: string, more = {}) => {
      const res = await importUrl({ url, type: 'lite', allow_duplicate: false, ...more })
      expect(res.status).toBe(202)
      return json<{ song_id?: string; duplicate_of_song_id?: string }>(res)
    }
    const { song_id: first } = await add('https://www.youtube.com/watch?v=AAAAAAAAAA1')
    expect(await add('https://youtu.be/AAAAAAAAAA1?si=share')).toEqual({
      duplicate_of_song_id: first,
    })
    expect((await add('https://youtu.be/AAAAAAAAAA2')).song_id).toBeDefined()
    // "Add anyway", and an import that failed, start again.
    const again = await add('https://youtu.be/AAAAAAAAAA1', { allow_duplicate: true })
    expect(again.song_id).toBeDefined()
    await sql("update songs set status = 'failed' where id = any($1)", [[first, again.song_id]])
    expect((await add('https://youtu.be/AAAAAAAAAA1')).song_id).toBeDefined()
  })

  it('skips the video when not asked for, and refuses local addresses', async () => {
    const res = await importUrl({ download_video: false, type: 'lite' })
    const rows = await jobsOf((await json<{ analysis_id: string }>(res)).analysis_id)
    expect(Object.keys(rows[0]?.payload.outputs ?? {})).toEqual(['source'])
    for (const url of [
      'http://localhost:8080/watch',
      'http://192.168.1.10/video',
      'http://[::1]/video',
      'https://nas.local/video',
      'https://intranet/video',
    ]) {
      const refused = await importUrl({ url })
      expect(refused.status, url).toBe(422)
      expect((await json<ErrorBody>(refused)).code).toBe('url_unsupported')
    }
  })

  it('downloads again for a new analysis only when no download succeeded', async () => {
    const { song_id, analysis_id } = await json<{ song_id: string; analysis_id: string }>(
      await importUrl({ type: 'lite' }),
    )
    const [download] = await jobsOf(analysis_id)
    await sql(
      "update jobs set status = 'failed', error_code = 'url_download_failed' where id = $1",
      [download?.id],
    )
    const retry = await analyse(song_id, 'full')
    expect((await jobsOf(retry.analysis_id))[0]?.kind).toBe('url_import')

    await sql("update jobs set status = 'done' where id = $1", [download?.id])
    const lite = await analyse(song_id, 'lite', 'bass')
    const rows = await jobsOf(lite.analysis_id)
    expect(rows[0]?.kind).toBe('decode')
    expect(rows[0]?.payload.inputs.source).toBe(download?.payload.outputs.source)
  })
})

describe('GET /v1/system/worker-status', () => {
  it('reports each runner online while its heartbeat is under 2 minutes old', async () => {
    const status = async () => json(await alice.request('GET', '/v1/system/worker-status'))
    expect(await status()).toEqual({
      online: true,
      runners: {
        python: { online: true, last_heartbeat_at: expect.any(String) },
        node: { online: true, last_heartbeat_at: expect.any(String) },
      },
    })
    await setPresence('stale')
    expect(await status()).toMatchObject({ online: false, runners: { python: { online: false } } })
    await setPresence('offline')
    expect(await status()).toEqual({
      online: false,
      runners: {
        python: { online: false, last_heartbeat_at: null },
        node: { online: false, last_heartbeat_at: null },
      },
    })
  })
})

describe('GET /v1/analyses/{id}', () => {
  it('names the runner it waits for, for as long as it does', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: id } = await analyse(songId, 'lite') // python online
    const get = async () =>
      json<{ status: string; waiting_for?: string }>(
        await alice.request('GET', `/v1/analyses/${id}`),
      )
    expect(await get()).not.toHaveProperty('waiting_for')
    await setPresence('stale')
    expect(await get()).toMatchObject({ status: 'queued', waiting_for: 'python' })
    // A worker older than the job's protocol never claims it: as good as offline.
    await setPresence('online', PIPELINE_PROTOCOL - 1)
    expect(await get()).toMatchObject({ status: 'queued', waiting_for: 'python' })
    await sql("update analyses set status = 'failed' where id = $1", [id])
    expect(await get()).not.toHaveProperty('waiting_for')
  })

  it('says what each failed stage is replaced by, and nothing for a critical one', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: id } = await analyse(songId, 'full')
    await sql(
      `update jobs set status = 'failed', error_code = 'internal_error'
       where analysis_id = $1 and kind in ('decode', 'separate', 'chords', 'notes.bass')`,
      [id],
    )
    const { stages } = await json<{
      stages: {
        decode: unknown
        separate: unknown
        chords: unknown
        beats: unknown
        'notes.bass': unknown
      }
    }>(await alice.request('GET', `/v1/analyses/${id}`))
    const failed = { status: 'failed', error_code: 'internal_error' }
    expect(stages.decode).toEqual(failed)
    expect(stages.separate).toEqual({ ...failed, fallback_reason: 'stems_unavailable' })
    expect(stages.chords).toEqual({ ...failed, fallback_reason: 'chords_unavailable' })
    expect(stages['notes.bass']).toEqual({ ...failed, fallback_reason: 'notes_unavailable' })
    expect(stages.beats).toEqual({ status: 'pending' })
  })
})

describe('a stuck analysis', () => {
  it('can be analysed again without using an allowance', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: id } = await analyse(songId, 'full')
    const chargesOf = async (analysisId: string) =>
      (await sql('select 1 from usage_ledger where analysis_id = $1', [analysisId])).rows.length
    expect(await chargesOf(id)).toBe(1)
    const rerun = async () =>
      json<{ analysis_id: string }>(await alice.request('POST', `/v1/analyses/${id}/rerun`))

    await sql("update analyses set status = 'running' where id = $1", [id])
    expect(await chargesOf((await rerun()).analysis_id)).toBe(1)

    await sql("update analyses set created_at = now() - interval '31 minutes' where id = $1", [id])
    const again = await rerun()
    expect(again.analysis_id).not.toBe(id)
    expect(await chargesOf(again.analysis_id)).toBe(0)
  })
})

describe('GET /v1/artefacts/{id}/url', () => {
  it('signs documents and stem files for 15 minutes', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: id } = await analyse(songId, 'full')
    const stemsId = await finishStage(id, 'stem_post', 'stems')
    const stemsKey = artefactKey(aliceId, id, 1, 'stems.json')
    const fixture = readFileSync(
      new URL('../../../packages/contracts/fixtures/stems.json', import.meta.url),
      'utf8',
    )
    await api.storage.putBytes(
      stemsKey,
      JSON.stringify({ ...JSON.parse(fixture), analysis_id: id, user_id: aliceId }),
      'application/json',
    )
    const stemFile = stemKey(aliceId, id, 1, 'guitar', 'm4a')
    await api.storage.putBytes(stemFile, 'stem-audio', 'audio/mp4')

    const doc = await json<{ url: string; expires_at: string }>(
      await alice.request('GET', `/v1/artefacts/${stemsId}/url`),
    )
    const lifetime = new Date(doc.expires_at).getTime() - Date.now()
    expect(lifetime).toBeGreaterThan(14 * 60_000)
    expect(lifetime).toBeLessThanOrEqual(15 * 60_000)
    expect(((await (await fetch(doc.url)).json()) as { artefact: string }).artefact).toBe('stems')

    const stem = await json<{ url: string }>(
      await alice.request('GET', `/v1/artefacts/${stemsId}/url?stem_id=guitar&variant=aac_mp4`),
    )
    expect(await (await fetch(stem.url)).text()).toBe('stem-audio')
    // Opening a song signs all its stems at once: stems.json is read once for all of them (13 §4).
    const read = vi.spyOn(api.storage, 'getBytes')
    const { analysis_id: other } = await analyse(songId, 'lite')
    const otherStems = await finishStage(other, 'stem_post', 'stems')
    await api.storage.putBytes(
      artefactKey(aliceId, other, 1, 'stems.json'),
      JSON.stringify({ ...JSON.parse(fixture), analysis_id: other, user_id: aliceId }),
      'application/json',
    )
    const signed = await Promise.all(
      ['drums', 'guitar', 'other', 'mix_minus_guitar'].map((stemId) =>
        alice.request('GET', `/v1/artefacts/${otherStems}/url?stem_id=${stemId}`),
      ),
    )
    expect(signed.map((res) => res.status)).toEqual([200, 200, 200, 200])
    expect(read).toHaveBeenCalledTimes(1)
    read.mockRestore()

    const opus = await json<{ url: string }>(
      await alice.request('GET', `/v1/artefacts/${stemsId}/url?stem_id=guitar&variant=opus_webm`),
    )
    expect(new URL(opus.url).pathname).toMatch(/\/stems\/guitar\.webm$/)
    const unknown = await alice.request('GET', `/v1/artefacts/${stemsId}/url?stem_id=nope`)
    expect(unknown.status).toBe(404)
    const variantOnly = await alice.request('GET', `/v1/artefacts/${stemsId}/url?variant=aac_mp4`)
    expect(variantOnly.status).toBe(400)
    expect(await json(variantOnly)).toMatchObject({
      code: 'invalid_input',
      details: { issues: [{ path: 'variant', code: 'variant_needs_stem_id' }] },
    })
  })
})

describe('DELETE /v1/songs/{id}', () => {
  it('takes the queued jobs with it and cleans up now and again later', async () => {
    const { songId } = await uploadedSong()
    const { analysis_id: id } = await analyse(songId, 'full')
    expect(await jobsOf(id)).toHaveLength(11)
    expect((await alice.request('DELETE', `/v1/songs/${songId}`)).status).toBe(204)
    expect(await jobsOf(id)).toEqual([])
    const { rows } = await sql(
      `select run_after > now() + interval '20 minutes' as later, payload from jobs
       where kind = 'delete_prefix' and payload->'prefixes' ? $1 order by id`,
      [`u/${aliceId}/a/${id}/`],
    )
    expect(rows.map((r) => r.later)).toEqual([false, true])
  })
})

describe('machine-readable payloads', () => {
  const MACHINE = /^[a-z][a-z0-9_.]*$/
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/

  // Every string is a code, an id or a timestamp; everything else is a number or a boolean.
  function freeText(value: unknown, path = '$'): string[] {
    if (typeof value === 'string') {
      return MACHINE.test(value) || UUID.test(value) || TIME.test(value)
        ? []
        : [`${path}: ${value}`]
    }
    if (Array.isArray(value)) return value.flatMap((v, i) => freeText(v, `${path}[${i}]`))
    if (value && typeof value === 'object') {
      return Object.entries(value).flatMap(([k, v]) => freeText(v, `${path}.${k}`))
    }
    return []
  }

  it('job events carry codes and numbers only', async () => {
    const { rows } = await sql('select event from job_events')
    expect(rows.length).toBeGreaterThan(0)
    for (const { event } of rows) {
      JobEvent.parse(event)
      expect(freeText(event)).toEqual([])
    }
  })

  it('error envelopes carry codes in code and details (message is for logs only)', async () => {
    const bob = caller(api, await signIn(api))
    const { songId } = await uploadedSong()
    const responses = [
      await alice.request('POST', '/v1/analyses', { song_id: 'x', instrument: 'lute' }),
      await alice.request('GET', '/v1/songs?cursor=bm9wZQ'),
      await bob.request('GET', `/v1/analyses/${randomUUID()}`),
      await alice.request('POST', '/v1/songs/import-url', {
        url: 'http://localhost/x',
        instrument: 'guitar',
        type: 'lite',
      }),
      await caller(api).request('GET', `/v1/songs/${songId}`),
    ]
    expect(responses.map((r) => r.status)).toEqual([400, 400, 404, 422, 401])
    for (const res of responses) {
      const { message, ...rest } = await json<ErrorBody>(res)
      expect(typeof message).toBe('string')
      expect(freeText(rest)).toEqual([])
    }
  })
})
