---
title: Music display UI (notation, tab, chords, piano roll, fretboard, drums)
---

# Music display UI

Controlled research on tab vs notation vs piano roll is sparse; most guidance is design reasoning built on one piano study, cognitive-load theory and library capabilities.

## TL;DR
- Default displays: guitar and bass -> scrolling tab with rhythm; piano/keys -> falling-notes roll aligned to a keyboard strip, upgrade path to staff notation; drums -> drum-staff grid; vocals -> pitch contour; any instrument -> a chord strip. One primary representation at a time; others on demand.
- The only direct evidence: novices learning piano did better with a piano roll aligned to the keys than with falling notes on a separate screen or sheet music, over 15 minutes and one week (Rogers et al., P.I.A.N.O., ITS 2014: n=56 and n=18, students, right hand only). Keep the keyboard strip adjacent to the notes; the "separate screen" penalty is unavoidable on phones.
- No controlled study of guitar tab vs standard notation exists. Claim tab as the dominant practice convention and cheaper for beginners (inference), not as research-backed.
- Transcription is imperfect, so the UI exposes confidence, allows edits and offers "report wrong note".
- Colour-coding referents reduces load (Kalyuga et al. 1999): use consistent string, finger or voice colours across views, and never colour alone (WCAG 1.4.1).

## Display types

| Display | Best for | Strengths | Risks |
|---|---|---|---|
| Staff notation | Piano, voice, anyone aiming at reading skill | Compact rhythm and pitch relations; universal | High reading burden for novices |
| Guitar/bass tab | Guitar, bass | Direct string/fret mapping; dominant convention | Rhythm often missing or ambiguous; hides harmony |
| Tab + rhythm notation | Guitar, bass, drums | Adds durations | Heavier display |
| Chord chart / lead sheet | Strummers, singers, keys comping | Few symbols; matches how people play from video | No melody or voicing; sensitive to chord-recognition errors |
| Chord / fretboard diagram | Guitar, ukulele | Immediate shape mapping | Static; mirror for left-handed players |
| Piano roll / falling notes | Piano/keys, drums, bass | No sight-reading; visual time axis | Easy to chase notes without understanding; weak dynamics |
| Drum staff / grid | Drums | Fixed positions per limb/instrument | Needs the kit mapping learned |
| Pitch contour / karaoke bar | Vocals | Immediate pitch feedback | Mic accuracy; octave errors |

## Synchronised highlighting and scrolling
- Two modes, user's choice: page-flip by bar group (default for notation and chord charts; highlight the current bar, flip when the cursor reaches the last bar, keep the next 1-2 bars visible) and continuous scroll with a fixed now-line (default for tab and roll). In a digital-music-stand study (Bell et al. 2005) scrolling worked less well than page replacement for reading sheet music.
- Beat-accurate cursor with click-to-seek (alphaTab feature); tapping a bar starts playback there.
- Show at least one bar ahead of the now-line (at 100 BPM in 4/4 that is about 2.4 s).
- Page-flip is the reduced-motion default; continuous scrolling needs a pause control. The display never owns the clock (`practice-tool-patterns.md`, Pattern 7).

## Handling low-confidence transcription in the UI
- Per-note and per-chord confidence maps to opacity or outline style (solid = confident, dashed = uncertain), never colour alone; legend and a toggle to hide shading.
- Tap a note or chord to edit (fret/string, pitch, duration, chord quality), with "play this bar from the original" so the learner can decide by ear.
- "Report wrong note" stores song id, bar, beat, stem and model version.
- Where two candidates are close (voicing A vs B; F vs F/A), show the top one and offer "other likely options".
- If overall confidence is low, default to chord strip + audio and hide note-level tab with a banner: never show precise-looking tab that may mislead.
- Provenance label "Auto-transcribed - may contain errors" with a version stamp, not hidden in settings.

## Rendering libraries and formats
- **alphaTab** (MPL-2.0 file-level copyleft; bundled fonts SIL OFL, SoundFont Apache-2.0) is the only one of five libraries checked that natively reads Guitar Pro files, renders tab, drums and notation, has a cursor, loop and range selection, and synthesised playback. VexFlow (MIT) and OSMD (BSD-3-Clause) are lower level; Verovio is LGPL; abcjs is MIT and not a Guitar Pro reader; MuseScore is a GPL desktop app, not embeddable.
- Formats: MusicXML 4.0 (open exchange; tutorials cover chord symbols, tablature, percussion); MIDI (loses engraving and string/fret, good as ML intermediate); Guitar Pro .gp3-.gp (proprietary, read by alphaTab); **alphaTex**, alphaTab's text format (`\title`, `\tempo`, `|` bars, `:8` durations, `fret.string` notes, effects in braces), is a human-readable, diffable generation target that supports the learner-edit flow. Internal model: MIDI-like note events with string, fret, finger, confidence, stem id and model version, exported to alphaTex/MusicXML.

## Drum notation conventions
- MusicXML encodes drums with `<unpitched>` notes placed by display-step/octave, instrument ids per note, notehead shapes (x, diamond) so instruments can share a line, and GM channel 10 with `<midi-unpitched>` for playback.
- Common practice (general convention, not verified against a reference): bass drum bottom space, stems down; snare third space; hi-hat x-noteheads above the top line; ride/crash x or diamond heads on or above the top line; toms between. Confirm against Gould, *Behind Bars* before shipping.
- For learners: a limb/instrument legend, a kit diagram with the pad highlighted, optional sticking marks (R/L). Falling-notes drum lanes with named lanes are the beginner alternative.

## Left-handed mirroring
Fretboard and chord diagrams mirror (nut on the right); tab text does not change (it names string and fret). Keyboards are not mirrored. A design convention, to validate with left-handed players.

## Moving guitar and bass notes (step 18b)
No controlled comparison of highway orientation or string order exists; this is product convention and player opinion.
- Horizontal lanes in tab order are the established 2D form: Yousician runs notes right to left onto a now line at the left, high string on top as in tab, fret number on each note, length as duration. No 2D product drops guitar notes vertically onto a fretboard; that is piano's layout.
- Rocksmith's 3D highway confuses tab readers (its default string order is the mirror of tab) and perspective spacing hides timing; Ubisoft ships a 2D tab view as an accessibility option. Rocksmith tells strings apart by colour; Splitune uses position and string names instead (`specs/26-design-system.md` §4.4).
- Showing where the hand will be helps: Soundslice's fretboard greys the current bar's positions and highlights sounding ones; Guitar Pro 8 can show the next beat; lights on the neck reduced early errors in a small study (Keebler et al. 2014, n=6 for retention).
- Chasing notes is not learning the song: players credit looping and slowing down for memory, so keep loops, speed and the tab one tap from the moving view.
- Size matters on phones: a review found Yousician's notes hard to make out on an iPhone and markedly better on an iPad (weak evidence).

## Implications
- alphaTab is the rendering engine for guitar/bass/drums; piano uses a custom canvas roll with a keyboard strip.
- A view model independent of the renderer lets one transcription show as tab, notation, chord strip or roll.
- Confidence is first-class data from the ML layer to the pixel.
- Displays are a user setting, not a fixed product decision.

## Open questions
- Does the P.I.A.N.O. advantage hold for a phone next to a real keyboard over several weeks?
- Page-flip vs scrolling for moving tab at different tempos (Bell et al. studied sheet music).
- A reliable drum-notation reference to confirm limb/instrument placement.
