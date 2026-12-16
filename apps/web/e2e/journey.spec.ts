import { expect, type Page, test } from '@playwright/test'
import {
  collectErrors,
  expectAccessible,
  expectNoHorizontalScroll,
  projectContext,
  signIn,
  stubVideoStills,
  wav,
} from './helpers'

// Step 10 acceptance (prompt 10), with Add song as a dialog over the library (s34, 27 §3.6): sign
// up with a username and a password → add a short audio file → stages progress → ready in the
// library (the song on the stand, as the one opened last); a link shows its progress; delete
// works; an upload survives a reload mid-transfer; no console (CORS) errors; axe on landing,
// library and Add song.

test.describe.configure({ mode: 'serial' })

let page: Page
let errors: string[]

// The analysis is done: the practice screen shows the music (the tab, the chord sheet of a Lite
// analysis, or the phone's glance view) instead of the stage list, whose label says so if it is
// still on screen (step 12). Free accounts get Lite once the Welcome analysis is used (step 14).
const finished = () =>
  page
    .getByRole('region', { name: 'Tab', exact: true })
    .or(page.getByRole('region', { name: 'Chord sheet', exact: true }))
    .or(page.getByRole('region', { name: 'Current chord', exact: true }))
    .or(page.locator('[data-slot=progress-label]', { hasText: 'Analysis finished' }))
    .first()

/** The stages of the song's latest analysis, from the API (the page no longer lists them). */
async function stageStatuses(): Promise<Record<string, string>> {
  const songId = new URL(page.url()).pathname.split('/')[2]
  const song = (await (await page.request.get(`/v1/songs/${songId}`)).json()) as {
    latest_analysis: { stages: Record<string, { status: string }> }
  }
  return Object.fromEntries(
    Object.entries(song.latest_analysis.stages).map(([stage, state]) => [stage, state.status]),
  )
}

test.beforeAll(async ({ browser }, info) => {
  // One context per project (with its device), shared by the serial tests below.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = info.project.use
  // Reduced motion: colour transitions finish instantly, so axe never samples a half-faded state.
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    // These journeys hold and rewrite requests with page.route, which never sees what a service
    // worker fetches; the PWA has its own test (pwa.spec.ts).
    serviceWorkers: 'block',
    ...(viewport ? { viewport } : {}),
    ...(userAgent ? { userAgent } : {}),
    ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(baseURL ? { baseURL } : {}),
  })
  page = await context.newPage()
  await stubVideoStills(page)
  await signIn(page, 'journey')
  // From here on: the sign-in helper waits out the shared per-IP limit (429s it handles).
  errors = collectErrors(page)
})

test.afterAll(async () => {
  await page.context().close()
})

test('landing page is accessible and leads to the example', async ({ browser }) => {
  // A visitor is offered the example song; signed in, the same place opens the library (27 §3.1).
  const visitor = await (await projectContext(browser)).newPage()
  await visitor.goto('/')
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(
    'Bring any song. Practise just your part.',
  )
  await expect(
    visitor.getByRole('main').getByRole('link', { name: 'Try an example song' }).first(),
  ).toHaveAttribute('href', '/start')
  await expectAccessible(visitor)
  await visitor.context().close()

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Bring any song. Practise just your part.',
  )
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Open your library' }).first(),
  ).toHaveAttribute('href', '/library')
  await expectAccessible(page)
})

test('the empty library is accessible', async () => {
  await page.goto('/library')
  await expect(
    page.getByRole('heading', { name: 'Bring the first song you want to learn' }),
  ).toBeVisible()
  await expectAccessible(page)
})

// `/import` redirects to `/library?add=file`, which opens Add song (27 §1 route map).
async function pickFile(name: string, buffer: Buffer) {
  await page.goto('/import')
  await expect(page).toHaveURL(/\/library\?add=file/)
  const dialog = page.getByRole('dialog', { name: 'Add a song' })
  await dialog.getByRole('tab', { name: 'File' }).click()
  await dialog.locator('input[type=file]').setInputFiles({ name, mimeType: 'audio/wav', buffer })
  await expect(page.getByRole('img', { name: new RegExp(`Waveform of ${name}`) })).toBeVisible()
}

test('a short file uploads, analyses and shows as ready', async () => {
  await pickFile('Riff in A minor.wav', wav(3))
  const start = page.getByRole('button', { name: 'Start practising' })
  await expect(start).toBeEnabled()
  await expectAccessible(page)
  await expectNoHorizontalScroll(page)
  await start.click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(finished()).toBeVisible({ timeout: 90_000 })
  // The layers show as they land; finalize may still be closing the run for a moment.
  await expect
    .poll(stageStatuses, { timeout: 15_000 })
    .toMatchObject({ decode: 'done', beats: 'done', finalize: 'done' })
  await page.getByRole('link', { name: 'Back to library' }).click()
  const stand = page.getByRole('region', { name: 'Pick up where you left off' })
  await expect(stand.getByRole('heading', { level: 2, name: 'Riff in A minor' })).toBeVisible()
  await expect(stand.getByRole('link', { name: /^Resume/ })).toBeVisible()
  // The next song has its place on the shelf.
  await expect(
    page
      .getByRole('region', { name: 'Ready to practise' })
      .getByRole('button', { name: /^Add a song/ }),
  ).toBeVisible()
  await expectAccessible(page)
  await expectNoHorizontalScroll(page)
})

test('a link import shows its download and analysis progress', async () => {
  await page.goto('/library?add=link')
  await page.getByRole('tab', { name: 'Link' }).click()
  await page
    .getByLabel('Link to a video or song')
    .fill('https://www.youtube.com/watch?v=h_N0-H49R6I')
  // The mock workers finish a Lite run in about a second, so the waiting screen is up for
  // moments: watch for its download step (the step in words over the bar, with what it does
  // under it: 27 §3.7.3) from before the client-side navigation to practice.
  await page.evaluate(() => {
    const seen = window as unknown as { downloadRow?: string }
    const observer = new MutationObserver(() => {
      const step = [...document.querySelectorAll('[data-slot=waiting-screen] h2')].find((h2) =>
        h2.textContent?.includes('Downloading'),
      )
      const row = step?.parentElement?.parentElement
      if (!row?.textContent?.includes('From the link you added')) return
      seen.downloadRow = row.textContent ?? ''
      observer.disconnect()
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  await page.getByRole('button', { name: 'Add and analyse' }).click()
  await expect(page).toHaveURL(/\/songs\/[0-9a-f-]+\/practice/)
  await expect(finished()).toBeVisible({ timeout: 90_000 })
  // "Downloading" with "From the link you added" under it, as the waiting screen's step.
  const row = await page.evaluate(() => (window as unknown as { downloadRow?: string }).downloadRow)
  expect(row).toMatch(/Downloading.*From the link you added/)
})

test('an upload interrupted by a reload resumes instead of restarting', async () => {
  // 21 MB → three 8 MiB parts. Parts 2 and 3 are held until the reload; part 1 lands first.
  const held: string[] = []
  await page.route(/localhost:8333\/.*partNumber=[23]/, (route) => {
    held.push(route.request().url())
  })
  const take = wav(240)
  await pickFile('Long take.wav', take)
  await expect(page.getByRole('button', { name: 'Start practising' })).toBeEnabled()
  await page.getByRole('button', { name: 'Start practising' }).click()
  await expect(page).toHaveURL(/\/practice/)
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const open = indexedDB.open('splitune')
              open.onsuccess = () => {
                const all = open.result.transaction('uploads').objectStore('uploads').getAll()
                all.onsuccess = () =>
                  resolve(
                    Math.max(0, ...all.result.map((u: { parts: unknown[] }) => u.parts.length)),
                  )
              }
            }),
        ),
      { timeout: 60_000 },
    )
    .toBe(1)
  await page.unroute(/localhost:8333\/.*partNumber=[23]/)

  const afterReload: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('partNumber='))
      afterReload.push(request.url())
  })
  await page.reload()
  // Browsers that can't keep the file in IndexedDB (WebKit's ephemeral contexts, like Safari
  // private browsing) ask for the same file again; the others continue on their own.
  const chooseAgain = page.getByRole('button', { name: 'Choose the file' })
  await expect(
    page
      .getByText(/^Uploading/)
      .or(chooseAgain)
      .or(finished())
      .first(),
  ).toBeVisible()
  if (await chooseAgain.isVisible()) {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'Long take.wav', mimeType: 'audio/wav', buffer: take })
  }
  await expect(finished()).toBeVisible({ timeout: 90_000 })
  expect(afterReload.some((url) => /partNumber=1(&|$)/.test(url))).toBe(false)
  expect(afterReload.filter((url) => /partNumber=[23](&|$)/.test(url)).length).toBe(2)
})

test('delete removes the song', async () => {
  await page.goto('/library')
  const menu = page.getByRole('button', { name: 'More for Riff in A minor' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete song' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Delete “Riff in A minor”?')
  await dialog.getByRole('button', { name: 'Delete song' }).click()
  await expect(menu).toHaveCount(0)
})

test('no console errors, CORS included', async () => {
  expect(errors).toEqual([])
})
