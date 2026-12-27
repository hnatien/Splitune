# New instruments: which to add, and why

Working record for the new-instrument work (started 2026-12-27): sources, pass marks, measurements, decision, and what is left. Git log has the code.

## 1. Pass marks (written before any new measurement)

Two routes give a player a part (`docs/specs/README.md` D11: notation is claimed only for what we transcribe).

**A. The recorded part** (a sax or violin line that is in the song): Mega-53's output for the instrument, then a transcriber.
| # | Pass mark |
|---|---|
| A1 | Median uSDR of the separated part ≥ 4.0 dB over windows that have it (the keys fallback was accepted at 4.5) |
| A2 | Mean onset F1 with pitch (±50 ms, ±50 cents) ≥ 0.70 on the separated part, the guitar and bass gate |
| A3 | At most 5 % of songs without the instrument get a part |
| A4 | At most 10 s added to a 4-minute song without it, 60 s to one that has it |
| A5 | At least 10 held-out windows of the instrument, else the result is "not proven" whatever the score |

**B. An arrangement from the chords** (ukulele, and mandolin or banjo the same way): the recording's chords as shapes for the instrument, always labelled as an arrangement.
| # | Pass mark |
|---|---|
| B1 | majmin WCSR ≥ 0.75 (the P6 gate) on **each** of two sets the chord stage was never chosen or scored on: GuitarSet comping, progressions 2 and 3; POP909 songs rendered as a band |
| B2 | Every chord the recognizer can write has a shape in every tuning offered; it sounds only chord tones and has the chord's third (or its suspended note) and seventh |
| B3 | For the common open chords, the first shape is the one printed charts give, at least 90 % of the time |
| B4 | At most 1 s added per song, and no part when the song has no chords |

**C. An arrangement from the sung melody** (staff notation for violin, flute, B♭ and E♭ instruments):
| # | Pass mark |
|---|---|
| C1 | Onset F1 **with pitch** ≥ 0.70 on both P2v tiers. The onset-only gate the Melody view passes is not enough: that view draws the measured pitch curve under the notes, a staff does not |

Already known when these were written: chords on 24 Slakh mixes score 0.758 majmin, and P2v's held-out onset+pitch F1 is 0.643 (real pop) and 0.607 (solo singer). B1 therefore uses other sets.
