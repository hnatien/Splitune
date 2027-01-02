---
title: Music algorithms (music-core package)
---

# Music algorithms: `packages/music-core`

The in-house algorithms between raw model output and what the learner sees. They are not in the Python pipeline: they re-run instantly in the browser when the learner changes capo, tuning, level or fingering, or fixes the beat grid. The same code runs in two places, so a change there changes both: a Web Worker in the browser, which writes every score, and the node-worker's finalize step (swing bars, fallback sections, confidence bands).

- Pure functions over the contracts in `05-analysis-schema.md`: no I/O, no DOM, deterministic. The only runtime dependency is `@splitune/contracts`.
- Order in `buildTab` (`src/build-tab.ts`): corrections on beats and chords → note corrections (user edits win) → quantize → level → fret DP → same-string duration clipping → alphaTex.
- Performance budget: full re-quantize + re-fret of a 4-minute guitar part ≤150 ms in a Worker. CI does not check it: run `pnpm --filter @splitune/music-core bench` by hand.
- Golden files (`packages/music-core/golden/*.json`) are regenerated only by `pnpm --filter @splitune/music-core golden:update`.
- CLI, used by the chords stage and the eval harness: `node src/cli.ts <fret|quantize|quantize-drums|build-tab|build-piano|build-melody|build-drums|key|sections>`. Invalid input exits 2 with an error object on stderr.

## 1. Beat grid
- Labels are always re-derived from `is_downbeat`, not from `meter` alone, because the meter can change. A pickup of a full bar or more gets inferred downbeats, so `bar_index` stays ≥ −1.
- `tempo_octave` keeps downbeats and the meter's beat count per bar, phase-locked to the first downbeat. `nudge_beat` moves one beat; neighbours are unchanged.
- `timeToTick(t)` interpolates inside the beat interval and extrapolates outside the grid with the nearest one. Notes earlier than beat 1 of bar −1 are clamped there and flagged by their residual.

## 2. Quantization (all instruments)
1. Compute the fractional tick with `timeToTick`.
2. Grid: 1/16 in a straight bar, 1/8 triplets in a swung one (recorded in `Tab.swing_bars`). Snap the onset to the nearest grid point; `quantize_residual_ms` is defined in `05`.
3. **Swing is the song's** (`songSwingBars`), so guitar and drums never disagree: the onsets of every part vote together, each beat once per position.
   - 1/3 and 2/3 of a beat vote for triplets, 1/4 and 1/2 against. 3/4 abstains: it lies between 2/3 and 1/2 swing. Vocals never vote: sung onsets are smeared.
   - A bar with ≥2 votes leans one way at ≥60%; the song swings when ≥60% of the leaning bars do. A bar differs from its song only on clear evidence: ≥4 contrary votes at ≥80%.
   - Finalize stores the result as `summary.swing_bars` and every part is written with it. Without it (older analyses) a part votes alone.
   - A beat fix moves the bars with it; a changed beat count (`tempo_octave`) makes the part vote again.
4. **Off the grid:** an onset more than 0.48 of a grid step from its place (60 ms at 120 BPM in sixteenths, less at a faster tempo) is flagged with a dotted underline (`26` §5). Dashed outlines are for medium and low confidence.
5. **Chords and strums:** onsets within 30 ms collapse to one chord event, anchored on the group's first onset.
   - At the played levels, onsets that share a tick but are more than 45 ms apart (`spreadOnsets`) are not one chord: the largest group keeps the tick, an earlier one becomes a grace note (`TabEvent.grace`), a later one takes the 32nd after it. In a swung bar, which has no 32nds, it stays.
   - A strum, whose strings follow each other inside 45 ms, stays whole.
6. Duration: snap the offset the same way, minimum one grid step. For guitar and bass, clip to the next onset on the same string after fret assignment. A note that snaps forward across a bar line takes the grid step of the bar it lands in.
7. Drums: same grid. Two hits of one class within 25 ms are a flam (one hit, `flam`, `mergedIds`).

- Whatever a level generates or moves lands on the grid of the bar it is in, and the exporter rounds a length to the nearest one it can write, so no input makes a score fail.
- **6/8 is not detected:** a 6/8 song is written as swung 4/4 or 2/4. The share of 1/3 against 2/3 onsets does not tell it from a shuffle (Groove MIDI: a blues shuffle has 262 against 312, a rock groove 287 against 290).
- Quantizing is idempotent for beat intervals ≥ ~0.12 s (property-tested).
- Do not add denser grids (1/32, 1/16 triplets): measured, they only snap everything closer and carry no information.

## 3. Bass octaves
The bass keeps the octave it was transcribed in. Do not add an octave-correction pass: the one written for Basic Pitch, which locks onto the second harmonic, put 1 wrong octave right and 59 right ones wrong on the CRNN's notes (P2b, 82 items).

## 4. Key estimation
- Krumhansl-Kessler profiles against a duration-weighted histogram of the chords (and notes, when given). `confidence` is the margin between the two best keys; the UI says "likely" when it is small.
- Exact key: 0.77 on the annotated chords of 224 songs (Isophonics), 0.88 on BTC's chords of 179 GuitarSet recordings.
- Not kept: adding the share of the tonic chord, the first chord and the last chord gained 3 points on the songs and lost 2-4 on GuitarSet.

## 5. Fret-assignment DP (guitar and bass)
Config and weights: `src/fret/config.ts` (`FretConfig`; `capo` 0-12, `maxFret` 20, `maxSpan` 4 for `easiest` and bass, 5 for `as_played`).
- The DP state is (string assignment, hand position): the fingers cover four frets with one stretch to a fifth, open strings fit every position, and movement inside a box is free (`src/fret/dp.ts`).
- `easiest` carries the beginner bias (open position, open strings, shape prior) and is the default (D3). With the string cue the two modes nearly agree on held-out Tab F1, so the bias costs little. Against real players' tabs `as_played` agrees more, so the learner can switch (§6.1).
- The string cue weight is 2 for guitar in both modes (P2g: 0.25 → 2 rises, 2 → 4 is flat) and 0 for bass, which has no string probabilities.
- **Bass:** a fifth on the next higher string in fourths tuning is **two** frets up; the `rootFifth` prior matches it, and the octave two strings up. Bass weights are untuned, and bass uses the guitar's stretch penalty.
- **Shapes** (`shapesFor`) follow the capo and any uniform shift of standard. A drop tuning keeps the shapes that leave string 6 out; other tunings have none.
- **Unplayable:** a pitch out of the tuning's range moves by octaves into range with an "8va"/"8vb" marker. A note that fits no string and fret within the span gets a "!" marker and no position. An infeasible chord drops notes (bass and melody kept first); more notes than strings keep the extremes first. Never drop silently, never mark it with a dashed outline.
- Capo changes re-run the DP only, not the quantizer.
- **Validation** (P3, `services/ml/eval/results/p3/2026-10-20.md`): span compliance 100%; GuitarSet agreement 0.789 `as_played`, 0.596 `easiest`, lowest-fret baseline 0.454. **The ≥0.90 agreement gate is not met.**
- Measured and not shipped:
  - A key-based hand-position prior: 0.53 agreement.
  - A learned fret assigner in place of the DP: it loses the playability limits, `alt_fingerings`, both modes and `unplayable`, which Guitab's posteriors as one DP term keep.
  - A string classifier fused with Guitab: gains on IDMT, loses on Guitar-TECHS.
  - Leakage removal, fragment merging and onset snapping on Guitab's notes: −0.04 to +0.001 onset F1.
  - Strum handling.
  - A second guitar part: even a perfect split gains at most +0.07 Tab F1 `as_played`, and −0.04 `easiest`.

## 6. Level simplification (M11; V13)
Rules are deterministic and stated in the UI ("Simplified: extensions removed, one note per beat").

| Instrument | Level | Rule |
|---|---|---|
| Guitar | `chords_only` | no events; chord strip + diagrams (easiest shape for the effective key and capo) + strum marks on beats |
| Guitar | `simplified` | chords → triads (`simplifyToTriad`); keep notes with confidence ≥ medium that start on a beat (≤ 1 onset per beat) |
| Bass | `roots` | the chord's root (or slash bass) on each downbeat, in the register of the bass notes played there; a chord without a downbeat gets one note at its first beat |
| Piano | `simplified` | right hand: the melody on the beats, as quarter and half notes. Left hand: block triads around C3, or the lowest note nearest each beat when the song has no chords |
| Vocals | `chords_only` | no notes; the chords and the measured voice stay |
| Vocals | `simplified` | a note shorter than 1/4 beat joins the neighbour it touches; then touching notes of one pitch merge |
| Drums | `core_groove`, `simplified` | below |
| All | `as_transcribed` (bass: `full`) | effective notes unchanged |

- **Piano melody:** the note nearest each beat, the highest of those equally near.
- **Drums `core_groove`:** kick, snare and the time line (hi-hat or ride), without toms or crashes. A fill bar is replaced by the song's main pattern and marked `generated` and `approximate`. A fill of a beat or less stays as played. A pattern that differs but repeats for two or more bars in a row is that section's own groove, not a fill.
- **Drums `simplified`** thins the hi-hat to eighths; in a swing bar, to the beat and the third triplet.

### 6.1 Tuning and fingering
- **Tuning** is the learner's choice, from `TUNINGS` (`src/fret/config.ts`). It re-frets the tab, the fretboard and the chord shapes, and is kept per part (`PlayerState.parts[].tuning_midi`).
- **Fingering** switches the DP between `easiest` (default) and `as_played` ("Like the recording"; `parts[].fingering`).
- **The recording's own tuning** (`notes.tuning.suggested`) is only a **suggestion**. It shows while the learner has not chosen, and only when at least 1% of the solid notes lie below the standard tuning's lowest string.
  - `buildTab` never applies it by itself, because a wrong tuning spoils every fret (a song in standard tuning was written in Drop C with confidence 0.91, from bass notes in the guitar stem).
  - Detection is weak: excerpts rarely sound the lowest string, and Guitab, trained on standard tuning, stops at E2. Most down-tuned stems go undetected; it never fired on standard-tuned stems in the measured sets.
  - Choosing right matters: with the true tuning, Tab F1 on stems played 100–200 cents lower is 0.60–0.62 instead of 0 (`services/ml/eval/results/p2g/2026-11-06-step27.md`).
  - Do not re-add a second Guitab pass on a pitch-shifted stem to detect it: it cost 10 s per song and found none of 7 tuned-down stems (`services/ml/config/notes.personal.yaml`).
- **The recording's pitch:** a recording can sit up to half a semitone off A440. `stage_separation.pitch.recording_offset` measures it on the part's stem (strength ≥ 0.3), else on the mixture (≥ 0.2; vocals always there). Every pitched part and the chords are read at the recording's own pitch: guitar from 5 cents off, the others from 15 (`retune_min_cents`). Uncorrected, 35 cents flat costs a lot (onset F1: piano 0.825 → 0.603, bass 0.778 → 0.705, vocals with pitch 0.693 → 0.573); corrected, each scores as in tune.
- **Bass in the guitar stem:** a guitar note is left out when the bass stem is at least 12 dB louder than the guitar stem at its fundamental and octave (`stage_notes.bleed`, `bass_bleed_db`; only notes under middle C, and never bent ones). On P2g's hard-band stems about 2 in 100 such notes were right; precision +0.003 to +0.011, recall unchanged.
- **Bends:** `buildTab` carries the note's largest bend (50–400 cents) into `TabEvent.bend_cents`; alphaTex writes a bend mark.

## 7. Transposition and capo (V2)
Only the capo is built: shapes are the sounding chord moved down by the capo (`transposeChord`), and frets are never below it. A playback key (transposing the audio, the labels and the notes) and a capo suggestion belong to V2 (`21`) and are not built.

## 8. Exporters
- **alphaTex** (the render path, for alphaTab 1.8; the tests run its importer on every output with zero diagnostics). Syntax traps:
  - `\tempo` and `\ts` are bar-level tags. Multi-argument metadata needs parentheses (`\ts (4 4)`). No `.` section separators.
  - Frets are written **relative to the capo**, because alphaTab adds `\capo` to the tuning. String 1 is the highest.
  - Swing bars use only whole beats and triplet eighths, so triplet groups are complete.
  - It has no custom note property, so `buildTab` returns `noteMap` (rendered note → `note_id`), which the renderer uses for confidence ink (`12`, `26` §5). It is not stored; the client recomputes it.
- **Drum staff:** every GM key is written by the alphaTab articulation whose MIDI output is that key (GM 40 sounds as 38, GM 59 as 51). Hands are stems-up voice 0; feet are stems-down voice 1. Flams, and a tab's grace notes, are before-beat grace notes.
- **MusicXML** is not built (V11, step 20). Plan: `<technical><string/><fret/></technical>` for tab, `<harmony>` for chords, percussion via `<unpitched>` and `<midi-unpitched>`; always from the effective (corrected) view.
- No score is stored: the browser writes it from the notes, the beats and the learner's edits, level, capo, tuning and fingering.
- **Let ring** is not written: notes that ring a beat past the next onset on another string are 0-17% of a part, but scattered (median run of one note), so the marks would be single words over a third of the bars.

## 9. Testing
- Golden files for every CLI command.
- Property tests (fast-check): quantize is idempotent; every fretted note sounds the input pitch; no candidate exceeds `maxSpan`; `applyCorrections` with no ops is identity; every level of a mixed swung and straight song exports.

## Sections fallback (`sections/novelty.ts`)
- Finalize uses it for every analysis, because the `sections` stage is not planned (`06` §4); the CLI has it as `sections`.
- It cuts the song on downbeats from five chord cues; its costs are tuned on POP909's structure labels (`services/ml/eval/sections.py`).
- Output: `label: unknown` segments with ids `part-<letters><n>` ("Part A/B/C"); repeated parts reuse a letter. With no chords or only one part there are no sections.

## Open questions
- Swing detection quality is unmeasured against labels. Known miss: a reggae excerpt whose guitar and bass play straight off-beats outvotes its swung drums.
- The default fingering mode (`easiest`) is a user-research question.
