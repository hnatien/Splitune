---
title: Deployment and operations
---

# Deployment and operations

`25-personal-mode.md` §5–7 owns the topology, worker setup and `.env.worker` isolation; this doc keeps what 25 does not say. There is no staging or preview environment, on-call or status page.

## 1. Deploys
- GitHub `hnatien/Splitune` branch `prod` autodeploys `app` when a watched path changes (`apps/web`, `apps/api`, `packages`, `compliance/register/models`, `infra/railway`, root manifests and lockfile, `.browserslistrc`, `.dockerignore`); worker, ML, CI and docs changes do not redeploy. A push to `dev` deploys nothing.
- **Release:** push `dev`, wait for its CI to pass, then `git push origin origin/dev:prod`. This is a fast-forward, so `prod` never holds a commit `dev` lacks, and CI does not run again for it.
- **Version:** `version` in `apps/web/package.json` (semver; the first is 1.0.0), shown in Settings. Raise it on `dev` in the release that earns it, with its entry in `features/settings/changelog-content.ts` (a test fails without one), and tag the released commit `v<version>`. `pipeline_version` below is separate: it names the deployed commit.
- Build: `infra/railway/Dockerfile` (fails if `dsp.wasm`'s hash differs or the server links a stylesheet the client build did not emit). Pre-deploy: `node packages/db/scripts/migrate.ts` (= `pnpm db:migrate`; no pnpm in the image). Health check `/internal/ready` (DB ping), 120 s. Serverless sleep on.
- `pipeline_version` = the deploy's commit (`RAILWAY_GIT_COMMIT_SHA`).
- **Migrations are forward-only: expand, migrate, contract.** No destructive change in the same release as the code that depends on it; undo with a new migration.
- Infrastructure (the `Postgres` and `app` services) is declared in `infra/railway/railway.ts`; `railway config plan --file infra/railway/railway.ts` must say "already up to date" after any change. The TCP proxy and the generated domain are not IaC-managed (the SDK creates no proxy; generated domains must not be in source): `railway api tcpProxyCreate`, `railway domain --service app`.
- Never report a deploy without `railway deployment list --service app --json` showing `SUCCESS` for that commit.
- Variables: names and values for `app` are in `infra/railway/railway.ts` (literals, references) plus secrets set with `railway variable set <NAME> --stdin --service app` (kept by `preserve()`); the workers' are in `.env.worker.example`. `ANALYTICS_SALT` has the same value on both. `ENABLE_DEV_CLOCK`, `GOOGLE_CLIENT_*`, `CORS_ORIGINS`, `PIPELINE_VERSION` and `EXAMPLES_MANIFEST` are unset in production. `.env.worker` is read only by the installed workers (`pnpm workers`) and `pnpm workers:prod` (`25` §6), never by `pnpm dev`, `dev:all` or E2E.
- Workers on the Mac: launchd agents `com.splitune.node-worker` / `com.splitune.ml-worker` (`pnpm workers install|restart|status|uninstall`, logs `~/Library/Logs/Splitune/`) under the owner's own account. On the Windows PC the same commands manage one scheduled task, `Splitune workers` (logs `%LOCALAPPDATA%\Splitune\Logs`).

## 5. Runbooks
- **Mac offline or asleep:** analyses queue; the app shows the offline status after 2 min without a heartbeat; on wake the workers reconnect (pool + LISTEN with keepalive, 5 s polling fallback) and drain the queue. Check `pnpm workers status` and `tail -f ~/Library/Logs/Splitune/*.log`.
- **Update workers**, on each machine: stop them, `git pull`, `pnpm install`; when `services/ml/uv.lock` changed, `uv sync` in `services/ml` with the machine's extra (`--extra cuda` on the PC); when an island's lock changed, `uv sync --project islands/<name>` (its own `--extra cuda`); `uv run --no-sync python scripts/fetch_models.py <name>` for new weights; then `pnpm workers restart` (`install` again after changing the plist, the task or Node). Update the workers before deploying an API with a higher pipeline protocol: old workers leave its jobs alone, so songs would wait.
- **Bad deploy:** `railway deployment list --service app --json`, redeploy the previous one in the dashboard, or revert on `dev` and release.
- **Rotate the app's R2 key:** create a new `splitune-app` token (`25` §6 recipe), pipe it into `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`, then `cf accounts tokens delete` the old one. The Mac's token is revoked alone if the Mac is lost.
- **Job backlog:** raise CPU concurrency, check MPS memory. **URL-import breakage:** bump yt-dlp. **Disk full:** the stem sweeper (`15` §3). **Bad model release:** correction or fallback rate spikes per `model_id@version`; revert the pipeline config.
- **Account deletion stuck:** re-run the idempotent job; verify the prefix is empty.
- **Spend:** `railway usage projects --workspace <id> --project splitune --json`; recommended, not set: `railway usage limit set --workspace <id> --target workspace --soft 10` (email alert only; a hard limit can stop every service in the workspace).
- **Remove everything:** `railway service delete` (app, Postgres), `cf accounts tokens delete` (`splitune-app`), `cf r2 buckets cors delete splitune-media`, `pnpm workers uninstall`.

## 6. Backups and disaster recovery
- Postgres: the nightly `pg-dump` job (`15` §3) on the Mac's node worker. The PC's worker leaves `PG_DUMP_DIR` empty so the Mac keeps the backup (scheduled jobs are claimed once across workers). `PG_DUMP_DIR` defaults to `~/Splitune-backups/pg_dump`; move it to an external disk.
- **Restore:** `pg_restore --no-owner --exit-on-error --dbname=<owner url> <dump>` into an empty database, then `pnpm db:roles` there (grants name the roles). Tested by restoring into a scratch database.
- R2 user content is not backed up by design: artefacts are re-derivable, raw uploads are kept by default but a user's deletion must be real. Example-song assets and model weights are reproducible from the repo.
- The daily digest reports the backup age from the `pg-dump` row of `schedule_runs` (flagged when no dump ever finished or the last run finished over 48 h ago; a failed last run counts as a failed lifecycle job), so any worker reports it, including one without `PG_DUMP_DIR`. A runnable backlog per runner is flagged when its oldest job waited over 30 min; workers offline after 2 min without a heartbeat. The digest always runs on a node worker with lifecycle jobs; its findings go to `schedule_runs.last_result` and, when `problems > 0`, to a `daily digest has problems` warning log; email only with `DIGEST_EMAIL_TO` (`16`).
