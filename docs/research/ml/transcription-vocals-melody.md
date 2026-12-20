---
title: Vocals — pitch tracking, note transcription, lyrics alignment
---

# Vocals: pitch tracking, note transcription, lyrics alignment

## TL;DR
- Show singers a continuous pitch curve (f0), not just notes. Frame-level tracking is mature (RPA ≥ 95 % on clean vocals); note segmentation is much weaker (best note F1 including offsets ~47–77 %). Vibrato, scoops and glides are what singers need to see, and notes flatten them.
- **RMVPE** works on the mixture and beats separation + CREPE (MIR-1K RPA 95.42 vs 91.05). **SwiftF0** (MIT, ONNX, 14k params) and **PESTO** (LGPL-3.0, <10 ms, streaming) suit live mic feedback (step 20); CREPE is the slow robust reference.
- Notes: GAME (openvpi, CC-BY-NC-SA-4.0 weights) boundaries on the shipped RMVPE curve (chain below).
- Lyrics: Whisper (MIT) on a separated vocal stem is the open baseline (separation lowers WER); word timing needs forced alignment (WhisperX, built for speech); forced alignment against known text beats transcription. Displaying lyrics is a licensing question first.
- Range and transposition are cheap: vocal range = 5th–95th percentile of confident f0 on the stem; the user's range from a short sweep with the same tracker; octave errors (RCA − RPA gap ~0.5 point RMVPE, ~1 CREPE on MIR-1K) argue for percentiles plus octave-consistency smoothing.

## 3. Note-level singing transcription (literature)
- MIR-ST500 (500 pop songs, 1–400 train / 401–500 test; audio only as YouTube URLs, repo has no licence): research evaluation only.
- ROSVOT (MIT code, M4Singer-only weights in a Drive zip): M4Singer+D1 noisy COnPOff 77.0; out of domain on MIR-ST500 COn / COnP / COnPOff 72.1 / 65.9 / 47.4.
- YourMT3+ on MIR-ST500 onset F1 71–72 (GPL code); MT3 3.62. VOCANO is dead (no checkpoints, CUDA 10.1 + apex). Basic Pitch on Molina vocals Fno 0.52, F 0.35: a fallback only.
- Note F1 drops 15–30 points once pitch and offset must match, largely from where a scooped or vibrato note "is". Display: a smoothed f0 curve over a piano roll of target notes, targets only where confidence is high, note boundaries quantized to the beat grid. Vibrato rate and extent come from simple DSP on the curve.

## 2026-10 re-check: f0 trackers (step 23)

| Tracker | Weights | Licence | Notes |
|---|---|---|---|
| **RMVPE** | HF `lj1995/VoiceConversionWebUI`: `rmvpe.pt` 181 MB, `rmvpe.onnx` 362 MB; 16 kHz, 10 ms, ~45 M params | code Apache-2.0, HF repo MIT | Only released tracker built for accompanied singing; torch (CUDA) or ONNX |
| **SwiftF0** | `swift-f0` 0.3.0, ONNX 135 KB, 14,386 params; 46.9–2093.75 Hz | MIT | Tracks any pitched sound, so needs a stem; ~180× RT on CPU; 0.3.0 adds `segment_notes` |
| FCPE | `torchfcpe` 0.0.4 bundled (MIT); paper model CC-BY-NC-SA | MIT / NC | |
| CREPE | `torchcrepe` full + tiny | MIT | 0.4× RT on CPU |
| PESTO v2 | `pesto-pitch` 2.0.1; only a MIR-1K-trained checkpoint | LGPL-3.0 | ONNX export; built for live mic (step 20) |
| pYIN | librosa | ISC | floor only |

Nothing released since 2025 beats RMVPE on accompanied singing (DJCM lists no weights, SpectMamba no code).

Other note models: GAME v1.0.3 ONNX zips small 12.7 M (45.7 MB) / medium 49.9 M / large 99 M; mel only (44.1 kHz, 10 ms), no f0 needed; trained on ~32 h of private data with accompaniment and noise augmentation; only internal metrics published (RPA 0.949, QER 0.123), no MIR-ST500 numbers. STARS (601 MB, no licence tag) COnPOff 71.0 vs ROSVOT 70.2 on GTSinger. VocalParse (1.7 B audio LLM) is too heavy.

Separation candidates not adopted: karaoke BS-RoFormers (`bs_roformer_karaoke_anvuew` lead SDR 10.22, GPL-3.0; `..._frazer_becruily` 10.10); vocal separators that beat Kim (Leap Xe 11.79, anvuew ft1 11.54 GPL-3.0, Resurrection 11.34, BS-Roformer-SW 11.30 vs Kim ≈ 11.08 on MVSep Multisong).

## Datasets for a vocal test set

| Set | Access | Use |
|---|---|---|
| Vocadito (Zenodo 5578807, CC-BY-4.0, 58 MB) | open | f0 + notes, 40 solo excerpts, mixed with MUSDB18-HQ test accompaniment |
| MIR-ST500 test 401–500 | labels in york135's repo; audio via yt-dlp | notes on real pop mixes (the only set with note labels on accompanied pop) |
| MUSDB18-HQ test | open | accompaniment, stems |
| MDB-melody-synth, MIR-1K, MedleyDB melody, iKala, Molina, GTSinger, M4Singer, Opencpop | restricted, gone or wrong domain | not used |

## 2026-12 result (step 23, 2026-12-17)

Reports: `services/ml/eval/results/p2v/2026-12-17.md` (held-out, every chain) and `2026-12-17-trackers.md`. Harness: `services/ml/eval/p2v.py`. Time budget: +30 % of a song's analysis (+17 s on a 222 s song).

**Test set.** `solo-band`: Vocadito (40 solo singers) over a MUSDB18-HQ test band at an even level or 6 LU under it; conditions clean / separated stem / mixture; f0 and notes (annotator 1; annotator 2 is the ceiling). `real-pop`: the 61 of 100 MIR-ST500 test songs that still download, the 30 s window with the most reference notes. Odd ids are the `fit` split (every choice made there), even ids the `report` split. MIR-ST500's labels lead today's YouTube audio by 50–70 ms, so the real-pop references are moved 50 ms later (`ST500_LEAD_S`); without the move the ranking is the same and real-pop onset F1 is 0.10 (curve notes) to 0.25 (GAME) lower. Not built: karaoke lead/backing tag, owner-library tier. No public set labels rap or spoken delivery.

**Pitch curve** (Vocadito, 20 fit excerpts, each tracker at its best threshold; RPA stem / OA stem / OA mixture):

| Tracker | RPA stem | OA stem | OA mixture | s / 30 s |
|---|---:|---:|---:|---:|
| **RMVPE** (CUDA) | 0.976 | **0.935** | **0.843** | 0.2–0.5 |
| PESTO | 0.977 | 0.931 | 0.585 | 0.9 |
| SwiftF0 | 0.970 | 0.925 | 0.743 | 0.2 |
| FCPE | 0.977 | 0.922 | 0.574 | 4.5 |
| CREPE full | 0.978 | 0.902 | 0.710 | 31 |
| pYIN | 0.958 | 0.852 | 0.379 | 0.9 |

On a stem the neural trackers are within 0.002 RPA of each other; RMVPE has the fewest false voicings (0.075 vs 0.11–0.15) and is the only one that still reads the voice in a full mix, which is what runs when separation fails. Shipped: RMVPE, 10 ms hop, voicing on at 0.5, off at 0.3 (0.7 gains 0.007 accuracy and loses 2 points of voicing recall; a dropped phrase end hurts a singer more than a few extra frames).

**Notes** (fit split, separated stem; onset / onset+pitch / onset+pitch+offset F1):

| Chain | solo-band | real-pop |
|---|---|---|
| Basic Pitch (before) | 0.544 / 0.468 / 0.286 | 0.478 / 0.374 / 0.204 |
| Curve alone (`notes: curve`) | **0.779 / 0.638 / 0.516** | 0.589 / 0.397 / 0.226 |
| GAME boundaries, curve pitch | 0.753 / 0.611 / 0.458 | 0.799 / 0.656 / 0.487 |
| **GAME boundaries, GAME pitch (shipped)** | 0.756 / 0.592 / 0.439 | **0.800 / 0.707 / 0.531** |
| second annotator | 0.809 / 0.714 / 0.613 | |

- Shipped: `sung` with `notes: game`. Real separated pop is what the product gets, and there GAME's boundaries take onset F1 from 0.48 to 0.80; the curve alone cannot find the syllables of a legato pop line. On a solo singer the curve alone is a little better, so `notes: curve` stays in the code.
- GAME's pitch beats the curve's median on real pop (+0.05 onset+pitch) and loses 0.02 on the solo singer; `pitch: game_sure` (see `2026-12-17-transcription-candidates.md`) resolved this.
- GAME notes end at the next boundary: ending each where the curve's voicing ends took onset+pitch+offset 0.30 → 0.37 (solo), and moving each note 20 ms earlier (GAME places it ~2 frames late) to 0.46 (`shift_ms: -20`).
- Losers: Basic Pitch's monophony pass; tuning offset before rounding; "late"/"mode" pitch read-outs; four GAME refinement steps instead of eight; GAME on a solo singer's unseparated mixture (0.54 vs the curve's 0.71).
- Held out (`report` split, stem): real-pop 0.730 / 0.646 / 0.437 (Basic Pitch 0.454 / 0.367 / 0.173), solo-band 0.768 / 0.600 / 0.457 (0.582 / 0.507 / 0.334); no overlapping notes (Basic Pitch: 15 % of sounding frames on real pop).
- GAME is not deterministic: its boundary model samples noise inside the ONNX graph (`RandomUniformLike` in `segmenter.onnx`); 13 of 13 items differed between two runs. A tier mean has a run-to-run standard deviation of 0.006 (solo, 20 items) and 0.003 (real pop, 30 items); a candidate that changes boundaries must clear that, one that keeps them is compared on shared draws (`eval/p2v_vote.py`).

**Confidence.** The first score (mean voicing × voiced share × pitch agreement) did not separate right from wrong (AUROC 0.51). Shipped: a logistic over four curve signals under the note (share of frames within half a semitone of its pitch, distance of the curve's median from its pitch, how quiet the voice was in the 50 ms before, share of voiced frames; `sung.boundary_confidence`), held-out AUROC 0.68 (solo 0.75, real pop 0.65), isotonic calibration on the fit split (`config/calibration/rmvpe@rvc-20230718.vocals.json`), bands 0.7 / 0.5. Held-out ECE 0.04 (solo), 0.10 (real pop) vs Basic Pitch 0.11 / 0.29. A song whose mean confidence is under 0.55 opens on its chords (`views.yaml`); 2 of 120 fit and 3 of 122 held-out items fall below it, none with COnP ≥ 0.6.

**Separation.** BS-Roformer-SW's vocals against the Kim Mel-Band head, same notes chain: 0.725 / 0.644 / 0.443 vs 0.730 / 0.646 / 0.437 on real pop, 0.765 / 0.583 / 0.433 vs 0.768 / 0.600 / 0.457 on solo. A tie; no karaoke pass added.

**Time and size.** `notes.vocals` takes ~2.1 s per 30 s on the RTX 3060 (RMVPE on CUDA, GAME ONNX on four CPU threads): +13 s on a 222 s song, inside the ceiling. The artefact with the curve is 1.2 KB per second as JSON (0.29 MB for four minutes), under the 1 MB at which 05 moves it to a binary format.

## Implications
- Vocal practice view: a real-time mic f0 curve (SwiftF0 or PESTO, on-device) over the song's vocal f0 (RMVPE on the server) and target notes. Comparing two curves avoids depending on fragile note segmentation.
- Run separation once and reuse the vocal stem for pitch, lyrics ASR and range.

## Open questions
- Word-alignment error of WhisperX on sung vocals (evaluate on Jam-ALT or MUSDB-ALT).
- On-device latency of the live mic loop (<50 ms target) on mid-range Android.
