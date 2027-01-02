---
title: Repository, tooling and CI
---

# Repository, tooling and CI

Commands, check order and branching live in `AGENTS.md`; versions in `package.json`, `.nvmrc`, `pyproject.toml` and `.github/workflows/ci.yml`. This doc keeps the rules behind them.

## 1. Layout
`apps/` (web, api, node-worker, listening), `packages/` (contracts, db, storage, music-core, audio-dsp, audio-engine, notation, ui-tokens, analytics), `services/ml` (uv workspace, `06`), `compliance/` (provenance register, `09`), `infra/` (docker-compose, `railway/`, `r2/cors.json`, `seaweedfs/`, `grafana/`).

## 2. Tooling rules
- `pnpm run setup` is for a new machine only; plain `pnpm setup` is pnpm's built-in.
- `ML_MODE=mock|local`: `mock` stages return `packages/contracts/fixtures/*`, so the app runs offline without a GPU; `local` is the native ML worker, which is how the personal deployment runs.
- `dsp.wasm` is built in a Docker image pinned by `packages/audio-dsp/emsdk-version`; the build fails unless the output matches the committed `dsp.wasm.sha256` (`--update` records a deliberate change). `dist/` stays uncommitted.
- Secrets never enter the repo. Local dev uses the fake keys of `.env.example`; real ones live in Railway and in each worker machine's `.env.worker` (`17` §4). CI uses none. gitleaks scans in the pre-commit hook and in CI.
- Dependency majors are never auto-merged.

## 3. Coding standards
- TypeScript strict; no `any` without a comment; Zod at every trust boundary (HTTP, worker messages, storage reads).
- Typed error codes (`04`); never leak raw exceptions to clients.
- Every user-scoped DB query goes through repository helpers that require `userId`. `scripts/check-db-access.mjs` (part of `pnpm lint`) bans raw `db.select/insert/update/delete/execute` outside `packages/db/src/repo/` and `packages/db/src/jobs/`; the script lists the few other places allowed, with the reason for each.
- Python: pure stage functions, Pydantic models from codegen, no network except presigned I/O.

## 5. CI gates
Jobs are defined in `.github/workflows/ci.yml` (`static`, `wasm`, `test`, `stories`, `visual`, `app`, `audit`, `secrets`). Thresholds and rules not visible there:
| Gate | Fails when |
|---|---|
| contracts drift | Regenerated JSON Schema or Pydantic models differ from committed (`pnpm contracts:check`) |
| migrations | drizzle-kit generates a diff that is not committed (`pnpm db:check`) |
| bundle | Practice route JS is over its budget (`10` §9) |
| a11y | axe finds serious or critical violations in stories or e2e pages |
| ui-tokens | Token contrast/gamut/CVD tests fail; raw colour literals or `outline: none` outside `packages/ui-tokens` (`scripts/check-ui-tokens.mjs`, `28` §3) |
| visual | Screenshots differ from the committed baselines in the pinned Playwright image (`28` §4) |

Not in CI: ML regression (`pnpm eval:regression`, `08` §4; run on a worker machine), pytest tests marked `models`, the WebKit audio-engine suite (run on the Mac) and the music-core bench (`pnpm --filter @splitune/music-core bench`).

## 6. Branching
- Branch rules: `AGENTS.md` "Git". Releases to `prod`: `19` §1.
- A merge into `dev` runs `pnpm check static` first (`.githooks/pre-merge-commit`).
- `pipeline_version` names the deployed commit and is stored on each analysis (`19` §1). Artefacts do not carry it.
