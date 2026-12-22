---
title: Design checklist
---

# Design checklist

The checklist `docs/specs/28-ui-quality-and-design-review.md` §7.1 scores screens against. Numbers and tokens: `26`; the WCAG criteria are 2.2.

## Hierarchy without colour
- [ ] Each view has at most one filled ink pill; on Practice it is Play (`26` §1.2). Every other action is outline, quiet, destructive or link.
- [ ] Navigation and chrome recede (muted text, no fills at rest) so the music or the task leads.
- [ ] Hierarchy comes from size, weight (400 vs 500), position and spacing. No text is coloured for emphasis.
- [ ] Surfaces nest at most three levels (page → panel → well).
- [ ] Every surface, text and line token has chroma 0. Colour appears only for status, stems, hands and the public pages' plates, each with a second cue.

## Type scale with two weights
- [ ] Chrome uses only weights 400 and 500. Heavier weights appear only in the notation renderer's own digits (`26` §4.9) and in `text-statement` (`26` §6.2).
- [ ] Each size has a text role (400, looser line height) and a label role (500, tighter line height).
- [ ] No text below 11 px. Body is 15 px; long-form is 17 px.
- [ ] Every number that changes uses `tabular-nums` and never changes width.
- [ ] Sentence case; no uppercase or letter-spaced eyebrows.
- [ ] Figtree 400 at ≤ 13 px on the Dark ground is checked for halation at the music-stand test (`28` §6). If it fails, raise the text to 500.
- [ ] Mobile inputs are ≥ 16 px. The app body is 15 px, so fields need 16 px on coarse pointers.

## Spacing and density
- [ ] Everything sits on the 4 px grid; gutters are 16 / 24 / 32.
- [ ] Browse density uses 44 px targets; practice density uses 48, Play 64. Density is switched by `data-density`, not by per-component props.
- [ ] Prefer lists with hairline rows to card grids; settings are rows, not cards.
- [ ] Layouts work with short, average and very long content (80-character titles, F♯m7♭5, 99+ unsure spots).
- [ ] Nested radii are concentric (child ≤ parent).

## Borders and hairlines
- [ ] Decorative dividers (`--border`) are used only where text or position already identifies the region.
- [ ] Any hairline that is a control's only boundary (input, stepper, checkbox, switch track, slider track, upcoming beat) is `--edge`, ≥ 3:1, not rounded.
- [ ] `--border-strong` rings only controls that also carry a visible label or icon. Never use it as the sole cue for a control or state.
- [ ] Each border is drawn once; adjacent alpha borders never overlap; dividers sit inside the container's border.
- [ ] Fewer separators: whitespace before rules.
- [ ] Shadows (floating layers only) have ≥ 2 layers, are black-only and translucent. A shadow is never a boundary under increased contrast or forced colours.

## Pills and selection states
- [ ] A selected chip or toggle is an ink edge, an ink line, a check or an inversion, and only a segmented bar's is a grey fill (`26` §4.5), plus `aria-pressed`/`aria-selected`.
- [ ] Every selected or current state has a non-colour cue reaching ≥ 3:1 against what is next to it: ink edge, 2 px ink line, check, inversion or knob position. A segmented bar shows its edge under increased contrast (`26` §4.5).
- [ ] Hover steps one grey up. Hover is supplementary and must not reduce any other indicator's contrast.
- [ ] Hover, active and focus are more contrasted than rest.
- [ ] Disabled uses no fill, a dashed ≥ 3:1 `--edge` ring and "Unavailable" in the name, never opacity. A tooltip or a line says why.
- [ ] Every control is `rounded-full` except the segmented bar; icon buttons are circles.

## Focus and keyboard
- [ ] Focus is a 2 px solid ink outline at 2 px offset (3 px under more contrast), ≥ 3:1 against every ground it can sit on.
- [ ] `:focus-visible` only; `outline:none` always has a replacement (lint).
- [ ] Sticky bars set `scroll-padding`; the transport, sheets, dialogs, toasts and the pass prompt never fully hide the focused component (probe).
- [ ] Modals trap focus and return it on close. A dialog or a popover closes with Esc.
- [ ] Every action has a key. Shortcuts are shown in tooltips, menus, ⌘K and the shortcuts overlay, not printed on the controls (`26` §1.2). Single-key shortcuts can be switched off.
- [ ] Navigation uses real `<a>` links; state lives in the URL.

## Motion
- [ ] Interface transitions are 100–200 ms, sheets 300 ms (`26` §10); dialogs appear and leave at once. Only `transform`/`opacity` animate; never `transition: all`.
- [ ] Entering eases decelerate; exiting eases accelerate. Animations are interruptible.
- [ ] Spinner or skeleton appears after 150–300 ms and stays at least 300–500 ms once shown.
- [ ] Under reduced motion: durations 0, page turns, a stepped playhead, a static beat readout. The playhead never stops.
- [ ] Nothing flashes more than 3 times a second; the beat pulse changes only a 14–26 px dot.
- [ ] Every key, tap or pedal shows feedback within 100 ms.

## Dark/light parity
- [ ] One semantic role set; Dark and Light differ only in values. Components never use `dark:` variants for colour.
- [ ] The Light ramp is not a mirror of the Dark one: each theme is tuned for hierarchy and checked in `contrast.test.ts`.
- [ ] Every story renders in both themes and both contrast levels. Visual baselines exist for Dark and Light.
- [ ] `color-scheme` and `theme-color` follow the theme. The choice is persisted per device and resolved before first paint.
- [ ] Text and icons are darker in Light and lighter in Dark than a straight mapping would give (content contrast).

## Contrast numbers (1.4.1, 1.4.3, 1.4.11, 2.4.7, 2.4.11, 2.5.8)
- [ ] 1.4.3: text ≥ 4.5:1, large text (≥ 24 px, or ≥ 18.5 px bold, which with Figtree 400/500 means ≥ 24 px) ≥ 3:1. The project floor is 7:1 for body text and notation ink. Placeholders and hover/focus text count. No rounding.
- [ ] 1.4.11: control boundaries that are the only cue, state indicators and needed graphics are ≥ 3:1 against adjacent colours. 2.999 fails.
- [ ] 1.4.1: no information by hue alone. A ≥ 3:1 lightness difference or inversion counts; status, unsure, stems and hands also carry an icon, glyph, dash or label.
- [ ] 2.4.7 and 1.4.11: the focus indicator is visible and ≥ 3:1. 2.4.13 (AAA) is a stretch goal only.
- [ ] 2.4.11: the focused component is never entirely hidden.
- [ ] 2.5.8: ≥ 24 × 24 or spacing. The project floor is 44 (browse) and 64/48 (practice); 24 is allowed only for the song map's section chips on a fine pointer.
- [ ] APCA is at most an extra check, never a replacement for the ratios.

## Forms
- [ ] Fields are 44 px, with a 1 px `--edge` border that turns to ink on hover and focus and a focus outline at −1 px offset.
- [ ] Every control has a `<label>` that focuses it on click. Checkbox and radio share one hit target with their label.
- [ ] Errors sit inline under the field with an icon and `aria-describedby`; focus moves to the first error on submit; validation runs on blur or submit.
- [ ] Submit is not pre-disabled. It disables only while the request runs, keeps its label and shows a spinner.
- [ ] Never block paste; set `autocomplete`, `type` and `inputmode`; spellcheck is off for usernames.
- [ ] Settings save per field with a "Saving…" / "Saved" / error line.

## Loading and empty states
- [ ] Use skeletons for known layouts (matching the final layout, no shift). Use button spinners for short actions. Use determinate progress plus named stages and a padded ETA range for long jobs.
- [ ] Empty states have no box: an icon, an h2, one sentence and the primary action. Never a row of empty progress dots.
- [ ] Every screen has empty, loading, partial, error and offline states, storied in both themes.
- [ ] Errors follow "what happened, what it means, what you can do". No raw codes.
- [ ] A worker-offline state is a calm queued line, not a stalled bar.

## Media and player UI
- [ ] Loops can be made by tapping two bars or "Loop this bar" (≤ 2 actions). Edges snap to bars, with steppers and arrow keys on the song map's handles. Never drag-only.
- [ ] Loop context (pass count, rest, count-in) stays visible; notation outside the loop may be de-emphasised by a wash, never by colour alone.
- [ ] Speed uses −/+ (5 %, Shift 1 %) around a plain readout, on every screen size; Shift 5–0 jump to 50–100 %. Pitch is preserved. % comes first, then BPM.
- [ ] Speed ladder/training: start, goal, step and passes per step, plus an optional count-in before each pass. Its active state is visible on the speed control.
- [ ] Count-in: 1–2 bars, at the start or before each repeat, taking the upcoming tempo.
- [ ] Mixer: one row per stem with a name, solo/mute as filled vs outlined, and "solo"/"muted" in the readout and accessible name. Soloing de-emphasises the others by more than hue.
- [ ] The playhead is a 3 px ink line, a block or a bar highlight (user choice). The current bar is an opaque wash beneath content. Follow modes are Page / Scroll / Off; pausing stops scrolling.
- [ ] Once a song has sections (open, `21` V3), they are labelled chips; tapping one loops it; unnamed sections are "Part A/B/C".
- [ ] Media controls are keyboard-operable; Space plays and pauses where it doesn't conflict with focus.
