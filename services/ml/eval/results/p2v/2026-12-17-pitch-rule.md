# P2v: a sung note's pitch, GAME's or the curve's (2026-12-17)

Git 7cdbb46+dirty. Boundaries: 16 (fit) and 8 (held out) draws of GAME small per stretch of the SW stem (GAME samples noise inside its graph, so the notes differ run to run); every rule is scored on the same draws, per item the mean over the draws, then the paired item bootstrap (2000 resamples) against GAME's own pitch. mir_eval note F1, onset ±50 ms, pitch ±50 cents. The margin 0.4 was chosen on the fit split. Command: `uv run --no-sync python eval/p2v_vote.py pitch --split fit|report`

## Held out

### solo-band (report split, stem, 20 items, GAME small)

| pitch rule | COn | COnP | COnPOff |
|---|---|---|---|
| game | 0.768 [0.740, 0.798] | 0.588 [0.547, 0.635] | 0.440 [0.391, 0.499] |
| curve | 0.768 [0.740, 0.798] | 0.611 [0.570, 0.659] | 0.465 [0.415, 0.523] |
| Δ curve | +0.000 [+0.000, +0.000] | +0.024 [-0.003, +0.047] | +0.025 [+0.008, +0.044] ✓ |
| game_sure@0.4 | 0.768 [0.740, 0.798] | 0.607 [0.567, 0.654] | 0.459 [0.408, 0.520] |
| Δ game_sure@0.4 | +0.000 [+0.000, +0.000] | +0.019 [+0.006, +0.032] ✓ | +0.020 [+0.009, +0.030] ✓ |
| game_sure@0.3 | 0.768 [0.740, 0.798] | 0.611 [0.573, 0.657] | 0.465 [0.414, 0.525] |
| Δ game_sure@0.3 | +0.000 [+0.000, +0.000] | +0.023 [+0.007, +0.039] ✓ | +0.025 [+0.013, +0.037] ✓ |
| game_sure@0.2 | 0.768 [0.740, 0.798] | 0.611 [0.573, 0.657] | 0.464 [0.414, 0.525] |
| Δ game_sure@0.2 | +0.000 [+0.000, +0.000] | +0.024 [+0.007, +0.040] ✓ | +0.025 [+0.012, +0.037] ✓ |

### real-pop (report split, stem, 31 items, GAME small)

| pitch rule | COn | COnP | COnPOff |
|---|---|---|---|
| game | 0.727 [0.651, 0.786] | 0.645 [0.572, 0.707] | 0.443 [0.383, 0.494] |
| curve | 0.727 [0.651, 0.786] | 0.587 [0.519, 0.646] | 0.399 [0.345, 0.446] |
| Δ curve | +0.000 [+0.000, +0.000] | -0.058 [-0.071, -0.045] ✓ | -0.043 [-0.055, -0.033] ✓ |
| game_sure@0.4 | 0.727 [0.651, 0.786] | 0.645 [0.572, 0.708] | 0.444 [0.383, 0.496] |
| Δ game_sure@0.4 | +0.000 [+0.000, +0.000] | +0.000 [-0.003, +0.004] | +0.001 [-0.002, +0.005] |
| game_sure@0.3 | 0.727 [0.651, 0.786] | 0.641 [0.569, 0.704] | 0.441 [0.382, 0.493] |
| Δ game_sure@0.3 | +0.000 [+0.000, +0.000] | -0.004 [-0.008, +0.001] | -0.001 [-0.005, +0.003] |
| game_sure@0.2 | 0.727 [0.651, 0.786] | 0.641 [0.569, 0.704] | 0.440 [0.380, 0.493] |
| Δ game_sure@0.2 | +0.000 [+0.000, +0.000] | -0.004 [-0.008, +0.001] | -0.002 [-0.006, +0.002] |

## Fit split

### solo-band (fit split, stem, 20 items, GAME small)

| pitch rule | COn | COnP | COnPOff |
|---|---|---|---|
| game | 0.759 [0.734, 0.785] | 0.583 [0.539, 0.628] | 0.434 [0.382, 0.490] |
| curve | 0.759 [0.734, 0.785] | 0.616 [0.581, 0.653] | 0.462 [0.419, 0.510] |
| Δ curve | +0.000 [+0.000, +0.000] | +0.033 [+0.010, +0.058] ✓ | +0.028 [+0.011, +0.048] ✓ |
| game_sure@0.4 | 0.759 [0.734, 0.785] | 0.609 [0.576, 0.644] | 0.454 [0.407, 0.504] |
| Δ game_sure@0.4 | +0.000 [+0.000, +0.000] | +0.026 [+0.010, +0.044] ✓ | +0.020 [+0.009, +0.032] ✓ |
| game_sure@0.3 | 0.759 [0.734, 0.785] | 0.613 [0.582, 0.646] | 0.456 [0.412, 0.504] |
| Δ game_sure@0.3 | +0.000 [+0.000, +0.000] | +0.030 [+0.007, +0.055] ✓ | +0.022 [+0.007, +0.041] ✓ |
| game_sure@0.2 | 0.759 [0.734, 0.785] | 0.613 [0.582, 0.646] | 0.457 [0.412, 0.504] |
| Δ game_sure@0.2 | +0.000 [+0.000, +0.000] | +0.030 [+0.007, +0.055] ✓ | +0.023 [+0.007, +0.041] ✓ |

### real-pop (fit split, stem, 30 items, GAME small)

| pitch rule | COn | COnP | COnPOff |
|---|---|---|---|
| game | 0.803 [0.758, 0.839] | 0.707 [0.661, 0.746] | 0.530 [0.485, 0.573] |
| curve | 0.803 [0.758, 0.839] | 0.652 [0.604, 0.696] | 0.486 [0.438, 0.533] |
| Δ curve | +0.000 [+0.000, +0.000] | -0.056 [-0.071, -0.039] ✓ | -0.044 [-0.058, -0.030] ✓ |
| game_sure@0.4 | 0.803 [0.758, 0.839] | 0.705 [0.658, 0.745] | 0.528 [0.482, 0.573] |
| Δ game_sure@0.4 | +0.000 [+0.000, +0.000] | -0.002 [-0.007, +0.003] | -0.001 [-0.005, +0.003] |
| game_sure@0.3 | 0.803 [0.758, 0.839] | 0.702 [0.653, 0.742] | 0.525 [0.479, 0.569] |
| Δ game_sure@0.3 | +0.000 [+0.000, +0.000] | -0.006 [-0.013, +0.001] | -0.005 [-0.012, +0.001] |
| game_sure@0.2 | 0.803 [0.758, 0.839] | 0.701 [0.653, 0.742] | 0.524 [0.478, 0.569] |
| Δ game_sure@0.2 | +0.000 [+0.000, +0.000] | -0.006 [-0.013, +0.001] | -0.005 [-0.012, +0.001] |

## Run-to-run spread and voting (fit split)

```
solo-band con single: mean 0.7587 sd 0.0044 min 0.7515 max 0.7668 (n=20 items, 16 draws)
solo-band conp single: mean 0.5834 sd 0.0060 min 0.5734 max 0.5934 (n=20 items, 16 draws)
solo-band conpoff single: mean 0.4341 sd 0.0063 min 0.4241 max 0.4460 (n=20 items, 16 draws)
real-pop con single: mean 0.8031 sd 0.0018 min 0.7996 max 0.8084 (n=30 items, 16 draws)
real-pop conp single: mean 0.7074 sd 0.0034 min 0.7020 max 0.7134 (n=30 items, 16 draws)
real-pop conpoff single: mean 0.5296 sd 0.0039 min 0.5239 max 0.5379 (n=30 items, 16 draws)
vote4@0.3 solo-band con=0.7610 solo-band conp=0.5884 solo-band conpoff=0.4323 real-pop con=0.7981 real-pop conp=0.6951 real-pop conpoff=0.5181
vote4@0.4 solo-band con=0.7610 solo-band conp=0.5884 solo-band conpoff=0.4323 real-pop con=0.7981 real-pop conp=0.6951 real-pop conpoff=0.5181
vote4@0.5 solo-band con=0.7610 solo-band conp=0.5884 solo-band conpoff=0.4323 real-pop con=0.7981 real-pop conp=0.6951 real-pop conpoff=0.5181
vote4@0.6 solo-band con=0.7531 solo-band conp=0.5776 solo-band conpoff=0.4315 real-pop con=0.8043 real-pop conp=0.7105 real-pop conpoff=0.5305
vote8@0.3 solo-band con=0.7611 solo-band conp=0.5883 solo-band conpoff=0.4329 real-pop con=0.7938 real-pop conp=0.6904 real-pop conpoff=0.5143
vote8@0.4 solo-band con=0.7638 solo-band conp=0.5912 solo-band conpoff=0.4383 real-pop con=0.7964 real-pop conp=0.6962 real-pop conpoff=0.5216
vote8@0.5 solo-band con=0.7638 solo-band conp=0.5912 solo-band conpoff=0.4383 real-pop con=0.7964 real-pop conp=0.6962 real-pop conpoff=0.5216
vote8@0.6 solo-band con=0.7595 solo-band conp=0.5851 solo-band conpoff=0.4306 real-pop con=0.8033 real-pop conp=0.7080 real-pop conpoff=0.5312
vote16@0.3 solo-band con=0.7660 solo-band conp=0.5871 solo-band conpoff=0.4334 real-pop con=0.7945 real-pop conp=0.6910 real-pop conpoff=0.5175
vote16@0.4 solo-band con=0.7631 solo-band conp=0.5867 solo-band conpoff=0.4309 real-pop con=0.7975 real-pop conp=0.6957 real-pop conpoff=0.5202
vote16@0.5 solo-band con=0.7610 solo-band conp=0.5885 solo-band conpoff=0.4342 real-pop con=0.7997 real-pop conp=0.7001 real-pop conpoff=0.5241
vote16@0.6 solo-band con=0.7577 solo-band conp=0.5805 solo-band conpoff=0.4328 real-pop con=0.8045 real-pop conp=0.7118 real-pop conpoff=0.5324
```
