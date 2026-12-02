import { randomUUID } from 'node:crypto'
import { artefactKey, rawUploadKey } from '@splitune/storage'
import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  type Caller,
  caller,
  createTestApi,
  sha256Hex,
  signIn,
  subscribePlus,
  userIdOf,
} from './helpers.ts'

// GET /v1/songs/{id} names the finished analysis a song can still be practised on while a newer
// one has not finished (29 §6: "Find the other parts", Analyse again). Its own user: the analyses
// it starts don't count against the limits other test files measure.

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

interface Detail {
  latest_analysis: { id: string } | null
  finished_analysis: { id: string; artefacts: { id: string }[] } | null
}

it('names the finished analysis on the song while a newer one has not finished', async () => {
  const created = await alice.request('POST', '/v1/songs', {
    instrument: 'guitar',
    source_kind: 'upload',
  })
  const { song_id: songId } = (await created.json()) as { song_id: string }
  const uploadId = randomUUID()
  await sql(
    `insert into uploads (id, user_id, song_id, object_key, bytes, mime, file_sha256, status, expires_at)
     values ($1, $2, $3, $4, 10, 'audio/mpeg', $5, 'uploaded', now() + interval '7 days')`,
    [uploadId, aliceId, songId, rawUploadKey(aliceId, uploadId, 'song.mp3'), sha256Hex(uploadId)],
  )
  const analysed = await alice.request('POST', '/v1/analyses', { song_id: songId, type: 'lite' })
  expect(analysed.status).toBe(202)
  const { analysis_id: first } = (await analysed.json()) as { analysis_id: string }
  const { rows } = await sql(
    `insert into artefacts (user_id, analysis_id, kind, version, object_key, bytes, sha256, model_refs)
     values ($1, $2, 'beats', 1, $3, 2, $4, '[]') returning id`,
    [aliceId, first, artefactKey(aliceId, first, 1, 'beats.json'), sha256Hex('beats')],
  )
  const beatsId = (rows[0] as { id: string }).id
  const song = async () =>
    (await (await alice.request('GET', `/v1/songs/${songId}`)).json()) as Detail

  // Still running, and nothing finished before it.
  expect((await song()).finished_analysis).toBeNull()
  await sql("update analyses set status = 'done' where id = $1", [first])
  // The latest analysis is the finished one: it isn't named twice.
  expect((await song()).finished_analysis).toBeNull()

  const again = await alice.request('POST', `/v1/analyses/${first}/rerun`)
  expect(again.status).toBe(202)
  const { analysis_id: second } = (await again.json()) as { analysis_id: string }
  const during = await song()
  expect(during.latest_analysis?.id).toBe(second)
  expect(during.finished_analysis?.id).toBe(first)
  expect(during.finished_analysis?.artefacts.map((a) => a.id)).toEqual([beatsId])

  // A run that failed leaves the song on its finished analysis; one that finished takes over.
  await sql("update analyses set status = 'failed' where id = $1", [second])
  expect((await song()).finished_analysis?.id).toBe(first)
  await sql("update analyses set status = 'partial' where id = $1", [second])
  expect((await song()).finished_analysis).toBeNull()
})
