# Step 20 — v1 mic scoring and tuner, offline, export, lyrics, native sideload

## Before you start
Read `docs/steps/00-shared-context.md`, then:
- `docs/specs/21-v1-features.md` V7, V10, V11
- `docs/specs/22-native-apps.md` (personal mode: PWA and free sideload only)
- `docs/specs/08-evaluation-harness-and-prototypes.md` P5 (mic latency and accuracy gate)
- `docs/specs/24-browser-compatibility.md` §4 (iOS mic crackle bug and mitigations)
- `docs/specs/23-plans-free-and-paid.md` §3 (tuner Free; mic scoring, offline, export Plus)
- Research: `docs/research/ux/practice-tool-patterns.md` Pattern 9, `docs/research/ml/transcription-vocals-melody.md`
- `docs/specs/26-design-system.md`, `docs/specs/27-screens-flows-and-content.md` §5, `docs/specs/28-ui-quality-and-design-review.md` §5: verdicts always overridable, no red/green-only cues; compose from the kit, stories for new states, catalogue copy, the checklist

Branch `impl/20-…` from the latest `dev`; step 18 first is recommended. Split it into sub-tasks and branches if large: each is shippable on its own behind a flag. Exports and offline must cover every part's notation: guitar and bass tab, piano (roll, grand staff with hands, chord voicings), drums (grid, staff) and the vocal melody. **The owner doesn't play:** measurements that need playing (P5 accuracy, scoring) use recorded reference audio (GuitarSet, public vocal and bass datasets, recorded scales) through a speaker into each device's mic, plus the owner's voice only if they agree.

## Goal
Close the v1 roadmap: hear-and-check feedback through the microphone (constrained, with override), a tuner, offline practice, exports, lyrics, and optional native builds on the owner's own devices.

## Deliverables
1. **P5 first:** SwiftF0 (ONNX, ORT Web single-threaded WASM SIMD or WebGPU) and a low-floor tracker for bass (CREPE-tiny or pYIN-style, floor ≤ 30 Hz), measured on the owner's iPhone, iPad and Mac browsers: mic-to-display latency, RPA on sung scales, guitar and bass open strings, CPU. Report; continue only if latency < 50 ms and RPA ≥ 90 % (else ship the tuner and record-and-compare only, and say so).
2. **Tuner (Free):** chromatic, bass-capable floor, cents with non-colour cues (needle, numeric cents, "in tune" text), readable at the Music stand preset.
3. **Mic scoring (Plus, V7):** calibration (tap/clap latency), headphones prompt, Bluetooth warning, single-note scoring and chord-level scoring for strums, tolerance ±50 ms scaled at slower tempos, "I played it right" override logged, never blocks progress, verdicts as calm information (no red/green-only marks, no scores as rewards: 27 §5.5); `practice_attempts.score` filled. iOS mitigations for WebKit bug 326286 (48 kHz context recreated after `getUserMedia`, echo cancellation off).
4. **Offline (Plus, V10):** "Save offline" in the song's menu and on Practice (its place there is not designed: ⋯ holds exactly four rows, 27 §3.7.1; badge "Saved offline"; new `offline.*` keys for saving, quota exceeded and removal) stores stems in OPFS and artefacts in IndexedDB; quota handling, `persist()`, purge on server deletion at the next sync, offline edits queued.
5. **Export (Plus, V11):** MusicXML from music-core (effective view: guitar/bass tab, piano on two staves with hands, drums as percussion), Guitar Pro through alphaTab's exporter if its version has one, PDF through a print layout; footer "auto-transcribed, for personal practice"; every export logged (analytics event).
6. **Lyrics (optional):** Whisper on the vocal stem (faster-whisper on CPU or an MLX port) → word timings → a lyrics lane under the melody, editable.
7. **Native sideload (optional):** Capacitor project `apps/native` consuming the web build; plugins `MicPitch` (AVAudioEngine + SwiftF0 through ONNX Runtime or Core ML), `Midi` (CoreMIDI), `AudioSession`; installed on the owner's iPhone and iPad with free Xcode provisioning (7-day re-sign), and an Android APK. No store submission, no in-app purchase.

## Acceptance criteria
- P5 report with numbers per device; mic features gated on its result.
- Override rate tracked; scoring e2e with recorded audio fixtures (a fake mic stream in Chromium).
- Offline: airplane-mode practice of a downloaded song works in Chrome and Safari (state what was tested).
- Exports open in MuseScore and Guitar Pro (manual check noted); drum MusicXML percussion round-trips with the GM mapping.
- Practice route budget passes, bytes before and after reported; mic, tuner, offline and export code loads on demand.
- Flags default off, then on after verification; each feature names its success metric (doc 16; V7 override rate < 5 % before widening).

## Verification to run and report
The P5 report, the relevant test suites, the budget check, offline manual notes, export validation, and native build and install notes if done.
