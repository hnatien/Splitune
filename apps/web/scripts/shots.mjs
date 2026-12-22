// Screenshots to look at after a UI change (28 §4's screen matrix, without the baselines): each
// chosen story at each viewport and appearance, in this machine's Chromium, into shots/<time>/
// with an index.html that shows them side by side. No Docker and nothing compared: the visual
// suite (`e2e:visual`) stays the gate.
//
//   pnpm --filter @splitune/web shots                          stories next to what git shows changed
//   pnpm --filter @splitune/web shots app/features/settings   story files under a path
//   pnpm --filter @splitune/web shots screens-home--phone-daylight     story ids containing the text
//   --viewports phone,tablet,desktop  --themes light,dark,stage  --full (whole page)
//   --all  shoot every story the changed files chose, past MAX_FROM_CHANGED
//
// Changed files that are not the agent's (a dirty main checkout) once chose 725 stories, nine
// minutes of screenshots for a one-line change: past MAX_FROM_CHANGED it stops and asks for ids.
//
// Storybook is built into shots/.storybook, again only when a source is newer, and served on its
// own port: a visual run rebuilds storybook-static and serves it on 6106, and a server whose files
// were deleted mid-run refused every page after.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, globSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = fileURLToPath(new URL('..', import.meta.url))
const STATIC = join(WEB, 'shots/.storybook')
const PORT = 6116
const PARALLEL = 4
const APPEARANCES = ['light', 'dark', 'stage']
export const MAX_FROM_CHANGED = 40
// What the Storybook build reads; generated files are left out, since `generate` rewrites them on
// every typecheck and test.
const SOURCES = [
  'app/**/*',
  '.storybook/*',
  'public/**/*',
  'messages/*',
  'vite.base.ts',
  '../../packages/*/src/**/*',
]
const GENERATED = ['app/paraglide/', 'app/routeTree.gen.ts']

/** Story entries of the built index chosen by the filters: a path picks story files, else an id. */
export function pickStories(entries, filters) {
  const stories = entries.filter((entry) => entry.type === 'story')
  return stories.filter((entry) =>
    filters.some((filter) =>
      /[/\\]|\.tsx?$/.test(filter)
        ? entry.importPath.replace(/^\.\//, '').startsWith(filter.replaceAll('\\', '/'))
        : entry.id.includes(filter),
    ),
  )
}

/**
 * Story files to shoot for the changed paths (relative to apps/web): a changed story file, and
 * every story file in the folder of a changed source file.
 */
export function storyFilesFor(changed, storyFiles) {
  const picked = new Set()
  for (const path of changed) {
    if (!path.startsWith('app/') && !path.startsWith('.storybook/')) continue
    if (path.endsWith('.stories.tsx')) picked.add(path)
    else for (const file of storyFiles) if (dirname(file) === dirname(path)) picked.add(file)
  }
  return [...picked].sort()
}

/** Why the stories the changed files chose are too many to shoot unasked, or null. */
export function tooManyFromChanged(stories) {
  if (stories.length <= MAX_FROM_CHANGED) return null
  const files = Object.entries(Object.groupBy(stories, (story) => story.importPath))
    .map(([file, inFile]) => `${String(inFile.length).padStart(5)}  ${file.replace(/^\.\//, '')}`)
    .join('\n')
  return `The changed files chose ${stories.length} stories (more than ${MAX_FROM_CHANGED}):\n${files}\nName the story ids or files you changed, or pass --all.`
}

function parseArgs(argv) {
  const options = { filters: [], viewports: ['phone', 'desktop'], themes: ['light', 'dark'] }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--viewports') options.viewports = (argv[++i] ?? '').split(',')
    else if (arg === '--themes') options.themes = (argv[++i] ?? '').split(',')
    else if (arg === '--full') options.full = true
    else if (arg === '--all') options.all = true
    else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`)
    else options.filters.push(arg.replace(/^apps\/web\//, ''))
  }
  return options
}

function changedFiles() {
  const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: WEB, encoding: 'utf8' })
  const status = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
    cwd: WEB,
    encoding: 'utf8',
  })
  return status
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).split(' -> ').at(-1).replace(/^"|"$/g, ''))
    .map((path) => relative(WEB, join(top.trim(), path)).replaceAll('\\', '/'))
}

function buildIsStale() {
  const index = join(STATIC, 'index.json')
  if (!existsSync(index)) return true
  const built = statSync(index).mtimeMs
  return globSync(SOURCES, { cwd: WEB }).some(
    (path) =>
      !GENERATED.some((generated) => path.replaceAll('\\', '/').startsWith(generated)) &&
      statSync(join(WEB, path)).mtimeMs > built,
  )
}

function portTaken(port) {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => {
      socket.end()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

async function serve() {
  if (await portTaken(PORT)) {
    throw new Error(`Port ${PORT} is taken: another shots run? Stop it and run again.`)
  }
  const server = spawn(process.execPath, ['scripts/serve-static.mjs', STATIC, String(PORT)], {
    cwd: WEB,
    stdio: 'inherit',
  })
  for (let tries = 0; tries < 40 && !(await portTaken(PORT)); tries++) {
    if (server.exitCode !== null) throw new Error('The static server stopped')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return server
}

const html = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  )

function page(results, columns) {
  const rows = Object.entries(Object.groupBy(results, (result) => result.story.id)).map(
    ([id, shots]) => {
      const { title, name } = shots[0].story
      const cells = columns.map((column) => {
        const shot = shots.find((s) => s.column === column)
        const error = shot?.error ? `<p class="error">${html(shot.error)}</p>` : ''
        return `<figure><a href="${shot.file}"><img loading="lazy" src="${shot.file}" alt=""></a>${error}</figure>`
      })
      return `<section id="${html(id)}"><h2>${html(title)} · ${html(name)} <code>${html(id)}</code></h2><div class="row">${cells.join('')}</div></section>`
    },
  )
  return `<!doctype html><meta charset="utf-8"><title>Shots</title>
<style>body{font:14px system-ui;margin:16px;background:gray}h2{font-size:14px;font-weight:500}
code{opacity:.7}.row{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}
figure{margin:0}img{max-height:420px;outline:1px solid black;display:block}
.error{color:crimson;max-width:320px;white-space:pre-wrap}</style>
<p>${columns.map(html).join(' · ')}</p>${rows.join('\n')}`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const { VIEWPORTS, openStory } = await import('../e2e/visual/story.ts')
  for (const viewport of options.viewports)
    if (!(viewport in VIEWPORTS)) throw new Error(`Unknown viewport ${viewport}`)
  for (const theme of options.themes)
    if (!APPEARANCES.includes(theme)) throw new Error(`Unknown theme ${theme}`)

  let filters = options.filters
  const fromChanged = filters.length === 0
  if (fromChanged) {
    const storyFiles = globSync('{app,.storybook}/**/*.stories.tsx', { cwd: WEB }).map((file) =>
      file.replaceAll('\\', '/'),
    )
    filters = storyFilesFor(changedFiles(), storyFiles)
    if (filters.length === 0) {
      console.error('No changed story or component: name a path or a story id.')
      process.exit(1)
    }
    console.log(`From the changed files: ${filters.join(', ')}`)
  }

  if (buildIsStale()) {
    console.log('Sources changed since the last shots: building Storybook (about 30 s).')
    execFileSync('pnpm', ['run', 'generate'], { cwd: WEB, stdio: 'inherit' })
    execFileSync('pnpm', ['exec', 'storybook', 'build', '--quiet', '-o', STATIC], {
      cwd: WEB,
      stdio: 'inherit',
    })
  }
  const index = JSON.parse(readFileSync(join(STATIC, 'index.json'), 'utf8'))
  const stories = pickStories(Object.values(index.entries), filters)
  if (stories.length === 0) {
    console.error(`No story matches ${filters.join(', ')}.`)
    process.exit(1)
  }
  const refusal = fromChanged && !options.all && tooManyFromChanged(stories)
  if (refusal) {
    console.error(refusal)
    process.exit(1)
  }

  const now = new Date()
  const two = (n) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  const out = join(WEB, 'shots', stamp)
  mkdirSync(out, { recursive: true })
  const columns = options.viewports.flatMap((v) => options.themes.map((t) => `${v} ${t}`))
  const jobs = stories.flatMap((story) =>
    options.viewports.flatMap((viewport) =>
      options.themes.map((theme) => ({ story, viewport, theme, column: `${viewport} ${theme}` })),
    ),
  )
  console.log(`${stories.length} stories, ${jobs.length} screenshots into ${relative(WEB, out)}/`)

  const started = Date.now()
  const server = await serve()
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  const results = []
  try {
    const queue = [...jobs]
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
        const pages = {}
        for (let job = queue.shift(); job; job = queue.shift()) {
          pages[job.viewport] ??= await browser
            .newContext({ ...VIEWPORTS[job.viewport], baseURL: `http://127.0.0.1:${PORT}` })
            .then((context) => context.newPage())
          const page = pages[job.viewport]
          const file = `${job.story.id}--${job.viewport}--${job.theme}.png`
          let error
          try {
            await openStory(page, job.story.id, `appearance:${job.theme}`)
          } catch (caught) {
            error = String(caught?.message ?? caught).split('\n')[0]
          }
          await page.screenshot({ path: join(out, file), fullPage: Boolean(options.full) })
          results.push({ ...job, file, error })
          process.stdout.write(error ? 'x' : '.')
        }
      }),
    )
  } finally {
    await browser.close()
    server.kill()
  }

  results.sort((a, b) => jobs.indexOf(a) - jobs.indexOf(b))
  writeFileSync(join(out, 'index.html'), page(results, columns))
  const failed = results.filter((result) => result.error)
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(`\n${results.length} screenshots in ${seconds} s: ${join(out, 'index.html')}`)
  for (const { story, column, error } of failed)
    console.error(`  ${story.id} @ ${column}: ${error}`)
  process.exit(failed.length > 0 ? 1 : 0)
}

if (import.meta.main) await main()
