---
title: Data model and storage
---

# Data model and storage

Postgres holds metadata, practice data, corrections, billing and job state; object storage holds audio and analysis JSON (never large JSON in Postgres). Implements D7 (per-user private data). Schema: `packages/db/src/schema/`. Migrations, roles, queue protocol and SQL: `packages/db/README.md`.

## Invariants
- **Ownership:** everything user-derived is keyed by `user_id`; no row or bucket path with derived content is shared between users, except the example songs.
- **RLS is defence in depth** behind the API's ownership checks. `withUser()` sets `app.user_id` and `SET LOCAL ROLE app`, so policies apply even when the API connects as the owner.
  - `WITH CHECK` must also require the parent row to be visible, because FK checks ignore RLS.
  - Tables without `user_id` (`sync_points`, `stage_runs`, `jobs`) are scoped through their parent.
  - A policy that reads its own table goes through a `SECURITY DEFINER` function (`app_owns_analysis()`).
- **One song per audio per user:** `songs unique (user_id, audio_hash)`, whatever part the song is on (`29` §4). A second user with the same file gets their own song, analysis and artefacts.
- **A second song of the same audio** (a different file of one recording, "Import anyway", a second URL import) keeps `audio_hash` null: decode's update violates the key and the ML worker leaves the row as is. The song still plays and analyses.
- **Legal record:** `dmca_notices`, `dmca_actions` and `audit_log` survive user deletion and hold no audio. Nothing writes the DMCA tables in personal mode.
- **Recommended view:** the library reads `part_views[songs.instrument]`, falling back to `recommended_view` (the first listed part's). `requested_instrument` is null for a song-level analysis.
- **Versions are per song:** a new run is `max(version) + 1` with the song row locked.
- **Song status follows the latest analysis.** The API sets it at creation, then `url_import` and finalize.
- **Job events:** ids follow commit order within an analysis (a trigger locks the analysis row before `nextval`), so reading by id never skips one. `app` may insert only `analysis.waiting` and the `stage.completed` of reused `decode`/`beats`.
- **Unused columns:** nothing reads or writes `analyses.workflow_run_id`, `analyses.cost_usd_estimate`, `stage_runs.vendor_minutes` or `stage_runs.vendor_cost_usd`. Drop them only when no running app or worker still selects them.
- **Analytics:** `analytics_events` stores a salted `user_hash`, never `user_id` (`16`).

## Keys
| Key | Made from | Purpose |
|---|---|---|
| `audio_hash` | sha256 of the decoded PCM (f32le, 44.1 kHz, stereo), on the worker. The client never reproduces it | Per-user dedupe; artefact header |
| `uploads.file_sha256` | sha256 of the original file, in the browser before upload | "You already have this song" for byte-identical files |
| Stage cache key | scope, `audio_id`, stage, models with their weights' sha256, effective params; then device class and revision for the stages that have them (`splitune_ml_core/keys.py`) | Skip a stage whose identical inputs were processed |
| Analysis idempotency key | user, source, type, `pipeline_version`, `config_profile`; Lite adds the instrument | A repeated `POST /v1/analyses` returns the existing run |
| Rerun idempotency key | user, `rerun`, analysis, `Idempotency-Key` header or a random id | A repeated rerun returns the same run |
| Client op ids | UUIDv7 from the device | Offline-safe sync of corrections, attempts, sessions |

- **Stage key `scope`** is `global` (`CACHE_SCOPE`, personal mode); `user` keys by `user_id` instead (D7, `25` §8).
- **Stage key `audio_id`** is `audio_hash`, except for `decode`, which produces it: there it is the sha256 of the source file. Decode's params include the ffmpeg version.
- **`separate` and `stem_post` keys** hold the song's current part only when a rule belongs to it (piano's solo check and rescue), so switching between the other parts reuses the stems.
- **A notes stage's key** leaves out `required`, so a part's notes are shared across analyses.
- **Analysis key source** is `upload:<upload_id>` or `url:<import_id>`, because `audio_hash` is unknown before decode; `song:<song_id>` while a URL song has no successful download. A URL import's first run is keyed by user, import and type only, since every import makes a new song.
- **A Full key holds no instrument,** so asking for another instrument returns the same run. A failed run is retried by rerun, not by a repeated POST.
- **Cache reuse** needs a finished `stage_runs` row with the same key whose artefact rows all exist and whose objects still match their sha256. From another analysis, artefacts are re-issued under this one's keys with the ids, version and date rewritten.
- **`pipeline_version`** is the deployed commit, so re-analysing an older song after any deploy counts as a re-run after a model upgrade and uses no allowance (`23` §2).
- **Decoded FLAC** lives only on the worker machine that made it (`06` §5). A missing file is decoded again from `inputs.source` and checked against `audio_hash`.

## Object storage layout
One bucket, `splitune-media` (R2; SeaweedFS locally). Keys never contain titles or emails. Build keys only with `packages/storage/src/keys.ts`; its guards reject anything that could leave `u/{user_id}/`.

**Object layout:**
```
u/{user_id}/raw/{upload_id}/source.{ext}      # uploads and recordings; only a sanitised extension of the file name survives
u/{user_id}/raw/{import_id}/source.bin        # URL import; decode sniffs the container
u/{user_id}/raw/{import_id}/video.mp4         # optional; the raw sweeper keeps it while the song exists
u/{user_id}/a/{analysis_id}/v{n}/...          # analysis JSON, stems/{stem_id}.m4a|webm (older: tab JSON, render/{instrument}.alphatex)
u/{user_id}/exports/{export_id}.json          # data export bundle
assets/examples/{example_id}/{build}/...      # shared example songs; build = UTC stamp, so a rebuild never overwrites cached files
```
- Access is only through signed URLs issued after an ownership check (GET 15 min; PUT parts 1 h). No public buckets, no client listing.
- Local CORS rules (`infra/seaweedfs/cors.json`) are those of `infra/r2/cors.json` with local origins. Change both together.

## Example songs
`apps/api/examples.json` lists the shared builds; `EXAMPLES_MANIFEST` can replace it.
- **Notes on the `system` user:** it owns the build-time analyses of `pnpm examples:build`, which creates it if missing, as `pnpm seed` does. Runtime needs no system rows.
- **Claiming** gives the learner a song, a finished song-level analysis (type `full`, never charged) and `artefacts` rows pointing at the shared objects, with `expires_at` null.
- RLS lets `app` insert artefacts only for `object_key LIKE 'assets/examples/%'`.
- Deleting the song deletes the rows; the shared objects stay.
- Two examples cut from one recording share a song: the second claimed adds its analysis to it, and a replay adds nothing. A user's own upload of the recording is reused as is.

## Usage and billing
- **Reservation:** `reserve()` counts and inserts `usage_ledger` rows in the run's own transaction, under an advisory lock per user. `AllowanceExhaustedError` rolls everything back. A repeated idempotent request is not charged.
- **Deleting a song mid-run** keeps the unit.
- **Release:** a trigger (`analyses_release_unearned_usage`) gives the unit back, whichever role ends the run, when it ends `failed`/`cancelled`, or `done`/`partial` without its headline stage (`stem_post` for full/welcome, `chords` for lite) in `done`/`fallback`.
- **Billing events:** `billing_events.id` is the provider event id, so webhooks apply once.

## Practice data
- `practice_sessions.instrument` is the part the session started on; a replay never rewrites it.
- Attempts on another user's loop or a deleted one keep `loop_clip_id = null`. A clean attempt raises `loop_clips.best_clean_tempo_pct`.

## Retention and deletion
`15` §3–§4 owns the schedules, stem and row retention, exports and account deletion. Raw uploads are kept unless `LIFECYCLE_EXPIRE_RAW_UPLOADS` is on; an unfinished multipart upload can be continued for 7 days.
- **Song deletion** cascades the rows and, in the same transaction, enqueues `delete_prefix` jobs twice: for now, and for 30 min later (`CLEANUP_REPEAT_AFTER_S`), because a still-running stage may upload more objects. Running jobs lose their lock; queued ones disappear. Clients purge local caches on next sync.
- **A `delete_prefix` prefix** must be under `u/<user_id>/`, end in `/` and hold no `.` or `..`. The policy `jobs_owner_cleanup` enforces it.

## Uploads
Dedupe is by the file's bytes (`file_sha256`), never by `audio_hash` or instrument. The check and the insert share one advisory lock per user and file (`createUnlessDuplicate`), and count another song's `pending` upload younger than one hour, so two imports of one file started together make one song.

## Open questions
- Whether to keep `practice_attempts` raw beyond 12 months or roll up to weekly aggregates.
