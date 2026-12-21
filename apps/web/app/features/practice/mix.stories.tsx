import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { m } from '@/lib/i18n'
import { AppStory } from '../../../.storybook/app.tsx'
import { useMixerPrefs } from './mixer-prefs'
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

// The Mix tab with every stem (27 §3.7.4, Practice-Mix.dc.html; s40b) and the phone mini-mixer
// (27 §3.7.2, Phone-Tools), at 1440 and 1180, in Dark and Light and with increased contrast.
const VIEWPORTS = {
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  desktop1180: {
    name: 'Desktop 1180',
    styles: { width: '1180px', height: '820px' },
    type: 'desktop',
  },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
}
const meta = {
  title: 'Screens/Practice Mix',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  beforeEach: () => {
    useMixerPrefs.setState({ defaults: {}, clickDb: 0 })
    usePracticeUi.setState({ hearChords: false })
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const mixTab =
  (patch: Patch = {}) =>
  () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL, patch)}>
      <PracticePage songId={SONG_ID} search={{ tab: 'mix' }} fetchAudio={tone} />
    </AppStory>
  )

/** `?tab=mix` opens the panel on Mix (27 §3.7.1): the transport's Mix (X) shows it open. */
const openTools = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
    timeout: 20_000,
  })
  const tools = canvas
    .getByRole('toolbar', { name: 'Playback' })
    .querySelector<HTMLElement>('[aria-keyshortcuts="X"]')
  if (!tools) throw new Error('No Mix in the transport')
  await expect(tools).toHaveAttribute('aria-pressed', 'true')
}

/** The Mix drawer's panel once the stems play through the mixer. The drawer is a layer of its
 * own (12 §1.1), so it is found in the document, not inside the screen. */
const mixPanel = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await openTools(canvasElement)
  const panel = await within(canvasElement.ownerDocument.body).findByRole('tabpanel', undefined, {
    timeout: 20_000,
  })
  await within(panel).findByRole('radiogroup', { name: 'Mix' }, { timeout: 20_000 })
  return { canvas, panel: within(panel), element: panel }
}

const rowNames = (panel: HTMLElement) =>
  [...panel.querySelectorAll('[data-slot=stem-row]')].map(
    (row) => row.querySelector('.truncate')?.textContent,
  )

/** Six stems: your part first and badged, then vocals, bass, drums, piano (Rough) and other. */
export const SixStems: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixPanel(canvasElement)
    expect(rowNames(element)).toEqual(['Guitar', 'Vocals', 'Bass', 'Drums', 'Piano', 'Other'])
    const first = element.querySelector('[data-slot=stem-row]') as HTMLElement
    await expect(within(first).getByText('Your part')).toBeVisible()
    await expect(panel.getAllByRole('radio')).toHaveLength(4)
    await expect(panel.getByRole('radio', { name: /^Rhythm only/ })).toBeVisible()
    await expect(panel.queryByText('Band')).toBeNull()
    const piano = [...element.querySelectorAll('[data-slot=stem-row]')][4] as HTMLElement
    await expect(within(piano).getByText('Rough')).toBeVisible()
    for (const row of element.querySelectorAll('[data-slot=stem-ms]')) {
      const box = row.getBoundingClientRect()
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
    }
  },
}

export const SixStemsAt1440: Story = {
  ...SixStems,
  globals: { viewport: { value: 'desktop1440' } },
}
export const SixStemsAt1180: Story = {
  ...SixStems,
  globals: { viewport: { value: 'desktop1180' } },
}
export const SixStemsLight: Story = { ...SixStems, globals: { appearance: 'light' } }
export const SixStemsIncreasedContrast: Story = { ...SixStems, globals: { contrast: 'more' } }
export const SixStemsLightIncreasedContrast: Story = {
  ...SixStems,
  globals: { appearance: 'light', contrast: 'more' },
}

/** The fixture's run (guitar, drums, other): no bass, so no Rhythm only; the drums are Rough. */
export const RoughStemNoRhythm: Story = {
  render: mixTab(),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixPanel(canvasElement)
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
  globals: { appearance: 'light' },
}

/** Before s40a, or a run with only the target: your part and the Band (the mix-minus). */
export const TwoStemsFallback: Story = {
  render: mixTab({ stems: TWO_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixPanel(canvasElement)
    expect(rowNames(element)).toEqual(['Guitar', 'Band'])
    await expect(panel.getAllByRole('radio')).toHaveLength(3)
    // The Band is the mix-minus: no Rhythm only without bass and drums of their own.
    await expect(panel.queryByRole('radio', { name: /^Rhythm only/ })).toBeNull()
  },
}
export const TwoStemsFallbackLight: Story = {
  ...TwoStemsFallback,
  globals: { appearance: 'light' },
}

/** Solo: S filled, "solo" in the readout and its name, the other rows "Not heard" and dimmed; the
 * tab gets its changed-mix dot. */
export const Soloed: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel, element } = await mixPanel(canvasElement)
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole('tab', { name: /Mix changed/ }),
    ).toBeNull()
    await userEvent.click(panel.getByRole('button', { name: 'Solo Bass' }))
    await expect(panel.getByRole('button', { name: 'Solo Bass' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(panel.getByRole('button', { name: /^Volume Bass: .+ · solo$/ })).toBeVisible()
    // Every other stem says it isn't heard and dims: solo reads by more than the filled S.
    await expect(panel.getByRole('button', { name: 'Volume Guitar: Not heard' })).toBeVisible()
    const rows = [...element.querySelectorAll<HTMLElement>('[data-slot=stem-row]')]
    expect(rows.map((row) => row.getAttribute('data-heard'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
    ])
    await expect(
      within(canvasElement.ownerDocument.body).getByRole('tab', { name: /Mix changed/ }),
    ).toBeVisible()
  },
}
export const SoloedLight: Story = { ...Soloed, globals: { appearance: 'light' } }

/** Muted (M or the key M): "muted" in the readout; Reset mix brings the default back. */
export const Muted: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixPanel(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Mute Guitar' }))
    await expect(panel.getByRole('button', { name: 'Volume Guitar: muted' })).toHaveTextContent(
      'muted',
    )
    await userEvent.click(panel.getByRole('button', { name: 'Reset mix' }))
    await expect(panel.getByRole('button', { name: 'Mute Guitar' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole('tab', { name: /Mix changed/ }),
    ).toBeNull()
  },
}
export const MutedLight: Story = { ...Muted, globals: { appearance: 'light' } }

/** Rhythm only: bass and drums, the rest muted; the dock's pill names it. */
export const RhythmOnly: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas, panel } = await mixPanel(canvasElement)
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
    // The transport's Mix names the mix in play as its value ("Mix · Rhythm only", brief §3).
    await expect(
      canvas
        .getByRole('toolbar', { name: 'Playback' })
        .querySelector<HTMLElement>('[aria-keyshortcuts="X"]'),
    ).toHaveTextContent(/Rhythm only/)
  },
}
export const RhythmOnlyLight: Story = {
  ...RhythmOnly,
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
}

/** Helpers: the click's level opens a stepper; Hear the chords switches the chord synth on. */
export const Helpers: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixPanel(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(panel.getByRole('button', { name: 'Click level: 0 dB' }))
    await userEvent.click(await body.findByRole('button', { name: 'Louder Click' }))
    await waitFor(() => expect(useMixerPrefs.getState().clickDb).toBe(1))
    await userEvent.keyboard('{Escape}')
    const chords = panel.getByRole('switch', { name: 'Hear the chords' })
    await expect(chords).toHaveAccessibleDescription('A soft synth plays what we transcribed')
    await userEvent.click(chords)
    await expect(chords).toBeChecked()
    await expect(usePracticeUi.getState().hearChords).toBe(true)
  },
}
/** Hear the chords on: the chord synth loads and plays with the song (none in the story runner). */
export const HearChordsOn: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixPanel(canvasElement)
    const chords = panel.getByRole('switch', { name: 'Hear the chords' })
    await userEvent.click(chords)
    await expect(chords).toBeChecked()
  },
}
export const HearChordsOnLight: Story = { ...HearChordsOn, globals: { appearance: 'light' } }

/** The guitar level in this device's guitar default. */
const GUITAR = 'guitar'
const guitarDefault = () => useMixerPrefs.getState().defaults[GUITAR]?.[GUITAR]

/** "Use as default for guitar": the mix becomes this device's start for guitar songs. */
export const UseAsDefault: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixPanel(canvasElement)
    await userEvent.click(panel.getByRole('radio', { name: /^Minus-one/ }))
    await expect(
      within(canvasElement.ownerDocument.body).getByRole('tab', { name: /Mix changed/ }),
    ).toBeVisible()
    await userEvent.click(panel.getByRole('button', { name: 'Use as default for guitar' }))
    await expect(guitarDefault()?.muted).toBe(true)
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).queryByRole('tab', { name: /Mix changed/ }),
      ).toBeNull(),
    )
  },
}

/** The stems were removed: the tab says so with the expired glyph and keeps the helpers and the
 * master volume, which don't need them. */
export const StemsExpired: Story = {
  render: mixTab({ stemsPurged: true }),
  play: async ({ canvasElement }) => {
    await openTools(canvasElement)
    const panel = within(
      await within(canvasElement.ownerDocument.body).findByRole('tabpanel', undefined, {
        timeout: 20_000,
      }),
    )
    const status = await panel.findByText(m['practice.stems_expired']())
    await expect(status.closest('[data-slot=status]')).toHaveAttribute('data-kind', 'expired')
    await expect(panel.queryByRole('radiogroup', { name: 'Mix' })).toBeNull()
    await expect(panel.queryByText(m['practice.mix_wait']())).toBeNull()
    await expect(panel.getByRole('switch', { name: 'Click' })).toBeVisible()
  },
}
export const StemsExpiredLight: Story = { ...StemsExpired, globals: { appearance: 'light' } }

/** The master volume (this device) in the tab: mute and a fader, so every layout reaches it. */
export const MasterVolume: Story = {
  render: mixTab({ stems: SIX_STEMS }),
  play: async ({ canvasElement }) => {
    const { panel } = await mixPanel(canvasElement)
    const volume = panel.getByRole('slider', { name: 'Volume' })
    await expect(volume).toBeVisible()
    const mute = panel.getByRole('button', { name: m['practice.mute']() })
    await userEvent.click(mute)
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await expect(volume).toHaveAttribute('aria-valuenow', '0')
    await userEvent.click(mute)
    await expect(volume).not.toHaveAttribute('aria-valuenow', '0')
  },
}
export const MasterVolumeLight: Story = { ...MasterVolume, globals: { appearance: 'light' } }

/** A tablet (768, touch): the tools are a drawer between the top bar and the transport, so the
 * transport's loop and speed stay in reach while the mixer is open. */
export const TabletDrawer: Story = {
  beforeEach: () => coarse({ '(orientation: landscape)': false }),
  render: mixTab({ stems: SIX_STEMS }),
  globals: { viewport: { value: 'tablet768' } },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await openTools(canvasElement)
    const sheet = await body.findByRole('dialog', { name: m['practice.tools_label']() })
    await within(sheet).findByRole('radiogroup', { name: 'Mix' }, { timeout: 20_000 })
    const transport = within(canvasElement).getByRole('toolbar', { name: 'Playback' })
    // Once the sheet has slid in, it stops above the transport.
    await waitFor(() =>
      expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        transport.getBoundingClientRect().top + 2,
      ),
    )
    await expect(within(sheet).getByRole('button', { name: 'Solo Bass' })).toBeVisible()
  },
}
export const TabletDrawerLight: Story = {
  ...TabletDrawer,
  globals: { appearance: 'light', viewport: { value: 'tablet768' } },
}

// The phone layout as its feature queries report it: portrait, ≤ 640 wide.
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })

/** Mix (X) on a phone: the drawer rises on Mix to just under the top bar (12 §1.1), the whole
 * mixer in one column. */
const openPhoneMix = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
    timeout: 20_000,
  })
  await userEvent.click(
    canvas
      .getByRole('toolbar', { name: 'Playback' })
      .querySelector<HTMLElement>('[aria-keyshortcuts="X"]') as HTMLElement,
  )
  const body = within(canvasElement.ownerDocument.body)
  const sheet = await body.findByRole('dialog', { name: m['practice.tools_label']() })
  await expect(within(sheet).getByRole('tab', { name: /^Mix/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await within(sheet).findByRole('radiogroup', { name: 'Mix' }, { timeout: 20_000 })
  return { sheet: within(sheet), element: sheet }
}

const phoneScreen =
  (patch: Patch = {}) =>
  () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL, patch)}>
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={tone} />
    </AppStory>
  )

/** The phone's Mix: presets as rows with their glosses, then every stem with its fader on a line
 * of its own and M and S as 48 px targets, then the volume and the click. The sheet stops above
 * the transport, so play and the loop stay in reach. */
export const PhoneMix: Story = {
  beforeEach: phone,
  render: phoneScreen({ stems: SIX_STEMS }),
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    const { sheet, element } = await openPhoneMix(canvasElement)
    const transport = within(canvasElement).getByRole('toolbar', { name: 'Playback' })
    await waitFor(() =>
      expect(element.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        transport.getBoundingClientRect().top + 2,
      ),
    )
    await expect(sheet.getByRole('radio', { name: /^Rhythm only/ })).toBeVisible()
    expect(rowNames(element)).toEqual(['Guitar', 'Vocals', 'Bass', 'Drums', 'Piano', 'Other'])
    const mute = sheet.getByRole('button', { name: 'Mute Drums' })
    const box = mute.getBoundingClientRect()
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
    // The fader runs the row's width under the name, not squeezed beside M and S.
    const row = mute.closest('[data-slot=stem-row]') as HTMLElement
    const fader = within(row).getByRole('slider', { name: 'Volume Drums' })
    expect(fader.closest('[data-slot=slider]')?.getBoundingClientRect().width ?? 0).toBeGreaterThan(
      row.getBoundingClientRect().width / 2,
    )
    await userEvent.click(mute)
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await expect(sheet.getByRole('button', { name: 'Volume Drums: muted' })).toBeVisible()
    await userEvent.click(sheet.getByRole('radio', { name: /^Minus-one/ }))
    await expect(sheet.getByRole('switch', { name: 'Click' })).toBeInTheDocument()
    await expect(sheet.getByRole('slider', { name: 'Volume' })).toBeInTheDocument()
  },
}
export const PhoneMixLight: Story = {
  ...PhoneMix,
  globals: { appearance: 'light', viewport: { value: 'phone390' } },
}
export const PhoneMixIncreasedContrast: Story = {
  ...PhoneMix,
  globals: { contrast: 'more', viewport: { value: 'phone390' } },
}

/** A two-channel song on a phone: no Rhythm only, Minus-one turns the part down. */
export const PhoneMixFallback: Story = {
  beforeEach: phone,
  render: phoneScreen({ stems: TWO_STEMS }),
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    const { sheet } = await openPhoneMix(canvasElement)
    await expect(sheet.queryByRole('radio', { name: /^Rhythm only/ })).toBeNull()
    await userEvent.click(sheet.getByRole('radio', { name: /^Minus-one/ }))
    await expect(sheet.getByRole('radio', { name: /^Minus-one/ })).toBeChecked()
  },
}
