---
title: Evaluation harness and prototypes
---

# Evaluation harness and prototypes

The shared harness (`services/ml/eval/`) and the prototypes that decide model choices and quality gates. Paths below are relative to `services/ml/` (`eval/…`) or `services/ml/eval/` (`results/…`).

- Write a gate down before the run.
- Reports go to `results/<prototype>/<date>.md` (with a `.csv`) and carry git sha, model refs, dataset ids and the metric variant. Results folders keep the newest runs only: read the latest file of a suite.
- Delete the script of a finished experiment with a dated note in its report; git keeps it.
- Only open models. Any public dataset or the owner's library may be used for evaluation and fine-tuning (`25-personal-mode.md`). The owner is the only rater.
- Datasets live under `~/datasets` and are never committed.
- No owned, licensed set exists, so every gate runs on public material and is partly in-sample for models trained on the same data. Each report states which tiers are in-sample.

**Gap:** no results file postdates commit 281b4e2a (2027-01-01), which retunes bass, piano, vocals and chords to the recording's own pitch, drops bass notes from the guitar tab and removes the bass octave pass; its own figures are only in comments in `config/notes.personal.yaml`. The guitar, bass, piano and vocals figures below are from before it, as are `eval/regression.baseline.json` (2026-12-23) and the newest regression report (`results/regression/2026-12-16.md`). Intended: run `pnpm eval:regression` on the GPU machine and commit its report.

## 1. Harness components (`services/ml/eval/`)
`splitune-eval` is a uv workspace member (`eval/src/splitune_eval/`, tests in `eval/tests/`). The prototype scripts `eval/p*.py` sit beside it; `--help` lists their commands.

- **Test sets** (`eval/sets/<id>.yaml`) need `licence` and `provenance`; loading fails without them.
- **We test what we ship:** `splitune-eval predict` and the prototypes run the shipped stage code in-process, and tab metrics run music-core's CLI. Never reimplement a stage.
- **Reports** always name the metric variant (uSDR vs cSDR, onset vs onset+offset F1, WCSR vocabulary).
- **Intervals** are 95 % from 2000 item resamples. A candidate shows its paired difference to the baseline; the difference is marked when the interval excludes 0.
- **Codec simulator:** round trip at −14 LUFS, 44.1 kHz stereo; more conditions in `splitune_eval.variants`.
- **Listening app** (`apps/listening`) binds to localhost only, because it has no login. Raters see opaque tokens and a per-rater shuffle, never the system's name. Results go to the Postgres schema `listening`, outside the product migrations.

**Metrics:**
- Beats: `mir_eval.beat` (F ±70 ms, first 5 s trimmed) and downbeat F.
- Notes: onset F1 and onset+offset F1 (50 ms, 50 cents, offset 20 % / 50 ms).
- Chords: `mir_eval.chord` WCSR (majmin, majmin_inv, sevenths, root, mirex). Melody: `mir_eval.melody`.
- Separation (`splitune_eval.scoring`): uSDR, SI-SDR, SI-SAR, a self-contained cSDR, bleedless and fullness.
- A reference below −40 dB versus the mixture or −60 dBFS RMS is **silent**: left out of every SDR-family aggregate and scored as leakage (estimate energy versus mixture, dB), with the count per cell.
- Read bleedless and fullness as medians over many clips. They floor each mel spectrogram 80 dB below its own peak, so single clips swing by tens of points for a tiny level change.

## 2. Test material
Sets are public or derived; their audio is built locally. Choose items without model feedback where possible. MoisesDB comes from a signed zip link in the git-ignored `.env` (`MOISESDB_URL`).

## 3. Prototypes
Each names its script, gate, result and the decision it drives. "Held out" means not used to tune or calibrate the chain.

### P1. Separation: models on MUSDB18-HQ and MoisesDB windows
- **Run:** `eval/p1*.py`, `eval/sep_matrix.py` (robustness), `services/ml/scripts/bench_separation.py` (speed). Use set `musdb18hq-p1-v2`, not the older `musdb18hq-p1`.
- **Eval-only models** are in `eval/separation.eval.yaml`, never for the stages or the regression suite. An entry may not shadow a map model. `base: <map model>` copies one, so it follows the current map.
- Listening decides guitar and piano on MUSDB, which has no references for them; metrics rank the rest.
- **Evidence:** `results/p1/`, `results/sep-robust/`, `results/sep-improve/`, `results/all-stems/`, `results/song-level/`. Findings: "Separation evidence" below.

### P2. Transcription on stems vs mixture
- **Run:** `eval/p2.py`: GuitarSet and MAESTRO under MUSDB18-HQ bands, BabySlakh windows; conditions `clean` (ceiling), BS-Roformer-SW `stem` (production path), `mixture`. Fit / held-out: GuitarSet players 00–02 / 03–05, BabySlakh tracks 1–10 / 11–20.
- **Gate** (per instrument, `views.yaml` `quality_gate`): stem ≥ mixture, and onset F1 ≥ 0.70 for guitar and bass, ≥ 0.80 for piano in a band. `fail` → `chords_only` with `quality_gate_failed`.
- **Result** (onset F1 on the stem):
  - Bass on BabySlakh: `kong` 0.953, Basic Pitch 0.811 (`results/p2/2026-12-17.md`).
  - Piano on MAESTRO: Transkun 0.946, YourMT3+ 0.900, Basic Pitch 0.645. Transkun on BabySlakh: 0.835 acoustic only, 0.676 with electric piano (`results/p2/2026-10-23.md`).
  - Guitar is decided by P2g.
- **Slakh bass octave:** most BabySlakh bass patches sound an octave below their MIDI, which makes a right model look broken. `rendered_octave` corrects the references from the energy share at odd multiples of f0/2 (median ≥ 0.3 → −12).
- **Calibration:** isotonic on the stem notes of the fit split; ECE is measured on the held-out split.

### P2b. Bass on real recordings
- **Run:** `eval/p2b.py`. **Gate:** P2's; `quality_gate.bass: pass`. No per-song confidence floor for bass.
- **Result** (`results/p2b/2026-12-17-candidates.md`, held-out real electric bass, onset F1 stem / clean): `kong` (trained on FiloBass) 0.80 / 0.87. **Shipped: `kong`.**
- **Lost:** Basic Pitch 0.63 / 0.67 with tuned thresholds, 0.51 / 0.51 with defaults; YourMT3+ 0.52 / 0.68.

### P2g. Guitar end to end
- **Run:** `eval/p2g.py`, `eval/p2g_fl.py`; set `p2g-guitar` (128 items), audio to tab through the shipped chain.
- **Tiers,** reported apart: GuitarSet (player 05 is the fair held-out number), Guitar-TECHS (out of sample for every model), IDMT-SMT-Guitar. The `hard` band has drums, bass, vocals, keys and synths.
- **Gate:** P2's; `quality_gate.guitar: pass`.
- **Result** (`results/p2g/2026-12-18-guitar-fl.md`, held-out hard-band stems: GuitarSet player 05 / Guitar-TECHS / IDMT). **Shipped: `gfl`**, guitar-fl CRNN notes with Guitab E25 string cues. Amp-miked electric guitar (Guitar-TECHS) remains the ceiling.

| Chain | Onset F1 | Tab F1 `easiest` |
|---|---|---|
| `gfl` | 0.888 / 0.600 / 0.811 | 0.727 / 0.407 / 0.371 |
| Guitab's own notes | 0.867 / 0.503 / 0.749 | 0.708 / 0.322 / 0.350 |

- **Lost:**
  - YourMT3+: behind on every tier; its program filter is not the cause.
  - Fine-tuning Guitab on separated stems: gains on GuitarSet, loses out of sample, also with no shared player or guitar.
  - Basic Pitch decoding sweeps: within noise.
  - Guitab E19 alone or averaged with E25: loses onset or offset F1, no sure Tab F1 gain (`results/p2g/2026-11-06-step27.md`).
  - Separators other than BS-Roformer-SW: behind on every source in onset F1 and guitar uSDR on the hard band.
  - A two-guitar split: ≤ 0.07 Tab F1.
- **Known miss:** vibrato items at onset F1 0 are sustained low-string notes the separator puts in the bass stem.
- **GPU note:** the RTX 3060 PC crashed with `VIDEO_TDR_FAILURE` under sustained CUDA load. Set a 129 W power limit for long runs.

### P2p. Piano
- **Run:** `eval/p2p.py`; set `p2p` (48 excerpts of 30 s), tiers reported apart. Condition `chosen` is what the chain picks.
- **Shipped chain:** solo check → `transkun_pop` on the mixture; else Transkun on the stem; YourMT3+ on a mixture without a stem; PM2S hands.
- **Result** (`results/p2p/2026-12-17-acc-baseline.md`, onset F1 on `chosen`): 0.931 real-solo, 0.960 real-band, 0.957 pop-solo, 0.877 pop-band. Held-out ECE 0.007. Solo check: 24 of 24 solo items caught, 0 of 57 band items.
- **Gate:** P2's; `quality_gate.piano: pass`. Per-song `min_confidence_mean.piano: 0.80` (owner, 2026-10-25): on P2p it gated 4 of 81 songs, mean onset F1 0.516.
- **Lost:** `splitHands` 0.885 against PM2S 0.927 on ASAP. `transkun_pop` on separated band stems: 0.789 against Transkun's 0.813 on `legacy` (comment in `services/ml/config/notes.personal.yaml`), so only the solo bypass uses it.
- **Caveats:** rendered acoustic solo pianos are near trivial and Slakh bands separate easily. The hard cells are dense (0.868) or doubled (0.767) bands and the mixture fallback.

### P2d. Drums
- **Run:** `eval/p2d.py`; set `p2d` (42 of 48 excerpts built; the 6 `real-electronic` items are not, their audio is a paid album).
- **Shipped:** ADTOF Frame_RNN on the drum stem at −17 dBFS RMS, per-class thresholds, confidence = margin over the threshold (held-out ECE 0.295 → 0.021).
- **Gate (owner, 2026-10-29):** item-mean onset F1 (±50 ms) on the chosen input ≥ 0.80; `quality_gate.drums: pass`. `min_confidence_mean.drums: 0.75`.
- **Result** (`results/p2d/2026-12-17-acc-baseline.md`): item mean 0.840, 0.813 on the `test` half. Both are partly in-sample, because the thresholds were tuned on all 42 items. Quote the cross-validated 0.826, against 0.793 with the published thresholds.
- **Weak spots** (onset F1): brushes 0.68, swing 0.67, phone 0.68. Toms and cymbals are always `approximate`. Exact bar patterns: 0.16–0.37 outside solo loops.
- **Lost:**
  - ADT_STR: 0.693 against 0.813 held out.
  - YourMT3+ ensembles: +0.009 for ~8 s per 30 s and 14 GB.
  - htdemucs drum stems, shared threshold offsets, per-class logistic confidence, a solo bypass: not better (`results/p2d/2026-10-28-phases.md`).
- **Not run:** fine-tuning. Splitting the drum stem into kit pieces is not planned; its measurements are on branch `impl/30-drum-kit-pieces` (12f6823).

### P2v. Sung melody
- **Run:** `eval/p2v.py`; set `p2v`, two tiers: real pop (61 MIR-ST500 songs; note references moved 50 ms later, `ST500_LEAD_S`) and solo (40 Vocadito singers over a MUSDB band). Odd ids `fit`, even ids `report`.
- **Gate (owner, 2026-12-17):** held-out **onset-only** F1 ≥ 0.70 on both tiers; `quality_gate.vocals: pass`. It is not 0.80, because a sung note has no attack: Vocadito's two annotators agree at 0.825 (0.733 with pitch). `min_confidence_mean.vocals: 0.55` gates 3 of 122 held-out items, none with onset+pitch F1 of 0.6 or more.
- **Result** (`results/p2v/2026-12-17-pitch-rule-final.md`, on BS-Roformer-SW's vocals). **Shipped: RMVPE curve + GAME notes.** The Kim separation head ties with SW's vocals.

| Chain | Onset / onset+pitch / +offset F1, real pop | Solo tier |
|---|---|---|
| RMVPE + GAME | 0.725 / 0.643 / 0.438 | 0.766 / 0.607 / 0.461 |
| Basic Pitch | 0.454 / 0.367 / 0.173 | 0.582 / 0.507 / 0.334 |

- **Not done:** a rap or spoken-word tier, the owner-library tier, phrase agreement.

### P3. Fret assignment (DP) on GuitarSet
- **Run:** `eval/p3_guitarset.py`: GuitarSet ground-truth notes → `music-core` DP.
- **Gate:** ≥ 0.90 string/fret agreement and 100 % span compliance. **It failed: 0.789 agreement**, 100 % span compliance (`results/p3/2026-10-20.md`).
- The app ships the DP and lets the learner choose "Easiest" or "Like the recording". Strategy, weights and what lost: `07-music-algorithms.md` §5.

### P4. End-to-end latency on the worker
**Targets** for a 4-min song: full analysis ≤ 3 min, beat grid ≤ 15 s. Measure with `services/ml/scripts/bench_stages.py` (GPU seconds per stage, peak VRAM). Timings per step: `docs/progress-log.md`.

### P5. Live mic pitch on phones (open step s20)
- SwiftF0 and PESTO via ONNX Runtime Web in mobile Safari and Chrome Android, on an iPhone 15-class and a mid-range Android: sung scales, guitar single notes, bass open strings, in a quiet room and with the backing track aloud.
- **Gate:** mic-to-display < 50 ms, RPA ≥ 90 % for voice and guitar, bass E1 tracked by at least one tracker. SwiftF0's floor is 46.9 Hz, so expect CREPE-tiny or pYIN for E1.
- Also record `AudioContext.baseLatency` / `outputLatency`, loopback input latency and CPU %.

### P6. Chords on mixture vs no-drums stem
- **Run:** `eval/p6.py`: 60 GuitarSet comping excerpts + MUSDB drums. The reference for the gate is the lead sheet (instructed chords).
- **Gate:** majmin ≥ 0.75 on the best input. **Result** (`results/p6/2026-10-21.md`): passed with BTC (original weights), sevenths, on no-drums: 0.770. Key from music-core over its chords: 0.88, against madmom's key CNN 0.715.
- **Lost:**
  - madmom's CNN: 0.787, but the paired difference (0.018, SE 0.016) is within noise and it decodes no sevenths.
  - consonance-ACE: ≤ 0.585. The port was checked against upstream, so the gap is the model on this material. Both ports are removed.
  - Equal shares of mixture and no-drums: worse than no-drums alone for every model. P8 later set the mixture's share to 0.25.
- **Full band mixes** (`eval/chords_full.py`, `results/p6/2026-12-23-full-mix.md`, 24 Slakh songs against the triads of their MIDI): majmin 0.758, measured before P8's settings and before `btc_cl`. The bass-root prior neither helps nor hurts (weight 0: +0.001; weight 1: −0.020). `change_penalty` 1.5 gains nothing sure (+0.007) and 6 loses 0.042. So both stay.
- The recognizer's scores are not calibrated, so the app gives no "wrong about 1 time in N" for chords.
- **Gap:** the shipped recognizer is `btc_cl` (ChordMini's weights for the same network), but no results file records its comparison with `btc`. The only record is a comment in `services/ml/config/chords.personal.yaml` (on the mix, majmin / sevenths: +0.023 / +0.039 on 180 GuitarSet excerpts, +0.014 / +0.024 on 40 POP909 songs, +0.037 / +0.033 on 51 IDMT-SMT-Guitar pieces). Intended: a report in `results/p6/`.

### P8. Chords to arrange a part from, and recorded wind and string parts
Would a new instrument be good enough? Marks, method and decision: `docs/audits/new-instruments.md`.
- **Chords** (`eval/p8.py`): 120 GuitarSet comping excerpts, 51 IDMT-SMT-Guitar pieces under MUSDB drums, 40 POP909 songs rendered as a band. **Gate:** majmin ≥ 0.75 on each. **Result** (`results/p8/2026-12-27-chords-2.md`, `btc`): 0.736, 0.673 and 0.885, so a ukulele part made from the chords is **rejected**. All three sets are used up for this question.
- **Recorded parts** (`eval/recorded_parts.py`): saxophone, brass, strings and flute through Mega-53 on 62 Slakh windows. **Gate:** note F1 ≥ 0.70 on the separated part. **Result** (`results/p8/2026-12-27-recorded.md`): at best 0.50 (saxophone), **rejected**.
- **Shipped from it:** `mixture_weight`, `no_chord_weight` and `key_weight`, tuned on GuitarSet progression 1. Effect (`eval/chords_compare.py`, `results/p8/2026-12-27-chords-before-after.md`): GuitarSet majmin +0.015 and sevenths +0.036; POP909, IDMT and Slakh unchanged within their intervals.

### Beats. The grid on full songs
- **Run:** `eval/beats.py`, scores in `splitune_eval.beat_grid`. Only its `cache` command needs the GPU.
- Songs without a beat map score steadiness only: share of time at half or double tempo, share of odd-length bars.
- **Beat maps that are not one:** in BabySlakh songs 09, 12, 13 and 20 and Slakh song 01903 the notes do not sit on the MIDI's own beats. Use the scores without them.
- **Result** (`results/beats/2026-12-23-full-songs.md`, raw peaks → shipped path):

| Set | Beat F | CMLt | Downbeat F | Half/double | Odd bars |
|---|---|---|---|---|---|
| BabySlakh, usable maps | 0.944 → 0.967 | 0.853 → 0.925 | 0.821 → 0.841 | 5.0 % → 0 | 20.8 % → 0 |
| Slakh test | | 0.773 → 0.837 | 0.881 → 0.874 | | |
| GuitarSet comping | 0.944 → 0.940 | | 0.882 → 0.904 | | |

- **Not known:** beat accuracy on real studio songs (no labelled set here), and compound meters: no pop or band song here is labelled 6/8 or 12/8.

### P7. Time-stretch listening test
Not run. 10 clips × {Signalsmith, Rubber Band R3, AVAudioUnitTimePitch, Chromium WSOLA, Sonic} × {0.5×, 0.75×} × {full mix, guitar stem, drum stem}, and Signalsmith's CPU in Safari on iPhone and Chrome on a mid-range Android with 4 stems and one stretcher. **Pass:** Signalsmith median within 0.5 of R3 at 0.5×, and CPU within the budget in `11-audio-engine.md`.

## Separation evidence
Explains the model map in `services/ml/config/separation.personal.yaml` (`06` §4). Measured on the Windows PC (RTX 3060, CUDA). Absolute numbers may be in-sample for every checkpoint but htdemucs_ft.
- **Models:** BS-Roformer-SW leads guitar (MoisesDB median uSDR 11.75 dB, htdemucs_6s 7.62) and piano (6.39, htdemucs_6s 1.58), and bass and drums on MUSDB, in every condition.
- **Vocals** are SW's own output. Against the eval-only Kim vocals head its paired median uSDR is −0.06 to +0.44 dB over MUSDB and MoisesDB (`results/sep-improve/2026-11-08-vocals.md`), so vocals get no second run. Listening has not confirmed it (`29` open questions).
- **Robustness** (`results/sep-robust/`): codecs and 48 kHz cost ≤ 1 dB uSDR; the hardest limiter (`limit-XL`, −6 LUFS) costs SW 0.8–2.7 dB. No condition drops onset or Tab F1 by more than 0.05 on any P2g tier.
- **Loud masters** (`results/sep-improve/2026-11-08-loud.md`): with audio-separator's rescaling and 24-bit clipping of stems, `mixture − stem` loses 1.1–7.2 dB, so `separate` avoids both. Clipping in the decoded mixture does not matter (≤ 0.005 dB per stem), so the decode cache stays 24-bit FLAC. RoFormers ignore input level, so pre-gain is pointless.
- **Seams and windows** (`results/sep-improve/2026-11-08-chunk.md`): SW's 13.35 s windows in 11.5 s steps gain 0.02 to 0.18 dB over abutting 9.3 s windows on all five instruments, and cut the bass seam from 1.00 to 0.47 dB, at 1.09× time. Demucs `shifts: 1` loses ≤ 0.1 dB against 2 at half the time.
- **Autocast** (`results/sep-improve/2026-11-08-autocast.md`; fp16, CUDA only): full-song time 0.42–0.49× fp32, median uSDR change +0.00 dB, bit-identical repeats. MPS and CPU stay fp32 until measured there.
- **Keys fallback** (`results/sep-improve/2026-11-08-keys.md`): SW outputs no piano on windows whose keys are synths and organs. Mega-53 keys + synth lifts those 3 MoisesDB windows from 0 to a median 4.46 dB, and scores 6.08 dB out of sample (Slakh). The tagger condition (`present_prob` ≥ 0.03) fires on those 3 and on none of the 15 windows without keys.
- **Solo check** (`results/song-level/2026-11-29-solo-check.md`): on htdemucs_6s solo and band excerpts are 11.2 dB apart; on SW's own outputs only 0.8 dB, so a check without the extra model is not shipped.
- **Full songs** (`results/p1/2026-11-07-fullsong.md`): whole-song uSDR runs 0–0.8 dB below the same model's 30 s window score. RoFormers are bit-identical across runs; Demucs is not (random shift), so the regression suite seeds it.
- **Lost:**
  - Shift averaging on SW: 3 shifts give +0.17 dB on bass at 2.9× time (`results/sep-improve/2026-11-08-shifts.md`).
  - Ensembles: not adopted.
- **Waiting for listening:** the vocal heads Leap v1 and anvuew ft1 beat Kim by 0.47 to 0.60 dB, but meet the time limit only with abutting windows (`results/sep-improve/2026-11-08-vocals.md`).

## 4. Regression suite
`pnpm eval:regression` (`uv run --no-sync splitune-eval regress [--update-baseline] [--smoke]`) runs `eval/regression.yaml` against `eval/regression.baseline.json` and exits 1 on a breach. `--only beats notes/guitar` runs some of its parts. Run it after any change to a stage, its config, the audio-separator or torch pins, or weights.
- **Content:** separation on MUSDB and MoisesDB windows, held-out clips in a band for each part, 4 Slakh songs for chords, 5 BabySlakh mixes for beats, and the seam ratio on one full song, all through the shipped stages. A part whose clips are absent is skipped and keeps its baseline values, so check what ran.
- **Tolerances** are in `eval/regression.yaml` (onset F1 −0.02, chords −0.03, beat F −0.02, uSDR −0.5 dB, time ×1.25). Do not tighten bleedless before it has more windows or a band limit: single codec clips jump by tens of points.
- `--smoke` (CPU, 8 s of one clip, htdemucs_6s, time not compared) runs inside `pytest` and skips without weights or data.
- The clips are few: the suite says that something moved; the owning prototype's gate says whether it is better.
- **Real songs, end to end:** `apps/web/scripts/real-songs.mjs upload` then `check` adds songs through the running app. It fails when a file is missing, a part is empty or runaway, or a song analysed before is separated again. Run it by hand after a change to the chain; it needs `pnpm dev:all` and your own audio files.

## Open questions
- A model with no per-note score reports `confidence_raw` 1.0 and a one-knot table; better calibration needs per-instrument labelled notes.
- Piano, drums and vocals have no tier built from the owner's own songs.
