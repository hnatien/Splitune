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

## 2. Route B, first attempt: failed, and the rules for one retry

Measured 2026-12-27 with the chord stage as shipped (`services/ml/eval/results/p8/2026-12-27-chords-1.md`):

| set | items | majmin WCSR (95 % interval) | mark |
|---|---:|---|---|
| GuitarSet comping, progressions 2 and 3 | 120 | 0.721 (0.682 to 0.758) | **fail**, 0.75 |
| POP909 as a band | 40 | 0.883 (0.854 to 0.911) | pass |

B1 asks for both, so ukulele does not ship on these chords. By style: singer-songwriter 0.86, rock 0.86, bossa nova 0.75, jazz 0.58, funk 0.56. P6 passed at 0.770 on progression 1 alone; this set is harder and twice the size.

One retry is allowed, with these rules written before anything was changed or measured for it:

1. The chord stage may be improved on GuitarSet progression 1 only (P6's own set). No new weights.
2. Then P8 runs **once** more, on the two sets above and on a third that nobody here has scored: the pieces of IDMT-SMT-Guitar part 4 with mostly major and minor chords (51 of 64: classical, country, folk, jazz, latin, metal, pop, reggae, ska, rock), under drums the same way.
3. The mark stays 0.75 majmin on **each** of the three. GuitarSet's result is then a second look at the same songs and is reported as one; the IDMT result is a first look.
4. If any set is under the mark, ukulele is rejected. There is no third attempt.

## 3. Reach: who plays what

No source counts "people who want to practise along with recordings" by instrument, so this uses who plays, who learns alone, and which apps they already use. Figures read 2026-12-27.

| Instrument | Play now, UK ([ABRSM 2025](https://www.abrsm.org/sites/default/files/2025-04/Making%20Music%202025%20-%20Extending%20our%20Ambition%20for%20Music%20Education%20in%20the%20UK.pdf), Fig. 21, 1,359 people who have ever played) | Learnt mostly alone, US ([YouGov 2022](https://yougov.com/en-us/articles/43512-young-americans-increasingly-exposed-music)) |
|---|---:|---|
| Flute | 10 % | no, 62 % had lessons |
| Violin | 10 % | no, 59 % had lessons |
| Ukulele | 7 % (children 11 %) | **yes, 62 %** |
| Recorder | 7 % | not listed |
| Saxophone | 5 % | no, 63 % had lessons |
| Trumpet, cello, clarinet, double bass | 4 % each | no (trumpet 66 %, clarinet 73 % had lessons) |
| Trombone, viola | 2 % each | not listed |

For scale, the same table gives piano 35 %, electric guitar 19 %, bass 15 % and drums 15 %.

- **Sales.** NAMM's global reports put US ukulele shipments at 710,000 in 2024 and 610,000 in 2025, against 678,900 for all wind and bowed instruments together in 2025. The ukulele market is about a third of its 2017 peak. (Read as search extracts of the [2026](https://www.namm.org/sites/default/files/2026-09/NAMM_GlobalReport-2026.pdf) and [2025](https://www.namm.org/sites/default/files/2025-11/NAMM2025GlobalReportV3.pdf) reports, not from the PDFs.)
- **Lessons.** In 190,000 US lesson requests, violin is 4.9 %, flute 1.2 %, saxophone 1.1 %, ukulele and banjo 0.5 % ([LessonRating 2025](https://www.lessonrating.com/students/expert-articles/piano/the-most-popular-instruments-to-learn-in-america/)). Ukulele is low here because its players mostly teach themselves, which is who a practice app is for.
- **Apps.** [Chordify](https://play.google.com/store/apps/details?id=net.chordify.chordify&hl=en) offers ukulele and mandolin chords beside guitar and piano, and Yousician sells a [ukulele app](https://apps.apple.com/us/app/-/id1585618286). For wind and strings, [Tomplay](https://apps.apple.com/us/app/tomplay-sheet-music/id1054809074) sells licensed sheet music, not transcriptions of the learner's own songs.

**Ranking by reach among instruments Splitune does not have** (own reading of the sources above): violin, flute, ukulele, saxophone, then trumpet, clarinet and cello; mandolin, banjo and harmonica have no comparable figures.

## 4. Fit: is there a part to practise?

| Instrument | The part | Notes |
|---|---|---|
| Ukulele | arranged from the chords (route B) | rarely in recordings, so a recorded part would almost always be absent |
| Mandolin, banjo | arranged from the chords (route B) | same recipe, smaller reach; banjo rolls are not a strum |
| Saxophone, trumpet, brass | recorded (route A), or the vocal melody transposed (route C) | solos and hooks in a minority of pop songs |
| Violin, cello, string section | recorded (A), or the melody (C) | pop strings are mostly pads by a section, not one learner's line |
| Flute, clarinet, recorder | mostly the melody (C) | rare in pop |

## 5. Feasibility: what was already known

- **Route C is out.** The melody transcriber's held-out onset F1 with pitch is 0.643 on real pop and 0.607 on solo singers (P2v), under C1's 0.70. A violinist or flautist reading staff notation would meet a wrong or missing note every few beats, with nothing to show it.
- **Separation, as published** for Mega-53 ([MVSep](https://de.mvsep.com/algorithms/135), SDR in dB, test set not stated): bowed strings 12.5, harmonica 10.9, saxophone 8.9, strings 8.8, ukulele 6.8, brass 6.7, flute 6.2, clarinet 5.1, cello 5.0, trumpet 5.0, mandolin 4.4, banjo 3.2, violin 3.1, trombone 2.7, viola 1.9. §6 measures the candidates here.

## 6. Route A, measured: no recorded part clears

Pilot on 62 windows of 30 s from Slakh2100 (`services/ml/eval/recorded_parts.py`, result `eval/results/p8/2026-12-27-recorded.md`), with the Mega-53 checkpoint already on this PC. The best of four transcribers is shown (Basic Pitch, YourMT3, Kong's guitar model, the sung-melody transcriber).

| Family | Windows | Separation, mark 4.0 dB | Best note F1, separated part, mark 0.70 | Same on the clean part | Falsely present, mark 5 % |
|---|---:|---:|---:|---:|---:|
| Saxophone | 12 | 3.2 | 0.50 | 0.59 | 3 of 30 |
| Brass | 14 | 6.0 | 0.25 | 0.52 | 4 of 27 |
| String section | 24 | 1.8 | 0.20 | 0.41 | 13 of 14 |
| Bowed strings (solo) | 6 | 6.0 | 0.11 | 0.32 | 45 of 54 |
| Flute | 6 | 6.6 | 0.12 | 0.14 | 8 of 47 |

- **Every family fails A2, by at least 0.20.** Even the clean part, with no separation at all, stays under the mark, so a better separator would not be enough: these instruments have no transcriber here that is good enough.
- **Time.** 4.8 s per 30 s of audio is about 40 s for a 4-minute song. That fits A4 only for songs that have the instrument, so a detector would have to decide first; none was built.
- **Limits of the pilot.** Slakh is synthesized and its samplers are plain, so real saxophones may do better or worse. Bowed strings and flute have 6 windows each: their scores are "not proven" as measurements, though nothing in them suggests a pass. The gate counts a "falsely present" part by the same presence rule the shipped stems use, which was not tuned for these outputs.
