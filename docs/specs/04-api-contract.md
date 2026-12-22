---
title: API contract
---

# API contract

oRPC + Zod 4 in `packages/contracts/src/api/**` (the contract is the procedure list: `router.ts`, `billing-router.ts`, `privacy-router.ts`, `events.ts`), implemented in `apps/api` (`src/procedures.ts`), exported as OpenAPI 3.1 at `/v1/openapi.json` (`pnpm --filter @splitune/api openapi:check`). The app mounts the API in-process (`apps/web/app/server/api.ts`); server loaders call it without a network hop, forwarding the visitor's cookie.

## Conventions
- JSON over HTTPS under `/v1/*`; `snake_case` fields matching `05`; ids are UUIDv7 strings (auth user ids excepted). Additive changes only within v1.
- **Auth:** Better Auth at `/v1/auth/*`; cookie `splitune.session_token` (`__Secure-` prefix in production), HttpOnly, SameSite=Lax, 30 days rolling. Cookie-authenticated mutations must send `X-Splitune-CSRF: 1` (else 403 `forbidden`, `details.reason = csrf_header_required`). `requireRecentAuth` (sign-in within 10 min, else 403 `details.reason = reauth_required`) guards `DELETE /v1/me` and email change. Every procedure resolves resources through the session's `user_id`.
- **Idempotency:** mutating procedures accept `Idempotency-Key` or `client_*_id` fields; a repeat returns the original result.
- **Pagination:** opaque keyset cursor that carries its sort (a cursor from another sort is `invalid_input` / `invalid_cursor`), `limit` default 50, max 100.
- **Rate limits** (Postgres fixed window, `rate_limits` table; `17`): auth 10/min per IP on `POST /v1/auth/*`; uploads 20/h per user; analyses, reruns and imports 30/h per user; corrections 600/min; data exports 5/h per user; public examples URL 300/min per IP; `POST /v1/events` 120/min per IP; CSP reports 60/min per IP. Client IP = last `X-Forwarded-For` hop when `TRUST_PROXY=true`, else the socket. 429 sets `Retry-After`.
- **CORS:** `CORS_ORIGINS` (default `APP_URL`), credentials, no wildcard. JSON bodies ≤ 1 MiB.
- **Logs:** pino JSON with `request_id`, method, path without query, status, duration, salted `user_hash`.

## Error codes
One envelope `{ code, message, details?, retry_after_s? }` (`ErrorEnvelope`). Codes and statuses are `ERROR_STATUS` in `packages/contracts/src/api/errors.ts`. Rules:
- `message` is user-safe, never carries exception text and is never rendered (`27` §5.6); the UI maps on `code` and `details`.
- `details` holds codes, not English: `invalid_input` issues are `{ path, code }` (Zod's code or ours: `invalid_cursor`, `part_out_of_range`, `parts_incomplete`, `parts_mismatch`, `variant_needs_stem_id`, `not_a_stems_artefact`); numbers go in separate fields.
- `not_found` answers both unknown and not-yours, so ids cannot be enumerated. `forbidden` is for plan/feature gates and CSRF/re-auth.
- `conflict`: idempotency key reused with a different body; upload already completed; `details.reason = source_not_ready` when `POST /v1/analyses` finds no completed upload; `already_subscribed` on checkout; a correction's `base_rev` behind the current rev (details carry the current rev).
- `analysis_cap_reached` (402) details: `type` = `welcome` (Free, Welcome used, `resets_at` null) | `full` | `lite`; `upgrade_available` = a higher plan exists (false on Ultra, `23` §7). Re-runs with a different `pipeline_version` are never charged or refused.
- `rate_limited` carries `retry_after_s`. `url_unsupported` (422) and `url_download_failed` (502; usually arrives as `stage.failed` on SSE) are the URL-import codes (`25` §4); `url_unsupported` with `details.reason = import_disabled` when the `import.url` flag is off. `feature_disabled` refuses loop `trainer` while `v1.speed_trainer` is off.

## Public procedures
The contract lists them; this section keeps the behaviour the contract does not show.
- **Me:** `GET /v1/me` returns profile, plan, usage (`cap: null` = no cap), entitlements, flags. `training_opt_in` changes are audited. `POST/GET /v1/me/export` and `DELETE /v1/me` (202 `{ purge_after }`) live in `privacyContract`; billing in `billingContract`; `POST /v1/events` in `eventsContract`, so the practice bundle does not carry their schemas.
- **Songs:** `GET /v1/songs/{id}` also sets `last_opened_at`. `PATCH` replaces `player_state` as a whole; `instrument` sets the current part and nothing else (no analysis, job or ledger row). `PlayerState.parts` is optional per-part `{ view?, mix? }`; the top-level `view` and `mix` stay as the fallback. `GET /v1/songs` filters `q`, `instrument` (by `parts`, else the part the song is on), `status` (`analysing` covers importing), `sort` (`last_practised|added|title`); items carry `parts`, `latest_analysis`, `stems` (`available|expired|none`), `best_clean`. `POST /v1/songs` and `import-url` take an optional `instrument` (default: `primary_instrument`, else `guitar`). `GET /v1/songs/{id}/media?kind=source|video` signs the song's own audio or the URL import's video (the own audio has no artefact id).
- **Uploads:** never pass through the API. Limits: ≤ 500 MB (`file_too_large`); media types `audio/*`, `video/*`, `application/ogg`, `application/octet-stream` (else `unsupported_media`); parts of 8 MiB (larger if needed to stay ≤ 10 000), each part URL signs its exact Content-Length, 1 h, refreshed by `/parts`. `complete` needs parts 1…n exactly once, sets `uploaded` and does not start analysis. `DELETE` aborts only pending uploads. `POST /v1/uploads` returns `{ duplicate_of_song_id }` for the user's latest completed upload with the same `file_sha256` (still attached to a song) or a pending one under an hour old; `allow_duplicate` skips both. `GET /v1/uploads/lookup?file_sha256=` checks completed uploads only. `rights_warranty` is optional (`15` §1).
- **Analyses:** `POST /v1/analyses` returns 202 `{ analysis_id, status }`; `instrument` is optional; a Full analysis is song-level whatever it says (the instrument only orders the summary and picks the mixture-transcription fallback) and never changes `songs.instrument`; Lite is for one instrument. Entitlement and cap: `23`, `admitAnalysis()` in `apps/api/src/entitlements.ts`; a Free user's first full run is the Welcome analysis; Plus runs get priority 50, Free 100. A URL song whose download never succeeded gets a new `url_import`. `rerun`: Full is song-level around the current part, Lite keeps its instrument; failed runs and reruns after a model upgrade never count. `GET /v1/analyses/{id}`: a stage shows its run, else its job (`queued` → `pending`, `cancelled` → `skipped` with `dependency_failed`); reused decode/beats come from the base analysis. A skipped notes stage shows `skipped` with its `error_code` (`part_absent`, `stems_unavailable`) and sends no event beyond `progress`.
- **Artefact URLs:** `GET /v1/artefacts/{id}/url?variant=&stem_id=` signs 15 min; `variant` (`opus_webm|aac_mp4`, default aac) needs `stem_id`. Stems of a claimed example sign inside the example's prefix. Swept stems: `ArtefactIndexEntry.purged_at`.
- **Corrections:** batch `{ ops: [{ client_op_id, op }] }`, idempotent on `client_op_id`, validated with `CorrectionOp`; revs per artefact increase monotonically.
- **Practice:** `POST /v1/practice/sync` dedupes sessions and attempts by client ids; each session takes an optional `instrument`. `GET /v1/progress?song_id=&days=` (1–366): clips (`name`, `last_attempt_at` over all time), attempts (with `client_session_id`), sessions (`passes`, `clean_passes`, `instrument`); the web asks `days=31` once for every song, a stable URL the service worker caches.
- **Examples (public):** `GET /v1/examples`, `GET /v1/examples/{id}/url`; `POST /v1/examples/{id}/claim` (session, idempotent) takes the device's loops with ids, sessions, attempts, corrections, `player_state`, instrument, level and returns `{ song_id }`. Public procedures are listed explicitly in the authorization matrix test, which checks they answer anonymous callers.
- **Import URL:** `POST /v1/songs/import-url` `{ url, instrument?, type, download_video? }` → 202 `{ song_id, analysis_id, status }`. URLs naming an IP address, a single-label host or `.local`/`.localhost`/`.internal`/`.lan`/`.home.arpa` → 422 `url_unsupported` (the worker also disables yt-dlp's generic extractor). The URL lives only on `songs.source_url`, never in job payloads.
- **System:** `GET /v1/system/worker-status` (online = heartbeat under 2 min), `GET /v1/system/stats` (median stage times for the ETA).
- **Billing** (`billingContract`): checkout/portal return mock URLs (`25` §2); mock sessions are HMAC-signed, 1 h, bound to the user (anyone else: 404 `billing_session_invalid`); the web loads that client only on billing pages.

## Internal endpoints
Not in OpenAPI. Workers have no callbacks: they write to Postgres.
| Path | Auth | Purpose |
|---|---|---|
| `POST /internal/billing/webhook` | `splitune-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "webhook.<t>.<body>")>`, ±300 s | 401 bad signature, 400 invalid payload or unknown user, 200 `{received, applied}`; applied once per event id |
| `POST /internal/dev/clock {advance_days}` | Session + CSRF header | 404 unless `ENABLE_DEV_CLOCK=true`; moves the billing clock, settles renewals/expiry/reminders |
| `POST /internal/csp-report` | None | CSP violation reports, logged (`17` §5) |
| `GET /internal/health`, `/internal/ready` | None | Liveness; DB ping |

## SSE
`GET /v1/analyses/{id}/events` is an oRPC event iterator of `JobEvent` (`packages/contracts/src/api/events.ts`): `stage.started`, `stage.completed {artefact?}`, `stage.failed {error_code, fallback?}`, `progress {value}`, `analysis.waiting`, `analysis.done {status}`.
- Each event's `id` is `job_events.id`; `Last-Event-ID` resumes; a keep-alive comment every 15 s (Railway closes idle streams after 5 min and caps them at 15 min; the client reconnects). The stream ends after `analysis.done`, or when the analysis is gone. A 404 for someone else's analysis is a plain JSON error, not an SSE frame.
- Events carry no URLs, so replays never hand out stale signatures; the client fetches artefact URLs on `stage.completed`.
- `progress` is the share of finished jobs, at most 0.99 until finalize sets 1.
- `analysis.waiting { reason: queued_waiting_for_worker, runner }` is written at creation and by open streams (15 s check) when runnable jobs wait for a runner with no fresh heartbeat; at most one per stall.
- `stage.failed.fallback` is a `MachineCode` (e.g. `stems_unavailable`). `stage` is a `StageName` (`06`).
