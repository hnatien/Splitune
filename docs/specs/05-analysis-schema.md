---
title: Analysis artefact schema (the confidence contract)
---

# Analysis artefact schema (the confidence contract)

The versioned contract between the ML pipeline (Python), the node worker and API (TypeScript) and every client renderer. The Zod sources in `packages/contracts/src/analysis/` are authoritative for fields; this doc holds the rules the fields obey.

## Source of truth and code generation
1. Author schemas in `packages/contracts/src/**` (Zod 4), and register each one Python needs by name in the `contracts` registry. API shapes (`api/*`) are not in the bundle; other languages get them through oRPC's OpenAPI export.
2. `pnpm contracts:gen` writes the JSON Schema and the Pydantic models. `pnpm contracts:check` (part of `pnpm check static`) fails on drift.
3. Vitest and pytest both validate the golden fixtures in `packages/contracts/fixtures`, and both must reject `fixtures/invalid/*`.
4. Every contract change bumps `SCHEMA_VERSION` (`common.ts`) and restamps the music-core goldens.
5. To keep Python and TypeScript equal: no string-to-number coercion, no float literals, date-times and UUIDs stay strings (UTC `Z` only), JSON Schema never says `additionalProperties: false`, and Python-facing types use optional, never nullable, because writers drop `None`.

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
| S8 | Readers ignore unknown fields; they refuse a different **major** `schema_version` | The pipeline can add fields without breaking old clients |

Every entity carries calibrated confidence. Every artefact carries `schema_version` and `models[]` (`model_id`, `version`, `weights_sha256`, `provider`, `register_tier`).

## Artefacts and delivery order
Order: `beats` and `separation` → `chords`, `notes.*` and `stems` + `presence` side by side → `sections` and `summary` (finalize). The practice screen opens only after finalize (`29` §6). Producers are in `06` §2; schemas are `packages/contracts/src/analysis/<name>.ts`.

Object names are under `u/{user_id}/a/{analysis_id}/v{n}/` (`artefactKey` in `packages/storage`).

| Artefact | Object name | Notes |
|---|---|---|
| `manifest` | `manifest.json` | Schema only: nothing writes it. Stage state is in `stage_runs` and `job_events`; `error_code` and `fallback_reason` are machine codes (`MachineCode`), never exception text |
| `probe` | `probe.json` | Worker diagnostics |
| `separation` | `separation.json` | Read by the chords, notes and `stem_post` stages. It points at files on the worker's disk, never at bucket keys |
| `beats`, `presence`, `sections`, `chords`, `summary` | `<name>.json` | |
| `stems` | `stems.json` + `stems/<stem_id>.m4a` (Opus `.webm` only when enabled and verified) | `files[].path` is relative to the `stems.json` directory |
| `notes.<instrument>` | `notes.<instrument>.json` | `notes.drums` holds `hits`, not `notes` |
| `tags`, `tab.<instrument>`, `render.<instrument>` | `tags.json`, `tab.<instrument>.json`, `render/<instrument>.alphatex` | Only in older analyses; nothing writes or reads them. The tab is computed in the browser (`07`) |
| corrections | Postgres `correction_ops` | Not object storage |

## Conventions
- **Indexing:** `bar_index`, `tab.bar` and loop-clip bars are 0-based from the first downbeat (pickup = -1). `beat_in_bar`, `tab.beat` and loop-clip beats are 1-based. Ticks are 0-959 (PPQ 960).
- **Tab fields:**
  - `TabEvent.fret` is absolute, from the nut: with a capo, the capo fret is the open string. alphaTex writes frets relative to the capo.
  - `quantize_residual_ms` is signed: original − snapped, positive = late.
  - In the bass `roots` level, `note_id` is `root:{segment_id}@{bar}`: made from chords, absent from `notes.bass`.
  - `TabEvent.unplayable` is a placement fact, not uncertainty, so never draw it as a dashed outline (`26` §5). With `string`/`fret`, the pitch was moved by octaves ("8va"/"8vb"). Without them, the note has no position within the span limit ("!").
  - `Tab.swing_bars` are the bars on the triplet-1/8 grid. `summary.swing_bars` is the song's, voted by every part together (`07` §2).
- **`stems`:** `mix_gain_db` is one gain for every stem, so the balance is preserved; `gain_to_unity_db` applies only while a stem is soloed. An empty stem is left out of `stems.json` and keeps its `presence.json` entry. `mix_minus` stems exist only in older part-level analyses.
- **`chords.json`** carries one vocabulary (`sevenths` by default, or `majmin`); music-core simplifies to triads for display. `chords_confidence_mean` is duration-weighted over non-`N` segments.
- **Notes fields:**
  - `string_probs` (guitar): one probability per string, string 1 first, 0 for strings that cannot play the pitch. A bend-only note carries all zeros.
  - `bend_cents` on `Note` is `[s after onset, cents above pitch]`; on `TabEvent` it is the largest bend, set from 50 cents.
  - `hand` (piano) is used only when every note has one; else music-core splits the hands (`splitHands`).
  - `Notes.sustain` (piano) holds pedal-down intervals. Note offsets stay key releases: never fold the pedal into durations.
  - `Notes.tuning`: the notes are already compensated for `a4_cents`, the recording's offset from A440. `suggested` (guitar and bass) is offered to the learner and never applied by itself (`07` §6.1).
  - `Notes.f0` (vocals) is the pitch curve of the whole song, one value per 10 ms frame, voiced or not. The thresholds in `params` (`voicing_on`, `voicing_off`) decide which frames are sung.
  - `low_band_energy` (bass) is only in older analyses; nothing reads it (`07` §3).
- **Calibration:** the notes stage records the bands it used in `params.calibration.bands`, and every reader takes them from there. Default bands: high ≥ 0.70, medium ≥ 0.40.
- **`StageRequest`** carries bucket object keys. `cache_key` is optional: the enqueuer cannot know `audio_hash` before decode, so the worker computes it (`03` "Keys").
- **`Separation`:**
  - `scope` is `song`, or absent or `part` in older part-level analyses. A song-level run has no `target`, `mix_minus: none`, and every stem with role `part`.
  - `solo_bypass.applied: true` means the song is that instrument alone: the chain was skipped and the notes carry `stem_id: "mixture"`. This is not a fallback and has no `fallback_reason`.
  - `fallback_when_silent.applied: true` means the fallback model's outputs replaced the instrument's stem.
- **Analysis end state:** finalize sets `analyses.status` to `done`, or to `partial` when chords, stems or the notes of a part in the song are missing or can't be read (`29` §3.5). A permanently failed finalize sets `failed`. `analysis.done` carries the summary artefact id.

## `recommended_view` rule
Finalize evaluates it per instrument, in order (`apps/node-worker/src/views.ts`). Thresholds are in `services/ml/config/views.yaml`; log every change there with the model versions it was tuned on. Boundaries are exclusive (`> 0.5`).

1. Notes stage failed, skipped or missing → `chords_only`, `notes_unavailable`.
2. Instrument not in `notation_supported` → `chords_only`, `notation_not_supported`.
2a. `quality_gate: fail` (`08` §3) → `chords_only`, `quality_gate_failed`.
3. Isolated stem `rough` and `fraction_low_conf > rough_stem_low_conf` (0.35) → `chords_only`, `rough_stem_low_conf`.
4. `fraction_low_conf > low_confidence` (0.5) → `chords_only`, `low_confidence`.
4b. `note_confidence_mean` below the instrument's `min_confidence_mean` (piano 0.80, drums 0.75, vocals 0.55) → `chords_only`, `low_confidence`.
5. Otherwise the instrument default (D13): guitar and bass `tab`, piano `roll`, drums `drum_grid`, vocals `f0`.

- `stems_unavailable` is an informational reason: the notes came from the mixture and the view is unchanged.
- `fraction_low_conf` is the share of notes whose band is `low`. An empty transcription counts as 1; a part without notes has no value.
- `rough_stems` lists every stem with `quality_hint: rough`.
- Fallback-rate targets: guitar ≤ 40%, bass ≤ 20%.

## Corrections overlay
Ops are stored in Postgres (`correction_ops`, `03`) so edits sync instantly. Op shapes: `packages/contracts/src/analysis/corrections.ts`.
- **Effective view** = artefact plus ops applied in `rev` order. It is implemented once, in `packages/music-core/src/corrections/apply.ts`. An op whose entity does not exist is skipped.
- A corrected chord or note gets confidence 1: the learner's fix is not uncertain.
- `report_wrong` and `mark_correct` never change a pitch, label or time; they feed the correction-rate metric (`16` §2).
- **Re-analysis** creates a new artefact version. Ops stay attached to the version they were made on and never appear on the new one. Never merge them silently.
- **Gap:** the learner is not told that their edits stayed on the old version. Intended: the UI offers "keep my edited version" or "switch to new analysis".
- **Training use** of ops requires the user's separate opt-in (`users.training_opt_in`, default false).
- The client writes the tab in a Web Worker, and again when the tuning, capo, level, fingering or a correction changes. The server keeps no copy.

## Open questions
- Store vocal `f0` in a binary format if files exceed ~1 MB (a four-minute song is 0.29 MB as JSON, so not needed).
