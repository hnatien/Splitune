import type { Meta, StoryObj } from '@storybook/react-vite'
import { type QueryClient, useQuery } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { orpc } from '@/lib/api'
import { primeAudio, takePrimedAudio } from '@/lib/audio-unlock'
import { meQuery } from '@/lib/session'
import { expectInkEdge, expectTargets } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { usePractice } from '../practice/practice-context'
import { PracticePage } from '../practice/practice-page'
import { usePracticeUi } from '../practice/practice-store'
import { ALL, SONG_ID, seed, tone } from '../practice/practice-story-data'
import { ME } from '../story-fixtures'
import { ExampleChooser } from './example-chooser'
import { type ExampleSong, examplesQuery } from './examples'
import { OnboardingGuide } from './guide'
import { SaveSheet } from './save-sheet'
import { SavedPage } from './saved-page'
import { StartPage, type StartSearch } from './start-page'

// Onboarding (27 §3.3): /start as it opens the example (and when it can't), the guide on the
// example's practice screen moment by moment, the Change sheet, the "Save your progress?" dialog
// and the page it lands on, each in Dark and Light, on a phone, a tablet and a wide screen.
// Nothing reaches the network: a request left unseeded fails against Storybook's own server.
const meta = { title: 'Screens/Onboarding', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const noop = () => undefined
const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const TABLET = { viewport: { value: 'tablet', isRotated: false } }
const LIGHT = { appearance: 'light' } as const
const STITCH_UP = '00000000-0000-4000-8000-0000000000a2'
const STITCH_UP_BASS = '00000000-0000-4000-8000-0000000000a3'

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

/**
 * Nothing on the screen scrolls (27 §3.3): not the page, and no scroll container inside it. Parts
 * that only hang over their box on purpose (the loop's frame, the drawer's swipe bleed) don't count.
 */
async function expectNoScroll(root: HTMLElement) {
  const page = root.ownerDocument.documentElement
  await expect(page.scrollHeight).toBeLessThanOrEqual(page.clientHeight)
  for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
    if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) continue
    await expect(element.scrollHeight, element.className).toBeLessThanOrEqual(
      element.clientHeight + 1,
    )
  }
}

/** Where the screen has navigated to, for the stories to read (AppStory renders one screen). */
function Location() {
  const href = useRouterState({ select: (state) => state.location.href })
  return <output data-slot="story-location" hidden data-href={href} />
}
const location = () =>
  document.querySelector('[data-slot=story-location]')?.getAttribute('data-href') ?? ''
const expectLocation = (pattern: RegExp) =>
  waitFor(() => expect(location()).toMatch(pattern), { timeout: 10_000 })

/** The filled ink controls in a view: buttons say their variant, links carry its class. */
const filled = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>('a:not([href="#main"]), button')].filter(
    (el) =>
      el.getAttribute('data-variant') === 'primary' || /(^|\s)bg-primary(\s|$)/.test(el.className),
  )

/** Visible once its entrance (a rise or a fade) has played. */
const expectVisible = (element: HTMLElement) => waitFor(() => expect(element).toBeVisible())

function StartScreen({ initial, signedIn }: { initial: StartSearch; signedIn: boolean }) {
  const [search, setSearch] = useState(initial)
  return (
    <StartPage
      search={search}
      signedIn={signedIn}
      profile={signedIn ? { instrument: 'guitar', level: 'returning' } : undefined}
      go={setSearch}
    />
  )
}

const start =
  ({
    initial = {},
    signedIn = false,
    seedWith = withExamples,
  }: {
    initial?: StartSearch
    signedIn?: boolean
    /** null: nothing seeded, so GET /v1/examples fails. */
    seedWith?: ((client: QueryClient) => void) | null
  } = {}) =>
  () => (
    <AppStory path="/start" {...(seedWith ? { seed: seedWith } : {})}>
      <StartScreen initial={initial} signedIn={signedIn} />
      <Location />
    </AppStory>
  )

/** What practice will open on, as the card shows it: the song's title, then its facts. */
const songFacts = (root: HTMLElement) => {
  const facts = root.ownerDocument.querySelector<HTMLElement>('[data-slot=song-facts]')
  if (!facts) throw new Error('no song facts')
  return facts.textContent?.replace(/\s+/g, ' ') ?? ''
}
const expectSong = (root: HTMLElement, pattern: RegExp) =>
  waitFor(() => expect(songFacts(root)).toMatch(new RegExp(pattern.source, 'i')))

/** A picker in the card's toolbar, by its question and its current answer. */
const picker = (root: HTMLElement, question: string, answer: string) =>
  within(root).getByRole('button', { name: `${question} ${answer}` })

/** No menu left, its closing fade included (it takes the pointer until it has finished). */
const menuGone = () =>
  waitFor(() => expect(document.querySelector('[data-slot=dropdown-menu-content]')).toBeNull())

/** Opens a picker's menu, picks a choice, and the menu closes (claude-products §2). */
async function choose(button: HTMLElement, option: RegExp) {
  await menuGone()
  await userEvent.click(button)
  const menu = await within(document.body).findByRole('menu')
  await userEvent.click(await within(menu).findByRole('menuitemradio', { name: option }))
  await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull())
}

const INSTRUMENT = 'What do you play?'
const LEVEL = 'How long have you been playing?'

/**
 * A visitor's press on "Try an example song": two answers already given (guitar, just started:
 * 13 §1) and the one song they pick, so Start practising is the one action; it opens that song on
 * its loop and starting speed. No song is chosen by hand.
 */
export const Start: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { level: 1, name: 'Your first song' })).toBeVisible()
    await expectSong(canvasElement, /^Stitch Up.*Guitar rhythm.*70 %/)
    await expect(canvas.queryByRole('radiogroup')).toBeNull()
    const instrument = picker(canvasElement, INSTRUMENT, 'Guitar')
    const level = picker(canvasElement, LEVEL, 'Just started')
    // Every instrument is offered, today's answer checked; Escape closes the menu.
    await userEvent.click(instrument)
    const menu = await within(document.body).findByRole('menu', undefined, { timeout: 5_000 })
    const items = within(menu).getAllByRole('menuitemradio')
    // Every instrument; the one without examples of its own says what it gets (13 §1).
    await expect(items.map((item) => item.textContent)).toEqual([
      'Guitar',
      'Bass',
      'Piano',
      'Drums',
      'Vocals',
      'Something elseGuitar songs, on their chords',
    ])
    await expect(items[0]).toHaveAttribute('aria-checked', 'true')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull())
    const play = canvas.getByRole('button', { name: 'Start practising' })
    await expect(filled(canvasElement)).toEqual([play])
    await waitFor(() => expectTargets([play, instrument, level]))
    // Exactly the screen: nothing scrolls, and the toolbar is one line (27 §3.3).
    await waitFor(() =>
      expect(play.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    )
    await expectNoScroll(canvasElement)
    const toolbar = [
      ...(canvasElement.ownerDocument.querySelector('[data-slot=song-toolbar]')?.children ?? []),
    ]
    const tops = toolbar.map((el) => Math.round(el.getBoundingClientRect().top))
    await expect(new Set(tops).size).toBe(1)
    for (const link of canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ }))
      await expect(link).toHaveAttribute('href', '/auth/sign-up?next=%2Flibrary%3Fadd%3Dfile')
    await expect(canvas.getByRole('link', { name: 'Exit' })).toHaveAttribute('href', '/')
    await expect(location()).toBe('/start')
    await userEvent.click(play)
    await expectLocation(
      new RegExp(
        `^/songs/${STITCH_UP}/practice\\?(?=.*loop=3-6)(?=.*speed=70)(?=.*mix=your-part)(?=.*level=simplified)(?=.*example=stitch-up)(?=.*instrument=guitar)(?=.*played=just_started)`,
      ),
    )
  },
}
export const StartDaylight: Story = { ...Start, globals: LIGHT }
export const StartPhone: Story = { ...Start, globals: PHONE }
export const StartPhoneDaylight: Story = { ...Start, globals: { ...PHONE, ...LIGHT } }
export const StartTablet: Story = { ...Start, globals: TABLET }

/**
 * Another answer picks again and the card follows; the menu closes on the pick, each choice says
 * what it means, and the level picker slides to its new place (transform only).
 */
export const StartAnswers: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    // A wider answer: the level picker slides over as the menu closes.
    const level = picker(canvasElement, LEVEL, 'Just started')
    await userEvent.click(picker(canvasElement, INSTRUMENT, 'Guitar'))
    await userEvent.click(
      await within(document.body).findByRole('menuitemradio', { name: /^Something else/ }),
    )
    await waitFor(() => expect(level.getAnimations().length).toBeGreaterThan(0))
    await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull())
    await choose(picker(canvasElement, INSTRUMENT, 'Something else'), /^Bass/)
    await expectSong(canvasElement, /^Stitch Up.*Bass line/)
    await userEvent.click(picker(canvasElement, LEVEL, 'Just started'))
    await expect(
      await within(document.body).findByRole('menuitemradio', { name: /^A few songs/ }),
    ).toHaveTextContent('The part as played, a little slower')
    await userEvent.keyboard('{Escape}')
    await menuGone()
    await choose(picker(canvasElement, LEVEL, 'Just started'), /^A few songs/)
    await expectSong(canvasElement, /80 %/)
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Start practising' }))
    await expectLocation(
      new RegExp(
        `^/songs/${STITCH_UP_BASS}/practice\\?(?=.*speed=80)(?=.*instrument=bass)(?=.*played=few_songs)`,
      ),
    )
  },
}

/** Piano, drums and vocals each have an example of their own part; "Something else" a guitar one, on its chords. */
export const StartEveryInstrument: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    let current = 'Guitar'
    for (const [name, label, song] of [
      [/^Piano/, 'Piano', /^Tonight.*Piano part/],
      [/^Drums/, 'Drums', /^Alright.*Drum groove/],
      [/^Vocals/, 'Vocals', /^Schoolboy.*Vocal melody/],
      [/^Something else/, 'Something else', /^Stitch Up.*Guitar chords/],
    ] as const) {
      await choose(picker(canvasElement, INSTRUMENT, current), name)
      await expectSong(canvasElement, song)
      current = label
    }
    // Borrowing the guitar songs, every level gets their chords: the hints name only the speed.
    await userEvent.click(picker(canvasElement, LEVEL, 'Just started'))
    const levels = within(await within(document.body).findByRole('menu'))
    await expect(levels.getByRole('menuitemradio', { name: /^Just started/ })).toHaveTextContent(
      'Chords, slowed down',
    )
    await expect(levels.getByRole('menuitemradio', { name: /^Coming back/ })).toHaveTextContent(
      'Chords, a little slower',
    )
    await userEvent.keyboard('{Escape}')
    await menuGone()
    await expect(
      within(canvasElement).getByRole('button', { name: 'Start practising' }),
    ).toBeEnabled()
  },
}

/** An instrument page's link names the instrument: its own example is the one picked. */
export const StartForBass: Story = {
  render: start({ initial: { instrument: 'bass' } }),
  play: async ({ canvasElement }) => {
    await expect(picker(canvasElement, INSTRUMENT, 'Bass')).toBeVisible()
    await expectSong(canvasElement, /^Stitch Up.*Bass line/)
  },
}

/**
 * Signed in: the answers come from Settings (guitar, returning: the riff), and Start practising
 * adds the example to the library first. That fails here (no API): say so, keep the answers.
 */
export const StartSignedInFailed: Story = {
  render: start({ signedIn: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(picker(canvasElement, LEVEL, 'Coming back')).toBeVisible()
    await expectSong(canvasElement, /^Ill Fate/)
    await expect(canvas.getByRole('link', { name: 'Back to library' })).toHaveAttribute(
      'href',
      '/library',
    )
    for (const link of canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ }))
      await expect(link).toHaveAttribute('href', '/library?add=file')
    await userEvent.click(canvas.getByRole('button', { name: 'Start practising' }))
    await expectVisible(
      await canvas.findByText("We couldn't add the example song to your library.", undefined, {
        timeout: 10_000,
      }),
    )
    await expect(location()).toBe('/start')
  },
}
export const StartSignedInFailedDaylight: Story = { ...StartSignedInFailed, globals: LIGHT }
export const StartSignedInFailedPhone: Story = { ...StartSignedInFailed, globals: PHONE }

/** Reduced motion: a pick changes the card and the toolbar with nothing moving. */
export const StartReducedMotion: Story = {
  render: start(),
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    await choose(picker(canvasElement, INSTRUMENT, 'Guitar'), /^Something else/)
    await expectSong(canvasElement, /^Stitch Up/)
    const moving = canvasElement.ownerDocument
      .getAnimations()
      .filter((a) => Number(a.effect?.getComputedTiming().duration) > 0)
    await expect(moving).toEqual([])
  },
}

/** While the list loads: nothing for half a second, then a placeholder of the choices' shape. */
export const StartLoading: Story = {
  render: start({
    seedWith: (client) =>
      void client.prefetchQuery({
        queryKey: examplesQuery.queryKey,
        queryFn: () => new Promise<never>(() => undefined),
      }),
  }),
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status', { name: 'Loading the example songs…' })
    await expect(status.childElementCount).toBe(0)
    await waitFor(() => expect(status.childElementCount).toBeGreaterThan(0))
  },
}
export const StartLoadingDaylight: Story = { ...StartLoading, globals: LIGHT }

/** GET /v1/examples failed (offline, API away): say what it means, Retry, or bring your own. */
export const ExamplesFailed: Story = {
  render: start({ seedWith: null }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expectVisible(
      await canvas.findByText("We couldn't load the example songs.", undefined, {
        timeout: 10_000,
      }),
    )
    await expect(filled(canvasElement)).toEqual([canvas.getByRole('button', { name: 'Retry' })])
    for (const link of canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ }))
      await expect(link).toHaveAttribute('href', '/auth/sign-up?next=%2Flibrary%3Fadd%3Dfile')
    await expectTargets([canvas.getByRole('button', { name: 'Retry' })])
  },
}
export const ExamplesFailedDaylight: Story = { ...ExamplesFailed, globals: LIGHT }
export const ExamplesFailedPhone: Story = { ...ExamplesFailed, globals: PHONE }
export const ExamplesFailedPhoneDaylight: Story = {
  ...ExamplesFailed,
  globals: { ...PHONE, ...LIGHT },
}

/** No examples yet: say so where the song would be, with nothing to start; offer one's own. */
export const ExamplesNone: Story = {
  render: start({
    seedWith: (client) => client.setQueryData(examplesQuery.queryKey, { items: [] }),
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expectVisible(await canvas.findByText(/^Example songs are on their way\./))
    await expect(canvas.queryByRole('button', { name: 'Start practising' })).toBeNull()
    await expect(canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ })).toHaveLength(1)
  },
}
export const ExamplesNoneDaylight: Story = { ...ExamplesNone, globals: LIGHT }

const chooser =
  ({ signedIn = false } = {}) =>
  () => (
    <AppStory path={`/songs/${STITCH_UP}/practice`} seed={withExamples}>
      <Chooser signedIn={signedIn} />
      <Location />
    </AppStory>
  )

/** The sheet as the guide opens it: today's answers, on the example they suggested. */
function Chooser({ signedIn }: { signedIn: boolean }) {
  const { data } = useQuery(examplesQuery)
  const example = data?.items.find((e) => e.id === 'stitch-up')
  if (!example) return null
  return (
    <ExampleChooser
      open
      onClose={noop}
      signedIn={signedIn}
      current={{ example, instrument: 'guitar', level: 'just_started' }}
    />
  )
}

/**
 * Change, on the example (27 §3.3): what you play and how long, each saying what it means, with
 * today's answers chosen, and the one song they pick (never chosen by hand). One filled action,
 * "Play this"; a song of one's own under it. `slot` is the dialog from 640 px, the sheet from the
 * bottom on a phone. Neither scrolls.
 */
const playChooser =
  (slot: 'dialog-content' | 'drawer-popup'): NonNullable<Story['play']> =>
  async () => {
    const sheet = await within(document.body).findByRole('dialog', { name: 'Change the example' })
    await expect(sheet).toHaveAttribute('data-slot', slot)
    const inSheet = within(sheet)
    const guitar = inSheet.getByRole('radio', { name: /^Guitar/ })
    await expect(guitar).toBeChecked()
    await waitFor(() => expectInkEdge(guitar))
    await expect(inSheet.getByRole('radio', { name: /^Just started/ })).toBeChecked()
    await expectSong(sheet, /^Stitch Up.*Guitar rhythm/)
    const tiles = inSheet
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
    await expect(inSheet.getAllByRole('radio')).toHaveLength(9)
    const play = inSheet.getByRole('button', { name: 'Play this' })
    await expect(filled(sheet)).toEqual([play])
    // The sheet never scrolls, and its action is in view (27 §3.3).
    await expectNoScroll(sheet)
    await waitFor(() =>
      expect(play.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    )
    await waitFor(() => expectTargets([play, ...inSheet.getAllByRole('radio')]))
    // Another answer picks again; "Play this" opens it, playing (the press is the gesture).
    await userEvent.click(inSheet.getByRole('radio', { name: /^Bass/ }))
    await expectSong(sheet, /^Stitch Up.*Bass line/)
    await userEvent.click(inSheet.getByRole('radio', { name: /^A few songs/ }))
    await waitFor(() =>
      expect(inSheet.getByText('The part as played, a little slower')).toBeVisible(),
    )
    await userEvent.click(play)
    await expectLocation(
      new RegExp(
        `^/songs/${STITCH_UP_BASS}/practice\\?(?=.*speed=80)(?=.*instrument=bass)(?=.*played=few_songs)`,
      ),
    )
  }

export const Choose: Story = { render: chooser(), play: playChooser('dialog-content') }
export const ChooseDaylight: Story = { ...Choose, globals: LIGHT }
export const ChooseTablet: Story = { ...Choose, globals: TABLET }
export const ChoosePhone: Story = {
  render: chooser(),
  globals: PHONE,
  play: playChooser('drawer-popup'),
}
export const ChoosePhoneDaylight: Story = { ...ChoosePhone, globals: { ...PHONE, ...LIGHT } }

/** Piano, drums and vocals each have an example of their own part; "Something else" a guitar one, on its chords. */
export const ChooseEveryInstrument: Story = {
  render: chooser(),
  play: async () => {
    const dialog = await within(document.body).findByRole('dialog', { name: 'Change the example' })
    for (const [name, song] of [
      [/^Piano/, /^Tonight.*Piano part/],
      [/^Drums/, /^Alright.*Drum groove/],
      [/^Vocals/, /^Schoolboy.*Vocal melody/],
      [/^Something else/, /^Stitch Up.*Guitar chords/],
    ] as const) {
      await userEvent.click(within(dialog).getByRole('radio', { name }))
      await expectSong(dialog, song)
    }
    // Why the song is a guitar one, and what each level changes for it.
    await expectVisible(within(dialog).getByText('Guitar songs, on their chords'))
    await expectVisible(within(dialog).getByText('Chords, slowed down'))
  },
}

/** Signed in: a song of one's own opens Add song; adding the example fails here (no API). */
export const ChooseSignedIn: Story = {
  render: chooser({ signedIn: true }),
  play: async () => {
    const sheet = within(
      await within(document.body).findByRole('dialog', { name: 'Change the example' }),
    )
    await expect(sheet.getByRole('link', { name: 'Add song' })).toHaveAttribute(
      'href',
      '/library?add=file',
    )
    await userEvent.click(sheet.getByRole('radio', { name: /^Bass/ }))
    await userEvent.click(sheet.getByRole('button', { name: 'Play this' }))
    await expectVisible(
      await sheet.findByText("We couldn't add the example song to your library.", undefined, {
        timeout: 10_000,
      }),
    )
  },
}

const guide =
  ({
    loop = '3-6',
    fetchAudio = tone,
    primed = false,
  }: {
    loop?: string
    fetchAudio?: typeof tone
    primed?: boolean
  } = {}) =>
  () => {
    // The press on "Try an example song" (audio-unlock.ts), before the screen opens; otherwise no
    // press, not even one left over from an earlier story.
    if (primed) primeAudio()
    else void takePrimedAudio()?.close()
    return (
      <AppStory path={`/songs/${SONG_ID}/practice`} seed={withExamples}>
        <PracticePage
          songId={SONG_ID}
          search={{ loop, speed: 70, mix: 'your-part', level: 'simplified' }}
          guest
          fetchAudio={fetchAudio}
        >
          <PlayerHandle />
          <PlayerHandle />
          <OnboardingGuide
            exampleId="ill-fate"
            answers={{ instrument: 'guitar', level: 'just_started' }}
          />
        </PracticePage>
        <Location />
      </AppStory>
    )
  }

/**
 * The practice screen's player, for a story to stand in for the audio clock: WebKit in the test
 * container has no running clock, so a loop never wraps there by itself.
 */
let player: Pick<ReturnType<typeof usePractice>, 'send' | 'state'> | undefined
function PlayerHandle() {
  const { send, state } = usePractice()
  player = { send, state }
  return null
}

const strip = () => document.querySelector<HTMLElement>('[data-slot=onboarding-guide]')
const stripSays = async (text: RegExp) => {
  await waitFor(() => expect(strip()?.querySelector('[role=status]')?.textContent).toMatch(text), {
    timeout: 20_000,
  })
}

/** While the part loads: the strip says so, and Play waits on the audio like any song's. */
export const GuideOpening: Story = {
  render: guide({ fetchAudio: () => new Promise<never>(() => undefined) }),
  play: async () => {
    await stripSays(/^Getting your loop ready…$/)
    await expect(within(document.body).getByRole('button', { name: 'Play' })).toBeDisabled()
  },
}
export const GuideOpeningDaylight: Story = { ...GuideOpening, globals: LIGHT }

/**
 * Opened without a press (a link opened in a new tab, a reload): the browser holds the sound back,
 * so the strip names the loop and asks for Play. It sits in the page's flow above the song map,
 * over nothing of the music; Play moves it on, Escape hides it and leaves focus on the page.
 */
export const GuidePress: Story = {
  render: guide(),
  play: async () => {
    const body = within(document.body)
    await stripSays(/^Bars 3–6 are looped at 70\s%\. Press Play or Space to start\.$/)
    await expect(body.getByRole('button', { name: 'Play' })).toBeEnabled()
    const change = body.getByRole('button', {
      name: 'Change the example: Guitar, Just started, Ill Fate',
    })
    const hide = body.getByRole('button', { name: 'Hide the guide' })
    await expect(hide).toHaveAttribute('aria-keyshortcuts', 'Esc')
    await waitFor(() => expectTargets([change]))
    const line = (strip() as HTMLElement).getBoundingClientRect()
    for (const slot of ['notation', 'transport']) {
      const region = document.querySelector(`[data-slot=${slot}]`)?.getBoundingClientRect()
      if (region) await expect(line.bottom).toBeLessThanOrEqual(region.top)
    }
    await userEvent.click(body.getByRole('button', { name: 'Play' }))
    await stripSays(/^Bars 3–6 go round at 70\s%\. Play along until you stop\.$/)
    // One height throughout, so nothing under it moves while the learner plays.
    await expect((strip() as HTMLElement).getBoundingClientRect().height).toBe(line.height)
    document.getElementById('main')?.focus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(strip()).toBeNull())
    await expect(document.activeElement?.id).toBe('main')
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
  },
}
export const GuidePressDaylight: Story = { ...GuidePress, globals: LIGHT }
export const GuidePressPhone: Story = { render: guide(), globals: PHONE }
export const GuidePressPhoneDaylight: Story = { render: guide(), globals: { ...PHONE, ...LIGHT } }
export const GuidePressTablet: Story = { render: guide(), globals: TABLET }

/** Whether this browser lets a page start sound without a gesture (Storybook's Chromium does). */
function soundAllowed() {
  const context = new AudioContext()
  const allowed = context.state === 'running'
  void context.close()
  return allowed
}

/**
 * Opened by the press on "Try an example song": the loop starts by itself, one action from the
 * press. A browser that still holds the sound back gets "press Play" instead.
 */
export const GuideAutoplay: Story = {
  render: guide({ primed: true }),
  play: async () => {
    const body = within(document.body)
    if (soundAllowed()) {
      await stripSays(/^Bars 3–6 go round at 70\s%/)
      await expect(body.getByRole('button', { name: 'Pause' })).toBeVisible()
      await userEvent.click(body.getByRole('button', { name: 'Pause' }))
    } else {
      await stripSays(/Press Play or Space to start\.$/)
    }
  },
}
export const GuideAutoplayPhone: Story = { ...GuideAutoplay, globals: PHONE }

/** After a pass the transport asks how it went; the strip says what the two answers do. */
export const GuideRate: Story = {
  render: guide(),
  beforeEach: () => () => usePracticeUi.setState({ promptPass: 0 }),
  play: async () => {
    const body = within(document.body)
    await stripSays(/Press Play/)
    await userEvent.click(body.getByRole('button', { name: 'Play' }))
    await stripSays(/go round/)
    usePracticeUi.setState({ promptPass: 1 })
    await stripSays(/^After each pass, tap Felt clean or Not yet\./)
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
  },
}
export const GuideRateDaylight: Story = { ...GuideRate, globals: LIGHT }

/**
 * "Save your progress?" is asked once a pass is done and the music has stopped, never mid-pass.
 * Save opens the dialog; Not now leaves it. The start and the loop's wrap are sent as the audio
 * clock would.
 */
export const GuideSave: Story = {
  render: guide(),
  beforeEach: () => () => usePracticeUi.setState({ promptPass: 0 }),
  play: async () => {
    const body = within(document.body)
    await stripSays(/Press Play/)
    await userEvent.click(body.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(['countIn', 'playing']).toContain(player?.state), {
      timeout: 10_000,
    })
    if (player?.state === 'countIn') player.send({ type: 'ENGINE.STARTED' })
    await waitFor(() => expect(player?.state).toBe('playing'))
    player?.send({ type: 'ENGINE.LOOP_WRAP' })
    // A pass is done but the music runs on: the strip doesn't ask.
    await stripSays(/go round/)
    await expect(strip()?.getAttribute('data-moment')).not.toBe('save')
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
    await stripSays(/^Pass done\. Save your loop and passes to an account\?$/)
    await expect(body.getByRole('button', { name: 'Not now' })).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: 'Save progress' }))
    await expectVisible(
      await body.findByRole('dialog', { name: 'Save your progress?' }, { timeout: 10_000 }),
    )
  },
}
export const GuideSaveDaylight: Story = { ...GuideSave, globals: LIGHT }
export const GuideSavePhone: Story = { ...GuideSave, globals: PHONE }

/** Change opens the choices over the screen; Escape closes them and focus goes back to the page. */
export const GuideChange: Story = {
  render: guide(),
  play: async () => {
    const body = within(document.body)
    await stripSays(/Press Play/)
    await userEvent.click(body.getByRole('button', { name: /^Change the example/ }))
    await expectVisible(
      await body.findByRole('dialog', { name: 'Change the example' }, { timeout: 10_000 }),
    )
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement?.id).toBe('main'))
  },
}

/** Reduced motion: the strip and its line are simply there, and the ring round Play stays still. */
export const GuideReducedMotion: Story = {
  render: guide(),
  globals: { motion: 'reduce' },
  play: async () => {
    await stripSays(/Press Play/)
    for (const element of [
      strip()?.querySelector('.guide-strip'),
      strip()?.querySelector('.guide-ping'),
    ]) {
      await expect(getComputedStyle(element as Element).animationDuration).toBe('0s')
    }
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
