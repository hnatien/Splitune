---
title: Transcription candidates reviewed and measured (2026-12-17)
---

# Transcription candidates reviewed and measured (2026-12-17)

What was measured per instrument, what shipped and what lost. Every figure is mir_eval note F1 on the separated stem (BS-Roformer-SW), item mean of a tier with its item count; onset within 50 ms, pitch within 50 cents (`COnP` for vocals; drums match the drum class). "Held out" means items no threshold, shift or table was fitted on. "Clearly real" means the 95 % interval of a paired item bootstrap (2000 resamples, `splitune_eval/bootstrap.py`) leaves zero out. Reports are under `services/ml/eval/results/`.

## What shipped

| Instrument | Change | Held-out before → after |
|---|---|---|
| Bass | Basic Pitch replaced by the FiloBass-trained CRNN (`stage_notes/kong.py`) | real electric 0.631 → 0.803 (9 items); BabySlakh 0.811 → 0.953 (19) |
| Guitar | notes from the guitar-fl CRNN, strings from Guitab E25 (`stage_notes/guitab_fl.py`) | GuitarSet player 05 0.867 → 0.888 (33); Guitar-TECHS 0.503 → 0.600 (24); IDMT-SMT-Guitar 0.749 → 0.811 (20) |
| Vocals | a note takes the curve's pitch when GAME sits between two semitones (`pitch: game_sure`) | solo singer 0.587 → 0.607 (20); real pop 0.641 → 0.643 (31) |

Piano and drums keep their chains: no public candidate beats them.

## Bass

Test set `eval/p2b.py`: `real-electric` (17 lines of IDMT-SMT-Bass-Single-Track, mixed into MUSDB18-HQ windows at the window's bass loudness, then separated; odd lines fit, even held out) and `real-upright` (busiest 30 s of FiloBass's 48 upright stems; no mixture, so the stem is the dataset's own; 24 fit / 24 held out). Slap-style lines score 0.17 to 0.38 even on the clean recording.

| Candidate (held out, onset F1) | real-electric (9) | real-upright (24) | BabySlakh (19) | Verdict |
|---|---|---|---|---|
| Basic Pitch, onset 0.7 / frame 0.5 (baseline) | 0.631 | 0.719 | 0.811 | — |
| **FiloBass CRNN (`kong`)** | **0.803**, +0.172 [+0.091, +0.263] | 0.908 (in-sample) | **0.953** | shipped |
| Basic Pitch, refitted thresholds, one note at a time | 0.704, +0.073 | 0.737, n.s. | 0.863 | far behind |
| Basic Pitch, refitted, polyphonic | 0.638 n.s. | 0.722 n.s. | — | no gain |
| Basic Pitch, library defaults | 0.505, clearly worse | 0.638, clearly worse | — | lost |
| YourMT3+ | 0.518 | 0.375, clearly worse | — | lost (+0.218 on the unseparated mixture, which the product does not transcribe) |

The CRNN is Kong et al.'s onset/offset-regression network trained on FiloBass, published as `filobass_20000_iterations.pth` in `huggingface.co/xavriley/midi-transcription-models` (MIT). FiloBass is its training set, so the upright tier is in-sample and is not evidence; the electric tier and BabySlakh are out of sample. The network is re-implemented in the stage (`kong_net.py`) on the workers' torch; on six checked tracks it finds the same notes as the authors' code on four and differs by one note on two (the resampler differs). About 1 s per 30 s on the GPU. Its confidence table is fitted on the electric fit split and BabySlakh tracks 01-10 (held-out calibration error 0.22 raw, 0.06 calibrated).

Open: the electric tier has 17 lines by a handful of players and no synth, five-string or distorted bass; the held-out interval is wide (0.71 to 0.89).

## Vocals

Run-to-run noise of GAME and the full chain are in `transcription-vocals-melody.md`. Held-out `COnP`, solo singer (20) / real pop (31), against the chain before at 0.587 / 0.641:

| Candidate | solo singer | real pop | Verdict |
|---|---|---|---|
| **`pitch: game_sure`, margin 0.4** | 0.607 (+0.019 [+0.006, +0.032]) | 0.643 (+0.000) | shipped |
| `pitch: curve` for every note | +0.024 | −0.058 | lost |
| GAME medium (180 MB) | 0.605 | 0.612, clearly worse | lost |
| GAME large (362 MB) | 0.591 | 0.641 | no gain at five times the time |
| GAME language input (Mandarin / English) | 0.595 / 0.585 | 0.640 / 0.629 | no gain |
| Boundaries voted over 4, 8 or 16 draws | within run-to-run spread | within spread | no gain |
| YourMT3+ on the vocal stem | 0.471 | 0.545 | lost |
| ROSVOT (M4Singer checkpoint, onsets +80 ms) | 0.403 | 0.376 | lost |

ROSVOT's published 65.9 `COnP` on MIR-ST500 could not be reproduced with its one public checkpoint (trained on M4Singer only; marks a note where the syllable starts). The annotators' own agreement on the solo-singer tier is 0.733, so 0.607 leaves a real gap that no public model measured here closes.

## Guitar

Guitab's own notes (hard band, chain `s27` in `eval/results/p2g/2026-12-18-guitar-fl.md`): GuitarSet player 05 0.867, Guitar-TECHS 0.503, IDMT-SMT-Guitar 0.749. Weak spots: palm-muted and vibrato playing on amped electric guitar.

- Guitab's decoding thresholds on our stems (`eval/p2g_decode.py`, 112 combinations): best is +0.006 on the three-source mean. Not changed.
- Riley's other CRNN checkpoints give notes without strings, and the tab needs a string per note. `guitar-gaps.pth` was clearly worse on GuitarSet (−0.038); `guitar-fl.pth` was equal on GuitarSet and IDMT and clearly better on Guitar-TECHS (+0.081).

**Shipped: `guitar-fl` notes with strings from Guitab** (`eval/p2g_fl.py`, `eval/results/p2g/2026-12-18-guitar-fl.md`). Guitab E25 is asked for the string of a note it did not extract itself: its posterior for the fret that plays the note's pitch on each string, over the note's first frames; a note Guitab also found (same pitch, onsets within 50 ms) takes Guitab's own probabilities. music-core's fret DP uses that cue. The CRNN's onset threshold was raised 0.3 → 0.5 and frame threshold to 0.3 on the fit split (mean onset F1 0.739 → 0.763). Held out, shipped chain → new (every difference leaves zero out):

| Source | onset F1 | onset+offset F1 | Tab F1 as played |
|---|---|---|---|
| GuitarSet player 05 (33) | 0.867 → 0.888 | 0.684 → 0.737 | 0.712 → 0.734 |
| Guitar-TECHS (24) | 0.503 → 0.600 | 0.305 → 0.391 | 0.328 → 0.410 |
| IDMT-SMT-Guitar (20) | 0.749 → 0.811 | 0.498 → 0.572 | 0.385 → 0.421 |

The fret DP without the cue loses 0.12 to 0.34 Tab F1 (easiest fingering): the cue is what makes the notes usable. On stems resampled 35 cents sharp and a semitone down the gain holds in every source. Bends are unchanged (38 of 52 found by both chains); 4.7 % of tab notes are unplayable against 4.2 %. Two palm-muted Guitar-TECHS excerpts get no notes at all. 5.6 s per excerpt against 6.8 s. The checkpoint's training recordings (the François Leduc Library) have no stated terms: amber in the register, personal mode only.

Not available: GOAT (request-only), Noise2Fret/TART and other 2025-26 tablature papers (no public weights); no newer public separator with guitar and piano stems than BS-Roformer-SW.

## Piano

No candidate. Transkun V2 with the pop fine-tune stays the best public model (Aria-AMT, hFT, MuScriptor lost; PianoPoet has no weights). Shipped chain (`eval/results/p2p/2026-12-17-acc-baseline.md`), onset F1: real-solo 0.931 (12), real-band 0.960 (8), pop-solo 0.957 (12), pop-band 0.877 (16).

## Drums

42 of the 48 test items are built (ENST-Drums is an open Zenodo download, IDMT-SMT-Drums, Groove MIDI, sfz kits, MUSDB18-HQ windows). The 6 `real-electronic` items are missing: RBMA13 audio is a paid Bandcamp album.

Baseline (`eval/results/p2d/2026-12-17-acc-baseline.md`, ADTOF on the stem, onset F1 at 50 ms): all 42 items 0.840; held out (21) 0.813: real-mdb 0.805 (4), real-enst 0.774 (4), solo-drums 0.956 (2), rendered-band 0.778 (9), drum-machine 0.923 (2). Brushes (0.68) and swing (0.67) are the weak labels.

ADT_STR (`Pierfrancesco/adt-str`, CC-BY-SA-4.0, variant `setting-tau-0.8`) on the same stems: held out 0.693 against 0.813, −0.120 [−0.170, −0.070]. Lost. YourMT3+ lost too (`08` P2d).

## Third-party code

Candidates that needed their authors' code ran in a throwaway environment outside the repository after their install scripts and model-loading code were read; pickle checkpoints were loaded with `weights_only=True` or scanned first. Nothing was added to the workers' environment. Shipped weights: `filobass_20000_iterations.pth` and `guitar-fl.pth` (both MIT, `huggingface.co/xavriley/midi-transcription-models`, 98.9 MB each).
