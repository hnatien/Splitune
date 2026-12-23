// What a finished analysis of a real song must look like (08 §4), for `real-songs.mjs check`. The
// limits are wide: they catch a missing file, an empty part or a runaway one, not a poor one.

const PARTS = ['guitar', 'bass', 'piano', 'drums', 'vocals']
export const KINDS = ['beats', 'chords', 'stems', 'summary', ...PARTS.map((p) => `notes.${p}`)]
/** Notes or hits a second, over the whole song. */
const MOST = { guitar: 25, bass: 12, piano: 30, drums: 25, vocals: 10 }
const FEWEST = 0.1
/** A song analysed before on the same machine reads its separation from the cache. */
const CACHED_SEPARATE_S = 5

const seconds = (stage) =>
  stage?.started_at && stage?.finished_at
    ? (Date.parse(stage.finished_at) - Date.parse(stage.started_at)) / 1000
    : undefined

/** The problems of one song, in words; none for a good one. `docs` holds the artefacts by kind,
 * `files` the stem downloads, `earlier` an earlier run of the same file. */
export function problemsOf({ analysis, instrument, duration, docs, files, pageErrors, earlier }) {
  const problems = []
  const bad = (when, text) => when && problems.push(text)

  bad(analysis.status !== 'done', `the analysis is ${analysis.status}`)
  for (const [name, stage] of Object.entries(analysis.stages)) {
    bad(stage.status === 'failed', `${name} failed (${stage.error_code ?? 'no code'})`)
  }
  // A part that isn't in the song has no notes (29 §3).
  const absent = (kind) => analysis.stages[kind]?.error_code === 'part_absent'
  for (const kind of KINDS) bad(!docs[kind] && !absent(kind), `no ${kind}`)
  bad(files.length === 0, 'no stem files')
  for (const file of files) {
    // 16 kbit/s: far below any stem we encode.
    bad(!file.ok || file.bytes < duration * 2000, `stem ${file.stem} is missing or cut short`)
  }

  const beats = docs.beats?.beats ?? []
  const gaps = beats.slice(1).map((beat, i) => beat.t - beats[i].t)
  bad(
    gaps.some((gap) => gap <= 0),
    'the beats are out of order',
  )
  const bpm = (60 * gaps.length) / gaps.reduce((sum, gap) => sum + gap, 0)
  bad(docs.beats && !(bpm >= 40 && bpm <= 260), `${Math.round(bpm)} beats a minute`)
  bad(docs.beats && !beats.some((beat) => beat.is_downbeat), 'no bar lines')
  bad(docs.chords?.segments.length === 0, 'no chords')

  for (const part of PARTS) {
    const notes = docs[`notes.${part}`]
    if (!notes) continue
    const rate = (notes.hits ?? notes.notes ?? []).length / duration
    bad(rate > MOST[part], `${part}: ${rate.toFixed(1)} notes a second`)
    // Other parts may be silent in a song; the one the learner plays may not.
    bad(part === instrument && rate < FEWEST, `${part}: almost no notes`)
  }
  for (const error of pageErrors) problems.push(`page error: ${error}`)

  const separate = seconds(analysis.stages.separate)
  bad(
    earlier && separate > CACHED_SEPARATE_S,
    `separated again (${separate?.toFixed(0)} s) although this file was analysed before`,
  )
  return problems
}
