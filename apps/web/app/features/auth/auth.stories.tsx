import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { plansQuery } from '../billing/plans'
import {
  DAYLIGHT,
  DESKTOP,
  filledControls,
  LAPTOP,
  NARROW,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from '../marketing/story-checks'
import { PLANS } from '../story-fixtures'
import { AuthShell } from './auth-shell'
import { AuthScreen } from './sign-in'

// Auth screens (27 §3.4) in the auth shell: every state, in Dark and Light at 1440, 768 and 375.
const meta = {
  title: 'Screens/Auth',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>
type Mode = 'sign-in' | 'sign-up'

const screen =
  (mode: Mode, { google = false, failure }: { google?: boolean; failure?: string } = {}) =>
  () => (
    <AppStory
      path={`/auth/${mode}`}
      seed={(client) => client.setQueryData(plansQuery.queryKey, PLANS)}
    >
      <AuthShell>
        <AuthScreen mode={mode} next="/library" google={google} failure={failure} />
      </AuthShell>
    </AppStory>
  )

/** The auth API's answer to every request while a story runs; `null` never answers. */
const answering = (answer: { status: number; code?: string } | null) => () => {
  const real = window.fetch
  window.fetch = (input, init) => {
    if (!String(input instanceof Request ? input.url : input).includes('/v1/auth/')) {
      return real(input, init)
    }
    return answer
      ? Promise.resolve(Response.json({ code: answer.code }, { status: answer.status }))
      : new Promise<Response>(() => undefined)
  }
  return () => {
    window.fetch = real
  }
}

const WORDS = {
  'sign-in': {
    head: 'Welcome back.',
    form: 'Sign in',
    submit: 'Sign in',
    password: 'current-password',
    other: 'Create an account',
    otherHref: '/auth/sign-up?next=%2Flibrary',
  },
  'sign-up': {
    head: 'Bring your own songs.',
    form: 'Create an account',
    submit: 'Create account',
    password: 'new-password',
    other: 'Sign in',
    otherHref: '/auth/sign-in?next=%2Flibrary',
  },
} as const

const centre = (element: Element) => {
  const { left, width } = element.getBoundingClientRect()
  return Math.round(left + width / 2)
}

/** The page as it stands: the promise, then one card with every way in, in one order. */
const playScreen =
  (mode: Mode): Play =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const words = WORDS[mode]
    const title = await canvas.findByRole('heading', { level: 1, name: words.head })
    await expect(title).toBeVisible()

    // The front door has no navigation: the wordmark alone.
    const bar = canvasElement.querySelector('header') as HTMLElement
    await expect(within(bar).getAllByRole('link')).toHaveLength(1)
    await expect(within(bar).getByRole('link', { name: 'Splitune home' })).toHaveAttribute(
      'href',
      '/',
    )

    const card = canvasElement.querySelector('[data-slot=auth-card]') as HTMLElement
    const inCard = within(card)
    const form = inCard.getByRole('form', { name: words.form })
    const username = within(form).getByLabelText('Username')
    const password = within(form).getByLabelText('Password')
    const submit = within(form).getByRole('button', { name: words.submit })
    await expect(username).toHaveAttribute('autocomplete', 'username')
    await expect(password).toHaveAttribute('autocomplete', words.password)
    await expect(password).toHaveAttribute('type', 'password')
    // The card's controls share one height, and the submit is the page's one filled control.
    await expect(username.getBoundingClientRect().height).toBe(48)
    await expect(password.getBoundingClientRect().height).toBe(48)
    await expect(submit.getBoundingClientRect().height).toBe(48)
    const door = canvasElement.querySelector('[data-slot=auth-door]') as HTMLElement
    await expect(filledControls(door)).toEqual([submit])
    // The bar's way back to the form waits until the form has left the screen.
    await expect(within(bar).queryByRole('button', { name: 'Get started' })).toBeNull()
    // No Google button unless it is configured.
    await expect(inCard.queryByRole('button', { name: 'Continue with Google' })).toBeNull()

    // Under the button, what continuing agrees to; then the way to the other mode.
    const terms = inCard.getByRole('link', { name: 'Terms' })
    await expect(terms).toHaveAttribute('href', '/legal/terms')
    await expect(inCard.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    )
    const other = inCard.getByRole('link', { name: words.other })
    await expect(other).toHaveAttribute('href', words.otherHref)
    await expect(other.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    await expect(submit.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      terms.getBoundingClientRect().top,
    )
    await expect(terms.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      other.getBoundingClientRect().top,
    )

    // Under the card, the example song for whoever wants no account yet.
    const example = within(door).getByRole('link', { name: 'Try an example song' })
    await expect(example).toHaveAttribute('href', '/start')
    await expect(example.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      card.getBoundingClientRect().bottom,
    )

    // One axis: the promise, the card and the example link.
    await expect(Math.abs(centre(title) - centre(card))).toBeLessThanOrEqual(1)
    await expect(
      Math.abs(centre(example.parentElement as HTMLElement) - centre(card)),
    ).toBeLessThanOrEqual(1)

    // From 1024 px the second half shows the product playing, with its pause; below, nothing.
    const half = canvasElement.querySelector('[data-slot=auth-picture]') as HTMLElement
    const root = canvasElement.ownerDocument.documentElement
    if (root.clientWidth >= 1024) {
      const picture = await within(half).findByRole('region', {
        name: 'The example song, playing',
      })
      await waitFor(() => expect(picture).toBeVisible())
      await expect(
        await within(picture).findByRole('button', { name: 'Pause the preview' }),
      ).toBeVisible()
      await expect(half.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        card.getBoundingClientRect().right,
      )
      // The first screen holds the whole door.
      if (root.clientHeight >= 900) {
        await expect(door.getBoundingClientRect().bottom).toBeLessThanOrEqual(root.clientHeight)
      }
    } else {
      await expect(half).not.toBeVisible()
      await expect(half.childElementCount).toBe(0)
    }

    // Under the door (claude.ai/login): the plans, whose every action leads back to the form,
    // then the questions an account raises, then the site's footer.
    const plans = await canvas.findByRole('region', { name: 'Explore plans.' })
    const cards = within(plans).getAllByRole('heading', { level: 3 })
    await expect(cards.map((card) => card.textContent)).toEqual(['Free', 'Plus', 'Ultra'])
    const actions = within(plans).getAllByRole('button', { name: 'Get started' })
    await expect(actions).toHaveLength(3)
    await expect(within(plans).queryAllByRole('link', { name: /Get (Plus|Ultra)/ })).toHaveLength(0)
    const questions = canvas.getByRole('region', { name: 'Common questions.' })
    await expect(within(questions).getByText('What if I forget my password?')).toBeInTheDocument()
    await expect(questions.compareDocumentPosition(plans)).toBe(Node.DOCUMENT_POSITION_PRECEDING)
    await expect(canvas.getByRole('contentinfo')).toBeInTheDocument()
    await noSidewaysScroll(canvasElement)
  }

const matrix = (mode: Mode) => {
  const story = (globals: NonNullable<Story['globals']>): Story => ({
    render: screen(mode),
    globals,
    play: playScreen(mode),
  })
  return {
    desktop: story(DESKTOP),
    desktopDaylight: story({ ...DESKTOP, ...DAYLIGHT }),
    laptop: story(LAPTOP),
    tablet: story(TABLET),
    tabletDaylight: story({ ...TABLET, ...DAYLIGHT }),
    phone: story(PHONE),
    phoneDaylight: story({ ...PHONE, ...DAYLIGHT }),
  }
}

const signIn = matrix('sign-in')
export const SignIn: Story = signIn.desktop
export const SignInDaylight: Story = signIn.desktopDaylight
export const SignInLaptop: Story = signIn.laptop
export const SignInTablet: Story = signIn.tablet
export const SignInTabletDaylight: Story = signIn.tabletDaylight
export const SignInPhone: Story = signIn.phone
export const SignInPhoneDaylight: Story = signIn.phoneDaylight

/** At 320 px (WCAG 1.4.10) the card still fits the page. */
export const SignInNarrow: Story = {
  render: screen('sign-in'),
  globals: NARROW,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1 })
    await noSidewaysScroll(canvasElement)
  },
}

/** Under reduced motion the picture stands still until its Play is pressed. */
export const SignInStill: Story = {
  render: screen('sign-in'),
  globals: { ...DESKTOP, ...STILL },
  play: async ({ canvasElement }) => {
    const play = await within(canvasElement).findByRole('button', { name: 'Play the preview' })
    await expect(play).toBeVisible()
    await userEvent.click(play)
    await expect(
      await within(canvasElement).findByRole('button', { name: 'Pause the preview' }),
    ).toBeVisible()
  },
}

/**
 * Below the door the bar takes the way back to the form; it, and every plan's action, scrolls up
 * and puts the cursor in the first field.
 */
const playBackToForm: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const bar = canvasElement.querySelector('header') as HTMLElement
  const username = await canvas.findByLabelText('Username')
  const plans = await canvas.findByRole('region', { name: 'Explore plans.' })

  plans.scrollIntoView({ block: 'start' })
  const back = await within(bar).findByRole('button', { name: 'Get started' })
  await waitFor(() => expect(back).toBeVisible())
  await expect(filledControls(bar)).toEqual([back])
  await userEvent.click(back)
  await waitFor(() => expect(username).toHaveFocus())

  const [, plus] = within(plans).getAllByRole('button', { name: 'Get started' }) as HTMLElement[]
  plus?.scrollIntoView({ block: 'center' })
  await userEvent.click(plus as HTMLElement)
  await waitFor(() => expect(username).toHaveFocus())
  await waitFor(() => expect(within(bar).queryByRole('button', { name: 'Get started' })).toBeNull())
}
// Under reduced motion the way back is a jump, not a smooth scroll the test runner can't finish.
export const SignInBackToForm: Story = {
  render: screen('sign-in'),
  globals: { ...DESKTOP, ...STILL },
  play: playBackToForm,
}
export const SignUpBackToFormPhoneDaylight: Story = {
  render: screen('sign-up'),
  globals: { ...PHONE, ...DAYLIGHT, ...STILL },
  play: playBackToForm,
}

/** Google, when configured, stands first in the card, an "or" between it and the fields. */
const playGoogle: Play = async ({ canvasElement }) => {
  const card = canvasElement.querySelector('[data-slot=auth-card]') as HTMLElement
  const google = await within(card).findByRole('button', { name: 'Continue with Google' })
  const or = within(card).getByText('or')
  const username = within(card).getByLabelText('Username')
  await expect(google.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    or.getBoundingClientRect().top,
  )
  await expect(or.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    username.getBoundingClientRect().top,
  )
  await expect(google.getBoundingClientRect().height).toBe(48)
  const door = canvasElement.querySelector('[data-slot=auth-door]') as HTMLElement
  await expect(filledControls(door)).toHaveLength(1)
  await noSidewaysScroll(canvasElement)
}
export const SignInWithGoogle: Story = {
  render: screen('sign-in', { google: true }),
  globals: DESKTOP,
  play: playGoogle,
}
export const SignInWithGooglePhoneDaylight: Story = {
  render: screen('sign-in', { google: true }),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playGoogle,
}
export const SignUpWithGoogleTablet: Story = {
  render: screen('sign-up', { google: true }),
  globals: TABLET,
  play: playGoogle,
}

/** A Google sign-in that did not finish comes back here, and the card says so first. */
const FAILED = "Google sign-in didn't finish. Try again, or use your username and password."
const playGoogleFailed: Play = async ({ canvasElement }) => {
  const card = canvasElement.querySelector('[data-slot=auth-card]') as HTMLElement
  const alert = await within(card).findByRole('alert')
  await expect(alert).toHaveTextContent(FAILED)
  await expect(alert.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    within(card).getByRole('button', { name: 'Continue with Google' }).getBoundingClientRect().top,
  )
}
export const SignInGoogleFailed: Story = {
  render: screen('sign-in', { google: true, failure: FAILED }),
  globals: DESKTOP,
  play: playGoogleFailed,
}
export const SignInGoogleFailedPhoneDaylight: Story = {
  render: screen('sign-in', { google: true, failure: FAILED }),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playGoogleFailed,
}

/** Submitting empty fields names both and puts focus on the first. */
const playMissing: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await userEvent.click(await canvas.findByRole('button', { name: 'Sign in' }))
  await expect(canvas.getByText('Enter your username.')).toBeVisible()
  await expect(canvas.getByText('Enter your password.')).toBeVisible()
  const username = canvas.getByLabelText('Username')
  await expect(username).toHaveAttribute('aria-invalid', 'true')
  await expect(username).toHaveAccessibleDescription('Enter your username.')
  await waitFor(() => expect(username).toHaveFocus())
  await noSidewaysScroll(canvasElement)
}
export const SignInMissing: Story = {
  render: screen('sign-in'),
  globals: DESKTOP,
  play: playMissing,
}
export const SignInMissingDaylight: Story = {
  render: screen('sign-in'),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playMissing,
}
export const SignInMissingPhone: Story = {
  render: screen('sign-in'),
  globals: PHONE,
  play: playMissing,
}
export const SignInMissingPhoneDaylight: Story = {
  render: screen('sign-in'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playMissing,
}

/** Only the password is missing: focus goes to it, the username stays valid. */
export const SignInPasswordMissing: Story = {
  render: screen('sign-in'),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(await canvas.findByLabelText('Username'), 'ana')
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(canvas.getByLabelText('Password')).toHaveFocus())
    await expect(canvas.getByLabelText('Username')).not.toHaveAttribute('aria-invalid')
  },
}

/** The password can be read before it is sent, and what was typed stays as it turns. */
const playShown: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const password = await canvas.findByLabelText('Password')
  await userEvent.type(password, 'practice-slowly')
  const show = canvas.getByRole('button', { name: 'Show password' })
  await expect(show).toHaveAttribute('aria-pressed', 'false')
  await expect(show.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
  await userEvent.click(show)
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue('practice-slowly')
  await expect(show).toHaveAttribute('aria-pressed', 'true')
  // Showing it is not sending it.
  await expect(canvas.queryByRole('alert')).toBeNull()
  await userEvent.click(show)
  await expect(password).toHaveAttribute('type', 'password')
  await userEvent.click(show)
}
export const PasswordShown: Story = {
  render: screen('sign-up'),
  globals: DESKTOP,
  play: playShown,
}
export const PasswordShownPhoneDaylight: Story = {
  render: screen('sign-up'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playShown,
}

const fill = async (canvasElement: HTMLElement, submit: string) => {
  const canvas = within(canvasElement)
  await userEvent.type(await canvas.findByLabelText('Username'), 'ana')
  await userEvent.type(canvas.getByLabelText('Password'), 'practice-slowly')
  await userEvent.click(canvas.getByRole('button', { name: submit }))
  return canvas
}

/** While the request runs the button keeps its fill and label, and cannot be pressed again. */
export const SignInSending: Story = {
  render: screen('sign-in'),
  globals: DESKTOP,
  beforeEach: answering(null),
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, 'Sign in')
    const submit = canvas.getByRole('button', { name: 'Sign in' })
    await waitFor(() => expect(submit).toHaveAttribute('aria-busy', 'true'))
    await expect(submit).toHaveTextContent('Sign in')
    const door = canvasElement.querySelector('[data-slot=auth-door]') as HTMLElement
    await expect(filledControls(door)).toEqual([submit])
  },
}

/** The wrong username or password: both fields are marked, the words under the second. */
const playWrong: Play = async ({ canvasElement }) => {
  const canvas = await fill(canvasElement, 'Sign in')
  const words = await canvas.findByText("That username and password don't match.")
  await expect(words).toBeVisible()
  const username = canvas.getByLabelText('Username')
  const password = canvas.getByLabelText('Password')
  await expect(username).toHaveAttribute('aria-invalid', 'true')
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await expect(words.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    password.getBoundingClientRect().bottom,
  )
  await waitFor(() => expect(username).toHaveFocus())
  await noSidewaysScroll(canvasElement)
}
const wrong = answering({ status: 401, code: 'INVALID_USERNAME_OR_PASSWORD' })
export const SignInWrong: Story = {
  render: screen('sign-in'),
  globals: DESKTOP,
  beforeEach: wrong,
  play: playWrong,
}
export const SignInWrongDaylight: Story = {
  render: screen('sign-in'),
  globals: { ...TABLET, ...DAYLIGHT },
  beforeEach: wrong,
  play: playWrong,
}
export const SignInWrongPhone: Story = {
  render: screen('sign-in'),
  globals: PHONE,
  beforeEach: wrong,
  play: playWrong,
}
export const SignInWrongPhoneDaylight: Story = {
  render: screen('sign-in'),
  globals: { ...PHONE, ...DAYLIGHT },
  beforeEach: wrong,
  play: playWrong,
}

/** Too many tries, and a request that failed: said in the card, over the button. */
const playFailure =
  (words: RegExp): Play =>
  async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, 'Sign in')
    const alert = await canvas.findByRole('alert')
    await expect(alert).toHaveTextContent(words)
    await expect(alert.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByRole('button', { name: 'Sign in' }).getBoundingClientRect().top,
    )
    await expect(canvas.getByLabelText('Username')).not.toHaveAttribute('aria-invalid')
    await noSidewaysScroll(canvasElement)
  }
export const SignInRateLimited: Story = {
  render: screen('sign-in'),
  globals: DESKTOP,
  beforeEach: answering({ status: 429 }),
  play: playFailure(/^Too many tries in a short time\. Try again in 60 s\.$/),
}
export const SignInRateLimitedPhoneDaylight: Story = {
  render: screen('sign-in'),
  globals: { ...PHONE, ...DAYLIGHT },
  beforeEach: answering({ status: 429 }),
  play: playFailure(/^Too many tries in a short time\. Try again in 60 s\.$/),
}
export const SignInFailed: Story = {
  render: screen('sign-in'),
  globals: { ...DESKTOP, ...DAYLIGHT },
  beforeEach: answering({ status: 500 }),
  play: playFailure(/^Something went wrong on this screen\.$/),
}

const signUp = matrix('sign-up')
const playSignUp =
  (play: Play): Play =>
  async (context) => {
    await play(context)
    const canvas = within(context.canvasElement)
    // What a username may be, and that a password cannot be reset, before either is typed.
    await expect(canvas.getByText(/^3–30 letters, numbers/)).toBeVisible()
    await expect(canvas.getByText(/there's no reset\.$/)).toBeVisible()
    await expect(canvas.getByText(/No email needed\.$/)).toBeVisible()
    // A screen reader hears each hint with its field.
    await expect(canvas.getByLabelText('Username')).toHaveAccessibleDescription(/^3–30 letters/)
    await expect(canvas.getByLabelText('Password')).toHaveAccessibleDescription(
      /there's no reset\.$/,
    )
  }
const withHints = (story: Story): Story => ({ ...story, play: playSignUp(story.play as Play) })
export const SignUp: Story = withHints(signUp.desktop)
export const SignUpDaylight: Story = withHints(signUp.desktopDaylight)
export const SignUpLaptop: Story = withHints(signUp.laptop)
export const SignUpTablet: Story = withHints(signUp.tablet)
export const SignUpTabletDaylight: Story = withHints(signUp.tabletDaylight)
export const SignUpPhone: Story = withHints(signUp.phone)
export const SignUpPhoneDaylight: Story = withHints(signUp.phoneDaylight)

/** A username with a space and a short password, each with its own error; focus on the first. */
const playInvalid: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await userEvent.type(await canvas.findByLabelText('Username'), 'ana b')
  await userEvent.type(canvas.getByLabelText('Password'), 'short')
  await userEvent.click(canvas.getByRole('button', { name: 'Create account' }))
  await expect(canvas.getByText(/^Use 3–30 letters/)).toBeVisible()
  await expect(canvas.getByText('Use at least 8 characters.')).toBeVisible()
  await expect(canvas.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  // The error replaces the hint, for the eye and for a screen reader.
  await expect(canvas.getByLabelText('Password')).toHaveAccessibleDescription(
    'Use at least 8 characters.',
  )
  await waitFor(() => expect(canvas.getByLabelText('Username')).toHaveFocus())
  await noSidewaysScroll(canvasElement)
}
export const SignUpInvalid: Story = {
  render: screen('sign-up'),
  globals: DESKTOP,
  play: playInvalid,
}
export const SignUpInvalidPhoneDaylight: Story = {
  render: screen('sign-up'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playInvalid,
}

/** A username someone has: said under that field, which takes focus. */
const playTaken: Play = async ({ canvasElement }) => {
  const canvas = await fill(canvasElement, 'Create account')
  const username = canvas.getByLabelText('Username')
  await waitFor(() =>
    expect(username).toHaveAccessibleDescription('That username is taken. Try another.'),
  )
  await expect(canvas.getByLabelText('Password')).not.toHaveAttribute('aria-invalid')
  await waitFor(() => expect(username).toHaveFocus())
}
const taken = answering({ status: 422, code: 'USERNAME_IS_ALREADY_TAKEN' })
export const SignUpTaken: Story = {
  render: screen('sign-up'),
  globals: DESKTOP,
  beforeEach: taken,
  play: playTaken,
}
export const SignUpTakenPhoneDaylight: Story = {
  render: screen('sign-up'),
  globals: { ...PHONE, ...DAYLIGHT },
  beforeEach: taken,
  play: playTaken,
}
