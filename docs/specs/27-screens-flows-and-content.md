---
title: Screens, flows and content design
---

# Screens, flows and content design

What every screen must contain and in what order, which states it has, the rules for its words, and why. A built screen's exact layout is its code and stories. Tokens and components: `26-design-system.md`. Practice behaviour: `12`. Import mechanics: `13` and `25` §4. Plan rules: `23` §5, §7. Song-level analysis (parts, the waiting screen): `29`. Where those docs and this one disagree on **layout, states or copy**, this doc wins; on behaviour, they win. Visuals follow `26` and the code (`packages/ui-tokens`, `apps/web/app/ui`, Storybook). User-facing strings live in `apps/web/messages/en.json`; this doc holds the rules for them (§5).

## TL;DR
- **Shell:** one top bar at every width and no sidebar. From 1024 px: wordmark, Search (**⌘K / Ctrl K** palette), **Add song** (`A`), account; below that a 48 px bar and a bottom bar Library · Add song · Settings. Files can be dropped anywhere in the app.
- **Add song** is a dialog on desktop and a full-screen sheet on phones (File / Link / Record), with Title and Artist and no part question. `/import` opens it.
- **A song opens when its analysis has finished** (`29` §6): until then its route is the waiting screen (§3.7.3). On Practice the learner moves between the song's parts without another analysis (§3.7.7).
- **Practice:** the music and one transport. Top bar · song map · notation edge to edge with the loop drawn on it · one transport that asks how the pass went in the loop's place. **Loop** and **Mix** are each one large dialog, opened from the transport, with every control in view and Play in its foot; Display is the Aa popover and Progress a dialog; fixing the transcription is the **Fix page**, from ⋯ → Fix, the unsure key's **Fix n unsure**, `E` or `J`, with a way back to the song as it was left. Tab is the default view on every device.
- **Settings** is a dialog over the library (full screen on phones), each section with its own address: Account · Display & practice · Keyboard & pedal · About (plus Billing and Usage).
- **Keys:** every practice action has a key, listed in the shortcuts overlay, not printed on the screen, and confirmed in words within 100 ms (§3.7.6).
- **Voice:** a calm coach; uncertainty in frequencies ("about 1 in 3"); no streaks (§5).

## 1. Information architecture
```mermaid
flowchart LR
  subgraph Marketing[Marketing shell]
    H[/ Home] --- HW[/how-it-works] --- INS[/instruments] --- AC[/accuracy] --- PR[/pricing] --- HP[/help] --- LG[/legal/*]
  end
  subgraph Focus[Focus shell]
    ST[/start onboarding] --> P[/songs/$id/practice]
    P --> ED[/songs/$id/edit desktop]
  end
  subgraph App[App shell]
    LIB[/library] -. Add song dialog .-> P
    SET[/settings/*]
    CMD{{⌘K palette}}
  end
  subgraph Auth[Auth shell]
    AU[/auth/sign-in · sign-up]
  end
  subgraph Bare[Bare shell]
    PL[/plans] --- MC[/billing/$view] --- SYS[unsupported · account-deleted · 404 · error]
  end
  H -->|Try an example song| ST
  H -->|Sign in| AU
  AU --> LIB
  CMD --> P
```

| Shell | Top area | Navigation |
|---|---|---|
| Marketing | A bar on the site's column (`marketing/site.tsx` `SITE`), clear at the page's top and frosted once it moves. Wordmark · How it works · Instruments · Accuracy · Pricing · Help (current page: 2 px ink line; links from 1024 px) · Sign in · **Try an example song** (the bar's one filled control); signed in, "Library" replaces both. System banners sit under the bar | Below 1024 px: wordmark, Try an example song and Menu (the five pages and Sign in); below 352 px the wordmark is its mark alone so the three share a row at 320 px (WCAG 1.4.10). Footer on black in both themes: wordmark and promise, then link columns (Product, Support with Contact only once `lib/contact.ts` names an address, Account, Legal) |
| App | From 1024 px: 64 px bar on the Library's grid, no rule: wordmark (→ Library) · an upload, while there is one · "Processing machine offline", only while it is · Search · **Add song** (outlined) · account. Below 1024 px: 48 px with wordmark, search, account. Pages are `max-w-library` (1200) | From 1024 px none: Settings is in the account menu and palette. Below: bottom bar **Library · Add song · Settings** |
| Focus | Practice: 52 px bar (48 on phones), no rule (§3.7.1). Onboarding: the same bar with Exit (‹ Library signed in), no step dots | None; ⌘K works when signed in |
| Auth | The wordmark alone, no links; once the form has scrolled away, Get started leads back to it. From 1024 px a photograph of someone practising stands beside the form (decoration, lazy-loaded). Under the first screen: the plans (`auth/plan-choice.tsx`, every action back to the form), the questions an account raises, the site footer | — |
| Bare | Wordmark top left (‹ Back to Billing on `/plans`, which is as wide as a page); one column that reads from the top; a system page is a plain message with one action, no card | — |

- **No sidebar:** sidebars are for many areas or a hierarchy; the app has one home and Settings. Bring one back only with more places to go.
- Every top bar is sticky. The app shell accepts a file dropped anywhere: the "Drop to add" overlay covers the window with a 2 px ink edge and opens Add song with the file.
- **Account menu:** name with username under it (email for a Google-only account) · Appearance (Dark / Light / Follow my device) · Settings · Usage · Send feedback · Sign out. Send feedback opens an email with the version and the page filled in and the device asked for; it shows only once an address is named (`lib/contact.ts`). Keyboard & pedal is a section of Settings; Help and the legal pages are in Settings → About.
- **Command palette** (§3.12) opens from Search, ⌘K / Ctrl K in the app and focus shells, and a button on touch. `A` opens Add song anywhere in the app shell (follows the single-key switch; ignored while typing or in a dialog or menu).

**Route map**
| Route | Notes |
|---|---|
| `/library` | `?add=file\|link\|record` opens Add song; toolbar and filters live in the URL |
| `/import`, `/import?tab=record` | Redirect to `/library?add=file` / `?add=record` |
| `/songs/$id/practice` | `?tab=loop\|mix\|progress\|fix`, `?view`, `?loop`, `?speed` (50–100, `11` §4), `?mix`, `?level`, `?at={seconds}`, `?ask=part` (§3.7.8) |
| `/songs/$id/edit` | The Fix page (§3.8); `/songs/$id/practice?tab=fix` redirects here |
| `/settings` → `/settings/account` | `/settings/profile` and `/settings/privacy` redirect to `/settings/account#profile`, `#privacy` (`?confirm=delete` kept); `/settings/plan` redirects to `/settings/billing`, and `?checkout=success\|cancelled` on any of them lands on Billing with the query kept; also `/settings/billing`, `/settings/usage`, `/settings/display`, `/settings/keyboard`, `/settings/about` |
| `/plans` | Signed in only; opened from Billing (§3.10); `?checkout=cancelled` |
| `/start`, `/start/saved`, `/auth/*`, `/billing/$view`, `/unsupported`, `/account-deleted`, 404, error | `/start` is one page: `?instrument`; older links' `?level=`, `?song=` and `?step=` land on it |

## 2. Key flows (happy paths and where they branch)
| Flow | Steps | Target | Branches |
|---|---|---|---|
| First session | Home (or any public page, the sign-in, the library's empty state) → **Try an example song** → `/start`: three songs they know for what they play → a press on one → it is playing: its suggested loop at the starting speed, the part loud → Felt clean → Pause → **Save** in the guide | First slowed loop ≤ 5 min, no account; two actions (three when the browser holds the sound back: Play) | Another instrument or song on `/start` and in the guide's Change; "Or bring your own song" |
| Come back | Open the app → Library → **Resume at {time}** on the song on the stand → the part picker with the last part chosen (§3.7.8) → **Practise {part}** | First audible pass < 10 s after opening | No progress yet: the most recent song |
| Add a file | Add song (button, ⌘K, drop) → file → **Start practising** → the waiting screen while it uploads and is analysed → Practice opens complete | The wait is the analysis (`29` §8) | Warning badge, duplicate ("Open it"), cap reached, offline queue |
| Add a link | Add song → Link → paste → waiting screen; first step "Downloading" → Practice | — | Unsupported or failed link → upload instead (`25` §4) |
| Change part | Part's name in the top bar (⋯ on phones), or `B` → another part | One action by key, two by pointer; no gap in playback | Older song: "Find the other parts" (§3.7.7) |
| Record | Add song → Record → permission → level + count-in → record → **Use this recording** | — | Permission denied |
| Practise | Tap two bars (or `4`) → speed −/+ (or `Shift` + `7`) → play → rate each pass (C / N, or pedal: left again, right go) | Loop in ≤ 2 actions, median < 3 s; every action confirmed ≤ 100 ms | Ladder on: speed steps up after clean passes |
| Fix an unsure spot | ⋯ → Fix, **Fix n unsure**, `E`, or a tap on a "?" → the Fix page asks → **Hear it** → choose an answer → the main button; the next spot comes by itself | ≤ 2 taps to an alternative | Skip leaves it unsure; offline: queued edits |
| Set up a pedal | ↑/↓ before setup → "Pedal detected? Set it up" → Settings → Keyboard & pedal → **Change** on the left and the right side → press either to see it on the drawing. A guided wizard is open (s43) | A pair in < 30 s | One pedal only |
| Get notified | Waiting screen → **Notify me when it's ready** (s44, open) → browser permission on that click only | — | No Web Push (iOS not installed): button hidden |
| Upgrade | Lock at the point of action → upgrade sheet → mock checkout → back on Billing with the plan | 3 screens | Checkout cancelled: back where it started, nothing changed |

## 3. Screens
Each screen: its purpose, what it must hold and in what order, its states, and the decisions behind it. A built screen's exact sizes, columns and timings are in its code and stories, its sentences in `en.json`; change those there. Sizes given here are rules (CSS px, `26` §8).

### 3.1 Home `/` (marketing)
- **Purpose:** a first-time visitor understands within seconds that a song goes in and their own part comes out, and wants to try an example song.
- **In order, one point each** (`features/marketing/home.tsx`, `home/`):
  1. **Hero**, "Put a song in. Get your part out.": the claim, one sentence, **Try an example song**, then the motion card.
  2. **The motion card** (`song-flow.tsx`, `flow.ts`): a song is dropped into the Add song window, analysed (find the beat, separate the parts, write the notes, name the chords) and drawn as guitar tab with its chords, played at 70 % speed. It tells only what the app does.
  3. **Practice** (`practice.tsx`): the speed ladder as a staircase from 70 to 100 %, then six tools, each a name and a sentence.
  4. **Written the way you read it** (`posters.tsx`): five posters, each a lifelike instrument from up close (`26` §4.8) over a slip of the notation the app writes for it. Each opens its own example (`/start?instrument=…`).
  5. **Honest about doubt** (`honest.tsx`): how an unsure note looks and what can be done about it, then each part's note-score range from `accuracy-data.ts`, and a link to all of them (§3.2).
  6. **Bring a song:** a file, a link or a recording, with their limits. It leads to an account, since an own song needs one.
  7. **Practice is free** (`plans.tsx`): Free, Plus and Ultra with prices and allowances from `GET /v1/billing/plans`, the fair-use bounds, and that payments aren't real. If prices fail, this section alone says so and offers Try again.
  8. **Questions,** native disclosures, then **the close** on black: a heading and the way in, over a slow ribbon of light (`light.tsx`, `26` §4.8).
- **One filled action:** every filled control in the page is Try an example song (Open your library when signed in); the others are outlines or links (`26` §1.2).
- **Sections differ in composition** and all but the card and the close are still. Colour comes from the instruments: the plates and what is drawn on them (`26` §4.8).
- **Motion card rules:** it runs only while on screen, has no controls, and under reduced motion shows its finished frame (`26` §10). It has three drawings (phone, tablet, desktop) so no word in it is ever below 11 px, and a text alternative that tells the story. The server prints its first frame, so the page is whole without scripts.
- **No sound,** no video and nothing driven by the scroll, on any public page.
- **Honesty gates** (every public page): the page never promises what isn't built and invents no customer, quote or number. Scores come from `accuracy-data.ts`, prices and allowances from the API.
- **States:** signed out, signed in, prices failed. LCP is the headline or the intro (≤ 2.5 s, `10` §9): neither ever animates. On a desktop, Instruments' LCP is one of its five pictures.

### 3.2 How it works, Instruments, Accuracy, Pricing, Help, Legal
**How it works** (`how-it-works.tsx`, pictures in `how/`) follows one song from the recording to the part. It states no accuracy figure. In order:
1. **Opening:** the title, one paragraph, the way in, and the song as five sheets: the song, the beat, five parts, the chords, your part.
2. **Step 1, Add a song:** the Add a song window with a file in it, its tabs and the choice of a full or a lite analysis (§3.6).
3. **Step 2, One recording becomes five,** on black in both themes: one white waveform runs in from the screen's edge, and every stroke of it divides into five coloured ones, each named. Under it, the beat, the chords and how long it takes.
4. **Step 3, Then it writes your part down:** the same bars as a waveform, as notes and as tab, each note under the place it is heard, one of them marked unsure (`26` §5).
5. **Step 4, Now it's yours to play:** the practice screen looping one bar at 70 %.
6. **Which songs come out better,** as two waveforms: what is easier to take apart and what is harder.
7. **Questions** about the process, then the way in again beside the closed sheets.

A step's text and picture change sides and shape from one to the next. Every picture is a drawing with a text alternative; it shows only what the app does.

**Instruments** (`instruments.tsx`, pictures in `instruments/`) answers "will it work for my instrument and my song?". In order:
1. **Opening:** the title, one sentence, the way in, and five columns from one edge of the screen to the other, a lifelike instrument in each (`26` §4.8). A column is a link to that instrument's chapter; from 640 px it widens under the pointer or the focus.
2. **A chapter each** for guitar, bass, piano, drums and vocals (`#guitar` and so on): what the part looks like, one limit said plainly, an outline link that opens that instrument's own example (`/start?instrument=`), and one picture. Guitar is the neck over its tab; bass the root notes over the full line; piano the notes falling onto the keys; drums five lanes on black in both themes, the main groove apart from the rest; vocals the tune on its pitches.
3. **Side by side:** how each is read, its easiest level, what can be set and its note score, a range over the test sets as on Home. A table from 1024 px, a list for each instrument below it.
4. **Another instrument:** the beat, the chords and the five tracks to play along with; its own part isn't written out.
5. **Questions** about players and parts, then the way in over the tops of the same five instruments.

**Pricing** (`pricing.tsx`, pictures in `pricing/`) answers "what do I pay for, and what stays free?" for someone who already wants the app, so it states and doesn't persuade. In order:
1. **Opening:** the title, one sentence, and the three plans as cards (`plan-cards.tsx`, the same as Home's), each under a row of records: one, fifteen, and a row with no end in sight (`26` §4.8). A paid plan shows its monthly price first with the yearly one under it: no switch, no discount badge, no "most popular". Under them, what a record stands for (only while the pictures and the allowances agree on the number) and the fair-use line.
2. **What a plan counts:** a full analysis beside chords and beat, drawn from the same bars, then the four things that never use one up.
3. **Free on every plan:** the practice tools by name, in large type, and the one that isn't free (piano that waits, over MIDI).
4. **Line by line:** every line of the three plans in one table at every width; on a phone a line's name stands over its three values. The plans' names stay in view. What no plan has yet is "Coming soon" (`23` §7).
5. **Change your mind at any time:** a cancelled plan as one bar of time.
6. **Questions** about money and counting, then the way in beside the one record.

Every "no limit" carries the fair-use line. If prices fail, the cards and the table give way to a message and Try again; the rest of the page stands.

**Accuracy** (`accuracy.tsx`, pictures in `accuracy/`) answers "can I trust it with my instrument?". It gives the weak results as plainly as the strong ones and sells nothing until its close. In order:
1. **Opening:** the title, one paragraph, a link to each instrument, and a tuning fork on its box (`26` §4.8).
2. **One score, out of 100:** what counts as a right note, what lowers a score, and an invented attempt at two bars, with its found, missed and added notes drawn, counted and scored by the same formula as the tests.
3. **Instrument by instrument:** for each (`#guitar` and so on) its range, a plain verdict, a row for every test set with its size, and one thing the score alone doesn't tell: guitar's string and fret and its bends, bass's wrong against missed notes, the score of each drum, and how far two people agree on a sung line.
4. **It marks the notes it doubts,** on black in both themes: the three marks (`26` §5) and how often each was right. That was measured on piano alone, and the page says so.
5. **Better than the version before:** every test set with an earlier score, those that didn't move included.
6. **What the numbers can and can't tell you:** how the tests are done, their limits, the collections by name and the day of the newest figure. Then the way in beside the fork.

What binds a figure on any public page:
- It comes from `accuracy-data.ts` through `score()` and `range()`, and changes there only, from an eval report.
- A score is the eval harness's note F1 (`services/ml/eval`; onset within 50 ms and, for pitched parts, pitch within half a semitone), times 100, rounded, never a per cent. The recordings are ones the system was not tuned on; drums are the exception (`08` P2d) and the page says it.
- A part has a score per test set. No number stands for the whole app, nothing is averaged across instruments, and no chart sets one instrument's sets against another's. A bar starts at 0 and its track ends at 100.
- Data sets are named; models are not. No other product is compared.

**Help** (`help.tsx`, what it holds in `help/`) is where someone goes when something doesn't work. Every answer is on the one page. In order:
1. **Opening:** a search field, the topics under it, and a guitar lead pulled out (`26` §4.8). While something is typed the answers that have it take the topics' place: at most six, the best first, with their number read out. Enter goes to the first. The matching runs in the page (`help/search.ts`) and nothing typed is sent anywhere.
2. **The answers** by topic (Adding songs · Sound · Practising · Devices · Account and plans), closed until asked for, beside a rail that names the topic being read from 1024 px. Each has an address (`/help#sound-delay`) that opens it, so it can be linked to from the app or sent to someone.
3. **Keys and pedals,** on black in both themes: a page-turner pedal and what each side does (§3.7.6), then the keys used most. `help/keys.test.ts` holds them to the app's key map.
4. **The way in,** beside the lead plugged in.

What binds an answer:
- It says how the app behaves now and names a control as the app does. An answer another public page gives is that page's own string.
- It never says a thing is coming, only that it isn't there yet.
- Links into Settings are for someone signed in; the words say where to look for everyone.
- A contact line appears only once the owner has named an address (`lib/contact.ts`); none is ever invented.

**The frame they share** (`features/marketing/site.tsx`): one column (`SITE`) for the bar, the sections and the footer; `Section` for the two greys; `WayIn` for the one action; `Strings`, the house drawing (`26` §4.8); `Questions`.

- **Legal** `/legal/terms`, `/legal/privacy` (`legal-page.tsx`, words in `legal-content.ts`): a reading page with nothing to sell: no plate, picture, action, close or motion. From 1024 px a rail beside the column names its sections and marks the one being read (`aria-current="location"`); it drives nothing. Sections can be linked (`/legal/terms#your-songs`). An unknown legal page is the 404 message (§3.11) inside the marketing shell.

### 3.3 Onboarding `/start` (focus shell)
**Two actions to the first slowed loop:** **Try an example song** (every way in is `ExampleLink`), then a press on a song on `/start`. Each press is a user gesture, so it opens the audio there and then (`audio-unlock.ts`), and the practice screen that follows plays into it. Reached without a press (a typed URL, a reload) the browser holds the sound back and the guide asks for Play: one action more.

- **`/start`** is a shelf of songs the learner knows, ready to play (`song-shelf.tsx`). A claim ("Pick a song you know"), what you play as one switch (Guitar, Bass, Piano, Drums, Vocals, Something else; on phones the icon over the name), and three songs, easiest first. It fits the screen on desktop and phones; a shorter one scrolls the page.
  - **A song is one button and its press is the whole choice.** No control is filled, since no action leads the others. Its picture is the song's record sleeve (`example-cover.tsx`, `26` §12.2; `apps/web/public/examples/{id}.webp`), what people know a song by before they read; a play mark sits on it, and under it the title, the artist and how hard the song is. On phones the three are rows, with the play mark at the end.
  - **Nothing is asked:** the song carries its loop, starting speed and tab level (`13` §1). "Something else" borrows the guitar songs on their chords and the line under the title says so.
  - The instrument comes from the URL, else the signed-in learner's Settings, else guitar, and is kept in the URL, so Back and reload keep it. It rides on into practice's URL (`example`, `instrument` beside `loop`, `speed`, `mix`, `level`).
  - Under the shelf, quietly, a song of one's own: Upload a file, Paste a link, Record yourself (visitors sign up first, then `/library?add=…`).
  - Signed in, a press adds the song to the library first (its play mark becomes a spinner); if that fails it says so under the shelf.
  - **States,** each in a frame of the shelf's own size so nothing moves when it resolves: loading (shimmers after 0.5 s only), the examples failed to load (Retry), no examples yet.
- **The guide** on the example's practice screen is one strip in the page's flow above the song map, never over the notation, the transport or a control, and of one height throughout, so nothing moves while the music plays. One live line at a time says what is happening now: getting ready → the loop going round (or "Press Play" when no sound has started after 3 s) → what Felt clean and Not yet do → saving. Beside it **Change** and × "Hide the guide" (`Esc`).
- **Change** opens the same shelf (a dialog; a sheet on phones; neither scrolls) with the song being practised marked "You're playing this"; a press on another opens it playing, a press on that one goes back.
- **Save** (visitors, after the first completed pass, once the music has stopped, never mid-pass): the strip offers to save the loop and passes to an account. Its sheet says what is at stake, then holds the auth card's own order (§3.4) without Google, and "Not now". Signed-in learners are never asked.
- **Saved** `/start/saved`: the saved song with its cover from the shelf and "Keep practising", then the next step, a song of one's own; a failed claim offers Try again; with nothing to claim it says so.
- The reading distance is not asked: it starts from the device and is changed in Display and reading (§3.7.4, §3.9).

### 3.4 Auth `/auth/*` (auth shell)
Username and password only (`25` §1), Google when the server has it configured. The layout follows claude.ai/login's; nothing of Claude's brand or copy is used.
- **The front door:** no navigation (§1). The h1 is a promise, not the mode's name; the form's accessible name and its button name the mode. One card holds every way in, in order: Continue with Google (only when configured) · Username · Password with a "Show password" toggle · the one filled button · the terms line · the line to the other mode. Under it, Try an example song. The card stays on the first screen at 1440×900 with Google and at 1024×768 without.
- **Errors** sit under their field as sentences (`auth.wrong_credentials` marks both fields; focus moves to the first field with an error). Create-account hints say there is no email, so nothing can reset a password.
- **Google that did not finish:** Better Auth returns to the same page with `?error=…`; the page says `auth.google_failed` and never prints the parameter.
- **Motion:** the column never animates on arrival; only the picture arrives.
- **Not here:** one form for both modes, placeholders as labels, "Last used".
- Both continue at `?next=` (same-origin paths only).

### 3.5 Library `/library` (app shell, home)
**Colour means playable:** the songs' covers are the only colour on the page, and a song that can't be played yet is grey, as a row instead of a cover. No borders or shadows. The page answers "where was I?" first and says each thing once.

1. **h1 "Library"** with **This week**: the time, what it came to (a figure of nothing is left out) and a bar per day whose height is that day's minutes. No streak count, no missed-day wording; absent when no day of the last seven was practised.
2. **The song on the stand** (`LeadSong`): the playable song opened last, with its cover, its waveform, **Resume at {time}** (the page's one filled control) and the notes (loop, ladder, best clean, the last session's first clean pass). The panel takes the colour of the song's still, blended as colour alone so the words keep their contrast; none under increased contrast or forced colours.
3. **The waveform is where to start from** (`StartPoint`): a slider opening at the place the learner stopped. Press, drag or arrow keys and the button follows ("Start from 2:10"); a press within about 1 % of the old place means exactly that place; Enter starts. The place travels as `?at={seconds}`; Practice leaves the saved clip unselected when the place is outside it.
4. **Worth a revisit:** up to three clips, each opening Practice on its bars; hidden on phones.
5. **Songs that can't be played yet** are hairline rows (`SongRow`) in two lists, **Needs you** then **Getting ready**: a grey cover, the title, the state as a `Status`, one line that explains it, at most one action and ⋯. A song being analysed names its stage and the time left; one that has stopped moving (`13` §4) offers Analyse again; one another tab or device is sending says so. Nothing says "3/8".
6. **Ready to practise** is the shelf of square **covers** (`SongTile`): title, "{artist} · {part}" and "· {n} parts" when an analysis found more than one. A plain ready song says nothing more; Chords only, Partial, "being analysed again" (`29` §6) and a new analysis that failed ("Your song stays as it was") say so. In the default order and unfiltered the shelf leaves out the song on the stand.
7. **A cover** (`SongCover`) is the **still of the video** the song was added from (`i.ytimg.com`, the one image host the CSP allows; `alt=""`); without one, the song's **waveform wrapped round its instrument**, ink as far as the learner got; before the song was ever decoded, the bare groove. The still and the example songs' sleeves (§3.3) are the only pictures the app shows that it did not make.
8. **The waveform** is `songs.waveform`: 96 loudness levels (0–100 of the loudest slice, from RMS) that Practice sends once it has decoded the audio (your part once its stem is in, the song before; `songs.update`). Null until the song has been opened once; a visitor's example sends none.
9. **A song's menu** (`SongMenu`) is the same from ⋯ and from right-click (Shift keeps the browser's): Practise from the start, Rename, Analyse again / Analyse with stems + tab (neither while one runs), Delete song.
10. **The shelf ends with the place for the next song:** "Add a song" and the drop hint. A filtered view, or a page with more to load, has none.
11. **Toolbar:** instrument pills, the title filter, a Show menu naming the active filter, and Sort. It appears from seven songs, or while a filter is on. Instrument choices are the parts the library's songs have (a song counts for every part it has, `29` §5); one instrument alone shows no pills. All of it stays in the URL; 24 per page with "Show more". A new filter keeps the songs on screen until its own arrive.
- **Opening a song** (a cover, a row, the stand, Practise from the start, or a song in Search) asks which part to practise first (§3.7.8, `?ask=part`). A clip under Worth a revisit opens straight on its bars.
- **Motion** (`26` §10): the first visit draws the waveform in once per visit to the app. Songs that are sorted, filtered, added or become ready travel to their new place, and opening a song carries its waveform to the song map; coming back plays it the other way. Browsers without view transition types cross-fade.
- **States:** the skeleton matches the final layout; load error and "no results" say what to do; a rename's toast offers Undo; the worker-offline line shows when songs are queued; offline, songs that need the server are grey and say "Needs connection". §4.
- Open: a song's sections and clips drawn on its waveform (s41b).

### 3.6 Add song
- **Container:** one block-scrolling column. A dialog on desktop (max 640), a full-screen sheet on phones. Header "Add a song" with "We work out every part. It opens when the analysis has finished." and Close. Opens from Add song (`A`), ⌘K, `?add=`, `/import`, or a dropped file. Focus starts on the chosen tab.
- **Tabs** File · Link · Record (the last used is remembered).
- **File:** before a pick, the drop zone. After it: name, size and length, Remove, the waveform preview; warnings that don't block as a glyph and words; blocking problems inline with "Choose another file"; the duplicate notice with **Open it** / Add anyway. Then **Title** and **Artist (optional)**.
- **Link:** the field with Paste; the error inline on blur and submit; a link already in the library has the duplicate notice; "Also download the video" as a switch row with its cost hint; the hint about sites and length.
- **Record:** the explainer before the browser's prompt; then timer and input level, `R` to start and stop, Count-in and Click switches; the take as a waveform with Play and Record again. A take longer than a song may be says so here. Closing with a take that was not added asks first ("Discard this recording?" Keep it · Discard the take). A browser that can't record offers "Use a file" and "Paste a link".
- **Analysis** is a pair of `ChoiceRow`s. There is no part question (`29` §6): a new song starts on the learner's own instrument (Settings → Account) and the analysis works out every part. Hand is the profile's setting. A used-up allowance says "Unavailable" with the reason right under it.
- **Submit is never disabled in advance.** Pressed too early it says what is missing beside the cause and moves focus there.
- **Footer:** "What works best?" · Cancel · **Start practising** ("Use this recording" on Record, "Add and analyse" on Link). Phones show only the primary, full width.
- **States:** cap reached (the limit, the reset date, See Plus; Lite still offered), Welcome available, offline (queues), unsupported or too long; an upload continues after the dialog closes, shown by the upload link in the shell as a `Status`.

### 3.7 Practice `/songs/$songId/practice` (focus shell)
Behaviour per `12`; this section fixes regions, states and copy. Three flat bars, told apart by ground and one hairline, never by cards or islands: the **top bar**, the **music** edge to edge, and the **transport** across the foot; **Loop** and **Mix** open as large dialogs over them only when asked for (`12` §1.1).

#### 3.7.1 Regions (wide: 1280 px and up)
```
┌ Top bar ──────────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Library  Title / "Artist · A minor · Auto-transcribed"  Guitar ▾ (Tab) Notes Chords  As played ▾   ? 6 unsure  Aa ⋯ │
├ Music (edge to edge, the full width) ─────────────────────────────────────────────────────────┤
│ Am ▁▁▁   → F  Next · in 2 beats    (the chord line, where the paper needs one)                 │
│ ⌐ Loop · bars 25–28 ¬                                                                          │
│ TAB  F        C         G         Am?                                                         │
├ Transport (one hairline above, opaque) ───────────────────────────────────────────────────────┤
│ Bar 26 ●○○○ of 92   waveform · loop band · now-line                                  1:04 / 3:50 │
│ ⟳ Loop       ⫶ Mix            Count-in  Click        ⟲  ⏮  ▶  ⏭     − 75 % +    ( 🔊 ━━━━●── )    │
│   Bars 25–28   Your part loud   1 bar     Off                       72 BPM                        │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```
The things done most while playing (back a bar, Play, the loop, slower, louder) are in the transport; nothing else takes height unless asked for. **Chrome steps back** after 2.5 s of untouched play: the top bar, the transport's helpers (Count-in, Click, Mix, Volume) and the paper's rare controls fade out; never Play, the loop, the speed, the song map or anything read. Any pointer movement, key, touch, wheel or keyboard focus brings them back at once. On touch the first tap only wakes them, so nothing unseen is pressed. Nothing leaves with a dialog or a popover open, on the Fix page, while a pass is being asked about, or under increased contrast.

- **Top bar:** leading, "‹ Library" ("Exit" for visitors), the title over the part line (artist, key, "Auto-transcribed"; the tempo is under the speed), and at that side's end the **part switcher** (§3.7.7). Centre: the **view switch** (§3.7.5) alone, on Play's centre line from 1024 px, so it is always in the same place. After it, what changes how the view is drawn: piano's **Hands** (from 1280 px) and the **view options** as one text button that states its value, naming only what the view on screen uses ("As played ▾": level, capo, tuning and fingering, or the instrument's own options; a tuning other than standard is named, "As played · Drop D", and one the recording sounds like is asked, "As played · Drop D?"). Trailing: the **unsure chip**, only while something is unsure (a "?" with nothing behind it reads as a warning), which opens the legend popover (`26` §5) ending with **Fix {n} unsure**; **Aa**, the Display popover; More (⋯), which holds exactly four rows: **Keyboard shortcuts** (`?`), **Progress**, **Video** (only when the song has a downloaded video) and **Fix the transcription** (`E`). Search is a button on touch screens; with a fine pointer ⌘K is the way. Every control is quiet at rest, so the music keeps the ink.
- **Song map (top of the transport):** the bar with one pip per beat, the clock, neither a control; the overview (your part's waveform, or the song's without stems; loop band with draggable edges and keyboard nudging; now-line) and the ruler. A tap seeks to the bar's start. Before the first downbeat the readout reads "–", never a bar 0. Section chips over it are open (s41b, `21` V3).
- **Music, edge to edge:** as many bars a row as fit legibly, one to four, set by the song's busiest bars. A bar too busy for the pane gets smaller digits down to the reading distance's floor (`26` §6.3; on the Fix page, down to the desk's); too busy even at the floor, the tab runs on one line that scrolls sideways, every note drawn apart. Bar numbers follow the song's own count. **The place:** the playhead the full height of the row, the current bar on `--bar-current` with its number at the chord's reading size, and in the last bar of a row a mark at the start of the next. The loop is a bracket with its badge. Nothing floats on the music but the count-in number and a URL import's video.
- **Chord line (head of the music):** only where the paper needs one: current and next chord for the lanes views, piano's keyboard, the vocal phrases. Tab has none (chords are over the tab). Its hand-off is `26` §10. **Over piano's Notes and Staff it is a beat ruler:** the chord playing stands at a now-line on the screen's centre, above the keys the learner is watching, and the chords ahead stand after it at their distance in beats (a tick a beat, a taller one with its number at a bar). Distance is the only count shown; "Next · in 3 beats" is read out. A name with no room before the next is left out until it has; a next chord beyond the ruler stands at its end with "Next · bar 12". Under 1024 px the now-line follows the chord from the left. The line is for reading: Hands and the options stand on it only where the top bar has no room (Hands under 1280 px, the options under 1024).
- **Transport (one toolbar, "Playback"; three groups in the same order at every width):**
  - **Tools:** **Loop** over the loop's bars ("Off" when none; ink edge while on) · **Mix** `X` over the mix in play ("Your mix" when it matches no preset) · **Count-in** `I`, each press the next of Off / 1 bar / 2 bars, kept on the clip · **Click** `T` · piano's **Wait for me** where offered.
  - **Position:** Restart `R` ("Restart loop" while looping) · Previous bar `←` · **Play/Pause** `Space` (64, the one filled circle) · Next bar `→`. Play is on the screen's centre line at every width from 641 px.
  - **Speed and volume:** − `,` · readout "75 %" over "72 BPM" · + `.` · the volume as one capsule in the bar: the speaker (**Mute** / **Unmute**) and the fader. Under 1280 px **Volume** over its level, which opens that capsule.
  - The accessible name joins a name and its value ("Count-in: 1 bar"). Every control is at least 48 px (44 on a phone) with no key printed on it; its tooltip names the key. An unavailable control says why to assistive technology. Space and Enter press a control only when the keyboard put focus on it; after a click or tap they stay Play.
  - After a looped pass the pass question takes the tools' place (§3.7.4). From 1536 px the pedal line follows the tools.
- **Loop and Mix dialogs** (§3.7.4): **closed by default**, one at a time, opened by their transport controls, `X` (Mix) and `?tab=loop|mix`. The head is the tool's name over what is set now; the foot is **Play** (the one filled control) with the place in the song, and **Done**. No ×: Done and `Esc` close it. It opens with focus on itself, so Space plays at once; keys and the pedal act as ever. **At 1280 × 800 every control is in view with no scrolling.**
- **Width:** from 1280 px the transport is one row, under it two (§3.7.2), so the helpers keep their words. **Spacing:** tools stand 8 px apart, the speed and the volume 16; from 1440 px 12 and 24; under 1024 px 4 and 8. Nothing overlaps or leaves the screen at any width from 320 px.

#### 3.7.2 Other layouts
| Layout | When | Arrangement |
|---|---|---|
| **Phone** | ≤ 640 wide (any pointer), or touch ≤ 640 tall | Top bar: back; **Part and view**, one button that opens a sheet with the parts, then the views (§3.7.7); Search; Aa; ⋯; the title is read out · the music at one bar a row · the transport in three rows: five equal cells, each its name over its value in words without a glyph (Loop · Mix · Count-in · Click · Volume), then the position, then the speed. The pass question, or the line saying what bar to tap next, takes the cells' place. No word clipped at 360 px; every control ≥ 44 px |
| Phone **Chords** view (glance) | Phone portrait, Chords view chosen, chords present | The current chord, the beats and the next chords at the reading sizes, in place of the music. Tab is the default view on every layout |
| **Loop and Mix dialogs** | Every width: Loop, Mix, `X`, `?tab=` | As §3.7.1, in columns from 1024 px; on a phone one column on the whole screen, Play and Done always at its foot |
| Tablet, and windows 641–1279 wide | Coarse pointer with shortest side > 640; any window under 1280 px | The transport is two rows: the tools with speed and volume, then the position with Play centred. At the stand, the reading sizes of `26` §6 apply |
| With video (URL import) | A downloaded video exists | Floating player over the notation's bottom right, closed by default, opened from ⋯ → Video (Larger / Smaller / Hide) |
| `stage` appearance | Stored `stage` | The layout of the device at no less than Music-stand sizes (`26` §2) |

#### 3.7.3 A song arrives: the waiting screen (`29` §6)
A song shows only its progress until its analysis has finished, then opens complete. What the learner watches is the song coming apart into its instruments; the same lanes are then the parts to choose from (§3.7.8).

- **When:** the song's only analysis is queued or running, or its upload is still on its way to one. A song with a finished analysis never shows it (§3.7.7 older songs; Analyse again).
- **Mounted:** the focus shell with "‹ Library" and the arrival screen. No transport, notation, mixer or audio engine, and no request for a stem or the source audio. It reads three small documents as they appear: the beats (tempo, metre), the chords (key) and the presence (where each instrument plays).
- **Content,** one column, no card:
  1. **The song:** its cover (grey until playable), the title and one line of what is known so far. Never "Untitled" beside a name the app has.
  2. What needs the learner: an interrupted upload, or one older than 7 days ("Choose the file"), a failed upload with Retry, each with **Cancel upload**, as while it is sending; an analysis that has stopped moving, with **Analyse again** (`13` §4). An upload on its way elsewhere says so and offers nothing.
  3. The processing-machine-offline line (`analysis.queued_offline`) when it applies; no time is promised then.
  4. **The step working now** with the time left, one bar (`role="progressbar"`, named by the heading, `aria-valuetext` = the running step) and the step's detail.
  5. **The lanes.** Before separation the song is one ink line; then it comes apart into a lane per instrument in mixer order, each in its stem's colour with the instrument's drawing and name. A lane says how far its part is, in words and a glyph: where the instrument plays (read out as "Plays through most of the song" / "about half" / "in places"), **Transcribing**, **Ready**, or **Not in this song** (not a failure). While the machine is off nothing moves. A Lite song stays one line.
  6. "You can leave this page. The analysis keeps going." (once there is one) · **Show every step** (a `StageList`, closed) · **Back to the library**.
- **Motion** (`26` §10): only changes animate; a page opened part-way shows what is there without replaying it.
- **Steps of a Full analysis:** Downloading (links) · Reading the audio · Finding the beat · **Separating the instruments** · Preparing the stems · Working out the chords · **Transcribing the parts** · Building the tab. The part transcriptions are one row from the first start to the last finish ("2 of 5 parts done"), so the list keeps one length whatever the song has.
- **ETA:** `13` §4; a padded range when uncertain; changes only when a stage finishes; never sits at 99 %; hidden if a remaining stage has no timing yet.
- **Announcements:** the polite live region says each stage milestone once (those that ended between two looks together), then "Analysis finished", or that the song couldn't be analysed. What was done when the page opened is not announced.
- **The move on** happens once, when the analysis is `done` or `partial`, in the same document without a reload. A song with two or more parts never practised, or opened from the library, goes to the part picker (§3.7.8). Otherwise Practice opens on the song's current part (or, if absent, the first part it has in mixer order, said once: "No piano in this song. Showing guitar."). A partial analysis opens with its banners.
- **Failed or stopped:** Practice with the failure message in the notation's place (§3.11): what happened, that it used no analysis, **Try again**, or only Choose another file when the cause lies in the song or link itself (`13` §7), Back to the library. The song's own audio still plays.
- **Soft failures** leave a usable partial song with the reason in plain words and two choices (Retry · "Practise with chords").
- **Example songs** are analysed already and open at once.

#### 3.7.4 Loop, Mix, the Fix page and overlays
- **Loop** (the Loop dialog):
  - The head says the loop's bars, length and best clean pass ("No loop yet" with none, "Loop off" while off) beside the switch **Repeat bars 25–28** (`L`).
  - **Bars:** "Tap the first bar, then the last." over the **bar map** (a cell per bar with its number and up to two chords; named "Bar 25: Am F, in the loop"; `Esc` lets go of a first bar), **From bar** / **To bar** steppers, **Length** 1 · 2 · 4 · 8 bars (keys `1` `2` `4` `8`; with no loop, **Loop from the bar playing**), **Move the loop** (`⇧←` / `⇧→`) and **Clear loop**.
  - **Each repeat:** the pause between repeats (None · 1 beat · 1 bar) and the switch **Ask how each pass went**.
  - **Saved clips** as rows, with Rename and Delete in ⋯ (Undo toasts, no confirm dialog) and "Save this loop"; a clip keeps its speed and mix.
  - **Speed ladder:** the switch, the rungs, a summary sentence, then every setting in place: Start, Goal, Step, Clean passes per step, Back down after misses, Count-in before each pass, At the goal (Keep looping · Stop).
  - Before the beat is found it says bar loops wait for it, and shows the saved clips.
- **Mix** (the Mix dialog):
  - The head names the preset in play or "Your mix". **Start from:** one radio group (**Your part loud** · **Minus-one** · **Original** · **Rhythm only**, the last only when both stems exist); on a song that doesn't have the part only Original and Rhythm only (`29` §6).
  - **Helpers:** **Click volume** (needs the beat) and **Hear the chords**.
  - **Stems** in mixer order, "Your part" first; "Rough" as a `Status`; each row the name, the fader with a tick at 0 dB, its readout in words, then **Mute** and **Solo** in words. **Solo dims the other stems and their readout says "Not heard".** Under them **Reset mix** and "Use as default for {part}".
  - Waiting for stems and stems removed each show a `Status`, and the helpers stay.
- **Progress** (a dialog, lazy; from ⋯, ⌘K and `?tab=progress`): the clip's name and bars; today as three `Stat`s (cold start today · clean passes · minutes); **Last 30 days** (solid: best clean pass of the session; dashed with square markers: the first clean pass, cold) with its text alternative; **Sessions**; **Warm up with yesterday's hard bars** on the first session after a day away; the **Weekly goal** switch (optional, no streaks, no reminders unless asked). With no clip selected: the song's clips with their best clean tempo, each looping it. Empty states say how to get a clean speed to show.
- **The Fix page** is a page of its own: §3.8 (behaviour: `12` §4). Leaving it returns to Practice as it was left: the part, position, loop, speed, mix and an open Loop or Mix dialog.
- **Legend popover** (`26` §5, from the unsure chip) and the **view options** menu ("Level, capo and tuning"; bass "Level and tuning"; piano options, melody options). For a tab it has, under the level and the capo, **Tuning** (a select naming each tuning with its strings from the lowest up) and **Fingering** (Easiest · Like the recording). While the learner has not chosen a tuning and the recording points to another one: "Sounds like Drop D", with **Use Drop D** and **Keep Standard** (`07` §6.1).
- **Key and pedal confirmation (PedalHud):** one quiet line ≤ 100 ms after the press: "{source} · {action}" ("Right pedal · Play"); 1.2 s; announced politely. Beside the music, never over it. It ignores the pointer, except "Pedal detected? Set it up", which links to pedal setup and stays 5 s.
- **Pass question:** after a pass while a loop is active and "Ask how each pass went" is on, the tools' place in the transport asks "Pass {n} at {speed} — how was it?" with **Not yet** `N` and **Felt clean** `C`, in the pedal's order (left again, right go), both outline. Nothing floats over the music; it leaves with the next pass.
- **Count-in:** the beat number centred on the notation, static under reduced motion. The one thing that may sit over the music, and only while it counts.
- **Shortcuts overlay** (`?` on desktop; ⋯ → Keyboard shortcuts on every layout): every key of §3.7.6, and one "Set up a pedal" link to Settings → Keyboard & pedal.

#### 3.7.5 Instruments
| Instrument | View switch (default first) | Over or beside the notation (chords sit over the tab; a strip shows only where the paper needs one) | Notes |
|---|---|---|---|
| Guitar | Tab · Notes · Chords | Chord + shape, Level and Capo. Chords view: a "Shapes in this song" row of chord boxes, Level Simple / As played, the chord sheet with section names and bar ranges at the left, four bars a line, beat slashes, the current beat's slash in ink | — |
| Bass | Tab · Notes · Chords | Chord, Level (Root notes / As played) | — |
| Piano | Chart · Notes · Staff, plus **Hands** (Both hands · Left · Right; the other hand at 45 %, audio unchanged) | Above the roll and the staff: the beat ruler (§3.7.1). Above the chart: chord + keyboard + beats + "Next · in 3 beats"; legend "L left hand · R right hand (quiet)" | **Wait for me** in the transport where Web MIDI exists: a toggle whose word says "MIDI keyboard", then the keyboard it hears; locked with "on Plus and Ultra" on Free. **Piano options**: level (Simple (triads) · As played; notes, staff and chart follow it), on the chart also the voicing and the hands of its keyboards, "Wait for: Exact keys · Any octave" |
| Drums | Grid · Staff · Chords, plus **Level** (Main groove · Simplified · As played) in the top bar | Above the grid: "Bar 10" + "2 e &" (tabular figures) + beats; the letter key line | The mixer has the drum stem whole. Hint card: "Both feet busy? Start and stop with a MIDI pad or the space bar, and turn on 2 bars of count-in." |
| Vocals | Melody · Chords | The phrase strip | — |
| Something else | Chords | Chord | — |

#### 3.7.6 Keys and pedal
Every practice action has a key, listed in the shortcuts overlay (transport tooltips name theirs; the screen prints none), and every press is confirmed in words (§3.7.4). Behaviour is `12` §8.

| Key | Does | The control that does the same |
|---|---|---|
| `Space`, `Enter` | Play / pause | Play |
| `←` / `→` | Restart the loop, or back a bar / next bar | Previous bar, Next bar |
| `R`, `Home` | From the top (of the loop while one is on) | Restart |
| `1` `2` `4` `8` | Loop that many bars from the bar playing | the lengths in the Loop dialog |
| `L` | Loop on / off (no loop yet: loops the bar playing) | Loop |
| `Shift` + `←` / `→` | Move the loop back / forward by its own length | the Loop dialog |
| `,` / `.` | Slower / faster by 5 % (`Shift`: 1 %) | − and + |
| `Shift` + `5` … `0` | Speed 50 … 90 %, 100 % | the speed's − and + |
| `I` | Count-in: off, 1 bar, 2 bars | Count-in |
| `T` | Click (metronome) on / off | Click |
| `C` / `N` | Felt clean / Not yet | the pass question |
| `M` | Mute your part | the Mix dialog |
| `X` | Open or close the Mix dialog | Mix |
| `V` | Next view (Tab, Notes, Chords) | the view tabs |
| `B` | Next part (§3.7.7); a song with one part says so | the part switcher |
| `U` | Show or hide the uncertainty marks | the Display popover |
| `J` / `K` | Next / previous unsure spot (on Practice: opens the Fix page on it) | ⋯ → Fix |
| `E` | Fix the bar playing (on Practice: opens the Fix page on it) | ⋯ → Fix |
| `Y` (Fix page) | What the main button says, then the next spot | the main button |
| `1` … `5` (Fix page) | Choose an answer, in the order shown | the answers |
| `←` / `→` (Fix page) | Previous / next spot, as `K` / `J` | Previous, Skip |
| `Delete`, `Backspace` (Fix page) | Choose "No note here" (`Y` takes it out) | the answer |
| `⌘Z` / `⇧⌘Z` (`Ctrl`) | Undo / redo an edit (Fix page) | Undo, Redo |
| `Esc` | Cancel a loop being chosen (in the music or the bar map), else close the dialog or popover in front, else leave the Fix page for Practice | Back to practice |
| `[` / `]`, `P` | Previous / next phrase, the phrase's first note (vocals) | the phrase strip |
| `?` | The shortcuts overlay (desktop) | ⋯ |
| `⌘K` / `Ctrl K` | Command palette | search |

- **The pedal has two sides and one rule: left means again, right means go.** `PageUp` is the left side and `PageDown` the right out of the box (AirTurn mode 3); Settings → Keyboard & pedal learns any other key for either side. The transport says what each does once a pedal has been pressed (from 1536 px):

| Moment | Left (again) | Right (go) |
|---|---|---|
| Playing or paused | Restart the loop / back a bar | Play / pause |
| The pass question is up | Not yet | Felt clean |
| The Fix page | Hear it again | Hear it; once heard, the main button |

- `↑` / `↓` never change speed: until a pedal is set up they show "Pedal detected? Set it up".
- Keys act while a popup that belongs to practice is open (the Loop and Mix dialogs); any other popup, and any text field, owns its keys.
- With single-key shortcuts off (WCAG 2.1.4), letters, digits and `Shift` + digit are inert; `Space`, `Enter`, `Home`, the arrows, `PageUp` / `PageDown` and learned keys keep working.

#### 3.7.7 Parts (`29` §6)
A song analysed once has every part the analysis found. The learner moves between them; nothing is analysed again.

- **Where:** in the top bar left of the view tabs (the views are the part's): a select-like control with the instrument's drawing, named for the part practised (accessible name "Part: Guitar"); key `B`. With it in the bar the part line leaves the part out.
- **The menu** (named "Parts in this song" to assistive tech, with no heading; it looks like every select): the part being practised first and highlighted as it opens, until the pointer or a key goes to another; then the other present parts in one fixed order (guitar, bass, piano, drums, vocals); all radio items, the current with a **check** (never colour alone); a part that opens on its chords says **Chords only**; then one quiet line for parts looked for and not found. Absent parts are not listed and no part is ever "getting ready": the screen exists only when every part is done.
- **Phones:** the bar has room for one centre control, so the part and the view share it: **Part and view** (accessible name "Part and view: Guitar · Tab") opens a sheet with the parts, then the views. Choosing either closes the sheet.
- **One part:** a song with one present part and nothing to find shows no switcher; the part stays in the part line. A Lite song shows none.
- **Switching** changes the notation and its views, the level, capo and tuning tools, "Your part" in the mixer and the part's own view and mix. It keeps the position, play state, speed, loop and every clip. The audio is not reloaded and playback has no gap. The Fix page has no switcher: it works on the part Practice had. The key and pedal line confirms "Part · Bass" at once; the screen follows when the next part's music is ready, the previous part left whole until then, so the notation never gives way to the chords in between. The part is saved with the song (debounced, with the resume state) so it opens on it next time; each part's view, mix, tuning and fingering are remembered (`PlayerState.parts`).
- **Keys:** `B` is "Next part" (wraps; on a one-part song it says "This song has one part"); learnable for a pedal. ⌘K lists "Part: {part}" for each other part.
- **After a pick by pointer** focus goes to the page so Space is still Play; from the keyboard it returns to the control.
- **Older songs** (analysed for one part, before song-level analysis): the menu lists the one part, then **Find the other parts**. It re-runs the analysis (free: `29` §4). The song stays practisable while a line above the music and the menu say the rest is being found, and it moves to the new analysis when that has finished and playback next stops. If the new analysis fails, a toast says so and the song stays as it was. It never goes back to the waiting screen. An example song has no audio of its own to analyse again and never offers it.
- **Mixer:** §3.7.4.

#### 3.7.8 The part picker (`29` §6)
Each time a song is opened from the library, and the first time it opens after its analysis, the learner sees what is in it and chooses what to practise. It is the arrival screen (§3.7.3) in its second mode, so the lanes watched while waiting are the parts chosen from; nothing is a modal.

- **When:** the song's latest analysis is a finished (`done` or `partial`) song-level analysis with two or more present parts, and the song was opened from the library (`?ask=part`) or has never been practised (its saved `player_state` is empty), whether the learner waited on the page or opens the song later. Never for a visitor's example, a Lite song, an older part-level song, a one-part song, or a song whose summary cannot be read: those open on Practice. Once a part has been started, or there is nothing to ask, `ask` leaves the address: a reload, a bookmark and the way back from Fix open on Practice, where the part is changed (§3.7.7).
- **Content:** the cover now in colour; **Choose your part**; the present parts as one radio group in mixer order, each a row: the instrument's drawing and name ("Your instrument" beside the one the learner plays), what the part opens on in words, "About 1 in 10 notes unsure" where the transcription is unsure of a share worth saying (`02`), its lane, and **Listen**. Absent parts are one quiet line. The page's one ink pill names what it starts: **Practise guitar**.
- **Chosen already:** the part the song is saved on (the last one practised, or at first the learner's own instrument) when the song has it, else the first present part.
- **Listen** plays that part's stem alone from where it first plays at length, up to 15 s; pressing it again, or another row's, stops it. One part at a time. The only audio the screen asks for, and only on that press. A stem that can't be played says so and the choice still works.
- **Keys:** the rows are native radios (arrows move the choice, Tab reaches Listen and the pill); Enter starts.
- **Starting** saves the part with the song (`songs.update`: `instrument`, and a first `player_state` when there is none), then Practice takes the picker's place in the same document, opened on that part: a new song from the top, a practised one at the place, speed and clip it was left at (or `?at=`), with the part's own view and mix (`13` §5). The polite live region says "Analysis finished. Choose your part." when the picker appears.

### 3.8 Fix `/songs/$songId/edit` (focus shell)
A page that asks **one question at a time** about what we weren't sure of: see the spot, hear it, decide, and the next one comes (why, and what is deliberately not here: `12` §4). Someone who can't read notation should know on first sight what is asked, how to hear it, what the choices are and how many spots are left.

**Regions,** in the same order at every width:

| Region | What it holds |
|---|---|
| Top bar | "‹ Back to practice" (its glyph alone on phones) · **Fix the guitar** over the song's name · **Undo** and **Redo**, only once something was edited (tooltips name what they take back) · **Your edits** and **Beat is off?** (in ⋯ under 1024 px) |
| Music | The part's notation, taking all the room that is left. The spot's bars are washed and brought to the middle. A tap on a note, a chord or a bar asks about that instead |
| Progress | A 2 px line that fills with the share of spots checked; "**3 spots left**" opens the list of them (where, what, "wrong about 1 in 3" for notes, "skipped"; the current one with the ink edge). At the other end the last decision, "✓ Changed G to Em in bar 7", with **Undo** |
| Question | The question, and one sentence with what we wrote, where, and, for notes, how often a guess like it is wrong |
| Hear | **Hear it** (64 px) repeats the spot's bars. **What plays:** Recording · Both · Answer. **Speed and sound** opens the speed and "Only the guitar" |
| Answers | One tile each, a radio group; the first is always "Written now". Choosing one plays it |
| Foot | ‹ **Previous** · **Skip** · the main button, which says what it will do |

**Questions and answers**

| Spot | Question | Answers | Main button |
|---|---|---|---|
| Chord | "Is this chord right?" "We wrote G in bars 7–8, but we aren't sure." No number: chord scores are not calibrated | What is written, up to three others ("another guess", with their shapes on guitar), **Another chord** "Type its name" | "Keep G", "Change to Em" |
| Note | "Is this note right?" "We wrote string 2, fret 3 in bar 4. …" ("Is this note too high or too low?" when the octave is the doubt) | What is written, "A little lower", "A little higher" (or an octave), **No note here**, **Something else** "Another place or length" | "Keep this note", "Change to fret 4", "Take it out" |
| Mostly-unsure bar | "Are these notes right?" "Listen to the whole bar. If it sounds right, keep all of it. If something is off, check the notes one by one." | — | "Keep all 5", beside **Check one by one** |
| A bar the learner tapped | "What's wrong in bar 5?" "Pick the chord or the note to change, or tap it in the music." | The bar's chords and notes | — |
| Something we were sure of | "Change this chord?", "Change this note?" | As above | "Leave it as it is" until another answer is chosen |

- **One filled control.** The fill is on Hear it until the spot has been heard, then on the main button; it is never a gate: deciding without listening works.
- **"Also change the 3 other G chords in this song"** is a checkbox under the answers while a different chord is chosen.
- **After a decision** the next open spot comes by itself, still playing if it was. **Skip** leaves the spot unsure and goes on.
- **The end of the queue:** a check, "**That's every spot checked**", "You kept 3 and changed 2.", "Practice now uses the music as you left it.", with **Back to practice** (filled) and **See your edits**. With spots skipped: "2 spots are still unsure", "Skipped spots stay marked in the music, so you can come back to them any time.", **Go through the 2 left** and Back to practice.
- **Nothing to check:** "**Nothing to check**", "We're sure of everything we wrote here. If something sounds wrong, tap it in the music to change it.", Back to practice.
- **Your edits** (a dialog): every edit with **Revert**, the switch **Show original** ("The music as it was before your edits."; while on, a line over the music offers **Back to your version**) and **Revert all edits**, the page's one confirmation ("Revert 12 edits?", Cancel focused).
- **Beat is off?** (a dialog), in what is heard: "The count is too fast" / "Count half as many beats.", "The count is too slow" / "Count twice as many beats.", "Bars start in the wrong place" / "Start every bar one beat later.", each with **Try it**.
- **Offline:** "Saved on this device" beside the last decision. **An edit the server refuses** is put back, and an alert says "That change couldn't be saved, so it was put back. Try it again." **The recording doesn't load:** Hear it gives its place to "The recording didn't load, so this can't be played. You can still answer."
- **Announcements:** the question and the last decision are polite live regions, a refused edit an alert.

**Layout**

| Width | Arrangement |
|---|---|
| ≥ 1024 px | Music above; under it the question and Hear on the left, the answers on the right, the foot under both, on the music's own margins (at most 90 rem) |
| 641–1023 px | One column; the answers in one row |
| Phone, upright | One column; answers two across without shapes; What plays is inside Speed and sound; the main button takes the foot's width |
| Phone, on its side | The music on the left half, the question on the right; Hear it is 48 px so the answers show without scrolling |

- **Keys and pedal:** §3.7.6. On a keyboard, a row of hints under the answers says "Space hear · 1–5 choose · Y done, next · J skip ahead".
- **Search:** `part` (the part Practice had), `bar` (1-based, as `?loop=`), `end`, `note`, `chord` (what was tapped), or `step=next|previous` (`J` / `K`). Without them it opens on the first spot of the queue. `/songs/$songId/practice?tab=fix` redirects here.
- **Title:** "Fix · {song} · Splitune". The loading and error states are Practice's. A song whose analysis has not finished goes to Practice's waiting screen (§3.7.3).
- **Way back:** "‹ Back to practice", the main button at the end, `Esc`: history back to the Practice entry that opened the page, restored as it was left (`12` §4); with no such entry (the page opened from a link), Practice of the song.
- **Code:** the route (`$songId.edit.tsx`) and `fix-page.tsx` load only here; the practice route's budget (`28` §3.1) never carries them.

### 3.9 Settings `/settings/*` (a dialog over the library)
Settings opens over the library, which stays mounted behind it with its filters and scroll (`routes/_app/_home.tsx`, `features/settings/settings-dialog.tsx`). An address opened directly (an email, a checkout's return, practice's "Set it up") shows the same dialog.
- **Frame:** 960 px wide and up to 800 tall, the same in every section: a title bar with **Close**, the section list down the left with the app's version ("Splitune 1.0.0") and a quiet **Changelog** button at its foot, and the section beside it, which is all that scrolls. Below 768 px it fills the screen and the list is one line of tabs.
- **Leaving:** Close, `Esc`, a press outside or Back, to the library. A field still being edited is saved first. Changing section replaces the address, so one Back leaves Settings.
- The changelog, Delete account and the upgrade sheet open over it and dim it.

The section list is three groups set apart by a short hairline, no group names: Account · Billing · Usage, then Display & practice · Keyboard & pedal, then About. Rows are plain: label and hint left, control right. Each field saves on its own and says so.
- **Account:** opens on who is signed in: their initials, their name and "You sign in as {username}" (the email for a Google-only account; read-only), with **Sign out** beside them. Under it the profile asks in questions ("What do you play most?"). **Privacy and data:** the training opt-in, the export (its retry sits inside the failure message) and, closing the page, Delete account; the confirmation lists what goes; the re-auth Confirm is never disabled and shows a field error. Controls that need a connection say "Unavailable offline" in their names. **Billing:** §3.10.
- **Usage:** the plan's name beside the h1; allowance meters (tracks edged so an unused one is visible) with words beside them; Refresh and "Last updated {time}".
- **Display & practice** ("Saved on this device"; Left-handed is on the account and says so), every choice a Select so the controls share one edge:
  - **Appearance:** Theme as three pictures of the practice screen, each in its own theme (Light · Follow my device, cut on a slant into both · Dark; `stage` stays a valid stored id with no choice and shows as Dark), then Increase contrast and Reduce motion.
  - **Reading:** a sample of the music at its real size, drawn as the notation draws it, over the settings that change it: where the screen is, Reading size, Hyperlegible font, Show uncertainty, Playhead. The sample keeps one height, so nothing moves while the size is dragged.
  - **Notation** (how it follows the music, Left-handed), **Practice defaults** (starting speed, count-in, rest), **Speed ladder** (on for new loops, clean passes per step) and **Sound** (Sound delay).
- **Changelog** (`changelog-dialog.tsx`, words in `changelog-content.ts`): a dialog, newest first, a hairline between releases: version and day, one sentence, then what it brought a player in their words (no commits, no internal work).
- **Keyboard & pedal** ("Saved on this device"):
  - **Page-turner pedal:** a drawing of a two-sided pedal. The page listens to every key with nothing to focus first: a press goes down on its side of the drawing, and the line under it names the key and what it does on the practice screen (`↑` / `↓` before setup: choose Change). Under each half stand its side, its one meaning (Again, Go), its key and **Change**; while a side waits for its key its half is dashed and the line asks for it. **Reset** appears once a key has been learned. The pedal's own keys do not scroll the page while the drawing is in view.
  - **Shortcuts:** the single-key switch (off, the caps it silences are dashed), a search field, then every key in the `?` overlay's groups (`shortcut-groups.ts`, one list for both). Each action's row ends in a pedal button that learns a key for it, for a pedal with more than two buttons; the fixed keys have none. A key learned for one action leaves the action that had it by default.
  - The guided pedal wizard is s43 (open).
- **About:** opens on the app as Account opens on its owner: the mark, the name and its one promise, then **Version** (version, commit and build date, with **Copy** for a problem report; on a phone the only place the version shows) and **What's new** (the latest release's sentence; **See changes** opens the changelog).
  - **What listens to your songs:** the models by what they do for a player (`about-models.ts`, from the register's `used_in`): separating the parts, chords and sections, then each instrument. Each job is folded with its count; open, every model links to its source. Under them, the provenance register.
  - **Fonts:** each shown in its own face over what it is for; choosing one opens its licence.
  - The page closes on the personal-mode line and links to Help, Terms and Privacy.

### 3.10 Billing (`/settings/billing`; the checkout in the bare shell; personal mode `25` §2)
Billing is also the mock provider's portal: its actions go through the portal session and the webhook, so nothing leaves Settings to change a plan.
- **Order:** the outcome line (after an action, or `?checkout=`), then the plan block, the no-charge line, **History**, **Cancellation** last. Usage's figures are not repeated here.
- **Plan block:** the plan's name (its h2), one line of what it includes (allowances from `/me`), then what happens next: the Welcome line on Free, "Renews on {date} · {price}" (the date alone, with Try again, if the price fails), "{plan} stays active until {date}…" when cancelling, the past-due line, or the refund's date when the latest history entry is a refund. A `Status` only when something needs attention: Payment failed or Ending. A plan that moves down says when and to which. The way to the plans page: **See Plans** (primary) on Free, **Adjust plan** (outline) on a paid plan. Before it, **Resume {plan}** when cancelling or **Keep {plan}** when moving down (primary).
- **Plans page** (`/plans`, `features/billing/plans-page.tsx`; bare shell at the page's width, **‹ Back to Billing** in place of the wordmark): Plus and Ultra side by side (stacked below 640 px) under one Monthly / Yearly switch. There is no card for Free: moving down to Free is Billing's Cancellation. The whole page fits a 900 px tall desktop window without scrolling (shorter windows and phones scroll). The switch starts on the account's own period, else monthly. Each card: mark, name ("Your plan" on its own), who it is for, price, its one action with the line that says what follows, then what it adds to the plan below.
  - **Up:** Get Plus / Get Ultra, to checkout; a cancelled checkout comes back here. The next plan up is the page's one primary.
  - **Down:** Downgrade to Plus, an outline: one tap, starts when the paid period ends (`23` §7). Then that card says "Starts on {date}" and **Keep {plan}** (primary) undoes it. Not offered when past due. A cancelled plan's card offers Keep too.
  - **Own plan:** its renewal date, or **Switch to yearly / monthly** when the other period is chosen (not when past due).
- **History** (any account that ever subscribed): `GET /v1/billing/history`, newest first, what happened and its date. No amounts, no invoices, no receipts. Five rows, then "Show all {count}". Failure offers Try again.
- **Cancellation** (a paid plan that isn't cancelling): what cancelling does and **Cancel {plan}**, the `destructive` outline: last in the page and in Tab order, never filled (`14` §4.4: one tap, then Resume undoes it).
- **After an action** the outcome line at the top takes focus. Offline: one line above the plan says changes need a connection, and an action tried offline moves focus to it rather than repeating it. Back from checkout: "You're on Plus." or "Checkout cancelled. Your plan hasn't changed." (not focused).
- **States:** Free, checkout cancelled, Plus monthly and yearly, Ultra, cancelling, moving down, past due, refunded, lapsed, prices and history failed, offline, a failed action (`features/settings/billing-settings.stories.tsx`); the plans page's in `features/billing/plans-page.stories.tsx`.
- **Upgrade sheet:** what the plan gives, Monthly / Yearly as `ChoiceRow`s, "Cancel anytime in one tap.", **Continue to checkout** before Not now. It sells the plan above the account's own: from Free, Plus, with a link to compare with Ultra; from Plus, Ultra's prices and that it starts today in place of Plus. If prices fail the benefits stay and Continue says why it is unavailable.
- **Mock checkout** (`/billing/mock-checkout`): the plan's name, its price and the renewal note, then **Start {plan}** (primary) and Cancel (quiet), then the no-charge line. No card fields and no outcomes to rehearse: a failed payment or a refund reaches the webhook only as a signed event (`25` §2). A failed Start leaves both buttons usable; prices that fail offer Try again. An expired link tells a signed-out visitor to sign in first, and a signed-in one to start again from Settings → Billing.

### 3.11 System pages, banners, dialogs and toasts
A system page (unsupported, 404, error, account deleted) is a plain message at the top of the bare shell's column with no card: a one-sentence h1, one supporting sentence, one filled control and a text link; where it leads depends on being signed in (library, or Home and the example song). The error page says what Reload does and that the learner's data is safe. A banner (offline, worker offline, update ready, in-app browser) is one quiet line with a `Status` glyph and words, never a tinted bar; its action (Reload) is outline. Toasts sit bottom right (bottom centre on phones), above a bottom bar or the practice transport, on `--raised` with a hairline.

| Item | Content | Action |
|---|---|---|
| Unsupported browser (bare) | h1 "Splitune can't run in this browser" + `system.unsupported` naming the missing feature in plain words + the supported-versions line under Details | Copy link · "Your library is still available" |
| Analysis failed (card in practice and library) | Icon + h3 by reason + the reason's sentence + "This didn't use an analysis." | **Try again** (primary), unless it can't help (`13` §7) · the reason's alternative. A refusal by the server is shown |
| A part didn't load (practice) | "We couldn't load {parts}…", the rest plays; or the list of the stems can't be read: the song plays as one track | Try again |
| Worker offline banner | `analysis.queued_offline` | — |
| Offline banner | `system.offline` | — |
| Update ready | `system.update_ready` | Reload (never during playback) |
| Rough-part banner (practice) | Your part didn't separate cleanly, so the tab may be rougher | Show chords instead |
| In-app browser | `system.in_app_browser` + platform hint | Copy link · Dismiss |
| iOS install hint (app shell) | Tap Share, then Add to Home Screen | Dismiss |
| Screen can't stay on | `practice.screen_tip` | Close |
| Playback interrupted | Paused by another app or a call | Tap to resume |
| 404 | "404" in tabular figures + sentence + hint | Go to library |
| Error boundary | `system.error` + error id (copyable) | Reload · Go to library |
| Confirm dialog | h3 `delete.song_confirm` + `delete.song_confirm_body` | Cancel · **Delete song** (destructive solid) |
| Rename dialog | "Rename song", Title field | Cancel · Save |
| Delete account | `delete.account_confirm`, then "Confirm it's you" | Cancel · Delete account |
| Toasts | "Renamed." · "Song deleted." · "Analysis started." · error "An edit couldn't be saved, so it was undone." (`role="alert"`); the Fix page says what was saved in place, not in a toast (§3.8) | — |
| Empty library | §4 | — |

### 3.12 Command palette (app and focus shells)
The active row is a 1.5 px ink edge and hover is the only fill; song rows lead with the instrument's drawing; Add song shows its `A` key. A `Dialog` with a 52 px field "Search songs, clips and actions" (17 px) + `Esc`; results grouped **Songs**, **Clips** ("Chorus riff · Northbound Lights · bars 25–28"), **Actions**; the typed text bold in results; ↑/↓ move, Enter runs (its `Kbd` on the selected row). Actions: Add song · Loop bars {a}–{b} (typed "loop 17-20") · switch view · "Part: {part}" for each other part · Dark / Light / Follow my device · Set up a pedal · Display and reading · Settings sections · Sign out. Each shows its key where it has one. Add song has no global chord: ⌘/Ctrl N is reserved by browsers. Lazy-loaded.

## 4. States catalogue
| Screen | Empty | Loading | Partial | Error | Offline |
|---|---|---|---|---|---|
| Library | Drop-style panel (`library.empty`, `library.empty_body`) · **Add song** · Try an example | Skeleton of the stand (cover, waveform, button) + a heading + 10 square covers | Rows under Getting ready with their stage and time left | Inline "We couldn't load your library." Retry (cached cards stay) | Cached songs shown; others grey with "Needs connection" |
| Library filters | "No songs match. Try another search or filter." · Clear filters | — | — | — | — |
| Add song | Drop zone | "Reading the file…" on the file card | Upload continues after closing (library card + the waiting screen) | Per §5.6 | `import.offline` (queues) |
| Practice | — | Skeleton of the regions (top bar, the paper with staff lines, the flat transport standing where the real one will, rising in once); "Loading your song…" after 1 s | The waiting screen until the analysis has finished (§3.7.3); a partial analysis opens with its banners | Per-layer inline reasons; a failure card only when the song never loaded or is gone (a later read that fails changes nothing on screen) | Stems kept on the device play (`10` §6); otherwise "This song isn't saved for offline yet." |
| Practice tools and Fix | Loop: "No loop yet", with the bar map asking for the first bar; Progress: §3.7.4; Fix: "Nothing to check" (§3.8) | Skeleton rows | Mix before stems: what it waits for, as a `Status`; the helpers stay | Inline; an edit the server refuses is put back (§3.8) | Edits queue ("Saved on this device") |
| Settings | — | Field skeletons | — | Inline per field | Read-only with notice ("You're offline. These settings need a connection." on Privacy) |
| Command palette | "No matches. Try a song title or "loop 17-20"." | — | — | — | Songs only from the cache |

## 5. Content design
### 5.1 Voice
**A calm coach who knows music.** Plain words, short sentences, real numbers, honest about uncertainty, encouraging without hype. Errors follow "what happened, what it means, what you can do".

| Do | Don't |
|---|---|
| "Unsure: we'd guess wrong about 1 time in 3" | "Our AI perfectly transcribes any song!" |
| "Pass 2 at 75 % — how was it?" | "🔥 You're on fire! Don't break your streak!" |
| "You've used this month's 5 Lite analyses. They reset on 1 Dec." | "Oops! Limit reached. Upgrade now!" |
| "Pick up where you left off" · "A cold first pass shows what stuck." | "You haven't practised in 3 days." |
| "Saved on this device", "Changed G to Em in bar 7" | "Your fixes train our AI." |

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
| Speed · Speed ladder | Playback rate as % of the original · stepping up after clean passes | Tempo (except the BPM readout), trainer |
| Analysis | Full or Lite processing; "Welcome analysis" for the free first Full | Credit, token, job |
| Auto-transcribed | Machine-made notation | AI-generated, perfect |
| Sure · Probably · Unsure | Confidence levels | Error, wrong, low-confidence |
| Edited by you · Fix | A corrected mark · correcting the transcription | Override |
| Dark · Light | The themes | Dark mode, light mode, Night Rehearsal, Daylight |
| Stand view | The tablet layout for a music stand (open, s43) | Stage mode |
| Pedal | A page-turner pedal | Foot switch, HID |

### 5.3 Style rules
- Sentence case for everything, including buttons and titles. Product names keep their case (Splitune Plus); the wordmark is lowercase, the name in copy is "Splitune".
- Buttons are verbs naming the outcome: "Start practising", "Delete song", "Resume practice" — never "Submit", "OK", "Yes" (a confirming answer names the thing: "Yes, guitar").
- Numerals always; non-breaking space before units: "70 %", "84 BPM", "−3 dB" (U+2212), "0:45", "1:02:10"; "1 h 20" for practice time. Speed as % first, BPM second; the ladder goal as "→ 100".
- Bars: 1-based in UI and URLs ("bars 17–20", en dash); "Pickup" for bar −1; beats 1-based ("Bar 12, beat 3"); bar.beat as "26.3".
- **Uncertainty as frequency:** "about 1 in 3", "we'd guess wrong about 1 time in 3"; never a percentage or decimal probability. Round to 1 in 2 / 3 / 4 / 5 / 10 / 20.
- Dates: "1 Dec", "1 Dec 2027" when not this year; relative up to 7 days ("yesterday", "3 days ago").
- No exclamation marks except success the user caused ("You're on Plus!"), at most one per screen. No emoji.
- Errors never blame and never show raw codes; technical detail behind "Details".
- Accessible names match visible labels (WCAG 2.5.3); icon-only buttons use the verb ("Play", "Restart loop"); state goes into the name ("Count-in, 1 bar, on").
- Prefer two short sentences over an em-dash join ("Processing machine offline. Your song is queued…"); the em dash stays in fixed phrases ("Pass 2 at 75 % — how was it?").

### 5.4 Message formula
**What happened** (one sentence) + **what it means for you** (optional) + **what you can do** (action buttons). Example: "The upload stopped. Check your connection and try again. [Retry]".

### 5.5 Motivation and progress UI
- Show competence evidence: best clean tempo per clip, the 30-day chart, **the first clean pass next session** (the honest retention measure), "+10 % on Chorus riff" this week.
- Seven day bars (Library): as high as the day's minutes, a short dash for a day without practice; never a streak number, never "missed".
- Goals are optional and weekly (the Weekly goal switch is off by default); no daily quota.
- No streak counters, leaderboards, badges, confetti, loss-framed notifications or red notification dots. Missed days are never mentioned.
- Notifications only when asked, and neutral ("Paper Boats is ready to practise." — s44, open).

### 5.6 Message catalogue
Keys are Paraglide `area.situation`; the copy is in `apps/web/messages/en.json`. The catalogue keys that tests pin, with their exact copy (non-breaking spaces before units, §5.3), are `CATALOGUE` in `apps/web/app/copy-keys.test.ts`, which also checks that every key the code uses exists and that screens carry no hard-coded user-facing strings. A copy change edits `en.json` and that test together.

Pipeline `reasons` codes (`05`) map to `analysis.reason.{code}` keys with the same formula; an unknown code of a **failed analysis** falls back to `analysis.failed`. A stage that only fell back (the song is there) says nothing when its `fallback_reason` has no copy of its own.

**Codes from the contracts → keys.** The UI renders by code only; `ErrorEnvelope.message` is for logs, never shown as-is.

| Contract code | Key |
|---|---|
| `ViewReason.notes_unavailable` · `notation_not_supported` · `rough_stem_low_conf` | `practice.reason.<code>` |
| `ViewReason.low_confidence` | `practice.chords_only` |
| `invalid_input` · `unauthenticated` · `conflict` · `rate_limited` | `error.<code>` |
| `forbidden`, `not_found` | `error.not_found` |
| `file_too_large` · `too_long` · `unsupported_media` | `import.too_large` · `import.too_long` · `import.unreadable` |
| `url_unsupported` · `url_download_failed` · `url_bot_check` | `import.url_unsupported` · `import.url_failed` · `import.url_bot_check` |
| `analysis_cap_reached` | `plan.cap_lite` / `plan.cap_full` / `plan.cap_full_plus` by `details.type` |
| `pipeline_unavailable` | `analysis.queued_offline` |
| `internal_error` | `system.error` |
| `rights_warranty_required`, `taken_down` | Dormant in personal mode (`25` §8) |

### 5.7 Copy rules
`en.json` holds the current copy. What binds a change to it:
- **Retired names stay out of copy:** Import (use Add song), Backing (Band), Night Rehearsal, Daylight, Stage as a theme, "Pick another" and the part question (`29` §6), the progressive "what works now" states, handedness radios (a Left-handed switch instead), a score surface.
- **Honesty gates:** a page never promises what isn't built. The public pages state no site-wide accuracy figure: Home gives each part the range of its test sets. Numbers (scale, plan allowances, fair-use limits, the Welcome count) are passed into strings from their source (`accuracy-data.ts`, `GET /v1/billing/plans`), never typed. Offline: the app, library and example songs open without a connection; a learner's own song does once its stems have loaded, until the device needs the room (`10` §6), so copy never promises that a song is saved for good.
- **Onboarding (§3.3) says what is happening now, never what to do next time:** `/start` says what a press gives ("Your part, on its own, slowed down and looped."), the guide's lines name the loop and speed from the player (`start.guide_*`), Save says what is kept ("your loop and passes"), and nothing promises progress or praise. Example copy: "Bars {bars} are looping at {speed}. Play along."; "Pass done. Save your loop and passes to an account?".
- **Billing says what is true:** headings are nouns (Change plan, History, Cancellation); the no-charge line is said once per page as a fact ("No card is charged: payments in Splitune aren't real."), never as "simulated" on a control; no payment method, invoice, receipt or amount the system doesn't hold; a date says what will happen on it.
- **Practice says what a control will do and what is in play:** "Fix" is the page and the act, "spot" one thing to check, "answer" what it could be, "edit" one saved change ("Your edits"); the Mix button names the mix in play ("Minus-one", "Your mix"); with no loop the Loop dialog says how to make one ("Tap the first bar, then the last."); an empty Progress offers its next step (**Loop this bar**); unsure is said as a frequency in words ("Wrong about 1 time in 4"), never a percentage.
- **Sample data in stories and mockups** (song titles, artists, numbers) is not copy.

## Carried over (behaviour that stays)
- Auth (username + password, `CredentialsForm`, field errors, `?next=`), privacy states, billing screens and the plan locks at the point of action keep their behaviour.
- Practice: glance view "Pickup" before the first downbeat; PedalHud answers for unavailable actions ("No loop — tap two bars", "Stems aren't ready yet"); the chord-only fallbacks per instrument and "Show tab/notes anyway"; piano chart, falling notes, guitar Notes, vocal Melody and drum Grid behaviours (`12`).
- The visual-regression clock and fixtures (`28` §4).

## Open questions
- Default theme for Practice (and Stand view, open) after the music-stand test.
- Placement, on devices (owner), of "Works best with", "Also change the other G chords in this song", "Show original" and "Warm up with yesterday's hard bars".
- Add song's primary button says **Start practising** though the song opens on its waiting screen first; "Add and analyse" would be truer but changes a dozen e2e specs.
- A Lite song has no parts; whether its switcher should offer "Find the parts" (an upgrade to Full, `23`) is open.
