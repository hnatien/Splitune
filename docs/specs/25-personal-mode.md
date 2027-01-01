---
title: Personal mode (Railway Hobby + R2 + Mac worker, mock billing, no copyright gating)
---

# Personal mode

**This is the current operating mode.** The other specs describe the product as it runs in it; this one holds the topology, the costs, the mock billing and how to run it. Splitune is a personal project: no new paid services beyond the owner's **existing Railway Hobby workspace** and the **Cloudflare R2 free tier**, mock payments only, and copyright and licensing are out of scope. A public or commercial version is a possible future; §8 lists what it would need.

## TL;DR
- **Hybrid topology.** Railway hosts one Node service `app` (web SSR + API) and **Postgres**; audio and artefacts live in the **Cloudflare R2** bucket `splitune-media`; the owner's **Mac (Apple Silicon)** and **Windows PC (NVIDIA GPU)** run the Python ML worker and the Node worker. Railway has no GPUs, and CPU separation there would be slow and costly.
- **Cost discipline.** The Hobby workspace is past its included $5 of usage without Splitune, so every Splitune service is real extra spend. Keep Railway to `app` (sleeps when idle) + Postgres (about $2–5/month; check with `railway usage projects`). R2 is outside the Railway bill: free up to 10 GB-month, 1M Class A and 10M Class B operations a month, then $0.015/GB-month. Standard class only, never Infrequent Access (no free tier). Egress is free. No staging environment; develop locally. Ask before creating or scaling any billable resource.
- **Mock payments.** The Free/Plus/Ultra split of `23-plans-free-and-paid.md` is enforced by real entitlement code; "buying" a plan goes through `MockBillingProvider` (§2). No card fields are ever rendered or collected.
- **Copyright ignored.** No licence gating, counsel, DMCA, upload warranty or per-user-only cache. Any model can be used, including non-commercial and unlicensed checkpoints, chosen on quality and speed. The licence register is a provenance record only.
- **URL import is allowed** (YouTube and other sites, §4). It violates YouTube's Terms of Service: the owner's call for personal use.
- **HTTPS comes free** from the Railway domain (`*.up.railway.app`), so iPad and phone practice works anywhere.
- **When the worker machine is off,** analyses wait in the queue (the UI shows "processing machine offline"); practising analysed songs keeps working because stems and artefacts live in R2.

## 1. What changes, component by component
| Area | Now |
|---|---|
| Web + API | **One Railway service `app`**: TanStack Start (Nitro `node` preset) serving the web app, with the Hono/oRPC API mounted under `/v1`; serverless sleep when idle |
| Database | **Railway Postgres** (single instance, no HA); workers connect via its public TCP proxy (`DATABASE_PUBLIC_URL`, TLS) with restricted roles; nightly `pg_dump` from the Mac to an external disk (§7) |
| Object storage | **R2**, one bucket `splitune-media` (Standard, private; presigned GET/PUT/multipart against `<account_id>.r2.cloudflarestorage.com`: presigned URLs don't work on custom domains). CORS in `infra/r2/cors.json`. Lifecycle: only R2's default 7-day abort of incomplete multipart uploads; no expiry rules, because raw uploads and `video.mp4` are kept and stem expiry depends on `last_opened_at`, so the app's sweeper (`15` §3) does all expiry |
| Orchestration | **Postgres job queue** (`jobs` table, `FOR UPDATE SKIP LOCKED`, `LISTEN/NOTIFY` over the TCP proxy with 5 s polling fallback) |
| Workers | `ml-worker` (Python; MPS or CUDA, CPU fallback) and `node-worker` (music-core finalize, sweepers, lifecycle) on the Mac or the Windows PC. Keeping workers off Railway lets `app` sleep and avoids paying for idle polling |
| Auth | **Username and password** (Better Auth `username` plugin): no email to confirm, no mail server. Google OAuth optional (`14` §1). Outgoing email (billing notices, the digest) only when `SMTP_HOST` is set |
| Errors/traces | Railway logs + structured JSON; optional local `grafana/otel-lgtm` (`16` §1) |
| Analytics, flags | `analytics_events` table + SQL dashboards; `feature_flags` table |
| Environments | **local** (Docker Compose: Postgres 18, SeaweedFS as a local S3) and **Railway production** only |
| CI/CD | GitHub Actions (free plan) for checks; Railway GitHub autodeploy on `prod`; ML regression runs locally |
| Native apps | PWA; optional free sideload builds (`22`) |
| Cache scope | `cache_scope: global` default |

## 2. Mock billing
- `apps/api/src/billing/mock.ts` implements the `BillingProvider` interface from `14-auth-billing-and-entitlements.md` §3; `BILLING_PROVIDER=mock` is the only option.
- **Checkout:** `createCheckout` returns `/billing/mock-checkout?session=…`: plan and price from config, one plain confirm (*Start Plus*) and *Cancel*, and a line saying no card is charged. Confirm posts a normalised `subscription.activated` event to `/internal/billing/webhook`, HMAC-signed with a local secret, so the **real webhook handler and entitlement code run unchanged**.
- **Portal:** `createPortal` returns `/settings/billing`, where Billing (`27` §3.10) offers cancel at period end and resume, and the plans page switch monthly ↔ yearly and downgrade.
- **No simulate controls** anywhere in the UI or the mock's actions. A failed payment (`past_due`) and a refund exist only as signed events posted straight to `/internal/billing/webhook` (the API tests do this, and so can a local script with `BILLING_WEBHOOK_SECRET`); Billing shows them from `billing_events` through `GET /v1/billing/history`.
- **Dev clock:** `POST /internal/dev/clock { advance_days }` (dev/admin only, `ENABLE_DEV_CLOCK`; never set in production) moves "now" for billing logic to exercise renewals, expiry, reminders and allowance resets.
- The billing hygiene rules of `14` §4 hold.
- **Never** render card number/CVC inputs, even fake ones.
- `app` must have `BILLING_WEBHOOK_SECRET` (random, at least 16 chars; the API refuses to start without it).
- Renewals and reminders run inside `app` (no worker): while Railway sleeps nothing settles; the first request for a user settles that user, and the 10-minute timer catches up the rest once awake.

## 3. Model stack (quality-first, licences ignored)
The choices are in `services/ml/config/*.personal.yaml`, with the evidence for each beside it; stage details in `06` §0 and §4, results in `08` §3.

| Stage | Model |
|---|---|
| Separation | `python-audio-separator`. A song: BS-Roformer-SW (six stems), then `htdemucs_6s`; the song's mix is every stem, so no mix-minus is made (`29` §3.2). MPS on Apple Silicon, CUDA on the PC |
| Beats | Beat This! `final0` |
| Instrument tags | PANNs Cnn14 (ONNX) |
| Chords, key | BTC (ChordMini's weights) sevenths on the no-drums stem with a quarter of the mixture; key from music-core |
| Guitar notes | `guitab_fl`: guitar-fl CRNN for the notes, Guitab for the strings |
| Bass notes | `kong`: CRNN trained on FiloBass |
| Piano notes | Transkun V2 (its pop fine-tune on a solo piano recording, YourMT3+ on the mixture when there is no stem); PM2S hands |
| Vocals | RMVPE pitch curve + GAME notes |
| Drums | ADTOF, 5 classes; no in-house training (`21` V6) |
| Sections | allin1 on CUDA workers; the music-core "Part A/B/C" fallback elsewhere |
| Lyrics | Not built (display would be allowed) |
| Slow-down | Signalsmith Stretch in the client; Rubber Band R3 allowed for an offline pre-render (GPL is fine for personal use) |

Datasets (MUSDB18-HQ, MoisesDB, MAESTRO, GuitarSet, MDB Drums and others) may be used for evaluation and fine-tuning.

## 4. URL import (YouTube and other sites)
- **Flow:** paste a URL → API creates a song with `source_kind='url'` and a `url_import` job → Python worker runs `yt-dlp` (pinned; YouTube needs a JavaScript runtime and **yt-dlp-ejs**: **Deno**, or Node where Deno is missing) to download best audio (and, if enabled, video ≤720p) into the user's storage prefix → normal analysis pipeline.
- **Video:** played from the downloaded file in a `<video muted playsinline>` element slaved to the audio engine clock: `playbackRate` = engine rate, hard re-seek when drift >80 ms, soft rate nudging below that. Loops and slow-down apply to video too. Notation can render beside or overlaid on the video.
- **Sync is automatic:** video and audio come from the same source.
- **A download that fails quickly** is tried once more at once, from a fresh page, before the job's own retries.
- **When the download fails** (geo-block, private video, extractor breakage) the learner is told to upload a file instead (`13` §6). There is no YouTube embed.
- **Maintenance:** extractors break when sites change: bump the pinned `yt-dlp` in `services/ml/packages/stage_url_import/pyproject.toml`.

## 5. Topology
```mermaid
flowchart LR
  subgraph Devices["iPad / phone / laptop — anywhere"]
    B[Browser / PWA]
  end
  subgraph RW["Railway project: splitune (production)"]
    APP[app: TanStack Start + Hono API<br/>mock billing · Better Auth<br/>sleeps when idle]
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
- **Worker presence:** workers write a heartbeat row every 30 s; `app` shows "processing machine offline — your song is queued" when stale >2 min (`GET /v1/system/worker-status`; `waiting_for` in the analysis, which counts only workers that speak the job's protocol).
- **Concurrency:** one heavy GPU job at a time (`ML_GPU_SLOTS`; `ML_MPS_SLOTS` is an alias), beside it one light one on CUDA (`ML_GPU_LIGHT_SLOTS`, `06` §0; none on the Mac, whose memory both would share); ≤2 CPU jobs (`ML_CPU_SLOTS`). Models load while a worker is idle (`ML_WARM_MODELS`).
- **Latency targets** (Mac): beat grid ≤15 s, full analysis ≤3 min, Lite ≤20 s for a 4-min song, plus Railway and R2 round-trips. Intermediates stay on the worker's disk; only final stems/JSON are uploaded.

## 6. Running it
**Railway:** project `splitune`, environment `production`, services `Postgres` and `app` in Singapore, declared in `infra/railway/railway.ts` (variables by name, serverless sleep; deploys and runbooks in `19`). HTTPS is the generated Railway domain.
- `app` is built from `infra/railway/Dockerfile` and listens on `PORT`. Needs `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `BILLING_PROVIDER=mock`, `BILLING_WEBHOOK_SECRET`, `ANALYTICS_SALT` (the API refuses to start without it; same value on the node worker), `S3_*`, `TRUST_PROXY=true`, `NODE_ENV=production`. No `SMTP_*`: Hobby blocks outbound SMTP. `CACHE_SCOPE=global` is read by the ML worker only. Readiness probe: `/internal/ready` (DB ping).
- **Serverless sleep:** Railway sleeps a service 5–10 min after its last *outbound* packet (private-network and database traffic count). `app` keeps no idle connections (pg pool idle timeout 10 s, no keepalive), so it can sleep between billing-timer runs. Workers hold Postgres awake (it never sleeps anyway).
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
- **Worker config isolation:** only the installed workers (and `pnpm workers:prod`) read `.env.worker`, a complete config. `pnpm dev:all`, E2E and manual runs read only `.env`, so a local worker never points at production. Production and development ML caches are separate (`ML_CACHE_DIR`); model weights are shared.
- The node worker also needs `NODE_WORKER_MAINTENANCE_DATABASE_URL` (maintenance over the TCP proxy), `ANALYTICS_SALT`, optionally `PG_DUMP_DIR` (external disk), `DIGEST_EMAIL_TO` and `SMTP_*`. The bucket size for the digest is listed through the storage adapter (one Class A list operation per 1,000 objects per day).
- **Example songs in production:** `pnpm examples:build` runs on the owner's PC against the local stack (13 §1), and the files it writes reach production before the manifest that names them does: `pnpm examples:sync pull <folder>` from the local bucket, `examples:sync push <folder>` with production's storage variables, then release to `prod` (`19` §1). The songs are famous recordings streamed to signed-out visitors; the owner decides whether the public site carries them.

**Windows PC workers:** `pnpm workers install` registers one scheduled task, `Splitune workers`, for the signed-in user: `scripts/workers/supervise.mjs` starts both workers at login, restarts them after a crash (5 s, doubling to 5 min) and keeps rotating logs in `%LOCALAPPDATA%\Splitune\Logs`. The ML worker keeps the PC from sleeping while it runs a song. In the foreground instead, `pnpm workers:prod` runs both in the `dev:all` dashboard. Either way they read `.env.worker` (never `.env`), with `ML_MODE=local`; run only one of the two. Give the PC its own `ML_WORKER_ID`/`NODE_WORKER_ID` (e.g. `ml-windows`, `node-windows`), Windows `FFMPEG_BIN_DIR`, `ML_GPU_SLOTS`/`ML_TORCH_DEVICE=cuda`, and leave `PG_DUMP_DIR` empty so the Mac keeps the nightly backup (scheduled jobs are claimed once across workers).
- Both machines' ML workers may run at once. Decoded audio and raw stems stay on the machine that made them, and `audio_hash` depends on its FFmpeg build, so `decode` pins every ML job of its analysis to its machine (`jobs.pinned_host`, `06` §5) and only that machine's workers take them. Give each machine its own stable `ML_HOST` (e.g. `mac`, `windows`; default the hostname).
- An analysis pinned to a machine that is off waits for it (the progress UI shows the processing machine offline); "Analyse again" starts a fresh, unpinned analysis on whichever machine is on.
- Workers claim only jobs of a pipeline protocol they know (`jobs.protocol`, `06` §5), so a worker not yet updated after a deploy leaves newer jobs to updated workers.

**Local development:** `docker compose -f infra/docker-compose.yml up -d` (Postgres 18, SeaweedFS standing in for R2) + `pnpm dev:all`; HTTPS for iPad testing via Caddy + mkcert or Tailscale.

**Across two machines** (code on the Mac, workers on the PC's GPU): `pnpm dev:web` on the Mac runs the stack, migrations and web without workers; `pnpm dev:remote-workers <user>@<mac-host>` on the PC opens an SSH tunnel (key auth, Mac Remote Login on) forwarding 5432/8333 to the Mac's `127.0.0.1` and runs the dev workers on `.env` through it. Same ports on both ends, so `.env` is unchanged and compose stays bound to `127.0.0.1`; the PC's own stack must be stopped. Both machines on the same commit; migrate only on the Mac; each with its own `ML_HOST`.
The other way round keeps the stack with the workers on the PC, so the Mac needs no Docker and may sleep: `pnpm dev:stack-workers` on the PC (stack, migrations, workers) and `pnpm dev:remote-stack <user>@<pc-host>` on the Mac (tunnel + web; the PC runs Windows OpenSSH Server, reached over Tailscale); migrate only on the PC.

## 7. Data and backups
- Postgres: nightly `pg_dump` run by the Mac's `node-worker` to an external disk (Railway Postgres backups on Hobby not verified).
- R2 bucket: originals, stems and artefacts; the sweeper deletes stems 180 days after last open and nothing else by default. Re-derivable data isn't backed up.

## 8. If this ever goes public or commercial
Re-enable, in this order: licence register gating (`09`), counsel review and DMCA program (`15`), remove URL import, switch cache scope to `user`, real billing provider (`14`), hosted GPU workers and HA infrastructure (`00`, `01`, `19`). The Railway project can stay as the API/DB tier. The swap points exist in code: `BillingProvider` (`14` §3), `CACHE_SCOPE=user` (`03` "Keys"), the separation model map and the storage adapter.

## Open questions
- Unified-memory requirements of the larger RoFormer/MSST checkpoints on the Mac.
- Actual monthly cost of the `splitune` project (`railway usage projects --workspace <id> --project splitune --json`).
- Railway Postgres backup features on the Hobby plan.
- Whether MLX ports (Demucs/BS-RoFormer/Whisper) beat PyTorch MPS on Apple Silicon.
