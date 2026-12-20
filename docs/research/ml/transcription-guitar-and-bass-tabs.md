---
title: Guitar and bass transcription to tablature
---

# Guitar and bass transcription to tablature

## TL;DR
- Split the problem: (1) audio → note events (pitch, onset, offset, bends), (2) notes → string/fret assignment. Stage 1 is close to solved on clean solo guitar. Stage 2 is where learned models beat Guitar Pro / MuseScore heuristics. End-to-end audio→tab is still weak (TART end-to-end Tab F1 54 %).
- Supervised SOTA on GuitarSet is ~91 % onset F1 (GAPS). Basic Pitch reaches 79.0 (Apache-2.0, on-device). MT3 collapses to 32 % zero-shot: do not use it for guitar.
- Transformer fret assigners lead: MIDI-to-Tab matches 73.6 % of ground-truth fingerings vs 62.3 % for Guitar Pro 8 (playability 6.04/10 vs 4.69); Fretting-Transformer conditions on capo and tuning. Neither has usable released code, so the fret assigner is in-house (`packages/music-core`, a cost-based DP).
- Electric guitar with effects is the hard case: TabCNN's out-of-domain disambiguation drops from 0.899 to 0.695 TDR (Guitar-TECHS).
- Bass: the note stage is easy on separated stems (Slakh bass onset F1 ~93 % for YourMT3+, synthetic). The real pitfalls are octave errors and pitch-tracker range.
- Technique detection (slides, hammer-ons) and tuning/capo detection are research-grade; only Guitab/Basic Pitch bends and A4 offset ship.

## 1. Datasets

| dataset | content | licence | notes |
|---|---|---|---|
| GuitarSet | acoustic, hexaphonic pickup; 360 excerpts, 6 players | CC-BY-4.0 | Standard benchmark, leave-one-player-out |
| Guitar-TECHS | electric: techniques, chords, scales; multiple mics, DI; 5 h 12 min | CC-BY-4.0 | Labels alt. picking, palm mute, vibrato, harmonics, bends; no slides or hammer-ons |
| EGDB | electric, 240 tablatures, DI re-amped | unverified | |
| GAPS | classical guitar, 14 h, audio-score aligned | none named; audio via YouTube links | Rights-holder permission may be needed |
| SynthTab, DadaGP | synthetic / symbolic tabs for pre-training | unverified | DadaGP derives from user-made Guitar Pro files: copyright risk |

## 2. Audio → notes (guitar), GuitarSet onset F1 (F50)

| Model | F1 |
|---|---|
| Basic Pitch | 79.0 |
| MT3 | 90.0 supervised / 32.0 zero-shot |
| Lu et al. (Perceiver-TF) | 91.1 |
| GAPS model (Kong-style CRNN) | 91.2 / 88.1 zero-shot (weights unreleased) |
| Riley et al. | 89.7 / 87.3 zero-shot |
| YourMT3+ | 91.65 |

## 4. Notes → string/fret assignment
A pitch can be played at up to 5–6 positions; the tab must minimise hand movement and stretch while respecting idiom.
- Fretting-Transformer tab accuracy (standard tuning), lowest-fret baseline vs Guitar Pro 8 vs the model: GuitarToday 98.30 / 97.58 / 98.41; Leduc jazz 58.11 / 56.03 / 72.19; DadaGP 79.21 / 76.58 / 81.58. For simple beginner material lowest-fret is already ~98 %; learned models matter for jazz and complex material.
- MIDI-to-Tab (BART, pre-trained on ~25–27k DadaGP tabs, fine-tuned on 281 professional tabs): max chord stretch is still 12 frets vs 6 in ground truth, so a hard span constraint stays.
- A beginner-oriented app biases toward open position and the first 5 frets (≤4-fret span).

## 5. Techniques, tuning, capo
- Bends/vibrato: Basic Pitch emits pitch bends from a 3-bin-per-semitone contour. Slides and hammer-ons: only TART's classifier (no public weights).
- Tuning: a global A4 offset is easy from pitch histograms; drop tunings can be inferred when the lowest detected note is below E2 (82.4 Hz). A capo is ambiguous from audio alone: ask the user.
- Chord-level output (chord symbols, strum patterns) often serves beginners better than note-exact tab.

## 6. Bass
- Notes on the bass stem: multi-instrument models do well on synthetic data (Slakh bass onset F1 93.2 YourMT3+, 93.0 Perceiver-TF, 71.0 MT3); on real pop the authors report large chroma-level gaps, i.e. octave errors.
- Monophonic pitch trackers suit bass (mostly monophonic lines). Range matters: CREPE ~32–2006 Hz (covers E1 41.2 Hz); **SwiftF0 floor 46.875 Hz cannot track the open low E (41.2 Hz)**; pYIN needs `fmin` ~30 Hz; Basic Pitch's range starts at 27.5 Hz. Use a floor ≤ 30 Hz (`min_freq_hz: 30` in config).
- Octave errors: low fundamentals are weak in many mixes, so trackers lock onto the 2nd harmonic. Mitigations: compare raw chroma vs raw pitch accuracy in evaluation, Viterbi smoothing, a key/chord-root prior, and the octave pass in `packages/music-core/src/bass/octave.ts`.
- Bass fret assignment is the guitar DP with 4/5 strings; no bass-specific learned assigner exists. No peer-reviewed bass-tab benchmark on real recordings exists; the shipped bass model is in `2026-12-17-transcription-candidates.md`.

## 8. Measured in Splitune (step 22, P2g, 2026-10-29)
On the P2g set (`specs/08` step 22 notes; `services/ml/eval/results/p2g/`), separated guitar from a band with keys:
- **Guitab** (MIT code, CC-BY-NC-SA weights; CQT CNN + transformer predicting fret-or-silence and onset per string) beat Basic Pitch on every held-out source: onset F1 0.873 vs 0.822 (GuitarSet player 05), 0.566 vs 0.553 (Guitar-TECHS), 0.825 vs 0.798 (IDMT-SMT-Guitar), 1.5 s per 30 s on CPU.
- **Its string posteriors are the best fingering cue found:** as one DP cost term they lift `as_played` Tab F1 from 0.29 to 0.53 (GuitarSet player 05) and 0.27 to 0.37 (Guitar-TECHS) over Basic Pitch with the plain DP. A small classifier on per-note spectra helped less (0.35 → 0.51). The DP keeps playability, modes and alternatives.
- Fine-tuning Guitab on separated stems overfits the training timbres: small gains on GuitarSet, large losses on Guitar-TECHS and IDMT.
- Tuning: the A4 offset estimate (median error 6 cents) fixes off-A440 recordings (0.508 → 0.926 onset F1); open-string tuning from notes alone is rarely decidable on 20–40 s excerpts, so the learner's choice stays.
- Bends: Basic Pitch's contour finds 30 of 48 labelled bends at precision 0.88–0.91 once glide fragments are merged.
- YourMT3+'s gap is not its instrument filter: its recall on separated stems is low (0.64 / 0.30); the paper's 91.65 is on clean GuitarSet, which its training covered.
- Ceiling by style: comping and single lines on acoustic/clean guitar reach onset F1 ≈ 0.85 and Tab F1 ≈ 0.53–0.85; amp-miked electric (Guitar-TECHS) onset F1 ≈ 0.57, Tab F1 ≈ 0.37; vibrato-heavy lines near zero (the reference marks one note, models emit many or none).
- The shipped chain since 2026-12-18 (guitar-fl notes with Guitab strings) is in `2026-12-17-transcription-candidates.md`.

## Implications
- Pipeline: separated guitar/bass stem → note transcription → beat-grid quantization → in-house fret DP with beginner bias → alphaTab render.
- Offer multiple fingerings ("easiest" vs "as played"); fingering is a choice, not a fact.
- Prioritise chord detection for rhythm-guitar songs and note-level tab for riffs and solos.
- Electric/distorted guitar is the main accuracy risk.

## Open questions
- How does the shipped chain perform on distorted electric stems of real YouTube-style tones? Needs a hand-tabbed internal set.
- Can tuning and capo be detected well enough to default automatically?
