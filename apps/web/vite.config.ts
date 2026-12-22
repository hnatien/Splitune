import { fileURLToPath } from 'node:url'
import babel from '@rolldown/plugin-babel'
import { serwist } from '@serwist/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { reactCompilerPreset } from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig, loadEnv } from 'vite'
import { BASE_HEADERS } from './app/server/headers.ts'
import { alias, buildDefines, sharedPlugins } from './vite.base.ts'

// Nitro serves .output/public as the site root.
const PUBLIC_DIR = fileURLToPath(new URL('./.output/public', import.meta.url))
const PUBLIC_SW = fileURLToPath(new URL('./.output/public/sw.js', import.meta.url))

// The app (10-web-app-architecture.md): one Nitro node-preset server that Railway starts on PORT
// (25-personal-mode.md §1).
export default defineConfig(({ command, mode }) => {
  // `vite dev` serves the app with the server reading process.env, as in production; locally that
  // is the repository's .env (copied from .env.example by `pnpm run setup`). Builds read nothing
  // from it, and NODE_ENV stays Vite's own (a "development" there would build dev JSX).
  if (command === 'serve') {
    const { NODE_ENV: _mode, ...env } = loadEnv(mode, '../..', '')
    Object.assign(process.env, { ...env, ...process.env })
  }
  // Self-hosted fonts and icons keep fixed names (fonts.css, the preload, the manifest), so a
  // changed file needs a new name: browsers keep these for a year without revalidating.
  const immutable = { headers: { 'cache-control': 'public, max-age=31536000, immutable' } }
  return {
    server: {
      port: 3000,
      strictPort: true,
      // What builds and tests write, so they can run beside the dev server.
      watch: {
        ignored: ['.paraglide', '.output', '.lighthouseci', 'storybook-static', 'shots'].map(
          (dir) => `**/apps/web/${dir}/**`,
        ),
      },
    },
    resolve: { alias },
    define: buildDefines({ build: command === 'build' }),
    // Left to automatic splitting, each change to which lazy chunks share a module splits that set off
    // into another small file, and the practice route paid gzip per file (D6: 327.5 KB before, 311 KB
    // with this, for the same code).
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'index', tags: ['$initial'] }],
          },
        },
      },
    },
    plugins: [
      tanstackStart({ srcDirectory: 'app' }),
      // Railway's edge doesn't compress, so static assets ship pre-gzipped and pre-brotlied.
      // Static files skip app/server.ts: they get the base security headers here (17 §5).
      nitro({
        preset: 'node',
        compressPublicAssets: true,
        routeRules: {
          '/**': { headers: BASE_HEADERS },
          '/fonts/**': immutable,
          '/icons/**': immutable,
        },
      }),
      ...sharedPlugins(),
      babel({ presets: [reactCompilerPreset()] }),
      // The service worker (10 §6). Fonts, WASM and alphaTab (its render chunk is the one file over the
      // size cap) are cached on first use instead (runtime caching in sw.ts).
      serwist({
        swSrc: 'app/sw.ts',
        swDest: PUBLIC_SW,
        globDirectory: PUBLIC_DIR,
        globPatterns: ['**/*.{js,css,svg,png,webmanifest}'],
        globIgnores: ['sw.js', '**/*.worker-*.js', '**/alphaTab*'],
        maximumFileSizeToCacheInBytes: 600 * 1024,
        injectionPoint: 'self.__SW_MANIFEST',
        rollupFormat: 'iife',
      }),
    ],
  }
})
