import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { probeCapabilities } from '@/lib/capabilities'
import { instrumentLabel } from '@/lib/instruments'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { PARTS as BENCH_PARTS, EXTRA, range, score } from './benchmarks-data'
import { Help } from './help'
import { Instruments } from './instruments'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Instruments and songs, and Help (27 §3.2), in the marketing shell, in Dark and Light, at 1440,
// 768 and 375: Instruments as a guest, signed in, with motion reduced, and opened on the part its
// address names; Help with an address to write to and without one.
const meta = {
  title: 'Screens/Marketing/Support',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

/** A stand-in address (a reserved example domain), so the stories never show a real one. */
const ADDRESS = 'hello@example.com'

const instruments =
  (signedIn = false, path = '/instruments') =>
  () => (
    <AppStory path={path}>
      <MarketingShell signedIn={signedIn} contact={null}>
        <Instruments signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )

/** Each part's plate: its stem's hue, or the nearest plate there is. */
const PLATES = { guitar: 'teal', bass: 'violet', piano: 'lime', drums: 'sand', vocals: 'sky' }

const drum = (id: string) =>
  String(score(EXTRA.drums.pieces.find((piece) => piece.id === id)?.f1 ?? 0))

/** Each part's limit, with the measured figures it quotes from benchmarks-data.ts. */
const LIMITS = {
  guitar: /^Six strings\. The tuning is read from the recording: standard, .* drop C\. A capo/,
  bass: /^Four strings, written in standard tuning\.$/,
  piano: new RegExp(`: ${score(EXTRA.piano.staff)} of 100 notes land on the staff`),
  drums: new RegExp(
    `^Kick \\(${drum('kick')}\\) and snare \\(${drum('snare')}\\) score best\\. Cymbals \\(${drum('cymbals')}\\) and toms \\(${drum('toms')}\\) score lowest\\.$`,
  ),
  vocals: new RegExp(
    `^No lyrics\\. .* agree on ${score(EXTRA.vocals.annotators)} of 100 notes\\.$`,
  ),
}

const PARTS = ['Guitar', 'Bass', 'Piano', 'Drums', 'Vocals']

const panelOf = (canvasElement: HTMLElement, part: string) =>
  canvasElement.querySelector(`[data-part=${part}]`) as HTMLElement

/** A chosen part rises in (styles.css, stage-panel): wait until it is there. */
const risen = (panel: HTMLElement) =>
  Promise.all(panel.getAnimations().map((animation) => animation.finished))

/** The words and links of the page, the same in every state. Leaves the last part chosen. */
const expectInstruments: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(
    await canvas.findByRole('heading', { level: 1, name: 'Your instrument. Your song.' }),
  )
  const main = within(canvas.getByRole('main'))
  // In the bands of the public pages: the songs on the other grey, the limits, the black close.
  await expect(canvasElement.querySelector('.site')).not.toBeNull()
  await expect(
    [...canvasElement.querySelectorAll('main [data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'base', 'ink'])
  await arrive(canvasElement)
  // The five parts as tabs over one stage, guitar first; then the songs, the limits and the close.
  const tabs = within(main.getByRole('tablist', { name: 'The five parts' })).getAllByRole('tab')
  await expect(tabs.map((tab) => tab.textContent)).toEqual(PARTS)
  await expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual([
    'Guitar',
    'A file, a link or a recording.',
    'Where it struggles.',
    'Hear it before you bring your own.',
  ])
  const hero = canvasElement.querySelector('main section') as HTMLElement
  const height = hero.getBoundingClientRect().height
  // A page of facts: the title, the tabs, the stage and the cells under it share a leading edge.
  const edge = (element: Element) => Math.round(element.getBoundingClientRect().left)
  const lead = edge(canvas.getByRole('heading', { level: 1 }))
  await expect(edge(main.getByRole('tablist'))).toBe(lead)
  await expect(edge(panelOf(canvasElement, 'guitar'))).toBe(lead)
  await expect(edge(main.getByRole('heading', { level: 2, name: 'Guitar' }))).toBe(lead)
  // Each part: its plate, its held-out score range, how it is written, its limit with the
  // measured figures it quotes, its example, and its view in practice as one picture.
  for (const [i, part] of BENCH_PARTS.entries()) {
    await userEvent.click(tabs[i] as HTMLElement)
    const panel = panelOf(canvasElement, part)
    await waitFor(() => expect(panel).not.toHaveAttribute('inert'))
    await risen(panel)
    // Only the chosen part is there to read or to reach.
    await expect(
      BENCH_PARTS.filter((other) => panelOf(canvasElement, other).hasAttribute('inert')),
    ).toEqual(BENCH_PARTS.filter((other) => other !== part))
    const cell = within(panel)
    // One plate under every part: its hue is the chosen part's, and the one before fades off it.
    await expect(hero.querySelectorAll('[data-slot=stage]')).toHaveLength(1)
    const stage = hero.querySelector('[data-slot=stage]') as HTMLElement
    await expect(stage).toHaveAttribute('data-plate', PLATES[part])
    await expect(stage).not.toContainElement(panel)
    const before = stage.querySelector('[data-slot=plate-before]')
    if (before) await expect(getComputedStyle(before).animationName).toBe('site-leave')
    await expect(cell.getByRole('heading', { level: 2, name: instrumentLabel(part) })).toBeVisible()
    const { low, high } = range(part)
    await expect(cell.getByText(low === high ? `${low}` : `${low}–${high}`)).toBeVisible()
    // The figure is called what it is: a note score on held-out recordings.
    await expect(
      cell.getByText('Scored note by note, out of 100, on recordings held back for testing.'),
    ).toBeVisible()
    await expect(cell.getByText(LIMITS[part])).toBeVisible()
    await expect(
      cell.getByRole('link', { name: `Open its example: ${instrumentLabel(part)}` }),
    ).toHaveAttribute('href', `/start?instrument=${part}`)
    // Only the chosen part's view is drawn, and it fades in.
    const view = await cell.findByRole('img')
    await waitFor(() => expect(view).toBeVisible())
    await expect(main.getAllByRole('img')).toHaveLength(1)
    // It is tagged as the example song, with the key to its dashed marks, at every width.
    await expect(cell.getByText('Example song')).toBeVisible()
    await expect(cell.getByText('dashed where unsure')).toBeVisible()
    // Nothing under the tabs moves when the part changes.
    await expect(hero.getBoundingClientRect().height).toBe(height)
  }
  // What a player of anything else gets.
  await expect(main.getByText('Play something else?')).toBeVisible()
  // The limits are the importer's own: 20 minutes and 500 MB.
  await expect(main.getByText('Up to 20 minutes a song.')).toBeVisible()
  await expect(main.getByText(/up to 500\sMB/)).toBeVisible()
  // The three ways in are words alone: the only pictures on the page are the product's own.
  const songs = main.getByRole('region', { name: 'A file, a link or a recording.' })
  await expect(
    within(songs)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['File', 'Link', 'Recording'])
  await expect(songs.querySelector('svg')).toBeNull()
  // What works best and what does not are a pair: two lists of one kind, starting on one line.
  const best = main.getByRole('heading', { level: 3, name: 'Works best with' })
  const trouble = main.getByRole('heading', { level: 3, name: 'Has trouble with' })
  await expect(trouble).toBeVisible()
  if (window.innerWidth >= 1024) {
    await expect(Math.round(best.getBoundingClientRect().top)).toBe(
      Math.round(trouble.getBoundingClientRect().top),
    )
  }
  await expect(
    (main.getByRole('region', { name: 'Where it struggles.' }) as HTMLElement).querySelectorAll(
      'li svg',
    ),
  ).toHaveLength(0)
  await expect(main.getByRole('link', { name: 'See the benchmarks' })).toHaveAttribute(
    'href',
    '/benchmarks',
  )
  await expect(main.getByRole('link', { name: 'Read the help' })).toHaveAttribute('href', '/help')
  await expect(
    within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
      name: 'Instruments',
    }),
  ).toHaveAttribute('aria-current', 'page')
  await noSidewaysScroll(canvasElement)
}

/**
 * As a guest: one action, at the top and again at the close. The chosen part's view loops on the
 * page's one clock, as claude.com's product pictures do, and its foot holds the pause.
 */
const playInstruments: Play = async (context) => {
  await expectInstruments(context)
  const { canvasElement } = context
  const actions = await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(actions).toHaveLength(2)
  const main = within(canvasElement.querySelector('main') as HTMLElement)
  // The view's pause holds the clock (WCAG 2.2.2), and plays it again.
  await userEvent.click(await main.findByRole('button', { name: 'Pause the preview' }))
  await expect(main.queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await userEvent.click(main.getByRole('button', { name: 'Play the preview' }))
  await expect(main.getByRole('button', { name: 'Pause the preview' })).toBeVisible()
  // A loop has nothing to replay.
  await expect(main.queryByRole('button', { name: 'Replay' })).toBeNull()
  // The tabs' marker and the plate move by transform and opacity alone.
  const marker = canvasElement.querySelector('[data-slot=stage-tabs] > span') as HTMLElement
  for (const property of getComputedStyle(marker).transitionProperty.split(', ')) {
    await expect(['transform', 'translate', 'scale', 'rotate', 'opacity']).toContain(property)
  }
}

/** Signed in, a page's one filled control goes to the library. */
const playSignedIn: Play = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  await arrive(canvasElement)
  await expectOneAction(canvasElement, 'Open your library', '/library')
}

const playInstrumentsSignedIn: Play = async (context) => {
  await expectInstruments(context)
  await playSignedIn(context)
  await expect(
    within(context.canvasElement).queryByText('Free to try, no account needed'),
  ).toBeNull()
}

/** With motion reduced, the clock never starts: the view holds bar 8, where its doubts are. */
const playInstrumentsStill: Play = async (context) => {
  await expectInstruments(context)
  const main = within(context.canvasElement.querySelector('main') as HTMLElement)
  await expect(main.getByRole('button', { name: 'Play the preview' })).toBeVisible()
  await expect(main.queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await expect(context.canvasElement.querySelector('[data-reveal]')).toBeNull()
}

/** An address that names a part opens on it, and a tab writes its part back to the address. */
const playInstrumentsNamed: Play = async ({ canvasElement }) => {
  const main = within(await within(canvasElement).findByRole('main'))
  const tabs = within(main.getByRole('tablist', { name: 'The five parts' }))
  await waitFor(() =>
    expect(tabs.getByRole('tab', { name: 'Bass' })).toHaveAttribute('aria-selected', 'true'),
  )
  await expect(canvasElement.querySelector('main [data-slot=stage]')).toHaveAttribute(
    'data-plate',
    'violet',
  )
  await risen(panelOf(canvasElement, 'bass'))
  await expect(main.getByRole('heading', { level: 2, name: 'Bass' })).toBeVisible()
  // The arrow keys move along the tabs and choose as they go.
  tabs.getByRole('tab', { name: 'Bass' }).focus()
  await userEvent.keyboard('{ArrowRight}')
  await waitFor(() =>
    expect(tabs.getByRole('tab', { name: 'Piano' })).toHaveAttribute('aria-selected', 'true'),
  )
  await risen(panelOf(canvasElement, 'piano'))
  await expect(main.getByRole('heading', { level: 2, name: 'Piano' })).toBeVisible()
}

export const InstrumentsPage: Story = {
  render: instruments(),
  globals: DESKTOP,
  play: playInstruments,
}
export const InstrumentsDaylight: Story = {
  render: instruments(),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playInstruments,
}
export const InstrumentsTablet: Story = {
  render: instruments(),
  globals: TABLET,
  play: playInstruments,
}
export const InstrumentsTabletDaylight: Story = {
  render: instruments(),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playInstruments,
}
export const InstrumentsPhone: Story = {
  render: instruments(),
  globals: PHONE,
  play: playInstruments,
}
export const InstrumentsPhoneDaylight: Story = {
  render: instruments(),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playInstruments,
}
export const InstrumentsSignedIn: Story = {
  render: instruments(true),
  globals: DESKTOP,
  play: playInstrumentsSignedIn,
}
export const InstrumentsSignedInDaylight: Story = {
  render: instruments(true),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playInstrumentsSignedIn,
}
export const InstrumentsSignedInTablet: Story = {
  render: instruments(true),
  globals: TABLET,
  play: playInstrumentsSignedIn,
}
export const InstrumentsSignedInTabletDaylight: Story = {
  render: instruments(true),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playInstrumentsSignedIn,
}
export const InstrumentsSignedInPhone: Story = {
  render: instruments(true),
  globals: PHONE,
  play: playInstrumentsSignedIn,
}
export const InstrumentsSignedInPhoneDaylight: Story = {
  render: instruments(true),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playInstrumentsSignedIn,
}
export const InstrumentsStill: Story = {
  render: instruments(),
  globals: { ...DESKTOP, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsStillDaylight: Story = {
  render: instruments(),
  globals: { ...DESKTOP, ...DAYLIGHT, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsStillTablet: Story = {
  render: instruments(),
  globals: { ...TABLET, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsStillTabletDaylight: Story = {
  render: instruments(),
  globals: { ...TABLET, ...DAYLIGHT, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsStillPhone: Story = {
  render: instruments(),
  globals: { ...PHONE, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsStillPhoneDaylight: Story = {
  render: instruments(),
  globals: { ...PHONE, ...DAYLIGHT, ...STILL },
  play: playInstrumentsStill,
}
export const InstrumentsNamedPart: Story = {
  render: instruments(false, '/instruments#bass'),
  globals: DESKTOP,
  play: playInstrumentsNamed,
}
export const InstrumentsNamedPartPhoneDaylight: Story = {
  render: instruments(false, '/instruments#bass'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playInstrumentsNamed,
}

/** A probe that finds a browser without WebAssembly SIMD, as the practice screen would. */
const WITHOUT_SIMD = () => ({ ...probeCapabilities(), wasmSimd: false })

const help =
  (contact: string | null = ADDRESS, { signedIn = false, probe = probeCapabilities } = {}) =>
  () => (
    <AppStory path="/help">
      <MarketingShell signedIn={signedIn} contact={contact}>
        <Help signedIn={signedIn} contact={contact} probe={probe} />
      </MarketingShell>
    </AppStory>
  )

const TOPICS = ['Devices and browsers', 'Analysis', 'Practising', 'Your songs and data']
const TOPIC_IDS = ['devices', 'analysis', 'practice', 'songs']

/**
 * From 1024 px a rail beside the questions names the four topics, unnumbered (they have no
 * order), and marks the one being read. Under that the topics stand alone.
 */
const expectTopicRail = async (canvasElement: HTMLElement) => {
  const main = within(within(canvasElement).getByRole('main'))
  const rail = main.queryByRole('navigation', { name: 'Topics' })
  if (canvasElement.ownerDocument.documentElement.clientWidth < 1024) {
    await expect(rail).toBeNull()
    return
  }
  const links = within(rail as HTMLElement).getAllByRole('link')
  await expect(links.map((link) => link.textContent)).toEqual(TOPICS)
  await expect(links.map((link) => link.getAttribute('href'))).toEqual(
    TOPIC_IDS.map((id) => `#${id}`),
  )
  // A topic opened by its link lands level with the rail and is the one the rail marks (not
  // the one whose tail is still above it).
  const third = canvasElement.ownerDocument.getElementById('practice') as HTMLElement
  third.scrollIntoView({ block: 'start', behavior: 'instant' })
  await waitFor(() => expect(links[2]).toHaveAttribute('aria-current', 'location'))
  await expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1)
  await expect(Math.round(third.getBoundingClientRect().top)).toBe(
    Math.round((rail as HTMLElement).getBoundingClientRect().top),
  )
}

const playHelp: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const title = await canvas.findByRole('heading', { level: 1, name: 'Help.' })
  await expect(title).toBeVisible()
  const main = within(canvas.getByRole('main'))
  await expect(main.getByText('How Splitune behaves, before you sign up.')).toBeVisible()
  // The browser check answers for this browser, with the app's own probe, in words and a glyph.
  // Its card rises in as the page arrives.
  const said = await main.findByText('This browser has what the practice screen needs.')
  await waitFor(() => expect(said).toBeVisible())
  await expect(main.getByText(/^Splitune needs AudioWorklet/)).toBeVisible()
  await expect(main.getByText('Safari, on Mac, iPhone and iPad')).toBeVisible()
  await expect(main.getByText('16.4 or later')).toBeVisible()
  await arrive(canvasElement)
  // The check under the title, the questions on the other grey and the black close, each under
  // its own heading: no section bar, no notes at the foot.
  await expect(
    [...canvasElement.querySelectorAll('main [data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'ink'])
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual(['Will it run here?', 'Common questions.', 'The quickest answer is to try it.'])
  await expect(canvas.queryByRole('complementary', { name: 'Notes' })).toBeNull()
  await expect(
    main.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(TOPICS)
  // The check is a card of the other grey with no edge, on the title's leading edge, as the
  // questions' heading is.
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left)
  const check = main.getByRole('region', { name: 'Will it run here?' })
  await expect(getComputedStyle(check).borderTopWidth).toBe('0px')
  await expect(getComputedStyle(check).backgroundColor).not.toBe(
    getComputedStyle(canvasElement.querySelector('.site') as HTMLElement).backgroundColor,
  )
  await expect(left(check)).toBe(left(title))
  await expect(left(main.getByRole('heading', { level: 2, name: 'Common questions.' }))).toBe(
    left(title),
  )
  await expectTopicRail(canvasElement)
  // A question is a native disclosure (so it opens from the keyboard): closed until asked for.
  const question = main.getByText('Can I export or print the tab?')
  const answer = main.getByText(/^Not yet\. There is no PDF/)
  await expect(question.closest('summary')).not.toBeNull()
  await expect(answer).not.toBeVisible()
  // An answer settles in under its question as it opens.
  await userEvent.click(question)
  await waitFor(() => expect(answer).toBeVisible())
  // Offline is answered as it is built: the audio of a visitor's own songs needs a connection,
  // and what waits for the connection is said in the same answer.
  await userEvent.click(main.getByText('Does it work offline?'))
  await waitFor(() => expect(main.getByText(/^Partly\./)).toBeVisible())
  await expect(
    main.getByText(/^An upload you start offline begins when you're back\./),
  ).toBeVisible()
  // Which pedals work, and what each does, is one answer.
  await userEvent.click(main.getByText('Which pedals work hands-free?'))
  await waitFor(() => expect(main.getByText(/MIDI pedals aren't supported\.$/)).toBeVisible())
  await expect(main.getByText(/^Right means go/)).toBeVisible()
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  await noSidewaysScroll(canvasElement)
}

/** With an address: the close says who to write to under its one action, and the footer links to it. */
const playHelpContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  const close = within(canvas.getByRole('region', { name: 'The quickest answer is to try it.' }))
  await expect(
    close.getByText('Still stuck? Splitune is run by one person. Write to them directly.'),
  ).toBeVisible()
  await expect(close.getByRole('link', { name: `Email ${ADDRESS}` })).toHaveAttribute(
    'href',
    `mailto:${ADDRESS}`,
  )
  const footer = within(canvas.getByRole('navigation', { name: 'Footer' }))
  await expect(footer.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    `mailto:${ADDRESS}`,
  )
  await expect(footer.getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
}

/** Without an address nothing offers one: no line in the close, no footer link. */
const playHelpNoContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  await expect(canvas.queryByRole('link', { name: /Contact|Email/ })).toBeNull()
  await expect(canvas.queryByText(/Still stuck\?/)).toBeNull()
}

export const HelpPage: Story = { render: help(), globals: DESKTOP, play: playHelpContact }
export const HelpDaylight: Story = {
  render: help(),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playHelpContact,
}
export const HelpTablet: Story = { render: help(), globals: TABLET, play: playHelpContact }
export const HelpTabletDaylight: Story = {
  render: help(),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playHelpContact,
}
export const HelpPhone: Story = { render: help(), globals: PHONE, play: playHelpContact }
export const HelpPhoneDaylight: Story = {
  render: help(null),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playHelpNoContact,
}
export const HelpWithoutContact: Story = {
  render: help(null),
  globals: DESKTOP,
  play: playHelpNoContact,
}
/** Signed in, the close's sentence is about the library its action opens, not the example. */
const playHelpSignedIn: Play = async (context) => {
  await playSignedIn(context)
  const close = within(
    within(context.canvasElement).getByRole('region', {
      name: 'The quickest answer is to try it.',
    }),
  )
  await expect(close.getByText('Open a song in your library and see for yourself.')).toBeVisible()
  await expect(close.queryByText(/example song/)).toBeNull()
}

export const HelpSignedIn: Story = {
  render: help(ADDRESS, { signedIn: true }),
  globals: DESKTOP,
  play: playHelpSignedIn,
}
export const HelpSignedInDaylight: Story = {
  render: help(ADDRESS, { signedIn: true }),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playHelpSignedIn,
}

/** A browser that lacks a requirement is told which, in words and a glyph, not by colour. */
const playHelpMissing: Play = async ({ canvasElement }) => {
  const main = within(await within(canvasElement).findByRole('main'))
  const said = await main.findByText(
    /^This browser can't run the practice screen\. It's missing WebAssembly SIMD/,
  )
  await waitFor(() => expect(said).toBeVisible())
  await expect(said.closest('[aria-live="polite"]')).not.toBeNull()
  await expect(main.queryByText('This browser has what the practice screen needs.')).toBeNull()
  // What is missing is said once, with the way on in place of what the screen needs.
  await expect(
    main.getByText('Update it, or open Splitune in one of the browsers listed here.'),
  ).toBeVisible()
  await expect(main.queryByText(/^Splitune needs AudioWorklet/)).toBeNull()
  await noSidewaysScroll(canvasElement)
}
export const HelpBrowserMissing: Story = {
  render: help(ADDRESS, { probe: WITHOUT_SIMD }),
  globals: DESKTOP,
  play: playHelpMissing,
}
export const HelpBrowserMissingPhoneDaylight: Story = {
  render: help(ADDRESS, { probe: WITHOUT_SIMD }),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playHelpMissing,
}
