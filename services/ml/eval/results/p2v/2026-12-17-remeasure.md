# P2v: sung melody (2026-12-17-remeasure)

Git d4584cc+dirty. Held-out `report` split of `eval/sets/p2v.yaml`. Notes: mir_eval.transcription, onset ±50 ms, pitch ±50 cents against references rounded to whole semitones, offset 20 % or 50 ms (COn / COnP / COnPOff are F1). Curve: mir_eval.melody, 50 cents, voicing threshold 0.5. `overlap` is the share of sounding frames with more than one note; ECE is over the notes' calibrated confidence against COnP matches. The real-pop references are MIR-ST500's moved 50 ms later: its labels lead the audio that downloads today by that much for every chain, the baseline included.

## Notes

| tier | condition | chain | n | COn | COnP | COnPOff | COnP P | COnP R | overlap | ECE | s / 30 s |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| solo-band | clean | final | 20 | 0.775 | 0.605 | 0.471 | 0.682 | 0.546 | 0.000 | 0.045 | 2.01 |
| solo-band | clean | final-sw | 20 | 0.772 | 0.596 | 0.463 | 0.672 | 0.538 | 0.000 | 0.034 | 2.01 |
| solo-band | stem | final | 20 | 0.768 | 0.597 | 0.460 | 0.667 | 0.544 | 0.000 | 0.036 | 2.07 |
| solo-band | stem | final-sw | 20 | 0.767 | 0.587 | 0.449 | 0.657 | 0.534 | 0.000 | 0.036 | 2.07 |
| solo-band | mixture | final | 20 | 0.545 | 0.341 | 0.216 | 0.508 | 0.267 | 0.000 | 0.089 | 1.88 |
| solo-band | mixture | final-sw | 20 | 0.555 | 0.361 | 0.226 | 0.537 | 0.284 | 0.000 | 0.091 | 1.84 |
| real-pop | stem | final | 31 | 0.732 | 0.653 | 0.444 | 0.635 | 0.677 | 0.000 | 0.090 | 2.23 |
| real-pop | stem | final-sw | 31 | 0.729 | 0.641 | 0.438 | 0.620 | 0.666 | 0.000 | 0.100 | 2.21 |
| real-pop | mixture | final | 31 | 0.678 | 0.589 | 0.383 | 0.618 | 0.569 | 0.000 | 0.067 | 2.06 |
| real-pop | mixture | final-sw | 31 | 0.685 | 0.595 | 0.392 | 0.622 | 0.576 | 0.000 | 0.066 | 2.04 |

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
| high | final | 1 | 0.578 | 0.500 | 0.359 | 0.952 | 0.946 |
| even | final | 10 | 0.738 | 0.546 | 0.403 | 0.974 | 0.922 |
| low | final | 7 | 0.780 | 0.615 | 0.479 | 0.972 | 0.926 |
| quiet | final | 10 | 0.797 | 0.647 | 0.516 | 0.979 | 0.938 |
| mid | final | 12 | 0.776 | 0.594 | 0.457 | 0.981 | 0.930 |
| high | final-sw | 1 | 0.585 | 0.523 | 0.369 | 0.954 | 0.947 |
| even | final-sw | 10 | 0.746 | 0.547 | 0.406 | 0.972 | 0.923 |
| low | final-sw | 7 | 0.778 | 0.589 | 0.470 | 0.973 | 0.927 |
| quiet | final-sw | 10 | 0.788 | 0.627 | 0.491 | 0.979 | 0.936 |
| mid | final-sw | 12 | 0.776 | 0.592 | 0.443 | 0.979 | 0.930 |
| pop | final | 31 | 0.732 | 0.653 | 0.444 | n/a | n/a |
| pop | final-sw | 31 | 0.729 | 0.641 | 0.438 | n/a | n/a |

Notes artefact with the curve: 1.1 KB per second of audio as JSON (0.28 MB for four minutes, before gzip).

Per-item rows: `2026-12-17-remeasure.csv`. Command: `uv run --no-sync python eval/p2v.py report --chain final final-sw`
