# The Fix page, one question at a time — design note (2026-12-22)

Written before the code. The owner asked for Fix as a page of its own that a learner who can't read notation can use the first time they open it. Specs 12 §4 and §8, 27 §3.7.4, §3.7.6 and §3.8, and 26 §12.2 carry the result; where this note and a spec differ, the spec is right.

## 1. What is wrong today
Seen in the old stories at 375, 768 and 1440 px, Light and Dark.

- **It is an inspector, not a question.** "Spot 2 of 3 · bar 7–8", a line on why it matters, then cards titled "Bar 7 · chord" and "Bar 7 · notes". Nothing says what the learner is asked.
- **Five ways to hear it, in three places**: Play, Hear bar, Hear the tab, a headphones button per chord, and "Listen to" with four sources.
- **The answer is hard to find.** On a chord, "It's right" comes after the alternatives, a text field and Split. Beside it stand Report wrong and Delete. The only filled control is Play.
- **Accepting goes nowhere.** The learner stays on the spot just settled and has to press Next.
- **On a phone the music is a 140 px strip**, and the answer is under the fold of a sheet over a full transport.
- **There is no end.** With nothing unsure the panel shows beat tools and "No edits yet"; after the last spot, the same.

## 2. What I learned from the reference (`design_reference/claude`)
Reasoning, not looks: no font, colour, logo or wording came across.

- **The first screen is one thing to do.** Everything else is a small label that states its current value and opens on demand. So: one question, one Hear it, one row of answers, one main button; speed and sound are one label.
- **The main action appears when it can be done.** So the fill is on Hear it until the spot has been heard, then on the decision.
- **An option is a name, one line of purpose and a check.** So each answer says what it is and where it came from ("Written now", "About 1 in 3").
- **Finished work folds away.** So the last decision is one line with Undo, and the list of spots, the edits and the beat tools open from words.
- **An empty state is a picture, a sentence and one action.** So are the end of the queue and a song with nothing to fix.
- **Chrome doesn't move; arriving content rises a little.** The question changes with a short rise; dialogs appear at once.

## 3. The page
The same order at every width: **see → hear → decide → next**.

| Region | What it holds |
|---|---|
| Top bar | ‹ Back to practice · "Fix the guitar" and the song · Undo, Redo · "Your edits", "Beat is off?" (in ⋯ under 1024 px) |
| Music | The tab, edge to edge, taking all the room left. The spot's bars are washed and brought to the middle. A tap on a note or a bar asks about that instead |
| Progress | The hairline over the question fills with the share of spots checked. "3 spots left" opens the list; the last decision and its Undo stand at the other end |
| Question | "Is this chord right?" and one sentence: what we wrote, where, and how often a guess like it is wrong |
| Hear | **Hear it** (64 px) loops the spot. Recording · Both · Answer says what plays. "Speed and sound" opens the rest |
| Answers | One tile each; choosing one plays it. Chords: what is written, up to three other guesses, each with its shape on guitar, and "Another chord". Notes: what is written, one fret lower, one fret higher (an octave first when the octave is the doubt), "No note here", and "Another place or length" |
| Foot | ‹ Previous · Skip · the main button, which says what it will do: "Keep G", "Change to Em", "Take it out" |

- **1024 px and up:** the question and Hear on the left, the answers on the right, the foot under both. About 300 px of panel, so 500 px of music at 1440 × 900.
- **641–1023 px:** one centred column; the answers in one row.
- **Phone, upright:** one column; answers two by two without shapes; the main button takes the foot's width. At least 170 px of music.
- **Phone, on its side:** the music on the left half, the question on the right.

## 4. The main path, step by step
1. The learner presses "Fix 3 unsure" on Practice. The page opens on the costliest spot, its bar in the middle of the music, nothing playing.
2. **Hear it.** The spot loops: the recording with our answer played softly over it. The fill moves to "Keep G".
3. It sounds right: **Keep G**. Or it doesn't: tap **Em**, hear Em over the same loop, and press **Change to Em**.
4. The page goes to the next spot by itself and keeps playing. "✓ Changed G to Em in bar 7 · Undo" stays in its place.
5. After the last one: "That's every spot checked", what was kept and changed, and **Back to practice**, which is as it was left.

Two presses for a spot, one once it is playing. By key: Space, `1`–`4`, `Y`. By pedal: left hears it again, right is the filled button.

## 5. Decisions and why
- **Auto-advance.** Undo is one press and always in the same place, so going on is safe, and it halves the presses.
- **Skip leaves the spot unsure.** It comes back at the end ("Go through the 2 you skipped"), and after that on the next visit.
- **What plays starts from the question:** a note against the part alone, where it can be told apart; a chord against the whole song, where the harmony is. "Only the guitar" changes it and then holds.
- **"Also change the 3 other G chords"** is asked before the change, with it, not after it.
- **Dropped:** Report wrong (it changed nothing the learner could see; Skip leaves a spot unsure), the one-off Hear bar and Hear the tab (Hear it is both), the line on why a spot matters, and on this page the song map, bar steps and Practice's banners. Old reports still load.
- **Moved out of the way, not dropped:** typing a chord, a chord on a later beat, string, fret, length, other fingerings, the beat's fixes, edit history, Show original, Revert all.
