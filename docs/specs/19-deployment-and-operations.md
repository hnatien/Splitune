---
title: Deployment and operations
---

# Deployment and operations

`25-personal-mode.md` §5–7 owns the topology, worker setup and `.env.worker` isolation; this doc keeps what 25 does not say. There is no staging or preview environment, on-call or status page.

## 1. Deploys
- **What deploys:** GitHub `hnatien/Splitune` branch `prod` autodeploys `app` when a watched path changes (`watchPatterns` in `infra/railway/railway.ts`). Worker, ML, CI and docs changes do not redeploy. A push to `dev` deploys nothing.
- **Release:** push `dev`, wait for its CI to pass, then `git push origin origin/dev:prod`. This is a fast-forward, so `prod` never holds a commit `dev` lacks, and CI does not run again for it.
- **Version:** `version` in `apps/web/package.json` (semver), shown in Settings. Raise it on `dev` in the release that earns it, with its entry in `features/settings/changelog-content.ts` (a test fails without one), and tag the released commit `v<version>`.
- **`pipeline_version`** is separate: the first 12 characters of the deployed commit (`RAILWAY_GIT_COMMIT_SHA`).
- **Build:** `infra/railway/Dockerfile` fails if `dsp.wasm`'s hash differs or the server links a stylesheet the client build did not emit. Pre-deploy runs `node packages/db/scripts/migrate.ts` (= `pnpm db:migrate`; no pnpm in the image). Health check `/internal/ready` (DB ping), 120 s. Serverless sleep is on.
- **Migrations are forward-only: expand, migrate, contract.** No destructive change in the same release as the code that depends on it; undo with a new migration.
- **Infrastructure** (the `Postgres` and `app` services) is declared in `infra/railway/railway.ts`; `railway config plan --file infra/railway/railway.ts` must say "already up to date" after any change. The TCP proxy and the generated domain are not in it (the SDK creates no proxy; generated domains must not be in source): `railway api tcpProxyCreate`, `railway domain --service app`.
- **Never report a deploy** without `railway deployment list --service app --json` showing `SUCCESS` for that commit.
- **Variables of `app`:** literals and references are in `infra/railway/railway.ts`; secrets are set with `railway variable set <NAME> --stdin --service app` and kept by `preserve()`. `ENABLE_DEV_CLOCK`, `GOOGLE_CLIENT_*`, `CORS_ORIGINS`, `PIPELINE_VERSION` and `EXAMPLES_MANIFEST` are unset in production.
- **Variables of the workers:** `.env.worker.example`. `ANALYTICS_SALT` has the same value as on `app`.
- **Workers as services** (`pnpm workers install|restart|status|uninstall`, logs): `25` §6.

## 5. Runbooks
- **Mac offline or asleep:** analyses queue; the app shows the offline status after 2 min without a heartbeat. On wake the workers reconnect (pool + LISTEN with keepalive, 5 s polling fallback) and drain the queue. Check `pnpm workers status` and `tail -f ~/Library/Logs/Splitune/*.log`.
- **Update workers**, on each machine, before deploying an API with a higher pipeline protocol (old workers leave its jobs alone, so songs would wait):
  1. Stop them, `git pull`, `pnpm install`.
  2. When `services/ml/uv.lock` changed: `uv sync` in `services/ml` with the machine's extra (`--extra cuda` on the PC).
  3. When an island's lock changed: `uv sync --project islands/<name>` (its own `--extra cuda`).
  4. For new weights: `uv run --no-sync python scripts/fetch_models.py <name>`.
  5. `pnpm workers restart` (`install` again after changing the plist, the task or Node).
- **Bad deploy:** `railway deployment list --service app --json`, redeploy the previous one in the dashboard, or revert on `dev` and release.
- **Rotate the app's R2 key:** create a new `splitune-app` token (`25` §6 recipe), pipe it into `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`, then `cf accounts tokens delete` the old one. If the Mac is lost: `17` §4.
- **Job backlog:** raise CPU concurrency, check MPS memory.
- **URL-import breakage:** bump yt-dlp.
- **Disk full:** the stem sweeper (`15` §3).
- **Bad model release** (correction or fallback rate spikes per `model_id@version`): revert the pipeline config.
- **Account deletion stuck:** re-run the idempotent job; verify the prefix is empty.
- **Spend:** `railway usage projects --workspace <id> --project splitune --json`. The usage alert is recommended and not set: `25` §6.
- **Remove everything:** `railway service delete` (app, Postgres), `cf accounts tokens delete` (`splitune-app`), `cf r2 buckets cors delete splitune-media`, `pnpm workers uninstall`.

## 6. Backups and disaster recovery
- **Postgres:** the nightly `pg-dump` job (`15` §3) on the Mac's node worker. `PG_DUMP_DIR` has no default, and without it no backup runs: set it on the Mac, to a folder on an external disk. Leave it empty on the PC, so the Mac keeps the backup (scheduled jobs are claimed once across workers).
- **Restore.** The dump does not contain the roles, but its grants and policies name them, and `pnpm db:roles` only sets passwords on roles that exist. So, in this order:
  1. On a new server, create the roles: run `pnpm db:migrate` against a throwaway database there (migrations `0002` and `0014` create them, and roles are shared by the whole server). Drop that database.
  2. `pg_restore --no-owner --exit-on-error --dbname=<owner url> <dump>` into an empty database.
  3. `pnpm db:roles` with the `DB_*_PASSWORD` variables set.
  - Steps 1 and 3 need `SPLITUNE_ALLOW_REMOTE_DB=1` when the host is remote.
  - This order is derived from the migrations and `packages/db/scripts/roles.ts` and has not been run on a new server. A test (`apps/node-worker/test/lifecycle.test.ts`) covers step 2 on a server that already has the roles.
- **R2 user content is not backed up by design:** artefacts are re-derivable, and raw uploads are kept by default but a user's deletion must be real. Example-song assets and model weights are reproducible from the repo.
- **Backup age** is a problem in the daily digest (`16` §1), which also covers the queue backlog and offline workers.
