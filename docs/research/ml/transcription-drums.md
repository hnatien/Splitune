---
title: Automatic drum transcription (ADT) — models, datasets, classes, notation
---

# Automatic drum transcription (ADT)

## TL;DR
- Five classes work (kick / snare / hi-hat / toms / cymbals: ~0.75–0.89 F on real recordings MDB and ENST, ~0.60 on produced music RBMA13). At 18 classes the best model drops to 0.50–0.67 (STAR Drums, TISMIR 2025).
- Separation helps drums. Transcribe a separated drum stem, then optionally run a drum-kit separator (MDX23C DrumSep) to split crash vs ride and open vs closed hi-hat. Riley & Dixon (arXiv 2509.24853) got 7 classes out of a 5-class model this way and beat an 8-class baseline on MDB (0.84 vs 0.72) and ENST (0.76 vs 0.65).
- Velocity (ghost notes, accents) exists only in E-GMD-trained models (OaF-Drums, hFT, N2N), which are weaker on real music. Out of scope.
- Internally map to General MIDI percussion numbers so rendering and playback reuse standard tooling.

## 1. Metrics and classes
- Onset-only F-measure at ±50 ms per class (`mir_eval`); offsets are meaningless for drum hits.
- Class vocabularies differ by paper: 3 (kick, snare, hi-hat), 5 (adds toms, cymbals; ADTOF), 7/8 (open/closed hi-hat, crash/ride), 18 (STAR Drums).
- DTD = drum-only audio, DTM = drums in a mixture (harder: bass, guitar and vocals mask kick, snare and cymbals).

## 3. Models and reported results

Global F, ±50 ms, same CRNN trained on each dataset (STAR Drums paper):

| Training data | Classes | MDB | ENST | RBMA13 |
|---|---|---|---|---|
| Slakh | 5 | 0.68 | 0.72 | 0.48 |
| ADTOF-RGW | 5 | 0.78 | 0.75 | 0.60 |
| STAR Drums | 5 | 0.79 | 0.77 | 0.62 |
| STAR Drums | 18 | 0.67 | 0.66 | 0.50 |

Training-data domain dominates: ADTOF (real music) wins on MDB and IDMT (86.9 / 94.7 in the N2N paper), E-GMD-trained models win on E-GMD but score 70–75 on MDB.

Riley & Dixon: Demucs v4 isolates drums, ADTOF transcribes 5 classes, an MDX23C DrumSep model splits the kit, post-processing expands to 7 classes (kick, snare, closed HH, open HH, toms, crash, ride). 5-class 0.89 MDB, 0.85 ENST, 0.63 RBMA (original ADTOF 0.87 / 0.84 / 0.65). Code: `xavriley/adtof_plus_drum_transcription` (needs essentia).

YourMT3+: ENST DTM onset F1 87.27; MT3 70.31.

## 4. Mapping to drum notation
- Internal representation: GM percussion keys (36 kick, 38 snare, 42 closed HH, 46 open HH, 49 crash, 51 ride) plus velocity. Groove MIDI uses Roland TD-11 mappings that differ from GM.
- Notation: quantize onsets to the beat grid, assign staff positions and noteheads (x for cymbals and hi-hats), choose voices (hands up, feet down), write alphaTab drum tracks.
- A 5-class output forces a choice for "cymbals" and "toms": default cymbals to crash on downbeats and ride otherwise, toms to a single tom line, unless kit separation runs. Flag these as approximate in the UI (`approximate` on `DrumHit`).
- Hi-hat open/closed and crash/ride are unreliable: show them as suggestions. Beginners get their value from groove and timing, not cymbal identity.

## 5. Shipped and candidate transcribers (checked 2026-10-28)

| candidate | notes | verdict |
|---|---|---|
| **ADTOF-pytorch** (`xavriley/ADTOF-pytorch`) | `adtof_frame_rnn_pytorch_weights.pth`, 3.6 MB, a conversion of `Frame_RNN_adtofAll_0` (all ADTOF sets combined). 5 classes (BD 35, SD 38, TT 47, HH 42, CY+RD 49); 44.1 kHz mono, 100 fps, 84-band log filterbank. MDBDrums++ F 88.51 vs 88.74 for TF. CLI only accepts cuda/cpu, so MPS goes through the Python API | **Shipped baseline** (config thresholds in `notes.personal.yaml`) |
| ADT_STR (`Pierfrancesco/adt-str`) | 289 MB safetensors, CC-BY-SA-4.0, 26 GM-merged classes, velocity, drum stem only | Measured 2026-12-17: 0.693 vs 0.813 held out, lost |
| YourMT3+ | drums as program 128; repo evaluates only kick/snare/hi-hat; in-sample on ENST and Slakh | Reference row; supplies kit-piece GM notes itself |
| STAR Drums CRNN, N2N | no weights released (STAR is dataset only, 181 GB) | Out |
| Separate-and-Detect, Inverse Drum Machine, OaF-Drums, hFT, ADTLib, omnizart | far too slow, loops only, or E-GMD-only / unbenchmarked | Out |

## Kit separators (drum stem → kit pieces, for the 7-class expansion)

| checkpoint | stems | size | where |
|---|---|---|---|
| `MDX23C-DrumSep-aufr33-jarredou.ckpt` | kick, snare, toms, hh, ride, crash (SDR 14.5 / 9.8 / 10.6 / 3.2 / 6.1 cymbals) | 438 MB | python-audio-separator ≥ 0.47 model list (we pin 0.44.5; checkpoint and config download from its `model-configs` release either way) |
| `drumsep_5stems_mdx23c_jarredou.ckpt` (2025) | kick, snare, toms, hh, cymbals (16.7 / 11.5 / 12.3 / 4.0 / 6.4) | 438 MB | HF mirror `xavriley/source_separation_mirror` |
| `model_drumsep.th` (inagoy HDemucs) | kick, snare, cymbals, toms | 167 MB | MSST release v1.0.5 |

Only the 6-stem MDX23C gives crash vs ride; open/closed hi-hat comes from post-processing the hh stem. jarredou's GitHub releases 404; MVSep's better drumsep models are service-only.

## Drum stem from a mix
Drums SDR (multisong / MUSDB): htdemucs_ft 11.13 / 10.0; BS-Roformer (ZFTurbo) 11.29 / 11.61; SCNet XL IHF 11.58 / 11.81 (214 MB, MSST release v1.0.15). BS-Roformer-SW (first in the shipped chain) has no published drums score.

## Datasets for P2d (`services/ml/eval/p2d.py`)

| dataset | use | licence |
|---|---|---|
| MDB Drums | real drum stem + mix, 21 sub-classes | CC-BY-NC-SA-4.0 |
| ENST-Drums | real, 3 drummers, brushes/mallets/sticks (Zenodo 7432188) | CC-BY-NC-ND-4.0 |
| IDMT-SMT-Drums v2 | real + drum machine, 3 classes (Zenodo 7544164) | CC-BY-NC-ND-4.0 |
| RBMA13 | electronic/produced; annotations public, audio is a paid Bandcamp album | annotations research use |
| Groove MIDI (MIDI only) | exact references to render (swing, fills, brushes-style jazz, half-time) | CC-BY-4.0 |
| MUSDB18-HQ | accompaniment for rendered drums; drums SDR | research use |
| Slakh2100 test split (optional) | synthetic band drums | CC-BY-4.0 |

In-sample warnings: ADTOF-All's training sets (rhythm-game charts on commercial songs; MDB and ENST are its published test sets); YourMT3+ trained on ENST and Slakh; ADT_STR on synthesized Lakh. Reports label those rows.

## Open questions
- Velocity on real music: can velocity estimated from separated stems (Riley & Dixon) give usable ghost-note and accent marks?
