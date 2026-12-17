# Prototype 2p — piano on pop material (2026-12-17, acc-baseline)

git `023874c+dirty` · Transkun `2.0.1` · separator per chain · mir_eval 0.8.2: onset ±50 ms / ±50 cents; offsets ±max(50 ms, 20 % of duration) against key-release (`key`) and sustain-pedal-extended (`pedal`) references; velocity per mir_eval transcription_velocity; pitch-class = octaves folded · stem uSDR = piano stem vs the clean piano (band items) · s / 30 s = wall time of separation (stem inputs) + notes.piano on this PC (RTX 3060, CUDA), per 30 s of audio.

Tiers are reported apart; `legacy` is P2's MAESTRO + MUSDB band and BabySlakh items (key-release references only). `clean` and `mixture` inputs reach notes.piano without a stem, so a chain with a mixture transcriber (`final`: YourMT3+) transcribes them with it; `chosen` is what an analysis does.

## final: by tier and condition

| tier / condition | items | onset F1 | P | R | on+off F1 (key) | on+off F1 (pedal) | on+off+vel F1 | pitch-class F1 | stem uSDR dB | off-grid share | s / 30 s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| real-solo / clean | 12 | 0.828 | 0.834 | 0.825 | 0.409 | 0.550 | 0.153 | 0.836 | — | — | 5.086 |
| real-solo / stem | 12 | 0.928 | 0.948 | 0.911 | 0.631 | 0.381 | 0.493 | 0.929 | — | — | 5.077 |
| real-solo / mixture | 12 | 0.828 | 0.834 | 0.825 | 0.409 | 0.550 | 0.153 | 0.836 | — | — | 2.487 |
| real-solo / chosen | 12 | 0.931 | 0.958 | 0.907 | 0.679 | 0.469 | 0.474 | 0.931 | — | 0.143 | 4.684 |
| real-band / clean | 8 | 0.894 | 0.910 | 0.880 | 0.376 | 0.558 | 0.110 | 0.899 | — | — | 2.152 |
| real-band / stem | 8 | 0.960 | 0.967 | 0.953 | 0.625 | 0.344 | 0.516 | 0.961 | 21.394 | — | 5.086 |
| real-band / mixture | 8 | 0.624 | 0.646 | 0.604 | 0.266 | 0.355 | 0.089 | 0.639 | — | — | 2.178 |
| real-band / chosen | 8 | 0.960 | 0.967 | 0.953 | 0.625 | 0.344 | 0.516 | 0.961 | 21.394 | 0.160 | 7.172 |
| pop-solo / clean | 12 | 0.789 | 0.818 | 0.774 | 0.419 | 0.577 | 0.170 | 0.795 | — | — | 2.029 |
| pop-solo / stem | 12 | 0.850 | 0.882 | 0.823 | 0.537 | 0.539 | 0.364 | 0.863 | — | — | 4.934 |
| pop-solo / mixture | 12 | 0.789 | 0.818 | 0.774 | 0.419 | 0.577 | 0.170 | 0.795 | — | — | 2.016 |
| pop-solo / chosen | 12 | 0.957 | 0.964 | 0.951 | 0.717 | 0.746 | 0.473 | 0.958 | — | 0.025 | 4.224 |
| pop-band / clean | 16 | 0.874 | 0.887 | 0.865 | 0.781 | 0.792 | 0.319 | 0.878 | — | — | 1.951 |
| pop-band / stem | 16 | 0.877 | 0.908 | 0.857 | 0.638 | 0.631 | 0.391 | 0.893 | 12.285 | — | 4.956 |
| pop-band / mixture | 16 | 0.779 | 0.787 | 0.774 | 0.608 | 0.612 | 0.269 | 0.786 | — | — | 2.444 |
| pop-band / chosen | 16 | 0.877 | 0.908 | 0.857 | 0.638 | 0.631 | 0.392 | 0.893 | 12.285 | 0.036 | 6.877 |
| legacy / clean | 33 | 0.943 | 0.957 | 0.931 | 0.615 | 0.615 | — | 0.946 | — | — | 2.233 |
| legacy / stem | 33 | 0.869 | 0.909 | 0.856 | 0.552 | 0.552 | — | 0.875 | 10.995 | — | 2.194 |
| legacy / mixture | 33 | 0.876 | 0.897 | 0.861 | 0.512 | 0.512 | — | 0.890 | — | — | 2.518 |
| legacy / chosen | 33 | 0.869 | 0.909 | 0.856 | 0.552 | 0.552 | — | 0.875 | 10.995 | 0.088 | 4.241 |

## final: chosen input by tag (all new tiers)

| tag | items | onset F1 | P | R | on+off F1 (key) | on+off F1 (pedal) | on+off+vel F1 | pitch-class F1 | stem uSDR dB | off-grid share | s / 30 s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| acoustic | 38 | 0.920 | 0.942 | 0.904 | 0.628 | 0.508 | 0.446 | 0.927 | 15.839 | 0.102 | 5.776 |
| electric | 8 | 0.931 | 0.954 | 0.912 | 0.785 | 0.786 | 0.494 | 0.938 | 13.353 | 0.000 | 5.822 |
| keys | 2 | 0.970 | 0.955 | 0.986 | 0.906 | 0.923 | 0.443 | 0.970 | — | 0.003 | 4.110 |
| solo | 24 | 0.944 | 0.961 | 0.929 | 0.698 | 0.607 | 0.474 | 0.945 | — | 0.084 | 4.454 |
| band | 24 | 0.905 | 0.928 | 0.889 | 0.633 | 0.535 | 0.433 | 0.916 | 15.321 | 0.077 | 6.975 |
| sparse | 8 | 0.977 | 0.983 | 0.972 | 0.772 | 0.581 | 0.561 | 0.978 | 23.370 | 0.065 | 6.893 |
| dense | 16 | 0.868 | 0.900 | 0.848 | 0.564 | 0.513 | 0.369 | 0.885 | 11.297 | 0.084 | 7.017 |
| featured | 6 | 0.870 | 0.889 | 0.862 | 0.753 | 0.753 | 0.423 | 0.893 | 16.520 | 0.093 | 6.870 |
| buried | 2 | 0.985 | 0.976 | 0.993 | 0.845 | 0.845 | 0.521 | 0.985 | 23.545 | 0.000 | 6.797 |
| doubled | 3 | 0.767 | 0.817 | 0.739 | 0.582 | 0.582 | 0.424 | 0.814 | 11.166 | 0.000 | 6.822 |
| heavy-pedal | 4 | 0.938 | 0.953 | 0.928 | 0.399 | 0.466 | 0.312 | 0.943 | — | 0.032 | 4.082 |
| phone | 2 | 0.916 | 0.942 | 0.895 | 0.607 | 0.651 | 0.318 | 0.925 | — | 0.010 | 4.149 |
| room | 3 | 0.938 | 0.931 | 0.947 | 0.632 | 0.672 | 0.445 | 0.938 | — | 0.023 | 4.401 |
| off-a440 | 2 | 0.989 | 0.996 | 0.982 | 0.930 | 0.934 | 0.618 | 0.989 | — | 0.084 | 4.508 |
| slakh-native | 8 | 0.855 | 0.905 | 0.819 | 0.499 | 0.486 | 0.336 | 0.870 | 6.294 | 0.003 | 6.903 |

## final: calibration (chosen input, held-out notes)

ECE **0.007** over 8235 notes (precision 0.949)

| band | notes | share | precision |
|---|---|---|---|
| high ≥ 0.7 | 7862 | 0.955 | 0.965 |
| medium 0.4-0.7 | 262 | 0.032 | 0.695 |
| low < 0.4 | 111 | 0.013 | 0.405 |

| bin | notes | mean confidence | precision |
|---|---|---|---|
| 0.0-0.1 | 18 | 0.066 | 0.056 |
| 0.1-0.2 | 18 | 0.150 | 0.000 |
| 0.2-0.3 | 7 | 0.222 | 0.571 |
| 0.3-0.4 | 68 | 0.355 | 0.588 |
| 0.4-0.5 | 21 | 0.436 | 0.524 |
| 0.5-0.6 | 163 | 0.568 | 0.663 |
| 0.6-0.7 | 78 | 0.656 | 0.808 |
| 0.7-0.8 | 148 | 0.764 | 0.770 |
| 0.8-0.9 | 306 | 0.854 | 0.843 |
| 0.9-1.0 | 7408 | 0.973 | 0.974 |


## final: input choice

Solo check {'model': 'htdemucs_6s', 'threshold_db': -15.0} (drums + bass + vocals outputs vs mixture): recall 24 of 24 solo items; wrong bypasses on band items 0 of 57. Missed solos: none.

## Hands (vs ASAP score staves; staff, not physical hand)

| pieces | notes | splitHands | PM2S hand-part |
|---|---|---|---|
| all: 231 | 644613 | 0.881 | 0.912 |
| PM2S never trained on (its validation split): 21 | 62285 | 0.885 | 0.927 |

Per-item rows: `2026-12-17-acc-baseline.csv`. Command: `eval/p2p.py report --chain final --name acc-baseline`
