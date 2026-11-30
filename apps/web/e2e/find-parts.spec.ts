import { expect, type Page, test } from '@playwright/test'
import { collectErrors, projectContext, signIn, wav } from './helpers'

// Step s51 (29 §6): an older song, analysed for one part, finds its other parts. "Find the other
// parts" re-runs the analysis; the song stays practisable on the analysis it has (never the
// waiting screen), a line above the music says what is going on, and when the new analysis has
// finished the song moves to it and the switcher has every part. The API still makes a part-level
// Full analysis when one is asked for by instrument, as analyses made before song-level analysis
// were: the page's own create call is given `instrument: guitar` on its way out.

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]
let phone = false

test.beforeAll(async ({ browser }, info) => {
  const { viewport, isMobile } = info.project.use
  phone = Boolean(isMobile) && Math.min(viewport?.width ?? 0, viewport?.height ?? 0) <= 640
  const context = await projectContext(browser, { serviceWorkers: 'block' })
  page = await context.newPage()
  await signIn(page, 'findparts')
  errors = collectErrors(page)
})

test.afterAll(async () => {
  await page?.context().close()
})

const isCreate = (url: URL, method: string) => method === 'POST' && url.pathname === '/v1/analyses'

/** The parts as the switcher lists them: its menu on wide screens, the ⋯ panel's rows on a phone. */
async function openParts() {
  if (phone) {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    const rows = page.getByRole('dialog', { name: 'More' })
    await expect(rows.getByRole('radiogroup', { name: 'Parts in this song' })).toBeVisible()
    return { panel: rows, parts: rows.getByRole('radio') }
  }
  await page.getByRole('button', { name: /^Part: / }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  return { panel: menu, parts: menu.getByRole('menuitemradio') }
}

test('an older song finds its other parts and stays practisable meanwhile', async () => {
  await page.route(
    (url) => url.pathname === '/v1/analyses',
    async (route) => {
      const request = route.request()
      if (!isCreate(new URL(request.url()), request.method())) return route.continue()
      const body = request.postDataJSON() as Record<string, unknown>
      await route.continue({ postData: JSON.stringify({ ...body, instrument: 'guitar' }) })
    },
  )
  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Older riff.wav', mimeType: 'audio/wav', buffer: wav(20) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await expect(play).toBeEnabled({ timeout: 90_000 })
  await page.unrouteAll({ behavior: 'wait' })

  // One part, and the offer to find the rest.
  const before = await openParts()
  await expect(before.parts).toHaveCount(1)
  await expect(before.panel).toContainText('Guitar')
  const find = before.panel.getByRole(phone ? 'button' : 'menuitem', {
    name: 'Find the other parts',
  })
  await expect(find).toBeVisible()

  // From here on the waiting screen must never show: the song has a finished analysis.
  await page.evaluate(() => {
    const seen = window as unknown as { __waitingSeen?: boolean }
    seen.__waitingSeen = false
    new MutationObserver(() => {
      if (document.querySelector('[data-slot=waiting-screen]')) seen.__waitingSeen = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  const rerun = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      /^\/v1\/analyses\/[0-9a-f-]+\/rerun$/.test(new URL(request.url()).pathname),
  )
  await find.click()
  await rerun
  if (phone) await page.keyboard.press('Escape')

  // Practisable while the other parts are found (the mock workers take a few seconds).
  await expect(
    page.getByText("Finding the other parts. Keep practising: they open here when they're ready."),
  ).toBeVisible()
  await expect(play).toBeEnabled()

  // The new analysis has finished: said once, and the switcher has more than the one part.
  await expect(page.getByText('The other parts are ready.')).toBeVisible({ timeout: 120_000 })
  await expect(play).toBeEnabled({ timeout: 90_000 })
  const after = await openParts()
  await expect(after.parts.filter({ hasText: 'Guitar' })).toHaveCount(1)
  await expect(after.parts.filter({ hasText: 'Bass' })).toHaveCount(1)
  await expect(after.panel.getByText('Find the other parts')).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(() => (window as unknown as { __waitingSeen?: boolean }).__waitingSeen),
  ).toBe(false)
  expect(errors).toEqual([])
})

test('the library lists it with the songs to practise, not under Getting ready', async () => {
  await page.goto('/library')
  const ready = page.getByRole('region', { name: 'Ready to practise' })
  await expect(ready.getByRole('link', { name: 'Older riff' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Getting ready' })).toHaveCount(0)
  expect(errors).toEqual([])
})
