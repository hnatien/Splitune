---
title: ML pipeline service (Python workers)
---

# ML pipeline service (`services/ml`)

The Python side of the analysis job: stage implementations, islands, weights, fallbacks, caching. Orchestration (the stage graph, enqueueing) is TypeScript in the API (`01-system-architecture.md` §3, `29-song-level-analysis.md`); this service only executes stages. Personal mode (`25-personal-mode.md`) is current: the worker runs natively on the owner's Mac (MPS) and Windows PC (CUDA), claims stages from the Postgres `jobs` table and writes `stage_runs`, `job_events` and `artefacts` as the restricted `ml_worker` role. Modal, vendor separation APIs and HMAC callbacks are not built.

## 0. Stage choices and islands
Config is the source of truth: `services/ml/config/{separation,notes,chords,sections}.personal.yaml`. Changing any value changes the stage's cache key.

| Stage | Choice |
|---|---|
| `url_import` | yt-dlp (pinned) + Deno + yt-dlp-ejs; best audio → `raw/`, optional video ≤720p muted; 300 s; `url_unsupported`, `url_download_failed` |
| `separate` | python-audio-separator on the model map in `separation.personal.yaml`: BS-Roformer-SW, then htdemucs_6s. Chosen on P1 (`08` §3) |
| `stem_post` | alignment, loudness, AAC encode |
| `chords` / key | BTC with ChordMini's weights (`btc_cl`), sevenths, no-drums input with a quarter of the mixture, music-core key (P6, P8) |
| `notes.guitar` | `guitab_fl` (onset CRNN for notes, Guitab E25 for strings) |
| `notes.bass` | `kong` (onset/offset-regression CRNN) |
| `notes.piano` | Transkun (`transkun_pop` for a solo bypass), YourMT3+ on a mixture, PM2S hands |
| `notes.vocals` | `sung`: RMVPE curve + GAME notes |
| `notes.drums` | ADTOF Frame_RNN, 5 classes |
| `sections` | allin1 (all-in-one-infer), CUDA only; not planned until the app shows sections (s41b) |
| Separation fails | next model in the chain, then analysis without stems |

`basic_pitch`, `guitab` and `yourmt3` can also be selected as transcribers. Models and eval evidence: `services/ml/eval/results/`.

**Islands** are separate uv projects with their own lock and venv (`services/ml/islands/<name>`, workspace packages as editable path sources; the workspace `exclude`s them): `torch` (beats, chords, separate, GPU notes), `onnx-cpu` (url_import, decode, tag, stem_post, and `basic_pitch` / `guitab` when chosen), `legacy` (allin1 and its git dependencies pinned by SHA). The worker spawns `python -m splitune_ml_core.island` per (slot, island) lazily and keeps it warm (models stay loaded). Slots: `ML_GPU_SLOTS=1` (alias `ML_MPS_SLOTS`) for the heavy GPU kinds (separate, piano, bass), `ML_GPU_LIGHT_SLOTS` for the light ones (`StageSpec.light`: beats, chords, guitar, drums, vocals; default 1 beside a GPU slot, 0 on macOS, where the heavy slot then takes them too; the heavy slot also helps with them while it has no heavy job), `ML_CPU_SLOTS=2` for CPU kinds. A slot with nothing to claim loads its planned stages' models (`warm`, off with `ML_WARM_MODELS=false`), so the first song does not wait for them. The transcriber chosen per instrument places its stage (`stages.TRANSCRIBER_ISLANDS`); a stem and a mixture transcriber of one instrument must share an island.

## 1. Repository layout
```
services/ml/
  packages/   splitune_ml_core (worker, executor, queue, islands, cache, contracts/_generated.py),
              stage_{decode,beats,tagger,separation,chords,notes,sections,url_import}
  islands/    torch, onnx-cpu, legacy
  config/     *.personal.yaml, views.yaml (recommended_view thresholds), calibration/<record>@<version>[.<instrument>].json
  eval/       harness (08)
  scripts/    fetch_models.py, run_chain.py, bench_*.py, export_tagger.py
  deploy/     the launchd agent (`pnpm workers`; Windows: `scripts/workers/`)
```

## 2. Stage catalogue
Code: `splitune_ml_core.stages` (island, slot, timeout, inputs, outputs). Timeouts are the wall time of one `run`.

| Stage | Island, slot | Input → output | Timeout | Fallback |
|---|---|---|---|---|
| `url_import` | onnx-cpu, cpu | `songs.source_url` → raw audio (+ video) | 300 s | none; missing video = `video_unavailable` |
| `decode` | onnx-cpu, cpu | raw upload → `decoded.flac` (cache), `probe.json` (`audio_hash`, loudness) | 180 s | `unsupported_media` etc., critical |
| `beats` | torch, gpu | decoded → `beats.json` | 120 s | CPU small0 model; else critical |
| `separate` | torch, gpu | decoded → `separation.json` (lag and empty parts included) + raw stems in the local cache | 1500 s | next model; none = `stems_unavailable` |
| `stem_post` | onnx-cpu, cpu | separation → AAC stems, `stems.json`, `presence.json` | 300 s | `stems_unavailable` |
| `chords` | torch, gpu | beats (+ separation) → `chords.json` | 300 s | `chords_unavailable` |
| `notes.<instrument>` | per transcriber | stem (or mixture) → `notes.<instrument>.json` | 480 s | `notes_unavailable`, `notes_on_mixture` |
| `sections` | legacy, gpu | decoded, beats → `sections.json`; not planned | 360 s | finalize writes music-core's novelty parts |
| `tag` | onnx-cpu, cpu | decoded → `tags.json`; not planned since 2026-12-23, kept for jobs of an older plan | 120 s | `tagger_unavailable` |
| `finalize` | Node worker (`apps/node-worker`) | all JSON → `summary.json` (and the fallback `sections.json`) | | none |

**Profiles** (`23-plans-free-and-paid.md`): `full` runs every stage for each part with a notes stage (`29` §3); `lite` runs only decode, beats, chords (mixture input) and finalize, which writes the fallback sections. Upgrading Lite → Full reuses the stage cache.

## 3. Stage contract
- A job payload is a `StageRequest` (generated from `packages/contracts`): `analysis_id`, `user_id`, `stage`, `cache_key`, `inputs` and `outputs` as storage keys (inputs under `u/{user}/`, outputs under `u/{user}/a/{analysis}/`), `params`. Fixed output keys make a stage idempotent. A stage returns a `StageOutput` (`done`, `failed`, `fallback` or `skipped`, artefacts, `models[]`, metrics, a machine `error_code`). The RPC models (`StageJob`, `StageOutput`, `StageDescription`) are Python only, in `splitune_ml_core.stage_api`.
- **Executor** (`splitune_ml_core.executor`): validates the request (`jobs.kind` and `analysis_id` match, user prefixes) → `stage_runs` running → inputs → `describe` → cache key → cache lookup → `run` → contract validation → upload (temp key, copy, delete temp; blobs before the JSON that names them) → one transaction: artefact upserts on `(analysis_id, kind, version)`, `stage_runs`, `stage.completed`, and the job's `complete` statement last (0 rows → rollback, result discarded). Failures: `fail` + `stage_runs` + `stage.failed` (permanent only, with `StageSpec.failure_fallback`) in one transaction. Unexpected exceptions are `internal_error` (retry).
- Island RPC is JSON lines (`ping|warm|describe|run`) on a private dup of stdout (fd 1 → stderr). The island env is an allow-list (no DB URL or bucket keys). Timeout → SIGKILL + `stage_timeout` (retry); EOF → `island_crashed` (retry); missing venv → `island_missing` (permanent). After an error that can leave the process broken (`internal_error`, out of memory, every separation model failing: a graphics-driver reset looks like that) the retry gets a new process (`backends.RESTART_AFTER`).
- Queue protocol: two implementations, `packages/db/src/jobs/` and `splitune_ml_core/queue.py`; change both together (SQL in `packages/db/README.md`). Job heartbeat 15 s; `worker_heartbeats` upsert and `requeue_stale` (120 s) every 30 s; `LISTEN jobs_python` with a 5 s poll fallback. The node worker's sweep also settles jobs that died without reporting (`settleFailedJobs`: a stage run and `stage.failed` for a stage, `analysis.done` for finalize), so an analysis always ends. SIGTERM: stop claiming, finish running jobs.
- **No user content in logs.** Log `analysis_id`, stage, timings, error codes. Error messages and URLs never reach logs or the DB.
- `ML_MODE=mock` (the `.env.example` default) runs the same worker and bookkeeping with `packages/contracts/fixtures/<kind>.json` instead of models.

## 4. Key stage details
### decode
ffprobe JSON (protocol whitelist `file`), first audio stream, `-t max+1` cap, `pcm_f32le`; sha256 of the PCM = `audio_hash` (it depends on the machine's FFmpeg build); pyloudnorm loudness; 24-bit FLAC in the local cache (atomic rename). Errors: `unsupported_media`, `too_long` (> `max_duration_s`, default and maximum 1200 s), `audio_empty`, `decode_failed`, `decode_timeout` (120 s per ffmpeg call), `input_too_large` (> 500 MB), `input_missing`. FFmpeg 8.x from Homebrew `ffmpeg@8` (keg-only; `FFMPEG_BIN_DIR`). Known gap: the 24-bit FLAC cache clips decoded samples above full scale (lossy encodes of hot masters), so separation sees them clipped.

### separate
- python-audio-separator (pinned; needs librosa 0.11). It runs on float WAV with **no peak normalisation** (`models.py` lifts `normalization_threshold` on the instance): rescaling a stem that peaks above 0.9 breaks `mixture − stem` on loud masters. Its `separate()` swallows exceptions, so `_separate_file` is called. One model stays loaded per island.
- The chain comes from the model map; each model's weights are verified against its register record (sha256, cached per size and mtime) before loading. Any failure (`weights_missing`, `weights_mismatch`, `separation_oom`, `separation_failed`, `separation_output_invalid`) moves to the next model (a later model → `fallback` / `separation_fallback_model`); none → **`stems_unavailable`, permanent**. `reuse_fallback=False`: a cached fallback is recomputed.
- Raw stems go to `<ML_CACHE_DIR>/separated/<run id>/` as 24-bit FLAC, or float32 WAV when a stem peaks above full scale (`SeparatedStem.file` may end in `.wav`). Run id = hash of audio, model, weights, inference settings, kept outputs. A cache hit whose files are gone is recomputed.
- `presence.py` measures each raw stem as it is written: the run's lag and which parts are empty go into `separation.json`, so chords and notes start while `stem_post` still encodes. Stems are written four at a time.
- **Inference keys** (`inference` per model, unknown keys rejected, part of the cache key): `overlap` (RoFormer window step in seconds, capped at the chunk; not a divisor), `chunk` (window in samples, restored before every run), `shifts` (Demucs random shifts, or MSST big shifts), `gain` (`db`, or `target_lufs` with `min_input_lufs`), `autocast` (fp16, CUDA only; MPS and CPU stay fp32), `sample_rate`. Input shorter than the chunk is zero-padded and trimmed back. Every RoFormer states its `overlap`, so a library upgrade cannot change it. SW runs 13.35 s windows in 11.5 s steps: abutting windows leave a seam in its bass stem.
- **Solo check** (piano): `solo_check: {model: htdemucs_6s, threshold_db: -15}` runs first; when its drums + bass + vocals are below the threshold of the mixture, that run is the separation (`solo_bypass.applied`) and the chain is skipped (P2p: 24/24 solo excerpts caught, 0/57 band excerpts).
- **Keys fallback** (`fallback_when_silent: {model, threshold_db, min_present_prob}`): after the chain, when the piano stem is below the threshold and the tagger, asked only then and inside this stage, gives keys at least `min_present_prob` (never without its weights), `mega53_keys` runs and its keys + synth outputs replace the target stem. A kept `other` becomes the mixture minus every other kept stem, so the mixer does not play the keys twice. If the fallback fails, the chain's stem stays. Weights: `fetch_models.py mega53-keys`.
- **One plan** (`params: {scope: song, part}`, `29` §3): one chain, every output mapped to an instrument kept with role `part`; no target, `mix_minus: none`. The map's `rules` (solo check, keys fallback) run only when their instrument is `params.part`; only then is `part` in the cache key, so songs on the other parts share one. The solo check, when it fires, leaves one stem, the instrument's, which is the mixture itself (`solo_bypass.instrument`). Any other `scope` is `invalid_params`. There is no `notes.other`, so finalize gives `chords_only` with `notation_not_supported`.
- SCNet XL is not in audio-separator and has not been measured here.

### tagger
PANNs Cnn14 exported to ONNX (`scripts/export_tagger.py`, mel front end in the graph), CPU, 2 threads; 10 s windows at 32 kHz; per instrument, max over its AudioSet classes per window, then the mean of the most confident quarter. Scores are raw and low on full mixes (bass ≤ 0.14, drums ≤ 0.34 on MUSDB18-HQ), so they rank but are not probabilities. The code lives in `stage_separation.tagger`: `separate` asks it for the keys fallback and nothing else reads tags. The `tag` stage is no longer planned.

### stem_post
1. **Align** by the lag `separate` measured: FFT cross-correlation of the sum of the stems with the mixture over the first 30 s of non-silent audio (±2048 samples), reported as `alignment_offset_samples`.
2. **Presence** is `separate`'s too (`presence.RULE`, in its cache key).
3. **Activity:** 1 s frames, 0.5 s hop, active where the stem is ≥ −20 dB relative to the mixture and ≥ −50 dBFS; runs merged across 1 s gaps, ≥ 1 s. `empty` = active fraction < 2% or energy ratio < 0.001. `present_prob` = active fraction / 0.25 (≤ 0.1 if empty). `quality_hint` is `rough` for a stem the keys fallback replaced and for the `other` cut from it, else `good`.
4. **Loudness:** `mix_gain_db` = −14 − mixture LUFS (one shared gain); `gain_to_unity_db` = −14 − stem LUFS (clamped ±20 dB, 0 for empty) and replaces `mix_gain_db` while soloing; silent stems report −70 LUFS.
5. **Encode:** AAC-LC 160 kb/s in MP4, always, with `afconvert` (AudioToolbox) on the Mac: its `iTunSMPB` record makes `decodeAudioData` return the exact length at offset 0 in Chromium and WebKit. Without `afconvert` (Linux CI) ffmpeg's AAC with `-movie_timescale 44100` is used; WebKit ignores its end trim (≤1023 padding samples). Opus 96 kb/s WebM is **off by default** (`params.opus`): Chromium decodes it 22 samples early; a failed Opus check only drops the variant. Server-side verification (declared length = PCM frames, start lag 0, tail < 2048) fails with `encode_verification_failed`. Browser check: `browser/decode-check.spec.ts`.
6. An empty stem is left out of `stems.json` and keeps its `presence.json` entry.
7. Blobs (`stems/<id>.m4a`, relative to `stems.json`) must match its file paths; on a cache hit for another analysis they are copied next to its own `stems.json`.
8. Cache key: each raw stem's name, role, sha256 and `empty`.

### beats
beat_this 1.1.0 `Audio2Frames` gives beat and downbeat activations; `stage_beats.track` turns them into beats on the CPU (below). `ML_TORCH_DEVICE=auto` → final0 on MPS/CUDA; without a GPU → small0 on CPU, status `fallback` / `beats_cpu_small`; a GPU runtime error retries on CPU small0 (`beats_mps_failed`); explicit `cpu` keeps the requested model. `params.model` is the requested model, `models[]` the one that ran. Bars via a port of music-core `labelBeats`; meter numerator = modal downbeat spacing, denominator 4; BPM = one regression over the steady stretches (runs of ≥ 4 beats whose gaps stay within 12 % of the median gap; 60 / median gap without one); `tempo_octave_ambiguous` = mid-beat activation ≥ 0.5 × on-beat activation, or BPM outside [75, 150); `bpm_curve` only when bar tempi spread > 4% (p10–p90). Fewer than 2 beats → `beats_not_found` (permanent).

- **Path:** madmom's DBN as beat_this's `Postprocessor` sets it up, without its thread pool, which leaks memory on every call (bars of 3 or 4, 55–215 BPM, transition λ 100), twice. The first pass still runs at half or double tempo for long stretches. The second is limited to the window of 1.8× in tempo that covers most of the first path's time, so an octave no longer fits: those stretches get their beats from the activation, and bars count on across the seams. A lasting tempo change below 1.8× stays; one of about 2× is read as the same tempo.
- **Free tempo (rubato):** when under 85 % of the raw activation peaks (> 0.5) lie on the path or half-way between two of its beats, and the path's 4-beat tempo spreads by more than 20 % (p10–p90), the raw peaks are the beats, as before 2026-12-23. Downbeats are then the most probable ones in bars of 2 to 7 beats. `stage_runs.metrics.free_tempo` is 1.
- **Times** are read between the 20 ms frames, from a parabola through each activation peak.
- **Limits:** one meter per steady song: a single 2/4 bar inside 4/4 is written as a squeezed bar of 4, with one or two bar lines around it off. Compound meters are written as 3 or 4 beats. Settings and scores: `08` §3 "Beats".

### notes
`NoteTranscriber` implementations in `stage_notes.transcribers`, chosen per instrument in `notes.personal.yaml` (`transcriber`, `params`, and optional `mixture`, `solo`, `hands`).
- **Source:** the raw separated stem of the instrument shifted by `separation.json`'s `alignment_offset_samples`. With no stem the stage reads the mixture and reports `fallback` / `notes_on_mixture`; a solo bypass reads the mixture with the stem transcriber and reports `done`.
- **Skipping** (`stage_notes.stage.skip_description`, decided in `describe` before any model lookup): no separation and `params.required: false` → `stems_unavailable`; a song-level separation with no isolated stem for the instrument and no solo bypass → `part_absent`. `run` then returns `skipped` with the code and no files. The executor records the stage run as `skipped`, no artefact, no stage event, completes the job and wakes dependants. `required` is not in the cache key.
- **Confidence** is calibrated by an isotonic table `config/calibration/<record>@<version>[.<instrument>].json` (`splitune_ml_core.calibration`, same interpolation as music-core); its name, content hash and bands go into the params, and finalize reads the bands from there. A transcriber without a per-note score reports `confidence_raw` 1.0 and the table maps it to the measured precision.
- **Guitar:** notes from the guitar-fl CRNN; strings from Guitab E25's fret posterior at each note's start (`string_probs`; a note both found takes E25's own). A note's confidence comes from both models: the CRNN's score, and whether E25 heard the note and how surely (`agreed_confidence`). A4 compensation (notes retimed back), the bass's notes left out (`07` §6.1) and `tuning_suggestion` land in `notes.tuning` (`05`). Bends: Basic Pitch with the P2 guitar thresholds runs on the same stem and its bent notes (≥ 75 cents glide without a held semitone) give curves to the matching note within 50 ms.
- **Bass:** `kong` with `min_freq_hz` 30 / `max_freq_hz` 600 and its likely tuning (`tuning_suggestion`). Checkpoint from `fetch_models.py kong-bass`, loaded with `weights_only=True`.
- **Basic Pitch** is not installed as a package (TensorFlow on 3.12): `stage_notes.basic_pitch` ports its windowing and note decoding to numpy/scipy over the bundled `nmp.onnx`, with a parity test against the original.
- **Piano:** Transkun's intervals are decoded on the CPU (`semi_crf.py`), which gives the same notes in a third less time. Its scores come from the semi-CRF forward-backward marginals per 16 s segment. Params: `stereo`, `confidence` (`constant | onset | interval | velocity | onset_velocity`), `gate_db`, `min_velocity`, `min_duration_s`, `min_confidence`. `hands: pm2s` adds a hand per note (vendored MIT model code). Sustain-pedal events go to `Notes.sustain`. YourMT3+ (GPL, `fetch_models.py yourmt3`) peaks near 14 GB of unified memory, so it cannot run beside a RoFormer separation on 16 GB.
- **Vocals (`sung`):** RMVPE (`rmvpe.pt`, 16 kHz, 10 ms hop, 32 s passes sharing 3.2 s) measures the curve; GAME small places the notes on the stretches the curve voices (rests under 400 ms joined, at most 24 s a stretch). A note ends where the voice does, starts 20 ms earlier than GAME places it and never overlaps another. Weights `fetch_models.py rmvpe game`; a worker without them starts with a warning and its vocals stage fails (`weights_missing`).
- **Drums:** ADTOF Frame_RNN writes `DrumNotes`. Classes map to GM numbers in one table (`stage_notes.drum_kit`); the 5-class guesses are flagged `approximate` (hi-hat → closed 42, toms → 47, cymbals → crash 49 on a downbeat after a ≥ 1 s cymbal gap, otherwise ride 51). `beats` is an optional soft input; only its grid is in the cache key. The API plans `notes.drums` only while the `v1.drums` flag is on (default). Finalize writes no render for drums; the web builds the drum score from the hits and beats (music-core).
- **Prototype outcomes** behind these choices: `08` §3 and `services/ml/eval/results/{p2,p2b,p2d,p2g,p2p,p2v,p6}/`.

### chords
`ChordRecognizer` (`stage_chords.recognizers`): BTC, its 170 classes mapped onto the target vocabulary, with ChordMini's weights (`btc_cl`, `fetch_models.py btc-cl`; `btc` keeps the original's). Vocabularies `majmin` (25) and `sevenths` (61). Per beat (beats.json intervals plus the stretches before the first and after the last) the frame log-probabilities are averaged; inputs `mixture` and `no_drums` (mixture − aligned drums stem) average in the log domain, the mixture with `mixture_weight` (0.25); "no chord" is scaled by `no_chord_weight` (0.01), because BTC gives it to sparse and extended comping, except in a song that is "no chord" for over 90 % of its length, so drums alone get no chords; a bass-root prior from the bass stem's E1–E4 chroma (`bass_root_weight`, silent beats neutral) and a prior for chords inside the song's own scale (`key_weight`) are added; a Viterbi with a constant `change_penalty` picks one label per beat. The scores are not calibrated: no surface turns them into a frequency. Key: music-core's estimator over the segments (`node packages/music-core/src/cli.ts key`, `NODE_BIN`). All from `chords.personal.yaml`. The cache key holds the beat grid (`keys.beat_grid_hash`), not the hash of `beats.json`, whose header changes with every analysis.

### sections (not planned)
The app shows no sections yet (s41b), so the API stopped planning this stage on 2026-12-23: it held the graphics card for 11 s of every song. Finalize writes music-core's parts meanwhile.

allin1 through **all-in-one-infer** (pure-PyTorch neighbourhood attention, madmom-infer, demucs-infer) in `islands/legacy`; upstream needs torch ≤ 2.6 and NATTEN.
- **CUDA only** (the fork refuses MPS; on CPU it takes about 20 s per minute of audio). A worker without CUDA fails the job at once with `cuda_required` (`island_missing` has the same effect) and needs neither the island nor the weights.
- Weights: record `allin1` (8 `harmonix-all` folds plus htdemucs, about 95 MB, `fetch_models.py allin1`), verified before the library loads. Input: the decoded mixture, split by allin1's own htdemucs.
- Output: allin1's labels map one to one onto `SectionLabel`. Interior boundaries snap to the nearest downbeat of `beats.json`; segments that collapse or are shorter than `min_bars` join a neighbour. `boundary_confidence` is the peak boundary activation within ±0.5 s. Params from `sections.personal.yaml` plus the beats hash make the cache key.
- One attempt (`max_attempts` 1): a retried timeout would hold `analysis.done` back for a stage that has a fallback.
- **Fallback:** when it fails (`cuda_required`, `island_missing`, `weights_missing`, `sections_not_found`; `stage.failed.fallback` = `sections_novelty`), finalize writes music-core's novelty segmentation to the same `sections.json`, also over an artefact it cannot read or validate. Lite never runs allin1. Fallback segments use `label: "unknown"` and ids `part-a1`, `part-b1`, `part-a2`… (`/^part-([a-z]+)(\d+)$/`, letter = repeated material), shown as "Part A/B/C". With no chords or one part, no artefact is written.

### url_import
One extraction (`--dump-single-json`) then downloads from that info JSON: audio `bestaudio[ext=m4a]/bestaudio/best` ≤ 500 MB, video-only `bv*[height<=720][ext=mp4][vcodec^=avc1]` ≤ 750 MB. Only site extractors (`--use-extractors default,-generic`: the generic one would fetch any URL from the host), `--ignore-config`, URL after `--`, Deno passed explicitly with `--js-runtimes`. Codes: `url_unsupported` (no extractor, live), `url_download_failed` (permanent for private/removed/region-locked/sign-in walls, retried otherwise), `too_long` (> 20 min), `file_too_large`. Executor: `StageSpec.raw_outputs` (outputs under `u/{user}/raw/`, no artefact rows, no cache). The title and artist replace the placeholder on success. Links are normalised by the API (`apps/api/src/source-url.ts`), so one video pasted twice is one song.

### finalize (Node worker)
`apps/node-worker` claims `finalize` jobs (LISTEN `jobs_node`, 5 s poll, same heartbeats) as `node_worker`. Inputs `beats` (required), `chords`, `stems`, `notes.<instrument>` (optional; a missing object, or one that can't be read, = that part unavailable, logged); outputs `summary` and optionally `sections`. Jobs queued before 2026-12 also name `tab.<i>` / `render.<i>`: accepted, never written. `stage_runs.metrics` gets `wall_s`, `audio_s`, `host` and `version`. One transaction (`packages/db` `queue.finishStage`) writes artefacts, `stage_runs`, `stage.completed`, `analyses.status/progress/finished_at`, `analysis.done`, and the job's `complete` last. `beats_missing`, `invalid_request` and unreadable beats (`artefact_invalid`, `artefact_incompatible`) are permanent; anything else retries. No recorded beats → analysis `failed`, finalize `skipped`. Also runs `delete_prefix` (each prefix inside the user's, re-checked) and the lifecycle, privacy and backup jobs.

## 5. Caching and hosts
- **Cache key:** `cache_key` over the stage params, input hashes, model records and, for torch and legacy island stages, the **device class** (`StageDescription.device`: `cuda-fp16`, `cuda-fp32`, `mps-fp32`, `cpu-fp32`; appended only when set). `StageSpec.revision` is appended from 2 on: raise it when a stage's code changes what it writes for the same models and params. `separate` reports `cuda-fp16` when the worker is on CUDA and a model the plan may run sets `autocast`. `onnx-cpu` stages and mock mode report none. With `cache_scope: global`, a CUDA worker and the Mac keep separate entries for the same audio. Notes and chords key on the raw stems' sha256.
- **Local cache** (`splitune_ml_core.cache`): `ML_CACHE_MAX_GB` (default 20, 0 = off) bounds `decoded/<audio_hash>.flac` and `separated/<run>/`. After each job a slot evicts least recently used entries (recency = newest mtime in an entry; the executor touches entries it reads, since atime is unreliable on macOS) under the cache lock. Never evicted: anything used since the oldest analysis with a queued or running python job was created (database clock, minus 60 s), and the decoded FLAC of each such analysis' song. An evicted entry is rebuilt on demand.

### Implementation notes (step 52)
- **Host affinity** (`jobs.pinned_host`): decoded audio and raw stems live in the `ML_CACHE_DIR` of the machine that made them. The transaction that completes `decode` pins every python job of the analysis that has none (`queue.pin_host`; first pin wins, and `separate` moves the jobs nobody has claimed to the host that made the stems); a worker claims a job only when it is unpinned or pinned to its own host. `url_import` stays unpinned; node jobs are never pinned. `ML_HOST` defaults to the hostname; set it explicitly in each machine's `.env.worker` and keep it stable, or pinned jobs strand. Jobs pinned to an offline machine wait; `analysis.waiting` counts only a fresh python heartbeat from the pinned host. "Analyse again" creates unpinned jobs.
- **Version skew** (`jobs.protocol`): `PIPELINE_PROTOCOL` in `packages/contracts` (`analysis/stage.ts`) reaches Python through contracts codegen. Every enqueue writes it; `claim` takes only jobs with `protocol <=` the worker's own. Raise it, in the same change as the API, when a job plan changes in a way an older worker would misread (current value 2: chords and notes read `separation`, not `stems`). The daily digest names the code versions the workers ran.
- After merging changes to a stage, its config or weights, each worker host needs `git pull`, `uv run python scripts/fetch_models.py <name>` for new weights, and a restart (`pnpm workers restart`).

## 6. Fallback matrix
Written into `summary.reasons`.

| Failure | Behaviour | Reason code |
|---|---|---|
| A separation model fails | next model in the chain (`fallback`) | `separation_fallback_model` |
| All separation fails | the current part's notes come from the mixture; every other notes stage is skipped; the analysis is partial | `stems_unavailable` |
| A part is not in the song | its notes stage is skipped and finalize does not list it (the current part is listed, chords only) | stage `part_absent`; summary `notes_unavailable` for the current part |
| A part's notes stage fails | that part is chords only; the analysis is partial | `notes_unavailable` |
| Chords fail | tab without chord strip; key hidden | `chords_unavailable` |
| Beats fail | retry on CPU small model; if still failing the analysis fails (critical) | `beats_unavailable` |
| Sections fail or Lite | music-core novelty parts | `sections_novelty` |

## 7. Observability
Per stage, `stage_runs.metrics` (jsonb): `wall_s`, `audio_s`, `gpu_s` or `cpu_s`, `peak_vram_mb` where a model ran, `cache_hit`, `host`, `version` (the worker's commit) and `fallback_reason`. The time left a learner sees comes from uncached runs per minute of audio (`stages.stageTimings`). Events go into `job_events` (`16-observability-analytics-experiments.md`).

## 8. Testing
- Unit tests per stage with tiny owned fixture audio; contract tests validate outputs against the generated Pydantic models. Mock mode runs the chain without weights.
- The regression suite `pnpm eval:regression` (`08` §4) after any change to a stage, its config, the audio-separator or torch pins, or weights.
- Tests marked `models` load real weights and run only on a worker machine (`uv run --no-sync pytest -m models`).

## Open questions
- Training BS-/Mel-RoFormer on licensed multitracks is a separate project once data is licensed.
