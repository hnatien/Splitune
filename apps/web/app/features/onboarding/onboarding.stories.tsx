import type { Meta, StoryObj } from '@storybook/react-vite'
import { type QueryClient, useQuery } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { orpc } from '@/lib/api'
import { primeAudio, takePrimedAudio } from '@/lib/audio-unlock'
import { meQuery } from '@/lib/session'
import { expectTargets } from '@/ui/story-kit'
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
// and the page it lands on. Each state in Dark, /start also in Light on a phone, and a phone where
// the screen is another one there (a sheet from the bottom).
// Nothing reaches the network: a request left unseeded fails against Storybook's own server.
const meta = { title: 'Screens/Onboarding', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const noop = () => undefined
const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const LIGHT = { appearance: 'light' } as const
const songId = (index: number) =>
  `00000000-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`

/** A phrase of even steps over the picture; `null` is a rest. Heights are eighths. */
const line = (heights: (number | null)[], long = 0.8): ExampleSong['phrase'] =>
  heights.flatMap((height, i) =>
    height === null ? [] : [[i / heights.length, long / heights.length, height / 8] as const],
  ) as ExampleSong['phrase']
const RIFF = line([0, 3, 5, null, 0, 3, 6, 5, null, 0, 3, 5, null, 3, 0, null])
const CHORDS = [0, 4, 7].flatMap((up) => line([up, up, up + 1, up + 1, up - 0.5, up - 0.5, up, up]))
const TUNE = line([2, 3, 4, 6, 5, 4, 3, 5, 7, 8, 6, 5])
const GROOVE = [
  ...line([0, null, null, null, 0, 0, null, null], 0),
  ...line([null, null, 3, null, null, null, 3, null], 0),
  ...line(Array(8).fill(6), 0),
]

type Fixture = [
  id: string,
  title: string,
  artist: string,
  instrument: ExampleSong['instrument'],
  part: ExampleSong['part'],
  phrase: ExampleSong['phrase'],
]
/** One shelf per instrument, the easiest song first. */
const SONGS: Fixture[] = [
  ['heavens-door', "Knockin' on Heaven's Door", 'Bob Dylan', 'guitar', 'rhythm', CHORDS],
  ['smoke', 'Smoke on the Water', 'Deep Purple', 'guitar', 'riff', RIFF],
  ['hotel', 'Hotel California', 'Eagles', 'guitar', 'riff', TUNE],
  ['stand-by-me', 'Stand by Me', 'Ben E. King', 'bass', 'bass_line', RIFF],
  ['dust', 'Another One Bites the Dust', 'Queen', 'bass', 'bass_line', TUNE],
  ['let-it-be', 'Let It Be', 'The Beatles', 'piano', 'piano_part', CHORDS],
  ['billie-jean', 'Billie Jean', 'Michael Jackson', 'drums', 'drum_groove', GROOVE],
  ['perfect', 'Perfect', 'Ed Sheeran', 'vocals', 'vocal_melody', TUNE],
]
const LEVELS = ['just_started', 'few_songs', 'returning'] as const

/** The examples as GET /v1/examples gives them: the practice fixture as ready songs. */
function withExamples(client: QueryClient) {
  seed(ALL)(client)
  const song = client.getQueryData(orpc.songs.get.queryKey({ input: { id: SONG_ID } }))
  if (!song) throw new Error('seed has no song')
  client.setQueryData(examplesQuery.queryKey, {
    items: SONGS.map(([id, title, artist, instrument, part, phrase], index): ExampleSong => {
      const place = SONGS.slice(0, index).filter((other) => other[3] === instrument).length
      return {
        id,
        title,
        artist,
        instrument,
        part,
        duration_s: 20.5,
        level: LEVELS[place] ?? 'returning',
        loop: { start_bar: 2, end_bar: 5 },
        speed_pct: place === 0 ? 70 : 80,
        phrase,
        song: {
          ...song,
          id: index === 0 ? SONG_ID : songId(index),
          title,
          artist,
          source_kind: 'example',
        },
      }
    }),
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
      profile={signedIn ? { instrument: 'bass' } : undefined}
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

const songs = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('[data-slot=song-card]')].map(
    (card) => card.querySelector('.text-title')?.textContent,
  )
const GUITAR = ["Knockin' on Heaven's Door", 'Smoke on the Water', 'Hotel California']
const instrument = (root: HTMLElement, name: string) =>
  within(within(root).getByRole('group', { name: 'What do you play?' })).getByRole('button', {
    name,
  })

/**
 * A visitor's press on "Try an example song": the guitar shelf (13 §1), and a press on a song they
 * know opens it on its loop and starting speed. Nothing is asked and nothing has to be confirmed,
 * so no control is filled. Everything fits the screen.
 */
export const Start: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Pick a song you know' }),
    ).toBeVisible()
    await expect(songs(canvasElement)).toEqual(GUITAR)
    const choices = within(canvas.getByRole('group', { name: 'What do you play?' }))
    await expect(choices.getAllByRole('button').map((b) => b.innerText.trim())).toEqual([
      'Guitar',
      'Bass',
      'Piano',
      'Drums',
      'Vocals',
      expect.stringMatching(/^(Something else|Other)$/),
    ])
    await expect(choices.getByRole('button', { name: 'Guitar', pressed: true })).toBeVisible()
    await expect(filled(canvasElement)).toEqual([])
    const first = canvas.getByRole('button', {
      name: "Knockin' on Heaven's Door Bob Dylan Good first song",
    })
    await waitFor(() => expectTargets([first, ...choices.getAllByRole('button')]))
    await expectNoScroll(canvasElement)
    for (const link of canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ }))
      await expect(link).toHaveAttribute('href', '/auth/sign-up?next=%2Flibrary%3Fadd%3Dfile')
    await expect(canvas.getByRole('link', { name: 'Exit' })).toHaveAttribute('href', '/')
    await expect(location()).toBe('/start')
    await userEvent.click(first)
    await expectLocation(
      new RegExp(
        `^/songs/${SONG_ID}/practice\\?(?=.*loop=3-6)(?=.*speed=70)(?=.*mix=your-part)(?=.*level=simplified)(?=.*example=heavens-door)(?=.*instrument=guitar)`,
      ),
    )
  },
}
export const StartPhoneDaylight: Story = { ...Start, globals: { ...PHONE, ...LIGHT } }

/** Another instrument is another shelf, in its own hue; its song opens as written at its own speed. */
export const StartInstruments: Story = {
  render: start(),
  play: async ({ canvasElement }) => {
    for (const [name, first] of [
      ['Piano', 'Let It Be'],
      ['Drums', 'Billie Jean'],
      ['Vocals', 'Perfect'],
      ['Bass', 'Stand by Me'],
    ] as const) {
      await userEvent.click(instrument(canvasElement, name))
      await waitFor(() => expect(songs(canvasElement)[0]).toBe(first))
    }
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: /^Another One Bites the Dust/ }),
    )
    await expectLocation(/practice\?(?=.*speed=80)(?=.*level=full)(?=.*instrument=bass)/)
  },
}

/** "Something else" has no songs of its own: the guitar ones, on their chords, and it says so. */
export const StartSomethingElse: Story = {
  render: start({ initial: { instrument: 'other' } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(songs(canvasElement)).toEqual(GUITAR)
    await expect(
      canvas.getByText('Guitar songs, shown as chords you can play on anything.'),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: /^Hotel California/ }))
    await expectLocation(/practice\?(?=.*level=chords_only)(?=.*instrument=other)/)
  },
}

/**
 * Signed in: the shelf of the instrument from Settings, and a press adds the song to the library
 * first. That fails here (no API): say so, keep the shelf.
 */
export const StartSignedInFailed: Story = {
  render: start({ signedIn: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(songs(canvasElement)[0]).toBe('Stand by Me')
    await expect(canvas.getByRole('link', { name: 'Back to library' })).toHaveAttribute(
      'href',
      '/library',
    )
    for (const link of canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ }))
      await expect(link).toHaveAttribute('href', '/library?add=file')
    await userEvent.click(canvas.getByRole('button', { name: /^Stand by Me/ }))
    await expectVisible(
      await canvas.findByText("We couldn't add the example song to your library.", undefined, {
        timeout: 10_000,
      }),
    )
    await expect(location()).toBe('/start')
  },
}

/** Reduced motion: another shelf is simply there, every phrase lit, with nothing moving. */
export const StartReducedMotion: Story = {
  render: start(),
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    await userEvent.click(instrument(canvasElement, 'Drums'))
    await waitFor(() => expect(songs(canvasElement)).toEqual(['Billie Jean']))
    const moving = canvasElement.ownerDocument
      .getAnimations()
      .filter((a) => Number(a.effect?.getComputedTiming().duration) > 0)
    await expect(moving).toEqual([])
  },
}

/** While the list loads: the shelf's place is kept, and shimmers only after half a second. */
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
    const picture = () => status.querySelector('[data-slot=skeleton]') as Element
    await expect(getComputedStyle(picture()).visibility).toBe('hidden')
    const { height } = status.getBoundingClientRect()
    await waitFor(() => expect(getComputedStyle(picture()).visibility).toBe('visible'))
    await expect(status.getBoundingClientRect().height).toBe(height)
  },
}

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

/** No examples yet: say so where the songs would be; offer one's own. */
export const ExamplesNone: Story = {
  render: start({
    seedWith: (client) => client.setQueryData(examplesQuery.queryKey, { items: [] }),
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expectVisible(await canvas.findByText(/^Example songs are on their way\./))
    await expect(songs(canvasElement)).toEqual([])
    await expect(canvas.getAllByRole('link', { name: /^(Upload a file|File)$/ })).toHaveLength(1)
  },
}

const chooser =
  ({ signedIn = false } = {}) =>
  () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={withExamples}>
      <Chooser signedIn={signedIn} />
      <Location />
    </AppStory>
  )

/** The sheet as the guide opens it: the shelf the song came from. */
function Chooser({ signedIn }: { signedIn: boolean }) {
  const { data } = useQuery(examplesQuery)
  const [open, setOpen] = useState(true)
  const example = data?.items.find((e) => e.id === 'smoke')
  if (!example) return null
  return (
    <ExampleChooser
      open={open}
      onClose={() => setOpen(false)}
      signedIn={signedIn}
      current={{ example, instrument: 'guitar' }}
    />
  )
}
const chooserSheet = () => within(document.body).findByRole('dialog', { name: 'Pick another song' })

/**
 * Change, on an example song (27 §3.3): /start's shelf again, the song being practised marked. A
 * press on another opens it. `slot` is the dialog from 640 px, the sheet from the bottom on a
 * phone. Neither scrolls.
 */
const playChooser =
  (slot: 'dialog-content' | 'drawer-popup'): NonNullable<Story['play']> =>
  async () => {
    const sheet = await chooserSheet()
    await expect(sheet).toHaveAttribute('data-slot', slot)
    const inSheet = within(sheet)
    await expect(songs(sheet)).toEqual(GUITAR)
    const now = inSheet.getByRole('button', { name: /^Smoke on the Water/ })
    await expect(now).toHaveAttribute('aria-current', 'true')
    await expect(now).toHaveAccessibleName(/You're playing this$/)
    await expect(filled(sheet)).toEqual([])
    await expectNoScroll(sheet)
    await waitFor(() => expectTargets(inSheet.getAllByRole('button', { name: /\w/ })))
    await userEvent.click(instrument(sheet, 'Bass'))
    await userEvent.click(await inSheet.findByRole('button', { name: /^Stand by Me/ }))
    await expectLocation(
      new RegExp(`^/songs/${songId(3)}/practice\\?(?=.*speed=70)(?=.*instrument=bass)`),
    )
  }

export const Choose: Story = { render: chooser(), play: playChooser('dialog-content') }
export const ChoosePhone: Story = {
  render: chooser(),
  globals: PHONE,
  play: playChooser('drawer-popup'),
}

/** Pressing the song being practised only goes back to it. */
export const ChooseSame: Story = {
  render: chooser(),
  play: async () => {
    const sheet = await chooserSheet()
    await userEvent.click(within(sheet).getByRole('button', { name: /^Smoke on the Water/ }))
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull())
    await expect(location()).toBe(`/songs/${SONG_ID}/practice`)
  },
}

/** Signed in, a song is added to the library first; that fails here (no API). */
export const ChooseSignedIn: Story = {
  render: chooser({ signedIn: true }),
  play: async () => {
    const sheet = within(await chooserSheet())
    await userEvent.click(sheet.getByRole('button', { name: /^Hotel California/ }))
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
          <OnboardingGuide exampleId="heavens-door" picked="guitar" />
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

/** The strip sits in the page's flow above the song map, over nothing of the music. */
const expectAboveMusic = async () => {
  const line = (strip() as HTMLElement).getBoundingClientRect()
  for (const slot of ['notation', 'transport']) {
    const region = document.querySelector(`[data-slot=${slot}]`)?.getBoundingClientRect()
    if (region) await expect(line.bottom).toBeLessThanOrEqual(region.top)
  }
  return line
}

/**
 * Opened without a press (a link opened in a new tab, a reload): the browser holds the sound back,
 * so the strip names the loop and asks for Play. Play moves it on, Escape hides it and leaves focus
 * on the page.
 */
export const GuidePress: Story = {
  render: guide(),
  play: async () => {
    const body = within(document.body)
    await stripSays(/^Bars 3–6 at 70\s%\. Press Play to start\.$/)
    await expect(body.getByRole('button', { name: 'Play' })).toBeEnabled()
    const change = body.getByRole('button', {
      name: "Change the song: Guitar, Knockin' on Heaven's Door",
    })
    const hide = body.getByRole('button', { name: 'Hide the guide' })
    await expect(hide).toHaveAttribute('aria-keyshortcuts', 'Esc')
    await waitFor(() => expectTargets([change]))
    const line = await expectAboveMusic()
    await userEvent.click(body.getByRole('button', { name: 'Play' }))
    await stripSays(/^Bars 3–6 are looping at 70\s%\. Play along\.$/)
    // One height throughout, so nothing under it moves while the learner plays.
    await expect((strip() as HTMLElement).getBoundingClientRect().height).toBe(line.height)
    document.getElementById('main')?.focus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(strip()).toBeNull())
    await expect(document.activeElement?.id).toBe('main')
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
  },
}
export const GuidePressPhone: Story = {
  render: guide(),
  globals: PHONE,
  play: async () => {
    await stripSays(/Press Play/)
    await expectAboveMusic()
  },
}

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
      await stripSays(/^Bars 3–6 are looping at 70\s%/)
      await expect(body.getByRole('button', { name: 'Pause' })).toBeVisible()
      await userEvent.click(body.getByRole('button', { name: 'Pause' }))
    } else {
      await stripSays(/Press Play to start\.$/)
    }
  },
}

/** After a pass the transport asks how it went; the strip says what the two answers do. */
export const GuideRate: Story = {
  render: guide(),
  beforeEach: () => () => usePracticeUi.setState({ promptPass: 0 }),
  play: async () => {
    const body = within(document.body)
    await stripSays(/Press Play/)
    await userEvent.click(body.getByRole('button', { name: 'Play' }))
    await stripSays(/are looping/)
    usePracticeUi.setState({ promptPass: 1 })
    await stripSays(/^Tap Felt clean or Not yet:/)
    await userEvent.click(body.getByRole('button', { name: 'Pause' }))
  },
}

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
    await stripSays(/are looping/)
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

/** Change opens the shelf over the screen; Escape closes them and focus goes back to the page. */
export const GuideChange: Story = {
  render: guide(),
  play: async () => {
    const body = within(document.body)
    await stripSays(/Press Play/)
    await userEvent.click(body.getByRole('button', { name: /^Change the song/ }))
    await expectVisible(
      await body.findByRole('dialog', { name: 'Pick another song' }, { timeout: 10_000 }),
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

const SUMMARY = { title: 'Hotel California', bars: '3–6', speed: '70 %', passes: 2 }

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
    const summary = within(inSheet.getByRole('region', { name: 'Hotel California' }))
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

/** On a phone, a sheet from the bottom. */
export const SaveProgressPhone: Story = {
  render: saveSheet,
  globals: PHONE,
  play: playSave('drawer-popup'),
}

function claimed(client: QueryClient) {
  withExamples(client)
  client.setQueryData(
    orpc.songs.get.queryKey({ input: { id: SONG_ID } }),
    (song) => song && { ...song, title: "Knockin' on Heaven's Door", artist: 'Bob Dylan' },
  )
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
