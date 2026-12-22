---
title: E2E audit (2026-12-20)
---

# E2E audit (2026-12-20)

Why the Playwright suite in `apps/web/e2e` holds only the tests that a real browser on the built app can run. Where a cheaper layer (a unit or integration test, a story, a visual baseline) catches the same failure, the coverage is there. Specs `18` §1/§5 and `24` §3/§6 describe the suite; this doc keeps the reasons and what is deliberately not tested.

## 1. Baseline
Before the audit: 98 tests in one Chromium run, 845 s, more than half of it a performance recording that asserts nothing (471 s). Numbers: §6.

## 2. Inventory
A test needs the built app only when its failure can appear nowhere else: real SSR and hydration, the real server and headers, the real workers and queue, a service worker, the real audio engine in a real browser, or real focus order across routes.

| Spec | Tests | Why it needs the built app |
|---|---|---|
| `journey` | upload → analysed → ready; an interrupted upload resumes; delete; no console errors from before sign-in on | real bucket, multipart upload, queue and workers; CORS and hydration |
| `practice` | a song waits, then opens; play, loop with count-in, 70 %, pass, mix and edits persist; Notes view on the clock; axe on the real screen; a chord and a note edit on the Fix page; the glance view at 375 px; the part kept for next time; the palette; no console errors | real engine, API and artefacts |
| `onboarding` | a visitor reaches a slowed loop; signing up keeps the loop and the pass | example manifest, audio unlock, auth plus claim |
| `fallbacks` | the loop plays with WebCodecs and without any optional capability; import without WebCodecs, a decoder or MediaRecorder; no AudioWorklet or SIMD | real codecs, Worker and AudioWorklet per engine |
| `a11y` | keyboard and pedal only, onboarding to mixer; 200 % text on library and practice | focus order across routes; the whole shell at 200 % rem |
| `pwa` | installable; an example practises offline | the service worker on the built app |
| `security` | headers and nonce; static files and API headers; a forbidden resource is blocked and reported | the served response, not the builder; CSP reporting differs per engine |
| `floor` (opt-in) | the oldest supported engines | old engines in Docker |

Where the rest is covered:

| Subject | Covered by |
|---|---|
| axe in every appearance, reduced motion | every story runs axe in Chromium, and in WebKit nightly; `ReducedMotionPlaying` |
| Pricing, allowances, checkout, cancel, period end, queue priority | `apps/api/test/billing.test.ts`; billing stories |
| Account deletion | `apps/api/test/privacy.test.ts`; `PrivacyDeleteConfirm`, `AccountWasDeleted` |
| Waiting screen, link import progress, part picker, part switch, finding parts | parts stories (`WaitingDownloading` and others), `apps/api/test/song-level.test.ts` |
| Fix: by key, offline queue, accept | fix stories, `model/corrections.test.ts` |
| Notation and level per instrument, chords-only | practice stories, `model/screen.test.ts`, music-core level tests |
| Mixer rows, solo, presets, gain without a drag | mix and mixer stories (`GainWithoutDrag`), `model/mixer.test.ts` |
| Speed ladder and the seam rule | `model/ladder.test.ts`, `model/player-machine.test.ts`, `apps/api/test/practice.test.ts` |
| Progress and the library summary | progress and library stories, `apps/api/test/practice.test.ts` |
| Key mapping, single keys off | `keymap.test.ts`, `input-mapper.test.ts` |
| Old settings URLs | `features/settings/account-redirect.test.ts` |
| Layout shares, 320 px | layout stories, `Phone320`, visual baselines |

## 3. Target design

### Smoke: every push and pull request (`e2e:smoke`)
The journeys where a break would stop the owner using the app: add a song and see it analysed, delete it, open it in practice, and play a loop with a count-in at 70 %, a pass, the mix and edits that persist, with no console, hydration or CORS error. Tests are chosen by a `@smoke` tag (Playwright `grep`), not by file, so a spec can hold smoke and nightly tests side by side.

- **Projects: Chromium and WebKit.** Firefox is left out of smoke: its audio engine is checked on every change by the offline-render suite (`audio-engine test:browser --project=firefox`, CI's `audio` job), and the PulseAudio sink it needs on CI only matters for the nightly run. WebKit stays because Safari on iPad is the practice screen's primary place (`12` §1) and WebKit has broken things Chromium did not (`24` §4).
- Onboarding is nightly only: the owner practises their own songs, and the example flow is the visitor's path.

### Nightly and pre-release: the matrix
| Project | Why it stays |
|---|---|
| chromium | Chrome, Edge, Brave, Opera, Samsung Internet are all Blink: the Tier 1 majority |
| firefox | a Tier 1 engine with its own audio, codecs and focus behaviour (`24` §1) |
| webkit | Safari on macOS and every iOS/iPadOS browser |
| tablet-safari (iPad Pro 11 landscape), `practice.spec` only | the practice screen's primary place, a tablet on a stand, used by touch (practice and the Fix page) |

**No phone project and no Android tablet.** Every phone layout has stories at phone widths, run with axe in Chromium (WebKit nightly), and phone visual baselines in both engines. The one phone behaviour that needs the real clock (the glance view) runs at 375 px in the desktop engines: a window under 640 px with a fine pointer gets the phone layout (`layout.ts`). Device emulation is not a real phone either way; the owner's own phone and iPad are the device check (`24` §6 "Real devices").

### Perf: out of `playwright test`
`e2e/perf/` has its own config (`playwright.perf.config.ts`) and is ignored by the main one:
- `perf` (project `budgets`, `budgets.spec.ts`): four budgets on Chromium, nightly in CI. LoAF ≤ 50 ms during 12 s of playback; the cursor against the audio clock; key → PedalHud ≤ 100 ms; a capo redraw ≤ 300 ms median at 4× CPU in a tablet-sized context.
- `perf:record` (project `record`, `practice-record.spec.ts`): the 8-minute recording for comparisons against `perf-baseline.json`, by hand only. It asserts nothing, so it does not belong in a test run.

### Copy coupling
Stories select by message keys (`m['stage.url_import']()`), so a copy edit cannot break them. E2E tests select by role and accessible name. They keep a copy check only where the words are the behaviour: the HUD's confirmations ("Key C · Felt clean", "Your part muted"), which are the feedback a pedal user gets (27 §3.7.4), the loop badge's bar numbers, and "Pass done. Save".

## 4. Decisions and reasons
- **No axe matrix over the appearances.** Stories already run axe (Chromium on every push, WebKit nightly), and the matrix cost about 64 s a project. A colour or contrast regression shows up in the stories of the same screens. Forced colours is the exception: §5.
- **The part-persistence test waits for the PATCH** carrying the new instrument before it reloads; reloading at once relied on timing. Like the palette test it uses the song `practice.spec` already analysed.
- **The palette test needs a signed-in song:** a visitor's example has no palette (`focus-shell.tsx` mounts it only without an Exit link).
- **The phone glance test runs in the desktop engines at 375 px:** the layout is decided by width and pointer, not by the user agent.
- **`security`'s header tests run once, in Chromium.** Headers come from the server whatever the browser. How a CSP violation is reported does differ, so that test runs in every desktop engine.
- **`global-setup` gives the node worker the throwaway database's maintenance login,** so its jobs never reach the dev database.

## 5. Risks judged not worth an e2e test in personal mode
Each of these is a narrow wiring or copy detail of a screen whose logic is covered below the browser. One owner, who uses the app daily, notices them sooner than a nightly run would.
- Forced colours (Windows High Contrast): the focus ring and controls. No story covers it.
- 320 px reflow on pages without a 320 px story (stories cover 320–390 px for practice, parts and auth).
- Account deletion: the confirm's UI wiring to the API (the API and job are tested, the dialog has a story).
- Billing: the mock checkout UI flow. The API tests cover every rule.
- Find parts: the click → POST wiring.
- Fix: the "Marked as correct" history label.
- Settings: the bare `/settings` redirect (the old-URL redirects are unit-tested).
- With single keys off, Ctrl+K still opening the palette.
- Progress: the "Today's first clean pass" copy.
- Instruments: exact vocal note counts and guitar chords-only as rendered.

## 6. After
Measured on 2026-12-20 on the same machine (Windows, built app, compose stack, mock workers; WebKit in the pinned Linux image):

| | Before | After |
|---|---|---|
| Spec files | 22 | 8, plus 2 in `e2e/perf` (own config) |
| Tests per project (Chromium) | 98 (78 declarations) | 32 (29 declarations; the 3 floor cases are opt-in) |
| Projects | 7 | 4 nightly (chromium, firefox, webkit, tablet-safari on `practice.spec`); smoke on 2 |
| Test instances in the nightly matrix | 686 | 105 |
| Full Chromium run, wall | 845 s (14.1 min) | 151 s (2.5 min), 29 passed, 3 skipped |
| Smoke on Chromium, wall | (smoke was 4 whole files on 3 engines) | 40 s, 6 passed |
| Smoke on WebKit (`e2e:linux`), wall | | 59 s, 6 passed |
| `perf` (budgets), wall | inside the suite | 46 s, 4 passed |

Most of the saving is the perf recording leaving the suite (471 s), then the axe matrix (about 64 s a project) and the specs whose states are stories.
