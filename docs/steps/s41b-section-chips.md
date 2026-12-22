# Step s41b — Section chips in the song map

Read `docs/steps/00-shared-context.md` first, including "Redesign steps" (decisions, gates, shared checks and stop points).

| | |
|---|---|
| Branch | `impl/s41b-section-chips` from the latest `dev` |
| Gates | G4 (batched with the practice steps) |
| Owned | In `apps/web/app/features/practice/`: `practice-timeline.tsx` (the song map), `model/data.ts`, `banners.tsx`, `loop-dialog.tsx` (the section in its head), new section files; `apps/web/app/lib/stages.ts` and `reasons.ts` for the fixes below; the practice actions in the command palette; section keys in `en.json` `practice.*` |
| Ask the owner first | `apps/web/app/ui/waveform-timeline.tsx` and its stories |

## Before you start
- `docs/specs/21-v1-features.md` **V3**; `docs/specs/12-practice-screen-and-notation.md` §5 (loops), §8 (keys); `docs/specs/05-analysis-schema.md` (sections, `set_section`).
- `docs/specs/27-screens-flows-and-content.md` §3.7.1 (song map: chips over the overview, a tap loops that section, the looped chip carries a 2 px ink line, absent when there are no sections), §3.7.4 (Loop dialog), §3.12 ("Loop the next {section}"), §5.2.
- `docs/specs/26-design-system.md` §8 (`--target-min` 24 for chips on fine pointers only), `docs/specs/28-ui-quality-and-design-review.md` §3, §5.

## What exists
- Analyses produce `sections.json` with boundaries on downbeats: allin1 on CUDA workers, otherwise finalize's fallback. Fallback segments have `label: "unknown"` and ids `part-<letter><n>` (`part-a1`, `part-b1`, `part-a2`…). No chords or a single part gives no artefact. Fixture: `packages/contracts/fixtures/sections.json`.
- `ArtefactKind` includes `sections`, but `model/data.ts` doesn't load it. music-core's `corrections/apply.ts` applies `set_section` by id; `en.json` has `history.set_section` "Renamed a section".
- The song map draws no chips.
- **Faults to fix here:** a failed `sections` job (every Full analysis on the Mac: `cuda_required`, fallback `sections_novelty`) shows the practice banner "We couldn't analyse this song" on an analysis that finished `done`, because `reasons.ts` has no copy for it; `remainingSeconds()` in `stages.ts` gives no time left while `sections` has no successful timing; `stages.ts` labels `sections` with the generic "other" text.

## Goal
When a song has sections, the song map shows chips sized by bar count; a tap loops exactly that section, labels can be renamed, and every section is reachable by keyboard and from ⌘K. A song without sections shows none.

## Deliverables
1. **Data:** load `sections` with the other artefacts, apply `set_section` through `applyCorrections`, map labels to names ("Verse 1", "Chorus"; repeated labels numbered in order; "Part A" for an unknown segment whose id matches `/^part-([a-z]+)(\d+)$/`); handle a missing and a stale artefact.
2. **Chip row:** width by bar count, min 24 × 24 with 2 px gaps on fine pointers, 48 on coarse; long names truncate, with the full name in the accessible name and a tooltip; the playing section and the looped one marked per 27 §3.7.1, never by colour alone; a roving-tabindex row (Tab in, arrows move, Enter loops).
3. **Loop presets:** a chip tap or Enter sets the loop to the section's bars (pickup-aware); the Loop dialog's head names the section; ⌘K "Loop the next {section}"; PedalHud names the section and its bars.
4. **Rename:** from the chip's menu: an inline field, optimistic `set_section` with Undo and the offline queue, history "Renamed a section". Load it lazily.
5. **The three faults above.**
6. **Stories:** no sections, named labels, fallback "Part A/B/C", 20+ sections, long names, playing and looped section, renaming, coarse pointer, increased contrast; `play` probes for the 24 / 48 boxes and the keyboard order.

Out of scope: the sections stage itself, a section-aware ladder or progress.

## Acceptance criteria
- Unit tests: label mapping and numbering, correction application, loop from a section (pickup-aware), no artefact; the banner and the time left with a failed `sections` stage.
- Targets as in 2, with no overlap (28 §3; the only exception to 44).
- Every section reachable by Tab and arrows and by ⌘K (e2e or story `play`).
- The perf recording shows no song-map long animation frame against the baseline.

## Also stop when
`set_section` can't target the sections the user sees without a contract change, or a file in contracts or `music-core` has to change.
