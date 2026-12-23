---
title: Tech stack (decisions and reasons)
---

# Tech stack

Choices and the reasons that are not obvious from `package.json`, `pyproject.toml` and the lockfiles; versions live there. What runs where: `25-personal-mode.md` §1. Hosted vendors (Cloudflare Workers, Inngest, Modal, separation APIs, a merchant of record, Sentry, PostHog, Axiom, Resend) are not used; `25` §8 lists what a public version would need.

## 1. Web client
| Choice | Why |
|---|---|
| TanStack Start (Vite, React + React Compiler), Nitro node preset | Per-route SSR control: SEO pages SSR, the practice route client-only; Vite handles WASM and worklets. Fallback if Start breaks: React Router framework mode (routes port 1:1). Keep audio hot paths outside React. |
| Tailwind v4, shadcn CLI on Base UI, XState (player machine), Zustand, TanStack Query, Paraglide | Current defaults of each ecosystem; a state machine fits the player. Avoid the unscoped `paraglide-js` placeholder package. |
| Custom AudioWorklet + Signalsmith Stretch C++ built to WASM (Emscripten, SIMD, no threads); Mediabunny + WebCodecs decode | The npm Signalsmith build cannot stretch a live mixed bus; one C++ core can serve native apps too. Emscripten image pinned by digest in `packages/audio-dsp/emsdk-version`. |
| alphaTab (MPL-2.0) in `PlayerMode.EnabledExternalMedia`, worker rendering only | Tab, notation and drums with external clock sync. Its own synth is never used (`audioWorklets: false`, `assetOutputDir: false`); Bravura comes from its package. Keep it unmodified (file-level copyleft). |
| Own uploader on `@uppy/core`, not Uppy's AWS S3 plugin | The plugin has the browser sign Create/CompleteMultipartUpload itself, which would move the API's part check (signed Content-Length per part, validated part list) out of the API. `apps/web/app/features/import/splitune-uploader.ts` PUTs the API's presigned parts and keeps ETags in IndexedDB; no golden-retriever. |
| `hash-wasm` | Streaming SHA-256 of up to 500 MB in a Worker; WebCrypto needs the whole file in memory. |
| Serwist PWA | The plugin bundles `app/sw.ts` (own `tsconfig.sw.json`). Lighthouse 12 has no PWA category: installability is checked with `Page.getInstallabilityErrors` in `e2e/pwa.spec.ts`. |
| Self-hosted Figtree, JetBrains Mono, Atkinson Hyperlegible Next (SIL OFL) | Subset with `scripts/fonts/subset.sh`, which keeps every OpenType feature (Fontsource subsets strip `tnum`/`ss*`/`cv*`); `26` §6. |
| TypeScript 7 for `tsc` | TS 7 ships no programmatic API, so don't add a tool that needs one. `erasableSyntaxOnly` is on (Node runs the TS sources by type stripping). |
| Storybook (a11y `test: 'error'`, stories as Vitest browser tests), `colorjs.io` for token contrast tests | `28` §2. |

Rejected, do not re-propose: **Next.js** (worklet/WASM URL handling unverified, RSC adds little to a client-heavy app), a plain Vite SPA (needs a separate SEO site), **ffmpeg.wasm** (unmaintained), **cross-origin isolation** (nothing needs it, and it would break any YouTube embed on Safari and Firefox).

## 2. Backend
| Choice | Why |
|---|---|
| Node 24 LTS, Hono + oRPC + Zod 4 | Typed end to end; OpenAPI 3.1 for native clients. `@orpc/contract` (router without handlers) lives in `packages/contracts`; `z.toJSONSchema()` feeds the contracts pipeline. Stay on Hono 4 and oRPC 1 until a dedicated upgrade PR with contract tests. |
| PostgreSQL 18 (Railway image `postgres-ssl:18`, matching local and the Mac's `pg_dump`) + Drizzle 0.45 + drizzle-kit | Same private network as the API. Pin Drizzle; move to v1 at GA once Better Auth's adapter supports it. |
| Better Auth (`14` §1) | Self-hosted, user tables in our database, so deletion cascades simply. Pin the version. |
| Cloudflare R2, presigned multipart | Zero egress, cheap stem delivery. Presigned URLs up to 7 days; test presigned `UploadPart` early. Railway Buckets lack lifecycle rules, hence R2. |
| The app asks for a running analysis again every 3–10 s (`04` "Following an analysis") | No open connections, so Railway can sleep; one source of truth; survives a dropped network by itself. Server-sent events were built first and removed: they told the app nothing the analysis doesn't. |
| Postgres job queue (not Inngest, Temporal, Trigger.dev, Hatchet) | No extra vendor or ops weight; protocol in `packages/db/README.md`. |
| Railway config as code: TypeScript IaC in `infra/railway/railway.ts` | `railway.json`/`toml` are deprecated for new services. `app` image `infra/railway/Dockerfile` (Node 24 bookworm-slim and the emsdk stage pinned by digest; `dsp.wasm` checked against `dsp.wasm.sha256`). |
| Railway limits | HTTP streams close after 5 min idle and uploads must finish in 5 min, so never proxy uploads; no GPUs, which is why ML runs on the owner's machines. |
| FastAPI as the main API, NestJS, Supabase, Fly.io GPUs | Rejected: Python only where models run; ceremony; lock-in; Fly GPUs deprecated 2026-07-31. |

## 3. ML
| Choice | Why |
|---|---|
| Python 3.12, uv workspace, PyTorch (MPS on the Mac, CUDA on the PC), ONNX Runtime, FFmpeg 8 | 3.14 is blocked by wheels. `ML_MODELS_DIR` holds weights, fetched by `scripts/fetch_models.py`. Linux and CI resolve torch from the PyTorch CPU index, macOS from PyPI. |
| FFmpeg on the Mac: Homebrew `ffmpeg@8` (keg-only, `FFMPEG_BIN_DIR=/opt/homebrew/opt/ffmpeg@8/bin`) | Homebrew `ffmpeg` is 9; `audio_hash` depends on the build (CI uses a static 8.1 build; no test pins a hash). |
| `pydantic` models generated from `packages/contracts/schema/contracts.json` | `pnpm contracts:gen`. |
| `python-audio-separator` 0.44.x with Demucs/RoFormer checkpoints, **librosa 0.11** | 0.44.5 breaks on librosa 1.0. AAC encodes via macOS `afconvert` (gapless decode in Chromium and WebKit), ffmpeg `aac` as fallback. |
| `beat_this` (MIT) with **madmom's DBN** for the beat path | beat_this's own peak picking has no idea of a steady tempo: on 20 full mixes 19 % of the bars had an odd length and 4.4 % of the time ran at half or double tempo; with the DBN in two passes both are 0 (`06` §4, `08` §3 "Beats"). |
| Note transcribers per instrument in `stage_notes` (`06` §0) | Chosen in `services/ml/config/notes.personal.yaml`. Basic Pitch supplies guitar bends and stays selectable; it is **not installed** but ported to numpy/scipy (parity-tested) with `nmp.onnx` from the PyPI wheel, because the package pins TensorFlow, unsatisfiable on 3.12. |
| BTC model code ported (MIT, no lightning/gin), checkpoint from a pinned commit; **madmom from git** | PyPI madmom 0.16.1 fails on Python 3.12 + NumPy 2; main builds. |
| YourMT3+ runs the HF space's GPL code from `ML_MODELS_DIR/yourmt3/src` with `stage-notes[yourmt3]` (transformers 4.45.1, the space's pin) | Used for piano when there is no stem to read (the mixture). |
| PANNs Cnn14 exported to ONNX (export-only deps via `uv run --with`) | Tagger without PyTorch at run time. |
| Lyrics: `faster-whisper`, not WhisperX | Not built; WhisperX pins an old torch. |
| `yt-dlp` + `yt-dlp-ejs` pinned in `stage-url-import`, Deno from Homebrew on the Mac | URL import (`25`); YouTube needs the JS runtime. |
| `mir_eval` for evaluation (uSDR in numpy; `museval` not installed) | `08`. |
| `allin1` through `all-in-one-infer`, in its own island (`legacy`), CUDA only | The original needs NATTEN and madmom's C build; this fork needs neither. |
| Node worker: `js-yaml` for `services/ml/config/views.yaml` | Shared view config. |
