---
title: Additional instruments: what to add next
---

# Additional instruments: what to add next

Ranked candidates beyond the shipped learner set. Only drum-kit pieces (6.2) is on an open step (s30); the rest is a recommended order with no step. Scores are 1-5 across demand, learning fit, competition, notation fit and pipeline reuse; differences under about 0.15 are noise. Feasibility evidence: `research/ml/other-instruments-feasibility.md`. D11 in `recommendations-and-decisions.md` records the launch set.

## TL;DR
- Recommended order: 1. ukulele (with 5/6-string bass and 7-string guitar, config-level work), 2. drum-kit pieces, 3. saxophone (first wind; builds the staff-export and f0-segmentation work every later wind and string reuses), 4. acoustic/electric guitar split (gated on a measurement), 5. violin/fiddle (gated on a strings-stem measurement).
- Base scores: ukulele 3.45, drum-kit pieces 3.35, 5/6-string bass 3.25, saxophone 3.25, acoustic/electric split 3.20, violin 3.15, backing vocals 3.15, keys 3.10, the rest 2.95 or below. Weighting feasibility twice keeps the same top five (violin drops to ninth).
- Competitors (Songsterr AI, Klangio Violin2Notes/Wind2Notes, Songscription) already transcribe strings, winds and keys from any song, so Splitune competes on the practice loop (bar-snapped loops, count-in, stem mixer, confidence display, pedals), not on capability. The empty cells are melody/tab from any song for ukulele, banjo, mandolin and harmonica.
- Cheap side additions: a lead/backing vocal stem (karaoke on our vocals stem plus `subtract`) and the keys measurement (SW `other` on MoisesDB other-keys windows; if it reaches about 6 dB uSDR, keys S rises 3 to 4).
- Measure before building separation: each family's first step is a MoisesDB measurement of an existing SW stem used as a mix-minus proxy.

## Findings

### 5. Recommended order
1. Ukulele plus 5/6-string bass and 7-string guitar: the only new learner group in the top three; default view is chords, so weak separation costs little.
2. Drum-kit pieces: the highest feasibility of any variant (one separator stage on the existing drums stem plus lane focus in views we ship).
3. Saxophone: best-evidenced wind, clean CC-BY evaluation set (ChoraleBricks). Separation risk is why it is third.
4. Acoustic/electric split: start once the Mega-53 acoustic/electric heads (77.6 MB each), run inside the SW guitar stem, give usable splits on the MoisesDB windows (candidate 3 in the guitar list of `separation-improvements-2026-11.md`).
5. Violin/fiddle: highest unstarted demand and ready transcription; gate on the strings stem reaching usable quality on fiddle-over-band material.

### 6. Minimum viable paths

#### 6.2 Drum-kit pieces
- **Scope:** practise one piece of the kit. Solo or mute kick, snare, toms and cymbals (hi-hat with cymbals) in the mixer, with the drum view focused on one lane.
- **Separation route:** SW `drums` → DrumSep, since these models only work on a drum track ([MVSep](https://de.mvsep.com/algorithms/29)).
  - Start with the 5-stem MDX23C (kick 16.66, snare 11.53, toms 12.32 dB on MVSep's 150-track drum set; mirror only, licence undocumented). The alternative is the 6-stem `mdx23c-drumsep` already in the register (14.55 / 9.79 / 10.64), which keeps ride and crash apart. This is candidate 5 in `research/ml/separation-improvements-2026-11.md`.
  - Upgrade to the DrumSep Mel-RoFormer v2 class (kick 18.67, snare 13.56, toms 13.61 dB) if its weights are obtainable (unverified).
  - Ship hi-hat inside a combined "cymbals" stem: hi-hat alone is 3.6–4.7 dB.
  - `drums − piece` gives the "drums minus X" track.
- **Transcription model:** unchanged. The shipped ADTOF 5-class stage (BD, SD, TT, HH, CY) already provides per-piece hits. The 7-class expansion (Riley & Dixon, MDB 0.84) is a later option.
- **Notation view:** the existing drum grid and alphaTex drum staff, plus a new lane focus. It filters `GridHit` lanes and alphaTex notes by articulation and is tied to the mixer's solo/mute, so the focused piece is both heard and highlighted.
- **Reused:** the `drums` profile, ADTOF, levels (`core_groove`/`simplified`/`as_transcribed`), `DrumGrid`, `alphatex-drums.ts` and the count-in and loop tools.
- **New:**
  - A DrumSep step after `separate`, in `stem_post`, with per-piece stem keys and mixer channels.
  - Lane focus UI and stories.
  - The register record. The owner must also clear the PC's rule on external code that blocked loading the checkpoint in step 25 (`services/ml/eval/results/p2d/2026-10-28-phases.md`).
- **Eval set:**
  - 40 MoisesDB 30 s windows chosen like P1 (`eval/p1_moisesdb.py`) from songs with per-piece drum tracks (kick and snare 202 songs, toms 136, hi-hat 115, cymbals 90), scored on SW-separated drums, not oracle drums.
  - The P2d items, to check that per-class onset F1 is unchanged.
  - Optionally a small StemGMD subset (CC-BY-4.0) for drum-only checks.
- **Success criteria (proposed):**
  - Separation: median uSDR at least 10 dB for kick and snare, at least 8 dB for toms, and at least 4 dB for cymbals (labelled "rough").
  - Transcription: no ADTOF per-class F1 regression beyond 0.01.
  - Listening: the owner rates "drums minus snare" and "kick only" usable on at least 8 of 10 songs.
- **Main risk:** the hi-hat is the piece beginners most often want alone, and it is the weakest stem. The MVP relies on lane highlighting from ADTOF hits rather than a clean hi-hat track. Electronic kits (38 MoisesDB songs) may separate worse.
- **Effort:** S–M.


### 7. Recommended against (for now)
| Candidate | Verdict | Why |
|---|---|---|
| Hand percussion (cajon, congas) | Against | Lowest score; small communities, no stroke dataset. Revisit if cajon lands in SW `drums` and maps to ADTOF kick/snare (then it is a drums view) |
| Harmonica | Defer | No stem class anywhere except inside MVSep Wind; needs a hole/bend assigner and a custom tab view |
| Lead/rhythm guitar separation | Against | Songsterr AI ships it; no open model, labels or numbers. Meanwhile: level presets and stereo or acoustic/electric heuristics |
| Banjo, mandolin | Defer | No data; they merge into SW `guitar` |
| 8-string guitar | Against | Tiny demand; needs contract caps and `MAX_STRINGS` lifted |
| Viola, cello, double bass; clarinet, trombone, flute, trumpet | After violin / saxophone | They reuse those paths |
| Regional instruments (guzheng, erhu, sitar, dan bau) | Not scored | Demand figures conflict about 8x and are unverifiable |

## Open questions
- Does SW `other` work as a keys stem, and as a sax stem in horn-only songs? Does ukulele-only audio land cleanly in SW `guitar`? (Method: ML doc's open questions.)
- Which instruments does the owner want covered for the songs they choose? In personal mode that outweighs the market scores.
