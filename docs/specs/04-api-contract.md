---
title: API contract
---

# API contract

oRPC + Zod 4. The contract in `packages/contracts/src/api/**` is the procedure list and the shapes; this doc holds the behaviour it does not show. It is implemented in `apps/api` and exported as OpenAPI 3.1 at `/v1/openapi.json` (`pnpm --filter @splitune/api openapi:check`). The app mounts the API in-process (`apps/web/app/server/api.ts`); server loaders call it without a network hop, forwarding the visitor's cookie.

## Conventions
- **Format:** JSON under `/v1/*`, `snake_case` fields matching `05`. Only additive changes within v1. JSON bodies ≤ 1 MiB.
- **Ids** made by the server are UUID v4, so never sort by id; only the ids a device makes (correction ops, sessions, attempts) are v7.
- **Auth:** cookie `splitune.session_token` (`__Secure-` prefix in production), HttpOnly, SameSite=Lax, 30 days rolling. Every procedure resolves resources through the session's `user_id`.
- **CSRF:** cookie-authenticated mutations must send `X-Splitune-CSRF: 1`, else 403 `forbidden` / `csrf_header_required`.
- **Recent sign-in:** `DELETE /v1/me` needs a sign-in within 10 min, else 403 `forbidden` / `reauth_required`.
- **Idempotency** is per procedure; a repeat returns the original result:
  - `POST /v1/analyses` by a key derived from the request (`03` "Keys").
  - Rerun by the `Idempotency-Key` header, which no other procedure reads. Without it every call is a new run.
  - Corrections, practice sessions and attempts by their client ids.
  - Example claim and `uploads.complete` by what they act on.
  - **Gap:** `POST /v1/songs` and loop create should be safe to repeat, but a retry whose first answer was lost makes a second row.
- **Pagination:** opaque keyset cursor that carries its sort (a cursor from another sort is `invalid_cursor`), `limit` default 50, max 100.
- **Rate limits** (fixed window; 429 sets `Retry-After`):
  - Per user: uploads 20/h; analyses, reruns and imports together 30/h; corrections 600/min; data exports 5/h.
  - Per IP: `POST /v1/auth/*` 10/min; public examples URL 300/min; `POST /v1/events` 120/min; CSP reports 60/min.
  - The client IP is the last `X-Forwarded-For` hop when `TRUST_PROXY=true`, else the socket.
- **CORS:** `CORS_ORIGINS` (default `APP_URL`), credentials, never a wildcard.
- **Logs** carry the path without its query and a salted `user_hash`, never the user id.

## Errors and error codes
One envelope, `ErrorEnvelope`. Codes and statuses are `ERROR_STATUS` in `packages/contracts/src/api/errors.ts`.
- `message` is user-safe, never carries exception text and is never rendered (`27` §5.6); the UI maps on `code` and `details`.
- `details` holds codes, not English; numbers go in separate fields.
- **`invalid_input`** issues are `{ path, code }`, with Zod's code or ours, such as `empty_range` (a loop that ends before it starts) or `feature_disabled` (loop `trainer` while `v1.speed_trainer` is off).
- **`not_found`** answers both unknown and not-yours, so ids cannot be enumerated.
- **`forbidden`** is only for CSRF and recent sign-in. A spent allowance is 402 and a feature switched off is `invalid_input`.
- **`conflict`** is for an upload already completed or aborted (no reason given), or has a `details.reason`:
  - `upload_expired`: an upload's parts are asked for or completed after 7 days;
  - `source_not_ready`: `POST /v1/analyses` finds no completed upload;
  - `already_subscribed`: checkout for a plan that is not above the current one;
  - `subscription_state`: a portal action the subscription's state does not allow.
- **`analysis_cap_reached`** (402): `type` `welcome` means Free with the Welcome analysis used, so `resets_at` is null. `upgrade_available` is false on Ultra.
- **URL import** (`25` §4): `url_unsupported` (422; reason `import_disabled` when the `import.url` flag is off). `url_download_failed` and `url_bot_check` (502; the site asked for proof that we are not a bot) arrive as the `url_import` stage's `error_code`.

## Public procedures
**Me**
- In `GET /v1/me`, a usage `cap` of null means no cap. Changes of `training_opt_in` are audited.
- Privacy, billing and events have contracts of their own, so the practice bundle does not carry their schemas. The web loads the billing client only on billing pages.

**Songs**
- `GET /v1/songs/{id}` also sets `last_opened_at`.
- `PATCH` replaces `player_state` as a whole. `instrument` sets the current part and nothing else (no analysis, job or ledger row).
- `PlayerState.parts` holds state per part; the top-level `view` and `mix` stay as the fallback.
- A list item has `uploading: true` while an upload under an hour old is pending and the song has no analysis (`13` §2).
- `DELETE` also aborts the song's pending uploads in the bucket.
- Without an `instrument`, a new song starts on `primary_instrument`, else `guitar`.

**Uploads** never pass through the API.
- **Implementation notes (limits):** ≤ 500 MB (`file_too_large`); ≤ 20 minutes, which only the decode stage can check; media types `audio/*`, `video/*`, `application/ogg`, `application/octet-stream` (else `unsupported_media`).
- Parts are 8 MiB (larger if needed to stay ≤ 10 000). Each part URL signs its exact Content-Length and lives 1 h.
- `complete` needs parts 1…n exactly once and does not start an analysis. Called again it answers the same, also when storage had put the parts together but the first answer was lost.
- A pending upload can be continued for 7 days. `DELETE` aborts only pending uploads.
- A duplicate is the user's latest completed upload with the same `file_sha256` that is still attached to a song, or a pending one under an hour old; `allow_duplicate` skips both. `lookup` checks completed uploads only.

**Analyses**
- A Full analysis is song-level whatever `instrument` says: the instrument only orders the summary and picks the mixture-transcription fallback, and never changes `songs.instrument`. Lite is for one instrument.
- Entitlement, cap and queue priority: `14` §2, `23`.
- A URL song whose download never succeeded gets a new `url_import`.
- `rerun`: Full is song-level around the current part; Lite keeps its instrument. Which reruns are free: `14` §2.
- A stage shows its run, else its job (`queued` → `pending`, `cancelled` → `skipped` with `dependency_failed`). Reused decode/beats come from the base analysis.
- A skipped notes stage has an `error_code` (`part_absent`, `stems_unavailable`). A failed stage that was worked around has a `fallback_reason`.

**Artefact URLs** are signed for 15 min. Stems of a claimed example sign inside the example's prefix. The stems document is read once for the stems asked for together.

**Corrections**
- Each op of a batch is validated on its own: the valid ones are saved and the others named in `rejected`, so one bad op never costs its batch.
- Ops always append at the artefact's next `rev`, and the effective view applies them in `rev` order (`05`). There is no conflict detection between devices.

**Practice:** the web asks `GET /v1/progress` with `days=31` once for every song: a stable URL the service worker caches.

**Examples:** listing and signing need no session. The authorization matrix test lists the public procedures explicitly and checks that they answer anonymous callers.

**Import URL**
- A link the user already added answers `duplicate_of_song_id`. The spellings of one YouTube video count as one link; a song whose import failed does not count. `allow_duplicate` adds it anyway.
- URLs naming an IP address, a single-label host or `.local`/`.localhost`/`.internal`/`.lan`/`.home.arpa` answer `url_unsupported` (the worker also disables yt-dlp's generic extractor).
- The URL lives only on `songs.source_url`, never in job payloads.

**Billing:** mock sessions are HMAC-signed, last 1 h and are bound to the user (anyone else: 404 `billing_session_invalid`).

## Internal endpoints
Not in OpenAPI. Workers have no callbacks: they write to Postgres.
| Path | Auth | Purpose |
|---|---|---|
| `POST /internal/billing/webhook` | `splitune-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "webhook.<t>.<body>")>`, ±300 s | 401 bad signature, 400 invalid payload or unknown user, 200 `{received, applied}`; applied once per event id |
| `POST /internal/dev/clock {advance_days}` | Session + CSRF header | 404 unless `ENABLE_DEV_CLOCK=true`; moves the billing clock and settles what is due |
| `POST /internal/csp-report` | None | CSP violation reports, logged (`17` §5) |
| `GET /internal/health`, `/internal/ready` | None | Liveness; DB ping |

## Following an analysis
There is no stream. The app asks for `GET /v1/analyses/{id}` again while it is `queued` or `running`: every 3 s for the first minute it is watched, every 10 s after that, and when the window gets focus. At an end state it stops, then reads the song and the library once.
- `progress` is the share of finished jobs, at most 0.99 until finalize sets 1.
- `waiting_for: python | node` says that a runnable job waits for a runner with no fresh heartbeat (under 2 min) that speaks the job's `protocol` (`25` §5).
- What changed between two answers is what is announced (`26` §13); a first answer is never news.
- The pipeline still writes `job_events` as its record; no route serves them.
