import type { AnalysisType } from '@splitune/contracts'
import type { QueryClient } from '@tanstack/react-query'
import Uppy from '@uppy/core'
import type { Body } from '@uppy/core/utils'
import type { z } from 'zod'
import { client, errorCode, errorData, orpc } from '@/lib/api'
import { reloadMe } from '@/lib/reload-me'
import { track } from '@/lib/track'
import { hashFile } from './hash'
import { keepLocalFile } from './local-files'
import {
  type PartStore,
  SplituneUploader,
  UploadAbortedError,
  type UploadMeta,
} from './splitune-uploader'
import { createUploadDb, type PendingUpload } from './upload-db'
import { useUploads } from './upload-store'

// Import a file or recording (13 §2). No part is asked for (29 §6): the analysis works out
// every part. Uploads interrupted by a reload resume from IndexedDB (resumePendingUploads).

export type ImportRequest = {
  file: File
  fileSha256: string
  title: string
  /** "Artist (optional)" in Add song. */
  artist?: string | undefined
  sourceKind: 'upload' | 'recording'
  type: z.infer<typeof AnalysisType>
  /** "Add anyway" after the duplicate notice. */
  allowDuplicate?: boolean
}

/** The file picked to resume an upload isn't the one it started with. */
export class DifferentFileError extends Error {}

export class DuplicateSongError extends Error {
  readonly songId: string

  constructor(songId: string) {
    super('duplicate upload')
    this.songId = songId
  }
}

const resumeStore = createUploadDb()
const initialUrls = new Map<string, { n: number; url: string }[]>()
let uppy: Uppy<UploadMeta, Body> | undefined
let queryClient: QueryClient | undefined
// The uploads this page knows, always current. IndexedDB mirrors them for the next page load; a
// browser without it only loses that.
const records = new Map<string, PendingUpload>()
// Recordings vs files for product events (16 §2); an upload resumed after a reload counts as a file.
const recordings = new Set<string>()

/** How long the server keeps an unfinished upload (03 "Retention"). */
const KEPT_FOR_MS = 7 * 24 * 3600 * 1000

const bytesBucket = (bytes: number) =>
  bytes < 10e6 ? 'lt_10mb' : bytes < 50e6 ? 'lt_50mb' : bytes < 200e6 ? 'lt_200mb' : 'gte_200mb'

function uploadEvent(record: PendingUpload, name: 'upload_completed' | 'upload_started') {
  const source = recordings.has(record.uploadId) ? 'recording' : 'file'
  track(name, { source, bytes_bucket: bytesBucket(record.bytes) })
}

const recordOf = (songId: string) => [...records.values()].find((r) => r.songId === songId)

const partCount = (record: PendingUpload) => Math.ceil(record.bytes / record.partSize)

const sentBytes = (record: PendingUpload) =>
  record.parts.reduce(
    (sum, part) => sum + Math.min(record.partSize, record.bytes - (part.n - 1) * record.partSize),
    0,
  )

// Storing the file can fail (quota; Safari private browsing refuses blobs in IndexedDB): the
// record is kept without it, and after a reload the learner picks the same file again.
async function save(record: PendingUpload) {
  records.set(record.uploadId, record)
  await resumeStore
    .put(record)
    .catch(() => resumeStore.put({ ...record, file: undefined }).catch(() => undefined))
}

async function forget(record: PendingUpload) {
  records.delete(record.uploadId)
  recordings.delete(record.uploadId)
  await resumeStore.delete(record.uploadId).catch(() => undefined)
}

const partStore: PartStore = {
  parts: (uploadId) => records.get(uploadId)?.parts ?? [],
  add(uploadId, part) {
    const record = records.get(uploadId)
    if (!record) return
    const parts = [...record.parts.filter((p) => p.n !== part.n), part]
    records.set(uploadId, { ...record, parts })
    void resumeStore.addPart(uploadId, part).catch(() => undefined)
  },
}

async function refreshSong(songId: string) {
  await queryClient?.invalidateQueries({
    queryKey: orpc.songs.get.queryKey({ input: { id: songId } }),
  })
  await queryClient?.invalidateQueries({ queryKey: orpc.songs.list.key() })
}

// The transfer in progress of each upload, settled by Uppy's events.
const transfers = new Map<
  string,
  { fileId: string; done: () => void; failed: (error: unknown) => void }
>()

function uploader(): Uppy<UploadMeta, Body> {
  if (uppy) return uppy
  const instance = new Uppy<UploadMeta, Body>({
    autoProceed: false,
    allowMultipleUploadBatches: true,
  })
  instance.use(SplituneUploader, { api: client, store: partStore, initialUrls })
  instance.on('upload-progress', (file, progress) => {
    const record = file && records.get(file.meta.uploadId)
    if (!record) return
    useUploads.getState().patch(record.songId, {
      phase: 'uploading',
      bytesUploaded: progress.bytesUploaded,
      bytesTotal: progress.bytesTotal ?? record.bytes,
    })
  })
  instance.on('upload-success', (file) => {
    if (!file) return
    instance.removeFile(file.id)
    transfers.get(file.meta.uploadId)?.done()
  })
  instance.on('upload-error', (file, error) => {
    if (!file) return
    instance.removeFile(file.id)
    transfers.get(file.meta.uploadId)?.failed(error)
  })
  uppy = instance
  return instance
}

/** The Query client to refresh once uploads finish (set once from the app root). */
export function connectUploads(client: QueryClient) {
  queryClient = client
}

/** Sends the parts still missing. */
async function transfer(record: PendingUpload, file: File) {
  keepLocalFile(record.songId, file)
  useUploads
    .getState()
    .patch(record.songId, { phase: navigator.onLine ? 'uploading' : 'waiting_online' })
  const instance = uploader()
  try {
    await new Promise<void>((done, failed) => {
      const fileId = instance.addFile({
        name: file.name || record.title,
        type: file.type,
        data: file,
        source: record.uploadId,
        meta: { uploadId: record.uploadId, partSize: record.partSize },
      })
      transfers.set(record.uploadId, { fileId, done, failed })
      instance.upload().catch(failed)
    })
  } finally {
    transfers.delete(record.uploadId)
  }
}

/** Puts the parts together. The server answers the same however often it is asked. */
async function complete(record: PendingUpload) {
  useUploads.getState().patch(record.songId, {
    phase: 'completing',
    bytesUploaded: record.bytes,
  })
  const parts = [...record.parts].sort((a, b) => a.n - b.n)
  try {
    await client.uploads.complete({ id: record.uploadId, parts })
  } catch (error) {
    // Storage refused the parts themselves: only sending them again can help.
    if (errorCode(error) === 'invalid_input') await save({ ...record, parts: [] })
    throw error
  }
  // Cancelled while the server was putting it together.
  const current = records.get(record.uploadId)
  if (!current || current.cancelled) return
  // The file is in: the copy kept to resume it is not needed any more.
  await save({ ...record, completed: true, file: undefined })
  uploadEvent(record, 'upload_completed')
}

async function startAnalysis(record: PendingUpload) {
  const store = useUploads.getState()
  store.patch(record.songId, { phase: 'starting_analysis', bytesUploaded: record.bytes })
  const accepted = await client.analyses.create({ song_id: record.songId, type: record.type })
  store.patch(record.songId, { phase: 'done', analysisId: accepted.analysis_id })
  await forget(record)
  await refreshSong(record.songId)
  // The new analysis used an allowance: the meter follows.
  if (queryClient) await reloadMe(queryClient)
}

/** Says why an upload stopped, and keeps what a retry needs. */
async function stopped(uploadId: string, error: unknown) {
  const record = records.get(uploadId)
  if (!record || record.cancelled) return
  const code = errorCode(error)
  if (code === 'not_found') {
    // Its song was deleted, here or on another device.
    await forget(record)
    useUploads.getState().remove(record.songId)
    return refreshSong(record.songId)
  }
  const { reason } = errorData(error)
  if (reason === 'upload_expired') return expire(record)
  if (!record.completed) {
    track('upload_failed', {
      source: recordings.has(uploadId) ? 'recording' : 'file',
      bytes_bucket: bytesBucket(record.bytes),
      error_code: code ?? 'upload_failed',
    })
  }
  useUploads.getState().patch(record.songId, {
    phase: 'failed',
    errorCode: code ?? (record.completed ? 'analysis_request_failed' : 'upload_failed'),
    errorData: errorData(error),
  })
  if (record.completed) await refreshSong(record.songId)
}

async function expire(record: PendingUpload) {
  await save({ ...record, parts: [], file: undefined, expired: true })
  useUploads.getState().patch(record.songId, { phase: 'expired', bytesUploaded: 0 })
}

/**
 * Runs `work` while no other tab works on this upload (13 §2 "Resume"): two tabs opened after a
 * restart would otherwise both send it. Without Web Locks (24 §3) each tab goes ahead.
 */
async function alone(uploadId: string, work: () => Promise<void>) {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks) return work()
  const name = `splitune-upload:${uploadId}`
  let mine = false
  await locks.request(name, { ifAvailable: true }, async (lock) => {
    if (!lock) return
    mine = true
    await work()
  })
  if (mine) return
  const record = records.get(uploadId)
  if (record) useUploads.getState().patch(record.songId, { phase: 'elsewhere' })
  await locks.request(name, async () => {
    // The other tab finished, was closed or gave up: what it left behind says which.
    const left = await resumeStore.get(uploadId).catch(() => undefined)
    if (left) {
      records.set(uploadId, left)
      return work()
    }
    records.delete(uploadId)
    if (!record) return
    useUploads.getState().remove(record.songId)
    await refreshSong(record.songId)
  })
}

const working = new Set<string>()

/** Takes an upload from wherever it stopped to its analysis. Never throws: the song says why. */
async function carryOn(uploadId: string) {
  if (working.has(uploadId)) return
  working.add(uploadId)
  const now = () => {
    const record = records.get(uploadId)
    if (!record || record.cancelled) throw new UploadAbortedError()
    return record
  }
  try {
    await alone(uploadId, async () => {
      if (!now().completed) {
        const { file, parts, songId } = now()
        if (parts.length < partCount(now())) {
          if (!file) return useUploads.getState().patch(songId, { phase: 'needs_file' })
          await transfer(now(), file)
        }
        await complete(now())
      }
      await startAnalysis(now())
    })
  } catch (error) {
    await stopped(uploadId, error)
  } finally {
    working.delete(uploadId)
  }
}

const createTarget = (
  { songId, title, fileSha256 }: Pick<PendingUpload, 'songId' | 'title' | 'fileSha256'>,
  file: File,
  allowDuplicate: boolean,
) =>
  client.uploads.create({
    song_id: songId,
    filename: file.name || title,
    bytes: file.size,
    mime: file.type || 'application/octet-stream',
    file_sha256: fileSha256,
    ...(allowDuplicate ? { allow_duplicate: true } : {}),
  })

/** Keeps an upload the server has just opened and starts sending it. */
async function begin(
  target: { upload_id: string; part_size: number; parts: { n: number; url: string }[] },
  file: File,
  song: Pick<PendingUpload, 'songId' | 'title' | 'type' | 'fileSha256'>,
) {
  const record: PendingUpload = {
    ...song,
    uploadId: target.upload_id,
    bytes: file.size,
    partSize: target.part_size,
    parts: [],
    file,
    createdAt: Date.now(),
  }
  await save(record)
  initialUrls.set(record.uploadId, target.parts)
  useUploads.getState().upsert(record.songId, {
    title: record.title,
    phase: navigator.onLine ? 'uploading' : 'waiting_online',
    bytesUploaded: 0,
    bytesTotal: file.size,
    errorCode: undefined,
    errorData: undefined,
  })
  return record
}

/** Creates the song and its upload; the transfer continues in the background. Returns the song. */
export async function startImport(request: ImportRequest): Promise<string> {
  const { file, title, type, fileSha256 } = request
  const { song_id: songId } = await client.songs.create({
    title,
    ...(request.artist ? { artist: request.artist } : {}),
    source_kind: request.sourceKind,
  })
  // A song without a file is of no use to anyone: it goes when its upload can't be opened.
  const discardSong = () => client.songs.delete({ id: songId }).catch(() => undefined)
  const song = { songId, title, type, fileSha256 }
  let target: Awaited<ReturnType<typeof createTarget>>
  try {
    target = await createTarget(song, file, request.allowDuplicate ?? false)
  } catch (error) {
    await discardSong()
    throw error
  }
  if ('duplicate_of_song_id' in target) {
    await discardSong()
    throw new DuplicateSongError(target.duplicate_of_song_id)
  }
  const record = await begin(target, file, song)
  if (request.sourceKind === 'recording') recordings.add(record.uploadId)
  uploadEvent(record, 'upload_started')
  void carryOn(record.uploadId)
  return songId
}

let resumed = false

/** Continues uploads a previous page left unfinished (once per page). */
export async function resumePendingUploads(): Promise<void> {
  if (resumed || typeof indexedDB === 'undefined') return
  resumed = true
  const pending = await resumeStore.all().catch(() => [] as PendingUpload[])
  // Each on its own: one that can't go on never holds up the others.
  await Promise.all(pending.map((record) => resume(record).catch(() => undefined)))
}

async function resume(record: PendingUpload) {
  // This page already has it (an import started while the list was being read).
  if (records.has(record.uploadId)) return
  records.set(record.uploadId, record)
  if (record.cancelled) return finishCancel(record)
  useUploads.getState().upsert(record.songId, {
    title: record.title,
    phase: record.file && !navigator.onLine ? 'waiting_online' : 'uploading',
    bytesUploaded: record.completed ? record.bytes : sentBytes(record),
    bytesTotal: record.bytes,
  })
  const old = !record.completed && Date.now() - record.createdAt > KEPT_FOR_MS
  if (!old && !record.expired) return carryOn(record.uploadId)
  await expire(record)
  // Its song may be long gone, or have been given its file on another device.
  try {
    const song = await client.songs.get({ id: record.songId })
    if (song.latest_analysis === null) return
  } catch (error) {
    if (errorCode(error) !== 'not_found') return
  }
  await forget(record)
  useUploads.getState().remove(record.songId)
}

/** Continues an upload whose file the browser couldn't keep, once the learner picks it again; one
 * that is too old to continue is sent again from the start. */
export async function resumeWithFile(songId: string, file: File): Promise<void> {
  const record = recordOf(songId)
  if (!record) return
  if (record.expired) {
    const { title, type } = record
    const song = { songId, title, type, fileSha256: await hashFile(file) }
    const target = await createTarget(song, file, true)
    if ('duplicate_of_song_id' in target) return
    const next = await begin(target, file, song)
    await forget(record)
    void carryOn(next.uploadId)
    return
  }
  if (file.size !== record.bytes || (await hashFile(file)) !== record.fileSha256) {
    throw new DifferentFileError('not the file this upload started with')
  }
  await save({ ...record, file })
  void carryOn(record.uploadId)
}

/** Goes on with a failed upload or analysis request of this song, from the step that failed. */
export async function retryUpload(songId: string): Promise<void> {
  const record = recordOf(songId)
  if (record) await carryOn(record.uploadId)
}

/**
 * Stops sending the song's file and removes the song, whose only content it was; the server drops
 * the parts it has (04 "Uploads"). With no connection the song goes as soon as there is one.
 */
export async function cancelUpload(songId: string): Promise<void> {
  const record = recordOf(songId)
  if (!record) return
  const cancelled = { ...record, cancelled: true, file: undefined }
  await save(cancelled)
  const sending = transfers.get(record.uploadId)
  if (sending) uppy?.getPlugin<SplituneUploader>('SplituneUploader')?.abort(sending.fileId)
  useUploads.getState().remove(songId)
  await finishCancel(cancelled)
}

/** The song is gone from the server, or nothing here is uploading it any more. */
export async function forgetUpload(songId: string): Promise<void> {
  const record = recordOf(songId)
  if (!record) return
  records.set(record.uploadId, { ...record, cancelled: true })
  const sending = transfers.get(record.uploadId)
  if (sending) uppy?.getPlugin<SplituneUploader>('SplituneUploader')?.abort(sending.fileId)
  useUploads.getState().remove(songId)
  await forget(record)
}

async function finishCancel(record: PendingUpload) {
  try {
    await client.songs.delete({ id: record.songId })
  } catch (error) {
    if (errorCode(error) !== 'not_found') {
      // Still to do: tried again when the connection returns, or on the next visit.
      window.addEventListener('online', () => void finishCancel(record), { once: true })
      return
    }
  }
  await forget(record)
  await refreshSong(record.songId)
}
