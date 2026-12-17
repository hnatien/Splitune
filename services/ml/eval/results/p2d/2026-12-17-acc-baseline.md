# Prototype 2d — drums (2026-12-17, acc-baseline)

git `023874c+dirty` · ADTOF `adtofAll_0-pt-85c192e` · YourMT3+ `mc13_256_g4_all_v7_mt3f_…` · separator per chain · device `cuda` (this PC: RTX 3060) · items built: {'real-mdb': 8, 'real-enst': 8, 'solo-drums': 4, 'rendered-band': 18, 'drum-machine': 4}.

Metrics: onset F1 / P / R per item, summed over the item's classes (mir_eval matching per class at ±50 ms, and ±30 ms), then the item mean per group; class-mean F1 averages the classes present in the reference. 3-class tiers (`real-electronic`, `solo-drums`) score kick, snare and hi-hat only. Bars: both sides through the shipped `quantizeDrumHits` (music-core CLI `quantize-drums`) on the beats stage's grid of the mixture; `bar exact` = share of bars whose (class, beat, tick) set matches the reference's exactly, `bar Jaccard` = mean per-bar overlap. Kit pieces: among class-matched hits, share whose kit piece matches (hi-hat open vs closed, crash vs ride, tom line). Time: wall seconds per 30 s of audio for notes.drums (and separation for stem inputs), cold model loads included once per run.

In-sample notes: YourMT3+ trained on ENST-Drums and Slakh (its `real-enst` row is in-sample); MDB, ENST and RBMA13 are test sets in ADTOF's paper. uSDR is scale-sensitive and MDB's drum-only track is not at the full mix's gain, so `real-mdb` uSDR is not a separation score. YourMT3+'s `stem` condition equals `chosen` and is not run twice.

## shipped: by tier and condition

| tier / condition | items | F1 ±50 | P | R | F1 ±30 | class-mean F1 | bar exact | bar Jaccard | approx. share |
|---|---|---|---|---|---|---|---|---|---|
| real-mdb / clean | 8 | 0.849 | 0.834 | 0.870 | 0.832 | 0.824 | 0.218 | 0.735 | 0.379 |
| real-mdb / stem | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |
| real-mdb / mixture | 8 | 0.798 | 0.770 | 0.841 | 0.767 | 0.803 | 0.119 | 0.665 | 0.356 |
| real-mdb / chosen | 8 | 0.854 | 0.845 | 0.873 | 0.815 | 0.843 | 0.241 | 0.725 | 0.395 |
| real-enst / clean | 8 | 0.811 | 0.812 | 0.813 | 0.804 | 0.704 | 0.130 | 0.678 | 0.488 |
| real-enst / stem | 8 | 0.795 | 0.821 | 0.775 | 0.790 | 0.653 | 0.159 | 0.665 | 0.505 |
| real-enst / mixture | 8 | 0.775 | 0.793 | 0.764 | 0.757 | 0.625 | 0.095 | 0.636 | 0.471 |
| real-enst / chosen | 8 | 0.795 | 0.821 | 0.775 | 0.790 | 0.653 | 0.159 | 0.665 | 0.505 |
| solo-drums / clean | 4 | 0.956 | 0.929 | 0.987 | 0.883 | 0.951 | 0.625 | 0.936 | 0.573 |
| solo-drums / stem | 4 | 0.956 | 0.929 | 0.987 | 0.883 | 0.951 | 0.625 | 0.936 | 0.573 |
| solo-drums / mixture | 4 | 0.956 | 0.929 | 0.987 | 0.883 | 0.951 | 0.625 | 0.936 | 0.573 |
| solo-drums / chosen | 4 | 0.956 | 0.929 | 0.987 | 0.883 | 0.951 | 0.625 | 0.936 | 0.573 |
| rendered-band / clean | 18 | 0.834 | 0.858 | 0.826 | 0.825 | 0.761 | 0.220 | 0.739 | 0.476 |
| rendered-band / stem | 18 | 0.818 | 0.866 | 0.791 | 0.806 | 0.727 | 0.163 | 0.719 | 0.473 |
| rendered-band / mixture | 18 | 0.778 | 0.797 | 0.774 | 0.764 | 0.697 | 0.088 | 0.668 | 0.481 |
| rendered-band / chosen | 18 | 0.818 | 0.866 | 0.791 | 0.806 | 0.727 | 0.163 | 0.719 | 0.473 |
| drum-machine / clean | 4 | 0.914 | 0.887 | 0.944 | 0.914 | 0.784 | 0.448 | 0.842 | 0.630 |
| drum-machine / stem | 4 | 0.888 | 0.862 | 0.917 | 0.888 | 0.813 | 0.372 | 0.798 | 0.615 |
| drum-machine / mixture | 4 | 0.776 | 0.751 | 0.806 | 0.775 | 0.719 | 0.388 | 0.708 | 0.598 |
| drum-machine / chosen | 4 | 0.888 | 0.862 | 0.917 | 0.888 | 0.813 | 0.372 | 0.798 | 0.615 |

## shipped: chosen input, all tiers and by label

| group | items | F1 ±50 | P | R | F1 ±30 | class-mean F1 | bar exact | bar Jaccard | approx. share |
|---|---|---|---|---|---|---|---|---|---|
| all (tier-mixed, item mean) | 42 | 0.840 | 0.859 | 0.834 | 0.820 | 0.764 | 0.241 | 0.738 | 0.487 |
| label: acoustic | 31 | 0.843 | 0.865 | 0.837 | 0.827 | 0.769 | 0.210 | 0.749 | 0.474 |
| label: ballad | 2 | 0.934 | 0.937 | 0.932 | 0.934 | 0.826 | 0.361 | 0.903 | 0.577 |
| label: dense | 8 | 0.915 | 0.926 | 0.910 | 0.898 | 0.824 | 0.376 | 0.833 | 0.525 |
| label: brushes | 5 | 0.676 | 0.764 | 0.612 | 0.664 | 0.516 | 0.047 | 0.463 | 0.400 |
| label: electronic | 6 | 0.921 | 0.902 | 0.943 | 0.899 | 0.873 | 0.510 | 0.856 | 0.627 |
| label: live-room | 23 | 0.819 | 0.820 | 0.828 | 0.802 | 0.723 | 0.195 | 0.694 | 0.472 |
| label: phone | 2 | 0.679 | 0.793 | 0.601 | 0.678 | 0.523 | 0.000 | 0.471 | 0.413 |
| label: swing | 6 | 0.668 | 0.748 | 0.609 | 0.642 | 0.538 | 0.044 | 0.448 | 0.403 |
| label: half-time | 5 | 0.866 | 0.852 | 0.892 | 0.840 | 0.702 | 0.203 | 0.749 | 0.528 |
| label: cymbal-wash | 6 | 0.788 | 0.855 | 0.738 | 0.748 | 0.677 | 0.174 | 0.636 | 0.324 |
| label: solo | 4 | 0.956 | 0.929 | 0.987 | 0.883 | 0.951 | 0.625 | 0.936 | 0.573 |

## shipped: F1 ±50 per class (chosen)

| tier | kick | snare | hihat | toms | cymbals |
|---|---|---|---|---|---|
| real-mdb | 0.927 | 0.827 | 0.799 | 0.619 | 0.649 |
| real-enst | 0.850 | 0.764 | 0.806 | 0.300 | 0.519 |
| solo-drums | 0.960 | 0.916 | 0.976 | — | — |
| rendered-band | 0.890 | 0.754 | 0.718 | 0.337 | 0.431 |
| drum-machine | 0.933 | 0.941 | 0.919 | 0.167 | 0.410 |

## shipped: kit pieces (chosen; tiers with kit-piece references)

| tier | hi-hat open/closed | crash/ride | tom line | approx. share |
|---|---|---|---|---|
| real-mdb | 0.769 (359) | 0.300 (30) | 0.286 (7) | 0.395 |
| real-enst | 0.867 (646) | 0.943 (35) | 0.286 (7) | 0.505 |
| solo-drums | — | — | — | 0.573 |
| rendered-band | 0.923 (1285) | 0.972 (246) | 0.000 (44) | 0.473 |
| drum-machine | — | — | — | 0.615 |

## shipped: quantized bars (chosen)

| tier | bar exact | bar Jaccard | residual-flag share | swing-bar share (est / ref) |
|---|---|---|---|---|
| real-mdb | 0.241 | 0.725 | 0.010 | 0.054 / 0.095 |
| real-enst | 0.159 | 0.665 | 0.006 | 0.098 / 0.144 |
| solo-drums | 0.625 | 0.936 | 0.011 | 0.000 / 0.000 |
| rendered-band | 0.163 | 0.719 | 0.022 | 0.041 / 0.021 |
| drum-machine | 0.372 | 0.798 | 0.010 | 0.103 / 0.123 |
| swing-labelled / straight items | — | — | — | 0.209 / 0.031 |

## shipped: calibration (chosen, all splits; raw = stage confidence)

| class | hits | precision | ECE |
|---|---|---|---|
| kick | 2244 | 0.903 | 0.045 |
| snare | 2327 | 0.821 | 0.037 |
| hihat | 3516 | 0.894 | 0.031 |
| toms | 141 | 0.418 | 0.412 |
| cymbals | 506 | 0.623 | 0.224 |

All classes: ECE 0.010.

| bin | notes | mean confidence | precision |
|---|---|---|---|
| 0.0-0.1 | 5 | 0.024 | 0.200 |
| 0.1-0.2 | 8 | 0.165 | 0.375 |
| 0.2-0.3 | 14 | 0.257 | 0.643 |
| 0.3-0.4 | 11 | 0.352 | 0.182 |
| 0.4-0.5 | 14 | 0.456 | 0.429 |
| 0.5-0.6 | 441 | 0.578 | 0.556 |
| 0.6-0.7 | 1112 | 0.647 | 0.648 |
| 0.7-0.8 | 788 | 0.747 | 0.758 |
| 0.8-0.9 | 825 | 0.874 | 0.839 |
| 0.9-1.0 | 5516 | 0.943 | 0.939 |


## shipped: time and separation

| tier | notes.drums s / 30 s (chosen) | separation s / 30 s | drum stem uSDR dB |
|---|---|---|---|
| real-mdb | 0.15 | 3.1 | -0.77 |
| real-enst | 0.12 | 3.0 | 17.82 |
| solo-drums | 0.16 | 2.1 | — |
| rendered-band | 0.14 | 2.9 | 13.61 |
| drum-machine | 0.13 | 3.0 | 20.95 |

