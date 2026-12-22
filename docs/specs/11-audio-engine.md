---
title: Audio engine (web)
---

# Audio engine (web)

The client audio engine plays stems sample-locked, mixes them, time-stretches and pitch-shifts the submix with **one** Signalsmith Stretch instance, loops sample-accurately, synthesises count-in and metronome, and publishes the master clock that every display follows. Code: `packages/audio-dsp` (C++ core, `dsp.wasm`) and `packages/audio-engine` (TS); both READMEs document the API.

## TL;DR
- **Custom AudioWorklet + Signalsmith C++ compiled to WASM.** The official `signalsmith-stretch` npm node ignores `rate`/loop when a live upstream mixer feeds it, so we mix inside our own worklet and call the MIT C++ library directly. The same C++ core is reused by native apps (`22`).
- **Input-domain playhead.** The worklet keeps a read position in source samples, advances it by `rate × 128` per render quantum, mixes the stems at that position and feeds the stretcher.
- **Master clock = heard source time:** the worklet's read position minus the stretcher's latency (scaled by rate) minus output latency, extrapolated on the main thread with `getOutputTimestamp()`.
- **No cross-origin isolation** (it breaks the YouTube embed on Safari/Firefox), so no `SharedArrayBuffer`: PCM is transferred with `postMessage(…, [buffer])`, control messages go over `port`.
- **Memory:** stems stream as decoded 2 s chunks around the playhead (§4): ≈ 25 MB of PCM for six stems, whatever the song's length.

## 1. Graph
- Main thread: decode Workers (Mediabunny/WebCodecs, or `decodeAudioData`) → Int16 PCM at the context rate; the Engine API (`play`, `pause`, `seek`, `setRate`, `setLoop`, `setGain`, `setTranspose`, `setStopAt`); the clock extrapolator.
- `SplituneProcessor` (worklet): stem readers → gains → submix → Signalsmith (WASM) → click mixer → limiter → master volume. Position reports go back about every 20 ms.
- One `AudioContext({ latencyHint: "interactive", sampleRate: 48000 })` per tab, created on the first user gesture (iOS unlock). 48 kHz is the mitigation for mic-related crackling on iOS (WebKit bug 326286) and avoids a resample on most hardware. Stems are resampled to the context rate once, at decode.
- `navigator.audioSession.type = "playback"` where available, so the iOS ringer switch doesn't mute practice audio.

## 2. Processor (per 128-frame quantum)
```text
inNeeded  = rate * 128 + carry            // fractional accumulator
nIn       = floor(inNeeded); carry = inNeeded - nIn
for each stem s: read nIn frames at pos (Int16 → float), apply gain_s (smoothed), sum → submix[nIn]
if pos + nIn crosses loopEnd: split the read; crossfade 8 ms tail→head
stretch.process(submix, nIn, out, 128)     // ratio defined by nIn/128
mix count-in / metronome clicks into out (post-stretch, so clicks are never smeared)
pos += nIn
```
- The mixer, gain smoothing, loop seam, count-in, metronome and heard-position bookkeeping live in C++ (`audio-dsp`); the worklet only moves messages and buffers.
- **Rate** 0.5–1.5 in the engine API (the UI exposes 50–100 %); the DSP accepts 0.25–2. Changes apply at the next quantum.
- **Transpose** runs on the same instance, with an 8 kHz tonality limit.
- **Gains** are smoothed with a 10 ms one-pole ramp; mute/solo resolve to gains on the main thread.
- **Starts and seeks** use Signalsmith's `outputSeek()` (reset + reflected pre-roll; the first output frame is the position): no start-up transient and sample-exact downbeats after a count-in. A seek or pause while playing fades one block out first.
- **Loop seam:** the read position wraps in the input domain with an 8 ms equal-power crossfade, so the stretcher's input stays continuous and the output seam is click-free (acceptance test, §8). The seam never calls `seek()`.
- **Count-in:** `pos` does not advance; clicks play at the *upcoming* tempo × rate for N bars, then playback starts exactly on the downbeat.
- **Metronome:** for each beat in the effective beat grid (`07` §1) the engine computes the output frame at which that source time will be heard and synthesises a 20 ms click (accented on downbeats); visual pulse events carry the same frame stamp.
- **`setStopAt(seconds | null)`:** a one-shot pause when the heard position reaches a time (event `stopReached`). The practice screen uses it for loop rests, pass questions and ladder steps at the loop end, without timers on the main thread.
- **Limiter at 0 dBFS:** `ProcessorCore.render` runs a stereo-linked peak limiter (`src/limiter.ts`; instant attack, 80 ms release, no lookahead, so the clock is unchanged) after the stretch and the click; master volume (at most 1) follows it.
- **Helpers input:** `Engine.input` is a gain into the worklet node for main-thread sounds (the chord synth). The core adds it after the stretch and before the limiter, so helpers share the master volume and the ceiling.
- `Engine.play()` returns quietly when the context was closed while `resume()` was pending.

## 3. Master clock and latency compensation
Heard source time = the stretcher's processing time (`input fed − inputLatency()`) as it was `outputLatency()` output frames ago, tracked per block. In steady state that equals `pos − inputLatency − outputLatency × rate`, and unlike that formula it stays continuous across rate changes. Loop wraps and seeks are tracked as segments, so heard positions, beats and loop-wrap events are exact across seams. Offline clock error: ≤ 0.33 ms at 0.5×, 0.09 ms at 0.75×, 0 at 1× (all three engines).
- The worklet reports `(ctxFrame, pos, rate)`; the main thread maps `ctxFrame` to `performance.now()` via `ctx.getOutputTimestamp()` and extrapolates per animation frame, minus device output latency in source time.
- **Engines differ:** Chromium's `getOutputTimestamp()` context time trails `currentTime` by `outputLatency + baseLatency`; WebKit's by almost nothing. The clock uses the timestamp for a smooth mapping and subtracts the part of the reported latency it doesn't include (smoothed `currentTime − contextTime`); without a timestamp it uses `currentTime − outputLatency − baseLatency`. Decide by feature data, never engine name. Real Safari and Firefox are not measured.
- **Display offset** (Settings → Display & practice → **Sound delay**, `soundDelayMs`, per device, ±150 ms in 10 ms steps) covers Bluetooth headphones; `PracticeAudio.setDisplayOffset` mirrors it into the engine; positive = the cursor follows later.
- Consumers: alphaTab `updatePosition(ms)` (`12` §3), chord strip, song map, YouTube/local-video drift correction, loop UI, pass counter.

## 4. Decoding and memory
- **Stem format:** AAC-LC in MP4 is the guaranteed format. Opus stays off: Chromium's `decodeAudioData` starts Opus 24 frames early at 48 kHz and from mid-stream via WebCodecs 48 frames late (the startup decode test that would enable it isn't built). The engine trims encoder priming so all stems start at sample 0: FFmpeg encodes carry an edit list (Mediabunny applies it); AudioToolbox encodes (what the Mac worker ships) carry only `iTunSMPB`, which Mediabunny and Firefox's `decodeAudioData` ignore, so the engine applies the record in both paths.
- **WebCodecs path:** Mediabunny in a Worker plus an own polyphase Kaiser-windowed sinc resampler (44.1 → 48 kHz); `decodeAudioData` is the fallback (whole PCM stays on the main thread and is served in chunks, so the worklet's window is the same but the page's memory isn't reduced). Local files before stems exist decode the full mix only.
- **Chunked stems:** a stem is a table of 2 s chunks (96 000 frames, ≈ 384 KB stereo Int16; `dsp_stem_init`, `dsp_chunk_alloc`, `dsp_chunk_free`). Whole stems (`Engine.loadStem`) use the same table with every chunk loaded. Chunks are whole seconds so each starts on a whole source frame at any integer source rate.
- **Never play what isn't there:** transport state `DSP_WAITING` (`'waiting'`). A start (play, the count-in's downbeat, a seek, a preset change) waits until the frames `outputSeek` and the next two blocks read are resident (`covered`, which follows loop wraps and the seam's pre-roll), then starts on exactly the frame it otherwise would. Running into a missing chunk fades the block out and waits at the heard position; the clock doesn't extrapolate while waiting. A missing chunk is a delay, never a misplaced or stale sample; a freed chunk reads as nothing.
- **What is resident** (`src/streaming.ts` `planChunks`, `Streamer`, main thread): for the seek target, then the heard position, the next 8 s of reading (wrapping at the loop end, with the crossfade's chunk before the loop start), 1 s past the loop end, the last loop if ≤ 30 s (a rest between passes seeks back to it), 2 s behind; at most 80 s per stem; everything else is evicted. One chunk decodes per stem at a time, a seek's chunks first. A chunk that fails three times plays as silence and is reported with `error`.
- **Decoding a chunk** (`src/track.ts`, `src/stream.worker.ts`): Mediabunny + WebCodecs from 0.12 s before the chunk (AAC overlap) to 0.1 s after it, resampled with a margin that is a multiple of the polyphase `down` factor, so a chunk is bit-identical to the same frames of a whole decode. That holds for AAC-LC (`mp4a.40.2`); FFmpeg's encoder uses perceptual noise substitution, so a few samples inside a chunk (never at its boundaries) differ by noise. Other codecs are decoded whole in the stream Worker at open and served as slices. Opening decodes only the first chunk (a file that won't decode falls back to `decodeAudioData` there); peaks and RMS (`levels()`) take a decode of the whole stem, so they are read on request, a chunk at a time, and every chunk playback asks for goes first. Stems share a pool of `min(4, cores − 1)` stream Workers.
- **Measured** (Chromium headless, six 4-minute 160 kbps AAC stems): engine-held PCM 276.5 MB → ≈ 25 MB; renderer peak 1.54–1.64 GB → ≈ 0.45 GB. Practice opened from the library (Chrome on the dev server, six stems, 4:45): Play enabled after 11.7 s when every stem was read for its levels at open → 1.0 s, the map's waveform at 3.6 s. A 20-minute song wasn't measured; phones need checking.
- Waveform peaks come from the stream Workers: the practice screen asks for the song map's lane alone, once the song is playable; the timeline never decodes audio itself.

## 5. Platform integration
- **Media Session:** title/artist, play/pause/seek handlers.
- **Screen Wake Lock** during practice; re-acquire on `visibilitychange`. When it is unsupported or refused, the practice screen shows a once-per-device "keep screen on" tip from the first play.
- **Interruptions:** `AudioContext.onstatechange` (`interrupted`/`suspended` on iOS calls, Siri, route changes) pauses the state machine and shows "Tap to resume".
- **Background:** audio stops when the tab is hidden on iOS; expected for a web app and a native-app trigger.

## 6. CPU budget and degradation
| Tier | Detection | Behaviour |
|---|---|---|
| `high` | default | default preset |
| `mid` | initial only where Chromium reports ≤ 4 GB and ≤ 4 cores; or a step down | cheaper preset + split computation |
| `low` | a further step down | also no pitch shift |
- A step down happens when the worklet's own processing time exceeds 75 % of audio time for two 1 s windows, or the context clock falls 20 ms behind wall time; each step emits `audio_underrun`.
- Budget: worklet ≤ 35 % of one core on a mid-range Android at 0.5× with 2 stems; ≤ 25 % on iPhone 15-class. Measured on a MacBook Air M4 (2 stems, 0.5×, 60 s): average 2.3–3.3 %, max 4.6–11.2 % (Chrome and Playwright WebKit, high and mid), no underruns. Safari, iPhone/iPad, Android and Firefox are not yet measured (demo page **Measure**).

## 7. Package layout
- `audio-dsp`: C++17 wrapper around `signalsmith-stretch` and a mixer/click synth behind a C ABI. Built with Emscripten (`-O3 -msimd128`, no pthreads) in a Docker image pinned by digest, dependencies fetched by commit with SHA-256; CMake target for native builds. Watch the Apple Clang `-ffast-math` SIMD bug when building natively.
- `audio-engine` (TS): `createEngine()`, `SplituneProcessor` around a Node-testable `ProcessorCore`, decode, clock, tiers, platform, demo. `dsp.wasm` is loaded as a compiled `WebAssembly.Module` on the main thread and passed to the worklet via `processorOptions` (the worklet scope has no `fetch`); it is standalone (no Emscripten glue, one import) and works in Chromium, Firefox and WebKit.

## 8. Testing
- **Offline render** (`OfflineAudioContext`, Node and Playwright): render at 0.5×, 0.75×, 1.0× and assert duration, no NaNs, peak/RMS within tolerance and loop-seam discontinuity below threshold (seam curvature 0.93× the music's, worst level dip −2 dB).
- **Clock accuracy:** a click track with known beat times through the engine; onsets in the output vs reported heard time (≤ 5 ms).
- **Limiter:** every preset, every fader at +6 dB and a +12 dB solo render no sample above 1 (`limiter.test.ts`, `test/helpers.test.ts`).
- **Streaming** (`test/streaming.test.ts`, `decode.spec.ts`, `streaming.spec.ts`): a streamed stem plays the same samples as a whole one; starts and seeks wait for their chunks; evicted chunks are silence; the planner and streamer behave as in §4. Firefox has no `OfflineAudioContext.suspend`, so `streaming.spec.ts` skips it.
- **Device lab** (manual): iPhone, iPad, mid-range Android, desktop Chrome/Safari/Firefox: CPU, underruns, interruptions, Bluetooth offset (`18`).

## Open questions
- Slow-down below 50 %.
- Rubber Band R3 listening comparison and per-device CPU numbers beyond the Mac.
