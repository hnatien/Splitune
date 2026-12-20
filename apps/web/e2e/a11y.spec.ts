import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import {
  collectErrors,
  expectAccessible,
  expectNoHorizontalScroll,
  openExample,
  passQuestion,
  projectContext,
  signIn,
  wav,
} from './helpers'

// Step 16's accessibility pass (18 §5, 28 §5): axe (WCAG 2.2 AA, no serious or critical) on the
// core pages in every appearance, with the OS asking for more contrast and (Chromium) Windows
// forced colours; the practice loop by keyboard and pedal keys alone; reduced motion; and 200 %
// text on the library and practice screens. Violation counts are attached to the results.

type Mode = {
  name: string
  appearance: 'light' | 'dark' | 'stage'
  /** The OS setting (prefers-contrast: more); the app follows it by default. */
  moreContrast?: boolean
  forcedColors?: boolean
}

const MODES: Mode[] = [
  { name: 'Light', appearance: 'light' },
  { name: 'Dark', appearance: 'dark' },
  { name: 'Stage', appearance: 'stage' },
  { name: 'Light, more contrast', appearance: 'light', moreContrast: true },
  { name: 'Dark, more contrast', appearance: 'dark', moreContrast: true },
  { name: 'Stage, more contrast', appearance: 'stage', moreContrast: true },
  { name: 'forced colours', appearance: 'light', forcedColors: true },
]

const PAGES = [
  { path: '/', heading: /./ },
  { path: '/pricing', heading: /./ },
  { path: '/instruments', heading: /./ },
  { path: '/benchmarks', heading: /./ },
  { path: '/help', heading: /./ },
  { path: '/library', heading: /./ },
  { path: '/import', heading: /./ },
  { path: '/settings/display', heading: /./ },
  { path: '/settings/account', heading: 'Account' },
  { path: '/settings/usage', heading: 'Usage' },
  { path: '/settings/plan', heading: 'Plan' },
  { path: '/settings/keyboard', heading: /./ },
  { path: '/settings/about', heading: 'About' },
]

const PHONE_WIDTH = 640

/** The stored display choice, read by the head script before first paint (26 §2). */
async function preparePage(page: Page, mode: Mode) {
  await page.addInitScript((appearance) => {
    localStorage.setItem('splitune.display', JSON.stringify({ appearance }))
  }, mode.appearance)
  await page.emulateMedia({
    contrast: mode.moreContrast ? 'more' : 'no-preference',
    forcedColors: mode.forcedColors ? 'active' : 'none',
  })
}

async function expectMode(page: Page, mode: Mode) {
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-appearance', mode.appearance)
  await expect(root).toHaveAttribute('data-contrast', mode.moreContrast ? 'more' : 'normal')
}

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

// The transport's Tools button names the mix in play (27 §3.7.1), "Tools" before the stems.
const TOOLS = /^(Tools|Your part loud|Minus-one|Rhythm only|Original)\b/

test.describe('axe in every appearance', () => {
  test.describe.configure({ mode: 'serial' })

  let context: BrowserContext

  test.beforeAll(async ({ browser }) => {
    context = await projectContext(browser, { serviceWorkers: 'block' })
    const page = await context.newPage()
    await signIn(page, 'a11y')
    // A populated library.
    await page.goto('/import')
    await page.getByRole('tab', { name: 'File' }).click()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'Axe check.wav', mimeType: 'audio/wav', buffer: wav(3) })
    // The page hears that its upload is complete before it is closed. Closed sooner (the server
    // has the analysis first on a slow link), the next page finishes the upload again and the
    // API's expected 409 lands in its console.
    const completed = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/v1\/uploads\/[^/]+\/complete$/.test(new URL(response.url()).pathname),
    )
    await page.getByRole('button', { name: 'Start practising' }).click()
    await expect(page).toHaveURL(/\/practice/)
    await completed
    await expect
      .poll(
        async () =>
          (
            (await (await page.request.get('/v1/songs')).json()) as {
              items: { latest_analysis: object | null }[]
            }
          ).items.filter((song) => song.latest_analysis !== null).length,
        { timeout: 30_000 },
      )
      .toBe(1)
    await page.close()
  })

  test.afterAll(async () => {
    await context?.close()
  })

  for (const mode of MODES) {
    test(`core pages: ${mode.name}`, async ({ browserName }) => {
      test.skip(
        Boolean(mode.forcedColors) && browserName !== 'chromium',
        'forced colours are emulated in Chromium only',
      )
      const page = await context.newPage()
      const errors = collectErrors(page)
      await preparePage(page, mode)
      const counts: string[] = []
      for (const { path, heading } of PAGES) {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible()
        await expectMode(page, mode)
        counts.push(`${path} ${await expectAccessible(page)}`)
        await expectNoHorizontalScroll(page)
      }
      if (mode.forcedColors) {
        // The focus ring survives forced colours (system colours, 26 §7).
        await page.goto('/library')
        const control = await tabTo(page, /\S/)
        expect(
          await control.evaluate((el) => {
            const style = getComputedStyle(el)
            return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0
          }),
        ).toBe(true)
      }
      test.info().annotations.push({
        type: `axe minor/moderate (${mode.name})`,
        description: counts.join(', '),
      })
      expect(errors).toEqual([])
      await page.close()
    })
  }

  test('every core page reflows at 320 px (WCAG 1.4.10)', async () => {
    const page = await context.newPage()
    await page.setViewportSize({ width: 320, height: 640 })
    const overflow: Record<string, number> = {}
    for (const { path, heading } of PAGES) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible()
      overflow[path] = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    }
    expect(overflow).toEqual(Object.fromEntries(PAGES.map(({ path }) => [path, 0])))
    await page.close()
  })

  for (const mode of MODES) {
    test(`practice (example song, loop playing then paused): ${mode.name}`, async ({
      browser,
      browserName,
    }) => {
      test.skip(
        Boolean(mode.forcedColors) && browserName !== 'chromium',
        'forced colours are emulated in Chromium only',
      )
      const visitor = await projectContext(browser)
      const page = await visitor.newPage()
      const errors = collectErrors(page)
      await preparePage(page, mode)
      const play = await openExample(page)
      await expectMode(page, mode)
      await play.click()
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      const count = await expectAccessible(page)
      test.info().annotations.push({
        type: `axe minor/moderate (practice, ${mode.name})`,
        description: String(count),
      })
      expect(errors).toEqual([])
      await visitor.close()
    })
  }
})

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
    const badge = page.getByRole('button', { name: /^Loop · bars \d+–\d+/ })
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
    await expect(badge).toHaveText(/^Loop · bars 2–3/)
    await page.keyboard.press('l')
    await expect(page.getByText('Loop off').first()).toBeVisible()
    await page.keyboard.press('l')
    await expect(page.getByText('Loop on').first()).toBeVisible()

    // The mixer opens from the keyboard: X opens the tools panel on its Mix tab (27 §3.7.6).
    await page.keyboard.press('x')
    await expect(page.getByRole('tab', { name: /^Mix/ })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('radiogroup', { name: 'Mix' })).toBeVisible()
    expect(errors).toEqual([])
    await context.close()
  })
})

test.describe('reduced motion', () => {
  test('nothing animates on the practice screen while playing and with the mixer open', async ({
    browser,
  }) => {
    test.skip(Boolean(test.info().project.use.hasTouch), 'one desktop check per engine')
    const context = await projectContext(browser, { reducedMotion: 'reduce' })
    const page = await context.newPage()
    const play = await openExample(page)
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce')
    expect(
      await page.evaluate(() =>
        ['--duration-fast', '--duration-base', '--duration-slow'].map((name) =>
          Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)),
        ),
      ),
    ).toEqual([0, 0, 0])
    await play.click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    // Tools opens the closed tools panel; the mixer is its Mix tab (27 §3.7.1).
    await page.getByRole('button', { name: TOOLS }).click()
    await page.getByRole('tab', { name: /^Mix/ }).click()
    await expect(page.getByRole('radiogroup', { name: 'Mix' })).toBeVisible()
    // CSS animations and transitions all end at once (26 §10); the score cursor moves by script.
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => `${a.constructor.name} ${(a as CSSAnimation).animationName ?? ''}`),
    )
    expect(running).toEqual([])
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
      practice.getByRole('button', { name: /^Loop · bars/ }),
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
