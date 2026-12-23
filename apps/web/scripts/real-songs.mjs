// Real songs through the running app (`pnpm dev:all`), for the end-to-end checks of each
// instrument; evidence lands in --out. One fresh account per song with a random password that is
// never kept: the saved session reopens it (a Free account's Welcome analysis is a full one).
//
//   node apps/web/scripts/real-songs.mjs upload --out <dir> --instrument drums <file>...
//   node apps/web/scripts/real-songs.mjs check  --out <dir>    exit 1 when a song has a problem
//   node apps/web/scripts/real-songs.mjs shots  --out <dir> [--only <id>]
//   node apps/web/scripts/real-songs.mjs stats  --out <dir>
//
// Run upload and check after a change to the chain (08 §4); uploading one file twice, the second time
// with another --id, also checks that the cache is used.
//
// runs.json and <out>/all/ are gitignored: runs.json holds the local sessions, and the chosen few
// shots are copied up by hand.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { KINDS, problemsOf } from './real-songs-checks.mjs'

const APP = process.env.APP_URL ?? 'http://localhost:3000'
const NAMES = {
  guitar: 'Guitar',
  bass: 'Bass',
  piano: 'Piano',
  drums: 'Drums',
  vocals: 'Vocals',
  other: 'Something else',
}

function args(argv) {
  const out = { files: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) out[a.slice(2)] = argv[++i]
    else out.files.push(a)
  }
  return out
}

const slug = (file) =>
  basename(file, extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

async function signUp(page, label) {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const username = `real_${label}_${unique}`.slice(0, 30)
  await page.goto(`${APP}/auth/sign-up`)
  await page.getByLabel('Username').waitFor()
  // The dev server hydrates late on a first load: typing earlier is lost.
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(randomBytes(12).toString('base64url'))
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = page.waitForResponse(
      (r) => r.url().includes('/v1/auth/') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Create account' }).click()
    if ((await response).status() !== 429) break
    await page.waitForTimeout(61_000)
  }
  await page.waitForURL(/\/(library|start)/)
  return username
}

/** The analysis rows of a song, through the session's own API. */
async function analysisOf(page, songId) {
  // The dev server reloads the page when a source file changes: ask again on the next round.
  return page
    .evaluate(async (id) => {
      const song = await fetch(`/v1/songs/${id}`).then((r) => r.json())
      return song
    }, songId)
    .catch(() => null)
}

async function upload({ out, instrument = 'guitar', files, id: idPrefix }) {
  mkdirSync(join(out, 'all'), { recursive: true })
  const runsPath = join(out, 'runs.json')
  const runs = existsSync(runsPath) ? JSON.parse(readFileSync(runsPath, 'utf8')) : []
  const browser = await chromium.launch()
  for (const file of files) {
    const id = `${idPrefix ? `${idPrefix}-` : ''}${slug(file)}`
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const username = await signUp(page, instrument)
    await page.goto(`${APP}/library?add=file`)
    const dialog = page.getByRole('dialog', { name: 'Add a song' })
    await dialog.getByRole('tab', { name: 'File' }).click()
    await dialog.locator('input[type=file]').setInputFiles(resolve(file))
    const start = page.getByRole('button', { name: 'Start practising' })
    await start.waitFor({ timeout: 120_000 })
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('button')].some(
          (b) => b.textContent?.includes('Start practising') && !b.disabled,
        ),
      null,
      { timeout: 300_000 },
    )
    const t0 = Date.now()
    await start.click()
    await page.waitForURL(/\/songs\/[0-9a-f-]+\/practice/, { timeout: 120_000 })
    const songId = page.url().match(/\/songs\/([0-9a-f-]+)\//)[1]
    // Wait for the analysis to finish: the song's latest analysis reports a terminal status.
    let song
    for (;;) {
      await page.waitForTimeout(3000)
      song = await analysisOf(page, songId)
      const status = song?.analysis?.status ?? song?.latest_analysis?.status ?? song?.status
      if (['done', 'ready', 'failed', 'partial', 'completed'].includes(status)) break
      if (Date.now() - t0 > 20 * 60_000) break
    }
    const seconds = Math.round((Date.now() - t0) / 100) / 10
    await page.screenshot({ path: join(out, 'all', `${id}--arrived.png`) })
    const state = await context.storageState()
    const run = { id, file, instrument, username, songId, seconds, song, errors, state }
    const at = runs.findIndex((r) => r.id === id)
    if (at >= 0) runs[at] = run
    else runs.push(run)
    writeFileSync(runsPath, JSON.stringify(runs, null, 2))
    console.log(`${id}: song ${songId} in ${seconds} s (${errors.length} page errors)`)
    await context.close()
  }
  await browser.close()
}

/** Fails when a finished song misses a file or its numbers make no sense (real-songs-checks.mjs). */
async function check({ out }) {
  const runs = JSON.parse(readFileSync(join(out, 'runs.json'), 'utf8'))
  const browser = await chromium.launch()
  let failed = 0
  for (const [index, run] of runs.entries()) {
    const context = await browser.newContext({ storageState: run.state })
    const get = async (path) => (await context.request.get(`${APP}${path}`)).json()
    const analysis = run.song.latest_analysis
    const entryOf = (kind) => analysis.artefacts.find((a) => a.kind === kind)
    const docs = {}
    for (const kind of KINDS) {
      const entry = entryOf(kind)
      if (!entry) continue
      const { url } = await get(`/v1/artefacts/${entry.id}/url`)
      const response = await context.request.get(url)
      if (response.ok()) docs[kind] = await response.json()
    }
    const files = []
    for (const { stem_id, files: encoded } of docs.stems?.stems ?? []) {
      for (const { codec, container } of encoded) {
        const variant = `${codec}_${container}`
        const query = new URLSearchParams({ stem_id, variant })
        const { url } = await get(`/v1/artefacts/${entryOf('stems').id}/url?${query}`)
        const response = url && (await context.request.get(url))
        const bytes = response?.ok() ? (await response.body()).length : 0
        files.push({ stem: `${stem_id} (${variant})`, ok: response?.ok() ?? false, bytes })
      }
    }
    const problems = problemsOf({
      analysis,
      instrument: run.instrument,
      duration: run.song.duration_s,
      docs,
      files,
      pageErrors: run.errors,
      earlier: runs.slice(0, index).some((other) => other.file === run.file),
    })
    if (problems.length > 0) failed++
    console.log(`${run.id}: ${problems.length === 0 ? 'ok' : problems.join('; ')}`)
    await context.close()
  }
  await browser.close()
  if (failed > 0) process.exitCode = 1
}

const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
}

async function shots({ out, only }) {
  const runs = JSON.parse(readFileSync(join(out, 'runs.json'), 'utf8'))
  const browser = await chromium.launch()
  const report = []
  for (const run of runs) {
    if (only && run.id !== only) continue
    for (const [size, device] of Object.entries(SIZES)) {
      for (const theme of ['dark', 'light']) {
        const context = await browser.newContext({
          ...device,
          colorScheme: theme,
          reducedMotion: 'reduce',
          storageState: run.state,
        })
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
        await page.addInitScript((value) => {
          try {
            localStorage.setItem('splitune.display', JSON.stringify({ appearance: value }))
          } catch {}
        }, theme)
        await page.goto(`${APP}/songs/${run.songId}/practice?part=${run.instrument}`)
        const picker = page.locator('[data-slot=part-picker]')
        const name = NAMES[run.instrument]
        await Promise.race([
          picker.waitFor({ timeout: 20_000 }).catch(() => {}),
          page
            .getByRole('button', { name: 'Play', exact: true })
            .waitFor({ timeout: 20_000 })
            .catch(() => {}),
        ])
        if (await picker.isVisible().catch(() => false)) {
          const choice = picker.getByRole('radio', { name: new RegExp(`^${name}`) })
          if (await choice.count()) await choice.first().click()
          await picker.getByRole('button', { name: /^Practise / }).click()
        }
        await page.getByRole('button', { name: 'Play', exact: true }).waitFor({ timeout: 120_000 })
        await page.waitForTimeout(2500)
        const views = page.getByRole('group', { name: 'View', exact: true }).getByRole('button')
        const viewNames = (await views.allTextContents()).map((t) => t.trim()).filter(Boolean)
        const banner = await page
          .locator('[role=status]')
          .allTextContents()
          .catch(() => [])
        const base = `${run.id}--${size}-${theme}`
        await page.screenshot({ path: join(out, 'all', `${base}--open.png`) })
        const seen = { run: run.id, size, theme, views: viewNames, banner, shots: [], errors }
        const levelButton = page.getByRole('button', {
          name: /^(Level( and capo)?|Piano options): /,
        })
        const levelGroup = page.getByRole('group', { name: 'Level', exact: true })
        for (const view of viewNames) {
          await views.filter({ hasText: view }).first().click()
          await page.waitForTimeout(1500)
          const name = view.toLowerCase()
          let levelNames = []
          if (await levelButton.isVisible().catch(() => false)) {
            await levelButton.click()
            await levelGroup.waitFor({ timeout: 5000 }).catch(() => {})
            levelNames = (await levelGroup.getByRole('button').allTextContents()).map((t) =>
              t.trim(),
            )
            await page.keyboard.press('Escape')
          }
          if (!levelNames.length) {
            const path = `${base}--${name}.png`
            await page.screenshot({ path: join(out, 'all', path) })
            seen.shots.push(path)
          }
          for (const level of levelNames) {
            await levelButton.click()
            await levelGroup.getByRole('button', { name: level, exact: true }).click()
            await page.keyboard.press('Escape')
            await page.waitForTimeout(1200)
            const path = `${base}--${name}--${level.toLowerCase().replace(/[^a-z]+/g, '-')}.png`
            await page.screenshot({ path: join(out, 'all', path) })
            seen.shots.push(path)
          }
        }
        report.push(seen)
        await context.close()
      }
    }
  }
  // A run of one song (--only) keeps the other songs' entries.
  const reportPath = join(out, 'shots.json')
  const before = only && existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : []
  const merged = [...before.filter((entry) => entry.run !== only), ...report]
  writeFileSync(reportPath, JSON.stringify(merged, null, 2))
  for (const r of report)
    console.log(
      `${r.run} ${r.size} ${r.theme}: views ${r.views.join('/')} · ${r.shots.length} shots · ${r.errors.length} errors`,
    )
  await browser.close()
}

/** What the analysis says about each run's part: the recommended view, its reasons, the mean
 * confidence, how many notes or hits, and what the stages took. Written as stats.json and
 * stats.md beside the screenshots. */
async function stats({ out }) {
  const runs = JSON.parse(readFileSync(join(out, 'runs.json'), 'utf8'))
  const browser = await chromium.launch()
  const rows = []
  for (const run of runs) {
    const context = await browser.newContext({ storageState: run.state })
    const get = async (path) => (await context.request.get(`${APP}${path}`)).json()
    const analysis = run.song.latest_analysis
    const doc = async (kind) => {
      const entry = analysis.artefacts.find((a) => a.kind === kind)
      if (!entry) return null
      const { url } = await get(`/v1/artefacts/${entry.id}/url`)
      return (await context.request.get(url)).json()
    }
    const summary = await doc('summary')
    const notes = await doc(`notes.${run.instrument}`)
    const separation = await doc('separation')
    const part = summary?.per_instrument?.find((p) => p.instrument === run.instrument)
    const events = notes?.hits ?? notes?.notes ?? []
    const classes = {}
    for (const hit of notes?.hits ?? []) classes[hit.class5] = (classes[hit.class5] ?? 0) + 1
    const stage = (name) => {
      const s = analysis.stages[name]
      if (!s?.started_at || !s?.finished_at) return s?.status ?? null
      return Math.round((Date.parse(s.finished_at) - Date.parse(s.started_at)) / 100) / 10
    }
    rows.push({
      id: run.id,
      instrument: run.instrument,
      duration_s: run.song.duration_s,
      upload_to_ready_s: run.seconds,
      analysis_s:
        Math.round((Date.parse(analysis.finished_at) - Date.parse(analysis.created_at)) / 100) / 10,
      separate_s: stage('separate'),
      notes_s: stage(`notes.${run.instrument}`),
      view: part?.recommended_view ?? null,
      reasons: part?.reasons ?? [],
      confidence_mean: part?.note_confidence_mean ?? null,
      fraction_low_conf: part?.fraction_low_conf ?? null,
      events: events.length,
      classes,
      approximate: (notes?.hits ?? []).filter((h) => h.approximate).length,
      f0_frames: notes?.f0?.hz?.length ?? 0,
      notes_status: notes?.status ?? null,
      notes_model: notes?.model?.model_id ?? notes?.models?.[0]?.model_id ?? null,
      rough_stems: summary?.rough_stems ?? [],
      separation_model: separation?.model?.model_id ?? null,
      page_errors: run.errors.length,
    })
    await context.close()
  }
  await browser.close()
  writeFileSync(join(out, 'stats.json'), JSON.stringify(rows, null, 2))
  const head =
    '| Song | Length | Analysis | Notes stage | View | Reasons | Mean confidence | Low share | Notes or hits | Detail |'
  const lines = rows.map(
    (r) =>
      `| ${r.id} | ${r.duration_s} s | ${r.analysis_s} s | ${r.notes_s} | ${r.view} | ${r.reasons.join(', ') || '—'} | ${r.confidence_mean ?? '—'} | ${r.fraction_low_conf ?? '—'} | ${r.events} | ${
        Object.keys(r.classes).length
          ? `${Object.entries(r.classes)
              .map(([k, v]) => `${k} ${v}`)
              .join(', ')}; ${r.approximate} approximate`
          : r.f0_frames
            ? `${r.f0_frames} f0 frames`
            : '—'
      } |`,
  )
  writeFileSync(
    join(out, 'stats.md'),
    `${head}\n|---|---|---|---|---|---|---|---|---|---|\n${lines.join('\n')}\n`,
  )
  console.log(readFileSync(join(out, 'stats.md'), 'utf8'))
}

const [command, ...rest] = process.argv.slice(2)
const options = args(rest)
if (!options.out) throw new Error('--out <dir> is required')
if (command === 'upload') await upload(options)
else if (command === 'check') await check(options)
else if (command === 'shots') await shots(options)
else if (command === 'stats') await stats(options)
else throw new Error('usage: real-songs.mjs upload|check|shots|stats --out <dir> …')
