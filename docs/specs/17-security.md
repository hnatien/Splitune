---
title: Security
---

# Security

Assets: users' uploaded recordings and derived stems/tabs (copyrighted works held privately per user), account and billing state, API and storage keys. Exposed (`25-personal-mode.md`): the Railway project `splitune` (public HTTPS). The workers on the owner's machines only connect outbound, to Railway Postgres (TCP proxy, TLS, restricted roles) and the R2 bucket (bucket-scoped token). Friends may have accounts, so per-user isolation stays.

## 2. Authorization
- **Every user-scoped query goes through a repository helper that requires `userId`** (enforced by lint, `02` §3). The server derives `user_id` from the session only; entitlements are computed server-side.
- **Postgres RLS** on user tables (`packages/db/migrations/0002_roles_and_rls.sql`) applies inside `withUser()` (`packages/db/src/client.ts`), which sets `app.user_id` and switches to role `app` for one transaction. There, a query that forgets its user filter still sees only the user's rows (`apps/api/test/rls.test.ts`).
- **A query on the bare pool is not limited by RLS:** the API connects as the database owner, which Better Auth and the rate limiter need. This is why the lint rule above exists.
- Background jobs use separate roles (`ml_worker`, `node_worker`, `maintenance`; grants in `packages/db/README.md`). Every role is created NOLOGIN; `pnpm db:roles` gives a login to those whose `DB_*_PASSWORD` is set.
- **Authz matrix** (`apps/api/test/authz-matrix.test.ts`) is generated from the routed `v1Contract` and fails if a routed procedure has no case: user B reads or modifies nothing of user A's (uniform 404). `songs.putYoutube`, `songs.deleteYoutube`, `songs.putSyncPoints` are in the contract but not routed; they join the matrix when routed.
- **Presigned URLs:** handlers sign only keys read from the user's own rows, or from the shared examples. Stem paths, which come from `stems.json`, must also stay inside the user's prefix (or the example's; `assertWithin`).
  **Gap:** the intended rule is that every signed key is checked against `u/{user_id}/`; `presignGet` and `presignUploadPart` check only that the key is well formed.
- GET URLs live 15 min; the data-export bundle and the upload links inside it live up to 24 h (`15` §4).
- No public buckets, no sharing endpoints; no titles or emails in object keys.
- `audit_log` records account deletions, training opt-in changes and what lifecycle jobs deleted (`15` §3).

## 3. Upload and media handling
- The client never uploads through the API: presigned multipart to `u/{user_id}/raw/{upload_id}/…`; a signed Content-Length caps each part.
- **Validation in `decode`:** ffprobe with `-probesize 5000000 -analyzeduration 5000000`; at least one audio stream; at most 20 min; source at most 500 MB; decode and encode wall-time 120 s, the whole stage 180 s; output frame check.
  **Gap:** there is no container or codec allowlist. The API checks only the declared media type (`04`), and `decode` accepts whatever ffprobe can read.
- **yt-dlp (URL import):** timeouts 60/150/80 s (metadata, audio, video), `--max-filesize` 500/750 MB, `-t` past 20 min, generic extractor off (it would fetch any URL from the worker's network).
- **ffmpeg, ffprobe and yt-dlp** run with argument arrays (never shell strings), `-protocol_whitelist file`, and an environment allowlist (no database or bucket secrets reach them). Filenames never enter paths or commands. Video streams are discarded.
- **Not done: a separate low-privilege user.** `setrlimit`/user switches from the multithreaded worker are unsafe (`preexec_fn` can deadlock), so the boundary has to be the account: run both workers from a dedicated standard macOS account (no admin, no access to the owner's home) via its own LaunchAgent. The owner chose (2026-10-23) to run them under their own account for now; open item.
- Malware scanning is not meaningful for audio decoding (the decoder is the attack surface): rely on limits and patching; revisit if user files are ever served to others.

## 4. Secrets and keys
- Secrets live in Railway variables (set through `--stdin`, never on a command line or in output) and in each worker machine's `.env.worker` (mode 600, git-ignored; it is production, `AGENTS.md`). gitleaks runs in pre-commit and CI.
- **Two R2 tokens,** each Item Read + Write on `splitune-media` only (`splitune-app` in Railway, `splitune-mac-workers` on the Mac), so either can be revoked alone.
- **Role passwords** for `ml_worker`, `node_worker`, `maintenance` are generated on the Mac and set with `pnpm db:roles` as the database owner over the TCP proxy. It stops on a remote host unless `SPLITUNE_ALLOW_REMOTE_DB=1` is set for that command.
- If the Mac is lost, rotate the role passwords and revoke the Mac's R2 token.
- **TLS to Railway Postgres:** the TCP proxy serves a self-signed certificate (`CN=localhost`), so the workers' connections are encrypted but not verified (`sslmode=no-verify` in node-postgres, `require` in libpq/psycopg). Accepted for personal mode.

## 5. Web security headers
Set by `apps/web/app/server/headers.ts` (unit-tested; the file is the policy). Rules and reasons:
- **Scripts:** a CSP nonce per document on `script-src`, with `'wasm-unsafe-eval'` and no `unsafe-eval`. TanStack Start's inline scripts and Base UI's pre-hydration scripts get the nonce through `router.options.ssr.nonce` and Base UI's `CSPProvider`. Zod runs jitless (set from a head script) so `unsafe-eval` is not needed. The dev server relaxes `script-src` to `'unsafe-inline'` and allows `ws:`.
- **Storage:** `connect-src` and `media-src` are `'self'` plus the origin of `S3_ENDPOINT` (`https://*.r2.cloudflarestorage.com` for R2).
- `frame-ancestors 'none'`, `form-action 'self'`, `font-src 'self'` (fonts are self-hosted). `style-src 'unsafe-inline'` stays: Base UI and Tailwind write inline styles. `frame-src` allows only the YouTube embed hosts, though no embed is built (`13` §6).
- `Permissions-Policy` allows microphone and MIDI to `self` and denies camera and geolocation, on every document: the app is one document across client-side navigation, so a grant cannot be limited to one route.
- **No COOP/COEP** (`24` §5); a test asserts it.
- **Static files** are served by Nitro before `app/server.ts`; a Nitro route rule adds `x-content-type-options: nosniff` and the referrer policy (`BASE_HEADERS`). API responses carry nosniff, referrer policy and `no-store`. HSTS is sent in production.
- **CSP reporting:** `report-uri /internal/csp-report`; the API logs each violation as `csp violation` (directive, blocked origin + path or keyword, page path, never query strings). Limits: 60/min per IP (over it, dropped), 64 KB body. It answers 204, or 413 over the body cap. `report-uri` only: Chromium ignores it next to `report-to`, and Reporting API uploads were never delivered in testing; all Tier 1 browsers deliver `report-uri` (`security.spec.ts`).
- **Report-only first:** `CSP_REPORT_ONLY=true` sends the same policy as `Content-Security-Policy-Report-Only`. Trial a changed policy that way on Railway, read the logs, then set it back to `false` (production is enforced).
- **CSRF:** cookie-authenticated mutations must carry the `x-splitune-csrf` header (the oRPC client adds it; browsers cannot add it cross-origin), plus `SameSite=Lax`. `/v1/auth/*` is handled before that check and relies on Better Auth's own origin check (`trustedOrigins`). CORS is limited to app origins.
- **Rate limits** per user and per IP are counted in Postgres (`packages/db/src/rate-limit.ts`, no Redis).

## 7. Supply chain and build integrity
- Lockfiles are committed; CI installs with `pnpm install --frozen-lockfile` and `uv sync --locked`.
- `pnpm audit:deps` runs in CI nightly, and on a push or PR that changes a lock file or the audit. npm fails on critical advisories only. pip-audit covers the locked ML workspace and its three islands, and fails on any advisory not accepted.
- Accepted Python advisories are listed with their reasons in `scripts/audit/findings.mjs`, per exact package version or per advisory; a new version needs a new review. Today: `pillow 13.0.0` and `transformers 4.45.1`.
- GitHub Actions use pinned action SHAs.

## 9. Security testing
Authz matrix and RLS tests (§2), dependency audit (§7), CSP trialled report-only before any change is enforced (§5). Threat-model review before the personal mode is ever opened to the public.

## Open questions
- RLS with a transaction-pooling proxy: `SET LOCAL` works per transaction; verify with a load test if a pooler is added.
