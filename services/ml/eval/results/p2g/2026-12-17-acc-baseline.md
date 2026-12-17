# Prototype 2g — guitar accuracy end to end (2026-12-17)

git `7cdbb46+dirty` · models: bs-roformer-sw BS-Roformer-SW, guitab-e25 1.1.1-e25 · notes: mir_eval 0.8.2 transcription: onset F1 (±50 ms, ±50 cents) and onset+offset F1 (offset ±max(50 ms, 20% of duration)); pitch-class F1 = onset F1 with octaves folded · tab: notes matched as for onset F1, then **TDR** = share of matched notes on the reference string and fret, **Tab F1** = notes with the right onset, pitch, string and fret (precision over all estimated notes, recall over all reference notes), pooled over items · tab through the shipped `buildTab` (`music-core` CLI, level `as_transcribed`), standard tuning unless a column says otherwise · beats: shipped beats stage on the clean guitar

Variants: `s27` = shipped + offsets extended at 0.2 + bends from 75 cents / 2 frames + down-tuning

## GuitarSet-derived (in-sample for Basic Pitch, YourMT3+)

| variant · condition | items | onset F1 | onset P | onset R | onset+offset F1 | pitch-class F1 | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|---|---|---|
| s27 · clean | 57 | 0.895 | 0.889 | 0.905 | 0.741 | 0.897 | 0.747 | 0.848 | 0.754 | 0.856 |
| s27 · stem.easy | 57 | 0.891 | 0.894 | 0.892 | 0.721 | 0.894 | 0.735 | 0.841 | 0.739 | 0.845 |
| s27 · stem.hard | 57 | 0.861 | 0.849 | 0.883 | 0.669 | 0.863 | 0.711 | 0.837 | 0.714 | 0.840 |
| s27 · mix.hard | 57 | 0.400 | 0.324 | 0.592 | 0.142 | 0.411 | 0.283 | 0.683 | 0.290 | 0.700 |

## other sources

| variant · condition | items | onset F1 | onset P | onset R | onset+offset F1 | pitch-class F1 | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|---|---|---|
| s27 · clean | 71 | 0.777 | 0.828 | 0.744 | 0.520 | 0.784 | 0.481 | 0.624 | 0.520 | 0.675 |
| s27 · stem.easy | 71 | 0.719 | 0.813 | 0.668 | 0.494 | 0.726 | 0.466 | 0.615 | 0.490 | 0.648 |
| s27 · stem.hard | 71 | 0.615 | 0.653 | 0.641 | 0.395 | 0.622 | 0.379 | 0.589 | 0.402 | 0.625 |
| s27 · mix.hard | 71 | 0.163 | 0.112 | 0.410 | 0.043 | 0.171 | 0.080 | 0.478 | 0.085 | 0.508 |

## Held-out tiers with 95 % intervals (stem.hard; item bootstrap, 2000 resamples)

Tab F1 / TDR use the tab production builds (the notes' tuning suggestion applied). Δ = paired difference to `s27` on the same items; ✓ = interval excludes 0.

### GuitarSet player 05

| variant | items | onset F1 | onset+offset F1 | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|
| s27 | 33 | 0.867 [0.836, 0.896] | 0.684 [0.633, 0.732] | 0.657 [0.508, 0.794] | 0.765 [0.595, 0.915] | 0.662 [0.512, 0.800] | 0.771 [0.599, 0.920] |

### Guitar-TECHS

| variant | items | onset F1 | onset+offset F1 | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|
| s27 | 24 | 0.503 [0.391, 0.614] | 0.305 [0.216, 0.395] | 0.348 [0.243, 0.454] | 0.606 [0.472, 0.732] | 0.361 [0.266, 0.457] | 0.628 [0.519, 0.741] |

### IDMT-SMT-Guitar

| variant | items | onset F1 | onset+offset F1 | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|
| s27 | 20 | 0.749 [0.689, 0.808] | 0.498 [0.439, 0.556] | 0.327 [0.250, 0.407] | 0.443 [0.357, 0.530] | 0.374 [0.299, 0.448] | 0.506 [0.421, 0.584] |

## By style (stem.hard; the sources column says which tier)

| variant | style | sources | items | onset F1 | onset P | onset R | Tab F1 easiest | TDR easiest | Tab F1 as_played | TDR as_played |
|---|---|---|---|---|---|---|---|---|---|---|
| s27 | comping | guitar-techs,guitarset,guitarset-hex | 35 | 0.806 | 0.826 | 0.800 | 0.666 | 0.811 | 0.670 | 0.815 |
| s27 | palmmute | guitar-techs | 6 | 0.279 | 0.545 | 0.215 | 0.018 | 0.125 | 0.018 | 0.125 |
| s27 | pieces | idmt-smt-guitar | 2 | 0.606 | 0.521 | 0.769 | 0.394 | 0.652 | 0.422 | 0.697 |
| s27 | single-line | guitar-techs,guitarset,idmt-smt-guitar | 66 | 0.761 | 0.758 | 0.784 | 0.543 | 0.705 | 0.554 | 0.720 |
| s27 | solo_bends | idmt-smt-guitar | 9 | 0.777 | 0.761 | 0.827 | 0.469 | 0.608 | 0.538 | 0.698 |
| s27 | two_guitars | guitarset | 4 | 0.771 | 0.862 | 0.701 | 0.653 | 0.846 | 0.666 | 0.863 |
| s27 | vibrato | guitar-techs | 6 | 0.230 | 0.207 | 0.503 | 0.050 | 0.485 | 0.053 | 0.515 |

## By tuning (stem.hard, `easiest`): standard-tuning tab vs the reference tuning and capo

| variant | tuning | items | onset F1 | Tab F1 std | Tab F1 ref tuning | unplayable std | unplayable ref tuning |
|---|---|---|---|---|---|---|---|
| s27 | capo | 2 | 0.925 | 0.817 | - | 0.000 | - |
| s27 | drop_d | 3 | 0.797 | 0.697 | - | 0.000 | - |
| s27 | full_step_down | 2 | 0.869 | 0.000 | - | 0.002 | - |
| s27 | half_step_down | 2 | 0.849 | 0.000 | - | 0.002 | - |
| s27 | off_a440 | 4 | 0.935 | 0.888 | - | 0.005 | - |
| s27 | standard | 115 | 0.707 | 0.616 | - | 0.034 | - |

## Tuning in the tab (`easiest`): standard vs the applied suggestion vs the truth

Semitone-detuned stems are the hard-band stems played back 100/200 cents lower: their true tuning is half/full step down (drop D items become drop C#/C). Applied right = the suggestion buildTab used equals the true tuning; applied wrong on standard = a non-standard tuning used on a standard-tuned excerpt.

| variant | condition | true tuning | items | Tab F1 std | Tab F1 suggested | Tab F1 true | unplayable std | unplayable suggested | applied right | applied wrong on standard |
|---|---|---|---|---|---|---|---|---|---|---|
| s27 | stem.hard | drop_d | 3 | 0.697 | 0.697 | - | 0.000 | 0.000 | 0 | 0 |
| s27 | stem.hard | full_step_down | 2 | 0.000 | 0.000 | - | 0.002 | 0.002 | 0 | 0 |
| s27 | stem.hard | half_step_down | 2 | 0.000 | 0.000 | - | 0.002 | 0.002 | 0 | 0 |
| s27 | stem.hard | standard | 121 | 0.632 | 0.630 | - | 0.032 | 0.032 | 0 | 1 |

## Quantization (stem.hard, `easiest`, standard tuning)

Residual-flagged = share of tab events whose onset is > 60 ms from the grid (1/16, or swung 1/8); error = median |quantized onset - reference onset| over matched notes.

| variant | style | residual-flagged | quantized onset error ms |
|---|---|---|---|
| s27 | comping | 0.053 | 17.1 |
| s27 | palmmute | 0.400 | 59.9 |
| s27 | pieces | 0.214 | 23.4 |
| s27 | single-line | 0.160 | 29.5 |
| s27 | solo_bends | 0.189 | 39.6 |
| s27 | two_guitars | 0.018 | 17.8 |
| s27 | vibrato | 0.713 | 33.1 |

## Bends (stem.hard, ≥ 50 cents, matched notes)

| variant | reference bends | detected | hits | precision | recall |
|---|---|---|---|---|---|
| s27 | 78 | 66 | 59 | 0.894 | 0.756 |

## Separation (uSDR of the guitar stem vs the clean guitar, dB)

| separator | band | source | items | median uSDR |
|---|---|---|---|---|
| bs_roformer_sw | easy | guitar-techs | 42 | 18.82 |
| bs_roformer_sw | easy | guitarset | 54 | 17.38 |
| bs_roformer_sw | easy | guitarset-hex | 3 | 17.53 |
| bs_roformer_sw | easy | idmt-smt-guitar | 29 | 20.54 |
| bs_roformer_sw | hard | guitar-techs | 42 | 15.31 |
| bs_roformer_sw | hard | guitarset | 54 | 14.90 |
| bs_roformer_sw | hard | guitarset-hex | 3 | 14.46 |
| bs_roformer_sw | hard | idmt-smt-guitar | 29 | 15.89 |

## Time per 30 s of audio (this machine, median)

- `s27` separation (bs_roformer_sw): 3.3 s
- `s27` notes.guitar: 5.4 s

Per-item rows: `2026-12-17-acc-baseline.csv`. Command: `eval/p2g.py report --variant s27 --name acc-baseline`
