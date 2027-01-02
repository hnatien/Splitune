---
title: System architecture
---

# System architecture

The rules that keep D6 (server/client split) and D7 (per-user data) true. Running topology: `25-personal-mode.md` §5. Stack choices: `00-tech-stack.md`.

## 1. Parts (personal mode)
- **`app`** (Railway): web SSR, API and webhooks in one server (`apps/web/app/server/api.ts` mounts the API), with Postgres 18 beside it. Files are in the Cloudflare R2 bucket `splitune-media`.
- **Workers** on the owner's Mac or Windows PC: the ML worker (Python) and the Node worker (finalize, cleanup, lifecycle). They claim jobs from the Postgres queue (`packages/db/README.md`) through Railway's TCP proxy, with restricted roles.
- **Browser/PWA:** audio engine, `music-core` Worker, alphaTab Worker. Uploads go straight to R2 by presigned URL, never through the API.

## 2. Trust boundaries
| Component | Can access | Cannot access |
|---|---|---|
| Browser | Its own session; presigned URLs for its own objects and the shared examples (GET 15 min, PUT parts 1 h, data-export bundle 24 h) | Bucket listing, other users' keys, DB |
| API | Postgres as the database owner, switched to role `app` with RLS inside `withUser()` (`17` §2); R2 signing keys | |
| ML worker | Postgres as `ml_worker` (grants in `packages/db/README.md`); R2 | Users, uploads, corrections, practice and billing tables. Raw upload keys come in the job payload |
| Node worker | Postgres as `node_worker` (same grants); with `NODE_WORKER_MAINTENANCE_DATABASE_URL` also as `maintenance`, which bypasses RLS and may change every table (lifecycle and privacy jobs, `15`); R2 | As the ML worker, when that variable is unset |

Every API handler resolves the resource through the session's `user_id` and signs only keys found that way (`17` §2).

## 3. Analysis job
- **The API enqueues the whole job graph in one transaction** (`apps/api/src/pipeline.ts`). There is no orchestrator process: workers claim what is runnable.
  - Full: `decode → {beats, separate} → {stem_post, chords, notes.<each part>} → finalize`.
  - Lite: `decode → beats → chords (mixture) → finalize`.
  - A URL import prepends `url_import`. No `tag` or `sections` job is planned (`06` §2). `notes.drums` is planned only while the flag `v1.drums` is on.
- **Hard edges** (`depends_on`): when the dependency fails, the queue cancels its dependents. `url_import` is hard for `decode`, `decode` for every later ML stage, `beats` for `chords`, and `separate` for `stem_post`.
- **Soft edges** (`soft_depends_on`): the dependency must have finished, not succeeded, and it never cancels. They are `separate → chords`, `separate → notes.*`, `beats → notes.*` (only stages that read beats) and everything `→ finalize`.
- **After a failed separation** `stem_post` is cancelled, and chords and the current part's notes run on the mixture. The other parts' notes stages end skipped.
- **`finalize` always runs last** and ends the analysis `failed` when no beats were recorded.
- **Optional inputs count only when an artefact row records their object**, so a failed or cancelled upstream stage reads as unavailable even if an earlier attempt left an object behind.
- **Every stage is idempotent:** output keys are fixed and a re-run overwrites identical content. Skip logic and cache keys: `03` "Keys". Stage list and fallbacks: `06-ml-pipeline-service.md`.
- **The analysis never aborts on a non-critical stage failure;** `summary` says what is missing. The practice screen opens only after the whole analysis finishes (`29` §6).
- **Progress reaches the app by polling** `GET /v1/analyses/{id}` (`04` "Following an analysis"). `job_events` is the pipeline's written record; the app does not read it.

## 4. Client/server split (D6)
| Concern | Where |
|---|---|
| Decode for instant playback | Client (Mediabunny/WebCodecs) |
| Authoritative decode, `audio_hash`, ffprobe validation | Server (ML worker): browser decoders resample differently |
| Beats, separation, chords, transcription | Server |
| Quantize, fret DP, level, transpose, corrections, alphaTex | Client Worker, `music-core` (`07-music-algorithms.md`) |
| Summary, recommended views, swing bars, fallback sections | Server `finalize`, the same `music-core` package |
| Time-stretch, mixing, loop, click | Client AudioWorklet |
| Notation rendering | Client alphaTab Worker |

## 5. Sync
Attempts, sessions and corrections sync with idempotent batched POSTs keyed by client-generated UUIDv7 ids; the offline queue lives in IndexedDB. Creating a loop is not idempotent (`04` "Conventions").

## 7. Degradations
| Failure | Behaviour |
|---|---|
| Separation fails | See §3; the analysis ends `partial`, without stems |
| No worker online | Jobs wait in the queue; the analysis says which runner it waits for (`waiting_for`, `04`) |
| API down | Loaded songs keep playing; the sync queue holds edits |
