---
title: Screens, flows and content design
---

# Screens, flows and content design

What every screen contains, how it is laid out per device, which states it has, and the words it uses. Tokens and components: `26-design-system.md`. Practice behaviour: `12`. Import mechanics: `13` and `25` §4. Plan rules: `23` §5, §7. Song-level analysis (parts, the waiting screen): `29`. Where those docs and this one disagree on **layout, states or copy**, this doc wins; on behaviour, they win. Visuals follow `26` and the code (`packages/ui-tokens`, `apps/web/app/ui`, Storybook). User-facing strings live in `apps/web/messages/en.json`; this doc holds the rules for them (§5).

## TL;DR
- **Shell:** one top bar at every width and no sidebar. From 1024 px: wordmark, Search (**⌘K / Ctrl K** palette), **Add song** (`A`), account; below that a 48 px bar and a bottom bar Library · Add song · Settings. Files can be dropped anywhere in the app.
- **Add song** is a dialog on desktop and a full-screen sheet on phones (File / Link / Record), with Title and Artist and no part question. `/import` opens it.
- **A song opens when its analysis has finished** (`29` §6): until then its route is the waiting screen (§3.7.3). On Practice the learner moves between the song's parts without another analysis (§3.7.7).
- **Practice:** the music and one transport. Top bar · song map · notation edge to edge with the loop drawn on it · one transport that asks how the pass went in the loop's place. **Loop** and **Mix** are each one large dialog, opened from the transport, with every control in view and Play in its foot; Display is the Aa popover and Progress a dialog; fixing the transcription is the **Fix page**, from ⋯ → Fix, the unsure key's **Fix n unsure**, `E` or `J`, with a way back to the song as it was left. Tab is the default view on every device.
- **Settings = Account · Display & practice · Keyboard & pedal · About** (plus Billing and Usage).
- **Keys:** every practice action has a key, listed in the shortcuts overlay, not printed on the screen, and confirmed in words within 100 ms (§3.7.6).
- **Voice:** a calm coach; uncertainty in frequencies ("about 1 in 3"); no streaks (§5).

## 1. Information architecture
```mermaid
flowchart LR
  subgraph Marketing[Marketing shell]
    H[/ Home] --- HW[/how-it-works] --- INS[/instruments] --- BM[/benchmarks] --- PR[/pricing] --- HP[/help] --- LG[/legal/*]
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
    MC[/billing/$view] --- SYS[unsupported · account-deleted · 404 · error]
  end
  H -->|Try an example song| ST
  H -->|Sign in| AU
  AU --> LIB
  CMD --> P
```

| Shell | Top area | Navigation |
|---|---|---|
| Marketing | 64 px bar on the site's column (`page-kit.tsx` `SITE`). Clear over the page's ground at the top; once the page moves it takes the ground at 80 % with a blur and a hairline. Wordmark · How it works · Instruments · Benchmarks · Pricing · Help (current page: 2 px ink line; links from 1024 px) · Sign in · **Try an example song** (the bar's one filled control); signed in, "Library" replaces both. System banners sit under the bar | Below 1024 px: wordmark, Try an example song and Menu (the five pages and Sign in); below 352 px the wordmark is its mark alone so the three share a row at 320 px (WCAG 1.4.10). Footer on the page's ground under a hairline: wordmark and promise, then link columns (Product, Support with Contact only once `lib/contact.ts` names an address, Account, Legal) |
| App | From 1024 px: 64 px bar on the Library's grid, no rule: wordmark (→ Library; in Settings **‹ Back to library**) · an upload, while there is one · "Processing machine offline", only while it is · Search · **Add song** (outlined) · account. Below 1024 px: 48 px with wordmark, search, account. Pages are `max-w-library` (1200) | From 1024 px none: Settings is in the account menu and palette. Below: bottom bar **Library · Add song · Settings** |
| Focus | Practice: 52 px bar (48 on phones), no rule (§3.7.1). Onboarding: the same bar with Exit (‹ Library signed in), no step dots | None; ⌘K works when signed in |
| Auth | claude.ai/login's pattern. The wordmark alone, no links; once the form has scrolled away the bar takes its surface and Get started, back to the form. The column on the site's grid; from 1024 px a second half shows a photograph of someone practising in a rounded frame (decoration, lazy-loaded), below that the column alone, centred. Under the first screen: the plans (Pricing's cards, every action back to the form), the questions an account raises, the site footer | — |
| Bare | Wordmark top left; one column that reads from the top; a system page is a plain message with one action, no card | — |

- **No sidebar** (2026-12-13, Apple HIG as the measure): sidebars are for many areas or a hierarchy; the app has one home and Settings. Bring one back only with more places to go.
- Every top bar is sticky. The app shell accepts a file dropped anywhere: the "Drop to add" overlay covers the window with a 2 px ink edge and opens Add song with the file.
- **Account menu:** name with username under it (email for a Google-only account) · Settings · Keyboard & pedal · Appearance (Dark / Light / Follow my device) · Help (How it works, Pricing, Terms, Privacy) · Sign out.
- **Command palette** (§3.12) opens from Search, ⌘K / Ctrl K in the app and focus shells, and a button on touch. `A` opens Add song anywhere in the app shell (follows the single-key switch; ignored while typing or in a dialog or menu).

**Route map**
| Route | Notes |
|---|---|
| `/library` | `?add=file\|link\|record` opens Add song; toolbar and filters live in the URL |
| `/import`, `/import?tab=record` | Redirect to `/library?add=file` / `?add=record` |
| `/songs/$id/practice` | `?tab=loop\|mix\|progress\|fix`, `?view`, `?loop`, `?speed` (50–100, `11` §4), `?mix`, `?level`, `?at={seconds}` |
| `/songs/$id/edit` | The Fix page (§3.8); `/songs/$id/practice?tab=fix` redirects here |
| `/settings` → `/settings/account` | `/settings/profile` and `/settings/privacy` redirect to `/settings/account#profile`, `#privacy` (`?confirm=delete` kept); `/settings/plan` redirects to `/settings/billing`, and `?checkout=success\|cancelled` on any of them lands on Billing with the query kept; also `/settings/billing`, `/settings/usage`, `/settings/display`, `/settings/keyboard`, `/settings/about` |
| `/start`, `/start/saved`, `/auth/*`, `/billing/$view`, `/unsupported`, `/account-deleted`, 404, error | `/start` is one page: `?instrument`, `?level`, `?song`; `?step=` lands on it |

## 2. Key flows (happy paths and where they branch)
| Flow | Steps | Target | Branches |
|---|---|---|---|
| First session | Home (or any public page, the sign-in, the library's empty state) → **Try an example song** → `/start`: the answers already given and the one song they pick → **Start practising** → the example playing: its suggested loop at the starting speed, the part loud → Felt clean → Pause → **Save** in the guide | First slowed loop ≤ 5 min, no account; two actions with the defaults (three when the browser holds the sound back: Play) | The two answers on `/start` and in the guide's Change (never the song); "Or practise a song of your own" |
| Come back | Open the app → Library → **Resume at {time}** on the song on the stand | First audible pass < 10 s after opening | No progress yet: the most recent song |
| Add a file | Add song (button, ⌘K, drop) → file → **Start practising** → the waiting screen while it uploads and is analysed → Practice opens complete | The wait is the analysis (`29` §8) | Warning badge, duplicate ("Open it"), cap reached, offline queue |
| Add a link | Add song → Link → paste → waiting screen; first step "Downloading" → Practice | — | Unsupported or failed link → upload instead (`25` §4) |
| Change part | Part's name in the top bar (⋯ on phones), or `B` → another part | One action by key, two by pointer; no gap in playback | Older song: "Find the other parts" (§3.7.7) |
| Record | Add song → Record → permission → level + count-in → record → **Use this recording** | — | Permission denied |
| Practise | Tap two bars (or a section chip, or `4`) → speed −/+ (or `Shift` + `7`) → play → rate each pass (C / N, or pedal: left again, right go) | Loop in ≤ 2 actions, median < 3 s; every action confirmed ≤ 100 ms | Ladder on: speed steps up after clean passes |
| Fix an unsure spot | Fix in the top bar (or E, or tap a "?") → J / K → hear an alternative over the loop → **Use** (or "It's right") | ≤ 2 taps to an alternative | Offline: queued edits |
| Set up a pedal | ↑/↓ before setup → "Pedal detected? Set it up" → wizard: left, right, what they do → test area | A pair in < 30 s | One pedal only |
| Get notified | Waiting screen → **Notify me when it's ready** (s44, open) → browser permission on that click only | — | No Web Push (iOS not installed): button hidden |
| Upgrade | Lock at the point of action → upgrade sheet → mock checkout → back on Billing with the plan | 3 screens | Checkout cancelled: back where it started, nothing changed |

## 3. Screens
Each screen: purpose · layout · content · primary action · states. Sizes are CSS px (`26` §8). Copy is in `en.json`; the rules for it are in §5.

### 3.1 Home `/` (marketing)
- **Purpose:** the promise in one screen and the way to the example song.
- **The public pages' system** (all eight public pages, 2026-12-19, on the pattern of claude.com's product pages: the patterns are theirs, the material ours; the study is kept local in `design_reference/claude-com/`). Built from `features/marketing/page-kit.tsx`:
  - **Column** (`SITE`): 90 rem, margins 20 px on a phone to 64 px from 1280 px. Bar, bands and footer share it.
  - **Bands** (`Band`): full-width sections with 96 px of air above and below on phones, 128 from 640 px, 160 from 1024 px. Bands alternate the page's two greys (on `ground="alt"` a card is the page's own grey in Light and the stage's black in Dark). The closing band (`Close`) is black in both themes. A hero stands on the base ground.
  - **Head** (`Head`): a heading (`text-chapter`, 52 to 32 px), at most one paragraph (`text-deck`, 22 to 18 px, secondary grey) and at most one action, centred or leading-edge. No eyebrow, no number unless the order is the point, no ornament.
  - **Type:** Figtree, two weights (400, 500). Page title `text-show` (72 px from 1024, 42 on a phone); tab or card title `text-scene` (32 to 24); running text `text-lead` (17). The 600-weight steps are not used by public pages.
  - **Containers, one job each:** **cell** (`CELL`: a fact or step in a row under a hairline) · **card** (`CARD`: a choice, or one thing set apart from its band; the other grey, 28 px radius) · **plate** (`Stage`: a flat plate in one stem's hue, `26` §4.8, five staff lines drawn faintly; what stands on it is shown in Light whatever the theme) · **sheet** (`SHEET`: the app's own UI lifted off a plate). Colour is in plates only.
  - **Tabs over a stage** (`StageTabs`, `StagePanel`): a few views of one thing under one row of equal tabs; a segmented bar (`26` §12.1) whose segment slides by transform; arrow keys choose (Base UI tabs, activated on focus). Every view stays in the page in the same two rows (subgrid), so nothing under it moves on a choice; unchosen views are inert and unseen.
  - **Questions** (`Asked`, `Questions`): one column at most 704 px, native disclosures; the answer settles in under its question.
  - **The one action** (`WayIn`): Try an example song, or Open your library when signed in, as the page's filled pill, at the top and in the close.
  - **The close** (`Close`): black, centred: heading, one sentence, the one action, at most one quiet line.
  - **The rail** (`Rail`, `use-current-section.ts`): a long page's sections named down a hairline beside the column, held under the bar, with one ink mark sliding to the section being read; links carry `aria-current="location"`. The section being read crosses a band a fifth of the way down the viewport (the lower of two; the last at the page's foot). A section opened by link lands level with the rail.
- **Motion for every public page** (`styles.css`; `26` §10): only transforms and opacity move. A page's title and the paragraph under it never animate (one is the LCP element). On arrival, once, what is under them rises 10 px as it fades in, 100 ms apart (`.arrive`). Blocks arrive once as they are scrolled to (`reveal.tsx`: only what is still below the screen when the page is ready is hidden; a focused block is there at once); heading words fade in in turn. A tab marker slides; an answer settles in with nothing growing; the bar's surface fades in once the page moves; a stage that changes plate keeps the old plate over the new one and fades it out (no colour is animated). Hover is a colour change. Whatever loops is a picture of the product on the page's one clock with a pause beside it (WCAG 2.2.2) and draws only while on screen. Reduced motion: every duration 0, loops start paused and step a bar at a time.
- **Hero:** centred on the base ground: headline, one-sentence intro, **Try an example song** (filled) beside How it works (outline), small print. Under them the stage with **the live player** (`live-player.tsx`): Guitar, Bass, Piano as lanes in one radio group (a row of pills on phones), the chosen part playing in practice's Notes view (`live-part.tsx`); no transport, only a pause in the header. **The plate takes the part's hue** (teal guitar, violet bass, lime piano), the old plate fading out over the new in `--duration-slower`. Under 640 px the header drops key and tempo. The player is silent and a line under the stage says so.
- **Bands, in order:** **The tools you practise with** (other grey; tabs Mix · Tab · Loop over plates tagged "Example song": Mix as a still of the example's five tracks on sand; Tab at bars 7–8 with two unsure notes and alternatives, sky, linking to Benchmarks; Loop at bars 5–8 with the playhead, pause and passes, teal) · **How a session goes** (base; four numbered cells: four across from 1024, two by two, rows on phones; under a hairline, the keys that run a session as key caps) · **Where it struggles** (other grey; the five recordings the transcription has most trouble with, Instruments' own list, with links to Benchmarks and Instruments) · **Common questions** (base; six of Help's questions, link to Help) · **The close** (black; one sentence, the one action, See pricing as a quiet link) over **the piano**.
- **The piano** (`hero-piano.tsx`, `piano-geometry.ts`, in the close): a grand piano's keyboard from the player's seat across the page, 88 keys, one server-rendered inline SVG; drawn, not photographed.
  - It **plays the example riff** on the page's clock: the piano part's notes fall down the fallboard in the two hands' colours (unsure: dashed outline) and the keys they land on go down in the hand's colour.
  - It is **not played by the visitor** (owner's call): no pointer, touch or letter key, no caption; the pause and the Sound switch are its only controls.
  - It **sounds only when asked** (WCAG 1.4.2): silent until the Sound switch. The sound is made in the browser (`piano-tone.ts` rendered in a worker, `piano-voice.ts` through Web Audio); no audio file, so `media-src` and `connect-src` stay `'self'`.
  - To assistive tech it is one image whose name says what it shows.
- **Motion on Home:** every moving picture has a pause (player header, loop sheet, beside the piano; all pause together). Fret and key flashes never exceed three a second; under reduced motion a key goes down without travel. The instrument views load after the page.
- **Honesty gates:** the page never promises what isn't built. Limits and answers are Instruments' and Help's own words, so Home cannot say more than they do.
- **States:** signed out; signed in ("Open your library" in place of the guest pitch). LCP is the headline or the intro (≤ 2.5 s, `10` §9).

### 3.2 How it works, Instruments, Benchmarks, Pricing, Help, Legal
All in the public pages' system (§3.1). Every claim states what the code does; nothing is a claim without a source in the code or `docs/specs`.

- **How it works** (`how-it-works.tsx`, `features/marketing/how/`): one song in four states, skimmed in a minute. Nothing follows the scroll.
  - **Title** (base): "A song goes in. / Your part comes out." on the leading seven of twelve columns from 1024 px; the lead, the action and "Free to try, no account needed" on the other five. Under them on the teal plate a tape of bars 5–8 runs steadily left through a fixed line (the song's sound on the right, guitar tab on the left; 20 s a turn); its pause is the page's clock.
  - **Four steps** (one band, other grey): each a region named by number and claim (number in a hairline ring), two sentences, one figure on a plate whose hue says what stands on it (`26` §4.8). 1 Bring the song (sand; the empty drop zone, a file dropping onto it, opening into the whole waveform; `#how-step-1`). 2 Every instrument gets its own track (sand; five lanes taking their hue and name, then "The band, without your guitar", then yours alone). 3 Your part is written out (sky; a line crosses the guitar waveform leaving tab, the doubts marked last; links to Instruments), with **It shows you where it isn't sure** as a third-level heading: the three marks as cells (Sure, no mark; Probably, dotted; Unsure, dashed with "?"), each told in words; no accuracy figure is stated here, "See every test set" links to Benchmarks. 4 Practise the hard bars slowly (teal; the bars looped at 70 % over the app's own transport with its real speed control, on the page's silent clock; `#how-step-4`).
  - **Rail** from 1280 px (numbered, the order is the point): four names, reports the reading and drives nothing. Under 1280 px the steps take the full column so a figure keeps four bars a line.
  - Then **Common questions** (four of Help's answers about the process, "Read the help") and the black **close** ("Your turn.", the action, what happens to a song with links to the Terms' "Your songs" and Privacy).
  - **Figures** tell their story **once**: the clock running, a figure waits at its start, plays forwards 700 ms after half of it is on screen (two to four seconds, opacity and transform only), rests on its finished picture; **Replay** (a quiet button on its foot) tells it again. A figure waits while off screen. One clock holds everything that moves; while it is held nothing replays. Reduced motion and no scripts: each figure is its finished picture, no Replay, clock paused. Figures are markup so text keeps its size (a phone shows two bars, never smaller digits); each is one image with a text alternative.
- **Instruments and songs** `/instruments` (`instruments.tsx`): "will it work for my instrument and my song?", answered by letting the visitor choose their part and showing it as practised. Every band but the close stands on the leading edge.
  - **Title** as How it works', with a sentence and the action.
  - **The five parts** (`StageTabs`): Guitar, Bass, Piano, Drums, Vocals, Guitar chosen. `/instruments#bass` names the part (read after first paint; choosing a tab writes it back without moving the page). One plate whose hue is the part's (guitar teal, bass violet, piano lime; drums sand and vocals sky, the two plates no stem owns, `26` §4.8) crosses by opacity. On it, tagged "Example song", practice's own view of the example riff on a Light sheet: notes onto the neck for guitar and bass, both hands onto the keys for piano, the Grid for drums, the Melody view for vocals; the foot names the view, "dashed where unsure" and "Pause the preview".
  - **Four cells under the stage** (two by two from 640 px): the part's name, what the learner gets, "Open its example" (`/start?instrument=`) · **Note score** (the range across the part's test sets from `benchmarks-data.ts`, the same figures as Home and Benchmarks; it is a note F1 on the held-out half, so never "notes right" or "never heard") · **Written as** (the sentence beside it says what the part gets, never how it is written, so the two do not repeat) · **Limits** (guitar: six strings, tunings read from the recording, capo set by hand; bass: four strings in standard tuning; piano: which hand is worked out, with the staff figure; drums: kick and snare best, cymbals and toms lowest; vocals: no lyrics, how far two people agree; every figure from `benchmarks-data.ts`). Under them one line for any other instrument: the beat, the chords and every stem; no part written out.
  - **A file, a link or a recording** (other grey; "Up to 20 minutes a song."): three cards of words alone: audio or video up to 500 MB; one video, not a live stream, private or blocked can't be imported; a count-in, and a file or link where a browser can't record.
  - **Where it struggles** (base; link to Benchmarks): "Works best with" in three rows on the leading five columns (what happens otherwise: the song opens on its chords and says why), "Has trouble with" in five rows on the other seven. No ticks.
  - **Close** (black): "Hear it before you bring your own.", the action, Read the help as a quiet link.
  - **Motion:** the part's view runs silently round bars 5–8 on the page's one clock, starting on bar 8 where every part's doubts are; "Pause the preview" holds it; no Replay. Reduced motion and no scripts: the clock does not start by itself and the view holds bar 8 (drums: the end of it, where the fill is); Play steps a bar at a time. Past bar 8 the picture shows bar 5 again, named 5. The view is one image with a text alternative.
- **Benchmarks** `/benchmarks` (`benchmarks.tsx`, every figure in `benchmarks-data.ts`): "how right will my part be?". No part gets one number: each has a score per test set measured. A score is the eval harness's note F1 (`services/ml/eval`, mir_eval: onset within 50 ms and, for pitched parts, pitch within half a semitone; drums by drum; vocals with pitch) on recordings the system was neither trained nor tuned on, times 100, rounded, written as a number out of 100, never a per cent. Layout: from 1024 px a band's heading is on the leading four of twelve columns, held under the bar while the content scrolls on the other eight; below that the heading is over it. Tables stand on the band under hairlines (a stronger one starts a part's group) with the head row held under the bar; no plates, section row, part tiles or prose takeaways.
  - **Title:** "Measured, not promised."; on the other five columns what it measures and when it was last measured and on how much.
  - **Every part, on one scale** (bar chart on a card): one bar per test set in its part's stem hue (`26` §4.4), grouped by part best to worst, each value printed over its bar, gridlines every 20 points; under 768 px the plot (36 rem) scrolls inside the card, which says so and lets the keyboard reach the scroller. One line in words says what the chart shows (claims asserted in `benchmarks-data.test.ts`); a screen reader reads each part's range instead of the bars.
  - **Every test set** (table): grouped by part, each row the set in a player's words over its public data set and recording count, a bar on a track (from 768 px), the score, and the score before the last change (an em dash reads "Unchanged"). Under it, what Before is and when each part last changed, then the numbered notes the table's marks point to.
  - **Beyond the note score** (base): one table of what else a player would notice, grouped by part (guitar tab with string and fret right, bends as a count; piano: how often a Sure, Probably and Unsure note is right and how many land on the right staff, to one decimal as the report gives it; drums by drum; vocals: how far two people agree). Every result is out of 100 except bends, which are counted.
  - **How it is measured** (other grey): what a score means and what the numbers leave out, two lists side by side from 640 px. Black close with the action and "See what each part gets".
  - Data sets are named; models are not. A figure changes only in `benchmarks-data.ts`, from an eval report named beside it, so chart and tables cannot disagree. No number is typed into a string: the scale, the 50 ms window and both dates are constants of that file. Every value a bar shows is also written.
- **Help** `/help` (`help.tsx`): how the product behaves, asked before signing up. Everything but the close stands on the leading edge; nothing loops.
  - **Will it run here?** (a card under the title): whether this browser can run Splitune, from the app's probe (`lib/capabilities.ts`, the one that sends a browser to `/unsupported`, `24` §3), said once the page has hydrated in words and a glyph, announced politely (the line keeps room for two lines below 640 px so nothing jumps), with what the practice screen needs; a browser that lacks something is told what and the way on; the versions that can (Chrome and Edge 111, Safari 16.4, Firefox 128, Samsung Internet 23) beside it from 1024 px.
  - **Common questions** (other grey): four topics (Devices and browsers, Analysis, Practising, Your songs and data), each a heading over its questions. Offline: the audio of a learner's own songs is not kept on the device. From 1024 px the topics stand on eight columns beside an unnumbered rail on the leading three.
  - **Close** (black): "The quickest answer is to try it."; signed in, Open your library. With an address the owner has named (`lib/contact.ts`) a quiet line offers it; without one nothing does, and no address is ever invented.
- **Pricing** (`features/billing/pricing-page.tsx`): reads like documentation, on the centre axis.
  - **Title:** "Pricing" over one sentence: every practice tool is free on every plan; a paid plan adds more analyses.
  - **Period:** Monthly / Yearly for both paid plans, monthly chosen: a segmented bar (`26` §12.1); arrow keys move it; prices rise in again on change.
  - **Free, Plus, Ultra** (`23` §7) as three cards of one anatomy (`CARD`), side by side from 768 px, rows aligned by subgrid: plan mark (`billing/tier-mark.tsx`, a sprig; two buds on Free, four on Plus, Ultra's soundhole a rosette; hidden from assistive tech) · name with "Your plan" as a `Status` · who it is for · price with one grey line under it · the action · under a hairline what the plan gives as words in rows (a paid plan: "Everything in Free, plus:" over only what it adds). **Every card's action is the same filled pill** (owner's call, the one exception to "one filled control per view", `26` §1.2): Try an example song (Go to library when signed in), Get Plus, Get Ultra, or Manage your plan on the visitor's own paid plan. No card is marked "most popular". On Plus, Ultra's line says it starts today on a new billing period in place of Plus; a plan below the visitor's says it is part of theirs, with no button.
  - **Limits are said where the claim is:** every "no monthly limit" carries an asterisk and the fair-use line is said centred under the cards, under the two kinds, and under the table, with "Failed analyses never count towards a plan." The Welcome count and the monthly allowances are the plans' own (`GET /v1/billing/plans`), never typed into the page. Plus's queue place is "ahead of Free" since Ultra's are first.
  - **Two kinds of analysis** (other grey): Lite on the sand plate (a waveform with chords, one unsure dashed, beats) and Full on the teal plate (the guitar's track over two bars of tab), each tagged "Example song" with who gets how many; the two plates are one height.
  - **Compare plans** (base): a table at most 960 px in two groups, *Analyses* (what differs) then *Practice tools* (the same on every plan), each under its name as a row-group header; the head (plan names, and from 640 px each price for the chosen period) stays under the bar; included is a check (word "Included" for screen readers); what no plan has yet is one "Coming soon" across the three columns; Ultra's stems are "Kept while on Ultra"; no row for instruments per song (`23` §7); no hover light. Below 640 px a row is its name over three grey values (rows are grids there, so the parts state roles).
  - **Before you pay** (other grey): the kit's questions band with "Read the help". That payments are simulated is said in the first question, not in a notice.
  - No black close: the cards are the actions. If prices fail to load the page stays in the marketing shell with the title, what happened, Try again and the example song.
- **Legal** `/legal/terms`, `/legal/privacy` (`legal-page.tsx`, words in `legal-content.ts`): a reading page with nothing to sell on one ground: no band, plate, picture, action or close; title and "Last updated" on the leading edge; sections under hairlines running the column's width, sentences in ink at the reading size on lines of about 70 characters. From 1024 px an eight-column column beside an unnumbered "On this page" rail. Nothing arrives or fades. A section reached by link (`/legal/terms#your-songs`) lands 112 px under the top, level with the rail, and is the one the rail marks. An unknown legal page is the 404 message (§3.11) inside the marketing shell, without the status code.

### 3.3 Onboarding `/start` (focus shell)
**Two actions to the first slowed loop with the defaults:** **Try an example song** (every way in is `ExampleLink`), then **Start practising** on `/start`. Each press is a user gesture, so it opens the audio there and then (`audio-unlock.ts`), and the practice screen that follows plays into it. Reached without a press (a typed URL, a new tab, a reload) the browser holds the sound back and the guide asks for Play: one action more.

- **`/start`** is exactly the screen at every size: nothing scrolls. It is laid out like a chat app's first screen (`design_reference/claude-products/` §1–§4): the h1 "Your first song" and one line under it (hidden on short screens), then one card in the middle that holds the whole task, like a composer: the example coming apart into its stems (it plays once; under reduced motion, its last frame), the song and what practice opens on (Your part, Bars, Starting speed), and under a hairline one toolbar row that never wraps: **What do you play?** and **How long have you been playing?** as small pickers that open a menu upward (every instrument; each level says what it changes; a pick closes the menu, and controls after a picker that changed width slide to their place, transform only), and the one filled control **Start practising** at its end (on a phone the instrument picker shows its icon and Start its arrow, both named for assistive tech). The learner never chooses the song: the answers pick it (`13` §1). Under the card, "Or practise a song of your own." with **Upload a file**, **Paste a link** and **Record yourself** as pills (visitors: sign up first, then `/library?add=…`; signed in: straight to Add song). The answers come from the URL (`instrument`, `level`; an instrument page links `?instrument=bass`), else the signed-in learner's Settings, else the defaults of `13` §1, and are kept in the URL, so Back and reload keep them; they ride on into practice's URL (`example`, `instrument`, `played` beside `loop`, `speed`, `mix`, `level`). Signed in, Start practising adds the example to the library first; if that fails it says so under the card and keeps the answers. An instrument without examples of its own says so in its menu ("Guitar songs, on their chords"; in Change, a line under the tiles), the card's part reads "guitar chords", and the level hints name only what changes for it, the speed ("Chords, slowed down", "Chords, a little slower"; `13` §1). States, each in a frame of the card's own size so nothing moves when it resolves: loading (the card's parts as placeholders after 0.5 s only, the line under the title kept), the examples failed to load (a centred message and Retry), no examples yet (a centred message, nothing to start); in those two the line under the title is hidden and the pills' lead loses its "Or".
- **The guide** on the example's practice screen is one strip in the page's flow above the song map, never over the notation, the transport or a control, of one height throughout (two lines at most), so nothing under it moves while the music plays. It fades in with the screen (opacity only) and says what is happening now, one live line at a time: getting the loop ready ("It starts by itself" after a press) → the loop going round at its speed (or "Press Play or Space" without a press, or when the sound has not started after 3 s) → after a pass, what Felt clean and Not yet do → saving. Beside the line, **Change** (named with today's answers and song) and × "Hide the guide" (`Esc` from the page).
- **Change** opens "Change the example", the answers behind it, a centred dialog from 640 px (with a gutter and a corner Close) and a sheet from the bottom on phones (a swipe handle and a Close in its header), and neither scrolls: **What do you play?** (Guitar, Bass, Piano, Drums, Vocals, Something else; every one can be chosen: an instrument without examples of its own is offered the guitar ones on their chords), **How long have you been playing?** (a segmented control whose hint says what it changes), the one song they pick with what practice opens on (never chosen by hand), then the one filled control **Play this**, which opens that example playing (the press is again the gesture), and "Or practise a song of your own".
- **Save** (visitors, after the first completed pass, once the music has stopped, never mid-pass): the strip says "Pass done. Save your loop and passes to an account?" with **Save** (opens the sheet) and × "Not now" (`Esc`). The sheet "Save your progress?" is a centred dialog from 640 px and a bottom sheet on phones: what is at stake (the song, its bars, speed and passes), then the auth card's own order (§3.4) without Google: create-account form, its one filled button, the terms line, a hairline, "Already have an account? Sign in" (switches the form in place) and "Not now", which keeps practising. Signed-in learners are never asked.
- **Saved** `/start/saved`: the saved song as a row with "Keep practising"; a failed claim offers Try again as the one filled control; with nothing to claim it says "You're signed in" and that there was no practice on this device to save.
- The reading distance is not asked: it starts from the device and is changed in Display and reading (§3.7.4, §3.9).

### 3.4 Auth `/auth/*` (auth shell)
Username and password only (`25` §1), Google when the server has it configured. The pattern studied (claude.ai's sign-in) is kept local in `design_reference/claude-com/sign-in.md`; nothing of Claude's brand or copy is used.
- **The front door:** no navigation (§1). The h1 is a promise, not the mode's name; the mode is named by the form's accessible name and its button. One line under it, then one card (the other grey, no edge) holding every way in, in order: **Continue with Google** (outline, 48, only when configured) · a small "or" · Username · Password (48 px with a "Show password" toggle) · the one filled button (48, full width; keeps its label beside a spinner) · the terms line · a hairline · the line to the other mode. Under the card: "Just looking?" with Try an example song (`/start`). Under 60 rem of height the padding and gaps tighten so the card stays on the first screen at 1440×900 with Google and 1024×768 without.
- **Sign in / Create an account:** errors sit under their field as sentences (`auth.wrong_credentials` marks both fields; focus moves to the first field with an error). Create-account hints say there is no email, so nothing can reset a password (`auth.username_taken` for a taken name).
- **Google that did not finish:** Better Auth returns to the same page with `?error=…`; the page says `auth.google_failed` above the card's controls and never prints the parameter.
- **Motion:** the column never animates on arrival; only the picture arrives (rise and fade once). Reduced motion: still and paused.
- **Not here:** one form for both modes, placeholders as labels, a landing page under the form, "Last used".
- Both continue at `?next=` (same-origin paths only).

### 3.5 Library `/library` (app shell, home)
One column at `max-w-library`. **Colour means playable:** the songs' covers are the only colour on the page, and a song that can't be played yet is grey, as a row instead of a cover. No borders or shadows. The page answers "where was I?" first and says each thing once.

1. **h1 "Library"** with **This week** beside it (under it on phones): "{time} this week" over what it came to ("23 clean passes · +10 % on Chorus riff"; a figure of nothing is left out) and a bar per day whose height is that day's minutes. No streak count, no missed-day wording; absent when no day of the last seven was practised.
2. **The song on the stand** (`LeadSong`, named "Pick up where you left off" for assistive tech): the playable song opened last, on the page's one `--panel` surface at the dialog radius. **Cover** (288 px from 1024, 208 from 640, 96 on phones); title (h2, `text-display`); "{artist} · {part} · yesterday, 24 min" and, only when less than ready or being analysed again, its state in words; its **waveform**; **Resume at {time}**, the page's one filled control; and the notes (loop, ladder, best clean, the last session's first clean pass). The panel takes the colour of the song's still (`.song-light`: blurred and blended as colour alone so the panel keeps its lightness and the words their contrast; none under increased contrast or forced colours).
3. **The waveform is where to start from** (`StartPoint`): a slider "Where to start" opening at the place the learner stopped, ink before the playhead and grey after, the clip being worked on as a bracket. Press, drag or arrow keys and the button follows ("Start from 2:10"); a mouse names the time under the pointer; a press within about 1 % of the old place means exactly that place; Enter starts. The place travels as `?at={seconds}`; Practice starts there and leaves the saved clip unselected when the place is outside it.
4. **Worth a revisit:** up to three clips side by side (cover 64 px, the clip, "{song} · 6 days ago · best 65 %"), each opening Practice on its bars; hidden on phones.
5. **Songs that can't be played yet** are hairline rows (`SongRow`) in two lists, **Needs you** then **Getting ready**, side by side from 1024 px when both exist: a 56 px grey cover, title, the state as a `Status` glyph and words, one whole line that explains it, at most one action (Try again, Re-create stems; on its own line on phones) and ⋯. A song being analysed names its stage and the time left and fills a 2 px ink line along the row's foot. Nothing says "3/8".
6. **Ready to practise** is the shelf: square **covers** (`SongTile`), five across from 1280 px (four while the shelf has three songs or fewer), four from 1024, three from 640, two on phones; under each the title (two lines at most) and "{artist} · {part}" with "· {n} parts" when an analysis found more than one (`LibrarySong.parts`). A plain ready song says nothing more; Chords only, Partial and "being analysed again" (`29` §6) say so under the title. The whole entry opens Practice. In the default order and unfiltered the shelf leaves out the song on the stand.
7. **A cover** (`SongCover`) is always a square at the cover radius: the **still of the video** the song was added from, cut to its middle (a YouTube link in `source_url`; `i.ytimg.com`, the one image host the CSP allows; the 480 px still at once, the 1280 px one over it where drawn large or dense; `alt=""`); without one, the song's **waveform wrapped round its instrument** like a record's groove, ink as far as the learner got; before the song was ever decoded, the bare groove. The still is the only picture the app shows that it did not make.
8. **The waveform** is `songs.waveform`: 96 loudness levels (0–100 of the loudest slice, from RMS) that Practice sends once it has decoded the audio (your part once its stem is in, the song before; `songs.update`). Null until the song has been opened once on some device (the stand then has no slider); a visitor's example sends none.
9. **A song's menu** (`SongMenu`) is the same everywhere: from ⋯ (always on touch; on a cover on hover and focus) or right-click anywhere on the song (Shift keeps the browser's): Practise from the start, Rename, Analyse again / Analyse with stems + tab (neither while one runs), Delete song.
10. **The shelf ends with the place for the next song:** a dashed `--edge` square, "Add a song" and the drop hint; a band across the page when the shelf has no songs. A filtered view, or a page with more to load, has none.
11. **Toolbar:** instrument pills, the title filter, "Show: …" as its own menu naming the active filter, and Sort; a choice closes the menu. One row from 1280 px, two below, three on phones. It appears from seven songs, or while a filter is on. Instrument choices are the parts the library's songs have (a song counts for every part it has, `29` §5; all of them while more songs can load or a filter is on); one instrument alone shows no pills. All of it stays in the URL; 24 per page with "Show more". A new filter keeps the songs on screen until its own arrive.
- **Motion** (`26` §10): the first visit draws the waveform in from the left and the covers rise in, once per visit to the app. When songs are sorted, filtered, added or become ready, each cover and caption travels to its new place (a grey row's cover grows into the shelf's). Opening a song brings its cover towards the learner while the waveform travels to the song map's place in Practice; coming back plays it the other way. Browsers without view transition types cross-fade; reduced motion: nothing moves.
- **States:** the skeleton matches the final layout (the stand, a heading, ten covers); load error and "no results" say what to do; a rename's toast names the new title and offers Undo; the worker-offline line shows when songs are queued; offline, songs that need the server are grey and say "Needs connection". §4.
- Not built: a song's sections and clips drawn on its waveform (arrive with s41b).

### 3.6 Add song
- **Container:** one block-scrolling column. A dialog on desktop (max 640), a full-screen sheet on phones. Header "Add a song" with "We work out every part. It opens when the analysis has finished." and Close. Opens from Add song (`A`), ⌘K, `?add=`, `/import`, or a dropped file. Focus starts on the chosen tab.
- **Tabs** File · Link · Record (the last used is remembered).
- **File:** before a pick, the drop zone. After it: name, size and length, Remove, the waveform preview; warnings that don't block as a glyph and words; blocking problems inline with "Choose another file"; the duplicate notice with **Open it** / Add anyway. Then **Title** and **Artist (optional)**.
- **Link:** the field with Paste; the error inline on blur and submit; "Also download the video" as a switch row with its cost hint; the hint about sites and length.
- **Record:** the explainer before the browser's prompt; then timer and input level, `R` to start and stop, Count-in and Click switches; the take as a waveform with Play and Record again. A browser that can't record offers "Use a file" and "Paste a link".
- **Analysis** is a pair of `ChoiceRow`s. There is no part question (`29` §6): a new song starts on the learner's own instrument (Settings → Account) and the analysis works out every part. Hand is the profile's setting. A used-up allowance says "Unavailable" with the reason right under it.
- **Submit is never disabled in advance.** Pressed too early it says what is missing beside the cause and moves focus there.
- **Footer:** "What works best?" · Cancel · **Start practising** ("Use this recording" on Record, "Add and analyse" on Link). Phones show only the primary, full width.
- **States:** cap reached (the limit, the reset date, See Plus; Lite still offered), Welcome available, offline (queues), unsupported or too long; an upload continues after the dialog closes, shown by the upload link in the shell as a `Status`.

### 3.7 Practice `/songs/$songId/practice` (focus shell)
Behaviour per `12`; this section fixes regions, sizes, states and copy. Three flat bars, told apart by ground and one hairline, never by cards or islands: the **top bar**, the **music** edge to edge, and the **transport** across the foot; **Loop** and **Mix** open as large dialogs over them only when asked for (`12` §1.1).

#### 3.7.1 Regions (wide: 1280 px and up)
```
┌ Top bar 52 ───────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Library  Title / "Artist · A minor · 96 BPM"   Guitar ▾ (Tab) Notes Chords  As played ▾   ? 6 unsure   Aa  ⋯ │
├ Music (edge to edge, the full width) ─────────────────────────────────────────────────────────┤
│ Am ▁▁▁   → F  Next · in 2 beats    (the chord line, where the paper needs one)                 │
│ ⌐ Loop · bars 25–28 ¬                                                                          │
│ TAB  F        C         G         Am?                                                         │
├ Transport (one hairline above, opaque) ───────────────────────────────────────────────────────┤
│ Bar 26 ●○○○ of 92   [Intro][Verse 1]… waveform · loop band · now-line                1:04 / 3:50 │
│ ⟳ Loop       ⫶ Mix            Count-in  Click        ⟲  ⏮  ▶  ⏭        − 75 % +    🔊 Volume       │
│   Bars 25–28   Your part loud   1 bar     Off                          72 BPM        80 %         │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```
The things done most while playing (back a bar, Play, the loop, slower, louder) are in the transport; nothing else takes height unless asked for. **Chrome steps back** after 2.5 s of untouched play: the top bar, the transport's helpers (Count-in, Click, Mix, Volume) and the paper's rare controls (piano's Hands) fade out like a video's controls, over the base duration; never Play, the loop, the speed, the song map or anything read. Any pointer movement, key, touch or wheel brings them back at once; also under the pointer or keyboard focus, and while a menu of their own is open. On touch the first tap only wakes them, so nothing unseen is pressed. Nothing leaves with a dialog or a popover open, on the Fix page, while a pass is being asked about, or under increased contrast.

- **Top bar (52, no rule):** leading, "‹ Library" ("Exit" for visitors; its glyph alone under 1440 px) and the title (`text-label`) over the part line (`text-caption`, muted; left out under 1024 px): "{artist} · {part} · {key} · {bpm} BPM". Centre: the **part switcher** (§3.7.7), the **view switch** (a segmented bar whose segment slides; per instrument §3.7.5) and the **view options** as one text button that states its value ("As played ▾": level, capo, the instrument's own options). Trailing: the **unsure chip** ("?" in a dashed box with "{n} unsure"; the box and the count under 1024 px), which opens the legend popover (`26` §5: each mark drawn round a neutral sample with its frequency in words), ending with **Fix {n} unsure** (outline, pencil) where there is music; **Aa**, the Display popover (§3.7.4); More (⋯), which holds exactly four rows: **Keyboard shortcuts** (`?`), **Progress** (the Progress dialog), **Video** (a switch, only when the song has a downloaded video) and **Fix** (`E`; "Check the unsure notes and chords"). Keyboard & pedal is in Settings and the shortcuts overlay's link. On a touch screen the shell's **Search** button sits before them at every width; with a fine pointer ⌘K is the way. Every control is quiet at rest, so the music keeps the ink.
- **Song map (top of the transport):** "Bar 26" with one pip per beat (the current one filled) and "of 92" on the left, the clock ("1:04 / 3:50") on the right, neither a control; section chips over the overview (a tap loops that section; the looped chip carries a 2 px ink line; absent when no sections), the overview (your part's waveform, or the song's without stems; unplayed / played / in-loop bars; loop band with draggable edges and keyboard nudging; now-line) and the ruler only when there are no sections. A tap seeks to the bar's start. Before the first downbeat the readout reads "–", never a bar 0.
- **Music, edge to edge:** as many bars a row as fit legibly, one to four, set by the song's busiest bars (a note column needs room for a two-digit fret and a gap), so a busy song gets fewer, wider bars; a bar too busy for the pane gets smaller digits down to the reading distance's floor (`26` §6.3; on the Fix page, down to the desk's); a bar too busy even at the floor (22 notes on a 375 px phone) puts the tab on one line at the reading size that scrolls sideways, every note drawn apart, and Page by page then turns that line a screen at a time. Bar numbers follow the song's own count; chord names over the tab; rhythm stems under it. **The place:** a 3 px ink playhead the full height of the row; the current bar on the `--bar-current` tone with its number set at the chord's reading size, weight 500; in the last bar of a row, a mark at the start of the next row. Unsure is a dashed box with "?", probably a dotted edge, edited a solid ink underline, digits always ink (`26` §5). The loop is a bracket with its badge. Nothing floats on the music but the count-in number and a URL import's video.
- **Chord line (head of the music):** only where the paper needs one: current and next chord for the lanes views, piano's keyboard, the vocal phrases. Tab has none (chords are over the tab). The current chord is type at the reading size with no box or wash; a 2 px line under it runs out as the next chord comes, and at the change Next glides to Now's place and grows to its size while the names behind close up (`26` §10; only a new Now animates; instant under reduced motion). Piano's Hands (Both · Left · Right) stand at the line's end.
- **Transport (one toolbar, "Playback"; three groups in the same order at every width):** **Tools** (leading; they step back while playing): **Loop** over the loop's bars ("Bars 25–28"; "Off" when none or turned off; ink edge while on) opens the Loop dialog; **Mix** `X` over the mix in play ("Your part loud", "Minus-one", "Your mix" when it matches no preset; "Mix" alone with no stems) opens the Mix dialog; **Count-in** `I` over "Off" / "1 bar" / "2 bars", each press the next one, kept on the clip; **Click** `T` over "On" / "Off"; then piano's **Wait for me** where offered. **Position** (on the screen's centre line from 1280 px; the sides never shrink under it): Restart `R` ("Restart loop" while looping, else "From the top") · Previous bar `←` · **Play/Pause** `Space` (64, the one filled circle; its mark morphs) · Next bar `→`. **Speed and volume** (trailing): − `,` · readout "75 %" over "72 BPM" · + `.`, then **Volume** over its level ("80 %", "Muted"), which opens the fader with its level right after it and **Mute**. The accessible name joins a name and its value ("Count-in: 1 bar"). The bar readout and the speed readout use the reading scale; labels and glyphs do not. Every control is at least 48 px (44 on a phone) with no key printed on it; its tooltip says what it does and its key; an unavailable control is faint text in a dashed edge (never the solid ring of "on") and says why to assistive technology. Space and Enter press a control only when the keyboard put focus on it; after a click or tap they stay Play. After a looped pass the pass question takes the tools' place (§3.7.4); while a first bar is tapped in the music, "From bar 17: tap the last bar" stands after the tools. From 1536 px the pedal line follows the tools. The key and pedal confirmation shows just above the transport.
- **Loop and Mix dialogs** (§3.7.4): **closed by default**, one at a time, opened by their transport controls, `X` (Mix) and `?tab=loop|mix`. From 641 px `min(72rem, 100vw − 3rem)` × `min(46rem, 100dvh − 3rem)`; a phone's is the whole screen. The head is the tool's name over what is set now ("Bars 25–28 · 4 bars · Best clean pass 70 %"; "Your part loud"); the foot is **Play** (the one filled control) with "Bar 26 ●○○○ of 92", and **Done**. No ×: Done and `Esc` close it. It opens with focus on itself, so Space plays at once; keys and the pedal act as ever. At 1280 × 800 every control is in view with no scrolling.
- **Width:** from 1280 px the transport is one row; under 1280 px two rows (§3.7.2), so the helpers keep their words. Nothing overlaps or leaves the screen at any width from 320 px.

#### 3.7.2 Other layouts
| Layout | When | Arrangement |
|---|---|---|
| **Phone** | ≤ 640 wide (any pointer), or touch ≤ 640 tall | Top bar 48 (back; **Part and view**, one button reading "Guitar · Tab ▾" that opens a sheet with the parts, then the views, §3.7.7; Search; Aa; ⋯; the title is read out) · the music at one bar a row · the transport in three rows: five equal cells, each its name over its value in words without a glyph (**Loop** "25–28" · **Mix** "Part loud" · **Count-in** "1 bar" · **Click** "Off" · **Volume** "80 %"), then **Restart · Previous bar · Play 64 · Next bar**, then − · "75 %" over "72 BPM" · + (beside the position where the width allows, as in landscape; on the Fix page beside Volume in row one). The pass question, or the line saying what bar to tap next, takes the cells' place. No key caps; no word clipped at 360 px; every control ≥ 44 px |
| Phone **Chords** view (glance) | Phone portrait, Chords view chosen, chords present | The current chord, the beats and the next chords at the reading sizes, in place of the music. Tab is the default view on every layout |
| **Loop and Mix dialogs** | Every width: Loop, Mix, `X`, `?tab=` | As §3.7.1. From 1024 px the body runs in columns (Loop: bars · each repeat and saved clips · speed ladder; Mix: start from and helpers · stems); 641–1023 px two columns or one; a phone's is one column on the whole screen, Play and Done always at its foot |
| Tablet, and windows 641–1279 wide | Coarse pointer with shortest side > 640; any window under 1280 px | The transport is two rows, at most 1024 px wide: the tools on the left with speed and volume on the right, then the position with Play centred; glyphs from 1024 px, words alone below; from 1280 px the single row. At the stand, the reading sizes of `26` §6 apply |
| With video (URL import) | A downloaded video exists | Floating player over the notation's bottom right, closed by default, opened from ⋯ → Video (Larger / Smaller / Hide) |
| `stage` appearance | Stored `stage` | The layout of the device at no less than Music-stand sizes (`26` §2) |

#### 3.7.3 A song arrives: the waiting screen (`29` §6)
A song shows only its progress until its analysis has finished, then opens complete. What the learner watches is the song coming apart into its instruments; the same lanes are then the parts to choose from (§3.7.8).

- **When:** the song's only analysis is queued or running, or its upload is still on its way to one. A song with a finished analysis never shows it (§3.7.7 older songs; Analyse again).
- **Mounted:** the focus shell with "‹ Library" and the arrival screen. No transport, song map, notation, chords, mixer, tools panel or audio engine, and no request for a stem or the source audio. It reads three small documents as they appear: the beats (tempo, metre), the chords (key) and the presence (where each instrument plays).
- **Content,** one column (at most 960 px), no card:
  1. **The song:** its cover (grey until playable, `26` §11), the title (h1, `text-hero`; `text-display` on phones) and one line of what is known so far, each fact rising in as found: artist · length · BPM · metre · key. Never "Untitled" beside a name the app has.
  2. What needs the learner: an interrupted upload ("Choose the file"), a failed upload with Retry. While uploading, "Uploading 42 %" as a `Status`.
  3. The processing-machine-offline line (`analysis.queued_offline`) when it applies; no time is promised then.
  4. **The step working now** (h2) with the time left on the same line, one ink bar (`role="progressbar"`, named by the heading, `aria-valuetext` = the running step) and the step's detail line.
  5. **The lanes.** Before separation the song is one ink line, still until the analysis is listening, then moving as sound; while the machine is off nothing moves. When separation starts the line comes apart into a lane per instrument (guitar, bass, piano, drums, vocals, mixer order), each in its stem's colour (`26` §4.4) with the instrument's drawing and name, one after another. A lane then says how far its part is, in words and a glyph: while its stem is pulled out the line keeps moving; when known, the lane draws where the instrument plays (hollow marks along the song's length, read out as "Plays through most of the song" / "about half" / "in places"); **Transcribing** (turning ring); **Ready** (a check that draws once; marks fill); **Not in this song** (a dashed line, faint name; not a failure). A Lite song is never taken apart and stays one line.
  6. "You can leave this page. The analysis keeps going." · **Show every step** (a closed disclosure listing the steps as a `StageList`: glyph, name, detail while it runs, status in words) · **Back to the library** (outline).
- **Motion** (`26` §7, tokens only): lanes part on the glide token with the stagger; facts, heading and a lane's marks arrive once. Only changes animate: a page opened part-way shows what is there without replaying it. Reduced motion: instant, lines still.
- **Steps of a Full analysis:** Downloading (links) · Reading the audio · Finding the beat · Listening for instruments · **Separating the instruments** · Preparing the stems · Working out the chords · **Transcribing the parts** · Building the tab. The part transcriptions are one row from the first start to the last finish ("2 of 5 parts done"), so the list keeps one length whatever the song has.
- **ETA:** weighted by typical stage times (separation the largest); a padded range when uncertain; changes only when a stage finishes; never sits at 99 %; hidden if a remaining stage has no timing yet.
- **Announcements:** the polite live region says each stage milestone once, then "Analysis finished".
- **The move on** happens once, when the analysis is `done` or `partial`, in the same document without a reload. A song with two or more parts never practised goes to the part picker (§3.7.8). Otherwise Practice opens on the song's current part (or, if absent, the first part it has in mixer order, said once: "No piano in this song. Showing guitar."). A partial analysis opens with its banners.
- **Failed or stopped:** Practice with the failure message in the notation's place (§3.11): what happened, that it used no analysis, **Try again** or Choose another file, Back to the library. The song's own audio still plays.
- **Soft failures** leave a usable partial song with the reason in plain words and two choices (Retry · "Practise with chords").
- **Example songs** are analysed already and open at once.

#### 3.7.4 Loop, Mix, the Fix page and overlays
- **Loop** (the Loop dialog; columns divided by one hairline, sections by hairlines, no cards). The head: **Loop** over "Bars 25–28 · 4 bars · Best clean pass 70 %" ("No loop yet" with none; "Loop off" while off), and the switch **Repeat bars 25–28** (`L`). **Bars**, the widest column: "Tap the first bar, then the last." ("From bar 17: tap the last bar." once one is tapped; `Esc` lets go of it), the **bar map** (a cell per bar: its number and up to two chords; the loop washed with the loop edge, the first bar tapped dashed, the bar playing underlined; named "Bar 25: Am F, in the loop"), **From bar** / **To bar** steppers, **Length** **1 bar · 2 bars · 4 bars · 8 bars** (the one it has with the ink edge; keys `1` `2` `4` `8`; with no loop the group is **Loop from the bar playing**), **Move the loop** **Previous 4 bars · Next 4 bars** (`⇧←` / `⇧→`), and **Clear loop** (quiet). **Each repeat**: **Pause between repeats** None · 1 beat · 1 bar, and the switch **Ask how each pass went** ("Answer Felt clean or Not yet, or press the pedal, before the next pass"). **Saved clips** are rows, the one playing marked by the ink edge, with ⋯ for Rename and Delete (Undo toasts, no confirm dialog); "Save this loop"; none: "No saved clips yet. Save a loop to come back to it with its speed and mix." **Speed ladder** (a column of its own from 1024 px): the switch, the rungs (done ink-filled, current a 2 px ink edge), a summary sentence, then every setting in place: **Start**, **Goal**, **Step**, **Clean passes per step**, **Back down after misses** steppers, **Count-in before each pass**, **At the goal** Keep looping · Stop. Before the beat is found: "Bar loops are ready once the beat is found." with the saved clips.
- **Mix** (the Mix dialog): the head **Mix** over the preset in play or "Your mix". **Start from** (left column): the presets as rows, each its name over its gloss with an edge at rest and a check when chosen, one radio group (**Your part loud** · **Minus-one** · **Original** · **Rhythm only**, the last only when both stems exist); on a song that doesn't have the part only **Original** and **Rhythm only** (`29` §6). **Helpers** under them, each one row: **Click volume** "Compared with the song" with its − 0 dB + stepper (needs the beat), **Hear the chords** "A soft synth plays what we transcribed". **Stems** (right column, the widest): rows in mixer order, "Your part" (the part on screen) first as a plain label; "Rough" as a `Status`; each row a 4 px stem-colour rule and, where the row is 32 rem or wider, one line: the name, the fader with a tick at 0 dB, its readout in words right after it ("+6 dB", "muted", "−6 dB · solo"), then **Mute** and **Solo** in words in 48 px targets; narrower, the fader and readout take a line of their own. **Solo dims the other stems and their readout says "Not heard"**. Under the stems **Reset mix** (outline) and "Use as default for {part}" (quiet). Waiting for stems and stems removed each show a `Status`, and the helpers stay.
- **Progress** (a dialog, lazy; from ⋯ **Progress**, ⌘K and `?tab=progress`): the clip's name and bars; **today as three `Stat`s** (cold start today · clean passes · minutes); **Last 30 days** as a section with the chart (solid ink: best clean pass of the session; dashed with square markers: the first clean pass, cold) and its text alternative; **Sessions** as rows; **Warm up with yesterday's hard bars** on the first session after a day away; the **Weekly goal** switch row (optional, no streaks, no reminders unless asked). With no clip selected: the song's clips with their best clean tempo, each looping it. With passes but no clean one: "Mark a pass as Felt clean to see your progress here."
- **The Fix page** is a page of its own, designed for one task: §3.8 (behaviour: `12` §4). Leaving it returns to Practice as it was left: the part, position, loop, speed, mix and an open Loop or Mix dialog.
- **Legend popover** (`26` §5, from the unsure chip) and the **view options** menu (level and capo, piano options, melody options).
- **Key and pedal confirmation (PedalHud):** one quiet line on `--raised` with a hairline, ≤ 100 ms after the press: "{source} · {action}" ("Key 4 · Loop bars 5–8", "Right pedal · Play"); 1.2 s; announced politely. Beside the music, never over it: just above the transport, at the end of its first row when stacked. It ignores the pointer, except "Pedal detected? Set it up", which links to pedal setup and stays 5 s.
- **Pass question:** after a pass while a loop is active and "Ask how each pass went" is on, the loop's place in the transport asks "Pass {n} at {speed} — how was it?" with **Not yet** `N` and **Felt clean** `C`, in the pedal's order (left again, right go), both outline at 48 px. Nothing floats over the music; it leaves with the next pass.
- **Count-in:** the beat number at display size in ink, centred on the notation on `--raised` with a hairline, "Count-in · beat 3 of 4" under it; static under reduced motion. The one thing that may sit over the music, and only while it counts.
- **Shortcuts overlay** (`?` on desktop; ⋯ → Keyboard shortcuts on every layout): every key of §3.7.6, grouped as key caps, and one "Set up a pedal" link to Settings → Keyboard & pedal.

#### 3.7.5 Instruments
| Instrument | View switch (default first) | Over or beside the notation (chords sit over the tab; a strip shows only where the paper needs one) | Inspector notes |
|---|---|---|---|
| Guitar | Tab · Notes · Chords | Chord + shape, Level and Capo. Chords view: a "Shapes in this song" row of chord boxes, Level Simple / As played, the chord sheet with section names and bar ranges at the left, four bars a line, beat slashes, the current beat's slash in ink | — |
| Bass | Tab · Notes · Chords | Chord, Level (Root notes / As played) | — |
| Piano | Chart · Notes · Staff, plus **Hands** (Both · Left · Right; the other hand at 45 %, audio unchanged) | Above the roll: "Now · bar 6" + chord + beats + "Next · in 3 beats"; legend "L left hand · R right hand (quiet)" | **Wait for me** in the transport where Web MIDI exists: a toggle whose word says "MIDI keyboard", then the keyboard it hears; locked with "on Plus and Ultra" on Free. **Piano options**: level (Simple (triads) · As played; notes, staff and chart follow it), voicing, hands, "Wait for: Exact keys · Any octave" |
| Drums | Grid · Staff · Chords, plus **Level** (Main groove · Simplified · As played) in the top bar | Above the grid: "Bar 10" + "2 e &" (tabular figures) + beats; the letter key line | Mix is the drum stem and the band; per-drum channels need deeper separation and are not built. Hint card: "Both feet busy? Start and stop with a MIDI pad or the space bar, and turn on 2 bars of count-in." |
| Vocals | Melody · Chords | The phrase strip | — |
| Something else | Chords | Chord | — |

#### 3.7.6 Keys and pedal
Every practice action has a key, listed in the shortcuts overlay (transport tooltips name theirs; the screen prints none), and every press is confirmed in words (§3.7.4). Behaviour is `12` §8.

| Key | Does | Printed on |
|---|---|---|
| `Space`, `Enter` | Play / pause | Play |
| `←` / `→` | Restart the loop, or back a bar / next bar | Previous bar, Next bar |
| `R`, `Home` | From the top (of the loop while one is on) | Restart |
| `1` `2` `4` `8` | Loop that many bars from the bar playing | the lengths in the transport |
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

- **Where:** in the top bar left of the view tabs (the views are the part's): a quiet control named for the part practised, "Guitar ▾" (accessible name "Part: Guitar"); key `B`. With it in the bar the meta line leaves the part out. It fits at 1180 px.
- **The menu** (`DropdownMenu`): label "Parts in this song"; the present parts in one fixed order (guitar, bass, piano, drums, vocals) as radio items, the current with a **check** (never colour alone); a part that opens on its chords says **Chords only** under its name; then one quiet line for parts looked for and not found ("No piano or drums in this song"). Absent parts are not listed and no part is ever "getting ready": the screen exists only when every part is done.
- **Phones:** the 48 px bar has room for one centre control, so the part and the view share it: **Part and view**, "Guitar · Tab ▾" (the part left out when there is no switcher; accessible name "Part and view: Guitar · Tab"), opens a sheet titled "Part and view" with the parts as `ChoiceRow`s (chosen: ink edge and a check), "Chords only", the absent line and "Find the other parts" where it applies, then the **View** tabs. Choosing either closes the sheet.
- **One part:** a song with one present part and nothing to find shows no switcher; the part stays in the meta line. A Lite song shows none.
- **Switching** changes the notation and its views, the level and capo tools, "Your part" in the mixer and the part's own view and mix. It keeps the position, play state, speed, loop and every clip. The audio is not reloaded and playback has no gap. On the Fix page, the selection is dropped. The key and pedal line confirms "Part · Bass" at once; the screen follows when the next part's music is ready, the previous part left whole until then, so the notation never gives way to the chords in between. The part is saved with the song (debounced, with the resume state) so it opens on it next time; each part's view and mix are remembered (`PlayerState.parts`).
- **Keys:** `B` is "Next part" (wraps; on a one-part song it says "This song has one part"); learnable for a pedal. ⌘K lists "Part: {part}" for each other part.
- **After a pick by pointer** focus goes to the page so Space is still Play; from the keyboard it returns to the control.
- **Older songs** (analysed for one part, before song-level analysis): the menu lists the one part, then **Find the other parts** with a hint that it was analysed for one part only. It re-runs the analysis (free: `29` §4). The song stays practisable: a line above the music says the rest is being found, the menu says the same in place of the action, and the song moves to the new analysis when it has finished (when playback next stops), with "The other parts are ready." It never goes back to the waiting screen. An example song has no audio of its own to analyse again and never offers it.
- **Mixer:** §3.7.4.

#### 3.7.8 The part picker (`29` §6)
The first time a song opens after its analysis, the learner sees what is in it and chooses what to practise. It is the arrival screen (§3.7.3) in its second mode, so the lanes watched while waiting are the parts chosen from; nothing is a modal.

- **When:** the song's latest analysis is a finished (`done` or `partial`) song-level analysis with two or more present parts, and the song has never been practised (its saved `player_state` is empty), whether the learner waited on the page or opens the song later. Never for a visitor's example, a Lite song, an older part-level song, a one-part song, or a song whose summary cannot be read: those open on Practice. Once a part has been started the picker does not come back; the part is changed on Practice (§3.7.7).
- **Content:** the song as on the waiting screen, its cover now in colour; the heading **Choose your part** with "You can switch any time while you practise."; the present parts as one radio group in mixer order, each a row: the instrument's drawing and name ("Your instrument" beside the one the learner plays), what the part opens on in words ("Tab and chords", "Notes and chords", "Melody and chords", "Drum grid", "Chords only"), "About 1 in 10 notes unsure" where the transcription is unsure of a share worth saying (`02`), the lane showing where it plays in its stem's colour, and **Listen**. Absent parts are one quiet line and their lanes close up. The page's one ink pill names what it starts: **Practise guitar**.
- **Chosen already:** the learner's own instrument (the one the song was saved with) when the song has it, else the first present part. The chosen row has the ink edge and a check.
- **Listen** plays that part's stem alone from where it first plays at length, up to 15 s, with a playhead on its lane; pressing it again, or another row's, stops it ("Stop"). One part at a time. The only audio the screen asks for, and only on that press. A stem that can't be played says so in the status line and the choice still works.
- **Keys:** the rows are native radios (arrows move the choice, Tab reaches Listen and the pill); Enter starts.
- **Starting** saves the part with the song (`songs.update`: `instrument` and a first `player_state`), then Practice takes the picker's place in the same document (a cross-fade where the browser has view transitions), opened on that part from the top. The polite live region says "Analysis finished. Choose your part." when the picker appears.
- **Phones:** each row stacks the name and its lines over the lane; Listen is its glyph alone (44 px); the pill is full width.

### 3.8 Fix `/songs/$songId/edit` (focus shell)
A page that asks **one question at a time** about what we weren't sure of: see the spot, hear it, decide, and the next one comes (redesigned 2026-12-22; why, and what was dropped: `12` §4). Someone who can't read notation should know on first sight what is asked, how to hear it, what the choices are and how many spots are left.

**Regions,** in the same order at every width:

| Region | What it holds |
|---|---|
| Top bar | "‹ Back to practice" (its glyph alone on phones) · **Fix the guitar** over the song's name · **Undo** and **Redo**, only once something was edited (tooltips name what they take back) · **Your edits** and **Beat is off?** (in ⋯ under 1024 px) |
| Music | The part's notation, taking all the room that is left. The spot's bars are washed and brought to the middle. A tap on a note, a chord or a bar asks about that instead |
| Progress | A 2 px line that fills with the share of spots checked; "**3 spots left**" opens the list of them (where, what, "wrong about 1 in 3", "skipped"; the current one with the ink edge). At the other end the last decision, "✓ Changed G to Em in bar 7", with **Undo** |
| Question | The question, and one sentence with what we wrote, where, and how often a guess like it is wrong |
| Hear | **Hear it** (64 px) repeats the spot's bars. **What plays:** Recording · Both · Answer. **Speed and sound** opens the speed and "Only the guitar" |
| Answers | One tile each, a radio group; the first is always "Written now". Choosing one plays it |
| Foot | ‹ **Previous** · **Skip** · the main button, which says what it will do |

**Questions and answers**

| Spot | Question | Answers | Main button |
|---|---|---|---|
| Chord | "Is this chord right?" "We wrote G in bars 7–8. A guess like this is wrong about 1 time in 2." | What is written, up to three others ("about 1 in 3", with their shapes on guitar), **Another chord** "Type its name" | "Keep G", "Change to Em" |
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

### 3.9 Settings `/settings/*` (app shell)
Layout: on the Library's grid, content `max-w-settings` (648 px); the section list sits at the page's left edge from 768 px and is a scrolling line of tabs on phones. The list is three groups set apart by a short hairline, no group names: Account · Billing · Usage, then Display & practice · Keyboard & pedal, then About. Each section is a row with its line drawing; the current one on `--wash` with the 2 px ink line. A section's h1 is `text-title`, with a muted tag where one helps (the plan on Usage). Groups are set well apart under ink headings; their rows are plain, hairlines between and none above the first (label and hint left, control right, wrapping under on narrow screens). Each field saves on its own and says so.
- **Account:** Profile asks in questions ("What should Splitune call you?", Username read-only, "What do you play most?" as a menu shown as its value and a chevron with no field edge at rest, "How long have you played?"). **Privacy:** the training opt-in and the export; the export's retry sits inside the failure message. **Sign out and delete** closes the page: Sign out (outline), then Delete account last; the delete confirmation lists what goes; the re-auth Confirm is never disabled and shows a field error. Controls that need a connection say "Unavailable offline" in their names. **Billing:** see §3.10.
- **Usage:** the plan's name beside the h1; allowance meters (tracks edged so an unused one is visible) with words beside them; Refresh (↻) and "Last updated {time}".
- **Display & practice** ("Saved on this device"): Appearance: Theme as one row, Follow my device · Light · Dark as a monitor, sun and moon (named, with tooltips), the chosen one's hint under the label (`stage` stays a valid stored id with no choice and shows as Dark); Increase contrast; Reading; Notation; practice defaults.
- **Keyboard & pedal:** the test area first; then the actions as rows in `12` §8 order (names wrap), each with its keys, learned pedal key and **Learn** (the prompt shows inside that row). The two pedal sides are two of those rows. Single-key shortcuts switch; Reset. The guided pedal wizard is s43 (open).
- **About:** version and build date; the transcription models folded in a disclosure; font licences; the provenance register; the personal-mode line.

### 3.10 Billing (`/settings/billing`; the checkout in the bare shell; personal mode `25` §2)
Learned from a study of a mature billing settings page (patterns, not its look: `design_reference/claude-billing/notes.md`, git-ignored). Billing is also the mock provider's portal: its actions go through the portal session and the webhook, so nothing leaves Settings to change a plan.
- **Order:** the outcome line (after an action, or `?checkout=`), then the plan block, the no-charge line, **Change plan**, **History**, **Cancellation** last. Usage's figures are not repeated here.
- **Plan block** (no heading above it; the plan's name is its h2): the `TierMark`, the plan's name (`Free`, `Splitune Plus, monthly`), one line of what it includes (allowances passed in from `/me`), then what happens next in muted text: the Welcome line on Free, "Renews on {date} · {price}" (price from `GET /v1/billing/plans`; the date alone while it loads or if it fails, with "We couldn't load the price." and Try again), "{plan} stays active until {date}…" when cancelling, the past-due line, or "Your last payment was refunded on {date}." when the latest history entry is a refund. A `Status` glyph and words beside the name only when something needs attention: Payment failed (`failed`) or Ending (`expired`). The state's one action sits to the right (under the text on phones): **See Plus** (primary) on Free, **Resume {plan}** (primary) when cancelling; nothing on a healthy paid plan or when past due (there is no card to update). Then a hairline and "No card is charged: payments in Splitune aren't real."
- **Change plan** (a paid plan that isn't cancelling): Billed monthly / yearly with "Yearly: {price}, starting at your next renewal on {date}." (or "A switch starts at your next renewal on {date}." without a price) and **Switch to yearly/monthly** (outline), left out when past due, since that renewal may not happen; on Plus, Splitune Ultra with **See Ultra** (outline), which opens the upgrade sheet for Ultra.
- **History** (any account that ever subscribed): `GET /v1/billing/history`, newest first, one hairline row per entry: what happened (Started, Renewed, Switched to, Cancelled, Resumed {plan}; A payment didn't go through; A payment was refunded; Moved to Free) and its date. No amounts, no invoices, no receipts. Five rows, then "Show all {count}" (quiet, on the heading's line, `aria-expanded`). Loading: two skeleton lines; failure: "We couldn't load your billing history." with Try again.
- **Cancellation** (a paid plan that isn't cancelling): what cancelling does ("If you cancel, {plan} stays active until {date}…") and **Cancel {plan}**, the `destructive` outline: last in the page and in Tab order, never filled (`14` §4.4: one tap, then Resume undoes it).
- **After an action** (switch, cancel, resume) the outcome line at the top takes focus: "{plan} is cancelled. You can resume it until {date}.", "{plan} is back on…", "You're now on {plan}…", or "That didn't work. Try again." Offline: "You're offline. Changes to your plan need a connection." once, above the plan; an action tried offline moves focus to that line rather than repeating it. Back from checkout: "You're on Plus." (the plan block says the rest) or "Checkout cancelled. Your plan hasn't changed." (not focused).
- **States** (stories in `features/settings/billing-settings.stories.tsx`, at 375, 768 and 1440 in Dark and Light; the visual matrix holds Free, Plus and past due at every width in both themes, cancelling and refunded in Light at phone and desktop): Free, checkout cancelled, Plus monthly (with checkout success), Plus yearly, Ultra (long history folded), cancelling, past due, refunded, lapsed (Free again, with history), prices and history failed, offline, a failed action.
- **Upgrade sheet:** a dialog with Close on wide screens, a bottom sheet on phones: "Plus gives you", Monthly / Yearly as `ChoiceRow`s, "Cancel anytime in one tap.", **Continue to checkout** before Not now. It sells the plan above the account's own: from Free, Plus, with the link "Analysing more than that? Compare with Ultra" to Pricing; from Plus, Ultra's prices and that it starts today in place of Plus. If prices fail the benefits stay and Continue says it is unavailable and why.
- **Mock checkout** (`/billing/mock-checkout`): the plan's name, its price and the renewal note, then **Start {plan}** (primary) and Cancel (quiet), then the no-charge line. No card fields and no outcomes to rehearse: a failed payment or a refund reaches the webhook only as a signed event (`25` §2). Start that fails says "That didn't work. Try again." and both buttons stay usable. Prices that fail say so with Try again. An expired link tells a signed-out visitor to sign in first, and a signed-in one to start again from Settings → Billing.

### 3.11 System pages, banners, dialogs and toasts
A system page (unsupported, 404, error, account deleted) is a plain message at the top of the bare shell's column with no card: a one-sentence h1, one supporting sentence, one filled control and a text link; where it leads depends on being signed in (library, or Home and the example song). The error page says what Reload does and that the learner's data is safe. A banner (offline, worker offline, update ready, in-app browser) is one quiet line with a `Status` glyph and words, never a tinted bar; its action (Reload) is outline. Toasts sit bottom right (bottom centre on phones), above a bottom bar or the practice transport, on `--raised` with a hairline.

| Item | Content | Action |
|---|---|---|
| Unsupported browser (bare) | h1 "Splitune can't run in this browser" + `system.unsupported` naming the missing feature in plain words + the supported-versions line under Details | Copy link · "Your library is still available" |
| Analysis failed (card in practice and library) | Icon + h3 by reason + the reason's sentence + "This didn't use an analysis." | **Try again** (primary) · the reason's alternative |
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
The active row is a 1.5 px ink edge and hover is the only fill; song rows lead with the instrument's drawing; Add song shows its `A` key. A `Dialog` with a 52 px field "Search songs, clips and actions" (17 px) + `Esc`; results grouped **Songs**, **Clips** ("Chorus riff · Northbound Lights · bars 25–28"), **Actions**; the typed text bold in results; ↑/↓ move, Enter runs (its `Kbd` on the selected row). Actions: Add song · Loop bars {a}–{b} (typed "loop 17-20") · Loop the next {section} (with sections) · switch view · "Part: {part}" for each other part · Dark / Light / Follow my device · Set up a pedal · Display and reading · Settings sections · Sign out. Each shows its key where it has one. Add song has no global chord: ⌘/Ctrl N is reserved by browsers. Lazy-loaded.

## 4. States catalogue
| Screen | Empty | Loading | Partial | Error | Offline |
|---|---|---|---|---|---|
| Library | Drop-style panel (`library.empty`, `library.empty_body`) · **Add song** · Try an example | Skeleton of the stand (cover, waveform, button) + a heading + 10 square covers | Rows under Getting ready with their stage and time left | Inline "We couldn't load your library." Retry (cached cards stay) | Cached songs shown; others grey with "Needs connection" |
| Library filters | "No songs match. Try another search or filter." · Clear filters | — | — | — | — |
| Add song | Drop zone | "Reading the file…" on the file card | Upload continues after closing (library card + the waiting screen) | Per §5.6 | `import.offline` (queues) |
| Practice | — | Skeleton of the regions (top bar, the paper with staff lines, the flat transport standing where the real one will, rising in once); "Loading your song…" after 1 s | The waiting screen until the analysis has finished (§3.7.3); a partial analysis opens with its banners | Per-layer inline reasons; failure card | Cached stems play; uncached "This song isn't saved for offline yet." |
| Practice inspector | Loop: "No loop yet — tap two bars, or a section"; Progress: "Mark a pass as Felt clean to see your progress here."; Fix: "Nothing to check" (§3.8) | Skeleton rows | Mix before stems: "The mixer opens once your part is isolated." | Inline | Read-only notes where a tab needs the network |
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
| Stand view | The tablet layout for a music stand | Stage mode |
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
**What happened** (one sentence) + **what it means for you** (optional) + **what you can do** (action buttons). Example: "We couldn't find a steady beat. Bar loops won't line up, but time-based loops work. This didn't use an analysis. [Try again] [Practise with time-based loops]".

### 5.5 Motivation and progress UI
- Show competence evidence: best clean tempo per clip, the 30-day chart, **the first clean pass next session** (the honest retention measure), "+10 % on Chorus riff" this week.
- Seven day bars (Library): as high as the day's minutes, a short dash for a day without practice; never a streak number, never "missed".
- Goals are optional and weekly (the Weekly goal switch is off by default); no daily quota.
- No streak counters, leaderboards, badges, confetti, loss-framed notifications or red notification dots. Missed days are never mentioned.
- Notifications only when asked, and neutral ("Paper Boats is ready to practise." — s44, open).

### 5.6 Message catalogue
Keys are Paraglide `area.situation`; the copy is in `apps/web/messages/en.json`. The catalogue keys that tests pin, with their exact copy (non-breaking spaces before units, §5.3), are `CATALOGUE` in `apps/web/app/copy-keys.test.ts`, which also checks that every key the code uses exists and that screens carry no hard-coded user-facing strings. A copy change edits `en.json` and that test together.

Pipeline `reasons` codes (`05`) map to `analysis.reason.{code}` keys with the same formula; unknown codes fall back to `analysis.failed`. A reason that needs a card title adds `analysis.reason.{code}_title`, with its alternative as an action (`beats_not_found_title`, `analysis.time_loops`).

**Codes from the contracts → keys.** The UI renders by code only; `ErrorEnvelope.message` is for logs, never shown as-is.

| Contract code | Key |
|---|---|
| `ViewReason.notes_unavailable` · `notation_not_supported` · `rough_stem_low_conf` | `practice.reason.<code>` |
| `ViewReason.low_confidence` | `practice.chords_only` |
| `invalid_input` · `unauthenticated` · `conflict` · `rate_limited` | `error.<code>` |
| `forbidden`, `not_found` | `error.not_found` |
| `file_too_large` · `too_long` · `unsupported_media` | `import.too_large` · `import.too_long` · `import.unreadable` |
| `url_unsupported` · `url_download_failed` | `import.url_unsupported` · `import.url_failed` |
| `analysis_cap_reached` | `plan.cap_lite` / `plan.cap_full` / `plan.cap_full_plus` by `details.type` |
| `pipeline_unavailable` | `analysis.queued_offline` |
| `internal_error` | `system.error` |
| `rights_warranty_required`, `taken_down` | Dormant in personal mode (`25` §8) |

### 5.7 Copy rules that outlive the change lists
The per-step change lists are in git history; `en.json` is current. What still binds:
- **Retired names stay out of copy:** Import (use Add song), Backing (Band), Night Rehearsal, Daylight, Stage as a theme, "Pick another" and the part question (`29` §6), the progressive "what works now" states, handedness radios (a Left-handed switch instead), a score surface.
- **Honesty gates:** a page never promises what isn't built. The public pages state no site-wide accuracy figure: How it works says each song shows how many notes it is unsure of; Benchmarks states one score per test set. Numbers (scale, plan allowances, fair-use limits, the Welcome count) are passed into strings from their source (`benchmarks-data.ts`, `GET /v1/billing/plans`), never typed. Offline: the app, library and example songs open without a connection; a learner's own stems are not kept on the device (`10` §6).
- **Onboarding (§3.3) says what is happening now, never what to do next time:** `/start` says what the answers set ("Tell us what you play and we'll pick the song, the part and a speed to start at. Change any of it later."), the guide's lines name the loop and speed from the player (`start.guide_*`), Save says what is kept ("your loop and passes"), and nothing promises progress or praise. Example copy: "Bars {bars} go round at {speed}. Play along until you stop."; "Pass done. Save your loop and passes to an account?".
- **Billing says what is true:** headings are nouns (Change plan, History, Cancellation); the no-charge line is said once per page as a fact ("No card is charged: payments in Splitune aren't real."), never as "simulated" on a control; no payment method, invoice, receipt or amount the system doesn't hold; a date says what will happen on it.
- **Practice says what a control will do and what is in play:** "Fix" is the page and the act, "spot" one thing to check, "answer" what it could be, "edit" one saved change ("Your edits"); the Mix button names the mix in play ("Mix · Minus-one", "Mix · Custom"); with no loop the range says how to make one ("Tap a bar, or pick a length"); an empty tab offers its next step ("No loop yet… **Loop this bar**"); unsure is said as a frequency in words ("Wrong about 1 time in 4"), never a percentage.
- **Sample data in stories and mockups** (song titles, artists, numbers) is not copy.

## Carried over (behaviour that stays)
- Auth (username + password, `CredentialsForm`, field errors, `?next=`), privacy states, billing screens and the plan locks at the point of action keep their behaviour.
- Practice: glance view "Pickup" before the first downbeat; PedalHud answers for unavailable actions ("No loop — tap two bars", "Stems aren't ready yet"); the chord-only fallbacks per instrument and "Show tab/notes anyway"; piano chart, falling notes, guitar Notes, vocal Melody and drum Grid behaviours (`12`).
- The visual-regression clock and fixtures (`28` §4).

## Open questions
- Default theme for Practice and Stand view after the music-stand test.
- Placement, on devices (owner), of "Works best with", "Also change the other G chords in this song", "Show original" and "Warm up with yesterday's hard bars".
- Add song's primary button says **Start practising** though the song opens on its waiting screen first; "Add and analyse" would be truer but changes a dozen e2e specs.
- A Lite song has no parts; whether its switcher should offer "Find the parts" (an upgrade to Full, `23`) is open.
- On a phone the parts are in the ⋯ panel; the alternative is to move Display (Aa) into ⋯ and give the part its place in the bar.
