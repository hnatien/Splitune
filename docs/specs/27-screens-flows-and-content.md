---
title: Screens, flows and content design
workstream: engineering
last_researched: 2026-11-24
confidence: medium
---

# Screens, flows and content design

What every screen contains, how it is laid out per device, which states it has, and the words it uses, for the redesign (laid out in s31a; restyled in s46 to the black-and-white system of `26`). Tokens and components come from `26-design-system.md`; practice behaviour stays in `12-practice-screen-and-notation.md`; import mechanics in `13-import-onboarding-and-youtube-embed.md` (+ `25` §4 for URL import); plan rules in `23-plans-free-and-paid.md` §5; v1 features in `21-v1-features.md`. Where those docs and this one disagree on **layout, states or copy**, this doc wins; on behaviour, they win.

**2026-12-13** rebuilt the Library (§3.5): the song on the stand, square covers, rows for what can't be played yet.

**Step 54 (2026-12-13)** rebuilt the wait as a song arriving (§3.7.3: the song, the step in words, a lane per instrument) and added the part picker a song opens on the first time (§3.7.8).

**Step s51 (2026-11-29)** brought song-level analysis (`29`) to the screens: the waiting screen in place of the progressive states (§3.7.3), the part switcher (§3.7.7), Add song without a part question (§3.6) and the part count on library tiles (§3.5).

**Step s47 (2026-11-24)** rebuilt every screen on the calm-workspace direction (`docs/design/s47-direction.md`, `26`): §1 (shells), §3.1–§3.12 and the keys of §3.7.6 describe what is built now; the states catalogue (§4) and the copy rules (§5) stand, with s47's copy changes in the progress log.

Rewritten in place in step s31a (2026-11-08) from `redesign/` (report, mockups, `research/product_inventory.md`). Section numbers are unchanged, so code comments citing "27 §3.7.3" still point at the same topic. The Music Stand version is in git (`git show 8d6a3f6:docs/specs/27-screens-flows-and-content.md`). Step s46 (2026-11-17) made targeted edits for the black-and-white system: theme names, the Home composition (§3.1), the shells (§1) and the copy change list (§5.7).

**Mockups (history).** Every screen below names the s31a mockup in `redesign/mockups/` that its layout and copy came from. From s46 the mockups are historical and no longer the visual source (`26` §4.9): visuals follow `26` and the code (`packages/ui-tokens`, `apps/web/app/ui`, Storybook); layout, states and copy follow this doc; behaviour follows `redesign/report.md` and the behaviour docs. Strings shown in a mockup for a situation the app already has were adopted as that situation's copy and listed in §5.7 as changes; strings in mockups that are sample data (song titles, artists, numbers) are not copy.

## TL;DR
- **Shell (2026-12-13):** one top bar at every width and no sidebar: the app has one home, the Library, and Settings. From 1024 px the bar holds the wordmark, Search (the **⌘K / Ctrl K command palette**), **Add song** (`A`) and the account; below that a 48 px bar and a bottom bar of Library · Add song · Settings. Files can be dropped anywhere in the app.
- **Add song** replaces the Import page: a dialog on desktop and a full-screen sheet on phones (File / Link / Record), with Title and Artist fields and no part question (s51). `/import` opens the dialog.
- **A song opens when its analysis has finished** (s51, `29` §6): until then its route is the waiting screen, with the progress and nothing to play (§3.7.3). On the practice screen the learner moves between the song's parts without another analysis (§3.7.7).
- **Practice layout (s47):** the music and one transport. Top bar · song map (sections, waveform, loop band, now-line) · notation from edge to edge with the loop drawn on it · one transport, which asks how the pass went in the loop's place. The tools panel (**Loop / Mix / Progress / Fix**) is closed until asked for: docked from 1180 px, a drawer below that, a sheet on phones. Tab is the default view on every device; phones keep the glance view as their Chords view.
- **Settings = Account · Display & practice · Keyboard & pedal · About**, with a pedal setup wizard.
- **Keys:** every practice action has a key, listed in the shortcuts overlay and not printed on the screen, and is confirmed in words within 100 ms (§3.7.6). Speed is `,` / `.` (Shift = 1 %), `Shift` + `5`…`0` sets 50…100 %, `S` opens the speed field; `1` `2` `4` `8` loop that many bars from the bar playing; `B` is the next part; ↑/↓ never change speed; single-key shortcuts can be switched off. The pedal's left side means again, its right side go.
- **Voice:** a calm coach; uncertainty in frequencies ("about 1 in 3"); no streaks. The message catalogue (§5.6) and the change list (§5.7) are the copy source; §5.7 marks every string whose test expectation changes by design.

## 1. Information architecture
```mermaid
flowchart LR
  subgraph Marketing[Marketing shell]
    H[/ Home] --- HW[/how-it-works] --- PR[/pricing] --- LG[/legal/*]
  end
  subgraph Focus[Focus shell]
    ST[/start onboarding] --> P[/songs/$id/practice]
    P --> ED[/songs/$id/edit desktop]
  end
  subgraph App[App shell]
    LIB[/library] -. Add song dialog .-> P
    SET[/settings/account · display · keyboard · about]
    CMD{{⌘K palette}}
  end
  subgraph Auth[Auth shell]
    AU[/auth/sign-in · sign-up]
  end
  subgraph Bare[Bare shell]
    MC[/billing/$view] --- SYS[unsupported · account-deleted · 404 · error]
  end
  H -->|Try an example song| ST
  H -->|Sign in| AU
  AU --> LIB
  CMD --> P
```

| Shell | Top area | Navigation |
|---|---|---|
| Marketing | 52 px bar of frosted glass on the page's grid, so the wordmark shares the content's left edge. From the top of the page on it is the page colour at 80 % with the page blurred and saturated through it and a hairline under it, and it stays while the page scrolls; while it is over Home's black stage (§3.1) it is the stage's black with no line, in both themes, so in Light it is never a white slab on a black screen: wordmark · How it works · Instruments · Pricing · Help (the current page has a 2 px ink line; the links show from 1024 px) · Sign in · **Try an example song** (the bar's one filled control; a page's own filled controls offer the same action, `26` §1.2); signed in, "Library" replaces both. System banners sit under the bar on the page's grid | Below 1024 px: wordmark, Try an example song and Menu (the four pages and Sign in, a check on the current one); footer on the panel ground, in the caption size, with the wordmark and four columns of links (Product: How it works, Instruments, Pricing, the example song; Support: Help and, once the owner has named an address in `lib/contact.ts`, Contact as a mail link; Account; Legal: Terms, Privacy), the current one marked |
| App | From 1024 px: a 64 px bar on the Library's grid, no rule under it: the wordmark (→ Library), in Settings **‹ Back to library** in its place, as in Practice · an upload, while there is one · "Processing machine offline", only while it is · Search · **Add song** (outlined, so a page keeps its one filled control; their keys work but are not printed) · the account. Below 1024 px: 48 px with the wordmark, search and the account. Pages are `max-w-library` (1200) | From 1024 px none: Settings is in the account menu and the palette. Below that a bottom bar **Library · Add song · Settings**, Add song a plain tab like the others |
| Focus | Practice: 52 px top bar, 48 on phones, no rule under it (§3.7.1). Onboarding: the same bar with Exit (‹ Library signed in) and no step dots (§3.3) | None; ⌘K still works when signed in |
| Auth | Wordmark top left and a quiet "Try an example song" link; one centred form column (at most 400 px), no card and no panel beside it at any width | — |
| Bare | Wordmark top left; one column on the page grid that reads from the top; a system page is a plain message with one action, no card | — |

- **Why no sidebar** (2026-12-13, owner asked for Apple's guidelines as the measure): Apple keeps sidebars for many areas or a hierarchy, and points to a more compact control when there are few and the content should have the room ([Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)). The app has one home and Settings; the 232 px rail spent its width on repeating the page's three last songs. Bring one back only with more places to go.
- Every top bar is sticky. The app shell accepts a file dropped anywhere: the "Drop to add" overlay covers the window with a 2 px ink edge, an icon and the accepted formats, and opens Add song with the file.
- **Account menu** (the initials at the end of the top bar): the name with the username under it (email for a Google-only account) · Settings · Keyboard & pedal · Appearance (Dark / Light / Follow my device) · Help (How it works, Pricing, Terms, Privacy) · Sign out.
- **Command palette** (§3.12) opens from Search, ⌘K / Ctrl K anywhere in the app and focus shells, and a button on touch screens. `A` opens Add song from anywhere in the app shell (it follows the single-key switch and is ignored while typing or inside a dialog or menu).

**Route map**
| Before | After | Notes |
|---|---|---|
| `/library` | `/library` | Adds the song on the stand, This week, Worth a revisit; keeps toolbar and URL state (`?view=` is gone with the grid, s47). `?add=file|link|record` opens Add song |
| `/import`, `/import?tab=record` | Redirect to `/library?add=file` / `?add=record` | The dialog opens over the library (sheet on phones) |
| `/songs/$id/practice` | same | New `?tab=loop|mix|progress|fix`; keeps `?view`, `?loop`, `?speed` (50–100, the range of `11` §4), `?mix`, `?level` |
| `/songs/$id/edit` | same | Desktop full editor, reached from Fix → "Open full editor" |
| `/settings` → `/settings/profile` | `/settings` → `/settings/account` | |
| `/settings/profile`, `/settings/billing`, `/settings/privacy` | Redirect to `/settings/account#profile`, `#plan`, `#privacy` (query kept: `?checkout=success|cancelled`, `?confirm=delete`) | Account holds Profile, Plan, Privacy, Sign out |
| `/settings/display`, `/settings/keyboard` | same | Display & practice; Keyboard & pedal |
| — | `/settings/about` | New |
| `/start`, `/start/saved`, `/auth/*`, `/billing/$view`, `/unsupported`, `/account-deleted`, 404, error | same | `/start` is one page (s47): `?instrument`, `?level`, `?song`; `?step=` lands on it |

## 2. Key flows (happy paths and where they branch)
| Flow | Steps | Target | Branches |
|---|---|---|---|
| First session | Home → `/start` (guitar, just started and the suggested song already chosen) → **Start practising** → Play or Space → the example loops at 70 % → Felt clean → "Save your progress?" | First slowed loop ≤ 5 min, no account; two actions with the defaults (s47) | "Or bring your own song" (file, link, record) from the same page |
| Come back | Open the app → Library → **Resume at {time}** on the song on the stand | First audible pass < 10 s after opening (report) | No progress yet: the most recent song |
| Add a file | Add song (button, ⌘K, or drop) → file → analysis → **Start practising** → the song's waiting screen while it uploads and is analysed → Practice opens, complete | The wait is the analysis (`29` §8) | Warning badge, duplicate ("Open it"), cap reached, offline queue |
| Add a link | Add song → Link → paste → analysis → the waiting screen; first step "Downloading" → Practice | — | Unsupported or failed link → upload instead (`25` §4) |
| Change part | Practice → the part's name in the top bar (⋯ on phones), or `B` → another part | One action by key, two by pointer; no gap in playback | An older song: "Find the other parts" (§3.7.7) |
| Record | Add song → Record → permission → level + count-in → record → **Use this recording** | — | Permission denied |
| Practise | Practice → tap two bars (or a section chip, or `4` for four bars from here) → speed −/+ (or `Shift` + `7` for 70 %) → play → rate each pass (C / N, or the pedal: left again, right go) | Loop made in ≤ 2 actions, median < 3 s; every action confirmed ≤ 100 ms | Ladder on: speed steps up after clean passes |
| Fix an unsure spot | Fix tab (or E, or tap a "?") → J / K through spots → hear an alternative over the loop → **Use** (or "It's right") | ≤ 2 taps to an alternative | Offline: queued edits |
| Set up a pedal | ↑/↓ before setup → PedalHud "Pedal detected? Set it up" → wizard: left, right, choose what they do → test area | A pair in < 30 s | One pedal only |
| Get notified | The waiting screen → **Notify me when it's ready** (s44, deferred) → browser permission (on that click only) | — | No Web Push (not installed on iOS): button hidden; toasts and title updates remain |
| Upgrade | Lock at the point of action → upgrade sheet → mock checkout → back with Plus | 3 screens | Declined (simulated) |

## 3. Screens
Each spec lists **mockup (history) · purpose · layout · content · primary action · states · step**. Sizes are CSS px (`26` §8); copy keys are in §5.6–§5.7.

### 3.1 Home `/` (marketing) · s36, recomposed s46, rebuilt s47, redesigned 2026-12 (public pages), rebuilt 2026-12-14 as a product page
- **Purpose:** the promise in one screen and the way to the example song.
- **A product page in chapters** (rebuilt 2026-12-14, owner's direction: Apple's product pages as the pattern). Each chapter is one claim wide and one picture deep: a centred two-tone statement (the claim in ink, its second clause in the faint grey on its own line, weight 600) over what it shows. Chapters alternate between the page ground and the panel ground, and everything a chapter shows sits in a **tile**: a 28 px corner (`rounded-tile`), no line and no shadow, the ground's other grey. In Dark, Home's page ground is the stage's black (`.stage-ground`), so the hero has no seam under it and a tile is the panel's grey on black; Light keeps its own ground. There is no accent colour and no eyebrow line; the one filled pill sits beside a text link with a chevron. Saturation comes only from the product (the two hands, the stems, the piano's felt).
- **Hero:** a black stage in both themes (`data-appearance="dark"` on the section, `--stage`), filling the first screen (the viewport under the bar, at most 60rem), its text centred: the headline **"Bring any song. Practise just your part."** (the second sentence in grey; plain text), the intro, **Try an example song** (filled) beside How it works (a text link with a chevron), and a line of small print. The headline and the intro are plain text that never animates in, since one of them is the LCP element (Chrome times a fading line at the end of its fade); on arrival the two lines under them rise in, one after another. Along the foot of the hero is **the piano** (`hero-piano.tsx`, `piano-geometry.ts`): a grand piano's keyboard from the player's seat across the whole page, 88 keys at a real keyboard's proportions with the felt behind them, the lacquer fallboard that mirrors them and the rail in front, projected into one inline SVG that the server renders. It is drawn, not a photograph.
  - **It plays the example riff** on the page's clock: the piano part's notes fall down the fallboard in the two hands' colours (an unsure note is a dashed outline) and the keys they land on go down and take the hand's colour.
  - **It is not played by the visitor** (the owner's call, 2026-12-14): the keys take no pointer, touch or letter key, and no caption stands over them; the pause and the Sound switch are its only controls. A key is a lever on a pivot behind the fallboard: its front drops furthest, a white key behind the rail and a black key between the white keys, fast on the way down and slower back.
  - **It sounds only when asked** (WCAG 1.4.2): the page is silent until the visitor uses the Sound switch beside the pause. The sound is made in the browser (`piano-tone.ts`: an additive model of a struck string with stretched partials, a hammer, a two-stage decay, rendered in a worker; `piano-voice.ts` plays it through Web Audio); no audio file is downloaded (`media-src` and `connect-src` stay `'self'`). With the sound on the riff is heard too, pedalled by the bar.
  - To assistive tech the keyboard is one image whose name says what it shows.
- **The chapters**, in order: *Your part, out of the band* (**the live player**, `live-player.tsx`, as one tile: the band as stem lanes (Vocals, Guitar, Bass, Piano, Drums) where Guitar, Bass and Piano are one radio group; the chosen part playing in practice's own Notes view (`live-part.tsx`); and a transport with pause, the bar, chord and beat now, the loop, and the real speed control, which slows every picture on the page. On phones the lanes are a row of three pills, the chosen one with "Your part" under its name. The player itself is silent, and its caption says so) · *Practise the bars you can't play yet*, on the panel ground, as three tiles: **Loop them slow, then climb** (the claim beside the passes so far as a hairline list, and under both, across the tile, bars 5–8 of the tab with the playhead moving through them), **Tab that admits when it's unsure** (the fix picture) and **Hear it your way** (the Mix panel as a still) · *Made for the music stand* (the keys that run a session as large key caps in a tile, then the stand list as rows set apart by space, not lines, title beside body; the pedal row comes third, since the chapter's claim already says the hands stay put) · *How a session goes*, on the panel ground (four numbered tiles that share their rows, so the numbers, titles and texts start on the same lines: four across from 1280 px, where every title holds one line, two by two under that, one column on phones) · the close, centred at the headline size, with **Try an example song** and See pricing (a text link with a chevron) · a footnote in the caption size on the panel ground, above the footer, that says the piano and the previews play one example song and which instruments are ready. Signed-in visitors get "Open your library" in place of the guest pitch.
- **Motion rules:** a chapter arrives once, as it is scrolled to (`reveal.tsx`): each block rises 30 px as it fades in over two `--duration-slower`, staggered. Only a block still below the screen when the page becomes interactive is hidden to wait, so nothing visible ever disappears, and without scripts everything is simply there. Every moving picture has a pause (beside the piano, in the player's transport, on the loop tile; all pause together, WCAG 2.2.2). The pictures play on arrival unless the visitor asks for reduced motion, where they step a bar at a time, nothing arrives on scroll, the hero is simply there, and a piano key goes down without travel. A picture draws only while it is on screen. Fret and key flashes never exceed three a second. The instrument views load on their own, after the page.
- **Honesty gates** (the home page never promises what isn't built): unchanged; the gated claims keep their current wording in §5.7.
- **States:** signed out, signed in; LCP is the headline or the intro (≤ 2.5 s, `10` §9).

### 3.2 How it works, Instruments, Pricing, Help, Legal · s36, rebuilt s47, redesigned 2026-12 (public pages); How it works and Pricing rebuilt 2026-12-14 on Home's pattern; Instruments and Help added 2026-12-14
- **How it works** (redesigned from scratch 2026-12-14 at the owner's request; the film driven by the scroll is gone): one song in four states, to be skimmed in a minute. Nothing follows the scroll and no block waits for it to arrive. Every section is built alike: a claim at the statement size on the leading edge, two short sentences beside it (the first in ink, the second in secondary text; under it below `lg`), and one figure under both as wide as the page. **Title:** "A song goes in. / Your part comes out.", one line of lead, **Try an example song** (or Library when signed in), over a full-bleed tape of bars 5 to 8 that runs steadily to the left through a fixed line: sound on its right ("The song"), guitar tab on its left ("Your part, written out"). **1. Bring the song you want to play.** (`#how-step-1`): the three ways in (file, link, recording); the file drops onto an empty line and opens out into the whole song's waveform. **2. Every instrument gets its own track.**: the mix comes apart into five named tracks, yours plays alone, then the band without it. **3. Your part is written out for you.**: a line crosses the guitar's waveform and leaves tab behind it, the doubts marked last; links to Instruments. **It shows you where it isn't sure.**: the app's three marks at the size of a headline (Sure, no mark; Probably, dotted; Unsure, dashed with a question mark), each told in words; no accuracy figure is stated. **4. Practise the hard bars, slowly.** (`#how-step-4`): the same bars looped at 70 %, over the app's own transport with its real speed control, on the page's silent clock. It closes on "Your turn.", the same action, See pricing, and what happens to a song that is added with links to the Terms' "Your songs" and Privacy. **Loops** (`features/marketing/how/`): short (4.8 to 6.6 s a step, 20 s for the tape), quick where they move, opacity and transform only, and each starts and ends on its finished picture so the restart is not seen; but a figure is never first seen at its end: once the page's clock runs, each step's loop waits where its story begins (the empty line, the whole mix, the guitar's sound) and plays forwards from there when it comes into view. A loop waits while its figure is off the screen. The figures carry no pause button (the owner's choice, 2026-12-14): the transport's Pause in step 4 holds the page's clock and every loop with it. Under reduced motion and without scripts each figure is its finished picture. Figures are markup, so text keeps its size: a phone shows two bars, never smaller digits; each is one image with a text alternative.
- **Instruments and songs** `/instruments` (added 2026-12-14; `features/marketing/instruments.tsx`): the site's spec sheet, for the question "will it work for my instrument and my song?". A centred two-tone headline ("Your instrument. Your song."), then the section row under the bar (Parts · Piano and drums · Songs · Limits, unnumbered). **Parts:** what each of guitar, bass, piano, drums and vocals gets from one full analysis, as one table from 1024 px (its head held under the bar and the row) and one tile per part below that: where the part stands (Ready; Chords first for vocals), its stem, the chords, how the part is written out (tab; falling notes or a chord chart; drum grid; melody line), standard notation (grand staff, drum staff), the tunings recognised, and whether an example song exists. A check is "Included", an em dash "Not available" (the words are there for a screen reader); under it, that tab is for six-string guitar and four-string bass with no tuning picker, and what "Something else" gets. **Piano and drums** (`#piano-drums`; it was "Early access" until 2026-12-16, when the owner retired that label): what piano and drums get today, in the app's own terms: piano is written out and held to a stricter confidence floor (`views.yaml`), drums are behind `v1.drums`, and neither has an example song of its own (onboarding offers the guitar ones on their chords). **Songs:** a spec sheet of what can be brought (file formats and 500 MB, links, a recording, 20 minutes, Full and Lite, the checks before analysis). **Limits:** "Works best with" and "Has trouble with" as two tiles, then what happens then (the song opens on its chords and says why). It closes on **Try an example song** and a link to Help, then three numbered notes (drums' switch, vocals opening on chords, what link import depends on). Every row states what the code does; nothing on the page is a claim without a source in the code or `docs/specs`.
- **Help** `/help` (added 2026-12-14; `features/marketing/help.tsx`): how the product behaves, asked before signing up. A centred two-tone headline ("Help."), then the topic row under the bar. It opens on **the browser check**: one tile that says whether this browser can run Splitune, from the app's own probe (`lib/capabilities.ts`, the one that sends a browser to `/unsupported`, 24 §3), once the page has hydrated, beside the versions it needs (Chrome and Edge 111, Safari 16.4, Firefox 128, Samsung Internet 23). Then the questions by topic on the panel ground, the topic's name beside its questions (the list Pricing uses): Devices and browsers (phones and tablets, what an old browser gets, installing on iPhone and iPad, in-app browsers), Analysis (how long, with the measured time as a numbered note; the queue while the processing machine is offline; failures), Offline (what opens without a connection and what does not: the audio of a learner's own songs is not kept on the device), Pedals and keys (page-turner pedals, Learn this pedal, no MIDI pedals), Export and print (not built; Download my data is), Account and songs. It closes on the way to write to us when the owner has named an address (`lib/contact.ts`), otherwise on the example song alone; no address is ever invented.
- **Pricing** (rebuilt 2026-12-14 on Home's product-page pattern): the title **"Every practice tool is free."** at the headline size and its lead in the intro size, centred. Then Monthly / Yearly as one two-way switch for both paid plans, and **Free**, **Plus** and **Ultra** (added 2026-12-14, `23` §7) as three tiles side by side from 1024 px (stacked below it), the same grey, with no line and no shadow: the name with "Your plan" as a `Status`, the price at statement size, what it is for, the checklist, and the action; side by side the tiles share their rows, so the prices, the lists and the actions start on the same lines. The prices rise in again when the switch changes. The plan above the visitor's own is marked by nothing but the page's one filled control (Get Plus; Get Ultra once on Plus, with "Ultra starts today on a new billing period, in place of Plus."); the other paid action is an outline, a plan below the visitor's says "Everything in Plus is part of Ultra.", and there is no "most popular". Then, on the panel ground, the comparison under a centred two-tone statement: a table whose head (the three plan names, centred over their columns) stays under the bar while the rows scroll; what a plan includes is a check (the word "Included" is there for a screen reader), what no plan has yet is one "Coming soon" across the three columns, and a row lights on hover. Then the questions before paying under a centred statement, as one list in an 800 px column, each opening in place. The table and the list keep their hairlines: they are rows of data. In Dark the page stands on the stage's black, as Home does; the comparison and the questions arrive as they are scrolled to (`reveal.tsx`). That payments are simulated is said in the first question, not in a notice. If prices fail to load the page stays in the marketing shell with the centred title, Try again and the example song.
- **Legal:** the same ground and centred headline as the other public pages, with the last-updated date under it, over a centred 72 ch reading column; "On this page" is the section row held under the bar (the one Instruments and Help use) and marks the section being read; section heads sit one step above the body text; the date shows its year. An unknown legal page is a 404 inside the marketing shell.

### 3.3 Onboarding `/start` (focus shell) · s36, rebuilt as one page in s47
**Two actions to the first note with the defaults** (it was four): Start practising, then Play or Space. Answers and the chosen song are in the URL (`instrument`, `level`, `song`); old `?step=` links land on the same page.

- **The page** (h1 "Your first song"; Exit → Home for visitors, ‹ Library signed in; no step dots):
  1. **What do you play?** Tiles for Guitar, Bass, Piano, Drums, Vocals and Something else (three across on phones, six from `sm`), Guitar chosen by default. Every one can be chosen (2026-12-16, the owner's call): an instrument without example songs of its own (piano, drums, vocals) is offered the guitar ones opened on their chords, as Something else is.
  2. **How long have you played?** `ChoiceRow`s, "Just started" chosen by default (sets the defaults of `13` §1).
  3. **The example songs** as `ChoiceRow`s, the suggested one first, labelled "Suggested" and chosen; a song picked by hand stays picked. If the examples fail to load the message says what that means and offers Retry.
  4. **Or bring your own song:** three rows (upload a file, paste a link, record). Visitors are sent to sign up and on to `/library?add=file|link|record`; signed-in learners go straight there.
  5. A sticky bottom bar with the one filled control, **Start practising**, and what it will do ("guitar rhythm · bars 3–6 at 70 %").
- **"Where's your screen?" is no longer a step:** the reading distance starts from the device and is changed in Display and reading (§3.7.4, §3.9).
- **The guide** in the example's practice screen is one quiet line at a time in the page's flow, first above the song map, never over the notation, the transport or a control: what will play ("… Press Play or Space to start.", with "Change song" back to `/start`), then the loop line ("We've looped bars 5–8 at 70 %. Play along."), then the pass line, then "Save progress" after the sheet was dismissed. Each line has "Got it" (`Esc`); a dismissed line stays away.
- **Save** (after the first completed pass, never mid-pass): "Save your progress?" with the sign-up form, a centred dialog from 640 px and a bottom sheet on phones; "Not now" keeps practising.
- **Saved** `/start/saved`: the saved song as a row with "Keep practising"; a failed claim offers Try again as the one filled control; with nothing to claim it says "You're signed in" and that there was no practice on this device to save.

### 3.4 Auth `/auth/*` (auth shell) — `SignIn.dc.html` · s36
Username and password only (`25` §1).
- **Layout (s46):** a single centred column (at most 400 px) on the plain page, no card and no showcase panel. The username and password fields are 52 px tall, a step above the 44 px browse control.
- **Sign in:** h1 "Sign in" · "Welcome back. Enter your username and password." · Username · Password (error under the field with an icon: `auth.wrong_credentials`, which marks both fields; focus moves to the first field with an error) · **Sign in** (primary, 48, full width; it keeps its fill and label while it works) · Continue with Google directly under it as an outline button of the same size (only when configured; no "or" divider) · a hairline · "New to Splitune? No email needed." over **Create an account** (outline, 48, full width) · at the foot of the page "By continuing, you agree to our Terms and Privacy policy." The column rises in once.
- **Create an account:** the same layout ("Pick a username and a password. No email needed.", hints, `auth.username_taken`; "Already have an account?" over **Sign in**).
- **Showcase:** removed in s46 (its `auth.showcase_*` keys are retired, §5.7).
- Both continue at `?next=` (same-origin paths only).

### 3.5 Library `/library` (app shell, home) · s34, s39 (progress data), rebuilt 2026-12-13
One column at `max-w-library` (1200 px). **Colour means playable:** the songs' covers are the only colour on the page, and a song that can't be played yet is drawn in grey, as a row instead of a cover. Nothing has a border or a shadow. The page answers one question first, "where was I?", and says each thing once.

1. **h1 "Library"** with **This week** beside it (under it on phones): "{time} this week" over what it came to ("23 clean passes · +10 % on Chorus riff"; a figure of nothing is left out) and a bar per day whose height is that day's minutes. No streak count, no missed-day wording; absent when no day of the last seven was practised.
2. **The song on the stand** (`LeadSong`, named "Pick up where you left off" for assistive tech): the playable song opened last, on the page's one `--panel` surface at the dialog radius. Its **cover** (288 px from 1024 px, 208 px from 640 px, 96 px on phones); the title (h2, `text-display`); "{artist} · {part} · yesterday, 24 min" and, only when it is less than ready or being analysed again, its state in words; its **waveform**; **Resume at {time}**, the page's one filled control; and the notes ("Chorus riff, bars 25–28", "Ladder at 75 % → 100 %", "Best clean 85 %", the last session's first clean pass). The panel takes the colour of the song's still (`.song-light`: the still blurred and blended as colour alone, so the panel keeps its own lightness and the words their contrast over any picture; none under increased contrast or forced colours).
3. **The waveform is where to start from** (`StartPoint`): a slider named "Where to start" ("1:04 of 3:50"), opening at the place the learner stopped, ink before the playhead and grey after it, the clip being worked on as a bracket over its bars. Press, drag or use the arrow keys and the button follows ("Start from 2:10"); a mouse over it names the time under the pointer; a press within about 1 % of the old place means exactly that place, which keeps a dot; Enter starts. The place travels as `?at={seconds}` to Practice, which starts there and leaves the saved clip unselected when the place is outside it.
4. **Worth a revisit:** up to three clips side by side (the song's cover at 64 px, the clip, "{song} · 6 days ago · best 65 %"), each opening Practice on its bars; hidden on phones.
5. **Songs that can't be played yet** are hairline rows (`SongRow`) in two lists, **Needs you** then **Getting ready**, side by side from 1024 px when there are both: a 56 px grey cover, the title, the state as a `Status` glyph and words, one line that explains it (always whole), at most one action (Try again, Re-create stems; on phones on its own line under the words) and the ⋯ menu. A song being analysed names its stage and the time left ("Isolating your part", "About 3 min left") and fills a 2 px ink line along the row's foot. Nothing says "3/8".
6. **Ready to practise** is the shelf: square **covers** (`SongTile`), five across from 1280 px (four while the shelf has three songs or fewer, so a small library has large covers), four from 1024 px, three from 640 px, two on phones; under each the title (two lines at most) and "{artist} · {part}" with "· {n} parts" once an analysis has found more than one (`LibrarySong.parts`, s51). A song that is simply ready says nothing more; Chords only, Partial and "being analysed again" (`29` §6, "Finding the other parts. You can keep practising.") say so under the title. The whole entry opens Practice. In the default order and unfiltered the shelf leaves out the song on the stand, which would be its first.
7. **A cover** (`SongCover`) is always a square, at the cover radius: the **still of the video** the song was added from, cut to its middle (a YouTube link in `source_url`; `i.ytimg.com`, the one image host the CSP allows; the 480 px still at once, the 1280 px one over it where it is drawn large or the display is dense; decorative, `alt=""`); without one, the song's **waveform wrapped round its instrument** like a record's groove, in ink as far as the learner got; before the song was ever decoded, the bare groove. The still is the only place the app shows a picture it did not make; its colour is the song's, not the interface's.
8. **The waveform** is `songs.waveform`: 96 loudness levels (0–100 of the loudest slice, from RMS) that the practice screen sends once it has decoded the audio (your part once its stem is in, the song before that; `songs.update`). It is null until the song has been opened once on some device (the stand then has no slider); a visitor's example song sends none.
9. **A song's menu** (`SongMenu`) is the same everywhere: from its ⋯ button (always there on touch; on a cover it shows on hover and focus) or by right-clicking anywhere on the song, where it opens under the pointer (Shift keeps the browser's own): Practise from the start, Rename, Analyse again / Analyse with stems + tab (neither while one runs), Delete song.
10. **The shelf ends with the place for the next song:** a dashed `--edge` square, "Add a song" and "Drop a file anywhere on this page, paste a link, or record it."; a band across the page when the shelf has no songs. A filtered view, or a page with more songs to load, has none.
11. **Toolbar:** instrument pills, the title filter, "Show: …" as its own menu that names the active filter, and Sort; a choice in either menu closes it. One row from 1280 px, two below, three on phones. It appears from seven songs, or while a filter is on. The instrument choices are the parts the library's songs have (a song counts for every part it has, `29` §5; all of them while more songs can load or a filter is on); one instrument alone shows no pills. All of it stays in the URL; 24 per page with "Show more". A new filter keeps the songs on screen until its own arrive.
- **Motion** (`26` §10): the first visit draws the waveform in from the left and the covers rise in, once per visit to the app. When songs are sorted, filtered, added or become ready, each cover and caption travels to its new place (a grey row's cover grows into the shelf's). Opening a song brings its cover towards the learner while the waveform travels to the song map's place in Practice; coming back plays it the other way. Browsers without view transition types cross-fade; under reduced motion nothing moves.
- **States:** the skeleton matches the final layout (the stand with its cover, waveform and button, a heading, ten covers); the load error and "no results" say what to do; a rename's toast names the new title and offers Undo; the worker-offline line shows when songs are queued; offline, songs that need the server are grey and say "Needs connection". §4.
- Not built: a song's sections and clips drawn on its waveform (sections arrive with s41b).

### 3.6 Add song (was Import) · s34, rebuilt s47
- **Container:** one block-scrolling column. A dialog on desktop (max 640), a full-screen sheet on phones. Header "Add a song" with "We work out every part. It opens when the analysis has finished." and Close. Opens from Add song (`A` anywhere in the app shell), ⌘K, `?add=`, `/import`, or a dropped file. Focus starts on the chosen tab.
- **Tabs** File · Link · Record (the last one used is remembered).
- **File:** before a pick, the drop zone. After it, the file unboxed: name, "7.4 MB · 3:12", Remove, the waveform preview; warnings that don't block as a glyph and words ("Sounds like a live recording. Separation may be rougher."); blocking problems inline with "Choose another file"; the duplicate notice with **Open it** / Add anyway. Then **Title** and **Artist (optional)**.
- **Link:** the field with Paste; the error shows inline on blur and on submit; "Also download the video" as a switch row with its cost hint; the hint about sites and length.
- **Record:** the explainer before the browser's prompt; then the timer and the input level, unboxed, `R` to start and stop, Count-in and Click switches; the take reviewed as a waveform with Play and Record again. A browser that can't record offers "Use a file" and "Paste a link".
- **Analysis** is a pair of `ChoiceRow`s. There is no part question (s51, `29` §6): a new song starts on the learner's own instrument (Settings → Account) and the analysis works out every part. Hand is the profile's setting (Settings → Display & practice). A used-up allowance says "Unavailable" with the reason right under it.
- **Submit is never disabled in advance.** Pressed too early it says what is missing beside the cause and moves focus there (the link field, the drop zone, the file's way out, the allowance, Record).
- **Footer:** "What works best?" · Cancel · **Start practising** ("Use this recording" on Record, "Add and analyse" on Link). Phones show only the primary, full width.
- **States:** cap reached (the limit, the reset date, See Plus; Lite still offered), Welcome available, offline (queues), unsupported or too long; an upload continues after the dialog closes, shown by the upload link in the shell as a `Status`.

### 3.7 Practice `/songs/$songId/practice` (focus shell)
Behaviour per `12`; this section fixes regions, sizes, states and copy. Steps: s35 (core), s37 (Loop/ladder), s38 (Fix), s39 (Progress), s40b (Mix), s41b (sections), s42 (beat pulse), s43 (phone, Stand view, pedal wizard), s51 (parts, the waiting screen). Rebuilt in s47: the screen is the music and one transport (§3.7.1), and the mockup names below are history. Redesigned 2026-12 (practice redesign): the music from edge to edge with its chords as type at its head (the read deck), and one floating island at the foot that holds the song map and the transport (the play deck).

#### 3.7.1 Regions (wide: 1024 px and up)
```
┌ Top bar 52 ─────────────────────────────────────────────────────────────────────────────┐
│ ‹ Library │ Title / "Artist · A minor · 96 BPM"    Guitar ▾   (Tab) Notes Chords     (? Auto-transcribed · 6 unsure) Aa ⋯ │
├ Notation (edge to edge) ─────────────────────────────────────┬ Tools panel 340 (closed) ─┐
│ Am ▁▁▁   → F  Next · in 2 beats      (the chord line, where   │ Loop  Mix  Progress  Fix  │
│ ⌐ Loop · bars 25–28 ¬                 the paper needs one)    │                           │
│ TAB  F        C         G         Am?                        │  (the open tab)           │
│      four bars a system, the loop drawn on the score         │                           │
│ key row 36: [3] unsure · [5] probably · [0] sounding    Tap two bars to loop    As played ▾ └───────────┘
│ ╭ Play deck (an island, 12 px in from the edges) ────────────────────────────────────────╮ │
│ │ 26.3 / 92   [Intro][Verse 1]… waveform · loop band · now-line              1:04 / 3:50 │ │
│ │ (⟳ Loop · bars 25–28)            ⟲  ⏮  ▶  ⏭            (− 75 % +)   I ♪  Tools  🔊   │ │
│ ╰────────────────────────────────────────────────────────────────────────────────────────╯ │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```
The screen is two decks. The **read deck** is the music from edge to edge, with its chords as type at its head. The **play deck** is the one island of the screen: the song map and the transport in a raised, rounded panel that floats 12 px in from the edges at the foot. The four things done most while playing (back a bar, Play, the loop, slower) are all there, and nothing else takes height unless it is asked for. While the song plays untouched for 2.5 s the chrome steps back: the top bar, the deck's helpers (Count-in, Click, Tools, volume) and the paper's rare controls (piano's Hands and options, Level and Capo, the loop hint) fade out, as a video's controls do; never Play, the loop, the speed, the song map or anything that is read. Any pointer movement, key, touch or wheel brings them back at once; they also come back under the pointer or the keyboard's focus and stay while a menu of their own is open. On a touch screen the first tap only wakes them, so nothing unseen is pressed. Nothing leaves with an open panel or popover, in Fix mode, while a pass is being asked about, or under increased contrast.

- **Top bar (52, no rule under it):** "‹ Library" (quiet; "Exit" for visitors) · title (`text-label`) over the part line (`text-caption`, muted): "{artist} · {part} · {key} · {bpm} BPM" (key spelled in the song's own key; the part is left out when the part switcher names it) · centred: the **part switcher** (§3.7.7) and the **view switch** (pills; the chosen one's ink edge slides to the new choice; per instrument §3.7.5; shown when a notation and chords both exist) · **legend chip** ("?" in a dashed box + "Auto-transcribed · {n} unsure"; the box alone under 1024 px, so the title keeps its room) · Display ("Display and reading", `Aa`) · More (⋯: Keyboard shortcuts, Open full editor (desktop, signed in), Keyboard & pedal settings, the song's actions). Every control is quiet at rest, so the music keeps the ink.
- **Song map (the top of the play deck):** between the bar readout ("26.3 / 92") and the clock ("1:04 / 3:50"), which are both always shown from 1024 px and are not controls; section chips over the overview (s41b; a tap loops that section; the looped section's chip carries a 2 px ink line; absent when there are no sections), the overview (your part's waveform, or the song's without stems; unplayed / played / in-loop bars; loop band with draggable edges and keyboard nudging; now-line), and the ruler only when there are no sections. A tap seeks to the bar's start.
- **Notation, edge to edge:** as many bars a system as fit legibly in the pane, one to four (about 11 digit heights a bar: four on a wide desktop, three at 1024 px, two beside a docked panel or on an upright tablet, one on a phone, fewer at the stand's reading sizes); no blank band above the first system beyond the room every system keeps for the loop bracket; bar numbers follow the song's own count; chord names sit over the tab; rhythm stems under it; the bar playing has a 2 px ink line under it; the sounding digit is inverted; the loop is drawn on the score as a bracket with its badge "Loop · bars 25–28". Unsure is a dashed box with "?", probably a dotted edge, digits always ink (`26` §5). Tap two bars to loop them (the same bar twice for one bar).
- **Key row (36, under the notation):** samples of the marks drawn as the notation draws them ("unsure", "probably", "sounding"), the loop hint with its key ("Tap two bars to loop · `4` loops four bars from here"; fine pointers from 1024 px), and Level and Capo ("As played ▾"). The key and pedal confirmation shows here (§3.7.4).
- **Chord line (the head of the read deck):** only where the paper needs one: the current and next chord for the lanes views, piano's keyboard, the vocal phrases. The Tab view has none, because the chords are over the tab. The current chord is type at the reading size with no box or wash; a 2 px line under it runs out as the next chord comes, and at the change Next glides to Now's place and grows to its size while the names behind close up (the hand-off, `26` §10; instant under reduced motion). Piano's Hands (Both · Left · Right) and its options stand at the line's end, beside the paper they change.
- **Transport (72, the foot of the play deck), three zones:** left, the **loop capsule**: with no loop, "Loop" (opens the Loop tab) and **1 · 2 · 4 · 8 bars**, each of which loops that many bars from the bar that is playing in one press, as its number key does; with a loop, the Loop on/off switch `L` and the loop's name ("Loop · bars 25–28 · Count-in 1 bar"; it opens the Loop tab) in one capsule whose edge is ink while the loop is on; the pass question takes the zone after a pass (§3.7.4); the pedal's two sides follow once a pedal has been pressed (from 1536 px). Centre, on the screen's centre line: Restart `R` ("Restart loop" while looping, else "From the top") · Previous bar `←` · **Play/Pause** `Space` (64, the one filled circle; its mark morphs between the triangle and the bars) · Next bar `→`. Right: the speed capsule (− `,` · readout "75 %" over "72 BPM", `S` opens its panel on the typed field · + `.`), then the helpers that step back while playing: Count-in `I` · Click · **Tools** `X` · volume. Every control is a 48 px circle or pill with no key printed on it; a control that is unavailable is faint text in a dashed edge (never the solid ring of "on") and says why to assistive technology ("after the beat is found"). Space and Enter press a control only when the keyboard put focus on it; after a click or tap they stay Play. Before the first downbeat the bar readout reads "–", never a bar 0. The key and pedal confirmation shows just above the deck.
- **Tools panel (340):** tabs Loop · Mix · Progress · Fix (§3.7.4). **Closed by default.** From 1180 px it docks beside the notation as an island like the deck (rounded, 12 px in from the right edge, arriving through a short slide and fade); below that it is a drawer from the right that stops above the transport. It remembers the last tab per device; `?tab=` opens one. `X` opens it on Mix and closes it.
- **Width:** from 1180 px the panel docks; 1024–1179 the panel is a drawer; under 1024 px, on any pointer, the transport stacks (§3.7.2). Nothing overlaps or leaves the screen at any width from 320 px.

#### 3.7.2 Other layouts
| Layout | When | Arrangement |
|---|---|---|
| **Phone** | ≤ 640 wide (any pointer), or a touch screen ≤ 640 tall | Top bar 48 (back, the view tabs, Display, ⋯; the title is read out, and Search and the parts are in ⋯, §3.7.7) · notation at one bar a system · the play deck (8 px in from the edges): the song map (compact) over the transport in three rows: a **status row** (52: the loop line "Loop · bars 25–28", which opens the Loop tab, with 1 · 2 · 4 · 8 beside it while there is no loop; the pass question takes its place after a pass; the key and pedal confirmation shows at its end), then Loop · Count-in · speed − "75 %" +, then **Tools** · Previous bar · **Play 64** · Next bar · Restart. No key caps at this width; nothing overflows at 375 px and every control is at least 44 px. Narrower than the bar's controls need (three view tabs need 363 px), the view tabs scroll sideways in their own place, so the bar and ⋯ stay within the screen down to 320 px |
| Phone **Chords** view (glance) | Phone portrait with the Chords view chosen and chords present | The current chord, the beats and the next chords at the reading sizes, in place of the notation. Tab is the default view on every layout (s47) |
| Phone **Tools** sheet | Tools button, the loop line, `X` | A bottom sheet (at most 60 % of the height) that stops above the transport's status row, so Play, the pass question and the key and pedal confirmation stay in view; the same four tabs; Mix opens on the mini-mixer with "All {n} stems". Keys and the pedal keep working while it is open |
| Tablet, and windows 641–1023 wide | Coarse pointer with the shortest side > 640; any window under 1024 px | The panel is a drawer from the right. Under 1024 px the transport is the phone's three rows, centred at most 576 px wide, with the Click and volume added to the bottom row (Tools · Click · Previous bar · **Play** · Next bar · Restart · volume); from 1024 px it is the single row. At the stand, the reading sizes of `26` §6 apply |
| With video (URL import) | The song has a downloaded video | Floating player over the notation's bottom right, closed by default, opened from ⋯ (Larger / Smaller / Hide) |
| `stage` appearance | Stored `stage` | The layout of the device at no less than Music-stand sizes (`26` §2) |

#### 3.7.3 A song arrives: the waiting screen (`29` §6) · s51, rebuilt in step 54
A song shows only its progress until its analysis has finished, then opens complete. This replaces the progressive states of s35–s47 (the screen that opened on local audio and filled in stage by stage, with the part question, "Pick another" and "What works now"); their copy is retired in §5.7. Step 54 (2026-12-13) rebuilt the screen around the song instead of the pipeline: what the learner watches is the song coming apart into its instruments, and the same lanes are then the parts to choose from (§3.7.8).

- **When:** the song's only analysis is queued or running, or its upload is still on its way to one. A song that already has a finished analysis never shows it (§3.7.7, older songs; Analyse again).
- **What is mounted:** the focus shell with "‹ Library", and the arrival screen. No practice region: no transport, song map, notation, chords, mixer or tools panel, no audio engine, and no request for a stem or the source audio. It reads three small documents as they appear, for what it says about the song: the beats (tempo and metre), the chords (key) and the presence (where each instrument plays).
- **Content,** one column (at most 960 px) from the top of the page, no card:
  1. **The song:** its cover (grey until the song can be played, `26` §11), the title (h1, `text-hero`; `text-display` on phones) and under it one line of what is known so far, each fact rising in as it is found: the artist · the length · "100 BPM" · the metre · the key. Never "Untitled" beside a name the app has.
  2. What needs the learner, if anything: an interrupted upload ("Choose the file"), a failed upload with Retry. While the file is still uploading, "Uploading 42 %" as a `Status`.
  3. "Processing machine offline. Your song is queued and starts automatically." when it applies; no time is promised then.
  4. **The step working now,** in words (h2: "Separating the instruments"), with the time left on the same line ("about 2–4 min left"), the one ink bar under it (`role="progressbar"`, named by the heading, `aria-valuetext` = the running step) and the step's detail line ("Every instrument on its own", "2 of 5 parts done").
  5. **The lanes.** Before separation the song is one ink line across the column, taking one line's room: still until the analysis is listening, then moving as sound. While the processing machine is off nothing is being worked on, so no line moves. When separation starts the line comes apart into a lane per instrument (guitar, bass, piano, drums, vocals, in mixer order), each taking its stem's colour (`26` §4.4) with the instrument's drawing and name beside it, one after another. A lane then says how far its own part is, in words and a glyph beside it: while its stem is being pulled out the line keeps moving; when the stem is known the lane draws where the instrument plays (hollow marks along the song's length, read out as "Plays through most of the song" / "about half" / "in places"); **Transcribing** (a turning ring) while its notes are written; **Ready** (a check that draws once; the marks fill); **Not in this song** (a dashed line, the name faint) for a part the song doesn't have, which is not a failure. A Lite song is never taken apart and stays one line.
  6. "You can leave this page. The analysis keeps going." · **Show every step** (quiet; a disclosure, closed by default, that lists the steps as a `StageList`: a glyph, the name, a detail line while it runs and its status in words: "Done", "~3 min", "Waiting") · **Back to the library** (outline).
- **Motion** (`26` §7, tokens only): the lanes part on the glide token with the stagger; facts, the heading and a lane's marks arrive once. Only changes animate: a page opened part-way shows what is already there without replaying it. Under reduced motion every change is instant and the lines are still.
- **The steps of a Full analysis:** Downloading (links) · Reading the audio · Finding the beat · Listening for instruments · **Separating the instruments** ("Every instrument on its own") · Preparing the stems · Working out the chords · **Transcribing the parts** · Building the tab. The transcriptions of every part are one row, running from the first that starts until the last has finished ("2 of 5 parts done"), so the list keeps one length whatever the song has and fits a phone. A part that isn't in the song is not a failure.
- **ETA:** weighted by typical stage times (separation the largest share); a padded range when uncertain ("about 3–5 min"); it changes only when a stage finishes and never sits at 99 %; hidden if a remaining stage has no timing yet.
- **Announcements:** the polite live region says each stage milestone once, then "Analysis finished".
- **The move on** happens once, when the analysis is `done` or `partial`, in the same document without a reload. A song with two or more parts that has never been practised goes to the part picker (§3.7.8), which is this screen with its lanes become choices. Otherwise the practice screen takes its place, opened on the song's current part (or, if the analysis found that part absent, on the first part it has in mixer order, said once: "No piano in this song. Showing guitar."). A partial analysis opens with its banners.
- **Failed or stopped:** the practice screen as before s51, with the failure message in the notation's place (§3.11): what happened, that it used no analysis, **Try again** or Choose another file, and Back to the library. The song's own audio still plays there.
- **Soft failures** leave a usable partial song with the reason in plain words and two choices (Retry · "Practise with chords").
- **Example songs** are analysed already and open at once.

#### 3.7.4 Inspector tabs and overlays
- **Loop** (s35, ladder s37, rebuilt s47; `PanelSection`s divided by hairlines, no cards): a heading with the bars and the best pass, and the loop switch (`L`); **From bar** / **To bar** steppers; length buttons **1 · 2 · 4 · 8** (the current length has the ink edge) with **÷2** and **×2**; **Earlier** and **Next phrase** move the loop by its own length (`⇧←` / `⇧→`); "Fine-tune edges" with the sixteenth-note nudges. **Speed ladder** as a section: the switch, the rungs (done rungs ink-filled, the current one a 2 px ink edge), the summary sentence and what the pass being played does (wording as in s37), and the chips **Start**, **Goal**, **Step**, **{n} clean passes**, **More**, each opening a stepper. Rest (None · 1 beat · 1 bar), Count-in (Off · 1 bar · 2 bars, `I`), and the switch "Ask how each pass went before the next" (`C` / `N`). **Saved clips** are rows, the one playing marked by the ink edge, with a ⋯ menu for Rename and Delete (Undo toasts, no confirm dialog); "Save this loop". Before the beat is found: "Bar loops are ready once the beat is found." Clear loop at the bottom.
- **Mix** (s35, s40b, rebuilt s47): presets as rows with a check (**Your part loud** · **Minus-one** · **Original** · **Rhythm only**, the last only when both stems exist); stem rows in mixer order, "Your part" (the part on screen, s51) first as a plain label; on a song that doesn't have the part every stem is a plain row and only **Original** and **Rhythm only** are offered (`29` §6); "Rough" as a `Status`; each row has a 4 px stem-colour rule beside the name, inverted **M** and **S** toggles at 48 px, a fader and a readout in words ("+6 dB", "Muted", "−6 dB · solo"); **solo dims the other stems and their readout says "Not heard"**. **Helpers** as switch rows: Click (level + switch), Hear the chords; the **master volume**, so phones reach it; Reset mix · "Use as default for {part}". Waiting for stems and stems removed each show a `Status`. A changed mix puts a dot on the tab. The phone sheet opens on the mini-mixer (preset pills, your part and Band with M **and S**, the Click switch, "All {n} stems").
- **Progress** (s39, rebuilt s47, lazy): the clip's name and bars; **today as three `Stat`s** (cold start today · clean passes · minutes); **Last 30 days** as a section, not a box, with the chart (solid ink: best clean pass of the session; dashed with square markers: the first clean pass, cold) and its text alternative; **Sessions** as rows ("Today · 18 min · 14 passes · best 60 %"); the **Warm up with yesterday's hard bars** button on the first session after a day away; the **Weekly goal** switch row "Optional. No streaks, no reminders unless you ask." With no clip selected: the song's clips with their best clean tempo, each row looping it. With passes but no clean one yet: "Mark a pass as Felt clean to see your progress here."
- **Fix** (s38, rebuilt s47): choosing the tab (or `E`, `J`, `K`, or tapping a "?") enters **Fix mode** where the panel docks. The top bar's centre becomes one line, a glyph and "Fixing · every change saves as you go", with Undo and Redo together and **Done** (outline, `Esc`). Unsure marks stay ink with a dashed edge and "?", probably a dotted edge, edited an underline; the selected chip has the ink edge and no wash. The tab: **Spot 2 of 6 · bar 27–28** with previous / next (`K` / `J`); the spot's own section comes first and carries the suggested fix, which **`Y` accepts** (the first alternative, otherwise "It's right"); **chord section** (the guess, "Other likely chords" rows with "Hear … over the loop" and **Use**, outline, so Play is the only filled control; the chord field with a visible label and hint; "Split at beat 3"); **note section** (the note, "or play it as" alternatives, String and Fret steppers, Length, **It's right**, Delete note in the destructive style, Report wrong); **beat fixes** (Half tempo · Double tempo · Move downbeat); **Your edits** with Revert and the "Show original" switch. The pickup is named "Pickup · chord" / "Pickup · note n". The key line under the notation shows ink samples and `J` / `K` / `Y`. Dock in Fix mode: Play, the bars, **Listen to: Original · Your part · Tab synth · Both** (ink edges), speed − / + with `,` / `.`. Toast "Edit saved · bar 31, string 3 → fret 2" + Undo, always above the dock. **Touch layouts** fix in the **editor sheet**: non-modal, above the transport, at most 40 % of the height (25rem at the side on a tablet in landscape), taking its room from the stage so the bar being fixed stays in view (the score scrolls it into what is left), with the queue's ‹ › and a visible Close; `E` opens it on the bar playing, `J` / `K` open it on the first unsure spot and then walk the same queue. The copy says "Your fixes are saved for this song" and never implies the model learns from them.
- **Display and reading** (Aa): three hairline groups. **Appearance** (Dark · Light · Follow my device); **Reading** (Where is your screen?: Automatic · Desk · Music stand · Floor; Reading size; Hyperlegible font); **Notation** (Show uncertainty, `U`; Notation follows the music: Page by page · Scrolling · Off; Playhead: Line · Block · Bar; Reduce motion). It fits a 375 px screen. The same controls as Settings → Display & practice.
- **Legend popover** (`26` §5), **Level & capo popover**, **Piano options**, **Melody options**: as today, restyled.
- **Key and pedal confirmation (PedalHud):** one quiet line on `--raised` with a hairline, ≤ 100 ms after the press: "{source} · {action}" ("Key 4 · Loop bars 5–8", "Right pedal · Play", "Key , · Speed 70 %"); 1.2 s; announced politely. It is beside the music and never over it: on the key row just above the single-row transport, and at the end of the status row when the transport is stacked. It ignores the pointer, except "Pedal detected? Set it up", which links to the pedal setup and stays 5 s.
- **Pass question:** after a pass while a loop is active and "Ask how each pass went" is on, the loop's place in the transport (the status row when stacked) asks "Pass {n} at {speed} — how was it?" with **Not yet** `N` and **Felt clean** `C`, in the pedal's order (left again, right go), both outline buttons at 48 px. Nothing floats over the music, and it leaves with the next pass.
- **Count-in:** the beat number at display size in the ink, centred on the notation on `--raised` with a hairline, with "Count-in · beat 3 of 4" under it; a static number under reduced motion. It is the one thing that may sit over the music, and only while it counts.
- **Shortcuts overlay** (`?` on desktop; in ⋯ on every layout, phones included): every key of §3.7.6, grouped and shown as key caps, and one "Set up a pedal" link to Settings → Keyboard & pedal (it replaces a "Learn" button per row).

#### 3.7.5 Instruments
| Instrument | View switch (default first) | Over or beside the notation (s47: there is no Now column; chords sit over the tab, and a strip shows only where the paper needs one) | Inspector notes | Mockup |
|---|---|---|---|---|
| Guitar | Tab · Notes · Chords | Chord + shape, Level and Capo | — | `Main.dc.html`, `Practice-Mix.dc.html` (Chords: a "Shapes in this song" row of chord boxes, Level Simple / As played, "Capo none · sounds in A minor", the chord sheet with section names and bar ranges at the left, four bars a line, beat slashes, the current beat's slash in the ink) |
| Bass | Tab · Notes · Chords | Chord, Level (Root notes / As played) | — | — |
| Piano | Chart · Notes · Staff, plus a **Hands** segmented control (Both · Left · Right; the other hand drawn at 45 %, audio unchanged) | Above the roll: "Now · bar 6" + chord 40 + beats + "Next · in 3 beats" + chord; legend "L left hand · R right hand (quiet)" | **Wait for me** (MIDI keyboard badge; V5) in the dock where Web MIDI exists | `Practice-Piano.dc.html` |
| Drums | Grid · Staff · Chords, plus **Level** (Main groove · Simplified · As played) in the top bar | Above the grid: "Bar 10" + "2 e &" (40, tabular figures) + beats 22; the letter key line | Mix: today the drum stem and the band; per-drum channels ("Kick only", "Drums minus snare") and "Focus the lane I'm learning" need deeper separation and are later scope (not s32–s45). The hint card "Both feet busy? Start and stop with a MIDI pad or the space bar, and turn on 2 bars of count-in." | `Practice-Drums.dc.html` |
| Vocals | Melody · Chords | The phrase strip (as built) | — | — |
| Something else | Chords | Chord | — | — |

#### 3.7.6 Keys and pedal (s47)
Every practice action has a key, listed in the shortcuts overlay (the transport's tooltips name theirs too; the screen prints none), and every press is confirmed in words (§3.7.4). The behaviour is `12` §8; this is what the screen shows.

| Key | Does | Printed on |
|---|---|---|
| `Space`, `Enter` | Play / pause | Play |
| `←` / `→` | Restart the loop, or back a bar / next bar | Previous bar, Next bar |
| `R`, `Home` | From the top (of the loop while one is on) | Restart |
| `1` `2` `4` `8` | Loop that many bars from the bar playing | the key row's hint (`4`) |
| `L` | Loop on / off (no loop yet: the hint on how to pick bars) | Loop |
| `Shift` + `←` / `→` | Move the loop back / forward by its own length | Loop tab |
| `,` / `.` | Slower / faster by 5 % (`Shift`: 1 %) | − and + |
| `Shift` + `5` … `0` | Speed 50 … 90 %, 100 % | the speed panel's presets |
| `S` | Open the speed panel on its typed field: `S`, a number, `Enter` | the speed readout |
| `I` | Count-in: off, 1 bar, 2 bars | Count-in |
| `T` | Click (metronome) on / off | Click |
| `C` / `N` | Felt clean / Not yet | the pass question |
| `M` | Mute your part | Mix tab |
| `X` | Open the tools on Mix, or close them | Tools |
| `V` | Next view (Tab, Notes, Chords) | the view tabs |
| `B` | Next part (§3.7.7); a song with one part says so | the part switcher |
| `U` | Show or hide the uncertainty marks | Display |
| `J` / `K` | Next / previous unsure spot (enters Fix) | Fix tab |
| `E` | Fix the bar playing | Fix tab |
| `Y` | Accept the suggested fix, or "It's right" | Fix tab |
| `[` / `]`, `P` | Previous / next phrase, the phrase's first note (vocals) | the phrase strip |
| `?` | The shortcuts overlay (desktop) | ⋯ |
| `⌘K` / `Ctrl K` | Command palette | search |

- **The pedal has two sides and one rule: left means again, right means go.** Out of the box `PageUp` is the left side and `PageDown` the right (AirTurn mode 3); Settings → Keyboard & pedal learns any other key for either side. What "again" and "go" are follows the moment, and the transport says so once a pedal has been pressed (from 1536 px):

| Moment | Left (again) | Right (go) |
|---|---|---|
| Playing or paused | Restart the loop / back a bar | Play / pause |
| The pass question is up | Not yet | Felt clean |
| Fix mode | Previous unsure spot | Next unsure spot |

- `↑` / `↓` never change speed: until a pedal is set up they show "Pedal detected? Set it up".
- Keys act while a popup that belongs to practice is open (the tools sheet, the bar editor); any other popup, and any text field, owns its keys.
- With single-key shortcuts off (WCAG 2.1.4), letters, digits and `Shift` + digit are inert; `Space`, `Enter`, `Home`, the arrows, `PageUp` / `PageDown` and learned keys keep working.

#### 3.7.7 Parts (`29` §6) · s51
A song analysed once has every part the analysis found. The learner moves between them on the practice screen; nothing is analysed again.

- **Where:** in the top bar, left of the view tabs (the views are the part's): a quiet control named for the part being practised, "Guitar ▾" (accessible name "Part: Guitar"); its key is `B`. With the switcher in the bar the meta line under the title leaves the part out. It fits at 1180 px beside the title, the view tabs and the bar's own controls.
- **The menu** (`DropdownMenu`): the label "Parts in this song"; the present parts in one fixed order (guitar, bass, piano, drums, vocals) as radio items, the current one with a **check** (never colour alone); a part that opens on its chords says **Chords only** in words under its name; then one quiet line for the parts the analysis looked for and did not find, "No piano or drums in this song". Absent parts are not listed and no part is ever "getting ready": the screen exists only when every part is done.
- **Phones:** the 48 px bar has no room for a fifth control at 375 px. The parts are the first rows of the ⋯ panel instead: the same label, the parts as `ChoiceRow`s in their list form (the chosen one has the ink edge and a check), "Chords only", the absent line, and "Find the other parts" where it applies.
- **One part:** a song with one present part and nothing to find shows no switcher; the part stays in the meta line. A Lite song shows none.
- **Switching** changes the notation and its views, the level and capo tools, "Your part" in the mixer and the part's own view and mix. It keeps the position and the play state, the speed, the loop and every clip. The audio is not loaded again and playback has no gap. Fix mode is left (its spots belong to the part). The key and pedal line confirms "Part · Bass" at once; the screen follows when the next part's music is ready (a moment: `12`, step s51 notes), with the part before it left whole until then, so the notation never gives way to the chords in between and the name in the switcher changes with the notation. The part is saved with the song (debounced, with the resume state), so the song opens on it next time; each part's view and mix are remembered (`PlayerState.parts`).
- **Keys:** `B` is "Next part" (it wraps; on a song with one part it says "This song has one part"); it can be learned for a pedal like every action. ⌘K lists "Part: {part}" for each other part.
- **After a pick by pointer** focus goes to the page, so Space is still Play; from the keyboard it returns to the control.
- **Older songs** (analysed for one part, before song-level analysis): the menu lists the one part, then **Find the other parts** with "This song was analysed for guitar only. You can keep practising while the rest is found." It re-runs the analysis (free: `29` §4). The song stays practisable as it is: a line above the music says "Finding the other parts. Keep practising: they open here when they're ready.", the menu says the same in place of the action, and the song moves to the new analysis when it has finished (when playback next stops), with "The other parts are ready." It never goes back to the waiting screen. An example song has no audio of its own to analyse again and never offers it.
- **Mixer:** §3.7.4.

#### 3.7.8 The part picker (`29` §6) · step 54
The first time a song opens after its analysis, the learner sees what is in it and chooses what to practise. It is the arrival screen (§3.7.3) in its second mode, so the lanes watched while waiting are the parts chosen from; nothing is a modal.

- **When:** the song's latest analysis is a finished (`done` or `partial`) song-level analysis with two or more present parts, and the song has never been practised (its saved `player_state` is empty). It shows whether the learner waited on the page or opens the song later from the library. Never for a visitor's example, a Lite song, an older part-level song, a song with one part, or a song whose summary cannot be read: those open on practice as before. Once a part has been started the picker does not come back; the part is changed on the practice screen (§3.7.7).
- **Content:** the song as on the waiting screen, its cover now in its colour; the heading **Choose your part** with "You can switch any time while you practise."; then the present parts as one radio group in mixer order, each a row: the instrument's drawing and name ("Your instrument" beside the one the learner plays), what the part opens on in words ("Tab and chords", "Notes and chords", "Melody and chords", "Drum grid", "Chords only"), "About 1 in 10 notes unsure" where the transcription is unsure of a share worth saying (`02`), the lane with where it plays in its stem's colour, and **Listen**. The absent parts are one quiet line ("No piano or drums in this song") and their lanes close up. The page's one ink pill names what it starts: **Practise guitar**.
- **Chosen already:** the learner's own instrument (the one the song was saved with) when the song has it, else the first present part. The chosen row has the ink edge and a check (never colour alone).
- **Listen** plays that part's stem on its own from where it first plays at length, for up to 15 s, with a playhead on its lane; pressing it again, or another row's, stops it ("Stop"). One part at a time. It is the only audio the screen asks for, and only on that press. A stem that can't be played says so in the status line and the choice still works.
- **Keys:** the rows are native radios (arrows move the choice, Tab reaches Listen and the pill); Enter starts.
- **Starting** saves the part with the song (`songs.update`: `instrument` and a first `player_state`), then the practice screen takes the picker's place in the same document (a cross-fade where the browser has view transitions), opened on that part from the top. The polite live region says "Analysis finished. Choose your part." when the picker appears.
- **Phones:** each row stacks the name and its lines over the lane; Listen is its glyph alone (44 px); the pill is the full width.

### 3.8 Edit `/songs/$songId/edit` (desktop)
The full editor, reached from Fix → "Open full editor": the notation with the panel beside it (under it below 1024 px), built from the same Fix sections (chord and note, beat fixes, Your edits with Revert), undo/redo, "Hear original". It uses the practice key map and learned pedals (s47): `J` / `K` and the pedal step through the spots, `Y` accepts, `,` `.` change the speed, `←` `→` select notes, Delete removes the note, ⌘Z / ⇧⌘Z undo and redo; `Esc` first deselects the note, then leaves. Touch devices are redirected to Practice, where the editor sheet does the same. A song whose analysis has not finished goes to Practice too, which is its waiting screen (§3.7.3): the editor mounts nothing before then.

### 3.9 Settings `/settings/*` (app shell) · s36, rebuilt s47
Layout: on the Library's grid, the content `max-w-settings` (648 px) wide; the section list sits at the page's left edge beside it from 768 px and is a scrolling line of tabs on phones, so the h1 stays near the top. A section is an h1, then groups of plain hairline rows (label and hint on the left, the control on the right, wrapping under it on narrow screens). Each field saves on its own and says so.
- **Account:** Profile (Name and Username with their hints, Main instrument as a select, "How long have you played?"). **Plan:** what is left this period as `Stat`s with a link to Usage; on a paid plan, Manage plan is outline and Cancel Plus / Cancel Ultra is quiet; on Plus, See Ultra (outline) sits between them and opens the upgrade sheet for Ultra. **Privacy:** export and delete; controls that need a connection say "Unavailable offline" in their names; the export's retry sits inside the failure message; the delete confirmation lists what goes; the re-auth Confirm is never disabled and shows a field error.
- **Usage:** the allowance meters (their tracks edged, so an unused one is visible) with the words beside them.
- **Display & practice** ("Saved on this device" as intro text): Appearance as three `ChoiceRow`s with swatches (Dark · Light · Follow my device; `stage` stays a valid stored id with no row); Increase contrast; Reading (Where is your screen?, Reading size, Hyperlegible font); Notation; practice defaults.
- **Keyboard & pedal:** the test area first; then the actions as rows in `12` §8 order (names wrap), each with its keys, its learned pedal key and **Learn**; while learning, the prompt shows inside that row. The two pedal sides are two of those rows ("Pedal left", "Pedal right"). Single-key shortcuts switch; Reset. The guided pedal wizard is still s43.
- **About:** version and build date; the transcription models folded away in a disclosure; font licences; the provenance register; the personal-mode line.

### 3.10 Billing (bare shell; personal mode `25` §2) · s36, rebuilt s47
- **Upgrade sheet:** a dialog with Close on wide screens, a bottom sheet with Close on phones: "Plus gives you", Monthly / Yearly as `ChoiceRow`s, "Cancel anytime in one tap.", **Continue to checkout** before Not now. It sells the plan above the account's own: from Free, Plus, with the link "Analysing more than that? Compare with Ultra" to Pricing; from Plus, "Ultra gives you" with Ultra's prices and that Ultra starts today in place of Plus. If prices fail the benefits stay and Continue says it is unavailable and why.
- **Mock checkout:** the plan summary and **Simulate successful payment** / Simulate declined card / Cancel; no card fields ever. "Declined" offers no dead "Try again". An expired link tells a signed-out visitor to sign in first.
- **Mock portal:** titled "Manage your plan"; Cancel Plus (or Cancel Ultra) is outline and only Resume is filled; past due shows the warning glyph; the confirmation line takes focus; the simulations sit in their own section.

### 3.11 System pages, banners, dialogs and toasts — `States.dc.html` · s36
**Look (s47).** A system page (unsupported, 404, error, account deleted) is a plain message at the top of the bare shell's column with no card: a one-sentence h1, one supporting sentence, then one filled control and a text link; where it leads depends on being signed in (the library, or Home and the example song). The error page says what Reload does and that the learner's data is safe. A banner (offline, worker offline, update ready, in-app browser) is one quiet line with a `Status` glyph and words, never a tinted bar; its action (Reload) is outline. Toasts sit bottom right (bottom centre on phones), above a bottom bar or the practice transport, on `--raised` with a hairline.

| Item | Content | Action |
|---|---|---|
| Unsupported browser (bare) | h1 "Splitune can't run in this browser" + "It's missing AudioWorklet, which plays your stems in sync. Try a recent Chrome, Edge, Firefox or Safari." (the missing feature named in plain words) + the supported-versions line under Details | Copy link · "Your library is still available" |
| Analysis failed (card in practice and the library) | Icon + h3 by reason ("We couldn't find a steady beat") + the reason's sentence + "This didn't use an analysis." | **Try again** (primary) · the reason's alternative ("Practise with time-based loops") |
| Worker offline banner | "Processing machine offline. Your song is queued and starts automatically." | — |
| Offline banner | "You're offline. Songs you've opened keep working." | — |
| Update ready | "A new version is ready. It waits until you stop playing." | Reload (never during playback) |
| Rough-part banner (practice) | "Your part didn't separate cleanly, so the tab may be rougher." | Show chords instead |
| In-app browser | "Open in your browser for audio and uploads." + platform hint | Copy link · Dismiss |
| iOS install hint (app shell) | "Install Splitune: tap Share, then Add to Home Screen." | Dismiss |
| Screen can't stay on | `practice.screen_tip` | Close |
| Playback interrupted | "Playback paused by another app or a call." | Tap to resume |
| 404 | "404" in tabular figures + "We couldn't find that page." + "The link may be old or mistyped." | Go to library |
| Error boundary | "Something went wrong on this screen." + error id (copyable) | Reload · Go to library |
| Confirm dialog | h3 "Delete “{title}”?" + "Its stems, loops, passes and edits will be removed. This can't be undone." | Cancel · **Delete song** (destructive solid) |
| Rename dialog | "Rename song", Title field ("Enter a title.") | Cancel · Save |
| Delete account | `delete.account_confirm`, then "Confirm it's you" | Cancel · Delete account |
| Toasts | "Edit saved" + Undo · "Renamed." · "Song deleted." · "Analysis started." · "Thanks — this helps" · error "An edit couldn't be saved, so it was undone." (`role="alert"`) | — |
| Empty library | §4 | — |

### 3.12 Command palette (app and focus shells) · s34, restyled s47
The active row is a 1.5 px ink edge and hover is the only fill; song rows lead with the instrument's drawing; Add song shows its `A` key.
`Dialog` with a 52 px field "Search songs, clips and actions" (17 px) + `Esc`; results grouped **Songs**, **Clips** ("Chorus riff · Northbound Lights · bars 25–28"), **Actions**; the typed text bold in results; ↑/↓ move, Enter runs (its `Kbd` shown on the selected row). Actions: Add song · Loop bars {a}–{b} (typed "loop 17-20") · Loop the next {section} (with sections) · switch view (Tab, Notes, Chords…) · "Part: {part}" for each other part of the song (s51) · Dark / Light / Follow my device · Set up a pedal · Display and reading · Settings sections · Sign out. Each action shows its key where it has one. Add song has no global chord: ⌘/Ctrl N is reserved by browsers (the mockup's "Ctrl N" is dropped). Lazy-loaded.

## 4. States catalogue
| Screen | Empty | Loading | Partial | Error | Offline |
|---|---|---|---|---|---|
| Library | Drop-style panel: "Bring the first song you want to learn" / "Drop a file anywhere on this page, paste a link, or record it." · **Add song** · Try an example | Skeleton of the stand (cover, waveform, button) + a heading + 10 square covers | Rows under Getting ready with their stage and the time left | Inline "We couldn't load your library." Retry (cached cards stay) | Cached songs shown; others grey with "Needs connection" (V10) |
| Library filters | "No songs match. Try another search or filter." · Clear filters | — | — | — | — |
| Add song | Drop zone | "Reading the file…" on the file card | Upload continues after closing (library card + the waiting screen) | Per §5.6 | "You're offline. We'll start the upload when you're back." (queues) |
| Practice | — | Skeleton of the regions (top bar, the paper with its staff lines, the key row, and the play deck with its song map and controls, which rises into place once with the screen and stands exactly where the real deck will); "Loading your song…" after 1 s | The waiting screen until the analysis has finished (§3.7.3); a partial analysis opens with its banners | Per-layer inline reasons; failure card | Cached stems play; uncached "This song isn't saved for offline yet." |
| Practice inspector | Loop: "No loop yet — tap two bars, or a section"; Progress: "Mark a pass as Felt clean to see your progress here."; Fix: "Nothing marked unsure in this song." | Skeleton rows | Mix before stems: "The mixer opens once your part is isolated." | Inline | Read-only notes where a tab needs the network |
| Settings | — | Field skeletons | — | Inline per field | Read-only with notice ("You're offline. These settings need a connection." on Privacy) |
| Command palette | "No matches. Try a song title or "loop 17-20"." | — | — | — | Songs only from the cache |
| Edit | "Select a bar to edit it." | Skeleton | — | Inline | Edits queue ("Saved on this device") |

## 5. Content design
### 5.1 Voice
**A calm coach who knows music.** Plain words, short sentences, real numbers, honest about uncertainty, encouraging without hype. Errors follow "what happened, what it means, what you can do".

| Do | Don't |
|---|---|
| "Unsure: we'd guess wrong about 1 time in 3" | "Our AI perfectly transcribes any song!" |
| "Pass 2 at 75 % — how was it?" | "🔥 You're on fire! Don't break your streak!" |
| "You've used this month's 5 Lite analyses. They reset on 1 Dec." | "Oops! Limit reached. Upgrade now!" |
| "Pick up where you left off" · "A cold first pass shows what stuck." | "You haven't practised in 3 days." |
| "Your fixes are saved for this song." | "Your fixes train our AI." |

### 5.2 Terminology (use exactly these words in UI)
| Term | Meaning | Avoid |
|---|---|---|
| Song | An added track in the library | Track, file, project |
| Add song | Bringing a song in (file, link, recording) | Import, upload (as a verb in buttons) |
| Part | The instrument the learner practises ("your part") | Target, stem (in user copy) |
| Stem | One separated layer in the mixer | Channel, track |
| Band | Everything except your part (the mix-minus) | Backing, mix-minus |
| Mix | The balance of stems; presets "Your part loud", "Minus-one", "Original", "Rhythm only" | Levels |
| Loop · Clip | The repeating range · a saved, named loop | A–B, cycle, region |
| Section | A named part of the song ("Chorus"); "Part A/B/C" when unnamed | Segment |
| Pass · clean pass | One time through the loop · one marked Felt clean | Rep, attempt |
| First clean pass | The speed of the first clean pass in a session, the "cold" pass | Warm-up score |
| Speed · Speed ladder | Playback rate as % of the original · stepping the speed up after clean passes | Tempo (except the BPM readout), trainer |
| Analysis | Full or Lite processing; "Welcome analysis" for the free first Full | Credit, token, job |
| Auto-transcribed | Machine-made notation | AI-generated, perfect |
| Sure · Probably · Unsure | Confidence levels | Error, wrong, low-confidence |
| Edited by you · Fix | A corrected mark · correcting the transcription | Override |
| Dark · Light | The themes (s46; Night Rehearsal and Daylight are retired names) | Dark mode, light mode, Night Rehearsal, Daylight (in copy) |
| Stand view | The tablet layout for a music stand | Stage mode |
| Pedal | A page-turner pedal | Foot switch, HID |

### 5.3 Style rules
- Sentence case for everything, including buttons and titles. Product names keep their case (Splitune Plus); the wordmark is lowercase, the name in copy is "Splitune".
- Buttons are verbs naming the outcome: "Start practising", "Delete song", "Tap along to measure", "Resume practice" — never "Submit", "OK", "Yes" (a confirming answer names the thing: "Yes, guitar").
- Numerals always; non-breaking space before units: "70 %", "84 BPM", "−3 dB" (U+2212), "0:45", "1:02:10"; "1 h 20" for practice time. Speed as % first, BPM second; the ladder goal as "→ 100".
- Bars: 1-based in UI and URLs ("bars 17–20", en dash); "Pickup" for bar −1; beats 1-based ("Bar 12, beat 3"); bar.beat as "26.3".
- **Uncertainty as frequency:** "about 1 in 3", "about 1 in 5", "we'd guess wrong about 1 time in 3"; never a percentage or a decimal probability. Round to 1 in 2 / 3 / 4 / 5 / 10 / 20.
- Dates: "1 Dec", "1 Dec 2027" when not this year; relative up to 7 days ("yesterday", "3 days ago").
- No exclamation marks except success the user caused ("You're on Plus!"), at most one per screen. No emoji.
- Errors never blame and never show raw codes; technical detail behind "Details".
- Accessible names match visible labels (WCAG 2.5.3); icon-only buttons use the verb ("Play", "Restart loop"); state goes into the name ("Count-in, 1 bar, on").
- Joined clauses: prefer two short sentences over an em-dash join ("Processing machine offline. Your song is queued…"); the em dash stays in fixed phrases ("Pass 2 at 75 % — how was it?").

### 5.4 Message formula
**What happened** (one sentence) + **what it means for you** (optional) + **what you can do** (action buttons). Example: "We couldn't find a steady beat. Bar loops won't line up, but time-based loops work. This didn't use an analysis. [Try again] [Practise with time-based loops]".

### 5.5 Motivation and progress UI
- Show competence evidence: best clean tempo per clip, the 30-day chart, **the first clean pass next session** (the honest retention measure), "+10 % on Chorus riff" this week.
- Seven day bars for the last seven days (Library): as high as the day's minutes, a short dash for a day without practice; never a streak number, never "missed".
- Goals are optional and weekly (the Weekly goal switch is off by default); no daily quota.
- No streak counters, leaderboards, badges, confetti, loss-framed notifications or red notification dots. Missed days are never mentioned.
- Notifications only when asked, and neutral: "Paper Boats is ready to practise." (s44).

### 5.6 Message catalogue (source of truth; Paraglide keys `area.situation`)
`apps/web/app/copy-keys.test.ts` checks these keys and their exact copy. **Status:** — unchanged · **changed** (the test expectation and `en.json` change by design; old copy in §5.7) · **new** (joins the test's `CATALOGUE` in the step named, when that step adds the key).

| Key | Copy | Actions | Status |
|---|---|---|---|
| `import.unreadable` | We couldn't read this file. It may be damaged or in a format we don't support. | Try another file · Record yourself | — |
| `import.too_long` | Songs up to 20 minutes are supported. This one is {duration}. | Choose another file | — |
| `import.too_large` | Files up to 500 MB are supported. | Choose another file | — |
| `import.speech` | This sounds like speech, so results may be poor. | — (badge) | — |
| `import.live` | Sounds like a live recording. Separation may be rougher. | — (badge) | **changed** |
| `import.duplicate` | You already have this song. | Open it · Add anyway | — |
| `import.offline` | You're offline. We'll start the upload when you're back. | — | — |
| `import.url_unsupported` | We can't import from this link. Try uploading the audio file instead. | Upload a file | — |
| `import.url_failed` | We couldn't download this video (it may be private, removed or blocked in your region). | Upload a file | — |
| `import.url_broken` | Link import is temporarily broken. Upload a file instead. | Upload a file | — |
| `record.permission_denied` | Splitune needs your microphone to record. You can allow it in your browser's site settings. | Try again | — |
| `analysis.queued_offline` | Processing machine offline. Your song is queued and starts automatically. | — | **changed** |
| `analysis.eta` | About {minutes} min left | — | — |
| `analysis.stems_unavailable` | Stems are unavailable right now; chords and beat are ready. This didn't use an analysis. | Retry later | — |
| `analysis.failed` | We couldn't analyse this song. This didn't use an analysis. | Try again · Details | — |
| `practice.chords_only` | We're not confident in the note-level tab for this song — showing chords. | Show tab anyway | — |
| `practice.notes_unsure` | We're not confident in the notes for this song. | — | — |
| `practice.rough_stem` | This stem may contain bits of other instruments. | — | — |
| `practice.legend` | Auto-transcribed — may contain errors (v{model}) | Show uncertainty | — |
| `practice.stems_expired` | The stems for this song were removed after 180 days unused. Your loops and edits are safe. | Re-create stems | — |
| `practice.not_offline` | This song isn't saved for offline yet. | — | — |
| `practice.beat_off` | Metronome off the beat? | Half tempo · Double tempo · Move downbeat | — |
| `practice.pass_prompt` | Pass {pass} at {speed} — how was it? | Felt clean · Not yet | **changed** |
| `practice.best_tempo` | Best clean pass: {pct} % | — | — |
| `practice.screen_tip` | This browser can't keep your screen on. If it turns off while you play, choose a longer auto-lock time in your device's display settings. | Close | — |
| `plan.cap_lite` | You've used this month's {limit} Lite analyses. They reset on {date}. You can keep practising every song you already have. | See Plus · Not now | — |
| `plan.welcome_available` | Your first full analysis is free — your part isolated, plus tab. | Use it now | — |
| `plan.cap_full` | Full analyses are part of Plus. You've used your free Welcome analysis. | See Plus · Use Lite instead | — |
| `plan.allowance` | {left} of {limit} Lite left · resets {date} | — | **changed** |
| `billing.declined` | The (simulated) payment was declined. Nothing was charged. | Try again | — |
| `billing.cancelled_at_period_end` | {plan} stays active until {date}. Then you'll be on Free — nothing you've made is removed. | Resume {plan} | — |
| `auth.wrong_credentials` | That username and password don't match. | — | — |
| `auth.username_taken` | That username is taken. Try another. | — | — |
| `system.offline` | You're offline. Songs you've opened keep working. | — | **changed** |
| `system.unsupported` | It's missing {missing}. Try a recent Chrome, Edge, Firefox or Safari. | Copy link · Your library is still available | **changed** |
| `system.in_app_browser` | Open in your browser for audio and uploads. | Copy link | — |
| `system.error` | Something went wrong on this screen. | Reload · Go to library | — |
| `library.empty` | Bring the first song you want to learn | Add song · Try an example | **changed** |
| `library.empty_body` | Drop a file anywhere on this page, paste a link, or record it. | — | **new** |
| `delete.song_confirm` | Delete “{title}”? | Delete song · Cancel | **changed** |
| `delete.song_confirm_body` | Its stems, loops, passes and edits will be removed. This can't be undone. | — | **new** |
| `delete.account_confirm` | Delete your account and everything in it? This can't be undone. | Delete account · Cancel | — |
| `analysis.notify` | Notify me when it's ready | — | **new** (s44) |
| `practice.pedal_detected` | Pedal detected? Set it up | Set it up | **new** (s35) |
| `practice.fix_saved_note` | Your fixes are saved for this song. | — | **new** (s38) |
| `shortcuts.single_keys_hint` | Turn single keys off if you use speech input or switch control. Ctrl shortcuts keep working. | — | **new** (s36/s43) |

Pipeline `reasons` codes (`05`) map to `analysis.reason.{code}` keys with the same formula; unknown codes fall back to `analysis.failed`. A reason that needs a card title adds `analysis.reason.{code}_title` (first: `beats_not_found_title` "We couldn't find a steady beat", with the action `analysis.time_loops` "Practise with time-based loops").

**Codes from the contracts → keys.** The UI renders by code only; `ErrorEnvelope.message` is for logs, never shown as-is.

| Contract code | Key | Copy |
|---|---|---|
| `ViewReason.notes_unavailable` | `practice.reason.notes_unavailable` | Note-level tab isn't available for this song — showing chords. |
| `ViewReason.notation_not_supported` | `practice.reason.notation_not_supported` | Tab for this instrument isn't supported yet — showing chords. |
| `ViewReason.rough_stem_low_conf` | `practice.reason.rough_stem_low_conf` | Your part didn't separate cleanly, so the tab is unreliable — showing chords. |
| `ViewReason.low_confidence` | `practice.chords_only` | (above) |
| `invalid_input` | `error.invalid_input` | Some details aren't right. Check the highlighted fields. |
| `unauthenticated` | `error.unauthenticated` | Your session has ended. Sign in again to continue. |
| `forbidden`, `not_found` | `error.not_found` | We couldn't find that. It may have been deleted. |
| `conflict` | `error.conflict` | This changed somewhere else. Reload to see the latest version. |
| `file_too_large` · `too_long` · `unsupported_media` | `import.too_large` · `import.too_long` · `import.unreadable` | (above) |
| `url_unsupported` · `url_download_failed` | `import.url_unsupported` · `import.url_failed` | (above) |
| `analysis_cap_reached` | `plan.cap_lite` / `plan.cap_full` / `plan.cap_full_plus` by `details.type` | (above) |
| `rate_limited` | `error.rate_limited` | Too many tries in a short time. Try again in {seconds} s. |
| `pipeline_unavailable` | `analysis.queued_offline` | (above) |
| `internal_error` | `system.error` | (above) |
| `rights_warranty_required`, `taken_down` | — | Dormant in personal mode (`25` §8) |

### 5.7 Copy changes for the redesign (by area; the owning step changes `en.json` and the tests)
Current = `apps/web/messages/en.json` at `8d6a3f6`. Keys in §5.6 marked **changed** also change `copy-keys.test.ts`'s `CATALOGUE`. "Retire" = the key's last use goes; the step deletes it.

| Key | Current | New | Step |
|---|---|---|---|
| `import.live` | This sounds like a live recording. Parts may separate less cleanly — we'll mark rough results. | Sounds like a live recording. Separation may be rougher. | s34 |
| `analysis.queued_offline` | Processing machine offline — your song is queued and will start automatically. | Processing machine offline. Your song is queued and starts automatically. | s34 |
| `analysis.wrong_instrument` (new key) | — | Is {instrument} the part you play? | s35 |
| `practice.pass_prompt` | How was that pass? | Pass {pass} at {speed} — how was it? | s35 |
| `plan.allowance` | {left} of {limit} Lite analyses left · resets {date} | {left} of {limit} Lite left · resets {date} | s34 |
| `billing.demo` | Demo mode — no real charges. | Demo mode — no real charges. Payments are simulated. | s36 |
| `system.offline` | You're offline. You can keep practising songs you've opened. | You're offline. Songs you've opened keep working. | s36 |
| `system.unsupported` | Your browser can't run Splitune's audio engine ({missing}). | It's missing {missing}. Try a recent Chrome, Edge, Firefox or Safari. | s36 |
| `system.update_ready` | A new version is ready. | A new version is ready. It waits until you stop playing. | s36 |
| `library.empty` | Your library is empty. Import a song you want to learn, or start with an example. | Bring the first song you want to learn | s34 |
| `delete.song_confirm` | Delete “{title}”? Its stems, loops and edits will be removed. This can't be undone. | Delete “{title}”? (body moves to `delete.song_confirm_body`) | s34 |
| `nav.import`, `library.import_song` | Import · Import a song | Add song (new `nav.add_song`; retire both) | s34 |
| `import.title` | Import a song | Add a song | s34 |
| `import.full_body` · `import.lite_body` | Your part isolated, plus tab · Beat and chords, fast | Your part isolated, a mixer for every stem, plus tab. (mixer phrase from s40b) · Beat and chords, under a minute. No stems or tab. | s34 |
| `import.drop_prompt` (after a pick) | Drop an audio or video file, or | Drop another file here, or (new `import.drop_another`) | s34 |
| `import.formats` | MP3, M4A, WAV, FLAC, OGG, MP4, MOV · up to 20 minutes | MP3, M4A, WAV, FLAC, OGG, MP4, MOV · up to 20 min | s34 |
| `import.record_explainer` | Your browser will ask for the microphone. Turn off noise reduction on headsets for the cleanest take. | unchanged before the prompt; while recording the hint `import.headset_hint` "Using a headset? Turn off its noise reduction for the cleanest take." (new) | s34 |
| `import.import_anyway` · `import.import_and_analyse` | Import anyway · Import and analyse | Add anyway · Add and analyse | s34 |
| new | — | `import.title_label` "Title", `import.artist_label` "Artist", `import.optional` "(optional)", `import.artist_placeholder` "Who plays it", `import.opens_now` "It opens right away. Loops and slow-down work while we analyse.", `import.welcome_badge` "Welcome · free", `import.left_badge` "{left} of {limit} left", `import.hand` "Hand", `import.recording` "Recording", `import.works_best` (disclosure) | s34 |
| `mixer.backing` | Backing | Band | s35 |
| `mixer.presets` gloss keys `practice.preset_gloss_*` | Your part louder than the rest · Your part muted — you play it · The song as it was recorded | Learn it: {part} up, band down · Play it: your part muted · The song as recorded; new `mixer.preset_rhythm` "Rhythm only" + "Bass and drums, nothing else" | s35 / s40b |
| `practice.legend_short` | Auto-transcribed · v{model} | Auto-transcribed · {count} unsure ("Auto-transcribed" alone when nothing is marked) | s35 |
| new | — | `analysis.eta_inline` "about {minutes} min left" (after a "·": library cards, the analysing badge); `{minutes}` may be a range "3–5" | s34 |
| `practice.loop_off` | No loop — tap two bars | No loop (pill) + `practice.loop_off_hint` "tap two bars, or a section" (new); the HUD keeps "No loop — tap two bars" as `practice.hud_no_loop` (new) | s35 |
| `practice.now_bar`, `practice.next_in_beats` | Now · bar {bar} · Next · in {count} beats | Now · bar {bar} · beat {beat} (new `practice.now_bar_beat`); Next unchanged | s35 |
| `practice.pass_question` | How was pass {pass}? | retire (the prompt carries the pass) | s35 |
| `practice.stage_hint`, `practice.try_stage`, `appearance.stage` | Practising in the dark? Try Stage. · Try Stage · Stage | retire (`26` §2) | s35 / s36 |
| `appearance.dark` · `appearance.light` · `appearance.system` | Dark · Light · System | Night Rehearsal · Daylight · Follow my device; card hints `appearance.dark_hint` "Dark. Easy on the eyes in dim rooms.", `appearance.light_hint` "Light. Best in a bright room or outdoors.", `appearance.system_hint` "Switches with your system setting." (new) | s34 (the three labels, for the account menu and ⌘K, D2; owner) / s36 (hints) |
| `appearance.dark` · `appearance.light` · `appearance.dark_hint` · `appearance.light_hint` | Night Rehearsal · Daylight · Dark. Easy on the eyes in dim rooms. · Light. Best in a bright room or outdoors. | Dark · Light · Easy on the eyes in dim rooms. · Best in a bright room or outdoors. (the theme names are retired with the Night Rehearsal look, owner 2026-11-17; `appearance.system` and its hint unchanged) | s46 |
| `settings.score`, `settings.score_hint`, `settings.score_paper`, `settings.score_match` | Score · … | retire (no score surface) | s36 |
| `practice.tab_layout`, `practice.tab_layout_page`, `practice.tab_layout_scroll` | Tab layout · Page by page · Scrolling | `practice.follow` "Notation follows the music" · Page by page · Scrolling · new `practice.follow_off` "Off" | s35 |
| `settings.handedness`, `settings.right_handed`, `settings.handedness_hint` | Handedness · Right-handed · … | Left-handed switch in Display & practice with "Mirrors chord shapes and the fretboard" (`settings.left_handed_hint`, new); retire the radio pair | s36 |
| `settings.level_few_songs` · `settings.level_returning` | I can play a few songs · Coming back after a break | A few songs · Coming back; label `settings.level` → "How long have you played?" | s36 |
| `settings.profile`, `settings.billing`, `settings.privacy` (nav) | Profile · Plan & billing · Privacy | Section headings inside Account; nav `settings.account` "Account", `settings.about` "About" (new) | s36 |
| `settings.sound_delay_hint` | Bluetooth headphones play sound late. If the score runs ahead of what you hear, raise this until they match. | Tap along with 8 clicks and we'll line up the beat lights, the playhead and your sound. Bluetooth headphones usually play about 0.2 s late; wired ones are best for playing along. (+ `settings.tap_along` "Tap along to measure", `settings.sound_delay_now` "Now {ms} · measured with {output}") | s42 |
| `privacy.training_hint` | Let Splitune use the corrections you make to improve future analyses. Off unless you turn it on, … | Share the chords and notes you correct, never your audio. Off by default. | s36 |
| `privacy.delete_body` | Removes your account and everything in it: songs, stems, loops, edits and practice history. A Plus plan ends … | Removes every song, stem, loop and edit. This can't be undone. | s36 |
| `shortcuts.slower` · `shortcuts.faster` | Slower (5 %) · Faster (5 %) | Slower by 5 % · Faster by 5 % (keys `,` `.`) | s35 |
| `shortcuts.restart` · `shortcuts.learn` | Restart loop or back a bar · Learn this pedal | Restart loop · back a bar · Learn key | s43 |
| `shortcuts.settings_intro` | These keys work on the practice screen. Learned pedals are saved on this device. | Control practice without taking your hands off the instrument. Pedals are saved on this device. | s43 |
| `shortcuts.test_hint` | Click here, then press a key or your pedal. | Click here, then press. (+ `shortcuts.test_last` "Last: {key} → {action}") | s43 |
| new | — | `shortcuts.next_unsure` "Next unsure spot" (J), `shortcuts.previous_unsure` "Previous unsure spot" (K), `shortcuts.palette` "Command palette", `shortcuts.single_keys` "Single-key shortcuts", pedal-wizard keys `pedal.*` (setup, step, press left/right, got it, one pedal, start over, three presets with hints, hold rule) | s35 / s43 |
| `auth.showcase_title` · `auth.showcase_point_1…3` | Learn the song one part at a time. · Add a song and hear… · Follow the chords… · Loop a few bars… | Your loops, speeds and fixes stay with every song. · Pick up on the same bar, at the same speed, on any device. · See how your clean speed grows on each clip. · Chords and notes you correct are kept for good. | s36 |
| `auth.showcase_title`, `auth.showcase_point_1…3`, `auth.showcase_loop` | (the s36 showcase copy above) | removed: the auth pages have no showcase panel (§3.4) | s46 |
| `home.still_alternative`, `home.still_band`, `home.still_hero_loop`, `home.still_hero_pass`, `home.still_hero_song`, `home.still_label`, `home.still_loop`, `home.still_next`, `home.still_now` | (the copy of Home's product still) | removed: Home has no product still (§3.1); the `home.still_*` keys the How it works stills use stay | s46 |
| `practice.next_in_beat` (new) | — | Next · in 1 beat (the singular of `practice.next_in_beats`, chosen by `nextInBeats` in `features/practice/bar-text.ts` for a count of one) | s46 |
| `home.headline` · `home.subhead` | Learn the songs you love, one loop at a time. · Bring a song. Splitune isolates your part… | Bring any song. Practise just your part. · Splitune pulls your instrument out of the mix, writes out the chords and tab, and loops any bar at any speed. Where it isn't sure of a note, it tells you. | s36 |
| Instruments and Help (2026-12-14) | — | New groups `instruments.*` and `help.*` (the copy of §3.2's two pages), `nav.instruments` "Instruments", `footer.support` "Support", `footer.contact` "Contact", `marketing.notes` / `marketing.note_ref` (the numbered notes), and on How it works `how.sure_*`, `how.unsure_*`, `how.songs_note`, `how.songs_terms`, `how.instruments_link`. Changed: `how.accuracy_body` no longer says "about 1 in 8 is marked unsure" (no measurement stands behind a site-wide figure; the app gives each song's own) and reads "Every chord and note it isn't sure of is marked, so you know where to listen, and each song tells you how often that is."; `home.stand_offline_title` "Opens offline" and `home.stand_offline_body` "The app, your library and the example songs open without a connection. Practising your own songs needs one for now." (the service worker keeps the app, API reads and example media, not a learner's own stems, `10` §6) | public pages |
| How it works redesigned (2026-12-14) | the film's and the first version's copy: `how.mac_*`, `how.scene_*` (but `scene_file` and `scene_file_length`), `how.nav`, the old `how.step_*`, `how.sure_*` and `how.unsure_*` | `how.intro_out`, `how.lead`, `how.tape_*`, `how.step_1…4_title` · `_lead` · `_body`, `how.bring_alt`, `how.split_*`, `how.write_*`, `how.practise_*`, `how.accuracy_lead`, `how.sure_*`, `how.probably_*`, `how.unsure_*` (§3.2) | public pages |
| `home.proof_*`, `home.stand_*`, `home.session_*` | (Music Stand home copy) | The §3.1 copy: proof titles "Hear your part on its own", "Loop it slow, then climb", "Tab that admits when it's unsure" with their bodies; stand items "Hands stay on the strings", "Readable from where you sit", "A count-in that follows the band", "Stand view for tablets", "Works offline", "Progress without nagging"; session steps; retire `home.stand_stage_*`, `home.proof_isolate_point_2` ("Separate faders…") until s40b | s36 |
| `pricing.title` and card keys | Pricing · Splitune Plus · … | Every practice tool is free; card leads and bullets from §3.2; compare rows "Loops, clips and the speed ladder", "Slow down to 50 % without changing pitch", "Count-in, metronome and beat lights", "Mixer, chords, tab and fixes", "Keyboard, pedal and Stand view", "Full analyses", "Lite analyses", "Export and offline downloads" | s36 |
| `start.screen_hint` · `start.screen_stand_hint` · `start.screen_floor_hint` | We'll size chords and tab… · Tablet on a music stand, about 75 cm away · Phone on the floor or a chair, a metre or more away | add "You can change this any time." · Tablet on a stand, about 75 cm away · Phone on the floor or a chair, a metre or more; new `start.read_title` "Can you read this from where you play?", `start.read_hint` "Step back to your playing spot. If the numbers are hard to read, make them bigger.", `start.skip_for_now` "Skip for now" | s36 |
| new (library) | — | `library.pick_up` "Pick up where you left off", `library.resume` "Resume practice", `library.this_week` "This week", `library.week_label` "Practised on {n} of the last 7 days", `library.revisit` "Worth a revisit", `library.revisit_hint` "Clips you haven't played for a while. A cold first pass shows what stuck.", `library.filter_title` "Filter by title", `library.can_loop` "You can loop it already", `library.add_stems` "Add stems + tab with a Full analysis", `library.queued_offline` "Processing machine offline. Starts automatically." | s34 / s39 |
| public pages redesign (2026-12) | `home.parts_bars`, `home.parts_bars_narrow`, `home.part_hand_right`, `home.part_hand_left`, `home.part_alt_vocals`, `home.still_label`, `home.proof_loop_title`, `auth.or`, `auth.no_email_tape`, `home.demo_tape` | retired or renamed: `home.demo_tape` → `home.demo_label`; `auth.no_email` "No email needed." is a sentence beside the account offers (§3.4). New: `home.player_label` "The example song, playing", `home.demo_pause` "Pause the preview", `home.demo_play` "Play the preview", `home.demo_beat` "Beat {beat} of 4", `home.mix_alt`. Changed: `home.still_meta` "A minor · 100 BPM", `home.parts_note` "A silent preview of the example song. Songs you add are split and written out the same way.", `home.practise_tail` "Loop them slow, then climb.", `home.part_alt_*` and `home.loop_alt` (they describe the looped bars), `auth.sign_up_lead` "Pick a username and a password." | — |
| Home as a product page (2026-12-14) | — | New: `home.piano_label` (the keyboard's name for assistive tech), `home.piano_sound` "Sound", `home.proof_isolate_title` "Hear it your way.", `home.footnote` "The piano and the previews on this page play one example song. Songs you add are split and written out the same way. Guitar, bass, piano and drums are ready today." (the last sentence named piano and drums as early access until 2026-12-16) | — |
| new (library, 2026-12-13) | — | `library.resume_at` "Resume at {time}", `library.start_from` "Start from {time}", `library.start_point` "Where to start", `library.start_point_value` "{time} of {total}", `library.from_start` "Practise from the start", `library.clip_bars` "{clip}, bars {start}–{end}", `library.week_total` "{time} this week", `library.clean_pass_one` "1 clean pass", `library.clean_passes` "{n} clean passes", `library.week_gain_on` "+{pct} on {clip}" | 2026-12-13 |
| `nav.recent`, `nav.worker_online` | "Recent", "Processing machine online" | removed with the rail | 2026-12-13 |
| `library.stopped_at`, `library.last_practised`, `library.clip`, `library.bars`, `library.best_on_bars`, `library.best_on_bars_inline`, `library.week_practised`, `library.week_clean`, `library.week_gain`, `library.status.analysing`, `library.all_instruments` | (the Continue block, the week's stats, "Analysing {done}/{total}", the phone's instrument menu) | removed with them | 2026-12-13 |
| retired (s51, `29` §6) | `analysis.wrong_instrument`, `analysis.heard`, `practice.yes_instrument`, `practice.pick_another`, `practice.pick_part`, `practice.getting_ready`, `practice.practise_already`, `practice.practise_already_beats`, `practice.what_works_now`, every `practice.unlock_*`, `practice.analysing_badge`, `practice.key_after_chords`, `practice.arrived_tab`, `practice.arrived_notes`, `practice.show`, `stage.detail.beats_done`, `…beats_pickup`, `…decode_done`, `…mono`, `…stereo`, `…separate`, `…finalize`, `import.your_part`, `import.hand`, `import.hand_left`, `import.hand_right`, `library.can_loop` | removed with the part question, the progressive states and Add song's part rows | s51 |
| `import.opens_now` · `import.full_body` | It opens right away. Loops and slow-down work while we analyse. · Your part isolated, a mixer for every stem, plus tab. | We work out every part. It opens when the analysis has finished. · Every part isolated, a mixer for every stem, plus tab. | s51 |
| new (s51) | — | Part switcher: `practice.parts` "Parts in this song", `practice.part_named` "Part: {part}" (the trigger's name and the ⌘K rows), `practice.part_chords_only` "Chords only", `practice.parts_absent` "No {parts} in this song", `practice.next_part` "Next part", `practice.hud_part` "Part · {part}", `practice.hud_one_part` "This song has one part", `practice.part_absent` "No {absent} in this song. Showing {part}.", `practice.find_parts` "Find the other parts", `practice.find_parts_hint` "This song was analysed for {part} only. You can keep practising while the rest is found.", `practice.finding_parts` "Finding the other parts. They appear here when they're ready.", `practice.finding_parts_banner` "Finding the other parts. Keep practising: they open here when they're ready.", `practice.parts_found` "The other parts are ready." Waiting screen: `practice.waiting_lead` "We're working out every part of this song. It opens here when it's ready.", `practice.waiting_lead_lite` "We're finding the beat and the chords. It opens here when they're ready.", `practice.waiting_leave` "You can leave this page. The analysis keeps going.", `stage.separate_song` "Separating the instruments", `stage.notes_parts` "Transcribing the parts", `stage.detail.separate_song` "Every instrument on its own", `stage.detail.notes_parts` "{done} of {total} parts done". Library: `library.parts_count` "{count} parts", `library.opens_when_ready` "Opens when the analysis has finished", `library.finding_parts` "Finding the other parts. You can keep practising.", `library.analysing_again` "Analysing again. You can keep practising." | s51 |
| new (practice) | — | Getting ready (retired in s51, above; `practice.sections_after_chords` "Sections appear when the chords are ready"), stage detail lines (`stage.detail.*`), loop tab (`practice.next_phrase`, `practice.fine_tune`, ladder keys `ladder.*`), Fix keys (`fix.*`: "Fixing · every change saves as you go", "Spot {n} of {total} · bar {bars}", "Our first guess. Wrong about 1 time in {n} for bars like this.", "Other likely chords", "about 1 in {n}", "Use", "It's right", "or play it as", "Listen to", "Tab synth", "Plays the selected bars on repeat while you fix", "Your edits", "Revert", "Edited by you", "Unsure: we'd guess wrong about 1 time in {n}"), Progress keys (`progress.*`), Tools sheet keys (`tools.*`: "Tools", "Vibrate on beat", "All {n} stems"), Stand view keys (`stand.*`: "Pedal connected", "Page {n} of {total} · turns on the downbeat of bar {bar}", "Hold right pedal", "Hold left pedal") | s35–s43 |

## Carried over from the Music Stand builds (behaviour that stays)
- Auth as built (username + password, `CredentialsForm`, field errors, `?next=`), privacy states, billing screens and the plan locks at the point of action (steps 10, 14, 15) keep their behaviour and copy except §5.7.
- Onboarding steps, `StepDots`, `ChoiceCard`, `CoachMark` placement rules and the save sheet (step 13).
- Practice: glance view "Pickup" before the first downbeat; PedalHud answers for unavailable actions ("No loop — tap two bars", "Stems aren't ready yet"); the analysing placeholder as a focusable region; the chord-only fallbacks per instrument and "Show tab/notes anyway"; piano chart, falling notes, guitar Notes, vocal Melody and drum Grid behaviours (steps 17c–25; `12` implementation notes).
- The visual-regression clock and fixtures (`28` §4).

## Open questions
- G5: the default theme for Practice and Stand view after the music-stand test.
- G4 (owner, on devices): the placement of "Works best with", "Replace all in this song", "Show original" and "Warm up with yesterday's hard bars", which have no mockup.
- "Pick another" (part change after tagging) is gone with the part question (s51): every Full analysis works out every part, and the part is changed on the practice screen (§3.7.7).
- Add song's primary button still says **Start practising**, though the song now opens on its waiting screen first. "Add and analyse" (the Link tab's label) would be truer; left for the owner because it changes a dozen e2e specs.
- A Lite song has no parts. Whether its switcher should offer "Find the parts" (an upgrade to Full, `23`) is open; s51 shows no switcher on a Lite song.
- On a phone the parts are in the ⋯ panel. The alternative is to move Display (Aa) into ⋯ and give the part its place in the bar; owner, on a device.

## Sources
`redesign/report.md` (IA, practice regions, keymap, progressive processing, settings, system states, acceptance criteria), `redesign/research/product_inventory.md` (every current screen, state and string), `redesign/research/stem_practice_players.md`, `redesign/research/notation_learning_apps.md`, `redesign/research/practice_science_ergonomics.md`, `redesign/research/ai_confidence_processing_ux.md`; the 25 mockups in `redesign/mockups/` (2026-11-08; historical from s46, no longer the visual source); `docs/home-art.md` and `apps/web/app/features/marketing/home.tsx` for the s46 Home (2026-11-17). Earlier sources stay valid: `research/users/user-journeys-and-flows.md`, `research/ux/onboarding-retention-motivation.md`, `research/ux/learning-science-principles.md`, [Atlassian voice and tone](https://atlassian.design/foundations/content/voice-tone), [GOV.UK error messages](https://design-system.service.gov.uk/components/error-message/), [Apple HIG: Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio).
