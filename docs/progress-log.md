# Progress log

Finished work, oldest first: the decisions, pitfalls and open ends that the code and the specs don't show. Append new entries at the end. What is still open for each step: `docs/status.md`.

No check results: they belong in the report to the owner. Older entries were cut to what still matters; the full text, with measurements and check results, up to 2026-12-22: `git show 966c576:docs/progress-log.md`. Before s49: `git show f5d2fdc^:docs/progress-log-archive/2026-10.md` and `…/2026-11.md`.

## 2026-11-29 — s49: every part from one analysis (backend)
Spec: doc 29. Migration `0017`.
- **Solo check:** a pre-run on htdemucs_6s decides whether a song is one instrument alone (24 of 24 solos right on the 48 P2p excerpts). The alternative is one line in `separation.personal.yaml` (a −15 dB threshold on SW's own outputs: 23 of 24, no pre-run cost). A solo song has one part, made of the mixture itself: with the six stems kept as parts, a solo piano got a guitar tab.
- **Keys fallback** runs only when the song is on piano (`current_part_only`). For every song it doubled the time (+101 % on a song without keys) and invented a rough piano part. So a synth or organ song analysed on another part has no piano part until it is analysed again on piano.
- **Cost on the PC:** 20–23 % more than a one-part analysis, peak GPU 4.1 GB. The Mac is unmeasured (estimate +35–40 %).
- `pipelineVersion` is the deployed commit, so a deploy is the version bump.

## 2026-11-29 — s50: one song per audio, state per part
- Migration `0018` merges duplicate songs: a `ready` or `partial` one is kept first, then the one opened last.
- Upload dedupe is by the file's bytes, in one transaction (`uploads.createUnlessDuplicate`). A pending upload counts as a duplicate only for an hour, so an abandoned one doesn't block the file.
- Two examples share one recording: the second one claimed adds its analysis to the same song.

## 2026-11-30 — s51, s51b: part switcher, and Practice opens only on a finished analysis
- The owner chose a menu on the part's name over pills, and `B` for "Next part".
- After a part is picked with a pointer, focus goes to the page's focus sink so Space stays Play; from the keyboard it returns to the control.
- An example never offers "Find the other parts": it has no audio of its own to analyse again.
- A story or test that needs the practice screen must give it a finished or failed analysis: a running one renders the waiting screen.
- `useOps` returns one list until the edits change; a new array per render made alphaTab draw the tab three times.

## 2026-12-07 — s52: bottleneck fixes
- Decode pins an analysis' Python jobs to its host, and workers claim only jobs whose `protocol` they know (migration `0019`). Workers from before this ignore both: never run them beside new ones.
- Torch and legacy island cache keys carry the device and precision; onnx-cpu stages keep theirs.
- Analysis jobs are never pruned: the stage list, the library and URL songs read them.
- **Visual rows:** Storybook reports a story whose play function threw as finished, so `openStory` can shoot a half-played screen. Look at every regenerated image.
- Open: raw uploads and URL videos never expire; no alert fires while every worker is down.

## 2026-12-07 — s53: stream the stems in chunks
- Chunks are 2 s, so a seek or a loop waits for one small chunk per stem. Six 4-minute stems hold ≈ 25 MB of PCM instead of 276 MB; a song is playable ≈ 1–2 s later, since opening reads every stem once for its levels.
- Only `mp4a.40.2` is decoded from the middle: Chromium's Opus lands 48 frames late. Without WebCodecs the memory isn't reduced.
- The planner walks whole frames: a fractional position at a slowed speed once kept it looping forever.

## 2026-12-07 — s54–s56 and CI in parallel jobs
- CI needs `postgresql-client-18`: the runner's older `pg_dump` refuses the compose Postgres 18.
- The `stem_post` mix-minus is tested before the AAC encode: ffmpeg's encoder (used where `afconvert` is missing) alone leaves −13 dB against the −15 dB bound.
- Playwright's Linux WebKit decodes through GStreamer, so the WebKit audio-engine tests mean something only on the Mac.
- Test setups that migrate in parallel take one advisory lock, because roles are cluster-wide.
- `AlphaTabView` hands alphaTab a new score only once the one it draws has finished; handing it over mid-draw threw on the old bounds.
- Home's headline and lead never fade in: the lead is the LCP element, and Chrome times it at the end of its fade (2.7 s).
- Open: the empty Add song dialog once seen in the WebKit `import-file @ phone / light` row has no known cause.

## 2026-12-12 — Claude Code readiness
- `claimScheduledRun` stores `greatest(now(), dueAt)`: with the database clock behind, every caller claimed the same run. A backward step of that clock also makes a just-enqueued job unclaimable for as long, the likely cause of rare `packages/db` test failures.
- `pnpm db:migrate`, `db:roles`, `seed` and `seed:dashboards` stop on a remote `DATABASE_URL` unless `SPLITUNE_ALLOW_REMOTE_DB=1`.
- The migration check's temp copy must be inside the package: on another drive drizzle-kit failed and still exited 0.
- No branch protection on `dev`: it would reject the direct pushes and local merges this repo works by.

## 2026-12-13 — Library, top bar, a song arrives
- The sidebar went because it held two places and repeated the page; an 88 px rail was built, compared and rejected.
- The light behind the lead song blends the still as colour alone: a plain blurred picture took muted text to 3.7:1.
- A view transition stops as soon as an element it animates leaves the page.
- "Never practised" is an empty `player_state`: that is what shows the part picker, once.

## 2026-12-14 — Ultra plan
Decisions in `docs/specs/23-plans-free-and-paid.md` §7. Checkout sells only a plan above the current one, and there is no move down in place. Migration `0020`. Stems of an Ultra account are never swept, so they count toward R2's 10 GB.

## 2026-12-17 — Every instrument finished (W0–W7)
- **Drums:** `v1.drums` is on by default; a `feature_flags` row set to false is the kill switch. The model has 5 classes, so 36–75 % of hits have a guessed piece (`approximate`, drawn dashed). Splitting the kit (s30) was built in part and dropped by the owner on 2026-12-22.
- **Piano wait mode:** a wrong key blocks the stop until it is let go. Web MIDI doesn't exist in Safari or iOS. 100 scripted stops, 0 false; no hardware keyboard was ever tried. The keys to press are not lit on the on-screen keyboard.
- **Vocals:** RMVPE for the pitch curve (the only one that holds in a full mix), GAME small for the notes. The gate is 0.70 on onset alone, because two human annotators agree at 0.81; the owner kept it knowing that it leaves pitch out.
- **Beat tracker:** recordings in free tempo and slow swing get odd bars (1/4, 3/4 and 2/4 in one prelude). The notes are right; the bars aren't.
- **"Something else"** has its own separation head, so a part-level Full analysis of `other` runs.
- **Examples:** `pnpm examples:sync` pulls and pushes exactly what the manifest names. Push the files before deploying the manifest.
- Home's piano is left out of the visual baselines (`e2e/visual/volatile.css`): it plays from the demo clock.
- `apps/web/scripts/real-songs.mjs` puts real files through the app's own Add song dialog.

## 2026-12-17/18 — Accuracy pass
Every number: `services/ml/eval/results/`.
- Shipped: bass from the FiloBass CRNN (`kong-bass`), guitar notes from `guitar-fl` with strings from Guitab (`kong-guitar`), vocals `game_sure`. Everything else lost to what was shipped.
- Figures are note F1, held out, per test set; never quote one number for a part. Piano's older quoted means covered both splits.
- Guitar trade-offs: GuitarSet recall −0.03, two palm-muted excerpts get no notes.
- Not on this PC or not usable: 6 `real-electronic` drum items (a paid album), the GOAT guitar set (on request only).
- `p2g_fl.py report` needs `PYTHONUTF8=1` on a cp1252 console. The 2026-12-18 guitar report has no per-item CSV in the repo, only `D:/datasets/p2g/runs`.

## 2026-12-18/19 — Benchmarks and the public pages
- Every figure on `/benchmarks` lives in `features/marketing/benchmarks-data.ts` beside the report it comes from. Data sets are named, models are not.
- The public pages only add to the tokens shared with the app; the legal words are unchanged.
- Two API changes were made so that the pages are true, for the owner to review: yearly plans reset their allowances monthly (`entitlements.ts`), and the plans endpoint carries the fair-use bounds.

## 2026-12-20 — Sign-in, example flow, e2e suite, Billing
- `auth-client.ts` looks `fetch` up per call only so that a story can answer for the API.
- `/start` primes an AudioContext in the learner's press (`audio-unlock.ts`), so the example's loop can start by itself.
- E2E keeps only what needs the built app in a real browser (spec 18 §1); stories cover the rest. Forced colours has no automated check.
- jest-dom reads opacity 0 as hidden, so a story that checks visibility on the first frame of an entry animation is flaky: use `appears` from `app/ui/story-kit.tsx`.
- Billing has at most one filled control, and none on a healthy or past-due plan. Failed payments and refunds exist only as signed webhook events.

## 2026-12-21 — Practice redesign: what stays true
The panel and Fix mode of this pass were replaced a day later (below).
- The tab starts at `alphaTexFirstBar`, which isn't always the beat grid's first bar (an empty pickup is left out; notes before the first beat add a bar): map times with `scoreTimes(grid, firstBar)`.
- When the busiest bar can't fit a phone's row at the reading floor, the tab runs on one line that scrolls sideways.
- alphaTab 1.8.4 draws a horizontal layout without its top padding while its bounds include it.
- Measure the bundle from a build made alone: one taken during a story run was 32 KB too big.
- Against `perf-baseline.json`: forced layout in playback fell from 604 events to 0; the desktop's worst long frame rose from 75 to 141 ms, and a fader step's p75 from 48 to 96 ms (budget 100).
- `e2e:floor` fails on Chromium 111 (a view-transition name) and WebKit 16.4 (no `Intl.ListFormat`).

## 2026-12-22 — Practice controls, Loop and Mix dialogs, the Fix page
Specs 12 §1.1–§1.2 and §4, 27 §3.7–§3.8.
- Loop and Mix are large dialogs so that every control is in view at 1280 × 800; drawers were tried first.
- Practice ↔ Fix runs no view transition: the router commits Practice's cached match twice, and the second transition cut off the first.
- A request in a store (`fixRequest`, `leaveRequest`) acts only if it was made after the screen mounted; otherwise a remount fires it again.
- Which spots are done is read from the edit history, so Undo and a refused edit need no second record.
- music-core counts a confirmed chord as sure (`mark_correct`), and undoing a change restores the transcribed confidence.
- The notation's follower stops while a spot is being fixed; it used to scroll away from the bar just centred.
- "Report wrong" is gone; old reports still load.
- Not checked here: real phones and tablets, a music stand, pedal hardware, the sound.

## 2026-12-23 — Analysis flow: faster, steadier, and failures that end
From an audit of the whole chain (`06`, `29`, `packages/db/README.md`).
- The graph lost `tag` (it runs inside the piano rescue) and `sections` (nothing shows them until s41b); `stem_post` runs beside the notes. Separation is song-level only; the part-level models moved to `eval/separation.eval.yaml`.
- Light GPU stages have their own slot on CUDA. Notes stages use six threads: more made guitar slower.
- Beats: beat_this alone jumped to half tempo and wrote odd bars; madmom's DBN keeps one tempo. Songs analysed before keep their old grid until analysed again.
- Guitars were "retuned" by a few stray low notes. The three down-tuning passes are gone; the learner picks a tuning.
- Not built, because it was measured first: let-ring marks (0–17 % of notes, scattered) and an automatic 6/8 flag (onsets don't separate 6/8 from a shuffle).
- The chords' bass rule, untested until now, neither helps nor hurts on 24 band songs. Nothing labelled covers sus, dim and slash chords, which still print as plain ones.
- Chord scores are not calibrated, so nothing says "wrong about 1 time in N" for chords.
- The regression suite now covers beats, chords and every instrument. Two traps: a CUDA run beside other heavy work can exhaust system memory and die with a segfault, and `separate` needs `scope: song` in every eval script.
- Drum thresholds were tuned on all 42 clips; the public Benchmarks page now says so.
- One failed re-read of a loaded song replaced the practice screen, and its music, with the error card; a story that failed only in full runs gave it away. `songFailed` (`model/data.ts`) is now the only test for that card.

## 2026-12-27 — New instruments: measured, none added
- Pass marks were committed before measuring, and one retry was allowed with its rules committed before tuning. Ukulele (shapes from the song's chords) failed twice on real guitar playing; saxophone, brass, strings and flute failed on note accuracy, even from a clean recording. All of it is in `docs/audits/new-instruments.md`, with how to resume.
- BTC calls sparse, funky or jazzy comping "no chord". Weighing that class down helps real guitar, but turned 2 of 14 drum loops into chords until songs that are nearly all "no chord" were left alone.
- Tried without gain: overlapping windows, transposed copies, louder input, chroma templates, sharing evidence between repeats.
- P6 and P8 put unrelated drum loops under solo guitar, so the beat grid follows the drums and not the chords. Never tune a downbeat rule on them.
- Songs analysed before keep their old chords until analysed again.
- audio-separator picks the RoFormer loader by file name: a Mega-53 slice must have `bs_roformer` in its name, or it fails with a `num_subbands` KeyError.

## 2026-12-31 — Home redesigned, the other public pages set aside
Specs 26 §4.8, §10, §12.4 and 27 §3.1–§3.2.
- Home was silent-until-asked with three playable pictures; it is now one motion card and still sections. The browser-made sound, its worker and the measured waveforms are gone with them.
- Instruments (written later that day), Benchmarks, Pricing and Help became placeholders. Their old text is in git before this date; `benchmarks-data.ts` keeps every figure, since Home's score ranges come from it.
- The close's ribbon of light follows the look of setu.co's hero, at the owner's request. The shader was written from watching it, not from its source, in plain WebGL: three.js would have cost more than the rest of the page.
- The motion card draws from a tree of plain objects (`home/scene.ts`), so the server prints its first frame and tests read any frame without a browser. Its shadow is stacked rectangles: an SVG filter redrawn every frame dropped frames.
- Plates now differ by theme. A light plate on a dark page glared, and drawing the app in Light there showed the wrong theme.
- The sign-in page had borrowed the public pages' parts; it keeps its own copies (`auth/auth-kit.tsx`) so that it did not change.

## 2026-12-31 — How it works written
Specs 26 §4.8, §10, §12.4 and 27 §3.2.
- The page's pictures and Home's motion card read one invented song (`home/song.ts`), so a waveform, its notes and its tab agree wherever they are drawn.
- Pictures are drawn once per width where scaling would take their words under 11 px; the stories measure it.
- The public pages' theme comes from the stored choice (`splitune.display`), not from `prefers-color-scheme`: a script that only emulates a light system photographs Dark.

## 2026-12-31 — Instruments written
Specs 26 §4.8, §10, §12.4 and 27 §3.2.
- Bass, piano and vocals now have pitches and frets in `home/song.ts`, taken from the notes that were already there, so every picture of a part agrees with its waveform.
- A picture beside its text is narrower at 1024 px than on a tablet, so it needs a drawing of its own there; the 11 px story check caught it.
- The chapters state what the app does today: levels, tunings, hands and views were read from the practice screen's code, scores from `benchmarks-data.ts`.
- The five instruments were flat drawings first; the owner asked for real ones. They are modelled in a Blender script and path traced (`scripts/art/`), about four minutes for all five on an RTX 3060. Blender 5.3 is needed only to render them again, never to build or run the app.
- Home's posters use the same models through nearer cameras (`CLOSE` in the script). A close picture is taller than most posters are, so its subject sits in the upper half, clear of the slip.

## 2026-12-31 — Pricing written
Specs 23 §3, §7, 26 §4.8, §12.4 and 27 §3.2.
- Home and Pricing share the plan cards (`marketing/plan-cards.tsx`), so a price or an allowance can't differ between them.
- The Plus picture shows fifteen records. If `plus_full_per_period` changes, the line that explains the records hides itself (`DRAWN`), and `scripts/art/records.py` has to be rendered again with the new number.
- The comparison is a grid with table roles written on it, since a real table can't put a line's name over its values on a phone.
- "Every practice tool" on Free became "All the main practice tools" on the cards: MIDI wait mode is paid (23 §3).

## 2026-12-31 — Accuracy replaces Benchmarks
Specs 10, 26 §4.8, §12.4 and 27 §3.1–3.2.
- The page, its address, its name and its data file changed together: `/accuracy`, `accuracy-data.ts`. The owner chose no redirect, so `/benchmarks` is a 404.
- The data file called every figure held out, which was wrong for drums: their thresholds were tuned on all 42 clips (08 P2d). The comment and the page now say so.
- The before-and-after table is derived from the sets that have a `before`, so a row that didn't improve can't be left out by hand.
- `EXTRA.piano.staff` is not shown: it measures an older way of splitting the hands.

## 2026-12-31 — Help, the last public page
Specs 26 §4.8, §12.4 and 27 §3.2.
- One page with a search that runs in it, not a help centre: about thirty answers don't need pages of their own, and the browser's own find works on them.
- `placeholder.tsx` is gone, since no page is left to write. The legal pages' section rail is now `rail.tsx`, shared with Help.
- The account menu in the app opens its help links with `/help`.

## 2027-01-01 — Audit of separation and transcription, fixed
Specs 05, 06 §0, §4, 07 §2, §3, §6.1 and 25 §4.
- Two rules did harm and are gone: the bass octave correction (07 §3) and tunings applied unasked (07 §6.1). Both rested on evidence from a model or a stem that was wrong in the same place.
- "Off A440" was handled for guitar only. It is now one function, `stage_separation.pitch`, for every pitched part and the chords. A mixture's estimate is weaker than a stem's but usually lands within 10 cents of it.
- Guitar confidence was high on every song, so nothing was ever marked. Two models agreeing separates right from wrong better than one model's score; checked on amped clips that were not used to fit it (EGDB: 78-79% right, the new score says 81-83%, the old one 87%). Dense, distorted songs now open on chords (4 of 18 here).
- Measured and not built: a solo check for guitar (separation costs a solo recording nothing on 10 of 15 clips), a third worker lane (2 s on a song with piano), a key model with cadences (07 §4).
- Transkun spent more than half its time in a decoding loop that launched thousands of tiny GPU operations; numpy does it faster with the same result.
- The chords now use ChordMini's weights for BTC (`btc_cl`), better on all three labelled sets; the config has the figures. A machine that runs the torch island needs `fetch_models.py btc-cl`, or its chords fail with `weights_missing`. No newer free model was found for guitar notes or for separation.
- Still open: 6/8, two guitars in one stem, vocal harmonies, drum dynamics, richer chords. Each needs a model or labelled songs the project doesn't have.

## 2027-01-01 — Production deploys from `prod`
Specs 02, 19 §1 and 25.
- `prod` started at `c8c62900`, the commit production already ran, so the switch changed no code there.
- The branch was changed with `railway service source connect`, not `railway config apply`: the plan also wanted to set the two `BILLING_PRICE_ULTRA_*` variables. They are still unset in production, where the code's defaults are the same prices.
