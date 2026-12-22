import type { Meta, StoryObj } from '@storybook/react-vite'
import type * as React from 'react'
import { expect, userEvent, within } from 'storybook/test'
import { DemoClockProvider } from './demo-clock'
import { BringFigure, PractiseFigure, SplitFigure, Tape, WriteFigure } from './how/figures'
import { barStart } from './riff'
import {
  DAYLIGHT,
  expectReadableTab,
  expectSeamless,
  loopAt,
  loopsIn,
  noSidewaysScroll,
  PHONE,
  STILL,
  VIEWPORTS,
  wordsIn,
} from './story-checks'

// The public pages' pictures of the app (27 §3.2): How it works' figures, each held on the page's
// clock and posed second by second (the page's own stories let the loops run). A figure that draws
// something else on a phone has a story there; Home's stories cover its live player.
const meta = {
  title: 'Screens/Marketing/Pictures',
  parameters: { viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const IN_BAR_7 = barStart(7) + 0.7

const held = (Figure: () => React.ReactNode) => () => (
  <DemoClockProvider at={IN_BAR_7} autoplay={false} initialSpeed={70}>
    <Figure />
  </DemoClockProvider>
)

/** What the figure says at each second of its loop, and what it no longer (or not yet) says. */
const playLoop =
  (
    moments: readonly { at: number; shows: readonly string[]; not?: readonly string[] }[],
    { travels = false } = {},
  ): Play =>
  async ({ canvasElement }) => {
    const [loop] = loopsIn(canvasElement)
    if (!loop) throw new Error('no loop in the figure')
    await expect(loop).toHaveAttribute('data-running', 'false')
    // One picture with a text alternative, and nothing to operate.
    await expect(within(loop).getAllByRole('img')).toHaveLength(1)
    await expect(within(loop).queryAllByRole('button')).toHaveLength(0)
    await expectSeamless(loop, { travels })
    for (const { at, shows, not = [] } of moments) {
      loopAt(loop, at)
      for (const words of shows) await expect(wordsIn(loop, words), `${words} at ${at}`).toBe(true)
      for (const words of not) await expect(wordsIn(loop, words), `${words} at ${at}`).toBe(false)
    }
    loopAt(loop, 0)
    await noSidewaysScroll(canvasElement)
  }

const playTape: Play = async (context) => {
  await playLoop([{ at: 0, shows: ['The song', 'Your part, written out'] }], { travels: true })(
    context,
  )
  // The tape ends exactly where it began: the same notes stand at the same places.
  const [loop] = loopsIn(context.canvasElement)
  if (!loop) throw new Error('no tape')
  const notes = () => {
    // (Only the notes in the tape's window: the strip behind it is longer.)
    const tape = loop.querySelector('.font-reading')?.closest('.overflow-hidden')
    const { left, right } = (tape ?? loop).getBoundingClientRect()
    return [...loop.querySelectorAll('.font-reading')]
      .map((digit) => ({ x: digit.getBoundingClientRect().x, fret: digit.textContent }))
      .filter(({ x }) => x >= left && x <= right)
      .map(({ x, fret }) => `${fret} at ${Math.round(x)}`)
  }
  const first = notes()
  await expect(first.length).toBeGreaterThan(4)
  loopAt(loop, 19.9999)
  await expect(notes()).toEqual(first)
  loopAt(loop, 10)
  await expect(notes()).not.toEqual(first)
  loopAt(loop, 0)
  await expectReadableTab(loop)
}
export const SongTape: Story = { render: held(Tape), globals: STILL, play: playTape }

// The three ways in are always named; the story opens on the empty drop zone, and the song's
// title comes back once the file has opened out.
const playBring = playLoop([
  {
    at: 0,
    shows: ['File', 'Link', 'Recording', 'Riff in A minor', '3:12'],
    not: ['Drop a song here'],
  },
  { at: 2, shows: ['File', 'Link', 'Recording', 'Drop a song here'], not: ['Riff in A minor'] },
  { at: 4.6, shows: ['Riff in A minor', '3:12'], not: ['Drop a song here'] },
])
export const Bring: Story = { render: held(BringFigure), globals: STILL, play: playBring }
export const BringPhone: Story = {
  render: held(BringFigure),
  globals: { ...PHONE, ...STILL },
  play: playBring,
}

// Every track is named in words beside its hue, and yours is also named as yours.
const TRACKS = ['Vocals', 'Guitar', 'Your part', 'Bass', 'Piano', 'Drums']
// The story: the whole song, its five tracks, the band without yours, then yours alone.
const SAID = ['Your guitar, alone', 'The band, without your guitar']
const playSplit = playLoop([
  { at: 0, shows: [...TRACKS, 'Your guitar, alone'], not: ['The band, without your guitar'] },
  { at: 1.6, shows: ['The song'], not: [...TRACKS, ...SAID] },
  { at: 3.2, shows: TRACKS, not: ['The song', ...SAID] },
  { at: 4.4, shows: [...TRACKS, 'The band, without your guitar'], not: ['Your guitar, alone'] },
  { at: 5.6, shows: [...TRACKS, 'Your guitar, alone'], not: ['The band, without your guitar'] },
])
export const Split: Story = { render: held(SplitFigure), globals: STILL, play: playSplit }
export const SplitPhone: Story = {
  render: held(SplitFigure),
  globals: { ...PHONE, ...DAYLIGHT, ...STILL },
  play: playSplit,
}

// A doubt is a shape and a question mark, never a colour alone, and is marked last.
const playWrite: Play = async (context) => {
  await playLoop([
    { at: 0, shows: ['The tab you play', '?'], not: ['The guitar you hear'] },
    { at: 3, shows: ['The guitar you hear'], not: ['The tab you play', '?'] },
    { at: 5, shows: ['The tab you play', '?'] },
  ])(context)
  await expectReadableTab(context.canvasElement)
}
export const Write: Story = { render: held(WriteFigure), globals: STILL, play: playWrite }
export const WritePhone: Story = {
  render: held(WriteFigure),
  globals: { ...PHONE, ...STILL },
  play: playWrite,
}

const playPractise: Play = async ({ canvasElement }) => {
  const region = within(
    within(canvasElement).getByRole('region', { name: 'The example song, playing' }),
  )
  await expectReadableTab(region.getByRole('img', { name: /^Bars 5 to 8 of the tab, looped/ }))
  // The transport is the app's own: held, it offers Play, and no key is printed on it.
  await expect(region.getByRole('button', { name: 'Play the preview' })).toBeVisible()
  await expect(region.getByText('Bar 7')).toBeVisible()
  await expect(canvasElement.querySelector('[data-slot=kbd]')).toBeNull()
  await userEvent.click(region.getByRole('button', { name: /^Slower by 5/ }))
  await expect(region.getByRole('img', { name: /^Speed: 65/ })).toBeVisible()
}
export const Practise: Story = {
  render: held(PractiseFigure),
  globals: STILL,
  play: playPractise,
}
export const PractisePhone: Story = {
  render: held(PractiseFigure),
  globals: { ...PHONE, ...STILL },
  play: playPractise,
}
