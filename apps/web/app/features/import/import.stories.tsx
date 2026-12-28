import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import type { MeData } from '@/lib/session'
import { meQuery } from '@/lib/session'
import { appears, motionDuring } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { LibraryPage } from '../library/library-page'
import { libraryQuery, statsQuery, workerStatusQuery } from '../library/queries'
import { toneWav } from '../practice/practice-story-data'
import { AppShell } from '../shell/app-shell'
import { LIBRARY, ME, ME_CAPPED, ME_PLUS_CAPPED, STATS, WORKER_ONLINE } from '../story-fixtures'
import { FileRow } from './file-row'
import type { PickedFile } from './use-picked-file'

// Add song states (27 §3.6, §4; AddSong and Phone-Add), each in Dark, the drop zone also in Light.
const meta = { title: 'Screens/Import', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const DAYLIGHT = { appearance: 'light' }

const seed = (me: MeData) => (client: QueryClient) => {
  client.setQueryData(meQuery.queryKey, me)
  client.setQueryData(libraryQuery({}).queryKey, {
    pages: [{ items: LIBRARY, next_cursor: null }],
    pageParams: [undefined],
  })
  client.setQueryData(workerStatusQuery.queryKey, WORKER_ONLINE)
  client.setQueryData(statsQuery.queryKey, STATS)
}

// The tab is remembered on the device; each story starts from the one it names.
const page =
  (me: MeData = ME, add: 'file' | 'link' | 'record' = 'file') =>
  () => (
    <AppStory path={`/library?add=${add}`} seed={seed(me)}>
      <AppShell me={me}>
        <LibraryPage search={{}} />
      </AppShell>
    </AppStory>
  )

// The dialog is a lazy chunk: on a cold dev server Vite compiles it on first request, which can
// take longer than Testing Library's 1 s default when many stories run at once.
const LAZY = { timeout: 10_000 }

const dialog = async () => {
  const add = await within(document.body).findByRole('dialog', undefined, LAZY)
  // The dialog fades and zooms in (26 §10); wait until it has. Under load (eight WebKit pages at
  // once) the fade outlasted the 1 s default and the play stopped before picking a file (s56).
  await waitFor(
    () => expect(within(add).getByRole('heading', { name: 'Add a song' })).toBeVisible(),
    LAZY,
  )
  return within(add)
}

// The primary is never disabled in advance (s47 direction §6): pressed too early, it says what is
// missing beside the cause and moves focus there.
const playDropZone: Story['play'] = async () => {
  const add = await dialog()
  const file = add.getByRole('tab', { name: 'File' })
  await expect(file).toHaveAttribute('aria-selected', 'true')
  // Focus starts on the chosen tab, not the close button.
  await waitFor(() => expect(file).toHaveFocus())
  const choose = await add.findByRole('button', { name: 'choose a file' })
  const start = add.getByRole('button', { name: 'Start practising' })
  await expect(start).toBeEnabled()
  await userEvent.click(start)
  await appears(await add.findByText('Choose or drop a file first.'))
  await waitFor(() => expect(choose).toHaveFocus())
  // The tabs sit above the scrolling body: scrolled to its end, File · Link · Record stay in view.
  const body = document.querySelector('[data-slot=add-song-body]') as HTMLElement
  await expect(body.contains(file)).toBe(false)
  body.scrollTop = body.scrollHeight
  const sheet = (
    document.querySelector('[data-slot=add-song]') as HTMLElement
  ).getBoundingClientRect()
  for (const tab of add.getAllByRole('tab')) {
    const box = tab.getBoundingClientRect()
    await expect(box.top).toBeGreaterThanOrEqual(sheet.top)
    await expect(box.bottom).toBeLessThanOrEqual(body.getBoundingClientRect().top + 1)
  }
}

export const DropZone: Story = {
  render: page(),
  play: async (context) => {
    await playDropZone(context)
    const add = await dialog()
    // The Welcome analysis is the default (27 §3.6).
    const full = add.getByRole('radio', { name: /^Full/ })
    await expect(full).toBeChecked()
    // Chosen is the ink edge and a check, not a wash (26 §12.1 ChoiceRow).
    await expect(getComputedStyle(full).boxShadow).toContain('1.5px')
    // No part is asked for (29 §6).
    await expect(add.queryByRole('radio', { name: 'Guitar' })).toBeNull()
    await expect(add.getByText('Welcome · free')).toBeVisible()
    await expect(add.getByText('4 of 5 left')).toBeVisible()
    await userEvent.click(add.getByRole('radio', { name: /^Lite/ }))
    await expect(
      add.getByText('Your first full analysis is free — your part isolated, plus tab.'),
    ).toBeVisible()
    await userEvent.click(add.getByRole('button', { name: 'Use it now' }))
    await expect(add.getByRole('radio', { name: /^Full/ })).toBeChecked()
    // One filled control in the dialog.
    await expect(
      document.querySelectorAll('[data-slot=add-song] [data-variant=primary]'),
    ).toHaveLength(1)
  },
}
export const DropZoneDaylight: Story = { render: page(), play: playDropZone, globals: DAYLIGHT }

// Its address closes it, yet it fades out before it goes, and opens again (26 §10).
export const Dismissed: Story = {
  render: page(),
  play: async ({ canvasElement }) => {
    await dialog()
    const seen = await motionDuring(async () => {
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull())
    })
    await expect(seen).toContain('add-song exit 0.2s')
    // The shell's own button comes first; the library has headers and buttons of its own.
    const [add] = await within(canvasElement).findAllByRole('button', { name: 'Add song' })
    await userEvent.click(add as HTMLElement)
    await dialog()
  },
}

const playSheet: Story['play'] = async () => {
  const add = await dialog()
  const sheet = document.querySelector<HTMLElement>('[data-slot=add-song]') as HTMLElement
  // Phone-Add: a full-screen sheet with the same column; the tabs keep 44 px targets.
  await waitFor(() => expect(sheet.getBoundingClientRect().width).toBe(window.innerWidth))
  await expect(add.getByRole('tab', { name: 'Record' }).getBoundingClientRect().height).toBe(44)
  await expect(add.getByRole('radio', { name: /^Full/ })).toBeVisible()
  await expect(add.getByRole('radio', { name: /^Lite/ })).toBeVisible()
  await expect(add.queryByRole('button', { name: 'Cancel' })).toBeNull()
  await expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth)
}
export const Sheet: Story = { render: page(ME, 'record'), play: playSheet, globals: PHONE }

// Cap reached (23 §5): each used-up row says "Unavailable", the reason and the way to Plus sit
// right under the rows, and a submit moves focus there.
export const CapReached: Story = {
  render: page(ME_CAPPED),
  play: async () => {
    const add = await dialog()
    await appears(await add.findByText(/Full analyses are part of Plus/))
    await expect(add.getByText(/You've used this month's 5 Lite analyses/)).toBeVisible()
    await expect(add.getAllByRole('button', { name: 'See Plus' })).toHaveLength(2)
    await expect(add.getAllByText('Unavailable')).toHaveLength(2)
    for (const name of [/^Full/, /^Lite/]) {
      await expect(add.getByRole('radio', { name })).toHaveAttribute('aria-disabled', 'true')
    }
    await userEvent.click(add.getByRole('button', { name: 'Start practising' }))
    await waitFor(() => expect(add.getAllByRole('button', { name: 'See Plus' })[0]).toHaveFocus())
  },
}

export const PlusCapReached: Story = {
  render: page(ME_PLUS_CAPPED),
  play: async () => {
    const add = await dialog()
    await appears(await add.findByText(/You've used this period's 15 full analyses/))
    await expect(add.getByRole('radio', { name: /^Lite/ })).toBeChecked()
    await expect(add.queryByRole('button', { name: 'See Plus' })).toBeNull()
    // The way to more from Plus is Ultra.
    await userEvent.click(add.getByRole('button', { name: 'See Ultra' }))
    const body = within(document.body)
    const sheet = await body.findByRole('dialog', { name: 'Ultra gives you' }, LAZY)
    // The sheet fades in (26 §10).
    await waitFor(() => expect(sheet).toBeVisible(), LAZY)
  },
}

// A bad link says what to enter under the field, on blur and on submit, and submit moves focus to
// the field (WCAG 3.3.1).
const playLink: Story['play'] = async () => {
  const add = await dialog()
  const field = add.getByLabelText('Link to a video or song')
  await userEvent.click(add.getByRole('button', { name: 'Add and analyse' }))
  await appears(await add.findByText('Enter a link that starts with https://'))
  await waitFor(() => expect(field).toHaveFocus())
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await userEvent.type(field, 'not a link')
  await userEvent.tab()
  await expect(add.getByText('Enter a link that starts with https://')).toBeVisible()
  await expect(add.getByRole('switch', { name: 'Also download the video' })).toBeChecked()
  await expect(add.getByText(/Takes longer to download/)).toBeVisible()
  await expect(add.getByRole('button', { name: 'Add and analyse' })).toBeEnabled()
}
export const LinkTab: Story = { render: page(ME, 'link'), play: playLink }

/** A file picked: hashed, decoded locally, the file, Title from the name, "Start practising". */
const playFileSelected: Story['play'] = async () => {
  const add = await dialog()
  const wav = new File([toneWav()], 'Riff in A minor.wav', { type: 'audio/wav' })
  const input = document.querySelector<HTMLInputElement>('[data-slot=add-song] input[type=file]')
  if (!input) throw new Error('no file input')
  await userEvent.upload(input, wav)
  await waitFor(
    () => expect(add.getByRole('img', { name: /^Waveform of Riff in A minor\.wav/ })).toBeVisible(),
    { timeout: 10_000 },
  )
  await expect(add.getByRole('button', { name: 'Start practising' })).not.toHaveAttribute(
    'aria-busy',
  )
  await expect(add.getByText('Riff in A minor.wav')).toBeVisible()
  await expect(add.getByLabelText('Title')).toHaveValue('Riff in A minor')
  await expect(add.getByPlaceholderText('Who plays it')).toBeVisible()
  await expect(add.getByRole('button', { name: 'Remove file' })).toBeVisible()
}
export const FileSelected: Story = { render: page(), play: playFileSelected }

// Browsers without MediaRecorder (Playwright's WebKit) get the unsupported note instead.
const canRecord = () =>
  typeof MediaRecorder === 'function' && typeof navigator.mediaDevices?.getUserMedia === 'function'

// The Record tab never draws over the analysis choice: its rows start below the panel at any width.
const playRecord: Story['play'] = async () => {
  const add = await dialog()
  await expect(
    canRecord()
      ? add.getByRole('button', { name: 'Allow microphone' })
      : add.getByText(/Recording isn't available in this browser/),
  ).toBeVisible()
  const panel = document.querySelector('[data-record]') as HTMLElement
  const analysis = add.getByRole('radio', { name: /^Full/ })
  // Add song asks for no part (29 §6).
  await expect(add.queryByText('Your part')).toBeNull()
  await expect(analysis.getBoundingClientRect().top).toBeGreaterThan(
    panel.getBoundingClientRect().bottom,
  )
  await userEvent.click(add.getByRole('button', { name: 'Use this recording' }))
  await appears(await add.findByText('Record a take first, then use it.'))
}
export const RecordTab: Story = { render: page(ME, 'record'), play: playRecord }

// No recording in this browser: the note points to the other two ways in.
export const RecordUnsupported: Story = {
  render: page(ME, 'record'),
  beforeEach: () => {
    const original = Object.getOwnPropertyDescriptor(window, 'MediaRecorder')
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined })
    return () => {
      if (original) Object.defineProperty(window, 'MediaRecorder', original)
    }
  },
  play: async () => {
    const add = await dialog()
    await expect(add.getByText(/Recording isn't available in this browser/)).toBeVisible()
    await userEvent.click(add.getByRole('button', { name: 'Paste a link' }))
    await expect(add.getByRole('tab', { name: 'Link' })).toHaveAttribute('aria-selected', 'true')
  },
}

// A link that is already in the library (27 §5.6 import.duplicate): the server says which song it
// is before anything is downloaded; a different link clears the notice.
const answering = (body: unknown) => () => {
  const original = window.fetch
  window.fetch = async (input, init) => {
    const { url } = new Request(input, init)
    if (!url.endsWith('/v1/songs/import-url')) return original(input, init)
    return Response.json(body, { status: 202 })
  }
  return () => {
    window.fetch = original
  }
}
export const LinkDuplicate: Story = {
  render: page(ME, 'link'),
  beforeEach: answering({ duplicate_of_song_id: LIBRARY[0]?.id }),
  play: async () => {
    const add = await dialog()
    const field = add.getByLabelText('Link to a video or song')
    await userEvent.type(field, 'https://youtu.be/abcdefghijk')
    await userEvent.click(add.getByRole('button', { name: 'Add and analyse' }))
    await appears(await add.findByText('You already have this song.'))
    await expect(add.getByRole('link', { name: 'Open it' })).toHaveAttribute(
      'href',
      `/songs/${LIBRARY[0]?.id}/practice`,
    )
    const anyway = add.getByRole('button', { name: 'Add anyway' })
    await waitFor(() => expect(anyway).toHaveFocus())
    await userEvent.type(field, '2')
    await expect(add.queryByText('You already have this song.')).toBeNull()
  },
}

// Closing with a take that was never added asks first (27 §3.6); a look at another tab keeps it.
const microphone = () => {
  if (!canRecord()) return
  const media = navigator.mediaDevices
  const original = media.getUserMedia.bind(media)
  const context = new AudioContext()
  const sound = context.createOscillator()
  const out = context.createMediaStreamDestination()
  sound.connect(out)
  sound.start()
  media.getUserMedia = async () => out.stream.clone()
  return () => {
    media.getUserMedia = original
    void context.close()
  }
}
export const TakeNotSaved: Story = {
  render: page(ME, 'record'),
  beforeEach: microphone,
  play: async () => {
    const add = await dialog()
    if (!canRecord()) return
    await userEvent.click(add.getByRole('button', { name: 'Allow microphone' }))
    await userEvent.click(await add.findByRole('switch', { name: 'Count-in' }, LAZY))
    await userEvent.click(add.getByRole('button', { name: 'Record' }))
    await userEvent.click(await add.findByRole('button', { name: 'Stop recording' }, LAZY))
    await add.findByRole('button', { name: 'Record again' }, LAZY)

    await userEvent.click(add.getByRole('tab', { name: 'Link' }))
    await userEvent.click(add.getByRole('tab', { name: 'Record' }))
    await expect(add.getByRole('button', { name: 'Record again' })).toBeVisible()

    await userEvent.click(add.getByRole('button', { name: 'Cancel' }))
    const ask = await within(document.body).findByRole('alertdialog', {
      name: 'Discard this recording?',
    })
    await waitFor(() => expect(ask).toBeVisible())
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep it' }))
    await waitFor(() => expect(within(document.body).queryByRole('alertdialog')).toBeNull())
    await expect(add.getByRole('button', { name: 'Record again' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await within(document.body).findByRole('alertdialog')
  },
}

// "Works best with" (27 §3.6): a disclosure in the footer; G4 checks its place with the owner.
export const WorksBest: Story = {
  render: page(),
  play: async () => {
    const add = await dialog()
    await userEvent.click(add.getByRole('button', { name: 'What works best?' }))
    const note = await within(document.body).findByText(/Works best with studio recordings/)
    await waitFor(() => expect(note).toBeVisible())
  },
}

const file = new File([new Uint8Array(3_800_000)], 'Riff in A minor.mp3', { type: 'audio/mpeg' })
const PEAKS = Array.from({ length: 400 }, (_, i) =>
  Math.max(0.05, 0.85 * Math.exp(-4 * ((i % 25) / 25))),
)
const decoded = (patch: Partial<PickedFile> = {}): PickedFile => ({
  file,
  status: 'ready',
  sha256: 'a'.repeat(64),
  audio: {
    kind: 'decoded',
    stats: { durationS: 222, peaks: PEAKS, rmsDb: -18, clippedFraction: 0, silentFraction: 0.05 },
  },
  issues: [],
  unreadable: false,
  ...patch,
})

const row = (picked: PickedFile) => () => (
  <AppStory>
    <div className="max-w-xl p-6">
      <FileRow picked={picked} onRemove={() => undefined} onImportAnyway={() => undefined} />
    </div>
  </AppStory>
)

export const FileReading: Story = {
  render: row({ file, status: 'reading', issues: [], unreadable: false }),
}
export const FileReady: Story = { render: row(decoded()) }
// Checks that don't block are a glyph and words each, never a tinted badge.
const playWarnings: Story['play'] = async ({ canvasElement }) => {
  const checks = within(within(canvasElement).getByRole('list', { name: 'File checks' }))
  await expect(checks.getAllByRole('listitem')).toHaveLength(2)
  await expect(checks.getByText(/very quiet/)).toBeVisible()
  await expect(canvasElement.querySelector('[data-slot=badge]')).toBeNull()
}
export const FileWarnings: Story = {
  render: row(decoded({ issues: [{ kind: 'quiet' }, { kind: 'clipping' }] })),
  play: playWarnings,
}
export const FilePreviewAfterUpload: Story = {
  render: row(decoded({ audio: { kind: 'needs_upload', durationS: 95 } })),
}
export const FileDuplicate: Story = {
  render: row(decoded({ duplicateOf: '00000000-0000-4000-8000-000000000001' })),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('You already have this song.')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Open it' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Add anyway' })).toBeVisible()
  },
}
// A file that can't be used says why, what works, and offers another file.
const playBlocked: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(canvas.getByRole('alert')).toHaveTextContent(/MP3, M4A, WAV/)
  await expect(canvas.getByRole('button', { name: 'Choose another file' })).toBeVisible()
}
export const FileTooLong: Story = {
  render: row(decoded({ issues: [{ kind: 'too_long', durationS: 1500 }] })),
  play: playBlocked,
}
export const FileUnreadable: Story = {
  render: row({
    file,
    status: 'ready',
    audio: { kind: 'unreadable' },
    issues: [],
    unreadable: true,
  }),
  play: playBlocked,
}
