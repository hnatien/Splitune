# Implementation steps

One prompt per step that is **next**, each run by a fresh agent session in the repo root. A later step is a paragraph under "Later steps"; its prompt is written when it starts, against the code as it is then. Every prompt sends the agent to `00-shared-context.md` first, then to the specs it needs, and ends with acceptance criteria and the verification to report. What is done: `docs/status.md`.

A finished or dropped step's prompt is deleted; so is the prompt of a step whose only open items are the owner's (those are in `docs/status.md`, "Waiting on the owner"). Deleted prompts: `git log --diff-filter=D --name-only -- docs/steps`.

## How to run a step
Start a new session in the repo root and send:

```
Read docs/steps/sNN-<name>.md and carry out that step end to end.
```

The agent works on a new branch `impl/NN-<name>` from the latest `dev`. When it finishes, read its summary and its entry at the end of `docs/progress-log.md`, review the branch, merge it into `dev` yourself, and update `docs/status.md`.

## Open steps
| Step | Prompt | Needs | Not in parallel with |
|---|---|---|---|
| s18 | `s18-v1-practice-depth.md` — transpose and capo suggestions, alternative fingerings, tuning presets, record-and-compare | — | s41b–s43 (practice screen) |
| s20 | `s20-v1-mic-offline-export-native.md` — mic check (P5), tuner, mic scoring, offline, export, lyrics, sideload | s18 recommended | — |
| s41b | `s41b-section-chips.md` — section chips in the song map, loop a section, rename | — | other practice-screen steps |
| s42 | `s42-beat-pulse-sound-delay.md` — beat pulse (≤ 3 changes a second), vibrate, tap-along sound delay (−150…+500 ms) | s41b | — |
| s43 | `s43-phone-tablet-pedal.md` — phone fit rule, pedal setup wizard, Stand view (**asks the owner about scope first**) | s42 | — |

Redesign order: s41b → s42 → s43 → s45. Their shared decisions, gates and stop points are in `00-shared-context.md`, "Redesign steps".

## Later steps
**s44 — Notify when ready (deferred: start only when the owner asks).** Web Push end to end: on a song that is analysing, "Notify me when it's ready" asks for permission in that click and nowhere else, and the learner gets one neutral notification ("{title} is ready to practise.") that opens the song. Nothing of it exists yet. It needs a subscription contract, a user-scoped table with RLS (deleted with the account; doc 15 decides on the export), API routes, a sender in the node worker for `done` and `partial`, and `push` / `notificationclick` handlers in `sw.ts`. The button is hidden where Web Push is missing (iOS needs the installed PWA). No other notification, ever (27 §5.5). VAPID keys are the owner's to generate; keys and subscription endpoints are never committed or logged. It changes contracts and migrations, so it runs beside no other step that does. Specs: 27 §2 and §3.7.3, 10 §6, 17, 24. The owner checks it on an iPad PWA and desktop Chrome and Firefox (G5).

**s45 — Hardening and QA (last, alone, after s41b, s42 and s43).** Show every criterion of 28 §8, by a test or in the owner's queue with exact steps. Also: axe's `runOnly` tags in Storybook, the open rows of 28 §3 and §4, keyboard-only journeys, the raw-value lint widened to all of `apps/web/app`, the leftover `data-score` score surface removed (the analytics field `score_surface` stays), unused message keys retired, claims checked against what shipped (27 §3.1), and docs 12, 21, 26, 27 and 28 matched to the build. The full visual baselines are regenerated only after G4, each difference listed. A failing criterion whose fix belongs to a feature goes to the owner. Two questions no step answers go to the owner too: which stages' confidence is calibrated (26 §5), and whether learners trust the Fix page's suggestions.

## Rules for every step
- A new step gets the next free `sNN-<name>.md` (a letter suffix such as `s15a` slots one between existing steps) and a row here.
- Only one unmerged step at a time may change `packages/contracts/**`, generated contracts, `packages/db/src/schema/**` or migrations.
- Each step commits its doc changes on its own branch.
- Edit `00-shared-context.md` once to change a rule for every step.
