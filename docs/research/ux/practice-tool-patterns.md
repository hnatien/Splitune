---
title: Practice tool patterns (loop, speed trainer, count-in, stems, listen-and-score)
---

# Practice tool patterns

## TL;DR
- The practice screen is built around a bounded loop with a speed trainer, count-in, per-stem mix and a synchronised display. Incumbents (Soundslice, Guitar Pro, Moises, flowkey) all ship these.
- Microphone "listen and score" is the highest-risk feature. Vendors themselves tell users to tune first, reduce noise, use headphones and switch to MIDI/USB when recognition fails. No published accuracy figures exist for phone-mic polyphonic guitar or piano.
- Every automatic judgement ("wrong note") needs a one-tap "I played it right", and every loop boundary needs a non-drag alternative (WCAG 2.5.7).

## Pattern 1. A-B loop
Soundslice snaps loops to bar structure, offers "play once" and count-in from the loop menu, and on touch a tap on a Loop icon creates a loop at the playhead measure that the user resizes. Isolating and repeating the problem passage separated better pianists in Duke et al.
- Create: tap a bar for A, another for B (both snap to bar lines); long-press and drag is secondary; numeric bar fields are the keyboard-friendly third method.
- Defaults: one phrase, 2-4 bars; a single tapped bar extends to the enclosing phrase when phrase boundaries are known.
- Optional rest between repeats ("thinking time"): 0 / 1 beat / 1 bar. Persist loops per song as named clips. Show a pass counter and clean-pass streak.
- Edge cases: a boundary inside a held note or a tempo change; sections with pickup bars (snap A to the pickup beat, not the bar line); audio-only loops need a sample-accurate seam (video loops drift slightly); bar-detection errors shift loop points, so allow a manual 1/16-note nudge.

## Pattern 2. Speed trainer
- Mode A "I choose": start, end, step, plays per step (Soundslice's example: 50 % to 100 % in 10 % steps, 4 plays per speed).
- Mode B "Auto" (needs scoring): +5 % after 3 consecutive clean passes, -5 % after 2 failed passes in a row, stop after 10 passes at one level and suggest slowing down or splitting the loop. All numbers are untested recommendations.
- The count-in uses the upcoming tempo. Show both percentage and BPM.
- Edge cases: time-stretch artefacts below 60 %; tempo maps with ritardandi scale, not flatten; separately stretched stems must stay phase aligned.

## Pattern 3. Count-in and metronome
Default on for loop restart, 1 bar. The metronome follows the recording's detected beat grid; "metronome is off the beat" is a one-tap re-align; a visual flash option serves accessibility. Edge cases: tempo drift in live recordings ("click to the recording's beats" vs "fixed BPM"), odd meters and swing, count-in over silence at song start.

## Pattern 4. Transposition and capo
Two separate controls: playback key (pitch-shift audio in semitones) and shapes key / capo (changes the displayed chord shapes without changing the sound). Show a "sounds like original key" confirmation; for guitar offer "easiest shapes" with the capo fret. Edge cases: alternate tunings change tab; pitch-shifted vocal stems are artefact-heavy beyond about ±3 semitones (unverified).

## Pattern 5. Per-stem mute / solo / volume
Mixer drawer, one row per stem: mute, solo, volume; "Minus-one" preset (mute my instrument) and "My part loud" preset (+6 dB my stem, others down). Remember the mix per song; warn when a stem has low separation confidence; default to "my part + full backing at -6 dB" on first open. Edge cases: several guitars lumped into one stem; bass/kick masking on small speakers; phase cancellation when stems are summed after independent time-stretch.

## Pattern 6. Waveform and section navigation
Timeline = waveform of the selected stem with section labels, bar numbers and loop clips; tap-to-seek snaps to bar; pinch-zoom has a non-gesture alternative (WCAG 2.5.1). Section labels come from the structure analysis and are always editable.

## Pattern 7. Synchronised displays
One master clock (audio time) drives score cursor, falling notes, fretboard, chord strip, lyrics and video; never let the display be the clock. A visible latency-offset slider for display vs audio. YouTube playback has its own buffering and may drift from separated audio: resync on seek and every N seconds.

## Pattern 8. Wait mode, hand/part separation, record-and-compare
flowkey's Wait Mode pauses until the correct notes are played, with per-hand practice and a "Just Play" mode that keeps going. Wait mode is for piano/keys via MIDI/USB (reliable input; rules in `web-midi-wait-mode.md`); mic input uses a "follow" mode with generous tolerance. Record-and-compare supports thinking time: record a pass and play it back next to the reference stem.

## Pattern 9. Real-time "listen and score" through the microphone

```mermaid
stateDiagram-v2
    [*] --> Setup
    Setup --> Calibrate: grant mic, pick input
    Calibrate --> Ready: latency + noise check ok
    Calibrate --> Setup: fail (noise, level)
    Ready --> CountIn: press play
    CountIn --> Playing: count-in ends
    Playing --> Review: loop end
    Review --> Playing: auto-advance (clean pass)
    Review --> Fix: errors clustered
    Fix --> CountIn: loop the error bars, slower
    Review --> SpeedUp: N clean passes
    SpeedUp --> CountIn: tempo + step
    Review --> Ready: stop
```

- Competitors: Yousician listens through the device mic (points for accuracy and timing); its troubleshooting says to tune with the in-app tuner, reduce noise (headphones), check mic permissions and input device, recalibrate latency, reduce the buffer, turn off guitar effects. Simply Piano uses the phone mic by default and says a MIDI/USB connection avoids recognition issues. flowkey: mic or Bluetooth/MIDI; reviewers say MIDI is much more accurate. Rocksmith+ uses a cable; Ubisoft says the output path dominates latency and discourages Bluetooth audio.
- Accuracy limit: Basic Pitch (16,782 parameters) is state of the art on GuitarSet to its authors' knowledge, scored with onset within 50 ms and pitch within a quarter tone, on curated datasets, not a phone mic in a noisy room. No source quantifies polyphonic accuracy through a phone mic: an open risk.
- Latency: Android's NDK guide gives 20 ms as the maximum round trip, about 10 ms as what musicians generally need, and advises the `VOICE_RECOGNITION` input preset to avoid unwanted processing. A round-trip budget is largely irrelevant for scoring against a known reference (only a constant offset matters) but critical for monitoring. Calibrate a constant offset once (tap or clap test), recompute on every audio-route change, and never score before calibration.
- False-negative frustration: a learner who played correctly and was marked wrong loses trust. Mitigations:
  - Tolerance of ±50 ms at 100 % tempo, widening in proportion to beat length at slower tempos (50 ms is the benchmark's note-F definition, not a perceptual threshold).
  - Chord scoring at chord level (root plus quality), not per string, for mic input.
  - A one-tap "I played that right" override that excludes the note and logs a detector error.
  - An input-quality indicator before play (level, noise, tuned?) with plain-language fixes.
  - Never block progress on a mic verdict; offer self-assessment ("Felt clean / Not yet") alongside.
  - Advise headphones so the backing track does not bleed into the mic; prefer wired.
  - Offer USB/MIDI/audio-interface input for keys and electric guitar as the reliable path.
- Edge cases: out-of-tune instrument (offer the tuner first); effects pedals; bleed; very low bass (phone mics roll off); drums (the mic sees the kit as impulsive noise); vocals (monophonic pitch is easier; `transcription-vocals-melody.md`).

## Implications
- The loop, clean-pass counter and speed trainer share one data model (section, tempo, pass count, last attempt); mixer, display and wait mode plug into it.
- Self-assessed practice first, mic scoring second: if scoring ships, constrain it (single-note lines, piano via MIDI, tolerance windows, override).
- Count-in, metronome, loop snapping and navigation reuse one beat grid and one set of section labels, so analysis errors surface in one place with one correction UI.
- Keep input and output paths explicit in the UI (headphones vs speaker; mic vs line/MIDI): acoustic bleed and latency are the largest real-world failures.
