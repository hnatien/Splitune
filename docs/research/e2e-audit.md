---
title: E2E audit (2026-12-20)
---

# E2E audit (2026-12-20)

The Playwright suite in `apps/web/e2e` cut to the tests that only a real browser on the built app can run. Where a cheaper layer (a unit or integration test, a story, a visual baseline) catches the same failure, the coverage moved there. Tests that nothing needed were deleted. Specs `18` §1/§5 and `24` §3/§6 describe the result; this doc records the evidence and the reasons, so the decisions can be reviewed.

## 1. Baseline

One Chromium run of the whole suite on `dev` at `c154035`, before any change (built app, compose stack, mock workers; `UV_NO_SYNC=1 pnpm exec playwright test --project chromium`). **845 s wall, 98 tests: 90 passed, 6 skipped, 2 failed.**

- `settings.spec`: it asserted the old nav order (Display first). The order changed to Account, Plan, Usage… on purpose, so the copy assertion was stale. The spec is now deleted (§3).
- `account.spec`: React error #418 (hydration) on `/auth/sign-in?next=…`. This was **a real bug**, fixed in `features/auth/auth-more.tsx`. The `_auth` route prefetches the plans without waiting for them, so the server rendered no plans band and the client rendered one. The band now waits for hydration (`useHydrated`). `journey.spec`'s console test now collects errors from before sign-in and fails on that build (seen: "Minified React error #418"), so the regression is guarded by smoke.
- Before the run, `helpers.signIn` and `onboarding.spec` were fixed. Both used locators that matched two elements after the auth rebuild ("Create an account" in the main area and in the footer; "Password" as both the input and the Show password button). Without that fix, every signed-in spec failed in `beforeAll`.

Seconds per file in that run: perf-practice 471.4, a11y 90.2, fallbacks 42.5, practice 37.7, billing 24.0, onboarding 20.4, settings 16.0, fix 14.7, journey 13.9, perf 13.9, speed-ladder 13.8, instruments 7.6, find-parts 6.3, waiting 5.4, account 3.0, parts 3.0, practice-keys 3.0, pwa 2.7, progress 2.5, mixer 0.4, security 0.2, floor 0 (opt-in).

Size before: 22 spec files, 78 `test(` declarations, 98 tests per project (the axe matrix and parametrised cases expand), 7 projects (chromium, firefox, webkit, mobile-chrome, mobile-safari, tablet-safari, tablet-chrome): **686 test instances** in the nightly matrix. `e2e/` held about 4,560 lines.

## 2. Inventory

Runtimes come from the baseline run (Chromium, seconds). "Needs the built app?" asks whether a regression could only appear with real SSR and hydration, the real server and headers, the real workers and queue, a service worker, the real audio engine in a real browser, or real focus order across routes.

| file | test | regression it catches | needs the built app? (why) | covered elsewhere? | s | verdict |
|---|---|---|---|---|---|---|
| a11y | axe in every appearance › core pages × 7 modes (Light, Dark, Stage, each with more contrast, forced colours) | a serious axe finding on Home, library, settings… in one appearance | no: axe on rendered components | every story runs axe (`.storybook/preview.tsx`, `test: 'error'`) in Chromium and WebKit. Every page has Dark and Light stories; Stage and more contrast have stories for practice, fix, mix and settings | 6.8 × 7 | delete (forced colours: (b), §5) |
| a11y | every core page reflows at 320 px | sideways scroll at 320 px | no | `Phone320` (parts), stories at 320–390 px with `expectNoHorizontalScroll`-style checks, phone visual baselines | 1.8 | delete ((b) for the pages without a 320 px story, §5) |
| a11y | practice × 7 modes | axe on the practice screen while playing | no | practice stories in Dark, Light, Stage and more contrast with axe; `practice.spec` "the practice screen is accessible" on the real screen | 2.3 × 7 | delete |
| a11y | keyboard and pedal only › onboarding to a loop… without a pointer | focus order across routes, a pedal key that stops working on the real screen | **yes**: real focus order across Home → /start → practice | no | 19.9 | keep |
| a11y | reduced motion › nothing animates… | an animation that ignores reduced motion | no: CSS in a real browser engine, which stories have | `ReducedMotionPlaying` (practice.stories, new; proven to fail when the selector breaks) | 1.8 | move to story |
| a11y | 200 % text › library and practice keep their content and controls | controls pushed off screen or sideways scroll at double text size | **yes**: the whole route shell at 200 % rem | no | 2.8 | keep |
| account | a learner deletes their account and everything in it goes | deletion leaving data behind | partly: the privacy job runs in the node worker | `apps/api/test/privacy.test.ts:189-216` (the deletion and its job), `PrivacyDeleteConfirm` (settings.stories), `AccountWasDeleted` (system.stories) | 3.0 | delete (UI wiring of the confirm: (b)) |
| billing | pricing shows Free, Plus and Ultra without card fields | card fields or a dark pattern on pricing | no | pricing and `Upgrade*` stories (billing.stories) with their no-card-field checks | 0.9 | delete |
| billing | Welcome analysis, then Full is locked | entitlements | no | `apps/api/test/billing.test.ts` (Welcome), import stories | 5.7 | delete |
| billing | Lite allowance runs out with its limit and reset date | entitlements | no | `apps/api/test/billing.test.ts` (Lite 5) | 10.3 | delete |
| billing | a declined payment changes nothing; a successful one upgrades | mock checkout | no | `apps/api/test/billing.test.ts` (decline → success) | 1.3 | delete (mock checkout UI: (b)) |
| billing | Plus allows Full and queues it first | queue priority | no | `apps/api/test/billing.test.ts` (priority 50) | 3.3 | delete |
| billing | portal shows the plan; Settings cancels in one tap | cancel | no | `apps/api/test/billing.test.ts` (cancel), plan stories | 0.7 | delete |
| billing | Plus lasts to the period end, then Free | renewals with the dev clock | no | `apps/api/test/billing.test.ts` (period end, dev clock) | 1.8 | delete |
| billing | no console errors | errors on billing pages | yes | journey's console test covers SSR and hydration; billing pages' stories render without errors | 0.0 | delete ((b): billing is mocked in personal mode, spec 25) |
| fallbacks | primary paths: WebCodecs in a Worker, the loop plays | the real decode path broken in an engine | **yes**: real codecs, Worker, AudioWorklet | no | 19.1 | keep (desktop engines) |
| fallbacks | no optional capability: decodeAudioData, the loop plays | a fallback that no longer works | **yes** | no | 19.0 | keep |
| fallbacks | import: AAC previews through decodeAudioData | import preview fallback | **yes** | no | 1.2 | keep |
| fallbacks | import: no decoder → "Preview after upload" | import with no decoder | **yes** | no | 1.4 | keep |
| fallbacks | import: no MediaRecorder → Record tab says so | recorder fallback | **yes** (capability removed before the app loads) | no | 1.0 | keep |
| fallbacks | without AudioWorklet / SIMD → /unsupported, library still opens (×2) | the hard-requirement gate | **yes** | no | 0.4 × 2 | keep |
| find-parts | an older song finds its other parts and stays practisable | find-parts flow | partly | `OlderSong`, `FindingParts`, `PartsFound` (parts.stories), `apps/api/test/song-level.test.ts:135` | 5.3 | delete (the click → POST wiring: (b)) |
| find-parts | the library keeps it as the song to pick up | library state while parts are found | no | `AnalysedAgain` (library.stories) | 1.0 | delete |
| fix | J enters Fix on the unsure spot; "It's right" survives a reload | Fix mode by key, persisted acceptance | partly | `EnterByKey`, `AcceptByKey` (fix.stories), `model/corrections.test.ts:65-78`; edits persisting across a reload stays in `practice.spec` | 2.6 | delete ("Marked as correct" history label: (b)) |
| fix | an edit made offline waits and is sent when back online | offline queue | no | `OfflineQueued` (fix.stories), `model/corrections.test.ts` | 12.0 | delete |
| fix | Done hands the practice screen back | Fix exit | no | `Done` (fix.stories) | 0.1 | delete |
| floor | floor: chromium / webkit / firefox (opt-in) | the oldest supported engines | **yes** (old engines in Docker) | no | skipped | keep (opt-in, unchanged) |
| instruments | each part opens on its own notation and views | the wrong notation per instrument | no | instrument stories (`Piano*`, `Chords*`, drums and vocals in practice.stories), `model/screen.test.ts:28-45` | 3.6 | delete |
| instruments | the level changes what each part writes out | level filtering | no | music-core melody-level, drums, harmony and level tests | 1.8 | delete (exact vocal note counts in the UI: (b)) |
| instruments | a part with nothing to write out opens on chords | chords-only fallback | no | `ChordsOnlyFallback` (practice.stories) | 2.2 | delete (guitar chords-only in the UI: (b)) |
| journey | landing page is accessible and leads to the example | Home broken | no | home stories (axe, the example link), visual baselines; onboarding.spec opens the example from Home | 2.1 | delete |
| journey | the empty library is accessible | empty library | no | `Empty` (library.stories) with axe | 1.2 | delete |
| journey | a short file uploads, analyses and shows as ready | upload → presign → queue → workers → ready | **yes**: real bucket, queue and workers | no | 3.0 | keep, **smoke** |
| journey | a link import shows its download and analysis progress | progress of a link import | no: a state of the waiting screen | `WaitingDownloading` (parts.stories, new; proven to fail when the detail line breaks) | 2.0 | move to story |
| journey | an upload interrupted by a reload resumes | resumable upload | **yes**: real multipart upload and reload | no | 4.4 | keep (nightly) |
| journey | delete removes the song | delete song | **yes**: API and library refetch | no | 1.2 | keep, **smoke** |
| journey | no console errors, CORS included | hydration, CORS, runtime errors | **yes** | no | 0.0 | keep, **smoke** (now collects from before sign-in: hydration) |
| mixer | every stem has a row, your part first; solo | mixer rows and solo | no | `SixStems`, `Soloed` (mix.stories), `model/mixer.test.ts:194` | 0.1 | delete |
| mixer | faders set by a click on the track and by the stepper, without a drag | gain without a drag (WCAG 2.5.7) | no | `GainWithoutDrag` (ui/mixer.stories, new; proven to fail with a step of 2 and with a wrong range) | 0.2 | move to story |
| mixer | presets, Reset mix and the M key | presets, reset, M | no | `Presets` (ui/mixer.stories), `Muted` (mix.stories: M and Reset mix), keymap tests | 0.1 | delete |
| onboarding | a fresh visitor reaches a slowed loop without signing in | the first-run flow | **yes**: example manifest, audio unlock, the real engine | no | 18.1 | keep (nightly) |
| onboarding | signing up from "Save your progress?" keeps the loop and the pass | claim of visitor progress | **yes**: auth plus claim | no | 2.3 | keep (nightly) |
| parts | guitar → bass → guitar while playing keeps loop, speed and audio | the part switch | no | `Switching` (parts.stories: loop, speed, playback, no refetch) | 0.6 | delete |
| parts | opening ⋯ on a phone does not move the page sideways | sideways scroll | no | `Phone320` (parts.stories) | skipped | delete |
| parts | a stem is never fetched again by a switch | refetching | no | `Switching` (records `requests`) | 0.3 | delete |
| parts | the song opens next time on the part it was left on | the part persisted | **yes**: resume PATCH and reload | no | 2.1 | keep, merged into practice.spec |
| perf-practice | practice perf record × 6 (desktop, tablet × 3) | numbers for the s32 / s45 comparison, no assertion | yes, but it is a recording, not a test | no | 471.4 | move to a separate perf job (`perf:record`) |
| perf | no long tasks over 50 ms while a loop plays | jank during playback | **yes** | no | 13.9 | move to a separate perf job (`perf`) |
| perf | capo redraw on a slowed tablet CPU | a slow recompute | **yes** | no | skipped (tablet-chrome only) | move to a separate perf job, in a tablet-sized Chromium context |
| practice-keys | every key confirmed within 100 ms; ↑/↓ never change speed | HUD latency, pedal arrows | latency yes; mapping no | mapping: `keymap.test.ts`, `input-mapper.test.ts`, `SpeedKeys` | 0.3 | move to a separate perf job (latency); mapping deleted |
| practice-keys | ⌘K / Ctrl K opens the palette, loops typed bars | the palette on the real screen | yes: the palette on a signed-in song | `PaletteLoop` (shell.stories) in part | 0.4 | keep, merged into practice.spec |
| practice-keys | with single keys off, keys are inert and chords work | the setting | no | `SingleKeysOff` (practice.stories), `keymap.test.ts` | 2.3 | delete (Ctrl+K with single keys off: (b)) |
| practice-keys | no console errors | errors | yes | practice.spec's console test | 0.0 | delete |
| practice | a song waits for its analysis, then opens | the waiting route against the real queue | **yes** | no | 2.7 | keep, **smoke** |
| practice | play, loop 3–4 with count-in, 70 %, felt clean, mix and edits persist | the core practice loop on the real engine and API | **yes** | no | 16.8 | keep, **smoke** |
| practice | the cursor follows the audio clock | cursor drift | **yes** | no | 7.6 | move to a separate perf job (`perf`) |
| practice | a capo change recomputes and redraws | capo | partly | music-core tests; the slowed-CPU budget in `perf` | 0.2 | move to a separate perf job |
| practice | guitar's Notes follow the clock and go back to the tab | Notes view on the real clock | **yes** | no | 5.5 | keep (nightly) |
| practice | the practice screen is accessible | axe on the real screen with real data | **yes** (real artefacts) | stories in part | 0.6 | keep (nightly) |
| practice | on the desktop editor, a chord and a note edit persist | /edit on desktop; /edit → practice on touch | **yes** | no | 2.8 | keep (nightly, and on the iPad) |
| practice | on a phone the glance view shows chord, bar, speed | glance view on the real clock | **yes** (clock) | no | skipped (phones only) | keep, rewritten to run at 375 px in the desktop engines |
| practice | the notation leads and the transport fits | layout shares | no | `LayoutDesktop`, `LayoutPhone`, `DockTargets` (practice.stories), visual baselines | 1.5 | delete |
| practice | no console errors | errors | **yes** | no | 0.0 | keep, **smoke** |
| progress | passes show on the Progress tab | progress counts | no | `NineSessions`, `OneSession` (progress.stories), `apps/api/test/practice.test.ts` | 1.5 | delete |
| progress | the library picks up the clip, today's first clean pass and this week | library summary | no | library stories, `apps/api/test/practice.test.ts` | 1.0 | delete ("Today's first clean pass" copy: (b)) |
| pwa | the app installs: manifest, icons, a controlling service worker | installability | **yes**: service worker on the built app | no | 0.3 | keep (Chromium and WebKit) |
| pwa | an example played once practises offline; the shell opens offline | offline practice | **yes** | no | 2.4 | keep |
| security | document served with a nonce CSP and the security headers | headers, nonce | **yes**: the real server | `apps/web/app/server/headers.test.ts` covers the builder, not the served response | 0.0 | keep, Chromium only |
| security | static files and the API carry nosniff and a referrer policy | Nitro's static headers | **yes** | no | 0.0 | keep, merged with the next one, Chromium only |
| security | fonts and icons cached as immutable | caching headers | **yes** | no | 0.0 | merged into the previous one |
| security | a forbidden resource is blocked and reported | CSP reporting per engine | **yes** | no | 0.2 | keep (desktop engines) |
| settings | old settings URLs land on Account with the query kept; About | redirects | no | `features/settings/account-redirect.test.ts`, `Account` and About stories | 16.0 | delete (bare /settings redirect: (b)) |
| speed-ladder | at 70 % the ladder steps to 75 % after three clean passes | ladder rule | no | `model/ladder.test.ts`, `LadderClimbing` | 1.0 | delete |
| speed-ladder | while the loop plays, the step waits for the seam | seam rule | no | `model/player-machine.test.ts:172-196` (engine command order at the seam) | 10.1 | delete |
| speed-ladder | ladder and place come back after a reload | persistence | no | `apps/api/test/practice.test.ts:162-176` (trainer persisted) | 2.0 | delete |
| speed-ladder | a saved clip from the palette comes back with its ladder | palette clip | no | `PaletteLoop` (shell.stories), `parseLoopQuery` tests | 0.7 | delete |
| waiting | a song shows only its progress until analysed, then asks for a part and opens once | the waiting screen | no: states | `Waiting*`, `EditorWaits`, `WaitingThenChoose` (parts.stories), `noPractice` checks | 4.4 | delete (the real-queue wait stays in practice.spec, smoke) |
| waiting | a started song opens on its part, no wait, no question | opening a started song | no | `OnePartOpens`, `ChooseThenPractice` (parts.stories) | 1.0 | delete |

## 3. Target design

### Smoke: every push and pull request (`e2e:smoke`)
The journeys where a break would stop the owner using the app: add a song and see it analysed, delete it, open it in practice, and play a loop with a count-in at 70 %, a pass, the mix and edits that persist, with no console, hydration or CORS error. Tests are chosen by a `@smoke` tag (Playwright `grep`), not by file, so a spec can hold smoke and nightly tests side by side.

- `journey`: upload → analysed → ready; delete; console.
- `practice`: waits → opens; play/loop/count-in/70 %/pass/mix/edits; console.
- **Projects: Chromium and WebKit.** Firefox is left out of smoke: its audio engine is checked on every change by the offline-render suite (`audio-engine test:browser --project=firefox`, CI's `audio` job), and the PulseAudio sink it needs on CI only matters for the nightly run. WebKit stays because Safari on iPad is the practice screen's primary place (`12` §1) and WebKit has broken things Chromium did not (`24` §4).
- Onboarding left smoke. The owner practises their own songs. The example flow is the visitor's path, and it runs nightly.

### Nightly and pre-release: the matrix
| Project | Why it stays |
|---|---|
| chromium | Chrome, Edge, Brave, Opera, Samsung Internet are all Blink: the Tier 1 majority |
| firefox | a Tier 1 engine with its own audio, codecs and focus behaviour (`24` §1) |
| webkit | Safari on macOS and every iOS/iPadOS browser |
| tablet-safari (iPad Pro 11 landscape), `practice.spec` only | the practice screen's primary place: touch turns the editor into a sheet and `/edit` into a redirect (`27` §3.8), which no desktop project reaches |

**Dropped:** mobile-chrome (Pixel 7), mobile-safari (iPhone 15) and tablet-chrome (Galaxy Tab S4). Every phone layout has stories at phone widths, run with axe in Chromium and WebKit, and phone visual baselines in both engines. The one phone behaviour that needs the real clock (the glance view) now runs at 375 px in the desktop engines: a window under 640 px with a fine pointer gets the phone layout (`layout.ts`). Device emulation is not a real phone either way. Spec 25 replaces device certification with the owner's own phone and iPad (`24` §6 "Real devices").

### Perf: out of `playwright test`
`e2e/perf/` has its own config (`playwright.perf.config.ts`) and is ignored by the main one:
- `perf` (project `budgets`, `budgets.spec.ts`): four budgets on Chromium, nightly in CI. LoAF ≤ 50 ms during 12 s of playback (from `perf.spec`); the cursor against the audio clock (from `practice.spec`); key → PedalHud ≤ 100 ms (from `practice-keys`); a capo redraw ≤ 300 ms median at 4× CPU in a tablet-sized context (from `perf.spec`'s tablet test, which only ran on tablet-chrome before).
- `perf:record` (project `record`, `practice-record.spec.ts`, formerly `perf-practice.spec.ts`): the 8-minute recording for comparisons against `perf-baseline.json`, by hand only. It asserts nothing, so it never belonged in a test run.

### Copy coupling
The new stories select by message keys (`m['stage.url_import']()`), so a copy edit cannot break them. The e2e tests that remain select by role and accessible name. They keep a copy check only where the words are the behaviour: the HUD's confirmations ("Key C · Felt clean", "Your part muted"), which are the feedback a pedal user gets (27 §3.7.4), the loop badge's bar numbers, and "Pass done. Save". The deleted `settings.spec` failure above came from exactly this kind of coupling (a nav order).

## 4. Decisions and reasons
- **The two signed-in failures were fixed, not deleted.** The sign-in locators were ambiguous, and the hydration error was a real bug that is now fixed and guarded by smoke.
- **The 7-mode axe matrix was deleted, not moved.** Stories already run axe in every story in two engines, and the e2e matrix cost about 64 s a project. A colour or contrast regression shows up in the stories of the same screens. Forced colours exists nowhere but e2e: see §5.
- **`parts`' persistence test was merged into `practice.spec`** and uses the song that spec already analysed. It waits for the PATCH carrying the new instrument, then reloads (the old test reloaded at once and relied on timing).
- **The phone glance test runs in the desktop engines at 375 px.** Only it needed a phone project, and the layout is decided by width and pointer, not by the user agent.
- **The palette test joined `practice.spec`**, on the song that spec already analysed, so it needs no sign-in and song of its own. It was first merged into the keyboard-only journey, which failed: a visitor's example has no palette (`focus-shell.tsx` mounts it only without an Exit link).
- **`security`'s header tests run once, in Chromium.** Headers come from the server whatever the browser. How a CSP violation is reported does differ, so that test runs in every desktop engine.
- **`global-setup` lost `ENABLE_DEV_CLOCK` and `E2E_DATABASE_URL`.** Only `billing`, `account` and `find-parts` used them. The node worker keeps the throwaway database's maintenance login (it once ran its jobs against the dev database).
- **Dead helpers removed:** `keepPartPicker`, `stubVideoStills`, `expectNoCardInputs` and `BLANK_PNG`.
- **CI:** smoke on Chromium and WebKit; Firefox and its PulseAudio sink only on the nightly run; a nightly `perf` step; the job's timeout cut from 90 to 60 minutes.

## 5. Risks judged not worth an e2e test in personal mode (b)
Each of these is a narrow wiring or copy detail of a screen whose logic is covered below the browser. One owner, who uses the app daily, notices them sooner than a nightly run would.
- Forced colours (Windows High Contrast): the focus ring and controls. No story covers it.
- 320 px reflow on pages without a 320 px story (stories cover 320–390 px for practice, parts and auth).
- Account deletion: the confirm's UI wiring to the API (the API and job are tested, the dialog has a story).
- Billing: the mock checkout UI flow. Billing is mocked in personal mode (spec 25), and the API tests cover every rule.
- Find parts: the click → POST wiring.
- Fix: the "Marked as correct" history label.
- Settings: the bare `/settings` redirect (the old-URL redirects are unit-tested).
- With single keys off, Ctrl+K still opening the palette.
- Progress: the "Today's first clean pass" copy.
- Instruments: exact vocal note counts and guitar chords-only as rendered.

## 6. After
Measured on the same machine (Windows, built app, compose stack, mock workers; WebKit in the pinned Linux image):

| | Before | After |
|---|---|---|
| Spec files | 22 | 8, plus 2 in `e2e/perf` (own config) |
| Tests per project (Chromium) | 98 (78 declarations) | 32 (29 declarations; the 3 floor cases are opt-in) |
| Projects | 7 | 4 nightly (chromium, firefox, webkit, tablet-safari on `practice.spec`); smoke on 2 |
| Test instances in the nightly matrix | 686 | 105 |
| Lines in `e2e/` (outside `visual/`) | 4,563 | 2,599, of which 852 are the perf specs |
| Full Chromium run, wall | 845 s (14.1 min) | 151 s (2.5 min), 29 passed, 3 skipped |
| Smoke on Chromium, wall | (smoke was 4 whole files on 3 engines) | 40 s, 6 passed |
| Smoke on WebKit (`e2e:linux`), wall | | 59 s, 6 passed |
| `perf` (budgets), wall | inside the suite | 46 s, 4 passed |

Most of the saving is the perf recording leaving the suite (471 s), then the axe matrix (about 64 s a project) and the specs whose states moved to stories. Logs of the baseline and the after runs were kept outside the repository (session scratchpad); the per-test numbers above are copied from them.
