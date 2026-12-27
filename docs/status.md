# Status

What is built and what is **still open**, as of **2026-12-27**. Decisions and pitfalls from each piece of work: `docs/progress-log.md`. Update a row when its step finishes.

**Summary:** the MVP is built and deployed. Guitar, bass, piano, drums and vocals each open on their own notation with levels and three example songs; "Something else" gets stems and chords. One Full analysis gives every part of a song. The black-and-white redesign covers every screen. Everything is on `dev`. Open steps: s18, s20, s41b, s42, s43, s45; s44 is deferred.

## Production
Last checked on **2026-12-07**. `dev` has been pushed several times since (last on 2026-12-22, up to `b2cb0fc`) and a push deploys `app`, but nobody has checked the result here. Update this section whenever `dev` is pushed or a worker machine is updated (`railway deployment list --service app --json`; `worker_heartbeats` and `schedule_runs` read through the TCP proxy).

| What | State when last checked |
|---|---|
| `app` on Railway | `9bd84ef`, `/internal/ready` 200 (sleeps when idle) |
| Migrations | 0000–0019 applied. The later ones, up to `0022`, run on the next deploy's start |
| Workers | Windows PC (`ml-windows`, `node-windows`) last seen 2026-12-02; Mac (`ml-mac`, `node-mac`) last seen 2026-10-29. Neither had run the code since s52: update both before starting them, since old workers ignore `pinned_host` |
| Backups | Nightly `pg-dump` last ran 2026-10-28 (only the Mac has `PG_DUMP_DIR`), and those dumps are gone. One manual dump of 2026-12-07 is in `~/Splitune-backups/pg_dump/` on the Mac |
| Daily digest | Never ran in production: no `DIGEST_EMAIL_TO` or SMTP on the workers |
| Size | Postgres 11 MB; R2 45 MB on 2026-10-23 |

**CI:** parallel jobs (static, wasm, test, stories, visual, app, audit, secrets). It leaves out the `models` pytest tests (run `uv run --no-sync pytest -m models` on a worker machine) and the WebKit audio-engine browser tests (run `test:browser --project=webkit` on the Mac), by the owner's choice. Chromium stories and smoke e2e run on every push, WebKit stories and the full e2e matrix nightly. Merges into `dev` run `pnpm check static` first (`.githooks/pre-merge-commit`).

## Waiting on the owner
- **Analysis flow (2026-12-23), in this order:** (1) update every worker machine (`19` §5 "Update workers"; the graph has a new pipeline protocol, so a worker left behind takes no new jobs), (2) deploy, (3) on the PC run `pnpm workers install` so the workers start at login and after a crash (not tried here: it registers a scheduled task that reads `.env.worker`).
- **Release every instrument:** `dev` is pushed; check that the rest was done. (1) On each worker machine, from `services/ml`: `uv run --no-sync python scripts/fetch_models.py rmvpe game kong-bass kong-guitar`, then `git pull` and `pnpm workers restart`. (2) The example songs in the production bucket, before `dev` is pushed with their manifest (`25` §6): from this PC `pnpm examples:sync pull <folder>`, then `sync.ts push <folder>` with production's storage variables (never deletes or overwrites). Songs analysed before keep their old notes until re-analysed.
- **Worker machines:** update the Mac (`git pull`, `uv sync` in `services/ml`, `pnpm workers restart`) or leave it off; on the PC also `uv sync --extra cuda` in `islands/legacy` for sections; set `PG_DUMP_DIR` on the machine that serves production, on a disk other than the source; optionally SMTP and `DIGEST_EMAIL_TO`.
- **Decide:** whether raw uploads and URL videos expire (R2's 10 GB; Ultra's kept stems count too); whether an always-on alert for "every worker down" is worth a paid monitor; near-black and off-white grounds against pure black and white; the scope of s43 (its prompt lists the questions); s44's VAPID keys when it starts.
- **Review:** two API changes made for the public pages (`apps/api/src/entitlements.ts`: a yearly plan's allowances reset each month; the plans endpoint carries the fair-use bounds); the sign-in page's choices (the hint "Keep it safe: there's no reset", the h1 that is no longer "Sign in").
- **Devices (G4):** every screen on a real phone, an iPad and a music stand, in both themes; a page-turner pedal; a hardware MIDI keyboard (never tried); iPad Safari and the installed PWA; a signed-in smoke test and real sleep/wake in production; a real Google sign-in round trip.
- **By ear:** the P1 separation ratings (s07), s28, s29 (Leap v1 vocals head, SW shift averaging), session `s40a-g3-2026-11-20`, SW's vocals (s49), Hear the chords and the Fix page's sound, a real band song switched between parts while it plays.
- **Your own songs:** P2/P6 (s08), guitar (s22), piano (s24), vocals (s23): every accuracy figure is from public recordings.
- **On the Mac:** the time, memory and solo pre-run cost of a song-level analysis (s49); the cursor against the audio clock (`practice.spec.ts`: p95 ≤ 11.67 ms at 0.7×; CI measured 13.38 ms).

## Steps
| Step | What | State | Still open |
|---|---|---|---|
| s01–s17 | MVP: contracts, database, API and auth, music-core, ML worker and harness, web shell, audio engine, practice screen, onboarding, mock billing, lifecycle, hardening, deploy | Done | Owner checks above |
| s18 | Transpose and capo suggestions, fingerings, tuning presets, record-and-compare | Partial | Done: the tuning picker, 5-string bass, the Easiest / Like the recording switch. Open: transposing, capo suggestions, record-and-compare |
| s19, s21–s25 | Piano, the guitar and bass Notes view, guitar, vocal and piano accuracy, drums | Done | GAME's weights are CC BY-NC-SA (personal mode only). Rap and spoken lines have no labelled set |
| s20 | Mic, tuner, offline, export, lyrics, native | Not started | — |
| s28, s29 | Separation evaluation and improvements | Partial | Listening: the Leap v1 vocals head and SW shift averaging are proposed, not shipped |
| s30 | Drum-kit pieces (kick, snare, toms, cymbals as stems) | **Dropped by the owner, 2026-12-22** | The measured ML work stays unmerged on `impl/30-drum-kit-pieces` |
| s31–s40b, s46–s48 | Redesign: tokens, components, every screen, speed ladder, progress, every stem in the mixer, library | Done | No cancel for a running analysis (no API); "Pick another" re-runs the whole analysis; guests see only unsent passes in Progress; unnamed clips are reused for new loops, so their history can span ranges |
| s41a | Sections backend (allin1 on CUDA workers, part fallback) | Done | New analyses don't run it until s41b, which must add `sections` back to the graph (`06` §4) |
| s41b | Section chips, loop a section, rename | Not started | — |
| s42 | Beat pulse, vibrate, tap-along sound delay | Not started | — |
| s43 | Phone fit rule, pedal wizard, Stand view | Not started | Scope questions for the owner |
| s44 | Notify when ready (Web Push) | Deferred | — |
| s45 | Hardening and QA (WCAG gates, perf gate, visual matrix, G5) | Not started | — |
| s49–s51b | Every part from one analysis, one song per audio, part switcher and waiting screen (doc 29) | Done | — |
| s52–s56 | Pinned jobs and pipeline protocol, stem streaming, CI | Done | A 20-minute song and a native `dsp_smoke` build were never tried |

## Ad-hoc work
Work without a step prompt, all on `dev`; only what is open.

| What | Still open |
|---|---|
| Public pages (Home, How it works, Instruments, Pricing, Benchmarks, Help, legal) | Lighthouse and a real phone; Help's result line moves once in a browser that lacks a feature; Benchmarks has no visual row |
| Sign-in and sign-up | Google and device checks above |
| Example songs (`/start`, 2026-12-27) | Fifteen famous songs built on this PC only: production's bucket needs their files before `dev` is pushed (`25` §6), and the owner's decision on streaming them to signed-out visitors. Not heard on a real phone |
| Ultra plan | Production needs migration 0020 |
| New instruments (2026-12-27) | None added: ukulele, saxophone, brass, strings and flute all missed their pass marks (`docs/audits/new-instruments.md`). Ukulele needs a better chord recognizer and a fresh test set. The better chord settings found on the way are on `dev` and reach a worker when it is updated |
| Analysis flow (2026-12-23) | Beat accuracy on real studio songs has no labelled set; the Mac was not run; two machines at once and a graphics-driver reset were not tried. A re-analysed song does not keep its corrections (decide whether it should). Unused database columns (vendor cost, `workflow_run_id`, `progress`) can be dropped one release later |
| E2E suite (8 specs, `docs/specs/18-testing-strategy.md` §1) | Forced colours has no automated check |
| Practice controls, Loop and Mix dialogs, Fix page (2026-12-21/22) | Floor browsers (Chromium 111, WebKit 16.4, Firefox 128) pass `e2e:floor`; long animation frames on the screen and a slower fader step have no budget yet |
