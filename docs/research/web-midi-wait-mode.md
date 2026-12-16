# Web MIDI for piano wait mode (21 V5)

Researched 2026-12-17 for step 19 deliverable 2. Sources were fetched that day; "not verified" marks what no primary source settled.

## Where Web MIDI exists

| Browser | Web MIDI | Notes | Source |
|---|---|---|---|
| Chrome desktop | Yes, since 43 | | [BCD `api/Navigator.json`](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Navigator.json), [caniuse](https://caniuse.com/midi) |
| Edge | Yes, since 79 | | same |
| Chrome Android, WebView, Samsung Internet | Yes | | same |
| Firefox desktop | Yes, since 108 | Gated by a site-permission add-on that Firefox generates and offers when the page calls the API | BCD, [intent to ship](https://groups.google.com/a/mozilla.org/g/dev-platform/c/15O04X2jE28) |
| Firefox Android | No | [bug 836897](https://bugzilla.mozilla.org/show_bug.cgi?id=836897) | BCD |
| Safari macOS | No | [WebKit bug 107250](https://bugs.webkit.org/show_bug.cgi?id=107250), unassigned | BCD |
| Safari and every iOS/iPadOS browser | No | | BCD |

Not verified: any change for Safari in 2025–2026 (none found), and Firefox hot-plug ([bug 1802149](https://bugzilla.mozilla.org/show_bug.cgi?id=1802149) looked open: a keyboard may have to be connected before the page asks).

Consequence: the button is shown only where `'requestMIDIAccess' in navigator` (no user-agent reading). iPad pianists need the native app (doc 22).

## Permission

- Chrome asks for permission for every Web MIDI use since Chrome 124, not only sysex ([Chrome blog](https://developer.chrome.com/blog/web-midi-permission-prompt)). We ask without sysex, on the press of "Wait for me" (a user gesture).
- Secure context only. The `midi` Permissions-Policy directive defaults to `self`; our header already says `midi=(self)` (`apps/web/app/server/headers.ts`).
- A refusal rejects with `NotAllowedError`: the button then says MIDI is blocked for the site.

## Messages

- Each `midimessage` event carries one complete message; real-time bytes (clock `0xF8`, active sensing `0xFE`) arrive in between and are ignored ([spec](https://webaudio.github.io/web-midi-api/)).
- `event.timeStamp` is when the system received the message, so latency is measured from it.
- MIDI 1.0 convention: note-on at velocity 0 is a note-off; controllers 120 and 123 lift every key. The sustain pedal (64) is ignored on purpose: wait mode wants the keys held.
- `statechange` is re-read on every plug and unplug; an unplugged keyboard lifts every key.

## Testing without hardware

Chromium has no fake MIDI device switch (its fakes are C++ test classes), and Playwright documents stubbing browser APIs with an init script ([mock browser APIs](https://playwright.dev/docs/mock-browser-apis)). The browser test therefore replaces `navigator.requestMIDIAccess` with one input that dispatches `midimessage` events (`storyKeyboard` in `practice.stories.tsx`); everything after that entry point is the product's own code and the real audio engine.

## What counts as played

| Rule | Chosen | Rejected | Why |
|---|---|---|---|
| Chord | Every key of the stop held, struck since the last stop, in any order | "Pressed within a time window" (Synthesia groups by window) | Holding is what the spec asks ("until the expected pitch set is held") and needs no timing guess |
| Wrong key | Blocks the stop until it is let go | Signal only, don't block (PianoBooster) | Pressing many keys at once must never advance: the acceptance is zero false advances |
| Key held over from the stop before | Ignored: neither plays nor blocks the next stop | Must be lifted first | Legato playing is normal; a repeated note still has to be struck again |
| Octave | Exact; "Any octave" is an option in Piano options | Any octave by default | A learner on a short keyboard can turn it on; exact is what the notes show |
| Early keys | Count from 0.2 s before the stop, so a learner on time is never stopped | Only once stopped | Otherwise every correct note would still cause a stutter |
| Other hand (hands apart) | Not waited for, drawn at 45 % | Muted in the audio | The audio is the recording's piano stem: one hand cannot be taken out of it |

## Measured (2026-12-17, RTX 3060 PC, Chromium 1440×900, story `PianoWaitMode`)

- 100 stops (single notes and triads, a sixteenth apart at 100 bpm) over the real audio engine: 100 advances, 0 false advances. Before each stop the script plays a wrong key, the right keys an octave up and the chord short of a key.
- Key received to song restarted (the resume command issued): slowest of 100 was 3.0, 5.5 and 4.2 ms in three runs. Bound in the test: 30 ms.
- The same script against a frame clock in Node (`model/wait-mode.test.ts`): 100 advances, 0 false.

Not measured: a hardware keyboard's own USB or Bluetooth delay (no instrument here; the owner does not play one).
