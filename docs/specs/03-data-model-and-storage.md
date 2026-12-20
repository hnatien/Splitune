---
title: Data model and storage
---

# Data model and storage

Postgres holds metadata, practice data, corrections, billing state and job state; object storage holds audio and analysis JSON (never large JSON in Postgres). Implements D7 (per-user private data). The schema is the code: `packages/db/src/schema/` (Drizzle; `analysis.ts`, `library.ts`, `practice.ts`, `queue.ts`, `billing.ts`, `auth.ts`, `compliance.ts`, `ops.ts`), migrations in `packages/db/migrations/` (forward-only; pending ones apply in one transaction). Queue protocol, role grants and SQL: `packages/db/README.md`. Wire enums come from `@splitune/contracts`, so database checks and the API accept the same values.

## Invariants
- Everything user-derived is keyed by `user_id`; no table or bucket path is shared between users for derived content. Example songs are the exception because the content is Splitune's own (see Examples).
- RLS is defence in depth behind the API's ownership checks. `withUser()` sets `app.user_id` and `SET LOCAL ROLE app`, so policies apply even when the API connects as the owner. `WITH CHECK` also requires the parent row to be visible (FK checks ignore RLS). Tables without `user_id` (`sync_points`, `stage_runs`, `jobs`) are scoped through their parent. Policies that need to read their own table go through a `SECURITY DEFINER` function (`app_owns_analysis()`).
- `songs unique (user_id, audio_hash)`: one song per audio per user, whatever part it is on (`29` §4). A second user with the same file gets their own song, analysis and artefacts.
- A second song of the same audio (different file of one recording, "Import anyway", second URL import) keeps `audio_hash` null: decode's update violates the key and the ML worker leaves the row as is. It still plays and analyses.
- `dmca_notices`, `dmca_actions` and `audit_log` survive user deletion (legal record) and hold no audio. DMCA tables are dormant in personal mode (`25`).
- `analyses.requested_instrument` is null for a song-level analysis; `part_views` maps each part `summary.json` lists to its recommended view, and `recommended_view` is the first listed part's. The library reads `part_views[songs.instrument]`, falling back to `recommended_view`.
- Versions are per song: a new run is `max(version) + 1` with the song row locked.
- Song status follows the latest analysis: `importing` (URL download) → `analysing` → `ready` / `partial` / `failed`, set by the API at creation, `url_import` and finalize.
- Job events: ids follow commit order within an analysis (a `BEFORE INSERT` trigger takes the analysis row lock before `nextval`), so SSE paging by id never skips an event. `app` may insert only `analysis.waiting` and the `stage.completed` of reused `decode`/`beats`.
- `analytics_events` stores a salted `user_hash`, never `user_id` (`16`).

## Keys
| Key | Formula | Purpose |
|---|---|---|
| `audio_hash` | `sha256(PCM_f32le_44100_stereo)` computed server-side after ffmpeg decode. The client never reproduces it | Per-user dedupe; artefact header |
| `uploads.file_sha256` | `sha256(original file bytes)`, computed in a Worker before upload | "You already have this song" for byte-identical files |
| Stage cache key | ML worker: `sha256(scope \n audio_id \n stage \n sorted("model_id@version:weights_sha256") \n canonical_json(params))`. `scope` = `global` in personal mode (`cache_scope: global`), `user_id` in the commercial design (D7). `audio_id` = `audio_hash`, except `decode`, which produces it: there it is the sha256 of the source file. `params` are effective params (defaults filled in); decode includes the ffmpeg version | Skip a stage when identical inputs were processed |
| Analysis idempotency key | Full: `sha256(user ‖ source ‖ full ‖ pipeline_version ‖ config_profile)` (no instrument: asking for another instrument returns the same run). Lite adds the instrument. `source` = `upload:<upload_id>` or `url:<import_id>` (`audio_hash` is unknown before decode). Reruns: `sha256(user ‖ rerun ‖ analysis ‖ Idempotency-Key header or random id)` | `POST /analyses` returns the existing run; a failed run is retried by rerun, not by a repeated POST |
| Client op ids | UUIDv7 from the device | Offline-safe idempotent sync of corrections, attempts, sessions |

- Song-level `separate`/`stem_post` have their own cache keys (`scope` instead of instrument, target, mix-minus mode); part-level keys are unchanged. A notes stage's key does not hold `required`, so a part's notes are shared across analyses.
- **Cache reuse:** a finished `stage_runs` row with the same key (this analysis first) whose artefact rows all exist and whose objects still match their sha256. Same analysis: no work. Another analysis: artefacts re-issued under its own keys with `analysis_id`/`user_id`/`artefact_version`/`created_at` rewritten.
- `pipeline_version` is the deployed commit (`RAILWAY_GIT_COMMIT_SHA` or `PIPELINE_VERSION`); re-analysing an older song after a deploy is a re-run after a model upgrade and uses no allowance (`23` §2).
- Decoded FLAC lives only on the worker Mac: `{ML_CACHE_DIR}/decoded/{audio_hash}.flac`. A missing file is re-decoded from `inputs.source` and checked against `audio_hash`.

## Object storage layout
Personal mode: one bucket, `splitune-media` (R2; SeaweedFS locally). Keys never contain titles or emails. Builders and path guards: `packages/storage/src/keys.ts` (`artefactKey`, `stemKey`, `renderKey`, `recordingKey`, `rawVideoKey`, `examplePrefix`, `assertWithin`); they reject anything that could leave `u/{user_id}/`.
```
u/{user_id}/raw/{upload_id}/source.{ext}      # only a sanitised extension of the file name survives
u/{user_id}/raw/{import_id}/source.bin        # URL import; decode sniffs the container
u/{user_id}/raw/{import_id}/video.mp4         # optional; the raw sweeper keeps it while the song exists
u/{user_id}/a/{analysis_id}/v{n}/...          # manifest, beats/chords/notes/tab/summary JSON, stems/{stem_id}.m4a|webm, render/{instrument}.alphatex
u/{user_id}/rec/{recording_id}.webm
assets/examples/{example_id}/{build}/...      # Splitune-owned example songs; build = UTC stamp, so a rebuild never overwrites cached files
```
- Access is only through signed URLs issued after an ownership check (GET 15 min; PUT parts 1 h). No public buckets, no client listing. Encryption at rest is the provider default.
- Personal mode sets no expiry rules on the bucket except R2's default 7-day abort of incomplete multipart uploads; the sweeper does all expiry.
- Local SeaweedFS gets the CORS rules of `infra/r2/cors.json` from `infra/seaweedfs/cors.json` (applied by `seaweedfs-init`).

## Examples
`apps/api/examples.json` (schema `ExamplesManifest`) lists the shared builds; the API ships it (or reads `EXAMPLES_MANIFEST`). Build-time analyses belong to the `system` user; runtime needs no system rows. `examples.claim` gives the learner a `songs` row (`source_kind 'example'`, `ready`), a finished `analyses` row (type `full`, never charged) and `artefacts` rows pointing at the shared `object_key`s with `expires_at` null. A restrictive RLS policy lets `app` insert artefacts only for `object_key LIKE 'assets/examples/%'`. Deleting the song deletes the rows; the shared objects stay. Two examples can be parts of one recording (`stitch-up` guitar and bass): the second claimed adds its analysis to the same song; a replay adds nothing. A user's own upload of the recording is reused as is.

## Usage and billing
- `usage_ledger` rows are reserved in the run's own transaction: `reserve()` takes `pg_advisory_xact_lock(hashtextextended('usage:'||user))`, counts, inserts, or throws `AllowanceExhaustedError` (everything rolls back). A repeated idempotent request is not charged. Deleting a song mid-run keeps the unit (`analysis_id` set null).
- Trigger `analyses_release_unearned_usage` deletes an analysis' ledger rows when it ends `failed`/`cancelled`, or `done`/`partial` without its headline stage (`stem_post` for full/welcome, `chords` for lite) in `done`/`fallback`, whichever role ends the run.
- `billing_events.id` is the provider event id, so webhooks apply once.

## Practice data
- `practice_sessions.instrument` is the part the session started on (null where never recorded); a replay never rewrites it.
- Attempts on another user's or a deleted loop keep `loop_id = null`; a clean attempt raises `loop_clips.best_clean_tempo_pct`.
- `trainer` on a loop clip is the speed-ladder JSON (`21` V1; shape in contracts `loops.ts`).

## Retention and deletion
| Event | Action |
|---|---|
| Song deleted | DB rows cascade; in the same transaction `delete_prefix` jobs are enqueued (`runner: node`, payload `{ user_id, prefixes }`, prefixes under `u/<user_id>/`, ending `/`, no `.`/`..`; policy `jobs_owner_cleanup` enforces it), twice: now, and after 30 min (`CLEANUP_REPEAT_AFTER_S`) for objects a still-running stage may upload. Running jobs lose their lock; queued ones disappear. Clients purge local caches on next sync |
| Account deleted | Revoke sessions, cancel subscription, delete all `u/{user}/` prefixes, hard-delete rows; `purge_after` in the response; keep records the law requires |
| Stems unused 180 days | Swept; `artefacts.purged_at` set, JSON kept; the library shows "Stems expired" from `purged_at`. A rerun of a swept run uses no allowance |
| Raw uploads | Kept (expiry optional) |
| Export bundles | 24 h |
| YouTube titles | `youtube_refs.fetched_title` nulled after 30 days |
| DB dumps | 14 |
| DMCA takedown | Dormant in personal mode (`15`) |

Sweeper and cascade jobs are idempotent and logged to `audit_log` (`15`).

## Song merge (migration `0018`)
Per `(user_id, audio_hash)` group a practisable song (`ready`/`partial`) stays before one that is not, then the most recently opened; the others' `loop_clips` and `practice_sessions` move to it (a moved session gets `instrument` = the deleted song's part), the others are deleted with their uploads, analyses, artefacts and corrections, and their objects go through two `delete_prefix` jobs. A claimed example's analysis prefix is empty (shared objects stay). `player_state`, YouTube reference and corrections of deleted songs are not carried over. Songs without `audio_hash` are never merged. Test: `packages/db/test/song-merge.test.ts`.

## Uploads
Dedupe is by the file's bytes (`file_sha256`), never by `audio_hash` or instrument. `uploadsRepo.createUnlessDuplicate` checks and inserts under one advisory lock per user and file, and also counts another song's `pending` upload younger than one hour, so two imports of one file started together make one song.

## Open questions
- Whether to keep `practice_attempts` raw beyond 12 months or roll up to weekly aggregates.
