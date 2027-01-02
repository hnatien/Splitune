---
title: Personal mode (Railway Hobby + R2 + Mac worker, mock billing, no copyright gating)
---

# Personal mode

**This is the current operating mode.** The other specs describe the product as it runs in it; this one holds the topology, the limits on money and services, the mock billing and how to run it. A public or commercial version is a possible future (§8).

## TL;DR
- **Money:** no new paid services beyond the owner's existing **Railway Hobby workspace** and the **Cloudflare R2 free tier**. Ask before creating, scaling or enabling any billable resource.
  - Railway: only `app` (sleeps when idle) and Postgres, about $2–5/month. The workspace is already past its included $5 of usage without Splitune, so every Splitune service is real extra spend. Check with `railway usage projects`.
  - R2 is free up to 10 GB-month, 1M Class A and 10M Class B operations a month, then $0.015/GB-month; egress is free. Standard class only, never Infrequent Access (no free tier).
  - No staging environment; develop locally.
- **Mock payments only** (§2). No card fields are ever rendered or collected.
- **Copyright and licensing are out of scope:** no licence gating, counsel, DMCA, upload warranty or per-user-only cache. Any model can be used, including non-commercial and unlicensed checkpoints, chosen on quality and speed. The licence register is a provenance record only.
- **URL import is allowed** (§4). It violates YouTube's Terms of Service: the owner's call for personal use.
- **When the worker machine is off,** analyses wait in the queue. Practising analysed songs keeps working, because stems and artefacts live in R2.

## 1. What changes, component by component
| Area | Now |
|---|---|
| Web + API | **One Railway service `app`**: the web app with the API mounted under `/v1`. HTTPS comes free with its `*.up.railway.app` domain |
| Database | **Railway Postgres** (single instance, no HA). Workers connect via its public TCP proxy (`DATABASE_PUBLIC_URL`, TLS) with restricted roles |
| Object storage | **R2**, one private bucket, `splitune-media`. Presigned URLs go to `<account_id>.r2.cloudflarestorage.com`: they don't work on custom domains |
| Object expiry | The app's sweeper (`15` §3) does it all. The bucket has only R2's default 7-day abort of incomplete multipart uploads, because raw uploads and `video.mp4` are kept and stem expiry depends on `last_opened_at` |
| Orchestration | **Postgres job queue** (`FOR UPDATE SKIP LOCKED`; `LISTEN/NOTIFY` with 5 s polling fallback) |
| Workers | `ml-worker` and `node-worker` on the owner's Mac (Apple Silicon, MPS) or Windows PC (NVIDIA, CUDA). Railway has no GPUs, CPU separation there would be slow and costly, and idle polling would keep `app` from sleeping |
| Auth | **Username and password**: no email to confirm, so no mail server (`14` §1) |
| Errors, analytics, flags | Railway logs, and tables in Postgres (`16`); no outside service |
| Environments | **local** (Docker Compose: Postgres 18, SeaweedFS as a local S3) and **Railway production** only |
| CI/CD | GitHub Actions (free plan) for checks; Railway autodeploy on `prod`; ML regression runs locally |
| Native apps | PWA; optional free sideload builds (`22`) |

## 2. Mock billing
`apps/api/src/billing/mock.ts`; `BILLING_PROVIDER=mock` is the only option. Checkout, portal and settling rules: `14` §3; hygiene: `14` §4.
- **Never** render card number/CVC inputs, even fake ones. The checkout page says that no card is charged.
- **The real path runs:** confirming posts a signed `subscription.activated` event to `/internal/billing/webhook`, so the real webhook handler and entitlement code run unchanged. Keep it that way.
- **The portal is Settings → Billing** and the plans page, holding an opaque session.
- **No simulate controls** anywhere in the UI or the mock's actions. A failed payment (`past_due`) and a refund exist only as signed events posted to the webhook by the API tests or a local script.
- **Dev clock:** `POST /internal/dev/clock { advance_days }` moves "now" for billing logic, to exercise renewals, expiry, reminders and allowance resets. `ENABLE_DEV_CLOCK` is never set in production.
- **Settling has no worker:** while Railway sleeps nothing settles. The first request for a user settles that user, and the 10-minute timer catches up the rest once awake.

## 3. Model stack (quality-first, licences ignored)
The models are in `services/ml/config/*.personal.yaml`, with the evidence beside each; stage table `06` §0, results `08` §3.
- Rubber Band R3 would be allowed for an offline slow-down pre-render (GPL is fine for personal use); the client uses Signalsmith Stretch.
- Lyrics are not built (display would be allowed).
- Datasets (MUSDB18-HQ, MoisesDB, MAESTRO, GuitarSet, MDB Drums and others) may be used for evaluation and fine-tuning. Drums get no in-house training (`21` V6).

## 4. URL import (YouTube and other sites)
- **Flow:** the worker downloads the best audio (and, if asked, video ≤ 720p) into the user's storage prefix with `yt-dlp`, then the normal pipeline runs. Screens and the video player: `13` §6.
- **Tools:** YouTube needs a JavaScript runtime and **yt-dlp-ejs**: **Deno**, or Node where Deno is missing.
- **A download that fails quickly** is tried once more at once, from a fresh page, before the job's own retries.
- **When the download fails** (geo-block, private video, extractor breakage, a bot check) the learner is told to upload a file instead. There is no YouTube embed.
- **Maintenance:** extractors break when sites change: bump the pinned `yt-dlp` in `services/ml/packages/stage_url_import/pyproject.toml`.

## 5. Topology
Browsers reach `app` over HTTPS and R2 through presigned URLs. `app` reaches Postgres over Railway's private network; audio never passes through it. Workers reach Postgres through the TCP proxy and R2 with their own token; nothing calls the workers.
- **Worker trust:** the `ml_worker` and `node_worker` roles write the queue, stage, artefact, event and heartbeat tables. They read `analyses` and some columns of `songs`, and update only a few columns of each. They have no grant on `uploads`. Grants: `packages/db/README.md`.
- **R2 tokens:** two, each Object Read & Write scoped to `splitune-media` only: one in `app`, one in the workers' `.env.worker`, so the workers' can be revoked alone if a machine is lost. Never print a token value.
- **Worker presence:** workers write a heartbeat every 30 s. `app` shows "processing machine offline" when it is older than 2 min; `waiting_for` in an analysis counts only workers that speak the job's protocol. A running job whose heartbeat is that old is treated as abandoned.
- **Concurrency:** one heavy GPU job at a time (`ML_GPU_SLOTS`; `ML_MPS_SLOTS` is an alias). Beside it, one light one on CUDA (`ML_GPU_LIGHT_SLOTS`), none on the Mac, whose memory both would share. At most 2 CPU jobs (`ML_CPU_SLOTS`). Models load while a worker is idle (`ML_WARM_MODELS`).
- **Latency targets** (Mac, 4-min song): beat grid ≤ 15 s, full analysis ≤ 3 min, Lite ≤ 20 s, plus Railway and R2 round-trips.
- Intermediates, raw separated audio included, stay on the worker's disk; only final stems and JSON are uploaded.

## 6. Running it
**Railway:** project `splitune`, environment `production`, services `Postgres` and `app` in Singapore, declared with their variables in `infra/railway/railway.ts`. Deploys and runbooks: `19`.
- The API refuses to start without `BILLING_WEBHOOK_SECRET` and `ANALYTICS_SALT` (each at least 16 characters). `ANALYTICS_SALT` has the same value on the node worker.
- No `SMTP_*` on `app`: Hobby blocks outbound SMTP. `CACHE_SCOPE` is read by the ML worker only.
- **Serverless sleep:** Railway sleeps a service 5–10 min after its last *outbound* packet (private-network and database traffic count). So `app` must keep no idle connections: pg pool idle timeout 10 s, no keepalive.
- **Budget guard (recommended, not set):** a workspace usage alert, for example `railway usage limit set --workspace <id> --target workspace --soft 10`. Adding `--hard` can stop *all* services in the workspace, including the owner's other projects.

**Cloudflare R2** (`cf` CLI; the owner does the account steps):
```bash
cf r2 buckets create --name splitune-media --location-hint <hint>
# infra/r2/cors.json names the production domain: edit it if the domain changes, then
cf r2 buckets cors update splitune-media --rules @infra/r2/cors.json
```
- The bucket is private (r2.dev off). Tokens: `cf accounts tokens create --name <name> --policies @policy.json` with the Workers R2 Storage Bucket Item Read + Write permission groups on `splitune-media` only. The S3 access key ID is the token's `id`; the secret is the SHA-256 hex of its `value`.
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
- **Worker config isolation:** only the installed workers and `pnpm workers:prod` read `.env.worker`. `pnpm dev:all`, E2E and manual runs read only `.env`, so a local worker never points at production. Production and development ML caches are separate (`ML_CACHE_DIR`); model weights are shared.
- Without `NODE_WORKER_MAINTENANCE_DATABASE_URL` (maintenance over the TCP proxy) no scheduled job runs, and without `PG_DUMP_DIR` no backup.
- The digest lists the bucket for its size: one Class A operation per 1,000 objects per day.

**Example songs in production:** the files must reach production before the manifest that names them does:
1. `pnpm examples:build` on the owner's PC against the local stack (`13` §1).
2. `pnpm examples:sync pull <folder>` from the local bucket.
3. `pnpm examples:sync push <folder>` with production's storage variables.
4. Release to `prod` (`19` §1).

The songs are famous recordings streamed to signed-out visitors; the owner decides whether the public site carries them.

**Windows PC workers:** `pnpm workers install` registers one scheduled task, `Splitune workers`, for the signed-in user. It starts both workers at login, restarts them after a crash (5 s, doubling to 5 min) and logs in `%LOCALAPPDATA%\Splitune\Logs`. The ML worker keeps the PC from sleeping while it runs a song.
- `pnpm workers:prod` runs both in the foreground instead. Run only one of the two.
- Give the PC its own `ML_WORKER_ID`/`NODE_WORKER_ID` (for example `ml-windows`, `node-windows`), a Windows `FFMPEG_BIN_DIR`, and `ML_GPU_SLOTS`/`ML_TORCH_DEVICE=cuda`.
- Leave `PG_DUMP_DIR` empty so the Mac keeps the nightly backup (scheduled jobs are claimed once across workers).

**Both machines at once** is allowed:
- Decoded audio and raw stems stay on the machine that made them, and `audio_hash` depends on its FFmpeg build. So `decode` pins every ML job of its analysis to its machine (`jobs.pinned_host`, `06` §5).
- Give each machine its own stable `ML_HOST` (for example `mac`, `windows`; default the hostname).
- An analysis pinned to a machine that is off waits for it. "Analyse again" starts a fresh, unpinned one on whichever machine is on.
- Workers claim only jobs of a pipeline protocol they know (`jobs.protocol`), so a worker not yet updated after a deploy leaves newer jobs to updated workers.

**Local development:** `docker compose -f infra/docker-compose.yml up -d` + `pnpm dev:all`. HTTPS for iPad testing via Caddy + mkcert or Tailscale.

**Development across two machines** (code on the Mac, workers on the PC's GPU). Keep both on the same commit, each with its own `ML_HOST`, and migrate only on the machine that runs the stack.

| Stack runs on | On the Mac | On the PC |
|---|---|---|
| Mac | `pnpm dev:web` (stack, migrations, web) | `pnpm dev:remote-workers <user>@<mac-host>` (tunnel + workers; the PC's own stack must be stopped) |
| PC (the Mac needs no Docker, and may sleep) | `pnpm dev:remote-stack <user>@<pc-host>` (tunnel + web) | `pnpm dev:stack-workers` (stack, migrations, workers) |

The tunnel is SSH with key auth, forwarding 5432 and 8333 to `127.0.0.1` on the other machine, so `.env` is unchanged and compose stays bound to `127.0.0.1`. The machine that runs the stack needs an SSH server: Remote Login on the Mac, Windows OpenSSH Server on the PC (reached over Tailscale).

## 7. Data and backups
- **Postgres:** nightly `pg_dump` by the Mac's `node-worker` to an external disk (`15` §3; restore: `19` §6).
- **R2 is not backed up:** stems and artefacts can be derived again from the originals, and a user's deletion must be real. What the sweeper deletes: `15` §3.

## 8. If this ever goes public or commercial
Re-enable, in this order: licence register gating (`09`), counsel review and DMCA program (`15`), remove URL import, switch cache scope to `user`, real billing provider (`14`), hosted GPU workers and HA infrastructure (`00`, `01`, `19`). The Railway project can stay as the API/DB tier. The swap points exist in code: `BillingProvider` (`14` §3), `CACHE_SCOPE=user` (`03` "Keys"), the separation model map and the storage adapter.

## Open questions
- Unified-memory requirements of the larger RoFormer/MSST checkpoints on the Mac.
- Actual monthly cost of the `splitune` project (`railway usage projects --workspace <id> --project splitune --json`).
- Railway Postgres backup features on the Hobby plan.
- Whether MLX ports (Demucs/BS-RoFormer/Whisper) beat PyTorch MPS on Apple Silicon.
