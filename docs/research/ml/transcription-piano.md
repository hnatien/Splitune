---
title: Piano transcription — models, benchmarks, domain gap, hands and simplification
---

# Piano transcription

## TL;DR
- Piano is the most mature AMT task: MAESTRO onset F1 ~97–98 % (Transkun V2 98.3, Aria-AMT 97.6, Kong 96.8). Offsets are the weak part (37–82 % for key-release offsets).
- Benchmarks are Disklavier audio from one competition; models overfit to its acoustics (Edwards et al. 2024) and lose ~5–10 % relative F1 at 12–9 dB SNR. Expect worse on phone covers, digital pianos and pop mixes. No published benchmark of piano AMT on separated pop stems exists, so P2p measures it in-house.
- Shipped: Transkun V2 NoExt (MIT code, `pip install transkun==2.0.1`, `2.0.pt` 56 MB), the key-release-offset checkpoint. Weights licence unstated; training data MAESTRO is CC-BY-NC-SA-4.0. Personal mode records this as provenance (`specs/25`).

## 1. Datasets

| dataset | content | licence | notes |
|---|---|---|---|
| MAESTRO v3 | Disklavier, Piano-e-Competition, ~198.7 h, ~3 ms alignment, pedals | CC-BY-NC-SA-4.0 | De-facto training set; classical only |
| MAPS | Disklavier + synthesized pianos, 9 settings | CC-BY-NC-SA-2.0-FR | Annotation offsets known to be off. ENSTDkCl / ENSTDkAm on Zenodo 18160555 |
| SMD v2 | Disklavier MIDI–audio pairs | "freely available for research", cite on use | Zenodo 10847280; out-of-domain test |
| POP909 | pop arrangements, exact MIDI (MELODY / BRIDGE / PIANO), no audio | MIT | Must be rendered |
| Slakh2100 redux test split | band accompaniment | CC-BY-4.0 | Only inside a 104 GB archive; stream through `tar` keeping `test/` |
| MUSDB18-HQ | band accompaniment | research use | Its "other" stem can hold piano; pick piano-free windows by listening |
| ASAP | performance MIDI with score staves | — | The usable hand/staff reference (it marks staff, which is what `splitHands` drives) |

Not references: Pop2Piano, Pop1K7, GiantMIDI, Aria-MIDI, ATEPP (their MIDI was itself transcribed by Kong or Onsets and Frames). PIG fingering page is offline; ACPAS hand labels are unchecked; POP909 tracks are roles, not hands.

Rendering for pop-piano items: Salamander Grand, Splendid Grand, Headroom, LivingRoom Upright, jRhodes3, Greg Sullivan e-pianos, GeneralUser GS (clavinet, harpsichord) through FluidSynth 2.6.1 or `sfizz_render`.

## 2. Models

| model | weights | out-of-domain | note |
|---|---|---|---|
| **Transkun V2 NoExt (shipped)** | PyPI `transkun==2.0.1`, 44.1 kHz, multichannel accepted | MAPS 0.922, SMD 0.988 onset F1 | Predicts key-release offsets (the "No Ext" and KeyOff fine-tune are one checkpoint); also predicts sustain (CC64) and una corda (CC67) as pitches −64 / −67, which `stage_notes.transkun` drops. 1.9 s per 30 s on the RTX 3060; ~6 s on the Mac (MPS) |
| Transkun V2 / V2 Aug | Google Drive links in the README | V2 0.885 / Aug 0.922 MAPS | Pedal-extended offsets |
| Aria-AMT `piano-medium-double-1.0` | 447 MB, HF `loubb/aria-midi` | MAPS note F1 90.58 | Python ≥ 3.11, `torchaudio<=2.5` conflicts with the island's torch 2.11; `.cuda()` hard-coded |
| Kong et al. / Edwards robust Kong | 172 MB / 104 MB (Zenodo 10610212, CC-BY-4.0) | MAPS 82.4 / 88.4 | 16 kHz mono |
| hFT-Transformer, MuScriptor, YourMT3+ | — | hFT MAPS 85.07; MuScriptor no piano numbers; YourMT3+ pop mixtures all-instrument 25.29 | legacy / mixture fallback only |

No code or weights: the optimal-transport piano loss, Rubato, streaming models, Mobile-AMT.

## 3. Separation
- `BS-Roformer-SW` (in production) leads the MVSep piano leaderboard: 7.80 dB SDR, rank 1 of 57. `htdemucs_6s` scores 2.23 (rank 43). `tjpurdy/Piano-Separation-Model-small` (17 MB, CC-BY-NC-4.0) scores 4.90. Entries near SW have no public weights.
- Pinned python-audio-separator 0.44.x ships no other piano/keys model.

## 4. Hands
- **PM2S** (performance MIDI → per-note hand; `RNNHandPartModel.pth` 42 MB, Zenodo 10520196, CC-BY-4.0) is shipped (`hands: pm2s`): 0.927 vs `splitHands` 0.885 on unseen ASAP pieces (staves).
- MIDI2ScoreTransformer (390 MB, needs MuseScore, repo has no licence) and `CPJKU/piano_svsep` (needs a quantized score) were not run: PM2S already wins.

## 5. Difficulty reduction for beginners
Beginner value is in simplification and hand split, not in 98 % F1. Rule-based difficulty levels first; neural MusicXML simplification (Ramoneda 2025) is untested.

## Step 24 baseline (measured 2026-10-24/25)
Tables: `services/ml/eval/results/p2p/2026-10-24-baseline.md`, `-phases.md`, `-final.md`; definitions in `specs/08` "Implementation notes (step 24)".

**Test set P2p**, 30 s excerpts split fit / held-out by song or piece; tiers reported separately: real-solo (12; MAPS + SMD), real-band (8; the same pianos mixed with a band), pop-solo (12; POP909 rendered through acoustic and electric pianos with room IR, mic EQ, compression, MP3 128k, ±30 cent detune, synthetic sustain pedal), pop-band (16; POP909 piano over Slakh test non-piano stems, some doubled by guitar or synth), legacy (MAESTRO + MUSDB band, BabySlakh), plus separation SDR and ASAP hands. Datasets live under `~/datasets`; manifests in `services/ml/eval/sets/`; no audio enters git.

- Offsets are key-release: onset+offset F1 0.623 against key-release references but 0.377 against pedal-extended ones (real-solo, clean). Keep the pedal events and draw pedal marks.
- Separation costs nothing on real acoustic solo piano (0.923 clean vs 0.923 stem) and a lot on harpsichord (0.994 → 0.770), clavinet + phone chain (0.884 → 0.464), roomy upright (0.730 → 0.559); rendered solo 0.924 → 0.847. This is the case for the solo-piano bypass.
- Rendered electric pianos transcribe well (Rhodes 0.98, Wurlitzer 0.98, CP80 0.95 clean); harpsichord and clavinet are the weak family. Phone-quality audio is the worst condition: 0.777 clean, 0.509 after separation.
- Bands, stem onset F1: sparse 0.977, dense 0.867, doubled by guitar or synth 0.754, Slakh-native 0.854. Transkun on the mixture: 0.661 on pop-band.
- Transcribers on separated stems (mean onset F1, 81 items): Transkun V2 NoExt 0.869 (kept), V2 Aug 0.869 (worse key-release offsets 0.485 vs 0.570), robust Kong 0.837, Aria-AMT 0.822, V2 0.812. Aria ties on real Disklavier (0.928 vs 0.923), loses on rendered pop, several times slower.
- Ensembles (keep notes a second model agrees with) cost more recall than they gain in precision (F1 0.881 → 0.824–0.870).
- Per-note confidence from Transkun works: semi-CRF onset marginal AUROC 0.839, velocity peak 0.864, their mean 0.885 (shipped), agreement with YourMT3+ 0.878; interval marginal 0.58.
- Separation: BS-Roformer-SW best, 12.5 dB uSDR on band items (vocals-first 12.4, SW + htdemucs_6s average 8.9, htdemucs_6s 5.0). htdemucs_6s's drums + bass + vocals energy is the best solo-piano detector: 24/24 solos, 0/57 bands at −15 dB. PANNs tags alone would wrongly bypass about 5 band songs.
- YourMT3+ beats Transkun on pop band mixtures (0.823 vs 0.703 POP909, 0.734 vs 0.620 Slakh), not on classical piano in a band.
- `splitHands` puts 88.1 % of ASAP notes on the score's staff (median piece 0.899, worst 0.630).
- Time: ~17 s per 30 s on the RTX 3060 (separation ~12 s, `notes.piano` ~5 s).
- Gotchas: Aria-AMT's driver is POSIX-only (drive it in-process with soundfile input); a file of exactly one 30 s chunk is cut at ~20 s unless padded; Kong's pip package loads checkpoints non-strictly and re-downloads anything under 160 MB.

Ceiling per tier (shipped, chosen input): real-solo 0.928 (rubato and pedal; offsets 0.63), real-band 0.960, pop-solo 0.920 (phone 0.77, roomy upright 0.89), pop-band 0.876 (dense 0.868, doubled 0.767), legacy 0.869. The owner's real songs are still the missing measurement.

## Implications
- Default path: piano stem (or the original audio if the video is solo piano) → Transkun notes + pedal → beat grid + quantization → PM2S hands → score; a falling-notes roll tolerates transcription errors better than engraved notation (`ux/music-display-ui.md`).
- Detect "solo piano" vs "piano in band" and skip separation for solo piano: separation can only add artifacts there.

## Open questions
- Real-world accuracy on YouTube solo covers and separated pop piano: needs the owner's songs.
- Does neural simplification give pedagogically sound pop scores? Needs a teacher review.
