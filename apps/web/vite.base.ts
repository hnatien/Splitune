import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { alphaTab } from '@coderline/alphatab-vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Shared by the app, Storybook and Vitest, the React Compiler included, so a story tests the code
// that ships; vite.config.ts adds TanStack Start and Nitro.
//
// Builds get a messages folder of their own: production writes one file per message (3,570) where dev
// writes 15, and a build that swapped them under a running dev server hung it for over a minute.
const MESSAGES = process.env['NODE_ENV'] === 'production' ? './.paraglide' : './app/paraglide'

const paraglide = () =>
  paraglideVitePlugin({
    project: './project.inlang',
    outdir: MESSAGES,
    // English only for now (10 §8): no URL or cookie locale detection.
    strategy: ['baseLocale'],
    emitTsDeclarations: true,
  })

export const alias = {
  // Before `@`: the first match wins.
  '@/paraglide': fileURLToPath(new URL(MESSAGES, import.meta.url)),
  '@': fileURLToPath(new URL('./app', import.meta.url)),
}

// alphaTab's render worker (12 §3). Its fonts are not copied: Bravura is imported as an asset by
// @splitune/notation, and the SoundFont is unused (the synth is off in external-media mode).
const notation = () => alphaTab({ assetOutputDir: false, audioWorklets: false })

// Chromium 111 drops a declaration with an empty fallback, var(--tw-blur,), when the variable is
// registered (24 §2). Tailwind writes its filters, rings and tabular-nums so; a space means the same.
const emptyFallbacks = (): Plugin => ({
  name: 'splitune:empty-var-fallbacks',
  enforce: 'pre',
  transform(code, id) {
    if (!/\.css(?:$|\?)/.test(id)) return
    return { code: code.replace(/(var\(--tw-[\w-]+,)\)/g, '$1 )'), map: null }
  },
})

// After the plugins that must see JSX first (TanStack Router's code splitter).
export const sharedPlugins = () => [
  react(),
  tailwindcss(),
  emptyFallbacks(),
  paraglide(),
  notation(),
  babel({ presets: [reactCompilerPreset()] }),
]

// Settings → About (27 §3.9): read from the provenance register at build time (eval-only
// candidates left out). Only the About chunk references it.
const REGISTER = fileURLToPath(new URL('../../compliance/register/models/', import.meta.url))

function commit(): string | null {
  const railway = process.env['RAILWAY_GIT_COMMIT_SHA']
  if (railway) return railway.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

function models(): { name: string; version: string; url: string; usedIn: string[] }[] {
  const field = (text: string, key: string) =>
    new RegExp(`^${key}: "?(.*?)"?$`, 'm').exec(text)?.[1] ?? ''
  return readdirSync(REGISTER)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => readFileSync(REGISTER + file, 'utf8'))
    .map((text) => ({
      name: field(text, 'name'),
      version: field(text, 'version'),
      url: field(text, 'repo_url'),
      usedIn: field(text, 'used_in')
        .replace(/[[\]\s]/g, '')
        .split(',')
        .filter((stage) => stage && stage !== 'eval'),
    }))
    .filter((model) => model.usedIn.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
}

// A dev server dates itself by its commit: Vite hashes `define` into the dependency optimizer's
// cache key, so a start time would re-bundle every dependency on each `vite dev`.
function commitDate(): string {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cI'], { encoding: 'utf8' }).trim()
  } catch {
    return new Date(0).toISOString()
  }
}

// The app's version (19 §1): this package's own, which a release raises.
const { version } = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
) as { version: string }

export const buildDefines = ({ build = false } = {}) => ({
  // On its own, so the Settings frame does not carry the About page's model list.
  __SPLITUNE_VERSION__: JSON.stringify(version),
  __SPLITUNE_BUILD__: JSON.stringify({
    commit: commit(),
    builtAt: build ? new Date().toISOString() : commitDate(),
    models: models(),
  }),
})

export default defineConfig({
  plugins: sharedPlugins(),
  resolve: { alias },
  define: buildDefines(),
})
