---
title: Testing strategy
---

# Testing strategy

What is tested where. Audio timing and ML quality are where ordinary tests miss real failures, so they get their own layers. Commands: `AGENTS.md` "Check your work". Personal mode: real-device checks use the owner's devices, billing tests use `MockBillingProvider`, test audio may be any file or public dataset.

## 1. Layers
| Layer | Tooling | Scope |
|---|---|---|
| Unit, TS | Vitest + fast-check | music-core, contracts, entitlements, reducers, XState machines |
| Unit, Python | pytest | stage functions on 5–10 s fixtures; contract validation of outputs |
| Contract | Vitest + pytest | golden artefacts validate against Zod and Pydantic (`pnpm contracts:check`) |
| Component | Storybook interaction tests (`test:stories`, Chromium; WebKit via the Linux server) | practice components, confidence styles, reduced motion; every practice state has a story |
| Integration | Vitest against the `docker compose` stack | API routes on real Postgres (RLS on), SeaweedFS presign flows, the job-queue stage graph with ML mocks, SSE replay, mock-billing webhooks |
| E2E | Playwright: chromium, firefox, webkit, Pixel 7, iPhone 15, iPad Pro 11 landscape, Galaxy Tab S4 | `e2e:smoke` (journey, practice, onboarding, account on the three desktop engines) on every PR; the full suite nightly |
| Audio offline | `OfflineAudioContext` in the three engines (`packages/audio-engine`, `test:browser`) | §2 |
| ML regression | `pnpm eval:regression` | frozen datasets and metrics per stage; a failure blocks promoting a `pipeline_version` |
| Visual | `e2e:visual`, pinned Playwright Docker image (`28` §4) | key screens × Light/Dark × phone/tablet/desktop |
| Performance | Lighthouse (`pnpm --filter @splitune/web lighthouse`), bundle budget, Long Animation Frames during playback | CI |
| Floor | `e2e:floor` (Docker, old engines) | opt-in, monthly |

- E2E global setup builds an example song through the real `examples:build` with mock-mode workers and serves its manifest (`EXAMPLES_MANIFEST`), and gives the node worker the throwaway database's maintenance login (it once inherited the local `.env` one and ran its jobs against the dev database).
- Specs that rewrite requests with `page.route` (`journey`, `practice`) use `serviceWorkers: 'block'`: Playwright never sees what a service worker fetches.
- Some cases skip by design on the phone projects (cursor measurement, desktop controls, editor) or on desktop (phone layout).
- Firefox needs an audio output: locally a Linux Playwright server with a PulseAudio null sink; CI installs the null sink first. `e2e:linux [args]` (`apps/web/scripts/e2e-linux.mjs`) starts that server in the pinned image and sets `PW_FIREFOX_WS_ENDPOINT` and `PW_WEBKIT_WS_ENDPOINT`: use it for Firefox on macOS 27 and for WebKit on Windows (Playwright's build has no Web Audio there).
- The sign-in helper waits out a 429 on the magic link (the per-IP limit counts link opens).
- Lazy parts need explicit `find*` timeouts (the 1 s default flakes in WebKit).
- Specs: `fallbacks` (24 §3), `pwa` (installability, offline example practice, desktop Chromium and WebKit), `security` (headers, nonce, CSP report delivery), `perf`, `a11y` (§5).

## 2. Audio tests
Scenarios are in `packages/audio-engine/test/scenarios.ts` and run twice: in Node through `ProcessorCore` + `dsp.wasm`, and through the real AudioWorklet in an `OfflineAudioContext` in all three engines (a CI step). Transport behaviour (pause fade, seek, end, beats, scheduled commands, count-in cancel) is covered in Node (`test/transport.test.ts`).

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
- music-core: golden tab/alphaTex for the example song; property tests (quantize idempotent, fretted pitch = input pitch, span ≤ max, corrections identity, transpose round-trip). Goldens change only with `golden:update` when the output change is intended.
- Pipeline stages: contract validation, and determinism (same input, same artefact hash, where the model allows with fixed seeds).
- Regression: onset F1 (guitar/bass), WCSR majmin (chords), beat F-measure, with tolerances (`08` §4). Run the calibration check (expected calibration error on the held-out set) after any model or calibration change.

## 4. Authorization matrix
Generated from the oRPC router: for each procedure with a resource id, create as user A, call as user B and anonymously, expect 404/401. Includes presign endpoints and SSE streams.

## 5. Accessibility tests
- axe-core (WCAG 2.2 AA, fail on serious or critical) in Storybook and on key pages in Playwright. `a11y.spec.ts`: Light/Dark/Stage × normal/more contrast plus forced colours on the core pages and the practice screen; 320 px reflow; reduced motion; 200 % text; keyboard- and pedal-only onboarding → loop → passes → speed → mute → own loop → mixer.
- `expectAccessible` excludes `[data-base-ui-focus-guard]`: in WebKit Base UI gives these hidden guards `role="button"` with no name on purpose, for VoiceOver.
- Contrast tokens are checked in `ui-tokens` unit tests (4.5:1 text, 3:1 UI) with gamut and colour-vision separation (`28` §3).
- Manual screen-reader pass (VoiceOver, TalkBack, NVDA) before a public release.

## 6. Test data
Synthetic users and seeds by `pnpm seed`; vendors and models mocked with recorded fixtures; no secrets in CI.

## Open questions
- Whether Vitest browser mode can host AudioWorklet tests reliably in WebKit (fallback: Playwright-only audio tests).
