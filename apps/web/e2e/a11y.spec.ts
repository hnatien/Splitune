import { expect, type Page, test } from '@playwright/test'
import {
  collectErrors,
  expectNoHorizontalScroll,
  openExample,
  passQuestion,
  projectContext,
  signIn,
} from './helpers'

// Step 16's accessibility pass (18 §5, 28 §5) where only the built app can show it: the whole
// way from Home to a loop, its passes, speed, mute, an own loop and the mixer by keyboard and pedal
// keys alone (real focus order across routes), and 200 % text on the library and practice screens.
// axe in every appearance is the stories' (every story runs axe, in Chromium and WebKit), and
// reduced motion is the `ReducedMotionPlaying` story (docs/research/e2e-audit.md).

const PHONE_WIDTH = 640

/** The accessible name (or text) of the focused element; empty when nothing is focused. A
 * transport control's printed label is aria-hidden beside its name, so it is left out. */
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body) return ''
    const label = el.getAttribute('aria-label')
    if (label !== null) return label.trim()
    const named = el.cloneNode(true) as HTMLElement
    for (const hidden of named.querySelectorAll('[aria-hidden=true]')) hidden.remove()
    return (named.textContent ?? '').trim()
  })

/**
 * Moves focus with Tab alone until the focused element's accessible name matches. Safari on macOS
 * tabs between fields only; Option-Tab reaches every control (as Tab does with "Press Tab to
 * highlight each item"), and Playwright's WebKit on macOS behaves the same.
 *
 * After the page's last control Firefox hands focus to its own toolbar, which a learner tabs
 * through and back into the page, and which Playwright cannot reach: focus stays where it was.
 * From there the search walks back with Shift+Tab, still by keyboard alone.
 */
async function tabTo(page: Page, name: RegExp, limit = 60) {
  let key =
    page.context().browser()?.browserType().name() === 'webkit' && process.platform === 'darwin'
      ? 'Alt+Tab'
      : 'Tab'
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press(key)
    if (name.test(await focusedName(page))) return page.locator(':focus')
    const moved = await page.evaluate(() => {
      const seen = window as unknown as { tabToLast?: Element | null }
      const same = seen.tabToLast === document.activeElement
      seen.tabToLast = document.activeElement
      return !same
    })
    if (!moved && !key.startsWith('Shift+')) key = `Shift+${key}`
  }
  throw new Error(`Tab never reached ${name}`)
}

test.describe('keyboard and pedal only', () => {
  test('onboarding to a loop, passes, speed, mute, a new loop and the mixer without a pointer', async ({
    browser,
  }) => {
    const width = test.info().project.use.viewport?.width ?? 0
    test.skip(
      Boolean(test.info().project.use.hasTouch),
      'touch layouts: their pedal keys are the same handler, run on desktop',
    )
    const context = await projectContext(browser)
    const page = await context.newPage()
    const errors = collectErrors(page)
    expect(width).toBeGreaterThan(PHONE_WIDTH)

    // Onboarding by Tab and Enter: Home's "Try an example song" opens /start, Start practising
    // opens the example, and that key press starts the loop by itself (27 §3.3); where the browser
    // holds the sound back, Play.
    await page.goto('/')
    await (await tabTo(page, /^Try an example song$/)).press('Enter')
    await expect(page).toHaveURL(/\/start$/)
    await (await tabTo(page, /^Start practising$/)).press('Enter')
    const guide = page.locator('[data-slot=onboarding-guide] [role=status]')
    await expect(guide).toHaveText(/ go round at |Press Play or Space to start\.$/, {
      timeout: 90_000,
    })
    if ((await guide.innerText()).includes('Press Play'))
      await (await tabTo(page, /^Play$/)).press('Enter')

    // The suggested loop at 70 %; from here the keys a page-turner pedal sends (12 §8).
    const range = page.locator('[data-slot=loop-badge]').first()
    await expect(passQuestion(page, 1)).toBeVisible({ timeout: 60_000 })
    await page.keyboard.press('c')
    // Every key is confirmed in words beside the music (27 §3.7.4).
    await expect(page.getByText('Key C · Felt clean').first()).toBeVisible()
    await page.keyboard.press('n')
    // Faster is '.' (12 §8): ↑/↓ are the pedal's keys and never change speed.
    await page.keyboard.press('.')
    await expect(page.getByRole('button', { name: /^Speed: / })).toHaveAccessibleName(/75\s%/)
    await page.keyboard.press('m')
    await expect(page.getByText('Your part muted').first()).toBeVisible()
    await page.keyboard.press('PageUp')
    await expect(page.getByText('From the top of the loop').first()).toBeVisible()
    // Stopping offers saving in the guide's strip (13 §1), never a sheet over the music.
    await page.keyboard.press('Space')
    const play = page.getByRole('button', { name: 'Play', exact: true })
    await expect(play).toBeVisible()
    await expect(guide).toHaveText(/^Pass done\. Save/)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // A loop of their own: Tab into the tab's bars (one tab stop; arrows move between bars,
    // 12 §8), arrow to bar 2, Enter, arrow to bar 3, Enter.
    await tabTo(page, /^Bar \d+\b/, 120)
    for (let i = 0; i < 16 && !/^Bar 2\b/.test(await focusedName(page)); i++) {
      const bar = Number((await focusedName(page)).match(/^Bar (\d+)/)?.[1])
      await page.keyboard.press(bar > 2 ? 'ArrowLeft' : 'ArrowRight')
    }
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(range).toHaveText(/^Loop · bars 2–3/)
    await page.keyboard.press('l')
    await expect(page.getByText('Loop off').first()).toBeVisible()
    await page.keyboard.press('l')
    await expect(page.getByText('Loop on').first()).toBeVisible()

    // The mixer opens from the keyboard: X opens the Mix dialog (27 §3.7.6), and Esc closes it.
    await page.keyboard.press('x')
    const mix = page.getByRole('dialog', { name: 'Mix' })
    await expect(mix).toBeVisible()
    await expect(mix.getByRole('radiogroup', { name: 'Start from' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(mix).toBeHidden()
    expect(errors).toEqual([])
    await context.close()
  })
})

test.describe('200 % text', () => {
  /** Text at twice the default size (a browser's text-only zoom): every rem doubles. */
  const doubleText = () => {
    const style = document.createElement('style')
    style.textContent = 'html { font-size: 200% !important }'
    document.documentElement.append(style)
  }

  test('the library and practice screens keep their content and controls', async ({
    browser,
  }, info) => {
    test.skip(
      Boolean(info.project.use.hasTouch),
      'browse at 200 % on desktop widths; phones reflow at 320 px',
    )
    const context = await projectContext(browser, { serviceWorkers: 'block' })
    const page = await context.newPage()
    await signIn(page, 'zoom')
    await page.addInitScript(doubleText)
    await page.goto('/library')
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add song' }).first()).toBeVisible()
    await expectNoHorizontalScroll(page)
    await info.attach('library at 200 % text', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    const visitor = await projectContext(browser)
    const practice = await visitor.newPage()
    await practice.addInitScript(doubleText)
    const play = await openExample(practice)
    await play.click()
    const pause = practice.getByRole('button', { name: 'Pause', exact: true })
    await expect(pause).toBeVisible()
    await pause.click()
    for (const control of [
      practice.getByRole('button', { name: 'Play', exact: true }),
      practice.getByRole('button', { name: /^Speed: / }),
      practice.getByRole('toolbar', { name: 'Playback' }).getByRole('button', { name: /^Loop: / }),
    ]) {
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport()
    }
    await expectNoHorizontalScroll(practice)
    await info.attach('practice at 200 % text', {
      body: await practice.screenshot(),
      contentType: 'image/png',
    })
    await visitor.close()
    await context.close()
  })
})
