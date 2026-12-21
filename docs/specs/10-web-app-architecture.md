---
title: Web app architecture
---

# Web app architecture

Structure of `apps/web`: routing and rendering modes, state, data fetching, workers, PWA/offline, i18n and performance. Audio is in `11`; the practice screen in `12`; import/onboarding in `13`; design system in `26`; screens and copy in `27`.

Personal mode (`25`): TanStack Start/Nitro **node** preset as the Railway service `app`, with the Hono API mounted inside it (`apps/web/app/server/api.ts`); the standalone `apps/api/src/server.ts` is dev only.

## TL;DR
- **TanStack Start on Vite with React and the React Compiler.** Marketing, legal, auth, `/start` and 404 SSR; `/library` and `/settings/*` `data-only` SSR; `/import`, `/songs/$songId/practice`, `/songs/$songId/edit` and `/unsupported` `ssr: false` (client-only audio app).
- **State split:** server state in TanStack Query over the oRPC client; player state in an XState v5 actor; ephemeral UI state in Zustand; typed URL search params for shareable view state.
- **Heavy work off the main thread:** decode/stream Workers, the `music-core` Worker, the alphaTab Worker, the AudioWorklet.
- **Not cross-origin isolated** (COEP would break the YouTube embed in Safari/Firefox), so no `SharedArrayBuffer`.
- **PWA with Serwist:** app-shell precache and runtime caching; IndexedDB for corrections, sessions and attempts.

## 1. Routes
| Route | Render mode | Content |
|---|---|---|
| `/`, `/pricing`, `/how-it-works`, `/instruments`, `/benchmarks`, `/help`, `/legal/*` | SSR + static cache | Public pages (`27` §3.1–3.2) |
| `/start` | SSR shell, client onboarding | Instrument + level picker, example song |
| `/library` | `data-only` SSR | Songs list, usage meter; the first page is prefetched on the server and dehydrated |
| `/import` | client | File picker, record yourself, YouTube link |
| `/songs/$songId/practice` | `ssr: false` | Practice screen (search params `bar`, `loop`, `tab`, `view`, `level`, `guide`) |
| `/songs/$songId/edit` | `ssr: false` | Desktop editor (touch devices redirect to practice) |
| `/settings/*` | `data-only` SSR | Profile, keyboard, billing, privacy |
| `/auth/*` | SSR | Better Auth flows |

Pathless layouts `_marketing`, `_app` (signed in), `_focus`, `_bare` are the four shells of `27` §1. Generated and git-ignored: `app/paraglide/` and `app/routeTree.gen.ts` (`pnpm --filter @splitune/web generate`, run by `typecheck`, `test`, `test:stories`, `storybook:build`).

## 3. State management
| State | Tool | Persistence |
|---|---|---|
| Server data (songs, analyses, artefact metadata, usage) | TanStack Query + oRPC | Query cache |
| SSE progress | `useAnalysisEvents` (native `EventSource`, resumes with `Last-Event-ID`) refetches the analysis on each stage event and song + library on `analysis.done` | none |
| Player (transport, loop, count-in, assessment) | XState v5 actor (`12` §6) | `songs.player_state`, debounced PATCH |
| Effective artefacts (model output + corrections) | derived in the `music-core` Worker, memoised by artefact version, corrections rev and options | none |
| UI ephemeral | Zustand | none |
| Display preferences, practice defaults | Zustand `lib/display-store.ts`: `splitune.display` (bare object; the inline head script reads it) and `splitune.practice` | localStorage, per device |
| Offline corrections and practice data | IndexedDB `splitune-practice` (`corrections`, `sessions`, `attempts`), UUIDv7 client ids, flushed on `online`/visibility and after each write | local; effective ops = server ops by rev + pending local ops; undo/redo are new `revert` ops, never deletions |

- The library polls instead of using SSE (cards in progress every 5 s, the list every 10 s) to stay within HTTP/1.1's six connections per origin.
- The oRPC client (`lib/api.ts`) decodes the API's `ErrorEnvelope` into typed `ORPCError`s; `lib/api-fetch.ts` lets the server entry register the in-process route so client modules never import server code. Its link asks a registered `LocalProcedures` first, so a visitor's example song is answered on the device through the same client and Query keys (`answeredLocally()` lets SSE and the resume PATCH skip it). The session query (`lib/session.ts`) is a bare fetch of `/v1/me`, so the landing page doesn't load the oRPC client or contract schemas.
- Billing and privacy have their own oRPC clients (`clientFor(billingContract)`, `privacyContract`).
- Dates on server-rendered pages are formatted in UTC on the server and during hydration, then in the learner's zone (`useHydrated()` + `formatDate`): Railway's UTC otherwise causes hydration error #418.
- Zod runs jitless (head script in `__root.tsx`): the CSP has no `unsafe-eval`.

## 5. Capability detection
`lib/capabilities.ts` probes at startup, cached per page: AudioWorklet, WASM SIMD, WebCodecs audio, MediaRecorder, getUserMedia, Wake Lock, Media Session, Web MIDI, OPFS. Only AudioWorklet and WASM SIMD are hard requirements: without them the practice route redirects to `/unsupported`; import and the library stay available. The per-API fallbacks are in `24` §3. Results aren't sent anywhere.

## 6. PWA and offline
- `app/sw.ts` (Serwist). Precache: the client build's JS/CSS/SVG/PNG/manifest except workers and files over 600 KB (alphaTab's render chunk is left out). Runtime: pages network-first (4 s); `GET /v1/*` network-first (6 s; not auth, SSE or events); hashed `/assets/` and `/fonts/` cache-first (WASM, workers, alphaTab, Bravura); example media cache-first keyed **without the signature query**; images stale-while-revalidate. `skipWaiting: false` + `clientsClaim`.
- `lib/pwa.ts` (loaded after first render) registers `/sw.js` in production builds, raises "A new version is ready" (held while playing), asks `navigator.storage.persist()` on `appinstalled` or when standalone, and posts `CACHE_PAGE` for `/start`, `/library` and practice pages reached by client-side navigation (they never pass the SW as navigations). iOS hint: app shell only, when `navigator.standalone === false`.
- Offline: after one online visit, `/start` and an example song's practice screen reload offline and play (Chromium, WebKit; `e2e/pwa.spec.ts`). The Claude desktop app's embedded browser refuses SW registration. Explicit "make available offline" with OPFS stems is not built.

## 8. i18n
English only; **Paraglide JS 2** (`@inlang/paraglide-js`, compiled and tree-shaken). Avoid the unscoped `paraglide-js` npm name (security placeholder). All user-facing strings, including pipeline `reasons` codes, map to message keys; the catalogue is `27` §5.6.

## 9. Performance budgets
| Metric | Budget |
|---|---|
| Landing LCP (4G, mid-range phone) | ≤ 2.5 s (Lighthouse uses `throttlingMethod: devtools`: Lantern's simulated LCP counts module scripts as LCP dependencies and overstates it) |
| **Practice route JS** (alphaTab and WASM excluded) | **≤ 360 KB gzip**, enforced in CI (`pnpm --filter @splitune/web budget -- --enforce`); raising it needs the owner. The owner raised it from 320 KB to 360 KB on 2026-12-21, after the Practice and Fix mode redesign measured 316.1 KB |
| alphaTab, fonts, `dsp.wasm` | lazy, cached by the SW after first load |
| Practice route open to playable (cached song) | ≤ 1.5 s |
| Main-thread long tasks during playback | none > 50 ms |

Keeping the route under budget (`12` §10 lists what loads lazily):
- Load on demand: the alphaTab view (`@splitune/notation/view`), chord sheet, every popover body, tooltip popups, speed panel, audio-engine module, waveform canvas, glance and video views, editor contents. Anything new on this route needs the same treatment.
- Contract modules every screen imports must not share a module with page-specific schemas (`plan.ts` vs `billing.ts`); `@splitune/contracts` has `"sideEffects": false`.
- Route `loader`s and non-component route options sit in the entry chunk (pricing's loader imports the billing client dynamically); a `useQuery` in shell code merges the API client's chunk into the entry, so the shell reads `me` from route context and callers refresh it with `reloadMe()` + `router.invalidate()`.
- Analytics events go through a static queue (`lib/track.ts`); the sender loads with the service worker after first render (`lib/after-render.ts`). A new lazy-import site costs 0.8 KB (Vite's preload helper).
- Build output varies by checkout path: only same-path builds compare.

## 10. Security headers
CSP (`frame-src` YouTube, `worker-src 'self' blob:`, `script-src 'self' 'wasm-unsafe-eval'`), no COEP/COOP, `Permissions-Policy` allowing `microphone=(self)` only where needed: `app/server/headers.ts`, details in `17`. Static files get `nosniff` and the referrer policy from a Nitro route rule (`BASE_HEADERS`).
