---
title: Song-level analysis (every part from one analysis, switch parts without re-analysing)
---

# Song-level analysis

A learner adds a song once, Splitune works out every part it can (guitar, bass, piano, drums, vocals), and the learner switches parts on the practice screen without another analysis. Where this differs from docs 03, 04, 05, 06, 12, 13, 14, 23 and 27 it wins; `25-personal-mode.md` still overrides it.

## TL;DR
- **One analysis per song, not per instrument.** A Full analysis separates once, transcribes every part that has a notes stage and is present in the song, and finalizes all of them. `analyses.requested_instrument` is null. Lite stays per instrument and has no parts.
- **Separation has no target.** One six-stem run (BS-Roformer-SW, then `htdemucs_6s`) yields every stem. No mix-minus is written: the mixer plays each stem and "the band" is every stem but the part.
- **A part that isn't in the song is skipped, not guessed.** `notes.<instrument>` ends `skipped` when `stem_post` found its stem empty. The tagger does not decide: its scores on full mixes are too low.
- **The practice screen opens only when the whole analysis has finished.** Until then the song shows progress and nothing to play: no early chords, no source audio, no part arriving before the others. This replaces the progressive states of docs 12, 13 and 27.
- **Switching a part is a client action.** Stems are decoded and artefacts listed, so the switch changes which notes, tab and "Your part" channel are shown. Position, speed, loop and clips stay.
- **A song is one row per audio**, with `songs.instrument` meaning "the part open now". Loops and clips belong to the song; the view and the mix are remembered per part.
- **"Every part" means the five parts with a notes stage.** The `other` stem plays in the mixer and has no notation. Drums are behind `v1.drums` (on by default).

## 2. Terms
- **Part:** `guitar`, `bass`, `piano`, `drums` or `vocals`: an instrument with a notes stage (`INSTRUMENTS` in `packages/contracts/src/instruments.ts`). `other` is a stem, not a part.
- **Present part:** a part whose stem `stem_post` did not find empty.
- **Song-level analysis:** Full, `requested_instrument` null. **Part-level analysis:** made before this change (or seeded by tests); it keeps working and is never rewritten.
- **Current part:** `songs.instrument`, the part the practice screen opens on.

## 3. Pipeline
```
full: [url_import →] decode → {beats, tag} → separate → stem_post → {chords, notes.<each part>} → finalize
```
Lite is unchanged (no separation, no notes).

### 3.1 Planner (`apps/api/src/pipeline.ts`)
- `planAnalysis` takes the song's current part as `part`; a Full analysis with no requested instrument is song-level. It adds `notes.<i>` for every instrument whose profile has a notes stage and whose flag, if any, is on. Edges per stage: hard `decode`, soft `stem_post`, soft `beats` where the stage reads them.
- `separate` gets `params: { scope: 'song', part: <current part> }`. `part` only decides rules that are for the current part (§3.2) and is not in the cache key.
- Every notes job has the analysis' priority. The current part's notes stage carries `params.required: true`, each other `required: false` (§3.4).
- `finalize` gets `instruments:` every planned part, current part first (also when it has no notes stage: `other`, or drums with `v1.drums` off), and `tab.<i>` / `render.<i>` outputs for each fretted one, with `params.scope: song`.
- A part-level plan (explicit instrument) stays for tests and the examples build; it is byte for byte what `dev` planned before (pinned by hash in `apps/api/src/pipeline.song.test.ts`). The API no longer asks for it (§5). Lite is always part-level.

### 3.2 `separate` (`stage_separation`, `separation.personal.yaml`)
- The `song:` map entry beside `instruments:` holds the chain `[bs_roformer_sw, htdemucs_6s]` and per-instrument `rules` (piano `solo_check`, `fallback_when_silent`). `htdemucs_ft` is not in the chain: its four stems fold guitar and piano into "other".
- Every output mapped to an instrument is kept with role **`part`** (`other` included). No target, no complement, no mix-minus.
- **Vocals** come from the chain's own vocals output (SW measured 0.2-0.4 dB uSDR above the Kim head on most clips).
- **Piano solo check:** the `htdemucs_6s` pre-run runs before the chain; when its drums + bass + vocals are below −15 dB of the mixture the song is piano alone. The chain is skipped, **the song has one part, piano, and its stem is the mixture itself**, and `notes.piano` transcribes the mixture with the `solo` transcriber. `solo_bypass` in `separation.json` names the instrument. The pre-run's own stems are not kept as parts (on a solo piano recording `htdemucs_6s` left 35% of the energy in "other" and 2.5% in "guitar", which listed a guitar part). Reading the level from SW's outputs instead does not separate solos from bands (0.8 dB apart; −15 dB catches 23 of 24 solos against 24 of 24 on `htdemucs_6s`); the map accepts a `solo_check` without `model` (the chain always runs and the check reads its outputs).
- **Fallback when silent** (Mega-53 keys): after the chain, a piano stem below `threshold_db` (−40) while the tagger heard piano (`min_present_prob` 0.03) is replaced by the fallback model's mapped outputs, and "other" becomes the mixture minus every other kept stem. It runs only when piano is the current part (`current_part_only: true`): on a song without keys the tagger scored piano 0.10 on the whole song, so the fallback ran for 80 s and made a rough piano part and a rough "other" that are not in the song. A song on another part whose keys SW misses has no piano part until it is analysed again while on piano (`analyses.rerun`).
- `plan()`'s effective params (the cache key) hold `scope`, the chain, each model's inference, the rules and `STEM_STORE`. The current part is not in the key; only the fallback's yes/no is, so songs on any part but piano share one key. Part-level params are untouched, so old cache entries stay valid.

### 3.3 `stem_post`
- Alignment lag from the sum of the kept stems against the mixture.
- One `Stem` per non-empty `part` stem; an empty one is left out of `stems.json` and stays in `presence.json`. No `mix_minus_*` stem.
- `instruments.<i>.quality` from the map; a stem replaced by the fallback is `rough`, and so is the "other" cut from it.
- Cache key: the stems' hashes and roles, and `scope` in place of `target` and `mix_minus`.

### 3.4 `notes.<instrument>`
| Situation | Result |
|---|---|
| Stem present | Transcribe the stem |
| `solo_bypass` applied for this instrument | Transcribe the mixture with the `solo` transcriber |
| Separation succeeded, this stem empty | `skipped`, error code `part_absent`, no artefact |
| Separation failed (`stems_unavailable`), `required: true` | Transcribe the mixture, `fallback` / `notes_on_mixture` |
| Separation failed, `required: false` | `skipped`, `stems_unavailable` |
| `stems.json` missing (`stem_post` failed) | Nothing is known about presence; transcribe the raw stem |

The mixture fallback runs for the current part only: five mixture transcriptions would be slow (YourMT3+ for piano peaks near 14 GB on the Mac) and mostly wrong.

The stage decides in `describe`, before any model is looked up; `run` returns `skipped` (`StageOutput.status` includes `skipped`, used by every notes stage via `stage_notes.stage.skip_description`). The worker completes the job, writes the stage run as `skipped` with that `error_code`, records no artefact and sends no `stage.completed` or `stage.failed`. `required` is not in the notes cache key.

### 3.5 `finalize`
- `summary.per_instrument` lists every **present** part, current part first. "Present" is read from what finalize sees: a part is listed when `stems.json` has its isolated stem or its notes exist (the solo instrument, the mixture fallback). An absent part is not listed, except the current part: it is listed with `chords_only` and reason `notes_unavailable`.
- `partial` when chords are missing, stems are missing, or a present part has no notes. A skipped absent part never makes it partial.
- Writes `analyses.part_views` (§4) for every analysis finalized, part-level included, and for old readers `recommended_view` = the current part's view at that moment.
- Runs once, after every notes stage; its end opens the practice screen (§6).

### 3.6 Artefact contracts (`packages/contracts/src/analysis`)
`SeparatedStem.role` adds `part`; `Separation.target` is optional (absent for `scope: song`; the one non-additive change); `Separation.mix_minus` adds `none`; `Separation.scope` (`part` | `song`, absent = `part`); `solo_bypass` and `fallback_when_silent` gain optional `instrument` (absent = `target`). `Stems`, `Presence`, `Notes`, `Summary` unchanged. `analysis_done.instrument` (analytics) and the data export's analysis `instrument` are nullable.

## 4. Data model (`packages/db/src/schema`)
- `analyses.requested_instrument` nullable (null = song-level); `analyses.part_views jsonb` (`{ "<instrument>": "<recommended_view>" }`, written by finalize, null for older analyses).
- `songs`: unique `(user_id, audio_hash)`; `instrument` stays not null and means the current part. The same audio is the same song: two imports of one file started together make one song.
- `practice_sessions.instrument` nullable: the part the session started on (null for sessions before this change, except those a duplicate merge moved, which keep their deleted song's part).
- `loop_clips`, `practice_attempts`, `correction_ops`, `artefacts` are keyed as before.
- **Idempotency key** of a song-level analysis: user, source, type, pipeline version, config profile. No instrument. The pipeline version is the deployed commit (`RAILWAY_GIT_COMMIT_SHA`), so a deploy makes re-analysing an older song free by the existing rule (23 §2: a re-run after a model upgrade never uses an allowance).
- **Reuse:** a song-level re-run of a part-level song reuses decode and beats through `reusableStages`, as a Lite → Full upgrade does.
- `usage_ledger.kind = 'extra_instrument'` has no writer; the value stays in the check constraint for old rows.
- Examples: two of the three are one recording, so the second one claimed adds its analysis to the same song and moves it to its part (03). They are still part-level analyses with one part each; `pnpm examples:build` would rebuild them song-level. An example has no audio of its own to analyse again, so it never offers "Find the other parts" and shows no switcher.

## 5. API (`packages/contracts/src/api`, `apps/api`)
| Procedure | Rule |
|---|---|
| `analyses.create` | `instrument` optional; every Full analysis is song-level. It does not set the song's current part (the web sends `songs.update` first); it only says which part the plan is built around (default: the current part). Lite stays per instrument. A part-level Full analysis can no longer be made through the API |
| `analyses.rerun` | Re-runs as song-level whatever the previous run was |
| `Analysis.requested_instrument` | Nullable |
| `LibraryAnalysis.recommended_view` | `part_views[song.instrument]`, else the stored `recommended_view` |
| `songs.create`, `songs.importUrl` | `instrument` optional: default the user's `primary_instrument`, else `guitar` |
| `songs.update { instrument }` | Sets the current part; never starts an analysis |
| `PlayerState` | Optional `parts: Record<Instrument, { view?, mix? }>`; top-level `view` and `mix` are the fallback for the part a song opens on only (another part without an entry starts on its defaults) |
| `ListSongsInput.instrument` | Matches songs where that part is present (`part_views` has the key), or `songs.instrument` for songs without `part_views` |
| `LibrarySong` | `parts: Instrument[]` and `has_finished_analysis`. `parts` and the filter read the latest analysis that has `part_views`, so a re-run still going does not empty the list; `parts` can hold `other` when it is the current part |
| Practice sessions input | Optional `instrument` |
| Analytics | `part_switched { from, to, song_ready }` (16 §2) |
| `SongDetail.finished_analysis` | The newest analysis that finished (`done` or `partial`) while the newer `latest_analysis` has not (queued, running, failed or cancelled); null otherwise. Without it a reload during "Find the other parts" would show the waiting screen |

Upload dedupe is by the file's bytes (`uploads.file_sha256`), not by instrument.

## 6. Web (`apps/web`)
Screens are in `27` §3.5, §3.6, §3.7.3 (waiting screen), §3.7.7 (parts) and §3.7.8 (part picker); the practice model is in `12`. `app/ui` components and tokens only, both themes, stories for every state.

- **Part switcher** on the practice screen: the present parts of the latest analysis, the current one marked by more than colour. An entry says "Chords only" when that is its recommended view. No part is ever "getting ready" here. Absent parts are not listed; one quiet line says which were not found ("No piano or vocals in this song"). One present part shows no switcher. Phones have the parts in the ⋯ panel.
- **Switching** sets the current part locally at once, then `songs.update` (debounced like `player_state`). It changes the notation source (`notes.<i>`, `tab.<i>`), the instrument profile (score kind, levels, capo tools), the mixer's "Your part" channel and the per-part view and mix. It keeps position, play state, speed, playback key, the selected loop and every clip. Audio never reloads. A switch is prepared before it is shown: the previous part's notation stays until the next part's is there. A part with notes but no stem keeps the loaded stems playing; its mixer has no "Your part".
- **Keyboard and pedal:** one action "Next part" in the keymap and the command palette.
- **Getting ready is a waiting screen, not an early practice screen.** While the latest analysis is `queued` or `running` (importing included) the song's route shows the title, the stages with progress, the "processing machine offline" notice when it applies and a way back to the library. No transport, notation, chords, mixer or source audio, and nothing appears stage by stage. It asks for no stem, source audio or notes; it reads the beats, chords and presence documents as they appear to show tempo, metre, key and where each instrument plays (`27` §3.7.3). The editor route waits the same way.
- **The practice screen opens when the analysis is terminal:** `done` or `partial` opens it (partial with its banners); `failed` and `cancelled` keep the failure state with "Analyse again" (the failure message in the notation's place, the song's own audio playing). The move from waiting happens once, on `analysis.done`. If the current part is absent, the screen opens on the first present part in mixer order and says so once. A song-level song with two or more present parts that has never been practised (an empty `player_state`) opens on the part picker first (`27` §3.7.8); starting a part writes `instrument` and a first `player_state` through `songs.update`. The picker plays one stem on "Listen" (`artefacts.url`), the only audio request before practice.
- **Lite analyses** follow the same rule: the chords screen opens when the Lite analysis has finished. **Example songs** are analysed already and open at once.
- **Mixer:** `mixChannels` takes the current part; with no stem for it every stem is a plain channel and the presets that need a part ("Your part loud", "Minus one") are not offered.
- **Older songs** (part-level latest analysis): the switcher shows the one part and an action "Find the other parts" (`analyses.rerun`). The song stays practisable on its old finished analysis while the new one runs and moves to the new one when it finishes: a song that already has a finished analysis never goes back to the waiting screen.
- **Add song** no longer asks for an instrument (no Hand toggle; handedness is a profile setting). Onboarding still asks (`users.primary_instrument`), which becomes the first current part of every new song.
- **Library:** a song still analysing shows "Getting ready" and progress on its tile; opening it shows the waiting screen. A practisable song being analysed again is listed under Ready to practise with "Finding the other parts. You can keep practising." or "Analysing again. You can keep practising." (covers a Lite song being upgraded to Full). A tile shows the current part and how many parts the song has.
- **Budget:** the practice route stays under the budget of `10` §9 (360 KB gzip since 2026-12-21; D6); the switcher loads with the status bar.

Worker hosts: a song analysed on one machine cannot be finished on the other (`25` §6: decoded audio and raw stems are machine-local); "Find the other parts" starts a whole analysis on the machine that is on.

## 9. Testing
- **ML (CPU venv, no weights):** `plan`/`roles` for `scope: song` on a six-stem head and on the `htdemucs_6s` fallback; the piano rules on a song-level run; `stem_post` without a target (lag, no mix-minus, empty stems left out, cache key); each notes stage's situations of §3.4.
- **Regression:** `pnpm eval:regression` passes against the unchanged baseline; a song-level run uses the same models and inference settings as part-level runs, so no rows were added. `models` tests and the full suite are an owner action on the GPU machine.
- **API / DB:** planner graph for a song-level Full (stages, edges, finalize inputs and outputs); idempotency without the instrument; nullable `requested_instrument` through `toAnalysis`, telemetry and the privacy export; `part_views` → library; the duplicate-song merge on a seeded database.
- **Node worker:** `finalize` with absent parts (not partial), a present part without notes (partial), the absent current part.
- **Web:** unit tests for `data.ts` and `mixer.ts` per part; stories for the switcher's states in both themes with axe; stories for the waiting screen (no transport, notation or audio request before `analysis.done`; one move to practice after it) and for the part switch (position, loop and speed kept, no audio fetched again: `Switching`); `practice.spec` waits for a real analysis and checks the part a song reopens on. Find the other parts: the `OlderSong`, `FindingParts` and `PartsFound` stories and the API's `song-level.test.ts` (`docs/research/e2e-audit.md`).

## Open questions
- **Vocals head:** is SW's vocals stem good enough by ear, or is a second run worth +136 s on the Mac? Owner's listening.
- **Solo pre-run on the Mac:** keep it (about +51 s per song that is not solo piano) or drop its `model` so the check reads SW's outputs for free (misses solo piano that SW splits into bass and vocals)?
- **Keys on a song not on piano:** the keys fallback runs only for the current part, so a synth- or organ-keys song analysed while on guitar has no piano part. A "Look for keys" re-run while on piano is not built.
- **Lite songs** have no parts; "Find the parts" (an upgrade to Full) follows 23's paywall rules and is not built.
- **Best clean tempo** on a clip is shared by every part; per part waits for use (`practice_sessions.instrument` keeps the data).
- **Two guitars, backing vocals:** one stem per instrument class; splitting parts within a class is out of scope.
- **"Notify when ready"** (s44, deferred) matters more under this rule: an analysis queued while no worker is on shows only the waiting screen.
