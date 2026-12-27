// pnpm examples:build [--only <id> …] [--refresh] — builds the example songs of songs.ts (13 §1):
// each is imported from its link and analysed with the full pipeline as the system user; what
// practice reads is copied into the bucket under assets/examples/{id}/{build}/ and the examples.json
// manifest is written (default apps/api/examples.json, the one the API ships). Needs the workers
// running against the same database and bucket (`pnpm dev:all` locally). Only the manifest is
// committed, never audio. Songs no longer in songs.ts leave the manifest; their files stay.
//   --refresh   no analysis: title, level, loop and cover again from the documents already built
//
// pnpm examples:build [--out <manifest>] [<per-file options>] <audio file> […] builds from files
// instead and keeps the manifest's other examples. Options before a file apply to that file:
// --id <slug> --title <text> --artist <text> --instrument guitar|bass|piano|drums|vocals
// --part rhythm|riff|bass_line|piano_part|drum_groove|vocal_melody (default: the instrument's own;
// guitar's is riff) --level just_started|few_songs|returning --loop <first>-<last> (bars, 1-based as
// in the UI; default: suggested from the analysis).
//
// The analysis is song-level (29 §3.1), with every flag the database has on (drums' notes stage
// runs only while `v1.drums` is), so an example opens with every part it has.
import { execSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { Beats, DrumNotes, ExamplePart, Instrument, Level, Notes, Stems } from '@splitune/contracts'
import { ExamplesManifest, type ManifestExample } from '@splitune/contracts/examples-manifest'
import { createDb, createRepositories } from '@splitune/db'
import { createStorage, exampleKey, rawUploadKey, storageConfigFromEnv } from '@splitune/storage'
import type { z } from 'zod'
import { evaluateFlags } from '../../src/flags.ts'
import { analysisKey, CONFIG_PROFILE, planAnalysis } from '../../src/pipeline.ts'
import { toAnalysis } from '../../src/routes/analyses.ts'
import { type SuggestedLoop, suggestLoop } from './loop.ts'
import { EXAMPLE_SONGS } from './songs.ts'

const DEFAULT_OUT = join(import.meta.dirname, '../../examples.json')
// Sleeves are the web app's own files, so they deploy with the manifest that names them.
const COVERS = join(import.meta.dirname, '../../../web/public/examples')
// Starting speed per level (13 §1): the easiest songs start slowest.
const SPEEDS = { just_started: 70, few_songs: 80, returning: 80 }
// Imports and light stages of a few songs overlap; the GPU stages still run one at a time.
const AT_ONCE = 3
// What practice reads of an analysis; the rest (probe, tags, raw separation facts) stays behind.
const KEPT = /^(beats|chords|stems|summary|sections|presence|notes\..+)$/
const TERMINAL = new Set(['done', 'partial', 'failed', 'cancelled'])
const POLL_MS = 2_000
const TIMEOUT_MS = 30 * 60_000
const MAX_FILE_BYTES = 200 * 1024 * 1024
const MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.aiff': 'audio/aiff',
}

// Every part with a notes stage can be an example; "other" has nothing written out to show.
const ExampleInstrument = Instrument.extract(['guitar', 'bass', 'piano', 'drums', 'vocals'])
type ExampleInstrument = z.infer<typeof ExampleInstrument>
const DEFAULT_PART: Record<ExampleInstrument, z.infer<typeof ExamplePart>> = {
  guitar: 'riff',
  bass: 'bass_line',
  piano: 'piano_part',
  drums: 'drum_groove',
  vocals: 'vocal_melody',
}

interface Request {
  source: { file: string } | { url: string }
  id: string
  title: string
  artist: string | null
  instrument: ExampleInstrument
  part: z.infer<typeof ExamplePart>
  level: z.infer<typeof Level>
  loop: SuggestedLoop | undefined
}

function requests(argv: string[]) {
  const { tokens } = parseArgs({
    args: argv,
    allowPositionals: true,
    tokens: true,
    strict: true,
    options: {
      out: { type: 'string' },
      id: { type: 'string' },
      title: { type: 'string' },
      artist: { type: 'string' },
      instrument: { type: 'string' },
      part: { type: 'string' },
      level: { type: 'string' },
      loop: { type: 'string' },
      only: { type: 'string', multiple: true },
      refresh: { type: 'boolean' },
    },
  })
  let out = DEFAULT_OUT
  type FileOption = 'id' | 'title' | 'artist' | 'instrument' | 'part' | 'level' | 'loop'
  let pending: Partial<Record<FileOption, string>> = {}
  const only = new Set<string>()
  let refresh = false
  const files: Request[] = []
  for (const token of tokens) {
    if (token.kind === 'option' && token.name === 'refresh') refresh = true
    else if (token.kind === 'option' && token.value !== undefined) {
      if (token.name === 'out') out = token.value
      else if (token.name === 'only') only.add(token.value)
      else pending[token.name as FileOption] = token.value
    } else if (token.kind === 'positional') {
      const name = basename(token.value, extname(token.value))
      const title = pending.title ?? name
      const instrument = ExampleInstrument.parse(pending.instrument ?? 'guitar')
      const loop = pending.loop?.match(/^(\d+)-(\d+)$/)
      files.push({
        source: { file: token.value },
        id: pending.id ?? slug(title),
        title,
        artist: pending.artist ?? null,
        instrument,
        part: ExamplePart.parse(pending.part ?? DEFAULT_PART[instrument]),
        level: Level.parse(pending.level ?? 'just_started'),
        loop: loop ? { start_bar: Number(loop[1]) - 1, end_bar: Number(loop[2]) - 1 } : undefined,
      })
      pending = {}
    }
  }
  if (files.length > 0) return { out, songs: files, catalogue: false, refresh: false }
  const songs = EXAMPLE_SONGS.filter((song) => only.size === 0 || only.has(song.id)).map(
    ({ url, loop, instrument, ...song }): Request => ({
      ...song,
      source: { url },
      instrument: ExampleInstrument.parse(instrument),
      loop: loop && { start_bar: loop[0] - 1, end_bar: loop[1] - 1 },
    }),
  )
  if (songs.length === 0) throw new Error('no song of songs.ts matches --only')
  return { out, songs, catalogue: true, refresh }
}

const slug = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63) || 'example'

// 20261022T153000Z: the build's folder, so a rebuild never overwrites cached files.
const buildStamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

const { out, songs, catalogue, refresh } = requests(process.argv.slice(2))
const { DATABASE_URL: databaseUrl, PIPELINE_VERSION: pipelineVersionEnv } = process.env
// Empty counts as unset, as in the API's config: .env.example ships `PIPELINE_VERSION=`.
const pipelineVersion = pipelineVersionEnv?.trim() || 'examples'
if (!databaseUrl) throw new Error('DATABASE_URL is not set')
const db = createDb({ url: databaseUrl, max: 2, applicationName: 'splitune-examples' })
const repos = createRepositories(db)
const storage = createStorage(storageConfigFromEnv())
// A notes stage behind a flag (drums: `v1.drums`) is planned only while the flag is on.
const flags = evaluateFlags(await repos.flags.list())
// The examples' own analyses belong to the system user.
const userId = await repos.examples.ensureSystemUser()

const previous = existsSync(out)
  ? ExamplesManifest.parse(JSON.parse(readFileSync(out, 'utf8')))
  : { version: 1 as const, examples: [] }

type Source = Parameters<typeof planAnalysis>[0]['source']

/** Puts the song's audio where the pipeline reads it: a file goes up now, a link in its first stage. */
async function sourceOf(request: Request, songId: string): Promise<Source> {
  if ('url' in request.source) return { download: { importId: randomUUID(), video: false } }
  const { file } = request.source
  const bytes = readFileSync(file)
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error(`${file} is larger than 200 MB`)
  const mime = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
  const uploadId = randomUUID()
  const rawKey = rawUploadKey(userId, uploadId, basename(file))
  await storage.putBytes(rawKey, bytes, mime)
  await repos.uploads.create(userId, {
    id: uploadId,
    songId,
    objectKey: rawKey,
    bytes: bytes.byteLength,
    mime,
    fileSha256: sha256(bytes),
    status: 'uploaded',
    expiresAt: new Date(Date.now() + 7 * 86_400_000),
  })
  return { rawKey }
}

async function analyse(request: Request, build: string) {
  const song = await repos.songs.create(userId, {
    title: request.title,
    artist: request.artist,
    instrument: request.instrument,
    // The url_import stage reads its link from the song, of kind `url` only.
    ...('url' in request.source
      ? { sourceKind: 'url', sourceUrl: request.source.url }
      : { sourceKind: 'example' }),
  })
  const source = await sourceOf(request, song.id)
  const created = await repos.analyses.create(
    userId,
    song.id,
    {
      pipelineVersion,
      configProfile: CONFIG_PROFILE,
      requestedInstrument: null, // song-level, like every full analysis (29 §5)
      analysisType: 'full',
      idempotencyKey: analysisKey([userId, `example:${request.id}`, build]),
    },
    (analysis) =>
      planAnalysis({
        userId,
        analysis,
        type: 'full',
        part: request.instrument,
        source,
        priority: 0,
        flags,
      }),
  )
  if (!created) throw new Error('could not create the analysis')
  const analysisId = created.analysis.id
  const started = Date.now()
  let reported = ''
  for (;;) {
    const detail = await repos.analyses.detail(userId, analysisId)
    if (!detail) throw new Error('the analysis disappeared')
    const view = toAnalysis(detail)
    const line = Object.entries(view.stages)
      .map(([stage, state]) => `${stage}:${state.status}`)
      .join(' ')
    if (line !== reported) {
      console.log(`  ${request.id} [${Math.round((Date.now() - started) / 1000)} s] ${line}`)
      reported = line
    }
    if (TERMINAL.has(view.status)) {
      if (view.status !== 'done' && view.status !== 'partial') {
        throw new Error(`the analysis ended ${view.status}`)
      }
      return { detail, view, seconds: Math.round((Date.now() - started) / 1000) }
    }
    if (Date.now() - started > TIMEOUT_MS) {
      throw new Error('the analysis is still running after 30 min (are the workers up?)')
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
}

async function copy(from: string, to: string, type: string) {
  const bytes = await storage.getBytes(from, { maxBytes: MAX_FILE_BYTES })
  if (!bytes) throw new Error(`missing object ${from}`)
  await storage.putBytes(to, bytes, type)
  return bytes
}

async function build(request: Request): Promise<z.infer<typeof ManifestExample>> {
  const build = buildStamp(new Date())
  const { detail, view, seconds } = await analyse(request, build)
  const latest = new Map<string, (typeof detail.artefacts)[number]>()
  for (const row of detail.artefacts) {
    const best = latest.get(row.kind)
    if (KEPT.test(row.kind) && (!best || row.version > best.version)) latest.set(row.kind, row)
  }
  for (const kind of ['beats', 'stems']) {
    if (!latest.has(kind)) throw new Error(`the analysis has no ${kind}`)
  }
  const artefacts: z.infer<typeof ManifestExample>['artefacts'] = []
  const docs = new Map<string, unknown>()
  for (const [kind, row] of latest) {
    const path = `${kind}.json`
    const bytes = await copy(row.objectKey, exampleKey(request.id, build, path), 'application/json')
    docs.set(kind, JSON.parse(new TextDecoder().decode(bytes)))
    artefacts.push({
      id: randomUUID(),
      kind,
      version: 1,
      path,
      bytes: bytes.byteLength,
      sha256: sha256(bytes),
      model_refs: row.modelRefs,
    })
  }
  const stems = Stems.parse(docs.get('stems'))
  const stemsDir = latest.get('stems')?.objectKey.replace(/[^/]+$/, '') ?? ''
  for (const file of stems.stems.flatMap((s) => s.files)) {
    await copy(
      `${stemsDir}${file.path}`,
      exampleKey(request.id, build, file.path),
      file.container === 'mp4' ? 'audio/mp4' : 'audio/webm',
    )
  }
  const beats = Beats.parse(docs.get('beats'))
  const shown = facts(request, beats, docs.get(`notes.${request.instrument}`))
  const earlier = previous.examples.find((e) => e.id === request.id)
  console.log(
    `  ${request.id}: ${view.status} in ${seconds} s, ${Math.round(beats.bpm)} BPM, loop bars ` +
      `${shown.loop.start_bar + 1}–${shown.loop.end_bar + 1}, view ${detail.analysis.recommendedView ?? '—'}`,
  )
  return {
    ...shown,
    build,
    duration_s: beats.duration_s,
    audio_hash: beats.audio_hash,
    // The visitor's device keys its progress by this id, so it survives rebuilds.
    song_id: earlier?.song_id ?? randomUUID(),
    analysis: {
      id: randomUUID(),
      pipeline_version: pipelineVersion,
      recommended_view: detail.analysis.recommendedView,
      part_views: detail.analysis.partViews ?? {},
      stages: view.stages,
      created_at: view.created_at,
      finished_at: view.finished_at ?? new Date().toISOString(),
    },
    artefacts,
  }
}

/** What the manifest says of a song beyond its analysis: names, level, cover, and the phrase it opens on. */
function facts(request: Request, beats: z.infer<typeof Beats>, notesDoc: unknown) {
  // Drums are hits, every other part notes: both say when the part plays and how sure we are.
  const part = !notesDoc
    ? { notes: [] }
    : request.instrument === 'drums'
      ? { hits: DrumNotes.parse(notesDoc).hits }
      : { notes: Notes.parse(notesDoc).notes }
  const events = 'hits' in part ? part.hits : part.notes
  const loop = request.loop ?? suggestLoop(beats, events.length > 0 ? events : undefined)
  return {
    id: request.id,
    title: request.title,
    artist: request.artist,
    source_url: 'url' in request.source ? request.source.url : null,
    instrument: request.instrument,
    part: request.part,
    level: request.level,
    loop,
    speed_pct: SPEEDS[request.level],
    cover: existsSync(join(COVERS, `${request.id}.webp`)) ? `/examples/${request.id}.webp` : null,
  }
}

/** --refresh: the song's own facts again, from the documents of the build it already has. */
async function refreshed(request: Request): Promise<z.infer<typeof ManifestExample>> {
  const example = previous.examples.find((e) => e.id === request.id)
  if (!example) throw new Error('not built yet')
  const read = async (kind: string) => {
    const path = example.artefacts.find((a) => a.kind === kind)?.path
    const key = path && exampleKey(example.id, example.build, path)
    const bytes = key && (await storage.getBytes(key, { maxBytes: MAX_FILE_BYTES }))
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined
  }
  const beats = Beats.parse(await read('beats'))
  return { ...example, ...facts(request, beats, await read(`notes.${request.instrument}`)) }
}

try {
  const built: z.infer<typeof ManifestExample>[] = []
  const failed: string[] = []
  const queue = [...songs]
  const next = async (): Promise<void> => {
    const request = queue.shift()
    if (!request) return
    console.log(`${request.id}: ${refresh ? 'refreshing' : 'analysing'} (${request.instrument})`)
    try {
      built.push(refresh ? await refreshed(request) : await build(request))
    } catch (error) {
      // One bad song doesn't cost the others their analysis; it is reported and left out.
      console.error(`  ${request.id}: FAILED — ${(error as Error).message}`)
      failed.push(request.id)
    }
    await next()
  }
  await Promise.all(Array.from({ length: AT_ONCE }, () => next()))
  const ids = new Set(built.map((e) => e.id))
  const known = new Set(EXAMPLE_SONGS.map((song) => song.id))
  // Guitar first and easiest first, as songs.ts lists them; files' examples follow by id.
  const place = (id: string) => EXAMPLE_SONGS.findIndex((song) => song.id === id) >>> 0
  const manifest = ExamplesManifest.parse({
    version: 1,
    examples: [
      ...previous.examples.filter((e) => !ids.has(e.id) && (!catalogue || known.has(e.id))),
      ...built,
    ].sort((a, b) => place(a.id) - place(b.id) || a.id.localeCompare(b.id)),
  })
  writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`)
  // The committed manifest goes through `pnpm lint`; Biome can't format a file outside the repo (e2e).
  if (out === DEFAULT_OUT) execSync(`pnpm exec biome format --write "${out}"`)
  console.log(`Wrote ${out}: ${manifest.examples.length} example(s).`)
  if (failed.length > 0) {
    console.error(`Not built: ${failed.join(', ')}`)
    process.exitCode = 1
  }
} finally {
  await db.$client.end()
}
