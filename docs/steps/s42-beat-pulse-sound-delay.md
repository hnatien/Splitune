# Step s42 — Beat pulse (V9) and sound-delay calibration

Read `docs/steps/00-shared-context.md` first, including "Redesign steps" (decisions, gates, shared checks and stop points).

| | |
|---|---|
| Branch | `impl/s42-beat-pulse` from the latest `dev`, after s41b |
| Gates | G4; **G5** (owner, before the final merge): audio sync by ear with wired and Bluetooth headphones after calibration (offset ≤ 25 ms, 28 §6) |
| Owned | In `apps/web/app/features/practice/`: the beat pips in `transport.tsx`, `glance-view.tsx`, the drum grid's beats, a new pulse-schedule module and the vibrate scheduler; in `features/settings/`: the sound-delay row of `display-settings.tsx` and a new tap-along component; `packages/audio-engine/**` for the offset range; `en.json` keys `settings.sound_delay_*`, `settings.tap_along` and beat keys in `practice.*` |
| Ask the owner first | `apps/web/app/ui/beat-pulse.tsx` and its stories; `apps/web/app/lib/display-store.ts` (the wider range, a stored vibrate setting); where the vibrate switch and any larger pulse sit (below) |

## Before you start
- `docs/specs/21-v1-features.md` **V9**; `docs/specs/11-audio-engine.md` (output latency, the click); `docs/specs/12-practice-screen-and-notation.md` §3 (one clock; the sound delay shifts what is drawn and heard), §9, §10.
- `docs/specs/26-design-system.md` §10; `docs/specs/27-screens-flows-and-content.md` §3.7.1, §3.7.2, §3.7.5, §3.9; `docs/specs/28-ui-quality-and-design-review.md` §3 (Flashing, Motion), §6.

## What exists
- The transport draws one pip per beat and fills the current one on every beat, at any tempo. `ui/beat-pulse.tsx` (downbeat square, a ring on "now", 14 / 20 / 22 / 26 px) is used only on the public pages.
- Settings → Display & practice has a Sound delay stepper: `soundDelayMs`, `MAX_SOUND_DELAY_MS = 150` in `display-store.ts`, read by `practice-context.tsx`. The engine clamps the same way (`MAX_DISPLAY_OFFSET = 0.15`, `setDisplayOffset` in `packages/audio-engine/src/engine.ts`), so nothing beyond ±150 ms reaches the playhead.
- Nothing vibrates, and nothing uses `AudioContext.outputLatency` for a warning.

## Goal
The beat is shown in a small dot, the downbeat by shape, never changing more than 3 times a second at any tempo or subdivision, with optional vibration on the same schedule. A tap-along calibration with a range wide enough for Bluetooth headphones lines up the beat lights, the playhead and the sound, and warns when the output looks wireless.

## To settle with the owner before building
The specs describe the beat as the transport's pips. Whether a larger pulse is wanted (the phone's Chords view, the drum grid), and where "Vibrate on beat" lives (Display popover or Settings), is not decided.

## Hard limits
WCAG 2.3.1 and 26 §10: never more than 3 changes a second, never red, never a large area. If the beat can't be shown within that, show less, never more.

## Deliverables
1. **Pulse schedule** (pure function and unit test, 28 §3 "Flashing"): from the beat grid, metre, tempo, speed and subdivision, the dot changes to draw; above 3 beats a second (> 180 BPM at the played speed, or subdivisions) only the downbeat. Prove ≤ 3 changes in every 1 s window at 40–300 BPM, speeds 50–110 %, metres 2/4–7/8 and every subdivision.
2. **The pips and any `BeatPulse` on that schedule:** done, now and upcoming told apart by shape and fill, the downbeat square; moved by the audio clock in rAF without layout reads; decorative dots hidden from screen readers, no live announcement every beat; under reduced motion a static "Beat n of 4".
3. **Vibrate on beat:** `navigator.vibrate` where supported (feature-detected), off by default, same schedule, stored per device.
4. **Sound delay:** the row says what is set and what it was measured with; **Tap along to measure** (8 clicks; taps by Space, pointer or a pedal key; median offset, outliers dropped; re-run and Cancel; lazy); the stepper −150 to +500 ms in 10 ms steps under "Set it by hand"; a warning when `outputLatency` suggests Bluetooth. One offset on the one clock moves the beat lights, the playhead and the click. In the engine, replace the symmetric clamp with −0.15…+0.5 s (named constants) and match the store; list any engine test whose expected value changes by design.
5. **Copy:**

| Key | Now | New |
|---|---|---|
| `settings.sound_delay_hint` | Bluetooth headphones play sound late. If the score runs ahead of what you hear, raise this until they match. | Tap along with 8 clicks and we'll line up the beat lights, the playhead and your sound. Bluetooth headphones usually play about 0.2 s late; wired ones are best for playing along. |
| `settings.tap_along` | — | Tap along to measure |
| `settings.sound_delay_now` | — | Now {ms} · measured with {output} |

6. **Stories:** 60, 120 and 200 BPM, subdivisions, 3/4 and 7/8, reduced motion, increased contrast; tap-along idle, measuring, result, wireless warning; the stepper at both limits.

Out of scope: Stand view (s43), mic-based latency measurement, MIDI.

## Acceptance criteria
- The schedule test is green over the full grid; stories show the downbeat differing by shape, dots ≤ 26 px and the static readout under reduced motion.
- Unit tests for the tap estimate (outliers, too few taps), the limits and the steps; the offset reaches the playhead and the click; `setDisplayOffset` keeps −0.15 and +0.5 s and clamps −0.2 and +0.6 s to them.
- No long animation frame from the pulse in steady playback (perf recording against the baseline).
- The G5 owner action written out: wired and Bluetooth headphones, tap along, then check sync by ear.
