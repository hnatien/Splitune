import { randomUUID } from 'node:crypto'
import { rawUploadKey } from '@splitune/storage'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Caller, caller, createTestApi, sha256Hex, signIn, userIdOf } from './helpers.ts'

// One song per audio and state per part (29 §4, §5): the part a new song opens on, the upload
// duplicate check on any part, changing the part without an analysis, the per-part resume state,
// the library's parts and filter, the session's part and the part_switched event.

const api = createTestApi()
const sql = (text: string, values: unknown[] = []) => api.db.$client.query(text, values)
let alice: Caller
let aliceId: string

beforeAll(async () => {
  const cookie = await signIn(api)
  alice = caller(api, cookie)
  aliceId = await userIdOf(api, cookie)
})
afterAll(() => api.close())

const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T

interface SongOut {
  id: string
  title: string
  instrument: string
  player_state: Record<string, unknown>
  parts: string[]
}

async function createSong(who: Caller, body: Record<string, unknown> = {}) {
  const res = await who.request('POST', '/v1/songs', { source_kind: 'upload', ...body })
  expect(res.status).toBe(201)
  return (await json<{ song_id: string }>(res)).song_id
}

const getSong = async (who: Caller, id: string) =>
  json<SongOut>(await who.request('GET', `/v1/songs/${id}`))

const startUpload = (songId: string, fileSha256: string) =>
  alice.request('POST', '/v1/uploads', {
    song_id: songId,
    filename: 'a.mp3',
    bytes: 1024,
    mime: 'audio/mpeg',
    file_sha256: fileSha256,
  })

// A song with a completed upload, as POST /v1/uploads/{id}/complete leaves it.
async function uploadedSong(instrument: string) {
  const songId = await createSong(alice, { instrument })
  const uploadId = randomUUID()
  await sql(
    `insert into uploads (id, user_id, song_id, object_key, bytes, mime, file_sha256, status, expires_at)
     values ($1, $2, $3, $4, 10, 'audio/mpeg', $5, 'uploaded', now() + interval '7 days')`,
    [uploadId, aliceId, songId, rawUploadKey(aliceId, uploadId, 'song.mp3'), sha256Hex(uploadId)],
  )
  return songId
}

// A finished analysis: song-level with these part_views, or (null) one from before part_views.
async function finishedAnalysis(
  userId: string,
  songId: string,
  partViews: Record<string, string> | null,
) {
  await sql(
    `insert into analyses (user_id, song_id, version, pipeline_version, config_profile,
                           requested_instrument, analysis_type, status, idempotency_key, part_views)
     values ($1, $2, 1, 'test', 'personal', $3, 'full', 'done', $4, $5)`,
    [userId, songId, partViews ? null : 'guitar', randomUUID(), partViews],
  )
}

describe('the part a new song opens on', () => {
  it('is the one asked for, else the learner’s instrument, else guitar', async () => {
    const carol = caller(api, await signIn(api))
    expect((await getSong(carol, await createSong(carol))).instrument).toBe('guitar')
    await carol.request('PATCH', '/v1/me', { primary_instrument: 'bass' })
    expect((await getSong(carol, await createSong(carol))).instrument).toBe('bass')
    expect(
      (await getSong(carol, await createSong(carol, { instrument: 'piano' }))).instrument,
    ).toBe('piano')
  })

  it('is the learner’s instrument for a URL import that names none', async () => {
    const dave = caller(api, await signIn(api))
    await dave.request('PATCH', '/v1/me', { primary_instrument: 'vocals' })
    const res = await dave.request('POST', '/v1/songs/import-url', {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      type: 'full',
    })
    expect(res.status).toBe(202)
    const { song_id: songId, analysis_id: analysisId } = await json<{
      song_id: string
      analysis_id: string
    }>(res)
    expect((await getSong(dave, songId)).instrument).toBe('vocals')
    const { rows } = await sql(
      `select payload -> 'params' as params from jobs where analysis_id = $1 and kind = 'separate'`,
      [analysisId],
    )
    expect(rows).toEqual([{ params: { scope: 'song', part: 'vocals' } }])
  })
})

describe('uploading audio that is already in the library', () => {
  it('returns the existing song whatever part it is on', async () => {
    const fileSha256 = sha256Hex(`same-${randomUUID()}`)
    const songId = await createSong(alice, { instrument: 'guitar' })
    const { upload_id } = await json<{ upload_id: string }>(await startUpload(songId, fileSha256))
    await sql(`update uploads set status = 'uploaded' where id = $1`, [upload_id])
    const moved = await alice.request('PATCH', `/v1/songs/${songId}`, { instrument: 'bass' })
    expect(moved.status).toBe(200)

    const lookup = await alice.request('GET', `/v1/uploads/lookup?file_sha256=${fileSha256}`)
    expect(await json(lookup)).toEqual({ song_id: songId })
    for (const instrument of ['guitar', 'bass', 'piano']) {
      const again = await startUpload(await createSong(alice, { instrument }), fileSha256)
      expect(await json(again)).toEqual({ duplicate_of_song_id: songId })
    }
  })

  it('creates one song when the same file is uploaded twice at once', async () => {
    const fileSha256 = sha256Hex(`race-${randomUUID()}`)
    const songIds = await Promise.all([createSong(alice), createSong(alice)])
    const results = await Promise.all(
      songIds.map(async (songId) => ({
        songId,
        body: await json<{ upload_id?: string; duplicate_of_song_id?: string }>(
          await startUpload(songId, fileSha256),
        ),
      })),
    )
    const winners = results.filter((r) => r.body.upload_id !== undefined)
    const losers = results.filter((r) => r.body.duplicate_of_song_id !== undefined)
    expect(winners).toHaveLength(1)
    // The other import is pointed at the first one's song (the client deletes its empty song).
    expect(losers.map((r) => r.body.duplicate_of_song_id)).toEqual([winners[0]?.songId])
    const { rows } = await sql(
      'select song_id from uploads where user_id = $1 and file_sha256 = $2',
      [aliceId, fileSha256],
    )
    expect(rows).toEqual([{ song_id: winners[0]?.songId }])
  })
})

describe('PATCH /v1/songs/{id} { instrument }', () => {
  it('changes the current part without an analysis or an allowance', async () => {
    const songId = await uploadedSong('guitar')
    const accepted = await alice.request('POST', '/v1/analyses', { song_id: songId, type: 'full' })
    expect(accepted.status).toBe(202)
    const counts = async () => {
      const { rows } = await sql(
        `select (select count(*)::int from analyses where song_id = $1) as analyses,
                (select count(*)::int from jobs j join analyses a on a.id = j.analysis_id
                  where a.song_id = $1) as jobs,
                (select count(*)::int from usage_ledger where user_id = $2) as ledger`,
        [songId, aliceId],
      )
      return rows[0]
    }
    const usage = async () =>
      (await json<{ usage: unknown }>(await alice.request('GET', '/v1/me'))).usage
    const before = { counts: await counts(), usage: await usage() }
    expect(before.counts).toMatchObject({ analyses: 1, ledger: 1 })

    for (const instrument of ['bass', 'piano', 'vocals', 'guitar', 'bass']) {
      const res = await alice.request('PATCH', `/v1/songs/${songId}`, { instrument })
      expect(res.status).toBe(200)
      expect((await json<SongOut>(res)).instrument).toBe(instrument)
    }
    expect((await getSong(alice, songId)).instrument).toBe('bass')
    expect({ counts: await counts(), usage: await usage() }).toEqual(before)
  })
})

describe('player_state', () => {
  const mix = { guitar: { gain_db: 3, muted: false, solo: false } }

  it('round-trips with and without parts', async () => {
    const songId = await createSong(alice)
    const save = async (player_state: Record<string, unknown>) => {
      const res = await alice.request('PATCH', `/v1/songs/${songId}`, { player_state })
      expect(res.status).toBe(200)
      return (await getSong(alice, songId)).player_state
    }
    const older = { speed_pct: 70, view: 'tab', mix, position_s: 12.5, selected_loop_id: null }
    expect(await save(older)).toEqual(older)
    const perPart = {
      ...older,
      parts: { guitar: { view: 'tab', mix }, bass: { view: 'chords_only' } },
    }
    expect(await save(perPart)).toEqual(perPart)
  })

  it('reads state stored before parts unchanged', async () => {
    const songId = await createSong(alice)
    const stored = { speed_pct: 85, view: 'notation', mix }
    await sql('update songs set player_state = $1 where id = $2', [stored, songId])
    expect((await getSong(alice, songId)).player_state).toEqual(stored)
  })

  it('refuses a part that is not an instrument', async () => {
    const songId = await createSong(alice)
    const res = await alice.request('PATCH', `/v1/songs/${songId}`, {
      player_state: { parts: { kazoo: { view: 'tab' } } },
    })
    expect(res.status).toBe(400)
  })
})

describe('GET /v1/songs: parts', () => {
  it('lists each song’s parts and filters by the parts a song has', async () => {
    const cookie = await signIn(api)
    const erin = caller(api, cookie)
    const erinId = await userIdOf(api, cookie)
    const add = async (
      title: string,
      instrument: string,
      partViews?: Record<string, string> | null,
    ) => {
      const songId = await createSong(erin, { title, instrument })
      if (partViews !== undefined) await finishedAnalysis(erinId, songId, partViews)
    }
    await add('band', 'guitar', { guitar: 'tab', bass: 'tab', vocals: 'f0' })
    await add('older', 'bass', null) // analysed before part_views
    await add('new', 'bass') // not analysed yet

    const list = async (query = '') =>
      (await json<{ items: SongOut[] }>(await erin.request('GET', `/v1/songs?sort=title${query}`)))
        .items
    expect(Object.fromEntries((await list()).map((s) => [s.title, s.parts]))).toEqual({
      band: ['guitar', 'bass', 'vocals'],
      older: [],
      new: [],
    })
    const titles = async (instrument: string) =>
      (await list(`&instrument=${instrument}`)).map((s) => s.title)
    expect(await titles('bass')).toEqual(['band', 'new', 'older'])
    expect(await titles('vocals')).toEqual(['band'])
    expect(await titles('guitar')).toEqual(['band'])
    expect(await titles('piano')).toEqual([])
  })
})

describe('practice sessions and events', () => {
  it('stores the part a session started on and returns it with the progress', async () => {
    const songId = await createSong(alice)
    await finishedAnalysis(aliceId, songId, { guitar: 'tab', bass: 'tab' })
    const session = (instrument?: string) => ({
      client_session_id: randomUUID(),
      song_id: songId,
      started_at: '2026-11-29T10:00:00.000Z',
      input_mode: 'keyboard',
      ...(instrument === undefined ? {} : { instrument }),
    })
    const sessions = [session('bass'), session()]
    const res = await alice.request('POST', '/v1/practice/sync', { sessions, attempts: [] })
    expect(res.status).toBe(200)
    const { rows } = await sql(
      'select client_session_id, instrument from practice_sessions where song_id = $1',
      [songId],
    )
    expect(
      Object.fromEntries(
        (rows as { client_session_id: string; instrument: string | null }[]).map((r) => [
          r.client_session_id,
          r.instrument,
        ]),
      ),
    ).toEqual({
      [sessions[0]?.client_session_id as string]: 'bass',
      [sessions[1]?.client_session_id as string]: null,
    })
    const progress = await json<{
      sessions: { client_session_id: string; instrument: string | null }[]
    }>(await alice.request('GET', `/v1/progress?song_id=${songId}`))
    expect(
      Object.fromEntries(progress.sessions.map((s) => [s.client_session_id, s.instrument])),
    ).toEqual({
      [sessions[0]?.client_session_id as string]: 'bass',
      [sessions[1]?.client_session_id as string]: null,
    })
    const bad = await alice.request('POST', '/v1/practice/sync', {
      sessions: [session('kazoo')],
      attempts: [],
    })
    expect(bad.status).toBe(400)
  })

  it('accepts part_switched and refuses a part that is not an instrument', async () => {
    const event = (to: string) => ({
      name: 'part_switched',
      props: { from: 'guitar', to, song_ready: true },
    })
    const sent = await alice.request('POST', '/v1/events', { events: [event('bass')] })
    expect(sent.status).toBe(204)
    const refused = await alice.request('POST', '/v1/events', { events: [event('kazoo')] })
    expect(refused.status).toBe(400)
  })
})
