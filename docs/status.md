# Status

What is built, as of **2026-12-18**. One row per step: its state and what is **still open**. What a step built, measured and verified is in the progress log under the heading in the last column: `docs/progress-log.md` from s49 on, `docs/progress-log-archive/2026-10.md` and `2026-11.md` before that. Update the row when a step finishes.

**Summary:** the MVP (s01–s17) is built and deployed; a few owner checks are open. v1 on `dev`: piano notes, the guitar/bass Notes view, the vocal Melody view, drums (s25), guitar and piano accuracy (s22, s24, steps 26–27), the separation work (s28, s29, s40a). The redesign's s32–s40b and s41a, the black-and-white system (s46), the full redesign "Calm workspace" (s47), the library tiles (s48) and song-level analysis (doc 29: s49–s51) are merged and deployed (see Production), as are the bottleneck fixes (s52), stem streaming (s53) and the CI work (s54–s56). Every instrument is complete since 2026-12-17 (W0–W7 of the "finish every instrument" hand-over): guitar, bass, piano, drums and vocals each open on their own notation with levels and an example song; "Something else" gets stems and chords. The seven commits of that work (`07f8156` … the W6/W7 commit) are on local `dev`, **not pushed**. Not started: s18 (most of it), s20, s30, s41b–s43, s45; s44 is deferred.

## Production (checked 2026-12-07)
Update this section whenever `dev` is pushed or a worker machine is updated (`railway deployment list --service app --json`; `worker_heartbeats` and `schedule_runs` read through the TCP proxy).

| What | State |
|---|---|
| `app` on Railway | `9bd84ef` (s52 + s53 merge), deployed 2026-12-07, migrations applied on start, `/internal/ready` 200 (sleeping when idle) |
| Migrations | 0000–0019 applied (20 rows in `drizzle.__drizzle_migrations`; `jobs.pinned_host` and `jobs.protocol` present); 0018 merged duplicate songs without a backup first |
| Workers | Windows PC (`ml-windows`, `node-windows`) last seen 2026-12-02. Mac (`ml-mac`, `node-mac`) last seen **2026-10-29**: it runs old code and must be updated before it serves again. Heartbeats report version `0.0.0`. Neither has run the s52 code: update both before starting them, since old workers ignore `pinned_host` |
| Backups | Nightly `pg-dump` last ran **2026-10-28** (only the Mac has `PG_DUMP_DIR`), and those dumps are gone. A manual custom-format dump was taken on 2026-12-07 to `~/Splitune-backups/pg_dump/` on the Mac |
| Daily digest | Never ran in production: no `DIGEST_EMAIL_TO`/SMTP on the workers |
| Size | Postgres 11 MB; R2 not re-measured since 2026-10-23 (45 MB) |
| CI | Dependency audit green since s52; lint, typecheck, Vitest and pytest green since s54. CI leaves out `models` pytest tests (no weights there: `uv run --no-sync pytest -m models` on a worker machine) and the WebKit audio-engine browser tests (Linux WebKit decodes through GStreamer: run `test:browser --project=webkit` on the Mac). The workflow is split into parallel jobs (static, wasm, test, stories, visual, app, audit, secrets), so a red job no longer skips the others; the app job (build, budgets, e2e, Lighthouse) has not yet passed in CI. Merges into `dev` run `pnpm check static` first (`.githooks/pre-merge-commit`), the command CI's static job runs; pytest leaves out `models` by default |

## Waiting on the owner
The owner's list across steps; tick items off here. The "Still open" cells below keep what belongs to one step.
- **Release every instrument (2026-12-17), in this order:** (1) on each worker machine `uv run --no-sync python scripts/fetch_models.py rmvpe game kong-bass kong-guitar` from `services/ml` (vocals need the first two; bass notes need `kong-bass` and guitar notes `kong-guitar` since the accuracy pass of 2026-12-17/18), then `git pull` and `pnpm workers restart`; (2) copy the three new example songs to the production bucket **before** the deploy, with production storage variables in the environment: `node --env-file=<production env> apps/api/scripts/examples/sync.ts push D:/datasets/_w5/upload` (30 files, 8.4 MB; never deletes or overwrites); (3) `git push origin dev` (the deploy turns `v1.drums` and `v1.midi_wait_mode` on by default and ships the six-example manifest). Never tried here: a hardware MIDI keyboard, real phones and tablets.
- **Worker machines:** update and restart the Mac workers (`git pull`, `uv sync`, `pnpm workers restart`) or leave them off; set `PG_DUMP_DIR` on the machine that serves production (the PC today) and point it at a disk other than the source; optionally set SMTP + `DIGEST_EMAIL_TO`.
- **Cursor against the audio clock:** prompt 12 asks p95 ≤ one frame (11.67 ms at 0.7×) in desktop Chrome; CI's runner measured 13.38 ms, so on CI `practice.spec.ts` only reports Chromium's number. Run the spec on the Mac for the check.
- **Devices and themes (G4):** s34, s35, s36, s37, s38, s39, s40b, s47, s51; real-device checks for s15a, s16, s17, s21 (iPad, phone, both themes, the pedal).
- **Visual baselines:** regenerated in s52 from the current screens; look through the changed PNGs once.
- **s52 deploy:** pushed to `dev` 2026-12-07, which ships migration `0019`; update both worker machines now (old workers ignore host pinning). Decide whether raw uploads and URL videos should expire (R2's 10 GB), and whether an always-on alert for "every worker down" is worth a paid monitor.
- **Listening by ear:** s07 P1, s28, s29 (Leap v1 vocals head, SW shift averaging), s40a session `s40a-g3-2026-11-20`, s49 (SW vocals).
- **Owner's songs:** s08 P2/P6 re-run, s22, s24; s49's timing and the solo pre-run's cost on the Mac.
- **Decisions:** s44 VAPID keys (deferred); s47's open questions (Home photos, song-row music strip, near-black grounds, one bar a system on phones).

## Steps
| Step | What | State | Still open | Progress-log heading |
|---|---|---|---|---|
| s01–s06 | Scaffold, contracts, database + storage, API + auth, music-core, ML worker + eval harness | Done | — | Step 01 … Step 06 |
| s07 | Open-model separation, stem post, P1 | Partial | P1 listening ratings | Step 07 |
| s08 | Notes, chords, finalize, P2/P6 | Done | P2/P6 re-run on owned songs (in-sample numbers) | Step 08 |
| s09 | Orchestration, SSE progress, URL import | Done | — | Step 09 |
| s09c | Workers on a Windows PC with CUDA | Done | — | Step 09c; Production workers on the Windows PC |
| s10a–s15 | Design system, web shell, audio engine, practice screen, onboarding + PWA, mock billing, lifecycle + analytics | Done | — | Step 10a … Step 15 |
| s15a | UI polish and design QA | Partial | Usability round, real devices | Step 15a |
| s16 | Compatibility, accessibility, hardening (MVP gate) | Partial | Real devices | Step 16 |
| s17 | Deploy (Railway, R2, workers) | Partial | Signed-in device smoke test, real sleep/wake | Step 17 |
| s18 | v1 practice depth: transpose/capo, fingerings, tuning presets, record-and-compare, metronome | Not started | Groundwork only: `suggestCapo`, manual capo input, `alt_fingerings`. The speed trainer shipped in s37; sections are s41a/s41b | — |
| s19 | v1 piano (wait mode, piano level; `v1.midi_wait_mode` on by default since 2026-12-17) | Done | A hardware MIDI keyboard was never tried (none here) | Step 17d; Step 18 (piano notes); Step 18a; W2: piano complete |
| s20 | v1 mic, offline, export, native | Not started | — | — |
| s21 | Guitar/bass Notes view | Done | E2E run; real devices; tuning option in the Worker | Step 18b (Phase 1 design, Phase 2 build) |
| s22 | Guitar accuracy | Done | Owner's own songs (public data only so far); end-to-end check in the app; `chain_sw_becruily` separator (GPU crashed) | Step 22 |
| s23 | Vocal accuracy (RMVPE curve + GAME notes, melody levels, vocals open on the Melody; decided under the owner's hand-over, 2026-12-17) | Done | Workers need the weights: `uv run --no-sync python scripts/fetch_models.py rmvpe game`, then a restart. GAME's weights are CC BY-NC-SA (personal mode only). Rap and spoken lines have no labelled set; the owner's own songs were not used | W3: vocals complete |
| s24 | Piano accuracy | Done | The owner's own songs (public recordings only: seven checked end to end) | Step 24; W2: piano complete |
| s25 | Drums end to end (`notes.drums`; `v1.drums` on by default since 2026-12-17) | Done | Production gets it with the next push of `dev`. DrumSep kit split is s30 | Step 25; W1: drums released |
| s28 | Separation evaluation on real-song conditions | Partial | Listening ratings (owner) | Step 28 |
| s29 | Separation improvements | Partial | Vocals head (Leap v1) and SW shift averaging proposed, pending the owner's listening session; Phase 7 (DrumSep 5- vs 6-stem) left to s30 | Step 29 |
| s30 | Drum-kit pieces: kick/snare/toms/cymbals stems, piece channels, lane focus | Not started | Phase 4 (UI) needs a doc 27 design first | — |
| s31a–s31c | Redesign: Night Rehearsal specs, step prompts, mockup harness | Done | — (superseded by s46/s47) | Step s31a … s31c |
| s32 | Redesign: tokens, fonts, practice perf baseline | Done | — | Step s32 |
| s33 | Redesign: base components | Done | — | Step s33 |
| s34 | Redesign: app shell, ⌘K palette, Library and Add song | Done | G4 (devices, both themes) | Step s34 |
| s35 | Redesign: practice core | Done | G4. Gaps: Stop analysing (no cancel API), Pick another re-runs the whole analysis, chord-name confidence overlay, "Use as default for {part}" | Step s35 |
| s36 | Redesign: home, auth, onboarding, pricing, settings IA, system states | Done | G4. Known: forced-colours song-card tile | Step s36 |
| s37 | Redesign: speed ladder (V1) and the Loop tab | Done | G4. Owner: the production data check, and the flag row if one overrides the default. Gap: phone Tools sheet card (s43) | Step s37 |
| s38 | Redesign: Fix mode | Done | G4 (placement of Replace all and Show original; the synth by ear). Gaps: no "?" tap on notes outside Fix mode; tablets and phones keep the editor sheet until s43 | Step s38 |
| s39 | Redesign: Progress tab and library progress strips (`GET /v1/progress`) | Done | G4. Gaps: guests see only unsent passes; unnamed clips are reused for new loops, so their history can span ranges; no analytics event for the success metric (needs a contracts change) | Step s39 |
| s40a | Keep all separated stems (backend) | Done | Owner: update the Mac worker (`git pull`, `uv sync`, `pnpm workers restart`); listening session `s40a-g3-2026-11-20` by ear | Step s40a (done) |
| s40b | Every stem in the mixer, presets, Rough, Click, "Hear the chords", phone mini-mixer | Done | G4 (the phone Mix button, the Band group fader, Hear the chords by ear). Gap: Rhythm only not tracked (contracts) | Step s40b |
| s41a | Sections backend (allin1 on CUDA workers + part fallback) | Done | Owner: update the workers (`git pull`, `uv sync`, `pnpm workers restart`; on the PC also `uv sync --extra cuda` in `islands/legacy`). Until s41b fixes its banner, a Mac analysis shows "We couldn't analyse this song" for the failed `sections` stage | Step s41a (done) |
| s41b | Section chips, loop a section, rename | Not started | — | — |
| s42 | Beat pulse, vibrate, tap-along sound delay | Not started | — | — |
| s43 | Stand view, phone glance and Tools sheet, pedal wizard | Not started | — | — |
| s44 | Notify when ready (Web Push) | Deferred | Deferred by the owner; VAPID keys are an owner action | — |
| s45 | Hardening and QA (WCAG gates, perf gate, visual matrix, G5) | Not started | — | — |
| s46 | Black-and-white system (tokens, Figtree, base components, shells, every screen, Home art) | Done | Superseded in look by s47. The Home art is the owner's generated set (its prompts and provenance file `docs/home-art.md` was never committed and is lost) | Step s46 |
| s47 | Full UI audit and redesign, "Calm workspace"; docs 12 / 26 / 27 / 28 rewritten | Done | Owner's review: Home no longer uses the gear photos; near-black and off-white grounds replace pure black and white; phones show one bar a system. Two `mobile-chrome` console errors from an aborted view transition. Not done: device and music-stand checks | Step s47 |
| s48 | Library as tiles; `songs.waveform` (migration 0016) | Done | Existing songs get their waveform the next time they are opened in Practice | Step s48 |
| s49 | Every part from one analysis, backend (doc 29; migration `0017`) | Done | Owner: SW's vocals by ear; the solo pre-run's cost on the Mac (not measured); update the workers (`git pull`, `pnpm workers restart`; `uv sync` on the Mac) (deployed with s51) | Step s49 (done) |
| s50 | One song per audio, state per part (doc 29; migration `0018` merges duplicate songs) | Done | The production duplicate query and a backup were not run before the push; the deploy's migration deletes the merged songs (owner's choice) | Step s50 |
| s51, s51b | Part switcher and waiting screen (doc 29); "Find the other parts"; Add song without a part question | Done | Owner: a real band song with the real workers by ear; device checks (iPad, phone, both themes, the pedal). e2e failures also on `dev`: Firefox 200 % text on the library, a 409 on mobile-safari. A stale-render guard in `packages/notation` | Step s51, Step s51b |
| s52 | Bottleneck fixes from the docs audit: CI unblocked, ML jobs pinned to the host that decoded them and a pipeline protocol (migration `0019`), cache key by device, digest without email with backup age, retention prune, superseded-stem sweep, ML cache eviction, worker commit in heartbeats, visual baselines, stale docs | Done, merged into `dev` (2026-12-07) | See "Waiting on the owner" | Step s52 |
| s53 | Stream the stems in chunks (doc 11 §4): 2 s chunks decoded by stream Workers around the playhead, a seek target and the last loop; a `waiting` transport so a missing chunk delays playback but never misplaces it | Done, merged into `dev` (2026-12-07) | `impl/53-stem-streaming`. Six 4-minute stems: engine PCM 276.5 MB → ≈ 25 MB, renderer peak 1.54–1.64 GB → ≈ 0.45 GB (Chromium, development build); playable ≈ 1–2 s later. Route budget 311.3 KB of 320 (unchanged). Lint, typechecks, audio-engine Node (89) and browser suites (Chromium, WebKit; Firefox without the streamed render), web unit tests and the Chromium e2e run (88 + the fixed `fallbacks` spec) pass. Not done: real devices, a 20-minute song, native `dsp_smoke` build | Step s53 |
| s54 | CI tests: PostgreSQL 18 client and static FFmpeg 8.1 on the runner; finalize tests wait for the `analysis_done` event; `stem_post` mix-minus checked before the AAC encode; CI without `models` pytest tests and without the WebKit audio-engine browser tests (owner's choices); the fix-flow story checks a redraw ≤ 300 ms, not 12 §10's 150 ms (owner's choice) | Done, merged into `dev` (2026-12-07) | `models` tests and WebKit audio-engine tests run only by hand on the Mac; 12 §10's 150 ms redraw: see s55 (the story had timed the first draw) | Step s54 |
| s55 | Redraw after a note edit: the fix-flow story times the edit on the drawn tab (it had timed the first draw) and checks 12 §10's 150 ms again; `AlphaTabView` hands alphaTab a new score only after the one it draws, the latest waiting | Done, merged into `dev` (2026-12-08) | In CI the redraw took 152–225 ms in WebKit and 198 ms in Chromium; the story guards at 300 ms in CI in both browsers (owner's choice, s56) and at 12 §10's 150 ms elsewhere | Step s55 |
| s56 | CI flakes after s55: Home's headline and lead no longer fade in (the lead is Lighthouse's LCP element and was timed at the end of its fade, 2.7 s); the import stories wait up to 10 s for the Add a song dialog to finish fading in (the 1 s default stopped the file-selected play under load); mock-checkout baselines retaken after the demo-notice removal | Done, merged into `dev` (2026-12-08) | Chromium story runs that reload mid-run when Vite optimizes a dependency late (seen once in CI, not in the last run; pointing the dependency scan at the stories did not help locally) | Step s56 |

## Ad-hoc work
Work done without a step prompt. Its progress-log headings use their own numbers, which do **not** match the step numbers above.

| Progress-log heading | What it was | Belongs to |
|---|---|---|
| Step 07b | Separation inference settings and time budget | s07 follow-up |
| Step 09b | Storage moved to Cloudflare R2 | s09 follow-up |
| 12b–12d (branches only, no log entry) | Chord-strip overflow, ML worker Ctrl-C, dev dashboard | s12 follow-ups |
| Step 17c | Guitar practice redesign: tab first, one transport | Between s17 and v1 |
| Step 17d | Piano chord chart, keyboard voicings, key spelling | s19 (piano) |
| Step 18 | Piano notes: Transkun stage, hand split, falling-notes roll | s19 (piano) |
| Step 18a | Piano grand staff | s19 (piano) |
| Step 18b | Guitar and bass Notes view | s21 |
| Step 18c | Vocal Melody view | Prerequisite of s23 |
| Accuracy pass (2026-12-17/18) | Bass notes from the FiloBass CRNN (real electric bass 0.63 → 0.80 held out), vocal pitch rule (solo singer COnP 0.587 → 0.607), guitar notes from the guitar-fl CRNN with strings from Guitab (held out 0.867 / 0.503 / 0.749 → 0.888 / 0.600 / 0.811); every other candidate lost; real-bass test set P2b; drum set rebuilt to 42 of 48 items | s22, s23, s25 |
| Benchmarks page (2026-12-18) | A public page `/benchmarks` with every part's held-out accuracy per test set (27 §3.2), a fifth link in the marketing bar and footer, and an audit of the figures behind it (piano's quoted means were over both splits; the page shows the held-out ones). Open: the e2e a11y run, a check on a real phone | Benchmarks page, and an audit of the accuracy figures behind it |
| W0–W7 (2026-12-17) | "Finish every instrument": onboarding offers every part (W0), drums released (W1), piano wait mode and level (W2), vocals from a measured pitch curve (W3), part-level "Something else" (W4), example songs for piano, drums and vocals (W5), a browser test per instrument (W6), close-out (W7) | s19, s23, s24, s25 |
| Fix: … entries | Stage-start deadlock, production sign-in (SMTP) | — |
| Username and password sign-in | Username + password replaces the magic link | Personal mode (25) |
| Step 26 | Piano accuracy follow-up: candidate screen, Transkun pop fine-tune on the solo-piano path | s24 follow-up |
| Step 27 | Guitar accuracy follow-up: P2g with intervals, note ends, bends, half/full-step-down detection | s22 follow-up |
| s57 (2026-12-12) | Second docs audit: finished step prompts and design artefacts removed, progress log split into an archive, `00-shared-context.md` brought to the current design system | — |
| Ultra plan (2026-12-14) | A third plan above Plus: no monthly limit on full or Lite analyses (fair use 1,000), first in the queue, stems kept while on Ultra; migration `0020_ultra_plan`. On `dev`. Open: e2e, WebKit stories, the visual goldens (Pricing moved); production needs migration 0020 | `23` §7 |
| Library redesign (2026-12-13) | The Library rebuilt around the song opened last (27 §3.5). On `dev`. The sidebar replaced by a top bar (27 §1). Open: the e2e run, a check on real devices | s48 follow-up |
| Step 54 (2026-12-13) | A song arrives: the waiting screen rebuilt around the song and its instruments (27 §3.7.3), and the part picker a song opens on the first time (27 §3.7.8). On `dev`. Open: a check on real devices, WebKit and Firefox e2e, a visual row for the queued state | s51 follow-up |
| Home, How it works and Pricing rebuilt as product pages (2026-12-14) | Pricing on the same pattern (27 §3.2): two plan tiles, the comparison on the panel ground with a held head, the questions as a centred list. How it works (27 §3.2), redesigned from scratch the same day: one song in four states, each a claim, two sentences and a wide figure that loops by itself; nothing is driven by the scroll. The landing page as chapters in tiles on Apple's product-page pattern, a black-stage hero with a piano that plays the example riff and can be played, and the 52 px frosted bar (27 §1, §3.1). On `dev`. `pnpm check` and the Chromium stories pass. Open: visual goldens, WebKit stories, e2e, Lighthouse and the bundle budget | Public pages (s47 follow-up) |
