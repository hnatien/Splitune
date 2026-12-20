---
title: Product recommendations and decisions (ADR log)
---

# Product recommendations and decisions

Binding decisions D1-D13, cited by specs and code as "D#". Each block: decision, reason, status under personal mode (`docs/specs/25-personal-mode.md`, which overrides specs 00-24: no licence gating, no counsel or DMCA program, mock billing, open models, workers on the owner's machines). When a decision changes, update its block in the same commit as the code.

### D1. Input sources
- **Decision.** Input is the user's own files and recordings. A YouTube video appears only as an embed for visual reference with user-supplied sync. Server-side capture of YouTube audio or frames (Design F) was excluded.
- **Reason.** The YouTube API policies prohibit caching or separating its audio, and stream-ripping is litigated as section 1201 circumvention. Moises, Capo and Anytune accept only user files.
- **Status.** Personal mode allows URL import (YouTube and other sites) through `yt-dlp` on the worker machine, the video playing muted and slaved to the audio clock (25 §4). It violates YouTube's terms; the owner accepts that for personal use. Upload and embed flows remain as designed.

### D2. Separation strategy
- **Decision.** Separation sits behind a provider interface (`separate(audio, stems[]) -> stems + model_id + version`); request only the learner's instrument stem and derive "mix minus my part" as mixture minus stem. Vendor API in v1, migrating to in-house models on licensed multitracks.
- **Reason.** Guitar and piano are the core instruments and the weakest stems (MoisesDB: `htdemucs_6s` 3.07 dB guitar, 1.60 dB piano). SDR does not predict listener preference, so listening decides.
- **Status.** Vendors (AudioShake, Music.AI, LALAL.AI) are dormant. Personal mode runs open models through `python-audio-separator` with ordered fallback chains per instrument in `services/ml/config/separation.personal.yaml`. Failure fallback: return the analysis without stems. Evidence: `research/ml/separation-improvements-2026-11.md`.

### D3. Transcription per instrument
- **Decision.** Specialist models on separated stems, one per part (shipped choices in `services/ml/config/notes.personal.yaml`: guitar `guitab_fl`, bass `kong`, piano `transkun`, vocals `sung` on an RMVPE f0 curve, drums `adtof`, 5 classes), with the in-house fret-assignment DP for guitar and bass (open-position bias, span at most 4 frets, capo and tuning as user input). Output note events with confidence; keep quantisation a separate re-runnable stage; calibrate confidence before shading.
- **Reason.** Multi-instrument token models collapse on real audio (MT3 32.0 zero-shot on GuitarSet). Errors compound across separation, transcription and fret assignment.
- **Status.** The beginner-biased `easiest` fret mode is the default (`specs/07-music-algorithms.md`). The P3 gate (string/fret agreement at least 0.90) was not met: 0.789 in `as_played` mode, 0.596 in `easiest`, so rhythm parts default to chord diagrams and a learned assigner is on the roadmap. Drums use pretrained ADTOF (5 classes), not the in-house CRNN, because licences do not gate in personal mode (25 §3, `21-v1-features.md` V6). Ukulele, violin and winds: feasibility only (`research/ml/other-instruments-feasibility.md`).

### D4. Beat, chord and structure stack
- **Decision.** Beat This! for beats (MIT code and weights; BPM from the median inter-beat interval with a half/double toggle). Chords as an editable draft with top-k alternatives, beat-synchronous majmin by default and sevenths behind a toggle, fusing the mixture, the no-drums stem and the bass root. Key estimated from the chord histogram plus pitch-class profile. Sections from All-In-One.
- **Reason.** Chord accuracy is about majmin 77.8 and sevenths 66.0, roughly one bar in six wrong on studio pop, so correction is part of the UX.
- **Status.** Licence exclusions (madmom, Essentia, Chordino) are lifted in personal mode; chord candidates are consonance-ACE, BTC and madmom, decided by WCSR (25 §3). Song-level analysis in `specs/29-song-level-analysis.md` overrides the per-stage details.

### D5. Playback DSP
- **Decision.** Signalsmith Stretch (MIT, C++ with a WASM/AudioWorklet build). Mix the selected stems, then run one stretcher; compensate playhead, loop points and video sync by the reported output latency.
- **Reason.** Rubber Band R3 is GPL or needs a commercial licence; platform built-ins and Sonic are speech-oriented.
- **Status.** Built in `packages/audio-dsp`. Quality at 0.5x remains the risk: if Signalsmith is meaningfully worse than R3 there, budget the Rubber Band commercial tier or offline pre-rendering at fixed speeds.

### D6. Server vs on-device split
- **Decision.** On-device: decode and content hash, full-mix playback with loop and slow-down, DSP, rendering, live mic f0. Server (async job): tagger, separation, beats, sections, chords, per-stem transcription, quantise, notation. Progressive results: beat grid within 10 s, full results within 90 s p50 warm. If separation fails, still return the analysis. The practice route stays under 320 KB gzip.
- **Reason.** Separation dominates cost (vendor single-stem $0.24-0.28 per 4-minute song vs about $0.005-0.018 self-hosted for the rest). On-device separation waits for a phone benchmark with RTF at most 1.
- **Status.** Current. Server work runs on the owner's Mac or Windows PC workers (25 §5); cost figures apply only to the dormant commercial path.

### D7. Data handling
- **Decision.** Per-user private storage for uploads, stems, transcriptions, edits and loops; cache key `hash(scope, audio_hash, stage, model_id@version, params)` over decoded PCM; user deletion cascades to every derived artefact; corrections versioned apart from model output; no training on user data without a separate opt-in.
- **Reason.** A shared cache looks like Splitune's own distribution rather than storage at a user's direction.
- **Status.** Retention, deletion cascade and export are built. Personal mode drops the per-user-only cache (`cache_scope: global` default), counsel, the DMCA program and the upload warranty (25 §1, §8).

### D8. Licensing policy
- **Decision.** Every model and library gets a provenance record in the register (`compliance/register/`); CI blocks red tiers, amber needs sign-off, and no NC-trained weights ship in production without a grant.
- **Reason.** Many weights licences are unstated or training data undisclosed.
- **Status.** Personal mode: the register is a provenance record, not a gate; any model may be used. The gate returns only if the project goes public or commercial (25 §8), which also needs its own trained models on licensed data.

### D9. Platform
- **Decision.** Responsive web app first, with the practice mode designed for a tablet or phone on a stand and the desktop browser as the import and editing surface; native iOS then Android later when mic scoring, offline practice and store discovery justify it.
- **Reason.** Every client component has a browser build; one codebase while product-market fit is unknown; pedals work as keyboard input.
- **Status.** Web app on Railway with PWA; optional free sideload builds instead of store apps (25 §1). Mobile Safari AudioWorklet CPU, web mic latency and iOS pedal events are unverified.

### D10. Business model
- **Decision.** Freemium subscription: free practice on bundled songs plus the first processed song; paid with a published monthly analysis cap. Billing hygiene: no tickets or credits, no lifetime plans tied to content, renewal reminders, one-tap cancel, no feature removal for existing subscribers. Failed analyses never consume allowances.
- **Reason.** Billing surprises are the most frequent and severe complaint about competitors; vendor separation cost sits on the break-even line.
- **Status.** The Free/Plus/Ultra plan split (`23-plans-free-and-paid.md`) is enforced by the entitlement code; purchases go through `MockBillingProvider`, with no card fields ever rendered (25 §2). Prices are placeholders; there is no first-party willingness-to-pay data.

### D11. Launch instruments
- **Decision.** Notation for guitar and bass; the practice player (stems, mix-minus, loop, slow-down, chords, count-in) is instrument-agnostic from day one with no notation claims for other instruments. Then piano and drums; later a vocal f0 view, ukulele, strings and winds.
- **Reason.** Bass has the best-supported chain end to end; guitar is the largest segment but the weakest stems.
- **Status.** Piano, drums and vocals have shipped. Further additions: `research/product/additional-instruments.md` (drum-kit pieces are step s30).

### D12. Mic listen-and-score
- **Decision.** Defer. MVP uses a self-assessed clean-pass counter ("Felt clean / Not yet"). Later, after latency under 50 ms and f0 RPA at least 90 %: single-note lines first, chord-level scoring for strummed guitar, piano via MIDI first (wait mode); calibration step; tolerance +-50 ms widened at slow tempos; a one-tap "I played it right" override that never blocks progress; headphones prompt and Bluetooth warning.
- **Reason.** No published accuracy exists for polyphonic guitar or piano through a phone mic; missed notes and lenient scoring are a top complaint category.
- **Status.** Mic scoring is on open step s20; the constraints above bind it.

### D13. Display and rendering
- **Decision.** alphaTab for tab, drums and notation; a renderer-agnostic note model carrying string, fret, finger, confidence, stem ID and model version, exported to alphaTex and MusicXML. Default view per instrument: guitar and bass `tab` with a chord strip, piano `roll` beside a keyboard strip, drums `drum_grid`, vocals `f0` contour. Low confidence is shown by outline or dash, never colour alone; "report wrong note"; an "Auto-transcribed" provenance label; global fallback to chords.
- **Reason.** alphaTab fits a web-first build; evidence on which display type helps learners is thin.
- **Status.** Current (`specs/05-analysis-schema.md`, `specs/12-practice-screen-and-notation.md`).
