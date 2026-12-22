---
name: finish-step
description: Close out a Splitune implementation step - run the full check, write the progress-log entry, update docs/status.md and commit on the step's impl/* branch.
disable-model-invocation: true
argument-hint: sNN   (the step being finished)
---

# Finish step $ARGUMENTS

Stop and report if a check fails for a reason outside the step.

1. **Check.** With the compose stack up, run `pnpm check` and every verification command in the step prompt. Add what the step touched:
   - UI: `pnpm --filter @splitune/web test:stories` and the visual rows it changed (`e2e:visual -g "<name>"`), then `pnpm --filter @splitune/web build` and `pnpm --filter @splitune/web budget --enforce` (report bytes before and after).
   - `stage_separation`, its config, pins or weights: `pnpm eval:regression`.
2. **Progress log.** Append to `docs/progress-log.md`, headed `## <date> — $ARGUMENTS: <name> (<state>)`: decisions and why, deviations from the docs, pitfalls, open ends. Leave out what the code, the specs or the commit already show, and check results: those go in the summary (step 5).
3. **Status and specs.** Update the step's row in `docs/status.md` (state and open items only). If a decision changed, update its spec ("Implementation notes").
4. **Commit** code and docs together on the step's `impl/*` branch. If git ignores a new file under `docs/`, use `git add -f`. Do not push, open a pull request or merge.
5. **Summary** for the owner: what changed, each command with its result, what was not verified and why, and the open owner checks.

After the owner merges, and when asked, delete `docs/steps/$ARGUMENTS-*.md` and its row in `docs/steps/README.md`.
