---
title: Browser compatibility
---

# Browser compatibility

Splitune works in every mainstream browser (Chrome, Edge, Safari on macOS/iPadOS/iOS, Firefox, Samsung Internet, Opera, Brave) on desktop, tablet and phone. This doc fixes the support policy, the minimum baseline, the fallback for every API that isn't universal, and how compatibility is tested. Support data is from MDN browser-compat-data (2026-10-15); Safari 27 is the current Safari.

The app is always served over **HTTPS**: AudioWorklet, `getUserMedia` and service workers need a secure context. For local-network device tests use Caddy + mkcert or Tailscale (plain `http://192.168.x.x` disables the audio engine on iPad/phones). Real-device testing uses the owner's own devices.

## TL;DR
- **Feature detection, never UA sniffing** (`10` §5). Two hard requirements: **AudioWorklet** and **WebAssembly fixed-width SIMD**. Everything else has a fallback.
- **Floor:** Chrome/Edge/Opera/Brave ≥ 111, Safari/iOS ≥ 16.4, Firefox ≥ 128, Samsung Internet ≥ 23. Below it: `/unsupported` ("update your browser"); library and account stay readable.
- **What makes this possible:** no cross-origin isolation (§5), AAC-LC stems as the universal format, WebCodecs optional (`decodeAudioData` fallback), single-threaded WASM, keyboard events for pedals (Web MIDI optional).
- **In-app browsers** (Instagram, TikTok, Facebook, Line, Snapchat, Twitter, Pinterest, LinkedIn: detected in `lib/capabilities.ts` by UA tokens) get a banner only, never a block: "Open in your browser for audio and uploads".

## 1. Support policy
| Tier | Browsers | Commitment | Testing |
|---|---|---|---|
| Tier 1 | Chrome (desktop, Android), Edge, Firefox desktop, Safari macOS, Safari iOS/iPadOS, Samsung Internet; last 2 majors | All features; bugs block a release | Playwright Chromium/Firefox/WebKit + own devices |
| Tier 2 | Firefox Android, Opera, Brave, Vivaldi, Arc; any supported version down to the floor | Core practice works; some enhancements absent (§3) | Smoke test |
| Unsupported | Below the floor; no AudioWorklet or WASM SIMD; IE; in-app WebViews that block audio | `/unsupported`; account/library render | none |

## 2. Hard requirements
| Capability | Chrome/Edge | Safari / iOS | Firefox | Why |
|---|---|---|---|---|
| AudioWorklet | 66+ | 14.5+ | 76+ | Sample-locked stems, loop, stretch (`11`) |
| WebAssembly fixed-width SIMD | 91+ | **16.4+** | 89+ | Signalsmith Stretch's CPU budget |
| ES2022 modules, top-level await, private fields | 89+ | 15+ | 89+ | Build target |

Safari 16.4 (WASM SIMD) is the binding constraint. Tailwind CSS v4 (cascade layers, `@property`, `color-mix()`) documents Safari 16.4+, Chrome 111+, Firefox 128+, which sets the other floors. Build targets (`browserslist`, and Vite's `build.target` derived from it): `chrome >= 111, edge >= 111, safari >= 16.4, ios_saf >= 16.4, firefox >= 128, samsung >= 23, opera >= 97`. The built CSS is checked by `css-floor` (CI): no `light-dark()`, relative colour syntax, `@scope` or native nesting outside `@supports` conditions. Chromium 111 drops a declaration whose registered variable has an empty fallback (`var(--tw-blur,)`), as Tailwind writes its filters, rings, `touch-pan-*` and `tabular-nums`: `vite.base.ts` puts a space in each, and `css-floor` fails on one without.

## 3. Capability fallbacks
| Capability | Support | Primary path | Fallback |
|---|---|---|---|
| WebCodecs `AudioDecoder` | Chrome 94+, Safari/iOS 26+, Firefox desktop 130+; **not Firefox Android** | Mediabunny demux + WebCodecs decode (import preview and stems) | `decodeAudioData`; where neither works, "Preview after upload" |
| Opus decode for stems | Uncertain in Safari | **AAC-LC in MP4 for everyone**; the client never asks for Opus | none needed |
| `AudioContext.outputLatency` | Chrome 102+, Safari/iOS 18.4+, Firefox 70+ | Clock compensation (`11` §3) | `getOutputTimestamp()` / `currentTime` + the Sound delay setting |
| `setSinkId` | Chromium only | not built | OS chooses output |
| Screen Wake Lock | Chrome 84+, Safari/iOS 18.4+, Firefox 126+ | Keep screen on during practice | "Keep screen on" tip once per device from the first play |
| Media Session | Chrome 73+, Safari/iOS 15+, Firefox 82+ | Lock-screen/headset controls | none needed |
| `navigator.audioSession` | Safari (experimental) | `type = "playback"` | none |
| WebGPU | Chrome 113+, Safari/iOS 26+, Firefox limited | v1 mic models, not built | single-threaded WASM SIMD |
| WASM threads / `SharedArrayBuffer` | needs cross-origin isolation, **not used** | | PCM moves by transfer |
| Web MIDI | Chrome/Edge, Firefox desktop 108+; **not Safari/iOS** | Piano wait mode | hidden where `requestMIDIAccess` is missing; native iPad app is `22` |
| Cache Storage (service worker) | Everywhere but some private windows and embedded browsers | The learner's own stems kept for offline (`10` §6) | loaded again each time |
| Web Locks | Chrome 69+, Safari/iOS 15.4+, Firefox 96+ | One tab sends an upload (`13` §2) | each tab sends its own missing parts; `complete` is idempotent |
| OPFS, Background Fetch, `navigator.vibrate`, Web Share Target | partial | v1 offline and haptics, not built | none |
| `getUserMedia` + MediaRecorder | All Tier 1 (WebM/Opus in Chromium/Firefox, MP4/AAC in Safari) | Record yourself | first supported MIME via `isTypeSupported`; no `MediaRecorder` → the Record tab says so |

`e2e/fallbacks.spec.ts` (Chromium, Firefox, WebKit) removes `AudioDecoder`, `outputLatency`, `setSinkId`, Wake Lock, Media Session, `audioSession`, Web MIDI and Opus before the app loads and requires the example to still loop (decode through `decodeAudioData`, clock on `getOutputTimestamp`/`currentTime`), the tip to appear and no stem request to name Opus. Missing AudioWorklet or SIMD → `/unsupported` naming it.

## 4. Known browser-specific issues
| Browser | Issue | Mitigation |
|---|---|---|
| iOS/iPadOS (all browsers are WebKit) | AudioContext must start from a gesture; suspended on interruptions | "Tap to start" on first play; `statechange` → paused UI with a resume button |
| iOS 26.2–27 | Crackling while a mic stream with echo cancellation is open (WebKit bug 326286) | 48 kHz context, recreate after first `getUserMedia`, echo cancellation off; native capture in the iOS app |
| iOS | Background tabs stop audio | Expected; Media Session keeps controls; a native-app trigger |
| Safari | Script-writable storage may be cleared after 7 days without interaction for non-installed sites; LRU quotas | Server is the source of truth; request `persist()`, recommend Add to Home Screen; handle `QuotaExceededError` |
| Firefox | `latencyHint` ignored; no `OfflineAudioContext.suspend()` | Clock uses `outputLatency`/`getOutputTimestamp` regardless; the offline-render harness configures the engine before `startRendering()` there |
| Firefox Android | No WebCodecs | `decodeAudioData` / preview after upload |
| Chromium vs WebKit | `getOutputTimestamp()` includes output latency in Chromium, not in WebKit | The clock handles both by feature data (`11` §3) |
| Chrome Android (low-end) | Worklet underruns at 0.5× | Auto-degrade tiers (`11` §6) |
| Brave | Shields may block analytics | The app must not depend on analytics loading |
| Private modes | Reduced storage quotas | Core playback never requires IndexedDB |
| In-app WebViews | File pickers, mic, storage or audio may be restricted | Banner only |
| Playwright WebKit on macOS | Tabs between fields only (Safari's default) | Keyboard tests press Option-Tab there |

## 5. YouTube embed
No embed is built (`13` §6). **We still set no COEP/COOP:** nothing needs isolation, and it would rule an embed out: COEP `credentialless` exists only in Chrome 96+ and Firefox 119+, `<iframe credentialless>` only in Chromium 110+, so an isolated page cannot show one in Safari.

## 6. Testing matrix
| Layer | Tooling |
|---|---|
| Unit/component | Vitest (browser mode, Playwright providers): Chromium, Firefox, WebKit |
| E2E | Playwright projects, nightly: Chromium, Firefox, WebKit, and `tablet-safari` (iPad Pro 11 landscape, `practice.spec` only: practice and the Fix page by touch). Every push and PR: the `@smoke` tests on Chromium and WebKit. Phones and the Android tablet have no project: phone layouts are stories at phone widths with axe (Chromium; WebKit nightly) plus the phone visual baselines, and the owner's own phone and iPad are the device check |
| Audio offline-render | `OfflineAudioContext`: Chromium and Firefox in CI, WebKit on the Mac by hand (`18` §2) |
| Floor run (`pnpm --filter @splitune/web e2e:floor`, Docker) | Chromium 111 and WebKit 16.4 (`playwright:v1.31.0-focal`), Firefox 128 (`v1.46.0-jammy`): tokens resolve, AudioWorklet + SIMD present, `/unsupported` renders; WebKit 16.4 and Firefox 128 reach a slowed loop. Playwright's Chromium 111 is an open-source build **without AAC**, so its stems can't decode. That image's WebKit is built on ICU 66 and so **has no `Intl.ListFormat`** (it needs ICU 67; Safari has had it since 14.1): `e2e/floor/check.cjs` stands in for it, and the app needs no polyfill |
| Real devices | iPhone, iPad, mid-range Android (Chrome + Samsung Internet), Windows, macOS: loop seam, 0.5× quality, count-in timing, Bluetooth offset, interruptions, pedal keys |

- Playwright's WebKit is not Safari: release sign-off needs real Safari on macOS and iOS.
- Playwright's Firefox does not start on the owner's macOS 27: run Firefox suites against a Playwright server in `mcr.microsoft.com/playwright:v1.64.1-noble` (`connectOptions` + `exposeNetwork: '<loopback>'`; `packages/audio-engine/README.md`). CI runs it natively.
- **Release gate:** smoke green on Chromium and WebKit and the nightly matrix green: import → analysis → practice (loop at 70 %, count-in, mixer, edits), the fallbacks, the PWA, keyboard-only practice; `perf` within its budgets (tab cursor sync); then the owner's phone and iPad by ear. Billing checkout is mocked and covered by the API's billing tests; account deletion by the API's privacy tests and the settings stories.

## Open questions
- Opus `decodeAudioData` behaviour in Safari 26/27 (unverified).
- Whether to ship a non-SIMD build for Safari < 16.4 (decision: no).
