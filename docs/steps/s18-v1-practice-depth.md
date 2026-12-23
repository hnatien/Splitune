# Step 18 — v1 practice depth: transpose and capo, fingerings, tuning presets, record-and-compare

## Before you start
Read `docs/steps/00-shared-context.md`, then:
- `docs/specs/21-v1-features.md` V2, V8, V12
- `docs/specs/07-music-algorithms.md` §5–§7 (alternative fingerings, levels, transpose, capo suggestion)
- `docs/specs/11-audio-engine.md` (transpose, loop events), `docs/specs/12-practice-screen-and-notation.md`
- `docs/specs/23-plans-free-and-paid.md` §3 (all of these are Free features)
- `docs/specs/26-design-system.md`, `docs/specs/27-screens-flows-and-content.md` §5, `docs/specs/28-ui-quality-and-design-review.md` §5: compose from the kit, add stories for new states, use catalogue copy (add keys), pass the checklist

Branch `impl/18-practice-depth` from the latest `dev`. Ship each feature behind a flag (`feature_flags`). Groundwork to build on: the capo, tuning and fingering controls (`level-toggle.tsx`, `tab-options.tsx`; tuning presets and the fingering switch are done, `21` V12), `alt_fingerings` in the tab, and the same note elsewhere on the neck under "Something else" on the Fix page. Where the new controls sit on Practice is not designed yet: propose it to the owner first. Not part of this step: the speed trainer (shipped), sections (s41b), the beat pulse and vibration (s42).

## Goal
Add the v1 practice features that need no new ML: transpose with capo suggestions, and record-and-compare.

## Deliverables
1. **Transpose + capo (V2):** playback-key control (engine transpose, warning beyond ±3 semitones on vocal stems), shapes-key/capo control, "sounds like original key" confirmation, capo suggestion from `music-core`.
2. **Fingerings and tuning (V12):** a global easiest / as-played switch, tuning presets (standard, half-step down, drop D, full-step down; bass 4/5-string), capo input, all recomputed in the Worker.
3. **Record-and-compare (V8):** a MediaRecorder take during a loop pass, aligned by measured output latency, A/B or L/R playback against the reference stem; takes stay on the device by default.

## Acceptance criteria
- E2E per feature on 3 engines; transpose keeps displayed chords and tab consistent with the audio (a known song fixture) for the guitar, bass and piano views.
- Practice route budget passes, bytes before and after reported; new controls load on demand where they can.
- Flags default off, then on after verification; each feature names its success metric (doc 16).

## Verification to run and report
The relevant unit, story, e2e and audio tests, the budget check, and device notes for record-and-compare latency (the owner doesn't play: play a reference take through a speaker into the mic to measure alignment).
