# Implementation steps

One prompt per **open** step, each run by a fresh agent session in the repo root. Every prompt sends the agent to `00-shared-context.md` first, then to the specs it needs, and ends with acceptance criteria and the verification to run and report. What is done: `docs/status.md`. How the numbering works: `docs/README.md`.

The prompt of a finished step is deleted (its record is its row in `docs/status.md` and its progress-log entries; the prompt itself: `git log --diff-filter=D --name-only -- docs/steps`). s31a–s31c, s46 and s52–s57 never had a prompt file.

## How to run a step
Start a new session in the repo root and send:

```
Read docs/steps/sNN-<name>.md and carry out that step end to end.
```

The agent works on a new branch `impl/NN-<name>` from the latest `dev`. When it finishes, read its summary and its entry at the end of `docs/progress-log.md`, review the branch, merge it into `dev` yourself, and update `docs/status.md`.

## Open steps
| Step | Prompt | Needs | Not in parallel with |
|---|---|---|---|
| s07 | `s07-separation.md` — only the P1 listening ratings are left (owner) | — | — |
| s15a | `s15a-ui-polish-and-design-qa.md` — only the usability round and real devices are left (owner) | — | — |
| s16 | `s16-compat-a11y-hardening.md` — only real devices are left (owner) | — | — |
| s17 | `s17-deploy-railway-and-mac.md` — only the signed-in device smoke test and real sleep/wake are left (owner; **asks before spending**) | — | — |
| s18 | `s18-v1-practice-depth.md` — transpose/capo, fingerings, tuning presets, record-and-compare, metronome (the speed trainer shipped in s37, sections in s41a/s41b) | — | the redesign steps s41b–s43 (practice screen) |
| s19 | `s19-v1-piano-and-drums.md` — built 2026-12-17 (wait mode, piano level); kept for its acceptance list | — | — |
| s20 | `s20-v1-mic-offline-export-native.md` — P5, tuner, mic scoring, offline, export, lyrics, sideload | s18 recommended | — |
| s23 | `s23-vocal-accuracy.md` — vocal test set, f0 curve, calibrated notes, curve in the Melody view (**stops for the owner's OK on plan and time budget**) | — | — |
| s24 | `s24-piano-accuracy.md` — built; seven real recordings checked end to end 2026-12-17 | — | — |
| s25 | `s25-drums.md` — done (2026-12-17: end-to-end check, `v1.drums` on by default); kept for s30's reference | — | — |
| s28 | `s28-separation-evaluation.md` — built; listening ratings are left (owner) | — | — |
| s29 | `s29-separation-improvements.md` — built; the owner's listening session decides the vocals head and SW shift averaging | — | — |
| s30 | `s30-drum-kit-pieces.md` — kick/snare/toms/cymbals stems (DrumSep 5- vs 6-stem), piece channels on the mixer (designed in doc 27 first), lane focus (**stops for the owner's OK on plan, storage, external code and the production flag**) | — | steps changing the separation map |
| s41b | `s41b-section-chips.md` — section chips in the song map, loop a section, rename | — | other practice-screen steps |
| s42 | `s42-beat-pulse-sound-delay.md` — beat pulse V9 (≤ 3 changes/s), vibrate, tap-along sound delay (−150…+500 ms) | s41b | — |
| s43 | `s43-phone-tablet-pedal.md` — Stand view (tablet default), phone glance + Tools sheet, pedal wizard | s42 | — |
| s44 | `s44-notify-when-ready.md` — **deferred by the owner** — Web Push end to end (VAPID keys are an owner action; its migration number `0016` is taken, use the next free one) | — | another contracts/migration step |
| s45 | `s45-hardening-and-qa.md` — WCAG 2.2 gates, perf gate, full visual matrix after G4, docs; G5 human checks, then the final merge | s41b–s43 | — |

Redesign order: s41b → s42 → s43 → s45 (s44 deferred). These four prompts were written for "Night Rehearsal", which s46 and s47 replaced: follow docs 26–28 and the code, and read the "Redesign steps" section of `00-shared-context.md` (decisions D1–D21 still in force, gates G4/G5, PC setup, known failures).

## Rules for every step
- A new step gets the next free `sNN-<name>.md` (a letter suffix such as `s15a` slots one between existing steps) and a row here.
- Only one unmerged step at a time may change `packages/contracts/**`, generated contracts, `packages/db/src/schema/**` or migrations.
- Steps in parallel: one git worktree per agent (`00-shared-context.md`, "On the owner's Windows PC"); each agent commits its doc changes on its own branch.
- Edit `00-shared-context.md` once to change a rule for every step.
