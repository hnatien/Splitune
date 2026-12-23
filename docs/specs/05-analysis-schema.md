---
title: Analysis artefact schema (the confidence contract)
---

# Analysis artefact schema (the confidence contract)

The versioned contract between the ML pipeline (Python), the node worker and API (TypeScript) and every client renderer. The Zod sources in `packages/contracts/src/analysis/` are authoritative for fields; this doc holds the rules the fields obey.

## Source of truth and code generation
1. Author schemas in `packages/contracts/src/**` with Zod 4 (`analysis/*` for artefacts, corrections, calibration and the stage contract; `api/*` for API shapes). Schemas Python needs are registered by name in the `contracts` registry.
2. `pnpm contracts:gen` emits `packages/contracts/schema/` (`contracts.json` with every registered type under `$defs`, one `<Type>.json` per top-level document) and Pydantic v2 models in `services/ml/packages/splitune_ml_core/src/splitune_ml_core/contracts/_generated.py`. `pnpm contracts:check` (part of `pnpm check static`) fails on drift.
3. Golden fixtures (`packages/contracts/fixtures/*.json`, typed in `fixtures/index.json`) are validated by Vitest and pytest; `fixtures/invalid/*` must be rejected by both. API shapes are not in the bundle; they reach other languages through oRPC's OpenAPI export.
4. `SCHEMA_VERSION` (`common.ts`) is bumped on every contract change; music-core goldens are restamped. Readers ignore unknown fields (S8); `assertCompatible` / `assert_compatible` reject a different major version or a non-semver string.
5. Python parity: strict scalars (no string-to-number coercion), date-times and UUIDs kept as strings checked with Zod's regex (UTC `Z` only), tagged unions, JSON Schema in input mode (never `additionalProperties: false`). No float literals. Python-facing types use optional, never nullable, because writers drop `None` (`dump_json`); a Vitest test enforces it.

## Principles
| # | Rule | Why |
|---|---|---|
| S1 | Canonical time is seconds (float64, ms precision) from sample 0 of the decoded 44.1 kHz PCM used to compute `audio_hash` | Every model resamples differently; one timeline avoids drift between stems, notes and the playback clock |
| S2 | Quantization is a separate step (`Tab`, computed in the browser), never baked into `notes.*` | The beat grid can be fixed without re-running transcription |
| S3 | `confidence` is calibrated [0,1]; `confidence_raw` keeps the model posterior | Shading needs calibrated values |
| S4 | An artefact is immutable once written; a re-run writes a new `artefact_version` | Corrections and saved loops must never silently move |
| S5 | Corrections are ops in a separate document keyed to `(artefact_id, artefact_version, entity_id)` | Never overwrite model output |
| S6 | Entity ids are stable within an artefact version (`n000123`, `c0042`, `b0310`) | Ops and "report wrong note" need addressable entities |
| S7 | Artefacts are private to `user_id` under the user's storage prefix | No cross-user cache |
| S8 | Unknown fields are ignored by readers; a **major** `schema_version` bump means readers refuse | The pipeline can add fields without breaking old clients |

Every entity carries calibrated confidence; every artefact carries `models[]` (`model_id`, `version`, `weights_sha256`, `provider`, `register_tier`) and `schema_version`.

## Artefacts and delivery order
Stage order for progressive rendering: `beats` → `presence` + `stems` → `chords` / `sections` → `notes.*` → `summary`. In a song-level analysis the practice screen opens only after `finalize` (`29` §6). Producers are in `06`; schemas are `packages/contracts/src/analysis/<name>.ts`.

| Artefact | Object name (under `u/{user_id}/a/{analysis_id}/v{n}/`, `packages/storage` `artefactKey`) | Notes |
|---|---|---|
| `manifest` | `manifest.json` | Updated per stage; `error_code` / `fallback_reason` are machine codes (`MachineCode`), never exception text |
| `probe`, `tags`, `separation` | `probe.json`, `tags.json`, `separation.json` | Worker diagnostics; `separation.json` points at files on the worker's disk, never at bucket keys |
| `beats`, `presence`, `sections`, `chords`, `summary` | `<name>.json` | |
| `stems` | `stems.json` + `stems/<stem_id>.m4a` (Opus `.webm` only when enabled and verified) | `files[].path` is relative to the `stems.json` directory |
| `notes.<instrument>` | `notes.<instrument>.json` | `notes.drums` holds `hits`, not `notes` |
| `tab.<instrument>`, `render.<instrument>` | `tab.<instrument>.json`, `render/<instrument>.alphatex` | Only in older analyses; no longer written or read. The tab is computed in the browser (`07`) |
| corrections | Postgres `correction_ops` | Not object storage |

## Conventions
- **Indexing:** `bar_index`, `tab.bar` and loop-clip bars are 0-based from the first downbeat (pickup = -1); `beat_in_bar`, `tab.beat` and loop-clip beats are 1-based; ticks are 0-959 (PPQ 960).
- **`TabEvent.fret`** is absolute (from the nut; with a capo the capo fret is the open string); alphaTex writes frets relative to the capo. `quantize_residual_ms` is signed (original − snapped, positive = late). In the bass `roots` level `note_id` is `root:{segment_id}@{bar}` (synthesised from chords, absent from `notes.bass`).
- **`TabEvent.unplayable`** is a placement fact, not uncertainty: with `string`/`fret` the pitch was moved by octaves ("8va"/"8vb"); without them the note has no position within the span limit ("!"). Never a dashed outline (`26` §5). `TabEvent.grace`: a grace note leaning on the note after it. `Tab.swing_bars`: bars quantized on the triplet-1/8 grid (ticks multiples of 320); `summary.swing_bars` (optional) is the song's, voted by every part together (`07` §2).
- **`stems`:** every encoded file is verified for exact decoded length and zero offset against the PCM reference. `mix_gain_db` is one gain for every stem (mixture measured to −14 LUFS) so the balance is preserved; `gain_to_unity_db` applies only while a stem is soloed. `mix_minus` stems exist only in part-level analyses (`29` §3.3). Empty stems report `loudness_lufs` −70 and are left out of `stems.json` except the target and mix-minus.
- **`chords.json`** carries one vocabulary (`sevenths` by default, or `majmin`); music-core simplifies sevenths to triads for display (`simplifyChords`). `top_k` is the mean fused beat posteriors of the 5 best labels; `confidence_raw` the mean posterior of the chosen label; every segment is `beat_aligned`. `chords_confidence_mean` is duration-weighted over non-`N` segments.
- **Notes fields:**
  - `low_band_energy` (bass, [0,1]): share of spectral energy at the f0 of `pitch − 12` among the energies at `pitch` and `pitch − 12` over the note's first second; music-core octave correction reads it (`07` §3).
  - `string_probs` (guitar/bass): one probability per string, string 1 first, 0 for strings that cannot play the pitch; a bend-only note carries all zeros. The fret DP's `stringCue` reads it (`07` §5).
  - `bend_cents` on `Note` is `[s after onset, cents above pitch]`; `TabEvent.bend_cents` is the largest bend, set from 50 cents (`07` §6.1).
  - `hand` (piano): from the PM2S hand-part model; when every note has one, `buildPianoScore` uses them instead of `splitHands`.
  - `Notes.sustain` (piano): pedal-down intervals `{on_s, off_s}`; note offsets stay key releases, the pedal is never folded into durations.
  - `Notes.tuning` (guitar/bass): `a4_cents` the notes were compensated by, `a4_strength`, and `suggested` (`TuningName`, `tuning_midi`, `confidence`): shown to the learner, applied by itself only from confidence 0.8 (`07` §6.1).
  - `Notes.f0` (vocals): RMVPE curve for the whole song at `hop_s` 0.01, one value per frame voiced or not. A frame is sung by the thresholds in `params` (`voicing_on` 0.5 to start a run, `voicing_off` 0.3 to stay in it; music-core `melodyCurve`). About 1.2 KB per second as JSON.
  - Piano confidence is `confidence_raw` = mean of the semi-CRF onset marginal and the velocity-distribution peak, calibrated by its table.
- **`CalibrationTable`** (`services/ml/config/calibration/{model_id}@{version}[.instrument].json`): `method` (`isotonic` | `identity`), `knots`, `bands {high, medium}`, optional `fitted_on`. Read by the Python stages and music-core `calibration/lookup.ts`. Default bands high ≥ 0.70, medium ≥ 0.40. The notes stage records the bands used in `params.calibration.bands`; the finalize rule reads them.
- **`StageRequest`** carries bucket object keys in `inputs`/`outputs`; presigned URLs and `callback` are optional. `cache_key` is optional (the enqueuer cannot know `audio_hash` before decode; the worker computes it, `03` "Keys"). All `StageMetrics` fields are optional.
- **`Separation`:** `solo_bypass {rhythm_db, applied, instrument?}` (`applied: true`: the song is that instrument alone, the chain was skipped, notes carry `stem_id: "mixture"`; not a fallback, no `fallback_reason`). `fallback_when_silent {target_db, present_prob?, applied, provider?, instrument?}` (applied: the fallback model's outputs replaced the target stem and `stem_post` marks it `rough`). `scope` (`part` | `song`, absent = `part`); a song-level run has no `target`, `mix_minus: none` and every stem with role `part` (`29` §3.6). `SeparatedStem.file` may end in `.flac` or `.wav` (a raw stem that peaks above full scale is cached as float32 WAV so `mixture − stem` stays exact).
- **Analysis end state:** finalize sets `analyses.status` to `done`, or `partial` when chords, stems or a requested part's notes are missing or can't be read (in a song-level analysis: a part with a stem but no notes; an absent part never makes it partial); a permanently failed finalize sets `failed`; `analysis.done` carries the summary artefact id.
- **Song-level `summary.per_instrument`** lists the parts present in the song, the current part first (listed even when absent, as `chords_only` with `notes_unavailable`).

## `recommended_view` rule
Evaluated per instrument in finalize (`apps/node-worker/src/views.ts`), in order; thresholds in `services/ml/config/views.yaml` (every change logged with the model versions it was tuned on). Boundaries are exclusive (`> 0.5`).

1. Notes stage failed, skipped or missing → `chords_only`, `notes_unavailable`.
2. Instrument not in `notation_supported` → `chords_only`, `notation_not_supported`.
2a. `quality_gate: fail` (Prototype 2 gate in `views.yaml`) → `chords_only`, `quality_gate_failed`.
3. Isolated stem `rough` and `fraction_low_conf > rough_stem_low_conf` (0.35) → `chords_only`, `rough_stem_low_conf`.
4. `fraction_low_conf > low_confidence` (0.5) → `chords_only`, `low_confidence`.
4b. `note_confidence_mean` below the instrument's `min_confidence_mean` (piano 0.80, drums 0.75, vocals 0.55) → `chords_only`, `low_confidence`.
5. Otherwise the instrument default (D13): guitar/bass `tab`, piano `roll`, drums `drum_grid`, vocals `f0`.

`stems_unavailable` is an informational reason (notes came from the mixture; the view is unchanged). `fraction_low_conf` is the share of notes whose band is `low`; an empty transcription counts as 1, and a part without notes has no value. `rough_stems` lists every stem with `quality_hint: rough`. Fallback-rate targets: guitar ≤40%, bass ≤20%.

## Corrections overlay
Stored in Postgres (`correction_ops`, `03`) so edits sync instantly and survive artefact regeneration. Op shapes: `packages/contracts/src/analysis/corrections.ts` (`set_chord`, `split_chord`, `set_note`, `add_note`, `delete_note`, `shift_downbeat`, `tempo_octave`, `nudge_beat`, `set_section`, `mark_correct`, `report_wrong`).
- **Effective view** = artefact plus ops applied in `rev` order, implemented once in `packages/music-core` (`applyCorrections`) and used by web, native and server export.
- `report_wrong` and `mark_correct` do not change what is shown; they feed the correction-rate metric (`16`).
- **Re-analysis** with a new model creates a new artefact version. Old ops stay attached to the old version; the UI offers "keep my edited version" or "switch to new analysis", never a silent merge.
- **Training use** of ops requires the user's separate opt-in (`users.training_opt_in`, default false).
- The tab is cheap to compute, so the client writes it in a Web Worker and again when the tuning, capo, level, fingering or a correction changes. The server keeps no copy.

## Open questions
- Store vocal `f0` in a binary format if files exceed ~1 MB (a four-minute song is 0.29 MB as JSON, so not needed).
