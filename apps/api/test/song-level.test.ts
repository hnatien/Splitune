import { randomUUID } from 'node:crypto'
import { rawUploadKey } from '@splitune/storage'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Caller,
  caller,
  createTestApi,
  sha256Hex,
  signIn,
  subscribePlus,
  userIdOf,
} from './helpers.ts'

// Song-level analysis through the API (29 §4, §5): one Full analysis per song whatever instrument
// is asked for, Lite still per instrument, and a rerun that turns a part-level analysis into a
// song-level one. The graph itself is src/pipeline.song.test.ts's.

const api = createTestApi()
const sql = (text: string, values: unknown[] = []) => api.db.$client.query(text, values)
let alice: Caller
let aliceId: string

beforeAll(async () => {
  const cookie = await signIn(api)
  alice = caller(api, cookie)
  aliceId = await userIdOf(api, cookie)
  await subscribePlus(api, aliceId)
})
afterAll(() => api.close())

const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T

interface Accepted {
  analysis_id: string
}

interface JobRow {
  kind: string
  payload: { outputs: Record<string, string>; params: Record<string, unknown> }
}

async function jobsOf(analysisId: string) {
  const { rows } = await sql('select kind, payload from jobs where analysis_id = $1 order by id', [
    analysisId,
  ])
  return rows as JobRow[]
}

// A song with a completed upload, as POST /v1/uploads/{id}/complete leaves it.
async function uploadedSong(instrument: string) {
  const res = await alice.request('POST', '/v1/songs', { instrument, source_kind: 'upload' })
  const { song_id: songId } = await json<{ song_id: string }>(res)
  const uploadId = randomUUID()
  await sql(
    `insert into uploads (id, user_id, song_id, object_key, bytes, mime, file_sha256, status, expires_at)
     values ($1, $2, $3, $4, 10, 'audio/mpeg', $5, 'uploaded', now() + interval '7 days')`,
    [uploadId, aliceId, songId, rawUploadKey(aliceId, uploadId, 'song.mp3'), sha256Hex(uploadId)],
  )
  return songId
}

async function analyse(body: Record<string, unknown>) {
  const res = await alice.request('POST', '/v1/analyses', body)
  expect(res.status).toBe(202)
  return (await json<Accepted>(res)).analysis_id
}

const requested = async (analysisId: string) =>
  (
    await json<{ requested_instrument: string | null }>(
      await alice.request('GET', `/v1/analyses/${analysisId}`),
    )
  ).requested_instrument

describe('song-level analyses', () => {
  it('serves every instrument from one Full analysis', async () => {
    const songId = await uploadedSong('guitar')
    const id = await analyse({ song_id: songId, instrument: 'guitar', type: 'full' })
    // "Pick another" on the unchanged web: the song moves to bass, the analysis is the same run.
    const moved = await alice.request('PATCH', `/v1/songs/${songId}`, { instrument: 'bass' })
    expect(moved.status).toBe(200)
    expect(await analyse({ song_id: songId, instrument: 'bass', type: 'full' })).toBe(id)
    expect(await analyse({ song_id: songId, type: 'full' })).toBe(id)
    expect(await requested(id)).toBeNull()
    const { rows } = await sql('select count(*)::int as runs from analyses where song_id = $1', [
      songId,
    ])
    expect(rows).toEqual([{ runs: 1 }])
  })

  it('plans around the current part when the request names no instrument', async () => {
    const songId = await uploadedSong('drums')
    const rows = await jobsOf(await analyse({ song_id: songId, type: 'full' }))
    // v1.drums is on by default: drums get their notes stage, and the current part is summarized first.
    expect(rows.map((r) => r.kind)).toContain('notes.drums')
    expect(rows.at(-1)?.payload.params).toEqual({
      instruments: ['drums', 'guitar', 'bass', 'piano', 'vocals'],
      profile: 'full',
      scope: 'song',
    })
    // Only the current part's stage transcribes the mixture when separation fails.
    expect(rows.filter((r) => r.payload.params['required'] === true).map((r) => r.kind)).toEqual([
      'notes.drums',
    ])
    expect(Object.keys(rows.at(-1)?.payload.outputs ?? {}).sort()).toEqual([
      'render.bass',
      'render.guitar',
      'sections',
      'summary',
      'tab.bass',
      'tab.guitar',
    ])
  })

  it('keeps a Lite analysis tied to its instrument', async () => {
    const songId = await uploadedSong('bass')
    const id = await analyse({ song_id: songId, type: 'lite' })
    expect(await requested(id)).toBe('bass') // the song is on bass
    expect(await analyse({ song_id: songId, instrument: 'bass', type: 'lite' })).toBe(id)
    const other = await analyse({ song_id: songId, instrument: 'guitar', type: 'lite' })
    expect(other).not.toBe(id)
    expect(await requested(other)).toBe('guitar')
    expect((await jobsOf(other)).at(-1)?.payload.params).toEqual({
      instruments: ['guitar'],
      profile: 'lite',
    })
  })

  it('reruns a part-level Full analysis as a song-level one around the current part', async () => {
    const songId = await uploadedSong('bass')
    const first = await analyse({ song_id: songId, instrument: 'bass', type: 'full' })
    // As an analysis made before song-level analysis: one requested instrument.
    await sql("update analyses set requested_instrument = 'bass' where id = $1", [first])
    expect(await requested(first)).toBe('bass')
    const res = await alice.request('POST', `/v1/analyses/${first}/rerun`)
    expect(res.status).toBe(202)
    const { analysis_id: second } = await json<Accepted>(res)
    expect(second).not.toBe(first)
    expect(await requested(second)).toBeNull()
    const byKind = new Map((await jobsOf(second)).map((r) => [r.kind, r.payload]))
    expect(byKind.get('separate')?.params).toEqual({ scope: 'song', part: 'bass' })
    expect(byKind.get('notes.bass')?.params).toEqual({ required: true })
    expect(byKind.get('finalize')?.params).toEqual({
      instruments: ['bass', 'guitar', 'piano', 'drums', 'vocals'],
      profile: 'full',
      scope: 'song',
    })
  })

  it('imports a URL as a song-level analysis around the chosen part', async () => {
    const res = await alice.request('POST', '/v1/songs/import-url', {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      instrument: 'piano',
      type: 'full',
    })
    expect(res.status).toBe(202)
    const { analysis_id: id } = await json<Accepted>(res)
    expect(await requested(id)).toBeNull()
    const rows = await jobsOf(id)
    expect(rows[0]?.kind).toBe('url_import')
    expect(rows.at(-1)?.payload.params).toEqual({
      instruments: ['piano', 'guitar', 'bass', 'drums', 'vocals'],
      profile: 'full',
      scope: 'song',
    })
  })
})
