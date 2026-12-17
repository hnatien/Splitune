# P2v: sung melody (2026-12-17-pitch-rule-final)

Git 7cdbb46+dirty. Held-out `report` split of `eval/sets/p2v.yaml`. Notes: mir_eval.transcription, onset ±50 ms, pitch ±50 cents against references rounded to whole semitones, offset 20 % or 50 ms (COn / COnP / COnPOff are F1). Curve: mir_eval.melody, 50 cents, voicing threshold 0.5. `overlap` is the share of sounding frames with more than one note; ECE is over the notes' calibrated confidence against COnP matches. The real-pop references are MIR-ST500's moved 50 ms later: its labels lead the audio that downloads today by that much for every chain, the baseline included.

## Notes

| tier | condition | chain | n | COn | COnP | COnPOff | COnP P | COnP R | overlap | ECE | s / 30 s |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| solo-band | clean | final | 20 | 0.772 | 0.620 | 0.484 | 0.698 | 0.561 | 0.000 | 0.063 | 2.45 |
| solo-band | clean | final-sw | 20 | 0.773 | 0.618 | 0.479 | 0.695 | 0.560 | 0.000 | 0.067 | 2.57 |
| solo-band | stem | final | 20 | 0.766 | 0.613 | 0.467 | 0.680 | 0.561 | 0.000 | 0.038 | 2.53 |
| solo-band | stem | final-sw | 20 | 0.766 | 0.607 | 0.461 | 0.675 | 0.554 | 0.000 | 0.032 | 2.60 |
| solo-band | mixture | final | 20 | 0.553 | 0.373 | 0.237 | 0.565 | 0.293 | 0.000 | 0.080 | 2.39 |
| solo-band | mixture | final-sw | 20 | 0.538 | 0.367 | 0.236 | 0.546 | 0.289 | 0.000 | 0.084 | 2.43 |
| real-pop | stem | final | 31 | 0.730 | 0.649 | 0.443 | 0.628 | 0.675 | 0.000 | 0.102 | 2.64 |
| real-pop | stem | final-sw | 31 | 0.725 | 0.643 | 0.438 | 0.623 | 0.668 | 0.000 | 0.109 | 2.53 |
| real-pop | mixture | final | 31 | 0.678 | 0.595 | 0.387 | 0.627 | 0.572 | 0.000 | 0.084 | 2.45 |
| real-pop | mixture | final-sw | 31 | 0.678 | 0.597 | 0.390 | 0.626 | 0.577 | 0.000 | 0.076 | 2.33 |

## Pitch curve (solo-band: Vocadito f0)

| tier | condition | chain | n | RPA | RCA | OA | VR | VFA |
|---|---|---|---:|---:|---:|---:|---:|---:|
| solo-band | clean | final | 20 | 0.982 | 0.982 | 0.937 | 0.976 | 0.116 |
| solo-band | clean | final-sw | 20 | 0.982 | 0.982 | 0.937 | 0.976 | 0.116 |
| solo-band | stem | final | 20 | 0.976 | 0.977 | 0.930 | 0.978 | 0.130 |
| solo-band | stem | final-sw | 20 | 0.976 | 0.977 | 0.929 | 0.975 | 0.129 |
| solo-band | mixture | final | 20 | 0.908 | 0.914 | 0.831 | 0.790 | 0.064 |
| solo-band | mixture | final-sw | 20 | 0.908 | 0.914 | 0.831 | 0.790 | 0.064 |

## Second annotator against the first (the ceiling for notes on solo-band)

COn 0.825, COnP 0.733, COnPOff 0.654 over 20 excerpts.

## By label (stem condition)

| label | chain | n | COn | COnP | COnPOff | RPA | OA |
|---|---|---:|---:|---:|---:|---:|---:|
| high | final | 1 | 0.574 | 0.527 | 0.388 | 0.952 | 0.946 |
| even | final | 10 | 0.740 | 0.573 | 0.428 | 0.974 | 0.922 |
| low | final | 7 | 0.777 | 0.625 | 0.485 | 0.972 | 0.926 |
| quiet | final | 10 | 0.792 | 0.652 | 0.506 | 0.979 | 0.938 |
| mid | final | 12 | 0.776 | 0.612 | 0.463 | 0.981 | 0.930 |
| high | final-sw | 1 | 0.585 | 0.554 | 0.338 | 0.954 | 0.947 |
| even | final-sw | 10 | 0.742 | 0.566 | 0.411 | 0.972 | 0.923 |
| low | final-sw | 7 | 0.779 | 0.618 | 0.503 | 0.973 | 0.927 |
| quiet | final-sw | 10 | 0.789 | 0.647 | 0.512 | 0.979 | 0.936 |
| mid | final-sw | 12 | 0.773 | 0.604 | 0.447 | 0.979 | 0.930 |
| pop | final | 31 | 0.730 | 0.649 | 0.443 | n/a | n/a |
| pop | final-sw | 31 | 0.725 | 0.643 | 0.438 | n/a | n/a |

Notes artefact with the curve: 1.1 KB per second of audio as JSON (0.28 MB for four minutes, before gzip).

Per-item rows: `2026-12-17-pitch-rule-final.csv`. Command: `uv run --no-sync python eval/p2v.py report --chain final final-sw`
