import AxeBuilder from '@axe-core/playwright'
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { APP_URL } from '../playwright.config.ts'

/** A WAV file of a plucked 220 Hz tone (16-bit mono, 44.1 kHz): real audio every browser decodes. */
export function wav(seconds: number): Buffer {
  const rate = 44_100
  const frames = Math.round(seconds * rate)
  const data = Buffer.alloc(frames * 2)
  for (let i = 0; i < frames; i++) {
    const t = i / rate
    const envelope = Math.exp(-3 * (t % 0.5))
    data.writeInt16LE(Math.round(0.6 * envelope * Math.sin(2 * Math.PI * 220 * t) * 32767), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

/** A fresh username for one test run: `e2e_<label>_<unique>`, within the 30-character limit. */
export function e2eUsername(label: string): string {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  return `e2e_${label}_${unique}`.slice(0, 30)
}

export const E2E_PASSWORD = 'practice-slowly-42'

/** Clicks `button` until the response isn't "Too many tries" (projects share one IP and its
 * 10/min sign-in limit), waiting out each limit it meets. */
export async function submitPastRateLimit(page: Page, button: Locator) {
  const limited = page.getByText(/Too many tries in a short time\. Try again in (\d+)/)
  for (let attempt = 0; ; attempt++) {
    const response = page.waitForResponse(
      (r) => r.url().includes('/v1/auth/') && r.request().method() === 'POST',
    )
    await button.click()
    if ((await response).status() !== 429) return
    if (attempt >= 3) throw new Error('sign-in stayed rate limited')
    await expect(limited).toBeVisible()
    const seconds = Number((await limited.textContent())?.match(/in (\d+)/)?.[1] ?? 60)
    await page.waitForTimeout((seconds + 1) * 1000)
  }
}

/** Creates an account through the real sign-up form (username and password), ending in the
 * library signed in. Returns the username. */
export async function signIn(page: Page, label: string): Promise<string> {
  const username = e2eUsername(label)
  await page.goto('/library')
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(page).toHaveURL(/\/auth\/sign-up/)
  // The URL changes before the sign-up form replaces the sign-in one: typing earlier fills the
  // old form, and the username is gone when the new one mounts.
  await expect(page.getByRole('form', { name: 'Create an account' })).toBeVisible()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(E2E_PASSWORD)
  await submitPastRateLimit(page, page.getByRole('button', { name: 'Create account' }))
  await expect(page).toHaveURL(/\/library/)
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()
  await page.addLocatorHandler(partPicker(page), async (picker) => {
    await picker.getByRole('button', { name: /^Practise / }).click()
  })
  return username
}

// A song with several parts opens on the part picker the first time (27 §3.7.8), and the mock
// workers give every song every part. A spec about something else starts the part chosen already
// (the learner's own instrument) whenever the picker is in its way; a spec about the picker
// itself takes that help away first with `keepPartPicker`.
const partPicker = (page: Page) => page.locator('[data-slot=part-picker]')

export async function keepPartPicker(page: Page) {
  await page.removeLocatorHandler(partPicker(page))
}

// WebKit logs a fetch to the app's own origin that a navigation cancels as "/localhost:3000/v1/…
// due to access control checks": the API, and on a slower link the DSP's wasm and the page's own
// blob URLs too. Same-origin requests can't fail CORS, so only those are dropped; cross-origin
// ones (the bucket's presigned uploads) still count.
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const CANCELLED_SAME_ORIGIN = new RegExp(
  `/${escapeRegExp(new URL(APP_URL).host)}/\\S* due to access control checks`,
)

// Firefox reports a font whose download a navigation cancelled (NS_BINDING_ABORTED, 0x804b0002 =
// 2152398850) as an error, and alphaTab then says its music font did not load: a test that leaves
// the practice screen while the score is still loading sees both. Only that abort and the
// alphaTab lines that follow it are dropped; a font that fails to load any other way still counts.
const FONT_DOWNLOAD_ABORTED = /downloadable font: download failed .* status=2152398850 /
const ALPHATAB_FONT_FAILED = /^\[AlphaTab\]\[Font\] .*Loading Failed/

/** Console errors and uncaught exceptions on the page (CORS failures show up here). */
export function collectErrors(page: Page): string[] {
  const errors: string[] = []
  let fontAborted = false
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (FONT_DOWNLOAD_ABORTED.test(text)) {
      fontAborted = true
      return
    }
    if (fontAborted && ALPHATAB_FONT_FAILED.test(text)) return
    if (!CANCELLED_SAME_ORIGIN.test(text)) errors.push(text)
  })
  // An unhandled rejection of such a fetch arrives as a page error with the same text.
  page.on('pageerror', (error) => {
    if (!CANCELLED_SAME_ORIGIN.test(error.message)) errors.push(error.message)
  })
  return errors
}

const BLANK_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/**
 * A song added by a video link asks the video site for its still in the library (27 §3.5). The
 * tests' video does not exist and they don't call out: answer with a blank image, which the tile
 * treats as no still, so it shows the song's waveform or a bare groove.
 */
export async function stubVideoStills(page: Page) {
  await page.route('https://i.ytimg.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: Buffer.from(BLANK_PNG, 'base64') }),
  )
}

/** No serious or critical axe violations (WCAG 2.2 AA rules) on the current page. */
export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Base UI's visually hidden focus guards around an open dialog or sheet: in WebKit they get
    // role="button" (no name) on purpose, so VoiceOver's cursor stays trapped inside.
    .exclude('[data-base-ui-focus-guard]')
    .analyze()
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  expect(
    serious.map(
      (v) =>
        `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} (${n.failureSummary ?? ''})`).join(', ')}`,
    ),
  ).toEqual([])
  return results.violations.length
}

/** The pass question that takes the loop's place in the transport after pass `pass` (27 §3.7.4):
 * "Pass 1 at 70 % — how was it?" with Not yet and Felt clean. */
export const passQuestion = (page: Page, pass: number) =>
  page.getByRole('group', { name: new RegExp(`^Pass ${pass} at \\d+\\s%`) })

/** Content reflows to the viewport: no horizontal scrolling (WCAG 1.4.10). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

/**
 * Billing pages never render card fields, even fake ones (25 §2): no text-like input, select or
 * textarea at all, and nothing that names or autocompletes card data. `scope` limits the scan to
 * part of the page (the upgrade sheet over Add song, whose dialog is open under it). Returns how
 * many form controls it found (radios only).
 */
export async function expectNoCardInputs(page: Page, scope: string | Locator = 'body') {
  const root = typeof scope === 'string' ? page.locator(scope).first() : scope
  const scan = await root.evaluate((element) => {
    const controls = [...element.querySelectorAll('input, select, textarea')]
    const textLike = controls.filter(
      (el) =>
        !(el instanceof HTMLInputElement && ['radio', 'checkbox', 'hidden'].includes(el.type)),
    )
    const cardish = controls.filter((el) => {
      const attrs = ['name', 'id', 'autocomplete', 'placeholder', 'aria-label']
        .map((name) => el.getAttribute(name) ?? '')
        .join(' ')
      return /\bcc-|card|cvc|cvv|expir|iban|account.?number/i.test(attrs)
    })
    return {
      controls: controls.length,
      textLike: textLike.map((el) => el.outerHTML.slice(0, 120)),
      cardish: cardish.map((el) => el.outerHTML.slice(0, 120)),
    }
  })
  expect(scan.textLike).toEqual([])
  expect(scan.cardish).toEqual([])
  test.info().annotations.push({
    type: 'card-input scan',
    description: `${new URL(page.url()).pathname} ${String(scope)}: ${scan.controls} form controls, 0 card or text inputs`,
  })
  return scan.controls
}

/**
 * A context with the project's device settings (viewport, user agent, touch), reduced motion and
 * `options` on top. Firefox has no device emulation: its "phone" is the viewport alone.
 */
export async function projectContext(
  browser: Browser,
  options: BrowserContextOptions = {},
): Promise<BrowserContext> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } =
    test.info().project.use
  return browser.newContext({
    reducedMotion: 'reduce',
    ...(viewport ? { viewport } : {}),
    ...(userAgent && browser.browserType().name() !== 'firefox' ? { userAgent } : {}),
    ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(baseURL ? { baseURL } : {}),
    ...options,
  })
}

/**
 * Onboarding's way into the example song without signing in (13 §1): /start picks the song for the
 * defaults (guitar, just started) and Start practising opens it. The practice URL is then loaded
 * afresh, with no press to start the sound, so it waits for Play. Returns the practice screen's
 * Play once the audio is decoded.
 */
export async function openExample(page: Page) {
  await page.goto('/start')
  await page.getByRole('button', { name: 'Start practising' }).click()
  await page.waitForURL(/\/songs\/[0-9a-f-]+\/practice\?/, { timeout: 30_000 })
  await page.goto(page.url())
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await expect(play).toBeEnabled({ timeout: 90_000 })
  return play
}
