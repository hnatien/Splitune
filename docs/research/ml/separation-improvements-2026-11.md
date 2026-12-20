---
title: Separation improvements per instrument (2026-11)
---

# Separation improvements per instrument (2026-11)

Evidence behind the shipped separation chains (`services/ml/config/separation.personal.yaml`). Our own measurements: `services/ml/eval/results/p1/`, `sep-robust/`, `sep-improve/` (step 28 and 29). Datasets are never compared with each other: Multisong (MVSep's hidden vocals/drums/bass/other set), MVSep-Guitar (30 tracks), MVSep-Piano (50 tracks), drumsep5 (MVSep's 150-track drum-kit set), MoisesDB-p1 (our 40 windows). MVSep scores are computed on outputs the submitters upload; "SDR" there is the MSST whole-track SDR, the same formula as our uSDR. Bleedless and fullness are MSST mel-magnitude metrics (0-100).

## TL;DR
- No downloadable model beats BS-Roformer-SW (SW) on drums, bass, guitar or piano on MVSep's sets. Remaining gains there are inference settings (+0.03 to +0.17 dB), routing and robustness.
- Vocals is the one instrument with a better open checkpoint (unwa Leap Xe, Leap v1, anvuew ft1), but their cost on the 3060 is high (§1, Results).
- The biggest measured loss is on loud masters (SW on `limit-XL`, median paired uSDR): MoisesDB-p1 vocals -2.68, drums -1.76, bass -0.76; MUSDB v2 vocals -1.30, drums -1.78, bass -0.30. A pre-separation gain does nothing (Results #2); the loss is limiter distortion, and LimitAug-style fine-tuning is the only remaining lever.
- Not worth it on our hardware: SAM Audio (mono, 5-8 dB below discriminative models on MUSDB18-HQ, 10.9 GB peak for the small model on 15 s), diffusion refinement (about 15x runtime for +0.5 dB), query-conditioned separators, ensembles for guitar or piano.

## Findings

### 0. Corrections and provenance

**Baseline numbers.** SW's "9.01" is MVSep-Guitar (entry 9245: 9.0120 / bleedless 30.67 / fullness 16.39); its "7.80" is MVSep-Piano (entry 9578: 7.8031). Multisong has no guitar or piano stem. The best piano entry (7.89, MLSLABS WCJ V2) has no public weights.

**SW's provenance (tier 4 claim, consistent with tier 2 scores).** SW is probably Apple's Logic Pro 11.2 Stem Splitter model extracted from Core ML.
- The deton24 community guide says the Logic Pro 11.2 model was extracted from Core ML and shared; one commenter in MSST issue #248 (2026-10-31) said the developer "is Apple".
- Logic Pro 11.2 and SW score within 0.015 dB on SDR on both sets (MVSep-Guitar 9.0020 vs 9.0120; MVSep-Piano 7.7889 vs 7.8031). Entry 10918 ("BS 6stems guitar") matches Logic Pro to 4 decimals.
- The original uploader's Hugging Face and GitHub accounts return 404. Mirrors (FractalSurfer, elicwhite ONNX, enerjazzer/BS-ROFO-SW-Fixed) state "license: unknown". No primary source confirms the extraction; no weight hashes were compared with a Logic Pro file.
- Every SW-initialised model inherits this: X-LANCE, CP-JKU, gilliaan's drums model, any fine-tune of ours. Personal mode records it as a fact, not a gate; nothing built on SW is a path to a hosted mode.
- X-LANCE's `key_mss`, `syn_mss` and `gtr_mss` keep SW's backbone and one of its heads bit for bit (`eval/results/sep-improve/2026-11-08-weights.md`), so `key_mss` and `gtr_mss` output is SW's own.

**audio-separator overlap semantics changed after our pin.** We pin 0.44.5. From 0.47.0 RoFormer `overlap` means the number of overlapping windows (step = chunk / `num_overlap`); before, a fixed ~8 s step. An upgrade changes speed and output unless the map pins `overlap` explicitly (it does since step 29). Later releases add opt-in native fp16 (0.46), mirror-first SHA-256 downloads (0.48; unlisted files need a local checksum entry) and refusal of untrusted pickle globals (0.47.2).

**SW chunk.** 0.44.5 runs SW at a 9.29 s chunk (409,600 samples); SW's community YAML says 13.35 s (588,800); MVSep's reference run used 20 s (882,000). On Multisong the 20 s run scored +0.07 drums / +0.06 bass over a 13.35 s fp16 overlap-2 run (not a clean ablation: fp16 and overlap also differ). Step 29 tested it (Results #3).

**Bass fullness.** Multisong puts SW's bass fullness mid-pack (19.95); our MUSDB v2 AAC put it lowest of three (10.2 vs htdemucs_ft 11.4). Different datasets; listening decides.

**Vocals ranking differs by dataset.** Our MUSDB windows rank viperx > SW > Kim. MoisesDB and Multisong rank SW above Kim and viperx (Multisong vocals: SW 11.30, Kim 11.01, viperx 10.87).

### 1. Vocals

Multisong vocals, tier 2 scores, checkpoints released since 2025-06:

| Model | SDR | Bleedless | Fullness | Weights licence | In audio-separator |
|---|---|---|---|---|---|
| unwa BS-RoFormer Leap Xe (`pcunwa/BS-Roformer-Leap`, entry 10846) | 11.79 | 38.07 | 18.14 | none (discussion #4 asks, no reply) | no |
| unwa Leap v1 (entry 10146) | 11.72 | 38.90 | 17.07 | none | no |
| anvuew BS-RoFormer ft1 (entry 10845) | 11.54 | 35.20 | 19.85 | GPL-3.0 | no |
| Shipped: SW / Kim / viperx | 11.30 / 11.01 / 10.87 | 37.27 / 36.51 / - | 16.51 / 16.66 / - | unknown / MIT tag / not stated | yes |

- Xe is a dim-256, depth-16 BS-RoFormer (66.8 M parameters, 268 MB) with standard MSST `BSRoformer` config keys. It loads through our map's `config` path (configs pinned in `services/ml/eval/model-configs/`). A tester reports Xe "is not catching some BVs" (tier 4).
- Ensembles give small gains at large cost: a seven-model open ensemble scores 11.97 (+0.18 over Xe, about 7x compute); becruily's two-model ensemble scored below its better component.
- Lead vs backing: the best open lead-vocal model is `bs_roformer_karaoke_anvuew.ckpt` (GPL-3.0, in audio-separator; lead SDR 10.17, bleedless 29.20). Running a karaoke model on already-extracted vocals scored lower than on the mixture, so a "lead only" option is a separate pass on the mixture. Our sets have no lead-vocal reference.
- TTA (+0.03 to +0.06 SDR at 3x time) and overlap 50 % to 87 % (+0.06) are smaller than the paired differences we can resolve on 19-31 clips.

### 2. Drums

- Nothing downloadable beats SW (Multisong drums 14.11). MVSep's ensemble (MelBand + SCNet XL + SW, 14.35) has no public partner weights. The X-LANCE drums mirror scores identically to SW's file (14.0343); single-stem dim-256/depth-12 files share a byte size, so check hashes, not size.
- SW inference settings on Multisong drums: 588,800 chunk fp16 overlap 2: 14.04; 882,000 chunk: 14.11; BigShifts 5: 14.28 (bleedless 44.45). fp16 costs nothing measurable (14.0486 vs 14.0413). TTA adds +0.00 to SCNet XL drums.
- **Drum sub-stems (drumsep5 SDR, tier 2):**

  | Model | Kick | Snare | Toms | Hi-hat | Cymbals | Weights |
  |---|---|---|---|---|---|---|
  | MDX23C 6-stem (aufr33 + jarredou), our eval candidate (entry 8195) | 14.55 | 9.79 | 10.64 | 3.20 | 6.08 | in audio-separator |
  | MDX23C 5-stem (jarredou, entry 10713) | 16.66 | 11.53 | 12.32 | 4.05 | 6.36 | MSST only; no ride/crash split |
  | jarredou BS-RoFormer DrumSep small, 2026-10 (entry 10825) | 18.16 | 12.81 | 13.52 | 4.67 | 6.66 | no download found |
  | MVSep Mel-RoFormer v2, 4 stems (entry 8249) | 18.67 | 13.56 | 13.61 | 8.77 (hi-hat + cymbals) | | service only |

  - The 5-stem beats the 6-stem by +2.11 / +1.74 / +1.68 / +0.85 / +0.28 dB (computed) but loses the ride/crash split.
  - The 5-stem's original host is deleted and its licence is undocumented. The mirror `mdx23c_drumsep_5stem_aufr33_jarredou.ckpt` (`noblebarkrr/mvsepless_resources`, mdx23c folder) scores the same; openmirlab found no intact original, so verify the hash. jarredou's accounts return 404.
  - Commercial references on drumsep5: iZotope Photon kick 17.19, Logic Pro 13 kick 16.65 (Logic Pro 13.0, 2026-11-06, added kit-piece splitting).
  - Kit-piece separation helps transcription: the 6-stem MDX23C front end raised 8-class drum transcription F from 0.72 to 0.84 (MDB) and 0.65 to 0.76 (ENST), but RBMA fell 0.58 to 0.56 (Riley & Dixon, arXiv:2509.24853).
- gilliaan drums v1 is an SW fine-tune "focused on fullness" (CC-BY-NC-SA-4.0, no metrics).
- Loud masters: no 2025-26 musdb-XL result exists for RoFormers. Two de-limiters exist (becruily BS-RoFormer delimit, CC-BY-NC-4.0, no metrics; Jeon's De-limiter, MIT, 24.0 dB SI-SDR on musdb-XL), with no separation-after-de-limiting numbers.

### 3. Bass

- Nothing downloadable beats SW (Multisong bass 14.62 / bleedless 39.70 / fullness 19.95). The best entry is an SCNet XL + SW ensemble (14.87), whose partner is MVSep-internal. X-LANCE `bass_mss` is SW's bass head.
- Rejected: vocals-first cascade (14.55 vs 14.56 for SW on the mixture); averaging SW 50/50 with htdemucs_ft (-0.40 SDR, -4.9 bleedless). The fallback chain stays a fallback, not an average.
- Every entry that raises SW's bass fullness lowers its bleedless: BigShifts 5: 14.79 / 36.67 / 20.77; SCNet XL + SW: 14.87 / 36.52 / 21.01. If "SW bass sounds thin" is confirmed by listening, shift averaging is the lever (about 3 bleedless points).
- SDR correlates poorly with listening for bass (rank correlation 0.43 on MUSHRA data; Bereuter & Sontacchi, arXiv:2604.20270). Gaps of 0.1-0.3 dB need a listening check.

### 4. Guitar

MVSep-Guitar (tier 2): SW max overlap 9.01 / 30.67 / 16.39; Logic Pro 11.2 9.00; MLSLABS WCJ 8.89 (closed); X-LANCE `gtr_mss` 8.60 (SW's own head, scored at unstated overlap); Mega-53 guitar head 8.25; Moises Guitar 6.94; becruily Mel-RoFormer 5.63 (from the instrumental) / 5.29 (from the mixture).
- Our MoisesDB-p1 agrees on the ranking (SW over htdemucs_6s by 4.1-4.7 dB, over becruily by 4.5-5.3 dB).
- **Contamination:** chenCFD's Mel-RoFormer guitar (trained on MoisesDB) reports 7.98 on its own validation and scores 2.19 on MVSep-Guitar. X-LANCE also trained on MoisesDB. MoisesDB-p1 flatters any MoisesDB-trained candidate, so it cannot decide alone.
- No SW + dedicated-guitar ensemble has been measured; a weak partner (becruily, 3.7 dB lower) would hurt. The one large loss (`3c557409-guitar`: becruily 12.74 vs SW 5.00) is a routing case.
- Acoustic vs electric: the Mega-53 heads `bs_mega_53stem_{acoustic,electric}-guitar_mvsep.ckpt` (77.6 MB each) score acoustic 5.00 / electric 8.15 on an unnamed MVSep set. LALAL.AI went the other way and merged them into one "Guitars" stem. Extract all guitar with SW first, then split inside the guitar stem.
- Lead vs rhythm is closer to a transcription problem: Yousician found strum detection better on htdemucs's "other" stem than on htdemucs_6s guitar (F1 96.9 vs 95.4, arXiv:2510.05756).
- Fine-tuning gains are small (community htdemucs_6s +0.31 dB; ACMID +0.56 acoustic / +1.44 electric with 26 h of new data). Synthetic-only training transfers poorly.

### 5. Piano and keys

MVSep-Piano (tier 2): MLSLABS WCJ V2 7.89 (closed); SW max overlap 7.80; Logic Pro 11.2 7.79; X-LANCE `key_mss` 7.7772 (SW's own piano head); Mega-53 piano / keys heads 6.85 / 6.36; best open ensemble 6.21; htdemucs_6s 2.23.
- The silent piano windows are synth and organ: the MoisesDB target there is mostly `other_keys` (organ, electric organ, synth lead and pad), which SW has no output for.
- Models that target them: the Mega-53 heads `bs_mega_53stem_{organ,synth,keys,digital-piano}_mvsep.ckpt` (organ 10.37, keys 9.30, synth 2.05, digital piano 7.96 SDR on MVSep's unnamed set; MVSep's own design runs Mega-53 first to detect which instruments are present); X-LANCE's synth chain (`syn_mss.pth` then `syn_mss1.pth`, first on MSR synthesizers at 2.26 dB Multi-Mel-SNR, trained on MoisesDB so in-sample for us); CP-JKU's 8-stem SW fine-tune (licence unverified). Synth is hard everywhere; organ looks tractable.
- A tag can guide separation as a router that picks a specialised model. There is no evidence it works as a condition inside a model at SW's quality (QSCNet 3.4 dB vs Banquet 2.5 piano median SNR on MoisesDB clips; QSCNet has no code).
- Fine-tuning data: Slakh2100 (CC BY 4.0) has organ and synth but is mono and synthetic. MSST supports LoRA fine-tuning; no published gains.

### 6. Cross-cutting levers

**6.1 Inference settings.**

| Lever | Evidence | Cost |
|---|---|---|
| SW chunk length | 20 s: +0.06/+0.07 bass/drums vs 13.35 s (Multisong); tested in step 29 | fewer windows, more VRAM |
| fp16 / autocast | no SDR loss (14.0486 vs 14.0413 drums) | faster; shipped on CUDA |
| BigShifts (time-shift averaging) | 5 shifts: drums +0.17, bass +0.16 SDR, bass fullness +0.82, bleedless -3.0 | about 5x SW time; not in audio-separator |
| TTA (L/R swap + polarity) | +0.00 to +0.06 SDR; keys bleedless -3.95 | 3x |
| Overlap up | +0.02 to +0.06 (MVSep); our P1 at most 0.13 dB on 30 s clips | 2-4x |

**6.2 Ensembles.** avg_wave is best for SDR. Measured gains on Multisong: bass +0.25 and drums +0.24 (both need MVSep-internal partners), vocals +0.18 (seven open models, about 7x compute); none beats SW on guitar or piano. Ensembles that raise SDR usually cost 2-5 bleedless points and gain fullness. audio-separator ensembles natively (`--extra_models`, `--ensemble_algorithm`).

**6.3 Post-processing.** Diffusion or consistency refinement (arXiv:2412.06965) gives MUSDB-only +0.5 dB average at about 15x runtime. MSR restoration systems and Apollo models (trained on MP3 artefacts, NC or no licence) solve a different task. Restoration is lower value for practice stems than separation.

**6.4 Robustness.**
- Loud masters: Jeon & Lee 2022 (Demucs v3) found loudness-normalised input shrank most of the musdb-XL drop; it did nothing on RoFormers (Results #2). Most of SW's earlier loss was audio-separator's output rescaling, fixed in step 28. Lossy decodes of a -6 LUFS master peak at 1.05-1.53 and are clipped in the decode cache, costing at most 0.005 dB per stem.
- Live and phone recordings: SCNet trained with crowd-noise and room-impulse augmentation lifts noisy-reverberant vocals from 1.46 to 3.15 dB but costs about 1 dB on clean input (CrowdioSet/PaRIRset, arXiv:2607.27828). Route by input type (the "own recording" mode) rather than replacing the head.
- Codecs: our codec cost is at most 1.1 dB uSDR but 10-14 bleedless points.

**6.5 Conditioned and generative separation.** SAM Audio (text-prompted, MUSDB18-HQ): vocals 3.72, drums 5.63, bass 5.14 SDR vs SCNet 10.9 / 11.2 / 9.42; mono 48 kHz, watermarked, peak VRAM 10,972 MiB (small) to 20,568 MiB (large) on a 15 s clip. Not viable on the 3060. FLOMSS (flow matching) averages 4.34 SDR vs SCNet 9.69, no weights.

**6.6 Fine-tuning on 12 GB.** MSST configs assume 48 GB. An SW-sized fine-tune on the 3060 needs LoRA, AMP, gradient checkpointing, about 3 s chunks and batch 1 with accumulation (check with `msst check --mode full`). Expect +0.3 dB-class gains unless new data is added. Fine-tuning on MoisesDB makes MoisesDB-p1 unusable for evaluation, and the result inherits SW's provenance. Datasets: MoisesDB CC BY-NC-SA 4.0, MUSDB18-HQ academic only, MedleyDB CC BY-NC-SA, Slakh2100 CC BY 4.0 (mono, synthetic), RawStems (annotations Apache-2.0, audio rights retained).

**6.7 Efficiency.** `mlx-audio-separator` (MIT) is an MLX port of audio-separator: 2.16x on viperx 1297 and 1.40x on htdemucs_ft on an M4 mini, SW profile "bit-identical" and 6-17 % faster; it publishes relative-L2 parity, not SDR. No source reports SDR for int8/q8 RoFormers (BSRoformer.cpp), so do not ship quantised models unmeasured. Moises-Light has no official code or weights.

## Ranked candidates per instrument

Ranking is by expected gain per unit of effort on the RTX 3060. A change ships only if `pnpm eval:regression` shows no breach (uSDR or SI-SDR no worse than -0.5 dB; bleedless or fullness no worse than -2; time no worse than x1.25 unless the change is a cost trade); a listening check (`p1.py export`) follows for any change under 0.5 dB. Personal mode records licences and does not gate on them.

### Vocals
1. Leap Xe as head: Multisong +0.78 SDR vs Kim, +0.49 vs SW. Tested (Results #1).
2. Re-order the chain (SW or viperx head): +0.2 to +0.4 dB over Kim on 19-27 of 30 MoisesDB clips; listening session only.
3. anvuew ft1: +0.53 vs Kim, the alternative with a stated weights licence (GPL-3.0).
4. Leap v1 + Xe average: expected at most +0.1 to 0.2 over the better single model.
5. Lead-vocal option (`bs_roformer_karaoke_anvuew` on the mixture): needs MoisesDB lead/background vocal references.
6. LimitAug-style fine-tune of the head: the only remaining lever for loud masters; ship only if `limit-XL` gains at least +1 dB with clean no worse than -0.2 dB.

### Drums
1. SW chunk 13.35 s: shipped (Results #3).
2. Shift averaging (BigShifts 3-5): Multisong drums +0.17 at 5 shifts; inconclusive on our harness (Results #5).
3. fp16: shipped.
4. De-limiter front end (Jeon De-limiter, MIT): only if loud masters still lose more than 1 dB.
5. **Kit pieces: MDX23C DrumSep 5-stem instead of 6-stem.** drumsep5 +0.28 to +2.11 dB per piece; loses the ride/crash split; same compute as 6-stem; MIT code, undocumented weights, undisclosed training data. Needs MSST loading and a hash check. Our sets have no kit-piece references (the P2d data is gone), so testing needs a drumsep5-style set or ADT F1. Step 29's optional 5-stem comparison was not run (drumsep5 has mixtures only). Open step: s30.

### Bass
1. SW chunk 13.35 s: shipped.
2. Shift averaging with 3 shifts: passes on bass (Results #5), proposed for the bass chain only.
3. Listening check of "SW bass is thin": export bass items with SW and htdemucs_ft; if SW is not judged thinner, close the issue.

### Guitar
1. SW chunk length: shipped.
2. SW + X-LANCE `gtr_mss` average: `gtr_mss` is SW's own head, so there is nothing to gain.
3. Acoustic/electric split inside the SW guitar stem (Mega-53 heads): needs MoisesDB guitar sub-label references; ship as a feature only if each part reaches 3 dB uSDR on 70 % of windows that have both.
4. Route to becruily when SW's guitar is far below its usual level: needs a reference-free trigger that fires on at most 10 % of windows.
5. LoRA fine-tune for quiet or buried guitar: needs a non-MoisesDB eval set first.

### Piano and keys
1. Keys fallback for synth and organ: shipped (Results #4).
2. Electric piano: Mega-53 digital-piano head as a partner scores 7.96 on the unnamed MVSep set but 1.44 on MVSep-Piano; try only on MoisesDB windows whose piano is electric.
3. Not recommended: `key_mss` (equals SW), ensembles, Banquet, QSCNet, SAM Audio.

### Cross-cutting
1. Pin `overlap` and chunk for every RoFormer in the map before any audio-separator upgrade. Done in step 29 for overlap and for SW's and Mega-53's chunk; other RoFormers' chunks come from their own model configs.
2. **Pin our own hashed copies of SW and DrumSep.** The original hosts are gone (jarredou's accounts return 404). `compliance/register` records the hashes; they must match the mirror files.
3. mlx-audio-separator on the Mac worker: about 2x on RoFormers; ship if the regression suite on the Mac shows no breach and time is at most 0.7x.
4. Noise- and reverb-robust model for "own recording" inputs: needs a recorded test set first.

## Results (step 29)

Measured 2026-11-08 on MUSDB18-HQ P1 v2 and MoisesDB-p1, `clean` and `aac128` (plus `limit-XL` for #2), on the RTX 3060. Reports: `services/ml/eval/results/sep-improve/2026-11-08-*.md`. "Paired" is the median over clips of candidate minus baseline uSDR.

| # | Experiment | Verdict |
|---|---|---|
| 1 | Leap Xe as vocals head | Quality passes (+0.57 dB v2, +0.70 dB MoisesDB vs Kim at `aac128`), time fails (6.8x Kim; 3.6x with abutting windows). Leap v1 and anvuew ft1 with abutting windows pass: +0.48 / +0.59 dB at 2.45x, +0.48 / +0.56 dB at 2.08x. Leap v1 with abutting windows goes to the listening session; the head stays Kim until the ratings. |
| 2 | Pre-separation gain on hot masters | Falsified: no clip moves by 0.001 dB. BS- and Mel-RoFormer's band split RMS-normalises every band of every frame, so the masks ignore level. Decode clipping costs at most 0.005 dB per stem, so the decode cache stays as it is. |
| 3 | SW chunk length | 13.35 s passes and is shipped: +0.02 to +0.18 dB paired on all five instruments, bass seam 0.47 dB (1.00 before), 1.09x full-song time, 1.8 GB peak. 20 s is inconclusive (similar gains, 1.27x time). |
| 4 | Keys fallback for synth and organ | Passes and is shipped: Mega-53 keys + synth when SW's piano is below -40 dB and the tagger hears piano. The 3 silent windows go from 0 to a median 4.46 dB, the 25-window median from 6.39 to 11.84 dB, 5 out-of-sample Slakh windows score 6.08 dB. X-LANCE's synth chain passes too but is in-sample on MoisesDB and runs two models. |
| 5 | Shift averaging | Bass passes with 3 shifts (+0.17 / +0.16 dB paired, `clean` / `aac128`) at 2.91x SW's time; 5 shifts add at most 0.02 dB at 5.06x. Drums inconclusive (+0.13 / +0.08 dB). Proposed, not applied: 3 shifts for the bass chain only. |
| - | fp16 | Passes and is shipped on SW, Kim, viperx and becruily, CUDA only: 0.42-0.49x full-song time, median full-song uSDR +0.00 dB, regression suite 0 of 264 values outside tolerance. MPS is unmeasured, so the Mac stays fp32. |

Harness: virtual models (ensembles, routing), wrapper inference keys (`chunk`, `gain`, `shifts`, `autocast`, `sample_rate`) and eval-only checkpoints through the `config` path are built. Lead-vocal, kit-piece and acoustic/electric references are still missing.

## Implications for Splitune
- Vocals is the only instrument where a checkpoint swap is likely to pay off; the head stays Kim until the listening session.
- For drums, bass, guitar and piano, stop looking for a better downloadable checkpoint until something beats SW on MVSep. Spend effort on SW's inference settings, loud-master robustness (fine-tuning only) and the keys fallback.
- The keys fallback changes what "piano" means: the stem is sometimes keys/synth, so the stem label and quality hint should say which model produced it (doc 06 quality hints).
- Provenance: SW's probable Apple origin is recorded in `compliance/register/models/bs-roformer-sw.yaml`. Leap and Leap Xe have no licence; anvuew ft1 is GPL-3.0. None of this blocks personal mode; fine-tuning SW does not lead to a hosted mode.
- MoisesDB-p1 is contaminated for any MoisesDB-trained candidate (X-LANCE, chenCFD, possibly Mega-53). Uploading outputs to MVSep's quality checker is the cheapest independent check for guitar and piano; it needs an account.

## Open questions
- Is SW really Logic Pro's model? A weight-hash or architecture comparison with a Logic Pro Core ML file would settle it; ask the owner first, since it is a legal question as much as a technical one.
- Which MoisesDB windows have lead-vs-background vocal and acoustic-vs-electric guitar sub-stems usable as references?
- Is a licence-clean drum kit-piece model available? Every downloadable DrumSep is undocumented.
