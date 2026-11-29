import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import {
  analyses,
  artefacts,
  createDb,
  type Database,
  jobs,
  loopClips,
  practiceAttempts,
  practiceSessions,
  songs,
  uploads,
  users,
} from '../src/index.ts'
import { MIGRATIONS_DIR, runMigrations } from '../src/migrate.ts'

// Migration 0018 (29 §4): songs sharing (user_id, audio_hash) become one before the unique key
// changes. A database of its own, migrated to 0017, is seeded with duplicates and then migrated.

const MERGE_TAG = '0018_song_identity_and_part_state'
const name = `splitune_merge_${randomUUID().replaceAll('-', '').slice(0, 12)}`
const admin = new pg.Client({ connectionString: inject('databaseUrl') })
let db: Database
let url: string

const HASH = 'a'.repeat(64)
const OTHER_HASH = 'e'.repeat(64)
const day = (d: number) => new Date(`2026-11-${String(d).padStart(2, '0')}T00:00:00Z`)
const id = {
  alice: `u${randomUUID().slice(0, 8)}`,
  bob: `u${randomUUID().slice(0, 8)}`,
  guitar: randomUUID(),
  bass: randomUUID(),
  piano: randomUUID(),
  single: randomUUID(),
  unhashedA: randomUUID(),
  unhashedB: randomUUID(),
  bobs: randomUUID(),
  bobsFailed: randomUUID(),
  bobsReady: randomUUID(),
  upload: randomUUID(),
  analysis: randomUUID(),
  keptAnalysis: randomUUID(),
  clip: randomUUID(),
  keptClip: randomUUID(),
  session: randomUUID(),
  keptSession: randomUUID(),
}

// The migrations before 0018, as a folder drizzle can apply.
function migrationsBeforeMerge(): string {
  const dir = mkdtempSync(join(tmpdir(), 'splitune-merge-'))
  cpSync(MIGRATIONS_DIR, dir, { recursive: true })
  const journalPath = join(dir, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] }
  const at = journal.entries.findIndex((entry) => entry.tag === MERGE_TAG)
  if (at < 0) throw new Error(`no migration ${MERGE_TAG}`)
  journal.entries = journal.entries.slice(0, at)
  writeFileSync(journalPath, JSON.stringify(journal))
  return dir
}

async function seed() {
  await db.insert(users).values(
    [id.alice, id.bob].map((userId) => ({
      id: userId,
      email: `${userId}@test.splitune.localhost`,
    })),
  )
  const song = (songId: string, userId: string, values: Partial<typeof songs.$inferInsert>) => ({
    id: songId,
    userId,
    title: 'Song',
    sourceKind: 'upload' as const,
    instrument: 'guitar' as const,
    ...values,
  })
  await db.insert(songs).values([
    // One audio three times: bass was opened last, piano never.
    song(id.guitar, id.alice, { audioHash: HASH, lastOpenedAt: day(5), createdAt: day(1) }),
    song(id.bass, id.alice, {
      audioHash: HASH,
      instrument: 'bass',
      lastOpenedAt: day(9),
      createdAt: day(2),
    }),
    song(id.piano, id.alice, { audioHash: HASH, instrument: 'piano', createdAt: day(3) }),
    // Not duplicates: another audio, no audio yet (twice), another user's copy of the audio.
    song(id.single, id.alice, { audioHash: 'b'.repeat(64) }),
    song(id.unhashedA, id.alice, {}),
    song(id.unhashedB, id.alice, {}),
    song(id.bobs, id.bob, { audioHash: HASH }),
    // A song that can be practised stays before one opened later that cannot.
    song(id.bobsFailed, id.bob, { audioHash: OTHER_HASH, status: 'failed', lastOpenedAt: day(9) }),
    song(id.bobsReady, id.bob, { audioHash: OTHER_HASH, instrument: 'bass', status: 'ready' }),
  ])
  await db.insert(uploads).values({
    id: id.upload,
    userId: id.alice,
    songId: id.guitar,
    objectKey: `u/${id.alice}/raw/${id.upload}/source.mp3`,
    bytes: 10,
    mime: 'audio/mpeg',
    fileSha256: 'c'.repeat(64),
    status: 'uploaded',
    expiresAt: day(30),
  })
  const analysis = (analysisId: string, songId: string) => ({
    id: analysisId,
    userId: id.alice,
    songId,
    version: 1,
    pipelineVersion: 'test',
    configProfile: 'personal',
    requestedInstrument: 'guitar' as const,
    analysisType: 'full' as const,
    status: 'done' as const,
    idempotencyKey: randomUUID(),
  })
  await db
    .insert(analyses)
    .values([analysis(id.analysis, id.guitar), analysis(id.keptAnalysis, id.bass)])
  await db.insert(artefacts).values({
    userId: id.alice,
    analysisId: id.analysis,
    kind: 'beats',
    version: 1,
    objectKey: `u/${id.alice}/a/${id.analysis}/v1/beats.json`,
    bytes: 10,
    sha256: 'd'.repeat(64),
    modelRefs: [],
  })
  const clip = (clipId: string, songId: string) => ({
    id: clipId,
    userId: id.alice,
    songId,
    startBar: 0,
    endBar: 1,
    endBeat: 4,
    startS: 0,
    endS: 2.4,
    bestCleanTempoPct: 80,
  })
  await db.insert(loopClips).values([clip(id.clip, id.guitar), clip(id.keptClip, id.bass)])
  // practice_sessions has no `instrument` column yet, so the rows are written as SQL.
  for (const [sessionId, songId] of [
    [id.session, id.guitar],
    [id.keptSession, id.bass],
  ]) {
    await db.execute(sql`
      insert into practice_sessions (id, user_id, song_id, started_at, client_session_id)
      values (${sessionId}, ${id.alice}, ${songId}, ${day(6).toISOString()}, ${randomUUID()})`)
  }
  await db.insert(practiceAttempts).values({
    userId: id.alice,
    sessionId: id.session,
    loopClipId: id.clip,
    tempoPct: 80,
    outcome: 'clean',
    at: day(6),
    clientAttemptId: randomUUID(),
  })
}

beforeAll(async () => {
  await admin.connect()
  await admin.query(`create database ${admin.escapeIdentifier(name)}`)
  const target = new URL(inject('databaseUrl'))
  target.pathname = `/${name}`
  url = target.toString()
  db = createDb({ url, max: 2 })
  const before = migrationsBeforeMerge()
  try {
    await migrate(db, { migrationsFolder: before })
  } finally {
    rmSync(before, { recursive: true, force: true })
  }
  await seed()
  await runMigrations(url)
})

afterAll(async () => {
  await db.$client.end()
  await admin.query(`drop database ${admin.escapeIdentifier(name)} with (force)`)
  await admin.end()
})

describe('migration 0018: one song per audio', () => {
  it('keeps the practisable song opened last and leaves songs that are no duplicates', async () => {
    const left = await db.select({ id: songs.id }).from(songs)
    expect(left.map((s) => s.id).sort()).toEqual(
      [id.bass, id.single, id.unhashedA, id.unhashedB, id.bobs, id.bobsReady].sort(),
    )
    const [kept] = await db.select().from(songs).where(eq(songs.id, id.bass))
    expect(kept).toMatchObject({ instrument: 'bass', audioHash: HASH })
  })

  it("moves the deleted songs' clips and sessions to the kept song, with their attempts", async () => {
    const clips = await db.select().from(loopClips).where(eq(loopClips.songId, id.bass))
    expect(clips.map((c) => c.id).sort()).toEqual([id.clip, id.keptClip].sort())
    expect(clips.every((c) => c.bestCleanTempoPct === 80)).toBe(true)

    const sessions = await db
      .select()
      .from(practiceSessions)
      .where(eq(practiceSessions.songId, id.bass))
    // A moved session keeps the part it was practised on; the kept song's own stay unset.
    expect(Object.fromEntries(sessions.map((s) => [s.id, s.instrument]))).toEqual({
      [id.session]: 'guitar',
      [id.keptSession]: null,
    })
    const attempts = await db.select().from(practiceAttempts)
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ sessionId: id.session, loopClipId: id.clip })
  })

  it("deletes the other songs' rows and queues their objects for the node worker", async () => {
    expect(await db.select().from(uploads)).toEqual([])
    expect((await db.select({ id: analyses.id }).from(analyses)).map((a) => a.id)).toEqual([
      id.keptAnalysis,
    ])
    expect(await db.select().from(artefacts)).toEqual([])

    const cleanup = await db.select().from(jobs).where(eq(jobs.kind, 'delete_prefix'))
    // Now and once more later, as songs.delete does; the song without objects needs neither.
    expect(cleanup).toHaveLength(2)
    for (const job of cleanup) {
      expect(job).toMatchObject({ runner: 'node', status: 'queued', analysisId: null })
      const payload = job.payload as { user_id: string; prefixes: string[] }
      expect(payload.user_id).toBe(id.alice)
      expect([...payload.prefixes].sort()).toEqual(
        [`u/${id.alice}/raw/${id.upload}/`, `u/${id.alice}/a/${id.analysis}/`].sort(),
      )
    }
    const [first, second] = cleanup.map((job) => job.runAfter.getTime()).sort((a, b) => a - b)
    expect((second as number) - (first as number)).toBe(30 * 60 * 1000)
  })

  it('then holds one song per user and audio', async () => {
    const insert = (userId: string, instrument: 'guitar' | 'piano') =>
      db.insert(songs).values({
        userId,
        title: 'Again',
        sourceKind: 'upload',
        instrument,
        audioHash: HASH,
      })
    await expect(insert(id.alice, 'piano')).rejects.toMatchObject({
      cause: { constraint: 'songs_user_audio_key' },
    })
    await expect(insert(id.bob, 'piano')).rejects.toMatchObject({
      cause: { constraint: 'songs_user_audio_key' },
    })
    const carol = `u${randomUUID().slice(0, 8)}`
    await db.insert(users).values({ id: carol, email: `${carol}@test.splitune.localhost` })
    await insert(carol, 'guitar')
  })
})
