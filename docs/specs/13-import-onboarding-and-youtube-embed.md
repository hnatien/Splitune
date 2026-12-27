---
title: Import, onboarding, library and URL import
---

# Import, onboarding, library and URL import

Covers M1 (import a file or record), M13 (first session with a bundled example), M14 (library) and the URL import with local video. In personal mode (`25-personal-mode.md`) there is no rights checkbox, example songs can be any track, and a pasted YouTube link is downloaded, not embedded.

- **Import = local decode first, upload second.** The browser decodes the file for the waveform and pre-flight checks, hashes it, then uploads resumably in the background; the server re-validates with ffprobe.
- **A song opens when its analysis has finished** (`29` §6): until then its route is the waiting screen with the steps and an honest ETA.
- **First run never waits on a job:** instrument and level, then a bundled example with a precomputed analysis. Target: first slowed loop within 5 minutes of landing (p50).

## 1. First-session onboarding (M13)
Flow (`27` §3.3): the press of "Try an example song" opens `/start`, a shelf of three songs the learner knows for what they play; **a press on a song** opens it with its part isolated and a 2–4 bar phrase already looping at the song's starting speed (that press is the gesture that lets audio start; without one, Play), optional "Felt clean / Not yet", "Save your progress?" once stopped after a pass, then import or record. Nothing is asked first: the song says how hard it is, and carries its own loop, speed and tab level.
- No account until the learner saves or imports. Progress before sign-up lives in IndexedDB `splitune-guest` (a `splitune.guest` localStorage marker flags it); `/start/saved` and the app shell (`useClaimOnSignIn`) claim it idempotently (loop, session, attempt and op ids, song dedupe key).
- `/start?instrument`: the shelf comes from the URL, else a signed-in learner's `primary_instrument`, else guitar (what most learners play); older links' `?level=`, `?song=` and `?step=` are ignored. A press opens the example's practice route with `example` and `instrument` in its URL. A visitor's practice route admits a signed-out visitor only for an example (`guest-entry.ts`); a signed-in learner's example is claimed as their own song first. How long the learner has played is asked in Settings only.
- What a press sets (`defaults.ts`), from the song's own `level` (`just_started`, `few_songs`, `returning`, shown as "Good first song", "A step up", "A challenge"): starting speed 70 % for the first and 80 % for the others; the tab simplified for the first and as played for the others (a bass line always as played: roots alone would not be the song); mix "Your part loud". The device's default speed is left alone. "Something else" has no songs of its own: it borrows the guitar ones, chords only, and says so ("Guitar songs, shown as chords you can play on anything.").
- **The catalogue** is `apps/api/scripts/examples/songs.ts`: three famous songs per instrument (guitar, bass, piano, drums, vocals), easiest first, one per level, each with its YouTube link, its part (`ExamplePart`) and, where the suggested loop misses the phrase people know, its bars. `pnpm examples:build` imports each link and runs the full song-level analysis (`29`), so every part can be practised at once with nothing to analyse; it writes `assets/examples/{id}/{build}/` and `apps/api/examples.json`. `--only <id>` builds some, `--refresh` rewrites titles, levels, loops and phrases from the documents already built, and file arguments build one example from local audio (the e2e setup). Without a pinned loop, `scripts/examples/loop.ts` chooses it (4 bars, 2 when bars exceed 3.2 s, the window with the most and surest notes, first and last bar excluded). `phrase` in the manifest is the loop's notes or hits as shares of a picture (`phrase.ts`), so `/start` draws them without another request. A song whose featured part opens on chords is not kept.
- `pnpm examples:sync pull|push <folder>` copies exactly the files the manifest names between a bucket and a folder; it never deletes or overwrites. Push built files to a bucket before deploying the manifest that names them.
- Example songs never request their (non-existent) source audio. A visitor can switch parts; the part and resume state are kept on the device and go along with the claim.
- Events: `onboarding_step_viewed`, `first_isolated_playback`, `first_loop_reduced_speed` (`16`).

## 2. Import own file (M1, M2)
- **Inputs:** MP3, AAC/M4A, WAV, AIFF, FLAC, OGG/Opus; MP4/MOV/WebM (audio track only). File picker, drag-and-drop, Web Share Target (Android), the picker on iPadOS. Limits: 20 minutes, 500 MB (URL import uses the same).
- **Client steps:**
  1. Pick the file.
  2. Decode locally (Mediabunny over WebCodecs, `decodeAudioData` fallback up to 200 MB, else "Preview after upload") for the waveform and checks. Nothing plays before the analysis finishes.
  3. Pre-flight (`preflight.ts`): too long and too large block, a recording too; very quiet (RMS < −35 dBFS), clipping (> 0.1 % of samples at full scale) and mostly silence (> 50 % of 100 ms windows below −50 dBFS) warn. Speech and live-recording detection (`import.speech`, `import.live`) are not built.
  4. SHA-256 in a Worker (`hash-wasm`, streamed so 500 MB never sits in memory); `GET /v1/uploads/lookup` finds a byte-identical upload by this user (notice: Open it · Import anyway). A re-encode of the same recording becomes a second song (`03` "Invariants"). Two simultaneous imports of the same file make one song; "Import anyway" makes a second.
  5. `POST /v1/songs`, `POST /v1/uploads`, then multipart upload to object storage by signed part URLs (3 in parallel, backoff retries, `refreshParts` for expired signatures, waits for `online`), `uploads.complete`, `POST /v1/analyses`. Offline at the click: `import.offline`, and the import starts when the connection returns.
  6. The waiting screen (`27` §3.7.3) follows the analysis (`04` "Following an analysis").
- **No part is asked for** (`29` §6): `instrument` is optional on `POST /v1/songs` and `import-url`; the default is `users.primary_instrument`, else guitar. Handedness is a profile setting.
- **Resume after reload:** IndexedDB holds the ids, acknowledged parts with ETags and the File; only missing parts upload. Browsers that refuse a File in IndexedDB (Safari private browsing, Playwright's ephemeral WebKit) keep the record without it, and the practice page asks for the same file again (checked by size and SHA-256).
  - Retry goes on from the step that failed: parts that arrived are not sent again, and a failed `complete` or analysis start calls just that again. One upload that can't go on never holds up the others.
  - One tab sends an upload (Web Locks, `24` §3); in the others, and on another device while the upload is under an hour old (`Song.uploading`), the song says it is being uploaded elsewhere.
  - Parts are kept for 7 days. After that the app says so and asks for the file again; the song stays.
- **Cancel upload** (the waiting screen) stops the parts, aborts the multipart upload and deletes the song, which has nothing else. Creating the upload failed: the empty song is deleted too.
- **Server:** `uploaded` → ffprobe in a sandboxed worker (container, duration, codecs, bomb checks; `17`) → `validated` → analysis admission (entitlement and allowance; `14`, `23`) → pipeline (`06`).

## 3. Record yourself (Design E)
`getUserMedia` with processing off → MediaRecorder (first supported of WebM/Opus, MP4/AAC, WebM, Ogg/Opus) → the import pipeline with `source_kind: 'recording'`. Level meter from an AnalyserNode, 4-beat count-in at 100 BPM with an optional click, review in `<audio>`, then "Use this recording". A take that was not added is kept while the learner looks at another tab; closing the dialog asks first ("Discard this recording?").

## 4. Waiting for the analysis (`29` §6)
A song shows only its progress until its analysis has finished, then opens complete on its current part (the first present part if that one is absent).

| Moment | UI |
|---|---|
| Upload in progress | Waiting screen, "Uploading 42 %" and Cancel upload; an interrupted upload asks for the file again |
| Queued or running | Overall bar with ETA and the steps; "Processing machine offline…" while queued behind an offline machine |
| Running, and no stage has started or finished for 30 minutes (longer than any stage may take) | "This is taking longer than it should" and Analyse again, here and in the library; it doesn't use an analysis |
| `done` or `partial` | Practice screen opens once, complete |
| `failed` or `cancelled` | Practice screen with the failure message and Try again (`27` §3.11) |
| Finished song analysed again | Stays practisable on its finished analysis and moves to the new one when that has finished (`27` §3.7.7) |

ETA (`lib/stage-times.ts`, the one calculation) comes from recent runs of every stage not yet finished (`GET` system stats, all users): its seconds per minute of song times the song's length, else its median. Stages are laid out as the pipeline runs them (`06` §1), so work that overlaps is counted once. Never a fake progress bar.

## 5. Library (M14)
- Songs with last practised, tempo reached per clip and status (ready, partial, stems expired).
- Splitune never removes a song except by the learner or the stem-expiry sweeper (which keeps JSON and loops; "re-create stems").
- Resume restores `songs.player_state`: speed, playback key, position and selected loop are song-wide; `parts` holds the view and mix per part. From the library the part is asked for first (`27` §3.7.8). Search params win over saved state (bookmarkable); with `?loop=` resume waits for the beat grid. The web still writes top-level `view` and `mix` too.
- Practice sessions and attempts arrive as batches from the device outbox with client ids, so retries are idempotent.

## 6. URL import with local video (6a)
1. Add song, Link tab → `POST /v1/songs/import-url { url, instrument?, download_video }`. A link already in the library is shown as a duplicate file is: Open it · Add anyway.
2. The worker `url_import` stage downloads with `yt-dlp` (Deno + `yt-dlp-ejs`), stores `raw/` audio (plus `video.mp4` ≤ 720p if requested), then the normal pipeline runs. The waiting screen says "Downloading" first.
3. The practice screen plays a `<video muted playsinline>` from a signed URL (15 minutes; `video-url.ts`), slaved to the audio clock (`video-sync.ts`): `playbackRate` follows the engine, re-seek on loop wrap and when drift > 80 ms, rate nudged ±2 % for smaller drift. Notation may overlay the video.
4. Failure (geo-blocked, private, extractor broken, or the site asking for proof that we are not a bot: `url_bot_check`): plain message with "upload a file".

There is no YouTube IFrame embed and none is planned: its script needs `https://www.youtube.com` in `script-src`. The contract's `putYoutube`, `deleteYoutube` and `putSyncPoints` are not routed.

## 7. Failure flows
Copy lives in `27` §5.6. Detection and offers:

| Failure | Detection | Offer |
|---|---|---|
| Unsupported or corrupt file | decode or ffprobe error | Another format; record yourself |
| Too long or large | client limits, before the upload | Trim tip |
| The song itself can't be analysed (too long or large, unreadable, unsupported link, no beat) | the failed stage's code | Another file; never Try again, which would end the same way |
| A stem doesn't load | two more tries, then the song plays without it | The missing part by name, Try again |
| Low quality | pre-flight, `presence.bleed_suspected` | Continue with "rough" labels |
| Cap reached | API 402-style error | Practise existing songs (always free); upgrade; reset date |
| Offline | `navigator.onLine`, fetch failures | Queue the import; practise saved songs |
| Pipeline failure | stage `failed`/`fallback` | Retry later; a failed run costs no allowance |

## Open questions
- Whether learners supply a file after pasting a link (QU1): measure drop-off.
- Whether Web Share Target on iPadOS is reliable enough to matter.
