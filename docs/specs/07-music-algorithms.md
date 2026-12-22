---
title: Music algorithms (music-core package)
---

# Music algorithms: `packages/music-core`

The in-house algorithms between raw model output and what the learner sees. They are not in the Python pipeline: they re-run instantly in the browser when the learner changes capo, tuning, level or fingering mode, or fixes the beat grid. One TypeScript implementation runs in a Web Worker on the client and in Node in the node-worker's finalize step; a change there changes both.

- Pure functions over the contracts in `05-analysis-schema.md`: no I/O, no DOM, deterministic; property-based and golden tests.
- Entry point `buildTab(notes, beats, corrections, options)` (`src/build-tab.ts`). Order: corrections on beats/chords → bass octave correction on model notes → note corrections (user edits win) → playback transposition → quantize → level → fret DP → same-string duration clipping → alphaTex. Piano, drums and melody have `buildPianoScore`, `buildDrumScore`, `buildMelody` counterparts (`src/piano`, `src/drums`, `src/melody`).
- Performance budget: full re-quantize + re-fret of a 4-minute guitar part ≤150 ms in a Worker (`test/build-tab.bench.ts`, run by hand with `pnpm --filter @splitune/music-core bench`; CI does not run it).
- Golden files `packages/music-core/golden/*.json` (`{command, input, expected}`, language-neutral) are regenerated only by `pnpm --filter @splitune/music-core golden:update`. CLI: `node src/cli.ts <fret|quantize|build-tab|build-drums|key|sections>`; invalid input exits 2 with an ErrorEnvelope-shaped object on stderr.
- Runtime dependency is `@splitune/contracts` only.

The module map is the `src/` tree. Rules that are not visible in the code follow.

## 1. Beat grid
- Labels are always re-derived from `is_downbeat`, not from `meter` alone (meter changes happen); a pickup of a full bar or more gets inferred downbeats so `bar_index` stays ≥ −1.
- Corrections: `tempo_octave` doubling inserts a beat at the midpoint of every interval, halving drops every second beat and keeps downbeats; it keeps the meter's beat count per bar, phase-locked to the first downbeat. `shift_downbeat(k)` rotates `beat_in_bar` by `k`. `nudge_beat` moves one beat; neighbours unchanged.
- `timeToTick(t)`: binary search for the beat interval, linear interpolation inside it, PPQ 960; before the first beat and after the last, extrapolate with the nearest interval. Notes earlier than beat 1 of bar −1 are clamped there and flagged by their residual.
- Loop snapping (`snapToBar`) supports pickups: a phrase starting on an anacrusis snaps A to the pickup beat.

## 2. Quantization (all instruments)
1. Fractional tick via `timeToTick`.
2. Grid: 1/16 straight. A bar is swung (triplet-1/8 grid, recorded in `Tab.swing_bars`) when ≥60% of its off-beat 1/8 onsets fall nearer 2/3 than 1/2 of the beat. Only onsets nearest the 1/2 or 2/3 positions vote (1/4 and 3/4 do not), so straight sixteenths never read as swing.
3. Snap the onset to the nearest grid point; `quantize_residual_ms` = original − snapped, signed (positive = late). |Residual| > 60 ms is flagged (dotted underline, `26` §5; dashed outlines are for medium/low confidence).
4. Duration: snap the offset the same way, minimum one grid step; for guitar/bass clip to the next onset on the same string after fret assignment. A note that snaps forward across a bar line takes the grid step of the bar it lands in.
5. Onsets within 30 ms collapse to one chord event, anchored on the group's first onset (strums spread over 10-40 ms).
6. Drums: same grid; two hits of one class within 25 ms are a flam (one hit, `flam`, `mergedIds`).

Idempotent for beat intervals ≥ ~0.12 s (property-tested). Denser grids (1/32, 1/16 triplets) were measured and rejected: they only snap everything closer and carry no information.

## 3. Bass octave correction
Bass trackers lock onto the second harmonic. Viterbi over each note's candidates `{p−12, p, p+12}` within the instrument range (4-string E1-G4; 5-string B0):
- The chord-root term is constant across octave candidates (same pitch class), so it is a register prior: no cost within one octave above the chord root placed in E1-D#2, `w1`/12 per semitone outside it (only when the chord segment's confidence is ≥ medium).
- Smoothness: `w2·|candidate − previous|/12`.
- Spectral: `low_band_energy` `e` (`05`) penalises `p` by `e` and `p−12` by `1 − e`.
- Flip-flopping is prevented by a per-change cost (`change = 0.75`), not a margin.
Weights `w1=1, w2=0.5, w3=1` are untuned.

## 4. Key estimation
Duration-weighted chord-root and quality histogram (plus the note pitch-class histogram when available) correlated with Krumhansl-Kessler major/minor profiles over 24 keys. `confidence` = softmax(correlation / 0.05) margin between the two best keys; the UI says "likely" when the margin is small. Unbenchmarked.

## 5. Fret-assignment DP (guitar and bass)
Config and weights: `src/fret/config.ts` (`FretConfig`: `tuningMidi` high to low, `capo` 0-12 as user input, `maxFret` 20, `maxSpan` 4 for `easiest` and bass, 5 for `as_played`, `mode`, `handPositionPrior`).
- A step is a quantized event (note or chord); a **candidate** assigns each note to a distinct string with a playable fret (`capo ≤ fret ≤ maxFret`). Keep the K=24 cheapest per step.
- State is (candidate, hand position p): the index finger at p, fingers cover p…p+3, one stretch to p+4 (`stretch` weight). Open strings fit every position, so the hand survives open notes and movement inside a box is free. Shift cost `handShift × |Δp| / (1 + Δt / handShiftTimeS)`. Backtrack for the optimum; the 2nd and 3rd best distinct per-note fingerings are `alt_fingerings`.
- Cost terms: fret height, open-string bonus, span (never generated above `maxSpan`), hand shift, string skip, chord-shape prior, same-string legato, `stretch`, `ringing` (re-using a string whose previous note still sounds), `handPrior`, and `stringCue × Σ −ln max(p(string), MIN_STRING_PROB)` from `Note.string_probs`.
- `easiest` carries the beginner bias (open position, open strings, shape prior) and is the default (D3). With the string cue the two modes nearly agree on held-out Tab F1, so the bias costs little.
- The string cue weight is 2 for guitar in both modes (measured on P2g: 0.25 → 2 rises, 2 → 4 is flat) and 0 for bass (no string probabilities).
- **Bass:** 4/5-string presets, `maxSpan` 4, stronger hand-shift weight, `rootFifth` prior. A fifth on the next higher string in fourths tuning is **two** frets up; the prior matches interval 7 on the adjacent higher string (and the octave two strings up). Bass weights are untuned and bass uses the guitar's stretch penalty.
- **Shape prior:** a standard-tuning library (open shapes; E- and A-shape barres for maj/min/7/min7/maj7/sus) applies to tunings that are a uniform shift of standard; drop and open tunings get none.
- **Unplayable:** a pitch out of the tuning's range moves by octaves into range with an "8va"/"8vb" marker; a note that fits no string/fret within the span has no string/fret and a "!" marker. An infeasible chord drops notes (bass and melody kept first); more notes than strings keep the extremes first. Never silent, never a dashed outline.
- Capo changes re-run the DP only, not the quantizer.
- Validation (P3, `services/ml/eval/results/p3/`): span compliance 100%; GuitarSet agreement 0.789 `as_played`, 0.596 `easiest`, lowest-fret baseline 0.454. **The ≥0.90 agreement gate is not met.** A key-based hand-position prior was tried and rejected (0.53).
- Measured and not shipped: a learned fret assigner in place of the DP (Guitab's posteriors as one DP term keep the playability limits, `alt_fingerings`, both modes and `unplayable`); a string classifier fused with Guitab (gains on IDMT, loses on Guitar-TECHS); leakage removal, fragment merging and onset snapping on Guitab's notes (−0.04 to +0.001 onset F1); strum handling; a second guitar part (oracle split bounds the gain at +0.07 `as_played`, −0.04 `easiest`).

## 6. Level simplification (M11; V13)
| Instrument | Level | Rule |
|---|---|---|
| Guitar | `chords_only` | no events; chord strip + diagrams (easiest shape for the effective key/capo) + strum marks on beats |
| Guitar | `simplified` | chords → triads (`chordtools.simplify`); keep notes with confidence ≥ medium that start on a beat (≤ 1 onset per beat) |
| Guitar | `as_transcribed` | effective notes unchanged |
| Bass | `roots` | one root per chord segment on each downbeat, in the octave-corrected register, slash basses followed |
| Bass | `full` | effective notes unchanged |
| Piano | chord levels (V13) | `level/piano.ts` |
| Drums | `as_transcribed`, `core_groove`, `simplified` | `level/drums.ts` |

`core_groove`: kick, snare and the time line (hi-hat, or ride when the time is on the ride) without toms or crashes; a fill bar is replaced by the main pattern (`groove:` ids, `generated`, `approximate`). The main pattern per bar length is every (GM key, position) present in at least half the non-pickup bars that have hits; a fill bar holds less than half of it, and a fill of a beat or less stays as played. `simplified` thins the hi-hat to eighths (beat and "and"; beat and third triplet in a swing bar).

Rules are deterministic and stated in the UI ("Simplified: extensions removed, one note per beat").

### 6.1 Recording tuning
`buildTab` applies `notes.tuning.suggested` at or above `TUNING_SUGGESTION_MIN_CONFIDENCE` (0.3) unless the caller passes `tuningMidi`; finalize and the practice screen go through it. The learner's tuning picker is the real fix: detection is weak (excerpts rarely sound the lowest string, and Guitab, trained on standard tuning, stops at E2), so most down-tuned stems go undetected; it never fires on standard-tuned stems in the measured sets. With the true tuning Tab F1 on detuned stems is ≈ 0.62 instead of 0. The notes stage asks Guitab for a semitone/whole-tone shift (`downtune`), transcribes at that shift and maps back.

Bends: `buildTab` carries the note's largest bend (≥ 50 cents, ≤ 400) into `TabEvent.bend_cents`; alphaTex writes a bend mark.

## 7. Transposition and capo (V2)
- **Playback key** (pitch shift in semitones) and **shapes key/capo** are separate. Playback key changes the audio graph (`11`) and transposes displayed chord labels and note pitches; fret assignment is untouched unless "keep shapes" is off. With `keepShapes` the capo moves by the playback shift; if that leaves 0-12, frets are recomputed and `keep_shapes_unavailable` is returned. Pins (`set_note` string/fret) are dropped under a transposition.
- **Capo suggestion:** for each capo 0-7, transpose chords down by the capo and score shape difficulty (open 1, barre 3, others 4); suggest the lowest cost, "sounds like original key".

## 8. Exporters
- **alphaTex** (render path; alphaTab 1.8, verified against the importer, which the tests run on every output with zero diagnostics): `\tempo` and `\ts` are bar-level tags; multi-argument metadata needs parentheses (`\ts (4 4)`); no `.` section separators; frets written **relative to the capo** (alphaTab adds `\capo` to the tuning); string 1 is the highest; durations per beat (`3.2.8`), dots `{d}`, triplets `{tu 3}` (swing bars use only whole beats and triplet eighths so groups are complete), ties `-.string`, pickup bars `\ac`, chord names `{ch "Am"}` only with `chordNames` (default off). alphaTex has no custom note property, so `buildTab` returns `noteMap` (rendered note: bar, voice, beat, note index → `note_id`); the renderer applies `NoteStyle` ink and a confidence overlay from `boundsLookup` (`12`, `26` §5). `noteMap` is not stored; the client recomputes it.
- **Drum staff** (`export/alphatex-drums.ts`): one percussion track (`\instrument percussion`, `\clef neutral`, `\articulation defaults`); every GM key is written by the alphaTab articulation whose MIDI output is that key (GM 40 sounds as 38, GM 59 as 51). Hands are stems-up voice 0; feet (kick, pedal hi-hat) stems-down voice 1, only when present. A hit lasts to the voice's next onset or the end of its beat, then rests. Flams are before-beat grace notes (`{gr}`). Round-trip of every key: `test/drums.test.ts`.
- **MusicXML** is not built (V11, step 20): `<technical><string/><fret/></technical>` for tab, `<harmony>` for chords, percussion via `<unpitched>` and `<midi-unpitched>`; always from the effective (corrected) view.
- **Finalize** calls `buildTab(notes, beats, {}, { chords, fingeringMode: 'easiest', bands, lowBandEnergy })` per fretted instrument with default levels and no corrections (the node_worker role cannot read `correction_ops`), and writes `tab.<instrument>.json` and `render/<instrument>.alphatex`.

## 9. Testing
- Golden files per CLI command (the quantizer, fret, build-tab, build-drums, key and sections goldens).
- Property tests (fast-check): quantize is idempotent; every fretted note sounds the input pitch; no candidate exceeds `maxSpan`; `applyCorrections` with no ops is identity; transposing +n then −n is identity.
- Benchmark: Vitest bench on a 4-minute dense guitar part.

## Sections fallback (`sections/novelty.ts`)
Used by finalize when the allin1 `sections` stage failed or did not run (Lite), and by the CLI `sections`. Cuts the song on downbeats where five chord cues score highest (a repeat starts or ends, the harmony changes, the chord is held over the bar line, a 1-8-bar unit stops repeating), by dynamic programming against a cost per part that prefers 8 or 16 bars; costs tuned on POP909's structure labels (`services/ml/eval/sections.py`). Output: `label: unknown` segments with ids `part-<letters><n>` ("Part A/B/C"); repeated parts reuse a letter.

## Open questions
- Swing detection quality is unmeasured.
- The default fingering mode (`easiest`) is a user-research question.
