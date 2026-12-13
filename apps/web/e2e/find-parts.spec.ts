import { expect, type Page, test } from '@playwright/test'
import pg from 'pg'
import { collectErrors, projectContext, signIn, wav } from './helpers'

// Step s51 (29 §6): an older song, analysed for one part, finds its other parts. "Find the other
// parts" re-runs the analysis; the song stays practisable on the analysis it has (never the
// waiting screen), a line above the music says what is going on, and when the new analysis has
// finished the song moves to it and the offer is gone. The API makes every Full analysis
// song-level now, so the older one is seeded: the song's finished analysis is given the
// `requested_instrument` and the earlier pipeline version an analysis from before song-level
// analysis has. Its artefacts are still
// the mock workers' (every part), so the test does not claim the one-part list of a real older
// song: that is the stories' (`OlderSong`, `FindingParts`, `PartsFound`).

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
  await page.goto('/import')
  await page.getByRole('tab', { name: 'File' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Older riff.wav', mimeType: 'audio/wav', buffer: wav(20) })
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await expect(play).toBeEnabled({ timeout: 90_000 })
  const songId = new URL(page.url()).pathname.split('/')[2] ?? ''

  // Make it an older song, and open it again.
  const { E2E_DATABASE_URL: connectionString } = process.env
  const db = new pg.Client({ connectionString })
  await db.connect()
  try {
    const seeded = await db.query(
      // An older pipeline version too: that is what makes its re-run free (23 §2).
      `update analyses set requested_instrument = 'guitar', pipeline_version = 'before-song-level'
       where song_id = $1 and status in ('done', 'partial')`,
      [songId],
    )
    expect(seeded.rowCount).toBe(1)
  } finally {
    await db.end()
  }
  await page.reload()
  await expect(play).toBeEnabled({ timeout: 90_000 })

  // The offer to find the rest.
  const before = await openParts()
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
  await expect(after.panel.getByText(/Finding the other parts/)).toHaveCount(0)
  await expect(after.panel.getByText('Find the other parts')).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(() => (window as unknown as { __waitingSeen?: boolean }).__waitingSeen),
  ).toBe(false)
  expect(errors).toEqual([])
})

test('the library keeps it as the song to pick up, not under Getting ready', async () => {
  await page.goto('/library')
  const stand = page.getByRole('region', { name: 'Pick up where you left off' })
  await expect(stand.getByRole('heading', { level: 2, name: 'Older riff' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Getting ready' })).toHaveCount(0)
  expect(errors).toEqual([])
})
