---
title: Screens, flows and content design
---

# Screens, flows and content design

What each screen is for, the order and the states it must keep, the rules for its words, and why. On **layout, states and copy** this doc wins over the others; on behaviour they win. What a built screen looks like in detail is its code and its stories.

| For | Read |
|---|---|
| The strings themselves | `apps/web/messages/en.json` (rules in §5) |
| Tokens and components | `26`, `packages/ui-tokens`, `apps/web/app/ui` |
| Practice behaviour: sync, loops, ladder, passes, keys, pedals, mixer, corrections | `12` |
| Import mechanics | `13`, `25` §4 |
| Plan rules | `23` §5, §7 |
| Song-level analysis: parts, the wait | `29` |

## TL;DR
- **Shell:** one top bar at every width and no sidebar; below 1024 px a bottom bar as well (§1).
- **Add song** is a dialog with File, Link and Record, and asks for no part (§3.6).
- **A song opens when its analysis has finished** (`29` §6). Until then its route is the waiting screen (§3.7.3). On Practice the learner changes part without another analysis (§3.7.7).
- **Practice:** top bar, music edge to edge, one transport (§3.7). Loop, Mix and Progress are dialogs, Display is the Aa popover, and correcting the transcription is a page of its own, Fix (§3.8). Tab is the default view on every device.
- **Settings** is a dialog over the library, each section with its own address (§3.9).
- **Keys:** every practice action has a key, listed in the shortcuts overlay, not printed on the screen, and confirmed in words within 100 ms (§3.7.6).
- **Voice:** a calm coach; uncertainty in frequencies ("about 1 in 3"); no streaks (§5).

## 1. Information architecture
| Shell | Pages | Rules |
|---|---|---|
| Marketing | `/`, `/how-it-works`, `/instruments`, `/accuracy`, `/pricing`, `/help`, `/legal/*` | **Try an example song** is the bar's one filled control; signed in, "Library" takes its place and Sign in's. Page links from 1024 px, a Menu below. The bar's controls share one row down to 320 px (WCAG 1.4.10). An error inside a page keeps this shell, so the visitor keeps the navigation |
| App | `/library`, `/settings/*` | Top bar: an upload and "Processing machine offline" show only while they are so; Add song is outlined, never filled. Below 1024 px a bottom bar: Library · Add song · Settings. Above it Settings is in the account menu and the palette |
| Focus | `/start`, `/songs/$id/practice`, `/songs/$id/edit` | 52 px bar (48 on phones). No navigation, no step dots; ⌘K works when signed in |
| Auth | `/auth/*` | The wordmark and no links. Under the first screen: the plans, whose every action leads back to the form, and the questions an account raises |
| Bare | `/plans`, `/billing/$view`, `/unsupported`, `/account-deleted`, 404, error | The wordmark (‹ Back to Billing on `/plans`) over one column that reads from the top, no card |

- **No sidebar:** sidebars are for many areas or a hierarchy, and the app has one home and Settings. Bring one back only with more places to go.
- Every top bar is sticky.
- **Dropping a file** anywhere in the app shell opens Add song with it.
- **Account menu:** the name and plan, Appearance, Settings, Usage, Send feedback, Sign out, and nothing that repeats Settings or the public site.
  - The name is the display name, else the username, else the email; the username stands under it only when it differs.
  - **Send feedback** opens an email the player can read and edit before sending. It shows only once `lib/contact.ts` names an address; the same goes for every contact line in the product, and none is ever invented.
- **Command palette** (§3.12): Search, or ⌘K / Ctrl K, in the app and focus shells. On touch it has a button.
- `A` opens Add song anywhere in the app shell. It follows the single-key switch and is ignored while typing or in a dialog or menu.

**Route map**
| Route | Notes |
|---|---|
| `/library` | `?add=file\|link\|record` opens Add song. The toolbar and filters live in the URL |
| `/import`, `/import?tab=record` | Redirect to `/library?add=file` / `?add=record` |
| `/songs/$id/practice` | `?tab=loop\|mix\|progress\|display` opens that dialog or popover; `?tab=fix` redirects to the Fix page. Also `?view`, `?loop`, `?speed`, `?mix`, `?level`, `?at={seconds}`, `?ask=part` (§3.7.8), and `?example` with `?instrument` (§3.3). Accepted values: `Search` in the route file |
| `/songs/$id/edit` | The Fix page (§3.8) |
| `/settings` → `/settings/account` | Sections: `account`, `billing`, `usage`, `display`, `keyboard`, `about`. `/settings/profile` and `/settings/privacy` redirect to `account#profile` and `#privacy` (`?confirm=delete` kept), `/settings/plan` to `billing`. `?checkout=success\|cancelled` on any of them lands on Billing with the query kept |
| `/plans` | Signed in only; opened from Billing (§3.10). `?checkout=cancelled` |
| `/start`, `/start/saved` | `/start` is one page with `?instrument`; older links' `?level=`, `?song=` and `?step=` land on it |

**Gap:** the speed control offers 50–100 %, but `?speed` takes 25–200 and is passed on unclamped, so a link can show a speed the engine doesn't play (it stops at 50 and 150 %, `packages/audio-engine`). `?speed` should be clamped to the control's range.

## 2. Key flows (happy paths and where they branch)
Each target is a limit on steps or time that a change must not exceed.

| Flow | Steps | Target |
|---|---|---|
| First session | "Try an example song" → a song on `/start` → its loop plays → Felt clean → Pause → **Save** | First slowed loop ≤ 5 min with no account; two actions (three when the browser holds the sound back: Play) |
| Come back | **Resume at {time}** on the song on the stand → the part picker with the last part chosen → **Practise {part}** | First audible pass < 10 s after opening |
| Add a song | Add song → a file, link or take → the waiting screen → Practice opens complete | The wait is the analysis (`29` §6) |
| Change part | The part's name in the top bar (**Part and view** on phones), or `B` | One action by key, two by pointer; no gap in playback |
| Practise | Tap two bars (or `4`) → speed → play → rate each pass | Loop in ≤ 2 actions, median < 3 s; every action confirmed ≤ 100 ms |
| Fix an unsure spot | ⋯ → Fix, **Fix n unsure**, `E`, or a tap on a "?" → **Hear it** → an answer → the main button; the next spot comes by itself | ≤ 2 taps to an alternative |
| Set up a pedal | `↑` / `↓` before setup → "Pedal detected? Set it up" → **Change** on each side → press either to see it on the drawing | A pair in < 30 s. A guided wizard is not built (s43) |
| Upgrade | Lock at the point of action → upgrade sheet → mock checkout → back on Billing with the plan | 3 screens. A cancelled checkout goes back where it started, with nothing changed |
| Get notified | Not built (s44, deferred): **Notify me when it's ready** on the waiting screen | The browser's permission is asked on that click only; without Web Push (iOS, not installed) the button is hidden |

## 3. Screens
Sizes given here are rules (CSS px, `26` §8).

### 3.1 Home `/` (marketing)
- **Purpose:** a first-time visitor understands within seconds that a song goes in and their own part comes out, and wants to try an example song.
- **Order, one point each** (`features/marketing/home.tsx`): the claim · a song being analysed, in motion · practice tools · each instrument's notation · doubt shown honestly, with each part's score range · adding a song · plans · questions · the way in again.
- "Bring a song" leads to an account, since a song of one's own needs one. If prices fail, the plans alone say so and offer Try again.
- **Motion card** (`flow.ts`): it runs only while on screen, has no controls, and under reduced motion shows its finished frame (`26` §10). It is drawn separately for phone, tablet and desktop so that no word in it is below 11 px, and has a text alternative that tells the story. The server prints its first frame, so the page is whole without scripts.

Every public page:
- **Honesty gates:** it never promises what isn't built and invents no customer, quote or number. What isn't built is "Coming soon" only in Pricing's table (`23` §7), and never shown as included.
- **One filled action:** every filled control is Try an example song (Open your library when signed in); the others are outlines or links (`26` §1.2).
- **The LCP element** is the headline or the intro (≤ 2.5 s, `10` §9), and neither ever animates. On a desktop, Instruments' is one of its five pictures.
- No sound, no video, and nothing driven by the scroll.

### 3.2 How it works, Instruments, Accuracy, Pricing, Help, Legal
Each page answers one question, in this order, and ends with the way in (`features/marketing/`):

| Page | The question | Order |
|---|---|---|
| How it works | What happens to my song? | The song taken apart · add a song · it becomes five parts · your part is written down · you practise it · which songs come out better · questions |
| Instruments | Will it work for my instrument and my song? | Five links to the chapters · a chapter each (`#guitar` …) with one limit said plainly and a link to that instrument's example · side by side · another instrument · questions |
| Pricing | What do I pay for, and what stays free? | The plans · what a plan counts and what never uses one up · what is free on every plan · every line compared · changing your mind · questions |
| Accuracy | Can I trust it with my instrument? | The opening · how a score is counted · instrument by instrument, every test set with its size · the marks for doubt · against the version before · what the numbers can't tell |
| Help | Why doesn't this work? | Search and topics · the answers · keys and pedals |

- **How it works** states no accuracy figure. Every picture there is a drawing with a text alternative and shows only what the app does.
- **Pricing** is for someone who already wants the app: it states and doesn't persuade. No monthly / yearly switch, discount badge or "most popular"; a paid plan shows its monthly price with the yearly one under it.
  - Every "no limit" carries the fair-use line.
  - The line on what a record stands for shows only while the pictures and the allowances agree on the number.
  - If prices fail, the cards and the table give way to a message and Try again, and the rest of the page stands.
- **Accuracy** gives the weak results as plainly as the strong ones and sells nothing until its close. The comparison with the version before includes the sets that didn't move. How often a mark of doubt was right was measured on piano alone, and the page says so.

What binds a figure on any public page:
- It comes from `accuracy-data.ts` through `score()` and `range()`, and changes there only, from an eval report.
- A score is the eval harness's note F1 (`services/ml/eval`; onset within 50 ms and, for pitched parts, pitch within half a semitone), times 100, rounded, never a per cent.
- The recordings are ones the system was not tuned on. Drums are the exception (`08` P2d), and the page says it.
- A part has a score per test set. No number stands for the whole app, nothing is averaged across instruments, and no chart sets one instrument's sets against another's.
- A bar starts at 0 and its track ends at 100.
- Data sets are named; models are not. No other product is compared.

What binds an answer on Help:
- Every answer is on the one page with its own address (`/help#sound-delay`). The search runs in the page and nothing typed is sent anywhere.
- It says how the app behaves now and names a control as the app does. An answer another public page gives is that page's own string.
- It never says a thing is coming, only that it isn't there yet.
- Links into Settings are for someone signed in; the words say where to look for everyone.
- `help/keys.test.ts` holds the printed keys to the app's key map.

**Legal** (`/legal/terms`, `/legal/privacy`; words in `legal-content.ts`) is a reading page with nothing to sell: no picture, action or motion. Its sections can be linked. An unknown legal page is the 404 message (§3.11) inside the marketing shell.

### 3.3 Onboarding `/start` (focus shell)
**Two actions to the first slowed loop:** **Try an example song** (every way in is `ExampleLink`), then a press on a song on `/start`. Each press is a user gesture, so it opens the audio there and then (`audio-unlock.ts`) and the practice screen that follows plays into it. Reached without a press (a typed URL, a reload), the browser holds the sound back and the guide asks for Play.

- **`/start`** is a claim, what you play, and three songs the learner knows, easiest first. It fits the screen on desktop and phones; a shorter screen scrolls the page.
  - **A song is one button and its press is the whole choice.** No control is filled, since no action leads the others. Its record sleeve is shown because people know it before they read (`26` §12.2).
  - **Nothing is asked:** the song carries its loop, starting speed and tab level (`13` §1). "Something else" borrows the guitar songs on their chords, and says so.
  - The instrument comes from the URL, else the signed-in learner's Settings, else guitar. It is kept in the URL, so Back and reload keep it, and rides on into practice's URL.
  - A song of one's own is offered quietly under the shelf; visitors sign up first, then `/library?add=…`.
  - Signed in, a press adds the song to the library first. If that fails, it says so under the shelf.
  - **States:** loading, the examples failed to load (Retry), no examples yet. Each keeps the shelf's own size, so nothing moves when it resolves.
- **The guide** on the example's practice screen is one strip in the page's flow above the song map, never over the notation, the transport or a control. It keeps one height, so nothing moves while the music plays.
  - One live line at a time says what is happening now: getting ready → the loop going round (or "Press Play" when no sound has started after 3 s) → what Felt clean and Not yet do → saving.
  - It can be hidden (`Esc`), and **Change** opens the same shelf. Pressing another song there opens it playing; pressing the one being practised goes back.
- **Save** is offered to visitors only, after the first completed pass and once the music has stopped, never mid-pass. Its sheet says what is at stake, then holds the auth card's own order (§3.4) without Google, and "Not now".
- **Saved** `/start/saved`: "Keep practising", then the next step, a song of one's own. A failed claim offers Try again; with nothing to claim it says so.
- The reading distance is not asked: it starts from the device and is changed in the Display popover (§3.7.4) or Settings (§3.9).

### 3.4 Auth `/auth/*` (auth shell)
Username and password only (`25` §1), and Google when the server has it configured. The layout follows claude.ai/login's; nothing of Claude's brand or copy is used.
- The h1 is a promise, not the mode's name; the form's accessible name and its button name the mode.
- **One card holds every way in,** in order: Google · Username · Password · the one filled button · the terms line · the line to the other mode. Under it, Try an example song. The card stays on the first screen at 1440×900 with Google and at 1024×768 without.
- **Errors** sit under their field as sentences. `auth.wrong_credentials` marks both fields. Focus moves to the first field with an error.
- The create-account hints say there is no email, so nothing can reset a password.
- **Google that did not finish:** Better Auth returns to the same page with `?error=…`. The page says `auth.google_failed` and never prints the parameter.
- The column never animates on arrival. What lies under the first screen renders only after hydration, and the form never waits for it.
- **Not here:** one form for both modes, placeholders as labels, "Last used".
- Both modes continue at `?next=` (same-origin paths only).

### 3.5 Library `/library` (app shell, home)
**Colour means playable:** the songs' covers are the only colour on the page, and a song that can't be played yet is a grey row instead of a cover. No borders or shadows. The page answers "where was I?" first and says each thing once.

1. **This week** beside the h1: minutes and a bar per day (§5.5). A figure of nothing is left out, and all of it when no day of the last seven was practised.
2. **The song on the stand:** the playable song opened last, with **Resume at {time}**, the page's one filled control. The panel takes the still's colour, blended as colour alone so that the words keep their contrast; none under increased contrast or forced colours.
3. **Its waveform is where to start from:** a slider opening at the place the learner stopped. A press within about 1 % of the old place means exactly that place. The place travels as `?at={seconds}`, and Practice leaves the saved clip unselected when the place is outside it.
4. **Worth a revisit:** up to three clips with a best clean pass, not played for 5 days or more; none on phones, which keep the songs near the top. Each opens Practice looping its bars with Progress open.
5. **Songs that can't be played yet** are rows in two lists: **Needs you** (failed, stems expired, upload unfinished), then **Getting ready**. A row has one status, one line that explains it, at most one action and ⋯. A song that has stopped moving (`13` §4) offers Analyse again; one that another tab or device is sending says so. Nothing says "3/8".
6. **Ready to practise** is the shelf of covers. A plain ready song says nothing more. Chords only, Partial, being analysed again (`29` §6) and a new analysis that failed ("Your song stays as it was") say so. In the default order and unfiltered, the shelf leaves out the song on the stand.
7. **A cover** is the still of the video the song was added from (`i.ytimg.com`, the one image host the CSP allows; `alt=""`), else the song's waveform wrapped round its instrument. The stills and the examples' sleeves (§3.3) are the only pictures the app shows that it did not make.
8. **The waveform** is `songs.waveform`: 96 loudness levels (0–100 of the loudest slice, from RMS) that Practice sends once it has decoded the audio (your part once its stem is in, the song before). Null until the song has been opened once; a visitor's example sends none.
9. **A song's menu** is the same from ⋯ and from right-click (Shift keeps the browser's). Neither re-analysis is offered while one runs.
10. **The shelf ends with the place for the next song.** A filtered view, or a page with more to load, has none.
11. **Toolbar:** it appears from seven songs, while a filter is on, or when there are more pages.
    - The pills are the parts the library's songs have (a song counts for every part it has, `29` §5), and one instrument alone shows none. While a filter is on or more pages can load, every instrument is offered.
    - All of it stays in the URL. A new filter keeps the songs on screen until its own arrive.

- **Opening a song** anywhere asks which part to practise first (§3.7.8, `?ask=part`). A clip under Worth a revisit does not ask.
- **Motion** is `26` §10: songs travel to their new place, and a song's waveform travels to and from the song map. Browsers without view transition types cross-fade.
- Not built: a song's sections and clips drawn on its waveform (s41b).

### 3.6 Add song
- One scrolling column in a dialog, or a full-screen sheet on phones, with the tabs File · Link · Record above it (the last used is remembered). Focus starts on the chosen tab.
- **File:** warnings don't block; blocking problems are inline with "Choose another file"; a duplicate offers **Open it** or Add anyway.
- **Link:** the error shows inline on blur and submit. A link already in the library gets the duplicate notice. Also downloading the video is a switch that states its cost.
- **Record:** the explainer comes before the browser's prompt, and nothing asks for the microphone on opening.
  - A take longer than a song may be says so here.
  - Closing with a take that was not added asks first, since it can't be redone.
  - A browser that can't record offers the other two tabs.
- **Analysis:** Full or Lite; the Welcome analysis is the default. There is no part question (`29` §6): a new song starts on the learner's own instrument. A used-up allowance says "Unavailable" with the reason right under it.
- **Submit is never disabled in advance.** Pressed too early, it says what is missing beside the cause and moves focus there.
- **States:** cap reached (the limit, the reset date, See Plus; Lite still offered), Welcome available, offline (queues), unsupported or too long. An upload continues after the dialog closes, shown in the shell.

### 3.7 Practice `/songs/$songId/practice` (focus shell)
Behaviour per `12`; this section fixes order, states and copy. Three flat bars, told apart by ground and one hairline, never by cards or islands: the **top bar**, the **music** edge to edge, and the **transport** across the foot. **Loop** and **Mix** open over them as large dialogs only when asked for (`12` §1.1).

#### 3.7.1 Regions (wide: 1280 px and up)
What is done most while playing (back a bar, Play, the loop, slower, louder) is in the transport; nothing else takes height unless asked for. Every control is quiet at rest, so the music keeps the ink.

**Chrome steps back** after 2.5 s of untouched play.
- What is marked `data-recede` fades: the top bar, and piano's Hands and options where they stand on the chord line. The transport, the song map and anything read stay whole.
- Any pointer movement, key, touch, wheel or keyboard focus brings it back at once. On touch the first tap only wakes it, so nothing unseen is pressed.
- Nothing fades with a dialog or a popover open, on the Fix page, while a pass is being asked about, or under increased contrast.

**Top bar,** in order: the way back, title and part line, **part switcher** (§3.7.7) · **view switch** (§3.7.5) · what changes how the view is drawn (piano's **Hands**, **view options**) · unsure chip, **Aa**, **⋯**.
- The view switch stands alone on Play's centre line from 1024 px, so it is always in the same place.
- **View options** is one text button that states its value and names only what the view on screen uses ("As played ▾"). A tuning other than standard is named ("As played · Drop D"); one the recording sounds like is asked ("As played · Drop D?").
- The **unsure chip** shows only while something is unsure, because a "?" with nothing behind it reads as a warning. It opens the legend (`26` §5), which ends with **Fix {n} unsure**. A phone has no chip.
- **⋯** holds exactly four rows: **Keyboard shortcuts** (`?`), **Progress**, **Video** (only when the song has a downloaded video) and **Fix the transcription** (`E`).
- Search is a button on touch screens; with a fine pointer ⌘K is the way.

**Song map** (top of the transport)
- The bar number and the clock are readouts, not controls. Before the first downbeat the bar reads "–", never a bar 0.
- The overview holds your part's waveform (the song's without stems), the loop band with draggable edges and keyboard nudging, and the now-line. A tap seeks to the bar's start.
- The pip per beat and the song's length in bars show only on one row (from 1280 px).
- Section chips over it are not built (s41b, `21` V3).

**Music, edge to edge**
- As many bars a row as fit legibly, one to four, set by the song's busiest bars. A bar too busy for the pane gets smaller digits down to the reading distance's floor (`26` §6.3; on the Fix page, down to the desk's). Too busy even at the floor, the tab runs on one line that scrolls sideways, every note drawn apart.
- Bar numbers follow the song's own count, so the tab, the Fix page, the loop and the address name a bar the same way.
- The place is always marked three ways: the playhead at the full height of the row, the current bar's wash and number, and in the last bar of a row a mark at the start of the next.
- Nothing floats on the music but the count-in number and a URL import's video.

**Chord line** (head of the music)
- It shows only where the paper needs one: the lanes views, piano's keyboard, the vocal phrases. Tab has none, since its chords stand over it. Its hand-off is `26` §10.
- **Over piano's Notes and Staff it is a beat ruler.** The chord playing stands at a now-line on the screen's centre, above the keys the learner is watching, and the chords ahead stand at their distance in beats. Distance is the only count shown; "Next · in 3 beats" is read out.
- On the ruler, a name with no room before the next is left out until it has. A next chord beyond the ruler stands at its end with "Next · bar 12". Under 1024 px the now-line follows the chord from the left.
- The line is for reading: Hands and the piano options stand on it only where the top bar has no room (Hands under 1280 px, the options under 1024).

**Transport** (one toolbar, "Playback"; three groups in the same order at every width)
- **Tools:** Loop · Mix · Count-in · Click · piano's Wait for me. Each shows its name over its value in words ("Off", "Your mix" when it matches no preset); nothing is a bare glyph. Loop has an ink edge while on.
- **Position:** Restart · Previous bar · **Play/Pause** · Next bar. Play is the one filled circle (64), on the screen's centre line at every width from 641 px.
- **Speed and volume:** the speed in per cent over its BPM, between − and +; the volume as one capsule in the bar. Under 1280 px the volume is a button that opens the capsule.
- A control's accessible name joins its name and its value ("Count-in: 1 bar"). An unavailable control says why to assistive technology.
- Every control is at least 48 px (44 on a phone) with no key printed on it; its tooltip names the key.
- After a looped pass the pass question takes the tools' place (§3.7.4).
- From 1280 px the transport is one row, under it two (§3.7.2), so the tools keep their words. Nothing that arrives moves the controls, and nothing overlaps or leaves the screen at any width from 320 px.

**Loop and Mix dialogs** (§3.7.4) are closed by default and open one at a time, from their transport controls, `X` (Mix) or `?tab=loop|mix`.
- The foot holds **Play** (the one filled control), the place in the song, and **Done**. There is no ×: Done and `Esc` close it.
- It opens with focus on itself, so Space plays at once; keys and the pedal act as ever.
- **At 1280 × 800 every control is in view with no scrolling.**

#### 3.7.2 Other layouts
| Layout | When | What differs |
|---|---|---|
| **Phone** | ≤ 640 wide (any pointer), or touch ≤ 640 tall | One bar a row. The top bar has **Part and view** (§3.7.7) in the centre and reads the title out only. The transport is three rows: five equal cells (Loop · Mix · Count-in · Click · Volume), the position, the speed. The pass question, or the line saying what bar to tap next, takes the cells' place. No word is clipped at 360 px; every control ≥ 44 px |
| Phone **Chords** view (glance) | Phone portrait, Chords view chosen, chords present | For reading from a stand, at the reading sizes: the place, the current chord with its shape or keyboard, and one next chord. At the foot the loop and the speed, or **Loop this bar** while there is no loop |
| **Loop and Mix dialogs** | Every width | Columns from 1024 px. On a phone one column on the whole screen, Play and Done always at its foot |
| Tablet, and windows 641–1279 wide | Coarse pointer with shortest side > 640; any window under 1280 px | The transport is two rows: the tools with speed and volume, then the position with Play centred. At the stand, the reading sizes of `26` §6 apply |
| With video (URL import) | A downloaded video exists | A floating player over the notation's bottom right, closed by default, opened from ⋯ → Video |
| `stage` appearance | Stored `stage` | The layout of the device at no less than Music-stand sizes (`26` §2) |

#### 3.7.3 A song arrives: the waiting screen (`29` §6)
A song shows only its progress until its analysis has finished, then opens complete. What the learner watches is the song coming apart into its instruments; the same lanes are then the parts to choose from (§3.7.8).

- **When:** the song's only analysis is queued or running, or its upload is still on its way to one. A song with a finished analysis never shows it (§3.7.7 older songs; Analyse again).
- **It mounts** no transport, notation, mixer or audio engine, and requests no stem or source audio. It reads three small documents as they appear: the beats, the chords and the presence (where each instrument plays).
- **Content,** one column, no card:
  1. **The song:** its cover (grey until playable), the title and what is known so far. Never "Untitled" beside a name the app has.
  2. What needs the learner: an upload that was interrupted, failed, or is older than 7 days; an analysis that has stopped moving, with **Analyse again** (`13` §4). An upload on its way elsewhere says so and offers nothing. **Cancel upload** is there for as long as it is sending or stuck.
  3. The processing-machine-offline line (`analysis.queued_offline`) when it applies. No time is promised then.
  4. **The step working now** with the time left, and one bar (`role="progressbar"`, named by the heading, `aria-valuetext` = the running step).
  5. **The lanes,** one per instrument in mixer order, each saying in words and a glyph how far its part is: where it plays, **Transcribing**, **Ready**, or **Not in this song** (not a failure). They are drawn in ink, as on the practice screen, and told apart by drawing and name. While the machine is off nothing moves. A Lite song stays one line.
  6. That the learner can leave the page (once there is an analysis) · **Show every step** (closed) · **Back to the library**.
- **Motion** (`26` §10): only changes animate. A page opened part-way shows what is there without replaying it.
- **Steps:** the part transcriptions are one row from the first start to the last finish ("2 of 5 parts done"), so the list keeps one length whatever the song has.
- **ETA:** `13` §4. A padded range when uncertain; it changes only when a stage finishes, never sits at 99 %, and is hidden if a remaining stage has no timing yet.
- **Announcements:** the polite live region says each stage milestone once (those that ended between two looks together), then that the analysis finished or failed. What was done when the page opened is not announced.
- **The move on** happens once, when the analysis is `done` or `partial`, in the same document without a reload.
  - A song with two or more parts that was never practised, or was opened from the library, goes to the part picker (§3.7.8).
  - Otherwise Practice opens on the song's current part or, if that is absent, the first part it has in mixer order, said once ("No piano in this song. Showing guitar.").
- **Failed or stopped:** Practice with the failure message in the notation's place (§3.11). The song's own audio still plays.
- **Soft failures** leave a usable partial song with the reason in plain words and at most one action that fits it (§3.11).
- **Example songs** are analysed already and open at once.

#### 3.7.4 Loop, Mix, the Fix page and overlays
What the tools do is `12` §5 (loops, ladder, passes, Progress) and §7 (mixer).

- **Loop dialog,** in order: the loop's switch · its bars (the **bar map**, From and To, lengths, moving and clearing) · each repeat (the pause, **Ask how each pass went**) · saved clips · the **speed ladder** with every setting in place and a sentence that sums them up.
  - With no loop it says how to make one.
  - A clip's Rename and Delete offer Undo instead of a confirm dialog.
  - Before the beat is found it says bar loops wait for it, and shows the saved clips.
- **Mix dialog,** in order: presets as one radio group (**Your part loud** · **Minus-one** · **Original** · **Rhythm only**) · helpers (**Click volume**, **Hear the chords**) · the stems in mixer order, your part first · **Reset mix** and "Use as default for {part}".
  - Rhythm only shows only when both its stems exist. On a song that doesn't have the part, only Original and Rhythm only are offered.
  - Mute and Solo are in words. The stems a Solo silences say "Not heard".
  - While stems are awaited or after they are removed, a `Status` says so and the helpers stay.
- **Progress dialog** (from ⋯, ⌘K and `?tab=progress`): with a clip, today's figures, the last 30 days, the sessions and the **Weekly goal** switch (§5.5); without one, the song's clips with their best clean tempo.
  - The chart has a text alternative, and tells the session's best pass from its first clean one by line and marker, not by colour alone.
  - Warm up with yesterday's hard bars is offered on the first session after a day away.
  - Empty states say how to get a clean speed to show.
- **The Fix page:** §3.8. Leaving it returns to Practice as it was left (`12` §4).
- **View options** menu: the level, the capo, and for a tab **Tuning** (each named with its strings from the lowest up) and **Fingering**. While the learner has not chosen a tuning and the recording points to another one, it says "Sounds like Drop D" with **Use Drop D** and **Keep Standard** (`07` §6.1).
- **Display popover** (**Aa**, `display-tab.tsx`), on this device and applied at once. They are the same settings as Settings → Display & practice (§3.9):
  - under 1024 px first the level, capo and tuning, since the top bar has no room for them;
  - Appearance: Dark, Light or Follow my device;
  - Reading: where the screen is, the reading size, the Hyperlegible font;
  - Notation: Show uncertainty (`U`) with the marks' key, how the notation follows the music, the playhead, Reduce motion.
- **Key and pedal confirmation (PedalHud):** one quiet line ≤ 100 ms after the press, "{source} · {action}" ("Right pedal · Play"), for 1.2 s, announced politely.
  - It sits over the transport's top edge on one row and over the song map on two. It should never cover the music; where it does today: `12` §8.
  - It ignores the pointer, except "Pedal detected? Set it up", which links to pedal setup and stays 5 s.
  - An action that isn't available is answered too ("No loop — tap two bars").
- **Pass question:** after every pass of an active loop, the tools' place in the transport asks "Pass {n} at {speed} — how was it?" with **Not yet** `N` and **Felt clean** `C`, in the pedal's order (left again, right go), both outline.
  - It stays until it is answered, the loop changes, or the next pass ends and asks about itself.
  - It appears whatever **Ask how each pass went** says. That switch (off by default) only makes the loop wait for the answer before the next pass.
- **Count-in:** the beat number centred on the notation, static under reduced motion. It is a number, not a flash, and the one thing that may sit over the music.
- **Shortcuts overlay** (`?` on desktop; ⋯ → Keyboard shortcuts on every layout): every practice key by what it is for, with a search field. On the Fix page it lists that page's keys.

#### 3.7.5 Instruments
Views and levels are `packages/contracts/src/instruments.ts` and `12` §3.

| Instrument | View switch (default first) | Level |
|---|---|---|
| Guitar | Tab · Notes · Chords | Chords only · Simplified · As played |
| Bass | Tab · Notes · Chords | Root notes · As played |
| Piano | Chart · Notes · Staff, plus **Hands** | Simple (triads) · As played |
| Drums | Grid · Staff · Chords | Main groove · Simplified · As played |
| Vocals | Melody · Chords | As sung · Simplified · Chords only |
| Something else | Chords | — |

- **Piano's Hands** (Both · Left · Right) draws the other hand at 45 % and leaves it off the keys. The audio is unchanged.
- **Wait for me** shows only where Web MIDI exists. The keyboard it hears and a blocked permission are said in the key and pedal line; the keys it waits for are read out. On Free it is locked ("on Plus and Ultra") and opens the upgrade sheet.
- **Drums:** one line under the grid says what its letters stand for.

#### 3.7.6 Keys and pedal
`12` §8 owns the key table, the focus rules and the single-key switch (WCAG 2.1.4); `model/keymap.ts` is the map.
- Every practice action has a key, and a control on the screen that does the same. The keys are listed in the shortcuts overlay and named in tooltips, never printed on the screen. Every press is confirmed in words (§3.7.4).
- Keys act while the Loop or Mix dialog is open. Any other popup, and any text field, owns its keys.
- `1` `2` `4` `8` loop that many bars from the bar playing. With the playhead inside a loop, the loop keeps its first bar and only changes length.
- **`Esc`** goes one step at a time: it lets go of a loop being chosen, else closes the dialog or popover in front, else leaves the Fix page for Practice.
- **The pedal has two sides and one rule: left means again, right means go** (what that is at each moment: `12` §8). The transport says what each side does once a pedal has been pressed (from 1536 px).

#### 3.7.7 Parts (`29` §6)
A song analysed once has every part the analysis found. The learner moves between them; nothing is analysed again. What a switch keeps and how it is prepared is `12` §6.

- **Where:** in the top bar left of the view tabs, since the views are the part's. Its accessible name is "Part: Guitar".
- **The menu,** all radio items: the part being practised first, then the other present parts in one fixed order (guitar, bass, piano, drums, vocals), then one quiet line for parts looked for and not found.
  - The current part has a **check**, never colour alone. A part that opens on its chords says **Chords only**.
  - No part is ever "getting ready": the screen exists only when every part is done.
- **Phones:** the bar has room for one centre control, so the part and the view share it (**Part and view**, a sheet with the parts, then the views). Choosing either closes the sheet.
- **No switcher** for a song with one present part and nothing to find, for a Lite song, or on the Fix page, which works on the part Practice had.
- **On a switch** the key and pedal line confirms "Part · Bass" at once. The screen follows when the next part's music is ready, the previous part left whole until then. Playback has no gap.
- **After a pick by pointer** focus goes to the page, so Space is still Play; from the keyboard it returns to the control.
- **Older songs** (analysed for one part, before song-level analysis): the menu lists the one part, then **Find the other parts**, which re-runs the analysis for free (`29` §4).
  - The song stays practisable while a line above the music and the menu say the rest is being found. It moves to the new analysis when that has finished and playback next stops, and never goes back to the waiting screen.
  - If the new analysis fails, a toast says so and the song stays as it was.
  - An example song has no audio of its own to analyse again and never offers it.

#### 3.7.8 The part picker (`29` §6)
Each time a song is opened from the library, and the first time it opens after its analysis, the learner sees what is in it and chooses what to practise. It is the arrival screen (§3.7.3) in its second mode, so the lanes watched while waiting are the parts chosen from; nothing is a modal.

- **When:** the song's latest analysis is a finished (`done` or `partial`) song-level analysis with two or more present parts, **and** the song was opened from the library (`?ask=part`) or has never been practised (its saved `player_state` is empty).
- **Never** for a visitor's example, a Lite song, an older part-level song, a one-part song, or a song whose summary cannot be read: those open on Practice.
- Once a part has been started, or there is nothing to ask, `ask` leaves the address. A reload, a bookmark and the way back from Fix then open on Practice.
- **Content:** the present parts as one radio group in mixer order, then absent parts as one quiet line. Each row says what the part opens on, marks the learner's own instrument, gives the unsure share as a frequency where it is worth saying (`fraction_low_conf`, `05`), and has **Listen**.
- The page's one filled control names what it starts: **Practise guitar**.
- **Chosen already:** the part the song is saved on (the last one practised, or at first the learner's own instrument) when the song has it, else the first present part.
- **Listen** plays that part's stem alone from where it first plays at length, up to 15 s. Pressing it again, or another row's, stops it. It is the only audio the screen asks for, and only on that press. A stem that can't be played says so and the choice still works.
- **Keys:** the rows are native radios (arrows move the choice, Tab reaches Listen and the pill); Enter starts.
- **Starting** saves the part with the song (`songs.update`: `instrument`, and a first `player_state` when there is none). Practice then takes the picker's place in the same document, opened on that part: a new song from the top, a practised one at the place, speed and clip it was left at (or `?at=`), with the part's own view and mix (`13` §5).
- The polite live region says so when the picker appears after the wait.

### 3.8 Fix `/songs/$songId/edit` (focus shell)
A page that asks **one question at a time** about what we weren't sure of: see the spot, hear it, decide, and the next one comes. Someone who can't read notation should know on first sight what is asked, how to hear it, what the choices are and how many spots are left. Why, how it behaves, its ways in and back, and what is deliberately not here: `12` §4. Its strings are the `fix.*` keys.

**Order at every width:** top bar (back, the song, Undo and Redo, **Your edits**, **Beat is off?**) · the music, taking all the room that is left · the progress line with the number of spots left and the last decision · the question · **Hear it** · the answers · Previous, Skip and the main button.

- **The music** brings the spot to the middle. A tap on a note, a chord or a bar asks about that instead. Nothing covers it.
- **The question** says what we wrote, where, and, for notes, how often a guess like it is wrong. A chord gives no number, because chord scores are not calibrated.
- **The answers** are one radio group and the first is always "Written now". Choosing one plays it.
- **The main button says what it will do** ("Keep G", "Change to Em"). For something we were sure of it says "Leave it as it is" until another answer is chosen.
- **One filled control.** The fill is on Hear it until the spot has been heard, then on the main button. It is never a gate: deciding without listening works.
- **The last decision** stands beside its **Undo**, always in the same place. Undo and Redo name what they take back.
- **The end of the queue** says how many spots were kept and changed, and that Practice now uses the music as it was left. With spots skipped it says how many are still unsure and offers to go through them.
- **Nothing to check** says so, and that anything can still be tapped in the music.
- **Revert all edits** is the page's one confirmation (Cancel focused). While **Show original** is on, a line over the music offers the way back.
- **Beat is off?** says each fix by what is heard ("The count is too fast"), not by its musical name.
- **Offline,** "Saved on this device" stands beside the last decision. **An edit the server refuses** is put back, and an alert says so.
- **The recording doesn't load:** Hear it gives its place to a line that says so, and the learner can still answer.
- **Announcements:** the question and the last decision are polite live regions, a refused edit an alert.

| Width | What differs |
|---|---|
| ≥ 1024 px | Under the music, the question and Hear it stand left of the answers, on the music's own margins (at most 90 rem) |
| 641–1023 px | One column; the answers in one row |
| Phone, upright | One column; answers two across without shapes |
| Phone, on its side | The music on the left half, the question on the right. Hear it is 48 px here (64 elsewhere) so the answers show without scrolling |

- **Search:** `part` (the part Practice had), `bar` (1-based, as `?loop=`), `end`, `note`, `chord` (what was tapped), or `step=next|previous` (`J` / `K`). Without them it opens on the first spot of the queue.
- **Title:** "Fix · Splitune". **Gap:** it should also name the song ("Fix · {song} · Splitune"), so that two tabs can be told apart.
- **Way back** returns through history to the Practice entry that opened the page (`12` §4). Opened from a link, with no such entry, it opens Practice of the song.
- The loading and error states are Practice's. A song whose analysis has not finished goes to Practice's waiting screen (§3.7.3).
- The route and the page load only here; the practice route's budget (`28` §3.1) never carries them.

### 3.9 Settings `/settings/*` (a dialog over the library)
Settings opens over the library, which stays mounted behind it with its filters and scroll (`features/settings/settings-dialog.tsx`). An address opened directly (an email, a checkout's return, practice's "Set it up") shows the same dialog.
- **Frame:** one size in every section, so it never jumps; only the section scrolls. Below 768 px it fills the screen and the section list is one line of tabs.
- **Leaving** (Close, `Esc`, a press outside or Back) goes to the library. A field still being edited is saved first. Changing section replaces the address, so one Back leaves Settings.
- The changelog, Delete account and the upgrade sheet open over it and dim it.
- **Each field saves on its own and says so;** there is no global save button.
- **Section order:** Account · Billing · Usage | Display & practice · Keyboard & pedal | About.

Sections:
- **Account:** who is signed in, with Sign out beside them, then the profile, then privacy and data (the training opt-in, the export, and last Delete account, §3.11). The re-auth Confirm is never disabled and shows a field error. Controls that need a connection say "Unavailable offline" in their names.
- **Billing:** §3.10.
- **Usage:** the allowance meters with words beside them (an unused meter is still visible), then the plan. Its figures are not repeated in Billing.
- **Display & practice** is saved on this device; Left-handed is on the account and says so. It opens with what is seen first: the themes as pictures, then a sample of the music at its real size over the settings that change it.
  - The sample keeps one height, so nothing moves while the size is dragged.
  - `stage` stays a valid stored theme id with no choice; it shows as Dark.
  - The speed ladder for new loops is off until the learner turns it on.
- **Changelog** (`changelog-content.ts`): newest first; each release says what it brought a player, in their words. No commits and no internal work.
- **Keyboard & pedal** is saved on this device.
  - The page listens to every key with nothing to focus first. A press shows on its side of the drawn pedal and the line under it says what the key does on the practice screen.
  - **Change** on a side waits for that side's key; **Reset** appears once a key has been learned. The pedal's own keys do not scroll the page while the drawing is in view.
  - The shortcut list is the `?` overlay's (`shortcut-groups.ts`, one list for both). Any action can learn a key, for a pedal with more than two buttons; the fixed keys can't. A key learned for one action leaves the action that had it by default.
- **About:** the version with **Copy** for a problem report (on a phone the only place it shows), what's new, then the models grouped by what they do for a player with links to their sources, the provenance register, the fonts with their licences, and the personal-mode line.

### 3.10 Billing (`/settings/billing`; the checkout in the bare shell; personal mode `25` §2)
Billing is also the mock provider's portal: its actions go through the portal session and the webhook, so nothing leaves Settings to change a plan. Its states are the stories of `features/settings/billing-settings.stories.tsx` and `features/billing/plans-page.stories.tsx`.
- **Order:** the outcome line (after an action, or `?checkout=`), the plan block, the no-charge line, **History**, **Cancellation** last.
- **Plan block:** the plan, what it includes (allowances from `/me`), then what happens next: the Welcome line, the renewal, until when a cancelled plan stays active, the plan it moves down to, past due, or a refund.
  - A `Status` shows only when something needs attention: Payment failed or Ending.
  - If the price fails, the renewal date stands alone with Try again.
  - **See Plans** is primary on Free and **Adjust plan** an outline on a paid plan. **Resume {plan}** when cancelling, or **Keep {plan}** when moving down, comes before it and is primary.
- **Plans page** (`/plans`): Plus and Ultra side by side under one Monthly / Yearly switch, which starts on the account's own period. There is no card for Free: moving down to Free is Billing's Cancellation. It fits a 900 px tall desktop window without scrolling.
  - The next plan up is the page's one primary. Each card's action has a line that says what follows.
  - **Down** to Plus is one tap and starts when the paid period ends (`23` §7); then the card says when it starts and **Keep {plan}** undoes it. Neither this nor a change of period is offered when past due.
  - It carries the fair-use line and the no-charge line.
- **History** (any account that ever subscribed): `GET /v1/billing/history`, newest first, what happened and its date. No amounts, no invoices, no receipts.
- **Cancellation** (a paid plan that isn't cancelling) is the `destructive` outline, last in the page and in Tab order, never filled (`14` §4.4: one tap, then Resume undoes it).
- **After an action** the outcome line at the top takes focus; back from checkout it does not. Offline, one line says changes need a connection, and an action tried offline moves focus to it rather than repeating it.
- **Upgrade sheet** sells the plan above the account's own and says that it can be cancelled in one tap. From Plus, it says that Ultra starts today in place of Plus. If prices fail, the benefits stay and Continue says why it is unavailable.
- **Mock checkout** (`/billing/mock-checkout`): the plan, its price, the renewal note, Start and Cancel, the no-charge line. No card fields and no outcomes to rehearse: a failed payment or a refund reaches the webhook only as a signed event (`25` §2).
  - A failed Start leaves both buttons usable; prices that fail offer Try again.
  - An expired link tells a signed-out visitor to sign in first, and a signed-in one to start again from Settings → Billing.

### 3.11 System pages, banners, dialogs and toasts
- **A system page** (unsupported, 404, error, account deleted) is a plain message with no card and one filled control. Where it leads depends on being signed in (library, or Home and the example song). The error page says what Reload does and that the learner's data is safe.
- **A banner** is one quiet line with a `Status` glyph and words, never a tinted bar. Its action is outline.
- **Toasts** never cover a bottom bar or the practice transport.

| Item | Content | Action |
|---|---|---|
| Unsupported browser (bare) | `system.unsupported`, which names the missing feature in plain words; the supported versions under Details | Copy link · the library, or Home when signed out |
| Analysis failed (practice) | `analysis.failed_title`, the reason's sentence, and that it used no analysis, in the notation's place | **Try again** (outline, since Play stays the filled control), or Choose another file when trying again can't help (`13` §7) · Back to library |
| Analysis failed (library) | A row under Needs you with the same | **Try again** unless it can't help |
| Separation failed (practice) | `practice.stems_unavailable` | Try again (runs the analysis again) |
| A part didn't load (practice) | `practice.stems_missing`: the parts by name, the rest plays. When the list of stems can't be read, `practice.parts_unlisted`: the song plays as one track | Try again |
| The song's audio, or the notation, didn't load (practice) | `practice.audio_failed`, `practice.notation_failed`; offline `practice.not_offline`, `practice.notation_offline` | Try again (not for the audio while offline) |
| The notation is held back (practice) | The reason (§5.6), on chords | Show tab anyway / Show notes anyway |
| No chords to fall back on (practice) | `practice.notes_unsure`, over the notation | — |
| Rough part (practice) | The part didn't separate cleanly, so the tab may be rougher | Show chords instead · Close |
| Another analysis is running (practice) | Finding the other parts, or analysing again; the song stays practisable | — |
| Stems expired (practice) | `practice.stems_expired` | Re-create stems |
| A stage fell back (practice) | Its copy (§5.6) | — |
| Worker offline | `analysis.queued_offline` | — |
| Offline | `system.offline` | — |
| Update ready | `system.update_ready` | Reload (never during playback) |
| In-app browser | `system.in_app_browser` + platform hint | Copy link · Dismiss |
| iOS install hint (app shell) | Tap Share, then Add to Home Screen | Dismiss |
| Screen can't stay on | `practice.screen_tip` | Close |
| Playback interrupted | Paused by another app or a call | Tap to resume |
| 404 | The number (left out on public pages) and a sentence | Go to library |
| Error boundary | `system.error` + error id (copyable) | Reload · Go to library |
| Delete song dialog | `delete.song_confirm`, which names the song, and what goes | Cancel · **Delete song** (destructive solid) |
| Delete account dialog | `privacy.delete_title` and what goes; then, for a stale session, `privacy.reauth_title` | Cancel · Delete account (destructive solid) |
| Toasts | Renamed (names the new title, with Undo) · song deleted · analysis started · `editor.rejected` (`role="alert"`). The Fix page says what was saved in place, not in a toast (§3.8) | — |

### 3.12 Command palette (app and focus shells)
- Its code loads on first use. Results are grouped **Songs**, **Clips**, **Actions**, with the typed text in bold. ↑/↓ move and Enter runs.
- The active row is an ink edge and hover is the only fill. Each action shows its key where it has one.
- **Actions anywhere:** Add song (`A`) · the theme · Set up a pedal · Display and reading · each Settings section · Sign out.
- **Actions on Practice:** Loop bars {a}–{b} (typed "loop 17-20") · switch view · "Part: {part}" for each other part · Display and reading · Progress.
- Add song has no global chord: ⌘/Ctrl N is reserved by browsers.

## 4. States catalogue
Every screen has all of its states below. A loading skeleton has the shape of what replaces it, so nothing moves when it arrives.

| Screen | Empty | Partial | Error | Offline |
|---|---|---|---|---|
| Library | What to do first, **Add song**, an example; no results from a filter offers Clear filters | Rows under Getting ready with their stage and time left | Inline, with Retry (cached cards stay) | Cached songs shown; others grey with "Needs connection" |
| Add song | Drop zone | An upload continues after closing (§3.6) | Per §5.6 | `import.offline` (queues) |
| Practice | — | The waiting screen until the analysis has finished (§3.7.3); a partial analysis opens with its banners | Per-layer inline reasons (§3.11); a failure card only when the song never loaded or is gone (a later read that fails changes nothing on screen) | Stems kept on the device play (`10` §6); otherwise `practice.not_offline` |
| Practice tools and Fix | The next step (§3.7.4, §3.8) | Mix before stems: what it waits for; the helpers stay | Inline; an edit the server refuses is put back (§3.8) | Edits queue ("Saved on this device") |
| Settings | — | — | Inline per field | Read-only with a notice that the settings need a connection |
| Command palette | What can be typed | — | — | Songs only from the cache |

Practice's loading text appears only after 1 s.

## 5. Content design
### 5.1 Voice
**A calm coach who knows music.** Plain words, short sentences, real numbers, honest about uncertainty, encouraging without hype.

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
| Spot · Answer · Edit | On the Fix page: one thing to check · what it could be · one saved change | Issue, suggestion |
| Dark · Light | The themes | Dark mode, light mode, Night Rehearsal, Daylight |
| Stand view | The tablet layout for a music stand (not built, s43) | Stage mode |
| Pedal | A page-turner pedal | Foot switch, HID |

### 5.3 Style rules
- Sentence case for everything, including buttons and titles. Product names keep their case (Splitune Plus); the wordmark is lowercase, the name in copy is "Splitune".
- Buttons are verbs naming the outcome: "Start practising", "Delete song". Never "Submit", "OK" or "Yes"; a confirming answer names the thing.
- Numerals always, with a non-breaking space before units: "70 %", "84 BPM", "−3 dB" (U+2212), "0:45", "1:02:10"; "1 h 20" for practice time. Speed as % first, BPM second; the ladder goal as "→ 100".
- Bars are 1-based in UI and URLs ("bars 17–20", en dash); "Pickup" for bar −1; beats are 1-based ("Bar 12, beat 3"); bar.beat as "26.3".
- **Uncertainty as frequency:** "about 1 in 3", "we'd guess wrong about 1 time in 3"; never a percentage or decimal probability. Round to 1 in 2 / 3 / 4 / 5 / 10 / 20.
- Dates: "1 Dec", "1 Dec 2027" when not this year; relative up to 7 days ("yesterday", "3 days ago").
- No exclamation marks except for a success the user caused, at most one per screen. No emoji.
- Errors never blame and never show raw codes; technical detail goes behind "Details".
- Accessible names match visible labels (WCAG 2.5.3). Icon-only buttons use the verb ("Play", "Restart loop"). State goes into the name ("Count-in: 1 bar").
- Prefer two short sentences over an em-dash join. The em dash stays in fixed phrases ("Pass 2 at 75 % — how was it?").

**Gap:** `help.a_what` and `practice.arrival_tempo` have an ordinary space before their unit.

### 5.4 Message formula
**What happened** (one sentence) + **what it means for you** (optional) + **what you can do** (action buttons). Example: "The upload stopped. Check your connection and try again. [Retry]".

### 5.5 Motivation and progress UI
- Show competence evidence: best clean tempo per clip, the 30-day chart, **the first clean pass next session** (the honest retention measure), "+10 % on Chorus riff" this week.
- This week is seven bars as high as each day's minutes. A day without practice is a short dash and is never mentioned.
- Goals are optional and weekly (off by default); no daily quota and no reminders.
- No streak counters, leaderboards, badges, confetti, loss-framed notifications or red notification dots.
- Notifications, once built (s44), come only when asked for and are neutral ("Paper Boats is ready to practise.").

### 5.6 Message catalogue
- Keys are `area.situation` in `apps/web/messages/en.json`. `CATALOGUE` in `apps/web/app/copy-keys.test.ts` pins the exact copy of some: a change to pinned copy edits both files together. The same test fails on a hard-coded user-facing string in a screen.
- The UI renders by code only; `ErrorEnvelope.message` is for logs, never shown as it is.
- **Pipeline codes** (`05`; a failed stage's `error_code` or `fallback_reason`) map to copy in `apps/web/app/lib/reasons.ts`, not by a naming rule: a new code needs an entry there.
  - An unknown code of a **failed analysis** falls back to `analysis.failed`.
  - A stage that only fell back (the song is there) says nothing when its `fallback_reason` has no copy of its own. It never reads as if the analysis itself had failed.

**Gap:** `delete.account_confirm`, `import.live`, `import.speech`, `mixer.all_stems`, `plan.allowance`, `practice.beat_off` and `practice.fix_saved_note` are pinned by the test but no screen uses them. Remove each from both files, or use it.

**Codes from the contracts → keys:** API errors in `apiErrorMessage` (`lib/reasons.ts`), view reasons in `VIEW_REASON` (`features/practice/banners.tsx`). What the code's table doesn't explain:
- `forbidden` reads as `error.not_found`, as the API's own answer for what isn't yours does (`04`: ids cannot be enumerated).
- `ViewReason.stems_unavailable` has no copy: it is informational, and the view is unchanged (`05`).
- `too_long` from the server is `analysis.reason.too_long`. `import.too_long`, which names the song's length, is for the check before the upload.
- `url_unsupported` with the reason `import_disabled` is `import.url_broken`: links are switched off, and the link is not at fault.
- `analysis_cap_reached` has a sentence per cap (Lite, Full, Full on Plus), and `plan.cap_fair_use` when the plan publishes no limit.
- `rights_warranty_required` and `taken_down` are dormant in personal mode (`25` §8).

### 5.7 Copy rules
What binds a change to `en.json`:
- **Retired names stay out of copy:** Import (use Add song), Backing (Band), Night Rehearsal, Daylight, Stage as a theme, "Pick another" and the part question (`29` §6), the progressive "what works now" states, handedness radios (a Left-handed switch instead), a score surface.
  - **Gap:** "import" is still in `start.coming`, `start.next_body`, `practice.not_uploaded`, `import.url_broken`, `import.url_unsupported`, `analysis.reason.video_unavailable`, `legal.privacy.what_body` and `legal.terms.songs_body`; they should say "add" or "add a song". `start.next_body` also promises practice during the analysis, which isn't so (§3.7.3).
- **Honesty gates:** §3.1 and §3.2, in the app as on the public pages.
- **Numbers** (scale, plan allowances, fair-use limits, the Welcome count) are passed into strings from their source (`accuracy-data.ts`, `GET /v1/billing/plans`), never typed.
- **Offline:** the app, the library and example songs open without a connection. A learner's own song does once its stems have loaded, until the device needs the room (`10` §6), so copy never promises that a song is saved for good.
- **Onboarding says what is happening now, never what to do next time.** Save says what is kept ("your loop and passes"); nothing promises progress or praise.
- **Billing says what is true:**
  - headings are nouns (History, Cancellation);
  - the no-charge line is said once per page as a fact ("No card is charged: payments in Splitune aren't real."), never as "simulated" on a control;
  - no payment method, invoice, receipt or amount the system doesn't hold;
  - a date says what will happen on it.
- **Practice says what a control will do and what is in play:** the Mix button names the mix in play; an empty tool offers its next step.

## Open questions
- Default theme for Practice (and Stand view, not built) after the music-stand test.
- Placement, on devices (owner), of "Works best with", "Also change the other G chords in this song", "Show original" and "Warm up with yesterday's hard bars".
- Add song's primary button says **Start practising** though the song opens on its waiting screen first; "Add and analyse" would be truer but changes a dozen e2e specs.
- A Lite song has no parts; whether its switcher should offer "Find the parts" (an upgrade to Full, `23`) is open.
