import type { DataExportState, WorkerStatus } from '@splitune/contracts'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, fireEvent, fn, spyOn, userEvent, waitFor, within } from 'storybook/test'
import type { z } from 'zod'
import { useDisplay, usePracticeDefaults } from '@/lib/display-store'
import { meQuery } from '@/lib/session'
import { DEFAULT_DISPLAY } from '@/ui/display'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { plansQuery } from '../billing/plans'
import { workerStatusQuery } from '../library/queries'
import { useKeys } from '../practice/keys-store'
import { ACTIONS } from '../practice/model/keymap'
import { AppShell } from '../shell/app-shell'
import { ME, PLANS } from '../story-fixtures'
import { DisplaySync } from '../system/display-sync'
import { AboutSettings } from './about-settings'
import { AccountSettings } from './account-settings'
import { DisplaySettings } from './display-settings'
import { KeyboardSettings } from './keyboard-settings'
import { type DeleteStep, exportStateQuery } from './privacy-settings'
import { SettingsDialog } from './settings-dialog'

// Settings (s47 direction §6, 27 §3.9): Account (Profile, Privacy, Sign out), Display & practice,
// Keyboard & pedal and About (Usage and Billing are in billing-settings.stories.tsx), as plain rows at the
// settings width: each state in Dark, each page on a phone, and Display in Light. The Privacy stories render Account
// (Privacy is one of its sections) and keep their ids for the visual matrix.
const meta = { title: 'Screens/Settings', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const DAYLIGHT = { appearance: 'light' }
const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const TABLET = { viewport: { value: 'tablet', isRotated: false } }

const shell = (
  section: string,
  children: React.ReactNode,
  seed?: (client: QueryClient) => void,
) => (
  <AppStory path={`/settings/${section}`} {...(seed ? { seed } : {})}>
    <AppShell me={ME}>
      <SettingsDialog onClosed={() => {}}>{children}</SettingsDialog>
    </AppShell>
  </AppStory>
)

/** Settings is a dialog, in a portal outside the story's canvas, once it has faded in. */
const settings = async () => {
  const dialog = await within(document.body).findByRole('dialog', { name: 'Settings' })
  await appears(dialog)
  return dialog
}

async function noSidewaysScroll() {
  const root = (await settings()).querySelector('[data-slot=settings-section]') as HTMLElement
  await waitFor(() => expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth))
}

/** The section list never pushes the page's h1 down: one line of tabs on phones. */
async function headingNearTop() {
  const heading = await within(await settings()).findByRole('heading', { level: 1 })
  await expect(heading.getBoundingClientRect().top + window.scrollY).toBeLessThan(200)
}

/** Display & practice (27 §3.9): the themes as pictures, then the music's sample over its settings. */
export const Display: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  beforeEach: () => () => useDisplay.setState(DEFAULT_DISPLAY),
  play: async () => {
    const canvas = within(await settings())
    // Each theme is a picture with its name; the chosen one has a check and its hint is above.
    const themes = within(await canvas.findByRole('radiogroup', { name: 'Theme' }))
    await expect(themes.getAllByRole('radio').map((theme) => theme.textContent)).toEqual([
      expect.stringContaining('Light'),
      expect.stringContaining('Follow my device'),
      expect.stringContaining('Dark'),
    ])
    await expect(themes.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await expect(canvas.getByText('Easy on the eyes in dim rooms.')).toBeVisible()
    await userEvent.click(themes.getByRole('radio', { name: 'Light' }))
    await waitFor(() => expect(useDisplay.getState().appearance).toBe('light'))
    await expect(themes.getByRole('radio', { name: 'Light' })).toBeChecked()
    await appears(await canvas.findByText('Best in a bright room or outdoors.'))
    // Where these are stored is said once, as words, not a green pill.
    await expect(canvas.getByText(/^Saved on this device/)).toBeVisible()
    await expect((await settings()).querySelector('[data-slot=badge]')).toBeNull()
    await expect(canvas.getByRole('switch', { name: 'Hyperlegible font' })).not.toBeChecked()
    await expect(canvas.getByRole('switch', { name: 'Left-handed' })).not.toBeChecked()
  },
}
/** Reading: the sample draws the music as its settings say, keeps its own height and still shows the
 * notes at the largest size. `DisplaySync` puts the store on <html>, as the app does. */
export const DisplaySample: Story = {
  render: () =>
    shell(
      'display',
      <>
        <DisplaySync />
        <DisplaySettings me={ME} />
      </>,
    ),
  beforeEach: () => () => {
    useDisplay.setState(DEFAULT_DISPLAY)
    usePracticeDefaults.getState().update({ showUncertainty: true, playhead: 'line' })
  },
  play: async () => {
    const canvas = within(await settings())
    const sample = await canvas.findByRole('img', { name: /^Sample at 100\s%$/ })
    sample.scrollIntoView()
    // Layout height: the dialog is still scaling in.
    const height = sample.offsetHeight
    const digit = within(sample).getAllByText('8')[0] as HTMLElement
    const digitPx = () => Number.parseFloat(getComputedStyle(digit).fontSize)
    const before = digitPx()
    await expect(sample.querySelectorAll('[data-slot=sample-unsure]')).toHaveLength(2)
    await userEvent.click(canvas.getByRole('switch', { name: 'Show uncertainty' }))
    await waitFor(() =>
      expect(sample.querySelectorAll('[data-slot=sample-unsure]')).toHaveLength(0),
    )
    // The chosen value is picked from the Select's list, which opens in its own portal.
    await userEvent.click(canvas.getByRole('combobox', { name: 'Playhead' }))
    await userEvent.click(await within(document.body).findByRole('option', { name: 'Bar' }))
    await waitFor(() => expect(sample.querySelector('[data-slot=sample-playhead]')).toBeNull())
    const slider = canvas.getByRole('slider', { name: 'Reading size' })
    slider.focus()
    await userEvent.keyboard('{End}')
    await waitFor(() => expect(sample).toHaveAccessibleName(/^Sample at 140\s%$/))
    await expect(useDisplay.getState().calibration).toBe(1.4)
    await waitFor(() => expect(digitPx()).toBeCloseTo(before * 1.4, 1))
    await userEvent.click(canvas.getByRole('combobox', { name: 'Where is your screen?' }))
    await userEvent.click(await within(document.body).findByRole('option', { name: 'Floor' }))
    await waitFor(() => expect(digitPx()).toBeGreaterThan(before * 2))
    await expect(sample.offsetHeight).toBe(height)
    await expect(digit.getBoundingClientRect().bottom).toBeLessThan(
      sample.getBoundingClientRect().bottom,
    )
  },
}
/** Light chosen, at rest: the visual baseline (a click would leave a "Saved" that fades). */
export const DisplayDaylight: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  globals: DAYLIGHT,
  beforeEach: () => {
    useDisplay.setState({ appearance: 'light' })
    return () => useDisplay.setState(DEFAULT_DISPLAY)
  },
}
/** Speed ladder (27 §3.9, D3): 'On for new loops' (off until the learner turns it on), then a
 * stepper for the clean passes that says what they do. */
export const DisplayLadderDefault: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  beforeEach: () => () =>
    usePracticeDefaults.getState().update({ ladderCleanPasses: 3, ladderNewLoops: false }),
  play: async () => {
    const canvas = within(await settings())
    await appears(await canvas.findByText(/^\+5\s% after 3 clean passes$/))
    await expect(canvas.getByText(/^Up to 100\s%$/)).toBeVisible()
    const newLoops = canvas.getByRole('switch', { name: 'On for new loops' })
    await expect(newLoops).not.toBeChecked()
    await userEvent.click(canvas.getByRole('button', { name: 'Fewer clean passes' }))
    await appears(await canvas.findByText(/^\+5\s% after 2 clean passes$/))
    await userEvent.click(newLoops)
    await waitFor(() => expect(usePracticeDefaults.getState().ladderNewLoops).toBe(true))
    await expect(usePracticeDefaults.getState().ladderCleanPasses).toBe(2)
  },
}
export const DisplayPhone: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  globals: PHONE,
  play: async () => {
    await noSidewaysScroll()
    await headingNearTop()
  },
}
/** A stored `stage` (26 §2, D2) has no choice: it shows Dark and the distance it raised. */
export const DisplayStage: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  globals: { appearance: 'stage', distance: 'stand' },
  beforeEach: () => {
    useDisplay.setState({ appearance: 'stage', distance: undefined })
    return () => useDisplay.setState(DEFAULT_DISPLAY)
  },
  play: async () => {
    const canvas = within(await settings())
    const themes = within(await canvas.findByRole('radiogroup', { name: 'Theme' }))
    await expect(themes.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await expect(canvas.getByRole('combobox', { name: 'Where is your screen?' })).toHaveTextContent(
      'Music stand',
    )
  },
}

type ExportState = z.infer<typeof DataExportState>

const NO_EXPORT: ExportState = {
  status: 'none',
  requested_at: null,
  ready_at: null,
  expires_at: null,
  url: null,
}
const IN_A_DAY = new Date(Date.now() + 86_400_000).toISOString()

const privacy =
  (
    state: ExportState | null,
    options: { worker?: boolean; dialog?: DeleteStep; me?: typeof ME } = {},
  ) =>
  () => {
    const me = options.me ?? ME
    return shell('account', <AccountSettings me={me} deleteDialog={options.dialog} />, (client) => {
      client.setQueryData(meQuery.queryKey, me)
      client.setQueryData(plansQuery.queryKey, PLANS)
      if (state) client.setQueryData(exportStateQuery(false).queryKey, state)
      const runner = { online: options.worker ?? true, last_heartbeat_at: null }
      const worker: z.infer<typeof WorkerStatus> = {
        online: runner.online,
        runners: { python: runner, node: runner },
      }
      client.setQueryData(workerStatusQuery.queryKey, worker)
    })
  }

/**
 * Account (27 §3.9): who is signed in with Sign out beside them, the profile, then Privacy and
 * data with the permanent action last; Billing is its own section.
 */
export const Account: Story = {
  render: privacy(NO_EXPORT),
  play: async () => {
    const canvas = within(await settings())
    await appears(await canvas.findByRole('heading', { level: 1, name: 'Account' }))
    await expect(canvas.getByLabelText('What should Splitune call you?')).toHaveValue('Ana')
    // The username can't be changed here, so it is a line under the name, not a field.
    await expect(canvas.getByText('You sign in as Ana')).toBeVisible()
    await expect(canvas.queryByRole('textbox', { name: 'Username' })).toBeNull()
    // The menu is the compact Select: its value and a chevron, with no field edge.
    const instrument = canvas.getByRole('combobox', { name: 'What do you play most?' })
    await expect(instrument).toHaveTextContent('Guitar')
    await expect(getComputedStyle(instrument).borderTopWidth).toBe('0px')
    await expect(getComputedStyle(instrument, '::before').height).toBe('32px')
    await expect(canvas.getByRole('group', { name: 'How long have you played?' })).toBeVisible()
    await expect(canvas.queryByText(/Demo/)).toBeNull()
    // The way out is beside the name; the permanent action closes the page.
    await expect(canvas.getByRole('heading', { level: 2, name: 'Privacy and data' })).toBeVisible()
    const signOut = canvas.getByRole('button', { name: 'Sign out' })
    const remove = canvas.getByRole('button', { name: 'Delete account' })
    await expect(signOut.compareDocumentPosition(remove)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await expect(
      canvas
        .getByRole('switch', { name: 'Help improve transcriptions' })
        .compareDocumentPosition(remove),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // The sections in three groups set apart by hairlines, in the order Account, Billing, Usage
    // first; the current one sits on the wash with the ink line, the mark of every current page
    // (26 §3: the wash never without its line).
    const nav = canvas.getByRole('navigation', { name: 'Settings sections' })
    const groups = within(nav).getAllByRole('list')
    await expect(groups.map((group) => within(group).getAllByRole('link').length)).toEqual([
      3, 2, 1,
    ])
    await expect(
      within(groups[0] as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Account', 'Billing', 'Usage'])
    await expect(within(nav).getAllByRole('separator')).toHaveLength(2)
    const current = within(nav).getByRole('link', { name: 'Account' })
    await expect(current).toHaveAttribute('aria-current', 'page')
    await expect(getComputedStyle(current, '::before').borderLeftWidth).toBe('2px')
    await expect(getComputedStyle(current).backgroundColor).not.toMatch(/,\s*0\)$/)
    await expect(current.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  },
}
const playAccountNarrow: Story['play'] = async () => {
  await noSidewaysScroll()
  await headingNearTop()
  const sections = within(
    within(await settings()).getByRole('navigation', { name: 'Settings sections' }),
  )
  const current = sections.getByRole('link', { name: 'Account' })
  await expect(getComputedStyle(current).borderBottomWidth).toBe('2px')
}
export const AccountPhone: Story = {
  render: privacy(NO_EXPORT),
  globals: PHONE,
  play: async (context) => {
    await playAccountNarrow(context)
    // The tabs cut off at the edge fade out there, so the line reads as one to scroll.
    const line = within(await settings())
      .getByRole('navigation', { name: 'Settings sections' })
      .querySelector('ul') as HTMLElement
    await waitFor(() => expect(line).toHaveAttribute('data-more-end'))
    await expect(line).not.toHaveAttribute('data-more-start')
    const look = getComputedStyle(line)
    await expect(look.maskImage || look.webkitMaskImage).toMatch(/gradient/)
  },
}
/** A Google-only account with a long name: the name and address truncate, and Sign out stays. */
export const AccountLongName: Story = {
  render: privacy(NO_EXPORT, {
    me: {
      ...ME,
      username: null,
      email: 'maximiliana.featherstonehaugh@example.com',
      display_name: 'Maximiliana Featherstonehaugh-Cholmondeley',
    },
  }),
  globals: PHONE,
  play: async () => {
    await noSidewaysScroll()
    const canvas = within(await settings())
    await expect(canvas.getByText(/^You sign in as maximiliana/)).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Sign out' })).toBeVisible()
  },
}
export const AccountTablet: Story = {
  render: privacy(NO_EXPORT),
  globals: TABLET,
  play: noSidewaysScroll,
}
/** Privacy (27 §3.9, 15 §4): training opt-in, "Download my data" and "Delete my account". */
export const Privacy: Story = {
  render: privacy(NO_EXPORT),
  play: async () => {
    const canvas = within(await settings())
    await expect(
      await canvas.findByRole('switch', { name: 'Help improve transcriptions' }),
    ).not.toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Prepare my data' })).toBeEnabled()
    await expect(canvas.getByRole('button', { name: 'Delete account' })).toBeEnabled()
  },
}
export const PrivacyOffline: Story = {
  render: privacy(NO_EXPORT),
  beforeEach: () => {
    const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
    Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false })
    return () => {
      if (online) Object.defineProperty(Navigator.prototype, 'onLine', online)
    }
  },
  play: async () => {
    const canvas = within(await settings())
    await appears(await canvas.findByText("You're offline. These settings need a connection."))
    // Each control says why it can't be used, in its name.
    for (const name of [
      /^Delete account\s?, Unavailable offline$/,
      /^Prepare my data\s?, Unavailable/,
    ]) {
      const control = canvas.getByRole('button', { name })
      await expect(control).toBeDisabled()
      await expect(getComputedStyle(control).opacity).toBe('1')
    }
  },
}
export const PrivacyExportPending: Story = {
  render: privacy(
    { ...NO_EXPORT, status: 'pending', requested_at: new Date().toISOString() },
    { worker: false },
  ),
  play: async () => {
    const canvas = within(await settings())
    await appears(await canvas.findByText(/Preparing your file/))
    await expect(
      canvas.getByText("Processing machine offline — your file will be prepared when it's back."),
    ).toBeVisible()
  },
}
export const PrivacyExportReady: Story = {
  render: privacy({
    status: 'ready',
    requested_at: new Date().toISOString(),
    ready_at: new Date().toISOString(),
    expires_at: IN_A_DAY,
    url: 'https://example.invalid/export.json',
  }),
  play: async () => {
    const canvas = within(await settings())
    await expect(await canvas.findByRole('link', { name: 'Download my data' })).toHaveAttribute(
      'download',
    )
    await expect(canvas.getByText(/The link works until/)).toBeVisible()
  },
}
export const PrivacyExportFailed: Story = {
  render: privacy({ ...NO_EXPORT, status: 'failed', requested_at: new Date().toISOString() }),
  play: async () => {
    const canvas = within(await settings())
    const failed = (await canvas.findByText("We couldn't prepare your file. Try again.")).closest(
      '[data-slot=inline-error]',
    ) as HTMLElement
    // The way to try again sits in the message, after what went wrong.
    await expect(within(failed).getByRole('button', { name: 'Prepare a new file' })).toBeVisible()
    await expect(canvas.getAllByRole('button', { name: 'Prepare a new file' })).toHaveLength(1)
  },
}
/** The export state could not be loaded (unseeded query). */
export const PrivacyExportUnavailable: Story = {
  render: privacy(null),
  play: async () => {
    // The failure is Storybook's server answering; under load that takes longer than the 1 s default.
    await appears(
      await within(await settings()).findByText(
        "We couldn't check your data download. Try again.",
        undefined,
        { timeout: 10_000 },
      ),
    )
  },
}
export const PrivacyDeleteConfirm: Story = {
  render: privacy(NO_EXPORT),
  play: async () => {
    await userEvent.click(
      await within(await settings()).findByRole('button', { name: 'Delete account' }),
    )
    const dialog = within(document.body).getByRole('alertdialog')
    // The confirmation says what goes, as the row does.
    await expect(dialog).toHaveTextContent(
      "Removes every song, stem, loop and edit. This can't be undone.",
    )
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible(),
    )
  },
}
/** On a phone the buttons stack with Cancel on top, the destructive action under it. */
const deleteStacked: Story['play'] = async (context) => {
  await PrivacyDeleteConfirm.play?.(context)
  const dialog = within(document.body).getByRole('alertdialog')
  const cancel = within(dialog).getByRole('button', { name: 'Cancel' }).getBoundingClientRect()
  const remove = within(dialog)
    .getByRole('button', { name: 'Delete account' })
    .getBoundingClientRect()
  await expect(cancel.bottom).toBeLessThanOrEqual(remove.top)
}
export const PrivacyDeleteConfirmPhone: Story = {
  render: privacy(NO_EXPORT),
  globals: PHONE,
  play: deleteStacked,
}
export const PrivacyDeleteReauth: Story = {
  render: privacy(NO_EXPORT, { dialog: 'reauth' }),
  play: async () => {
    const dialog = await within(document.body).findByRole('alertdialog')
    await expect(dialog).toHaveTextContent("Confirm it's you")
    const confirm = within(dialog).getByRole('button', { name: 'Confirm' })
    await waitFor(() => expect(confirm).toBeVisible())
    // Never disabled in advance: an empty password says so under the field and focuses it.
    await expect(confirm).toBeEnabled()
    await userEvent.click(confirm)
    const field = within(dialog).getByLabelText('Password')
    await appears(await within(dialog).findByText('Enter your password.'))
    await expect(field).toHaveFocus()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(field, 'practice-slowly-42')
    await expect(within(dialog).queryByText('Enter your password.')).toBeNull()
  },
}
/** A Google-only account has no password: it signs in with Google again. */
export const PrivacyDeleteReauthGoogle: Story = {
  render: privacy(NO_EXPORT, { dialog: 'reauth', me: { ...ME, username: null } }),
  play: async () => {
    const dialog = await within(document.body).findByRole('alertdialog')
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Continue with Google' })).toBeVisible(),
    )
  },
}

/** Keyboard & pedal (27 §3.9): with nothing focused first, a pedal's press is drawn on its side and
 * said under the picture, and any other key says what it does and lights its cap. */
const pedalHalf = async (side: 'left' | 'right') =>
  (await settings()).querySelector(`[data-slot=pedal-picture] [data-side=${side}]`) as SVGElement
const shortcut = async (action: string) =>
  (await settings()).querySelector(`[data-action=${action}]`) as HTMLElement
const capsIn = (row: HTMLElement) =>
  [...row.querySelectorAll('[data-slot=kbd]')].map((cap) => cap.textContent)
const resetKeys = () => {
  const reset = () => useKeys.setState({ learned: {}, singleKeys: true, learning: null })
  reset()
  return reset
}

const playPress: Story['play'] = async () => {
  const canvas = within(await settings())
  const said = canvas.getByText(/^Press your pedal, or any key/)
  const scroller = (await settings()).querySelector('[data-slot=settings-section]') as HTMLElement
  await userEvent.keyboard('{PageDown}')
  await expect(await pedalHalf('right')).toHaveAttribute('data-pressed')
  await expect(await pedalHalf('left')).not.toHaveAttribute('data-pressed')
  await expect(said).toHaveTextContent('Page downRight side: play or pause')
  // The pedal's own key doesn't scroll its picture away; once that is out of view it scrolls.
  const pageDown = () => fireEvent.keyDown(document.body, { key: 'PageDown' })
  await expect(pageDown()).toBe(false)
  scroller.scrollTop = scroller.scrollHeight
  await expect(pageDown()).toBe(true)
  scroller.scrollTop = 0
  await waitFor(async () => expect(await pedalHalf('right')).not.toHaveAttribute('data-pressed'))
  await userEvent.keyboard('c')
  await expect(said).toHaveTextContent('CFelt clean')
  await expect(
    (await shortcut('clean')).querySelector('[data-slot=kbd][data-pressed]'),
  ).toHaveTextContent('C')
  await userEvent.keyboard('4')
  await expect(said).toHaveTextContent('Loop 1, 2, 4 or 8 bars from here')
  await userEvent.keyboard('{ArrowDown}')
  await expect(said).toHaveTextContent('If that was your pedal, choose Change')
}

/** Learning a side: the picture and the line under it ask for it, the next key is its key, and the
 * key it took no longer stands under the other side. Reset gives both back. */
const playSides: Story['play'] = async () => {
  const canvas = within(await settings())
  await userEvent.click(canvas.getByRole('button', { name: 'Change the left side' }))
  await expect(await pedalHalf('left')).toHaveAttribute('data-waiting')
  await expect(canvas.getByText(/^Press the left side of your pedal/)).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect(await pedalHalf('left')).not.toHaveAttribute('data-waiting')
  await settings()
  await userEvent.click(canvas.getByRole('button', { name: 'Change the left side' }))
  await userEvent.keyboard('{PageDown}')
  await expect(await pedalHalf('left')).toHaveAttribute('data-pressed')
  const sides = (await settings()).querySelectorAll<HTMLElement>('[data-slot=pedal-side]')
  await expect(capsIn(sides[0] as HTMLElement)).toEqual(['Page down'])
  await expect(sides[1]).toHaveTextContent('No key')
  // The side's usual key is one press away.
  await userEvent.click(canvas.getByRole('button', { name: 'Change the left side' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Use Page up' }))
  await expect(capsIn(sides[0] as HTMLElement)).toEqual(['Page up'])
  await expect(capsIn(sides[1] as HTMLElement)).toEqual(['Page down'])
  await expect(canvas.queryByRole('button', { name: 'Reset every pedal key' })).toBeNull()
}

/** An action's own pedal button: the row asks for the key, then shows it beside the pedal. */
const playAction: Story['play'] = async () => {
  const canvas = within(await settings())
  const row = await shortcut('clean')
  const height = row.offsetHeight
  await userEvent.click(canvas.getByRole('button', { name: 'Use a pedal for Felt clean' }))
  await expect(row).toHaveAttribute('data-current')
  const prompt = within(row).getByText('Press the pedal now')
  await expect(prompt).toBeVisible()
  // Waiting, the row keeps its height, so the list under it stays where it was.
  await expect(row.offsetHeight).toBe(height)
  await expect(prompt.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth)
  await userEvent.keyboard('{ArrowUp}')
  await expect(row).not.toHaveAttribute('data-current')
  await expect(capsIn(row)).toEqual(['C', '↑'])
  await userEvent.click(canvas.getByRole('button', { name: 'Change the pedal for Felt clean' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Remove the pedal for Felt clean' }))
  await expect(capsIn(row)).toEqual(['C'])
  await userEvent.click(canvas.getByRole('button', { name: 'Use a pedal for Felt clean' }))
  await userEvent.keyboard('{ArrowUp}')
  await userEvent.click(canvas.getByRole('button', { name: 'Reset every pedal key' }))
  await expect(capsIn(row)).toEqual(['C'])
  await expect(canvas.getByRole('button', { name: 'Change the left side' })).toHaveFocus()
}

/** Every action has a row or a side; the fixed keys have a row and no pedal button. */
const playList: Story['play'] = async () => {
  const dialog = await settings()
  const canvas = within(dialog)
  await expect(dialog.querySelectorAll('[data-action]')).toHaveLength(ACTIONS.length - 2)
  const fixed = (label: string | RegExp) =>
    canvas.getByText(label, { selector: '[data-slot=shortcut-name]' }).closest('li') as HTMLElement
  const bars = fixed('Loop 1, 2, 4 or 8 bars from here')
  await expect(capsIn(bars)).toEqual(['1', '2', '4', '8'])
  await expect(within(bars).queryByRole('button')).toBeNull()
  await expect(capsIn(fixed('Speed 50 to 100 %'))).toEqual(['⇧5', '⇧6', '⇧7', '⇧8', '⇧9', '⇧0'])
  await expect(capsIn(fixed(/^Slower or faster by 1/))).toEqual(['⇧,', '⇧.'])
  await expect(capsIn(fixed('Keyboard shortcuts'))).toEqual(['?'])
  await expect(capsIn(fixed('Command palette'))).toEqual(['⌘ K', 'Ctrl K'])
  // The field narrows the list, and typing in it presses nothing.
  const search = canvas.getByRole('searchbox', { name: 'Search shortcuts' })
  await userEvent.type(search, 'loop')
  await expect(canvas.queryByRole('region', { name: 'Speed' })).toBeNull()
  await expect(canvas.getByRole('region', { name: 'Loops' })).toBeVisible()
  await expect(canvas.getByText(/^Press your pedal, or any key/)).toBeInTheDocument()
  await userEvent.clear(search)
  await userEvent.type(search, 'zither')
  await expect(canvas.getByText('No shortcut matches “zither”.')).toBeVisible()
  await userEvent.clear(search)
  ;(document.activeElement as HTMLElement).blur()
}

export const Keyboard: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  beforeEach: resetKeys,
  play: async (context) => {
    await playList(context)
    await playPress(context)
  },
}
export const KeyboardLearn: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  beforeEach: resetKeys,
  play: async (context) => {
    await playSides(context)
    await playAction(context)
  },
}
/** With single keys off their caps are dashed, the key says so, and the pedal still works. */
export const KeyboardSingleKeysOff: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  beforeEach: () => {
    const reset = resetKeys()
    useKeys.setState({ singleKeys: false })
    return reset
  },
  play: async () => {
    const canvas = within(await settings())
    const said = canvas.getByText(/^Press your pedal, or any key/)
    await userEvent.keyboard('c')
    await expect(said).toHaveTextContent('COff, with the single-key shortcuts')
    await expect((await shortcut('clean')).querySelector('kbd kbd')).toHaveClass('border-dashed')
    await expect((await shortcut('next')).querySelector('kbd kbd')).not.toHaveClass('border-dashed')
    await userEvent.keyboard('{PageUp}')
    await expect(await pedalHalf('left')).toHaveAttribute('data-pressed')
  },
}

/** Reached from practice's "Set it up" (`/settings/keyboard#pedal`): the left side's Change has
 * focus and the picture is in view, so one press starts learning it. Leaving stops the wait. */
const fromPedalLink: Story['play'] = async () => {
  const change = await within(await settings()).findByRole('button', {
    name: 'Change the left side',
  })
  await waitFor(() => expect(change).toHaveFocus())
  const picture = (await settings()).querySelector('[data-slot=pedal-picture]') as SVGElement
  const section = (await settings()).querySelector('[data-slot=settings-section]') as HTMLElement
  await expect(picture.getBoundingClientRect().top).toBeGreaterThan(
    section.getBoundingClientRect().top,
  )
  await userEvent.keyboard('{Enter}')
  await expect(change).toHaveAccessibleName('Cancel')
  await expect(await pedalHalf('left')).toHaveAttribute('data-waiting')
}

export const KeyboardFromPedalLink: Story = {
  render: () => (
    <AppStory path="/settings/keyboard#pedal">
      <AppShell me={ME}>
        <SettingsDialog onClosed={() => {}}>
          <KeyboardSettings />
        </SettingsDialog>
      </AppShell>
    </AppStory>
  ),
  beforeEach: resetKeys,
  play: fromPedalLink,
}

export const KeyboardPhone: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  globals: PHONE,
  beforeEach: resetKeys,
  play: async (context) => {
    await noSidewaysScroll()
    // Action names wrap whole; none is cut off mid-word.
    for (const name of (await settings()).querySelectorAll<HTMLElement>(
      '[data-slot=shortcut-name]',
    )) {
      await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1)
    }
    await playAction(context)
    await noSidewaysScroll()
  },
}

/** About (27 §3.9): the app and its version, the models by what they do, the fonts, the policies. */
export const About: Story = {
  render: () => shell('about', <AboutSettings />),
  beforeEach: () => {
    const write = spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    return () => write.mockRestore()
  },
  play: async () => {
    const canvas = within(await settings())
    await appears(await canvas.findByRole('heading', { level: 1, name: 'About' }))
    const version = canvas.getByText(/^\d+\.\d+\.\d+( \(\w+\))?, built /)
    await userEvent.click(canvas.getByRole('button', { name: 'Copy' }))
    await expect(await canvas.findByRole('button', { name: 'Copied' })).toBeVisible()
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `Splitune ${version.textContent}`,
    )
    // A job's models are developer provenance: folded away until asked for.
    const basic = canvas.getAllByRole('link', { name: /^Basic Pitch/, hidden: true })[0]
    await expect(basic).not.toBeVisible()
    await userEvent.click(canvas.getByText('Guitar'))
    await expect(basic).toBeVisible()
    await expect(basic).toHaveAttribute('href', expect.stringMatching(/^https:/))
    await userEvent.click(canvas.getByText('Guitar'))
    await expect(basic).not.toBeVisible()
    for (const font of ['Figtree', 'JetBrains Mono', 'Atkinson Hyperlegible Next', 'Bravura'])
      await expect(canvas.getByRole('link', { name: new RegExp(`^${font}`) })).toHaveAttribute(
        'href',
        expect.stringMatching(/OFL/),
      )
    await expect(canvas.getByRole('link', { name: 'Terms' })).toHaveAttribute(
      'href',
      '/legal/terms',
    )
  },
}
/** The button beside the version opens the changelog over Settings; closing it leaves Settings open
 * with the button focused. */
const playChangelog = (name: string) => async () => {
  const body = within(document.body)
  const opener = within(await settings()).getByRole('button', { name })
  await userEvent.click(opener)
  const dialog = await body.findByRole('dialog', { name: 'Changelog' })
  await appears(dialog)
  await expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()
  const release = within(within(dialog).getByRole('article', { name: '1.0.0' }))
  await expect(release.getByText('2 January 2027')).toBeVisible()
  await expect(release.getAllByRole('listitem').length).toBeGreaterThan(0)
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(body.queryByRole('dialog', { name: 'Changelog' })).toBeNull())
  await settings()
  await expect(opener).toHaveFocus()
  await userEvent.click(opener)
  await appears(await body.findByRole('dialog', { name: 'Changelog' }))
}
export const Changelog: Story = {
  render: () => shell('about', <AboutSettings />),
  play: playChangelog('Changelog'),
}
/** On a phone there is no section list, so About opens it. */
export const ChangelogPhone: Story = {
  render: () => shell('about', <AboutSettings />),
  globals: PHONE,
  play: playChangelog('See changes'),
}
export const AboutPhone: Story = {
  render: () => shell('about', <AboutSettings />),
  globals: PHONE,
  play: async () => {
    await noSidewaysScroll()
    await headingNearTop()
  },
}

/** Settings is one dialog (27 §3.9): the same size in every section, only the section scrolls, and
 * leaving with Escape saves the field still being edited before the address changes. */
const closed = fn()
export const EscapeSaves: Story = {
  render: () => (
    <AppStory path="/settings/account">
      <AppShell me={ME}>
        <SettingsDialog onClosed={closed}>
          <AccountSettings me={ME} />
        </SettingsDialog>
      </AppShell>
    </AppStory>
  ),
  beforeEach: () => {
    closed.mockClear()
    const send = spyOn(window, 'fetch')
    return () => send.mockRestore()
  },
  play: async () => {
    const dialog = await settings()
    const name = within(dialog).getByLabelText('What should Splitune call you?')
    await expect(dialog.scrollHeight).toBeLessThanOrEqual(dialog.clientHeight)
    await userEvent.clear(name)
    await userEvent.type(name, 'Ana Maria')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(closed).toHaveBeenCalledOnce())
    await expect(within(document.body).queryByRole('dialog')).toBeNull()
    const sent = (window.fetch as unknown as ReturnType<typeof fn>).mock.calls
    await expect(sent.some(([request]) => (request as Request).method === 'PATCH')).toBe(true)
  },
}
