---
title: Design system and visual language
---

# Design system and visual language

Source of truth for how Splitune looks and behaves at the component level. Token values live in `packages/ui-tokens/src` (`primitives.css`, `themes.css`, `index.ts`), components in `apps/web/app/ui` with stories; this document holds the rules and the reasons. The review checklist is doc 28 §5 and §7.1; screens and flows are doc 27; how the system is checked is doc 28. Code cites this document by section ("26 §4.6"); numbers are stable.

## TL;DR

- **Calm workspace.** The music takes the ink and the interface recedes: navigation and tools are muted text with no fill at rest, separators are few, lists are hairline rows, and no tool is docked beside the music.
- **Black, white and the greys between them.** Two neutral ramps of twelve steps, each step named by its job. No accent colour. Colour means something (status, stems, the two hands, "unsure") and never carries that meaning alone.
- **Selection is ink.** Selected, current and "on" are an ink edge, an ink line, a check or an inversion. The one exception is the segmented bar (§12.1), whose chosen segment is a lighter fill on a track.
- **At most one filled control per view**, plus Play on the practice screen.
- **Figtree at 400 and 500**, sized by role. Controls are pills, except the segmented bar. Only floating layers cast a shadow.
- **Every practice action has a key**, and a two-button pedal runs a session.
- **Dark and Light are both first-class**, with Stage (Dark at larger reading sizes), an increased-contrast variant of each and a forced-colours mapping, all contrast-tested.

## 1. Design direction

### 1.2 Principles (use them to settle design arguments)

1. **The music leads.** In the default practice state the notation gets at least 70 % of a 1440×900 viewport and at least 55 % of a 375×812 one. Anything that would take that room is summoned, not docked.
2. **At most one primary per view.** A page, a dialog or a sheet has at most one filled ink control, and none when no action leads: a healthy paid plan on Billing has none, since nothing there is the next step (27 §3.10). The practice screen's is Play. On the public pages the bar keeps the site's way in (the example song, or the library) as its one filled control, and the page's own filled controls all offer one action, which the page may repeat at its top and its close.
3. **State is shape.** Selection, confidence, status and focus are each readable with every hue removed.
4. **One key, one press.** Every practice action is one key or one pedal press, the key is listed in the shortcuts overlay (the transport's tooltips name theirs too; none is printed on a control), and the HUD confirms it within 100 ms.
5. **Nothing arriving moves what is in use.** The transport never moves; a layer that arrives is announced, not swapped in under the playhead.
6. **Say why.** A control that cannot be used yet says what it is waiting for.

### 1.3 Character

**The practice desk.** Quiet, exact and unhurried: a desk the learner returns to every day, not a console. The song, the waveform and the notation lie on it and take the ink; everything else stays away until asked for, and nothing new is docked beside the music. The public pages are the same desk seen from outside: a tall sheet of wide, quiet bands, each saying one thing in one large sentence and then showing the app doing it. Sentence case, numerals with their units, no exclamation marks except for something the learner did.

## 2. Appearance (theme) model

`<html data-appearance="dark|light|stage" data-contrast="normal|more">`, set before first paint by the inline display script (`apps/web/app/ui/display.ts`), which also sets `data-motion`, `data-distance`, `data-reading-font` and `color-scheme`. The choice is stored per device.

- **Dark** is the `:root` default, so a page without JavaScript is Dark.
- **Light** has the same roles with its own ramp.
- **Stage** is Dark with reading sizes one step up (`--read-scale`).
- **Increased contrast** (`data-contrast="more"`, or `prefers-contrast: more` with no stored choice) moves secondary and dimmed text, hairlines, control edges, staff lines and the waveform one ramp step further from the ground, and widens the focus outline to 3 px.
- **Forced colours** maps surfaces and washes to `Canvas`, text and lines to `CanvasText`, and selection, focus and "now" to `Highlight`.
- **Subtrees.** Any element carrying `data-appearance` shows that theme (Storybook's side by side). Density is set per shell with `data-density="browse|practice"`.

## 3. Token architecture

Three tiers, in `packages/ui-tokens/src`.

1. **Primitives** (`primitives.css`): the two neutral ramps `--dark-1 … --dark-12` and `--light-1 … --light-12`, the status hues and the stem hues. Static OKLCH literals inside sRGB.
2. **Ramp and roles** (`themes.css`): each appearance binds `--gray-1 … --gray-12` to its own ramp, and every role reads a step, a primitive or another role. The role table is the same in Dark and Light (`ROLE_STEPS` in `index.ts`; `tokens.test.ts` holds the CSS to it).
3. **Component tokens** (`themes.css`): the song map, the score, beats, the keyboard diagram and the HUD. They read roles or carry their own contrast-tested literal, never a primitive.

`theme.tailwind.css` maps roles to Tailwind utilities and clears Tailwind's own palette, type, radius, shadow and easing scales, so `bg-gray-800`, `text-sm` and `rounded-lg` produce nothing. `scripts/check-ui-tokens.mjs` fails `pnpm lint` on raw colours, palette classes, retired names, a weight other than 400 or 500, a removed focus outline and one-off motion values.

## 4. Colour

### 4.1 Neutrals and surfaces

Zero chroma throughout. A step has one job in both themes; the two ramps are tuned apart, not mirrored (Light's raised layer is lighter than its page). Values: `themes.css`.

| Step | Job | Roles |
|---|---|---|
| 1 | page and notation paper | `--background`, `--paper`, `--primary-foreground` |
| 2 | the transport bar, the Fix page's question, wells, skeletons | `--panel` |
| 3 | popovers, menus, sheets, dialogs, toasts | `--raised` |
| 4 | hover; the wash under a current bar or row | `--hover`, `--wash` |
| 5 | pressed | `--pressed` |
| 6 | decorative hairline | `--border` |
| 7 | the ring of a labelled control | `--border-strong` |
| 8 | a control's only boundary, staff lines | `--edge`, `--staff`, `--waveform-peak` |
| 9 | dimmed chrome text | `--faint-foreground` |
| 10 | secondary text | `--muted-foreground` |
| 11 | hover of the filled control | `--primary-hover` |
| 12 | ink | `--foreground`, `--ink`, `--primary`, `--selected`, `--signal`, `--ring` |

Surfaces nest at most three deep: page, panel or raised layer, and a well inside it. The grounds are near-black and off-white, not pure black and white, so small Figtree 400 does not halate on Dark and Light has a real raised step; ink on the page stays above 16:1.

### 4.2 The ink as accent and interaction

The ink (step 12) is the only accent. It is body text and notation, the one filled control, every selected or current mark (`--selected`), the focus outline (`--ring`), and "now": the playhead, the loop's edges and the current beat (`--signal`). Its hover is step 11.

### 4.3 Status

| Role | Meaning | Always with |
|---|---|---|
| `--success`, `--success-surface` | ready, saved, clean | a check glyph and words |
| `--destructive`, `--destructive-surface` | failed, delete | a cross or a warning glyph and words |
| `--unsure`, `--unsure-surface` | a transcription the model doubts | a dashed outline and "?" |
| `--edited` | a note or chord the learner changed: the ink, not a hue | a 2 px solid underline |

Warnings and information are muted text with a glyph: they have no hue. Every surface and line is opaque; only the scrim behind a modal is translucent.

### 4.4 Categorical: stems, strings, hands

Six stem hues (`--stem-guitar`, `-bass`, `-drums`, `-vocals`, `-keys`, `-other`) and the full mix (`--stem-mix`, the ink), plus the two hands on the keyboard diagram. A stem's hue is a 4 px rule that always sits beside the stem's name, except on Practice's Mix rows, which are plain (the learner's part an ink rule, the others a hairline). The six stay at least 12 ΔE2000 apart for normal vision and for simulated protanopia, deuteranopia and tritanopia in every appearance (`palette.test.ts`). On the Notes views the instrument's own hue draws its notes: the guitar and bass lanes and fretboard (`--fret-guitar`, `--fret-bass`) and the vocal melody (`--melody-vocals`); the piano roll, its chips and the keyboard diagram mark the hands with `--key-left` and `--key-right`, each with its letter, so hue is never alone.

### 4.5 Usage rules

- **Selection is never a grey fill, except in the segmented bar.** No two surfaces of a ramp differ by 3:1, so a surface alone cannot be the state (`contrast.test.ts`). Selected, current and "on" are one of: a 1.5 px ink edge (toggles, choice rows, the loop line), a 2 px ink line (the current tab of a line of tabs, the current nav item, the current bar; the playhead is 3 px on the notation), a check (lists, menus), or an inversion (Mute and Solo). Each is at least 7:1 against what it sits on and carries `aria-selected`, `aria-pressed`, `aria-checked` or `aria-current`. The segmented bar fills its chosen segment (`--segment`) on a track (`--segment-track`), the owner's choice: the fill is under 3:1, so the chosen words are also the ink where the others are muted, and its 1.5 px edge (`--segment-edge`), a quiet grey, becomes the ink in increased contrast and the highlight in forced colours.
- **`--wash` never appears without an ink line.** It only makes the line's area easier to find.
- **Hover is supplementary**: one step of the ramp (`--hover`), never the only cue.
- **At most one filled ink control per view.** Everything else is `outline`, `quiet`, `destructive` or `link`.
- **No hue for emphasis.** Emphasis is size, weight, position and space. There is no brand colour, and no amber, orange or yellow anywhere.

### 4.6 Verified contrast (WCAG 2.2)

`contrast.test.ts` checks every pair in `CONTRAST_PAIRS` in six contexts (Dark, Light, Stage × normal, increased). Floors: 7:1 for ink and secondary text on the page and for notation ink on the paper, the loop band and the current bar; 4.5:1 for all other text; 3:1 for control boundaries, focus, selection, "now", staff lines and graphics. `--border` (decorative) has no minimum; `--border-strong` is below 3:1 and rings only controls that also have a label or an icon. The test pins the measured ratios; a change to a value updates the test.

### 4.7 Component tokens (tier 3) and the remaining roles

Defined in `themes.css`; each reads a role, never a primitive, unless noted.

- Song map and score: `--bar-current` (the `--wash` under a 2 px ink underline), `--score-loop-fill`/`--loop-fill`, `--loop-edge`/`--playhead`/`--now-line` (`--signal`), `--staff`, `--waveform-*`, `--hatch` (the unsure hatch).
- Beat readout: `--beat-now`, `--beat-done`, `--beat-slot`. Keyboard diagram: `--key-*` literals. Sustain tails and the sung note: `--fret-guitar`, `--fret-bass`, `--melody-vocals`.
- Segmented bar: `--segment-track`, `--segment`, `--segment-edge` (a quiet grey line around the segment; the ink once contrast is increased). The segment is lighter than its track in both themes: white on light grey in Light, mid grey on dark grey in Dark.
- HUD: `--hud-bg`, `--hud-fg`. Modal: `--scrim`. Shadows: `--elevation-popover`, `--elevation-dialog` (§9).
- Public pages: `--stage` (a black band, the same in both themes: Home's close, the one song that becomes five on How it works, and the drums on Instruments, `27` §3.1–3.2). Every public page stands on the theme's own ground; a section may take the panel grey instead. `--plate-*` are the plates and `--art-*` what is drawn on them (§4.8).

### 4.8 Surfaces and status tints

Status tints (`--success-surface`, `--destructive-surface`, `--unsure-surface`) are opaque and used only behind a banner or an inline message that also has its glyph and words. Text on them is ink at 4.5:1 or more.

**Plates and drawings** (public pages, `27` §3.1). A plate is a flat ground a public page stages one thing on: the motion card, an instrument's poster, a placeholder's picture. The six (`--plate-teal`, `-violet`, `-lime`, `-sky`, `-pink`, `-sand`) are the stems' hues, pastel in Light and deep in Dark, Canvas under forced colours. Text on one is the page's own ink, at 4.5:1 or more in both themes (`contrast.test.ts`). Only the five columns of Instruments run a plate to the screen's edges. A plate is never a section's ground, a button, a state or a text colour.

What is drawn on a plate uses the `--art-*` colours: `--art-teal-mid`, `--art-teal-deep`, `--art-sky-deep`, `--art-light` and `--art-brass`. They are for drawings alone, never for text or the app's own screens. The app's UI on a plate is drawn in the page's own theme.

On Home's posters and strings and all through Instruments a hue says which instrument: teal guitar, violet bass, lime piano, sky drums, pink vocals. Sand is for the song itself, before it has parts. Elsewhere a hue only tells one section or page from the next.

**The sheets** (`how/stack.tsx`) are How it works' own drawing: one song as five sheets seen from above, in the order the app makes them, with one line through all five at the same moment. The song's sheet is sand and the learner's part is teal; those between stand on the panel colour. Apart they open the page, closed up they end it. Every picture on that page and on Instruments reads its notes, chords and waveforms from the same four bars as Home's motion card (`home/song.ts`).

**The five instruments** (`instrument-picture.tsx`) look real, as only they, the records, the tuning fork and the things on Help do on these pages: wood, lacquer, chrome and brass. They are renders of our own models, built from real measurements in `scripts/art/instruments.py` (Blender) and saved by `scripts/art/webp.py`; no photograph is traced, no model is borrowed, and no maker's headstock, badge or logo is shown. Their ground is transparent and keeps the shadow, so one file stands on its plate in both themes. To change one, edit the script and render again. They are shown two ways: whole in Instruments' five columns (`instruments/columns.tsx`), each in the middle of its column so that a phone's fifth of the screen still shows what it is, opening the page whole and ending it cropped at the shoulders; and from up close on Home's posters (`home/posters.tsx`), with what names the instrument above the slip of notation.

**The records** (`plan-cards.tsx`) are Pricing's pictures, made the same way from `scripts/art/records.py`: one sleeve for each full analysis a plan gives, so Free is one, Plus fifteen, and Ultra a row that leaves the frame. They stand on sand, since a sleeve is a whole song. Their covers are drawn in the script and name nobody. The plan's own words always give the number. The single one ends the page beside the way in.

**The tuning fork** (`accuracy/pictures.tsx`) is Accuracy's picture: what a player checks a note against. It is made the same way from `scripts/art/fork.py`, upright on its sounding box to open the page and lying down to end it, on sand both times. It carries its pitch, A 440, and no maker's mark.

**On Help** three things a player owns are made the same way from `scripts/art/help.py`, on sand: a woven guitar lead pulled out to open the page, the same lead plugged in to end it, and a page-turner pedal beside what its sides do.

**A chart** on a public page is drawn for its figures: a bar for a score, a mark for each thing counted (a hundred notes, 52 bends), a drum's rim filled as far round as its score. A miss differs from a hit by shape as well as colour, and the number always stands beside the drawing in text.

**The house drawing** is five strings that run together and come apart (`Strings` in `marketing/site.tsx`): one song, five parts. It stands on the placeholders in one tone. It is decoration and never moves.

**The light** on Home's close (`home/light.tsx`, `home/light-shader.ts`) is one sheet of white light on `--stage`, folded into a Z and squeezed in the middle, with cool rims. It is drawn by our own WebGL shader, whose colours are its own and stand nowhere else. It lies under the heading and the button and runs into the footer. Its faded top edge starts level with the button, which has its own ground; no other text stands on it. A browser without WebGL shows the house drawing in the five hues instead.

### 4.9 Deviation register

- **Near-black and off-white grounds** (§4.1). Open: the owner decides whether to keep them over pure black and white.
- **Reading weights.** The reading sizes are set at 500. The notation renderer draws its own digits and is the one place a heavier weight appears.

## 5. Confidence encoding (one rule for every surface)

Shape first, hue last. Every digit and chord name is ink in every state.

| Confidence | Mark | Token |
|---|---|---|
| Sure | none | `--ink` |
| Probably | a 1.5 px dotted outline | `--conf-medium-edge` |
| Unsure | a 1.5 px dashed outline and a "?" (12 px, 500) | `--conf-low-edge`, the only place the unsure hue appears |
| Edited by the learner | a 2 px solid underline (told from unsure by shape: a line, no outline and no "?") | `--edited` (the ink) |
| Mostly unsure bar | one dashed outline and one "?" for the bar | `--unsure` |
| Timing flagged | a dotted underline | `--ink` |

"Show unsure marks" (U) removes the outlines and the "?" and leaves plain ink. The legend, behind the unsure chip and in the Display popover, names all the marks with samples and says how often a guess like it is wrong, as a frequency ("about 1 in 3"). `CONFIDENCE` in `@splitune/ui-tokens` is the same table for code.

## 6. Typography and reading sizes

### 6.1 Families

Figtree for everything, at weights 400 and 500 alone. JetBrains Mono only where characters must be literal or must not shift: key caps (it has ⌘ ⇧ ⌥ ↵) and reading numbers, never prices, counters or step numbers; Atkinson Hyperlegible Next as the optional reading font. Each face has a metric-matched fallback so a font swap never reflows the transport. Lint fails on any other weight utility.

### 6.2 Type by role (rem; root 16 px, so browser zoom and 200 % text work)

Sizes and line heights are in `theme.tailwind.css`. A text role is 400 with the looser line height; a label role is 500 with the tighter one.

| Utilities | Use |
|---|---|
| `text-kbd` | key caps only |
| `text-caption` | captions, meta lines |
| `text-label-sm`, `text-body-sm` | secondary labels, status words, group heads; secondary text, descriptions |
| `text-label`, `text-body` | controls, tabs, row titles; body |
| `text-field` | text in fields on coarse pointers (16 px so iOS does not zoom) |
| `text-title`, `text-lead` | song and panel titles, readouts; long-form lead |
| `text-heading`, `text-readout`, `text-display` | page and dialog headings; large readouts; marketing and empty-state heads |
| `text-hero` | the waiting screen's title from 640 px (`practice/arrival-screen.tsx`) |
| `text-deck` | the paragraph under a public page's title or a section's heading, at most 50ch |
| `text-scene`, `text-chapter`, `text-show` | a card's title; a section's heading, at most 20ch (also the sign-in page's promise); a public page's title (fluid) |

Nothing is set below 11 px. Tracking tightens with size. Every number that changes is `tabular-nums`. Sentence case; no uppercase or letter-spaced eyebrows.

### 6.3 Practice reading scale (distance presets)

`text-read-tab`, `-chord-current`, `-chord-next`, `-chord-sheet`, `-chord`, `-bar-number`, `-readout` and `-label` scale with the distance preset (`data-distance`: Desk, Music stand, Floor), Stage's `--read-scale` and the device calibration. Coarse pointers start at Music stand. Floors: tab digits never below 18 px, Music-stand tab at least 36 px, the current chord at least 32 px at Desk and 88 px at Floor.

## 7. Layout and spacing

- A 4 px grid; gutters of 16, 24 and 32 px.
- **App shell** (library, with Settings a dialog over it, 27 §3.9): one column under a top bar at every width, no sidebar (27 §1 says why): 64 px from 1024 px, 48 px and a bottom navigation bar below that.
- **Practice**: top bar 52 px (48 on phones), the music edge to edge with the chord line at its head, then one flat bar at the bottom: the song map over the transport (one 72 px row from 1280 px, more rows below that; `27` §3.7.1). Loop and Mix are large dialogs (`12` §1.1), closed by default. The Fix page puts its question under the music at every width (beside it on a phone on its side; `27` §3.8). Nothing floats on the notation except the count-in and a URL import's video.
- Lists are hairline rows, not card grids. Settings are rows, not cards. Whitespace before rules.
- Content widths: library 1200, the Settings dialog 960 with a 648 column, forms 400, reading 72ch, bare pages 480.
- **Public pages** (`features/marketing/site.tsx`): one column of 90 rem (`max-w-site`) shared by the 64 px bar, every section and the footer, which is black in both themes. Space divides sections, sometimes with the panel grey; a hairline divides rows; a box is for something to compare or act on. Compositions change from one section to the next. The legal pages are one reading column. The kit's parts: §12.4.
- Layouts hold with short, typical and very long content (an 80-character title, F♯m7♭5, 99+).

## 8. Targets and hit areas (CSS px)

| Token | Minimum | Where |
|---|---|---|
| `--target-min` | 24 | section chips on the song map, fine pointers only |
| `--target` | 44 | every control in browse density |
| `--target-practice` | 48 | every control in practice density |
| `--target-play` | 64 | Play |
| `--target-stand` | 88 | Stage |

The target is the element's own border box. A control whose face is smaller than its target pads out to it with a transparent border; no face is smaller than 36 px, except the segmented bar's and the Select's (32 px). A Select's list has compact 28 px rows on fine pointers (above WCAG 2.5.8's 24 px) and the full target on coarse ones.

## 9. Shape, borders and elevation

- **Radii by what they round:** controls are pills (`rounded-full`), except the segmented bar (track and segment both `rounded-field`); media (`rounded-media`); a song's cover (`rounded-cover`); fields (`rounded-field`); popovers, menus, toasts and a block set apart inside a page (`rounded-panel`); dialogs and sheets (`rounded-dialog`); a public page's tile (`rounded-tile`, `27` §3.2). A child's radius never exceeds its parent's.
- **Lines:** `--border` is decorative. `--border-strong` rings a control that also has a label or an icon. `--edge` is a control's only boundary (fields, steppers, checkboxes, switch and slider tracks) and is at least 3:1. One hairline per edge.
- **Elevation:** only floating layers cast a shadow: `shadow-popover` and `shadow-dialog`, each a close black layer under a wide one. A panel sits in the page, so it has a hairline and no shadow. A shadow is never the only boundary. On a public page the app's own UI standing on a plate also casts `shadow-popover`, since it is shown lifted off it; sections and cards cast nothing.
- **Focus:** a 2 px solid ink outline at a 2 px offset, 3 px under increased contrast, inside the edge on fields. `:focus-visible` only. Removing an outline without a replacement fails lint.

## 10. Motion

Tokens (values in `themes.css`): `--duration-fast` (press, hover, toggles), `-base` (popovers, tabs), `-slow` (sheets), `-slower` (layout morphs only), `-glide` (something travelling to a new place), `--stagger` (lists entering). Four curves: `ease-standard`, `ease-enter` (decelerate), `ease-exit` (accelerate) and `ease-glide` (a spring with no bounce), which goes with `--duration-glide` for a song that travels to its new place or a waveform on its way to the song map (view transitions, `27` §3.5).

Only `transform` and `opacity` animate, except a song's waveform drawing itself in (a clip), a cover taking its colour (a filter), the Play mark's `clip-path`, the loop wash's `background-color` and the indicator's `width` (each one small element). Press scales to 0.97. The playhead follows the audio clock by `transform`. Every Dialog and AlertDialog fades in while scaling from 0.98 over `--duration-base`, `ease-enter`, with its scrim, and leaves the same way; while it leaves it takes no presses, and what it says does not change. The command palette closes at once when a result is chosen, so it never overlaps what that opens. Under reduced motion every duration is 0, pages turn and the playhead steps by beat. Nothing flashes more than three times a second. Every key, tap and pedal press is confirmed within 100 ms.

A running view transition ends as soon as an element it animates leaves the page, so a name goes only to elements that outlive it: Practice's loading screen is replaced within that time, so the waveform lands on an empty box in the focus layout (`song-wave-place`). The shells' headers are named (`app-header`) only where `view-transition-class` exists (Chrome 125, Safari 18.2, Firefox 144): Chromium 111 aborts the transition with a console error over a named header that has no containment, or that is replaced while it runs. Without the name the header cross-fades with the page.

The public pages (`27` §3.1–3.2) are still but for four pictures: the motion card and the light on the close, both on Home and far apart, the sheets that open How it works, and the columns that open Instruments. Home's motion card is drawn frame by frame from one clock (`home/flow.ts`; the tree it draws is `home/scene.ts`), changes only position, size, path and opacity, and uses no filter. It is about 18 s long and loops; it runs only while on screen and wakes where it was. Under reduced motion it is its finished frame. The light drifts slowly, never flashes, runs only near the screen and is one frame under reduced motion; its shader is compiled only as the visitor nears it, and it draws at most 2.6 million pixels a frame. Neither has a pause button, by the owner's decision: they stop only for reduced motion, which leaves WCAG 2.2.2 unmet on Home (`28` §5). How it works' sheets part once as the page opens (`.layer` in `styles.css`), rest within two and a half seconds and never move again, so they need no pause; under reduced motion they are apart from the first frame. Instruments' five pictures rise 10 px once as the page opens (`.arrive`), and a column widens under the pointer or the focus; under reduced motion both are immediate. The title and its paragraph never animate: one of them is the LCP element. Besides it: the bar's frosted surface fades in once the page leaves its top, an answer settles into place as it opens, hover changes a colour, and on the legal pages the rail's mark slides to the section being read.

The sign-in page's content under the form (`27` §3.4; `auth/reveal.tsx`) arrives once as it is scrolled to: its blocks rise 10 px as they fade in and its heading's words fade in one after another. Only what is below the screen when the page is ready is ever hidden.

The practice screen (`27` §3.7.1) moves only to say what changed, each move once, within the tokens above and with no bounce (`apps/web/app/styles.css`, "practice motion"):

| Motion | What it says | How |
|---|---|---|
| The hand-off | the chord changed | every name on the chord line travels from where it stood to where it now stands (`hand-off.ts`; measured once per change, moved by `transform`): Next glides to Now's place and grows to its size, the names behind close up, a new name fades in at the end, and the chord that was Now fades out where it stood. The 2 px line under the current chord runs out as the change comes, written from the audio clock by `transform`; under reduced motion it is a plain line that does not move |
| The beat ruler | a beat passed, over piano's notes and staff | the chords ahead and the ruler step one beat towards the now-line in `--duration-base` and rest until the next (`piano-lane.tsx`); a chord that arrives replaces the one at the line. It never slides continuously beside notes that fall, and a seek is instant |
| Play ⇄ Pause | the transport's state | the mark morphs between the triangle and the two bars |
| The view switch | which paper is shown | the one segment slides to the new choice (`ToggleGroup indicator`); the paper switched to fades in. The paper the screen opens on does not fade |
| A loop is made | the loop exists | a wash of ink drains out of the loop capsule; the capsule itself is never faded, moved or resized, so it is a control from its first frame |
| The Fix page's question | the next spot comes | rises 4 px and fades in |
| Quiet mode | the player is playing, not operating | the top bar, the deck's helpers and the paper's rare controls fade out slowly and return fast. They leave entirely, as a video's controls do: a dimmed label would fall under 4.5:1 |
| The play deck | the screen arrived | rises 16 px and fades in once, on the loading screen; the real deck then stands in the same place without moving |
| Count-in | the beat | the number steps in on each beat |

Onboarding's `/start` (`27` §3.3) moves the same way, with `transform` and `opacity` alone (`styles.css` "An example song's picture"):

| Motion | What it says | How |
|---|---|---|
| A phrase plays | what you are about to play | its marks light up from the left at an even pace, a window sliding in over the same marks at rest; once as the card arrives, card after card, and again under the pointer. It ends by itself, so it needs no pause; under reduced motion the phrase is simply lit |
| Another instrument | another shelf | the switch's segment slides, the cards rise in, in the new hue |
| A state resolves | loading, failed, empty, loaded | nothing moves: each state sits in a frame of the shelf's own size |

## 11. Iconography and brand marks

Lucide at a 1.8 stroke, 20 px in controls and 16 px in small ones, plus the custom set in `apps/web/app/ui/icons`. Icons take `currentColor`. The wordmark is a logotype and sits outside the type scale.

The mark is a disc split in two by one S-shaped cut: a song coming apart into parts, and the spine of the "s". It is one colour by construction (the current text colour, never a second colour inside it), the two halves are the same shape turned 180°, and the cut stays at least 1.5 px wide at 16 px. The favicon, PWA icons and apple-touch-icon draw the same paths (`MARK_PATHS` in `apps/web/app/ui/brand.tsx`; `pnpm --filter @splitune/web icons` renders the PNGs).

## 12. Components

All in `apps/web/app/ui`, each with stories (doc 28 §2). Props and variants are in the code; the rules:

### 12.1 Base

| Component | Rule |
|---|---|
| **Button** | A pill. `primary` is the one filled ink control, `outline` the everyday button, `quiet` recedes into the chrome, `selected` is an "on" state (the 1.5 px ink edge). `shortcut` sets `aria-keyshortcuts`; the key is not printed. Loading keeps the label and adds a spinner after 300 ms. |
| **Kbd** | A key cap: 11 px, 20 px tall, a flat `--border-strong` edge, no fill. Hidden on coarse pointers. |
| **ToggleGroup** | The segmented bar: one of a few on a filled 32 px track, the chosen one a filled segment as tall as the track and flush with its edges, with ink words. With `indicator` the segment slides to the new choice. The target is still the whole box (§8), taller than the track. `ui/segment.ts` holds the look for Tabs, the account menu and the public pages' switches. |
| **Toggle** | A pill. On is the 1.5 px ink edge; `invert` fills with the ink for the letter toggles; `dot` adds a hollow dot that fills. |
| **Tabs** | `look="line"`: a hairline with a 2 px ink underline on the selected tab, for sections. `look="segmented"`: the segmented bar, never spanning the width, for views of one thing. |
| **ChoiceRow, ChoiceRowGroup** | One of several, as rows; the chosen row has the ink edge and a check. `size="sm"` is the list form. |
| **Switch, Checkbox, RadioGroup** | An `--edge` boundary at rest; on is the ink with a knob position, a check or a dot. The Switch is shadcn's base-nova Switch as published; in a label row the row is the 44 px target, on its own its hit area is 56 × 34.4. |
| **Field, Label, Input, Select, NumberField, Slider** | Labels above. A Slider's knob is centred on its value (`thumbAlignment="center"`, the control padded by half the knob's box), so the fill ends under the knob and a slider at its minimum (a muted volume) shows no fill. With a mouse only the knob (20 px; 14 on a 4 px track in the volume's capsule, `size="small"`) is grabbed, and a press beside it sets the value there; on touch the whole box is. A 1 px `--edge` border that turns to ink on hover and focus. Errors under the field with an icon and `aria-describedby`. A Select's list opens just under its trigger's face (at least as wide, aligned to its start): `text-body-sm` rows (§8), the row under the pointer or keys on `--hover`, the chosen one with a check. A Select has one compact size: a filled 32 px face with no edge inside its whole target, 208 px wide (140 px at the end of a row in the Display popover), its value in `text-body-sm` and a chevron; invalid adds a red line. |
| **Dialog, AlertDialog, Drawer, Popover, DropdownMenu, Tooltip, Toast** | `--raised`, one hairline, `shadow-popover` or `shadow-dialog`. A Dialog and an AlertDialog fade and settle from 0.98 (§10). AlertDialog only for deleting a song or the account, or discarding a recording that was not added. |

### 12.2 Splitune kit

| Component | Rule |
|---|---|
| **Fix panel** (`features/practice/fix-panel.tsx`) | The question under the music (`27` §3.8): `--panel`, no shadow, its top edge the progress line. In reading order: the count and the last decision, the question, Hear it, the answers, the foot. One filled control: Hear it until the spot was heard, then the main button. |
| **AnswerTile** (`features/practice/fix-answers.tsx`) | One answer of several, a native radio in a tile: its name, one line on where it comes from, a chord shape where there is one, and its digit as a key cap (the check takes its place once chosen). `--edge` at rest, the 1.5 px ink edge and a check when chosen (§4.5), never a fill. Names wrap, never truncate. In a row from 641 px, two across on phones. |
| **Tool dialog** (`features/practice/tool-dialog.tsx`; Loop and Mix) | A large modal `Dialog`, `min(72rem, 100vw − 3rem)` × `min(46rem, 100dvh − 3rem)`, the whole screen on a phone. Head: the title over a summary in words of what is set; body: columns divided by one hairline, sections by hairlines, no cards and no tabs; foot: Play (the one filled control) with the place in the song, and Done (outline); no ×. Keys and the pedal keep working inside it (`data-practice-keys`). No layer opens from it. The Loop dialog's **bar map** is a grid of bar cells (number and chords) with the loop's wash and edge, the first bar tapped dashed and the bar playing underlined, as on the music. |
| **ListGroup, ListRow** | A quiet group head over hairline rows. A row is media, a title, one meta line and an aside (a Status, one action, a ⋯ menu). The row's link stretches to the whole row. The current row has a 2 px ink edge on its leading side. |
| **Status** | A glyph and words; each state has its own glyph shape. Hue only for ready and failed. |
| **Stat** | A tabular figure over its label, no card. |
| **ExampleCover** (`features/onboarding`) | An example song's record sleeve, square, `rounded-cover`, with a hairline so a black or white sleeve keeps its edge on the page; its instrument stands in where there is none. Decoration to assistive tech: the title beside it names the song |
| **SongCover, StartPoint** (`features/library`) | A song as a square picture (the video's still, or its waveform wrapped round its instrument; grey while it can't be played), and its waveform as a slider for where to start, ink before the playhead and `--waveform-peak` after it (27 §3.5). |
| **Transport** (`TransportButton`, `SpeedControl`, `VolumeControl`, `PassControl`) | Three groups (`27` §3.7.1): the tools (Loop, Mix, Count-in, Click), the position with Play, then speed and volume. Quiet 48 px controls with no key printed on them (the tooltip names it); Play is the 64 px filled circle. The speed steppers and readout share one capsule with a hairline edge; Loop is ink-edged while the loop is on. A control that holds a value shows it under its name (`TransportButton` `value`: `text-label-sm` over `text-caption`, the value in ink while pressed), and its accessible name joins the two ("Count-in: 1 bar"); on one row the volume is instead one filled capsule (`--hover`) holding the speaker (Mute; crossed while muted, no ring) and a fader; `iconless` drops the glyph on phones, never the words. The pass prompt sits in the transport, never on the notation. |
| **StemRow, MixPresetGroup** | A stem's 4 px rule beside its name, `invert` toggles **Mute** and **Solo** in words, a fader with a hairline tick at 0 dB and a plain-text readout in words directly after it. A container query sets the row: from 32 rem one line (rule · name · fader · readout · Mute · Solo); narrower, the fader and readout on a line of their own. Presets are one radio group of rows, each its name over its gloss with an edge at rest and a check when chosen. |
| **ConfidenceLegendPopover** | Reads as a menu: a quiet `text-caption` head, one mark a row with its name, a hairline, then the rows that act, full width with `--hover` under the pointer: "Show uncertainty" with its Switch at the end and an optional `action` (Practice: "Fix n unsure", pencil). Marks and icons share one leading column; the marks' rows have no hover, since they do nothing. |
| **Display popover** (`features/practice/display-tab.tsx`) | One setting a row, its name at the start and its control at the end: the theme as a moon, a sun and a monitor in a segmented bar (named in tooltips), other choices as Selects, switches with the whole row as their label, the reading size as a slider with its value after it. Groups are set apart by a hairline under a quiet `text-caption` name. The marks' key lies in two columns under "Show uncertainty". |
| **WaveformTimeline** | The song map: the waveform, the loop as an ink-edged band, the playhead a 2 px ink line. It can carry section chips over the waveform; no song has them yet (`21` V3, open). |
| **BeatPulse** | One dot per beat (14–26 px), the downbeat square, the current one filled with a ring (§4.7). Practice shows the beats as small pips beside the bar number, and a pulse there is open (`21` V9). |
| **ChordChip, ConfidenceLegend** | §5. |
| **PedalHud** | One quiet line naming the source and the action, on `--raised`, outside the music. |
| **StageList, WorkerStatus, EmptyState, Skeleton, Progress, Banner, InlineError** | §13. |

The part switcher and the arrival screen (`27` §3.7.7, §3.7.3, §3.7.8; `features/practice`, `arrival-screen.tsx`) add no shared component and no token. The switcher is a `DropdownMenu` of radio items drawn as a `Select` is (`SELECT_FACE`, `SELECT_ROW` in `ui/segment.ts`, the owner's choice; it stays a menu because its list also holds an action) (on phones `ChoiceRow`s in their list form inside the Part and view sheet, a modal `Drawer`, over the `ViewSwitch`). The arrival screen's lanes are the stems' own colours (§4.4) on hairlines with the instrument's drawing and name beside each (never colour alone); the part picker's rows follow `ChoiceRow`'s selection around native radios; the `StageList` is behind "Show every step". Its motion is in `styles.css` ("A song arrives") on the §10 tokens.

### 12.3 State matrix (every interactive component, both themes, both contrast levels)

| State | Treatment |
|---|---|
| Rest | no fill; quiet controls are muted text |
| Hover | `--hover`, text to ink; supplementary |
| Pressed | scale 0.97 or `--pressed` |
| Focus | the 2 px ink outline |
| Selected, current, on | §4.5 |
| Disabled | faint text, a **dashed** `--edge` boundary on buttons and toggles (a solid ring means "on"), no fill, never opacity; "Unavailable" in the accessible name and the reason in words where there is room |
| Loading | the label stays; a spinner after 300 ms |
| Invalid | a `--destructive` edge, an icon and the message under the field |

### 12.4 Public pages

The kit is `features/marketing/site.tsx`; what each page holds is `27` §3.1–3.2.

- **The filled pill is always the same way in** (`WayIn`). Anything else a section offers is an outline or a link.
- **Questions** are native disclosures between hairlines, in one narrow column.
- **The close** is black with a heading and the way in alone, and runs into the footer. Only Home has one; How it works ends on its closed sheets and Instruments on its five columns, on the page's own ground; Pricing ends on a sand plate with one record, Accuracy on one with the tuning fork and Help on one with a lead plugged in.
- **Pictures are drawings** of the product, the instruments and the notation, in the plates' colours. No photography, stock illustration or icons used as pictures; the exceptions are the five rendered instruments, the records, the tuning fork and the things on Help (§4.8), the sign-in page's photograph and the covers of songs (`27` §3.3, §3.5). A song named in a drawing is invented.
- **Nothing is driven by the scroll,** nothing sounds, and at most one picture on the screen moves (§10).

The sign-in page keeps its own parts (`features/auth/auth-kit.tsx`).

## 13. Feedback patterns

- **Loading:** a skeleton that matches the final layout where the layout is known; a spinner in the button for short actions, after 300 ms; for long jobs a determinate bar, the named stages and an ETA as a padded range that never sits at 99 %.
- **Empty:** no box. An icon, a heading, one sentence and the primary action.
- **Errors:** what happened, what it means, what to do. Inline, beside what failed. No raw codes.
- **Saving:** per field, "Saving…", "Saved", "Couldn't save. Try again."
- **Undo before confirm:** edits apply at once with an Undo toast. AlertDialog is for deleting a song or the account, and for discarding a recording that was not added, only.
- **Offline worker:** a calm queued line, never a stalled bar.
- **Announcements:** state changes that matter are in a polite live region; the HUD is visual confirmation only.

## Open questions

- The owner decides whether to keep the near-black and off-white grounds (§4.9).
- The reading sizes at weight 500 need the G5 music-stand test (doc 28 §6).
