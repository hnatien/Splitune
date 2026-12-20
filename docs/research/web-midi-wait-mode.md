---
title: Web MIDI for piano wait mode (21 V5)
---

# Web MIDI for piano wait mode (21 V5)

## Where Web MIDI exists

Chrome and Edge (desktop and Android), WebView and Samsung Internet: yes. Firefox desktop 108+: yes, behind a site-permission add-on it offers when the page calls the API; hot-plug may need the keyboard connected before the page asks. Firefox Android, Safari macOS, every iOS/iPadOS browser: no.

The button is shown only where `'requestMIDIAccess' in navigator` (no user-agent reading). iPad pianists need the native app (doc 22).

## Permission

- Chrome asks for every Web MIDI use since 124, not only sysex. We ask without sysex, on the press of "Wait for me" (a user gesture).
- Secure context only. The `midi` Permissions-Policy directive defaults to `self`; `apps/web/app/server/headers.ts` already says `midi=(self)`.
- A refusal rejects with `NotAllowedError`: the button then says MIDI is blocked for the site.

## Messages

- Each `midimessage` carries one complete message; real-time bytes (clock `0xF8`, active sensing `0xFE`) arrive in between and are ignored.
- `event.timeStamp` is when the system received the message: measure latency from it.
- Note-on at velocity 0 is a note-off; controllers 120 and 123 lift every key. The sustain pedal (64) is ignored on purpose: wait mode wants the keys held.
- `statechange` is re-read on every plug and unplug; an unplugged keyboard lifts every key.

## Testing without hardware

Chromium has no fake MIDI device. The browser test replaces `navigator.requestMIDIAccess` with one input that dispatches `midimessage` events (`storyKeyboard` in `practice.stories.tsx`); everything after that entry point is the product's own code and the real audio engine.

## What counts as played

| Rule | Chosen | Why not the alternative |
|---|---|---|
| Chord | Every key of the stop held, struck since the last stop, in any order | A time window (Synthesia) needs a timing guess; the spec says "until the expected pitch set is held" |
| Wrong key | Blocks the stop until it is let go | Pressing many keys at once must never advance: acceptance is zero false advances |
| Key held over from the stop before | Ignored: neither plays nor blocks the next stop | Legato is normal; a repeated note still has to be struck again |
| Octave | Exact; "Any octave" is an option in Piano options | Exact is what the notes show; a short keyboard can turn the option on |
| Early keys | Count from 0.2 s before the stop | Otherwise every correct note on time still stutters |
| Other hand (hands apart) | Not waited for, drawn at 45 % | The audio is the recording's piano stem: one hand cannot be taken out |

## Measured (2026-12-17, Chromium 1440×900, story `PianoWaitMode`)

- 100 stops (single notes and triads, a sixteenth apart at 100 bpm) over the real audio engine: 100 advances, 0 false advances. Before each stop the script plays a wrong key, the right keys an octave up and the chord short of a key.
- Key received to song restarted: slowest of 100 was 3.0, 5.5 and 4.2 ms in three runs. Bound in the test: 30 ms.
- The same script against a frame clock in Node (`model/wait-mode.test.ts`): 100 advances, 0 false.

Not measured: a hardware keyboard's own USB or Bluetooth delay.
