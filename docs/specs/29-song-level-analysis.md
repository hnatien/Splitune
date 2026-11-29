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
- **Separation has no target.** One six-stem run (BS-Roformer-SW, then `htdemucs_6s`) yields every stem. No mix-minus is written: the mixer already plays each stem (s40b), and "the band" is every stem but the part.
- **A part that isn't in the song is skipped, not guessed.** Each `notes.<instrument>` stage ends as `skipped` when `stem_post` found its stem empty. The tagger doesn't decide: its scores on full mixes are too low (s40a, G3).
- **The practice screen opens only when the whole analysis has finished** (owner's decision, 2026-11-28). Until then the song shows its progress and nothing to play: no early chords, no source audio, no part arriving before the others. This replaces the progressive states of docs 12, 13 and 27.
- **Switching a part is a client action.** The stems are already decoded and the artefacts already listed, so the switch changes which notes, tab and "Your part" channel are shown. Position, speed, loop and clips stay.
- **A song is one row per audio**, with `songs.instrument` meaning "the part open now". Loops and clips belong to the song; the view and the mix are remembered per part.
- **"Every part" means the five parts with a notes stage.** The `other` stem (strings, brass, synths) plays in the mixer and has no notation. Drums stay behind `v1.drums`.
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
- `separate` gets `params: { scope: 'song' }` instead of `instrument`.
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
        solo_check: {threshold_db: -15}          # on the chain's own outputs, see below
        fallback_when_silent: {model: mega53_keys, threshold_db: -40, min_present_prob: 0.03}
  ```
  `htdemucs_ft` is not in the chain: its four stems fold guitar and piano into "other".
- Every output mapped to an instrument is kept with the new role **`part`** (`other` included). There is no target, no complement and no mix-minus.
- **Vocals** come from the chain's own vocals output. Step 28 measured SW 0.2–0.4 dB uSDR above the current Kim head on most clips; the listening decision is still open (s29). A dedicated vocals head as a second run (+136 s on the M4 for a 4-minute song, s07b) is not planned. If the owner's listening rejects SW's vocals, s49 stops and proposes that second run as an option (Stop point).
- **Piano solo check.** Today a fast `htdemucs_6s` pre-run decides and, when it fires, replaces the chain. In a song-level run the chain always runs, so the check reads the chain's own drums + bass + vocals level against the mixture. `solo_bypass` in `separation.json` then means "the song is that instrument alone": `notes.piano` transcribes the mixture with the `solo` transcriber as today, and the stems are kept as separated. The −15 dB threshold was measured on `htdemucs_6s` (24/24 solos, 0/57 band excerpts, step 24): s49 re-measures it on SW's outputs with the P2p items before using it, and keeps the pre-run if SW can't separate the two groups.
- **Fallback when silent** keeps its rule and now names its instrument: after the chain, a piano stem below the threshold while the tagger heard piano is replaced by the fallback model's mapped outputs, and "other" becomes the mixture minus every other kept stem (s40a).
- `plan()`'s effective params (the cache key) hold `scope`, the chain, each model's inference, the rules and `STEM_STORE`. Part-level params are untouched, so old cache entries stay valid for part-level runs.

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

### 3.5 `finalize`
- `summary.per_instrument` lists every **present** part, the current part first. An absent part is not listed. If the current part is absent it is listed with `recommended_view: chords_only` and reason `notes_unavailable`, so the screen has something to say.
- `partial` when chords are missing, stems are missing, or a present part has no notes. A skipped absent part never makes an analysis partial.
- Writes `analyses.part_views` (§4) and, for old readers, `recommended_view` = the current part's view at that moment.
- Finalize runs once, after every notes stage, and its end is what opens the practice screen (§6).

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
| `practice_sessions` | new nullable `instrument` (the part practised; null for sessions before this change) | s50 |
| `loop_clips`, `practice_attempts`, `correction_ops`, `artefacts` | unchanged | — |

- **Existing duplicates.** A library may hold the same audio twice under two instruments. The new unique key can't be added while such rows exist. s50 counts them in the local and the production database first and stops for the owner's choice (Stop point): the proposal is to keep, per group, the song opened most recently, move the others' `loop_clips` and `practice_sessions` to it and delete the others (their analyses and artefact rows cascade; bucket objects go through the existing deletion path). Nothing is deleted without the owner's yes.
- **Idempotency key** of a song-level analysis: user, source, type, pipeline version, config profile. No instrument.
- **`pipelineVersion` is bumped** with s49, so re-analysing an older song is free by the existing rule (23 §2: a re-run after a model upgrade never uses an allowance).
- **Reuse:** a song-level re-run of a part-level song reuses decode and beats through `reusableStages`, as a Lite → Full upgrade does.
- `usage_ledger.kind = 'extra_instrument'` (14, 23) has no writer any more. The value stays in the check constraint for old rows.

## 5. API (`packages/contracts/src/api`, `apps/api`)
| Procedure | Change | Step |
|---|---|---|
| `analyses.create` | `instrument` optional and ignored for planning scope: every Full analysis is song-level. It may still set the song's current part | s49 |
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

Upload dedupe (`findByAudioHash`) drops its instrument argument: the same audio is the same song.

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
- **Library:** a song still analysing keeps its "Getting ready" state and progress on its tile; opening it shows the waiting screen. A tile shows the current part and, from `LibrarySong.parts`, how many parts the song has; the instrument filter follows §5.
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

## 9. Testing
- **ML (CPU venv, no weights):** `plan`/`roles` for `scope: song` on a six-stem head and on the `htdemucs_6s` fallback; the piano rules on a song-level run; `stem_post` without a target (lag, no mix-minus, empty stems left out, cache key); each notes stage's four situations of §3.4.
- **Regression:** `pnpm eval:regression` passes against the **unchanged** baseline for part-level items; song-level items are added as new rows, never by editing old ones. `models` tests and the full suite are an owner action on the GPU machine.
- **API / DB:** planner graph for a song-level Full (stages, edges, finalize inputs and outputs); idempotency without the instrument; nullable `requested_instrument` through `toAnalysis`, telemetry and the privacy export; `part_views` → library; the duplicate-song migration on a seeded database.
- **Node worker:** `finalize` with absent parts (not partial), a present part without notes (partial), the absent current part.
- **Web:** unit tests for `data.ts` and `mixer.ts` per part; stories for the switcher's states in both themes with axe; stories and an e2e for the waiting screen (no transport, notation or audio request before `analysis.done`; one move to practice after it); an e2e that analyses a fixture song once and switches guitar → bass → back with the position, loop and speed kept.

## Open questions
- **Vocals head:** is SW's vocals stem good enough by ear, or is a second run worth +136 s on the Mac? Owner's listening (the s29 session already holds SW, Kim and Leap v1 on three clips).
- **The wait with the Mac off:** an analysis queued while no worker is on has nothing to show but the waiting screen. "Notify when ready" (s44, deferred) would matter more under this rule.
- **Best clean tempo** on a clip is shared by every part today. Whether it should be per part (a clip a guitarist cleared isn't cleared on bass) waits for use; `practice_sessions.instrument` keeps the data to decide.
- **Lite analyses** have no parts. Whether the switcher should offer "Find the parts" on a Lite song (an upgrade to Full) follows 23's paywall rules and is left to s51's design.
- **Two guitars, backing vocals:** one stem per instrument class. Splitting parts within a class is out of scope (s22 measured a two-guitar chain and did not ship it).

## Sources
- Code read on 2026-11-28 at `2c6a3a1`: the files named in §1.
- `docs/progress-log.md`: Step 07b (full-song separation times), Step 22 and Step 25 (notes timing), Step 24 (solo check), Step 28 and Step 29 (vocals head, keys fallback), Step s40a (all stems, tagger veto, storage), Step s40b (mixer).
- `services/ml/config/separation.personal.yaml`, `notes.personal.yaml` (the measured choices and their reports).
