---
title: Separation improvements per instrument (2026-11)
---

# Separation improvements per instrument (2026-11)

Evidence behind the shipped separation chains (`services/ml/config/separation.personal.yaml`). Our own measurements: `services/ml/eval/results/p1/`, `sep-robust/`, `sep-improve/`. Datasets are never compared with each other: Multisong (MVSep's hidden vocals/drums/bass/other set), MVSep-Guitar (30 tracks), MVSep-Piano (50 tracks), drumsep5 (MVSep's 150-track drum-kit set), MoisesDB-p1 (our 40 windows). MVSep scores are computed on outputs the submitters upload; "SDR" there is the MSST whole-track SDR, the same formula as our uSDR. Bleedless and fullness are MSST mel-magnitude metrics (0-100).

## TL;DR
- No downloadable model beats BS-Roformer-SW (SW) on drums, bass, guitar or piano on MVSep's sets. Stop looking for a better checkpoint there until something does.
- Vocals is the one instrument with better open checkpoints (unwa Leap Xe, Leap v1, anvuew ft1), but they cost 2 to 7 times Kim's time on the 3060 (Results #1). The part-level head stays Kim until the owner's listening session.
- The biggest measured loss is on loud masters (SW on `limit-XL`, median paired uSDR): MoisesDB-p1 vocals -2.68, drums -1.76, bass -0.76; MUSDB v2 vocals -1.30, drums -1.78, bass -0.30. A pre-separation gain does nothing (Results #2); LimitAug-style fine-tuning is the only remaining lever.
- Not worth it on our hardware: SAM Audio, diffusion refinement, query-conditioned separators, ensembles for guitar or piano (§6).

## Findings

### 0. Corrections and provenance

**Baseline numbers.** SW scores 9.01 on MVSep-Guitar (bleedless 30.67, fullness 16.39) and 7.80 on MVSep-Piano. The best piano entry (7.89, MLSLABS WCJ V2) has no public weights.

**SW's provenance (tier 4 claim, consistent with tier 2 scores).** SW is probably Apple's Logic Pro 11.2 Stem Splitter model extracted from Core ML.
- The deton24 community guide says so; one commenter in MSST issue #248 (2026-10-31) said the developer "is Apple".
- Logic Pro 11.2 and SW score within 0.015 dB on SDR on both sets (MVSep-Guitar 9.0020 vs 9.0120; MVSep-Piano 7.7889 vs 7.8031).
- The original uploader's accounts return 404. Mirrors state "license: unknown". No primary source confirms the extraction; no weight hashes were compared with a Logic Pro file.
- Every SW-initialised model inherits this: X-LANCE, CP-JKU, gilliaan's drums model, any fine-tune of ours. Personal mode records it as a fact, not a gate; nothing built on SW is a path to a hosted mode.
- X-LANCE's `key_mss`, `syn_mss` and `gtr_mss` keep SW's backbone and one of its heads bit for bit (`eval/results/sep-improve/2026-11-08-weights.md`), so `key_mss` and `gtr_mss` output is SW's own.

**audio-separator overlap semantics changed after our pin.** We pin 0.44.5. From 0.47.0 RoFormer `overlap` means the number of overlapping windows (step = chunk / `num_overlap`); before, a step in seconds. Every RoFormer in the map states `overlap`, so an upgrade must convert those values. Later releases add opt-in native fp16 (0.46), refusal of untrusted pickle globals (0.47.2) and mirror-first SHA-256 downloads (0.48; unlisted files need a local checksum entry).

**Vocals ranking differs by dataset.** Our MUSDB windows rank viperx > SW > Kim. MoisesDB and Multisong rank SW above Kim and viperx (Multisong: 11.30, 11.01, 10.87).

### 1. Vocals

Multisong vocals, tier 2 scores:

| Model | SDR | Bleedless | Fullness | Weights licence | In audio-separator |
|---|---|---|---|---|---|
| unwa BS-RoFormer Leap Xe (`pcunwa/BS-Roformer-Leap`, entry 10846) | 11.79 | 38.07 | 18.14 | none | no |
| unwa Leap v1 (entry 10146) | 11.72 | 38.90 | 17.07 | none | no |
| anvuew BS-RoFormer ft1 (entry 10845) | 11.54 | 35.20 | 19.85 | GPL-3.0 | no |
| Shipped: SW / Kim / viperx | 11.30 / 11.01 / 10.87 | 37.27 / 36.51 / - | 16.51 / 16.66 / - | unknown / MIT tag / not stated | yes |

- The three candidates load through the map's `config` path (configs in `services/ml/eval/model-configs/`).
- A seven-model open ensemble scores 11.97 (+0.18 over Xe at about 7x compute).
- Lead vs backing: the best open lead-vocal model is `bs_roformer_karaoke_anvuew.ckpt` (GPL-3.0, in audio-separator; lead SDR 10.17, bleedless 29.20). A karaoke model scored lower on already-extracted vocals than on the mixture, so a "lead only" option is a separate pass on the mixture. Our sets have no lead-vocal reference.

### 2. Drums

- Nothing downloadable beats SW (Multisong drums 14.11). MVSep's ensemble (MelBand + SCNet XL + SW, 14.35) has no public partner weights.
- **Drum sub-stems (drumsep5 SDR, tier 2).** The app does not split the drum stem and no step plans to; this is kept as evidence.

  | Model | Kick | Snare | Toms | Hi-hat | Cymbals | Weights |
  |---|---|---|---|---|---|---|
  | MDX23C 6-stem (aufr33 + jarredou, entry 8195) | 14.55 | 9.79 | 10.64 | 3.20 | 6.08 | in audio-separator |
  | MDX23C 5-stem (jarredou, entry 10713) | 16.66 | 11.53 | 12.32 | 4.05 | 6.36 | mirror only; no ride/crash split |
  | jarredou BS-RoFormer DrumSep small (entry 10825) | 18.16 | 12.81 | 13.52 | 4.67 | 6.66 | no download found |
  | MVSep Mel-RoFormer v2, 4 stems (entry 8249) | 18.67 | 13.56 | 13.61 | 8.77 (hi-hat + cymbals) | | service only |

  - Our own run on 40 MoisesDB windows, from SW's drum stem, median uSDR of the 5-stem / 6-stem: kick 15.45 / 15.36, snare 9.43 / 9.42, toms 8.77 / 8.74, hi-hat 2.71 / 2.55, cymbals 4.61 / 4.35 dB, about 1.4 s per 30 s. So the leaderboard gap nearly vanishes on real stems, snare and cymbals are rough, and a full drums analysis takes 34-39 % longer. The code and reports (`p2k`) are on the unmerged branch `impl/30-drum-kit-pieces` (12f6823).
  - The original hosts of the 5-stem are gone and its licence is undocumented. Both checkpoints are registered with their hashes (`compliance/register/models/mdx23c-drumsep.yaml`, `mdx23c-drumsep5.yaml`).

### 3. Bass

- Nothing downloadable beats SW (Multisong bass 14.62 / bleedless 39.70 / fullness 19.95). The best entry (14.87) needs an MVSep-internal partner.
- Rejected: vocals-first cascade (14.55 vs 14.56 for SW on the mixture); averaging SW 50/50 with htdemucs_ft (-0.40 SDR, -4.9 bleedless).
- Every entry that raises SW's bass fullness lowers its bleedless. If listening confirms "SW bass sounds thin", shift averaging is the lever (5 shifts: 14.79 / 36.67 / 20.77, about 3 bleedless points).
- SDR correlates poorly with listening for bass (rank correlation 0.43; Bereuter & Sontacchi, arXiv:2604.20270). Gaps of 0.1-0.3 dB need a listening check.

### 4. Guitar

MVSep-Guitar (tier 2): SW 9.01; Logic Pro 11.2 9.00; MLSLABS WCJ 8.89 (closed); X-LANCE `gtr_mss` 8.60 (SW's own head); Mega-53 guitar head 8.25; Moises Guitar 6.94; becruily Mel-RoFormer 5.63.
- MoisesDB-p1 agrees: SW over htdemucs_6s by 4.1-4.7 dB, over becruily by 4.5-5.3 dB.
- **Contamination:** chenCFD's Mel-RoFormer guitar (trained on MoisesDB) reports 7.98 on its own validation and scores 2.19 on MVSep-Guitar. MoisesDB-p1 flatters any MoisesDB-trained candidate (X-LANCE, chenCFD, possibly Mega-53), so it cannot decide alone.
- One large loss to becruily (`3c557409-guitar`: 12.74 vs SW 5.00) is a routing case.
- Acoustic vs electric: the Mega-53 heads `bs_mega_53stem_{acoustic,electric}-guitar_mvsep.ckpt` (77.6 MB each) score 5.00 / 8.15 on an unnamed MVSep set. Extract all guitar with SW first, then split inside the guitar stem.
- Lead vs rhythm is closer to a transcription problem than a separation one.
- Published fine-tuning gains are small (htdemucs_6s +0.31 dB; ACMID +0.56 acoustic / +1.44 electric with 26 h of new data).

### 5. Piano and keys

MVSep-Piano (tier 2): MLSLABS WCJ V2 7.89 (closed); SW 7.80; Logic Pro 11.2 7.79; X-LANCE `key_mss` 7.78 (SW's own head); Mega-53 piano / keys heads 6.85 / 6.36; best open ensemble 6.21; htdemucs_6s 2.23.
- SW has no output for synths and organs, so windows whose keys are mostly those get a silent piano stem. The shipped fallback is Mega-53 keys + synth (Results #4), so the "piano" stem is sometimes keys or synth; `stem_post` marks it rough.
- Mega-53 heads on MVSep's unnamed set: organ 10.37, keys 9.30, digital piano 7.96 (1.44 on MVSep-Piano), synth 2.05.
- Conditioning a separator on a tag has no evidence at SW's quality (QSCNet 3.4 dB, Banquet 2.5); a tag can only route to a specialised model.

### 6. Cross-cutting levers

**6.1 Inference settings.** Shipped: SW's chunk and fp16 on CUDA (Results #3 and fp16). Not shipped: shift averaging (Results #5); TTA (L/R swap + polarity: +0.00 to +0.06 SDR at 3x time); more overlap (+0.02 to +0.06 on MVSep, at most 0.13 dB on our P1 clips, 2-4x time).

**6.2 Ensembles.** Measured gains on Multisong: bass +0.25 and drums +0.24 (both need MVSep-internal partners), vocals +0.18 at about 7x compute; none beats SW on guitar or piano. They usually cost 2-5 bleedless points.

**6.3 Post-processing.** Diffusion or consistency refinement (arXiv:2412.06965) gives +0.5 dB on MUSDB at about 15x runtime. Restoration systems (MSR, Apollo) solve a different task.

**6.4 Robustness.**
- Loud masters: loudness-normalised input helped Demucs v3 (Jeon & Lee 2022) but does nothing on RoFormers (Results #2). Two de-limiters exist (becruily BS-RoFormer delimit, CC-BY-NC-4.0; Jeon's De-limiter, MIT), with no separation-after-de-limiting numbers.
- Live and phone recordings: SCNet trained with crowd-noise and room-impulse augmentation lifts noisy-reverberant vocals from 1.46 to 3.15 dB but costs about 1 dB on clean input (arXiv:2607.27828). Route by input type rather than replacing the head.
- Codecs cost at most 1.1 dB uSDR but 10-14 bleedless points.

**6.5 Conditioned and generative separation.** SAM Audio on MUSDB18-HQ: vocals 3.72, drums 5.63, bass 5.14 SDR vs SCNet 10.9 / 11.2 / 9.42; mono, peak VRAM 10,972 MiB (small model) on a 15 s clip. FLOMSS (flow matching) averages 4.34 vs SCNet 9.69, no weights.

**6.6 Fine-tuning on 12 GB.** An SW-sized fine-tune on the 3060 needs LoRA, AMP, gradient checkpointing, about 3 s chunks and batch 1 with accumulation. Expect +0.3 dB-class gains unless new data is added. Fine-tuning on MoisesDB makes MoisesDB-p1 unusable for evaluation, and the result inherits SW's provenance. Datasets: MoisesDB CC BY-NC-SA 4.0, MUSDB18-HQ academic only, MedleyDB CC BY-NC-SA, Slakh2100 CC BY 4.0 (mono, synthetic; has organ and synth).

**6.7 Efficiency.** `mlx-audio-separator` (MIT) is an MLX port of audio-separator: 2.16x on viperx 1297 and 1.40x on htdemucs_ft on an M4 mini, SW 6-17 % faster; it publishes relative-L2 parity, not SDR. No source reports SDR for int8/q8 RoFormers, so do not ship quantised models unmeasured.

## Ranked candidates per instrument

What is left to try, by expected gain per unit of effort on the RTX 3060. A change ships only if `pnpm eval:regression` shows no breach (`08` §4); a listening check (`p1.py export`) follows for any change under 0.5 dB.

### Vocals
1. Leap v1 with abutting windows, or anvuew ft1 (the one with a stated licence), as head: listening session (Results #1).
2. Re-order the chain (SW or viperx head): +0.2 to +0.4 dB over Kim on 19-27 of 30 MoisesDB clips; same session.
3. Lead-vocal option (`bs_roformer_karaoke_anvuew` on the mixture): needs MoisesDB lead/background vocal references.
4. LimitAug-style fine-tune of the head for loud masters; ship only if `limit-XL` gains at least +1 dB with clean no worse than -0.2 dB.

### Drums
1. De-limiter front end (Jeon De-limiter, MIT) for loud masters.
2. Shift averaging: inconclusive on our harness (Results #5).

### Bass
1. Shift averaging with 3 shifts for the bass chain only (Results #5): proposed, not applied.
2. Listening check of "SW bass is thin": export bass items with SW and htdemucs_ft; if SW is not judged thinner, close the issue.

### Guitar
Numbered from 3 because `product/additional-instruments.md` cites candidate 3.

3. Acoustic/electric split inside the SW guitar stem (Mega-53 heads): needs MoisesDB guitar sub-label references; ship only if each part reaches 3 dB uSDR on 70 % of windows that have both.
4. Route to becruily when SW's guitar is far below its usual level: needs a reference-free trigger that fires on at most 10 % of windows.
5. LoRA fine-tune for quiet or buried guitar: needs a non-MoisesDB eval set first.

### Piano and keys
1. Electric piano: Mega-53 digital-piano head, only on MoisesDB windows whose piano is electric.

### Cross-cutting
1. mlx-audio-separator on the Mac worker: ship if the regression suite on the Mac shows no breach and time is at most 0.7x.
2. fp16 on MPS: unmeasured, so the Mac stays fp32.
3. Noise- and reverb-robust model for "own recording" inputs: needs a recorded test set first.
4. MVSep's quality checker is the cheapest independent check for guitar and piano candidates; it needs an account.

## Results (step 29)

Measured 2026-11-08 on MUSDB18-HQ P1 v2 and MoisesDB-p1, `clean` and `aac128` (plus `limit-XL` for #2), on the RTX 3060. Reports: `services/ml/eval/results/sep-improve/2026-11-08-*.md`. "Paired" is the median over clips of candidate minus baseline uSDR.

| # | Experiment | Verdict |
|---|---|---|
| 1 | Leap Xe as vocals head | Quality passes (+0.57 dB v2, +0.70 dB MoisesDB vs Kim at `aac128`), time fails (6.8x Kim; 3.6x with abutting windows). Leap v1 and anvuew ft1 with abutting windows pass: +0.48 / +0.59 dB at 2.45x, +0.48 / +0.56 dB at 2.08x. |
| 2 | Pre-separation gain on hot masters | Falsified: no clip moves by 0.001 dB. BS- and Mel-RoFormer's band split RMS-normalises every band of every frame, so the masks ignore level. Decode clipping costs at most 0.005 dB per stem. |
| 3 | SW chunk length | 13.35 s is shipped: +0.02 to +0.18 dB paired on all five instruments, bass seam 0.47 dB (1.00 at 9.29 s), 1.09x full-song time, 1.8 GB peak. 20 s is inconclusive (similar gains, 1.27x time). |
| 4 | Keys fallback for synth and organ | Shipped: Mega-53 keys + synth when SW's piano is below -40 dB and the tagger hears piano. The 3 silent windows go from 0 to a median 4.46 dB, the 25-window median from 6.39 to 11.84 dB, 5 out-of-sample Slakh windows score 6.08 dB. X-LANCE's synth chain passes too but is in-sample on MoisesDB and runs two models. |
| 5 | Shift averaging | Bass passes with 3 shifts (+0.17 / +0.16 dB paired, `clean` / `aac128`) at 2.91x SW's time; 5 shifts add at most 0.02 dB at 5.06x. Drums inconclusive (+0.13 / +0.08 dB). |
| - | fp16 | Shipped on SW, Kim, viperx and becruily, CUDA only: 0.42-0.49x full-song time, median full-song uSDR +0.00 dB, regression suite 0 of 264 values outside tolerance. |

## Open questions
- Is SW really Logic Pro's model? A weight-hash or architecture comparison with a Logic Pro Core ML file would settle it; ask the owner first, since it is a legal question as much as a technical one.
- Which MoisesDB windows have lead-vs-background vocal and acoustic-vs-electric guitar sub-stems usable as references?
