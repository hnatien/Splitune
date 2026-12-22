# The Fix page, one question at a time — design note (2026-12-22)

Why Fix is a page of its own that a learner who can't read notation can use the first time they open it (owner's request). What it does is in specs 12 §4 and §8, 27 §3.7.4, §3.7.6 and §3.8, and 26 §12.2; this note keeps the reasons.

## 1. What the page has to avoid
An inspector instead of a question; several ways to hear a spot in several places; the answer hard to find (or below the fold on a phone); accepting that leads nowhere; no end when nothing is unsure.

## 2. What I learned from the reference (`design_reference/claude`, local only)
Reasoning, not looks: no font, colour, logo or wording came across.

- **The first screen is one thing to do.** Everything else is a small label that states its current value and opens on demand. So: one question, one Hear it, one row of answers, one main button; speed and sound are one label.
- **The main action appears when it can be done.** So the fill is on Hear it until the spot has been heard, then on the decision.
- **An option is a name, one line of purpose and a check.** So each answer says what it is and where it came from ("Written now", "About 1 in 3").
- **Finished work folds away.** So the last decision is one line with Undo, and the list of spots, the edits and the beat tools open from words.
- **An empty state is a picture, a sentence and one action.** So are the end of the queue and a song with nothing to fix.
- **Chrome doesn't move; arriving content rises a little.** The question changes with a short rise; dialogs appear at once.

## 3. The page
The same order at every width: **see → hear → decide → next**. Regions and widths: 27 §3.8.

## 4. The main path, step by step
Hear it, then Keep or a different answer and Change; the page goes to the next spot by itself and keeps playing. Two presses for a spot, one once it is playing. By key: Space, `1`–`4`, `Y`. By pedal: left hears it again, right is the filled button.

## 5. Decisions and why
- **Auto-advance.** Undo is one press and always in the same place, so going on is safe, and it halves the presses.
- **Skip leaves the spot unsure.** It comes back at the end ("Go through the 2 you skipped"), and after that on the next visit.
- **What plays starts from the question:** a note against the part alone, where it can be told apart; a chord against the whole song, where the harmony is. "Only the guitar" changes it and then holds.
- **"Also change the 3 other G chords"** is asked before the change, with it, not after it.
- **Left out on purpose:** Report wrong (it changed nothing the learner could see; Skip leaves a spot unsure; old reports still load), separate Hear bar and Hear the tab buttons (Hear it is both), a line on why a spot matters, and the song map, bar steps and Practice's banners.
- **Behind a word, not on the first screen:** typing a chord, a chord on a later beat, string, fret, length, other fingerings, the beat's fixes, edit history, Show original, Revert all.
