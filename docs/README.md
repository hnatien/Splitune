# Splitune docs

Splitune is a web-first practice app for people learning an instrument: a song goes in, the learner's part comes out as stems, notation and practice tools. It runs in **personal mode** (`specs/25-personal-mode.md`); what is built and what is open: **[`status.md`](status.md)**.

## What's in here
| Folder / file | What it is | Read it when |
|---|---|---|
| [`status.md`](status.md) | Every step, its state, open owner checks | You want to know what exists |
| [`specs/`](specs/README.md) | The build specs `00`–`29` | You build or change something |
| [`steps/`](steps/README.md) | A prompt for each step that is next, a paragraph for each later one | You start a step |
| [`progress-log.md`](progress-log.md) | Decisions, pitfalls and open ends of finished work, oldest first | You touch an area it covers |
| `design/s47-guidelines.md` | The design checklist `specs/28` §7.1 scores screens against | You review or score a screen |
| `research/` | Only research that code, specs or an open step still cites | A citation sends you there |

**Removed docs** are in git history: `git log --diff-filter=D --oneline -- <path>`, then `git show <commit>^:<path>`. The full progress log up to 2026-12-22 is `git show 966c576:docs/progress-log.md`; entries before s49 are `git show f5d2fdc^:docs/progress-log-archive/2026-10.md` and `…/2026-11.md`; the redesign's report and mockups are `git show 5a0d2a2^:redesign/<path>`.

## Numbers and names
| You see | It means | Lives in |
|---|---|---|
| `06 §4`, `doc 26 §5`, "spec 07" | Spec number and section | `specs/06-ml-pipeline-service.md` §4 |
| `s18`, "step 18", branch `impl/18-…` | Implementation step | `steps/s18-…` while open; `status.md` |
| `D1`–`D13` | Product decisions | `research/product/recommendations-and-decisions.md` |
| `D1`–`D21` in a redesign step | Redesign decisions | `steps/00-shared-context.md`, "Redesign steps" |
| `P1`–`P7`, `P2g` | Prototypes and evaluations with gates | `specs/08`; results in `services/ml/eval/results/` |
| `V1`–`V13` | v1 features | `specs/21-v1-features.md` |

Spec numbers are stable: code cites them hundreds of times, so a spec or a numbered section is never renumbered. Paths in backticks starting with a repo folder (`docs/`, `apps/` …) are from the repo root; a bare file name is in the same folder; any other path is relative to `docs/`.

## Keeping docs tidy
- A spec changes in the same commit as the code that changes it.
- A step's prompt is written when it starts, as the next free `sNN-<name>.md` in `steps/` with a row in `steps/README.md`; both are deleted when the step is merged or dropped. Until then it is a paragraph there.
- Each finished piece of work appends its decisions, pitfalls and open ends to `progress-log.md` (no check results) and updates its row in `status.md` (open items only).
- Delete what goes stale instead of marking it as history: git keeps it. Track no screenshots or mockup renders; keep only an asset a spec or code cites (`specs/assets/<step>/`).
