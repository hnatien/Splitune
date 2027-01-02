---
title: UI quality workflow and design review
---

# UI quality workflow and design review

How a UI change is checked: stories, automated checks, the review checklist, the scoring of a screen and the owner's rounds. Tokens and components are `26-design-system.md`, screens and copy `27-screens-flows-and-content.md`, the wider test pyramid `18-testing-strategy.md`, and the commands for a UI-only change `.claude/rules/web-ui.md`.

Everything here is free and local (`25-personal-mode.md`): no Chromatic, no hosted review UI, no device cloud.

**What enforces what.** §3 gives each check one of these:

- **push:** CI runs it on every pull request and push to `dev`, and a failure is red.
- **nightly:** CI runs it at 02:00 and on a manual run of the workflow, never on a push.
- **local:** nothing in CI runs it. Someone runs it by hand.
- **manual:** a person looks (§5, §6, §7).
- **open:** the rule stands but no check exists. Look by hand until the named step builds it.

## 1. Where UI code lives

- Components and the Splitune kit are in `apps/web/app/ui`, tokens in `packages/ui-tokens`, notation drawing in `packages/notation`.
- A feature that needs a new visual pattern adds it to `app/ui` with stories first, then uses it. Feature folders hold no visual primitives of their own.

## 2. Storybook

- **Stories test the code that ships:** they run the shared `vite.base.ts`, React Compiler included, and the toolbar globals set the same `data-*` attributes as the app (`26` §2).
- **What gets a story:** every component in `app/ui` and `packages/notation`, and every screen and state of `27` §3–§4 (`Screens/*`).
- **One story per state** of `26` §12.3, plus the component's own states (`Unsure`, `RoughStem`).
- **Stories render in Dark, the default.** Each file has one Light story of its main state, or the side-by-side global. The token tests already prove every colour pair in both themes.
- **Another theme or viewport gets its own story only** when its `play` asserts something that differs there, or a visual baseline (§4) uses it.
- **Keyboard paths** are tested in `play` functions.
- **Content is realistic:** fixture songs, 80-character titles, two-digit frets, F♯m7♭5.
- **No story depends on the day it runs:** every story's clock starts at 22 Oct 2026, 10:00 UTC, and the fixtures' dates are written against it.
- **Accessibility:** any axe violation fails the story. A story may turn a rule down only with a comment naming the WCAG criterion and the reason. Open (s45): `runOnly` with `wcag22aa`, so that axe's `target-size` runs.

**WebKit stories** (`test:stories --webkit`, `apps/web/scripts/stories.mjs`):

- Playwright's WebKit for Windows has no `AudioContext`, so there the script runs the stories in the pinned Linux image. Docker must be running, unless `PW_WEBKIT_WS_ENDPOINT` names a server that already is.
- For one file, pass the project and the file to the script: `test:stories --project=storybook-webkit app/ui/mixer.stories.tsx`. Calling `vitest run` directly stops at once on such a machine.
- On Linux, WebKit's content process crashes at random on a long-lived page. So each story file is its own run, and only a run whose page crashed is started again, three attempts in all. A story that fails is never run again.
- The containers run with a core limit of 1 byte, because each crash under Docker Desktop otherwise leaves a multi-gigabyte dump.

## 3. Automated design checks

| Check | Runs | Where | Fails when |
|---|---|---|---|
| Contrast table | push | `packages/ui-tokens/src/contrast.test.ts` | A pair in `CONTRAST_PAIRS` is under its minimum (`26` §4.6) in any of the six contexts |
| Translucency | push | same | A role or component token other than `--scrim` is translucent, since a pair is only checked as drawn if its colours are opaque |
| Selection | push | same | Two surfaces of a ramp reach 3:1, or `--selected` is under 7:1 on any of them (`26` §4.5) |
| Gamut | push | same | A role or component token resolves outside sRGB |
| CVD separation | push | `palette.test.ts` | Two of `STEMS` are under 12 ΔE2000 for normal vision or simulated protanopia, deuteranopia or tritanopia (Machado 2009), in any context |
| Token structure | push | `tokens.test.ts` | A token is missing in a context; a ramp-backed role reads a different step in Dark and Light; an increased-contrast role is not one step further; a component token reads a primitive; a type role is under 11 px or has a weight other than 400 or 500; `BACKGROUND_HEX` disagrees with `--background` |
| Fonts | push | `scripts/fonts/fonts.test.mjs` | A shipped WOFF2 lacks tabular figures or a glyph `26` §6.1 needs, or the preloaded file is over 80 KB |
| Raw values | push | `scripts/check-ui-tokens.mjs` (`pnpm lint`) | A colour literal in `apps/**` or `packages/**` outside `ui-tokens`; a Tailwind palette class; a one-off duration, delay or easing. In `apps/web/app/ui` only, also an arbitrary colour, radius, font size or shadow, or a colour literal in a style prop. Check another folder with `--path <dir>`; covering all of `apps/web/app` is open (s45). Extend the script, never suppress it |
| Retired names | push | same | A retired utility or token (reported with the name that took over), or a weight utility other than `font-normal` and `font-medium` |
| Focus outline | push | same | `outline-none` or `outline: none` without a `focus-visible:outline-*` replacement, except in the command palette (`26` §9) |
| Class merging | push | `apps/web/app/lib/utils.test.ts` | `cn()` drops a type role beside a text colour, or keeps two type roles, radii or shadows |
| CSS floor | push | `apps/web/scripts/css-floor.mjs`, after a build | The built CSS has `light-dark()`, relative colour syntax, an empty `var(--x,)` fallback, `@scope` or native nesting |
| Copy keys | push | `apps/web/app/copy-keys.test.ts` | A screen's string is not a Paraglide message, or a key pinned in the test's `CATALOGUE` (`27` §5.6) is missing or differs. Changed copy updates the test in the same commit |
| Accessibility, stories | push (Chromium), nightly (WebKit) | every story | axe finds any violation |
| Accessibility, pages | push (Add song and the library, in `e2e:smoke`), nightly (practice, Fix and onboarding too) | `expectAccessible` in `e2e/` | axe finds a serious or critical violation (WCAG 2.0–2.2 A and AA tags) |
| Target size | push (Chromium), nightly (WebKit) | `play` functions (`expectTargets`; `transportWhole` for the transport) | A control's border box is under its minimum in `26` §8. Only the stories that measure are covered. A probe on every screen and layout is open (s45). Inline text links are exempt (WCAG) |
| Keys | push | `model/keymap.test.ts`, `input-mapper.test.ts`, stories | A key is bound to two actions; a practice action has no key; a slowed loop takes more than `4`, Shift+7, Space; a digit acts with single keys off; the pedal's sides don't follow the moment (play, pass, Fix); a practice key is swallowed inside Loop or Mix |
| Keyboard journey | nightly | `e2e/a11y.spec.ts` | A visitor can't get from onboarding to a loop, passes, speed, mute and the mixer without a pointer |
| Music leads | push (Chromium), nightly (WebKit) | `practice.stories.tsx` (`layoutHolds`) | The notation is under 70 % of a 1440×900 viewport or 55 % of 375×812 in the default state, or a transport control overflows or overlaps at 375 px |
| Focus not obscured (2.4.11) | push (Chromium), nightly (WebKit) | `e2e/visual/focus.spec.ts` (the library under its sticky bar), `practice.stories.tsx` (the transport and pass prompt) | A focused element is fully covered (`elementFromPoint` at several points). Sheets and dialogs are open (s45) |
| Reduced motion | push (Chromium), nightly (WebKit) | stories with the `motion: 'reduce'` global | An animation that isn't essential runs, or the playhead stops |
| Visual regression | push (Chromium), nightly (both) | §4 | A screenshot differs from its baseline |
| Bundle | push | `pnpm --filter @splitune/web budget --enforce` | The practice route's JS is over **360 KB gzip**, without alphaTab and WASM. Lazy-load every new panel, dialog and view (`12` §10 lists what loads outside it). Raising it needs the owner |
| Practice timing | nightly | `e2e/perf/budgets.spec.ts` (Chromium) | §3.1 |
| Practice record | local | `perf:record` (`e2e/perf/practice-record.spec.ts`) | It asserts nothing: §3.1 |
| Phone fit | open (s43) | | On a coarse-pointer phone at 844 × 390, 667 × 375 and 390 × 844, at Floor: the tab system leaves its box, a digit is under 18 px or over `--read-tab`, or the chord strip doesn't land on the playhead's bar after it scrolls |
| Token membership | open (s45) | | A rendered element's computed colour is not a token value of the active context |
| Flashing | open (s42) | a unit test of the beat-pulse schedule (`21` V9) | More than 3 changes a second at any tempo or subdivision, or a pulse wider than the dot |

### 3.1 Performance gate (practice screen)

1. **Nightly, asserted** (`budgets.spec.ts`):
   - no Long Animation Frame over 50 ms in 12 s of looped playback, at full CPU speed;
   - the HUD within 100 ms of the key, for six keys (↑, ↓, `,`, `.`, Shift+`.`, L);
   - a capo change redrawn within 300 ms (median) with the CPU slowed 4×.
   - The cursor within a frame of the audio clock (p95) is asserted only on a local run.
2. **By hand, against the baseline:** `perf:record` writes a record, which a person compares with `apps/web/e2e/perf/perf-baseline.json`.
   - Method: Chromium, CPU slowed 4×, 20 s of looped playback with its count-in; long frames by script, forced layout, and p75 latency (12 samples each) of play/pause, a loop nudge, a speed step and a fader step.
   - It passes when no long frame comes from playhead, song-map or roll code, no app script forces layout in steady playback, p75 latency is at most 100 ms, and nothing is over 10 % worse than the baseline.
   - The baseline is never edited to pass.
   - **Gap:** nothing compares the two automatically, and the baseline dates from 2026-11-08 (`7b740c5`, the owner's Windows PC), before the practice screen was redesigned. Record it again on that machine before using the 10 % rule.
3. **Rules that keep it green:**
   - the playhead and rolls move by `transform` only;
   - no layout is read in the rAF callback;
   - the waveform is drawn once and only its overlay moves;
   - no `backdrop-filter`, large blur or animated shadow lies over the notation or waveform;
   - a font swap can't reflow the transport (`26` §6.1).

## 4. Visual regression

- **Tool:** Playwright's `toHaveScreenshot()` over the built Storybook's stories, with fixture data, the clock fixed at `2026-10-22T10:00Z`, UTC, `en-GB`, `maxDiffPixels: 20`, animations off, the caret and volatile UI hidden.
- **Where it renders:** the pinned image `mcr.microsoft.com/playwright:v1.64.1-noble` as `linux/amd64` (`apps/web/scripts/visual.mjs`), so Docker must be running. Commands: `pnpm --filter @splitune/web e2e:visual`, `e2e:visual:update`.
- **CI** compares Chromium on every push and both browsers nightly. An intended change therefore updates both browsers' baselines.
- **Baselines** are regenerated, never loosened, only for an intended change and in the same commit. The reviewer sees every diff image.
- **Viewports:** phone 390 × 844 (touch), tablet 1180 × 820 (touch), desktop 1440 × 900.

**Matrix:** `MATRIX` in `e2e/visual/screens.spec.ts` covers the key screens in Dark and Light at all three viewports, Practice also in Stage, and rarer states in Light alone. `components.spec.ts` adds the components in both themes at desktop size. Open (s45): system states (unsupported, 404, failure card, delete dialog), sign-in, pricing, Practice Tab at increased contrast, and any screen s41b–s43 add.

## 5. Design QA checklist (definition of done for UI changes)

Manual. Run it on the changed screens and record pass or fail in the step report. It names what to look at; the rules are in the section given.

**Fidelity** (to `26` and Storybook)
- [ ] The screen matches `26` §4–§12 in both themes at 390, 1180 and 1440.
- [ ] Only tokens and `app/ui` components: no one-off colours, radii, shadows, font sizes or arbitrary values.
- [ ] One primary action per view; selection is never a grey fill; colour only carries a meaning, with a second cue (`26` §1.2, §4.5).
- [ ] The music leads: the notation has its share (§3) and nothing floats on it but the count-in and a video; in the library a song shows its music.

**Visual quality**
- [ ] Hierarchy uses the `26` §6.2 scale, and numbers that change don't change width.
- [ ] Alignment on the 4 px grid, gutters per `26` §7, no orphaned elements or uneven gaps.
- [ ] Long content: 80-character titles, two-digit frets, F♯m7♭5, 20-minute songs, 99+ unsure spots, empty and one-item lists.
- [ ] Looks right in Dark and Light, at normal and increased contrast.

**Practice at a distance**
- [ ] Tab digits and the current chord are readable from 0.75 m on a tablet at Music stand and from 1.5 m at Floor, without leaning in.
- [ ] Main practice controls are hit reliably with a knuckle while holding a pick (at least 9 of 10 tries).
- [ ] Every action has a key, listed in the shortcuts overlay; a slowed loop is three keys; the HUD confirms within 100 ms; ↑ and ↓ never change speed.
- [ ] A two-button pedal runs a session (right is go, left is again) without the page scrolling.

**Accessibility (WCAG 2.2 AA)**
- [ ] A keyboard-only pass follows the visual order; focus is always visible and never hidden by the transport, sheets or dialogs (2.4.11).
- [ ] Targets meet `26` §8 and nothing is under 24 (2.5.5, 2.5.8); every drag has a single-pointer alternative (2.5.7).
- [ ] Single-key shortcuts can be switched off and are then inert (2.1.4); pausing playback stops scrolling (2.2.2).
- [ ] Colour is never the only cue (confidence, stems, status, selection, the downbeat, "Rough"), checked with a colour-vision simulator in both themes (1.4.1, 1.4.11).
- [ ] Browse screens hold at 200 % text zoom and at 320 px (1.4.4, 1.4.10).
- [ ] Reduced motion: page turns, a stepped playhead, no fades, a static beat readout. Nothing flashes more than 3 times a second (2.3.1).
- [ ] Forced colours, by spot check in Chromium's emulation.
- [ ] Icon buttons with state say it ("Count-in, 1 bar, on"); only stage milestones and pedal actions are announced, politely; progress has `role="progressbar"` with `aria-valuetext`; the notation has its text alternative (`12` §9).

**States and copy**
- [ ] Empty, loading, partial, error and offline states from `27` §4 exist, with stories (§2).
- [ ] Copy follows `27` §5.
- [ ] Locks and limits follow `23` §5; claims follow the honesty gates (`27` §3.1).

**Performance feel**
- [ ] No layout shift when artefacts arrive; skeletons match the final layout; the transport never moves.
- [ ] §3.1 and the route budget are green.

## 6. Usability rounds and the music-stand test (personal mode)

Manual. The results go in the step report.

**G5 music-stand reading test** (owner, before the final merge): Dark against Light on the same static Practice screen and song.

- **Places:** a laptop on a desk at 0.5 m, an iPad on a stand at 0.75 m (portrait and landscape), a tablet or phone on the floor at 1.5 m.
- **Light:** daylight by a window, evening room light, a nearly dark room.
- **Tasks:** read the current and next chord while playing; read a fret sequence with 1/7, 3/8, 6/0; find the bar being played after looking away; recognise "?" and the dashed outline.
- **Measures:** misreadings, time to find the place again, leaning in, eye strain and preference after 20 minutes.
- **Decision rule:**
  - Dark equals or beats Light everywhere: Dark is the default everywhere.
  - Light wins only in daylight: Dark stays the default, with Light one tap away in the Aa popover and a one-time suggestion on tablets.
  - Light clearly wins most conditions: Light is the default for Practice (and Stand view, open, s43), and Dark stays the default for marketing, the Library and dark rooms.
- The result may retune `26` §6.3.

**Task round:** the owner and 3–5 friends who play, with a beginner and if possible a player over 45. Own instrument, a stand, bright and dim rooms, thinking aloud, no help unless stuck for 60 s.

| Task | Success | Target |
|---|---|---|
| From a fresh browser, reach a slowed loop of the example song's guitar part | Loop playing at ≤ 80 % | ≤ 5 min |
| Add a song from a file, loop bars 9–12 at 70 % with count-in, mark a clean pass using only keys or a pedal | All steps done | Loop in ≤ 2 actions; ≤ 4 min after it plays |
| Find and fix a chord marked unsure | Edit saved and visible after reload | ≤ 2 taps to an alternative; can say what "?" means |
| Set up a pedal from its factory mode | Left and right mapped, each confirmed by the HUD | < 30 s |
| With the phone on a stand, change speed and count-in without the desktop | Done from the transport | No drag needed |
| With hands on the instrument, loop four bars at 70 % and rate three passes | Done with `4`, Shift+7, Space and the pedal | No pointer used |

- Also ask: "From where you're sitting, read me bar 6." and "What does Splitune think it got wrong, and how often?"
- Log findings with a severity. Fix severity-1 issues before the next gate.

**Device checks (G5):**

- Pedals (AirTurn modes 2/3/5, iRig BlueTurn) through Settings → Keyboard & pedal. The wizard is open (s43).
- iPad Safari and the installed PWA: wake lock for 15 minutes; Web Push once s44 builds it.
- Audio sync and latency by ear with wired and Bluetooth headphones after setting the sound delay: offset ≤ 25 ms. Tap-along is open (s42).

## 7. Review rubric for "beautiful and professional"

### 7.1 Screen score

Manual. A screen ships at 4 or more with no critical issue.

- **Score 1–5** against `26` §4–§13, the checklist of §5, the points below and five questions: is the music the hero; can a learner start practising in the fewest steps; is every practice action one key or one pedal press away; is the hierarchy clear without colour; are hit targets and contrast within the numbers.
- **5** meets the checklist with only polish left. **4** is sound with minor issues. **3** works but has several medium issues or one serious one. **2** has serious problems in hierarchy, flow or accessibility. **1** is broken.
- **Issues** are critical (blocks a task or fails WCAG AA), high, medium or low.

What `26` and §5 don't say:

- **Type:** Figtree 400 at 13 px or less must not halate on Dark in the music-stand test (§6); if it does, it goes to 500.
- **Contrast:** ratios are never rounded (2.999 fails). Placeholders and hover text count. Large text (3:1) starts at 24 px, since Figtree is 400 or 500. APCA is an extra check at most.
- **States:** hover, active and focus have more contrast than rest, and hover never weakens another indicator.
- **Keyboard:** modals trap focus and return it on close. Esc closes every dialog and popover. Sticky bars set `scroll-padding`.
- **Navigation** is real `<a>` links, and state lives in the URL.
- **Forms:** clicking a label focuses its control, and a checkbox or radio shares one target with its label. Validate on blur or submit, and move focus to the first error. Submit is disabled only while the request runs. Never block paste. Set `autocomplete`, `type` and `inputmode`.
- **Loading:** a skeleton or spinner, once shown, stays at least 300 ms.

### 7.2 Craft

Manual. Each item scores 1–3, and a screen ships at 2 or more on every item.

| Item | 3 looks like |
|---|---|
| Focus | The music (or the screen's one task) is unmistakably the main thing |
| Restraint | Black, white and greys; chrome that recedes; the ink only for now, the loop, the selection and the one primary action; colour only with a meaning; no gradients, glows or glass |
| Rhythm | Spacing follows the scale; edges line up across regions |
| Typography | Sizes by role, two weights, numbers that never jump; nothing below 11 px |
| Consistency | Same component, same behaviour, same words everywhere; both themes feel like one product |
| Honesty | Uncertainty in frequencies, limits and failures visible and explained, no promises the app can't keep |
| Calm | Nothing blinks, nags or celebrates without being asked |

## 8. Acceptance before the redesign is done (s45)

Step s45 shows each row, by a test in the repo's commands or by the owner. Minimums and thresholds are never lowered. §3 says which checks exist today; a check named here that §3 lacks is still to be built.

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
| Reduced motion | Page turns, stepped playhead, no fades, static beat readout | Stories or E2E with reduced motion |
| Feedback | Every key and pedal confirmed ≤ 100 ms | Timing test (today: six keys, §3.1) |
| Play-along latency | Tap-along exists, range −150…+500 ms; offset ≤ 25 ms after calibration | Unit tests (range) + G5 (by ear) |
| Loop efficiency | Loop in ≤ 2 actions, < 3 s; app open to first audible pass < 10 s | Count and time both on the dev stack + the task round (§6) |
| Pedals | A pair in < 30 s with AirTurn modes 2, 3, 5 and the iRig modes, on iPadOS Safari, Android Chrome and desktop | Scripted key sequence per mode + G5 (hardware) |
| Wake lock | Screen doesn't dim for 15 min in a tab and the installed PWA | G5 |
| Performance, bundle | §3.1; the practice route's budget (§3) | `perf`; `perf:record` compared with `perf-baseline.json`; `budget --enforce` |
| Music-stand reading test, rubric | §6's decision rule for Practice's default theme; ≥ 2 on every item of §7.2 | G5 / G4 |

## Open questions

- Whether Vitest browser `toMatchScreenshot` on stories should replace page-level screenshots once every state has a story (fewer, more targeted baselines).
- The CVD threshold (12 ΔE2000) is met with a small margin; revisit with simulated stem lanes by eye.
