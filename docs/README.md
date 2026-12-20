# Splitune docs

Splitune is a web-first practice app for people learning an instrument: a song goes in, the learner's part comes out as stems, notation and practice tools. It runs in **personal mode** (`specs/25-personal-mode.md`); what is built and what is open: **[`status.md`](status.md)**.

## What's in here
| Folder / file | What it is | Read it when |
|---|---|---|
| [`status.md`](status.md) | Every step, its state, open owner checks | You want to know what exists |
| [`specs/`](specs/README.md) | The build specs `00`–`29` | You build or change something |
| [`steps/`](steps/README.md) | One prompt per **open** step | You start a step |
| [`progress-log.md`](progress-log.md) | What each step built, decided and left open, from s49 on, newest at the bottom (search by heading, never read whole) | You need a step's details |
| `design/s47-guidelines.md` | The design checklist `specs/28` §7.1 scores screens against | You review or score a screen |
| `research/` | Only the research that code, specs or an open step still cites: decisions D1–D13 (`product/recommendations-and-decisions.md`), transcription and separation evidence, practice and notation patterns | A citation sends you there |

**Removed docs.** Finished step prompts, the progress log before s49, the 2026-10-20 research (market, users, UX, legal, ML surveys), superseded eval reports and the redesign mockups were deleted as outdated. A path a doc cites that no longer exists is in git history: `git log --diff-filter=D --oneline -- <path>`, then `git show <commit>^:<path>`.

## Numbers and names
| You see | It means | Lives in |
|---|---|---|
| `06 §4`, `doc 26 §5`, "spec 07" | Spec number and section | `specs/06-ml-pipeline-service.md` §4 |
| `s18`, "step 18", branch `impl/18-…` | Implementation step | `steps/s18-…` while open; `status.md` |
| A progress-log heading with no step number | Ad-hoc work | [`status.md`](status.md#ad-hoc-work) |
| `D1`–`D13` | Product decisions | `research/product/recommendations-and-decisions.md` |
| `D1`–`D21` in a redesign step | Redesign decisions | `steps/00-shared-context.md`, "Redesign steps" |
| `P1`–`P7`, `P2g` | Prototypes and evaluations with gates | `specs/08`; results in `services/ml/eval/results/` |
| `V1`–`V13` | v1 features | `specs/21-v1-features.md` |

Spec numbers are stable: code cites them hundreds of times, so a spec is never renumbered. Paths in backticks starting with a repo folder (`docs/`, `apps/` …) are from the repo root; a bare file name is in the same folder; any other path is relative to `docs/`.

## Keeping docs tidy
- A spec changes in the same commit as the code that changes it.
- A new step gets the next free `sNN-<name>.md` in `steps/` and a row in `steps/README.md`; both are deleted when the step is merged.
- Each finished piece of work appends an entry to `progress-log.md` and updates its row in `status.md` (open items only).
- Delete what goes stale instead of marking it as history: git keeps it. Track no screenshots or mockup renders; keep only an asset a spec or code cites (`specs/assets/<step>/`).
