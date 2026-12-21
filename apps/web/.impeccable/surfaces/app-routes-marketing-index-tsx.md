---
version: 1
slug: "app-routes-marketing-index-tsx"
primary_target: "app/routes/_marketing/index.tsx"
related_targets: ["app/routes/_app/library.tsx"]
---

# apps/web — every screen

Scope: the whole web app. Modes: Operate for the app (library, add song, practice, settings, billing), Persuade for Home, How it works and Pricing, Read for legal.

Audience and job: a hobbyist with an instrument in hand learning their part of a song they chose. Constraints: copy, behaviour, routes, reading sizes, 64 px practice targets and WCAG 2.2 AA stay; both themes.

Owner decisions (2026-11-17): fully monochrome, no amber anywhere; Home images are abstract colour art the owner generates from `docs/home-art.md`; the font is the closest open match to OpenAI Sans.

## Direction contract

THESIS: Splitune in OpenAI's interface language: a quiet black-and-white tool where the learner's song and notation are the only loud things. It refuses the music-app default of a dark warm stage with one glowing accent.

OWN-WORLD: pure black and pure white grounds, achromatic greys, no brand hue. The primary action and "now" are the ink itself. Colour only for meaning: unsure blue, success green, destructive red, six stem colours, two piano hands, and the Home art. Figtree at 400 and 500. Pills for controls, 12 px fields and cards, 8 px media, hairlines and whitespace instead of boxes.

STORY: the visitor sees a calm, familiar interface, trusts it, tries the example song, and practises without the chrome competing with the notation.

FIRST VIEWPORT: Home: a bar with no rule (wordmark, two text links, a quiet Sign in pill, the one ink pill); a centred 64 px headline, one 17/28 sentence, two pills (ink "Try an example song", outline "Sign in"), two small notes; the top of a 16:9 art piece below. App: a 64 px bar with no rule, then the page's lead item and its one ink pill.

FORM: OpenAI's site and ChatGPT's app, played straight. seed: none (pinned) "Learn OpenAI's (https://openai.com/) UI design then redo every page of mine."

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
