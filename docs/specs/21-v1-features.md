---
title: v1 feature implementation notes (V1–V13)
---

# v1 feature implementation notes

Rules and acceptance checks for the v1 tier (V1–V13); native apps (V14) are in `22-native-apps.md`. Everything plugs into the MVP's contracts (`05`), `music-core` (`07`), the audio engine (`11`) and the stage graph (`06`). Each feature ships behind a flag with its own metric (`16`). Personal mode (`25`) is current: no counsel or licence gates, V6 uses pretrained ADTOF, V7 waits for P5 (a quality gate), V14 is the PWA plus optional free sideloaded builds.

**Built:** V1, V4, V5, V6, V12, V13, the pipeline half of V3 and parts of V2. **Open:** the rest of V2, V8 (s18), V7, V10 and V11 (s20), V3's section chips (s41b), V9 (s42).

## V1. Speed trainer (manual)
- **Model:** `SpeedTrainer` on the loop clip (`loop_clips.trainer`): start, goal and step percentages, clean passes per step (`plays_per_step`), count-in on each pass, `drop_after_misses`, `on_goal` (keep looping or stop), and the learner's place (`current_pct`, `clean_count`, `miss_count`) so the state survives a reload.
- **Engine:** the loop scheduler (`11`) emits `loopWrapped(passIndex)`; the trainer advances tempo at pass boundaries and re-schedules the count-in at the upcoming tempo. The seam rule is met from practice code, not the engine.
- **UI:** the Speed ladder column of the Loop dialog (`27` §3.7.4): the switch, the rungs from start to goal (done, current, upcoming), a summary line, then every setting in place. The transport's speed readout shows the goal ("→ 100"); the loop's bracket on the music reads "pass 2 of 3 at 75 %". Settings → Display & practice holds the default for new loops ("On for new loops"; the ladder is off by default). Behaviour and defaults: `12` §5.
- Flag `v1.speed_trainer` defaults on (kill switch).
- **Accept:** tempo changes exactly at the loop seam, no audible glitch, state survives reload.

## V2. Transpose and capo suggestions
- **Audio:** Signalsmith `setTransposeSemitones` on the single stretch node, with a tonality limit for vocals; ±12 semitones, with a warning beyond ±3 on vocal stems.
- **Display:** "playback key" and "shapes key/capo" are separate controls. The playback key transposes the chord labels (music-core `transposeChord`) and the pitches (to be written); with "keep shapes" the capo moves by the same shift, or the frets are computed again when that leaves 0-12. Capo suggestion: for each capo 0-7, move the chords down by it, score their shapes (open 1, barre 3, others 4) and suggest the lowest, "sounds like original key".
- **State:** the capo is built (the view options, `27` §3.7.1). The engine can transpose (`setTranspose`), but no screen offers it: the playback key, the capo suggestion and their place on Practice are open (s18).
- **Accept:** chords and tab stay consistent with what is heard; "sounds like original key" confirmation when only the capo changes.

## V3. Section navigation
- **Pipeline:** `stage_sections` on the decoded mixture: allin1 (through all-in-one-infer in the legacy island), boundaries snapped to downbeats, a soft dependency of finalize. It runs on CUDA workers only and never in Lite. When it fails, on a worker without CUDA, and in Lite, finalize writes music-core's novelty fallback to the same `sections.json`: `label: unknown`, ids `part-a1`, `part-b1`, `part-a2`…, matching `/^part-([a-z]+)(\d+)$/`. No chords or a single part give no artefact, so no chips. `set_section` renames either kind by id.
- **UI (open, s41b):** section chips in the song map: flex-grown by bar count, a tap loops exactly that section (boundaries on downbeats), the current one marked by an ink line, rename through `set_section`; the section's name said with the loop; ⌘K "Loop the next chorus". No chips until a song has sections, never fake ones.
- **Accept:** boundaries snap to downbeats; edits persist.

## V4. Piano notes, hand split, falling-notes roll
- **Transcriber:** `notes.piano` is Transkun V2 (register `transkun-v2`, tier amber) on the piano stem; songs without a piano stem go to YourMT3+; a solo piano (a 3 s htdemucs_6s check finds no drums, bass or vocals) skips separation and transcribes the mixture. Every note carries calibrated confidence (high band 0.95 precision, medium 0.63) and a hand from PM2S (0.927 against score staves). Electric pianos render well; the 0.68 scores came from Slakh's patches.
- **Per-song gate:** a song whose mean calibrated note confidence is below 0.80 opens on the Chart, with the low-confidence banner and "Show notes anyway". `views.yaml` carries `notation_supported` and `quality_gate`.
- **Hand split:** `music-core` `splitHands` (Viterbi over onset groups and split pitches, trading reach, split movement and a pull to middle C); `buildPianoScore` = corrections → quantize (shared 1/16 / swing grid) → one sounding note per key → hands, in the music Worker. No `tab.piano` artefact: the client derives everything from `notes.piano`.
- **Client:** the falling-notes roll reads `audio.position()` every frame (one clock, `12` §3), aligned to a keyboard strip, hands colour-coded and labelled L/R. The grand staff (alphaTex, two staves) draws the sustain pedal under the bass staff; durations stay key releases.
- **Accept:** the roll stays within one frame of the master clock at 60 fps. Not verified on a mid-range tablet (Mac Chromium only).

## V5. Piano wait mode via MIDI/USB
- **Input:** Web MIDI exists in Chromium and Firefox desktop but not in Safari or any iOS browser, so the button shows only where `requestMIDIAccess` exists; iPad needs the native build (CoreMIDI plugin, `22`). Permission is asked without sysex, on the press of "Wait for me".
- **What counts as played:** every key of the stop held, in any order, each struck since the last stop (or up to 0.2 s before this one). A wrong key blocks the stop until it is let go; a key held over from the stop before neither plays nor blocks. The octave is exact unless "Any octave" is on. The sustain pedal is ignored.
- **Logic** (`practice/model/wait-mode.ts`, `wait-mode-midi.ts`, `wait-for-me.tsx`): a stop is the notes of the level on screen that start together (within 50 ms), for the hands chosen in Piano options. `WaitGate` holds the engine at each stop (pause, seek back) and restarts it in the same task as the MIDI message that completes the stop; the player machine stays in `playing`, so Pause, loops and speed are unchanged. Hands apart: the other hand is not waited for and is drawn at 45 %; it cannot be muted because the audio is the recording's stem. "Any octave" (Piano options → Wait for) is the beginner option, saved on the device.
- **Gating:** flag `v1.midi_wait_mode` (default true; a `feature_flags` row set false is the kill switch) and entitlement `midi.wait_mode` (paid, `23`); on Free the button is shown locked and opens the upgrade sheet.
- **Accept:** 0 false advances in 100 scripted events (met), key-to-advance < 30 ms (slowest 5.5 ms), in the browser over the real engine and in Node.
- **Not built:** lighting the keys to press on the on-screen keyboard; no hardware keyboard was tried.

## V6. Drums: transcription and drum grid
- Pretrained ADTOF on the separated drum stem; `notes.drums` behind `v1.drums` (on by default). Drums are one stem with five hit classes; splitting the kit into pieces is not planned (measured, unmerged work: branch `impl/30-drum-kit-pieces`).
- **Display:** drum grid with lane names and a kit legend; cymbal and hi-hat choices dashed as "approximate".
- **Accept:** the GM mapping round-trips to MusicXML percussion and alphaTab drum tab.

## V7. Constrained mic listen-and-score and tuner
Open (s20).
- **Gate:** P5 pass (latency < 50 ms, RPA ≥ 90 % voice/guitar, bass E1 tracked) before the scoring ships.
- **Client pipeline:** `getUserMedia` with echoCancellation, noiseSuppression and autoGainControl off → AudioWorklet ring buffer → Worker running SwiftF0 via ONNX Runtime Web (single-threaded WASM SIMD or WebGPU: the practice page is not cross-origin isolated, `10`) for voice and guitar; CREPE-tiny or a pYIN-style tracker with floor ≤ 30 Hz for bass.
- **iOS caveat:** WebKit bug 326286 (crackling playback on iOS 26.2–27 while a mic stream with echo cancellation is open). Run the AudioContext at 48 kHz, recreate it after the first `getUserMedia`, keep echo cancellation off; native capture via a Capacitor plugin on iOS builds (`22`).
- **Scoring:** single-note lines note by note; strummed guitar at chord level (root and quality from chroma); tolerance ±50 ms at 100 % tempo, scaled by beat length at slower tempos; latency offset from a calibration tap/clap, re-run on audio route change.
- **UX rules:** calibration step; headphones prompt; Bluetooth warning; "I played it right" override logs a detector error; never block progress; self-assessment stays available. Tuner is free (`23`).
- **Accept:** override rate < 5 % in the flagged cohort before widening scope.

## V8. Record-and-compare
Open (s18). MediaRecorder (Opus) of the learner's take during a loop pass, aligned by the recorded output latency; playback alternates "reference stem" and "my take" or plays both panned L/R. Takes stay on the device; uploading is opt-in.

## V9. Visual and haptic metronome
Open (s42). Today the transport shows the bar and one pip per beat, and Settings → Display & practice has a **Sound delay** stepper (±150 ms, the engine's limit).
- **Flash safety (WCAG 2.3.1):** never more than 3 changes a second at any tempo or subdivision; above 3 beats a second (> 180 BPM, or subdivisions) only the downbeat is marked; it changes shape and fill in a small area (a dot of 14–26 px) instead of flashing; never red. A unit test checks the pulse schedule at high tempos (`28` §3).
- **The pulse** (`app/ui/beat-pulse.tsx`): one dot per beat of the bar, the downbeat square and the others round, so the accent is by shape and not colour alone; the current beat filled with a ring, done beats faint, upcoming ones outlined (`--beat-*`, `26` §4.7). Under reduced motion it is a static "Beat 3 of 4". Its place on the practice screen is to be designed.
- **Vibrate on beat:** `navigator.vibrate` where supported (not iOS Safari), off by default, on the same schedule. Its place is to be designed.
- **Sound delay calibration:** "Tap along with 8 clicks…", range −150 to +500 ms (wide enough for Bluetooth), and a wireless-output warning from `AudioContext.outputLatency` where available.

## V10. Offline practice
Open (s20).
- Service worker plus an OPFS store per song: stems (Opus/AAC), artefacts, alphaTex. Expiry when the server copy expires or the learner deletes the song (deletion must also clear local caches on the next sync). Practice logs and corrections queue offline and sync with idempotency keys.
- **UI:** "Save offline" in the song's menu and on Practice (its place there to be designed: ⋯ holds exactly four rows, `27` §3.7.1); a "Saved offline" badge. The library already greys songs that need the server with "Needs connection" (`27` §4).

## V11. Export (MusicXML, Guitar Pro, PDF)
Open (s20). MusicXML from music-core on the effective view; Guitar Pro via the alphaTab exporter if the pinned version has it; PDF via alphaTab print layout. Every export carries an "auto-transcribed, for personal practice" footer and is logged. UI: an "Export" action whose place is to be designed; Pricing says "Coming soon" until then.

## V12. Alternative fingerings, tuning and capo input
`alt_fingerings[]` per note, a global "easiest / as played" switch, tuning presets (standard, half-step down, drop-D, full-step down; bass 4/5-string) and capo, all recomputed in the `music-core` Worker.
- **Built:** the capo, the tuning picker with the recording's own tuning as a suggestion, and the fingering switch ("Easiest" / "Like the recording"), all in the view options (`07` §6.1, `27` §3.7.1) and kept per part; the same note elsewhere on the neck under **Something else** on the Fix page (`27` §3.8).

## V13. Richer level adaptation
Rules live in `packages/music-core/src/level` with golden tests per level.
- **Piano** (`level/piano.ts` `pianoAtLevel`, used by `buildPianoScore` via `options.level`): "Simple" keeps the right hand's note nearest each beat (the highest of those equally near) as a quarter note (a half note when held two beats, with nothing starting on the beat after it and no bar line there); the left hand becomes root-position triads from the chord labels (root between G2 and F♯3), struck at each chord change, every two beats and each bar line. Without chord labels the left hand keeps its lowest note per beat. Generated notes are marked `generated` with ids `chord:<segment>@<beat>:<n>`; pedal marks and the off-grid flag are left out. Goldens: `build-piano.simplified`, `.simplified-pickup-three`, `.simplified-no-chords`. The falling notes, staff and chart read this one level, set in Piano options. `finalize` does not build the piano score.
- **Drums:** "core groove" is kick, snare and hi-hat on the main pattern with fills removed (a fill is a bar whose pattern differs from the bar-pattern mode and is not repeated in the next bar).

## Redesign scope that is not a V-feature
| Feature | State |
|---|---|
| Multi-stem mixer | Built: the Mix dialog (`27` §3.7.4, `12` §7) |
| Progress | Built: `GET /v1/progress` (sessions, session ids, clip names, a `days` window), the Progress dialog, the Library's song on the stand, This week and Worth a revisit (`27` §3.5); no streaks |
| Fixing the transcription | Built: the Fix page (`27` §3.8, `12` §4). Correction ops: `set_chord`, `split_chord`, `set_note`, `add_note`, `delete_note`, `shift_downbeat`, `tempo_octave`, `nudge_beat`, `set_section`, `mark_correct`, `report_wrong` |
| "Notify me when it's ready" | Open (s44, deferred by the owner): Web Push does not exist. A button on the waiting screen (`27` §3.7.3) where Web Push exists; SW `push`/`notificationclick`, subscription contract and route, table and migration, sender on `analysis.done`; permission asked only on click; on iOS only when installed |
| Stand view, one place for a phone's practice controls, pedal wizard | Open (s43): `12` §3 and §8, `26` §8; their layout on the current screen is to be designed |

## Open questions
- Whether V8 should stand in for scoring in the MVP while the mic gate is open.
