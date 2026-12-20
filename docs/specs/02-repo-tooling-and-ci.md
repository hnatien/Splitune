---
title: Repository, tooling and CI
---

# Repository, tooling and CI

Commands, check order and branching live in `AGENTS.md`; versions in `package.json`, `.nvmrc`, `pyproject.toml` and `.github/workflows/ci.yml`. This doc keeps the rules behind them.

## 1. Layout
`apps/` (web, api, listening), `packages/` (contracts, db, storage, music-core, audio-dsp, audio-engine, notation, ui-tokens, analytics), `services/ml` (uv workspace, `06`), `compliance/` (licence register, `09`), `infra/` (docker-compose, `railway/`, `r2/cors.json`, `seaweedfs/`). `packages/config` is an empty scaffold.

## 2. Tooling rules
- `pnpm run setup` is for a new machine only; plain `pnpm setup` is pnpm's built-in.
- `ML_MODE=mock|local`: `mock` stages return `packages/contracts/fixtures/*`, so the app runs offline without a GPU; `local` is the native ML worker, which is how the personal deployment runs.
- `dsp.wasm` is built in a Docker image pinned by `packages/audio-dsp/emsdk-version`; the build fails unless the output matches the committed `dsp.wasm.sha256` (`--update` records a deliberate change). `dist/` stays uncommitted.
- Secrets never enter the repo: local dev uses fake keys from `.env.example`; real ones live in Railway and GitHub secrets; gitleaks scans in CI.
- Dependency majors are never auto-merged.

## 3. Coding standards
- TypeScript strict; no `any` without a comment; Zod at every trust boundary (HTTP, worker messages, storage reads).
- Typed error codes (`04`); never leak raw exceptions to clients.
- Every user-scoped DB query goes through repository helpers that require `userId`. `scripts/check-db-access.mjs` (part of `pnpm lint`) bans raw `db.select/insert/update/delete/execute` outside `packages/db/src/repo/` and `packages/db/src/jobs/`; also allowed: `packages/db/src/rate-limit.ts` and `apps/api/test/rls.test.ts` (bypasses the repositories on purpose to prove RLS).
- Python: pure stage functions, Pydantic models from codegen, no network except presigned I/O.

## 5. CI gates
Jobs are defined in `.github/workflows/ci.yml` (`static`, `wasm`, `test`, `stories`, `visual`, `app`, `audit`, `secrets`). Thresholds and rules not visible there:
| Gate | Fails when |
|---|---|
| contracts drift | Regenerated JSON Schema or Pydantic models differ from committed (`pnpm contracts:check`) |
| migrations | drizzle-kit generates a diff that is not committed; a destructive migration lacks the `-- allow-destructive` marker |
| `compliance:check` | Personal mode: register records (provenance, weights hashes) only; no tier, licence or package bans |
| bundle | Practice route JS over 300 KB gzip (excluding alphaTab/WASM) |
| a11y | axe serious/critical violations in stories or e2e pages |
| ui-tokens | Token contrast/gamut/CVD tests fail; raw colour literals or `outline: none` outside `packages/ui-tokens` (`scripts/check-ui-tokens.mjs`, `28` §3) |
| visual | Screenshot diffs against committed baselines in the pinned Playwright image (`28` §4) |
| `music-core` bench | Fret DP/quantize more than 20% slower than baseline |
| ML regression | Metric drops beyond tolerance (`08` §4); runs on the Mac, not in CI |

## 6. Branching
Integration branch `dev` (no `main`); `impl/<NN>-<short-name>` branches; Conventional Commits; in personal mode `dev` auto-deploys to Railway. `pipeline_version` is the deployed commit and is stamped into every artefact.
