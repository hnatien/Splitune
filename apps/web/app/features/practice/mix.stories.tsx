import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { m } from '@/lib/i18n'
import { AppStory } from '../../../.storybook/app.tsx'
import { useMixerPrefs } from './mixer-prefs'
import type { PracticeSearch } from './practice-context'
import { PracticePage } from './practice-page'
import { usePracticeUi } from './practice-store'
import {
  ALL,
  coarse,
  type Patch,
  SIX_STEMS,
  SONG_ID,
  seed,
  TWO_STEMS,
  tone,
} from './practice-story-data'

// The Mix dialog (12 §1.1, 27 §3.7.4; docs/research/loop-mix-dialogs.md) with every stem: at
// 1280 × 800 every control in view and nothing scrolls, at 768 and on a phone (the whole screen),
// in Dark and Light and with increased contrast.
const VIEWPORTS = {
  desktop1280: {
    name: 'Desktop 1280',
    styles: { width: '1280px', height: '800px' },
    type: 'desktop',
  },
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
}
const meta = {
  title: 'Screens/Practice Mix',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  globals: { viewport: { value: 'desktop1280' } },
  beforeEach: () => {
    useMixerPrefs.setState({ defaults: {}, clickDb: 0 })
    usePracticeUi.setState({ hearChords: false })
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const DESKTOP = { viewport: { value: 'desktop1280' } }
const TABLET = { viewport: { value: 'tablet768' } }
const PHONE = { viewport: { value: 'phone375' } }

const mixTab =
  (patch: Patch = {}, search: PracticeSearch = { tab: 'mix' }) =>
  () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL, patch)}>
      <PracticePage songId={SONG_ID} search={search} fetchAudio={tone} />
    </AppStory>
  )

/** The transport's Mix (X), behind the dialog. */
const mixButton = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getByRole('toolbar', { name: 'Playback' })
    .querySelector<HTMLElement>('[aria-keyshortcuts="X"]') as HTMLElement

/** `?tab=mix` opens the Mix dialog (27 §3.7.1). It is a layer of its own, so it is found in the
 * document; with stems, once they play through the mixer, its presets are there. */
const mixDialog = async (canvasElement: HTMLElement, { presets = true } = {}) => {
  const canvas = within(canvasElement)
  await waitFor(
    () =>
      expect(
        within(canvasElement.ownerDocument.body).getAllByRole('button', { name: 'Play' })[0],
      ).toBeEnabled(),
    {
      timeout: 20_000,
    },
  )
  const element = (await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: 'Mix' },
    { timeout: 20_000 },
  )) as HTMLElement
  const panel = within(element)
  if (presets) {
    await panel.findByRole('radiogroup', { name: 'Start from' }, { timeout: 20_000 })
  }
  return { canvas, panel, element }
}

const summaryOf = (element: HTMLElement) =>
  element.querySelector('[data-slot=tool-summary]')?.textContent ?? ''

/** Nothing scrolls sideways; at 1280 × 800 nothing scrolls down either (owner's review). */
const fits = (element: HTMLElement, { down }: { down: boolean }) => {
  const body = element.querySelector('[data-slot=tool-body]') as HTMLElement
  expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth)
  if (down) expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight)
}

const rowNames = (panel: HTMLElement) =>
  [...panel.querySelectorAll('[data-slot=stem-row]')].map(
    (row) => row.querySelector('.truncate')?.textContent,
  )

/** Six stems at 1280 × 800: your part first and badged, then vocals, bass, drums, piano (Rough)
 * and other; every control in view, nothing scrolls, and Play is the one filled button. */
export const SixStems: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    fits(element, { down: true })
    expect(rowNames(element)).toEqual(['Guitar', 'Vocals', 'Bass', 'Drums', 'Piano', 'Other'])
    const first = element.querySelector('[data-slot=stem-row]') as HTMLElement
    await expect(within(first).getByText('Your part')).toBeVisible()
    await expect(panel.getAllByRole('radio')).toHaveLength(4)
    await expect(panel.getByRole('radio', { name: /^Rhythm only/ })).toBeVisible()
    const piano = [...element.querySelectorAll('[data-slot=stem-row]')][4] as HTMLElement
    await expect(within(piano).getByText('Rough')).toBeVisible()
    for (const toggle of element.querySelectorAll('[data-slot=stem-ms]')) {
      const box = toggle.getBoundingClientRect()
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
    }
    await expect(panel.getByRole('textbox', { name: 'Click volume' })).toBeVisible()
    await expect(panel.getByRole('switch', { name: 'Hear the chords' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Done' })).toBeVisible()
    expect(element.querySelectorAll('[data-variant=primary]')).toHaveLength(1)
  },
}
export const SixStemsLight: Story = { ...SixStems, globals: { ...DESKTOP, appearance: 'light' } }
export const SixStemsIncreasedContrast: Story = {
  ...SixStems,
  globals: { ...DESKTOP, contrast: 'more' },
}
export const SixStemsLightIncreasedContrast: Story = {
  ...SixStems,
  globals: { ...DESKTOP, appearance: 'light', contrast: 'more' },
}
export const SixStemsAt1440: Story = {
  ...SixStems,
  globals: { viewport: { value: 'desktop1440' } },
}

/** The fixture's run (guitar, drums, other): no bass, so no Rhythm only; the drums are Rough. */
export const RoughStemNoRhythm: Story = {
  render: mixTab(),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    expect(rowNames(element)).toEqual(['Guitar', 'Drums', 'Other'])
    await expect(panel.queryByRole('radio', { name: /^Rhythm only/ })).toBeNull()
    const drums = [...element.querySelectorAll('[data-slot=stem-row]')][1] as HTMLElement
    await expect(within(drums).getByText('Rough')).toBeVisible()
    await expect(
      within(drums).getByText(/may contain bits of other instruments/, { selector: '.sr-only' }),
    ).toBeInTheDocument()
  },
}
export const RoughStemNoRhythmLight: Story = {
  ...RoughStemNoRhythm,
  globals: { ...DESKTOP, appearance: 'light' },
}

/** Before s40a, or a run with only the target: your part and the Band (the mix-minus). */
export const TwoStemsFallback: Story = {
  render: mixTab({ stems: TWO_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    expect(rowNames(element)).toEqual(['Guitar', 'Band'])
    await expect(panel.getAllByRole('radio')).toHaveLength(3)
    // The Band is the mix-minus: no Rhythm only without bass and drums of their own.
    await expect(panel.queryByRole('radio', { name: /^Rhythm only/ })).toBeNull()
  },
}
export const TwoStemsFallbackLight: Story = {
  ...TwoStemsFallback,
  globals: { ...DESKTOP, appearance: 'light' },
}

const readout = (row: HTMLElement) => row.querySelector('[data-slot=stem-readout]')

/** Solo: Solo pressed, "solo" in the readout, the other rows "Not heard" and dimmed; the head says
 * it is the learner's own mix. */
export const Soloed: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Solo Bass' }))
    await expect(panel.getByRole('button', { name: 'Solo Bass' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const rows = [...element.querySelectorAll<HTMLElement>('[data-slot=stem-row]')]
    await expect(readout(rows[2] as HTMLElement)).toHaveTextContent(/· solo$/)
    // Every other stem says it isn't heard and dims: solo reads by more than the pressed button.
    await expect(readout(rows[0] as HTMLElement)).toHaveTextContent('Not heard')
    expect(rows.map((row) => row.getAttribute('data-heard'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
    ])
    await waitFor(() => expect(summaryOf(element)).toBe('Your mix'))
  },
}
export const SoloedLight: Story = { ...Soloed, globals: { ...DESKTOP, appearance: 'light' } }

/** Muted: "muted" right after the fader; Reset mix brings the preset back. */
export const Muted: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    const before = summaryOf(element)
    await userEvent.click(panel.getByRole('button', { name: 'Mute Guitar' }))
    const guitar = element.querySelector<HTMLElement>('[data-slot=stem-row]') as HTMLElement
    await expect(readout(guitar)).toHaveTextContent('muted')
    // The readout sits right after its fader whatever it says.
    const fader = guitar.querySelector('[data-slot=slider]') as HTMLElement
    const gap =
      (readout(guitar) as HTMLElement).getBoundingClientRect().left -
      fader.getBoundingClientRect().right
    expect(gap).toBeLessThanOrEqual(16)
    await userEvent.click(panel.getByRole('button', { name: 'Reset mix' }))
    await expect(panel.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await waitFor(() => expect(summaryOf(element)).toBe(before))
  },
}
export const MutedLight: Story = { ...Muted, globals: { ...DESKTOP, appearance: 'light' } }

/** Rhythm only: bass and drums, the rest muted; the head and the transport's Mix name it. */
export const RhythmOnly: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    await userEvent.click(panel.getByRole('radio', { name: /^Rhythm only/ }))
    await expect(panel.getByRole('radio', { name: /^Rhythm only/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    for (const name of ['Guitar', 'Vocals', 'Piano', 'Other']) {
      await expect(panel.getByRole('button', { name: `Mute ${name}` })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    }
    await expect(panel.getByRole('button', { name: 'Mute Bass' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await waitFor(() => expect(summaryOf(element)).toBe('Rhythm only'))
    await expect(mixButton(canvasElement)).toHaveTextContent(/Rhythm only/)
  },
}
export const RhythmOnlyLight: Story = {
  ...RhythmOnly,
  globals: { ...DESKTOP, appearance: 'light' },
}

/** Helpers: Click volume steps in place; Hear the chords switches the chord synth on. */
export const Helpers: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixDialog(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Click louder' }))
    await waitFor(() => expect(useMixerPrefs.getState().clickDb).toBe(1))
    await expect(panel.getByRole('textbox', { name: 'Click volume' })).toHaveValue('1')
    const chords = panel.getByRole('switch', { name: 'Hear the chords' })
    await expect(chords).toHaveAccessibleDescription('A soft synth plays what we transcribed')
    await userEvent.click(chords)
    await expect(chords).toBeChecked()
    await expect(usePracticeUi.getState().hearChords).toBe(true)
  },
}
export const HelpersLight: Story = { ...Helpers, globals: { ...DESKTOP, appearance: 'light' } }

/** The guitar level in this device's guitar default. */
const GUITAR = 'guitar'
const guitarDefault = () => useMixerPrefs.getState().defaults[GUITAR]?.[GUITAR]

/** "Use as default for guitar": the mix becomes this device's start for guitar songs. */
export const UseAsDefault: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixDialog(canvasElement)
    await userEvent.click(panel.getByRole('radio', { name: /^Minus-one/ }))
    await userEvent.click(panel.getByRole('button', { name: 'Use as default for guitar' }))
    await expect(guitarDefault()?.muted).toBe(true)
  },
}

/** The stems were removed: the dialog says so with the expired glyph and keeps the helpers. */
export const StemsExpired: Story = {
  render: mixTab({ stemsPurged: true }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement, { presets: false })
    const status = await panel.findByText(m['practice.stems_expired']())
    await expect(status.closest('[data-slot=status]')).toHaveAttribute('data-kind', 'expired')
    await expect(panel.queryByRole('radiogroup', { name: 'Start from' })).toBeNull()
    await expect(panel.getByRole('textbox', { name: 'Click volume' })).toBeVisible()
    await expect(summaryOf(element)).toBe(m['practice.mix_summary_none']())
  },
}
export const StemsExpiredLight: Story = {
  ...StemsExpired,
  globals: { ...DESKTOP, appearance: 'light' },
}

/** The learner changes the mix while the song plays: Play in the foot, a fader by keys, and the
 * song keeps playing; Esc closes the dialog and focus goes back to Mix in the transport. */
export const ListenWhileMixing: Story = {
  render: mixTab({ stems: SIX_STEMS }, {}),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    const mix = mixButton(canvasElement)
    await userEvent.click(mix)
    const { panel, element } = await mixDialog(canvasElement)
    const listen = within(panel.getByRole('group', { name: m['practice.listen']() }))
    await userEvent.click(listen.getByRole('button', { name: 'Play' }))
    await listen.findByRole('button', { name: 'Pause' })
    const fader = panel.getByRole('slider', { name: 'Volume Drums' })
    fader.focus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await expect(fader).toHaveAttribute('aria-valuenow', '-8')
    await expect(listen.getByRole('button', { name: 'Pause' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(element).not.toBeInTheDocument())
    await waitFor(() => expect(mix).toHaveFocus())
  },
}
export const ListenWhileMixingLight: Story = {
  ...ListenWhileMixing,
  globals: { ...DESKTOP, appearance: 'light' },
}

/** A tablet: the presets and the helpers over the stems, the body scrolling down only. */
export const Tablet: Story = {
  beforeEach: () => coarse({ '(orientation: landscape)': false }),
  render: mixTab({ stems: SIX_STEMS }),
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixDialog(canvasElement)
    fits(element, { down: false })
    await expect(panel.getByRole('button', { name: 'Solo Bass' })).toBeVisible()
  },
}
export const TabletLight: Story = { ...Tablet, globals: { ...TABLET, appearance: 'light' } }

// The phone layout as its feature queries report it: portrait, ≤ 640 wide.
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })

/** The phone's Mix: the whole screen; presets as rows with their glosses, then every stem with its
 * fader, its level and Mute and Solo; Play and Done stay at the foot. */
export const PhoneMix: Story = {
  beforeEach: phone,
  render: mixTab({ stems: SIX_STEMS }, {}),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await waitFor(
      () => expect(within(canvasElement).getByRole('button', { name: 'Play' })).toBeEnabled(),
      { timeout: 20_000 },
    )
    await userEvent.click(mixButton(canvasElement))
    const { panel, element } = await mixDialog(canvasElement)
    fits(element, { down: false })
    expect(Math.round(element.getBoundingClientRect().width)).toBe(375)
    await expect(panel.getByRole('radio', { name: /^Rhythm only/ })).toBeVisible()
    expect(rowNames(element)).toEqual(['Guitar', 'Vocals', 'Bass', 'Drums', 'Piano', 'Other'])
    const mute = panel.getByRole('button', { name: 'Mute Drums' })
    const box = mute.getBoundingClientRect()
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await userEvent.click(mute)
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(panel.getByRole('radio', { name: /^Minus-one/ }))
    const done = panel.getByRole('button', { name: 'Done' })
    expect(done.getBoundingClientRect().bottom).toBeLessThanOrEqual(812)
  },
}
export const PhoneMixLight: Story = { ...PhoneMix, globals: { ...PHONE, appearance: 'light' } }
export const PhoneMixIncreasedContrast: Story = {
  ...PhoneMix,
  globals: { ...PHONE, contrast: 'more' },
}

/** A two-channel song on a phone: no Rhythm only, Minus-one turns the part down. */
export const PhoneMixFallback: Story = {
  beforeEach: phone,
  render: mixTab({ stems: TWO_STEMS }),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const { panel } = await mixDialog(canvasElement)
    await expect(panel.queryByRole('radio', { name: /^Rhythm only/ })).toBeNull()
    await userEvent.click(panel.getByRole('radio', { name: /^Minus-one/ }))
    await expect(panel.getByRole('radio', { name: /^Minus-one/ })).toBeChecked()
  },
}
