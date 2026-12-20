---
title: Tech stack (decisions and reasons)
---

# Tech stack

Choices and the reasons that are not obvious from `package.json`, `pyproject.toml` and the lockfiles; versions live there. Personal mode (`25-personal-mode.md`) is current: one Railway service `app` (web + API) with Railway Postgres, R2 for audio and artefacts (SeaweedFS locally), a Postgres job queue, native Python and Node workers on the owner's Mac or PC, `MockBillingProvider`, logs plus an `analytics_events` table, PWA instead of store builds. Cloudflare Workers hosting, Inngest, Modal, separation vendors (AudioShake, Music.AI, LALAL.AI), a merchant of record, Sentry/PostHog/Axiom/Resend, OpenTofu and Capacitor are the dormant commercial path (`25` §8; native: `22`).

## 1. Web client
| Choice | Why |
|---|---|
| TanStack Start (Vite, React + React Compiler), Nitro node preset | Per-route SSR control: SEO pages SSR, the practice route client-only; Vite handles WASM and worklets. Fallback if Start breaks: React Router framework mode (routes port 1:1). Keep audio hot paths outside React. |
| Tailwind v4, shadcn CLI on Base UI, XState (player machine), Zustand, TanStack Query/Form, Paraglide | Current defaults of each ecosystem; a state machine fits the player. Avoid the unscoped `paraglide-js` placeholder package. |
| Custom AudioWorklet + Signalsmith Stretch C++ built to WASM (Emscripten, SIMD, no threads); Mediabunny + WebCodecs decode | The npm Signalsmith build cannot stretch a live mixed bus; one C++ core can serve native apps too. Emscripten image pinned by digest in `packages/audio-dsp/emsdk-version`. |
| alphaTab (MPL-2.0) in `PlayerMode.EnabledExternalMedia`, worker rendering only | Tab, notation and drums with external clock sync. Its own synth is never used (`audioWorklets: false`, `assetOutputDir: false`); Bravura comes from its package. Keep it unmodified (file-level copyleft). |
| Own uploader on `@uppy/core`, not Uppy's AWS S3 plugin | The plugin has the browser sign Create/CompleteMultipartUpload itself, which would move the API's part check (signed Content-Length per part, validated part list) out of the API. `apps/web/app/features/import/splitune-uploader.ts` PUTs the API's presigned parts and keeps ETags in IndexedDB; no golden-retriever. |
| `hash-wasm` | Streaming SHA-256 of up to 500 MB in a Worker; WebCrypto needs the whole file in memory. |
| Serwist PWA | The plugin bundles `app/sw.ts` (own `tsconfig.sw.json`). Lighthouse 12 has no PWA category: installability is checked with `Page.getInstallabilityErrors` in `e2e/pwa.spec.ts`. |
| Self-hosted Inter, Atkinson Hyperlegible Next, Bravura (SIL OFL) | Subset with `scripts/fonts/subset.sh` (`pyftsubset --layout-features='*'`; Fontsource subsets strip `ss*`/`cv*`); `26` §6. |
| TypeScript 7 for `tsc` with `@typescript/typescript6` beside it | TS 7 ships no programmatic API; tools that need it use TS 6. `erasableSyntaxOnly` is on (Node runs the TS sources by type stripping). |
| Storybook (a11y `test: 'error'`, stories as Vitest browser tests), `colorjs.io` for token contrast tests | `28` §2. |

Rejected, do not re-propose: **Next.js** (worklet/WASM URL handling unverified, RSC adds little to a client-heavy app), a plain Vite SPA (needs a separate SEO site), **ffmpeg.wasm** (unmaintained), **cross-origin isolation** (breaks the YouTube embed on Safari and Firefox).

## 2. Backend
| Choice | Why |
|---|---|
| Node 24 LTS, Hono + oRPC + Zod 4 | Typed end to end; OpenAPI 3.1 for native clients; long SSE streams. `@orpc/contract` (router without handlers) lives in `packages/contracts`; `z.toJSONSchema()` feeds the contracts pipeline. Stay on Hono 4 and oRPC 1 until a dedicated upgrade PR with contract tests. |
| PostgreSQL 18 (Railway image `postgres-ssl:18`, matching local and the Mac's `pg_dump`) + Drizzle 0.45 + drizzle-kit | Same private network as the API. Pin Drizzle; move to v1 at GA once Better Auth's adapter supports it. |
| Better Auth (`14` §1) | Self-hosted, user tables in our database, so deletion cascades simply. Pin the version. |
| Cloudflare R2, presigned multipart | Zero egress, cheap stem delivery. Presigned URLs up to 7 days; test presigned `UploadPart` early. Railway Buckets lack lifecycle rules, hence R2. |
| SSE from the API (Postgres `job_events` + LISTEN/NOTIFY) | Fits Railway limits; no extra vendor. |
| Postgres job queue (not Inngest, Temporal, Trigger.dev, Hatchet) | No extra vendor or ops weight; protocol in `packages/db/README.md`. |
| Railway config as code: TypeScript IaC in `infra/railway/railway.ts` | `railway.json`/`toml` are deprecated for new services. `app` image `infra/railway/Dockerfile` (Node 24 bookworm-slim and the emsdk stage pinned by digest; `dsp.wasm` checked against `dsp.wasm.sha256`). |
| Railway limits | HTTP streams close after 5 min idle and uploads must finish in 5 min, so never proxy uploads; no GPUs, which is why ML runs on the owner's machines. |
| FastAPI as the main API, NestJS, Supabase, Fly.io GPUs | Rejected: Python only where models run; ceremony; lock-in; Fly GPUs deprecated 2026-07-31. |

## 3. ML
| Choice | Why |
|---|---|
| Python 3.12, uv workspace, PyTorch (MPS on the Mac, CUDA on the PC), ONNX Runtime, FFmpeg 8 | 3.14 is blocked by wheels. `ML_MODELS_DIR` holds weights, fetched by `scripts/fetch_models.py`. Linux and CI resolve torch from the PyTorch CPU index, macOS from PyPI. |
| FFmpeg on the Mac: Homebrew `ffmpeg@8` (keg-only, `FFMPEG_BIN_DIR=/opt/homebrew/opt/ffmpeg@8/bin`) | Homebrew `ffmpeg` is 9; `audio_hash` depends on the build (CI uses Ubuntu's apt ffmpeg; no test pins a hash). |
| `pydantic` models generated from `packages/contracts/schema/contracts.json` | `pnpm contracts:gen`. |
| `python-audio-separator` 0.44.x with Demucs/RoFormer checkpoints, **librosa 0.11** | 0.44.5 breaks on librosa 1.0. AAC encodes via macOS `afconvert` (gapless decode in Chromium and WebKit), ffmpeg `aac` as fallback. |
| `beat_this` (MIT) | No madmom DBN for beats. |
| Basic Pitch **not installed**; its inference and note decoding are ported to numpy/scipy in `stage_notes.basic_pitch` (parity-tested), `nmp.onnx` extracted from the PyPI wheel | The package pins TensorFlow, unsatisfiable on 3.12. |
| consonance-ACE and BTC model code ported (MIT, no lightning/gin), checkpoints from pinned commits; **madmom from git** | PyPI madmom 0.16.1 fails on Python 3.12 + NumPy 2; main builds. |
| YourMT3+ runs the HF space's GPL code from `ML_MODELS_DIR/yourmt3/src` with `stage-notes[yourmt3]` (transformers 4.45.1, the space's pin) | Evaluation extra only; production uses Basic Pitch. |
| PANNs Cnn14 exported to ONNX (export-only deps via `uv run --with`) | Tagger without PyTorch at run time. |
| `faster-whisper`, not WhisperX | WhisperX pins an old torch. |
| `yt-dlp` + `yt-dlp-ejs` pinned in `stage-url-import`, Deno from Homebrew on the Mac | URL import (`25`); YouTube needs the JS runtime. |
| `mir_eval` for evaluation (uSDR in numpy; `museval` not installed) | `08`. |
| `allin1` | Fragile (NATTEN, madmom); legacy image or replace. |
| Node worker: `js-yaml` for `services/ml/config/views.yaml` | Shared view config. |
