---
title: Design system and visual language
---

# Design system and visual language

The rules for how Splitune looks and behaves at the component level, and their reasons. Token values are in `packages/ui-tokens/src`, components in `apps/web/app/ui` with stories. Screens and flows are doc 27; the checks and the review checklist are doc 28.

Code cites this document by section ("26 §4.6"), so section numbers never change.

## 1. Design direction

### 1.2 Principles (use them to settle design arguments)

1. **The music leads.** In the default practice state the notation gets at least 70 % of a 1440×900 viewport and at least 55 % of a 375×812 one. Anything that would take that room is summoned, not docked.
2. **At most one primary per view.** A page, a dialog or a sheet has at most one filled ink control, and none when no action leads. Practice's is Play. On the public pages the bar keeps the site's way in (the example song, or the library) as its one filled control, and the page's own filled controls all offer one action, which the page may repeat.
3. **State is shape.** Selection, confidence, status and focus are each readable with every hue removed.
4. **One key, one press.** Every practice action is one key or one pedal press, and a two-button pedal runs a session. Keys are in the shortcuts overlay and the tooltips, never printed on a control.
5. **Nothing arriving moves what is in use.** The transport never moves. A layer that arrives is announced, not swapped in under the playhead.
6. **Say why.** A control that cannot be used yet says what it is waiting for.

### 1.3 Character

- **Practice** is a quiet desk the learner returns to every day, not a console: no fill at rest, few separators, no tool docked beside the music.
- **The public pages** are the same desk seen from outside: quiet bands, each saying one thing and then showing the app doing it.
- Copy uses sentence case, numerals with their units, and no exclamation mark except for something the learner did.

## 2. Appearance (theme) model

The inline display script (`apps/web/app/ui/display.ts`) sets `data-appearance`, `data-contrast` and the other display attributes on `<html>` before first paint. The choice is stored per device.

- **Dark** is the default on every new device, whatever the system prefers, and without JavaScript. The choice `system` follows the OS.
- **Stage** is Dark with larger reading sizes, and never at the Desk distance (it raises Desk to Music stand). It is a stored value, not a choice: no setting offers it, a device that has it stored shows Dark as chosen, and the next change of theme or distance stores `dark`.
- **Increased contrast** (the setting, or `prefers-contrast: more` with no stored choice) moves secondary text, hairlines, control edges, staff lines and the waveform further from the ground, and widens the focus outline to 3 px.
- **Forced colours:** selection, focus, the filled control, the loop's edges and the current beat are `Highlight`; the playhead and the now-line are `CanvasText`.
- **Subtrees:** any element with `data-appearance` shows that theme, so a component never assumes the page's.

## 3. Token architecture

Three tiers:

1. **Primitives** (`primitives.css`): the neutral ramps, the status hues and the stem hues, as OKLCH literals inside sRGB.
2. **Roles** (`themes.css`): each reads a step of its theme's ramp, a primitive or another role, and the same step in Dark and Light (`ROLE_STEPS`).
3. **Component tokens** (`themes.css`): they read roles or carry their own contrast-tested literal, never a primitive.

Tailwind's own palette, type, radius, shadow and easing scales are cleared, so `bg-gray-800`, `text-sm` and `rounded-lg` produce nothing. Lint fails on values outside the tokens (28 §3).

## 4. Colour

### 4.1 Neutrals and surfaces

A step of the grey ramp has one job in both themes. The two ramps are tuned apart, not mirrored: Light's raised layer is lighter than its page.

| Step | Job | Roles |
|---|---|---|
| 1 | page and notation paper | `--background`, `--paper` |
| 2 | the transport bar, wells, skeletons | `--panel` |
| 3 | floating layers | `--raised` |
| 4 | hover; the wash under a current bar or row | `--hover`, `--wash` |
| 5 | pressed | `--pressed` |
| 6 | decorative hairline | `--border` |
| 7 | the ring of a labelled control | `--border-strong` |
| 8 | a control's only boundary, staff lines | `--edge`, `--staff` |
| 9 | dimmed chrome text | `--faint-foreground` |
| 10 | secondary text | `--muted-foreground` |
| 11 | hover of the filled control | `--primary-hover` |
| 12 | ink | `--foreground`, `--primary`, `--selected`, `--signal`, `--ring` |

- Surfaces nest at most three deep: page, panel or raised layer, and a well inside it.
- The grounds are near-black and off-white, not pure, so that small Figtree 400 does not halate on Dark and Light has a real raised step. Ink on the page stays above 16:1.

### 4.2 The ink as accent and interaction

The ink is the only accent: the one filled control, every selected or current mark, focus, and "now" (the playhead, the loop's edges, the current beat).

### 4.3 Status

| Role | Meaning | Always with |
|---|---|---|
| `--success` | ready, saved, clean | a check glyph and words |
| `--destructive` | failed, delete | a cross or warning glyph and words |
| `--destructive` | recording | a square Stop button |
| `--unsure` | a transcription the model doubts | a dashed outline (§5) |
| `--edited` | changed by the learner: the ink, not a hue | a 2 px solid underline |

- Warnings and information have no hue: they are muted text with a glyph.
- Every surface and line is opaque, so contrast can be checked as drawn. Only the scrim behind a modal is translucent.

### 4.4 Categorical: stems, strings, hands

- The stem hues stay at least 12 ΔE2000 apart for normal vision and for simulated protanopia, deuteranopia and tritanopia in every appearance.
- A stem's hue never stands without the stem's name.
- Practice's Mix rows and the waiting screen's lanes use no stem hue: a row is told by its name.
- Strings differ by position, never by colour.
- On the Notes views an instrument's own hue draws its notes.
- The two hands each have a hue and always their letter, L or R.

### 4.5 Usage rules

- **Selection is never a grey fill, except in the segmented bar.** No two surfaces of a ramp differ by 3:1, so a surface alone cannot be the state.
- **Selected, current and "on" are one of four marks:** a 1.5 px ink edge, a 2 px ink line, a check, or an inversion (Mute and Solo). Each is at least 7:1 against what it sits on and has its `aria-*` state.
- **The segmented bar** fills its chosen segment, by the owner's choice. That fill is under 3:1, so the chosen words are also the ink where the others are muted. The segment's edge becomes the ink in increased contrast and `Highlight` in forced colours.
- **`--wash` never appears without an ink line.** It only makes the line's area easier to find.
- **Hover is supplementary,** never the only cue.
- **A meter that isn't progress** is not filled with the ink.
- **No hue for emphasis.** Emphasis is size, weight, position and space. There is no brand colour, and no amber, orange or yellow anywhere. Colour means status, a stem, a hand or "unsure", and never carries that meaning alone.

### 4.6 Verified contrast (WCAG 2.2)

`contrast.test.ts` checks `CONTRAST_PAIRS` in six contexts (Dark, Light, Stage × normal, increased):

- **7:1** for ink and secondary text on the page, and for notation ink on the paper, the loop band and the current bar.
- **4.5:1** for all other text.
- **3:1** for control boundaries, focus, selection, "now", staff lines and graphics.
- `--border` is decorative and has no minimum. `--border-strong` is below 3:1, so it rings only controls that also have a label or an icon.

The test pins the measured ratios, so a change to a token value updates the test.

### 4.7 Component tokens (tier 3) and the remaining roles

- The song map hatches bars that are mostly unsure, so the state is a pattern and not only a tint.
- In the beat readout the downbeat is a square and the current beat has a ring, so neither depends on tone.
- Rhythm stems under the tab are faint, so that they don't compete with the digits.
- `--stage` is a black band, the same in both themes. It is for the footer, Home's close and at most one section of another public page. Everything else there stands on the theme's ground or the panel grey.

### 4.8 Surfaces and status tints

**Status tints** only back a mark or an action that already has its glyph or words, with text at 4.5:1 or more. Banners and inline errors have no tint.

**Plates** (`--plate-*`) are the flat grounds a public page stages one thing on.

- A plate is never a section's ground, a button, a state or a text colour. Only the five columns of Instruments run a plate to the screen's edges.
- Text on a plate is the page's own ink, at 4.5:1 or more in both themes. App UI on a plate is drawn in the page's own theme.
- On Home's posters and all through Instruments a hue says which instrument: teal guitar, violet bass, lime piano, sky drums, pink vocals. Sand is for the song itself, before it has parts. Elsewhere a hue only tells one section from the next.
- `--art-*` colours are for drawings on a plate, never for text or the app's own screens.

**Lifelike pictures** are only the five instruments, the records, the tuning fork and the things on Help.

- They are renders of our own models. To change one, edit its script in `scripts/art` (Blender) and render again.
- No photograph is traced and no model is borrowed. No maker's headstock, badge, logo or mark is shown, and the records' covers name nobody.
- Their ground is transparent, so one file stands on its plate in both themes.
- Pricing shows one record for each full analysis a plan gives, and the plan's own words always give the number.

**Drawings**

- Every picture on How it works and Instruments reads its notes, chords and waveforms from the same four bars as Home's motion card (`home/song.ts`), so the song never contradicts itself.
- A chart is drawn from its figures. A miss differs from a hit by shape as well as colour, and the number always stands beside the drawing in text.
- The house drawing (five strings that come apart) is decoration and never moves.
- No text stands on the light of Home's close except the button, which has its own ground. A browser without WebGL shows the house drawing instead.

### 4.9 Deviation register

- **Near-black and off-white grounds** (§4.1). Open: the owner decides whether to keep them over pure black and white.
- **Reading weights.** The reading sizes are set at 500. Heavier weights appear only in drawn notation.

## 5. Confidence encoding (one rule for every surface)

Shape first, hue last. Every digit and chord name is ink in every state. `CONFIDENCE` in `@splitune/ui-tokens` is this table for code.

| Confidence | Mark |
|---|---|
| Sure | none |
| Probably | a 1.5 px dotted outline |
| Unsure | a 1.5 px dashed outline and a "?" (12 px at 500 on the score); the only place the unsure hue appears |
| Edited by the learner | a 2 px solid underline in ink, with no outline and no "?" |
| Mostly unsure bar | one dashed outline and one "?" for the bar, instead of a mark per note |
| Timing flagged | a 1.5 px dotted underline, drawn only on a sure note |

- **Gap:** the guitar, piano and melody rolls and the drum grid dash the outline of "probably" notes too, so only the edge colour and the missing "?" tell them from unsure ones. The intended mark there is the dotted outline.
- A moved octave ("8va", "8vb") and a note with no place on the neck ("!") are facts about placement, not uncertainty. They never get a dashed or dotted outline.
- The note sounding now is its fret digit in an ink box, on the tab only.
- "Show uncertainty" off removes the outlines and the "?" and leaves plain ink. The unsure chip stays.
- The unsure count is each unsure chord, each unsure note outside a mostly unsure bar, and each such bar once.
- How much is unsure, and how often a guess is wrong, are said as frequencies ("about 1 in 8"), never as a score.

## 6. Typography and reading sizes

### 6.1 Families

- **Figtree** sets everything, at weights 400 and 500 alone.
- **JetBrains Mono** is only for key caps (it has ⌘ ⇧ ⌥ ↵) and tab digits. Every other number is Figtree with tabular figures.
- **Atkinson Hyperlegible Next** is the optional reading font.
- Each face has a metric-matched fallback, so a font swap never reflows the transport.

### 6.2 Type by role (rem; root 16 px, so browser zoom and 200 % text work)

A text role is 400 with the looser line height; a label role is 500 with the tighter one. Sizes are in `theme.tailwind.css`.

| Utilities | Use |
|---|---|
| `text-kbd` | key caps only |
| `text-caption` | captions, meta lines |
| `text-label-sm`, `text-body-sm` | status words and group heads; secondary text |
| `text-label`, `text-body` | controls, tabs, row titles; body |
| `text-field` | text in fields on coarse pointers (16 px so iOS does not zoom) |
| `text-title`, `text-lead` | song and panel titles, readouts; long-form lead |
| `text-heading`, `text-readout`, `text-display` | page and dialog headings; large readouts; empty-state heads |
| `text-hero` | the waiting screen's title |
| `text-deck` | the paragraph under a public heading, at most 50ch |
| `text-scene`, `text-chapter`, `text-show` | public pages: a card's title; a section's heading, at most 20ch; the page's title |

- Nothing is set below 11 px, words in drawings included.
- Every number that changes is `tabular-nums`.
- Use no uppercase or letter-spaced eyebrows.

### 6.3 Practice reading scale (distance presets)

The `text-read-*` sizes scale with the distance (Desk, Music stand, Floor), Stage, and the learner's reading size (80 to 140 %, in steps of 10).

- With no stored choice, a phone with a coarse pointer (width or height at most 640 px) starts at Floor, any other coarse pointer at Music stand, and a fine pointer at Desk.
- Tab digits are 24, 36 and 54 px at the three distances and never go below 18 px. The current chord is at least 32 px at Desk and 88 px at Floor.
- A bar too busy for its row gets smaller digits, down to its distance's floor (`27` §3.7.1).
- On a phone's Chords view a name too long for the width shrinks to fit.

## 7. Layout and spacing

- A 4 px grid; gutters of 16, 24 and 32 px.
- One column under a top bar at every width, with no sidebar (27 §1 says why). Below 1024 px the app shell adds a bottom navigation bar. Practice's layouts are `27` §3.7.1–3.7.2.
- Layouts are chosen from the viewport, orientation and pointer by feature queries, never from the user agent.
- A sticky bar never covers a focused element: the scroll padding must allow for each one (WCAG 2.4.11).
- **Gap:** the scroll padding and the toasts' offset allow for the bottom bar only under 640 px (`styles.css`, `--bottom-bar`), although the bar shows up to 1023 px. Between the two it can cover a focused control or a toast.
- Nothing floats on the notation except the count-in and a URL import's video.
- Lists and settings are hairline rows, not cards. Use whitespace before rules.
- Content widths are the `--container-*` tokens.
- **Public pages** share one column with their bar and footer. Space divides sections, a hairline divides rows, and a box is only for something to compare or act on. Compositions change from one section to the next.
- Layouts hold with short, typical and very long content (an 80-character title, F♯m7♭5, 99+).

## 8. Targets and hit areas (CSS px)

| Token | Minimum | Where |
|---|---|---|
| `--target-min` | 24 | section chips on the song map, fine pointers only |
| `--target` | 44 | every control in browse density, and the transport's controls on a phone |
| `--target-practice` | 48 | every other control in practice density |
| `--target-play` | 64 | Play |
| `--target-stand` | 88 | Stand view's transport. Not built (s43): nothing uses the token, and Stage has the ordinary transport |

- The target is the element's own border box, never a pseudo-element. A face smaller than its target pads out to it with a transparent border.
- A Select's list has compact 28 px rows on fine pointers (above WCAG 2.5.8's 24 px) and the full target on coarse ones.
- The Switch is too small alone (34.4 px tall), so its label row must be its target.
- **Gap:** the theme segments in the account menu are a bare 32 × 32 box (`DropdownMenuSegment`). The minimum there is 44.

## 9. Shape, borders and elevation

- **Radii** are named by what they round (`rounded-field`, `-media`, `-cover`, `-panel`, `-dialog`, `-tile`). Controls are pills, except the segmented bar. A child's radius never exceeds its parent's.
- **Lines:** `--border` is decorative. `--border-strong` rings a control that also has a label or an icon. `--edge` is a control's only boundary and is at least 3:1. One hairline per edge.
- **Elevation:** only floating layers cast a shadow, and a shadow is never the only boundary. The one exception is app UI standing on a public page's plate, which is shown lifted off it.
- **Focus:** a 2 px solid ink outline at a 2 px offset (3 px under increased contrast), inside the edge on fields, for `:focus-visible` only.
- Removing an outline without a replacement fails lint. Only the command palette is exempt: its search field is focused the whole time it is open, and the caret shows it.

## 10. Motion

**Everywhere**

- Use the `--duration-*` and `--ease-*` tokens: fast for press and hover, base for popovers, dialogs and tabs, slow for sheets, slower for a screen arriving, glide for something travelling to a new place. Nothing bounces.
- Only `transform` and `opacity` animate. An exception is one small element, or a screen that is arriving and not yet in use.
- Items entering a list are staggered; from the ninth on they enter with the eighth.
- A dialog fades in and settles, and leaves the same way. While it leaves it takes no presses, and what it says does not change.
- A dialog with its own address closes first and changes the address once it has faded.
- The command palette closes at once when a result is chosen, so it never overlaps what that opens.
- Under reduced motion every duration is 0, pages turn and the playhead steps by beat.
- Nothing flashes more than three times a second.
- Every key, tap and pedal press is confirmed within 100 ms.

**View transitions**

- A transition ends as soon as an element it animates leaves the page, so a name goes only to elements that outlive it. Practice's loading screen is replaced within that time, so the waveform lands on an empty box in the focus layout.
- The shells' headers are named only where `view-transition-class` exists (Chrome 125, Safari 18.2, Firefox 144). Chromium 111 aborts the transition over a named header that has no containment, or that is replaced while it runs.

**Public pages** are still but for four pictures: Home's motion card, the light on Home's close, How it works' sheets and Instruments' columns.

- The title and its paragraph never animate, since one of them is the LCP element.
- The motion card and the light run only near the screen and are one still frame under reduced motion. The card uses no filter. The light's shader is compiled only as the visitor nears it, and it draws at most 2.6 million pixels a frame.
- Those two have no pause button, by the owner's decision, which leaves WCAG 2.2.2 unmet on Home (`28` §8).
- The sheets and the columns move once as the page opens and rest within five seconds, so they need no pause.
- On the sign-in page, only what is below the screen when the page is ready is ever hidden before it arrives.

**The practice screen** moves only to say what changed, each move once:

| Motion | What must hold |
|---|---|
| The hand-off at a chord change | Names travel from where they stood to where they now stand, measured once per change and moved by `transform` |
| The line under the current chord | It runs out as the change comes, written from the audio clock; under reduced motion it is a plain line |
| The beat ruler over piano's notes and staff | It steps one beat and rests until the next. It never slides continuously beside notes that fall, and a seek is instant |
| The view switch | The paper switched to fades in; the paper the screen opens on does not |
| Quiet mode | While the song plays untouched, the top bar and the paper's rare controls fade out entirely, because a dimmed label would fall under 4.5:1. Any input brings them back. Under increased contrast they stay, and the transport never fades |
| The play deck arriving | It rises once, on the loading screen; the real deck then stands in the same place without moving |
| Count-in | A number, not a flash |

**Onboarding's `/start`:** a state that resolves (loading, failed, empty, loaded) moves nothing, because each sits in a frame of the shelf's own size.

## 11. Iconography and brand marks

- Lucide at a 1.8 stroke, 20 px in controls and 16 px in small ones, plus our set in `app/ui/icons`. Icons take `currentColor`.
- The wordmark is a logotype and sits outside the type scale.
- The mark is a disc split by one S-shaped cut: a song coming apart into parts. It is always one colour, its halves are the same shape turned 180°, and the cut stays at least 1.5 px wide at 16 px.
- The favicon and the app icons draw the same paths (`MARK_PATHS` in `brand.tsx`). After a change run `pnpm --filter @splitune/web icons`.

## 12. Components

The tables hold when to use a component and what must not change. Props, sizes and anatomy are in the code, and each component has stories (28 §2).

### 12.1 Base

| Component | Rule |
|---|---|
| **Button** | `primary` is the one filled control, `outline` the everyday one, `quiet` recedes into the chrome, `selected` is an "on" state. `destructive` is a red outline; `destructiveSolid` is only the confirm inside an AlertDialog. Loading keeps the label and adds a spinner after 300 ms |
| **Kbd** | It does not hide itself: a caller that only teaches a key hides it on coarse pointers |
| **ToggleGroup, Tabs** | The segmented bar is for views of one thing and never spans the width. `look="line"` tabs are for sections. The target is taller than the track |
| **Toggle** | On is the ink edge; `invert` is only for Mute and Solo |
| **ChoiceRow** | One of several, as rows: the chosen row has the ink edge and a check |
| **Switch, Checkbox, RadioGroup** | `--edge` at rest; on is the ink with a knob position, a check or a dot. The Switch stays as shadcn publishes it, so its focus and disabled looks differ from §12.3 |
| **Field** | The label is above. The error is under the field with an icon and `aria-describedby` |
| **Select** | One compact size everywhere |
| **Slider** | The knob is centred on its value, so a slider at its minimum shows no fill. With a mouse only the knob is grabbed, and a press beside it sets the value there; on touch the whole box is the target |
| **Tooltip** | It names the action and its shortcut, and only supplements a visible or accessible name |
| **Menus** | The chosen item has a check, never a fill |
| **Dialog, AlertDialog, Drawer, Popover, Toast** | The raised surface, one hairline and a shadow. When to use an AlertDialog: §13 |

### 12.2 Splitune kit

| Component | Rule |
|---|---|
| **Fix panel** | One filled control at a time: Hear it until the spot was heard, then the main button |
| **AnswerTile** | A native radio. Chosen is an ink edge and a check, never a fill. Names wrap, never truncate. **Gap:** its edge at rest is `--border-strong` and 2 px ink when chosen; the intended ones are `--edge` and 1.5 px (§4.5) |
| **Tool dialog** (Loop, Mix) | No cards, no tabs and no ×. Play is its one filled control. Keys and the pedal keep working inside it. No other layer opens from it, except a saved loop's ⋯ menu |
| **Bar map** | It marks the loop and the bar playing as the music does; the first bar tapped is dashed |
| **ListRow** | The row's link stretches to the whole row. The current row has a 2 px ink edge |
| **Status, SaveStatus** | A glyph and words; each state has its own glyph shape. Hue only for ready and failed |
| **SpeedLadder, ProgressChart, Sparkline, Meter** | States and series differ by shape as well as tone (fill, edge, dash, marker), and each has its value in words |
| **ExampleCover, SongCover** | Decoration to assistive tech: the title beside it names the song. A cover is grey while the song can't be played |
| **Transport** | Every control but Play is quiet. A control that holds a value shows it under its name, and its accessible name joins the two. On phones the glyph goes, never the words |
| **Pass prompt** | It sits in the transport, never on the notation |
| **StemRow** | The stem's name is always there. **Mute** and **Solo** are words. The readout is plain text beside the fader |
| **ConfidenceLegend** | It names every mark with a sample (§5). In its popover only the rows that act have a hover |
| **Display popover** | One setting a row, its name at the start and its control at the end |
| **WaveformTimeline** | The song map. It can carry section chips; no song has them yet (`21` V3, open) |
| **BeatPulse** | One dot per beat, marked as §4.7. Practice does not use it yet: it shows small pips beside the bar number (`21` V9, open) |
| **ChordChip** | A chord name is set as charts print it |
| **Command palette** | The selected row has the ink edge |
| **PedalHud** | It names the source and the action. Where it stands, and where that falls short: `12` §8 |
| **Banner** | Only a banner that blocks nothing can be dismissed |

- **The part switcher** looks like a Select, by the owner's choice. It stays a menu because its list also holds an action.

### 12.3 State matrix (every interactive component, both themes, both contrast levels)

| State | Treatment |
|---|---|
| Rest | no fill; quiet controls are muted text |
| Hover | `--hover`, text to ink; supplementary |
| Pressed | scale 0.97 or `--pressed` |
| Focus | the ink outline of §9 |
| Selected, current, on | §4.5 |
| Disabled | faint text, a **dashed** `--edge` boundary on buttons and toggles (a solid ring means "on"), no fill, never opacity; "Unavailable" in the accessible name and the reason in words where there is room |
| Loading | the label stays; a spinner after 300 ms |
| Invalid | a `--destructive` edge, an icon and the message under the field |

### 12.4 Public pages

What each page holds is `27` §3.1–3.2.

- **The filled pill is always the same way in** (`WayIn`). Anything else a section offers is an outline or a link.
- **Pictures are drawings** of the product, the instruments and the notation. Use no photography, stock illustration or icons as pictures. The exceptions are the lifelike pictures (§4.8), the sign-in page's photograph and the covers of songs. A song named in a drawing is invented.
- **Nothing is driven by the scroll,** nothing sounds, and at most one picture on the screen moves (§10).

## 13. Feedback patterns

- **Loading:** a skeleton that matches the final layout where the layout is known; a spinner in the button for short actions, after 300 ms; for long jobs a determinate bar, the named stages and an ETA as a padded range that never sits at 99 %.
- **Empty:** no box. An icon, a heading, one sentence and the primary action.
- **Errors:** what happened, what it means, what to do. Inline, beside what failed. No raw codes.
- **Saving:** each field saves on its own and says so; a failure stays visible with its reason.
- **Undo before confirm:** an edit applies at once with an Undo toast. An edit the API refuses rolls back with an inline notice. A toast with an action never closes by itself, and a toast is never the only place an error appears.
- **AlertDialog** is only for deleting a song or the account (including signing in again to do it), discarding a recording that was not added, and reverting every edit of a part (`27` §3.8).
- **Offline worker:** a calm queued line, never a stalled bar.
- **Announcements:** state changes that matter are in a polite live region, one per stage milestone. The HUD is visual confirmation only.

## Open questions

- The owner decides whether to keep the near-black and off-white grounds (§4.9).
- The reading sizes at weight 500 need the G5 music-stand test (doc 28 §6).
