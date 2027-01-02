---
title: Import, onboarding, library and URL import
---

# Import, onboarding, library and URL import

Covers M1 (import a file or record), M13 (first session with a bundled example), M14 (library) and the URL import with local video. Screens and copy: `27` §3.3, §3.5–§3.7.

- **Import = local decode first, upload second,** so a file that is too long or too large is refused before anything is sent. The server checks the file again with ffprobe.
- **A song opens when its analysis has finished** (`29` §6).
- **First run never waits on a job and asks nothing first:** every bundled example has a precomputed analysis. Target: first slowed loop within 5 minutes of landing (p50).
- There is no rights checkbox, and example songs can be any track (`25`).

## 1. First-session onboarding (M13)
**A press on a song** on `/start` opens its practice route with its part isolated and a suggested 2–4 bar phrase already looping at the song's starting speed. That press is the gesture that lets audio start; without one, the learner presses Play. Saving is offered only once stopped after a pass.

**Before an account**
- No account until the learner saves or imports. Progress before sign-up lives in IndexedDB `splitune-guest`; a `splitune.guest` localStorage marker flags it, so every page can check cheaply.
- The first signed-in page claims it idempotently (loop, session, attempt and op ids, song dedupe key), with the chosen part and resume state.
- A visitor's practice route admits a signed-out visitor only for an example. A signed-in learner's example is claimed as their own song first.

**The shelf's instrument** comes from `/start?instrument`, else `primary_instrument`, else guitar (what most learners play). How long the learner has played is asked in Settings only.

**What a press sets** comes from the song's own `level`. The device's default speed is left alone.
- `just_started` starts at 70 % with the tab simplified; `few_songs` and `returning` start at 80 % with the tab as played.
- A bass line is always as played: roots alone would not be the song.
- "Something else" has no songs of its own: it borrows the guitar ones, chords only, and says so.
- An example song has no source audio, only its parts, so nothing may request it.

**The catalogue** is `apps/api/scripts/examples/songs.ts`: three famous songs per instrument (guitar, bass, piano, drums, vocals), easiest first, one per level.
- `pnpm examples:build` imports each song's link and runs the full song-level analysis (`29`), so every part can be practised at once. It writes `assets/examples/{id}/{build}/` and `apps/api/examples.json`.
- `--only <id>` builds some. `--refresh` rewrites titles, levels, loops and covers from the documents already built. File arguments build one example from local audio (the e2e setup).
- Unless the song pins its loop, the build takes the 4 bars (2 when bars exceed 3.2 s) with the most and surest notes, never the first or last bar.
- A song whose featured part opens on chords is not kept.
- `pnpm examples:sync pull|push <folder>` copies exactly the files the manifest names; it never deletes or overwrites. Push built files to a bucket before deploying the manifest that names them (`25` §6).

## 2. Import own file (M1, M2)
- **Inputs:** MP3, AAC/M4A, WAV, AIFF, FLAC, OGG/Opus; MP4/MOV/WebM (audio track only). Web Share Target is not built.
- **Limits:** 20 minutes, 500 MB; URL import uses the same.
- **Client steps:**
  1. Pick the file.
  2. Decode locally (Mediabunny over WebCodecs, `decodeAudioData` fallback up to 200 MB, else no preview until uploaded).
  3. Pre-flight. Too long or too large blocks the import, a recording too. Very quiet (RMS < −35 dBFS), clipping (> 0.1 % of samples at full scale) and mostly silence (> 50 % of 100 ms windows below −50 dBFS) only warn. Speech and live-recording detection (`import.speech`, `import.live`) are not built.
  4. SHA-256 in a Worker, streamed so 500 MB never sits in memory, then a lookup for a byte-identical upload by this user (Open it · Import anyway). A re-encode of the same recording becomes a second song (`03` "Invariants").
  5. Create the song and the upload, send the parts (3 in parallel, backoff retries, fresh URLs for expired signatures, waits for `online`), complete, then start the analysis. Offline at the click, the import starts when the connection returns.
  6. Follow the analysis (`04` "Following an analysis").
- **No part is asked for** (`29` §6). Handedness is a profile setting.
- **Resume after reload:** IndexedDB holds the ids, acknowledged parts with ETags and the File; only missing parts upload.
  - Browsers that refuse a File in IndexedDB (Safari private browsing, Playwright's ephemeral WebKit) keep the record without it, and the practice page asks for the same file again (checked by size and SHA-256).
  - Retry goes on from the step that failed: a failed `complete` or analysis start calls just that again. One upload that can't go on never holds up the others.
  - One tab sends an upload (Web Locks, `24` §3). Other tabs, and other devices while it is under an hour old (`Song.uploading`), say it is being uploaded elsewhere.
  - Parts are kept for 7 days. After that the app says so and asks for the file again; the song stays.
- **Cancel upload** stops the parts, aborts the multipart upload and deletes the song, which has nothing else. When creating the upload failed, the empty song is deleted too.
- **Server:** admission (`14` §2) comes with `POST /v1/analyses`, and the pipeline's `decode` stage runs ffprobe (container, duration, codecs, bomb checks; `17`). So a bad file fails its analysis, not its upload. Nothing sets the upload status `validated`: workers have no grant on `uploads`.

## 3. Record yourself (Design E)
- `getUserMedia` with processing off → MediaRecorder (first supported of WebM/Opus, MP4/AAC, WebM, Ogg/Opus) → the import pipeline with `source_kind: 'recording'`.
- 4-beat count-in at 100 BPM with an optional click, and a review before the take is used.
- A take that was not added is kept while the learner looks at another tab, and closing the dialog asks first, since it can't be redone.

## 4. Waiting for the analysis (`29` §6)
A song shows only its progress until its analysis has finished, then opens once, complete, on its current part (the first present part if that one is absent). Screen: `27` §3.7.3.
- **Stalled:** when no stage has started or finished for 30 minutes (longer than any stage may take), the song says so and offers Analyse again, here and in the library. It doesn't use an analysis.
- **`failed` or `cancelled`** opens Practice with the failure message and Try again (`27` §3.11).
- **A finished song analysed again** stays practisable on its finished analysis and moves to the new one when that has finished (`27` §3.7.7).
- **ETA** (`lib/stage-times.ts`, the one calculation) comes from recent runs, by all users, of every stage not yet finished: its seconds per minute of song times the song's length, else its median. Stages are laid out as the pipeline runs them (`06` §1), so work that overlaps is counted once. Never a fake progress bar.

## 5. Library (M14)
- Splitune never removes a song; only the learner does. The stem sweeper keeps the JSON and loops and offers "Re-create stems".
- **Resume** restores `songs.player_state`. Speed, playback key, position and selected loop are song-wide; `parts` holds the view, mix, tuning and fingering per part. The web still writes top-level `view` and `mix` too.
- From the library the part is asked for first (`27` §3.7.8).
- Search params win over saved state (bookmarkable); with `?loop=` resume waits for the beat grid.
- Practice sessions and attempts arrive as batches from the device outbox with client ids, so retries are idempotent.

## 6. URL import with local video (6a)
1. Add a link. One already in the library is offered as a duplicate file is: Open it · Add anyway.
2. The worker downloads the audio, and the video if asked for (`25` §4), then the normal pipeline runs.
3. Practice plays the video muted (the stems are the sound) from a signed URL (15 minutes), slaved to the audio clock: `playbackRate` follows the engine, it re-seeks on loop wrap and when drift > 80 ms, and the rate is nudged ±2 % for smaller drift. Both come from the same download, so no sync points are needed.
4. A failed download gives a plain message with "upload a file".

There is no YouTube IFrame embed and none is planned: its script needs `https://www.youtube.com` in `script-src`. The contract's `putYoutube`, `deleteYoutube` and `putSyncPoints` are not routed.

## 7. Failure flows
Copy: `27` §5.6.

| Failure | Offer |
|---|---|
| Unsupported or corrupt file | Another format; record yourself |
| Too long or large, found before the upload | Trim tip |
| The song itself can't be analysed (too long or large, unreadable, unsupported link, no beat) | Another file; never Try again, which would end the same way |
| A stem doesn't load | Two more tries, then the song plays without it, names the missing part and offers Try again |
| Low quality (pre-flight, `presence.bleed_suspected`) | Continue with "rough" labels |
| Cap reached | Practise existing songs (always free); upgrade; reset date |
| Offline | Queue the import; practise saved songs |
| Pipeline failure | Retry later; a failed run costs no allowance |

## Open questions
- Whether learners supply a file after pasting a link (QU1): measure drop-off.
- Whether to build Web Share Target: Android supports it; its reliability on iPadOS is unknown.
