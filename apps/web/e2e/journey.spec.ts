import { expect, type Page, test } from '@playwright/test'
import {
  collectErrors,
  expectAccessible,
  expectNoHorizontalScroll,
  partPicker,
  passPartPicker,
  signIn,
  wav,
} from './helpers'

// The owner's way in (step 10, 27 §3.6): sign up → add a short audio file → the analysis runs →
// practice opens and the song is on the library's stand; delete works; an upload survives a reload
// mid-transfer; no console error from the sign-in page on (CORS and hydration included). Landing,
// the empty library and a link import's waiting screen are stories (18 §1).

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
  // From the first page on: the sign-in page renders on the server too, so a hydration mismatch
  // there shows up here.
  errors = collectErrors(page)
  await signIn(page, 'journey')
})

test.afterAll(async () => {
  await page.context().close()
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

test('a short file uploads, analyses and shows as ready', { tag: '@smoke' }, async () => {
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

test('a practised song asks for the part again from the library, not on a reload', {
  tag: '@smoke',
}, async () => {
  await page.removeLocatorHandler(partPicker(page))
  await page.goto('/library')
  const stand = page.getByRole('region', { name: 'Pick up where you left off' })
  const picker = partPicker(page)
  await stand.getByRole('link', { name: /^Resume/ }).click()
  await expect(picker.getByRole('radio', { name: 'Guitar' })).toBeChecked()
  await picker.getByRole('radio', { name: 'Bass' }).check()
  await picker.getByRole('button', { name: 'Practise bass' }).click()
  const bass = page.getByRole('button', { name: 'Part: Bass' })
  await expect(bass).toBeVisible()
  await expect(page).toHaveURL(/\/practice$/)
  await page.reload()
  await expect(bass).toBeVisible()
  await expect(picker).toHaveCount(0)
  // Back in the library and in again at once: the part just practised is the one chosen.
  await page.getByRole('link', { name: 'Back to library' }).click()
  await stand.getByRole('link', { name: /^Resume/ }).click()
  await expect(picker.getByRole('radio', { name: 'Bass' })).toBeChecked()
  await passPartPicker(page)
})

test('an upload interrupted by a reload resumes instead of restarting', async () => {
  // 21 MB → three 8 MiB parts. The first try of parts 2 and 3 is held, so the reload cuts it off;
  // part 1 lands first. Unrouting before the reload would let the held parts through.
  const held = new Set<string>()
  await page.route(/localhost:8333\/.*partNumber=[23]/, async (route) => {
    const part = new URL(route.request().url()).searchParams.get('partNumber') ?? ''
    if (held.has(part)) await route.continue()
    else held.add(part)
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
  await expect.poll(() => held.size).toBe(2)

  const afterReload: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('partNumber='))
      afterReload.push(request.url())
  })
  await page.reload()
  // Browsers that can't keep the file in IndexedDB (WebKit's ephemeral contexts, like Safari
  // private browsing) ask for the same file again, after a moment of "Uploading"; the others
  // continue on their own.
  const chooseAgain = page.getByRole('button', { name: 'Choose the file' })
  await expect(chooseAgain.or(finished()).first()).toBeVisible({ timeout: 90_000 })
  if (await chooseAgain.isVisible()) {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'Long take.wav', mimeType: 'audio/wav', buffer: take })
  }
  await expect(finished()).toBeVisible({ timeout: 90_000 })
  expect(afterReload.some((url) => /partNumber=1(&|$)/.test(url))).toBe(false)
  expect(afterReload.filter((url) => /partNumber=[23](&|$)/.test(url)).length).toBe(2)
})

test('delete removes the song', { tag: '@smoke' }, async () => {
  await page.goto('/library')
  const menu = page.getByRole('button', { name: 'More for Riff in A minor' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete song' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Delete “Riff in A minor”?')
  await dialog.getByRole('button', { name: 'Delete song' }).click()
  await expect(menu).toHaveCount(0)
})

test('no console errors, CORS and hydration included', { tag: '@smoke' }, async () => {
  expect(errors).toEqual([])
})
