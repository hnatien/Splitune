# Splitune

Practice app for instrument learners: a song goes in; the learner's part comes out as stems, tab and practice tools. pnpm + Turborepo monorepo (`apps/`, `packages/`) with a Python uv workspace (`services/ml`).

## Context
- `docs/specs/` states the current rules (index: `docs/specs/README.md`; limits on money and services: `25-personal-mode.md`). If two specs disagree, say so and correct the outdated one. In code, "doc 06 §4" means `docs/specs/06-*.md` §4.
- Running a step (`docs/steps/sNN-*.md`): read `docs/steps/00-shared-context.md` first. Search `docs/progress-log.md` by heading; it is too long to read whole.
- Ask before creating, scaling or enabling a billable Railway or Cloudflare resource.
- Never connect to a production database or bucket (`.env.worker` is production).
- On the owner's Windows PC, never run `uv sync` or `pnpm run setup` on `services/ml/.venv`: it holds the CUDA torch the running workers use. Always `uv run --no-sync`.

## Commands
```bash
docker compose -f infra/docker-compose.yml up -d --wait   # Postgres :5432, SeaweedFS S3 :8333; integration tests need them
pnpm dev:web      # stack, migrations and the app on http://localhost:3000 (the API is in the same server)
pnpm dev:all      # the same plus node-worker and ml-worker (loads model weights)
pnpm run setup    # new machine only: installs, 4 venvs, ~4 GB of weights. Plain `pnpm setup` is pnpm's built-in
```

## Check your work
While iterating:
```bash
pnpm lint
pnpm --filter @splitune/<pkg> typecheck
pnpm --filter @splitune/music-core test test/build-tab.test.ts -t "<name>"
cd services/ml && uv run --no-sync pytest packages/stage_notes/tests/test_bends.py -k "<name>"
```
Before calling work done, run `pnpm check` (2 min, needs the compose stack) and report each step's result. A change only to the web UI does not need it: `.claude/rules/web-ui.md` says what counts as one, what to run after a fix and what to run once at the end.

- A `-t` or `-k` that matches nothing still exits 0: read the passed count.
- The node-worker `pg-dump` test skips itself without the PostgreSQL 18 client on PATH: say so when it did.
- Failures that are not yours: `docs/steps/00-shared-context.md`, "Known failures on `dev`".
- Never weaken, skip or delete a test to get a green run. Say what could not be verified here (a real device, a GPU).

## Generated files: regenerate, never edit
- `packages/contracts/schema/**`, `services/ml/**/contracts/_generated.py`: edit `packages/contracts/src`, then `pnpm contracts:gen`.
- `packages/db/migrations/`: edit `packages/db/src/schema`, then `pnpm --filter @splitune/db generate`. Never change a migration that is already on `dev`.
- `packages/music-core/golden/**`: `pnpm --filter @splitune/music-core golden:update`, only when the output change is intended.

## Code that misleads
- `apps/api/src/server.ts` is only a standalone dev server; the app mounts the API in `apps/web/app/server/api.ts`.
- The job queue protocol has two implementations, `packages/db/src/jobs/` and `services/ml/packages/splitune_ml_core/src/splitune_ml_core/queue.py`. Change both together (SQL in `packages/db/README.md`).
- `packages/music-core` runs in the node-worker (finalize) and in the browser (recompute).
- `apps/listening` is a localhost-only rating tool that uses `pg` directly; do not copy that pattern.

## Comments
- A comment names the spec (`doc 26 §12.1`) and says why, in a line or two; it does not restate the code.

## Git
- The integration branch is `dev` (there is no `main`). Branch `impl/<NN>-<short-name>` from `dev`.
- `prod` is what production runs: a push to it deploys. It only fast-forwards to a commit already on `dev` (`docs/specs/19-deployment-and-operations.md` §1); never commit to it directly.
- One Conventional Commit subject that says why; no body, no trailers. Stage files by name. Commit docs with the code they describe.
- Never commit build output, model weights, audio files or secrets.
- No push, pull request or merge unless asked.
