import { and, desc, eq, gte, inArray, isNotNull, ne, or, sql } from 'drizzle-orm'
import { type Database, withUser } from '../client.ts'
import { uploads } from '../schema/index.ts'

export type Upload = typeof uploads.$inferSelect
export type NewUpload = Omit<typeof uploads.$inferInsert, 'userId' | 'createdAt'>
export type UploadPatch = Partial<
  Pick<
    Upload,
    | 'songId'
    | 'status'
    | 'rejectReason'
    | 'container'
    | 'codec'
    | 'durationS'
    | 'multipartUploadId'
    | 'partSize'
  >
>

export function uploadsRepo(db: Database) {
  return {
    create: (userId: string, input: NewUpload) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .insert(uploads)
          .values({ ...input, userId })
          .returning()
        return row as Upload
      }),

    // Creates the upload unless another song of the user already has these bytes: a completed
    // upload, or one still in progress that started at or after `pendingSince`. One advisory lock
    // per user and file makes the check and the insert one step, so two imports of the same file
    // started together make one song (29 §5); the other gets the first one's upload back.
    createUnlessDuplicate: (
      userId: string,
      input: NewUpload & { songId: string },
      pendingSince: Date,
    ) =>
      withUser(db, userId, async (tx): Promise<{ upload: Upload } | { duplicate: Upload }> => {
        const lock = `upload:${userId}:${input.fileSha256}`
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`)
        const [duplicate] = await tx
          .select()
          .from(uploads)
          .where(
            and(
              eq(uploads.userId, userId),
              eq(uploads.fileSha256, input.fileSha256),
              isNotNull(uploads.songId),
              ne(uploads.songId, input.songId),
              or(
                inArray(uploads.status, ['uploaded', 'validated']),
                and(eq(uploads.status, 'pending'), gte(uploads.createdAt, pendingSince)),
              ),
            ),
          )
          .orderBy(desc(uploads.createdAt))
          .limit(1)
        if (duplicate) return { duplicate }
        const [row] = await tx
          .insert(uploads)
          .values({ ...input, userId })
          .returning()
        return { upload: row as Upload }
      }),

    get: (userId: string, uploadId: string) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .select()
          .from(uploads)
          .where(and(eq(uploads.userId, userId), eq(uploads.id, uploadId)))
        return row
      }),

    // A song's uploads that storage still holds open as multipart uploads: deleting the song has
    // to abort them, because the bucket has no lifecycle rule that would (25 §1).
    pendingOf: (userId: string, songId: string) =>
      withUser(db, userId, (tx) =>
        tx
          .select()
          .from(uploads)
          .where(
            and(
              eq(uploads.userId, userId),
              eq(uploads.songId, songId),
              eq(uploads.status, 'pending'),
              isNotNull(uploads.multipartUploadId),
            ),
          ),
      ),

    // Instant "you already have this file" check before uploading (03 "Keys"): the latest
    // completed upload of these bytes that still belongs to a song.
    findByFileSha256: (userId: string, fileSha256: string) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .select()
          .from(uploads)
          .where(
            and(
              eq(uploads.userId, userId),
              eq(uploads.fileSha256, fileSha256),
              inArray(uploads.status, ['uploaded', 'validated']),
              isNotNull(uploads.songId),
            ),
          )
          .orderBy(desc(uploads.createdAt))
          .limit(1)
        return row
      }),

    update: (userId: string, uploadId: string, patch: UploadPatch) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .update(uploads)
          .set(patch)
          .where(and(eq(uploads.userId, userId), eq(uploads.id, uploadId)))
          .returning()
        return row
      }),

    // Compare-and-set on status: applies `patch` only while the upload is still in `from`, so two
    // concurrent completes (or a complete racing an abort) cannot both win. Undefined if not.
    transition: (userId: string, uploadId: string, from: Upload['status'], patch: UploadPatch) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .update(uploads)
          .set(patch)
          .where(
            and(eq(uploads.userId, userId), eq(uploads.id, uploadId), eq(uploads.status, from)),
          )
          .returning()
        return row
      }),
  }
}
