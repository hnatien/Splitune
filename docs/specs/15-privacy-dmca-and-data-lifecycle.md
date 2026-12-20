---
title: Privacy, DMCA operations and data lifecycle
---

# Privacy, DMCA operations and data lifecycle

Personal mode (`25-personal-mode.md`): copyright and legal processes are out of scope, so no DMCA program, counsel parameters or launch checklist exist. If Splitune is ever opened to the public, that work starts from scratch. What runs: the lifecycle jobs (§3) as disk hygiene, and privacy self-service (§4).

## 1. Lawful-input guardrails
- Upload needs a required warranty checkbox (`rights_warranty`, stored as `uploads.rights_warranty_at`; 422 `rights_warranty_required`).
- A YouTube link only opens an embed and prompts for the user's own file; the server has no code path that takes a URL as audio input (`13`). No "rip/download from YouTube" copy.
- Watching the embed is never gated; entitlement checks never wrap the embed component.
- No public sharing of stems, tabs or analyses; signed URLs are per request and expire.

## 3. Data lifecycle jobs
Run by the Mac's node worker (`apps/node-worker`), logged in a second time as `maintenance` (`NODE_WORKER_MAINTENANCE_DATABASE_URL`; off without it). The scheduler (`src/scheduler.ts`) claims each run in `schedule_runs` by compare-and-set, so a job runs once per due time across workers and restarts, and a sleeping Mac catches up when it wakes. Jobs are idempotent and write `audit_log` (actor `lifecycle`).

| Job | Schedule | Logic |
|---|---|---|
| `sweep-stems` | nightly (`LIFECYCLE_NIGHTLY_AT`, default 03:30 local) | Deletes `…/v{n}/stems/` files of a stems artefact when its song's `last_opened_at` (or `created_at`) and the artefact itself are both older than 180 days (`LIFECYCLE_STEMS_INACTIVE_DAYS`); sets `artefacts.purged_at`; `stems.json` stays. Never sweeps examples (`assets/examples/…`) or the stems of an account on Ultra with a live subscription (`23` §7). |
| `sweep-superseded-stems` | nightly | Stems of an ended analysis that a newer done/partial analysis of the same song replaced more than 14 days ago (`LIFECYCLE_STEMS_SUPERSEDED_DAYS`). Safe because the API serves only a song's latest analysis (or newest finished one while the latest runs), and loops, attempts and corrections do not point at stems. A newer analysis that failed or still runs replaces nothing. Same purge as `sweep-stems`. |
| `refresh-youtube-data` | nightly | Refresh or null `youtube_refs.fetched_title` older than 30 days. |
| `pg-dump` | nightly | `pg_dump --format=custom --no-owner` as maintenance, of every schema the role may use (others, such as the listening app's, are skipped and reported), into `PG_DUMP_DIR`, keeping `PG_DUMP_KEEP` (14). Restore into an empty database with `pg_restore --no-owner --dbname=<url> <file>` after `pnpm db:roles` (grants name the roles). |
| `prune-retention` | nightly | Deletes in batches of 5,000 rows, each its own statement (no long snapshot); one `retention.pruned` audit entry with counts. See below. |
| `expire-exports` | hourly | Deletes data-export bundles after `expires_at`. |
| `expire-raw-uploads` | hourly, only with `LIFECYCLE_EXPIRE_RAW_UPLOADS=true` | `uploads.expires_at < now()` → delete object → `status='expired'`. Personal mode keeps raw uploads. |
| `daily-digest` | daily at `DIGEST_AT` | Digest email (`16`). |
| `delete-song` | on demand | Cascade per `03`; enqueue object deletes by prefix. |
| `delete-account` | on demand | See §4. |

- **Stems expired:** the library shows "Stems expired" from `purged_at`; practice plays the song's own audio and shows `practice.stems_expired` with "Re-create stems", a **free** rerun.
- **`prune-retention` scope:**
  - `job_events` older than 30 days (`LIFECYCLE_JOB_EVENTS_DAYS`) of ended analyses, except `stage.failed` (the practice screen replays those for the fallback a stage took).
  - Ended account jobs (`analysis_id` null: `delete_prefix`, `data_export`, `delete_account`) older than 90 days (`LIFECYCLE_ACCOUNT_JOBS_DAYS`) that no job lists in `depends_on`/`soft_depends_on`. **Analysis jobs are kept while their analysis exists**: the API builds the stage list from them (`toAnalysis`), the library counts them, and a URL song's audio is found through its `url_import` payload. `stage_runs` stay with the analysis.
  - `rate_limits` rows whose window started more than a day ago.
  - `analytics_events` older than 12 months (`LIFECYCLE_ANALYTICS_EVENTS_DAYS`, `16` §6).

## 4. Privacy baseline
- **Minimisation:** no real names; no contacts, location or ad identifiers; analytics use pseudonymous ids (`16`).
- **Delete my account:** `DELETE /v1/me` needs a sign-in within 10 minutes (else 403 `reauth_required`; password again, or Google for a Google-only account). One transaction sets `users.deleted_at` (its sessions resolve to signed out) and enqueues `delete_account`, then every session ends. The worker deletes `u/{user}/`, hard-deletes rows (users cascade; analytics events by user hash, rate-limit counters, the user's other account jobs), deletes the prefix again, verifies it is empty, and empties its own job payload. If an analysis stage was running, a follow-up pass runs 30 min later. Only `audit_log` keeps the id. Mock subscriptions are plain rows, so "cancel at provider" is the row deletion.
- **Download my data:** `POST /v1/me/export` (one pending at a time, 5/h), `GET /v1/me/export`. The worker writes `u/{user}/exports/{id}.json` (`DataExport` schema in contracts) with 24 h links to the user's own uploads; the API presigns the bundle until `expires_at` (24 h).
- **Consent:** `training_opt_in` is a Switch in Settings → Privacy, off by default, stored and audited; nothing trains on it.
