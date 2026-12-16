import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { probeCapabilities } from '@/lib/capabilities'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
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
  const wide = canvasElement.ownerDocument.documentElement.clientWidth >= 1024
  if (wide) {
    // The comparison is one table: the five parts across, each with where it stands in words.
    const table = within(main.getByRole('table'))
    const heads = table.getAllByRole('columnheader').slice(1)
    await expect(heads.map((head) => head.querySelector('span span')?.textContent)).toEqual(PARTS)
    await expect(within(heads[0] as HTMLElement).getByText('Ready')).toBeVisible()
    await expect(within(heads[2] as HTMLElement).getByText('Ready')).toBeVisible()
    await expect(within(heads[3] as HTMLElement).getByText('Ready')).toBeVisible()
    // No cell is empty: what a part lacks is a dash that reads "Not available".
    for (const cell of table.getAllByRole('cell')) {
      await expect(cell.textContent?.trim()).not.toBe('')
    }
    const tab = table.getByRole('row', { name: /^Standard notation/ })
    await expect(within(tab).getAllByText('Not available')).toHaveLength(3)
    await expect(main.queryByRole('heading', { level: 3, name: 'Guitar' })).toBeNull()
  } else {
    // Below the table's width each part is a sheet of the same rows.
    await expect(main.queryByRole('table')).toBeNull()
    for (const sheet of [
      'Guitar Ready',
      'Bass Ready',
      'Piano Ready',
      'Drums Ready',
      'Vocals Chords first',
    ]) {
      await expect(main.getByRole('heading', { level: 3, name: sheet })).toBeVisible()
    }
  }
  // What qualifies a value is a numbered note at the foot of the page, and the mark goes to it.
  const notes = within(canvas.getByRole('complementary', { name: 'Notes' }))
  await expect(notes.getAllByRole('listitem')).toHaveLength(3)
  const marks = main
    .getAllByRole('link', { name: 'Note 1' })
    .filter((mark) => mark.checkVisibility())
  await expect(marks.length).toBeGreaterThan(0)
  await expect(marks[0]).toHaveAttribute('href', '#note-1')
  await expect(canvasElement.ownerDocument.getElementById('note-1')).toHaveTextContent(
    /^Drum transcription is behind a switch/,
  )
  // The limits are the importer's own: 20 minutes and 500 MB.
  await expect(main.getByText('Up to 20 minutes')).toBeVisible()
  await expect(main.getByText(/up to 500\sMB/)).toBeVisible()
  await expect(main.getByRole('heading', { level: 3, name: 'Has trouble with' })).toBeVisible()
  const sections = within(canvas.getByRole('navigation', { name: 'Sections' })).getAllByRole('link')
  await expect(sections.map((link) => link.getAttribute('href'))).toEqual([
    '#parts',
    '#piano-drums',
    '#songs',
    '#limits',
  ])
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

const TOPICS = [
  'Devices and browsers',
  'Analysis',
  'Offline',
  'Pedals and keys',
  'Export and print',
  'Account and songs',
]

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
  for (const topic of TOPICS) {
    await expect(main.getByRole('heading', { level: 2, name: topic })).toBeVisible()
  }
  // A question is a native disclosure (so it opens from the keyboard): closed until asked for.
  const question = main.getByText('Can I export or print the tab?')
  const answer = main.getByText(/^Not yet\. There is no PDF/)
  await expect(question.closest('summary')).not.toBeNull()
  await expect(answer).not.toBeVisible()
  await userEvent.click(question)
  await expect(answer).toBeVisible()
  // Offline is answered as it is built: the audio of a visitor's own songs needs a connection.
  await userEvent.click(main.getByText('Does it work offline?'))
  await expect(main.getByText(/^Partly\./)).toBeVisible()
  await userEvent.click(main.getByText('Which pedals work hands-free?'))
  await expect(main.getByText(/MIDI pedals aren't supported\.$/)).toBeVisible()
  // The measured time carries its note, which says how it was measured.
  await userEvent.click(main.getByText('How long does an analysis take?'))
  await expect(main.getByRole('link', { name: 'Note 1' })).toHaveAttribute('href', '#note-1')
  await expect(canvasElement.ownerDocument.getElementById('note-1')).toHaveTextContent(
    /^Measured on 29 November 2026/,
  )
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  await noSidewaysScroll(canvasElement)
}

/** With an address: Help closes on it, the topic row names it and the footer links to it. */
const playHelpContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  const main = within(canvas.getByRole('main'))
  await expect(main.getByRole('heading', { level: 2, name: 'Still stuck?' })).toBeVisible()
  await expect(main.getByRole('link', { name: `Email ${ADDRESS}` })).toHaveAttribute(
    'href',
    `mailto:${ADDRESS}`,
  )
  const topics = within(canvas.getByRole('navigation', { name: 'Help topics' }))
  await expect(topics.getAllByRole('link')).toHaveLength(TOPICS.length + 1)
  await expect(topics.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '#contact')
  const footer = within(canvas.getByRole('navigation', { name: 'Footer' }))
  await expect(footer.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    `mailto:${ADDRESS}`,
  )
  await expect(footer.getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
}

/** Without an address nothing offers one: no section, no topic, no footer link. */
const playHelpNoContact: Play = async (context) => {
  await playHelp(context)
  const canvas = within(context.canvasElement)
  await expect(canvas.queryByRole('link', { name: /Contact|Email/ })).toBeNull()
  await expect(canvas.queryByRole('heading', { name: 'Still stuck?' })).toBeNull()
  await expect(
    canvas.getByRole('heading', { level: 2, name: 'The quickest answer is to try it.' }),
  ).toBeVisible()
}

/** Reading a topic marks it in the row held under the bar. */
const playHelpTopic: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const row = within(await canvas.findByRole('navigation', { name: 'Help topics' }))
  canvasElement.ownerDocument.getElementById('pedals')?.scrollIntoView({ block: 'start' })
  await waitFor(() =>
    expect(row.getByRole('link', { name: 'Pedals and keys' })).toHaveAttribute(
      'aria-current',
      'location',
    ),
  )
  await expect(row.getByRole('link', { name: 'Offline' })).not.toHaveAttribute('aria-current')
  await waitFor(() => {
    const mark = row.getByRole('link', { name: 'Pedals and keys' }).getBoundingClientRect()
    expect(mark.left).toBeGreaterThanOrEqual(0)
    expect(mark.right).toBeLessThanOrEqual(window.innerWidth)
  })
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
export const HelpCurrentTopic: Story = { render: help(), globals: DESKTOP, play: playHelpTopic }
export const HelpCurrentTopicPhone: Story = {
  render: help(),
  globals: PHONE,
  play: playHelpTopic,
}
export const HelpCurrentTopicDaylight: Story = {
  render: help(),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playHelpTopic,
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
