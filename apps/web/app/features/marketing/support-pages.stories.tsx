import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'
import { probeCapabilities } from '@/lib/capabilities'
import { instrumentLabel } from '@/lib/instruments'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { PARTS as BENCH_PARTS, range } from './benchmarks-data'
import { Help } from './help'
import { Instruments } from './instruments'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Instruments and songs, and Help (27 §3.2), in the marketing shell, in Dark and Light, at 1440,
// 768 and 375; Help with an address to write to and without one.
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
  (signedIn = false) =>
  () => (
    <AppStory path="/instruments">
      <MarketingShell signedIn={signedIn} contact={null}>
        <Instruments signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )

const PARTS = ['Guitar', 'Bass', 'Piano', 'Drums', 'Vocals']

const playInstruments: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: /^Your instrument\. Your song\./ }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  await arrive(canvasElement)
  // Three answers, each a heading on the content edge: no section bar, no notes at the foot.
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.firstChild?.textContent),
  ).toEqual([
    'What each part gets.',
    'A file, a link or a recording.',
    'Where it struggles.',
    'Hear it before you bring your own.',
  ])
  await expect(canvas.queryByRole('navigation', { name: 'Sections' })).toBeNull()
  await expect(canvas.queryByRole('complementary', { name: 'Notes' })).toBeNull()
  // One cell per part: its name, its held-out note score, how it is written, and its example.
  await expect(
    main
      .getAllByRole('heading', { level: 3 })
      .slice(0, 5)
      .map((heading) => heading.textContent),
  ).toEqual(PARTS)
  for (const part of BENCH_PARTS) {
    const { low, high } = range(part)
    const cell = within(
      main
        .getByRole('heading', { level: 3, name: instrumentLabel(part) })
        .closest('li') as HTMLElement,
    )
    await expect(cell.getByText(low === high ? `${low}` : `${low}–${high}`)).toBeVisible()
    await expect(
      cell.getByRole('link', { name: `Open its example: ${instrumentLabel(part)}` }),
    ).toHaveAttribute('href', `/start?instrument=${part}`)
  }
  await expect(main.getByRole('link', { name: 'See the benchmarks' })).toHaveAttribute(
    'href',
    '/benchmarks',
  )
  // The limits are the importer's own: 20 minutes and 500 MB.
  await expect(main.getByText('Up to 20 minutes a song.')).toBeVisible()
  await expect(main.getByText(/up to 500\sMB/)).toBeVisible()
  await expect(main.getByRole('heading', { level: 3, name: 'Has trouble with' })).toBeVisible()
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(main.getByRole('link', { name: 'Read the help' })).toHaveAttribute('href', '/help')
  await expect(
    within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
      name: 'Instruments',
    }),
  ).toHaveAttribute('aria-current', 'page')
  await noSidewaysScroll(canvasElement)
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

/** A probe that finds a browser without WebAssembly SIMD, as the practice screen would. */
const WITHOUT_SIMD = () => ({ ...probeCapabilities(), wasmSimd: false })

/** Signed in, a page's one filled control goes to the library. */
const playSignedIn: Play = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  await arrive(canvasElement)
  await expectOneAction(canvasElement, 'Open your library', '/library')
}
export const InstrumentsSignedIn: Story = {
  render: instruments(true),
  globals: DESKTOP,
  play: playSignedIn,
}
export const InstrumentsSignedInDaylight: Story = {
  render: instruments(true),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playSignedIn,
}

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

const playHelp: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: /^Help\. How Splitune behaves/ }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  // The browser check answers for this browser, with the app's own probe, in words and a glyph.
  await expect(
    await main.findByText('This browser has what the practice screen needs.'),
  ).toBeVisible()
  await expect(main.getByText('Safari, on Mac, iPhone and iPad')).toBeVisible()
  await expect(main.getByText('16.4 or later')).toBeVisible()
  await arrive(canvasElement)
  // Two answers and the close, each a heading: no section bar, no notes at the foot.
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.firstChild?.textContent),
  ).toEqual([
    'Will it run here?',
    'Common questions.',
    canvasElement.querySelector('#contact') ? 'Still stuck?' : 'The quickest answer is to try it.',
  ])
  await expect(canvas.queryByRole('navigation', { name: 'Help topics' })).toBeNull()
  await expect(canvas.queryByRole('complementary', { name: 'Notes' })).toBeNull()
  await expect(
    main.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(TOPICS)
  // A question is a native disclosure (so it opens from the keyboard): closed until asked for.
  const question = main.getByText('Can I export or print the tab?')
  const answer = main.getByText(/^Not yet\. There is no PDF/)
  await expect(question.closest('summary')).not.toBeNull()
  await expect(answer).not.toBeVisible()
  await userEvent.click(question)
  await expect(answer).toBeVisible()
  // Offline is answered as it is built: the audio of a visitor's own songs needs a connection,
  // and what waits for the connection is said in the same answer.
  await userEvent.click(main.getByText('Does it work offline?'))
  await expect(main.getByText(/^Partly\./)).toBeVisible()
  await expect(
    main.getByText(/^An upload you start offline begins when you're back\./),
  ).toBeVisible()
  // Which pedals work, and what each does, is one answer.
  await userEvent.click(main.getByText('Which pedals work hands-free?'))
  await expect(main.getByText(/MIDI pedals aren't supported\.$/)).toBeVisible()
  await expect(main.getByText(/^Right means go/)).toBeVisible()
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  await noSidewaysScroll(canvasElement)
}

/** With an address: Help closes on it and the footer links to it. */
const playHelpContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  const main = within(canvas.getByRole('main'))
  await expect(main.getByRole('heading', { level: 2, name: 'Still stuck?' })).toBeVisible()
  await expect(main.getByRole('link', { name: `Email ${ADDRESS}` })).toHaveAttribute(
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

/** Without an address nothing offers one: no section, no footer link. */
const playHelpNoContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  await expect(canvas.queryByRole('link', { name: /Contact|Email/ })).toBeNull()
  await expect(canvas.queryByRole('heading', { name: 'Still stuck?' })).toBeNull()
  await expect(
    canvas.getByRole('heading', { level: 2, name: 'The quickest answer is to try it.' }),
  ).toBeVisible()
}

export const HelpPage: Story = { render: help(), globals: DESKTOP, play: playHelpContact }
export const HelpDaylight: Story = {
  render: help(),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playHelpContact,
}
export const HelpTablet: Story = { render: help(), globals: TABLET, play: playHelpContact }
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
export const HelpSignedIn: Story = {
  render: help(ADDRESS, { signedIn: true }),
  globals: DESKTOP,
  play: playSignedIn,
}
export const HelpSignedInDaylight: Story = {
  render: help(ADDRESS, { signedIn: true }),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playSignedIn,
}

/** A browser that lacks a requirement is told which, in words and a glyph, not by colour. */
const playHelpMissing: Play = async ({ canvasElement }) => {
  const main = within(await within(canvasElement).findByRole('main'))
  const said = await main.findByText(
    /^This browser can't run the practice screen\. It's missing WebAssembly SIMD/,
  )
  await expect(said).toBeVisible()
  await expect(said.closest('[aria-live="polite"]')).not.toBeNull()
  await expect(main.queryByText('This browser has what the practice screen needs.')).toBeNull()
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
