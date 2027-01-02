---
title: Testing strategy
---

# Testing strategy

What is tested where. Audio timing and ML quality are where ordinary tests miss real failures, so they get their own layers. Commands: `AGENTS.md` "Check your work"; UI-only changes: `.claude/rules/web-ui.md`. Real-device checks use the owner's devices, billing tests use `MockBillingProvider`, test audio may be any file or public dataset.

## 1. Layers
| Layer | Tooling | Scope |
|---|---|---|
| Unit, TS | Vitest + fast-check | music-core, contracts, entitlements, reducers, XState machines |
| Unit, Python | pytest | stage functions on 5–10 s fixtures; contract validation of outputs |
| Contract | Vitest (`packages/contracts/src/fixtures.test.ts`) + pytest (`splitune_ml_core/tests/test_contracts.py`) | the shared fixtures validate against Zod and Pydantic. `pnpm contracts:check` is a different check: generated files are current (`02` §5) |
| Component | Storybook interaction tests (`test:stories`: Chromium on every push, WebKit nightly; on Windows WebKit runs in the Linux server) | practice components, confidence styles, reduced motion; every practice state has a story |
| Integration | Vitest against the `docker compose` stack | API routes on real Postgres (RLS on), SeaweedFS presign flows, the job-queue stage graph with ML mocks, mock-billing webhooks |
| E2E | Playwright on the built app: chromium, firefox, webkit, and `practice.spec` on iPad Pro 11 landscape (`tablet-safari`) | only what a real browser on the built app catches. `e2e:smoke` (tests tagged `@smoke`) on Chromium and WebKit on every push and PR; the rest nightly |
| Audio offline | `OfflineAudioContext` (`packages/audio-engine`, `test:browser`): Chromium and Firefox in CI, WebKit on the Mac by hand | §2 |
| ML regression | `pnpm eval:regression` | frozen datasets and metrics per stage; a failure blocks promoting a `pipeline_version` |
| Visual | `e2e:visual`, pinned Playwright Docker image (`28` §4): Chromium on every push, WebKit nightly | key screens × Light/Dark × phone/tablet/desktop |
| Performance | Lighthouse (`pnpm --filter @splitune/web lighthouse`) and the bundle budget in CI; `perf` nightly, in its own config (`playwright.perf.config.ts`); `perf:record` (the comparison recording) by hand | `e2e/perf/budgets.spec.ts`: LoAF ≤ 50 ms while a loop plays, cursor vs audio clock, key → HUD ≤ 100 ms, capo redraw at 4× CPU |
| Floor | `e2e:floor` (Docker, old engines) | opt-in, monthly |

**What belongs in E2E:** only a failure that needs the built app: SSR and hydration, the real server and its headers, the queue and workers, a service worker, the audio engine in a real browser, or focus order across routes. Anything a story, unit or integration test can catch lives there. Phone layouts are stories and visual baselines; the glance view runs at 375 px in the desktop engines (a narrow window with a fine pointer gets the phone layout).

E2E rules and gotchas (specs: `apps/web/e2e/*.spec.ts`):
- Global setup builds an example song through the real `examples:build` with mock-mode workers and serves its manifest (`EXAMPLES_MANIFEST`). It gives the node worker the throwaway database's maintenance login, so its jobs never reach the dev database.
- Specs that rewrite requests with `page.route` (`journey`, `practice`) use `serviceWorkers: 'block'`: Playwright never sees what a service worker fetches.
- Copy is asserted only where the words are the behaviour (the HUD's confirmations, the loop badge); elsewhere use roles and accessible names, and in stories message keys.
- Lazy parts need explicit `find*` timeouts (the 1 s default flakes in WebKit).
- The sign-in helper waits out a 429 (the per-IP limit on `/v1/auth/*`).
- `pwa` runs in Chromium and WebKit only. `security` checks headers and the nonce once, in Chromium, and CSP report delivery in each engine.
- Firefox needs an audio output: CI installs a PulseAudio null sink first. Locally, `e2e:linux [args]` (`apps/web/scripts/e2e-linux.mjs`) starts a Linux Playwright server with one in the pinned image and sets `PW_FIREFOX_WS_ENDPOINT` and `PW_WEBKIT_WS_ENDPOINT`. Use it for Firefox on macOS 27 and for WebKit on Windows (Playwright's build has no Web Audio there).

## 2. Audio tests
Scenarios are in `packages/audio-engine/test/scenarios.ts` and run twice: in Node through `ProcessorCore` + `dsp.wasm`, and through the real AudioWorklet in an `OfflineAudioContext` (engines: §1). Transport behaviour (pause fade, seek, end, beats, scheduled commands, count-in cancel) is covered in Node (`test/transport.test.ts`).

| Test | Pass criterion |
|---|---|
| Duration at 0.5/0.75/1× | Length and last audible frame within 128 frames of `10/rate` s; level within 1 dB |
| Pitch | ±5 cents at 0.5× and at +2 semitones |
| Loop seam (4 bars at 160 BPM, 5 passes at 0.75×) | Max curvature at seams ≤ 1.5× the music's; level dip ≥ −3 dB |
| Clock accuracy | ≤ 5 ms per click at 0.5/0.75/1× |
| Count-in at 0.7× | Clicks one beat apart at the slowed tempo (±1 frame); downbeat on the scheduled frame (±1); first click ≤ 1 ms from it |
| Mute/solo | 90→10 % in 5–80 ms; curvature ≤ 2× steady (the stretcher's own reaction to a level change reaches 1.5×; a stepped gain would be ~70×) |
| Stem alignment | AAC (FFmpeg and AudioToolbox) and Opus, encoded with the separation stage's settings, through both decode paths: exact length, offset 0 (lag search ±4096 frames). Chromium + Opus + `decodeAudioData` is an expected failure (24 frames early) |
| CPU on devices | 2 stems, 0.5×, 10 min: no underruns (`11` §6); a manual check on the owner's devices |

## 3. ML and music-core tests
- **music-core goldens** (`packages/music-core/golden`) replay its commands on the contract fixtures and small synthetic songs (`scripts/update-golden.ts`). They change only with `golden:update`, when the output change is intended.
- **music-core properties** (fast-check): quantize idempotent, fretted pitch = input pitch, span ≤ max, corrections identity, transpose round-trip.
- **Pipeline stages:** contract validation of outputs, and determinism (same input, same artefact hash, where the model allows with fixed seeds).
  **Gap:** only the separation wrapper has a determinism test (`stage_separation/tests/test_separate.py`), and it is marked `models`, so CI does not run it.
- **Regression suite:** content, metrics and tolerances in `08` §4. Run the calibration check (expected calibration error on the held-out set) after any model or calibration change.

## 4. Authorization matrix
`17` §2. For each procedure with a resource id, presign endpoints included: create as user A, call as user B and anonymously, expect 404 or 401.

## 5. Accessibility tests
- axe-core (WCAG 2.2 AA, fail on serious or critical) runs on every story (Chromium, and WebKit nightly) and on the real pages the e2e journeys open (`expectAccessible`).
- `expectAccessible` excludes `[data-base-ui-focus-guard]`: in WebKit Base UI gives these hidden guards `role="button"` with no name on purpose, for VoiceOver.
- `a11y.spec.ts`: keyboard- and pedal-only onboarding → loop → passes → speed → mute → own loop → mixer, and 200 % text on the library and practice screens.
- Reduced motion: the `ReducedMotionPlaying` story. Forced colours has no automated check.
- Contrast tokens are checked in `ui-tokens` unit tests (4.5:1 text, 3:1 UI) with gamut and colour-vision separation (`28` §3).
- Manual screen-reader pass (VoiceOver, TalkBack, NVDA) before a public release.

## 6. Test data
Synthetic users and seeds by `pnpm seed`; vendors and models mocked with recorded fixtures; no secrets in CI.

## Open questions
- Whether Vitest browser mode can host AudioWorklet tests reliably in WebKit (fallback: Playwright-only audio tests).
