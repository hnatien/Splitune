---
title: Song-level analysis (every part from one analysis, switch parts without re-analysing)
---

# Song-level analysis

A learner adds a song once, Splitune works out every part it can (guitar, bass, piano, drums, vocals), and the learner switches parts on the practice screen without another analysis.

## TL;DR
- **One analysis per song, not per instrument.** Lite stays per instrument and has no parts.
- **Separation has no target.** "The band" is every stem but the part; no mix-minus is written.
- **A part that isn't in the song is skipped, not guessed.** An empty stem decides, not the tagger, whose scores on full mixes are too low.
- **The practice screen opens only when the whole analysis has finished.** No part arrives before the others.
- **Switching a part is a client action.** Position, speed, loop and clips stay.
- **A song is one row per audio.** Loops and clips belong to the song; view, mix, tuning and fingering are kept per part.

## 2. Terms
- **Part:** an instrument with a notes stage (`packages/contracts/src/instruments.ts`): guitar, bass, piano, vocals, and drums behind `v1.drums` (on by default). `other` is a stem, not a part: it plays in the mixer and has no notation.
- **Present part:** a part whose stem `separate` did not find empty.
- **Song-level analysis:** Full, `requested_instrument` null. **Part-level analysis:** one instrument, as older songs have; it keeps working and is never rewritten.
- **Current part:** `songs.instrument`, the part the practice screen opens on.

## 3. Pipeline
```
full: [url_import →] decode → {beats, separate} → {stem_post, chords, notes.<each part>} → finalize
lite: [url_import →] decode → beats → chords (mixture) → finalize
```
Chords and notes read the raw stems, so they run while `stem_post` encodes; chords also wait for beats. Stage internals: `06` §4.

### 3.1 Planner (`apps/api/src/pipeline.ts`)
- Every Full plan is song-level, the examples build's too. It has a notes stage for every part whose flag, if any, is on.
- `separate` is a soft dependency of chords and notes: when it fails they still run.
- The current part's notes stage gets `required: true`, every other `required: false` (§3.4).
- `finalize` gets every planned part, the current part first, also when that one has no notes stage (`other`, or drums with `v1.drums` off).

### 3.2 `separate` (`stage_separation`, `separation.personal.yaml`)
- The chain is `[bs_roformer_sw, htdemucs_6s]`. Do not add `htdemucs_ft`: its four stems fold guitar and piano into "other".
- Every output mapped to an instrument is kept with role **`part`** (`other` included). Vocals are the chain's own output (`08` "Separation evidence").
- **Rules for the current part only:** the map's `rules` run only when their instrument is the current part. Only then is the part in the cache key, so songs on any part but piano share one key.
- **Piano solo check:** `htdemucs_6s` runs first. When its drums + bass + vocals are below −15 dB of the mixture, the song is piano alone: the chain is skipped, and the song has one part, whose stem is the mixture itself (`solo_bypass`).
  - It takes 7 s on a 4-minute song, so songs on other parts skip it.
  - Its own stems are not kept: on a solo piano they would list a guitar part that is not there.
- **Keys fallback** (`fallback_when_silent`): SW outputs no piano for synths and organs. When the piano stem is below −40 dB and the tagger gives keys at least 0.03, `mega53_keys` replaces it.
  - "Other" then becomes the mixture minus every other kept stem, so the mixer does not play the keys twice.
  - If the fallback model fails, the chain's stem stays.
  - It runs only for the current part, because on a song without keys it can take 80 s to make a piano part that is not in the song. So a song on another part whose keys SW misses has no piano part until it is analysed again while on piano.

### 3.3 `stem_post`
An empty stem is left out of `stems.json` and stays in `presence.json`. The rest is in `06` §4.

### 3.4 `notes.<instrument>`
| Situation | Result |
|---|---|
| Stem present | Transcribe the stem |
| `solo_bypass` applied for this instrument | Transcribe the mixture with the `solo` transcriber, `done` |
| Separation succeeded, this stem empty | `skipped`, `part_absent` |
| Separation failed, `required: true` | Transcribe the mixture, `fallback` / `notes_on_mixture` |
| Separation failed, `required: false` | `skipped`, `stems_unavailable` |
| `stem_post` failed | No effect: presence and the raw stems come from `separate` |

- The mixture fallback runs for the current part only: five mixture transcriptions would be slow and mostly wrong.
- The stage decides before any model is looked up. A skipped stage completes its job, which wakes its dependants, but records no artefact and sends no `stage.completed` or `stage.failed`.
- `required` is not in the cache key.

### 3.5 `finalize`
- `summary.per_instrument` lists every present part, the current part first. Finalize counts a part as present when `stems.json` has its stem, or its notes exist or can't be read.
- An absent part is not listed, except the current part: it is listed with `chords_only` and `notes_unavailable`, so the screen has something to say.
- The analysis is `partial` when chords are missing, stems are missing, or a present part has no usable notes. An absent part never makes it partial, and one part's bad file does not affect the others.
- It writes `analyses.part_views` (§4) and, for old readers, `recommended_view` = the current part's view at that moment.

### 3.6 Artefact contracts (`packages/contracts/src/analysis`)
Field meanings of a song-level `Separation`: `05` "Conventions". Consumers of `requested_instrument`, including analytics and the data export, must accept null.

## 4. Data model (`packages/db/src/schema`)
- `analyses.part_views` maps each listed part to its recommended view; null for older analyses.
- `songs` is unique on `(user_id, audio_hash)`: two imports of one file started together make one song.
- `practice_sessions.instrument` is the part the session started on, null for older sessions.
- **Idempotency key** of a song-level analysis: user, source, type, pipeline version, config profile. No instrument. The pipeline version is the deployed commit, so a deploy makes re-analysing an older song free (`23` §2).
- **Reuse:** a Lite → Full upgrade reuses decode and beats. A re-run plans every stage and relies on the stage cache, so only a stage whose code or model changed runs again.
- `usage_ledger.kind = 'extra_instrument'` has no writer; the value stays in the check constraint for old rows.
- Examples are song-level: every part can be practised, by a visitor too (`13` §1). An example has no audio of its own to analyse again, so it never offers "Find the other parts".

## 5. API (`packages/contracts/src/api`, `apps/api`)
| Procedure | Rule |
|---|---|
| `analyses.create` | For Full, `instrument` only says which part the plan is built around (default: the current part). It does not set the current part: the web sends `songs.update` first. A part-level Full analysis can't be made through the API |
| `analyses.rerun` | Re-runs a Full analysis as song-level whatever the previous run was |
| `LibraryAnalysis.recommended_view` | `part_views[song.instrument]`, else the stored `recommended_view` |
| `songs.create`, `songs.importUrl` | `instrument` is optional: default the user's `primary_instrument`, else `guitar` |
| `songs.update { instrument }` | Sets the current part; never starts an analysis |
| `PlayerState.parts` | Per part: `view`, `mix`, `tuning_midi`, `fingering`. Top-level `view` and `mix` are the fallback for the part a song opens on only; another part without an entry starts on its defaults |
| `ListSongsInput.instrument`, `LibrarySong.parts` | Read the latest analysis that has `part_views`, so a re-run still going does not empty the list. Songs without `part_views` match on `songs.instrument`. `parts` can hold `other` when it is the current part |
| `SongDetail.finished_analysis` | The newest `done` or `partial` analysis while the newer `latest_analysis` is queued, running, failed or cancelled; null otherwise. Without it a reload during "Find the other parts" would show the waiting screen |

Upload dedupe is by the file's bytes (`uploads.file_sha256`), not by instrument.

## 6. Web (`apps/web`)
Layouts and copy are in `27` (§3.7.3 waiting, §3.7.7 switcher, §3.7.8 part picker); the practice model is in `12`. The rules:

- **Waiting:** while a song's only analysis is queued or running, its route and the editor's show the waiting screen: no transport, notation, mixer or source audio, and no request for a stem, the source audio or notes. It reads only the beats, chords and presence documents.
- **Opening** happens once, when the analysis is terminal. `done` and `partial` open practice. `failed` and `cancelled` show the failure message in the notation's place with "Analyse again", and the song's own audio plays. Lite follows the same rule.
- If the current part is absent, the screen opens on the first present part in mixer order and says so once.
- **Part picker:** a song with two or more present parts that was opened from the library, or has an empty `player_state`, opens on the picker first. Its "Listen" is the only audio request before practice.
- **Part switcher:** lists the present parts, the current one marked by more than colour. Absent parts are named in one quiet line. One present part shows no switcher.
- **Switching** keeps position, play state, speed, the selected loop and every clip, and never reloads audio. It changes the notation, the instrument's tools, the mixer's "Your part" and the per-part state (§5). The previous part's notation stays until the next part's is ready.
- **Mixer:** with no stem for the current part every stem is a plain channel, and the presets that need a part are not offered.
- **A song with a finished analysis never goes back to the waiting screen:** it stays practisable on the old one while a new one runs, then moves to the new one.
- **Older songs** (part-level): the switcher shows the one part and "Find the other parts", which re-runs the whole analysis on the machine that is on, because decoded audio and raw stems are machine-local.
- **Add song** does not ask for an instrument. Onboarding does (`users.primary_instrument`), and that becomes the first current part of every new song.

## 9. Testing
These cases must stay covered:
- **ML (no weights):** the plan on the fallback model, piano rules only for a song on piano, every situation of §3.4.
- **API / DB:** idempotency without the instrument, null `requested_instrument` in telemetry and the privacy export, the duplicate-song merge.
- **Finalize:** an absent part (not partial), a present part without notes (partial), the absent current part.
- **Web:** nothing playable or requested before the analysis has ended; a part switch keeps position, loop and speed and fetches no audio; the part a song reopens on.

## Open questions
- **Vocals head:** is SW's vocals stem good enough by ear, or is a second run worth +136 s on the Mac? Owner's listening.
- **Solo check on the Mac:** keep it (about +51 s for a song on piano that is not solo piano), or read SW's outputs for free and miss solo piano that SW splits into bass and vocals (23 of 24 caught, but only 0.8 dB between solos and bands)?
- **Keys on a song not on piano:** a "Look for keys" re-run while on piano is not built (§3.2).
- **Lite songs** have no parts; "Find the parts" (an upgrade to Full) follows `23`'s paywall rules and is not built.
- **Best clean tempo** on a clip is shared by every part; per part waits for use (`practice_sessions.instrument` keeps the data).
- **Two guitars, backing vocals:** one stem per instrument class; splitting parts within a class is out of scope.
- **"Notify when ready"** (s44, deferred) matters more under this rule: an analysis queued while no worker is on shows only the waiting screen.
