# Loop and Mix as large dialogs — design note (2026-12-22)

The owner replaced decision 1 (12 §1.1, "drawers, not dialogs"): Loop and Mix are now one large dialog each, Volume moves to the transport, and the transport is regrouped. This note is the design written before the code; spec 12 §1.1, 27 §3.7 and 26 §10/§12 carry the result. It builds on `practice-controls-redesign.md` (the research behind the drawers), whose two concerns are answered in §4.

## 1. What I took from the Claude reference (`design_reference/claude`)
Patterns, not looks: no font, colour, logo or wording came across.
- **A choice shows its current value and explains each option in one line** (`app/composer-and-menus.md` §2–§3, `shots/app/composer/09`, `14`; `shots/app/shell/11`). The model menu is a name over a grey purpose line with a check on the current row; the filter menu prints "Status — Active ›". So: each dialog's head says what is set now ("Bars 25–28 · 4 bars", "Your part loud"); the Mix presets are rows of name over purpose line with a check; every transport control that holds a value shows it under its name.
- **Chrome appears instantly** (`motion.md`: the account menu, Ctrl+K dialog and sidebar have no animation; only a 60 ms press moves). So the dialogs, and every `Dialog` in the system, open and close with no fade or zoom (26 §10 changed). Motion stays on the music.
- **One filled button.** The notify card (`shots/app/conversation/01`) has one emphasised button and a quiet "Don't ask me again". Each dialog has exactly one filled control: Play, because listening is what both dialogs are for.
- **Plain wording, the word not the glyph.** The shortcuts dialog (`shots/app/shell/07`) is label left, keys right, no icons needed to read it. So: "Mute" and "Solo" in words, "Done" in words instead of a lone ×, "Previous 4 bars" instead of a chevron.
- **A dialog is a frame of rows on one ground**: groups split by space and a hairline, no boxes inside (`shell/07`, `composer/14`). No card inside a card here either.

What I didn't take: the reference's dim scrim stays (ours is `--scrim`); its 28 px menu rows (practice keeps 48 px targets, 26 §8).

## 2. The two dialogs

Shared frame (`tool-dialog.tsx`): Base UI `Dialog`, modal, no animation. From 641 px it is `min(72rem, 100vw − 3rem)` wide and `min(46rem, 100dvh − 3rem)` tall; on a phone it is the whole screen. Head: the title, one line saying what is set now, and the one switch that turns the tool on (Loop only). Body: columns that share the width (no narrow column in a wide frame). Foot: **Play/Pause** (the one filled button, with its word), the position in words ("Bar 26 of 92"), and **Done** (outline) on the right. No ×: Done says it in a word, and Esc closes as ever. The popup carries `data-practice-keys`, so Space, the arrows, `,` `.`, L, the number keys and the pedal act while it is open.

### Loop (`loop-dialog.tsx`), order of reading
Head: "Loop", "Bars 25–28 · 4 bars · Best clean pass 70 %" (no loop: "No loop yet"), the switch **Repeat bars 25–28** (`L`).
1. **Bars** (the widest column):
   - hint: "Tap the first bar, then the last." While choosing: "From bar 17: tap the last bar." (live).
   - **the bar map**: every bar of the song as a cell, its number and its chords as the chord sheet draws them; the loop's bars inked, the bar playing marked by a line, the chosen first bar edged while waiting for the last. Tapping two cells sets the loop, exactly as tapping the music does (`tapBar`).
   - **From bar** and **To bar** steppers.
   - **Length**: 1 bar · 2 bars · 4 bars · 8 bars (keys `1 2 4 8`); with no loop the label reads "Loop from the bar playing".
   - **Move the loop**: "Previous 4 bars" · "Next 4 bars" (`⇧←` / `⇧→`), the number being the loop's length.
   - **Clear loop** (quiet).
2. **Each repeat**: "Pause between repeats" (None · 1 beat · 1 bar); the switch "Ask how each pass went" with its line.
3. **Saved loops**: the rows, the current one edged, ⋯ for Rename and Delete; "Save this loop" with its name field in place.
4. **Speed ladder** (behind `v1.speed_trainer`, its own column): the switch with a one-line purpose; when on, the rungs, the sentence, then every setting in place: Start, Goal, Step, Clean passes per step, Step down after (misses), "Count in before each pass", "At the goal: Keep looping · Stop".

### Mix (`mix-dialog.tsx`)
Head: "Mix", "Your part loud" (or "Your mix" when the stems match no preset; before the stems exist, "The mix opens once your part is isolated"). The transport's Mix then says "Mix" alone.
1. **Start from** (left column): the presets as choice rows, name over its purpose line, check on the current one (Your part loud · Minus-one · Original · Rhythm only). With none matching, none is checked and the head says "Your mix": a separate "Your own mix" line was dropped after the owner's review, so the dialog fits 1280 × 800 without scrolling.
2. **Stems** (the wide column): one line a stem: name, the long fader with a 0 dB tick, its readout right after it ("−6 dB", "Muted", "Not heard"), then **Mute** and **Solo** in words. Under them **Reset mix** (outline) and "Use as default for guitar" (quiet).
3. **Helpers** (left, under the presets), one row each: **Click volume** "Compared with the song" with its − 0 dB + stepper beside it (−30…+6 dB), and **Hear the chords** with its line.

### What changed in the controls, and why
| Change | Why |
|---|---|
| Fine-tune edges (sixteenth nudges) leave the Loop tool | It was behind a disclosure; the song map's loop handles already nudge each edge with ← →, where the edge is seen |
| Half as long / Twice as long dropped | The lengths 1·2·4·8 and the To bar stepper do the same in one press |
| Count-in leaves the Loop tool | It was in two places. The transport's Count-in now steps Off → 1 bar → 2 bars as `I` does, and saves to the clip as the Loop tool did |
| Progress leaves the Loop tool, joins ⋯ ("Progress") and stays in ⌘K | Opening it from the Loop dialog would be a dialog opened from a dialog; the head already says the best clean pass |
| Ladder chips and their popovers become steppers in place, "More" dissolved | A popover from a dialog, and a "More" that hid three settings; the column has room for all of them |
| Click level popover becomes an inline stepper; Click on/off stays on the transport only | Same reason; one place for the switch |
| Stem readout is plain text, not a stepper popover; M/S become Mute/Solo | The fader's track takes a tap and its thumb the arrows (WCAG 2.5.7 holds); a word reads first time |
| Mix presets are rows with a purpose line, not pills with one gloss under them | Each option explained where it is chosen (§1), and every option has an edge at rest |
| Master volume leaves Mix for the transport | Owner's call; it is changed while playing |
| The tool tabs (Loop · Mix) are gone | Two buttons open two dialogs; tabs inside a dialog were on the list to avoid |
| The phone mini-mixer and the drawer frame are deleted | Dead since the drawers; the dialog is one component at every width |

Avoid-list items that remain, with the reason: the **bar map's cells show a number**: each is a bar drawn as the chord sheet draws it (number and chords) inside a labelled map, named by what it shows ("Bar 25: Am F, in the loop", the words a screen reader adds hidden from sight; WCAG 2.5.3), so the number is the music's own label, not a bare value. The ⋯ beside a saved loop is icon-only as it is on every row in the app (26 §12.2 ListRow), named "More for Verse riff".

## 3. The transport
Left: **Loop**, **Mix**, **Count-in**, **Click** (and piano's Wait for me). Centre: Restart · Previous bar · **Play** · Next bar. Right: **Speed** (− 75 % +) and **Volume**. Each tool says its name over its value: "Loop / Bars 25–28" ("Off" with none), "Mix / Your part loud", "Count-in / 1 bar", "Click / Off", "Volume / 80 %". Volume opens a popover with its fader, its readout after it, and Mute in words.

| Width | Arrangement |
|---|---|
| ≥ 1280 | One row, Play on the screen's centre line: tools left, speed and volume right. The pedal line follows the tools from 1536. |
| 641–1279 | Two rows, centred, at most 1024 wide: tools left and speed with volume right; then the position with Play centred. Glyphs from 1024, words alone under it. |
| ≤ 640 (375 checked) | Two rows: the five value controls as equal cells, words only (Loop / 25–28, Mix / Part loud, Count-in / 1 bar, Click / Off, Volume / 80 %); then Restart · Previous · Play · Next and the speed readout, whose popover holds − and + (the row cannot take three more 44 px targets at 320 px). 44 px targets on the first row; Play 64. |
After a looped pass the pass question takes the tools' place; on the Fix page "Listen to" does (a phone puts it at the end of the Fix sheet, as before).

## 4. The two concerns of the old §1.1, solved inside the dialogs
1. **"A modal dialog takes the taps, which breaks setting a loop by tapping bars."** The bars come into the dialog: the bar map is the music's bars as a grid, and two taps set the loop there, with the same rules as the music (the first tap moves the playhead while paused, Esc cancels a half-chosen loop before it closes anything). The steppers, lengths and Move do the rest without the music.
2. **"It hides the mix while you listen."** Listening comes into the dialog: Play/Pause sits in its foot with the position, and Space, the pedal and every practice key keep acting inside it, so the learner plays, changes a fader, hears it, and never closes the dialog to do so. The music keeps playing when a dialog opens or closes.

## 5. Changed outside Loop and Mix
- `Dialog` (all dialogs): no open/close animation (26 §10, from the reference).
- `Slider` (every fader): the knob is centred on its value, so a muted volume shows no fill stub (owner's review); the stem rows' 0 dB tick follows.
- Each practice overlay has its own Suspense boundary, so a lazy one loading (Hear the chords) never hides an open dialog.
- `StemRow`: words Mute/Solo where the row is wide, the readout plain text.
- `MixPresetGroup`: the segmented form is gone; rows only.
- The ⋯ menu gains Progress (27 §3.7.1 said "exactly three rows": now four).
- Count-in on the transport cycles its three values, like its key.
- Spec 26 §7's stale panel sizes and §12.2's Tool drawer row are replaced.
