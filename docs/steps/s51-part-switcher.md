# Step s51 — Switch parts on the practice screen, and open it only when the analysis has finished

Third step of `docs/specs/29-song-level-analysis.md` (owner's request of 2026-11-28). Read `docs/steps/00-shared-context.md` first; the UI rule that binds is `CLAUDE.md`'s (the black-and-white system of docs 26–28, both themes), not the Night Rehearsal wording in the shared context. s49 and s50 made the data; this step lets the learner use it.

| | |
|---|---|
| Branch | `impl/51-part-switcher` from the latest `dev` |
| Hard deps | s49 and s50 merged into `dev` |
| Owned | `apps/web/app/features/{practice,import,library,shell}/**`, `apps/web/app/ui/**` only for a component doc 26 lists or the owner approves, `apps/web/messages/en.json` (keys inside their area's group), `apps/web/e2e/**` (new spec files for the switcher and the waiting screen; existing specs only where the part question or a progressive state is removed), `packages/contracts/src/instruments.ts` only to remove `holdsForNotes` once nothing reads it, `docs/specs/{12,13,26,27}` |
| Not yours | contracts, DB, API, workers (a missing field is a Stop point, not a quiet addition) |
| Effort | high |

## Before you start
- `docs/specs/29-song-level-analysis.md` §6, §7, §9; `27-screens-flows-and-content.md` §3.5 (library), §3.7 (practice, Getting ready, the mixer) and its message catalogue; `26-design-system.md` (component inventory, confidence and state encoding); `28-ui-quality-and-design-review.md` §5; `12-practice-screen-and-notation.md` §7.
- Code: `practice/model/{data,mixer,screen,resume,music}.ts`, `practice/getting-ready.tsx`, `practice/status-bar.tsx`, `practice/status-controls.tsx`, `practice/mix-tab.tsx`, `practice/mini-mixer.tsx`, `shell/command-palette.tsx`, the keymap, `import/upload-manager.ts`, `library/song-tile.tsx`.

## Goal
A song shows only its progress until its analysis has finished, then opens complete. On it the learner moves between its parts while it plays: the notation, the tools and "Your part" in the mixer follow, and the position, speed, loop and clips stay.

## Deliverables
1. **Design first (Stop point 1).** Write doc 27's part-switcher section (place in the status bar on desktop, tablet and phone; states ready / chords only; the absent-parts line; the one-part case; the older-song case with "Find the other parts"; copy in the catalogue) and its waiting-screen section in place of the progressive Getting ready states (29 §6), and mock both from the real tokens and components. Post the mockups for the owner's choice before building.
2. **The switcher** (29 §6), built from `app/ui` components, with the state in words and a mark that isn't colour alone.
3. **Switching:** the current part in the practice model; per-part view and mix from `PlayerState.parts` with the older top-level fields as fallback; `songs.update` debounced; `part_switched` sent; the session's `instrument` set. No audio reload and no gap in playback (assert it in a test: the engine's stems aren't re-requested).
4. **Keyboard, pedal and palette:** "Next part".
5. **The waiting screen** (29 §6): while the latest analysis is queued or running, the route shows the title, the stages' progress, the worker-offline notice and the way back, and mounts no practice region (no transport, notation, chords, mixer, audio engine or source audio). One move to practice on `analysis.done`; `failed` and `cancelled` as today. Remove the part question, "Pick another", "What works now" and every stage-by-stage reveal, with the code, stories, messages and tests that only they used. Lite follows the same rule; a song with a finished analysis never shows the waiting screen (deliverable 7).
6. **Mixer:** channels for an absent part (29 §6).
7. **Older songs:** "Find the other parts" → `analyses.rerun`, the old analysis playing until the new one is ready.
8. **Add song and library:** no instrument question in Add song; the tile's part count; the filter.
9. **Stories** for every switcher state, the absent line, the one-part case and the older-song case in both themes; **e2e** per 29 §9.
10. **Docs:** 12, 13 and 27 updated; 26's inventory if a component was added.

## Acceptance criteria
- On the local stack, a band song analysed once switches guitar → bass → vocals → guitar during playback with no audible gap, the loop and speed kept, each part's notation and levels right, and each part's view and mix restored on return (shown with a screen recording or screenshots per part, both themes).
- No call to `analyses.create` or `rerun` happens on a switch (e2e asserts the network).
- A song with one present part shows no switcher; a Lite song shows none.
- Before `analysis.done` the song's route requests no stem, source audio or notes artefact and renders no practice region (e2e asserts the network and the DOM); after it the practice screen opens once, complete, without a reload.
- Every switcher action works by keyboard; axe passes in the stories; state is never colour alone.
- The practice route stays under the 320 KB budget: report before and after bytes built the same way.
- `pnpm lint`, `pnpm typecheck`, `pnpm --filter @splitune/web test`, `test:stories` (Chromium and WebKit) and `e2e` pass; report what could not run on this machine.

## Stop points
1. The design (always).
2. A field the web needs that the API doesn't give.
3. A new `app/ui` component or token.
4. The budget would be exceeded.
5. Real-device behaviour that can't be checked here (list it for the owner; don't claim it).

## Git
Subject-only Conventional Commits; stage exact paths; don't push, merge or open a PR unless the owner asks. Append the progress-log entry and update the s51 row in `docs/status.md`. **Owner actions to list:** the design choice; device checks (iPad, phone, both themes, the pedal); the visual-regression baselines.
