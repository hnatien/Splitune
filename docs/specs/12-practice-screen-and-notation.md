---
title: Practice screen and notation rendering
---

# Practice screen and notation rendering

This doc owns the **behaviour** of practice: sync, notation, loops, the speed ladder, passes, mixer, keys, pedals and corrections. Regions, order on screen, states and copy are in `27` §3.7–3.8, tokens in `26`, audio internals in `11`, algorithms in `07`, parts and the waiting screen in `29` §6.

Code: `apps/web/app/features/practice` (`model/` holds the pure parts) and `packages/notation`.

## TL;DR
- **One master clock (audio time) drives everything.** alphaTab only *follows* the time we push into it (§3).
- **One view model:** effective artefacts (`applyCorrections`) → `music-core` tab/level → alphaTex → alphaTab. The song map, chord sheet, rolls and grids read the same one.
- **Confidence is shown by outline + "?" + words, never colour alone, never below 4.5:1** (`26` §5).
- **A loop takes at most two actions,** median under 3 s. Every key or pedal action on Practice is confirmed within 100 ms.

## 1. Layouts
Regions and sizes: `27` §3.7.1–3.7.4.
- The layout is chosen by feature queries (`usePracticeLayout`: pointer, size, orientation), never the user agent.
- Under 1280 px the transport takes two rows: one row would have to drop the helpers' words.
- Practice holds a Screen Wake Lock for the session, requested again on every `visibilitychange` (`11` §5).
- **Loading:** the route reads the song first. While the song's only analysis is queued or running it renders the waiting screen without the practice provider: no audio engine, session, wake lock or artefact request. The Fix page sends such a song to the practice route.
- **While a newer analysis runs,** the screen practises on `SongDetail.finished_analysis` (the newest finished one), follows the newer run's events and switches audio only when playback stops.

### 1.1 Why Loop and Mix are large dialogs (owner's decision)
One large surface holds every control of a tool in view without tabs, folds or a second layer, and takes no height from the music while it is shut. Only one is open at a time. Two things a modal dialog would take away are kept:
- **A loop is set by tapping bars,** and a modal takes the taps the music would get. So the Loop dialog has its own **bar map**, which follows the music's tap rules (§5).
- **A mix is set by ear** while the song plays. So each dialog's foot plays and pauses the song, the practice keys and the pedal act while it is open (`data-practice-keys`), and opening or closing it changes nothing in the playback.

Rules:
- Each dialog's body is fetched once the page is idle, so a press opens it whole.
- `Esc` lets go of a first bar tapped in the bar map, then closes.
- **Not in the tools:** Volume and Count-in are on the transport, because they change while playing. Progress is a dialog of its own, because it is read between sessions. Display is a popover, because it is set seldom and judged against the music. Nothing docks beside the music.

### 1.2 What a practice control never does
The owner's list:
- a bare number or bare text as a button ("2 bars", not "2");
- a clipped label;
- a touch target that dwarfs its control;
- a readout away from its control (a stem's dB follows its fader);
- a dialog opened from a dialog;
- more than one confirmation in a flow (Revert all is the Fix page's one);
- a choice drawn with no edge at rest, which reads as a line of words;
- a name that differs from the words shown (WCAG 2.5.3);
- a wide dialog whose content is a narrow column with dead margins;
- a scrollbar in a tool at 1280 × 800, down or sideways (a long song's bar map scrolls inside itself);
- a fill on a fader at its minimum: muted shows no ink.

## 2. Modules
- `PracticeProvider` (`practice-context.tsx`) holds the XState actor (§6); screen state that isn't the player's is in `practice-store.ts`.
- The Fix page is its own route around the same provider (§4). The practice route imports nothing of it.
- With a downloaded local video (URL import) a floating `VideoPane` plays muted, slaved to the master clock (`13` §6a).

## 3. Notation rendering with alphaTab
**Sync**
- alphaTab's synth is disabled: `PlayerMode.EnabledExternalMedia`, and `output.updatePosition(ms)` runs per frame.
- The `IExternalMediaHandler`'s `play/pause/seekTo` are **no-ops**. alphaTab calls them on every score reload, which paused playback; the engine is the only transport.
- Tick ↔ time uses one sync point per downbeat of the beat grid, so the cursor follows rubato.
- Every view (tab, rolls, grid, chord sheet) reads `audio.position()` once per frame. The engine's clock extrapolates (`11` §3); a view adds no extrapolation of its own, or the cursor overshoots and snaps back (alphaTab #318).
- The playhead, current-bar wash and sounding-note fill are our own layers on the compositor, positioned from `boundsLookup` (`core.includeNoteBounds = true`), so they never wait for a re-render.
- Layer order: bar wash, loop shading (z-0), alphaTab (z-10), confidence marks (z-20), bar and note buttons (z-30).

**Drawing**
- The music is computed in the Worker (`model/music.worker.ts`), once the summary is there and lists the part's notes as available. When a choice can't be written out, the notation stays, the controls go back to it and a toast says so.
- Re-render only changed bars where the API allows; otherwise debounce a full re-render ≤ 150 ms after an edit.
- Make a new alphaTab API when the layout mode or the bars per system change: an old one leaves the pane blank and the playhead frozen. Scroll to a bar only once the bar buttons are over the newly drawn score (`onBarsPlaced`).
- Printed bar numbers follow the song's own count. Rhythm stems always stand under the tab.
- alphaTab's SVG is never styled with CSS: ink goes through `NoteStyle`, and outlines, "?", underlines and fills are in our overlay. Score colours are read from the tokens and applied again when the appearance or contrast changes.
- "Show uncertainty" off keeps the confidence ink and drops the outlines and glyphs.
- alphaTab (MPL-2.0) stays unmodified and always draws "rendered by alphaTab" under the score. Bravura is self-hosted.
- The playhead (Display) is a line (3 px), a small block on the beat, or the current bar shaded.
- Chord shapes and the fretboard mirror when `users.handedness = 'left'`; tab text does not.

**Following the music** (Display → "Notation follows the music")
- **Page by page** (default): a system turns as the playhead enters the next one; the current bar is always visible, with at least one bar of look-ahead. **Scrolling:** a fixed now-line, only when necessary. **Off.**
- Pausing stops any scrolling (WCAG 2.2.2). Reduced motion allows Page only and steps the playhead by beat.
- Page turns are decided once per bar from cached geometry and applied in a task after the frame (`scrollAfterFrame`), so playback never forces a layout.
- On the Fix page the page places the bar it asks about; the view then moves only to a playing bar that is out of sight.
- Stand view (open, s43) must turn pages on the downbeat from the audio clock, never mid-system, and a pedal turn wins over the automatic one.

**Instruments** (views and levels: `27` §3.7.5)
- **Guitar and bass Notes** use the tab's quantized positions, so lanes, neck and tab cursor agree. Inside a loop, lanes and the vocal roll draw past the loop's end into its next pass, and the neck moves to the loop start's window in the loop's last half second. A clock jump over 0.25 s between frames is a seek, and the neck re-frames at once.
- **Drums** open on the Grid once the hits pass the quality gate; below it, on the chord sheet with "Show notes anyway". Kit-piece guesses (`approximate`) and medium or low hits are hollow and dashed; low ones add "?". Drum hits have no editor ops.
- **Vocals** keep the sung timing, unquantized (`buildMelody`).
  - With `f0`, the measured voice is drawn behind the notes: solid where voicing ≥ `voicing_on`, dashed above `voicing_off`, nothing where there is no voice. A jump over three semitones starts a new stroke.
  - **Simplified** joins an ornament shorter than a quarter beat to a neighbour and merges touching same-pitch notes; kept notes keep their ids. **Chords only** keeps the chords, phrases and voice. The level control shows only while the melody is on screen.
  - The part opens on the Melody unless its mean note confidence is under 0.55; then on the chords with "Show notes anyway".

**What shows** (`model/screen.ts` `resolveScreen`, table-tested)
- The capo is guitar's only; the tuning and fingering are the tab's only.
- The chord strip renders only when it has something in it: chords, vocal phrases, or piano's options (not on phones). The tab's chords don't count: they are printed over its staff.
- Chords-only holds the notation back only while there are chords to show instead.
- **Saved view** (`13` §5): `player_state.view` is `chords_only` once the learner chooses Chords, `tab` once they choose a notation or "Show tab anyway", and unset until they choose. Notes and Staff are session-only.

## 4. Chords, the Fix page and corrections (M8, M10)
Chord names follow the song's key spelling.

**The Fix page** (`/songs/$id/edit`; a page of its own by the owner's decision; layout and copy: `27` §3.8) asks **one question at a time**: see the spot, hear it, decide, and the next one comes.
- It is for a learner who can't read notation, so the question, the answers and the main button are in words, and the tab is where the spot is shown.
- It runs Practice's provider with `fix` set: no practice session, nothing written to the song's saved state, no loop or seek restored.
- **Ways in:** ⋯ → Fix; **Fix n unsure** in the unsure chip's popover (a phone has no chip); `E` (`?bar=`); `J` / `K` (`?step=next|previous`); a tap on a "?", a note or a chord (`?bar=&note=` / `&chord=`, `&end=` for a span); `practice?tab=fix` redirects here. It opens on the part Practice had.
- **Way back:** before leaving, Practice writes how it was left to `sessionStorage` (`model/fix-return.ts`). Going back marks that note and returns through history. Practice restores it once, only when marked, then clears it, so a Fix page closed some other way never changes a later visit.

**The session** (`fix-session.ts`)
- **Deciding goes on by itself** to the next open spot, still playing if it was. Undo is one press and always in the same place, so moving on is safe.
- **A decision is one step of the edit history** (`Edit.group`). Which spots are done is read from that history, so Undo, Revert and a refused edit all put a spot back without a second record. Progress is done ÷ (done + open).
- **Skip** leaves a spot unsure. Skipped spots are offered once more at the end and are still marked on the next visit.
- A tap in the music on a bar that holds a spot asks about that spot; a second tap, or a bar without one, asks what is wrong there.

**Queue** (`model/fix-queue.ts`): one spot per unsure chord, per unsure note outside a shaky bar, and per shaky (mostly-unsure) bar.
- Most costly class first: `pitch` (unsure note, shaky bar), `octave` (an unsure note the tab moved by octaves; notes carry no alternative pitch, so this comes from the tab's placement), `chord-root` (the second guess has another root), `chord-quality`.
- Within a class: likelier wrong first (1 − calibrated confidence; a shaky bar the mean over its unsure notes), then song order.

**Frequencies** (`model/frequency.ts`): a probability is said as the nearest of 1 in 2 / 3 / 4 / 5 / 10 / 20 (boundaries are geometric means). A band's line speaks from the mean confidence of the song's own unsure marks. Chords never get a number: chord scores are not calibrated.

**Answers** (`model/answers.ts`); the first is always what is written:
- **Chord:** up to three other guesses, without saying how likely each is, and **Another chord**, typed (Harte-validated) and optionally only from a later beat (a split). "Also change the n other G chords in this song" covers chords with the same label and bass. It is offered **with** the change, not after it: one `set_chord` each, one Undo.
- **Note:** one fret lower, one fret higher (an octave first when the octave is the doubt), **No note here**, and **Something else**: the same note elsewhere on the neck (`alt_fingerings`), string, fret and length.
- **A mostly-unsure bar:** keep all n, or check one by one.

**Hearing it** (`fix-player.ts`, `model/fix-listen.ts`)
- **Hear it** repeats the spot's bars as the machine's loop, but saves no clip, counts no pass and has no ladder, rest, count-in or pass question. Practice's own loop, speed and mix come back from the return note.
- The recording, the chosen answer on the synth, or both can sound; choosing another answer changes the synth in the same loop.
- A note is first played against the part alone, where it can be told apart; a chord against the whole song, where the harmony is. Once the learner changes this, their choice holds.
- **Audition synth** (`model/synth-schedule.ts`), on the engine's own `AudioContext`: every 30 ms it schedules the next 150 ms from the heard position, rate and loop, at `currentTime + (t − position) / rate`. A loop wrap moves its horizon back by the loop's length; a seek or pause resets it.
- A chord strikes on every beat it covers, as its guitar shape above the capo, else as tones over the bass.

**Corrections**
- Every edit is a `CorrectionOp` with `client_op_id`, applied optimistically and persisted on its own via `POST /artefacts/{id}/corrections`. Offline edits queue and the page says "Saved on this device".
- An edit the server refuses is taken back, and the page says so in an alert.
- Undo of an op still in the outbox drops it. Undo and Revert of a sent one append the inverse. Reverted edits stay listed, so Undo brings them back.
- **Keeping what is written** is `mark_correct` (a mostly-unsure bar: on each unsure note, one Undo). For a chord music-core sets confidence 1, so its "?" leaves the tab too; a note's mark is taken off in the view model (`model/confirmed.ts`).
- **Taking a decision back** on something unsure ends with a `report_wrong` carrying the comment `undo:mark_correct` (`TAKEN_BACK` in music-core): the value and its transcribed confidence come back, so the spot returns to the queue.
- **Show original** computes the music without any correction.
- A beat fix (half as many beats, twice as many, or bars one beat later) re-runs quantization in the browser.
- Edited marks are underlined, never only coloured.
- The copy never implies the model learns from the learner's fixes.

**Deliberately not on the page**
- "Report wrong": it changes nothing the learner can see or hear, and Skip leaves a spot unsure. Stored reports still load and are listed.
- A line on why a spot matters.
- A list of every note in the bar: the music is the picker.
- The song map, bar steps, Practice's banners and save toasts: the page goes to each spot itself, and the last decision stands beside its Undo.

**Global fallback:** `recommended_view = chords_only` opens on chords with a banner and "Show tab anyway". With no chords to fall back on, the notation opens under a plain notice.

## 5. Loops and practice loop (M6, M7)
**Making a loop** (≤ 2 actions; snapping is pickup-aware, `07` §1)
- Tap bar A then bar B on any notation view, the chord sheet, the rolls or the bar map. The same bar twice is one bar. A loop always covers whole bars.
- `1` `2` `4` `8` loop that many bars from the bar playing. With the playhead inside a loop they keep its first bar and change its length.
- `L` loops the current bar when no loop exists (vocals: the sung phrase).
- Dragging the song map's handles is only ever a second way; a focused handle moves with ← →. ⌘K takes "loop 17-20".
- Section chips on the song map are open (s41b, `21` V3).

**Between passes**
- A pause of none, 1 beat or 1 bar, kept on the clip with the count-in (Off, 1 or 2 bars; the model allows 4).
- With a ladder, its own "Count-in before each pass" decides the count-in between passes; without one, the transport's Count-in does.

**Passes**
- After **every** looped pass on Practice the transport asks "Pass {n} at {speed} — how was it?": Felt clean or Not yet. An unanswered question gives way to the next pass's.
- "Ask how each pass went" (off by default) only makes the loop wait for the answer before the next pass.
- Every answer is a data point (clip, speed, outcome, time) for Progress and updates `best_clean_tempo_pct`.

**Speed ladder** (`21` V1; `model/ladder.ts`)
- It is off for a new loop until the learner switches it on, or turns on "On for new loops" in Settings → Display & practice. Turning it on never speeds the learner up: a speed below the start becomes the start.
- **Defaults:** start at the best clean tempo, else 70 %; goal 100 %; step 5 %; **3** clean passes per step (the default is a setting); back down after 2 "Not yet" in a row (0 = off); count-in before each pass; keep looping at the goal. Every one can be changed in place.
- **Range:** start and goal take 50–110 %. The speed control and the speed keys stop at 50 and 100 %, so only a ladder reaches 110 %.
- **Rungs** are the start, each step above it and the goal (the last step is shorter when the step doesn't divide the range). The rung is the player's speed. A hand-set speed stands on the highest rung at or below it and resets the counts.
- **Up:** clean passes at a rung add up (a miss doesn't undo them) and the nth moves up. **Down:** the nth "Not yet" in a row moves down one rung, never below the start; a clean pass ends the run of misses.
- **At the goal** the count stays at n. "Stop" ends the loop at the seam, back at its start and paused.
- It is an adjustable default, never presented as science.
- The flag `v1.speed_trainer` is a kill switch: off, no ladder shows and clips load without theirs.

**Seam rule** (`21` V1): the tempo changes exactly at the loop seam and the count-in plays at the upcoming tempo. `player-machine.test.ts` asserts the order of the engine commands.
- A move decided while a pass plays waits as `pendingSpeed`. The loop becomes gapped for that one wrap (`setLoop(null)` + `setStopAt(loop.end)`), so the engine pauses sample-accurately at the loop end. The machine then sets the rate, seeks to the loop start and plays, asking for the count-in after the rate.
- With a rest, a loop that waits for the answer, or the ladder's count-in, the loop is gapped anyway.
- Rated during the count-in between passes: the count-in restarts at the new tempo. Rated while stopped: the rate is set at once.

**Saved clips**
- The active loop saves itself as an unnamed clip; "Save this loop" names it.
- The ladder's place and settings are written to the clip after every rating, move or change (debounced 300 ms).
- Choosing a clip loads its bars, rest, count-in, ladder and the speed it was left at. `?loop=` bars that are exactly a saved clip's open that clip.
- Rename is optimistic with an Undo toast, and rolled back with an error toast if refused. Delete hides the row at once and is sent when its Undo toast closes or the page hides.

**Progress** (`model/progress-metrics.ts` over `GET /v1/progress`, in local calendar days)
- The retention metric is **`nextSessionRetention`**, not minutes: the first clean pass ("cold") of the latest session that follows a session on an earlier day, beside that day's best.
- A session's minutes run from its start to its end, to its last pass when the end never arrived, or to now while it is open. A day with a pass counts at least one minute. "This week" is the last seven local days.
- "Worth a revisit" is up to three clips with a best clean tempo whose last attempt is ≥ 5 days ago.
- The warm-up (the song's first session of a day after an earlier day) loops the clip with the most "Not yet" on that earlier day.
- The weekly goal is off by default (1–7 days, 3 when turned on) and kept on this device. No reminders, no streaks.
- Passes the outbox hasn't sent show at once.

**Count-in and click** follow the beat grid; when it is off, the Fix page's "Beat is off?" corrects it. The transport shows one pip per beat beside the bar number only on one row (from 1280 px). The beat pulse is open (`21` V9).

## 6. Player state machine (XState v5)
```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Ready: buffers decoded + artefacts parsed
  Ready --> CountIn: play (count-in on)
  Ready --> Playing: play (count-in off)
  CountIn --> Playing: count-in done
  Playing --> Paused: pause / pedal
  Paused --> Playing: resume
  Playing --> LoopRest: loop end & rest>0
  LoopRest --> CountIn: rest done & count-in on (or ladder count-in each pass)
  LoopRest --> Playing: rest done
  Playing --> Assess: loop end & ask after each pass
  Assess --> CountIn: clean / not yet recorded (ladder may change speed here)
  Playing --> Ready: stop
```
- **The machine only sends commands;** scheduling audio is the engine's.
- **Context** (`PlayerContext`): speed, count-in, click, rest, waiting for the answer, the loop, passes and the ladder with its pending move. The mix, view, level, capo and follow mode are **not** in the machine, so a part switch leaves it untouched.
- `PASS_RATED` is sent for every Felt clean / Not yet. `SET_SPEED` by the learner resets the ladder's counts and drops a pending move.
- State persists with a debounced `PATCH /v1/songs/{id}` (`player_state`).

**Parts** (`29` §6)
- A switch keeps the position, play state, speed, loop and clip. It swaps the part's view, mix, tuning, fingering, level and capo from what was remembered (`PlayerState.parts`, else this visit's, else defaults). The level and capo are remembered for the visit only.
- Lanes keep their decoded audio and only change role. Other parts' notes are fetched ahead once the screen is open.
- When the saved part is absent, the first present part in mixer order opens.
- `part_switched { from, to, song_ready }` is sent on every switch.

**A switch is prepared before it is shown,** so the notation never drops to the chords in between and no part's tab stands under another part's name.
- The previous part stays on screen whole while the next one's music is computed in the Worker. A tab view showing a tab then draws the next part's tab first, and the screen moves when the score has drawn it; other views move as soon as the music is there.
- The wait is bounded: 600 ms for the music (`PART_WAIT_MS`), 1 s for the score (`PAPER_WAIT_MS`). Past it the part is shown and its notation arrives as a layer.
- A tab view takes a new part's tab only when its score is idle: alphaTab would read the previous score's answer into the new one.
- The Worker keeps its last four answers, so going back computes nothing.

## 7. Mixer (M4)
**Channels** (`model/mixer.ts` `mixChannels`): one row per non-empty isolated stem, "Your part" first, then guitar, vocals, bass, drums, piano, other.
- **Song-level analyses** (`29` §6) write no mix-minus: the stems are the whole song whatever the part. Audio is decoded once for every part, and a switch changes roles and gains only. On a song without the current part every stem is a plain channel at unity.
- **Older, part-level analyses:** the isolated stems count as the whole song only when one of them, beside your part, is an instrument other than drums or bass. Otherwise the channels are "Your part" and "Band" (the mix-minus), so nothing plays twice. With your part empty or missing there is no mixer.
- A level is −30…+6 dB. A stem whose separation is poor says "Rough".

**Presets** (`presetsFor`)
- **Your part loud:** your stem +6 dB, the others −6. **Minus-one:** your part muted (`mix_minus_*` when available). Neither is offered on a song without the part.
- **Original:** unity.
- **Rhythm only:** bass and drums at unity, the rest muted. Offered when both are channels of their own. It is not in the analytics enum `MixPresetName`, so it is not tracked.

**Loudness** (WHO H.870 safe listening)
- `engineMix`: a level above 0 dB lowers every stem by the same amount, so none plays above 0 dB and the balance stays. The engine's peak limiter (`11` §2) catches stems that sum over full scale and solo gains, so the engine's output never exceeds 0 dBFS.
- **Gap:** the vocal cue note (`P`, `PracticeAudio.cue`) goes straight to the output at up to a quarter of full scale, past the limiter, so it can add to a full mix. It should go through the engine's helpers input.

**Rules**
- "Use as default for {part}" stores the mix by instrument on this device. A song without a saved mix and Reset mix start from it, else from your part at 0 and the rest at −6 dB.
- **Hear the chords** plays every transcribed chord on each beat it covers into the engine's helpers input, so it shares the master volume and limiter. It lasts for the visit and never runs on the Fix page.
- **Master volume** (this device): unmuting returns to the level before the gesture that silenced it. After a press or a drag the fader lets go of the focus, so Space plays.
- Every fader has a click-to-set track and a stepper (no drag needed, WCAG 2.5.7).

## 8. Hands-busy input (M15)
`model/keymap.ts` says what a key means (`DEFAULT_KEYS`); `input-mapper.ts` acts on it on Practice, `fix-keys.ts` on the Fix page.

| Action | Default keys | Notes |
|---|---|---|
| Play / pause | Space, Enter | |
| Restart loop / back a bar | ← | The loop's start while one is on, else back a bar |
| Next bar | → | |
| Pedal right ("go") / left ("again") | PageDown / PageUp | By the moment, below. AirTurn mode 3 sends these |
| From the top | `R`, Home | Of the loop while one is on, else of the song |
| Loop 1, 2, 4 or 8 bars | `1` `2` `4` `8` | §5 |
| Move the loop back / forward by its length | Shift ← / Shift → | With no loop, the loop hint |
| Slower / faster 5 % | `,` / `.` (Shift: 1 %) | |
| Speed 50 … 90 %, 100 % | Shift `5` … `9`, Shift `0` | By the physical digit key, so it works on every keyboard layout |
| Count-in: off, 1 bar, 2 bars | `I` | |
| Click on / off | `T` | |
| ↑ / ↓ | | **No speed change.** Until a key is learned they say "Pedal detected? Set it up"; after that they act only if learned. AirTurn BT200S mode 2 and iRig BlueTurn send them out of the box |
| Felt clean / Not yet | `C` / `N` | |
| Loop on / off | `L` | No loop: makes one (§5) |
| Mute your part | `M` | |
| Open or close Mix | `X` | |
| Next view | `V` | |
| Next part | `B` | A song with one part says so |
| Show or hide uncertainty marks | `U` | |
| Next / previous unsure spot | `J` / `K` | On Practice, opens the Fix page on it. On the Fix page `→` / `←` too |
| Fix the playing bar | `E` | Opens the Fix page on it |
| Previous / next phrase, first note (vocals) | `[` / `]`, `P` | |
| Command palette | ⌘K / Ctrl K | |
| Undo / redo an edit | ⌘/Ctrl Z, Shift ⌘/Ctrl Z | |
| Shortcuts overlay | `?` | Desktop |
| Back out | `Esc` | Lets go of a first bar tapped, else closes the dialog or popover in front, else leaves the Fix page |
| **Fix page:** hear it, or stop | Space, Enter | `R` or Home: again from the start of the spot |
| **Fix page:** choose an answer | `1` … `5`, in the order shown | Arrows inside the answers, as in any radio group |
| **Fix page:** choose "No note here" | `Delete`, `Backspace` | `Y` then takes it out |
| **Fix page:** the main button | `Y` | Nothing on Practice |

The speed keys, `U` and `?` also work on the Fix page; the other Practice keys do nothing there.

**The pedal's rule is fixed: left means again, right means go.** What that is depends on the moment:

| Moment | Left | Right |
|---|---|---|
| Playing or paused | Restart the loop / back a bar | Play / pause |
| The pass question is up | Not yet | Felt clean |
| The Fix page | Hear it again | Hear it; once heard, the main button |

- **Gap:** the transport's **Restart** button, without an active loop, goes back one bar, although it is named "From the top" and its tooltip names `R`. It should go to the start of the song, as `R` does (`model/transport.ts` `restart`).
- **Who owns a key:** a text field and any popup own theirs, except the Loop and Mix dialogs, which leave them to practice.
- **Single-key shortcuts** (WCAG 2.1.4) are one switch, on by default. Off, letters, digits, punctuation and Shift + digit do nothing. Every other key, learned keys and modifier chords keep working, because pedals send them.
- **Learned keys:** "Change" in Settings → Keyboard & pedal captures whatever key a side of the pedal sends, and any other practice action can learn one key too. A learned key wins over a default, so it leaves the action it had. Saved on this device; no Web MIDI needed. A guided wizard is open (s43).
- **Focus sink:** pedal keys never scroll the page or activate the focused control. Space and Enter press a control only when the keyboard is on it or the app gave it focus; after a click or tap they stay Play. Which is which is recorded from the pointer (`model/pointer-focus.ts`), not `:focus-visible`, which Firefox withholds from a control focused by script.
- **Targets** (`26` §8): Play/Pause is 64 × 64; every other practice control is at least 48, or 44 on a phone.
- **Confirmation:** on Practice, `PedalHud` names what was pressed and what it did within 100 ms, also when the action isn't available. The Fix page has no PedalHud: its own controls and the last-decision line show the result.
- **Gap:** PedalHud must never cover the notation, but on the one-row transport (from 1280 px) it stands over the bottom edge of the music (`DeckHud`). On two rows it stands over the song map.

## 9. Accessibility checklist (practice screen)
WCAG 2.2 AA plus `28` §5:
- Contrast 4.5:1 text / 3:1 graphics in both themes; text resize to 200 %.
- Non-colour cues for confidence, the current bar, the downbeat (square), stems, hands, "Rough" and every on-state (1.4.1).
- Targets per §8; every drag has a single-pointer alternative (2.5.7).
- The transport, the tool dialogs and the pass question never fully cover the focused element (2.4.11).
- A control's visible words are its name (2.5.3), and its label carries its state.
- Single-key shortcuts can be turned off (2.1.4); pausing stops scrolling (2.2.2).
- No more than 3 flashes a second at any tempo; any beat pulse is confined to a small dot, downbeat by shape (2.3.1).
- A text alternative for notation per bar ("Bar 12: G chord; notes G2, B2"), read on request, never every note live.
- Processing progress in a polite live region by stage milestone, `role="progressbar"` with `aria-valuetext`; `role="alert"` only for blocking errors.

## 10. Performance budgets (verified in `18` and `28` §3.1)
- Cursor/now-line jitter ≤ 1 frame at 60 fps on a mid-range tablet; no Long Animation Frame from playhead, song-map or roll code during steady playback (Chromium, CPU 4×). Measured cursor vs audio clock p95: Chromium 0.54–0.68 ms, WebKit 0.50–1.10 ms (asserted ≤ 1 frame); Firefox in a Linux container 11.7–11.8 ms, reported only.
- Key, pedal and tap confirmation ≤ 100 ms; p75 practice-action latency ≤ 100 ms.
- Re-render after an edit ≤ 150 ms. Capo or level change (Worker recompute + render) ≤ 300 ms (measured 15–66 ms). Re-quantize after a beat fix, with its consequence line, ≤ 300 ms.
- **Practice route JS ≤ 360 KB gzip** (`10` §9 has the command and the other rules). It lives or dies by lazy loading: notation and chord views, dialogs, popover bodies, piano's Wait for me and the analysis notice load on demand.

## Open questions
- Page vs Scroll as the default follow mode at different tempos (QX13); Page until tested.
- Whether one sync point per downbeat is precise enough for live takes with strong drift, or per-beat sync points are needed.
- Safari clock: whether `getOutputTimestamp()` is reliable there or the `currentTime` fallback is needed (measure the playhead offset).
- Whether ladder step size and clean passes per step change the first clean pass next session (in-app A/B).
- Whether the top speed is the speed control's 100 % or the ladder's 110 %.
