# Prototype 2d — drums (2026-12-17, remeasure)

git `d4584cc+dirty` · ADTOF `adtofAll_0-pt-85c192e` · YourMT3+ `mc13_256_g4_all_v7_mt3f_…` · separator per chain · device `cuda` (this PC: RTX 3060) · items built: {'real-mdb': 8}.

Metrics: onset F1 / P / R per item, summed over the item's classes (mir_eval matching per class at ±50 ms, and ±30 ms), then the item mean per group; class-mean F1 averages the classes present in the reference. 3-class tiers (`real-electronic`, `solo-drums`) score kick, snare and hi-hat only. Bars: both sides through the shipped `quantizeDrumHits` (music-core CLI `quantize-drums`) on the beats stage's grid of the mixture; `bar exact` = share of bars whose (class, beat, tick) set matches the reference's exactly, `bar Jaccard` = mean per-bar overlap. Kit pieces: among class-matched hits, share whose kit piece matches (hi-hat open vs closed, crash vs ride, tom line). Time: wall seconds per 30 s of audio for notes.drums (and separation for stem inputs), cold model loads included once per run.

In-sample notes: YourMT3+ trained on ENST-Drums and Slakh (its `real-enst` row is in-sample); MDB, ENST and RBMA13 are test sets in ADTOF's paper. uSDR is scale-sensitive and MDB's drum-only track is not at the full mix's gain, so `real-mdb` uSDR is not a separation score. YourMT3+'s `stem` condition equals `chosen` and is not run twice.

## shipped: by tier and condition

| tier / condition | items | F1 ±50 | P | R | F1 ±30 | class-mean F1 | bar exact | bar Jaccard | approx. share |
|---|---|---|---|---|---|---|---|---|---|
| real-mdb / clean | 8 | 0.849 | 0.834 | 0.870 | 0.832 | 0.824 | 0.218 | 0.735 | 0.379 |
| real-mdb / stem | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |
| real-mdb / mixture | 8 | 0.798 | 0.770 | 0.841 | 0.767 | 0.803 | 0.119 | 0.665 | 0.356 |
| real-mdb / chosen | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |

## shipped: chosen input, all tiers and by label

| group | items | F1 ±50 | P | R | F1 ±30 | class-mean F1 | bar exact | bar Jaccard | approx. share |
|---|---|---|---|---|---|---|---|---|---|
| all (tier-mixed, item mean) | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |
| label: acoustic | 5 | 0.889 | 0.849 | 0.941 | 0.864 | 0.906 | 0.278 | 0.793 | 0.415 |
| label: dense | 3 | 0.926 | 0.924 | 0.927 | 0.895 | 0.867 | 0.478 | 0.843 | 0.416 |
| label: brushes | 1 | 0.761 | 0.840 | 0.695 | 0.761 | 0.788 | 0.000 | 0.546 | 0.292 |
| label: live-room | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |
| label: swing | 2 | 0.716 | 0.780 | 0.662 | 0.662 | 0.712 | 0.014 | 0.513 | 0.347 |
| label: half-time | 1 | 0.831 | 0.787 | 0.881 | 0.730 | 0.744 | 0.133 | 0.624 | 0.383 |
| label: cymbal-wash | 3 | 0.830 | 0.852 | 0.811 | 0.766 | 0.755 | 0.321 | 0.697 | 0.400 |

## shipped: F1 ±50 per class (chosen)

| tier | kick | snare | hihat | toms | cymbals |
|---|---|---|---|---|---|
| real-mdb | 0.927 | 0.827 | 0.799 | 0.619 | 0.649 |

## shipped: kit pieces (chosen; tiers with kit-piece references)

| tier | hi-hat open/closed | crash/ride | tom line | approx. share |
|---|---|---|---|---|
| real-mdb | 0.769 (359) | 0.300 (30) | 0.286 (7) | 0.395 |

## shipped: quantized bars (chosen)

| tier | bar exact | bar Jaccard | residual-flag share | swing-bar share (est / ref) |
|---|---|---|---|---|
| real-mdb | 0.241 | 0.725 | 0.010 | 0.054 / 0.095 |
| swing-labelled / straight items | — | — | — | 0.050 / 0.056 |

## shipped: calibration (chosen, all splits; raw = stage confidence)

| class | hits | precision | ECE |
|---|---|---|---|
| kick | 417 | 0.918 | 0.040 |
| snare | 417 | 0.880 | 0.030 |
| hihat | 514 | 0.844 | 0.038 |
| toms | 9 | 0.778 | 0.233 |
| cymbals | 48 | 0.625 | 0.221 |

All classes: ECE 0.023.

| bin | notes | mean confidence | precision |
|---|---|---|---|
| 0.0-0.1 | 1 | 0.054 | 0.000 |
| 0.1-0.2 | 0 | 0.000 | 0.000 |
| 0.2-0.3 | 1 | 0.213 | 0.000 |
| 0.3-0.4 | 2 | 0.330 | 0.000 |
| 0.4-0.5 | 1 | 0.459 | 0.000 |
| 0.5-0.6 | 40 | 0.582 | 0.325 |
| 0.6-0.7 | 103 | 0.641 | 0.524 |
| 0.7-0.8 | 99 | 0.749 | 0.727 |
| 0.8-0.9 | 108 | 0.874 | 0.843 |
| 0.9-1.0 | 1050 | 0.946 | 0.944 |


## shipped: time and separation

| tier | notes.drums s / 30 s (chosen) | separation s / 30 s | drum stem uSDR dB |
|---|---|---|---|
| real-mdb | 0.15 | 3.1 | -0.77 |

