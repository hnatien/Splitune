# Step s49 — Every part from one analysis, backend

Owner's request (2026-11-28): a learner adds a song once, the system works out every instrument in it, and the learner switches instruments to practise without analysing again. Spec: `docs/specs/29-song-level-analysis.md`. Read `docs/steps/00-shared-context.md` first; this prompt holds what is specific to s49. This is a measurement-first ML step: **the separation-config and cache-key change merges only after the owner's gate.**

| | |
|---|---|
| Branch | `impl/49-all-parts-backend` from the latest `dev` |
| Hard deps | None on `dev`. `impl/s41a-sections` is unmerged and changes `apps/api/src/pipeline.ts` and contracts: start after it has merged, or stop and ask (Stop point 5) |
| Gate | The owner approves the config and cache-key change and the vocals choice, runs (or approves running) the full `pnpm eval:regression` and the `models` tests on the GPU machine, and reads the timing table |
| Owned | `services/ml/packages/stage_separation/**`, `services/ml/packages/stage_notes/src/stage_notes/stage.py` (+ its tests), `services/ml/config/separation.personal.yaml`, `services/ml/eval/**` for a measurement script, report or new regression rows (never `regression.baseline.json` rows that exist), `packages/contracts/src/analysis/separation.ts`, `packages/contracts/src/api/{analyses,songs}.ts` (only §5's s49 rows), fixtures, generated contracts, `packages/db` (migration `0017`, `analyses` schema and repo), `apps/api/src/{pipeline.ts,routes/analyses.ts,routes/songs.ts}` (+ tests), `apps/node-worker/src/{finalize.ts,execute.ts}` (+ tests), `apps/api/scripts/examples/build.ts` if it stops compiling |
| Not yours | `apps/web/**` (s51), `songs` identity and `player_state` (s50), other `stage_*` packages, `services/ml/islands/**`, `services/ml/uv.lock` |
| Effort | xhigh |

## Before you start
- `docs/specs/29-song-level-analysis.md` whole; `25-personal-mode.md` (no billable resources, the Mac's memory, one GPU job at a time).
- `06-ml-pipeline-service.md` §0, §2, §4; `05-analysis-schema.md` (`recommended_view` rule); `03-data-model-and-storage.md` "Keys"; `packages/db/README.md` "Analysis graphs".
- Progress-log entries: Step 07b, Step 24 (solo check), Step 28, Step 29 (vocals head, keys fallback), Step s40a.
- Check `docs/status.md` and `git branch --list 'impl/*'`: only one unmerged step at a time may change contracts, generated contracts, the DB schema or migrations.

## Goal
A Full analysis created through the API separates once without a target, transcribes every present part, skips absent ones, and finalizes all of them, with the unchanged web still opening the song on its current part.

## Deliverables
1. **Estimate first (Stop point 1).** Before code, post: the stages and time a 4-minute song-level analysis adds on the RTX 3060 and (estimated from the logged numbers) on the M4, per notes stage; peak memory of each notes stage; what the cache-key change recomputes; the storage change per analysis. State what is measured and what is estimated. Wait for the owner's answer.
2. **Contracts** (29 §3.6, §5): the `Separation` changes, `Analysis.requested_instrument` nullable, `CreateAnalysisInput.instrument` optional; fixtures; `pnpm contracts:gen`.
3. **Separation** (29 §3.2): the `song` map entry and `scope: song` in `plan`, `roles` and `run`; role `part`; the piano rules on a song-level run. Re-measure the solo threshold on SW's outputs with the P2p items and report both groups' levels; keep the `htdemucs_6s` pre-run if they overlap (and say what it costs).
4. **Stem post** (29 §3.3): lag without a target, no mix-minus, the cache key.
5. **Notes** (29 §3.4): `part_absent` and the `required` param. Check how a stage reports `skipped` to the queue today (`splitune_ml_core`) and use that path; don't invent a second one.
6. **Planner, API and DB** (29 §3.1, §4, §5): the song-level plan, the idempotency key, `rerun`, migration `0017` (`requested_instrument` nullable, `part_views`; the deferred s44 also names `0017`, so whichever merges second takes the next number), the `pipelineVersion` bump, null-safe telemetry and privacy export, `LibraryAnalysis.recommended_view` from `part_views`.
7. **Finalize** (29 §3.5): present parts only, the `partial` rule, `part_views`.
8. **Measurements:** on the PC, three songs end to end through the local stack (one band song, one solo piano, one without guitar): per-stage seconds, total against today's guitar analysis of the same song, and the wall time from the create call to `analysis.done` (the practice screen will open only then, 29 §6). Compare with 29 §8's budgets.
9. **Docs:** "Implementation notes (step s49)" in docs 03, 04, 05 and 06 where they now differ; 29 corrected where the build decided otherwise.

## Acceptance criteria
- A song-level analysis of a band fixture has `separation.json` with `scope: song` and only `part` roles, `stems.json` without a mix-minus, `notes.<i>` for each present part, `skipped` / `part_absent` for an absent one, `summary.per_instrument` for the present parts, status `done`.
- The unchanged web plays that analysis on the song's current part (checked in the browser on the local stack: notation and every mixer channel).
- A part-level plan still produces today's graph byte for byte (planner test), and part-level `separate` params are unchanged (cache-key test).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm contracts:check`, `pnpm --filter @splitune/db check`, `pnpm eval:regression --smoke` pass; Python ruff, pyright and pytest pass in your own CPU venv. Report known failures separately.
- The timing table is in the progress log, with every budget of 29 §8 marked met, missed or not measured.

## Stop points (stop, report 2–3 options and a recommendation, wait)
1. The estimate (always).
2. A budget of 29 §8 is missed.
3. The solo threshold doesn't separate solo from band on SW's outputs.
4. The owner's listening rejects SW's vocals (propose the second vocals run with its measured cost).
5. Another unmerged step changes contracts, migrations or `pipeline.ts`.
6. The regression suite would only pass with a changed baseline row.
7. Anything billable, any model download, any file outside "Owned".

## Git
- Subject-only Conventional Commits; stage exact paths; never commit audio, weights or eval data; gitleaks before each commit. Don't push, merge or open a PR unless the owner asks.
- Append the progress-log entry and update the s49 row in `docs/status.md`.
- **Owner actions to list:** the gate above with exact commands; after the merge, the worker update on each host (`git pull`, `uv sync` on the Mac, `pnpm workers restart`) and the deploy that runs migration `0017`.
