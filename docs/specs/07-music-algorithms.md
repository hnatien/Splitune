---
title: Music algorithms (music-core package)
---

# Music algorithms: `packages/music-core`

The in-house algorithms between raw model output and what the learner sees. They are not in the Python pipeline: they re-run instantly in the browser when the learner changes capo, tuning, level or fingering mode, or fixes the beat grid. One TypeScript implementation runs in a Web Worker on the client, which writes every score, and in Node in the node-worker's finalize step (swing bars, fallback sections, confidence bands); a change there changes both.

- Pure functions over the contracts in `05-analysis-schema.md`: no I/O, no DOM, deterministic; property-based and golden tests.
- Entry point `buildTab(notes, beats, corrections, options)` (`src/build-tab.ts`). Order: corrections on beats/chords → note corrections (user edits win) → quantize → level → fret DP → same-string duration clipping → alphaTex. Piano, drums and melody have `buildPianoScore`, `buildDrumScore`, `buildMelody` counterparts (`src/piano`, `src/drums`, `src/melody`).
- Performance budget: full re-quantize + re-fret of a 4-minute guitar part ≤150 ms in a Worker (`test/build-tab.bench.ts`, run by hand with `pnpm --filter @splitune/music-core bench`; CI does not run it).
- Golden files `packages/music-core/golden/*.json` (`{command, input, expected}`, language-neutral) are regenerated only by `pnpm --filter @splitune/music-core golden:update`. CLI: `node src/cli.ts <fret|quantize|build-tab|build-drums|key|sections>`; invalid input exits 2 with an ErrorEnvelope-shaped object on stderr.
- Runtime dependency is `@splitune/contracts` only.

The module map is the `src/` tree. Rules that are not visible in the code follow.

## 1. Beat grid
- Labels are always re-derived from `is_downbeat`, not from `meter` alone (meter changes happen); a pickup of a full bar or more gets inferred downbeats so `bar_index` stays ≥ −1.
- Corrections: `tempo_octave` doubling inserts a beat at the midpoint of every interval, halving drops every second beat and keeps downbeats; it keeps the meter's beat count per bar, phase-locked to the first downbeat. `shift_downbeat(k)` rotates `beat_in_bar` by `k`. `nudge_beat` moves one beat; neighbours unchanged.
- `timeToTick(t)`: binary search for the beat interval, linear interpolation inside it, PPQ 960; before the first beat and after the last, extrapolate with the nearest interval. Notes earlier than beat 1 of bar −1 are clamped there and flagged by their residual.

## 2. Quantization (all instruments)
1. Fractional tick via `timeToTick`.
2. Grid: 1/16 in a straight bar, 1/8 triplets in a swung one (recorded in `Tab.swing_bars`). Snap the onset to the nearest grid point; `quantize_residual_ms` = original − snapped, signed (positive = late).
3. **Swing is the song's** (`songSwingBars`): the onsets of every part vote together, each beat once per position. 1/3 and 2/3 of a beat vote for triplets, 1/4 and 1/2 against; 3/4 abstains (it lies between 2/3 and 1/2 swing). Vocals never vote: sung onsets are smeared. A bar with ≥2 votes leans one way at ≥60%; the song swings when ≥60% of the leaning bars do. A bar differs from its song only on clear evidence: ≥4 contrary votes at ≥80%. Finalize stores the result as `summary.swing_bars` and every part is written with it, so guitar and drums never disagree. Without it (older analyses) a part votes alone. A beat fix moves the bars with it; a changed beat count (`tempo_octave`) makes the part vote again.
4. **Off the grid:** an onset more than 0.48 of a grid step from its place (60 ms at 120 BPM in sixteenths, less at a faster tempo) is flagged (dotted underline, `26` §5; dashed outlines are for medium/low confidence).
5. **Chords and strums:** onsets within 30 ms collapse to one chord event, anchored on the group's first onset. At the played levels, onsets that share a tick but are more than 45 ms apart (`spreadOnsets`) are not one chord: the largest group keeps the tick, an earlier one becomes a grace note (`TabEvent.grace`), a later one takes the 32nd after it. In a swung bar, which has no 32nds, it stays. A strum, whose strings follow each other inside 45 ms, stays whole.
6. Duration: snap the offset the same way, minimum one grid step; for guitar/bass clip to the next onset on the same string after fret assignment. A note that snaps forward across a bar line takes the grid step of the bar it lands in.
7. Drums: same grid; two hits of one class within 25 ms are a flam (one hit, `flam`, `mergedIds`).

Whatever a level generates or moves lands on the grid of the bar it is in, and the exporter rounds a length to the nearest one it can write, so no input makes a score fail. **6/8 is not detected:** the share of 1/3 against 2/3 onsets does not tell it from a shuffle (Groove MIDI: a blues shuffle has 262 against 312, a rock groove 287 against 290), so a 6/8 song is written as swung 4/4 or 2/4.

Idempotent for beat intervals ≥ ~0.12 s (property-tested). Denser grids (1/32, 1/16 triplets) were measured and rejected: they only snap everything closer and carry no information.

## 3. Bass octaves
The bass keeps the octave it was transcribed in. Until 2027-01 a Viterbi pass moved notes by an octave towards the chord root, a smooth line and the note's `low_band_energy`. It was written for Basic Pitch, which locked onto the second harmonic; on the CRNN's notes it put 1 wrong octave right and 59 right ones wrong (P2b, 82 items), and moved 133 of 9,401 notes on 19 songs.

## 4. Key estimation
Duration-weighted chord-root and quality histogram (plus the note pitch-class histogram when available) correlated with Krumhansl-Kessler major/minor profiles over 24 keys. `confidence` = softmax(correlation / 0.05) margin between the two best keys; the UI says "likely" when the margin is small. Exact key on the annotated chords of 224 songs (Isophonics: The Beatles, Queen, Zweieck, Carole King) 0.77; on BTC's chords of 179 GuitarSet recordings 0.88. Adding the share of the tonic chord, the first and the last chord gained 3 points on the songs and lost 2-4 on GuitarSet, so it was not kept (2027-01).

## 5. Fret-assignment DP (guitar and bass)
Config and weights: `src/fret/config.ts` (`FretConfig`: `tuningMidi` high to low, `capo` 0-12 as user input, `maxFret` 20, `maxSpan` 4 for `easiest` and bass, 5 for `as_played`, `mode`).
- A step is a quantized event (note or chord); a **candidate** assigns each note to a distinct string with a playable fret (`capo ≤ fret ≤ maxFret`). Keep the K=24 cheapest per step.
- State is (candidate, hand position p): the index finger at p, fingers cover p…p+3, one stretch to p+4 (`stretch` weight). Open strings fit every position, so the hand survives open notes and movement inside a box is free. Shift cost `handShift × |Δp| / (1 + Δt / handShiftTimeS)`. Backtrack for the optimum; the 2nd and 3rd best distinct per-note fingerings are `alt_fingerings`.
- Cost terms: fret height, open-string bonus, span (never generated above `maxSpan`), hand shift, string skip, chord-shape prior, same-string legato, `stretch`, `ringing` (re-using a string whose previous note still sounds), and `stringCue × Σ −ln max(p(string), MIN_STRING_PROB)` from `Note.string_probs`.
- `easiest` carries the beginner bias (open position, open strings, shape prior) and is the default (D3). With the string cue the two modes nearly agree on held-out Tab F1, so the bias costs little; against real players' tabs `as_played` agrees more (0.789 to 0.596, below), so the learner can switch (§6.1).
- The string cue weight is 2 for guitar in both modes (measured on P2g: 0.25 → 2 rises, 2 → 4 is flat) and 0 for bass (no string probabilities).
- **Bass:** 4/5-string presets, `maxSpan` 4, stronger hand-shift weight, `rootFifth` prior. A fifth on the next higher string in fourths tuning is **two** frets up; the prior matches interval 7 on the adjacent higher string (and the octave two strings up). Bass weights are untuned and bass uses the guitar's stretch penalty.
- **Shapes** (`shapesFor`): a standard-tuning library (open shapes; movable E, A and D shapes; also dim, aug, sixths, m(maj7), dim7 and m7♭5) for the DP's shape prior, the chord diagrams and "Hear the chords". It follows the capo and any uniform shift of standard; a drop tuning keeps the shapes that leave string 6 out, and other tunings have none.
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

Piano's "Simple" melody takes the note nearest each beat, the highest of those equally near.

`core_groove`: kick, snare and the time line (hi-hat, or ride when the time is on the ride) without toms or crashes; a fill bar is replaced by the main pattern (`groove:` ids, `generated`, `approximate`). The main pattern per bar length is every (GM key, position) present in at least half the non-pickup bars that have hits; a fill bar holds less than half of it, and a fill of a beat or less stays as played. A pattern that differs but repeats for two or more bars in a row is that section's own groove, not a fill. The pattern moves to the grid of the bar it fills. `simplified` thins the hi-hat to eighths (beat and "and"; beat and third triplet in a swing bar).

Rules are deterministic and stated in the UI ("Simplified: extensions removed, one note per beat").

### 6.1 Tuning and fingering
The learner picks the tuning beside the level (`27` §3.7.1; `TUNINGS`): guitar standard, a half or whole step down, drop D, drop C♯, drop C; bass the same without the drop C pair, plus five strings (B0 E1 A1 D2 G2). The choice re-frets the tab, the fretboard and the chord shapes, and is kept per part (`PlayerState.parts[].tuning_midi`). Beside it, **Fingering** switches the DP between `easiest` (default) and `as_played` ("Like the recording"; `parts[].fingering`).

The recording's own tuning (`notes.tuning.suggested`) is a **suggestion**: "Sounds like Drop D", with "Use Drop D" and "Keep Standard", shown while the learner has not chosen and only when at least 1% of the solid notes lie below the standard tuning's lowest string. `buildTab` never applies one by itself, because a wrong tuning spoils every fret (a song in standard tuning was written in Drop C with confidence 0.91, from bass notes in the guitar stem). Detection is weak (excerpts rarely sound the lowest string, and Guitab, trained on standard tuning, stops at E2), so most down-tuned stems go undetected; it never fires on standard-tuned stems in the measured sets. With the true tuning Tab F1 on detuned stems is ≈ 0.62 instead of 0. The notes stage asks Guitab for a semitone/whole-tone shift (`downtune`), transcribes at that shift and maps back.

**The recording's pitch:** a recording can sit up to half a semitone off A440 (tape speed, varispeed). `stage_separation.pitch.recording_offset` measures it on the part's stem (strength ≥ 0.3), else on the mixture (≥ 0.2; vocals always there), and every pitched part and the chords are read at the recording's own pitch: guitar from 5 cents off, the others from 15 (`retune_min_cents`). 35 cents flat costs a part that isn't corrected a lot (onset F1: piano 0.825 → 0.603, bass 0.778 → 0.705, vocals with pitch 0.693 → 0.573); corrected, each scores as in tune.

**Bass in the guitar stem:** a guitar note is left out when the bass stem is at least 12 dB louder than the guitar stem at its fundamental and octave (`stage_notes.bleed`, `bass_bleed_db`; notes under middle C, bent ones stay). On P2g's hard-band stems about 2 in 100 such notes were right; precision +0.003 to +0.011, recall unchanged.

Bends: `buildTab` carries the note's largest bend (≥ 50 cents, ≤ 400) into `TabEvent.bend_cents`; alphaTex writes a bend mark.

## 7. Transposition and capo (V2)
Only the capo is built: shapes are the sounding chord moved down by the capo (`transposeChord`), frets are never below it. Playback key (transposing the audio, the labels and the notes) and a capo suggestion belong to V2 (`21`); their unused code was removed and nothing here depends on them.

## 8. Exporters
- **alphaTex** (render path; alphaTab 1.8, verified against the importer, which the tests run on every output with zero diagnostics): `\tempo` and `\ts` are bar-level tags; multi-argument metadata needs parentheses (`\ts (4 4)`); no `.` section separators; frets written **relative to the capo** (alphaTab adds `\capo` to the tuning); string 1 is the highest; durations per beat (`3.2.8`), dots `{d}`, triplets `{tu 3}` (swing bars use only whole beats and triplet eighths so groups are complete), ties `-.string`, pickup bars `\ac`, chord names `{ch "Am"}` only with `chordNames` (default off). alphaTex has no custom note property, so `buildTab` returns `noteMap` (rendered note: bar, voice, beat, note index → `note_id`); the renderer applies `NoteStyle` ink and a confidence overlay from `boundsLookup` (`12`, `26` §5). `noteMap` is not stored; the client recomputes it.
- **Drum staff** (`export/alphatex-drums.ts`): one percussion track (`\instrument percussion`, `\clef neutral`, `\articulation defaults`); every GM key is written by the alphaTab articulation whose MIDI output is that key (GM 40 sounds as 38, GM 59 as 51). Hands are stems-up voice 0; feet (kick, pedal hi-hat) stems-down voice 1, only when present. A hit lasts to the voice's next onset or the end of its beat, then rests. Flams, and a tab's grace notes, are before-beat grace notes (`{gr}`). Round-trip of every key: `test/drums.test.ts`.
- **MusicXML** is not built (V11, step 20): `<technical><string/><fret/></technical>` for tab, `<harmony>` for chords, percussion via `<unpitched>` and `<midi-unpitched>`; always from the effective (corrected) view.
- No score is stored: the browser writes it from the notes, the beats and the learner's edits, level, capo, tuning and fingering. (Analyses finalized before 2026-12 also have `tab.*` and `render.*` files; nothing reads them.)
- **Let ring** is not written: notes that ring a beat past the next onset on another string are 0-17% of a part, but scattered (median run of one note), so the marks would be single words over a third of the bars.

## 9. Testing
- Golden files per CLI command (the quantizer, fret, build-tab, build-drums, key and sections goldens).
- Property tests (fast-check): quantize is idempotent; every fretted note sounds the input pitch; no candidate exceeds `maxSpan`; `applyCorrections` with no ops is identity; every level of a mixed swung and straight song exports.
- Benchmark: Vitest bench on a 4-minute dense guitar part.

## Sections fallback (`sections/novelty.ts`)
Used by finalize when the allin1 `sections` stage failed or did not run (Lite), and by the CLI `sections`. Cuts the song on downbeats where five chord cues score highest (a repeat starts or ends, the harmony changes, the chord is held over the bar line, a 1-8-bar unit stops repeating), by dynamic programming against a cost per part that prefers 8 or 16 bars; costs tuned on POP909's structure labels (`services/ml/eval/sections.py`). Output: `label: unknown` segments with ids `part-<letters><n>` ("Part A/B/C"); repeated parts reuse a letter.

## Open questions
- Swing detection quality is unmeasured against labels. Known miss: a reggae excerpt whose guitar and bass play straight off-beats outvotes its swung drums.
- The default fingering mode (`easiest`) is a user-research question.
