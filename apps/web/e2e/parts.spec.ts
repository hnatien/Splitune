import { expect, type Page, test } from '@playwright/test'
import { collectErrors, projectContext, signIn, wav } from './helpers'

// Step s51 (29 §6, §9): a song analysed once switches between its parts on the practice screen.
// Guitar → bass → back while it plays: the loop and the speed stay, playback goes on, the notation
// is the part's, and the switch asks for no analysis and no audio. The part left on is the part
// the song opens on next time. (The mock workers give every part the fixture's riff.)

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]
let touch = false
let phone = false

const loopBadge = () => page.getByRole('button', { name: /^(Loop ·|No loop)/ })
const speedReadout = () => page.getByRole('button', { name: /^Speed: / })

test.beforeAll(async ({ browser }, info) => {
  const { viewport, hasTouch, isMobile } = info.project.use
  touch = Boolean(hasTouch)
  phone = Boolean(isMobile) && Math.min(viewport?.width ?? 0, viewport?.height ?? 0) <= 640
  const context = await projectContext(browser, {
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  page = await context.newPage()
  await signIn(page, 'parts')
  errors = collectErrors(page)
  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  // Add song asks for no part (29 §6): the song starts on the learner's own instrument.
  await expect(page.getByText('Your part', { exact: true })).toHaveCount(0)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Parts riff.wav', mimeType: 'audio/wav', buffer: wav(20) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  await ready()
})

test.afterAll(async () => {
  await page?.context().close()
})

async function ready() {
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 90_000,
  })
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible({
    timeout: 60_000,
  })
}

/** The part on screen, as the switcher says it (a phone has it in the ⋯ panel). */
async function expectPart(part: string) {
  if (!phone) {
    await expect(page.getByRole('button', { name: `Part: ${part}` })).toBeVisible()
    return
  }
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(
    page.getByRole('radiogroup', { name: 'Parts in this song' }).getByRole('radio', {
      name: new RegExp(`^${part}`),
    }),
  ).toBeChecked()
  await page.keyboard.press('Escape')
}

async function choosePart(from: string, to: string) {
  if (phone) {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page
      .getByRole('radiogroup', { name: 'Parts in this song' })
      .getByRole('radio', { name: new RegExp(`^${to}`) })
      .click()
  } else {
    await page.getByRole('button', { name: `Part: ${from}` }).click()
    await page.getByRole('menuitemradio', { name: new RegExp(`^${to}`) }).click()
  }
  await expectPart(to)
}

test('guitar → bass → guitar while playing keeps the loop, the speed and the audio', async () => {
  await expectPart('Guitar')
  // A slowed loop of four bars, by keyboard (12 §8), then play.
  await page.locator('#main').focus()
  await page.keyboard.press('4')
  await page.keyboard.press('Shift+Digit7')
  await expect(loopBadge()).toHaveAccessibleName(/^Loop · bars 1–4/)
  await expect(speedReadout()).toHaveAccessibleName(/^Speed: 70\s%/)
  const loop = (await loopBadge().getAttribute('aria-label')) ?? (await loopBadge().innerText())
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()

  const requests: { method: string; path: string }[] = []
  const listen = (request: import('@playwright/test').Request) =>
    requests.push({ method: request.method(), path: new URL(request.url()).pathname })
  page.on('request', listen)

  await choosePart('Guitar', 'Bass')
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect(loopBadge()).toHaveAccessibleName(/^Loop · bars 1–4/)
  await expect(speedReadout()).toHaveAccessibleName(/^Speed: 70\s%/)

  await choosePart('Bass', 'Guitar')
  await expect(page.getByRole('region', { name: 'Tab', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  expect((await loopBadge().getAttribute('aria-label')) ?? (await loopBadge().innerText())).toBe(
    loop,
  )
  await expect(speedReadout()).toHaveAccessibleName(/^Speed: 70\s%/)
  // "Next part" has a key (desktop keymap).
  if (!touch) {
    await page.locator('#main').focus()
    await page.keyboard.press('b')
    await expectPart('Bass')
    await choosePart('Bass', 'Guitar')
  }
  page.off('request', listen)

  // A switch is the client's own: no analysis is created or re-run, and no audio is asked for.
  const analyses = requests.filter(
    (r) => r.method === 'POST' && /^\/v1\/analyses(\/[^/]+\/rerun)?$/.test(r.path),
  )
  expect(analyses).toEqual([])
  // A stem's URL is asked for with ?stem_id=; a notes document without it.
  const audio = requests.filter((r) => /\/v1\/songs\/[^/]+\/media$/.test(r.path))
  expect(audio).toEqual([])
  await page.keyboard.press('Space')
  expect(errors).toEqual([])
})

test('opening ⋯ on a phone does not move the page sideways', async () => {
  test.skip(!phone, 'the parts are in the ⋯ panel on phones only')
  const shell = page.locator('[data-density=practice]')
  const offset = () =>
    shell.evaluate((element) => ({
      left: element.scrollLeft,
      over: element.scrollWidth - element.clientWidth,
    }))
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(page.getByRole('radiogroup', { name: 'Parts in this song' })).toBeVisible()
  expect(await offset()).toEqual({ left: 0, over: 0 })
  await page.keyboard.press('Escape')
  expect(await offset()).toEqual({ left: 0, over: 0 })
})

test('a stem is never fetched again by a switch', async () => {
  const stems: string[] = []
  const listen = (request: import('@playwright/test').Request) => {
    const url = new URL(request.url())
    if (/\/v1\/artefacts\/[^/]+\/url$/.test(url.pathname) && url.searchParams.has('stem_id')) {
      stems.push(url.search)
    }
  }
  page.on('request', listen)
  await choosePart('Guitar', 'Bass')
  await choosePart('Bass', 'Guitar')
  page.off('request', listen)
  expect(stems).toEqual([])
})

test('the song opens next time on the part it was left on', async () => {
  const saved = page.waitForRequest(
    (request) =>
      request.method() === 'PATCH' &&
      /\/v1\/songs\/[0-9a-f-]+$/.test(new URL(request.url()).pathname) &&
      (request.postDataJSON() as { instrument?: string } | null)?.instrument === 'bass',
  )
  await choosePart('Guitar', 'Bass')
  await saved
  await page.reload()
  await ready()
  await expectPart('Bass')
  expect(errors).toEqual([])
})
