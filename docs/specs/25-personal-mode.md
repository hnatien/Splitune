---
title: Personal mode (Railway Hobby + R2 + Mac worker, mock billing, no copyright gating)
---

# Personal mode

**This is the current operating mode and overrides any conflicting guidance in docs 00–24.** Splitune is a personal project: no new paid services beyond the owner's **existing Railway Hobby workspace** and the **Cloudflare R2 free tier**, mock payments only, and copyright/licensing constraints are out of scope. The commercial design elsewhere in `docs/specs/` is a dormant path for a possible future.

## TL;DR
- **Hybrid topology.** Railway project `splitune` (Hobby workspace) hosts one Node service `app` (web SSR + API + SSE) and Railway **Postgres**. Audio and artefacts live in the **Cloudflare R2** bucket `splitune-media`. The owner's **Mac (Apple Silicon)** and **Windows PC (NVIDIA GPU)** run the heavy parts: the Python ML worker and the Node worker (finalize, sweeps). Railway has no GPUs, and CPU separation there would be slow and costly.
- **Cost discipline.** The Hobby workspace was already past its included $5 of usage before Splitune, so every Splitune service is real extra spend. Keep Railway to `app` (sleeps when idle) + Postgres (about $2–5/month; check with `railway usage projects`). R2 is outside the Railway bill: free up to 10 GB-month, 1M Class A and 10M Class B operations a month, then $0.015/GB-month. Standard class only, never Infrequent Access (no free tier). Egress is free. No staging environment; develop locally. Ask before creating or scaling any billable resource.
- **Mock payments.** The Free/Plus/Ultra split in `23-plans-free-and-paid.md` stays, enforced by the same entitlement code; "buying" a plan goes through `MockBillingProvider`. No card fields are ever rendered or collected.
- **Copyright ignored.** No licence gating, counsel, DMCA, upload warranty or per-user-only cache. Any model can be used, including non-commercial and unlicensed checkpoints, chosen on quality and speed. The licence register is a provenance record only.
- **Open models instead of vendors:** separation via `python-audio-separator`; drums via ADTOF; chord/key candidates include madmom; lyrics via Whisper.
- **URL import is allowed** (YouTube and other sites) via `yt-dlp` + Deno + `yt-dlp-ejs` on the worker machine; the downloaded video plays muted and slaved to the audio clock. It violates YouTube's Terms of Service: the owner's call for personal use.
- **HTTPS comes free** from the Railway domain (`*.up.railway.app`), so iPad/phone practice works anywhere.
- **When the worker machine is off,** analyses wait in the queue (UI shows "processing machine offline"); practising analysed songs keeps working because stems and artefacts live in R2.

## 1. What changes, component by component
| Area | Commercial design (dormant) | Personal mode (current) |
|---|---|---|
| Web + API | Cloudflare Workers + Railway API | **One Railway service `app`**: TanStack Start (Nitro `node` preset) serving the web app, with the Hono/oRPC API mounted under `/v1` and SSE; serverless sleep when idle |
| Database | Railway Postgres 18 HA | **Railway Postgres** (single instance, no HA); workers connect via its public TCP proxy (`DATABASE_PUBLIC_URL`, TLS) with the restricted `ml_worker` role; nightly `pg_dump` from the Mac to an external disk |
| Object storage | Cloudflare R2 (user, assets and compliance buckets) | **R2**, one bucket `splitune-media` (Standard, private; presigned GET/PUT/multipart against `<account_id>.r2.cloudflarestorage.com`: presigned URLs don't work on custom domains). CORS in `infra/r2/cors.json`. Lifecycle: only R2's default 7-day abort of incomplete multipart uploads; no expiry rules, because personal mode keeps raw uploads and `video.mp4` and stem expiry depends on `last_opened_at`, so the app's sweeper (`15`) does all expiry |
| Orchestration | Inngest Cloud | **Postgres job queue** (`jobs` table, `FOR UPDATE SKIP LOCKED`, `LISTEN/NOTIFY` over the TCP proxy with 5 s polling fallback) |
| Workers | Modal + API-side finalize | **On the Mac or Windows PC (WSL2 with NVIDIA GPU):** `ml-worker` (Python, MPS or CUDA; CPU fallback) and `node-worker` (music-core finalize, sweepers, lifecycle). Keeping workers off Railway lets `app` sleep and avoids paying for idle polling |
| Separation | AudioShake / Music.AI / LALAL.AI | Self-hosted open models (§3) |
| Auth | Resend magic links | **Username and password** (Better Auth `username` plugin): no email to confirm, no mail server. Google OAuth optional. Outgoing email (billing notices, the digest) only when `SMTP_HOST` is set |
| Payments | Stripe / Paddle | `MockBillingProvider` (§2) |
| Errors/traces | Sentry, Axiom | Railway logs + structured JSON; optional Railway tracing (OTel) on `app`; optional local `grafana/otel-lgtm` for workers |
| Analytics, flags | PostHog | `analytics_events` table + SQL dashboards; `feature_flags` table |
| Environments | dev / preview / staging / prod | **local** (Docker Compose: Postgres 18, SeaweedFS as a local S3) and **Railway production** only |
| CI/CD | GitHub Actions + Railway deploy | GitHub Actions (free plan) for checks; deploy with Railway GitHub autodeploy on `dev` or `railway up`; ML regression runs locally |
| Native apps | App Store / Play | PWA; optional free sideload builds |
| Legal | Counsel, DMCA, licence gate | None |
| Cache scope | Per user only | `cache_scope: global` default |

## 2. Mock billing
- `apps/api/src/billing/mock.ts` implements the `BillingProvider` interface from `14-auth-billing-and-entitlements.md` §3; `BILLING_PROVIDER=mock` is the only option.
- **Checkout:** `createCheckout` returns `/billing/mock-checkout?session=…`: plan and price from config, one plain confirm (*Start Plus*) and *Cancel*, and a line saying no card is charged. Confirm posts a normalised `subscription.activated` event to `/internal/billing/webhook`, HMAC-signed with a local secret, so the **real webhook handler and entitlement code run unchanged**.
- **Portal:** there is no separate portal page: `createPortal` returns `/settings/billing`, where Billing (`27` §3.10) offers cancel at period end, resume and switch monthly ↔ yearly.
- **No simulate controls** anywhere in the UI or the mock's actions. A failed payment (`past_due`) and a refund exist only as signed events posted straight to `/internal/billing/webhook` (the API tests do this, and so can a local script with `BILLING_WEBHOOK_SECRET`); Billing shows them from `billing_events` through `GET /v1/billing/history`.
- **Dev clock:** `POST /internal/dev/clock { advance_days }` (dev/admin only, `ENABLE_DEV_CLOCK`; never set in production) moves "now" for billing logic to exercise renewals, expiry, reminders and allowance resets.
- **Rules kept from the commercial design:** published allowances, failed analyses never consume them, one-tap cancel, no take-backs.
- **Never** render card number/CVC inputs, even fake ones.
- `app` must have `BILLING_WEBHOOK_SECRET` (random, at least 16 chars; the API refuses to start without it).
- Renewals and reminders run inside `app` (no worker): while Railway sleeps nothing settles; the first request for a user settles that user, and the 10-minute timer catches up the rest once awake.

## 3. Model stack (quality-first, licences ignored)
| Stage | Default candidate(s) | Notes |
|---|---|---|
| Separation | `python-audio-separator` running `htdemucs_6s` (guitar/piano), `htdemucs_ft` (4-stem), community BS-RoFormer / Mel-RoFormer checkpoints, SCNet XL | On Apple Silicon it routes Demucs/RoFormer to PyTorch MPS and ONNX MDX models to CoreML (needs PyTorch ≥2.13). MSST 53-stem BS-RoFormer if memory allows (author cites ≥16 GB VRAM) |
| Mix-minus | mixture − aligned stem, or the model's complementary stem if cleaner | Decide by listening |
| Beats | Beat This! final0 | |
| Instrument presence | EfficientAT/PANNs | |
| Chords | consonance-ACE vs BTC vs madmom CNN+CRF | Decided by WCSR; madmom installed from git |
| Key | madmom CNN key vs music-core estimator | |
| Guitar/bass notes | Basic Pitch (ONNX) vs YourMT3+ | |
| Piano notes | Transkun V2 vs Aria-AMT | |
| Drums | **ADTOF** (pretrained, 5 classes) | No in-house drum training (`21-v1-features.md` V6) |
| Vocals | RMVPE f0; ROSVOT or YourMT3+ notes | |
| Lyrics | Whisper (`faster-whisper` on CPU or an MLX port on Apple Silicon) | Lyrics display allowed |
| Sections | allin1 (legacy env) | |
| Slow-down | Signalsmith Stretch (client); Rubber Band R3 allowed for offline pre-render | GPL is fine for personal use |
| Datasets | MUSDB18-HQ, MoisesDB, MAESTRO, GuitarSet, MDB Drums, etc. | Usable for evaluation and fine-tuning |

## 4. URL import (YouTube and other sites)
- **Flow:** paste a URL → API creates a song with `source_kind='url'` and a `url_import` job → Python worker runs `yt-dlp` (pinned; with **Deno** and **yt-dlp-ejs**, required for YouTube) to download best audio (and, if enabled, video ≤720p) into the user's storage prefix → normal analysis pipeline.
- **Video:** played from the downloaded file in a `<video muted playsinline>` element slaved to the audio engine clock: `playbackRate` = engine rate, hard re-seek when drift >80 ms, soft rate nudging below that. Loops and slow-down apply to video too. Notation can render beside or overlaid on the video.
- **Sync is automatic** (same source); syncpoints are only needed when the user pairs a URL video with a *different* audio file.
- **Embed fallback:** if download fails (geo-block, private video, extractor breakage), fall back to the IFrame embed with manual syncpoints as in `13-import-onboarding-and-youtube-embed.md`.
- **Maintenance:** extractors break when sites change; bump the pinned dependency (Renovate) and show "URL import temporarily broken — upload a file instead" on failure.

## 5. Topology
```mermaid
flowchart LR
  subgraph Devices["iPad / phone / laptop — anywhere"]
    B[Browser / PWA]
  end
  subgraph RW["Railway project: splitune (production)"]
    APP[app: TanStack Start + Hono API<br/>SSE · mock billing · Better Auth<br/>sleeps when idle]
    PG[(Postgres)]
  end
  subgraph CF["Cloudflare"]
    BK[(R2: splitune-media<br/>S3 API)]
  end
  subgraph Mac["Owner's Mac / Windows PC"]
    MLW[ml-worker: Python 3.12<br/>PyTorch MPS or CUDA · yt-dlp + Deno]
    NW[node-worker: finalize · sweepers]
  end
  B -- HTTPS *.up.railway.app --> APP
  B -- presigned GET/PUT --> BK
  APP --> PG
  APP -- presign --> BK
  MLW -- TCP proxy, TLS, role ml_worker --> PG
  NW -- TCP proxy, TLS --> PG
  MLW & NW -- S3 credentials --> BK
```
- **Worker trust:** `ml_worker`/`node_worker` DB roles limited to queue, stage, artefact and event tables. Two R2 API tokens, each Object Read & Write scoped to `splitune-media` only: one in `app`, one in the workers' `.env.worker`, so the workers' can be revoked alone if a machine is lost. Never print a token value.
- **Worker presence:** workers write a heartbeat row every 30 s; `app` shows "processing machine offline — your song is queued" when stale >2 min (`GET /v1/system/worker-status`, `analysis.waiting` SSE events).
- **Concurrency:** one MPS job at a time; ≤2 CPU jobs.
- **Latency targets** (Mac): beat grid ≤15 s, full analysis ≤3 min, Lite ≤20 s for a 4-min song, plus Railway and R2 round-trips. Intermediates stay on the worker's disk; only final stems/JSON are uploaded.

## 6. Running it
**Railway:** project `splitune`, environment `production`, services `Postgres` and `app` in Singapore, declared in `infra/railway/railway.ts` (`19` step-17 notes: variables by name, runbooks). Enable serverless sleep on `app` and generate a Railway domain for HTTPS.
- `app` build: `pnpm install --frozen-lockfile && pnpm --filter @splitune/web build`; start: `pnpm --filter @splitune/web start` (listens on `PORT`; output is self-contained). Needs `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `BILLING_PROVIDER=mock`, `BILLING_WEBHOOK_SECRET`, `CACHE_SCOPE=global`, `ANALYTICS_SALT` (the API refuses to start without it; same value on the node worker), `S3_*`, `SMTP_*`, `EMAIL_FROM`, `TRUST_PROXY=true`, `NODE_ENV=production`. Readiness probe: `/internal/ready` (DB ping).
- **Serverless sleep:** Railway sleeps a service 5–10 min after its last *outbound* packet (private-network and database traffic count). `app` keeps no idle connections (pg pool idle timeout 10 s, no keepalive, SSE listener only while streams are open), so it can sleep between billing-timer runs. Workers hold Postgres awake (it never sleeps anyway).
- **Budget guard (recommended):** a workspace usage alert/limit, e.g. `railway usage limit set --workspace <id> --target workspace --soft 10 --hard 15 --json`. The hard limit can stop *all* services in the workspace, including the owner's other projects: choose values deliberately.

**Cloudflare R2** (`cf` CLI; the owner does the account steps):
```bash
cf r2 buckets create --name splitune-media --location-hint <hint>
# put the Railway domain in infra/r2/cors.json (replace the <app> placeholder), then
cf r2 buckets cors update splitune-media --rules @infra/r2/cors.json
```
- Bucket is private (r2.dev off). Tokens: `cf accounts tokens create --name <name> --policies @policy.json` with the Workers R2 Storage Bucket Item Read + Write permission groups on `splitune-media` only; the S3 access key ID is the token's `id` and the secret is the SHA-256 hex of its `value`.
- `S3_*` for `app` and `.env.worker`: `S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_BUCKET=splitune-media`, `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE=false`.
- R2 answers an unsigned GET with 400 InvalidArgument, SeaweedFS with 403; the storage test accepts either denial.

**Mac workers:**
```bash
brew install deno ffmpeg@8 uv pnpm gitleaks   # ffmpeg@8 is keg-only; set FFMPEG_BIN_DIR
pnpm run setup                        # not `pnpm setup` (pnpm built-in)
cp .env.worker.example .env.worker   # chmod 600; the production workers' whole configuration
pnpm workers install                  # node-worker + ml-worker as launchd agents (start at login, restart on crash)
pnpm workers status                   # also: restart, uninstall; logs in ~/Library/Logs/Splitune/
```
- **Worker config isolation:** only the launchd agents (and `pnpm workers:prod`) read `.env.worker`, a complete config. `pnpm dev:all`, E2E and manual runs read only `.env`, so a local worker never points at production. Production and development ML caches are separate (`ML_CACHE_DIR`); model weights are shared.
- The node worker also needs `NODE_WORKER_MAINTENANCE_DATABASE_URL` (maintenance over the TCP proxy), `ANALYTICS_SALT`, optionally `PG_DUMP_DIR` (external disk), `DIGEST_EMAIL_TO` and `SMTP_*`. The bucket size for the digest is listed through the storage adapter (one Class A list operation per 1,000 objects per day).
- **Example songs in production:** run `pnpm examples:build …` with production's `DATABASE_URL` and R2 `S3_*` while the production workers run: the analyses run as the system user and the files land under `assets/examples/`; commit the rewritten `apps/api/examples.json` and deploy. Local development that needs examples builds its own manifest and sets `EXAMPLES_MANIFEST`.

**Windows PC workers (foreground):** `pnpm workers:prod` runs node-worker and ml-worker in the `dev:all` dashboard, both on `.env.worker` (never `.env`), with `ML_MODE=local`. Give the PC its own `ML_WORKER_ID`/`NODE_WORKER_ID` (e.g. `ml-windows`, `node-windows`), Windows `FFMPEG_BIN_DIR`, `ML_GPU_SLOTS`/`ML_TORCH_DEVICE=cuda`, and leave `PG_DUMP_DIR` empty so the Mac keeps the nightly backup (scheduled jobs are claimed once across workers). Nothing restarts the workers on crash or at login.
- Both machines' ML workers may run at once. Decoded audio and raw stems stay on the machine that made them, and `audio_hash` depends on its FFmpeg build, so `decode` pins every ML job of its analysis to its machine (`jobs.pinned_host`, `06` "Implementation notes (step 52)") and only that machine's workers take them. Give each machine its own stable `ML_HOST` (e.g. `mac`, `windows`; default the hostname).
- An analysis pinned to a machine that is off waits for it (the progress UI shows the processing machine offline); "Analyse again" starts a fresh, unpinned analysis on whichever machine is on.
- Workers claim only jobs of a pipeline protocol they know (`jobs.protocol`), so a worker not yet updated after a deploy leaves newer jobs to updated workers.

**Local development:** `docker compose -f infra/docker-compose.yml up -d` (Postgres 18, SeaweedFS standing in for R2) + `pnpm dev:all`; HTTPS for iPad testing via Caddy + mkcert or Tailscale.

**Across two machines** (code on the Mac, workers on the PC's GPU): `pnpm dev:web` on the Mac runs the stack, migrations and web without workers; `pnpm dev:remote-workers <user>@<mac-host>` on the PC opens an SSH tunnel (key auth, Mac Remote Login on) forwarding 5432/8333/1025 to the Mac's `127.0.0.1` and runs the dev workers on `.env` through it. Same ports on both ends, so `.env` is unchanged and compose stays bound to `127.0.0.1`; the PC's own stack must be stopped. Both machines on the same commit; migrate only on the Mac; each with its own `ML_HOST`.
The other way round keeps the stack with the workers on the PC, so the Mac needs no Docker and may sleep: `pnpm dev:stack-workers` on the PC (stack, migrations, workers) and `pnpm dev:remote-stack <user>@<pc-host>` on the Mac (tunnel + web, also forwarding the Mailpit UI on 8025; the PC runs Windows OpenSSH Server, reached over Tailscale); migrate only on the PC.

## 7. Data and backups
- Postgres: nightly `pg_dump` run by the Mac's `node-worker` to an external disk (Railway Postgres backups on Hobby not verified).
- R2 bucket: originals, stems and artefacts; the sweeper deletes stems 180 days after last open and nothing else by default. Re-derivable data isn't backed up.

## 8. If this ever goes public or commercial
Re-enable, in this order: licence register gating (`09`), counsel review and DMCA program (`15`), remove URL import, switch cache scope to `user`, real billing provider (`14`), hosted GPU workers and HA infrastructure (`00`, `01`, `19`). The Railway project can stay as the API/DB tier. The interfaces were kept identical so each is a configuration or adapter swap.

## Open questions
- Unified-memory requirements of the larger RoFormer/MSST checkpoints on the Mac.
- Actual monthly cost of the `splitune` project (`railway usage projects --workspace <id> --project splitune --json`).
- Railway Postgres backup features on the Hobby plan.
- Whether MLX ports (Demucs/BS-RoFormer/Whisper) beat PyTorch MPS on Apple Silicon.
