---
title: Native apps (V14)
---

# Native apps (V14)

Not started. Personal mode (`25-personal-mode.md`) is current: no paid developer programs, so no store distribution. The default is the PWA installed to the Home Screen. Optional (step s20 "sideload"): a Capacitor build on the owner's own iPhone/iPad with free Xcode provisioning (re-signed every 7 days) and a sideloaded Android APK, useful mainly for the native mic and CoreMIDI plugins. Billing stays mocked.

## 1. Approach
Capacitor wraps the same web build in WKWebView / Android WebView, so the audio engine (AudioWorklet + Signalsmith WASM), alphaTab, music-core and the UI are reused whole. Native code only where the WebView is weak. Check the current Capacitor major before starting.

## 2. Native plugins (`packages/native-plugins/`)
| Plugin | Does | Used by |
|---|---|---|
| `AudioSession` | AVAudioSession category and interruptions, route changes; Android AudioFocus | engine pause/resume, Bluetooth warning |
| `MicPitch` | AVAudioEngine / Oboe input tap, SwiftF0 on-device (ONNX Runtime Mobile or Core ML), pitch frames to JS at 100 Hz | V7 scoring and tuner; avoids WebKit mic bugs (`21` V7) |
| `Midi` | CoreMIDI / android.media.midi | V5 wait mode (no Web MIDI on iOS) |
| `FileImport` | Files / Share sheet, Storage Access Framework | import (`13` §2) |
| `KeepAwake`, `Haptics` | idle timer, Core Haptics / vibrator | practice mode, V9 |
| `NativePlayback` (only if needed) | `packages/audio-dsp` as a static library behind AVAudioEngine / Oboe | fallback if WebView audio fails on CPU, background or latency |

## 3. Rules
- Offline (V10): stems live in the app's sandbox (Capacitor Filesystem) with the same expiry and deletion sync rules as web OPFS.
- Embed: none (URL import plays the local video, `13` §6).

## 4. Build
`apps/native/` Capacitor project consuming the static build of the app routes (marketing pages excluded). Device gate before native UI polish, on an iPhone 15-class phone and a mid-range Android inside the WebView: 2 stems at 0.5× without underruns, cursor jitter ≤ 1 frame, mic-to-pitch latency < 50 ms via `MicPitch`.

## 5. Sequencing
iOS first (iPad pianists need MIDI; WebKit's mic issues are the worst): shell → AudioSession + FileImport → MicPitch + Midi → offline. Android after, reusing the plugins.
