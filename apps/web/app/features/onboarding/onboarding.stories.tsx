import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { orpc } from '@/lib/api'
import { meQuery } from '@/lib/session'
import { expectInkEdge, expectTargets } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { PracticePage } from '../practice/practice-page'
import { ALL, SONG_ID, seed, tone } from '../practice/practice-story-data'
import { ME } from '../story-fixtures'
import { type ExampleSong, examplesQuery } from './examples'
import { OnboardingGuide } from './guide'
import { OnboardingPage, type StartSearch } from './onboarding-page'
import { SaveSheet } from './save-sheet'
import { SavedPage } from './saved-page'

// Onboarding (27 §3.3): /start, the guide's coach card, the "Save your progress?" dialog
// and the page it lands on, each in Dark and Light, on a phone and a wide screen. Nothing
// reaches the network.
const meta = { title: 'Screens/Onboarding', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const noop = () => undefined
const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const TABLET = { viewport: { value: 'tablet', isRotated: false } }

/**
 * /start is one screen: the page doesn't scroll either way, and every answer, the song's picture
 * and the action are in view without scrolling the middle either.
 */
async function expectOneScreen(canvasElement: HTMLElement) {
  const root = canvasElement.ownerDocument.documentElement
  await waitFor(() => expect(canvasElement.querySelector('[data-slot=song-split]')).not.toBeNull())
  await expect(root.scrollHeight).toBeLessThanOrEqual(root.clientHeight)
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  const inView = [
    ...within(canvasElement).getAllByRole('radio'),
    ...within(canvasElement).getAllByRole('link', {
      name: /^(Upload a file|Paste a link|Record yourself)/,
    }),
    canvasElement.querySelector('[data-slot=song-split]') as HTMLElement,
    bar(canvasElement).getByRole('button', { name: 'Start practising' }),
  ]
  // Measured once the entrances (the action rises into place) have settled.
  for (const element of inView) {
    await waitFor(() => {
      const box = element.getBoundingClientRect()
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
    })
  }
}
const LIGHT = { appearance: 'light' } as const

/** The examples as GET /v1/examples gives them: the practice fixture as six ready songs. */
function withExamples(client: QueryClient) {
  seed(ALL)(client)
  const song = client.getQueryData(orpc.songs.get.queryKey({ input: { id: SONG_ID } }))
  if (!song) throw new Error('seed has no song')
  const example = (
    id: string,
    title: string,
    instrument: ExampleSong['instrument'],
    part: ExampleSong['part'],
    songId: string,
  ): ExampleSong => ({
    id,
    title,
    artist: 'Hollow Ground',
    instrument,
    part,
    duration_s: 20.5,
    loop: { start_bar: 2, end_bar: 5 },
    speed_pct: { just_started: 70, few_songs: 80, returning: 80 },
    song: { ...song, id: songId, title, artist: 'Hollow Ground', source_kind: 'example' },
  })
  client.setQueryData(examplesQuery.queryKey, {
    items: [
      example('ill-fate', 'Ill Fate', 'guitar', 'riff', SONG_ID),
      example('stitch-up', 'Stitch Up', 'guitar', 'rhythm', '00000000-0000-4000-8000-0000000000a2'),
      example(
        'stitch-up-bass',
        'Stitch Up',
        'bass',
        'bass_line',
        '00000000-0000-4000-8000-0000000000a3',
      ),
      example(
        'tonight-piano',
        'Tonight',
        'piano',
        'piano_part',
        '00000000-0000-4000-8000-0000000000a4',
      ),
      example(
        'alright-drums',
        'Alright',
        'drums',
        'drum_groove',
        '00000000-0000-4000-8000-0000000000a5',
      ),
      example(
        'schoolboy-vocals',
        'Schoolboy',
        'vocals',
        'vocal_melody',
        '00000000-0000-4000-8000-0000000000a6',
      ),
    ],
  })
}

function Start({ initial, signedIn }: { initial: StartSearch; signedIn: boolean }) {
  const [search, setSearch] = useState(initial)
  return <OnboardingPage search={search} signedIn={signedIn} go={setSearch} />
}

const start =
  ({ initial = {}, signedIn = false, examples = true } = {}) =>
  () => (
    <AppStory path="/start" {...(examples ? { seed: withExamples } : {})}>
      <Start initial={initial} signedIn={signedIn} />
    </AppStory>
  )

/** The filled ink controls in a view: buttons say their variant, links carry its class. */
const filled = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>('a:not([href="#main"]), button')].filter(
    (el) =>
      el.getAttribute('data-variant') === 'primary' || /(^|\s)bg-primary(\s|$)/.test(el.className),
  )

/** Visible once its entrance (a rise or a fade) has played. */
const expectVisible = (element: HTMLElement) => waitFor(() => expect(element).toBeVisible())

const bar = (root: HTMLElement) =>
  within(root.querySelector<HTMLElement>('[data-slot=start-bar]') as HTMLElement)

/** A visitor's first view: the defaults chosen, the suggestion picked, one primary action. */
export const Setup: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() =>
      expect(canvas.getByRole('heading', { level: 1, name: 'Your first song' })).toBeVisible(),
    )
    // Defaults: guitar, just started, and the beginner's guitar rhythm part.
    const guitar = canvas.getByRole('radio', { name: /^Guitar/ })
    await expect(guitar).toBeChecked()
    await expectInkEdge(guitar)
    await expect(canvas.getByRole('radio', { name: /^Just started/ })).toBeChecked()
    const stitchUp = canvas.getByRole('radio', { name: /^Stitch Up.*Suggested.*guitar rhythm/ })
    await expect(stitchUp).toBeChecked()
    await waitFor(() =>
      expect(bar(canvasElement).getByText('guitar rhythm · bars 3–6 at 70 %')).toBeVisible(),
    )
    // The song card says what practice opens on, in large numbers, under the song coming apart.
    const card = within(
      canvasElement.querySelector<HTMLElement>('[data-slot=song-card]') as HTMLElement,
    )
    await waitFor(() =>
      expect(card.getByRole('heading', { level: 3, name: 'Stitch Up' })).toBeVisible(),
    )
    await waitFor(() => expect(card.getByText('3–6')).toBeVisible())
    await waitFor(() => expect(card.getByText('70 %')).toBeVisible())
    await expect(canvasElement.querySelector('[data-slot=song-split]')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    // How long: one segmented control, the hint under it follows the answer.
    await waitFor(() => expect(canvas.getByText('A simpler part, slowed down')).toBeVisible())
    // Every part is a choice: none is held back as coming soon.
    const tiles = canvas
      .getAllByRole('radio')
      .filter((tile) => tile.getAttribute('data-slot') === 'instrument-tile')
    await expect(tiles.map((tile) => tile.textContent)).toEqual([
      'Guitar',
      'Bass',
      'Piano',
      'Drums',
      'Vocals',
      'Something else',
    ])
    for (const tile of tiles) await expect(tile).not.toHaveAttribute('aria-disabled', 'true')
    // One filled action on the page.
    const primaries = filled(canvasElement)
    await expect(primaries).toHaveLength(1)
    await expect(primaries[0]).toHaveTextContent('Start practising')
    await expectTargets(canvas.getAllByRole('radio'))
    // A visitor's own song goes through creating an account, then Add song on that tab.
    await expect(canvas.getByRole('link', { name: /^Upload a file/ })).toHaveAttribute(
      'href',
      '/auth/sign-up?next=%2Flibrary%3Fadd%3Dfile',
    )
    await expect(canvas.getByRole('link', { name: /^Paste a link/ })).toHaveAttribute(
      'href',
      '/auth/sign-up?next=%2Flibrary%3Fadd%3Dlink',
    )
    await expect(canvas.getByRole('link', { name: /^Record yourself/ })).toHaveAttribute(
      'href',
      '/auth/sign-up?next=%2Flibrary%3Fadd%3Drecord',
    )
    await expect(canvas.getByRole('link', { name: 'Exit' })).toHaveAttribute('href', '/')
    await expectOneScreen(canvasElement)
  },
}
export const SetupDaylight: Story = { ...Setup, globals: LIGHT }

/**
 * Reduced motion: no entrance and no gliding. The page, the song card's picture and the floating
 * action are all in their resting place at once.
 */
export const SetupReducedMotion: Story = {
  render: start(),
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1, name: 'Your first song' })).toBeVisible()
    await expect(bar(canvasElement).getByRole('button', { name: 'Start practising' })).toBeVisible()
    for (const lane of canvasElement.querySelectorAll<HTMLElement>('.song-split-lane')) {
      await expect(getComputedStyle(lane).animationDuration).toBe('0s')
    }
  },
}

/** The songs offered are the chosen instrument's own: each listed once, none for another part. */
const songRows = (canvasElement: HTMLElement) =>
  within(
    within(canvasElement).getByRole('radiogroup', { name: 'Pick one to start with.' }),
  ).getAllByRole('radio')

/** Changing an answer changes the suggestion, the songs offered and what the bar says. */
export const SetupAnswers: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(songRows(canvasElement).map((row) => row.textContent)).not.toContainEqual(
      expect.stringMatching(/bass line/),
    )
    await userEvent.click(canvas.getByRole('radio', { name: /^Bass/ }))
    await expect(
      await canvas.findByRole('radio', { name: /^Stitch Up.*Suggested.*bass line/ }),
    ).toBeChecked()
    await expect(songRows(canvasElement)).toHaveLength(1)
    await expect(canvas.getByRole('radio', { name: /^Guitar/ })).not.toBeChecked()
    await userEvent.click(canvas.getByRole('radio', { name: /^A few songs/ }))
    await waitFor(() =>
      expect(bar(canvasElement).getByText('bass line · bars 3–6 at 80 %')).toBeVisible(),
    )
    await waitFor(() =>
      expect(canvas.getByText('The part as played, a little slower')).toBeVisible(),
    )
    // Back on guitar, a song picked by hand stays picked, and the keyboard moves through the rows.
    await userEvent.click(canvas.getByRole('radio', { name: /^Guitar/ }))
    await expect(songRows(canvasElement)).toHaveLength(2)
    const stitchUp = canvas.getByRole('radio', { name: /^Stitch Up.*guitar rhythm/ })
    await userEvent.click(stitchUp)
    await expect(stitchUp).toBeChecked()
    await waitFor(() => expect(bar(canvasElement).getByText('Stitch Up')).toBeVisible())
    await userEvent.keyboard('{ArrowUp}')
    await expect(canvas.getByRole('radio', { name: /^Ill Fate.*Suggested/ })).toBeChecked()
  },
}

/** Piano, drums and vocals each have an example of their own part; "Something else" has none and
 * is offered the guitar ones. Each can start practising straight away. */
export const SetupOwnExamples: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const [name, own] of [
      [/^Piano/, /^Tonight.*Suggested.*piano part/],
      [/^Drums/, /^Alright.*Suggested.*drum groove/],
      [/^Vocals/, /^Schoolboy.*Suggested.*vocal melody/],
    ] as const) {
      const tile = canvas.getByRole('radio', { name })
      await userEvent.click(tile)
      await expect(tile).toBeChecked()
      await waitFor(() => expect(songRows(canvasElement)).toHaveLength(1))
      await expect(canvas.getByRole('radio', { name: own })).toBeChecked()
      await expect(
        bar(canvasElement).getByRole('button', { name: /Start practising/ }),
      ).toBeEnabled()
    }
    const other = canvas.getByRole('radio', { name: /^Something else/ })
    await userEvent.click(other)
    await expect(other).toBeChecked()
    await waitFor(() => expect(songRows(canvasElement)).toHaveLength(2))
    await expect(
      canvas.getByRole('radio', { name: /^Stitch Up.*Suggested.*guitar rhythm/ }),
    ).toBeChecked()
  },
}

/** On a phone it is still one screen: the questions, the song and the action, nothing to scroll. */
export const SetupPhone: Story = {
  render: start(),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await expectOneScreen(canvasElement)
    // What it will do wraps beside the action rather than being cut off.
    const plan = bar(canvasElement).getByText('guitar rhythm · bars 3–6 at 70 %')
    await expect(plan.scrollWidth).toBeLessThanOrEqual(plan.clientWidth)
    await expect(getComputedStyle(plan).textOverflow).not.toBe('ellipsis')
  },
}
export const SetupPhoneDaylight: Story = { ...SetupPhone, globals: { ...PHONE, ...LIGHT } }
export const SetupTablet: Story = {
  render: start(),
  globals: TABLET,
  play: async ({ canvasElement }) => expectOneScreen(canvasElement),
}

/** Signed in: Exit is the way back to the library, and a song of one's own opens Add song. */
export const SetupSignedIn: Story = {
  render: start({ signedIn: true, initial: { instrument: 'guitar', level: 'returning' } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('link', { name: 'Back to library' })).toHaveAttribute(
      'href',
      '/library',
    )
    await expect(canvas.getByRole('link', { name: /^Paste a link/ })).toHaveAttribute(
      'href',
      '/library?add=link',
    )
    await expect(canvas.getByRole('radio', { name: /^Ill Fate.*Suggested/ })).toBeChecked()
    // Claiming the example fails here (no API): say so beside the songs, keep the choice.
    await userEvent.click(bar(canvasElement).getByRole('button', { name: 'Start practising' }))
    await expectVisible(
      await canvas.findByText('Something went wrong on this screen.', undefined, {
        timeout: 10_000,
      }),
    )
  },
}

/** GET /v1/examples failed (offline, API away): say what it means, retry, or bring your own. */
export const ExamplesFailed: Story = {
  render: start({ examples: false }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The failed request settles after the query's retries; the 1 s default flakes in WebKit.
    await expectVisible(
      await canvas.findByText("We couldn't load the example songs.", undefined, {
        timeout: 10_000,
      }),
    )
    await waitFor(() => expect(canvas.getByText(/bring a song of your own/)).toBeVisible())
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible())
    await waitFor(() => expect(canvas.getByRole('link', { name: /^Upload a file/ })).toBeVisible())
    // No song, so no start bar to press.
    await expect(canvasElement.querySelector('[data-slot=start-bar]')).toBeNull()
  },
}
export const ExamplesFailedDaylight: Story = { ...ExamplesFailed, globals: LIGHT }

const guide = () => (
  <AppStory path={`/songs/${SONG_ID}/practice`} seed={withExamples}>
    <PracticePage
      songId={SONG_ID}
      search={{ loop: '3-6', speed: 70, mix: 'your-part', level: 'simplified' }}
      guest
      fetchAudio={tone}
    >
      <OnboardingGuide />
    </PracticePage>
  </AppStory>
)

const guideLine = () =>
  document.querySelector<HTMLElement>('[data-slot=onboarding-guide]') as HTMLElement

/**
 * The guide over the example's practice screen: one line above the song map that says what will
 * play and that Play starts it; once playing, the loop it set. It covers nothing and Escape
 * dismisses it.
 */
export const Guide: Story = {
  render: guide,
  play: async () => {
    const body = within(document.body)
    const first = await body.findByText(
      /^Ill Fate: your guitar riff, bars 3–6 at 70\s%\. Press Play or Space to start\.$/,
      undefined,
      { timeout: 20_000 },
    )
    await waitFor(() => expect(first).toBeVisible())
    // It shows only once everything it names is ready: Play already works.
    await expect(body.getByRole('button', { name: 'Play' })).toBeEnabled()
    await expect(body.getByRole('link', { name: 'Change song' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/start\?(.+&)?song=ill-fate$/),
    )
    // In the page's flow above the song map: nothing of the music or the transport is under it.
    const line = guideLine().getBoundingClientRect()
    for (const slot of ['notation', 'transport']) {
      const region = document.querySelector(`[data-slot=${slot}]`)?.getBoundingClientRect()
      if (region) await expect(line.bottom).toBeLessThanOrEqual(region.top)
    }
    // The tap on Play starts the audio (no autoplay); the line moves on to the loop.
    const play = body.getByRole('button', { name: 'Play' })
    await waitFor(() => expect(play).toBeEnabled(), { timeout: 20_000 })
    await userEvent.click(play)
    const tip = await body.findByText(/We've looped bars 3–6 at 70\s%/)
    await waitFor(() => expect(tip).toBeVisible())
    await expectTargets([body.getByRole('button', { name: /^Got it/ })])
    // Escape from the page dismisses it, and focus stays on the page for the practice keys.
    document.getElementById('main')?.focus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(document.querySelector('[data-slot=onboarding-guide]')).toBeNull())
    await expect(document.activeElement?.id).toBe('main')
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
  },
}
export const GuideDaylight: Story = { ...Guide, globals: LIGHT }
export const GuidePhone: Story = { render: guide, globals: PHONE }
export const GuidePhoneDaylight: Story = { render: guide, globals: { ...PHONE, ...LIGHT } }

/**
 * While the part loads the screen is the practice screen as it opens for any song: the transport
 * waits on the audio, and no guide card shows until there is something to play.
 */
export const GuideLoading: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={withExamples}>
      <PracticePage
        songId={SONG_ID}
        search={{ loop: '3-6', speed: 70, mix: 'your-part', level: 'simplified' }}
        guest
        fetchAudio={() => new Promise<never>(() => undefined)}
      >
        <OnboardingGuide />
      </PracticePage>
    </AppStory>
  ),
  play: async () => {
    const body = within(document.body)
    const play = await body.findByRole('button', { name: 'Play' }, { timeout: 20_000 })
    await expect(play).toBeDisabled()
    await expect(document.querySelector('[data-slot=onboarding-guide]')).toBeNull()
    await expect(body.queryByRole('button', { name: /^Got it/ })).toBeNull()
  },
}
export const GuideLoadingDaylight: Story = { ...GuideLoading, globals: LIGHT }

/** "Got it" dismisses the line too, and the next one never comes back over the music. */
export const GuideGotIt: Story = {
  render: guide,
  play: async () => {
    const body = within(document.body)
    const gotIt = await body.findByRole('button', { name: /^Got it/ }, { timeout: 20_000 })
    await expect(gotIt).toHaveAttribute('aria-keyshortcuts', 'Esc')
    await userEvent.click(gotIt)
    await waitFor(() => expect(document.querySelector('[data-slot=onboarding-guide]')).toBeNull())
  },
}

const SUMMARY = { title: 'Ill Fate', bars: '3–6', speed: '70 %', passes: 2 }

const saveSheet = () => (
  <AppStory path={`/songs/${SONG_ID}/practice`}>
    <SaveSheet open onClose={noop} summary={SUMMARY} />
  </AppStory>
)

/**
 * The auth card under what is at stake (27 §3.3 step 6, §3.4): the form, one filled button, what
 * continuing agrees to, then under a hairline the way to the other mode and "Not now". No mark
 * over the title. `slot` is the dialog from 640 px, the sheet from the bottom on a phone.
 */
const playSave =
  (slot: 'dialog-content' | 'drawer-popup'): NonNullable<Story['play']> =>
  async () => {
    const sheet = await within(document.body).findByRole('dialog', { name: 'Save your progress?' })
    await expect(sheet).toHaveAttribute('data-slot', slot)
    const inSheet = within(sheet)
    await expect(sheet.querySelector('svg:not(button svg)')).toBeNull()
    // What is at stake comes first: the song, its loop, speed and passes.
    const summary = within(inSheet.getByRole('region', { name: 'Ill Fate' }))
    await waitFor(() => expect(summary.getByText('3–6')).toBeVisible())
    await waitFor(() => expect(summary.getByText('70 %')).toBeVisible())
    await waitFor(() => expect(summary.getByText('2')).toBeVisible())
    // Centred like the card under it, with no mark over the title.
    const title = inSheet.getByRole('heading', { name: 'Save your progress?' })
    await expect(getComputedStyle(title).textAlign).toBe('center')
    await expect(inSheet.getByLabelText('Password')).toHaveAccessibleDescription(
      /there's no reset\.$/,
    )
    await userEvent.type(inSheet.getByLabelText('Username'), 'ab')
    const submit = inSheet.getByRole('button', { name: 'Create account' })
    await userEvent.click(submit)
    await expect(inSheet.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true')
    // Visible once the dialog has faded in: WebKit gets here while it is still transparent.
    const notNow = inSheet.getByRole('button', { name: 'Not now' })
    await waitFor(() => expect(notNow).toBeVisible())
    await expect(filled(sheet)).toEqual([submit])
    // Under the button, what continuing agrees to; then the other mode, then "Not now".
    const terms = inSheet.getByRole('link', { name: 'Terms' })
    await expect(terms).toHaveAttribute('href', '/legal/terms')
    await expect(inSheet.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    )
    const switchMode = inSheet.getByRole('button', { name: 'Sign in' })
    await expect(submit.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      terms.getBoundingClientRect().top,
    )
    await expect(terms.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      switchMode.getBoundingClientRect().top,
    )
    await expect(switchMode.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      notNow.getBoundingClientRect().top,
    )
    // Measured once the dialog has finished scaling in.
    await waitFor(() => expectTargets([switchMode]))
    // An existing account signs in instead.
    await userEvent.click(switchMode)
    await expect(inSheet.getByLabelText('Password')).toHaveAttribute(
      'autocomplete',
      'current-password',
    )
    await expect(inSheet.getByRole('button', { name: 'Sign in' })).toBeVisible()
    await waitFor(() =>
      expect(inSheet.getByRole('button', { name: 'Create an account' })).toBeVisible(),
    )
  }

/** From 640 px a centred dialog. */
export const SaveProgress: Story = { render: saveSheet, play: playSave('dialog-content') }
export const SaveProgressDaylight: Story = { ...SaveProgress, globals: LIGHT }

/** On a phone, a sheet from the bottom. */
export const SaveProgressPhone: Story = {
  render: saveSheet,
  globals: PHONE,
  play: playSave('drawer-popup'),
}
export const SaveProgressPhoneDaylight: Story = {
  ...SaveProgressPhone,
  globals: { ...PHONE, ...LIGHT },
}

function claimed(client: QueryClient) {
  withExamples(client)
  client.setQueryData(['guest-claim'], [SONG_ID])
  client.setQueryData(meQuery.queryKey, ME)
}

function claimedNothing(client: QueryClient) {
  client.setQueryData(['guest-claim'], [])
  client.setQueryData(meQuery.queryKey, ME)
}

const saved = (seedWith?: (client: QueryClient) => void) => () => (
  <AppStory path="/start/saved" {...(seedWith ? { seed: seedWith } : {})}>
    <SavedPage />
  </AppStory>
)

/** After signing up from the sheet: the song is in the library; next, a song of their own. */
export const Saved: Story = {
  render: saved(claimed),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() =>
      expect(canvas.getByRole('heading', { name: 'Your progress is saved' })).toBeVisible(),
    )
    await expect(canvas.getByRole('link', { name: 'Keep practising' })).toHaveAttribute(
      'href',
      `/songs/${SONG_ID}/practice`,
    )
    await expect(filled(canvasElement)).toEqual([canvas.getByRole('link', { name: 'Add song' })])
  },
}
export const SavedDaylight: Story = { ...Saved, globals: LIGHT }
export const SavedPhone: Story = { render: saved(claimed), globals: PHONE }

/** Signed in with nothing on the device: say that nothing was saved. */
export const SavedNothing: Story = {
  render: saved(claimedNothing),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() =>
      expect(canvas.getByRole('heading', { name: "You're signed in" })).toBeVisible(),
    )
    await waitFor(() =>
      expect(canvas.getByText('There was no practice on this device to save.')).toBeVisible(),
    )
    await expect(canvas.queryByRole('link', { name: 'Keep practising' })).toBeNull()
  },
}

/** The claim failed: the progress stays on the device, and "Try again" is the one filled action. */
export const SaveFailed: Story = {
  render: saved(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The failure is Storybook's server answering; under load that takes longer than the 1 s default.
    await expectVisible(
      await canvas.findByText(
        "We couldn't save your progress. It's still on this device.",
        undefined,
        { timeout: 10_000 },
      ),
    )
    await expect(filled(canvasElement)).toEqual([canvas.getByRole('button', { name: 'Try again' })])
  },
}
export const SaveFailedPhoneDaylight: Story = { ...SaveFailed, globals: { ...PHONE, ...LIGHT } }
