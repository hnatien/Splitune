---
title: Song-level analysis (every part from one analysis, switch parts without re-analysing)
workstream: engineering
last_researched: 2026-11-28
confidence: medium
---

# Song-level analysis

The owner's decision of 2026-11-28: a learner adds a song once, Splitune works out every part it can (guitar, bass, piano, drums, vocals), and the learner switches between parts on the practice screen without another analysis. This doc specifies that change. Where it differs from docs 03, 04, 05, 06, 12, 13, 14, 23 and 27 it wins; `25-personal-mode.md` still overrides it. Steps: `s49` (backend), `s50` (song identity and part state), `s51` (the part switcher).

## TL;DR
- **One analysis per song, not per instrument.** A Full analysis separates once, transcribes every part that has a notes stage and is present in the song, and finalizes all of them. `analyses.requested_instrument` is null for such a run.
- **Separation has no target.** One six-stem run (BS-Roformer-SW, then `htdemucs_6s`) yields every stem. No mix-minus is written: the mixer already plays each stem (s40b), and "the band" is every stem but the part. A song that is one instrument alone (the piano solo check) has one part, and its stem is the recording itself.
- **A part that isn't in the song is skipped, not guessed.** Each `notes.<instrument>` stage ends as `skipped` when `stem_post` found its stem empty. The tagger doesn't decide: its scores on full mixes are too low (s40a, G3).
- **The practice screen opens only when the whole analysis has finished** (owner's decision, 2026-11-28). Until then the song shows its progress and nothing to play: no early chords, no source audio, no part arriving before the others. This replaces the progressive states of docs 12, 13 and 27.
- **Switching a part is a client action.** The stems are already decoded and the artefacts already listed, so the switch changes which notes, tab and "Your part" channel are shown. Position, speed, loop and clips stay.
- **A song is one row per audio**, with `songs.instrument` meaning "the part open now". Loops and clips belong to the song; the view and the mix are remembered per part.
- **"Every part" means the five parts with a notes stage.** The `other` stem (strings, brass, synths) plays in the mixer and has no notation. Drums stay behind `v1.drums`, which is on by default since 2026-12-17.
- **Cost:** separation time is unchanged for guitar, bass, piano and drums learners (they run SW today). The added time is the other parts' notes stages, to be measured against a +30 % budget (§8). Storage per analysis drops by one stem (no mix-minus).

## 1. What exists (verified at `2c6a3a1`)
| Area | Today |
|---|---|
| Song identity | `songs.instrument` not null; unique `(user_id, audio_hash, instrument)` (`packages/db/src/schema/library.ts`) |
| Analysis | `analyses.requested_instrument` not null and part of the idempotency key (`apps/api/src/routes/analyses.ts`); `analyses.recommended_view` holds one view |
| Planner | `apps/api/src/pipeline.ts`: `separate` with `params.instrument`, one `notes.<instrument>`, `finalize` with `instruments: [instrument]` |
| Separation | `stage_separation/separate.py`: the instrument's chain, roles `target` / `extra` / `complement`. Guitar, bass, drums and piano head with the six-stem SW; vocals head with a two-stem model (Kim), so a vocals analysis has no other stem. Piano has `solo_check` (an `htdemucs_6s` pre-run) and `fallback_when_silent` (Mega-53 keys) |
| Stem post | `stem_post.py`: alignment lag from the target, one mix-minus (`mix_minus_<target>`), empty extras left out of `stems.json` |
| Notes | `stage_notes/stage.py` reads the instrument's stem whether its role is `target` or `extra`; without a stem it transcribes the mixture (`notes_on_mixture`) |
| Finalize | `apps/node-worker/src/finalize.ts` takes `instruments[]` and writes `summary.per_instrument[]`, `tab.<i>` and `render.<i>`; any missing notes make the analysis `partial` |
| Web | `practice/model/data.ts` picks `notes.<i>` and `tab.<i>` by `song.instrument`; `model/mixer.ts` already plays every isolated stem when the list is the whole run; "Pick another" (`getting-ready.tsx`) starts a new analysis |
| Practice data | `loop_clips`, `practice_sessions` keyed by song; `correction_ops` keyed by artefact; `player_state` one per song |

So stems (s40a), the notes stages, finalize and the mixer (s40b) already handle several instruments. What ties an analysis to one instrument is the planner, the separation target, the song's unique key and the web's part question.

## 2. Terms
- **Part:** one of `guitar`, `bass`, `piano`, `drums`, `vocals`: an instrument with a notes stage (`INSTRUMENTS` in `packages/contracts/src/instruments.ts`). `other` is a stem, not a part.
- **Present part:** a part whose stem `stem_post` did not find empty.
- **Song-level analysis:** a Full analysis with `requested_instrument` null. **Part-level analysis:** one made before this change; it keeps working and is never rewritten.
- **Current part:** `songs.instrument`, the part the practice screen opens on.

## 3. Pipeline
```
full: [url_import →] decode → {beats, tag} → separate → stem_post → {chords, notes.<each part>} → finalize
```
Lite is unchanged (no separation, no notes).

### 3.1 Planner (`apps/api/src/pipeline.ts`)
- A song-level plan adds `notes.<i>` for every instrument whose profile has a notes stage and whose flag, if any, is on. Edges per stage are as today (hard `decode`, soft `stem_post`, plus soft `beats` where the stage reads them).
- `separate` gets `params: { scope: 'song', part: <current part> }` instead of `instrument` (as built: `part` only decides rules that are for the current part, §3.2, and is not in the cache key).
- Every notes job has the analysis' priority: nothing is shown before the whole analysis ends (§6), so no part needs to finish first. The current part's notes stage carries `params.required: true`, each other one `required: false` (§3.4).
- `finalize` gets `instruments:` every planned part (current part first) and `tab.<i>` / `render.<i>` outputs for each fretted one.
- A part-level plan (an explicit `instrument`) stays available to the planner for tests and the examples build; the API no longer asks for it (§5).

### 3.2 `separate` (`stage_separation`, `separation.personal.yaml`)
- New map entry beside `instruments:`:
  ```yaml
  song:
    chain: [bs_roformer_sw, htdemucs_6s]
    rules:
      piano:
        solo_check: {model: htdemucs_6s, threshold_db: -15}   # the pre-run stays, see below
        fallback_when_silent: {model: mega53_keys, threshold_db: -40, min_present_prob: 0.03, current_part_only: true}
  ```
  `htdemucs_ft` is not in the chain: its four stems fold guitar and piano into "other".
- Every output mapped to an instrument is kept with the new role **`part`** (`other` included). There is no target, no complement and no mix-minus.
- **Vocals** come from the chain's own vocals output. Step 28 measured SW 0.2–0.4 dB uSDR above the current Kim head on most clips; the listening decision is still open (s29). A dedicated vocals head as a second run (+136 s on the M4 for a 4-minute song, s07b) is not planned. If the owner's listening rejects SW's vocals, s49 stops and proposes that second run as an option (Stop point).
- **Piano solo check (as built, s49).** The `htdemucs_6s` pre-run stays: it runs before the chain and, when its drums + bass + vocals are below −15 dB of the mixture, the song is piano alone. The chain is then skipped, **the song has one part, piano, and its stem is the mixture itself**, and `notes.piano` transcribes the mixture with the `solo` transcriber as today. `solo_bypass` in `separation.json` names the instrument. The pre-run's own six stems are not kept as parts: on a solo piano recording (SMD, Bach BWV 849) `htdemucs_6s` left 41 % of the energy in "piano", 35 % in "other" and 2.5 % in "guitar", which the first build listed as a guitar part with a tab. The proposal was to read the level from the chain's own outputs instead; s49 measured that on the 48 P2p excerpts on disk (`services/ml/eval/results/song-level/2026-11-29-solo-check.md`): on SW's outputs the highest solo excerpt is at −9.7 dB and the lowest band excerpt at −8.9 dB (0.8 dB apart; −15 dB catches 23 of 24 solos), against −19.5 and −8.3 dB on `htdemucs_6s` (24 of 24, 0 wrong). One rendered solo piano that SW splits into its bass and vocals outputs can't be told from a band, so no threshold on SW decides it. The map still accepts a `solo_check` without `model` (the chain then always runs and the check reads its outputs), which costs nothing extra and misses that kind of solo; the cost of the pre-run is in §8.
- **Fallback when silent** keeps its rule and now names its instrument: after the chain, a piano stem below the threshold while the tagger heard piano is replaced by the fallback model's mapped outputs, and "other" becomes the mixture minus every other kept stem (s40a). **As built (s49) it runs only when piano is the song's current part** (`current_part_only: true`; the planner passes the part as `separate`'s `params.part`), as it ran only for piano learners before. Without that limit it missed the budget: on a whole song without keys (the bass, drums and vocals of MUSDB "Mallory") the tagger scored piano 0.10, above the 0.03 that step 29 set on 30-second windows, so Mega-53 ran for 80 s on the RTX 3060 (the analysis took 154 s against 77 s) and made a rough piano part and a rough "other" that aren't in the song. A song on another part whose keys SW misses therefore has no piano part until it is analysed again while on piano (`analyses.rerun`).
- `plan()`'s effective params (the cache key) hold `scope`, the chain, each model's inference, the rules and `STEM_STORE`. Part-level params are untouched, so old cache entries stay valid for part-level runs. The current part is not in the key; only the fallback's yes/no is, so songs on any part but piano share one key.

### 3.3 `stem_post`
- Alignment lag: from the sum of the kept stems against the mixture (there is no target to take it from).
- One `Stem` per non-empty `part` stem; an empty one is left out of `stems.json` and stays in `presence.json`, as extras are today. No `mix_minus_*` stem for a song-level run.
- Quality: `instruments.<i>.quality` from the map as today; a stem replaced by the fallback is `rough`, and so is the "other" cut from it.
- Cache key: the stems' hashes and roles, and `scope` in place of `target` and `mix_minus`.

### 3.4 `notes.<instrument>`
| Situation | Result |
|---|---|
| Stem present | Transcribe the stem (unchanged) |
| `solo_bypass` applied for this instrument | Transcribe the mixture with the `solo` transcriber (unchanged) |
| Separation succeeded, this stem empty | Stage status `skipped`, error code `part_absent`, no artefact, well under a second |
| Separation failed (`stems_unavailable`), `required: true` | Transcribe the mixture, `fallback` / `notes_on_mixture` (unchanged) |
| Separation failed, `required: false` | `skipped`, `stems_unavailable` |

The mixture fallback runs for the current part only: five mixture transcriptions would be slow (YourMT3+ for piano peaks near 14 GB on the Mac, step 08) and mostly wrong.

As built (s49): the stage decides in `describe`, before any model is looked up, and `run` returns `skipped` with the reason; the worker completes the job, writes the stage run as `skipped` with that `error_code`, records no artefact and sends no `stage.completed` or `stage.failed` (only `progress`). `required` is not part of the notes cache key. With a separation but without `stems.json` (stem_post failed) nothing is known about presence and the raw stem is transcribed, as before.

### 3.5 `finalize`
- `summary.per_instrument` lists every **present** part, the current part first. An absent part is not listed. If the current part is absent it is listed with `recommended_view: chords_only` and reason `notes_unavailable`, so the screen has something to say.
- `partial` when chords are missing, stems are missing, or a present part has no notes. A skipped absent part never makes an analysis partial.
- Writes `analyses.part_views` (§4) and, for old readers, `recommended_view` = the current part's view at that moment.
- Finalize runs once, after every notes stage, and its end is what opens the practice screen (§6).
- As built (s49): finalize gets `params.scope: song` and takes "present" from what it reads: a part is listed when `stems.json` has its isolated stem or its notes exist (the solo instrument, the mixture fallback). `part_views` is written for every analysis finalized from now on, part-level ones included (one key).

### 3.6 Artefact contracts (`packages/contracts/src/analysis`)
| Schema | Change |
|---|---|
| `SeparatedStem.role` | adds `part` |
| `Separation.target` | optional (absent for `scope: song`) |
| `Separation.mix_minus` | adds `none` |
| `Separation.scope` | new, `part` \| `song`, optional (absent = `part`) |
| `Separation.solo_bypass`, `fallback_when_silent` | add optional `instrument` (the rule's instrument; absent = `target`) |
| `Stems`, `Presence`, `Notes`, `Summary` | unchanged |

`target` going from required to optional is the one change that isn't additive; every reader is in this repo (`stem_post`, `stage_notes`, `stage_chords`, the eval scripts). `pnpm contracts:gen` regenerates the JSON Schema and Pydantic models.

## 4. Data model (`packages/db`, next migrations from `0017`)
| Table | Change | Step |
|---|---|---|
| `analyses` | `requested_instrument` nullable (null = song-level); new `part_views jsonb` (`{ "<instrument>": "<recommended_view>" }`, written by finalize, null for older analyses) | s49 |
| `songs` | unique `(user_id, audio_hash, instrument)` → unique `(user_id, audio_hash)`; `instrument` stays not null and means the current part | s50 |
| `practice_sessions` | new nullable `instrument` (the part the session started on; null for sessions before this change, except those the duplicate merge moved, which keep their deleted song's part) | s50 |
| `loop_clips`, `practice_attempts`, `correction_ops`, `artefacts` | unchanged | — |

- **Existing duplicates.** A library may hold the same audio twice under two instruments. The new unique key can't be added while such rows exist. s50 counts them in the local and the production database first and stops for the owner's choice (Stop point): the proposal is to keep, per group, the song opened most recently, move the others' `loop_clips` and `practice_sessions` to it and delete the others (their analyses and artefact rows cascade; bucket objects go through the existing deletion path). Nothing is deleted without the owner's yes.
- **Idempotency key** of a song-level analysis: user, source, type, pipeline version, config profile. No instrument.
- **`pipelineVersion` is bumped** with s49, so re-analysing an older song is free by the existing rule (23 §2: a re-run after a model upgrade never uses an allowance). As built: the version is the deployed commit (`RAILWAY_GIT_COMMIT_SHA`), so the deploy of s49 is the bump; there is no constant to edit.
- **Reuse:** a song-level re-run of a part-level song reuses decode and beats through `reusableStages`, as a Lite → Full upgrade does.
- `usage_ledger.kind = 'extra_instrument'` (14, 23) has no writer any more. The value stays in the check constraint for old rows.

## 5. API (`packages/contracts/src/api`, `apps/api`)
| Procedure | Change | Step |
|---|---|---|
| `analyses.create` | `instrument` optional and ignored for planning scope: every Full analysis is song-level. As built it does not set the song's current part (the web sends `songs.update` first); it only says which part the plan is built around (default: the current part). Lite stays per instrument | s49 |
| `analyses.rerun` | re-runs as song-level whatever the previous run was | s49 |
| `Analysis.requested_instrument` | nullable | s49 |
| `LibraryAnalysis.recommended_view` | `part_views[song.instrument]`, else the stored `recommended_view` | s49 |
| `songs.create`, `songs.importUrl` | `instrument` optional: default the user's `primary_instrument`, else `guitar` | s50 |
| `songs.update { instrument }` | sets the current part; never starts an analysis | s50 (already accepted today) |
| `PlayerState` | new optional `parts: Record<Instrument, { view?, mix? }>`; top-level `view` and `mix` stay as the fallback for older state | s50 |
| `ListSongsInput.instrument` | matches songs where that part is present (`part_views` has the key), or `songs.instrument` for songs without `part_views` | s50 |
| `LibrarySong` | new `parts: Instrument[]` (present parts, from `part_views`; empty for older analyses) | s50 |
| Practice sessions input | optional `instrument` | s50 |
| Analytics | new event `part_switched { from, to, song_ready }` (16 §2) | s50 |
| `SongDetail` | new `finished_analysis: Analysis | null`: the newest analysis that finished (`done` or `partial`) while a newer one, `latest_analysis`, has not (queued, running, failed or cancelled); null otherwise. The song is practised on it meanwhile (§6, older songs) | s51 (as built; the owner's OK of 2026-11-29) |

Upload dedupe (`findByAudioHash`) drops its instrument argument: the same audio is the same song. As built (s50): the upload duplicate check is by the file's bytes (`uploads.file_sha256`) and never used the instrument; `findByAudioHash` lost its argument and has no caller yet. What s50 added is that two imports of one file started together make one song (04, step s50 notes).

## 6. Web (`apps/web`)
Designed in doc 27 before it is built (s51 writes §3.7's part-switcher section first), within docs 26–28: `app/ui` components and tokens only, both themes, stories for every state.

- **Part switcher** on the practice screen: the present parts of the latest analysis, the current one marked by more than colour. Each entry shows its state in words where it isn't plainly ready: "Chords only" when that is its recommended view. No part is ever "getting ready" here: the screen exists only once every part is done. Absent parts are not listed; one quiet line says which weren't found ("No piano or vocals in this song"). A song with one present part shows no switcher.
- **Switching** sets the current part locally at once, then `songs.update` (debounced like the rest of `player_state`). It changes: the notation source (`notes.<i>`, `tab.<i>`), the instrument profile (score kind, levels, capo tools), the mixer's "Your part" channel, and the per-part view and mix. It keeps: the transport position and play state, speed, playback key, the selected loop and every clip. Audio never reloads: all stems are decoded already (s40b).
- **Keyboard and pedal:** one action "Next part" in the keymap and the command palette (every practice action is keyboard operable).
- **Getting ready is a waiting screen, not an early practice screen.** While the latest analysis is `queued` or `running` (importing included), the song's route shows the title, the stages with their progress, the "processing machine offline" notice when it applies, and a way back to the library. It has no transport, no notation, no chords, no mixer and no source audio, and nothing appears stage by stage. The part question, "Pick another" and "What works now" go away, and so does `holdsForNotes`.
- **The practice screen opens when the analysis is terminal:** `done` or `partial` opens it (a partial one with its existing banners); `failed` and `cancelled` show the failure state with "Analyse again", as today. The switch from waiting to practice happens once, on `analysis.done`. If the current part turns out absent, the screen opens on the first present part in mixer order and says so once.
- **Lite analyses** follow the same rule: the chords screen opens when the Lite analysis has finished.
- **Example songs** are analysed already and open at once.
- **Mixer:** `mixChannels` takes the current part; with no stem for it (absent part) every stem is a plain channel and the presets that need a part ("Your part loud", "Minus one") are not offered.
- **Older songs** (part-level latest analysis): the switcher shows the one part and an action "Find the other parts", which calls `analyses.rerun`. The song stays practisable on its old, finished analysis while the new one runs (a status line says the other parts are being found), and moves to the new one when it has finished: a song that already has a finished analysis never goes back to the waiting screen.
- **Add song and onboarding:** Add song no longer asks for an instrument. Onboarding still asks for the learner's instrument (`users.primary_instrument`), which becomes the first current part of every new song.
- **Library:** a song still analysing keeps its "Getting ready" state and progress on its tile; opening it shows the waiting screen. A song that has a finished analysis while a newer one runs is listed with the songs to practise, and its line says the other parts are being found (as built: the step s51 notes). A tile shows the current part and, from `LibrarySong.parts`, how many parts the song has; the instrument filter follows §5.
- **Budget:** the practice route stays under 320 KB gzip (D6); the switcher loads with the status bar, anything heavier on demand.

## 7. Compatibility and rollout
1. **s49** merges first. The web is unchanged and keeps working (still progressive until s51): `notes.<song.instrument>` and `tab.<song.instrument>` exist in a song-level analysis, and `mixChannels` already treats a whole-run stem list as channels. "Pick another" then only changes the current part (the create call returns the same analysis). Old analyses are read as before.
2. **s50** changes song identity and state; the web still shows one part.
3. **s51** adds the switcher, removes the part question and replaces the progressive Getting ready states with the waiting screen.

Worker hosts: a song analysed on one machine can't be finished on the other (`25` §6: decoded audio and raw stems are machine-local). Nothing new here; "Find the other parts" starts a whole analysis on the machine that is on.

## 8. Cost and budgets (proposals to measure in s49)
| Quantity | Known | Budget |
|---|---|---|
| Separation, 4-minute song | SW 181 s warm on the M4 (step 07b); unchanged for guitar, bass, piano, drums. Vocals learners move from Kim (136 s) to SW | — |
| Notes stages added | Guitar ≈ 5 s per 30 s and drums 0.1–0.3 s per 30 s on the RTX 3060 (steps 22, 25); piano (Transkun), bass and vocals (Basic Pitch) not measured on whole songs | A song-level Full analysis takes at most **+30 %** over today's guitar analysis of the same song on either worker (the rule s40a used, D17) |
| Time until the learner can practise | Today the screen opens on beats and chords within seconds of decode and fills in. With §6 it is the whole analysis: on the M4 at least SW's ≈ 3 minutes for a 4-minute song, plus the notes stages | The same +30 % budget; s49 reports the wall time from "add" to `analysis.done` so the owner sees the wait this decision costs |
| Peak memory on the 16 GB Mac | One GPU job at a time (`25` §5); Transkun and ADTOF on torch, Guitab and Basic Pitch on CPU | No stage pair that the slots allow together exceeds the Mac's memory; YourMT3+ never runs beside separation |
| R2 storage | ≈ 34 MB per SW-headed analysis with seven stems (s40a) | Lower: six stems, no mix-minus; notes JSON is small |

Existing songs are not re-analysed automatically. The `separate` and `stem_post` cache keys of a song-level run are new, so the first song-level analysis of any song computes everything after beats.

### 8.1 Measured in s49 (PC: RTX 3060, CUDA, warm models, 2026-11-29)
Three 4-minute songs through the local stack, each as the guitar analysis `dev` plans today and as the song-level analysis (five notes stages, `v1.drums` on). `sections` did not run in this setup (it failed at once in both); on a CUDA worker it adds the same time to both. Full table: step s49 in `docs/progress-log.md`.

| Song | Today (guitar) | Song-level | Change | Stored |
|---|---|---|---|---|
| Band (MUSDB "Mallory", 244 s) | 73.8 s | 88.5 s | +20 % | 30.3 → 25.5 MB (7 → 6 stem files) |
| The same, the song on piano | 73.8 s | 90.8 s | +23 % | 25.5 MB |
| Solo piano (SMD, Bach BWV 849, 239 s) | 63.6 s | 34.7 s | −45 % | 10.6 → 5.1 MB (one stem) |
| No guitar, no piano (bass + drums + vocals of "Mallory") | 76.1 s | 64.6 s | −15 % | 17.6 → 11.2 MB |

| Budget | Result |
|---|---|
| A song-level Full analysis takes at most +30 % over today's guitar analysis, PC | **Met:** +20 % and +23 % on the band song, faster on the other two. Of the +14.7 s, about 12 s is `separate` (the solo pre-run) and the rest the wait for the slowest notes stage |
| The same on the Mac | **Not measured; at risk.** Estimated from logged M4 numbers: the `htdemucs_6s` pre-run is 51 s warm for this song (step 07b) on a guitar analysis of about 170–190 s (step 09's estimate, SW 187 s), so +27–30 % before the notes stages (`notes.piano` about 22 s on MPS, step 18). The owner's choice at the gate: keep the pre-run (solo piano is found on 24 of 24 excerpts), or drop its `model` so the check reads SW's outputs for free (23 of 24) |
| Time until the learner can practise (create → `analysis.done`) | 88.5 s for the band song on the PC; on the Mac estimated at 4 to 4.5 minutes (not measured) |
| Peak memory on the 16 GB Mac | **Not measured.** On the PC during a song-level analysis: GPU memory in use peaked at 4.1 GB (`separate`) and 3.8 GB during the notes stages; the island processes together peaked at 7.9 GB RSS with warm models (the GPU slot's 4.8 GB, the CPU slots' 2.5 and 1.5 GB). New in a song-level run: Transkun (GPU slot) beside Guitab and Basic Pitch (the two CPU slots). YourMT3+ runs only when separation failed and piano is the current part, so never beside separation |
| R2 storage lower | **Met:** 25.5 MB against 30.3 MB for the band song (no mix-minus); fewer still when parts are absent |

The keys fallback (Mega-53) is outside these numbers: it runs only for a song on piano whose SW piano stem is silent, as before (about 10 s per 30 s on the RTX 3060).

## 9. Testing
- **ML (CPU venv, no weights):** `plan`/`roles` for `scope: song` on a six-stem head and on the `htdemucs_6s` fallback; the piano rules on a song-level run; `stem_post` without a target (lag, no mix-minus, empty stems left out, cache key); each notes stage's four situations of §3.4.
- **Regression:** `pnpm eval:regression` passes against the **unchanged** baseline for part-level items; song-level items are added as new rows, never by editing old ones. `models` tests and the full suite are an owner action on the GPU machine.
- **API / DB:** planner graph for a song-level Full (stages, edges, finalize inputs and outputs); idempotency without the instrument; nullable `requested_instrument` through `toAnalysis`, telemetry and the privacy export; `part_views` → library; the duplicate-song migration on a seeded database.
- **Node worker:** `finalize` with absent parts (not partial), a present part without notes (partial), the absent current part.
- **Web:** unit tests for `data.ts` and `mixer.ts` per part; stories for the switcher's states in both themes with axe; stories and an e2e for the waiting screen (no transport, notation or audio request before `analysis.done`; one move to practice after it); an e2e that analyses a fixture song once and switches guitar → bass → back with the position, loop and speed kept.

## Implementation notes (step s49, 2026-11-29)
Where the build decided otherwise than the sections above, they are corrected in place ("as built"). The rest:
- **Planner:** `planAnalysis` takes the song's current part as `part`; an analysis that requests no instrument and is Full is song-level. A part-level plan (an explicit instrument) is byte for byte what `dev` planned before (pinned by hash in `apps/api/src/pipeline.song.test.ts`). The current part is always first in finalize's `instruments`, also when it has no notes stage (`other`, or drums with `v1.drums` off). Lite is always part-level.
- **Contracts:** `SCHEMA_VERSION` 1.10.0 (05, step s49 notes). Besides §3.6: the analytics event `analysis_done.instrument` and the data export's analysis `instrument` are nullable.
- **`skipped` from the ML worker** is new: `StageOutput.status` gains `skipped` (`splitune_ml_core`), the one path every notes stage uses (`stage_notes.stage.skip_description` / `skipped`, drums included).
- **Regression suite:** no rows added. The suite scores models, and a song-level run uses the same models with the same inference settings as part-level runs (SW's vocals rows are already in the baseline); the baseline is untouched.
- **Not built here:** everything marked s50 or s51. Until s51 the unchanged web keeps its progressive screen; with five notes stages its "Getting ready" list is longer.

## Implementation notes (step s50, 2026-11-29)
Where the build decided otherwise than §4 and §5, they are corrected in place ("as built"). The rest:
- **Duplicates (§4):** the merge is the one proposed there, written as SQL in migration `0018` (03, step s50 notes), with one addition: a song that can be practised (`ready` or `partial`) is kept before a failed or unfinished one, whichever was opened last. The local database had two groups; production is the owner's query before the deploy (`docs/progress-log.md`, step s50).
- **`LibrarySong.parts` and the filter** read the latest analysis that has `part_views`, not the latest analysis: a re-run that is still going ("Find the other parts") must not empty the list. `parts` can hold `other` when it is the song's current part (finalize lists the current part always).
- **Examples:** two of the three examples are one recording, so "found again by `(user, audio_hash)`" needed a rule for the second one claimed: its analysis is added to the same song and the song moves to its part (03, step s50 notes). The examples are still part-level analyses; rebuilding them song-level (`pnpm examples:build`) would make them one analysis with both parts.
- **Not built here:** everything marked s51. The web is unchanged but for two test fixtures that needed `parts`; it does not write `player_state.parts`, send `instrument` with a session or send `part_switched` yet.

## Implementation notes (step s51, 2026-11-29)
The screens are specified in `27` §3.7.3 (waiting screen), §3.7.7 (parts), §3.5 and §3.6; the practice model in `12` (step s51 notes). Where the build decided otherwise than §5 and §6:
- **`SongDetail.finished_analysis`** (§5) is the one API addition: without it a reload during "Find the other parts" (or Analyse again) could not tell that the song has a finished analysis, and would show the waiting screen. `repo.songs.open` reads it only when the latest analysis has not finished.
- **Failed and cancelled** keep the practice screen of before s51 (the failure message in the notation's place, the song's own audio playing), as §6 says "as today"; only queued and running analyses show the waiting screen.
- **The waiting screen asks for no artefact at all** (not only no stem, source audio or notes): its detail lines are fixed texts, so the result lines of the old stage list ("84 BPM in 4/4") are gone.
  - *Changed in step 54 (2026-12-13):* the screen reads the beats, chords and presence documents as they appear, to say the tempo, metre and key and to draw where each instrument plays (`27` §3.7.3). It still asks for no stem, source audio or notes.
- **Phones** have the parts in the ⋯ panel: the 48 px bar has no room for a fifth control at 375 px.
- **The top-level `player_state.view` and `mix`** are the fallback for the part a song opens on only; another part without an entry starts on its defaults (a mix saved on guitar is not a bass player's mix).
- **A part with notes but no stem** (the mock workers' fixture, or stems that came out empty after the notes ran) keeps the loaded stems playing on a switch; its mixer then has no "Your part".
- **The library** lists a practisable song that is being analysed again under Ready to practise, with "Finding the other parts. You can keep practising." or "Analysing again. You can keep practising." (`27` §3.5). The web reads `LibrarySong.has_finished_analysis` (added on the owner's OK, 2026-11-30: `packages/contracts/src/api/songs.ts`, `repo.songs.library`, `routes/songs.ts`; additive, no migration), so a Lite song from before part views that is being upgraded to Full is covered too.
- **A part-level Full analysis can no longer be made through the API** (`requestedInstrument`): the e2e for "Find the other parts" seeds one in the database (`e2e/find-parts.spec.ts`).
- **The editor route** waits like the practice route: a song whose analysis has not finished is sent to its practice route, the waiting screen.
- **A switch is prepared** before it is shown, so the notation of the part before stays until the next part's is there (`12`, step s51 notes, with the measurements).
- **Add song's Hand toggle** went with the part rows; handedness is the profile's setting.
- **Not built:** "Look for keys" and "Find the parts" on a Lite song (open questions below); the examples are still part-level analyses with one part each. An example song has no audio of its own to analyse again, so it never offers "Find the other parts" and shows no switcher until the examples are rebuilt song-level (`pnpm examples:build`).

## Implementation notes (step 54, 2026-12-13)
The screens are specified in `27` §3.7.3 (a song arrives) and §3.7.8 (the part picker).
- **The switch from waiting is no longer always to practice** (§6): a song-level song with two or more present parts that has never been practised opens on the part picker first. "Never practised" is an empty `player_state` (the column's default); starting a part writes `instrument` and a first `player_state` through `songs.update`, so no schema or API changed.
- **The picker plays one stem** on "Listen" (`artefacts.url`, the stem's AAC), the only audio request before practice, and only on that press.

## Open questions
- **Vocals head:** is SW's vocals stem good enough by ear, or is a second run worth +136 s on the Mac? Owner's listening (the s29 session already holds SW, Kim and Leap v1 on three clips). Still open after s49, which ships SW's vocals: it is part of the owner's gate.
- **The solo pre-run on the Mac:** keep it (+51 s estimated per song that isn't solo piano) or read the level from SW's outputs (free, misses the solo piano SW splits into bass and vocals)? §8.1.
- **Keys on a song that isn't on piano:** the keys fallback runs only for the current part (§3.2), so a synth- or organ-keys song analysed while on guitar has no piano part. s51 could offer "Look for keys" (a re-run while on piano) on such a song.
- **The wait with the Mac off:** an analysis queued while no worker is on has nothing to show but the waiting screen. "Notify when ready" (s44, deferred) would matter more under this rule.
- **Best clean tempo** on a clip is shared by every part today. Whether it should be per part (a clip a guitarist cleared isn't cleared on bass) waits for use; `practice_sessions.instrument` keeps the data to decide.
- **Lite analyses** have no parts. Whether the switcher should offer "Find the parts" on a Lite song (an upgrade to Full) follows 23's paywall rules and is left to s51's design.
- **Two guitars, backing vocals:** one stem per instrument class. Splitting parts within a class is out of scope (s22 measured a two-guitar chain and did not ship it).

## Sources
- Code read on 2026-11-28 at `2c6a3a1`: the files named in §1.
- `docs/progress-log.md`: Step 07b (full-song separation times), Step 22 and Step 25 (notes timing), Step 24 (solo check), Step 28 and Step 29 (vocals head, keys fallback), Step s40a (all stems, tagger veto, storage), Step s40b (mixer).
- `services/ml/config/separation.personal.yaml`, `notes.personal.yaml` (the measured choices and their reports).
