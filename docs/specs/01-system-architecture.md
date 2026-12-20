---
title: System architecture
---

# System architecture

How the parts fit together and the rules that keep D1 (lawful input), D6 (server/client split) and D7 (per-user data) true by construction. Running topology: `25-personal-mode.md` §5. Stack choices: `00-tech-stack.md`.

## 1. Parts (personal mode)
- **`app`** (Railway): web SSR + API in one server (`apps/web/app/server/api.ts` mounts the API), SSE, webhooks. Postgres 18 (Railway). Cloudflare R2 bucket `splitune-media`.
- **Workers** on the owner's Mac/Windows PC: ML worker (Python) and Node worker (finalize, cleanup). They claim jobs from the Postgres queue (`packages/db/README.md`) and reach Postgres through Railway's TCP proxy with restricted roles. No Inngest, Modal, vendor or HMAC callbacks.
- **Browser/PWA:** audio engine, `music-core` Worker, alphaTab Worker. Uploads go straight to R2 by presigned URL, never through the API.

## 2. Trust boundaries
| Component | Can access | Cannot access |
|---|---|---|
| Browser | Its own session; presigned URLs for its own objects (GET 15 min, PUT parts 1 h) | Bucket listing, other users' keys, DB |
| API | Postgres (role `app`, RLS), R2 signing keys | |
| ML / Node workers | Their own Postgres role (`ml_worker`, `node_worker`; grants in `packages/db/README.md`); R2 | Other roles' tables; raw upload keys come in the job payload, not from `uploads` |

Every API handler resolves the resource through the session's `user_id`; every presign call takes `(user_id, object_key)` and asserts the prefix `u/{user_id}/` (`17-security.md`).

## 3. Analysis job
- **The job graph is enqueued in one transaction** by the API (`apps/api/src/pipeline.ts`). Full: `decode → {beats, tag} → separate → stem_post → {chords, notes.<i>} → finalize`. Lite: `decode → beats → chords (mixture) → finalize`. URL imports prepend `url_import`. No orchestrator process: workers claim what is runnable.
- **Partial failure** uses `jobs.soft_depends_on` (the dependency must have finished, not succeeded; it never cancels): `tag → separate/stem_post`, `stem_post → chords/notes.*` and everything `→ finalize` are soft, so a failed separation leaves chords and notes running on the mixture. Critical stages (`url_import`, `decode`, `beats`) are hard edges: when one fails, the queue cancels its dependents. `finalize` always runs last and ends the analysis `failed` when no beats were recorded.
- **Optional inputs count only when an artefact row records their object**, so a failed or cancelled upstream stage reads as unavailable even if an earlier attempt left an object behind.
- **Stage contract:** every stage is idempotent (fixed output keys; a re-run overwrites identical content). Skip logic and cache keys: `03` "Keys". Stage list and fallbacks: `06-ml-pipeline-service.md`.
- **The analysis never aborts on a non-critical stage failure;** `summary` says what is missing. Partial results stream over SSE to the waiting screen, but the practice screen opens only after the whole analysis finishes (`29` §4).
- **Realtime:** a trigger does `NOTIFY job_events, '<analysis_id>'` on every event insert. The API keeps one `LISTEN` connection, opened with the first SSE subscriber and closed with the last (no idle connection while Railway sleeps), plus a 5 s poll per stream. Event semantics: `04`.

## 4. Client/server split (D6)
| Concern | Where |
|---|---|
| Decode for instant playback | Client (Mediabunny/WebCodecs) |
| Authoritative decode, `audio_hash`, ffprobe validation | Server (ML worker): browser decoders resample differently |
| Beats, tagging, separation, chords, transcription | Server |
| Quantize, fret DP, level, transpose, corrections, alphaTex | Server `finalize` and a client Worker, same `music-core` code (`07-music-algorithms.md`) |
| Time-stretch, mixing, loop, click | Client AudioWorklet |
| Notation rendering | Client alphaTab Worker |

## 5. Sync
Practice data (loops, attempts, corrections) syncs with idempotent batched POSTs keyed by client-generated UUIDv7 ids; the offline queue lives in IndexedDB.

## 7. Degradations
| Failure | Behaviour |
|---|---|
| Separation fails | Chords and notes run on the mixture (§3); the library shows "Chords only" |
| No worker online | The API writes `analysis.waiting` (`04`); jobs wait in the queue |
| API down | Loaded songs keep playing; the sync queue holds edits |
