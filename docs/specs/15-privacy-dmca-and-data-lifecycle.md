---
title: Privacy, DMCA operations and data lifecycle
---

# Privacy, DMCA operations and data lifecycle

Copyright and legal processes are out of scope (`25-personal-mode.md`), so there is no DMCA program; a public version starts that work from scratch (`25` §8). What runs: the lifecycle jobs (§3) and privacy self-service (§4).

## 1. Lawful-input guardrails
- There is no rights checkbox (`13`): `rights_warranty` is optional on upload and, when sent, is stored as `uploads.rights_warranty_at`.
- A pasted URL is downloaded by the worker (`yt-dlp`, `13` §6, `25` §4); there is no YouTube embed.
- No public sharing of stems, tabs or analyses; signed URLs are per request and expire.

## 3. Data lifecycle jobs
- They run in a node worker (`apps/node-worker`) that logs in a second time as `maintenance`. Without `NODE_WORKER_MAINTENANCE_DATABASE_URL` none of them runs.
- The scheduler (`src/scheduler.ts`) claims each run in `schedule_runs` by compare-and-set, so a job runs once per due time across workers and restarts. A sleeping machine catches up when it wakes.
- Every job is idempotent.
- A job that deletes stems, raw uploads, YouTube titles or expired rows writes `audit_log` (actor `lifecycle`) when it changed something. `expire-exports`, `pg-dump` and `daily-digest` write none; their record is `schedule_runs`.

Nightly means `LIFECYCLE_NIGHTLY_AT` (default 03:30 local).

| Job | Schedule | Logic |
|---|---|---|
| `sweep-stems` | nightly | Deletes the stem files of a song not opened for 180 days (`LIFECYCLE_STEMS_INACTIVE_DAYS`). See below. |
| `sweep-superseded-stems` | nightly | Deletes the stem files of an analysis that a newer one replaced more than 14 days ago (`LIFECYCLE_STEMS_SUPERSEDED_DAYS`). See below. |
| `refresh-youtube-data` | nightly | Sets `youtube_refs.fetched_title` to null when older than 30 days. It fetches nothing. |
| `pg-dump` | nightly, only with `PG_DUMP_DIR` | `pg_dump --format=custom --no-owner` as maintenance, of every schema the role may use (others, such as the listening app's, are skipped and reported). Keeps the newest `PG_DUMP_KEEP` (14). Restore: `19` §6. |
| `prune-retention` | nightly | Deletes old rows in batches of 5,000, each its own statement (no long snapshot); one `retention.pruned` audit entry with counts. See below. |
| `expire-exports` | hourly | Deletes data-export bundles after `expires_at`. |
| `expire-raw-uploads` | hourly, only with `LIFECYCLE_EXPIRE_RAW_UPLOADS=true` | Past `uploads.expires_at`: deletes the object, sets `status='expired'`. Off by default: raw uploads are kept. |
| `daily-digest` | daily at `DIGEST_AT` | `16` §1. |
| `delete-song` | on demand | Cascade per `03`; enqueues object deletes by prefix. |
| `delete-account` | on demand | §4. |

- **`sweep-stems`:** both the song's `last_opened_at` (or `created_at`) and the artefact itself must be older than the limit. It deletes `…/v{n}/stems/`, sets `artefacts.purged_at` and keeps `stems.json`. It never sweeps examples (`assets/examples/…`) or the stems of an account on Ultra with a live subscription (`23` §7).
- **`sweep-superseded-stems`:** the newer analysis of the same song must be done or partial; one that failed or still runs replaces nothing. This is safe because the API serves only a song's latest analysis (or the newest finished one while the latest runs), and loops, attempts and corrections do not point at stems. Same purge as `sweep-stems`.
- **Stems expired:** the library shows "Stems expired" from `purged_at`. Practice plays the song's own audio and shows `practice.stems_expired` with "Re-create stems", a **free** rerun.
- **`prune-retention` scope:**
  - `job_events` older than 30 days (`LIFECYCLE_JOB_EVENTS_DAYS`) of ended analyses, except `stage.failed` (the record of what went wrong in an analysis).
  - Ended account jobs (`analysis_id` null: `delete_prefix`, `export_user_data`, `delete_account`) older than 90 days (`LIFECYCLE_ACCOUNT_JOBS_DAYS`) that no job lists in `depends_on`/`soft_depends_on`.
  - `rate_limits` rows whose window started more than a day ago.
  - `analytics_events` older than 12 months (`LIFECYCLE_ANALYTICS_EVENTS_DAYS`).
- **Analysis jobs are kept while their analysis exists:** the API builds the stage list from them (`toAnalysis`), the library counts them, and a URL song's audio is found through its `url_import` payload. `stage_runs` stay with the analysis.

## 4. Privacy baseline
- **Minimisation:** no contacts, location or ad identifiers; analytics use pseudonymous ids (`16`). A real name is never asked for, but a Google sign-in stores the profile's name and email, and the name is shown until the user sets a display name.
- **Delete my account:** `DELETE /v1/me` needs a sign-in within 10 minutes, else 403 `reauth_required` (password again, or Google for a Google-only account).
  - One transaction sets `users.deleted_at` (its sessions resolve to signed out) and enqueues `delete_account`; then every session ends.
  - The worker deletes `u/{user}/`, hard-deletes the rows (users cascade; analytics events by user hash, rate-limit counters, the user's other account jobs), deletes the prefix again, verifies it is empty, and empties its own job payload.
  - If an analysis stage was running, a follow-up pass runs 30 min later.
  - Only `audit_log` keeps the id. Mock subscriptions are plain rows, so deleting them is the "cancel at provider".
- **Download my data:** `POST /v1/me/export` (one pending at a time, 5/h), `GET /v1/me/export`. The worker writes `u/{user}/exports/{id}.json` (`DataExport` schema in contracts) with 24 h links to the user's own uploads; the API presigns the bundle until `expires_at` (24 h).
- **Consent:** `training_opt_in` is a Switch in Settings → Privacy, off by default, stored and audited; nothing trains on it.
