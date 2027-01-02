---
title: UI quality workflow and design review
---

# UI quality workflow and design review

How Splitune keeps its UI consistent, accessible, fast and faithful to the design system: Storybook as the component workbench, automated checks (tokens, colour vision, a11y, targets, keys, motion, performance, visual regression), the design QA checklist every UI change passes, the scoring used to audit a screen, and the owner's usability and music-stand rounds. Tokens and components: `26-design-system.md`; screens and copy: `27-screens-flows-and-content.md`; the wider test pyramid: `18-testing-strategy.md`.

> **Personal mode (`25-personal-mode.md`):** everything here is free and local: no Chromatic, no hosted review UI, no device cloud. Usability rounds are the owner plus a few friends.

## TL;DR
- **Storybook** in `apps/web`: every `app/ui` and `packages/notation` component and every screen has one story per state, rendered under an Appearance (Dark / Light / Stage) × Contrast × Density × Distance × Reduced-motion toolbar; axe runs with `test: 'error'`; `test:stories` runs them in Chromium, and CI adds WebKit nightly.
- **Token tests** fail the build if any pair in `26` §4.6 drops below its WCAG minimum in any of the six contexts, leaves sRGB gamut, if two stem colours fall under 12 ΔE2000 under simulated CVD, or if any two surfaces of a ramp reach 3:1 (so a grey fill can never be a state).
- **The token lint** fails on raw colours, palette classes, retired token and utility names, a weight other than 400 or 500, a removed focus outline and one-off motion.
- **The visual source is the code**: screens are reviewed against `26`, the tokens and Storybook in both themes.
- **Measured acceptance for the practice screen:** the notation gets at least 70 % of 1440×900 and 55 % of 375×812 in the default state; a 4-bar loop at 70 % with a count-in is three keys; nothing overflows or overlaps at 375 px.
- **Accessibility gates:** target-size probe (64 for Play, 48 for every other practice control, 44 everywhere else, 88 in Stage, 24 only for song-map section chips on a fine pointer), focus-not-obscured probe, keyboard-only journeys, single-key shortcuts off, reduced-motion runs, no flash over 3/s, colour-not-alone review. §3 says which of them no test covers yet.
- **Performance gate:** Long Animation Frames, forced layout and p75 practice-action latency on the practice screen in Chromium with CPU throttling.
- **Visual regression** with Playwright in the pinned Docker image.

## 1. Where UI code lives
| Path | Contents |
|---|---|
| `packages/ui-tokens` | Primitives, themes, Tailwind mapping, fonts CSS, typed token metadata, token tests |
| `apps/web/app/ui/` | shadcn/Base UI components (owned after generation), the Splitune kit (`26` §12), icons |
| `apps/web/app/features/*/` | Feature components composed from `app/ui`; no new visual primitives here |
| `packages/notation` | `AlphaTabView` and overlay, rolls, grids, keyboard and fretboard diagrams |
| `apps/web/.storybook/` | Storybook config, decorators, test setup |
| `apps/web/e2e/` | Playwright E2E, a11y, focus, target, perf specs; `e2e/visual/` with baselines in `__screenshots__/` |

Rule: a feature that needs a new visual pattern adds it to `app/ui` with stories first, then uses it.

## 2. Storybook
- **Addons:** `@storybook/react-vite`, `@storybook/addon-a11y`, `@storybook/addon-vitest` (Vitest browser mode, Playwright provider); versions in `package.json`. Stories run the shared `vite.base.ts`, React Compiler included, so they test the code that ships.
- **Toolbar globals and decorators:** Appearance (**Dark**, **Light**, Stage, and **Side by side**: the story twice, in `data-appearance="dark"` and `"light"` subtrees), Contrast (normal / more), Density (browse / practice), Distance (Desk / Music stand / Floor), Reduced motion, Pointer (fine / coarse, for target sizes). Decorators set the same `data-*` attributes as the app (`26` §2), so stories prove the real theming path.
- **Story conventions:** `Component.stories.tsx` beside the component; one story per state from `26` §12.3 (`Default`, `Focus`, `Pressed`, `On`, `Disabled`, `Loading`, `Error`, plus domain states like `Unsure`, `EditedByYou`, `Sounding`, `RoughStem`, `LadderClimbing`); stories render in Dark, the default, and each file has one Light story of its main state (or the side-by-side global): the token tests (§3) already prove every colour pair in both themes. Another theme or viewport gets its own story only when its `play` asserts something that differs there, or a visual baseline (§4) uses it; interaction tests with `play` functions for keyboard paths; realistic content (fixture songs, 80-character titles, two-digit frets, F♯m7♭5).
- **Screens:** `Screens/*` stories for every screen and state in `27` §3–§4 (Library with and without progress data, Add song per tab and state, Practice per layout and view, its Loop, Mix and Progress dialogs, the part picker and waiting screen, the Fix page, Settings sections, Billing, system states), rendered edge to edge with fixture data.
- **Fixtures:** `packages/contracts/fixtures` (the 8-bar Am–F–C–G example) and `apps/web/app/features/story-fixtures.ts`. Their dates are written against 22 Oct 2026, 10:00 UTC, where every story's clock starts (`.storybook/clock.ts`), so no story depends on the day it runs.
- **a11y:** `parameters.a11y.test = 'error'` globally (`.storybook/preview.tsx`). Open (s45): `runOnly` tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice`, so that `target-size` runs. A story may downgrade a rule only with a comment naming the WCAG criterion and why.
- **Commands:** `pnpm --filter @splitune/web storybook`, `storybook:build`, `test:stories` (every story in Chromium, a11y included; `--webkit` adds WebKit, which CI runs nightly).
- **WebKit without Web Audio:** Playwright's WebKit build for Windows has no `AudioContext`, so every story that waits for the practice screen's Play button would run out its 15 s. `test:stories` (`apps/web/scripts/stories.mjs`) asks the local WebKit whether it has Web Audio and, where it has not, runs the WebKit stories in the pinned Playwright Linux image through Playwright's loopback tunnel (Docker must be running; `PW_WEBKIT_WS_ENDPOINT` names a server that already is). That build's content process crashes at random on a long-lived page of practice stories, so there each story file is its own run and a run whose page crashed is started again (three attempts); a story that fails is never run again. Pass a project and story files to the script (`test:stories --project=storybook-webkit app/ui/mixer.stories.tsx`) instead of calling `vitest run --project=storybook-webkit` directly: the direct call stops at once on such a machine and says so. The image's containers run with a core limit of 1 byte, because under Docker Desktop each crash otherwise leaves a multi-gigabyte dump in `%TEMP%\wsl-crashes`.

## 3. Automated design checks
| Check | Where | Fails when |
|---|---|---|
| Contrast table | `packages/ui-tokens/src/contrast.test.ts` (colorjs.io) | Any pair in `CONTRAST_PAIRS` (`26` §4.6) drops below its minimum in any context (`dark`, `light`, `stage` × normal, more) |
| Translucency | same | A role or component token other than `--scrim` is translucent. Every surface, wash and line is the colour it says, so every pair is checked as it is drawn |
| Selection | same | Any two surfaces of a ramp (`--background`, `--panel`, `--raised`, `--hover`, `--wash`, `--pressed`) reach 3:1, or `--selected` is under 7:1 on any of them: a grey fill can never be the state, the ink edge always can (`26` §4.5) |
| Gamut | same | A semantic or component token resolves outside sRGB (the source must clamp, `26` §3) |
| CVD separation | `palette.test.ts` | Any two of `STEMS` (guitar, bass, drums, vocals, keys, other, mix) have ΔE2000 < 12 under normal vision or simulated protanopia, deuteranopia or tritanopia (Machado 2009), per context |
| Token structure | `tokens.test.ts` | A ramp step, role or component token is missing in a context; a ramp-backed role reads a different step in Dark and Light (`ROLE_STEPS`); an increased-contrast role is not one step further; a component token references a primitive; a type role is below 11 px or carries a weight other than 400 or 500; `BACKGROUND_HEX` disagrees with `--background` |
| Fonts | `scripts/fonts` test | A shipped WOFF2 lacks `tnum` or a glyph from `26` §6.1, or the preloaded file exceeds 80 KB |
| Raw values | `scripts/check-ui-tokens.mjs` (in `pnpm lint`) | `#hex`, `rgb(`, `hsl(`, `oklch(`… literals in `apps/**` or `packages/**` outside `ui-tokens`; Tailwind palette classes; one-off durations, delays and easings. In `apps/web/app/ui` (another folder with `--path`; all of `apps/web/app` is open, s45) also arbitrary colour, radius, font-size and shadow values and style-prop colour literals. Extend it, never suppress it |
| Retired names | same script | A retired utility or token (`bg-card`, `bg-muted`, `bg-accent`, `border-input`, `text-sm`, `rounded-lg`, `shadow-2`, `var(--popover)`…), each reported with the name that took over its job; or a weight utility other than `font-normal` and `font-medium` |
| Class merging | `apps/web/app/lib/utils.test.ts` | `cn()` drops a type role when it meets a text colour, or keeps two type roles, radii or shadows |
| Focus | same script | `outline: none`/`outline-none` without a `focus-visible:outline-*` replacement |
| CSS floor | `apps/web/scripts/css-floor.mjs` (after build) | `light-dark()`, relative colour syntax, `@scope` or native CSS nesting in the built CSS |
| Copy keys | `apps/web/app/copy-keys.test.ts` | A user-facing string in a screen is not a Paraglide message, a `27` §5.6 key is missing, or its copy differs from the catalogue (changed copy updates the test in the same step, per `27` §5.6) |
| a11y | Storybook (all stories) + Playwright pages (`@axe-core/playwright`, WCAG 2.2 AA tags) | axe serious/critical violations |
| Target size | Story `play` probe + E2E | An interactive element's border box (`getBoundingClientRect()`) is under: **64 × 64** for Play; **48 × 48** for every other practice control (transport, loop, count-in, speed −/+ and its readout, Loop, Mix, Felt clean, Not yet, the stem toggles); **88** tall for Stage's transport; **44 × 44** for anything else. Only exception: song-map section chips on a fine pointer, ≥ 24 × 24. Inline text links are exempt (WCAG) |
| Keys | `model/keymap.test.ts`, `input-mapper.test.ts`, E2E keyboard journey | A default key is bound to two actions; a practice action has no key; a slowed loop takes more than `4`, Shift+7, Space; a digit or Shift+digit acts with single keys off; the pedal's two sides do not follow the moment (play, pass, Fix); a practice key is swallowed inside the Loop or Mix dialog |
| Music leads | `practice.stories.tsx` (`layoutHolds`) | The notation's box is under 70 % of a 1440×900 viewport or under 55 % of 375×812 in the default state, or any transport control overflows or overlaps another at 375 px |
| Phone fit | Open (s43): the rule and its test belong to the phone and Stand view work | On a coarse-pointer phone at 844 × 390, 667 × 375 and 390 × 844, Floor preset: the tab system leaves its notation box, a digit is under 18 px or over `--read-tab`, or the chord strip doesn't land on the playhead's bar after it scrolls |
| Focus not obscured | `e2e/visual/focus.spec.ts` (sticky app bar), `practice.stories.tsx` (the transport); sheets and dialogs open (s45) | For each Tab stop on key screens, with the transport, sheets and dialogs open, the focused element is fully covered (`elementFromPoint` at several points) — WCAG 2.4.11 |
| Token membership | Open (s45), E2E | A rendered element's computed `color`, `background-color`, `border-color`, `outline-color`, `fill` or `stroke` is not a resolved token value of the active context |
| Motion | Stories with `reducedMotion: 'reduce'` | A non-essential animation runs (computed `animation-name` / `transition-duration`), or the playhead stops |
| Flashing | Open (s42), a unit test of the beat-pulse schedule (`21` V9) | More than 3 changes a second at any tempo or subdivision, or a pulse wider than the dot |
| Feedback timing | `e2e/perf/budgets.spec.ts` | A key, pedal or tap shows no pressed state or PedalHud within 100 ms |
| Performance | Chromium perf spec | §3.1 |
| Bundle | `pnpm --filter @splitune/web budget --enforce` | Practice route JS over **360 KB gzip** (alphaTab and WASM excluded). Lazy-load every new panel, dialog and view (`12` §10 lists what loads outside it). Raising it needs the owner |

### 3.1 Performance gate (practice screen)
1. **Baseline:** `apps/web/e2e/perf/perf-baseline.json`, recorded by `practice-record.spec.ts` on the practice screen in Chromium with CDP CPU throttling 4×: Long Animation Frames over 20 s of looped playback with count-in (`PerformanceObserver({type: 'long-animation-frame'})`), forced style/layout during steady playback, and p75 latency (Event Timing, N ≥ 10) for play/pause, loop nudge, speed step and a mixer fader key step. Never edited to pass.
2. **Gate:** no LoAF attributed to playhead, song-map or roll code; no forced layout from app scripts during steady playback; p75 practice-action latency ≤ 100 ms; no regression beyond 10 % of the baseline on any measure.
3. Rules that keep it green: the playhead and rolls move by `transform` only; no layout reads in the rAF callback; the waveform is drawn once and only the overlay moves; no `backdrop-filter`, large blur or animated shadow over the notation or waveform; font swap can’t reflow the transport (metric-matched fallbacks).

## 4. Visual regression
- **Tool:** Playwright 1.64 `expect(page).toHaveScreenshot()` over the built Storybook's `Screens/*` stories (fixture data, fixed clock `2026-10-22T10:00Z`, UTC, `en-GB`), `maxDiffPixels: 20`, animations disabled, caret hidden, volatile UI masked.
- **Stable rendering:** `mcr.microsoft.com/playwright:v1.64.1-noble` as `linux/amd64` (`apps/web/scripts/visual.mjs`; `pnpm --filter @splitune/web e2e:visual`, `e2e:visual:update`). The image is pulled once per machine. CI compares Chromium on every push and WebKit nightly, so an intended change updates both browsers' baselines.
- Baselines are regenerated, never loosened. A baseline update shows every diff image to the reviewer.
- **Matrix (Chromium and WebKit; `e2e/visual/screens.spec.ts`):** phone is 390 × 844 (touch), tablet 1180 × 820, desktop 1440 × 900.

| Screen (fixture data) | Themes | Viewports |
|---|---|---|
| Home, Library, Add song (file picked) | Dark, Light | All |
| Practice: Tab with a loop on | Dark, Light, Stage | All |
| Practice: chords for a part without notation; stems expired | Light | Tablet |
| The Fix page: a chord asked about | Dark, Light | All |
| The Fix page: every spot checked | Light | Phone, desktop |
| Waiting screen (`27` §3.7.3), part picker (`27` §3.7.8) | Dark, Light | All |
| The part menu open (`27` §3.7.7) | Dark, Light | Tablet, desktop |
| The parts on a phone | Dark, Light | Phone |
| Billing: Free, Plus, past due | Dark, Light | All |
| Billing: cancelling, refunded; mock checkout; Settings → Display & practice, Privacy & data | Light | Phone, desktop |
| Account deleted | Light | Phone |

`e2e/visual/components.spec.ts` adds the component rows at 1440 × 900, both themes side by side. Open (s45): system states (unsupported, 404, failure card, delete dialog), sign-in, pricing, Practice Tab at increased contrast, and any screen s41b–s43 add.

- Baselines in `apps/web/e2e/visual/__screenshots__/` are committed test expectations; update only with an intentional UI change, in the same commit.

## 5. Design QA checklist (definition of done for UI changes)
Run on the changed screens. Record pass/fail in the step report.

**Fidelity** (to `26` and Storybook)
- [ ] The screen matches `26` in both themes at 390, 1180 and 1440: the colour, type, shape and component rules of `26` §4–§12.
- [ ] Uses only tokens and `app/ui` components; no one-off colours, radii, shadows, font sizes or arbitrary values.
- [ ] One primary (filled ink) action per view; selected, current and "on" are an ink edge, line, check or inversion, never a grey fill (`26` §4.5); colour appears only for status, stems, hands and "unsure", each with a second cue.
- [ ] The music leads: on practice the notation has its share (§3 "Music leads") and nothing floats on it but the count-in and a video; in the library a song shows its music.

**Visual quality**
- [ ] Hierarchy uses the `26` §6.2 scale; numbers that change are Figtree with tabular figures and don't change width; JetBrains Mono only for tab digits, keycaps, shortcut hints and ids.
- [ ] Alignment on the 4 px grid; gutters per `26` §7; no orphaned elements or uneven gaps.
- [ ] Long content: 80-character titles, two-digit frets, F♯m7♭5, 20-minute songs, 99+ unsure spots, empty and one-item lists.
- [ ] Looks right in Dark and Light, at normal and increased contrast.

**Practice at a distance**
- [ ] Tab digits and the current chord are readable from 0.75 m on a tablet at Music stand and from 1.5 m at Floor, without leaning in.
- [ ] Main practice controls hit reliably with a knuckle while holding a pick (10 tries, ≥ 9 hits).
- [ ] Every action has a key, listed in the shortcuts overlay; a slowed loop is three keys; a two-button pedal runs a session (right is go, left is again) without the page scrolling; the HUD confirms within 100 ms; ↑/↓ never change speed.

**Accessibility (WCAG 2.2 AA)**
- [ ] Keyboard-only pass in visual order; focus always visible and never hidden by the transport, sheets or dialogs (2.4.11).
- [ ] Targets per `26` §8: 64 for Play, 48 for every other practice control, 44 everywhere else, nothing under 24 (2.5.5, 2.5.8); every drag has a single-pointer alternative (2.5.7).
- [ ] Single-key shortcuts can be switched off and are then inert (2.1.4); pausing playback stops scrolling (2.2.2).
- [ ] Colour never the only cue (confidence, stems, status, selection, the downbeat, "Rough"); checked with a CVD simulator in both themes (1.4.1, 1.4.11).
- [ ] 200 % text zoom and 320 px reflow on browse screens (1.4.4, 1.4.10).
- [ ] Reduced motion: page turns, stepped playhead, no fades, static beat readout; nothing flashes more than 3 times a second (2.3.1).
- [ ] Forced-colours spot check in Chromium emulation.
- [ ] Names for icon buttons with state ("Count-in, 1 bar, on"); polite announcements for stage milestones and pedal actions only; `role="progressbar"` with `aria-valuetext`; notation text alternative present (`12` §9).

**States and copy**
- [ ] Empty, loading, partial, error and offline states from `27` §4 implemented and storied (§2).
- [ ] Copy from `27` §5.6–§5.7; style rules (sentence case, verbs, numerals, units, 1-based bars, frequency wording).
- [ ] Locks and limits follow `23` §5; claims follow the `27` §3.1 honesty gates.

**Performance feel**
- [ ] No layout shift when artefacts arrive; skeletons match the final layout; the transport never moves.
- [ ] §3.1 gate green; route budget green.

## 6. Usability rounds and the music-stand test (personal mode)
- **G5 music-stand reading test (owner, before the final merge):** Dark vs Light on the same static Practice screen and song; laptop on a desk at 0.5 m, iPad on a stand at 0.75 m (portrait and landscape), tablet or phone on the floor at 1.5 m; daylight by a window, evening room light, a nearly dark room. Tasks: read the current and next chord while playing; read a fret sequence with 1/7, 3/8, 6/0; find the bar being played after looking away; recognise "?" and the dashed outline. Measures: misreadings, time to find the place again, leaning in, eye strain and preference after 20 minutes. **Decision rule:** Dark equals or beats Light everywhere → Dark is the default everywhere; Light wins only in daylight → Dark stays default, Light one tap away in the Aa popover with a one-time suggestion on tablets; Light clearly wins most conditions → Light is the default for Practice (and Stand view, open, s43), Dark stays the default for marketing, Library and dark rooms. The result may retune `26` §6.3.
- **Task round** (owner + 3–5 friends who play; include a beginner and, if possible, a player over 45; own instrument, a stand, bright and dim rooms; think-aloud, no help unless stuck for 60 s):

| Task | Success | Target |
|---|---|---|
| From a fresh browser, reach a slowed loop of the example song's guitar part | Loop playing at ≤ 80 % | ≤ 5 min |
| Add a song from a file, loop bars 9–12 at 70 % with count-in, mark a clean pass using only keys or a pedal | All steps done | Loop in ≤ 2 actions; ≤ 4 min after it plays |
| Find and fix a chord marked unsure | Edit saved and visible after reload | ≤ 2 taps to an alternative; can say what "?" means |
| Set up a pedal from its factory mode | Left and right mapped, each confirmed by the HUD | < 30 s |
| With the phone on a stand, change speed and count-in without the desktop | Done from the transport | No drag needed |
| With hands on the instrument, loop four bars at 70 % and rate three passes | Done with `4`, Shift+7, Space and the pedal | No pointer used |

Also ask: "From where you're sitting, read me bar 6." and "What does Splitune think it got wrong, and how often?" Log findings with severity in the step report; fix severity-1 issues before the next gate.
- **Device checks (G5):** pedals (AirTurn modes 2/3/5, iRig BlueTurn) through Settings → Keyboard & pedal (the wizard is open, s43); iPad Safari and the installed PWA (wake lock for 15 minutes; Web Push once s44 builds it); audio sync and latency by ear with wired and Bluetooth headphones after setting the sound delay (offset ≤ 25 ms; tap-along is open, s42).

## 7. Review rubric for "beautiful and professional"

### 7.1 Screen score
A screen is scored 1–5 against `26` (§4–§13), the checklist of §5, the points below and five questions: is the music the hero; can a learner start practising in the fewest steps; is every practice action one key or one pedal press away; is the hierarchy clear without colour; are hit targets and contrast within the numbers. **5** meets the checklist with only polish left; **4** is sound with minor issues; **3** works but has several medium issues or one serious one; **2** has serious problems in hierarchy, flow or accessibility; **1** is broken. Issues are critical (blocks a task or fails WCAG AA), high, medium or low. A screen ships at 4 or more with no critical issue.

What `26` and §5 don't say:
- **Type:** Figtree 400 at 13 px or less doesn't halate on Dark in the music-stand test (§6); if it does, it goes to 500.
- **Contrast:** ratios are never rounded (2.999 fails); placeholders and hover text count; large text (3:1) starts at 24 px, since Figtree is 400 or 500. APCA is an extra check at most.
- **States:** hover, active and focus have more contrast than rest, and hover never weakens another indicator.
- **Keyboard:** modals trap focus and return it on close; Esc closes every dialog and popover; sticky bars set `scroll-padding`. Navigation is real `<a>` links, and state lives in the URL.
- **Forms:** clicking a label focuses its control; a checkbox or radio shares one target with its label. Validate on blur or submit, and move focus to the first error. Submit is disabled only while the request runs. Never block paste; set `autocomplete`, `type` and `inputmode`.
- **Loading:** a skeleton or spinner, once shown, stays at least 300 ms.

### 7.2 Craft
Each item 1–3; a screen ships at ≥ 2 on every item.
| Item | 3 looks like |
|---|---|
| Focus | The music (or the screen's one task) is unmistakably the main thing |
| Restraint | Black, white and greys; chrome that recedes; the ink marks now, the loop, the selection and the one primary action; colour only for status, stems, hands and "unsure"; no gradients, glows or glass |
| Rhythm | Spacing follows the scale; edges line up across regions |
| Typography | Sizes by role, two weights, numbers that never jump; nothing below 11 px |
| Consistency | Same component, same behaviour, same words everywhere; both themes feel like one product |
| Honesty | Uncertainty in frequencies, limits and failures visible and explained, no promises the app can't keep |
| Calm | Nothing blinks, nags or celebrates without being asked |

## 8. Acceptance before the redesign is done (s45)
Step s45 shows each row, by a test in the repo's commands or by the owner. Minimums and thresholds are never lowered, and a baseline is never edited to pass. §3 names the checks that exist.

| Criterion | Threshold | Check |
|---|---|---|
| Colour never the only signal (1.4.1), non-text contrast (1.4.11) | Confidence, loop, clean / not yet, Rough and downbeat have a shape or text; ≥ 3:1 | Token tests; colour-vision screenshots of every screen (Chromium `Emulation.setEmulatedVisionDeficiency`) + G4 |
| Text contrast (1.4.3) | ≥ 4.5:1 in Dark, Light and increased contrast, incl. tab digits and notation strokes | Token tests; axe |
| Single-character shortcuts (2.1.4) | Can be turned off; then inert | Test |
| Pause, stop, hide (2.2.2) | Pausing stops scrolling. Not met on Home, whose two moving pictures have no pause by the owner's decision (`26` §10) | Test (Scroll follow mode, phone strip, Stand view if built) |
| Flashing (2.3.1) | ≤ 3 a second at any tempo; small area | s42's schedule test + G4 |
| Focus not obscured (2.4.11) | Transport, dialogs, sheets and the pass question never fully cover focus | Keyboard test with each open |
| Dragging (2.5.7) | Loop handles, faders and tempo have steps or a field | Test without drag |
| Target size | `26` §8 | Border-box probe on every screen and layout |
| Reduced motion | Page turns, stepped playhead, no fades, static beat readout | Stories or e2e with `reducedMotion: 'reduce'` |
| Feedback | Every key and pedal confirmed ≤ 100 ms | Timing test |
| Play-along latency | Tap-along exists, range −150…+500 ms; offset ≤ 25 ms after calibration | Unit tests (range) + G5 (by ear) |
| Loop efficiency | Loop in ≤ 2 actions, < 3 s; app open to first audible pass < 10 s | Count and time both on the dev stack + the task round (§6) |
| Pedals | A pair in < 30 s with AirTurn modes 2, 3, 5 and the iRig modes, on iPadOS Safari, Android Chrome and desktop | Scripted key sequence per mode + G5 (hardware) |
| Wake lock | Screen doesn't dim for 15 min in a tab and the installed PWA | G5 |
| Performance, bundle | §3.1; the practice route's budget (§3) | `practice-record.spec.ts` against `perf-baseline.json`; `budget --enforce` |
| Music-stand reading test, rubric | §6's decision rule for Practice's default theme; ≥ 2 on every item of §7.2 | G5 / G4 |

## Open questions
- Whether Vitest browser `toMatchScreenshot` on stories should replace page-level screenshots once every state has a story (fewer, more targeted baselines).
- The CVD threshold (12 ΔE2000) is met with a small margin; revisit with simulated stem lanes by eye.
