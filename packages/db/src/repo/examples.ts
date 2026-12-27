import { and, eq, max } from 'drizzle-orm'
import { type Database, withUser } from '../client.ts'
import { analyses, artefacts, loopClips, songs, users } from '../schema/index.ts'
import type { Analysis } from './analyses.ts'
import type { NewLoopClip } from './loops.ts'
import type { Song } from './songs.ts'

type ArtefactRow = typeof artefacts.$inferSelect

// An example song as the account gets it (03 "Example songs"): a lightweight song with a finished
// analysis whose artefact rows point at the shared objects under assets/examples/ (the RLS policy
// artefacts_example_insert allows nothing else).
export interface ExampleCopy {
  title: string
  artist: string | null
  instrument: Song['instrument']
  durationS: number
  audioHash: string
  analysis: Pick<
    Analysis,
    | 'pipelineVersion'
    | 'configProfile'
    | 'recommendedView'
    | 'partViews'
    | 'idempotencyKey'
    | 'finishedAt'
  >
  artefacts: Pick<
    ArtefactRow,
    'kind' | 'version' | 'objectKey' | 'bytes' | 'sha256' | 'modelRefs'
  >[]
}

export interface ClaimedExample {
  song: Song
  // Latest artefact id per kind of the example's analysis (corrections attach to these); of the
  // song's latest analysis when the song is the user's own upload of the recording.
  artefactIds: Map<string, string>
  created: boolean
}

// The system user owns the example songs' own analyses while `pnpm examples:build` runs them
// (03 "Notes"; `pnpm seed` creates it too).
export const SYSTEM_USER = {
  id: 'system',
  email: 'system@splitune.localhost',
  displayName: 'Splitune',
}

export function examplesRepo(db: Database) {
  return {
    // Creates the system user if this database doesn't have it yet (as the table owner: users
    // are otherwise created by Better Auth).
    ensureSystemUser: async () => {
      await db.insert(users).values(SYSTEM_USER).onConflictDoNothing({ target: users.id })
      return SYSTEM_USER.id
    },

    // Idempotent: the song is found again by (user, audio_hash), the songs table's dedupe key, and
    // the example's analysis by its idempotency key, so a second claim reuses both. Two examples
    // can be parts of one recording (29 §4): the second one claimed adds its analysis to the same
    // example song and puts the song on its part. The user's own upload of the recording is left
    // as it is. Loops keep the ids the device gave them; ids already stored are skipped.
    // `playerState` applies only to a new song, never over one the user has practised since.
    claim: (
      userId: string,
      copy: ExampleCopy,
      progress: { playerState: Song['playerState']; loops: (NewLoopClip & { id: string })[] },
    ) =>
      withUser(db, userId, async (tx): Promise<ClaimedExample> => {
        const [existing] = await tx
          .select()
          .from(songs)
          .where(and(eq(songs.userId, userId), eq(songs.audioHash, copy.audioHash)))
        const now = new Date()
        let song = existing
        if (!song) {
          const [inserted] = await tx
            .insert(songs)
            .values({
              userId,
              title: copy.title,
              artist: copy.artist,
              sourceKind: 'example',
              instrument: copy.instrument,
              durationS: copy.durationS,
              audioHash: copy.audioHash,
              status: 'ready',
              lastOpenedAt: now,
              playerState: progress.playerState,
            })
            .returning()
          song = inserted as Song
        }
        const ofSong = and(eq(analyses.userId, userId), eq(analyses.songId, song.id))
        const [claimed] = await tx
          .select({ id: analyses.id })
          .from(analyses)
          .where(and(ofSong, eq(analyses.idempotencyKey, copy.analysis.idempotencyKey)))
        const [last] = await tx
          .select({ version: max(analyses.version) })
          .from(analyses)
          .where(ofSong)
        let analysisId = claimed?.id
        if (analysisId === undefined && song.sourceKind === 'example') {
          const [analysis] = await tx
            .insert(analyses)
            .values({
              userId,
              songId: song.id,
              version: (last?.version ?? 0) + 1,
              pipelineVersion: copy.analysis.pipelineVersion,
              configProfile: copy.analysis.configProfile,
              requestedInstrument: null,
              analysisType: 'full',
              status: 'done',
              progress: 1,
              idempotencyKey: copy.analysis.idempotencyKey,
              recommendedView: copy.analysis.recommendedView,
              partViews: copy.analysis.partViews,
              finishedAt: copy.analysis.finishedAt ?? now,
            })
            .returning({ id: analyses.id })
          analysisId = (analysis as { id: string }).id
          await tx.insert(artefacts).values(
            copy.artefacts.map((a) => ({
              ...a,
              userId,
              analysisId: analysisId as string,
              // Shared objects: never swept with the user's stems.
              expiresAt: null,
            })),
          )
          if (song.instrument !== copy.instrument) {
            const [moved] = await tx
              .update(songs)
              .set({ instrument: copy.instrument })
              .where(and(eq(songs.userId, userId), eq(songs.id, song.id)))
              .returning()
            song = moved as Song
          }
        }
        if (analysisId === undefined) {
          const [latest] = await tx
            .select({ id: analyses.id })
            .from(analyses)
            .where(and(ofSong, eq(analyses.version, last?.version ?? 0)))
          analysisId = latest?.id
        }
        const artefactRows =
          analysisId === undefined
            ? []
            : await tx
                .select()
                .from(artefacts)
                .where(and(eq(artefacts.userId, userId), eq(artefacts.analysisId, analysisId)))
        const songId = song.id
        if (progress.loops.length > 0) {
          await tx
            .insert(loopClips)
            .values(progress.loops.map((loop) => ({ ...loop, userId, songId })))
            .onConflictDoNothing({ target: loopClips.id })
        }
        const latestByKind = new Map<string, ArtefactRow>()
        for (const row of artefactRows) {
          const best = latestByKind.get(row.kind)
          if (!best || row.version > best.version) latestByKind.set(row.kind, row)
        }
        return {
          song,
          artefactIds: new Map([...latestByKind].map(([kind, row]) => [kind, row.id])),
          created: !existing,
        }
      }),
  }
}
