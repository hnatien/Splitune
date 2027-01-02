---
title: ML pipeline service (Python workers)
---

# ML pipeline service (`services/ml`)

The Python side of the analysis job: stage implementations, islands, fallbacks, caching. It only executes stages; the API plans the stage graph and enqueues it (`01-system-architecture.md` §3, `29-song-level-analysis.md` §3). Workers run natively on the owner's Mac (MPS) and Windows PC (CUDA), claim stages from the Postgres `jobs` table and write as the restricted `ml_worker` role. Modal, vendor separation APIs and HMAC callbacks are not built.

## 0. Stage choices and islands
Models and settings live in `services/ml/config/*.personal.yaml`. Changing any value changes the stage's cache key. Evidence for each choice: `08` §3.

| Stage | Choice |
|---|---|
| `url_import` | yt-dlp, 300 s in all |
| `separate` | BS-Roformer-SW, then htdemucs_6s |
| `chords` / key | BTC with ChordMini's weights (`btc_cl`); music-core key |
| `notes.guitar` | `guitab_fl`: an onset CRNN for notes, Guitab E25 for strings |
| `notes.bass` | `kong` |
| `notes.piano` | Transkun on a stem, `transkun_pop` on a solo bypass, YourMT3+ on a mixture; PM2S hands |
| `notes.vocals` | `sung`: RMVPE curve + GAME notes |
| `notes.drums` | ADTOF Frame_RNN, 5 classes |
| `sections` | allin1, CUDA only; not planned |

**Islands** (`services/ml/islands/<name>`) are separate uv projects, each with its own lock and venv, because their dependencies conflict: `torch` (GPU stages), `onnx-cpu` (CPU stages), `legacy` (allin1). A warm process per (slot, island) keeps its models loaded. All transcribers of one instrument (stem, `mixture`, `solo`) must run in the same island.

**Slots** (`stages.StageSpec`, `settings.py`): heavy GPU kinds (separate, piano, bass), light GPU kinds (beats, chords, guitar, drums, vocals) and CPU kinds. The light slot is on beside a GPU slot except on macOS, where the heavy slot takes the light kinds too. An idle slot loads its planned stages' models, so the first song does not wait for them.

## 1. Repository layout
`services/ml/`: `packages/` (`splitune_ml_core` is the worker; one `stage_*` package per stage family), `islands/`, `config/`, `eval/` (`08`), `scripts/`, `deploy/` (the launchd agent; Windows: `scripts/workers/` at the repo root).

## 2. Stage catalogue
Code: `splitune_ml_core.stages`. A timeout is the wall time of one `run`.

| Stage | Input → output | Timeout | When it fails for good |
|---|---|---|---|
| `url_import` | `songs.source_url` → raw audio (+ video) | 300 s | critical; a missing video is only `video_unavailable` |
| `decode` | raw upload → decoded FLAC (local cache), `probe.json` | 180 s | critical |
| `beats` | decoded → `beats.json` | 120 s | critical |
| `separate` | decoded → `separation.json` + raw stems (local cache) | 1500 s (600 s per model) | `stems_unavailable` |
| `stem_post` | separation → AAC stems, `stems.json`, `presence.json` | 300 s | `stems_unavailable` |
| `chords` | beats (+ separation) → `chords.json` | 300 s | `chords_unavailable` |
| `notes.<instrument>` | stem or mixture → `notes.<instrument>.json` | 480 s | `notes_unavailable` |
| `sections` | decoded, beats → `sections.json`; not planned | 360 s | `sections_novelty` |
| `tag` | decoded → `tags.json`; not planned, kept for jobs of an older plan | 120 s | `tagger_unavailable` |
| `finalize` (`apps/node-worker`) | all JSON → `summary.json`, novelty `sections.json` | | critical |

**Profiles** (`23-plans-free-and-paid.md`): `full` runs every stage for each part with a notes stage. `lite` runs only decode, beats, chords (on the mixture) and finalize.

## 3. Stage contract
- **Payload:** a job carries a `StageRequest`. Inputs must be under `u/{user}/`, outputs under `u/{user}/a/{analysis}/`; the executor rejects anything else. Fixed output keys make a stage idempotent.
- **Result:** a stage returns a `StageOutput` with status `done`, `fallback` or `skipped`. A failure is a raised `StageError(code, retry)`; any other exception becomes `internal_error` (retried).
- **Upload order:** blobs before the JSON that names them.
- **Commit** is one transaction: artefacts, `stage_runs`, `stage.completed`, and the job's `complete` statement last. If `complete` changes 0 rows, the lock was lost: roll back and discard the result. A failure is one transaction too, and sends `stage.failed` only when it is permanent.
- **Islands never see secrets:** their environment is an allow-list without the DB URL or bucket keys. The RPC uses a private dup of stdout, so a library that prints cannot corrupt it.
- **Process errors:** timeout → SIGKILL and `stage_timeout` (retry). EOF → `island_crashed` (retry). Missing venv → `island_missing` (permanent). After an error in `backends.RESTART_AFTER` the retry gets a new process, because a graphics-driver reset leaves the old one broken.
- **Queue protocol:** two implementations, `packages/db/src/jobs/` and `splitune_ml_core/queue.py`; change both together (SQL in `packages/db/README.md`). Job heartbeat 15 s; a job without one for 120 s is requeued. `LISTEN` has a 5 s poll as fallback.
- The node worker settles jobs that died without reporting (`settleFailedJobs`), so an analysis always ends.
- **No user content in logs.** Log `analysis_id`, stage, timings and error codes. Error messages and URLs never reach logs or the DB.
- `ML_MODE=mock` (the `.env.example` default) runs the same worker and bookkeeping on `packages/contracts/fixtures` instead of models.

## 4. Key stage details
### decode
- sha256 of the decoded PCM is `audio_hash`. It depends on the machine's FFmpeg build (8.x).
- ffprobe and ffmpeg may open only the `file` protocol.
- Limits: 1200 s (`too_long`), 500 MB (`input_too_large`), 120 s per ffmpeg call (`decode_timeout`).
- The 24-bit FLAC cache clips decoded samples above full scale. Measured not to matter (`08` "Separation evidence").

### separate
Which stems a run keeps, the solo check and the keys fallback: `29` §3.2.
- **No peak normalisation:** rescaling a stem that peaks above 0.9 breaks `mixture − stem` on loud masters, so `models.py` turns it off on the python-audio-separator instance. For the same reason a raw stem above full scale is cached as float32 WAV instead of 24-bit FLAC.
- Call the library's `_separate_file`, because its `separate()` swallows exceptions.
- Weights are verified against the register record (sha256) before loading.
- Any model failure moves to the next model of the chain and gives `fallback` / `separation_fallback_model`. A cached fallback is recomputed, because its cause may be gone.
- No model left → `stems_unavailable`, retried in a new process; it is permanent at once only when every model's weights are missing. The analysis then continues without stems.
- The run's lag and which parts are empty go into `separation.json`, so chords and notes start while `stem_post` still encodes.
- **Inference settings** (`inference` per model; unknown keys are rejected):
  - `overlap` is a RoFormer window **step in seconds**, not a divisor: smaller costs more. Every RoFormer must state it, so a library upgrade cannot change it.
  - `autocast` is fp16 on CUDA only; MPS and CPU stay fp32.
  - Do not use abutting windows for SW: they leave a seam in its bass stem.

### tagger
- `separate` asks it only for the keys fallback; nothing else reads tags. Without its weights the keys fallback does not run.
- Its scores are raw and low on full mixes (bass ≤ 0.14, drums ≤ 0.34 on MUSDB18-HQ): they rank, but are not probabilities, so they must not decide which parts a song has.

### stem_post
1. Stems are aligned by one lag for the run, `separate`'s (±2048 samples, from the sum of the stems against the mixture).
2. **Presence** uses one rule for both stages (`presence.RULE`): `empty` = active under 2% of the time, or energy ratio under 0.001. An empty stem is left out of `stems.json` and keeps its `presence.json` entry: its absence tells finalize that the part is not in the song.
3. `quality_hint` is `rough` for every stem when an earlier model of the chain failed, and for a stem the keys fallback replaced and the `other` cut from it.
4. **Loudness:** `mix_gain_db` is one shared gain to −14 LUFS, so the balance is kept. `gain_to_unity_db` (±20 dB) replaces it while soloing.
5. **Encode:** always AAC-LC 160 kb/s in MP4, with `afconvert` on the Mac: its `iTunSMPB` record makes `decodeAudioData` return the exact length at offset 0 in Chromium and WebKit. Elsewhere ffmpeg's AAC is used, whose end trim WebKit ignores (≤ 1023 padding samples).
6. Opus is **off by default**: Chromium decodes it 22 samples early.
7. Every file is verified for length and offset against the PCM, else `encode_verification_failed`.

### beats
beat_this gives beat and downbeat activations; `stage_beats.track` turns them into beats on the CPU. Settings and scores: `08` §3 "Beats".
- Without a GPU, or after a GPU runtime error, the small model runs on the CPU and the status is `fallback`.
- **Two DBN passes:** the first still runs at half or double tempo for long stretches. The second is limited to the 1.8× tempo window that covers most of the first path, so an octave no longer fits. A lasting tempo change below 1.8× stays; one of about 2× is read as the same tempo.
- madmom's DBN runs without its thread pool, which leaks memory on every call.
- **Free tempo (rubato):** when under 85 % of the activation peaks fit the path and its 4-beat tempo spreads by more than 20 %, the raw peaks are the beats (`metrics.free_tempo` 1).
- **BPM** is one regression over the steady stretches only. `tempo_octave_ambiguous` is set by a strong mid-beat activation or a BPM outside [75, 150).
- Fewer than 2 beats → `beats_not_found` (permanent).
- **Limits:** one meter per steady song: a single 2/4 bar inside 4/4 becomes a squeezed bar of 4, with one or two bar lines around it off. Compound meters are written as 3 or 4 beats.

### notes
Transcriber and params per instrument: `notes.personal.yaml`. When a part is transcribed from the mixture or skipped: `29` §3.4. Retuning, tuning suggestions and the bass-bleed filter: `07` §6.1.
- **Confidence** is calibrated by an isotonic table (`config/calibration/`), whose content hash is in the params. A transcriber without a per-note score reports `confidence_raw` 1.0, which the table maps to the measured precision.
- **Guitar:** confidence combines the CRNN's score with whether E25 heard the note too. Bends come from Basic Pitch on the same stem.
- **Bass** ignores notes under 30 Hz and above 600 Hz.
- **Basic Pitch** is a numpy port with a parity test, because the package needs TensorFlow.
- **Piano:** YourMT3+ peaks near 14 GB of unified memory, so it cannot run beside a RoFormer separation on 16 GB.
- **Vocals:** the curve decides where the voice is; GAME only places notes inside it. Notes never overlap.
- **Drums:** the 5-class guesses are flagged `approximate` (`stage_notes.drum_kit`). Only the grid of `beats` is in the cache key. The API plans `notes.drums` only while the `v1.drums` flag is on (default).
- Missing weights fail the stage (`weights_missing`); fetch them with `scripts/fetch_models.py <name>`.

### chords
BTC's frame log-probabilities, averaged per beat and fused over the mixture and the no-drums stem; a Viterbi picks one label per beat. Settings and reasons: `chords.personal.yaml`.
- "No chord" is scaled down, because BTC gives it to sparse and extended comping. A song that is "no chord" for over 90 % of its length keeps it, so drums alone get no chords.
- The scores are not calibrated, so no surface may turn them into a frequency.
- The cache key holds the beat grid, not the hash of `beats.json`, whose header changes with every analysis.

### sections (not planned)
The app shows no sections yet (s41b), and the stage held the graphics card for 11 s of every song, so the API does not plan it. Finalize writes music-core's novelty sections for every analysis (`07` "Sections fallback"). What to know before planning it again:
- It is allin1 through all-in-one-infer; upstream needs torch ≤ 2.6 and NATTEN. **CUDA only:** the fork refuses MPS, and a CPU takes about 20 s per minute of audio. Other workers fail the job at once with `cuda_required` and need neither the island nor the weights.
- Boundaries snap to the nearest downbeat.
- Give the job `max_attempts` 1: a retried timeout would hold `analysis.done` back for a stage that has a fallback.

### url_import
- **Security:** only site extractors (`--use-extractors default,-generic`: the generic one would fetch any URL from the host), `--ignore-config`, and the URL after `--`.
- One metadata extraction serves both downloads. Audio ≤ 500 MB; optional muted video ≤ 720p and ≤ 750 MB.
- yt-dlp needs a JavaScript runtime: Deno, or Node when Deno is absent.
- A retryable failure within the first 30 s gets one more try inside the stage.
- Permanent: `url_unsupported` (no extractor, live), `url_bot_check` (YouTube's bot wall), `too_long`, `file_too_large`, and `url_download_failed` for private, removed, region-locked or sign-in pages. Other `url_download_failed` retry.
- Outputs are raw objects under `u/{user}/raw/`: no artefact rows, no cache.
- The API normalises links (`apps/api/src/source-url.ts`), so one video pasted twice is one song.

### finalize (Node worker)
What the summary lists and when an analysis is `partial`: `29` §3.5. The view rule: `05`.
- Only `beats` is required. A missing or unreadable other input means that part is unavailable, and is logged.
- One transaction writes the artefacts, `stage_runs`, the analysis' status, `analysis.done`, and the job's `complete` last.
- `beats_missing` (recorded, but the object is gone), `invalid_request` and unreadable beats are permanent; anything else retries. No recorded beats → analysis `failed`, finalize `skipped`.
- The same worker runs `delete_prefix` (each prefix re-checked to be inside the user's) and the lifecycle, privacy and backup jobs.

## 5. Caching and hosts
- **Cache key:** the stage params, input hashes, model records and, for torch and legacy stages, the **device class** (`cuda-fp16`, `mps-fp32`, …), so a CUDA worker and the Mac keep separate entries for the same audio.
- Raise `StageSpec.revision` when a stage's code changes what it writes for the same models and params. Otherwise old results are reused.
- **Local cache** (`splitune_ml_core.cache`): `ML_CACHE_MAX_GB` (default 20, 0 = off) bounds decoded audio and raw stems, least recently used first.
- **Never evicted:** anything used since the oldest analysis with a queued or running python job was created, and the decoded audio of each such analysis' song. An evicted entry is rebuilt on demand.

### Implementation notes (step 52)
- **Host affinity** (`jobs.pinned_host`): decoded audio and raw stems live only on the machine that made them.
  - Completing `decode` pins the analysis' python jobs to that host (first pin wins). Completing `separate` moves the jobs nobody has claimed to the host that made the stems.
  - `url_import` and node jobs are never pinned. Jobs pinned to an offline machine wait; "Analyse again" creates unpinned jobs.
  - Set `ML_HOST` explicitly in each machine's `.env.worker` and keep it stable, or pinned jobs strand.
- **Version skew** (`jobs.protocol`): a worker claims only jobs with a protocol up to its own. Raise `PIPELINE_PROTOCOL` (`packages/contracts/src/analysis/stage.ts`), in the same change as the API, when a job plan changes in a way an older worker would misread.
- After merging changes to a stage, its config or weights, each worker host needs `git pull`, new weights (`scripts/fetch_models.py <name>`) and `pnpm workers restart`.

## 6. Fallback matrix
The codes are recorded on the stage (`stage_runs`; `stage.failed.fallback` when it failed for good). Only view reasons reach `summary.per_instrument[].reasons` (`05`).

| Failure | Behaviour | Code |
|---|---|---|
| A separation model fails | next model in the chain; every stem is `rough` | `separation_fallback_model` |
| All separation fails | the current part's notes come from the mixture, every other notes stage is skipped; partial | `stems_unavailable`, `notes_on_mixture` |
| A part is not in the song | its notes stage is skipped and finalize does not list it, except the current part (chords only) | stage `part_absent`; summary `notes_unavailable` for the current part |
| A part's notes stage fails | that part is chords only; partial | `notes_unavailable` |
| Chords fail | tab without chord strip, key hidden; partial | `chords_unavailable` |
| Beats fail on the GPU, or there is none | CPU small model | `beats_mps_failed`, `beats_cuda_failed`, `beats_cpu_small` |
| Beats fail there too | the analysis fails; dependants are cancelled (`dependency_failed`) | none; `stage.failed` has the stage's own code, e.g. `beats_not_found` |

## 7. Observability
`stage_runs.metrics` must explain a slow or odd run afterwards: wall and audio seconds, GPU or CPU seconds, `peak_vram_mb` (two slots share the card), `cache_hit`, `host`, `version` (the worker's commit) and `fallback_reason`. The time left a learner sees comes from uncached runs per minute of audio (`stages.stageTimings`).

## 8. Testing
- Run the regression suite (`08` §4) after any change to a stage, its config, the audio-separator or torch pins, or weights.
- Tests marked `models` load real weights and run only on a worker machine (`uv run --no-sync pytest -m models`).

## Open questions
- Training BS-/Mel-RoFormer on licensed multitracks is a separate project once data is licensed.
- SCNet XL is not in audio-separator and has not been measured here.
