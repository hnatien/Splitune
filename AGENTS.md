# Splitune

Practice app for instrument learners: a song goes in; the learner's part comes out as stems, tab and practice tools. pnpm + Turborepo monorepo (`apps/`, `packages/`) with a Python uv workspace (`services/ml`).

## Binding context
- Personal mode: `docs/specs/25-personal-mode.md` overrides specs 00–24. Ask before creating, scaling or enabling any billable Railway or Cloudflare resource. Never connect to a production database or bucket (`.env.worker` is production).
- When docs disagree: spec 25 → `docs/specs/README.md` → the step's spec → `docs/research/`. In code, "doc 06 §4" means `docs/specs/06-*.md` §4.
- Running a step (`docs/steps/sNN-*.md`): read `docs/steps/00-shared-context.md` first. Search `docs/progress-log.md` by heading; never read it whole.
- On the owner's Windows PC the main checkout stays on `dev`, untouched: no branch switch, stash, reset, clean, add or commit there. Work in a worktree under `.claude/worktrees/` (bootstrap: `docs/steps/00-shared-context.md`, "On the owner's Windows PC"), and never run `uv sync` or `pnpm run setup` in the main checkout: its ML venv holds the CUDA torch the workers use.

## Commands
```bash
pnpm run setup    # new machine only: installs, uv sync (4 venvs), ~4 GB of model weights, git hooks. Plain `pnpm setup` is pnpm's built-in
docker compose -f infra/docker-compose.yml up -d --wait   # Postgres :5432 and SeaweedFS S3 :8333; integration tests need them
pnpm dev:web      # the stack, migrations, then the app on http://localhost:3000 (API in the same server; health: /internal/health)
pnpm dev:all      # the same plus node-worker and ml-worker (loads model weights)
```

## Check your work
Fast, while iterating (each under 10 s):
```bash
pnpm lint                                          # Biome, check-db-access, check-ui-tokens, ruff: 2 s
pnpm exec biome check <file>                       # one TS/JS/JSON/CSS file; `pnpm format` fixes layout
pnpm --filter @splitune/<pkg> typecheck            # one package (there is no single-file typecheck)
pnpm --filter @splitune/music-core test test/build-tab.test.ts -t "<name>"   # one file, one test
cd services/ml && uv run --no-sync pytest packages/stage_notes/tests/test_bends.py -k "<name>"
cd services/ml && uv run --no-sync ruff check <file> && uv run --no-sync pyright <file>
```
- A `-t` or `-k` that matches nothing still exits 0 ("12 skipped"): read the passed count.
- Always `uv run --no-sync`.

Before calling work done, run this and report the result of each step it prints:
```bash
pnpm check          # static (lock files, contracts and migrations drift, lint, typecheck: 30 s), then every test (90 s; needs the compose stack)
pnpm check static   # the first half alone: what the pre-merge hook and CI's `static` job run
```
- pytest leaves out the tests marked `models` (they load real weights): run those only on a worker machine, with `uv run --no-sync pytest -m models`.
- The node-worker `pg-dump` test skips itself without `pg_dump` and `pg_restore` (PostgreSQL 18 client) on PATH: say so when it skipped. Failures that are not yours: `docs/steps/00-shared-context.md`, "Known failures on `dev`".
- A change only to the web UI (`apps/web/app`, `packages/ui-tokens`: components, styles, copy, stories) runs its tier below in place of `pnpm check`. Size it by what the change reaches, not by the lines it changed; when unsure, take the larger tier. Then open the PNGs `shots` wrote (or its `index.html`) and say what you saw.
  - **Small**, about 20 s: copy, spacing, an icon or a token in one screen or feature component; no new state, no logic, nothing other screens use.
    ```bash
    pnpm --filter @splitune/web typecheck
    pnpm --filter @splitune/web test:stories <story file> -t "<story name>"
    pnpm --filter @splitune/web shots <story id> [<story id> ...]
    ```
  - **Medium**, 1–2 min: a new or changed state, interaction or logic, or several components of one feature.
    ```bash
    pnpm check static && pnpm --filter @splitune/web test
    pnpm --filter @splitune/web test:stories <changed story files>
    pnpm --filter @splitune/web shots <changed story files>     # add --viewports phone,tablet,desktop when the layout changed
    ```
    When a story you changed has a baseline (its name in `apps/web/e2e/visual/*.spec.ts`), also `pnpm --filter @splitune/web e2e:visual --project=chromium -g "<name>"` (Docker, about 30 s).
  - **Large**, 15 min or more, so run the long ones in the background: anything shared or global (an `app/ui/` component, `app/styles.css`, `packages/ui-tokens`, `.storybook/`, a route, loader or form flow), or the UI and another package together. `pnpm check`; every story, `pnpm --filter @splitune/web test:stories` (about 2.5 min); `pnpm --filter @splitune/web e2e:visual` (Docker, Chromium and WebKit: 13 min on an Apple-silicon Mac, where the amd64 image is emulated); `pnpm --filter @splitune/web e2e:smoke` when a flow changed. A baseline that differs because you meant it to: `e2e:visual:update`, look at the new PNGs and commit them with the code.
- Leave WebKit (`test:stories --webkit`), `build` with the budget, the full `e2e` matrix and Lighthouse to `/finish-step` and CI unless asked.
- Never weaken, skip or delete a test to get a green run. If something cannot be verified here (a real device, a GPU), say so.

## Generated files: regenerate, never edit
- `packages/contracts/schema/**` and `services/ml/**/contracts/_generated.py`: edit the Zod source in `packages/contracts/src`, then `pnpm contracts:gen`.
- `packages/db/migrations/`: change `packages/db/src/schema`, then `pnpm --filter @splitune/db generate` writes the next migration. Never edit `migrations/meta/` or a migration that is already on `dev`.
- `packages/music-core/golden/**`: `pnpm --filter @splitune/music-core golden:update`, only when the output change is intended.
- Never commit build output, model weights, audio files or secrets.

## Code that misleads
- `apps/api/src/server.ts` is only a standalone dev server; the app mounts the API inside `apps/web` (`apps/web/app/server/api.ts`).
- The job queue protocol has two implementations, `packages/db/src/jobs/` and `services/ml/packages/splitune_ml_core/src/splitune_ml_core/queue.py`. Change both together (SQL in `packages/db/README.md`).
- `packages/music-core` runs in the node-worker (finalize) and in the browser (recompute): a change there changes both.
- `packages/config` is an empty scaffold that nothing imports.
- `apps/listening` is a localhost-only rating tool that uses `pg` directly; do not copy that pattern.

## Comments
- A comment names the spec (`doc 26 §12.1`) and says why, in a line or two. Never restate what the code or its classes already show (sizes, tokens, colours, layout).

## Git
- Integration branch is `dev` (there is no `main`). Branch `impl/<NN>-<short-name>` from `dev`, never from another `impl/*` branch.
- One Conventional Commit subject that says why; no body, no trailers. Stage files by name. Commit docs (`docs/status.md`, `docs/progress-log.md`, specs) with the code they describe.
- No push, pull request or merge unless asked.
