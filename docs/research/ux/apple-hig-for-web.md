---
title: Apple's Human Interface Guidelines, translated into web rules
workstream: ux
last_researched: 2026-12-16
confidence: medium
---

# Apple's Human Interface Guidelines, translated into web rules

Read for the redesign of "Try an example song" (/start, the guide on the example's practice
screen, "Save your progress?" and /start/saved). **[HIG]**, **[WWDC]** and **[apple.com CSS]** mark
what was read in a primary source; **[Inference]** marks a translation to the web.

## TL;DR
- Content first, controls float. The song is the hero; controls sit in a separate floating layer;
  one primary (filled) action per screen; every wait explains itself; nothing moves without a
  reason. **[HIG: design-principles, materials]**
- Glass (Liquid Glass) only for the control layer (bars, the floating action, sheets), never on
  content and never glass on glass; opaque under Reduce Transparency and Increase Contrast.
  **[HIG: materials; WWDC25 219]**
- Springs by default, no bounce unless a gesture ends (about 0.15 then, never above about 0.3);
  never block input while something animates; under Reduce Motion, fades instead of movement and no
  repeating decoration. **[WWDC23 10158; HIG: motion, accessibility]**
- Onboarding is "fast, fun, and optional": sensible defaults, teach by doing with tips placed next
  to the control they describe, let people hear the product before asking for an account.
  **[HIG: onboarding]**
- Progress is determinate when it can be, evenly paced, in one fixed place, with specific words
  (never a bare "Loading"). **[HIG: progress-indicators, loading]**

## Findings

### Principles **[HIG: design-principles, 2026]**
Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight. For this
flow: *Agency* (get people straight to the content; a guided flow is easy to skip or escape),
*Familiarity* (clear feedback when something changes), *Simplicity* ("not minimalism": keep the
important things close, let the rest fall away; establish hierarchy), *Craft* (smooth animation,
precise wording), *Delight* (defining moments, never decoration). The 2025 Liquid Glass framing adds
hierarchy (controls float above content), harmony (concentric shapes) and consistency.

### Layout **[HIG: layout; WWDC25 356; apple.com CSS]**
- Most important item top-leading; group with negative space before boxes; progressive disclosure;
  differentiate controls from content; respect safe areas; at large text sizes, stack side-by-side
  views.
- Shapes: fixed radius, capsule (radius = height / 2) or concentric (inner = outer − padding).
- apple.com: breakpoints 1068 and 734 px; content 980 px (692 medium, 87.5 % small); section padding
  160 / 128 / 96 px; pills 980 px radius, large cards 28 px.
- Apple's buy pages pair the choices on one side with a preview that stays in view, and head each
  choice with a two-tone line ("Model. Which is best for you?"). **[apple.com, Inference]**

### Typography **[HIG: typography; apple.com CSS]**
- iOS Large sizes: Large Title 34/41, Title 1 28/34, Title 2 22/28, Title 3 20/25, Headline 17/22
  semibold, Body 17/22, Callout 16/21, Subhead 15/20, Footnote 13/18, Caption 12/16 and 11/13.
- Avoid weights under Regular; few typefaces; nothing under 11 px; text scales to 200 %.
- apple.com headlines are weight 600 with tracking that tightens as size grows (−0.015em at 80 px,
  0 at 40 px); body 17 px / 1.47 at −0.022em. Tabular numerals for times and percentages.

### Colour and materials **[HIG: color, dark-mode, materials; WWDC25 219]**
- Semantic roles, never one colour for two meanings, never colour alone, light / dark /
  increased-contrast variants, at least 4.5:1 for text. A permanently dark surface is fine for
  immersive media.
- Glass: Regular variant by default; tint only the primary action; small bars adapt to what is under
  them. apple.com's nav: `backdrop-filter: saturate(180%) blur(20px)` over an 80 % opaque fill.
- **[Inference]** Web glass: a 62–80 % fill of the surface colour, `blur(20px) saturate(180%)`, a
  hairline, a top highlight and a soft shadow; opaque under `prefers-reduced-transparency` and
  `prefers-contrast: more`.

### Motion **[HIG: motion; WWDC23 10158; SwiftUI Spring]**
- Purposeful, optional, never the only carrier of information, brief for feedback, absent on
  frequent interactions, cancellable, following the gesture's direction.
- Springs keep velocity when retargeted. SwiftUI's default is `spring(duration: 0.5, bounce: 0)`.
  stiffness = (2π / duration)², damping = 4π(1 − bounce) / duration.
- **[Inference]** CSS `linear()` for a no-bounce 0.5 s spring settles in about 740 ms; Splitune's
  `--ease-glide` is the same shape at 0.35 s, settled after `--duration-glide`.
- Continuity: elements morph between contexts; menus and sheets spring out of their control. On the
  web, View Transitions or FLIP. **[Inference]**
- Reduce Motion: no bounce, fades instead of x/y/z movement, no blur animation, no automatic or
  repeating animation.

### Loading, feedback, onboarding **[HIG: loading, progress-indicators, feedback, onboarding]**
- Show something at once (a placeholder in the final layout); let people do other things; for a long
  wait, give them something worth looking at.
- Determinate when possible, even pace, never "90 % then stall", keep it moving, one fixed place,
  precise words, Cancel where cancelling loses nothing.
- Match the intrusiveness of feedback to its importance; status inline near what it describes;
  confirm completion once, in place, when it matters.
- Onboarding: defaults over setup, teach through interaction, context tips near the control, let
  people experience the app before an account.

### Media controls and accessibility **[HIG: buttons, segmented-controls, sliders, playing-audio, accessibility]**
- Hit regions at least 44 × 44 pt; a press state on every custom control; one or two prominent
  buttons per view, marked by style, not size.
- Segmented controls: at most about five segments on phones, equal widths, text or icons (not
  both), nouns, selection only.
- Space toggles play and pause; never autoplay without an immediate pause; adjust the stems' mix,
  never system volume.
- VoiceOver labels on every control, full keyboard access, no time-boxed UI, Reduce Motion and
  Reduce Transparency honoured.

## Checklist used for the redesign
1. One filled action per screen; everything else outline or quiet.
2. Reach a playing song fast; no account before the first value.
3. Teach by doing: one tip at a time next to what it describes, always dismissible.
4. Placeholders in the final layout, never a blank page; specific progress words.
5. Controls in a floating glass layer; content on solid surfaces; no glass on glass.
6. Concentric radii and capsules.
7. Large, tightly tracked headlines; tabular numerals for bars, speed and time.
8. Springs without bounce; interruptible; press states instant (scale about 0.97).
9. Two-tone question headings and a preview that stays in view while choosing.
10. Every target 44 px or more; colour never alone; reduced motion and transparency honoured.
11. Confirm the save once, in place.

## Not verified from a primary source
The exact bounce of SwiftUI's `.snappy` and `.bouncy`; any CSS glass recipe beyond apple.com's
nav; the `linear()` curves (derived from Apple's published spring formula); every web mapping marked
[Inference].

## Sources
- Human Interface Guidelines: https://developer.apple.com/design/human-interface-guidelines/
  (design-principles, layout, typography, color, materials, motion, accessibility, dark-mode,
  loading, feedback, onboarding, launching, progress-indicators, buttons, sliders,
  segmented-controls, sheets, playing-audio, playing-video)
- Liquid Glass overview: https://developer.apple.com/documentation/technologyoverviews/liquid-glass
- WWDC23 "Animate with springs": https://developer.apple.com/videos/play/wwdc2023/10158/
- WWDC25 "Get to know the new design system": https://developer.apple.com/videos/play/wwdc2025/356/
- WWDC25 "Meet Liquid Glass": https://developer.apple.com/videos/play/wwdc2025/219/
- SwiftUI `Spring`: https://developer.apple.com/documentation/swiftui/spring
- apple.com production CSS (global header, local nav, home page, AirPods Pro page)
