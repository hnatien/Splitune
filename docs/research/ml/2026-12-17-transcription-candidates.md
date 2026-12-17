---
title: Transcription candidates reviewed and measured (2026-12-17)
workstream: ml
last_researched: 2026-12-17
confidence: medium
---

# Transcription candidates reviewed and measured (2026-12-17)

The owner asked for the best note accuracy today's public models allow, per instrument. This note is the reviewed shortlist: what was measured and how it scored, what was dropped without a measurement and why, and where each file came from. It builds on the per-instrument notes (`transcription-vocals-melody.md`, `transcription-guitar-and-bass-tabs.md`, `transcription-piano.md`, `transcription-drums.md`) and does not repeat them.

**How to read the numbers.** Every figure is mir_eval note F1 on the separated stem (BS-Roformer-SW, what a song-level analysis feeds the stage), the item mean of a tier with its item count. Onset within 50 ms and pitch within 50 cents count as a match (`COnP` for vocals; "onset F1" elsewhere already requires the pitch; drums match the drum class). "Held out" means the items no threshold, shift or table was fitted on. A difference is "clearly real" when the 95 % interval of a paired item bootstrap (2000 resamples, `splitune_eval/bootstrap.py`) leaves zero out. Reports are under `services/ml/eval/results/`.

## What shipped

| Instrument | Change | Held-out figure before → after |
|---|---|---|
| Bass | Basic Pitch replaced by the FiloBass-trained CRNN (`stage_notes/kong.py`) | real electric 0.631 → 0.803 (9 items); BabySlakh 0.811 → 0.953 (19 tracks) |
| Vocals | a note takes the curve's pitch when GAME sits between two semitones (`pitch: game_sure`) | solo singer 0.587 → 0.607 (20 items); real pop 0.641 → 0.643 (31 items) |

Piano and drums keep their chains: no public candidate beat them. Guitar is covered in its section below.

## Bass

**Test set (new: `eval/p2b.py`, data under `<datasets>/p2b`).** Before this pass the bass figure came from 19 BabySlakh tracks, which are rendered from MIDI. P2b adds two tiers of real recordings:
- `real-electric`: the 17 bass lines of IDMT-SMT-Bass-Single-Track (Zenodo 7544099, CC-BY-NC-ND-4.0, note onsets, offsets and pitches from the dataset's XML), each mixed into a MUSDB18-HQ window at that window's own bass loudness, then separated. Odd-numbered lines are the fit split (8), even-numbered are held out (9).
- `real-upright`: the busiest 30 s of each of FiloBass's 48 upright-bass stems (Zenodo 10069709, CC-BY-4.0 annotations; the audio is Demucs-separated jazz) against its aligned MIDI. 24 fit, 24 held out. There is no mixture to separate, so the stem is the dataset's own.

**Baseline on real bass.** The shipped Basic Pitch (thresholds from the BabySlakh sweep) scores 0.631 on real electric bass and 0.719 on real upright bass, held out, against 0.811 on the synthetic tracks. The slap-style lines score 0.17 to 0.38 even on the clean recording.

**Candidates, held out (onset F1 on the stem; difference against shipped with its interval):**

| Candidate | real-electric (9) | real-upright (24) | BabySlakh (19) | Verdict |
|---|---|---|---|---|
| shipped: Basic Pitch, onset 0.7 / frame 0.5 | 0.631 | 0.719 | 0.811 | — |
| **FiloBass CRNN in the stage (`kong`)** | **0.803**, +0.172 [+0.091, +0.263] | 0.908, +0.189 [+0.153, +0.224] (its own training recordings) | **0.953** | shipped |
| Basic Pitch, one note at a time, thresholds refitted on the P2b fit split (onset 0.6, frame 0.5, 58 ms) | 0.704, +0.073 [+0.028, +0.117] | 0.737, +0.018 [−0.004, +0.039] | 0.863 | real, but far behind the CRNN |
| Basic Pitch, refitted thresholds, polyphonic (0.6 / 0.5 / 90 ms) | 0.638, +0.007 n.s. | 0.722, +0.003 n.s. | — | no gain |
| Basic Pitch, one note at a time, default thresholds | 0.648, +0.017 n.s. | 0.637, −0.082 clearly worse | — | lost |
| Basic Pitch, library defaults | 0.505, −0.125 clearly worse | 0.638, −0.081 clearly worse | — | lost |
| YourMT3+ | 0.518, −0.112 n.s. | 0.375, −0.344 clearly worse | — | lost (it is +0.218 better on the unseparated mixture, which the product does not transcribe) |

The CRNN is Kong et al.'s onset/offset-regression network (2020), trained on FiloBass by X. Riley and published as `filobass_20000_iterations.pth` in `huggingface.co/xavriley/midi-transcription-models` (MIT, revision `b7bec65`, 98.9 MB, sha256 `cbc792a1…5026e84`). FiloBass is its training set, so the upright tier is in-sample for it and is not counted as evidence; the electric tier (other players, other instrument, other recording chain) and BabySlakh are out of sample. The network is re-implemented in the stage (`kong_net.py`) on the torch the workers already run; on six checked tracks the port finds the same notes as the authors' code on four and differs by one note on the other two (the resampler differs). It takes about 1 s per 30 s on the GPU. Its confidence table is fitted on the electric fit split and BabySlakh tracks 01-10 (held-out calibration error 0.22 raw, 0.06 calibrated).

**Left open.** The electric tier has 17 lines by a handful of players and no synth bass, five-string or heavily distorted bass; the held-out interval is wide (0.71 to 0.89). MuScriptor-medium (Hugging Face, CC-BY-NC-4.0, 1.23 GB) was not measured for bass: it lost on piano in November and its environment is no longer on this PC.

## Vocals

Details and the run-to-run noise of GAME are in `transcription-vocals-melody.md`, "2026-12-17 accuracy pass". Held-out `COnP`, solo singer (20 items) / real pop (31 items), against the chain before this pass at 0.587 / 0.641:

| Candidate | solo singer | real pop | Verdict |
|---|---|---|---|
| **`pitch: game_sure`, margin 0.4** | 0.607 (+0.019 [+0.006, +0.032] on shared draws) | 0.643 (+0.000 [−0.003, +0.004]) | shipped |
| `pitch: curve` for every note | +0.024 | −0.058 | lost |
| GAME medium (v1.0.3, 180 MB) | 0.605 | 0.612, −0.029 clearly worse | lost |
| GAME large (v1.0.3, 362 MB) | 0.591 | 0.641 | no gain at five times the time |
| GAME language input: Mandarin / English | 0.595 / 0.585 | 0.640 / 0.629 | no gain / worse |
| Boundaries voted over 4, 8 or 16 GAME draws | within run-to-run spread | within run-to-run spread | no gain |
| YourMT3+ on the vocal stem | 0.471 | 0.545 | lost |
| ROSVOT (authors' code and M4Singer checkpoint, onsets moved 80 ms later, the best shift on the fit split) | 0.403 | 0.376 | lost |

ROSVOT's published 65.9 `COnP` on MIR-ST500 could not be reproduced with the one checkpoint its authors publish, which is trained on M4Singer only and marks a note where the syllable starts. Its checkpoints (Google Drive, 584 MB) are old-format pickles; they were scanned before loading and hold only tensors and ordered dictionaries.

The annotators' own agreement on the solo-singer tier is 0.733, so 0.607 leaves a real gap, and no public model measured here closes it.

## Guitar

**Baseline on this PC** (the shipped chain, `eval/results/p2g/2026-12-17-acc-baseline.md`, held out, hard band): GuitarSet player 05 0.867 (33 items), Guitar-TECHS 0.503 (24), IDMT-SMT-Guitar 0.749 (20). The weak spots are palm-muted and vibrato playing on amped electric guitar.

**Measured:**
- Guitab's decoding thresholds on our stems (`eval/p2g_decode.py`, 112 combinations on the fit split): the best is +0.006 over the shipped ones on the mean of the three sources, which is nothing. Shipped decoding stays.
- Riley's guitar checkpoints of the same CRNN family (same repository and licence), held out on the stem against shipped: `guitar-gaps.pth` GuitarSet 0.830 (−0.038 [−0.081, −0.004], clearly worse), Guitar-TECHS 0.585 (+0.082 [+0.030, +0.146], clearly better), IDMT 0.730 (−0.020 n.s.); `guitar-fl.pth` GuitarSet 0.861 (−0.007 n.s.), Guitar-TECHS 0.584 (+0.081 [+0.028, +0.146], clearly better), IDMT 0.725 (−0.024 n.s.). Not shipped: they give notes without strings, and Guitab's per-string output is what the tab is built from. `guitar-fl` is the one open lead for amped electric guitar: its notes could replace Guitab's on such stems if a string-assignment step is built and measured (not done here; its training data is Fender's François Leduc Library, so licence terms need a look first).

**Dropped without a measurement:**
- GOAT (guitar dataset with amped-electric tablature): request-only; the owner would have to ask its authors.
- Noise2Fret, TART and other 2025-26 tablature papers: no public weights.
- A newer public separator with guitar and piano stems than BS-Roformer-SW: none found.
- Basic Pitch, YourMT3+ and a Guitab fine-tune on stems: lost in October and November; no newer release.

## Piano

No candidate. Transkun V2 with the pop fine-tune remains the best public model: Aria-AMT, hFT and MuScriptor lost in November and have no newer release; PianoPoet has no public weights. The shipped chain was re-run on this PC (`eval/results/p2p/2026-12-17-acc-baseline.md`), onset F1 on the chosen input: real-solo 0.931 (12 items), real-band 0.960 (8), pop-solo 0.957 (12), pop-band 0.877 (16). These match November's figures, so November's predictions were current.

## Drums

**Test set rebuilt on this PC** to 42 of its 48 items. ENST-Drums no longer needs a registration: it is an open download on Zenodo (record 7432188, CC-BY-NC-ND-4.0, 4.2 GB). IDMT-SMT-Drums (Zenodo 7544164), Groove MIDI, the sfz kits and the MUSDB18-HQ windows were fetched too. The 6 `real-electronic` items are missing: RBMA13's annotations are public, its audio is now a paid Bandcamp album (7 USD).

**Baseline** (`eval/results/p2d/2026-12-17-acc-baseline.md`, ADTOF on the stem, onset F1 at 50 ms): all 42 items 0.840; held out (21 items) 0.813: real-mdb 0.805 (4), real-enst 0.774 (4), solo-drums 0.956 (2), rendered-band 0.778 (9), drum-machine 0.923 (2). Brushes (0.68) and swing (0.67) are the weak labels.

**Candidate:** ADT_STR (`huggingface.co/Pierfrancesco/adt-str`, CC-BY-SA-4.0, safetensors, 289 MB, variant `setting-tau-0.8`) on the same stems: held out 0.693 against 0.813, −0.120 [−0.170, −0.070], clearly worse; real-mdb −0.203, real-enst −0.192, rendered-band −0.104, solo-drums +0.016 n.s. Lost. YourMT3+ lost in October and has no newer release.

## Third-party code and files

Candidates that needed their authors' code ran in a throwaway environment outside the repository (`<datasets>/_tools`), after their install scripts and model-loading code were read. Nothing was added to the workers' environment. Checkpoints in pickle format were loaded with `weights_only=True`, or scanned first when the format ruled that out. Losers' code and weights were deleted after their numbers were recorded.

| File | Source | Licence | Size |
|---|---|---|---|
| `filobass_20000_iterations.pth` (shipped) | huggingface.co/xavriley/midi-transcription-models | MIT | 98.9 MB |
| `guitar-gaps.pth`, `guitar-fl.pth` | same | MIT | 99 MB each |
| GAME v1.0.3 medium / large ONNX | github.com/openvpi/GAME releases | CC-BY-NC-SA-4.0 | 180 / 362 MB |
| ROSVOT `checkpoints.zip` | Google Drive link in github.com/RickyL-2000/ROSVOT | code MIT; weights unstated | 584 MB |
| ADT_STR `model.safetensors` | huggingface.co/Pierfrancesco/adt-str | CC-BY-SA-4.0 | 289 MB |
| IDMT-SMT-Bass-Single-Track | Zenodo 7544099 | CC-BY-NC-ND-4.0 | 17 wav |
| FiloBass | Zenodo 10069709 | CC-BY-4.0 | 434 MB |
| ENST-Drums | Zenodo 7432188 | CC-BY-NC-ND-4.0 | 4.2 GB |
| IDMT-SMT-Drums v2 | Zenodo 7544164 | CC-BY-NC-ND-4.0 | 287 MB |
