---
title: Evaluation harness and Phase 0 prototypes
workstream: engineering
last_researched: 2026-10-20
confidence: medium
---

# Evaluation harness and Phase 0 prototypes

Executable plans for the seven prototypes defined in `research/ml/pipeline-overview.md` §4, plus the harness they share. Gates are copied from the research docs and must be written down **before** each run. Results go into `services/ml/eval/results/<prototype>/<date>.md` and update the relevant decision (D2–D12) in `research/product/recommendations-and-decisions.md`.

> **Personal mode is current (`25-personal-mode.md`).** Changes to this plan: P1 compares **open models only** (htdemucs_6s, htdemucs_ft, BS-/Mel-RoFormer community checkpoints, SCNet XL, MSST 53-stem if memory allows) and the owner (plus any willing friends) can be the raters; vendor trials and terms requests are dropped. Any dataset may be used for evaluation and fine-tuning (MUSDB18-HQ, MoisesDB, MAESTRO, GuitarSet, MDB Drums, ENST…) along with songs from the owner's own library; the "owned recordings only" rule and the NC eval/training separation no longer apply. P4 measures latency on the owner's Mac (MPS) instead of a Modal L4 — pass target "full analysis ≤3 min, beat grid ≤15 s for a 4-min song". P2 adds YourMT3+ and Aria-AMT as candidates; P6 adds madmom. The ML regression suite runs locally (`pnpm eval:regression`).

## TL;DR
- **Build the harness first (week 0–1):** test-set registry, `mir_eval`/`museval` scoring CLI, a blind A/B listening web page, and result reports. Every prototype reuses it, and it later becomes the ML regression suite in CI.
- **All audio is lawfully obtained:** Splitune-owned multitrack recordings with MIDI capture, purchased files, CC-BY datasets for training-side checks. "YouTube-style" means re-encoding to ~128 kb/s AAC/Opus, never ripped audio (`research/legal/youtube-copyright-and-platform-policy.md`).
- **NC datasets (MUSDB18-HQ, MoisesDB, MAESTRO) are evaluation-only** and live in a separate bucket and pipeline from anything used for training (`research/ml/datasets-metrics-and-licensing.md`).
- **Order:** P1 separation listening test and P3 fret DP in parallel → P2 stems vs mixture, P7 time-stretch, P4 L4 latency/cost, P6 chords → P5 live mic (can slip to week 5–6).

## 1. Harness components (`services/ml/eval/`)

| Component | Implementation | Notes |
|---|---|---|
| Test-set registry | `eval/sets/*.yaml`: id, files (bucket keys), licence, provenance, annotations path, split, tags (genre, live/studio, codec) | No file without a licence field; CI rejects missing provenance |
| Codec simulator | `ffmpeg -c:a aac -b:a 128k` and `libopus 128k` round-trips; loudness normalised with `pyloudnorm` | Produces "YouTube-style" variants of owned audio |
| Scoring CLI | `uv run splitune-eval score --task {notes,chords,beats,sep,melody,tab}` wrapping `mir_eval` (transcription, chord, beat, melody) and `museval`/MSST metrics | Always prints metric variant (cSDR vs uSDR; onset vs onset+offset F1; WCSR vocabulary) |
| Tab metrics | String/fret agreement, TDR, span-violation rate, implemented in `eval/tab_metrics.py` against GuitarSet JAMS | Calls `packages/music-core` via its Node CLI (`pnpm --filter music-core cli fret`) so the evaluated code is the shipped code |
| Listening-test app | Small web page in `apps/listening` (same stack as the web app): blind, randomised order, 1–5 "could I practise with this?", pairwise preference, rater metadata; results to Postgres | Raters log in with a magic link; no audio leaves Splitune storage; signed URLs expire in 1 h |
| Reports | Markdown + CSV per run with git sha, model refs (from the licence register), dataset ids, metric variant, date | Linked from the decision log |
| Provider adapters | Same `separate()` / `transcribe()` interfaces as production (`06-ml-pipeline-service.md`) | Guarantees we test what we ship |

## 2. In-house licensed test set (week 0–2)
- **Recording plan:** 30–40 short songs or excerpts in target genres (pop, rock, acoustic singer-songwriter, live-room takes), recorded by hired session players under a work-for-hire agreement that assigns Splitune all rights, including ML training and evaluation.
- **Ground truth captured at the source:** DI + mic for guitar and bass, MIDI pickup or hexaphonic pickup for guitar where possible, digital piano MIDI out, e-kit MIDI plus acoustic overheads for drums, per-track stems, click-free tempo maps plus human beat/downbeat annotation.
- **Annotations:** chords (Harte syntax, majmin and sevenths), sections, tab verified by the player. Use Label Studio with an audio template; store in JAMS.
- **Mastered variants:** mix and master each song "commercially loud" plus the codec variants above, so separation sees realistic inputs.
- **Example songs (M13)** come from the same sessions: 3–5 fully cleared songs whose precomputed analyses ship with the app (`13-import-onboarding-and-youtube-embed.md`).
- Budget and rights checklist: open question QP3 in `research/open-questions-and-risks.md`.

## 3. Prototype plans

### P1. Separation blind listening test (~1.5 weeks) — decides D2, D11
- **Inputs:** 20 clips × 30 s from the owned set and purchased files, re-encoded to ~128 kb/s; genres as above.
- **Systems:** AudioShake, Music.AI, LALAL.AI (trial accounts set up by a human; see `00-tech-stack.md` vendor section) vs `htdemucs_6s` (self-hosted, R&D only), with BS-Roformer SW as an R&D-only ceiling.
- **Outputs per clip:** guitar stem, piano stem (where present), "mix minus guitar/piano".
- **Raters:** ≥5 learners + 2 teachers, blind; 1–5 "could I practise with this?" and pairwise preference.
- **Pass:** at least one vendor has median ≥4 on ≥70% of guitar clips and ≥60% of piano clips, and beats `htdemucs_6s` in ≥70% of pairs.
- **Fail:** MVP stem menu = vocals, drums, bass + mix-minus; guitar/piano isolation labelled "rough".
- **Also collect:** vendor written terms on per-user retention, training on uploads, deletion SLAs, volume price and per-stem vs per-job billing (QL5, QM8).

### P2. Transcription on stems vs mixture (~2 weeks) — decides M9 scope, D3, D11
- Basic Pitch (guitar, bass, vocals) and Transkun V2 (piano) on (a) mixture, (b) winning vendor's stems.
- Ground truth: owned set, 10 excerpts per instrument.
- Metrics: onset F1 and onset+offset F1 (`mir_eval`, 50 ms / 50 cents).
- **Pass:** stem ≥ mixture, and absolute onset F1 ≥0.70 guitar, ≥0.80 piano-in-band.
- **Fail:** that instrument ships chords + roll/f0 and hides note-exact notation.
- **By-product:** the labelled set used to fit confidence calibration (isotonic regression per model) for `05-analysis-schema.md`.

### P3. Fret-assignment DP on GuitarSet (~1 week) — decides D3 fret strategy
- GuitarSet (CC-BY-4.0) ground-truth notes → `music-core` DP; then Basic Pitch notes from GuitarSet audio → DP.
- **Pass:** ≥0.90 string/fret agreement on ground-truth notes, 100% span compliance, 3 guitarists rate playability ≥ Guitar Pro 8 on 10 excerpts.
- **Fail:** roadmap a learned assigner; default rhythm parts to chord diagrams.

### P4. End-to-end latency and cost on one L4 (~1 week) — decides D6, D10 margins
- Full chain per song-minute on Modal L4: decode, `htdemucs` (separation proxy), Beat This!, `allin1`, Basic Pitch ×3, Transkun, RMVPE, finalize.
- Measure GPU-seconds per stage, peak VRAM, cold start with and without memory snapshots, time to first result.
- **Pass:** ≤6 GPU-s per song-minute total; beat grid ≤10 s for a 4-min song; full results ≤90 s p50 warm.
- **Fail:** smaller models (SCNet-S, Beat This! small), keep vendor separation longer, re-run the cost model in `research/ml/deployment-and-inference.md`.

### P5. Live mic pitch on phones (~1 week; may slip to week 5–6) — gates V7 (D12)
- SwiftF0 and PESTO v2 via ONNX Runtime Web in mobile Safari and Chrome Android, and in a native harness for comparison; iPhone 15-class + mid-range Android.
- Material: sung scales, guitar single notes, bass open strings; quiet room and backing track aloud.
- **Pass:** mic-to-display <50 ms, RPA ≥90% voice and guitar, bass E1 tracked by at least one tracker (SwiftF0 floor is 46.9 Hz, so expect CREPE-tiny or pYIN for bass).
- Also record: `AudioContext.baseLatency`/`outputLatency`, input latency via loopback, CPU %.

### P6. Chords on mixture vs no-drums stem (~1 week) — decides M8 emphasis, D4
- 30 hand-annotated songs; consonance-ACE and BTC on mixture, no-drums stem, and fusion with bass root.
- Metrics: WCSR majmin, sevenths, majmin_inv.
- **Pass:** majmin ≥0.75 on the best input. **Fail:** chord correction becomes central to the UX.

### P7. Time-stretch listening test (~1 week) — decides D5, informs D9
- 10 clips × {Signalsmith, Rubber Band R3 (R&D licence only for the test), AVAudioUnitTimePitch, Chromium WSOLA, Sonic} × {0.5×, 0.75×} × {full mix, guitar stem, drum stem}.
- Also: Signalsmith CPU in Safari AudioWorklet on iPhone and in Chrome on a mid-range Android, with 4 stems decoded and one stretcher (Option C).
- **Pass:** Signalsmith median within 0.5 of R3 at 0.5×, and CPU within the budget in `11-audio-engine.md`.
- **Fail:** budget the Rubber Band commercial licence (confirm app-store coverage first) or offline pre-render at fixed speeds.

## 4. From prototypes to CI regression
- Freeze each prototype's dataset + metric + threshold as a regression test in `services/ml/eval/regression.yaml`.
- Nightly job (GPU, small subset) and on every change to `services/ml/**` or model refs: fail if any metric drops by more than the tolerance (e.g. 1 point onset F1, 0.5 dB SDR, 1 point WCSR).
- Store per-run metrics in the experiment tracker (`00-tech-stack.md`) tagged with `pipeline_version`.

## 5. Week-by-week (Phase 0)
| Week | Work | Exit |
|---|---|---|
| 0–1 | Harness skeleton, codec simulator, scoring CLI, listening app; vendor trials and terms requests; recording sessions booked | Harness scores 10 clips end to end |
| 1–2.5 | P1 and P3 in parallel | Gate results recorded |
| 2–4 | P2, P7, P4, P6 | Updated cost model, stem menu, chord UX emphasis |
| 4–6 | P5; web practice-screen prototype usability rounds (8–10 P1 + P3 learners); fake-door pricing | Go/no-go on D1 file step, D10 price band, D11 instruments |

## Implementation notes (step 06, 2026-10-20)
- `services/ml/eval` is the uv workspace member `splitune-eval` (`src/splitune_eval/`, tests in `eval/tests/`); P3's `tab_metrics.py` moved into the package; `eval/p3_*.py` stay as the P3 scripts.
- **Registry:** `eval/sets/<id>.yaml` — `id`, `description`, `licence`, `provenance` (both required; loading fails otherwise and a test checks every registered set), `root` (default base `~/datasets`, `SPLITUNE_DATASETS_DIR` overrides), `split`, `tasks`, `tags`, and `items` or an `item_template` (glob + optional regex on the stem + `{stem}`/`{suffix}` templates). First set: `guitarset-mic-beats` (120 GuitarSet mic excerpts, progression 1 of each style, all players).
- **CLI:** `uv run splitune-eval sets [--check]`, `codec IN OUT --codec aac|opus [--bitrate 128k]` (round-trip + pyloudnorm to −14 LUFS, float WAV), `predict --task beats --set ID --out DIR [--model] [--codec]` (runs the shipped decode + beats stage code in-process and writes `<item>.beats.json` + `predict.json` with model refs, device and timings), `score --task {beats,notes,chords,sep,melody,tab} --set ID [--pred DIR]` → Markdown + CSV in `eval/results/<task>/<date>-<set>.md` with git sha, model refs, set licence/provenance, metric variant, command and per-tag breakdown.
- **Metrics:** beats = `mir_eval.beat.evaluate` (F ±70 ms, first 5 s trimmed) + downbeat F; notes = onset F1 and onset+offset F1 (50 ms, 50 cents, offset 20%/50 ms); chords = `mir_eval.chord.evaluate` WCSR (majmin, majmin_inv, sevenths, root, mirex); melody = `mir_eval.melody.evaluate`; sep = uSDR (MDX/MSST definition) and, with `--csdr`, chunk-level SDR from mir_eval's BSS Eval v3 images (1 s windows, median) — museval was not added (pandas/musdb weight); mir_eval deprecates its separation module in 0.8 (removal in 0.9), so switch cSDR to museval or MSST metrics before bumping mir_eval. tab = string/fret agreement + span compliance through `node packages/music-core/src/cli.ts fret`.
- **First result (no gate):** `eval/results/beats/2026-10-20-guitarset-mic-beats.md` — final0 on MPS F-measure 0.775 (comp 0.944, solo 0.606); small0 CPU 0.732; final0 after AAC 128 kb/s 0.779. beat_this was trained on GuitarSet's comping tracks (paper §4.1), so comp is in-sample; solo is the fairer number.
- Not built: the listening-test app (`apps/listening`, P1), `regression.yaml`/`pnpm eval:regression` (§4), provider adapters beyond the shipped stages.

## Implementation notes (step 07, 2026-10-21)
- **Listening app** `apps/listening` (Hono + `@hono/node-server`, plain HTML/JS page, no build): `LISTENING_SESSION_DIR=<dir> pnpm --filter @splitune/listening dev` → http://127.0.0.1:4100. Bound to localhost, no login (solo rater; magic link not reused). A session (`session.json` + `media/*.m4a`) is written by `eval/p1.py export`; raters see only opaque tokens, a per-rater deterministic shuffle (ratings first, then A/B pairs, A/B sides shuffled per rater) and the target instrument; the system names stay on the server. Answers: 1–5 "Could I practise with this?" per item and A / B / no preference per pair, resumable, keyboard-operable (1–5, A/B/N, ←/→). Results go to Postgres schema **`listening`** (`raters`, `ratings`, `preferences`), created idempotently by the app — local evaluation data, deliberately outside the product migrations and unreachable for the API roles. Preferences store the preferred item, not the side.
- **P1 tooling:** `eval/p1_musdb.py` reads 30 s windows of MUSDB18-HQ test songs straight from the Zenodo zip with HTTP range requests (members are deflated, so each is streamed only up to the window end; forward-only WAV parser because libsndfile's seeks restart decompression; 429 back-off; ~0.4 MB/s per connection, 6 connections). `eval/p1.py`: `codec` (AAC 128 kb/s round trip, no loudness change so references keep their scale), `separate --model` (shipped `stage_separation.models` wrapper), `energies`, `select` (writes registry set `eval/sets/musdb18hq-p1.yaml`), `export` (items loudness-matched to −16 LUFS and encoded with the shipped stem encoder), `sdr` (uSDR vs MUSDB vocals/drums/bass), `report` (ratings + preferences from Postgres, SDR, into `eval/results/p1/`). `scripts/bench_separation.py` measures each model on one song in a fresh torch-island process.
- MoisesDB was not used (sign-up required); MUSDB18-HQ has no guitar or piano references, so guitar/piano clips were chosen by BS-Roformer-SW stem energy among windows the tagger hears, and only listening decides those instruments.

## Implementation notes (step 08, 2026-10-21)
- **P2** (`eval/p2.py`: `build-guitar`, `build-bass`, `separate`, `predict`, `sweep`, `calibrate`, `report`). No owned set exists, so the gate runs on public material: 120 GuitarSet mic excerpts (progression 1, six players, comp + solo) mixed with a MUSDB18-HQ test window's drums, bass and vocals (guitar 3 LU below), and BabySlakh (19 tracks with bass, 16 with guitar; 30 s windows, MIDI references). Conditions: clean track (ceiling), BS-Roformer-SW stem (07b settings, production path), mixture. Every prediction runs the shipped `notes.<instrument>` stage in-process (`splitune_eval.local`). Fit/held-out split: GuitarSet players 00–02 / 03–05, BabySlakh tracks 1–10 / 11–20.
- **Result:** Basic Pitch passes for guitar (stem 0.797 vs mixture 0.516 onset F1) and bass (0.807 vs 0.323); YourMT3+ fails both (guitar stem 0.655 < its mixture 0.797; bass stem 0.804 < mixture 0.973). Defaults: Basic Pitch with swept thresholds; `views.yaml` gates guitar/bass `pass`. Both models were trained on GuitarSet and Slakh (BabySlakh = Slakh2100 training tracks), so all numbers are in-sample; P2 must be re-run on an owned set before the gate means much.
- **Slakh bass octave:** most BabySlakh bass patches sound an octave below their MIDI. The first reference builder only caught 7 of 19 tracks (it compared energy at f0/2 with f0, but bass patches carry little energy at f0/2), which made YourMT3+ (right) look broken and Basic Pitch (locked on the 2nd harmonic) look right. `rendered_octave` now uses the energy share at odd multiples of f0/2 (median ≥ 0.3 → −12): every bass stem is ≥ 0.33, correctly pitched guitars ≤ 0.26. The bass sweep was redone on the corrected references (thresholds changed from 0.6/0.3/58 ms to 0.7/0.5/127.7 ms).
- **Calibration:** isotonic (PAV, tied scores pooled) on matched stem notes of the fit split, ECE on the held-out split, 10 bins: Basic Pitch guitar 0.091 → 0.038, bass 0.163 → 0.067; YourMT3+ has a constant score, so its table is one knot at its precision (guitar 0.604, bass 0.846). Tables: `services/ml/config/calibration/<record>@<version>.<instrument>.json`; the reliability tables are in the P2 report.
- **P6** (`eval/p6.py`: `build`, `separate`, `predict`, `report`): the 60 GuitarSet comping excerpts + MUSDB drums; references the lead-sheet (instructed, gate) and performed chords; key from GuitarSet `key_mode`. Best majmin: madmom CNN on no-drums 0.787 → **PASS**; BTC sevenths no-drums 0.770 (paired difference 0.018, SE 0.016); consonance-ACE ≤ 0.585. The ACE port was checked against upstream (same CQT, network, and upstream's thresholded decoding scores no better on the same activations: 0.364 vs 0.377 frame-level), so the gap is the model on this material. Key: music-core over BTC/madmom chords 0.86–0.90 vs madmom's key CNN 0.715. Defaults: BTC, sevenths, no-drums, music-core key. The bass-root prior was not evaluated (no bass in the material).
- Not done: owned / Label Studio annotated songs (none exist), Billboard/Isophonics audio pairs, piano (Transkun) and vocals in P2.

## Implementation notes (step 18, 2026-10-23)
- **P2 piano** (`eval/p2.py build-piano`, `build-bass` now also writes BabySlakh piano references; `predict --instrument`): 16 MAESTRO v3 test performances (one per composer, 20–50 s, read from the dataset zip with HTTP range requests; register `maestro-v3`, evaluation only) mixed 3 LU under a MUSDB18-HQ band like the guitar set; 17 BabySlakh tracks with a General MIDI piano-class part (no octave shifts needed). Conditions and scoring as for guitar/bass; shipped stage code in-process.
- **Result** (`eval/results/p2/2026-10-23.md`), onset F1 on the stem: Transkun **0.946** (MAESTRO + band; clean 0.974, mixture 0.828) and 0.732 (BabySlakh); YourMT3+ 0.900 / 0.750; Basic Pitch 0.645 / 0.631. BabySlakh by patch: acoustic-only tracks Transkun 0.835 (n = 6), with an electric piano/clavinet 0.676 (n = 11). Gate (≥ 0.80 in a band, stem ≥ mixture) **PASS** for Transkun and YourMT3+ on MAESTRO + band. Caveats: both were trained on MAESTRO's training split (test performances are unseen but the pianos and rooms are the same) and YourMT3+ on Slakh; P2 still needs an owned pop-piano set.
- **Calibration:** `config/calibration/transkun-v2@2.0.1.piano.json`, one knot at the held-out precision (fit: even MAESTRO items + BabySlakh 1–10): ECE 0.131 → 0.049.

## Implementation notes (step 24, 2026-10-25)
- **P2p** (`eval/p2p.py`: `plan`, `build`, `separate`, `predict --chain`, `hands`, `report`): piano on the owner's kind of material, replacing P2 piano as the deciding set. Manifest `eval/sets/p2p.yaml` (a registered set, seed 24; audio is built locally under `~/datasets/p2p`). 48 excerpts of 30 s in four tiers that are reported apart:
  - `real-solo` (12): MAPS ENSTDkCl/ENSTDkAm and SMD v2, Disklavier MIDI with pedal.
  - `real-band` (8): other MAPS/SMD excerpts under a Slakh2100 test track's non-piano stems.
  - `pop-solo` (12): POP909 MELODY + PIANO rendered through Salamander, Splendid, Headroom, an upright, Rhodes, Wurlitzer, CP80, a harpsichord and a GM clavinet. Some items add a synthetic room, a phone chain (200 Hz–6 kHz, compression, MP3 128k) or ±25–30 cent detune. Ballads get a bar-wise sustain pedal.
  - `pop-band` (16): POP909 PIANO warped onto a Slakh2100 test track's beats and transposed to its key, 3 with the top line doubled by a guitar or synth. Plus 8 Slakh2100 test tracks' own piano parts in their own mixes (densest 30 s piano window).
  - P2's piano items run as a `legacy` tier.
- **References and metrics:** each item has key-release (`ref.keyoff.csv`) and pedal-extended (`ref.pedoff.csv`) references. Metrics per tier and per tag:
  - onset F1/P/R;
  - onset+offset F1 against both offset conventions;
  - onset+offset+velocity F1 and pitch-class F1;
  - piano-stem uSDR on band items;
  - ECE and per-band precision on held-out notes;
  - off-grid share: notes `buildPianoScore` flags > 60 ms from the beat grid, run through the music-core CLI on the item's own `beats` stage output;
  - wall time per 30 s.

  Conditions: `clean`, `stem`, `mixture` and `chosen` (the chain's own input choice). `hands` scores `splitHands` against ASAP's two score staves.
- **Baseline** (`eval/results/p2p/2026-10-24-baseline.md`; BS-Roformer-SW → Transkun V2 NoExt mono, pedal dropped, constant confidence), onset F1 on the chosen input (stem):
  - real-solo 0.923;
  - real-band 0.960;
  - pop-solo 0.847 (clean 0.924);
  - pop-band 0.876 (clean 0.947, mixture 0.661);
  - legacy 0.833, which matches P2 (0.836 item-weighted).

  Calibration bands are empty: every note sits in "high" at 0.918, held-out precision 0.917. Hands: 0.881 of 644,613 ASAP notes on the right staff. Time: about 17 s per 30 s of audio on the RTX 3060 (separation about 12 s).
- **Caveats:** rendered acoustic solo pianos are close to trivial (Salamander 1.0). The hard cells are separation on harpsichord/clavinet and phone audio, dense and doubled bands, and the mixture fallback. Real band items sit on synthetic Slakh bands, which separate easily (21 dB uSDR). The owner's songs are still the unreferenced tier.

## Implementation notes (step 24 phases 2–6, 2026-10-25)
- **Harness additions** (`eval/p2p.py`):
  - `detail` runs the shipped `Transkun.transcribe_detailed` with all per-note scores and the pedal, with optional `--stereo`, `--separator` and `--weights` (an alternative checkpoint).
  - `compare`, `sweep` (clean-up params chosen on fit, reported held-out) and `confidence` (AUROC, isotonic ECE, band precision) work on those runs.
  - `tags` runs the shipped tag stage. `calibrate` fits the piano tables.
  - `aria` runs Aria-AMT through `eval/aria_amt.py` in its own venv. `kong` runs the robust Kong model.
  - `separate --separator` takes `htdemucs_6s`, `vocals_then_sw` and `ens_sw_6s`.
  - `hands` compares `splitHands` with the shipped PM2S hands.
  - Chains: `baseline`, `yourmt3`, `final` (the shipped config, with the shipped solo-check decision in `chosen`).
- **Results:** `eval/results/p2p/2026-10-24-phases.md` (every candidate per phase) and `2026-10-24-final.md` (baseline vs shipped).

  Shipped chain vs baseline, chosen input:

  | tier | onset F1 | onset+offset F1, key | onset+offset F1, pedal |
  |---|---|---|---|
  | real-solo | 0.923 → 0.928 | 0.622 → 0.630 | 0.377 → 0.382 |
  | real-band | 0.960 → 0.960 | 0.613 → 0.625 | 0.330 → 0.344 |
  | pop-solo | 0.847 → **0.920** | 0.509 → 0.608 | 0.503 → 0.610 |
  | pop-band | 0.876 → 0.877 | 0.623 → 0.638 | 0.617 → 0.631 |
  | legacy | 0.833 → 0.869 | 0.539 → 0.552 | 0.539 → 0.552 |

  - Calibration: held-out ECE 0.009, bands high 0.953 / medium 0.638 / low 0.552 precision.
  - Hands: PM2S 0.927 vs `splitHands` 0.885 on unseen ASAP pieces.
  - Time per 30 s on the RTX 3060, chosen input:
    - solos 18.6 → 5.5 (real) and 17.9 → 6.3 (pop);
    - band 17.3 → 17.2 (real) and 16.4 → 20.1 (pop, +23 %: the solo check runs first);
    - legacy 32.5 → 31.7.
    - Separation seconds come from the same stored runs in both chains. The baseline's notes timings were taken while other jobs shared the GPU, so small differences are noise.
- **Per-song gate (owner, 2026-10-25):** `views.yaml` `min_confidence_mean: {piano: 0.80}`. A song whose mean calibrated note confidence is below 0.80 opens on the chord chart (reason `low_confidence`). On P2p: 4 of 81 songs gated, mean onset F1 0.516, none above 0.9.
- **Not done:** the owner's songs (the unreferenced tier).

## Implementation notes (step 25, 2026-10-28)
- **P2d** (`eval/p2d.py`: `plan`, `build`, `separate`, `predict --chain`, `report`): drums on the owner's kind of material, the deciding set for `notes.drums`. Manifest `eval/sets/p2d.yaml` (a registered set, seed 25; audio built locally under `~/datasets/p2d`). 48 excerpts of 30 s in six tiers that are reported apart, each item alternately `fit` / `test` within its tier:
  - `real-mdb` (8): MDB Drums full mix and drum-only track, 21 sub-classes mapped to GM.
  - `real-enst` (8): ENST-Drums minus-one takes, wet drum mix + accompaniment at 2/3 + 1/3 (the DTM convention); sticks, rods and brushes.
  - `real-electronic` (6): RBMA13, kick/snare/hi-hat references; audio is the free RBMA album, which the owner downloads into `~/datasets/rbma13/rbma_13/audio/` (items are skipped until then).
  - `solo-drums` (4): IDMT-SMT-Drums v2 real and drum-machine loops, kick/snare/hi-hat.
  - `rendered-band` (18): Groove MIDI test-split performances (Roland keys remapped to GM) rendered through sampled acoustic and brush kits (sfizz: DRSKit, Muldjord, Big Rusty, Unruly) and GS kits (FluidSynth, GeneralUser GS), with bus compression and some room or phone chains, mixed at −6 / 0 / +6 LU against MUSDB18-HQ test accompaniment (interference, not musical context). A kit's silent GM keys are dropped from render and reference.
  - `drum-machine` (4): the same performances quantized to 16ths at flat velocity, through 808 / electronic kits, under accompaniment.
  - Labels (reported per label): acoustic, ballad, dense, brushes, electronic, live-room, phone, swing (share of off-beat eighths at 0.58–0.72 of the beat), half-time, cymbal-wash, solo.
- **Metrics** (per tier, per label, per condition `clean` / `stem` / `mixture` / `chosen`):
  - onset F1/P/R summed over classes and class-mean F1 (mir_eval matching per class), at ±50 ms and ±30 ms; 3-class tiers score kick/snare/hi-hat only;
  - per-class F1;
  - kit pieces among class-matched hits (hi-hat open/closed, crash/ride, tom line) and the share of hits flagged `approximate`;
  - bars: both sides through the shipped `quantizeDrumHits` (music-core CLI `quantize-drums`) on the item's own `beats` stage grid; exact bar-pattern match share, mean per-bar Jaccard, residual-flag share and swing-bar share;
  - ECE and a reliability table per class on the `chosen` hits;
  - drum stem uSDR (not meaningful on MDB, whose drum-only track is not at the mix's gain) and wall time per 30 s.
- **Baseline** (`eval/results/p2d/2026-10-28-baseline.md`; BS-Roformer-SW drum stem → ADTOF Frame_RNN, published thresholds, research-default kit pieces), onset F1 ±50 ms on the chosen input:
  - real-mdb 0.848 (mixture 0.782);
  - real-enst 0.709 (clean 0.733): ADTOF misses ENST's soft kicks (0.630 kick F1);
  - solo-drums 0.976;
  - rendered-band 0.777 (clean 0.831, mixture 0.760);
  - drum-machine 0.735 (mixture 0.736: separation doesn't help programmed drums).

  Weakest labels: brushes 0.524, swing 0.538, phone 0.502. Toms 0.24–0.45 and cymbals 0.25–0.75 per tier. Exact bar patterns 0.11–0.25 outside solo loops (bar Jaccard 0.61–0.73). Raw peak heights are under-confident (ECE 0.226; precision 0.73 at 0.3–0.6, 0.96 at 0.7–0.9). notes.drums takes 0.12 s per 30 s on the RTX 3060.
- **Reference row:** YourMT3+ drums (GM keys it names itself), chosen 0.802 item mean vs 0.793. It is better on ENST (0.882, in-sample), drum machines and kit pieces (hi-hat open/closed 0.92 on MDB vs 0.77), worse on MDB (0.769), rendered bands (0.745) and cymbals. 1.3 s per 30 s.
- **Phase 3** (`eval/p2d_tune.py`; every candidate in `eval/results/p2d/2026-10-28-phases.md`, before/after in `2026-10-28-phase3.md`).
  - **Shipped:** the drum stem at −17 dBFS RMS before ADTOF, per-class thresholds `[0.08, 0.08, 0.42, 0.18, 0.32]` (BD SD TT HH CY), confidence = margin over the threshold with an isotonic table.
  - The gain was chosen by 2-fold cross-validation of gain plus per-class thresholds: 0.826 vs 0.793 with published thresholds and no gain. The thresholds were then tuned on all 42 items.
  - Chosen input, all items: 0.838 vs 0.793. Held-out: 0.810 vs 0.773. Every tier improves except solo drums (0.956 vs 0.976).
  - Calibration: held-out ECE 0.295 → 0.021, AUROC 0.789. Toms and cymbals stay over-confident under the shared table, but they are always `approximate`.
  - **Losers:**
    - htdemucs_ft / htdemucs_6s drum stems (better on rendered bands, worse on real recordings);
    - a shared threshold offset (±0.01);
    - YourMT3+ ensembles: `rescue` +0.009 held-out, mostly on in-sample ENST, at ~8 s per 30 s and ~14 GB on the Mac;
    - a per-class logistic confidence;
    - a solo bypass (identical hits on solo kits).
  - **Not run:**
    - the DrumSep kit split, whose checkpoint load was blocked on this PC pending the owner;
    - ADT_STR, whose model code is blocked the same way;
    - velocity, which ADTOF doesn't output;
    - fine-tuning, which needs the owner's OK.

- **Gate (owner, 2026-10-29):** `quality_gate.drums: pass`. Rule: P2d item-mean onset F1 at ±50 ms on the chosen input ≥ 0.80, the same bar as piano. The shipped chain scores 0.838 (2-fold CV 0.826).
  - `min_confidence_mean.drums: 0.75`: a song whose mean calibrated hit confidence is below it shows chords only. On P2d, 3 of the 4 songs below 0.75 had onset F1 0.55–0.61.

## Implementation notes (step 22, 2026-10-29)
- **P2g** (`eval/p2g.py`; manifest `eval/sets/p2g-guitar.yaml`, audio under `~/datasets/p2g`): guitar accuracy end to end on real recordings, public data only (owner's choice: no song list). 57 excerpts with note and string/fret references in three tiers, reported separately: **GuitarSet** (players 03–05; in-sample for Basic Pitch and YourMT3+, players 00–03 in-sample for Guitab, so player 05 is the fair GuitarSet number; plus derived off-A440, half/full step down, capo, drop D and two-guitar items with exact ground truth), **Guitar-TECHS** (amp-miked electric music items and vibrato controls; out of sample for every model) and **IDMT-SMT-Guitar** dataset 2 (licks with per-note bend labels). Conditions: `clean`, `stem|mix` × `easy` band (MUSDB18-HQ drums + bass + vocals, the P2 condition) and `hard` band (plus keys/synths), and the hard-band stem re-pitched by ±20/35/50 and −100/−200 cents. Every number runs the shipped code: separation, `notes.guitar`, beats and chords stages in-process, `buildTab` through the music-core CLI. Commands: `bands`, `build`, `separate`, `beats`, `predict`, `tab`, `report` (notes, Tab F1/TDR in both fingering modes, tuning, bends, quantization, separation uSDR, time per 30 s), `sweep` (Basic Pitch decoding), `calibrate`, `cleanup`, `grid`, `twoguitars`; `eval/p2g_strings.py` (string classifier) and `eval/p2g_finetune.py` (Guitab fine-tune). Reports: `services/ml/eval/results/p2g/`.
- **Result** (hard-band stems; `2026-10-28-finetune.md`, `2026-10-28-cueweight.md`): shipped chain = BS-Roformer-SW → **Guitab E25** + A4 compensation + bends (Basic Pitch contour) → `buildTab` with Guitab's string probabilities as the DP's string cue (weight 2). Against the step's baseline (Basic Pitch, no cue), per held-out source:

  | source (hard-band stem) | onset F1 baseline → shipped | Tab F1 `easiest` | Tab F1 `as_played` |
  |---|---|---|---|
  | GuitarSet player 05 (13) | 0.707 → 0.873 | 0.152 → 0.530 | 0.216 → 0.528 |
  | Guitar-TECHS (14) | 0.540 → 0.565 | 0.259 → 0.350 | 0.294 → 0.371 |
  | IDMT-SMT-Guitar (6) | 0.798 → 0.856 | 0.284 → 0.412 | 0.184 → 0.442 |

  (IDMT's baseline column is the `tuning` variant: those items were added after the baseline row.) The gain holds on every source and in both modes; the TECHS onset gain is small, so amp-miked electric guitar remains the ceiling.
- **Known gaps, each measured:** (1) the evaluation now has a hard band, out-of-sample tiers, separation uSDR and end-to-end tab; (2) transcriber ceiling: Guitab replaces Basic Pitch; YourMT3+ stays behind (hard-band onset F1 0.655 GuitarSet, 0.372 Guitar-TECHS) and its program filter is not the cause (all programs: 0.614 / 0.391, `2026-10-29-yourmt3.md`); and a fine-tune of Guitab on separated stems (`p2g_finetune.py`: 331 training sources from GuitarSet players 00–02, Guitar-TECHS single notes, scales and chords and IDMT dataset 1, each as recorded and as a separated band stem; 3000 steps on the RTX 3060; runs on clean + stem and on stems only) gained +0.005–0.011 onset F1 on GuitarSet but lost on Guitar-TECHS (−0.07) and IDMT (−0.24 and −0.36), so it was not shipped; (3) Basic Pitch's decoding sweep (`2026-10-29-sweep-a4comp.md`): the best combination is +0.006 onset F1 held-out over the shipped thresholds, within noise, and Basic Pitch now only runs the bend pass; (4) tuning: A4 compensation (off-A440 tag 0.508 → 0.865 with Basic Pitch, 0.926 with Guitab), the suggestion and finalize, see 07; (5) bends: 30 of 48 at precision 0.88; (6) two guitars: an oracle split gains ≤ 0.07 Tab F1, one part kept; (7) fingering: the string cue, default stays `easiest`, see 07; (8) quantizer grids measured, unchanged, see 07. Clean-up passes measured, none shipped (07).
- **Separation** (`2026-10-29-separation.md`, the shipped notes and tab chain on each separator's stem): BS-Roformer-SW stays. On the hard band it leads every source in onset F1 (GuitarSet player 05 0.873, Guitar-TECHS 0.565, IDMT 0.856) and guitar uSDR (≈ 14 dB vs 13 dB for the mean of BS-Roformer-SW and becruily's Mel-RoFormer guitar model, 3–10 dB for htdemucs_6s); becruily's guitar model alone scores 0.781 / 0.468 / 0.677. On the easy band the ensemble ties it (0.892 / 0.614 / 0.922 vs 0.901 / 0.582 / 0.919) at twice the separation time. The chained variant (becruily on what BS-Roformer-SW leaves after vocals, drums and bass) was not run: the GPU crashed (below).
- **Calibration:** `config/calibration/guitab-e25@1.1.1-e25.guitar.json` (`p2g.py calibrate --variant guitabbends`), fit on the P2g fit split (`is_fit`): held-out ECE 0.022 raw → 0.023.
- **GPU instability:** the RTX 3060 dropped off the bus after the fine-tune and the PC crashed twice with `VIDEO_TDR_FAILURE` (0x116) under sustained CUDA load during this step, so the last separator candidate (`chain_sw_becruily`) was not run and the rest of the step ran on CPU.

## Implementation notes (step 27, 2026-11-06)
- **P2g set:** 128 items (57 before). It adds GuitarSet players 03/04 (fit), more Guitar-TECHS windows and drills, and IDMT dataset 2 licks with their neck-position variants and short pieces. Held-out tiers on hard-band stems: GuitarSet player 05 (33), Guitar-TECHS (24) and IDMT-SMT-Guitar (20). The fit split (`is_fit_id`): GuitarSet 03-04, Guitar-TECHS player 1 drills and every third music piece, and IDMT's AR guitar. GOAT (request-only) and EGDB (Drive rate-limited) are not in the set. Sparse technique items with no beats get a 60 BPM metronome grid.
- **Intervals:** `report` adds a held-out section per tier with 95 % intervals from 2000 item bootstrap resamples (`splitune_eval.bootstrap`). Onset metrics are item means and Tab F1/TDR pooled counts. Candidates show their paired difference to `--baseline`, marked when the interval excludes 0. New commands: `fretsweep` (fret DP weights ranked on fit), and `predict --only` (item regex).
- **Result** (`2026-11-06-final.md`, `2026-11-06-step27.md`): `s27` ships (07, step 27 notes). Held-out onset+offset F1 0.618 → 0.673, 0.166 → 0.330, 0.241 → 0.490 (all outside the intervals). Onset F1 and Tab F1 move by at most ±0.003 on every tier, so the Tab F1 target was not met. Bends 30 → 34 of 52 at precision 0.87. ECE 0.017 after the refit. Separation + notes time per 30 s goes +34-43 %, and notes.guitar alone +140-170 % (the down-tuning check, capped at 60 s of audio per song).
- **Vibrato items at onset F1 0:** BS-Roformer-SW puts sustained low-string single notes (F2-D3) into the bass stem: the guitar stem is near silent, and Guitab finds the notes on the bass stem. The reference and the matching are correct. Low palm-muted riffs fail the same way. No separator tried keeps them.
- **Dropped:** Guitab E19 and the E25+E19 average, a semitone-up TTA pass, a separate note-end threshold, cue weights above 2, a Guitab fine-tune (`p2g_finetune.py` redone: training sources share no player or guitar with any scoring item, and checkpoints are chosen on out-of-sample fit tiers; nothing beat E25), the string classifier fused with Guitab, and the `chain_sw_becruily`, `ens_sw_becruily` and becruily separators (all lose onset F1 on every tier).
- **GPU:** two more `VIDEO_TDR_FAILURE` crashes during GPU separation. At a 76 % power limit (129 W) the RTX 3060 ran a 36-minute separation soak and the fine-tunes without a driver error.

## Implementation notes (step 28, 2026-11-07)
Separation measured on real-upload conditions. Evidence re-check: `research/ml/source-separation.md` §"2026-11 evaluation practice". Results: `services/ml/eval/results/p1/2026-11-07-{rescored,fullsong}.md`, `services/ml/eval/results/sep-robust/2026-11-07*.md`, `services/ml/eval/results/regression/2026-11-07*.md`. All runs on the Windows PC (RTX 3060, CUDA, 129 W cap); the PC crashed once (unexpected shutdown during a GPU run, 2026-11-07 07:32) and every run resumed per clip.
- **Scoring rules** (`splitune_eval.scoring`, variant string `SEPARATION_VARIANT` in every report):
  - A reference below -40 dB vs the mixture or -60 dBFS RMS is **silent**. It is left out of every SDR-family aggregate and scored as **leakage** (estimate energy vs mixture, dB), with the count per cell. On the 50 P1 windows the three silent references (`mu-too-bright`, `speak-softly-broken-man` bass, `skelpolu-resurrection` vocals) are digital zero, and the quietest real one is -22.7 dB.
  - **Metrics:** uSDR (unchanged); **SI-SDR, bleedless, fullness** ported from MSST `utils/metrics.py` @84b1eac (MIT; `splitune_eval.msst`), identical to upstream on a shared fixture (test); **cSDR** is now self-contained (plain SDR on 1 s frames, median, silent-reference frames skipped; mir_eval's deprecated BSS Eval v3 and museval are no longer used); **SI-SAR** (Le Roux 2019, all MUSDB stems as the interference basis), because Jaffe & Burgoyne 2025 found it tracks drum ratings.
  - Reports give n, median, mean, p10 and the worst 3 clips per model × instrument × condition, plus the paired delta to `clean`.
- **Unbiased selection** (`p1.py select` → `eval/sets/musdb18hq-p1-v2.yaml`; v1 kept):
  - Vocals/drums/bass windows are ranked by reference energy. Guitar/piano windows are ranked by the loudest output of any candidate model, among windows the tagger hears. Ties break by clip id, and the result doesn't depend on candidate order (test).
  - It picked the same 12 guitar/piano windows as v1 and changed one vocals and one bass window.
- **Rescored P1:**
  - Step 07b reproduces on CUDA (SW 6.32 / 10.63 / 12.03 dB vs 6.35 / 10.59 / 12.04 on the Mac).
  - Excluding silent references moves bass medians up 0.25-0.64 dB. No model's rank changes.
  - Every inference setting in the map stays within 0.13 dB (mean) of audio-separator's default on the 30 s clips, so the clips change no setting.
  - Vocals: the chain head (Kim) is 0.3-0.7 dB below viperx and SW on uSDR/SI-SDR under almost every condition (as in step 07b). Not changed: the listening session decides.
  - Absolute numbers are possibly in-sample for every checkpoint but htdemucs_ft (undisclosed training data; `compliance/register`).
- **Robustness matrix** (`splitune_eval.variants`, `eval/sep_matrix.py`: separate, score, delete stems; resumable per clip):
  - Conditions: `clean`; `aac128`, `opus128`, `opus160`, `mp3-128` (clean references, decode aligned by cross-correlation); `mono` (references folded alike); `sr48` (48 kHz through the shipped decode); `limit-L` / `limit-XL`; and `musdb-xl` (the official musdb-XL gain ratios cut to the windows, mixture clipped at ±1).
  - **Limiter:** numpy soft clipper (linear to -3 dB below the ceiling) → 4× oversampled look-ahead true-peak limiter, 5 ms look-ahead, 100 ms release, -1 dBTP, bisected to -8 / -6 LUFS. Its per-sample gain is applied to every stem. Without the clipper a -1 dBTP limiter tops out near -7 to -8 LUFS on these windows and distorts the stems far more (10.8-11.5 dB clean-vs-limited SI-SDR). With it, at musdb-XL's own loudness, the stems' SI-SDR is 22.2/24.7/28.1/25.9 dB vs musdb-XL's 20.2/23.1/26.0/24.2 (drums/vocals/bass/other). musdb-XL itself reaches its loudness by going over 0 dBFS (median true peak +3.8 dBTP).
  - **Findings (v2, median uSDR Δ vs clean):** codecs and 48 kHz cost ≤ 1 dB. `limit-L` costs SW 1.2-1.5 dB on drums/vocals. `limit-XL` cost SW 3.6 dB drums and 3.2 dB vocals before the loud-master fix and 1.8 / 1.3 dB after it (htdemucs_6s: 1.8 / 1.2 before). On all 50 windows the fix takes SW's `limit-XL` drums from 8.59 to 11.40 dB and vocals from 9.42 to 11.22 dB, and its `musdb-xl` drums from 10.60 to 12.34 dB; outputs rescaled by the library: 121 → 0 (rows `@before-fix` in the reports). SW still leads every fallback on every condition except the vocals ordering above.
  - Downstream (`p2g.py robust` + `robust-report`, held-out hard band, shipped `s27` chain): no condition drops onset or Tab F1 by more than 0.05 on any tier. The largest drops are Guitar-TECHS under `limit-XL` (-0.045 onset), `mono` (-0.044) and `sr48` (-0.023). The guitar stem's uSDR falls from about 15 dB to 8-10 dB under `limit-XL`, yet onsets hold.
  - P2p and P2d were not run (time; P2d's data is gone).
- **MoisesDB tier** (`eval/p1_moisesdb.py`, set `moisesdb-p1`, `results/sep-robust/2026-11-07-moisesdb.md`):
  - The 88.8 GB `moisesdb.zip` doesn't fit on any disk here, so `windows --url` streams it in place. It reads the signed download link from `MOISESDB_URL` in the git-ignored `.env`; the link expires after 7 days and refuses HEAD but serves byte ranges. Only the central directory goes through `zipfile`. Each member is then one exact range request for its compressed bytes, inflated in memory and CRC-checked.
  - Pass 1 scans every track; it resumes from `scan.jsonl` and cancels queued tracks on a failure, so a crash doesn't keep downloading. Pass 2 re-reads the chosen tracks. Pass 1 streams the whole zip once (about 80 GB) and pass 2 about 0.37 GB per window. 3 GB is left on disk.
  - Selection reads references only: per track and target, the loudest 30 s window at -15 to -1 dB vs the mixture, 20 per target (guitar; piano = `piano` + `other_keys`). Above -1 dB the rest of the band is below about -7 dB. 2 guitar and 3 piano best windows were such near-solos, where returning the mixture scores high, so they are excluded.
  - **Results** (40 windows, every map model × `clean`/`aac128`/`opus128`/`limit-L`/`limit-XL`; guitar scored on 32 clips, piano on 25):
    - **Guitar:** BS-Roformer-SW heads with 11.75 dB median uSDR vs htdemucs_6s 7.62 and becruily 7.69. Paired, it loses to htdemucs_6s on ≤ 1 of 32 clips (never by > 1 dB) and to becruily on ≤ 2 under every condition. The one large loss is `3c557409-guitar` (becruily 12.74 vs SW 5.00 dB clean).
    - **Piano:** SW 6.39 vs htdemucs_6s 1.58 dB. htdemucs_6s wins 5-6 of 25 clips, all where both fail. On 3 piano windows whose keys are mostly synths/organs, SW outputs no piano.
    - **`limit-XL` cost for SW:** guitar -0.77, piano -0.30 (SI-SDR -1.97), bass -0.76, drums -1.76, vocals -2.68 dB. Codecs cost ≤ 1.1 dB.
    - **Vocals:** viperx and SW beat Kim by a median 0.2-0.4 dB on 19-27 of ~30 clips, as on MUSDB.
    - No chain head changes. Whether MoisesDB was in any checkpoint's training data is undocumented (possibly in-sample).
- **Loud masters** (`eval/loud_master.py`, `results/sep-robust/2026-11-07-loud-master.md`): audio-separator rescaled 1-3 stems per loud window, and the 24-bit cache clipped. The stems stopped summing to the mixture, and stem and mix-minus each lost 1.1-7.2 dB. Fixed in `separate` (06, step 28 notes; contracts 1.8.0), and the fix matches the measurement ideal within 0.4 dB.
- **Full songs** (`eval/p1_fullsong.py`; 5 MUSDB18-HQ test songs incl. the 7:10 `georgia-wonder-siren`):
  - Whole-song uSDR runs 0-0.8 dB below the same model's score on the song's 30 s P1 window (vocals most). Scoring the window cut from the full run against separating it alone differs by ≤ 0.4 dB, except Kim (+1.25 dB with the whole song's context).
  - **Seams:** SW at `overlap: 9.3` (windows abut) shows a 1 kHz high-passed bass residual 3.8 dB higher within ±50 ms of window boundaries (1.0 dB at the library default, 0.16 dB on the suite's song), plus 0.05-0.16 dB lower full-song uSDR for 14 % less time. **SW goes back to the library default** (map change; the owner delegated the decision). Kim's abutting windows show no seam (-0.2 dB). Demucs `shifts: 1` loses ≤ 0.1 dB against 2 at half the time and stays.
  - RTX 3060 speed: SW 6.2× realtime at the default, htdemucs_6s 28×, htdemucs_ft 7.9×, viperx 3.9×, Kim 8.5×, becruily 12.8×.
  - **Determinism:** the RoFormers are bit-identical across runs. Demucs is not: its random shift gives a repeat SDR of 21-29 dB, and the seed isn't fixed in production. Shifting the input by half a window gives outputs that agree with the unshifted run at 14.7-22.4 dB SDR for every model (the windows fall elsewhere).
- **Regression suite** (§4): `eval/regression.yaml` (8 v2 clips × `clean`/`limit-XL`/`opus128` × every map model with a referenced stem, plus chain-head rows; the same for 6 MoisesDB windows (3 guitar, 3 piano) scored on real guitar/piano references for every model with a guitar or piano output, skipped with its baseline values where the windows are absent; 6 held-out P2g items through decode → separate → notes.guitar; `georgia-wonder-siren` for the seam ratio), baseline `eval/regression.baseline.json`. Run `uv run --no-sync splitune-eval regress [--update-baseline] [--smoke]` or `pnpm eval:regression`; exit 1 on a breach. Tolerances: uSDR / SI-SDR -0.5 dB, bleedless / fullness -2, onset F1 -0.02, seam +1 dB, time ×1.25. `--smoke` (CPU, 8 s of one clip, htdemucs_6s, time not compared) runs in `pytest` and skips without the weights or data. Demucs is seeded inside the suite so reruns reproduce. Run it after any change to `stage_separation`, the model map, the audio-separator or torch pins, or weights.
- **Listening:** `p1.py export` writes a new session only (it refuses an existing id): the v2 clips, `limit-XL` and `opus128` items, and `--extra-dir <dir>/<target>/` snippets. `report` adds Spearman ρ between ratings and each metric per stem.

## Implementation notes (step 29, 2026-11-08)
Measure-then-ship for `research/ml/separation-improvements-2026-11.md` (its "Results (step 29)" section). Reports: `services/ml/eval/results/sep-improve/2026-11-08-{vocals,loud,chunk,autocast,keys,shifts,weights}.md` + `.csv`: exact commands, git sha, library versions, model files and hashes, n / median / mean / p10 / worst 3, paired deltas, time and VRAM, and each criterion's verdict (PASS, FALSIFIED, or INCONCLUSIVE in between). All runs on the Windows PC (RTX 3060, CUDA). The power limit changed during the step (170 W at the start, the owner's 129 W cap later, 170 W after an unexpected shutdown at 06:11, 129 W again from 10:27, 170 W after a restart before 18:26, 129 W again by 20:20, 170 W after a restart at 23:21), so a time ratio only compares runs of one session; every run resumed per clip after the restarts and after the owner's pause at 22:31. From 12:27 to 14:47 two job loops shared the GPU (stopping a queue had killed only its running job); every record of that window was set aside (`D:\datasets\_s29\concurrent`) and re-run by one loop from 18:30. The owner approved the plan with its defaults and delegated Stop point 2 to the recommended option overnight.
- **Harness:**
  - **Eval-only models** (`eval/separation.eval.yaml`, `splitune_eval.sepmap`): candidates and settings next to the shipped map for `sep_matrix.py`, `p1.py` and `p1_fullsong.py`, never for the stages or the regression suite. An entry may not shadow a map model; `base: <map model>` copies one and merges its `inference` keys. Weights: `scripts/fetch_models.py --eval` (downloads, copies the configs pinned in `eval/model-configs/`, verifies each register record).
  - **Virtual models** (`sep_matrix.py combine`): `avg_wave` (weighted), `avg_fft` (complex STFT mean, 2048/1024 Hann) and `route` (model A's output unless its energy is below `--threshold-db` vs the mixture, else the sum of the parts) over `--keep-outputs` stems, recorded like a real model (`virtual` says how; time = the parts summed, or primary + fallback where routed). An output audio-separator didn't write (all zeros) counts as silence. `run --input-from MODEL:OUTPUT` runs a cascade on another model's kept output; `--no-clip` feeds the decoded master unclipped (`<model>@noclip`). A model's outputs mapped to one instrument are scored as their sum (here and in the regression suite).
  - **Variants:** `limit-XL+aac128` and `limit-XL+opus128` (the limited master through a codec, references the limited stems; the decode's peak and over-full-scale fraction are recorded). Decoded peaks: AAC median 1.32-1.44 (max 2.20), Opus 1.12-1.14; every window has samples above full scale.
  - **Inference keys** (`stage_separation.config`; 06 step 29 notes): `chunk`, `gain`, `shifts`, `autocast`, `sample_rate`, each part of the cache key only when set (tests: default unchanged, option changes the output, deterministic).
  - **Sets:** `slakh-keys-p1` (`eval/p1_slakh.py`): 5 synth- and organ-heavy 30 s windows of Slakh2100 test tracks already on disk (keys reference = programs 0-7, 16-19 and 80-95, mono stems on both channels); skipped when absent.
  - **Register:** a record per candidate (`used_in: [eval]`, tier red). `eval/weights_check.py` compares checkpoints tensor by tensor: X-LANCE `key_mss`, `syn_mss` and `gtr_mss` are BS-Roformer-SW's backbone with SW's piano, other and guitar heads unchanged, `syn_mss1` is retrained, and the Mega-53 slice equals the mirror's single-head files. SW's record notes its probable Logic Pro origin (tier 4) and the deleted host.
  - `eval/keys_tags.py` (the shipped tagger's piano verdict per window); `eval/sep_improve.py <phase>` (the reports; `--also` lists baseline re-runs).
- **Corrected baselines:** step 28 re-ran only SW and htdemucs_6s after its loud-master fix, and SW's MUSDB v2 `clean`/`aac128` rows predated its overlap change. Re-run with the shipped settings (old rows kept as `<model>@before-fix` / `bs_roformer_sw@overlap9.3`): Kim's v2 `limit-XL` median 9.42 → 10.53 dB; SW's clean rows move 0.02-0.08 dB.
- **Phase 2 (vocals head): PASS with abutting windows; proposed, not shipped.** At `aac128`, paired vs Kim (v2 / MoisesDB): Leap Xe +0.57 / +0.70 dB, Leap v1 +0.47 / +0.60, anvuew ft1 +0.47 / +0.56, bleedless never more than 0.13 points below Kim's. All three fail on time at the library's half-chunk step (6.8×, 4.6× and 3.0× Kim's). With abutting windows (`<model>@abut`, as Kim runs) they lose ≤ 0.01 dB and take 3.6× (Xe: still fails), 2.45× (Leap v1) and 2.08× (ft1) the time of Kim re-timed in the same session, so Leap v1 and ft1 pass. Winner: Leap v1 with abutting windows (+0.48 / +0.59 dB). It goes to the listening session with SW and Kim; the head stays Kim until the ratings. Licences: Leap v1 has none, ft1 is GPL-3.0 (register). Leap v1 + Xe ensembles add +0.04 / +0.05 dB over Xe alone: FAIL (+0.15 needed). `avg_fft` equals `avg_wave` here because the STFT is linear.
- **Phase 3 (loud masters): FALSIFIED by construction.** BS- and Mel-RoFormer's band split RMS-normalises every band of every frame (`F.normalize` in `BandSplit`), so the masks ignore the input level: pre-separation gain (−14 / −18 LUFS, −6 dB) moves no clip by 0.001 dB under any condition. The RoFormers' limiter loss is distortion, not level (LimitAug fine-tuning stays out of scope). **Decode clipping: no fix.** Unclipped vs clipped decodes of the limited master differ by at most 0.005 dB per stem (paired median; 1 of 382 clip pairs by ≥ 0.2 dB: +0.94 dB, SW drums, one Opus window), so the decode cache stays 24-bit FLAC.
- **Phase 4 (SW inference):**
  - **Chunk 13.35 s** (588,800 samples, 11.5 s step): **PASS, shipped.** Pooled paired medians (`clean` / `aac128`, both sets): drums +0.18 / +0.11, bass +0.11 / +0.11, guitar +0.14 / +0.11, vocals +0.11 / +0.05, piano +0.05 / +0.02 dB. Bass seam ratio 0.47 dB (today 1.00), full-song time 1.09×, peak 1.8 GB. 20 s gains as much (drums, bass and guitar +0.10 to +0.19) but takes 1.27× (limit 1.25×): INCONCLUSIVE, not shipped.
  - **Autocast** (fp16 on CUDA): **PASS, shipped** on SW, Kim, viperx and becruily. Full-song time 0.42-0.49× fp32, median full-song uSDR change +0.00 dB, repeat runs bit-identical, regression suite with autocast on every map RoFormer 0 of 264 values outside tolerance. `models` applies it on CUDA only: MPS and CPU stay fp32 until measured (the Mac is an owner action). Mega-53 keys stays fp32 (not measured).
  - Chunk and autocast were measured separately; the regression suite on the final map, against the step 28 baseline, checks them together (Phase 8 below).
- **Phase 5 (keys fallback): PASS, shipped** (06 step 29 notes). On the 25 MoisesDB windows with a keys reference: Mega-53 `piano` ties SW (−0.05 dB paired) and X-LANCE `key_mss` is SW's piano head; routed models (SW unless its piano is below −40 dB of the mixture) lift the 3 windows SW leaves silent. Mega-53 keys + synth: those 3 at a median 4.46 dB (from 0), the 25-window median 6.39 → 11.84 dB and mean 9.03 → 9.81 dB, no routing where SW scores ≥ 3 dB, and 6.08 dB out of sample (Slakh, fallback on all 5 windows). organ + synth fails out of sample (1.71 dB); the X-LANCE synth chain passes (9.85 in sample, 5.77 out) but is in-sample on MoisesDB and runs two models. Tagger condition (piano `present_prob` ≥ 0.03): fires on the 3 silent windows (lowest 0.0393) and on none of the 15 windows without keys (highest 0.0222); on Slakh it skips one window SW leaves silent (0.0113).
- **Phase 6 (shift averaging on SW): bass PASS, drums INCONCLUSIVE; proposed, not applied.** Pooled paired medians (`clean` / `aac128`, both sets): bass +0.17 / +0.16 dB with 3 shifts and +0.19 / +0.15 with 5, fullness +0.08 to +0.12, bleedless up; drums +0.13 / +0.08 and +0.16 / +0.09 (below +0.15 on `aac128`). Time 2.91× and 5.06× SW's. 3 shifts are within 0.05 dB of 5, so the proposal is 3 shifts for bass only: an SW map entry with `shifts: 3` heading the bass chain. The bass listening items (SW, SW with 3 shifts, htdemucs_ft) decide whether the time is worth it ("thin" bass).
- **Not run:** Phase 7 (DrumSep 5-stem; drumsep5 has mixtures only, so no references), the X-LANCE denoise pre-pass (plan defaults).
- **Phase 8 (final map, regression suite):**
  - **Against the step 28 baseline: FAIL**, 2 of 264 values outside tolerance (`results/regression/2026-11-09-vs-step28.md`). Both are one value: SW's piano bleedless on the 3 MoisesDB piano windows under `opus128`, 53.47 → 24.17 (limit 51.47), once as SW and once as the head.
  - **Cause:** the 13.35 s chunk on one clip, `c228818e-piano`, which is the median of the three; fp16 alone gives 53.44. On that clip bleedless goes 53.5 → 24.2 and fullness 10.7 → 18.3, while uSDR moves −0.02 dB.
  - **The other 37 windows:** on all 40 MoisesDB windows under `opus128`, final SW vs step 28's SW, paired median uSDR is +0.05 to +0.16 dB on every stem, bleedless −0.11 (vocals) to +0.69 (drums), and fullness is up.
  - **Why the metric jumps:** single clips swing bleedless by up to 65 points in both directions (vocals, bass and piano), with |ΔuSDR| ≤ 0.41 dB except one clip at +2.76. Bleedless and fullness floor each mel spectrogram 80 dB below its own peak. The two scores move in opposite directions, so a small level change probably moves many floor bins between the "above" and "below" sums.
  - **Decision:** shipped. Tolerances unchanged; making the suite's codec bleedless robust (more windows or a band limit) is a follow-up.
  - **Then:** `--update-baseline` (266 values) → rerun **PASS** (0 of 277; `results/regression/2026-11-09.md`). The step 28 degraded config **FAILS** with 74 breaches (`2026-11-09-degraded.md`): bass head uSDR 10.69 → 6.94 dB, P2g onset F1 0.721 → 0.638.
- **Listening:** session `p1-2026-11-09-s29` has 6 clips, 42 rated items and 24 pairs. It holds the vocals head (Leap v1 with abutting windows, SW, Kim) on the 3 v2 vocals clips and the bass question (SW, SW with 3 shifts, htdemucs_ft) on the 3 bass clips. Its SW stems are at the step 28 settings, like the shift runs.
- **Eval entries after the map change:** `base:` entries in `eval/separation.eval.yaml` copy the current map entry, so `bs_roformer_sw@chunk13`, `@shifts3`, `@s29` and the other step 29 variants now include SW's 13.35 s chunk and fp16. The reports were measured on the map before those changes (the git sha in each report header).

## Open questions
- Who owns rater recruitment and compensation for P1/P7 (learners and teachers)?
- Can we obtain written R&D permission to benchmark `htdemucs_6s`/community checkpoints internally? (Benchmarking only; never shipped — D8.)
- Calibration needs per-instrument labelled notes from P2; if P2 slips, ship uncalibrated shading behind a flag and say so.

## Sources
Cross-linked research: `research/ml/pipeline-overview.md` §4 (all gates), `research/ml/datasets-metrics-and-licensing.md` (metrics, dataset licences), `research/ml/playback-time-stretch-pitch-shift.md` (P7 design), `research/ml/transcription-vocals-melody.md` (SwiftF0/PESTO), `research/ml/source-separation.md`, `research/executive-summary.md` (4–6 week plan).

## Implementation notes (step 23, 2026-12-17)
- **P2v** (`eval/p2v.py`: `plan`, `build`, `separate`, `predict --chain`, `report`, `voicing`, `calibrate`, `sweep`, `trackers`, `export`; manifest `eval/sets/p2v.yaml`, audio under `~/datasets/p2v`): the sung melody. Two tiers reported apart, odd ids `fit` and even ids `report`: **solo-band** (40 Vocadito singers over a MUSDB18-HQ test band; clean / stem / mixture; f0 and note references, the second annotator as the ceiling) and **real-pop** (61 MIR-ST500 test songs that still download, the busiest 30 s window; stem / mixture; note references moved 50 ms later, see `ST500_LEAD_S`). Notes: mir_eval COn / COnP / COnPOff at ±50 ms and ±50 cents, overlap rate, ECE; curve: RPA / RCA / OA / voicing recall and false alarm. Every prediction runs the shipped `notes.vocals` stage in-process. `eval/p2v_f0.py` runs the eval-only trackers (pYIN, SwiftF0, FCPE, CREPE, PESTO) from a throwaway venv.
- **Result** (`eval/results/p2v/2026-12-17.md`, held out, separated stem; onset / onset+pitch / onset+pitch+offset F1): RMVPE + GAME 0.730 / 0.646 / 0.437 on real pop and 0.768 / 0.600 / 0.457 on the solo tier, against Basic Pitch's 0.454 / 0.367 / 0.173 and 0.582 / 0.507 / 0.334. Every candidate and loser: `docs/research/ml/transcription-vocals-melody.md` §"2026-12 result".
- **Gate (2026-12-17, decided under the owner's hand-over of step 23):** `quality_gate.vocals: pass`. Rule: held-out onset F1 at ±50 ms on the separated stem ≥ 0.70 on both tiers. It is not the 0.80 of the struck and plucked instruments: a sung note has no attack, and Vocadito's two annotators agree at 0.81 (0.83 on the held-out half), so 0.80 would ask the chain to match a person. This gate figure is onset-only (`COn`): the other instruments' onset F1 also asks for the pitch within 50 cents. With pitch (`COnP`) the chain scores 0.64 on real pop and 0.59 on the solo tier on the production (SW) stem, re-measured 2026-12-17 (`eval/results/p2v/2026-12-17-remeasure.md`), against 0.73 for the second annotator. The owner confirmed the onset-only rule on 2026-12-17: vocals keep opening on the Melody.
  - `min_confidence_mean.vocals: 0.55`: below it a song opens on its chords. Fit split: 7 of 120 items fall below (mean onset+pitch F1 0.24), none with 0.6 or more; held out 6 of 122 (0.19), none.
- Not done: a rap or spoken-word tier (no public labels), the owner-library tier, phrase-letter agreement (no references carry phrases).
