---
name: finish-step
description: Close out a Splitune implementation step - run the full check, write the progress-log entry, update docs/status.md and commit on the step's impl/* branch.
disable-model-invocation: true
argument-hint: sNN   (the step being finished)
---

# Finish step $ARGUMENTS

Do these in order. Stop and report if a check fails for a reason outside the step; never weaken or skip a test to get a green run.

1. **Check.** The compose stack must be up (`docker compose -f infra/docker-compose.yml up -d --wait`).
   ```bash
   pnpm check
   ```
   Add what the step touched: UI → `pnpm --filter @splitune/web test:stories --webkit <changed story files>` (Chromium and WebKit), and `pnpm --filter @splitune/web build` then `pnpm --filter @splitune/web budget --enforce` (report bytes before and after); `stage_separation` or its config, pins or weights → `pnpm eval:regression`; plus every verification command in the step prompt. Known failures that are not yours: `docs/steps/00-shared-context.md`, "Known failures on `dev`".
2. **Progress log.** Append an entry at the end of `docs/progress-log.md`, headed `## <date> — $ARGUMENTS: <name> (<state>)`, with: what was built, deviations from the docs and why, the exact verification commands and their results, known gaps, what the next step needs to know. Keep to what a later agent cannot read from the code or the commit.
3. **Status.** Update the step's row in `docs/status.md`: state and open items only.
4. **Specs.** If the work changed a decision, update that spec in this change (its "Implementation notes") and say so in the summary.
5. **Commit** on the step's `impl/*` branch, never on `dev` and never in the main checkout on the Windows PC. Stage files by name. One Conventional Commit subject that says why, with no body and no trailers. Docs go in the same commit as the code they describe. If git ignores a new file under `docs/`, add it with `git add -f`.
6. **Do not** push, open a pull request or merge; the owner reviews the branch and merges it. After the merge, the owner (or you, when asked) deletes `docs/steps/$ARGUMENTS-*.md` and its row in `docs/steps/README.md`.
7. **Summary** for the owner: what changed, each command run with its result, anything not verified and why (a real device, a GPU, the owner's ears), and the open owner checks.
