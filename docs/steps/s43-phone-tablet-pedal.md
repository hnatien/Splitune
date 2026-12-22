# Step s43 — Phone fit rule, pedal setup wizard, Stand view

Read `docs/steps/00-shared-context.md` first, including "Redesign steps" (decisions, gates, shared checks and stop points).

| | |
|---|---|
| Branch | `impl/s43-phone-tablet` from the latest `dev`, after s42 |
| Gates | G4 (a phone, and a tablet on a stand); **G5** (owner, before the final merge): pedal hardware through the wizard (AirTurn modes 2/3/5, iRig BlueTurn), iPad Safari and the installed PWA (wake lock for 15 minutes) |
| Owned | In `apps/web/app/features/practice/`: `layout.ts`, `glance-view.tsx`, `practice-page.tsx`, `input-mapper.ts`, `shortcuts-overlay.tsx`, `keys-store.ts`, `model/keymap.ts` and new lazy Stand view files; in `features/settings/`: `keyboard-settings.tsx` and new wizard files; `en.json` groups `pedal.*`, `stand.*` and the `shortcuts.*` rows below |
| Ask the owner first | the scope below; a new e2e spec for the phone fit rule (for example `apps/web/e2e/phone-fit.spec.ts`); `apps/web/app/ui/pedal-hud.tsx`; the phone and tablet practice visual baselines |

## Before you start
- `docs/specs/24-browser-compatibility.md` (feature-detect, never sniff the user agent); `docs/specs/12-practice-screen-and-notation.md` §1, §3, **§8**, §9, §10.
- `docs/specs/27-screens-flows-and-content.md` **§3.7.2**, §3.7.6, §3.9 (Keyboard & pedal), §2 "Set up a pedal"; `docs/specs/26-design-system.md` §6.3, §8; `docs/specs/28-ui-quality-and-design-review.md` §3, §6.
- Mockups (structure only): `Stand`, `Phone-Practice`, `Settings-Pedal` in `redesign/mockups/` (git history).

## What exists
- `usePracticeLayout()` returns desktop, tablet and phone layouts from feature queries. Phones have a three-row transport with every value control (Loop, Mix, Count-in, Click, Volume, speed −/+) stepped and undragged, the Display popover with level and capo, the Part and view sheet, and the Chords view (glance). Tablets use the two-row transport. There is no Stand view and no wizard.
- The pedal has two sides and one fixed rule: left means again, right means go, by the moment (12 §8). Settings → Keyboard & pedal learns any key for either side, with a test area. ↑/↓ show "Pedal detected? Set it up" until a pedal is set up and never change speed.

## To settle with the owner before building
1. **Stand view.** D4 makes it the tablet default; 27 §3.7.2 gives tablets the normal transport. Is it still wanted, as the default or as a choice in ⋯?
2. **The phone Tools sheet.** The earlier plan had one for speed, count-in, click and mix. The transport now carries all of these on phones, so it looks unnecessary.
3. **Pedal presets and holds.** The earlier plan let a pedal choose between three presets and used a hold (≥ 0.5 s) as a second action. The fixed left/right rule replaced that. Recommended: a two-step wizard without presets.

## Goal
Practice works from a music stand: the phone's tab strip obeys the fit rule, a pedal is set up from its factory mode in under 30 seconds, and tablets get Stand view if the owner still wants it.

## Deliverables
1. **Phone fit rule** (tab on a phone, both orientations): digits `min(--read-tab, fit)`, never below 18 px; clamps for chords and bar numbers; scroll by bar only when the next bar would leave the view, snapping to the bar start (a jump under reduced motion); no scroll while paused. If 18 px can't fit, the box scrolls. E2E at 844 × 390, 667 × 375 and 390 × 844. Write the rule into 26 §6.3.
2. **Pedal wizard** (lazy): capture left, then right, whatever key the device sends (↑/↓, PageUp/PageDown, Space/Enter…), saying what it sends; captured keys shown, Start over, "I only have one pedal"; conflicting defaults unassigned automatically; it ends in the test area ("Last: PageDown → …"). Saved per device. "Pedal detected? Set it up" opens it. The Learn table stays.
3. **Stand view, if confirmed** (lazy): the music at the Music stand sizes with one system that always fits, page turns on the downbeat from the audio clock and never mid-system, a pedal turn wins, reduced motion turns at once; a dock of large buttons (`--target-stand` 88) that mirror the pedal; a way to the full layout and back, remembered per device.
4. **Copy:**

| Key | Now | New |
|---|---|---|
| `shortcuts.restart` | Restart loop or back a bar | Restart loop · back a bar |
| `shortcuts.learn` | Learn this pedal | Learn key |
| `shortcuts.settings_intro` | These keys work on the practice screen. Learned pedals are saved on this device. | Control practice without taking your hands off the instrument. Pedals are saved on this device. |
| `shortcuts.test_hint` | Click here, then press a key or your pedal. | Click here, then press. |
| `shortcuts.test_last` | — | Last: {key} → {action} |
| `pedal.*`, `stand.*` | — | the wizard's steps; Stand view's labels |

5. **Stories** for every state of the above, with coarse pointers and `play` probes for the targets of 26 §8.

Out of scope: native apps, Web MIDI pedals, new practice features, the desktop layout.

## Acceptance criteria
- The phone-fit e2e passes at all three sizes; targets per 26 §8, nothing under 44.
- Wizard: a scripted key sequence sets up a pair in < 30 s; ↑/↓ act only when bound; with single keys off, learned pedal keys keep working.
- Stand view, if built: a test that a turn happens on a downbeat and never mid-system; pausing stops any scroll (2.2.2); focus never hidden by the dock; the perf recording in its tablet context within 10 % of the baseline.
- G4 and G5 owner actions written with exact steps (devices, pedal modes, the 15-minute wake-lock check).

## Also stop when
A layout choice would need user-agent sniffing, or a file in `features/shell`, another settings section or the desktop layout has to change.
