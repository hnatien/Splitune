# @splitune/db

Postgres schema (Drizzle), migrations, roles and RLS, user-scoped repositories and the job queue.
Spec: `docs/specs/03-data-model-and-storage.md`, security model: `17-security.md` §2.

```bash
pnpm db:migrate                    # apply migrations to DATABASE_URL (run as the database owner)
pnpm db:roles                      # give ml_worker / node_worker / maintenance a login password from DB_*_PASSWORD
pnpm seed                          # system user + test user (idempotent)
pnpm --filter @splitune/db seed:dashboards [YYYY-MM-DD]  # local only: a synthetic week for the dashboards
pnpm db:check                      # fail if the schema changed without a migration (CI)
pnpm db:studio                     # Drizzle Studio
pnpm --filter @splitune/db generate  # write a migration for schema changes in src/schema/
pnpm --filter db test              # integration tests: fresh throwaway database on the compose Postgres
```

`db:migrate`, `db:roles`, `seed` and `seed:dashboards` stop when `DATABASE_URL` names a host other than this machine (`scripts/guard-local.ts`); `SPLITUNE_ALLOW_REMOTE_DB=1` allows one command against a remote database, such as `db:roles` on Railway through the TCP proxy. The Railway pre-deploy runs `scripts/migrate.ts` directly.

## Migrations

- Migrations are of two kinds. Generated from `src/schema/` by `drizzle-kit generate`: tables and columns. Hand-written, created with `drizzle-kit generate --custom --name <name>` so the journal stays consistent: extensions (`0000`), roles, grants and RLS policies (`0002`, `0004` and later), dashboard views, data changes.
- `db:migrate` applies every pending migration in **one transaction**: a failure leaves the database unchanged.
- **Forward-only.** There are no down migrations. To undo a change, write a new migration that reverses it (expand → migrate → contract, `19-deployment-and-operations.md`); never edit or delete a migration that has been applied anywhere.
- A migration that adds a table must grant it explicitly (see the header of `0002`) and, if it holds user data, enable RLS with a policy. The RLS tests fail on any table with a `user_id` column the API can reach without RLS, and on any table `maintenance` cannot modify.
- The migrating role must be a superuser (local compose user, Railway's `postgres`): `0002` creates the `maintenance` role with `BYPASSRLS`.

## Roles and RLS

| Role | Used by | Access |
|---|---|---|
| `app` | API, via `withUser(db, userId, fn)` (`SET LOCAL ROLE app` + `app.user_id`) | User tables, RLS-scoped to `app.user_id`; inserts must also reference a parent row the user can see. Read-only: stage runs, flags, worker heartbeats. Read and insert: job events (the API's own events) and artefacts (example songs). Insert-only: analytics events, audit log. |
| `ml_worker`, `node_worker` | the workers (log in with `DB_*_PASSWORD`) | jobs, job_events, stage_runs, artefacts, worker_heartbeats; read analyses and update their status columns; read songs' id/user/source/instrument/duration/audio_hash/status and update status, duration, audio_hash. No users, uploads, corrections, practice or billing data. |
| `maintenance` | the node worker's lifecycle scheduler and privacy jobs (`NODE_WORKER_MAINTENANCE_DATABASE_URL`), nightly `pg_dump` | `BYPASSRLS`, full DML on every table; read on the identity sequences, the `drizzle` journal and the `dashboards` views. |
| `dashboard_reader` | Grafana (`infra/grafana`) | `SELECT` on the views in schema `dashboards` only (aggregates, no titles, emails, keys or user ids). |

The table owner (migrations, seeds, Better Auth, the rate limiter) is not subject to RLS. Better Auth's tables (`auth_sessions`, `auth_accounts`, `auth_verifications`) and `rate_limits` are owner-only.

**Product events** (`analytics_events`) carry a salted `user_hash` (`@splitune/analytics/server`, `ANALYTICS_SALT`), never the user id: `app` and `node_worker` may insert, nobody but maintenance reads. Account deletion removes them by hash.

**Account jobs.** `privacy.requestExport` / `requestDeletion` enqueue `export_user_data` (payload `{ user_id, export_id }`) and `delete_account` (`{ user_id }`) for the node worker in the request's transaction; policy `jobs_owner_account` admits only the caller's own. `src/jobs/lifecycle.ts` holds the worker's maintenance queries (stems sweeper, raw-upload and export expiry, YouTube titles, export rows, account purge, digest facts, `schedule_runs` claims).

**Object cleanup jobs.** `songs.delete(userId, songId, objectPrefixes)` deletes the rows and, in the same transaction, enqueues a `delete_prefix` job (`runner = 'node'`, no analysis) with payload `{ "user_id": "<id>", "prefixes": ["u/<id>/raw/<upload_id>/", "u/<id>/a/<analysis_id>/"] }`. Policy `jobs_owner_cleanup` only admits prefixes under the caller's `u/<user_id>/` ending in `/` without `.`/`..` segments; the node worker still re-checks each one (`deletePrefix` does).

Raw Drizzle queries are only allowed in `src/repo/`, `src/jobs/`, `src/client.ts`, `src/rate-limit.ts`, `scripts/` and `test/`; `pnpm lint` runs `scripts/check-db-access.mjs` to enforce it.

## Job queue protocol

Two adapters implement it: `src/jobs/queue.ts` (TypeScript) and `services/ml/packages/splitune_ml_core/src/splitune_ml_core/queue.py` (Python). Their executable spec is the shared corpus `test/conformance/queue.json` (constants and scenarios over symbolic job labels), run against each by `test/queue-conformance.test.ts` and `services/ml/packages/splitune_ml_core/tests/test_queue_conformance.py`: a protocol change starts there, and both suites must pass. All times are database time (`now()`), never the worker's clock.

**Columns that matter:** `runner` (`python` | `node`), `status` (`queued` → `running` → `done` | `failed` | `cancelled`), `priority` (lower first), `attempts` (incremented on claim), `max_attempts`, `run_after`, `locked_by` (worker id), `heartbeat_at`, `depends_on bigint[]` (must be `done`), `soft_depends_on bigint[]` (must have finished — `done`, `failed` or `cancelled` — but need not have succeeded: a dependant with a fallback for a missing input; a failure there cancels nothing), `error_code` (machine code, e.g. `model_oom`), `pinned_host` (null, or the ML host whose disk holds the analysis' decoded audio and raw stems; see **Pin**), `protocol` (`PIPELINE_PROTOCOL` of `packages/contracts` when enqueued; a worker claims only jobs at most its own, so a plan an old worker cannot read waits for an updated one).

**Enqueue** (one transaction; NOTIFY is delivered on commit):
```sql
-- every id in depends_on and soft_depends_on must exist (checked first)
INSERT INTO jobs (kind, runner, analysis_id, payload, depends_on, soft_depends_on, priority, max_attempts, run_after, protocol)
VALUES ($kind, $runner, $analysis_id, $payload, $depends_on, $soft_depends_on, $priority, $max_attempts, $run_after, $PIPELINE_PROTOCOL)
RETURNING *;
SELECT pg_notify('jobs_' || $runner, $id::text);
```

**Wake-up:** `LISTEN jobs_python` (or `jobs_node`); on a notification, or every 5 s as a fallback (the TCP proxy may drop idle connections), claim until nothing is returned.

**Claim** (autocommit; `$kinds` filter optional, used for MPS/CPU slots; `$host` is the ML worker's `ML_HOST`, null for the node worker; `$protocol` is the worker's own `PIPELINE_PROTOCOL`):
```sql
WITH next AS (
  SELECT j.id FROM jobs j
  WHERE j.runner = $runner AND j.status = 'queued' AND j.run_after <= now()
    AND j.kind IN ($kinds...)                       -- omit for "any kind"
    AND (j.pinned_host IS NULL OR j.pinned_host = $host)
    AND j.protocol <= $protocol
    AND NOT EXISTS (SELECT 1 FROM jobs d WHERE d.id = any(j.depends_on) AND d.status <> 'done')
    AND NOT EXISTS (SELECT 1 FROM jobs d WHERE d.id = any(j.soft_depends_on)
                    AND d.status IN ('queued', 'running'))
  ORDER BY j.priority, j.id
  LIMIT 1
  FOR UPDATE OF j SKIP LOCKED
)
UPDATE jobs SET status = 'running', attempts = jobs.attempts + 1, locked_by = $worker_id,
                locked_at = now(), heartbeat_at = now(), error_code = NULL
FROM next WHERE jobs.id = next.id
RETURNING jobs.*;
```

**Heartbeat** every ≤30 s while running, and **complete**. Both report whether one row changed; 0 rows means the lock was lost (the job was re-queued as stale) and the worker must stop and discard its result:
```sql
UPDATE jobs SET heartbeat_at = now()
WHERE id = $id AND locked_by = $worker_id AND status = 'running';

UPDATE jobs SET status = 'done', heartbeat_at = now()
WHERE id = $id AND locked_by = $worker_id AND status = 'running';
```

**Fail** (one transaction). `$retry = false` for permanent errors (invalid input). Backoff after attempt *n* is `min(15 s · 2^(n-1), 900 s)`:
```sql
UPDATE jobs
SET status = CASE WHEN $retry AND attempts < max_attempts THEN 'queued' ELSE 'failed' END,
    run_after = CASE WHEN $retry AND attempts < max_attempts
      THEN now() + make_interval(secs => least(15 * power(2, attempts - 1), 900))
      ELSE run_after END,
    locked_by = NULL, locked_at = NULL, heartbeat_at = NULL, error_code = $error_code
WHERE id = $id AND locked_by = $worker_id AND status = 'running'
RETURNING status;
-- if the new status is 'failed': cancel dependents (below) with $failed_ids = {$id}
```

**Cancel dependents** of permanently failed jobs (same transaction; only `depends_on` edges cascade):
```sql
WITH RECURSIVE dependents AS (
  SELECT j.id FROM jobs j WHERE j.depends_on && $failed_ids::bigint[] AND j.status = 'queued'
  UNION
  SELECT j.id FROM jobs j JOIN dependents d ON j.depends_on @> array[d.id] WHERE j.status = 'queued'
)
UPDATE jobs SET status = 'cancelled', error_code = 'dependency_failed'
WHERE id IN (SELECT id FROM dependents);
```

**Requeue stale** (one transaction; both workers sweep periodically in their housekeeping loop; stale = no heartbeat for 120 s):
```sql
WITH stale AS (
  SELECT id FROM jobs
  WHERE status = 'running' AND heartbeat_at < now() - make_interval(secs => 120)
  FOR UPDATE SKIP LOCKED
)
UPDATE jobs
SET status = CASE WHEN attempts < max_attempts THEN 'queued' ELSE 'failed' END,
    run_after = now(), locked_by = NULL, locked_at = NULL, heartbeat_at = NULL,
    error_code = 'lock_expired'
FROM stale WHERE jobs.id = stale.id
RETURNING jobs.id, jobs.status;
-- then cancel dependents of the rows that became 'failed'
```

A `done` job keeps `locked_by` as a record of the worker that ran it.

**Settle** (TypeScript only; the node worker's sweep, after each requeue): a job that became `failed` here never told its analysis. `stages.ts:settleFailedJobs` writes the failed stage run and `stage.failed`, or for finalize ends the analysis as failed, so that nothing waits for it forever.

**Pin** (Python only: the ML executor runs it for `decode` and `separate`, in the transaction that completes the job, so no dependant is ever claimable unpinned). Pins every python job of the analysis to the host that now holds its decoded audio; the first pin wins, node jobs stay unpinned. `separate` runs it with `$move`: the raw stems may have been made on another host than the decoded audio, and the jobs nobody has claimed yet follow them:
```sql
UPDATE jobs SET pinned_host = $host
WHERE analysis_id = $analysis_id AND runner = 'python'
  AND (pinned_host IS NULL OR ($move AND status = 'queued'));
```

**Dependants' wake-up:** after completing (or permanently failing) a job, the Python executor sends `NOTIFY jobs_<runner>` for every runner that has a queued job depending on it (hard or soft), so the node worker claims finalize at once instead of on its next poll.

**Event record:** a trigger on `job_events` sends `NOTIFY job_events, '<analysis_id>'` for every inserted event (whoever writes it); nothing in the app listens any more (it asks for the analysis again, doc 04 "Following an analysis"). Event ids follow commit order within an analysis (migration `0007`): a `BEFORE INSERT` trigger locks the event's `analyses` row until commit before taking the id, so a reader that pages by id never passes over an event that commits late. A transaction that writes stage runs, artefacts or events of an existing analysis (both workers' stage start, finish and failure) therefore starts with `SELECT 1 FROM analyses WHERE id = $analysis_id FOR UPDATE`: a stage_runs or artefacts insert before it holds the foreign key's share lock on that row, and two transactions doing so at once would each wait for the other to release it (deadlock).

**Analysis graphs** (`apps/api/src/pipeline.ts`): full = `decode → {beats, separate} → {stem_post, chords, notes.<instrument>} → finalize`, lite = `decode → beats → chords → finalize`, URL imports prepend `url_import`. Hard edges where a stage cannot run without its input (decode, beats for chords, separate for stem_post); soft edges where it has a fallback (without separation, chords and the current part's notes read the mixture); finalize soft-depends on every other job, so it always runs once the rest has finished and decides `done` / `partial` / `failed`. Finalize writes the sections with music-core. A full analysis is song-level (doc 29): `separate` gets `params.scope: song`, there is one `notes.<instrument>` per part with a notes stage (same edges each; `params.required` is true only for the song's current part, which alone transcribes the mixture when separation failed), and finalize takes them all with `params.scope: song`. A notes stage with nothing to transcribe ends its stage run `skipped` (`error_code` `part_absent` or `stems_unavailable`) with its job `done` and no artefact row.
