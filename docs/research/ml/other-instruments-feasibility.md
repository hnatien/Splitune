---
title: Other instruments — separation and transcription feasibility
---

# Other instruments: separation and transcription feasibility

Evidence for instruments beyond the shipped learner set. Only the drum-kit pieces (step s30) are on an open step; the other families are research notes with no step. Shipped-instrument separation evidence is in `separation-improvements-2026-11.md`. Medium confidence for drum pieces, lead/backing vocals, violin, saxophone and keys; low for ukulele, banjo, mandolin, harmonica and hand percussion (no public annotated audio, so most statements are inference).

## TL;DR
- Separation is the bottleneck for every new family; transcription mostly is not. BS-Roformer-SW has no stem for strings, winds, keys other than piano, or other plucked instruments. In our MoisesDB run it put synths and organs in `other` and output nothing in `piano` on 3 of 25 piano windows (`services/ml/eval/results/sep-robust/2026-11-07-moisesdb.md`).
- Best open per-family separators are tier 2 only: bowed strings `gilliaan` BS-RoFormer v2 (4.69 dB on MVSep's strings set, CC BY-NC-SA), wind Mega 53-stem (8.63 dB). Real-mix peer-reviewed numbers are low (ACMID SCNet: strings 5.93 dB, wind/brass 4.24 dB on MoisesDB + MedleyDB).
- Two variants of shipped instruments are close to ready: drum-kit pieces (DrumSep on the drums stem) and lead vs backing vocals (karaoke model on the vocals stem).
- Mega 53 (MSST v1.0.21, 1.37 GB, author recommends at least 16 GB VRAM) exceeds our 12 GB card; a community mirror splits it into 77.6 MB per-stem heads. Its own per-stem table is on an unnamed set (strings 12.45 there, 0.20 on MVSep's public strings set), so treat it as a ranking hint and measure it.
- Transcription: violin has specialists (MUSC, AGPL-3.0, URMP F1 84.6 with offsets; a Kong-style CRNN trained on MOSA 84.5). Monophonic winds and double bass do better with pitch tracking plus note segmentation than with Basic Pitch (CREPE Notes: 90 % onset F on FiloSax; GPL-3.0 with a non-commercial madmom dependency, so reimplement the method). Ukulele, banjo, mandolin, harmonica, cajón and congas have no public annotated audio.
- Licences are a record, not a gate, in personal mode. Same red tier as today's chains for SW, DrumSep, Mega, becruily; worse for violin (AGPL code or restricted-data weights) and the CC BY-NC-SA strings separator. ChoraleBricks (13 winds, CC-BY-4.0) and Dagstuhl ChoirSet (CC-BY-4.0) are the only clean new evaluation sets found.

## Findings

### 1. How to read this doc
- Scores: S separation, T transcription, L licence, each 1-5 (5 = shipped / permissive; 3 = plausible reuse, red-tier weights; 1 = nothing).
- MVSep leaderboards use whole-clip SDR on private sets of about 1 minute per track, the same family as our uSDR. Banquet reports median full-track SNR, LarsNet nSDR; do not compare across them.
- Mix-minus means building the stem from SW's existing outputs (`vocals, drums, bass, guitar, piano, other`). Every mix-minus statement is inference unless it carries a number.

### 2. Cross-cutting evidence

#### 2.1 MoisesDB: songs containing each stem (tier 1)
Counts decoded from the paper's bar charts (arXiv:2307.15913); 240 songs. Two pairs of fine labels were merged in the PDF text layer, so treat fine counts as +-1 label swap. Top-level counts are unambiguous. MoisesDB is CC BY-NC-SA 4.0.

| Top-level stem | Songs | Fine tracks (songs containing) |
|---|---|---|
| Vocals | 239 | lead male 176, background vocals 127, lead female 69 |
| Drums | 238 | kick 202, snare 202, toms 136, hi-hat 115, overheads 108, cymbals 90, drum machine 38 |
| Bass | 236 | bass guitar 210, bass synth 39, contrabass 9 |
| Guitar | 222 | acoustic 122, distorted electric 113, clean electric 98 |
| Other keys | 110 | synth pad 51, organ 44, synth lead 41 |
| Piano | 110 | grand 94, electric piano 35 |
| Percussion | 99 | a-tonal 87, pitched 18 |
| Bowed strings | 45 | string section 37, other strings 6, cello 2, viola 1 |
| Wind | 26 | brass 13, reeds 9, other wind 5, flutes 2 |
| Other plucked | 7 | banjo/mandolin/ukulele/harp (one label) |

- MoisesDB can evaluate separation of keys, backing vocals, drum pieces and the acoustic/electric split. It cannot evaluate ukulele, banjo, mandolin, harmonica, hand-percussion types, lead vs rhythm guitar or extended-range instruments; solo violin vs a string section is too thin (1-2 songs).
- The authors expect "other plucked" tracks to be hard to distinguish from "guitar".

#### 2.2 MVSep public leaderboards (tier 2)
Datasets are described on MVSep's custom leaderboards page; track sources are not stated.

| Set | Size | Best entry (SDR) | Best open checkpoint we could run |
|---|---|---|---|
| Strings (bowed only) | 30 x ~1 min | MVSEP Strings BSRoformer (2025.09) 5.42 | `gilliaan_bsroformer_bowedstrings_v2` 4.69 (rank 6; 303 MB; CC BY-NC-SA 4.0) |
| Wind (brass + woodwind) | 35 x ~1 min | MVSep Wind BS Roformer (2025.08) 9.82 | `bs_mega_53stem_wind_mvsep.ckpt` 8.63 (rank 2) |
| Lead/Back vocals | 48 x 40 s | "Mel-RoFormer (Karaoke / Duet)" 11.08 lead / 7.14 back (availability unverified) | becruily MelBand Karaoke on extracted vocals 8.88 / 4.73 (no licence stated) |
| Drums, 5 stems | 150 drum-only tracks | DrumSep Mel Band Roformer v2 (4 stems): kick 18.67, snare 13.56, toms 13.61, hh+cymbals 8.77 (download unverified) | MDX23C 5-stem: kick 16.66, snare 11.53, toms 12.32, hh 4.05, cymbals 6.36 (original host deleted, mirror only). The 6-stem MDX23C (aufr33 + jarredou) in our register: 14.55 / 9.79 / 10.64 / 3.20 / 6.08 |
| Guitar | 30 x ~1 min | - | SW 9.01; Mega 8.25 |
| Piano (acoustic + electric) | 50 x ~1 min | - | SW 7.80; `bs_keys_xlancer` 7.78 (SW's own head) |

MVSep also sells service-only models with no published SDR: Plucked Strings (ukulele, banjo, mandolin, dobro, harp, sitar), Lead/Rhythm Guitar, Acoustic and Electric Guitar, Keys, Synth, Percussion (congas and bongos, not cajón), Organ (5.08 on an unnamed set).

#### 2.3 Other cross-cutting numbers
- ACMID SCNet on real MoisesDB + MedleyDB multitracks (arXiv:2510.07840), SDR: acoustic guitar 4.93, electric 4.28, strings 3.72, wind & brass 2.18; with crawled solo audio added 5.49 / 5.72 / 5.93 / 4.24. Its training audio is unreleased.
- Isolating one bowed or wind instrument inside an ensemble is unsolved (SynthSOD-trained models: violin 1.09, viola 1.23, cello 4.51, double bass 0.21 dB on URMP; WASSPA 6.2-6.9 dB synthetic, 0.3-0.4 dB real). Splitune can only target "the strings" or "the horns" in a band mix.
- Query-based separators (Banquet, MuS3D, SAM Audio) have not beaten family-specific checkpoints on band mixes; Banquet's long-tail stems (organ, synths, string section, brass, reeds) are "all still very weak".

### 3. Per-instrument findings

#### 3.6 Keys: synth, organ, electric piano (S 3, T 3, L 3)
- Separation: on 3 MoisesDB windows whose "piano" target is mostly `other_keys`, SW outputs -76 to -91 dB in piano and routes the keys to `other`. The routing fix (Mega-53 keys/synth heads when SW's piano is silent and the tagger hears keys) shipped in step 29 (`separation-improvements-2026-11.md` §5, Results #4). Mix-minus: SW `other` as the keys stem when there are no strings, winds or FX; MoisesDB can measure this (110 + 35 songs).
- Transcription: synthetic numbers only (YourMT3+ on Slakh: organ 73.48, synth lead 84.19, synth pad 45.57). Inference: organ has no hammer transient or decay, so piano models miss onsets (use Basic Pitch or YourMT3+); electric piano is struck and decaying, so Transkun is plausible (A/B it); mono synth leads take the f0 path.

#### 3.7-3.12 Strings, winds, harmonica, hand percussion
- Violin and fiddle: transcription T 4 (specialists above), separation S 2 (family stem only, about 4.7 dB). Gate violin on measuring the strings stem first. VioPTT weights availability and licence are unverified.
- Viola, cello, double bass: S 2, T 3. FiloBass (48 jazz double-bass tracks) is the only data; backing audio must be bought.
- Saxophone, flute, trumpet, clarinet, trombone: S 2-3, T 3-4. Route: f0 tracker (SwiftF0, MIT, ONNX; 46.9 Hz floor excludes double-bass E1 and 5-string-bass B0) plus a CREPE-Notes-style segmenter; evaluate on ChoraleBricks mixed under accompaniment and on separated stems. Filosax is NC research.
- Harmonica and hand percussion (cajon, congas): S 2, T 1-2, no public data. Where SW routes harmonica (`vocals`, `other` or `guitar`) is untested.

#### 3.13 Lead vs backing (harmony) vocals (S 3, T 2, L 3)
- Best 11.08 lead / 7.14 back (§2.2). The open becruily checkpoint on our vocals stem scores 8.88 / 4.73; its Hugging Face repo has no licence or model card. Backing near 4.7 dB is rough; lead near 8.9 dB is good.
- Mix-minus fits: lead from a karaoke model, backing = vocals - lead via the existing `subtract` mode. One MVSep comparison scored a karaoke model lower on extracted vocals than on the mixture (9.67 to 9.36), so test both inputs. MoisesDB background vocals (127 songs) make this measurable.
- Transcription: only a cappella results (Cuesta & Gomez 2022: multi-pitch F 0.85 before voice assignment, 0.75-0.77 after). Nothing evaluates harmony transcription under a lead vocal and a band. Dagstuhl ChoirSet is CC-BY-4.0.

#### 3.14 Drum-kit pieces (S 4, T 3, L 3)
- Separation:
  - Route: SW `drums` then DrumSep. "All models work only with the drum track" (MVSep algorithm 29).
  - Numbers are in §2.2. Hi-hat alone is 3.6-4.7 dB on the 5-stem models.
  - LarsNet (StemGMD Eval, nSDR): kick 27.19, snare 21.77, toms 9.10, hi-hat 6.43, cymbals 4.09. Weights CC BY-NC 4.0; StemGMD is CC-BY-4.0 and 1.13 TB.
  - Our register holds `mdx23c-drumsep`, the 6-stem aufr33 + jarredou model (red tier). Step 25 could not load it because of the PC's rule on code from external sources (`services/ml/eval/results/p2d/2026-10-28-phases.md`).
  - `separation-improvements-2026-11.md` §2 ranks the 5-stem MDX23C (+0.3 to +2.1 dB per piece, but no ride/crash split) as the better candidate.
  - Mix-minus: `drums - piece` gives "drums minus snare" practice tracks directly.
- Transcription: the shipped ADTOF (5 classes) already gives per-piece hits. Riley & Dixon reach 7 classes via DrumSep: global F 0.84 on MDB vs 0.72 for an 8-class baseline (arXiv:2509.24853). STAR Drums at 18 classes: 0.67 / 0.66 / 0.50 on MDB / ENST / RBMA, no weights released.

### 4. Datasets and licences
| Dataset | Content | Licence | Commercial use |
|---|---|---|---|
| ChoraleBricks | 13 winds, 193 tracks, f0 + notes | CC-BY-4.0 | Yes |
| Dagstuhl ChoirSet | choir multitracks, f0 | CC-BY-4.0 | Yes |
| StemGMD | 1.13 TB drum stems | CC-BY-4.0 | Yes |
| FiloBass | 48 jazz double-bass tracks | unclear | Unclear |
| Filosax | 24 h tenor sax | NC research | No |
| Violin Etudes, MOSA, MDB-stem-synth, GOAT | violin / mocap / resynth / guitar | restricted or NC | No |
| URMP | 44 chamber pieces | none stated | Unclear |

## Implications for Splitune
- New instruments are mostly a separation problem. Before building a family, measure SW's existing stems as mix-minus proxies on MoisesDB (`other` for keys, `guitar` for the 7 other-plucked songs, `drums` then DrumSep for drum pieces, vocals then karaoke for backing vocals).
- Cheapest additions with evidence: drum-kit pieces, lead/backing vocal stems, 5/6-string bass (config only).
- Prefer Mega 53's 77.6 MB per-stem heads or family-specific checkpoints (gilliaan strings, 303 MB) and confirm each runs on the RTX 3060.
- Folk plucked instruments, harmonica and hand percussion have no public data; any work starts with a labelled set built from published tabs or scores and rendered audio.

## Open questions
- Does ukulele- or banjo-only material land cleanly in SW `guitar`? Test on the 7 MoisesDB other-plucked songs plus 10 rendered clips.
- What uSDR does SW `other` reach as a keys stem on the 110 MoisesDB other-keys songs? Does Transkun transfer to electric piano?
- Do Mega 53's wind, strings and keys heads run alone on the RTX 3060, and how do they score on MoisesDB windows?
- What lead/backing uSDR does karaoke-on-our-vocals-stem reach on the 127 background-vocal songs?
