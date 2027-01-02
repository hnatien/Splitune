import type { DataExportState, WorkerStatus } from '@splitune/contracts'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, fn, spyOn, userEvent, waitFor, within } from 'storybook/test'
import type { z } from 'zod'
import { useDisplay, usePracticeDefaults } from '@/lib/display-store'
import { meQuery } from '@/lib/session'
import { DEFAULT_DISPLAY } from '@/ui/display'
import { appears, expectSegment } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { plansQuery } from '../billing/plans'
import { workerStatusQuery } from '../library/queries'
import { AppShell } from '../shell/app-shell'
import { ME, PLANS } from '../story-fixtures'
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

/** Display & practice (27 §3.9, Settings-Display): appearance, reading, motion, defaults. */
export const Display: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  beforeEach: () => () => useDisplay.setState(DEFAULT_DISPLAY),
  play: async () => {
    const canvas = within(await settings())
    // Theme is one row: a monitor, a sun and a moon, named for assistive tech, the chosen
    // one the filled segment (26 §12.1) and its hint under the label.
    const appearance = await canvas.findByRole('group', { name: 'Theme' })
    const choices = within(appearance).getAllByRole('button')
    await expect(choices.map((choice) => choice.getAttribute('aria-label'))).toEqual([
      'Follow my device',
      'Light',
      'Dark',
    ])
    const dark = within(appearance).getByRole('button', { name: 'Dark' })
    await expect(dark).toHaveAttribute('aria-pressed', 'true')
    await expectSegment(dark)
    await expect(canvas.getByText('Easy on the eyes in dim rooms.')).toBeVisible()
    await userEvent.click(within(appearance).getByRole('button', { name: 'Light' }))
    await waitFor(() => expect(useDisplay.getState().appearance).toBe('light'))
    await appears(await canvas.findByText('Best in a bright room or outdoors.'))
    // Where these are stored is said once, as words, not a green pill.
    await expect(canvas.getByText(/^Saved on this device/)).toBeVisible()
    await expect((await settings()).querySelector('[data-slot=badge]')).toBeNull()
    await expect(
      canvas.getByText('Can you read the fret numbers from where you play?'),
    ).toBeVisible()
    await expect(canvas.getByRole('switch', { name: 'Hyperlegible font' })).not.toBeChecked()
    await expect(canvas.getByRole('switch', { name: 'Left-handed' })).not.toBeChecked()
    await expect(canvas.queryByText('Score')).toBeNull()
    // The speed ladder's stepper has its unit.
    await expect(canvas.getAllByText('clean passes')[0]).toBeVisible()
  },
}
export const DisplayDaylight: Story = {
  render: () => shell('display', <DisplaySettings me={ME} />),
  globals: DAYLIGHT,
}
/** Practice defaults → Speed ladder (27 §3.9, D3): '+5 % after 3 clean passes', a stepper for the
 * passes, and 'On for new loops' (off until the learner turns it on). */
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
    const appearance = await canvas.findByRole('group', { name: 'Theme' })
    await expect(within(appearance).getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const distance = canvas.getByRole('group', { name: 'Where is your screen?' })
    await expect(within(distance).getByRole('button', { name: 'Music stand' })).toHaveAttribute(
      'aria-pressed',
      'true',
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

/**
 * Keyboard & pedal (27 §3.9, Settings-Pedal Keys): the test area first, then each action as a row
 * with its keys; learning a pedal shows the prompt in that row, so it stays beside the control at
 * any width, and the row is marked current.
 */
const playKeyboard: Story['play'] = async () => {
  const canvas = within(await settings())
  const test = await canvas.findByRole('button', { name: /Try a key or pedal here/ })
  const list = canvas.getByRole('region', { name: 'Keys' })
  await expect(test.getBoundingClientRect().top).toBeLessThan(list.getBoundingClientRect().top)
  const learn = canvas.getByRole('button', { name: 'Learn this pedal for Felt clean' })
  await userEvent.click(learn)
  const row = learn.closest('[data-slot=list-row]') as HTMLElement
  const prompt = within(row).getByText('Press the pedal or key for Felt clean. Escape cancels.')
  await expect(prompt).toBeVisible()
  await expect(row).toHaveAttribute('data-current')
  // The prompt wraps inside the screen rather than running off it (WCAG 1.4.10).
  await expect(prompt.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth)
  await userEvent.keyboard('{PageDown}')
  await expect(row).toHaveTextContent('Page down')
  await expect(row).not.toHaveAttribute('data-current')
  await userEvent.click(canvas.getByRole('button', { name: 'Reset to the defaults' }))
  await expect(row).not.toHaveTextContent('Page down')
}
/** The fixed keys are listed too, as rows with no Learn button, named as the practice shortcuts
 * list names them; the pedal line is a statement, not a heading that looks pressable. */
const moreKeys: Story['play'] = async () => {
  const canvas = within(await settings())
  const more = await canvas.findByRole('region', { name: 'More keys' })
  await expect(within(more).queryByRole('button')).toBeNull()
  const keysOf = (label: string | RegExp) =>
    [
      ...(
        within(more).getByText(label).closest('[data-slot=list-row]') as HTMLElement
      ).querySelectorAll('[data-slot=kbd]'),
    ].map((key) => key.textContent)
  await expect(keysOf('Loop 1, 2, 4 or 8 bars from here')).toEqual(['1', '2', '4', '8'])
  await expect(keysOf('Speed 50 to 100 %')).toEqual(['⇧5', '⇧6', '⇧7', '⇧8', '⇧9', '⇧0'])
  await expect(keysOf(/^Slower or faster by 1/)).toEqual(['⇧,', '⇧.'])
  await expect(keysOf('Keyboard shortcuts')).toEqual(['?'])
  await expect(keysOf('Command palette')).toEqual(['⌘ K', 'Ctrl K'])
  await expect(canvas.queryByRole('heading', { name: /^Page-turner pedals/ })).toBeNull()
  await expect(canvas.getByText(/^Page-turner pedals work straight away/)).toBeVisible()
}

export const Keyboard: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  play: async (context) => {
    await moreKeys(context)
    await playKeyboard(context)
  },
}

/** Reached from practice's "Set it up" (`/settings/keyboard#pedal`): the left pedal's Learn button
 * has focus, so one press starts learning it. */
const fromPedalLink: Story['play'] = async () => {
  const learn = await within(await settings()).findByRole('button', {
    name: /^Learn this pedal for Left pedal/,
  })
  await waitFor(() => expect(learn).toHaveFocus())
  await userEvent.keyboard('{Enter}')
  await expect(learn).toHaveAttribute('aria-pressed', 'true')
  await userEvent.keyboard('{Escape}')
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
  play: fromPedalLink,
}

export const KeyboardPhone: Story = {
  render: () => shell('keyboard', <KeyboardSettings />),
  globals: PHONE,
  play: async (context) => {
    await noSidewaysScroll()
    // Action names wrap whole; none is cut off mid-word.
    for (const title of (await settings()).querySelectorAll<HTMLElement>(
      '[data-slot=list-row-title] > span',
    )) {
      await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth + 1)
    }
    await playKeyboard(context)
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
