---
title: Web app architecture
---

# Web app architecture

Routing and rendering modes, state, data fetching, PWA/offline, i18n and performance of `apps/web`.

The app runs on Nitro's **node** preset as the Railway service `app` (`25`), with the Hono API mounted inside it (`apps/web/app/server/api.ts`); the standalone `apps/api/src/server.ts` is dev only.

## TL;DR
- **TanStack Start on Vite with React and the React Compiler.**
- **State split:** server state in TanStack Query over the oRPC client; player state in an XState v5 actor; ephemeral UI state in Zustand; shareable view state in typed URL search params.
- **Heavy work stays off the main thread:** decode/stream Workers, the `music-core` Worker, the alphaTab Worker, the AudioWorklet.
- **Not cross-origin isolated** (`24` §5), so no `SharedArrayBuffer`.

## 1. Routes
| Routes | Render mode | Notes |
|---|---|---|
| Public pages, `/auth/*`, `/plans`, `/billing/mock-checkout`, `/account-deleted` | SSR | `/plans` is signed in only and outside the pathless layouts |
| `/start` | SSR shell, client onboarding | |
| `/library`, `/settings/*` | `data-only` SSR | The library's first page is prefetched on the server and dehydrated |
| `/songs/$songId/practice`, `/songs/$songId/edit`, `/start/saved`, `/unsupported` | `ssr: false` | |
| `/import` | redirect | To `/library?add=file`, `record` or `link` |

- Practice's search params are `Search` in its route file; what each does is `27` §1.
- The pathless layouts `_marketing`, `_app` (signed in), `_focus`, `_auth` and `_bare` are the five shells of `27` §1.
- No cache rule covers HTML: each document carries its own CSP nonce (`app/server.ts`), and the root route loads `me`.
- `app/paraglide/` and `app/routeTree.gen.ts` are generated and git-ignored (`pnpm --filter @splitune/web generate`, run by `typecheck`, `test`, `test:stories`, `storybook:build`). Production builds compile the messages into `.paraglide/` instead, so a build can run beside the dev server.

## 3. State management
| State | Tool | Persistence |
|---|---|---|
| Server data (songs, analyses, artefact metadata, usage) | TanStack Query + oRPC | Query cache |
| Analysis progress | `lib/analysis-events.ts` asks for the analysis again until it has ended (`04` "Following an analysis"), then refetches song + library | none |
| Player (transport, loop, count-in, assessment) | XState v5 actor (`12` §6) | `songs.player_state`, debounced PATCH |
| Effective artefacts (model output + corrections) | derived in the `music-core` Worker, memoised by artefact version, corrections rev and options | none |
| UI ephemeral | Zustand | none |
| Display preferences, practice defaults | Zustand `lib/display-store.ts`: `splitune.display` (bare object; the inline head script reads it) and `splitune.practice` | localStorage, per device |
| Learned keys, default mixes and click level, weekly goal | `keys-store.ts`, `mixer-prefs.ts` and `progress-goal.ts` in `features/practice` | localStorage, per device |
| Offline corrections and practice data | IndexedDB `splitune-practice` (`corrections`, `sessions`, `attempts`), UUIDv7 client ids, flushed on `online`/visibility and after each write | local |

- **Offline corrections:** effective ops = server ops by rev + pending local ops. Undo and redo are new `revert` ops, never deletions.
- The library polls the same way: the running analyses it names, and the list every 10 s while a song in it can change by itself.
- The server entry registers the in-process API route in `lib/api-fetch.ts`, so client modules never import server code.
- The oRPC client (`lib/api.ts`) asks a registered `LocalProcedures` first, so a visitor's example song is answered on the device through the same client and Query keys. `answeredLocally()` lets the resume PATCH skip it.
- The session query (`lib/session.ts`) is a bare fetch of `/v1/me`, so the landing page doesn't load the oRPC client or contract schemas.
- Billing and privacy have their own oRPC clients, so no other screen loads their schemas.
- Dates on server-rendered pages are formatted in UTC on the server and during hydration, then in the learner's zone (`useHydrated()` + `formatDate`): Railway's UTC otherwise causes hydration error #418.
- Zod runs jitless (head script in `__root.tsx`): the CSP has no `unsafe-eval`.

## 5. Capability detection
- `lib/capabilities.ts` probes at startup, cached per page. The fallback for each API is in `24` §3.
- Only AudioWorklet and WASM SIMD are hard requirements: without them the practice route redirects to `/unsupported`; import and the library stay available.
- The results are sent once per browser session as the analytics event `capability_probe`, with the browser and device class (`lib/telemetry.ts`, `16` §2).

## 6. PWA and offline
**Caches** (`app/sw.ts`, Serwist):

| What | Rule |
|---|---|
| The client build's JS/CSS/SVG/PNG/manifest | Precached, except workers and files over 600 KB (alphaTab's render chunk is left out) |
| Pages | Network-first (4 s) |
| `GET /v1/*` | Network-first (6 s); not auth, events, the data export or a song's own signed audio |
| A file's signed address (`/v1/artefacts\|examples/{id}/url`) | Network-first without a time limit, **stored without its signature**: it is only of use to find a kept file |
| Hashed `/assets/` and `/fonts/` | Cache-first (WASM, workers, alphaTab, Bravura) |
| Example media, and the learner's own stems and documents | Cache-first, keyed **without the signature query** |
| Images | Stale-while-revalidate |

- `skipWaiting: false` + `clientsClaim`.
- `lib/pwa.ts` loads after first render and registers `/sw.js` in production builds. It raises "A new version is ready" (held while playing) and asks `navigator.storage.persist()` on `appinstalled` or when standalone.
- It also posts `CACHE_PAGE` for `/start`, `/library` and practice pages reached by client-side navigation, which never pass the SW as navigations.
- The iOS install hint shows only in the app shell and only when `navigator.standalone === false`.
- **The learner's own files** (`lib/own-media.ts`, cache `own-media`): a file read whole is kept under its object path, which names the analysis and version, so a kept file is never stale. At most 500 MB; the least recently used make room, which also removes what an older analysis left. Cleared on sign-out, on account deletion and with the song. A browser without Cache Storage simply loads them again.
- **Offline:** after one online visit, `/start` and an example song's practice screen reload offline and play (Chromium, WebKit; `e2e/pwa.spec.ts`). So does the learner's own song once its stems have loaded, for as long as they are kept.
- The Claude desktop app's embedded browser refuses SW registration.
- Not built: an explicit "make available offline" with OPFS stems (`21` V10).

## 8. i18n
- English only; **Paraglide JS 2** (`@inlang/paraglide-js`, compiled and tree-shaken). Avoid the unscoped `paraglide-js` npm name (security placeholder).
- All user-facing strings, including pipeline `reasons` codes, map to message keys; the catalogue is `27` §5.6.

## 9. Performance budgets
| Metric | Budget |
|---|---|
| Landing LCP (4G, mid-range phone) | ≤ 2.5 s (Lighthouse uses `throttlingMethod: devtools`: Lantern's simulated LCP counts module scripts as LCP dependencies and overstates it) |
| **Practice route JS** (alphaTab and WASM excluded) | **≤ 360 KB gzip**, enforced in CI (`pnpm --filter @splitune/web budget --enforce`); raising it needs the owner |
| alphaTab, fonts, `dsp.wasm` | lazy, cached by the SW after first load |
| Practice route open to playable (cached song) | ≤ 1.5 s |
| Main-thread long tasks during playback | none > 50 ms |

Keeping the route under budget:
- Anything new on the practice route loads on demand (`12` §10); so do the audio-engine module and tooltip popups.
- Contract modules every screen imports must not share a module with page-specific schemas (`plan.ts` vs `billing.ts`); `@splitune/contracts` has `"sideEffects": false`.
- Route `loader`s and non-component route options sit in the entry chunk, so pricing's loader imports the billing client dynamically.
- A `useQuery` in shell code merges the API client's chunk into the entry, so the shell reads `me` from route context and callers refresh it with `reloadMe()` + `router.invalidate()`.
- Analytics events go through a static queue (`lib/track.ts`); the sender loads with the service worker after first render (`lib/after-render.ts`).
- A new lazy-import site costs 0.8 KB (Vite's preload helper).
- Build output varies by checkout path: only same-path builds compare.

## 10. Security headers
Set in `app/server/headers.ts`; policy and reasons in `17` §5.
